import * as THREE from 'three';

// Coordinates of VIDP Indira Gandhi International Airport RWY 28/10 midpoint
export const VIDP_ORIGIN_LAT = 28.5562;
export const VIDP_ORIGIN_LNG = 77.1;
export const VIDP_RUNWAY_TRUE_HEADING_DEG = 278;

const EARTH_METERS_PER_DEG_LAT = 111320;
const COS_ORIGIN_LAT = Math.cos(THREE.MathUtils.degToRad(VIDP_ORIGIN_LAT));
const RUNWAY_RAD = THREE.MathUtils.degToRad(VIDP_RUNWAY_TRUE_HEADING_DEG);

/**
 * Converts simulator world meters (X = right of RWY 28, -Z = RWY 28 heading 278° True)
 * to geographic WGS84 latitude/longitude around Delhi VIDP.
 */
export function worldMetersToLatLng(x: number, z: number): { lat: number; lng: number } {
  // Forward in local plane is -Z (bearing 278°), right is +X (bearing 008°)
  const forwardM = -z;
  const rightM = x;

  const northM =
    forwardM * Math.cos(RUNWAY_RAD) + rightM * Math.cos(RUNWAY_RAD + Math.PI / 2);
  const eastM =
    forwardM * Math.sin(RUNWAY_RAD) + rightM * Math.sin(RUNWAY_RAD + Math.PI / 2);

  return {
    lat: VIDP_ORIGIN_LAT + northM / EARTH_METERS_PER_DEG_LAT,
    lng: VIDP_ORIGIN_LNG + eastM / (EARTH_METERS_PER_DEG_LAT * COS_ORIGIN_LAT),
  };
}

