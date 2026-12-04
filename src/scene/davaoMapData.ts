import buildingsRaw from './data/davaoBuildings.json';
import roadsRaw from './data/davaoRoads.json';
import parksWaterRaw from './data/davaoParksWater.json';
import labelsRaw from './data/davaoLabels.json';
import overturePackedRaw from './data/overtureDavaoPacked.json';
import overtureNorthTagumRaw from './data/overtureNorthTagumPacked.json';
import type { MapLabelCategory } from '../types/explorer';
import type {
  RealBuildingFootprint,
  RealParkPolygon,
  RealRoadSegment,
} from './realGeometry';
import type { WorldMapLabelEntry } from './labelProjection';
import {
  DAVAO_LANDMARKS,
  latLngToWorldXZ,
  samalIslandMask,
  sampleRenderedTerrainWorldY,
  worldXZToLatLng,
} from './davaoGeo';
import {
  DAVAO_COASTAL_STA_ANA_ROADS,
  SUPPLEMENT_DATA,
  distanceToDvoRunwayCenterline,
  isInsideAnyRiverWater,
  isInsideDvoAerodrome,
} from './hydrologyAndCoast';
import { SAMAL_AND_DAVAO_POIS } from './samalAndDavaoPois';
import { EXPLORATION_AREAS } from './explorationAreas';
import { evaluateSidcMainDeckY } from './sidcBridge';
import { isReplacedByMagsaysayComplex } from './magsaysayPark';
import {
  createRoadClearanceIndex,
  isFootprintEncroachingRoad,
  sanitizeRotundaAndApproachRoads,
} from './timesBeachEsplanade';

interface RawLabelItem {
  id: string;
  name: string;
  category: MapLabelCategory;
  subType?: string;
  lat: number;
  lng: number;
  x: number;
  z: number;
  priority: number;
}

interface ParksWaterDataset {
  parks: RealParkPolygon[];
  rivers: Array<{ n: string; p: Array<[number, number]> }>;
  water: Array<{ p: Array<[number, number]> }>;
  treeRows?: Array<Array<[number, number]>>;
}

const PARKS_WATER = parksWaterRaw as unknown as ParksWaterDataset;

const OVERTURE_LABEL_DATA = overturePackedRaw as unknown as {
  complexBuildings?: RealBuildingFootprint[];
  extraRoads?: RealRoadSegment[];
};

const OVERTURE_NORTH_TAGUM_DATA = overtureNorthTagumRaw as unknown as {
  complexBuildings?: RealBuildingFootprint[];
  roads?: RealRoadSegment[];
  parks?: RealParkPolygon[];
  treeRows?: Array<Array<[number, number]>>;
  pois?: Array<{
    name: string;
    lat: number;
    lng: number;
    category: MapLabelCategory;
    priority: number;
  }>;
};

const NORTH_TAGUM_ARTERIAL_ROADS: RealRoadSegment[] = (
  OVERTURE_NORTH_TAGUM_DATA.roads ?? []
).filter(
  (r) => r.t === 'trunk' || r.t === 'primary' || r.t === 'secondary'
);

export const REAL_DAVAO_BUILDINGS =
  buildingsRaw as unknown as RealBuildingFootprint[];

export const REAL_DAVAO_ROADS = roadsRaw as unknown as RealRoadSegment[];

export const REAL_DAVAO_PARKS: RealParkPolygon[] = [
  ...(PARKS_WATER.parks ?? []),
  ...(OVERTURE_NORTH_TAGUM_DATA.parks ?? []),
];

export const REAL_DAVAO_RIVERS = PARKS_WATER.rivers ?? [];

export const REAL_DAVAO_WATER_POLYS = PARKS_WATER.water ?? [];

export const REAL_DAVAO_TREE_ROWS: Array<Array<[number, number]>> = [
  ...(PARKS_WATER.treeRows ?? []),
  ...(OVERTURE_NORTH_TAGUM_DATA.treeRows ?? []),
];

/**
 * Complete real OpenStreetMap & Overture road network across Davao City, Sta. Ana Coastal Road,
 * Lanang beachfront resort lanes, Northern Samal, Samal Island, Talikud & Panabo–Carmen–Tagum —
 * with polygonal roundabout chords & Y-splitters sanitized at Times Beach, Roxas, and Limao!
 */
export const ALL_REAL_ROADS: RealRoadSegment[] = sanitizeRotundaAndApproachRoads([
  ...REAL_DAVAO_ROADS,
  ...SUPPLEMENT_DATA.roads,
  ...(DAVAO_COASTAL_STA_ANA_ROADS as unknown as RealRoadSegment[]),
  ...NORTH_TAGUM_ARTERIAL_ROADS,
]);

