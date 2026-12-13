import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { CSM } from 'three/addons/csm/CSM.js';
import {
  computeCelestialLighting,
  type CelestialLightingConfig,
} from './davaoGeo';
import {
  CSM_CASCADE_COUNT,
  CSM_FAR_CASCADE_SHADOW_LAYER,
  CSM_MAX_SHADOW_FAR_UNITS,
  CSM_MID_CASCADE_SHADOW_LAYER,
  computeCsmCelestialSync,
  computeCsmCustomSplits,
  computeSelectiveHdrBloomSchedule,
  isLitPbrOrLambertMaterial,
  registerMaterialWithCSM,
  registerSceneMaterialsWithCSM,
  shouldSkipGTAOForObject,
  shouldUseHardwareRenderingPipeline,
} from './hardwareRenderingPipeline';
import { createSidcConnectorBridge } from './sidcBridge';
import { createBucanaExtradosedBridge } from './bucanaBridge';
import type { CityTextureAtlas } from './textures';

function ensureMinimalDomForHeadlessNode(): void {
  if (typeof globalThis.document === 'undefined') {
    (globalThis as unknown as { document: unknown }).document = {
      createElement: () => ({
        width: 0,
        height: 0,
        getContext: () => null,
      }),
    };
  }
}

function createStubAtlas(): CityTextureAtlas {
  const tex = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
  return new Proxy({} as CityTextureAtlas, {
    get: (_target, prop) => {
      if (prop === 'dispose') return () => tex.dispose();
      return tex;
    },
  });
}

test('shouldUseHardwareRenderingPipeline cleanly bypasses when isSoftwareGl is true', () => {
  assert.equal(shouldUseHardwareRenderingPipeline(false, ''), true);
  assert.equal(shouldUseHardwareRenderingPipeline(true, ''), false);
  assert.equal(shouldUseHardwareRenderingPipeline(true, '?autostart=1'), false);
  assert.equal(
    shouldUseHardwareRenderingPipeline(true, '?testHardwarePipeline=1'),
    true
  );
  assert.equal(
    shouldUseHardwareRenderingPipeline(true, 'testHardwarePipeline=1'),
    true
  );
});

test('computeCsmCustomSplits produces 3 strictly monotonic cascades from street level to skyline horizon', () => {
  const splitsGround: number[] = [];
  computeCsmCustomSplits(
    CSM_CASCADE_COUNT,
    0.8,
    CSM_MAX_SHADOW_FAR_UNITS,
    splitsGround
  );
  assert.equal(splitsGround.length, 3);
  assert.ok(splitsGround[0] > 0 && splitsGround[0] < splitsGround[1]);
  assert.ok(splitsGround[1] < splitsGround[2]);
  assert.equal(splitsGround[2], 1);

  // Cascade 0 should tightly frame ~250-300m (25-30 world units) near street level
  const c0WorldUnits = splitsGround[0] * CSM_MAX_SHADOW_FAR_UNITS;
  assert.ok(
    c0WorldUnits >= 22 && c0WorldUnits <= 34,
    `Expected tight street-level cascade 0 (~28u / 280m), got ${c0WorldUnits.toFixed(2)}u`
  );

  // Cascade 1 should span ~1.8-2.2km (180-220 world units) across urban blocks & river bridges
  const c1WorldUnits = splitsGround[1] * CSM_MAX_SHADOW_FAR_UNITS;
  assert.ok(
    c1WorldUnits >= 165 && c1WorldUnits <= 235,
    `Expected mid-range urban cascade 1 (~195u / 1.95km), got ${c1WorldUnits.toFixed(2)}u`
  );

  // At high orbital altitude where adaptive near plane climbs to 450u, splits stay strictly monotonic
  const splitsOrbital: number[] = [];
  computeCsmCustomSplits(
    CSM_CASCADE_COUNT,
    450,
    CSM_MAX_SHADOW_FAR_UNITS,
    splitsOrbital
  );
  assert.equal(splitsOrbital.length, 3);
  assert.ok(splitsOrbital[0] > 450 / CSM_MAX_SHADOW_FAR_UNITS);
  assert.ok(splitsOrbital[0] < splitsOrbital[1]);
  assert.ok(splitsOrbital[1] < splitsOrbital[2]);
  assert.equal(splitsOrbital[2], 1);
});

