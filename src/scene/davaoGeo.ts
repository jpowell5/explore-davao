import demRaw from './data/davaoElevationDem.json';
import {
  isInsideAnyRiverWater,
  sampleDavaoRiverCenterX,
  sampleDvoAirportGrade,
  sampleEstuaryMouthCarveWeight,
  sampleEstuaryPlumeFactor,
  sampleMainlandCoastApproxX,
  sampleRiverChannelInfo,
  sampleSamalEastCoastApproxX,
  sampleSamalWestCoastApproxX,
  sampleTrueMainlandCoastSigned,
  sampleTrueSamalIslandsSigned,
} from './hydrologyAndCoast';
import type {
  DavaoLandmark,
  ElevationSample,
  ItineraryStop,
  LandmarkCategory,
  LightingPresetId,
} from '../types/explorer';

/**
 * Local metric projection centered on Poblacion, Davao City, Philippines.
 * World coordinate convention (Three.js right-handed, Y up):
 *   +X = East  (Pakiputan Strait & Island Garden City of Samal)
 *   -X = West  (Calinan, Malagos Highlands & Mount Apo — where the Sun sets!)
 *   -Z = North (Bajada, Lanang, Sasa, Panacan, Calinan, Malagos)
 *   +Z = South (Matina, Ecoland, Talomo, Kaputian, Davao Gulf)
 *   +Y = Altitude above mean sea level
 *
 * Scale: 1 world unit = 10 real-world meters.
 */
export const DAVAO_ORIGIN = {
  lat: 7.0731,
  lng: 125.6128,
} as const;

export const WORLD_METERS_PER_UNIT = 10;

const METERS_PER_DEG_LAT = 110574;
const METERS_PER_DEG_LNG = 111320 * Math.cos((DAVAO_ORIGIN.lat * Math.PI) / 180);

export interface WorldXZ {
  x: number;
  z: number;
}

export function latLngToWorldXZ(lat: number, lng: number): WorldXZ {
  const eastMeters = (lng - DAVAO_ORIGIN.lng) * METERS_PER_DEG_LNG;
  const northMeters = (lat - DAVAO_ORIGIN.lat) * METERS_PER_DEG_LAT;
  return {
    x: eastMeters / WORLD_METERS_PER_UNIT,
    z: -northMeters / WORLD_METERS_PER_UNIT,
  };
}

export function worldXZToLatLng(x: number, z: number): { lat: number; lng: number } {
  const eastMeters = x * WORLD_METERS_PER_UNIT;
  const northMeters = -z * WORLD_METERS_PER_UNIT;
  return {
    lat: DAVAO_ORIGIN.lat + northMeters / METERS_PER_DEG_LAT,
    lng: DAVAO_ORIGIN.lng + eastMeters / METERS_PER_DEG_LNG,
  };
}

export function metersToWorldY(meters: number): number {
  return meters / WORLD_METERS_PER_UNIT;
}

export function worldYToMeters(y: number): number {
  return y * WORLD_METERS_PER_UNIT;
}

