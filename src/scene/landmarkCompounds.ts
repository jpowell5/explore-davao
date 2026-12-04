import type { BuildingRoofArchetype, BuildingWallClass } from './buildingClassifier';
import {
  davaoMainlandCoastX,
  latLngToWorldXZ,
  samalIslandMask,
  samalWestCoastX,
} from './davaoGeo';
import { SUPPLEMENT_DATA } from './hydrologyAndCoast';
import type { RealBuildingFootprint, RealBuildingStyle } from './realGeometry';

export interface SwimmingPoolSpec {
  id: string;
  cx: number;
  cz: number;
  /** Pool length along local X (world units, 1u = 10m) */
  length: number;
  /** Pool width along local Z (world units, 1u = 10m) */
  width: number;
  rotY: number;
  shape: 'rect' | 'oval' | 'kidney';
  /** Optional exact OpenStreetMap / satellite polygon ring [[x, z], ...] */
  p?: Array<[number, number]>;
  /** Optional elevated podium height above ground (world units, 0 for ground-level resort pools) */
  deckLift?: number;
  /** Travertine / wood sun-deck margin around pool water (world units) */
  deckMargin?: number;
}

export interface CoastalGroyneSpec {
  xStart: number;
  zStart: number;
  xEnd: number;
  zEnd: number;
  width: number;
}

export interface CompoundExclusionZone {
  cx: number;
  cz: number;
  radius: number;
}

function makeRectFootprint(
  cx: number,
  cz: number,
  len: number,
  wid: number,
  rotY: number,
  h: number,
  s: RealBuildingStyle,
  opts: {
    t?: number;
    rt?: number;
    ra?: BuildingRoofArchetype;
    wc?: BuildingWallClass;
    n?: string;
  } = {}
): RealBuildingFootprint {
  const c = Math.cos(rotY);
  const sn = Math.sin(rotY);
  const hl = len * 0.5;
  const hw = wid * 0.5;
  const corners: Array<[number, number]> = [
    [-hl, -hw],
    [hl, -hw],
    [hl, hw],
    [-hl, hw],
  ];
  const p: Array<[number, number]> = corners.map(([lx, lz]) => [
    Number((cx + lx * c - lz * sn).toFixed(2)),
    Number((cz + lx * sn + lz * c).toFixed(2)),
  ]);
  return {
    p,
    h,
    s,
    t: opts.t,
    rt: opts.rt,
    ra: opts.ra,
    wc: opts.wc,
    n: opts.n,
  };
}

function makeOctagonFootprint(
  cx: number,
  cz: number,
  radius: number,
  h: number,
  s: RealBuildingStyle,
  opts: {
    t?: number;
    rt?: number;
    ra?: BuildingRoofArchetype;
    wc?: BuildingWallClass;
  } = {}
): RealBuildingFootprint {
  const p: Array<[number, number]> = [];
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
    p.push([
      Number((cx + Math.cos(a) * radius).toFixed(2)),
      Number((cz + Math.sin(a) * radius).toFixed(2)),
    ]);
  }
  return {
    p,
    h,
    s,
    t: opts.t,
    rt: opts.rt,
    ra: opts.ra,
    wc: opts.wc,
  };
}

/**
 * Satellite- & OpenStreetMap-verified architectural compound footprints for Waterfront Insular Hotel Davao
 * and signature Davao & Samal beachfront resorts.
 * (Neighboring Lanang complexes — Pearl Farm Marina, Garden Bay, Dusit Thani Residence & dusitD2, and
 *  Stella Hizon coastal storage tanks — now render directly from their exact OSM footprints in SUPPLEMENT_DATA.)
 */
