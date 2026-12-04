import { samalIslandMask } from './davaoGeo';
import type { RealBuildingFootprint, RealBuildingStyle } from './realGeometry';

export type BuildingWallClass =
  | 'glass'
  | 'condo'
  | 'campus'
  | 'commercial'
  | 'solid'
  | 'residential';

export type BuildingRoofArchetype =
  | 'hipped'
  | 'gable'
  | 'barrel-open'
  | 'canopy-open'
  | 'inc-chapel'
  | 'church-belfry'
  | 'mosque-dome'
  | 'parapet-flat';

export interface OrientedFootprintBox {
  cx: number;
  cz: number;
  /** Unit vector along principal (longest) building axis */
  ux: number;
  uz: number;
  /** Unit vector perpendicular to principal axis (-uz, ux) */
  vx: number;
  vz: number;
  /** Half-extents along u (major) and v (minor) axes in world units (1u = 10m) */
  halfU: number;
  halfV: number;
  /** Signed offset of OBB center from centroid along u and v */
  midU: number;
  midV: number;
  length: number;
  width: number;
  areaWorldSq: number;
  areaSqMeters: number;
  perimeter: number;
}

export interface SanitizedRingResult {
  /** Polygon vertices wound with signedPolygonArea < 0 so (-dz, dx) points strictly OUTWARD */
  ring: Array<[number, number]>;
  obb: OrientedFootprintBox;
}

export type BuildingRoofMaterial = 'gi-metal' | 'clay-tile' | 'flat-deck';

export type HouseArchitecturalDetail =
  | 'none'
  | 'porch'
  | 'carport'
  | 'walled-compound';

export interface ClassifiedBuildingSpec {
  wallClass: BuildingWallClass;
  roofArchetype: BuildingRoofArchetype;
  /** Calibrated eave / parapet wall height in world units (1 unit = 10m) */
  wallHeight: number;
  /** Pitched / vaulted roof rise above eave in world units (1 unit = 10m) */
  roofRise: number;
  /** Overhanging eave projection in world units (1 unit = 10m) */
  eaveOverhang: number;
  /** Albedo tint multiplied against neutral high-value wall texture */
  wallTint: number;
  /** Roof / canopy tint */
  roofTint: number;
  /** Optional accent trim / spire / fascia color */
  accentTint: number;
  /** Whether roof uses corrugated metal/tile map vs flat concrete deck map */
  usePitchedRoofMaterial: boolean;
  /** Specific roof material channel for street-level architectural realism */
  roofMaterial: BuildingRoofMaterial;
  /** Philippine residential architectural detail (porch, carport, or bakod walled compound) */
  houseDetail: HouseArchitecturalDetail;
  /** Whether streetfront commercial facade projects a 1st-floor storefront awning */
  hasStorefrontAwning: boolean;
  /** Storefront canopy / awning color */
  awningTint: number;
  /** Whether shopping mall / retail center features multi-story glazed atrium & concourse portals */
  hasMallAtriumGlazing: boolean;
  /** Whether tall enough for aviation obstruction beacon */
  hasBeacon: boolean;
}

export function computeSignedAreaXZ(ring: ReadonlyArray<[number, number]>): number {
  let area = 0;
  const n = ring.length;
  for (let i = 0; i < n; i++) {
    const [x1, z1] = ring[i];
    const [x2, z2] = ring[(i + 1) % n];
    area += x1 * z2 - x2 * z1;
  }
  return area * 0.5;
}

/**
 * Cleans an OSM building footprint polygon:
 * 1. Strips duplicate closing vertex and consecutive micro-edges (< 0.3m)
 * 2. Strips 180-degree collinear spikes / zero-area ears
 * 3. Rejects degenerate polygons (< 3 unique vertices, < 8 m² area, or < 1.5m wall/fence slivers)
 * 4. Normalizes winding to signedArea < 0 so wall normals (-dz, 0, dx) point strictly OUTWARD
 * 5. Computes the principal-edge Oriented Bounding Box (OBB) for aligned 3D roofs, gables & vaults
 */
export function sanitizeBuildingRing(
  rawRing: ReadonlyArray<[number, number]>
): SanitizedRingResult | null {
  if (!rawRing || rawRing.length < 3) return null;

  // Step 1: Deduplicate consecutive vertices and closing duplicate
  const dedup: Array<[number, number]> = [];
  for (let i = 0; i < rawRing.length; i++) {
    const pt = rawRing[i];
    if (!Number.isFinite(pt[0]) || !Number.isFinite(pt[1])) continue;
    if (dedup.length === 0) {
      dedup.push([pt[0], pt[1]]);
    } else {
      const prev = dedup[dedup.length - 1];
      if (Math.hypot(pt[0] - prev[0], pt[1] - prev[1]) >= 0.03) {
        dedup.push([pt[0], pt[1]]);
      }
    }
  }
  while (
    dedup.length >= 2 &&
    Math.hypot(
      dedup[0][0] - dedup[dedup.length - 1][0],
      dedup[0][1] - dedup[dedup.length - 1][1]
    ) < 0.03
  ) {
    dedup.pop();
  }
  if (dedup.length < 3) return null;

  // Step 2: Strip near-collinear / backtracking spike vertices
  const cleaned: Array<[number, number]> = [];
  const m = dedup.length;
  for (let i = 0; i < m; i++) {
    const prev = dedup[(i - 1 + m) % m];
    const curr = dedup[i];
    const next = dedup[(i + 1) % m];
    const ux = curr[0] - prev[0];
    const uz = curr[1] - prev[1];
    const vx = next[0] - curr[0];
    const vz = next[1] - curr[1];
    const lu = Math.hypot(ux, uz);
    const lv = Math.hypot(vx, vz);
    if (lu < 0.03 || lv < 0.03) continue;
    const cross = (ux * vz - uz * vx) / (lu * lv);
    const dot = (ux * vx + uz * vz) / (lu * lv);
    // Drop redundant collinear midpoints and sharp 180-degree spike foldbacks
    if (Math.abs(cross) < 0.012 && (dot > 0.98 || dot < -0.98)) {
      continue;
    }
    cleaned.push(curr);
  }
  if (cleaned.length < 3) return null;

  const rawArea = computeSignedAreaXZ(cleaned);
  const absArea = Math.abs(rawArea);
  if (absArea < 0.08) return null; // < 8 m²

  const ring = rawArea > 0 ? [...cleaned].reverse() : cleaned;

  // Compute centroid, perimeter, and dominant edge orientation (weighted by edge length)
  let cx = 0;
  let cz = 0;
  let perimeter = 0;
  let longestLen = -1;
  let ux = 1;
  let uz = 0;
  // Double-angle orientation accumulator handles rectangles & multi-segment walls smoothly
  let sumCos2 = 0;
  let sumSin2 = 0;

  for (let i = 0; i < ring.length; i++) {
    const [x1, z1] = ring[i];
    const [x2, z2] = ring[(i + 1) % ring.length];
    cx += x1;
    cz += z1;
    const dx = x2 - x1;
    const dz = z2 - z1;
    const len = Math.hypot(dx, dz);
    perimeter += len;
    if (len > longestLen) {
      longestLen = len;
      ux = dx / (len || 1);
      uz = dz / (len || 1);
    }
    if (len > 0.05) {
      // Fold 90-degree orthogonal walls into a single dominant cardinal block angle (4*theta)
      const ang = Math.atan2(dz, dx);
      sumCos2 += Math.cos(ang * 4) * len;
      sumSin2 += Math.sin(ang * 4) * len;
    }
  }
  cx /= ring.length;
  cz /= ring.length;

  if (perimeter < 0.45 || absArea / perimeter < 0.052) {
    // Reject ultra-thin freestanding fence/wall slivers that OSM tagged as building=yes
    return null;
  }

  if (Math.hypot(sumCos2, sumSin2) > 0.1) {
    const baseAng = Math.atan2(sumSin2, sumCos2) * 0.25;
    ux = Math.cos(baseAng);
    uz = Math.sin(baseAng);
  }
  let vx = -uz;
  let vz = ux;

  let minU = Infinity;
  let maxU = -Infinity;
  let minV = Infinity;
  let maxV = -Infinity;
  for (let i = 0; i < ring.length; i++) {
    const rx = ring[i][0] - cx;
    const rz = ring[i][1] - cz;
    const pu = rx * ux + rz * uz;
    const pv = rx * vx + rz * vz;
    if (pu < minU) minU = pu;
    if (pu > maxU) maxU = pu;
    if (pv < minV) minV = pv;
    if (pv > maxV) maxV = pv;
  }

  let spanU = maxU - minU;
  let spanV = maxV - minV;
  let midU = (minU + maxU) * 0.5;
  let midV = (minV + maxV) * 0.5;

  // Ensure u is always the MAJOR (longer) axis and v is the MINOR (width) axis
  if (spanV > spanU) {
    const tmpX = ux;
    const tmpZ = uz;
    ux = vx;
    uz = vz;
    vx = -uz;
    vz = ux;
    void tmpX;
    void tmpZ;
    // Re-project cleanly so signs match new (u, v)
    minU = Infinity;
    maxU = -Infinity;
    minV = Infinity;
    maxV = -Infinity;
    for (let i = 0; i < ring.length; i++) {
      const rx = ring[i][0] - cx;
      const rz = ring[i][1] - cz;
      const pu = rx * ux + rz * uz;
      const pv = rx * vx + rz * vz;
      if (pu < minU) minU = pu;
      if (pu > maxU) maxU = pu;
      if (pv < minV) minV = pv;
      if (pv > maxV) maxV = pv;
    }
    spanU = maxU - minU;
    spanV = maxV - minV;
    midU = (minU + maxU) * 0.5;
    midV = (minV + maxV) * 0.5;
  }

  if (spanV < 0.15) return null; // < 1.5m wide sliver

  // Recenter (cx, cz) to OBB center so symmetrical gable/hip/vault roofs sit dead-center
  const obbCx = cx + ux * midU + vx * midV;
  const obbCz = cz + uz * midU + vz * midV;

  return {
    ring,
    obb: {
      cx: obbCx,
      cz: obbCz,
      ux,
      uz,
      vx,
      vz,
      halfU: spanU * 0.5,
      halfV: spanV * 0.5,
      midU: 0,
      midV: 0,
      length: spanU,
      width: spanV,
      areaWorldSq: absArea,
      areaSqMeters: absArea * 100,
      perimeter,
    },
  };
}

