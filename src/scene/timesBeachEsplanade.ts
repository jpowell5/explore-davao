import * as THREE from 'three';
import { sampleCoastalSignedDistance, sampleRenderedTerrainWorldY } from './davaoGeo';
import {
  createBotanicalTextures,
  createPinnatePalmFrondGeometry,
  mergeBotanicalGeos,
} from './foliageTextures';
import type { RealBuildingFootprint, RealRoadSegment } from './realGeometry';

export interface RotundaApproachRampSpec {
  id: string;
  direction: 'entry' | 'exit';
  width: number;
  /** Control points from outer highway trunk to circulatory ring (for entry) or ring to trunk (for exit) */
  points: Array<[number, number]>;
}

export interface RotundaSplitterIslandSpec {
  /** Closed polygon ring [[x, z], ...] in world coordinates */
  polygon: Array<[number, number]>;
}

export interface RotundaSpec {
  id: string;
  name: string;
  cx: number;
  cz: number;
  islandRadius: number;
  apronOuterRadius: number;
  outerRadius: number;
  clearRadius: number;
  /** Exact outer curb arc intervals [startAngleRad, endAngleRad] (in atan2(z - cz, x - cx)) that remain curbed between ramp mouths */
  curbArcs: Array<[number, number]>;
  approaches: Array<{
    name: string;
    type: 'coastal' | 'primary';
    /** Exact highway trunk handoff coordinate where coarse road ribbon stops and flared Y-ramps begin */
    entry: [number, number];
  }>;
  ramps: RotundaApproachRampSpec[];
  splitterIslands: RotundaSplitterIslandSpec[];
}

/**
 * Exact Google-Maps-calibrated specifications for Davao Coastal Roundabout (Times Beach / Tulip Drive)
 * and Roxas Coastal Rotunda:
 * - True 2-lane circulatory ring + wide terracotta-brick inner truck apron + manicured green central island
 * - 6 tangential flared directional entry & exit Y-ramps around 3 raised curbed triangular splitter islands
 * - Open outer curb mouths so highway lanes merge tangentially into the roundabout with zero curb obstruction
 */
export const DAVAO_ROTUNDA_SPECS: ReadonlyArray<RotundaSpec> = [
  {
    id: 'times-beach-rotunda',
    name: 'Times Beach Rotunda',
    cx: -230.35,
    cz: 330.65,
    islandRadius: 1.46,
    apronOuterRadius: 1.94,
    outerRadius: 3.16,
    clearRadius: 12.2,
    // Angles in atan2(dz, dx): 0 = East(+X), +PI/2 = South(+Z, Gulf), +-PI = West(-X), -PI/2 = North(-Z, Tulip)
    // Curbed ONLY in the 3 outer fillets between the 6 directional ramp mouths!
    curbArcs: [
      [0.52, 2.28],   // Southern seaward promenade arc between Eastbound Entry & Eastbound Exit
      [-2.52, -1.94], // NW fillet between Westbound Exit & Southbound Tulip Entry
      [-1.08, -0.58], // NE fillet between Northbound Tulip Exit & Westbound Coastal Entry
    ],
    approaches: [
      {
        name: 'Times Beach Coastal Approach West',
        type: 'coastal',
        entry: [-243.5, 333.3],
      },
      {
        name: 'Tulip Drive Approach North',
        type: 'primary',
        entry: [-232.4, 318.7],
      },
      {
        name: 'Davao City Coastal Road East',
        type: 'coastal',
        entry: [-215.0, 328.1],
      },
    ],
    ramps: [
      // WEST LEG (Davao City Coastal Rd from Matina Aplaya / Talomo)
      {
        id: 'tb-west-entry-eb',
        direction: 'entry',
        width: 0.72,
        points: [
          [-244.2, 333.76],
          [-240.2, 333.12],
          [-236.2, 332.98],
          [-233.2, 333.08],
          [-230.8, 333.18],
        ],
      },
      {
        id: 'tb-west-exit-wb',
        direction: 'exit',
        width: 0.72,
        points: [
          [-232.65, 329.45],
          [-234.15, 330.88],
          [-237.4, 332.02],
          [-240.8, 332.66],
          [-244.2, 333.14],
        ],
      },
      // EAST LEG (Davao City Coastal Rd toward Ecoland / Bucana)
      {
        id: 'tb-east-exit-eb',
        direction: 'exit',
        width: 0.72,
        points: [
          [-228.55, 332.45],
          [-226.4, 331.42],
          [-222.8, 330.08],
          [-218.6, 329.06],
          [-214.3, 328.32],
        ],
      },
      {
        id: 'tb-east-entry-wb',
        direction: 'entry',
        width: 0.72,
        points: [
          [-214.3, 327.66],
          [-218.8, 328.38],
          [-223.4, 328.92],
          [-226.6, 328.88],
          [-228.95, 328.52],
        ],
      },
      // NORTH LEG (Tulip Drive from Ecoland / SM City Davao)
      {
        id: 'tb-north-entry-sb',
        direction: 'entry',
        width: 0.68,
        points: [
          [-232.82, 318.1],
          [-232.35, 321.8],
          [-232.18, 325.4],
          [-232.45, 327.95],
          [-232.82, 329.85],
        ],
      },
      {
        id: 'tb-north-exit-nb',
        direction: 'exit',
        width: 0.68,
        points: [
          [-228.95, 328.55],
          [-229.95, 327.15],
          [-230.92, 324.85],
          [-231.52, 321.6],
          [-232.08, 318.0],
        ],
      },
    ],
    splitterIslands: [
      // West Coastal Rd curved triangular splitter island
      {
        polygon: [
          [-240.4, 332.88],
          [-236.8, 332.56],
          [-233.55, 332.42],
          [-233.42, 331.58],
          [-236.6, 332.22],
        ],
      },
      // East Coastal Rd curved triangular splitter island
      {
        polygon: [
          [-219.2, 328.76],
          [-223.2, 329.36],
          [-226.95, 329.62],
          [-226.75, 330.65],
          [-223.0, 329.68],
        ],
      },
      // North Tulip Drive curved triangular splitter island
      {
        polygon: [
          [-231.82, 322.2],
          [-231.76, 325.4],
          [-231.78, 327.45],
          [-230.72, 327.32],
          [-231.36, 325.1],
        ],
      },
    ],
  },
  {
    id: 'roxas-rotunda',
    name: 'Roxas Rotunda',
    cx: 58.35,
    cz: 100.95,
    islandRadius: 1.38,
    apronOuterRadius: 1.82,
    outerRadius: 3.02,
    clearRadius: 8.6,
    curbArcs: [
      [-0.18, 2.22],
      [-2.78, -2.02],
      [-1.22, -0.78],
    ],
    approaches: [
      {
        name: 'Davao City Coastal Road Southwest',
        type: 'coastal',
        entry: [51.4, 104.6],
      },
      {
        name: 'Davao City Coastal Road Northeast',
        type: 'coastal',
        entry: [64.5, 97.7],
      },
      {
        name: 'M. Roxas Extension Northwest',
        type: 'primary',
        entry: [56.8, 94.6],
      },
    ],
    ramps: [
      {
        id: 'rx-sw-entry',
        direction: 'entry',
        width: 0.68,
        points: [
          [50.9, 105.15],
          [53.8, 103.85],
          [56.4, 103.15],
          [58.5, 103.35],
        ],
      },
      {
        id: 'rx-sw-exit',
        direction: 'exit',
        width: 0.68,
        points: [
          [55.9, 100.35],
          [54.5, 101.85],
          [52.6, 103.35],
          [50.6, 104.55],
        ],
      },
      {
        id: 'rx-ne-exit',
        direction: 'exit',
        width: 0.68,
        points: [
          [60.55, 102.15],
          [61.95, 100.35],
          [63.5, 98.67],
          [65.06, 97.77],
        ],
      },
      {
        id: 'rx-ne-entry',
        direction: 'entry',
        width: 0.68,
        points: [
          [64.72, 97.19],
          [62.92, 98.2],
          [60.55, 98.65],
          [58.65, 98.45],
        ],
      },
      {
        id: 'rx-nw-entry',
        direction: 'entry',
        width: 0.68,
        points: [
          [56.37, 94.23],
          [56.75, 96.35],
          [56.55, 98.65],
          [55.95, 100.15],
        ],
      },
      {
        id: 'rx-nw-exit',
        direction: 'exit',
        width: 0.68,
        points: [
          [59.35, 98.55],
          [58.45, 97.15],
          [57.62, 95.75],
          [57.03, 94.09],
        ],
      },
    ],
    splitterIslands: [
      {
        polygon: [
          [53.0, 103.65],
          [55.4, 102.75],
          [55.15, 102.05],
        ],
      },
      {
        polygon: [
          [63.1, 98.6],
          [60.95, 99.45],
          [61.25, 100.15],
        ],
      },
      {
        polygon: [
          [57.15, 95.8],
          [57.25, 97.9],
          [58.05, 97.7],
        ],
      },
    ],
  },
  {
    id: 'limao-sidc-rotunda',
    name: 'Limao SIDC Roundabout',
    cx: 607.55,
    cz: -286.85,
    islandRadius: 1.38,
    apronOuterRadius: 1.82,
    outerRadius: 3.05,
    clearRadius: 6.95,
    // Curbed along the open eastern bluff arc and NW/SW outer fillets between directional ramp mouths
    curbArcs: [
      [-1.02, 0.58],   // Eastern arc (no eastern approach leg)
      [-2.52, -2.18],  // NW fillet between Westbound SIDC Exit & Southbound Circumferential Entry
      [2.12, 2.48],    // SW fillet between Eastbound SIDC Entry & Southbound Circumferential Exit
    ],
    approaches: [
      {
        name: 'SIDC Connector Bridge East Approach',
        type: 'coastal',
        entry: [597.4, -288.6],
      },
      {
        name: 'Samal Circumferential Road North',
        type: 'primary',
        entry: [606.54, -293.73],
      },
      {
        name: 'Samal Circumferential Road South',
        type: 'primary',
        entry: [608.36, -279.94],
      },
    ],
    ramps: [
      // WEST LEG (4-lane divided SIDC Connector Bridge arriving at [597.4, -288.6])
      {
        id: 'lm-west-entry-eb',
        direction: 'entry',
        width: 0.72,
        points: [
          [597.15, -288.06],
          [600.25, -287.42],
          [603.2, -286.32],
          [605.35, -285.05],
          [607.15, -284.42],
        ],
      },
      {
        id: 'lm-west-exit-wb',
        direction: 'exit',
        width: 0.72,
        points: [
          [605.35, -288.18],
          [603.45, -288.64],
          [600.4, -289.0],
          [597.25, -289.16],
        ],
      },
      // NORTH LEG (Samal Circumferential Road clipped cleanly at [606.54, -293.73])
      {
        id: 'lm-north-entry-sb',
        direction: 'entry',
        width: 0.64,
        points: [
          [606.22, -294.05],
          [606.16, -291.85],
          [605.92, -289.95],
          [605.35, -288.35],
        ],
      },
      {
        id: 'lm-north-exit-nb',
        direction: 'exit',
        width: 0.64,
        points: [
          [608.85, -288.85],
          [608.12, -290.35],
          [607.32, -292.05],
          [606.84, -294.05],
        ],
      },
      // SOUTH LEG (Samal Circumferential Road clipped cleanly at [608.36, -279.94])
      {
        id: 'lm-south-entry-nb',
        direction: 'entry',
        width: 0.64,
        points: [
          [608.66, -279.65],
          [608.92, -281.95],
          [609.35, -284.0],
          [609.85, -285.65],
        ],
      },
      {
        id: 'lm-south-exit-sb',
        direction: 'exit',
        width: 0.64,
        points: [
          [607.25, -284.42],
          [607.65, -282.85],
          [607.94, -281.35],
          [608.06, -279.65],
        ],
      },
    ],
    splitterIslands: [
      // West SIDC Bridge approach curbed triangular splitter island
      {
        polygon: [
          [599.8, -288.25],
          [603.3, -287.68],
          [604.65, -287.15],
          [604.45, -286.45],
          [602.9, -287.15],
        ],
      },
      // North Circumferential Rd curbed triangular splitter island
      {
        polygon: [
          [606.48, -292.35],
          [606.68, -289.95],
          [607.35, -289.85],
          [606.82, -292.25],
        ],
      },
      // South Circumferential Rd curbed triangular splitter island
      {
        polygon: [
          [608.32, -281.4],
          [608.25, -283.75],
          [608.85, -283.85],
          [608.56, -281.45],
        ],
      },
    ],
  },
];

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Smooth factor [0..1] indicating where the Davao City Coastal Road runs at-grade
 * as an onshore coastal boulevard rather than an offshore water bridge.
 * Only the Talomo Bay offshore crossing (x: -582..-516) and Bucana River crossing (x: -84..-40)
 * are elevated over water; the entire Matina Aplaya – Times Beach – Ecoland boulevard
 * and Roxas – Sta. Ana boulevard run cleanly at-grade along the shore embankment.
 */