export const LANDMARK_COMPOUND_BUILDINGS: RealBuildingFootprint[] = (() => {
  const out: RealBuildingFootprint[] = [];

  // =========================================================================
  // 1. WATERFRONT INSULAR HOTEL DAVAO — Lanang Beachfront (413..433, -377..-357)
  //    Exact 1:1 OpenStreetMap & Google Maps 3D Satellite Masterplan:
  //    - Grand Ballroom / Function Hall (white flat roof, south half of way 116679273)
  //    - Main Lobby / Reception Courtyard Wings (dark-brown hipped roofs, north half of way 116679273)
  //    - Western Paved Guest Parking Court (matching top-center gray court in Google Maps 3D!)
  //    - Cafe Uno / Vinta Bar Pavilion (way 116679256) + 2 North Breezeway / Pizzaiolo Arcades
  //    - South Service / Admin Annex (way 116679278)
  //    - 3 Exact Crisp-White Accommodation Wings (SW way 116679258, NW way 116679263, NE Beachfront way 116679275)
  //    - Grand White Beachfront Pavilion (way 116679292) + Poolside & Shoreline Cabana Gazebos
  // =========================================================================
  out.push(
    // Western Paved Guest Parking Court & Porte-Cochère Apron (west of Main Lobby & Ballroom)
    makeRectFootprint(410.55, -366.85, 4.9, 6.2, 0.02, 0.09, 'c', {
      t: 0x8e9296,
      rt: 0x8a8e93,
      ra: 'parapet-flat',
      wc: 'solid',
    }),
    // Grand Ballroom / Convention Hall (South half of OSM way 116679273 — crisp light roof)
    {
      p: [
        [414.37, -365.55],
        [414.37, -362.69],
        [418.8, -362.7],
        [418.8, -365.55],
      ],
      h: 0.78,
      s: 'c',
      t: 0xf4efe4,
      rt: 0xebe6dc,
      ra: 'parapet-flat',
      wc: 'solid',
    },
    // Main Lobby & Reception Courtyard — 4 dark-brown hipped wings framing skylight court (North half of way 116679273)
    makeRectFootprint(414.18, -367.2, 1.18, 3.4, 0, 0.88, 'h', {
      t: 0xf5ede0,
      rt: 0x694534,
      ra: 'hipped',
      wc: 'condo',
    }),
    makeRectFootprint(418.22, -367.2, 1.18, 3.4, 0, 0.88, 'h', {
      t: 0xf5ede0,
      rt: 0x694534,
      ra: 'hipped',
      wc: 'condo',
    }),
    makeRectFootprint(416.2, -368.38, 4.1, 1.06, 0, 0.88, 'h', {
      t: 0xf5ede0,
      rt: 0x694534,
      ra: 'hipped',
      wc: 'condo',
    }),
    makeRectFootprint(416.2, -366.02, 4.1, 1.06, 0, 0.88, 'h', {
      t: 0xf5ede0,
      rt: 0x694534,
      ra: 'hipped',
      wc: 'condo',
    }),
    // Inner cream atrium skylight deck of Main Lobby
    makeRectFootprint(416.2, -367.2, 2.85, 1.75, 0, 0.64, 'c', {
      t: 0xf2e9d8,
      rt: 0xe3d7c1,
      ra: 'parapet-flat',
      wc: 'solid',
    }),
    // Cafe Uno / Vinta Bar Dining Pavilion (exact OSM way 116679256)
    {
      p: [
        [419.03, -364.98],
        [419.03, -364.49],
        [419.74, -364.5],
        [419.76, -363.31],
        [419.32, -363.3],
        [419.33, -362.37],
        [421.07, -362.39],
        [421.06, -363.21],
        [420.64, -363.21],
        [420.61, -365.0],
      ],
      h: 0.68,
      s: 'c',
      t: 0xf3eadb,
      rt: 0x694534,
      ra: 'hipped',
      wc: 'commercial',
    },
    // North Breezeway / Pizzaiolo / Apo ni Lola Colonnade Pavilions (OSM ways 116679260 & 116679268)
    makeRectFootprint(416.33, -371.32, 2.78, 1.32, Math.PI * 0.5, 0.64, 'c', {
      t: 0xf5eee2,
      rt: 0x824c36,
      ra: 'hipped',
      wc: 'commercial',
      n: 'Waterfront Insular Hotel Davao',
    }),
    makeRectFootprint(416.45, -374.01, 2.32, 1.35, Math.PI * 0.5, 0.64, 'c', {
      t: 0xf5eee2,
      rt: 0x824c36,
      ra: 'hipped',
      wc: 'commercial',
    }),
    // South Service / Admin Annex (exact OSM way 116679278)
    {
      p: [
        [413.19, -361.12],
        [412.28, -359.49],
        [414.68, -358.17],
        [415.59, -359.81],
      ],
      h: 0.62,
      s: 'c',
      t: 0xf2ebe0,
      rt: 0x8a5844,
      ra: 'gable',
      wc: 'solid',
    },
    // Wing 1: South Crisp-White Accommodation Wing (exact OSM way 116679258 — SW->NE beachfront angle!)
    {
      p: [
        [417.93, -361.64],
        [417.03, -360.06],
        [422.58, -356.93],
        [423.48, -358.5],
      ],
      h: 1.26,
      s: 'h',
      t: 0xf8f6f0,
      rt: 0xf0f4f8,
      ra: 'gable',
      wc: 'condo',
    },
    // Grand Beachfront Pavilion Hall (exact OSM way 116679292 — crisp white roof between South Wing & Pool!)
    {
      p: [
        [422.92, -366.39],
        [422.15, -363.0],
        [423.08, -362.79],
        [423.24, -363.48],
        [426.17, -362.82],
        [426.78, -365.52],
      ],
      h: 0.84,
      s: 'c',
      t: 0xfaf9f5,
      rt: 0xf2f6fa,
      ra: 'gable',
      wc: 'solid',
    },
    // Wing 2: North-West Crisp-White Accommodation Wing (exact OSM way 116679263 — WNW->ESE angle!)
    {
      p: [
        [424.61, -376.94],
        [425.21, -374.87],
        [419.14, -373.14],
        [418.55, -375.21],
      ],
      h: 1.26,
      s: 'h',
      t: 0xf8f6f0,
      rt: 0xf0f4f8,
      ra: 'gable',
      wc: 'condo',
    },
    // Wing 3: North-East Beachfront Crisp-White Accommodation Wing (exact OSM way 116679275 — WSW->ENE to shore!)
    {
      p: [
        [427.45, -376.7],
        [426.27, -374.68],
        [431.73, -371.53],
        [432.91, -373.55],
      ],
      h: 1.26,
      s: 'h',
      t: 0xf8f6f0,
      rt: 0xf0f4f8,
      ra: 'gable',
      wc: 'condo',
    },
    // Poolside Bar & Shoreline Cabana Gazebos (dark-thatch hipped pavilions around the palm lagoon)
    makeOctagonFootprint(425.15, -367.85, 0.56, 0.42, 'r', {
      t: 0xfaf6ee,
      rt: 0x5c4738,
      ra: 'hipped',
      wc: 'solid',
    }),
    makeOctagonFootprint(428.35, -367.6, 0.62, 0.44, 'r', {
      t: 0xfaf6ee,
      rt: 0x5c4738,
      ra: 'hipped',
      wc: 'solid',
    }),
    makeOctagonFootprint(421.65, -370.45, 0.5, 0.4, 'r', {
      t: 0xfaf6ee,
      rt: 0x5c4738,
      ra: 'hipped',
      wc: 'solid',
    })
  );

  // =========================================================================
  // 2. LANANG APLAYA RESORT & SOUTH SHORE DIVERS MARINA — Lanang (411, -338)
  //    (Emerald-green-roofed beachfront cottages flanking pool)
  // =========================================================================
  out.push(
    makeRectFootprint(414.8, -335.4, 3.1, 1.05, 0.06, 0.56, 'r', {
      t: 0xf3eee3,
      rt: 0x267a50,
      ra: 'gable',
      wc: 'residential',
    }),
    makeRectFootprint(414.6, -341.2, 3.2, 1.05, -0.05, 0.56, 'r', {
      t: 0xf3eee3,
      rt: 0x267a50,
      ra: 'gable',
      wc: 'residential',
    }),
    makeRectFootprint(408.4, -337.2, 2.4, 1.15, 0.02, 0.62, 'c', {
      t: 0xf5efe4,
      rt: 0x267a50,
      ra: 'hipped',
      wc: 'commercial',
    }),
    makeRectFootprint(417.0, -338.8, 1.6, 1.15, 0.1, 0.52, 'r', {
      t: 0xf5efe4,
      rt: 0x267a50,
      ra: 'hipped',
      wc: 'residential',
    })
  );

  // =========================================================================
  // 3. SAMAL ISLAND & NORTHERN SAMAL SIGNATURE BEACHFRONT RESORTS
  // =========================================================================
  const addSamalBeachfrontCompound = (
    zCenter: number,
    mainColor: number,
    roofColor: number,
    wingCount: number,
    isModernTiered = false
  ) => {
    const shoreX = samalWestCoastX(zCenter);
    for (let i = 0; i < wingCount; i++) {
      const zOff = (i - (wingCount - 1) * 0.5) * 2.6;
      const xInland = 3.8 + (i % 2) * 2.2;
      const wx = shoreX + xInland;
      const wz = zCenter + zOff;
      if (samalIslandMask(wx, wz) < 1.0) continue;
      out.push(
        makeRectFootprint(
          wx,
          wz,
          isModernTiered ? 3.2 : 2.3,
          1.25,
          0.12 * ((i % 3) - 1),
          isModernTiered ? 1.15 + (i % 2) * 0.35 : 0.62,
          isModernTiered ? 'h' : 'r',
          {
            t: mainColor,
            rt: roofColor,
            ra: isModernTiered ? 'parapet-flat' : 'hipped',
            wc: isModernTiered ? 'condo' : 'residential',
          }
        )
      );
    }
  };

  // Paradise Island Park & Beach Resort (Caliclic, z = -346)
  addSamalBeachfrontCompound(-346.5, 0xf6efe2, 0x9b4d36, 4, false);
  // Costa Marina Beach Resort (Limao, z = -272.5)
  addSamalBeachfrontCompound(-272.5, 0xf5f0e4, 0x2c6e49, 3, false);
  // Chema's by the Sea Resort (Limao, z = -240.6)
  addSamalBeachfrontCompound(-240.6, 0xf7efe0, 0x8c4a35, 3, false);
  // Discovery Samal Luxury Resort (Limao, z = -223.5)
  addSamalBeachfrontCompound(-223.5, 0xf8fafc, 0xdce3ea, 5, true);
  // Bluejaz Beach Resort & Waterpark (Caliclic north, z = -468.5)
  addSamalBeachfrontCompound(-468.5, 0xf4eee2, 0x28648a, 3, false);
  // Camp Holiday Resort (Kinawitnon/Babak, z = -531.8)
  addSamalBeachfrontCompound(-531.8, 0xf6f2e8, 0x265c8c, 4, false);

  // Northern Samal Signature Cove Resorts (Holiday OceanView, Cavanico Il Mare, San Agustin / Ilihan, Canibad, Secdea)
  const addNorthSamalResortCluster = (
    lat: number,
    lng: number,
    wallHex: number,
    roofHex: number,
    count: number,
    rotBase: number
  ) => {
    const base = latLngToWorldXZ(lat, lng);
    for (let i = 0; i < count; i++) {
      const ang = rotBase + (i - (count - 1) * 0.5) * 0.45;
      const dist = i === 0 ? 0 : 2.4 + (i % 2) * 1.6;
      const wx = base.x + Math.cos(ang) * dist;
      const wz = base.z + Math.sin(ang) * dist;
      if (samalIslandMask(wx, wz) < 1.2) continue;
      out.push(
        makeRectFootprint(
          wx,
          wz,
          i === 0 ? 3.1 : 2.1,
          i === 0 ? 1.45 : 1.15,
          rotBase + (i % 2) * 0.25,
          i === 0 ? 0.88 : 0.62,
          i === 0 ? 'h' : 'r',
          {
            t: wallHex,
            rt: roofHex,
            ra: 'hipped',
            wc: i === 0 ? 'condo' : 'residential',
          }
        )
      );
    }
  };

  // Holiday OceanView Samal Resort & Yacht Club Villas (Camudmud, North-West Samal)
  addNorthSamalResortCluster(7.1704, 125.7024, 0xf7f2e8, 0xa84c36, 5, 0.35);
  // Cavanico Il Mare Beach Resort (Camudmud Cove, North-West Samal)
  addNorthSamalResortCluster(7.17828, 125.69318, 0xf6efe2, 0x8f4e38, 4, 0.2);
  // Ilihan / Heavenly / La Concha Beach Resorts (San Agustin Northern Tip Cove)
  addNorthSamalResortCluster(7.1892, 125.6982, 0xf5f0e4, 0x2a6f52, 5, 0.55);
  // Canibad Secret Paradise Resort (Northeast Samal Limestone Bluff Cove)
  addNorthSamalResortCluster(7.1695, 125.7495, 0xf7efe0, 0x9b5238, 4, -0.45);
  // Secdea Beach Resort (San Isidro East Samal)
  addNorthSamalResortCluster(7.1528, 125.7645, 0xf6f4ee, 0x2c6288, 5, -0.3);

  // Pearl Farm Beach Resort — Aundanao Cove (z = 729.5)
  {
    const pfShore = samalWestCoastX(729.5);
    out.push(
      makeRectFootprint(pfShore + 3.6, 728.5, 3.4, 1.6, 0.25, 0.86, 'h', {
        t: 0xf4ead8,
        rt: 0x7c4e36,
        ra: 'hipped',
        wc: 'residential',
      }),
      makeRectFootprint(pfShore + 5.6, 723.5, 2.6, 1.3, 0.18, 0.72, 'h', {
        t: 0xf4ead8,
        rt: 0x8a5238,
        ra: 'hipped',
        wc: 'residential',
      }),
      makeRectFootprint(pfShore + 5.8, 734.2, 2.6, 1.3, -0.15, 0.72, 'h', {
        t: 0xf4ead8,
        rt: 0x8a5238,
        ra: 'hipped',
        wc: 'residential',
      })
    );
  }

  // Mergrande Ocean Resort — Dumoy South Mainland Coast (z = 460)
  {
    const mgCoast = -911.0; // Real Dumoy / Mergrande western Talomo Bay shore
    out.push(
      makeRectFootprint(mgCoast - 3.6, 458.5, 3.2, 1.4, -0.2, 0.72, 'h', {
        t: 0xf6efe2,
        rt: 0x9e4634,
        ra: 'hipped',
        wc: 'condo',
      }),
      makeRectFootprint(mgCoast - 5.8, 462.5, 2.8, 1.3, 0.15, 0.65, 'r', {
        t: 0xf6efe2,
        rt: 0x9e4634,
        ra: 'hipped',
        wc: 'residential',
      })
    );
  }

  return out;
})();

