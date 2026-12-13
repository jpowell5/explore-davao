import * as THREE from 'three';
import {
  classifyRealBuilding,
  sanitizeBuildingRing,
  triangulatePolygonUpward,
  type BuildingRoofArchetype,
  type BuildingWallClass,
  type OrientedFootprintBox,
} from './buildingClassifier';
import {
  samalIslandMask,
  sampleCoastalSignedDistance,
  sampleRenderedTerrainWorldY,
  sampleTerrainHeightMeters,
} from './davaoGeo';
import { sampleBucanaBridgeProfile } from './bucanaBridge';
import {
  isInsideAnyRiverWater,
  isInsideDvoAerodrome,
  sampleRiverWaterSurfaceWorldY,
} from './hydrologyAndCoast';
import type { CoastalGroyneSpec, SwimmingPoolSpec } from './landmarkCompounds';
import { isMagsaysayTreeClearZone } from './magsaysayPark';
import {
  isTimesBeachTreeClearZone,
  sampleCoastalAtGradeFactor,
  sampleRotundaRoadwayWorldY,
} from './timesBeachEsplanade';
import {
  createCurvedLeafBoughGeometry,
  createPinnatePalmFrondGeometry,
  mergeBotanicalGeos,
} from './foliageTextures';

export type RealBuildingStyle = 'g' | 'h' | 'c' | 'r';

export type FloraSpecies = 'rain' | 'palm' | 'orchard' | 'emergent';

export interface RealBuildingFootprint {
  /** Compact polygon ring [[x, z], ...] in world units (1 unit = 10m) */
  p: Array<[number, number]>;
  /** Height in world units (1 unit = 10m) */
  h: number;
  /** Architectural PBR style: g=glass tower, h=hotel/condo, c=commercial/mall/civic, r=residential */
  s: RealBuildingStyle;
  /** Optional subtle hex wall tint override */
  t?: number;
  /** Optional roof hex tint override (for satellite-matched resort compounds) */
  rt?: number;
  /** Optional explicit roof archetype override */
  ra?: BuildingRoofArchetype;
  /** Optional explicit wall facade class override */
  wc?: BuildingWallClass;
  /** Optional real building name */
  n?: string;
}

export interface RealRoadSegment {
  t: 'coastal' | 'trunk' | 'primary' | 'secondary' | 'tertiary' | 'local';
  b: 0 | 1;
  n?: string;
  p: Array<[number, number]>;
}

export interface RealParkPolygon {
  k: 'park' | 'pitch' | 'wood' | 'orchard' | 'beach' | 'cemetery' | 'green';
  n?: string;
  a: number;
  p: Array<[number, number]>;
}

export interface RealParkTreeSeed {
  x: number;
  z: number;
  scale: number;
  species: FloraSpecies;
  tint: number;
}

export interface RoadsideShrubSeed {
  x: number;
  y: number;
  z: number;
  scale: number;
  rotY: number;
  tint: number;
}

export const REGIONAL_SECTOR_COUNT = 44;

/**
 * Partitions the 75km x 45km Davao–Samal–Malagos–Panabo–Carmen–Tagum world into 44 tight geographic sectors
 * so Three.js frustum-culls off-screen districts, towns & islands automatically in O(1).
 */
export function getRegionalSectorIndex(x: number, z: number): number {
  if (z <= -1450) {
    const zBand = z > -2250 ? 0 : z > -3050 ? 1 : z > -3850 ? 2 : 3;
    const xBand = x < 350 ? 0 : x < 1150 ? 1 : x < 1950 ? 2 : 3;
    return 28 + zBand * 4 + xBand;
  }
  if (x > 530 && samalIslandMask(x, z) > -25) {
    if (z < -420) return 24; // North Samal & Babak
    if (z < 80) return 25; // Central Samal (Caliclic, Limao, Peñaplata)
    if (z < 850) return 26; // South Samal & Pearl Farm / Malipano
    return 27; // Kaputian & Talikud Island
  }
  if (x < -1250) return z < -600 ? 0 : 1; // Calinan/Malagos vs Far South-West Foothills
  if (x < -560) {
    if (z < -350) return 2; // Tugbok / Los Amigos
    if (z < 150) return 3; // Mintal / Catalunan
    return 4; // Toril / Dumoy / Bago Gallera
  }
  if (z > 180) {
    if (x < -240) return 5; // Talomo / Bago Aplaya
    if (x < -115) return 6; // Ecoland West / Phase 4 / SM Davao
    return 7; // Kabacan / Bucana / Davao River Mouth
  }
  if (z > 20) {
    if (x < -140) return 8; // Matina Crossing / Pangi
    if (x < -35) return 9; // Bankerohan / Sandawa / SIR
    return 10; // Poblacion South / Boulevard / Piapi
  }
  if (z > -190) {
    if (x < -110) return 11; // Ma-a / Shrine Hills
    if (x < 20) return 12; // Poblacion / City Hall / Roxas / Father Selga
    if (x < 115) return 13; // Obrero / Torres / Gaisano
    return 14; // Sta. Ana / Agdao South / Magsaysay
  }
  if (z > -430) {
    if (x < -60) return 15; // Ma-a North / Diversion
    if (x < 95) return 16; // Bajada / Abreeza / SPMC
    if (x < 245) return 17; // Agdao North / R. Castillo / Damosa
    return 18; // Lanang / SM Lanang / Waterfront Insular / Dusit
  }
  if (z > -780) {
    if (x < 80) return 19; // Buhangin / Tigatto
    if (x < 260) return 20; // Cabantian / Indangan
    return 21; // Sasa / DVO Airport / Old Airport
  }
  return x < 250 ? 22 : 23; // Mandug / Callawa vs Panacan / Tibungco / Bunawan
}

export function pointInPolygon(
  x: number,
  z: number,
  ring: Array<[number, number]>
): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0];
    const zi = ring[i][1];
    const xj = ring[j][0];
    const zj = ring[j][1];
    const intersect =
      zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi + 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function signedPolygonArea(ring: Array<[number, number]>): number {
  let area = 0;
  for (let i = 0; i < ring.length; i++) {
    const [x1, z1] = ring[i];
    const [x2, z2] = ring[(i + 1) % ring.length];
    area += x1 * z2 - x2 * z1;
  }
  return area * 0.5;
}

function polygonCentroid(ring: Array<[number, number]>): [number, number] {
  let sx = 0;
  let sz = 0;
  for (let i = 0; i < ring.length; i++) {
    sx += ring[i][0];
    sz += ring[i][1];
  }
  return [sx / ring.length, sz / ring.length];
}

function setSmartIndex(geo: THREE.BufferGeometry, idx: number[]) {
  const vertCount = geo.attributes.position
    ? geo.attributes.position.count
    : 0;
  if (vertCount > 65535) {
    geo.setIndex(new THREE.Uint32BufferAttribute(idx, 1));
  } else {
    geo.setIndex(new THREE.Uint16BufferAttribute(idx, 1));
  }
}

function isConvexQuad(ring: Array<[number, number]>): boolean {
  let sign = 0;
  for (let i = 0; i < 4; i++) {
    const [x0, z0] = ring[i];
    const [x1, z1] = ring[(i + 1) % 4];
    const [x2, z2] = ring[(i + 2) % 4];
    const cross = (x1 - x0) * (z2 - z1) - (z1 - z0) * (x2 - x1);
    if (Math.abs(cross) < 1e-5) return false;
    const s = cross > 0 ? 1 : -1;
    if (sign === 0) sign = s;
    else if (sign !== s) return false;
  }
  return true;
}

type GeoAccum = {
  pos: Float32Array;
  norm: Float32Array;
  uv: Float32Array;
  col: Float32Array;
  idx: Uint32Array;
  vCount: number;
  vCap: number;
  iCount: number;
  iCap: number;
};

function makeGeoAccum(initialVertCap = 1024, initialIdxCap = 1536): GeoAccum {
  return {
    pos: new Float32Array(initialVertCap * 3),
    norm: new Float32Array(initialVertCap * 3),
    uv: new Float32Array(initialVertCap * 2),
    col: new Float32Array(initialVertCap * 3),
    idx: new Uint32Array(initialIdxCap),
    vCount: 0,
    vCap: initialVertCap,
    iCount: 0,
    iCap: initialIdxCap,
  };
}

function ensureGeoVerts(acc: GeoAccum, addVerts: number) {
  const needed = acc.vCount + addVerts;
  if (needed <= acc.vCap) return;
  let nextCap = acc.vCap * 2;
  while (nextCap < needed) nextCap *= 2;
  const nextPos = new Float32Array(nextCap * 3);
  nextPos.set(acc.pos.subarray(0, acc.vCount * 3));
  acc.pos = nextPos;
  const nextNorm = new Float32Array(nextCap * 3);
  nextNorm.set(acc.norm.subarray(0, acc.vCount * 3));
  acc.norm = nextNorm;
  const nextUv = new Float32Array(nextCap * 2);
  nextUv.set(acc.uv.subarray(0, acc.vCount * 2));
  acc.uv = nextUv;
  const nextCol = new Float32Array(nextCap * 3);
  nextCol.set(acc.col.subarray(0, acc.vCount * 3));
  acc.col = nextCol;
  acc.vCap = nextCap;
}

function ensureGeoIndices(acc: GeoAccum, addIdx: number) {
  const needed = acc.iCount + addIdx;
  if (needed <= acc.iCap) return;
  let nextCap = acc.iCap * 2;
  while (nextCap < needed) nextCap *= 2;
  const nextIdx = new Uint32Array(nextCap);
  nextIdx.set(acc.idx.subarray(0, acc.iCount));
  acc.idx = nextIdx;
  acc.iCap = nextCap;
}

function finalizeGeoAccum(acc: GeoAccum): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  const vc = acc.vCount;
  const ic = acc.iCount;
  geo.setAttribute(
    'position',
    new THREE.BufferAttribute(acc.pos.slice(0, vc * 3), 3)
  );
  geo.setAttribute(
    'normal',
    new THREE.BufferAttribute(acc.norm.slice(0, vc * 3), 3)
  );
  geo.setAttribute('uv', new THREE.BufferAttribute(acc.uv.slice(0, vc * 2), 2));
  geo.setAttribute(
    'color',
    new THREE.BufferAttribute(acc.col.slice(0, vc * 3), 3)
  );
  if (vc > 65535) {
    geo.setIndex(new THREE.BufferAttribute(acc.idx.slice(0, ic), 1));
  } else {
    const u16 = new Uint16Array(ic);
    for (let i = 0; i < ic; i++) u16[i] = acc.idx[i];
    geo.setIndex(new THREE.BufferAttribute(u16, 1));
  }
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Emits a 3D triangle whose winding and normal are mathematically guaranteed to point
 * toward `(outX, outY, outZ)` (`dot(cross, out) > 0`), eliminating backface-culled holes.
 */
function emitOrientedTri(
  acc: GeoAccum,
  x0: number,
  y0: number,
  z0: number,
  x1: number,
  y1: number,
  z1: number,
  x2: number,
  y2: number,
  z2: number,
  u0: number,
  v0: number,
  u1: number,
  v1: number,
  u2: number,
  v2: number,
  outX: number,
  outY: number,
  outZ: number,
  r: number,
  g: number,
  b: number
) {
  const ax = x1 - x0;
  const ay = y1 - y0;
  const az = z1 - z0;
  const bx = x2 - x0;
  const by = y2 - y0;
  const bz = z2 - z0;
  let nx = ay * bz - az * by;
  let ny = az * bx - ax * bz;
  let nz = ax * by - ay * bx;
  const len = Math.hypot(nx, ny, nz);
  if (len < 1e-7) return;
  nx /= len;
  ny /= len;
  nz /= len;

  const flip = nx * outX + ny * outY + nz * outZ < 0;
  if (flip) {
    nx = -nx;
    ny = -ny;
    nz = -nz;
  }

  ensureGeoVerts(acc, 3);
  ensureGeoIndices(acc, 3);
  const base = acc.vCount;
  const p3 = base * 3;
  const u2Off = base * 2;
  const pos = acc.pos;
  const norm = acc.norm;
  const uv = acc.uv;
  const col = acc.col;
  pos[p3] = x0; pos[p3 + 1] = y0; pos[p3 + 2] = z0;
  pos[p3 + 3] = x1; pos[p3 + 4] = y1; pos[p3 + 5] = z1;
  pos[p3 + 6] = x2; pos[p3 + 7] = y2; pos[p3 + 8] = z2;
  norm[p3] = nx; norm[p3 + 1] = ny; norm[p3 + 2] = nz;
  norm[p3 + 3] = nx; norm[p3 + 4] = ny; norm[p3 + 5] = nz;
  norm[p3 + 6] = nx; norm[p3 + 7] = ny; norm[p3 + 8] = nz;
  uv[u2Off] = u0; uv[u2Off + 1] = v0;
  uv[u2Off + 2] = u1; uv[u2Off + 3] = v1;
  uv[u2Off + 4] = u2; uv[u2Off + 5] = v2;
  col[p3] = r; col[p3 + 1] = g; col[p3 + 2] = b;
  col[p3 + 3] = r; col[p3 + 4] = g; col[p3 + 5] = b;
  col[p3 + 6] = r; col[p3 + 7] = g; col[p3 + 8] = b;
  acc.vCount = base + 3;

  const ic = acc.iCount;
  const idx = acc.idx;
  if (flip) {
    idx[ic] = base; idx[ic + 1] = base + 2; idx[ic + 2] = base + 1;
  } else {
    idx[ic] = base; idx[ic + 1] = base + 1; idx[ic + 2] = base + 2;
  }
  acc.iCount = ic + 3;
}

/**
 * Emits a 3D quad `(p0, p1, p2, p3)` whose winding and normal are mathematically verified
 * against `(outX, outY, outZ)` so roof slopes, parapets, spires, and vaults never invert.
 */
function emitOrientedQuad(
  acc: GeoAccum,
  x0: number,
  y0: number,
  z0: number,
  x1: number,
  y1: number,
  z1: number,
  x2: number,
  y2: number,
  z2: number,
  x3: number,
  y3: number,
  z3: number,
  u0: number,
  v0: number,
  u1: number,
  v1: number,
  outX: number,
  outY: number,
  outZ: number,
  r: number,
  g: number,
  b: number
) {
  const ax = x1 - x0;
  const ay = y1 - y0;
  const az = z1 - z0;
  const bx = x2 - x0;
  const by = y2 - y0;
  const bz = z2 - z0;
  let nx = ay * bz - az * by;
  let ny = az * bx - ax * bz;
  let nz = ax * by - ay * bx;
  const len = Math.hypot(nx, ny, nz);
  if (len < 1e-7) return;
  nx /= len;
  ny /= len;
  nz /= len;

  const flip = nx * outX + ny * outY + nz * outZ < 0;
  if (flip) {
    nx = -nx;
    ny = -ny;
    nz = -nz;
  }

  ensureGeoVerts(acc, 4);
  ensureGeoIndices(acc, 6);
  const base = acc.vCount;
  const p3 = base * 3;
  const u2Off = base * 2;
  const pos = acc.pos;
  const norm = acc.norm;
  const uv = acc.uv;
  const col = acc.col;
  pos[p3] = x0; pos[p3 + 1] = y0; pos[p3 + 2] = z0;
  pos[p3 + 3] = x1; pos[p3 + 4] = y1; pos[p3 + 5] = z1;
  pos[p3 + 6] = x2; pos[p3 + 7] = y2; pos[p3 + 8] = z2;
  pos[p3 + 9] = x3; pos[p3 + 10] = y3; pos[p3 + 11] = z3;
  norm[p3] = nx; norm[p3 + 1] = ny; norm[p3 + 2] = nz;
  norm[p3 + 3] = nx; norm[p3 + 4] = ny; norm[p3 + 5] = nz;
  norm[p3 + 6] = nx; norm[p3 + 7] = ny; norm[p3 + 8] = nz;
  norm[p3 + 9] = nx; norm[p3 + 10] = ny; norm[p3 + 11] = nz;
  uv[u2Off] = u0; uv[u2Off + 1] = v0;
  uv[u2Off + 2] = u1; uv[u2Off + 3] = v0;
  uv[u2Off + 4] = u1; uv[u2Off + 5] = v1;
  uv[u2Off + 6] = u0; uv[u2Off + 7] = v1;
  col[p3] = r; col[p3 + 1] = g; col[p3 + 2] = b;
  col[p3 + 3] = r; col[p3 + 4] = g; col[p3 + 5] = b;
  col[p3 + 6] = r; col[p3 + 7] = g; col[p3 + 8] = b;
  col[p3 + 9] = r; col[p3 + 10] = g; col[p3 + 11] = b;
  acc.vCount = base + 4;

  const ic = acc.iCount;
  const idx = acc.idx;
  if (flip) {
    idx[ic] = base; idx[ic + 1] = base + 2; idx[ic + 2] = base + 1;
    idx[ic + 3] = base; idx[ic + 4] = base + 3; idx[ic + 5] = base + 2;
  } else {
    idx[ic] = base; idx[ic + 1] = base + 1; idx[ic + 2] = base + 2;
    idx[ic + 3] = base; idx[ic + 4] = base + 2; idx[ic + 5] = base + 3;
  }
  acc.iCount = ic + 6;
}

/**
 * Emits a pitched roof slope quad where (p0, p1) lie along the lower eave and (p2, p3)
 * lie along the upper ridge, supporting independent trapezoidal UVs (zero rib shearing)
 * and subtle eave-to-ridge ambient/sunlight vertex shading.
 */
function emitPitchedSlopeQuad(
  acc: GeoAccum,
  x0: number,
  y0: number,
  z0: number,
  x1: number,
  y1: number,
  z1: number,
  x2: number,
  y2: number,
  z2: number,
  x3: number,
  y3: number,
  z3: number,
  u0: number,
  v0: number,
  u1: number,
  v1: number,
  u2: number,
  v2: number,
  u3: number,
  v3: number,
  outX: number,
  outY: number,
  outZ: number,
  r: number,
  g: number,
  b: number,
  eaveShade = 0.87,
  ridgeShade = 1.11
) {
  const ax = x1 - x0;
  const ay = y1 - y0;
  const az = z1 - z0;
  const bx = x2 - x0;
  const by = y2 - y0;
  const bz = z2 - z0;
  let nx = ay * bz - az * by;
  let ny = az * bx - ax * bz;
  let nz = ax * by - ay * bx;
  const len = Math.hypot(nx, ny, nz);
  if (len < 1e-7) return;
  nx /= len;
  ny /= len;
  nz /= len;

  const flip = nx * outX + ny * outY + nz * outZ < 0;
  if (flip) {
    nx = -nx;
    ny = -ny;
    nz = -nz;
  }

  ensureGeoVerts(acc, 4);
  ensureGeoIndices(acc, 6);
  const base = acc.vCount;
  const p3 = base * 3;
  const u2Off = base * 2;
  const pos = acc.pos;
  const norm = acc.norm;
  const uv = acc.uv;
  const col = acc.col;
  pos[p3] = x0; pos[p3 + 1] = y0; pos[p3 + 2] = z0;
  pos[p3 + 3] = x1; pos[p3 + 4] = y1; pos[p3 + 5] = z1;
  pos[p3 + 6] = x2; pos[p3 + 7] = y2; pos[p3 + 8] = z2;
  pos[p3 + 9] = x3; pos[p3 + 10] = y3; pos[p3 + 11] = z3;
  norm[p3] = nx; norm[p3 + 1] = ny; norm[p3 + 2] = nz;
  norm[p3 + 3] = nx; norm[p3 + 4] = ny; norm[p3 + 5] = nz;
  norm[p3 + 6] = nx; norm[p3 + 7] = ny; norm[p3 + 8] = nz;
  norm[p3 + 9] = nx; norm[p3 + 10] = ny; norm[p3 + 11] = nz;
  uv[u2Off] = u0; uv[u2Off + 1] = v0;
  uv[u2Off + 2] = u1; uv[u2Off + 3] = v1;
  uv[u2Off + 4] = u2; uv[u2Off + 5] = v2;
  uv[u2Off + 6] = u3; uv[u2Off + 7] = v3;

  const er = Math.min(1, r * eaveShade);
  const eg = Math.min(1, g * eaveShade);
  const eb = Math.min(1, b * eaveShade);
  const rr = Math.min(1, r * ridgeShade);
  const rg = Math.min(1, g * ridgeShade);
  const rb = Math.min(1, b * ridgeShade);
  col[p3] = er; col[p3 + 1] = eg; col[p3 + 2] = eb;
  col[p3 + 3] = er; col[p3 + 4] = eg; col[p3 + 5] = eb;
  col[p3 + 6] = rr; col[p3 + 7] = rg; col[p3 + 8] = rb;
  col[p3 + 9] = rr; col[p3 + 10] = rg; col[p3 + 11] = rb;
  acc.vCount = base + 4;

  const ic = acc.iCount;
  const idx = acc.idx;
  if (flip) {
    idx[ic] = base; idx[ic + 1] = base + 2; idx[ic + 2] = base + 1;
    idx[ic + 3] = base; idx[ic + 4] = base + 3; idx[ic + 5] = base + 2;
  } else {
    idx[ic] = base; idx[ic + 1] = base + 1; idx[ic + 2] = base + 2;
    idx[ic + 3] = base; idx[ic + 4] = base + 2; idx[ic + 5] = base + 3;
  }
  acc.iCount = ic + 6;
}

function emitPitchedSlopeTri(
  acc: GeoAccum,
  x0: number,
  y0: number,
  z0: number,
  x1: number,
  y1: number,
  z1: number,
  x2: number,
  y2: number,
  z2: number,
  u0: number,
  v0: number,
  u1: number,
  v1: number,
  u2: number,
  v2: number,
  outX: number,
  outY: number,
  outZ: number,
  r: number,
  g: number,
  b: number,
  eaveShade = 0.87,
  apexShade = 1.11
) {
  const ax = x1 - x0;
  const ay = y1 - y0;
  const az = z1 - z0;
  const bx = x2 - x0;
  const by = y2 - y0;
  const bz = z2 - z0;
  let nx = ay * bz - az * by;
  let ny = az * bx - ax * bz;
  let nz = ax * by - ay * bx;
  const len = Math.hypot(nx, ny, nz);
  if (len < 1e-7) return;
  nx /= len;
  ny /= len;
  nz /= len;

  const flip = nx * outX + ny * outY + nz * outZ < 0;
  if (flip) {
    nx = -nx;
    ny = -ny;
    nz = -nz;
  }

  ensureGeoVerts(acc, 3);
  ensureGeoIndices(acc, 3);
  const base = acc.vCount;
  const p3 = base * 3;
  const u2Off = base * 2;
  const pos = acc.pos;
  const norm = acc.norm;
  const uv = acc.uv;
  const col = acc.col;
  pos[p3] = x0; pos[p3 + 1] = y0; pos[p3 + 2] = z0;
  pos[p3 + 3] = x1; pos[p3 + 4] = y1; pos[p3 + 5] = z1;
  pos[p3 + 6] = x2; pos[p3 + 7] = y2; pos[p3 + 8] = z2;
  norm[p3] = nx; norm[p3 + 1] = ny; norm[p3 + 2] = nz;
  norm[p3 + 3] = nx; norm[p3 + 4] = ny; norm[p3 + 5] = nz;
  norm[p3 + 6] = nx; norm[p3 + 7] = ny; norm[p3 + 8] = nz;
  uv[u2Off] = u0; uv[u2Off + 1] = v0;
  uv[u2Off + 2] = u1; uv[u2Off + 3] = v1;
  uv[u2Off + 4] = u2; uv[u2Off + 5] = v2;

  const er = Math.min(1, r * eaveShade);
  const eg = Math.min(1, g * eaveShade);
  const eb = Math.min(1, b * eaveShade);
  const ar = Math.min(1, r * apexShade);
  const ag = Math.min(1, g * apexShade);
  const ab = Math.min(1, b * apexShade);
  col[p3] = er; col[p3 + 1] = eg; col[p3 + 2] = eb;
  col[p3 + 3] = er; col[p3 + 4] = eg; col[p3 + 5] = eb;
  col[p3 + 6] = ar; col[p3 + 7] = ag; col[p3 + 8] = ab;
  acc.vCount = base + 3;

  const ic = acc.iCount;
  const idx = acc.idx;
  if (flip) {
    idx[ic] = base; idx[ic + 1] = base + 2; idx[ic + 2] = base + 1;
  } else {
    idx[ic] = base; idx[ic + 1] = base + 1; idx[ic + 2] = base + 2;
  }
  acc.iCount = ic + 3;
}

/**
 * Appends an oriented 3D architectural box (column, bulkhead, spire tier, belfry, parapet post)
 * aligned to `(ux, uz)` and `(vx, vz)` with solid walls + top cap.
 */
function emitOrientedBox(
  wallAcc: GeoAccum,
  topAcc: GeoAccum,
  cx: number,
  cz: number,
  ux: number,
  uz: number,
  vx: number,
  vz: number,
  halfU: number,
  halfV: number,
  y0: number,
  y1: number,
  wr: number,
  wg: number,
  wb: number,
  tr: number,
  tg: number,
  tb: number,
  uvV0 = 0.008,
  uvV1 = 0.055
) {
  const c0x = cx - ux * halfU - vx * halfV;
  const c0z = cz - uz * halfU - vz * halfV;
  const c1x = cx + ux * halfU - vx * halfV;
  const c1z = cz + uz * halfU - vz * halfV;
  const c2x = cx + ux * halfU + vx * halfV;
  const c2z = cz + uz * halfU + vz * halfV;
  const c3x = cx - ux * halfU + vx * halfV;
  const c3z = cz - uz * halfU + vz * halfV;

  // 4 side walls
  emitOrientedQuad(
    wallAcc,
    c0x, y0, c0z, c1x, y0, c1z, c1x, y1, c1z, c0x, y1, c0z,
    0, uvV0, 0.25, uvV1, -vx, 0, -vz, wr, wg, wb
  );
  emitOrientedQuad(
    wallAcc,
    c1x, y0, c1z, c2x, y0, c2z, c2x, y1, c2z, c1x, y1, c1z,
    0, uvV0, 0.25, uvV1, ux, 0, uz, wr, wg, wb
  );
  emitOrientedQuad(
    wallAcc,
    c2x, y0, c2z, c3x, y0, c3z, c3x, y1, c3z, c2x, y1, c2z,
    0, uvV0, 0.25, uvV1, vx, 0, vz, wr, wg, wb
  );
  emitOrientedQuad(
    wallAcc,
    c3x, y0, c3z, c0x, y0, c0z, c0x, y1, c0z, c3x, y1, c3z,
    0, uvV0, 0.25, uvV1, -ux, 0, -uz, wr, wg, wb
  );
  // Top cap
  emitOrientedQuad(
    topAcc,
    c0x, y1, c0z, c1x, y1, c1z, c2x, y1, c2z, c3x, y1, c3z,
    0, 0, halfU * 0.5, halfV * 0.5, 0, 1, 0, tr, tg, tb
  );
}

