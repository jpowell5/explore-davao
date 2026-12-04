import hydroAirportRaw from './data/davaoHydroAndAirport.json';
import supplementRaw from './data/davaoAndSamalSupplement.json';
import northTagumHydroRaw from './data/northTagumHydro.json';
import type { MapLabelCategory } from '../types/explorer';
import type { RealBuildingFootprint, RealRoadSegment } from './realGeometry';

export interface IslandPolygonRecord {
  id: string;
  pts: Array<[number, number]>;
}

export interface SupplementPoolRecord {
  id: string;
  cx: number;
  cz: number;
  p: Array<[number, number]>;
}

export interface SupplementPoiRecord {
  name: string;
  lat: number;
  lng: number;
  category: MapLabelCategory;
  priority: number;
}

export interface SupplementDataset {
  islands: IslandPolygonRecord[];
  buildings: RealBuildingFootprint[];
  roads: RealRoadSegment[];
  pools: SupplementPoolRecord[];
  samalPois: SupplementPoiRecord[];
}

export const SUPPLEMENT_DATA =
  supplementRaw as unknown as SupplementDataset;

export interface RiverPolygonRecord {
  id: string;
  name: string;
  outer: Array<[number, number]>;
  holes: Array<Array<[number, number]>>;
  mouthXZ: [number, number];
  mouthRadius: number;
}

export interface AirportTaxiwayRecord {
  id: number;
  ref: string;
  surf: string;
  p: Array<[number, number]>;
}

export interface AirportPolyRecord {
  id: number;
  name?: string;
  p: Array<[number, number]>;
}

export interface AirportInternalRoadRecord {
  t: 'service' | 'access';
  b: number;
  p: Array<[number, number]>;
}

export interface HydroAndAirportDataset {
  mainlandCoast: Array<[number, number]>;
  davaoRiverSpine: Array<[number, number]>;
  rivers: RiverPolygonRecord[];
  airport: {
    aerodrome: Array<[number, number]>;
    pafBase: Array<[number, number]>;
    runway: [[number, number], [number, number]];
    runwayPts: Array<[number, number]>;
    mainTerminal: Array<[number, number]>;
    canopyOuter: Array<[number, number]>;
    canopyHoles: Array<Array<[number, number]>>;
    retailWest: Array<[number, number]>;
    retailEast: Array<[number, number]>;
    cargoTerminal: Array<[number, number]>;
    oldTerminal: Array<[number, number]>;
    atcBase: Array<[number, number]>;
    arffStation: Array<[number, number]>;
    emergencyBldg: Array<[number, number]>;
    adminBldgs: Array<Array<[number, number]>>;
    dutyFreeBldgs: Array<Array<[number, number]>>;
    southOpsBldg: Array<[number, number]>;
    aprons: AirportPolyRecord[];
    taxiways: AirportTaxiwayRecord[];
    hangars: AirportPolyRecord[];
    helipads: AirportPolyRecord[];
    jetBridges: AirportPolyRecord[];
    parkings: AirportPolyRecord[];
    pafBuildings: AirportPolyRecord[];
    internalRoads: AirportInternalRoadRecord[];
  };
}

export const HYDRO_AND_AIRPORT_DATA =
  hydroAirportRaw as unknown as HydroAndAirportDataset;

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

// ============================================================================
// FAST Z-SLAB POLYGON & SEGMENT SPATIAL INDEXING
// ============================================================================

interface Seg2D {
  x1: number;
  z1: number;
  x2: number;
  z2: number;
  dx: number;
  dz: number;
  lenSq: number;
}

interface IndexedRing {
  pts: Array<[number, number]>;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  slabMinZ: number;
  slabInvH: number;
  slabCount: number;
  zSlabs: Seg2D[][];
  segs: Seg2D[];
}

function buildIndexedRing(pts: Array<[number, number]>, slabHeight = 14): IndexedRing {
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  const n = pts.length;
  const segs: Seg2D[] = [];

  for (let i = 0; i < n; i++) {
    const [x1, z1] = pts[i];
    const [x2, z2] = pts[(i + 1) % n];
    if (x1 < minX) minX = x1;
    if (x1 > maxX) maxX = x1;
    if (z1 < minZ) minZ = z1;
    if (z1 > maxZ) maxZ = z1;
    const dx = x2 - x1;
    const dz = z2 - z1;
    const lenSq = dx * dx + dz * dz;
    if (lenSq > 1e-8) {
      segs.push({ x1, z1, x2, z2, dx, dz, lenSq });
    }
  }

  const slabCount = Math.max(1, Math.ceil((maxZ - minZ + 0.01) / slabHeight));
  const slabInvH = 1 / slabHeight;
  const zSlabs: Seg2D[][] = Array.from({ length: slabCount }, () => []);

  for (let i = 0; i < segs.length; i++) {
    const s = segs[i];
    const zLo = Math.min(s.z1, s.z2);
    const zHi = Math.max(s.z1, s.z2);
    const b0 = clamp(Math.floor((zLo - minZ) * slabInvH), 0, slabCount - 1);
    const b1 = clamp(Math.floor((zHi - minZ) * slabInvH), 0, slabCount - 1);
    for (let b = b0; b <= b1; b++) {
      zSlabs[b].push(s);
    }
  }

  return {
    pts,
    minX,
    maxX,
    minZ,
    maxZ,
    slabMinZ: minZ,
    slabInvH,
    slabCount,
    zSlabs,
    segs,
  };
}

function pointInIndexedRing(x: number, z: number, ring: IndexedRing): boolean {
  if (x < ring.minX || x > ring.maxX || z < ring.minZ || z > ring.maxZ) {
    return false;
  }
  const b = clamp(Math.floor((z - ring.slabMinZ) * ring.slabInvH), 0, ring.slabCount - 1);
  const bucket = ring.zSlabs[b];
  let inside = false;
  for (let i = 0; i < bucket.length; i++) {
    const s = bucket[i];
    if ((s.z1 > z) !== (s.z2 > z)) {
      const xHit = s.x1 + ((z - s.z1) * s.dx) / s.dz;
      if (x < xHit) inside = !inside;
    }
  }
  return inside;
}