function triangleUpwardCrossY(
  p0: [number, number],
  p1: [number, number],
  p2: [number, number]
): number {
  // In Three.js right-handed (X, Y=0, Z):
  // e1 = (x1 - x0, 0, z1 - z0), e2 = (x2 - x0, 0, z2 - z0)
  // (e1 x e2).y = z1_rel * x2_rel - x1_rel * z2_rel
  const dx1 = p1[0] - p0[0];
  const dz1 = p1[1] - p0[1];
  const dx2 = p2[0] - p0[0];
  const dz2 = p2[1] - p0[1];
  return dz1 * dx2 - dx1 * dz2;
}

function pointInTri2D(
  px: number,
  pz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number,
  cx: number,
  cz: number
): boolean {
  const c1 = (bx - ax) * (pz - az) - (bz - az) * (px - ax);
  const c2 = (cx - bx) * (pz - bz) - (cz - bz) * (px - bx);
  const c3 = (ax - cx) * (pz - cz) - (az - cz) * (px - cx);
  const hasNeg = c1 < -1e-7 || c2 < -1e-7 || c3 < -1e-7;
  const hasPos = c1 > 1e-7 || c2 > 1e-7 || c3 > 1e-7;
  return !(hasNeg && hasPos);
}

/**
 * Pure, dependency-free ear-clipping triangulator for sanitized building rings (`signedArea < 0`)
 * that MATHEMATICALLY GUARANTEES every emitted triangle [i0, i1, i2] has upward normal +Y (`crossY > 0`).
 * Never drops triangles on 4-vertex quads, L-shapes, U-shapes, or multi-wing campuses.
 */
export function triangulatePolygonUpward(
  ring: ReadonlyArray<[number, number]>
): Array<[number, number, number]> {
  const n = ring.length;
  const out: Array<[number, number, number]> = [];
  if (n < 3) return out;

  const pushUpward = (i0: number, i1: number, i2: number) => {
    if (i0 === i1 || i1 === i2 || i2 === i0) return;
    const cy = triangleUpwardCrossY(ring[i0], ring[i1], ring[i2]);
    if (Math.abs(cy) <= 1e-8) return;
    if (cy > 0) {
      out.push([i0, i1, i2]);
    } else {
      out.push([i0, i2, i1]);
    }
  };

  if (n === 3) {
    pushUpward(0, 1, 2);
    return out;
  }

  if (n === 4) {
    // Check convexity and pick the better diagonal so concave arrowheads never invert!
    const c0 = triangleUpwardCrossY(ring[0], ring[1], ring[2]);
    const c1 = triangleUpwardCrossY(ring[1], ring[2], ring[3]);
    const c2 = triangleUpwardCrossY(ring[2], ring[3], ring[0]);
    const c3 = triangleUpwardCrossY(ring[3], ring[0], ring[1]);
    // For signedArea < 0, convex vertices have triangleUpwardCrossY(prev, curr, next) > 0
    if ((c0 > 0 && c2 > 0) || !(c1 > 0 && c3 > 0)) {
      // Split along diagonal 0-2 if 1 and 3 are convex, else split along 1-3
      if (c1 >= c0 && c3 >= c2) {
        pushUpward(0, 1, 2);
        pushUpward(0, 2, 3);
      } else {
        pushUpward(1, 2, 3);
        pushUpward(1, 3, 0);
      }
    } else {
      pushUpward(1, 2, 3);
      pushUpward(1, 3, 0);
    }
    return out;
  }

  // General N-vertex ear clipping (ring has signedArea < 0 => interior ear has crossY(prev, curr, next) > 0)
  const avail = Array.from({ length: n }, (_, i) => i);
  let guard = n * n * 2 + 16;

  while (avail.length > 3 && guard-- > 0) {
    let earFound = false;
    const m = avail.length;

    for (let k = 0; k < m; k++) {
      const iPrev = avail[(k - 1 + m) % m];
      const iCurr = avail[k];
      const iNext = avail[(k + 1) % m];
      const a = ring[iPrev];
      const b = ring[iCurr];
      const c = ring[iNext];

      const cy = triangleUpwardCrossY(a, b, c);
      if (cy <= 1e-7) continue; // Reflex or collinear corner

      let containsOther = false;
      for (let j = 0; j < m; j++) {
        const idx = avail[j];
        if (idx === iPrev || idx === iCurr || idx === iNext) continue;
        const p = ring[idx];
        if (
          Math.hypot(p[0] - a[0], p[1] - a[1]) < 1e-4 ||
          Math.hypot(p[0] - b[0], p[1] - b[1]) < 1e-4 ||
          Math.hypot(p[0] - c[0], p[1] - c[1]) < 1e-4
        ) {
          continue;
        }
        if (pointInTri2D(p[0], p[1], a[0], a[1], b[0], b[1], c[0], c[1])) {
          containsOther = true;
          break;
        }
      }
      if (!containsOther) {
        pushUpward(iPrev, iCurr, iNext);
        avail.splice(k, 1);
        earFound = true;
        break;
      }
    }

    if (!earFound) {
      // Relaxed fallback for self-touching OSM polygons: clip largest positive-area ear
      let bestK = 0;
      let bestCy = -Infinity;
      for (let k = 0; k < m; k++) {
        const iPrev = avail[(k - 1 + m) % m];
        const iCurr = avail[k];
        const iNext = avail[(k + 1) % m];
        const cy = triangleUpwardCrossY(ring[iPrev], ring[iCurr], ring[iNext]);
        if (cy > bestCy) {
          bestCy = cy;
          bestK = k;
        }
      }
      const iPrev = avail[(bestK - 1 + m) % m];
      const iCurr = avail[bestK];
      const iNext = avail[(bestK + 1) % m];
      pushUpward(iPrev, iCurr, iNext);
      avail.splice(bestK, 1);
    }
  }

  if (avail.length === 3) {
    pushUpward(avail[0], avail[1], avail[2]);
  }

  return out;
}

