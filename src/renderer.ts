// Renderer bootstrap with WebGPU + WebGL2 fallback.
//
// Three.js (r167+) ships an experimental WebGPURenderer exposed under the
// `three/webgpu` subpath.  We dynamically import it so WebGL-only browsers
// don't pay the parse cost; if `navigator.gpu` is absent or the adapter
// request fails we transparently fall back to WebGLRenderer.
//
// Type note: `Renderer` is NOT exported from the main `three` module in
// @types/three 0.184 — only from `three/webgpu`.  We import the WebGPU
// Renderer type to form a union with WebGLRenderer.

import * as THREE from 'three';
import type { Renderer as WebGPURendererType } from 'three/webgpu';

/** Either renderer; both expose the methods we actually call. */
export type AnyRenderer = THREE.WebGLRenderer | WebGPURendererType;

export interface RendererBundle {
  renderer: AnyRenderer;
  isWebGPU: boolean;
}

interface CreateRendererOptions {
  pixelRatio?: number;
}

export async function createRenderer(
  canvas: HTMLCanvasElement,
  { pixelRatio = 1 }: CreateRendererOptions = {},
): Promise<RendererBundle> {
  // `navigator.gpu` is not in the default DOM lib (WebGPU types aren't
  // included).  A `'gpu' in navigator` narrow leaves the property as `{}`,
  // which doesn't expose `requestAdapter`.  Cast through a minimal
  // structural shape instead.
  const nav = navigator as { gpu?: { requestAdapter?: () => Promise<unknown> } };
  const supportsWebGPU =
    typeof navigator !== 'undefined' &&
    typeof nav.gpu?.requestAdapter === 'function';

  let renderer: AnyRenderer | null = null;
  let isWebGPU = false;

  if (supportsWebGPU) {
    try {
      // Cast through `unknown` because the real `three/webgpu` module type
      // exposes many other exports beyond `WebGPURenderer`; the inline shape
      // we use here is intentionally narrow.  We don't re-declare `init` —
      // the base `Renderer` already declares `init(): Promise<this>`, and
      // redeclaring it as `Promise<void>` conflicts (TS2322).
      const mod = (await import('three/webgpu')) as unknown as {
        WebGPURenderer: new (opts: {
          canvas?: HTMLCanvasElement;
          antialias?: boolean;
          alpha?: boolean;
          powerPreference?: 'default' | 'low-power' | 'high-performance';
        }) => WebGPURendererType;
      };
      const gpuRenderer = new mod.WebGPURenderer({
        canvas,
        antialias: true,
        alpha: false,
        powerPreference: 'high-performance',
      });
      await gpuRenderer.init();
      renderer = gpuRenderer;
      isWebGPU = true;
    } catch (err) {
      console.warn('[renderer] WebGPU init failed, falling back to WebGL2:', err);
      renderer = null;
    }
  }

  if (!renderer) {
    renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
    });
  }

  // Color management applied to both backends so visual output matches.
  // Direct property writes on the union type resolve to `never` because the
  // WebGL and WebGPU branches declare `outputColorSpace` differently
  // (literal `ColorSpace` union vs plain `string`).  We funnel through a
  // structural alias so each setter accepts the broader value.
  const cfg = renderer as unknown as {
    outputColorSpace: string;
    toneMapping: THREE.ToneMapping;
    toneMappingExposure: number;
    setPixelRatio(r: number): void;
    setSize(w: number, h: number, updateStyle?: boolean): void;
    setClearColor(c: THREE.ColorRepresentation, a?: number): void;
  };
  cfg.outputColorSpace = THREE.SRGBColorSpace;
  cfg.toneMapping = THREE.ACESFilmicToneMapping;
  cfg.toneMappingExposure = 1.05;
  cfg.setPixelRatio(pixelRatio);
  cfg.setSize(window.innerWidth, window.innerHeight, false);
  cfg.setClearColor(0x05060a, 1);

  return { renderer, isWebGPU };
}