function latLngToTileXY(lat: number, lng: number, zoom: number): { x: number; y: number } {
  const n = Math.pow(2, zoom);
  const x = Math.floor(((lng + 180) / 360) * n);
  const latRad = THREE.MathUtils.degToRad(lat);
  const y = Math.floor(
    ((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * n
  );
  return { x, y };
}

function tileBoundsMetersAtLatLng(tileX: number, tileY: number, zoom: number): {
  widthM: number;
  centerLat: number;
  centerLng: number;
} {
  const n = Math.pow(2, zoom);
  const westLng = (tileX / n) * 360 - 180;
  const eastLng = ((tileX + 1) / n) * 360 - 180;
  const northLat = THREE.MathUtils.radToDeg(
    Math.atan(Math.sinh(Math.PI * (1 - (2 * tileY) / n)))
  );
  const southLat = THREE.MathUtils.radToDeg(
    Math.atan(Math.sinh(Math.PI * (1 - (2 * (tileY + 1)) / n)))
  );

  const centerLat = (northLat + southLat) * 0.5;
  const centerLng = (westLng + eastLng) * 0.5;
  const widthM =
    ((eastLng - westLng) * EARTH_METERS_PER_DEG_LAT * Math.cos(THREE.MathUtils.degToRad(centerLat)));
  return { widthM, centerLat, centerLng };
}

export interface GoogleSatelliteMosaicResult {
  texture: THREE.CanvasTexture;
  worldSpanMeters: number;
  centerOffsetX: number;
  centerOffsetZ: number;
  fromGoogle: boolean;
}

// In-memory session-scoped promise cache so we never re-fetch or retry on 429/403
let cachedMosaicPromise: Promise<GoogleSatelliteMosaicResult | null> | null = null;

function dispatchQuotaWarningIfNeeded(status: number, bodyText?: string): void {
  if (status === 429 || (bodyText && bodyText.includes('RESOURCE_EXHAUSTED'))) {
    window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
  }
}

export function resetGoogleSatelliteSessionCacheForTests(): void {
  cachedMosaicPromise = null;
}

/**
 * Fetches a minimal 3x3 Google Map Tiles API satellite mosaic (10 HTTP calls max, in-memory cached)
 * centered over VIDP Delhi, rotated to match RWY 28 heading and feathered radially into surrounding terrain.
 */
export function loadGoogleSatelliteMosaic(
  maxAnisotropy: number
): Promise<GoogleSatelliteMosaicResult | null> {
  if (cachedMosaicPromise) return cachedMosaicPromise;

  const apiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined;
  if (!apiKey || apiKey === 'MY_GOOGLE_MAPS_API_KEY') {
    return Promise.resolve(null);
  }

  cachedMosaicPromise = (async () => {
    try {
      const headers = {
        'X-Goog-Maps-Solution-ID': 'gmp_mcp_codeassist_v1_aistudio',
      };

      const sessionRes = await fetch(
        `https://tile.googleapis.com/v1/createSession?key=${encodeURIComponent(apiKey)}`,
        {
          method: 'POST',
          headers: {
            ...headers,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            mapType: 'satellite',
            language: 'en-US',
            region: 'IN',
          }),
        }
      );

      if (!sessionRes.ok) {
        const errText = await sessionRes.text().catch(() => '');
        dispatchQuotaWarningIfNeeded(sessionRes.status, errText);
        return null;
      }

      const sessionJson = (await sessionRes.json()) as { session?: string };
      const sessionToken = sessionJson?.session;
      if (!sessionToken) return null;

      // Zoom 14 covers ~2.15km per 256px tile -> 3x3 mosaic covers ~6.45km x 6.45km (entire airport + Aerocity/Dwarka)
      const zoom = 14;
      const centerTile = latLngToTileXY(VIDP_ORIGIN_LAT, VIDP_ORIGIN_LNG, zoom);
      const tileInfo = tileBoundsMetersAtLatLng(centerTile.x, centerTile.y, zoom);

      const tileSize = 256;
      const grid = 3;
      const rawCanvas = document.createElement('canvas');
      rawCanvas.width = tileSize * grid;
      rawCanvas.height = tileSize * grid;
      const rawCtx = rawCanvas.getContext('2d');
      if (!rawCtx) return null;

      let loadedCount = 0;
      const fetchPromises: Promise<void>[] = [];

      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const tx = centerTile.x + dx;
          const ty = centerTile.y + dy;
          const url = `https://tile.googleapis.com/v1/2dtiles/${zoom}/${tx}/${ty}?session=${encodeURIComponent(
            sessionToken
          )}&key=${encodeURIComponent(apiKey)}`;

          fetchPromises.push(
            (async () => {
              const res = await fetch(url, { headers });
              if (!res.ok) {
                const errText = await res.text().catch(() => '');
                dispatchQuotaWarningIfNeeded(res.status, errText);
                return;
              }
              const blob = await res.blob();
              const bitmap = await createImageBitmap(blob);
              rawCtx.drawImage(
                bitmap,
                (dx + 1) * tileSize,
                (dy + 1) * tileSize,
                tileSize,
                tileSize
              );
              bitmap.close();
              loadedCount++;
            })()
          );
        }
      }

      await Promise.all(fetchPromises);
      if (loadedCount === 0) return null;

      // Project & rotate mosaic so Google True North aligns with simulator RWY 28 heading (278° -> +X right, -Z ahead)
      const outSize = 1536;
      const outCanvas = document.createElement('canvas');
      outCanvas.width = outSize;
      outCanvas.height = outSize;
      const outCtx = outCanvas.getContext('2d');
      if (!outCtx) return null;

      outCtx.save();
      outCtx.translate(outSize / 2, outSize / 2);
      // In simulator, -Z is 278° True North clockwise, meaning True North (-90° offset? 278° is 8° north of West):
      // Rotating north-up imagery by +82 deg (or -(278 - 360) deg) aligns airport runways under the plane's Z runway!
      const alignAngleRad = THREE.MathUtils.degToRad(360 - VIDP_RUNWAY_TRUE_HEADING_DEG);
      outCtx.rotate(-alignAngleRad);
      const drawDim = outSize * 0.96;
      outCtx.drawImage(rawCanvas, -drawDim / 2, -drawDim / 2, drawDim, drawDim);
      outCtx.restore();

      // Feather outer edges radially so Google satellite blends naturally into the 36km terrain
      outCtx.save();
      outCtx.globalCompositeOperation = 'destination-in';
      const maskGrad = outCtx.createRadialGradient(
        outSize / 2,
        outSize / 2,
        outSize * 0.28,
        outSize / 2,
        outSize / 2,
        outSize * 0.49
      );
      maskGrad.addColorStop(0, 'rgba(255,255,255,1)');
      maskGrad.addColorStop(0.75, 'rgba(255,255,255,0.88)');
      maskGrad.addColorStop(1, 'rgba(255,255,255,0)');
      outCtx.fillStyle = maskGrad;
      outCtx.fillRect(0, 0, outSize, outSize);
      outCtx.restore();

      const texture = new THREE.CanvasTexture(outCanvas);
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.anisotropy = maxAnisotropy;
      texture.needsUpdate = true;

      // Compute center offset between exact tile center and VIDP origin
      const dNorthM = (tileInfo.centerLat - VIDP_ORIGIN_LAT) * EARTH_METERS_PER_DEG_LAT;
      const dEastM =
        (tileInfo.centerLng - VIDP_ORIGIN_LNG) * EARTH_METERS_PER_DEG_LAT * COS_ORIGIN_LAT;
      const fM = dNorthM * Math.cos(RUNWAY_RAD) + dEastM * Math.sin(RUNWAY_RAD);
      const rM =
        dNorthM * Math.cos(RUNWAY_RAD + Math.PI / 2) +
        dEastM * Math.sin(RUNWAY_RAD + Math.PI / 2);

      return {
        texture,
        worldSpanMeters: tileInfo.widthM * grid,
        centerOffsetX: rM,
        centerOffsetZ: -fM,
        fromGoogle: true,
      };
    } catch {
      return null;
    }
  })();

  return cachedMosaicPromise;
}