function distSqPointToSeg(px: number, pz: number, s: Seg2D): number {
  const t = clamp(((px - s.x1) * s.dx + (pz - s.z1) * s.dz) / s.lenSq, 0, 1);
  const qx = s.x1 + t * s.dx;
  const qz = s.z1 + t * s.dz;
  const ex = px - qx;
  const ez = pz - qz;
  return ex * ex + ez * ez;
}

interface SpatialSegGrid {
  minX: number;
  minZ: number;
  cellSize: number;
  cols: number;
  rows: number;
  cells: Array<Seg2D[] | undefined>;
}

function buildSpatialSegGrid(
  segs: Seg2D[],
  cellSize: number,
  padUnits: number
): SpatialSegGrid {
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (let i = 0; i < segs.length; i++) {
    const s = segs[i];
    minX = Math.min(minX, s.x1, s.x2);
    maxX = Math.max(maxX, s.x1, s.x2);
    minZ = Math.min(minZ, s.z1, s.z2);
    maxZ = Math.max(maxZ, s.z1, s.z2);
  }
  minX -= padUnits;
  minZ -= padUnits;
  maxX += padUnits;
  maxZ += padUnits;

  const cols = Math.max(1, Math.ceil((maxX - minX) / cellSize));
  const rows = Math.max(1, Math.ceil((maxZ - minZ) / cellSize));
  const cells: Array<Seg2D[] | undefined> = new Array(cols * rows);

  for (let i = 0; i < segs.length; i++) {
    const s = segs[i];
    const x0 = Math.min(s.x1, s.x2) - padUnits;
    const x1 = Math.max(s.x1, s.x2) + padUnits;
    const z0 = Math.min(s.z1, s.z2) - padUnits;
    const z1 = Math.max(s.z1, s.z2) + padUnits;
    const c0 = clamp(Math.floor((x0 - minX) / cellSize), 0, cols - 1);
    const c1 = clamp(Math.floor((x1 - minX) / cellSize), 0, cols - 1);
    const r0 = clamp(Math.floor((z0 - minZ) / cellSize), 0, rows - 1);
    const r1 = clamp(Math.floor((z1 - minZ) / cellSize), 0, rows - 1);
    for (let r = r0; r <= r1; r++) {
      const rOff = r * cols;
      for (let c = c0; c <= c1; c++) {
        let arr = cells[rOff + c];
        if (!arr) {
          arr = [];
          cells[rOff + c] = arr;
        }
        arr.push(s);
      }
    }
  }

  return { minX, minZ, cellSize, cols, rows, cells };
}

function minDistanceInGrid(
  px: number,
  pz: number,
  grid: SpatialSegGrid,
  fallbackMax: number
): number {
  const c = Math.floor((px - grid.minX) / grid.cellSize);
  const r = Math.floor((pz - grid.minZ) / grid.cellSize);
  if (c < 0 || c >= grid.cols || r < 0 || r >= grid.rows) return fallbackMax;
  const arr = grid.cells[r * grid.cols + c];
  if (!arr || arr.length === 0) return fallbackMax;
  let bestSq = fallbackMax * fallbackMax;
  for (let i = 0; i < arr.length; i++) {
    const dSq = distSqPointToSeg(px, pz, arr[i]);
    if (dSq < bestSq) bestSq = dSq;
  }
  return Math.sqrt(bestSq);
}

// ============================================================================
// 1. TRUE 2D OPENSTREETMAP MAINLAND COASTLINE SIGNED DISTANCE
// ============================================================================

export interface NorthTagumEstuaryMouth {
  x: number;
  z: number;
  dirX: number;
  dirZ: number;
  channelHalfW: number;
  plumeLen: number;
  plumeSpread: number;
}

export interface NorthTagumHydroDataset {
  northCoastPts: Array<[number, number]>;
  rivers: RiverPolygonRecord[];
  estuaryMouths: NorthTagumEstuaryMouth[];
  bridges: InlandRiverBridgeSpec[];
}

export const NORTH_TAGUM_HYDRO =
  northTagumHydroRaw as unknown as NorthTagumHydroDataset;

export const ALL_RIVER_POLYGONS: RiverPolygonRecord[] = [
  ...HYDRO_AND_AIRPORT_DATA.rivers,
  ...NORTH_TAGUM_HYDRO.rivers,
];

const MAINLAND_COAST_PTS: Array<[number, number]> = [
  [3400, NORTH_TAGUM_HYDRO.northCoastPts[0][1]],
  ...NORTH_TAGUM_HYDRO.northCoastPts,
  ...HYDRO_AND_AIRPORT_DATA.mainlandCoast.slice(4),
  [-1435, 1490],
  [-1525, 1650],
  [-1630, 1830],
  [-1745, 2040],
  [-1785, 2100],
];

const MAINLAND_CLOSED_RING: IndexedRing = (() => {
  const closed: Array<[number, number]> = [
    ...MAINLAND_COAST_PTS,
    [-4250, 2100],
    [-4250, -5250],
    [3400, -5250],
  ];
  return buildIndexedRing(closed, 16);
})();

const MAINLAND_COAST_SEGS: Seg2D[] = (() => {
  const segs: Seg2D[] = [];
  for (let i = 0; i < MAINLAND_COAST_PTS.length - 1; i++) {
    const [x1, z1] = MAINLAND_COAST_PTS[i];
    const [x2, z2] = MAINLAND_COAST_PTS[i + 1];
    const dx = x2 - x1;
    const dz = z2 - z1;
    const lenSq = dx * dx + dz * dz;
    if (lenSq > 1e-8) segs.push({ x1, z1, x2, z2, dx, dz, lenSq });
  }
  return segs;
})();

const MAINLAND_COAST_GRID = buildSpatialSegGrid(MAINLAND_COAST_SEGS, 24, 58);

