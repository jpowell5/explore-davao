import * as THREE from 'three';
import { CSM } from 'three/addons/csm/CSM.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { SMAAPass } from 'three/addons/postprocessing/SMAAPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import type { CelestialLightingConfig } from './davaoGeo';

// Preserve unmodified Three.js built-in light chunks so disposing CSM restores clean global shader state.
const DEFAULT_LIGHTS_FRAGMENT_BEGIN = THREE.ShaderChunk.lights_fragment_begin;
const DEFAULT_LIGHTS_PARS_BEGIN = THREE.ShaderChunk.lights_pars_begin;

/**
 * World scale: 1 world unit = 10 meters.
 * 1650u = 16.5 km directional shadow horizon spanning street-level architecture,
 * downtown skyline, Davao Coastal Road, Bucana Bridge, and SIDC Samal-Davao Bridge.
 */
export const CSM_MAX_SHADOW_FAR_UNITS = 1650;
export const CSM_CASCADE_COUNT = 3;
export const CSM_SHADOW_MAP_SIZE = 2048;

/**
 * Per-cascade Three.js shadow camera layers:
 * - Cascade 0 (~0 - 280m): default Layer 0 (all shadow casters: street houses, roofs, palms, vehicles, bridges, towers)
 * - Cascade 1 (~280m - 1.95km): Layer 1 (urban midrises/towers, flat roofs, bridges/viaducts, landmarks, tall foliage)
 * - Cascade 2 (~1.95km - 16.5km): Layer 2 (skyline/commercial blocks, bridges/viaducts, major architectural landmarks)
 */
export const CSM_MID_CASCADE_SHADOW_LAYER = 1;
export const CSM_FAR_CASCADE_SHADOW_LAYER = 2;

export interface CsmCelestialSyncResult {
  /** Normalized light ray direction pointing FROM celestial source TOWARD ground (y < 0). */
  rayDirection: [number, number, number];
  /** Active celestial body unit vector pointing TOWARD sun/moon (y > 0). */
  bodyDirection: [number, number, number];
  isMoonlit: boolean;
  colorHex: string;
  intensity: number;
  cascadeBiases: [number, number, number];
  cascadeNormalBiases: [number, number, number];
}

export interface SelectiveHdrPostSchedule {
  bloomThreshold: number;
  bloomStrength: number;
  bloomRadius: number;
  gtaoBlendIntensity: number;
}

/**
 * Enables mid-range (Cascade 1) and/or far-vista (Cascade 2) CSM shadow camera layers
 * on all shadow-casting objects (`castShadow === true`) under `root`.
 */
export function enableCsmCascadeLayers(
  root: THREE.Object3D,
  options: { mid?: boolean; far?: boolean }
): number {
  let count = 0;
  root.traverse((obj) => {
    if (!obj.castShadow) return;
    if (options.mid) obj.layers.enable(CSM_MID_CASCADE_SHADOW_LAYER);
    if (options.far) obj.layers.enable(CSM_FAR_CASCADE_SHADOW_LAYER);
    count += 1;
  });
  return count;
}

/**
 * Determines whether the hardware-GPU CSM + EffectComposer pipeline should be active.
 * Strictly bypassed when `isSoftwareGl` is true unless an explicit internal diagnostic
 * query parameter (`?testHardwarePipeline=1`) is requested.
 */
export function shouldUseHardwareRenderingPipeline(
  isSoftwareGl: boolean,
  searchParamsStr = ''
): boolean {
  if (!isSoftwareGl) return true;
  if (!searchParamsStr) return false;
  const params = new URLSearchParams(
    searchParamsStr.startsWith('?') ? searchParamsStr : `?${searchParamsStr}`
  );
  return params.get('testHardwarePipeline') === '1';
}

/**
 * Custom 3-cascade split callback tailored to Davao Vista 3D (1u = 10m):
 * - Cascade 0 (~0 - 280m): razor-sharp street-level architecture, bridge cables/parapets, palms & vehicles
 * - Cascade 1 (~280m - 1.95km): dense urban blocks, river bridges, coastal viaduct & waterfront parks
 * - Cascade 2 (~1.95km - 16.5km): wide multi-kilometer skyline, SIDC & Bucana bridges & foothill vistas
 * Adapts monotonically even when adaptive cameraNear climbs at orbital altitudes.
 */