function hashInt(n: number): number {
  let x = (n ^ 0x9e3779b9) >>> 0;
  x = Math.imul(x ^ (x >>> 16), 0x85ebca6b) >>> 0;
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35) >>> 0;
  return ((x ^ (x >>> 16)) >>> 0) / 0xffffffff;
}

// Philippine warm painted stucco / concrete wall palettes (high value so textures stay crisp & clean)
const FILIPINO_HOUSE_WALL_PALETTE = [
  0xf6efe2, // warm ivory cream
  0xf2e6d0, // sunlit sand stucco
  0xf7f4ee, // crisp off-white
  0xede3d2, // limestone beige
  0xf4e2cf, // soft tropical peach-cream
  0xe4ece2, // pale sage plaster
  0xf3ebd4, // light butter ochre
  0xe7ecf2, // cool coastal white-blue
];

const FILIPINO_GI_ROOF_PALETTE = [
  0xa84634, // classic Philippine red-oxide corrugated GI
  0x8f392a, // deep terracotta clay-red GI
  0xb4523d, // sunlit rust-terracotta GI
  0xc3c9cf, // bright galvanized zinc-silver GI (very common across Kabacan & Ecoland!)
  0xd5dbe0, // sun-bleached off-white / cool silver GI
  0xa5adb5, // weathered galvanized steel GI
  0x326b47, // Mindanao forest-green colorbond GI
  0x48835e, // tropical jade-mint green GI
  0x2c608c, // royal-blue colorbond GI
  0x3b76a6, // coastal sky-blue colorbond GI
  0x744f3b, // Spanish brown rib-type roof
  0xba935a, // warm ochre / sand-tan colorbond roof
  0x505861, // charcoal slate rib roof
];

const SAMAL_RESORT_ROOF_PALETTE = [
  0x9b5a38, // native nipa/cogon warm thatch-terracotta
  0x2e6444, // tropical palm-green colorbond
  0xa24735, // island coral-terracotta
  0x84573a, // cedar/bamboo shingle brown
  0x2c5c7a, // coastal marine blue
  0xa9afb5, // coastal silver GI
];

const SHOPHOUSE_WALL_PALETTE = [
  0xf0e9dd,
  0xe8e2d6,
  0xf4efe6,
  0xe2e7ec,
  0xeee0cf,
  0xe4e8df,
];

const CLAY_TILE_ROOF_PALETTE = [
  0xb95338, // classic Spanish terracotta clay tile
  0x9f432c, // rich burnt sienna barrel tile
  0xc46444, // sunlit warm adobe clay tile
  0x7d4b37, // deep mission clay brown tile
  0x2e6647, // glazed emerald-jade resort/subdivision tile
  0x4b5764, // modern charcoal-slate ceramic tile
];

const STOREFRONT_AWNING_PALETTE = [
  0xb8372c, // classic Poblacion crimson-terracotta awning
  0x1f6b48, // tropical market emerald green awning
  0x23558c, // royal-blue hardware/pharmacy canopy
  0xd4881e, // warm marigold-amber bakery/eatery awning
  0x8c3b2b, // rust-sienna cafe canopy
  0x286478, // coastal teal storefront awning
  0xc92a2a, // Chinatown imperial vermilion-red shophouse awning
  0xc78916, // Chinatown golden-ochre merchant canopy
];

interface SpatialCampusZone {
  cx: number;
  cz: number;
  radius: number;
  kind:
    | 'uic'
    | 'davao-doctors'
    | 'ateneo'
    | 'um'
    | 'spmc'
    | 'city-hall'
    | 'marco-polo'
    | 'sm-lanang'
    | 'sm-ecoland'
    | 'abreeza-mall'
    | 'gmall'
    | 'victoria-plaza'
    | 'waterfront-insular'
    | 'dusit'
    | 'bankerohan-market'
    | 'babak-market'
    | 'villarica-school'
    | 'pearl-farm'
    | 'discovery-samal'
    | 'paradise-island';
}

const SPATIAL_ARCHITECTURAL_ZONES: ReadonlyArray<SpatialCampusZone> = [
  // Universities & Hospitals (match unnamed OSM campus wings!)
  { cx: -139.9, cz: 34.0, radius: 11.5, kind: 'uic' }, // UIC Father Selga Campus (right in image_f8b59882.png!)
  { cx: -48.5, cz: 72.5, radius: 8.5, kind: 'uic' }, // UIC Bonifacio Main
  { cx: -101.8, cz: 24.5, radius: 13.5, kind: 'davao-doctors' }, // Davao Doctors Hospital & College
  { cx: 5.2, cz: 12.2, radius: 10.5, kind: 'ateneo' }, // Ateneo de Davao Roxas/Jacinto
  { cx: -195.0, cz: 145.0, radius: 16.0, kind: 'ateneo' }, // Ateneo Matina
  { cx: -33.5, cz: 58.0, radius: 10.5, kind: 'um' }, // University of Mindanao Bolton
  { cx: -222.0, cz: 146.0, radius: 22.0, kind: 'um' }, // University of Mindanao Matina
  { cx: 72.8, cz: -292.0, radius: 20.0, kind: 'spmc' }, // Southern Philippines Medical Center
  // Civic & Historic Icons
  { cx: -30.5, cz: 99.8, radius: 6.5, kind: 'city-hall' }, // Historic Davao City Hall
  { cx: -13.8, cz: 12.3, radius: 5.2, kind: 'marco-polo' }, // Marco Polo Davao
  // Major Malls (match unnamed OSM main mall footprints!)
  { cx: 204.5, cz: -285.5, radius: 16.5, kind: 'sm-lanang' },
  { cx: -268.0, cz: 258.0, radius: 18.0, kind: 'sm-ecoland' },
  { cx: -14.2, cz: -198.9, radius: 12.5, kind: 'abreeza-mall' },
  { cx: 13.9, cz: -52.1, radius: 11.5, kind: 'gmall' },
  { cx: -9.7, cz: -145.3, radius: 11.5, kind: 'victoria-plaza' },
  // Major Beachfront Resort Complexes
  { cx: 416.5, cz: -365.8, radius: 16.0, kind: 'waterfront-insular' },
  { cx: 417.8, cz: -400.2, radius: 14.0, kind: 'dusit' },
  { cx: 1260.0, cz: 730.0, radius: 28.0, kind: 'pearl-farm' },
  { cx: 582.0, cz: -175.0, radius: 18.0, kind: 'discovery-samal' },
  { cx: 572.0, cz: -344.0, radius: 18.0, kind: 'paradise-island' },
  // Public Markets & Samal Town Landmarks
  { cx: -134.5, cz: 46.2, radius: 7.5, kind: 'bankerohan-market' },
  { cx: 805.0, cz: -718.0, radius: 7.5, kind: 'babak-market' },
  { cx: 856.5, cz: -723.5, radius: 8.5, kind: 'villarica-school' },
];