export const GLOBAL_ROAD_CLEARANCE_INDEX =
  createRoadClearanceIndex(ALL_REAL_ROADS);

/**
 * Returns true if (cx, cz) lies inside one of Davao City's genuine mid/high-rise commercial
 * & condominium cores (Poblacion CBD, Bajada/Abreeza, Lanang/Damosa/Azuela/Dusit, or Matina IT Park).
 */
function isInGenuineHighRiseCore(cx: number, cz: number): boolean {
  // Poblacion / C.M. Recto / Marco Polo / Ateneo / Quirino
  if (cx >= -165 && cx <= 125 && cz >= -135 && cz <= 175) return true;
  // Bajada / Abreeza / Aeon Towers / Pryce Business Park
  if (cx >= -95 && cx <= 145 && cz >= -268 && cz <= -115) return true;
  // Lanang / Damosa / SM Lanang / Azuela Cove / Dusit (strictly outside DVO Runway OLS!)
  if (
    cx >= 135 &&
    cx <= 468 &&
    cz >= -428 &&
    cz <= -215 &&
    distanceToDvoRunwayCenterline(cx, cz) > 46
  ) {
    return true;
  }
  // Matina IT Park / Ecoland / Verdon Parc / One Oasis
  if (cx >= -255 && cx <= -85 && cz >= 115 && cz <= 255) return true;
  // Downtown Tagum City & Downtown Panabo City commercial centers
  if (cx >= 2020 && cx <= 2280 && cz >= -4280 && cz <= -4020) return true;
  if (cx >= 640 && cx <= 830 && cz >= -2710 && cz <= -2520) return true;
  return false;
}

function sanitizeRealBuildingList(
  sources: ReadonlyArray<ReadonlyArray<RealBuildingFootprint>>
): RealBuildingFootprint[] {
  const out: RealBuildingFootprint[] = [];

  for (let sIdx = 0; sIdx < sources.length; sIdx++) {
    const list = sources[sIdx];
    for (let i = 0; i < list.length; i++) {
      const b = list[i];
      const ring = b.p;
      if (!ring || ring.length < 3) continue;

      let cx = 0;
      let cz = 0;
      for (let j = 0; j < ring.length; j++) {
        cx += ring[j][0];
        cz += ring[j][1];
      }
      cx /= ring.length;
      cz /= ring.length;

      // 1. Exclude buildings inside DVO Airport / PAF Base (rendered 1:1 by dvoAirport.ts)
      if (isInsideDvoAerodrome(cx, cz, 2.0)) continue;

      // 2. Exclude Waterfront Insular Hotel Davao's internal grounds (rendered 1:1 by LANDMARK_COMPOUND_BUILDINGS)
      if (cx >= 411.8 && cx <= 433.6 && cz >= -377.6 && cz <= -356.4) continue;

      // 2a. Exclude stray footprints inside Sta. Ana Port's concrete quay east of Coastal Road
      if (cx >= 154.6 && cx <= 167.5 && cz >= -68.0 && cz <= -29.8) continue;

      // 2b. Exclude generic OSM boxes inside Ramon Magsaysay Park, Durian Market & Chinatown Unity Arch
      if (isReplacedByMagsaysayComplex(b)) continue;

      // 2c. Exclude footprints encroaching on roadways, roundabouts, or Times Beach Esplanade / Bogsers strip
      if (isFootprintEncroachingRoad(b, GLOBAL_ROAD_CLEARANCE_INDEX)) continue;

      // 3. Exclude buildings submerged inside real river water channels
      if (isInsideAnyRiverWater(cx, cz, -0.1)) continue;
      let riverVerts = 0;
      for (let j = 0; j < ring.length; j++) {
        if (isInsideAnyRiverWater(ring[j][0], ring[j][1], -0.22)) {
          riverVerts++;
        }
      }
      if (riverVerts * 2 >= ring.length) continue;

      // 4. City-wide site & Obstacle Limitation Surface (OLS) height audit:
      //    Eliminate bogus unnamed tall glass towers next to DVO Airport or in low-rise barangays
      let h = b.h ?? 0.65;
      let s = b.s;
      const rwyDist = distanceToDvoRunwayCenterline(cx, cz);
      if (rwyDist < 48 && h > 1.25) {
        h = Math.min(h, 0.92);
        if (s === 'g') s = 'c';
      } else if (!b.n && h > 2.25 && !isInGenuineHighRiseCore(cx, cz)) {
        h = Math.min(h, 1.05);
        if (s === 'g') s = 'c';
      }

      if (h !== b.h || s !== b.s) {
        out.push({ ...b, h, s });
      } else {
        out.push(b);
      }
    }
  }

  return out;
}

