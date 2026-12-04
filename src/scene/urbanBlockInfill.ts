import overturePackedRaw from './data/overtureDavaoPacked.json';
import overtureNorthTagumRaw from './data/overtureNorthTagumPacked.json';
import { GLOBAL_ROAD_CLEARANCE_INDEX } from './davaoMapData';
import type {
  RealBuildingFootprint,
  RealBuildingStyle,
  RealRoadSegment,
} from './realGeometry';
import {
  createRoadClearanceIndex,
  isFootprintEncroachingRoad,
} from './timesBeachEsplanade';

export interface UrbanBlockInfillResult {
  extraRoads: RealRoadSegment[];
  extraBuildings: RealBuildingFootprint[];
}

interface OverturePackedDataset {
  source: string;
  rectCount: number;
  b64Rects: string;
  complexBuildings: RealBuildingFootprint[];
  extraRoads: RealRoadSegment[];
}

interface OvertureNorthTagumPackedDataset {
  source: string;
  offsetX: number;
  offsetZ: number;
  rectCount: number;
  b64Rects: string;
  complexBuildings: RealBuildingFootprint[];
  roads: RealRoadSegment[];
}

const OVERTURE_DATASET = overturePackedRaw as unknown as OverturePackedDataset;
const OVERTURE_NORTH_TAGUM =
  overtureNorthTagumRaw as unknown as OvertureNorthTagumPackedDataset;

const STYLE_LUT: readonly RealBuildingStyle[] = ['r', 'c', 'h', 'g'];

const COS_LUT = new Float64Array(256);
const SIN_LUT = new Float64Array(256);
for (let i = 0; i < 256; i++) {
  const ang = (i / 256) * Math.PI;
  COS_LUT[i] = Math.cos(ang);
  SIN_LUT[i] = Math.sin(ang);
}

/**
 * Filters out a mis-tagged unnamed OpenStreetMap polygon in Verdon Parc (Ecoland) where an editor
 * tagged the entire compound lot perimeter ([-177..-157, 240..260]) as an unnamed 90m (h=9) slab,
 * while preserving real named towers such as Martel Tower.
 */
export function isMisTaggedOsmSlab(b: RealBuildingFootprint): boolean {
  if (b.n) return false;
  if ((b.h ?? 0) < 7.0) return false;
  const p0 = b.p[0];
  if (!p0) return false;
  return p0[0] >= -182 && p0[0] <= -154 && p0[1] >= 238 && p0[1] <= 264;
}

function decodeBase64Bytes(b64: string): Uint8Array {
  if (typeof globalThis.atob === 'function') {
    const bin = globalThis.atob(b64);
    const len = bin.length;
    const out = new Uint8Array(len);
    for (let i = 0; i < len; i++) {
      out[i] = bin.charCodeAt(i);
    }
    return out;
  }

  const alphabet =
    'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  const lut = new Uint8Array(128);
  for (let i = 0; i < alphabet.length; i++) {
    lut[alphabet.charCodeAt(i)] = i;
  }
  const cleanLen = b64.endsWith('==')
    ? b64.length - 2
    : b64.endsWith('=')
      ? b64.length - 1
      : b64.length;
  const outLen = Math.floor((cleanLen * 3) / 4);
  const out = new Uint8Array(outLen);
  let o = 0;
  for (let i = 0; i < cleanLen; i += 4) {
    const a = lut[b64.charCodeAt(i)];
    const b = lut[b64.charCodeAt(i + 1)];
    const c = i + 2 < cleanLen ? lut[b64.charCodeAt(i + 2)] : 0;
    const d = i + 3 < cleanLen ? lut[b64.charCodeAt(i + 3)] : 0;
    const triple = (a << 18) | (b << 12) | (c << 6) | d;
    if (o < outLen) out[o++] = (triple >>> 16) & 0xff;
    if (o < outLen) out[o++] = (triple >>> 8) & 0xff;
    if (o < outLen) out[o++] = triple & 0xff;
  }
  return out;
}

function roundCoord2(v: number): number {
  return v >= 0
    ? Math.round(v * 100 + 1e-9) * 0.01
    : -Math.round(-v * 100 + 1e-9) * 0.01;
}

function makeOrientedRectRing(
  cx: number,
  cz: number,
  ux: number,
  uz: number,
  hw: number,
  hd: number
): Array<[number, number]> {
  const nx = -uz;
  const nz = ux;
  return [
    [roundCoord2(cx - ux * hw - nx * hd), roundCoord2(cz - uz * hw - nz * hd)],
    [roundCoord2(cx + ux * hw - nx * hd), roundCoord2(cz + uz * hw - nz * hd)],
    [roundCoord2(cx + ux * hw + nx * hd), roundCoord2(cz + uz * hw + nz * hd)],
    [roundCoord2(cx - ux * hw + nx * hd), roundCoord2(cz - uz * hw + nz * hd)],
  ];
}