function emitPolygonTopCap(
  acc: GeoAccum,
  ring: Array<[number, number]>,
  tris: ReadonlyArray<[number, number, number]>,
  y: number,
  r: number,
  g: number,
  b: number,
  uvScale = 0.28,
  clampVForSlope = false
) {
  if (tris.length === 0) return;
  ensureGeoVerts(acc, ring.length);
  ensureGeoIndices(acc, tris.length * 3);
  const base = acc.vCount;
  const pos = acc.pos;
  const norm = acc.norm;
  const uv = acc.uv;
  const col = acc.col;
  for (let i = 0; i < ring.length; i++) {
    const [x, z] = ring[i];
    const p3 = (base + i) * 3;
    const u2Off = (base + i) * 2;
    pos[p3] = x; pos[p3 + 1] = y; pos[p3 + 2] = z;
    norm[p3] = 0; norm[p3 + 1] = 1; norm[p3 + 2] = 0;
    uv[u2Off] = x * uvScale;
    uv[u2Off + 1] = clampVForSlope
      ? 0.22 + ((((z * uvScale) % 0.56) + 0.56) % 0.56)
      : z * uvScale;
    col[p3] = r; col[p3 + 1] = g; col[p3 + 2] = b;
  }
  acc.vCount = base + ring.length;

  let ic = acc.iCount;
  const idx = acc.idx;
  for (let t = 0; t < tris.length; t++) {
    const [a, bIdx, cIdx] = tris[t];
    idx[ic++] = base + a;
    idx[ic++] = base + bIdx;
    idx[ic++] = base + cIdx;
  }
  acc.iCount = ic;
}

function emitGableRoof(
  roofAcc: GeoAccum,
  gableWallAcc: GeoAccum,
  obb: OrientedFootprintBox,
  eaveY: number,
  rise: number,
  overhang: number,
  rr: number,
  rg: number,
  rb: number,
  wr: number,
  wg: number,
  wb: number
) {
  const { cx, cz, ux, uz, vx, vz } = obb;
  const effOverhang = overhang + 0.032;
  const hu = obb.halfU + effOverhang;
  const hv = obb.halfV + effOverhang;
  const ridgeY = eaveY + rise;

  // Eave corners & ridge endpoints
  const m0x = cx - ux * hu - vx * hv;
  const m0z = cz - uz * hu - vz * hv;
  const p0x = cx + ux * hu - vx * hv;
  const p0z = cz + uz * hu - vz * hv;
  const p1x = cx + ux * hu + vx * hv;
  const p1z = cz + uz * hu + vz * hv;
  const m1x = cx - ux * hu + vx * hv;
  const m1z = cz - uz * hu + vz * hv;

  const rMx = cx - ux * hu;
  const rMz = cz - uz * hu;
  const rPx = cx + ux * hu;
  const rPz = cz + uz * hu;

  const uTiles = Math.max(1, hu * 1.55);

  // -V slope & +V slope: v=0.0 maps to eave gutter rim, v=1.0 maps to raised 3D ridge cap flashing
  emitPitchedSlopeQuad(
    roofAcc,
    m0x, eaveY, m0z, p0x, eaveY, p0z, rPx, ridgeY, rPz, rMx, ridgeY, rMz,
    0, 0.0, uTiles, 0.0, uTiles, 1.0, 0, 1.0,
    -vx * rise, hv, -vz * rise, rr, rg, rb
  );
  emitPitchedSlopeQuad(
    roofAcc,
    p1x, eaveY, p1z, m1x, eaveY, m1z, rMx, ridgeY, rMz, rPx, ridgeY, rPz,
    0, 0.0, uTiles, 0.0, uTiles, 1.0, 0, 1.0,
    vx * rise, hv, vz * rise, rr, rg, rb
  );

  // Solid gable end-wall triangles (inset slightly from eave overhang so roof overhangs cleanly!)
  const wu = obb.halfU;
  const wv = obb.halfV;
  const gM0x = cx - ux * wu - vx * wv;
  const gM0z = cz - uz * wu - vz * wv;
  const gM1x = cx - ux * wu + vx * wv;
  const gM1z = cz - uz * wu + vz * wv;
  const gMRx = cx - ux * wu;
  const gMRz = cz - uz * wu;

  const gP0x = cx + ux * wu - vx * wv;
  const gP0z = cz + uz * wu - vz * wv;
  const gP1x = cx + ux * wu + vx * wv;
  const gP1z = cz + uz * wu + vz * wv;
  const gPRx = cx + ux * wu;
  const gPRz = cz + uz * wu;

  emitOrientedTri(
    gableWallAcc,
    gM0x, eaveY, gM0z, gM1x, eaveY, gM1z, gMRx, ridgeY - 0.01, gMRz,
    0, 0.01, 0.25, 0.01, 0.125, 0.055, -ux, 0, -uz, wr * 0.94, wg * 0.94, wb * 0.94
  );
  emitOrientedTri(
    gableWallAcc,
    gP1x, eaveY, gP1z, gP0x, eaveY, gP0z, gPRx, ridgeY - 0.01, gPRz,
    0, 0.01, 0.25, 0.01, 0.125, 0.055, ux, 0, uz, wr * 0.94, wg * 0.94, wb * 0.94
  );
}

function emitHippedRoof(
  roofAcc: GeoAccum,
  obb: OrientedFootprintBox,
  eaveY: number,
  rise: number,
  overhang: number,
  rr: number,
  rg: number,
  rb: number
) {
  const { cx, cz, ux, uz, vx, vz } = obb;
  const effOverhang = overhang + 0.032;
  const hu = obb.halfU + effOverhang;
  const hv = obb.halfV + effOverhang;
  const ridgeHalfU = Math.max(0.03, hu - hv * 0.88);
  const ridgeY = eaveY + rise;

  const c0x = cx - ux * hu - vx * hv;
  const c0z = cz - uz * hu - vz * hv;
  const c1x = cx + ux * hu - vx * hv;
  const c1z = cz + uz * hu - vz * hv;
  const c2x = cx + ux * hu + vx * hv;
  const c2z = cz + uz * hu + vz * hv;
  const c3x = cx - ux * hu + vx * hv;
  const c3z = cz - uz * hu + vz * hv;

  const r0x = cx - ux * ridgeHalfU;
  const r0z = cz - uz * ridgeHalfU;
  const r1x = cx + ux * ridgeHalfU;
  const r1z = cz + uz * ridgeHalfU;

  const uTiles = Math.max(1, hu * 1.55);
  const uMid = uTiles * 0.5;
  const uRidgeHalf = uMid * (ridgeHalfU / Math.max(1e-4, hu));

  // Two trapezoidal main slopes (-V and +V) with non-sheared standing-seam UVs + ridge cap (v=1.0) & eave gutter (v=0.0)
  emitPitchedSlopeQuad(
    roofAcc,
    c0x, eaveY, c0z, c1x, eaveY, c1z, r1x, ridgeY, r1z, r0x, ridgeY, r0z,
    0, 0.0, uTiles, 0.0, uMid + uRidgeHalf, 1.0, uMid - uRidgeHalf, 1.0,
    -vx * rise, hv, -vz * rise, rr, rg, rb
  );
  emitPitchedSlopeQuad(
    roofAcc,
    c2x, eaveY, c2z, c3x, eaveY, c3z, r0x, ridgeY, r0z, r1x, ridgeY, r1z,
    0, 0.0, uTiles, 0.0, uMid + uRidgeHalf, 1.0, uMid - uRidgeHalf, 1.0,
    vx * rise, hv, vz * rise, rr, rg, rb
  );

  // Two triangular hip ends (-U and +U)
  const hipU = Math.max(0.8, hv * 1.55);
  emitPitchedSlopeTri(
    roofAcc,
    c3x, eaveY, c3z, c0x, eaveY, c0z, r0x, ridgeY, r0z,
    0, 0.0, hipU, 0.0, hipU * 0.5, 1.0, -ux * rise, hv, -uz * rise, rr, rg, rb
  );
  emitPitchedSlopeTri(
    roofAcc,
    c1x, eaveY, c1z, c2x, eaveY, c2z, r1x, ridgeY, r1z,
    0, 0.0, hipU, 0.0, hipU * 0.5, 1.0, ux * rise, hv, uz * rise, rr, rg, rb
  );
}

function emitCurvedBarrelVaultRoof(
  roofAcc: GeoAccum,
  obb: OrientedFootprintBox,
  eaveY: number,
  rise: number,
  overhang: number,
  rr: number,
  rg: number,
  rb: number
) {
  const { cx, cz, ux, uz, vx, vz } = obb;
  const hu = obb.halfU + overhang + 0.032;
  const hv = obb.halfV + overhang + 0.032;
  const SEGS = 6;
  const uTiles = Math.max(1, hu * 1.55);

  for (let s = 0; s < SEGS; s++) {
    const f0 = s / SEGS;
    const f1 = (s + 1) / SEGS;
    const vOff0 = (f0 * 2 - 1) * hv;
    const vOff1 = (f1 * 2 - 1) * hv;
    const y0 = eaveY + Math.sin(f0 * Math.PI) * rise;
    const y1 = eaveY + Math.sin(f1 * Math.PI) * rise;
    const midF = (f0 + f1) * 0.5;
    const outV = Math.cos(midF * Math.PI) * -0.45;
    // Map both eaves (f=0, 1) to v=0.0 (gutter) and vault crown (f=0.5) to v=0.92
    const vUv0 = (1.0 - Math.abs(f0 * 2 - 1)) * 0.92;
    const vUv1 = (1.0 - Math.abs(f1 * 2 - 1)) * 0.92;
    const s0 = 0.88 + Math.sin(f0 * Math.PI) * 0.2;
    const s1 = 0.88 + Math.sin(f1 * Math.PI) * 0.2;

    const a0x = cx - ux * hu + vx * vOff0;
    const a0z = cz - uz * hu + vz * vOff0;
    const b0x = cx + ux * hu + vx * vOff0;
    const b0z = cz + uz * hu + vz * vOff0;
    const b1x = cx + ux * hu + vx * vOff1;
    const b1z = cz + uz * hu + vz * vOff1;
    const a1x = cx - ux * hu + vx * vOff1;
    const a1z = cz - uz * hu + vz * vOff1;

    emitPitchedSlopeQuad(
      roofAcc,
      a0x, y0, a0z, b0x, y0, b0z, b1x, y1, b1z, a1x, y1, a1z,
      0, vUv0, uTiles, vUv0, uTiles, vUv1, 0, vUv1,
      vx * outV, 1, vz * outV, rr, rg, rb, s0, s1
    );
  }
}

export const BUILDING_WALL_CLASSES: ReadonlyArray<BuildingWallClass> = [
  'glass',
  'condo',
  'campus',
  'commercial',
  'solid',
  'residential',
];

/**
 * Merges exact real-world building polygon footprints across Davao City, Samal Island,
 * and Calinan–Malagos into watertight, architecturally differentiated 3D volumes:
 * - 6 authentic Philippine facade classes (calibrated story UVs + concrete plinth foundation skirts)
 * - 8 real 3D roof & structural archetypes (hipped, gable, open-column barrel covered courts,
 *   open gas canopies, Iglesia ni Cristo neo-Gothic twin-spired chapels, church belfries,
 *   mosque domes, and commercial/tower parapet decks with rooftop mechanical penthouses).
 */
interface SectorClearanceGrid {
  minX: number;
  minZ: number;
  invCell: number;
  cols: number;
  rows: number;
  /** Bitmask: 1 = road/sidewalk corridor (blocked), 2 = street frontage zone */
  flags: Uint8Array;
  /** -1 = empty, >=0 = single building index, -2 = multiple buildings */
  owner: Int32Array;
}

function createSectorClearanceGrid(
  buildings: ReadonlyArray<RealBuildingFootprint>,
  roads?: ReadonlyArray<RealRoadSegment>
): SectorClearanceGrid | null {
  if (buildings.length === 0) return null;
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (let i = 0; i < buildings.length; i++) {
    const ring = buildings[i].p;
    for (let k = 0; k < ring.length; k++) {
      const [x, z] = ring[k];
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (z < minZ) minZ = z;
      if (z > maxZ) maxZ = z;
    }
  }
  if (!Number.isFinite(minX)) return null;
  const pad = 4.0;
  minX -= pad;
  maxX += pad;
  minZ -= pad;
  maxZ += pad;
  const spanX = Math.max(8, maxX - minX);
  const spanZ = Math.max(8, maxZ - minZ);
  // Adaptive ~4m cell resolution capped at 1600x1600 per sector for fast O(1) lookup
  const cell = Math.max(0.4, Math.max(spanX, spanZ) / 1500);
  const invCell = 1 / cell;
  const cols = Math.min(1600, Math.ceil(spanX * invCell) + 2);
  const rows = Math.min(1600, Math.ceil(spanZ * invCell) + 2);
  const total = cols * rows;
  const flags = new Uint8Array(total);
  const owner = new Int32Array(total);
  owner.fill(-1);

  const markOwnerDisc = (cx: number, cz: number, r: number, bIdx: number) => {
    const c0 = Math.max(0, Math.floor((cx - r - minX) * invCell));
    const c1 = Math.min(cols - 1, Math.ceil((cx + r - minX) * invCell));
    const r0 = Math.max(0, Math.floor((cz - r - minZ) * invCell));
    const r1 = Math.min(rows - 1, Math.ceil((cz + r - minZ) * invCell));
    const rSq = r * r;
    for (let rr = r0; rr <= r1; rr++) {
      const zc = minZ + (rr + 0.5) * cell;
      const dz = zc - cz;
      const rowOff = rr * cols;
      for (let cc = c0; cc <= c1; cc++) {
        const xc = minX + (cc + 0.5) * cell;
        const dx = xc - cx;
        if (dx * dx + dz * dz <= rSq) {
          const idx = rowOff + cc;
          const cur = owner[idx];
          if (cur === -1) owner[idx] = bIdx;
          else if (cur !== bIdx) owner[idx] = -2;
        }
      }
    }
  };

  // Rasterize building footprints (fast O(1) cell bounds for compact houses; exact perimeter + interior fill for larger footprints)
  for (let bi = 0; bi < buildings.length; bi++) {
    const ring = buildings[bi].p;
    if (!ring || ring.length < 3) continue;
    let bMinX = Infinity;
    let bMaxX = -Infinity;
    let bMinZ = Infinity;
    let bMaxZ = -Infinity;
    for (let i = 0; i < ring.length; i++) {
      const [x1, z1] = ring[i];
      if (x1 < bMinX) bMinX = x1;
      if (x1 > bMaxX) bMaxX = x1;
      if (z1 < bMinZ) bMinZ = z1;
      if (z1 > bMaxZ) bMaxZ = z1;
    }
    if (bMaxX - bMinX <= cell * 1.35 && bMaxZ - bMinZ <= cell * 1.35) {
      const c0 = Math.max(0, Math.floor((bMinX - cell * 0.25 - minX) * invCell));
      const c1 = Math.min(cols - 1, Math.floor((bMaxX + cell * 0.25 - minX) * invCell));
      const r0 = Math.max(0, Math.floor((bMinZ - cell * 0.25 - minZ) * invCell));
      const r1 = Math.min(rows - 1, Math.floor((bMaxZ + cell * 0.25 - minZ) * invCell));
      for (let rr = r0; rr <= r1; rr++) {
        const rowOff = rr * cols;
        for (let cc = c0; cc <= c1; cc++) {
          const idx = rowOff + cc;
          const cur = owner[idx];
          if (cur === -1) owner[idx] = bi;
          else if (cur !== bi) owner[idx] = -2;
        }
      }
      continue;
    }
    for (let i = 0; i < ring.length; i++) {
      const [x1, z1] = ring[i];
      const [x2, z2] = ring[(i + 1) % ring.length];
      const segLen = Math.hypot(x2 - x1, z2 - z1);
      const steps = Math.max(1, Math.ceil(segLen / (cell * 0.7)));
      for (let s = 0; s <= steps; s++) {
        const t = s / steps;
        markOwnerDisc(x1 + (x2 - x1) * t, z1 + (z2 - z1) * t, cell * 0.65, bi);
      }
    }
    if (bMaxX - bMinX > cell * 1.4 && bMaxZ - bMinZ > cell * 1.4) {
      const c0 = Math.max(0, Math.floor((bMinX - minX) * invCell));
      const c1 = Math.min(cols - 1, Math.floor((bMaxX - minX) * invCell));
      const r0 = Math.max(0, Math.floor((bMinZ - minZ) * invCell));
      const r1 = Math.min(rows - 1, Math.floor((bMaxZ - minZ) * invCell));
      for (let rr = r0; rr <= r1; rr++) {
        const zc = minZ + (rr + 0.5) * cell;
        const rowOff = rr * cols;
        for (let cc = c0; cc <= c1; cc++) {
          const xc = minX + (cc + 0.5) * cell;
          if (pointInPolygon(xc, zc, ring)) {
            const idx = rowOff + cc;
            const cur = owner[idx];
            if (cur === -1) owner[idx] = bi;
            else if (cur !== bi) owner[idx] = -2;
          }
        }
      }
    }
  }

  // Rasterize road + sidewalk clearance & street-frontage band
  if (roads && roads.length > 0) {
    const roadHalfW: Record<RealRoadSegment['t'], number> = {
      coastal: 0.95,
      trunk: 1.12,
      primary: 0.96,
      secondary: 0.78,
      tertiary: 0.62,
      local: 0.48,
    };
    for (let ri = 0; ri < roads.length; ri++) {
      const rd = roads[ri];
      const pts = rd.p;
      if (pts.length < 2) continue;
      // Quick AABB reject against sector bounds
      let rMinX = Infinity;
      let rMaxX = -Infinity;
      let rMinZ = Infinity;
      let rMaxZ = -Infinity;
      for (let k = 0; k < pts.length; k++) {
        const [x, z] = pts[k];
        if (x < rMinX) rMinX = x;
        if (x > rMaxX) rMaxX = x;
        if (z < rMinZ) rMinZ = z;
        if (z > rMaxZ) rMaxZ = z;
      }
      if (rMaxX < minX - 2 || rMinX > maxX + 2 || rMaxZ < minZ - 2 || rMinZ > maxZ + 2) {
        continue;
      }
      const blockR = roadHalfW[rd.t] + 0.14;
      const frontR = blockR + 1.25;
      const blockRSq = blockR * blockR;
      const frontRSq = frontR * frontR;
      for (let k = 0; k < pts.length - 1; k++) {
        const [x1, z1] = pts[k];
        const [x2, z2] = pts[k + 1];
        const len = Math.hypot(x2 - x1, z2 - z1);
        if (len < 0.02) continue;
        const steps = Math.max(1, Math.ceil(len / (cell * 0.85)));
        for (let s = 0; s <= steps; s++) {
          const t = s / steps;
          const px = x1 + (x2 - x1) * t;
          const pz = z1 + (z2 - z1) * t;
          if (px < minX - frontR || px > maxX + frontR || pz < minZ - frontR || pz > maxZ + frontR) {
            continue;
          }
          const c0 = Math.max(0, Math.floor((px - frontR - minX) * invCell));
          const c1 = Math.min(cols - 1, Math.ceil((px + frontR - minX) * invCell));
          const r0 = Math.max(0, Math.floor((pz - frontR - minZ) * invCell));
          const r1 = Math.min(rows - 1, Math.ceil((pz + frontR - minZ) * invCell));
          for (let rr = r0; rr <= r1; rr++) {
            const dz = minZ + (rr + 0.5) * cell - pz;
            const rowOff = rr * cols;
            for (let cc = c0; cc <= c1; cc++) {
              const dx = minX + (cc + 0.5) * cell - px;
              const dSq = dx * dx + dz * dz;
              if (dSq <= blockRSq) {
                flags[rowOff + cc] |= 1;
              } else if (dSq <= frontRSq) {
                flags[rowOff + cc] |= 2;
              }
            }
          }
        }
      }
    }
  }

  return { minX, minZ, invCell, cols, rows, flags, owner };
}

function isBlockedInClearanceGrid(
  grid: SectorClearanceGrid | null,
  x: number,
  z: number,
  selfIdx: number
): boolean {
  if (!grid) return false;
  const cc = Math.floor((x - grid.minX) * grid.invCell);
  const rr = Math.floor((z - grid.minZ) * grid.invCell);
  if (cc < 0 || cc >= grid.cols || rr < 0 || rr >= grid.rows) return true;
  const idx = rr * grid.cols + cc;
  if ((grid.flags[idx] & 1) !== 0) return true;
  const own = grid.owner[idx];
  return own !== -1 && own !== selfIdx;
}

function isStreetFrontageInGrid(
  grid: SectorClearanceGrid | null,
  x: number,
  z: number
): boolean {
  if (!grid) return false;
  const cc = Math.floor((x - grid.minX) * grid.invCell);
  const rr = Math.floor((z - grid.minZ) * grid.invCell);
  if (cc < 0 || cc >= grid.cols || rr < 0 || rr >= grid.rows) return false;
  return (grid.flags[rr * grid.cols + cc] & 2) !== 0;
}

interface EdgeClipSpan {
  s0: number;
  s1: number;
  minBotY: number;
}

export interface BuildingDeconflictionEntry {
  culled: boolean;
  podiumRoofY: number;
  eaveStepY: number;
  edgeClips: Array<EdgeClipSpan[] | null>;
}

function pointToSegmentDistSq2D(
  px: number,
  pz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number
): number {
  const dx = bx - ax;
  const dz = bz - az;
  const lenSq = dx * dx + dz * dz;
  if (lenSq < 1e-8) {
    const ex = px - ax;
    const ez = pz - az;
    return ex * ex + ez * ez;
  }
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / lenSq));
  const cx = ax + dx * t;
  const cz = az + dz * t;
  const ex = px - cx;
  const ez = pz - cz;
  return ex * ex + ez * ez;
}