// Fast west/east Gulf shoreline X lookup per Z slab for fallback far inland/offshore (> 580m from shore)
const COAST_Z_MIN = -3265;
const COAST_Z_MAX = 2100;
const COAST_Z_BINS = 536;
const { COAST_WEST_X_TABLE, COAST_EAST_X_TABLE } = (() => {
  const westTbl = new Float32Array(COAST_Z_BINS + 1);
  const eastTbl = new Float32Array(COAST_Z_BINS + 1);
  for (let b = 0; b <= COAST_Z_BINS; b++) {
    const z = COAST_Z_MIN + ((COAST_Z_MAX - COAST_Z_MIN) * b) / COAST_Z_BINS;
    let minX = 2315;
    let maxX = -1785;
    let found = false;
    for (let i = 0; i < MAINLAND_COAST_SEGS.length; i++) {
      const s = MAINLAND_COAST_SEGS[i];
      if ((s.z1 <= z && s.z2 >= z) || (s.z2 <= z && s.z1 >= z)) {
        const t = Math.abs(s.dz) < 1e-6 ? 0.5 : (z - s.z1) / s.dz;
        const xAt = s.x1 + t * s.dx;
        if (!found) {
          minX = xAt;
          maxX = xAt;
          found = true;
        } else {
          if (xAt < minX) minX = xAt;
          if (xAt > maxX) maxX = xAt;
        }
      }
    }
    if (!found) {
      const fallback = z < 0 ? 2315 : -1785;
      minX = fallback;
      maxX = fallback;
    }
    westTbl[b] = minX;
    eastTbl[b] = maxX;
  }
  return { COAST_WEST_X_TABLE: westTbl, COAST_EAST_X_TABLE: eastTbl };
})();

export function sampleMainlandCoastApproxX(z: number): number {
  const f =
    clamp((z - COAST_Z_MIN) / (COAST_Z_MAX - COAST_Z_MIN), 0, 1) * COAST_Z_BINS;
  const i0 = Math.min(COAST_Z_BINS - 1, Math.floor(f));
  const t = f - i0;
  return COAST_WEST_X_TABLE[i0] * (1 - t) + COAST_WEST_X_TABLE[i0 + 1] * t;
}

function sampleNearestCoastApproxDist(x: number, z: number): number {
  const f =
    clamp((z - COAST_Z_MIN) / (COAST_Z_MAX - COAST_Z_MIN), 0, 1) * COAST_Z_BINS;
  const i0 = Math.min(COAST_Z_BINS - 1, Math.floor(f));
  const t = f - i0;
  const wx = COAST_WEST_X_TABLE[i0] * (1 - t) + COAST_WEST_X_TABLE[i0 + 1] * t;
  const ex = COAST_EAST_X_TABLE[i0] * (1 - t) + COAST_EAST_X_TABLE[i0 + 1] * t;
  return Math.min(Math.abs(wx - x), Math.abs(ex - x));
}

/**
 * Exact 2D Euclidean signed distance (in world units, 1u = 10m) to the real
 * OpenStreetMap & Overture Davao–Panabo–Carmen–Tagum–Hijo Bay mainland coastline:
 *   > 0 : onshore mainland (distance inland from nearest shoreline)
 *   = 0 : exact shoreline
 *   < 0 : offshore in Davao Gulf / Pakiputan Strait / Hijo Bay
 */
export function sampleTrueMainlandCoastSigned(x: number, z: number): number {
  const cz = clamp(z, COAST_Z_MIN + 0.5, COAST_Z_MAX - 0.5);
  const onLand =
    z <= -3260
      ? true
      : x <= -1820
      ? true
      : x >= 3400
      ? false
      : pointInIndexedRing(x, cz, MAINLAND_CLOSED_RING);

  const qz = clamp(z, -5200, 2099.5);
  const approxDist =
    z < -3255
      ? Math.max(58, -3254 - z)
      : sampleNearestCoastApproxDist(x, cz);
  const nearDist = minDistanceInGrid(
    x,
    qz,
    MAINLAND_COAST_GRID,
    Math.max(58, approxDist)
  );
  return onLand ? nearDist : -nearDist;
}

// ============================================================================
// 1B. TRUE 2D OPENSTREETMAP SAMAL ARCHIPELAGO ISLAND RINGS
//     (Samal, Talikud, Malipano, Big Ligid, Little Ligid & Arboles Islets)
// ============================================================================

const INDEXED_SAMAL_ISLANDS: IndexedRing[] = SUPPLEMENT_DATA.islands.map((isl) =>
  buildIndexedRing(isl.pts, 14)
);

const ALL_SAMAL_ISLAND_SEGS: Seg2D[] = (() => {
  const segs: Seg2D[] = [];
  for (let i = 0; i < INDEXED_SAMAL_ISLANDS.length; i++) {
    segs.push(...INDEXED_SAMAL_ISLANDS[i].segs);
  }
  return segs;
})();

const SAMAL_COAST_GRID = buildSpatialSegGrid(ALL_SAMAL_ISLAND_SEGS, 26, 62);

const SAMAL_MAIN_RING = INDEXED_SAMAL_ISLANDS[0];
const SAMAL_Z_MIN = -1395;
const SAMAL_Z_MAX = 2005;
const SAMAL_Z_BINS = 340;

const { SAMAL_WEST_X_TABLE, SAMAL_EAST_X_TABLE } = (() => {
  const west = new Float32Array(SAMAL_Z_BINS + 1);
  const east = new Float32Array(SAMAL_Z_BINS + 1);
  const segs = SAMAL_MAIN_RING ? SAMAL_MAIN_RING.segs : [];

  for (let b = 0; b <= SAMAL_Z_BINS; b++) {
    const z = SAMAL_Z_MIN + ((SAMAL_Z_MAX - SAMAL_Z_MIN) * b) / SAMAL_Z_BINS;
    let minX = Infinity;
    let maxX = -Infinity;
    for (let i = 0; i < segs.length; i++) {
      const s = segs[i];
      if ((s.z1 <= z && s.z2 >= z) || (s.z2 <= z && s.z1 >= z)) {
        const t = Math.abs(s.dz) < 1e-6 ? 0.5 : (z - s.z1) / s.dz;
        const xAt = s.x1 + t * s.dx;
        if (xAt < minX) minX = xAt;
        if (xAt > maxX) maxX = xAt;
      }
    }
    west[b] = Number.isFinite(minX) ? minX : z < 0 ? 965 : 1435;
    east[b] = Number.isFinite(maxX) ? maxX : z < 0 ? 1055 : 1685;
  }
  return { SAMAL_WEST_X_TABLE: west, SAMAL_EAST_X_TABLE: east };
})();

