import * as THREE from 'three';
import {
  fbm2D,
  metersToWorldY,
  samalIslandMask,
  sampleCoastalSignedInfo,
  sampleRenderedTerrainWorldY,
  sampleTerrainHeightMeters,
} from './davaoGeo';
import {
  BUCANA_BRIDGE_SPAN,
  EXACT_INLAND_RIVER_BRIDGES,
  INDEXED_RIVERS,
  SUPPLEMENT_DATA,
  isInsideAnyRiverWater,
  isInsideDvoAerodrome,
  sampleRiverChannelInfo,
  type IndexedRiverBody,
} from './hydrologyAndCoast';
import {
  DAVAO_MARINE_ROUTES,
  sampleClosedMarineLoop,
} from './marineFleet';
import { GLSL_SUN_PROJECTED_CLOUD_SHADOW_PARS } from './atmosphericRealism';
import {
  createBotanicalTextures,
  createCurvedLeafBoughGeometry,
  createPinnatePalmFrondGeometry,
  mergeBotanicalGeos,
} from './foliageTextures';
import type { CityTextureAtlas } from './textures';

export type HighlandBiomeBand =
  | 'lowland'
  | 'foothill-orchard'
  | 'montane-pine'
  | 'subalpine-scrub'
  | 'volcanic-summit';

export type AgriculturalCorridorId = 'panabo' | 'carmen' | 'hijo';

export type NamedRiverSystemId =
  | 'davao'
  | 'lasang'
  | 'tuganay'
  | 'madaum'
  | 'hijo'
  | 'other';

export type KarstCoastZoneId = 'north-samal' | 'talikud';

export interface BananaFieldSample {
  inBelt: boolean;
  corridor: AgriculturalCorridorId | null;
  blockWeight: number;
  isAccessTrack: boolean;
  isDrainageDitch: boolean;
  rowPhase: number;
}

export interface OrientedPlacement {
  x: number;
  z: number;
  scale: number;
  rotY: number;
  tint: number;
}

export interface BananaPlacement extends OrientedPlacement {
  corridor: AgriculturalCorridorId;
}

export interface PackinghousePlacement {
  x: number;
  z: number;
  rotY: number;
  scale: number;
  corridor: AgriculturalCorridorId;
}

export interface FarmTrackRibbonSpec {
  x1: number;
  z1: number;
  x2: number;
  z2: number;
  halfWidth: number;
  corridor: AgriculturalCorridorId;
}

export interface RiparianPlacement extends OrientedPlacement {
  riverSystem: NamedRiverSystemId;
  inEstuary: boolean;
}

export interface RiverSandbarSite {
  cx: number;
  cz: number;
  rx: number;
  rz: number;
  rotY: number;
  crownMeters: number;
  riverSystem: NamedRiverSystemId;
}

export interface KarstCliffPlacement extends OrientedPlacement {
  zone: KarstCoastZoneId;
  scaleY: number;
}

export interface KarstStackPlacement extends OrientedPlacement {
  zone: KarstCoastZoneId;
}

export interface HighlandPlacement extends OrientedPlacement {
  elevMeters: number;
  band: HighlandBiomeBand;
}

export interface NaturalLandscapePlan {
  bananaClusters: BananaPlacement[];
  coconutWindbreaks: OrientedPlacement[];
  packinghouses: PackinghousePlacement[];
  farmTracks: FarmTrackRibbonSpec[];
  mangroves: RiparianPlacement[];
  bambooClumps: RiparianPlacement[];
  sandbars: RiverSandbarSite[];
  limestoneCliffs: KarstCliffPlacement[];
  coveKarstStacks: KarstStackPlacement[];
  foothillOrchards: HighlandPlacement[];
  montanePines: HighlandPlacement[];
  subalpineScrubs: HighlandPlacement[];
  volcanicBoulders: HighlandPlacement[];
}

export interface OccupancyGridView {
  occGrid: Uint8Array;
  occMinX: number;
  occMinZ: number;
  occCell: number;
  occW: number;
  occH: number;
}

export interface NaturalLandscapeEnvUniforms {
  uEnvTime: { value: number };
  uCloudShadowStrength: { value: number };
  uSunDir: { value: THREE.Vector3 };
}