const CURATED_FALLBACK_POOLS: ReadonlyArray<SwimmingPoolSpec> = [
  // Lanang Aplaya beachfront pool (if unmapped in OSM)
  {
    id: 'pool-lanang-aplaya',
    cx: 411.2,
    cz: -339.8,
    length: 1.75,
    width: 1.05,
    rotY: 0.05,
    shape: 'rect',
    deckMargin: 0.35,
  },
  // Major Downtown, Bajada & Lanang Urban Hotels & Condo Podiums
  {
    id: 'pool-marco-polo',
    cx: -15.4,
    cz: 13.0,
    length: 2.2,
    width: 1.25,
    rotY: 0.35,
    shape: 'oval',
    deckLift: 1.35,
    deckMargin: 0.45,
  },
  {
    id: 'pool-seda-abreeza',
    cx: -23.4,
    cz: -182.2,
    length: 2.2,
    width: 0.95,
    rotY: -0.45,
    shape: 'rect',
    deckMargin: 0.36,
  },
  {
    id: 'pool-abreeza-residences',
    cx: -18.2,
    cz: -206.5,
    length: 2.4,
    width: 1.1,
    rotY: -0.45,
    shape: 'rect',
    deckLift: 1.15,
    deckMargin: 0.4,
  },
  {
    id: 'pool-park-inn',
    cx: 197.4,
    cz: -269.6,
    length: 2.1,
    width: 0.98,
    rotY: -0.32,
    shape: 'rect',
    deckLift: 0.95,
    deckMargin: 0.38,
  },
  {
    id: 'pool-sm-lanang-fountain',
    cx: 211.5,
    cz: -286.5,
    length: 6.8,
    width: 1.25,
    rotY: -0.32,
    shape: 'rect',
    deckMargin: 0.42,
  },
  {
    id: 'pool-royal-mandaya',
    cx: -25.8,
    cz: 41.2,
    length: 1.65,
    width: 0.95,
    rotY: 0.4,
    shape: 'rect',
    deckMargin: 0.32,
  },
  {
    id: 'pool-apo-view',
    cx: -54.0,
    cz: 41.8,
    length: 1.7,
    width: 0.98,
    rotY: 0.42,
    shape: 'oval',
    deckMargin: 0.34,
  },
  {
    id: 'pool-acacia',
    cx: 171.8,
    cz: -289.2,
    length: 1.65,
    width: 0.88,
    rotY: -0.32,
    shape: 'rect',
    deckLift: 0.92,
    deckMargin: 0.3,
  },
  {
    id: 'pool-grand-regal',
    cx: 315.5,
    cz: -341.2,
    length: 1.85,
    width: 1.0,
    rotY: -0.25,
    shape: 'rect',
    deckMargin: 0.35,
  },
  {
    id: 'pool-verdon-parc',
    cx: -135.5,
    cz: 148.5,
    length: 3.1,
    width: 1.35,
    rotY: 0.12,
    shape: 'kidney',
    deckMargin: 0.45,
  },
  {
    id: 'pool-one-oasis',
    cx: -228.5,
    cz: 195.5,
    length: 2.9,
    width: 1.3,
    rotY: 0.08,
    shape: 'oval',
    deckMargin: 0.45,
  },
  // Samal Island, Northern Samal & South Mainland Beach Resort Swimming Pools
  {
    id: 'pool-holiday-oceanview-north',
    cx: latLngToWorldXZ(7.1705, 125.7021).x,
    cz: latLngToWorldXZ(7.1705, 125.7021).z,
    length: 2.5,
    width: 1.25,
    rotY: 0.45,
    shape: 'kidney',
    deckMargin: 0.42,
  },
  {
    id: 'pool-cavanico-north',
    cx: latLngToWorldXZ(7.1782, 125.6934).x,
    cz: latLngToWorldXZ(7.1782, 125.6934).z,
    length: 2.1,
    width: 1.15,
    rotY: 0.25,
    shape: 'oval',
    deckMargin: 0.38,
  },
  {
    id: 'pool-secdea-east',
    cx: latLngToWorldXZ(7.1528, 125.7642).x,
    cz: latLngToWorldXZ(7.1528, 125.7642).z,
    length: 2.8,
    width: 1.35,
    rotY: -0.3,
    shape: 'kidney',
    deckMargin: 0.44,
  },
  {
    id: 'pool-discovery-samal-main',
    cx: samalWestCoastX(-223.5) + 1.9,
    cz: -223.5,
    length: 3.6,
    width: 1.35,
    rotY: 1.48,
    shape: 'rect',
    deckMargin: 0.48,
  },
  {
    id: 'pool-paradise-island',
    cx: samalWestCoastX(-346.5) + 3.2,
    cz: -346.5,
    length: 2.3,
    width: 1.25,
    rotY: 1.5,
    shape: 'kidney',
    deckMargin: 0.42,
  },
  {
    id: 'pool-costa-marina',
    cx: samalWestCoastX(-272.5) + 2.4,
    cz: -272.5,
    length: 1.9,
    width: 1.05,
    rotY: 1.52,
    shape: 'rect',
    deckMargin: 0.36,
  },
  {
    id: 'pool-camp-holiday',
    cx: samalWestCoastX(-531.8) + 2.5,
    cz: -531.8,
    length: 2.2,
    width: 1.15,
    rotY: 1.35,
    shape: 'rect',
    deckMargin: 0.38,
  },
  {
    id: 'pool-bluejaz',
    cx: samalWestCoastX(-468.5) + 2.8,
    cz: -468.5,
    length: 2.8,
    width: 1.4,
    rotY: 1.38,
    shape: 'kidney',
    deckMargin: 0.42,
  },
  {
    id: 'pool-pearl-farm',
    cx: samalWestCoastX(729.5) + 1.8,
    cz: 730.8,
    length: 2.6,
    width: 1.25,
    rotY: 1.35,
    shape: 'kidney',
    deckMargin: 0.45,
  },
  {
    id: 'pool-mergrande',
    cx: -913.8,
    cz: 460.2,
    length: 2.6,
    width: 1.35,
    rotY: 1.4,
    shape: 'kidney',
    deckMargin: 0.42,
  },
];

