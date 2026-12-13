import * as THREE from 'three';
import type {
  CameraState,
  DroneTourChapter,
  DroneTourId,
  DroneTourSpec,
  WeatherModeId,
  WeatherModePreset,
} from '../types/explorer';
import { clampCameraState, normalizeHeading } from '../utils/camera';
import {
  WORLD_METERS_PER_UNIT,
  type CelestialLightingConfig,
  latLngToWorldXZ,
  metersToWorldY,
  sampleRenderedTerrainWorldY,
  worldXZToLatLng,
  worldYToMeters,
} from './davaoGeo';
import { sampleBucanaBridgeProfile } from './bucanaBridge';

export const WEATHER_MODE_ORDER: readonly WeatherModeId[] = [
  'clear-trade-wind',
  'tropical-rain',
  'highland-mist',
] as const;

export const WEATHER_MODE_PRESETS: Record<WeatherModeId, WeatherModePreset> = {
  'clear-trade-wind': {
    id: 'clear-trade-wind',
    label: 'Clear Trade-Wind Sun',
    shortLabel: 'Clear Sun',
    description:
      'Crisp tropical sunshine, drifting trade-wind cumulus clouds, and dry sunlit roadways across Davao Gulf.',
  },
  'tropical-rain': {
    id: 'tropical-rain',
    label: 'Tropical Rain Shower',
    shortLabel: 'Rain Shower',
    description:
      'Brooding 3D monsoon rain clouds, heavy slanted downpour curtains across the entire city, warm streetlamps, and wet specular asphalt reflections.',
  },
  'highland-mist': {
    id: 'highland-mist',
    label: 'Morning Highland Mist',
    shortLabel: 'Highland Mist',
    description:
      'Cool golden-blue valley haze with drifting 3D cloud and mist banks hugging Malagos, Calinan, Eden, and Mt. Apo.',
  },
};

export interface WeatherModulatedState {
  lighting: CelestialLightingConfig;
  rainIntensity: number;
  wetRoadStrength: number;
  wetLampReflectionStrength: number;
  mistIntensity: number;
  waterRainRipple: number;
}

function lerpHexColor(hexA: string, hexB: string, t: number): string {
  const cA = new THREE.Color(hexA);
  const cB = new THREE.Color(hexB);
  cA.lerp(cB, Math.max(0, Math.min(1, t)));
  return `#${cA.getHexString()}`;
}

/**
 * Pure deterministic atmospheric & material modulator for the 3 tropical weather modes.
 * Preserves time-of-day character while transforming clouds, fog, directional sun,
 * wet road specular strength, and storm-triggered streetlamp/window illumination.
 */
export function applyWeatherToLighting(
  base: CelestialLightingConfig,
  weatherMode: WeatherModeId
): WeatherModulatedState {
  if (weatherMode === 'clear-trade-wind') {
    return {
      lighting: { ...base },
      rainIntensity: 0,
      wetRoadStrength: 0,
      wetLampReflectionStrength: 0,
      mistIntensity: 0,
      waterRainRipple: 0,
    };
  }

  if (weatherMode === 'tropical-rain') {
    const isDarkPreset = base.id === 'night' || base.id === 'twilight';
    const stormDayFactor = isDarkPreset ? 0.25 : 1.0;
    // During tropical rain squalls, overcast darkness triggers city streetlamps,
    // storefront/office windows, harbor beacons, and vehicle headlights!
    const effectiveNightGlow = Math.max(base.nightLightStrength, 0.72);

    const stormZenith = isDarkPreset
      ? lerpHexColor(base.skyZenith, '#0a121f', 0.72)
      : lerpHexColor(base.skyZenith, '#1c2b3d', 0.88);
    const stormMid = isDarkPreset
      ? lerpHexColor(base.skyMid, '#132032', 0.76)
      : lerpHexColor(base.skyMid, '#2f4257', 0.88);
    const stormHorizon = isDarkPreset
      ? lerpHexColor(base.skyHorizon, '#1d2d42', 0.76)
      : lerpHexColor(base.skyHorizon, '#4c6278', 0.88);
    const stormFog = isDarkPreset
      ? lerpHexColor(base.fogColor, '#162334', 0.82)
      : lerpHexColor(base.fogColor, '#465b71', 0.88);

    return {
      lighting: {
        ...base,
        sunColor: lerpHexColor(base.sunColor, '#8da7c2', 0.86),
        sunIntensity: Math.max(0.16, base.sunIntensity * 0.16),
        hemiSkyColor: lerpHexColor(base.hemiSkyColor, '#49617b', 0.88),
        hemiGroundColor: lerpHexColor(base.hemiGroundColor, '#1b242f', 0.78),
        hemiIntensity: Math.max(0.38, base.hemiIntensity * 0.62),
        ambientColor: lerpHexColor(base.ambientColor, '#384d63', 0.86),
        ambientIntensity: Math.max(0.16, base.ambientIntensity * 0.68),
        envIntensity: Math.max(0.46, base.envIntensity * 0.72),
        fogColor: stormFog,
        fogDensity: Math.max(0.00029, base.fogDensity * (2.15 + 0.42 * stormDayFactor)),
        exposure: Math.min(0.80, base.exposure * 0.75),
        skyZenith: stormZenith,
        skyMid: stormMid,
        skyHorizon: stormHorizon,
        skySunsetGlow: lerpHexColor(base.skySunsetGlow, '#4b6178', 0.86),
        skyAntiSolarGlow: lerpHexColor(base.skyAntiSolarGlow, '#43586f', 0.84),
        cloudLightColor: isDarkPreset ? '#293a50' : '#6c8299',
        cloudWarmColor: isDarkPreset ? '#1f2e42' : '#50667d',
        cloudShadowColor: isDarkPreset ? '#0d1624' : '#1f2e3f',
        cloudCoverage: 0.96,
        sunDiscIntensity: 0.015,
        starIntensity: 0.0,
        nightLightStrength: effectiveNightGlow,
        waterDeepColor: lerpHexColor(base.waterDeepColor, '#0b1b2d', 0.7),
        waterShallowColor: lerpHexColor(base.waterShallowColor, '#275563', 0.66),
      },
      rainIntensity: 1.0,
      wetRoadStrength: 1.0,
      wetLampReflectionStrength: 0.85 + 0.15 * effectiveNightGlow,
      mistIntensity: 0.46,
      waterRainRipple: 1.0,
    };
  }

  // 'highland-mist' — Soft golden-cool upland morning mist across Malagos & Mt. Apo
  const isNight = base.id === 'night';
  const mistHorizon = isNight
    ? lerpHexColor(base.skyHorizon, '#27384c', 0.55)
    : lerpHexColor(base.skyHorizon, '#dce6ef', 0.68);
  const mistFog = isNight
    ? lerpHexColor(base.fogColor, '#213142', 0.58)
    : lerpHexColor(base.fogColor, '#cfdce6', 0.72);

  return {
    lighting: {
      ...base,
      sunColor: isNight ? base.sunColor : lerpHexColor(base.sunColor, '#ffe4b8', 0.45),
      sunIntensity: base.sunIntensity * 0.84,
      hemiSkyColor: lerpHexColor(base.hemiSkyColor, '#b5d0e8', 0.5),
      hemiIntensity: base.hemiIntensity * 1.04,
      fogColor: mistFog,
      fogDensity: Math.max(0.000165, base.fogDensity * 1.46),
      skyMid: lerpHexColor(base.skyMid, '#7ba4c7', 0.42),
      skyHorizon: mistHorizon,
      cloudLightColor: isNight ? base.cloudLightColor : '#f7f9fc',
      cloudCoverage: Math.max(base.cloudCoverage, 0.58),
      sunDiscIntensity: base.sunDiscIntensity * 0.72,
    },
    rainIntensity: 0,
    wetRoadStrength: 0.24, // Subtle morning dew sheen on roads
    wetLampReflectionStrength: Math.max(0.18, base.nightLightStrength * 0.65),
    mistIntensity: 1.0,
    waterRainRipple: 0,
  };
}

// ============================================================================
// WET ASPHALT SPECULAR & WINDOW/STREETLAMP REFLECTION SHADER EXTENSION
// ============================================================================

export interface WetRoadShaderUniforms {
  uWetRoadStrength: { value: number };
  uWetLampStrength: { value: number };
  uWetSkyHorizon: { value: THREE.Color };
  uWetSkyZenith: { value: THREE.Color };
  uWetSunDir: { value: THREE.Vector3 };
  uWetSunColor: { value: THREE.Color };
  uEnvTime: { value: number };
}