const FALSE_TALL_GOV_REGEX =
  /\b(department of education|deped|commission on higher education|ched|social security system|\bsss\b|population commis|department of science|dost|naval forces|eastern mindanao command|bureau of immigration|national bureau of investigation|\bnbi\b|bureau of corrections|philippine coconut authority|parish office|elderly association|multipurpose building|sanguniang|sangguniang|barangay hall|police station|fire station|post office|health center|public library|city library)\b/i;

/**
 * Classifies every real Davao & Samal building footprint into its true real-world
 * architectural typology, calibrated floor height, facade class, paint palette, and 3D roof form.
 */
export function classifyRealBuilding(
  b: RealBuildingFootprint,
  index: number,
  sanitized: SanitizedRingResult
): ClassifiedBuildingSpec {
  const { obb } = sanitized;
  const { cx, cz, areaSqMeters, width, length } = obb;
  const name = (b.n ?? '').trim();
  const h1 = hashInt(index * 7 + Math.round(cx * 13) + Math.round(cz * 29));
  const h2 = hashInt(index * 19 + 104729);
  const h3 = hashInt(index * 31 + Math.round(cx * 41) + Math.round(cz * 53) + 7919);
  const inChinatownCorridor = cx >= -2 && cx <= 152 && cz >= -54 && cz <= 4;
  const inDowntownPoblacionWaterfront = cx >= -118 && cx <= 156 && cz >= -68 && cz <= 128;
  const chinatownAwningPalette = [0xc92a2a, 0xc78916, 0xb8372c, 0x1f6b48, 0xd4881e];
  const awningTint =
    inChinatownCorridor && h2 < 0.72
      ? chinatownAwningPalette[Math.floor(h3 * chinatownAwningPalette.length)]
      : STOREFRONT_AWNING_PALETTE[Math.floor(h3 * STOREFRONT_AWNING_PALETTE.length)];
  const onSamal = cx > 530 || (cx > 525 && samalIslandMask(cx, cz) > -20);
  // Panabo City (x: 520..1080, z: -2950..-2380) and Tagum City (x: 1750..2520, z: -4550..-3820)
  // are major northern urban centers — preserve their real multi-story civic/commercial buildings!
  const inPanaboUrban = cx >= 520 && cx <= 1080 && cz >= -2950 && cz <= -2380;
  const inTagumUrban = cx >= 1750 && cx <= 2520 && cz >= -4550 && cz <= -3820;
  const inNorthernUrbanCenter = inPanaboUrban || inTagumUrban;
  const inRuralOrSuburbanOutskirts =
    onSamal || cx < -410 || (!inNorthernUrbanCenter && cz < -920) || cz > 360;

  const baseExtras = (
    usePitched: boolean,
    roofMat?: BuildingRoofMaterial,
    houseDetail: HouseArchitecturalDetail = 'none',
    hasAwning = false,
    hasMallAtriumGlazing = false
  ) => ({
    usePitchedRoofMaterial: usePitched,
    roofMaterial: roofMat ?? (usePitched ? 'gi-metal' : 'flat-deck'),
    houseDetail,
    hasStorefrontAwning: hasAwning,
    awningTint,
    hasMallAtriumGlazing,
  });

  // 0. Explicit satellite-verified compound building overrides (Waterfront Insular, Pearl Farm Marina, Dusit, Discovery Samal, etc.)
  if (b.ra || b.wc || b.rt !== undefined) {
    const arch: BuildingRoofArchetype = b.ra ?? 'hipped';
    const wClass: BuildingWallClass =
      b.wc ?? (b.s === 'g' ? 'glass' : b.s === 'h' ? 'condo' : b.s === 'c' ? 'commercial' : 'residential');
    const usePitched = arch !== 'parapet-flat' && arch !== 'canopy-open' && arch !== 'mosque-dome';
    const isTileCompound =
      usePitched &&
      (onSamal ||
        (b.rt !== undefined &&
          (b.rt === 0x8f4331 || b.rt === 0x9b4b36 || b.rt === 0xa84d38 || h2 > 0.55)));
    return {
      wallClass: wClass,
      roofArchetype: arch,
      wallHeight: b.h,
      roofRise: usePitched ? Math.max(0.2, Math.min(0.42, width * 0.24)) : 0.12,
      eaveOverhang: usePitched ? 0.16 : 0,
      wallTint: b.t ?? 0xf6f0e4,
      roofTint: b.rt ?? 0x8f4331,
      accentTint: b.rt ?? 0xdfd3be,
      ...baseExtras(
        usePitched,
        usePitched ? (isTileCompound ? 'clay-tile' : 'gi-metal') : 'flat-deck',
        wClass === 'residential' && areaSqMeters >= 55 && h3 > 0.45 ? 'porch' : 'none',
        wClass === 'commercial' && b.h <= 1.8
      ),
      hasBeacon: b.h >= 6.4,
    };
  }

  // Check spatial landmark/campus zones first for unnamed or sub-named wings
  let matchedZone: SpatialCampusZone['kind'] | null = null;
  for (let i = 0; i < SPATIAL_ARCHITECTURAL_ZONES.length; i++) {
    const z = SPATIAL_ARCHITECTURAL_ZONES[i];
    if (Math.hypot(cx - z.cx, cz - z.cz) <= z.radius) {
      matchedZone = z.kind;
      break;
    }
  }

  // -------------------------------------------------------------------------
  // 1. IGLESIA NI CRISTO LOCALES (Distinctive Ivory Neo-Gothic Spires & Green Gable!)
  // -------------------------------------------------------------------------
  if (/\biglesia\s+ni\s+cristo\b|\blok[aá]l\s+ng\b/i.test(name)) {
    const wallH = Math.max(0.72, Math.min(1.15, b.h * 0.78));
    return {
      wallClass: 'solid',
      roofArchetype: 'inc-chapel',
      wallHeight: wallH,
      roofRise: Math.max(0.32, Math.min(0.58, width * 0.34)),
      eaveOverhang: 0.08,
      wallTint: 0xfaf7ef, // crisp signature INC ivory-white concrete
      roofTint: 0x4b7d65, // signature pale celadon/jade green roof
      accentTint: 0xfcfbf7, // bright ivory spires & vertical pilasters
      ...baseExtras(true, 'gi-metal'),
      hasBeacon: false,
    };
  }

  // -------------------------------------------------------------------------
  // 2. MOSQUES / MASJIDS (Domed Prayer Hall + Corner Minaret)
  // -------------------------------------------------------------------------
  if (/\b(mosque|masjid|islamic\s+center)\b/i.test(name)) {
    const wallH = Math.max(0.62, Math.min(1.05, b.h * 0.8));
    return {
      wallClass: 'solid',
      roofArchetype: 'mosque-dome',
      wallHeight: wallH,
      roofRise: Math.max(0.36, Math.min(0.68, Math.min(width, length) * 0.42)),
      eaveOverhang: 0.08,
      wallTint: 0xf6f3ea,
      roofTint: 0x1f7a4c, // emerald green dome
      accentTint: 0xd9af46, // gold finial
      ...baseExtras(false, 'flat-deck'),
      hasBeacon: false,
    };
  }

  // -------------------------------------------------------------------------
  // 3. CATHOLIC CATHEDRALS, PARISH CHURCHES & CHAPELS (Steep Gable Nave + Belfry Cross)
  // -------------------------------------------------------------------------
  if (
    /\b(cathedral|church|chapel|parish|shrine|redemptorist|kingdom\s+hall|baptist|methodist|adventist|alliance\s+church|assembly\s+of\s+god|gkk)\b/i.test(
      name
    ) &&
    !/office|school|dorm|parking|convent/i.test(name)
  ) {
    // San Pedro Cathedral already has its custom curved ark roof in heroGroup, keep nave clean ivory
    const isSanPedro = /san\s+pedro\s+cathedral/i.test(name);
    const wallH = isSanPedro
      ? 0.92
      : Math.max(0.65, Math.min(1.25, b.h * 0.82));
    return {
      wallClass: 'solid',
      roofArchetype: isSanPedro ? 'parapet-flat' : 'church-belfry',
      wallHeight: wallH,
      roofRise: isSanPedro ? 0.08 : Math.max(0.34, Math.min(0.65, width * 0.36)),
      eaveOverhang: 0.14,
      wallTint: 0xf5efe3,
      roofTint: h1 > 0.45 ? 0x8f3e2e : 0x3b586e,
      accentTint: 0xefe7d6,
      ...baseExtras(!isSanPedro, !isSanPedro && h1 > 0.45 ? 'clay-tile' : 'gi-metal'),
      hasBeacon: false,
    };
  }

  // -------------------------------------------------------------------------
  // 4. BARANGAY COVERED BASKETBALL COURTS, GYMS, PUBLIC MARKETS & TRANSPORT SHEDS
  //    (Open-Air Curved Barrel-Vaulted Steel Roof on Perimeter Columns — Zero Solid Walls!)
  // -------------------------------------------------------------------------
  if (
    /\b(covered\s*court|gymnasium|multi-?purpose\s*gym|sports\s*complex|cockpit|gallera|transport\s*terminal|bus\s*terminal|van\s*terminal|public\s*market|wet\s*market|kalipay\s*market|poultry\s*section|meat\s*section)\b/i.test(
      name
    ) ||
    matchedZone === 'bankerohan-market' ||
    matchedZone === 'babak-market'
  ) {
    const isMarket =
      /market|section/i.test(name) ||
      matchedZone === 'bankerohan-market' ||
      matchedZone === 'babak-market';
    const eaveH = isMarket ? 0.52 : 0.68;
    const vaultColors = [0x2a6644, 0x265882, 0x9b3f30, 0x8e969e, 0x2b6e5e];
    return {
      wallClass: 'solid',
      roofArchetype: 'barrel-open',
      wallHeight: eaveH,
      roofRise: Math.max(0.24, Math.min(0.56, width * 0.26)),
      eaveOverhang: 0.16,
      wallTint: 0xd8d5ce, // concrete columns & court slab
      roofTint: vaultColors[Math.floor(h1 * vaultColors.length)],
      accentTint: 0x5c7d52,
      ...baseExtras(true, 'gi-metal'),
      hasBeacon: false,
    };
  }

  // -------------------------------------------------------------------------
  // 5. GASOLINE STATIONS (Open Flat Branded Canopy on Slender Forecourt Columns!)
  // -------------------------------------------------------------------------
  if (
    /\b(petron|shell|caltex|phoenix|seaoil|jetti|flying\s*v|total|unioil|prycegas|gas\s*station|gasoline)\b/i.test(
      name
    )
  ) {
    let fascia = 0x245896; // Petron / generic blue
    if (/shell/i.test(name)) fascia = 0xe5b822;
    else if (/caltex|phoenix/i.test(name)) fascia = 0xc2362b;
    else if (/seaoil|jetti/i.test(name)) fascia = 0x295f9e;
    return {
      wallClass: 'solid',
      roofArchetype: 'canopy-open',
      wallHeight: 0.52,
      roofRise: 0.11,
      eaveOverhang: 0.12,
      wallTint: 0xf2f4f7,
      roofTint: fascia,
      accentTint: fascia,
      ...baseExtras(false, 'flat-deck'),
      hasBeacon: false,
    };
  }

  // -------------------------------------------------------------------------
  // 6. MULTI-LEVEL PARKING STRUCTURES (Solid Concrete Spandrel Decks — Not Office Windows!)
  // -------------------------------------------------------------------------
  if (/\bparking\b/i.test(name)) {
    const h = Math.max(0.85, Math.min(1.65, b.h));
    return {
      wallClass: 'solid',
      roofArchetype: 'parapet-flat',
      wallHeight: h,
      roofRise: 0.08,
      eaveOverhang: 0,
      wallTint: 0xdadfe4,
      roofTint: 0x868d94,
      accentTint: 0xbac2ca,
      ...baseExtras(false, 'flat-deck'),
      hasBeacon: false,
    };
  }

  // -------------------------------------------------------------------------
  // 7. SIGNATURE HOTELS, HIGH-RISES & HISTORIC CIVIC ICONS
  // -------------------------------------------------------------------------
  if (matchedZone === 'marco-polo' || /marco\s*polo/i.test(name)) {
    const isTower = b.h >= 4.0 || areaSqMeters > 900;
    return {
      wallClass: isTower ? 'condo' : 'commercial',
      roofArchetype: 'parapet-flat',
      wallHeight: isTower ? 6.8 : Math.min(1.8, Math.max(1.1, b.h)),
      roofRise: 0.35,
      eaveOverhang: 0,
      wallTint: 0xf7f8fa, // Marco Polo's iconic crisp white twin-wing tower
      roofTint: 0x3b688c,
      accentTint: 0x2c5d87,
      ...baseExtras(false, 'flat-deck', 'none', !isTower),
      hasBeacon: isTower,
    };
  }

  if (/park\s*inn/i.test(name)) {
    return {
      wallClass: 'condo',
      roofArchetype: 'parapet-flat',
      wallHeight: 2.85, // Real 8-story Park Inn by Radisson Davao (28.5m)
      roofRise: 0.22,
      eaveOverhang: 0,
      wallTint: 0xf5f7fa,
      roofTint: 0x2b598f,
      accentTint: 0x1e4d8c,
      ...baseExtras(false, 'flat-deck'),
      hasBeacon: false,
    };
  }

  if (matchedZone === 'city-hall' || /city\s*hall\s*of\s*davao|sangguniang\s*panlungsod/i.test(name)) {
    return {
      wallClass: 'campus',
      roofArchetype: 'hipped',
      wallHeight: 1.18,
      roofRise: 0.32,
      eaveOverhang: 0.14,
      wallTint: 0xfaf6ee, // Neoclassical crisp white Davao City Hall & Sangguniang Panlungsod
      roofTint: 0x2d5c40, // Heritage dark-green GI roof
      accentTint: 0xeee6d6,
      ...baseExtras(true, 'gi-metal'),
      hasBeacon: false,
    };
  }

  if (/moncado\s*white\s*house/i.test(name)) {
    return {
      wallClass: 'campus',
      roofArchetype: 'hipped',
      wallHeight: 0.92,
      roofRise: 0.28,
      eaveOverhang: 0.18,
      wallTint: 0xfbfaf7,
      roofTint: 0x3b6884,
      accentTint: 0xffffff,
      ...baseExtras(true, 'gi-metal'),
      hasBeacon: false,
    };
  }

  if (matchedZone === 'waterfront-insular' && areaSqMeters > 120) {
    return {
      wallClass: 'condo',
      roofArchetype: 'hipped',
      wallHeight: Math.min(1.35, Math.max(0.85, b.h)), // Iconic 3–4 story beachfront pavilion wings!
      roofRise: 0.34,
      eaveOverhang: 0.22,
      wallTint: 0xf6efe2,
      roofTint: 0x8f4331,
      accentTint: 0xdfd3be,
      ...baseExtras(true, 'clay-tile'),
      hasBeacon: false,
    };
  }

  // -------------------------------------------------------------------------
  // 8. SHOPPING MALLS, SUPERMARKETS, WAREHOUSES & 3S DEALERSHIPS
  //    (Clean Windowless Precast/ACP Retail Cladding + Brand Accent Trim — Zero Office Grids!)
  // -------------------------------------------------------------------------
  const isNamedMallOrRetail =
    /\b(mall|abreeza|gaisano|nccc|sm\s+lanang|sm\s+city|victoria\s+plaza|felcris|robinsons|savemore|puregold|citygate|s&r|landais|snr|citihardware|wilcon|ace\s+hardware|warehouse|bodega|cold\s+storage|factory|plant|logistics|3s\s+shop|toyota|honda|yamaha|mitsubishi|nissan|ford|isuzu|suzuki|hyundai|kia)\b/i.test(
      name
    ) ||
    matchedZone === 'sm-lanang' ||
    matchedZone === 'sm-ecoland' ||
    matchedZone === 'abreeza-mall' ||
    matchedZone === 'gmall' ||
    matchedZone === 'victoria-plaza';

  if (isNamedMallOrRetail && b.h < 4.2) {
    let wallTint = 0xf0eee9;
    let roofTint = 0x8d959e;
    let accent = 0x24589e;
    if (/sm\s+lanang|sm\s+city/i.test(name) || matchedZone === 'sm-lanang' || matchedZone === 'sm-ecoland') {
      wallTint = 0xf4f6f9;
      roofTint = 0x8a94a0;
      accent = 0x164ea6; // SM Royal Blue
    } else if (/abreeza/i.test(name) || matchedZone === 'abreeza-mall') {
      wallTint = 0xf2e7d8;
      roofTint = 0x99553e;
      accent = 0xb5593c; // Ayala Abreeza Warm Terracotta
    } else if (/gaisano/i.test(name) || matchedZone === 'gmall') {
      wallTint = 0xf2f5f7;
      roofTint = 0x2b688a;
      accent = 0x1f6d8c; // GMall Teal/Blue
    } else if (/nccc/i.test(name)) {
      wallTint = 0xf3f1eb;
      roofTint = 0x2a6e47;
      accent = 0x247346; // NCCC Emerald Green
    } else if (/felcris|victoria\s+plaza/i.test(name) || matchedZone === 'victoria-plaza') {
      wallTint = 0xf2ece2;
      roofTint = 0x8f4436;
      accent = 0x9e3b2e;
    }

    const isWarehouse = /warehouse|bodega|factory|plant|logistics|3s|toyota|honda|yamaha|isuzu/i.test(name);
    const calH = isWarehouse
      ? Math.max(0.68, Math.min(1.15, b.h * 0.72))
      : Math.max(1.15, Math.min(2.35, b.h));
    return {
      wallClass: 'solid',
      roofArchetype: isWarehouse ? 'gable' : 'parapet-flat',
      wallHeight: calH,
      roofRise: isWarehouse ? Math.max(0.18, Math.min(0.36, width * 0.16)) : 0.14,
      eaveOverhang: isWarehouse ? 0.1 : 0,
      wallTint,
      roofTint,
      accentTint: accent,
      ...baseExtras(
        isWarehouse,
        isWarehouse ? 'gi-metal' : 'flat-deck',
        'none',
        !isWarehouse && areaSqMeters < 1800,
        !isWarehouse && areaSqMeters >= 550
      ),
      hasBeacon: false,
    };
  }

  // -------------------------------------------------------------------------
  // 9. SCHOOLS, COLLEGES, UNIVERSITIES & HOSPITALS
  //    (Exterior Pasilyo Corridors + Authentic Davao Campus Colors!)
  // -------------------------------------------------------------------------
  const isNamedCampusOrHospital =
    /\b(university|college|school|elementary|high\s+school|academy|institute|ateneo|immaculate\s+conception|\buic\b|davao\s+doctors|hospital|medical\s+center|sanitarium|clinic|brokenshire|spmc|deped|department\s+of\s+education|ched)\b/i.test(
      name
    ) ||
    matchedZone === 'uic' ||
    matchedZone === 'davao-doctors' ||
    matchedZone === 'ateneo' ||
    matchedZone === 'um' ||
    matchedZone === 'spmc' ||
    matchedZone === 'villarica-school';

  if (isNamedCampusOrHospital) {
    const isPublicSchool =
      /elementary|national\s+high|central\s+school|integrated\s+school/i.test(name) ||
      matchedZone === 'villarica-school' ||
      (onSamal && /school|education/i.test(name));

    let wallTint = 0xf2eee6;
    let roofTint = 0x2f6341; // DepEd green roof
    let usePitched = true;
    let isTileCampus = false;
    let roofArch: BuildingRoofArchetype = length > width * 1.6 ? 'gable' : 'hipped';
    let calH = isPublicSchool
      ? Math.max(0.45, Math.min(0.82, b.h > 1.8 ? 0.68 : b.h))
      : Math.max(0.88, Math.min(2.15, b.h > 2.6 ? 1.55 : b.h));

    if (/immaculate\s+conception|\buic\b/i.test(name) || matchedZone === 'uic') {
      // UIC Father Selga & Bonifacio: Iconic Rose-Pink & Crisp White campus wings!
      wallTint = 0xf5dce2;
      roofTint = 0x943d36;
      calH = Math.max(1.15, Math.min(1.85, b.h));
      roofArch = 'hipped';
      isTileCampus = true;
    } else if (/davao\s+doctors/i.test(name) || matchedZone === 'davao-doctors') {
      // Davao Doctors Hospital & College: Crisp medical white & cool slate-blue
      wallTint = 0xf2f6fa;
      roofTint = 0x4d687d;
      calH = Math.max(1.25, Math.min(2.45, b.h));
      roofArch = 'parapet-flat';
      usePitched = false;
    } else if (/ateneo/i.test(name) || matchedZone === 'ateneo') {
      wallTint = 0xf2f5fa;
      roofTint = 0x255385; // Ateneo Marian Blue roof/trim
      calH = Math.max(1.25, Math.min(2.6, b.h));
      roofArch = areaSqMeters > 600 ? 'parapet-flat' : 'hipped';
      usePitched = roofArch !== 'parapet-flat';
    } else if (/mindanao|\bum\b/i.test(name) || matchedZone === 'um') {
      wallTint = 0xf6eee0; // UM Cream & Maroon/Terracotta
      roofTint = 0x822f2b;
      calH = Math.max(1.15, Math.min(1.95, b.h));
      isTileCampus = true;
    } else if (/hospital|medical|spmc|brokenshire/i.test(name) || matchedZone === 'spmc') {
      wallTint = 0xf3f6f8;
      roofTint = 0x5c7180;
      calH = Math.max(1.1, Math.min(2.4, b.h > 3.2 ? 2.1 : b.h));
      roofArch = 'parapet-flat';
      usePitched = false;
    }

    return {
      wallClass: 'campus',
      roofArchetype: roofArch,
      wallHeight: calH,
      roofRise: usePitched ? Math.max(0.22, Math.min(0.42, width * 0.22)) : 0.12,
      eaveOverhang: usePitched ? 0.14 : 0,
      wallTint,
      roofTint,
      accentTint: roofTint,
      ...baseExtras(usePitched, usePitched ? (isTileCampus ? 'clay-tile' : 'gi-metal') : 'flat-deck'),
      hasBeacon: false,
    };
  }

  // -------------------------------------------------------------------------
  // 10. SANITIZE FALSE-TALL OSM HEIGHTS (Rural/Island Elevation-as-Height Errors
  //     & Low-Rise Government Offices Tagged with ASL Elevation!)
  // -------------------------------------------------------------------------
  let sanitizedH = b.h;
  let effectiveStyle: RealBuildingStyle = b.s;

  if (FALSE_TALL_GOV_REGEX.test(name) && sanitizedH > 1.65) {
    sanitizedH = 0.95 + h1 * 0.52; // Realistic 3–4 story regional government office (9.5–14.7m)
    effectiveStyle = 'c';
  } else if (inRuralOrSuburbanOutskirts && sanitizedH > 1.75) {
    // No 25m-100m glass skyscrapers exist on Samal Island or rural Mintal/Tugbok/Calinan!
    const isIslandResort =
      matchedZone === 'discovery-samal' ||
      matchedZone === 'pearl-farm' ||
      matchedZone === 'paradise-island' ||
      /resort|hotel/i.test(name);
    sanitizedH = isIslandResort ? 0.95 + h1 * 0.55 : 0.46 + h1 * 0.42;
    effectiveStyle = isIslandResort ? 'h' : areaSqMeters > 260 ? 'c' : 'r';
  }

  // -------------------------------------------------------------------------
  // 11. REAL URBAN HIGH-RISE SKYSCRAPERS, CONDO TOWERS & MID-RISE HOTELS
  // -------------------------------------------------------------------------
  if (sanitizedH >= 2.8 || effectiveStyle === 'g' || effectiveStyle === 'h') {
    if (sanitizedH >= 2.6) {
      const isCondoOrHotel =
        effectiveStyle === 'h' ||
        /\b(residences|condo|tower\s*\d|avida|abreeza\s*place|patio\s*suites|verdon|oasis|paragon|peaklane|vivaldi|aria|inspiria|casa\s*mira|ivory|hotel|inn|suites|mandaya|apo\s*view|pinnacle|seda|dusit|grand\s*regal)\b/i.test(
          name
        );

      let wallTint = isCondoOrHotel ? 0xf2ede4 : 0xddebf7;
      let roofTint = 0x7c858e;
      if (/aeon/i.test(name)) {
        wallTint = 0xd2e8fa; // Aeon Towers sleek sky-blue curtain glass
        roofTint = 0x4b6b88;
      } else if (/vivaldi/i.test(name)) {
        wallTint = 0xf0ece2;
        roofTint = 0x3b6288;
      } else if (/abreeza|avida|ayala|patio\s*suites/i.test(name)) {
        wallTint = 0xf3e8da; // Ayala/Avida warm sand & terracotta-cream
        roofTint = 0x8f5540;
      } else if (/mandaya|pinnacle|apo\s*view|seda/i.test(name)) {
        wallTint = 0xf2ede4;
        roofTint = 0x6f7982;
      }

      return {
        wallClass: isCondoOrHotel ? 'condo' : 'glass',
        roofArchetype: 'parapet-flat',
        wallHeight: sanitizedH,
        roofRise: Math.min(0.48, Math.max(0.16, sanitizedH * 0.045)),
        eaveOverhang: 0,
        wallTint,
        roofTint,
        accentTint: 0x9aa6b2,
        ...baseExtras(false, 'flat-deck'),
        hasBeacon: sanitizedH >= 6.4,
      };
    }
  }

  // -------------------------------------------------------------------------
  // 12. SAMAL ISLAND & COASTAL RESORT VILLAS / COTTAGES / BAHAY KUBO
  // -------------------------------------------------------------------------
  if (
    onSamal ||
    matchedZone === 'pearl-farm' ||
    matchedZone === 'discovery-samal' ||
    matchedZone === 'paradise-island' ||
    /\b(resort|beach|villa|cottage|transient|rest\s*house)\b/i.test(name)
  ) {
    const isLargerCommercialOrTownShop =
      effectiveStyle === 'c' && areaSqMeters > 240 && !/resort|villa|cottage/i.test(name);
    if (isLargerCommercialOrTownShop) {
      const useClay = h3 > 0.56;
      return {
        wallClass: areaSqMeters > 520 ? 'solid' : 'commercial',
        roofArchetype: length > width * 1.45 ? 'gable' : 'hipped',
        wallHeight: Math.max(0.48, Math.min(0.92, sanitizedH * 0.78)),
        roofRise: Math.max(0.2, Math.min(0.38, width * 0.22)),
        eaveOverhang: 0.14,
        wallTint: SHOPHOUSE_WALL_PALETTE[Math.floor(h1 * SHOPHOUSE_WALL_PALETTE.length)],
        roofTint: useClay
          ? CLAY_TILE_ROOF_PALETTE[Math.floor(h2 * CLAY_TILE_ROOF_PALETTE.length)]
          : SAMAL_RESORT_ROOF_PALETTE[Math.floor(h2 * SAMAL_RESORT_ROOF_PALETTE.length)],
        accentTint: 0x8b5a3c,
        ...baseExtras(true, useClay ? 'clay-tile' : 'gi-metal', 'none', areaSqMeters <= 520 && h3 > 0.3),
        hasBeacon: false,
      };
    }

    // Authentic 1- to 2-story Samal island bungalow, beachfront resort villa, or coastal home
    const isTwoStory = areaSqMeters > 115 && (sanitizedH > 0.68 || h1 > 0.68);
    const eaveH = isTwoStory ? 0.56 + h1 * 0.1 : 0.34 + h1 * 0.09;
    const isSteepVilla = h2 > 0.58 || /resort|villa|bamboo/i.test(name);
    const useResortClayTile =
      matchedZone === 'discovery-samal' ||
      matchedZone === 'paradise-island' ||
      (areaSqMeters >= 58 && h3 > 0.46);
    let resortDetail: HouseArchitecturalDetail = 'none';
    if (areaSqMeters >= 85 && h3 > 0.72) {
      resortDetail = 'walled-compound';
    } else if (areaSqMeters >= 45 && h3 > 0.34) {
      resortDetail = h1 > 0.66 ? 'carport' : 'porch';
    }
    return {
      wallClass: 'residential',
      roofArchetype: length > width * 1.55 && !isSteepVilla ? 'gable' : 'hipped',
      wallHeight: eaveH,
      roofRise: Math.max(
        0.18,
        Math.min(0.44, width * (isSteepVilla ? 0.34 : 0.25))
      ),
      eaveOverhang: 0.16,
      wallTint: FILIPINO_HOUSE_WALL_PALETTE[Math.floor(h1 * FILIPINO_HOUSE_WALL_PALETTE.length)],
      roofTint: useResortClayTile
        ? CLAY_TILE_ROOF_PALETTE[Math.floor(h2 * CLAY_TILE_ROOF_PALETTE.length)]
        : SAMAL_RESORT_ROOF_PALETTE[Math.floor(h2 * SAMAL_RESORT_ROOF_PALETTE.length)],
      accentTint: 0x7d5538,
      ...baseExtras(true, useResortClayTile ? 'clay-tile' : 'gi-metal', resortDetail, false),
      hasBeacon: false,
    };
  }

  // -------------------------------------------------------------------------
  // 13. COMMERCIAL BUILDINGS, POBLACION SHOPHOUSES & LARGE INDUSTRIAL SHEDS
  // -------------------------------------------------------------------------
  if (effectiveStyle === 'c' || (effectiveStyle === 'h' && sanitizedH < 2.6)) {
    // Large footprint > 650 m² unnamed commercial buildings in Davao/Panabo/Tagum are warehouses, supermarkets, or malls!
    if (areaSqMeters > 680 && sanitizedH < 1.9) {
      const isElongatedShed = length > width * 1.65;
      return {
        wallClass: 'solid',
        roofArchetype: isElongatedShed ? 'gable' : 'parapet-flat',
        wallHeight: Math.max(0.68, Math.min(1.45, sanitizedH * 0.85)),
        roofRise: isElongatedShed ? Math.max(0.2, Math.min(0.4, width * 0.18)) : 0.12,
        eaveOverhang: isElongatedShed ? 0.1 : 0,
        wallTint: SHOPHOUSE_WALL_PALETTE[Math.floor(h1 * SHOPHOUSE_WALL_PALETTE.length)],
        roofTint: FILIPINO_GI_ROOF_PALETTE[Math.floor(h2 * FILIPINO_GI_ROOF_PALETTE.length)],
        accentTint: 0x3b6085,
        ...baseExtras(isElongatedShed, isElongatedShed ? 'gi-metal' : 'flat-deck', 'none', !isElongatedShed && h3 > 0.35),
        hasBeacon: false,
      };
    }

    // Small commercial footprint (< 135 m²): sari-sari store, eatery, bakery, pharmacy, vulcanizing/laundry shop
    if (areaSqMeters < 135 && sanitizedH < 1.15) {
      const eaveH = sanitizedH > 0.78 ? 0.62 + h1 * 0.08 : 0.38 + h1 * 0.09;
      const isCommercialFront = h1 <= 0.62;
      const useShopClay = h3 > 0.76;
      return {
        wallClass: isCommercialFront ? 'commercial' : 'residential',
        roofArchetype: h2 > 0.45 ? 'gable' : 'hipped',
        wallHeight: eaveH,
        roofRise: Math.max(0.16, Math.min(0.32, width * 0.24)),
        eaveOverhang: 0.13,
        wallTint: FILIPINO_HOUSE_WALL_PALETTE[Math.floor(h1 * FILIPINO_HOUSE_WALL_PALETTE.length)],
        roofTint: useShopClay
          ? CLAY_TILE_ROOF_PALETTE[Math.floor(h2 * CLAY_TILE_ROOF_PALETTE.length)]
          : FILIPINO_GI_ROOF_PALETTE[Math.floor(h2 * FILIPINO_GI_ROOF_PALETTE.length)],
        accentTint: 0x8b4534,
        ...baseExtras(true, useShopClay ? 'clay-tile' : 'gi-metal', 'none', isCommercialFront || h3 > 0.42),
        hasBeacon: false,
      };
    }

    // Authentic 2- to 4-story Davao / Panabo / Tagum streetfront shophouse / low-rise office building
    const calH = Math.max(0.68, Math.min(2.2, sanitizedH * 0.88));
    const hasPitchedRoof = calH < 1.18 && h2 > 0.38;
    const useBoutiqueClay = hasPitchedRoof && h3 > 0.68;
    const wCls = effectiveStyle === 'h' ? 'condo' : 'commercial';
    return {
      wallClass: wCls,
      roofArchetype: hasPitchedRoof ? 'hipped' : 'parapet-flat',
      wallHeight: calH,
      roofRise: hasPitchedRoof ? Math.max(0.18, Math.min(0.34, width * 0.2)) : 0.1,
      eaveOverhang: hasPitchedRoof ? 0.1 : 0,
      wallTint: SHOPHOUSE_WALL_PALETTE[Math.floor(h1 * SHOPHOUSE_WALL_PALETTE.length)],
      roofTint: hasPitchedRoof
        ? useBoutiqueClay
          ? CLAY_TILE_ROOF_PALETTE[Math.floor(h2 * CLAY_TILE_ROOF_PALETTE.length)]
          : FILIPINO_GI_ROOF_PALETTE[Math.floor(h2 * FILIPINO_GI_ROOF_PALETTE.length)]
        : 0x848b92,
      accentTint: 0x7c848c,
      ...baseExtras(
        hasPitchedRoof,
        hasPitchedRoof ? (useBoutiqueClay ? 'clay-tile' : 'gi-metal') : 'flat-deck',
        'none',
        inDowntownPoblacionWaterfront
          ? h3 > 0.06
          : wCls === 'commercial' && h3 > 0.18
      ),
      hasBeacon: false,
    };
  }

  // Street-fronting mixed-use shophouses inside Chinatown (Uyanguren / Sta. Ana) & core Poblacion
  if (inChinatownCorridor && areaSqMeters >= 85 && areaSqMeters <= 520 && h2 > 0.44) {
    const shopH = Math.max(0.68, Math.min(1.42, sanitizedH > 0.65 ? sanitizedH * 0.88 : 0.72 + h1 * 0.34));
    const shopFlat = shopH >= 0.96 || h1 > 0.42;
    return {
      wallClass: 'commercial',
      roofArchetype: shopFlat ? 'parapet-flat' : 'hipped',
      wallHeight: shopH,
      roofRise: shopFlat ? 0.1 : Math.max(0.18, Math.min(0.32, width * 0.2)),
      eaveOverhang: shopFlat ? 0 : 0.1,
      wallTint: SHOPHOUSE_WALL_PALETTE[Math.floor(h1 * SHOPHOUSE_WALL_PALETTE.length)],
      roofTint: shopFlat ? 0x838a92 : FILIPINO_GI_ROOF_PALETTE[Math.floor(h2 * FILIPINO_GI_ROOF_PALETTE.length)],
      accentTint: 0x9b3128,
      ...baseExtras(!shopFlat, shopFlat ? 'flat-deck' : 'gi-metal', 'none', true),
      hasBeacon: false,
    };
  }

  // -------------------------------------------------------------------------
  // 14. AUTHENTIC FILIPINO RESIDENTIAL HOMES (Davao, Samal, Panabo, Carmen & Tagum!)
  //     True 1-Story Bungalows (3.3–4.1m) & 2-Story Family Houses (5.6–7.6m)
  //     Varied Corrugated GI Metal vs. Spanish Clay Tile Roofs, Porches, Carports & Bakod Walls!
  // -------------------------------------------------------------------------
  let eaveHeight: number;
  if (areaSqMeters < 68) {
    // Compact single-story Filipino bungalow (3.3m – 4.0m eave)
    eaveHeight = 0.33 + h1 * 0.07;
  } else if (areaSqMeters < 155) {
    // Mix of spacious 1-story bungalows (62%) and 2-story subdivision homes (38%)
    eaveHeight = h1 < 0.62 ? 0.36 + h2 * 0.08 : 0.56 + h2 * 0.1;
  } else {
    // Larger 2-story family residence / townhouse / low-rise apartment (5.8m – 7.8m)
    eaveHeight = h1 < 0.25 ? 0.42 + h2 * 0.08 : 0.58 + h2 * 0.18;
  }

  // Spanish / Mediterranean clay tile roofs are popular on medium/large subdivision homes (~34%) & select bungalows (~16%)
  const useClayTile =
    areaSqMeters >= 72 ? h3 > 0.65 : areaSqMeters >= 45 && h3 > 0.84;

  const useGable =
    !useClayTile &&
    ((length > width * 1.48 && h2 > 0.32) || (areaSqMeters < 55 && h2 > 0.55));
  const roofRise = Math.max(0.15, Math.min(0.36, width * (useClayTile ? 0.26 : 0.24)));

  // Architectural residential details: front porches, attached carports & bakod walled compounds
  let houseDetail: HouseArchitecturalDetail = 'none';
  if (areaSqMeters >= 82 && width >= 0.58 && h3 > 0.74) {
    houseDetail = 'walled-compound';
  } else if (areaSqMeters >= 62 && width >= 0.52 && h3 > 0.49) {
    houseDetail = 'carport';
  } else if (areaSqMeters >= 44 && width >= 0.45 && h3 > 0.24) {
    houseDetail = 'porch';
  }

  return {
    wallClass: 'residential',
    roofArchetype: useGable ? 'gable' : 'hipped',
    wallHeight: eaveHeight,
    roofRise,
    eaveOverhang: useClayTile ? 0.14 : 0.13,
    wallTint: FILIPINO_HOUSE_WALL_PALETTE[Math.floor(h1 * FILIPINO_HOUSE_WALL_PALETTE.length)],
    roofTint: useClayTile
      ? CLAY_TILE_ROOF_PALETTE[Math.floor(h2 * CLAY_TILE_ROOF_PALETTE.length)]
      : FILIPINO_GI_ROOF_PALETTE[Math.floor(h2 * FILIPINO_GI_ROOF_PALETTE.length)],
    accentTint: useClayTile ? 0x7c4b37 : 0x8f5b42,
    ...baseExtras(true, useClayTile ? 'clay-tile' : 'gi-metal', houseDetail, false),
    hasBeacon: false,
  };
}
