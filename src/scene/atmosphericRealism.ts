import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import {
  sampleRenderedTerrainWorldY,
  type CelestialLightingConfig,
} from './davaoGeo';
import type { WeatherModulatedState } from './weatherAndDroneTours';

// ============================================================================
// SHARED SYNCHRONIZED CLOUD-DECK & SHADOW CONSTANTS
// ============================================================================

/** Low trade-wind cumulus humilis/mediocris condensation deck altitude in world units (1u = 10m) */
export const CLOUD_LOW_ALT_UNITS = 148.0;
/** Upper cumulus congestus / highland cloud deck altitude in world units (above Mt. Apo at default exag) */
export const CLOUD_HIGH_ALT_UNITS = 565.0;

/** Wrapping horizontal domain (in world units) for seamless 3D low & high cumulus decks */
export const CLOUD_LOW_DOMAIN_UNITS = 3600.0; // 36 km wrapping domain (16x integer noise period of 225u)
export const CLOUD_HIGH_DOMAIN_UNITS = 5400.0; // 54 km wrapping domain (12x integer noise period of 450u)

/** Synchronized trade-wind drift velocities (world units / sec: blowing ENE -> WSW toward Mt. Apo) */
export const CLOUD_LOW_WIND_VEL: readonly [number, number] = [-1.85, 0.72];
export const CLOUD_HIGH_WIND_VEL: readonly [number, number] = [-2.65, 1.06];

export interface CrepuscularBeamProfile {
  /** Sky-dome radial god-ray scattering strength (0..1) */
  skyRayIntensity: number;
  /** 3D western-highland volumetric shaft opacity (0..1) */
  worldShaftOpacity: number;
  /** Core golden-amber sunbeam color (linear RGB hex) */
  coreColorHex: string;
  /** Soft warm rose-gold outer fringe color (linear RGB hex) */
  fringeColorHex: string;
}

export interface InteriorRoomHitResult {
  /** Hit position inside normalized room box: x in [0,1], y in [0,1], z in [0, roomDepth] */
  hitX: number;
  hitY: number;
  hitZ: number;
  /** Surface normal tag of the intersected room plane */
  surface: 'ceiling' | 'floor' | 'side-wall' | 'back-wall';
  /** Ray parametric distance inside normalized room space */
  tHit: number;
}