export function computeCsmCustomSplits(
  cascades: number,
  cameraNear: number,
  cameraFar: number,
  target: number[]
): number[] {
  target.length = 0;
  const safeFar = Math.max(cameraNear + 10, cameraFar);
  const safeNear = Math.max(0.1, Math.min(cameraNear, safeFar - 5));

  if (cascades <= 1) {
    target.push(1);
    return target;
  }

  if (cascades === 3) {
    const split0Dist = Math.min(
      safeFar - 90,
      Math.max(safeNear + 24, safeFar * 0.017)
    );
    const split1Dist = Math.min(
      safeFar - 35,
      Math.max(split0Dist + 115, safeFar * 0.118)
    );
    target.push(
      THREE.MathUtils.clamp(split0Dist / safeFar, 0.005, 0.85),
      THREE.MathUtils.clamp(split1Dist / safeFar, 0.02, 0.95),
      1
    );
    if (target[1] <= target[0]) {
      target[1] = Math.min(0.96, target[0] + 0.08);
    }
    return target;
  }

  // Fallback practical logarithmic/uniform blend for arbitrary cascade counts
  for (let i = 1; i < cascades; i++) {
    const t = i / cascades;
    const logBreak = (safeNear * Math.pow(safeFar / safeNear, t)) / safeFar;
    const uniBreak = (safeNear + (safeFar - safeNear) * t) / safeFar;
    target.push(THREE.MathUtils.lerp(uniBreak, logBreak, 0.72));
  }
  target.push(1);
  return target;
}

/**
 * Converts Davao Vista 3D's celestial lighting config into CSM ray direction and
 * grazing-angle-safe per-cascade shadow biases (preventing shadow acne at 5.8 deg sunset
 * while keeping parapet, pier, and palm-frond contact shadows tight).
 */
export function computeCsmCelestialSync(
  cfg: Pick<
    CelestialLightingConfig,
    'sunDir' | 'moonDir' | 'sunColor' | 'sunIntensity'
  >
): CsmCelestialSyncResult {
  const isMoonlit = cfg.sunDir[1] < -0.02;
  const activeBody = isMoonlit ? cfg.moonDir : cfg.sunDir;

  // Clamp minimum elevation to ~3.6 deg so horizon sunset shadows project long dramatic
  // silhouettes without degenerate grazing projection matrices.
  const clampedY = Math.max(0.064, activeBody[1]);
  const rx = -activeBody[0];
  const ry = -clampedY;
  const rz = -activeBody[2];
  const len = Math.hypot(rx, ry, rz) || 1;

  // Slightly increase slope bias at low sun angles (e.g. 5.8 deg sunset) to prevent facade acne
  const lowSunFactor = THREE.MathUtils.clamp((0.25 - clampedY) / 0.2, 0, 1);

  return {
    rayDirection: [rx / len, ry / len, rz / len],
    bodyDirection: [activeBody[0], clampedY, activeBody[2]],
    isMoonlit,
    colorHex: cfg.sunColor,
    intensity: cfg.sunIntensity,
    cascadeBiases: [
      -0.00016 - lowSunFactor * 0.00008,
      -0.0003 - lowSunFactor * 0.00012,
      -0.00052 - lowSunFactor * 0.00018,
    ],
    cascadeNormalBiases: [
      0.018 + lowSunFactor * 0.01,
      0.042 + lowSunFactor * 0.018,
      0.095 + lowSunFactor * 0.035,
    ],
  };
}

/**
 * Returns true if a Three.js Material uses `ShaderChunk.lights_fragment_begin`
 * and therefore MUST have `USE_CSM` configured when `CSM` is active (preventing
 * 3x directional over-lighting from the 3 cascade DirectionalLights).
 */
export function isLitPbrOrLambertMaterial(material: THREE.Material): boolean {
  const m = material as THREE.Material & {
    isMeshStandardMaterial?: boolean;
    isMeshPhysicalMaterial?: boolean;
    isMeshLambertMaterial?: boolean;
    isMeshPhongMaterial?: boolean;
    isMeshToonMaterial?: boolean;
    isShaderMaterial?: boolean;
    isRawShaderMaterial?: boolean;
  };
  if (m.isShaderMaterial || m.isRawShaderMaterial) return false;
  return Boolean(
    m.isMeshStandardMaterial ||
      m.isMeshPhysicalMaterial ||
      m.isMeshLambertMaterial ||
      m.isMeshPhongMaterial ||
      m.isMeshToonMaterial
  );
}