function hash2(ix: number, iz: number): number {
  const n = Math.sin(ix * 127.1 + iz * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

function noise2D(x: number, z: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz);
  const b = hash2(ix + 1, iz);
  const c = hash2(ix, iz + 1);
  const d = hash2(ix + 1, iz + 1);
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

export function fbm2D(x: number, z: number, octaves = 4): number {
  let value = 0;
  let amp = 0.5;
  let freq = 1;
  for (let i = 0; i < octaves; i++) {
    value += amp * noise2D(x * freq, z * freq);
    freq *= 2.04;
    amp *= 0.5;
  }
  return value;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Eastern coastline X coordinate (world units, 1 unit = 10m) of Davao City mainland,
 * matched to the exact 962-point OpenStreetMap Davao Gulf shoreline.
 */
export function davaoMainlandCoastX(z: number): number {
  return sampleMainlandCoastApproxX(z);
}

/**
 * Western coastline X coordinate of Samal Island facing Pakiputan Strait & Davao Gulf.
 */
export function samalWestCoastX(z: number): number {
  return sampleSamalWestCoastApproxX(z);
}

export function samalEastCoastX(z: number): number {
  return sampleSamalEastCoastApproxX(z);
}

/**
 * Winding centerline X coordinate of the Davao River as a function of Z,
 * matched to the real 93-node OpenStreetMap Davao River spine down to Bucana mouth.
 */
export function davaoRiverCenterX(z: number): number {
  return sampleDavaoRiverCenterX(z);
}

/**
 * Exact 2D Euclidean signed distance (world units, positive = onshore island, negative = sea)
 * to the closed OpenStreetMap coastlines of Samal Island, Talikud Island, Malipano Island,
 * Big Ligid Island, and Little Ligid Island.
 */
export function samalIslandMask(x: number, z: number): number {
  return sampleTrueSamalIslandsSigned(x, z);
}

/**
 * Returns true if world (x, z) lies inside any real OpenStreetMap river channel
 * (Davao, Matina, Talomo, Bago, or Lipadas Rivers), while respecting dry river islands.
 */
export function isInsideDavaoRiver(x: number, z: number): boolean {
  return isInsideAnyRiverWater(x, z, 0.35);
}

interface EncodedDemGrid {
  latMin: number;
  latMax: number;
  rows: number;
  lngMin: number;
  lngMax: number;
  cols: number;
  scale: number;
  b64: string;
}

interface DecodedDemGrid {
  latMin: number;
  latMax: number;
  rows: number;
  lngMin: number;
  lngMax: number;
  cols: number;
  scale: number;
  values: Int16Array;
}

function decodeDemGrid(enc: EncodedDemGrid): DecodedDemGrid {
  let bytes: Uint8Array;
  if (typeof Buffer !== 'undefined') {
    const buf = Buffer.from(enc.b64, 'base64');
    bytes = new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
  } else {
    const bin = atob(enc.b64);
    bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) {
      bytes[i] = bin.charCodeAt(i);
    }
  }
  const aligned = bytes.slice().buffer;
  return {
    latMin: enc.latMin,
    latMax: enc.latMax,
    rows: enc.rows,
    lngMin: enc.lngMin,
    lngMax: enc.lngMax,
    cols: enc.cols,
    scale: enc.scale,
    values: new Int16Array(aligned),
  };
}

const DEM_RAW_DATA = demRaw as {
  regional: EncodedDemGrid;
  urbanSamalFine: EncodedDemGrid;
  malagosFine: EncodedDemGrid;
  northTagumFine: EncodedDemGrid;
};

const DEM_REGIONAL = decodeDemGrid(DEM_RAW_DATA.regional);
const DEM_URBAN_SAMAL = decodeDemGrid(DEM_RAW_DATA.urbanSamalFine);
const DEM_MALAGOS = decodeDemGrid(DEM_RAW_DATA.malagosFine);
const DEM_NORTH_TAGUM = decodeDemGrid(DEM_RAW_DATA.northTagumFine);

function sampleGridBilinear(grid: DecodedDemGrid, lat: number, lng: number): number {
  const u =
    ((lng - grid.lngMin) / (grid.lngMax - grid.lngMin)) * (grid.cols - 1);
  const v =
    ((lat - grid.latMin) / (grid.latMax - grid.latMin)) * (grid.rows - 1);
  const cu = Math.max(0, Math.min(grid.cols - 1.0001, u));
  const cv = Math.max(0, Math.min(grid.rows - 1.0001, v));
  const c0 = Math.floor(cu);
  const r0 = Math.floor(cv);
  const tx = cu - c0;
  const ty = cv - r0;
  const stride = grid.cols;
  const v00 = grid.values[r0 * stride + c0];
  const v10 = grid.values[r0 * stride + c0 + 1];
  const v01 = grid.values[(r0 + 1) * stride + c0];
  const v11 = grid.values[(r0 + 1) * stride + c0 + 1];
  const top = v00 + (v10 - v00) * tx;
  const bot = v01 + (v11 - v01) * tx;
  return (top + (bot - top) * ty) * grid.scale;
}

function gridBlendWeight(
  grid: DecodedDemGrid,
  lat: number,
  lng: number,
  marginDeg: number
): number {
  if (
    lat <= grid.latMin ||
    lat >= grid.latMax ||
    lng <= grid.lngMin ||
    lng >= grid.lngMax
  ) {
    return 0;
  }
  const wLat = Math.min(
    smoothstep(0, marginDeg, lat - grid.latMin),
    smoothstep(0, marginDeg, grid.latMax - lat)
  );
  const wLng = Math.min(
    smoothstep(0, marginDeg, lng - grid.lngMin),
    smoothstep(0, marginDeg, grid.lngMax - lng)
  );
  return wLat * wLng;
}

/**
 * Samples the unexaggerated 1-arcsecond SRTM Digital Elevation Model (meters above sea level)
 * at geographic coordinates (lat, lng), blending the 75m Zoom-13 urban/Samal and Malagos
 * sub-grids seamlessly into the 55km x 38km Mount Apo – Davao – Samal regional DEM.
 */
export function sampleRawDemMeters(lat: number, lng: number): number {
  let elev = sampleGridBilinear(DEM_REGIONAL, lat, lng);

  const wUrban = gridBlendWeight(DEM_URBAN_SAMAL, lat, lng, 0.008);
  if (wUrban > 0) {
    const fine = sampleGridBilinear(DEM_URBAN_SAMAL, lat, lng);
    elev = elev + (fine - elev) * wUrban;
  }

  const wMalagos = gridBlendWeight(DEM_MALAGOS, lat, lng, 0.005);
  if (wMalagos > 0) {
    const fineMal = sampleGridBilinear(DEM_MALAGOS, lat, lng);
    elev = elev + (fineMal - elev) * wMalagos;
  }

  const wNorthTagum = gridBlendWeight(DEM_NORTH_TAGUM, lat, lng, 0.008);
  if (wNorthTagum > 0) {
    const fineNorth = sampleGridBilinear(DEM_NORTH_TAGUM, lat, lng);
    elev = elev + (fineNorth - elev) * wNorthTagum;
  }

  return elev;
}

/**
 * Signed coastal distance in world units (1 unit = 10m):
 *   > 0 : onshore land (distance inland from exact OpenStreetMap shoreline)
 *   = 0 : exact 0m shoreline waterline
 *   < 0 : offshore sea (distance seaward from shoreline)
 */
export function sampleCoastalSignedInfo(x: number, z: number): {
  shoreSigned: number;
  isSamal: boolean;
} {
  const mainlandSigned = sampleTrueMainlandCoastSigned(x, z);
  const samalSigned = sampleTrueSamalIslandsSigned(x, z);
  const isSamal = samalSigned > mainlandSigned;
  const baseSigned = isSamal ? samalSigned : mainlandSigned;

  // Tiny natural sand/coral grain only within 60m of the shoreline (zero distortion of real OSM piers/coves!)
  const nearWeight = 1 - smoothstep(1.5, 6.5, Math.abs(baseSigned));
  const microGrain =
    nearWeight > 0
      ? (fbm2D(x * 0.035 + 1.9, z * 0.035 - 4.3, 2) - 0.5) * 0.34 * nearWeight
      : 0;

  let shoreSigned = baseSigned + microGrain;
  if (!isSamal) {
    // Open river estuary mouths cleanly into Davao Gulf so zero coastal sandbar blocks river discharge
    const mouthCarve = sampleEstuaryMouthCarveWeight(x, z);
    if (mouthCarve > 0) {
      shoreSigned -= mouthCarve * 4.5;
    }
  }

  return { shoreSigned, isSamal };
}

export function sampleCoastalSignedDistance(x: number, z: number): number {
  return sampleCoastalSignedInfo(x, z).shoreSigned;
}

/**
 * True marine bathymetry depth in positive meters below sea level (0 on land, 0.4..3.4m across
 * shallow fringing coral shelves & sandbars, dropping at the outer reef wall to 18..48m in Pakiputan Strait).
 */
export function sampleMarineBathymetryMeters(x: number, z: number): {
  depthMeters: number;
  reefFlat: number;
  sandbar: number;
  isCoralIsland: boolean;
} {
  const { shoreSigned, isSamal } = sampleCoastalSignedInfo(x, z);
  if (shoreSigned >= 0.05) {
    return { depthMeters: 0, reefFlat: 0, sandbar: 0, isCoralIsland: isSamal };
  }

  const offshoreUnits = -shoreSigned; // 1 unit = 10m

  if (isSamal) {
    // Distinguish Talikud Island (z: 1228..1937, x: 617..1236) & Samal coral sanctuary zones
    const isTalikudZone = z > 1185 && x < 1310;
    // Samal & Talikud fringing coral reef shelf width varies organically from ~110m to ~340m
    const northSanAgustinShelf = Math.exp(-Math.pow((z + 1290) / 150, 2)) * 9.5;
    const babakWide = Math.exp(-Math.pow((z + 735) / 165, 2)) * 15.5;
    const caliclicSpit = Math.exp(-Math.pow((z + 355) / 65, 2)) * 10.5;
    const limaoDiscoveryShelf = Math.exp(-Math.pow((z + 210) / 120, 2)) * 9.2;
    const malipanoLagoon = Math.exp(-Math.pow((z - 640) / 210, 2)) * 15.5;
    const kaputianShelf = Math.exp(-Math.pow((z - 1180) / 185, 2)) * 13.5;
    // Talikud Island famous shallow turquoise coral gardens (Coral Garden NW, Isla Reta NE, Babu Santa W, Sta. Cruz E)
    const talikudCoralGarden =
      isTalikudZone
        ? 11.5 +
          Math.exp(-Math.pow((z - 1340) / 145, 2)) * 7.5 +
          Math.exp(-Math.pow((z - 1680) / 180, 2)) * 6.5
        : 0;
    const shelfNoise = (fbm2D(x * 0.018 + 11.3, z * 0.018 - 7.7, 3) - 0.5) * 6.5;
    const shelfWidthUnits = Math.max(
      9.5,
      14.5 +
        northSanAgustinShelf +
        babakWide +
        caliclicSpit +
        limaoDiscoveryShelf +
        malipanoLagoon +
        kaputianShelf +
        talikudCoralGarden +
        shelfNoise
    );

    const shelfFrac = offshoreUnits / shelfWidthUnits;
    const reefFlat = 1 - smoothstep(0.78, 1.08, shelfFrac);

    const barWave = fbm2D(x * 0.055 - 3.2, z * 0.042 + 8.4, 3);
    const bommieWave = fbm2D(x * 0.11 + 5.7, z * 0.11 - 2.9, 2);
    const innerBand = smoothstep(0.015, 0.15, shelfFrac) * (1 - smoothstep(0.46, 0.88, shelfFrac));
    const outerShoal =
      smoothstep(0.46, 0.68, shelfFrac) *
      (1 - smoothstep(0.79, 0.97, shelfFrac)) *
      smoothstep(0.44, 0.72, barWave * 0.72 + bommieWave * 0.28);
    const talikudSandBoost = isTalikudZone ? 0.16 : 0.0;
    const sandbar = Math.min(
      1,
      innerBand * (smoothstep(0.28, 0.68, barWave) * 0.95 + talikudSandBoost) +
        outerShoal * 0.88
    );

    if (shelfFrac <= 1.05) {
      // Multi-terrace coral reef profile: shallow inner carbonate flat -> turquoise lagoon -> shallow outer coral crest
      const crestRise =
        smoothstep(0.68, 0.86, shelfFrac) * (1 - smoothstep(0.88, 1.04, shelfFrac)) * 0.42;
      const reefDepth = 0.32 + shelfFrac * 2.38 - sandbar * 0.68 - crestRise;
      return {
        depthMeters: Math.max(0.24, reefDepth),
        reefFlat,
        sandbar,
        isCoralIsland: true,
      };
    }

    const dropDist = offshoreUnits - shelfWidthUnits;
    const deepMeters = 3.2 + smoothstep(0, 22, dropDist) * 39.0;
    return {
      depthMeters: deepMeters,
      reefFlat: 0,
      sandbar: 0,
      isCoralIsland: true,
    };
  }

  // Davao Mainland & Hijo Bay coast + freshwater estuarine plumes + scenic shallow coastal shoals
  const plume = sampleEstuaryPlumeFactor(x, z);
  const timesTalomoShelf = Math.exp(-Math.pow((z - 280) / 195, 2)) * 6.2;
  const lanangAzuelaShelf = Math.exp(-Math.pow((z + 365) / 145, 2)) * 5.4;
  const hijoBananaShelf = Math.exp(-Math.pow((z + 3650) / 680, 2)) * 9.8;
  const shelfWidthUnits = Math.max(
    5.5,
    7.2 +
      timesTalomoShelf +
      lanangAzuelaShelf +
      hijoBananaShelf +
      plume * 9.5 +
      (fbm2D(x * 0.02 + 4.1, z * 0.02, 2) - 0.5) * 3.4
  );
  const shelfFrac = offshoreUnits / shelfWidthUnits;
  const scenicBayBoost = Math.min(
    0.42,
    (timesTalomoShelf / 6.2) * 0.24 +
      (lanangAzuelaShelf / 5.4) * 0.26 +
      (hijoBananaShelf / 9.8) * 0.36
  );
  const reefFlat = Math.min(
    1,
    (1 - smoothstep(0.74, 1.08, shelfFrac)) * (0.46 + scenicBayBoost) + plume * 0.18
  );
  const barNoise = fbm2D(x * 0.05 + 2.1, z * 0.05 - 1.7, 2);
  const sandbar = Math.min(
    1,
    smoothstep(0.03, 0.22, shelfFrac) *
      (1 - smoothstep(0.48, 0.84, shelfFrac)) *
      smoothstep(0.42, 0.72, barNoise) *
      (0.38 + scenicBayBoost * 0.65) +
      plume * 0.08
  );

  if (shelfFrac <= 1.05) {
    return {
      depthMeters: Math.max(0.38, 0.55 + shelfFrac * 3.2 - sandbar * 0.35 - plume * 0.22),
      reefFlat,
      sandbar,
      isCoralIsland: false,
    };
  }
  const dropDist = offshoreUnits - shelfWidthUnits;
  return {
    depthMeters: Math.max(1.8, 3.8 + smoothstep(0, 32, dropDist) * 38.0 - plume * 3.2),
    reefFlat: plume * 0.12,
    sandbar: plume * 0.05,
    isCoralIsland: false,
  };
}

/**
 * Real-world SRTM Digital Elevation Model heightfield (meters) across Mount Apo (2,926m),
 * Mount Talomo, Malagos & Philippine Eagle Center (335m–555m), Calinan (~199m), Mintal (~113m),
 * Shrine Hills (~130m), Ma-a/Langub (~133m), Buhangin (~70m), Downtown Davao (~6m–18m),
 * planar-graded Francisco Bangoy International Airport (20.4m–28.4m), incised Davao/Talomo/Matina
 * river channels, Pakiputan Strait, Samal Island Puting Bato & San Agustin limestone ridges, and Talikud Island.
 */
export function sampleTerrainHeightMeters(
  x: number,
  z: number,
  terrainExaggeration = 1.0
): number {
  const ex = Math.max(0.5, Math.min(3.2, terrainExaggeration));
  const riverInfo = sampleRiverChannelInfo(x, z, ex);

  // 1. Inside any real OpenStreetMap river channel: carve channel bed deeply below waterSurfaceM
  //    so zero land or DEM bump ever pokes through the river water anywhere along its length!
  if (riverInfo.inRiverWater) {
    const channelDepth = 3.1 + Math.min(2.4, riverInfo.signedBankDist * 0.48);
    return riverInfo.waterSurfaceM - channelDepth;
  }

  const { shoreSigned, isSamal } = sampleCoastalSignedInfo(x, z);
  if (shoreSigned <= 0) {
    const offshore = -shoreSigned;
    const mouthCarve = isSamal ? 0 : sampleEstuaryMouthCarveWeight(x, z) * 1.85;
    return (
      -0.85 -
      mouthCarve -
      smoothstep(0, 6, offshore) * 3.8 -
      smoothstep(8, 85, offshore) * 22.0
    );
  }

  const { lat, lng } = worldXZToLatLng(x, z);
  const rawDem = sampleRawDemMeters(lat, lng);

  let geodeticLandM = Math.max(2.15, rawDem);
  // Subtle natural micro-relief on steep hills/ridges (> 26m) so 75m DEM cells never look faceted
  if (geodeticLandM > 26) {
    const micro = (fbm2D(x * 0.026 + 3.7, z * 0.026 - 5.1, 2) - 0.5) * 2.6;
    geodeticLandM += micro * smoothstep(26, 82, geodeticLandM);
  }

  // Smooth 2.35m coastal wharf/resort terrace bench over the first 0..14m onshore, followed by a
  // natural coastal slope ramp into inland limestone bluffs & hills
  const shoreBenchM = 2.35 * smoothstep(0, 1.35, shoreSigned);
  const hillRamp = smoothstep(2.8, 28.0, shoreSigned);
  let landHeightM = shoreBenchM + Math.max(0, geodeticLandM - 2.35) * ex * hillRamp;

  // 2. River islands & immediate riverbanks: keep river islands dry (+1.75m..+3.1m above river surface)
  //    and keep the immediate 0..9m waterline lip gently recessed below waterSurfaceM before rising
  //    smoothly onto the bank so ~78m terrain-grid cells straddling river bends never bridge across water!
  if (riverInfo.inIsland) {
    const islandCrown = 1.75 + Math.min(1.45, Math.abs(riverInfo.signedBankDist) * 0.35);
    landHeightM = riverInfo.waterSurfaceM + islandCrown;
  } else if (riverInfo.riverId && riverInfo.signedBankDist > -6.4) {
    // signedBankDist is (-6.4 .. 0) on dry land within 64m of the riverbank
    const distOnBank = -riverInfo.signedBankDist;
    const bankTargetM =
      riverInfo.waterSurfaceM - 0.65 + smoothstep(0.0, 5.8, distOnBank) * 3.15;
    const bankBlend = 1 - smoothstep(1.05, 6.4, distOnBank);
    const excessAllowance = smoothstep(1.1, 4.5, distOnBank) * 2.4;
    const clampedBankM = Math.max(
      bankTargetM,
      Math.min(landHeightM, bankTargetM + excessAllowance)
    );
    landHeightM = landHeightM * (1 - bankBlend) + clampedBankM * bankBlend;
  }

  // 3. Planar grading across Francisco Bangoy International Airport (DVO) & PAF Tactical Airbase
  if (!isSamal) {
    const dvoGrade = sampleDvoAirportGrade(x, z);
    if (dvoGrade.gradeWeight > 0) {
      const gradedM = 2.35 + Math.max(0, dvoGrade.targetElevMeters - 2.35) * ex;
      landHeightM = landHeightM * (1 - dvoGrade.gradeWeight) + gradedM * dvoGrade.gradeWeight;
    }
  }

  return landHeightM;
}

export function sampleTerrainWorldY(
  x: number,
  z: number,
  terrainExaggeration = 1.0
): number {
  return metersToWorldY(sampleTerrainHeightMeters(x, z, terrainExaggeration));
}

function buildWarpedAxis(
  stops: ReadonlyArray<{ coord: number; segs: number }>
): Float32Array {
  const out: number[] = [];
  for (let i = 0; i < stops.length - 1; i++) {
    const c0 = stops[i].coord;
    const c1 = stops[i + 1].coord;
    const n = stops[i].segs;
    for (let s = 0; s < n; s++) {
      out.push(c0 + ((c1 - c0) * s) / n);
    }
  }
  out.push(stops[stops.length - 1].coord);
  return new Float32Array(out);
}

/**
 * Shared high-resolution warped regional terrain mesh axes (457 x 379 = 173,203 vertices):
 * ~58m-75m spacing across Downtown Davao, Davao River, Sta. Ana, Lanang/DVO Airport,
 * Northern Samal, Samal West Coast, and Talikud Island!
 */
export const WARPED_TERRAIN_XS = buildWarpedAxis([
  { coord: -3950, segs: 18 },
  { coord: -2350, segs: 28 },
  { coord: -1400, segs: 88 },
  { coord: -460, segs: 124 },
  { coord: 530, segs: 124 },
  { coord: 1260, segs: 48 },
  { coord: 1750, segs: 42 },
  { coord: 2950, segs: 16 },
  { coord: 3350, segs: 0 },
]);

export const WARPED_TERRAIN_ZS = buildWarpedAxis([
  { coord: -4950, segs: 28 },
  { coord: -4450, segs: 88 },
  { coord: -3200, segs: 96 },
  { coord: -1900, segs: 24 },
  { coord: -1420, segs: 64 },
  { coord: -880, segs: 196 },
  { coord: 640, segs: 78 },
  { coord: 1600, segs: 24 },
  { coord: 2020, segs: 0 },
]);

function findAxisCell(axis: Float32Array, val: number): { idx: number; t: number } {
  const n = axis.length;
  if (val <= axis[0]) return { idx: 0, t: 0 };
  if (val >= axis[n - 1]) return { idx: n - 2, t: 1 };
  let lo = 0;
  let hi = n - 2;
  while (lo <= hi) {
    const mid = (lo + hi) >>> 1;
    const a0 = axis[mid];
    const a1 = axis[mid + 1];
    if (val < a0) {
      hi = mid - 1;
    } else if (val > a1) {
      lo = mid + 1;
    } else {
      return { idx: mid, t: (val - a0) / Math.max(1e-6, a1 - a0) };
    }
  }
  const idx = Math.max(0, Math.min(n - 2, lo));
  return {
    idx,
    t: (val - axis[idx]) / Math.max(1e-6, axis[idx + 1] - axis[idx]),
  };
}

let cachedGridExag = NaN;
let cachedGridHeights: Float64Array | null = null;

function getWarpedTerrainHeightGrid(terrainExaggeration: number): Float64Array {
  const ex = Math.max(0.5, Math.min(3.2, terrainExaggeration));
  if (cachedGridHeights && cachedGridExag === ex) {
    return cachedGridHeights;
  }
  const nx = WARPED_TERRAIN_XS.length;
  const nz = WARPED_TERRAIN_ZS.length;
  const grid = new Float64Array(nx * nz);
  for (let iz = 0; iz < nz; iz++) {
    const z = WARPED_TERRAIN_ZS[iz];
    const rowOff = iz * nx;
    for (let ix = 0; ix < nx; ix++) {
      grid[rowOff + ix] = sampleTerrainWorldY(WARPED_TERRAIN_XS[ix], z, ex);
    }
  }
  cachedGridExag = ex;
  cachedGridHeights = grid;
  return grid;
}

/**
 * Exact barycentric height (in world Y units) of the rendered `terrainGeo` triangle
 * `(a, d, b)` / `(b, d, e)` directly beneath `(x, z)`.
 * Using this for every building, tree, road, and camera collision check guarantees
 * 0.000m discrepancy between rendered terrain triangles and placed 3D objects!
 */
export function sampleRenderedTerrainWorldY(
  x: number,
  z: number,
  terrainExaggeration = 1.0
): number {
  const grid = getWarpedTerrainHeightGrid(terrainExaggeration);
  const nx = WARPED_TERRAIN_XS.length;
  const cx = findAxisCell(WARPED_TERRAIN_XS, x);
  const cz = findAxisCell(WARPED_TERRAIN_ZS, z);
  const tx = cx.t;
  const tz = cz.t;
  const row0 = cz.idx * nx;
  const row1 = (cz.idx + 1) * nx;

  const yA = grid[row0 + cx.idx];
  const yB = grid[row0 + cx.idx + 1];
  const yD = grid[row1 + cx.idx];

  // Matches createWarpedRegionalTerrainGeometry winding:
  // Tri 1: (a=[0,0], d=[0,1], b=[1,0]) when tx + tz <= 1
  // Tri 2: (b=[1,0], d=[0,1], e=[1,1]) when tx + tz > 1
  if (tx + tz <= 1.0) {
    return yA + tx * (yB - yA) + tz * (yD - yA);
  }
  const yE = grid[row1 + cx.idx + 1];
  return yE + (1 - tx) * (yD - yE) + (1 - tz) * (yB - yE);
}

export function sampleElevationAtLatLng(
  lat: number,
  lng: number,
  terrainExaggeration = 1.0
): number {
  const { x, z } = latLngToWorldXZ(lat, lng);
  return Math.max(0, Math.round(sampleTerrainHeightMeters(x, z, terrainExaggeration)));
}

export function sampleTrueGeodeticElevationAtLatLng(
  lat: number,
  lng: number
): number {
  return Math.max(0, Math.round(sampleTerrainHeightMeters(
    latLngToWorldXZ(lat, lng).x,
    latLngToWorldXZ(lat, lng).z,
    1.0
  )));
}

export function buildLocalElevationProfile(
  stops: ItineraryStop[],
  terrainExaggeration = 1.0,
  samplesCount = 32
): ElevationSample[] {
  if (stops.length < 2) return [];

  const cumKm: number[] = [0];
  let totalKm = 0;
  for (let i = 1; i < stops.length; i++) {
    const a = latLngToWorldXZ(stops[i - 1].lat, stops[i - 1].lng);
    const b = latLngToWorldXZ(stops[i].lat, stops[i].lng);
    const km = (Math.hypot(b.x - a.x, b.z - a.z) * WORLD_METERS_PER_UNIT) / 1000;
    totalKm += km;
    cumKm.push(totalKm);
  }

  const samples: ElevationSample[] = [];
  for (let s = 0; s < samplesCount; s++) {
    const frac = s / (samplesCount - 1);
    const targetKm = frac * totalKm;

    let seg = 0;
    while (seg < cumKm.length - 2 && cumKm[seg + 1] < targetKm) {
      seg++;
    }
    const segLen = Math.max(1e-6, cumKm[seg + 1] - cumKm[seg]);
    const localT = Math.max(0, Math.min(1, (targetKm - cumKm[seg]) / segLen));

    const lat = stops[seg].lat + (stops[seg + 1].lat - stops[seg].lat) * localT;
    const lng = stops[seg].lng + (stops[seg + 1].lng - stops[seg].lng) * localT;
    const elev = sampleElevationAtLatLng(lat, lng, terrainExaggeration);

    samples.push({
      distanceKm: Number(targetKm.toFixed(2)),
      elevationMeters: elev,
      lat,
      lng,
    });
  }

  return samples;
}

export interface CelestialLightingConfig {
  id: LightingPresetId;
  sunAzimuthDeg: number;
  sunElevationDeg: number;
  sunDir: [number, number, number];
  moonDir: [number, number, number];
  sunColor: string;
  sunIntensity: number;
  hemiSkyColor: string;
  hemiGroundColor: string;
  hemiIntensity: number;
  ambientColor: string;
  ambientIntensity: number;
  envIntensity: number;
  fogColor: string;
  fogDensity: number;
  exposure: number;
  skyZenith: string;
  skyMid: string;
  skyHorizon: string;
  skySunsetGlow: string;
  skyAntiSolarGlow: string;
  cloudLightColor: string;
  cloudWarmColor: string;
  cloudShadowColor: string;
  cloudCoverage: number;
  sunDiscIntensity: number;
  starIntensity: number;
  nightLightStrength: number;
  waterDeepColor: string;
  waterShallowColor: string;
}

export function directionFromAzimuthElevation(
  azimuthDeg: number,
  elevationDeg: number
): [number, number, number] {
  const az = (azimuthDeg * Math.PI) / 180;
  const el = (elevationDeg * Math.PI) / 180;
  const cosEl = Math.cos(el);
  return [Math.sin(az) * cosEl, Math.sin(el), -Math.cos(az) * cosEl];
}

export function computeCelestialLighting(
  id: LightingPresetId
): CelestialLightingConfig {
  const moonDir = directionFromAzimuthElevation(118, 42);

  switch (id) {
    case 'morning': {
      const az = 94;
      const el = 12;
      return {
        id,
        sunAzimuthDeg: az,
        sunElevationDeg: el,
        sunDir: directionFromAzimuthElevation(az, el),
        moonDir,
        sunColor: '#ffd29e',
        sunIntensity: 2.35,
        hemiSkyColor: '#8ec0ed',
        hemiGroundColor: '#544738',
        hemiIntensity: 0.9,
        ambientColor: '#7ea6cc',
        ambientIntensity: 0.3,
        envIntensity: 0.85,
        fogColor: '#d9c5b4',
        fogDensity: 0.00013,
        exposure: 1.06,
        skyZenith: '#1a4c8f',
        skyMid: '#5a90c4',
        skyHorizon: '#f2cda0',
        skySunsetGlow: '#ff9b52',
        skyAntiSolarGlow: '#7e9cc9',
        cloudLightColor: '#fff1d9',
        cloudWarmColor: '#ffb775',
        cloudShadowColor: '#7484a1',
        cloudCoverage: 0.44,
        sunDiscIntensity: 1.35,
        starIntensity: 0.0,
        nightLightStrength: 0.04,
        waterDeepColor: '#06264f',
        waterShallowColor: '#36c9be',
      };
    }

    case 'midday': {
      const az = 185;
      const el = 72;
      return {
        id,
        sunAzimuthDeg: az,
        sunElevationDeg: el,
        sunDir: directionFromAzimuthElevation(az, el),
        moonDir,
        sunColor: '#fff9ed',
        sunIntensity: 2.75,
        hemiSkyColor: '#9fd2ff',
        hemiGroundColor: '#4e5d44',
        hemiIntensity: 1.1,
        ambientColor: '#a8cef0',
        ambientIntensity: 0.36,
        envIntensity: 0.95,
        fogColor: '#b7d6ec',
        fogDensity: 0.000105,
        exposure: 1.04,
        skyZenith: '#0f51a6',
        skyMid: '#4895dc',
        skyHorizon: '#bce0f6',
        skySunsetGlow: '#fff4dc',
        skyAntiSolarGlow: '#a6d2f0',
        cloudLightColor: '#ffffff',
        cloudWarmColor: '#f0f6fc',
        cloudShadowColor: '#8aa4bf',
        cloudCoverage: 0.38,
        sunDiscIntensity: 0.85,
        starIntensity: 0.0,
        nightLightStrength: 0.0,
        waterDeepColor: '#05224a',
        waterShallowColor: '#3ad4c8',
      };
    }

    case 'afternoon': {
      const az = 250;
      const el = 34;
      return {
        id,
        sunAzimuthDeg: az,
        sunElevationDeg: el,
        sunDir: directionFromAzimuthElevation(az, el),
        moonDir,
        sunColor: '#ffe3b0',
        sunIntensity: 2.72,
        hemiSkyColor: '#7eb7ed',
        hemiGroundColor: '#4c4332',
        hemiIntensity: 0.92,
        ambientColor: '#8baac8',
        ambientIntensity: 0.26,
        envIntensity: 0.9,
        fogColor: '#cdd4d8',
        fogDensity: 0.000112,
        exposure: 1.06,
        skyZenith: '#14498f',
        skyMid: '#528ec9',
        skyHorizon: '#e8d6be',
        skySunsetGlow: '#ffb464',
        skyAntiSolarGlow: '#8ab0d6',
        cloudLightColor: '#fff6e4',
        cloudWarmColor: '#ffd199',
        cloudShadowColor: '#7286a3',
        cloudCoverage: 0.43,
        sunDiscIntensity: 1.12,
        starIntensity: 0.0,
        nightLightStrength: 0.0,
        waterDeepColor: '#05224a',
        waterShallowColor: '#30d4c6',
      };
    }

    case 'sunset': {
      const az = 268;
      const el = 5.8;
      return {
        id,
        sunAzimuthDeg: az,
        sunElevationDeg: el,
        sunDir: directionFromAzimuthElevation(az, el),
        moonDir,
        sunColor: '#ff7d30',
        sunIntensity: 2.85,
        hemiSkyColor: '#8d5b82',
        hemiGroundColor: '#362320',
        hemiIntensity: 0.72,
        ambientColor: '#5c3c52',
        ambientIntensity: 0.28,
        envIntensity: 0.48,
        fogColor: '#8c5a60',
        fogDensity: 0.000125,
        exposure: 1.08,
        skyZenith: '#131d4a',
        skyMid: '#3a3469',
        skyHorizon: '#9e5d72',
        skySunsetGlow: '#ff641c',
        skyAntiSolarGlow: '#84597c',
        cloudLightColor: '#ffda78',
        cloudWarmColor: '#ff6430',
        cloudShadowColor: '#35264c',
        cloudCoverage: 0.52,
        sunDiscIntensity: 2.25,
        starIntensity: 0.08,
        nightLightStrength: 0.36,
        waterDeepColor: '#162445',
        waterShallowColor: '#3e5268',
      };
    }

    case 'twilight': {
      const az = 268;
      const el = -2.5;
      return {
        id,
        sunAzimuthDeg: az,
        sunElevationDeg: el,
        sunDir: directionFromAzimuthElevation(az, el),
        moonDir,
        sunColor: '#c95c50',
        sunIntensity: 0.38,
        hemiSkyColor: '#283666',
        hemiGroundColor: '#12131c',
        hemiIntensity: 0.36,
        ambientColor: '#1a2442',
        ambientIntensity: 0.2,
        envIntensity: 0.16,
        fogColor: '#181e36',
        fogDensity: 0.000145,
        exposure: 1.05,
        skyZenith: '#060a1e',
        skyMid: '#18214a',
        skyHorizon: '#4e395c',
        skySunsetGlow: '#c94f3e',
        skyAntiSolarGlow: '#202b52',
        cloudLightColor: '#d97666',
        cloudWarmColor: '#823f63',
        cloudShadowColor: '#121730',
        cloudCoverage: 0.44,
        sunDiscIntensity: 0.0,
        starIntensity: 0.48,
        nightLightStrength: 0.82,
        waterDeepColor: '#091226',
        waterShallowColor: '#162945',
      };
    }

    case 'night': {
      const az = 270;
      const el = -28;
      return {
        id,
        sunAzimuthDeg: az,
        sunElevationDeg: el,
        sunDir: directionFromAzimuthElevation(az, el),
        moonDir,
        sunColor: '#5678b5',
        sunIntensity: 0.24,
        hemiSkyColor: '#132142',
        hemiGroundColor: '#09090d',
        hemiIntensity: 0.18,
        ambientColor: '#0c1428',
        ambientIntensity: 0.1,
        envIntensity: 0.06,
        fogColor: '#060b17',
        fogDensity: 0.00015,
        exposure: 1.12,
        skyZenith: '#02040c',
        skyMid: '#060d20',
        skyHorizon: '#101d38',
        skySunsetGlow: '#121f3a',
        skyAntiSolarGlow: '#0a142a',
        cloudLightColor: '#1c2b4a',
        cloudWarmColor: '#242230',
        cloudShadowColor: '#040812',
        cloudCoverage: 0.28,
        sunDiscIntensity: 0.0,
        starIntensity: 1.0,
        nightLightStrength: 1.0,
        waterDeepColor: '#030814',
        waterShallowColor: '#071426',
      };
    }
  }
}

export const LANDMARK_CATEGORY_TABS: Array<{
  id: LandmarkCategory;
  label: string;
}> = [
  { id: 'landmarks', label: 'City Landmarks' },
  { id: 'samal', label: 'Samal Island' },
  { id: 'malagos', label: 'Malagos & Uplands' },
  { id: 'tagum', label: 'Tagum & North' },
  { id: 'food', label: 'Food & Markets' },
  { id: 'nature', label: 'Parks & Views' },
];

export const DAVAO_LANDMARKS: DavaoLandmark[] = [
  {
    id: 'peoples-park-davao',
    name: "People's Park Davao",
    address: 'Palma Gil St, Poblacion District, Davao City',
    lat: 7.07039,
    lng: 125.60811,
    category: 'landmarks',
    primaryType: 'Urban Park & Durian Dome',
    rating: 4.6,
    description: 'Iconic Durian Dome pavilion surrounded by lush rainforest gardens.',
  },
  {
    id: 'san-pedro-cathedral',
    name: 'San Pedro Cathedral',
    address: 'San Pedro St, Poblacion District, Davao City',
    lat: 7.06473,
    lng: 125.60951,
    category: 'landmarks',
    primaryType: 'Historic Cathedral',
    rating: 4.7,
    description: 'Davao’s oldest church with its distinctive ark-curved roof and bell tower.',
  },
  {
    id: 'davao-city-hall',
    name: 'Davao City Hall & Rizal Park',
    address: 'San Pedro St, Poblacion District, Davao City',
    lat: 7.06435,
    lng: 125.60855,
    category: 'landmarks',
    primaryType: 'Civic Landmark',
    rating: 4.5,
    description: 'Heritage neoclassical civic hall and plaza in the historic core of Poblacion.',
  },
  {
    id: 'aeon-towers-bajada',
    name: 'Aeon Towers & Abreeza District',
    address: 'J.P. Laurel Ave, Bajada, Davao City',
    lat: 7.0908,
    lng: 125.6114,
    category: 'landmarks',
    primaryType: 'Skyline Tower District',
    rating: 4.6,
    description: 'Modern glass high-rise hub along J.P. Laurel Avenue in Bajada.',
  },
  {
    id: 'sm-lanang-premier',
    name: 'SM Lanang Premier & SMX',
    address: 'J.P. Laurel Ave, Lanang, Davao City',
    lat: 7.0987,
    lng: 125.6316,
    category: 'landmarks',
    primaryType: 'Atrium Lifestyle & Convention Complex',
    rating: 4.6,
    description: 'Curved glass Skygarden atrium, musical fountain plaza, SMX Convention Center & Park Inn skybridge.',
  },
  {
    id: 'azuela-cove-waterfront',
    name: 'Azuela Cove Waterfront & Marina',
    address: 'J.P. Laurel Ave & R. Castillo St, Lanang, Davao City',
    lat: 7.1011,
    lng: 125.6499,
    category: 'landmarks',
    primaryType: 'Seaside Esplanade & Yacht Marina',
    rating: 4.8,
    description: 'Premier waterside estate with coastal boardwalk, al-fresco dining pavilions, residences & Pakiputan Strait yacht marina.',
  },
  {
    id: 'waterfront-insular-davao',
    name: 'Waterfront Insular Hotel Davao',
    address: 'Lanang Beachfront, J.P. Laurel Ave, Davao City',
    lat: 7.1068,
    lng: 125.65038,
    category: 'landmarks',
    primaryType: 'Beachfront Heritage Resort',
    rating: 4.6,
    description: 'Iconic Leandro Locsin beachfront resort with tropical palm gardens, lagoon pool & Pakiputan Strait views.',
  },
  {
    id: 'sta-ana-wharf',
    name: 'Sta. Ana Port & Wharf',
    address: 'Santa Ana Ave, Sta. Ana, Davao City',
    lat: 7.07675,
    lng: 125.62715,
    category: 'landmarks',
    primaryType: 'Passenger Port & Promenade',
    rating: 4.4,
    description: 'Twin finger piers, PPA passenger terminal, Coast Guard station & seawall promenade facing Samal.',
  },
  {
    id: 'ramon-magsaysay-park',
    name: 'Magsaysay Park Amphitheater',
    address: 'Ramon Magsaysay Park, Poblacion, Davao City',
    lat: 7.07368,
    lng: 125.62563,
    category: 'nature',
    primaryType: 'Seaside Heritage Park & Amphitheater',
    rating: 4.6,
    description: '3-hectare bayfront park featuring the 1960 25m Ramon Magsaysay Monument, 11-Tribe Kadayawan Cultural Village & Open-Air Amphitheater.',
  },
  {
    id: 'magsaysay-durian-market',
    name: 'Magsaysay Durian Stalls',
    address: 'Leon Garcia St & M. L. Quezon Blvd, Davao City',
    lat: 7.07492,
    lng: 125.62531,
    category: 'food',
    primaryType: 'Iconic Durian & Tropical Fruit Market',
    rating: 4.7,
    description: 'Davao’s famous open-air fruit market stalls serving freshly cracked Puyat & Arancillo durian, mangosteen, pomelo, and rambutan at sidewalk tables.',
  },
  {
    id: 'davao-airport',
    name: 'Francisco Bangoy International Airport',
    address: 'Daang Maharlika Hwy, Buhangin–Sasa, Davao City',
    lat: 7.1278,
    lng: 125.6456,
    category: 'landmarks',
    primaryType: 'International Airport (DVO)',
    rating: 4.5,
    description: 'Mindanao aviation hub featuring 3,211m Runway 05/23, Malay-inspired Main Terminal, CAAP Tower & PAF Airbase.',
  },
  // Samal Island Landmarks & Connector Bridge
  {
    id: 'samal-davao-connector-bridge',
    name: 'Samal–Davao Connector Bridge (SIDC)',
    address: 'R. Castillo–Daang Maharlika (Davao) to Brgy. Limao Circumferential Rd (Samal)',
    lat: 7.10136,
    lng: 125.65693,
    category: 'samal',
    primaryType: 'Extradosed Strait Bridge',
    rating: 4.9,
    description: '4-lane extradosed bridge spanning Pakiputan Strait with 275m navigation span, 75m pylons & Limao Roundabout.',
  },
  {
    id: 'samal-sasa-ferry',
    name: 'Sasa Barge & Samal Ferry Crossing',
    address: 'Km 11 Sasa Wharf, Davao City',
    lat: 7.1165,
    lng: 125.658,
    category: 'samal',
    primaryType: 'Ferry Terminal',
    rating: 4.3,
    description: 'Bustling strait crossing connecting Davao mainland to Babak, Samal.',
  },
  {
    id: 'paradise-island-samal',
    name: 'Paradise Island Park & Beach Resort',
    address: 'Caliclic, Babak, Island Garden City of Samal',
    lat: 7.1058,
    lng: 125.6648,
    category: 'samal',
    primaryType: 'White-Sand Beach Resort',
    rating: 4.6,
    description: 'Crystal turquoise shallows and palm-lined shore facing Davao skyline.',
  },
  {
    id: 'babak-samal-port',
    name: 'Babak Wharf & Poblacion, Samal',
    address: 'Villarica, Babak District, Island Garden City of Samal',
    lat: 7.1341,
    lng: 125.686,
    category: 'samal',
    primaryType: 'Island Harbor & Town Center',
    rating: 4.4,
    description: 'Bustling northern Samal port and commercial district facing Davao.',
  },
  {
    id: 'penaplata-samal-civic',
    name: 'IGACOS City Hall & Peñaplata Plaza',
    address: 'New City Hall Rd, Peñaplata, Island Garden City of Samal',
    lat: 7.0729,
    lng: 125.7095,
    category: 'samal',
    primaryType: 'Island Civic Center',
    rating: 4.5,
    description: 'Central Samal plateau civic hub along the Samal Circumferential Road.',
  },
  {
    id: 'costa-marina-samal',
    name: 'Costa Marina Beach Resort',
    address: 'Brgy. Limao, Babak, Island Garden City of Samal',
    lat: 7.09773,
    lng: 125.66455,
    category: 'samal',
    primaryType: 'Coastal Resort',
    rating: 4.5,
    description: 'Scenic cove with panoramic western sunset views across Davao City.',
  },
  {
    id: 'monfort-bat-sanctuary',
    name: 'Monfort Bat Cave Sanctuary',
    address: 'Brgy. Tambo, Babak, Island Garden City of Samal',
    lat: 7.16536,
    lng: 125.69274,
    category: 'samal',
    primaryType: 'Wildlife Sanctuary',
    rating: 4.5,
    description: 'Lush northern Samal limestone ridge housing millions of fruit bats.',
  },
  {
    id: 'pearl-farm-samal',
    name: 'Pearl Farm Beach Resort',
    address: 'Brgy. Aundanao, Kaputian, Island Garden City of Samal',
    lat: 7.0071,
    lng: 125.72686,
    category: 'samal',
    primaryType: 'Luxury Island Cove',
    rating: 4.8,
    description: 'Stilt villas over emerald coral lagoons on Samal’s southern shore.',
  },
  {
    id: 'kaputian-beach-samal',
    name: 'Kaputian Beach Park, Samal',
    address: 'Poblacion Kaputian, Island Garden City of Samal',
    lat: 6.9655,
    lng: 125.7258,
    category: 'samal',
    primaryType: 'Southern Island Beachfront',
    rating: 4.6,
    description: 'Powdery white coral sand at Samal’s southern tip facing Talikud Island.',
  },
  {
    id: 'talikud-island-sanctuary',
    name: 'Talikud Island & Coral Sanctuary',
    address: 'Sta. Cruz, Kaputian District, Island Garden City of Samal',
    lat: 6.9385,
    lng: 125.6965,
    category: 'samal',
    primaryType: 'Marine Sanctuary Island',
    rating: 4.7,
    description: 'Pristine coral gardens, white-sand coves, and turquoise strait south of Samal.',
  },
  {
    id: 'holiday-oceanview-north-samal',
    name: 'Holiday OceanView & North Samal Resorts',
    address: 'Brgy. Camudmud – San Agustin Coast, North Samal',
    lat: 7.1755,
    lng: 125.6948,
    category: 'samal',
    primaryType: 'Northern Samal Marina & Resorts',
    rating: 4.6,
    description: 'Yacht marina, hillside villas, Cavanico Il Mare, Ilihan & San Agustin coral coves across Northern Samal.',
  },
  {
    id: 'canibad-north-samal',
    name: 'Canibad Secret Paradise Cove, Samal',
    address: 'Aundanao–Canibad Rd, San Isidro, North Samal',
    lat: 7.1695,
    lng: 125.7413,
    category: 'samal',
    primaryType: 'Eastern Limestone Cove',
    rating: 4.7,
    description: 'Dramatic northeast Samal karst bluffs, coconut groves, and sapphire waters.',
  },
  // Malagos, Calinan & Mintal Upland Landmarks
  {
    id: 'malagos-garden-resort',
    name: 'Malagos Garden Resort & Chocolate Museum',
    address: 'Calinan–Baguio–Cadalian Rd, Malagos, Davao City',
    lat: 7.19101,
    lng: 125.42738,
    category: 'malagos',
    primaryType: 'Botanical Resort & Cacao Estate',
    rating: 4.7,
    description: 'Award-winning tree-to-bar chocolate museum, butterfly dome & highland gardens.',
  },
  {
    id: 'philippine-eagle-center',
    name: 'Philippine Eagle Center (Malagos)',
    address: 'Malagos Watershed, Baguio District, Davao City',
    lat: 7.1849,
    lng: 125.4153,
    category: 'malagos',
    primaryType: 'Rainforest Conservation Sanctuary',
    rating: 4.8,
    description: 'Lush dipterocarp rainforest canopy sanctuary protecting the Philippine Eagle.',
  },
  {
    id: 'malagos-cacao-orchards',
    name: 'Malagos Cacao & Durian Highlands',
    address: 'Brgy. Malagos Proper, Baguio District, Davao City',
    lat: 7.1898,
    lng: 125.4324,
    category: 'malagos',
    primaryType: 'Highland Agricultural Village',
    rating: 4.6,
    description: 'Cool volcanic upland orchards of heirloom cacao, durian, mangosteen & lanzones.',
  },
  {
    id: 'davao-bamboo-sanctuary',
    name: 'Davao Bamboo Sanctuary & Ecological Park',
    address: 'Purok 5 Brgy. Malagos, Baguio District, Davao City',
    lat: 7.1785,
    lng: 125.4358,
    category: 'malagos',
    primaryType: 'Ecological Bamboo Park',
    rating: 4.6,
    description: 'Serene highland bamboo groves and botanical trails in Malagos.',
  },
  {
    id: 'calinan-town-proper',
    name: 'Calinan Town Center & Fruit Hub',
    address: 'Davao–Bukidnon Hwy, Calinan District, Davao City',
    lat: 7.1902,
    lng: 125.4525,
    category: 'malagos',
    primaryType: 'Upland Commercial Gateway',
    rating: 4.5,
    description: 'Bustling agricultural crossroads linking downtown Davao to Malagos.',
  },
  {
    id: 'mintal-heritage-district',
    name: 'Mintal Heritage District',
    address: 'Davao–Bukidnon Hwy, Mintal, Tugbok, Davao City',
    lat: 7.0908,
    lng: 125.5042,
    category: 'malagos',
    primaryType: 'Historic Foothill Town',
    rating: 4.4,
    description: 'Tree-lined university and heritage town along the route toward Calinan.',
  },
  // Food & Markets
  {
    id: 'roxas-night-market',
    name: 'Roxas Avenue Night Market',
    address: 'Roxas Ave, Poblacion District, Davao City',
    lat: 7.0714,
    lng: 125.6134,
    category: 'food',
    primaryType: 'Street Food Boulevard',
    rating: 4.6,
    description: 'Vibrant evening boulevard famed for grilled seafood, durian & street food.',
  },
  {
    id: 'bankerohan-public-market',
    name: 'Bankerohan Fruit & Public Market',
    address: 'Marfori St, Bankerohan, Davao City',
    lat: 7.0685,
    lng: 125.6018,
    category: 'food',
    primaryType: 'Heritage Fruit Market',
    rating: 4.5,
    description: 'Davao’s riverside culinary heart overflowing with durian, pomelo & mangosteen.',
  },
  {
    id: 'matina-town-square',
    name: 'Matina Town Square (MTS)',
    address: 'McArthur Hwy, Matina, Davao City',
    lat: 7.0616,
    lng: 125.5955,
    category: 'food',
    primaryType: 'Dining & Live Music Hub',
    rating: 4.5,
    description: 'Open-air courtyard of local restaurants, coffee shops, and evening acoustics.',
  },
  {
    id: 'torres-street-dining',
    name: 'F. Torres Street Dining Row',
    address: 'F. Torres St, Obrero, Davao City',
    lat: 7.0815,
    lng: 125.6142,
    category: 'food',
    primaryType: 'Culinary District',
    rating: 4.5,
    description: 'Tree-lined avenue of artisanal cafés, seafood grills, and Davao bistros.',
  },
  // Parks & Views
  {
    id: 'jacks-ridge-overlook',
    name: "Jack's Ridge Resort & Viewpoint",
    address: 'Shrine Hills Rd, Matina, Davao City',
    lat: 7.06626,
    lng: 125.58217,
    category: 'nature',
    primaryType: 'Hilltop City Overlook',
    rating: 4.6,
    description: 'Elevated hillside terrace with sweeping panoramas of Davao Gulf & Samal.',
  },
  {
    id: 'davao-crocodile-park',
    name: 'Davao Riverfront & Crocodile Park',
    address: 'Riverfront Corporate City, Maa, Davao City',
    lat: 7.09721,
    lng: 125.59898,
    category: 'nature',
    primaryType: 'Riverfront Wildlife Park',
    rating: 4.5,
    description: 'Scenic bend along the Davao River framed by green foothills.',
  },
  {
    id: 'davao-coastal-road-esplanade',
    name: 'Davao Coastal Road Esplanade',
    address: 'Bucana – Ecoland Coastal Blvd, Davao City',
    lat: 7.0492,
    lng: 125.6022,
    category: 'nature',
    primaryType: 'Waterfront Esplanade',
    rating: 4.7,
    description: 'Broad oceanfront promenade with unobstructed sunset & gulf views.',
  },
  {
    id: 'times-beach-rotunda-esplanade',
    name: 'Times Beach Rotunda & Coastal Esplanade',
    address: 'Davao City Coastal Rd & Times Beach Rd, Matina Aplaya, Davao City',
    lat: 7.0432,
    lng: 125.592,
    category: 'nature',
    primaryType: 'Waterfront Roundabout & Park',
    rating: 4.7,
    description: 'Landscaped coastal roundabout, seaside seawall promenade, shade pavilions, and sunset bike esplanade.',
  },
  {
    id: 'bogsers-times-beach-seafood',
    name: 'Bogsers & Times Beach Seafood Strip',
    address: 'Times Beach Rd, Matina Aplaya, Davao City',
    lat: 7.04328,
    lng: 125.59066,
    category: 'food',
    primaryType: 'Dampa Seafood Dining Row',
    rating: 4.6,
    description: 'Classic Davao coastal paluto & grilled tuna panga dining strip just off Times Beach Rotunda.',
  },
  // Northern Corridor: Bunawan, Lasang, Panabo City, Carmen, Banana Beach & Tagum City ("Palm City of the South")
  {
    id: 'lasang-bunawan-gateway',
    name: 'Lasang River & Bunawan Northern Gateway',
    address: 'Daang Maharlika Hwy, Bunawan–Lasang, Davao City',
    lat: 7.2565,
    lng: 125.6695,
    category: 'tagum',
    primaryType: 'River Crossing & Coastal Gateway',
    rating: 4.5,
    description: 'Northern Davao City boundary crossing over the Lasang River leading into Davao del Norte.',
  },
  {
    id: 'panabo-wharf-cagangohan',
    name: 'Panabo Coastal Wharf & Cagangohan Shore',
    address: 'Brgy. Cagangohan–J.P. Laurel Coast, Panabo City',
    lat: 7.2945,
    lng: 125.6985,
    category: 'tagum',
    primaryType: 'Banana Export Port & Bayfront',
    rating: 4.5,
    description: 'Busy Davao Gulf maritime terminal exporting Cavendish bananas facing northern Samal Island.',
  },
  {
    id: 'panabo-city-hall-park',
    name: 'Panabo City Hall & Freedom Park',
    address: 'Daang Maharlika (Davao–Agusan Hwy), Poblacion, Panabo City',
    lat: 7.305,
    lng: 125.6845,
    category: 'tagum',
    primaryType: 'Civic Plaza & Municipal Park',
    rating: 4.6,
    description: 'Civic heart of the Banana Capital of the Philippines along the Davao–Agusan National Highway.',
  },
  {
    id: 'carmen-isis-tuganay',
    name: 'Carmen Municipal Plaza & Tuganay River',
    address: 'Daang Maharlika Hwy, Isis, Carmen, Davao del Norte',
    lat: 7.3592,
    lng: 125.7062,
    category: 'tagum',
    primaryType: 'Town Plaza & Tied-Arch River Bridge',
    rating: 4.5,
    description: 'Crossroads town of Carmen spanned by the Tuganay River bridge along the highway to Tagum.',
  },
  {
    id: 'banana-beach-hijo-pier',
    name: 'Banana Beach & Hijo Plantation Pier',
    address: 'Hijo Resources Estate, Brgy. Madaum, Tagum City',
    lat: 7.3672,
    lng: 125.8148,
    category: 'tagum',
    primaryType: 'Plantation Eco-Resort & Bay Pier',
    rating: 4.7,
    description: 'Scenic Hijo Bay beachfront resort, coconut-lined plantation boardwalk, and coastal pier.',
  },
  {
    id: 'madaum-river-estuary',
    name: 'Madaum River Estuary & Mangrove Coast',
    address: 'Brgy. Madaum, Hijo Bay, Tagum City',
    lat: 7.3765,
    lng: 125.8095,
    category: 'tagum',
    primaryType: 'Estuary & Coastal Mangroves',
    rating: 4.6,
    description: 'Lush mangrove-lined river mouth where the Madaum and Hijo rivers meet the head of Davao Gulf.',
  },
  {
    id: 'tagum-christ-the-king',
    name: 'Christ the King Cathedral & Giant Rosary',
    address: 'Gonzales Ave, Magugpo South, Tagum City',
    lat: 7.4418,
    lng: 125.8082,
    category: 'tagum',
    primaryType: 'Cathedral & Pilgrimage Park',
    rating: 4.8,
    description: 'Grand cathedral complex famed for the monumental wooden Giant Rosary and landscaped grounds.',
  },
  {
    id: 'tagum-freedom-park-rotary',
    name: 'Tagum Cultural Center & Rotary Park',
    address: 'Rizal St & Osmeña St, Magugpo Poblacion, Tagum City',
    lat: 7.4456,
    lng: 125.8076,
    category: 'tagum',
    primaryType: 'Downtown Plaza & Night Market Hub',
    rating: 4.7,
    description: 'Vibrant downtown Tagum cultural plaza, shaded promenade, and evening street-food gathering spot.',
  },
  {
    id: 'tagum-national-flyover',
    name: 'Tagum National Highway Flyover',
    address: 'Daang Maharlika & Pioneer Ave, Magugpo Poblacion, Tagum City',
    lat: 7.44865,
    lng: 125.81072,
    category: 'tagum',
    primaryType: 'Urban Viaduct & Palm Boulevard',
    rating: 4.6,
    description: 'Signature elevated highway viaduct spanning downtown Tagum along its Royal Palm-lined boulevard.',
  },
  {
    id: 'tagum-new-city-hall',
    name: 'New Tagum City Hall & Atrium',
    address: 'JV Ayala Ave, Brgy. Apokon, Tagum City',
    lat: 7.44841,
    lng: 125.80407,
    category: 'tagum',
    primaryType: 'Modern Civic Government Complex',
    rating: 4.8,
    description: 'Monumental modern civic hall, grand ceremonial staircase, and palm-lined civic plaza.',
  },
  {
    id: 'davao-del-norte-capitol',
    name: 'Davao del Norte Provincial Capitol & Sports Complex',
    address: 'Mankilam Government Center, Tagum City',
    lat: 7.4562,
    lng: 125.7928,
    category: 'tagum',
    primaryType: 'Provincial Capitol & Athletic Oval',
    rating: 4.8,
    description: 'Neoclassical-modern provincial capitol dome and international-standard track and stadium complex.',
  },
  {
    id: 'tagum-botanical-nabintad',
    name: 'Tagum Botanical Park & San Agustin Ridge',
    address: 'Brgy. San Agustin, Tagum City',
    lat: 7.4695,
    lng: 125.8215,
    category: 'tagum',
    primaryType: 'Botanical Forest Park',
    rating: 4.7,
    description: 'Lush hilltop botanical sanctuary and tropical tree arboretum overlooking northern Tagum City.',
  },
];

export function landmarkToItineraryStop(
  landmark: DavaoLandmark,
  terrainExaggeration = 1.0
): ItineraryStop {
  return {
    id: `${landmark.id}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    placeId: landmark.id,
    name: landmark.name,
    address: landmark.address,
    lat: landmark.lat,
    lng: landmark.lng,
    elevationMeters: sampleElevationAtLatLng(
      landmark.lat,
      landmark.lng,
      terrainExaggeration
    ),
    primaryType: landmark.primaryType,
    rating: landmark.rating,
  };
}
