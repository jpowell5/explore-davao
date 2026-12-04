import * as THREE from 'three';
import { triangulatePolygonUpward } from './buildingClassifier';
import { sampleRenderedTerrainWorldY } from './davaoGeo';
import {
  DVO_RUNWAY_LENGTH_UNITS,
  DVO_RUNWAY_UX,
  DVO_RUNWAY_UZ,
  DVO_RWY05_XZ,
  DVO_RWY23_XZ,
  HYDRO_AND_AIRPORT_DATA,
} from './hydrologyAndCoast';
import type { CityTextureAtlas } from './textures';

export type DvoAirlinerFlightPhase =
  | 'approach'
  | 'touchdown'
  | 'rollout'
  | 'taxi'
  | 'lineup'
  | 'takeoff'
  | 'climb'
  | 'pattern';

export interface DvoAirlinerKinematics {
  phase: DvoAirlinerFlightPhase;
  x: number;
  y: number;
  z: number;
  /** Runway-relative longitudinal coordinate (0 = RWY 05 threshold, 321.13 = RWY 23) */
  sAlong: number;
  /** Height above runway/taxiway pavement in world units (1u = 10m) */
  altAboveSurface: number;
  headingRad: number;
  /** In 'YXZ' Euler with local +Z forward: negative X pitches nose UP */
  pitchRad: number;
  /** In 'YXZ' Euler with local +Z forward: negative Z banks right wing DOWN */
  rollRad: number;
  /** 1 = gear fully deployed & locked, 0 = retracted cleanly into belly */
  gearDeploy: number;
  /** 0..1 landing lamp & beam intensity */
  landingLightFactor: number;
  /** 0..1 brief white tire-smoke puff right after main-gear touchdown */
  touchdownSmokeFactor: number;
}

export interface DvoAirportComplex {
  group: THREE.Group;
  updateExaggeration: (exaggeration: number) => void;
  updateNightLighting: (nightStrength: number, elapsedSeconds: number) => void;
  updateDynamic: (
    elapsedSeconds: number,
    nightStrength: number,
    cameraPos?: THREE.Vector3
  ) => void;
  setVisible: (buildingsVisible: boolean, roadsVisible: boolean) => void;
  dispose: () => void;
}

export const DVO_FLIGHT_CYCLE_SECONDS = 112.0;

const DVO_PERP_SE_X = -DVO_RUNWAY_UZ; // +0.6524516
const DVO_PERP_SE_Z = DVO_RUNWAY_UX; // +0.7578304

function rwyToWorldXZ(s: number, perpSe: number): [number, number] {
  return [
    DVO_RWY05_XZ.x + DVO_RUNWAY_UX * s + DVO_PERP_SE_X * perpSe,
    DVO_RWY05_XZ.z + DVO_RUNWAY_UZ * s + DVO_PERP_SE_Z * perpSe,
  ];
}

function smooth01(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
}

export const DVO_DYNAMIC_PHASE_OFFSETS = [0.15, 0.48, 0.81] as const;

// Full-length NW parallel taxiway connector from Taxiway A3 to RWY 05 holding point
const DVO_NW_PARALLEL_TAXI_EXTENSION: Array<[number, number]> = [
  [352.6, -601.9],
  rwyToWorldXZ(126.0, -7.8),
  rwyToWorldXZ(88.0, -7.8),
  rwyToWorldXZ(46.0, -7.8),
  rwyToWorldXZ(14.5, -7.4),
  rwyToWorldXZ(7.4, -4.6),
  rwyToWorldXZ(6.8, -1.8),
  rwyToWorldXZ(8.0, 0.0),
];

// Pre-sampled ground taxi path from RWY 05 rollout exit (s=185) -> Taxiway A4 ->
// NW Parallel Apron & Perimeter Taxiway -> RWY 05 threshold lineup (s=8.0) with zero runway backtrack!
const DVO_TAXI_LOOP_CACHE = (() => {
  const controlPtsXZ: Array<[number, number]> = [
    rwyToWorldXZ(185.0, 0.0),
    rwyToWorldXZ(198.0, -0.4),
    [400.96, -611.13], // A4 runway exit fillet
    [401.6, -615.5],
    [393.5, -625.2],
    [386.9, -631.2],
    [382.2, -627.8], // Parallel apron taxiway NW of runway (clear of docked gates)
    [368.1, -615.55],
    ...DVO_NW_PARALLEL_TAXI_EXTENSION,
  ];

  const curve = new THREE.CatmullRomCurve3(
    controlPtsXZ.map(([x, z]) => new THREE.Vector3(x, 0, z)),
    false,
    'centripetal',
    0.45
  );
  const SAMPLES = 240;
  const pts = new Float32Array((SAMPLES + 1) * 2);
  const cum = new Float32Array(SAMPLES + 1);
  const tmp = new THREE.Vector3();
  let total = 0;
  for (let i = 0; i <= SAMPLES; i++) {
    curve.getPoint(i / SAMPLES, tmp);
    pts[i * 2] = tmp.x;
    pts[i * 2 + 1] = tmp.z;
    if (i > 0) {
      total += Math.hypot(
        pts[i * 2] - pts[(i - 1) * 2],
        pts[i * 2 + 1] - pts[(i - 1) * 2 + 1]
      );
    }
    cum[i] = total;
  }
  return { pts, cum, total, count: SAMPLES + 1 };
})();

// Pre-sampled 3D airborne right-hand pattern arc from NE climb-out (s=485, alt=26.5) over Pakiputan Strait
// back onto SW RWY 05 final approach (s=-215, alt=12.2) with tangent continuity at both ends!
const DVO_PATTERN_ARC_CACHE = (() => {
  const wps: Array<[number, number, number]> = [
    [...rwyToWorldXZ(485.0, 0.0), 26.5],
    [...rwyToWorldXZ(545.0, 12.0), 27.8],
    [...rwyToWorldXZ(555.0, 78.0), 26.0],
    [...rwyToWorldXZ(380.0, 142.0), 22.5],
    [...rwyToWorldXZ(80.0, 148.0), 18.5],
    [...rwyToWorldXZ(-185.0, 112.0), 15.2],
    [...rwyToWorldXZ(-278.0, 48.0), 13.4],
    [...rwyToWorldXZ(-255.0, 4.0), 12.6],
    [...rwyToWorldXZ(-215.0, 0.0), 12.2],
  ];
  const curve = new THREE.CatmullRomCurve3(
    wps.map(([x, z, alt]) => new THREE.Vector3(x, alt, z)),
    false,
    'centripetal',
    0.5
  );
  const SAMPLES = 180;
  const pts = new Float32Array((SAMPLES + 1) * 3);
  const cum = new Float32Array(SAMPLES + 1);
  const tmp = new THREE.Vector3();
  let total = 0;
  for (let i = 0; i <= SAMPLES; i++) {
    curve.getPoint(i / SAMPLES, tmp);
    pts[i * 3] = tmp.x;
    pts[i * 3 + 1] = tmp.y;
    pts[i * 3 + 2] = tmp.z;
    if (i > 0) {
      total += Math.hypot(
        pts[i * 3] - pts[(i - 1) * 3],
        pts[i * 3 + 2] - pts[(i - 1) * 3 + 2]
      );
    }
    cum[i] = total;
  }
  return { pts, cum, total, count: SAMPLES + 1 };
})();

/**
 * Pure, deterministic evaluator for DVO Runway 05/23 commercial airliner operations:
 * Approach -> Flare & Touchdown -> Rollout -> Taxi (A4 / Parallel Apron / A3 / Turnpad) ->
 * Lineup -> Takeoff Roll & Rotation -> Climb-Out & Gear Retraction -> Pakiputan Strait Pattern Arc.
 */