function isPointInsidePolygon2D(
  px: number,
  pz: number,
  ring: ReadonlyArray<[number, number]>
): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0];
    const zi = ring[i][1];
    const xj = ring[j][0];
    const zj = ring[j][1];
    const intersect =
      zi > pz !== zj > pz &&
      px < ((xj - xi) * (pz - zi)) / (zj - zi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function isPointInsideOrNearPolygon2D(
  px: number,
  pz: number,
  ring: ReadonlyArray<[number, number]>,
  tol: number
): boolean {
  if (isPointInsidePolygon2D(px, pz, ring)) return true;
  const tolSq = tol * tol;
  for (let i = 0; i < ring.length; i++) {
    const [ax, az] = ring[i];
    const [bx, bz] = ring[(i + 1) % ring.length];
    if (pointToSegmentDistSq2D(px, pz, ax, az, bx, bz) <= tolSq) {
      return true;
    }
  }
  return false;
}

/**
 * Precomputes cross-building Z-fighting elimination across an entire building array
 * (even across sector boundaries):
 * 1. Culls lower/equal solid volumes nested inside larger footprints and raises nested towers
 *    (`podiumRoofY`) cleanly onto flat mall/podium roofs (e.g., Felcris Centrale + The Uprise).
 * 2. Steps equal-height overlapping flat roofs by +0.05u so roof caps never flicker.
 * 3. Splits coplanar & near-coplanar exterior wall + parapet edges (`<= 0.18u` offset, aligned normals)
 *    into disjoint vertical intervals (`[bot, shorterTop]` owned by podium, `[shorterTop, tallerTop]`
 *    owned by tower) so overlapping facades and parapets never Z-fight from any camera angle.
 */
export function computeBuildingDeconfliction(
  buildings: ReadonlyArray<RealBuildingFootprint>,
  exaggeration: number
): BuildingDeconflictionEntry[] {
  const count = buildings.length;
  const entries: BuildingDeconflictionEntry[] = new Array(count);

  interface SolidBldgMeta {
    bi: number;
    ring: Array<[number, number]>;
    area: number;
    minX: number;
    minZ: number;
    maxX: number;
    maxZ: number;
    botY: number;
    eaveY: number;
    parapetH: number;
    topY: number;
    isFlatPodiumCapable: boolean;
  }

  const metas: Array<SolidBldgMeta | null> = new Array(count).fill(null);

  for (let bi = 0; bi < count; bi++) {
    entries[bi] = {
      culled: false,
      podiumRoofY: 0,
      eaveStepY: 0,
      edgeClips: [],
    };
    const b = buildings[bi];
    const sanitized = sanitizeBuildingRing(b.p);
    if (!sanitized) continue;
    const { ring, obb } = sanitized;

    let minVertY = sampleRenderedTerrainWorldY(obb.cx, obb.cz, exaggeration);
    let maxVertY = minVertY;
    let minX = Infinity;
    let minZ = Infinity;
    let maxX = -Infinity;
    let maxZ = -Infinity;
    for (let i = 0; i < ring.length; i++) {
      const [rx, rz] = ring[i];
      if (rx < minX) minX = rx;
      if (rx > maxX) maxX = rx;
      if (rz < minZ) minZ = rz;
      if (rz > maxZ) maxZ = rz;
      const vy = sampleRenderedTerrainWorldY(rx, rz, exaggeration);
      if (vy < minVertY) minVertY = vy;
      if (vy > maxVertY) maxVertY = vy;
    }

    if (minVertY < -0.15 && sampleCoastalSignedDistance(obb.cx, obb.cz) < -2.6) {
      continue;
    }

    const spec = classifyRealBuilding(b, bi, sanitized);
    if (spec.roofArchetype === 'barrel-open' || spec.roofArchetype === 'canopy-open') {
      continue;
    }

    const padRoofBaseY = Math.max(0.18, Math.min(maxVertY, minVertY + 1.15));
    const groundY = Math.max(-0.55, minVertY - 0.75);
    const isSlopedLot = maxVertY - minVertY >= 0.045;
    const flatRootY = Math.max(0.02, padRoofBaseY - 0.06);
    const botY = isSlopedLot ? groundY : flatRootY;
    const eaveY = padRoofBaseY + spec.wallHeight;
    const parapetH =
      spec.roofArchetype === 'parapet-flat'
        ? spec.wallHeight >= 2.2
          ? 0.13
          : 0.09
        : 0;
    const topY = eaveY + parapetH;

    entries[bi].edgeClips = new Array(ring.length).fill(null);
    metas[bi] = {
      bi,
      ring,
      area: obb.areaWorldSq,
      minX,
      minZ,
      maxX,
      maxZ,
      botY,
      eaveY,
      parapetH,
      topY,
      isFlatPodiumCapable:
        spec.roofArchetype === 'parapet-flat' || spec.roofRise <= 0.06,
    };
  }

  // 1. Spatial hash of solid building AABBs (cell = 12u) for nested-volume & roof-step checks
  const bldgGrid = new Map<number, number[]>();
  const CELL_B = 12.0;
  const hashCell = (cx: number, cz: number): number =>
    ((cx + 32768) & 0xffff) * 65536 + ((cz + 32768) & 0xffff);

  for (let bi = 0; bi < count; bi++) {
    const m = metas[bi];
    if (!m) continue;
    const c0 = Math.floor(m.minX / CELL_B);
    const c1 = Math.floor(m.maxX / CELL_B);
    const r0 = Math.floor(m.minZ / CELL_B);
    const r1 = Math.floor(m.maxZ / CELL_B);
    for (let r = r0; r <= r1; r++) {
      for (let c = c0; c <= c1; c++) {
        const key = hashCell(c, r);
        let bucket = bldgGrid.get(key);
        if (!bucket) {
          bucket = [];
          bldgGrid.set(key, bucket);
        }
        bucket.push(bi);
      }
    }
  }

  const seenStamp = new Int32Array(count);
  let stampCounter = 1;

  // Pass 1A: Nested volume culling & podium-tower stacking
  for (let bi = 0; bi < count; bi++) {
    const mB = metas[bi];
    if (!mB) continue;
    const stamp = ++stampCounter;
    const c0 = Math.floor(mB.minX / CELL_B);
    const c1 = Math.floor(mB.maxX / CELL_B);
    const r0 = Math.floor(mB.minZ / CELL_B);
    const r1 = Math.floor(mB.maxZ / CELL_B);

    for (let r = r0; r <= r1 && !entries[bi].culled; r++) {
      for (let c = c0; c <= c1 && !entries[bi].culled; c++) {
        const bucket = bldgGrid.get(hashCell(c, r));
        if (!bucket) continue;
        for (let k = 0; k < bucket.length; k++) {
          const ai = bucket[k];
          if (ai === bi || seenStamp[ai] === stamp) continue;
          seenStamp[ai] = stamp;
          const mA = metas[ai];
          if (!mA || entries[ai].culled) continue;
          if (mA.area <= mB.area * 1.03) continue;

          const tol = 0.28;
          if (
            mB.minX < mA.minX - tol ||
            mB.maxX > mA.maxX + tol ||
            mB.minZ < mA.minZ - tol ||
            mB.maxZ > mA.maxZ + tol
          ) {
            continue;
          }

          let allInside = true;
          for (let vi = 0; vi < mB.ring.length; vi++) {
            const [vx, vz] = mB.ring[vi];
            const [nx, nz] = mB.ring[(vi + 1) % mB.ring.length];
            if (
              !isPointInsideOrNearPolygon2D(vx, vz, mA.ring, tol) ||
              !isPointInsideOrNearPolygon2D(
                (vx + nx) * 0.5,
                (vz + nz) * 0.5,
                mA.ring,
                tol
              )
            ) {
              allInside = false;
              break;
            }
          }
          if (!allInside) continue;

          if (mB.topY <= mA.topY + 0.05) {
            entries[bi].culled = true;
            break;
          } else if (mA.isFlatPodiumCapable) {
            entries[bi].podiumRoofY = Math.max(entries[bi].podiumRoofY, mA.eaveY);
          }
        }
      }
    }
  }

  // Pass 1B: Equal-height overlapping flat-roof step (+0.05u to smaller footprint)
  for (let bi = 0; bi < count; bi++) {
    const mB = metas[bi];
    if (!mB || entries[bi].culled) continue;
    const stamp = ++stampCounter;
    const c0 = Math.floor(mB.minX / CELL_B);
    const c1 = Math.floor(mB.maxX / CELL_B);
    const r0 = Math.floor(mB.minZ / CELL_B);
    const r1 = Math.floor(mB.maxZ / CELL_B);

    for (let r = r0; r <= r1; r++) {
      for (let c = c0; c <= c1; c++) {
        const bucket = bldgGrid.get(hashCell(c, r));
        if (!bucket) continue;
        for (let k = 0; k < bucket.length; k++) {
          const ai = bucket[k];
          if (ai === bi || seenStamp[ai] === stamp) continue;
          seenStamp[ai] = stamp;
          const mA = metas[ai];
          if (!mA || entries[ai].culled) continue;
          if (
            mB.maxX < mA.minX ||
            mB.minX > mA.maxX ||
            mB.maxZ < mA.minZ ||
            mB.minZ > mA.maxZ
          ) {
            continue;
          }
          const effEaveB = mB.eaveY + entries[bi].eaveStepY;
          const effEaveA = mA.eaveY + entries[ai].eaveStepY;
          if (Math.abs(effEaveB - effEaveA) >= 0.045) continue;
          const bSmaller =
            mB.area < mA.area || (mB.area === mA.area && bi > ai);
          if (!bSmaller) continue;
          // Check if any vertex of B lies strictly inside A
          let overlapsInterior = false;
          for (let vi = 0; vi < mB.ring.length; vi++) {
            if (isPointInsidePolygon2D(mB.ring[vi][0], mB.ring[vi][1], mA.ring)) {
              overlapsInterior = true;
              break;
            }
          }
          if (overlapsInterior) {
            entries[bi].eaveStepY += 0.05;
            mB.eaveY += 0.05;
            mB.topY += 0.05;
          }
        }
      }
    }
  }

  // 2. Spatial hash of exterior wall edges (cell = 8u) for coplanar/near-coplanar vertical splitting
  interface WallEdgeRec {
    bi: number;
    ei: number;
    x1: number;
    z1: number;
    x2: number;
    z2: number;
    tx: number;
    tz: number;
    outX: number;
    outZ: number;
    len: number;
    botY: number;
    topY: number;
    area: number;
  }

  const edgeRecs: WallEdgeRec[] = [];
  const edgeGrid = new Map<number, number[]>();
  const CELL_E = 8.0;

  for (let bi = 0; bi < count; bi++) {
    const m = metas[bi];
    if (!m || entries[bi].culled) continue;
    const effBotY =
      entries[bi].podiumRoofY > 0 ? entries[bi].podiumRoofY - 0.02 : m.botY;
    for (let ei = 0; ei < m.ring.length; ei++) {
      const [x1, z1] = m.ring[ei];
      const [x2, z2] = m.ring[(ei + 1) % m.ring.length];
      const dx = x2 - x1;
      const dz = z2 - z1;
      const len = Math.hypot(dx, dz);
      if (len < 0.03) continue;
      const tx = dx / len;
      const tz = dz / len;
      const recIdx = edgeRecs.length;
      edgeRecs.push({
        bi,
        ei,
        x1,
        z1,
        x2,
        z2,
        tx,
        tz,
        outX: -tz,
        outZ: tx,
        len,
        botY: effBotY,
        topY: m.topY,
        area: m.area,
      });

      const c0 = Math.floor((Math.min(x1, x2) - 0.2) / CELL_E);
      const c1 = Math.floor((Math.max(x1, x2) + 0.2) / CELL_E);
      const r0 = Math.floor((Math.min(z1, z2) - 0.2) / CELL_E);
      const r1 = Math.floor((Math.max(z1, z2) + 0.2) / CELL_E);
      for (let r = r0; r <= r1; r++) {
        for (let c = c0; c <= c1; c++) {
          const key = hashCell(c, r);
          let bucket = edgeGrid.get(key);
          if (!bucket) {
            bucket = [];
            edgeGrid.set(key, bucket);
          }
          bucket.push(recIdx);
        }
      }
    }
  }

  const edgeSeen = new Int32Array(edgeRecs.length);
  let edgeStamp = 1;

  for (let idxB = 0; idxB < edgeRecs.length; idxB++) {
    const eB = edgeRecs[idxB];
    const stamp = ++edgeStamp;
    const c0 = Math.floor((Math.min(eB.x1, eB.x2) - 0.2) / CELL_E);
    const c1 = Math.floor((Math.max(eB.x1, eB.x2) + 0.2) / CELL_E);
    const r0 = Math.floor((Math.min(eB.z1, eB.z2) - 0.2) / CELL_E);
    const r1 = Math.floor((Math.max(eB.z1, eB.z2) + 0.2) / CELL_E);

    for (let r = r0; r <= r1; r++) {
      for (let c = c0; c <= c1; c++) {
        const bucket = edgeGrid.get(hashCell(c, r));
        if (!bucket) continue;
        for (let k = 0; k < bucket.length; k++) {
          const idxA = bucket[k];
          if (idxA === idxB || edgeSeen[idxA] === stamp) continue;
          edgeSeen[idxA] = stamp;
          const eA = edgeRecs[idxA];
          if (eA.bi === eB.bi) continue;

          // Parallel outward normals (coplanar / near-coplanar exterior walls facing same side)
          const nDot = eB.outX * eA.outX + eB.outZ * eA.outZ;
          if (nDot < 0.955) continue;

          // Project eA endpoints onto eB tangent frame
          const u1 = (eA.x1 - eB.x1) * eB.tx + (eA.z1 - eB.z1) * eB.tz;
          const u2 = (eA.x2 - eB.x1) * eB.tx + (eA.z2 - eB.z1) * eB.tz;
          const s0 = Math.max(0, Math.min(u1, u2));
          const s1 = Math.min(eB.len, Math.max(u1, u2));
          if (s1 - s0 <= 0.025) continue;

          // Check perpendicular distance between the two segments at both ends of overlap [s0, s1]
          const uSpanA = u2 - u1;
          const invSpanA = Math.abs(uSpanA) > 1e-5 ? 1 / uSpanA : 0;
          const tA0 = Math.max(0, Math.min(1, (s0 - u1) * invSpanA));
          const tA1 = Math.max(0, Math.min(1, (s1 - u1) * invSpanA));
          const ax0 = eA.x1 + (eA.x2 - eA.x1) * tA0;
          const az0 = eA.z1 + (eA.z2 - eA.z1) * tA0;
          const ax1 = eA.x1 + (eA.x2 - eA.x1) * tA1;
          const az1 = eA.z1 + (eA.z2 - eA.z1) * tA1;

          const bx0 = eB.x1 + eB.tx * s0;
          const bz0 = eB.z1 + eB.tz * s0;
          const bx1 = eB.x1 + eB.tx * s1;
          const bz1 = eB.z1 + eB.tz * s1;

          const perp0 = Math.abs((ax0 - bx0) * eB.outX + (az0 - bz0) * eB.outZ);
          const perp1 = Math.abs((ax1 - bx1) * eB.outX + (az1 - bz1) * eB.outZ);
          if (perp0 > 0.18 || perp1 > 0.18) continue;

          // Disjoint vertical ownership:
          // - Shorter podium eA owns [ground, eA.topY]; taller tower eB raises bottom to eA.topY!
          // - Equal-height walls: larger-area (or lower-index) building owns [bot, top]; loser suppresses [s0, s1].
          if (eA.topY < eB.topY - 0.03) {
            if (eA.botY <= eB.botY + 0.16 && eA.topY > eB.botY + 0.01) {
              let list = entries[eB.bi].edgeClips[eB.ei];
              if (!list) {
                list = [];
                entries[eB.bi].edgeClips[eB.ei] = list;
              }
              list.push({ s0, s1, minBotY: eA.topY });
            }
          } else if (Math.abs(eA.topY - eB.topY) <= 0.03) {
            const aWins =
              eA.area > eB.area || (eA.area === eB.area && eA.bi < eB.bi);
            if (aWins && eA.botY <= eB.botY + 0.16) {
              let list = entries[eB.bi].edgeClips[eB.ei];
              if (!list) {
                list = [];
                entries[eB.bi].edgeClips[eB.ei] = list;
              }
              list.push({ s0, s1, minBotY: eB.topY + 0.05 });
            }
          }
        }
      }
    }
  }

  return entries;
}

export interface BuildingWeatheringOptions {
  cx: number;
  cz: number;
  buildingIndex: number;
  wallClass: BuildingWallClass;
  hasExplicitWallTint: boolean;
  hasExplicitRoofTint: boolean;
  coastSignedDist?: number;
}

function clampColorChannel(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function hashFract(v: number): number {
  return v - Math.floor(v);
}

/**
 * Deterministic per-building color-temperature & tropical monsoon/UV weathering modulator:
 * - Varies curtain-wall towers subtly between cool sapphire-slate, neutral silver, and warm champagne low-E tints;
 * - Shifts concrete, stucco, and residential facades across warm limestone/ochre vs cool alabaster color temperatures;
 * - Applies UV sun-chalking, coastal salt-air mellowing, roof oxidation patina, and damp monsoon plinth darkening
 *   while strictly preserving explicit landmark color overrides (`b.t` / `b.rt`).
 */
const _weatherRandOut = { rA: 0, rB: 0, rC: 0 };

export function applyBuildingColorTempAndWeathering(
  wallCol: THREE.Color,
  roofCol: THREE.Color,
  plinthCol: THREE.Color,
  opts: BuildingWeatheringOptions
): { rA: number; rB: number; rC: number } {
  const {
    cx,
    cz,
    buildingIndex: bi,
    wallClass,
    hasExplicitWallTint,
    hasExplicitRoofTint,
    coastSignedDist = 50,
  } = opts;

  const rA = hashFract(Math.sin(cx * 12.9898 + cz * 78.233 + bi * 0.13) * 43758.5453);
  const rB = hashFract(Math.sin(cx * 39.346 + cz * 11.135 + bi * 0.37) * 24634.6345);
  const rC = hashFract(Math.sin(cx * 7.123 - cz * 53.719 + bi * 0.71) * 18473.9123);
  // Color temperature in [-1..+1]: -1 = cool coastal slate/alabaster, +1 = warm travertine/champagne
  const rTemp =
    hashFract(Math.sin(cx * 23.417 - cz * 19.873 + bi * 0.53) * 31947.2719) * 2 - 1;
  // Tropical weathering age in [0..1], slightly accentuated along humid salt-spray shorelines
  const coastalSalt =
    coastSignedDist < 24 ? Math.max(0, Math.min(1, (24 - coastSignedDist) / 24)) : 0;
  const rWeather = Math.min(
    1,
    hashFract(Math.sin(cx * 5.871 + cz * 41.629 + bi * 0.89) * 15731.8431) * 0.82 +
      coastalSalt * 0.18
  );

  if (!hasExplicitWallTint) {
    if (wallClass === 'glass') {
      // Subtle low-E curtain glass architectural tint temperature (cool sapphire vs warm bronze-champagne)
      const gTemp = rTemp * 0.044;
      wallCol.setRGB(
        clampColorChannel(wallCol.r * (1 + gTemp)),
        clampColorChannel(wallCol.g * (1 + gTemp * 0.25 + (rC - 0.5) * 0.022)),
        clampColorChannel(wallCol.b * (1 - gTemp * 0.95))
      );
    } else {
      wallCol.offsetHSL(
        (rA - 0.5) * 0.028,
        (rB - 0.5) * 0.085 - rWeather * 0.035,
        (rC - 0.5) * 0.088
      );
      const tempAmp = wallClass === 'condo' ? 0.046 : 0.062;
      const tShift = rTemp * tempAmp;
      const sunFade = rWeather * (wallClass === 'condo' ? 0.045 : 0.075);
      // Warm/cool Kelvin shift + tropical UV sun-wash & mineral patina mellowing
      const luma = wallCol.r * 0.299 + wallCol.g * 0.587 + wallCol.b * 0.114;
      const patinaR = luma * 0.96 + 0.022;
      const patinaG = luma * 0.95 + 0.018;
      const patinaB = luma * 0.9 + 0.01;
      wallCol.setRGB(
        clampColorChannel(
          wallCol.r * (1 + tShift) * (1 - sunFade) + patinaR * sunFade
        ),
        clampColorChannel(
          wallCol.g * (1 + tShift * 0.22) * (1 - sunFade) + patinaG * sunFade
        ),
        clampColorChannel(
          wallCol.b * (1 - tShift * 0.92) * (1 - sunFade) + patinaB * sunFade
        )
      );
    }
  }

  if (!hasExplicitRoofTint) {
    roofCol.offsetHSL(
      (rB - 0.5) * 0.034,
      (rC - 0.5) * 0.14 - rWeather * 0.05,
      (rA - 0.5) * 0.115
    );
    const roofTemp = rTemp * 0.048;
    const roofPatina = rWeather * 0.095;
    // Equatorial UV chalking & warm iron-oxide / lichen roof weathering
    const oxR = roofCol.r * 0.88 + 0.085;
    const oxG = roofCol.g * 0.86 + 0.068;
    const oxB = roofCol.b * 0.82 + 0.052;
    roofCol.setRGB(
      clampColorChannel(
        roofCol.r * (1 + roofTemp) * (1 - roofPatina) + oxR * roofPatina
      ),
      clampColorChannel(
        roofCol.g * (1 + roofTemp * 0.18) * (1 - roofPatina) + oxG * roofPatina
      ),
      clampColorChannel(
        roofCol.b * (1 - roofTemp * 0.88) * (1 - roofPatina) + oxB * roofPatina
      )
    );
  }

  // Monsoon rain-splash & damp mineral darkening along ground plinth
  const dampScale = 0.79 - rWeather * 0.075;
  plinthCol.setRGB(
    clampColorChannel(wallCol.r * dampScale * 0.98),
    clampColorChannel(wallCol.g * dampScale * 0.99),
    clampColorChannel(wallCol.b * dampScale * 0.94)
  );
  _weatherRandOut.rA = rA;
  _weatherRandOut.rB = rB;
  _weatherRandOut.rC = rC;
  return _weatherRandOut;
}

export function buildRealBuildingsGeometry(
  buildings: RealBuildingFootprint[],
  exaggeration: number,
  roads?: ReadonlyArray<RealRoadSegment>,
  precomputedDeconfliction?: ReadonlyArray<BuildingDeconflictionEntry>
): {
  wallsByClass: Record<BuildingWallClass, THREE.BufferGeometry>;
  pitchedRoofsGeo: THREE.BufferGeometry;
  clayTileRoofsGeo: THREE.BufferGeometry;
  flatRoofsGeo: THREE.BufferGeometry;
  beaconPositions: Array<[number, number, number]>;
} {
  const wallAcc: Record<BuildingWallClass, GeoAccum> = {
    glass: makeGeoAccum(),
    condo: makeGeoAccum(),
    campus: makeGeoAccum(),
    commercial: makeGeoAccum(),
    solid: makeGeoAccum(),
    residential: makeGeoAccum(),
  };
  const pitchedRoofAcc = makeGeoAccum();
  const clayTileRoofAcc = makeGeoAccum();
  const flatRoofAcc = makeGeoAccum();
  const beaconPositions: Array<[number, number, number]> = [];
  const clearanceGrid = createSectorClearanceGrid(buildings, roads);

  const wallCol = new THREE.Color();
  const roofCol = new THREE.Color();
  const accentCol = new THREE.Color();
  const plinthCol = new THREE.Color();
  const awningCol = new THREE.Color();

  // Exact world-unit (1u = 10m) horizontal & vertical tile dimensions matching textures.ts story counts!
  const tileU: Record<BuildingWallClass, number> = {
    glass: 2.4, // 10 curtain-wall bays = 24m
    condo: 2.04, // 6 balcony/pier bays = 20.4m
    campus: 2.1, // 6 structural pasilyo bays = 21.0m
    commercial: 1.8, // 5 shophouse bays = 18.0m
    solid: 2.4, // 8 architectural precast panels = 24.0m
    residential: 0.84, // 3 house bays = 8.4m
  };
  const tileV: Record<BuildingWallClass, number> = {
    glass: 3.8, // 10 stories @ 3.8m = 38m
    condo: 2.64, // 8 stories @ 3.3m = 26.4m
    campus: 1.44, // 4 stories @ 3.6m = 14.4m
    commercial: 1.36, // 4 stories @ 3.4m = 13.6m
    solid: 1.8, // 18m precast retail/church panel height
    residential: 0.78, // 2 stories + plinth => 0.35u (3.5m) bungalow samples ONLY 1 single floor!
  };
  const baseVOffset: Record<BuildingWallClass, number> = {
    glass: 0.0,
    condo: 0.0,
    campus: 0.0,
    commercial: 0.0,
    solid: 0.0,
    residential: 0.064,
  };

  const deconfliction =
    precomputedDeconfliction && precomputedDeconfliction.length === buildings.length
      ? precomputedDeconfliction
      : computeBuildingDeconfliction(buildings, exaggeration);

  for (let bi = 0; bi < buildings.length; bi++) {
    const deconf = deconfliction[bi];
    if (deconf?.culled) continue;

    const b = buildings[bi];
    const sanitized = sanitizeBuildingRing(b.p);
    if (!sanitized) continue;

    const { ring, obb } = sanitized;
    let minVertY = sampleRenderedTerrainWorldY(obb.cx, obb.cz, exaggeration);
    let maxVertY = minVertY;
    for (let i = 0; i < ring.length; i++) {
      const vy = sampleRenderedTerrainWorldY(ring[i][0], ring[i][1], exaggeration);
      if (vy < minVertY) minVertY = vy;
      if (vy > maxVertY) maxVertY = vy;
    }

    const coastSignedDist = sampleCoastalSignedDistance(obb.cx, obb.cz);
    // Skip anomalous deep-water footprints while keeping legitimate shoreline/pier structures
    if (minVertY < -0.15 && coastSignedDist < -2.6) {
      continue;
    }

    const spec = classifyRealBuilding(b, bi, sanitized);
    const padRoofBaseY = Math.max(0.18, Math.min(maxVertY, minVertY + 1.15));
    const groundY = Math.max(-0.55, minVertY - 0.75);
    const eaveY = padRoofBaseY + spec.wallHeight + (deconf?.eaveStepY ?? 0);
    const podiumRoofY = deconf?.podiumRoofY ?? 0;

    wallCol.setHex(spec.wallTint);
    roofCol.setHex(spec.roofTint);
    accentCol.setHex(spec.accentTint);

    const { rA, rB, rC } = applyBuildingColorTempAndWeathering(
      wallCol,
      roofCol,
      plinthCol,
      {
        cx: obb.cx,
        cz: obb.cz,
        buildingIndex: bi,
        wallClass: spec.wallClass,
        hasExplicitWallTint: b.t !== undefined,
        hasExplicitRoofTint: b.rt !== undefined,
        coastSignedDist,
      }
    );

    const wr = wallCol.r;
    const wg = wallCol.g;
    const wb = wallCol.b;
    const rr = roofCol.r;
    const rg = roofCol.g;
    const rb = roofCol.b;
    const ar = accentCol.r;
    const ag = accentCol.g;
    const ab = accentCol.b;

    const polyTris = triangulatePolygonUpward(ring);
    if (polyTris.length === 0) continue;

    // =======================================================================
    // CASE A: OPEN-SIDED STRUCTURES (Covered Basketball Courts, Gyms, Gas Canopies)
    // =======================================================================
    if (spec.roofArchetype === 'barrel-open' || spec.roofArchetype === 'canopy-open') {
      const solidAcc = wallAcc.solid;
      const courtY = padRoofBaseY + 0.04;

      // Grounded concrete court / forecourt slab
      for (let i = 0; i < ring.length; i++) {
        const [x1, z1] = ring[i];
        const [x2, z2] = ring[(i + 1) % ring.length];
        const dx = x2 - x1;
        const dz = z2 - z1;
        if (Math.hypot(dx, dz) < 0.04) continue;
        emitOrientedQuad(
          solidAcc,
          x1, groundY, z1, x2, groundY, z2, x2, courtY, z2, x1, courtY, z1,
          0, 0.008, 0.2, 0.055, -dz, 0, dx, plinthCol.r, plinthCol.g, plinthCol.b
        );
      }
      const courtHex = spec.roofArchetype === 'barrel-open' ? 0x5d8272 : 0xc8ccd0;
      plinthCol.setHex(courtHex);
      emitPolygonTopCap(flatRoofAcc, ring, polyTris, courtY, plinthCol.r, plinthCol.g, plinthCol.b);

      // Perimeter structural columns along major axis (-V and +V sides)
      const colBays = spec.roofArchetype === 'barrel-open' ? 4 : 2;
      const colThick = spec.roofArchetype === 'barrel-open' ? 0.055 : 0.065;
      const colInsetU = Math.max(0.08, obb.halfU - 0.08);
      const colInsetV = Math.max(0.08, obb.halfV - 0.08);
      for (let ci = 0; ci < colBays; ci++) {
        const t = (ci / (colBays - 1)) * 2 - 1;
        const uOff = t * colInsetU;
        for (const side of [-1, 1]) {
          const vOff = side * colInsetV;
          const px = obb.cx + obb.ux * uOff + obb.vx * vOff;
          const pz = obb.cz + obb.uz * uOff + obb.vz * vOff;
          emitOrientedBox(
            solidAcc,
            flatRoofAcc,
            px, pz, obb.ux, obb.uz, obb.vx, obb.vz,
            colThick, colThick, groundY, eaveY,
            wr, wg, wb, wr, wg, wb
          );
        }
      }

      if (spec.roofArchetype === 'barrel-open') {
        emitCurvedBarrelVaultRoof(
          pitchedRoofAcc,
          obb,
          eaveY,
          spec.roofRise,
          spec.eaveOverhang,
          rr, rg, rb
        );
      } else {
        // Thick crisp gas-station / terminal forecourt canopy fascia + flat top
        const canopyTop = eaveY + 0.14;
        emitOrientedBox(
          solidAcc,
          flatRoofAcc,
          obb.cx, obb.cz, obb.ux, obb.uz, obb.vx, obb.vz,
          obb.halfU + spec.eaveOverhang,
          obb.halfV + spec.eaveOverhang,
          eaveY, canopyTop,
          ar, ag, ab, rr, rg, rb,
          0.2, 0.35
        );
      }
      continue;
    }

    // =======================================================================
    // CASE B: SOLID ENCLOSED ARCHITECTURAL VOLUMES (100% Watertight Walls + Roof)
    // =======================================================================
    const acc = wallAcc[spec.wallClass];
    const uScale = 1 / tileU[spec.wallClass];
    const vScale = 1 / tileV[spec.wallClass];
    const v0 = baseVOffset[spec.wallClass];
    const v1 = v0 + Math.max(0.12, spec.wallHeight * vScale);

    const isSlopedLot = maxVertY - minVertY >= 0.045;
    const flatRootY = Math.max(0.02, padRoofBaseY - 0.06);
    const baseFacadeBotY =
      podiumRoofY > 0
        ? podiumRoofY - 0.02
        : isSlopedLot
        ? padRoofBaseY
        : flatRootY;

    const buildEdgeSubIntervals = (
      segLen: number,
      clips: EdgeClipSpan[] | null | undefined,
      defaultBotY: number
    ): Array<{ uA: number; uB: number; minBotY: number }> => {
      if (!clips || clips.length === 0) {
        return [{ uA: 0, uB: segLen, minBotY: defaultBotY }];
      }
      const rawBreaks = [0, segLen];
      for (let ci = 0; ci < clips.length; ci++) {
        rawBreaks.push(clips[ci].s0, clips[ci].s1);
      }
      rawBreaks.sort((a, bVal) => a - bVal);
      const breaks: number[] = [rawBreaks[0]];
      for (let bi2 = 1; bi2 < rawBreaks.length; bi2++) {
        if (rawBreaks[bi2] - breaks[breaks.length - 1] >= 0.02) {
          breaks.push(rawBreaks[bi2]);
        }
      }
      breaks[breaks.length - 1] = segLen;

      const out: Array<{ uA: number; uB: number; minBotY: number }> = [];
      for (let k = 0; k < breaks.length - 1; k++) {
        const uA = breaks[k];
        const uB = breaks[k + 1];
        if (uB - uA < 0.02) continue;
        const uMid = (uA + uB) * 0.5;
        let reqBot = defaultBotY;
        for (let ci = 0; ci < clips.length; ci++) {
          const cl = clips[ci];
          if (uMid >= cl.s0 - 1e-4 && uMid <= cl.s1 + 1e-4) {
            if (cl.minBotY > reqBot) reqBot = cl.minBotY;
          }
        }
        if (
          out.length > 0 &&
          Math.abs(out[out.length - 1].minBotY - reqBot) < 1e-4 &&
          Math.abs(out[out.length - 1].uB - uA) < 1e-4
        ) {
          out[out.length - 1].uB = uB;
        } else {
          out.push({ uA, uB, minBotY: reqBot });
        }
      }
      return out;
    };

    for (let i = 0; i < ring.length; i++) {
      const [x1, z1] = ring[i];
      const [x2, z2] = ring[(i + 1) % ring.length];
      const dx = x2 - x1;
      const dz = z2 - z1;
      const segLen = Math.hypot(dx, dz);
      if (segLen < 0.03) continue;

      const tx = dx / segLen;
      const tz = dz / segLen;
      const outX = -tz;
      const outZ = tx;
      const uLen = Math.max(0.18, segLen * uScale);
      const clips = deconf?.edgeClips[i];
      const defaultEdgeBot =
        podiumRoofY > 0 ? podiumRoofY - 0.02 : isSlopedLot ? groundY : flatRootY;
      const spans = buildEdgeSubIntervals(segLen, clips, defaultEdgeBot);

      for (let si = 0; si < spans.length; si++) {
        const { uA, uB, minBotY: reqBot } = spans[si];
        const sx1 = x1 + tx * uA;
        const sz1 = z1 + tz * uA;
        const sx2 = x1 + tx * uB;
        const sz2 = z1 + tz * uB;
        const uSub0 = (uA / segLen) * uLen;
        const uSub1 = (uB / segLen) * uLen;

        if (podiumRoofY <= 0 && isSlopedLot && padRoofBaseY - groundY > 0.02) {
          const pBot = Math.max(groundY, reqBot);
          if (padRoofBaseY - pBot > 0.015) {
            emitOrientedQuad(
              acc,
              sx1, pBot, sz1,
              sx2, pBot, sz2,
              sx2, padRoofBaseY, sz2,
              sx1, padRoofBaseY, sz1,
              uSub0, 0.008, uSub1, 0.055,
              outX, 0, outZ,
              plinthCol.r, plinthCol.g, plinthCol.b
            );
          }
        }

        const wBot = Math.max(baseFacadeBotY, reqBot);
        if (eaveY - wBot > 0.015) {
          const vSub0 =
            wBot > padRoofBaseY
              ? Math.min(v1 - 0.02, v0 + (wBot - padRoofBaseY) * vScale)
              : v0;
          emitOrientedQuad(
            acc,
            sx1, wBot, sz1,
            sx2, wBot, sz2,
            sx2, eaveY, sz2,
            sx1, eaveY, sz1,
            uSub0, vSub0, uSub1, v1,
            outX, 0, outZ,
            wr, wg, wb
          );
        }
      }
    }

    // 2. Watertight upward-facing polygon roof ceiling cap
    //    (For simple 4-corner rectangles under overhanging hipped/gable roofs, the 3D pitched roof
    //    already overhangs & seals 100% of the footprint; keep polygon cap on all flat roofs and all
    //    L-wings, U-wings, courtyards, trapezoids, and octagons!)
    const obbBoxArea = Math.max(1e-5, 4 * obb.halfU * obb.halfV);
    const isCoveredSimpleRect =
      ring.length === 4 &&
      (spec.roofArchetype === 'hipped' || spec.roofArchetype === 'gable') &&
      obb.areaWorldSq / obbBoxArea >= 0.93;

    const activePitchedRoofAcc =
      spec.roofMaterial === 'clay-tile' ? clayTileRoofAcc : pitchedRoofAcc;

    if (!isCoveredSimpleRect) {
      const capTargetAcc = spec.usePitchedRoofMaterial
        ? activePitchedRoofAcc
        : flatRoofAcc;
      emitPolygonTopCap(
        capTargetAcc,
        ring,
        polyTris,
        eaveY,
        rr,
        rg,
        rb,
        0.28,
        spec.usePitchedRoofMaterial
      );
    }

    // 3. Archetype-specific 3D Roofs, Parapets, Spires, Belfries & Domes
    const solidAcc = wallAcc.solid;

    if (spec.roofArchetype === 'hipped') {
      emitHippedRoof(
        activePitchedRoofAcc,
        obb,
        eaveY,
        spec.roofRise,
        spec.eaveOverhang,
        rr, rg, rb
      );
    } else if (spec.roofArchetype === 'gable') {
      emitGableRoof(
        activePitchedRoofAcc,
        solidAcc,
        obb,
        eaveY,
        spec.roofRise,
        spec.eaveOverhang,
        rr, rg, rb,
        wr, wg, wb
      );
    } else if (spec.roofArchetype === 'inc-chapel') {
      // Iconic Philippine Iglesia ni Cristo Neo-Gothic Chapel:
      // Steep celadon-green gable roof + vertical side pilaster buttresses + twin stepped ivory front spires!
      emitGableRoof(
        pitchedRoofAcc,
        solidAcc,
        obb,
        eaveY,
        spec.roofRise,
        spec.eaveOverhang,
        rr, rg, rb,
        ar, ag, ab
      );

      // Twin front spires & central neo-Gothic spirelet at +U facade
      const frontU = obb.halfU - 0.06;
      for (const side of [-1, 1]) {
        const sx = obb.cx + obb.ux * frontU + obb.vx * (side * Math.max(0.14, obb.halfV * 0.78));
        const sz = obb.cz + obb.uz * frontU + obb.vz * (side * Math.max(0.14, obb.halfV * 0.78));
        const spireBaseH = eaveY + spec.roofRise * 0.95;
        emitOrientedBox(
          solidAcc, flatRoofAcc,
          sx, sz, obb.ux, obb.uz, obb.vx, obb.vz,
          0.11, 0.11, padRoofBaseY, spireBaseH,
          ar, ag, ab, ar, ag, ab
        );
        // Stepped needle pinnacle
        const tipY = spireBaseH + Math.max(0.62, spec.wallHeight * 0.85);
        const bw = 0.095;
        const p0x = sx - obb.ux * bw - obb.vx * bw;
        const p0z = sz - obb.uz * bw - obb.vz * bw;
        const p1x = sx + obb.ux * bw - obb.vx * bw;
        const p1z = sz + obb.uz * bw - obb.vz * bw;
        const p2x = sx + obb.ux * bw + obb.vx * bw;
        const p2z = sz + obb.uz * bw + obb.vz * bw;
        const p3x = sx - obb.ux * bw + obb.vx * bw;
        const p3z = sz - obb.uz * bw + obb.vz * bw;
        emitOrientedTri(solidAcc, p0x, spireBaseH, p0z, p1x, spireBaseH, p1z, sx, tipY, sz, 0, 0, 0.2, 0, 0.1, 0.3, -obb.vx, 0.25, -obb.vz, ar, ag, ab);
        emitOrientedTri(solidAcc, p1x, spireBaseH, p1z, p2x, spireBaseH, p2z, sx, tipY, sz, 0, 0, 0.2, 0, 0.1, 0.3, obb.ux, 0.25, obb.uz, ar, ag, ab);
        emitOrientedTri(solidAcc, p2x, spireBaseH, p2z, p3x, spireBaseH, p3z, sx, tipY, sz, 0, 0, 0.2, 0, 0.1, 0.3, obb.vx, 0.25, obb.vz, ar, ag, ab);
        emitOrientedTri(solidAcc, p3x, spireBaseH, p3z, p0x, spireBaseH, p0z, sx, tipY, sz, 0, 0, 0.2, 0, 0.1, 0.3, -obb.ux, 0.25, -obb.uz, ar, ag, ab);
      }

      // Side pilaster buttress fins
      for (const uFrac of [-0.55, 0, 0.55]) {
        for (const side of [-1, 1]) {
          const bx = obb.cx + obb.ux * (obb.halfU * uFrac) + obb.vx * (side * obb.halfV);
          const bz = obb.cz + obb.uz * (obb.halfU * uFrac) + obb.vz * (side * obb.halfV);
          emitOrientedBox(
            solidAcc, flatRoofAcc,
            bx, bz, obb.ux, obb.uz, obb.vx, obb.vz,
            0.045, 0.055, padRoofBaseY, eaveY + 0.12,
            ar, ag, ab, ar, ag, ab
          );
        }
      }
    } else if (spec.roofArchetype === 'church-belfry') {
      emitGableRoof(
        activePitchedRoofAcc,
        solidAcc,
        obb,
        eaveY,
        spec.roofRise,
        spec.eaveOverhang,
        rr, rg, rb,
        wr, wg, wb
      );
      // Front belfry tower + pyramidal cap
      const bx = obb.cx + obb.ux * (obb.halfU - 0.12) + obb.vx * (obb.halfV * 0.55);
      const bz = obb.cz + obb.uz * (obb.halfU - 0.12) + obb.vz * (obb.halfV * 0.55);
      const belfryTop = eaveY + spec.roofRise + 0.42;
      emitOrientedBox(
        solidAcc, flatRoofAcc,
        bx, bz, obb.ux, obb.uz, obb.vx, obb.vz,
        0.15, 0.15, padRoofBaseY, belfryTop,
        ar, ag, ab, rr, rg, rb
      );
      emitHippedRoof(
        activePitchedRoofAcc,
        {
          ...obb,
          cx: bx,
          cz: bz,
          halfU: 0.15,
          halfV: 0.15,
          length: 0.3,
          width: 0.3,
        },
        belfryTop,
        0.26,
        0.03,
        rr, rg, rb
      );
    } else if (spec.roofArchetype === 'mosque-dome') {
      // Octagonal emerald/gold prayer dome + corner minaret
      const domeR = Math.min(obb.halfU, obb.halfV) * 0.68;
      const drumTop = eaveY + 0.14;
      const domeApex = drumTop + spec.roofRise;
      const SEG = 8;
      for (let s = 0; s < SEG; s++) {
        const a0 = (s / SEG) * Math.PI * 2;
        const a1 = ((s + 1) / SEG) * Math.PI * 2;
        const x0 = obb.cx + Math.cos(a0) * domeR;
        const z0 = obb.cz + Math.sin(a0) * domeR;
        const x1 = obb.cx + Math.cos(a1) * domeR;
        const z1 = obb.cz + Math.sin(a1) * domeR;
        const midX = Math.cos((a0 + a1) * 0.5);
        const midZ = Math.sin((a0 + a1) * 0.5);
        emitOrientedQuad(
          solidAcc,
          x0, eaveY, z0, x1, eaveY, z1, x1, drumTop, z1, x0, drumTop, z0,
          0, 0.01, 0.2, 0.05, midX, 0, midZ, ar, ag, ab
        );
        emitOrientedTri(
          pitchedRoofAcc,
          x0, drumTop, z0, x1, drumTop, z1, obb.cx, domeApex, obb.cz,
          0, 0, 0.5, 0, 0.25, 0.8, midX, 0.65, midZ, rr, rg, rb
        );
      }
      // Corner minaret shaft
      const mx = obb.cx + obb.ux * (obb.halfU - 0.1) + obb.vx * (obb.halfV - 0.1);
      const mz = obb.cz + obb.uz * (obb.halfU - 0.1) + obb.vz * (obb.halfV - 0.1);
      emitOrientedBox(
        solidAcc, flatRoofAcc,
        mx, mz, obb.ux, obb.uz, obb.vx, obb.vz,
        0.09, 0.09, padRoofBaseY, domeApex + 0.45,
        ar, ag, ab, rr, rg, rb
      );
    } else {
      // 'parapet-flat': Raised 3D perimeter parapet coping + rooftop elevator/HVAC penthouse on mid/high-rises & malls!
      const parapetH = spec.wallHeight >= 2.2 ? 0.13 : 0.09;
      const parapetTop = eaveY + parapetH;
      for (let i = 0; i < ring.length; i++) {
        const [x1, z1] = ring[i];
        const [x2, z2] = ring[(i + 1) % ring.length];
        const dx = x2 - x1;
        const dz = z2 - z1;
        const segLen = Math.hypot(dx, dz);
        if (segLen < 0.04) continue;
        const tx = dx / segLen;
        const tz = dz / segLen;
        const outX = -tz;
        const outZ = tx;
        const spans = buildEdgeSubIntervals(segLen, deconf?.edgeClips[i], eaveY);
        for (let si = 0; si < spans.length; si++) {
          const { uA, uB, minBotY: reqBot } = spans[si];
          const pBot = Math.max(eaveY, reqBot);
          if (parapetTop - pBot <= 0.01) continue;
          const sx1 = x1 + tx * uA;
          const sz1 = z1 + tz * uA;
          const sx2 = x1 + tx * uB;
          const sz2 = z1 + tz * uB;
          emitOrientedQuad(
            solidAcc,
            sx1, pBot, sz1, sx2, pBot, sz2, sx2, parapetTop, sz2, sx1, parapetTop, sz1,
            0, 0.01, 0.25 * ((uB - uA) / segLen), 0.05, outX, 0, outZ, ar, ag, ab
          );
        }
      }

      if (spec.wallHeight >= 1.15 && obb.areaSqMeters >= 150 && obb.halfV >= 0.30) {
        // Multi-tier rooftop elevator overrun bulkhead + louvered HVAC chiller plant & fan cowls
        const bhU = Math.min(0.46, obb.halfU * 0.27);
        const bhV = Math.min(0.36, obb.halfV * 0.31);
        const bhH = spec.wallHeight >= 3.2 ? 0.38 : 0.25;
        const bx = obb.cx - obb.ux * (obb.halfU * 0.22) - obb.vx * (obb.halfV * 0.08);
        const bz = obb.cz - obb.uz * (obb.halfU * 0.22) - obb.vz * (obb.halfV * 0.08);
        emitOrientedBox(
          solidAcc,
          flatRoofAcc,
          bx, bz, obb.ux, obb.uz, obb.vx, obb.vz,
          bhU, bhV, eaveY, eaveY + bhH,
          ar, ag, ab, rr * 0.9, rg * 0.9, rb * 0.9
        );
        // Coping lip on top of elevator penthouse
        emitOrientedBox(
          solidAcc,
          flatRoofAcc,
          bx, bz, obb.ux, obb.uz, obb.vx, obb.vz,
          bhU + 0.018, bhV + 0.018, eaveY + bhH, eaveY + bhH + 0.028,
          ar * 1.06, ag * 1.06, ab * 1.06, rr * 0.85, rg * 0.85, rb * 0.85
        );

        // Adjacent louvered HVAC chiller housing + twin circular/square exhaust fan cowls
        if (obb.halfU >= 0.44 && obb.halfV >= 0.36) {
          const chU = Math.min(0.34, bhU * 0.82);
          const chV = Math.min(0.28, bhV * 0.80);
          const chH = bhH * 0.62;
          const cxHvac = bx + obb.ux * (bhU + chU + 0.05);
          const czHvac = bz + obb.uz * (bhU + chU + 0.05);
          emitOrientedBox(
            solidAcc,
            flatRoofAcc,
            cxHvac, czHvac, obb.ux, obb.uz, obb.vx, obb.vz,
            chU, chV, eaveY, eaveY + chH,
            0.73, 0.77, 0.81, 0.58, 0.62, 0.66,
            0.86, 0.97
          );
          const fanR = Math.min(0.068, chU * 0.36, chV * 0.56);
          for (const side of [-0.46, 0.46]) {
            const fx = cxHvac + obb.ux * (chU * side);
            const fz = czHvac + obb.uz * (chU * side);
            emitOrientedBox(
              solidAcc,
              flatRoofAcc,
              fx, fz, obb.ux, obb.uz, obb.vx, obb.vz,
              fanR, fanR, eaveY + chH, eaveY + chH + 0.048,
              0.66, 0.70, 0.75, 0.20, 0.22, 0.25
            );
          }
        }
      }

      // Tilted Rooftop Photovoltaic Solar Panel Arrays on Galvanized Racks
      if (
        spec.wallHeight >= 0.82 &&
        obb.areaSqMeters >= 195 &&
        obb.halfU >= 0.46 &&
        obb.halfV >= 0.36 &&
        rB > 0.24
      ) {
        const pvRows = obb.halfU >= 1.15 ? 4 : obb.halfU >= 0.76 ? 3 : 2;
        const pvHalfV = Math.min(0.88, obb.halfV * 0.62);
        const pvDepth = Math.min(0.16, (obb.halfU * 0.66) / pvRows * 0.72);
        const pvStepU = pvDepth * 1.48;
        const uBase = obb.halfU * 0.14;
        const lowY = eaveY + 0.042;
        const highY = eaveY + 0.108;
        for (let ri = 0; ri < pvRows; ri++) {
          const uCenter = uBase + ri * pvStepU;
          if (uCenter + pvDepth * 0.6 > obb.halfU - 0.08) break;
          const rowCx = obb.cx + obb.ux * uCenter + obb.vx * (obb.halfV * 0.06);
          const rowCz = obb.cz + obb.uz * uCenter + obb.vz * (obb.halfV * 0.06);

          // Galvanized steel rack end-legs along back edge
          for (const vSide of [-0.72, 0.72]) {
            const lx = rowCx + obb.ux * (pvDepth * 0.38) + obb.vx * (pvHalfV * vSide);
            const lz = rowCz + obb.uz * (pvDepth * 0.38) + obb.vz * (pvHalfV * vSide);
            emitOrientedBox(
              solidAcc,
              flatRoofAcc,
              lx, lz, obb.ux, obb.uz, obb.vx, obb.vz,
              0.016, 0.018, eaveY, highY - 0.008,
              0.76, 0.80, 0.84, 0.76, 0.80, 0.84
            );
          }

          // Tilted monocrystalline dark-sapphire photovoltaic panel surface + silver frame
          const f0x = rowCx - obb.ux * (pvDepth * 0.5) - obb.vx * pvHalfV;
          const f0z = rowCz - obb.uz * (pvDepth * 0.5) - obb.vz * pvHalfV;
          const f1x = rowCx - obb.ux * (pvDepth * 0.5) + obb.vx * pvHalfV;
          const f1z = rowCz - obb.uz * (pvDepth * 0.5) + obb.vz * pvHalfV;
          const b1x = rowCx + obb.ux * (pvDepth * 0.5) + obb.vx * pvHalfV;
          const b1z = rowCz + obb.uz * (pvDepth * 0.5) + obb.vz * pvHalfV;
          const b0x = rowCx + obb.ux * (pvDepth * 0.5) - obb.vx * pvHalfV;
          const b0z = rowCz + obb.uz * (pvDepth * 0.5) - obb.vz * pvHalfV;

          emitOrientedQuad(
            wallAcc.glass,
            f0x, lowY, f0z,
            f1x, lowY, f1z,
            b1x, highY, b1z,
            b0x, highY, b0z,
            0.05, 0.12, 0.95, 0.42,
            -obb.ux * 0.38, 0.92, -obb.uz * 0.38,
            0.14, 0.25, 0.46
          );
          // Rear shade apron so panel array reads solid from behind
          emitOrientedQuad(
            solidAcc,
            b1x, eaveY + 0.02, b1z,
            b0x, eaveY + 0.02, b0z,
            b0x, highY, b0z,
            b1x, highY, b1z,
            0, 0.01, 0.2, 0.04,
            obb.ux, 0, obb.uz,
            0.48, 0.52, 0.57
          );
        }
      }

      // Elevated Cylindrical/Octagonal Rooftop Water Tanks on 4-Post Steel Tower Frames
      if (
        spec.wallHeight >= 0.68 &&
        obb.areaSqMeters >= 108 &&
        obb.halfV >= 0.25 &&
        rC > 0.32
      ) {
        const tankR = spec.wallHeight >= 2.2 ? 0.096 : 0.072;
        const standH = spec.wallHeight >= 2.2 ? 0.20 : 0.15;
        const tankH = spec.wallHeight >= 2.2 ? 0.21 : 0.16;
        const txTank =
          obb.cx -
          obb.ux * Math.min(obb.halfU - tankR - 0.07, obb.halfU * 0.58) +
          obb.vx * Math.min(obb.halfV - tankR - 0.07, obb.halfV * 0.52);
        const tzTank =
          obb.cz -
          obb.uz * Math.min(obb.halfU - tankR - 0.07, obb.halfU * 0.58) +
          obb.vz * Math.min(obb.halfV - tankR - 0.07, obb.halfV * 0.52);

        const legSpan = tankR * 0.72;
        for (const su of [-1, 1]) {
          for (const sv of [-1, 1]) {
            const lx = txTank + obb.ux * (su * legSpan) + obb.vx * (sv * legSpan);
            const lz = tzTank + obb.uz * (su * legSpan) + obb.vz * (sv * legSpan);
            emitOrientedBox(
              solidAcc,
              flatRoofAcc,
              lx, lz, obb.ux, obb.uz, obb.vx, obb.vz,
              0.014, 0.014, eaveY, eaveY + standH,
              0.46, 0.50, 0.55, 0.46, 0.50, 0.55
            );
          }
        }
        // Steel tank platform collar
        const tankBotY = eaveY + standH;
        emitOrientedBox(
          solidAcc,
          flatRoofAcc,
          txTank, tzTank, obb.ux, obb.uz, obb.vx, obb.vz,
          tankR * 0.94, tankR * 0.94, tankBotY - 0.022, tankBotY,
          0.54, 0.58, 0.63, 0.54, 0.58, 0.63
        );

        // Stainless steel vs classic Philippine royal-blue poly/steel water tank drum
        const isStainless = rA > 0.44;
        const tR = isStainless ? 0.84 : 0.14;
        const tG = isStainless ? 0.87 : 0.40;
        const tB = isStainless ? 0.91 : 0.72;
        const tankTopY = tankBotY + tankH;
        const tankApexY = tankTopY + tankR * 0.36;
        const TSEG = 8;
        for (let s = 0; s < TSEG; s++) {
          const a0 = (s / TSEG) * Math.PI * 2;
          const a1 = ((s + 1) / TSEG) * Math.PI * 2;
          const x0 = txTank + Math.cos(a0) * tankR;
          const z0 = tzTank + Math.sin(a0) * tankR;
          const x1 = txTank + Math.cos(a1) * tankR;
          const z1 = tzTank + Math.sin(a1) * tankR;
          const midNx = Math.cos((a0 + a1) * 0.5);
          const midNz = Math.sin((a0 + a1) * 0.5);
          emitOrientedQuad(
            solidAcc,
            x0, tankBotY, z0, x1, tankBotY, z1, x1, tankTopY, z1, x0, tankTopY, z0,
            0, 0.02, 0.16, 0.08, midNx, 0, midNz, tR, tG, tB
          );
          emitOrientedTri(
            solidAcc,
            x0, tankTopY, z0, x1, tankTopY, z1, txTank, tankApexY, tzTank,
            0, 0.02, 0.16, 0.02, 0.08, 0.08, midNx * 0.7, 0.7, midNz * 0.7,
            tR * 1.04, tG * 1.04, tB * 1.04
          );
        }
      }
    }

    // 3B. 3D Recessed & Cantilevered Tower Balconies (Condo, Hotel & Mixed-Use Residential High-Rises)
    if (
      (spec.wallClass === 'condo' || (spec.wallClass === 'glass' && rA > 0.56)) &&
      spec.wallHeight >= 2.05 &&
      obb.areaSqMeters >= 145 &&
      clearanceGrid
    ) {
      const balcCandidates: Array<{ idx: number; len: number; score: number }> = [];
      for (let ei = 0; ei < ring.length; ei++) {
        const [x1, z1] = ring[ei];
        const [x2, z2] = ring[(ei + 1) % ring.length];
        const dx = x2 - x1;
        const dz = z2 - z1;
        const segLen = Math.hypot(dx, dz);
        if (segLen < 0.56 || segLen > 6.4) continue;
        const outX = -dz / segLen;
        const outZ = dx / segLen;
        let clear = true;
        for (const frac of [0.22, 0.5, 0.78]) {
          const sx = x1 + dx * frac;
          const sz = z1 + dz * frac;
          if (
            isBlockedInClearanceGrid(clearanceGrid, sx + outX * 0.09, sz + outZ * 0.09, bi) ||
            isBlockedInClearanceGrid(clearanceGrid, sx + outX * 0.21, sz + outZ * 0.21, bi)
          ) {
            clear = false;
            break;
          }
        }
        if (!clear) continue;
        const mx = (x1 + x2) * 0.5;
        const mz = (z1 + z2) * 0.5;
        const facesStreet = isStreetFrontageInGrid(clearanceGrid, mx + outX * 0.55, mz + outZ * 0.55);
        balcCandidates.push({ idx: ei, len: segLen, score: (facesStreet ? 8 : 0) + segLen });
      }
      balcCandidates.sort((a, bEdge) => bEdge.score - a.score);

      const balcStartBot = Math.max(padRoofBaseY + 0.44, podiumRoofY > 0 ? podiumRoofY + 0.24 : 0);
      const balcTopLimit = eaveY - 0.22;
      const tierStep = 0.35;
      const tierCount = Math.min(14, Math.floor((balcTopLimit - balcStartBot) / tierStep));

      if (tierCount >= 3 && balcCandidates.length > 0) {
        const maxBalcFaces = balcCandidates.length > 1 ? 2 : 1;
        const slabProj = 0.094;
        const slabThick = 0.030;
        const railH = 0.092;
        const slR = Math.min(1, wr * 1.05);
        const slG = Math.min(1, wg * 1.05);
        const slB = Math.min(1, wb * 1.03);

        for (let fi = 0; fi < maxBalcFaces; fi++) {
          const ei = balcCandidates[fi].idx;
          const [rx1, rz1] = ring[ei];
          const [rx2, rz2] = ring[(ei + 1) % ring.length];
          const dx = rx2 - rx1;
          const dz = rz2 - rz1;
          const segLen = Math.hypot(dx, dz);
          const tx = dx / segLen;
          const tz = dz / segLen;
          const outX = -tz;
          const outZ = tx;

          const edgeInset = Math.min(0.14, segLen * 0.12);
          const usableSpan = segLen - edgeInset * 2;
          if (usableSpan < 0.36) continue;
          const bayCount = Math.max(1, Math.min(5, Math.floor(usableSpan / 0.48)));
          const bx1 = rx1 + tx * edgeInset;
          const bz1 = rz1 + tz * edgeInset;
          const bx2 = rx2 - tx * edgeInset;
          const bz2 = rz2 - tz * edgeInset;
          const fx1 = bx1 + outX * slabProj;
          const fz1 = bz1 + outZ * slabProj;
          const fx2 = bx2 + outX * slabProj;
          const fz2 = bz2 + outZ * slabProj;
          const topFinY = balcStartBot + (tierCount - 1) * tierStep + 0.26;

          // Deep recessed dark-smoked sliding glass alcove backing (offset +0.014u from main wall)
          const gx1 = bx1 + outX * 0.014;
          const gz1 = bz1 + outZ * 0.014;
          const gx2 = bx2 + outX * 0.014;
          const gz2 = bz2 + outZ * 0.014;
          emitOrientedQuad(
            wallAcc.glass,
            gx1, balcStartBot, gz1,
            gx2, balcStartBot, gz2,
            gx2, topFinY, gz2,
            gx1, topFinY, gz1,
            0.04, 0.08, Math.max(0.5, usableSpan * 0.55), Math.max(0.5, (topFinY - balcStartBot) * 0.45),
            outX, 0, outZ,
            0.16, 0.22, 0.29
          );

          // Continuous vertical architectural cheek / privacy divider fins framing recessed balcony bays
          for (let biDiv = 0; biDiv <= bayCount; biDiv++) {
            const frac = biDiv / bayCount;
            const px = bx1 + (bx2 - bx1) * frac + outX * (slabProj * 0.5);
            const pz = bz1 + (bz2 - bz1) * frac + outZ * (slabProj * 0.5);
            emitOrientedBox(
              solidAcc,
              flatRoofAcc,
              px, pz, tx, tz, outX, outZ,
              0.014, slabProj * 0.5, balcStartBot - slabThick, topFinY,
              ar * 0.96, ag * 0.96, ab * 0.96, slR, slG, slB
            );
          }

          // Horizontal cantilevered balcony floor-slab ledges + frosted glass balustrades per story
          for (let ti = 0; ti < tierCount; ti++) {
            const ySlabTop = balcStartBot + ti * tierStep;
            const ySlabBot = ySlabTop - slabThick;
            const yRailTop = ySlabTop + railH;

            // Slab top & front fascia + shaded soffit
            emitOrientedQuad(
              flatRoofAcc,
              bx1, ySlabTop, bz1, bx2, ySlabTop, bz2, fx2, ySlabTop, fz2, fx1, ySlabTop, fz1,
              0, 0, usableSpan * 0.35, 0.08, 0, 1, 0, slR * 0.92, slG * 0.92, slB * 0.92
            );
            emitOrientedQuad(
              solidAcc,
              fx1, ySlabBot, fz1, fx2, ySlabBot, fz2, fx2, ySlabTop, fz2, fx1, ySlabTop, fz1,
              0, 0.01, usableSpan * 0.35, 0.04, outX, 0, outZ, slR, slG, slB
            );
            emitOrientedQuad(
              solidAcc,
              fx2, ySlabBot, fz2, fx1, ySlabBot, fz1, bx1, ySlabBot, bz1, bx2, ySlabBot, bz2,
              0, 0.01, usableSpan * 0.35, 0.04, 0, -1, 0, slR * 0.62, slG * 0.62, slB * 0.64
            );

            // Frosted balustrade panel + brushed handrail cap along outer balcony edge
            emitOrientedQuad(
              wallAcc.glass,
              fx1, ySlabTop, fz1, fx2, ySlabTop, fz2, fx2, yRailTop, fz2, fx1, yRailTop, fz1,
              0.05, 0.25, usableSpan * 0.5, 0.35, outX, 0, outZ, 0.68, 0.78, 0.86
            );
            emitOrientedQuad(
              solidAcc,
              fx1, yRailTop - 0.012, fz1, fx2, yRailTop - 0.012, fz2, fx2, yRailTop + 0.006, fz2, fx1, yRailTop + 0.006, fz1,
              0, 0.02, usableSpan * 0.35, 0.03, outX, 0.25, outZ, 0.84, 0.86, 0.89
            );
          }

          // Top eyebrow sun-hood slab capping the uppermost balcony alcove
          emitOrientedQuad(
            solidAcc,
            fx1, topFinY - 0.024, fz1, fx2, topFinY - 0.024, fz2, fx2, topFinY + 0.008, fz2, fx1, topFinY + 0.008, fz1,
            0, 0.01, usableSpan * 0.35, 0.04, outX, 0, outZ, slR, slG, slB
          );
          emitOrientedQuad(
            flatRoofAcc,
            bx1, topFinY + 0.008, bz1, bx2, topFinY + 0.008, bz2, fx2, topFinY + 0.008, fz2, fx1, topFinY + 0.008, fz1,
            0, 0, usableSpan * 0.35, 0.08, 0, 1, 0, slR * 0.94, slG * 0.94, slB * 0.94
          );
        }
      }
    }

    // 4. Tropical Street-Level Commercial Shopfront Awnings (Canopies, Soffits, Fascia & Steel Brackets)
    if (podiumRoofY <= 0 && spec.hasStorefrontAwning && spec.wallHeight >= 0.34 && clearanceGrid) {
      awningCol.setHex(spec.awningTint);
      const awR = awningCol.r;
      const awG = awningCol.g;
      const awB = awningCol.b;
      const awTopY = padRoofBaseY + Math.min(0.34, spec.wallHeight * 0.78);
      const awDropY = awTopY - 0.066;
      const awValanceBotY = awDropY - 0.044;
      const awProj = 0.165;

      // Score ring edges (>= 3.4m) that face a street and have 100% clear projection space
      const candidateEdges: Array<{ idx: number; score: number; len: number }> = [];
      for (let ei = 0; ei < ring.length; ei++) {
        const [x1, z1] = ring[ei];
        const [x2, z2] = ring[(ei + 1) % ring.length];
        const dx = x2 - x1;
        const dz = z2 - z1;
        const segLen = Math.hypot(dx, dz);
        if (segLen < 0.34 || segLen > 5.6) continue;
        const outX = -dz / segLen;
        const outZ = dx / segLen;
        const mx = (x1 + x2) * 0.5;
        const mz = (z1 + z2) * 0.5;
        // Verify 3 points along projected awning drip line are completely clear of roads & buildings
        let clear = true;
        for (const frac of [0.2, 0.5, 0.8]) {
          const sx = x1 + dx * frac;
          const sz = z1 + dz * frac;
          if (
            isBlockedInClearanceGrid(clearanceGrid, sx + outX * 0.1, sz + outZ * 0.1, bi) ||
            isBlockedInClearanceGrid(clearanceGrid, sx + outX * 0.25, sz + outZ * 0.25, bi)
          ) {
            clear = false;
            break;
          }
        }
        if (!clear) continue;
        const facesStreet =
          isStreetFrontageInGrid(clearanceGrid, mx + outX * 0.45, mz + outZ * 0.45) ||
          isStreetFrontageInGrid(clearanceGrid, mx + outX * 0.95, mz + outZ * 0.95);
        candidateEdges.push({
          idx: ei,
          score: (facesStreet ? 10 : 0) + segLen,
          len: segLen,
        });
      }
      candidateEdges.sort((a, bEdge) => bEdge.score - a.score);
      const maxAwnings = candidateEdges.length > 1 && candidateEdges[1].score >= 9.5 ? 2 : 1;
      for (let ai = 0; ai < Math.min(maxAwnings, candidateEdges.length); ai++) {
        const ei = candidateEdges[ai].idx;
        const [rx1, rz1] = ring[ei];
        const [rx2, rz2] = ring[(ei + 1) % ring.length];
        const dx = rx2 - rx1;
        const dz = rz2 - rz1;
        const segLen = Math.hypot(dx, dz);
        const tx = dx / segLen;
        const tz = dz / segLen;
        const outX = -tz;
        const outZ = tx;
        const inset = Math.min(0.05, segLen * 0.07);
        const ax1 = rx1 + tx * inset;
        const az1 = rz1 + tz * inset;
        const ax2 = rx2 - tx * inset;
        const az2 = rz2 - tz * inset;
        const fx1 = ax1 + outX * awProj;
        const fz1 = az1 + outZ * awProj;
        const fx2 = ax2 + outX * awProj;
        const fz2 = az2 + outZ * awProj;
        const span = Math.max(0.2, segLen - inset * 2);

        // Storefront wall fascia header trim bar anchoring the canopy
        const hx1 = ax1 + outX * 0.022;
        const hz1 = az1 + outZ * 0.022;
        const hx2 = ax2 + outX * 0.022;
        const hz2 = az2 + outZ * 0.022;
        emitOrientedQuad(
          solidAcc,
          hx1, awTopY, hz1,
          hx2, awTopY, hz2,
          hx2, awTopY + 0.042, hz2,
          hx1, awTopY + 0.042, hz1,
          0, 0.02, span * 0.4, 0.06,
          outX, 0.12, outZ,
          ar * 0.92, ag * 0.92, ab * 0.90
        );

        // Sloped ribbed awning top canopy
        emitOrientedQuad(
          pitchedRoofAcc,
          fx1, awDropY, fz1,
          fx2, awDropY, fz2,
          ax2, awTopY, az2,
          ax1, awTopY, az1,
          0, 0.08, span * 1.45, 0.88,
          outX * 0.38, 0.92, outZ * 0.38,
          awR, awG, awB
        );
        // Shaded under-awning soffit for realistic street-level depth
        emitOrientedQuad(
          solidAcc,
          ax1, awTopY - 0.008, az1,
          ax2, awTopY - 0.008, az2,
          fx2, awDropY - 0.006, fz2,
          fx1, awDropY - 0.006, fz1,
          0, 0.02, span * 0.5, 0.08,
          -outX * 0.25, -0.96, -outZ * 0.25,
          awR * 0.56, awG * 0.56, awB * 0.58
        );
        // Front vertical valance strip
        emitOrientedQuad(
          solidAcc,
          fx1, awValanceBotY, fz1,
          fx2, awValanceBotY, fz2,
          fx2, awDropY, fz2,
          fx1, awDropY, fz1,
          0, 0.02, span * 0.5, 0.08,
          outX, 0, outZ,
          awR * 0.88, awG * 0.88, awB * 0.88
        );
        // Left & right side triangular awning cheeks
        emitOrientedTri(
          solidAcc,
          ax1, awDropY, az1,
          fx1, awDropY, fz1,
          ax1, awTopY, az1,
          0, 0.02, 0.1, 0.02, 0, 0.08,
          -tx, 0, -tz,
          awR * 0.80, awG * 0.80, awB * 0.80
        );
        emitOrientedTri(
          solidAcc,
          fx2, awDropY, fz2,
          ax2, awDropY, az2,
          ax2, awTopY, az2,
          0, 0.02, 0.1, 0.02, 0.1, 0.08,
          tx, 0, tz,
          awR * 0.80, awG * 0.80, awB * 0.80
        );

        // Angled wrought-steel shopfront support brackets beneath the canopy
        const bracketCount = span >= 2.2 ? 4 : span >= 1.15 ? 3 : 2;
        const brkWallBotY = Math.max(padRoofBaseY + 0.08, awValanceBotY - 0.065);
        for (let biBrk = 0; biBrk < bracketCount; biBrk++) {
          const frac = 0.08 + (biBrk / (bracketCount - 1)) * 0.84;
          const wx = ax1 + (ax2 - ax1) * frac;
          const wz = az1 + (az2 - az1) * frac;
          const ex = wx + outX * (awProj * 0.9);
          const ez = wz + outZ * (awProj * 0.9);
          emitOrientedTri(
            solidAcc,
            wx, brkWallBotY, wz,
            ex, awDropY - 0.008, ez,
            wx, brkWallBotY + 0.022, wz,
            0, 0.02, 0.08, 0.02, 0, 0.05,
            -tx, 0, -tz,
            0.22, 0.23, 0.25
          );
          emitOrientedTri(
            solidAcc,
            ex, awDropY - 0.008, ez,
            wx, brkWallBotY, wz,
            wx, brkWallBotY + 0.022, wz,
            0, 0.02, 0.08, 0.02, 0, 0.05,
            tx, 0, tz,
            0.22, 0.23, 0.25
          );
        }
      }
    }

    // 4B. Multi-Story Glazed Mall Atrium & Concourse Portals (Abreeza, SM City Davao, GMall, NCCC, Victoria Plaza, Felcris)
    //     Framed by architectural stone pilasters & brand-accent canopy brows so malls showcase 3D interior retail parallax!
    if (podiumRoofY <= 0 && spec.hasMallAtriumGlazing && spec.wallHeight >= 1.05) {
      const mallEdges: Array<{ idx: number; score: number; len: number }> = [];
      for (let ei = 0; ei < ring.length; ei++) {
        const [x1, z1] = ring[ei];
        const [x2, z2] = ring[(ei + 1) % ring.length];
        const segLen = Math.hypot(x2 - x1, z2 - z1);
        if (segLen < 1.8) continue;
        const outX = -(z2 - z1) / segLen;
        const outZ = (x2 - x1) / segLen;
        const mx = (x1 + x2) * 0.5;
        const mz = (z1 + z2) * 0.5;
        const streetBonus =
          clearanceGrid &&
          (isStreetFrontageInGrid(clearanceGrid, mx + outX * 0.65, mz + outZ * 0.65) ||
            isStreetFrontageInGrid(clearanceGrid, mx + outX * 1.45, mz + outZ * 1.45))
            ? 8.0
            : 0.0;
        mallEdges.push({ idx: ei, score: segLen + streetBonus, len: segLen });
      }
      mallEdges.sort((a, bEdge) => bEdge.score - a.score);
      const portalCount = Math.min(3, mallEdges.length);
      for (let pi = 0; pi < portalCount; pi++) {
        const ei = mallEdges[pi].idx;
        const [rx1, rz1] = ring[ei];
        const [rx2, rz2] = ring[(ei + 1) % ring.length];
        const dx = rx2 - rx1;
        const dz = rz2 - rz1;
        const segLen = Math.hypot(dx, dz);
        const tx = dx / segLen;
        const tz = dz / segLen;
        const outX = -tz;
        const outZ = tx;

        // Glazed atrium spans central 54% of major mall facade (capped cleanly to 36m max bay width)
        const portalSpan = Math.min(3.8, Math.max(1.2, segLen * 0.54));
        const marginU = (segLen - portalSpan) * 0.5;
        const px1 = rx1 + tx * marginU;
        const pz1 = rz1 + tz * marginU;
        const px2 = rx1 + tx * (marginU + portalSpan);
        const pz2 = rz1 + tz * (marginU + portalSpan);

        const portalBotY = Math.max(baseFacadeBotY, padRoofBaseY) + 0.03;
        const portalTopY = eaveY - 0.12;
        if (portalTopY - portalBotY >= 0.68) {
          // Proud +0.026u offset ensures zero Z-fighting against precast mall wall
          const gx1 = px1 + outX * 0.026;
          const gz1 = pz1 + outZ * 0.026;
          const gx2 = px2 + outX * 0.026;
          const gz2 = pz2 + outZ * 0.026;
          const glassU1 = Math.max(0.4, portalSpan / tileU.glass);
          const glassV1 = Math.max(0.3, (portalTopY - portalBotY) / tileV.glass);
          emitOrientedQuad(
            wallAcc.glass,
            gx1, portalBotY, gz1,
            gx2, portalBotY, gz2,
            gx2, portalTopY, gz2,
            gx1, portalTopY, gz1,
            0.0, 0.0, glassU1, glassV1,
            outX, 0, outZ,
            0.96, 0.98, 1.0
          );

          // Crisp vertical architectural stone pilasters flanking the glazed mall atrium
          for (const [bx, bz] of [
            [px1, pz1],
            [px2, pz2],
          ] as const) {
            emitOrientedBox(
              solidAcc,
              flatRoofAcc,
              bx + outX * 0.032, bz + outZ * 0.032,
              tx, tz, outX, outZ,
              0.055, 0.038,
              portalBotY - 0.03, portalTopY + 0.07,
              wr * 1.02, wg * 1.02, wb * 1.02,
              rr, rg, rb
            );
          }

          // Projecting brand-accent atrium brow canopy capping the glazed portal
          const browMidX = (px1 + px2) * 0.5 + outX * 0.065;
          const browMidZ = (pz1 + pz2) * 0.5 + outZ * 0.065;
          emitOrientedBox(
            solidAcc,
            flatRoofAcc,
            browMidX, browMidZ,
            tx, tz, outX, outZ,
            portalSpan * 0.5 + 0.08, 0.07,
            portalTopY, portalTopY + 0.085,
            ar, ag, ab,
            ar * 0.9, ag * 0.9, ab * 0.9
          );
        }
      }
    }

    // 5. Philippine Residential Architectural Details: Porches, Attached Carports & Bakod Walled Compounds!
    if (podiumRoofY <= 0 && spec.houseDetail !== 'none' && clearanceGrid && minVertY > 0.14) {
      // Evaluate the 4 OBB cardinal directions to find the clearest street-facing side
      const dirs: Array<{
        nx: number;
        nz: number;
        tx: number;
        tz: number;
        distFromCenter: number;
        halfSpan: number;
      }> = [
        { nx: obb.vx, nz: obb.vz, tx: obb.ux, tz: obb.uz, distFromCenter: obb.halfV, halfSpan: obb.halfU },
        { nx: -obb.vx, nz: -obb.vz, tx: -obb.ux, tz: -obb.uz, distFromCenter: obb.halfV, halfSpan: obb.halfU },
        { nx: obb.ux, nz: obb.uz, tx: -obb.vx, tz: -obb.vz, distFromCenter: obb.halfU, halfSpan: obb.halfV },
        { nx: -obb.ux, nz: -obb.uz, tx: obb.vx, tz: obb.vz, distFromCenter: obb.halfU, halfSpan: obb.halfV },
      ];

      let activeDetail = spec.houseDetail;

      if (activeDetail === 'walled-compound') {
        const margin = 0.18;
        const yardU = obb.halfU + margin;
        const yardV = obb.halfV + margin;
        let yardClear = yardU <= 1.35 && yardV <= 1.25;
        if (yardClear) {
          for (let s = -3; s <= 3 && yardClear; s++) {
            const f = s / 3;
            const ptsToTest: Array<[number, number]> = [
              [obb.cx + obb.ux * (yardU * f) + obb.vx * yardV, obb.cz + obb.uz * (yardU * f) + obb.vz * yardV],
              [obb.cx + obb.ux * (yardU * f) - obb.vx * yardV, obb.cz + obb.uz * (yardU * f) - obb.vz * yardV],
              [obb.cx + obb.ux * yardU + obb.vx * (yardV * f), obb.cz + obb.uz * yardU + obb.vz * (yardV * f)],
              [obb.cx - obb.ux * yardU + obb.vx * (yardV * f), obb.cz - obb.uz * yardU + obb.vz * (yardV * f)],
            ];
            for (let pi = 0; pi < ptsToTest.length; pi++) {
              const [tx, tz] = ptsToTest[pi];
              if (
                isBlockedInClearanceGrid(clearanceGrid, tx, tz, bi) ||
                sampleRenderedTerrainWorldY(tx, tz, exaggeration) < 0.12
              ) {
                yardClear = false;
                break;
              }
            }
          }
        }

        if (yardClear) {
          // Pick street-facing side for driveway gate opening
          let gateSide = 0;
          let bestGateScore = -1;
          for (let di = 0; di < 4; di++) {
            const d = dirs[di];
            const gx = obb.cx + d.nx * (d.distFromCenter + margin + 0.45);
            const gz = obb.cz + d.nz * (d.distFromCenter + margin + 0.45);
            const score =
              (isStreetFrontageInGrid(clearanceGrid, gx, gz) ? 10 : 0) + d.halfSpan;
            if (score > bestGateScore) {
              bestGateScore = score;
              gateSide = di;
            }
          }

          const wallThick = 0.026;
          const wallH = 0.155; // 1.55m Filipino bakod wall
          const fenceR = Math.min(1, wr * 0.96 + 0.02);
          const fenceG = Math.min(1, wg * 0.95 + 0.01);
          const fenceB = Math.min(1, wb * 0.93);
          const ironR = 0.22;
          const ironG = 0.24;
          const ironB = 0.26;

          for (let di = 0; di < 4; di++) {
            const d = dirs[di];
            const wDist = d.distFromCenter + margin;
            const wSpan = d.halfSpan + margin;
            const cxLine = obb.cx + d.nx * wDist;
            const czLine = obb.cz + d.nz * wDist;
            const localGround = sampleRenderedTerrainWorldY(cxLine, czLine, exaggeration);
            const baseRootY = Math.min(flatRootY, localGround - 0.28);
            const masonryTopY = Math.max(localGround, padRoofBaseY - 0.04) + wallH * 0.68;
            const grilleTopY = masonryTopY + wallH * 0.32;

            if (di === gateSide && wSpan >= 0.34) {
              // Leave a 3.0m driveway gate opening with twin gate piers & iron gate panels!
              const gateHalf = 0.15;
              const segHalf = (wSpan - gateHalf) * 0.5;
              if (segHalf > 0.04) {
                for (const sgn of [-1, 1]) {
                  const midOff = sgn * (gateHalf + segHalf);
                  const sx = cxLine + d.tx * midOff;
                  const sz = czLine + d.tz * midOff;
                  emitOrientedBox(
                    solidAcc, flatRoofAcc,
                    sx, sz, d.tx, d.tz, d.nx, d.nz,
                    segHalf, wallThick, baseRootY, masonryTopY,
                    fenceR, fenceG, fenceB, fenceR * 0.9, fenceG * 0.9, fenceB * 0.9
                  );
                  emitOrientedBox(
                    solidAcc, flatRoofAcc,
                    sx, sz, d.tx, d.tz, d.nx, d.nz,
                    segHalf, wallThick * 0.55, masonryTopY, grilleTopY,
                    ironR, ironG, ironB, ironR, ironG, ironB
                  );
                }
              }
              // Twinconcrete gate piers + wrought-iron gate leaf
              for (const sgn of [-1, 1]) {
                const px = cxLine + d.tx * (sgn * gateHalf);
                const pz = czLine + d.nz * 0 + d.tz * (sgn * gateHalf);
                emitOrientedBox(
                  solidAcc, flatRoofAcc,
                  px, pz, d.tx, d.tz, d.nx, d.nz,
                  0.036, 0.038, baseRootY, grilleTopY + 0.038,
                  fenceR, fenceG, fenceB, rr, rg, rb
                );
              }
              // Partially recessed iron gate + concrete driveway pad inside yard
              emitOrientedBox(
                solidAcc, flatRoofAcc,
                cxLine - d.nx * 0.015, czLine - d.nz * 0.015, d.tx, d.tz, d.nx, d.nz,
                gateHalf - 0.02, 0.014, baseRootY, grilleTopY - 0.01,
                ironR, ironG, ironB, ironR, ironG, ironB
              );
              const apronCenterDist = d.distFromCenter + margin * 0.52;
              emitOrientedBox(
                solidAcc, flatRoofAcc,
                obb.cx + d.nx * apronCenterDist,
                obb.cz + d.nz * apronCenterDist,
                d.tx, d.tz, d.nx, d.nz,
                gateHalf, margin * 0.56,
                baseRootY, Math.max(localGround, padRoofBaseY - 0.03) + 0.02,
                0.76, 0.75, 0.72, 0.8, 0.79, 0.76
              );
            } else {
              emitOrientedBox(
                solidAcc, flatRoofAcc,
                cxLine, czLine, d.tx, d.tz, d.nx, d.nz,
                wSpan, wallThick, baseRootY, masonryTopY,
                fenceR, fenceG, fenceB, fenceR * 0.9, fenceG * 0.9, fenceB * 0.9
              );
              emitOrientedBox(
                solidAcc, flatRoofAcc,
                cxLine, czLine, d.tx, d.tz, d.nx, d.nz,
                wSpan, wallThick * 0.55, masonryTopY, grilleTopY,
                ironR, ironG, ironB, ironR, ironG, ironB
              );
            }
          }
        } else {
          // Lot too tight for full perimeter bakod wall; fall back gracefully to a front porch!
          activeDetail = 'porch';
        }
      }

      if (activeDetail === 'porch' || activeDetail === 'carport') {
        const projDepth = activeDetail === 'carport' ? 0.25 : 0.16;
        let bestDir: (typeof dirs)[number] | null = null;
        let bestScore = -1;

        for (let di = 0; di < 4; di++) {
          const d = dirs[di];
          if (d.halfSpan < (activeDetail === 'carport' ? 0.24 : 0.18)) continue;
          const spanTest = Math.min(0.26, d.halfSpan * 0.55);
          let clear = true;
          for (const tOff of [-spanTest, 0, spanTest]) {
            for (const pDist of [d.distFromCenter + 0.09, d.distFromCenter + projDepth + 0.06]) {
              const px = obb.cx + d.nx * pDist + d.tx * tOff;
              const pz = obb.cz + d.nz * pDist + d.tz * tOff;
              if (
                isBlockedInClearanceGrid(clearanceGrid, px, pz, bi) ||
                sampleRenderedTerrainWorldY(px, pz, exaggeration) < 0.12
              ) {
                clear = false;
                break;
              }
            }
            if (!clear) break;
          }
          if (!clear) continue;
          const frontCheckX = obb.cx + d.nx * (d.distFromCenter + projDepth + 0.45);
          const frontCheckZ = obb.cz + d.nz * (d.distFromCenter + projDepth + 0.45);
          const score =
            (isStreetFrontageInGrid(clearanceGrid, frontCheckX, frontCheckZ) ? 10 : 0) +
            d.halfSpan;
          if (score > bestScore) {
            bestScore = score;
            bestDir = d;
          }
        }

        if (bestDir) {
          const halfSpan =
            activeDetail === 'carport'
              ? Math.min(0.24, bestDir.halfSpan * 0.52)
              : Math.min(0.28, bestDir.halfSpan * 0.46);
          const lateralShift =
            activeDetail === 'carport' && bestDir.halfSpan > halfSpan + 0.08
              ? bestDir.halfSpan - halfSpan - 0.04
              : 0;
          const centerDist = bestDir.distFromCenter + projDepth * 0.5;
          const pcx = obb.cx + bestDir.nx * centerDist + bestDir.tx * lateralShift;
          const pcz = obb.cz + bestDir.nz * centerDist + bestDir.tz * lateralShift;
          const localTerrY = sampleRenderedTerrainWorldY(pcx, pcz, exaggeration);
          const subRootY = Math.min(flatRootY, localTerrY - 0.28);
          const slabTopY =
            padRoofBaseY + (activeDetail === 'carport' ? 0.022 : 0.042);

          // Grounded concrete porch deck or brushed concrete carport driveway pad
          emitOrientedBox(
            solidAcc,
            flatRoofAcc,
            pcx, pcz,
            bestDir.tx, bestDir.tz, bestDir.nx, bestDir.nz,
            halfSpan, projDepth * 0.5,
            subRootY, slabTopY,
            plinthCol.r, plinthCol.g, plinthCol.b,
            activeDetail === 'carport' ? 0.78 : wr * 0.92,
            activeDetail === 'carport' ? 0.77 : wg * 0.92,
            activeDetail === 'carport' ? 0.74 : wb * 0.9
          );

          // Two slender grounded outer support columns
          const colEaveY =
            padRoofBaseY +
            Math.min(
              activeDetail === 'carport' ? 0.26 : 0.27,
              spec.wallHeight * 0.78
            );
          const colWallY = colEaveY + 0.055;
          const outerDist = bestDir.distFromCenter + projDepth - 0.025;
          for (const sgn of [-1, 1]) {
            const colX =
              obb.cx +
              bestDir.nx * outerDist +
              bestDir.tx * (lateralShift + sgn * (halfSpan - 0.028));
            const colZ =
              obb.cz +
              bestDir.nz * outerDist +
              bestDir.tz * (lateralShift + sgn * (halfSpan - 0.028));
            emitOrientedBox(
              solidAcc,
              flatRoofAcc,
              colX, colZ,
              bestDir.tx, bestDir.tz, bestDir.nx, bestDir.nz,
              0.024, 0.024,
              subRootY, colEaveY,
              wr, wg, wb, wr, wg, wb
            );
          }

          // Sloped mono-pitch porch / carport canopy roof matching house roof material!
          const wx1 =
            obb.cx +
            bestDir.nx * (bestDir.distFromCenter - 0.01) +
            bestDir.tx * (lateralShift - halfSpan - 0.02);
          const wz1 =
            obb.cz +
            bestDir.nz * (bestDir.distFromCenter - 0.01) +
            bestDir.tz * (lateralShift - halfSpan - 0.02);
          const wx2 =
            obb.cx +
            bestDir.nx * (bestDir.distFromCenter - 0.01) +
            bestDir.tx * (lateralShift + halfSpan + 0.02);
          const wz2 =
            obb.cz +
            bestDir.nz * (bestDir.distFromCenter - 0.01) +
            bestDir.tz * (lateralShift + halfSpan + 0.02);
          const ox1 = wx1 + bestDir.nx * (projDepth + 0.04);
          const oz1 = wz1 + bestDir.nz * (projDepth + 0.04);
          const ox2 = wx2 + bestDir.nx * (projDepth + 0.04);
          const oz2 = wz2 + bestDir.nz * (projDepth + 0.04);

          emitOrientedQuad(
            activePitchedRoofAcc,
            ox1, colEaveY, oz1,
            ox2, colEaveY, oz2,
            wx2, colWallY, wz2,
            wx1, colWallY, wz1,
            0, 0.04, halfSpan * 2.2, 0.92,
            bestDir.nx * 0.25, 0.96, bestDir.nz * 0.25,
            rr, rg, rb
          );
        }
      }
    }

    if (spec.hasBeacon) {
      beaconPositions.push([obb.cx, eaveY + spec.roofRise + 0.45, obb.cz]);
    }
  }

  return {
    wallsByClass: {
      glass: finalizeGeoAccum(wallAcc.glass),
      condo: finalizeGeoAccum(wallAcc.condo),
      campus: finalizeGeoAccum(wallAcc.campus),
      commercial: finalizeGeoAccum(wallAcc.commercial),
      solid: finalizeGeoAccum(wallAcc.solid),
      residential: finalizeGeoAccum(wallAcc.residential),
    },
    pitchedRoofsGeo: finalizeGeoAccum(pitchedRoofAcc),
    clayTileRoofsGeo: finalizeGeoAccum(clayTileRoofAcc),
    flatRoofsGeo: finalizeGeoAccum(flatRoofAcc),
    beaconPositions,
  };
}

export interface BuildingSectorChunk {
  wallsByClass: Record<BuildingWallClass, THREE.BufferGeometry>;
  pitchedRoofsGeo: THREE.BufferGeometry;
  clayTileRoofsGeo: THREE.BufferGeometry;
  flatRoofsGeo: THREE.BufferGeometry;
}

export function buildSectorizedBuildingsGeometry(
  buildings: RealBuildingFootprint[],
  exaggeration: number,
  roads?: ReadonlyArray<RealRoadSegment>
): {
  sectors: BuildingSectorChunk[];
  beaconPositions: Array<[number, number, number]>;
} {
  // Run Z-fighting deconfliction globally across ALL sectors first so podium-tower complexes
  // straddling a sector boundary (e.g. Felcris Centrale at x = -35) are deconflicted seamlessly!
  const globalDeconf = computeBuildingDeconfliction(buildings, exaggeration);

  const buckets: RealBuildingFootprint[][] = Array.from(
    { length: REGIONAL_SECTOR_COUNT },
    () => []
  );
  const deconfBuckets: BuildingDeconflictionEntry[][] = Array.from(
    { length: REGIONAL_SECTOR_COUNT },
    () => []
  );
  for (let i = 0; i < buildings.length; i++) {
    const b = buildings[i];
    if (!b.p || b.p.length === 0) continue;
    const [x0, z0] = b.p[0];
    const sec = getRegionalSectorIndex(x0, z0);
    buckets[sec].push(b);
    deconfBuckets[sec].push(globalDeconf[i]);
  }

  // Partition roads into overlapping sector buckets (+1 margin via segment endpoints) so per-sector clearance is instant
  const roadBuckets: RealRoadSegment[][] = Array.from(
    { length: REGIONAL_SECTOR_COUNT },
    () => []
  );
  if (roads) {
    for (let ri = 0; ri < roads.length; ri++) {
      const rd = roads[ri];
      if (!rd.p || rd.p.length < 2) continue;
      let prevSec = -1;
      for (let k = 0; k < rd.p.length; k += Math.max(1, Math.floor(rd.p.length / 4))) {
        const sec = getRegionalSectorIndex(rd.p[k][0], rd.p[k][1]);
        if (sec !== prevSec) {
          roadBuckets[sec].push(rd);
          prevSec = sec;
        }
      }
      const lastPt = rd.p[rd.p.length - 1];
      const endSec = getRegionalSectorIndex(lastPt[0], lastPt[1]);
      if (endSec !== prevSec) {
        roadBuckets[endSec].push(rd);
      }
    }
  }

  const sectors: BuildingSectorChunk[] = [];
  const beaconPositions: Array<[number, number, number]> = [];
  for (let s = 0; s < REGIONAL_SECTOR_COUNT; s++) {
    if (buckets[s].length === 0) continue;
    const built = buildRealBuildingsGeometry(
      buckets[s],
      exaggeration,
      roadBuckets[s],
      deconfBuckets[s]
    );
    sectors.push({
      wallsByClass: built.wallsByClass,
      pitchedRoofsGeo: built.pitchedRoofsGeo,
      clayTileRoofsGeo: built.clayTileRoofsGeo,
      flatRoofsGeo: built.flatRoofsGeo,
    });
    for (const bp of built.beaconPositions) beaconPositions.push(bp);
  }

  return { sectors, beaconPositions };
}

/**
 * Builds merged GPU BufferGeometries for all satellite-verified resort & hotel turquoise
 * swimming pools (kidney, oval, rectangular + travertine sun-decks + grounded podium skirts)
 * and intertidal coastal stone groynes across Lanang, Downtown Davao & Samal Island.
 */
export function buildLandmarkPoolsAndGroynesGeometry(
  pools: readonly SwimmingPoolSpec[],
  groynes: readonly CoastalGroyneSpec[],
  exaggeration: number
): {
  poolWaterGeo: THREE.BufferGeometry;
  poolDeckGeo: THREE.BufferGeometry;
  groynesGeo: THREE.BufferGeometry;
} {
  const waterAcc = makeGeoAccum();
  const deckAcc = makeGeoAccum();
  const groyneAcc = makeGeoAccum();

  const makePoolContour = (
    cx: number,
    cz: number,
    hl: number,
    hw: number,
    rotY: number,
    shape: SwimmingPoolSpec['shape']
  ): Array<[number, number]> => {
    const c = Math.cos(rotY);
    const sn = Math.sin(rotY);
    const toWorld = (lx: number, lz: number): [number, number] => [
      cx + lx * c - lz * sn,
      cz + lx * sn + lz * c,
    ];

    if (shape === 'rect') {
      // Reverse to negative signedAreaXZ so triangulatePolygonUpward & perimeter walls work seamlessly
      const raw: Array<[number, number]> = [
        toWorld(-hl, hw),
        toWorld(hl, hw),
        toWorld(hl, -hw),
        toWorld(-hl, -hw),
      ];
      return signedPolygonArea(raw) > 0 ? raw.reverse() : raw;
    }

    const N = 20;
    const raw: Array<[number, number]> = [];
    for (let i = 0; i < N; i++) {
      const th = (i / N) * Math.PI * 2;
      let lx = Math.cos(th) * hl;
      let lz = Math.sin(th) * hw;
      if (shape === 'kidney') {
        // Organic kidney bean pinch on one side + gentle curve
        const pinch = Math.sin(th) > 0 ? 1 - 0.34 * Math.pow(Math.sin(th), 2) : 1 + 0.08 * Math.pow(Math.sin(th), 2);
        lz *= pinch;
        lx += Math.sin(th * 2) * hl * 0.06;
      }
      raw.push(toWorld(lx, lz));
    }
    return signedPolygonArea(raw) > 0 ? raw.reverse() : raw;
  };

  const expandUpwardPolygonRing = (
    ringUpward: Array<[number, number]>,
    margin: number
  ): Array<[number, number]> => {
    const n = ringUpward.length;
    const out: Array<[number, number]> = [];
    for (let i = 0; i < n; i++) {
      const prev = ringUpward[(i - 1 + n) % n];
      const curr = ringUpward[i];
      const next = ringUpward[(i + 1) % n];

      const dx0 = curr[0] - prev[0];
      const dz0 = curr[1] - prev[1];
      const l0 = Math.hypot(dx0, dz0) || 1;
      const nx0 = -dz0 / l0;
      const nz0 = dx0 / l0;

      const dx1 = next[0] - curr[0];
      const dz1 = next[1] - curr[1];
      const l1 = Math.hypot(dx1, dz1) || 1;
      const nx1 = -dz1 / l1;
      const nz1 = dx1 / l1;

      let bx = nx0 + nx1;
      let bz = nz0 + nz1;
      const bl = Math.hypot(bx, bz);
      if (bl < 1e-4) {
        bx = nx0;
        bz = nz0;
      } else {
        bx /= bl;
        bz /= bl;
      }
      const dot = Math.max(0.52, nx0 * bx + nz0 * bz);
      const miter = Math.min(1.75, 1 / dot);
      out.push([curr[0] + bx * margin * miter, curr[1] + bz * margin * miter]);
    }
    return out;
  };

  for (const pool of pools) {
    const margin = pool.deckMargin ?? 0.24;
    const lift = pool.deckLift ?? 0;
    let waterRing: Array<[number, number]>;
    let deckRing: Array<[number, number]>;

    if (pool.p && pool.p.length >= 3) {
      const cleaned = sanitizeBuildingRing(pool.p);
      if (cleaned && cleaned.ring.length >= 3) {
        waterRing =
          signedPolygonArea(cleaned.ring) > 0
            ? [...cleaned.ring].reverse()
            : cleaned.ring;
        deckRing = expandUpwardPolygonRing(waterRing, margin);
      } else {
        waterRing = makePoolContour(
          pool.cx,
          pool.cz,
          pool.length * 0.5,
          pool.width * 0.5,
          pool.rotY,
          pool.shape
        );
        deckRing = makePoolContour(
          pool.cx,
          pool.cz,
          pool.length * 0.5 + margin,
          pool.width * 0.5 + margin,
          pool.rotY,
          pool.shape
        );
      }
    } else {
      deckRing = makePoolContour(
        pool.cx,
        pool.cz,
        pool.length * 0.5 + margin,
        pool.width * 0.5 + margin,
        pool.rotY,
        pool.shape
      );
      waterRing = makePoolContour(
        pool.cx,
        pool.cz,
        pool.length * 0.5,
        pool.width * 0.5,
        pool.rotY,
        pool.shape
      );
    }

    let maxRingTerrainY = Math.max(
      0.16,
      sampleRenderedTerrainWorldY(pool.cx, pool.cz, exaggeration)
    );
    let minRingTerrainY = maxRingTerrainY;
    for (let i = 0; i < deckRing.length; i++) {
      const ty = sampleRenderedTerrainWorldY(
        deckRing[i][0],
        deckRing[i][1],
        exaggeration
      );
      if (ty > maxRingTerrainY) maxRingTerrainY = ty;
      if (ty < minRingTerrainY) minRingTerrainY = ty;
    }
    const deckTopY = maxRingTerrainY + lift + 0.095;
    const waterTopY = deckTopY + 0.036;
    const skirtBottomY = Math.max(-0.4, minRingTerrainY - 0.55);

    const deckTris = triangulatePolygonUpward(deckRing);
    const waterTris = triangulatePolygonUpward(waterRing);

    // Travertine sun-deck surface + grounded coping/podium side walls
    emitPolygonTopCap(deckAcc, deckRing, deckTris, deckTopY, 0.92, 0.89, 0.83, 0.6);
    for (let i = 0; i < deckRing.length; i++) {
      const [x1, z1] = deckRing[i];
      const [x2, z2] = deckRing[(i + 1) % deckRing.length];
      const dx = x2 - x1;
      const dz = z2 - z1;
      if (Math.hypot(dx, dz) < 0.02) continue;
      emitOrientedQuad(
        deckAcc,
        x1, skirtBottomY, z1, x2, skirtBottomY, z2, x2, deckTopY, z2, x1, deckTopY, z1,
        0, 0, 0.4, 0.4, -dz, 0, dx, 0.84, 0.8, 0.74
      );
    }

    // Luminous turquoise resort pool water surface
    emitPolygonTopCap(waterAcc, waterRing, waterTris, waterTopY, 0.14, 0.84, 0.88, 0.8);
  }

  // Coastal intertidal stone groynes / breakwaters (Lanang beachfront)
  for (const gr of groynes) {
    const dx = gr.xEnd - gr.xStart;
    const dz = gr.zEnd - gr.zStart;
    const len = Math.hypot(dx, dz);
    if (len < 0.1) continue;
    const ux = dx / len;
    const uz = dz / len;
    const vx = -uz;
    const vz = ux;
    const cx = (gr.xStart + gr.xEnd) * 0.5;
    const cz = (gr.zStart + gr.zEnd) * 0.5;
    emitOrientedBox(
      groyneAcc,
      groyneAcc,
      cx, cz, ux, uz, vx, vz,
      len * 0.5, gr.width * 0.5,
      -0.12, 0.25,
      0.52, 0.5, 0.47,
      0.62, 0.6, 0.56,
      0, 0.5
    );
  }

  return {
    poolWaterGeo: finalizeGeoAccum(waterAcc),
    poolDeckGeo: finalizeGeoAccum(deckAcc),
    groynesGeo: finalizeGeoAccum(groyneAcc),
  };
}

export const TAGUM_FLYOVER_AX = 2136.55;
export const TAGUM_FLYOVER_AZ = -4088.85;
export const TAGUM_FLYOVER_BX = 2236.35;
export const TAGUM_FLYOVER_BZ = -4216.3;
export const TAGUM_FLYOVER_LEN = Math.hypot(
  TAGUM_FLYOVER_BX - TAGUM_FLYOVER_AX,
  TAGUM_FLYOVER_BZ - TAGUM_FLYOVER_AZ
);
export const TAGUM_FLYOVER_UX =
  (TAGUM_FLYOVER_BX - TAGUM_FLYOVER_AX) / TAGUM_FLYOVER_LEN;
export const TAGUM_FLYOVER_UZ =
  (TAGUM_FLYOVER_BZ - TAGUM_FLYOVER_AZ) / TAGUM_FLYOVER_LEN;

export interface TagumFlyoverSample {
  inSpan: boolean;
  sAlong: number;
  signedPerp: number;
  perpDist: number;
  rampBlend: number;
  liftUnits: number;
}

/**
 * Evaluates the elevated 4-lane divided Tagum National Highway Flyover viaduct profile
 * arching cleanly above the Pioneer Avenue – Apokon Road intersection in downtown Tagum City.
 */
export function sampleTagumFlyoverProfile(
  px: number,
  pz: number
): TagumFlyoverSample {
  const dx = px - TAGUM_FLYOVER_AX;
  const dz = pz - TAGUM_FLYOVER_AZ;
  const sAlong = dx * TAGUM_FLYOVER_UX + dz * TAGUM_FLYOVER_UZ;
  const signedPerp = -dx * TAGUM_FLYOVER_UZ + dz * TAGUM_FLYOVER_UX;
  const perpDist = Math.abs(signedPerp);

  if (sAlong <= -1.0 || sAlong >= TAGUM_FLYOVER_LEN + 1.0 || perpDist > 3.2) {
    return {
      inSpan: false,
      sAlong,
      signedPerp,
      perpDist,
      rampBlend: 0,
      liftUnits: 0,
    };
  }

  const rampLen = 26.0;
  const tIn = Math.max(0, Math.min(1, sAlong / rampLen));
  const tOut = Math.max(0, Math.min(1, (TAGUM_FLYOVER_LEN - sAlong) / rampLen));
  const sIn = tIn * tIn * (3 - 2 * tIn);
  const sOut = tOut * tOut * (3 - 2 * tOut);
  const rampBlend = sIn * sOut;
  return {
    inSpan: true,
    sAlong,
    signedPerp,
    perpDist,
    rampBlend,
    liftUnits: 0.92 * rampBlend,
  };
}

/**
 * Builds merged GPU BufferGeometries for the real OSM road network across
 * Davao City, Samal Island (Circumferential Road & town streets), and Calinan–Malagos:
 * - Coastal Highway (6-lane divided expressway with elevated viaduct piers over Davao Gulf & Bucana River!)
 * - Arterial highways & avenues (trunk + primary + secondary)
 * - Sectorized block-by-block town & subdivision streets (tertiary + local) for fast frustum culling
 */
export function buildRealRoadGeometries(
  roads: RealRoadSegment[],
  exaggeration: number
): {
  coastalDeckGeo: THREE.BufferGeometry;
  coastalParapetGeo: THREE.BufferGeometry;
  coastalPierPositions: Array<[number, number, number, number]>;
  arterialGeo: THREE.BufferGeometry;
  localGeos: THREE.BufferGeometry[];
  sidewalkGeos: THREE.BufferGeometry[];
  intersectionPadGeos: THREE.BufferGeometry[];
  crosswalkGeos: THREE.BufferGeometry[];
  roadsideShrubSeeds: RoadsideShrubSeed[];
  streetLampPositions: Array<{ x: number; y: number; z: number; rotY: number; isCoastal: boolean }>;
} {
  type RAccum = { pos: number[]; uv: number[]; idx: number[] };
  const makeAcc = (): RAccum => ({ pos: [], uv: [], idx: [] });

  const coastalDeck = makeAcc();
  const coastalParapet = makeAcc();
  const arterial = makeAcc();
  const intersectionPadBuckets: RAccum[] = Array.from(
    { length: REGIONAL_SECTOR_COUNT },
    () => makeAcc()
  );
  const crosswalkBuckets: RAccum[] = Array.from(
    { length: REGIONAL_SECTOR_COUNT },
    () => makeAcc()
  );
  const localBuckets: RAccum[] = Array.from(
    { length: REGIONAL_SECTOR_COUNT },
    () => makeAcc()
  );
  const sidewalkBuckets: RAccum[] = Array.from(
    { length: REGIONAL_SECTOR_COUNT },
    () => makeAcc()
  );
  const coastalPierPositions: Array<[number, number, number, number]> = [];
  const roadsideShrubSeeds: RoadsideShrubSeed[] = [];
  const streetLampPositions: Array<{
    x: number;
    y: number;
    z: number;
    rotY: number;
    isCoastal: boolean;
  }> = [];

  const widths: Record<RealRoadSegment['t'], number> = {
    coastal: 1.36,
    trunk: 1.66,
    primary: 1.36,
    secondary: 1.06,
    tertiary: 0.78,
    local: 0.56,
  };

  const isNearCustomRotunda = (px: number, pz: number): boolean =>
    Math.hypot(px - -230.35, pz - 330.65) < 19.5 ||
    Math.hypot(px - 58.35, pz - 100.95) < 15.0 ||
    Math.hypot(px - 607.55, pz - -286.85) < 15.0 ||
    (px >= 146 && px <= 160 && pz >= -70 && pz <= -25);

  const computeAtGradeRoadY = (
    px: number,
    pz: number,
    isBridge: boolean,
    yLift: number
  ): { yC: number; overRiver: boolean; elevM: number } => {
    const elevM = sampleTerrainHeightMeters(px, pz, exaggeration);
    const renderedY = sampleRenderedTerrainWorldY(px, pz, exaggeration);
    const overRiver = isInsideAnyRiverWater(px, pz, 0.35);
    const riverDeckMin = overRiver
      ? sampleRiverWaterSurfaceWorldY(px, pz, exaggeration) + 0.56
      : 0.12;
    if (isNearCustomRotunda(px, pz) && !isBridge) {
      return {
        yC: Math.max(riverDeckMin, sampleRotundaRoadwayWorldY(px, pz, exaggeration)),
        overRiver,
        elevM,
      };
    }
    const bridgeMin = Math.max(riverDeckMin, isBridge ? 1.15 : 0.12);
    const flyoverLift = isBridge ? sampleTagumFlyoverProfile(px, pz).liftUnits : 0;
    return {
      yC: Math.max(bridgeMin, renderedY + yLift) + flyoverLift,
      overRiver,
      elevM,
    };
  };

  // ---------------------------------------------------------------------------
  // 1. Detect Real Multi-Arm Street Intersections + Road Surface Hash
  //    so sidewalks recess cleanly at junctions and crosswalks land on real arms!
  // ---------------------------------------------------------------------------
  type JuncArm = {
    dx: number;
    dz: number;
    len: number;
    width: number;
    yLift: number;
    roadType: RealRoadSegment['t'];
  };
  type JuncNode = {
    sx: number;
    sz: number;
    count: number;
    maxWidth: number;
    maxLift: number;
    hasMajorRoad: boolean;
    arms: JuncArm[];
  };

  const JUNC_SNAP = 0.72;
  const juncMap = new Map<number, JuncNode>();
  const juncKey = (x: number, z: number): number => {
    const gx = Math.round(x / JUNC_SNAP) + 65536;
    const gz = Math.round(z / JUNC_SNAP) + 65536;
    return gx * 131072 + gz;
  };

  // Spatial road-cell table (`0.55u` cells) storing bitmask or first roadIdx + -2 for multi-road overlap
  const ROAD_CELL = 0.55;
  const roadSurfOwner = new Map<number, number>();
  const roadCellKey = (x: number, z: number): number => {
    const gx = Math.floor(x / ROAD_CELL) + 65536;
    const gz = Math.floor(z / ROAD_CELL) + 65536;
    return gx * 131072 + gz;
  };
  const markRoadSurfacePoint = (x: number, z: number, rHalf: number, rIdx: number) => {
    const c0 = Math.floor((x - rHalf) / ROAD_CELL);
    const c1 = Math.floor((x + rHalf) / ROAD_CELL);
    const z0 = Math.floor((z - rHalf) / ROAD_CELL);
    const z1 = Math.floor((z + rHalf) / ROAD_CELL);
    const rSq = rHalf * rHalf;
    for (let gz = z0; gz <= z1; gz++) {
      const cz = (gz + 0.5) * ROAD_CELL;
      const dz = cz - z;
      for (let gx = c0; gx <= c1; gx++) {
        const cx = (gx + 0.5) * ROAD_CELL;
        const dx = cx - x;
        if (dx * dx + dz * dz <= rSq) {
          const key = (gx + 65536) * 131072 + (gz + 65536);
          const prev = roadSurfOwner.get(key);
          if (prev === undefined) roadSurfOwner.set(key, rIdx);
          else if (prev !== rIdx) roadSurfOwner.set(key, -2);
        }
      }
    }
  };
  const hitsOtherRoadAsphalt = (x: number, z: number, selfRoadIdx: number): boolean => {
    const key = roadCellKey(x, z);
    const own = roadSurfOwner.get(key);
    return own !== undefined && own !== selfRoadIdx;
  };

  const addArmIfDistinct = (node: JuncNode, arm: JuncArm) => {
    for (let i = 0; i < node.arms.length; i++) {
      const ex = node.arms[i];
      if (ex.dx * arm.dx + ex.dz * arm.dz > 0.84) {
        if (arm.width > ex.width) node.arms[i] = arm;
        return;
      }
    }
    node.arms.push(arm);
  };

  for (let ri = 0; ri < roads.length; ri++) {
    const r = roads[ri];
    if (r.p.length < 2 || r.t === 'coastal' || r.b === 1) continue;
    const w = widths[r.t];
    const yLift =
      r.t === 'trunk'
        ? 0.16
        : r.t === 'primary'
        ? 0.14
        : r.t === 'secondary'
        ? 0.12
        : 0.09;
    const isMajor =
      r.t === 'trunk' || r.t === 'primary' || r.t === 'secondary' || r.t === 'tertiary';

    // Rasterize road asphalt occupancy so sidewalks never cross intersecting roads
    for (let k = 0; k < r.p.length - 1; k++) {
      const [x1, z1] = r.p[k];
      const [x2, z2] = r.p[k + 1];
      const segLen = Math.hypot(x2 - x1, z2 - z1);
      if (segLen < 0.04) continue;
      const steps = Math.max(1, Math.ceil(segLen / 0.5));
      for (let s = 0; s <= steps; s++) {
        const t = s / steps;
        markRoadSurfacePoint(x1 + (x2 - x1) * t, z1 + (z2 - z1) * t, w * 0.52, ri);
      }
    }

    // Register vertices and outgoing arm vectors in junction table
    for (let k = 0; k < r.p.length; k++) {
      const [vx, vz] = r.p[k];
      if (isNearCustomRotunda(vx, vz) || isInsideDvoAerodrome(vx, vz, 0.5)) continue;
      const key = juncKey(vx, vz);
      let node = juncMap.get(key);
      if (!node) {
        node = {
          sx: vx,
          sz: vz,
          count: 1,
          maxWidth: w,
          maxLift: yLift,
          hasMajorRoad: isMajor,
          arms: [],
        };
        juncMap.set(key, node);
      } else {
        node.sx += vx;
        node.sz += vz;
        node.count++;
        if (w > node.maxWidth) node.maxWidth = w;
        if (yLift > node.maxLift) node.maxLift = yLift;
        if (isMajor) node.hasMajorRoad = true;
      }

      if (k > 0) {
        const [px, pz] = r.p[k - 1];
        const l = Math.hypot(px - vx, pz - vz);
        if (l >= 0.35) {
          addArmIfDistinct(node, {
            dx: (px - vx) / l,
            dz: (pz - vz) / l,
            len: l,
            width: w,
            yLift,
            roadType: r.t,
          });
        }
      }
      if (k < r.p.length - 1) {
        const [nx, nz] = r.p[k + 1];
        const l = Math.hypot(nx - vx, nz - vz);
        if (l >= 0.35) {
          addArmIfDistinct(node, {
            dx: (nx - vx) / l,
            dz: (nz - vz) / l,
            len: l,
            width: w,
            yLift,
            roadType: r.t,
          });
        }
      }
    }
  }

  // Collect true >=3-arm intersections into a fast spatial lookup grid (`2.5u` cells) + sector buckets
  type ValidJunction = {
    x: number;
    z: number;
    clearR: number;
    maxWidth: number;
    maxLift: number;
    hasMajorRoad: boolean;
    arms: JuncArm[];
  };
  const juncLookup = new Map<number, ValidJunction[]>();
  const juncLookupCell = 2.5;
  const sectorJunctions: ValidJunction[][] = Array.from(
    { length: REGIONAL_SECTOR_COUNT },
    () => []
  );

  for (const node of juncMap.values()) {
    if (node.arms.length < 3) continue;
    const jx = node.sx / node.count;
    const jz = node.sz / node.count;
    if (isInsideAnyRiverWater(jx, jz, 0.5)) continue;
    const elev = sampleTerrainHeightMeters(jx, jz, exaggeration);
    if (elev < 0.9) continue;
    const vj: ValidJunction = {
      x: jx,
      z: jz,
      clearR: node.maxWidth * 0.68 + 0.32,
      maxWidth: node.maxWidth,
      maxLift: node.maxLift,
      hasMajorRoad: node.hasMajorRoad,
      arms: node.arms,
    };
    const gx = Math.floor(jx / juncLookupCell) + 32768;
    const gz = Math.floor(jz / juncLookupCell) + 32768;
    const lKey = gx * 65536 + gz;
    let arr = juncLookup.get(lKey);
    if (!arr) {
      arr = [];
      juncLookup.set(lKey, arr);
    }
    arr.push(vj);
    if (node.hasMajorRoad) {
      sectorJunctions[getRegionalSectorIndex(jx, jz)].push(vj);
    }
  }

  const isInsideJunctionClearZone = (px: number, pz: number): boolean => {
    const gx0 = Math.floor(px / juncLookupCell) + 32768;
    const gz0 = Math.floor(pz / juncLookupCell) + 32768;
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        const arr = juncLookup.get((gx0 + dx) * 65536 + (gz0 + dz));
        if (!arr) continue;
        for (let i = 0; i < arr.length; i++) {
          const j = arr[i];
          const ddx = px - j.x;
          const ddz = pz - j.z;
          if (ddx * ddx + ddz * ddz <= j.clearR * j.clearR) return true;
        }
      }
    }
    return false;
  };

  // Emit balanced intersection asphalt pads + continental zebra crosswalks across ALL 44 sectors
  // (covering Downtown Davao, Samal resorts/towns, Panabo, Carmen, and Tagum City!)
  const MAX_JUNCTIONS_PER_SECTOR = 135;
  for (let sec = 0; sec < REGIONAL_SECTOR_COUNT; sec++) {
    const list = sectorJunctions[sec];
    if (list.length === 0) continue;
    const intersectionPadAcc = intersectionPadBuckets[sec];
    const crosswalkAcc = crosswalkBuckets[sec];
    list.sort((a, b) => b.maxWidth * 10 + b.arms.length - (a.maxWidth * 10 + a.arms.length));
    const count = Math.min(MAX_JUNCTIONS_PER_SECTOR, list.length);
    for (let ji = 0; ji < count; ji++) {
      const j = list[ji];
      const padR = j.maxWidth * 0.56 + 0.12;
      const centerRoad = computeAtGradeRoadY(j.x, j.z, false, j.maxLift);
      if (centerRoad.overRiver) continue;

      // 8-sided flush asphalt junction pad hiding intersecting lane-stripe seams
      const N_OCT = 8;
      const baseV = intersectionPadAcc.pos.length / 3;
      intersectionPadAcc.pos.push(j.x, centerRoad.yC + 0.005, j.z);
      intersectionPadAcc.uv.push(0.5, 0.5);
      for (let k = 0; k < N_OCT; k++) {
        const ang = (k / N_OCT) * Math.PI * 2;
        const vx = j.x + Math.cos(ang) * padR;
        const vz = j.z + Math.sin(ang) * padR;
        const vRoad = computeAtGradeRoadY(vx, vz, false, j.maxLift);
        intersectionPadAcc.pos.push(vx, vRoad.yC + 0.005, vz);
        intersectionPadAcc.uv.push(0.5 + Math.cos(ang) * 0.48, 0.5 + Math.sin(ang) * 0.48);
      }
      for (let k = 0; k < N_OCT; k++) {
        const kNext = (k + 1) % N_OCT;
        intersectionPadAcc.idx.push(baseV, baseV + 1 + kNext, baseV + 1 + k);
      }

      // Continental pedestrian zebra crosswalk + stop bar on major/collector approach arms
      for (let ai = 0; ai < j.arms.length; ai++) {
        const arm = j.arms[ai];
        if (arm.width < 0.75 || arm.len < j.maxWidth * 0.65 + 0.72) continue;
        // Skip if another junction sits immediately on top of this crosswalk
        const setback = j.maxWidth * 0.54 + 0.34;
        const cwx = j.x + arm.dx * setback;
        const cwz = j.z + arm.dz * setback;
        if (isInsideAnyRiverWater(cwx, cwz, 0.4)) continue;

        const rx = -arm.dz;
        const rz = arm.dx;
        const halfCW = arm.width * 0.43;
        const halfCD = 0.21; // 4.2m crosswalk + stop-bar zone

        const p0x = cwx - rx * halfCW - arm.dx * halfCD;
        const p0z = cwz - rz * halfCW - arm.dz * halfCD;
        const p1x = cwx + rx * halfCW - arm.dx * halfCD;
        const p1z = cwz + rz * halfCW - arm.dz * halfCD;
        const p2x = cwx + rx * halfCW + arm.dx * halfCD;
        const p2z = cwz + rz * halfCW + arm.dz * halfCD;
        const p3x = cwx - rx * halfCW + arm.dx * halfCD;
        const p3z = cwz - rz * halfCW + arm.dz * halfCD;

        const y0 = computeAtGradeRoadY(p0x, p0z, false, arm.yLift).yC + 0.009;
        const y1 = computeAtGradeRoadY(p1x, p1z, false, arm.yLift).yC + 0.009;
        const y2 = computeAtGradeRoadY(p2x, p2z, false, arm.yLift).yC + 0.009;
        const y3 = computeAtGradeRoadY(p3x, p3z, false, arm.yLift).yC + 0.009;

        const cwBase = crosswalkAcc.pos.length / 3;
        crosswalkAcc.pos.push(
          p0x, y0, p0z,
          p1x, y1, p1z,
          p2x, y2, p2z,
          p3x, y3, p3z
        );
        // v=1 near junction (zebra bars), v=0 farther up arm (stop bar facing oncoming vehicles)
        crosswalkAcc.uv.push(0, 1, 1, 1, 1, 0, 0, 0);
        crosswalkAcc.idx.push(cwBase, cwBase + 1, cwBase + 2, cwBase, cwBase + 2, cwBase + 3);
      }
    }
  }

  // Tropical bougainvillea / hibiscus / ornamental roadside shrub palette
  const shrubPalette = [
    0x468e42, // lush tropical hedge green
    0x559d4b, // sunlit golden-ficus green
    0x3a7d39, // deep rainforest ornamental green
    0xd84682, // vibrant magenta bougainvillea
    0xe05262, // coral-crimson hibiscus/bougainvillea
    0xe6a13a, // golden-orange santan / duranta
  ];
  let shrubHash = 71933;
  const nextShrubRand = () => {
    shrubHash = (shrubHash * 1664525 + 1013904223) >>> 0;
    return shrubHash / 0xffffffff;
  };

  const isUrbanOrResortTownZone = (px: number, pz: number): boolean => {
    // Downtown Davao & Urban Core, Samal beachfront resorts & Babak/Peñaplata, Panabo City, Carmen, Tagum City
    if (px >= -380 && px <= 460 && pz >= -760 && pz <= 360) return true; // Davao Urban
    if (px >= 530 && samalIslandMask(px, pz) > -15) return true; // Samal Island Resorts & Towns
    if (px >= 500 && px <= 1120 && pz >= -2980 && pz <= -2350) return true; // Panabo City
    if (px >= 1050 && px <= 1580 && pz >= -3620 && pz <= -3150) return true; // Carmen & Banana Beach corridor
    if (px >= 1720 && px <= 2580 && pz >= -4620 && pz <= -3780) return true; // Tagum City
    return false;
  };

  const addRibbon = (
    acc: RAccum,
    roadIdx: number,
    roadType: RealRoadSegment['t'],
    pts: Array<[number, number]>,
    width: number,
    isCoastal: boolean,
    isBridge: boolean,
    yLift: number
  ) => {
    const wantCurbedSidewalk =
      !isCoastal &&
      !isBridge &&
      (roadType === 'trunk' ||
        roadType === 'primary' ||
        roadType === 'secondary' ||
        roadType === 'tertiary' ||
        (roadType === 'local' && isUrbanOrResortTownZone(pts[0][0], pts[0][1])));
    const swWidth =
      roadType === 'trunk' || roadType === 'primary'
        ? 0.24
        : roadType === 'secondary'
        ? 0.21
        : roadType === 'tertiary'
        ? 0.18
        : 0.145;
    const curbH = 0.034;

    const sampled: Array<[number, number]> = [];
    const maxStep = isCoastal
      ? 3.5
      : isBridge
      ? 2.4
      : wantCurbedSidewalk
      ? 1.65
      : roadType === 'local'
      ? 4.8
      : 3.6;
    for (let i = 0; i < pts.length - 1; i++) {
      const [x1, z1] = pts[i];
      const [x2, z2] = pts[i + 1];
      const len = Math.hypot(x2 - x1, z2 - z1);
      if (len < 0.05) continue;
      const steps = Math.max(1, Math.ceil(len / maxStep));
      for (let s = 0; s < steps; s++) {
        const f = s / steps;
        sampled.push([x1 + (x2 - x1) * f, z1 + (z2 - z1) * f]);
      }
    }
    sampled.push(pts[pts.length - 1]);
    if (sampled.length < 2) return;

    const baseVertex = acc.pos.length / 3;
    let accumLen = 0;
    let lastPierDist = -10;
    let lastLampDist = -10;
    let lastShrubDist = -10;
    const halfW = width * 0.5;

    const sampleY: number[] = new Array(sampled.length);
    const sampleRx: number[] = new Array(sampled.length);
    const sampleRz: number[] = new Array(sampled.length);
    const sampleDist: number[] = new Array(sampled.length);
    const sampleAllowSidewalk: boolean[] = new Array(sampled.length);

    for (let i = 0; i < sampled.length; i++) {
      const [px, pz] = sampled[i];
      const [prevX, prevZ] = sampled[Math.max(0, i - 1)];
      const [nextX, nextZ] = sampled[Math.min(sampled.length - 1, i + 1)];
      const tx = nextX - prevX;
      const tz = nextZ - prevZ;
      const tLen = Math.hypot(tx, tz) || 1;
      const rx = -tz / tLen;
      const rz = tx / tLen;

      if (i > 0) {
        accumLen += Math.hypot(px - sampled[i - 1][0], pz - sampled[i - 1][1]);
      }
      sampleRx[i] = rx;
      sampleRz[i] = rz;
      sampleDist[i] = accumLen;

      const lx = px - rx * halfW;
      const lz = pz - rz * halfW;
      const rrx = px + rx * halfW;
      const rrz = pz + rz * halfW;

      const elevM = sampleTerrainHeightMeters(px, pz, exaggeration);
      const renderedY = sampleRenderedTerrainWorldY(px, pz, exaggeration);
      const overRiver = isInsideAnyRiverWater(px, pz, 0.35);
      const riverDeckMin = overRiver
        ? sampleRiverWaterSurfaceWorldY(px, pz, exaggeration) + 0.56
        : 0.12;
      let yC: number;
      let coastalAtGrade = 1;
      let skipBucanaMainDeck = false;
      let inBucanaSpanZone = false;
      if (isCoastal) {
        const bucana = sampleBucanaBridgeProfile(px, pz, exaggeration);
        if (bucana.bridgeBlend > 0.001) {
          yC = Math.max(riverDeckMin, bucana.deckY);
          coastalAtGrade = 1 - bucana.bridgeBlend;
          skipBucanaMainDeck = Math.abs(bucana.sAlong) < 23.1 && bucana.perpDist <= 2.2;
          inBucanaSpanZone = Math.abs(bucana.sAlong) < 24.4 && bucana.perpDist <= 3.0;
        } else {
          // Only elevate offshore water crossings (Talomo Bay); keep onshore Coastal Rd smoothly at-grade
          coastalAtGrade = sampleCoastalAtGradeFactor(px, pz);
          const deckMin = Math.max(riverDeckMin, 1.12);
          const elevatedY = Math.max(deckMin, renderedY + 0.34);
          const atGradeY = Math.max(
            riverDeckMin,
            sampleRotundaRoadwayWorldY(px, pz, exaggeration)
          );
          yC = elevatedY * (1 - coastalAtGrade) + atGradeY * coastalAtGrade;
        }
      } else {
        if (isNearCustomRotunda(px, pz) && !isBridge) {
          yC = Math.max(
            riverDeckMin,
            sampleRotundaRoadwayWorldY(px, pz, exaggeration)
          );
        } else {
          const bridgeMin = Math.max(riverDeckMin, isBridge ? 1.15 : 0.12);
          const flyoverLift = isBridge ? sampleTagumFlyoverProfile(px, pz).liftUnits : 0;
          yC = Math.max(bridgeMin, renderedY + yLift) + flyoverLift;
        }
      }

      sampleY[i] = yC;
      sampleAllowSidewalk[i] =
        wantCurbedSidewalk &&
        !overRiver &&
        elevM > 1.15 &&
        !isNearCustomRotunda(px, pz) &&
        !isInsideDvoAerodrome(px, pz, 0.6) &&
        !isInsideJunctionClearZone(px, pz);

      acc.pos.push(lx, yC, lz, rrx, yC, rrz);
      acc.uv.push(0, accumLen * 0.16, 1, accumLen * 0.16);

      if (i < sampled.length - 1) {
        const [nxNext, nzNext] = sampled[i + 1];
        const nextBucana = isCoastal
          ? sampleBucanaBridgeProfile(nxNext, nzNext, exaggeration)
          : null;
        const nextSkip =
          nextBucana !== null &&
          Math.abs(nextBucana.sAlong) < 23.1 &&
          nextBucana.perpDist <= 2.2;
        if (!(skipBucanaMainDeck && nextSkip)) {
          const idx = baseVertex + i * 2;
          acc.idx.push(idx, idx + 1, idx + 2, idx + 1, idx + 3, idx + 2);
        }
      }

      // Tagum National Highway Flyover viaduct piers & outer concrete box-girder parapets
      const tagumProf = isBridge ? sampleTagumFlyoverProfile(px, pz) : null;
      if (
        tagumProf &&
        tagumProf.inSpan &&
        tagumProf.liftUnits > 0.28 &&
        tx * TAGUM_FLYOVER_UX + tz * TAGUM_FLYOVER_UZ > 0 &&
        accumLen - lastPierDist >= 8.5
      ) {
        lastPierDist = accumLen;
        const axisX = TAGUM_FLYOVER_AX + TAGUM_FLYOVER_UX * tagumProf.sAlong;
        const axisZ = TAGUM_FLYOVER_AZ + TAGUM_FLYOVER_UZ * tagumProf.sAlong;
        const rotY = Math.atan2(TAGUM_FLYOVER_UX, TAGUM_FLYOVER_UZ);
        coastalPierPositions.push([axisX, yC, axisZ, rotY]);
      }

      if (
        tagumProf &&
        tagumProf.inSpan &&
        tagumProf.liftUnits > 0.12 &&
        i < sampled.length - 1
      ) {
        const [nx, nz] = sampled[i + 1];
        const nFly = sampleTagumFlyoverProfile(nx, nz);
        const nRenderedY = sampleRenderedTerrainWorldY(nx, nz, exaggeration);
        const nyC = Math.max(1.15, nRenderedY + yLift) + nFly.liftUnits;
        // Outer viaduct fascia + raised safety barrier on the outer side (+rx, +rz for right-hand one-way carriageways)
        const outerSide = tagumProf.signedPerp >= 0 ? 1 : -1;
        const pRx = -TAGUM_FLYOVER_UZ * outerSide;
        const pRz = TAGUM_FLYOVER_UX * outerSide;
        const sx1 = px + pRx * (halfW * 0.96);
        const sz1 = pz + pRz * (halfW * 0.96);
        const sx2 = nx + pRx * (halfW * 0.96);
        const sz2 = nz + pRz * (halfW * 0.96);
        const pBase = coastalParapet.pos.length / 3;
        coastalParapet.pos.push(
          sx1, yC - 0.52, sz1,
          sx2, nyC - 0.52, sz2,
          sx2, nyC + 0.09, sz2,
          sx1, yC + 0.09, sz1
        );
        coastalParapet.uv.push(0, 0, 1, 0, 1, 1, 0, 1);
        if (outerSide > 0) {
          coastalParapet.idx.push(pBase, pBase + 1, pBase + 2, pBase, pBase + 2, pBase + 3);
        } else {
          coastalParapet.idx.push(pBase, pBase + 2, pBase + 1, pBase, pBase + 3, pBase + 2);
        }
      }

      if (
        isCoastal &&
        !inBucanaSpanZone &&
        coastalAtGrade < 0.35 &&
        accumLen - lastPierDist >= 7.5
      ) {
        lastPierDist = accumLen;
        const rotY = Math.atan2(tx, tz);
        coastalPierPositions.push([px, yC, pz, rotY]);
      }

      if (
        isCoastal &&
        !inBucanaSpanZone &&
        coastalAtGrade < 0.35 &&
        i < sampled.length - 1
      ) {
        const [nx, nz] = sampled[i + 1];
        const nBucana = sampleBucanaBridgeProfile(nx, nz, exaggeration);
        const nOverRiver = isInsideAnyRiverWater(nx, nz, 0.35);
        const nRiverMin = nOverRiver
          ? sampleRiverWaterSurfaceWorldY(nx, nz, exaggeration) + 0.56
          : 0.12;
        let nyC: number;
        if (nBucana.bridgeBlend > 0.001) {
          nyC = Math.max(nRiverMin, nBucana.deckY);
        } else {
          const nAtGrade = sampleCoastalAtGradeFactor(nx, nz);
          const nElevatedY = Math.max(
            nRiverMin,
            1.12,
            sampleRenderedTerrainWorldY(nx, nz, exaggeration) + 0.34
          );
          const nAtGradeY = Math.max(
            nRiverMin,
            sampleRotundaRoadwayWorldY(nx, nz, exaggeration)
          );
          nyC = nElevatedY * (1 - nAtGrade) + nAtGradeY * nAtGrade;
        }

        for (const side of [-1, 1]) {
          const sx1 = px + rx * side * (halfW * 0.92);
          const sz1 = pz + rz * side * (halfW * 0.92);
          const sx2 = nx + rx * side * (halfW * 0.92);
          const sz2 = nz + rz * side * (halfW * 0.92);
          const pBase = coastalParapet.pos.length / 3;
          coastalParapet.pos.push(
            sx1, yC - 0.56, sz1,
            sx2, nyC - 0.56, sz2,
            sx2, nyC - 0.05, sz2,
            sx1, yC - 0.05, sz1
          );
          coastalParapet.uv.push(0, 0, 1, 0, 1, 1, 0, 1);
          coastalParapet.idx.push(pBase, pBase + 1, pBase + 2, pBase, pBase + 2, pBase + 3);
        }
      }

      // Grounded physical streetlamps along Coastal Road, Davao avenues, Samal, Panabo & Tagum
      const lampInterval = isCoastal ? 9.5 : 13.5;
      if ((isCoastal || width >= 1.05) && accumLen - lastLampDist >= lampInterval) {
        lastLampDist = accumLen;
        const angle = Math.atan2(rx, rz);
        if (isCoastal && !isTimesBeachTreeClearZone(px, pz) && !inBucanaSpanZone) {
          streetLampPositions.push({
            x: px,
            y: yC,
            z: pz,
            rotY: angle,
            isCoastal: coastalAtGrade < 0.5,
          });
        } else if (!isCoastal && elevM > 1.2 && streetLampPositions.length < 4200) {
          const side = streetLampPositions.length % 2 === 0 ? 1 : -1;
          streetLampPositions.push({
            x: px + rx * side * (halfW + swWidth + 0.06),
            y: yC + curbH * 0.5,
            z: pz + rz * side * (halfW + swWidth + 0.06),
            rotY: side > 0 ? angle + Math.PI : angle,
            isCoastal: false,
          });
        }
      }

      // Tropical roadside flowering shrubs / bougainvillea clusters outside curbed sidewalks
      const shrubInterval = roadType === 'local' ? 3.8 : 2.1;
      if (
        sampleAllowSidewalk[i] &&
        isUrbanOrResortTownZone(px, pz) &&
        accumLen - lastShrubDist >= shrubInterval &&
        roadsideShrubSeeds.length < 48000
      ) {
        lastShrubDist = accumLen;
        for (const side of [-1, 1]) {
          if (roadType === 'local' && side < 0 && nextShrubRand() < 0.38) continue;
          const off = halfW + swWidth + 0.11 + nextShrubRand() * 0.1;
          const sx = px + rx * side * off;
          const sz = pz + rz * side * off;
          if (hitsOtherRoadAsphalt(sx, sz, roadIdx) || isInsideJunctionClearZone(sx, sz)) {
            continue;
          }
          const sy = sampleRenderedTerrainWorldY(sx, sz, exaggeration);
          if (sy < 0.15) continue;
          const rPick = nextShrubRand();
          const tint =
            rPick < 0.54
              ? shrubPalette[Math.floor(nextShrubRand() * 3)]
              : shrubPalette[3 + Math.floor(nextShrubRand() * 3)];
          roadsideShrubSeeds.push({
            x: sx,
            y: sy,
            z: sz,
            scale: 0.96 + nextShrubRand() * 0.56,
            rotY: nextShrubRand() * Math.PI * 2,
            tint,
          });
        }
      }
    }

    // -------------------------------------------------------------------------
    // Emit Grounded 3D Raised Curbed Sidewalks along valid street spans!
    // -------------------------------------------------------------------------
    if (wantCurbedSidewalk) {
      const swAcc = sidewalkBuckets[getRegionalSectorIndex(pts[0][0], pts[0][1])];
      for (let i = 0; i < sampled.length - 1; i++) {
        if (!sampleAllowSidewalk[i] || !sampleAllowSidewalk[i + 1]) continue;
        const [p0x, p0z] = sampled[i];
        const [p1x, p1z] = sampled[i + 1];
        const rx0 = sampleRx[i];
        const rz0 = sampleRz[i];
        const rx1 = sampleRx[i + 1];
        const rz1 = sampleRz[i + 1];
        const y0 = sampleY[i];
        const y1 = sampleY[i + 1];
        const v0 = sampleDist[i] * 0.42;
        const v1 = sampleDist[i + 1] * 0.42;

        for (const side of [-1, 1]) {
          const in0x = p0x + rx0 * side * (halfW - 0.015);
          const in0z = p0z + rz0 * side * (halfW - 0.015);
          const in1x = p1x + rx1 * side * (halfW - 0.015);
          const in1z = p1z + rz1 * side * (halfW - 0.015);

          const out0x = p0x + rx0 * side * (halfW + swWidth);
          const out0z = p0z + rz0 * side * (halfW + swWidth);
          const out1x = p1x + rx1 * side * (halfW + swWidth);
          const out1z = p1z + rz1 * side * (halfW + swWidth);

          // Suppress sidewalk segment if its outer curb intrudes into any intersecting side street!
          if (
            hitsOtherRoadAsphalt(out0x, out0z, roadIdx) ||
            hitsOtherRoadAsphalt(out1x, out1z, roadIdx) ||
            hitsOtherRoadAsphalt((out0x + out1x) * 0.5, (out0z + out1z) * 0.5, roadIdx)
          ) {
            continue;
          }

          const top0 = y0 + curbH;
          const top1 = y1 + curbH;
          const g0 = Math.min(
            y0 - 0.16,
            sampleRenderedTerrainWorldY(out0x, out0z, exaggeration) - 0.16
          );
          const g1 = Math.min(
            y1 - 0.16,
            sampleRenderedTerrainWorldY(out1x, out1z, exaggeration) - 0.16
          );

          const bIdx = swAcc.pos.length / 3;
          // 12 vertices per segment (3 crisp hard-edged quads: curb riser, flat concrete top, grounded outer skirt)
          // Quad A: Curb riser facing road centerline
          swAcc.pos.push(
            in0x, y0 - 0.02, in0z,
            in1x, y1 - 0.02, in1z,
            in1x, top1, in1z,
            in0x, top0, in0z
          );
          swAcc.uv.push(0.02, v0, 0.02, v1, 0.22, v1, 0.22, v0);
          if (side < 0) {
            swAcc.idx.push(bIdx, bIdx + 1, bIdx + 2, bIdx, bIdx + 2, bIdx + 3);
          } else {
            swAcc.idx.push(bIdx, bIdx + 2, bIdx + 1, bIdx, bIdx + 3, bIdx + 2);
          }

          // Quad B: Horizontal concrete sidewalk top (+Y normal!)
          const tIdx = bIdx + 4;
          swAcc.pos.push(
            in0x, top0, in0z,
            in1x, top1, in1z,
            out1x, top1, out1z,
            out0x, top0, out0z
          );
          swAcc.uv.push(0.22, v0, 0.22, v1, 0.96, v1, 0.96, v0);
          if (side < 0) {
            swAcc.idx.push(tIdx, tIdx + 1, tIdx + 2, tIdx, tIdx + 2, tIdx + 3);
          } else {
            swAcc.idx.push(tIdx, tIdx + 2, tIdx + 1, tIdx, tIdx + 3, tIdx + 2);
          }

          // Quad C: Grounded outer retaining skirt so hillside sidewalks never float!
          const sIdx = bIdx + 8;
          swAcc.pos.push(
            out0x, top0, out0z,
            out1x, top1, out1z,
            out1x, g1, out1z,
            out0x, g0, out0z
          );
          swAcc.uv.push(0.92, v0, 0.92, v1, 0.99, v1, 0.99, v0);
          if (side < 0) {
            swAcc.idx.push(sIdx, sIdx + 1, sIdx + 2, sIdx, sIdx + 2, sIdx + 3);
          } else {
            swAcc.idx.push(sIdx, sIdx + 2, sIdx + 1, sIdx, sIdx + 3, sIdx + 2);
          }
        }
      }
    }
  };

  for (let i = 0; i < roads.length; i++) {
    const r = roads[i];
    if (r.p.length < 2) continue;
    // Skip unnamed OSM temporary construction trestles under the completed SIDC Extradosed Bridge
    if (
      r.t === 'local' &&
      r.b === 1 &&
      !r.n &&
      r.p[0][0] > 405 &&
      r.p[0][0] < 575 &&
      r.p[0][1] > -340 &&
      r.p[0][1] < -288
    ) {
      continue;
    }
    const w = widths[r.t];
    if (r.t === 'coastal') {
      addRibbon(coastalDeck, i, r.t, r.p, w, true, r.b === 1, 0.34 + (i % 4) * 0.008);
    } else if (r.t === 'trunk' || r.t === 'primary' || r.t === 'secondary') {
      const lift = r.t === 'trunk' ? 0.16 : r.t === 'primary' ? 0.14 : 0.12;
      addRibbon(arterial, i, r.t, r.p, w, false, r.b === 1, lift);
    } else {
      const [x0, z0] = r.p[0];
      const sec = getRegionalSectorIndex(x0, z0);
      addRibbon(localBuckets[sec], i, r.t, r.p, w, false, r.b === 1, 0.09);
    }
  }

  const buildGeo = (acc: RAccum) => {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(acc.pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(acc.uv, 2));
    setSmartIndex(geo, acc.idx);
    geo.computeVertexNormals();
    geo.computeBoundingSphere();
    return geo;
  };

  const localGeos = localBuckets
    .filter((b) => b.pos.length > 0)
    .map((b) => buildGeo(b));

  const sidewalkGeos = sidewalkBuckets
    .filter((b) => b.pos.length > 0)
    .map((b) => buildGeo(b));

  const intersectionPadGeos = intersectionPadBuckets
    .filter((b) => b.pos.length > 0)
    .map((b) => buildGeo(b));

  const crosswalkGeos = crosswalkBuckets
    .filter((b) => b.pos.length > 0)
    .map((b) => buildGeo(b));

  return {
    coastalDeckGeo: buildGeo(coastalDeck),
    coastalParapetGeo: buildGeo(coastalParapet),
    coastalPierPositions,
    arterialGeo: buildGeo(arterial),
    localGeos,
    sidewalkGeos,
    intersectionPadGeos,
    crosswalkGeos,
    roadsideShrubSeeds,
    streetLampPositions,
  };
}

