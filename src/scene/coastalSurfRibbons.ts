import * as THREE from 'three';
import {
  type CelestialLightingConfig,
  fbm2D,
  sampleCoastalSignedDistance,
} from './davaoGeo';
import {
  HYDRO_AND_AIRPORT_DATA,
  NORTH_TAGUM_HYDRO,
  SUPPLEMENT_DATA,
  isInsideAnyRiverWater,
  sampleEstuaryMouthCarveWeight,
} from './hydrologyAndCoast';

export type SurfZoneKind = 'sandy-beach' | 'coastal-seawall';

export interface SurfRibbonStation {
  /** Exact inner waterline / seawall-toe X in world units */
  x: number;
  /** Exact inner waterline / seawall-toe Z in world units */
  z: number;
  /** Outward (seaward) unit normal X */
  nx: number;
  /** Outward (seaward) unit normal Z */
  nz: number;
  /** Cumulative arc-length along this contour in world units (1u = 10m) */
  arcUnits: number;
  /** Cross-shore surf zone width in world units */
  widthUnits: number;
  /** Smooth endpoint / estuary fade factor [0..1] */
  taper: number;
}

export interface SurfRibbonContour {
  id: string;
  kind: SurfZoneKind;
  closed: boolean;
  stations: SurfRibbonStation[];
}