/**
 * Idempotently registers a lit material with `CSM` while preserving any existing
 * `onBeforeCompile` shader hooks (e.g., cloud shadows, wet road speculars, 3D interior
 * curtain-wall room parallax) and composing a collision-free `customProgramCacheKey`.
 */
export function registerMaterialWithCSM(
  csm: CSM,
  material: THREE.Material | null | undefined
): boolean {
  if (!material || !isLitPbrOrLambertMaterial(material)) return false;
  if (material.userData?.__csmRegistered === csm) return false;

  const prevOnBeforeCompile = material.onBeforeCompile;
  const hasOwnCacheKey = Object.prototype.hasOwnProperty.call(
    material,
    'customProgramCacheKey'
  );
  const prevCacheKey =
    hasOwnCacheKey && typeof material.customProgramCacheKey === 'function'
      ? material.customProgramCacheKey.bind(material)
      : null;
  const prevCompileSource =
    !hasOwnCacheKey &&
    typeof prevOnBeforeCompile === 'function' &&
    prevOnBeforeCompile !== THREE.Material.prototype.onBeforeCompile
      ? prevOnBeforeCompile.toString()
      : '';

  csm.setupMaterial(material);
  const csmOnBeforeCompile = material.onBeforeCompile;

  material.onBeforeCompile = function (
    shader: THREE.WebGLProgramParametersWithUniforms,
    renderer: THREE.WebGLRenderer
  ) {
    if (prevOnBeforeCompile) {
      prevOnBeforeCompile.call(this, shader, renderer);
    }
    csmOnBeforeCompile.call(this, shader, renderer);
  };

  material.customProgramCacheKey = function () {
    const base = prevCacheKey ? prevCacheKey() : prevCompileSource;
    return `${base}|csm-${csm.cascades}-${csm.fade ? 1 : 0}`;
  };

  material.userData = material.userData || {};
  material.userData.__csmRegistered = csm;
  material.userData.__prevOnBeforeCompile = prevOnBeforeCompile;
  material.needsUpdate = true;
  return true;
}

/**
 * Traverses a scene or subtree and registers all lit PBR/Lambert materials with `CSM`.
 */
export function registerSceneMaterialsWithCSM(
  csm: CSM,
  root: THREE.Object3D
): number {
  let registeredCount = 0;
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.material) return;
    if (Array.isArray(mesh.material)) {
      for (let i = 0; i < mesh.material.length; i++) {
        if (registerMaterialWithCSM(csm, mesh.material[i])) {
          registeredCount += 1;
        }
      }
    } else if (registerMaterialWithCSM(csm, mesh.material)) {
      registeredCount += 1;
    }
  });
  return registeredCount;
}

/**
 * Determines whether an object is non-occluding (sky domes, transparent decals,
 * weather particles, or alpha-cutout cards) for AO filtering tests and diagnostics.
 */
export function shouldSkipGTAOForObject(obj: THREE.Object3D): boolean {
  let cur: THREE.Object3D | null = obj;
  while (cur) {
    if (cur.userData?.skipGTAO === true) return true;
    cur = cur.parent;
  }

  const anyObj = obj as THREE.Object3D & {
    isPoints?: boolean;
    isLine?: boolean;
    isLine2?: boolean;
    isSprite?: boolean;
    material?: THREE.Material | THREE.Material[];
  };
  if (anyObj.isPoints || anyObj.isLine || anyObj.isLine2 || anyObj.isSprite) {
    return true;
  }

  const mat = anyObj.material;
  if (!mat) return false;

  const checkMat = (m: THREE.Material): boolean => {
    if (m.userData?.skipGTAO === true) return true;
    if (m.transparent && m.opacity < 0.98) return true;
    if (m.alphaTest > 0) return true;
    if (!m.depthWrite) return true;
    return false;
  };

  if (Array.isArray(mat)) {
    return mat.some(checkMat);
  }
  return checkMat(mat);
}