/**
 * Complete deduplicated & audited real OpenStreetMap building dataset across Davao City,
 * Lanang/Sasa/Panacan, City Hall & relation multipolygons, Northern Samal, Samal Island & Talikud!
 */
export const ALL_REAL_BUILDINGS: RealBuildingFootprint[] =
  sanitizeRealBuildingList([REAL_DAVAO_BUILDINGS, SUPPLEMENT_DATA.buildings]);

const RAW_LABELS = labelsRaw as unknown as {
  landmarks?: RawLabelItem[];
  parks?: RawLabelItem[];
  businesses?: RawLabelItem[];
  dining?: RawLabelItem[];
  streets?: RawLabelItem[];
  districts?: RawLabelItem[];
};

const DISTRICT_OVERVIEWS: Array<{
  id: string;
  name: string;
  lat: number;
  lng: number;
  extraY: number;
  priority: number;
}> = [
  { id: 'dist-poblacion', name: 'POBLACION · DAVAO CBD', lat: 7.0715, lng: 125.6128, extraY: 9, priority: 10 },
  { id: 'dist-sta-ana', name: 'STA. ANA · AGDAO', lat: 7.0815, lng: 125.6315, extraY: 8, priority: 8.9 },
  { id: 'dist-bajada', name: 'BAJADA · ABREEZA', lat: 7.0905, lng: 125.6125, extraY: 10, priority: 9.5 },
  { id: 'dist-obrero', name: 'OBRERO · TORRES', lat: 7.082, lng: 125.616, extraY: 8, priority: 8.6 },
  { id: 'dist-lanang', name: 'LANANG WATERFRONT', lat: 7.101, lng: 125.633, extraY: 9, priority: 9.2 },
  { id: 'dist-sasa', name: 'SASA · DVO AIRPORT', lat: 7.1255, lng: 125.6485, extraY: 9, priority: 9.2 },
  { id: 'dist-panacan', name: 'PANACAN · TIBUNGCO', lat: 7.162, lng: 125.654, extraY: 8, priority: 8.7 },
  { id: 'dist-buhangin', name: 'BUHANGIN · MAA HILLS', lat: 7.098, lng: 125.586, extraY: 9, priority: 8.9 },
  { id: 'dist-shrine-hills', name: 'SHRINE HILLS · 130M', lat: 7.0655, lng: 125.5785, extraY: 8, priority: 9.4 },
  { id: 'dist-matina', name: 'MATINA · ECOLAND', lat: 7.055, lng: 125.595, extraY: 8, priority: 9.0 },
  { id: 'dist-talomo', name: 'TALOMO · BAGO APLAYA', lat: 7.0435, lng: 125.5735, extraY: 8, priority: 9.1 },
  { id: 'dist-toril', name: 'DUMOY · TORIL', lat: 7.0185, lng: 125.5025, extraY: 8, priority: 8.9 },
  { id: 'dist-coastal', name: 'DAVAO COASTAL BYPASS', lat: 7.049, lng: 125.598, extraY: 7, priority: 9.4 },
  { id: 'dist-mintal', name: 'MINTAL · TUGBOK', lat: 7.092, lng: 125.505, extraY: 9, priority: 8.8 },
  { id: 'dist-calinan', name: 'CALINAN TOWN', lat: 7.1902, lng: 125.4525, extraY: 10, priority: 9.5 },
  { id: 'dist-malagos', name: 'MALAGOS HIGHLANDS', lat: 7.1898, lng: 125.4305, extraY: 12, priority: 9.9 },
  { id: 'dist-strait', name: 'PAKIPUTAN STRAIT', lat: 7.092, lng: 125.656, extraY: 8, priority: 9.6 },
  { id: 'dist-samal', name: 'SAMAL ISLAND', lat: 7.085, lng: 125.714, extraY: 18, priority: 10 },
  { id: 'dist-north-samal', name: 'SAN AGUSTIN · NORTH SAMAL', lat: 7.1825, lng: 125.7045, extraY: 10, priority: 9.5 },
  { id: 'dist-puting-bato', name: 'MT. PUTING BATO · 499M', lat: 7.065, lng: 125.7685, extraY: 10, priority: 9.6 },
  { id: 'dist-babak', name: 'BABAK · VILLARICA', lat: 7.1355, lng: 125.6875, extraY: 9, priority: 9.6 },
  { id: 'dist-san-isidro', name: 'SAN ISIDRO · CANIBAD', lat: 7.1645, lng: 125.7445, extraY: 9, priority: 9.2 },
  { id: 'dist-penaplata', name: 'PEÑAPLATA · SAMAL', lat: 7.0729, lng: 125.7095, extraY: 10, priority: 9.3 },
  { id: 'dist-kaputian', name: 'KAPUTIAN · SOUTH SAMAL', lat: 6.9735, lng: 125.7215, extraY: 9, priority: 9.2 },
  { id: 'dist-talikud', name: 'TALIKUD ISLAND · 91M', lat: 6.9355, lng: 125.6945, extraY: 9, priority: 9.2 },
  { id: 'dist-apo', name: 'MOUNT APO · 2,954M', lat: 6.9875, lng: 125.271, extraY: 14, priority: 10.1 },
  { id: 'dist-lasang', name: 'LASANG · BUNAWAN', lat: 7.238, lng: 125.662, extraY: 9, priority: 9.1 },
  { id: 'dist-panabo', name: 'PANABO CITY', lat: 7.308, lng: 125.684, extraY: 11, priority: 9.8 },
  { id: 'dist-carmen', name: 'CARMEN · TUGANAY', lat: 7.362, lng: 125.706, extraY: 10, priority: 9.4 },
  { id: 'dist-madaum', name: 'MADAUM · BANANA BEACH', lat: 7.368, lng: 125.812, extraY: 9, priority: 9.5 },
  { id: 'dist-tagum', name: 'TAGUM CITY · PALM CITY', lat: 7.4475, lng: 125.8045, extraY: 13, priority: 10.0 },
];