test('computeCsmCelestialSync tracks active sun by day, moon at night, and scales sunset grazing bias', () => {
  const presets: CelestialLightingConfig['id'][] = [
    'morning',
    'midday',
    'afternoon',
    'sunset',
    'twilight',
    'night',
  ];

  for (const id of presets) {
    const cfg = computeCelestialLighting(id);
    const sync = computeCsmCelestialSync(cfg);

    const len = Math.hypot(
      sync.rayDirection[0],
      sync.rayDirection[1],
      sync.rayDirection[2]
    );
    assert.ok(
      Math.abs(len - 1) < 1e-5,
      `Expected unit rayDirection for ${id}, got length ${len}`
    );
    assert.ok(
      sync.rayDirection[1] < -0.05,
      `Expected downward light ray (y < -0.05) for ${id}, got ${sync.rayDirection[1]}`
    );

    if (id === 'twilight' || id === 'night') {
      assert.equal(sync.isMoonlit, true, `${id} should use moonlight vector`);
    } else {
      assert.equal(sync.isMoonlit, false, `${id} should use sunlight vector`);
    }
  }

  const middaySync = computeCsmCelestialSync(computeCelestialLighting('midday'));
  const sunsetSync = computeCsmCelestialSync(computeCelestialLighting('sunset'));
  assert.ok(
    sunsetSync.cascadeNormalBiases[0] > middaySync.cascadeNormalBiases[0],
    'Low 5.8 deg sunset angle should increase normalBias slightly to prevent facade shadow acne'
  );
});

test('registerMaterialWithCSM & registerSceneMaterialsWithCSM preserve custom onBeforeCompile hooks idempotently', () => {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(45, 16 / 9, 0.8, 48000);
  const csm = new CSM({
    camera,
    parent: scene,
    cascades: 3,
    maxFar: CSM_MAX_SHADOW_FAR_UNITS,
    mode: 'custom',
    customSplitsCallback: computeCsmCustomSplits,
  });
  csm.fade = false;

  let customHookRan = 0;
  const facadeMat = new THREE.MeshStandardMaterial({ color: 0xdddddd });
  facadeMat.onBeforeCompile = (shader) => {
    customHookRan += 1;
    shader.defines = shader.defines || {};
    shader.defines.CUSTOM_INTERIOR_PARALLAX = 1;
  };
  facadeMat.customProgramCacheKey = () => 'interior-v1';

  const skyShaderMat = new THREE.ShaderMaterial();
  const unlitMat = new THREE.MeshBasicMaterial({ color: 0xffffff });

  assert.equal(isLitPbrOrLambertMaterial(facadeMat), true);
  assert.equal(isLitPbrOrLambertMaterial(skyShaderMat), false);
  assert.equal(isLitPbrOrLambertMaterial(unlitMat), false);

  const root = new THREE.Group();
  root.add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), facadeMat));
  root.add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), skyShaderMat));
  root.add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), unlitMat));

  const firstCount = registerSceneMaterialsWithCSM(csm, root);
  assert.equal(firstCount, 1);

  // Second registration on the same subtree must be a strict no-op
  const secondCount = registerSceneMaterialsWithCSM(csm, root);
  assert.equal(secondCount, 0);
  assert.equal(registerMaterialWithCSM(csm, facadeMat), false);

  // Verify composed customProgramCacheKey & chained onBeforeCompile defines
  const cacheKey = facadeMat.customProgramCacheKey();
  assert.ok(cacheKey.includes('interior-v1'));
  assert.ok(cacheKey.includes('csm-3-0'));

  const mockShader = {
    uniforms: {},
    vertexShader: '',
    fragmentShader: '',
    defines: {},
  } as unknown as THREE.WebGLProgramParametersWithUniforms;
  facadeMat.onBeforeCompile(mockShader, {} as THREE.WebGLRenderer);

  assert.equal(customHookRan, 1);
  assert.equal(facadeMat.defines?.USE_CSM, 1);
  assert.equal(facadeMat.defines?.CSM_CASCADES, 3);

  // Verify materials with custom onBeforeCompile (without explicit customProgramCacheKey)
  // never collide in WebGLPrograms cache with plain MeshStandardMaterials
  const plainStdMat = new THREE.MeshStandardMaterial({ color: 0xaaaaaa });
  const hookOnlyMat = new THREE.MeshStandardMaterial({ color: 0xaaaaaa });
  hookOnlyMat.onBeforeCompile = (shader) => {
    shader.fragmentShader = `${shader.fragmentShader}\n// custom-wet-hook`;
  };
  assert.equal(registerMaterialWithCSM(csm, plainStdMat), true);
  assert.equal(registerMaterialWithCSM(csm, hookOnlyMat), true);
  assert.notEqual(
    plainStdMat.customProgramCacheKey(),
    hookOnlyMat.customProgramCacheKey(),
    'Hooked material without own customProgramCacheKey must produce a distinct CSM cache key'
  );
  assert.notEqual(
    plainStdMat.customProgramCacheKey(),
    facadeMat.customProgramCacheKey()
  );

  csm.remove();
  csm.dispose();
});