export function sampleSamalWestCoastApproxX(z: number): number {
  const f =
    clamp((z - SAMAL_Z_MIN) / (SAMAL_Z_MAX - SAMAL_Z_MIN), 0, 1) * SAMAL_Z_BINS;
  const i0 = Math.min(SAMAL_Z_BINS - 1, Math.floor(f));
  const t = f - i0;
  return SAMAL_WEST_X_TABLE[i0] * (1 - t) + SAMAL_WEST_X_TABLE[i0 + 1] * t;
}

export function sampleSamalEastCoastApproxX(z: number): number {
  const f =
    clamp((z - SAMAL_Z_MIN) / (SAMAL_Z_MAX - SAMAL_Z_MIN), 0, 1) * SAMAL_Z_BINS;
  const i0 = Math.min(SAMAL_Z_BINS - 1, Math.floor(f));
  const t = f - i0;
  return SAMAL_EAST_X_TABLE[i0] * (1 - t) + SAMAL_EAST_X_TABLE[i0 + 1] * t;
}

/**
 * Exact 2D Euclidean signed distance (world units, 1u = 10m) to the closed OpenStreetMap
 * coastlines of Samal Island, Talikud Island, Malipano Island, Big & Little Ligid Islands:
 *   > 0 : onshore any island in the Samal archipelago
 *   = 0 : exact OSM coral shoreline
 *   < 0 : offshore in Pakiputan Strait / Davao Gulf
 */
export function sampleTrueSamalIslandsSigned(x: number, z: number): number {
  if (x < 485 || x > 2130 || z < -1460 || z > 2070) {
    // Fast coarse bounding distance outside the Samal archipelago box
    const dx = x < 559 ? 559 - x : x > 2046 ? x - 2046 : 0;
    const dz = z < -1383 ? -1383 - z : z > 1997 ? z - 1997 : 0;
    return -Math.max(58, Math.hypot(dx, dz));
  }

  let onIsland = false;
  for (let i = 0; i < INDEXED_SAMAL_ISLANDS.length; i++) {
    if (pointInIndexedRing(x, z, INDEXED_SAMAL_ISLANDS[i])) {
      onIsland = true;
      break;
    }
  }

  let fallbackDist = 60;
  if (!onIsland) {
    const wx = sampleSamalWestCoastApproxX(z);
    const ex = sampleSamalEastCoastApproxX(z);
    const dxOut = x < wx ? wx - x : x > ex ? x - ex : 42;
    const dzOut = z < -1382.3 ? -1382.3 - z : z > 1996.2 ? z - 1996.2 : 0;
    fallbackDist = Math.max(58, Math.hypot(dxOut, dzOut));
  } else {
    const wx = sampleSamalWestCoastApproxX(z);
    const ex = sampleSamalEastCoastApproxX(z);
    fallbackDist = Math.max(58, Math.min(Math.abs(x - wx), Math.abs(ex - x)));
  }

  const nearDist = minDistanceInGrid(x, z, SAMAL_COAST_GRID, fallbackDist);
  return onIsland ? nearDist : -nearDist;
}

// ============================================================================
// 2. EXACT SATELLITE-TRACED RIVER MULTIPOLYGONS, MONOTONIC ELEVATION SPINES & ESTUARIES
// ============================================================================

