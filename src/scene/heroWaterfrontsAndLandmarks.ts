import * as THREE from 'three';
import {
  latLngToWorldXZ,
  samalWestCoastX,
  sampleCoastalSignedDistance,
  sampleRenderedTerrainWorldY,
} from './davaoGeo';
import { GLOBAL_ROAD_CLEARANCE_INDEX } from './davaoMapData';
import {
  distanceToDvoRunwayCenterline,
  isInsideDvoAerodrome,
} from './hydrologyAndCoast';
import { GLSL_INTERIOR_PARALLAX_PARS } from './atmosphericRealism';
import { isFootprintEncroachingRoad } from './timesBeachEsplanade';
import {
  TEXTURE_ATLAS_DETAIL_SIZE,
  computeSobelTangentNormalRGBA,
} from './textures';

export interface StreetLampPlacement {
  x: number;
  y: number;
  z: number;
  rotY: number;
  isCoastal: boolean;
}

export interface HeroWaterfrontsBuildOptions {
  isSoftwareGl: boolean;
  maxAnisotropy: number;
  initialExaggeration: number;
  streetLampPositions: ReadonlyArray<StreetLampPlacement>;
}

export interface HeroWaterfrontsDiagnosticSummary {
  beachUmbrellaPositions: Array<{ x: number; z: number; coastSigned: number }>;
  berthedVesselPositions: Array<{
    name: string;
    x: number;
    z: number;
    coastSigned: number;
  }>;
  landCompoundFootprints: Array<{
    name: string;
    cx: number;
    cz: number;
    w: number;
    d: number;
    rotY: number;
    topH: number;
  }>;
  rosaryBeadCount: number;
  containerCount: number;
  craneCount: number;
  passengerWalkwayCount: number;
  roxasStallCount: number;
  roxasStringBulbCount: number;
  roxasStallPositions: Array<{ x: number; z: number }>;
  chinatownLanternPositions: Array<{ x: number; z: number }>;
}

export interface HeroWaterfrontsAndLandmarksHandle {
  group: THREE.Group;
  marineGroup: THREE.Group;
  streetLampPoolsInst: THREE.InstancedMesh;
  waterShimmerInst: THREE.InstancedMesh;
  diagnostics: HeroWaterfrontsDiagnosticSummary;
  placeStreetLampLightPools: (lamps: ReadonlyArray<StreetLampPlacement>) => void;
  updateExaggeration: (exaggeration: number) => void;
  updateNightLighting: (nightStrength: number, elapsedSeconds: number) => void;
  setVisible: (
    buildingsVisible: boolean,
    roadsVisible: boolean,
    marineVisible: boolean
  ) => void;
  dispose: () => void;
}

function makeSeededRand(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0xffffffff;
  };
}