export function evaluateDvoAirlinerLoop(
  elapsedSeconds: number,
  phaseOffset: number,
  exaggeration: number
): DvoAirlinerKinematics {
  const rwyHeading = Math.atan2(DVO_RUNWAY_UX, DVO_RUNWAY_UZ);
  let norm = (elapsedSeconds / DVO_FLIGHT_CYCLE_SECONDS + phaseOffset) % 1;
  if (norm < 0) norm += 1;
  const t = norm * DVO_FLIGHT_CYCLE_SECONDS;

  let phase: DvoAirlinerFlightPhase = 'approach';
  let x: number = DVO_RWY05_XZ.x;
  let z: number = DVO_RWY05_XZ.z;
  let sAlong = 0;
  let altAboveSurface = 0;
  let headingRad = rwyHeading;
  let pitchRad = 0;
  let rollRad = 0;
  let gearDeploy = 1;
  let landingLightFactor = 1;
  let touchdownSmokeFactor = 0;
  let surfaceOffset = 0.098;

  if (t < 22.0) {
    // 1. Final Approach from SW over Davao Gulf (3.1-degree ICAO PAPI glide slope)
    phase = 'approach';
    const f = t / 22.0;
    sAlong = -215.0 + 225.0 * f; // -215 -> +10 (threshold crossing)
    [x, z] = rwyToWorldXZ(sAlong, 0);
    altAboveSurface = 12.2 + (0.52 - 12.2) * f;
    pitchRad = -0.042;
    gearDeploy = 1;
    landingLightFactor = 1.0;
  } else if (t < 26.5) {
    // 2. Flare & Main-Gear Touchdown in RWY 05 TDZ
    phase = 'touchdown';
    const f = (t - 22.0) / 4.5;
    sAlong = 10.0 + 40.0 * (f - 0.12 * f * f) / 0.88; // 10 -> 50
    [x, z] = rwyToWorldXZ(sAlong, 0);
    const flareFrac = Math.min(1, (t - 22.0) / 2.6);
    altAboveSurface = 0.52 * (1 - flareFrac) * (1 - flareFrac);
    if (t < 24.6) {
      pitchRad = -0.042 - 0.046 * smooth01((t - 22.0) / 2.4); // Flare nose-up to ~5 deg
    } else {
      pitchRad = -0.088 * (1 - smooth01((t - 24.6) / 1.9)); // Gently derotate nosewheel onto runway
    }
    // Crisp white main-tire smoke puff right at touchdown (t = 24.5 .. 26.3s)
    if (t >= 24.45 && t <= 26.35) {
      const sf = (t - 24.45) / 1.9;
      touchdownSmokeFactor = Math.sin(sf * Math.PI) * (1 - sf * 0.35);
    }
    gearDeploy = 1;
    landingLightFactor = 1.0;
  } else if (t < 39.5) {
    // 3. High-Speed Deceleration Rollout along RWY 05 toward Taxiway A4
    phase = 'rollout';
    const f = (t - 26.5) / 13.0;
    // Quadratic deceleration from ~8.6 u/s to ~2.2 u/s covering 135u (50 -> 185)
    const eased = 1 - Math.pow(1 - f, 1.85);
    sAlong = 50.0 + 135.0 * eased;
    [x, z] = rwyToWorldXZ(sAlong, 0);
    altAboveSurface = 0;
    pitchRad = 0;
    gearDeploy = 1;
    landingLightFactor = 1.0 - 0.62 * smooth01((f - 0.45) / 0.55);
  } else if (t < 65.5) {
    // 4. Ground Taxi: Exit A4 -> Parallel Apron Taxiway -> Entry A3 -> Backtrack -> RWY 05 Turnpad
    phase = 'taxi';
    const f = (t - 39.5) / 26.0;
    const dist = smooth01(f * 0.12) * 0 + f * DVO_TAXI_LOOP_CACHE.total;
    const { pts, cum, count } = DVO_TAXI_LOOP_CACHE;
    let lo = 0;
    let hi = count - 2;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (cum[mid] <= dist) lo = mid;
      else hi = mid - 1;
    }
    const segLen = Math.max(1e-4, cum[lo + 1] - cum[lo]);
    const lt = Math.max(0, Math.min(1, (dist - cum[lo]) / segLen));
    x = pts[lo * 2] + (pts[(lo + 1) * 2] - pts[lo * 2]) * lt;
    z = pts[lo * 2 + 1] + (pts[(lo + 1) * 2 + 1] - pts[lo * 2 + 1]) * lt;

    const iPrev = Math.max(0, lo - 1);
    const iNext = Math.min(count - 1, lo + 2);
    const tx = pts[iNext * 2] - pts[iPrev * 2];
    const tz = pts[iNext * 2 + 1] - pts[iPrev * 2 + 1];
    if (f > 0.965) {
      // Blend final turnpad tangent cleanly onto exact RWY 05 heading
      const blend = smooth01((f - 0.965) / 0.035);
      const nrm = Math.hypot(tx, tz) || 1;
      const bx = (tx / nrm) * (1 - blend) + DVO_RUNWAY_UX * blend;
      const bz = (tz / nrm) * (1 - blend) + DVO_RUNWAY_UZ * blend;
      headingRad = Math.atan2(bx, bz);
    } else {
      headingRad = Math.atan2(tx, tz);
    }

    sAlong = (x - DVO_RWY05_XZ.x) * DVO_RUNWAY_UX + (z - DVO_RWY05_XZ.z) * DVO_RUNWAY_UZ;
    const perpAbs = Math.abs(
      (x - DVO_RWY05_XZ.x) * DVO_PERP_SE_X + (z - DVO_RWY05_XZ.z) * DVO_PERP_SE_Z
    );
    // Smoothly transition tire elevation between runway (+0.098) and parallel taxiway (+0.084)
    const onTaxiway = smooth01((perpAbs - 2.6) / 3.5);
    surfaceOffset = 0.098 * (1 - onTaxiway) + 0.084 * onTaxiway;
    altAboveSurface = 0;
    gearDeploy = 1;
    landingLightFactor = 0.36;
  } else if (t < 69.0) {
    // 5. Line-Up & Engine Spool-Up at RWY 05 Threshold
    phase = 'lineup';
    const f = (t - 65.5) / 3.5;
    sAlong = 8.0 + 2.5 * f * f;
    [x, z] = rwyToWorldXZ(sAlong, 0);
    altAboveSurface = 0;
    gearDeploy = 1;
    landingLightFactor = 0.36 + 0.64 * smooth01(f);
  } else if (t < 82.5) {
    // 6. Full-Thrust Takeoff Roll & V_R Rotation along RWY 05
    phase = 'takeoff';
    const f = (t - 69.0) / 13.5;
    sAlong = 10.5 + 171.5 * Math.pow(f, 2.05); // 10.5 -> 182.0
    [x, z] = rwyToWorldXZ(sAlong, 0);
    const rotFrac = smooth01((t - 79.2) / 3.3);
    pitchRad = -0.188 * rotFrac; // Smooth 10.8-deg nose-up rotation!
    altAboveSurface = 0.28 * Math.pow(smooth01((t - 81.2) / 1.3), 2);
    gearDeploy = 1;
    landingLightFactor = 1.0;
  } else if (t < 97.5) {
    // 7. Liftoff, Positive-Rate Gear Retraction & Climb-Out NE toward Pakiputan Strait
    phase = 'climb';
    const f = (t - 82.5) / 15.0;
    sAlong = 182.0 + 303.0 * f; // 182 -> 485
    [x, z] = rwyToWorldXZ(sAlong, 0);
    altAboveSurface = 0.28 + 26.22 * Math.pow(f, 1.15);
    pitchRad = -0.188 + 0.075 * smooth01(f);
    // Retract tricycle landing gear cleanly into fuselage belly between t = 84.0s and 87.8s
    gearDeploy = 1 - smooth01((t - 84.0) / 3.8);
    landingLightFactor = 1.0 - 0.72 * smooth01((altAboveSurface - 11.0) / 9.0);
  } else {
    // 8. Banked Right Traffic Pattern Arc over Pakiputan Strait & Davao Gulf onto RWY 05 Final
    phase = 'pattern';
    const f = (t - 97.5) / 14.5;
    const dist = f * DVO_PATTERN_ARC_CACHE.total;
    const { pts, cum, count } = DVO_PATTERN_ARC_CACHE;
    let lo = 0;
    let hi = count - 2;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (cum[mid] <= dist) lo = mid;
      else hi = mid - 1;
    }
    const segLen = Math.max(1e-4, cum[lo + 1] - cum[lo]);
    const lt = Math.max(0, Math.min(1, (dist - cum[lo]) / segLen));
    x = pts[lo * 3] + (pts[(lo + 1) * 3] - pts[lo * 3]) * lt;
    altAboveSurface =
      pts[lo * 3 + 1] + (pts[(lo + 1) * 3 + 1] - pts[lo * 3 + 1]) * lt;
    z = pts[lo * 3 + 2] + (pts[(lo + 1) * 3 + 2] - pts[lo * 3 + 2]) * lt;

    const iPrev = Math.max(0, lo - 1);
    const iNext = Math.min(count - 1, lo + 2);
    const tx = pts[iNext * 3] - pts[iPrev * 3];
    const tz = pts[iNext * 3 + 2] - pts[iPrev * 3 + 2];
    if (f > 0.94) {
      const blend = smooth01((f - 0.94) / 0.06);
      const nrm = Math.hypot(tx, tz) || 1;
      const bx = (tx / nrm) * (1 - blend) + DVO_RUNWAY_UX * blend;
      const bz = (tz / nrm) * (1 - blend) + DVO_RUNWAY_UZ * blend;
      headingRad = Math.atan2(bx, bz);
    } else if (f < 0.06) {
      const blend = smooth01(f / 0.06);
      const nrm = Math.hypot(tx, tz) || 1;
      const bx = DVO_RUNWAY_UX * (1 - blend) + (tx / nrm) * blend;
      const bz = DVO_RUNWAY_UZ * (1 - blend) + (tz / nrm) * blend;
      headingRad = Math.atan2(bx, bz);
    } else {
      headingRad = Math.atan2(tx, tz);
    }

    sAlong = (x - DVO_RWY05_XZ.x) * DVO_RUNWAY_UX + (z - DVO_RWY05_XZ.z) * DVO_RUNWAY_UZ;
    const bankEnv = smooth01(f / 0.16) * smooth01((1 - f) / 0.18);
    rollRad = -0.32 * bankEnv; // Crisp 18-deg right-wing-down coordinated bank
    pitchRad = -0.055 * (1 - bankEnv * 0.4);
    // Extend landing gear & switch on landing lights turning onto final (t = 107.0 .. 110.8s)
    gearDeploy = smooth01((t - 107.0) / 3.8);
    landingLightFactor = 0.28 + 0.72 * smooth01((t - 106.5) / 4.0);
  }

  // Ground reference elevation: clamp smoothly to aerodrome/sea datum when offshore over Davao Gulf
  const groundBaseY =
    sAlong >= -12 && sAlong <= DVO_RUNWAY_LENGTH_UNITS + 14
      ? sampleRenderedTerrainWorldY(x, z, exaggeration)
      : Math.max(
          0.08,
          sampleRenderedTerrainWorldY(
            DVO_RWY05_XZ.x + DVO_RUNWAY_UX * Math.max(0, Math.min(DVO_RUNWAY_LENGTH_UNITS, sAlong)),
            DVO_RWY05_XZ.z + DVO_RUNWAY_UZ * Math.max(0, Math.min(DVO_RUNWAY_LENGTH_UNITS, sAlong)),
            exaggeration
          )
        );
  const y = groundBaseY + surfaceOffset + altAboveSurface;

  return {
    phase,
    x,
    y,
    z,
    sAlong,
    altAboveSurface,
    headingRad,
    pitchRad,
    rollRad,
    gearDeploy,
    landingLightFactor,
    touchdownSmokeFactor,
  };
}

function signedAreaXZ(ring: Array<[number, number]>): number {
  let a = 0;
  for (let i = 0; i < ring.length; i++) {
    const [x1, z1] = ring[i];
    const [x2, z2] = ring[(i + 1) % ring.length];
    a += x1 * z2 - x2 * z1;
  }
  return a * 0.5;
}

function cleanPolygonRingUpward(
  rawRing: ReadonlyArray<[number, number]>
): Array<[number, number]> {
  const dedup: Array<[number, number]> = [];
  for (let i = 0; i < rawRing.length; i++) {
    const [x, z] = rawRing[i];
    if (!Number.isFinite(x) || !Number.isFinite(z)) continue;
    if (
      dedup.length === 0 ||
      Math.hypot(x - dedup[dedup.length - 1][0], z - dedup[dedup.length - 1][1]) >= 0.02
    ) {
      dedup.push([x, z]);
    }
  }
  while (
    dedup.length >= 2 &&
    Math.hypot(
      dedup[0][0] - dedup[dedup.length - 1][0],
      dedup[0][1] - dedup[dedup.length - 1][1]
    ) < 0.02
  ) {
    dedup.pop();
  }
  if (dedup.length < 3) return [];
  return signedAreaXZ(dedup) > 0 ? dedup.reverse() : dedup;
}

function ringCentroid(ring: Array<[number, number]>): [number, number] {
  if (ring.length === 0) return [0, 0];
  let sx = 0;
  let sz = 0;
  for (let i = 0; i < ring.length; i++) {
    sx += ring[i][0];
    sz += ring[i][1];
  }
  return [sx / ring.length, sz / ring.length];
}

