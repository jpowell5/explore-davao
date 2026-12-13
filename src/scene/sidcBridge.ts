import * as THREE from 'three';
import { sampleRenderedTerrainWorldY } from './davaoGeo';
import { sampleRotundaRoadwayWorldY } from './timesBeachEsplanade';
import {
  CSM_MID_CASCADE_SHADOW_LAYER,
  enableCsmCascadeLayers,
} from './hardwareRenderingPipeline';
import type { CityTextureAtlas } from './textures';

/**
 * Samal Island–Davao City Connector (SIDC) Extradosed Bridge
 *
 * Real-world engineering & geographic alignment (1 world unit = 10 meters):
 * - Western Approach & Directional Interchange (Davao City, Brgy. Vicente Hizon Sr.):
 *   Joins at grade onto R. Castillo Street, Daang Maharlika (Davao–Agusan National Highway),
 *   and J. P. Laurel Avenue at the R. Castillo–Daang Maharlika junction (~7.1040°N, 125.6441°E),
 *   crossing the Vicente Hizon coastline between Lanang Aplaya Resort and Azuela Cove.
 * - Marine Crossing (Pakiputan Strait):
 *   4-lane divided box-girder extradosed bridge (24m / 2.40u deck width) with a 275m (27.5u)
 *   main navigation span, >= 47m (4.70u) vertical navigational clearance above sea level,
 *   two CAAP-compliant ~75m (7.5u) twin-shaft extradosed pylons with harped stay-cable fans,
 *   haunched prestressed box girders, and ship-impact fender dolphins.
 * - Eastern Approach & Limao Roundabout (Samal Island, Brgy. Limao / Caliclic border):
 *   Lands between Paradise Island Park & Beach Resort and Costa Marina Beach Resort,
 *   rising onto the Limao limestone plateau to join the Samal Circumferential Road
 *   (Babak–Samal–Kaputian Rd) via the landscaped Limao Roundabout (~7.0990°N, 125.6678°E).
 */

export interface BridgeSplinePoint {
  x: number;
  y: number;
  z: number;
  tx: number;
  tz: number;
  rx: number;
  rz: number;
  s: number;
}

export interface BridgePierSpec {
  x: number;
  z: number;
  topY: number;
  bottomY: number;
  groundY: number;
  rotY: number;
  isMarine: boolean;
  deckWidth: number;
}

export interface BridgeLampPlacement {
  x: number;
  y: number;
  z: number;
  rotY: number;
}

export const SIDC_PYLON_WEST_XZ = { x: 474.12, z: -315.62 } as const;
export const SIDC_MAIN_SPAN_CENTER_XZ = { x: 487.5, z: -312.54 } as const;
export const SIDC_PYLON_EAST_XZ = { x: 500.88, z: -309.46 } as const;
export const SIDC_LIMAO_ROUNDABOUT_XZ = { x: 607.55, z: -286.85 } as const;
export const SIDC_DAVAO_JUNCTION_XZ = { x: 345.2, z: -342.1 } as const;

export const SIDC_DECK_WIDTH = 2.4; // 24m 4-lane divided carriageway + walkways
export const SIDC_RAMP_WIDTH = 1.18; // 11.8m 2-lane directional approach ramps

const MAIN_SPINE_CONTROL_XZ: ReadonlyArray<readonly [number, number]> = [
  [362.0, -337.6], // s=0: Vicente Hizon 4-lane viaduct merge east of R. Castillo / Maharlika junction
  [388.0, -333.8], // Mid Vicente Hizon terrestrial viaduct
  [415.8, -329.0], // Davao City mainland shoreline (between Lanang Aplaya & Azuela Cove)
  [446.0, -322.1], // Western Pakiputan Strait marine viaduct
  [SIDC_PYLON_WEST_XZ.x, SIDC_PYLON_WEST_XZ.z], // West Main Extradosed Pylon
  [SIDC_MAIN_SPAN_CENTER_XZ.x, SIDC_MAIN_SPAN_CENTER_XZ.z], // Center of 275m Navigation Channel
  [SIDC_PYLON_EAST_XZ.x, SIDC_PYLON_EAST_XZ.z], // East Main Extradosed Pylon
  [530.0, -302.7], // Eastern Pakiputan Strait / Paradise Reef marine viaduct
  [558.9, -296.0], // Samal Island shoreline (between Paradise Island & Costa Marina)
  [578.0, -292.1], // Limao coastal bluff viaduct
  [588.5, -290.15], // Limao plateau east abutment transition
  [597.4, -288.6], // West Y-splitter collar entering Limao Roundabout flared entry/exit ramps
];

/**
 * Three western highway interchange ramps tying seamlessly into exact OpenStreetMap
 * highway alignments at the R. Castillo – Daang Maharlika – J. P. Laurel junction.
 */
export const SIDC_WESTERN_RAMPS_XZ: ReadonlyArray<{
  id: 'jp-laurel' | 'r-castillo' | 'daang-maharlika';
  name: string;
  pts: ReadonlyArray<readonly [number, number]>;
}> = [
  {
    id: 'jp-laurel',
    name: 'J. P. Laurel Avenue Approach',
    pts: [
      [333.5, -338.0], // Exact OSM J. P. Laurel Ave node
      [338.7, -339.3], // Exact OSM J. P. Laurel Ave node
      [345.2, -342.1], // Exact OSM R. Castillo / J. P. Laurel / Maharlika junction
      [351.8, -340.3],
      [357.2, -338.8],
      [362.0, -337.6], // Merge into 4-lane SIDC viaduct
    ],
  },
  {
    id: 'r-castillo',
    name: 'R. Castillo Street Ramp',
    pts: [
      [334.5, -328.1], // Exact OSM R. Castillo St node
      [339.3, -334.8], // Exact OSM R. Castillo St node
      [343.8, -337.2],
      [349.6, -338.1],
      [356.0, -338.0],
      [362.0, -337.6], // Merge into 4-lane SIDC viaduct
    ],
  },
  {
    id: 'daang-maharlika',
    name: 'Daang Maharlika (Davao–Agusan Hwy) Ramp',
    pts: [
      [361.2, -360.9], // Exact OSM Davao–Agusan National Highway node
      [354.5, -352.5], // Exact OSM Davao–Agusan National Highway node
      [350.6, -346.6],
      [352.2, -342.2],
      [356.6, -339.3],
      [362.0, -337.6], // Merge into 4-lane SIDC viaduct
    ],
  },
];

/**
 * North & South Circumferential Road Y-splitter ramps are rendered cleanly by
 * `limao-sidc-rotunda` in `timesBeachEsplanade.ts` with zero double-highway overlap.
 */
const LIMAO_CIRCUMFERENTIAL_TIES_XZ: ReadonlyArray<ReadonlyArray<readonly [number, number]>> = [];

function smoothstep01(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
}

/**
 * Evaluates the exact 3D elevation profile along the main 4-lane SIDC spine
 * from Davao Vicente Hizon merge (u=0) across Pakiputan Strait to Limao Roundabout (u=1).
 * Adapts cleanly to any terrainExaggeration setting while guaranteeing >= 47m (4.70u)
 * navigational clearance over Pakiputan Strait and flush touchdown on Samal Circumferential Rd.
 */