/**
 * Calibrates high-threshold linear HDR `UnrealBloomPass` + subtle `GTAOPass` blend
 * across all time-of-day presets:
 * - Daylight (`morning`/`midday`/`afternoon`): high threshold (`1.74`) stays strictly above
 *   sunlit white concrete/limestone (`~1.35 - 1.52` linear) so concrete never washes out.
 * - `sunset`: threshold (`1.26`) catches the blazing horizon solar disc, tight golden ocean
 *   wave solar glints, aviation strobes, and early bridge crown LEDs while 5.8 deg sunlit
 *   concrete stays `< 0.85` linear.
 * - `twilight`/`night`: threshold (`1.04 - 1.12`) lets bridge pylon crosses/crowns, curtain-wall
 *   3D interiors, waterfront/market festoon LEDs, and aviation beacons radiate naturally.
 */
export function computeSelectiveHdrBloomSchedule(
  lightingId: CelestialLightingConfig['id'],
  nightLightStrength: number,
  rainIntensity = 0
): SelectiveHdrPostSchedule {
  const rainDamp = 1 - THREE.MathUtils.clamp(rainIntensity, 0, 1) * 0.18;

  switch (lightingId) {
    case 'midday':
    case 'afternoon':
      return {
        bloomThreshold: 1.74,
        bloomStrength: 0.18 * rainDamp,
        bloomRadius: 0.34,
        gtaoBlendIntensity: 0.38,
      };
    case 'morning':
      return {
        bloomThreshold: 1.68,
        bloomStrength: 0.21 * rainDamp,
        bloomRadius: 0.36,
        gtaoBlendIntensity: 0.38,
      };
    case 'sunset':
      return {
        bloomThreshold: 1.26,
        bloomStrength: 0.34 * rainDamp,
        bloomRadius: 0.42,
        gtaoBlendIntensity: 0.36,
      };
    case 'twilight':
      return {
        bloomThreshold: 1.12,
        bloomStrength: 0.38 * rainDamp,
        bloomRadius: 0.44,
        gtaoBlendIntensity: 0.28,
      };
    case 'night':
    default: {
      const nightBoost = THREE.MathUtils.clamp(nightLightStrength, 0, 1);
      return {
        bloomThreshold: THREE.MathUtils.lerp(1.35, 1.04, nightBoost),
        bloomStrength: THREE.MathUtils.lerp(0.24, 0.42, nightBoost) * rainDamp,
        bloomRadius: 0.46,
        gtaoBlendIntensity: THREE.MathUtils.lerp(0.34, 0.23, nightBoost),
      };
    }
  }
}

/**
 * Zero-extra-geometry-pass `GTAOPass` subclass that reconstructs view normals analytically
 * from `RenderPass`'s hardware `DepthTexture` (`NORMAL_VECTOR_TYPE = 0`, `_renderGBuffer = false`).
 * Eliminates re-rendering 220,000+ buildings with `MeshNormalMaterial` while naturally respecting
 * `alphaTest` foliage cutouts and skipping `depthWrite: false` sky/river/decal surfaces.
 */
class DepthDrivenGTAOPass extends GTAOPass {
  constructor(
    scene: THREE.Scene,
    camera: THREE.Camera,
    width: number,
    height: number,
    initialDepthTexture: THREE.DepthTexture
  ) {
    super(scene, camera, width, height, { depthTexture: initialDepthTexture });
  }

  override render(
    renderer: THREE.WebGLRenderer,
    writeBuffer: THREE.WebGLRenderTarget,
    readBuffer: THREE.WebGLRenderTarget,
    deltaTime: number,
    maskActive: boolean
  ): void {
    const activeDepth = readBuffer.depthTexture;
    if (activeDepth && activeDepth !== this.depthTexture) {
      this.depthTexture = activeDepth;
      this.gtaoMaterial.uniforms.tDepth.value = activeDepth;
      this.pdMaterial.uniforms.tDepth.value = activeDepth;
      this.depthRenderMaterial.uniforms.tDepth.value = activeDepth;
    }
    super.render(renderer, writeBuffer, readBuffer, deltaTime, maskActive);
  }

  override dispose(): void {
    super.dispose();
    this.gtaoMaterial.dispose();
    this.blendMaterial.dispose();
  }
}