export function sampleCoastalAtGradeFactor(x: number, z: number): number {
  // Talomo Bay offshore water crossing (-582 .. -516)
  const inTalomoBridge =
    smoothstep(-588, -576, x) *
    (1 - smoothstep(-522, -510, x)) *
    smoothstep(292, 300, z) *
    (1 - smoothstep(328, 338, z));

  // Bucana River Mouth extradosed bridge & immediate ramps (-96 .. -28)
  const bucanaDist = Math.hypot(x - -62.05, z - 285.15);
  const inBucanaBridge = 1 - smoothstep(26, 44, bucanaDist);

  return Math.max(0, Math.min(1, 1 - Math.max(inTalomoBridge, inBucanaBridge)));
}

/**
 * Shared smooth roadway elevation surface (in world Y units) across Times Beach Rotunda,
 * Roxas Rotunda, and their flared Y-splitter approaches so circular lanes, slip ramps,
 * and connecting OSM highway trunks meet with 0.000m vertical seam error and never dip below terrain.
 */
export function sampleRotundaRoadwayWorldY(
  x: number,
  z: number,
  exaggeration: number
): number {
  const localTerrY = sampleRenderedTerrainWorldY(x, z, exaggeration);
  // Keep Davao City Coastal Road across Magsaysay Cove & Sta. Ana Port cleanly at seawall causeway grade (y >= 0.48)
  const minFloorY =
    x >= 146 && x <= 160 && z >= -105 && z <= -6 ? 0.48 : 0.25;
  const baseRoadY = Math.max(minFloorY, localTerrY + 0.155);

  for (const rot of DAVAO_ROTUNDA_SPECS) {
    const d = Math.hypot(x - rot.cx, z - rot.cz);
    const isLimao = rot.id === 'limao-sidc-rotunda';
    const outerBlendEnd = isLimao ? rot.clearRadius - 0.15 : rot.clearRadius + 7.5;
    if (d < outerBlendEnd + 0.5) {
      const innerFlat = isLimao ? rot.outerRadius + 0.35 : rot.outerRadius + 1.5;
      const w = 1 - smoothstep(innerFlat, outerBlendEnd, d);
      // Sample max surrounding terrain near roundabout north/east/west so circular ring stays level & above ground
      const centerTerrY = Math.max(
        0.16,
        sampleRenderedTerrainWorldY(rot.cx, rot.cz, exaggeration),
        sampleRenderedTerrainWorldY(rot.cx, rot.cz - 3.0, exaggeration) - 0.02,
        sampleRenderedTerrainWorldY(rot.cx + 3.0, rot.cz - 0.8, exaggeration) - 0.02
      );
      const levelHubY = centerTerrY + 0.165;
      return Math.max(localTerrY + 0.135, baseRoadY * (1 - w) + levelHubY * w);
    }
  }

  return baseRoadY;
}

/**
 * Strips coarse polygonal OSM roundabout chords & raw Y-splitter segments inside
 * Times Beach Rotunda and Roxas Rotunda clear zones so our high-resolution curved
 * tangential Y-splitter ramps & circular roundabouts connect cleanly at the trunk collars.
 */
export function sanitizeRotundaAndApproachRoads(
  roads: ReadonlyArray<RealRoadSegment>
): RealRoadSegment[] {
  const cleaned: RealRoadSegment[] = [];

  const isInsideClearZone = (px: number, pz: number): boolean => {
    // Times Beach custom Y-splitter envelope:
    // Clips West Coastal Rd east of [-243.5, 333.3], East Coastal Rd west of [-215.0, 328.1],
    // and North Tulip Drive south of [-232.4, 318.7]
    if (
      px > -243.1 &&
      px < -215.4 &&
      pz > 319.1 &&
      pz < 336.5
    ) {
      return true;
    }
    // Roxas Rotunda custom Y-splitter envelope:
    // Strips interior polygonal OSM roundabout chords (all <= 5.70u from center)
    // while preserving outer trunk handoff vertices at [56.8, 94.6] (6.54u) and [64.5, 97.7] (6.96u).
    // Roxas Rotunda custom Y-splitter envelope:
    if (Math.hypot(px - 58.35, pz - 100.95) < 6.25) {
      return true;
    }
    return false;
  };

  // Exact circle-clipper for Limao SIDC Roundabout (cx=607.55, cz=-286.85, R=6.95)
  // Splits Samal Circumferential Road right at the circle collar so ramps meet with 0.00m gap & 0.00m overlap
  const clipPolylineOutsideCircle = (
    seg: RealRoadSegment,
    cx: number,
    cz: number,
    r: number
  ): RealRoadSegment[] => {
    const pts = seg.p;
    const rSq = r * r;
    let near = false;
    for (let i = 0; i < pts.length; i++) {
      if (
        pts[i][0] > cx - 22 &&
        pts[i][0] < cx + 22 &&
        pts[i][1] > cz - 22 &&
        pts[i][1] < cz + 22
      ) {
        near = true;
        break;
      }
    }
    if (!near) return [seg];

    const outRuns: RealRoadSegment[] = [];
    let run: Array<[number, number]> = [];

    for (let i = 0; i < pts.length - 1; i++) {
      const [x1, z1] = pts[i];
      const [x2, z2] = pts[i + 1];
      const dx1 = x1 - cx;
      const dz1 = z1 - cz;
      const dx2 = x2 - cx;
      const dz2 = z2 - cz;
      const in1 = dx1 * dx1 + dz1 * dz1 < rSq;
      const in2 = dx2 * dx2 + dz2 * dz2 < rSq;

      if (!in1 && run.length === 0) {
        run.push([x1, z1]);
      }

      const vx = x2 - x1;
      const vz = z2 - z1;
      const a = vx * vx + vz * vz;
      const b = 2 * (dx1 * vx + dz1 * vz);
      const c = dx1 * dx1 + dz1 * dz1 - rSq;
      const disc = b * b - 4 * a * c;

      if (!in1 && !in2) {
        if (disc > 0 && a > 1e-8) {
          const sq = Math.sqrt(disc);
          const tEnter = (-b - sq) / (2 * a);
          const tExit = (-b + sq) / (2 * a);
          if (tEnter > 0.001 && tExit < 0.999 && tEnter < tExit) {
            run.push([x1 + vx * tEnter, z1 + vz * tEnter]);
            if (run.length >= 2) outRuns.push({ ...seg, p: run });
            run = [
              [x1 + vx * tExit, z1 + vz * tExit],
              [x2, z2],
            ];
            continue;
          }
        }
        run.push([x2, z2]);
      } else if (!in1 && in2) {
        if (disc >= 0 && a > 1e-8) {
          const tEnter = Math.max(0, Math.min(1, (-b - Math.sqrt(disc)) / (2 * a)));
          run.push([x1 + vx * tEnter, z1 + vz * tEnter]);
        }
        if (run.length >= 2) outRuns.push({ ...seg, p: run });
        run = [];
      } else if (in1 && !in2) {
        if (disc >= 0 && a > 1e-8) {
          const tExit = Math.max(0, Math.min(1, (-b + Math.sqrt(disc)) / (2 * a)));
          run = [
            [x1 + vx * tExit, z1 + vz * tExit],
            [x2, z2],
          ];
        } else {
          run = [[x2, z2]];
        }
      }
    }
    if (run.length >= 2) {
      outRuns.push({ ...seg, p: run });
    }
    return outRuns;
  };

  const preClipped: RealRoadSegment[] = [];
  for (let i = 0; i < roads.length; i++) {
    const seg = roads[i];
    if (!seg.p || seg.p.length < 2) continue;
    const pieces = clipPolylineOutsideCircle(seg, 607.55, -286.85, 6.95);
    for (let k = 0; k < pieces.length; k++) {
      preClipped.push(pieces[k]);
    }
  }

  for (let i = 0; i < preClipped.length; i++) {
    const seg = preClipped[i];
    const pts = seg.p;
    if (!pts || pts.length < 2) continue;

    let touchesAny = false;
    for (let pIdx = 0; pIdx < pts.length; pIdx++) {
      if (isInsideClearZone(pts[pIdx][0], pts[pIdx][1])) {
        touchesAny = true;
        break;
      }
    }

    if (!touchesAny) {
      cleaned.push(seg);
      continue;
    }

    let currentRun: Array<[number, number]> = [];
    for (let pIdx = 0; pIdx < pts.length; pIdx++) {
      const [px, pz] = pts[pIdx];
      if (!isInsideClearZone(px, pz)) {
        currentRun.push([px, pz]);
      } else {
        if (currentRun.length >= 2) {
          cleaned.push({ ...seg, p: currentRun });
        }
        currentRun = [];
      }
    }
    if (currentRun.length >= 2) {
      cleaned.push({ ...seg, p: currentRun });
    }
  }

  return cleaned;
}