export function evaluateSidcMainDeckY(
  x: number,
  z: number,
  uAlongSpine: number,
  exaggeration: number
): number {
  const mergeGroundY = sampleRenderedTerrainWorldY(362.0, -337.6, exaggeration);
  const westMergeY = mergeGroundY + 1.85;

  const eastTargetY = sampleRotundaRoadwayWorldY(
    597.4,
    -288.6,
    exaggeration
  );

  // Main navigation span deck height: 4.98u (49.8m ASL -> 47.4m clear soffit) at 1.0x exaggeration,
  // scaling smoothly upward if terrain exaggeration lifts the 55m Limao plateau higher.
  const navSpanDeckY = Math.max(
    4.98,
    4.98 + Math.max(0, eastTargetY - 5.61) * 0.36
  );

  let baseY: number;
  if (uAlongSpine <= 0.515) {
    // Smooth climb from Davao Vicente Hizon merge (u=0) up to Pakiputan Strait main span (u=0.515)
    const t = smoothstep01(uAlongSpine / 0.515);
    // Gentle parabolic extradosed camber peaking at the 275m navigation channel center
    const camber = Math.sin(t * Math.PI) * 0.12;
    baseY = westMergeY + (navSpanDeckY - westMergeY) * t + camber;
  } else {
    // Smooth grade from Pakiputan Strait main span (u=0.515) onto Limao Roundabout (u=1.0)
    const t = smoothstep01((uAlongSpine - 0.515) / (1 - 0.515));
    baseY = navSpanDeckY + (eastTargetY - navSpanDeckY) * t;
  }

  // Ensure terrestrial viaduct & bluff approach never clip rising terrain on either coast
  const localTerrainY = sampleRenderedTerrainWorldY(x, z, exaggeration);
  let minClearance = 0.155;
  if (uAlongSpine < 0.25) {
    minClearance = 1.45; // Clear 1-2F buildings & local streets in Vicente Hizon
  } else if (uAlongSpine > 0.78) {
    // Smoothly taper viaduct clearance over Limao bluff down to at-grade 0.155u at roundabout throat
    const landT = smoothstep01((uAlongSpine - 0.84) / 0.16);
    minClearance = 1.05 * (1 - landT) + 0.155 * landT;
  }

  return Math.max(baseY, localTerrainY + minClearance);
}

/**
 * Computes structural box-girder underside depth (world units) at (x, z),
 * featuring authentic extradosed parabolic haunches over the West & East Main Pylons.
 */
export function evaluateSidcGirderDepth(x: number, z: number): number {
  const baseDepth = 0.24; // 2.4m prestressed concrete box girder
  const dW = Math.hypot(x - SIDC_PYLON_WEST_XZ.x, z - SIDC_PYLON_WEST_XZ.z);
  const dE = Math.hypot(x - SIDC_PYLON_EAST_XZ.x, z - SIDC_PYLON_EAST_XZ.z);
  const haunchW = Math.exp(-(dW * dW) / (7.5 * 7.5)) * 0.34;
  const haunchE = Math.exp(-(dE * dE) / (7.5 * 7.5)) * 0.34;
  return baseDepth + Math.max(haunchW, haunchE);
}

/**
 * Samples the completed SIDC Bridge alignments (main spine + 3 western highway ramps),
 * piers, lamps, and traffic polylines for a given terrain exaggeration.
 */
export function computeSidcBridgeLayout(exaggeration: number): {
  mainSpine: BridgeSplinePoint[];
  ramps: BridgeSplinePoint[][];
  circumferentialTies: BridgeSplinePoint[][];
  piers: BridgePierSpec[];
  lamps: BridgeLampPlacement[];
  pylonWestDeckY: number;
  pylonEastDeckY: number;
  pylonWestTopY: number;
  pylonEastTopY: number;
  navClearanceWorldY: number;
} {
  // 1. Sample smooth Catmull-Rom 2D XZ curve for main 4-lane spine
  const curvePts3 = MAIN_SPINE_CONTROL_XZ.map(
    ([x, z]) => new THREE.Vector3(x, 0, z)
  );
  const mainCurve = new THREE.CatmullRomCurve3(curvePts3, false, 'centripetal', 0.35);
  const MAIN_SEGMENTS = 128;
  const rawMainPts = mainCurve.getSpacedPoints(MAIN_SEGMENTS);

  const mainSpine: BridgeSplinePoint[] = [];
  let accumS = 0;
  for (let i = 0; i < rawMainPts.length; i++) {
    const p = rawMainPts[i];
    const prev = rawMainPts[Math.max(0, i - 1)];
    const next = rawMainPts[Math.min(rawMainPts.length - 1, i + 1)];
    if (i > 0) {
      accumS += Math.hypot(p.x - prev.x, p.z - prev.z);
    }
    const dx = next.x - prev.x;
    const dz = next.z - prev.z;
    const len = Math.hypot(dx, dz) || 1;
    const tx = dx / len;
    const tz = dz / len;
    const rx = -tz;
    const rz = tx;
    const u = i / (rawMainPts.length - 1);
    const y = evaluateSidcMainDeckY(p.x, p.z, u, exaggeration);
    mainSpine.push({ x: p.x, y, z: p.z, tx, tz, rx, rz, s: accumS });
  }

  const mergeY = mainSpine[0].y;

  // 2. Sample the 3 Western Highway Interchange Ramps (touching down flush at grade)
  const ramps: BridgeSplinePoint[][] = SIDC_WESTERN_RAMPS_XZ.map((rampSpec) => {
    const c3 = rampSpec.pts.map(([x, z]) => new THREE.Vector3(x, 0, z));
    const rc = new THREE.CatmullRomCurve3(c3, false, 'centripetal', 0.4);
    const rPts = rc.getSpacedPoints(32);
    const out: BridgeSplinePoint[] = [];
    let rs = 0;
    for (let i = 0; i < rPts.length; i++) {
      const p = rPts[i];
      const prev = rPts[Math.max(0, i - 1)];
      const next = rPts[Math.min(rPts.length - 1, i + 1)];
      if (i > 0) rs += Math.hypot(p.x - prev.x, p.z - prev.z);
      const dx = next.x - prev.x;
      const dz = next.z - prev.z;
      const len = Math.hypot(dx, dz) || 1;
      const tx = dx / len;
      const tz = dz / len;
      const u = i / (rPts.length - 1);
      const groundY = sampleRenderedTerrainWorldY(p.x, p.z, exaggeration);
      const startRoadY = groundY + 0.145;
      // Stay flush along existing highway for initial tie-in (u <= 0.18), then smoothly climb to mergeY
      const climbT = smoothstep01((u - 0.16) / 0.84);
      const y = Math.max(
        groundY + 0.145,
        startRoadY * (1 - climbT) + mergeY * climbT
      );
      out.push({ x: p.x, y, z: p.z, tx, tz, rx: -tz, rz: tx, s: rs });
    }
    return out;
  });

  // 3. Sample Limao Circumferential Road North & South Tie-In Flares
  const circumferentialTies: BridgeSplinePoint[][] = LIMAO_CIRCUMFERENTIAL_TIES_XZ.map(
    (tiePts) => {
      const c3 = tiePts.map(([x, z]) => new THREE.Vector3(x, 0, z));
      const tc = new THREE.CatmullRomCurve3(c3, false, 'centripetal', 0.4);
      const tPts = tc.getSpacedPoints(14);
      let ts = 0;
      return tPts.map((p, i) => {
        const prev = tPts[Math.max(0, i - 1)];
        const next = tPts[Math.min(tPts.length - 1, i + 1)];
        if (i > 0) ts += Math.hypot(p.x - prev.x, p.z - prev.z);
        const dx = next.x - prev.x;
        const dz = next.z - prev.z;
        const len = Math.hypot(dx, dz) || 1;
        const tx = dx / len;
        const tz = dz / len;
        const y = sampleRenderedTerrainWorldY(p.x, p.z, exaggeration) + 0.155;
        return { x: p.x, y, z: p.z, tx, tz, rx: -tz, rz: tx, s: ts };
      });
    }
  );

  // 4. Locate Pylon W, Main Span Center, and Pylon E exact deck elevations
  const findNearestY = (targetX: number, targetZ: number): number => {
    let bestD = Infinity;
    let bestY = 4.95;
    for (const pt of mainSpine) {
      const d = Math.hypot(pt.x - targetX, pt.z - targetZ);
      if (d < bestD) {
        bestD = d;
        bestY = pt.y;
      }
    }
    return bestY;
  };

  const pylonWestDeckY = findNearestY(SIDC_PYLON_WEST_XZ.x, SIDC_PYLON_WEST_XZ.z);
  const pylonEastDeckY = findNearestY(SIDC_PYLON_EAST_XZ.x, SIDC_PYLON_EAST_XZ.z);
  const spanCenterDeckY = findNearestY(
    SIDC_MAIN_SPAN_CENTER_XZ.x,
    SIDC_MAIN_SPAN_CENTER_XZ.z
  );
  const navClearanceWorldY =
    spanCenterDeckY -
    evaluateSidcGirderDepth(SIDC_MAIN_SPAN_CENTER_XZ.x, SIDC_MAIN_SPAN_CENTER_XZ.z);

  // Extradosed pylons rise +2.68u (26.8m) above deck -> ~7.58u (75.8m ASL at 1.0x, within CAAP 73-77m limit)
  const pylonWestTopY = pylonWestDeckY + 2.68;
  const pylonEastTopY = pylonEastDeckY + 2.68;

  // 5. Generate Viaduct Piers (keeping 275m navigation span & 122m extradosed cable side-spans clear,
  //    placing anchor piers right at the outer stay-cable ends followed by uniform 62m viaduct spans)
  const piers: BridgePierSpec[] = [];
  let lastPierS = -10;
  for (let i = 1; i < mainSpine.length - 1; i++) {
    const pt = mainSpine[i];
    const groundY = sampleRenderedTerrainWorldY(pt.x, pt.z, exaggeration);
    const clearanceAboveGround = pt.y - groundY;
    if (clearanceAboveGround < 0.72) continue; // At-grade embankment near Limao Roundabout

    const dPylonW = Math.hypot(pt.x - SIDC_PYLON_WEST_XZ.x, pt.z - SIDC_PYLON_WEST_XZ.z);
    const dPylonE = Math.hypot(pt.x - SIDC_PYLON_EAST_XZ.x, pt.z - SIDC_PYLON_EAST_XZ.z);
    const dCenter = Math.hypot(
      pt.x - SIDC_MAIN_SPAN_CENTER_XZ.x,
      pt.z - SIDC_MAIN_SPAN_CENTER_XZ.z
    );

    // Keep the entire 275m main span (between Pylon W & Pylon E) and 120m extradosed side-spans clear!
    if (dCenter < 14.8 || dPylonW < 12.1 || dPylonE < 12.1) continue;

    if (pt.s - lastPierS >= 6.1) {
      lastPierS = pt.s;
      const isMarine = groundY < 0.08;
      const girderDepth = evaluateSidcGirderDepth(pt.x, pt.z);
      piers.push({
        x: pt.x,
        z: pt.z,
        topY: pt.y - girderDepth,
        bottomY: Math.min(groundY - 1.35, isMarine ? -2.4 : groundY - 1.35),
        groundY,
        rotY: Math.atan2(pt.tx, pt.tz),
        isMarine,
        deckWidth: SIDC_DECK_WIDTH,
      });
    }
  }

  // Add single-column piers under elevated sections of the 3 western ramps
  for (const ramp of ramps) {
    let lastRampPierS = 3.0;
    for (let i = 2; i < ramp.length - 3; i++) {
      const pt = ramp[i];
      const groundY = sampleRenderedTerrainWorldY(pt.x, pt.z, exaggeration);
      if (pt.y - groundY < 0.88) continue; // Handled by solid concrete ramp abutment wall
      if (pt.s - lastRampPierS >= 6.4) {
        lastRampPierS = pt.s;
        piers.push({
          x: pt.x,
          z: pt.z,
          topY: pt.y - 0.2,
          bottomY: groundY - 1.2,
          groundY,
          rotY: Math.atan2(pt.tx, pt.tz),
          isMarine: false,
          deckWidth: SIDC_RAMP_WIDTH,
        });
      }
    }
  }

  // 6. Generate Highway Streetlamp Placements along Main Median & Ramps
  const lamps: BridgeLampPlacement[] = [];
  let lastLampS = 2.0;
  for (const pt of mainSpine) {
    if (pt.s - lastLampS >= 8.2) {
      lastLampS = pt.s;
      const rotY = Math.atan2(pt.rx, pt.rz);
      lamps.push({ x: pt.x, y: pt.y + 0.12, z: pt.z, rotY });
      lamps.push({ x: pt.x, y: pt.y + 0.12, z: pt.z, rotY: rotY + Math.PI });
    }
  }
  for (const ramp of ramps) {
    let lastRLamp = 4.0;
    for (const pt of ramp) {
      if (pt.s - lastRLamp >= 10.5) {
        lastRLamp = pt.s;
        lamps.push({
          x: pt.x + pt.rx * (SIDC_RAMP_WIDTH * 0.46),
          y: pt.y + 0.1,
          z: pt.z + pt.rz * (SIDC_RAMP_WIDTH * 0.46),
          rotY: Math.atan2(-pt.rx, -pt.rz),
        });
      }
    }
  }

  return {
    mainSpine,
    ramps,
    circumferentialTies,
    piers,
    lamps,
    pylonWestDeckY,
    pylonEastDeckY,
    pylonWestTopY,
    pylonEastTopY,
    navClearanceWorldY,
  };
}