export const GLSL_WET_ROAD_PARS = /* glsl */ `
uniform float uWetRoadStrength;
uniform float uWetLampStrength;
uniform vec3 uWetSkyHorizon;
uniform vec3 uWetSkyZenith;
uniform vec3 uWetSunDir;
uniform vec3 uWetSunColor;
varying vec3 vWetWorldPos;

float wetHash21(vec2 p) {
  p = fract(p * vec2(127.1, 311.7));
  p += dot(p, p + 34.23);
  return fract(p.x * p.y);
}

float wetNoise2D(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(wetHash21(i), wetHash21(i + vec2(1.0, 0.0)), u.x),
    mix(wetHash21(i + vec2(0.0, 1.0)), wetHash21(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}

float computeRoadPuddleMask(vec2 xz) {
  float n1 = wetNoise2D(xz * 0.14 + vec2(2.3, -5.1));
  float n2 = wetNoise2D(xz * 0.42 - vec2(7.4, 1.9));
  return smoothstep(0.36, 0.74, n1 * 0.66 + n2 * 0.34);
}

vec3 computeWetRoadSpecularReflections(vec3 worldPos, float puddle, float timeSec) {
  if (uWetRoadStrength <= 0.01) return vec3(0.0);

  vec3 viewVec = cameraPosition - worldPos;
  float dist = length(viewVec);
  vec3 V = viewVec / max(dist, 0.001);

  // Anti-alias micro-ripples cleanly at distance
  float nearDetail = 1.0 - smoothstep(35.0, 260.0, dist);
  float midDetail = 1.0 - smoothstep(90.0, 680.0, dist);

  // Expanding concentric raindrop impact ripples inside wet asphalt puddles
  vec2 cell = floor(worldPos.xz * 2.4);
  vec2 local = fract(worldPos.xz * 2.4) - 0.5;
  float seed = wetHash21(cell);
  float phase = fract(timeSec * 1.45 + seed);
  float ringDist = length(local);
  float ringWave = sin((ringDist - phase * 0.48) * 38.0) *
                   exp(-ringDist * 7.5) *
                   (1.0 - phase) *
                   puddle *
                   nearDetail;

  float breezeRip = (wetNoise2D(worldPos.xz * 1.35 + vec2(timeSec * 0.6, -timeSec * 0.45)) - 0.5) * midDetail;
  vec3 Nw = normalize(vec3(
    local.x * ringWave * 0.32 + breezeRip * 0.08,
    1.0,
    local.y * ringWave * 0.32 - breezeRip * 0.08
  ));

  float NdotV = max(dot(Nw, V), 0.02);
  float fresnel = 0.04 + 0.90 * pow(1.0 - NdotV, 3.8);
  vec3 R = reflect(-V, Nw);

  // 1. Live sky horizon/zenith & solar-azimuth streak reflection across wet lanes and glossy puddles
  vec3 skyMirror = mix(uWetSkyHorizon, uWetSkyZenith, smoothstep(0.0, 0.55, max(R.y, 0.0)));
  vec3 sunDirNorm = normalize(uWetSunDir + vec3(1e-5, 0.0, 0.0));
  float sunAbove = smoothstep(-0.06, 0.14, sunDirNorm.y);
  float sunAzimuthAlign = max(dot(normalize(vec2(R.x, R.z) + vec2(1e-5)), normalize(sunDirNorm.xz + vec2(1e-5))), 0.0);
  float sunSpecLobe = pow(max(dot(R, sunDirNorm), 0.0), mix(28.0, 96.0, puddle)) +
                      pow(sunAzimuthAlign, 24.0) * smoothstep(0.35, 0.02, abs(R.y - max(sunDirNorm.y, 0.02))) * 0.42;
  float mirrorWeight = fresnel * (0.22 + 0.62 * puddle) * uWetRoadStrength;
  vec3 refl = skyMirror * mirrorWeight * 0.44 +
              uWetSunColor * sunSpecLobe * sunAbove * (0.28 + 0.72 * puddle) * fresnel * uWetRoadStrength * 0.85;

  // 2. Elongated warm sodium/LED streetlamp & traffic-signal specular streaks
  //    (Anisotropic pavement stretch along horizontal view direction V.xz!)
  if (uWetLampStrength > 0.02 && midDetail > 0.01) {
    vec2 vHoriz = normalize(V.xz + vec2(1e-4));
    vec2 vPerp = vec2(-vHoriz.y, vHoriz.x);

    // Project road coordinates into camera-aligned streak space so point lights stretch toward the viewer
    float lateral = dot(worldPos.xz, vPerp);
    float longitudinal = dot(worldPos.xz, vHoriz);

    float lampColA = pow(0.5 + 0.5 * cos(lateral * 1.65 + wetNoise2D(worldPos.xz * 0.05) * 2.2), 10.0);
    float lampLongA = 0.55 + 0.45 * sin(longitudinal * 0.32 + lateral * 0.4);
    float shimmer = 0.76 + 0.24 * sin(worldPos.x * 3.8 + worldPos.z * 3.4 + timeSec * 5.2 + ringWave * 12.0);

    // Warm golden streetlamp reflection column (linear RGB)
    vec3 warmStreetlamp = vec3(0.95, 0.46, 0.10) * lampColA * lampLongA * shimmer;

    // Storefront & high-rise curtain-wall window grid reflections in reflected ray space
    vec2 winProj = worldPos.xz * 0.55 + R.xz * (2.6 + puddle * 1.8);
    float winBandX = smoothstep(0.45, 0.88, 0.5 + 0.5 * cos(winProj.x * 2.3));
    float winBandZ = smoothstep(0.45, 0.88, 0.5 + 0.5 * cos(winProj.y * 2.3));
    float winPanes = smoothstep(0.52, 0.90, wetNoise2D(floor(winProj * 1.8)));
    float windowMask = max(winBandX, winBandZ) * winPanes * (0.45 + 0.55 * puddle);
    vec3 windowTint = mix(vec3(0.82, 0.48, 0.15), vec3(0.16, 0.48, 0.82), wetHash21(floor(winProj * 0.9)));

    // Subtle crimson/amber intersection signal & vehicle taillight reflection glints
    float tailStreak = pow(0.5 + 0.5 * cos(lateral * 2.9 - 1.1), 16.0) *
                       smoothstep(0.55, 0.92, sin(longitudinal * 0.55 - timeSec * 1.8));
    vec3 signalRed = vec3(0.75, 0.05, 0.04) * tailStreak * 0.65;

    float puddleBoost = (0.34 + 0.86 * puddle) * (0.35 + 0.65 * fresnel);
    refl += (warmStreetlamp * 0.88 + windowTint * windowMask * 0.52 + signalRed) *
            puddleBoost *
            uWetRoadStrength *
            uWetLampStrength *
            midDetail;
  }

  return refl;
}
`;

export function enhanceAsphaltMaterialWithWetReflections(
  mat: THREE.MeshStandardMaterial,
  uniforms: WetRoadShaderUniforms,
  cacheKey: string
): void {
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uWetRoadStrength = uniforms.uWetRoadStrength;
    shader.uniforms.uWetLampStrength = uniforms.uWetLampStrength;
    shader.uniforms.uWetSkyHorizon = uniforms.uWetSkyHorizon;
    shader.uniforms.uWetSkyZenith = uniforms.uWetSkyZenith;
    shader.uniforms.uWetSunDir = uniforms.uWetSunDir;
    shader.uniforms.uWetSunColor = uniforms.uWetSunColor;
    shader.uniforms.uEnvTime = uniforms.uEnvTime;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec3 vWetWorldPos;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
vWetWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
uniform float uEnvTime;
${GLSL_WET_ROAD_PARS}`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
float wetPuddleMask = uWetRoadStrength > 0.01 ? computeRoadPuddleMask(vWetWorldPos.xz) : 0.0;
if (uWetRoadStrength > 0.01) {
  diffuseColor.rgb *= mix(1.0, mix(0.56, 0.34, wetPuddleMask), uWetRoadStrength);
}`
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
if (uWetRoadStrength > 0.01) {
  roughnessFactor = mix(roughnessFactor, mix(0.24, 0.055, wetPuddleMask), uWetRoadStrength);
}`
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
totalEmissiveRadiance += computeWetRoadSpecularReflections(vWetWorldPos, wetPuddleMask, uEnvTime);`
      );
  };
  mat.customProgramCacheKey = () => cacheKey;
}

// ============================================================================
// 3D WEATHER EFFECTS SYSTEM:
//  1. World-Anchored 3D Volumetric Storm Rain Clouds (560m–1,040m MSL)
//  2. City-Wide Slanted Heavy Rain Downpour Curtains / Squall Shafts
//  3. Wide-Area World-Space Raindrop Streaks (Strictly Zero Near-Lens Sheet!)
//  4. Urban Rain-Splash Street Mist + Drifting Highland Mist
// ============================================================================

export interface WeatherEffectsSystem {
  group: THREE.Group;
  updateWeatherState: (
    state: WeatherModulatedState,
    exaggeration: number
  ) => void;
  updateFrame: (elapsedSeconds: number, cameraPos: THREE.Vector3) => void;
  updateExaggeration: (exaggeration: number) => void;
  dispose: () => void;
}

interface MistAnchorSpec {
  baseX: number;
  baseZ: number;
  aglUnits: number;
  radiusX: number;
  radiusZ: number;
  driftAmpX: number;
  driftAmpZ: number;
  driftSpeed: number;
  phase: number;
  opacityWeight: number;
}

function seededRand(seed: number): number {
  const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453123;
  return x - Math.floor(x);
}

function buildHighlandMistAnchors(): MistAnchorSpec[] {
  const anchors: MistAnchorSpec[] = [];
  const corridors: Array<{
    latMin: number;
    latMax: number;
    lngMin: number;
    lngMax: number;
    count: number;
    aglMinM: number;
    aglMaxM: number;
    scaleMin: number;
    scaleMax: number;
    weight: number;
  }> = [
    // 1. Malagos Garden, Chocolate Museum & Philippine Eagle Center Watershed
    {
      latMin: 7.168,
      latMax: 7.208,
      lngMin: 125.402,
      lngMax: 125.452,
      count: 68,
      aglMinM: 18,
      aglMaxM: 115,
      scaleMin: 26,
      scaleMax: 58,
      weight: 1.0,
    },
    // 2. Upper Baguio District / Bemwa Highland Valley
    {
      latMin: 7.195,
      latMax: 7.232,
      lngMin: 125.375,
      lngMax: 125.425,
      count: 44,
      aglMinM: 22,
      aglMaxM: 140,
      scaleMin: 30,
      scaleMax: 66,
      weight: 0.95,
    },
    // 3. Calinan & Sirib–Wangan Upland River Basin
    {
      latMin: 7.135,
      latMax: 7.198,
      lngMin: 125.435,
      lngMax: 125.492,
      count: 46,
      aglMinM: 14,
      aglMaxM: 92,
      scaleMin: 28,
      scaleMax: 62,
      weight: 0.88,
    },
    // 4. Mid-Slope Toril–Calinan–Tamayong Mist Belt (connecting Malagos to Eden)
    {
      latMin: 7.058,
      latMax: 7.145,
      lngMin: 125.378,
      lngMax: 125.472,
      count: 64,
      aglMinM: 18,
      aglMaxM: 125,
      scaleMin: 32,
      scaleMax: 74,
      weight: 0.94,
    },
    // 5. Eden Nature Park Pine Saddle & Toril Uplands (700m - 1,100m)
    {
      latMin: 7.015,
      latMax: 7.062,
      lngMin: 125.405,
      lngMax: 125.468,
      count: 48,
      aglMinM: 22,
      aglMaxM: 145,
      scaleMin: 30,
      scaleMax: 68,
      weight: 0.95,
    },
    // 6. Mount Apo Montane Cloud Forest & Volcanic Summit Flanks (1,100m - 2,850m)
    {
      latMin: 6.968,
      latMax: 7.082,
      lngMin: 125.272,
      lngMax: 125.415,
      count: 88,
      aglMinM: 35,
      aglMaxM: 260,
      scaleMin: 46,
      scaleMax: 115,
      weight: 1.0,
    },
  ];

  let idx = 1;
  for (const c of corridors) {
    for (let i = 0; i < c.count; i++) {
      const r1 = seededRand(idx * 3.17);
      const r2 = seededRand(idx * 7.41);
      const r3 = seededRand(idx * 11.83);
      const r4 = seededRand(idx * 17.29);
      const r5 = seededRand(idx * 23.57);
      idx += 1;

      const lat = c.latMin + (c.latMax - c.latMin) * r1;
      const lng = c.lngMin + (c.lngMax - c.lngMin) * r2;
      const xz = latLngToWorldXZ(lat, lng);
      const aglM = c.aglMinM + (c.aglMaxM - c.aglMinM) * r3;
      const baseScale = c.scaleMin + (c.scaleMax - c.scaleMin) * r4;

      anchors.push({
        baseX: xz.x,
        baseZ: xz.z,
        aglUnits: metersToWorldY(aglM),
        radiusX: baseScale * (0.85 + 0.45 * r5),
        radiusZ: baseScale * (0.75 + 0.45 * (1 - r5)),
        driftAmpX: 8 + 18 * r3,
        driftAmpZ: 5 + 12 * r4,
        driftSpeed: 0.055 + 0.065 * r5,
        phase: r1 * Math.PI * 2,
        opacityWeight: c.weight * (0.68 + 0.32 * r2),
      });
    }
  }

  return anchors;
}