function hardenPostProcessingShaders(
  gtaoPass: GTAOPass,
  bloomPass: UnrealBloomPass,
  smaaPass: SMAAPass
): void {
  const safeDepthNormalGlsl = `vec3 rawNorm = cross(dpdx, dpdy);
			float rawNormLenSq = dot(rawNorm, rawNorm);
			return rawNormLenSq > 1e-12 ? rawNorm * inversesqrt(rawNormLenSq) : vec3(0.0, 0.0, 1.0);`;

  // 1. Harden GTAOShader against zero-length normal/horizon NaNs and skip raymarching beyond 3.65 km
  gtaoPass.gtaoMaterial.fragmentShader = gtaoPass.gtaoMaterial.fragmentShader
    .replace('return normalize(cross(dpdx, dpdy));', safeDepthNormalGlsl)
    .replace(
      `vec3 viewPos = getViewPosition(vUv, depth);\n\t\t\tvec3 viewNormal = getViewNormal(vUv);`,
      `vec3 viewPos = getViewPosition(vUv, depth);\n\t\t\tif (-viewPos.z > 365.0) {\n\t\t\t\tdiscard;\n\t\t\t\treturn;\n\t\t\t}\n\t\t\tvec3 viewNormal = getViewNormal(vUv);`
    )
    .replaceAll(
      'float sampleCosHorizon = dot(viewDir, normalize(viewDelta));',
      'float vdLenSq = dot(viewDelta, viewDelta); float sampleCosHorizon = vdLenSq > 1e-10 ? dot(viewDir, viewDelta * inversesqrt(vdLenSq)) : -1.0;'
    )
    .replace(
      'vec2 sinHorizons = sqrt(1. - cosHorizons * cosHorizons);',
      'cosHorizons = clamp(cosHorizons, vec2(-0.9999), vec2(0.9999)); vec2 sinHorizons = sqrt(max(vec2(0.0), 1. - cosHorizons * cosHorizons));'
    )
    .replace(
      'ao = pow(ao, scale);',
      'ao = pow(max(ao, 0.0), scale); ao = mix(ao, 1.0, smoothstep(180.0, 360.0, -viewPos.z));'
    );
  gtaoPass.gtaoMaterial.needsUpdate = true;

  // 2. Harden PoissonDenoiseShader against sky/horizon depth = 1.0 normal NaNs and distant ocean pixels
  gtaoPass.pdMaterial.fragmentShader = gtaoPass.pdMaterial.fragmentShader
    .replace('return normalize(cross(dpdx, dpdy));', safeDepthNormalGlsl)
    .replace(
      `vec4 sampleTexel = textureLod(tDiffuse, sampleUv, 0.0);\n\t\t\tfloat sampleDepth = getDepth(sampleUv);`,
      `float sampleDepth = getDepth(sampleUv);\n\t\t\tif (sampleDepth >= 0.999999) return;\n\t\t\tvec4 sampleTexel = textureLod(tDiffuse, sampleUv, 0.0);`
    )
    .replace(
      `float depth = getDepth(vUv.xy);\n\t\t\tvec3 viewNormal = getViewNormal(vUv);\n\t\t\tif (depth == 1. || dot(viewNormal, viewNormal) == 0.) {\n\t\t\t\tdiscard;\n\t\t\t\treturn;\n\t\t\t}\n\t\t\tvec4 texel = textureLod(tDiffuse, vUv, 0.0);\n\t\t\tvec3 center = texel.rgb;\n\t\t\tvec3 viewPos = getViewPosition(vUv, depth);`,
      `float depth = getDepth(vUv.xy);\n\t\t\tif (depth >= 0.999999) {\n\t\t\t\tdiscard;\n\t\t\t\treturn;\n\t\t\t}\n\t\t\tvec3 viewPos = getViewPosition(vUv, depth);\n\t\t\tif (-viewPos.z > 365.0) {\n\t\t\t\tdiscard;\n\t\t\t\treturn;\n\t\t\t}\n\t\t\tvec3 viewNormal = getViewNormal(vUv);\n\t\t\tif (dot(viewNormal, viewNormal) < 1e-6) {\n\t\t\t\tdiscard;\n\t\t\t\treturn;\n\t\t\t}\n\t\t\tvec4 texel = textureLod(tDiffuse, vUv, 0.0);\n\t\t\tvec3 center = texel.rgb;`
    );
  gtaoPass.pdMaterial.needsUpdate = true;

  // 3. Clamp extreme HalfFloat HDR spikes before UnrealBloomPass 5-mip Gaussian pyramid
  bloomPass.materialHighPassFilter.fragmentShader =
    bloomPass.materialHighPassFilter.fragmentShader.replace(
      'vec4 texel = texture2D( tDiffuse, vUv );',
      'vec4 texel = texture2D( tDiffuse, vUv ); texel.rgb = clamp( texel.rgb, vec3( 0.0 ), vec3( 48.0 ) );'
    );
  bloomPass.materialHighPassFilter.needsUpdate = true;

  // 4. Guard SMAABlendShader gamma pow() against zero/negative linear HDR values
  const smaaAny = smaaPass as unknown as {
    _materialBlend?: THREE.ShaderMaterial;
  };
  if (smaaAny._materialBlend) {
    smaaAny._materialBlend.fragmentShader = smaaAny._materialBlend.fragmentShader
      .replace('C.xyz = pow(C.xyz, vec3(2.2));', 'C.xyz = pow(max(C.xyz, vec3(0.0)), vec3(2.2));')
      .replace('Cop.xyz = pow(Cop.xyz, vec3(2.2));', 'Cop.xyz = pow(max(Cop.xyz, vec3(0.0)), vec3(2.2));')
      .replace(
        'mixed.xyz = pow(mixed.xyz, vec3(1.0 / 2.2));',
        'mixed.xyz = pow(max(mixed.xyz, vec3(0.0)), vec3(1.0 / 2.2));'
      );
    smaaAny._materialBlend.needsUpdate = true;
  }
}