/**
 * Builds triangulated real-world park, forest, cacao/durian orchard, and coral-sand beach polygons
 * draped cleanly over terrain across Davao City, Samal Island, and Calinan–Malagos,
 * plus interior multi-species flora seeds!
 */
export function buildRealParksGeometry(
  parks: RealParkPolygon[],
  treeRows: Array<Array<[number, number]>>,
  exaggeration: number
): {
  parksGeo: THREE.BufferGeometry;
  parkTrees: RealParkTreeSeed[];
} {
  const pos: number[] = [];
  const norm: number[] = [];
  const uv: number[] = [];
  const col: number[] = [];
  const idx: number[] = [];
  const parkTrees: RealParkTreeSeed[] = [];

  const tmpColor = new THREE.Color();
  let seed = 42191;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 0xffffffff;
  };

  const rainTreeTints = [0x458b3d, 0x529b45, 0x3b7d35, 0x5da54c, 0x4a9140];
  const palmTints = [0x4e993f, 0x5ba646, 0x438a37, 0x67b04e];
  const orchardTints = [0x438738, 0x509641, 0x3a7931, 0x5ba048];
  const emergentTints = [0x367733, 0x41863c, 0x2e6a2c, 0x4c9344];

  for (let pi = 0; pi < parks.length; pi++) {
    const pk = parks[pi];
    if (!pk.p || pk.p.length < 3) continue;

    const ring = signedPolygonArea(pk.p) > 0 ? [...pk.p].reverse() : pk.p;
    const contour = ring.map(([x, z]) => new THREE.Vector2(x, z));
    const tris = THREE.ShapeUtils.triangulateShape(contour, []);
    if (tris.length === 0) continue;

    let minX = Infinity,
      maxX = -Infinity,
      minZ = Infinity,
      maxZ = -Infinity;
    let maxShoreSigned = -Infinity;
    for (let i = 0; i < ring.length; i++) {
      const [x, z] = ring[i];
      minX = Math.min(minX, x);
      maxX = Math.max(maxX, x);
      minZ = Math.min(minZ, z);
      maxZ = Math.max(maxZ, z);
      const sd = sampleCoastalSignedDistance(x, z);
      if (sd > maxShoreSigned) maxShoreSigned = sd;
    }

    // Never render oversized inland OSM 'beach' polygons as giant beige sand deserts;
    // the terrain shader renders crisp 11.5m per-pixel beaches right along the true shoreline.
    if (pk.k !== 'beach') {
      const hex =
        pk.k === 'park'
          ? 0x35612f
          : pk.k === 'pitch'
          ? 0x4b743c
          : pk.k === 'orchard'
          ? 0x2b5426
          : pk.k === 'wood'
          ? 0x1d4520
          : pk.k === 'cemetery'
          ? 0x4f6844
          : 0x305a2b;
      tmpColor.setHex(hex);

      const baseV = pos.length / 3;
      for (let i = 0; i < ring.length; i++) {
        const [x, z] = ring[i];
        const inRiver = isInsideAnyRiverWater(x, z, 0.35);
        const terrY = sampleRenderedTerrainWorldY(x, z, exaggeration);
        const y = inRiver ? terrY - 0.16 : Math.max(0.08, terrY + 0.055);
        pos.push(x, y, z);
        norm.push(0, 1, 0);
        uv.push(x * 0.14, z * 0.14);
        col.push(tmpColor.r, tmpColor.g, tmpColor.b);
      }

      for (let t = 0; t < tris.length; t++) {
        const [a, bIdx, cIdx] = tris[t];
        const [ax, az] = ring[a];
        const [bx, bz] = ring[bIdx];
        const [cx, cz] = ring[cIdx];
        const mx = (ax + bx + cx) / 3;
        const mz = (az + bz + cz) / 3;
        if (
          isInsideAnyRiverWater(mx, mz, -0.05) ||
          isInsideAnyRiverWater((ax + bx) * 0.5, (az + bz) * 0.5, -0.08) ||
          isInsideAnyRiverWater((bx + cx) * 0.5, (bz + cz) * 0.5, -0.08) ||
          isInsideAnyRiverWater((cx + ax) * 0.5, (cz + az) * 0.5, -0.08)
        ) {
          continue;
        }
        idx.push(baseV + a, baseV + cIdx, baseV + bIdx);
      }
    }

    if (pk.k === 'pitch' || parkTrees.length >= 9200) continue;

    if (pk.k === 'orchard') {
      // Structured row-aligned cacao / durian / fruit orchard trees matching aerial satellite rows
      const step = Math.max(2.4, Math.min(4.8, Math.sqrt(pk.a / 45)));
      let rowCount = 0;
      for (let gx = minX + 1.0; gx <= maxX - 1.0 && rowCount < 80; gx += step) {
        for (let gz = minZ + 1.0; gz <= maxZ - 1.0 && rowCount < 80; gz += step) {
          const jx = gx + (rand() - 0.5) * 0.45;
          const jz = gz + (rand() - 0.5) * 0.45;
          if (!pointInPolygon(jx, jz, ring)) continue;
          if (isInsideAnyRiverWater(jx, jz, 0.75) || isInsideDvoAerodrome(jx, jz, 2.5)) continue;
          if (sampleCoastalSignedDistance(jx, jz) < 0.8) continue;
          const isShadeTree = rand() < 0.18;
          parkTrees.push({
            x: jx,
            z: jz,
            scale: isShadeTree ? 0.78 + rand() * 0.26 : 0.74 + rand() * 0.26,
            species: isShadeTree ? 'rain' : 'orchard',
            tint: isShadeTree
              ? rainTreeTints[Math.floor(rand() * rainTreeTints.length)]
              : orchardTints[Math.floor(rand() * orchardTints.length)],
          });
          rowCount++;
        }
      }
    } else {
      const density =
        pk.k === 'park'
          ? 0.72
          : pk.k === 'wood'
          ? 0.6
          : pk.k === 'beach'
          ? 0.72
          : 0.36;
      const maxPerPoly = pk.k === 'wood' ? 85 : pk.k === 'beach' ? 75 : 65;
      const targetTrees = Math.min(maxPerPoly, Math.max(3, Math.floor(pk.a * density)));
      let placed = 0;
      for (let attempt = 0; attempt < targetTrees * 3 && placed < targetTrees; attempt++) {
        const tx = minX + rand() * (maxX - minX);
        const tz = minZ + rand() * (maxZ - minZ);
        if (!pointInPolygon(tx, tz, ring)) continue;
        if (isMagsaysayTreeClearZone(tx, tz) || isTimesBeachTreeClearZone(tx, tz)) continue;
        if (isInsideAnyRiverWater(tx, tz, 0.75) || isInsideDvoAerodrome(tx, tz, 2.5)) continue;
        const shore = sampleCoastalSignedDistance(tx, tz);
        if (shore < (pk.k === 'beach' ? 0.5 : 0.95)) continue;
        const elev = sampleTerrainHeightMeters(tx, tz, 1.0);

        let species: FloraSpecies = 'rain';
        let tint = rainTreeTints[Math.floor(rand() * rainTreeTints.length)];
        let scale = 0.76 + rand() * 0.28;

        if (pk.k === 'beach') {
          const usePalm = rand() < 0.88;
          species = usePalm ? 'palm' : 'rain';
          tint = usePalm
            ? palmTints[Math.floor(rand() * palmTints.length)]
            : rainTreeTints[Math.floor(rand() * rainTreeTints.length)];
          scale = usePalm ? 0.82 + rand() * 0.34 : 0.76 + rand() * 0.26;
        } else if (pk.k === 'wood') {
          if (elev > 90 || rand() < 0.45) {
            species = 'emergent';
            tint = emergentTints[Math.floor(rand() * emergentTints.length)];
            scale = 0.8 + rand() * 0.32;
          } else if (elev < 45 && shore < 30 && rand() < 0.38) {
            species = 'palm';
            tint = palmTints[Math.floor(rand() * palmTints.length)];
            scale = 0.8 + rand() * 0.3;
          } else if (rand() < 0.35) {
            species = 'orchard';
            tint = orchardTints[Math.floor(rand() * orchardTints.length)];
            scale = 0.78 + rand() * 0.28;
          }
        } else if (pk.k === 'park') {
          const r = rand();
          if (r < 0.52) {
            species = 'palm';
            tint = palmTints[Math.floor(rand() * palmTints.length)];
            scale = 0.8 + rand() * 0.32;
          } else if (r < 0.76) {
            species = 'orchard';
            tint = orchardTints[Math.floor(rand() * orchardTints.length)];
            scale = 0.78 + rand() * 0.26;
          }
        } else if (shore < 35 && rand() < 0.52) {
          species = 'palm';
          tint = palmTints[Math.floor(rand() * palmTints.length)];
          scale = 0.78 + rand() * 0.3;
        }

        parkTrees.push({ x: tx, z: tz, scale, species, tint });
        placed++;
      }
    }
  }

  // Real OSM & Overture avenue / property tree_row lines
  for (let r = 0; r < treeRows.length && parkTrees.length < 10800; r++) {
    const row = treeRows[r];
    for (let i = 0; i < row.length - 1; i++) {
      const [x1, z1] = row[i];
      const [x2, z2] = row[i + 1];
      const len = Math.hypot(x2 - x1, z2 - z1);
      const steps = Math.max(1, Math.floor(len / 1.9));
      for (let s = 0; s <= steps; s++) {
        const f = s / steps;
        const tx = x1 + (x2 - x1) * f;
        const tz = z1 + (z2 - z1) * f;
        if (isInsideAnyRiverWater(tx, tz, 0.75) || isInsideDvoAerodrome(tx, tz, 2.5)) continue;
        const shore = sampleCoastalSignedDistance(tx, tz);
        if (shore < 0.6) continue;
        const isPalm = samalIslandMask(tx, tz) > -10 || shore < 32 || rand() < 0.58;
        parkTrees.push({
          x: tx,
          z: tz,
          scale: isPalm ? 0.8 + rand() * 0.3 : 0.76 + rand() * 0.24,
          species: isPalm ? 'palm' : 'rain',
          tint: isPalm
            ? palmTints[Math.floor(rand() * palmTints.length)]
            : rainTreeTints[Math.floor(rand() * rainTreeTints.length)],
        });
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  setSmartIndex(geo, idx);
  geo.computeBoundingSphere();

  return { parksGeo: geo, parkTrees };
}

function scaleCylinderBarkUV(geo: THREE.BufferGeometry, uScale: number, vScale: number): THREE.BufferGeometry {
  const u = geo.attributes.uv as THREE.BufferAttribute | undefined;
  if (u) {
    for (let i = 0; i < u.count; i++) {
      u.setXY(i, u.getX(i) * uScale, u.getY(i) * vScale);
    }
  }
  return geo;
}

function pinGeoUV(geo: THREE.BufferGeometry, uVal: number, vVal: number): THREE.BufferGeometry {
  const p = geo.attributes.position as THREE.BufferAttribute;
  const uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    uv[i * 2] = uVal;
    uv[i * 2 + 1] = vVal;
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return geo;
}

function makeBoughTransform(
  x: number,
  y: number,
  z: number,
  yaw: number,
  pitch: number,
  roll = 0
): THREE.Matrix4 {
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch, yaw, roll, 'YXZ'));
  m.compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(1, 1, 1));
  return m;
}