export interface IndexedRiverBody {
  id: string;
  name: string;
  outer: IndexedRing;
  holes: IndexedRing[];
  edgeGrid: SpatialSegGrid;
  mouthXZ: [number, number];
  mouthRadius: number;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

const RIVER_EDGE_PAD = 10.5;

export const INDEXED_RIVERS: IndexedRiverBody[] = ALL_RIVER_POLYGONS.map(
  (r) => {
    const outer = buildIndexedRing(r.outer, 12);
    const holes = r.holes.map((h) => buildIndexedRing(h, 8));
    const allSegs: Seg2D[] = [...outer.segs];
    for (let i = 0; i < holes.length; i++) {
      allSegs.push(...holes[i].segs);
    }
    const edgeGrid = buildSpatialSegGrid(allSegs, 12, RIVER_EDGE_PAD);
    return {
      id: r.id,
      name: r.name,
      outer,
      holes,
      edgeGrid,
      mouthXZ: r.mouthXZ,
      mouthRadius: r.mouthRadius,
      minX: outer.minX - RIVER_EDGE_PAD,
      maxX: outer.maxX + RIVER_EDGE_PAD,
      minZ: outer.minZ - RIVER_EDGE_PAD,
      maxZ: outer.maxZ + RIVER_EDGE_PAD,
    };
  }
);

// Davao River monotonic centerline spine (from [-1170.55, -1772.71] to Bucana mouth [-57.22, 284.56])
interface SpineNode {
  x: number;
  z: number;
  s: number;
  geodElevM: number;
}

const DAVAO_SPINE_NODES: SpineNode[] = (() => {
  const raw = HYDRO_AND_AIRPORT_DATA.davaoRiverSpine;
  const nodes: SpineNode[] = [];
  let accumS = 0;
  for (let i = 0; i < raw.length; i++) {
    const [x, z] = raw[i];
    if (i > 0) {
      accumS += Math.hypot(x - raw[i - 1][0], z - raw[i - 1][1]);
    }
    nodes.push({ x, z, s: accumS, geodElevM: 0 });
  }
  const totalLen = Math.max(1, accumS);
  // Calibrated real-world longitudinal hydraulic profile of Davao River:
  //   - Tidal estuary (last 115u = 1,150m from Bolton z~167 to Bucana mouth z~285): 0.06m -> 0.95m
  //   - Bankerohan / Generoso Bridge (z~85, distFromMouth ~225u): ~1.85m ASL
  //   - Ma-a / San Rafael Bridge (z~-114, distFromMouth ~455u): ~6.8m ASL
  //   - Crocodile Park / Diversion Bridge (z~-360, distFromMouth ~720u): ~14.2m ASL
  //   - Mandug / Waan / Callawa upstream gorge (s -> 0, totalLen ~2650u): rises smoothly to ~56m ASL
  for (let i = 0; i < nodes.length; i++) {
    const distFromMouth = totalLen - nodes[i].s; // in world units (1u = 10m)
    let elev: number;
    if (distFromMouth <= 115) {
      elev = 0.06 + smoothstep(0, 115, distFromMouth) * 0.89;
    } else if (distFromMouth <= 260) {
      elev = 0.95 + ((distFromMouth - 115) / 145) * 1.15;
    } else if (distFromMouth <= 780) {
      elev = 2.1 + Math.pow((distFromMouth - 260) / 520, 1.12) * 13.4;
    } else {
      elev = 15.5 + Math.pow((distFromMouth - 780) / Math.max(1, totalLen - 780), 1.15) * 41.5;
    }
    nodes[i].geodElevM = elev;
  }
  return nodes;
})();

const DAVAO_SPINE_GRID: SpatialSegGrid & { segIndexMap: Map<Seg2D, number> } = (() => {
  const segs: Seg2D[] = [];
  const segIndexMap = new Map<Seg2D, number>();
  for (let i = 0; i < DAVAO_SPINE_NODES.length - 1; i++) {
    const a = DAVAO_SPINE_NODES[i];
    const b = DAVAO_SPINE_NODES[i + 1];
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const lenSq = dx * dx + dz * dz;
    if (lenSq > 1e-8) {
      const seg: Seg2D = { x1: a.x, z1: a.z, x2: b.x, z2: b.z, dx, dz, lenSq };
      segs.push(seg);
      segIndexMap.set(seg, i);
    }
  }
  const base = buildSpatialSegGrid(segs, 40, 65);
  return { ...base, segIndexMap };
})();

export function sampleDavaoRiverCenterX(z: number): number {
  let bestX = -57.2;
  let bestDz = Infinity;
  for (let i = 0; i < DAVAO_SPINE_NODES.length; i++) {
    const dz = Math.abs(DAVAO_SPINE_NODES[i].z - z);
    if (dz < bestDz) {
      bestDz = dz;
      bestX = DAVAO_SPINE_NODES[i].x;
    }
  }
  return bestX;
}

function sampleDavaoRiverGeodElevMeters(x: number, z: number): number {
  const head = DAVAO_SPINE_NODES[0];
  if (x < head.x - 15 && z < head.z + 40) {
    // Upper Tamugan–Calinan reach west of [-1170.5, -1772.7]
    const upDist = Math.hypot(x - head.x, z - head.z);
    return head.geodElevM + upDist * 0.095;
  }

  const c = Math.floor((x - DAVAO_SPINE_GRID.minX) / DAVAO_SPINE_GRID.cellSize);
  const r = Math.floor((z - DAVAO_SPINE_GRID.minZ) / DAVAO_SPINE_GRID.cellSize);
  if (
    c >= 0 &&
    c < DAVAO_SPINE_GRID.cols &&
    r >= 0 &&
    r < DAVAO_SPINE_GRID.rows
  ) {
    const arr = DAVAO_SPINE_GRID.cells[r * DAVAO_SPINE_GRID.cols + c];
    if (arr && arr.length > 0) {
      let bestSq = Infinity;
      let bestElev = 0.08;
      for (let i = 0; i < arr.length; i++) {
        const s = arr[i];
        const t = clamp(((x - s.x1) * s.dx + (z - s.z1) * s.dz) / s.lenSq, 0, 1);
        const qx = s.x1 + t * s.dx;
        const qz = s.z1 + t * s.dz;
        const dSq = (x - qx) * (x - qx) + (z - qz) * (z - qz);
        if (dSq < bestSq) {
          bestSq = dSq;
          const idx = DAVAO_SPINE_GRID.segIndexMap.get(s) ?? 0;
          const e0 = DAVAO_SPINE_NODES[idx].geodElevM;
          const e1 = DAVAO_SPINE_NODES[idx + 1].geodElevM;
          bestElev = e0 + (e1 - e0) * t;
        }
      }
      return bestElev;
    }
  }

  // Fallback by distance from Bucana mouth [-57.2, 286.5]
  const dm = Math.hypot(x + 57.2, z - 286.5);
  if (dm <= 115) return 0.06 + smoothstep(0, 115, dm) * 0.89;
  return 0.95 + Math.pow((dm - 115) / 480, 1.15) * 14.0;
}

function sampleTributaryGeodElevMeters(
  river: IndexedRiverBody,
  x: number,
  z: number
): number {
  const dm = Math.hypot(x - river.mouthXZ[0], z - river.mouthXZ[1]);
  if (dm <= 28) {
    return 0.06 + smoothstep(0, 28, dm) * 0.48;
  }
  if (river.id.startsWith('talomo')) {
    // Talomo River rises from 0.06m at Talomo Bay to ~92m in Tugbok/Mintal
    return 0.54 + Math.pow((dm - 28) / 1050, 1.24) * 86.0;
  }
  if (river.id === 'matina-river') {
    return 0.54 + Math.pow((dm - 28) / 860, 1.18) * 34.0;
  }
  if (river.id === 'lipadas-river') {
    return 0.54 + Math.pow((dm - 28) / 560, 1.22) * 38.0;
  }
  if (river.id.startsWith('lasang')) {
    return 0.54 + Math.pow((dm - 28) / 780, 1.18) * 28.0;
  }
  if (river.id.startsWith('tuganay')) {
    return 0.54 + Math.pow((dm - 28) / 720, 1.16) * 22.0;
  }
  if (river.id.startsWith('tagum') || river.id.startsWith('libuganon')) {
    return 0.54 + Math.pow((dm - 28) / 960, 1.16) * 24.0;
  }
  if (river.id.startsWith('madaum')) {
    return 0.54 + Math.pow((dm - 28) / 680, 1.16) * 22.0;
  }
  if (river.id.startsWith('hijo')) {
    return 0.54 + Math.pow((dm - 28) / 650, 1.2) * 32.0;
  }
  // Bago River
  return 0.54 + Math.pow((dm - 28) / 220, 1.15) * 8.5;
}

export interface RiverSampleResult {
  inRiverWater: boolean;
  inRiverOuter: boolean;
  inIsland: boolean;
  /** > 0 inside river water, 0 on bank/island waterline, < 0 on dry land */
  signedBankDist: number;
  /** Geodetic (1.0x) monotonic river water surface elevation in meters ASL */
  geodWaterElevM: number;
  /** Exaggeration-aware rendered river water surface elevation in meters ASL */
  waterSurfaceM: number;
  /** 0 inland -> 1 at the ocean estuary mouth */
  oceanBlend: number;
  riverId: string | null;
}

export function computeExaggeratedRiverSurfaceMeters(
  geodWaterElevM: number,
  oceanBlend: number,
  terrainExaggeration: number
): number {
  const ex = clamp(terrainExaggeration, 0.5, 3.2);
  // Tidal & coastal reach (< 2.35m) stays anchored to real sea level; inland valley scales cleanly with terrainExaggeration
  const inlandScaled =
    geodWaterElevM <= 2.35
      ? geodWaterElevM
      : 2.35 + (geodWaterElevM - 2.35) * ex * smoothstep(2.35, 8.5, geodWaterElevM) +
        (geodWaterElevM - 2.35) * (1 - smoothstep(2.35, 8.5, geodWaterElevM));
  return inlandScaled * (1 - oceanBlend) + 0.06 * oceanBlend;
}

export function sampleRiverChannelInfo(
  x: number,
  z: number,
  terrainExaggeration = 1.0
): RiverSampleResult {
  let bestRiver: IndexedRiverBody | null = null;
  let bestSigned = -999;
  let bestInOuter = false;
  let bestInIsland = false;

  for (let i = 0; i < INDEXED_RIVERS.length; i++) {
    const rv = INDEXED_RIVERS[i];
    if (x < rv.minX || x > rv.maxX || z < rv.minZ || z > rv.maxZ) continue;

    const inOuter = pointInIndexedRing(x, z, rv.outer);
    let inIsland = false;
    if (inOuter && rv.holes.length > 0) {
      for (let h = 0; h < rv.holes.length; h++) {
        if (pointInIndexedRing(x, z, rv.holes[h])) {
          inIsland = true;
          break;
        }
      }
    }
    const inWater = inOuter && !inIsland;
    const edgeDist = minDistanceInGrid(x, z, rv.edgeGrid, RIVER_EDGE_PAD);
    if (!inWater && edgeDist >= RIVER_EDGE_PAD) continue;

    const signed = inWater ? edgeDist : -edgeDist;
    if (signed > bestSigned) {
      bestSigned = signed;
      bestRiver = rv;
      bestInOuter = inOuter;
      bestInIsland = inIsland;
    }
  }

  if (!bestRiver) {
    return {
      inRiverWater: false,
      inRiverOuter: false,
      inIsland: false,
      signedBankDist: -999,
      geodWaterElevM: 0,
      waterSurfaceM: 0,
      oceanBlend: 0,
      riverId: null,
    };
  }

  const geodWaterElevM =
    bestRiver.id === 'davao-river'
      ? sampleDavaoRiverGeodElevMeters(x, z)
      : sampleTributaryGeodElevMeters(bestRiver, x, z);

  const distMouth = Math.hypot(x - bestRiver.mouthXZ[0], z - bestRiver.mouthXZ[1]);
  const oceanBlend = 1 - smoothstep(bestRiver.mouthRadius * 0.15, bestRiver.mouthRadius * 1.55, distMouth);
  const waterSurfaceM = computeExaggeratedRiverSurfaceMeters(
    geodWaterElevM,
    oceanBlend,
    terrainExaggeration
  );

  return {
    inRiverWater: bestInOuter && !bestInIsland,
    inRiverOuter: bestInOuter,
    inIsland: bestInIsland,
    signedBankDist: bestSigned,
    geodWaterElevM,
    waterSurfaceM,
    oceanBlend,
    riverId: bestRiver.id,
  };
}

/**
 * Fast query returning true if (x, z) lies inside any river water channel (or within `marginUnits`
 * onshore of a river bank when `marginUnits > 0`), while respecting real river islands.
 */
export function isInsideAnyRiverWater(
  x: number,
  z: number,
  marginUnits = 0
): boolean {
  const info = sampleRiverChannelInfo(x, z, 1.0);
  if (!info.riverId) return false;
  return info.signedBankDist >= -marginUnits;
}

export function sampleRiverWaterSurfaceWorldY(
  x: number,
  z: number,
  terrainExaggeration = 1.0
): number {
  const info = sampleRiverChannelInfo(x, z, terrainExaggeration);
  return info.waterSurfaceM / 10;
}

/**
 * Estuarine mouths along Davao Gulf where river channels breach the coastline into open sea
 * and discharge silty-teal freshwater plumes.
 */
const ESTUARY_MOUTHS: ReadonlyArray<{
  x: number;
  z: number;
  dirX: number;
  dirZ: number;
  channelHalfW: number;
  plumeLen: number;
  plumeSpread: number;
}> = [
  // Davao River Mouth at Bucana (flowing SE into Davao Gulf)
  { x: -57.2, z: 286.5, dirX: 0.56, dirZ: 0.83, channelHalfW: 8.6, plumeLen: 54.0, plumeSpread: 34.0 },
  // Matina River Mouth at Matina Aplaya / Punta Dumalag root
  { x: -448.5, z: 307.8, dirX: 0.35, dirZ: 0.94, channelHalfW: 3.4, plumeLen: 26.0, plumeSpread: 16.0 },
  // Talomo River Mouth at Talomo Bay
  { x: -555.0, z: 298.8, dirX: 0.18, dirZ: 0.98, channelHalfW: 4.2, plumeLen: 32.0, plumeSpread: 20.0 },
  // Bago River Mouth at Bago Aplaya
  { x: -850.5, z: 385.5, dirX: 0.42, dirZ: 0.91, channelHalfW: 3.0, plumeLen: 22.0, plumeSpread: 14.0 },
  // Lipadas River Mouth at Daliao / Toril
  { x: -1321.5, z: 958.0, dirX: 0.94, dirZ: 0.34, channelHalfW: 3.2, plumeLen: 24.0, plumeSpread: 15.0 },
  ...NORTH_TAGUM_HYDRO.estuaryMouths,
];

/**
 * Returns positive carve depth (0..2.8m) right across the 5 river estuary mouths so no shoreline
 * sandbar dam ever blocks a river from flowing openly into Davao Gulf!
 */
export function sampleEstuaryMouthCarveWeight(x: number, z: number): number {
  let maxW = 0;
  for (let i = 0; i < ESTUARY_MOUTHS.length; i++) {
    const m = ESTUARY_MOUTHS[i];
    const dx = x - m.x;
    const dz = z - m.z;
    if (Math.abs(dx) > 36 || Math.abs(dz) > 36) continue;
    const along = dx * m.dirX + dz * m.dirZ;
    const perp = Math.abs(-dx * m.dirZ + dz * m.dirX);
    if (along < -18 || along > 22) continue;
    const wPerp = 1 - smoothstep(m.channelHalfW * 0.55, m.channelHalfW * 1.35, perp);
    const wAlong =
      smoothstep(-18, -3, along) * (1 - smoothstep(8, 22, along));
    const w = wPerp * wAlong;
    if (w > maxW) maxW = w;
  }
  return maxW;
}

/**
 * Returns 0..1 intensity of coastal estuarine silt-teal shoal plume fanning offshore from river mouths.
 */
export function sampleEstuaryPlumeFactor(x: number, z: number): number {
  let best = 0;
  for (let i = 0; i < ESTUARY_MOUTHS.length; i++) {
    const m = ESTUARY_MOUTHS[i];
    const dx = x - m.x;
    const dz = z - m.z;
    if (Math.abs(dx) > m.plumeLen + 15 || Math.abs(dz) > m.plumeLen + 15) continue;
    const along = dx * m.dirX + dz * m.dirZ;
    if (along < -6 || along > m.plumeLen) continue;
    const perp = Math.abs(-dx * m.dirZ + dz * m.dirX);
    const halfSpan = m.channelHalfW + Math.max(0, along) * (m.plumeSpread / m.plumeLen);
    const wPerp = 1 - smoothstep(halfSpan * 0.35, halfSpan, perp);
    const wAlong =
      smoothstep(-6, 3, along) * (1 - smoothstep(m.plumeLen * 0.25, m.plumeLen, along));
    const val = wPerp * wAlong;
    if (val > best) best = val;
  }
  return best;
}

// ============================================================================
// 3. FRANCISCO BANGOY INTERNATIONAL AIRPORT (DVO / RPMD) PLANAR GRADING & EXCLUSION
// ============================================================================

const DVO_AERODROME_RING = buildIndexedRing(HYDRO_AND_AIRPORT_DATA.airport.aerodrome, 14);
const DVO_PAF_RING = buildIndexedRing(HYDRO_AND_AIRPORT_DATA.airport.pafBase, 10);
const DVO_AERO_GRID = buildSpatialSegGrid(
  [...DVO_AERODROME_RING.segs, ...DVO_PAF_RING.segs],
  18,
  20
);

// Runway 05/23 exact threshold endpoints from OSM WAY 22770970:
//   RWY 05 (SW): [242.78, -474.95] (~20.4m ASL)
//   RWY 23 (NE): [486.14, -684.47] (~28.4m ASL)
export const DVO_RWY05_XZ = { x: 242.78, z: -474.95 } as const;
export const DVO_RWY23_XZ = { x: 486.14, z: -684.47 } as const;

const RWY_DX = DVO_RWY23_XZ.x - DVO_RWY05_XZ.x;
const RWY_DZ = DVO_RWY23_XZ.z - DVO_RWY05_XZ.z;
export const DVO_RUNWAY_LENGTH_UNITS = Math.hypot(RWY_DX, RWY_DZ); // 321.14u = 3,211.4m
export const DVO_RUNWAY_UX = RWY_DX / DVO_RUNWAY_LENGTH_UNITS; // +0.7578
export const DVO_RUNWAY_UZ = RWY_DZ / DVO_RUNWAY_LENGTH_UNITS; // -0.6525
export const DVO_RUNWAY_HEADING_RAD = Math.atan2(-RWY_DZ, RWY_DX);

/**
 * Exact planar longitudinal elevation (meters ASL) of the graded DVO airfield at (x, z).
 */
export function sampleDvoAirfieldTargetElevMeters(x: number, z: number): number {
  const proj =
    ((x - DVO_RWY05_XZ.x) * DVO_RUNWAY_UX + (z - DVO_RWY05_XZ.z) * DVO_RUNWAY_UZ) /
    DVO_RUNWAY_LENGTH_UNITS;
  const t = clamp(proj, -0.05, 1.05);
  return 20.4 + 8.0 * clamp(t, 0, 1);
}

/**
 * Returns planar grading blend weight (1.0 inside the DVO aerodrome & PAF base,
 * feathering smoothly to 0.0 over 150m outside the airport fence) and target height.
 */
export function sampleDvoAirportGrade(x: number, z: number): {
  inAirfield: boolean;
  gradeWeight: number;
  targetElevMeters: number;
} {
  if (x < 188 || x > 520 || z < -716 || z > -432) {
    return { inAirfield: false, gradeWeight: 0, targetElevMeters: 0 };
  }

  const inAero =
    pointInIndexedRing(x, z, DVO_AERODROME_RING) ||
    pointInIndexedRing(x, z, DVO_PAF_RING);

  // Also include the immediate Main Terminal landside parking & entrance plaza (330..378, -650..-618)
  const inLandsidePlaza =
    x >= 332 &&
    x <= 376 &&
    z >= -649 &&
    z <= -618 &&
    Math.abs((x - 354) * -DVO_RUNWAY_UZ + (z + 634) * DVO_RUNWAY_UX) < 18;

  const targetElevMeters = sampleDvoAirfieldTargetElevMeters(x, z);
  if (inAero || inLandsidePlaza) {
    return { inAirfield: true, gradeWeight: 1.0, targetElevMeters };
  }

  const edgeDist = minDistanceInGrid(x, z, DVO_AERO_GRID, 18);
  if (edgeDist >= 15.5) {
    return { inAirfield: false, gradeWeight: 0, targetElevMeters };
  }
  const gradeWeight = 1 - smoothstep(0, 15.5, edgeDist);
  return { inAirfield: false, gradeWeight, targetElevMeters };
}

export function isInsideDvoAerodrome(x: number, z: number, padUnits = 0): boolean {
  if (x < 200 - padUnits || x > 506 + padUnits || z < -702 - padUnits || z > -445 + padUnits) {
    return false;
  }
  if (
    pointInIndexedRing(x, z, DVO_AERODROME_RING) ||
    pointInIndexedRing(x, z, DVO_PAF_RING)
  ) {
    return true;
  }
  if (padUnits <= 0) return false;
  return minDistanceInGrid(x, z, DVO_AERO_GRID, padUnits + 1) <= padUnits;
}

/**
 * Distance from Runway 05/23 centerline segment (in world units, 1u = 10m).
 */
export function distanceToDvoRunwayCenterline(x: number, z: number): number {
  const dx = x - DVO_RWY05_XZ.x;
  const dz = z - DVO_RWY05_XZ.z;
  const s = clamp(dx * DVO_RUNWAY_UX + dz * DVO_RUNWAY_UZ, 0, DVO_RUNWAY_LENGTH_UNITS);
  const qx = DVO_RWY05_XZ.x + s * DVO_RUNWAY_UX;
  const qz = DVO_RWY05_XZ.z + s * DVO_RUNWAY_UZ;
  return Math.hypot(x - qx, z - qz);
}

// ============================================================================
// 4. EXACT OSM BRIDGE CROSSINGS & STA. ANA COASTAL HIGHWAY CONTINUATION
// ============================================================================

export const BUCANA_BRIDGE_SPAN = {
  x1: -82.36,
  z1: 297.01,
  x2: -41.73,
  z2: 273.3,
  cx: -62.045,
  cz: 285.155,
  spanUnits: Math.hypot(-41.73 - -82.36, 273.3 - 297.01), // 47.04u = 470.4m
  rotY: Math.atan2(273.3 - 297.01, -41.73 - -82.36) * -1,
} as const;

export interface InlandRiverBridgeSpec {
  id: string;
  name: string;
  x1: number;
  z1: number;
  x2: number;
  z2: number;
  cx: number;
  cz: number;
  spanUnits: number;
  deckWidth: number;
  style: 'tied-arch' | 'girder-truss';
}

export const EXACT_INLAND_RIVER_BRIDGES: ReadonlyArray<InlandRiverBridgeSpec> = [
  {
    id: 'bolton-bridge',
    name: 'Bolton Bridge (Quimpo Blvd)',
    x1: -97.3,
    z1: 168.9,
    x2: -78.2,
    z2: 166.0,
    cx: -87.75,
    cz: 167.45,
    spanUnits: 19.3,
    deckWidth: 1.85,
    style: 'tied-arch',
  },
  {
    id: 'generoso-bankerohan-bridge',
    name: 'Gov. Generoso Bridge (Bankerohan)',
    x1: -122.9,
    z1: 88.5,
    x2: -119.7,
    z2: 72.6,
    cx: -121.3,
    cz: 80.55,
    spanUnits: 16.2,
    deckWidth: 1.95,
    style: 'tied-arch',
  },
  {
    id: 'san-rafael-maa-bridge',
    name: 'Maa–San Rafael Bridge',
    x1: -223.7,
    z1: -113.0,
    x2: -214.3,
    z2: -114.4,
    cx: -219.0,
    cz: -113.7,
    spanUnits: 9.8,
    deckWidth: 1.35,
    style: 'girder-truss',
  },
  {
    id: 'cp-garcia-crocodile-bridge',
    name: 'Carlos P. Garcia Diversion Bridge',
    x1: -205.6,
    z1: -359.7,
    x2: -219.8,
    z2: -360.4,
    cx: -212.7,
    cz: -360.05,
    spanUnits: 14.3,
    deckWidth: 1.85,
    style: 'girder-truss',
  },
  ...NORTH_TAGUM_HYDRO.bridges,
];

/**
 * Real-world northern continuation & arterial connectors of the Davao City Coastal Road
 * from Sta. Ana Wharf ([152.3, -66.3]) along the Sta. Ana–Agdao seawall into R. Castillo Street,
 * Leon Garcia Street, Santa Ana Avenue, 3rd Avenue, and T. Monteverde Avenue!
 */
export const DAVAO_COASTAL_STA_ANA_ROADS: ReadonlyArray<{
  t: 'coastal' | 'primary' | 'local';
  b: 0 | 1;
  n: string;
  p: Array<[number, number]>;
}> = [
  // Main 4-lane Davao City Coastal Bypass Segment C (Sta. Ana -> Agdao -> R. Castillo St junction)
  {
    t: 'coastal',
    b: 0,
    n: 'Davao City Coastal Road',
    p: [
      [152.3, -66.3],
      [151.9, -74.5],
      [151.6, -83.2],
      [151.8, -91.8],
      [150.8, -98.6],
      [148.2, -105.4],
      [144.3, -113.8],
      [139.9, -121.8], // Exact OSM R. Castillo Street arterial junction!
    ],
  },
  // Signalized approach connector from Coastal Road at 6th Ave to Leon Garcia Street
  {
    t: 'primary',
    b: 0,
    n: 'Coastal–Leon Garcia Connector',
    p: [
      [152.45, -63.6],
      [144.2, -63.45],
      [133.8, -63.3], // Exact OSM Leon Garcia Street / 6th Ave node!
    ],
  },
  // Sta. Ana Wharf / 5th Ave / Santa Ana Avenue connector ramp
  {
    t: 'primary',
    b: 0,
    n: 'Santa Ana Port Access Road',
    p: [
      [153.8, -47.3],
      [146.6, -46.9], // Exact OSM J. Fernandez / 5th Ave node!
      [140.9, -46.6],
      [135.1, -46.1], // Exact OSM Santa Ana Avenue / Leon Garcia junction!
    ],
  },
  // 3rd Avenue connector linking J. Fernandez St directly to Davao City Coastal Road & Port Gate
  {
    t: 'local',
    b: 0,
    n: '3rd Avenue',
    p: [
      [147.6, -36.2],
      [154.7, -36.2],
    ],
  },
  // T. Monteverde Avenue eastern tie-in onto Davao City Coastal Road at South Sta. Ana Gate
  {
    t: 'local',
    b: 0,
    n: 'T. Monteverde Avenue',
    p: [
      [148.1, -30.2],
      [155.25, -30.2],
    ],
  },
];