const RESORT_NAME_REGEX =
  /\b(resort|resorts|hotel|inn|lodge|villa|villas|transient|rest\s*house|beach\s*club|glamping|pearl\s*farm|paradise\s*island|costa\s*marina|chema|marco\s*polo|dusit|seda\s*abreeza|park\s*inn|waterfront\s*insular|malagos\s*garden\s*resort|oceanview|cavanico|secdea|kembali|ilihan|la\s*concha)\b/i;

function classifyCuratedLandmarkCategory(
  category: string,
  name: string
): MapLabelCategory {
  if (RESORT_NAME_REGEX.test(name)) return 'resort';
  if (category === 'food') return 'dining';
  if (category === 'shopping') return 'business';
  if (category === 'nature') return 'park';
  if (category === 'samal') {
    if (/wharf|port|ferry|bridge|connector|civic|hall|peñaplata|penaplata|sanctuary/i.test(name)) {
      return 'landmark';
    }
    return /beach|cove|island/i.test(name) ? 'park' : 'resort';
  }
  if (category === 'malagos') {
    return /town center|mintal|eagle/i.test(name) ? 'landmark' : 'park';
  }
  return 'landmark';
}

function classifyNamedFootprintCategory(
  name: string,
  style?: RealBuildingFootprint['s']
): MapLabelCategory {
  if (RESORT_NAME_REGEX.test(name)) return 'resort';
  if (/\b(cafe|café|coffee|restaurant|grill|lechon|bbq|barbecue|bistro|bakery|bakeshop|eatery|diner|kitchen|seafood|pizza|burger|ramen|tea)\b/i.test(name)) {
    return 'dining';
  }
  if (/\b(park|garden|plaza|baywalk|esplanade|sanctuary|ecological|playground|court)\b/i.test(name)) {
    return 'park';
  }
  if (
    /\b(cathedral|church|chapel|mosque|parish|city hall|capitol|barangay hall|hospital|medical center|school|university|college|academy|wharf|port|ferry|airport|terminal|museum|police|fire station)\b/i.test(
      name
    )
  ) {
    return 'landmark';
  }
  if (style === 'h') return 'resort';
  return 'business';
}

/**
 * Builds the unified 7-category world-space label catalog covering Davao City,
 * Samal & Talikud Islands (San Agustin, Camudmud, Cogon, Canibad, Babak, Villarica,
 * Tambo, Caliclic, Peñaplata, Kaputian), South Coast, and Calinan–Malagos.
 */