/**
 * 1. Native Philippine Narra (*Pterocarpus indicus*) & Rain Tree / Acacia (*Samanea saman*):
 *    Realistic ~12.8m height (1.28u) and ~10.4m spreading umbrella crown (1.04u),
 *    slender buttressed fissured trunk + 5 forked structural limbs + 20 curved 3D compound-leaf boughs!
 */
export function createRealisticRainTreeGeometries(): {
  trunkGeo: THREE.BufferGeometry;
  canopyGeo: THREE.BufferGeometry;
} {
  const trunkParts: THREE.BufferGeometry[] = [];

  // Slender buttressed main bole (-0.36u buried root anchor up to +0.48u fork)
  const rootFlare = scaleCylinderBarkUV(new THREE.CylinderGeometry(0.048, 0.082, 0.48, 6), 1.5, 1.2);
  rootFlare.translate(0, -0.12, 0); // -0.36 .. +0.12
  const mainTrunk = scaleCylinderBarkUV(new THREE.CylinderGeometry(0.032, 0.052, 0.46, 6), 1.4, 1.6);
  mainTrunk.translate(0, 0.28, 0); // +0.05 .. +0.51
  trunkParts.push(rootFlare, mainTrunk);

  // 5 spreading primary forked limbs supporting the umbrella sub-crowns
  const limbCount = 5;
  for (let i = 0; i < limbCount; i++) {
    const ang = (i / limbCount) * Math.PI * 2 + 0.24;
    const tilt = 0.62 + (i % 2) * 0.1;
    const len = 0.42 + (i % 2) * 0.06;
    const limb = scaleCylinderBarkUV(new THREE.CylinderGeometry(0.013, 0.026, len, 5), 1.0, 1.4);
    limb.rotateX(tilt);
    limb.translate(0, 0.45 + Math.cos(tilt) * len * 0.46, Math.sin(tilt) * len * 0.46);
    limb.rotateY(ang);
    trunkParts.push(limb);
  }

  const crownCenter = new THREE.Vector3(0, 0.74, 0);
  const boughs: THREE.BufferGeometry[] = [];

  // Tier A: 7 outward-arching lower umbrella skirt boughs
  for (let i = 0; i < 7; i++) {
    const yaw = (i / 7) * Math.PI * 2 + 0.12;
    const r = 0.14;
    boughs.push(
      createCurvedLeafBoughGeometry({
        width: 0.54,
        length: 0.44,
        archHeight: 0.11,
        vFold: 0.045,
        quadrant: 'compound',
        localMatrix: makeBoughTransform(
          Math.sin(yaw) * r,
          0.66 + (i % 2) * 0.04,
          Math.cos(yaw) * r,
          yaw,
          0.16,
          (i % 2 === 0 ? 1 : -1) * 0.14
        ),
        crownCenter,
        upBias: 0.34,
      })
    );
  }

  // Tier B: 8 mid-crown billowing cross-boughs creating rich interior volume
  for (let i = 0; i < 8; i++) {
    const yaw = (i / 8) * Math.PI * 2 + 0.42;
    const r = 0.08 + (i % 2) * 0.08;
    boughs.push(
      createCurvedLeafBoughGeometry({
        width: 0.5,
        length: 0.42,
        archHeight: 0.12,
        vFold: 0.04,
        quadrant: 'compound',
        localMatrix: makeBoughTransform(
          Math.sin(yaw) * r,
          0.84 + (i % 3) * 0.045,
          Math.cos(yaw) * r,
          yaw,
          -0.18 - (i % 2) * 0.12,
          (i % 2 === 0 ? -1 : 1) * 0.22
        ),
        crownCenter,
        upBias: 0.4,
      })
    );
  }

  // Tier C: 5 sunlit upper dome boughs capping the Narra / Rain Tree umbrella (~1.26u = 12.6m)
  for (let i = 0; i < 5; i++) {
    const yaw = (i / 5) * Math.PI * 2 + 0.28;
    boughs.push(
      createCurvedLeafBoughGeometry({
        width: 0.46,
        length: 0.38,
        archHeight: 0.1,
        vFold: 0.035,
        quadrant: 'compound',
        localMatrix: makeBoughTransform(
          Math.sin(yaw) * 0.04,
          1.06 + (i % 2) * 0.04,
          Math.cos(yaw) * 0.04,
          yaw,
          -0.34,
          (i % 2 === 0 ? 1 : -1) * 0.12
        ),
        crownCenter,
        upBias: 0.52,
      })
    );
  }

  return {
    trunkGeo: mergeBotanicalGeos(trunkParts),
    canopyGeo: mergeBotanicalGeos(boughs),
  };
}