export interface CoastalSurfSystem {
  mesh: THREE.Mesh;
  contours: ReadonlyArray<SurfRibbonContour>;
  setVisible: (visible: boolean) => void;
  updateLighting: (cfg: CelestialLightingConfig) => void;
  updateFrame: (elapsedSeconds: number) => void;
  dispose: () => void;
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

/**
 * Computes the outward (seaward) unit normal of the signed coastal distance field at (x, z),
 * and optionally refines (x, z) onto the exact 0m shoreline contour (sampleCoastalSignedDistance = targetSigned).
 */
function projectToShorelineWithSeawardNormal(
  rawX: number,
  rawZ: number,
  targetSigned = -0.06
): { x: number; z: number; nx: number; nz: number; signedAfter: number } | null {
  let x = rawX;
  let z = rawZ;
  const eps = 0.45;
  let nx = 0;
  let nz = 1;

  for (let iter = 0; iter < 2; iter++) {
    const sC = sampleCoastalSignedDistance(x, z);
    const sPx = sampleCoastalSignedDistance(x + eps, z);
    const sMx = sampleCoastalSignedDistance(x - eps, z);
    const sPz = sampleCoastalSignedDistance(x, z + eps);
    const sMz = sampleCoastalSignedDistance(x, z - eps);
    // Gradient of shoreSigned points inland (+), so negative gradient points strictly seaward!
    const gx = (sPx - sMx) / (2 * eps);
    const gz = (sPz - sMz) / (2 * eps);
    const gLen = Math.hypot(gx, gz);
    if (gLen < 1e-4) {
      return null;
    }
    nx = -gx / gLen;
    nz = -gz / gLen;
    const stepErr = clamp(sC - targetSigned, -3.2, 3.2);
    // Moving along +nx, +nz decreases shoreSigned by stepErr
    x += nx * stepErr;
    z += nz * stepErr;
  }

  const signedAfter = sampleCoastalSignedDistance(x, z);
  return { x, z, nx, nz, signedAfter };
}

/**
 * Excludes vertical heavy-cargo container quay walls (Sta. Ana Port concrete apron & Sasa Km 11 apron)
 * and open river estuary mouths where shoreline surf should part naturally.
 */
function isExcludedPortQuayOrEstuary(x: number, z: number, isIsland: boolean): boolean {
  if (!isIsland) {
    if (isInsideAnyRiverWater(x, z, 1.4)) return true;
    if (sampleEstuaryMouthCarveWeight(x, z) > 0.14) return true;
    // Sta. Ana Port commercial concrete quay apron & finger piers (z: -68.5 .. -29.5)
    if (x >= 149.0 && x <= 174.0 && z >= -68.5 && z <= -29.5) return true;
    // Sasa Km 11 international container & RoRo concrete quay apron (z: -484.5 .. -465.5)
    if (x >= 498.0 && x <= 520.0 && z >= -484.5 && z <= -465.5) return true;
  }
  return false;
}

/**
 * Classifies whether a Davao mainland coastal point belongs to the Davao City Coastal Road
 * rock-riprap seawall revetment (Bago Aplaya/Talomo -> Matina Aplaya -> Times Beach -> Ecoland
 * -> Bucana -> Roxas Rotunda -> Magsaysay Park -> Agdao).
 */
export function isMainlandCoastalSeawallZone(x: number, z: number): boolean {
  // 1. Bago Aplaya – Talomo West Coastal Road revetment (west of Talomo offshore bridge)
  if (x >= -782 && x <= -583 && z >= 288 && z <= 355) return true;
  // 2. Matina Aplaya – Punta Dumalag – Times Beach Esplanade – Ecoland Coastal Road seawall
  if (x >= -516 && x <= -84 && z >= 292 && z <= 392) return true;
  // 3. Bucana East – Roxas Rotunda – Magsaysay Cove – Sta. Ana / R. Castillo seawall
  if (x >= -40 && x <= 165 && z >= -108 && z <= 278) return true;
  return false;
}

function resamplePolyline2D(
  pts: ReadonlyArray<readonly [number, number]>,
  stepUnits: number,
  closed: boolean
): Array<[number, number]> {
  if (pts.length < 2) return [];
  const out: Array<[number, number]> = [];
  const segCount = closed ? pts.length : pts.length - 1;
  let carry = 0;

  out.push([pts[0][0], pts[0][1]]);
  for (let i = 0; i < segCount; i++) {
    const [x0, z0] = pts[i];
    const [x1, z1] = pts[(i + 1) % pts.length];
    const dx = x1 - x0;
    const dz = z1 - z0;
    const segLen = Math.hypot(dx, dz);
    if (segLen < 1e-4) continue;

    let d = stepUnits - carry;
    while (d <= segLen) {
      const t = d / segLen;
      out.push([x0 + dx * t, z0 + dz * t]);
      d += stepUnits;
    }
    carry = segLen - (d - stepUnits);
  }

  if (!closed) {
    const last = pts[pts.length - 1];
    const prev = out[out.length - 1];
    if (Math.hypot(last[0] - prev[0], last[1] - prev[1]) > stepUnits * 0.25) {
      out.push([last[0], last[1]]);
    }
  }
  return out;
}

function smoothStationNormals(stations: SurfRibbonStation[], closed: boolean): void {
  const n = stations.length;
  if (n < 3) return;
  const smoothedX = new Float32Array(n);
  const smoothedZ = new Float32Array(n);
  for (let pass = 0; pass < 3; pass++) {
    for (let i = 0; i < n; i++) {
      const iPrev = closed ? (i - 1 + n) % n : Math.max(0, i - 1);
      const iNext = closed ? (i + 1) % n : Math.min(n - 1, i + 1);
      const sx = stations[iPrev].nx * 0.25 + stations[i].nx * 0.5 + stations[iNext].nx * 0.25;
      const sz = stations[iPrev].nz * 0.25 + stations[i].nz * 0.5 + stations[iNext].nz * 0.25;
      const len = Math.hypot(sx, sz) || 1;
      smoothedX[i] = sx / len;
      smoothedZ[i] = sz / len;
    }
    for (let i = 0; i < n; i++) {
      stations[i].nx = smoothedX[i];
      stations[i].nz = smoothedZ[i];
    }
  }

  // Clamp seaward surf width inside tight concave coves so adjacent seaward rays never cross
  const segCount = closed ? n : n - 1;
  for (let i = 0; i < segCount; i++) {
    const a = stations[i];
    const b = stations[(i + 1) % n];
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const segLenSq = dx * dx + dz * dz;
    if (segLenSq < 1e-5) continue;
    // Seaward edge vector at width w is (dx + w*(b.nx - a.nx), dz + w*(b.nz - a.nz)).
    // If dot(dP, dN) < 0, the seaward rays converge at wFocal = -segLenSq / dot(dP, dN).
    const dnx = b.nx - a.nx;
    const dnz = b.nz - a.nz;
    const convDot = dx * dnx + dz * dnz;
    if (convDot < -1e-4) {
      const wFocal = -segLenSq / convDot;
      const safeCap = Math.max(1.5, wFocal * 0.82);
      if (a.widthUnits > safeCap) a.widthUnits = safeCap;
      if (b.widthUnits > safeCap) b.widthUnits = safeCap;
    }
  }
}

function finalizeOpenContourTapers(stations: SurfRibbonStation[]): void {
  const n = stations.length;
  if (n < 2) return;
  const totalArc = Math.max(0.01, stations[n - 1].arcUnits);
  const fadeDist = Math.min(4.2, totalArc * 0.24);
  for (let i = 0; i < n; i++) {
    const dStart = stations[i].arcUnits;
    const dEnd = totalArc - stations[i].arcUnits;
    const endFade = Math.min(smoothstep(0, fadeDist, dStart), smoothstep(0, fadeDist, dEnd));
    stations[i].taper *= endFade;
  }
}

/**
 * Times Beach – Ecoland 2.7km Coastal Road Esplanade rock-riprap seawall spine
 * (matches CONTINUOUS_COASTAL_ESPLANADE_SPINE in timesBeachEsplanade.ts where sloped rock riprap
 * meets sea level Y = 0.0 at ~1.84u seaward of the spine).
 */
const TIMES_BEACH_SEAWALL_SPINE: ReadonlyArray<readonly [number, number]> = [
  [-357.6, 371.4],
  [-349.2, 369.2],
  [-341.0, 366.4],
  [-327.6, 361.0],
  [-314.0, 355.4],
  [-302.2, 350.6],
  [-294.9, 347.7],
  [-286.3, 344.7],
  [-274.9, 341.1],
  [-262.5, 338.1],
  [-252.9, 335.9],
  [-245.0, 334.35],
  [-239.5, 333.72],
  [-235.2, 333.65],
  [-232.2, 333.95],
  [-229.8, 333.92],
  [-227.2, 333.25],
  [-224.0, 331.65],
  [-220.2, 330.05],
  [-215.0, 328.78],
  [-207.4, 327.58],
  [-194.5, 325.38],
  [-181.7, 323.18],
  [-170.6, 321.28],
  [-160.4, 319.48],
  [-147.1, 317.28],
  [-133.5, 314.88],
  [-120.0, 312.58],
  [-105.8, 309.88],
  [-99.0, 307.08],
];

/**
 * Magsaysay Cove & Agdao offshore Coastal Road rock-riprap seawall causeway segments
 * flanking Sta. Ana Port (matches staCausewaySpine in cityBuilder.ts).
 */
const MAGSAYSAY_SEAWALL_CAUSEWAY_SOUTH: ReadonlyArray<readonly [number, number]> = [
  [157.0, -7.2],
  [156.9, -9.2],
  [156.3, -16.8],
  [155.7, -24.4],
  [155.25, -29.8],
];

const AGDAO_SEAWALL_CAUSEWAY_NORTH: ReadonlyArray<readonly [number, number]> = [
  [152.1, -68.2],
  [151.9, -74.5],
  [151.6, -83.2],
  [151.8, -91.8],
  [150.8, -98.6],
];

function buildExplicitSeawallContour(
  id: string,
  spine: ReadonlyArray<readonly [number, number]>,
  stepUnits: number,
  seawardOffsetUnits: number,
  preferNormalSign: { x?: number; z?: number },
  widthUnits: number
): SurfRibbonContour {
  const pts = resamplePolyline2D(spine, stepUnits, false);
  const stations: SurfRibbonStation[] = [];
  let arc = 0;

  for (let i = 0; i < pts.length; i++) {
    const [px, pz] = pts[i];
    const [xPrev, zPrev] = pts[Math.max(0, i - 1)];
    const [xNext, zNext] = pts[Math.min(pts.length - 1, i + 1)];
    const tx = xNext - xPrev;
    const tz = zNext - zPrev;
    const tLen = Math.hypot(tx, tz) || 1;
    let nx = -tz / tLen;
    let nz = tx / tLen;
    if (
      (preferNormalSign.z !== undefined && nz * preferNormalSign.z < 0) ||
      (preferNormalSign.x !== undefined && nx * preferNormalSign.x < 0)
    ) {
      nx = -nx;
      nz = -nz;
    }

    const f = i / Math.max(1, pts.length - 1);
    const endRamp = Math.min(smoothstep(0, 0.05, f), smoothstep(0, 0.05, 1 - f));
    const effOff = seawardOffsetUnits * (0.5 + 0.5 * endRamp);
    const sx = px + nx * effOff;
    const sz = pz + nz * effOff;

    if (i > 0) {
      const prev = stations[stations.length - 1];
      arc += Math.hypot(sx - prev.x, sz - prev.z);
    }

    stations.push({
      x: sx,
      z: sz,
      nx,
      nz,
      arcUnits: arc,
      widthUnits,
      taper: 1.0,
    });
  }

  smoothStationNormals(stations, false);
  finalizeOpenContourTapers(stations);
  return { id, kind: 'coastal-seawall', closed: false, stations };
}

/**
 * Pure, deterministic extractor of all sandy beach & Coastal Road seawall surf contours
 * across Samal Island, Talikud Island, Malipano & Ligid Islets, Davao City Coastal Road,
 * Lanang/Waterfront Insular, Punta Dumalag, and Hijo/Banana Beach.
 */
export function extractCoastalSurfContours(): SurfRibbonContour[] {
  const contours: SurfRibbonContour[] = [];

  // =========================================================================
  // 1. SAMAL & TALIKUD ARCHIPELAGO SANDY CORAL BEACHES (Closed Island Rings)
  // =========================================================================
  for (const isl of SUPPLEMENT_DATA.islands) {
    const isMainOrTalikud = isl.id === 'samal' || isl.id === 'talikud';
    const stepUnits = isMainOrTalikud ? 3.2 : 2.2;
    const resampled = resamplePolyline2D(isl.pts, stepUnits, true);
    if (resampled.length < 6) continue;

    const stations: SurfRibbonStation[] = [];
    let arc = 0;
    for (let i = 0; i < resampled.length; i++) {
      const [rx, rz] = resampled[i];
      const proj = projectToShorelineWithSeawardNormal(rx, rz, -0.1);
      if (!proj || Math.abs(proj.signedAfter) > 2.2) continue;

      if (stations.length > 0) {
        const prev = stations[stations.length - 1];
        const segD = Math.hypot(proj.x - prev.x, proj.z - prev.z);
        if (segD < 0.35) continue;
        arc += segD;
      }

      const waveMod = 0.86 + 0.32 * fbm2D(proj.x * 0.035 + 2.3, proj.z * 0.035 - 4.1, 2);
      const baseWidth =
        isl.id === 'talikud'
          ? 3.35
          : isl.id === 'samal'
          ? 3.15
          : 2.35;

      stations.push({
        x: proj.x,
        z: proj.z,
        nx: proj.nx,
        nz: proj.nz,
        arcUnits: arc,
        widthUnits: baseWidth * waveMod,
        taper: 1.0,
      });
    }

    if (stations.length >= 6) {
      smoothStationNormals(stations, true);
      contours.push({
        id: `island-surf-${isl.id}`,
        kind: 'sandy-beach',
        closed: true,
        stations,
      });
    }
  }

  // =========================================================================
  // 2. EXPLICIT DAVAO CITY COASTAL ROAD ROCK-RIPRAP SEAWALL SEGMENTS
  //    (Times Beach – Ecoland Esplanade + Magsaysay Cove & Agdao Causeways)
  // =========================================================================
  contours.push(
    buildExplicitSeawallContour(
      'seawall-times-beach-esplanade',
      TIMES_BEACH_SEAWALL_SPINE,
      2.2,
      1.82,
      { z: 1 },
      2.55
    ),
    buildExplicitSeawallContour(
      'seawall-magsaysay-cove-causeway',
      MAGSAYSAY_SEAWALL_CAUSEWAY_SOUTH,
      1.6,
      1.58,
      { x: 1 },
      2.35
    ),
    buildExplicitSeawallContour(
      'seawall-agdao-causeway',
      AGDAO_SEAWALL_CAUSEWAY_NORTH,
      1.8,
      1.58,
      { x: 1 },
      2.35
    )
  );

  // =========================================================================
  // 3. DAVAO–PANABO–TAGUM–HIJO MAINLAND COAST (SANDY BEACHES & SEAWALL RUNS)
  // =========================================================================
  const rawMainland: Array<[number, number]> = [
    ...NORTH_TAGUM_HYDRO.northCoastPts,
    ...HYDRO_AND_AIRPORT_DATA.mainlandCoast.slice(4),
  ];
  const resampledMain = resamplePolyline2D(rawMainland, 3.4, false);

  let runIdx = 0;
  let activeKind: SurfZoneKind | null = null;
  let activeStations: SurfRibbonStation[] = [];
  let activeArc = 0;

  const flushMainlandRun = () => {
    if (activeKind && activeStations.length >= 4 && activeArc >= 6.5) {
      smoothStationNormals(activeStations, false);
      finalizeOpenContourTapers(activeStations);
      contours.push({
        id: `mainland-${activeKind}-${runIdx++}`,
        kind: activeKind,
        closed: false,
        stations: activeStations,
      });
    }
    activeKind = null;
    activeStations = [];
    activeArc = 0;
  };

  for (let i = 0; i < resampledMain.length; i++) {
    const [rx, rz] = resampledMain[i];
    // Skip the Times Beach – Ecoland Esplanade span & Magsaysay/Sta. Ana Causeway span
    // where our dedicated rock-riprap seawall contours sit right at the exact engineered riprap toe!
    const inTimesEsplanadeOverride = rx >= -359.0 && rx <= -97.5 && rz >= 304.0 && rz <= 376.0;
    const inMagsaysayCausewayOverride = rx >= 146.0 && rx <= 165.0 && rz >= -100.0 && rz <= -6.0;
    if (
      inTimesEsplanadeOverride ||
      inMagsaysayCausewayOverride ||
      isExcludedPortQuayOrEstuary(rx, rz, false)
    ) {
      flushMainlandRun();
      continue;
    }

    const kind: SurfZoneKind = isMainlandCoastalSeawallZone(rx, rz)
      ? 'coastal-seawall'
      : 'sandy-beach';
    const proj = projectToShorelineWithSeawardNormal(
      rx,
      rz,
      kind === 'coastal-seawall' ? -0.14 : -0.1
    );
    if (
      !proj ||
      Math.abs(proj.signedAfter) > 2.4 ||
      isExcludedPortQuayOrEstuary(proj.x, proj.z, false)
    ) {
      flushMainlandRun();
      continue;
    }

    if (activeKind !== null && activeKind !== kind) {
      // Share boundary point smoothly across beach <-> seawall transition
      flushMainlandRun();
    }

    if (activeStations.length > 0) {
      const prev = activeStations[activeStations.length - 1];
      const stepDist = Math.hypot(proj.x - prev.x, proj.z - prev.z);
      if (stepDist > 12.0) {
        flushMainlandRun();
      } else if (stepDist < 0.35) {
        continue;
      } else {
        activeArc += stepDist;
      }
    }

    activeKind = kind;
    const widthMod = 0.88 + 0.28 * fbm2D(proj.x * 0.03 - 1.7, proj.z * 0.03 + 3.1, 2);
    const baseW = kind === 'coastal-seawall' ? 2.45 : 2.95;
    activeStations.push({
      x: proj.x,
      z: proj.z,
      nx: proj.nx,
      nz: proj.nz,
      arcUnits: activeArc,
      widthUnits: baseW * widthMod,
      taper: 1.0,
    });
  }
  flushMainlandRun();

  return contours;
}

/**
 * Builds a single merged indexed BufferGeometry across all sandy beach & seawall surf contours.
 * Every quad is explicitly oriented so its geometric cross-product normal points strictly +Y upward!
 */
export function buildCoastalSurfGeometry(
  contours: ReadonlyArray<SurfRibbonContour> = extractCoastalSurfContours()
): THREE.BufferGeometry {
  const CROSS_STOPS = [0.0, 0.16, 0.42, 0.72, 1.0];
  const COLS = CROSS_STOPS.length;

  const pos: number[] = [];
  const norm: number[] = [];
  const surfParams: number[] = []; // [arcUnits, vAcross01, surfKind01, taper01]
  const indices: number[] = [];

  const pushUpwardTri = (i0: number, i1: number, i2: number) => {
    const ax = pos[i0 * 3];
    const az = pos[i0 * 3 + 2];
    const ux = pos[i1 * 3] - ax;
    const uz = pos[i1 * 3 + 2] - az;
    const vx = pos[i2 * 3] - ax;
    const vz = pos[i2 * 3 + 2] - az;
    // In Three.js right-handed coords, (u x v).y = uz * vx - ux * vz
    if (uz * vx - ux * vz >= 0) {
      indices.push(i0, i1, i2);
    } else {
      indices.push(i0, i2, i1);
    }
  };

  const pushUpwardQuad = (a: number, b: number, c: number, d: number) => {
    pushUpwardTri(a, b, c);
    pushUpwardTri(a, c, d);
  };

  for (const contour of contours) {
    const stations = contour.stations;
    if (stations.length < 2) continue;

    const kindVal = contour.kind === 'coastal-seawall' ? 1.0 : 0.0;
    const baseVert = pos.length / 3;
    const ringCount = contour.closed ? stations.length + 1 : stations.length;

    let closedLoopArc = stations[stations.length - 1].arcUnits;
    if (contour.closed) {
      const first = stations[0];
      const last = stations[stations.length - 1];
      closedLoopArc += Math.hypot(first.x - last.x, first.z - last.z);
    }

    for (let r = 0; r < ringCount; r++) {
      const st = stations[r % stations.length];
      const arcVal = contour.closed && r === stations.length ? closedLoopArc : st.arcUnits;

      for (let c = 0; c < COLS; c++) {
        const vAcross = CROSS_STOPS[c];
        const distSeaward = vAcross * st.widthUnits;
        const vx = st.x + st.nx * distSeaward;
        const vz = st.z + st.nz * distSeaward;
        // Seawall splash crest sits slightly elevated (y = 0.038) at the rock toe, sloping cleanly to y = 0.023 offshore
        const vy =
          contour.kind === 'coastal-seawall'
            ? 0.038 - vAcross * 0.015
            : 0.031 - vAcross * 0.009;

        pos.push(vx, vy, vz);
        norm.push(0, 1, 0);
        surfParams.push(arcVal, vAcross, kindVal, st.taper);
      }
    }

    for (let r = 0; r < ringCount - 1; r++) {
      const row0 = baseVert + r * COLS;
      const row1 = baseVert + (r + 1) * COLS;
      for (let c = 0; c < COLS - 1; c++) {
        pushUpwardQuad(row0 + c, row0 + c + 1, row1 + c + 1, row1 + c);
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
  geo.setAttribute('aSurfParams', new THREE.Float32BufferAttribute(surfParams, 4));
  geo.setIndex(indices);
  geo.computeBoundingSphere();
  return geo;
}

const SURF_VERTEX_SHADER = /* glsl */ `
  attribute vec4 aSurfParams;
  varying vec4 vSurfParams;
  varying vec3 vWorldPos;

  void main() {
    vSurfParams = aSurfParams;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const SURF_FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  uniform vec3 uSunColor;
  uniform vec3 uSkyHorizon;
  uniform vec3 uFogColor;
  uniform float uFogDensity;
  uniform float uNightStrength;

  varying vec4 vSurfParams;
  varying vec3 vWorldPos;

  float sHash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
  }

  float sNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(sHash(i), sHash(i + vec2(1.0, 0.0)), u.x),
      mix(sHash(i + vec2(0.0, 1.0)), sHash(i + vec2(1.0, 1.0)), u.x),
      u.y
    );
  }

  float foamCells(vec2 p) {
    float n1 = sNoise(p);
    float n2 = sNoise(p * 2.15 + vec2(4.7, -3.2));
    float web = 1.0 - abs(n1 * 2.0 - 1.0);
    return clamp(web * 0.62 + n2 * 0.48, 0.0, 1.0);
  }

  void main() {
    float uAlong = vSurfParams.x;
    float vAcross = clamp(vSurfParams.y, 0.0, 1.0);
    float isSeawall = vSurfParams.z;
    float endTaper = clamp(vSurfParams.w, 0.0, 1.0);

    float dist = length(cameraPosition - vWorldPos);
    float pixelWorld = max(fwidth(vWorldPos.x) + fwidth(vWorldPos.z), dist * 0.0018);
    float microFade = 1.0 - smoothstep(1.0, 6.5, pixelWorld);
    float distFade = 1.0 - smoothstep(1150.0, 2900.0, dist);
    if (endTaper * distFade <= 0.004) discard;

    // Longshore organic phase undulation & wave-set pockets so surf crests scallop naturally along bays & riprap
    float bayWarp =
      (sNoise(vec2(uAlong * 0.06, uTime * 0.07)) - 0.5) * 2.8 +
      (sNoise(vec2(uAlong * 0.22 + 7.1, -uTime * 0.12)) - 0.5) * 1.75 +
      (sNoise(vec2(uAlong * 0.58 - 3.4, uTime * 0.19)) - 0.5) * 0.85;
    float setEnvelope = smoothstep(
      0.18,
      0.82,
      sNoise(vec2(uAlong * 0.14 + uTime * 0.11, uTime * 0.16)) * 0.62 +
        sNoise(vec2(uAlong * 0.44 - 5.2, -uTime * 0.22)) * 0.38
    );

    float cellLace = mix(
      0.72,
      foamCells(vec2(uAlong * 0.95, vAcross * 8.2 + uTime * 0.62)),
      microFade
    );
    float fineBubbles = mix(
      0.66,
      sNoise(vec2(uAlong * 2.5 - uTime * 0.38, vAcross * 16.0 + uTime * 1.25)),
      microFade
    );

    // =======================================================================
    // A. SANDY BEACH SURF: Rhythmic shoreward-breaking rollers + scalloped swash
    // =======================================================================
    // Increasing (vAcross * K + uTime * omega) propagates wave crests from vAcross=1 -> vAcross=0 (shoreward!)
    float pBeach1 = vAcross * 13.0 + uTime * 2.35 + bayWarp;
    float pBeach2 = vAcross * 21.5 + uTime * 3.25 - bayWarp * 0.78 + 1.9;
    // Steep asymmetric breaking bore front + lacy trailing foam tail
    float waveB1 = sin(pBeach1 + 0.45 * sin(pBeach1));
    float waveB2 = sin(pBeach2 + 0.36 * sin(pBeach2));
    float roller1 = smoothstep(0.28, 0.94, waveB1) * (0.45 + 0.55 * setEnvelope);
    float roller2 = smoothstep(0.48, 0.96, waveB2) * (0.35 + 0.65 * (1.0 - setEnvelope * 0.4)) * (0.45 + 0.55 * microFade);

    // Scalloped swash run-up cusps washing onto the wet sand (vAcross ~ 0.02..0.28)
    float cuspScallop = sin(uAlong * 0.48 + bayWarp * 0.55);
    float swashRunup = 0.04 + 0.075 * (0.5 + 0.5 * sin(uTime * 2.35 + bayWarp + cuspScallop * 0.95));
    float beachSwashLip =
      smoothstep(0.0, swashRunup * 0.5, vAcross) *
      (1.0 - smoothstep(swashRunup, swashRunup + 0.19, vAcross));

    float beachOuterEnv =
      smoothstep(0.005, 0.045, vAcross) *
      (1.0 - smoothstep(0.56, 1.0, vAcross));

    float beachAlpha =
      beachOuterEnv * (roller1 * 0.84 + roller2 * 0.44) * (0.46 + 0.64 * cellLace) +
      beachSwashLip * (0.58 + 0.42 * fineBubbles);

    // =======================================================================
    // B. COASTAL ROAD SEAWALL SURF: Energetic riprap wave-impact surge & boil
    // =======================================================================
    float pWallIn = vAcross * 10.6 + uTime * 2.85 + bayWarp * 0.92;
    float incomingWallCrest =
      smoothstep(0.24, 0.93, sin(pWallIn + 0.46 * sin(pWallIn))) * (0.42 + 0.58 * setEnvelope);
    // Reflected clapotic backwash wave rebounding seaward from the rock revetment
    float pWallRefl = vAcross * 11.8 - uTime * 2.45 + bayWarp * 0.65;
    float reflectedChop =
      smoothstep(0.38, 0.94, sin(pWallRefl)) *
      (1.0 - smoothstep(0.14, 0.68, vAcross)) *
      (0.38 + 0.62 * cellLace);

    // Rhythmic whitewater splash boil pockets right when each incoming crest slams vAcross -> 0 at the seawall toe!
    float impactTiming = 0.5 + 0.5 * sin(uTime * 2.85 + bayWarp * 0.92);
    float impactPulse = pow(impactTiming, 2.1) * (0.45 + 0.55 * setEnvelope);
    float wallBoilZone =
      smoothstep(0.0, 0.032, vAcross) *
      (1.0 - smoothstep(0.05, 0.28 + 0.22 * impactPulse, vAcross));
    float wallBoilFoam = wallBoilZone * (0.42 + 0.74 * impactPulse) * (0.52 + 0.58 * fineBubbles);

    float wallOuterEnv =
      smoothstep(0.0, 0.028, vAcross) *
      (1.0 - smoothstep(0.52, 1.0, vAcross));
    float wallAlpha =
      wallBoilFoam +
      wallOuterEnv * (incomingWallCrest * 0.82 + reflectedChop * 0.42) * (0.48 + 0.62 * cellLace);

    float rawAlpha = mix(beachAlpha, wallAlpha * 1.15, isSeawall);
    float finalAlpha = clamp(rawAlpha * endTaper * distFade, 0.0, 0.92);
    finalAlpha *= (1.0 - uNightStrength * 0.58);
    if (finalAlpha <= 0.008) discard;

    // Crisp sunlit seafoam white with subtle turquoise aeration undertone in thinner lacy foam
    vec3 aeratedSubTint = mix(vec3(0.68, 0.94, 0.95), vec3(0.98, 0.995, 1.0), clamp(rawAlpha * 1.15, 0.0, 1.0));
    vec3 litFoam = mix(aeratedSubTint, uSunColor * 0.98 + vec3(0.16), 0.22 * (1.0 - uNightStrength));
    litFoam = mix(litFoam, mix(vec3(0.82, 0.90, 0.98), uSkyHorizon, 0.38), 0.24);
    if (uNightStrength > 0.05) {
      vec3 nightMoonFoam = mix(vec3(0.32, 0.46, 0.66), vec3(0.72, 0.68, 0.58), isSeawall * 0.45);
      litFoam = mix(litFoam, nightMoonFoam, uNightStrength * 0.76);
    }

    float fogFactor = 1.0 - exp(-pow(dist * uFogDensity, 2.0));
    vec3 outCol = mix(litFoam, uFogColor, clamp(fogFactor, 0.0, 1.0));

    gl_FragColor = vec4(outCol, finalAlpha);
  }
`;

export function createCoastalSurfSystem(
  initialLighting: CelestialLightingConfig
): CoastalSurfSystem {
  const contours = extractCoastalSurfContours();
  const geometry = buildCoastalSurfGeometry(contours);

  const material = new THREE.ShaderMaterial({
    vertexShader: SURF_VERTEX_SHADER,
    fragmentShader: SURF_FRAGMENT_SHADER,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
    uniforms: {
      uTime: { value: 0 },
      uSunColor: { value: new THREE.Color(initialLighting.sunColor) },
      uSkyHorizon: { value: new THREE.Color(initialLighting.skyHorizon) },
      uFogColor: { value: new THREE.Color(initialLighting.fogColor) },
      uFogDensity: { value: initialLighting.fogDensity },
      uNightStrength: { value: initialLighting.nightLightStrength },
    },
  });

  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'davao-coastal-surf-ribbons';
  mesh.renderOrder = 1;
  mesh.frustumCulled = false;

  const setVisible = (visible: boolean) => {
    mesh.visible = visible;
  };

  const updateLighting = (cfg: CelestialLightingConfig) => {
    material.uniforms.uSunColor.value.set(cfg.sunColor);
    material.uniforms.uSkyHorizon.value.set(cfg.skyHorizon);
    material.uniforms.uFogColor.value.set(cfg.fogColor);
    material.uniforms.uFogDensity.value = cfg.fogDensity;
    material.uniforms.uNightStrength.value = cfg.nightLightStrength;
  };

  const updateFrame = (elapsedSeconds: number) => {
    if (!mesh.visible) return;
    material.uniforms.uTime.value = elapsedSeconds;
  };

  const dispose = () => {
    geometry.dispose();
    material.dispose();
  };

  return {
    mesh,
    contours,
    setVisible,
    updateLighting,
    updateFrame,
    dispose,
  };
}