/**
 * Checks whether an existing OSM building footprint lies directly inside the narrow
 * terrestrial right-of-way of the SIDC Bridge / Western Interchange Ramps / Limao Roundabout
 * so low shacks or warehouses do not poke through ramps or viaduct columns.
 */
export function isBuildingClearedBySidcRightOfWay(
  x: number,
  z: number,
  buildingHeightWorldUnits = 1.0
): boolean {
  if (x < 332 || x > 616 || z < -366 || z > -272) return false;

  // Limao Roundabout & Y-splitter ramp clearance zone
  if (
    Math.hypot(x - SIDC_LIMAO_ROUNDABOUT_XZ.x, z - SIDC_LIMAO_ROUNDABOUT_XZ.z) <
    9.5
  ) {
    return true;
  }

  // Distance to main spine terrestrial segments (Davao Vicente Hizon & Samal Limao)
  for (let i = 0; i < MAIN_SPINE_CONTROL_XZ.length - 1; i++) {
    const [x1, z1] = MAIN_SPINE_CONTROL_XZ[i];
    const [x2, z2] = MAIN_SPINE_CONTROL_XZ[i + 1];
    // Skip open water segments
    if (x1 > 422 && x2 < 554) continue;
    const dx = x2 - x1;
    const dz = z2 - z1;
    const lenSq = dx * dx + dz * dz || 1;
    const t = Math.max(0, Math.min(1, ((x - x1) * dx + (z - z1) * dz) / lenSq));
    const px = x1 + dx * t;
    const pz = z1 + dz * t;
    const dist = Math.hypot(x - px, z - pz);
    if (dist < 1.75 || (buildingHeightWorldUnits > 1.35 && dist < 2.3)) {
      return true;
    }
  }

  // Distance to the 3 Western Interchange Ramps
  for (const ramp of SIDC_WESTERN_RAMPS_XZ) {
    for (let i = 0; i < ramp.pts.length - 1; i++) {
      const [x1, z1] = ramp.pts[i];
      const [x2, z2] = ramp.pts[i + 1];
      const dx = x2 - x1;
      const dz = z2 - z1;
      const lenSq = dx * dx + dz * dz || 1;
      const t = Math.max(0, Math.min(1, ((x - x1) * dx + (z - z1) * dz) / lenSq));
      const dist = Math.hypot(x - (x1 + dx * t), z - (z1 + dz * t));
      if (dist < 1.25) return true;
    }
  }

  return false;
}

interface MeshAccum {
  pos: number[];
  uv: number[];
  idx: number[];
}

function createAccum(): MeshAccum {
  return { pos: [], uv: [], idx: [] };
}

function pushQuad(
  acc: MeshAccum,
  x0: number, y0: number, z0: number,
  x1: number, y1: number, z1: number,
  x2: number, y2: number, z2: number,
  x3: number, y3: number, z3: number,
  u0 = 0, v0 = 0, u1 = 1, v1 = 1
) {
  const base = acc.pos.length / 3;
  acc.pos.push(
    x0, y0, z0,
    x1, y1, z1,
    x2, y2, z2,
    x3, y3, z3
  );
  acc.uv.push(u0, v0, u1, v0, u1, v1, u0, v1);
  acc.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
}