/**
 * 2. Authentic Philippine Coconut Palm (*Cocos nucifera*) & Royal Palm (*Roystonea regia*):
 *    Realistic ~15.6m height (1.56u) and ~8.2m crown spread (0.82u),
 *    slender S-curved ringed trunk (~42cm bole diameter, buried -3.6m root base),
 *    smooth crownshaft, cluster of 4 coconuts, and 14 V-folded pinnate fronds with individual leaflets!
 */
export function createRealisticPalmTreeGeometries(): {
  trunkGeo: THREE.BufferGeometry;
  frondsGeo: THREE.BufferGeometry;
} {
  const trunkParts: THREE.BufferGeometry[] = [];

  // 4-segment slender curved ringed palm trunk (base flare 0.038u -> top 0.015u)
  const seg0 = scaleCylinderBarkUV(new THREE.CylinderGeometry(0.026, 0.04, 0.52, 6), 1.0, 1.4);
  seg0.rotateZ(-0.04);
  seg0.translate(0.01, -0.1, 0); // -0.36 .. +0.16

  const seg1 = scaleCylinderBarkUV(new THREE.CylinderGeometry(0.021, 0.026, 0.46, 6), 1.0, 1.4);
  seg1.rotateZ(-0.085);
  seg1.translate(0.036, 0.37, 0); // +0.14 .. +0.60

  const seg2 = scaleCylinderBarkUV(new THREE.CylinderGeometry(0.018, 0.021, 0.44, 6), 1.0, 1.4);
  seg2.rotateZ(-0.065);
  seg2.translate(0.07, 0.8, 0); // +0.58 .. +1.02

  const seg3 = scaleCylinderBarkUV(new THREE.CylinderGeometry(0.016, 0.018, 0.4, 6), 1.0, 1.2);
  seg3.rotateZ(-0.03);
  seg3.translate(0.092, 1.2, 0); // +1.00 .. +1.40

  trunkParts.push(seg0, seg1, seg2, seg3);

  const crownX = 0.098;
  const crownY = 1.42;

  // 4 clustered coconuts tucked right beneath the frond bases
  for (let c = 0; c < 4; c++) {
    const ca = (c / 4) * Math.PI * 2 + 0.35;
    const nut = scaleCylinderBarkUV(new THREE.SphereGeometry(0.032, 5, 4), 0.5, 0.5);
    nut.scale(0.92, 1.12, 0.92);
    nut.translate(crownX + Math.cos(ca) * 0.028, crownY - 0.055, Math.sin(ca) * 0.028);
    trunkParts.push(nut);
  }

  // 16 curved 3D V-folded pinnate fronds across 3 natural phyllotaxis whorls (~9.6m span)
  const frondGeos: THREE.BufferGeometry[] = [];

  // Whorl 1: 5 young upright central fronds
  for (let i = 0; i < 5; i++) {
    const az = (i / 5) * Math.PI * 2 + 0.18;
    frondGeos.push(
      createPinnatePalmFrondGeometry({
        length: 0.44,
        width: 0.23,
        riseAngle: 0.78,
        droopAngle: 0.34,
        azimuth: az,
        crownX,
        crownY: crownY + 0.02,
        roll: (i % 2 === 0 ? 1 : -1) * 0.07,
      })
    );
  }

  // Whorl 2: 6 wide arching primary canopy fronds
  for (let i = 0; i < 6; i++) {
    const az = (i / 6) * Math.PI * 2 + 0.52;
    frondGeos.push(
      createPinnatePalmFrondGeometry({
        length: 0.53,
        width: 0.27,
        riseAngle: 0.3,
        droopAngle: 0.72,
        azimuth: az,
        crownX,
        crownY,
        roll: (i % 2 === 0 ? -1 : 1) * 0.09,
      })
    );
  }

  // Whorl 3: 5 mature gracefully drooping lower skirt fronds
  for (let i = 0; i < 5; i++) {
    const az = (i / 5) * Math.PI * 2 + 0.92;
    frondGeos.push(
      createPinnatePalmFrondGeometry({
        length: 0.48,
        width: 0.25,
        riseAngle: -0.04,
        droopAngle: 1.02,
        azimuth: az,
        crownX,
        crownY: crownY - 0.025,
        roll: (i % 2 === 0 ? 1 : -1) * 0.08,
      })
    );
  }

  return {
    trunkGeo: mergeBotanicalGeos(trunkParts),
    frondsGeo: mergeBotanicalGeos(frondGeos),
  };
}