function createRunwayIcaoTexture(): THREE.CanvasTexture {
  const w = 2048;
  const h = 256;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;

  // Paved shoulder outer bands + grooved dark asphalt runway core
  ctx.fillStyle = '#3c4148';
  ctx.fillRect(0, 0, w, h);

  const rwyTop = 26;
  const rwyBot = h - 26;
  const rwyH = rwyBot - rwyTop;
  const grad = ctx.createLinearGradient(0, rwyTop, 0, rwyBot);
  grad.addColorStop(0, '#2c3037');
  grad.addColorStop(0.25, '#333840');
  grad.addColorStop(0.5, '#2e333a');
  grad.addColorStop(0.75, '#333840');
  grad.addColorStop(1, '#2c3037');
  ctx.fillStyle = grad;
  ctx.fillRect(0, rwyTop, w, rwyH);

  // Subtle asphalt grain & touchdown rubber tire streaks
  ctx.fillStyle = 'rgba(16, 18, 22, 0.34)';
  for (const tdzX of [260, w - 420]) {
    ctx.fillRect(tdzX, h * 0.5 - 38, 165, 24);
    ctx.fillRect(tdzX, h * 0.5 + 14, 165, 24);
    ctx.fillRect(tdzX - 35, h * 0.5 - 26, 220, 52);
  }

  // Yellow shoulder chevron bars + blast-pad chevrons at both ends (u = 0..76 and w-76..w)
  const blastW = 74;
  ctx.strokeStyle = '#e8b931';
  ctx.lineWidth = 5;
  for (let x = 10; x < blastW - 8; x += 22) {
    ctx.beginPath();
    ctx.moveTo(x + 16, rwyTop + 8);
    ctx.lineTo(x, h * 0.5);
    ctx.lineTo(x + 16, rwyBot - 8);
    ctx.stroke();

    const rx = w - x;
    ctx.beginPath();
    ctx.moveTo(rx - 16, rwyTop + 8);
    ctx.lineTo(rx, h * 0.5);
    ctx.lineTo(rx - 16, rwyBot - 8);
    ctx.stroke();
  }

  // Crisp white runway side stripes & threshold bars
  ctx.fillStyle = '#edf1f5';
  ctx.fillRect(blastW, rwyTop + 4, w - blastW * 2, 5);
  ctx.fillRect(blastW, rwyBot - 9, w - blastW * 2, 5);
  ctx.fillRect(blastW, rwyTop + 4, 7, rwyH - 8);
  ctx.fillRect(w - blastW - 7, rwyTop + 4, 7, rwyH - 8);

  // Piano-key threshold stripes (6 per side = 12 keys for 45m Cat-I runway)
  const drawPianoKeys = (startX: number) => {
    const keyLen = 46;
    const keyH = 7;
    const offsets = [-78, -64, -50, -36, -22, -10, 10, 22, 36, 50, 64, 78];
    for (const dy of offsets) {
      ctx.fillRect(startX, h * 0.5 + dy - keyH * 0.5, keyLen, keyH);
    }
  };
  drawPianoKeys(blastW + 14);
  drawPianoKeys(w - blastW - 60);

  // Runway Designation Numbers: "05" at SW end (rotated +90deg), "23" at NE end (rotated -90deg)
  ctx.save();
  ctx.fillStyle = '#f2f5f8';
  ctx.font = 'bold 42px "Plus Jakarta Sans", Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  ctx.save();
  ctx.translate(blastW + 96, h * 0.5);
  ctx.rotate(Math.PI * 0.5);
  ctx.scale(1.18, 1.35);
  ctx.fillText('05', 0, 0);
  ctx.restore();

  ctx.save();
  ctx.translate(w - blastW - 96, h * 0.5);
  ctx.rotate(-Math.PI * 0.5);
  ctx.scale(1.18, 1.35);
  ctx.fillText('23', 0, 0);
  ctx.restore();
  ctx.restore();

  // Touchdown Zone (TDZ) pairs + Wide ICAO Aiming Point blocks
  const drawTdzAndAiming = (dir: 1 | -1) => {
    const base = dir === 1 ? blastW + 150 : w - blastW - 150;
    const zones = [0, 58, 118, 232, 290];
    for (let z = 0; z < zones.length; z++) {
      const x = base + dir * zones[z] - (dir === 1 ? 0 : 28);
      const bars = z < 2 ? 3 : z < 4 ? 2 : 1;
      for (let b = 0; b < bars; b++) {
        const off = 30 + b * 11;
        ctx.fillRect(x, h * 0.5 - off - 4, 28, 5);
        ctx.fillRect(x, h * 0.5 + off - 1, 28, 5);
      }
    }
    // Wide Aiming Point blocks (~300m from threshold)
    const aimX = base + dir * 168 - (dir === 1 ? 0 : 48);
    ctx.fillRect(aimX, h * 0.5 - 54, 48, 18);
    ctx.fillRect(aimX, h * 0.5 + 36, 48, 18);
  };
  drawTdzAndAiming(1);
  drawTdzAndAiming(-1);

  // Dashed runway centerline
  for (let x = blastW + 135; x < w - blastW - 155; x += 42) {
    ctx.fillRect(x, h * 0.5 - 2.5, 24, 5);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

function createApronConcreteTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#b9bfc6';
  ctx.fillRect(0, 0, 256, 256);

  // Subtle concrete panel grid + weathered aircraft stand oil patina
  ctx.strokeStyle = 'rgba(92, 98, 106, 0.42)';
  ctx.lineWidth = 2;
  for (let i = 0; i <= 256; i += 64) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, 256);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(256, i);
    ctx.stroke();
  }
  ctx.fillStyle = 'rgba(130, 136, 144, 0.16)';
  ctx.fillRect(0, 0, 128, 128);
  ctx.fillRect(128, 128, 128, 128);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function createParkingLotTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#3b4048';
  ctx.fillRect(0, 0, 256, 256);

  // Crisp white parking bay stalls + drive aisles
  ctx.strokeStyle = 'rgba(232, 238, 244, 0.72)';
  ctx.lineWidth = 2;
  for (const rowY of [26, 146]) {
    ctx.beginPath();
    ctx.moveTo(12, rowY + 34);
    ctx.lineTo(244, rowY + 34);
    ctx.stroke();
    for (let x = 16; x <= 240; x += 22) {
      ctx.beginPath();
      ctx.moveTo(x, rowY);
      ctx.lineTo(x, rowY + 68);
      ctx.stroke();
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function createHelipadTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#474d56';
  ctx.fillRect(0, 0, 128, 128);

  ctx.strokeStyle = '#f2c94c';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.arc(64, 64, 48, 0, Math.PI * 2);
  ctx.stroke();

  ctx.fillStyle = '#f4f7fa';
  ctx.fillRect(42, 36, 9, 56);
  ctx.fillRect(77, 36, 9, 56);
  ctx.fillRect(42, 59, 44, 10);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

interface AirlinerSpec {
  x: number;
  z: number;
  rotY: number;
  scale: number;
  tailColor: number;
  wingletColor: number;
  bellyColor: number;
  stripeColor: number;
}

/**
 * Builds a composite 9-part 3D commercial jet airliner (`THREE.Group`) with cylindrical fuselage,
 * sculpted nose radome + cockpit windows, tapered tailcone, swept wings, upturned sharklet winglets,
 * twin underwing high-bypass turbofan nacelles, horizontal stabilizers, vertical tail fin, and tricycle gear.
 * Local forward (nose) points along +Z; tail points along -Z.
 */
function buildCompositeAirliner(
  spec: AirlinerSpec,
  fuselageWhiteMat: THREE.Material,
  cockpitDarkMat: THREE.Material,
  engineMetalMat: THREE.Material,
  gearDarkMat: THREE.Material,
  track: <T extends { dispose: () => void }>(item: T) => T
): THREE.Group {
  const g = new THREE.Group();
  const tailMat = track(
    new THREE.MeshStandardMaterial({
      color: spec.tailColor,
      roughness: 0.34,
      metalness: 0.18,
    })
  );
  const wingletMat = track(
    new THREE.MeshStandardMaterial({
      color: spec.wingletColor,
      roughness: 0.36,
      metalness: 0.16,
    })
  );
  const bellyMat = track(
    new THREE.MeshStandardMaterial({
      color: spec.bellyColor,
      roughness: 0.44,
      metalness: 0.16,
    })
  );
  const stripeMat = track(
    new THREE.MeshStandardMaterial({
      color: spec.stripeColor,
      roughness: 0.35,
      metalness: 0.2,
    })
  );

  const fuseY = 0.44;
  const fuseR = 0.21;
  const bodyLen = 2.45;

  // 1. Main Cylindrical Pressurized Fuselage
  const bodyGeo = track(new THREE.CylinderGeometry(fuseR, fuseR, bodyLen, 14));
  bodyGeo.rotateX(Math.PI * 0.5);
  const body = new THREE.Mesh(bodyGeo, fuselageWhiteMat);
  body.position.set(0, fuseY, 0.08);
  g.add(body);

  // Cheatline / airline belly accent band
  const stripeGeo = track(
    new THREE.CylinderGeometry(fuseR * 1.015, fuseR * 1.015, bodyLen * 0.94, 14, 1, true, -0.55, 1.1)
  );
  stripeGeo.rotateX(Math.PI * 0.5);
  stripeGeo.rotateZ(Math.PI);
  const stripe = new THREE.Mesh(stripeGeo, stripeMat);
  stripe.position.set(0, fuseY + 0.01, 0.08);
  g.add(stripe);

  // 2. Nose Radome & Cockpit Glazing
  const noseGeo = track(new THREE.SphereGeometry(fuseR, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.5));
  noseGeo.rotateX(Math.PI * 0.5);
  noseGeo.scale(1, 0.95, 1.85);
  const nose = new THREE.Mesh(noseGeo, fuselageWhiteMat);
  nose.position.set(0, fuseY - 0.01, 0.08 + bodyLen * 0.5);
  g.add(nose);

  const visor = new THREE.Mesh(
    track(new THREE.BoxGeometry(0.25, 0.075, 0.19)),
    cockpitDarkMat
  );
  visor.position.set(0, fuseY + 0.09, 0.08 + bodyLen * 0.5 + 0.16);
  g.add(visor);

  // 3. Tapered Tailcone
  const tailConeGeo = track(new THREE.CylinderGeometry(0.055, fuseR, 0.96, 12));
  tailConeGeo.rotateX(-Math.PI * 0.5);
  const tailCone = new THREE.Mesh(tailConeGeo, fuselageWhiteMat);
  tailCone.position.set(0, fuseY + 0.03, 0.08 - bodyLen * 0.5 - 0.48);
  g.add(tailCone);

  // 4. Swept Main Wings (ExtrudeGeometry)
  const wingShape = new THREE.Shape();
  wingShape.moveTo(0.16, 0.48);
  wingShape.lineTo(1.82, -0.32);
  wingShape.lineTo(1.82, -0.54);
  wingShape.lineTo(0.16, -0.18);
  wingShape.closePath();
  const wingGeoR = track(
    new THREE.ExtrudeGeometry(wingShape, { depth: 0.055, bevelEnabled: false })
  );
  wingGeoR.rotateX(Math.PI * 0.5);
  const wingR = new THREE.Mesh(wingGeoR, bellyMat);
  wingR.position.set(0, fuseY - 0.04, 0.15);
  g.add(wingR);

  const wingL = new THREE.Mesh(wingGeoR, bellyMat);
  wingL.scale.set(-1, 1, 1);
  wingL.position.set(0, fuseY - 0.04, 0.15);
  g.add(wingL);

  // 5. Upturned Sharklet Winglets
  const wletGeo = track(new THREE.BoxGeometry(0.045, 0.28, 0.22));
  for (const side of [-1, 1]) {
    const wl = new THREE.Mesh(wletGeo, wingletMat);
    wl.position.set(side * 1.81, fuseY + 0.09, -0.27);
    wl.rotation.z = -side * 0.22;
    g.add(wl);
  }

  // 6. Twin Underwing Turbofan Engine Nacelles + Pylons
  const nacGeo = track(new THREE.CylinderGeometry(0.115, 0.105, 0.52, 12));
  nacGeo.rotateX(Math.PI * 0.5);
  const intakeGeo = track(new THREE.CylinderGeometry(0.095, 0.095, 0.05, 10));
  intakeGeo.rotateX(Math.PI * 0.5);
  const pylonGeo = track(new THREE.BoxGeometry(0.05, 0.14, 0.34));
  for (const side of [-1, 1]) {
    const nac = new THREE.Mesh(nacGeo, tailMat);
    nac.position.set(side * 0.66, fuseY - 0.17, 0.26);
    g.add(nac);
    const fan = new THREE.Mesh(intakeGeo, engineMetalMat);
    fan.position.set(side * 0.66, fuseY - 0.17, 0.51);
    g.add(fan);
    const pyl = new THREE.Mesh(pylonGeo, engineMetalMat);
    pyl.position.set(side * 0.66, fuseY - 0.09, 0.22);
    g.add(pyl);
  }

  // 7. Swept Horizontal Stabilizers
  const hStabShape = new THREE.Shape();
  hStabShape.moveTo(0.06, 0.12);
  hStabShape.lineTo(0.68, -0.22);
  hStabShape.lineTo(0.68, -0.36);
  hStabShape.lineTo(0.06, -0.18);
  hStabShape.closePath();
  const hStabGeo = track(
    new THREE.ExtrudeGeometry(hStabShape, { depth: 0.04, bevelEnabled: false })
  );
  hStabGeo.rotateX(Math.PI * 0.5);
  const hStabR = new THREE.Mesh(hStabGeo, bellyMat);
  hStabR.position.set(0, fuseY + 0.06, -1.48);
  g.add(hStabR);
  const hStabL = new THREE.Mesh(hStabGeo, bellyMat);
  hStabL.scale.set(-1, 1, 1);
  hStabL.position.set(0, fuseY + 0.06, -1.48);
  g.add(hStabL);

  // 8. Tall Swept Vertical Tail Fin (ExtrudeGeometry)
  const vFinShape = new THREE.Shape();
  vFinShape.moveTo(-0.98, 0);
  vFinShape.lineTo(-1.68, 0);
  vFinShape.lineTo(-1.86, 0.78);
  vFinShape.lineTo(-1.52, 0.78);
  vFinShape.closePath();
  const vFinGeo = track(
    new THREE.ExtrudeGeometry(vFinShape, { depth: 0.055, bevelEnabled: false })
  );
  vFinGeo.rotateY(Math.PI * 0.5);
  vFinGeo.translate(-0.0275, fuseY + 0.14, 0);
  const vFin = new THREE.Mesh(vFinGeo, tailMat);
  g.add(vFin);

  // 9. Tricycle Landing Gear + GSE Wheel Bogies (grouped for smooth retraction on dynamic aircraft!)
  const gearGroup = new THREE.Group();
  gearGroup.name = 'landing-gear';
  const strutGeo = track(new THREE.CylinderGeometry(0.026, 0.026, fuseY - 0.06, 6));
  const wheelGeo = track(new THREE.BoxGeometry(0.11, 0.09, 0.14));
  const gearCoords: Array<[number, number]> = [
    [0, 1.12],
    [-0.34, -0.05],
    [0.34, -0.05],
  ];
  for (const [gx, gz] of gearCoords) {
    const st = new THREE.Mesh(strutGeo, engineMetalMat);
    st.position.set(gx, (fuseY - 0.02) * 0.5, gz);
    gearGroup.add(st);
    const wh = new THREE.Mesh(wheelGeo, gearDarkMat);
    wh.position.set(gx, 0.05, gz);
    gearGroup.add(wh);
  }
  g.add(gearGroup);

  g.scale.setScalar(spec.scale);
  g.rotation.y = spec.rotY;
  return g;
}

/**
 * Builds the complete, 1:1 OpenStreetMap- & Satellite-matched Francisco Bangoy International Airport
 * (DVO / RPMD) + PAF Tactical Operations Group 11 Airbase complex.
 */
export function createDvoAirportComplex(
  atlas: CityTextureAtlas,
  initialExaggeration: number,
  isSoftwareGl: boolean
): DvoAirportComplex {
  const group = new THREE.Group();
  group.name = 'dvo-international-airport';

  const pavementsGroup = new THREE.Group();
  const structuresGroup = new THREE.Group();
  group.add(pavementsGroup, structuresGroup);

  const disposables: Array<{ dispose: () => void }> = [];
  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  const ap = HYDRO_AND_AIRPORT_DATA.airport;
  const dummy = new THREE.Object3D();

  // Shared PBR Materials
  const runwayTex = track(createRunwayIcaoTexture());
  const apronTex = track(createApronConcreteTexture());
  const parkingTex = track(createParkingLotTexture());
  const helipadTex = track(createHelipadTexture());

  const turfMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x455f37,
      roughness: 0.95,
      metalness: 0.01,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    })
  );
  const apronMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: apronTex,
      roughness: 0.82,
      metalness: 0.05,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    })
  );
  const parkingMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: parkingTex,
      roughness: 0.88,
      metalness: 0.04,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    })
  );
  const taxiwayAsphaltMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x3b4048,
      roughness: 0.86,
      metalness: 0.04,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    })
  );
  const taxiYellowMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xf2c138,
      roughness: 0.65,
      metalness: 0.05,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
    })
  );
  const accessRoadMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x2c3138,
      roughness: 0.9,
      metalness: 0.03,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    })
  );
  const runwayMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: runwayTex,
      roughness: 0.84,
      metalness: 0.05,
      polygonOffset: true,
      polygonOffsetFactor: -5,
      polygonOffsetUnits: -5,
    })
  );
  const helipadMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: helipadTex,
      roughness: 0.82,
      metalness: 0.05,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
    })
  );

  // Architectural Building Materials
  const terminalGlassMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xdbe8f4,
      map: atlas.glassTower.map,
      emissiveMap: atlas.glassTower.emissiveMap,
      emissive: new THREE.Color(0xffe7ba),
      emissiveIntensity: 0,
      roughness: 0.28,
      metalness: 0.36,
    })
  );
  const terminalStoneMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xf2ede2,
      roughness: 0.76,
      metalness: 0.06,
    })
  );
  const locsinSlateRoofMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x3a434e,
      map: atlas.corrugatedRoofMap,
      roughness: 0.56,
      metalness: 0.28,
      side: THREE.DoubleSide,
    })
  );
  const canopyWhiteSteelMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xedf2f7,
      roughness: 0.42,
      metalness: 0.34,
      side: THREE.DoubleSide,
    })
  );
  const hangarRoofMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xd4dbe3,
      map: atlas.corrugatedRoofMap,
      roughness: 0.52,
      metalness: 0.32,
      side: THREE.DoubleSide,
    })
  );
  const pafRoofMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x4a5d46,
      map: atlas.corrugatedRoofMap,
      roughness: 0.66,
      metalness: 0.22,
      side: THREE.DoubleSide,
    })
  );
  const heritageTerracottaRoofMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x9c4e38,
      map: atlas.corrugatedRoofMap,
      roughness: 0.64,
      metalness: 0.18,
      side: THREE.DoubleSide,
    })
  );
  const arffRedMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xd6362c,
      roughness: 0.38,
      metalness: 0.22,
    })
  );
  const jetwayMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xe3e9f0,
      roughness: 0.44,
      metalness: 0.35,
    })
  );
  const fuselageWhiteMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xf7f9fc,
      roughness: 0.26,
      metalness: 0.18,
    })
  );
  const cockpitDarkMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x18222e,
      roughness: 0.15,
      metalness: 0.45,
    })
  );
  const engineMetalMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x9aa4b0,
      roughness: 0.32,
      metalness: 0.68,
    })
  );
  const gearDarkMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x22262c,
      roughness: 0.85,
      metalness: 0.1,
    })
  );

  // Night Emissive Materials (Runway Edge, Taxi Green, ALS Strobe, Beacon)
  const rwyEdgeLightMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: new THREE.Color(0xdcf0ff),
      emissiveIntensity: 0,
      roughness: 0.2,
    })
  );
  const taxiGreenLightMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x42e675,
      emissive: new THREE.Color(0x28e066),
      emissiveIntensity: 0,
      roughness: 0.2,
    })
  );
  const alsWarmLightMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffd584,
      emissive: new THREE.Color(0xffaa33),
      emissiveIntensity: 0,
      roughness: 0.2,
    })
  );
  const papiRedWhiteMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xff5a3d,
      emissive: new THREE.Color(0xff3b24),
      emissiveIntensity: 0,
      roughness: 0.2,
    })
  );
  const towerBeaconMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x4af2a1,
      emissive: new THREE.Color(0x36e88f),
      emissiveIntensity: 0,
      roughness: 0.18,
    })
  );

  // Dynamic geometry holders rebuilt when terrainExaggeration changes
  let dynamicMeshes: THREE.Mesh[] = [];
  const anchoredGroups: Array<{ obj: THREE.Object3D; x: number; z: number; yOff: number }> = [];
  let rwyLightsInst: THREE.InstancedMesh | null = null;
  let taxiLightsInst: THREE.InstancedMesh | null = null;
  let parkedCarsInst: THREE.InstancedMesh | null = null;
  let parkedCarRoofsInst: THREE.InstancedMesh | null = null;
  let canopyColsInst: THREE.InstancedMesh | null = null;

  const rwyPerpX = -DVO_RUNWAY_UZ; // +0.6525 (points SE from Terminal toward Runway!)
  const rwyPerpZ = DVO_RUNWAY_UX; // +0.7578
  const rwyRotY = Math.atan2(DVO_RUNWAY_UX, DVO_RUNWAY_UZ);

  // Pre-build static composite 3D groups whose Y is updated via `anchoredGroups`
  const registerAnchored = (obj: THREE.Object3D, x: number, z: number, yOff = 0) => {
    anchoredGroups.push({ obj, x, z, yOff });
    structuresGroup.add(obj);
  };

  // 1. CAAP Air Traffic Control Tower (Composite 7-part landmark on exact `atcBase`)
  {
    const [tx, tz] = ringCentroid(ap.atcBase);
    const towerGrp = new THREE.Group();
    const plinth = new THREE.Mesh(
      track(new THREE.CylinderGeometry(0.88, 1.08, 0.55, 8)),
      terminalStoneMat
    );
    plinth.position.y = 0.28;
    towerGrp.add(plinth);

    const shaft = new THREE.Mesh(
      track(new THREE.CylinderGeometry(0.56, 0.78, 3.65, 8)),
      canopyWhiteSteelMat
    );
    shaft.position.y = 2.25;
    shaft.castShadow = !isSoftwareGl;
    towerGrp.add(shaft);

    const collar = new THREE.Mesh(
      track(new THREE.CylinderGeometry(1.14, 0.66, 0.36, 8)),
      locsinSlateRoofMat
    );
    collar.position.y = 4.18;
    towerGrp.add(collar);

    const cab = new THREE.Mesh(
      track(new THREE.CylinderGeometry(1.22, 1.04, 0.72, 8)),
      terminalGlassMat
    );
    cab.position.y = 4.72;
    towerGrp.add(cab);

    const catwalk = new THREE.Mesh(
      track(new THREE.CylinderGeometry(1.32, 1.32, 0.08, 12)),
      engineMetalMat
    );
    catwalk.position.y = 4.38;
    towerGrp.add(catwalk);

    const cabRoof = new THREE.Mesh(
      track(new THREE.CylinderGeometry(0.95, 1.34, 0.24, 8)),
      locsinSlateRoofMat
    );
    cabRoof.position.y = 5.2;
    towerGrp.add(cabRoof);

    const radome = new THREE.Mesh(
      track(new THREE.SphereGeometry(0.32, 12, 10)),
      fuselageWhiteMat
    );
    radome.position.y = 5.56;
    towerGrp.add(radome);

    const beacon = new THREE.Mesh(
      track(new THREE.SphereGeometry(0.18, 8, 8)),
      towerBeaconMat
    );
    beacon.position.set(0.42, 5.45, 0);
    towerGrp.add(beacon);

    registerAnchored(towerGrp, tx, tz, 0.04);
  }

  // 2. ARFF Rescue & Firefighting Crash Tenders in front of `arffStation`
  {
    const [fx, fz] = ringCentroid(ap.arffStation);
    for (let k = 0; k < 2; k++) {
      const truck = new THREE.Group();
      const chassis = new THREE.Mesh(
        track(new THREE.BoxGeometry(0.34, 0.26, 0.98)),
        arffRedMat
      );
      chassis.position.y = 0.2;
      truck.add(chassis);
      const cabGlass = new THREE.Mesh(
        track(new THREE.BoxGeometry(0.32, 0.14, 0.24)),
        cockpitDarkMat
      );
      cabGlass.position.set(0, 0.24, 0.39);
      truck.add(cabGlass);
      const waterMonitor = new THREE.Mesh(
        track(new THREE.BoxGeometry(0.12, 0.08, 0.32)),
        canopyWhiteSteelMat
      );
      waterMonitor.position.set(0, 0.37, 0.26);
      truck.add(waterMonitor);
      const wheels = new THREE.Mesh(
        track(new THREE.BoxGeometry(0.38, 0.12, 0.76)),
        gearDarkMat
      );
      wheels.position.y = 0.07;
      truck.add(wheels);

      truck.rotation.y = Math.atan2(rwyPerpX, rwyPerpZ);
      const offAlong = (k - 0.5) * 0.85;
      const wx = fx + rwyPerpX * 2.1 + DVO_RUNWAY_UX * offAlong;
      const wz = fz + rwyPerpZ * 2.1 + DVO_RUNWAY_UZ * offAlong;
      registerAnchored(truck, wx, wz, 0.06);
    }
  }

  // 3. 4 Docked Commercial Airliners at the 4 Exact OSM Jet Bridges (`ap.jetBridges`)
  //    + 1 Regional Turboprop on South Apron + 1 PAF Helicopter at TOG-11!
  {
    const [termCx, termCz] = ringCentroid(ap.mainTerminal);
    const sortedBridges = [...ap.jetBridges].sort((a, b) => {
      const [ax, az] = ringCentroid(a.p);
      const [bx, bz] = ringCentroid(b.p);
      return ax * DVO_RUNWAY_UX + az * DVO_RUNWAY_UZ - (bx * DVO_RUNWAY_UX + bz * DVO_RUNWAY_UZ);
    });

    const liveries = [
      // Gate 1: Philippine Airlines (Royal Blue + Red + Sunburst Gold)
      { tail: 0x0b3b8c, winglet: 0x0b3b8c, belly: 0xdde3eb, stripe: 0xc82333, scale: 1.08 },
      // Gate 2: Cebu Pacific (Sunny Yellow + Pacific Sky Blue)
      { tail: 0xf4b41a, winglet: 0x0093d0, belly: 0xe6edf5, stripe: 0x0093d0, scale: 1.02 },
      // Gate 3: Philippines AirAsia (Crimson Red + Crisp White)
      { tail: 0xd91e2a, winglet: 0xd91e2a, belly: 0xe8edf2, stripe: 0xd91e2a, scale: 1.0 },
      // Gate 4: Scoot / International Widebody (Gold-Yellow + Charcoal-Blue)
      { tail: 0xe8b018, winglet: 0x243447, belly: 0xdce3ec, stripe: 0xe8b018, scale: 1.14 },
    ];

    for (let i = 0; i < sortedBridges.length; i++) {
      const jb = sortedBridges[i];
      // Find the vertex of the jet bridge farthest toward the apron (max projection along rwyPerp)
      let tipX = 0;
      let tipZ = 0;
      let maxProj = -Infinity;
      for (const [px, pz] of jb.p) {
        const pr = (px - termCx) * rwyPerpX + (pz - termCz) * rwyPerpZ;
        if (pr > maxProj) {
          maxProj = pr;
          tipX = px;
          tipZ = pz;
        }
      }
      const liv = liveries[i % liveries.length];
      // Aircraft nose points NW (-rwyPerpX, -rwyPerpZ) toward the terminal; center sits ~1.55u SE of jetway cab
      const noseDirX = -rwyPerpX;
      const noseDirZ = -rwyPerpZ;
      const planeCx = tipX + rwyPerpX * (1.52 * liv.scale) + DVO_RUNWAY_UX * 0.28;
      const planeCz = tipZ + rwyPerpZ * (1.52 * liv.scale) + DVO_RUNWAY_UZ * 0.28;
      const planeRotY = Math.atan2(noseDirX, noseDirZ);

      const airliner = buildCompositeAirliner(
        {
          x: planeCx,
          z: planeCz,
          rotY: planeRotY,
          scale: liv.scale,
          tailColor: liv.tail,
          wingletColor: liv.winglet,
          bellyColor: liv.belly,
          stripeColor: liv.stripe,
        },
        fuselageWhiteMat,
        cockpitDarkMat,
        engineMetalMat,
        gearDarkMat,
        track
      );
      registerAnchored(airliner, planeCx, planeCz, 0.07);

      // Ground Support Equipment (GSE): white baggage tractor + cargo carts beside starboard belly
      const gse = new THREE.Group();
      const tug = new THREE.Mesh(
        track(new THREE.BoxGeometry(0.22, 0.16, 0.42)),
        canopyWhiteSteelMat
      );
      tug.position.set(0.48, 0.1, 0.55);
      gse.add(tug);
      const cart1 = new THREE.Mesh(
        track(new THREE.BoxGeometry(0.2, 0.14, 0.36)),
        taxiYellowMat
      );
      cart1.position.set(0.48, 0.09, 0.05);
      gse.add(cart1);
      gse.rotation.y = planeRotY;
      registerAnchored(gse, planeCx, planeCz, 0.07);
    }

    // General Aviation regional jet on Old Terminal / Cargo South Apron
    const [oldX, oldZ] = ringCentroid(ap.oldTerminal);
    const gaPlane = buildCompositeAirliner(
      {
        x: oldX - rwyPerpX * 3.8,
        z: oldZ - rwyPerpZ * 3.8,
        rotY: Math.atan2(rwyPerpX, rwyPerpZ),
        scale: 0.68,
        tailColor: 0x1e5c8a,
        wingletColor: 0x1e5c8a,
        bellyColor: 0xe2e8f0,
        stripeColor: 0x1e5c8a,
      },
      fuselageWhiteMat,
      cockpitDarkMat,
      engineMetalMat,
      gearDarkMat,
      track
    );
    registerAnchored(gaPlane, oldX - rwyPerpX * 3.8, oldZ - rwyPerpZ * 3.8, 0.07);

    // PAF S-70i Utility Helicopter on PAF Helipad
    if (ap.helipads.length > 0) {
      const [hx, hz] = ringCentroid(ap.helipads[0].p);
      const heli = new THREE.Group();
      const hBody = new THREE.Mesh(
        track(new THREE.CapsuleGeometry(0.14, 0.48, 6, 10)),
        pafRoofMat
      );
      hBody.rotation.x = Math.PI * 0.5;
      hBody.position.y = 0.22;
      heli.add(hBody);
      const hBoom = new THREE.Mesh(
        track(new THREE.CylinderGeometry(0.035, 0.065, 0.56, 6)),
        pafRoofMat
      );
      hBoom.rotation.x = -Math.PI * 0.5;
      hBoom.position.set(0, 0.25, -0.46);
      heli.add(hBoom);
      const hFin = new THREE.Mesh(
        track(new THREE.BoxGeometry(0.03, 0.22, 0.14)),
        pafRoofMat
      );
      hFin.position.set(0, 0.33, -0.72);
      heli.add(hFin);
      const mast = new THREE.Mesh(
        track(new THREE.CylinderGeometry(0.025, 0.025, 0.12, 6)),
        engineMetalMat
      );
      mast.position.set(0, 0.39, 0.02);
      heli.add(mast);
      for (let b = 0; b < 2; b++) {
        const blade = new THREE.Mesh(
          track(new THREE.BoxGeometry(1.15, 0.015, 0.055)),
          gearDarkMat
        );
        blade.rotation.y = (b * Math.PI) / 2 + 0.35;
        blade.position.set(0, 0.44, 0.02);
        heli.add(blade);
      }
      heli.rotation.y = rwyRotY;
      registerAnchored(heli, hx, hz, 0.09);
    }
  }

  // 3B. 2 Coordinated Dynamic Commercial Airliners (PAL A321 & Cebu Pacific A320neo)
  //     executing the continuous RWY 05/23 approach, touchdown, taxi, and takeoff loop!
  interface DynamicFlightActor {
    phaseOffset: number;
    plane: THREE.Group;
    gearGroup: THREE.Object3D;
    strobeMat: THREE.MeshBasicMaterial;
    beaconMat: THREE.MeshBasicMaterial;
    landingBulbMat: THREE.MeshBasicMaterial;
    landingBeamMat: THREE.ShaderMaterial;
    landingCones: THREE.Mesh[];
    groundPoolMesh: THREE.Mesh;
    groundPoolMat: THREE.MeshBasicMaterial;
    shadowMesh: THREE.Mesh;
    shadowMat: THREE.MeshBasicMaterial;
    smokeGroup: THREE.Group;
    smokeMat: THREE.MeshBasicMaterial;
  }

  const createSoftRadialAlphaTex = (
    r: number,
    gCol: number,
    b: number,
    coreAlpha: number
  ): THREE.Texture => {
    const sz = 64;
    if (typeof document !== 'undefined') {
      const cv = document.createElement('canvas');
      cv.width = sz;
      cv.height = sz;
      const c2d = cv.getContext('2d');
      if (c2d) {
        const grd = c2d.createRadialGradient(
          sz * 0.5,
          sz * 0.5,
          sz * 0.04,
          sz * 0.5,
          sz * 0.5,
          sz * 0.49
        );
        grd.addColorStop(0, `rgba(${r},${gCol},${b},${coreAlpha})`);
        grd.addColorStop(0.48, `rgba(${r},${gCol},${b},${coreAlpha * 0.45})`);
        grd.addColorStop(1, `rgba(${r},${gCol},${b},0)`);
        c2d.fillStyle = grd;
        c2d.fillRect(0, 0, sz, sz);
        const tx = new THREE.CanvasTexture(cv);
        tx.colorSpace = THREE.SRGBColorSpace;
        tx.needsUpdate = true;
        return track(tx);
      }
    }
    const dt = new THREE.DataTexture(new Uint8Array(sz * sz * 4), sz, sz, THREE.RGBAFormat);
    dt.needsUpdate = true;
    return track(dt);
  };

  const navRedMat = track(
    new THREE.MeshBasicMaterial({ color: 0xff281e })
  );
  const navGreenMat = track(
    new THREE.MeshBasicMaterial({ color: 0x22e868 })
  );
  const navTailWhiteMat = track(
    new THREE.MeshBasicMaterial({ color: 0xf8fbff })
  );
  const lightBulbSmallGeo = track(new THREE.SphereGeometry(0.085, 8, 6));
  const strobeBulbGeo = track(new THREE.SphereGeometry(0.115, 8, 6));
  const landingLampGeo = track(new THREE.SphereGeometry(0.105, 8, 6));
  const landingConeGeo = track(
    new THREE.ConeGeometry(0.66, 7.6, 20, 12, true)
  );
  // Point cone apex at origin (0,0,0) and project mouth forward along +Z!
  landingConeGeo.translate(0, -3.8, 0);
  landingConeGeo.rotateX(-Math.PI * 0.5);

  const groundPoolTex = createSoftRadialAlphaTex(255, 246, 214, 0.88);
  const shadowSoftTex = createSoftRadialAlphaTex(8, 12, 18, 0.72);
  const smokePuffGeo = track(new THREE.SphereGeometry(0.22, 8, 6));
  const groundDiscGeo = track(new THREE.PlaneGeometry(1, 1));
  groundDiscGeo.rotateX(-Math.PI * 0.5);

  const dynamicAirliners: DynamicFlightActor[] = [];
  const dynamicSpecs = [
    // Flight 1: Philippine Airlines A321 (Royal Blue + Sunburst Red)
    {
      phaseOffset: DVO_DYNAMIC_PHASE_OFFSETS[0],
      scale: 1.08,
      tail: 0x0b3b8c,
      winglet: 0x0b3b8c,
      belly: 0xdde3eb,
      stripe: 0xc82333,
    },
    // Flight 2: Philippines AirAsia A320 (Crimson Red + Crisp White)
    {
      phaseOffset: DVO_DYNAMIC_PHASE_OFFSETS[1],
      scale: 1.03,
      tail: 0xd91e2a,
      winglet: 0xd91e2a,
      belly: 0xe8edf2,
      stripe: 0xd91e2a,
    },
    // Flight 3: Cebu Pacific A320neo (Sunny Yellow + Pacific Sky Blue)
    {
      phaseOffset: DVO_DYNAMIC_PHASE_OFFSETS[2],
      scale: 1.05,
      tail: 0xf4b41a,
      winglet: 0x0093d0,
      belly: 0xe6edf5,
      stripe: 0x0093d0,
    },
  ];

  for (let di = 0; di < dynamicSpecs.length; di++) {
    const ds = dynamicSpecs[di];
    const plane = buildCompositeAirliner(
      {
        x: DVO_RWY05_XZ.x,
        z: DVO_RWY05_XZ.z,
        rotY: rwyRotY,
        scale: ds.scale,
        tailColor: ds.tail,
        wingletColor: ds.winglet,
        bellyColor: ds.belly,
        stripeColor: ds.stripe,
      },
      fuselageWhiteMat,
      cockpitDarkMat,
      engineMetalMat,
      gearDarkMat,
      track
    );
    plane.rotation.order = 'YXZ';
    const gearGroup = plane.getObjectByName('landing-gear') ?? new THREE.Group();

    const strobeMat = track(
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 1,
      })
    );
    const beaconMat = track(
      new THREE.MeshBasicMaterial({
        color: 0xff2218,
        transparent: true,
        opacity: 1,
      })
    );
    const landingBulbMat = track(
      new THREE.MeshBasicMaterial({
        color: 0xfff8df,
        transparent: true,
        opacity: 1,
      })
    );
    const landingBeamMat = track(
      new THREE.ShaderMaterial({
        uniforms: {
          uOpacity: { value: 0 },
        },
        vertexShader: `
          varying float vAlong;
          varying vec3 vNormalView;
          varying vec3 vViewPos;
          void main() {
            vAlong = clamp(position.z / 7.6, 0.0, 1.0);
            vNormalView = normalize(normalMatrix * normal);
            vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
            vViewPos = mvPos.xyz;
            gl_Position = projectionMatrix * mvPos;
          }
        `,
        fragmentShader: `
          uniform float uOpacity;
          varying float vAlong;
          varying vec3 vNormalView;
          varying vec3 vViewPos;
          void main() {
            float axialIn = smoothstep(0.0, 0.14, vAlong);
            float axialOut = pow(1.0 - vAlong, 2.65);
            vec3 viewDir = normalize(-vViewPos);
            float fresnel = pow(abs(dot(normalize(vNormalView), viewDir)), 1.85);
            float alpha = uOpacity * axialIn * axialOut * fresnel;
            if (alpha < 0.0015) discard;
            gl_FragColor = vec4(vec3(1.0, 0.955, 0.82), alpha);
          }
        `,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      })
    );

    // In local aircraft coords (+Z nose, +Y up): -X is STARBOARD (Green), +X is PORT (Red)
    const portNav = new THREE.Mesh(lightBulbSmallGeo, navRedMat);
    portNav.position.set(1.83, 0.52, -0.28);
    const stbdNav = new THREE.Mesh(lightBulbSmallGeo, navGreenMat);
    stbdNav.position.set(-1.83, 0.52, -0.28);
    const tailNav = new THREE.Mesh(lightBulbSmallGeo, navTailWhiteMat);
    tailNav.position.set(0, 0.5, -1.64);
    plane.add(portNav, stbdNav, tailNav);

    // Double-pulse white anti-collision strobes (both wingtips + tailcone)
    for (const [sx, sy, sz] of [
      [1.85, 0.62, -0.28],
      [-1.85, 0.62, -0.28],
      [0, 0.54, -1.68],
    ] as const) {
      const st = new THREE.Mesh(strobeBulbGeo, strobeMat);
      st.position.set(sx, sy, sz);
      plane.add(st);
    }

    // Dorsal & ventral red anti-collision beacons
    for (const by of [0.68, 0.21]) {
      const bc = new THREE.Mesh(lightBulbSmallGeo, beaconMat);
      bc.position.set(0, by, 0.18);
      plane.add(bc);
    }

    // Twin wing-root high-intensity landing lamps + nose-gear taxi lamp + night-only feathered light cones
    const landingCones: THREE.Mesh[] = [];
    for (const lx of [-0.31, 0.31]) {
      const bulb = new THREE.Mesh(landingLampGeo, landingBulbMat);
      bulb.position.set(lx, 0.38, 0.52);
      plane.add(bulb);

      const cone = new THREE.Mesh(landingConeGeo, landingBeamMat);
      cone.position.set(lx, 0.38, 0.55);
      cone.rotation.x = 0.055; // Slight downward aim onto runway TDZ
      cone.renderOrder = 4;
      cone.visible = false;
      plane.add(cone);
      landingCones.push(cone);
    }
    const noseLamp = new THREE.Mesh(lightBulbSmallGeo, landingBulbMat);
    noseLamp.position.set(0, 0.24, 1.14);
    gearGroup.add(noseLamp);

    // Runway / taxiway projected landing-light pool + soft aircraft contact shadow + touchdown tire smoke
    const groundPoolMat = track(
      new THREE.MeshBasicMaterial({
        map: groundPoolTex,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -6,
        polygonOffsetUnits: -6,
      })
    );
    const groundPoolMesh = new THREE.Mesh(groundDiscGeo, groundPoolMat);
    groundPoolMesh.renderOrder = 3;

    const shadowMat = track(
      new THREE.MeshBasicMaterial({
        map: shadowSoftTex,
        transparent: true,
        opacity: 0.45,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -6,
        polygonOffsetUnits: -6,
      })
    );
    const shadowMesh = new THREE.Mesh(groundDiscGeo, shadowMat);
    shadowMesh.renderOrder = 2;

    const smokeMat = track(
      new THREE.MeshBasicMaterial({
        color: 0xf1f5f9,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      })
    );
    const smokeGroup = new THREE.Group();
    for (const sx of [-0.38, 0.38]) {
      for (let sp = 0; sp < 2; sp++) {
        const puff = new THREE.Mesh(smokePuffGeo, smokeMat);
        puff.position.set(sx * (1 + sp * 0.25), 0.14 + sp * 0.06, -0.35 - sp * 0.55);
        puff.scale.set(1.1 + sp * 0.5, 0.55, 1.6 + sp * 0.8);
        smokeGroup.add(puff);
      }
    }

    structuresGroup.add(plane, groundPoolMesh, shadowMesh, smokeGroup);
    dynamicAirliners.push({
      phaseOffset: ds.phaseOffset,
      plane,
      gearGroup,
      strobeMat,
      beaconMat,
      landingBulbMat,
      landingBeamMat,
      landingCones,
      groundPoolMesh,
      groundPoolMat,
      shadowMesh,
      shadowMat,
      smokeGroup,
      smokeMat,
    });
  }

  // 4. ALS Approach Light System Stanchions & PAPI Light Bars at RWY 05 & RWY 23
  {
    const buildAlsArray = (threshX: number, threshZ: number, outUx: number, outUz: number) => {
      for (let step = 1; step <= 7; step++) {
        const dist = step * 4.2;
        const ax = threshX + outUx * dist;
        const az = threshZ + outUz * dist;
        const bar = new THREE.Group();
        const beamWidth = step === 4 ? 2.6 : 1.15;
        const crossbar = new THREE.Mesh(
          track(new THREE.BoxGeometry(beamWidth, 0.09, 0.12)),
          arffRedMat
        );
        crossbar.position.y = 0.32;
        bar.add(crossbar);
        const lampBar = new THREE.Mesh(
          track(new THREE.BoxGeometry(beamWidth * 0.92, 0.08, 0.14)),
          alsWarmLightMat
        );
        lampBar.position.y = 0.39;
        bar.add(lampBar);
        for (const sx of [-beamWidth * 0.36, beamWidth * 0.36]) {
          const post = new THREE.Mesh(
            track(new THREE.CylinderGeometry(0.03, 0.04, 0.34, 5)),
            engineMetalMat
          );
          post.position.set(sx, 0.17, 0);
          bar.add(post);
        }
        bar.rotation.y = Math.atan2(outUx, outUz);
        registerAnchored(bar, ax, az, 0.02);
      }
    };
    buildAlsArray(DVO_RWY05_XZ.x, DVO_RWY05_XZ.z, -DVO_RUNWAY_UX, -DVO_RUNWAY_UZ);
    buildAlsArray(DVO_RWY23_XZ.x, DVO_RWY23_XZ.z, DVO_RUNWAY_UX, DVO_RUNWAY_UZ);

    // 4-Box PAPI Glide-Slope Indicators beside both Touchdown Zones
    for (const end of [
      { base: DVO_RWY05_XZ, s: 32 },
      { base: DVO_RWY23_XZ, s: DVO_RUNWAY_LENGTH_UNITS - 32 },
    ]) {
      const px = DVO_RWY05_XZ.x + DVO_RUNWAY_UX * end.s - rwyPerpX * 3.4;
      const pz = DVO_RWY05_XZ.z + DVO_RUNWAY_UZ * end.s - rwyPerpZ * 3.4;
      const papi = new THREE.Group();
      for (let i = 0; i < 4; i++) {
        const box = new THREE.Mesh(
          track(new THREE.BoxGeometry(0.24, 0.14, 0.24)),
          i < 2 ? rwyEdgeLightMat : papiRedWhiteMat
        );
        box.position.set((i - 1.5) * 0.42, 0.12, 0);
        papi.add(box);
      }
      papi.rotation.y = rwyRotY;
      registerAnchored(papi, px, pz, 0.04);
    }
  }

  // Helper to build draped flat polygon meshes (turf, aprons, parking, helipads)
  const buildDrapedPolygonsGeo = (
    rings: Array<Array<[number, number]>>,
    yOffset: number,
    uvScale: number,
    fitUnitUv = false,
    subdivideMaxEdge = 0
  ): THREE.BufferGeometry => {
    const pos: number[] = [];
    const norm: number[] = [];
    const uv: number[] = [];
    const idx: number[] = [];

    const maxEdgeSq = subdivideMaxEdge > 0 ? subdivideMaxEdge * subdivideMaxEdge : 0;

    for (const rawRing of rings) {
      const upward = cleanPolygonRingUpward(rawRing);
      if (upward.length < 3) continue;
      const tris = triangulatePolygonUpward(upward);
      if (tris.length === 0) continue;

      let minX = Infinity;
      let maxX = -Infinity;
      let minZ = Infinity;
      let maxZ = -Infinity;
      if (fitUnitUv) {
        for (const [x, z] of upward) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (z < minZ) minZ = z;
          if (z > maxZ) maxZ = z;
        }
      }

      if (maxEdgeSq > 0) {
        // Recursively split large airfield turf triangles so interior vertices conform tightly to terrain
        const emitSubTri = (
          ax: number,
          az: number,
          bx: number,
          bz: number,
          cx: number,
          cz: number,
          depth: number
        ) => {
          const dAB = (bx - ax) * (bx - ax) + (bz - az) * (bz - az);
          const dBC = (cx - bx) * (cx - bx) + (cz - bz) * (cz - bz);
          const dCA = (ax - cx) * (ax - cx) + (az - cz) * (az - cz);
          const maxD = Math.max(dAB, dBC, dCA);
          if (depth < 6 && maxD > maxEdgeSq) {
            if (dAB >= dBC && dAB >= dCA) {
              const mx = (ax + bx) * 0.5;
              const mz = (az + bz) * 0.5;
              emitSubTri(ax, az, mx, mz, cx, cz, depth + 1);
              emitSubTri(mx, mz, bx, bz, cx, cz, depth + 1);
            } else if (dBC >= dAB && dBC >= dCA) {
              const mx = (bx + cx) * 0.5;
              const mz = (bz + cz) * 0.5;
              emitSubTri(ax, az, bx, bz, mx, mz, depth + 1);
              emitSubTri(ax, az, mx, mz, cx, cz, depth + 1);
            } else {
              const mx = (cx + ax) * 0.5;
              const mz = (cz + az) * 0.5;
              emitSubTri(ax, az, bx, bz, mx, mz, depth + 1);
              emitSubTri(mx, mz, bx, bz, cx, cz, depth + 1);
            }
            return;
          }
          const vBase = pos.length / 3;
          for (const [vx, vz] of [
            [ax, az],
            [bx, bz],
            [cx, cz],
          ] as const) {
            const vy =
              sampleRenderedTerrainWorldY(vx, vz, currentExaggeration) + yOffset;
            pos.push(vx, vy, vz);
            norm.push(0, 1, 0);
            uv.push(vx * uvScale, vz * uvScale);
          }
          idx.push(vBase, vBase + 1, vBase + 2);
        };
        for (const [a, b, c] of tris) {
          emitSubTri(
            upward[a][0],
            upward[a][1],
            upward[b][0],
            upward[b][1],
            upward[c][0],
            upward[c][1],
            0
          );
        }
      } else {
        const base = pos.length / 3;
        for (let i = 0; i < upward.length; i++) {
          const [x, z] = upward[i];
          const y = sampleRenderedTerrainWorldY(x, z, currentExaggeration) + yOffset;
          pos.push(x, y, z);
          norm.push(0, 1, 0);
          if (fitUnitUv) {
            uv.push(
              (x - minX) / Math.max(0.1, maxX - minX),
              (z - minZ) / Math.max(0.1, maxZ - minZ)
            );
          } else {
            uv.push(x * uvScale, z * uvScale);
          }
        }
        for (const [a, b, c] of tris) {
          idx.push(base + a, base + b, base + c);
        }
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    geo.computeBoundingSphere();
    return geo;
  };

  // Helper to build draped ribbon geometry (taxiways, yellow centerlines, internal roads)
  const buildDrapedRibbonsGeo = (
    polylines: Array<{ pts: Array<[number, number]>; width: number }>,
    yOffset: number
  ): { geo: THREE.BufferGeometry; centerSamples: Array<[number, number, number]> } => {
    const pos: number[] = [];
    const norm: number[] = [];
    const uv: number[] = [];
    const idx: number[] = [];
    const centerSamples: Array<[number, number, number]> = [];

    for (const line of polylines) {
      const sampled: Array<[number, number]> = [];
      for (let i = 0; i < line.pts.length - 1; i++) {
        const [x1, z1] = line.pts[i];
        const [x2, z2] = line.pts[i + 1];
        const segLen = Math.hypot(x2 - x1, z2 - z1);
        if (segLen < 0.04) continue;
        const steps = Math.max(1, Math.ceil(segLen / 3.8));
        for (let s = 0; s < steps; s++) {
          const f = s / steps;
          sampled.push([x1 + (x2 - x1) * f, z1 + (z2 - z1) * f]);
        }
      }
      sampled.push(line.pts[line.pts.length - 1]);
      if (sampled.length < 2) continue;

      const base = pos.length / 3;
      const halfW = line.width * 0.5;
      let accum = 0;

      for (let i = 0; i < sampled.length; i++) {
        const [px, pz] = sampled[i];
        const [prevX, prevZ] = sampled[Math.max(0, i - 1)];
        const [nextX, nextZ] = sampled[Math.min(sampled.length - 1, i + 1)];
        const tx = nextX - prevX;
        const tz = nextZ - prevZ;
        const tl = Math.hypot(tx, tz) || 1;
        const rx = -tz / tl;
        const rz = tx / tl;

        if (i > 0) accum += Math.hypot(px - sampled[i - 1][0], pz - sampled[i - 1][1]);
        const y = sampleRenderedTerrainWorldY(px, pz, currentExaggeration) + yOffset;

        pos.push(px - rx * halfW, y, pz - rz * halfW, px + rx * halfW, y, pz + rz * halfW);
        norm.push(0, 1, 0, 0, 1, 0);
        uv.push(0, accum * 0.2, 1, accum * 0.2);

        if (i % 3 === 1) {
          centerSamples.push([px, y, pz]);
        }
        if (i < sampled.length - 1) {
          const v = base + i * 2;
          idx.push(v, v + 1, v + 2, v + 1, v + 3, v + 2);
        }
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    geo.computeBoundingSphere();
    return { geo, centerSamples };
  };

  // Helper to extrude exact OSM airport buildings with grounded skirts & overhanging roofs
  const buildExtrudedPolygonBuilding = (
    rawRing: Array<[number, number]>,
    wallHeight: number,
    roofOverhang: number,
    roofPeakLift: number,
    exaggeration: number,
    baseYOffset = 0
  ): { wallGeo: THREE.BufferGeometry; roofGeo: THREE.BufferGeometry } => {
    const upward = cleanPolygonRingUpward(rawRing);
    if (upward.length < 3) {
      const empty = new THREE.BufferGeometry();
      return { wallGeo: empty, roofGeo: empty.clone() };
    }
    const [cx, cz] = ringCentroid(upward);
    const groundY = sampleRenderedTerrainWorldY(cx, cz, exaggeration) + baseYOffset;
    const skirtY = groundY - 0.35;
    const topY = groundY + wallHeight;

    const wPos: number[] = [];
    const wNorm: number[] = [];
    const wUv: number[] = [];
    const wIdx: number[] = [];

    for (let i = 0; i < upward.length; i++) {
      const [x1, z1] = upward[i];
      const [x2, z2] = upward[(i + 1) % upward.length];
      const dx = x2 - x1;
      const dz = z2 - z1;
      const len = Math.hypot(dx, dz);
      if (len < 0.02) continue;
      const nx = -dz / len;
      const nz = dx / len;
      const b = wPos.length / 3;
      wPos.push(
        x1, skirtY, z1,
        x2, skirtY, z2,
        x2, topY, z2,
        x1, topY, z1
      );
      wNorm.push(nx, 0, nz, nx, 0, nz, nx, 0, nz, nx, 0, nz);
      const uSpan = Math.max(1, Math.round(len * 0.45));
      const vSpan = Math.max(1, Math.round(wallHeight * 0.8));
      wUv.push(0, 0, uSpan, 0, uSpan, vSpan, 0, vSpan);
      wIdx.push(b, b + 1, b + 2, b, b + 2, b + 3);
    }

    const wallGeo = new THREE.BufferGeometry();
    wallGeo.setAttribute('position', new THREE.Float32BufferAttribute(wPos, 3));
    wallGeo.setAttribute('normal', new THREE.Float32BufferAttribute(wNorm, 3));
    wallGeo.setAttribute('uv', new THREE.Float32BufferAttribute(wUv, 2));
    wallGeo.setIndex(wIdx);
    wallGeo.computeBoundingSphere();

    // Overhanging roof ring + optional pitched hipped/barrel crown
    const roofRing: Array<[number, number]> = upward.map(([px, pz]) => {
      const vx = px - cx;
      const vz = pz - cz;
      const vl = Math.hypot(vx, vz) || 1;
      return [px + (vx / vl) * roofOverhang, pz + (vz / vl) * roofOverhang];
    });

    const rPos: number[] = [];
    const rUv: number[] = [];
    const rIdx: number[] = [];

    if (roofPeakLift > 0.04) {
      // Hipped / pitched roof fan to elevated ridge line along the polygon's major axis
      let sumXX = 0;
      let sumZZ = 0;
      let sumXZ = 0;
      for (const [px, pz] of roofRing) {
        const dx = px - cx;
        const dz = pz - cz;
        sumXX += dx * dx;
        sumZZ += dz * dz;
        sumXZ += dx * dz;
      }
      const theta = 0.5 * Math.atan2(2 * sumXZ, sumXX - sumZZ);
      const ux = Math.cos(theta);
      const uz = Math.sin(theta);
      let maxU = 0;
      for (const [px, pz] of roofRing) {
        const u = Math.abs((px - cx) * ux + (pz - cz) * uz);
        if (u > maxU) maxU = u;
      }
      const ridgeHalf = maxU * 0.52;
      const rA: [number, number] = [cx - ux * ridgeHalf, cz - uz * ridgeHalf];
      const rB: [number, number] = [cx + ux * ridgeHalf, cz + uz * ridgeHalf];

      for (let i = 0; i < roofRing.length; i++) {
        const [x1, z1] = roofRing[i];
        const [x2, z2] = roofRing[(i + 1) % roofRing.length];
        const mx = (x1 + x2) * 0.5;
        const mz = (z1 + z2) * 0.5;
        const proj = (mx - cx) * ux + (mz - cz) * uz;
        const t = Math.max(-1, Math.min(1, ridgeHalf > 0.1 ? proj / ridgeHalf : 0));
        const rx = cx + ux * ridgeHalf * t;
        const rz = cz + uz * ridgeHalf * t;
        const b = rPos.length / 3;
        rPos.push(x1, topY, z1, rx, topY + roofPeakLift, rz, x2, topY, z2);
        rUv.push(x1 * 0.2, z1 * 0.2, rx * 0.2, rz * 0.2, x2 * 0.2, z2 * 0.2);
        rIdx.push(b, b + 1, b + 2);
      }
      void rA;
      void rB;
    } else {
      const tris = triangulatePolygonUpward(roofRing);
      for (const [px, pz] of roofRing) {
        rPos.push(px, topY + 0.04, pz);
        rUv.push(px * 0.18, pz * 0.18);
      }
      for (const [a, b, c] of tris) {
        rIdx.push(a, b, c);
      }
    }

    const roofGeo = new THREE.BufferGeometry();
    roofGeo.setAttribute('position', new THREE.Float32BufferAttribute(rPos, 3));
    roofGeo.setAttribute('uv', new THREE.Float32BufferAttribute(rUv, 2));
    roofGeo.setIndex(rIdx);
    roofGeo.computeVertexNormals();
    roofGeo.computeBoundingSphere();

    return { wallGeo, roofGeo };
  };

  let currentExaggeration = initialExaggeration;

  const rebuildExaggerationDependentMeshes = (exaggeration: number) => {
    currentExaggeration = exaggeration;

    // Clear previous dynamic meshes
    for (const m of dynamicMeshes) {
      m.parent?.remove(m);
      m.geometry.dispose();
    }
    dynamicMeshes = [];
    if (rwyLightsInst) {
      rwyLightsInst.parent?.remove(rwyLightsInst);
      rwyLightsInst.dispose();
      rwyLightsInst = null;
    }
    if (taxiLightsInst) {
      taxiLightsInst.parent?.remove(taxiLightsInst);
      taxiLightsInst.dispose();
      taxiLightsInst = null;
    }
    if (parkedCarsInst) {
      parkedCarsInst.parent?.remove(parkedCarsInst);
      parkedCarsInst.dispose();
      parkedCarsInst = null;
    }
    if (parkedCarRoofsInst) {
      parkedCarRoofsInst.parent?.remove(parkedCarRoofsInst);
      parkedCarRoofsInst.dispose();
      parkedCarRoofsInst = null;
    }
    if (canopyColsInst) {
      canopyColsInst.parent?.remove(canopyColsInst);
      canopyColsInst.dispose();
      canopyColsInst = null;
    }

    // Update all anchored 3D groups (Tower, Airliners, Crash Tenders, ALS, PAPI)
    for (const item of anchoredGroups) {
      item.obj.position.set(
        item.x,
        sampleRenderedTerrainWorldY(item.x, item.z, exaggeration) + item.yOff,
        item.z
      );
    }

    const addDynMesh = (
      parent: THREE.Group,
      geo: THREE.BufferGeometry,
      mat: THREE.Material,
      cast = false
    ) => {
      const m = new THREE.Mesh(geo, mat);
      m.castShadow = cast && !isSoftwareGl;
      m.receiveShadow = !isSoftwareGl;
      parent.add(m);
      dynamicMeshes.push(m);
      return m;
    };

    // A. Graded Airfield Mow Turf (Aerodrome + PAF Tactical Base, subdivided so interior hugs terrain)
    addDynMesh(
      pavementsGroup,
      buildDrapedPolygonsGeo([ap.aerodrome, ap.pafBase], 0.032, 0.08, false, 11.0),
      turfMat
    );

    // B. 12 Concrete Aircraft Aprons & 7 Landside Striped Parking Lots
    addDynMesh(
      pavementsGroup,
      buildDrapedPolygonsGeo(
        ap.aprons.map((a) => a.p),
        0.048,
        0.22
      ),
      apronMat
    );
    addDynMesh(
      pavementsGroup,
      buildDrapedPolygonsGeo(
        ap.parkings.map((pk) => pk.p),
        0.048,
        0.28
      ),
      parkingMat
    );

    // Populate Landside Parking Lots with Instanced Parked Cars & Shuttle Vans
    const carSpots: Array<[number, number, number, number]> = [];
    const carPalette = [0xf4f6f9, 0xd9dfe6, 0x2c3540, 0x9b2c2c, 0x26548c, 0xc89628];
    let pSeed = 77123;
    const pRand = () => {
      pSeed = (pSeed * 1664525 + 1013904223) >>> 0;
      return pSeed / 0xffffffff;
    };
    for (const pk of ap.parkings) {
      const [pcx, pcz] = ringCentroid(pk.p);
      for (let r = -2; r <= 2; r++) {
        for (let c = -3; c <= 3; c++) {
          if (pRand() > 0.62) continue;
          const wx = pcx + c * 0.68 * DVO_RUNWAY_UX + r * 0.92 * rwyPerpX;
          const wz = pcz + c * 0.68 * DVO_RUNWAY_UZ + r * 0.92 * rwyPerpZ;
          const wy = sampleRenderedTerrainWorldY(wx, wz, exaggeration) + 0.055;
          carSpots.push([wx, wy, wz, carPalette[Math.floor(pRand() * carPalette.length)]]);
        }
      }
    }
    if (carSpots.length > 0) {
      const bodyGeo = new THREE.BoxGeometry(0.22, 0.11, 0.44);
      bodyGeo.translate(0, 0.065, 0);
      const cabinGeo = new THREE.BoxGeometry(0.19, 0.08, 0.24);
      cabinGeo.translate(0, 0.145, -0.02);
      parkedCarsInst = new THREE.InstancedMesh(
        bodyGeo,
        fuselageWhiteMat,
        carSpots.length
      );
      parkedCarRoofsInst = new THREE.InstancedMesh(
        cabinGeo,
        cockpitDarkMat,
        carSpots.length
      );
      const col = new THREE.Color();
      for (let i = 0; i < carSpots.length; i++) {
        const [cx, cy, cz, hex] = carSpots[i];
        dummy.position.set(cx, cy, cz);
        dummy.rotation.set(0, Math.atan2(rwyPerpX, rwyPerpZ), 0);
        dummy.scale.setScalar(1);
        dummy.updateMatrix();
        parkedCarsInst.setMatrixAt(i, dummy.matrix);
        parkedCarRoofsInst.setMatrixAt(i, dummy.matrix);
        col.setHex(hex);
        parkedCarsInst.setColorAt(i, col);
      }
      parkedCarsInst.instanceMatrix.needsUpdate = true;
      parkedCarRoofsInst.instanceMatrix.needsUpdate = true;
      if (parkedCarsInst.instanceColor) parkedCarsInst.instanceColor.needsUpdate = true;
      parkedCarsInst.computeBoundingSphere();
      parkedCarRoofsInst.computeBoundingSphere();
      structuresGroup.add(parkedCarsInst, parkedCarRoofsInst);
    }

    // C. 47 Internal Airport Access & Perimeter Service Roads
    const roadRibbons = buildDrapedRibbonsGeo(
      ap.internalRoads.map((r) => ({
        pts: r.p,
        width: r.t === 'access' ? 0.72 : 0.48,
      })),
      0.056
    );
    addDynMesh(pavementsGroup, roadRibbons.geo, accessRoadMat);

    // D. 57 Taxiways (+ full-length NW parallel taxiway extension) + Aviation-Yellow Centerlines + Green Lights
    const allTaxiPolylines = [
      ...ap.taxiways.map((tw) => ({
        pts: tw.p,
        width: tw.ref ? 2.25 : 1.78,
      })),
      { pts: DVO_NW_PARALLEL_TAXI_EXTENSION, width: 2.25 },
    ];
    const taxiRibbons = buildDrapedRibbonsGeo(allTaxiPolylines, 0.07);
    addDynMesh(pavementsGroup, taxiRibbons.geo, taxiwayAsphaltMat);

    const taxiStripes = buildDrapedRibbonsGeo(
      allTaxiPolylines.map((tw) => ({
        pts: tw.pts,
        width: 0.14,
      })),
      0.082
    );
    addDynMesh(pavementsGroup, taxiStripes.geo, taxiYellowMat);

    if (taxiRibbons.centerSamples.length > 0) {
      const tlGeo = new THREE.BoxGeometry(0.14, 0.08, 0.14);
      const step = Math.max(1, Math.floor(taxiRibbons.centerSamples.length / 180));
      const count = Math.ceil(taxiRibbons.centerSamples.length / step);
      taxiLightsInst = new THREE.InstancedMesh(tlGeo, taxiGreenLightMat, count);
      let k = 0;
      for (let i = 0; i < taxiRibbons.centerSamples.length && k < count; i += step) {
        const [lx, ly, lz] = taxiRibbons.centerSamples[i];
        dummy.position.set(lx, ly + 0.03, lz);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.setScalar(1);
        dummy.updateMatrix();
        taxiLightsInst.setMatrixAt(k++, dummy.matrix);
      }
      taxiLightsInst.count = k;
      taxiLightsInst.instanceMatrix.needsUpdate = true;
      taxiLightsInst.computeBoundingSphere();
      pavementsGroup.add(taxiLightsInst);
    }

    // E. 3,211m x 46m (+ Shoulders + Blast Pads) Runway 05/23 Draped Strip with ICAO Markings
    {
      const blastUnits = 11.5;
      const totalU = DVO_RUNWAY_LENGTH_UNITS + blastUnits * 2;
      const startX = DVO_RWY05_XZ.x - DVO_RUNWAY_UX * blastUnits;
      const startZ = DVO_RWY05_XZ.z - DVO_RUNWAY_UZ * blastUnits;
      const halfWidth = 3.05; // 61m total including 7.5m paved shoulders on each side of 46m runway
      const segs = 68;

      const rPos: number[] = [];
      const rNorm: number[] = [];
      const rUv: number[] = [];
      const rIdx: number[] = [];
      const edgeLights: Array<[number, number, number]> = [];

      for (let i = 0; i <= segs; i++) {
        const f = i / segs;
        const cx = startX + DVO_RUNWAY_UX * totalU * f;
        const cz = startZ + DVO_RUNWAY_UZ * totalU * f;
        const lx = cx - rwyPerpX * halfWidth;
        const lz = cz - rwyPerpZ * halfWidth;
        const rx = cx + rwyPerpX * halfWidth;
        const rz = cz + rwyPerpZ * halfWidth;
        const ly = sampleRenderedTerrainWorldY(lx, lz, exaggeration) + 0.096;
        const ry = sampleRenderedTerrainWorldY(rx, rz, exaggeration) + 0.096;

        rPos.push(lx, ly, lz, rx, ry, rz);
        rNorm.push(0, 1, 0, 0, 1, 0);
        rUv.push(f, 0, f, 1);

        if (i >= 2 && i <= segs - 2 && i % 2 === 0) {
          edgeLights.push(
            [cx - rwyPerpX * 2.42, ly + 0.05, cz - rwyPerpZ * 2.42],
            [cx + rwyPerpX * 2.42, ry + 0.05, cz + rwyPerpZ * 2.42]
          );
        }

        if (i < segs) {
          const v = i * 2;
          rIdx.push(v, v + 1, v + 2, v + 1, v + 3, v + 2);
        }
      }

      const rwyGeo = new THREE.BufferGeometry();
      rwyGeo.setAttribute('position', new THREE.Float32BufferAttribute(rPos, 3));
      rwyGeo.setAttribute('normal', new THREE.Float32BufferAttribute(rNorm, 3));
      rwyGeo.setAttribute('uv', new THREE.Float32BufferAttribute(rUv, 2));
      rwyGeo.setIndex(rIdx);
      rwyGeo.computeBoundingSphere();
      addDynMesh(pavementsGroup, rwyGeo, runwayMat);

      if (edgeLights.length > 0) {
        const elGeo = new THREE.BoxGeometry(0.18, 0.14, 0.18);
        rwyLightsInst = new THREE.InstancedMesh(elGeo, rwyEdgeLightMat, edgeLights.length);
        for (let i = 0; i < edgeLights.length; i++) {
          const [ex, ey, ez] = edgeLights[i];
          dummy.position.set(ex, ey, ez);
          dummy.rotation.set(0, rwyRotY, 0);
          dummy.scale.setScalar(1);
          dummy.updateMatrix();
          rwyLightsInst.setMatrixAt(i, dummy.matrix);
        }
        rwyLightsInst.instanceMatrix.needsUpdate = true;
        rwyLightsInst.computeBoundingSphere();
        pavementsGroup.add(rwyLightsInst);
      }
    }

    // F. 8 Helipads (`H` circles)
    if (ap.helipads.length > 0) {
      addDynMesh(
        pavementsGroup,
        buildDrapedPolygonsGeo(
          ap.helipads.map((hp) => hp.p),
          0.09,
          0.5,
          true
        ),
        helipadMat
      );
    }

    // G. Leandro Locsin Malay-Mindanao Main Passenger Terminal (`mainTerminal`)
    if (ap.mainTerminal.length >= 3) {
      const term = buildExtrudedPolygonBuilding(
        ap.mainTerminal,
        1.58,
        0.52,
        0.58,
        exaggeration
      );
      addDynMesh(structuresGroup, term.wallGeo, terminalGlassMat, true);
      addDynMesh(structuresGroup, term.roofGeo, locsinSlateRoofMat, true);

      // Second upper clerestory Malay ridge tier along the Main Terminal spine
      const [tcx, tcz] = ringCentroid(ap.mainTerminal);
      const upperRing: Array<[number, number]> = ap.mainTerminal.map(([px, pz]) => [
        tcx + (px - tcx) * 0.56,
        tcz + (pz - tcz) * 0.56,
      ]);
      const clerestory = buildExtrudedPolygonBuilding(
        upperRing,
        0.48,
        0.34,
        0.46,
        exaggeration,
        1.56
      );
      addDynMesh(structuresGroup, clerestory.wallGeo, terminalGlassMat, true);
      addDynMesh(structuresGroup, clerestory.roofGeo, locsinSlateRoofMat, true);
    }

    // H. Iconic Landside Entrance Canopy with 6 Skylight Cutouts (`canopyOuter` - `canopyHoles`)
    if (ap.canopyOuter.length >= 3) {
      const outer =
        signedAreaXZ(ap.canopyOuter) > 0
          ? [...ap.canopyOuter].reverse()
          : ap.canopyOuter;
      const contour = outer.map(([x, z]) => new THREE.Vector2(x, z));
      const holes = ap.canopyHoles
        .filter((h) => h.length >= 3)
        .map((h) => {
          const ordered = signedAreaXZ(h) < 0 ? [...h].reverse() : h;
          return ordered.map(([x, z]) => new THREE.Vector2(x, z));
        });
      const tris = THREE.ShapeUtils.triangulateShape(contour, holes);
      const allPts: Array<[number, number]> = [...outer];
      for (const h of ap.canopyHoles) {
        if (h.length < 3) continue;
        const ordered = signedAreaXZ(h) < 0 ? [...h].reverse() : h;
        allPts.push(...ordered);
      }

      const [ccx, ccz] = ringCentroid(outer);
      const canopyY = sampleRenderedTerrainWorldY(ccx, ccz, exaggeration) + 1.16;
      const cPos: number[] = [];
      const cNorm: number[] = [];
      const cUv: number[] = [];
      const cIdx: number[] = [];

      for (const [x, z] of allPts) {
        cPos.push(x, canopyY, z);
        cNorm.push(0, 1, 0);
        cUv.push(x * 0.2, z * 0.2);
      }
      for (const [a, b, c] of tris) {
        cIdx.push(a, c, b);
      }
      const canopyGeo = new THREE.BufferGeometry();
      canopyGeo.setAttribute('position', new THREE.Float32BufferAttribute(cPos, 3));
      canopyGeo.setAttribute('normal', new THREE.Float32BufferAttribute(cNorm, 3));
      canopyGeo.setAttribute('uv', new THREE.Float32BufferAttribute(cUv, 2));
      canopyGeo.setIndex(cIdx);
      canopyGeo.computeBoundingSphere();
      addDynMesh(structuresGroup, canopyGeo, canopyWhiteSteelMat, true);

      // Slender steel support columns around canopy perimeter
      const colGeo = new THREE.CylinderGeometry(0.065, 0.085, 1.18, 6);
      colGeo.translate(0, 0.58, 0);
      const colStep = Math.max(1, Math.floor(outer.length / 18));
      const colPts: Array<[number, number]> = [];
      for (let i = 0; i < outer.length; i += colStep) {
        colPts.push(outer[i]);
      }
      canopyColsInst = new THREE.InstancedMesh(colGeo, engineMetalMat, colPts.length);
      for (let i = 0; i < colPts.length; i++) {
        const [px, pz] = colPts[i];
        const gy = sampleRenderedTerrainWorldY(px, pz, exaggeration);
        dummy.position.set(px, gy, pz);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.setScalar(1);
        dummy.updateMatrix();
        canopyColsInst.setMatrixAt(i, dummy.matrix);
      }
      canopyColsInst.instanceMatrix.needsUpdate = true;
      canopyColsInst.computeBoundingSphere();
      structuresGroup.add(canopyColsInst);
    }

    // I. 4 Exact OSM Elevated Aerobridge Jetways (`jetBridges`)
    for (const jb of ap.jetBridges) {
      if (jb.p.length < 3) continue;
      const [jx, jz] = ringCentroid(jb.p);
      const jw = buildExtrudedPolygonBuilding(jb.p, 0.36, 0.04, 0, exaggeration, 0.56);
      addDynMesh(structuresGroup, jw.wallGeo, jetwayMat, true);
      addDynMesh(structuresGroup, jw.roofGeo, canopyWhiteSteelMat, true);

      // Wheeled hydraulic support stanchion under jetway cab
      const legGeo = new THREE.BoxGeometry(0.22, 0.62, 0.22);
      const gy = sampleRenderedTerrainWorldY(jx, jz, exaggeration);
      legGeo.translate(jx, gy + 0.31, jz);
      addDynMesh(structuresGroup, legGeo, engineMetalMat);
    }

    // J. Cargo Terminal, Old Sasa Terminal, ATC Base, ARFF Station, Retail, Duty-Free & Admin Buildings
    const auxBuildings: Array<{
      ring: Array<[number, number]>;
      h: number;
      overhang: number;
      peak: number;
      wallMat: THREE.Material;
      roofMat: THREE.Material;
    }> = [
      { ring: ap.cargoTerminal, h: 0.98, overhang: 0.22, peak: 0.24, wallMat: terminalStoneMat, roofMat: hangarRoofMat },
      { ring: ap.oldTerminal, h: 0.84, overhang: 0.26, peak: 0.32, wallMat: terminalStoneMat, roofMat: heritageTerracottaRoofMat },
      { ring: ap.atcBase, h: 0.86, overhang: 0.18, peak: 0.18, wallMat: terminalStoneMat, roofMat: locsinSlateRoofMat },
      { ring: ap.arffStation, h: 0.88, overhang: 0.2, peak: 0.2, wallMat: arffRedMat, roofMat: hangarRoofMat },
      { ring: ap.retailWest, h: 0.64, overhang: 0.22, peak: 0.24, wallMat: terminalStoneMat, roofMat: locsinSlateRoofMat },
      { ring: ap.retailEast, h: 0.64, overhang: 0.22, peak: 0.24, wallMat: terminalStoneMat, roofMat: locsinSlateRoofMat },
      { ring: ap.emergencyBldg, h: 0.68, overhang: 0.16, peak: 0.18, wallMat: terminalStoneMat, roofMat: arffRedMat },
      { ring: ap.southOpsBldg, h: 0.72, overhang: 0.18, peak: 0.22, wallMat: terminalStoneMat, roofMat: hangarRoofMat },
      ...ap.adminBldgs.map((ring) => ({
        ring,
        h: 0.76,
        overhang: 0.18,
        peak: 0.22,
        wallMat: terminalStoneMat,
        roofMat: locsinSlateRoofMat,
      })),
      ...ap.dutyFreeBldgs.map((ring) => ({
        ring,
        h: 0.72,
        overhang: 0.2,
        peak: 0.22,
        wallMat: terminalGlassMat,
        roofMat: locsinSlateRoofMat,
      })),
    ];

    for (const b of auxBuildings) {
      if (!b.ring || b.ring.length < 3) continue;
      const built = buildExtrudedPolygonBuilding(
        b.ring,
        b.h,
        b.overhang,
        b.peak,
        exaggeration
      );
      addDynMesh(structuresGroup, built.wallGeo, b.wallMat, true);
      addDynMesh(structuresGroup, built.roofGeo, b.roofMat, true);
    }

    // K. 12 Wide-Span Aircraft Maintenance Hangars (`hangars`)
    for (const hg of ap.hangars) {
      if (hg.p.length < 3) continue;
      const built = buildExtrudedPolygonBuilding(hg.p, 1.05, 0.16, 0.34, exaggeration);
      addDynMesh(structuresGroup, built.wallGeo, canopyWhiteSteelMat, true);
      addDynMesh(structuresGroup, built.roofGeo, hangarRoofMat, true);
    }

    // L. 20 Philippine Air Force (PAF TOG-11) Tactical Airbase Buildings (`pafBuildings`)
    for (const pb of ap.pafBuildings) {
      if (pb.p.length < 3) continue;
      const built = buildExtrudedPolygonBuilding(pb.p, 0.74, 0.18, 0.24, exaggeration);
      addDynMesh(structuresGroup, built.wallGeo, terminalStoneMat, true);
      addDynMesh(structuresGroup, built.roofGeo, pafRoofMat, true);
    }
  };

  rebuildExaggerationDependentMeshes(initialExaggeration);

  const updateExaggeration = (exaggeration: number) => {
    if (Math.abs(exaggeration - currentExaggeration) < 0.001) return;
    rebuildExaggerationDependentMeshes(exaggeration);
  };

  const updateNightLighting = (nightStrength: number, elapsedSeconds: number) => {
    terminalGlassMat.emissiveIntensity = nightStrength * 2.6;
    rwyEdgeLightMat.emissiveIntensity = nightStrength * 4.2;
    taxiGreenLightMat.emissiveIntensity = nightStrength * 3.6;
    papiRedWhiteMat.emissiveIntensity = nightStrength * 3.8;

    const strobe = 0.55 + 0.45 * Math.sin(elapsedSeconds * 5.5);
    alsWarmLightMat.emissiveIntensity = nightStrength * 4.4 * strobe;

    const rotSweep = 0.35 + 0.65 * Math.max(0, Math.sin(elapsedSeconds * 2.8));
    towerBeaconMat.emissiveIntensity = nightStrength * 4.8 * rotSweep;
  };

  const updateDynamic = (
    elapsedSeconds: number,
    nightStrength: number,
    cameraPos?: THREE.Vector3
  ) => {
    if (!structuresGroup.visible) return;

    // Optional distance guard only when camera is > 32 km away (e.g. far Tagum street closeup)
    if (cameraPos) {
      const dx = cameraPos.x - 364;
      const dz = cameraPos.z - -580;
      if (dx * dx + dz * dz > 2600 * 2600) return;
    }

    for (let i = 0; i < dynamicAirliners.length; i++) {
      const actor = dynamicAirliners[i];
      const k = evaluateDvoAirlinerLoop(
        elapsedSeconds,
        actor.phaseOffset,
        currentExaggeration
      );

      actor.plane.position.set(k.x, k.y, k.z);
      actor.plane.rotation.set(k.pitchRad, k.headingRad, k.rollRad);

      // Smoothly retract/extend tricycle landing gear into fuselage belly
      actor.gearGroup.visible = k.gearDeploy > 0.02;
      actor.gearGroup.scale.set(1, Math.max(0.05, k.gearDeploy), 1);
      actor.gearGroup.position.y = (1 - k.gearDeploy) * 0.34;

      // ICAO Double-Pulse White Strobe + Out-of-Phase Red Rotating Beacon
      const strobePhase = (elapsedSeconds + i * 0.47) % 1.32;
      const strobeOn =
        strobePhase < 0.085 || (strobePhase > 0.17 && strobePhase < 0.255);
      actor.strobeMat.opacity = strobeOn ? 1.0 : 0.08;
      const strobeScale = strobeOn ? 1.35 + nightStrength * 0.55 : 0.45;
      actor.strobeMat.color.setHex(strobeOn ? 0xffffff : 0x94a3b8);
      void strobeScale;

      const beaconPhase = (elapsedSeconds + 0.66 + i * 0.47) % 1.18;
      const beaconPulse = Math.max(0.12, Math.pow(Math.max(0, Math.sin(beaconPhase * Math.PI)), 3));
      actor.beaconMat.opacity = 0.2 + 0.8 * beaconPulse;

      // High-intensity landing lamps & night-only feathered volumetric forward light cones
      const darkSkyFactor = Math.max(
        0,
        Math.min(1, (nightStrength - 0.78) / 0.18)
      );
      const beamVis = k.landingLightFactor * darkSkyFactor * 0.42;
      actor.landingBulbMat.opacity =
        k.landingLightFactor * (0.28 + darkSkyFactor * 0.72);
      actor.landingBeamMat.uniforms.uOpacity.value = beamVis;
      const showCones = beamVis > 0.004;
      for (let ci = 0; ci < actor.landingCones.length; ci++) {
        actor.landingCones[ci].visible = showCones;
      }

      // Projected ground light pool ahead of nose at dusk/night when close to runway/taxiway surface
      const groundY = k.y - k.altAboveSurface;
      const altFade = Math.max(0, 1 - k.altAboveSurface / 4.2);
      const poolAlpha =
        k.landingLightFactor * altFade * darkSkyFactor * 0.56;
      actor.groundPoolMesh.visible = poolAlpha > 0.012;
      if (actor.groundPoolMesh.visible) {
        const fwdX = Math.sin(k.headingRad);
        const fwdZ = Math.cos(k.headingRad);
        actor.groundPoolMesh.position.set(
          k.x + fwdX * 4.2,
          groundY + 0.018,
          k.z + fwdZ * 4.2
        );
        actor.groundPoolMesh.rotation.set(-Math.PI * 0.5, 0, -k.headingRad);
        actor.groundPoolMesh.scale.set(2.5, 6.2, 1);
        actor.groundPoolMat.opacity = poolAlpha;
      }

      // Ground contact shadow beneath fuselage & wings (fades softly with altitude)
      const shadowFade = Math.max(0, 1 - k.altAboveSurface / 9.5);
      actor.shadowMesh.visible = shadowFade > 0.02;
      if (actor.shadowMesh.visible) {
        actor.shadowMesh.position.set(k.x, groundY + 0.012, k.z);
        actor.shadowMesh.rotation.set(-Math.PI * 0.5, 0, -k.headingRad);
        const spread = 1 + k.altAboveSurface * 0.08;
        actor.shadowMesh.scale.set(3.4 * spread, 3.8 * spread, 1);
        actor.shadowMat.opacity =
          shadowFade * (0.46 - nightStrength * 0.22);
      }

      // Main-gear touchdown white tire-smoke puff
      actor.smokeGroup.visible = k.touchdownSmokeFactor > 0.02;
      if (actor.smokeGroup.visible) {
        actor.smokeGroup.position.set(k.x, groundY + 0.02, k.z);
        actor.smokeGroup.rotation.set(0, k.headingRad, 0);
        const puffScale = 0.85 + (1 - k.touchdownSmokeFactor) * 1.15;
        actor.smokeGroup.scale.set(puffScale, 0.8 + puffScale * 0.25, puffScale * 1.35);
        actor.smokeMat.opacity = k.touchdownSmokeFactor * 0.68;
      }
    }
  };

  // Position dynamic airliners immediately on creation so frame 0 is ready
  updateDynamic(0, 0);

  const setVisible = (buildingsVisible: boolean, roadsVisible: boolean) => {
    structuresGroup.visible = buildingsVisible;
    pavementsGroup.visible = buildingsVisible || roadsVisible;
  };

  const dispose = () => {
    for (const m of dynamicMeshes) {
      m.geometry.dispose();
    }
    rwyLightsInst?.dispose();
    taxiLightsInst?.dispose();
    parkedCarsInst?.dispose();
    parkedCarRoofsInst?.dispose();
    canopyColsInst?.dispose();
    for (const d of disposables) {
      d.dispose();
    }
  };

  return {
    group,
    updateExaggeration,
    updateNightLighting,
    updateDynamic,
    setVisible,
    dispose,
  };
}