function buildUrbanRainSplashMistAnchors(): MistAnchorSpec[] {
  const anchors: MistAnchorSpec[] = [];
  const zones: Array<{
    latMin: number;
    latMax: number;
    lngMin: number;
    lngMax: number;
    count: number;
    scaleMin: number;
    scaleMax: number;
  }> = [
    // Downtown Davao, Poblacion, Chinatown & Sta. Ana
    {
      latMin: 7.055,
      latMax: 7.092,
      lngMin: 125.595,
      lngMax: 125.635,
      count: 34,
      scaleMin: 26,
      scaleMax: 52,
    },
    // Coastal Road, Bucana, Matina & Shrine Hills foothills
    {
      latMin: 7.038,
      latMax: 7.072,
      lngMin: 125.575,
      lngMax: 125.615,
      count: 22,
      scaleMin: 28,
      scaleMax: 54,
    },
    // Bajada, Lanang, Damosa, Sasa Wharf & DVO Airport
    {
      latMin: 7.092,
      latMax: 7.136,
      lngMin: 125.608,
      lngMax: 125.662,
      count: 24,
      scaleMin: 28,
      scaleMax: 56,
    },
    // Samal West Coast (Limao, Paradise, Babak) & Tagum CBD
    {
      latMin: 7.092,
      latMax: 7.138,
      lngMin: 125.662,
      lngMax: 125.692,
      count: 14,
      scaleMin: 26,
      scaleMax: 48,
    },
    {
      latMin: 7.434,
      latMax: 7.456,
      lngMin: 125.798,
      lngMax: 125.818,
      count: 12,
      scaleMin: 26,
      scaleMax: 48,
    },
  ];

  let idx = 501;
  for (const z of zones) {
    for (let i = 0; i < z.count; i++) {
      const r1 = seededRand(idx * 4.13);
      const r2 = seededRand(idx * 8.29);
      const r3 = seededRand(idx * 12.71);
      const r4 = seededRand(idx * 19.37);
      idx += 1;
      const lat = z.latMin + (z.latMax - z.latMin) * r1;
      const lng = z.lngMin + (z.lngMax - z.lngMin) * r2;
      const xz = latLngToWorldXZ(lat, lng);
      const scale = z.scaleMin + (z.scaleMax - z.scaleMin) * r3;
      anchors.push({
        baseX: xz.x,
        baseZ: xz.z,
        aglUnits: metersToWorldY(14 + 34 * r4),
        radiusX: scale * (0.88 + 0.36 * r2),
        radiusZ: scale * (0.82 + 0.36 * (1 - r2)),
        driftAmpX: 6 + 10 * r3,
        driftAmpZ: 4 + 8 * r4,
        driftSpeed: 0.08,
        phase: r1 * Math.PI * 2,
        opacityWeight: 0.56 + 0.34 * r3,
      });
    }
  }
  return anchors;
}