/**
 * 3. Davao Durian (*Durio zibethinus*), Cacao, Mangosteen & Courtyard Mango Tree (~8.4m = 0.84u):
 *    Realistically scaled beside 1–2 story houses & orchard rows, with forked hardwood trunk
 *    and 15 curved 3D glossy broadleaf boughs (showing coppery-gold Durian leaf undersides & sunlit tops).
 */
export function createOrchardUnderstoryGeometries(): {
  trunkGeo: THREE.BufferGeometry;
  canopyGeo: THREE.BufferGeometry;
} {
  const trunkParts: THREE.BufferGeometry[] = [];
  const stem = scaleCylinderBarkUV(new THREE.CylinderGeometry(0.022, 0.038, 0.72, 6), 1.2, 1.8);
  stem.translate(0, 0.02, 0); // -0.34 .. +0.38
  trunkParts.push(stem);

  for (let i = 0; i < 4; i++) {
    const ang = (i / 4) * Math.PI * 2 + 0.4;
    const fork = scaleCylinderBarkUV(new THREE.CylinderGeometry(0.01, 0.019, 0.28, 4), 1.0, 1.0);
    fork.rotateX(0.52);
    fork.translate(0, 0.42, 0.08);
    fork.rotateY(ang);
    trunkParts.push(fork);
  }

  const crownCenter = new THREE.Vector3(0, 0.54, 0);
  const boughs: THREE.BufferGeometry[] = [];

  // Lower skirt of 6 broadleaf boughs
  for (let i = 0; i < 6; i++) {
    const yaw = (i / 6) * Math.PI * 2 + 0.15;
    boughs.push(
      createCurvedLeafBoughGeometry({
        width: 0.34,
        length: 0.29,
        archHeight: 0.075,
        vFold: 0.03,
        quadrant: 'broadleaf',
        localMatrix: makeBoughTransform(
          Math.sin(yaw) * 0.06,
          0.44 + (i % 2) * 0.03,
          Math.cos(yaw) * 0.06,
          yaw,
          0.14,
          (i % 2 === 0 ? 1 : -1) * 0.16
        ),
        crownCenter,
        upBias: 0.32,
      })
    );
  }

  // Mid ovoid crown of 5 boughs
  for (let i = 0; i < 5; i++) {
    const yaw = (i / 5) * Math.PI * 2 + 0.52;
    boughs.push(
      createCurvedLeafBoughGeometry({
        width: 0.32,
        length: 0.27,
        archHeight: 0.08,
        vFold: 0.028,
        quadrant: 'broadleaf',
        localMatrix: makeBoughTransform(
          Math.sin(yaw) * 0.04,
          0.59 + (i % 2) * 0.03,
          Math.cos(yaw) * 0.04,
          yaw,
          -0.22,
          (i % 2 === 0 ? -1 : 1) * 0.2
        ),
        crownCenter,
        upBias: 0.4,
      })
    );
  }

  // Conical Durian apex of 4 ascending boughs (~0.84u = 8.4m top)
  for (let i = 0; i < 4; i++) {
    const yaw = (i / 4) * Math.PI * 2 + 0.3;
    boughs.push(
      createCurvedLeafBoughGeometry({
        width: 0.26,
        length: 0.23,
        archHeight: 0.065,
        vFold: 0.025,
        quadrant: 'broadleaf',
        localMatrix: makeBoughTransform(0, 0.72, 0, yaw, -0.48, 0.12),
        crownCenter,
        upBias: 0.5,
      })
    );
  }

  return {
    trunkGeo: mergeBotanicalGeos(trunkParts),
    canopyGeo: mergeBotanicalGeos(boughs),
  };
}