export function buildWorldMapLabelCatalog(
  exaggeration = 1.0
): WorldMapLabelEntry[] {
  const entries: WorldMapLabelEntry[] = [];
  const placedSpatial: Array<{
    stem: string;
    exact: string;
    x: number;
    z: number;
    category: MapLabelCategory;
  }> = [];

  const exactNorm = (name: string) =>
    name.toLowerCase().replace(/[^a-z0-9]/g, '');

  const canonicalStem = (name: string) => {
    const normalized = name
      .toLowerCase()
      .replace(/cabanico/g, 'cavanico')
      .replace(/\bsta\.?\s+ana\b/g, 'santa ana')
      .replace(/&/g, ' and ');
    const stripped = normalized
      .replace(
        /\b(the|of|in|at|and|by|davao|samal|igacos|island|city|district|proper|poblacion|hotel|resort|resorts|beach|park|cove|cave|sanctuary|recreation|area|reception|center|centre|garden|place|residence|residences|wharf|port|pier|magsaysay|passenger|terminal)\b/g,
        ' '
      )
      .replace(/[^a-z0-9]/g, '');
    return stripped.length >= 4 ? stripped : exactNorm(normalized);
  };

  const isSpatialDuplicate = (
    name: string,
    x: number,
    z: number,
    category: MapLabelCategory
  ): boolean => {
    const ex = exactNorm(name);
    const stem = canonicalStem(name);
    const radius = category === 'district' ? 85 : 38;
    for (let i = 0; i < placedSpatial.length; i++) {
      const p = placedSpatial[i];
      if ((category === 'district') !== (p.category === 'district')) continue;
      const d = Math.hypot(x - p.x, z - p.z);
      if (d > radius) continue;
      if (ex === p.exact || stem === p.stem) return true;
      if (
        d <= 36 &&
        stem.length >= 6 &&
        p.stem.length >= 6 &&
        (stem.includes(p.stem) || p.stem.includes(stem))
      ) {
        return true;
      }
    }
    placedSpatial.push({ stem, exact: ex, x, z, category });
    return false;
  };

  const sampleRoofAnchorY = (x: number, z: number, liftUnits: number) =>
    Math.max(0.18, sampleRenderedTerrainWorldY(x, z, exaggeration)) + liftUnits;

  // 1. Curated Hero Landmarks across Davao, Samal Island & Malagos
  for (const lm of DAVAO_LANDMARKS) {
    const xz = latLngToWorldXZ(lm.lat, lm.lng);
    const cat = classifyCuratedLandmarkCategory(lm.category, lm.name);
    if (isSpatialDuplicate(lm.name, xz.x, xz.z, cat)) continue;
    const isSidcBridge = lm.id === 'samal-davao-connector-bridge';
    const baseY = isSidcBridge
      ? evaluateSidcMainDeckY(xz.x, xz.z, 0.515, exaggeration) + 2.95
      : sampleRoofAnchorY(xz.x, xz.z, 2.4);
    entries.push({
      id: `cur-${lm.id}`,
      name: lm.name,
      category: cat,
      subType: lm.primaryType,
      lat: lm.lat,
      lng: lm.lng,
      x: xz.x,
      z: xz.z,
      baseY,
      priority: isSidcBridge ? 10.6 : 10.3,
      minDist: 3,
      maxDist: isSidcBridge ? 1450 : 1120,
    });
  }

  // 1b. All 80 Regional Exploration Area Attractions (Bone Collector Museum, Museo Dabawenyo, Crocodile Park, etc.)
  for (const area of EXPLORATION_AREAS) {
    for (const attr of area.attractions) {
      const xz = latLngToWorldXZ(attr.lat, attr.lng);
      if (
        attr.labelCategory !== 'street' &&
        isSpatialDuplicate(attr.name, xz.x, xz.z, attr.labelCategory)
      ) {
        continue;
      }
      const isSidc = /connector bridge|\bsidc\b/i.test(attr.name);
      const lift =
        attr.labelCategory === 'district'
          ? 5.5
          : attr.labelCategory === 'street'
          ? 1.15
          : 2.25;
      const baseY = isSidc
        ? evaluateSidcMainDeckY(xz.x, xz.z, 0.515, exaggeration) + 2.95
        : sampleRoofAnchorY(xz.x, xz.z, lift);
      entries.push({
        id: `exp-${attr.id}`,
        name: attr.name,
        category: attr.labelCategory,
        subType: attr.subtitle,
        lat: attr.lat,
        lng: attr.lng,
        x: xz.x,
        z: xz.z,
        baseY,
        priority: 10.2,
        minDist: attr.labelCategory === 'district' ? 25 : 2,
        maxDist: attr.labelCategory === 'district' ? 2400 : 1120,
      });
    }
  }

  // 2. Geo-verified Directory of Samal (Northern Samal, Babak, Peñaplata, Kaputian, Talikud), Davao Coast & Malagos
  for (let i = 0; i < SAMAL_AND_DAVAO_POIS.length; i++) {
    const poi = SAMAL_AND_DAVAO_POIS[i];
    const xz = latLngToWorldXZ(poi.lat, poi.lng);
    if (poi.category !== 'street' && isSpatialDuplicate(poi.name, xz.x, xz.z, poi.category)) {
      continue;
    }
    const onSamal = samalIslandMask(xz.x, xz.z) > -10;
    const lift =
      poi.category === 'district'
        ? 5.5
        : poi.category === 'street'
        ? 1.0
        : 1.9;
    entries.push({
      id: `poi-${i}-${poi.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
      name: poi.category === 'district' ? poi.name.toUpperCase() : poi.name,
      category: poi.category,
      lat: poi.lat,
      lng: poi.lng,
      x: xz.x,
      z: xz.z,
      baseY: sampleRoofAnchorY(xz.x, xz.z, lift),
      priority: poi.priority,
      minDist: poi.category === 'district' ? 35 : 3,
      maxDist:
        poi.category === 'district'
          ? 1450
          : onSamal
          ? poi.priority >= 8.7
            ? 1060
            : 720
          : poi.priority >= 9.0
          ? 880
          : 520,
    });
  }

  const appendOsmGroup = (
    list: RawLabelItem[] | undefined,
    defaultCategory: MapLabelCategory,
    yLift: number,
    hiDist: number,
    loDist: number
  ) => {
    if (!list) return;
    for (const item of list) {
      const category: MapLabelCategory = RESORT_NAME_REGEX.test(item.name)
        ? 'resort'
        : defaultCategory;
      if (isSpatialDuplicate(item.name, item.x, item.z, category)) continue;
      const isNumberedBrgyHall =
        category === 'landmark' && /\b(barangay|brgy\.?)\s*\d/i.test(item.name);
      const effPriority = isNumberedBrgyHall
        ? Math.min(item.priority, 7.1)
        : category === 'resort'
        ? Math.max(item.priority, 8.35)
        : item.priority;
      entries.push({
        id: item.id,
        name: item.name,
        category,
        subType: item.subType,
        lat: item.lat,
        lng: item.lng,
        x: item.x,
        z: item.z,
        baseY: sampleRoofAnchorY(item.x, item.z, yLift),
        priority: effPriority,
        minDist: 3,
        maxDist: isNumberedBrgyHall
          ? 185
          : effPriority >= 8.8
          ? hiDist
          : loDist,
      });
    }
  };

  // 3. Real OSM Landmarks, Resorts, Parks, Businesses & Dining
  appendOsmGroup(RAW_LABELS.landmarks, 'landmark', 2.2, 820, 420);
  appendOsmGroup(RAW_LABELS.parks, 'park', 1.9, 860, 450);
  appendOsmGroup(RAW_LABELS.businesses, 'business', 1.8, 620, 310);
  appendOsmGroup(RAW_LABELS.dining, 'dining', 1.6, 480, 260);

  // 4. Every Named Building & Park Footprint in Audited OSM Dataset (Davao + Samal + Northern Samal)
  for (let i = 0; i < ALL_REAL_BUILDINGS.length; i++) {
    const b = ALL_REAL_BUILDINGS[i];
    if (!b.n || b.n.length < 3 || b.p.length < 3) continue;
    let cx = 0;
    let cz = 0;
    for (let j = 0; j < b.p.length; j++) {
      cx += b.p[j][0];
      cz += b.p[j][1];
    }
    cx /= b.p.length;
    cz /= b.p.length;

    const cat = classifyNamedFootprintCategory(b.n, b.s);
    if (isSpatialDuplicate(b.n, cx, cz, cat)) continue;

    const onSamal = samalIslandMask(cx, cz) > -10;
    const ll = worldXZToLatLng(cx, cz);
    const roofUnits = Math.min(8.5, Math.max(1.2, b.h * 0.1 + 0.8));
    const prio =
      cat === 'resort'
        ? onSamal
          ? 8.75
          : 8.3
        : cat === 'landmark'
        ? 7.95
        : onSamal
        ? 8.05
        : 7.45;
    entries.push({
      id: `bldg-${i}`,
      name: b.n,
      category: cat,
      lat: ll.lat,
      lng: ll.lng,
      x: cx,
      z: cz,
      baseY: sampleRoofAnchorY(cx, cz, roofUnits),
      priority: prio,
      minDist: 3,
      maxDist: onSamal ? 720 : cat === 'resort' ? 500 : 320,
    });
  }

  // 4b. Named Overture Maps Foundation buildings & North Tagum POIs
  const overtureNamedBuildings = [
    ...(OVERTURE_LABEL_DATA.complexBuildings ?? []),
    ...(OVERTURE_NORTH_TAGUM_DATA.complexBuildings ?? []),
  ];
  for (let i = 0; i < overtureNamedBuildings.length; i++) {
    const b = overtureNamedBuildings[i];
    if (!b.n || b.n.length < 3 || b.p.length < 3) continue;
    let cx = 0;
    let cz = 0;
    for (let j = 0; j < b.p.length; j++) {
      cx += b.p[j][0];
      cz += b.p[j][1];
    }
    cx /= b.p.length;
    cz /= b.p.length;

    const cat = classifyNamedFootprintCategory(b.n, b.s);
    if (isSpatialDuplicate(b.n, cx, cz, cat)) continue;

    const onSamal = cx > 530 && cz > -1450 && samalIslandMask(cx, cz) > -10;
    const ll = worldXZToLatLng(cx, cz);
    const roofUnits = Math.min(8.5, Math.max(1.2, (b.h ?? 0.6) + 0.8));
    const prio =
      cat === 'resort'
        ? onSamal
          ? 8.65
          : 8.2
        : cat === 'landmark'
        ? 7.9
        : onSamal
        ? 7.95
        : 7.4;
    entries.push({
      id: `ovbldg-${i}`,
      name: b.n,
      category: cat,
      lat: ll.lat,
      lng: ll.lng,
      x: cx,
      z: cz,
      baseY: sampleRoofAnchorY(cx, cz, roofUnits),
      priority: prio,
      minDist: 3,
      maxDist: onSamal ? 680 : cat === 'resort' ? 480 : 300,
    });
  }

  const northPois = OVERTURE_NORTH_TAGUM_DATA.pois ?? [];
  for (let i = 0; i < northPois.length; i++) {
    const poi = northPois[i];
    const xz = latLngToWorldXZ(poi.lat, poi.lng);
    if (isSpatialDuplicate(poi.name, xz.x, xz.z, poi.category)) continue;
    entries.push({
      id: `npoi-${i}`,
      name: poi.name,
      category: poi.category,
      lat: poi.lat,
      lng: poi.lng,
      x: xz.x,
      z: xz.z,
      baseY: sampleRoofAnchorY(xz.x, xz.z, 1.85),
      priority: poi.priority,
      minDist: 3,
      maxDist: poi.priority >= 8.6 ? 780 : 380,
    });
  }

  for (let i = 0; i < REAL_DAVAO_PARKS.length; i++) {
    const p = REAL_DAVAO_PARKS[i];
    if (!p.n || p.n.length < 3 || p.p.length < 3) continue;
    let cx = 0;
    let cz = 0;
    for (let j = 0; j < p.p.length; j++) {
      cx += p.p[j][0];
      cz += p.p[j][1];
    }
    cx /= p.p.length;
    cz /= p.p.length;
    const cat: MapLabelCategory = RESORT_NAME_REGEX.test(p.n) ? 'resort' : 'park';
    if (isSpatialDuplicate(p.n, cx, cz, cat)) continue;
    const ll = worldXZToLatLng(cx, cz);
    entries.push({
      id: `pkfp-${i}`,
      name: p.n,
      category: cat,
      lat: ll.lat,
      lng: ll.lng,
      x: cx,
      z: cz,
      baseY: sampleRoofAnchorY(cx, cz, 1.8),
      priority: cat === 'resort' ? 8.35 : 7.75,
      minDist: 3,
      maxDist: 480,
    });
  }

  // 5. Real OSM Street, Bridge & Highway Names + Coastal Road Continuation & North Samal Circumferential
  const extraStreetLabels: Array<{ id: string; name: string; x: number; z: number; prio: number }> = [
    { id: 'st-coastal-sta-ana', name: 'Davao City Coastal Road', x: 151.6, z: -88.0, prio: 9.45 },
    { id: 'st-coastal-agdao', name: 'Davao City Coastal Road', x: 144.3, z: -113.8, prio: 9.4 },
    { id: 'st-bucana-bridge', name: 'Bucana Bridge (Davao River)', x: -62.05, z: 285.16, prio: 9.75 },
    { id: 'st-samal-circ-nw', name: 'Samal Circumferential Rd', x: latLngToWorldXZ(7.1685, 125.7042).x, z: latLngToWorldXZ(7.1685, 125.7042).z, prio: 9.35 },
    { id: 'st-samal-circ-ne', name: 'Babak–Samal–Kaputian Rd', x: latLngToWorldXZ(7.1655, 125.7415).x, z: latLngToWorldXZ(7.1655, 125.7415).z, prio: 9.3 },
  ];
  for (const es of extraStreetLabels) {
    const ll = worldXZToLatLng(es.x, es.z);
    entries.push({
      id: es.id,
      name: es.name,
      category: 'street',
      lat: ll.lat,
      lng: ll.lng,
      x: es.x,
      z: es.z,
      baseY: sampleRoofAnchorY(es.x, es.z, 1.15),
      priority: es.prio,
      minDist: 3,
      maxDist: 980,
    });
  }

  for (const st of RAW_LABELS.streets ?? []) {
    const isArterialName =
      st.priority >= 8.0 ||
      /ave|blvd|hwy|highway|coastal|bridge|circumferential|kaputian|san pedro|recto|laurel|magsaysay|quirino|mc ?arthur|roxas|torres|ponciano|bolton|ilustre|illustre|castillo/i.test(
        st.name
      );
    const stPriority = isArterialName ? Math.max(st.priority, 9.25) : st.priority;
    entries.push({
      id: st.id,
      name: st.name,
      category: 'street',
      subType: st.subType,
      lat: st.lat,
      lng: st.lng,
      x: st.x,
      z: st.z,
      baseY: sampleRoofAnchorY(st.x, st.z, 0.95),
      priority: stPriority,
      minDist: 3,
      maxDist: isArterialName ? 920 : 290,
    });
  }

  // 5b. Named Overture Maps local/subdivision/barangay streets (deduplicated spatially)
  const placedOvertureStreets: Array<{ norm: string; x: number; z: number }> = [];
  for (const st of RAW_LABELS.streets ?? []) {
    placedOvertureStreets.push({ norm: exactNorm(st.name), x: st.x, z: st.z });
  }
  const overtureRoads = [
    ...(OVERTURE_LABEL_DATA.extraRoads ?? []),
    ...(OVERTURE_NORTH_TAGUM_DATA.roads ?? []),
  ];
  for (let i = 0; i < overtureRoads.length; i++) {
    const r = overtureRoads[i];
    if (!r.n || r.n.length < 3 || r.p.length < 2) continue;
    const mid = r.p[r.p.length >> 1];
    const mx = mid[0];
    const mz = mid[1];
    const norm = exactNorm(r.n);
    let dup = false;
    for (let j = 0; j < placedOvertureStreets.length; j++) {
      const prev = placedOvertureStreets[j];
      if (prev.norm === norm && Math.hypot(mx - prev.x, mz - prev.z) < 95) {
        dup = true;
        break;
      }
    }
    if (dup) continue;
    placedOvertureStreets.push({ norm, x: mx, z: mz });
    const ll = worldXZToLatLng(mx, mz);
    const isMajor = r.t === 'trunk' || r.t === 'primary';
    const isCollector = r.t === 'secondary' || r.t === 'tertiary';
    entries.push({
      id: `ovst-${i}`,
      name: r.n,
      category: 'street',
      subType: r.t,
      lat: ll.lat,
      lng: ll.lng,
      x: mx,
      z: mz,
      baseY: sampleRoofAnchorY(mx, mz, 0.95),
      priority: isMajor ? 9.2 : isCollector ? 7.85 : 7.25,
      minDist: 3,
      maxDist: isMajor ? 880 : isCollector ? 460 : 255,
    });
  }

  // 6. High-altitude Regional District, Town & Island Overviews
  for (const d of DISTRICT_OVERVIEWS) {
    const xz = latLngToWorldXZ(d.lat, d.lng);
    isSpatialDuplicate(d.name, xz.x, xz.z, 'district');
    entries.push({
      id: d.id,
      name: d.name,
      category: 'district',
      lat: d.lat,
      lng: d.lng,
      x: xz.x,
      z: xz.z,
      baseY: sampleRoofAnchorY(xz.x, xz.z, d.extraY),
      priority: d.priority,
      minDist: 85,
      maxDist: d.id === 'dist-apo' ? 4800 : 3400,
    });
  }

  // 7. Real OSM Neighborhoods, Barangays, Towns & Villages across Davao, Samal & Malagos
  for (const dist of RAW_LABELS.districts ?? []) {
    if (isSpatialDuplicate(dist.name, dist.x, dist.z, 'district')) continue;
    entries.push({
      id: dist.id,
      name: dist.name.toUpperCase(),
      category: 'district',
      subType: dist.subType,
      lat: dist.lat,
      lng: dist.lng,
      x: dist.x,
      z: dist.z,
      baseY: sampleRoofAnchorY(dist.x, dist.z, 6.2),
      priority: dist.priority,
      minDist: 55,
      maxDist: dist.priority >= 9.0 ? 2200 : 920,
    });
  }

  return entries;
}
