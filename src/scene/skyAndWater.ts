import * as THREE from 'three';
import type { CelestialLightingConfig } from './davaoGeo';
import { sampleMarineBathymetryMeters } from './davaoGeo';
import { createCoastalSurfSystem } from './coastalSurfRibbons';
import {
  computeCloudShadowStrength,
  computeCrepuscularBeamProfile,
  GLSL_SUN_PROJECTED_CLOUD_SHADOW_PARS,
} from './atmosphericRealism';

export interface SkyAndWaterSystem {
  skyMesh: THREE.Mesh;
  waterMesh: THREE.Mesh;
  surfMesh: THREE.Mesh;
  setReefsVisible: (visible: boolean) => void;
  setRainRipple: (strength: number) => void;
  updateLighting: (cfg: CelestialLightingConfig) => void;
  updateFrame: (elapsedSeconds: number, cameraPos: THREE.Vector3) => void;
  dispose: () => void;
}

const COASTAL_MAP_MIN_X = -1850;
const COASTAL_MAP_MAX_X = 3450;
const COASTAL_MAP_MIN_Z = -4650;
const COASTAL_MAP_MAX_Z = 2100;

function createCoastalBathymetryTexture(): THREE.DataTexture {
  const width = 896;
  const height = 1120;
  const data = new Uint8Array(width * height * 4);
  let ptr = 0;
  for (let row = 0; row < height; row++) {
    const fz = row / (height - 1);
    const wz = COASTAL_MAP_MIN_Z + (COASTAL_MAP_MAX_Z - COASTAL_MAP_MIN_Z) * fz;
    for (let col = 0; col < width; col++) {
      const fx = col / (width - 1);
      const wx = COASTAL_MAP_MIN_X + (COASTAL_MAP_MAX_X - COASTAL_MAP_MIN_X) * fx;
      const b = sampleMarineBathymetryMeters(wx, wz);
      // R: normalized shallow depth (0 = 0m shore, 255 = >= 28m deep strait)
      const normDepth = Math.max(0, Math.min(1, b.depthMeters / 28.0));
      data[ptr++] = Math.round(normDepth * 255);
      // G: fringing coral reef shelf mask (0..255)
      data[ptr++] = Math.round(Math.max(0, Math.min(1, b.reefFlat)) * 255);
      // B: submerged carbonate sandbar / shoal intensity (0..255)
      data[ptr++] = Math.round(Math.max(0, Math.min(1, b.sandbar)) * 255);
      // A: 255 = Talikud/Malipano marine sanctuary, 224 = Samal coralline island, 64 = Mainland coast
      const isSanctuary =
        b.isCoralIsland &&
        ((wz > 1185 && wx < 1310) || (wz > 650 && wz < 810 && wx > 1090 && wx < 1245));
      data[ptr++] = b.isCoralIsland ? (isSanctuary ? 255 : 224) : 64;
    }
  }
  const tex = new THREE.DataTexture(data, width, height, THREE.RGBAFormat);
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

const SKY_VERTEX_SHADER = /* glsl */ `
  varying vec3 vWorldDir;
  void main() {
    vWorldDir = normalize(position);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const SKY_FRAGMENT_SHADER = /* glsl */ `
  uniform vec3 uSunDir;
  uniform vec3 uMoonDir;
  uniform vec3 uZenithColor;
  uniform vec3 uMidColor;
  uniform vec3 uHorizonColor;
  uniform vec3 uSunsetGlowColor;
  uniform vec3 uAntiSolarColor;
  uniform vec3 uCloudLightColor;
  uniform vec3 uCloudWarmColor;
  uniform vec3 uCloudShadowColor;
  uniform float uCloudCoverage;
  uniform float uSunDiscIntensity;
  uniform float uStarIntensity;
  uniform float uCrepuscularStrength;
  uniform vec3 uCrepuscularColor;
  uniform float uTime;

  varying vec3 vWorldDir;

  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  float hash31(vec3 p) {
    p = fract(p * vec3(443.897, 441.423, 437.195));
    p += dot(p, p.yzx + 19.19);
    return fract((p.x + p.y) * p.z);
  }

  float valueNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    float a = hash21(i);
    float b = hash21(i + vec2(1.0, 0.0));
    float c = hash21(i + vec2(0.0, 1.0));
    float d = hash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
  }

  float fbmClouds(vec2 p) {
    float v = 0.0;
    float a = 0.52;
    mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
    for (int i = 0; i < 5; i++) {
      v += a * valueNoise(p);
      p = rot * p * 2.06 + vec2(13.7, 9.2);
      a *= 0.5;
    }
    return v;
  }

  void main() {
    vec3 dir = normalize(vWorldDir);
    vec3 sunDir = normalize(uSunDir);
    vec3 moonDir = normalize(uMoonDir);

    float upFactor = clamp(dir.y, 0.0, 1.0);

    // 1. Physically directional sky dome gradient (zenith -> mid -> horizon)
    vec3 sky = mix(uHorizonColor, uMidColor, smoothstep(0.0, 0.24, upFactor));
    sky = mix(sky, uZenithColor, smoothstep(0.18, 0.72, upFactor));

    // Azimuthal alignment with the true 3D Sun direction (West at Sunset, East at Morning)
    float sunDot = dot(dir, sunDir);
    vec2 dirXZ = normalize(dir.xz + vec2(1e-5));
    vec2 sunXZ = normalize(sunDir.xz + vec2(1e-5));
    float sunAzAlign = clamp(dot(dirXZ, sunXZ), -1.0, 1.0);
    float horizonBand = exp(-max(dir.y, 0.0) * 6.2);

    // Warm fiery solar glow STRICTLY on the Sun's hemisphere (West at Sunset!)
    float forwardFactor = pow(clamp(sunAzAlign, 0.0, 1.0), 1.65);
    sky = mix(sky, uSunsetGlowColor, clamp(forwardFactor * horizonBand * 0.86, 0.0, 0.9));

    // Subtle pastel rose-indigo Belt of Venus on the opposite (Eastern) horizon at Sunset
    float antiFactor = pow(clamp(-sunAzAlign, 0.0, 1.0), 1.6);
    sky = mix(sky, uAntiSolarColor, antiFactor * exp(-max(dir.y, 0.0) * 7.0) * 0.45);

    // 2. True 3D Solar Disc & Radiant Orange-Gold Corona (100% locked to uSunDir!)
    if (uSunDiscIntensity > 0.01) {
      float aboveHorizon = smoothstep(-0.02, 0.015, dir.y);
      float wideHalo = pow(max(sunDot, 0.0), 9.0) * 0.44;
      float tightCorona = pow(max(sunDot, 0.0), 56.0) * 0.95;
      // Visually crisp solar orb (~2.4 deg apparent sunset disk for cinematic realism)
      float sunDisc = smoothstep(0.9968, 0.9985, sunDot);
      float sunCore = smoothstep(0.9986, 0.9996, sunDot);

      vec3 haloColor = mix(uSunsetGlowColor, uCloudLightColor, 0.48);
      vec3 discColor = mix(
        vec3(1.0, 0.42, 0.08),
        vec3(1.0, 0.90, 0.56),
        clamp(sunDir.y * 2.4 + sunCore * 0.72, 0.0, 1.0)
      );

      sky += haloColor * (wideHalo + tightCorona) * uSunDiscIntensity * aboveHorizon;
      sky = mix(sky, discColor * (1.7 + uSunDiscIntensity * 0.45), sunDisc * aboveHorizon);
    }

    // 3. Multi-Layered Parallax Tropical Clouds + Radial Golden Crepuscular Sunbeams
    // In heavy storm mode (uCloudCoverage > 0.85), extend dark nimbostratus decks & distant rain virga right to the horizon!
    float stormMode = smoothstep(0.84, 0.93, uCloudCoverage);
    float mistSkyMode = smoothstep(0.50, 0.57, uCloudCoverage) * (1.0 - stormMode);
    float minCloudDirY = mix(0.02, 0.001, stormMode);
    if (dir.y > minCloudDirY) {
      vec2 windLow = vec2(uTime * 0.0042, -uTime * 0.0016);
      vec2 windHigh = vec2(uTime * 0.0064, -uTime * 0.0025);
      float warmSide = clamp(sunAzAlign * 0.5 + 0.5, 0.0, 1.0);
      float silverLining = pow(max(sunDot, 0.0), 4.5);

      // 3A. Upper Altocumulus Deck (active in Highland Mist, kept off in Clear Sun)
      if (mistSkyMode > 0.01) {
        float highCanopy = 1.0 / (dir.y + 0.24);
        vec2 highUV = dir.xz * highCanopy * 0.44;
        float highMottle =
          fbmClouds(highUV * 1.65 + windHigh + vec2(9.1, -4.3)) * 0.68 +
          valueNoise(highUV * 4.8 - windHigh * 1.4) * 0.32;
        float highThresh = clamp(1.10 - uCloudCoverage * 0.92, 0.24, 0.78);
        float highDensity =
          smoothstep(highThresh, highThresh + 0.26, highMottle) *
          smoothstep(0.025, 0.16, dir.y) *
          mistSkyMode;
        if (highDensity > 0.004) {
          vec3 highTint = mix(
            mix(uCloudShadowColor, uAntiSolarColor, 0.58),
            mix(uCloudWarmColor, uCloudLightColor, 0.62),
            clamp(warmSide * 0.78 + silverLining * 0.5, 0.0, 1.0)
          );
          sky = mix(sky, highTint, clamp(highDensity * 0.52, 0.0, 0.62));
        }
      }

      // 3B. Trade-Wind Sky Cumulus Deck (original Clear Sun horizon elevation fade restored)
      float cloudHeight = 1.0 / (dir.y + mix(0.14, 0.19, stormMode));
      vec2 cloudUV = dir.xz * cloudHeight * 0.36;

      float n1 = fbmClouds(cloudUV * 1.18 + windLow);
      float n2 = fbmClouds(cloudUV * 2.65 - windLow * 1.25 + vec2(4.2, -3.1));
      float turretDetail = valueNoise(cloudUV * 5.8 + windLow * 1.7);
      float shape = n1 * 0.60 + n2 * 0.28 + turretDetail * 0.12;

      float thresh = 1.0 - uCloudCoverage;
      float density = smoothstep(thresh, thresh + mix(0.22, 0.16, stormMode), shape);
      float horizonFade = mix(
        smoothstep(0.025, 0.14, dir.y),
        smoothstep(0.001, 0.032, dir.y),
        stormMode
      );
      density *= horizonFade;

      if (density > 0.004) {
        vec2 sunStep = sunXZ * 0.095;
        float towardSun =
          fbmClouds((cloudUV + sunStep) * 1.18 + windLow) * 0.64 +
          fbmClouds((cloudUV + sunStep) * 2.65 - windLow * 1.25 + vec2(4.2, -3.1)) * 0.36;
        float lightTrans = clamp(1.0 - (towardSun - shape) * 4.2, 0.0, 1.0);

        vec3 eastCloudTint = mix(uCloudShadowColor, uAntiSolarColor, 0.55);
        vec3 westCloudBody = mix(uCloudShadowColor, uCloudWarmColor, clamp(lightTrans * 0.84 + 0.22, 0.0, 1.0));
        vec3 baseCloud = mix(eastCloudTint, westCloudBody, warmSide);

        vec3 litRim = mix(
          baseCloud,
          uCloudLightColor,
          clamp(pow(lightTrans, 1.65) * (0.30 + warmSide * 0.70) + silverLining * 0.92, 0.0, 1.0)
        );
        litRim += uSunsetGlowColor * silverLining * (1.0 - density * 0.38) * uSunDiscIntensity * 0.58;

        // Heavy rain-cloud underside darkening & dramatic turbulent storm-belly contrast
        if (stormMode > 0.01) {
          float stormTurbulence = fbmClouds(cloudUV * 4.1 + windLow * 2.1 + vec2(-6.4, 2.7));
          vec3 darkStormBelly = uCloudShadowColor * mix(0.62, 0.92, stormTurbulence);
          float bellyWeight = smoothstep(0.42, 0.86, shape) * stormMode * 0.74;
          litRim = mix(litRim, darkStormBelly, bellyWeight);
        }

        float alpha = clamp(density * mix(0.90, 0.97, stormMode), 0.0, 0.97);
        sky = mix(sky, litRim, alpha);
      }

      // 3C. Golden Crepuscular Sunbeams ("God Rays") Fanning Outward from Cloud Gaps & Western Highland Silhouettes!
      if (uCrepuscularStrength > 0.01 && sunDot > 0.08 && dir.y < 0.62) {
        vec3 sunTangentA = normalize(cross(vec3(0.0, 1.0, 0.0), sunDir) + vec3(1e-4, 0.0, 1e-4));
        vec3 sunTangentB = cross(sunDir, sunTangentA);
        vec2 rayDelta = vec2(dot(dir - sunDir, sunTangentA), dot(dir - sunDir, sunTangentB));
        float radialAngle = atan(rayDelta.y, rayDelta.x + 1e-5);
        float angularDist = length(rayDelta);

        // Multi-scale radial spokes interrupted naturally by live drifting cumulus gap occlusion!
        float spokeBands =
          0.54 * valueNoise(vec2(radialAngle * 9.5 + uTime * 0.028, 2.7)) +
          0.32 * valueNoise(vec2(radialAngle * 21.0 - uTime * 0.042, 8.3)) +
          0.14 * valueNoise(vec2(radialAngle * 38.0 + uTime * 0.055, 15.1));
        float spokeMask = smoothstep(0.34, 0.78, spokeBands);

        // Ray-march 4 cloud-gap occlusion samples from current sky direction toward the solar disc
        vec2 sunCloudUV = sunDir.xz / max(0.08, sunDir.y + 0.125) * 0.36;
        float gapTransmission = 0.0;
        for (int s = 1; s <= 4; s++) {
          float frac = float(s) * 0.22;
          vec2 sampleUV = mix(cloudUV, sunCloudUV, frac);
          float cVal = fbmClouds(sampleUV * 1.18 + windLow);
          float occ = smoothstep(thresh - 0.02, thresh + 0.20, cVal);
          gapTransmission += (1.0 - occ * 0.85) * 0.25;
        }

        float sunCone = pow(max(sunDot, 0.0), 2.35) * (1.0 - smoothstep(0.45, 1.15, angularDist));
        float elevEnvelope = smoothstep(0.002, 0.055, dir.y) * (1.0 - smoothstep(0.28, 0.58, dir.y));
        // Foreground clouds partially eclipse background sunbeams while glowing along their silver rims
        float fgTransmit = 1.0 - density * 0.62;
        float godRay =
          spokeMask *
          gapTransmission *
          sunCone *
          elevEnvelope *
          fgTransmit *
          uCrepuscularStrength *
          0.82;
        sky += uCrepuscularColor * godRay;
      }

      // Distant horizon rain-curtain virga streaks beneath storm clouds
      if (stormMode > 0.02 && dir.y < 0.26) {
        float azAngle = atan(dir.z, dir.x);
        float slantCoord = azAngle * 14.0 + dir.y * 5.2 + uTime * 0.035;
        float shaftBand = valueNoise(vec2(slantCoord, uTime * 0.12)) * 0.65 +
                          valueNoise(vec2(slantCoord * 2.7 + 4.1, dir.y * 18.0 + uTime * 1.4)) * 0.35;
        float virgaEnvelope = smoothstep(0.25, 0.02, dir.y) * smoothstep(0.0, 0.015, dir.y);
        float virgaStrength = smoothstep(0.36, 0.82, shaftBand) * virgaEnvelope * stormMode * 0.52;
        vec3 virgaCol = mix(uCloudShadowColor * 0.88, uHorizonColor * 0.94, 0.45);
        sky = mix(sky, virgaCol, virgaStrength);
      }
    }

    // 4. True 3D Celestial Starfield & Moon at Night / Twilight (rotates accurately with camera!)
    if (uStarIntensity > 0.01 && dir.y > 0.03) {
      vec3 starGrid = floor(dir * 270.0);
      vec3 starLocal = fract(dir * 270.0) - 0.5;
      float starSeed = hash31(starGrid);
      if (starSeed > 0.985) {
        float dist = length(starLocal);
        float twinkle = 0.74 + 0.26 * sin(uTime * 2.2 + starSeed * 90.0);
        float star = smoothstep(0.24, 0.02, dist) * twinkle * smoothstep(0.03, 0.22, dir.y);
        vec3 starTint = mix(vec3(0.78, 0.88, 1.0), vec3(1.0, 0.92, 0.78), fract(starSeed * 37.0));
        sky += starTint * star * uStarIntensity * 1.2;
      }

      float moonDot = dot(dir, moonDir);
      float moonDisc = smoothstep(0.9993, 0.99975, moonDot);
      float moonHalo = pow(max(moonDot, 0.0), 64.0) * 0.24;
      sky += vec3(0.76, 0.86, 1.0) * (moonDisc * 1.15 + moonHalo) * uStarIntensity;
    }

    if (dir.y < 0.0) {
      float subT = clamp(-dir.y * 3.4, 0.0, 1.0);
      float lowSunHorizonGlow = clamp(1.0 - abs(sunDir.y) * 1.6, 0.2, 1.0);
      vec3 seaHorizonBounce =
        uHorizonColor * 0.56 +
        uSunsetGlowColor * (0.26 * lowSunHorizonGlow * max(0.25, forwardFactor));
      vec3 nadirBounce = mix(uZenithColor * 0.26, uHorizonColor * 0.22, 0.5);
      vec3 belowCol = mix(seaHorizonBounce, nadirBounce, subT);
      sky = mix(sky, belowCol, smoothstep(0.0, -0.09, dir.y));
    }

    gl_FragColor = vec4(sky, 1.0);
  }