/**
 * 4. Mindanao Dipterocarp Rainforest Emergent — White Lauan (*Shorea contorta*) & Apitong (~23.2m = 2.32u):
 *    Plank-buttressed base (-4.2m slope anchor), tall straight unbranched clear bole (~14.5m),
 *    4 spreading crown limbs, and 22 stratified broadleaf boughs for Malagos, Eagle Center & Samal ridges.
 */
export function createHighlandEmergentTreeGeometries(): {
  trunkGeo: THREE.BufferGeometry;
  canopyGeo: THREE.BufferGeometry;
} {
  const trunkParts: THREE.BufferGeometry[] = [];

  // 3 characteristic tropical dipterocarp plank buttress fins at trunk base
  for (let b = 0; b < 3; b++) {
    const fin = scaleCylinderBarkUV(new THREE.BoxGeometry(0.032, 0.76, 0.26), 0.6, 1.4);
    fin.rotateX(0.18);
    fin.translate(0, -0.04, 0.09);
    fin.rotateY((b / 3) * Math.PI * 2 + 0.2);
    trunkParts.push(fin);
  }

  // Straight cylindrical clear bole (-0.42u .. +1.48u)
  const tallShaft = scaleCylinderBarkUV(new THREE.CylinderGeometry(0.034, 0.064, 1.9, 6), 1.4, 3.2);
  tallShaft.translate(0, 0.53, 0);
  trunkParts.push(tallShaft);

  // 4 spreading emergent limbs at the top of the clear bole
  for (let i = 0; i < 4; i++) {
    const ang = (i / 4) * Math.PI * 2 + 0.35;
    const limb = scaleCylinderBarkUV(new THREE.CylinderGeometry(0.016, 0.032, 0.56, 5), 1.0, 1.5);
    limb.rotateX(0.66);
    limb.translate(0, 1.54, 0.17);
    limb.rotateY(ang);
    trunkParts.push(limb);
  }

  const crownCenter = new THREE.Vector3(0, 1.82, 0);
  const boughs: THREE.BufferGeometry[] = [];

  // Lower sub-crowns (8 boughs around y = 1.52..1.66u)
  for (let i = 0; i < 8; i++) {
    const yaw = (i / 8) * Math.PI * 2 + 0.1;
    const r = 0.2;
    boughs.push(
      createCurvedLeafBoughGeometry({
        width: 0.58,
        length: 0.5,
        archHeight: 0.13,
        vFold: 0.045,
        quadrant: 'broadleaf',
        localMatrix: makeBoughTransform(
          Math.sin(yaw) * r,
          1.54 + (i % 2) * 0.08,
          Math.cos(yaw) * r,
          yaw,
          0.12,
          (i % 2 === 0 ? 1 : -1) * 0.15
        ),
        crownCenter,
        upBias: 0.34,
      })
    );
  }

  // Main emergent cauliflower dome (8 boughs around y = 1.82..1.98u)
  for (let i = 0; i < 8; i++) {
    const yaw = (i / 8) * Math.PI * 2 + 0.48;
    const r = 0.12;
    boughs.push(
      createCurvedLeafBoughGeometry({
        width: 0.56,
        length: 0.48,
        archHeight: 0.14,
        vFold: 0.04,
        quadrant: 'broadleaf',
        localMatrix: makeBoughTransform(
          Math.sin(yaw) * r,
          1.84 + (i % 2) * 0.08,
          Math.cos(yaw) * r,
          yaw,
          -0.22,
          (i % 2 === 0 ? -1 : 1) * 0.2
        ),
        crownCenter,
        upBias: 0.42,
      })
    );
  }

  // Sunlit emergent crown crest (6 boughs reaching ~2.32u = 23.2m)
  for (let i = 0; i < 6; i++) {
    const yaw = (i / 6) * Math.PI * 2 + 0.25;
    boughs.push(
      createCurvedLeafBoughGeometry({
        width: 0.48,
        length: 0.4,
        archHeight: 0.11,
        vFold: 0.035,
        quadrant: 'broadleaf',
        localMatrix: makeBoughTransform(
          Math.sin(yaw) * 0.05,
          2.1 + (i % 2) * 0.05,
          Math.cos(yaw) * 0.05,
          yaw,
          -0.38,
          (i % 2 === 0 ? 1 : -1) * 0.14
        ),
        crownCenter,
        upBias: 0.55,
      })
    );
  }

  return {
    trunkGeo: mergeBotanicalGeos(trunkParts),
    canopyGeo: mergeBotanicalGeos(boughs),
  };
}

/**
 * 5. Lush Tropical Roadside Bougainvillea / Hibiscus Shrub (~2.1m wide x 1.6m tall):
 *    Buried -2.2m woody root anchor + 8 arched intersecting broadleaf foliage sprays.
 */
export function createTropicalRoadsideShrubGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];

  // Woody root anchor pinned to opaque center of broadleaf quadrant so alphaTest never clips it
  const baseSkirt = pinGeoUV(new THREE.CylinderGeometry(0.055, 0.095, 0.27, 5), 0.75, 0.75);
  baseSkirt.translate(0, -0.085, 0); // -0.22 .. +0.05
  parts.push(baseSkirt);

  const crownCenter = new THREE.Vector3(0, 0.06, 0);
  for (let i = 0; i < 8; i++) {
    const yaw = (i / 8) * Math.PI * 2 + (i % 2) * 0.2;
    const isUpper = i >= 5;
    parts.push(
      createCurvedLeafBoughGeometry({
        width: isUpper ? 0.16 : 0.18,
        length: isUpper ? 0.14 : 0.16,
        archHeight: 0.045,
        vFold: 0.02,
        quadrant: 'broadleaf',
        localMatrix: makeBoughTransform(
          Math.sin(yaw) * 0.02,
          isUpper ? 0.1 : 0.055,
          Math.cos(yaw) * 0.02,
          yaw,
          isUpper ? -0.32 : 0.12,
          (i % 2 === 0 ? 1 : -1) * 0.18
        ),
        crownCenter,
        upBias: 0.42,
      })
    );
  }

  return mergeBotanicalGeos(parts);
}