function finalizeAccumGeo(acc: MeshAccum): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(acc.pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(acc.uv, 2));
  if (acc.pos.length / 3 > 65535) {
    geo.setIndex(new THREE.Uint32BufferAttribute(acc.idx, 1));
  } else {
    geo.setIndex(new THREE.Uint16BufferAttribute(acc.idx, 1));
  }
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

export function buildBridgeMeshesForExaggeration(exaggeration: number): {
  asphaltGeo: THREE.BufferGeometry;
  concreteBoxGeo: THREE.BufferGeometry;
  whiteParapetGeo: THREE.BufferGeometry;
  roundaboutIslandGeo: THREE.BufferGeometry;
  layout: ReturnType<typeof computeSidcBridgeLayout>;
} {
  const layout = computeSidcBridgeLayout(exaggeration);
  const asphaltAcc = createAccum();
  const concreteAcc = createAccum();
  const parapetAcc = createAccum();
  const islandAcc = createAccum();

  // Helper to emit a complete 3D bridge/ramp ribbon (asphalt top, parapets, haunched box girder or embankment)
  const emitBridgeRibbon = (
    pts: BridgeSplinePoint[],
    roadWidth: number,
    hasCentralMedian: boolean,
    isElevatedSpine: boolean
  ) => {
    const halfW = roadWidth * 0.5;
    const baseAsphalt = asphaltAcc.pos.length / 3;

    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      const lx = p.x - p.rx * halfW;
      const lz = p.z - p.rz * halfW;
      const rx = p.x + p.rx * halfW;
      const rz = p.z + p.rz * halfW;
      asphaltAcc.pos.push(lx, p.y, lz, rx, p.y, rz);
      const vCoord = p.s * (isElevatedSpine ? 0.18 : 0.22);
      asphaltAcc.uv.push(0, vCoord, 1, vCoord);

      if (i < pts.length - 1) {
        const v = baseAsphalt + i * 2;
        // Upward normal (+Y) in Three.js RH space: (right_i - left_i) x (left_{i+1} - left_i) = (+Z) x (+X) = +Y
        asphaltAcc.idx.push(v, v + 1, v + 2, v + 1, v + 3, v + 2);
      }
    }

    for (let i = 0; i < pts.length - 1; i++) {
      const p0 = pts[i];
      const p1 = pts[i + 1];
      const g0 = sampleRenderedTerrainWorldY(p0.x, p0.z, exaggeration);
      const g1 = sampleRenderedTerrainWorldY(p1.x, p1.z, exaggeration);
      const clear0 = p0.y - g0;
      const clear1 = p1.y - g1;

      const d0 = isElevatedSpine ? evaluateSidcGirderDepth(p0.x, p0.z) : 0.2;
      const d1 = isElevatedSpine ? evaluateSidcGirderDepth(p1.x, p1.z) : 0.2;

      // Outer white aerodynamic concrete crash barriers + deck edge cantilevers
      if (clear0 > 0.22 || clear1 > 0.22 || isElevatedSpine) {
        const pHalfOut = halfW + 0.09;
        const pHalfIn = halfW - 0.01;
        const barH = 0.11;

        for (const side of [-1, 1]) {
          const ox0 = p0.x + p0.rx * side * pHalfOut;
          const oz0 = p0.z + p0.rz * side * pHalfOut;
          const ox1 = p1.x + p1.rx * side * pHalfOut;
          const oz1 = p1.z + p1.rz * side * pHalfOut;

          const ix0 = p0.x + p0.rx * side * pHalfIn;
          const iz0 = p0.z + p0.rz * side * pHalfIn;
          const ix1 = p1.x + p1.rx * side * pHalfIn;
          const iz1 = p1.z + p1.rz * side * pHalfIn;

          // Outer fascia + crash barrier face
          if (side === 1) {
            pushQuad(
              parapetAcc,
              ox0, p0.y - 0.1, oz0,
              ox1, p1.y - 0.1, oz1,
              ox1, p1.y + barH, oz1,
              ox0, p0.y + barH, oz0
            );
            pushQuad(
              parapetAcc,
              ix1, p1.y, iz1,
              ix0, p0.y, iz0,
              ix0, p0.y + barH, iz0,
              ix1, p1.y + barH, iz1
            );
            pushQuad(
              parapetAcc,
              ix0, p0.y + barH, iz0,
              ox0, p0.y + barH, oz0,
              ox1, p1.y + barH, oz1,
              ix1, p1.y + barH, iz1
            );
          } else {
            pushQuad(
              parapetAcc,
              ox1, p1.y - 0.1, oz1,
              ox0, p0.y - 0.1, oz0,
              ox0, p0.y + barH, oz0,
              ox1, p1.y + barH, oz1
            );
            pushQuad(
              parapetAcc,
              ix0, p0.y, iz0,
              ix1, p1.y, iz1,
              ix1, p1.y + barH, iz1,
              ix0, p0.y + barH, iz0
            );
            pushQuad(
              parapetAcc,
              ox0, p0.y + barH, oz0,
              ix0, p0.y + barH, iz0,
              ix1, p1.y + barH, iz1,
              ox1, p1.y + barH, oz1
            );
          }
        }
      }

      // Central concrete Jersey median divider along 4-lane main deck
      if (hasCentralMedian) {
        const mHalf = 0.045;
        const mH = 0.09;
        const ml0x = p0.x - p0.rx * mHalf, ml0z = p0.z - p0.rz * mHalf;
        const mr0x = p0.x + p0.rx * mHalf, mr0z = p0.z + p0.rz * mHalf;
        const ml1x = p1.x - p1.rx * mHalf, ml1z = p1.z - p1.rz * mHalf;
        const mr1x = p1.x + p1.rx * mHalf, mr1z = p1.z + p1.rz * mHalf;
        pushQuad(parapetAcc, ml0x, p0.y + mH, ml0z, ml1x, p1.y + mH, ml1z, mr1x, p1.y + mH, mr1z, mr0x, p0.y + mH, mr0z);
        pushQuad(parapetAcc, mr0x, p0.y, mr0z, mr1x, p1.y, mr1z, mr1x, p1.y + mH, mr1z, mr0x, p0.y + mH, mr0z);
        pushQuad(parapetAcc, ml1x, p1.y, ml1z, ml0x, p0.y, ml0z, ml0x, p0.y + mH, ml0z, ml1x, p1.y + mH, ml1z);
      }

      // Underside trapezoidal prestressed box girder OR grounded concrete abutment embankment
      const isAbutmentZone = !isElevatedSpine && (clear0 < 0.92 || clear1 < 0.92) && (clear0 > 0.17 || clear1 > 0.17);
      const isEastAbutment = isElevatedSpine && clear0 < 0.95 && clear0 > 0.18;

      if (isAbutmentZone || isEastAbutment) {
        // Solid grounded concrete retaining walls down into terrain
        const wHalf = halfW * 0.96;
        const b0 = g0 - 0.35;
        const b1 = g1 - 0.35;
        const rx0 = p0.x + p0.rx * wHalf, rz0 = p0.z + p0.rz * wHalf;
        const rx1 = p1.x + p1.rx * wHalf, rz1 = p1.z + p1.rz * wHalf;
        const lx0 = p0.x - p0.rx * wHalf, lz0 = p0.z - p0.rz * wHalf;
        const lx1 = p1.x - p1.rx * wHalf, lz1 = p1.z - p1.rz * wHalf;
        pushQuad(concreteAcc, rx0, b0, rz0, rx1, b1, rz1, rx1, p1.y - 0.04, rz1, rx0, p0.y - 0.04, rz0);
        pushQuad(concreteAcc, lx1, b1, lz1, lx0, b0, lz0, lx0, p0.y - 0.04, lz0, lx1, p1.y - 0.04, lz1);
      } else if (clear0 > 0.25 || clear1 > 0.25) {
        // Trapezoidal prestressed box-girder spine underneath elevated spans
        const topHalf = halfW * 0.78;
        const botHalf = halfW * 0.52;
        const yBot0 = p0.y - d0;
        const yBot1 = p1.y - d1;

        const tr0x = p0.x + p0.rx * topHalf, tr0z = p0.z + p0.rz * topHalf;
        const tr1x = p1.x + p1.rx * topHalf, tr1z = p1.z + p1.rz * topHalf;
        const tl0x = p0.x - p0.rx * topHalf, tl0z = p0.z - p0.rz * topHalf;
        const tl1x = p1.x - p1.rx * topHalf, tl1z = p1.z - p1.rz * topHalf;

        const br0x = p0.x + p0.rx * botHalf, br0z = p0.z + p0.rz * botHalf;
        const br1x = p1.x + p1.rx * botHalf, br1z = p1.z + p1.rz * botHalf;
        const bl0x = p0.x - p0.rx * botHalf, bl0z = p0.z - p0.rz * botHalf;
        const bl1x = p1.x - p1.rx * botHalf, bl1z = p1.z - p1.rz * botHalf;

        // Right inclined web, left inclined web, and bottom soffit plate
        pushQuad(concreteAcc, br0x, yBot0, br0z, br1x, yBot1, br1z, tr1x, p1.y - 0.06, tr1z, tr0x, p0.y - 0.06, tr0z);
        pushQuad(concreteAcc, bl1x, yBot1, bl1z, bl0x, yBot0, bl0z, tl0x, p0.y - 0.06, tl0z, tl1x, p1.y - 0.06, tl1z);
        pushQuad(concreteAcc, bl0x, yBot0, bl0z, bl1x, yBot1, bl1z, br1x, yBot1, br1z, br0x, yBot0, br0z);
      }
    }
  };

  emitBridgeRibbon(layout.mainSpine, SIDC_DECK_WIDTH, true, true);
  for (const ramp of layout.ramps) {
    emitBridgeRibbon(ramp, SIDC_RAMP_WIDTH, false, false);
  }
  for (const tie of layout.circumferentialTies) {
    emitBridgeRibbon(tie, 1.18, false, false);
  }

  // Landscaped central island & monument plinth base inside Limao Roundabout
  // (1-way circulatory lanes, brick truck apron, splitter islands & flared ramps are built by timesBeachEsplanade.ts)
  const rCx = SIDC_LIMAO_ROUNDABOUT_XZ.x;
  const rCz = SIDC_LIMAO_ROUNDABOUT_XZ.z;
  const RING_SEGS = 36;
  const innerR = 1.22;
  const hubRoadY = sampleRotundaRoadwayWorldY(rCx, rCz, exaggeration);
  const centerY = hubRoadY + 0.12;
  const islandCenterIdx = islandAcc.pos.length / 3;
  islandAcc.pos.push(rCx, centerY, rCz);
  islandAcc.uv.push(0.5, 0.5);
  for (let s = 0; s <= RING_SEGS; s++) {
    const th = (s / RING_SEGS) * Math.PI * 2;
    const cs = Math.cos(th);
    const sn = Math.sin(th);
    const gx = rCx + cs * innerR;
    const gz = rCz + sn * innerR;
    const gy = hubRoadY + 0.08;
    islandAcc.pos.push(gx, gy, gz);
    islandAcc.uv.push(0.5 + cs * 0.5, 0.5 + sn * 0.5);
    if (s < RING_SEGS) {
      const cur = islandCenterIdx + 1 + s;
      islandAcc.idx.push(islandCenterIdx, cur + 1, cur);
    }
  }

  return {
    asphaltGeo: finalizeAccumGeo(asphaltAcc),
    concreteBoxGeo: finalizeAccumGeo(concreteAcc),
    whiteParapetGeo: finalizeAccumGeo(parapetAcc),
    roundaboutIslandGeo: finalizeAccumGeo(islandAcc),
    layout,
  };
}