let cachedOvertureResult: UrbanBlockInfillResult | null = null;

/**
 * Decodes real Overture Maps Foundation (2026-11-18.0) satellite-derived & OpenStreetMap-conflated
 * building footprints (~99,600 deduplicated footprints) and missing local/subdivision roads (~5,422
 * road segments) across Davao City, Samal Island, Toril, Mintal, Calinan, and Malagos so every block
 * renders authentic real-world footprints in Davao Vista 3D's signature architectural style.
 */
export function generateUrbanBlockInfill(): UrbanBlockInfillResult {
  if (cachedOvertureResult) {
    return cachedOvertureResult;
  }

  const isInternalHeroParkPath = (pts: Array<[number, number]>): boolean => {
    if (pts.length === 0) return false;
    let mx = 0;
    let mz = 0;
    for (let i = 0; i < pts.length; i++) {
      mx += pts[i][0];
      mz += pts[i][1];
    }
    mx /= pts.length;
    mz /= pts.length;
    // Exclude Overture park footpaths & internal parking aisles cutting across Christ the King Cathedral & Giant Rosary
    return mx >= 2153.2 && mx <= 2163.5 && mz >= -4083.2 && mz <= -4071.2;
  };
  const northLocalAndTertiaryRoads = OVERTURE_NORTH_TAGUM.roads.filter(
    (r) =>
      r.t !== 'trunk' &&
      r.t !== 'primary' &&
      r.t !== 'secondary' &&
      !(r.t === 'local' && isInternalHeroParkPath(r.p))
  );
  const extraRoads = [
    ...OVERTURE_DATASET.extraRoads,
    ...northLocalAndTertiaryRoads,
  ];
  const complexBuildings = OVERTURE_DATASET.complexBuildings;
  const northComplexBuildings = OVERTURE_NORTH_TAGUM.complexBuildings;
  const bytes = decodeBase64Bytes(OVERTURE_DATASET.b64Rects);
  const rectCount = Math.min(
    OVERTURE_DATASET.rectCount,
    Math.floor(bytes.length / 10)
  );
  const northBytes = decodeBase64Bytes(OVERTURE_NORTH_TAGUM.b64Rects);
  const northRectCount = Math.min(
    OVERTURE_NORTH_TAGUM.rectCount,
    Math.floor(northBytes.length / 10)
  );

  // Place Verdon Parc Resort Condominium mid-rise wings & clubhouse inside the Verdon Parc courtyard
  // adjacent to OSM's Martel Tower ([-162.8, 235]..[-156.8, 238.3])
  const verdonLocalRoads = extraRoads.filter((r) => {
    const p0 = r.p[0];
    return (
      p0 !== undefined &&
      p0[0] >= -195 &&
      p0[0] <= -145 &&
      p0[1] >= 225 &&
      p0[1] <= 270
    );
  });
  const verdonLocalRoadIndex = createRoadClearanceIndex(verdonLocalRoads);
  const verdonAngle = Math.atan2(-1.0, 0.56);
  const vUx = Math.cos(verdonAngle);
  const vUz = Math.sin(verdonAngle);
  const verdonSpecs = [
    { cx: -165.4, cz: 241.6, w: 2.35, d: 1.18, h: 3.05, n: 'Verdon Parc Belvedere Tower' },
    { cx: -162.6, cz: 247.8, w: 2.45, d: 1.18, h: 2.95, n: 'Verdon Parc Maurin Tower' },
    { cx: -170.8, cz: 253.0, w: 2.35, d: 1.18, h: 2.85, n: 'Verdon Parc Trevans Tower' },
    { cx: -167.2, cz: 246.8, w: 1.55, d: 1.05, h: 0.88, n: 'Verdon Parc Clubhouse' },
  ];

  const verdonBuildings: RealBuildingFootprint[] = [];
  for (let i = 0; i < verdonSpecs.length; i++) {
    const vp = verdonSpecs[i];
    const candidate: RealBuildingFootprint = {
      p: makeOrientedRectRing(vp.cx, vp.cz, vUx, vUz, vp.w * 0.5, vp.d * 0.5),
      h: vp.h,
      s: 'h',
      t: 0xf4ece0,
      rt: 0x8c4a36,
      ra: vp.h > 1.5 ? 'parapet-flat' : 'hipped',
      wc: vp.h > 1.5 ? 'condo' : 'commercial',
      n: vp.n,
    };
    if (
      !isFootprintEncroachingRoad(candidate, GLOBAL_ROAD_CLEARANCE_INDEX) &&
      !isFootprintEncroachingRoad(candidate, verdonLocalRoadIndex)
    ) {
      verdonBuildings.push(candidate);
    }
  }

  const isInsideCuratedHeroCompound = (x: number, z: number): boolean =>
    // Sta. Ana Port quay
    (x >= 154.6 && x <= 167.5 && z >= -68.0 && z <= -29.8) ||
    // SM Lanang Premier & Fountain Court
    (x >= 191.5 && x <= 214.0 && z >= -295.0 && z <= -273.5) ||
    // Azuela Cove Seaside Esplanade, Towers & Dining Pavilions
    (x >= 400.2 && x <= 414.2 && z >= -315.8 && z <= -300.5) ||
    // New Tagum City Hall & Atrium Civic Block (between Bonifacio, Osmeña, Quezon & Rizal Sts)
    (x >= 2108.0 && x <= 2118.2 && z >= -4153.2 && z <= -4146.5) ||
    // Tagum Christ the King Cathedral & Giant Rosary Pilgrimage Park
    (x >= 2150.8 && x <= 2165.8 && z >= -4085.2 && z <= -4069.5) ||
    // Banana Beach Hijo Bay Shoreline Resort Deck
    (x >= 2225.5 && x <= 2237.5 && z >= -3244.5 && z <= -3236.5);

  const totalBuildings =
    verdonBuildings.length +
    complexBuildings.length +
    northComplexBuildings.length +
    rectCount +
    northRectCount;
  const extraBuildings = new Array<RealBuildingFootprint>(totalBuildings);
  let outIdx = 0;

  for (let i = 0; i < verdonBuildings.length; i++) {
    extraBuildings[outIdx++] = verdonBuildings[i];
  }
  for (let i = 0; i < complexBuildings.length; i++) {
    const cb = complexBuildings[i];
    const p0 = cb.p[0];
    if (!cb.n && isInsideCuratedHeroCompound(p0[0], p0[1])) continue;
    if (
      p0[0] >= 44 &&
      p0[0] <= 78 &&
      p0[1] >= 78 &&
      p0[1] <= 114 &&
      isFootprintEncroachingRoad(cb, GLOBAL_ROAD_CLEARANCE_INDEX)
    ) {
      continue;
    }
    extraBuildings[outIdx++] = cb;
  }

  for (let i = 0; i < northComplexBuildings.length; i++) {
    const cb = northComplexBuildings[i];
    if (cb.p.some(([vx, vz]) => isInsideCuratedHeroCompound(vx, vz))) continue;
    if (isFootprintEncroachingRoad(cb, GLOBAL_ROAD_CLEARANCE_INDEX)) {
      continue;
    }
    extraBuildings[outIdx++] = cb;
  }

  const decodeRectBatch = (
    buf: Uint8Array,
    count: number,
    offX: number,
    offZ: number,
    checkStaAnaAndRoxas: boolean
  ) => {
    for (let i = 0; i < count; i++) {
      const off = i * 10;
      const qx = buf[off] | (buf[off + 1] << 8) | (buf[off + 2] << 16);
      const qz = buf[off + 3] | (buf[off + 4] << 8) | (buf[off + 5] << 16);
      const qw = buf[off + 6];
      const qd = buf[off + 7];
      const qa = buf[off + 8];
      const packed = buf[off + 9];

      const cx = qx * 0.01 + offX;
      const cz = qz * 0.01 + offZ;
      if (isInsideCuratedHeroCompound(cx, cz)) continue;

      const hw = qw * 0.02;
      const hd = qd * 0.02;
      const ux = COS_LUT[qa];
      const uz = SIN_LUT[qa];
      const nx = -uz;
      const nz = ux;
      const h = Math.round(((packed >>> 2) & 63) * 10) * 0.01;
      const s = STYLE_LUT[packed & 3];

      const candidate: RealBuildingFootprint = {
        p: [
          [roundCoord2(cx - ux * hw - nx * hd), roundCoord2(cz - uz * hw - nz * hd)],
          [roundCoord2(cx + ux * hw - nx * hd), roundCoord2(cz + uz * hw - nz * hd)],
          [roundCoord2(cx + ux * hw + nx * hd), roundCoord2(cz + uz * hw + nz * hd)],
          [roundCoord2(cx - ux * hw + nx * hd), roundCoord2(cz - uz * hw + nz * hd)],
        ],
        h,
        s,
      };

      if (
        checkStaAnaAndRoxas &&
        cx >= 44 &&
        cx <= 78 &&
        cz >= 78 &&
        cz <= 114 &&
        isFootprintEncroachingRoad(candidate, GLOBAL_ROAD_CLEARANCE_INDEX)
      ) {
        continue;
      }

      extraBuildings[outIdx++] = candidate;
    }
  };

  decodeRectBatch(bytes, rectCount, -2500, -2000, true);
  decodeRectBatch(
    northBytes,
    northRectCount,
    OVERTURE_NORTH_TAGUM.offsetX,
    OVERTURE_NORTH_TAGUM.offsetZ,
    false
  );

  const finalBuildings =
    outIdx === totalBuildings ? extraBuildings : extraBuildings.slice(0, outIdx);

  cachedOvertureResult = { extraRoads, extraBuildings: finalBuildings };
  return cachedOvertureResult;
}