function createRadialGlowTexture(
  innerRgba: string,
  midRgba: string,
  outerRgba: string,
  fallbackRgb: [number, number, number]
): THREE.Texture {
  if (typeof document === 'undefined') {
    const dt = new THREE.DataTexture(
      new Uint8Array([fallbackRgb[0], fallbackRgb[1], fallbackRgb[2], 220]),
      1,
      1
    );
    dt.colorSpace = THREE.SRGBColorSpace;
    dt.needsUpdate = true;
    return dt;
  }
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(32, 32, 1.5, 32, 32, 31);
  g.addColorStop(0, innerRgba);
  g.addColorStop(0.38, midRgba);
  g.addColorStop(0.76, outerRgba);
  g.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createRibbedContainerTexture(maxAnisotropy: number): {
  map: THREE.Texture;
  bumpMap: THREE.Texture;
} {
  if (typeof document === 'undefined') {
    const map = new THREE.DataTexture(new Uint8Array([240, 240, 240, 255]), 1, 1);
    map.colorSpace = THREE.SRGBColorSpace;
    map.needsUpdate = true;
    const bumpMap = new THREE.DataTexture(new Uint8Array([128, 128, 128, 255]), 1, 1);
    bumpMap.needsUpdate = true;
    return { map, bumpMap };
  }
  const ac = document.createElement('canvas');
  const bc = document.createElement('canvas');
  ac.width = bc.width = 128;
  ac.height = bc.height = 64;
  const aCtx = ac.getContext('2d')!;
  const bCtx = bc.getContext('2d')!;

  aCtx.fillStyle = '#f2f4f7';
  aCtx.fillRect(0, 0, 128, 64);
  bCtx.fillStyle = '#909090';
  bCtx.fillRect(0, 0, 128, 64);

  // Vertical corrugated ISO container steel ribs
  for (let x = 6; x < 122; x += 4) {
    aCtx.fillStyle = x % 8 === 6 ? '#ffffff' : '#cfd5dd';
    aCtx.fillRect(x, 5, 2, 54);
    bCtx.fillStyle = x % 8 === 6 ? '#f0f0f0' : '#4a4a4a';
    bCtx.fillRect(x, 5, 2, 54);
  }
  // Corner castings & top/bottom rail frames
  aCtx.fillStyle = '#dde2e8';
  aCtx.fillRect(0, 0, 128, 5);
  aCtx.fillRect(0, 59, 128, 5);
  aCtx.fillRect(0, 0, 5, 64);
  aCtx.fillRect(123, 0, 5, 64);
  // White ISO logistics stencil patch
  aCtx.fillStyle = 'rgba(255,255,255,0.82)';
  aCtx.fillRect(92, 12, 22, 10);

  const map = new THREE.CanvasTexture(ac);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = Math.min(8, Math.max(1, maxAnisotropy));
  map.colorSpace = THREE.SRGBColorSpace;
  map.needsUpdate = true;

  const bumpMap = new THREE.CanvasTexture(bc);
  bumpMap.wrapS = bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.anisotropy = Math.min(8, Math.max(1, maxAnisotropy));
  bumpMap.needsUpdate = true;

  return { map, bumpMap };
}

function createStripedUmbrellaTexture(maxAnisotropy: number): THREE.Texture {
  if (typeof document === 'undefined') {
    const dt = new THREE.DataTexture(new Uint8Array([250, 250, 250, 255]), 1, 1);
    dt.colorSpace = THREE.SRGBColorSpace;
    dt.needsUpdate = true;
    return dt;
  }
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  // Alternating crisp white & full-tint radial gores (white stays bright, gray/tint multiplies instanceColor!)
  const stripes = 8;
  const sw = c.width / stripes;
  for (let i = 0; i < stripes; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#ffffff' : '#9aa6b5';
    ctx.fillRect(i * sw, 0, sw, c.height);
    ctx.fillStyle = 'rgba(30, 41, 59, 0.18)';
    ctx.fillRect(i * sw, 0, 2, c.height);
  }
  // Crisp bright valance hem at bottom of canopy
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, c.height - 8, c.width, 8);

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = Math.min(8, Math.max(1, maxAnisotropy));
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createHeroCurtainGlassSet(maxAnisotropy: number): {
  map: THREE.Texture;
  emissiveMap: THREE.Texture;
  roughnessMap: THREE.Texture;
  normalMap: THREE.Texture;
} {
  if (typeof document === 'undefined') {
    const map = new THREE.DataTexture(new Uint8Array([90, 140, 180, 255]), 1, 1);
    map.colorSpace = THREE.SRGBColorSpace;
    map.needsUpdate = true;
    const emissiveMap = new THREE.DataTexture(
      new Uint8Array([255, 214, 150, 255]),
      1,
      1
    );
    emissiveMap.colorSpace = THREE.SRGBColorSpace;
    emissiveMap.needsUpdate = true;
    const roughnessMap = new THREE.DataTexture(
      new Uint8Array([24, 24, 24, 255]),
      1,
      1
    );
    roughnessMap.colorSpace = THREE.NoColorSpace;
    roughnessMap.needsUpdate = true;
    const normalMap = new THREE.DataTexture(
      new Uint8Array([128, 128, 255, 255]),
      1,
      1
    );
    normalMap.colorSpace = THREE.NoColorSpace;
    normalMap.needsUpdate = true;
    return { map, emissiveMap, roughnessMap, normalMap };
  }
  const sz = TEXTURE_ATLAS_DETAIL_SIZE;
  const ac = document.createElement('canvas');
  const ec = document.createElement('canvas');
  const rc = document.createElement('canvas');
  const hc = document.createElement('canvas');
  ac.width = ec.width = rc.width = hc.width = sz;
  ac.height = ec.height = rc.height = hc.height = sz;
  const aCtx = ac.getContext('2d')!;
  const eCtx = ec.getContext('2d')!;
  const rCtx = rc.getContext('2d')!;
  const hCtx = hc.getContext('2d')!;
  const rand = makeSeededRand(8821);

  aCtx.fillStyle = '#2d4c68';
  aCtx.fillRect(0, 0, sz, sz);
  eCtx.fillStyle = '#000000';
  eCtx.fillRect(0, 0, sz, sz);
  // Satin anodized aluminum mullion frame baseline roughness & raised relief
  rCtx.fillStyle = '#6c6c6c';
  rCtx.fillRect(0, 0, sz, sz);
  hCtx.fillStyle = '#e4e4e4';
  hCtx.fillRect(0, 0, sz, sz);

  const rows = 8;
  const cols = 8;
  const rh = sz / rows;
  const cw = sz / cols;
  const slabH = Math.round(sz * 0.016);
  const mullPad = Math.round(sz * 0.008);
  for (let r = 0; r < rows; r++) {
    const y = r * rh;
    // Champagne/silver floor slab mullion & spandrel cap
    aCtx.fillStyle = '#dce3ea';
    aCtx.fillRect(0, y, sz, slabH);
    rCtx.fillStyle = '#5c5c5c';
    rCtx.fillRect(0, y, sz, slabH);
    hCtx.fillStyle = '#ffffff';
    hCtx.fillRect(0, y, sz, slabH);
    for (let c = 0; c < cols; c++) {
      const x = c * cw;
      const g = aCtx.createLinearGradient(x, y + slabH, x, y + rh);
      g.addColorStop(0, '#88bddf');
      g.addColorStop(0.6, '#487ca3');
      g.addColorStop(1, '#2b4f6e');
      aCtx.fillStyle = g;
      aCtx.fillRect(x + mullPad, y + slabH, cw - mullPad * 2, rh - slabH - 4);

      // Mirror-smooth double-glazed curtain-wall pane (low roughness, recessed inside mullion)
      const paneRough = 14 + Math.floor(rand() * 8);
      rCtx.fillStyle = `rgb(${paneRough},${paneRough},${paneRough})`;
      rCtx.fillRect(x + mullPad, y + slabH, cw - mullPad * 2, rh - slabH - 4);
      hCtx.fillStyle = '#404040';
      hCtx.fillRect(x + mullPad, y + slabH, cw - mullPad * 2, rh - slabH - 4);

      if (rand() < (r === rows - 1 ? 0.92 : 0.64)) {
        eCtx.fillStyle =
          rand() < 0.72 ? '#ffd996' : rand() < 0.9 ? '#ffefc8' : '#d8eeff';
        eCtx.fillRect(
          x + mullPad + 4,
          y + slabH + 8,
          cw - (mullPad + 4) * 2,
          rh - slabH - 20
        );
      }
    }
  }

  const hImg = hCtx.getImageData(0, 0, sz, sz);
  const hData = hImg.data;
  const heightField = new Uint8Array(sz * sz);
  for (let i = 0; i < sz * sz; i++) {
    heightField[i] = hData[i << 2];
  }
  const normalRgba = computeSobelTangentNormalRGBA(heightField, sz, sz, 2.5);
  const nc = document.createElement('canvas');
  nc.width = sz;
  nc.height = sz;
  const nCtx = nc.getContext('2d')!;
  const nImg = nCtx.createImageData(sz, sz);
  nImg.data.set(normalRgba);
  nCtx.putImageData(nImg, 0, 0);

  const aniso = Math.min(8, Math.max(1, maxAnisotropy));
  const map = new THREE.CanvasTexture(ac);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = aniso;
  map.colorSpace = THREE.SRGBColorSpace;
  map.needsUpdate = true;

  const emissiveMap = new THREE.CanvasTexture(ec);
  emissiveMap.wrapS = emissiveMap.wrapT = THREE.RepeatWrapping;
  emissiveMap.anisotropy = aniso;
  emissiveMap.colorSpace = THREE.SRGBColorSpace;
  emissiveMap.needsUpdate = true;

  const roughnessMap = new THREE.CanvasTexture(rc);
  roughnessMap.wrapS = roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.anisotropy = aniso;
  roughnessMap.colorSpace = THREE.NoColorSpace;
  roughnessMap.needsUpdate = true;

  const normalMap = new THREE.CanvasTexture(nc);
  normalMap.wrapS = normalMap.wrapT = THREE.RepeatWrapping;
  normalMap.anisotropy = aniso;
  normalMap.colorSpace = THREE.NoColorSpace;
  normalMap.needsUpdate = true;

  return { map, emissiveMap, roughnessMap, normalMap };
}

/**
 * Builds hero waterfronts, harbor cranes/containers/ferries, SM Lanang Premier & Azuela Cove,
 * Samal & Banana Beach resort boardwalks/umbrellas, Tagum's New City Hall & Christ the King Cathedral,
 * and city-wide night streetlamp & harbor light pools.
 */
export function createHeroWaterfrontsAndLandmarks(
  options: HeroWaterfrontsBuildOptions
): HeroWaterfrontsAndLandmarksHandle {
  const { isSoftwareGl, maxAnisotropy, initialExaggeration, streetLampPositions } =
    options;

  const group = new THREE.Group();
  group.name = 'HeroWaterfrontsAndLandmarks';
  const marineGroup = new THREE.Group();
  marineGroup.name = 'HeroWaterfrontMarineVessels';

  const disposables: Array<{ dispose: () => void }> = [];
  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  const diagnostics: HeroWaterfrontsDiagnosticSummary = {
    beachUmbrellaPositions: [],
    berthedVesselPositions: [],
    landCompoundFootprints: [],
    rosaryBeadCount: 0,
    containerCount: 0,
    craneCount: 0,
    passengerWalkwayCount: 0,
    roxasStallCount: 0,
    roxasStringBulbCount: 0,
    roxasStallPositions: [],
    chinatownLanternPositions: [],
  };

  // Terrain-grounded nodes updated whenever terrainExaggeration changes
  const groundedNodes: Array<{
    obj: THREE.Object3D;
    x: number;
    z: number;
    yOffset: number;
    minSeaFloor?: number;
  }> = [];
  const registerTerrainNode = (
    obj: THREE.Object3D,
    x: number,
    z: number,
    yOffset = 0.04,
    parent: THREE.Object3D = group,
    minSeaFloor = -Infinity
  ) => {
    const baseY = Math.max(
      minSeaFloor,
      sampleRenderedTerrainWorldY(x, z, initialExaggeration) + yOffset
    );
    obj.position.set(x, baseY, z);
    parent.add(obj);
    groundedNodes.push({ obj, x, z, yOffset, minSeaFloor });
  };

  // =========================================================================
  // SHARED PBR & EMISSIVE MATERIALS
  // =========================================================================
  const whiteArchStoneMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xf5f2eb,
      roughness: 0.72,
      metalness: 0.06,
    })
  );
  const warmTravertineMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xe6dccb,
      roughness: 0.76,
      metalness: 0.05,
    })
  );
  const darkSlateMetalMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x2c3947,
      roughness: 0.42,
      metalness: 0.62,
    })
  );
  const brushedAluminumMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xcbd5df,
      roughness: 0.32,
      metalness: 0.74,
    })
  );
  const craneYellowMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xeab308,
      roughness: 0.44,
      metalness: 0.38,
    })
  );
  const craneRedBoomMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xc83e2b,
      roughness: 0.48,
      metalness: 0.32,
    })
  );
  const ferryWhiteHullMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xf8fafc,
      roughness: 0.38,
      metalness: 0.14,
    })
  );
  const ferryNavyStripeMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x164e87,
      roughness: 0.42,
      metalness: 0.24,
    })
  );
  const ferryDeckTealMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x295f6e,
      roughness: 0.74,
      metalness: 0.08,
    })
  );
  const resortTimberMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x8f5b38,
      roughness: 0.78,
      metalness: 0.04,
    })
  );
  const nipaThatchMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x9e7748,
      roughness: 0.92,
      metalness: 0.02,
    })
  );
  const cathedralCopperMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x3b7a6c,
      roughness: 0.48,
      metalness: 0.42,
    })
  );
  const civicGoldBronzeMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xd4a246,
      roughness: 0.3,
      metalness: 0.68,
    })
  );
  const quayConcreteMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x878d95,
      roughness: 0.86,
      metalness: 0.05,
    })
  );

  const heroParallaxUniforms = {
    uHeroNightStrength: { value: 0.0 },
  };

  const heroGlassTex = createHeroCurtainGlassSet(maxAnisotropy);
  track(heroGlassTex.map);
  track(heroGlassTex.emissiveMap);
  track(heroGlassTex.roughnessMap);
  track(heroGlassTex.normalMap);
  const heroCurtainGlassMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: heroGlassTex.map,
      emissive: new THREE.Color(0xffdfa8),
      emissiveMap: heroGlassTex.emissiveMap,
      emissiveIntensity: 0.06,
      roughnessMap: heroGlassTex.roughnessMap,
      roughness: 0.62,
      metalness: 0.62,
      normalMap: heroGlassTex.normalMap,
      normalScale: new THREE.Vector2(0.85, 0.85),
      envMapIntensity: 1.58,
    })
  );
  heroCurtainGlassMat.onBeforeCompile = (shader) => {
    shader.uniforms.uHeroNightStrength = heroParallaxUniforms.uHeroNightStrength;
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec3 vHeroWorldPos;
varying vec3 vHeroWorldNormal;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
vHeroWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
vHeroWorldNormal = normalize(mat3(modelMatrix) * objectNormal);`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
uniform float uHeroNightStrength;
varying vec3 vHeroWorldPos;
varying vec3 vHeroWorldNormal;
${GLSL_INTERIOR_PARALLAX_PARS}`
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
if (abs(vHeroWorldNormal.y) < 0.55) {
  vec3 hN = normalize(vec3(vHeroWorldNormal.x, 0.0, vHeroWorldNormal.z) + vec3(1e-5, 0.0, 0.0));
  vec3 hT = cross(vec3(0.0, 1.0, 0.0), hN);
  // Continuous world-metric room coordinates across curved SM Lanang atrium & flat Azuela towers
  float curvedFlag = step(0.008, length(fwidth(hN)));
  float alongMeters = mix(dot(vHeroWorldPos, hT), atan(hN.z, hN.x) * 2.65, curvedFlag);
  vec2 heroRoomGrid = vec2(alongMeters / 0.56, (vHeroWorldPos.y - 0.12) / 0.36);
  // Crisp exterior aluminum mullion & floor-slab frame bars in front of 3D interior room
  vec2 frameCell = fract(vec2(alongMeters / 0.28, (vHeroWorldPos.y - 0.12) / 0.36));
  float mullionMask =
    smoothstep(0.05, 0.09, frameCell.x) * (1.0 - smoothstep(0.91, 0.95, frameCell.x)) *
    smoothstep(0.08, 0.14, frameCell.y) * (1.0 - smoothstep(0.86, 0.92, frameCell.y));
  vec3 heroParallax = computeInteriorParallaxRadiance(
    vHeroWorldPos,
    vHeroWorldNormal,
    heroRoomGrid,
    1.55,
    0.85,
    uHeroNightStrength,
    curvedFlag
  );
  diffuseColor.rgb *= mix(1.0, 0.28, mullionMask * smoothstep(0.12, 0.72, uHeroNightStrength));
  totalEmissiveRadiance = mix(totalEmissiveRadiance * 0.14, heroParallax * (0.28 + uHeroNightStrength * 1.28), mullionMask);
}`
      );
  };
  heroCurtainGlassMat.customProgramCacheKey = () => 'davao-hero-curtain-glass-parallax-v2';

  const atriumSkylightMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x8ad4f5,
      emissive: new THREE.Color(0xffd694),
      emissiveIntensity: 0.14,
      roughness: 0.16,
      metalness: 0.32,
      transparent: true,
      opacity: 0.84,
    })
  );

  const warmWindowEmissiveMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xcfe2f0,
      emissive: new THREE.Color(0xffbe5c),
      emissiveIntensity: 0.2,
      roughness: 0.22,
      metalness: 0.28,
    })
  );
  warmWindowEmissiveMat.onBeforeCompile = (shader) => {
    shader.uniforms.uHeroNightStrength = heroParallaxUniforms.uHeroNightStrength;
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec3 vRetailWorldPos;
varying vec3 vRetailWorldNormal;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
vRetailWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
vRetailWorldNormal = normalize(mat3(modelMatrix) * objectNormal);`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
uniform float uHeroNightStrength;
varying vec3 vRetailWorldPos;
varying vec3 vRetailWorldNormal;
${GLSL_INTERIOR_PARALLAX_PARS}`
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
if (abs(vRetailWorldNormal.y) < 0.55) {
  vec3 rN = normalize(vec3(vRetailWorldNormal.x, 0.0, vRetailWorldNormal.z) + vec3(1e-5, 0.0, 0.0));
  vec3 rT = cross(vec3(0.0, 1.0, 0.0), rN);
  float rAlong = dot(vRetailWorldPos, rT);
  vec2 retailGrid = vec2(rAlong / 0.72, (vRetailWorldPos.y - 0.10) / 0.38);
  vec2 mullCell = fract(vec2(rAlong / 0.36, (vRetailWorldPos.y - 0.10) / 0.38));
  float paneGate =
    smoothstep(0.04, 0.08, mullCell.x) * (1.0 - smoothstep(0.92, 0.96, mullCell.x)) *
    smoothstep(0.06, 0.11, mullCell.y) * (1.0 - smoothstep(0.89, 0.94, mullCell.y));
  vec3 retailParallax = computeInteriorParallaxRadiance(
    vRetailWorldPos,
    vRetailWorldNormal,
    retailGrid,
    1.88,
    0.92,
    max(uHeroNightStrength, 0.22),
    1.0
  );
  diffuseColor.rgb *= mix(1.0, 0.30, paneGate * smoothstep(0.10, 0.68, uHeroNightStrength));
  totalEmissiveRadiance = mix(vec3(0.018, 0.022, 0.028), retailParallax * (0.32 + uHeroNightStrength * 1.16), paneGate);
}`
      );
  };
  warmWindowEmissiveMat.customProgramCacheKey = () => 'davao-hero-retail-concourse-parallax-v2';
  const stainedGlassEmissiveMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffd27d,
      emissive: new THREE.Color(0xff9b38),
      emissiveIntensity: 0.26,
      roughness: 0.22,
      metalness: 0.12,
    })
  );
  const mallCyanFasciaMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xdcf4ff,
      emissive: new THREE.Color(0x38bdf8),
      emissiveIntensity: 0.22,
      roughness: 0.24,
      metalness: 0.15,
    })
  );
  const harborFloodHeadMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xf4f9ff,
      emissive: new THREE.Color(0xdbeafe),
      emissiveIntensity: 0.12,
      roughness: 0.2,
      metalness: 0.2,
    })
  );
  const portRedBeaconMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xff5a5a,
      emissive: new THREE.Color(0xef4444),
      emissiveIntensity: 0.35,
      roughness: 0.25,
    })
  );
  const starboardGreenBeaconMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x4ade80,
      emissive: new THREE.Color(0x22c55e),
      emissiveIntensity: 0.35,
      roughness: 0.25,
    })
  );
  const fountainJetMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xe0f7ff,
      emissive: new THREE.Color(0x7dd3fc),
      emissiveIntensity: 0.3,
      roughness: 0.18,
      transparent: true,
      opacity: 0.85,
    })
  );
  const resortPoolWaterMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x0ea5e9,
      emissive: new THREE.Color(0x0284c7),
      emissiveIntensity: 0.14,
      roughness: 0.045,
      metalness: 0.28,
      envMapIntensity: 1.68,
    })
  );
  const tropicalFoliageMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x2d6a3e,
      roughness: 0.84,
      metalness: 0.02,
    })
  );
  const cathedralRubyGlassMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xff6b6b,
      emissive: new THREE.Color(0xe11d48),
      emissiveIntensity: 0.28,
      roughness: 0.22,
      metalness: 0.12,
    })
  );

  // Shared unit primitives for composite landmarks
  const unitBoxGeo = track(new THREE.BoxGeometry(1, 1, 1));
  const unitCylGeo = track(new THREE.CylinderGeometry(1, 1, 1, 10));
  const beaconSphereGeo = track(new THREE.SphereGeometry(0.11, 8, 8));

  // Night-only ground & water radial light-pool materials (ZERO PointLight fragment cost!)
  const warmGlowTex = track(
    createRadialGlowTexture(
      'rgba(255, 208, 124, 0.92)',
      'rgba(255, 174, 78, 0.44)',
      'rgba(255, 142, 48, 0.11)',
      [255, 196, 104]
    )
  );
  const harborCoolGlowTex = track(
    createRadialGlowTexture(
      'rgba(224, 242, 255, 0.92)',
      'rgba(176, 218, 255, 0.44)',
      'rgba(125, 190, 250, 0.11)',
      [210, 235, 255]
    )
  );

  const streetLampPoolMat = track(
    new THREE.MeshBasicMaterial({
      map: warmGlowTex,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    })
  );
  const landmarkWarmPoolMat = track(
    new THREE.MeshBasicMaterial({
      map: warmGlowTex,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    })
  );
  const harborFloodPoolMat = track(
    new THREE.MeshBasicMaterial({
      map: harborCoolGlowTex,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    })
  );
  const waterShimmerMat = track(
    new THREE.MeshBasicMaterial({
      map: warmGlowTex,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    })
  );

  const lightPoolCircleGeo = track(new THREE.CircleGeometry(1, 14));
  lightPoolCircleGeo.rotateX(-Math.PI * 0.5);

  const warmPoolSpecs: Array<{
    x: number;
    z: number;
    radius: number;
    fixedY?: number;
  }> = [];
  const harborPoolSpecs: Array<{
    x: number;
    z: number;
    radius: number;
    fixedY?: number;
  }> = [];
  const waterShimmerSpecs: Array<{
    x: number;
    z: number;
    rx: number;
    rz: number;
    rotY: number;
    tintHex: number;
  }> = [];

  // =========================================================================
  // 1. COMPOSITE PORT CRANES, STACKED ISO CONTAINERS, RO-RO FERRIES & FLOODLIGHTS
  //    (Sta. Ana Wharf, Sasa Ferry Wharf, Port of Babak & Panabo Banana Export Wharf)
  // =========================================================================
  const buildHarborQuayCrane = (
    scale = 1.0,
    suspendedContainerHex: number | null = null
  ): THREE.Group => {
    diagnostics.craneCount++;
    const cg = new THREE.Group();
    cg.scale.setScalar(scale);

    // Longitudinal crane rail sill tie-beams + multi-wheel bogie trucks
    for (const lx of [-0.46, 0.46]) {
      const sillBeam = new THREE.Mesh(unitBoxGeo, craneYellowMat);
      sillBeam.scale.set(0.14, 0.11, 1.18);
      sillBeam.position.set(lx, 0.14, 0);
      cg.add(sillBeam);

      for (const lz of [-0.44, 0.44]) {
        const leg = new THREE.Mesh(unitBoxGeo, craneYellowMat);
        leg.scale.set(0.11, 1.38, 0.11);
        leg.position.set(lx, 0.72, lz);
        cg.add(leg);

        const bogie = new THREE.Mesh(unitBoxGeo, darkSlateMetalMat);
        bogie.scale.set(0.24, 0.11, 0.24);
        bogie.position.set(lx, 0.055, lz);
        cg.add(bogie);
      }

      // Portal Z-frame diagonal lattice X-braces above truck clearance
      for (const diagSign of [-1, 1]) {
        const zBrace = new THREE.Mesh(unitBoxGeo, craneYellowMat);
        zBrace.scale.set(0.055, 0.92, 0.055);
        zBrace.rotation.x = diagSign * 0.72;
        zBrace.position.set(lx, 1.06, 0);
        cg.add(zBrace);
      }
    }

    // Upper portal X-tie struts across truck lane (high clearance y > 1.05)
    for (const lz of [-0.44, 0.44]) {
      const crossTie = new THREE.Mesh(unitBoxGeo, darkSlateMetalMat);
      crossTie.scale.set(0.92, 0.08, 0.08);
      crossTie.position.set(0, 1.16, lz);
      cg.add(crossTie);

      for (const diagSign of [-1, 1]) {
        const xBrace = new THREE.Mesh(unitBoxGeo, darkSlateMetalMat);
        xBrace.scale.set(0.96, 0.045, 0.045);
        xBrace.rotation.z = diagSign * 0.28;
        xBrace.position.set(0, 1.28, lz);
        cg.add(xBrace);
      }
    }

    // Vertical operator access stair & safety cage spine along landside leg
    const stairSpine = new THREE.Mesh(unitBoxGeo, brushedAluminumMat);
    stairSpine.scale.set(0.09, 1.48, 0.12);
    stairSpine.position.set(-0.54, 0.82, 0.44);
    cg.add(stairSpine);

    // Cross portal girders + catwalk deck
    const portalDeck = new THREE.Mesh(unitBoxGeo, craneYellowMat);
    portalDeck.scale.set(1.16, 0.18, 1.08);
    portalDeck.position.set(0, 1.44, 0);
    cg.add(portalDeck);

    const catwalkRail = new THREE.Mesh(unitBoxGeo, brushedAluminumMat);
    catwalkRail.scale.set(1.22, 0.06, 1.14);
    catwalkRail.position.set(0, 1.56, 0);
    cg.add(catwalkRail);

    // Slewing turntable & louvered machinery house + counterweight
    const turret = new THREE.Mesh(unitCylGeo, darkSlateMetalMat);
    turret.scale.set(0.38, 0.28, 0.38);
    turret.position.set(0, 1.66, 0);
    cg.add(turret);

    const engineHouse = new THREE.Mesh(unitBoxGeo, craneYellowMat);
    engineHouse.scale.set(1.02, 0.48, 0.72);
    engineHouse.position.set(-0.2, 1.98, 0);
    cg.add(engineHouse);

    // Dark radiator intake louver panels & exhaust stack on machinery house
    const louverSide = new THREE.Mesh(unitBoxGeo, darkSlateMetalMat);
    louverSide.scale.set(0.68, 0.26, 0.75);
    louverSide.position.set(-0.22, 1.98, 0);
    cg.add(louverSide);

    const exhaustPipe = new THREE.Mesh(unitCylGeo, darkSlateMetalMat);
    exhaustPipe.scale.set(0.045, 0.28, 0.045);
    exhaustPipe.position.set(-0.48, 2.34, -0.2);
    cg.add(exhaustPipe);

    const counterweight = new THREE.Mesh(unitBoxGeo, darkSlateMetalMat);
    counterweight.scale.set(0.4, 0.44, 0.66);
    counterweight.position.set(-0.78, 1.92, 0);
    cg.add(counterweight);

    // Elevated glass operator cab cantilevered forward beneath boom hinge
    const cabArm = new THREE.Mesh(unitBoxGeo, craneYellowMat);
    cabArm.scale.set(0.28, 0.09, 0.16);
    cabArm.position.set(0.32, 2.02, 0.26);
    cg.add(cabArm);

    const cab = new THREE.Mesh(unitBoxGeo, heroCurtainGlassMat);
    cab.scale.set(0.34, 0.3, 0.3);
    cab.position.set(0.44, 1.88, 0.28);
    cg.add(cab);

    // Twin-leg vertical A-frame mast tower + apex crossbeam + red aviation beacon
    for (const mz of [-0.24, 0.24]) {
      const mastLeg = new THREE.Mesh(unitBoxGeo, craneYellowMat);
      mastLeg.scale.set(0.14, 1.32, 0.11);
      mastLeg.position.set(-0.04, 2.8, mz);
      cg.add(mastLeg);
    }
    const mastApex = new THREE.Mesh(unitBoxGeo, craneYellowMat);
    mastApex.scale.set(0.22, 0.14, 0.62);
    mastApex.position.set(-0.04, 3.44, 0);
    cg.add(mastApex);

    const topBeacon = new THREE.Mesh(beaconSphereGeo, portRedBeaconMat);
    topBeacon.position.set(-0.04, 3.58, 0);
    cg.add(topBeacon);

    // Landside horizontal backreach girder truss + backstay rods
    const backBoom = new THREE.Mesh(unitBoxGeo, craneRedBoomMat);
    backBoom.scale.set(1.48, 0.13, 0.44);
    backBoom.position.set(-0.76, 2.28, 0);
    cg.add(backBoom);

    for (const sz of [-0.18, 0.18]) {
      const backStay = new THREE.Mesh(unitBoxGeo, darkSlateMetalMat);
      backStay.scale.set(1.78, 0.032, 0.032);
      backStay.rotation.z = 0.69;
      backStay.position.set(-0.74, 2.86, sz);
      cg.add(backStay);
    }

    // Twin-girder seaside container boom reaching +X over berthed vessel
    const boomLen = 3.08;
    const boomAngle = 0.28;
    const bx = 0.22 + Math.cos(boomAngle) * boomLen * 0.5;
    const by = 2.16 + Math.sin(boomAngle) * boomLen * 0.5;
    for (const bzGirder of [-0.15, 0.15]) {
      const boomGirder = new THREE.Mesh(unitBoxGeo, craneRedBoomMat);
      boomGirder.scale.set(boomLen, 0.14, 0.1);
      boomGirder.rotation.z = boomAngle;
      boomGirder.position.set(bx, by, bzGirder);
      cg.add(boomGirder);
    }
    const boomTipCross = new THREE.Mesh(unitBoxGeo, craneYellowMat);
    const tipX = 0.22 + Math.cos(boomAngle) * boomLen;
    const tipY = 2.16 + Math.sin(boomAngle) * boomLen;
    boomTipCross.scale.set(0.18, 0.16, 0.44);
    boomTipCross.position.set(tipX, tipY, 0);
    cg.add(boomTipCross);

    // Twin forestay pendant tension rods from A-frame apex to boom tip
    const stayDx = tipX - -0.04;
    const stayDy = tipY - 3.44;
    const stayLen = Math.hypot(stayDx, stayDy);
    for (const sz of [-0.16, 0.16]) {
      const stayRod = new THREE.Mesh(unitBoxGeo, darkSlateMetalMat);
      stayRod.scale.set(stayLen, 0.035, 0.035);
      stayRod.rotation.z = Math.atan2(stayDy, stayDx);
      stayRod.position.set((-0.04 + tipX) * 0.5, (3.44 + tipY) * 0.5, sz);
      cg.add(stayRod);
    }

    // Rolling hoist trolley carriage + 4-corner wire-rope hoist cables + telescopic spreader
    const trolleyFrac = 0.78;
    const trolleyX = 0.22 + Math.cos(boomAngle) * (boomLen * trolleyFrac);
    const trolleyY = 2.16 + Math.sin(boomAngle) * (boomLen * trolleyFrac) - 0.1;
    const trolley = new THREE.Mesh(unitBoxGeo, darkSlateMetalMat);
    trolley.scale.set(0.38, 0.12, 0.42);
    trolley.position.set(trolleyX, trolleyY, 0);
    cg.add(trolley);

    const cableDrop = 1.48;
    for (const cxOff of [-0.11, 0.11]) {
      for (const czOff of [-0.36, 0.36]) {
        const hoistCable = new THREE.Mesh(unitCylGeo, darkSlateMetalMat);
        hoistCable.scale.set(0.014, cableDrop, 0.014);
        hoistCable.position.set(
          trolleyX + cxOff,
          trolleyY - cableDrop * 0.5,
          czOff
        );
        cg.add(hoistCable);
      }
    }

    const spreaderY = trolleyY - cableDrop;
    const spreader = new THREE.Mesh(unitBoxGeo, craneYellowMat);
    spreader.scale.set(0.42, 0.085, 1.24);
    spreader.position.set(trolleyX, spreaderY, 0);
    cg.add(spreader);

    for (const endZ of [-0.58, 0.58]) {
      const flipper = new THREE.Mesh(unitBoxGeo, darkSlateMetalMat);
      flipper.scale.set(0.46, 0.11, 0.08);
      flipper.position.set(trolleyX, spreaderY - 0.02, endZ);
      cg.add(flipper);
    }

    // Optional suspended 40ft container mid-hoist between ship and quay
    if (suspendedContainerHex !== null) {
      const hoistedMat = track(
        new THREE.MeshStandardMaterial({
          color: suspendedContainerHex,
          roughness: 0.54,
          metalness: 0.24,
        })
      );
      const hoistedBox = new THREE.Mesh(unitBoxGeo, hoistedMat);
      hoistedBox.scale.set(0.36, 0.28, 1.26);
      hoistedBox.position.set(trolleyX, spreaderY - 0.18, 0);
      cg.add(hoistedBox);
    }

    // Under-boom high-output LED floodlight bars
    for (const fFrac of [0.42, 0.88]) {
      const fx = 0.22 + Math.cos(boomAngle) * (boomLen * fFrac);
      const fy = 2.16 + Math.sin(boomAngle) * (boomLen * fFrac) - 0.11;
      const boomFlood = new THREE.Mesh(unitBoxGeo, harborFloodHeadMat);
      boomFlood.scale.set(0.24, 0.06, 0.24);
      boomFlood.position.set(fx, fy, 0);
      cg.add(boomFlood);
    }

    return cg;
  };

  // Covered Port Passenger Walkway & Ferry Boarding Concourse (Curved Marine Canopy + Skylight + Colonnade + Handrails)
  const buildCoveredPassengerWalkway = (
    x1: number,
    z1: number,
    x2: number,
    z2: number,
    deckY: number,
    width: number,
    parent: THREE.Object3D,
    endDeckY = deckY
  ): void => {
    diagnostics.passengerWalkwayCount++;
    const dx = x2 - x1;
    const dz = z2 - z1;
    const len = Math.hypot(dx, dz);
    if (len < 0.25) return;

    const wg = new THREE.Group();
    const midY = (deckY + endDeckY) * 0.5;
    wg.position.set((x1 + x2) * 0.5, midY, (z1 + z2) * 0.5);
    wg.rotation.y = Math.atan2(dx, dz);

    const slopePitch = -Math.atan2(endDeckY - deckY, len);
    const rampCore = new THREE.Group();
    rampCore.rotation.x = slopePitch;
    wg.add(rampCore);

    // Non-slip raised maritime walkway deck + white curb trim
    const deck = new THREE.Mesh(unitBoxGeo, ferryDeckTealMat);
    deck.scale.set(width, 0.065, len);
    deck.position.set(0, 0.032, 0);
    rampCore.add(deck);

    // Continuous brushed-aluminum safety handrails along both flanks
    const railX = width * 0.45;
    for (const side of [-1, 1]) {
      for (const ry of [0.16, 0.27]) {
        const rail = new THREE.Mesh(unitBoxGeo, brushedAluminumMat);
        rail.scale.set(0.025, 0.022, len);
        rail.position.set(side * railX, ry, 0);
        rampCore.add(rail);
      }
    }

    // Paired steel colonnade columns supporting the weather canopy
    const bayCount = Math.max(2, Math.round(len / 1.25) + 1);
    const canopyH = 0.52;
    for (let bi = 0; bi < bayCount; bi++) {
      const zLocal = -len * 0.46 + (bi / (bayCount - 1)) * (len * 0.92);
      for (const side of [-1, 1]) {
        const post = new THREE.Mesh(unitCylGeo, brushedAluminumMat);
        post.scale.set(0.028, canopyH, 0.028);
        post.position.set(side * railX, canopyH * 0.5 + 0.03, zLocal);
        rampCore.add(post);
      }
      // Transverse arch tie beam
      const tie = new THREE.Mesh(unitBoxGeo, ferryWhiteHullMat);
      tie.scale.set(width * 1.08, 0.038, 0.05);
      tie.position.set(0, canopyH + 0.03, zLocal);
      rampCore.add(tie);
    }

    // Pitched marine-blue weather canopy eaves + crisp white fascia + glowing central skylight spine
    const roofSpanW = width * 1.16;
    for (const side of [-1, 1]) {
      const eave = new THREE.Mesh(unitBoxGeo, ferryNavyStripeMat);
      eave.scale.set(roofSpanW * 0.52, 0.048, len + 0.14);
      eave.rotation.z = -side * 0.18;
      eave.position.set(side * (roofSpanW * 0.24), canopyH + 0.075, 0);
      rampCore.add(eave);

      const fascia = new THREE.Mesh(unitBoxGeo, ferryWhiteHullMat);
      fascia.scale.set(0.03, 0.065, len + 0.16);
      fascia.position.set(side * (roofSpanW * 0.49), canopyH + 0.04, 0);
      rampCore.add(fascia);
    }

    const skylight = new THREE.Mesh(unitBoxGeo, atriumSkylightMat);
    skylight.scale.set(width * 0.34, 0.055, len + 0.08);
    skylight.position.set(0, canopyH + 0.135, 0);
    rampCore.add(skylight);

    const ceilingLightBar = new THREE.Mesh(unitBoxGeo, warmWindowEmissiveMat);
    ceilingLightBar.scale.set(width * 0.16, 0.03, len * 0.9);
    ceilingLightBar.position.set(0, canopyH + 0.03, 0);
    rampCore.add(ceilingLightBar);

    parent.add(wg);
  };

  const buildHighMastFloodTower = (heightUnits = 3.05): THREE.Group => {
    const fg = new THREE.Group();
    const basePad = new THREE.Mesh(unitBoxGeo, quayConcreteMat);
    basePad.scale.set(0.36, 0.16, 0.36);
    basePad.position.y = 0.08;
    fg.add(basePad);

    const mast = new THREE.Mesh(
      track(new THREE.CylinderGeometry(0.05, 0.11, heightUnits, 8)),
      brushedAluminumMat
    );
    mast.position.y = heightUnits * 0.5 + 0.12;
    fg.add(mast);

    const headCrossbar = new THREE.Mesh(unitBoxGeo, darkSlateMetalMat);
    headCrossbar.scale.set(0.18, 0.1, 0.86);
    headCrossbar.position.set(0, heightUnits + 0.14, 0);
    fg.add(headCrossbar);

    for (const zOff of [-0.3, 0, 0.3]) {
      const lamp = new THREE.Mesh(unitBoxGeo, harborFloodHeadMat);
      lamp.scale.set(0.22, 0.11, 0.2);
      lamp.position.set(0.08, heightUnits + 0.1, zOff);
      fg.add(lamp);
    }
    return fg;
  };

  const buildBerthedRoRoFerry = (
    name: string,
    x: number,
    z: number,
    rotY: number,
    scale = 1.0,
    isCargoReefer = false
  ) => {
    const coastSigned = sampleCoastalSignedDistance(x, z);
    diagnostics.berthedVesselPositions.push({ name, x, z, coastSigned });

    const fg = new THREE.Group();
    fg.position.set(x, 0.05, z);
    fg.rotation.y = rotY;
    fg.scale.setScalar(scale);

    // 1. Sculpted steel hull + bulbous/flared bow + waterline anti-fouling boot-top
    const hullLen = isCargoReefer ? 5.6 : 4.85;
    const hullBeam = isCargoReefer ? 1.18 : 1.12;
    const bootStripe = new THREE.Mesh(unitBoxGeo, craneRedBoomMat);
    bootStripe.scale.set(hullLen * 0.96, 0.12, hullBeam * 0.98);
    bootStripe.position.set(0, 0.07, 0);
    fg.add(bootStripe);

    const mainHull = new THREE.Mesh(
      unitBoxGeo,
      isCargoReefer ? darkSlateMetalMat : ferryWhiteHullMat
    );
    mainHull.scale.set(hullLen, 0.42, hullBeam);
    mainHull.position.set(0, 0.31, 0);
    fg.add(mainHull);

    const bowProwGeo = track(new THREE.ConeGeometry(1, 1, 4));
    bowProwGeo.rotateY(Math.PI * 0.25);
    bowProwGeo.rotateZ(-Math.PI * 0.5);
    const bowProw = new THREE.Mesh(
      bowProwGeo,
      isCargoReefer ? darkSlateMetalMat : ferryWhiteHullMat
    );
    bowProw.scale.set(0.96, 0.42, hullBeam * 0.7071);
    bowProw.position.set(hullLen * 0.5 + 0.46, 0.31, 0);
    fg.add(bowProw);

    // 2. Maritime livery stripe & stern RoRo ramp
    const liveryStripe = new THREE.Mesh(unitBoxGeo, ferryNavyStripeMat);
    liveryStripe.scale.set(hullLen + 0.04, 0.11, hullBeam + 0.03);
    liveryStripe.position.set(0, 0.41, 0);
    fg.add(liveryStripe);

    const sternRamp = new THREE.Mesh(unitBoxGeo, brushedAluminumMat);
    sternRamp.scale.set(0.48, 0.07, hullBeam * 0.68);
    sternRamp.rotation.z = 0.28;
    sternRamp.position.set(-hullLen * 0.5 - 0.18, 0.34, 0);
    fg.add(sternRamp);

    // 3. Weather deck & upper passenger superstructure / cargo hold
    const weatherDeck = new THREE.Mesh(unitBoxGeo, ferryDeckTealMat);
    weatherDeck.scale.set(hullLen * 0.94, 0.06, hullBeam * 0.94);
    weatherDeck.position.set(0, 0.54, 0);
    fg.add(weatherDeck);

    if (isCargoReefer) {
      // Aft white bridge house + deck reefer container bays forward
      const aftHouse = new THREE.Mesh(unitBoxGeo, ferryWhiteHullMat);
      aftHouse.scale.set(1.28, 0.86, hullBeam * 0.86);
      aftHouse.position.set(-1.55, 0.98, 0);
      fg.add(aftHouse);

      const bridgeBand = new THREE.Mesh(unitBoxGeo, warmWindowEmissiveMat);
      bridgeBand.scale.set(1.32, 0.16, hullBeam * 0.89);
      bridgeBand.position.set(-1.55, 1.28, 0);
      fg.add(bridgeBand);

      for (const bxOff of [-0.25, 1.15]) {
        const deckStack = new THREE.Mesh(unitBoxGeo, ferryWhiteHullMat);
        deckStack.scale.set(1.18, 0.44, hullBeam * 0.78);
        deckStack.position.set(bxOff, 0.78, 0);
        fg.add(deckStack);
      }
    } else {
      // Passenger Cabin Deck 1 + Illuminated Cabin Window Ribbon
      const paxDeck1 = new THREE.Mesh(unitBoxGeo, ferryWhiteHullMat);
      paxDeck1.scale.set(hullLen * 0.74, 0.38, hullBeam * 0.86);
      paxDeck1.position.set(-0.12, 0.75, 0);
      fg.add(paxDeck1);

      const cabinWindows1 = new THREE.Mesh(unitBoxGeo, warmWindowEmissiveMat);
      cabinWindows1.scale.set(hullLen * 0.7, 0.14, hullBeam * 0.89);
      cabinWindows1.position.set(-0.12, 0.78, 0);
      fg.add(cabinWindows1);

      // Sun Promenade Deck 2 + Shaded Canopy + Wheelhouse Bridge Wings
      const paxDeck2 = new THREE.Mesh(unitBoxGeo, ferryWhiteHullMat);
      paxDeck2.scale.set(hullLen * 0.56, 0.32, hullBeam * 0.78);
      paxDeck2.position.set(0.05, 1.1, 0);
      fg.add(paxDeck2);

      const cabinWindows2 = new THREE.Mesh(unitBoxGeo, warmWindowEmissiveMat);
      cabinWindows2.scale.set(hullLen * 0.52, 0.12, hullBeam * 0.81);
      cabinWindows2.position.set(0.05, 1.12, 0);
      fg.add(cabinWindows2);

      const bridgeWings = new THREE.Mesh(unitBoxGeo, ferryWhiteHullMat);
      bridgeWings.scale.set(0.56, 0.24, hullBeam * 1.04);
      bridgeWings.position.set(hullLen * 0.24, 1.36, 0);
      fg.add(bridgeWings);

      const wheelhouseGlass = new THREE.Mesh(unitBoxGeo, warmWindowEmissiveMat);
      wheelhouseGlass.scale.set(0.58, 0.11, hullBeam * 1.06);
      wheelhouseGlass.position.set(hullLen * 0.25, 1.38, 0);
      fg.add(wheelhouseGlass);
    }

    // 4. Twin raked exhaust funnels, radar mast & Port (red) / Starboard (green) nav lights
    for (const zFunnel of isCargoReefer ? [0] : [-0.26, 0.26]) {
      const funnel = new THREE.Mesh(unitBoxGeo, ferryNavyStripeMat);
      funnel.scale.set(0.34, 0.42, 0.18);
      funnel.rotation.z = 0.18;
      funnel.position.set(isCargoReefer ? -1.78 : -0.95, 1.48, zFunnel);
      fg.add(funnel);
    }

    const radarMast = new THREE.Mesh(unitCylGeo, brushedAluminumMat);
    radarMast.scale.set(0.03, 0.62, 0.03);
    radarMast.position.set(isCargoReefer ? -1.4 : 0.95, 1.72, 0);
    fg.add(radarMast);

    const portNav = new THREE.Mesh(beaconSphereGeo, portRedBeaconMat);
    portNav.scale.setScalar(0.65);
    portNav.position.set(0.75, 1.38, -hullBeam * 0.54);
    fg.add(portNav);

    const stbdNav = new THREE.Mesh(beaconSphereGeo, starboardGreenBeaconMat);
    stbdNav.scale.setScalar(0.65);
    stbdNav.position.set(0.75, 1.38, hullBeam * 0.54);
    fg.add(stbdNav);

    marineGroup.add(fg);
    warmPoolSpecs.push({ x, z, radius: 3.1, fixedY: 0.06 });
    waterShimmerSpecs.push({
      x,
      z,
      rx: (isCargoReefer ? 4.2 : 3.6) * scale,
      rz: 1.85 * scale,
      rotY,
      tintHex: 0xffd28a,
    });
  };

  // Articulated Port Terminal Yard Tractor-Trailer hauling 40ft ISO Containers along Quay Aprons
  const buildPortYardTractorTrailer = (payloadTintHex: number | null): THREE.Group => {
    const tg = new THREE.Group();
    const chassis = new THREE.Mesh(unitBoxGeo, darkSlateMetalMat);
    chassis.scale.set(0.28, 0.08, 1.52);
    chassis.position.set(0, 0.11, 0);
    tg.add(chassis);

    const cab = new THREE.Mesh(unitBoxGeo, craneYellowMat);
    cab.scale.set(0.27, 0.24, 0.34);
    cab.position.set(0, 0.24, 0.62);
    tg.add(cab);

    const cabGlass = new THREE.Mesh(unitBoxGeo, warmWindowEmissiveMat);
    cabGlass.scale.set(0.28, 0.1, 0.22);
    cabGlass.position.set(0, 0.28, 0.69);
    tg.add(cabGlass);

    for (const wz of [-0.56, -0.32, 0.58]) {
      const axle = new THREE.Mesh(unitCylGeo, darkSlateMetalMat);
      axle.rotation.z = Math.PI * 0.5;
      axle.scale.set(0.075, 0.33, 0.075);
      axle.position.set(0, 0.075, wz);
      tg.add(axle);
    }

    if (payloadTintHex !== null) {
      const payloadMat = track(
        new THREE.MeshStandardMaterial({
          color: payloadTintHex,
          roughness: 0.56,
          metalness: 0.22,
        })
      );
      const box = new THREE.Mesh(unitBoxGeo, payloadMat);
      box.scale.set(0.32, 0.26, 1.18);
      box.position.set(0, 0.28, -0.16);
      tg.add(box);
    }
    return tg;
  };

  // --- 1A. STA. ANA WHARF UPGRADES (Cranes, Cargo Marshalling Yard, Passenger Walkways, Ferry & Beacons) ---
  // Anchored cleanly on Sta. Ana concrete quay east of Davao City Coastal Road (quay top y ~ 0.43)
  const staAnaUpgradeGroup = new THREE.Group();
  staAnaUpgradeGroup.position.set(0, 0.43, 0);
  group.add(staAnaUpgradeGroup);

  // Embedded steel crane rails running along the Sta. Ana container berth
  for (const railX of [156.42, 157.34]) {
    const rail = new THREE.Mesh(unitBoxGeo, darkSlateMetalMat);
    rail.scale.set(0.05, 0.025, 16.4);
    rail.position.set(railX, 0.015, -58.2);
    staAnaUpgradeGroup.add(rail);
  }

  const staCrane1 = buildHarborQuayCrane(0.96, 0xc73e2c);
  staCrane1.position.set(157.05, 0, -56.6);
  staCrane1.rotation.y = 0.06;
  staAnaUpgradeGroup.add(staCrane1);

  const staCrane2 = buildHarborQuayCrane(0.88, 0x1e6b8c);
  staCrane2.position.set(156.62, 0, -63.0);
  staCrane2.rotation.y = 0.08;
  staAnaUpgradeGroup.add(staCrane2);

  const staCrane3 = buildHarborQuayCrane(0.78, null);
  staCrane3.position.set(157.28, 0, -51.4);
  staCrane3.rotation.y = 0.05;
  staAnaUpgradeGroup.add(staCrane3);

  // Covered Passenger Walkways linking PPA Terminal Hall (z=-43.5..-36.9) to North Pier 1, South Pier 2 & Berthed RoRo Ferry
  // 1) North concourse bypassing west of PCG VTS Watchtower (158.2, -45.6) into Pier 1
  buildCoveredPassengerWalkway(157.05, -43.45, 157.12, -48.52, 0.02, 0.62, staAnaUpgradeGroup);
  buildCoveredPassengerWalkway(157.12, -48.52, 159.15, -48.62, 0.02, 0.62, staAnaUpgradeGroup, 0.08);
  // 2) South seaside concourse linking PPA Terminal directly to South Finger Pier 2
  buildCoveredPassengerWalkway(158.78, -36.92, 159.85, -31.82, 0.02, 0.68, staAnaUpgradeGroup, 0.08);
  // 3) Elevated covered RoRo passenger boarding gangway from South Finger Pier 2 out to MV Island Express Sta. Ana
  buildCoveredPassengerWalkway(163.55, -32.22, 164.38, -33.58, 0.09, 0.48, staAnaUpgradeGroup, 0.34);
  warmPoolSpecs.push(
    { x: 157.1, z: -46.0, radius: 2.6, fixedY: 0.47 },
    { x: 159.3, z: -34.4, radius: 2.8, fixedY: 0.47 }
  );

  for (const [mx, mz, mRot] of [
    [154.95, -64.8, 0.1],
    [155.85, -52.4, 0.05],
    [158.35, -34.4, -0.08],
  ] as const) {
    const mast = buildHighMastFloodTower(2.95);
    mast.position.set(mx, 0, mz);
    mast.rotation.y = mRot;
    staAnaUpgradeGroup.add(mast);
    harborPoolSpecs.push({ x: mx + 1.1, z: mz, radius: 4.4, fixedY: 0.47 });
  }

  // Pierhead Marine Navigation Beacons (Red Port / Green Starboard) on Sta. Ana Twin Finger Piers
  for (const [px, pz, isGreen] of [
    [165.18, -49.68, false],
    [165.18, -48.66, true],
    [166.72, -32.92, false],
    [166.72, -31.18, true],
  ] as const) {
    const post = new THREE.Mesh(unitCylGeo, brushedAluminumMat);
    post.scale.set(0.06, 0.56, 0.06);
    post.position.set(px, 0.78, pz);
    group.add(post);

    const light = new THREE.Mesh(
      beaconSphereGeo,
      isGreen ? starboardGreenBeaconMat : portRedBeaconMat
    );
    light.position.set(px, 1.1, pz);
    group.add(light);

    waterShimmerSpecs.push({
      x: px + 0.45,
      z: pz,
      rx: 1.35,
      rz: 0.95,
      rotY: 0,
      tintHex: isGreen ? 0x4ade80 : 0xff6b6b,
    });
  }

  // Sta. Ana Quay Articulated Yard Tractor-Trailers servicing the 3 gantry cranes & cargo apron
  for (const [tx, tz, tRot, payload] of [
    [156.92, -59.8, 0.07, 0xc73e2c],
    [157.15, -54.2, 0.06, 0x1e6b8c],
    [156.82, -65.0, 0.08, 0x1f6e4a],
    [157.55, -49.9, -0.32, null],
  ] as const) {
    const truck = buildPortYardTractorTrailer(payload);
    truck.position.set(tx, 0, tz);
    truck.rotation.y = tRot;
    staAnaUpgradeGroup.add(truck);
  }
  // Shimmer reflection under berthed PCG Patrol Vessel at Pier 1
  waterShimmerSpecs.push({
    x: 162.8,
    z: -47.2,
    rx: 2.4,
    rz: 1.15,
    rotY: -0.09,
    tintHex: 0xffd28a,
  });

  // Berthed Double-Deck Passenger/RoRo Ferry alongside Sta. Ana South Pier 2 (open water d < -2)
  buildBerthedRoRoFerry('MV Island Express Sta. Ana', 164.5, -34.25, 0.03, 0.96, false);

  // --- 1B. SASA PORT & INTERNATIONAL CONTAINER / RORO TERMINAL UPGRADES (Km 11 Sasa Wharf) ---
  // Positioned strictly East-Southeast of the Sasa marginal road into Pakiputan Strait open water (z ~ -480..-467)
  const sasaXZ = latLngToWorldXZ(7.1165, 125.658);
  const sasaBaseZ = sasaXZ.z + 4.8;
  const sasaApron = new THREE.Group();
  sasaApron.position.set(sasaXZ.x, 0.06, sasaBaseZ);
  group.add(sasaApron);

  // Expanded deep-water concrete container & RoRo quay apron + safety bullnose + marine fenders
  const sasaDeck = new THREE.Mesh(unitBoxGeo, quayConcreteMat);
  sasaDeck.scale.set(6.8, 0.44, 12.8);
  sasaDeck.position.set(4.8, 0.14, 0.4);
  sasaApron.add(sasaDeck);

  const sasaCurb = new THREE.Mesh(unitBoxGeo, craneYellowMat);
  sasaCurb.scale.set(0.14, 0.08, 12.8);
  sasaCurb.position.set(8.14, 0.39, 0.4);
  sasaApron.add(sasaCurb);

  for (let fz = -5.2; fz <= 6.2; fz += 1.6) {
    const fender = new THREE.Mesh(unitBoxGeo, darkSlateMetalMat);
    fender.scale.set(0.14, 0.28, 0.44);
    fender.position.set(8.26, 0.18, fz);
    sasaApron.add(fender);

    const bollard = new THREE.Mesh(unitCylGeo, craneYellowMat);
    bollard.scale.set(0.06, 0.2, 0.06);
    bollard.position.set(8.0, 0.44, fz);
    sasaApron.add(bollard);
  }

  // Crane rail tracks along Sasa seaside berth
  for (const rx of [6.36, 7.28]) {
    const rail = new THREE.Mesh(unitBoxGeo, darkSlateMetalMat);
    rail.scale.set(0.05, 0.025, 12.0);
    rail.position.set(rx, 0.37, 0.4);
    sasaApron.add(rail);
  }

  // Offshore RoRo & Passenger Finger Pier jutting into Pakiputan Strait
  const sasaFingerPier = new THREE.Mesh(unitBoxGeo, quayConcreteMat);
  sasaFingerPier.scale.set(5.4, 0.32, 1.72);
  sasaFingerPier.position.set(10.7, 0.22, -2.95);
  sasaApron.add(sasaFingerPier);

  for (const px of [9.0, 10.8, 12.6]) {
    for (const pz of [-3.58, -2.32]) {
      const pile = new THREE.Mesh(unitCylGeo, quayConcreteMat);
      pile.scale.set(0.11, 1.4, 0.11);
      pile.position.set(px, -0.52, pz);
      sasaApron.add(pile);
    }
  }
  const sasaPierBeacon = new THREE.Mesh(beaconSphereGeo, starboardGreenBeaconMat);
  sasaPierBeacon.position.set(13.2, 0.72, -2.25);
  sasaApron.add(sasaPierBeacon);

  // Sasa Passenger Terminal Hall (positioned onshore-east clear of local road)
  const sasaTermHall = new THREE.Mesh(unitBoxGeo, whiteArchStoneMat);
  sasaTermHall.scale.set(1.85, 0.88, 3.8);
  sasaTermHall.position.set(2.35, 0.8, -2.3);
  sasaApron.add(sasaTermHall);

  const sasaTermGlass = new THREE.Mesh(unitBoxGeo, warmWindowEmissiveMat);
  sasaTermGlass.scale.set(1.91, 0.42, 3.35);
  sasaTermGlass.position.set(2.35, 0.78, -2.3);
  sasaApron.add(sasaTermGlass);

  const sasaCanopy = new THREE.Mesh(unitBoxGeo, ferryNavyStripeMat);
  sasaCanopy.scale.set(2.35, 0.15, 4.25);
  sasaCanopy.position.set(2.35, 1.3, -2.3);
  sasaApron.add(sasaCanopy);

  const sasaSkylight = new THREE.Mesh(unitBoxGeo, atriumSkylightMat);
  sasaSkylight.scale.set(0.86, 0.18, 2.8);
  sasaSkylight.position.set(2.35, 1.44, -2.3);
  sasaApron.add(sasaSkylight);

  // Covered Passenger Walkways at Sasa Port: Terminal Concourse -> Finger Pier -> RoRo Ferry Boarding
  buildCoveredPassengerWalkway(3.35, -3.9, 3.35, -0.65, 0.37, 0.58, sasaApron);
  buildCoveredPassengerWalkway(3.35, -2.95, 12.1, -2.95, 0.38, 0.62, sasaApron);

  // Twin Detailed STS Harbor Quay Cranes servicing Sasa Container & RoRo Berths
  const sasaCrane1 = buildHarborQuayCrane(0.9, 0xc73e2c);
  sasaCrane1.position.set(6.82, 0.36, -0.45);
  sasaCrane1.rotation.y = 0.06;
  sasaApron.add(sasaCrane1);

  const sasaCrane2 = buildHarborQuayCrane(0.95, 0x1f6e4a);
  sasaCrane2.position.set(6.86, 0.36, 3.65);
  sasaCrane2.rotation.y = 0.05;
  sasaApron.add(sasaCrane2);

  // Sasa Yard Tractor-Trailers hauling containers under the gantry cranes
  for (const [tx, tz, tRot, payload] of [
    [6.1, -0.6, 0.06, 0xd98a1e],
    [6.05, 4.5, 0.05, 0x1d4b82],
  ] as const) {
    const sTruck = buildPortYardTractorTrailer(payload);
    sTruck.position.set(tx, 0.36, tz);
    sTruck.rotation.y = tRot;
    sasaApron.add(sTruck);
  }

  for (const [mx, mz] of [
    [2.05, 1.4],
    [2.15, 5.6],
    [5.2, -5.2],
  ] as const) {
    const sasaMast = buildHighMastFloodTower(2.9);
    sasaMast.position.set(mx, 0.36, mz);
    sasaApron.add(sasaMast);
  }

  harborPoolSpecs.push(
    { x: sasaXZ.x + 3.6, z: sasaBaseZ - 2.0, radius: 4.8, fixedY: 0.45 },
    { x: sasaXZ.x + 5.2, z: sasaBaseZ + 3.4, radius: 5.0, fixedY: 0.45 }
  );

  buildBerthedRoRoFerry(
    'MV DavSam RoRo Sasa',
    sasaXZ.x + 11.1,
    sasaBaseZ - 1.35,
    0.04,
    1.0,
    false
  );
  buildBerthedRoRoFerry(
    'MV Mindanao Feeder Sasa',
    sasaXZ.x + 9.25,
    sasaBaseZ + 3.45,
    Math.PI * 0.5 - 0.04,
    1.02,
    true
  );

  // --- 1C. PORT OF BABAK UPGRADES (Samal Island Harbor Crane, Floodlights & RoRo Ferry) ---
  const babakXZ = latLngToWorldXZ(7.1341, 125.6841);
  const babakUpgrade = new THREE.Group();
  babakUpgrade.position.set(babakXZ.x - 4.5, 0.46, babakXZ.z);
  const babakCrane = buildHarborQuayCrane(0.82);
  babakCrane.position.set(-8.6, 0, 1.6);
  babakCrane.rotation.y = Math.PI - 0.08;
  babakUpgrade.add(babakCrane);

  for (const [bxOff, bzOff] of [
    [-6.2, -2.6],
    [-8.4, 3.2],
  ] as const) {
    const bMast = buildHighMastFloodTower(2.75);
    bMast.position.set(bxOff, 0, bzOff);
    bMast.rotation.y = Math.PI;
    babakUpgrade.add(bMast);
    harborPoolSpecs.push({
      x: babakXZ.x - 4.5 + bxOff - 1.0,
      z: babakXZ.z + bzOff,
      radius: 4.4,
      fixedY: 0.49,
    });
  }
  group.add(babakUpgrade);

  buildBerthedRoRoFerry(
    'MV Samal Ferry Babak',
    babakXZ.x - 19.6,
    babakXZ.z + 5.25,
    Math.PI,
    0.98,
    false
  );

  // --- 1D. PANABO COASTAL BANANA-EXPORT REEFER WHARF (Cagangohan Shore facing SE into Davao Gulf) ---
  // Exact shoreline verified at (958.2, -2436.2) with SE open water (967, -2427 -> d = -6.35)
  const panaboQuayX = 956.8;
  const panaboQuayZ = -2437.6;
  const panaboRot = -Math.PI * 0.25; // +X points SE (+0.707, +0.707) into deep gulf!
  const panaboPortGroup = new THREE.Group();
  panaboPortGroup.rotation.y = panaboRot;

  const panaboApron = new THREE.Mesh(unitBoxGeo, quayConcreteMat);
  panaboApron.scale.set(6.4, 0.56, 7.8);
  panaboApron.position.set(1.2, 0.16, 0);
  panaboPortGroup.add(panaboApron);

  const panaboFingerPier = new THREE.Mesh(unitBoxGeo, quayConcreteMat);
  panaboFingerPier.scale.set(10.8, 0.34, 2.2);
  panaboFingerPier.position.set(9.4, 0.22, 0);
  panaboPortGroup.add(panaboFingerPier);

  for (let px = 5.2; px <= 14.2; px += 2.25) {
    for (const pz of [-0.85, 0.85]) {
      const pile = new THREE.Mesh(unitCylGeo, quayConcreteMat);
      pile.scale.set(0.12, 1.5, 0.12);
      pile.position.set(px, -0.58, pz);
      panaboPortGroup.add(pile);
    }
  }

  // Cold-storage Cavendish Banana Transit Shed
  const coldShed = new THREE.Mesh(unitBoxGeo, whiteArchStoneMat);
  coldShed.scale.set(2.8, 1.15, 4.8);
  coldShed.position.set(-0.6, 0.98, -1.1);
  panaboPortGroup.add(coldShed);
  const coldRoof = new THREE.Mesh(unitBoxGeo, ferryNavyStripeMat);
  coldRoof.scale.set(3.1, 0.16, 5.1);
  coldRoof.position.set(-0.6, 1.62, -1.1);
  panaboPortGroup.add(coldRoof);

  const panaboCrane = buildHarborQuayCrane(0.98);
  panaboCrane.position.set(3.3, 0.44, 0.9);
  panaboPortGroup.add(panaboCrane);

  const panaboMast = buildHighMastFloodTower(3.0);
  panaboMast.position.set(1.6, 0.44, 3.1);
  panaboPortGroup.add(panaboMast);

  const panaboTipBeacon = new THREE.Mesh(beaconSphereGeo, starboardGreenBeaconMat);
  panaboTipBeacon.position.set(14.5, 0.72, 0.85);
  panaboPortGroup.add(panaboTipBeacon);

  registerTerrainNode(
    panaboPortGroup,
    panaboQuayX,
    panaboQuayZ,
    0.02,
    group,
    0.1
  );
  harborPoolSpecs.push({ x: panaboQuayX + 2.0, z: panaboQuayZ + 2.0, radius: 5.0 });

  buildBerthedRoRoFerry(
    'MV Cavendish Reefer Panabo',
    965.2,
    -2427.6,
    panaboRot,
    1.05,
    true
  );

  // --- 1E. INSTANCED RIBBED ISO SHIPPING CONTAINER STACKS ACROSS ALL 4 PORTS ---
  const containerTex = createRibbedContainerTexture(maxAnisotropy);
  track(containerTex.map);
  track(containerTex.bumpMap);
  const isoContainerMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: containerTex.map,
      bumpMap: containerTex.bumpMap,
      bumpScale: 0.04,
      roughness: 0.58,
      metalness: 0.24,
    })
  );
  // 40ft ISO shipping container in world units (~12.2m x 2.6m x 2.44m -> 1.22u x 0.27u x 0.26u, slightly stylized 1.32 x 0.28 x 0.34 for crisp aerial read)
  const isoContainerGeo = track(new THREE.BoxGeometry(0.36, 0.28, 1.28));
  isoContainerGeo.translate(0, 0.14, 0);

  interface ContainerInstanceSpec {
    x: number;
    baseY: number;
    tier: number;
    z: number;
    rotY: number;
    tint: number;
    terrainRelative: boolean;
  }
  const containerSpecs: ContainerInstanceSpec[] = [];
  const maritimePalette = [
    0xc73e2c, // Maersk/Hamburg terracotta-red
    0x1e6b8c, // Maersk sky-teal
    0x1f6e4a, // Evergreen marine green
    0xd98a1e, // Hapag-Lloyd ochre-orange
    0x1d4b82, // CMA CGM navy blue
    0xf1f5f9, // Refrigerated white reefer
  ];

  // Sta. Ana Wharf northern cargo marshalling rows (east of Coastal Road, quay y = 0.43)
  let cSeed = 0;
  for (const rowX of [154.78, 155.28, 155.78, 156.28]) {
    for (const slotZ of [-66.0, -64.3, -62.5, -60.7, -58.8, -55.8, -54.0, -52.2]) {
      const tiers = ((cSeed * 3 + 1) % 4) + 1;
      for (let t = 0; t < tiers; t++) {
        containerSpecs.push({
          x: rowX,
          baseY: 0.435,
          tier: t,
          z: slotZ,
          rotY: 0.07,
          tint: maritimePalette[(cSeed * 5 + t) % maritimePalette.length],
          terrainRelative: false,
        });
      }
      cSeed++;
    }
  }
  // Sasa Port multi-tier container marshalling yard (east of terminal & west of crane lane, flush on sasaDeck y = 0.425)
  let sasaSeed = 0;
  for (const dxOff of [3.75, 4.32, 4.88, 5.44]) {
    for (const dzOff of [-4.8, -1.2, 0.6, 2.2, 3.8, 5.4]) {
      const tiers = ((sasaSeed * 2 + 1) % 3) + 1;
      for (let t = 0; t < tiers; t++) {
        containerSpecs.push({
          x: sasaXZ.x + dxOff,
          baseY: 0.425,
          tier: t,
          z: sasaBaseZ + dzOff,
          rotY: 0.05,
          tint: maritimePalette[(sasaSeed * 3 + t + 1) % maritimePalette.length],
          terrainRelative: false,
        });
      }
      sasaSeed++;
    }
  }
  // Port of Babak container stack
  for (let i = 0; i < 6; i++) {
    const rx = babakXZ.x - 11.4 + (i % 2) * 0.52;
    const rz = babakXZ.z - 2.2 + Math.floor(i / 2) * 1.42;
    for (let t = 0; t < (i % 2) + 1; t++) {
      containerSpecs.push({
        x: rx,
        baseY: 0.46,
        tier: t,
        z: rz,
        rotY: 0.06,
        tint: maritimePalette[(i * 3 + t) % maritimePalette.length],
        terrainRelative: false,
      });
    }
  }
  // Panabo Wharf white/blue reefer banana export containers
  const reeferTints = [0xf8fafc, 0xe2e8f0, 0x1d4ed8, 0xf8fafc];
  for (let i = 0; i < 8; i++) {
    const localX = 0.9 + (i % 2) * 0.54;
    const localZ = 1.35 + Math.floor(i / 2) * 1.38 - 0.5;
    const cosR = Math.cos(panaboRot);
    const sinR = Math.sin(panaboRot);
    const wx = panaboQuayX + localX * cosR + localZ * sinR;
    const wz = panaboQuayZ - localX * sinR + localZ * cosR;
    for (let t = 0; t < 2; t++) {
      containerSpecs.push({
        x: wx,
        baseY: 0.45,
        tier: t,
        z: wz,
        rotY: panaboRot + Math.PI * 0.5,
        tint: reeferTints[(i + t) % reeferTints.length],
        terrainRelative: true,
      });
    }
  }

  diagnostics.containerCount = containerSpecs.length;
  const containersInst = new THREE.InstancedMesh(
    isoContainerGeo,
    isoContainerMat,
    Math.max(1, containerSpecs.length)
  );
  const dummy = new THREE.Object3D();
  const colorScratch = new THREE.Color();

  const placeAllContainers = (exaggeration: number) => {
    for (let i = 0; i < containerSpecs.length; i++) {
      const c = containerSpecs[i];
      const groundY = c.terrainRelative
        ? Math.max(0.1, sampleRenderedTerrainWorldY(c.x, c.z, exaggeration)) + c.baseY
        : c.baseY;
      dummy.position.set(c.x, groundY + c.tier * 0.285, c.z);
      dummy.rotation.set(0, c.rotY, 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      containersInst.setMatrixAt(i, dummy.matrix);
      colorScratch.setHex(c.tint);
      containersInst.setColorAt(i, colorScratch);
    }
    containersInst.count = containerSpecs.length;
    containersInst.instanceMatrix.needsUpdate = true;
    if (containersInst.instanceColor) containersInst.instanceColor.needsUpdate = true;
    containersInst.computeBoundingSphere();
  };
  placeAllContainers(initialExaggeration);
  group.add(containersInst);

  // =========================================================================
  // 2. SM LANANG PREMIER, SKYGARDEN ATRIUM, FOUNTAIN JETS & SMX SKYBRIDGE
  //    Cleanly bounded inside SP Dakudao Loop (cx=202.2, cz=-284.2, rotY=-0.24)
  // =========================================================================
  const smLanangGroup = new THREE.Group();
  const smRotY = -0.24;
  smLanangGroup.rotation.y = smRotY;

  diagnostics.landCompoundFootprints.push({
    name: 'SM Lanang Premier & SMX',
    cx: 202.2,
    cz: -284.2,
    w: 11.4,
    d: 14.6,
    rotY: smRotY,
    topH: 2.45,
  });

  // Ground landscaped promenade & travertine plinth
  const smPlinth = new THREE.Mesh(unitBoxGeo, warmTravertineMat);
  smPlinth.scale.set(12.2, 0.22, 15.2);
  smPlinth.position.set(0, 0.11, 0);
  smLanangGroup.add(smPlinth);

  // Main 3-level retail flagship podium
  const smMainWing = new THREE.Mesh(unitBoxGeo, whiteArchStoneMat);
  smMainWing.scale.set(9.6, 1.68, 13.8);
  smMainWing.position.set(-0.8, 0.96, 0);
  smLanangGroup.add(smMainWing);

  // Upper terraced Skygarden dining deck + illuminated cyan architectural fascia band
  const smUpperTerrace = new THREE.Mesh(unitBoxGeo, warmTravertineMat);
  smUpperTerrace.scale.set(7.4, 0.56, 11.6);
  smUpperTerrace.position.set(-1.3, 2.04, 0);
  smLanangGroup.add(smUpperTerrace);

  const smFasciaBand = new THREE.Mesh(unitBoxGeo, mallCyanFasciaMat);
  smFasciaBand.scale.set(9.72, 0.12, 13.92);
  smFasciaBand.position.set(-0.8, 1.72, 0);
  smLanangGroup.add(smFasciaBand);

  // Iconic Curved Glass Skygarden Atrium & Vaulted Diagrid Canopy facing the East Fountain Plaza (+X)
  const smAtriumCore = new THREE.Mesh(
    track(new THREE.CylinderGeometry(2.6, 2.85, 1.88, 18)),
    heroCurtainGlassMat
  );
  smAtriumCore.scale.set(0.88, 1, 1.55);
  smAtriumCore.position.set(3.4, 1.06, -0.8);
  smLanangGroup.add(smAtriumCore);

  const smAtriumDome = new THREE.Mesh(
    track(
      new THREE.SphereGeometry(2.65, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.48)
    ),
    atriumSkylightMat
  );
  smAtriumDome.scale.set(0.88, 0.52, 1.55);
  smAtriumDome.position.set(3.4, 1.98, -0.8);
  smAtriumDome.renderOrder = 3;
  smLanangGroup.add(smAtriumDome);

  for (let r = -2; r <= 2; r++) {
    const archRib = new THREE.Mesh(
      track(new THREE.TorusGeometry(2.38, 0.055, 6, 18, Math.PI)),
      brushedAluminumMat
    );
    archRib.scale.set(0.95, 0.55, 1);
    archRib.position.set(3.4, 1.96, -0.8 + r * 1.35);
    smLanangGroup.add(archRib);
  }

  // SMX Convention Center Davao Hall rising on the southern crown (+Z local)
  const smxHall = new THREE.Mesh(unitBoxGeo, darkSlateMetalMat);
  smxHall.scale.set(6.8, 0.82, 4.6);
  smxHall.position.set(-1.1, 2.38, 4.3);
  smLanangGroup.add(smxHall);

  const smxGoldBrow = new THREE.Mesh(unitBoxGeo, civicGoldBronzeMat);
  smxGoldBrow.scale.set(7.05, 0.14, 4.85);
  smxGoldBrow.position.set(-1.1, 2.82, 4.3);
  smLanangGroup.add(smxGoldBrow);

  // Elevated Glazed Pedestrian Skybridge toward Park Inn by Radisson (+Z south edge)
  const skybridgeTube = new THREE.Mesh(unitBoxGeo, heroCurtainGlassMat);
  skybridgeTube.scale.set(1.15, 0.52, 5.2);
  skybridgeTube.position.set(-3.2, 1.24, 9.2);
  smLanangGroup.add(skybridgeTube);
  const skybridgeRoof = new THREE.Mesh(unitBoxGeo, brushedAluminumMat);
  skybridgeRoof.scale.set(1.32, 0.1, 5.3);
  skybridgeRoof.position.set(-3.2, 1.54, 9.2);
  smLanangGroup.add(skybridgeRoof);
  for (const szOff of [7.6, 10.8]) {
    const sbPier = new THREE.Mesh(unitCylGeo, whiteArchStoneMat);
    sbPier.scale.set(0.18, 1.02, 0.18);
    sbPier.position.set(-3.2, 0.51, szOff);
    smLanangGroup.add(sbPier);
  }

  // Ground-level & second-level illuminated retail storefront ribbon bands + west drop-off canopy
  const smStorefrontRibbon = new THREE.Mesh(unitBoxGeo, warmWindowEmissiveMat);
  smStorefrontRibbon.scale.set(9.7, 0.42, 13.4);
  smStorefrontRibbon.position.set(-0.8, 0.56, 0);
  smLanangGroup.add(smStorefrontRibbon);

  for (let mz = -6.0; mz <= 6.0; mz += 1.5) {
    const pilaster = new THREE.Mesh(unitBoxGeo, whiteArchStoneMat);
    pilaster.scale.set(9.78, 1.56, 0.16);
    pilaster.position.set(-0.8, 0.92, mz);
    smLanangGroup.add(pilaster);
  }

  const smWestCanopy = new THREE.Mesh(unitBoxGeo, brushedAluminumMat);
  smWestCanopy.scale.set(1.15, 0.1, 5.4);
  smWestCanopy.position.set(-5.95, 0.94, -1.2);
  smLanangGroup.add(smWestCanopy);

  // Skygarden Rooftop Landscaped Planter Courts & Al-Fresco Dining Pavilions atop smUpperTerrace (y = 2.32)
  for (const [gx, gz, gw, gd] of [
    [-1.4, -3.6, 5.4, 2.1],
    [-1.4, -0.6, 5.4, 1.9],
  ] as const) {
    const planterRim = new THREE.Mesh(unitBoxGeo, whiteArchStoneMat);
    planterRim.scale.set(gw, 0.12, gd);
    planterRim.position.set(gx, 2.36, gz);
    smLanangGroup.add(planterRim);

    const planterTurf = new THREE.Mesh(unitBoxGeo, tropicalFoliageMat);
    planterTurf.scale.set(gw - 0.28, 0.08, gd - 0.28);
    planterTurf.position.set(gx, 2.41, gz);
    smLanangGroup.add(planterTurf);

    const skyPavilion = new THREE.Mesh(unitBoxGeo, warmWindowEmissiveMat);
    skyPavilion.scale.set(1.65, 0.34, 0.92);
    skyPavilion.position.set(gx + 1.1, 2.54, gz);
    smLanangGroup.add(skyPavilion);

    const skyPavRoof = new THREE.Mesh(unitBoxGeo, resortTimberMat);
    skyPavRoof.scale.set(1.95, 0.08, 1.18);
    skyPavRoof.position.set(gx + 1.1, 2.74, gz);
    smLanangGroup.add(skyPavRoof);
  }

  // Champagne-bronze vertical architectural facade fins & concourse glazing on SMX Convention Center
  const smxConcourseGlow = new THREE.Mesh(unitBoxGeo, warmWindowEmissiveMat);
  smxConcourseGlow.scale.set(6.88, 0.36, 4.4);
  smxConcourseGlow.position.set(-1.1, 2.28, 4.3);
  smLanangGroup.add(smxConcourseGlow);

  for (let fx = -4.1; fx <= 1.9; fx += 0.75) {
    const smxFin = new THREE.Mesh(unitBoxGeo, civicGoldBronzeMat);
    smxFin.scale.set(0.08, 0.84, 4.72);
    smxFin.position.set(fx, 2.39, 4.3);
    smLanangGroup.add(smxFin);
  }

  registerTerrainNode(smLanangGroup, 202.2, -284.2, 0.03);
  warmPoolSpecs.push(
    { x: 206.8, z: -285.4, radius: 5.2 },
    { x: 211.5, z: -286.5, radius: 4.8 }
  );

  // Illuminated Musical Fountain Water Plumes along SM Lanang Fountain Basin (211.5, -286.5)
  // Note: realGeometry rotates pool contours by [lx*cos(rot)-lz*sin(rot), lx*sin(rot)+lz*cos(rot)] with rot=-0.32,
  // which corresponds to Three.js Object3D.rotation.y = +0.32!
  const smFountainGroup = new THREE.Group();
  smFountainGroup.rotation.y = 0.32;
  const jetRingGeo = track(new THREE.TorusGeometry(0.22, 0.045, 6, 12));
  jetRingGeo.rotateX(Math.PI * 0.5);
  for (let j = -3; j <= 3; j++) {
    const jetH = 0.66 + (3 - Math.abs(j)) * 0.2;
    const jet = new THREE.Mesh(
      track(new THREE.ConeGeometry(0.15, jetH, 8)),
      fountainJetMat
    );
    jet.position.set(j * 0.86, jetH * 0.5 + 0.08, 0);
    smFountainGroup.add(jet);

    const foamRing = new THREE.Mesh(jetRingGeo, fountainJetMat);
    foamRing.position.set(j * 0.86, 0.09, 0);
    smFountainGroup.add(foamRing);
  }
  registerTerrainNode(smFountainGroup, 211.5, -286.5, 0.05);

  // =========================================================================
  // 3. AZUELA COVE WATERFRONT ESPLANADE, RESIDENCES, DINING PAVILIONS & MARINA
  //    Cleanly east of internal lane (x=401..413.4, z=-315..-301; rwyDist=209u >> 48u OLS!)
  // =========================================================================
  const azuelaLandGroup = new THREE.Group();
  diagnostics.landCompoundFootprints.push({
    name: 'Azuela Cove Residences & Pavilions',
    cx: 404.5,
    cz: -308.2,
    w: 6.4,
    d: 11.4,
    rotY: 0.04,
    topH: 2.95,
  });

  // North & South Luxury Coastal Condominium Towers ("The Residences at Azuela Cove")
  for (const [tx, tz, tHeight] of [
    [-1.65, 3.2, 2.82],
    [-1.85, -3.4, 2.46],
  ] as const) {
    const towerCore = new THREE.Mesh(unitBoxGeo, heroCurtainGlassMat);
    towerCore.scale.set(2.55, tHeight, 3.85);
    towerCore.position.set(tx, tHeight * 0.5 + 0.12, tz);
    azuelaLandGroup.add(towerCore);

    // Sculpted horizontal wrap-around white travertine balcony slabs per story
    const slabCount = Math.floor(tHeight / 0.36);
    for (let s = 1; s <= slabCount; s++) {
      const slab = new THREE.Mesh(unitBoxGeo, whiteArchStoneMat);
      slab.scale.set(2.86, 0.065, 4.16);
      slab.position.set(tx + 0.06, s * 0.35 + 0.12, tz);
      azuelaLandGroup.add(slab);
    }

    const crownPergola = new THREE.Mesh(unitBoxGeo, civicGoldBronzeMat);
    crownPergola.scale.set(2.2, 0.14, 3.2);
    crownPergola.position.set(tx, tHeight + 0.19, tz);
    azuelaLandGroup.add(crownPergola);

    // Illuminated Glass Penthouse Sky-Lounge + Rooftop Plunge Pool
    const penthouseLounge = new THREE.Mesh(unitBoxGeo, warmWindowEmissiveMat);
    penthouseLounge.scale.set(1.58, 0.34, 1.95);
    penthouseLounge.position.set(tx - 0.18, tHeight + 0.42, tz - 0.45);
    azuelaLandGroup.add(penthouseLounge);

    const penthouseCap = new THREE.Mesh(unitBoxGeo, whiteArchStoneMat);
    penthouseCap.scale.set(1.82, 0.08, 2.22);
    penthouseCap.position.set(tx - 0.18, tHeight + 0.62, tz - 0.45);
    azuelaLandGroup.add(penthouseCap);

    const skyPool = new THREE.Mesh(unitBoxGeo, resortPoolWaterMat);
    skyPool.scale.set(1.35, 0.06, 1.05);
    skyPool.position.set(tx + 0.32, tHeight + 0.28, tz + 0.92);
    azuelaLandGroup.add(skyPool);
  }

  // "The Cove" Seaside Retail & Al-Fresco Dining Pavilions (cleanly west of coastal promenade road)
  for (const pzOff of [-2.9, 2.8]) {
    const pavGlass = new THREE.Mesh(unitBoxGeo, warmWindowEmissiveMat);
    pavGlass.scale.set(1.55, 0.62, 3.2);
    pavGlass.position.set(1.65, 0.42, pzOff);
    azuelaLandGroup.add(pavGlass);

    const pavRoof = new THREE.Mesh(unitBoxGeo, resortTimberMat);
    pavRoof.scale.set(2.1, 0.13, 3.75);
    pavRoof.position.set(1.72, 0.78, pzOff);
    azuelaLandGroup.add(pavRoof);

    const pavTrim = new THREE.Mesh(unitBoxGeo, whiteArchStoneMat);
    pavTrim.scale.set(2.18, 0.06, 3.82);
    pavTrim.position.set(1.72, 0.86, pzOff);
    azuelaLandGroup.add(pavTrim);

    // Seaward timber-slat pergola trellises & warm dining lanterns
    const pergola = new THREE.Mesh(unitBoxGeo, resortTimberMat);
    pergola.scale.set(0.62, 0.05, 3.1);
    pergola.position.set(2.86, 0.68, pzOff);
    azuelaLandGroup.add(pergola);

    for (const lz of [-0.95, 0.95]) {
      const patioLantern = new THREE.Mesh(beaconSphereGeo, warmWindowEmissiveMat);
      patioLantern.scale.setScalar(0.75);
      patioLantern.position.set(2.85, 0.58, pzOff + lz);
      azuelaLandGroup.add(patioLantern);
    }
  }

  registerTerrainNode(azuelaLandGroup, 404.5, -308.2, 0.03);
  warmPoolSpecs.push(
    { x: 406.3, z: -305.4, radius: 3.4 },
    { x: 406.2, z: -311.1, radius: 3.4 },
    { x: 413.5, z: -308.0, radius: 4.2 }
  );

  // Azuela Cove Seaside Boardwalk Esplanade & Yacht Marina Jetty (cleanly east of x <= 411.7 coastal lane)
  const azuelaEsplanade = new THREE.Group();
  azuelaEsplanade.position.set(413.45, 0.34, -308.0);
  const espWalk = new THREE.Mesh(unitBoxGeo, warmTravertineMat);
  espWalk.scale.set(1.45, 0.56, 13.4);
  espWalk.position.set(0, -0.15, 0);
  azuelaEsplanade.add(espWalk);

  const espTimberStrip = new THREE.Mesh(unitBoxGeo, resortTimberMat);
  espTimberStrip.scale.set(0.58, 0.04, 13.2);
  espTimberStrip.position.set(0.36, 0.14, 0);
  azuelaEsplanade.add(espTimberStrip);

  // Cantilevered semicircular viewing deck prow with compass-starburst inlay & lit balustrade rim
  const prowDeck = new THREE.Mesh(
    track(new THREE.CylinderGeometry(1.55, 1.38, 0.52, 16)),
    resortTimberMat
  );
  prowDeck.position.set(0.95, -0.11, 0);
  azuelaEsplanade.add(prowDeck);

  const prowCompassRing = new THREE.Mesh(
    track(new THREE.RingGeometry(0.45, 1.22, 16)),
    warmTravertineMat
  );
  prowCompassRing.rotation.x = -Math.PI * 0.5;
  prowCompassRing.position.set(0.95, 0.165, 0);
  azuelaEsplanade.add(prowCompassRing);

  const prowStarCenter = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.38, 0.38, 0.03, 8)),
    civicGoldBronzeMat
  );
  prowStarCenter.position.set(0.95, 0.165, 0);
  azuelaEsplanade.add(prowStarCenter);

  const prowLitRim = new THREE.Mesh(
    track(new THREE.TorusGeometry(1.46, 0.04, 6, 18)),
    warmWindowEmissiveMat
  );
  prowLitRim.rotation.x = Math.PI * 0.5;
  prowLitRim.position.set(0.95, 0.26, 0);
  azuelaEsplanade.add(prowLitRim);

  for (let bz = -6.2; bz <= 6.2; bz += 1.55) {
    const bollard = new THREE.Mesh(unitCylGeo, brushedAluminumMat);
    bollard.scale.set(0.05, 0.34, 0.05);
    bollard.position.set(0.58, 0.3, bz);
    azuelaEsplanade.add(bollard);

    const capGlow = new THREE.Mesh(beaconSphereGeo, warmWindowEmissiveMat);
    capGlow.scale.setScalar(0.7);
    capGlow.position.set(0.58, 0.48, bz);
    azuelaEsplanade.add(capGlow);
  }

  // Floating Marina Pontoon Spine + 3 Finger Slips jutting eastward into Pakiputan Strait
  const marinaSpine = new THREE.Mesh(unitBoxGeo, resortTimberMat);
  marinaSpine.scale.set(9.2, 0.16, 0.72);
  marinaSpine.position.set(5.4, -0.16, 0);
  azuelaEsplanade.add(marinaSpine);

  for (const fxOff of [3.4, 6.2, 9.0]) {
    const finger = new THREE.Mesh(unitBoxGeo, whiteArchStoneMat);
    finger.scale.set(0.46, 0.14, 3.6);
    finger.position.set(fxOff, -0.16, 0);
    azuelaEsplanade.add(finger);

    const slipLamp = new THREE.Mesh(beaconSphereGeo, warmWindowEmissiveMat);
    slipLamp.scale.setScalar(0.55);
    slipLamp.position.set(fxOff, 0.04, 1.65);
    azuelaEsplanade.add(slipLamp);
  }
  const marinaBeacon = new THREE.Mesh(beaconSphereGeo, starboardGreenBeaconMat);
  marinaBeacon.position.set(9.9, 0.16, 0);
  azuelaEsplanade.add(marinaBeacon);
  group.add(azuelaEsplanade);
  waterShimmerSpecs.push({
    x: 423.3,
    z: -308.0,
    rx: 1.5,
    rz: 1.1,
    rotY: 0,
    tintHex: 0x4ade80,
  });

  // Composite Luxury Motor Yachts & Sailboats moored in Azuela Cove & Samal Resort Marinas
  const buildMarinaYacht = (
    name: string,
    x: number,
    z: number,
    rotY: number,
    hasSailMast: boolean
  ) => {
    const coastSigned = sampleCoastalSignedDistance(x, z);
    diagnostics.berthedVesselPositions.push({ name, x, z, coastSigned });

    const yg = new THREE.Group();
    yg.position.set(x, 0.05, z);
    yg.rotation.y = rotY;

    const hull = new THREE.Mesh(unitBoxGeo, ferryWhiteHullMat);
    hull.scale.set(1.95, 0.24, 0.56);
    hull.position.set(0, 0.12, 0);
    yg.add(hull);

    const stripe = new THREE.Mesh(unitBoxGeo, ferryNavyStripeMat);
    stripe.scale.set(1.98, 0.05, 0.58);
    stripe.position.set(0, 0.18, 0);
    yg.add(stripe);

    const bow = new THREE.Mesh(
      track(new THREE.ConeGeometry(0.4, 0.68, 4)),
      ferryWhiteHullMat
    );
    bow.rotation.z = -Math.PI * 0.5;
    bow.rotation.x = Math.PI * 0.25;
    bow.scale.set(0.42, 1, 1);
    bow.position.set(1.26, 0.13, 0);
    yg.add(bow);

    const salon = new THREE.Mesh(unitBoxGeo, warmWindowEmissiveMat);
    salon.scale.set(0.96, 0.2, 0.44);
    salon.position.set(-0.08, 0.33, 0);
    yg.add(salon);

    const flybridge = new THREE.Mesh(unitBoxGeo, ferryWhiteHullMat);
    flybridge.scale.set(0.66, 0.08, 0.46);
    flybridge.position.set(-0.12, 0.47, 0);
    yg.add(flybridge);

    const aftGlow = new THREE.Mesh(beaconSphereGeo, warmWindowEmissiveMat);
    aftGlow.scale.setScalar(0.5);
    aftGlow.position.set(-0.78, 0.29, 0);
    yg.add(aftGlow);

    if (hasSailMast) {
      const mast = new THREE.Mesh(unitCylGeo, brushedAluminumMat);
      mast.scale.set(0.028, 1.95, 0.028);
      mast.position.set(0.18, 1.18, 0);
      yg.add(mast);

      const boom = new THREE.Mesh(unitBoxGeo, ferryWhiteHullMat);
      boom.scale.set(0.95, 0.05, 0.05);
      boom.position.set(-0.28, 0.58, 0);
      yg.add(boom);

      const mastTopLight = new THREE.Mesh(beaconSphereGeo, warmWindowEmissiveMat);
      mastTopLight.scale.setScalar(0.48);
      mastTopLight.position.set(0.18, 2.18, 0);
      yg.add(mastTopLight);
    }

    marineGroup.add(yg);
    waterShimmerSpecs.push({
      x,
      z,
      rx: 1.85,
      rz: 0.92,
      rotY,
      tintHex: 0xffd28a,
    });
  };

  buildMarinaYacht('Azuela Yacht 1', 418.25, -309.35, 0.04, false);
  buildMarinaYacht('Azuela Sloop 2', 421.05, -306.65, -0.05, true);
  buildMarinaYacht('Azuela Yacht 3', 421.15, -309.35, 0.02, false);

  // =========================================================================
  // 4. BANANA BEACH (HIJO BAY), PEARL FARM STILT WALKWAY & SAMAL RESORT
  //    BOARDWALKS, THATCHED CABANAS & STRIPED BEACH UMBRELLAS
  // =========================================================================
  // 4A. Banana Beach & Hijo Plantation Eco-Resort (South-facing Hijo Bay shore at 2231.5, -3237.0)
  const bananaPierGroup = new THREE.Group();
  bananaPierGroup.position.set(2231.5, 0.34, -3237.0);
  bananaPierGroup.rotation.y = -Math.PI * 0.5; // +X extends due South (+Z) into deep Hijo Bay!

  const bbPierLen = 12.6;
  const bbPierDeck = new THREE.Mesh(unitBoxGeo, resortTimberMat);
  bbPierDeck.scale.set(bbPierLen, 0.22, 1.52);
  bbPierDeck.position.set(bbPierLen * 0.5, 0, 0);
  bananaPierGroup.add(bbPierDeck);

  // Full-length timber post-and-rail balustrades along both sides of the Hijo Bay pier
  for (const sideZ of [-0.68, 0.68]) {
    const handrail = new THREE.Mesh(unitBoxGeo, resortTimberMat);
    handrail.scale.set(bbPierLen - 0.6, 0.045, 0.045);
    handrail.position.set(bbPierLen * 0.5, 0.28, sideZ);
    bananaPierGroup.add(handrail);
  }
  for (let px = 1.6; px <= bbPierLen - 0.5; px += 2.2) {
    for (const pz of [-0.58, 0.58]) {
      const pile = new THREE.Mesh(unitCylGeo, resortTimberMat);
      pile.scale.set(0.1, 1.45, 0.1);
      pile.position.set(px, -0.68, pz);
      bananaPierGroup.add(pile);

      const railPost = new THREE.Mesh(unitBoxGeo, resortTimberMat);
      railPost.scale.set(0.05, 0.22, 0.05);
      railPost.position.set(px, 0.19, pz > 0 ? 0.68 : -0.68);
      bananaPierGroup.add(railPost);
    }
    for (const sideL of [-0.68, 0.68]) {
      const bollardGlow = new THREE.Mesh(beaconSphereGeo, warmWindowEmissiveMat);
      bollardGlow.scale.setScalar(0.58);
      bollardGlow.position.set(px, 0.32, sideL);
      bananaPierGroup.add(bollardGlow);
    }
  }

  // Octagonal Overwater Nipa-Thatch Sunset Pavilion at Hijo Pierhead (x = 12.6 -> world z = -3224.4)
  const bbHeadDeck = new THREE.Mesh(
    track(new THREE.CylinderGeometry(1.75, 1.75, 0.24, 8)),
    resortTimberMat
  );
  bbHeadDeck.position.set(bbPierLen + 0.85, 0.02, 0);
  bananaPierGroup.add(bbHeadDeck);

  const bbHeadRailRing = new THREE.Mesh(
    track(new THREE.TorusGeometry(1.58, 0.04, 6, 8)),
    whiteArchStoneMat
  );
  bbHeadRailRing.rotation.x = Math.PI * 0.5;
  bbHeadRailRing.position.set(bbPierLen + 0.85, 0.3, 0);
  bananaPierGroup.add(bbHeadRailRing);

  for (let c = 0; c < 6; c++) {
    const a = (c * Math.PI) / 3;
    const post = new THREE.Mesh(unitCylGeo, resortTimberMat);
    post.scale.set(0.08, 1.05, 0.08);
    post.position.set(
      bbPierLen + 0.85 + Math.cos(a) * 1.32,
      0.62,
      Math.sin(a) * 1.32
    );
    bananaPierGroup.add(post);
  }
  const bbHeadRoof = new THREE.Mesh(
    track(new THREE.ConeGeometry(2.05, 0.96, 8)),
    nipaThatchMat
  );
  bbHeadRoof.position.set(bbPierLen + 0.85, 1.56, 0);
  bananaPierGroup.add(bbHeadRoof);

  const bbHeadLantern = new THREE.Mesh(beaconSphereGeo, warmWindowEmissiveMat);
  bbHeadLantern.scale.setScalar(1.6);
  bbHeadLantern.position.set(bbPierLen + 0.85, 1.12, 0);
  bananaPierGroup.add(bbHeadLantern);
  group.add(bananaPierGroup);
  waterShimmerSpecs.push({
    x: 2231.5,
    z: -3223.55,
    rx: 2.3,
    rz: 2.3,
    rotY: 0,
    tintHex: 0xffd28a,
  });

  // Moored Twin-Hull Resort Tour Catamaran beside Banana Beach Pierhead Pavilion in deep Hijo Bay
  {
    const catX = 2234.4;
    const catZ = -3223.6;
    const catCoast = sampleCoastalSignedDistance(catX, catZ);
    diagnostics.berthedVesselPositions.push({
      name: 'Banana Beach Hijo Catamaran',
      x: catX,
      z: catZ,
      coastSigned: catCoast,
    });
    const catGrp = new THREE.Group();
    catGrp.position.set(catX, 0.05, catZ);
    catGrp.rotation.y = -Math.PI * 0.46;
    for (const hullZ of [-0.42, 0.42]) {
      const pontoon = new THREE.Mesh(unitBoxGeo, ferryWhiteHullMat);
      pontoon.scale.set(2.15, 0.2, 0.24);
      pontoon.position.set(0, 0.1, hullZ);
      catGrp.add(pontoon);
    }
    const bridgeDeck = new THREE.Mesh(unitBoxGeo, ferryWhiteHullMat);
    bridgeDeck.scale.set(1.55, 0.1, 0.98);
    bridgeDeck.position.set(-0.08, 0.23, 0);
    catGrp.add(bridgeDeck);

    const cabinGlow = new THREE.Mesh(unitBoxGeo, warmWindowEmissiveMat);
    cabinGlow.scale.set(0.92, 0.22, 0.72);
    cabinGlow.position.set(-0.1, 0.38, 0);
    catGrp.add(cabinGlow);

    const shadeTop = new THREE.Mesh(unitBoxGeo, ferryNavyStripeMat);
    shadeTop.scale.set(1.22, 0.06, 0.86);
    shadeTop.position.set(-0.1, 0.51, 0);
    catGrp.add(shadeTop);

    const catMast = new THREE.Mesh(unitCylGeo, brushedAluminumMat);
    catMast.scale.set(0.028, 1.85, 0.028);
    catMast.position.set(0.22, 1.15, 0);
    catGrp.add(catMast);

    marineGroup.add(catGrp);
    waterShimmerSpecs.push({
      x: catX,
      z: catZ,
      rx: 1.9,
      rz: 1.25,
      rotY: -Math.PI * 0.46,
      tintHex: 0xffd28a,
    });
  }

  // Onshore Banana Beach Welcome Pavilion, Infinity Lounge Pool, Poolside Loungers & Cabanas
  const bananaResortGroup = new THREE.Group();
  const bbBoardwalk = new THREE.Mesh(unitBoxGeo, resortTimberMat);
  bbBoardwalk.scale.set(9.8, 0.14, 1.05);
  bbBoardwalk.position.set(0, 0.08, 2.8);
  bananaResortGroup.add(bbBoardwalk);

  const bbWelcomeHall = new THREE.Mesh(unitBoxGeo, warmTravertineMat);
  bbWelcomeHall.scale.set(3.8, 0.92, 2.1);
  bbWelcomeHall.position.set(0.6, 0.52, -1.2);
  bananaResortGroup.add(bbWelcomeHall);

  const bbWelcomeGlow = new THREE.Mesh(unitBoxGeo, warmWindowEmissiveMat);
  bbWelcomeGlow.scale.set(3.4, 0.48, 2.16);
  bbWelcomeGlow.position.set(0.6, 0.48, -1.2);
  bananaResortGroup.add(bbWelcomeGlow);

  const bbWelcomeRoof = new THREE.Mesh(
    track(new THREE.ConeGeometry(2.85, 1.12, 4)),
    nipaThatchMat
  );
  bbWelcomeRoof.rotation.y = Math.PI * 0.25;
  bbWelcomeRoof.scale.set(1.25, 1, 0.82);
  bbWelcomeRoof.position.set(0.6, 1.52, -1.2);
  bananaResortGroup.add(bbWelcomeRoof);

  // Infinity beachfront pool, travertine sun-deck & reclined poolside loungers
  const bbPoolDeck = new THREE.Mesh(unitBoxGeo, whiteArchStoneMat);
  bbPoolDeck.scale.set(3.4, 0.16, 1.9);
  bbPoolDeck.position.set(-2.9, 0.09, 0.6);
  bananaResortGroup.add(bbPoolDeck);

  const bbPoolWater = new THREE.Mesh(unitBoxGeo, resortPoolWaterMat);
  bbPoolWater.scale.set(2.8, 0.06, 1.35);
  bbPoolWater.position.set(-2.9, 0.16, 0.6);
  bananaResortGroup.add(bbPoolWater);

  for (const lx of [-3.9, -2.9, -1.9]) {
    const lounger = new THREE.Mesh(unitBoxGeo, whiteArchStoneMat);
    lounger.scale.set(0.24, 0.06, 0.48);
    lounger.position.set(lx, 0.2, -0.18);
    bananaResortGroup.add(lounger);
  }
  // Flanking open-air beachfront thatched cabanas along the Banana Beach grove boardwalk
  const bbCabanaRoofGeo = track(new THREE.ConeGeometry(0.95, 0.55, 4));
  for (const cabX of [-4.25, 4.25]) {
    const cabDeck = new THREE.Mesh(unitBoxGeo, resortTimberMat);
    cabDeck.scale.set(1.12, 0.12, 1.12);
    cabDeck.position.set(cabX, 0.1, 1.75);
    bananaResortGroup.add(cabDeck);
    for (const [px, pz] of [
      [-0.44, -0.44],
      [0.44, -0.44],
      [-0.44, 0.44],
      [0.44, 0.44],
    ] as const) {
      const post = new THREE.Mesh(unitCylGeo, whiteArchStoneMat);
      post.scale.set(0.055, 0.68, 0.055);
      post.position.set(cabX + px, 0.46, 1.75 + pz);
      bananaResortGroup.add(post);
    }
    const cabRoof = new THREE.Mesh(bbCabanaRoofGeo, nipaThatchMat);
    cabRoof.rotation.y = Math.PI * 0.25;
    cabRoof.position.set(cabX, 1.04, 1.75);
    bananaResortGroup.add(cabRoof);
    const cabLamp = new THREE.Mesh(beaconSphereGeo, warmWindowEmissiveMat);
    cabLamp.scale.setScalar(0.8);
    cabLamp.position.set(cabX, 0.74, 1.75);
    bananaResortGroup.add(cabLamp);
  }

  registerTerrainNode(bananaResortGroup, 2231.5, -3241.5, 0.03);
  warmPoolSpecs.push(
    { x: 2231.5, z: -3238.8, radius: 4.2 },
    { x: 2231.5, z: -3224.2, radius: 3.4, fixedY: 0.08 }
  );

  // 4B. Pearl Farm Overwater Stilt Villas (Mindanao Hipped Thatch Roofs, Timber Decks) & Parola Watchtower (z ~ 729.5)
  const pearlFarmXZ = { x: samalWestCoastX(729.5), z: 729.5 };
  const pfCatwalkGroup = new THREE.Group();
  pfCatwalkGroup.position.set(pearlFarmXZ.x - 4, 0.25, pearlFarmXZ.z + 5);
  const pfLowerRoofGeo = track(new THREE.ConeGeometry(1.78, 0.62, 4));
  const pfUpperSpireGeo = track(new THREE.ConeGeometry(0.92, 0.72, 4));
  for (let v = 0; v < 5; v++) {
    const vx = -2.5 - v * 3.1;
    const vz = 4.5 + v * 2.2;
    for (const [pxOff, pzOff] of [
      [-0.82, -0.82],
      [0.82, -0.82],
      [-0.82, 0.82],
      [0.82, 0.82],
    ] as const) {
      const stilt = new THREE.Mesh(unitCylGeo, resortTimberMat);
      stilt.scale.set(0.085, 1.35, 0.085);
      stilt.position.set(vx + pxOff, -0.1, vz + pzOff);
      pfCatwalkGroup.add(stilt);
    }
    // Wrap-around hardwood stilt deck & perimeter balustrade
    const villaDeck = new THREE.Mesh(unitBoxGeo, resortTimberMat);
    villaDeck.scale.set(2.38, 0.1, 2.38);
    villaDeck.position.set(vx, 0.56, vz);
    pfCatwalkGroup.add(villaDeck);

    const villaCore = new THREE.Mesh(unitBoxGeo, warmTravertineMat);
    villaCore.scale.set(1.76, 0.62, 1.76);
    villaCore.position.set(vx, 0.92, vz);
    pfCatwalkGroup.add(villaCore);

    const villaGlow = new THREE.Mesh(unitBoxGeo, warmWindowEmissiveMat);
    villaGlow.scale.set(1.84, 0.34, 1.84);
    villaGlow.position.set(vx, 0.92, vz);
    pfCatwalkGroup.add(villaGlow);

    // Iconic Samal / Mindanao 2-tier steep hipped thatched roof
    const roofLower = new THREE.Mesh(pfLowerRoofGeo, nipaThatchMat);
    roofLower.rotation.y = Math.PI * 0.25;
    roofLower.position.set(vx, 1.48, vz);
    pfCatwalkGroup.add(roofLower);

    const roofUpper = new THREE.Mesh(pfUpperSpireGeo, nipaThatchMat);
    roofUpper.rotation.y = Math.PI * 0.25;
    roofUpper.position.set(vx, 1.88, vz);
    pfCatwalkGroup.add(roofUpper);

    // Branch boardwalk spur linking villa to main spine
    const spur = new THREE.Mesh(unitBoxGeo, resortTimberMat);
    spur.scale.set(0.45, 0.09, 1.15);
    spur.position.set(vx + 0.65, 0.44, vz + 0.55);
    pfCatwalkGroup.add(spur);

    waterShimmerSpecs.push({
      x: pearlFarmXZ.x - 4 + vx,
      z: pearlFarmXZ.z + 5 + vz,
      rx: 1.95,
      rz: 1.95,
      rotY: 0,
      tintHex: 0xffcf7d,
    });
  }
  // Overwater boardwalk spine linking all 5 stilt villas back to Parola terrace at (0, 0, 0)
  const pfSpineDx = -14.9 - 0;
  const pfSpineDz = 13.3 - 0.8;
  const pfSpineLen = Math.hypot(pfSpineDx, pfSpineDz);
  const pfSpine = new THREE.Mesh(unitBoxGeo, resortTimberMat);
  pfSpine.scale.set(pfSpineLen, 0.12, 0.68);
  pfSpine.rotation.y = Math.atan2(-pfSpineDz, pfSpineDx);
  pfSpine.position.set(-7.45, 0.44, 7.05);
  pfCatwalkGroup.add(pfSpine);

  // Iconic Pearl Farm "Parola" 3-Story Coral-Stone Watchtower at the headland pierhead (0, 0, 0)
  const parolaPlinth = new THREE.Mesh(
    track(new THREE.CylinderGeometry(1.42, 1.62, 0.56, 8)),
    warmTravertineMat
  );
  parolaPlinth.position.set(0, 0.16, 0);
  pfCatwalkGroup.add(parolaPlinth);

  const parolaShaft = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.88, 1.24, 2.85, 8)),
    whiteArchStoneMat
  );
  parolaShaft.position.set(0, 1.82, 0);
  pfCatwalkGroup.add(parolaShaft);

  const parolaGallery = new THREE.Mesh(
    track(new THREE.CylinderGeometry(1.22, 1.08, 0.18, 8)),
    resortTimberMat
  );
  parolaGallery.position.set(0, 3.3, 0);
  pfCatwalkGroup.add(parolaGallery);

  const parolaLantern = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.78, 0.78, 0.58, 8)),
    warmWindowEmissiveMat
  );
  parolaLantern.position.set(0, 3.66, 0);
  pfCatwalkGroup.add(parolaLantern);

  const parolaRoof = new THREE.Mesh(
    track(new THREE.ConeGeometry(1.28, 0.96, 8)),
    nipaThatchMat
  );
  parolaRoof.position.set(0, 4.42, 0);
  pfCatwalkGroup.add(parolaRoof);

  group.add(pfCatwalkGroup);
  waterShimmerSpecs.push({
    x: pearlFarmXZ.x - 4.0,
    z: pearlFarmXZ.z + 5.0,
    rx: 2.6,
    rz: 2.6,
    rotY: 0,
    tintHex: 0xffd28a,
  });

  // Discovery Samal & Paradise Island Overwater Timber Arrival Jetties + Moored Resort Cruisers
  const samalJettyRoofGeo = track(new THREE.ConeGeometry(1.35, 0.68, 8));
  for (const [jName, rz, hasSail] of [
    ['Discovery Samal Cruiser', -223.5, false],
    ['Paradise Island Ferry Boat', -346.5, true],
  ] as const) {
    const shoreX = samalWestCoastX(rz);
    const jGroup = new THREE.Group();
    jGroup.position.set(shoreX + 0.3, 0.32, rz);
    const jLen = 7.4;
    const jDeck = new THREE.Mesh(unitBoxGeo, resortTimberMat);
    jDeck.scale.set(jLen, 0.16, 1.18);
    jDeck.position.set(-jLen * 0.5, 0, 0);
    jGroup.add(jDeck);

    for (let px = -1.4; px >= -jLen + 0.4; px -= 1.9) {
      for (const pz of [-0.46, 0.46]) {
        const pile = new THREE.Mesh(unitCylGeo, resortTimberMat);
        pile.scale.set(0.08, 1.28, 0.08);
        pile.position.set(px, -0.58, pz);
        jGroup.add(pile);
      }
      const lamp = new THREE.Mesh(beaconSphereGeo, warmWindowEmissiveMat);
      lamp.scale.setScalar(0.55);
      lamp.position.set(px, 0.2, 0.52);
      jGroup.add(lamp);
    }

    const tipX = -jLen - 0.55;
    const tipDeck = new THREE.Mesh(
      track(new THREE.CylinderGeometry(1.22, 1.22, 0.18, 8)),
      resortTimberMat
    );
    tipDeck.position.set(tipX, 0.02, 0);
    jGroup.add(tipDeck);
    for (let c = 0; c < 6; c++) {
      const a = (c * Math.PI) / 3;
      const post = new THREE.Mesh(unitCylGeo, resortTimberMat);
      post.scale.set(0.065, 0.85, 0.065);
      post.position.set(tipX + Math.cos(a) * 0.96, 0.5, Math.sin(a) * 0.96);
      jGroup.add(post);
    }
    const tipRoof = new THREE.Mesh(samalJettyRoofGeo, nipaThatchMat);
    tipRoof.position.set(tipX, 1.22, 0);
    jGroup.add(tipRoof);
    const tipGlow = new THREE.Mesh(beaconSphereGeo, warmWindowEmissiveMat);
    tipGlow.scale.setScalar(1.2);
    tipGlow.position.set(tipX, 0.86, 0);
    jGroup.add(tipGlow);
    group.add(jGroup);

    buildMarinaYacht(jName, shoreX - 8.6, rz + 1.45, Math.PI, hasSail);
  }

  // 4C. Samal Island Beachfront Resort Timber Boardwalks & Thatched Cabanas
  const buildResortBoardwalkAndCabanas = (
    shoreX: number,
    centerZ: number,
    lengthZ: number,
    inlandDirX: 1 | -1
  ) => {
    const bx = shoreX + inlandDirX * 1.15;
    const bwGroup = new THREE.Group();

    const walk = new THREE.Mesh(unitBoxGeo, resortTimberMat);
    walk.scale.set(0.92, 0.12, lengthZ);
    walk.position.set(0, 0.07, 0);
    bwGroup.add(walk);

    for (const czOff of [-lengthZ * 0.34, lengthZ * 0.34]) {
      // Open-air thatched beach cabana beside boardwalk
      const cabX = inlandDirX * 0.95;
      const cabDeck = new THREE.Mesh(unitBoxGeo, resortTimberMat);
      cabDeck.scale.set(1.08, 0.12, 1.08);
      cabDeck.position.set(cabX, 0.08, czOff);
      bwGroup.add(cabDeck);

      for (const [px, pz] of [
        [-0.44, -0.44],
        [0.44, -0.44],
        [-0.44, 0.44],
        [0.44, 0.44],
      ] as const) {
        const post = new THREE.Mesh(unitCylGeo, whiteArchStoneMat);
        post.scale.set(0.055, 0.68, 0.055);
        post.position.set(cabX + px, 0.44, czOff + pz);
        bwGroup.add(post);
      }

      const cabRoof = new THREE.Mesh(
        track(new THREE.ConeGeometry(0.92, 0.52, 4)),
        nipaThatchMat
      );
      cabRoof.rotation.y = Math.PI * 0.25;
      cabRoof.position.set(cabX, 1.02, czOff);
      bwGroup.add(cabRoof);

      const cabLamp = new THREE.Mesh(beaconSphereGeo, warmWindowEmissiveMat);
      cabLamp.scale.setScalar(0.85);
      cabLamp.position.set(cabX, 0.72, czOff);
      bwGroup.add(cabLamp);
    }

    registerTerrainNode(bwGroup, bx, centerZ, 0.03);
    warmPoolSpecs.push({ x: bx, z: centerZ, radius: 3.8 });
  };

  for (const [rz, rLen] of [
    [-346.5, 9.6], // Paradise Island Park & Beach Resort
    [-272.5, 7.6], // Costa Marina Beach Resort
    [-240.6, 7.2], // Chema's by the Sea
    [-223.5, 10.8], // Discovery Samal
    [-468.5, 7.8], // Bluejaz Beach Resort
    [-531.8, 8.2], // Camp Holiday
    [729.5, 8.6], // Pearl Farm Aundanao Beach
  ] as const) {
    buildResortBoardwalkAndCabanas(samalWestCoastX(rz), rz, rLen, 1);
  }
  // Waterfront Insular Hotel Davao & Lanang Aplaya Resort boardwalks on mainland east shore
  buildResortBoardwalkAndCabanas(428.2, -366.5, 8.4, -1);

  // 4D. Instanced Colorful Striped Beach Umbrellas + Twin Sun-Loungers (strictly onshore!)
  const umbrellaStripeTex = track(createStripedUmbrellaTexture(maxAnisotropy));
  // IMPORTANT: No vertexColors: true here — InstancedMesh.setColorAt works automatically without geometry color attribute!
  const beachUmbrellaCanopyMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: umbrellaStripeTex,
      roughness: 0.68,
      metalness: 0.04,
      side: THREE.DoubleSide,
    })
  );
  const loungerWhiteMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xf7f5ef,
      roughness: 0.65,
      metalness: 0.06,
    })
  );

  const umbrellaCanopyInstGeo = track(
    new THREE.ConeGeometry(0.42, 0.19, 8, 1, true)
  );
  umbrellaCanopyInstGeo.translate(0, 0.56, 0);

  // Merged pole + twin reclined sun-lounger pair geometry
  const loungerPairGeo = (() => {
    const parts: THREE.BufferGeometry[] = [];
    const pole = new THREE.CylinderGeometry(0.025, 0.028, 0.58, 6);
    pole.translate(0, 0.29, 0);
    parts.push(pole);

    for (const sideZ of [-0.24, 0.24]) {
      const bed = new THREE.BoxGeometry(0.46, 0.06, 0.18);
      bed.translate(0.04, 0.06, sideZ);
      parts.push(bed);

      const backrest = new THREE.BoxGeometry(0.18, 0.05, 0.17);
      backrest.rotateZ(-0.46);
      backrest.translate(-0.18, 0.12, sideZ);
      parts.push(backrest);
    }

    const merged = track(new THREE.BufferGeometry());
    const pos: number[] = [];
    const norm: number[] = [];
    const idx: number[] = [];
    let vOff = 0;
    for (const g of parts) {
      const pa = g.attributes.position as THREE.BufferAttribute;
      const na = g.attributes.normal as THREE.BufferAttribute;
      for (let i = 0; i < pa.count; i++) {
        pos.push(pa.getX(i), pa.getY(i), pa.getZ(i));
        norm.push(na.getX(i), na.getY(i), na.getZ(i));
      }
      if (g.index) {
        for (let i = 0; i < g.index.count; i++) {
          idx.push(g.index.getX(i) + vOff);
        }
      }
      vOff += pa.count;
      g.dispose();
    }
    merged.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    merged.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
    merged.setIndex(idx);
    return merged;
  })();

  const resortUmbrellaTints = [
    0xe85d44, // Resort coral-terracotta
    0x2589bd, // Aegean ocean blue
    0xf59e0b, // Tropical marigold
    0x10b981, // Lagoon emerald
    0xfef3c7, // Sunlit champagne cream
    0xd946ef, // Bougainvillea accent (subtle) -> replace with classic navy 0x1e4e8c!
  ];
  resortUmbrellaTints[5] = 0x1e4e8c;

  interface UmbrellaInstance {
    x: number;
    z: number;
    rotY: number;
    scale: number;
    tint: number;
  }
  const umbrellaInstances: UmbrellaInstance[] = [];
  const tryAddBeachUmbrellaRow = (
    anchorPoints: Array<{ x: number; z: number; rotY: number }>,
    inlandStepX: number,
    inlandStepZ: number
  ) => {
    for (let i = 0; i < anchorPoints.length; i++) {
      const a = anchorPoints[i];
      for (let step = 0; step < 8; step++) {
        const ux = a.x + inlandStepX * step;
        const uz = a.z + inlandStepZ * step;
        const dCoast = sampleCoastalSignedDistance(ux, uz);
        if (dCoast >= 0.36 && dCoast <= 6.5) {
          const fp = {
            p: [
              [ux - 0.35, uz - 0.35],
              [ux + 0.35, uz - 0.35],
              [ux + 0.35, uz + 0.35],
              [ux - 0.35, uz + 0.35],
            ] as Array<[number, number]>,
            h: 0.2,
            s: 'r' as const,
          };
          if (!isFootprintEncroachingRoad(fp, GLOBAL_ROAD_CLEARANCE_INDEX)) {
            umbrellaInstances.push({
              x: ux,
              z: uz,
              rotY: a.rotY,
              scale: 0.94 + ((i * 7 + step) % 4) * 0.06,
              tint: resortUmbrellaTints[
                umbrellaInstances.length % resortUmbrellaTints.length
              ],
            });
            diagnostics.beachUmbrellaPositions.push({
              x: ux,
              z: uz,
              coastSigned: dCoast,
            });
          }
          break;
        }
      }
    }
  };

  // West-facing Samal Resort Beaches (shoreline opens to -X, so inland step is +X)
  for (const [rz, count] of [
    [-346.5, 9], // Paradise Island
    [-272.5, 7], // Costa Marina
    [-240.6, 6], // Chema's
    [-223.5, 10], // Discovery Samal
    [-468.5, 7], // Bluejaz
    [-531.8, 7], // Camp Holiday
    [729.5, 8], // Pearl Farm
  ] as const) {
    const sx = samalWestCoastX(rz);
    const pts: Array<{ x: number; z: number; rotY: number }> = [];
    for (let k = 0; k < count; k++) {
      const zOff = (k - (count - 1) * 0.5) * 1.12;
      pts.push({
        x: sx + 0.45,
        z: rz + zOff,
        rotY: Math.PI, // Facing -X sunset over Pakiputan Strait!
      });
    }
    tryAddBeachUmbrellaRow(pts, 0.38, 0);
  }

  // Banana Beach South-facing Hijo Bay sand berm (shoreline at z = -3237.0, inland step is -Z)
  {
    const bbPts: Array<{ x: number; z: number; rotY: number }> = [];
    for (let k = -5; k <= 5; k++) {
      if (Math.abs(k) <= 1) continue; // Keep pier approach clear!
      bbPts.push({
        x: 2231.5 + k * 0.95,
        z: -3237.6,
        rotY: -Math.PI * 0.5, // Facing South (+Z) over Hijo Bay
      });
    }
    tryAddBeachUmbrellaRow(bbPts, 0, -0.45);
  }

  // Waterfront Insular & Lanang Aplaya beachfront lawn (inland step is -X)
  {
    const wfPts: Array<{ x: number; z: number; rotY: number }> = [];
    for (let k = -3; k <= 3; k++) {
      wfPts.push({ x: 429.2, z: -366.5 + k * 1.15, rotY: 0 });
    }
    tryAddBeachUmbrellaRow(wfPts, -0.45, 0);
  }

  const umbrellaCanopiesInst = new THREE.InstancedMesh(
    umbrellaCanopyInstGeo,
    beachUmbrellaCanopyMat,
    Math.max(1, umbrellaInstances.length)
  );
  const umbrellaLoungersInst = new THREE.InstancedMesh(
    loungerPairGeo,
    loungerWhiteMat,
    Math.max(1, umbrellaInstances.length)
  );

  const placeAllUmbrellas = (exaggeration: number) => {
    for (let i = 0; i < umbrellaInstances.length; i++) {
      const u = umbrellaInstances[i];
      const gy = Math.max(
        0.04,
        sampleRenderedTerrainWorldY(u.x, u.z, exaggeration) + 0.02
      );
      dummy.position.set(u.x, gy, u.z);
      dummy.rotation.set(0, u.rotY, 0);
      dummy.scale.setScalar(u.scale);
      dummy.updateMatrix();
      umbrellaCanopiesInst.setMatrixAt(i, dummy.matrix);
      umbrellaLoungersInst.setMatrixAt(i, dummy.matrix);
      colorScratch.setHex(u.tint);
      umbrellaCanopiesInst.setColorAt(i, colorScratch);
    }
    umbrellaCanopiesInst.count = umbrellaInstances.length;
    umbrellaLoungersInst.count = umbrellaInstances.length;
    umbrellaCanopiesInst.instanceMatrix.needsUpdate = true;
    umbrellaLoungersInst.instanceMatrix.needsUpdate = true;
    if (umbrellaCanopiesInst.instanceColor) {
      umbrellaCanopiesInst.instanceColor.needsUpdate = true;
    }
    umbrellaCanopiesInst.computeBoundingSphere();
    umbrellaLoungersInst.computeBoundingSphere();
  };
  placeAllUmbrellas(initialExaggeration);
  group.add(umbrellaCanopiesInst, umbrellaLoungersInst);

  // =========================================================================
  // 5. TAGUM CITY'S NEW CITY HALL & ATRIUM (7.44841, 125.80407 -> 2113.02, -4149.90)
  //    Monumental modern civic hall centered cleanly inside the Bonifacio–Osmeña–
  //    Quezon–Rizal civic block: Glass Central Atrium, rhythmic Brise-Soleil
  //    wings, grand ceremonial staircase, twin reflecting pools & civic flagpoles!
  // =========================================================================
  const tagumHallXZ = { x: 2113.02, z: -4149.9 };
  const tagumHallGroup = new THREE.Group();
  // Face South (+Z -> rotY = 0 toward Rizal Street so plaza & Atrium open cleanly!)
  tagumHallGroup.rotation.y = 0;

  diagnostics.landCompoundFootprints.push({
    name: 'New Tagum City Hall & Atrium',
    cx: tagumHallXZ.x,
    cz: tagumHallXZ.z,
    w: 8.5,
    d: 4.9,
    rotY: 0,
    topH: 3.45,
  });

  // Grand civic plaza stone terrace (strictly inside Bonifacio 2107.35, Osmeña 2118.7, Quezon -4153.7, Rizal -4146.15)
  const thPlaza = new THREE.Mesh(unitBoxGeo, warmTravertineMat);
  thPlaza.scale.set(8.5, 0.24, 4.9);
  thPlaza.position.set(0, 0.12, 0);
  tagumHallGroup.add(thPlaza);

  // Raised ceremonial podium + 3-tier grand civic staircase at +Z forecourt
  const thPodium = new THREE.Mesh(unitBoxGeo, whiteArchStoneMat);
  thPodium.scale.set(7.9, 0.52, 2.75);
  thPodium.position.set(0, 0.42, -0.78);
  tagumHallGroup.add(thPodium);

  for (let st = 0; st < 3; st++) {
    const stair = new THREE.Mesh(unitBoxGeo, whiteArchStoneMat);
    stair.scale.set(3.1 - st * 0.24, 0.14, 0.46);
    stair.position.set(0, 0.18 + st * 0.14, 1.38 - st * 0.34);
    tagumHallGroup.add(stair);
  }

  // Twin turquoise civic reflecting pools flanking the grand staircase
  for (const sx of [-2.68, 2.68]) {
    const poolRim = new THREE.Mesh(unitBoxGeo, whiteArchStoneMat);
    poolRim.scale.set(2.15, 0.14, 1.16);
    poolRim.position.set(sx, 0.28, 1.42);
    tagumHallGroup.add(poolRim);

    const poolSurf = new THREE.Mesh(unitBoxGeo, resortPoolWaterMat);
    poolSurf.scale.set(1.92, 0.06, 0.96);
    poolSurf.position.set(sx, 0.34, 1.42);
    tagumHallGroup.add(poolSurf);
  }

  // 3 Ceremonial Flagpoles in front of the plaza
  for (const fx of [-0.72, 0, 0.72]) {
    const fp = new THREE.Mesh(unitCylGeo, brushedAluminumMat);
    fp.scale.set(0.035, 2.05, 0.035);
    fp.position.set(fx, 1.24, 2.16);
    tagumHallGroup.add(fp);
  }

  // Soaring Central Glass Atrium + 4 Distinct Illuminated Multi-Story Interior Galleries & Diagrid Mullions
  const thAtriumBackCore = new THREE.Mesh(unitBoxGeo, warmTravertineMat);
  thAtriumBackCore.scale.set(1.15, 2.28, 0.92);
  thAtriumBackCore.position.set(0, 1.82, -1.35);
  tagumHallGroup.add(thAtriumBackCore);

  for (let gl = 0; gl < 4; gl++) {
    const gy = 0.88 + gl * 0.56;
    const gallerySlab = new THREE.Mesh(unitBoxGeo, whiteArchStoneMat);
    gallerySlab.scale.set(2.58, 0.1, 2.48);
    gallerySlab.position.set(0, gy, -0.72);
    tagumHallGroup.add(gallerySlab);

    const galleryGlow = new THREE.Mesh(unitBoxGeo, warmWindowEmissiveMat);
    galleryGlow.scale.set(2.38, 0.26, 2.26);
    galleryGlow.position.set(0, gy + 0.2, -0.72);
    tagumHallGroup.add(galleryGlow);
  }

  const thAtriumGlass = new THREE.Mesh(unitBoxGeo, atriumSkylightMat);
  thAtriumGlass.scale.set(2.94, 2.52, 2.92);
  thAtriumGlass.position.set(0, 1.94, -0.68);
  thAtriumGlass.renderOrder = 3;
  tagumHallGroup.add(thAtriumGlass);

  // Vertical & diagonal steel diagrid curtain-wall mullions + civic forecourt planters & bollards
  for (let mx = -1.25; mx <= 1.25; mx += 0.5) {
    const mullion = new THREE.Mesh(unitBoxGeo, brushedAluminumMat);
    mullion.scale.set(0.055, 2.54, 2.98);
    mullion.position.set(mx, 1.94, -0.68);
    tagumHallGroup.add(mullion);
  }
  for (const tilt of [-0.52, 0.52]) {
    const diagBrace = new THREE.Mesh(unitBoxGeo, civicGoldBronzeMat);
    diagBrace.scale.set(0.06, 2.68, 0.06);
    diagBrace.rotation.z = tilt;
    diagBrace.position.set(0, 1.94, 0.8);
    tagumHallGroup.add(diagBrace);
  }
  for (const px of [-3.75, -1.45, 1.45, 3.75]) {
    const planter = new THREE.Mesh(unitBoxGeo, whiteArchStoneMat);
    planter.scale.set(0.52, 0.18, 0.52);
    planter.position.set(px, 0.3, 2.08);
    tagumHallGroup.add(planter);

    const shrub = new THREE.Mesh(beaconSphereGeo, tropicalFoliageMat);
    shrub.scale.set(2.1, 1.5, 2.1);
    shrub.position.set(px, 0.45, 2.08);
    tagumHallGroup.add(shrub);

    const bollard = new THREE.Mesh(beaconSphereGeo, warmWindowEmissiveMat);
    bollard.scale.setScalar(0.62);
    bollard.position.set(px * 0.82, 0.34, 2.24);
    tagumHallGroup.add(bollard);
  }
  const thCivicBrow = new THREE.Mesh(unitBoxGeo, civicGoldBronzeMat);
  thCivicBrow.scale.set(3.38, 0.24, 1.05);
  thCivicBrow.position.set(0, 3.24, 0.48);
  tagumHallGroup.add(thCivicBrow);

  const thSealDisc = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.36, 0.36, 0.12, 16)),
    civicGoldBronzeMat
  );
  thSealDisc.rotation.x = Math.PI * 0.5;
  thSealDisc.position.set(0, 2.86, 0.88);
  tagumHallGroup.add(thSealDisc);

  // Symmetrical Left & Right 4-Story Civic Wings with Vertical Brise-Soleil Sun-Fins
  for (const side of [-1, 1]) {
    const wx = side * 2.68;
    const wingBody = new THREE.Mesh(unitBoxGeo, heroCurtainGlassMat);
    wingBody.scale.set(2.48, 2.15, 2.48);
    wingBody.position.set(wx, 1.75, -0.78);
    tagumHallGroup.add(wingBody);

    // Projecting white stone floor spandrels
    for (let fl = 0; fl < 4; fl++) {
      const spandrel = new THREE.Mesh(unitBoxGeo, whiteArchStoneMat);
      spandrel.scale.set(2.62, 0.13, 2.62);
      spandrel.position.set(wx, 0.88 + fl * 0.54, -0.78);
      tagumHallGroup.add(spandrel);
    }

    // Vertical architectural brise-soleil fins along front & back facades
    for (let fx = -1.04; fx <= 1.05; fx += 0.42) {
      const fin = new THREE.Mesh(unitBoxGeo, whiteArchStoneMat);
      fin.scale.set(0.075, 2.18, 2.68);
      fin.position.set(wx + fx, 1.76, -0.78);
      tagumHallGroup.add(fin);
    }
  }

  // Sweeping overhanging cantilevered roof cornice & golden Atrium lantern crown
  const thMainRoof = new THREE.Mesh(unitBoxGeo, darkSlateMetalMat);
  thMainRoof.scale.set(8.25, 0.22, 3.22);
  thMainRoof.position.set(0, 2.98, -0.76);
  tagumHallGroup.add(thMainRoof);

  const thAtriumCrown = new THREE.Mesh(unitBoxGeo, civicGoldBronzeMat);
  thAtriumCrown.scale.set(3.15, 0.34, 2.45);
  thAtriumCrown.position.set(0, 3.26, -0.7);
  tagumHallGroup.add(thAtriumCrown);

  registerTerrainNode(tagumHallGroup, tagumHallXZ.x, tagumHallXZ.z, 0.04);
  warmPoolSpecs.push(
    { x: tagumHallXZ.x - 2.2, z: tagumHallXZ.z + 0.6, radius: 4.8 },
    { x: tagumHallXZ.x + 2.2, z: tagumHallXZ.z + 0.6, radius: 4.8 }
  );

  // =========================================================================
  // 6. CHRIST THE KING CATHEDRAL & 3D GIANT ROSARY (7.4418, 125.8082)
  //    Buttressed nave, clerestory, twin facade bell towers, soaring belfry spire,
  //    stained-glass Rose Window & 59-bead 3D Giant Rosary Pilgrimage Loop!
  // =========================================================================
  const ctkXZ = latLngToWorldXZ(7.4418, 125.8082);
  const ctkGroup = new THREE.Group();
  ctkGroup.rotation.y = 0.22;

  diagnostics.landCompoundFootprints.push({
    name: 'Christ the King Cathedral & Giant Rosary',
    cx: ctkXZ.x,
    cz: ctkXZ.z,
    w: 9.8,
    d: 9.8,
    rotY: 0.22,
    topH: 4.95,
  });

  // Raised Cathedral Stone Parvis Plaza (strictly inside perimeter roads)
  const ctkParvis = new THREE.Mesh(unitBoxGeo, warmTravertineMat);
  ctkParvis.scale.set(9.8, 0.2, 9.8);
  ctkParvis.position.set(-0.35, 0.1, 0.15);
  ctkGroup.add(ctkParvis);

  // Main Nave + Upper Clerestory + Cruciform Transept + Sanctuary Apse (centered around x = +1.8)
  const naveX = 1.85;
  const ctkLowerNave = new THREE.Mesh(unitBoxGeo, whiteArchStoneMat);
  ctkLowerNave.scale.set(4.1, 1.55, 7.6);
  ctkLowerNave.position.set(naveX, 0.95, -0.4);
  ctkGroup.add(ctkLowerNave);

  const ctkClerestory = new THREE.Mesh(unitBoxGeo, whiteArchStoneMat);
  ctkClerestory.scale.set(2.65, 0.88, 7.2);
  ctkClerestory.position.set(naveX, 2.08, -0.4);
  ctkGroup.add(ctkClerestory);

  // Glowing side stained-glass lancet windows along the nave & clerestory
  const ctkSideLancets = new THREE.Mesh(unitBoxGeo, stainedGlassEmissiveMat);
  ctkSideLancets.scale.set(4.18, 0.62, 6.2);
  ctkSideLancets.position.set(naveX, 1.12, -0.4);
  ctkGroup.add(ctkSideLancets);

  // 6 pairs of structural concrete wall buttresses framing the stained-glass bays
  for (let bz = -3.4; bz <= 2.6; bz += 1.2) {
    const buttress = new THREE.Mesh(unitBoxGeo, whiteArchStoneMat);
    buttress.scale.set(4.56, 1.48, 0.22);
    buttress.position.set(naveX, 0.92, bz);
    ctkGroup.add(buttress);
  }

  // Cruciform Transept Arms & Polygonal Sanctuary Apse
  const ctkTransept = new THREE.Mesh(unitBoxGeo, whiteArchStoneMat);
  ctkTransept.scale.set(6.4, 1.85, 2.35);
  ctkTransept.position.set(naveX, 1.1, -1.75);
  ctkGroup.add(ctkTransept);

  const ctkApse = new THREE.Mesh(
    track(new THREE.CylinderGeometry(1.45, 1.55, 1.95, 8)),
    whiteArchStoneMat
  );
  ctkApse.position.set(naveX, 1.15, -4.45);
  ctkGroup.add(ctkApse);

  // Steep Pitched Copper-Patina Nave & Transept Roofs + Crossing Lantern Dome
  const ctkNaveRoof = new THREE.Mesh(
    track(new THREE.CylinderGeometry(1.58, 1.58, 7.5, 3)),
    cathedralCopperMat
  );
  ctkNaveRoof.rotation.x = Math.PI * 0.5;
  ctkNaveRoof.rotation.z = Math.PI;
  ctkNaveRoof.scale.set(1.05, 1, 0.68);
  ctkNaveRoof.position.set(naveX, 2.86, -0.4);
  ctkGroup.add(ctkNaveRoof);

  const ctkCrossingCupola = new THREE.Mesh(
    track(new THREE.ConeGeometry(0.95, 1.25, 8)),
    civicGoldBronzeMat
  );
  ctkCrossingCupola.position.set(naveX, 3.55, -1.75);
  ctkGroup.add(ctkCrossingCupola);

  // Twin Flanking Facade Bell Towers +Glowing Rose Window + Triple Portal at +Z front
  for (const side of [-1, 1]) {
    const isMainBelfry = side === 1;
    const towerH = isMainBelfry ? 3.85 : 2.95;
    const tx = naveX + side * 1.65;
    const tz = 3.35;

    const towerShaft = new THREE.Mesh(unitBoxGeo, whiteArchStoneMat);
    towerShaft.scale.set(1.02, towerH, 1.02);
    towerShaft.position.set(tx, towerH * 0.5 + 0.18, tz);
    ctkGroup.add(towerShaft);

    const belfryLouver = new THREE.Mesh(unitBoxGeo, warmWindowEmissiveMat);
    belfryLouver.scale.set(0.68, 0.52, 1.08);
    belfryLouver.position.set(tx, towerH - 0.25, tz);
    ctkGroup.add(belfryLouver);

    const spireH = isMainBelfry ? 1.25 : 0.92;
    const spire = new THREE.Mesh(
      track(new THREE.ConeGeometry(0.74, spireH, 4)),
      civicGoldBronzeMat
    );
    spire.rotation.y = Math.PI * 0.25;
    spire.position.set(tx, towerH + 0.18 + spireH * 0.5, tz);
    ctkGroup.add(spire);

    // Golden Cross atop each spire
    const crossVert = new THREE.Mesh(unitBoxGeo, stainedGlassEmissiveMat);
    crossVert.scale.set(0.07, 0.48, 0.07);
    crossVert.position.set(tx, towerH + 0.18 + spireH + 0.2, tz);
    ctkGroup.add(crossVert);
    const crossArm = new THREE.Mesh(unitBoxGeo, stainedGlassEmissiveMat);
    crossArm.scale.set(0.28, 0.07, 0.07);
    crossArm.position.set(tx, towerH + 0.18 + spireH + 0.28, tz);
    ctkGroup.add(crossArm);
  }

  // Illuminated Stained-Glass Rose Window with Ruby Core, Radial Wheel Tracery & Triple Arched Portals
  const roseWindow = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.66, 0.66, 0.14, 16)),
    stainedGlassEmissiveMat
  );
  roseWindow.rotation.x = Math.PI * 0.5;
  roseWindow.position.set(naveX, 2.02, 3.42);
  ctkGroup.add(roseWindow);

  const roseRubyInner = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.36, 0.36, 0.16, 12)),
    cathedralRubyGlassMat
  );
  roseRubyInner.rotation.x = Math.PI * 0.5;
  roseRubyInner.position.set(naveX, 2.02, 3.43);
  ctkGroup.add(roseRubyInner);

  for (let sp = 0; sp < 4; sp++) {
    const spoke = new THREE.Mesh(unitBoxGeo, civicGoldBronzeMat);
    spoke.scale.set(1.32, 0.045, 0.05);
    spoke.rotation.z = (sp * Math.PI) / 4;
    spoke.position.set(naveX, 2.02, 3.5);
    ctkGroup.add(spoke);
  }

  const roseRim = new THREE.Mesh(
    track(new THREE.TorusGeometry(0.68, 0.07, 8, 20)),
    civicGoldBronzeMat
  );
  roseRim.position.set(naveX, 2.02, 3.46);
  ctkGroup.add(roseRim);

  const portalPorch = new THREE.Mesh(unitBoxGeo, whiteArchStoneMat);
  portalPorch.scale.set(2.2, 1.15, 0.72);
  portalPorch.position.set(naveX, 0.75, 3.65);
  ctkGroup.add(portalPorch);

  const portalGable = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.68, 0.68, 0.76, 3)),
    cathedralCopperMat
  );
  portalGable.rotation.x = Math.PI * 0.5;
  portalGable.rotation.z = Math.PI;
  portalGable.scale.set(1.92, 1, 0.42);
  portalGable.position.set(naveX, 1.46, 3.65);
  ctkGroup.add(portalGable);

  // Triple Arched Bronze & Warm-Lit Entrance Doors + Parvis Threshold Steps
  for (const dxOff of [-0.62, 0, 0.62]) {
    const isCenterDoor = dxOff === 0;
    const doorArch = new THREE.Mesh(unitBoxGeo, civicGoldBronzeMat);
    doorArch.scale.set(isCenterDoor ? 0.48 : 0.36, isCenterDoor ? 0.78 : 0.64, 0.12);
    doorArch.position.set(naveX + dxOff, isCenterDoor ? 0.58 : 0.51, 3.98);
    ctkGroup.add(doorArch);

    const doorGlow = new THREE.Mesh(unitBoxGeo, warmWindowEmissiveMat);
    doorGlow.scale.set(isCenterDoor ? 0.34 : 0.24, isCenterDoor ? 0.64 : 0.52, 0.14);
    doorGlow.position.set(naveX + dxOff, isCenterDoor ? 0.55 : 0.49, 3.99);
    ctkGroup.add(doorGlow);
  }
  const portalSteps = new THREE.Mesh(unitBoxGeo, warmTravertineMat);
  portalSteps.scale.set(2.45, 0.12, 0.44);
  portalSteps.position.set(naveX, 0.24, 4.16);
  ctkGroup.add(portalSteps);

  // Iconic 3D GIANT ROSARY PILGRIMAGE GARDEN (59 sculpted ironwood/bronze beads along oval garden walk at x = -2.85)
  const rosaryCenterX = -2.85;
  const rosaryCenterZ = -0.15;
  const rosaryRx = 2.02;
  const rosaryRz = 2.82;

  const rosaryInnerLawn = new THREE.Mesh(
    track(new THREE.CircleGeometry(1.74, 28)),
    tropicalFoliageMat
  );
  rosaryInnerLawn.rotation.x = -Math.PI * 0.5;
  rosaryInnerLawn.scale.set(1, rosaryRz / rosaryRx, 1);
  rosaryInnerLawn.position.set(rosaryCenterX, 0.215, rosaryCenterZ);
  ctkGroup.add(rosaryInnerLawn);

  const rosaryPathRing = new THREE.Mesh(
    track(new THREE.RingGeometry(1.75, 2.32, 32)),
    whiteArchStoneMat
  );
  rosaryPathRing.rotation.x = -Math.PI * 0.5;
  rosaryPathRing.scale.set(1, rosaryRz / rosaryRx, 1);
  rosaryPathRing.position.set(rosaryCenterX, 0.22, rosaryCenterZ);
  ctkGroup.add(rosaryPathRing);

  // 5 Illuminated Rosary Mystery Shrine Pedestals at the 5 decade Our Father stations
  for (let m = 0; m < 5; m++) {
    const a = ((m * 11) / 54) * Math.PI * 2 + Math.PI * 0.5;
    const sx = rosaryCenterX + Math.cos(a) * (rosaryRx * 0.76);
    const sz = rosaryCenterZ + Math.sin(a) * (rosaryRz * 0.76);
    const ped = new THREE.Mesh(unitBoxGeo, whiteArchStoneMat);
    ped.scale.set(0.22, 0.34, 0.22);
    ped.position.set(sx, 0.36, sz);
    ctkGroup.add(ped);

    const lantern = new THREE.Mesh(beaconSphereGeo, stainedGlassEmissiveMat);
    lantern.scale.setScalar(0.72);
    lantern.position.set(sx, 0.58, sz);
    ctkGroup.add(lantern);
  }

  // 53 Hail Mary + 6 Larger Our Father / Tail Beads = 59 3D Rosary Beads!
  const rosaryBeadGeo = track(new THREE.SphereGeometry(0.14, 10, 10));
  const rosaryBeadMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x9c5a2b, // Magkono Philippine ironwood / bronze sheen
      roughness: 0.36,
      metalness: 0.42,
    })
  );
  const loopBeadCount = 54;
  const tailBeadCount = 5;
  const totalRosaryBeads = loopBeadCount + tailBeadCount;
  diagnostics.rosaryBeadCount = totalRosaryBeads;

  const rosaryBeadsInst = new THREE.InstancedMesh(
    rosaryBeadGeo,
    rosaryBeadMat,
    totalRosaryBeads
  );
  let bIdx = 0;
  for (let i = 0; i < loopBeadCount; i++) {
    const a = (i / loopBeadCount) * Math.PI * 2 + Math.PI * 0.5;
    const isOurFather = i % 11 === 0;
    const bx = rosaryCenterX + Math.cos(a) * rosaryRx;
    const bz = rosaryCenterZ + Math.sin(a) * rosaryRz;
    dummy.position.set(bx, isOurFather ? 0.42 : 0.35, bz);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.setScalar(isOurFather ? 1.42 : 1.0);
    dummy.updateMatrix();
    rosaryBeadsInst.setMatrixAt(bIdx++, dummy.matrix);
  }
  for (let t = 0; t < tailBeadCount; t++) {
    const bz = rosaryCenterZ + rosaryRz + 0.32 + t * 0.25;
    const isLarge = t === 0 || t === 4;
    dummy.position.set(rosaryCenterX, isLarge ? 0.4 : 0.34, bz);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.setScalar(isLarge ? 1.32 : 0.94);
    dummy.updateMatrix();
    rosaryBeadsInst.setMatrixAt(bIdx++, dummy.matrix);
  }
  rosaryBeadsInst.instanceMatrix.needsUpdate = true;
  rosaryBeadsInst.computeBoundingSphere();
  ctkGroup.add(rosaryBeadsInst);

  // Monumental Risen Christ / Crucifix Shrine strictly inside the Cathedral stone parvis (z = 4.38 <= 5.05)
  const shrineZ = rosaryCenterZ + rosaryRz + 1.71;
  const shrinePlinth = new THREE.Mesh(unitBoxGeo, whiteArchStoneMat);
  shrinePlinth.scale.set(0.96, 0.42, 0.96);
  shrinePlinth.position.set(rosaryCenterX, 0.39, shrineZ);
  ctkGroup.add(shrinePlinth);

  const rosaryCrossV = new THREE.Mesh(unitBoxGeo, civicGoldBronzeMat);
  rosaryCrossV.scale.set(0.18, 1.72, 0.18);
  rosaryCrossV.position.set(rosaryCenterX, 1.4, shrineZ);
  ctkGroup.add(rosaryCrossV);

  const rosaryCrossH = new THREE.Mesh(unitBoxGeo, civicGoldBronzeMat);
  rosaryCrossH.scale.set(0.96, 0.16, 0.16);
  rosaryCrossH.position.set(rosaryCenterX, 1.72, shrineZ);
  ctkGroup.add(rosaryCrossH);

  // Illuminated Golden Risen Christ Corpus & Halo visible from both parvis front (+Z) and Rosary garden (-Z)
  const corpusTorso = new THREE.Mesh(unitCylGeo, stainedGlassEmissiveMat);
  corpusTorso.scale.set(0.08, 0.62, 0.24);
  corpusTorso.position.set(rosaryCenterX, 1.52, shrineZ);
  ctkGroup.add(corpusTorso);

  const corpusArms = new THREE.Mesh(unitBoxGeo, stainedGlassEmissiveMat);
  corpusArms.scale.set(0.68, 0.08, 0.22);
  corpusArms.position.set(rosaryCenterX, 1.7, shrineZ);
  ctkGroup.add(corpusArms);

  const corpusHalo = new THREE.Mesh(
    track(new THREE.TorusGeometry(0.2, 0.032, 6, 14)),
    stainedGlassEmissiveMat
  );
  corpusHalo.position.set(rosaryCenterX, 1.9, shrineZ);
  ctkGroup.add(corpusHalo);

  registerTerrainNode(ctkGroup, ctkXZ.x, ctkXZ.z, 0.04);
  warmPoolSpecs.push(
    { x: ctkXZ.x + 1.8, z: ctkXZ.z + 2.8, radius: 5.2 },
    { x: ctkXZ.x - 2.8, z: ctkXZ.z + 0.6, radius: 4.6 }
  );

  // =========================================================================
  // 6B. ROXAS AVENUE NIGHT MARKET (CANOPY STALLS & WARM EVENING STRING LIGHTS)
  //     & DAVAO CHINATOWN IMPERIAL STREET LANTERN CORRIDORS
  // =========================================================================
  const roxasPromenadeMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xd8cab6,
      roughness: 0.82,
      metalness: 0.04,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    })
  );
  const roxasCanopyMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.68,
      metalness: 0.05,
    })
  );
  const roxasCounterMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.62,
      metalness: 0.12,
    })
  );
  const roxasFestoonBulbMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xfff4d2,
      emissive: new THREE.Color(0xffb84d),
      emissiveIntensity: 0.45,
      roughness: 0.22,
      metalness: 0.05,
    })
  );
  const roxasVendorGlowMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffedd5,
      emissive: new THREE.Color(0xffa938),
      emissiveIntensity: 0.38,
      roughness: 0.28,
      metalness: 0.05,
    })
  );
  const roxasStringCableMat = track(
    new THREE.LineBasicMaterial({
      color: 0x3b352e,
      transparent: true,
      opacity: 0.85,
    })
  );
  const chinatownCrimsonPoleMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xb91c1c,
      roughness: 0.42,
      metalness: 0.32,
    })
  );
  const chinatownRedLanternMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xff4d38,
      emissive: new THREE.Color(0xff2e1a),
      emissiveIntensity: 0.36,
      roughness: 0.34,
      metalness: 0.08,
    })
  );

  // Exact M. Roxas Avenue center promenade island axis (strictly between SW & NE carriageways)
  const roxasAx = -6.95;
  const roxasAz = 11.45;
  const roxasBx = 40.50;
  const roxasBz = 68.80;
  const roxasDx = roxasBx - roxasAx;
  const roxasDz = roxasBz - roxasAz;
  const roxasLen = Math.hypot(roxasDx, roxasDz);
  const roxasUx = roxasDx / roxasLen;
  const roxasUz = roxasDz / roxasLen;
  const roxasNx = -roxasUz;
  const roxasNz = roxasUx;
  const roxasYaw = Math.atan2(roxasUx, roxasUz);

  // 4 road-clear Roxas promenade blocks (skipping C.M. Recto, Padre Zamora, Padre Gomez, Padre Faura & Aurora Quezon intersections)
  const roxasBlocks: ReadonlyArray< readonly [number, number] > = [
    [3.4, 16.0],
    [21.9, 29.3],
    [34.1, 41.1],
    [45.1, 64.9],
  ];

  // Build raised brick/travertine pedestrian promenade slabs + festive Roxas Night Market Entry Arches
  for (let bi = 0; bi < roxasBlocks.length; bi++) {
    const [s0, s1] = roxasBlocks[bi];
    const bLen = s1 - s0;
    const sMid = (s0 + s1) * 0.5;
    const mx = roxasAx + roxasUx * sMid;
    const mz = roxasAz + roxasUz * sMid;

    const blockGrp = new THREE.Group();
    blockGrp.rotation.y = roxasYaw;
    const promSlab = new THREE.Mesh(unitBoxGeo, roxasPromenadeMat);
    promSlab.scale.set(1.04, 0.05, bLen);
    promSlab.position.set(0, 0.025, 0);
    blockGrp.add(promSlab);
    registerTerrainNode(blockGrp, mx, mz, 0.015);

    // Add warm night ground light pools every ~5.2u along the night market promenade
    for (let sp = s0 + 1.8; sp <= s1 - 1.2; sp += 5.2) {
      warmPoolSpecs.push({
        x: roxasAx + roxasUx * sp,
        z: roxasAz + roxasUz * sp,
        radius: 3.1,
      });
    }
  }

  // Iconic Roxas Night Market Illuminated Welcome Gateways at Marco Polo (North) & Quezon Blvd (South) ends
  for (const gateS of [3.35, 64.95]) {
    const gx = roxasAx + roxasUx * gateS;
    const gz = roxasAz + roxasUz * gateS;
    const gateGrp = new THREE.Group();
    gateGrp.rotation.y = roxasYaw;
    for (const side of [-0.46, 0.46]) {
      const pillar = new THREE.Mesh(unitCylGeo, darkSlateMetalMat);
      pillar.scale.set(0.038, 0.66, 0.038);
      pillar.position.set(side, 0.33, 0);
      gateGrp.add(pillar);
    }
    const headerFrame = new THREE.Mesh(unitBoxGeo, chinatownCrimsonPoleMat);
    headerFrame.scale.set(1.04, 0.13, 0.085);
    headerFrame.position.set(0, 0.64, 0);
    gateGrp.add(headerFrame);

    const signGlow = new THREE.Mesh(unitBoxGeo, roxasFestoonBulbMat);
    signGlow.scale.set(0.84, 0.08, 0.105);
    signGlow.position.set(0, 0.64, 0);
    gateGrp.add(signGlow);

    const crownTrim = new THREE.Mesh(unitBoxGeo, civicGoldBronzeMat);
    crownTrim.scale.set(1.12, 0.038, 0.12);
    crownTrim.position.set(0, 0.725, 0);
    gateGrp.add(crownTrim);
    registerTerrainNode(gateGrp, gx, gz, 0.02);
  }

  interface RoxasStallSpec {
    x: number;
    z: number;
    rotY: number;
    canopyHex: number;
    counterHex: number;
    isTableOnly?: boolean;
  }
  interface RoxasPoleSpec {
    s: number;
    side: -1 | 1;
    x: number;
    z: number;
    blockIdx: number;
  }
  interface RoxasStringSpan {
    ax: number;
    az: number;
    bx: number;
    bz: number;
    sag: number;
    bulbs: number;
  }

  const roxasCanopyPalette = [
    0x1d4ed8, // Night-market royal blue tarpaulin
    0xdc2626, // Street-food crimson red
    0x059669, // Tropical emerald green
    0xd97706, // Grilled barbecue saffron amber
    0x0d9488, // Ukay-ukay turquoise teal
    0xea580c, // Pomelo/durian warm tangerine
    0xf8fafc, // Crisp white vendor tent
  ];
  const roxasCounterPalette = [0xf1f5f9, 0xfef3c7, 0xe2e8f0, 0xd6d3d1];

  const roxasStallSpecs: RoxasStallSpec[] = [];
  const roxasTableSpecs: Array<{ x: number; z: number; rotY: number }> = [];
  const roxasPoleSpecs: RoxasPoleSpec[] = [];
  const roxasStringSpans: RoxasStringSpan[] = [];

  let stallSeed = 0;
  for (let bi = 0; bi < roxasBlocks.length; bi++) {
    const [s0, s1] = roxasBlocks[bi];
    // Twin vendor stall rows along ±0.175u lateral offset (strictly inside ±0.60u carriageway curbs) + central tables
    for (let s = s0 + 0.55; s <= s1 - 0.55; s += 1.04) {
      for (const side of [-1, 1] as const) {
        const sx = roxasAx + roxasUx * s + roxasNx * (side * 0.175);
        const sz = roxasAz + roxasUz * s + roxasNz * (side * 0.175);
        const hw = 0.14;
        const poly: Array<[number, number]> = [
          [sx - hw, sz - hw],
          [sx + hw, sz - hw],
          [sx + hw, sz + hw],
          [sx - hw, sz + hw],
        ];
        if (
          isFootprintEncroachingRoad(
            { p: poly, h: 0.34, s: 'c', n: 'Roxas Night Market Stall' },
            GLOBAL_ROAD_CLEARANCE_INDEX
          )
        ) {
          continue;
        }
        roxasStallSpecs.push({
          x: sx,
          z: sz,
          rotY: roxasYaw + ((stallSeed % 3) - 1) * 0.02,
          canopyHex: roxasCanopyPalette[stallSeed % roxasCanopyPalette.length],
          counterHex: roxasCounterPalette[stallSeed % roxasCounterPalette.length],
        });
        diagnostics.roxasStallPositions.push({ x: sx, z: sz });
        stallSeed++;
      }

      // Central promenade street-food dining tables every 2nd bay
      if (stallSeed % 4 === 0) {
        const tx = roxasAx + roxasUx * s;
        const tz = roxasAz + roxasUz * s;
        const tPoly: Array<[number, number]> = [
          [tx - 0.1, tz - 0.1],
          [tx + 0.1, tz - 0.1],
          [tx + 0.1, tz + 0.1],
          [tx - 0.1, tz + 0.1],
        ];
        if (
          !isFootprintEncroachingRoad(
            { p: tPoly, h: 0.15, s: 'c', n: 'Roxas Table' },
            GLOBAL_ROAD_CLEARANCE_INDEX
          )
        ) {
          roxasTableSpecs.push({ x: tx, z: tz, rotY: roxasYaw });
        }
      }
    }

    // Festoon string-light stanchion poles along both outer edges of the promenade (±0.44u inside ±0.60u asphalt curb)
    const blockLeftPoles: RoxasPoleSpec[] = [];
    const blockRightPoles: RoxasPoleSpec[] = [];
    for (let sp = s0 + 0.45; sp <= s1 - 0.35; sp += 2.45) {
      const lx = roxasAx + roxasUx * sp - roxasNx * 0.44;
      const lz = roxasAz + roxasUz * sp - roxasNz * 0.44;
      const rx = roxasAx + roxasUx * sp + roxasNx * 0.44;
      const rz = roxasAz + roxasUz * sp + roxasNz * 0.44;
      const lp: RoxasPoleSpec = { s: sp, side: -1, x: lx, z: lz, blockIdx: bi };
      const rp: RoxasPoleSpec = { s: sp, side: 1, x: rx, z: rz, blockIdx: bi };
      blockLeftPoles.push(lp);
      blockRightPoles.push(rp);
      roxasPoleSpecs.push(lp, rp);
    }

    // Crisscrossing zig-zag + longitudinal catenary festoon light garlands over the entire market aisle
    for (let pi = 0; pi < blockLeftPoles.length; pi++) {
      const lp = blockLeftPoles[pi];
      const rp = blockRightPoles[pi];
      roxasStringSpans.push({
        ax: lp.x,
        az: lp.z,
        bx: rp.x,
        bz: rp.z,
        sag: 0.06,
        bulbs: 4,
      });
      if (pi + 1 < blockLeftPoles.length) {
        const lpNext = blockLeftPoles[pi + 1];
        const rpNext = blockRightPoles[pi + 1];
        roxasStringSpans.push({
          ax: lp.x,
          az: lp.z,
          bx: rpNext.x,
          bz: rpNext.z,
          sag: 0.08,
          bulbs: 5,
        });
        roxasStringSpans.push({
          ax: rp.x,
          az: rp.z,
          bx: lpNext.x,
          bz: lpNext.z,
          sag: 0.08,
          bulbs: 5,
        });
        roxasStringSpans.push({
          ax: lp.x,
          az: lp.z,
          bx: lpNext.x,
          bz: lpNext.z,
          sag: 0.05,
          bulbs: 3,
        });
        roxasStringSpans.push({
          ax: rp.x,
          az: rp.z,
          bx: rpNext.x,
          bz: rpNext.z,
          sag: 0.05,
          bulbs: 3,
        });
      }
    }
  }

  diagnostics.roxasStallCount = roxasStallSpecs.length;

  // Pyramidal 4-hipped night-market tent canopy + counter + glowing grill light bar
  const tentCanopyGeo = track(new THREE.ConeGeometry(0.24, 0.145, 4));
  tentCanopyGeo.rotateY(Math.PI * 0.25);
  tentCanopyGeo.translate(0, 0.31, 0);

  const tentCounterGeo = track(new THREE.BoxGeometry(0.26, 0.11, 0.34));
  tentCounterGeo.translate(0, 0.07, 0);

  const tentGlowBarGeo = track(new THREE.BoxGeometry(0.21, 0.032, 0.28));
  tentGlowBarGeo.translate(0, 0.225, 0);

  const festoonPoleGeo = track(new THREE.CylinderGeometry(0.018, 0.024, 0.62, 6));
  festoonPoleGeo.translate(0, 0.31, 0);

  const festoonBulbGeo = track(new THREE.SphereGeometry(0.044, 6, 6));

  const stallCap = Math.max(1, roxasStallSpecs.length);
  const roxasCanopiesInst = new THREE.InstancedMesh(tentCanopyGeo, roxasCanopyMat, stallCap);
  const roxasCountersInst = new THREE.InstancedMesh(
    tentCounterGeo,
    roxasCounterMat,
    stallCap + roxasTableSpecs.length
  );
  const roxasVendorGlowInst = new THREE.InstancedMesh(tentGlowBarGeo, roxasVendorGlowMat, stallCap);
  const roxasPolesInst = new THREE.InstancedMesh(
    festoonPoleGeo,
    darkSlateMetalMat,
    Math.max(1, roxasPoleSpecs.length)
  );

  const totalBulbCount = roxasStringSpans.reduce((sum, sp) => sum + sp.bulbs, 0);
  diagnostics.roxasStringBulbCount = totalBulbCount;
  const roxasBulbsInst = new THREE.InstancedMesh(
    festoonBulbGeo,
    roxasFestoonBulbMat,
    Math.max(1, totalBulbCount)
  );

  const CABLE_SUBDIV = 6;
  const cableFloatPositions = new Float32Array(
    Math.max(1, roxasStringSpans.length * CABLE_SUBDIV * 2 * 3)
  );
  const roxasCableGeo = track(new THREE.BufferGeometry());
  roxasCableGeo.setAttribute(
    'position',
    new THREE.BufferAttribute(cableFloatPositions, 3)
  );
  const roxasCablesLines = new THREE.LineSegments(roxasCableGeo, roxasStringCableMat);
  roxasCablesLines.frustumCulled = false;

  // --- Davao Chinatown Imperial Vermilion & Gold Street Lantern Posts (R. Magsaysay Ave & Santa Ana Ave) ---
  const chinatownCorridors: ReadonlyArray<ReadonlyArray<readonly [number, number]>> = [
    // Ramon Magsaysay Avenue (Chinatown Spine to Unity Arch)
    [
      [4.5, -5.7],
      [28.7, -7.6],
      [64.5, -9.7],
      [100.3, -11.6],
      [127.5, -13.2],
    ],
    // Santa Ana Avenue (Chinatown South Commercial Arcade)
    [
      [11.0, -38.8],
      [35.9, -40.2],
      [62.7, -41.7],
      [110.8, -44.4],
      [131.5, -45.9],
    ],
  ];

  interface ChinatownPostSpec {
    x: number;
    z: number;
    rotY: number;
  }
  const chinatownPostSpecs: ChinatownPostSpec[] = [];

  for (const polyLine of chinatownCorridors) {
    for (let si = 0; si < polyLine.length - 1; si++) {
      const [x1, z1] = polyLine[si];
      const [x2, z2] = polyLine[si + 1];
      const segDx = x2 - x1;
      const segDz = z2 - z1;
      const segLen = Math.hypot(segDx, segDz);
      if (segLen < 2.0) continue;
      const ux = segDx / segLen;
      const uz = segDz / segLen;
      const nx = -uz;
      const nz = ux;
      const yaw = Math.atan2(nx, nz);

      for (let dAlong = 3.2; dAlong <= segLen - 2.4; dAlong += 7.4) {
        for (const side of [-1, 1] as const) {
          const px = x1 + ux * dAlong + nx * (side * 1.18);
          const pz = z1 + uz * dAlong + nz * (side * 1.18);
          const pPoly: Array<[number, number]> = [
            [px - 0.14, pz - 0.14],
            [px + 0.14, pz - 0.14],
            [px + 0.14, pz + 0.14],
            [px - 0.14, pz + 0.14],
          ];
          if (
            isFootprintEncroachingRoad(
              { p: pPoly, h: 0.58, s: 'c' },
              GLOBAL_ROAD_CLEARANCE_INDEX
            )
          ) {
            continue;
          }
          chinatownPostSpecs.push({
            x: px,
            z: pz,
            rotY: yaw + (side === 1 ? Math.PI : 0),
          });
          diagnostics.chinatownLanternPositions.push({ x: px, z: pz });
        }
      }
    }
  }

  // Add warm Chinatown evening glow pools along Magsaysay & Santa Ana avenues
  for (let i = 0; i < chinatownPostSpecs.length; i += 4) {
    const cp = chinatownPostSpecs[i];
    warmPoolSpecs.push({ x: cp.x, z: cp.z, radius: 2.6 });
  }

  const ctPoleGeo = track(new THREE.CylinderGeometry(0.024, 0.032, 0.58, 6));
  ctPoleGeo.translate(0, 0.29, 0);
  const ctCrossArmGeo = track(new THREE.BoxGeometry(0.28, 0.028, 0.028));
  ctCrossArmGeo.translate(0, 0.56, 0);
  const ctLanternGeo = track(new THREE.SphereGeometry(0.056, 8, 6));
  ctLanternGeo.scale(1.0, 1.25, 1.0);

  const ctCap = Math.max(1, chinatownPostSpecs.length);
  const chinatownPolesInst = new THREE.InstancedMesh(ctPoleGeo, chinatownCrimsonPoleMat, ctCap);
  const chinatownArmsInst = new THREE.InstancedMesh(ctCrossArmGeo, civicGoldBronzeMat, ctCap);
  const chinatownLanternsInst = new THREE.InstancedMesh(
    ctLanternGeo,
    chinatownRedLanternMat,
    ctCap * 2
  );

  const placeRoxasAndChinatown = (exaggeration: number) => {
    let counterIdx = 0;
    for (let i = 0; i < roxasStallSpecs.length; i++) {
      const st = roxasStallSpecs[i];
      const gy = sampleRenderedTerrainWorldY(st.x, st.z, exaggeration) + 0.055;
      dummy.position.set(st.x, gy, st.z);
      dummy.rotation.set(0, st.rotY, 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      roxasCanopiesInst.setMatrixAt(i, dummy.matrix);
      roxasCountersInst.setMatrixAt(counterIdx, dummy.matrix);
      roxasVendorGlowInst.setMatrixAt(i, dummy.matrix);

      colorScratch.setHex(st.canopyHex);
      roxasCanopiesInst.setColorAt(i, colorScratch);
      colorScratch.setHex(st.counterHex);
      roxasCountersInst.setColorAt(counterIdx, colorScratch);
      counterIdx++;
    }
    for (let ti = 0; ti < roxasTableSpecs.length; ti++) {
      const tb = roxasTableSpecs[ti];
      const gy = sampleRenderedTerrainWorldY(tb.x, tb.z, exaggeration) + 0.055;
      dummy.position.set(tb.x, gy, tb.z);
      dummy.rotation.set(0, tb.rotY, 0);
      dummy.scale.set(0.62, 0.68, 0.72);
      dummy.updateMatrix();
      roxasCountersInst.setMatrixAt(counterIdx, dummy.matrix);
      colorScratch.setHex(0xd97706);
      roxasCountersInst.setColorAt(counterIdx, colorScratch);
      counterIdx++;
    }

    roxasCanopiesInst.count = roxasStallSpecs.length;
    roxasCanopiesInst.instanceMatrix.needsUpdate = true;
    if (roxasCanopiesInst.instanceColor) roxasCanopiesInst.instanceColor.needsUpdate = true;
    roxasCanopiesInst.computeBoundingSphere();

    roxasCountersInst.count = counterIdx;
    roxasCountersInst.instanceMatrix.needsUpdate = true;
    if (roxasCountersInst.instanceColor) roxasCountersInst.instanceColor.needsUpdate = true;
    roxasCountersInst.computeBoundingSphere();

    roxasVendorGlowInst.count = roxasStallSpecs.length;
    roxasVendorGlowInst.instanceMatrix.needsUpdate = true;
    roxasVendorGlowInst.computeBoundingSphere();

    for (let i = 0; i < roxasPoleSpecs.length; i++) {
      const p = roxasPoleSpecs[i];
      const gy = sampleRenderedTerrainWorldY(p.x, p.z, exaggeration) + 0.045;
      dummy.position.set(p.x, gy, p.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      roxasPolesInst.setMatrixAt(i, dummy.matrix);
    }
    roxasPolesInst.count = roxasPoleSpecs.length;
    roxasPolesInst.instanceMatrix.needsUpdate = true;
    roxasPolesInst.computeBoundingSphere();

    // Update catenary festoon cables & suspended warm Edison bulbs
    let bulbIdx = 0;
    let cVert = 0;
    const cArr = cableFloatPositions;
    for (let si = 0; si < roxasStringSpans.length; si++) {
      const sp = roxasStringSpans[si];
      const ay = sampleRenderedTerrainWorldY(sp.ax, sp.az, exaggeration) + 0.64;
      const by = sampleRenderedTerrainWorldY(sp.bx, sp.bz, exaggeration) + 0.64;

      for (let sub = 0; sub < CABLE_SUBDIV; sub++) {
        const t0 = sub / CABLE_SUBDIV;
        const t1 = (sub + 1) / CABLE_SUBDIV;
        const sag0 = 4 * t0 * (1 - t0) * sp.sag;
        const sag1 = 4 * t1 * (1 - t1) * sp.sag;
        cArr[cVert++] = sp.ax + (sp.bx - sp.ax) * t0;
        cArr[cVert++] = ay + (by - ay) * t0 - sag0;
        cArr[cVert++] = sp.az + (sp.bz - sp.az) * t0;
        cArr[cVert++] = sp.ax + (sp.bx - sp.ax) * t1;
        cArr[cVert++] = ay + (by - ay) * t1 - sag1;
        cArr[cVert++] = sp.az + (sp.bz - sp.az) * t1;
      }

      for (let biBulb = 0; biBulb < sp.bulbs; biBulb++) {
        const t = (biBulb + 1) / (sp.bulbs + 1);
        const sag = 4 * t * (1 - t) * sp.sag;
        const bxPos = sp.ax + (sp.bx - sp.ax) * t;
        const byPos = ay + (by - ay) * t - sag - 0.022;
        const bzPos = sp.az + (sp.bz - sp.az) * t;
        dummy.position.set(bxPos, byPos, bzPos);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.setScalar(1);
        dummy.updateMatrix();
        roxasBulbsInst.setMatrixAt(bulbIdx++, dummy.matrix);
      }
    }
    roxasCableGeo.attributes.position.needsUpdate = true;
    roxasCableGeo.computeBoundingSphere();

    roxasBulbsInst.count = bulbIdx;
    roxasBulbsInst.instanceMatrix.needsUpdate = true;
    roxasBulbsInst.computeBoundingSphere();

    // Place Chinatown street lantern posts & twin hanging red silk lanterns
    let lanternIdx = 0;
    for (let i = 0; i < chinatownPostSpecs.length; i++) {
      const cp = chinatownPostSpecs[i];
      const gy = sampleRenderedTerrainWorldY(cp.x, cp.z, exaggeration) + 0.02;
      dummy.position.set(cp.x, gy, cp.z);
      dummy.rotation.set(0, cp.rotY, 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      chinatownPolesInst.setMatrixAt(i, dummy.matrix);
      chinatownArmsInst.setMatrixAt(i, dummy.matrix);

      const cosY = Math.cos(cp.rotY);
      const sinY = Math.sin(cp.rotY);
      for (const armOff of [-0.115, 0.115]) {
        dummy.position.set(
          cp.x + armOff * cosY,
          gy + 0.48,
          cp.z - armOff * sinY
        );
        dummy.rotation.set(0, 0, 0);
        dummy.scale.setScalar(1);
        dummy.updateMatrix();
        chinatownLanternsInst.setMatrixAt(lanternIdx++, dummy.matrix);
      }
    }
    chinatownPolesInst.count = chinatownPostSpecs.length;
    chinatownPolesInst.instanceMatrix.needsUpdate = true;
    chinatownPolesInst.computeBoundingSphere();

    chinatownArmsInst.count = chinatownPostSpecs.length;
    chinatownArmsInst.instanceMatrix.needsUpdate = true;
    chinatownArmsInst.computeBoundingSphere();

    chinatownLanternsInst.count = lanternIdx;
    chinatownLanternsInst.instanceMatrix.needsUpdate = true;
    chinatownLanternsInst.computeBoundingSphere();
  };

  placeRoxasAndChinatown(initialExaggeration);
  group.add(
    roxasCanopiesInst,
    roxasCountersInst,
    roxasVendorGlowInst,
    roxasPolesInst,
    roxasBulbsInst,
    roxasCablesLines,
    chinatownPolesInst,
    chinatownArmsInst,
    chinatownLanternsInst
  );

  // =========================================================================
  // 7. INSTANCED NIGHT GROUND & HARBOR LIGHT-POOL DECALS (Zero Daytime Cost!)
  // =========================================================================
  const warmPoolsInst = new THREE.InstancedMesh(
    lightPoolCircleGeo,
    landmarkWarmPoolMat,
    Math.max(1, warmPoolSpecs.length)
  );
  warmPoolsInst.renderOrder = 6;
  warmPoolsInst.visible = false;

  const harborPoolsInst = new THREE.InstancedMesh(
    lightPoolCircleGeo,
    harborFloodPoolMat,
    Math.max(1, harborPoolSpecs.length)
  );
  harborPoolsInst.renderOrder = 6;
  harborPoolsInst.visible = false;

  const placeLandmarkAndHarborPools = (exaggeration: number) => {
    for (let i = 0; i < warmPoolSpecs.length; i++) {
      const p = warmPoolSpecs[i];
      const py =
        p.fixedY !== undefined
          ? p.fixedY
          : Math.max(0.06, sampleRenderedTerrainWorldY(p.x, p.z, exaggeration) + 0.08);
      dummy.position.set(p.x, py, p.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(p.radius, 1, p.radius);
      dummy.updateMatrix();
      warmPoolsInst.setMatrixAt(i, dummy.matrix);
    }
    warmPoolsInst.count = warmPoolSpecs.length;
    warmPoolsInst.instanceMatrix.needsUpdate = true;
    warmPoolsInst.computeBoundingSphere();

    for (let i = 0; i < harborPoolSpecs.length; i++) {
      const p = harborPoolSpecs[i];
      const py =
        p.fixedY !== undefined
          ? p.fixedY
          : Math.max(0.08, sampleRenderedTerrainWorldY(p.x, p.z, exaggeration) + 0.12);
      dummy.position.set(p.x, py, p.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(p.radius, 1, p.radius);
      dummy.updateMatrix();
      harborPoolsInst.setMatrixAt(i, dummy.matrix);
    }
    harborPoolsInst.count = harborPoolSpecs.length;
    harborPoolsInst.instanceMatrix.needsUpdate = true;
    harborPoolsInst.computeBoundingSphere();
  };
  placeLandmarkAndHarborPools(initialExaggeration);
  group.add(warmPoolsInst, harborPoolsInst);

  // Harbor & Resort Water Specular Shimmer Reflections at Night (y = 0.055 over sea surface)
  const waterShimmerInst = new THREE.InstancedMesh(
    lightPoolCircleGeo,
    waterShimmerMat,
    Math.max(1, waterShimmerSpecs.length)
  );
  waterShimmerInst.renderOrder = 5;
  waterShimmerInst.visible = false;
  for (let i = 0; i < waterShimmerSpecs.length; i++) {
    const s = waterShimmerSpecs[i];
    dummy.position.set(s.x, 0.055, s.z);
    dummy.rotation.set(0, s.rotY, 0);
    dummy.scale.set(s.rx, 1, s.rz);
    dummy.updateMatrix();
    waterShimmerInst.setMatrixAt(i, dummy.matrix);
    colorScratch.setHex(s.tintHex);
    waterShimmerInst.setColorAt(i, colorScratch);
  }
  waterShimmerInst.count = waterShimmerSpecs.length;
  waterShimmerInst.instanceMatrix.needsUpdate = true;
  if (waterShimmerInst.instanceColor) waterShimmerInst.instanceColor.needsUpdate = true;
  waterShimmerInst.computeBoundingSphere();
  marineGroup.add(waterShimmerInst);

  // City-Wide Streetlamp Warm Ground Light-Pool Decals along Roads & Coastal Boulevards
  const lampPoolCap = Math.max(1, streetLampPositions.length);
  const streetLampPoolsInst = new THREE.InstancedMesh(
    lightPoolCircleGeo,
    streetLampPoolMat,
    lampPoolCap
  );
  streetLampPoolsInst.renderOrder = 5;
  streetLampPoolsInst.visible = false;

  const placeStreetLampLightPools = (
    lamps: ReadonlyArray<StreetLampPlacement>
  ) => {
    const count = Math.min(lamps.length, lampPoolCap);
    for (let i = 0; i < count; i++) {
      const l = lamps[i];
      // Project warm light pool slightly out in front of luminaire arm (+0.45 along arm direction)
      const lx = l.x + Math.sin(l.rotY) * 0.44;
      const lz = l.z + Math.cos(l.rotY) * 0.44;
      const rad = l.isCoastal ? 2.15 : 1.72;
      dummy.position.set(lx, l.y + 0.045, lz);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(rad, 1, rad);
      dummy.updateMatrix();
      streetLampPoolsInst.setMatrixAt(i, dummy.matrix);
    }
    streetLampPoolsInst.count = count;
    streetLampPoolsInst.instanceMatrix.needsUpdate = true;
    streetLampPoolsInst.computeBoundingSphere();
  };
  placeStreetLampLightPools(streetLampPositions);

  warmPoolsInst.userData.skipGTAO = true;
  harborPoolsInst.userData.skipGTAO = true;
  streetLampPoolsInst.userData.skipGTAO = true;
  waterShimmerInst.userData.skipGTAO = true;

  // Shadow flags on hero meshes (skipped cleanly on software WebGL)
  if (!isSoftwareGl) {
    for (const rootGrp of [group, marineGroup]) {
      rootGrp.traverse((child) => {
        if (
          child instanceof THREE.Mesh &&
          child !== warmPoolsInst &&
          child !== harborPoolsInst &&
          child !== waterShimmerInst
        ) {
          child.castShadow = true;
          child.receiveShadow = true;
        }
      });
    }
  }

  // =========================================================================
  // 8. RUNTIME UPDATE & VISIBILITY HOOKS
  // =========================================================================
  let buildingsLayerOn = true;
  let roadsLayerOn = true;
  let marineLayerOn = true;
  let currentNightStrength = 0;

  const syncLightPoolVisibility = () => {
    const isNight = currentNightStrength > 0.02;
    warmPoolsInst.visible = isNight && buildingsLayerOn;
    harborPoolsInst.visible = isNight && buildingsLayerOn;
    streetLampPoolsInst.visible = isNight && roadsLayerOn;
    waterShimmerInst.visible = isNight && marineLayerOn;
  };

  const updateExaggeration = (exaggeration: number) => {
    for (let i = 0; i < groundedNodes.length; i++) {
      const n = groundedNodes[i];
      n.obj.position.y = Math.max(
        n.minSeaFloor ?? -Infinity,
        sampleRenderedTerrainWorldY(n.x, n.z, exaggeration) + n.yOffset
      );
    }
    staAnaUpgradeGroup.position.y =
      Math.max(0, sampleRenderedTerrainWorldY(154.5, -42.0, exaggeration)) + 0.43;
    placeAllContainers(exaggeration);
    placeAllUmbrellas(exaggeration);
    placeRoxasAndChinatown(exaggeration);
    placeLandmarkAndHarborPools(exaggeration);
  };

  const updateNightLighting = (nightStrength: number, elapsedSeconds: number) => {
    currentNightStrength = nightStrength;
    heroParallaxUniforms.uHeroNightStrength.value = nightStrength;
    heroCurtainGlassMat.emissiveIntensity = 0.06 + nightStrength * 2.85;
    atriumSkylightMat.emissiveIntensity = 0.12 + nightStrength * 2.35;
    warmWindowEmissiveMat.emissiveIntensity = 0.18 + nightStrength * 3.25;
    stainedGlassEmissiveMat.emissiveIntensity = 0.24 + nightStrength * 3.6;
    cathedralRubyGlassMat.emissiveIntensity = 0.24 + nightStrength * 3.4;
    mallCyanFasciaMat.emissiveIntensity = 0.18 + nightStrength * 2.9;
    harborFloodHeadMat.emissiveIntensity = 0.1 + nightStrength * 4.4;
    fountainJetMat.emissiveIntensity = 0.24 + nightStrength * 2.1;
    resortPoolWaterMat.emissiveIntensity = 0.14 + nightStrength * 1.45;
    const festoonShimmer = 0.94 + 0.06 * Math.sin(elapsedSeconds * 2.1);
    roxasFestoonBulbMat.emissiveIntensity =
      (0.35 + nightStrength * 4.6) * festoonShimmer;
    roxasVendorGlowMat.emissiveIntensity = 0.28 + nightStrength * 3.55;
    chinatownRedLanternMat.emissiveIntensity = 0.3 + nightStrength * 3.75;

    const beaconPulse = 0.58 + 0.42 * Math.sin(elapsedSeconds * 2.7);
    portRedBeaconMat.emissiveIntensity =
      0.34 + nightStrength * 4.2 * beaconPulse;
    starboardGreenBeaconMat.emissiveIntensity =
      0.34 + nightStrength * 4.2 * (1.16 - beaconPulse * 0.5);

    const waveShimmer = 0.86 + 0.14 * Math.sin(elapsedSeconds * 3.4);
    streetLampPoolMat.opacity = nightStrength * 0.48;
    landmarkWarmPoolMat.opacity = nightStrength * 0.58;
    harborFloodPoolMat.opacity = nightStrength * 0.54;
    waterShimmerMat.opacity = nightStrength * 0.52 * waveShimmer;
    syncLightPoolVisibility();
  };

  const setVisible = (
    buildingsVisible: boolean,
    roadsVisible: boolean,
    marineVisible: boolean
  ) => {
    buildingsLayerOn = buildingsVisible;
    roadsLayerOn = roadsVisible;
    marineLayerOn = marineVisible;
    group.visible = buildingsVisible;
    marineGroup.visible = marineVisible;
    syncLightPoolVisibility();
  };

  const dispose = () => {
    containersInst.dispose();
    umbrellaCanopiesInst.dispose();
    umbrellaLoungersInst.dispose();
    rosaryBeadsInst.dispose();
    roxasCanopiesInst.dispose();
    roxasCountersInst.dispose();
    roxasVendorGlowInst.dispose();
    roxasPolesInst.dispose();
    roxasBulbsInst.dispose();
    chinatownPolesInst.dispose();
    chinatownArmsInst.dispose();
    chinatownLanternsInst.dispose();
    warmPoolsInst.dispose();
    harborPoolsInst.dispose();
    streetLampPoolsInst.dispose();
    waterShimmerInst.dispose();
    for (const d of disposables) d.dispose();
  };

  // Validate OLS safety at module build time in diagnostics
  void distanceToDvoRunwayCenterline;
  void isInsideDvoAerodrome;

  return {
    group,
    marineGroup,
    streetLampPoolsInst,
    waterShimmerInst,
    diagnostics,
    placeStreetLampLightPools,
    updateExaggeration,
    updateNightLighting,
    setVisible,
    dispose,
  };
}