export interface SidcBridgeObject {
  group: THREE.Group;
  trafficCorridors: Array<Array<[number, number]>>;
  sampleDeckTrafficY: (x: number, z: number, exaggeration: number) => number;
  updateExaggeration: (exaggeration: number) => void;
  updateNightLighting: (nightStrength: number, elapsedSeconds: number) => void;
  setVisible: (visible: boolean) => void;
  dispose: () => void;
}

/**
 * Builds the complete composite 3D Samal Island–Davao City Connector (SIDC) Extradosed Bridge,
 * including the 4-lane asphalt box-girder deck, R. Castillo / Daang Maharlika / J. P. Laurel
 * directional interchange ramps, Limao Roundabout on Samal Circumferential Road, twin 75m
 * CAAP-compliant extradosed pylons, stay-cable fans, marine fender dolphins, viaduct piers,
 * and highway streetlamps.
 */
export function createSidcConnectorBridge(
  atlas: CityTextureAtlas,
  initialExaggeration: number,
  isSoftwareGl: boolean
): SidcBridgeObject {
  const disposables: Array<{ dispose: () => void }> = [];
  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  const group = new THREE.Group();
  group.name = 'SamalDavaoConnectorBridge';

  // PBR Materials (varied roughness & metalness across structural parts per Three.js studio guidelines)
  const asphaltMat = track(
    new THREE.MeshStandardMaterial({
      map: atlas.asphaltRoadMap,
      emissiveMap: atlas.asphaltRoadEmissiveMap,
      emissive: new THREE.Color(0xffcf82),
      emissiveIntensity: 0,
      roughness: 0.88,
      metalness: 0.04,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
    })
  );

  const prestressedConcreteMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xbec5cd,
      roughness: 0.82,
      metalness: 0.06,
    })
  );

  const whiteParapetAndPylonMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xf1f5f9,
      roughness: 0.42,
      metalness: 0.14,
    })
  );

  const marineFenderMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x323942,
      roughness: 0.9,
      metalness: 0.12,
    })
  );

  const stayCableMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xf4f8fc,
      emissive: new THREE.Color(0xdbeafe),
      emissiveIntensity: 0.03,
      roughness: 0.17,
      metalness: 0.86,
      envMapIntensity: 1.58,
    })
  );

  const crownGlowMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xfff3d1,
      emissive: new THREE.Color(0xffc25c),
      emissiveIntensity: 0,
      roughness: 0.22,
      metalness: 0.1,
    })
  );

  const aviationBeaconMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xff453a,
      emissive: new THREE.Color(0xff2d20),
      emissiveIntensity: 1.2,
      roughness: 0.25,
    })
  );

  const navPortBeaconMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xff3b30,
      emissive: new THREE.Color(0xff3b30),
      emissiveIntensity: 0.9,
      roughness: 0.3,
    })
  );

  const navStarboardBeaconMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x2fd67b,
      emissive: new THREE.Color(0x22c55e),
      emissiveIntensity: 0.9,
      roughness: 0.3,
    })
  );

  const islandLawnMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x3b7a3e,
      roughness: 0.92,
      metalness: 0.02,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
    })
  );

  const lampPoleMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x47525e,
      roughness: 0.5,
      metalness: 0.72,
    })
  );

  const lampBulbMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xfff4d6,
      emissive: new THREE.Color(0xffbe55),
      emissiveIntensity: 0,
      roughness: 0.2,
    })
  );

  // Ribbon Meshes
  let built = buildBridgeMeshesForExaggeration(initialExaggeration);
  const asphaltMesh = new THREE.Mesh(built.asphaltGeo, asphaltMat);
  const concreteBoxMesh = new THREE.Mesh(built.concreteBoxGeo, prestressedConcreteMat);
  const whiteParapetMesh = new THREE.Mesh(built.whiteParapetGeo, whiteParapetAndPylonMat);
  const roundaboutIslandMesh = new THREE.Mesh(built.roundaboutIslandGeo, islandLawnMat);

  asphaltMesh.castShadow = !isSoftwareGl;
  asphaltMesh.receiveShadow = !isSoftwareGl;
  concreteBoxMesh.castShadow = !isSoftwareGl;
  concreteBoxMesh.receiveShadow = !isSoftwareGl;
  whiteParapetMesh.castShadow = !isSoftwareGl;
  whiteParapetMesh.receiveShadow = !isSoftwareGl;
  roundaboutIslandMesh.receiveShadow = !isSoftwareGl;
  group.add(asphaltMesh, concreteBoxMesh, whiteParapetMesh, roundaboutIslandMesh);

  // Limao Roundabout Central Architectural Marker Plinth
  const roundaboutMonument = new THREE.Group();
  const plinthBase = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.46, 0.56, 0.24, 12)),
    whiteParapetAndPylonMat
  );
  plinthBase.castShadow = !isSoftwareGl;
  plinthBase.receiveShadow = !isSoftwareGl;
  const plinthObelisk = new THREE.Mesh(
    track(new THREE.BoxGeometry(0.28, 0.78, 0.18)),
    whiteParapetAndPylonMat
  );
  plinthObelisk.position.y = 0.48;
  plinthObelisk.castShadow = !isSoftwareGl;
  plinthObelisk.receiveShadow = !isSoftwareGl;
  const plinthCrown = new THREE.Mesh(
    track(new THREE.BoxGeometry(0.34, 0.1, 0.22)),
    crownGlowMat
  );
  plinthCrown.position.y = 0.9;
  roundaboutMonument.add(plinthBase, plinthObelisk, plinthCrown);
  group.add(roundaboutMonument);

  // Composite Extradosed Pylon Sub-Assembly Builder (West & East Main Towers)
  const buildExtradosedPylonGroup = (isWest: boolean) => {
    const pylonRoot = new THREE.Group();
    const deckRelativeGroup = new THREE.Group(); // Positioned at (0, deckY, 0) so cables/shafts track deckY
    const seaLevelGroup = new THREE.Group(); // Positioned at (0, 0, 0) for marine pile cap & fender dolphin
    const lowerLegs: THREE.Mesh[] = [];

    // 1. Marine Pile Cap & Ship-Impact Fender Dolphin at sea level (y = 0)
    const fenderOuter = new THREE.Mesh(
      track(new THREE.CylinderGeometry(2.85, 3.15, 0.62, 12)),
      marineFenderMat
    );
    fenderOuter.scale.set(0.88, 1, 1.62); // Elongated along navigation channel flow
    fenderOuter.position.set(0, 0.05, 0);
    fenderOuter.castShadow = !isSoftwareGl;
    fenderOuter.receiveShadow = !isSoftwareGl;
    seaLevelGroup.add(fenderOuter);

    const pileCap = new THREE.Mesh(
      track(new THREE.CylinderGeometry(2.42, 2.58, 0.56, 12)),
      prestressedConcreteMat
    );
    pileCap.scale.set(0.86, 1, 1.56);
    pileCap.position.set(0, 0.24, 0);
    pileCap.castShadow = !isSoftwareGl;
    pileCap.receiveShadow = !isSoftwareGl;
    seaLevelGroup.add(pileCap);

    // Subsea foundation caisson extending deep into Pakiputan Strait seabed (zero floating!)
    const subseaCaisson = new THREE.Mesh(
      track(new THREE.CylinderGeometry(2.15, 2.35, 2.8, 10)),
      prestressedConcreteMat
    );
    subseaCaisson.scale.set(0.84, 1, 1.45);
    subseaCaisson.position.set(0, -1.35, 0);
    seaLevelGroup.add(subseaCaisson);

    // Lateral marine navigation channel beacons facing Pakiputan Strait shipping lane
    const navMat = isWest ? navPortBeaconMat : navStarboardBeaconMat;
    for (const zSign of [-1, 1]) {
      const navPost = new THREE.Mesh(
        track(new THREE.CylinderGeometry(0.08, 0.1, 0.55, 6)),
        whiteParapetAndPylonMat
      );
      navPost.position.set(isWest ? 1.65 : -1.65, 0.72, zSign * 3.1);
      navPost.castShadow = !isSoftwareGl;
      const navLamp = new THREE.Mesh(
        track(new THREE.SphereGeometry(0.14, 8, 8)),
        navMat
      );
      navLamp.position.set(isWest ? 1.65 : -1.65, 1.05, zSign * 3.1);
      seaLevelGroup.add(navPost, navLamp);
    }

    // 2. Twin Lower Concrete Pier Legs rising from marine pile cap to box-girder soffit
    const legUnitGeo = track(new THREE.BoxGeometry(1.18, 1.0, 0.92));
    for (const sideZ of [-1.06, 1.06]) {
      const lowerLeg = new THREE.Mesh(legUnitGeo, prestressedConcreteMat);
      lowerLeg.castShadow = !isSoftwareGl;
      lowerLeg.receiveShadow = !isSoftwareGl;
      lowerLeg.userData.sideZ = sideZ;
      seaLevelGroup.add(lowerLeg);
      lowerLegs.push(lowerLeg);
    }

    // 3. Twin Upper Sculpted Extradosed Tower Shafts (rising +2.68u above deck -> ~76m ASL)
    const upperH = 2.68;
    const shaftGeo = track(new THREE.BoxGeometry(1.06, upperH, 0.66));
    for (const sideZ of [-1.26, 1.26]) {
      const shaft = new THREE.Mesh(shaftGeo, whiteParapetAndPylonMat);
      shaft.position.set(0, upperH * 0.5 - 0.04, sideZ * 0.94);
      // Subtle architectural inward inclination characteristic of modern extradosed pylons
      shaft.rotation.x = sideZ > 0 ? 0.055 : -0.055;
      shaft.castShadow = !isSoftwareGl;
      shaft.receiveShadow = !isSoftwareGl;
      deckRelativeGroup.add(shaft);

      // Chamfered architectural pylon saddle cap + warm LED crown band + CAAP red beacon
      const cap = new THREE.Mesh(
        track(new THREE.BoxGeometry(1.12, 0.2, 0.62)),
        crownGlowMat
      );
      cap.position.set(0, upperH - 0.04, sideZ * 0.87);
      cap.castShadow = !isSoftwareGl;
      deckRelativeGroup.add(cap);

      const finial = new THREE.Mesh(
        track(new THREE.ConeGeometry(0.32, 0.38, 4)),
        whiteParapetAndPylonMat
      );
      finial.rotation.y = Math.PI * 0.25;
      finial.position.set(0, upperH + 0.24, sideZ * 0.87);
      finial.castShadow = !isSoftwareGl;
      finial.receiveShadow = !isSoftwareGl;
      deckRelativeGroup.add(finial);

      const beacon = new THREE.Mesh(
        track(new THREE.SphereGeometry(0.12, 8, 8)),
        aviationBeaconMat
      );
      beacon.position.set(0, upperH + 0.46, sideZ * 0.87);
      deckRelativeGroup.add(beacon);
    }

    // Upper & mid architectural portal cross-beams + illuminated central cross emblem between twin pylon shafts
    const lowerStrut = new THREE.Mesh(
      track(new THREE.BoxGeometry(0.76, 0.34, 2.38)),
      whiteParapetAndPylonMat
    );
    lowerStrut.position.set(0, 1.54, 0);
    lowerStrut.castShadow = !isSoftwareGl;
    lowerStrut.receiveShadow = !isSoftwareGl;
    const upperStrut = new THREE.Mesh(
      track(new THREE.BoxGeometry(0.72, 0.32, 2.18)),
      whiteParapetAndPylonMat
    );
    upperStrut.position.set(0, 2.34, 0);
    upperStrut.castShadow = !isSoftwareGl;
    upperStrut.receiveShadow = !isSoftwareGl;
    const strutLight = new THREE.Mesh(
      track(new THREE.BoxGeometry(0.78, 0.11, 2.14)),
      crownGlowMat
    );
    strutLight.position.set(0, 2.52, 0);
    const crossVertLight = new THREE.Mesh(
      track(new THREE.BoxGeometry(0.8, 1.18, 0.14)),
      crownGlowMat
    );
    crossVertLight.position.set(0, 2.14, 0);
    deckRelativeGroup.add(lowerStrut, upperStrut, strutLight, crossVertLight);

    // 4. Harped Extradosed Stay-Cable Fans (9 pairs fore & aft on both stay planes!)
    // White HDPE stay sheaths anchor between +1.28u and +2.48u on pylon saddles
    // and reach from 2.9u to 12.5u along the 275m main span & 125m side spans!
    const CABLE_COUNT = 9;
    const upAxis = new THREE.Vector3(0, 1, 0);
    const pTop = new THREE.Vector3();
    const pDeck = new THREE.Vector3();
    const cableDir = new THREE.Vector3();
    for (const dirX of [-1, 1]) {
      for (let c = 0; c < CABLE_COUNT; c++) {
        const spanDist = 2.9 + c * 1.2; // 29m to 125m from pylon centerline
        const anchorY = 1.28 + c * 0.15; // Harped saddle anchor points up the pylon shaft
        const deckAnchorY = 0.1;

        for (const sideZ of [-1.22, 1.22]) {
          const pylonZ = sideZ * 0.91;
          const deckZ = sideZ * 1.02;
          pTop.set(0, anchorY, pylonZ);
          pDeck.set(dirX * spanDist, deckAnchorY, deckZ);
          cableDir.subVectors(pTop, pDeck);
          const fullLen = cableDir.length();
          cableDir.normalize();

          const cable = new THREE.Mesh(
            track(new THREE.CylinderGeometry(0.082, 0.082, fullLen, 6)),
            stayCableMat
          );
          cable.position.addVectors(pTop, pDeck).multiplyScalar(0.5);
          cable.quaternion.setFromUnitVectors(upAxis, cableDir);
          cable.castShadow = !isSoftwareGl;
          deckRelativeGroup.add(cable);
        }
      }
    }

    pylonRoot.add(seaLevelGroup, deckRelativeGroup);
    return { pylonRoot, deckRelativeGroup, lowerLegs };
  };

  const westPylon = buildExtradosedPylonGroup(true);
  const eastPylon = buildExtradosedPylonGroup(false);

  // Align pylons strictly along the local bridge tangent (+X local = along bridge span)
  const bridgeAzimuthDx = SIDC_PYLON_EAST_XZ.x - SIDC_PYLON_WEST_XZ.x;
  const bridgeAzimuthDz = SIDC_PYLON_EAST_XZ.z - SIDC_PYLON_WEST_XZ.z;
  const bridgeRotY = -Math.atan2(bridgeAzimuthDz, bridgeAzimuthDx);

  westPylon.pylonRoot.position.set(SIDC_PYLON_WEST_XZ.x, 0, SIDC_PYLON_WEST_XZ.z);
  westPylon.pylonRoot.rotation.y = bridgeRotY;
  eastPylon.pylonRoot.position.set(SIDC_PYLON_EAST_XZ.x, 0, SIDC_PYLON_EAST_XZ.z);
  eastPylon.pylonRoot.rotation.y = bridgeRotY;
  group.add(westPylon.pylonRoot, eastPylon.pylonRoot);

  // Instanced Viaduct Piers (Column Shafts + Flared Hammerhead Caps + Marine Pile Caps)
  const MAX_PIERS = Math.max(16, built.layout.piers.length + 12);
  const pierShaftGeo = track(new THREE.CylinderGeometry(0.32, 0.38, 1.0, 8));
  pierShaftGeo.translate(0, -0.5, 0); // Top at y=0, extends downward by scale.y
  const pierCapGeo = track(new THREE.BoxGeometry(1.85, 0.32, 0.78));
  pierCapGeo.translate(0, -0.16, 0);
  const marinePileCapGeo = track(new THREE.BoxGeometry(2.35, 0.48, 1.35));

  const pierShaftsInst = new THREE.InstancedMesh(
    pierShaftGeo,
    prestressedConcreteMat,
    MAX_PIERS * 2
  );
  const pierCapsInst = new THREE.InstancedMesh(
    pierCapGeo,
    prestressedConcreteMat,
    MAX_PIERS
  );
  const marineCapsInst = new THREE.InstancedMesh(
    marinePileCapGeo,
    prestressedConcreteMat,
    MAX_PIERS
  );
  pierShaftsInst.castShadow = !isSoftwareGl;
  pierShaftsInst.receiveShadow = !isSoftwareGl;
  pierCapsInst.castShadow = !isSoftwareGl;
  pierCapsInst.receiveShadow = !isSoftwareGl;
  marineCapsInst.castShadow = !isSoftwareGl;
  marineCapsInst.receiveShadow = !isSoftwareGl;
  group.add(pierShaftsInst, pierCapsInst, marineCapsInst);

  // Instanced Bridge Streetlamps (Median & Ramp LED Poles)
  const MAX_LAMPS = Math.max(16, built.layout.lamps.length + 16);
  const poleGeo = track(new THREE.CylinderGeometry(0.042, 0.065, 1.15, 6));
  poleGeo.translate(0, 0.575, 0);
  const armGeo = track(new THREE.BoxGeometry(0.06, 0.06, 0.52));
  armGeo.translate(0, 1.13, 0.22);
  const bulbGeo = track(new THREE.BoxGeometry(0.22, 0.1, 0.32));
  bulbGeo.translate(0, 1.1, 0.42);

  const lampPolesInst = new THREE.InstancedMesh(poleGeo, lampPoleMat, MAX_LAMPS);
  const lampArmsInst = new THREE.InstancedMesh(armGeo, lampPoleMat, MAX_LAMPS);
  const lampBulbsInst = new THREE.InstancedMesh(bulbGeo, lampBulbMat, MAX_LAMPS);
  lampPolesInst.castShadow = !isSoftwareGl;
  lampArmsInst.castShadow = !isSoftwareGl;
  group.add(lampPolesInst, lampArmsInst, lampBulbsInst);

  const dummy = new THREE.Object3D();

  const syncStructuralTransforms = (
    layout: ReturnType<typeof computeSidcBridgeLayout>,
    exaggeration: number
  ) => {
    // 1. Sync West & East Main Extradosed Pylons
    westPylon.deckRelativeGroup.position.y = layout.pylonWestDeckY;
    const westSoffitY =
      layout.pylonWestDeckY -
      evaluateSidcGirderDepth(SIDC_PYLON_WEST_XZ.x, SIDC_PYLON_WEST_XZ.z);
    for (const leg of westPylon.lowerLegs) {
      const legH = Math.max(0.5, westSoffitY - 0.38);
      leg.scale.set(1, legH, 1);
      leg.position.set(0, 0.38 + legH * 0.5, leg.userData.sideZ as number);
    }

    eastPylon.deckRelativeGroup.position.y = layout.pylonEastDeckY;
    const eastSoffitY =
      layout.pylonEastDeckY -
      evaluateSidcGirderDepth(SIDC_PYLON_EAST_XZ.x, SIDC_PYLON_EAST_XZ.z);
    for (const leg of eastPylon.lowerLegs) {
      const legH = Math.max(0.5, eastSoffitY - 0.38);
      leg.scale.set(1, legH, 1);
      leg.position.set(0, 0.38 + legH * 0.5, leg.userData.sideZ as number);
    }

    // 2. Sync Limao Roundabout Monument flush atop central rotunda turf island
    const rY =
      sampleRotundaRoadwayWorldY(
        SIDC_LIMAO_ROUNDABOUT_XZ.x,
        SIDC_LIMAO_ROUNDABOUT_XZ.z,
        exaggeration
      ) + 0.19;
    roundaboutMonument.position.set(
      SIDC_LIMAO_ROUNDABOUT_XZ.x,
      rY,
      SIDC_LIMAO_ROUNDABOUT_XZ.z
    );
    roundaboutMonument.rotation.y = bridgeRotY;

    // 3. Sync Viaduct Piers (Twin columns for 4-lane main viaduct, single column for 2-lane ramps)
    let shaftIdx = 0;
    let capIdx = 0;
    let marineIdx = 0;
    for (const p of layout.piers) {
      if (capIdx >= MAX_PIERS) break;
      const widthScale = p.deckWidth / SIDC_DECK_WIDTH;
      dummy.position.set(p.x, p.topY + 0.04, p.z);
      dummy.rotation.set(0, p.rotY, 0);
      dummy.scale.set(widthScale, 1, 1);
      dummy.updateMatrix();
      pierCapsInst.setMatrixAt(capIdx++, dummy.matrix);

      const shaftLen = Math.max(0.6, p.topY - p.bottomY);
      if (p.deckWidth > 1.8) {
        // Twin columns under 4-lane viaduct
        const rx = -Math.cos(p.rotY);
        const rz = Math.sin(p.rotY);
        for (const side of [-0.62, 0.62]) {
          if (shaftIdx >= MAX_PIERS * 2) break;
          dummy.position.set(p.x + rx * side, p.topY - 0.12, p.z + rz * side);
          dummy.rotation.set(0, p.rotY, 0);
          dummy.scale.set(1, shaftLen, 1);
          dummy.updateMatrix();
          pierShaftsInst.setMatrixAt(shaftIdx++, dummy.matrix);
        }
      } else if (shaftIdx < MAX_PIERS * 2) {
        dummy.position.set(p.x, p.topY - 0.12, p.z);
        dummy.rotation.set(0, p.rotY, 0);
        dummy.scale.set(0.92, shaftLen, 0.92);
        dummy.updateMatrix();
        pierShaftsInst.setMatrixAt(shaftIdx++, dummy.matrix);
      }

      if (p.isMarine && marineIdx < MAX_PIERS) {
        dummy.position.set(p.x, 0.06, p.z);
        dummy.rotation.set(0, p.rotY, 0);
        dummy.scale.setScalar(1);
        dummy.updateMatrix();
        marineCapsInst.setMatrixAt(marineIdx++, dummy.matrix);
      }
    }
    pierShaftsInst.count = shaftIdx;
    pierCapsInst.count = capIdx;
    marineCapsInst.count = marineIdx;
    pierShaftsInst.instanceMatrix.needsUpdate = true;
    pierCapsInst.instanceMatrix.needsUpdate = true;
    marineCapsInst.instanceMatrix.needsUpdate = true;
    pierShaftsInst.computeBoundingSphere();
    pierCapsInst.computeBoundingSphere();
    marineCapsInst.computeBoundingSphere();

    // 4. Sync Bridge Streetlamps
    const lCount = Math.min(MAX_LAMPS, layout.lamps.length);
    for (let i = 0; i < lCount; i++) {
      const l = layout.lamps[i];
      dummy.position.set(l.x, l.y, l.z);
      dummy.rotation.set(0, l.rotY, 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      lampPolesInst.setMatrixAt(i, dummy.matrix);
      lampArmsInst.setMatrixAt(i, dummy.matrix);
      lampBulbsInst.setMatrixAt(i, dummy.matrix);
    }
    lampPolesInst.count = lCount;
    lampArmsInst.count = lCount;
    lampBulbsInst.count = lCount;
    lampPolesInst.instanceMatrix.needsUpdate = true;
    lampArmsInst.instanceMatrix.needsUpdate = true;
    lampBulbsInst.instanceMatrix.needsUpdate = true;
    lampPolesInst.computeBoundingSphere();
    lampArmsInst.computeBoundingSphere();
    lampBulbsInst.computeBoundingSphere();
  };

  syncStructuralTransforms(built.layout, initialExaggeration);

  if (!isSoftwareGl) {
    enableCsmCascadeLayers(group, { mid: true, far: true });
    lampPolesInst.layers.set(0);
    lampPolesInst.layers.enable(CSM_MID_CASCADE_SHADOW_LAYER);
    lampArmsInst.layers.set(0);
    lampArmsInst.layers.enable(CSM_MID_CASCADE_SHADOW_LAYER);
  }

  // Build continuous 2D traffic corridor polylines from J. P. Laurel & R. Castillo across SIDC to Samal Limao
  const buildTrafficCorridors = (
    layout: ReturnType<typeof computeSidcBridgeLayout>
  ): Array<Array<[number, number]>> => {
    const spineXZ: Array<[number, number]> = layout.mainSpine
      .filter((_, idx) => idx % 4 === 0 || idx === layout.mainSpine.length - 1)
      .map((p) => [p.x, p.z]);
    const r0: Array<[number, number]> = layout.ramps[0]
      .slice(0, -1)
      .filter((_, idx) => idx % 4 === 0)
      .map((p) => [p.x, p.z]);
    const r2: Array<[number, number]> = layout.ramps[2]
      .slice(0, -1)
      .filter((_, idx) => idx % 4 === 0)
      .map((p) => [p.x, p.z]);
    return [
      [...r0, ...spineXZ],
      [...r2, ...spineXZ],
    ];
  };

  const trafficCorridors = buildTrafficCorridors(built.layout);

  // Fast O(1) parametric approximation of bridge deck Y for moving night traffic agents
  const totalDx =
    MAIN_SPINE_CONTROL_XZ[MAIN_SPINE_CONTROL_XZ.length - 1][0] -
    MAIN_SPINE_CONTROL_XZ[0][0];
  const totalDz =
    MAIN_SPINE_CONTROL_XZ[MAIN_SPINE_CONTROL_XZ.length - 1][1] -
    MAIN_SPINE_CONTROL_XZ[0][1];
  const totalSpanSq = totalDx * totalDx + totalDz * totalDz;

  const sampleDeckTrafficY = (
    x: number,
    z: number,
    exaggeration: number
  ): number => {
    const rawU =
      ((x - MAIN_SPINE_CONTROL_XZ[0][0]) * totalDx +
        (z - MAIN_SPINE_CONTROL_XZ[0][1]) * totalDz) /
      totalSpanSq;
    if (rawU < 0) {
      // On one of the 3 western approach ramps climbing from highway grade up to mergeY
      const mergeY = evaluateSidcMainDeckY(362.0, -337.6, 0, exaggeration);
      const groundY = sampleRenderedTerrainWorldY(x, z, exaggeration);
      const rampFrac = smoothstep01((x - 338.5) / (362.0 - 338.5));
      return (groundY + 0.16) * (1 - rampFrac) + mergeY * rampFrac + 0.12;
    }
    const u = Math.max(0, Math.min(1, rawU));
    return evaluateSidcMainDeckY(x, z, u, exaggeration) + 0.12;
  };

  const updateExaggeration = (exaggeration: number) => {
    asphaltMesh.geometry.dispose();
    concreteBoxMesh.geometry.dispose();
    whiteParapetMesh.geometry.dispose();
    roundaboutIslandMesh.geometry.dispose();

    built = buildBridgeMeshesForExaggeration(exaggeration);
    asphaltMesh.geometry = built.asphaltGeo;
    concreteBoxMesh.geometry = built.concreteBoxGeo;
    whiteParapetMesh.geometry = built.whiteParapetGeo;
    roundaboutIslandMesh.geometry = built.roundaboutIslandGeo;

    syncStructuralTransforms(built.layout, exaggeration);
  };

  const updateNightLighting = (nightStrength: number, elapsedSeconds: number) => {
    asphaltMat.emissiveIntensity = nightStrength * 1.55;
    stayCableMat.emissiveIntensity = 0.03 + nightStrength * 1.45;
    crownGlowMat.emissiveIntensity = 0.28 + nightStrength * 3.85;
    lampBulbMat.emissiveIntensity = nightStrength * 4.8;
    const pulse = 0.55 + 0.45 * Math.sin(elapsedSeconds * 3.1);
    aviationBeaconMat.emissiveIntensity = (0.48 + nightStrength * 4.35) * pulse;
    navPortBeaconMat.emissiveIntensity = 0.55 + nightStrength * 3.2;
    navStarboardBeaconMat.emissiveIntensity = 0.55 + nightStrength * 3.2;
  };

  const setVisible = (visible: boolean) => {
    group.visible = visible;
  };

  const dispose = () => {
    asphaltMesh.geometry.dispose();
    concreteBoxMesh.geometry.dispose();
    whiteParapetMesh.geometry.dispose();
    roundaboutIslandMesh.geometry.dispose();
    pierShaftsInst.dispose();
    pierCapsInst.dispose();
    marineCapsInst.dispose();
    lampPolesInst.dispose();
    lampArmsInst.dispose();
    lampBulbsInst.dispose();
    for (const d of disposables) d.dispose();
  };

  return {
    group,
    trafficCorridors,
    sampleDeckTrafficY,
    updateExaggeration,
    updateNightLighting,
    setVisible,
    dispose,
  };
}