test('shouldSkipGTAOForObject excludes foliage alpha cutouts, transparent decals, and skipGTAO groups while keeping solid urban geometry', () => {
  const buildingMesh = new THREE.Mesh(
    new THREE.BoxGeometry(2, 8, 2),
    new THREE.MeshStandardMaterial({ color: 0xd8dce0, roughness: 0.75 })
  );
  assert.equal(shouldSkipGTAOForObject(buildingMesh), false);

  const palmFrondCutout = new THREE.Mesh(
    new THREE.PlaneGeometry(1, 1),
    new THREE.MeshStandardMaterial({ alphaTest: 0.42, side: THREE.DoubleSide })
  );
  assert.equal(shouldSkipGTAOForObject(palmFrondCutout), true);

  const lightPoolDecal = new THREE.Mesh(
    new THREE.PlaneGeometry(2, 2),
    new THREE.MeshBasicMaterial({
      transparent: true,
      opacity: 0.5,
      depthWrite: false,
    })
  );
  assert.equal(shouldSkipGTAOForObject(lightPoolDecal), true);

  const skipGroup = new THREE.Group();
  skipGroup.userData.skipGTAO = true;
  const childInsideSkipGroup = new THREE.Mesh(
    new THREE.BoxGeometry(1, 1, 1),
    new THREE.MeshStandardMaterial({ color: 0xffffff })
  );
  skipGroup.add(childInsideSkipGroup);
  assert.equal(shouldSkipGTAOForObject(childInsideSkipGroup), true);
});

test('computeSelectiveHdrBloomSchedule protects daylight concrete from washout while illuminating sunset & night landmarks', () => {
  const middayPost = computeSelectiveHdrBloomSchedule('midday', 0, 0);
  const afternoonPost = computeSelectiveHdrBloomSchedule('afternoon', 0, 0);
  const sunsetPost = computeSelectiveHdrBloomSchedule('sunset', 0.36, 0);
  const nightPost = computeSelectiveHdrBloomSchedule('night', 1.0, 0);

  // Sunlit white concrete linear radiance at midday (~albedo 0.80 * (2.75/pi + 0.45) ~= 1.06 - 1.48)
  // must stay strictly below daylight bloomThreshold so concrete never washes out!
  assert.ok(
    middayPost.bloomThreshold >= 1.68,
    `Midday bloomThreshold (${middayPost.bloomThreshold}) must exceed sunlit concrete linear luminance`
  );
  assert.ok(afternoonPost.bloomThreshold >= 1.68);

  // Sunset & Night thresholds drop selectively to capture HDR solar glints, bridge crosses/crowns,
  // curtain-wall interiors, waterfront festoon LEDs, and aviation strobes (> 1.3 - 3.6 linear)
  assert.ok(
    sunsetPost.bloomThreshold >= 1.2 && sunsetPost.bloomThreshold <= 1.35
  );
  assert.ok(nightPost.bloomThreshold >= 1.0 && nightPost.bloomThreshold <= 1.1);
  assert.ok(nightPost.bloomStrength > middayPost.bloomStrength);
});