export interface AtmosphericRealismSystem {
  group: THREE.Group;
  lowCumulusCount: number;
  highCumulusCount: number;
  sunbeamShaftCount: number;
  readonly lowCumulusVisible: boolean;
  readonly highCumulusVisible: boolean;
  updateAtmosphere: (
    weatherState: WeatherModulatedState,
    terrainExaggeration: number
  ) => void;
  updateExaggeration: (terrainExaggeration: number) => void;
  updateFrame: (elapsedSeconds: number, cameraPos: THREE.Vector3) => void;
  dispose: () => void;
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function smoothstep(e0: number, e1: number, x: number): number {
  const t = clamp((x - e0) / Math.max(1e-6, e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
}

function posMod(n: number, m: number): number {
  return ((n % m) + m) % m;
}

// ============================================================================
// 1. BIT-EXACT FLOAT32 POLYNOMIAL HASH & PERIODIC CUMULUS DENSITY FIELD
//    Matches GLSL `cshHash289` 1:1 with zero `sin()` precision divergence!
// ============================================================================

export function hash289(ix: number, iz: number): number {
  const qx = posMod(Math.floor(ix), 289);
  const qz = posMod(Math.floor(iz), 289);
  let h = posMod((34 * qx + 1) * qx + qz, 289);
  h = posMod((34 * h + 1) * h, 289);
  const v = h / 41.0;
  return v - Math.floor(v);
}

export function periodicGridNoise2D(
  px: number,
  pz: number,
  periodCells: number,
  seedShiftX = 0,
  seedShiftZ = 0
): number {
  const ix0 = Math.floor(px);
  const iz0 = Math.floor(pz);
  const fx = px - ix0;
  const fz = pz - iz0;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);

  const w0x = posMod(ix0, periodCells) + seedShiftX;
  const w1x = posMod(ix0 + 1, periodCells) + seedShiftX;
  const w0z = posMod(iz0, periodCells) + seedShiftZ;
  const w1z = posMod(iz0 + 1, periodCells) + seedShiftZ;

  const a = hash289(w0x, w0z);
  const b = hash289(w1x, w0z);
  const c = hash289(w0x, w1z);
  const d = hash289(w1x, w1z);

  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

/**
 * Evaluates the lower trade-wind cumulus density field [0..1] at world XZ & time.
 * Tileable across `CLOUD_LOW_DOMAIN_UNITS` (3,600u = 16 cells of 225u).
 */
export function evaluateLowCumulusField(
  worldX: number,
  worldZ: number,
  elapsedSeconds = 0
): number {
  const sx = (worldX - CLOUD_LOW_WIND_VEL[0] * elapsedSeconds) / 225.0;
  const sz = (worldZ - CLOUD_LOW_WIND_VEL[1] * elapsedSeconds) / 225.0;
  const n1 = periodicGridNoise2D(sx, sz, 16, 3, 7);
  const n2 = periodicGridNoise2D(sx * 2.0 + 1.35, sz * 2.0 - 0.85, 32, 19, 41);
  const n3 = periodicGridNoise2D(sx * 4.0 - 0.6, sz * 4.0 + 1.7, 64, 53, 29);
  const n4 = periodicGridNoise2D(sx * 8.0 + 2.1, sz * 8.0 - 1.3, 128, 79, 61);
  return n1 * 0.34 + n2 * 0.34 + n3 * 0.22 + n4 * 0.10;
}

/**
 * Evaluates the upper cumulus congestus / mountain cloud density field [0..1] at world XZ & time.
 * Tileable across `CLOUD_HIGH_DOMAIN_UNITS` (5,400u = 12 cells of 450u).
 */
export function evaluateHighCumulusField(
  worldX: number,
  worldZ: number,
  elapsedSeconds = 0
): number {
  const sx = (worldX - CLOUD_HIGH_WIND_VEL[0] * elapsedSeconds) / 450.0;
  const sz = (worldZ - CLOUD_HIGH_WIND_VEL[1] * elapsedSeconds) / 450.0;
  const n1 = periodicGridNoise2D(sx, sz, 12, 67, 13);
  const n2 = periodicGridNoise2D(sx * 2.0 - 1.15, sz * 2.0 + 0.95, 24, 83, 37);
  const n3 = periodicGridNoise2D(sx * 4.0 + 0.75, sz * 4.0 - 1.45, 48, 101, 59);
  return n1 * 0.44 + n2 * 0.36 + n3 * 0.20;
}

/**
 * Projects a 3D surface point `(worldX, worldY, worldZ)` along the sun ray `sunDir`
 * up to a cloud deck at `cloudAltY`, returning the `(sampleX, sampleZ)` cloud coordinates
 * that occlude sunlight reaching that exact 3D slope/rooftop elevation.
 */
export function projectCloudShadowSampleXZ(
  worldX: number,
  worldY: number,
  worldZ: number,
  sunDir: readonly [number, number, number],
  cloudAltY: number
): { x: number; z: number } {
  const len = Math.hypot(sunDir[0], sunDir[1], sunDir[2]) || 1;
  const sx = sunDir[0] / len;
  const sy = sunDir[1] / len;
  const sz = sunDir[2] / len;
  // Cap low-angle graze factor so sunset shadows stretch realistically without shooting to infinity
  const safeSy = Math.max(0.18, sy);
  const deltaY = Math.max(16.0, cloudAltY - worldY);
  const rayScale = deltaY / safeSy;
  return {
    x: worldX + sx * rayScale,
    z: worldZ + sz * rayScale,
  };
}

/**
 * Computes calibrated cloud shadow strength [0..0.58] across all lighting & weather states.
 */
export function computeCloudShadowStrength(cfg: CelestialLightingConfig): number {
  const sunUp = smoothstep(-0.01, 0.22, cfg.sunDir[1]);
  const daylightGate = clamp(1.0 - cfg.nightLightStrength * 0.95, 0.0, 1.0);
  // Overcast rainstorms diffuse direct sunlight, softening crisp cumulus shadow edges
  const overcastDamp = 1.0 - smoothstep(0.76, 0.94, cfg.cloudCoverage) * 0.62;
  const baseStrength = 0.28 + cfg.cloudCoverage * 0.48;
  return clamp(sunUp * daylightGate * overcastDamp * baseStrength, 0.0, 0.62);
}

/**
 * Pure TypeScript mirror of `sampleMovingCloudShadow3D` for unit-testing sun-projected
 * cumulus shadow transmittance across Davao City & Mt. Apo slopes.
 */
export function evaluateCloudShadowTransmittance3D(
  worldX: number,
  worldY: number,
  worldZ: number,
  sunDir: readonly [number, number, number],
  cloudShadowStrength: number,
  elapsedSeconds = 0
): number {
  if (cloudShadowStrength <= 0.001) return 1.0;

  // Low trade-wind cumulus shadow fades smoothly for mountain slopes rising above the low cloud base
  const lowLayerGate = 1.0 - smoothstep(135.0, 210.0, worldY);
  let lowMask = 0.0;
  if (lowLayerGate > 0.005) {
    const pLow = projectCloudShadowSampleXZ(
      worldX,
      worldY,
      worldZ,
      sunDir,
      CLOUD_LOW_ALT_UNITS
    );
    const fLow = evaluateLowCumulusField(pLow.x, pLow.z, elapsedSeconds);
    lowMask = smoothstep(0.46, 0.66, fLow) * lowLayerGate;
  }

  // High cumulus congestus & highland cloud deck casts shadows across both city and Mt. Apo slopes!
  const pHigh = projectCloudShadowSampleXZ(
    worldX,
    worldY,
    worldZ,
    sunDir,
    CLOUD_HIGH_ALT_UNITS
  );
  const fHigh = evaluateHighCumulusField(pHigh.x, pHigh.z, elapsedSeconds);
  // Boost orographic cumulus shadow presence along western highland & Mt. Apo slopes (x < -900)
  const highlandBoost = smoothstep(-750.0, -2400.0, worldX) * 0.07;
  const highMask = smoothstep(0.48 - highlandBoost, 0.69 - highlandBoost, fHigh) * 0.92;

  const combinedOcclusion = clamp(1.0 - (1.0 - lowMask) * (1.0 - highMask), 0.0, 1.0);
  return 1.0 - combinedOcclusion * cloudShadowStrength;
}

// ============================================================================
// 2. GOLDEN CREPUSCULAR SUNBEAMS PROFILE (WESTERN HIGHLANDS AT SUNSET)
// ============================================================================

export function computeCrepuscularBeamProfile(
  cfg: CelestialLightingConfig,
  rainIntensity = 0
): CrepuscularBeamProfile {
  const rainDamp = clamp(1.0 - rainIntensity * 0.88, 0.0, 1.0);
  // Solar elevation sin(el) = sunDir[1]. Sunset has el = 5.8 deg -> sin(el) ~ 0.101, sunDir[0] ~ -0.994 (West).
  const sy = cfg.sunDir[1];
  const lowSunWindow =
    smoothstep(-0.035, 0.035, sy) * (1.0 - smoothstep(0.16, 0.36, sy));
  const westernAlignment = smoothstep(0.35, 0.92, -cfg.sunDir[0]);

  if (cfg.id === 'sunset') {
    return {
      skyRayIntensity: 0.94 * rainDamp,
      worldShaftOpacity: 0.88 * rainDamp,
      coreColorHex: '#ffcf70',
      fringeColorHex: '#ff7b3a',
    };
  }
  if (cfg.id === 'morning') {
    return {
      skyRayIntensity: 0.42 * rainDamp,
      worldShaftOpacity: 0.0, // Western highland 3D shafts strictly break over western ridges at sunset
      coreColorHex: '#ffe2a8',
      fringeColorHex: '#ff9e68',
    };
  }
  if (cfg.id === 'twilight') {
    return {
      skyRayIntensity: 0.28 * rainDamp,
      worldShaftOpacity: 0.20 * rainDamp * westernAlignment,
      coreColorHex: '#ff945c',
      fringeColorHex: '#c85a8e',
    };
  }

  return {
    skyRayIntensity: clamp(lowSunWindow * 0.55 * rainDamp, 0.0, 1.0),
    worldShaftOpacity: clamp(
      lowSunWindow * westernAlignment * 0.72 * rainDamp,
      0.0,
      1.0
    ),
    coreColorHex: '#ffd47e',
    fringeColorHex: '#ff8547',
  };
}

// ============================================================================
// 3. ANALYTIC 3D RAY-BOX INTERIOR ROOM-PARALLAX INTERSECTION (PURE TS MIRROR)
// ============================================================================

/**
 * Intersects a normalized view ray `(rayT, rayU, rayIntoRoom)` entering a building
 * window at `localU, localV` in `(0,1) x (0,1)` against a 3D interior room box
 * `[0, 1] x [0, 1] x [0, roomDepth]`.
 */
export function raycastInteriorRoomBox(
  localU: number,
  localV: number,
  rayT: number,
  rayU: number,
  rayIntoRoom: number,
  roomDepth = 0.85
): InteriorRoomHitResult {
  const u = clamp(localU, 0.001, 0.999);
  const v = clamp(localV, 0.001, 0.999);
  const dZ = Math.max(1e-4, rayIntoRoom);
  const depth = Math.max(0.15, roomDepth);

  const tSide =
    rayT >= 0
      ? (1.0 - u) / Math.max(1e-4, rayT)
      : u / Math.max(1e-4, -rayT);
  const tVert =
    rayU >= 0
      ? (1.0 - v) / Math.max(1e-4, rayU)
      : v / Math.max(1e-4, -rayU);
  const tBack = depth / dZ;

  const tHit = Math.min(tBack, Math.min(tSide, tVert));
  const hitX = clamp(u + rayT * tHit, 0, 1);
  const hitY = clamp(v + rayU * tHit, 0, 1);
  const hitZ = clamp(dZ * tHit, 0, depth);

  let surface: InteriorRoomHitResult['surface'] = 'back-wall';
  if (tVert <= tSide && tVert <= tBack) {
    surface = rayU >= 0 ? 'ceiling' : 'floor';
  } else if (tSide <= tBack) {
    surface = 'side-wall';
  }

  return { hitX, hitY, hitZ, surface, tHit };
}

// ============================================================================
// 4. SHARED GLSL CHUNKS FOR SUN-PROJECTED 3D CLOUD SHADOWS & INTERIOR PARALLAX
// ============================================================================

export const GLSL_SUN_PROJECTED_CLOUD_SHADOW_PARS = /* glsl */ `
uniform float uEnvTime;
uniform float uCloudShadowStrength;
uniform vec3 uCloudShadowSunDir;

float cshHash(vec2 p) {
  vec2 q = mod(floor(p), 289.0);
  float h = mod((34.0 * q.x + 1.0) * q.x + q.y, 289.0);
  h = mod((34.0 * h + 1.0) * h, 289.0);
  return fract(h / 41.0);
}

float cshNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(cshHash(i), cshHash(i + vec2(1.0, 0.0)), u.x),
    mix(cshHash(i + vec2(0.0, 1.0)), cshHash(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}

float cshPeriodicNoise(vec2 p, float periodCells, vec2 seedShift) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  vec2 w0 = mod(i, periodCells) + seedShift;
  vec2 w1 = mod(i + vec2(1.0), periodCells) + seedShift;
  float a = cshHash(vec2(w0.x, w0.y));
  float b = cshHash(vec2(w1.x, w0.y));
  float c = cshHash(vec2(w0.x, w1.y));
  float d = cshHash(vec2(w1.x, w1.y));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

float sampleMovingCloudOcclusion3D(vec3 worldPos) {
  if (uCloudShadowStrength <= 0.001) return 0.0;
  vec3 sDir = normalize(uCloudShadowSunDir);
  float safeSy = max(0.18, sDir.y);

  // Layer 1: Low trade-wind cumulus humilis/mediocris deck (~148u MSL)
  float lowGate = 1.0 - smoothstep(135.0, 210.0, worldPos.y);
  float lowMask = 0.0;
  if (lowGate > 0.005) {
    vec2 pLow = worldPos.xz + sDir.xz * (max(16.0, ${CLOUD_LOW_ALT_UNITS.toFixed(1)} - worldPos.y) / safeSy);
    vec2 sLow = (pLow - vec2(${CLOUD_LOW_WIND_VEL[0].toFixed(2)}, ${CLOUD_LOW_WIND_VEL[1].toFixed(2)}) * uEnvTime) / 225.0;
    float fLow =
      cshPeriodicNoise(sLow, 16.0, vec2(3.0, 7.0)) * 0.34 +
      cshPeriodicNoise(sLow * 2.0 + vec2(1.35, -0.85), 32.0, vec2(19.0, 41.0)) * 0.34 +
      cshPeriodicNoise(sLow * 4.0 + vec2(-0.60, 1.70), 64.0, vec2(53.0, 29.0)) * 0.22 +
      cshPeriodicNoise(sLow * 8.0 + vec2(2.10, -1.30), 128.0, vec2(79.0, 61.0)) * 0.10;
    lowMask = smoothstep(0.46, 0.66, fLow) * lowGate;
  }

  // Layer 2: Upper cumulus congestus & Mt. Apo / western highland cloud deck (~565u MSL)
  vec2 pHigh = worldPos.xz + sDir.xz * (max(16.0, ${CLOUD_HIGH_ALT_UNITS.toFixed(1)} - worldPos.y) / safeSy);
  vec2 sHigh = (pHigh - vec2(${CLOUD_HIGH_WIND_VEL[0].toFixed(2)}, ${CLOUD_HIGH_WIND_VEL[1].toFixed(2)}) * uEnvTime) / 450.0;
  float fHigh =
    cshPeriodicNoise(sHigh, 12.0, vec2(67.0, 13.0)) * 0.44 +
    cshPeriodicNoise(sHigh * 2.0 + vec2(-1.15, 0.95), 24.0, vec2(83.0, 37.0)) * 0.36 +
    cshPeriodicNoise(sHigh * 4.0 + vec2(0.75, -1.45), 48.0, vec2(101.0, 59.0)) * 0.20;
  float highlandBoost = smoothstep(-750.0, -2400.0, worldPos.x) * 0.07;
  float highMask = smoothstep(0.48 - highlandBoost, 0.69 - highlandBoost, fHigh) * 0.92;

  return clamp(1.0 - (1.0 - lowMask) * (1.0 - highMask), 0.0, 1.0);
}

float sampleMovingCloudShadow3D(vec3 worldPos) {
  return 1.0 - sampleMovingCloudOcclusion3D(worldPos) * uCloudShadowStrength;
}

vec3 applyCloudShadowTint3D(vec3 baseRgb, vec3 worldPos) {
  float occ = sampleMovingCloudOcclusion3D(worldPos) * uCloudShadowStrength;
  // Outdoor cloud shadows lose warm direct sun and retain cool tropical sky-dome bounce!
  vec3 shadowScale = mix(vec3(1.0), vec3(0.74, 0.86, 1.06) * (1.0 - occ), smoothstep(0.0, 0.28, occ));
  float scalarShade = 1.0 - occ;
  return baseRgb * mix(vec3(scalarShade), shadowScale, 0.72);
}

float sampleMovingCloudShadow(vec2 worldXZ) {
  return sampleMovingCloudShadow3D(vec3(worldXZ.x, 2.0, worldXZ.y));
}
`;

/**
 * Analytic 3D Ray-Box Interior Mapping Parallax Shader Chunk (`computeInteriorParallaxRadiance`).
 * Renders true 3D interior rooms (recessed glowing ceiling luminaires, polished floor with furniture/counter
 * silhouettes, back wall washed with warm/cool architectural lighting, side partition walls, & subtle blinds)
 * behind glazed high-rise curtain walls, condo balconies, commercial buildings, and multi-story shopping malls!
 */
export const GLSL_INTERIOR_PARALLAX_PARS = /* glsl */ `
float ipHash21(vec2 p) {
  vec2 q = mod(floor(p), 289.0);
  float h = mod((34.0 * q.x + 1.0) * q.x + q.y, 289.0);
  h = mod((34.0 * h + 1.0) * h, 289.0);
  return fract(h / 41.0);
}

vec3 computeInteriorParallaxRadiance(
  vec3 worldPos,
  vec3 worldNormal,
  vec2 roomGridCoord,
  float aspectWidthOverHeight,
  float roomDepthRatio,
  float nightStrength,
  float isRetailMallMode
) {
  vec2 horizN = worldNormal.xz;
  float horizLen = length(horizN);
  if (horizLen < 0.28) return vec3(0.0);
  vec3 N = vec3(horizN.x / horizLen, 0.0, horizN.y / horizLen);
  vec3 U = vec3(0.0, 1.0, 0.0);
  // Matches realGeometry's outward normal N = (-tz, 0, tx) -> U x N = (tx, 0, tz) = +UV.x tangent!
  vec3 T = cross(U, N);

  vec3 camToFrag = worldPos - cameraPosition;
  float camDist = length(camToFrag);
  // Smooth distance LOD: full crisp 3D ray-box interior parallax up to 240u (2.4km), graceful glow beyond
  float parallaxLod = 1.0 - smoothstep(145.0, 285.0, camDist);

  vec3 V = camToFrag / max(camDist, 0.001);
  float dN = dot(V, -N);
  if (dN <= 0.015) return vec3(0.0);

  vec2 suiteId = floor(roomGridCoord);
  vec2 cellUV = clamp(fract(roomGridCoord), 0.002, 0.998);

  // Per-building + per-facade + per-suite deterministic seed eliminates repeating tile grids
  vec2 facadeSig = floor(vec2(N.x * 13.0 + N.z * 7.0, dot(worldPos.xz, N.xz) * 0.22));
  float rOcc = ipHash21(suiteId + facadeSig * 3.17);
  float rWarm = ipHash21(suiteId * 1.73 + facadeSig + vec2(19.0, 47.0));
  float rDecor = ipHash21(suiteId * 2.31 - facadeSig + vec2(71.0, 11.0));

  float isGroundOrPodium = 1.0 - smoothstep(0.5, 2.5, suiteId.y);
  // Dusk-to-night ramp: rooms begin glowing warmly at sunset (nightStrength=0.36) and peak at twilight/night
  float duskRamp = smoothstep(0.06, 0.44, nightStrength);
  float occThreshold = mix(
    mix(0.42, 0.32, smoothstep(0.35, 0.90, nightStrength)),
    0.08,
    max(isGroundOrPodium, isRetailMallMode * 0.85)
  );
  if (rOcc < occThreshold) {
    // Dark unoccupied suite shows deep midnight glass with subtle ambient room silhouette
    return vec3(0.012, 0.020, 0.034) * duskRamp;
  }

  // Suite color temperature palette: warm 2700K gold, 3200K champagne ivory, or 4200K architectural neutral
  vec3 warmGold = vec3(1.00, 0.68, 0.30);
  vec3 boutiqueIvory = vec3(1.00, 0.84, 0.56);
  vec3 coolOffice = vec3(0.74, 0.88, 1.00);
  vec3 suiteLight = isRetailMallMode > 0.5
    ? mix(warmGold, boutiqueIvory, smoothstep(0.20, 0.85, rWarm))
    : (rWarm < 0.52 ? warmGold : (rWarm < 0.84 ? boutiqueIvory : coolOffice));

  float suiteBrightness = 0.58 + 0.42 * fract(rOcc * 9.7);

  // Far-distance fast path: clean shaded interior glow without sub-pixel ray aliasing
  if (parallaxLod <= 0.01) {
    float vGrad = 0.46 + 0.54 * smoothstep(0.12, 0.92, cellUV.y);
    return suiteLight * suiteBrightness * vGrad * duskRamp * 0.85;
  }

  // Analytic 3D Ray-Box Intersection in normalized room space [0,1] x [0,1] x [0, depth]
  float rX = dot(V, T) / max(0.35, aspectWidthOverHeight);
  float rY = dot(V, U);
  float rZ = max(0.03, dN) / max(0.25, roomDepthRatio);

  float tx = rX >= 0.0 ? (1.0 - cellUV.x) / max(1e-4, rX) : cellUV.x / max(1e-4, -rX);
  float ty = rY >= 0.0 ? (1.0 - cellUV.y) / max(1e-4, rY) : cellUV.y / max(1e-4, -rY);
  float tz = 1.0 / rZ;

  float tHit = min(tz, min(tx, ty));
  vec3 hit = clamp(vec3(cellUV, 0.0) + vec3(rX, rY, rZ) * tHit, 0.0, 1.0);

  float hitCeil = step(ty, tx) * step(ty, tz) * step(0.0, rY);
  float hitFloor = step(ty, tx) * step(ty, tz) * (1.0 - step(0.0, rY));
  float hitSide = (1.0 - step(ty, tx)) * step(tx, tz);
  float hitBack = max(0.0, 1.0 - hitCeil - hitFloor - hitSide);

  // 1. Ceiling soffit with crisp recessed linear LED troffers / retail downlight grid
  vec2 ceilTiles = fract(hit.xz * vec2(mix(2.0, 3.0, isRetailMallMode), 2.0));
  float trofferBar =
    smoothstep(0.35, 0.42, ceilTiles.x) * (1.0 - smoothstep(0.58, 0.65, ceilTiles.x)) *
    smoothstep(0.16, 0.24, ceilTiles.y) * (1.0 - smoothstep(0.76, 0.84, ceilTiles.y));
  float ceilGridLine = 1.0 - 0.28 * (
    (1.0 - smoothstep(0.0, 0.05, min(ceilTiles.x, 1.0 - ceilTiles.x))) +
    (1.0 - smoothstep(0.0, 0.05, min(ceilTiles.y, 1.0 - ceilTiles.y)))
  );
  vec3 ceilingCol = suiteLight * (0.34 * ceilGridLine + 1.38 * trofferBar) * (1.0 - hit.z * 0.24);

  // 2. Perspective floor plane (warm oak / polished mall porcelain tile + clear desk / counter silhouette)
  float floorPlank = 0.82 + 0.18 * sin(hit.x * 18.85 + rDecor * 6.28);
  float lightPool = 0.42 + 0.58 * exp(-pow((hit.z - 0.46) * 2.5, 2.0));
  float deskBlock =
    smoothstep(0.18, 0.24, hit.x) * (1.0 - smoothstep(0.76, 0.82, hit.x)) *
    smoothstep(0.32, 0.38, hit.z) * (1.0 - smoothstep(0.66, 0.72, hit.z));
  vec3 floorTint = mix(vec3(0.46, 0.31, 0.19), vec3(0.78, 0.72, 0.64), isRetailMallMode * 0.72 + rWarm * 0.28);
  vec3 floorCol = suiteLight * floorTint * floorPlank * lightPool * mix(1.0, 0.20, deskBlock * 0.88);

  // 3. Deep interior back wall (ceiling cove wash + backlit shelving / display screen + dark credenza silhouette)
  float cornerAO =
    smoothstep(0.0, 0.18, hit.x) * smoothstep(0.0, 0.18, 1.0 - hit.x) *
    smoothstep(0.0, 0.18, hit.y) * smoothstep(0.0, 0.14, 1.0 - hit.y);
  float coveWash = 0.38 + 0.62 * smoothstep(0.24, 0.96, hit.y);
  float shelfRows = 0.5 + 0.5 * sin(hit.y * 16.5);
  float featurePanel =
    smoothstep(0.18, 0.23, hit.x) * (1.0 - smoothstep(0.77, 0.82, hit.x)) *
    smoothstep(0.30, 0.35, hit.y) * (1.0 - smoothstep(0.74, 0.79, hit.y));
  float lowerCredenza = 1.0 - 0.68 * (1.0 - smoothstep(0.26, 0.31, hit.y)) * smoothstep(0.10, 0.16, hit.x) * (1.0 - smoothstep(0.84, 0.90, hit.x));
  vec3 accentBoost = mix(
    suiteLight * (1.12 * step(0.45, rDecor)),
    mix(vec3(1.0, 0.82, 0.48), vec3(0.64, 0.90, 1.0), fract(rDecor * 5.3)) * (0.55 + 0.55 * shelfRows),
    isRetailMallMode
  );
  vec3 backCol = suiteLight * coveWash * (0.52 + 0.48 * cornerAO) * lowerCredenza;
  backCol = mix(backCol, accentBoost, featurePanel * (0.36 + 0.38 * isRetailMallMode));

  // 4. Left / Right partition side walls (strong depth gradient so room box walls read unmistakably in 3D!)
  float sideDepthShade = (0.76 - hit.z * 0.42) * (0.48 + 0.52 * smoothstep(0.08, 0.92, hit.y));
  float doorwayArch =
    smoothstep(0.36, 0.40, hit.z) * (1.0 - smoothstep(0.64, 0.68, hit.z)) *
    (1.0 - smoothstep(0.68, 0.72, hit.y));
  vec3 sideCol = suiteLight * sideDepthShade * mix(1.0, 0.32, doorwayArch * 0.78);

  vec3 roomRadiance =
    ceilingCol * hitCeil +
    floorCol * hitFloor +
    sideCol * hitSide +
    backCol * hitBack;

  // Darken interior corner seams where floor, ceiling, side walls & back wall meet!
  float boxEdgeSeam =
    smoothstep(0.0, 0.06, min(hit.x, 1.0 - hit.x)) *
    smoothstep(0.0, 0.06, min(hit.y, 1.0 - hit.y));
  roomRadiance *= 0.74 + 0.26 * boxEdgeSeam;

  // Optional partial upper venetian blinds / sheer curtains on ~24% of non-mall suites
  if (isRetailMallMode < 0.5 && isGroundOrPodium < 0.5 && rDecor > 0.76) {
    float blindDrop = 0.56 + 0.26 * fract(rDecor * 13.7);
    if (cellUV.y > blindDrop) {
      float slats = 0.68 + 0.32 * sin(cellUV.y * 95.0);
      roomRadiance = mix(roomRadiance, suiteLight * 0.30 * slats, 0.72);
    }
  }

  // Subtle exterior grazing Fresnel reflection keeps glass feeling taut over deep 3D rooms
  float glassGrazing = pow(1.0 - clamp(dN, 0.0, 1.0), 3.2);
  roomRadiance *= mix(1.0, 0.38, glassGrazing * 0.68);

  // Blend smoothly with distance LOD
  vec3 farFallback = suiteLight * (0.46 + 0.54 * smoothstep(0.12, 0.92, cellUV.y)) * 0.85;
  float activeStrength = mix(0.10, 1.0, duskRamp) * suiteBrightness;
  return mix(farFallback, roomRadiance, parallaxLod) * activeStrength;
}
`;

// ============================================================================
// 5. SCULPTED 3D MULTI-LAYERED TROPICAL CUMULUS & CREPUSCULAR SUNBEAMS SYSTEM
// ============================================================================

interface LobeSpec {
  ox: number;
  oy: number;
  oz: number;
  rx: number;
  ry: number;
  rz: number;
}

function createSculptedCumulusClusterGeometry(lobes: ReadonlyArray<LobeSpec>): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  let lobeIdx = 0;
  for (const lobe of lobes) {
    const sph = new THREE.SphereGeometry(1, 18, 13);
    const pos = sph.attributes.position as THREE.BufferAttribute;
    const uvs = new Float32Array(pos.count * 2);
    const phase = lobeIdx * 2.17;
    lobeIdx += 1;

    for (let i = 0; i < pos.count; i++) {
      const sx = pos.getX(i);
      const sy = pos.getY(i);
      const sz = pos.getZ(i);

      // Multi-harmonic 3D cauliflower turret displacement on upper hemisphere + flat condensation base!
      const upperWeight = clamp((sy + 0.25) / 1.25, 0, 1);
      const turret =
        1.0 +
        upperWeight *
          (0.19 * Math.sin(sx * 3.9 + sz * 3.3 + phase) +
            0.12 * Math.cos(sy * 5.7 - sx * 3.1 + phase * 0.7) +
            0.08 * Math.sin(sz * 6.8 + sy * 4.4 - phase * 1.3));

      const rawY =
        lobe.oy +
        (sy >= 0
          ? sy * lobe.ry * (0.94 + 0.18 * Math.abs(Math.sin(sx * 3.2 + sz * 2.8 + phase)))
          : sy * lobe.ry * 0.16);
      const clampedY = Math.max(0.0, rawY);
      const wx = lobe.ox + sx * lobe.rx * turret;
      const wz = lobe.oz + sz * lobe.rz * turret;

      pos.setXYZ(i, wx, clampedY, wz);

      // Store lobe-local grazing rim factor in uv.x (0 = puff center, 1 = lobe silhouette rim) and height01 in uv.y!
      const lobeRadial01 = clamp(Math.hypot(sx, sz), 0, 1);
      const height01 = clamp(clampedY / 1.22, 0, 1);
      uvs[i * 2] = lobeRadial01;
      uvs[i * 2 + 1] = height01;
    }
    sph.computeVertexNormals();
    sph.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    parts.push(sph);
  }

  const merged = mergeGeometries(parts, false);
  for (const p of parts) p.dispose();
  merged.computeBoundingSphere();
  return merged;
}

function createPeriodicCumulusNoiseTexture(): THREE.DataTexture {
  const size = 96;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const billow =
        0.54 * periodicGridNoise2D(u * 4, v * 4, 4, 5, 11) +
        0.28 * periodicGridNoise2D(u * 8, v * 8, 8, 17, 23) +
        0.18 * periodicGridNoise2D(u * 16, v * 16, 16, 31, 43);
      const detail =
        0.62 * periodicGridNoise2D(u * 12, v * 12, 12, 59, 7) +
        0.38 * periodicGridNoise2D(u * 24, v * 24, 24, 73, 19);
      const idx = (y * size + x) * 4;
      data[idx] = Math.round(clamp(billow, 0, 1) * 255);
      data[idx + 1] = Math.round(clamp(detail, 0, 1) * 255);
      data[idx + 2] = 255;
      data[idx + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

const CUMULUS_VERTEX_SHADER = /* glsl */ `
  attribute vec4 aCloudAnchor; // x: baseX, y: baseAltY, z: baseZ, w: horizRadius
  attribute vec4 aCloudMeta;   // x: heightScale, y: rotAngle, z: mode (0=wrapping, 1=highland-anchored), w: seed

  uniform vec3 uCameraPos;
  uniform float uTime;
  uniform float uDomainSize;
  uniform vec2 uWindVel;

  varying vec3 vWorldPos;
  varying vec3 vCloudNormal;
  varying vec2 vCloudUv;
  varying float vSeed;
  varying float vFade;

  void main() {
    vec2 centerXZ;
    float radialFade = 1.0;

    if (aCloudMeta.z < 0.5) {
      vec2 drifted = aCloudAnchor.xz + uWindVel * uTime;
      vec2 relXZ = drifted - uCameraPos.xz;
      vec2 wrappedXZ = mod(relXZ + uDomainSize * 0.5, uDomainSize) - uDomainSize * 0.5;
      float horizDist = length(wrappedXZ);
      radialFade = 1.0 - smoothstep(uDomainSize * 0.36, uDomainSize * 0.49, horizDist);
      centerXZ = uCameraPos.xz + wrappedXZ;
    } else {
      // Orographic highland cumulus gently breathes & drifts along Mt. Apo & Talomo ridges
      float osc = uTime * 0.055 + aCloudMeta.w * 6.28318;
      centerXZ = aCloudAnchor.xz + vec2(sin(osc) * 34.0, cos(osc * 0.83) * 26.0);
      float distFromCam = length(centerXZ - uCameraPos.xz);
      radialFade = 1.0 - smoothstep(4600.0, 6200.0, distFromCam);
    }

    if (radialFade <= 0.006) {
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      return;
    }

    float radius = aCloudAnchor.w;
    vec3 cloudCenter = vec3(centerXZ.x, aCloudAnchor.y + aCloudMeta.x * 0.42, centerXZ.y);
    float camDist = length(cloudCenter - uCameraPos);
    // Smoothly part any cloud puff whose core surrounds the camera eye
    float camClear = smoothstep(58.0, 145.0, camDist);
    if (camClear <= 0.015) {
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      return;
    }

    vec4 centerView = viewMatrix * vec4(cloudCenter, 1.0);
    float boundR = radius * 1.45;
    float viewDepth = -centerView.z;
    if (viewDepth < -boundR) {
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      return;
    }
    float safeDepth = max(1.0, viewDepth);
    if (
      abs(centerView.x) > safeDepth * 1.42 + boundR ||
      abs(centerView.y) > safeDepth * 0.92 + boundR
    ) {
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      return;
    }

    float c = cos(aCloudMeta.y);
    float s = sin(aCloudMeta.y);
    vec2 localXZ = vec2(position.x * radius, position.z * radius);
    vec2 rotXZ = vec2(localXZ.x * c - localXZ.y * s, localXZ.x * s + localXZ.y * c);

    vec3 rotN = normalize(vec3(
      normal.x * c - normal.z * s,
      normal.y,
      normal.x * s + normal.z * c
    ));

    vec3 worldPos = vec3(
      centerXZ.x + rotXZ.x,
      aCloudAnchor.y + position.y * aCloudMeta.x,
      centerXZ.y + rotXZ.y
    );

    vWorldPos = worldPos;
    vCloudNormal = rotN;
    vCloudUv = uv;
    vSeed = aCloudMeta.w;
    vFade = radialFade * camClear;

    gl_Position = projectionMatrix * viewMatrix * vec4(worldPos, 1.0);
  }
`;

const CUMULUS_FRAGMENT_SHADER = /* glsl */ `
  uniform sampler2D uNoiseTex;
  uniform vec3 uSunDir;
  uniform vec3 uCrownColor;
  uniform vec3 uWarmRimColor;
  uniform vec3 uBellyColor;
  uniform vec3 uFogColor;
  uniform float uFogDensity;
  uniform float uOpacity;
  uniform float uForwardScatter;
  uniform float uTime;

  varying vec3 vWorldPos;
  varying vec3 vCloudNormal;
  varying vec2 vCloudUv;
  varying float vSeed;
  varying float vFade;

  void main() {
    if (uOpacity <= 0.01 || vFade <= 0.008) discard;

    vec3 N = normalize(vCloudNormal);
    vec3 sunDir = normalize(uSunDir);
    vec3 camToFrag = vWorldPos - cameraPosition;
    float camDist = length(camToFrag);
    vec3 viewDir = camToFrag / max(camDist, 0.001);

    // Multi-octave drifting billow & wisp noise erodes sphere silhouettes into organic cumulus vapour!
    vec2 noiseUv = vWorldPos.xz * 0.0024 + vec2(vWorldPos.y * 0.0016) + vec2(uTime * 0.0028, -uTime * 0.0016) + vSeed * 1.91;
    vec2 nSample = texture2D(uNoiseTex, noiseUv).rg;
    float fineWisps = texture2D(uNoiseTex, noiseUv * 3.1 + vec2(-0.31, 0.47)).g;
    float fbmBillow = nSample.r * 0.58 + nSample.g * 0.27 + fineWisps * 0.15;

    // 3D Fresnel view-normal thickness: grazing lobe silhouettes feather softly into wispy cumulus fringes!
    float viewFacing = clamp(abs(dot(N, -viewDir)), 0.0, 1.0);
    float puffThickness = pow(viewFacing, 0.88) * (1.0 - vCloudUv.x * 0.28);
    float density = smoothstep(0.24, 0.72, puffThickness * 0.74 + (fbmBillow - 0.36) * 0.62);

    float nearClear = smoothstep(34.0, 96.0, camDist);
    float alpha = density * vFade * nearClear * uOpacity;
    if (alpha < 0.016) discard;

    // 1. Tropical multiple-scattering cauliflower illumination (Beer-Powder + airy skylight bounce)
    float sunFace = clamp(dot(N, sunDir) * 0.52 + 0.48, 0.0, 1.0);
    float powder = 1.0 - exp(-density * 2.8);
    float heightLift = clamp(vCloudUv.y * 0.85 + fbmBillow * 0.28, 0.0, 1.0);
    float baseCondensationShade = mix(0.56, 1.0, smoothstep(0.0, 0.26, vCloudUv.y));

    // Keep tropical cumulus undersides luminous & airy (never muddy charcoal or heavy brown!)
    vec3 airyBelly = mix(uBellyColor, uCrownColor, 0.44);
    vec3 crownLit = uCrownColor * (0.94 + 0.14 * powder);
    vec3 baseToCrown = mix(
      airyBelly,
      crownLit,
      clamp(heightLift * (0.48 + 0.52 * sunFace) * baseCondensationShade, 0.0, 1.0)
    );

    // 2. Golden/amber Mie silver-lining & warm low-sun forward/underside scattering
    float forwardDot = max(dot(viewDir, sunDir), 0.0);
    float thinEdge = 1.0 - density * 0.58;
    float mieSilverLining = (pow(forwardDot, 4.0) * 0.55 + pow(forwardDot, 14.0) * 0.85) * thinEdge * uForwardScatter;
    float lowSunFactor = smoothstep(0.26, -0.02, sunDir.y);
    float sunwardSide = clamp(dot(normalize(vec2(N.x, N.z) + vec2(1e-4)), normalize(sunDir.xz + vec2(1e-4))) * 0.5 + 0.5, 0.0, 1.0);

    vec3 col = mix(
      baseToCrown,
      mix(uWarmRimColor, uCrownColor, 0.36),
      clamp(lowSunFactor * (0.34 + 0.48 * sunwardSide + 0.22 * (1.0 - vCloudUv.y)), 0.0, 0.82)
    );
    col += mix(uWarmRimColor, vec3(1.0, 0.94, 0.78), 0.38) * mieSilverLining * 0.85;

    float fogFactor = 1.0 - exp(-pow(camDist * uFogDensity * 0.58, 2.0));
    col = mix(col, uFogColor, clamp(fogFactor, 0.0, 0.82));

    gl_FragColor = vec4(col, clamp(alpha * 0.86, 0.0, 0.84));
  }
`;

// 3D Western Highland Volumetric Crepuscular Sunbeams (Camera-Aligned Axial Light Shafts)
const SUNBEAM_VERTEX_SHADER = /* glsl */ `
  attribute vec4 aBeamOrigin; // x: ridgeX, y: ridgeY, z: ridgeZ, w: baseHalfWidth
  attribute vec4 aBeamSpec;   // x: beamLength, y: fanYawRad, z: fanDropSlope, w: phaseSeed

  uniform vec3 uCameraPos;
  uniform vec3 uSunDir;
  uniform float uBeamOpacity;

  varying vec2 vQuadUv;
  varying vec3 vBeamWorldPos;
  varying float vShaftWeight;
  varying float vPhaseSeed;

  void main() {
    if (uBeamOpacity <= 0.005) {
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      return;
    }

    vec3 sunDir = normalize(uSunDir);
    // Antisolar propagation direction: rays stream FROM the western sun OVER the highland ridge into the valley!
    vec3 baseRay = normalize(vec3(-sunDir.x, -max(sunDir.y, 0.065) - aBeamSpec.z, -sunDir.z));
    float cy = cos(aBeamSpec.y);
    float sy = sin(aBeamSpec.y);
    vec3 rayDir = normalize(vec3(
      baseRay.x * cy - baseRay.z * sy,
      baseRay.y,
      baseRay.x * sy + baseRay.z * cy
    ));

    float along01 = uv.y; // 0 = highland cloud/ridge gap origin, 1 = valley floor termination
    float distAlong = along01 * aBeamSpec.x;
    vec3 spinePos = aBeamOrigin.xyz + rayDir * distAlong;

    vec3 toCam = uCameraPos - spinePos;
    float camDist = max(1.0, length(toCam));
    vec3 viewDir = toCam / camDist;

    // Smoothly fade if camera flies right inside a shaft or looks straight down the singular axis
    float nearClear = smoothstep(42.0, 135.0, camDist);
    float axialSafe = 1.0 - smoothstep(0.90, 0.992, abs(dot(rayDir, viewDir)));

    // Perspective fan widening as sunbeam travels down into the foothills & Davao basin
    float halfWidth = aBeamOrigin.w * mix(1.0, 2.45, along01);
    vec3 sideCross = cross(rayDir, viewDir);
    float sideLen = length(sideCross);
    vec3 sideDir = sideLen > 0.001 ? (sideCross / sideLen) : vec3(0.0, 0.0, 1.0);

    vec3 worldPos = spinePos + sideDir * (position.x * 2.0 * halfWidth);
    vBeamWorldPos = worldPos;
    vQuadUv = uv;
    vPhaseSeed = aBeamSpec.w;
    vShaftWeight = nearClear * axialSafe * (1.0 - smoothstep(4400.0, 6200.0, camDist));

    gl_Position = projectionMatrix * viewMatrix * vec4(worldPos, 1.0);
  }
`;

const SUNBEAM_FRAGMENT_SHADER = /* glsl */ `
  uniform vec3 uCoreColor;
  uniform vec3 uFringeColor;
  uniform float uBeamOpacity;
  uniform float uTime;

  varying vec2 vQuadUv;
  varying vec3 vBeamWorldPos;
  varying float vShaftWeight;
  varying float vPhaseSeed;

  void main() {
    if (uBeamOpacity <= 0.005 || vShaftWeight <= 0.005) discard;

    // Gaussian cross-section across the shaft width + multi-filament sub-rays
    float crossCentered = abs(vQuadUv.x - 0.5) * 2.0;
    float softRibbon = pow(max(0.0, 1.0 - crossCentered), 2.15);
    float subFilaments =
      0.72 +
      0.28 * sin((vQuadUv.x - 0.5) * 15.0 + vPhaseSeed * 9.0 + uTime * 0.16);

    // Smooth origin emergence at ridge/cloud break (0..0.14) and atmospheric valley dissipation (0.35..1.0)
    float alongFade =
      smoothstep(0.0, 0.14, vQuadUv.y) *
      pow(max(0.0, 1.0 - vQuadUv.y), 1.45);

    // Subtle sunlit dust/mist shimmer drifting lazily through the highland air
    float mistShimmer =
      0.84 +
      0.16 * sin(vBeamWorldPos.y * 0.035 - uTime * 0.28 + vPhaseSeed * 6.28);

    float intensity =
      softRibbon *
      subFilaments *
      alongFade *
      mistShimmer *
      vShaftWeight *
      uBeamOpacity *
      0.38;

    if (intensity < 0.002) discard;

    vec3 beamCol = mix(uFringeColor, uCoreColor, pow(softRibbon, 1.25) * (1.0 - vQuadUv.y * 0.30));
    gl_FragColor = vec4(beamCol * intensity, 1.0);
  }
`;

interface HighlandAnchorSeed {
  x: number;
  z: number;
  clearanceUnits: number;
  radius: number;
  heightScale: number;
  rot: number;
  seed: number;
}

interface WesternBeamSeed {
  x: number;
  z: number;
  ridgeClearanceUnits: number;
  baseHalfWidth: number;
  beamLength: number;
  fanYawRad: number;
  fanDropSlope: number;
  phaseSeed: number;
}

export function createAtmosphericRealismSystem(
  initialLighting: CelestialLightingConfig,
  initialExaggeration = 1.65
): AtmosphericRealismSystem {
  const group = new THREE.Group();
  group.name = 'DavaoAtmosphericRealism';

  const noiseTex = createPeriodicCumulusNoiseTexture();

  // 1. Composite 10-lobe Fair-Weather Trade-Wind Cauliflower Cumulus Geometry
  const lowCumulusGeo = createSculptedCumulusClusterGeometry([
    { ox: 0.0, oy: 0.24, oz: 0.0, rx: 0.56, ry: 0.62, rz: 0.50 },
    { ox: -0.44, oy: 0.18, oz: 0.12, rx: 0.44, ry: 0.46, rz: 0.42 },
    { ox: 0.46, oy: 0.20, oz: -0.10, rx: 0.42, ry: 0.50, rz: 0.40 },
    { ox: 0.14, oy: 0.48, oz: 0.14, rx: 0.38, ry: 0.56, rz: 0.38 },
    { ox: -0.20, oy: 0.42, oz: -0.12, rx: 0.36, ry: 0.48, rz: 0.36 },
    { ox: -0.18, oy: 0.16, oz: -0.38, rx: 0.40, ry: 0.38, rz: 0.38 },
    { ox: 0.22, oy: 0.15, oz: 0.38, rx: 0.38, ry: 0.36, rz: 0.36 },
    { ox: -0.70, oy: 0.13, oz: -0.06, rx: 0.32, ry: 0.30, rz: 0.32 },
    { ox: 0.68, oy: 0.14, oz: 0.12, rx: 0.30, ry: 0.28, rz: 0.30 },
    { ox: 0.02, oy: 0.68, oz: 0.02, rx: 0.28, ry: 0.38, rz: 0.28 },
  ]);

  // 2. Composite 11-lobe Towering Cumulus Congestus / Orographic Highland Geometry
  const highCumulusGeo = createSculptedCumulusClusterGeometry([
    { ox: 0.0, oy: 0.28, oz: 0.0, rx: 0.60, ry: 0.72, rz: 0.54 },
    { ox: -0.10, oy: 0.64, oz: 0.06, rx: 0.44, ry: 0.64, rz: 0.42 },
    { ox: 0.34, oy: 0.48, oz: -0.12, rx: 0.42, ry: 0.58, rz: 0.40 },
    { ox: -0.34, oy: 0.44, oz: -0.14, rx: 0.38, ry: 0.52, rz: 0.38 },
    { ox: -0.52, oy: 0.22, oz: 0.14, rx: 0.46, ry: 0.46, rz: 0.44 },
    { ox: 0.56, oy: 0.20, oz: 0.18, rx: 0.42, ry: 0.42, rz: 0.40 },
    { ox: -0.22, oy: 0.20, oz: -0.44, rx: 0.42, ry: 0.42, rz: 0.40 },
    { ox: 0.16, oy: 0.18, oz: 0.46, rx: 0.40, ry: 0.38, rz: 0.40 },
    { ox: 0.10, oy: 0.88, oz: -0.04, rx: 0.32, ry: 0.46, rz: 0.32 },
    { ox: -0.18, oy: 0.82, oz: 0.12, rx: 0.26, ry: 0.38, rz: 0.26 },
    { ox: 0.76, oy: 0.14, oz: -0.08, rx: 0.32, ry: 0.30, rz: 0.30 },
  ]);

  // Seed Low Cumulus Clusters at true local maxima of `evaluateLowCumulusField`!
  const lowSeeds: Array<{
    x: number;
    y: number;
    z: number;
    r: number;
    h: number;
    rot: number;
    seed: number;
  }> = [];
  const lowGridN = 15;
  for (let gz = 0; gz < lowGridN; gz++) {
    for (let gx = 0; gx < lowGridN; gx++) {
      const s1 = hash289(gx * 7 + 11, gz * 13 + 5);
      const s2 = hash289(gx * 19 + 3, gz * 23 + 17);
      const wx =
        -CLOUD_LOW_DOMAIN_UNITS * 0.5 +
        ((gx + 0.18 + s1 * 0.64) / lowGridN) * CLOUD_LOW_DOMAIN_UNITS;
      const wz =
        -CLOUD_LOW_DOMAIN_UNITS * 0.5 +
        ((gz + 0.18 + s2 * 0.64) / lowGridN) * CLOUD_LOW_DOMAIN_UNITS;
      const density = evaluateLowCumulusField(wx, wz, 0);
      if (density >= 0.525) {
        const strength = clamp((density - 0.525) / 0.28, 0, 1);
        lowSeeds.push({
          x: wx,
          y: CLOUD_LOW_ALT_UNITS - 10 + s2 * 34,
          z: wz,
          r: 105 + strength * 115 + s1 * 38,
          h: 36 + strength * 48 + s2 * 18,
          rot: s1 * Math.PI * 2,
          seed: s2,
        });
      }
    }
  }

  const lowCount = lowSeeds.length;
  const lowAnchorArr = new Float32Array(lowCount * 4);
  const lowMetaArr = new Float32Array(lowCount * 4);
  for (let i = 0; i < lowCount; i++) {
    const c = lowSeeds[i];
    lowAnchorArr[i * 4] = c.x;
    lowAnchorArr[i * 4 + 1] = c.y;
    lowAnchorArr[i * 4 + 2] = c.z;
    lowAnchorArr[i * 4 + 3] = c.r;
    lowMetaArr[i * 4] = c.h;
    lowMetaArr[i * 4 + 1] = c.rot;
    lowMetaArr[i * 4 + 2] = 0.0; // wrapping trade-wind mode
    lowMetaArr[i * 4 + 3] = c.seed;
  }
  const lowInstGeo = lowCumulusGeo.clone();
  lowInstGeo.setAttribute(
    'aCloudAnchor',
    new THREE.InstancedBufferAttribute(lowAnchorArr, 4)
  );
  lowInstGeo.setAttribute(
    'aCloudMeta',
    new THREE.InstancedBufferAttribute(lowMetaArr, 4)
  );

  // Seed High Cumulus Congestus (wrapping upper deck + dedicated Mt. Apo & Western Highland orographic clouds)
  const highWrappingSeeds: Array<{
    x: number;
    y: number;
    z: number;
    r: number;
    h: number;
    rot: number;
    seed: number;
  }> = [];
  const highGridN = 10;
  for (let gz = 0; gz < highGridN; gz++) {
    for (let gx = 0; gx < highGridN; gx++) {
      const s1 = hash289(gx * 29 + 41, gz * 31 + 19);
      const s2 = hash289(gx * 37 + 7, gz * 43 + 23);
      const wx =
        -CLOUD_HIGH_DOMAIN_UNITS * 0.5 +
        ((gx + 0.2 + s1 * 0.6) / highGridN) * CLOUD_HIGH_DOMAIN_UNITS;
      const wz =
        -CLOUD_HIGH_DOMAIN_UNITS * 0.5 +
        ((gz + 0.2 + s2 * 0.6) / highGridN) * CLOUD_HIGH_DOMAIN_UNITS;
      const density = evaluateHighCumulusField(wx, wz, 0);
      if (density >= 0.53) {
        const strength = clamp((density - 0.53) / 0.28, 0, 1);
        highWrappingSeeds.push({
          x: wx,
          y: CLOUD_HIGH_ALT_UNITS - 35 + s2 * 75,
          z: wz,
          r: 185 + strength * 165 + s1 * 48,
          h: 78 + strength * 95 + s2 * 28,
          rot: s1 * Math.PI * 2,
          seed: s2,
        });
      }
    }
  }

  // Dedicated Orographic Highland Cumulus banking along Mt. Apo, Mt. Talomo, Eden & Malagos ridges
  const highlandOrographicSeeds: HighlandAnchorSeed[] = [];
  const highlandZones = [
    // Mt. Apo summit crown & eastern volcanic amphitheater flanks (lifted cleanly so sunset rays stream underneath!)
    { xMin: -3880, xMax: -2650, zMin: 380, zMax: 1380, count: 16, clearMin: 72, clearMax: 175, rMin: 165, rMax: 275 },
    // Mt. Talomo & Eden / Toril upper highland ridge
    { xMin: -2850, xMax: -1650, zMin: -220, zMax: 680, count: 12, clearMin: 76, clearMax: 168, rMin: 145, rMax: 240 },
    // Malagos, Calinan & Marilog western mountain range
    { xMin: -2750, xMax: -1450, zMin: -1650, zMax: -240, count: 10, clearMin: 78, clearMax: 170, rMin: 145, rMax: 235 },
  ];
  let hIdx = 1;
  for (const hz of highlandZones) {
    for (let i = 0; i < hz.count; i++) {
      const r1 = hash289(hIdx * 11, 97);
      const r2 = hash289(hIdx * 17, 131);
      const r3 = hash289(hIdx * 23, 173);
      hIdx += 1;
      highlandOrographicSeeds.push({
        x: hz.xMin + (hz.xMax - hz.xMin) * r1,
        z: hz.zMin + (hz.zMax - hz.zMin) * r2,
        clearanceUnits: hz.clearMin + (hz.clearMax - hz.clearMin) * r3,
        radius: hz.rMin + (hz.rMax - hz.rMin) * r2,
        heightScale: 72 + 88 * r3,
        rot: r1 * Math.PI * 2,
        seed: r3,
      });
    }
  }

  const highCount = highWrappingSeeds.length + highlandOrographicSeeds.length;
  const highAnchorArr = new Float32Array(highCount * 4);
  const highMetaArr = new Float32Array(highCount * 4);
  for (let i = 0; i < highWrappingSeeds.length; i++) {
    const c = highWrappingSeeds[i];
    highAnchorArr[i * 4] = c.x;
    highAnchorArr[i * 4 + 1] = c.y;
    highAnchorArr[i * 4 + 2] = c.z;
    highAnchorArr[i * 4 + 3] = c.r;
    highMetaArr[i * 4] = c.h;
    highMetaArr[i * 4 + 1] = c.rot;
    highMetaArr[i * 4 + 2] = 0.0;
    highMetaArr[i * 4 + 3] = c.seed;
  }
  const highOroOffset = highWrappingSeeds.length;
  const syncHighlandOrographicAltitudes = (exaggeration: number) => {
    for (let i = 0; i < highlandOrographicSeeds.length; i++) {
      const o = highlandOrographicSeeds[i];
      const groundY = Math.max(0, sampleRenderedTerrainWorldY(o.x, o.z, exaggeration));
      const idx = (highOroOffset + i) * 4;
      highAnchorArr[idx] = o.x;
      highAnchorArr[idx + 1] = groundY + o.clearanceUnits;
      highAnchorArr[idx + 2] = o.z;
      highAnchorArr[idx + 3] = o.radius;
      highMetaArr[idx] = o.heightScale;
      highMetaArr[idx + 1] = o.rot;
      highMetaArr[idx + 2] = 1.0; // highland-anchored mode
      highMetaArr[idx + 3] = o.seed;
    }
  };
  syncHighlandOrographicAltitudes(initialExaggeration);

  const highInstGeo = highCumulusGeo.clone();
  const highAnchorAttr = new THREE.InstancedBufferAttribute(highAnchorArr, 4);
  highInstGeo.setAttribute('aCloudAnchor', highAnchorAttr);
  highInstGeo.setAttribute(
    'aCloudMeta',
    new THREE.InstancedBufferAttribute(highMetaArr, 4)
  );

  const makeCumulusMaterial = (domainSize: number, windVel: readonly [number, number]) =>
    new THREE.ShaderMaterial({
      vertexShader: CUMULUS_VERTEX_SHADER,
      fragmentShader: CUMULUS_FRAGMENT_SHADER,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      uniforms: {
        uNoiseTex: { value: noiseTex },
        uCameraPos: { value: new THREE.Vector3() },
        uSunDir: { value: new THREE.Vector3(...initialLighting.sunDir) },
        uCrownColor: { value: new THREE.Color(initialLighting.cloudLightColor) },
        uWarmRimColor: { value: new THREE.Color(initialLighting.cloudWarmColor) },
        uBellyColor: { value: new THREE.Color(initialLighting.cloudShadowColor) },
        uFogColor: { value: new THREE.Color(initialLighting.fogColor) },
        uFogDensity: { value: initialLighting.fogDensity },
        uOpacity: { value: 0.0 },
        uForwardScatter: { value: 0.55 },
        uTime: { value: 0 },
        uDomainSize: { value: domainSize },
        uWindVel: { value: new THREE.Vector2(windVel[0], windVel[1]) },
      },
    });

  const lowCumulusMat = makeCumulusMaterial(CLOUD_LOW_DOMAIN_UNITS, CLOUD_LOW_WIND_VEL);
  const highCumulusMat = makeCumulusMaterial(CLOUD_HIGH_DOMAIN_UNITS, CLOUD_HIGH_WIND_VEL);

  const dummyMatrix = new THREE.Matrix4();
  const lowCumulusMesh = new THREE.InstancedMesh(lowInstGeo, lowCumulusMat, lowCount);
  lowCumulusMesh.frustumCulled = false;
  lowCumulusMesh.renderOrder = 3;
  lowCumulusMesh.visible = false;
  for (let i = 0; i < lowCount; i++) lowCumulusMesh.setMatrixAt(i, dummyMatrix);
  lowCumulusMesh.instanceMatrix.needsUpdate = true;

  const highCumulusMesh = new THREE.InstancedMesh(highInstGeo, highCumulusMat, highCount);
  highCumulusMesh.frustumCulled = false;
  highCumulusMesh.renderOrder = 2;
  highCumulusMesh.visible = false;
  for (let i = 0; i < highCount; i++) highCumulusMesh.setMatrixAt(i, dummyMatrix);
  highCumulusMesh.instanceMatrix.needsUpdate = true;

  // 3. 3D Golden Crepuscular Sunbeams Breaking Over the Western Highlands at Sunset
  const beamPlaneGeo = new THREE.PlaneGeometry(1, 1, 1, 8);
  beamPlaneGeo.translate(0, 0.5, 0); // y: 0..1 along ray, x: -0.5..+0.5 across shaft width

  const westernBeamSeeds: WesternBeamSeed[] = [];
  const totalBeams = 48;
  for (let i = 0; i < totalBeams; i++) {
    const t = i / (totalBeams - 1);
    const r1 = hash289(i * 19 + 5, 211);
    const r2 = hash289(i * 31 + 17, 251);
    const r3 = hash289(i * 43 + 29, 179);
    // Span the entire western mountain silhouette from Marilog/Malagos (-Z) across Talomo/Eden to Mt. Apo (+Z)!
    const rz = -1480 + t * 2720 + (r1 - 0.5) * 85;
    // Track actual western crest line: deeper west around Mt. Apo (z > 450 -> x ~ -3450..-2400), Talomo/Malagos (x ~ -2500..-1550)
    const apoBlend = smoothstep(250, 920, rz);
    const rx = (-2320 - apoBlend * 940) + (r2 - 0.5) * 580;

    westernBeamSeeds.push({
      x: rx,
      z: rz,
      ridgeClearanceUnits: 8 + r3 * 92, // Breaks right over mountain saddles & beneath lifted cumulus crowns!
      baseHalfWidth: 52 + r1 * 76,
      beamLength: 1550 + r2 * 1350,
      fanYawRad: ((rz - 50) / 1500) * 0.24 + (r1 - 0.5) * 0.09,
      fanDropSlope: 0.028 + r3 * 0.095,
      phaseSeed: r2,
    });
  }

  const beamOriginArr = new Float32Array(totalBeams * 4);
  const beamSpecArr = new Float32Array(totalBeams * 4);
  const syncWesternBeamOrigins = (exaggeration: number) => {
    for (let i = 0; i < totalBeams; i++) {
      const b = westernBeamSeeds[i];
      const ridgeY = Math.max(18, sampleRenderedTerrainWorldY(b.x, b.z, exaggeration));
      beamOriginArr[i * 4] = b.x;
      beamOriginArr[i * 4 + 1] = ridgeY + b.ridgeClearanceUnits;
      beamOriginArr[i * 4 + 2] = b.z;
      beamOriginArr[i * 4 + 3] = b.baseHalfWidth;

      beamSpecArr[i * 4] = b.beamLength;
      beamSpecArr[i * 4 + 1] = b.fanYawRad;
      beamSpecArr[i * 4 + 2] = b.fanDropSlope;
      beamSpecArr[i * 4 + 3] = b.phaseSeed;
    }
  };
  syncWesternBeamOrigins(initialExaggeration);

  const beamInstGeo = beamPlaneGeo.clone();
  const beamOriginAttr = new THREE.InstancedBufferAttribute(beamOriginArr, 4);
  beamInstGeo.setAttribute('aBeamOrigin', beamOriginAttr);
  beamInstGeo.setAttribute(
    'aBeamSpec',
    new THREE.InstancedBufferAttribute(beamSpecArr, 4)
  );

  const initBeamProfile = computeCrepuscularBeamProfile(initialLighting, 0);
  const sunbeamMat = new THREE.ShaderMaterial({
    vertexShader: SUNBEAM_VERTEX_SHADER,
    fragmentShader: SUNBEAM_FRAGMENT_SHADER,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uCameraPos: { value: new THREE.Vector3() },
      uSunDir: { value: new THREE.Vector3(...initialLighting.sunDir) },
      uCoreColor: { value: new THREE.Color(initBeamProfile.coreColorHex) },
      uFringeColor: { value: new THREE.Color(initBeamProfile.fringeColorHex) },
      uBeamOpacity: { value: initBeamProfile.worldShaftOpacity },
      uTime: { value: 0 },
    },
  });

  const sunbeamMesh = new THREE.InstancedMesh(beamInstGeo, sunbeamMat, totalBeams);
  sunbeamMesh.frustumCulled = false;
  sunbeamMesh.renderOrder = 5;
  sunbeamMesh.visible = initBeamProfile.worldShaftOpacity > 0.005;
  for (let i = 0; i < totalBeams; i++) sunbeamMesh.setMatrixAt(i, dummyMatrix);
  sunbeamMesh.instanceMatrix.needsUpdate = true;

  group.add(highCumulusMesh, lowCumulusMesh, sunbeamMesh);

  let appliedExaggeration = initialExaggeration;
  const tmpCrown = new THREE.Color();
  const tmpRim = new THREE.Color();
  const tmpBelly = new THREE.Color();

  const updateExaggeration = (terrainExaggeration: number) => {
    if (Math.abs(terrainExaggeration - appliedExaggeration) < 1e-3) return;
    appliedExaggeration = terrainExaggeration;
    syncHighlandOrographicAltitudes(terrainExaggeration);
    highAnchorAttr.needsUpdate = true;
    syncWesternBeamOrigins(terrainExaggeration);
    beamOriginAttr.needsUpdate = true;
  };

  const updateAtmosphere = (
    weatherState: WeatherModulatedState,
    terrainExaggeration: number
  ) => {
    updateExaggeration(terrainExaggeration);

    const cfg = weatherState.lighting;
    // Restrict 3D mountain/orographic cumulus meshes strictly to Highland Mist so Clear Sun stays completely clear!
    const highlandMistGate =
      smoothstep(0.55, 0.95, weatherState.mistIntensity) *
      (1.0 - smoothstep(0.15, 0.55, weatherState.rainIntensity));
    const baseNightFade =
      cfg.id === 'night' ? 0.42 : cfg.id === 'twilight' ? 0.78 : 0.90;
    const lowOpacity = baseNightFade * highlandMistGate;
    const highOpacity = Math.min(0.94, (baseNightFade + 0.06) * highlandMistGate);

    lowCumulusMesh.visible = lowOpacity > 0.015;
    highCumulusMesh.visible = highOpacity > 0.015;

    lowCumulusMat.uniforms.uOpacity.value = lowOpacity;
    highCumulusMat.uniforms.uOpacity.value = highOpacity;

    const activeCelestialDir =
      cfg.sunDir[1] < -0.05 ? cfg.moonDir : cfg.sunDir;
    lowCumulusMat.uniforms.uSunDir.value.set(...activeCelestialDir).normalize();
    highCumulusMat.uniforms.uSunDir.value.set(...activeCelestialDir).normalize();

    tmpCrown.set(cfg.cloudLightColor);
    tmpRim.set(cfg.cloudWarmColor);
    tmpBelly.set(cfg.cloudShadowColor);

    if (cfg.id === 'midday' || cfg.id === 'afternoon') {
      // Extra crisp sunlit cauliflower white on upper domes + rich cerulean-slate condensation bases
      tmpCrown.multiplyScalar(1.08);
    } else if (cfg.id === 'sunset') {
      tmpRim.lerp(new THREE.Color('#ff8c38'), 0.45).multiplyScalar(1.18);
    } else if (cfg.id === 'twilight') {
      // High cumulus congestus catches lingering rose-violet alpenglow above dusk shadow!
      tmpCrown.lerp(new THREE.Color('#e8849c'), 0.35);
    }

    lowCumulusMat.uniforms.uCrownColor.value.copy(tmpCrown);
    lowCumulusMat.uniforms.uWarmRimColor.value.copy(tmpRim);
    lowCumulusMat.uniforms.uBellyColor.value.copy(tmpBelly);
    lowCumulusMat.uniforms.uFogColor.value.set(cfg.fogColor);
    lowCumulusMat.uniforms.uFogDensity.value = cfg.fogDensity;
    lowCumulusMat.uniforms.uForwardScatter.value =
      cfg.id === 'sunset' ? 1.15 : cfg.id === 'morning' ? 0.85 : 0.48;

    highCumulusMat.uniforms.uCrownColor.value.copy(tmpCrown).multiplyScalar(1.05);
    highCumulusMat.uniforms.uWarmRimColor.value.copy(tmpRim);
    highCumulusMat.uniforms.uBellyColor.value.copy(tmpBelly);
    highCumulusMat.uniforms.uFogColor.value.set(cfg.fogColor);
    highCumulusMat.uniforms.uFogDensity.value = cfg.fogDensity;
    highCumulusMat.uniforms.uForwardScatter.value =
      cfg.id === 'sunset' ? 1.25 : cfg.id === 'twilight' ? 0.85 : 0.52;

    const beamProfile = computeCrepuscularBeamProfile(
      cfg,
      weatherState.rainIntensity
    );
    sunbeamMat.uniforms.uSunDir.value.set(...cfg.sunDir).normalize();
    sunbeamMat.uniforms.uCoreColor.value.set(beamProfile.coreColorHex);
    sunbeamMat.uniforms.uFringeColor.value.set(beamProfile.fringeColorHex);
    sunbeamMat.uniforms.uBeamOpacity.value = beamProfile.worldShaftOpacity;
    sunbeamMesh.visible = beamProfile.worldShaftOpacity > 0.005;
  };

  const updateFrame = (elapsedSeconds: number, cameraPos: THREE.Vector3) => {
    lowCumulusMat.uniforms.uTime.value = elapsedSeconds;
    lowCumulusMat.uniforms.uCameraPos.value.copy(cameraPos);

    highCumulusMat.uniforms.uTime.value = elapsedSeconds;
    highCumulusMat.uniforms.uCameraPos.value.copy(cameraPos);

    if (sunbeamMesh.visible) {
      sunbeamMat.uniforms.uTime.value = elapsedSeconds;
      sunbeamMat.uniforms.uCameraPos.value.copy(cameraPos);
    }
  };

  const dispose = () => {
    lowCumulusGeo.dispose();
    highCumulusGeo.dispose();
    lowInstGeo.dispose();
    highInstGeo.dispose();
    lowCumulusMat.dispose();
    highCumulusMat.dispose();
    lowCumulusMesh.dispose();
    highCumulusMesh.dispose();
    beamPlaneGeo.dispose();
    beamInstGeo.dispose();
    sunbeamMat.dispose();
    sunbeamMesh.dispose();
    noiseTex.dispose();
  };

  return {
    group,
    lowCumulusCount: lowCount,
    highCumulusCount: highCount,
    sunbeamShaftCount: totalBeams,
    get lowCumulusVisible() {
      return lowCumulusMesh.visible;
    },
    get highCumulusVisible() {
      return highCumulusMesh.visible;
    },
    updateAtmosphere,
    updateExaggeration,
    updateFrame,
    dispose,
  };
}