`;

const WATER_VERTEX_SHADER = /* glsl */ `
  attribute float aBathymetry;
  varying vec3 vWorldPos;
  varying float vDepth;
  varying float vCityShore;

  void main() {
    vec4 worldPosition = modelMatrix * vec4(position, 1.0);
    vWorldPos = worldPosition.xyz;
    vDepth = aBathymetry;
    float davaoDist = length((worldPosition.xz - vec2(125.0, -40.0)) / vec2(280.0, 480.0));
    float samalDist = length((worldPosition.xz - vec2(820.0, -420.0)) / vec2(210.0, 520.0));
    float northGulfDist = length((worldPosition.xz - vec2(1580.0, -3250.0)) / vec2(960.0, 1080.0));
    vCityShore = max(
      max(clamp(1.0 - davaoDist, 0.0, 1.0), clamp(1.0 - samalDist, 0.0, 1.0) * 0.72),
      clamp(1.0 - northGulfDist, 0.0, 1.0) * 0.68
    );
    gl_Position = projectionMatrix * viewMatrix * worldPosition;
  }
`;

const WATER_FRAGMENT_SHADER = /* glsl */ `
  uniform vec3 uSunDir;
  uniform vec3 uSunColor;
  uniform vec3 uDeepColor;
  uniform vec3 uShallowColor;
  uniform vec3 uSkyHorizon;
  uniform vec3 uSkyZenith;
  uniform vec3 uFogColor;
  uniform float uFogDensity;
  uniform float uNightStrength;
  uniform float uTime;
  uniform float uShowReefs;
  uniform float uRainRipple;
  uniform sampler2D uCoastalMap;
  ${GLSL_SUN_PROJECTED_CLOUD_SHADOW_PARS}

  varying vec3 vWorldPos;
  varying float vDepth;
  varying float vCityShore;

  float wHash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
  }

  vec2 wHash22(vec2 p) {
    p = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)));
    return fract(sin(p) * 43758.5453123);
  }

  float wNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(wHash(i), wHash(i + vec2(1.0, 0.0)), u.x),
      mix(wHash(i + vec2(0.0, 1.0)), wHash(i + vec2(1.0, 1.0)), u.x),
      u.y
    );
  }

  float reefFbm(vec2 p) {
    float v = 0.0;
    float a = 0.54;
    mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
    for (int i = 0; i < 4; i++) {
      v += a * wNoise(p);
      p = rot * p * 2.12 + vec2(7.3, -4.9);
      a *= 0.48;
    }
    return v;
  }

  // Cellular Voronoi ridge network for crisp underwater solar caustics & coral reef bommie relief
  float causticVoronoiWeb(vec2 p, float phase) {
    vec2 n = floor(p);
    vec2 f = fract(p);
    float d1 = 8.0;
    float d2 = 8.0;
    for (int j = -1; j <= 1; j++) {
      for (int i = -1; i <= 1; i++) {
        vec2 g = vec2(float(i), float(j));
        vec2 o = wHash22(n + g);
        o = 0.5 + 0.42 * sin(phase + 6.28318 * o);
        vec2 r = g + o - f;
        float d = dot(r, r);
        if (d < d1) {
          d2 = d1;
          d1 = d;
        } else if (d < d2) {
          d2 = d;
        }
      }
    }
    float edgeDist = sqrt(d2) - sqrt(d1);
    return smoothstep(0.24, 0.015, edgeDist);
  }

  // Dual-layer refracted underwater solar caustics dancing across shallow carbonate sandbars & coral shelves
  float computeUnderwaterCaustics(vec2 worldXZ, vec3 waveN, vec3 sunDir, float depthM, float t, float detailFade) {
    if (detailFade <= 0.005) return 0.0;
    // Refract incident sunlight through live wave normal + organic swell lensing onto the shallow seabed
    vec2 swellWarp = vec2(
      wNoise(worldXZ * 0.095 + vec2(t * 0.09, -t * 0.07)) - 0.5,
      wNoise(worldXZ * 0.095 + vec2(-t * 0.08, t * 0.10) + 5.7) - 0.5
    ) * 1.65;
    vec2 refractedXZ =
      worldXZ +
      swellWarp +
      waveN.xz * (0.65 + min(depthM, 4.5) * 0.85) -
      sunDir.xz * min(depthM, 5.0) * 0.26;

    mat2 rotCaustic = mat2(0.82, -0.57, 0.57, 0.82);
    float webA = causticVoronoiWeb(refractedXZ * 0.56 + vec2(t * 0.18, -t * 0.12), t * 1.22);
    float webB = causticVoronoiWeb(rotCaustic * refractedXZ * 0.92 - vec2(t * 0.14, t * 0.19), -t * 1.48 + 2.1);
    // Constructive caustic focus cusps + soft refracted intersections
    float crispWeb = clamp(webA * 0.52 + webB * 0.46 + webA * webB * 1.05, 0.0, 1.35);
    return crispWeb * detailFade;
  }

  // Smooth multi-scale ocean swell + capillary normal with screen-space Nyquist anti-aliasing
  vec3 computeOrganicWaterNormal(vec2 p, float t, float medFade, float microFade) {
    vec2 p0 = p * 0.034 + vec2(t * 0.065, t * 0.038);
    vec2 p1 = p * 0.088 + vec2(t * 0.125, t * 0.075);
    vec2 p2 = p * 0.22 - vec2(t * 0.105, -t * 0.135);
    float eps = 0.26;
    float hC =
      wNoise(p0) * 0.44 * (0.45 + 0.55 * medFade) +
      wNoise(p1) * 0.42 * medFade +
      wNoise(p2) * 0.28 * microFade;
    float hX =
      wNoise(p0 + vec2(eps, 0.0)) * 0.44 * (0.45 + 0.55 * medFade) +
      wNoise(p1 + vec2(eps, 0.0)) * 0.42 * medFade +
      wNoise(p2 + vec2(eps, 0.0)) * 0.28 * microFade;
    float hZ =
      wNoise(p0 + vec2(0.0, eps)) * 0.44 * (0.45 + 0.55 * medFade) +
      wNoise(p1 + vec2(0.0, eps)) * 0.42 * medFade +
      wNoise(p2 + vec2(0.0, eps)) * 0.28 * microFade;
    float strength = 0.23;
    return normalize(vec3((hC - hX) * strength, 1.0, (hC - hZ) * strength));
  }

  void main() {
    vec3 viewVec = cameraPosition - vWorldPos;
    float dist = length(viewVec);
    vec3 V = viewVec / max(dist, 0.001);
    vec3 sunDir = normalize(uSunDir);

    // Screen-space derivative footprint (in world units per pixel) prevents sub-pixel temporal aliasing
    float pixelWorldUnits = max(fwidth(vWorldPos.x) + fwidth(vWorldPos.z), dist * 0.0018);
    float microFade = 1.0 - smoothstep(1.2, 7.5, pixelWorldUnits);
    float causticFade = 1.0 - smoothstep(0.65, 3.6, pixelWorldUnits);
    float medFade = 1.0 - smoothstep(3.2, 22.0, pixelWorldUnits);
    float reefNoiseFade = 1.0 - smoothstep(2.6, 16.5, pixelWorldUnits);

    vec3 N = computeOrganicWaterNormal(vWorldPos.xz, uTime * (1.0 + uRainRipple * 0.45), medFade, microFade);
    if (uRainRipple > 0.01 && microFade > 0.02) {
      float rainDropA = wNoise(vWorldPos.xz * 2.4 + vec2(uTime * 3.8, -uTime * 3.2)) - 0.5;
      float rainDropB = wNoise(vWorldPos.xz * 3.6 - vec2(uTime * 4.1, uTime * 3.5)) - 0.5;
      N = normalize(N + vec3(rainDropA, 0.0, rainDropB) * (0.22 * uRainRipple * microFade));
    }

    // Sample high-resolution 896x1120 mipmapped coastal bathymetry, fringing reef & submerged sandbar map
    vec2 cUv = vec2(
      (vWorldPos.x - (${COASTAL_MAP_MIN_X.toFixed(1)})) / ${(COASTAL_MAP_MAX_X - COASTAL_MAP_MIN_X).toFixed(1)},
      (vWorldPos.z - (${COASTAL_MAP_MIN_Z.toFixed(1)})) / ${(COASTAL_MAP_MAX_Z - COASTAL_MAP_MIN_Z).toFixed(1)}
    );
    float uvEdgeFade =
      smoothstep(0.002, 0.032, cUv.x) *
      smoothstep(0.998, 0.968, cUv.x) *
      smoothstep(0.002, 0.032, cUv.y) *
      smoothstep(0.998, 0.968, cUv.y);
    vec4 rawCoastalTex = texture2D(uCoastalMap, clamp(cUv, 0.001, 0.999));
    vec4 coastalTex = mix(vec4(1.0, 0.0, 0.0, 0.25), rawCoastalTex, uvEdgeFade);

    float mapDepthM = mix(max(vDepth, 26.0), rawCoastalTex.r * 28.0, uvEdgeFade);
    float coralIsland = smoothstep(0.40, 0.78, coastalTex.a);
    float sanctuaryBoost = smoothstep(0.89, 0.98, coastalTex.a); // Talikud & Malipano coral gardens

    // Organic coral heads, bommie clusters & sandbar ripples attenuated above Nyquist limit when zoomed out
    float patchMacro = mix(0.5, reefFbm(vWorldPos.xz * 0.062), medFade);
    float patchMicro = mix(0.5, reefFbm(vWorldPos.xz * 0.24 + vec2(3.4, -8.1)), microFade);
    float bommieDetail = mix(0.5, wNoise(vWorldPos.xz * 0.62 - vec2(5.1, 2.7)), microFade);
    float reefMask = clamp(
      coastalTex.g + (patchMacro - 0.5) * 0.26 * reefNoiseFade * smoothstep(0.02, 0.11, coastalTex.g),
      0.0,
      1.0
    ) * uShowReefs;
    float sandbarMask = clamp(
      coastalTex.b * mix(0.88, 0.68 + 0.62 * smoothstep(0.28, 0.74, patchMacro * 0.58 + patchMicro * 0.42), reefNoiseFade),
      0.0,
      1.0
    ) * uShowReefs;

    // 1. Multi-zone Beer-Lambert optical water depth color transition:
    //    pale-aqua carbonate shallows -> luminous turquoise reef flat -> emerald outer shelf -> cobalt/sapphire strait
    float daylight = clamp(1.0 - uNightStrength * 0.92, 0.08, 1.0);
    float outerShelfGlow = exp(-mapDepthM * 0.15) * uShowReefs;
    float midTurquoiseBand = exp(-mapDepthM * 0.36) * uShowReefs;
    float innerShallowsGlow = exp(-mapDepthM * 0.78) * uShowReefs;

    vec3 midShelfCol = mix(uDeepColor, uShallowColor * 0.80, clamp(outerShelfGlow, 0.0, 1.0));
    vec3 turquoiseShelfTint = mix(
      vec3(0.065, 0.44, 0.54),
      mix(vec3(0.085, 0.68, 0.74), vec3(0.14, 0.78, 0.80), sanctuaryBoost),
      coralIsland
    ) * daylight;
    midShelfCol = mix(
      midShelfCol,
      mix(turquoiseShelfTint, uShallowColor * 1.08, 0.42),
      clamp(midTurquoiseBand * (0.56 + 0.42 * coralIsland), 0.0, 0.94)
    );

    // 2. Fringing coral reef flat: luminous aquamarine lagoon + warm Acropora/Porites coral bommies + carbonate sandbars
    vec3 mainlandShelfTeal = mix(vec3(0.032, 0.195, 0.325), vec3(0.095, 0.44, 0.52), clamp(coastalTex.g * 1.45, 0.0, 1.0)) * daylight;
    vec3 islandCoralTurquoise = mix(
      vec3(0.095, 0.62, 0.68),
      mix(uShallowColor * 1.12, vec3(0.18, 0.84, 0.82), 0.52 + 0.28 * sanctuaryBoost),
      0.68
    ) * daylight;
    vec3 coralLagoonTeal = mix(mainlandShelfTeal, islandCoralTurquoise, coralIsland);
    vec3 seagrassCoralDark = mix(vec3(0.018, 0.10, 0.18), vec3(0.038, 0.24, 0.27), coralIsland) * daylight;
    vec3 coralBommieAmber = vec3(0.22, 0.46, 0.38) * daylight;
    vec3 submergedSandbarCol = mix(
      vec3(0.16, 0.48, 0.54),  // Mainland & Banana Beach sunlit turquoise sandy shoal
      mix(vec3(0.58, 0.93, 0.88), vec3(0.68, 0.97, 0.92), sanctuaryBoost), // Samal & Talikud luminous carbonate sandbar!
      coralIsland
    ) * daylight;

    float seagrassMottle = smoothstep(0.38, 0.72, patchMicro * 0.60 + (1.0 - patchMacro) * 0.40) * reefNoiseFade;
    float bommieSpots = smoothstep(0.60, 0.84, bommieDetail * 0.62 + patchMicro * 0.38) * coralIsland * reefNoiseFade;
    vec3 reefBedCol = mix(coralLagoonTeal, seagrassCoralDark, seagrassMottle * (0.42 + 0.36 * coralIsland));
    reefBedCol = mix(reefBedCol, coralBommieAmber, bommieSpots * (1.0 - sandbarMask * 0.75) * 0.46);
    reefBedCol = mix(reefBedCol, submergedSandbarCol, clamp(sandbarMask * (0.62 + 0.38 * coralIsland), 0.0, 0.96));
    reefBedCol = mix(
      reefBedCol,
      submergedSandbarCol * 1.04,
      clamp(innerShallowsGlow * coralIsland * 0.42, 0.0, 0.55)
    );

    // Crisp outer reef wall drop-off from luminous turquoise reef shelf into deep cobalt Pakiputan & Talikud Straits
    float edgeWidth = mix(0.11, 0.30, 1.0 - reefNoiseFade);
    float crispReefEdge = smoothstep(0.09, 0.09 + edgeWidth, reefMask);
    vec3 waterBase = mix(midShelfCol, reefBedCol, crispReefEdge);

    // Synchronized sun-projected multi-layer cumulus cloud shadow modulation across Davao Gulf & Pakiputan Strait!
    float waterCloudShadow = sampleMovingCloudShadow3D(vec3(vWorldPos.x, 0.0, vWorldPos.z));

    // 2B. Animated Underwater Solar Caustics across sunlit Samal & Talikud coral reef shelves & sandbars (0.12m .. 7.2m depth)
    float sunCausticFactor =
      smoothstep(0.02, 0.28, sunDir.y) *
      (1.0 - uNightStrength) *
      (1.0 - uRainRipple * 0.72) *
      uShowReefs;
    float dappledSandyPockets =
      0.38 + 0.62 * smoothstep(0.24, 0.76, patchMacro * 0.52 + patchMicro * 0.48 + sandbarMask * 0.42);
    float islandClarity = mix(0.12, 1.0, coralIsland);
    float shallowCausticEnv =
      smoothstep(7.2, 0.45, mapDepthM) *
      smoothstep(0.02, 0.15, mapDepthM) *
      (0.32 + 0.68 * max(crispReefEdge, innerShallowsGlow)) *
      dappledSandyPockets *
      islandClarity;
    if (sunCausticFactor > 0.01 && shallowCausticEnv > 0.01) {
      float causticWeb = computeUnderwaterCaustics(
        vWorldPos.xz,
        N,
        sunDir,
        mapDepthM,
        uTime,
        causticFade
      );
      // Mid-altitude unresolved caustic glow keeps shallow Samal/Talikud lagoons luminous when zoomed out
      float broadSolarBedGlow = (1.0 - causticFade) * 0.22 * medFade;
      float substrateReflectivity = 0.48 + 0.52 * sandbarMask + 0.26 * coralIsland + 0.18 * sanctuaryBoost;
      vec3 causticLightTint = mix(vec3(0.48, 0.98, 0.96), uSunColor * 1.08, 0.45);
      waterBase +=
        causticLightTint *
        (causticWeb * 0.44 + broadSolarBedGlow) *
        shallowCausticEnv *
        substrateReflectivity *
        sunCausticFactor *
        waterCloudShadow;
    }

    // 3. Rhythmic shoreward-rolling surf & lacy shoreline foam + outer coral reef crest whitewater
    float surfNoiseA = mix(0.5, wNoise(vWorldPos.xz * 0.20 + vec2(uTime * 0.22, -uTime * 0.11)), microFade);
    float surfNoiseB = mix(0.5, wNoise(vWorldPos.xz * 0.48 - vec2(uTime * 0.16, uTime * 0.24)), microFade);
    // Asymmetric shoreward-propagating wave phase (increasing mapDepthM + uTime moves crests toward mapDepthM = 0!)
    float rawPhase1 = mapDepthM * 6.8 + uTime * 2.25 + (surfNoiseA - 0.5) * 2.5;
    float rawPhase2 = mapDepthM * 12.6 + uTime * 3.15 - (surfNoiseB - 0.5) * 2.1;
    float wavePhase1 = sin(rawPhase1 + 0.34 * sin(rawPhase1));
    float wavePhase2 = sin(rawPhase2 + 0.28 * sin(rawPhase2));
    float rollingSurf =
      smoothstep(0.36, 0.93, wavePhase1) * 0.78 +
      smoothstep(0.48, 0.96, wavePhase2) * 0.46 * (0.35 + 0.65 * microFade);

    float swashEnvelope = smoothstep(2.65, 0.06, mapDepthM) * smoothstep(0.002, 0.04, mapDepthM);
    float immediateBeachLip = smoothstep(0.58, 0.03, mapDepthM) * smoothstep(0.002, 0.03, mapDepthM);
    float laceWeb = mix(0.74, smoothstep(0.22, 0.76, surfNoiseA * 0.56 + surfNoiseB * 0.44), microFade);
    float shoreFoam =
      (swashEnvelope * (0.26 + 0.80 * rollingSurf) * laceWeb + immediateBeachLip * 0.60) *
      (0.48 + 0.52 * medFade);

    // Animated whitewater surf breaking along the outer coral reef wall crest (Samal & Talikud barrier edges)
    float crestWave = sin(reefMask * 21.0 - uTime * 1.95 + patchMacro * 5.4);
    float outerCrestBreak =
      smoothstep(0.10, 0.23, reefMask) *
      (1.0 - smoothstep(0.24, 0.45, reefMask)) *
      smoothstep(0.18, 0.86, crestWave * 0.58 + (surfNoiseA - 0.5) * 0.85) *
      (0.40 + 0.60 * coralIsland) *
      (0.38 + 0.62 * medFade) *
      0.70;

    float totalFoam = clamp(shoreFoam * 0.85 + outerCrestBreak, 0.0, 0.92);
    vec3 foamTint = mix(vec3(0.95, 0.99, 1.0), uSkyHorizon, 0.22);
    waterBase = mix(
      waterBase,
      foamTint,
      totalFoam * (1.0 - uNightStrength * 0.76)
    );

    waterBase *= waterCloudShadow;

    // 4. Fresnel sky reflection (attenuated over shallow clear coral lagoons & surf foam so reefs & caustics stay crystal-clear!)
    float NdotV = max(dot(N, V), 0.0);
    float fresnel = 0.025 + 0.88 * pow(1.0 - NdotV, 4.2);
    float clearLagoonTrans = (1.0 - crispReefEdge * 0.58) * (1.0 - totalFoam * 0.68);

    vec3 R = reflect(-V, N);
    vec3 reflectedSky = mix(uSkyHorizon, uSkyZenith, smoothstep(0.0, 0.48, max(R.y, 0.0)));
    vec3 col = mix(waterBase, reflectedSky, clamp(fresnel * 0.68 * clearLagoonTrans, 0.03, 0.78));

    // 5. Cinematic 3-tier solar glints (broad horizon path + mid wave sheen + crisp anti-sparkle sun glints)
    if (sunDir.y > -0.02) {
      vec3 H = normalize(sunDir + V);
      float NdotH = max(dot(N, H), 0.0);
      float glintNoise = mix(0.65, smoothstep(0.36, 0.84, surfNoiseB * 0.6 + surfNoiseA * 0.4), microFade);
      float sunsetHdrBoost = 1.0 + 0.95 * smoothstep(0.24, 0.04, sunDir.y) * smoothstep(-0.02, 0.03, sunDir.y);
      float specTight = pow(NdotH, 190.0) * (1.15 + 1.35 * glintNoise) * sunsetHdrBoost * microFade;
      float specMid = pow(NdotH, 48.0) * (0.38 + 0.16 * (sunsetHdrBoost - 1.0)) * (0.35 + 0.65 * medFade);
      float specBroad = pow(NdotH, 14.0) * 0.14 * (1.0 - crispReefEdge * 0.35);
      float sunAbove = smoothstep(-0.02, 0.06, sunDir.y) * mix(0.45, 1.0, waterCloudShadow);
      col += uSunColor * (specTight + specMid + specBroad) * sunAbove * (1.0 - totalFoam * 0.55);
    }

    // 6. Shimmering warm golden Davao, Samal & Tagum waterfront reflections at Night (filtered at distance)
    if (uNightStrength > 0.05) {
      float nRip = mix(0.5, wNoise(vec2(vWorldPos.x * 0.15, vWorldPos.z * 0.11 + uTime * 0.32)), microFade);
      float shimmer = smoothstep(0.42, 0.86, nRip);
      float shoreGlow = vCityShore * smoothstep(26.0, 0.5, mapDepthM);
      vec3 cityRefl = mix(vec3(1.0, 0.66, 0.24), vec3(1.0, 0.88, 0.62), shimmer);
      col += cityRefl * (0.30 + shimmer * 0.50) * shoreGlow * uNightStrength * (0.5 + fresnel * 0.85);
    }

    float fogFactor = 1.0 - exp(-pow(dist * uFogDensity, 2.0));
    col = mix(col, uFogColor, clamp(fogFactor, 0.0, 1.0));

    gl_FragColor = vec4(col, 0.98);
  }
