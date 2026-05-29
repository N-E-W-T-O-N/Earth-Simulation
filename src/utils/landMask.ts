// Land/sea sampler built from the Earth specular texture.
//
// Oceans are high-specularity (bright in the spec map); land is matte (dark).
// We draw the image into an offscreen canvas, pull the ImageData once, and
// then expose a fast `(nx,ny,nz) => boolean` predicate that decodes any
// unit-vector on the sphere into a land/sea classification.

import type { LandSampler } from '../types';

const LAND_THRESHOLD = 110; // R-channel cutoff; < threshold counts as land.

export function buildLandSampler(image: HTMLImageElement | null): LandSampler {
  if (!image || !image.width || !image.height) {
    // Fallback: everything is land.
    return () => true;
  }

  let data: Uint8ClampedArray;
  let w: number;
  let h: number;
  try {
    const canvas = document.createElement('canvas');
    canvas.width = image.width;
    canvas.height = image.height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return () => true;
    ctx.drawImage(image, 0, 0);
    const id = ctx.getImageData(0, 0, image.width, image.height);
    data = id.data;
    w = id.width;
    h = id.height;
  } catch (err) {
    // getImageData throws if the texture was loaded without CORS — bail
    // to a permissive fallback rather than killing the sim.
    console.warn('[landMask] could not read spec texture pixels; using uniform fallback.', err);
    return () => true;
  }

  return function isLand(nx: number, ny: number, nz: number): boolean {
    const len = Math.hypot(nx, ny, nz) || 1;
    nx /= len; ny /= len; nz /= len;

    const lon = Math.atan2(nz, nx);                                  // -π..π
    const lat = Math.asin(Math.max(-1, Math.min(1, ny)));           // -π/2..π/2

    let u = (lon + Math.PI) / (2 * Math.PI);                         // 0..1
    let v = 1 - (lat + Math.PI / 2) / Math.PI;                       // 0..1, v=0 at north pole

    u = u - Math.floor(u);
    v = Math.max(0, Math.min(0.9999, v));

    const x = Math.floor(u * w);
    const y = Math.floor(v * h);
    const idx = (y * w + x) * 4;
    return data[idx] < LAND_THRESHOLD;
  };
}