/**
 * Geo-verified crystal-turquoise resort & hotel swimming pools across Davao City & Samal Island:
 * Combines all 141 exact OpenStreetMap `leisure=swimming_pool` polygons (including Waterfront Insular's
 * exact lagoon & kiddie pools at (423.73, -369.40) and (423.91, -371.48), Dusit, Garden Bay, and Samal resorts)
 * with curated podium/resort pools where OSM had no pool polygon.
 */
export const LANDMARK_SWIMMING_POOLS: ReadonlyArray<SwimmingPoolSpec> = (() => {
  const realPools: SwimmingPoolSpec[] = SUPPLEMENT_DATA.pools.map((sp) => {
    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (let i = 0; i < sp.p.length; i++) {
      const [px, pz] = sp.p[i];
      if (px < minX) minX = px;
      if (px > maxX) maxX = px;
      if (pz < minZ) minZ = pz;
      if (pz > maxZ) maxZ = pz;
    }
    const isWaterfrontMain =
      Math.hypot(sp.cx - 423.73, sp.cz + 369.4) < 1.5;
    const isWaterfrontKiddie =
      Math.hypot(sp.cx - 423.91, sp.cz + 371.48) < 1.5;
    return {
      id: isWaterfrontMain
        ? 'pool-waterfront-main'
        : isWaterfrontKiddie
          ? 'pool-waterfront-kiddie'
          : sp.id,
      cx: sp.cx,
      cz: sp.cz,
      length: Math.max(0.8, maxX - minX),
      width: Math.max(0.8, maxZ - minZ),
      rotY: 0,
      shape: isWaterfrontMain ? 'kidney' : 'oval',
      p: sp.p,
      deckMargin: isWaterfrontMain ? 0.72 : isWaterfrontKiddie ? 0.42 : 0.34,
    };
  });

  for (const fb of CURATED_FALLBACK_POOLS) {
    if (fb.deckLift && fb.deckLift > 0.3) {
      realPools.push(fb);
      continue;
    }
    const hasRealNearby = realPools.some(
      (rp) => Math.hypot(rp.cx - fb.cx, rp.cz - fb.cz) < 9.5
    );
    if (!hasRealNearby) {
      realPools.push(fb);
    }
  }

  return realPools;
})();