interface IndexedRoadSeg {
  x1: number;
  z1: number;
  x2: number;
  z2: number;
  dx: number;
  dz: number;
  lenSq: number;
  clearance: number;
}

export interface RoadClearanceIndex {
  cellSize: number;
  buckets: Map<number, IndexedRoadSeg[]>;
}

function hashGridCell(gx: number, gz: number): number {
  return ((gx + 4096) << 14) ^ (gz + 4096);
}

function roadHalfWidthForType(t: RealRoadSegment['t']): number {
  switch (t) {
    case 'trunk':
      return 0.83;
    case 'coastal':
    case 'primary':
      return 0.68;
    case 'secondary':
      return 0.53;
    case 'tertiary':
      return 0.39;
    default:
      return 0.28;
  }
}

export function createRoadClearanceIndex(
  roads: ReadonlyArray<RealRoadSegment>
): RoadClearanceIndex {
  const cellSize = 8.0;
  const buckets = new Map<number, IndexedRoadSeg[]>();

  for (let i = 0; i < roads.length; i++) {
    const r = roads[i];
    const pts = r.p;
    if (!pts || pts.length < 2) continue;
    const clearance = roadHalfWidthForType(r.t) + 0.14;

    for (let j = 0; j < pts.length - 1; j++) {
      const [x1, z1] = pts[j];
      const [x2, z2] = pts[j + 1];
      const dx = x2 - x1;
      const dz = z2 - z1;
      const lenSq = dx * dx + dz * dz;
      if (lenSq < 1e-6) continue;

      const item: IndexedRoadSeg = { x1, z1, x2, z2, dx, dz, lenSq, clearance };
      const minGx = Math.floor((Math.min(x1, x2) - clearance - 2.2) / cellSize);
      const maxGx = Math.floor((Math.max(x1, x2) + clearance + 2.2) / cellSize);
      const minGz = Math.floor((Math.min(z1, z2) - clearance - 2.2) / cellSize);
      const maxGz = Math.floor((Math.max(z1, z2) + clearance + 2.2) / cellSize);

      for (let gx = minGx; gx <= maxGx; gx++) {
        for (let gz = minGz; gz <= maxGz; gz++) {
          const key = hashGridCell(gx, gz);
          let arr = buckets.get(key);
          if (!arr) {
            arr = [];
            buckets.set(key, arr);
          }
          arr.push(item);
        }
      }
    }
  }

  return { cellSize, buckets };
}

function pointViolatesRoadIndex(
  px: number,
  pz: number,
  pad: number,
  index: RoadClearanceIndex
): boolean {
  const gx = Math.floor(px / index.cellSize);
  const gz = Math.floor(pz / index.cellSize);
  const arr = index.buckets.get(hashGridCell(gx, gz));
  if (!arr) return false;

  for (let i = 0; i < arr.length; i++) {
    const s = arr[i];
    const t = Math.max(
      0,
      Math.min(1, ((px - s.x1) * s.dx + (pz - s.z1) * s.dz) / s.lenSq)
    );
    const qx = s.x1 + t * s.dx;
    const qz = s.z1 + t * s.dz;
    const req = s.clearance + pad;
    const ddx = px - qx;
    const ddz = pz - qz;
    if (ddx * ddx + ddz * ddz < req * req) {
      return true;
    }
  }
  return false;
}

/**
 * Excludes synthetic suburban grid streets & infill houses from the real open waterfront
 * parks, parking plazas, and Coastal Road Esplanade reserve visible on Google Maps Satellite.
 */
export function isTimesBeachInfillClearZone(x: number, z: number): boolean {
  // Actual Times Beach Esplanade, Rotunda & Parking Plaza reserve south of Times Beach St
  if (x >= -263 && x <= -196 && z >= 314.0 && z <= 346) return true;
  // Roxas Rotunda & Quezon Boulevard waterfront gateway
  if (Math.hypot(x - 58.35, z - 100.95) < 12.5) return true;
  // Limao SIDC Roundabout & flared Y-splitter approaches
  if (Math.hypot(x - 607.55, z - -286.85) < 10.5) return true;
  // Keep 21.5m seaward/roadway embankment along the southern Davao City Coastal Road clear of houses
  if (x >= -430 && x <= -72 && z >= 288 && z <= 392) {
    if (sampleCoastalSignedDistance(x, z) < 2.15) return true;
  }
  return false;
}

export function isTimesBeachComplexZone(x: number, z: number): boolean {
  if (Math.hypot(x - -230.35, z - 330.65) < 13.5) return true;
  if (Math.hypot(x - 58.35, z - 100.95) < 8.5) return true;
  if (Math.hypot(x - 607.55, z - -286.85) < 9.5) return true;
  // Times Beach Parking Plaza & Ecoland Coastal Park grounds south of Times Beach Street
  if (x >= -260.5 && x <= -198.0 && z >= 315.8 && z <= 338.5) return true;
  // Continuous Coastal Road Esplanade & Seawall strip (-358 .. -98)
  if (x >= -360 && x <= -96 && z >= 302 && z <= 376) {
    if (sampleCoastalSignedDistance(x, z) < 3.6) return true;
  }
  return false;
}

export function isTimesBeachTreeClearZone(x: number, z: number): boolean {
  if (Math.hypot(x - -230.35, z - 330.65) < 13.8) return true;
  if (Math.hypot(x - 58.35, z - 100.95) < 8.8) return true;
  if (Math.hypot(x - 607.55, z - -286.85) < 9.8) return true;
  if (x >= -259.0 && x <= -204.0 && z >= 316.0 && z <= 339.5) return true;
  if (x >= -360 && x <= -96 && z >= 302 && z <= 376) {
    if (sampleCoastalSignedDistance(x, z) < 3.8) return true;
  }
  return false;
}

export function isFootprintEncroachingRoad(
  b: RealBuildingFootprint,
  roadIndex: RoadClearanceIndex
): boolean {
  const ring = b.p;
  if (!ring || ring.length < 3) return true;

  let cx = 0;
  let cz = 0;
  for (let i = 0; i < ring.length; i++) {
    cx += ring[i][0];
    cz += ring[i][1];
  }
  cx /= ring.length;
  cz /= ring.length;

  if (isTimesBeachComplexZone(cx, cz)) return true;

  if (b.n) {
    if (pointViolatesRoadIndex(cx, cz, 0.0, roadIndex)) return true;
    for (let i = 0; i < ring.length; i++) {
      if (isTimesBeachComplexZone(ring[i][0], ring[i][1])) return true;
    }
    return false;
  }

  if (pointViolatesRoadIndex(cx, cz, 0.08, roadIndex)) return true;

  for (let i = 0; i < ring.length; i++) {
    const [x0, z0] = ring[i];
    if (isTimesBeachComplexZone(x0, z0)) return true;
    if (pointViolatesRoadIndex(x0, z0, 0.02, roadIndex)) return true;

    const [x1, z1] = ring[(i + 1) % ring.length];
    const mx = (x0 + x1) * 0.5;
    const mz = (z0 + z1) * 0.5;
    if (pointViolatesRoadIndex(mx, mz, 0.02, roadIndex)) return true;
  }

  return false;
}

/**
 * Radial UV canvas texture for the 2-lane circulatory roundabout asphalt + terracotta-brick inner truck apron.
 * Notice there is NO outer white border circle at r = 1.0 so tangential entry/exit ramps merge seamlessly!
 */