function createPeriodicStormNoiseTexture(): THREE.DataTexture {
  const size = 128;
  const data = new Uint8Array(size * size * 4);

  const pHash = (ix: number, iy: number, period: number, seed: number): number => {
    const wx = ((ix % period) + period) % period;
    const wy = ((iy % period) + period) % period;
    const n = Math.sin(wx * 127.1 + wy * 311.7 + seed * 74.7) * 43758.5453123;
    return n - Math.floor(n);
  };

  const periodicValueNoise = (
    u: number,
    v: number,
    freq: number,
    seed: number
  ): number => {
    const px = u * freq;
    const py = v * freq;
    const ix = Math.floor(px);
    const iy = Math.floor(py);
    const fx = px - ix;
    const fy = py - iy;
    const sx = fx * fx * (3 - 2 * fx);
    const sy = fy * fy * (3 - 2 * fy);
    const n00 = pHash(ix, iy, freq, seed);
    const n10 = pHash(ix + 1, iy, freq, seed);
    const n01 = pHash(ix, iy + 1, freq, seed);
    const n11 = pHash(ix + 1, iy + 1, freq, seed);
    const nx0 = n00 + (n10 - n00) * sx;
    const nx1 = n01 + (n11 - n01) * sx;
    return nx0 + (nx1 - nx0) * sy;
  };

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      // R: 4-octave tileable billow FBM for storm clouds & mist
      const fbm =
        0.52 * periodicValueNoise(u, v, 4, 1.1) +
        0.26 * periodicValueNoise(u, v, 8, 2.3) +
        0.14 * periodicValueNoise(u, v, 16, 3.7) +
        0.08 * periodicValueNoise(u, v, 32, 5.9);
      // G: fine cloud crown detail
      const fineCloud =
        0.65 * periodicValueNoise(u, v, 12, 7.3) +
        0.35 * periodicValueNoise(u, v, 24, 11.1);
      // B: elongated vertical coarse rain-shaft striations
      const coarseStreak =
        0.65 * periodicValueNoise(u, v, 16, 13.7) +
        0.35 * periodicValueNoise(u, v, 8, 17.9);
      // A: crisp high-frequency vertical rain-shaft streaks
      const fineStreak =
        0.6 * periodicValueNoise(u, v, 32, 23.1) +
        0.4 * periodicValueNoise(u, v, 16, 29.5);

      const idx = (y * size + x) * 4;
      data[idx] = Math.max(0, Math.min(255, Math.round(fbm * 255)));
      data[idx + 1] = Math.max(0, Math.min(255, Math.round(fineCloud * 255)));
      data[idx + 2] = Math.max(0, Math.min(255, Math.round(coarseStreak * 255)));
      data[idx + 3] = Math.max(0, Math.min(255, Math.round(fineStreak * 255)));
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

// 1. World-Anchored 3D Volumetric Rain Clouds (580m – 1,050m MSL)
const STORM_CLOUD_VERTEX_SHADER = /* glsl */ `
  attribute vec4 aCloudAnchor; // x: seedX, y: baseAltY, z: seedZ, w: radius
  attribute vec3 aCloudShape;  // x: heightScale, y: rotAngle, z: darknessSeed

  uniform vec3 uCameraPos;
  uniform float uTime;
  uniform float uDomainSize;

  varying vec2 vLocalUv;
  varying vec3 vCloudWorldPos;
  varying float vDomeLift;
  varying float vDarkSeed;
  varying float vRadialFade;

  void main() {
    vec2 windShift = vec2(-2.2, 1.15) * uTime;
    vec2 relXZ = aCloudAnchor.xz + windShift - uCameraPos.xz;
    vec2 wrappedXZ = mod(relXZ + uDomainSize * 0.5, uDomainSize) - uDomainSize * 0.5;
    float horizDist = length(wrappedXZ);
    float radialFade = 1.0 - smoothstep(uDomainSize * 0.34, uDomainSize * 0.49, horizDist);
    if (radialFade <= 0.005) {
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      return;
    }

    vec2 centerXZ = uCameraPos.xz + wrappedXZ;
    float radius = aCloudAnchor.w;
    vec3 cloudCenter = vec3(centerXZ.x, aCloudAnchor.y + aCloudShape.x * 0.35, centerXZ.y);
    float centerDist = length(cloudCenter - uCameraPos);
    // Part clouds whose core engulfs the camera in the vertex shader to avoid 100%-viewport overdraw
    float centerCamClear = smoothstep(52.0, 128.0, centerDist);
    if (centerCamClear <= 0.02) {
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      return;
    }

    vec4 centerView = viewMatrix * vec4(cloudCenter, 1.0);
    float boundR = radius * 1.12;
    float viewDepth = -centerView.z;
    if (viewDepth < -boundR) {
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      return;
    }
    float safeDepth = max(1.0, viewDepth);
    if (
      abs(centerView.x) > safeDepth * 1.36 + boundR ||
      abs(centerView.y) > safeDepth * 0.82 + boundR
    ) {
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      return;
    }

    vLocalUv = uv;
    vDomeLift = clamp(position.y * 1.65, 0.0, 1.0);
    vDarkSeed = aCloudShape.z;
    vRadialFade = radialFade * centerCamClear;

    float c = cos(aCloudShape.y);
    float s = sin(aCloudShape.y);
    vec2 scaledXZ = vec2(position.x * radius, position.z * radius * 0.86);
    vec2 rotXZ = vec2(scaledXZ.x * c - scaledXZ.y * s, scaledXZ.x * s + scaledXZ.y * c);

    vec3 worldPos = vec3(
      centerXZ.x + rotXZ.x,
      aCloudAnchor.y + position.y * aCloudShape.x,
      centerXZ.y + rotXZ.y
    );
    vCloudWorldPos = worldPos;

    gl_Position = projectionMatrix * viewMatrix * vec4(worldPos, 1.0);
  }
`;

const STORM_CLOUD_FRAGMENT_SHADER = /* glsl */ `
  uniform sampler2D uNoiseTex;
  uniform float uRainIntensity;
  uniform float uTime;
  uniform vec3 uCloudTopColor;
  uniform vec3 uCloudMidColor;
  uniform vec3 uCloudBellyColor;
  uniform vec3 uFogColor;
  uniform float uFogDensity;

  varying vec2 vLocalUv;
  varying vec3 vCloudWorldPos;
  varying float vDomeLift;
  varying float vDarkSeed;
  varying float vRadialFade;

  void main() {
    if (uRainIntensity <= 0.01 || vRadialFade <= 0.005) discard;

    vec2 centered = (vLocalUv - 0.5) * 2.0;
    float rSq = dot(centered, centered);
    if (rSq >= 1.0) discard;
    float r = sqrt(rSq);

    float baseMask = pow(1.0 - rSq, 1.35);
    vec2 worldUv = vCloudWorldPos.xz * 0.0022 + vec2(uTime * 0.0032, -uTime * 0.0018) + vDarkSeed * 1.73;
    vec2 noiseA = texture2D(uNoiseTex, worldUv).rg;
    float fineBillow = texture2D(uNoiseTex, worldUv * 2.7 - vec2(uTime * 0.005, 0.37)).g;
    float billow = noiseA.r * 0.76 + noiseA.g * 0.24;

    float cloudDensity = smoothstep(0.16, 0.68, baseMask * 0.82 + (billow - 0.35) * 0.56);
    float camDist = length(cameraPosition - vCloudWorldPos);
    // Smoothly part clouds around camera so flying inside/near the cloud deck stays crystal clear
    float camClear = smoothstep(22.0, 68.0, camDist);

    float alpha = cloudDensity * vRadialFade * camClear * uRainIntensity * 0.92;
    if (alpha < 0.012) discard;

    // Dark heavy rain-bearing cloud belly underneath, cool silver-slate billows on upper domes
    float coreHeavy = smoothstep(0.15, 0.85, (1.0 - r) * 0.7 + billow * 0.35);
    float upperLight = clamp(vDomeLift * 0.82 + fineBillow * 0.24 - coreHeavy * 0.28, 0.0, 1.0);
    vec3 belly = mix(uCloudMidColor, uCloudBellyColor, clamp(coreHeavy * (0.68 + 0.32 * vDarkSeed), 0.0, 1.0));
    vec3 col = mix(belly, uCloudTopColor, smoothstep(0.18, 0.86, upperLight));

    float fogFactor = 1.0 - exp(-pow(camDist * uFogDensity * 0.72, 2.0));
    col = mix(col, uFogColor, clamp(fogFactor, 0.0, 0.88));

    gl_FragColor = vec4(col, alpha);
  }
`;

// 2. City-Wide Volumetric Slanted Downpour Curtains / Rain Shafts (Clouds -> Ground)
const RAIN_SHAFT_VERTEX_SHADER = /* glsl */ `
  attribute vec4 aShaftSpec; // x: seedX, y: topY, z: seedZ, w: width
  attribute vec2 aShaftExtra; // x: phase, y: densityWeight

  uniform vec3 uCameraPos;
  uniform float uTime;
  uniform float uDomainSize;

  varying vec2 vUv;
  varying vec3 vShaftWorldPos;
  varying float vShaftFade;
  varying float vShaftPhase;

  void main() {
    vec2 squallDrift = vec2(-2.2, 1.15) * uTime;
    vec2 relXZ = aShaftSpec.xz + squallDrift - uCameraPos.xz;
    vec2 wrappedXZ = mod(relXZ + uDomainSize * 0.5, uDomainSize) - uDomainSize * 0.5;
    float centerHorizDist = length(wrappedXZ);
    float farFade = 1.0 - smoothstep(uDomainSize * 0.34, uDomainSize * 0.49, centerHorizDist);
    if (farFade <= 0.005 || centerHorizDist < 36.0) {
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      return;
    }

    vec2 baseCenterXZ = uCameraPos.xz + wrappedXZ;
    float topY = aShaftSpec.y;
    vec4 midView = viewMatrix * vec4(baseCenterXZ.x, topY * 0.45, baseCenterXZ.y, 1.0);
    float shaftBoundR = max(aShaftSpec.w * 1.25, topY * 0.65);
    float shaftDepth = -midView.z;
    if (shaftDepth < -shaftBoundR) {
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      return;
    }
    float safeShaftDepth = max(1.0, shaftDepth);
    if (
      abs(midView.x) > safeShaftDepth * 1.36 + shaftBoundR ||
      abs(midView.y) > safeShaftDepth * 0.82 + shaftBoundR
    ) {
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      return;
    }

    vUv = uv;
    vShaftPhase = aShaftExtra.x;

    float botY = -1.2;
    float yFrac = uv.y;
    float worldY = mix(botY, topY, yFrac);

    // Monsoon wind slant: rain falls from ENE/SE cloud base down-and-westward
    vec2 slantDirXZ = vec2(-0.145, 0.082);
    float fallDist = topY - worldY;
    vec2 axisXZ = baseCenterXZ + slantDirXZ * fallDist;

    vec3 fallAxis = normalize(vec3(slantDirXZ.x, -1.0, slantDirXZ.y));
    vec3 toCam = uCameraPos - vec3(axisXZ.x, worldY, axisXZ.y);
    float dist = max(1.0, length(toCam));
    vec3 side = cross(fallAxis, toCam / dist);
    float sideLen = length(side);
    side = sideLen > 0.001 ? (side / sideLen) : vec3(1.0, 0.0, 0.0);

    vec3 worldPos = vec3(axisXZ.x, worldY, axisXZ.y) + side * (position.x * aShaftSpec.w);
    vShaftWorldPos = worldPos;

    float horizDist = length(worldPos.xz - uCameraPos.xz);
    // Keep volumetric rain curtains strictly in the city mid/far field (>= 420m away)
    // so zero flat curtain ever crosses directly in front of the viewer!
    float nearClear = smoothstep(42.0, 96.0, horizDist);

    vShaftFade = nearClear * farFade * aShaftExtra.y;
    gl_Position = projectionMatrix * viewMatrix * vec4(worldPos, 1.0);
  }
`;

const RAIN_SHAFT_FRAGMENT_SHADER = /* glsl */ `
  uniform sampler2D uNoiseTex;
  uniform float uRainIntensity;
  uniform float uTime;
  uniform vec3 uShaftColor;
  uniform vec3 uFogColor;
  uniform float uFogDensity;

  varying vec2 vUv;
  varying vec3 vShaftWorldPos;
  varying float vShaftFade;
  varying float vShaftPhase;

  void main() {
    if (uRainIntensity <= 0.01 || vShaftFade <= 0.005) discard;

    // Soft Gaussian curtain profile across width + seamless blend into storm cloud base & street splash
    float lateralSoft = pow(sin(clamp(vUv.x, 0.0, 1.0) * 3.14159265), 1.85);
    float topMerge = 1.0 - smoothstep(0.76, 1.0, vUv.y);
    float groundMerge = smoothstep(0.0, 0.14, vUv.y);

    // Fast downward-streaming multi-scale rain striations sampled from periodic storm texture
    float streamCoarse = texture2D(
      uNoiseTex,
      vec2(vUv.x * 0.65 + vShaftPhase * 0.37, vUv.y * 0.28 + uTime * 0.22)
    ).b;
    float streamFine = texture2D(
      uNoiseTex,
      vec2(vUv.x * 1.45 - vShaftPhase * 0.61, vUv.y * 0.52 + uTime * 0.38)
    ).a;
    float gustWave = 0.72 + 0.28 * sin(uTime * 0.75 + vShaftPhase * 6.283 + vUv.y * 2.5);
    float streaks = 0.48 + 0.52 * (streamCoarse * 0.62 + streamFine * 0.38);

    float alpha = uRainIntensity * vShaftFade * lateralSoft * topMerge * groundMerge * streaks * gustWave * 0.42;
    if (alpha < 0.008) discard;

    float camDist = length(cameraPosition - vShaftWorldPos);
    float fogFactor = 1.0 - exp(-pow(camDist * uFogDensity * 0.85, 2.0));
    vec3 col = mix(uShaftColor, uFogColor, clamp(fogFactor, 0.0, 0.9));

    gl_FragColor = vec4(col, alpha);
  }
`;

// 3. World-Space City-Wide Slanted Raindrop Streaks (Altitude-Bounded Below Storm Clouds, Zero Near-Camera Sheet!)
const CITY_RAIN_VERTEX_SHADER = /* glsl */ `
  attribute vec3 aSeedOffset;
  attribute float aDropRand;

  uniform vec3 uCameraPos;
  uniform float uTime;
  uniform vec2 uAreaXZ;
  uniform vec2 uAltBounds;   // x: botY (-0.8), y: topY (68.0 — right inside 3D storm cloud base!)
  uniform vec2 uNearClear;   // x: innerZeroDist, y: fullAppearDist
  uniform vec2 uStreakScale; // x: baseLen, y: baseWidth

  varying float vFade;
  varying vec2 vQuadUv;
  varying vec3 vDropWorldPos;

  void main() {
    float fallSpeed = 52.0 + aDropRand * 24.0;
    vec3 windVel = vec3(-8.2, -fallSpeed, 4.6);

    // Wrap X/Z in world space around camera XZ so rain covers the entire visible cityscape
    vec2 relXZ = aSeedOffset.xz + windVel.xz * uTime - uCameraPos.xz;
    vec2 wrappedXZ = mod(relXZ + uAreaXZ * 0.5, uAreaXZ) - uAreaXZ * 0.5;
    float horizDist = length(wrappedXZ);
    float radialFade = 1.0 - smoothstep(uAreaXZ.x * 0.34, uAreaXZ.x * 0.49, horizDist);
    if (radialFade <= 0.008) {
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      return;
    }

    vec2 worldXZ = uCameraPos.xz + wrappedXZ;

    // Wrap Y strictly in WORLD ALTITUDE between storm-cloud base (topY) and sea/ground (botY)!
    float spanY = max(10.0, uAltBounds.y - uAltBounds.x);
    float rawY = aSeedOffset.y + windVel.y * uTime;
    float worldY = uAltBounds.x + mod(rawY - uAltBounds.x, spanY);

    vec3 worldBase = vec3(worldXZ.x, worldY, worldXZ.y);
    vec4 baseView = viewMatrix * vec4(worldBase, 1.0);
    float dropDepth = -baseView.z;
    if (dropDepth < -8.0) {
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      return;
    }
    float safeDropDepth = max(1.0, dropDepth);
    if (
      abs(baseView.x) > safeDropDepth * 1.38 + 9.0 ||
      abs(baseView.y) > safeDropDepth * 0.84 + 11.0
    ) {
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      return;
    }

    vec3 toCamVec = uCameraPos - worldBase;
    float dist = max(0.5, length(toCamVec));
    // Generous clear zone around camera eye prevents ANY distracting screen-front rain sheet!
    float nearSafe = smoothstep(uNearClear.x, uNearClear.y, dist);
    if (nearSafe <= 0.008) {
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      return;
    }

    vec3 streakDir = normalize(windVel);
    vec3 toCam = toCamVec / dist;

    vec3 sideCross = cross(streakDir, toCam);
    float sideLen = length(sideCross);
    vec3 sideDir = sideLen > 0.001 ? (sideCross / sideLen) : vec3(1.0, 0.0, 0.0);

    float streakLen = uStreakScale.x * (0.78 + aDropRand * 0.68);
    float naturalWidth = clamp(uStreakScale.y + dist * 0.0009, uStreakScale.y, uStreakScale.y * 3.8);
    // Sub-pixel floor keeps distant world-space rain streaks crisp across the entire 1440x900 city vista
    float minPxWidth = dist * 0.00175;
    float ribbonWidth = max(naturalWidth, minPxWidth);
    float widthAtten = clamp(naturalWidth / max(ribbonWidth, 0.001), 0.44, 1.0);

    float alongT = position.y + 0.5;
    vec3 worldPos = worldBase
      + streakDir * (alongT * streakLen)
      + sideDir * (position.x * ribbonWidth);
    vDropWorldPos = worldPos;

    float cloudTopFade = 1.0 - smoothstep(uAltBounds.y - 8.0, uAltBounds.y, worldY);
    float groundBotFade = smoothstep(uAltBounds.x, uAltBounds.x + 2.2, worldY);

    // Modulate density by moving world-space squall waves so heavy rain sweeps across districts naturally
    float squallWave = 0.62 + 0.38 * sin(worldXZ.x * 0.018 + worldXZ.y * 0.014 + uTime * 0.55);

    vFade = nearSafe * radialFade * cloudTopFade * groundBotFade * squallWave * widthAtten;
    vQuadUv = uv;

    gl_Position = projectionMatrix * viewMatrix * vec4(worldPos, 1.0);
  }
`;

const CITY_RAIN_FRAGMENT_SHADER = /* glsl */ `
  uniform float uRainIntensity;
  uniform vec3 uRainColor;
  uniform vec3 uFogColor;
  uniform float uFogDensity;
  uniform float uBaseAlpha;

  varying float vFade;
  varying vec2 vQuadUv;
  varying vec3 vDropWorldPos;

  void main() {
    if (uRainIntensity <= 0.01 || vFade <= 0.008) discard;

    float crossEdge = 1.0 - smoothstep(0.12, 0.5, abs(vQuadUv.x - 0.5));
    float tipAlpha = smoothstep(0.0, 0.82, vQuadUv.y) * (1.0 - smoothstep(0.86, 1.0, vQuadUv.y));
    float alpha = uRainIntensity * vFade * crossEdge * tipAlpha * uBaseAlpha;
    if (alpha < 0.008) discard;

    float camDist = length(cameraPosition - vDropWorldPos);
    float fogFactor = 1.0 - exp(-pow(camDist * uFogDensity * 0.75, 2.0));
    vec3 highlightCol = mix(uRainColor, vec3(0.88, 0.94, 0.99), smoothstep(0.5, 0.9, vQuadUv.y) * 0.32);
    vec3 col = mix(highlightCol, uFogColor, clamp(fogFactor, 0.0, 0.85));

    gl_FragColor = vec4(col, alpha);
  }
`;

const MIST_VERTEX_SHADER = /* glsl */ `
  attribute vec3 aDriftParams;
  attribute float aMistWeight;

  uniform float uTime;

  varying vec2 vLocalUv;
  varying vec3 vMistWorldPos;
  varying float vMistWeight;
  varying float vDomeLift;

  void main() {
    float ampX = aDriftParams.x;
    float ampZ = aDriftParams.y;
    float phase = aDriftParams.z;

    vec3 driftVec = vec3(
      sin(uTime * 0.075 + phase) * ampX,
      sin(uTime * 0.11 + phase * 0.7) * 0.45,
      cos(uTime * 0.062 + phase * 1.3) * ampZ
    );
    vec3 instCenter = instanceMatrix[3].xyz + driftVec;
    float instRadius = max(length(instanceMatrix[0].xyz), length(instanceMatrix[2].xyz)) * 1.45 + 12.0;
    vec4 centerView = viewMatrix * vec4(instCenter, 1.0);
    float mistDepth = -centerView.z;
    if (mistDepth < -instRadius || mistDepth > 4800.0 + instRadius) {
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      return;
    }
    float safeMistDepth = max(1.0, mistDepth);
    if (
      abs(centerView.x) > safeMistDepth * 1.36 + instRadius ||
      abs(centerView.y) > safeMistDepth * 0.82 + instRadius
    ) {
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      return;
    }

    vec4 worldBase = instanceMatrix * vec4(position, 1.0);
    worldBase.xyz += driftVec;
    vec4 mistView = viewMatrix * worldBase;

    vLocalUv = uv;
    vMistWeight = aMistWeight;
    vDomeLift = clamp(position.y * 2.2, 0.0, 1.0);
    vMistWorldPos = worldBase.xyz;
    gl_Position = projectionMatrix * mistView;
  }
`;

const MIST_FRAGMENT_SHADER = /* glsl */ `
  uniform sampler2D uNoiseTex;
  uniform float uMistIntensity;
  uniform float uTime;
  uniform vec3 uMistTopColor;
  uniform vec3 uMistBaseColor;
  uniform vec3 uFogColor;
  uniform float uFogDensity;

  varying vec2 vLocalUv;
  varying vec3 vMistWorldPos;
  varying float vMistWeight;
  varying float vDomeLift;

  void main() {
    if (uMistIntensity <= 0.01) discard;

    vec2 centered = (vLocalUv - 0.5) * 2.0;
    float rSq = dot(centered, centered);
    if (rSq >= 1.0) discard;

    float camDist = length(cameraPosition - vMistWorldPos);
    if (camDist > 4800.0) discard;

    float radialFeather = pow(1.0 - rSq, 1.85);
    vec2 wUv = vMistWorldPos.xz * 0.0042 + vec2(uTime * 0.0032, -uTime * 0.0019);
    float billow = texture2D(uNoiseTex, wUv).r;
    float wispy = smoothstep(0.24, 0.78, billow * 0.75 + radialFeather * 0.42);

    float camSoft = smoothstep(14.0, 42.0, camDist) * (1.0 - smoothstep(2200.0, 4800.0, camDist));

    float alpha = radialFeather * wispy * vMistWeight * uMistIntensity * camSoft * 0.72;
    if (alpha < 0.008) discard;

    vec3 col = mix(uMistBaseColor, uMistTopColor, clamp(vDomeLift * 0.65 + billow * 0.35, 0.0, 1.0));
    float fogFactor = 1.0 - exp(-pow(camDist * uFogDensity, 2.0));
    col = mix(col, uFogColor, clamp(fogFactor, 0.0, 1.0));

    gl_FragColor = vec4(col, alpha);
  }
`;

export function createWeatherEffectsSystem(
  _isSoftwareGl: boolean,
  initialExaggeration: number
): WeatherEffectsSystem {
  const group = new THREE.Group();
  group.name = 'TropicalWeatherEffects';
  const identityMat = new THREE.Matrix4();
  const stormNoiseTex = createPeriodicStormNoiseTexture();

  // --------------------------------------------------------------------------
  // 1. World-Anchored 3D Volumetric Rain Cloud Canopy (560m – 1,040m MSL)
  // --------------------------------------------------------------------------
  const stormCloudDomain = 2400; // 24km x 24km seamless periodic world tile
  const stormCloudCount = 68;
  const stormCloudGeo = new THREE.PlaneGeometry(2, 2, 6, 6);
  stormCloudGeo.rotateX(-Math.PI / 2);
  const scPos = stormCloudGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < scPos.count; i++) {
    const px = scPos.getX(i);
    const pz = scPos.getZ(i);
    const rSq = Math.min(1, px * px + pz * pz);
    // Flat heavy nimbostratus rain base at rim, billowy multi-cell cumulonimbus crown above
    const lobe =
      0.5 +
      0.28 * Math.cos(px * 2.6 + 0.4) * Math.cos(pz * 2.4 - 0.3) +
      0.16 * Math.sin(px * 4.3 - pz * 3.7);
    const domeY = Math.pow(Math.max(0, 1 - rSq), 0.75) * (0.44 + 0.34 * lobe);
    scPos.setY(i, domeY);
  }
  stormCloudGeo.computeVertexNormals();

  const cloudAnchors = new Float32Array(stormCloudCount * 4);
  const cloudShapes = new Float32Array(stormCloudCount * 3);
  for (let i = 0; i < stormCloudCount; i++) {
    const r1 = seededRand(i * 3.71 + 11);
    const r2 = seededRand(i * 7.13 + 19);
    const r3 = seededRand(i * 11.47 + 29);
    const r4 = seededRand(i * 17.83 + 37);
    const r5 = seededRand(i * 23.19 + 43);

    cloudAnchors[i * 4] = (r1 - 0.5) * stormCloudDomain;
    cloudAnchors[i * 4 + 1] = 31.0 + r2 * 42.0; // 310m to 730m MSL storm cloud base
    cloudAnchors[i * 4 + 2] = (r3 - 0.5) * stormCloudDomain;
    cloudAnchors[i * 4 + 3] = 125.0 + r4 * 145.0; // 2.5km to 5.4km cloud cell diameter

    cloudShapes[i * 3] = 16.0 + r5 * 24.0; // 160m to 400m vertical billow thickness
    cloudShapes[i * 3 + 1] = r1 * Math.PI * 2;
    cloudShapes[i * 3 + 2] = 0.35 + 0.65 * r2;
  }
  stormCloudGeo.setAttribute(
    'aCloudAnchor',
    new THREE.InstancedBufferAttribute(cloudAnchors, 4)
  );
  stormCloudGeo.setAttribute(
    'aCloudShape',
    new THREE.InstancedBufferAttribute(cloudShapes, 3)
  );

  const stormCloudMat = new THREE.ShaderMaterial({
    vertexShader: STORM_CLOUD_VERTEX_SHADER,
    fragmentShader: STORM_CLOUD_FRAGMENT_SHADER,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      uNoiseTex: { value: stormNoiseTex },
      uCameraPos: { value: new THREE.Vector3() },
      uTime: { value: 0 },
      uDomainSize: { value: stormCloudDomain },
      uRainIntensity: { value: 0 },
      uCloudTopColor: { value: new THREE.Color('#6d839b') },
      uCloudMidColor: { value: new THREE.Color('#3b4f66') },
      uCloudBellyColor: { value: new THREE.Color('#192738') },
      uFogColor: { value: new THREE.Color('#465b71') },
      uFogDensity: { value: 0.00028 },
    },
  });

  const stormCloudMesh = new THREE.InstancedMesh(
    stormCloudGeo,
    stormCloudMat,
    stormCloudCount
  );
  for (let i = 0; i < stormCloudCount; i++) {
    stormCloudMesh.setMatrixAt(i, identityMat);
  }
  stormCloudMesh.instanceMatrix.needsUpdate = true;
  stormCloudMesh.frustumCulled = false;
  stormCloudMesh.renderOrder = 15;
  stormCloudMesh.visible = false;
  group.add(stormCloudMesh);

  // --------------------------------------------------------------------------
  // 2. City-Wide Volumetric Slanted Heavy Rain Downpour Shafts / Curtains
  // --------------------------------------------------------------------------
  const shaftDomain = 1850; // 18.5km x 18.5km city & gulf coverage
  const shaftCount = 72;
  const shaftGeo = new THREE.PlaneGeometry(1, 1, 1, 3);
  const shaftSpecs = new Float32Array(shaftCount * 4);
  const shaftExtras = new Float32Array(shaftCount * 2);

  for (let i = 0; i < shaftCount; i++) {
    const r1 = seededRand(i * 5.23 + 71);
    const r2 = seededRand(i * 9.67 + 83);
    const r3 = seededRand(i * 14.31 + 97);
    const r4 = seededRand(i * 19.91 + 109);

    shaftSpecs[i * 4] = (r1 - 0.5) * shaftDomain;
    shaftSpecs[i * 4 + 1] = 36.0 + r2 * 28.0; // Descends directly out of the 3D storm cloud bellies!
    shaftSpecs[i * 4 + 2] = (r3 - 0.5) * shaftDomain;
    shaftSpecs[i * 4 + 3] = 62.0 + r4 * 92.0; // 620m to 1.54km wide rain squall curtains

    shaftExtras[i * 2] = r1 * 6.28318;
    shaftExtras[i * 2 + 1] = 0.58 + 0.42 * r2;
  }
  shaftGeo.setAttribute(
    'aShaftSpec',
    new THREE.InstancedBufferAttribute(shaftSpecs, 4)
  );
  shaftGeo.setAttribute(
    'aShaftExtra',
    new THREE.InstancedBufferAttribute(shaftExtras, 2)
  );

  const rainShaftMat = new THREE.ShaderMaterial({
    vertexShader: RAIN_SHAFT_VERTEX_SHADER,
    fragmentShader: RAIN_SHAFT_FRAGMENT_SHADER,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      uNoiseTex: { value: stormNoiseTex },
      uCameraPos: { value: new THREE.Vector3() },
      uTime: { value: 0 },
      uDomainSize: { value: shaftDomain },
      uRainIntensity: { value: 0 },
      uShaftColor: { value: new THREE.Color('#7f98b2') },
      uFogColor: { value: new THREE.Color('#465b71') },
      uFogDensity: { value: 0.00028 },
    },
  });

  const rainShaftMesh = new THREE.InstancedMesh(
    shaftGeo,
    rainShaftMat,
    shaftCount
  );
  for (let i = 0; i < shaftCount; i++) {
    rainShaftMesh.setMatrixAt(i, identityMat);
  }
  rainShaftMesh.instanceMatrix.needsUpdate = true;
  rainShaftMesh.frustumCulled = false;
  rainShaftMesh.renderOrder = 16;
  rainShaftMesh.visible = false;
  group.add(rainShaftMesh);

  // --------------------------------------------------------------------------
  // 3. Two-Tier World-Space City Rain Streaks (Mid-City + Wide-City, Zero Lens Sheet!)
  // --------------------------------------------------------------------------
  const buildWorldRainTier = (opts: {
    count: number;
    areaWidth: number;
    botY: number;
    topY: number;
    nearZeroDist: number;
    nearFullDist: number;
    streakLen: number;
    streakWidth: number;
    baseAlpha: number;
    seedBase: number;
    renderOrder: number;
  }) => {
    const geo = new THREE.PlaneGeometry(1, 1);
    const offsets = new Float32Array(opts.count * 3);
    const rands = new Float32Array(opts.count);
    const spanY = opts.topY - opts.botY;

    for (let i = 0; i < opts.count; i++) {
      const s = opts.seedBase + i;
      offsets[i * 3] = (seededRand(s * 3.1 + 1) - 0.5) * opts.areaWidth;
      offsets[i * 3 + 1] = opts.botY + seededRand(s * 5.7 + 2) * spanY;
      offsets[i * 3 + 2] = (seededRand(s * 8.3 + 3) - 0.5) * opts.areaWidth;
      rands[i] = seededRand(s * 13.9 + 4);
    }
    geo.setAttribute(
      'aSeedOffset',
      new THREE.InstancedBufferAttribute(offsets, 3)
    );
    geo.setAttribute(
      'aDropRand',
      new THREE.InstancedBufferAttribute(rands, 1)
    );

    const mat = new THREE.ShaderMaterial({
      vertexShader: CITY_RAIN_VERTEX_SHADER,
      fragmentShader: CITY_RAIN_FRAGMENT_SHADER,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.NormalBlending,
      uniforms: {
        uCameraPos: { value: new THREE.Vector3() },
        uTime: { value: 0 },
        uAreaXZ: { value: new THREE.Vector2(opts.areaWidth, opts.areaWidth) },
        uAltBounds: { value: new THREE.Vector2(opts.botY, opts.topY) },
        uNearClear: {
          value: new THREE.Vector2(opts.nearZeroDist, opts.nearFullDist),
        },
        uStreakScale: {
          value: new THREE.Vector2(opts.streakLen, opts.streakWidth),
        },
        uRainIntensity: { value: 0 },
        uRainColor: { value: new THREE.Color('#b6cfe8') },
        uFogColor: { value: new THREE.Color('#465b71') },
        uFogDensity: { value: 0.00028 },
        uBaseAlpha: { value: opts.baseAlpha },
      },
    });

    const mesh = new THREE.InstancedMesh(geo, mat, opts.count);
    for (let i = 0; i < opts.count; i++) {
      mesh.setMatrixAt(i, identityMat);
    }
    mesh.instanceMatrix.needsUpdate = true;
    mesh.frustumCulled = false;
    mesh.renderOrder = opts.renderOrder;
    mesh.visible = false;
    group.add(mesh);
    return { geo, mat, mesh };
  };

  // Mid-field city rain (2.8km x 2.8km): strictly zero drops within 250m of camera lens!
  const rainMidTier = buildWorldRainTier({
    count: 3400,
    areaWidth: 280,
    botY: -0.8,
    topY: 56.0,
    nearZeroDist: 25.0,
    nearFullDist: 52.0,
    streakLen: 4.8,
    streakWidth: 0.075,
    baseAlpha: 0.56,
    seedBase: 1000,
    renderOrder: 18,
  });

  // Wide-city heavy downpour (6.8km x 6.8km): blankets Downtown, Coastal Rd, Lanang & Samal!
  const rainWideTier = buildWorldRainTier({
    count: 3000,
    areaWidth: 680,
    botY: -0.8,
    topY: 62.0,
    nearZeroDist: 52.0,
    nearFullDist: 108.0,
    streakLen: 7.4,
    streakWidth: 0.145,
    baseAlpha: 0.46,
    seedBase: 9000,
    renderOrder: 17,
  });

  // --------------------------------------------------------------------------
  // 4. Shared Sculpted Dome Geometry for Highland Mist + Urban Rain-Splash Mist
  // --------------------------------------------------------------------------
  const buildMistLayer = (anchors: MistAnchorSpec[], renderOrder: number) => {
    const geo = new THREE.PlaneGeometry(2, 2, 8, 8);
    geo.rotateX(-Math.PI / 2);
    const mPos = geo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < mPos.count; i++) {
      const px = mPos.getX(i);
      const pz = mPos.getZ(i);
      const rSq = Math.min(1, px * px + pz * pz);
      mPos.setY(i, (1 - rSq) * 0.36);
    }
    geo.computeVertexNormals();

    const driftAttr = new Float32Array(anchors.length * 3);
    const weightAttr = new Float32Array(anchors.length);
    for (let i = 0; i < anchors.length; i++) {
      const a = anchors[i];
      driftAttr[i * 3] = a.driftAmpX;
      driftAttr[i * 3 + 1] = a.driftAmpZ;
      driftAttr[i * 3 + 2] = a.phase;
      weightAttr[i] = a.opacityWeight;
    }
    geo.setAttribute(
      'aDriftParams',
      new THREE.InstancedBufferAttribute(driftAttr, 3)
    );
    geo.setAttribute(
      'aMistWeight',
      new THREE.InstancedBufferAttribute(weightAttr, 1)
    );

    const mat = new THREE.ShaderMaterial({
      vertexShader: MIST_VERTEX_SHADER,
      fragmentShader: MIST_FRAGMENT_SHADER,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: {
        uNoiseTex: { value: stormNoiseTex },
        uMistIntensity: { value: 0.06 },
        uTime: { value: 0 },
        uMistTopColor: { value: new THREE.Color('#f4f8fc') },
        uMistBaseColor: { value: new THREE.Color('#b6cadb') },
        uFogColor: { value: new THREE.Color('#cdd4d8') },
        uFogDensity: { value: 0.000112 },
      },
    });

    const mesh = new THREE.InstancedMesh(geo, mat, anchors.length);
    mesh.frustumCulled = false;
    mesh.renderOrder = renderOrder;
    group.add(mesh);
    return { anchors, geo, mat, mesh };
  };

  const highlandMist = buildMistLayer(buildHighlandMistAnchors(), 14);
  const urbanRainMist = buildMistLayer(buildUrbanRainSplashMistAnchors(), 14);
  urbanRainMist.mesh.visible = false;

  const dummy = new THREE.Object3D();
  const rebuildAllMistMatrices = (exaggeration: number) => {
    for (const layer of [highlandMist, urbanRainMist]) {
      for (let i = 0; i < layer.anchors.length; i++) {
        const a = layer.anchors[i];
        const groundY = Math.max(
          0.2,
          sampleRenderedTerrainWorldY(a.baseX, a.baseZ, exaggeration)
        );
        dummy.position.set(a.baseX, groundY + a.aglUnits, a.baseZ);
        dummy.rotation.set(0, a.phase, 0);
        dummy.scale.set(a.radiusX, 4.4 + (a.radiusX / 42) * 3.4, a.radiusZ);
        dummy.updateMatrix();
        layer.mesh.setMatrixAt(i, dummy.matrix);
      }
      layer.mesh.instanceMatrix.needsUpdate = true;
    }
  };
  rebuildAllMistMatrices(initialExaggeration);

  let currentExag = initialExaggeration;

  return {
    group,
    updateWeatherState: (state, exaggeration) => {
      if (Math.abs(exaggeration - currentExag) > 0.001) {
        currentExag = exaggeration;
        rebuildAllMistMatrices(exaggeration);
      }
      const rainActive = state.rainIntensity > 0.01;
      const isNight =
        state.lighting.id === 'night' || state.lighting.id === 'twilight';

      // 1. 3D Volumetric Rain Clouds
      stormCloudMat.uniforms.uRainIntensity.value = state.rainIntensity;
      stormCloudMat.uniforms.uFogColor.value.set(state.lighting.fogColor);
      stormCloudMat.uniforms.uFogDensity.value = state.lighting.fogDensity;
      stormCloudMat.uniforms.uCloudTopColor.value.set(
        isNight ? '#2c3f56' : '#7389a1'
      );
      stormCloudMat.uniforms.uCloudMidColor.value.set(
        isNight ? '#192738' : '#3d5269'
      );
      stormCloudMat.uniforms.uCloudBellyColor.value.set(
        isNight ? '#0a121e' : '#1a2838'
      );
      stormCloudMesh.visible = rainActive;

      // 2. Slanted City-Wide Rain Downpour Shafts
      rainShaftMat.uniforms.uRainIntensity.value = state.rainIntensity;
      rainShaftMat.uniforms.uFogColor.value.set(state.lighting.fogColor);
      rainShaftMat.uniforms.uFogDensity.value = state.lighting.fogDensity;
      rainShaftMat.uniforms.uShaftColor.value.set(
        isNight ? '#3d5570' : '#859eb7'
      );
      rainShaftMesh.visible = rainActive;

      // 3. Mid + Wide World-Space City Rain Streaks
      const dropHex = isNight ? '#96b8da' : '#cfe3f7';
      for (const tier of [rainMidTier, rainWideTier]) {
        tier.mat.uniforms.uRainIntensity.value = state.rainIntensity;
        tier.mat.uniforms.uRainColor.value.set(dropHex);
        tier.mat.uniforms.uFogColor.value.set(state.lighting.fogColor);
        tier.mat.uniforms.uFogDensity.value = state.lighting.fogDensity;
        tier.mesh.visible = rainActive;
      }

      // 4. Highland Mist + Urban Rain-Splash Street Mist
      highlandMist.mat.uniforms.uMistIntensity.value = state.mistIntensity;
      highlandMist.mesh.visible = state.mistIntensity > 0.01;
      highlandMist.mat.uniforms.uFogColor.value.set(state.lighting.fogColor);
      highlandMist.mat.uniforms.uFogDensity.value = state.lighting.fogDensity;

      if (state.rainIntensity > 0.5) {
        highlandMist.mat.uniforms.uMistTopColor.value.set(
          isNight ? '#2a3c52' : '#758ba1'
        );
        highlandMist.mat.uniforms.uMistBaseColor.value.set(
          isNight ? '#1b293b' : '#4e6378'
        );
      } else {
        highlandMist.mat.uniforms.uMistTopColor.value.set(
          isNight ? '#334861' : '#f8fbff'
        );
        highlandMist.mat.uniforms.uMistBaseColor.value.set(
          isNight ? '#1f2f42' : '#c6d8e8'
        );
      }

      urbanRainMist.mat.uniforms.uMistIntensity.value =
        state.rainIntensity * 0.42;
      urbanRainMist.mesh.visible = rainActive;
      urbanRainMist.mat.uniforms.uFogColor.value.set(state.lighting.fogColor);
      urbanRainMist.mat.uniforms.uFogDensity.value = state.lighting.fogDensity;
      urbanRainMist.mat.uniforms.uMistTopColor.value.set(
        isNight ? '#25374c' : '#6c8298'
      );
      urbanRainMist.mat.uniforms.uMistBaseColor.value.set(
        isNight ? '#182536' : '#4c6177'
      );
    },
    updateFrame: (elapsedSeconds, cameraPos) => {
      stormCloudMat.uniforms.uTime.value = elapsedSeconds;
      stormCloudMat.uniforms.uCameraPos.value.copy(cameraPos);

      rainShaftMat.uniforms.uTime.value = elapsedSeconds;
      rainShaftMat.uniforms.uCameraPos.value.copy(cameraPos);

      rainMidTier.mat.uniforms.uTime.value = elapsedSeconds;
      rainMidTier.mat.uniforms.uCameraPos.value.copy(cameraPos);

      rainWideTier.mat.uniforms.uTime.value = elapsedSeconds;
      rainWideTier.mat.uniforms.uCameraPos.value.copy(cameraPos);

      highlandMist.mat.uniforms.uTime.value = elapsedSeconds;
      urbanRainMist.mat.uniforms.uTime.value = elapsedSeconds;
    },
    updateExaggeration: (exaggeration) => {
      currentExag = exaggeration;
      rebuildAllMistMatrices(exaggeration);
    },
    dispose: () => {
      stormNoiseTex.dispose();
      stormCloudGeo.dispose();
      stormCloudMat.dispose();
      stormCloudMesh.dispose();
      shaftGeo.dispose();
      rainShaftMat.dispose();
      rainShaftMesh.dispose();
      rainMidTier.geo.dispose();
      rainMidTier.mat.dispose();
      rainMidTier.mesh.dispose();
      rainWideTier.geo.dispose();
      rainWideTier.mat.dispose();
      rainWideTier.mesh.dispose();
      highlandMist.geo.dispose();
      highlandMist.mat.dispose();
      highlandMist.mesh.dispose();
      urbanRainMist.geo.dispose();
      urbanRainMist.mat.dispose();
      urbanRainMist.mesh.dispose();
    },
  };
}