function syncComposerDepthTextureSizes(composer: EffectComposer): void {
  for (const rt of [composer.renderTarget1, composer.renderTarget2]) {
    const dt = rt.depthTexture;
    if (dt && dt.image) {
      if (dt.image.width !== rt.width || dt.image.height !== rt.height) {
        dt.image.width = rt.width;
        dt.image.height = rt.height;
        dt.dispose();
      }
    }
  }
}

export interface HardwareShadowAndPostPipeline {
  readonly csm: CSM;
  readonly composer: EffectComposer;
  readonly gtaoPass: GTAOPass;
  readonly bloomPass: UnrealBloomPass;
  readonly smaaPass: SMAAPass;
  readonly outputPass: OutputPass;
  syncLighting: (cfg: CelestialLightingConfig, rainIntensity?: number) => void;
  syncCameraFrustums: () => void;
  registerMaterialsUnder: (root: THREE.Object3D) => number;
  setSize: (cssWidth: number, cssHeight: number, pixelRatio: number) => void;
  renderFrame: (dtSeconds: number) => void;
  dispose: () => void;
}

export function createHardwareShadowAndPostPipeline(params: {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  cssWidth: number;
  cssHeight: number;
  initialLighting: CelestialLightingConfig;
  isSoftwareDiagnostic?: boolean;
}): HardwareShadowAndPostPipeline {
  const {
    renderer,
    scene,
    camera,
    cssWidth,
    cssHeight,
    initialLighting,
    isSoftwareDiagnostic = false,
  } = params;

  const initSync = computeCsmCelestialSync(initialLighting);
  const csm = new CSM({
    camera,
    parent: scene,
    cascades: CSM_CASCADE_COUNT,
    maxFar: CSM_MAX_SHADOW_FAR_UNITS,
    mode: 'custom',
    customSplitsCallback: computeCsmCustomSplits,
    shadowMapSize: isSoftwareDiagnostic ? 512 : CSM_SHADOW_MAP_SIZE,
    shadowBias: initSync.cascadeBiases[0],
    lightDirection: new THREE.Vector3(
      initSync.rayDirection[0],
      initSync.rayDirection[1],
      initSync.rayDirection[2]
    ),
    lightIntensity: initSync.intensity,
    lightNear: 0.5,
    lightFar: 3400,
    lightMargin: 480,
  });
  csm.fade = false;

  // Cascade 0 uses default Layer 0 (all close-up street houses, roofs, foliage, vehicles & bridges).
  // Cascade 1 & Cascade 2 selectively filter to urban blocks, tall foliage, bridges & hero landmarks.
  if (csm.lights[1]) {
    csm.lights[1].shadow.camera.layers.set(CSM_MID_CASCADE_SHADOW_LAYER);
  }
  if (csm.lights[2]) {
    csm.lights[2].shadow.camera.layers.set(CSM_FAR_CASCADE_SHADOW_LAYER);
  }

  for (let i = 0; i < csm.lights.length; i++) {
    const light = csm.lights[i];
    light.color.set(initSync.colorHex);
    light.intensity = initSync.intensity;
    light.shadow.bias = initSync.cascadeBiases[i] ?? initSync.cascadeBiases[2];
    light.shadow.normalBias =
      initSync.cascadeNormalBiases[i] ?? initSync.cascadeNormalBiases[2];
  }

  const pixelRatio = renderer.getPixelRatio();
  const effW = Math.max(1, Math.round(cssWidth * pixelRatio));
  const effH = Math.max(1, Math.round(cssHeight * pixelRatio));

  // Linear HalfFloat HDR EffectComposer with attached DepthTexture so GTAOPass reuses RenderPass depth:
  // RenderPass -> DepthDrivenGTAOPass -> UnrealBloomPass -> SMAAPass -> OutputPass (ACES Filmic + sRGB)
  const baseDepthTexture = new THREE.DepthTexture(effW, effH);
  baseDepthTexture.format = THREE.DepthStencilFormat;
  baseDepthTexture.type = THREE.UnsignedInt248Type;
  baseDepthTexture.minFilter = THREE.NearestFilter;
  baseDepthTexture.magFilter = THREE.NearestFilter;
  baseDepthTexture.generateMipmaps = false;

  const baseRenderTarget = new THREE.WebGLRenderTarget(effW, effH, {
    type: THREE.HalfFloatType,
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    depthBuffer: true,
    stencilBuffer: true,
    depthTexture: baseDepthTexture,
  });
  baseRenderTarget.texture.name = 'EffectComposer.rt1';

  const composer = new EffectComposer(renderer, baseRenderTarget);
  composer.setPixelRatio(pixelRatio);
  composer.setSize(cssWidth, cssHeight);
  syncComposerDepthTextureSizes(composer);

  const renderPass = new RenderPass(scene, camera);
  composer.addPass(renderPass);

  const gtaoPass = new DepthDrivenGTAOPass(
    scene,
    camera,
    effW,
    effH,
    composer.renderTarget1.depthTexture!
  );
  gtaoPass.output = GTAOPass.OUTPUT.Default;
  // Calibrated in world units (1u = 10m): 1.65u = 16.5m occlusion radius, 2.4u = 24m thickness
  gtaoPass.updateGtaoMaterial({
    radius: 1.65,
    distanceExponent: 1.35,
    thickness: 2.4,
    distanceFallOff: 1.0,
    scale: 1.0,
    samples: isSoftwareDiagnostic ? 6 : 16,
    screenSpaceRadius: false,
  });
  gtaoPass.updatePdMaterial({
    lumaPhi: 10,
    depthPhi: 2,
    normalPhi: 3,
    radius: isSoftwareDiagnostic ? 4 : 6,
    radiusExponent: 2,
    rings: isSoftwareDiagnostic ? 1 : 2,
    samples: isSoftwareDiagnostic ? 6 : 12,
  });
  composer.addPass(gtaoPass);

  const initPost = computeSelectiveHdrBloomSchedule(
    initialLighting.id,
    initialLighting.nightLightStrength,
    0
  );
  gtaoPass.blendIntensity = initPost.gtaoBlendIntensity;

  const bloomPass = new UnrealBloomPass(
    new THREE.Vector2(effW, effH),
    initPost.bloomStrength,
    initPost.bloomRadius,
    initPost.bloomThreshold
  );
  composer.addPass(bloomPass);

  const smaaPass = new SMAAPass();
  composer.addPass(smaaPass);

  const outputPass = new OutputPass();
  composer.addPass(outputPass);

  hardenPostProcessingShaders(gtaoPass, bloomPass, smaaPass);

  let lastCamNear = camera.near;
  let lastCamFar = camera.far;
  let lastCamFov = camera.fov;
  let lastCamAspect = camera.aspect;

  const syncCameraFrustums = () => {
    lastCamNear = camera.near;
    lastCamFar = camera.far;
    lastCamFov = camera.fov;
    lastCamAspect = camera.aspect;
    csm.updateFrustums();
  };

  const syncLighting = (cfg: CelestialLightingConfig, rainIntensity = 0) => {
    const sync = computeCsmCelestialSync(cfg);
    csm.lightDirection.set(
      sync.rayDirection[0],
      sync.rayDirection[1],
      sync.rayDirection[2]
    );
    for (let i = 0; i < csm.lights.length; i++) {
      const light = csm.lights[i];
      light.color.set(sync.colorHex);
      light.intensity = sync.intensity;
      light.shadow.bias = sync.cascadeBiases[i] ?? sync.cascadeBiases[2];
      light.shadow.normalBias =
        sync.cascadeNormalBiases[i] ?? sync.cascadeNormalBiases[2];
    }

    const postCfg = computeSelectiveHdrBloomSchedule(
      cfg.id,
      cfg.nightLightStrength,
      rainIntensity
    );
    bloomPass.threshold = postCfg.bloomThreshold;
    bloomPass.strength = postCfg.bloomStrength;
    bloomPass.radius = postCfg.bloomRadius;
    gtaoPass.blendIntensity = postCfg.gtaoBlendIntensity;
  };

  const registerMaterialsUnder = (root: THREE.Object3D): number =>
    registerSceneMaterialsWithCSM(csm, root);

  const setSize = (
    nextCssWidth: number,
    nextCssHeight: number,
    nextPixelRatio: number
  ) => {
    composer.setPixelRatio(nextPixelRatio);
    composer.setSize(nextCssWidth, nextCssHeight);
    syncComposerDepthTextureSizes(composer);
    syncCameraFrustums();
  };

  const gl = renderer.getContext();

  const renderFrame = (dtSeconds: number) => {
    if (
      Math.abs(camera.near - lastCamNear) > 1e-4 ||
      Math.abs(camera.far - lastCamFar) > 1e-2 ||
      Math.abs(camera.fov - lastCamFov) > 1e-3 ||
      Math.abs(camera.aspect - lastCamAspect) > 1e-4
    ) {
      syncCameraFrustums();
    }
    camera.updateMatrixWorld();
    csm.update();

    if (!isSoftwareDiagnostic) {
      composer.render(dtSeconds);
      return;
    }

    // In software-WebGL diagnostic verification, flush command batches between passes
    // so headless SwiftShader never triggers Chromium's GPU watchdog timeout.
    const prevRenderTarget = renderer.getRenderTarget();
    for (let i = 0; i < composer.passes.length; i++) {
      const pass = composer.passes[i];
      if (!pass.enabled) continue;
      pass.renderToScreen =
        composer.renderToScreen && composer.isLastEnabledPass(i);
      pass.render(
        renderer,
        composer.writeBuffer,
        composer.readBuffer,
        dtSeconds,
        false
      );
      if (pass.needsSwap) {
        composer.swapBuffers();
      }
      gl.flush();
    }
    renderer.setRenderTarget(prevRenderTarget);
  };

  const dispose = () => {
    for (let i = 0; i < csm.lights.length; i++) {
      csm.lights[i].shadow.map?.dispose();
    }
    csm.remove();
    csm.dispose();
    THREE.ShaderChunk.lights_fragment_begin = DEFAULT_LIGHTS_FRAGMENT_BEGIN;
    THREE.ShaderChunk.lights_pars_begin = DEFAULT_LIGHTS_PARS_BEGIN;

    gtaoPass.dispose();
    bloomPass.dispose();
    smaaPass.dispose();
    outputPass.dispose();
    composer.renderTarget1.depthTexture?.dispose();
    composer.renderTarget2.depthTexture?.dispose();
    composer.dispose();
  };

  return {
    csm,
    composer,
    gtaoPass,
    bloomPass,
    smaaPass,
    outputPass,
    syncLighting,
    syncCameraFrustums,
    registerMaterialsUnder,
    setSize,
    renderFrame,
    dispose,
  };
}