export interface NaturalLandscapesSystem {
  group: THREE.Group;
  plan: NaturalLandscapePlan;
  updateExaggeration: (exaggeration: number) => void;
  updateDistanceCulling: (camX: number, camZ: number) => void;
  setVisible: (
    buildingsVisible: boolean,
    roadsVisible: boolean,
    vegetationVisible: boolean
  ) => void;
  dispose: () => void;
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function smoothstep(e0: number, e1: number, x: number): number {
  const t = clamp((x - e0) / Math.max(1e-6, e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
}

function makeSeededRand(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash2D(ix: number, iz: number): number {
  const n = Math.sin(ix * 127.1 + iz * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

// ============================================================================
// 1. PURE ECOLOGICAL, AGRICULTURAL & GEOLOGICAL CLASSIFIERS
// ============================================================================

/**
 * Classifies altitude-graded highland biomes climbing through Calinan (~199m),
 * Malagos (~335–580m), lower/upper montane pine cloud forest (680–2,150m),
 * subalpine dwarf scrub (2,150–2,520m), and Mt. Apo rocky volcanic summit (>2,520m).
 */
export function classifyHighlandBiome(
  geodElevMeters: number,
  slope = 0.08
): HighlandBiomeBand {
  if (geodElevMeters < 125) return 'lowland';
  if (geodElevMeters < 680) return 'foothill-orchard';
  if (geodElevMeters < 2150) return 'montane-pine';
  if (geodElevMeters < 2520 && slope < 0.34) return 'subalpine-scrub';
  return 'volcanic-summit';
}

/**
 * Maps any river polygon ID / name in `INDEXED_RIVERS` to the 5 key named river systems
 * (Davao, Lasang, Tuganay, Madaum, Hijo) or `'other'`.
 */
export function classifyNamedRiverSystem(
  riverId: string | null | undefined,
  riverName?: string
): NamedRiverSystemId {
  if (!riverId) return 'other';
  const id = riverId.toLowerCase();
  const nm = (riverName ?? '').toLowerCase();
  if (id === 'davao-river' || nm.includes('davao')) return 'davao';
  if (id.startsWith('lasang') || nm.includes('lasang')) return 'lasang';
  if (
    id.startsWith('tuganay') ||
    nm.includes('tuganay') ||
    id.startsWith('tagum-libuganon')
  ) {
    return 'tuganay';
  }
  if (id.startsWith('madaum') || nm.includes('madaum')) return 'madaum';
  if (id.startsWith('hijo') || nm.includes('hijo')) return 'hijo';
  return 'other';
}

// Urban town centers in the northern agricultural belt that must remain free of banana blocks
const NORTHERN_URBAN_HUB_EXCLUSIONS: ReadonlyArray<{
  cx: number;
  cz: number;
  rx: number;
  rz: number;
}> = [
  { cx: 805, cz: -2640, rx: 195, rz: 215 }, // Panabo City Proper
  { cx: 1055, cz: -3215, rx: 118, rz: 132 }, // Carmen Poblacion
  { cx: 2065, cz: -3465, rx: 82, rz: 92 }, // Madaum Poblacion
  { cx: 2110, cz: -4185, rx: 325, rz: 360 }, // Tagum City Proper
  { cx: 2231.5, cz: -3240.5, rx: 34, rz: 34 }, // Banana Beach Resort Eco-Compound
  { cx: 958.5, cz: -2436.5, rx: 36, rz: 36 }, // Panabo Wharf Compound
  { cx: 415, cz: -1085, rx: 215, rz: 455 }, // Bunawan / Lasang urban strip
];

// Plantation block grid rotation aligned with the Panabo–Carmen–Tagum coastal plain (-10.8 deg)
const PLANTATION_ANGLE_RAD = -0.19;
const PLANTATION_COS = Math.cos(PLANTATION_ANGLE_RAD);
const PLANTATION_SIN = Math.sin(PLANTATION_ANGLE_RAD);
const BLOCK_SIZE_U = 24.0; // 240m commercial Cavendish block width
const BLOCK_SIZE_V = 30.0; // 300m commercial Cavendish block length

/**
 * Evaluates commercial Cavendish banana plantation parcels, laterite farm access tracks,
 * and drainage canals across the Panabo, Carmen, and Hijo alluvial plains.
 */
export function sampleBananaPlantationField(
  x: number,
  z: number,
  geodM: number,
  slope: number,
  shoreSigned: number,
  urbanWeight = 0
): BananaFieldSample {
  const empty: BananaFieldSample = {
    inBelt: false,
    corridor: null,
    blockWeight: 0,
    isAccessTrack: false,
    isDrainageDitch: false,
    rowPhase: 0,
  };

  if (z > -1820 || z < -4060 || x < 40 || x > 2940) return empty;
  if (geodM < 2.5 || geodM > 62.0 || slope > 0.082 || shoreSigned < 3.4) return empty;
  if (urbanWeight > 0.25) return empty;
  if (samalIslandMask(x, z) > -5) return empty;

  for (let i = 0; i < NORTHERN_URBAN_HUB_EXCLUSIONS.length; i++) {
    const h = NORTHERN_URBAN_HUB_EXCLUSIONS[i];
    const dx = (x - h.cx) / h.rx;
    const dz = (z - h.cz) / h.rz;
    if (dx * dx + dz * dz < 1.0) return empty;
  }

  let corridor: AgriculturalCorridorId | null = null;
  if (z >= -2860 && x <= 1320) {
    corridor = 'panabo';
  } else if (z >= -3740 && x <= 1640) {
    corridor = 'carmen';
  } else if (x > 1540 && z >= -4060 && z <= -3120) {
    corridor = 'hijo';
  }
  if (!corridor) return empty;

  if (isInsideAnyRiverWater(x, z, 2.8) || isInsideDvoAerodrome(x, z, 3.0)) {
    return empty;
  }

  // Transform into rotated plantation parcel coordinates
  const u = x * PLANTATION_COS - z * PLANTATION_SIN;
  const v = x * PLANTATION_SIN + z * PLANTATION_COS;

  const blockIx = Math.floor(u / BLOCK_SIZE_U);
  const blockIz = Math.floor(v / BLOCK_SIZE_V);
  const blockRoll = hash2D(blockIx, blockIz);

  // ~82% of blocks in the banana belt are active Cavendish plantation parcels;
  // ~18% remain coconut groves, fallow meadow, or rural clearings for natural variety
  if (blockRoll > 0.82) return empty;

  const localU = u - blockIx * BLOCK_SIZE_U; // 0 .. 24.0
  const localV = v - blockIz * BLOCK_SIZE_V; // 0 .. 30.0
  const edgeDistU = Math.min(localU, BLOCK_SIZE_U - localU);
  const edgeDistV = Math.min(localV, BLOCK_SIZE_V - localV);
  const minEdge = Math.min(edgeDistU, edgeDistV);

  const isAccessTrack = minEdge < 0.32;
  const isDrainageDitch = minEdge >= 0.32 && minEdge < 0.56;

  // Alternate row orientation per block for authentic aerial patchwork contrast
  const altRows = hash2D(blockIx + 19, blockIz - 7) > 0.45;
  const rowCoord = altRows ? localU : localV;
  const rowPhase = 0.5 + 0.5 * Math.sin(rowCoord * ((Math.PI * 2) / 0.85));

  const slopeFade = 1 - smoothstep(0.04, 0.082, slope);
  const shoreFade = smoothstep(3.4, 7.5, shoreSigned);
  const blockWeight = clamp(slopeFade * shoreFade * (1 - urbanWeight * 2.5), 0, 1);

  return {
    inBelt: blockWeight > 0.05,
    corridor,
    blockWeight,
    isAccessTrack,
    isDrainageDitch,
    rowPhase,
  };
}

// ============================================================================
// 2. MARINE & BRIDGE SAFETY CLEARANCE INDEXES
// ============================================================================

interface XZPoint {
  x: number;
  z: number;
}

const SAMPLED_MARINE_POINTS: XZPoint[] = (() => {
  const pts: XZPoint[] = [];
  for (let i = 0; i < DAVAO_MARINE_ROUTES.length; i++) {
    const loop = sampleClosedMarineLoop(DAVAO_MARINE_ROUTES[i], 18);
    const n = loop.pointsXZ.length / 2;
    for (let k = 0; k < n; k++) {
      pts.push({ x: loop.pointsXZ[k * 2], z: loop.pointsXZ[k * 2 + 1] });
    }
  }
  return pts;
})();

export function minDistanceToMarineFleetRoute(x: number, z: number): number {
  let bestSq = Infinity;
  for (let i = 0; i < SAMPLED_MARINE_POINTS.length; i++) {
    const p = SAMPLED_MARINE_POINTS[i];
    const dx = x - p.x;
    const dz = z - p.z;
    const dSq = dx * dx + dz * dz;
    if (dSq < bestSq) bestSq = dSq;
  }
  return Math.sqrt(bestSq);
}

function isNearAnyRiverBridge(x: number, z: number, extraPad = 3.5): boolean {
  if (
    Math.hypot(x - BUCANA_BRIDGE_SPAN.cx, z - BUCANA_BRIDGE_SPAN.cz) <
    BUCANA_BRIDGE_SPAN.spanUnits * 0.62 + extraPad
  ) {
    return true;
  }
  for (let i = 0; i < EXACT_INLAND_RIVER_BRIDGES.length; i++) {
    const br = EXACT_INLAND_RIVER_BRIDGES[i];
    if (Math.hypot(x - br.cx, z - br.cz) < br.spanUnits * 0.65 + extraPad) {
      return true;
    }
  }
  return false;
}

// Known resort piers / ferry landings on Samal & Talikud to keep clear of karst cliffs & sea stacks
const ISLAND_LANDING_EXCLUSIONS: ReadonlyArray<{ x: number; z: number; r: number }> = [
  { x: 758, z: -662, r: 28 }, // Port of Babak
  { x: 542, z: -315, r: 34 }, // SIDC Limao Landing
  { x: 515, z: -145, r: 28 }, // Discovery Samal / Limao Pier
  { x: 1095, z: 725, r: 36 }, // Pearl Farm & Malipano
  { x: 1185, z: 1235, r: 28 }, // Kaputian Ferry Pier
  { x: 1090, z: 1335, r: 32 }, // Talikud Sta. Cruz Pier
  { x: 965, z: 1210, r: 24 }, // Isla Reta / Coral Garden Boat Mooring
];

function isNearIslandLanding(x: number, z: number): boolean {
  for (let i = 0; i < ISLAND_LANDING_EXCLUSIONS.length; i++) {
    const e = ISLAND_LANDING_EXCLUSIONS[i];
    if (Math.hypot(x - e.x, z - e.z) < e.r) return true;
  }
  return false;
}

// ============================================================================
// 3. DETERMINISTIC NATURAL & AGRICULTURAL PLACEMENT PLANNER
// ============================================================================

function checkOccClear(
  occ: OccupancyGridView | undefined,
  wx: number,
  wz: number,
  maskBits: number,
  radiusCells = 0
): boolean {
  if (!occ) return true;
  const gx = Math.floor((wx - occ.occMinX) / occ.occCell);
  const gz = Math.floor((wz - occ.occMinZ) / occ.occCell);
  if (gx < radiusCells || gx >= occ.occW - radiusCells || gz < radiusCells || gz >= occ.occH - radiusCells) {
    // Outside urban/road occGrid (e.g. far western Mt. Apo slopes x < -2360) is pure natural wilderness!
    return true;
  }
  for (let dz = -radiusCells; dz <= radiusCells; dz++) {
    const rOff = (gz + dz) * occ.occW;
    for (let dx = -radiusCells; dx <= radiusCells; dx++) {
      if ((occ.occGrid[rOff + gx + dx] & maskBits) !== 0) return false;
    }
  }
  return true;
}

function markOccCells(
  occ: OccupancyGridView | undefined,
  wx: number,
  wz: number,
  flagBit: number,
  radiusCells = 0
): void {
  if (!occ) return;
  const gx = Math.floor((wx - occ.occMinX) / occ.occCell);
  const gz = Math.floor((wz - occ.occMinZ) / occ.occCell);
  if (gx < radiusCells || gx >= occ.occW - radiusCells || gz < radiusCells || gz >= occ.occH - radiusCells) {
    return;
  }
  for (let dz = -radiusCells; dz <= radiusCells; dz++) {
    const rOff = (gz + dz) * occ.occW;
    for (let dx = -radiusCells; dx <= radiusCells; dx++) {
      occ.occGrid[rOff + gx + dx] |= flagBit;
    }
  }
}

function estimateSlopeAt(x: number, z: number): number {
  const dhdx =
    (sampleTerrainHeightMeters(x + 4, z, 1.0) -
      sampleTerrainHeightMeters(x - 4, z, 1.0)) /
    80;
  const dhdz =
    (sampleTerrainHeightMeters(x, z + 4, 1.0) -
      sampleTerrainHeightMeters(x, z - 4, 1.0)) /
    80;
  return Math.hypot(dhdx, dhdz);
}

/**
 * Generates the complete, collision-checked spatial placement plan for all 4 requested
 * natural and agricultural landscape systems across the regional map.
 */
export function generateNaturalLandscapePlan(
  occ?: OccupancyGridView
): NaturalLandscapePlan {
  const rand = makeSeededRand(904217);

  const bananaClusters: BananaPlacement[] = [];
  const coconutWindbreaks: OrientedPlacement[] = [];
  const packinghouses: PackinghousePlacement[] = [];
  const farmTracks: FarmTrackRibbonSpec[] = [];

  const mangroves: RiparianPlacement[] = [];
  const bambooClumps: RiparianPlacement[] = [];
  const sandbars: RiverSandbarSite[] = [];

  const limestoneCliffs: KarstCliffPlacement[] = [];
  const coveKarstStacks: KarstStackPlacement[] = [];

  const foothillOrchards: HighlandPlacement[] = [];
  const montanePines: HighlandPlacement[] = [];
  const subalpineScrubs: HighlandPlacement[] = [];
  const volcanicBoulders: HighlandPlacement[] = [];

  // -------------------------------------------------------------------------
  // A. CAVENDISH BANANA PLANTATION BLOCKS, TRACKS, PACKINGHOUSES & COCONUTS
  //    (Panabo, Carmen & Hijo Plains)
  // -------------------------------------------------------------------------
  const bananaTints = [0x4c9a3d, 0x5aa846, 0x428c35, 0x66b24e, 0x53a041];
  const coconutTints = [0x4e993f, 0x5ba646, 0x438a37, 0x67b04e];
  const packinghouseByCorridor: Record<AgriculturalCorridorId, number> = {
    panabo: 0,
    carmen: 0,
    hijo: 0,
  };
  const packinghouseCapByCorridor: Record<AgriculturalCorridorId, number> = {
    panabo: 16,
    carmen: 16,
    hijo: 14,
  };

  // Iterate over rotated plantation blocks covering x: 60..2920, z: -4050..-1840
  for (let bIx = 2; bIx <= 142; bIx++) {
    for (let bIz = -168; bIz <= -64; bIz++) {
      const uCenter = (bIx + 0.5) * BLOCK_SIZE_U;
      const vCenter = (bIz + 0.5) * BLOCK_SIZE_V;
      const cx = uCenter * PLANTATION_COS + vCenter * PLANTATION_SIN;
      const cz = -uCenter * PLANTATION_SIN + vCenter * PLANTATION_COS;
      if (cx < 60 || cx > 2910 || cz < -4040 || cz > -1845) continue;

      const geodM = sampleTerrainHeightMeters(cx, cz, 1.0);
      const slope = estimateSlopeAt(cx, cz);
      const { shoreSigned } = sampleCoastalSignedInfo(cx, cz);
      const sample = sampleBananaPlantationField(cx, cz, geodM, slope, shoreSigned, 0);
      if (!sample.inBelt || !sample.corridor) continue;

      const corridor = sample.corridor;
      const blockHash = hash2D(bIx * 3 + 7, bIz * 5 - 11);

      // 1) Laterite Farm Access Track along the south & west edges of valid blocks
      const u0 = bIx * BLOCK_SIZE_U;
      const v0 = bIz * BLOCK_SIZE_V;
      const u1 = u0 + BLOCK_SIZE_U;
      const v1 = v0 + BLOCK_SIZE_V;

      const toWorld = (uu: number, vv: number): [number, number] => [
        uu * PLANTATION_COS + vv * PLANTATION_SIN,
        -uu * PLANTATION_SIN + vv * PLANTATION_COS,
      ];

      // U-axis track segment
      if (blockHash < 0.76) {
        const [tx1, tz1] = toWorld(u0 + 0.6, v0);
        const [tx2, tz2] = toWorld(u1 - 0.6, v0);
        const mx = (tx1 + tx2) * 0.5;
        const mz = (tz1 + tz2) * 0.5;
        if (
          !isInsideAnyRiverWater(tx1, tz1, 2.2) &&
          !isInsideAnyRiverWater(tx2, tz2, 2.2) &&
          !isInsideAnyRiverWater(mx, mz, 2.2) &&
          checkOccClear(occ, tx1, tz1, 1, 0) &&
          checkOccClear(occ, tx2, tz2, 1, 0) &&
          checkOccClear(occ, mx, mz, 1, 0)
        ) {
          farmTracks.push({
            x1: tx1,
            z1: tz1,
            x2: tx2,
            z2: tz2,
            halfWidth: 0.34, // 6.8m wide compacted laterite farm road
            corridor,
          });
          for (let s = 0; s <= 6; s++) {
            const f = s / 6;
            markOccCells(occ, tx1 + (tx2 - tx1) * f, tz1 + (tz2 - tz1) * f, 2, 0);
          }
        }
      }

      // V-axis cross-track segment on alternating blocks
      if (hash2D(bIx - 13, bIz + 29) < 0.55) {
        const [vx1, vz1] = toWorld(u0, v0 + 0.6);
        const [vx2, vz2] = toWorld(u0, v1 - 0.6);
        const vmx = (vx1 + vx2) * 0.5;
        const vmz = (vz1 + vz2) * 0.5;
        if (
          !isInsideAnyRiverWater(vx1, vz1, 2.2) &&
          !isInsideAnyRiverWater(vx2, vz2, 2.2) &&
          !isInsideAnyRiverWater(vmx, vmz, 2.2) &&
          checkOccClear(occ, vx1, vz1, 1, 0) &&
          checkOccClear(occ, vx2, vz2, 1, 0) &&
          checkOccClear(occ, vmx, vmz, 1, 0)
        ) {
          farmTracks.push({
            x1: vx1,
            z1: vz1,
            x2: vx2,
            z2: vz2,
            halfWidth: 0.3,
            corridor,
          });
          for (let s = 0; s <= 6; s++) {
            const f = s / 6;
            markOccCells(occ, vx1 + (vx2 - vx1) * f, vz1 + (vz2 - vz1) * f, 2, 0);
          }
        }
      }

      // 2) Commercial Banana Packinghouse Compound balanced across Panabo, Carmen & Hijo plains
      if (
        packinghouseByCorridor[corridor] < packinghouseCapByCorridor[corridor] &&
        hash2D(bIx * 17 - 3, bIz * 11 + 5) < 0.34 &&
        slope < 0.055
      ) {
        const [px, pz] = toWorld(u0 + 4.2, v0 + 3.4);
        const pElev = sampleTerrainHeightMeters(px, pz, 1.0);
        const pShore = sampleCoastalSignedInfo(px, pz).shoreSigned;
        const tooCloseOther = packinghouses.some(
          (p) => Math.hypot(p.x - px, p.z - pz) < 26
        );
        if (
          !tooCloseOther &&
          pElev >= 2.8 &&
          pElev <= 56.0 &&
          pShore > 4.2 &&
          !isInsideAnyRiverWater(px, pz, 4.0) &&
          checkOccClear(occ, px, pz, 11, 2) // Clear of buildings (1), roads (2), and dense urban halo (8)
        ) {
          packinghouses.push({
            x: px,
            z: pz,
            rotY: -PLANTATION_ANGLE_RAD + (blockHash > 0.4 ? 0 : Math.PI * 0.5),
            scale: 0.94 + rand() * 0.14,
            corridor,
          });
          packinghouseByCorridor[corridor]++;
          markOccCells(occ, px, pz, 1 | 4, 2);
        }
      }

      // 3) Structured Parallel Cavendish Banana Rows inside the block
      const altOrient = hash2D(bIx + 19, bIz - 7) > 0.45;
      const rowStepU = 8.6;
      const rowStepV = 9.0;
      for (let du = 3.4; du <= BLOCK_SIZE_U - 3.2; du += rowStepU) {
        for (let dv = 3.6; dv <= BLOCK_SIZE_V - 3.4; dv += rowStepV) {
          const [bx, bz] = toWorld(u0 + du + (rand() - 0.5) * 0.45, v0 + dv + (rand() - 0.5) * 0.45);
          if (!checkOccClear(occ, bx, bz, 15, 0)) continue; // Avoid buildings(1), roads(2), existing trees(4), urban blocks(8)
          if (isInsideAnyRiverWater(bx, bz, 2.2)) continue;
          const bElev = sampleTerrainHeightMeters(bx, bz, 1.0);
          if (bElev < 2.5 || bElev > 62) continue;

          bananaClusters.push({
            x: bx,
            z: bz,
            scale: 1.05 + rand() * 0.28,
            rotY: -PLANTATION_ANGLE_RAD + (altOrient ? Math.PI * 0.5 : 0),
            tint: bananaTints[Math.floor(rand() * bananaTints.length)],
            corridor,
          });
          markOccCells(occ, bx, bz, 4, 0);
        }
      }

      // 4) Perimeter Coconut Windbreak Palms & Intercropped Groves along block edges
      for (let k = 0; k < 2; k++) {
        const alongU = k === 0;
        const [kx, kz] = alongU
          ? toWorld(u0 + 6.5 + rand() * 14.0, v1 - 1.15)
          : toWorld(u1 - 1.15, v0 + 7.5 + rand() * 15.0);
        if (!checkOccClear(occ, kx, kz, 7, 0)) continue;
        if (isInsideAnyRiverWater(kx, kz, 1.8)) continue;
        const kElev = sampleTerrainHeightMeters(kx, kz, 1.0);
        if (kElev < 2.2 || kElev > 68) continue;
        coconutWindbreaks.push({
          x: kx,
          z: kz,
          scale: 0.88 + rand() * 0.32,
          rotY: rand() * Math.PI * 2,
          tint: coconutTints[Math.floor(rand() * coconutTints.length)],
        });
        markOccCells(occ, kx, kz, 4, 0);
      }
    }
  }

  // Dedicated Coastal & Floodplain Coconut Groves across Hijo Bay, Madaum, Carmen & Panabo shore plains
  for (let i = 0; i < 820; i++) {
    const zoneRoll = i / 820;
    const gx =
      zoneRoll < 0.38
        ? 480 + rand() * 880 // Panabo–Bunawan plain
        : zoneRoll < 0.7
        ? 980 + rand() * 760 // Carmen–Tuganay–Tagum coastal plain
        : 1850 + rand() * 980; // Madaum–Hijo Bay coconut belt
    const gz =
      zoneRoll < 0.38
        ? -2680 + rand() * 820
        : zoneRoll < 0.7
        ? -3350 + rand() * 760
        : -3620 + rand() * 580;

    const shore = sampleCoastalSignedInfo(gx, gz).shoreSigned;
    if (shore < 1.3 || samalIslandMask(gx, gz) > -5) continue;
    const elev = sampleTerrainHeightMeters(gx, gz, 1.0);
    if (elev < 1.6 || elev > 52) continue;
    if (isInsideAnyRiverWater(gx, gz, 1.5) || !checkOccClear(occ, gx, gz, 7, 0)) continue;

    coconutWindbreaks.push({
      x: gx,
      z: gz,
      scale: 0.86 + rand() * 0.34,
      rotY: rand() * Math.PI * 2,
      tint: coconutTints[Math.floor(rand() * coconutTints.length)],
    });
    markOccCells(occ, gx, gz, 4, 0);
  }

  // -------------------------------------------------------------------------
  // B. LUSH MANGROVE BELTS, RIVER SANDBARS & BAMBOO-LINED BANKS
  //    (Davao, Lasang, Tuganay, Madaum & Hijo Rivers + Estuaries)
  // -------------------------------------------------------------------------
  const mangroveTints = [0x387b3b, 0x448946, 0x2f6e33, 0x4f9550, 0x3d8240];
  const bambooTints = [0x6ab043, 0x78bd4d, 0x5d9f3a, 0x84c656, 0x70b647];

  const usedMangroveCells = new Set<number>();
  const usedBambooCells = new Set<number>();
  const cellKey = (x: number, z: number, cellSz: number) =>
    Math.floor((x + 6000) / cellSz) * 100000 + Math.floor((z + 6000) / cellSz);

  for (let ri = 0; ri < INDEXED_RIVERS.length; ri++) {
    const rv: IndexedRiverBody = INDEXED_RIVERS[ri];
    const sys = classifyNamedRiverSystem(rv.id, rv.name);
    const outerPts = rv.outer.pts;
    const mouthX = rv.mouthXZ[0];
    const mouthZ = rv.mouthXZ[1];

    // Walk along every river bank segment to place estuarine mangroves & inland bamboo clumps
    for (let pi = 0; pi < outerPts.length; pi++) {
      const [x1, z1] = outerPts[pi];
      const [x2, z2] = outerPts[(pi + 1) % outerPts.length];
      const segLen = Math.hypot(x2 - x1, z2 - z1);
      if (segLen < 0.4) continue;

      const ux = (x2 - x1) / segLen;
      const uz = (z2 - z1) / segLen;
      // Perpendicular vector
      const nx = -uz;
      const nz = ux;

      const step = sys === 'other' ? 8.8 : 5.4;
      const nSteps = Math.max(1, Math.floor(segLen / step));

      for (let s = 0; s < nSteps; s++) {
        const t = (s + 0.5) / nSteps;
        const bx = x1 + (x2 - x1) * t;
        const bz = z1 + (z2 - z1) * t;

        // Keep strictly within rendered regional terrain bounds
        if (bx < -3900 || bx > 3300 || bz < -4900 || bz > 1990) continue;
        if (isNearAnyRiverBridge(bx, bz, 3.8)) continue;

        const distToMouth = Math.hypot(bx - mouthX, bz - mouthZ);
        const shoreInfo = sampleCoastalSignedInfo(bx, bz);
        const isTidalEstuary =
          distToMouth < (sys === 'davao' ? 95 : 135) || shoreInfo.shoreSigned < 28;

        // Probe both sides of the polygon edge to find the onshore bank side vs water side
        for (const sign of [-1, 1]) {
          if (isTidalEstuary) {
            // Estuarine & tidal mangrove belt right at the intertidal bank & mudflat margin
            for (let band = 0; band < 2; band++) {
              const off = (0.35 + band * 1.55 + rand() * 0.7) * sign;
              const mx = bx + nx * off;
              const mz = bz + nz * off;
              const rInfo = sampleRiverChannelInfo(mx, mz, 1.0);
              // Mangroves thrive from shallow intertidal margin (signedBankDist <= 0.75) onto low muddy banks (-2.8..0.75)
              if (rInfo.signedBankDist > 0.75 || rInfo.signedBankDist < -3.2) continue;
              if (rInfo.geodWaterElevM > 4.2) continue;
              if (shoreInfo.shoreSigned < -1.2) continue;
              if (!checkOccClear(occ, mx, mz, 3, 0)) continue; // Clear of buildings(1) & roads(2)
              // In dense Downtown Davao (Bolton–Bankerohan urban seawall), keep only natural lower Bucana/estuary pockets
              if (sys === 'davao' && mz < 195 && checkOccClear(occ, mx, mz, 8, 1) === false && rand() > 0.28) {
                continue;
              }
              if (minDistanceToMarineFleetRoute(mx, mz) < 4.5) continue;

              const mk = cellKey(mx, mz, 2.2);
              if (usedMangroveCells.has(mk)) continue;
              usedMangroveCells.add(mk);

              mangroves.push({
                x: mx,
                z: mz,
                scale: 1.02 + rand() * 0.48,
                rotY: rand() * Math.PI * 2,
                tint: mangroveTints[Math.floor(rand() * mangroveTints.length)],
                riverSystem: sys,
                inEstuary: true,
              });
              markOccCells(occ, mx, mz, 4, 0);
            }
          } else {
            // Non-tidal inland reach: Lush Riparian Giant Bamboo Clumps lining riverbanks!
            const off = (1.15 + rand() * 1.65) * sign;
            const px = bx + nx * off;
            const pz = bz + nz * off;
            const rInfo = sampleRiverChannelInfo(px, pz, 1.0);
            // Must sit cleanly on dry onshore riverbank (-3.8 .. -0.55)
            if (rInfo.inRiverWater || rInfo.signedBankDist > -0.55 || rInfo.signedBankDist < -4.0) {
              continue;
            }
            const elev = sampleTerrainHeightMeters(px, pz, 1.0);
            if (elev < 1.8 || elev > 580) continue;
            if (!checkOccClear(occ, px, pz, 3, 0)) continue; // Never on roads or buildings
            if (isInsideDvoAerodrome(px, pz, 2.5)) continue;

            const bk = cellKey(px, pz, 4.4);
            if (usedBambooCells.has(bk)) continue;
            usedBambooCells.add(bk);

            bambooClumps.push({
              x: px,
              z: pz,
              scale: 1.08 + rand() * 0.45,
              rotY: rand() * Math.PI * 2,
              tint: bambooTints[Math.floor(rand() * bambooTints.length)],
              riverSystem: sys,
              inEstuary: false,
            });
            markOccCells(occ, px, pz, 4, 0);
          }
        }
      }
    }

    // Generate authentic River Point-Bar & Braided Channel Sandbars inside wide reaches
    if (sys !== 'other') {
      const spanX = rv.maxX - rv.minX;
      const spanZ = rv.maxZ - rv.minZ;
      const areaApprox = spanX * spanZ;
      const targetBars =
        sys === 'davao' ? 14 : areaApprox > 120000 ? 6 : areaApprox > 25000 ? 3 : 2;
      let placedForPoly = 0;

      for (let attempt = 0; attempt < targetBars * 28 && placedForPoly < targetBars; attempt++) {
        const pIdx = Math.floor(rand() * outerPts.length);
        const [bx, bz] = outerPts[pIdx];
        const [bx2, bz2] = outerPts[(pIdx + 1) % outerPts.length];
        if (bx < -3850 || bx > 3250 || bz < -4880 || bz > 1960) continue;
        if (isNearAnyRiverBridge(bx, bz, 6.5)) continue;

        const dx = bx2 - bx;
        const dz = bz2 - bz;
        const segL = Math.hypot(dx, dz);
        if (segL < 0.2) continue;
        const tangAngle = Math.atan2(-dz, dx);
        const perpX = -dz / segL;
        const perpZ = dx / segL;

        // Probe inward from bank by 1.2u..2.8u to find an inner point-bar shoal inside the water channel
        for (const sign of [-1, 1]) {
          const probeDist = 1.1 + rand() * 1.5;
          const sx = bx + perpX * probeDist * sign;
          const sz = bz + perpZ * probeDist * sign;
          const info = sampleRiverChannelInfo(sx, sz, 1.0);
          if (!info.inRiverWater || info.signedBankDist < 0.48) continue;
          if (minDistanceToMarineFleetRoute(sx, sz) < 6.0) continue;
          const tooCloseBar = sandbars.some(
            (b) => Math.hypot(b.cx - sx, b.cz - sz) < 11.5
          );
          if (tooCloseBar) continue;

          const maxMinor = Math.min(2.9, info.signedBankDist * 0.82);
          const rx = Math.max(2.3, maxMinor * (2.25 + rand() * 1.35));
          const rz = Math.max(0.85, maxMinor * (0.76 + rand() * 0.24));

          // Verify all 4 cardinal tips of the lenticular bar stay inside river water
          const cosR = Math.cos(tangAngle);
          const sinR = Math.sin(tangAngle);
          const tip1 = sampleRiverChannelInfo(sx + cosR * rx * 0.85, sz - sinR * rx * 0.85, 1.0);
          const tip2 = sampleRiverChannelInfo(sx - cosR * rx * 0.85, sz + sinR * rx * 0.85, 1.0);
          if (!tip1.inRiverWater || !tip2.inRiverWater) continue;

          sandbars.push({
            cx: sx,
            cz: sz,
            rx,
            rz,
            rotY: tangAngle,
            crownMeters: 0.95 + rand() * 0.45,
            riverSystem: sys,
          });
          placedForPoly++;
          break;
        }
      }
    }
  }

  // Coastal Bayhead Mangrove Forest Belts around the 5 Estuary Deltas
  // (Especially Madaum–Hijo Bayhead, Tuganay–Carmen–Tagum mudflats, Lasang mouth & Bucana/Punta Dumalag)
  const coastalEstuaryBelts: ReadonlyArray<{
    sys: NamedRiverSystemId;
    cx: number;
    cz: number;
    rx: number;
    rz: number;
    tries: number;
  }> = [
    { sys: 'hijo', cx: 2595, cz: -3155, rx: 145, rz: 95, tries: 420 },
    { sys: 'madaum', cx: 2315, cz: -3245, rx: 135, rz: 85, tries: 420 },
    { sys: 'tuganay', cx: 1465, cz: -2755, rx: 185, rz: 145, tries: 460 },
    { sys: 'lasang', cx: 725, cz: -2062, rx: 85, rz: 75, tries: 260 },
    { sys: 'davao', cx: -88, cz: 298, rx: 65, rz: 45, tries: 180 },
  ];

  for (const belt of coastalEstuaryBelts) {
    for (let i = 0; i < belt.tries; i++) {
      const mx = belt.cx + (rand() * 2 - 1) * belt.rx;
      const mz = belt.cz + (rand() * 2 - 1) * belt.rz;
      if (samalIslandMask(mx, mz) > -5) continue;
      if (isNearAnyRiverBridge(mx, mz, 4.5)) continue;
      const { shoreSigned } = sampleCoastalSignedInfo(mx, mz);
      // Intertidal coastal fringe (-0.85u shallow flat to +3.4u coastal swamp)
      if (shoreSigned < -0.85 || shoreSigned > 3.4) continue;
      const elev = sampleTerrainHeightMeters(mx, mz, 1.0);
      if (elev > 3.6 || elev < -1.2) continue;
      if (!checkOccClear(occ, mx, mz, 3, 0)) continue;
      if (minDistanceToMarineFleetRoute(mx, mz) < 5.0) continue;

      const mk = cellKey(mx, mz, 1.9);
      if (usedMangroveCells.has(mk)) continue;
      usedMangroveCells.add(mk);

      mangroves.push({
        x: mx,
        z: mz,
        scale: 0.88 + rand() * 0.44,
        rotY: rand() * Math.PI * 2,
        tint: mangroveTints[Math.floor(rand() * mangroveTints.length)],
        riverSystem: belt.sys,
        inEstuary: true,
      });
      markOccCells(occ, mx, mz, 4, 0);
    }
  }

  // -------------------------------------------------------------------------
  // C. EXPOSED CORALLINE LIMESTONE CLIFFS & COVE ROCK FORMATIONS
  //    (Northern Samal & Talikud Island)
  // -------------------------------------------------------------------------
  const limestoneTints = [0xdcd3bc, 0xd0c6ad, 0xe4dcc8, 0xc6bca2, 0xd6ccb4];
  const islands = SUPPLEMENT_DATA.islands;

  // Inspect coastline rings for:
  //   - Island 0 (Main Samal, Northern Samal headlands z <= -560)
  //   - Island 2 & 4 (Big & Little Ligid coralline islands off Northern East Samal)
  //   - Island 1 (Talikud Island z: 1229..1937)
  const targetIslandIndices = [0, 1, 2, 4];

  for (const islIdx of targetIslandIndices) {
    const isl = islands[islIdx];
    if (!isl) continue;
    const pts = isl.pts;
    const nPts = pts.length;

    for (let i = 0; i < nPts; i++) {
      const [x1, z1] = pts[i];
      const [x2, z2] = pts[(i + 1) % nPts];
      const mx = (x1 + x2) * 0.5;
      const mz = (z1 + z2) * 0.5;

      // Restrict Island 0 to Northern Samal (San Agustin, Bassa Pt, Camudmud, Canibad, Tagpopongan: z <= -560)
      const isTalikud = islIdx === 1;
      if (islIdx === 0 && mz > -560) continue;

      const zone: KarstCoastZoneId = isTalikud ? 'talikud' : 'north-samal';
      if (isNearIslandLanding(mx, mz)) continue;

      const segLen = Math.hypot(x2 - x1, z2 - z1);
      if (segLen < 0.6) continue;

      const ux = (x2 - x1) / segLen;
      const uz = (z2 - z1) / segLen;
      // Determine outward (seaward) normal by testing sampleCoastalSignedInfo
      let seaNx = -uz;
      let seaNz = ux;
      if (
        sampleCoastalSignedInfo(mx + seaNx * 1.5, mz + seaNz * 1.5).shoreSigned >
        sampleCoastalSignedInfo(mx - seaNx * 1.5, mz - seaNz * 1.5).shoreSigned
      ) {
        seaNx = -seaNx;
        seaNz = -seaNz;
      }

      // Check onshore limestone plateau height ~80m inland from shoreline
      const inlandX = mx - seaNx * 8.0;
      const inlandZ = mz - seaNz * 8.0;
      const bluffElevM = sampleTerrainHeightMeters(inlandX, inlandZ, 1.0);
      const patchNoise = fbm2D(mx * 0.035 + 4.2, mz * 0.035 - 6.1, 2);

      // Place stratified Coralline Limestone Cliff Escarpments strictly along upland-backed rocky headlands
      // on main Northern Samal (islIdx === 0) and Talikud Island (islIdx === 1)!
      if ((islIdx === 0 || islIdx === 1) && bluffElevM >= 5.5 && patchNoise > 0.47) {
        const stepUnits = 1.55;
        const steps = Math.max(1, Math.floor(segLen / stepUnits));
        for (let s = 0; s < steps; s++) {
          const f = (s + 0.5) / steps;
          const sx = x1 + (x2 - x1) * f - seaNx * 1.05;
          const sz = z1 + (z2 - z1) * f - seaNz * 1.05;

          // Verify center, both tangent shoulders, and inland backing sit on solid island land (never jutting past spits!)
          const cCenter = sampleCoastalSignedInfo(sx, sz);
          const cLeft = sampleCoastalSignedInfo(sx - ux * 1.6, sz - uz * 1.6);
          const cRight = sampleCoastalSignedInfo(sx + ux * 1.6, sz + uz * 1.6);
          const cBack = sampleCoastalSignedInfo(sx - seaNx * 3.0, sz - seaNz * 3.0);
          if (
            !cCenter.isSamal ||
            cCenter.shoreSigned < -0.15 ||
            cLeft.shoreSigned < -0.25 ||
            cRight.shoreSigned < -0.25 ||
            cBack.shoreSigned < 1.25
          ) {
            continue;
          }

          if (!checkOccClear(occ, sx, sz, 3, 0)) continue; // Clear of coastal buildings & roads
          if (minDistanceToMarineFleetRoute(sx, sz) < 4.5) continue;

          const faceSeaRotY = Math.atan2(seaNx, seaNz);
          const localPlateauElev = sampleTerrainHeightMeters(
            sx - seaNx * 7.5,
            sz - seaNz * 7.5,
            1.0
          );
          if (localPlateauElev < 4.5) continue;
          const scaleY = clamp(0.78 + localPlateauElev * 0.028, 0.78, 1.95);

          limestoneCliffs.push({
            x: sx,
            z: sz,
            scale: 1.22 + rand() * 0.46,
            scaleY,
            rotY: faceSeaRotY + (rand() - 0.5) * 0.34,
            tint: limestoneTints[Math.floor(rand() * limestoneTints.length)],
            zone,
          });
        }
      }

      // Place Sculpted Mushroom Karst Sea Stacks & Cove Rock Formations in shallow turquoise coves
      if (hash2D(i * 13 + islIdx * 31, Math.round(mz)) < 0.42) {
        const offshoreDist = 1.15 + rand() * 2.25; // 11.5m .. 34m offshore on reef shelf
        const rx = mx + seaNx * offshoreDist + (rand() - 0.5) * 1.1;
        const rz = mz + seaNz * offshoreDist + (rand() - 0.5) * 1.1;
        const cInfo = sampleCoastalSignedInfo(rx, rz);
        if (
          cInfo.isSamal &&
          cInfo.shoreSigned <= -0.75 &&
          cInfo.shoreSigned >= -3.8 &&
          !isNearIslandLanding(rx, rz) &&
          minDistanceToMarineFleetRoute(rx, rz) >= 5.2
        ) {
          const tooCloseStack = coveKarstStacks.some(
            (st) => Math.hypot(st.x - rx, st.z - rz) < 3.4
          );
          if (!tooCloseStack) {
            coveKarstStacks.push({
              x: rx,
              z: rz,
              scale: 0.76 + rand() * 0.62,
              rotY: rand() * Math.PI * 2,
              tint: limestoneTints[Math.floor(rand() * limestoneTints.length)],
              zone,
            });
          }
        }
      }
    }
  }

  // -------------------------------------------------------------------------
  // D. ALTITUDE-GRADED HIGHLAND BIOMES (CALINAN -> MALAGOS -> MT. APO SUMMIT)
  //    Spanning the full western volcanic cordillera x: -3935..-1220, z: -2350..1995
  // -------------------------------------------------------------------------
  const orchardTints = [0x438738, 0x509641, 0x3a7931, 0x5ba048];
  const pineTints = [0x327550, 0x3d845c, 0x2a6846, 0x489066, 0x377d56];
  const scrubTints = [0x5e783d, 0x6d8645, 0x526b35, 0x78904d];
  const boulderTints = [0x464442, 0x5d5953, 0x383635, 0x6e685e, 0x857b56];

  // 1) Calinan & Malagos Structured Tropical Fruit Orchards (Durian, Cacao, Lanzones: 135m – 660m)
  for (let i = 0; i < 2400; i++) {
    const ox = -2650 + rand() * 1420; // -2650 .. -1230 (Calinan, Baguio Dist, Malagos, Sibulan)
    const oz = -2050 + rand() * 2750; // -2050 .. +700
    const elev = sampleTerrainHeightMeters(ox, oz, 1.0);
    if (elev < 135 || elev >= 675) continue;
    const slope = estimateSlopeAt(ox, oz);
    if (slope > 0.22) continue;

    // Snap into gentle orchard rows on flatter volcanic terraces
    const sx = slope < 0.11 ? Math.round(ox / 3.5) * 3.5 + (rand() - 0.5) * 0.45 : ox;
    const sz = slope < 0.11 ? Math.round(oz / 3.5) * 3.5 + (rand() - 0.5) * 0.45 : oz;

    // Keep Calinan town proper & Malagos resort compounds clear
    if (Math.hypot(sx + 1780, sz + 1340) < 115 && !checkOccClear(occ, sx, sz, 15, 0)) continue;
    if (Math.hypot(sx + 2182, sz + 1236) < 12 || Math.hypot(sx + 2068, sz + 1222) < 13) continue;
    if (!checkOccClear(occ, sx, sz, 7, 0) || isInsideAnyRiverWater(sx, sz, 1.4)) continue;

    foothillOrchards.push({
      x: sx,
      z: sz,
      scale: 0.8 + rand() * 0.34,
      rotY: rand() * Math.PI * 2,
      tint: orchardTints[Math.floor(rand() * orchardTints.length)],
      elevMeters: elev,
      band: 'foothill-orchard',
    });
    markOccCells(occ, sx, sz, 4, 0);
  }

  // 2) Montane Pine / Agathis Conifer Cloud Forest (680m – 2,180m)
  //    Climbing above Malagos across Mt. Talomo & Mt. Apo's vast western/southern slopes!
  for (let i = 0; i < 16500; i++) {
    const px = -3930 + rand() * 2380; // -3930 .. -1550
    const pz = -2250 + rand() * 4230; // -2250 .. +1980
    const elev = sampleTerrainHeightMeters(px, pz, 1.0);
    if (elev < 680 || elev > 2180) continue;
    const slope = estimateSlopeAt(px, pz);
    if (slope > 0.48) continue;

    // Natural timberline thinning above 1,850m & transition blend near 680m
    const lowerFade = smoothstep(680, 790, elev);
    const upperFade = 1 - smoothstep(1860, 2180, elev) * 0.68;
    const forestPatch = 0.48 + 0.52 * fbm2D(px * 0.012 + 5.1, pz * 0.012 - 3.7, 2);
    if (rand() > lowerFade * upperFade * forestPatch) continue;

    if (!checkOccClear(occ, px, pz, 7, 0) || isInsideAnyRiverWater(px, pz, 1.2)) continue;

    // Stately Mt. Apo Almaciga (*Agathis philippinensis*) & montane conifers (20–28m) tapering toward timberline (~13m)
    const altScale = 1.24 - smoothstep(1350, 2160, elev) * 0.44;
    montanePines.push({
      x: px,
      z: pz,
      scale: altScale * (0.85 + rand() * 0.28),
      rotY: rand() * Math.PI * 2,
      tint: pineTints[Math.floor(rand() * pineTints.length)],
      elevMeters: elev,
      band: 'montane-pine',
    });
    markOccCells(occ, px, pz, 4, 0);
  }

  // 3) Mt. Apo Subalpine Dwarf Scrub & Rocky Volcanic Summit Boulders (2,060m – 2,895m+)
  //    Concentrated across the upper cone & crater ridges around Peak (-3772, 948)!
  for (let i = 0; i < 9200; i++) {
    // Bias 68% of samples tightly around the Mt. Apo summit massif (x: -3945..-2850, z: -50..2005)
    const focusSummit = i < 6250;
    const vx = focusSummit
      ? -3940 + rand() * 1120
      : -3940 + rand() * 1750;
    const vz = focusSummit
      ? -80 + rand() * 2080
      : -1200 + rand() * 3200;

    const elev = sampleTerrainHeightMeters(vx, vz, 1.0);
    if (elev < 2060) continue;
    const slope = estimateSlopeAt(vx, vz);

    if (elev < 2580 && slope < 0.36 && rand() < 0.55) {
      subalpineScrubs.push({
        x: vx,
        z: vz,
        scale: (1.45 + rand() * 0.85) * (1.18 - smoothstep(2150, 2580, elev) * 0.45),
        rotY: rand() * Math.PI * 2,
        tint: scrubTints[Math.floor(rand() * scrubTints.length)],
        elevMeters: elev,
        band: 'subalpine-scrub',
      });
    } else if (elev >= 2150) {
      // Craggy Andesite/Basalt Summit Boulder Outcrops & Talus Tors!
      const summitWeight = smoothstep(2150, 2550, elev);
      if (rand() > 0.32 + summitWeight * 0.68) continue;
      const isSulfurVent = elev > 2630 && fbm2D(vx * 0.045, vz * 0.045, 2) > 0.56;
      const bTint = isSulfurVent
        ? 0x9c9154
        : boulderTints[Math.floor(rand() * (boulderTints.length - 1))];
      volcanicBoulders.push({
        x: vx,
        z: vz,
        scale: (1.55 + rand() * 1.35) * (0.95 + summitWeight * 0.55),
        rotY: rand() * Math.PI * 2,
        tint: bTint,
        elevMeters: elev,
        band: 'volcanic-summit',
      });
    }
  }

  return {
    bananaClusters,
    coconutWindbreaks,
    packinghouses,
    farmTracks,
    mangroves,
    bambooClumps,
    sandbars,
    limestoneCliffs,
    coveKarstStacks,
    foothillOrchards,
    montanePines,
    subalpineScrubs,
    volcanicBoulders,
  };
}

// ============================================================================
// 4. COMPOSITE 3–12 PART PROCEDURAL GEOMETRY BUILDERS
// ============================================================================

function mergeColoredGeos(
  parts: Array<{ geo: THREE.BufferGeometry; colorHex: number }>
): THREE.BufferGeometry {
  const nonIndexedParts: THREE.BufferGeometry[] = [];
  let totalVerts = 0;

  for (const p of parts) {
    const g = p.geo.index ? p.geo.toNonIndexed() : p.geo.clone();
    g.computeVertexNormals();
    const count = g.attributes.position.count;
    const col = new THREE.Color(p.colorHex);
    const colors = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      colors[i * 3] = col.r;
      colors[i * 3 + 1] = col.g;
      colors[i * 3 + 2] = col.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    nonIndexedParts.push(g);
    totalVerts += count;
    p.geo.dispose();
  }

  const pos = new Float32Array(totalVerts * 3);
  const norm = new Float32Array(totalVerts * 3);
  const cols = new Float32Array(totalVerts * 3);
  const uvs = new Float32Array(totalVerts * 2);

  let off = 0;
  for (const g of nonIndexedParts) {
    const pArr = g.attributes.position.array as Float32Array;
    const nArr = g.attributes.normal.array as Float32Array;
    const cArr = g.attributes.color.array as Float32Array;
    pos.set(pArr, off * 3);
    norm.set(nArr, off * 3);
    cols.set(cArr, off * 3);
    off += g.attributes.position.count;
    g.dispose();
  }

  for (let v = 0; v < totalVerts; v++) {
    const px = pos[v * 3];
    const py = pos[v * 3 + 1];
    const pz = pos[v * 3 + 2];
    const nx = norm[v * 3];
    const nz = norm[v * 3 + 2];
    const horiz = Math.abs(nx) > Math.abs(nz) ? pz : px;
    uvs[v * 2] = horiz * 0.44 + py * 0.06;
    uvs[v * 2 + 1] = (py + 0.58) * 0.72;
  }

  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(norm, 3));
  out.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  out.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  out.computeBoundingSphere();
  return out;
}

function mergePlainGeos(geos: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const parts = geos.map((geo) => ({ geo, colorHex: 0xffffff }));
  const merged = mergeColoredGeos(parts);
  merged.deleteAttribute('color');
  return merged;
}

function makeFloraMat4(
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
 * 4A. Composite Cavendish Banana Row Cluster (3 staggered mats along a row segment, ~4.8m tall):
 *     - Fleshy pseudostems with buried -2.2m root anchors + hanging blue-bagged banana bunches!
 *     - 6 curved arching tropical Musa paddle-fronds per mat mapped to botanical leaf cutouts.
 */
export function createCavendishBananaClusterGeometries(): {
  stemsAndBagsGeo: THREE.BufferGeometry;
  frondsGeo: THREE.BufferGeometry;
} {
  const stemParts: Array<{ geo: THREE.BufferGeometry; colorHex: number }> = [];
  const frondGeos: THREE.BufferGeometry[] = [];

  const matOffsets: ReadonlyArray<[number, number, number]> = [
    [-0.95, 0.04, 0.94],
    [0.0, -0.04, 1.04],
    [0.95, 0.03, 0.97],
  ];

  for (let m = 0; m < matOffsets.length; m++) {
    const [mx, mz, sc] = matOffsets[m];
    const h = 0.44 * sc; // ~4.4m realistic Cavendish banana pseudostem height

    const stem = new THREE.CylinderGeometry(0.028 * sc, 0.046 * sc, h + 0.22, 5);
    stem.translate(mx, (h - 0.22) * 0.5, mz);
    stemParts.push({ geo: stem, colorHex: 0x567334 });

    // Iconic Davao del Norte protective blue polyethylene-bagged banana bunch!
    const bag = new THREE.CylinderGeometry(0.038 * sc, 0.034 * sc, 0.18 * sc, 5);
    bag.translate(mx + (m === 0 ? -0.07 : m === 1 ? 0.07 : -0.06), h * 0.66, mz + 0.05);
    stemParts.push({ geo: bag, colorHex: 0x2482de });

    // 6 wide arching Musa fronds per mat
    const crownY = h * 0.94;
    for (let f = 0; f < 6; f++) {
      const ang = (f / 6) * Math.PI * 2 + m * 0.68;
      const isUpper = f % 2 === 0;
      frondGeos.push(
        createPinnatePalmFrondGeometry({
          length: (0.42 + (f % 3) * 0.04) * sc,
          width: 0.2 * sc,
          riseAngle: isUpper ? 0.48 : 0.18,
          droopAngle: isUpper ? 0.45 : 0.78,
          azimuth: ang,
          crownX: mx,
          crownY,
          crownZ: mz,
          roll: (f % 2 === 0 ? 1 : -1) * 0.05,
        })
      );
    }
  }

  return {
    stemsAndBagsGeo: mergeColoredGeos(stemParts),
    frondsGeo: mergeBotanicalGeos(frondGeos),
  };
}

/**
 * 4B. Composite 10-Part Mindanao Banana Packinghouse Compound (~36m x 22m):
 *     Includes graded foundation pad, open-sided turquoise washing-tank bay, enclosed crating/cold hall,
 *     blue corrugated tropical gable roof with ridge monitor, elevated cylindrical water tank tower,
 *     and steel overhead banana-bunch cableway ("tramline") entry gantry!
 */
export function createBananaPackinghouseGeometry(): THREE.BufferGeometry {
  const parts: Array<{ geo: THREE.BufferGeometry; colorHex: number }> = [];

  // 1. Graded concrete/gravel apron & deep skirt (-0.48u .. +0.08u)
  const pad = new THREE.BoxGeometry(3.8, 0.56, 2.4);
  pad.translate(0, -0.2, 0);
  parts.push({ geo: pad, colorHex: 0x8b867c });

  // 2. Raised concrete truck loading dock platform (+Z side)
  const dock = new THREE.BoxGeometry(2.1, 0.16, 0.48);
  dock.translate(0.65, 0.14, 0.96);
  parts.push({ geo: dock, colorHex: 0xa7a49c });

  // 3. Enclosed palletizing & cold-staging hall (East half)
  const hall = new THREE.BoxGeometry(1.85, 0.62, 1.68);
  hall.translate(0.72, 0.39, 0);
  parts.push({ geo: hall, colorHex: 0xebe8df });

  // 4. Roll-up truck bay doors on loading dock facade
  for (const dx of [0.28, 0.82, 1.28]) {
    const door = new THREE.BoxGeometry(0.32, 0.38, 0.05);
    door.translate(dx, 0.36, 0.83);
    parts.push({ geo: door, colorHex: 0x45505b });
  }

  // 5. Open-sided washing bay low splash walls & steel columns (West half)
  const splashWall = new THREE.BoxGeometry(1.55, 0.22, 1.58);
  splashWall.translate(-0.92, 0.19, 0);
  parts.push({ geo: splashWall, colorHex: 0xdad6cb });

  // 6. Twin turquoise-blue banana de-handing & flotation washing tanks!
  for (const tz of [-0.36, 0.36]) {
    const tank = new THREE.BoxGeometry(1.36, 0.12, 0.42);
    tank.translate(-0.92, 0.32, tz);
    parts.push({ geo: tank, colorHex: 0x2692b0 });
  }

  // Steel support columns along open washing pavilion
  for (const cx of [-1.62, -1.12, -0.62]) {
    for (const cz of [-0.74, 0.74]) {
      const col = new THREE.BoxGeometry(0.06, 0.64, 0.06);
      col.translate(cx, 0.4, cz);
      parts.push({ geo: col, colorHex: 0x626c75 });
    }
  }

  // 7. Signature Mindanao blue corrugated gable roof (2 pitched slopes)
  const roofLen = 3.56;
  const slopeW = 1.06;
  const pitch = 0.26;
  const roofN = new THREE.BoxGeometry(roofLen, 0.055, slopeW);
  roofN.rotateX(pitch);
  roofN.translate(-0.04, 0.82, -0.46);
  parts.push({ geo: roofN, colorHex: 0x1e6091 });

  const roofS = new THREE.BoxGeometry(roofLen, 0.055, slopeW);
  roofS.rotateX(-pitch);
  roofS.translate(-0.04, 0.82, 0.46);
  parts.push({ geo: roofS, colorHex: 0x226ba1 });

  // 8. Raised ridge ventilation monitor along roof spine
  const monitor = new THREE.BoxGeometry(2.75, 0.14, 0.34);
  monitor.translate(-0.04, 0.99, 0);
  parts.push({ geo: monitor, colorHex: 0x174c74 });

  // 9. Elevated steel water storage tank tower (NW corner for washing troughs)
  const towerLegs = new THREE.BoxGeometry(0.36, 0.86, 0.36);
  towerLegs.translate(-1.55, 0.5, -0.96);
  parts.push({ geo: towerLegs, colorHex: 0x566068 });

  const waterTank = new THREE.CylinderGeometry(0.24, 0.24, 0.42, 8);
  waterTank.translate(-1.55, 1.12, -0.96);
  parts.push({ geo: waterTank, colorHex: 0xc2ccd4 });

  // 10. Overhead Banana Cableway ("Tramline") entry gantry projecting into the field (-X)
  const railBeam = new THREE.BoxGeometry(1.35, 0.045, 0.08);
  railBeam.translate(-2.25, 0.56, 0);
  parts.push({ geo: railBeam, colorHex: 0x5c6873 });

  for (const gx of [-2.15, -2.82]) {
    const portalPostL = new THREE.BoxGeometry(0.05, 0.56, 0.05);
    portalPostL.translate(gx, 0.3, -0.18);
    const portalPostR = new THREE.BoxGeometry(0.05, 0.56, 0.05);
    portalPostR.translate(gx, 0.3, 0.18);
    const portalCross = new THREE.BoxGeometry(0.05, 0.05, 0.44);
    portalCross.translate(gx, 0.58, 0);
    parts.push(
      { geo: portalPostL, colorHex: 0x5c6873 },
      { geo: portalPostR, colorHex: 0x5c6873 },
      { geo: portalCross, colorHex: 0x5c6873 }
    );
  }

  return mergeColoredGeos(parts);
}

/**
 * 4C. Estuarine *Rhizophora* Mangrove Cluster (9 parts):
 *     Arching dark reddish-brown stilt/prop roots plunging to -3.8m into tidal mud/water
 *     + dense multi-dome salt-green glossy crown.
 */
export function createMangroveClusterGeometries(): {
  rootsGeo: THREE.BufferGeometry;
  crownGeo: THREE.BufferGeometry;
} {
  const rootGeos: THREE.BufferGeometry[] = [];
  const coreStem = new THREE.CylinderGeometry(0.06, 0.095, 0.78, 5);
  coreStem.translate(0, 0.04, 0); // -0.35 .. +0.43
  rootGeos.push(coreStem);

  // 6 outward-arching Rhizophora prop/stilt roots
  for (let i = 0; i < 6; i++) {
    const ang = (i / 6) * Math.PI * 2 + 0.25;
    const upperProp = new THREE.CylinderGeometry(0.024, 0.036, 0.46, 4);
    upperProp.rotateZ(-0.62);
    upperProp.translate(0.16, 0.22, 0);
    upperProp.rotateY(ang);

    const lowerStilt = new THREE.CylinderGeometry(0.028, 0.042, 0.54, 4);
    lowerStilt.rotateZ(-0.22);
    lowerStilt.translate(0.34, -0.12, 0); // plunges to y = -0.38 into mud/water!
    lowerStilt.rotateY(ang);

    rootGeos.push(upperProp, lowerStilt);
  }

  const crownCenter = new THREE.Vector3(0, 0.52, 0);
  const boughs: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 12; i++) {
    const isTop = i >= 7;
    const yaw = (i / (isTop ? 5 : 7)) * Math.PI * 2 + (isTop ? 0.38 : 0.12);
    const r = isTop ? 0.06 : 0.14;
    boughs.push(
      createCurvedLeafBoughGeometry({
        width: isTop ? 0.42 : 0.46,
        length: isTop ? 0.36 : 0.4,
        archHeight: 0.09,
        vFold: 0.035,
        quadrant: 'broadleaf',
        localMatrix: makeFloraMat4(
          Math.sin(yaw) * r,
          isTop ? 0.66 : 0.48,
          Math.cos(yaw) * r,
          yaw,
          isTop ? -0.26 : 0.12,
          (i % 2 === 0 ? 1 : -1) * 0.16
        ),
        crownCenter,
        upBias: 0.38,
      })
    );
  }

  return {
    rootsGeo: mergeBotanicalGeos(rootGeos),
    crownGeo: mergeBotanicalGeos(boughs),
  };
}

/**
 * 4D. Riparian *Bambusa blumeana* Giant Tropical Bamboo Clump (~11.5m = 1.15u):
 *     7 gracefully leaning golden-olive culms fanning from a tight rhizome base
 *     + 14 feathery cascading lance-leaf foliage sprays!
 */
export function createRiparianBambooGeometries(): {
  culmsGeo: THREE.BufferGeometry;
  plumesGeo: THREE.BufferGeometry;
} {
  const culmGeos: THREE.BufferGeometry[] = [];
  const plumeGeos: THREE.BufferGeometry[] = [];
  const crownCenter = new THREE.Vector3(0, 0.78, 0);

  const rhizome = new THREE.CylinderGeometry(0.11, 0.16, 0.36, 6);
  rhizome.translate(0, -0.14, 0); // -0.32 .. +0.04
  culmGeos.push(rhizome);

  for (let i = 0; i < 7; i++) {
    const ang = (i / 7) * Math.PI * 2 + (i % 2) * 0.18;
    const lean = i === 0 ? 0.08 : 0.2 + (i % 3) * 0.07;
    const h1 = 0.62 + (i % 2) * 0.08;
    const h2 = 0.48 + (i % 3) * 0.05;

    const c1 = new THREE.CylinderGeometry(0.018, 0.026, h1, 5);
    c1.rotateX(lean);
    const midZ1 = Math.sin(lean) * h1 * 0.5 + 0.04;
    const midY1 = Math.cos(lean) * h1 * 0.5;
    c1.translate(0, midY1, midZ1);
    c1.rotateY(ang);
    culmGeos.push(c1);

    const lean2 = lean + 0.26;
    const topZ1 = Math.sin(lean) * h1 + 0.04;
    const topY1 = Math.cos(lean) * h1;
    const c2 = new THREE.CylinderGeometry(0.009, 0.018, h2, 5);
    c2.rotateX(lean2);
    const midZ2 = topZ1 + Math.sin(lean2) * h2 * 0.5;
    const midY2 = topY1 + Math.cos(lean2) * h2 * 0.5;
    c2.translate(0, midY2, midZ2);
    c2.rotateY(ang);
    culmGeos.push(c2);

    // Pair of feathery bamboo lance-leaf sprays along upper culm
    for (let p = 0; p < 2; p++) {
      const f = p === 0 ? 0.52 : 0.88;
      const pz = topZ1 + Math.sin(lean2) * h2 * f;
      const py = topY1 + Math.cos(lean2) * h2 * f;
      const worldX = Math.sin(ang) * pz;
      const worldZ = Math.cos(ang) * pz;
      plumeGeos.push(
        createCurvedLeafBoughGeometry({
          width: p === 0 ? 0.34 : 0.3,
          length: p === 0 ? 0.32 : 0.28,
          archHeight: 0.07,
          vFold: 0.03,
          quadrant: 'montaneBamboo',
          localMatrix: makeFloraMat4(
            worldX,
            py,
            worldZ,
            ang + (p === 0 ? 0.22 : -0.22),
            0.22,
            (p === 0 ? 1 : -1) * 0.2
          ),
          crownCenter,
          upBias: 0.36,
        })
      );
    }
  }

  return {
    culmsGeo: mergeBotanicalGeos(culmGeos),
    plumesGeo: mergeBotanicalGeos(plumeGeos),
  };
}

/**
 * 4E. Stratified Pleistocene Coralline Limestone Cliff Escarpment (Northern Samal & Talikud):
 *     Oriented with +Z facing seaward: dark wet intertidal base, undercut wave-cut tidal notch,
 *     stepped pale-cream / warm-ivory coral limestone strata ledges, and crowning coastal scrub!
 */
export function createCorallineLimestoneCliffGeometries(): {
  cliffGeo: THREE.BufferGeometry;
  capScrubGeo: THREE.BufferGeometry;
} {
  const parts: Array<{ geo: THREE.BufferGeometry; colorHex: number }> = [];

  // 1. Deep submarine / intertidal dark algal base (-0.52u .. +0.06u)
  const basePedestal = new THREE.BoxGeometry(2.65, 0.58, 1.45);
  basePedestal.translate(0, -0.23, -0.05);
  parts.push({ geo: basePedestal, colorHex: 0x5c5b50 });

  // 2. Recessed wave-cut tidal notch waist (+0.04u .. +0.26u, set back -0.22u from cliff overhang!)
  const notchWaist = new THREE.BoxGeometry(2.48, 0.24, 1.15);
  notchWaist.translate(0, 0.15, -0.22);
  parts.push({ geo: notchWaist, colorHex: 0x7d7868 });

  // 3. Overhanging lower coralline limestone stratum (+0.25u .. +0.58u)
  const stratum1 = new THREE.DodecahedronGeometry(0.86, 0);
  stratum1.scale(1.58, 0.26, 0.88);
  stratum1.translate(-0.12, 0.42, 0.02);
  parts.push({ geo: stratum1, colorHex: 0xe6dfd0 });

  const stratum1R = new THREE.IcosahedronGeometry(0.76, 0);
  stratum1R.scale(1.22, 0.25, 0.84);
  stratum1R.translate(0.68, 0.4, -0.04);
  parts.push({ geo: stratum1R, colorHex: 0xdcd3be });

  // 4. Middle weathered buff-ivory limestone bench (+0.54u .. +0.92u)
  const stratum2 = new THREE.DodecahedronGeometry(0.82, 0);
  stratum2.rotateY(0.35);
  stratum2.scale(1.52, 0.28, 0.82);
  stratum2.translate(0.08, 0.72, -0.14);
  parts.push({ geo: stratum2, colorHex: 0xf1ebdd });

  // 5. Upper karst crag & fluted limestone brow (+0.86u .. +1.24u)
  const stratum3 = new THREE.IcosahedronGeometry(0.74, 0);
  stratum3.rotateY(-0.4);
  stratum3.scale(1.48, 0.26, 0.78);
  stratum3.translate(-0.06, 1.02, -0.26);
  parts.push({ geo: stratum3, colorHex: 0xe3dac6 });

  // 6. Vertical grey-weathered karst buttress ribs
  for (const bx of [-0.78, 0.62]) {
    const rib = new THREE.DodecahedronGeometry(0.42, 0);
    rib.scale(0.68, 1.25, 0.72);
    rib.translate(bx, 0.66, -0.08);
    parts.push({ geo: rib, colorHex: 0xc8bfaa });
  }

  // Crowning coastal pandan / limestone cliff broadleaf scrub sprays
  const cliffScrubCenter = new THREE.Vector3(0, 1.18, -0.3);
  const scrubSprays: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 6; i++) {
    const yaw = (i / 6) * Math.PI * 2 + 0.2;
    const cx = i < 3 ? -0.26 : 0.4;
    scrubSprays.push(
      createCurvedLeafBoughGeometry({
        width: 0.44,
        length: 0.36,
        archHeight: 0.08,
        vFold: 0.03,
        quadrant: 'broadleaf',
        localMatrix: makeFloraMat4(cx, 1.16, -0.3, yaw, -0.1, (i % 2 === 0 ? 1 : -1) * 0.15),
        crownCenter: cliffScrubCenter,
        upBias: 0.45,
      })
    );
  }

  return {
    cliffGeo: mergeColoredGeos(parts),
    capScrubGeo: mergeBotanicalGeos(scrubSprays),
  };
}

/**
 * 4F. Mushroom-Shaped Coralline Karst Cove Sea Stack / Rock Islet (7 parts):
 *     Submerged coral-reef pedestal -> narrow wave-notched intertidal neck ->
 *     bulbous overhanging pitted cream-limestone caprock + emerald coastal scrub crown!
 */
export function createCoveKarstSeaStackGeometry(): THREE.BufferGeometry {
  const parts: Array<{ geo: THREE.BufferGeometry; colorHex: number }> = [];

  // 1. Flared submerged reef base (-0.55u .. +0.04u)
  const reefFoot = new THREE.CylinderGeometry(0.56, 0.88, 0.6, 7);
  reefFoot.translate(0, -0.25, 0);
  parts.push({ geo: reefFoot, colorHex: 0x4b5c54 });

  // 2. Narrow undercut wave-notched tidal waist (+0.0u .. +0.24u)
  const neck = new THREE.CylinderGeometry(0.36, 0.44, 0.28, 6);
  neck.translate(0, 0.12, 0);
  parts.push({ geo: neck, colorHex: 0x6e6a5c });

  // 3. Overhanging mushroom coralline limestone caprock (+0.22u .. +0.76u)
  const capMain = new THREE.DodecahedronGeometry(0.68, 0);
  capMain.scale(1.22, 0.56, 1.12);
  capMain.translate(0, 0.48, 0);
  parts.push({ geo: capMain, colorHex: 0xebe3d0 });

  const capLobe = new THREE.IcosahedronGeometry(0.48, 0);
  capLobe.rotateY(0.7);
  capLobe.scale(1.15, 0.52, 1.05);
  capLobe.translate(0.38, 0.42, 0.18);
  parts.push({ geo: capLobe, colorHex: 0xdfd6c0 });

  // 4. Secondary satellite coral pinnacle rock beside the main stack
  const satNeck = new THREE.CylinderGeometry(0.18, 0.28, 0.52, 5);
  satNeck.translate(-0.68, -0.06, -0.26);
  parts.push({ geo: satNeck, colorHex: 0x656458 });

  const satCap = new THREE.DodecahedronGeometry(0.34, 0);
  satCap.scale(1.18, 0.62, 1.08);
  satCap.translate(-0.68, 0.26, -0.26);
  parts.push({ geo: satCap, colorHex: 0xe6decb });

  // 5. Lush salt-tolerant emerald crown tuft atop the mushroom stack
  const tuft1 = new THREE.IcosahedronGeometry(0.34, 0);
  tuft1.scale(1.28, 0.58, 1.18);
  tuft1.translate(0.04, 0.8, 0.02);
  parts.push({ geo: tuft1, colorHex: 0x265e2c });

  const tuft2 = new THREE.DodecahedronGeometry(0.24, 0);
  tuft2.scale(1.15, 0.52, 1.1);
  tuft2.translate(0.34, 0.68, 0.16);
  parts.push({ geo: tuft2, colorHex: 0x316c34 });

  return mergeColoredGeos(parts);
}

/**
 * 4G. Mt. Apo Almaciga (*Agathis philippinensis*) & Montane Conifer (~21.5m tall = 2.15u):
 *     Straight resinous reddish-gray trunk with deep -4.5m mountain-slope anchor
 *     + 5 tiered whorls of 20 textured conifer/Almaciga foliage bough fans!
 */
export function createMontanePineGeometries(): {
  trunkGeo: THREE.BufferGeometry;
  crownGeo: THREE.BufferGeometry;
} {
  const rootFlare = new THREE.ConeGeometry(0.14, 0.62, 6);
  rootFlare.translate(0, -0.14, 0); // -0.45 .. +0.17
  const shaft = new THREE.CylinderGeometry(0.024, 0.075, 2.02, 6);
  shaft.translate(0, 0.72, 0); // -0.29 .. +1.73

  const crownCenter = new THREE.Vector3(0, 1.38, 0);
  const boughs: THREE.BufferGeometry[] = [];
  const tierSpecs: ReadonlyArray<{ y: number; count: number; w: number; len: number; pitch: number; phase: number }> = [
    { y: 0.76, count: 5, w: 0.52, len: 0.52, pitch: 0.18, phase: 0.0 },
    { y: 1.08, count: 5, w: 0.46, len: 0.45, pitch: 0.08, phase: 0.62 },
    { y: 1.38, count: 4, w: 0.38, len: 0.38, pitch: -0.06, phase: 0.25 },
    { y: 1.66, count: 4, w: 0.3, len: 0.31, pitch: -0.22, phase: 0.95 },
    { y: 1.9, count: 3, w: 0.22, len: 0.25, pitch: -0.52, phase: 0.4 },
  ];

  for (const ts of tierSpecs) {
    for (let i = 0; i < ts.count; i++) {
      const yaw = ts.phase + (i / ts.count) * Math.PI * 2;
      boughs.push(
        createCurvedLeafBoughGeometry({
          width: ts.w,
          length: ts.len,
          archHeight: 0.07,
          vFold: 0.03,
          quadrant: 'montaneBamboo',
          localMatrix: makeFloraMat4(
            Math.sin(yaw) * 0.03,
            ts.y,
            Math.cos(yaw) * 0.03,
            yaw,
            ts.pitch,
            (i % 2 === 0 ? 1 : -1) * 0.1
          ),
          crownCenter,
          upBias: 0.38,
        })
      );
    }
  }

  return {
    trunkGeo: mergeBotanicalGeos([rootFlare, shaft]),
    crownGeo: mergeBotanicalGeos(boughs),
  };
}

/**
 * 4H. Subalpine Dwarf Krummholz / Mt. Apo Heath Scrub (~2.4m wide cushion):
 */
export function createSubalpineScrubGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const rootPos = new THREE.CylinderGeometry(0.11, 0.16, 0.36, 5);
  rootPos.translate(0, -0.15, 0); // -0.33 .. +0.03
  const rUv = rootPos.attributes.uv as THREE.BufferAttribute | undefined;
  if (rUv) {
    for (let i = 0; i < rUv.count; i++) rUv.setXY(i, 0.75, 0.18);
  }
  parts.push(rootPos);

  const crownCenter = new THREE.Vector3(0, 0.08, 0);
  for (let i = 0; i < 6; i++) {
    const yaw = (i / 6) * Math.PI * 2 + 0.18;
    parts.push(
      createCurvedLeafBoughGeometry({
        width: 0.28,
        length: 0.24,
        archHeight: 0.055,
        vFold: 0.025,
        quadrant: 'montaneBamboo',
        localMatrix: makeFloraMat4(0, 0.06 + (i % 2) * 0.03, 0, yaw, -0.14, (i % 2 === 0 ? 1 : -1) * 0.16),
        crownCenter,
        upBias: 0.45,
      })
    );
  }

  return mergeBotanicalGeos(parts);
}

/**
 * 4I. Mt. Apo Angular Volcanic Andesite Boulder Outcrop / Talus Tor (7 parts):
 *     Deep -5.8m buried mountain root so 35-degree summit ridges never float!
 */
export function createVolcanicSummitBoulderGeometry(): THREE.BufferGeometry {
  const base = new THREE.CylinderGeometry(0.68, 0.92, 0.72, 6);
  base.translate(0, -0.26, 0); // -0.62 .. +0.10

  const cragMain = new THREE.DodecahedronGeometry(0.62, 0);
  cragMain.rotateZ(0.22);
  cragMain.scale(1.18, 0.95, 1.05);
  cragMain.translate(0, 0.34, 0);

  const cragSpire = new THREE.OctahedronGeometry(0.46, 0);
  cragSpire.rotateY(0.6);
  cragSpire.scale(0.88, 1.28, 0.84);
  cragSpire.translate(-0.18, 0.56, 0.08);

  const talusL = new THREE.DodecahedronGeometry(0.42, 0);
  talusL.rotateX(0.4);
  talusL.scale(1.15, 0.72, 0.96);
  talusL.translate(0.48, 0.16, -0.14);

  const talusR = new THREE.IcosahedronGeometry(0.36, 0);
  talusR.scale(1.08, 0.68, 1.12);
  talusR.translate(-0.46, 0.12, -0.22);

  const talusFront = new THREE.OctahedronGeometry(0.32, 0);
  talusFront.scale(1.12, 0.62, 0.95);
  talusFront.translate(0.14, 0.1, 0.44);

  return mergePlainGeos([base, cragMain, cragSpire, talusL, talusR, talusFront]);
}

// ============================================================================
// 5. DRAPED BUFFERGEOMETRY BUILDERS (FARM ACCESS TRACKS & RIVER SANDBARS)
// ============================================================================

export function buildFarmAccessTracksGeometry(
  tracks: ReadonlyArray<FarmTrackRibbonSpec>,
  exaggeration: number
): THREE.BufferGeometry {
  const pos: number[] = [];
  const norm: number[] = [];
  const col: number[] = [];
  const idx: number[] = [];

  const trackCoreCol = new THREE.Color(0x8e5c3a); // Warm compacted Mindanao laterite gravel
  const ditchEdgeCol = new THREE.Color(0x463928); // Dark moist drainage ditch shoulder

  for (let i = 0; i < tracks.length; i++) {
    const tr = tracks[i];
    const dx = tr.x2 - tr.x1;
    const dz = tr.z2 - tr.z1;
    const len = Math.hypot(dx, dz);
    if (len < 0.5) continue;

    const nx = -dz / len;
    const nz = dx / len;
    const steps = Math.max(2, Math.ceil(len / 4.2));
    const hw = tr.halfWidth;
    const ditchW = hw * 1.55;

    const baseV = pos.length / 3;
    for (let s = 0; s <= steps; s++) {
      const f = s / steps;
      const cx = tr.x1 + dx * f;
      const cz = tr.z1 + dz * f;

      // 4-vertex cross-section: outer ditch L -> crown L -> crown R -> outer ditch R
      const offsets = [-ditchW, -hw * 0.78, hw * 0.78, ditchW];
      const lifts = [0.016, 0.042, 0.042, 0.016];
      const colors = [ditchEdgeCol, trackCoreCol, trackCoreCol, ditchEdgeCol];

      for (let k = 0; k < 4; k++) {
        const vx = cx + nx * offsets[k];
        const vz = cz + nz * offsets[k];
        const vy = Math.max(0.12, sampleRenderedTerrainWorldY(vx, vz, exaggeration)) + lifts[k];
        pos.push(vx, vy, vz);
        norm.push(0, 1, 0);
        col.push(colors[k].r, colors[k].g, colors[k].b);
      }

      if (s < steps) {
        const r0 = baseV + s * 4;
        const r1 = r0 + 4;
        for (let q = 0; q < 3; q++) {
          const a = r0 + q;
          const b = r0 + q + 1;
          const c = r1 + q;
          const d = r1 + q + 1;
          idx.push(a, c, b, b, c, d);
        }
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  if (pos.length / 3 > 65535) {
    geo.setIndex(new THREE.Uint32BufferAttribute(idx, 1));
  } else {
    geo.setIndex(new THREE.Uint16BufferAttribute(idx, 1));
  }
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

export function buildRiverSandbarsGeometry(
  bars: ReadonlyArray<RiverSandbarSite>,
  exaggeration: number
): THREE.BufferGeometry {
  const pos: number[] = [];
  const norm: number[] = [];
  const col: number[] = [];
  const idx: number[] = [];

  const dryCrestCol = new THREE.Color(0xc2b089); // Sunlit alluvial sand/pebble crest
  const midSandCol = new THREE.Color(0x9e8d6b); // Moist river sand
  const wetRimCol = new THREE.Color(0x5d5645); // Submerged silty shoal rim

  const ringSegs = 14;

  for (let i = 0; i < bars.length; i++) {
    const b = bars[i];
    const cosR = Math.cos(b.rotY);
    const sinR = Math.sin(b.rotY);

    const centerRiver = sampleRiverChannelInfo(b.cx, b.cz, exaggeration);
    // Match cityBuilder's +0.035u river water mesh lift so dry sandbar crests emerge cleanly above water!
    const baseWaterY = Math.max(0.01, metersToWorldY(centerRiver.waterSurfaceM) + 0.036);
    const crestLiftY = metersToWorldY(b.crownMeters) + 0.045;

    const baseIdx = pos.length / 3;
    // Center crest vertex
    pos.push(b.cx, baseWaterY + crestLiftY, b.cz);
    norm.push(0, 1, 0);
    col.push(dryCrestCol.r, dryCrestCol.g, dryCrestCol.b);

    // Mid-ring (62% radius) + Outer wet shoal rim (100% radius)
    for (let ring = 0; ring < 2; ring++) {
      const rFrac = ring === 0 ? 0.62 : 1.0;
      const cRef = ring === 0 ? midSandCol : wetRimCol;

      for (let s = 0; s < ringSegs; s++) {
        const ang = (s / ringSegs) * Math.PI * 2;
        // Slight crescentic point-bar asymmetry
        const lx = Math.cos(ang) * b.rx * rFrac;
        const lz = (Math.sin(ang) + 0.14 * Math.cos(ang) * Math.cos(ang)) * b.rz * rFrac;
        const wx = b.cx + lx * cosR + lz * sinR;
        const wz = b.cz - lx * sinR + lz * cosR;

        const rSample = sampleRiverChannelInfo(wx, wz, exaggeration);
        const wY = rSample.riverId
          ? Math.max(0.01, metersToWorldY(rSample.waterSurfaceM) + 0.036)
          : baseWaterY;
        const y = ring === 0 ? wY + crestLiftY * 0.62 : wY - 0.008;

        pos.push(wx, y, wz);
        norm.push(0, 1, 0);
        col.push(cRef.r, cRef.g, cRef.b);
      }
    }

    // Center -> Mid-ring triangles
    for (let s = 0; s < ringSegs; s++) {
      const next = (s + 1) % ringSegs;
      idx.push(baseIdx, baseIdx + 1 + next, baseIdx + 1 + s);
    }
    // Mid-ring -> Outer-ring quads
    const midStart = baseIdx + 1;
    const outStart = baseIdx + 1 + ringSegs;
    for (let s = 0; s < ringSegs; s++) {
      const next = (s + 1) % ringSegs;
      const m0 = midStart + s;
      const m1 = midStart + next;
      const o0 = outStart + s;
      const o1 = outStart + next;
      idx.push(m0, m1, o0, m1, o1, o0);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  if (pos.length / 3 > 65535) {
    geo.setIndex(new THREE.Uint32BufferAttribute(idx, 1));
  } else {
    geo.setIndex(new THREE.Uint16BufferAttribute(idx, 1));
  }
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

// ============================================================================
// 6. FULL THREE.JS NATURAL & AGRICULTURAL LANDSCAPE SYSTEM
// ============================================================================

function bindCloudShadowToMaterial(
  mat: THREE.MeshStandardMaterial,
  envUniforms: NaturalLandscapeEnvUniforms,
  cacheTag: string
): void {
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uEnvTime = envUniforms.uEnvTime;
    shader.uniforms.uCloudShadowStrength = envUniforms.uCloudShadowStrength;
    shader.uniforms.uCloudShadowSunDir = envUniforms.uSunDir;
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec3 vNatWorldPos;`
      )
      .replace(
        '#include <project_vertex>',
        `vec4 natWorldPos = vec4(transformed, 1.0);
#ifdef USE_INSTANCING
  natWorldPos = instanceMatrix * natWorldPos;
#endif
natWorldPos = modelMatrix * natWorldPos;
vNatWorldPos = natWorldPos.xyz;
#include <project_vertex>`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec3 vNatWorldPos;
${GLSL_SUN_PROJECTED_CLOUD_SHADOW_PARS}`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
diffuseColor.rgb = applyCloudShadowTint3D(diffuseColor.rgb, vNatWorldPos);`
      );
  };
  mat.customProgramCacheKey = () => `davao-nat-cloud-${cacheTag}-v2`;
}

export function createNaturalLandscapesSystem(options: {
  occ: OccupancyGridView;
  atlas?: CityTextureAtlas;
  envUniforms: NaturalLandscapeEnvUniforms;
  initialExaggeration: number;
  isSoftwareGl: boolean;
}): NaturalLandscapesSystem {
  const { occ, atlas, envUniforms, initialExaggeration, isSoftwareGl } = options;
  const group = new THREE.Group();
  group.name = 'davao-natural-landscapes';

  const disposables: Array<{ dispose: () => void }> = [];
  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  const plan = generateNaturalLandscapePlan(occ);

  // Shared PBR Materials across natural & agricultural assets
  const vertexColoredMatteMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      roughness: 0.88,
      metalness: 0.03,
    })
  );
  bindCloudShadowToMaterial(vertexColoredMatteMat, envUniforms, 'vcol-matte');

  const karstLimestoneMat = atlas
    ? track(
        new THREE.MeshStandardMaterial({
          color: 0xffffff,
          map: atlas.karstLimestoneMap,
          normalMap: atlas.karstLimestoneNormalMap,
          normalScale: new THREE.Vector2(1.22, 1.22),
          roughnessMap: atlas.karstLimestoneRoughnessMap,
          vertexColors: true,
          roughness: 0.92,
          metalness: 0.03,
          envMapIntensity: 0.36,
        })
      )
    : vertexColoredMatteMat;
  if (atlas) {
    bindCloudShadowToMaterial(karstLimestoneMat, envUniforms, 'karst-limestone-v2');
  }

  const packinghouseMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      roughness: 0.68,
      metalness: 0.16,
    })
  );
  bindCloudShadowToMaterial(packinghouseMat, envUniforms, 'packinghouse');

  const botanicalTex = createBotanicalTextures(4);
  track(botanicalTex.foliageMap);
  track(botanicalTex.foliageBump);
  track(botanicalTex.hardwoodBarkMap);
  track(botanicalTex.hardwoodBarkBump);
  track(botanicalTex.palmBarkMap);
  track(botanicalTex.palmBarkBump);

  const foliageInstanceMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: botanicalTex.foliageMap,
      bumpMap: botanicalTex.foliageBump,
      bumpScale: 0.06,
      alphaTest: 0.38,
      side: THREE.DoubleSide,
      roughness: 0.78,
      metalness: 0.02,
    })
  );
  bindCloudShadowToMaterial(foliageInstanceMat, envUniforms, 'foliage');

  const mangroveRootMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x7c5c46,
      map: botanicalTex.hardwoodBarkMap,
      bumpMap: botanicalTex.hardwoodBarkBump,
      bumpScale: 0.08,
      roughness: 0.9,
      metalness: 0.02,
    })
  );
  bindCloudShadowToMaterial(mangroveRootMat, envUniforms, 'mangrove-root');

  const bambooCulmMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x9eb054,
      map: botanicalTex.palmBarkMap,
      bumpMap: botanicalTex.palmBarkBump,
      bumpScale: 0.05,
      roughness: 0.58,
      metalness: 0.04,
    })
  );
  bindCloudShadowToMaterial(bambooCulmMat, envUniforms, 'bamboo-culm');

  const pineBarkMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x8f664d,
      map: botanicalTex.hardwoodBarkMap,
      bumpMap: botanicalTex.hardwoodBarkBump,
      bumpScale: 0.09,
      roughness: 0.9,
      metalness: 0.02,
    })
  );
  bindCloudShadowToMaterial(pineBarkMat, envUniforms, 'pine-bark');

  const rockInstanceMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.94,
      metalness: 0.03,
    })
  );
  bindCloudShadowToMaterial(rockInstanceMat, envUniforms, 'volcanic-rock');

  const trackRibbonMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      roughness: 0.95,
      metalness: 0.01,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    })
  );
  bindCloudShadowToMaterial(trackRibbonMat, envUniforms, 'farm-track');

  const sandbarMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      roughness: 0.9,
      metalness: 0.02,
      polygonOffset: true,
      polygonOffsetFactor: -5,
      polygonOffsetUnits: -5,
    })
  );
  bindCloudShadowToMaterial(sandbarMat, envUniforms, 'river-sandbar');

  // 1. Build Composite Geometries
  const bananaGeos = createCavendishBananaClusterGeometries();
  track(bananaGeos.stemsAndBagsGeo);
  track(bananaGeos.frondsGeo);

  const packinghouseGeo = track(createBananaPackinghouseGeometry());

  const mangroveGeos = createMangroveClusterGeometries();
  track(mangroveGeos.rootsGeo);
  track(mangroveGeos.crownGeo);

  const bambooGeos = createRiparianBambooGeometries();
  track(bambooGeos.culmsGeo);
  track(bambooGeos.plumesGeo);

  const cliffGeos = createCorallineLimestoneCliffGeometries();
  track(cliffGeos.cliffGeo);
  track(cliffGeos.capScrubGeo);

  const karstStackGeo = track(createCoveKarstSeaStackGeometry());

  const pineGeos = createMontanePineGeometries();
  track(pineGeos.trunkGeo);
  track(pineGeos.crownGeo);

  const subalpineScrubGeo = track(createSubalpineScrubGeometry());
  const volcanicBoulderGeo = track(createVolcanicSummitBoulderGeometry());

  // 2. Create Sectorized InstancedMeshes & Draped Meshes for O(1) Frustum & Distance Culling
  interface PairedFloraBatch<T extends OrientedPlacement> {
    stems: THREE.InstancedMesh;
    crowns: THREE.InstancedMesh;
    list: T[];
    maxDist: number;
    useWaterLevel?: boolean;
  }

  const makeInst = (
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    count: number,
    castShadow = true
  ) => {
    const inst = new THREE.InstancedMesh(geo, mat, Math.max(1, count));
    inst.count = count;
    inst.castShadow = !isSoftwareGl && castShadow;
    inst.receiveShadow = !isSoftwareGl;
    return inst;
  };

  const pairedVegetationBatches: Array<PairedFloraBatch<OrientedPlacement>> = [];

  const addSectorizedPair = <T extends OrientedPlacement>(
    items: T[],
    stemGeo: THREE.BufferGeometry,
    stemMat: THREE.Material,
    crownGeo: THREE.BufferGeometry,
    crownMat: THREE.Material,
    sectorKeyFn: (item: T) => number,
    sectorCount: number,
    maxDist: number,
    castStemShadow: boolean,
    useWaterLevel = false
  ) => {
    const buckets: T[][] = Array.from({ length: sectorCount }, () => []);
    for (let i = 0; i < items.length; i++) {
      const idx = clamp(sectorKeyFn(items[i]), 0, sectorCount - 1);
      buckets[idx].push(items[i]);
    }
    for (let s = 0; s < sectorCount; s++) {
      const list = buckets[s];
      if (list.length === 0) continue;
      const stems = makeInst(stemGeo, stemMat, list.length, castStemShadow);
      const crowns = makeInst(crownGeo, crownMat, list.length, true);
      group.add(stems, crowns);
      pairedVegetationBatches.push({
        stems,
        crowns,
        list,
        maxDist,
        useWaterLevel,
      });
    }
  };

  // Sectorize bananas into 12 compact northern corridor tiles (4 X cols x 3 Z rows)
  // so close-up plantation flights only vertex-shade ~1,200 local clusters!
  addSectorizedPair(
    plan.bananaClusters,
    bananaGeos.stemsAndBagsGeo,
    vertexColoredMatteMat,
    bananaGeos.frondsGeo,
    foliageInstanceMat,
    (b) => {
      const colIdx = b.x < 750 ? 0 : b.x < 1350 ? 1 : b.x < 2050 ? 2 : 3;
      const rowIdx = b.z > -2550 ? 0 : b.z > -3300 ? 1 : 2;
      return rowIdx * 4 + colIdx;
    },
    12,
    820,
    false
  );

  // Sectorize estuarine mangroves into 5 delta buckets
  addSectorizedPair(
    plan.mangroves,
    mangroveGeos.rootsGeo,
    mangroveRootMat,
    mangroveGeos.crownGeo,
    foliageInstanceMat,
    (m) => (m.z > -500 ? 0 : m.x < 1050 ? 1 : m.x < 1950 ? 2 : m.x < 2450 ? 3 : 4),
    5,
    1650,
    true,
    true
  );

  // Sectorize riparian bamboo into 6 regional buckets
  addSectorizedPair(
    plan.bambooClumps,
    bambooGeos.culmsGeo,
    bambooCulmMat,
    bambooGeos.plumesGeo,
    foliageInstanceMat,
    (b) => (b.z > -1200 ? (b.x < -700 ? 0 : 1) : b.z > -3000 ? (b.x < 1100 ? 2 : 3) : b.x < 1700 ? 4 : 5),
    6,
    1350,
    true
  );

  // Sectorize highland montane pines into 4 western cordillera bands
  addSectorizedPair(
    plan.montanePines,
    pineGeos.trunkGeo,
    pineBarkMat,
    pineGeos.crownGeo,
    foliageInstanceMat,
    (p) => (p.z < -800 ? 0 : p.z < 200 ? 1 : p.z < 1050 ? 2 : 3),
    4,
    2950,
    true
  );

  const packinghouseInst = makeInst(
    packinghouseGeo,
    packinghouseMat,
    plan.packinghouses.length
  );

  const farmTracksMesh = new THREE.Mesh(
    buildFarmAccessTracksGeometry(plan.farmTracks, initialExaggeration),
    trackRibbonMat
  );
  farmTracksMesh.receiveShadow = !isSoftwareGl;

  const riverSandbarsMesh = new THREE.Mesh(
    buildRiverSandbarsGeometry(plan.sandbars, initialExaggeration),
    sandbarMat
  );
  riverSandbarsMesh.renderOrder = 3;
  riverSandbarsMesh.receiveShadow = !isSoftwareGl;

  const limestoneCliffsInst = makeInst(
    cliffGeos.cliffGeo,
    karstLimestoneMat,
    plan.limestoneCliffs.length
  );
  const limestoneScrubInst = makeInst(
    cliffGeos.capScrubGeo,
    foliageInstanceMat,
    plan.limestoneCliffs.length,
    false
  );

  const coveKarstStacksInst = makeInst(
    karstStackGeo,
    karstLimestoneMat,
    plan.coveKarstStacks.length
  );

  const subalpineScrubInst = makeInst(
    subalpineScrubGeo,
    foliageInstanceMat,
    plan.subalpineScrubs.length,
    false
  );
  const volcanicBouldersInst = makeInst(
    volcanicBoulderGeo,
    rockInstanceMat,
    plan.volcanicBoulders.length
  );

  group.add(
    farmTracksMesh,
    riverSandbarsMesh,
    packinghouseInst,
    limestoneCliffsInst,
    limestoneScrubInst,
    coveKarstStacksInst,
    subalpineScrubInst,
    volcanicBouldersInst
  );

  // 3. Populate / Update Instance Transforms for any Terrain Exaggeration
  const dummy = new THREE.Object3D();
  const col = new THREE.Color();
  let vegLayerVisible = true;
  let lastCamX = 20;
  let lastCamZ = -50;

  const populateAllInstances = (exaggeration: number) => {
    // Sectorized Paired Vegetation (Bananas, Mangroves, Bamboo, Montane Pines)
    for (let bIdx = 0; bIdx < pairedVegetationBatches.length; bIdx++) {
      const batch = pairedVegetationBatches[bIdx];
      const { stems, crowns, list, useWaterLevel } = batch;
      for (let i = 0; i < list.length; i++) {
        const item = list[i];
        const terrY = sampleRenderedTerrainWorldY(item.x, item.z, exaggeration);
        let y = Math.max(0.05, terrY);
        if (useWaterLevel) {
          const rInfo = sampleRiverChannelInfo(item.x, item.z, exaggeration);
          const waterY = rInfo.riverId ? metersToWorldY(rInfo.waterSurfaceM) : 0.0;
          y = Math.max(waterY, terrY, 0.0);
        }
        dummy.position.set(item.x, y, item.z);
        dummy.rotation.set(0, item.rotY, 0);
        dummy.scale.setScalar(item.scale);
        dummy.updateMatrix();
        stems.setMatrixAt(i, dummy.matrix);
        crowns.setMatrixAt(i, dummy.matrix);
        col.setHex(item.tint);
        crowns.setColorAt(i, col);
      }
      stems.instanceMatrix.needsUpdate = true;
      crowns.instanceMatrix.needsUpdate = true;
      if (crowns.instanceColor) crowns.instanceColor.needsUpdate = true;
      stems.computeBoundingSphere();
      crowns.computeBoundingSphere();
    }

    // Banana Packinghouses
    for (let i = 0; i < plan.packinghouses.length; i++) {
      const p = plan.packinghouses[i];
      const y = Math.max(0.14, sampleRenderedTerrainWorldY(p.x, p.z, exaggeration));
      dummy.position.set(p.x, y, p.z);
      dummy.rotation.set(0, p.rotY, 0);
      dummy.scale.setScalar(p.scale);
      dummy.updateMatrix();
      packinghouseInst.setMatrixAt(i, dummy.matrix);
    }
    packinghouseInst.instanceMatrix.needsUpdate = true;
    packinghouseInst.computeBoundingSphere();

    // Coralline Limestone Cliffs (anchored near sea level so wave-cut notch aligns with waterline!)
    const exFactor = clamp(0.75 + exaggeration * 0.25, 0.8, 1.55);
    for (let i = 0; i < plan.limestoneCliffs.length; i++) {
      const c = plan.limestoneCliffs[i];
      const terrY = sampleRenderedTerrainWorldY(c.x, c.z, exaggeration);
      const baseY = Math.max(0.0, Math.min(0.28, terrY * 0.35));
      dummy.position.set(c.x, baseY, c.z);
      dummy.rotation.set(0, c.rotY, 0);
      dummy.scale.set(c.scale, c.scaleY * exFactor, c.scale);
      dummy.updateMatrix();
      limestoneCliffsInst.setMatrixAt(i, dummy.matrix);
      limestoneScrubInst.setMatrixAt(i, dummy.matrix);
      col.setHex(c.tint);
      limestoneCliffsInst.setColorAt(i, col);
      col.setHex(0x4b9444);
      limestoneScrubInst.setColorAt(i, col);
    }
    limestoneCliffsInst.instanceMatrix.needsUpdate = true;
    limestoneScrubInst.instanceMatrix.needsUpdate = true;
    if (limestoneCliffsInst.instanceColor) limestoneCliffsInst.instanceColor.needsUpdate = true;
    if (limestoneScrubInst.instanceColor) limestoneScrubInst.instanceColor.needsUpdate = true;
    limestoneCliffsInst.computeBoundingSphere();
    limestoneScrubInst.computeBoundingSphere();

    // Cove Karst Sea Stacks (anchored cleanly at sea level y = 0)
    for (let i = 0; i < plan.coveKarstStacks.length; i++) {
      const st = plan.coveKarstStacks[i];
      dummy.position.set(st.x, 0.0, st.z);
      dummy.rotation.set(0, st.rotY, 0);
      dummy.scale.setScalar(st.scale);
      dummy.updateMatrix();
      coveKarstStacksInst.setMatrixAt(i, dummy.matrix);
    }
    coveKarstStacksInst.instanceMatrix.needsUpdate = true;
    coveKarstStacksInst.computeBoundingSphere();

    // Subalpine Scrub & Mt. Apo Volcanic Summit Boulders
    for (let i = 0; i < plan.subalpineScrubs.length; i++) {
      const s = plan.subalpineScrubs[i];
      const y = sampleRenderedTerrainWorldY(s.x, s.z, exaggeration);
      dummy.position.set(s.x, y, s.z);
      dummy.rotation.set(0, s.rotY, 0);
      dummy.scale.setScalar(s.scale);
      dummy.updateMatrix();
      subalpineScrubInst.setMatrixAt(i, dummy.matrix);
      col.setHex(s.tint);
      subalpineScrubInst.setColorAt(i, col);
    }
    subalpineScrubInst.instanceMatrix.needsUpdate = true;
    if (subalpineScrubInst.instanceColor) subalpineScrubInst.instanceColor.needsUpdate = true;
    subalpineScrubInst.computeBoundingSphere();

    for (let i = 0; i < plan.volcanicBoulders.length; i++) {
      const v = plan.volcanicBoulders[i];
      const y = sampleRenderedTerrainWorldY(v.x, v.z, exaggeration);
      dummy.position.set(v.x, y, v.z);
      dummy.rotation.set(v.rotY * 0.12, v.rotY, 0);
      dummy.scale.setScalar(v.scale);
      dummy.updateMatrix();
      volcanicBouldersInst.setMatrixAt(i, dummy.matrix);
      col.setHex(v.tint);
      volcanicBouldersInst.setColorAt(i, col);
    }
    volcanicBouldersInst.instanceMatrix.needsUpdate = true;
    if (volcanicBouldersInst.instanceColor) {
      volcanicBouldersInst.instanceColor.needsUpdate = true;
    }
    volcanicBouldersInst.computeBoundingSphere();
  };

  populateAllInstances(initialExaggeration);

  const updateDistanceCulling = (camX: number, camZ: number) => {
    lastCamX = camX;
    lastCamZ = camZ;
    for (let i = 0; i < pairedVegetationBatches.length; i++) {
      const b = pairedVegetationBatches[i];
      if (!vegLayerVisible) {
        b.stems.visible = false;
        b.crowns.visible = false;
        continue;
      }
      const bs = b.crowns.boundingSphere;
      const edgeDist = bs
        ? Math.max(0, Math.hypot(bs.center.x - camX, bs.center.z - camZ) - bs.radius)
        : 0;
      const inRange = edgeDist <= b.maxDist;
      b.stems.visible = inRange;
      b.crowns.visible = inRange;
    }
    if (!vegLayerVisible) {
      subalpineScrubInst.visible = false;
    } else {
      const bs = subalpineScrubInst.boundingSphere;
      const edgeDist = bs
        ? Math.max(0, Math.hypot(bs.center.x - camX, bs.center.z - camZ) - bs.radius)
        : 0;
      subalpineScrubInst.visible = edgeDist <= 2800;
    }
  };

  const updateExaggeration = (exaggeration: number) => {
    populateAllInstances(exaggeration);
    farmTracksMesh.geometry.dispose();
    farmTracksMesh.geometry = buildFarmAccessTracksGeometry(
      plan.farmTracks,
      exaggeration
    );
    riverSandbarsMesh.geometry.dispose();
    riverSandbarsMesh.geometry = buildRiverSandbarsGeometry(
      plan.sandbars,
      exaggeration
    );
    updateDistanceCulling(lastCamX, lastCamZ);
  };

  const setVisible = (
    buildingsVisible: boolean,
    roadsVisible: boolean,
    vegetationVisible: boolean
  ) => {
    vegLayerVisible = vegetationVisible;
    packinghouseInst.visible = buildingsVisible;
    farmTracksMesh.visible = roadsVisible;
    limestoneScrubInst.visible = vegetationVisible;
    updateDistanceCulling(lastCamX, lastCamZ);
  };

  const dispose = () => {
    farmTracksMesh.geometry.dispose();
    riverSandbarsMesh.geometry.dispose();
    for (const b of pairedVegetationBatches) {
      b.stems.dispose();
      b.crowns.dispose();
    }
    packinghouseInst.dispose();
    limestoneCliffsInst.dispose();
    limestoneScrubInst.dispose();
    coveKarstStacksInst.dispose();
    subalpineScrubInst.dispose();
    volcanicBouldersInst.dispose();
    for (const d of disposables) d.dispose();
  };

  return {
    group,
    plan,
    updateExaggeration,
    updateDistanceCulling,
    setVisible,
    dispose,
  };
}