// ============================================================================
// CINEMATIC DRONE TOUR SPLINE ENGINE (CONTINUOUS CLOSED-LOOP CATMULL-ROM)
// ============================================================================

interface DroneKeyframe {
  eyeLat: number;
  eyeLng: number;
  eyeAglMeters: number;
  targetLat: number;
  targetLng: number;
  targetAglMeters: number;
}

interface InternalDroneTourDefinition extends DroneTourSpec {
  keyframes: DroneKeyframe[];
}

export const DRONE_TOUR_ORDER: readonly DroneTourId[] = [
  'downtown-coastal',
  'samal-bridge-resorts',
  'tagum-palm-landmarks',
] as const;

const INTERNAL_DRONE_TOURS: Record<DroneTourId, InternalDroneTourDefinition> = {
  'downtown-coastal': {
    id: 'downtown-coastal',
    name: "Grand Davao, Jack's Ridge & Samal Loop",
    shortLabel: 'Davao · Ridge · Samal',
    subtitle:
      "Sta. Ana Wharf · Poblacion · Bucana & Coastal Rd · Jack's Ridge · Ma-a & Bajada · Samal Bridge & Island Loop",
    durationSec: 112,
    chapters: [
      {
        progressStart: 0.0,
        title: 'Sta. Ana Wharf & Magsaysay Park',
        subtitle: 'Twin finger piers, Kadayawan Cultural Village & bayfront promenade',
        lat: 7.0752,
        lng: 125.6264,
      },
      {
        progressStart: 0.1,
        title: 'Poblacion CBD & Civic Heritage Core',
        subtitle: 'Roxas Night Market, People’s Park Durian Dome, Cathedral & City Hall',
        lat: 7.0672,
        lng: 125.6095,
      },
      {
        progressStart: 0.22,
        title: 'Bucana Bridge & Coastal Road Esplanade',
        subtitle: 'Extradosed river-mouth bridge, oceanfront boulevard & Times Beach',
        lat: 7.0452,
        lng: 125.6005,
      },
      {
        progressStart: 0.39,
        title: "Shrine Hills & Jack's Ridge Overlook",
        subtitle: 'Climbing right from Times Beach up to the historic ridge panorama',
        lat: 7.0663,
        lng: 125.5822,
      },
      {
        progressStart: 0.5,
        title: 'Ma-a Uplands & Davao River S-Bend',
        subtitle: 'Sweeping north and east above Crocodile Park & Riverfront Heights',
        lat: 7.0868,
        lng: 125.5992,
      },
      {
        progressStart: 0.61,
        title: 'Bajada CBD & Direct Lanang Corridor',
        subtitle: 'Descending back into the city on a direct run toward Samal Bridge',
        lat: 7.0925,
        lng: 125.6215,
      },
      {
        progressStart: 0.74,
        title: 'Samal–Davao Connector Bridge (SIDC)',
        subtitle: 'Direct crossing over the 75m extradosed pylons & Pakiputan Strait',
        lat: 7.1014,
        lng: 125.6569,
      },
      {
        progressStart: 0.84,
        title: 'Samal Flyover & Pakiputan Return Loop',
        subtitle: 'Limao & Paradise Island sweep before banking back to Sta. Ana Wharf',
        lat: 7.0965,
        lng: 125.6648,
      },
    ],
    keyframes: [
      // 0: Start — Over Pakiputan harbor approaching Sta. Ana Twin Piers & Magsaysay Park
      {
        eyeLat: 7.0785,
        eyeLng: 125.6312,
        eyeAglMeters: 62,
        targetLat: 7.0752,
        targetLng: 125.6262,
        targetAglMeters: 16,
      },
      // 1: Sweeping low past Magsaysay Park Amphitheater & Chinatown Arch toward Roxas Ave
      {
        eyeLat: 7.0728,
        eyeLng: 125.6268,
        eyeAglMeters: 68,
        targetLat: 7.0715,
        targetLng: 125.6138,
        targetAglMeters: 22,
      },
      // 2: Gliding above Poblacion CBD & People's Park looking toward San Pedro & City Hall
      {
        eyeLat: 7.0722,
        eyeLng: 125.6148,
        eyeAglMeters: 86,
        targetLat: 7.0688,
        targetLng: 125.6084,
        targetAglMeters: 24,
      },
      // 3: Framing San Pedro Cathedral & 1926 Davao City Hall civic square
      {
        eyeLat: 7.0658,
        eyeLng: 125.6138,
        eyeAglMeters: 74,
        targetLat: 7.0644,
        targetLng: 125.6088,
        targetAglMeters: 20,
      },
      // 4: Banking south over Roxas Coastal Rotunda toward Bucana River Mouth
      {
        eyeLat: 7.0585,
        eyeLng: 125.6188,
        eyeAglMeters: 58,
        targetLat: 7.0485,
        targetLng: 125.6082,
        targetAglMeters: 20,
      },
      // 5: Low offshore pass alongside Bucana Cable-Stayed Bridge pylons & traffic
      {
        eyeLat: 7.0448,
        eyeLng: 125.6118,
        eyeAglMeters: 48,
        targetLat: 7.0475,
        targetLng: 125.6068,
        targetAglMeters: 20,
      },
      // 6: Cruising low along the oceanfront Davao Coastal Bypass Road Esplanade
      {
        eyeLat: 7.0458,
        eyeLng: 125.6042,
        eyeAglMeters: 46,
        targetLat: 7.0448,
        targetLng: 125.5955,
        targetAglMeters: 14,
      },
      // 7: Passing landscaped Times Beach Rotunda & banking RIGHT inland toward Shrine Hills
      {
        eyeLat: 7.0408,
        eyeLng: 125.5955,
        eyeAglMeters: 54,
        targetLat: 7.0468,
        targetLng: 125.5902,
        targetAglMeters: 16,
      },
      // 8: Turning right (north-northwest) across Matina toward the Shrine Hills escarpment
      {
        eyeLat: 7.0522,
        eyeLng: 125.5878,
        eyeAglMeters: 72,
        targetLat: 7.0648,
        targetLng: 125.5825,
        targetAglMeters: 28,
      },
      // 9: Cresting Shrine Hills ridge right over Jack's Ridge amphitheater & city overlook
      {
        eyeLat: 7.0652,
        eyeLng: 125.5808,
        eyeAglMeters: 68,
        targetLat: 7.0672,
        targetLng: 125.5858,
        targetAglMeters: 22,
      },
      // 10: Continuing further north and east along northern Shrine Hills & Ma-a ridge
      {
        eyeLat: 7.0768,
        eyeLng: 125.5885,
        eyeAglMeters: 76,
        targetLat: 7.0825,
        targetLng: 125.5965,
        targetAglMeters: 22,
      },
      // 11: Further north & east over the Davao River S-Bend, Crocodile Park & Riverfront
      {
        eyeLat: 7.0868,
        eyeLng: 125.5992,
        eyeAglMeters: 82,
        targetLat: 7.0882,
        targetLng: 125.6095,
        targetAglMeters: 24,
      },
      // 12: Descending back down into the city over Bajada / Abreeza & J.P. Laurel Avenue
      {
        eyeLat: 7.0892,
        eyeLng: 125.6135,
        eyeAglMeters: 78,
        targetLat: 7.0938,
        targetLng: 125.6265,
        targetAglMeters: 24,
      },
      // 13: Taking a direct east-northeast route across Damosa & Lanang toward Samal Bridge
      {
        eyeLat: 7.0952,
        eyeLng: 125.6298,
        eyeAglMeters: 74,
        targetLat: 7.0998,
        targetLng: 125.6462,
        targetAglMeters: 26,
      },
      // 14: Direct run past SM Lanang & Azuela Cove onto the SIDC Bridge western approach
      {
        eyeLat: 7.0995,
        eyeLng: 125.6458,
        eyeAglMeters: 68,
        targetLat: 7.1016,
        targetLng: 125.6558,
        targetAglMeters: 44,
      },
      // 15: Soaring directly across the Samal–Davao Connector Bridge main navigation span
      {
        eyeLat: 7.0982,
        eyeLng: 125.6572,
        eyeAglMeters: 72,
        targetLat: 7.1014,
        targetLng: 125.6638,
        targetAglMeters: 36,
      },
      // 16: Quick scenic flyover of Samal Island — Limao Landing & Paradise Island coral reef
      {
        eyeLat: 7.1028,
        eyeLng: 125.6662,
        eyeAglMeters: 62,
        targetLat: 7.0985,
        targetLng: 125.6685,
        targetAglMeters: 16,
      },
      // 17: Banking around over Samal's Costa Marina white-sand coast to turn back toward Davao
      {
        eyeLat: 7.0938,
        eyeLng: 125.6672,
        eyeAglMeters: 58,
        targetLat: 7.0885,
        targetLng: 125.6565,
        targetAglMeters: 14,
      },
      // 18: Gliding southwest across Pakiputan Strait ferries with Downtown Davao ahead
      {
        eyeLat: 7.0872,
        eyeLng: 125.6558,
        eyeAglMeters: 62,
        targetLat: 7.0805,
        targetLng: 125.6395,
        targetAglMeters: 16,
      },
      // 19: Final harbor alignment seamlessly rejoining the exact Sta. Ana Wharf starting point!
      {
        eyeLat: 7.0826,
        eyeLng: 125.6432,
        eyeAglMeters: 64,
        targetLat: 7.0768,
        targetLng: 125.6295,
        targetAglMeters: 16,
      },
    ],
  },

  'samal-bridge-resorts': {
    id: 'samal-bridge-resorts',
    name: 'Samal Bridge & Island Resorts',
    shortLabel: 'Samal Bridge & Resorts',
    subtitle:
      'SM Lanang & Azuela Cove · SIDC Cable-Stayed Bridge · Paradise Island · Babak Coral Reefs Loop',
    durationSec: 48,
    chapters: [
      {
        progressStart: 0.0,
        title: 'SM Lanang & Azuela Cove Waterfront',
        subtitle: 'Northern Davao seaside promenade, marina lawns & Waterfront Insular',
        lat: 7.1022,
        lng: 125.6448,
      },
      {
        progressStart: 0.22,
        title: 'Samal–Davao Connector Bridge (SIDC)',
        subtitle: 'Low-level sweep across the 75m extradosed pylons & Pakiputan Strait ferries',
        lat: 7.1014,
        lng: 125.6569,
      },
      {
        progressStart: 0.46,
        title: 'Limao Landing & Paradise Island',
        subtitle: 'White-sand coral reefs, resort boardwalks & beach umbrellas on Samal',
        lat: 7.1058,
        lng: 125.6648,
      },
      {
        progressStart: 0.68,
        title: 'Caliclic Reefs, Port of Babak & Strait Return',
        subtitle: 'Turquoise fringing reefs, Babak ferry harbor & scenic Pakiputan return',
        lat: 7.1315,
        lng: 125.6815,
      },
    ],
    keyframes: [
      {
        eyeLat: 7.0958,
        eyeLng: 125.6442,
        eyeAglMeters: 74,
        targetLat: 7.1008,
        targetLng: 125.6388,
        targetAglMeters: 22,
      },
      {
        eyeLat: 7.0988,
        eyeLng: 125.6485,
        eyeAglMeters: 66,
        targetLat: 7.1032,
        targetLng: 125.6468,
        targetAglMeters: 24,
      },
      {
        eyeLat: 7.0972,
        eyeLng: 125.6528,
        eyeAglMeters: 68,
        targetLat: 7.1018,
        targetLng: 125.6552,
        targetAglMeters: 48,
      },
      {
        eyeLat: 7.0965,
        eyeLng: 125.6595,
        eyeAglMeters: 72,
        targetLat: 7.1008,
        targetLng: 125.6602,
        targetAglMeters: 48,
      },
      {
        eyeLat: 7.0968,
        eyeLng: 125.6642,
        eyeAglMeters: 58,
        targetLat: 7.1002,
        targetLng: 125.6672,
        targetAglMeters: 18,
      },
      {
        eyeLat: 7.1045,
        eyeLng: 125.6608,
        eyeAglMeters: 46,
        targetLat: 7.1062,
        targetLng: 125.6652,
        targetAglMeters: 12,
      },
      {
        eyeLat: 7.1155,
        eyeLng: 125.6648,
        eyeAglMeters: 52,
        targetLat: 7.1185,
        targetLng: 125.6712,
        targetAglMeters: 14,
      },
      {
        eyeLat: 7.1292,
        eyeLng: 125.6782,
        eyeAglMeters: 58,
        targetLat: 7.1345,
        targetLng: 125.6842,
        targetAglMeters: 14,
      },
      // Smooth southbound return sweep over Pakiputan Strait back to Lanang Gulf
      {
        eyeLat: 7.1205,
        eyeLng: 125.6685,
        eyeAglMeters: 66,
        targetLat: 7.1125,
        targetLng: 125.6605,
        targetAglMeters: 16,
      },
      {
        eyeLat: 7.1095,
        eyeLng: 125.6572,
        eyeAglMeters: 70,
        targetLat: 7.1022,
        targetLng: 125.6498,
        targetAglMeters: 22,
      },
      {
        eyeLat: 7.1008,
        eyeLng: 125.6492,
        eyeAglMeters: 72,
        targetLat: 7.0998,
        targetLng: 125.6422,
        targetAglMeters: 20,
      },
    ],
  },

  'tagum-palm-landmarks': {
    id: 'tagum-palm-landmarks',
    name: "Tagum's Palm Boulevard & Landmarks",
    shortLabel: 'Tagum Palm & Landmarks',
    subtitle:
      'Royal Palm National Highway & Flyover · New City Hall · Christ the King Cathedral · Banana Beach Loop',
    durationSec: 52,
    chapters: [
      {
        progressStart: 0.0,
        title: 'Royal Palm Boulevard & Highway Flyover',
        subtitle: 'Daang Maharlika Royal Palm rows & elevated 4-lane Magugpo viaduct',
        lat: 7.4486,
        lng: 125.8107,
      },
      {
        progressStart: 0.22,
        title: 'New Tagum City Hall & Civic Atrium',
        subtitle: 'Monumental brise-soleil wings, ceremonial plaza steps & palm gardens',
        lat: 7.4485,
        lng: 125.8038,
      },
      {
        progressStart: 0.44,
        title: 'Christ the King Cathedral & Giant Rosary',
        subtitle: 'Mindanao’s largest cathedral belfry & ironwood Giant Rosary park',
        lat: 7.4418,
        lng: 125.8082,
      },
      {
        progressStart: 0.65,
        title: 'Hijo Bay, Banana Beach & Plantation Return',
        subtitle: 'Plantation eco-resort pier on Hijo Bay & northbound return to Magugpo',
        lat: 7.3672,
        lng: 125.8148,
      },
    ],
    keyframes: [
      {
        eyeLat: 7.4422,
        eyeLng: 125.8062,
        eyeAglMeters: 54,
        targetLat: 7.4472,
        targetLng: 125.8098,
        targetAglMeters: 18,
      },
      {
        eyeLat: 7.4468,
        eyeLng: 125.8138,
        eyeAglMeters: 62,
        targetLat: 7.4488,
        targetLng: 125.8105,
        targetAglMeters: 20,
      },
      {
        eyeLat: 7.4518,
        eyeLng: 125.8072,
        eyeAglMeters: 64,
        targetLat: 7.4485,
        targetLng: 125.8038,
        targetAglMeters: 22,
      },
      {
        eyeLat: 7.4465,
        eyeLng: 125.8005,
        eyeAglMeters: 58,
        targetLat: 7.4488,
        targetLng: 125.8038,
        targetAglMeters: 20,
      },
      {
        eyeLat: 7.4448,
        eyeLng: 125.8045,
        eyeAglMeters: 56,
        targetLat: 7.4418,
        targetLng: 125.8082,
        targetAglMeters: 20,
      },
      {
        eyeLat: 7.4388,
        eyeLng: 125.8112,
        eyeAglMeters: 54,
        targetLat: 7.4418,
        targetLng: 125.8082,
        targetAglMeters: 18,
      },
      {
        eyeLat: 7.4125,
        eyeLng: 125.8115,
        eyeAglMeters: 74,
        targetLat: 7.3925,
        targetLng: 125.8132,
        targetAglMeters: 16,
      },
      {
        eyeLat: 7.3865,
        eyeLng: 125.8142,
        eyeAglMeters: 64,
        targetLat: 7.3712,
        targetLng: 125.8148,
        targetAglMeters: 14,
      },
      {
        eyeLat: 7.3635,
        eyeLng: 125.8185,
        eyeAglMeters: 46,
        targetLat: 7.3672,
        targetLng: 125.8148,
        targetAglMeters: 10,
      },
      // Smooth northbound plantation & Apokon return back to Royal Palm Boulevard
      {
        eyeLat: 7.3845,
        eyeLng: 125.8155,
        eyeAglMeters: 68,
        targetLat: 7.4045,
        targetLng: 125.8115,
        targetAglMeters: 16,
      },
      {
        eyeLat: 7.4095,
        eyeLng: 125.8098,
        eyeAglMeters: 68,
        targetLat: 7.4265,
        targetLng: 125.8075,
        targetAglMeters: 18,
      },
      {
        eyeLat: 7.4285,
        eyeLng: 125.8068,
        eyeAglMeters: 58,
        targetLat: 7.4422,
        targetLng: 125.8082,
        targetAglMeters: 18,
      },
    ],
  },
};