/**
 * Real coastal stone groynes / breakwaters extending perpendicularly across the Lanang
 * intertidal reef flat (clearly visible along the bottom of Google Maps 3D Satellite view!).
 */
export const LANDMARK_COASTAL_GROYNES: ReadonlyArray<CoastalGroyneSpec> = [
  { xStart: 420.5, zStart: -334.5, xEnd: 432.0, zEnd: -333.2, width: 0.32 },
  { xStart: 423.0, zStart: -344.2, xEnd: 438.5, zEnd: -343.0, width: 0.36 },
  { xStart: 425.0, zStart: -352.6, xEnd: 441.0, zEnd: -351.4, width: 0.36 },
  { xStart: 428.5, zStart: -380.8, xEnd: 446.5, zEnd: -379.8, width: 0.42 },
  { xStart: 438.5, zStart: -395.5, xEnd: 454.5, zEnd: -394.5, width: 0.36 },
];

/**
 * Exclusion zones preventing procedural suburban infill from spawning random houses
 * across curated beachfront resort grounds and pools.
 */
export const COMPOUND_EXCLUSION_ZONES: ReadonlyArray<CompoundExclusionZone> = [
  { cx: 421.5, cz: -367.5, radius: 22.0 }, // Waterfront Insular + Pearl Farm Marina + Lanang Aplaya
  { cx: 432.0, cz: -392.0, radius: 14.0 }, // Garden Bay + E&G Academy
  { cx: 420.0, cz: -404.0, radius: 14.0 }, // Dusit Thani + dusitD2 + Fuel Depot
  { cx: samalWestCoastX(-346.5) + 3, cz: -346.5, radius: 9.0 },
  { cx: samalWestCoastX(-272.5) + 3, cz: -272.5, radius: 8.0 },
  { cx: samalWestCoastX(-223.5) + 4, cz: -223.5, radius: 11.0 },
  { cx: samalWestCoastX(-531.8) + 3, cz: -531.8, radius: 8.5 },
  { cx: samalWestCoastX(729.5) + 4, cz: 729.5, radius: 12.0 },
  { cx: latLngToWorldXZ(7.1704, 125.7024).x, cz: latLngToWorldXZ(7.1704, 125.7024).z, radius: 9.0 },
  { cx: latLngToWorldXZ(7.17828, 125.69318).x, cz: latLngToWorldXZ(7.17828, 125.69318).z, radius: 8.5 },
  { cx: latLngToWorldXZ(7.1892, 125.6982).x, cz: latLngToWorldXZ(7.1892, 125.6982).z, radius: 9.0 },
  { cx: latLngToWorldXZ(7.1695, 125.7413).x, cz: latLngToWorldXZ(7.1695, 125.7413).z, radius: 8.5 },
];
