// Constants, GPU tier presets, and texture URLs.
//
// Imported by every module that needs to know the scale of the world or how
// expensive the current visual budget is.

import type { Tier, TierName } from './types';

// ---------------------------------------------------------------------------
// Real-world physical constants (SI units) used by the simulation + HUD.
// ---------------------------------------------------------------------------
export const PHYS = {
  EARTH_RADIUS_M: 6.371e6,
  EARTH_MASS_KG: 5.972e24,
  EARTH_MOMENT_OF_INERTIA: 8.034e37, // I = 0.3308·M·R²
  EARTH_ANGULAR_SPEED: 7.2921159e-5, // rad/s (sidereal)
  EARTH_ORBITAL_SPEED_MS: 29_780,
  AU_M: 1.495978707e11,
  G: 6.67430e-11,
  SUN_MASS_KG: 1.98892e30,
  ATM_DENSITY_KG_M3: 1.225,
  ATM_SCALE_HEIGHT_M: 8_500,
  SECONDS_PER_DAY: 86_400,
} as const;

// ---------------------------------------------------------------------------
// Visual world scale.  1 display unit = 1000 km.
// ---------------------------------------------------------------------------
export const SCALE = {
  KM_PER_UNIT: 1_000,
  EARTH_RADIUS: 6.371,
  EARTH_ATMO_RADIUS: 6.371 * 1.025,
  EARTH_CLOUD_RADIUS: 6.371 * 1.008,
  SUN_RADIUS: 30,
  SUN_DISTANCE: 1500,
  // Sun slightly behind+above-right of the default camera so the visible
  // hemisphere lights on first open.
  SUN_DIRECTION: { x: 0.45, y: 0.35, z: 0.85 },
} as const;

// ---------------------------------------------------------------------------
// GPU complexity tiers.
// ---------------------------------------------------------------------------
export const TIERS: Record<TierName, Tier> = {
  low: {
    label: 'Low',
    pixelRatio: 0.75,
    earthSegments: 64,
    cloudSegments: 48,
    atmosphereSegments: 48,
    particleCount: 4_000,
    debrisCount: 200,
    enableBloom: false,
    enableAtmosphereShader: false,
    enableNightLights: false,
    starCount: 2_000,
    shadowMapSize: 0,
  },
  medium: {
    label: 'Medium',
    pixelRatio: 1.0,
    earthSegments: 128,
    cloudSegments: 96,
    atmosphereSegments: 64,
    particleCount: 25_000,
    debrisCount: 800,
    enableBloom: false,
    enableAtmosphereShader: true,
    enableNightLights: true,
    starCount: 8_000,
    shadowMapSize: 1024,
  },
  high: {
    label: 'High',
    pixelRatio: Math.min(1.5, window.devicePixelRatio || 1),
    earthSegments: 256,
    cloudSegments: 192,
    atmosphereSegments: 96,
    particleCount: 120_000,
    debrisCount: 2_500,
    enableBloom: true,
    enableAtmosphereShader: true,
    enableNightLights: true,
    starCount: 18_000,
    shadowMapSize: 2048,
  },
  ultra: {
    label: 'Ultra',
    pixelRatio: window.devicePixelRatio || 1,
    earthSegments: 512,
    cloudSegments: 256,
    atmosphereSegments: 128,
    particleCount: 400_000,
    debrisCount: 8_000,
    enableBloom: true,
    enableAtmosphereShader: true,
    enableNightLights: true,
    starCount: 40_000,
    shadowMapSize: 4096,
  },
};

// ---------------------------------------------------------------------------
// Texture sources.  See README.md for the source-tradeoff write-up.
// NOTE: only `earth_clouds_1024.png` exists on the three.js CDN; the 2048
// variant returns a 404.
// ---------------------------------------------------------------------------
export const TEXTURES = {
  earthDay:    'https://threejs.org/examples/textures/planets/earth_atmos_2048.jpg',
  earthNormal: 'https://threejs.org/examples/textures/planets/earth_normal_2048.jpg',
  earthSpec:   'https://threejs.org/examples/textures/planets/earth_specular_2048.jpg',
  earthClouds: 'https://threejs.org/examples/textures/planets/earth_clouds_1024.png',
  earthNight:  'https://threejs.org/examples/textures/planets/earth_lights_2048.png',
  starfield:   'https://threejs.org/examples/textures/2k_stars_milky_way.jpg',
} as const;