export const CINEMATIC_DRONE_TOURS: ReadonlyArray<DroneTourSpec> =
  DRONE_TOUR_ORDER.map((id) => {
    const t = INTERNAL_DRONE_TOURS[id];
    return {
      id: t.id,
      name: t.name,
      shortLabel: t.shortLabel,
      subtitle: t.subtitle,
      durationSec: t.durationSec,
      chapters: t.chapters,
    };
  });

export function getDroneTourSpec(tourId: DroneTourId): DroneTourSpec {
  return (
    CINEMATIC_DRONE_TOURS.find((t) => t.id === tourId) ??
    CINEMATIC_DRONE_TOURS[0]
  );
}

export interface SampledDroneTourPose {
  eyeWorld: THREE.Vector3;
  targetWorld: THREE.Vector3;
  fov: number;
  rollDeg: number;
  cameraState: CameraState;
  chapter: DroneTourChapter;
  chapterIndex: number;
}

function catmullRomScalar(
  p0: number,
  p1: number,
  p2: number,
  p3: number,
  t: number
): number {
  const t2 = t * t;
  const t3 = t2 * t;
  return (
    0.5 *
    (2 * p1 +
      (-p0 + p2) * t +
      (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
      (-p0 + 3 * p1 - 3 * p2 + p3) * t3)
  );
}

function sampleStructureFloorWorldY(
  x: number,
  z: number,
  exaggeration: number
): number {
  const terrainY = Math.max(0, sampleRenderedTerrainWorldY(x, z, exaggeration));
  // Bucana Bridge deck clearance
  const bucana = sampleBucanaBridgeProfile(x, z, exaggeration);
  let floorY = Math.max(terrainY, bucana.bridgeBlend > 0.05 ? bucana.deckY : 0);

  // SIDC Samal–Davao Bridge corridor clearance (x: 350..605, z: -345..-285)
  if (x >= 345 && x <= 610 && z >= -350 && z <= -280) {
    const spineZ = -337.6 + ((x - 362.0) / (597.4 - 362.0)) * (-288.6 - -337.6);
    const distToSpine = Math.abs(z - spineZ);
    if (distToSpine < 3.6) {
      floorY = Math.max(floorY, 6.2);
    }
  }

  return floorY;
}

/**
 * Evaluates a periodic C1-continuous closed-loop Catmull-Rom low-altitude drone trajectory
 * at progress `u` in `[0, 1]`, so `u = 1` seamlessly matches `u = 0` in position and velocity
 * for uninterrupted continuous looping until turned off.
 */
export function sampleDroneTourPose(
  tourId: DroneTourId,
  progress01: number,
  exaggeration = 1.65,
  outEye?: THREE.Vector3,
  outTarget?: THREE.Vector3
): SampledDroneTourPose {
  const def = INTERNAL_DRONE_TOURS[tourId] ?? INTERNAL_DRONE_TOURS['downtown-coastal'];
  const kfs = def.keyframes;
  const n = kfs.length;
  const clampedProgress = Math.max(0, Math.min(1, progress01));
  const wrappedU = clampedProgress >= 1 ? 0 : clampedProgress;

  // Periodic closed-loop spline across all `n` keyframes (seg n-1 wraps smoothly back into seg 0)
  const scaled = wrappedU * n;
  const seg = Math.floor(scaled) % n;
  const localT = scaled - Math.floor(scaled);

  const getKfWorld = (idx: number) => {
    const modIdx = ((idx % n) + n) % n;
    const kf = kfs[modIdx];
    const eyeXZ = latLngToWorldXZ(kf.eyeLat, kf.eyeLng);
    const tgtXZ = latLngToWorldXZ(kf.targetLat, kf.targetLng);
    const eyeGround = Math.max(
      0,
      sampleRenderedTerrainWorldY(eyeXZ.x, eyeXZ.z, exaggeration)
    );
    const tgtGround = Math.max(
      0,
      sampleRenderedTerrainWorldY(tgtXZ.x, tgtXZ.z, exaggeration)
    );
    return {
      ex: eyeXZ.x,
      ey: eyeGround + metersToWorldY(kf.eyeAglMeters),
      ez: eyeXZ.z,
      tx: tgtXZ.x,
      ty: tgtGround + metersToWorldY(kf.targetAglMeters),
      tz: tgtXZ.z,
    };
  };

  const p0 = getKfWorld(seg - 1);
  const p1 = getKfWorld(seg);
  const p2 = getKfWorld(seg + 1);
  const p3 = getKfWorld(seg + 2);

  const eye = outEye ?? new THREE.Vector3();
  const target = outTarget ?? new THREE.Vector3();

  eye.set(
    catmullRomScalar(p0.ex, p1.ex, p2.ex, p3.ex, localT),
    catmullRomScalar(p0.ey, p1.ey, p2.ey, p3.ey, localT),
    catmullRomScalar(p0.ez, p1.ez, p2.ez, p3.ez, localT)
  );
  target.set(
    catmullRomScalar(p0.tx, p1.tx, p2.tx, p3.tx, localT),
    catmullRomScalar(p0.ty, p1.ty, p2.ty, p3.ty, localT),
    catmullRomScalar(p0.tz, p1.tz, p2.tz, p3.tz, localT)
  );

  // Enforce strict low-altitude safety floor above rendered terrain, water & bridge decks
  const minEyeFloor = sampleStructureFloorWorldY(eye.x, eye.z, exaggeration) + 2.2; // >= 22m AGL
  if (eye.y < minEyeFloor) {
    eye.y = minEyeFloor;
  }
  const minTargetFloor = Math.max(
    0.35,
    sampleRenderedTerrainWorldY(target.x, target.z, exaggeration) + 0.5
  );
  if (target.y < minTargetFloor) {
    target.y = minTargetFloor;
  }

  // Subtle periodic banking roll & lens FOV breathing (periodic at 2*PI so u=0 and u=1 match identically!)
  const dx = target.x - eye.x;
  const dy = eye.y - target.y;
  const dz = target.z - eye.z;
  const horiz = Math.max(0.5, Math.hypot(dx, dz));
  const distUnits = Math.hypot(horiz, dy);
  const tilt = (Math.atan2(horiz, Math.max(0.05, dy)) * 180) / Math.PI;
  const heading = normalizeHeading((Math.atan2(dx, -dz) * 180) / Math.PI);

  const rollDeg = Math.sin(wrappedU * Math.PI * 4) * 2.4;
  const fov = 44.5 + Math.sin(wrappedU * Math.PI * 2) * 2.0;

  const targetLL = worldXZToLatLng(target.x, target.z);
  const cameraState = clampCameraState({
    center: {
      lat: targetLL.lat,
      lng: targetLL.lng,
      altitude: Math.max(0, worldYToMeters(target.y)),
    },
    eyeAltitudeMeters: Math.max(2, Math.round(worldYToMeters(eye.y) * 10) / 10),
    range: distUnits * WORLD_METERS_PER_UNIT,
    heading,
    tilt,
    roll: rollDeg,
    fov,
  });

  const chapterCompareU = clampedProgress >= 1 ? 0 : clampedProgress;
  let chapterIndex = 0;
  for (let i = 0; i < def.chapters.length; i++) {
    if (chapterCompareU >= def.chapters[i].progressStart) {
      chapterIndex = i;
    }
  }

  return {
    eyeWorld: eye,
    targetWorld: target,
    fov,
    rollDeg,
    cameraState,
    chapter: def.chapters[chapterIndex],
    chapterIndex,
  };
}