function createFallbackDataTexture(): THREE.DataTexture {
  const data = new Uint8Array([36, 41, 50, 255]);
  const tex = new THREE.DataTexture(data, 1, 1);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createRoundaboutRingTexture(): THREE.Texture {
  if (typeof document === 'undefined') return createFallbackDataTexture();
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const cx = size / 2;
    const cy = size / 2;
    ctx.fillStyle = '#222730';
    ctx.fillRect(0, 0, size, size);

    // Subtle concentric asphalt wear across the 2 circulatory lanes + inner terracotta truck apron (r <= 0.308 * size)
    const grad = ctx.createRadialGradient(cx, cy, size * 0.22, cx, cy, size * 0.5);
    grad.addColorStop(0, '#b5634a');
    grad.addColorStop(0.305, '#ab5b43');
    grad.addColorStop(0.325, '#242932');
    grad.addColorStop(0.68, '#1f242d');
    grad.addColorStop(1, '#222730');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);

    // Concentric paver joints on the terracotta-red truck apron (0.46 .. 0.61 of outerRadius => rFrac 0.23 .. 0.305)
    ctx.strokeStyle = 'rgba(72, 34, 24, 0.35)';
    ctx.lineWidth = 2;
    for (const rApron of [0.25, 0.275, 0.298]) {
      ctx.beginPath();
      ctx.arc(cx, cy, size * rApron, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Crisp white concrete curb ring separating terracotta truck apron from inner circulatory lane
    ctx.strokeStyle = '#e7ecf2';
    ctx.lineWidth = 5.5;
    ctx.beginPath();
    ctx.arc(cx, cy, size * 0.308, 0, Math.PI * 2);
    ctx.stroke();

    // Inner yellow circulatory edge line
    ctx.strokeStyle = '#eeb949';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.arc(cx, cy, size * 0.322, 0, Math.PI * 2);
    ctx.stroke();

    // Single crisp dashed white lane divider splitting the 2 wide circulatory lanes (matches Google Maps!)
    ctx.strokeStyle = 'rgba(240, 245, 251, 0.9)';
    ctx.lineWidth = 4;
    ctx.setLineDash([20, 18]);
    ctx.beginPath();
    ctx.arc(cx, cy, size * 0.404, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * 2-lane unidirectional flared entry/exit slip-ramp asphalt texture with crisp outer white edge lines,
 * center dashed lane line, and subtle yield/crosswalk throat markings near the roundabout merge!
 */
function createDirectionalRampTexture(): THREE.Texture {
  if (typeof document === 'undefined') return createFallbackDataTexture();
  const w = 256;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#222730';
    ctx.fillRect(0, 0, w, h);

    // Subtle tire-track sheen along left & right lanes
    ctx.fillStyle = '#1d222a';
    ctx.fillRect(w * 0.16, 0, w * 0.24, h);
    ctx.fillRect(w * 0.6, 0, w * 0.24, h);

    // White edge lines (fade out over the final 16% at v -> 1 where ramp blends into circulatory ring!)
    const edgeGrad = ctx.createLinearGradient(0, 0, 0, h);
    edgeGrad.addColorStop(0, 'rgba(235, 241, 248, 0.92)');
    edgeGrad.addColorStop(0.8, 'rgba(235, 241, 248, 0.92)');
    edgeGrad.addColorStop(0.96, 'rgba(235, 241, 248, 0.0)');
    ctx.fillStyle = edgeGrad;
    ctx.fillRect(w * 0.06, 0, 5, h);
    ctx.fillRect(w * 0.94 - 5, 0, 5, h);

    // Note: THREE.CanvasTexture has flipY = true, so canvas y = 0 -> v = 1.0 (roundabout ring)
    // and canvas y = h -> v = 0.0 (outer highway stem).
    // Center dashed white lane line (2 directional lanes from v = 0 up to v = 0.72)
    ctx.strokeStyle = 'rgba(238, 243, 250, 0.86)';
    ctx.lineWidth = 4;
    ctx.setLineDash([24, 22]);
    ctx.beginPath();
    ctx.moveTo(w * 0.5, h * 0.28);
    ctx.lineTo(w * 0.5, h);
    ctx.stroke();
    ctx.setLineDash([]);

    // Pedestrian crosswalk bars at v ~ 0.80 (right beside the raised splitter island, matching Google Maps!)
    ctx.fillStyle = 'rgba(238, 243, 249, 0.86)';
    const cwY = h * 0.18;
    for (let xBar = w * 0.12; xBar < w * 0.86; xBar += 24) {
      ctx.fillRect(xBar, cwY, 12, 20);
    }
    // Shark-tooth yield triangles at throat (v ~ 0.91, right before roundabout entry)
    const yTeeth = h * 0.085;
    for (let xT = w * 0.13; xT < w * 0.85; xT += 22) {
      ctx.beginPath();
      ctx.moveTo(xT, yTeeth + 10);
      ctx.lineTo(xT + 14, yTeeth + 10);
      ctx.lineTo(xT + 7, yTeeth);
      ctx.closePath();
      ctx.fill();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}

function createParkingPlazaTexture(): THREE.Texture {
  if (typeof document === 'undefined') return createFallbackDataTexture();
  const w = 256;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#383d46';
    ctx.fillRect(0, 0, w, h);
    // Subtle paved drive aisles & parking bay stall stripes
    ctx.fillStyle = '#323740';
    ctx.fillRect(0, h * 0.34, w, h * 0.32);
    ctx.strokeStyle = 'rgba(226, 232, 240, 0.55)';
    ctx.lineWidth = 2;
    for (let x = 18; x < w - 12; x += 22) {
      ctx.beginPath();
      ctx.moveTo(x, 12);
      ctx.lineTo(x, h * 0.32);
      ctx.moveTo(x, h * 0.68);
      ctx.lineTo(x, h - 12);
      ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Multi-band texture for the continuous 2.7km Davao Coastal Road Sidewalk, Terracotta Bikeway,
 * Concrete Seawall Coping, and Sloped Basalt/Limestone Riprap Armour Stone Revetment.
 * U = 0 (landward road curb) -> U = 1 (submerged riprap toe in Davao Gulf).
 */
function createContinuousEsplanadeAndRiprapTexture(): THREE.Texture {
  if (typeof document === 'undefined') return createFallbackDataTexture();
  const w = 512;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    // 0.00 .. 0.15: Planted green coastal grass verge right beside southern highway curb
    ctx.fillStyle = '#336734';
    ctx.fillRect(0, 0, w * 0.16, h);

    // 0.15 .. 0.34: Dedicated terracotta-red Davao Coastal Road cycleway / jogging lane (#c6644a)
    ctx.fillStyle = '#c5654b';
    ctx.fillRect(w * 0.15, 0, w * 0.19, h);
    ctx.fillStyle = '#f2f5f8';
    ctx.fillRect(w * 0.15, 0, 4, h);
    ctx.fillRect(w * 0.34 - 4, 0, 4, h);

    // 0.34 .. 0.52: Light warm-cream concrete Coastal Road Sidewalk promenade
    ctx.fillStyle = '#ddd7cb';
    ctx.fillRect(w * 0.34, 0, w * 0.18, h);

    // Subtle expansion joints across promenade
    ctx.strokeStyle = 'rgba(65, 58, 50, 0.22)';
    ctx.lineWidth = 2;
    for (let y = 0; y < h; y += 32) {
      ctx.beginPath();
      ctx.moveTo(w * 0.34, y);
      ctx.lineTo(w * 0.56, y);
      ctx.stroke();
    }

    // 0.52 .. 0.58: Seaward concrete wave-deflector seawall coping
    ctx.fillStyle = '#cbc5b9';
    ctx.fillRect(w * 0.52, 0, w * 0.06, h);

    // 0.58 .. 1.00: Sloped armour-stone rock riprap revetment darkening toward wet waterline & seabed
    const rockGrad = ctx.createLinearGradient(w * 0.58, 0, w, 0);
    rockGrad.addColorStop(0, '#7c7870');
    rockGrad.addColorStop(0.38, '#5e5b55');
    rockGrad.addColorStop(0.72, '#3d3c39');
    rockGrad.addColorStop(1, '#24292e');
    ctx.fillStyle = rockGrad;
    ctx.fillRect(w * 0.58, 0, w * 0.42, h);

    // Procedural boulder / riprap stone texture across 0.58 .. 1.00
    let seed = 1337;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 0xffffffff;
    };
    for (let k = 0; k < 420; k++) {
      const rx = w * (0.585 + rand() * 0.405);
      const ry = rand() * h;
      const rw = 5 + rand() * 11;
      const rh = 4 + rand() * 9;
      const shade = Math.floor(55 + rand() * 88 * (1 - (rx - w * 0.58) / (w * 0.45)));
      ctx.fillStyle = `rgb(${shade}, ${shade - 2}, ${shade - 5})`;
      ctx.beginPath();
      ctx.ellipse(rx, ry, rw * 0.5, rh * 0.5, rand() * Math.PI, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(20, 20, 22, 0.38)';
      ctx.lineWidth = 1;
      ctx.stroke();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 72);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Exact continuous seaward edge spine following Davao City Coastal Road from Talomo/Matina Aplaya
 * (x = -357.6) around the southern bulge of Times Beach Rotunda ("Coastal Road Sidewalk" on Google Maps)
 * all the way to the Bucana Bridge SW approach (x = -99.0) — 2.7 km with ZERO gaps or mid-air cutoffs!
 */
const CONTINUOUS_COASTAL_ESPLANADE_SPINE: ReadonlyArray<[number, number]> = [
  [-357.6, 371.4],
  [-349.2, 369.2],
  [-341.0, 366.4],
  [-327.6, 361.0],
  [-314.0, 355.4],
  [-302.2, 350.6],
  [-294.9, 347.7],
  [-290.0, 346.0],
  [-286.3, 344.7],
  [-274.9, 341.1],
  [-262.5, 338.1],
  [-252.9, 335.9],
  [-245.0, 334.35],
  [-239.5, 333.72],
  // Smooth seaward curve around the south side of Times Beach Rotunda (cx=-230.35, cz=330.65)
  [-235.2, 333.65],
  [-232.2, 333.95],
  [-229.8, 333.92],
  [-227.2, 333.25],
  [-224.0, 331.65],
  [-220.2, 330.05],
  [-215.0, 328.78],
  [-207.4, 327.58],
  [-200.7, 326.38],
  [-194.5, 325.38],
  [-187.9, 324.18],
  [-181.7, 323.18],
  [-170.6, 321.28],
  [-160.4, 319.48],
  [-153.0, 318.28],
  [-147.1, 317.28],
  [-139.8, 315.98],
  [-133.5, 314.88],
  [-127.3, 313.78],
  [-120.0, 312.58],
  [-111.8, 311.18],
  [-105.8, 309.88],
  [-99.0, 307.08],
];

export interface TimesBeachEsplanadeSystem {
  group: THREE.Group;
  updateExaggeration: (exaggeration: number) => void;
  updateNightLighting: (nightStrength: number) => void;
  setVisible: (buildingsVisible: boolean, roadsVisible: boolean) => void;
  dispose: () => void;
}

export function createTimesBeachEsplanadeComplex(
  initialExaggeration: number,
  isSoftwareGl: boolean
): TimesBeachEsplanadeSystem {
  const group = new THREE.Group();
  group.name = 'times-beach-esplanade-complex';

  const roadsSubgroup = new THREE.Group();
  const structuresSubgroup = new THREE.Group();
  group.add(roadsSubgroup, structuresSubgroup);

  const disposables: Array<{ dispose: () => void }> = [];
  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  const roundaboutRingTex = track(createRoundaboutRingTexture());
  const rampTex = track(createDirectionalRampTexture());
  const esplanadeRiprapTex = track(createContinuousEsplanadeAndRiprapTexture());

  const roundaboutAsphaltMat = track(
    new THREE.MeshStandardMaterial({
      map: roundaboutRingTex,
      color: 0xffffff,
      roughness: 0.82,
      metalness: 0.05,
      polygonOffset: true,
      polygonOffsetFactor: -5,
      polygonOffsetUnits: -5,
    })
  );

  const rampAsphaltMat = track(
    new THREE.MeshStandardMaterial({
      map: rampTex,
      color: 0xffffff,
      roughness: 0.83,
      metalness: 0.05,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
    })
  );

  const esplanadeRiprapMat = track(
    new THREE.MeshStandardMaterial({
      map: esplanadeRiprapTex,
      color: 0xffffff,
      roughness: 0.88,
      metalness: 0.03,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    })
  );

  const curbStoneMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xdad5cb,
      roughness: 0.78,
      metalness: 0.04,
    })
  );

  const bikePathMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xc4654b,
      roughness: 0.82,
      metalness: 0.03,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    })
  );

  const parkingPlazaTex = track(createParkingPlazaTexture());
  const parkingPlazaMat = track(
    new THREE.MeshStandardMaterial({
      map: parkingPlazaTex,
      color: 0xffffff,
      roughness: 0.88,
      metalness: 0.04,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    })
  );

  const islandTurfMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x316e35,
      roughness: 0.92,
      metalness: 0.02,
    })
  );

  const riprapBoulderMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x56544f,
      roughness: 0.92,
      metalness: 0.03,
    })
  );

  const esplanadeBotanicalTex = createBotanicalTextures(4);
  track(esplanadeBotanicalTex.foliageMap);
  track(esplanadeBotanicalTex.foliageBump);
  track(esplanadeBotanicalTex.hardwoodBarkMap);
  track(esplanadeBotanicalTex.hardwoodBarkBump);
  track(esplanadeBotanicalTex.palmBarkMap);
  track(esplanadeBotanicalTex.palmBarkBump);

  const palmTrunkMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xb2a38f,
      map: esplanadeBotanicalTex.palmBarkMap,
      bumpMap: esplanadeBotanicalTex.palmBarkBump,
      bumpScale: 0.08,
      roughness: 0.9,
      metalness: 0.02,
    })
  );
  const palmFrondMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x529b3e,
      map: esplanadeBotanicalTex.foliageMap,
      bumpMap: esplanadeBotanicalTex.foliageBump,
      bumpScale: 0.05,
      alphaTest: 0.36,
      roughness: 0.78,
      metalness: 0.02,
      side: THREE.DoubleSide,
    })
  );
  const steelPoleMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x586370,
      roughness: 0.36,
      metalness: 0.72,
    })
  );
  const warmLuminaireMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xfff3d6,
      emissive: new THREE.Color(0xffc266),
      emissiveIntensity: 0.2,
      roughness: 0.24,
      metalness: 0.1,
    })
  );
  const terracottaRoofMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xa6492e,
      roughness: 0.72,
      metalness: 0.08,
    })
  );
  const tropicalTimberMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x7a4e2d,
      roughness: 0.82,
      metalness: 0.04,
    })
  );
  const plasterCreamMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xf0e7d8,
      roughness: 0.78,
      metalness: 0.03,
    })
  );

  // Dynamic terrain-draped BufferGeometries rebuilt cleanly whenever terrain exaggeration changes
  let dynamicRoadGeo: THREE.BufferGeometry | null = null;
  let dynamicRampGeo: THREE.BufferGeometry | null = null;
  let dynamicCurbGeo: THREE.BufferGeometry | null = null;
  let dynamicTurfGeo: THREE.BufferGeometry | null = null;
  let dynamicBikeFilletGeo: THREE.BufferGeometry | null = null;
  let dynamicEsplanadeGeo: THREE.BufferGeometry | null = null;
  let dynamicGroyneGeo: THREE.BufferGeometry | null = null;
  let dynamicPlazaGeo: THREE.BufferGeometry | null = null;

  const roundaboutMesh = new THREE.Mesh(new THREE.BufferGeometry(), roundaboutAsphaltMat);
  const rampMesh = new THREE.Mesh(new THREE.BufferGeometry(), rampAsphaltMat);
  const curbMesh = new THREE.Mesh(new THREE.BufferGeometry(), curbStoneMat);
  const turfMesh = new THREE.Mesh(new THREE.BufferGeometry(), islandTurfMat);
  const bikeFilletMesh = new THREE.Mesh(new THREE.BufferGeometry(), bikePathMat);
  const esplanadeMesh = new THREE.Mesh(new THREE.BufferGeometry(), esplanadeRiprapMat);
  const groyneMesh = new THREE.Mesh(new THREE.BufferGeometry(), riprapBoulderMat);
  const plazaMesh = new THREE.Mesh(new THREE.BufferGeometry(), parkingPlazaMat);

  roundaboutMesh.receiveShadow = !isSoftwareGl;
  rampMesh.receiveShadow = !isSoftwareGl;
  esplanadeMesh.receiveShadow = !isSoftwareGl;
  plazaMesh.receiveShadow = !isSoftwareGl;

  roadsSubgroup.add(roundaboutMesh, rampMesh, curbMesh, turfMesh, bikeFilletMesh);
  structuresSubgroup.add(esplanadeMesh, groyneMesh, plazaMesh);

  // Grounded static 3D props whose Y updates with sampleRotundaRoadwayWorldY / sampleRenderedTerrainWorldY
  const propAnchors: Array<{
    obj: THREE.Object3D;
    x: number;
    z: number;
    yOff: number;
    useRoadGrade?: boolean;
  }> = [];

  const sharedEsplanadePalmFrondsGeo = (() => {
    const parts: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 5; i++) {
      parts.push(
        createPinnatePalmFrondGeometry({
          length: 0.44,
          width: 0.23,
          riseAngle: 0.76,
          droopAngle: 0.34,
          azimuth: (i / 5) * Math.PI * 2 + 0.2,
          crownX: 0,
          crownY: 1.32,
          roll: (i % 2 === 0 ? 1 : -1) * 0.07,
        })
      );
    }
    for (let i = 0; i < 6; i++) {
      parts.push(
        createPinnatePalmFrondGeometry({
          length: 0.52,
          width: 0.26,
          riseAngle: 0.28,
          droopAngle: 0.72,
          azimuth: (i / 6) * Math.PI * 2 + 0.55,
          crownX: 0,
          crownY: 1.3,
          roll: (i % 2 === 0 ? -1 : 1) * 0.08,
        })
      );
    }
    for (let i = 0; i < 4; i++) {
      parts.push(
        createPinnatePalmFrondGeometry({
          length: 0.46,
          width: 0.24,
          riseAngle: -0.04,
          droopAngle: 0.98,
          azimuth: (i / 4) * Math.PI * 2 + 0.9,
          crownX: 0,
          crownY: 1.27,
          roll: (i % 2 === 0 ? 1 : -1) * 0.07,
        })
      );
    }
    return track(mergeBotanicalGeos(parts));
  })();

  const identityPalmMat4 = new THREE.Matrix4();
  const addSculptedPalm = (
    parent: THREE.Group,
    x: number,
    z: number,
    scale = 1.0,
    yOff = 0.0
  ) => {
    const palm = new THREE.Group();
    const trunk = new THREE.Mesh(
      track(new THREE.CylinderGeometry(0.022, 0.042, 1.56, 7)),
      palmTrunkMat
    );
    trunk.position.y = 0.52;
    trunk.castShadow = !isSoftwareGl;
    palm.add(trunk);

    const crown = new THREE.InstancedMesh(sharedEsplanadePalmFrondsGeo, palmFrondMat, 1);
    crown.setMatrixAt(0, identityPalmMat4);
    crown.instanceMatrix.needsUpdate = true;
    crown.castShadow = !isSoftwareGl;
    palm.add(crown);

    palm.scale.setScalar(scale * 0.95);
    palm.rotation.y = ((x * 13.7 + z * 7.3) % (Math.PI * 2));
    parent.add(palm);
    propAnchors.push({ obj: palm, x, z, yOff });
  };

  const addDoubleArmStreetLamp = (
    parent: THREE.Group,
    x: number,
    z: number,
    rotY: number,
    useRoadGrade = true
  ) => {
    const lamp = new THREE.Group();
    lamp.rotation.y = rotY;
    const pole = new THREE.Mesh(
      track(new THREE.CylinderGeometry(0.032, 0.05, 1.35, 6)),
      steelPoleMat
    );
    pole.position.y = 0.675;
    lamp.add(pole);

    const crossArm = new THREE.Mesh(
      track(new THREE.BoxGeometry(0.56, 0.03, 0.035)),
      steelPoleMat
    );
    crossArm.position.y = 1.33;
    lamp.add(crossArm);

    for (const sx of [-0.26, 0.26]) {
      const head = new THREE.Mesh(
        track(new THREE.BoxGeometry(0.13, 0.038, 0.075)),
        warmLuminaireMat
      );
      head.position.set(sx, 1.31, 0);
      lamp.add(head);
    }
    parent.add(lamp);
    propAnchors.push({ obj: lamp, x, z, yOff: 0.02, useRoadGrade });
  };

  // High-mast 4-arm luminaire at center of each roundabout island (skip Limao where SIDC monument stands)
  for (const spec of DAVAO_ROTUNDA_SPECS) {
    if (spec.id === 'limao-sidc-rotunda') continue;
    const mast = new THREE.Group();
    const pole = new THREE.Mesh(
      track(new THREE.CylinderGeometry(0.042, 0.072, 1.95, 8)),
      steelPoleMat
    );
    pole.position.y = 0.975;
    mast.add(pole);

    for (let a = 0; a < 4; a++) {
      const ang = (a * Math.PI) / 2 + Math.PI / 4;
      const arm = new THREE.Mesh(
        track(new THREE.BoxGeometry(0.38, 0.032, 0.04)),
        steelPoleMat
      );
      arm.position.set(Math.cos(ang) * 0.18, 1.93, Math.sin(ang) * 0.18);
      arm.rotation.y = -ang;
      mast.add(arm);

      const head = new THREE.Mesh(
        track(new THREE.BoxGeometry(0.14, 0.042, 0.09)),
        warmLuminaireMat
      );
      head.position.set(Math.cos(ang) * 0.35, 1.9, Math.sin(ang) * 0.35);
      head.rotation.y = -ang;
      mast.add(head);
    }
    roadsSubgroup.add(mast);
    propAnchors.push({
      obj: mast,
      x: spec.cx,
      z: spec.cz,
      yOff: 0.18,
      useRoadGrade: true,
    });
  }

  // Median streetlamps on West Coastal Rd, East Coastal Rd, and North Tulip Drive approaches
  addDoubleArmStreetLamp(roadsSubgroup, -238.2, 332.72, 0.21, true);
  addDoubleArmStreetLamp(roadsSubgroup, -247.8, 334.2, 0.21, true);
  addDoubleArmStreetLamp(roadsSubgroup, -258.5, 336.4, 0.22, true);
  addDoubleArmStreetLamp(roadsSubgroup, -221.6, 329.18, 0.18, true);
  addDoubleArmStreetLamp(roadsSubgroup, -211.5, 327.52, 0.18, true);
  addDoubleArmStreetLamp(roadsSubgroup, -200.5, 325.68, 0.18, true);
  addDoubleArmStreetLamp(roadsSubgroup, -231.55, 324.2, Math.PI * 0.5 - 0.17, true);
  addDoubleArmStreetLamp(roadsSubgroup, -232.75, 316.8, Math.PI * 0.5 - 0.17, true);

  // Ornamental coastal palms & low illuminated promenade bollards spaced naturally along the esplanade verge
  const bollardGeo = track(new THREE.CylinderGeometry(0.032, 0.04, 0.22, 6));
  for (let i = 3; i < CONTINUOUS_COASTAL_ESPLANADE_SPINE.length - 3; i += 2) {
    const [sx, sz] = CONTINUOUS_COASTAL_ESPLANADE_SPINE[i];
    const [nx, nz] = CONTINUOUS_COASTAL_ESPLANADE_SPINE[i + 1];
    const dx = nx - sx;
    const dz = nz - sz;
    const len = Math.hypot(dx, dz) || 1;
    // Seaward unit normal (+Z gulfward)
    let outX = -dz / len;
    let outZ = dx / len;
    if (outZ < 0) {
      outX = -outX;
      outZ = -outZ;
    }

    const bollard = new THREE.Mesh(bollardGeo, warmLuminaireMat);
    bollard.position.y = 0.11;
    const bWrap = new THREE.Group();
    bWrap.add(bollard);
    structuresSubgroup.add(bWrap);
    propAnchors.push({
      obj: bWrap,
      x: sx + outX * 1.12,
      z: sz + outZ * 1.12,
      yOff: 0.19,
      useRoadGrade: true,
    });

    // Place coastal palms in the green verge outside the immediate roundabout sightline so the circle stays crisp
    if (Math.hypot(sx - -230.35, sz - 330.65) > 6.8 && i % 4 === 1) {
      addSculptedPalm(
        structuresSubgroup,
        sx + outX * 0.18,
        sz + outZ * 0.18,
        0.72,
        0.16
      );
    }
  }

  // Times Beach / Liza's / Bogsers Seafood Grill Strip situated NORTH of the Times Beach Parking Plaza
  // along Times Beach Street (x = -246 .. -236, z = 316.2), matching Google Maps Satellite!
  const dampaCompound = new THREE.Group();
  dampaCompound.rotation.y = 0.23; // Aligned parallel to Times Beach Street

  const plinth = new THREE.Mesh(
    track(new THREE.BoxGeometry(6.4, 0.14, 2.8)),
    curbStoneMat
  );
  plinth.position.y = 0.07;
  dampaCompound.add(plinth);

  for (const [hx, w, d, h] of [
    [-2.0, 1.85, 1.9, 0.68],
    [0.0, 2.15, 2.1, 0.78],
    [2.05, 1.8, 1.85, 0.66],
  ] as const) {
    const body = new THREE.Mesh(
      track(new THREE.BoxGeometry(w * 0.84, h, d * 0.78)),
      plasterCreamMat
    );
    body.position.set(hx, 0.14 + h * 0.5, -0.15);
    body.castShadow = !isSoftwareGl;
    dampaCompound.add(body);

    const lantern = new THREE.Mesh(
      track(new THREE.BoxGeometry(w * 0.72, 0.09, 0.12)),
      warmLuminaireMat
    );
    lantern.position.set(hx, 0.14 + h * 0.76, d * 0.42);
    dampaCompound.add(lantern);

    const roof = new THREE.Mesh(
      track(new THREE.ConeGeometry(Math.hypot(w, d) * 0.58, 0.44, 4)),
      terracottaRoofMat
    );
    roof.rotation.y = Math.PI / 4;
    roof.scale.set(w / Math.max(w, d), 1, d / Math.max(w, d));
    roof.position.set(hx, 0.14 + h + 0.21, 0);
    dampaCompound.add(roof);

    const veranda = new THREE.Mesh(
      track(new THREE.BoxGeometry(w * 0.86, 0.05, 0.55)),
      tropicalTimberMat
    );
    veranda.position.set(hx, 0.16, d * 0.45);
    dampaCompound.add(veranda);
  }

  structuresSubgroup.add(dampaCompound);
  propAnchors.push({ obj: dampaCompound, x: -241.5, z: 317.4, yOff: 0.02 });

  const rebuildDrapedGeometries = (exaggeration: number) => {
    // -------------------------------------------------------------------------
    // A. Terrain-Draped Circular Roundabout Discs & Central Turf Islands
    // -------------------------------------------------------------------------
    const rPos: number[] = [];
    const rUv: number[] = [];
    const rIdx: number[] = [];

    const cPos: number[] = [];
    const cIdx: number[] = [];

    const tPos: number[] = [];
    const tIdx: number[] = [];

    const bfPos: number[] = [];
    const bfIdx: number[] = [];

    const pushQuad3D = (
      posArr: number[],
      idxArr: number[],
      ax: number, ay: number, az: number,
      bx: number, by: number, bz: number,
      cx: number, cy: number, cz: number,
      dx: number, dy: number, dz: number,
      preferUpward = false
    ) => {
      const base = posArr.length / 3;
      posArr.push(ax, ay, az, bx, by, bz, cx, cy, cz, dx, dy, dz);
      if (preferUpward) {
        const ux = bx - ax;
        const uz = bz - az;
        const vx = cx - ax;
        const vz = cz - az;
        // Upward (+Y) normal in right-handed XZ requires uz * vx - ux * vz > 0
        if (uz * vx - ux * vz < 0) {
          idxArr.push(base, base + 2, base + 1, base, base + 3, base + 2);
          return;
        }
      }
      idxArr.push(base, base + 1, base + 2, base, base + 2, base + 3);
    };

    for (const spec of DAVAO_ROTUNDA_SPECS) {
      const RAD_SEGS = 64;
      const RINGS = 6;
      const baseV = rPos.length / 3;

      for (let ri = 0; ri <= RINGS; ri++) {
        const rf = ri / RINGS;
        const rad = spec.islandRadius * 0.92 + rf * (spec.outerRadius - spec.islandRadius * 0.92);
        for (let ai = 0; ai <= RAD_SEGS; ai++) {
          const ang = (ai / RAD_SEGS) * Math.PI * 2;
          const vx = spec.cx + Math.cos(ang) * rad;
          const vz = spec.cz + Math.sin(ang) * rad;
          const vy = sampleRotundaRoadwayWorldY(vx, vz, exaggeration) + 0.008;
          rPos.push(vx, vy, vz);
          rUv.push(
            0.5 + (Math.cos(ang) * rad) / (spec.outerRadius * 2),
            0.5 + (Math.sin(ang) * rad) / (spec.outerRadius * 2)
          );
        }
      }

      const stride = RAD_SEGS + 1;
      for (let ri = 0; ri < RINGS; ri++) {
        for (let ai = 0; ai < RAD_SEGS; ai++) {
          const a = baseV + ri * stride + ai;
          const b = a + 1;
          const d = a + stride;
          const e = d + 1;
          // Strictly +Y upward CCW winding: (b - a) x (d - a) points +Y
          rIdx.push(a, b, d, b, e, d);
        }
      }

      // Central Raised Concrete Curb + Manicured Green Lawn Mound (clean sightline!)
      const ISL_SEGS = 48;
      const turfCenterIdx = tPos.length / 3;
      const centerY = sampleRotundaRoadwayWorldY(spec.cx, spec.cz, exaggeration);
      tPos.push(spec.cx, centerY + 0.19, spec.cz);

      for (let i = 0; i <= ISL_SEGS; i++) {
        const ang = (i / ISL_SEGS) * Math.PI * 2;
        const nextAng = ((i + 1) / ISL_SEGS) * Math.PI * 2;
        const c0 = Math.cos(ang);
        const s0 = Math.sin(ang);
        const c1 = Math.cos(nextAng);
        const s1 = Math.sin(nextAng);

        const rIn = spec.islandRadius - 0.08;
        const rOut = spec.islandRadius + 0.06;
        const xIn0 = spec.cx + c0 * rIn;
        const zIn0 = spec.cz + s0 * rIn;
        const xOut0 = spec.cx + c0 * rOut;
        const zOut0 = spec.cz + s0 * rOut;
        const xIn1 = spec.cx + c1 * rIn;
        const zIn1 = spec.cz + s1 * rIn;
        const xOut1 = spec.cx + c1 * rOut;
        const zOut1 = spec.cz + s1 * rOut;

        const y0 = sampleRotundaRoadwayWorldY(xOut0, zOut0, exaggeration);
        const y1 = sampleRotundaRoadwayWorldY(xOut1, zOut1, exaggeration);

        tPos.push(xIn0, y0 + 0.11, zIn0);
        if (i < ISL_SEGS) {
          tIdx.push(
            turfCenterIdx,
            turfCenterIdx + 1 + (i + 1),
            turfCenterIdx + 1 + i
          );
          // Raised inner concrete island curb wall + top coping
          pushQuad3D(
            cPos, cIdx,
            xOut0, y0, zOut0,
            xOut1, y1, zOut1,
            xOut1, y1 + 0.11, zOut1,
            xOut0, y0 + 0.11, zOut0
          );
          pushQuad3D(
            cPos, cIdx,
            xIn0, y0 + 0.11, zIn0,
            xIn1, y1 + 0.11, zIn1,
            xOut1, y1 + 0.11, zOut1,
            xOut0, y0 + 0.11, zOut0,
            true
          );
        }
      }

      // Outer Curb Arcs ONLY between entry/exit ramp mouths (NEVER blocking traffic lanes!)
      for (const [aStart, aEnd] of spec.curbArcs) {
        const arcSteps = Math.max(8, Math.ceil(Math.abs(aEnd - aStart) * 18));
        for (let s = 0; s < arcSteps; s++) {
          const a0 = aStart + ((aEnd - aStart) * s) / arcSteps;
          const a1 = aStart + ((aEnd - aStart) * (s + 1)) / arcSteps;
          const rC0 = spec.outerRadius - 0.04;
          const rC1 = spec.outerRadius + 0.16;

          const x00 = spec.cx + Math.cos(a0) * rC0;
          const z00 = spec.cz + Math.sin(a0) * rC0;
          const x01 = spec.cx + Math.cos(a0) * rC1;
          const z01 = spec.cz + Math.sin(a0) * rC1;
          const x10 = spec.cx + Math.cos(a1) * rC0;
          const z10 = spec.cz + Math.sin(a1) * rC0;
          const x11 = spec.cx + Math.cos(a1) * rC1;
          const z11 = spec.cz + Math.sin(a1) * rC1;

          const yA0 = sampleRotundaRoadwayWorldY(x00, z00, exaggeration) + 0.045;
          const yA1 = sampleRotundaRoadwayWorldY(x10, z10, exaggeration) + 0.045;
          pushQuad3D(
            cPos, cIdx,
            x00, yA0, z00,
            x10, yA1, z10,
            x11, yA1, z11,
            x01, yA0, z01,
            true
          );
        }
      }

      // Raised Curbed Triangular Y-Splitter Islands between every Entry & Exit Ramp Pair
      for (const isl of spec.splitterIslands) {
        const poly = isl.polygon;
        if (poly.length < 3) continue;
        const v2 = poly.map(([x, z]) => new THREE.Vector2(x, z));
        const area = THREE.ShapeUtils.area(v2);
        const ordered = area > 0 ? [...poly].reverse() : poly;
        const tris = THREE.ShapeUtils.triangulateShape(
          ordered.map(([x, z]) => new THREE.Vector2(x, z)),
          []
        );

        let icx = 0;
        let icz = 0;
        for (const [px, pz] of ordered) {
          icx += px;
          icz += pz;
        }
        icx /= ordered.length;
        icz /= ordered.length;

        const cBase = cPos.length / 3;
        const tBase = tPos.length / 3;
        for (let i = 0; i < ordered.length; i++) {
          const [px, pz] = ordered[i];
          const vy = sampleRotundaRoadwayWorldY(px, pz, exaggeration);
          cPos.push(px, vy + 0.075, pz);

          // Inset green planter core inside larger splitter islands
          const inX = icx + (px - icx) * 0.62;
          const inZ = icz + (pz - icz) * 0.62;
          const tvy = sampleRotundaRoadwayWorldY(inX, inZ, exaggeration);
          tPos.push(inX, tvy + 0.092, inZ);
        }

        for (const [ta, tb, tc] of tris) {
          cIdx.push(cBase + ta, cBase + tc, cBase + tb);
          if (ordered.length >= 4) {
            tIdx.push(tBase + ta, tBase + tc, tBase + tb);
          }
        }

        // Splitter curb side skirts down to roadway
        for (let i = 0; i < ordered.length; i++) {
          const [x0, z0] = ordered[i];
          const [x1, z1] = ordered[(i + 1) % ordered.length];
          const y0 = sampleRotundaRoadwayWorldY(x0, z0, exaggeration);
          const y1 = sampleRotundaRoadwayWorldY(x1, z1, exaggeration);
          pushQuad3D(
            cPos, cIdx,
            x0, y0 - 0.02, z0,
            x1, y1 - 0.02, z1,
            x1, y1 + 0.075, z1,
            x0, y0 + 0.075, z0
          );
        }
      }
    }

    // -------------------------------------------------------------------------
    // B. 6 Curved Tangential Flared Directional Entry & Exit Ramps per Rotunda
    // -------------------------------------------------------------------------
    const rmPos: number[] = [];
    const rmUv: number[] = [];
    const rmIdx: number[] = [];

    for (const spec of DAVAO_ROTUNDA_SPECS) {
      for (const ramp of spec.ramps) {
        const curvePts = ramp.points.map(
          ([x, z]) => new THREE.Vector3(x, 0, z)
        );
        const curve = new THREE.CatmullRomCurve3(curvePts, false, 'centripetal', 0.5);
        const STEPS = 28;
        const base = rmPos.length / 3;
        const halfW = ramp.width * 0.5;

        for (let s = 0; s <= STEPS; s++) {
          const f = s / STEPS;
          const pt = curve.getPoint(f);
          const tan = curve.getTangent(f);
          const tl = Math.hypot(tan.x, tan.z) || 1;
          const rx = -tan.z / tl;
          const rz = tan.x / tl;

          // Subtle width flare right as the ramp merges tangentially into the roundabout
          const ringEndFrac = ramp.direction === 'entry' ? f : 1 - f;
          const flare = 1 + smoothstep(0.62, 1.0, ringEndFrac) * 0.22;
          const hw = halfW * flare;

          const lx = pt.x - rx * hw;
          const lz = pt.z - rz * hw;
          const rrx = pt.x + rx * hw;
          const rrz = pt.z + rz * hw;

          const ly = sampleRotundaRoadwayWorldY(lx, lz, exaggeration) + 0.005;
          const rry = sampleRotundaRoadwayWorldY(rrx, rrz, exaggeration) + 0.005;

          const vCoord = ramp.direction === 'entry' ? f : 1 - f;
          rmPos.push(lx, ly, lz, rrx, rry, rrz);
          rmUv.push(0, vCoord, 1, vCoord);

          if (s < STEPS) {
            const idx = base + s * 2;
            rmIdx.push(idx, idx + 1, idx + 2, idx + 1, idx + 3, idx + 2);
          }
        }
      }
    }

    // Sweeping NW & NE Outer Sidewalk + Terracotta Bikeway Fillets around Times Beach Rotunda (matching Google Maps!)
    const filletCurves: Array<{ pts: Array<[number, number]>; hasBikeLane: boolean }> = [
      // NW fillet (hugging outer curve from Westbound Exit around to Tulip Drive Southbound Entry)
      {
        hasBikeLane: true,
        pts: [
          [-256.5, 334.62],
          [-249.5, 333.52],
          [-243.5, 332.58],
          [-239.0, 331.92],
          [-235.2, 330.82],
          [-233.32, 329.05],
          [-232.92, 326.2],
          [-233.15, 321.5],
          [-233.32, 318.2],
        ],
      },
      // NE fillet (hugging outer curve from Tulip Drive Northbound Exit around to Coastal Rd Westbound Entry)
      {
        hasBikeLane: false,
        pts: [
          [-231.58, 318.1],
          [-231.02, 321.8],
          [-230.28, 325.4],
          [-228.75, 327.72],
          [-225.8, 328.38],
          [-220.2, 327.85],
          [-214.5, 327.15],
        ],
      },
    ];

    for (const fc of filletCurves) {
      const curve = new THREE.CatmullRomCurve3(
        fc.pts.map(([x, z]) => new THREE.Vector3(x, 0, z)),
        false,
        'centripetal'
      );
      const F_STEPS = 26;
      for (let s = 0; s < F_STEPS; s++) {
        const f0 = s / F_STEPS;
        const f1 = (s + 1) / F_STEPS;
        const p0 = curve.getPoint(f0);
        const p1 = curve.getPoint(f1);
        const t0 = curve.getTangent(f0);
        const t1 = curve.getTangent(f1);
        // Outward normal away from roundabout center (-230.35, 330.65)
        let n0x = -t0.z;
        let n0z = t0.x;
        const l0 = Math.hypot(n0x, n0z) || 1;
        n0x /= l0;
        n0z /= l0;
        if (n0x * (p0.x - -230.35) + n0z * (p0.z - 330.65) < 0) {
          n0x = -n0x;
          n0z = -n0z;
        }
        let n1x = -t1.z;
        let n1z = t1.x;
        const l1 = Math.hypot(n1x, n1z) || 1;
        n1x /= l1;
        n1z /= l1;
        if (n1x * (p1.x - -230.35) + n1z * (p1.z - 330.65) < 0) {
          n1x = -n1x;
          n1z = -n1z;
        }

        const y0 = sampleRotundaRoadwayWorldY(p0.x, p0.z, exaggeration) + 0.035;
        const y1 = sampleRotundaRoadwayWorldY(p1.x, p1.z, exaggeration) + 0.035;

        // Concrete sidewalk band
        pushQuad3D(
          cPos, cIdx,
          p0.x, y0, p0.z,
          p1.x, y1, p1.z,
          p1.x + n1x * 0.28, y1, p1.z + n1z * 0.28,
          p0.x + n0x * 0.28, y0, p0.z + n0z * 0.28,
          true
        );

        if (fc.hasBikeLane) {
          pushQuad3D(
            bfPos, bfIdx,
            p0.x + n0x * 0.28, y0 + 0.004, p0.z + n0z * 0.28,
            p1.x + n1x * 0.28, y1 + 0.004, p1.z + n1z * 0.28,
            p1.x + n1x * 0.62, y1 + 0.004, p1.z + n1z * 0.62,
            p0.x + n0x * 0.62, y0 + 0.004, p0.z + n0z * 0.62,
            true
          );
        }
      }
    }

    // -------------------------------------------------------------------------
    // C. Continuous 2.7 km Grounded Coastal Road Esplanade, Seawall & Sloped Rock Riprap
    //    (Zero mid-air cutoffs anywhere — sloped rock revetment anchors down to y = -0.72 underwater!)
    // -------------------------------------------------------------------------
    const espCurve = new THREE.CatmullRomCurve3(
      CONTINUOUS_COASTAL_ESPLANADE_SPINE.map(([x, z]) => new THREE.Vector3(x, 0, z)),
      false,
      'centripetal'
    );
    const ESP_STEPS = 160;
    const ePos: number[] = [];
    const eUv: number[] = [];
    const eIdx: number[] = [];

    // 6 cross-section stations from landward road edge (U=0) to submerged sea-floor riprap toe (U=1)
    const crossOffsets = [
      { off: -0.08, u: 0.0, lift: 0.01 },  // 0: Flush tuck under southern Coastal Rd curb (zero dark seam!)
      { off: 0.34, u: 0.15, lift: 0.025 }, // 1: Green verge -> Terracotta bikeway edge
      { off: 1.18, u: 0.52, lift: 0.032 }, // 2: Outer edge of cream Coastal Road Sidewalk
      { off: 1.36, u: 0.58, lift: 0.095 }, // 3: Raised concrete wave-deflector seawall parapet crest
      { off: 1.48, u: 0.61, lift: -0.02 }, // 4: Upper rock riprap shoulder
      { off: 3.15, u: 1.0, lift: -999 },   // 5: Submerged rock riprap toe at y = -0.72 below sea level!
    ];
    const N_COLS = crossOffsets.length;

    let vRun = 0;
    let prevPt: THREE.Vector3 | null = null;

    for (let s = 0; s <= ESP_STEPS; s++) {
      const f = s / ESP_STEPS;
      const pt = espCurve.getPoint(f);
      const tan = espCurve.getTangent(f);
      if (prevPt) {
        vRun += Math.hypot(pt.x - prevPt.x, pt.z - prevPt.z) / 260;
      }
      prevPt = pt;

      // Seaward unit normal (+Z toward Davao Gulf)
      let outX = -tan.z;
      let outZ = tan.x;
      const ol = Math.hypot(outX, outZ) || 1;
      outX /= ol;
      outZ /= ol;
      if (outZ < 0) {
        outX = -outX;
        outZ = -outZ;
      }

      // Smooth end-taper over first & last 4% so the esplanade blends seamlessly into the coastal embankment
      const endTaper = Math.min(smoothstep(0, 0.04, f), smoothstep(0, 0.04, 1 - f));
      const roadY = sampleRotundaRoadwayWorldY(pt.x, pt.z, exaggeration);

      for (let c = 0; c < N_COLS; c++) {
        const specCol = crossOffsets[c];
        const off = specCol.off * (0.35 + 0.65 * endTaper);
        const vx = pt.x + outX * off;
        const vz = pt.z + outZ * off;
        const vy =
          specCol.lift < -100
            ? -0.72
            : roadY * endTaper +
              Math.max(0.05, sampleRenderedTerrainWorldY(vx, vz, exaggeration)) *
                (1 - endTaper) +
              specCol.lift * endTaper;
        ePos.push(vx, vy, vz);
        eUv.push(specCol.u, vRun);
      }

      if (s < ESP_STEPS) {
        const r0 = s * N_COLS;
        const r1 = (s + 1) * N_COLS;
        for (let c = 0; c < N_COLS - 1; c++) {
          eIdx.push(
            r0 + c,
            r0 + c + 1,
            r1 + c,
            r0 + c + 1,
            r1 + c + 1,
            r1 + c
          );
        }
      }
    }

    // -------------------------------------------------------------------------
    // D. Two Real Satellite-Matched Rock Riprap Breakwater Groynes Flanking Times Beach Rotunda
    // -------------------------------------------------------------------------
    const gPos: number[] = [];
    const gIdx: number[] = [];
    const breakwaters: Array<{ x0: number; z0: number; x1: number; z1: number; halfW: number }> = [
      // West breakwater finger visible in Google Maps Satellite just SW of Times Beach Roundabout
      { x0: -239.8, z0: 335.0, x1: -238.9, z1: 338.8, halfW: 0.48 },
      // East breakwater finger visible in Google Maps Satellite just SE of Times Beach Roundabout
      { x0: -222.2, z0: 331.4, x1: -220.4, z1: 334.9, halfW: 0.48 },
    ];

    for (const bw of breakwaters) {
      const dx = bw.x1 - bw.x0;
      const dz = bw.z1 - bw.z0;
      const len = Math.hypot(dx, dz) || 1;
      const rx = -dz / len;
      const rz = dx / len;
      const BW_STEPS = 8;
      const base = gPos.length / 3;

      for (let s = 0; s <= BW_STEPS; s++) {
        const f = s / BW_STEPS;
        const cx = bw.x0 + dx * f;
        const cz = bw.z0 + dz * f;
        const tipTaper = 1 - smoothstep(0.65, 1.0, f) * 0.48;
        const crestW = bw.halfW * 0.55 * tipTaper;
        const toeW = bw.halfW * 1.65 * tipTaper;
        const crestY = 0.24 * (1 - f * 0.42);
        const toeY = -0.55;

        // 4-point trapezoidal rock mound cross-section (left toe, left crest, right crest, right toe)
        gPos.push(
          cx - rx * toeW, toeY, cz - rz * toeW,
          cx - rx * crestW, crestY, cz - rz * crestW,
          cx + rx * crestW, crestY, cz + rz * crestW,
          cx + rx * toeW, toeY, cz + rz * toeW
        );

        if (s < BW_STEPS) {
          const b0 = base + s * 4;
          const b1 = base + (s + 1) * 4;
          for (let c = 0; c < 3; c++) {
            gIdx.push(b0 + c, b0 + c + 1, b1 + c, b0 + c + 1, b1 + c + 1, b1 + c);
          }
        }
      }
      // Seaward nose cap (+Z outward normal)
      const last = base + BW_STEPS * 4;
      gIdx.push(last, last + 1, last + 2, last, last + 2, last + 3);
    }

    // -------------------------------------------------------------------------
    // E. Paved Times Beach Waterfront Parking Plaza (West of Tulip Drive, matching Google Maps!)
    // -------------------------------------------------------------------------
    const plazaPoly: Array<[number, number]> = [
      [-248.5, 321.2],
      [-236.2, 319.8],
      [-236.0, 326.8],
      [-247.8, 329.2],
    ];
    const pPos: number[] = [];
    const pUv: number[] = [];
    const pIdx: number[] = [];
    const pTris = THREE.ShapeUtils.triangulateShape(
      plazaPoly.map(([x, z]) => new THREE.Vector2(x, z)),
      []
    );
    for (const [px, pz] of plazaPoly) {
      const py = Math.max(0.22, sampleRenderedTerrainWorldY(px, pz, exaggeration) + 0.085);
      pPos.push(px, py, pz);
      pUv.push((px - -248.5) / 6.2, (pz - 319.8) / 4.8);
    }
    for (let i = 0; i < plazaPoly.length; i++) {
      const [x0, z0] = plazaPoly[i];
      const [x1, z1] = plazaPoly[(i + 1) % plazaPoly.length];
      const dx = x1 - x0;
      const dz = z1 - z0;
      const len = Math.hypot(dx, dz) || 1;
      const nx = dz / len;
      const nz = -dx / len;
      const y0 = Math.max(0.22, sampleRenderedTerrainWorldY(x0, z0, exaggeration) + 0.095);
      const y1 = Math.max(0.22, sampleRenderedTerrainWorldY(x1, z1, exaggeration) + 0.095);
      pushQuad3D(
        cPos, cIdx,
        x0, y0, z0,
        x1, y1, z1,
        x1 + nx * 0.16, y1, z1 + nz * 0.16,
        x0 + nx * 0.16, y0, z0 + nz * 0.16,
        true
      );
    }
    for (const [a, b, c] of pTris) {
      const ax = pPos[a * 3 + 0];
      const az = pPos[a * 3 + 2];
      const e1x = pPos[b * 3 + 0] - ax;
      const e1z = pPos[b * 3 + 2] - az;
      const e2x = pPos[c * 3 + 0] - ax;
      const e2z = pPos[c * 3 + 2] - az;
      const ny = e1z * e2x - e1x * e2z;
      if (ny >= 0) {
        pIdx.push(a, b, c);
      } else {
        pIdx.push(a, c, b);
      }
    }

    const swapGeo = (
      mesh: THREE.Mesh,
      prev: THREE.BufferGeometry | null,
      pos: number[],
      idx: number[],
      uv?: number[]
    ): THREE.BufferGeometry => {
      if (prev) prev.dispose();
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      if (uv) {
        g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      }
      g.setIndex(idx);
      g.computeVertexNormals();
      g.computeBoundingSphere();
      mesh.geometry = g;
      return g;
    };

    dynamicRoadGeo = swapGeo(roundaboutMesh, dynamicRoadGeo, rPos, rIdx, rUv);
    dynamicRampGeo = swapGeo(rampMesh, dynamicRampGeo, rmPos, rmIdx, rmUv);
    dynamicCurbGeo = swapGeo(curbMesh, dynamicCurbGeo, cPos, cIdx);
    dynamicTurfGeo = swapGeo(turfMesh, dynamicTurfGeo, tPos, tIdx);
    dynamicBikeFilletGeo = swapGeo(bikeFilletMesh, dynamicBikeFilletGeo, bfPos, bfIdx);
    dynamicEsplanadeGeo = swapGeo(esplanadeMesh, dynamicEsplanadeGeo, ePos, eIdx, eUv);
    dynamicGroyneGeo = swapGeo(groyneMesh, dynamicGroyneGeo, gPos, gIdx);
    dynamicPlazaGeo = swapGeo(plazaMesh, dynamicPlazaGeo, pPos, pIdx, pUv);
  };

  const updateExaggeration = (exaggeration: number) => {
    rebuildDrapedGeometries(exaggeration);
    for (const pa of propAnchors) {
      const baseY = pa.useRoadGrade
        ? sampleRotundaRoadwayWorldY(pa.x, pa.z, exaggeration)
        : Math.max(0.2, sampleRenderedTerrainWorldY(pa.x, pa.z, exaggeration));
      pa.obj.position.set(pa.x, baseY + pa.yOff, pa.z);
    }
  };

  updateExaggeration(initialExaggeration);

  const updateNightLighting = (nightStrength: number) => {
    warmLuminaireMat.emissiveIntensity = 0.22 + nightStrength * 3.8;
  };

  const setVisible = (buildingsVisible: boolean, roadsVisible: boolean) => {
    roadsSubgroup.visible = roadsVisible;
    structuresSubgroup.visible = buildingsVisible || roadsVisible;
  };

  const dispose = () => {
    dynamicRoadGeo?.dispose();
    dynamicRampGeo?.dispose();
    dynamicCurbGeo?.dispose();
    dynamicTurfGeo?.dispose();
    dynamicBikeFilletGeo?.dispose();
    dynamicEsplanadeGeo?.dispose();
    dynamicGroyneGeo?.dispose();
    dynamicPlazaGeo?.dispose();
    for (const d of disposables) d.dispose();
  };

  return {
    group,
    updateExaggeration,
    updateNightLighting,
    setVisible,
    dispose,
  };
}