`;

export function createSkyAndWaterSystem(
  initialLighting: CelestialLightingConfig
): SkyAndWaterSystem {
  const skyGeo = new THREE.SphereGeometry(36000, 48, 32);
  const skyMat = new THREE.ShaderMaterial({
    vertexShader: SKY_VERTEX_SHADER,
    fragmentShader: SKY_FRAGMENT_SHADER,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      uSunDir: { value: new THREE.Vector3(...initialLighting.sunDir) },
      uMoonDir: { value: new THREE.Vector3(...initialLighting.moonDir) },
      uZenithColor: { value: new THREE.Color(initialLighting.skyZenith) },
      uMidColor: { value: new THREE.Color(initialLighting.skyMid) },
      uHorizonColor: { value: new THREE.Color(initialLighting.skyHorizon) },
      uSunsetGlowColor: { value: new THREE.Color(initialLighting.skySunsetGlow) },
      uAntiSolarColor: { value: new THREE.Color(initialLighting.skyAntiSolarGlow) },
      uCloudLightColor: { value: new THREE.Color(initialLighting.cloudLightColor) },
      uCloudWarmColor: { value: new THREE.Color(initialLighting.cloudWarmColor) },
      uCloudShadowColor: { value: new THREE.Color(initialLighting.cloudShadowColor) },
      uCloudCoverage: { value: initialLighting.cloudCoverage },
      uSunDiscIntensity: { value: initialLighting.sunDiscIntensity },
      uStarIntensity: { value: initialLighting.starIntensity },
      uCrepuscularStrength: {
        value: computeCrepuscularBeamProfile(initialLighting, 0).skyRayIntensity,
      },
      uCrepuscularColor: {
        value: new THREE.Color(
          computeCrepuscularBeamProfile(initialLighting, 0).coreColorHex
        ),
      },
      uTime: { value: 0 },
    },
  });
  const skyMesh = new THREE.Mesh(skyGeo, skyMat);
  skyMesh.frustumCulled = false;
  skyMesh.renderOrder = -10;
  skyMesh.userData.skipGTAO = true;

  const waterSize = 22000;
  const waterSegs = 112;
  const waterGeo = new THREE.PlaneGeometry(waterSize, waterSize, waterSegs, waterSegs);
  waterGeo.rotateX(-Math.PI / 2);
  waterGeo.translate(350, 0, -1100);

  const posAttr = waterGeo.attributes.position as THREE.BufferAttribute;
  const bathymetry = new Float32Array(posAttr.count);
  for (let i = 0; i < posAttr.count; i++) {
    const wx = posAttr.getX(i);
    const wz = posAttr.getZ(i);
    bathymetry[i] = sampleMarineBathymetryMeters(wx, wz).depthMeters;
  }
  waterGeo.setAttribute('aBathymetry', new THREE.BufferAttribute(bathymetry, 1));

  const coastalMapTex = createCoastalBathymetryTexture();

  const waterMat = new THREE.ShaderMaterial({
    vertexShader: WATER_VERTEX_SHADER,
    fragmentShader: WATER_FRAGMENT_SHADER,
    transparent: true,
    depthWrite: true,
    uniforms: {
      uSunDir: { value: new THREE.Vector3(...initialLighting.sunDir) },
      uSunColor: { value: new THREE.Color(initialLighting.sunColor) },
      uDeepColor: { value: new THREE.Color(initialLighting.waterDeepColor) },
      uShallowColor: { value: new THREE.Color(initialLighting.waterShallowColor) },
      uSkyHorizon: { value: new THREE.Color(initialLighting.skyHorizon) },
      uSkyZenith: { value: new THREE.Color(initialLighting.skyZenith) },
      uFogColor: { value: new THREE.Color(initialLighting.fogColor) },
      uFogDensity: { value: initialLighting.fogDensity },
      uNightStrength: { value: initialLighting.nightLightStrength },
      uTime: { value: 0 },
      uEnvTime: { value: 0 },
      uCloudShadowStrength: { value: computeCloudShadowStrength(initialLighting) },
      uCloudShadowSunDir: { value: new THREE.Vector3(...initialLighting.sunDir) },
      uShowReefs: { value: 1.0 },
      uRainRipple: { value: 0.0 },
      uCoastalMap: { value: coastalMapTex },
    },
  });

  const waterMesh = new THREE.Mesh(waterGeo, waterMat);
  waterMesh.position.y = 0.0;
  waterMesh.userData.skipGTAO = true;

  const coastalSurf = createCoastalSurfSystem(initialLighting);
  coastalSurf.mesh.userData.skipGTAO = true;

  const setReefsVisible = (visible: boolean) => {
    waterMat.uniforms.uShowReefs.value = visible ? 1.0 : 0.0;
    coastalSurf.setVisible(visible);
  };

  const setRainRipple = (strength: number) => {
    waterMat.uniforms.uRainRipple.value = Math.max(0, Math.min(1, strength));
  };

  const updateLighting = (cfg: CelestialLightingConfig) => {
    skyMat.uniforms.uSunDir.value.set(...cfg.sunDir).normalize();
    skyMat.uniforms.uMoonDir.value.set(...cfg.moonDir).normalize();
    skyMat.uniforms.uZenithColor.value.set(cfg.skyZenith);
    skyMat.uniforms.uMidColor.value.set(cfg.skyMid);
    skyMat.uniforms.uHorizonColor.value.set(cfg.skyHorizon);
    skyMat.uniforms.uSunsetGlowColor.value.set(cfg.skySunsetGlow);
    skyMat.uniforms.uAntiSolarColor.value.set(cfg.skyAntiSolarGlow);
    skyMat.uniforms.uCloudLightColor.value.set(cfg.cloudLightColor);
    skyMat.uniforms.uCloudWarmColor.value.set(cfg.cloudWarmColor);
    skyMat.uniforms.uCloudShadowColor.value.set(cfg.cloudShadowColor);
    skyMat.uniforms.uCloudCoverage.value = cfg.cloudCoverage;
    skyMat.uniforms.uSunDiscIntensity.value = cfg.sunDiscIntensity;
    skyMat.uniforms.uStarIntensity.value = cfg.starIntensity;
    const beamProfile = computeCrepuscularBeamProfile(
      cfg,
      waterMat.uniforms.uRainRipple.value
    );
    skyMat.uniforms.uCrepuscularStrength.value = beamProfile.skyRayIntensity;
    skyMat.uniforms.uCrepuscularColor.value.set(beamProfile.coreColorHex);

    waterMat.uniforms.uSunDir.value.set(...cfg.sunDir).normalize();
    waterMat.uniforms.uCloudShadowSunDir.value.set(...cfg.sunDir).normalize();
    waterMat.uniforms.uCloudShadowStrength.value =
      computeCloudShadowStrength(cfg) * 0.68;
    waterMat.uniforms.uSunColor.value.set(cfg.sunColor);
    waterMat.uniforms.uDeepColor.value.set(cfg.waterDeepColor);
    waterMat.uniforms.uShallowColor.value.set(cfg.waterShallowColor);
    waterMat.uniforms.uSkyHorizon.value.set(cfg.skyHorizon);
    waterMat.uniforms.uSkyZenith.value.set(cfg.skyZenith);
    waterMat.uniforms.uFogColor.value.set(cfg.fogColor);
    waterMat.uniforms.uFogDensity.value = cfg.fogDensity;
    waterMat.uniforms.uNightStrength.value = cfg.nightLightStrength;

    coastalSurf.updateLighting(cfg);
  };

  const updateFrame = (elapsedSeconds: number, cameraPos: THREE.Vector3) => {
    skyMat.uniforms.uTime.value = elapsedSeconds;
    waterMat.uniforms.uTime.value = elapsedSeconds;
    waterMat.uniforms.uEnvTime.value = elapsedSeconds;
    skyMesh.position.set(cameraPos.x, 0, cameraPos.z);
    coastalSurf.updateFrame(elapsedSeconds);
  };

  const dispose = () => {
    skyGeo.dispose();
    skyMat.dispose();
    waterGeo.dispose();
    waterMat.dispose();
    coastalMapTex.dispose();
    coastalSurf.dispose();
  };

  return {
    skyMesh,
    waterMesh,
    surfMesh: coastalSurf.mesh,
    setReefsVisible,
    setRainRipple,
    updateLighting,
    updateFrame,
    dispose,
  };
}

export interface LiveSkyEnvironmentGenerator {
  update: () => THREE.Texture;
  dispose: () => void;
}

/**
 * Live procedural PMREM environment map generator rendered directly from `skyAndWater.skyMesh`
 * whenever time-of-day lighting or weather updates. Temporarily isolates `skyMesh` at the origin
 * inside a dedicated capture scene (`near = 100, far = 45000` encompassing the `r = 36000` dome)
 * so glass curtain-wall towers, resort pools, wet asphalt, and metallic bridge stay cables
 * physically reflect the exact golden sunset, blue-hour twilight, starry night, or storm-cloud
 * colors and solar/lunar azimuth without city geometry self-occlusion or render-target leaks.
 */
export function createLiveSkyEnvironmentGenerator(
  renderer: THREE.WebGLRenderer,
  targetScene: THREE.Scene,
  skyMesh: THREE.Mesh,
  pmremFactory?: (r: THREE.WebGLRenderer) => {
    fromScene: (
      s: THREE.Scene,
      sigma?: number,
      near?: number,
      far?: number
    ) => THREE.WebGLRenderTarget;
    dispose: () => void;
  }
): LiveSkyEnvironmentGenerator {
  const skyCaptureScene = new THREE.Scene();
  const savedPos = new THREE.Vector3();
  let currentEnvRT: THREE.WebGLRenderTarget | null = null;
  let disposed = false;

  const update = (): THREE.Texture => {
    if (disposed && currentEnvRT) {
      return currentEnvRT.texture;
    }
    const pmrem = pmremFactory
      ? pmremFactory(renderer)
      : new THREE.PMREMGenerator(renderer);

    const prevParent = skyMesh.parent;
    const prevVisible = skyMesh.visible;
    savedPos.copy(skyMesh.position);

    skyMesh.position.set(0, 0, 0);
    skyMesh.visible = true;
    skyCaptureScene.add(skyMesh);

    const nextEnvRT = pmrem.fromScene(skyCaptureScene, 0, 100, 45000);
    pmrem.dispose();

    skyMesh.visible = prevVisible;
    skyMesh.position.copy(savedPos);
    if (prevParent) {
      prevParent.add(skyMesh);
    } else {
      skyCaptureScene.remove(skyMesh);
    }

    const prevRT = currentEnvRT;
    currentEnvRT = nextEnvRT;
    targetScene.environment = nextEnvRT.texture;
    prevRT?.dispose();

    return nextEnvRT.texture;
  };

  const dispose = () => {
    if (disposed) return;
    disposed = true;
    if (targetScene.environment === currentEnvRT?.texture) {
      targetScene.environment = null;
    }
    currentEnvRT?.dispose();
    currentEnvRT = null;
  };

  return { update, dispose };
}

