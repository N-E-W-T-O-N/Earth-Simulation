// Earth construction.  See the original .js for the full architectural
// rationale; this is the typed version.

import * as THREE from 'three';
import { SCALE, TEXTURES } from '../config';
import type { EarthBundle, EarthStyle, Tier } from '../types';

const loader = new THREE.TextureLoader();

function loadTexture(url: string): Promise<THREE.Texture> {
  return new Promise((resolve, reject) => {
    loader.load(
      url,
      (tex) => { tex.colorSpace = THREE.SRGBColorSpace; resolve(tex); },
      undefined,
      (err) => reject(err),
    );
  });
}

function loadLinear(url: string): Promise<THREE.Texture> {
  return new Promise((resolve, reject) => {
    loader.load(
      url,
      (tex) => { tex.colorSpace = THREE.NoColorSpace; resolve(tex); },
      undefined,
      (err) => reject(err),
    );
  });
}

export async function createEarth(
  tier: Tier,
  onProgress: (msg: string, p: number) => void = () => {},
): Promise<EarthBundle> {
  onProgress('Loading Earth textures…', 0.1);

  const [dayMap, normalMap, specMap, cloudMap, nightMap] = await Promise.all([
    loadTexture(TEXTURES.earthDay),
    loadLinear(TEXTURES.earthNormal),
    loadLinear(TEXTURES.earthSpec),
    loadTexture(TEXTURES.earthClouds),
    tier.enableNightLights ? loadTexture(TEXTURES.earthNight) : Promise.resolve(null),
  ]) as [THREE.Texture, THREE.Texture, THREE.Texture, THREE.Texture, THREE.Texture | null];

  onProgress('Building Earth meshes…', 0.5);

  const groundGeo = new THREE.SphereGeometry(
    SCALE.EARTH_RADIUS,
    tier.earthSegments,
    tier.earthSegments / 2,
  );
  const texturedMat = new THREE.MeshStandardMaterial({
    map: dayMap,
    normalMap,
    normalScale: new THREE.Vector2(0.85, 0.85),
    roughnessMap: specMap,
    roughness: 0.85,
    metalness: 0.0,
    emissive: nightMap ? new THREE.Color(0xffd9a0) : new THREE.Color(0x000000),
    emissiveMap: nightMap ?? undefined,
    emissiveIntensity: nightMap ? 1.4 : 0,
  });
  const wireframeMat = new THREE.MeshBasicMaterial({
    color: 0x6fb6ff,
    wireframe: true,
    transparent: true,
    opacity: 0.65,
  });
  const solidMat = new THREE.MeshStandardMaterial({
    color: 0x3a6ea5,
    roughness: 0.7,
    metalness: 0.0,
  });
  // Explicit generic widens the material parameter to the base `Material`
  // so `setStyle()` can later swap in `wireframeMat` / `solidMat` without
  // TS2740 ("MeshBasicMaterial missing roughness, metalness, ...").
  const ground = new THREE.Mesh<THREE.SphereGeometry, THREE.Material>(groundGeo, texturedMat);
  ground.castShadow = false;
  ground.receiveShadow = false;

  const cloudGeo = new THREE.SphereGeometry(
    SCALE.EARTH_CLOUD_RADIUS,
    tier.cloudSegments,
    tier.cloudSegments / 2,
  );
  const cloudMat = new THREE.MeshLambertMaterial({
    map: cloudMap,
    transparent: true,
    opacity: 0.55,
    depthWrite: false,
  });
  const clouds = new THREE.Mesh(cloudGeo, cloudMat);

  let atmosphere: THREE.Mesh | null = null;
  if (tier.enableAtmosphereShader) {
    const atmoGeo = new THREE.SphereGeometry(
      SCALE.EARTH_ATMO_RADIUS,
      tier.atmosphereSegments,
      tier.atmosphereSegments / 2,
    );
    const atmoMat = new THREE.ShaderMaterial({
      transparent: true,
      side: THREE.BackSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uSunDir: { value: new THREE.Vector3(1, 0, 0) },
        uIntensity: { value: 1.0 },
      },
      vertexShader: /* glsl */ `
        varying vec3 vNormalW;
        varying vec3 vPositionW;
        void main() {
          vNormalW = normalize(mat3(modelMatrix) * normal);
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vPositionW = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        varying vec3 vNormalW;
        varying vec3 vPositionW;
        uniform vec3 uSunDir;
        uniform float uIntensity;
        void main() {
          vec3 viewDir = normalize(cameraPosition - vPositionW);
          float rim = pow(1.0 - max(dot(viewDir, -vNormalW), 0.0), 2.4);
          float sunFacing = clamp(dot(normalize(-vNormalW), normalize(uSunDir)) * 0.5 + 0.5, 0.0, 1.0);
          vec3 col = mix(vec3(0.15, 0.35, 0.85), vec3(0.55, 0.75, 1.0), sunFacing);
          gl_FragColor = vec4(col, rim * uIntensity);
        }
      `,
    });
    atmosphere = new THREE.Mesh(atmoGeo, atmoMat);
  }

  const earthPivot = new THREE.Group();
  earthPivot.name = 'EarthPivot';
  earthPivot.add(ground);
  if (atmosphere) earthPivot.add(atmosphere);
  earthPivot.rotation.z = THREE.MathUtils.degToRad(23.44);

  const cloudPivot = new THREE.Group();
  cloudPivot.name = 'CloudPivot';
  cloudPivot.add(clouds);
  earthPivot.add(cloudPivot);

  onProgress('Earth ready.', 0.7);

  return {
    earthPivot,
    cloudPivot,
    ground,
    clouds,
    atmosphere,
    specImage: (specMap.image as HTMLImageElement | undefined) ?? null,
    dayImage:  (dayMap.image as HTMLImageElement | undefined) ?? null,

    update(sunWorldPos: THREE.Vector3): void {
      if (atmosphere) {
        const mat = atmosphere.material as THREE.ShaderMaterial;
        const sunDirLocal = atmosphere.worldToLocal(sunWorldPos.clone()).normalize();
        (mat.uniforms.uSunDir.value as THREE.Vector3).copy(sunDirLocal);
      }
    },

    setStyle(style: EarthStyle): void {
      switch (style) {
        case 'wireframe':
          ground.material = wireframeMat;
          clouds.visible = false;
          break;
        case 'solid':
          ground.material = solidMat;
          clouds.visible = false;
          break;
        case 'textured':
        default:
          ground.material = texturedMat;
          clouds.visible = true;
          break;
      }
    },

    dispose(): void {
      groundGeo.dispose();
      cloudGeo.dispose();
      atmosphere?.geometry.dispose();
      texturedMat.dispose();
      wireframeMat.dispose();
      solidMat.dispose();
      cloudMat.dispose();
      (atmosphere?.material as THREE.Material | undefined)?.dispose();
      dayMap.dispose();
      normalMap.dispose();
      specMap.dispose();
      cloudMap.dispose();
      nightMap?.dispose();
    },
  };
}