test('SIDC and Bucana bridges enable shadow casting & illuminated cross/pylon HDR glow on hardware GPUs', () => {
  ensureMinimalDomForHeadlessNode();
  const atlas = createStubAtlas();

  const sidcHw = createSidcConnectorBridge(atlas, 1.0, false);
  const sidcSw = createSidcConnectorBridge(atlas, 1.0, true);

  let sidcHwCasters = 0;
  let sidcSwCasters = 0;
  let maxNightEmissive = 0;
  sidcHw.updateNightLighting(1.0, 1.2);
  sidcHw.group.traverse((obj) => {
    const m = obj as THREE.Mesh;
    if (m.isMesh) {
      if (m.castShadow) sidcHwCasters += 1;
      const mat = m.material as THREE.MeshStandardMaterial;
      if (mat && typeof mat.emissiveIntensity === 'number') {
        maxNightEmissive = Math.max(maxNightEmissive, mat.emissiveIntensity);
      }
    }
  });
  sidcSw.group.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh && obj.castShadow) sidcSwCasters += 1;
  });

  assert.ok(
    sidcHwCasters >= 20,
    `Expected SIDC bridge decks, pylons, cross-struts, cables & piers to cast shadows on hardware GPU, got ${sidcHwCasters}`
  );
  assert.equal(
    sidcSwCasters,
    0,
    'SIDC bridge must disable shadow casting when isSoftwareGl is true'
  );
  assert.ok(
    maxNightEmissive > 2.0,
    `Expected SIDC pylon cross/crown & aviation beacons to exceed HDR bloom threshold at night, got ${maxNightEmissive}`
  );

  const bucanaHw = createBucanaExtradosedBridge(1.0, false);
  const bucanaSw = createBucanaExtradosedBridge(1.0, true);
  let bucanaHwCasters = 0;
  let bucanaSwCasters = 0;
  bucanaHw.group.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh && obj.castShadow) bucanaHwCasters += 1;
  });
  bucanaSw.group.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh && obj.castShadow) bucanaSwCasters += 1;
  });

  assert.ok(
    bucanaHwCasters >= 15,
    `Expected Bucana bridge girders, twin-blade pylons, stay cables & piers to cast shadows on hardware GPU, got ${bucanaHwCasters}`
  );
  assert.equal(
    bucanaSwCasters,
    0,
    'Bucana bridge must disable shadow casting when isSoftwareGl is true'
  );

  const midLayer = new THREE.Layers();
  midLayer.set(CSM_MID_CASCADE_SHADOW_LAYER);
  const farLayer = new THREE.Layers();
  farLayer.set(CSM_FAR_CASCADE_SHADOW_LAYER);

  let sidcFarCasters = 0;
  let bucanaFarCasters = 0;
  sidcHw.group.traverse((obj) => {
    if (obj.castShadow && obj.layers.test(midLayer) && obj.layers.test(farLayer)) {
      sidcFarCasters += 1;
    }
  });
  bucanaHw.group.traverse((obj) => {
    if (obj.castShadow && obj.layers.test(midLayer) && obj.layers.test(farLayer)) {
      bucanaFarCasters += 1;
    }
  });
  assert.ok(
    sidcFarCasters >= 15,
    `Expected SIDC superstructure shadow casters on CSM mid & far cascade layers, got ${sidcFarCasters}`
  );
  assert.ok(
    bucanaFarCasters >= 15,
    `Expected Bucana superstructure shadow casters on CSM mid & far cascade layers, got ${bucanaFarCasters}`
  );

  sidcHw.dispose();
  sidcSw.dispose();
  bucanaHw.dispose();
  bucanaSw.dispose();
  atlas.dispose();
});
