import * as THREE from 'three';

/**
 * Davao Gulf & Pakiputan Strait 3D Marine Fleet
 *
 * Replaces legacy rectangular box placeholders with composite multi-part 3D vessels
 * (1 world unit = 10 meters, oriented strictly with Bow at +Z, Stern at -Z, Waterline at Y = 0):
 *  - 'yacht'             : Sleek luxury motor yachts / superyachts (9 parts + foamy V-wake)
 *  - 'fishing-outrigger' : Authentic Philippine motorized outrigger fishing boats / basnig / bangka (10 parts + 3-wake)
 *  - 'fishing-trawler'   : Davao Gulf coastal purse-seiner / trawler workboats (8 parts + stern net & wake)
 *  - 'ferry'             : Island Garden City of Samal RoRo / passenger ferries (8 parts + ship wake)
 *
 * Uses Euler order 'YXZ' so yaw (heading = Math.atan2(dx, dz)), wave pitch (X), and turn/wave roll (Z)
 * never gimbal-flip or invert vessels when sailing north (dz < 0).
 */

export type VesselKind =
  | 'yacht'
  | 'fishing-outrigger'
  | 'fishing-trawler'
  | 'ferry'
  | 'fast-craft'
  | 'cargo-ship';

export interface MarineRouteSpec {
  id: string;
  kind: VesselKind;
  /** Closed-loop sea waypoints in world [x, z] coordinates */
  waypoints: ReadonlyArray<readonly [number, number]>;
  /** Forward cruising speed in world units per second (1u/s = 10 m/s) */
  speedUnitsPerSec: number;
  /** Initial normalized progress [0..1) along the closed loop */
  initialPhase: number;
  /** Uniform vessel scale multiplier */
  scale: number;
  /** Hull / trim palette variant index */
  paletteIndex: number;
  /** Direction along loop: 1 = forward, -1 = reverse */
  direction?: 1 | -1;
}

export interface EvaluatedVesselPose {
  x: number;
  y: number;
  z: number;
  /** Forward unit tangent X */
  tx: number;
  /** Forward unit tangent Z */
  tz: number;
  /** Yaw in radians around +Y (0 = +Z South, Math.PI = -Z North, +Math.PI/2 = +X East) */
  headingRad: number;
  /** Wave pitch in radians around local X */
  pitchRad: number;
  /** Combined wave bob + turn banking roll in radians around local Z */
  rollRad: number;
}

export interface SampledMarineLoop {
  spec: MarineRouteSpec;
  pointsXZ: Float32Array; // [x0, z0, x1, z1, ...] closed loop samples (last != first, wraps modulo count)
  cumLengths: Float32Array;
  totalLength: number;
}

export interface MarineFleetSystem {
  group: THREE.Group;
  sampledLoops: ReadonlyArray<SampledMarineLoop>;
  update: (elapsedSeconds: number, nightStrength: number) => void;
  setVisible: (visible: boolean) => void;
  dispose: () => void;
}

/**
 * Curated closed-loop navigable sea routes across Pakiputan Strait, Lanang–Paradise Channel,
 * SIDC Connector Bridge 275m main span & side spans, Sasa–Babak crossing, Sta. Ana Wharf,
 * and Samal / Pearl Farm waters.
 */
export const DAVAO_MARINE_ROUTES: ReadonlyArray<MarineRouteSpec> = [
  // =========================================================================
  // A. PAKIPUTAN STRAIT — SIDC BRIDGE, LANANG, AZUELA COVE & PARADISE ISLAND
  //    (Directly visible in the SIDC Bridge / Pakiputan Strait corridor!)
  // =========================================================================
  {
    id: 'yacht-sidc-main-channel-1',
    kind: 'yacht',
    // Glides north-south right through the 275m SIDC main navigation span (center 487.5, -312.54)
    waypoints: [
      [485.0, -356.0],
      [486.0, -326.0],
      [486.5, -298.0],
      [476.0, -274.0],
      [454.0, -276.0],
      [463.5, -304.0], // West 120m extradosed side-span return channel (midway between pier 455.3 & pylon 474.1)
      [464.5, -336.0],
      [472.0, -358.0],
    ],
    speedUnitsPerSec: 2.15,
    initialPhase: 0.08,
    scale: 1.08,
    paletteIndex: 0,
    direction: 1,
  },
  {
    id: 'fishing-outrigger-sidc-west-1',
    kind: 'fishing-outrigger',
    // Cruises off Lanang Aplaya / Waterfront Insular & south of West Pylon (exact area of user screenshot!)
    waypoints: [
      [452.0, -346.0],
      [463.2, -332.0],
      [463.6, -305.0], // Cleanly through West extradosed side span
      [456.0, -284.0],
      [436.0, -286.0],
      [434.0, -306.0],
      [444.0, -312.0],
      [463.2, -306.0],
      [462.5, -336.0],
    ],
    speedUnitsPerSec: 1.55,
    initialPhase: 0.34,
    scale: 1.05,
    paletteIndex: 0,
    direction: 1,
  },
  {
    id: 'fishing-trawler-pakiputan-central',
    kind: 'fishing-trawler',
    // Commercial Davao Gulf fishing boat heading north through the 275m SIDC main span
    waypoints: [
      [491.0, -268.0],
      [490.2, -296.0],
      [489.5, -325.0],
      [494.0, -362.0],
      [512.0, -372.0],
      [522.0, -342.0],
      [507.6, -320.0], // Cleanly through East extradosed side span (between pylon 500.88 & pier 513.9)
      [507.2, -294.0],
      [502.0, -268.0],
    ],
    speedUnitsPerSec: 1.48,
    initialPhase: 0.19,
    scale: 1.06,
    paletteIndex: 0,
    direction: 1,
  },
  {
    id: 'yacht-paradise-costa-marina',
    kind: 'yacht',
    // Sleek motor yacht cruising along Samal's Paradise Island & Costa Marina coral coast and SIDC main span
    waypoints: [
      [528.0, -366.0],
      [493.2, -334.0],
      [492.4, -312.0], // Cleanly through eastern half of the 275m SIDC main navigation span (> 85m from East Pylon!)
      [494.0, -288.0],
      [524.0, -270.0],
      [544.0, -258.0],
      [548.0, -276.0],
      [507.6, -296.0],
      [507.6, -308.0], // Straight alignment centered in the East extradosed side span (> 65m from East Pylon!)
      [508.0, -322.0],
      [534.0, -350.0],
    ],
    speedUnitsPerSec: 2.05,
    initialPhase: 0.56,
    scale: 0.96,
    paletteIndex: 1,
    direction: 1,
  },
  {
    id: 'fishing-outrigger-paradise-reef',
    kind: 'fishing-outrigger',
    // Samal outrigger pumpboat working the Limao / Costa Marina / Discovery Samal drop-off south of bridge
    waypoints: [
      [518.0, -288.0],
      [538.0, -284.0],
      [546.0, -262.0],
      [542.0, -232.0],
      [522.0, -236.0],
      [510.0, -264.0],
    ],
    speedUnitsPerSec: 1.42,
    initialPhase: 0.12,
    scale: 1.0,
    paletteIndex: 1,
    direction: 1,
  },
  {
    id: 'fishing-outrigger-waterfront-lanang',
    kind: 'fishing-outrigger',
    // Outrigger bangka cruising past Waterfront Insular Hotel, Pearl Farm Marina & Dusit Thani
    waypoints: [
      [448.0, -352.0],
      [458.0, -378.0],
      [476.0, -412.0],
      [492.0, -416.0],
      [486.0, -382.0],
      [468.0, -354.0],
    ],
    speedUnitsPerSec: 1.52,
    initialPhase: 0.62,
    scale: 0.98,
    paletteIndex: 2,
    direction: 1,
  },
  {
    id: 'ferry-pakiputan-express',
    kind: 'ferry',
    // Samal passenger ferry transiting the 275m SIDC main navigation channel between Sta. Ana/Lanang & Babak
    waypoints: [
      [483.5, -245.0],
      [485.8, -295.0],
      [486.8, -328.0],
      [505.0, -395.0],
      [545.0, -465.0],
      [562.0, -455.0],
      [522.0, -388.0],
      [490.2, -326.0],
      [489.2, -295.0],
      [498.0, -242.0],
    ],
    speedUnitsPerSec: 1.72,
    initialPhase: 0.27,
    scale: 1.0,
    paletteIndex: 0,
    direction: 1,
  },
  {
    id: 'yacht-azuela-lanang-regatta',
    kind: 'yacht',
    // Luxury yacht looping off Azuela Cove Marina & Lanang south of the SIDC Bridge
    waypoints: [
      [432.0, -266.0],
      [458.0, -258.0],
      [474.0, -240.0],
      [464.0, -212.0],
      [432.0, -218.0],
      [422.0, -246.0],
    ],
    speedUnitsPerSec: 2.25,
    initialPhase: 0.44,
    scale: 1.12,
    paletteIndex: 2,
    direction: -1,
  },
  {
    id: 'fishing-trawler-azuela-channel',
    kind: 'fishing-trawler',
    // Coastal fishing trawler south of SIDC West Pylon in Pakiputan Strait
    waypoints: [
      [446.0, -296.0],
      [472.0, -288.0],
      [498.0, -278.0],
      [496.0, -252.0],
      [466.0, -254.0],
      [442.0, -274.0],
    ],
    speedUnitsPerSec: 1.38,
    initialPhase: 0.78,
    scale: 0.98,
    paletteIndex: 1,
    direction: 1,
  },

  // =========================================================================
  // B. SASA WHARF – PORT OF BABAK – CALICLIC NORTHERN STRAIT
  // =========================================================================
  {
    id: 'ferry-sasa-babak-roro-1',
    kind: 'ferry',
    // Classic Sasa Km 11 RORO Wharf <-> Port of Babak Samal crossing
    waypoints: [
      [568.0, -552.0],
      [625.0, -595.0],
      [695.0, -642.0],
      [748.0, -672.0],
      [754.0, -654.0],
      [698.0, -622.0],
      [628.0, -576.0],
      [574.0, -534.0],
    ],
    speedUnitsPerSec: 1.65,
    initialPhase: 0.14,
    scale: 1.05,
    paletteIndex: 1,
    direction: 1,
  },
  {
    id: 'ferry-sasa-babak-roro-2',
    kind: 'ferry',
    waypoints: [
      [568.0, -552.0],
      [625.0, -595.0],
      [695.0, -642.0],
      [748.0, -672.0],
      [754.0, -654.0],
      [698.0, -622.0],
      [628.0, -576.0],
      [574.0, -534.0],
    ],
    speedUnitsPerSec: 1.65,
    initialPhase: 0.64,
    scale: 0.96,
    paletteIndex: 0,
    direction: 1,
  },
  {
    id: 'fast-craft-sasa-babak-express',
    kind: 'fast-craft',
    // High-speed passenger catamaran shuttle across Sasa Km 11 <-> Port of Babak
    waypoints: [
      [572.0, -548.0],
      [630.0, -592.0],
      [702.0, -642.0],
      [748.0, -668.0],
      [754.0, -650.0],
      [704.0, -618.0],
      [632.0, -572.0],
      [578.0, -532.0],
    ],
    speedUnitsPerSec: 2.65,
    initialPhase: 0.38,
    scale: 1.04,
    paletteIndex: 0,
    direction: 1,
  },
  {
    id: 'fishing-outrigger-sasa-babak-crossing',
    kind: 'fishing-outrigger',
    // Passenger/cargo outrigger bangka crossing northern Pakiputan Strait between Sasa & Babak
    waypoints: [
      [562.0, -518.0],
      [618.0, -562.0],
      [688.0, -612.0],
      [736.0, -642.0],
      [726.0, -662.0],
      [674.0, -626.0],
      [608.0, -578.0],
      [556.0, -536.0],
    ],
    speedUnitsPerSec: 1.54,
    initialPhase: 0.84,
    scale: 1.02,
    paletteIndex: 1,
    direction: -1,
  },
  {
    id: 'yacht-babak-villarica-lagoon',
    kind: 'yacht',
    // Motor yacht cruising off Port of Babak, Villarica & Tambo coral reefs
    waypoints: [
      [738.0, -708.0],
      [746.0, -765.0],
      [722.0, -810.0],
      [685.0, -775.0],
      [692.0, -712.0],
    ],
    speedUnitsPerSec: 2.1,
    initialPhase: 0.31,
    scale: 1.04,
    paletteIndex: 0,
    direction: 1,
  },
  {
    id: 'fishing-outrigger-babak-cages',
    kind: 'fishing-outrigger',
    // Outrigger fishing boat tending the Babak–Villarica mariculture fish cages
    waypoints: [
      [744.0, -725.0],
      [750.0, -760.0],
      [760.0, -795.0],
      [735.0, -805.0],
      [720.0, -762.0],
      [726.0, -722.0],
    ],
    speedUnitsPerSec: 1.36,
    initialPhase: 0.48,
    scale: 0.95,
    paletteIndex: 3,
    direction: 1,
  },
  {
    id: 'fishing-trawler-sasa-caliclic',
    kind: 'fishing-trawler',
    // Fishing trawler working the northern Pakiputan Strait between Sasa, Panacan & Caliclic
    waypoints: [
      [528.0, -455.0],
      [548.0, -508.0],
      [588.0, -532.0],
      [595.0, -482.0],
      [558.0, -445.0],
    ],
    speedUnitsPerSec: 1.44,
    initialPhase: 0.22,
    scale: 1.02,
    paletteIndex: 2,
    direction: -1,
  },
  {
    id: 'fishing-outrigger-caliclic-bluejaz',
    kind: 'fishing-outrigger',
    // Outrigger bangka off Bluejaz & Camp Holiday Resorts on Samal's NW shore
    waypoints: [
      [548.0, -425.0],
      [564.0, -478.0],
      [598.0, -525.0],
      [576.0, -538.0],
      [542.0, -485.0],
      [532.0, -432.0],
    ],
    speedUnitsPerSec: 1.48,
    initialPhase: 0.71,
    scale: 1.0,
    paletteIndex: 0,
    direction: 1,
  },

  // =========================================================================
  // C. STA. ANA WHARF – DAVAO COASTAL HIGHWAY – BUCANA – DISCOVERY SAMAL
  // =========================================================================
  {
    id: 'yacht-sta-ana-coastal',
    kind: 'yacht',
    // Island-hopping charter yacht from Sta. Ana Wharf toward Samal
    waypoints: [
      [256.0, -68.0],
      [345.0, -105.0],
      [445.0, -135.0],
      [485.0, -95.0],
      [395.0, -52.0],
      [285.0, -36.0],
    ],
    speedUnitsPerSec: 2.3,
    initialPhase: 0.18,
    scale: 1.1,
    paletteIndex: 1,
    direction: 1,
  },
  {
    id: 'ferry-sta-ana-samal-roro',
    kind: 'ferry',
    // Sta. Ana Wharf <-> Samal Limao / Discovery Samal RoRo & passenger ferry crossing
    waypoints: [
      [258.0, -62.0],
      [335.0, -108.0],
      [435.0, -152.0],
      [492.0, -168.0],
      [502.0, -138.0],
      [442.0, -98.0],
      [338.0, -62.0],
      [268.0, -38.0],
    ],
    speedUnitsPerSec: 1.68,
    initialPhase: 0.09,
    scale: 0.98,
    paletteIndex: 0,
    direction: 1,
  },
  {
    id: 'fast-craft-sta-ana-samal-1',
    kind: 'fast-craft',
    // High-speed twin-hull passenger fast craft crossing Sta. Ana Wharf <-> Samal Resort Pier
    waypoints: [
      [262.0, -54.0],
      [355.0, -88.0],
      [455.0, -122.0],
      [508.0, -148.0],
      [514.0, -118.0],
      [452.0, -78.0],
      [352.0, -46.0],
      [272.0, -32.0],
    ],
    speedUnitsPerSec: 2.75,
    initialPhase: 0.46,
    scale: 1.06,
    paletteIndex: 1,
    direction: 1,
  },
  {
    id: 'fast-craft-sta-ana-kaputian-2',
    kind: 'fast-craft',
    // Counter-bound twin-hull fast craft on the Sta. Ana <-> Samal southern Pakiputan entrance
    waypoints: [
      [262.0, -54.0],
      [355.0, -88.0],
      [455.0, -122.0],
      [508.0, -148.0],
      [514.0, -118.0],
      [452.0, -78.0],
      [352.0, -46.0],
      [272.0, -32.0],
    ],
    speedUnitsPerSec: 2.58,
    initialPhase: 0.91,
    scale: 0.98,
    paletteIndex: 2,
    direction: -1,
  },
  {
    id: 'fishing-outrigger-sta-ana-1',
    kind: 'fishing-outrigger',
    // Traditional bangka off Magsaysay Park / Sta. Ana Pier
    waypoints: [
      [242.0, -48.0],
      [288.0, -88.0],
      [338.0, -76.0],
      [325.0, -22.0],
      [268.0, -12.0],
    ],
    speedUnitsPerSec: 1.5,
    initialPhase: 0.53,
    scale: 1.04,
    paletteIndex: 2,
    direction: 1,
  },
  {
    id: 'fishing-trawler-bucana-gulf',
    kind: 'fishing-trawler',
    // Tuna fishing boat off Bucana / Davao City Coastal Road heading toward Toril Fish Port
    waypoints: [
      [115.0, 210.0],
      [210.0, 245.0],
      [265.0, 325.0],
      [175.0, 365.0],
      [85.0, 295.0],
    ],
    speedUnitsPerSec: 1.52,
    initialPhase: 0.37,
    scale: 1.08,
    paletteIndex: 0,
    direction: 1,
  },
  {
    id: 'fishing-outrigger-punta-dumalag',
    kind: 'fishing-outrigger',
    // Outrigger fishing boat off Times Beach / Punta Dumalag marine sanctuary
    waypoints: [
      [-15.0, 315.0],
      [48.0, 365.0],
      [35.0, 435.0],
      [-45.0, 415.0],
      [-55.0, 345.0],
    ],
    speedUnitsPerSec: 1.45,
    initialPhase: 0.82,
    scale: 1.02,
    paletteIndex: 1,
    direction: -1,
  },

  // =========================================================================
  // D. PEARL FARM – MALIPANO – KAPUTIAN – TALIKUD STRAIT (SOUTH SAMAL)
  // =========================================================================
  {
    id: 'yacht-pearl-farm-malipano',
    kind: 'yacht',
    // Luxury resort yacht cruising between Pearl Farm Parola & Malipano Island
    waypoints: [
      [1082.0, 695.0],
      [1104.0, 745.0],
      [1088.0, 795.0],
      [1042.0, 775.0],
      [1038.0, 712.0],
    ],
    speedUnitsPerSec: 1.95,
    initialPhase: 0.25,
    scale: 1.06,
    paletteIndex: 2,
    direction: 1,
  },
  {
    id: 'ferry-kaputian-talikud',
    kind: 'ferry',
    // Kaputian <-> Sta. Cruz Talikud Island passenger ferry through deep Talikud Strait
    waypoints: [
      [1195.0, 1215.0],
      [1135.0, 1265.0],
      [1082.0, 1320.0],
      [1105.0, 1365.0],
      [1165.0, 1315.0],
      [1205.0, 1255.0],
    ],
    speedUnitsPerSec: 1.62,
    initialPhase: 0.42,
    scale: 0.92,
    paletteIndex: 1,
    direction: 1,
  },
  {
    id: 'fishing-outrigger-talikud-coral',
    kind: 'fishing-outrigger',
    // Outrigger bangka cruising north of Talikud Island Coral Garden sanctuary
    waypoints: [
      [945.0, 1145.0],
      [1025.0, 1185.0],
      [1055.0, 1245.0],
      [995.0, 1215.0],
      [915.0, 1175.0],
    ],
    speedUnitsPerSec: 1.44,
    initialPhase: 0.67,
    scale: 1.0,
    paletteIndex: 3,
    direction: 1,
  },
  {
    id: 'fishing-trawler-daliao-fishport',
    kind: 'fishing-trawler',
    // Davao Fish Port Complex (Daliao, Toril) commercial tuna vessel
    waypoints: [
      [-645.0, 685.0],
      [-555.0, 735.0],
      [-525.0, 825.0],
      [-615.0, 855.0],
      [-685.0, 775.0],
    ],
    speedUnitsPerSec: 1.56,
    initialPhase: 0.11,
    scale: 1.12,
    paletteIndex: 2,
    direction: 1,
  },
  // =========================================================================
  // E. SAMAL BEACHFRONT RESORTS NEARSHORE & PANABO–HIJO BAY (TAGUM GULF)
  // =========================================================================
  {
    id: 'yacht-discovery-samal-resort',
    kind: 'yacht',
    // Resort charter yacht cruising right off Discovery Samal, Costa Marina & Limao coral shore
    waypoints: [
      [518.0, -218.0],
      [534.0, -172.0],
      [528.0, -118.0],
      [496.0, -108.0],
      [492.0, -168.0],
    ],
    speedUnitsPerSec: 1.98,
    initialPhase: 0.38,
    scale: 1.04,
    paletteIndex: 0,
    direction: 1,
  },
  {
    id: 'fishing-outrigger-panabo-gulf',
    kind: 'fishing-outrigger',
    // Outrigger bangka working the Panabo Wharf & Lasang–J.P. Laurel northern gulf waters
    waypoints: [
      [1185.0, -2415.0],
      [1265.0, -2475.0],
      [1305.0, -2555.0],
      [1255.0, -2540.0],
      [1195.0, -2475.0],
    ],
    speedUnitsPerSec: 1.48,
    initialPhase: 0.24,
    scale: 1.04,
    paletteIndex: 1,
    direction: 1,
  },
  {
    id: 'yacht-banana-beach-hijo-bay',
    kind: 'yacht',
    // Resort motor yacht & island cruiser in Hijo Bay off Banana Beach & Madaum (Tagum City)
    waypoints: [
      [2070.0, -3050.0],
      [2125.0, -3120.0],
      [2195.0, -3135.0],
      [2235.0, -3075.0],
      [2185.0, -3015.0],
      [2110.0, -3010.0],
    ],
    speedUnitsPerSec: 2.05,
    initialPhase: 0.52,
    scale: 1.08,
    paletteIndex: 1,
    direction: 1,
  },
  {
    id: 'fishing-outrigger-madaum-tagum',
    kind: 'fishing-outrigger',
    // Traditional outrigger fishing boat in Hijo Bay off Madaum & Tagum coastal mangroves
    waypoints: [
      [2210.0, -3145.0],
      [2275.0, -3155.0],
      [2305.0, -3095.0],
      [2255.0, -3055.0],
      [2205.0, -3085.0],
    ],
    speedUnitsPerSec: 1.44,
    initialPhase: 0.68,
    scale: 1.02,
    paletteIndex: 0,
    direction: -1,
  },
  {
    id: 'ferry-hijo-bay-roro',
    kind: 'ferry',
    // Northern Davao Gulf / Hijo Bay RoRo cargo-passenger ferry off Madaum & Banana Beach
    waypoints: [
      [1985.0, -2985.0],
      [2085.0, -3085.0],
      [2185.0, -3155.0],
      [2265.0, -3125.0],
      [2165.0, -3045.0],
      [2045.0, -2955.0],
    ],
    speedUnitsPerSec: 1.62,
    initialPhase: 0.21,
    scale: 0.96,
    paletteIndex: 1,
    direction: 1,
  },
  {
    id: 'fast-craft-banana-beach-hijo',
    kind: 'fast-craft',
    // High-speed resort passenger catamaran cruising Hijo Bay off Banana Beach & Tagum coast
    waypoints: [
      [2065.0, -3045.0],
      [2135.0, -3125.0],
      [2225.0, -3145.0],
      [2285.0, -3095.0],
      [2225.0, -3025.0],
      [2125.0, -3010.0],
    ],
    speedUnitsPerSec: 2.55,
    initialPhase: 0.74,
    scale: 1.02,
    paletteIndex: 0,
    direction: 1,
  },
  {
    id: 'fishing-outrigger-banana-beach-reef',
    kind: 'fishing-outrigger',
    // Outrigger bangka crossing Hijo Bay off Banana Beach eco-park jetty
    waypoints: [
      [2080.0, -3060.0],
      [2150.0, -3135.0],
      [2240.0, -3150.0],
      [2290.0, -3100.0],
      [2230.0, -3035.0],
      [2135.0, -3020.0],
    ],
    speedUnitsPerSec: 1.48,
    initialPhase: 0.33,
    scale: 1.0,
    paletteIndex: 2,
    direction: -1,
  },

  // =========================================================================
  // F. DEEP-WATER COASTAL FREIGHTERS & CONTAINER FEEDER SHIPS
  // =========================================================================
  {
    id: 'cargo-ship-pakiputan-main-channel',
    kind: 'cargo-ship',
    // Container feeder ship transiting the 275m SIDC main navigation channel between Davao Gulf & Sasa Port
    waypoints: [
      [472.0, -195.0],
      [483.8, -248.0],
      [485.8, -296.0],
      [486.8, -329.0],
      [506.0, -398.0],
      [548.0, -472.0],
      [568.0, -460.0],
      [524.0, -390.0],
      [490.2, -327.0],
      [489.2, -295.0],
      [496.0, -242.0],
      [488.0, -192.0],
    ],
    speedUnitsPerSec: 1.48,
    initialPhase: 0.08,
    scale: 1.04,
    paletteIndex: 0,
    direction: 1,
  },
  {
    id: 'cargo-ship-sasa-babak-freighter',
    kind: 'cargo-ship',
    // Inter-island container & breakbulk freighter in northern Pakiputan Strait off Sasa Km 11 & Babak
    waypoints: [
      [578.0, -545.0],
      [635.0, -588.0],
      [702.0, -636.0],
      [744.0, -662.0],
      [734.0, -686.0],
      [680.0, -648.0],
      [614.0, -602.0],
      [566.0, -562.0],
    ],
    speedUnitsPerSec: 1.45,
    initialPhase: 0.44,
    scale: 1.08,
    paletteIndex: 1,
    direction: 1,
  },
  {
    id: 'cargo-ship-davao-gulf-anchorage',
    kind: 'cargo-ship',
    // Geared container ship cruising Davao Gulf shipping lane off Sta. Ana Port & Coastal Road
    waypoints: [
      [255.0, 25.0],
      [315.0, 95.0],
      [335.0, 195.0],
      [275.0, 265.0],
      [205.0, 205.0],
      [198.0, 95.0],
    ],
    speedUnitsPerSec: 1.52,
    initialPhase: 0.26,
    scale: 1.1,
    paletteIndex: 2,
    direction: 1,
  },
  {
    id: 'cargo-ship-talikud-strait-freighter',
    kind: 'cargo-ship',
    // Southern Davao Gulf coastal freighter transiting deep Talikud Strait between Kaputian & Talikud Island
    waypoints: [
      [1188.0, 1212.0],
      [1132.0, 1268.0],
      [1086.0, 1324.0],
      [1108.0, 1368.0],
      [1168.0, 1312.0],
      [1208.0, 1252.0],
    ],
    speedUnitsPerSec: 1.44,
    initialPhase: 0.72,
    scale: 1.02,
    paletteIndex: 0,
    direction: -1,
  },
];

/**
 * Evaluates a closed centripetal-like Catmull-Rom spline across 2D waypoints into a dense,
 * arc-length parameterized lookup table for O(log N) zero-allocation per-frame evaluation.
 */
export function sampleClosedMarineLoop(
  spec: MarineRouteSpec,
  samplesPerSegment = 24
): SampledMarineLoop {
  const wps = spec.waypoints;
  const n = wps.length;
  const totalSamples = Math.max(24, n * samplesPerSegment);
  const pointsXZ = new Float32Array(totalSamples * 2);

  const curvePts = wps.map(([x, z]) => new THREE.Vector3(x, 0, z));
  const curve = new THREE.CatmullRomCurve3(curvePts, true, 'centripetal', 0.5);
  const tmp = new THREE.Vector3();

  for (let i = 0; i < totalSamples; i++) {
    const u = i / totalSamples;
    curve.getPoint(u, tmp);
    pointsXZ[i * 2] = tmp.x;
    pointsXZ[i * 2 + 1] = tmp.z;
  }

  const cumLengths = new Float32Array(totalSamples + 1);
  cumLengths[0] = 0;
  let acc = 0;
  for (let i = 0; i < totalSamples; i++) {
    const next = (i + 1) % totalSamples;
    const dx = pointsXZ[next * 2] - pointsXZ[i * 2];
    const dz = pointsXZ[next * 2 + 1] - pointsXZ[i * 2 + 1];
    acc += Math.hypot(dx, dz);
    cumLengths[i + 1] = acc;
  }

  return {
    spec,
    pointsXZ,
    cumLengths,
    totalLength: Math.max(0.001, acc),
  };
}

/**
 * Pure, deterministic pose evaluator for unit testing and zero-GC runtime animation.
 */
export function evaluateMarineVesselPose(
  loop: SampledMarineLoop,
  elapsedSeconds: number,
  out?: EvaluatedVesselPose
): EvaluatedVesselPose {
  const dir = loop.spec.direction ?? 1;
  const distTraveled =
    loop.spec.initialPhase * loop.totalLength +
    elapsedSeconds * loop.spec.speedUnitsPerSec * dir;
  let wrappedDist = distTraveled % loop.totalLength;
  if (wrappedDist < 0) wrappedDist += loop.totalLength;

  const sampleCount = loop.pointsXZ.length / 2;
  // Binary search in cumLengths
  let lo = 0;
  let hi = sampleCount - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (loop.cumLengths[mid] <= wrappedDist) lo = mid;
    else hi = mid - 1;
  }

  const segStart = loop.cumLengths[lo];
  const segEnd = loop.cumLengths[lo + 1];
  const segLen = Math.max(1e-5, segEnd - segStart);
  const localT = (wrappedDist - segStart) / segLen;

  const nextIdx = (lo + 1) % sampleCount;
  const prevIdx = (lo - 1 + sampleCount) % sampleCount;
  const next2Idx = (lo + 2) % sampleCount;

  const x0 = loop.pointsXZ[lo * 2];
  const z0 = loop.pointsXZ[lo * 2 + 1];
  const x1 = loop.pointsXZ[nextIdx * 2];
  const z1 = loop.pointsXZ[nextIdx * 2 + 1];

  const x = x0 + (x1 - x0) * localT;
  const z = z0 + (z1 - z0) * localT;

  // Smooth tangent interpolated between segment lo and adjacent segments so heading never steps
  const tAx = x1 - loop.pointsXZ[prevIdx * 2];
  const tAz = z1 - loop.pointsXZ[prevIdx * 2 + 1];
  const tBx = loop.pointsXZ[next2Idx * 2] - x0;
  const tBz = loop.pointsXZ[next2Idx * 2 + 1] - z0;

  let rawTx = (tAx * (1 - localT) + tBx * localT) * dir;
  let rawTz = (tAz * (1 - localT) + tBz * localT) * dir;
  const tNorm = Math.hypot(rawTx, rawTz) || 1;
  rawTx /= tNorm;
  rawTz /= tNorm;

  // Estimate signed curvature for subtle realistic banking into turns (yachts & fast craft bank slightly inward)
  const crossTurn = (tAx * tBz - tAz * tBx) * dir;
  const turnBank =
    Math.max(-0.06, Math.min(0.06, crossTurn * 0.015)) *
    (loop.spec.kind === 'yacht'
      ? 1.2
      : loop.spec.kind === 'fast-craft'
      ? 0.95
      : loop.spec.kind === 'cargo-ship'
      ? 0.25
      : 0.45);

  const headingRad = Math.atan2(rawTx, rawTz);
  const phaseSeed = loop.spec.initialPhase * 37.7;
  const bobAmp =
    loop.spec.kind === 'cargo-ship'
      ? 0.008
      : loop.spec.kind === 'ferry'
      ? 0.012
      : loop.spec.kind === 'fast-craft'
      ? 0.014
      : loop.spec.kind === 'yacht'
      ? 0.016
      : 0.02;
  const y =
    0.035 + Math.sin(elapsedSeconds * 2.1 + phaseSeed) * bobAmp;
  const pitchRad =
    Math.sin(elapsedSeconds * 1.85 + phaseSeed + 0.9) *
      (loop.spec.kind === 'cargo-ship'
        ? 0.008
        : loop.spec.kind === 'ferry'
        ? 0.012
        : loop.spec.kind === 'fast-craft'
        ? 0.015
        : 0.022) -
    (loop.spec.kind === 'yacht'
      ? 0.018
      : loop.spec.kind === 'fast-craft'
      ? 0.014
      : loop.spec.kind === 'cargo-ship'
      ? 0.002
      : 0.006); // Slight bow-up planing trim on motor yachts & waterjet fast craft!
  const rollRad =
    Math.sin(elapsedSeconds * 1.55 + phaseSeed * 1.3) *
      (loop.spec.kind === 'cargo-ship'
        ? 0.01
        : loop.spec.kind === 'fishing-outrigger' || loop.spec.kind === 'fast-craft'
        ? 0.014
        : 0.024) +
    turnBank;

  const target = out ?? {
    x: 0,
    y: 0,
    z: 0,
    tx: 0,
    tz: 1,
    headingRad: 0,
    pitchRad: 0,
    rollRad: 0,
  };
  target.x = x;
  target.y = y;
  target.z = z;
  target.tx = rawTx;
  target.tz = rawTz;
  target.headingRad = headingRad;
  target.pitchRad = pitchRad;
  target.rollRad = rollRad;
  return target;
}

// ============================================================================
// PROCEDURAL NAVAL GEOMETRY BUILDERS (BOW AT +Z, STERN AT -Z, WATERLINE Y = 0)
// ============================================================================

interface HullStation {
  /** Longitudinal position from stern (-0.5*L) to bow (+0.5*L) */
  z: number;
  /** Half-beam at deck sheer */
  halfDeckW: number;
  /** Half-beam at chine / waterline */
  halfChineW: number;
  /** Deck sheer elevation above waterline */
  sheerY: number;
  /** Chine elevation */
  chineY: number;
  /** Keel elevation */
  keelY: number;
}

/**
 * Lofts a watertight, outward-normal-verified 3D naval hull BufferGeometry
 * from cross-sectional stations ordered from Stern (min Z) to Bow (max Z).
 * Includes port/starboard topsides, chine bottoms, crowned main deck, and transom.
 */
function buildLoftedNavalHullGeometry(
  stations: ReadonlyArray<HullStation>,
  deckCrown = 0.03
): THREE.BufferGeometry {
  const pos: number[] = [];
  const idx: number[] = [];

  // Each station emits 7 vertices:
  // 0: Keel center (0, keelY, z)
  // 1: Port chine (-halfChineW, chineY, z)
  // 2: Port sheer (-halfDeckW, sheerY, z)
  // 3: Deck center (0, sheerY + deckCrown, z)
  // 4: Starboard sheer (+halfDeckW, sheerY, z)
  // 5: Starboard chine (+halfChineW, chineY, z)
  const STRIDE = 6;
  for (let s = 0; s < stations.length; s++) {
    const st = stations[s];
    const crown = st.halfDeckW > 0.02 ? deckCrown : 0;
    pos.push(
      0, st.keelY, st.z,
      -st.halfChineW, st.chineY, st.z,
      -st.halfDeckW, st.sheerY, st.z,
      0, st.sheerY + crown, st.z,
      st.halfDeckW, st.sheerY, st.z,
      st.halfChineW, st.chineY, st.z
    );
  }

  // Quad helper (a -> b -> c -> d CCW from outside)
  const pushQuad = (a: number, b: number, c: number, d: number) => {
    idx.push(a, b, c, a, c, d);
  };

  // Remember Three.js right-handed coords (+X right/starboard, +Y up, +Z bow/forward):
  // Moving from station i (stern, smaller z) to station i+1 (bow, larger z):
  // - On Top Deck (+Y normal): (+Z) x (+X) = +Y -> (i,3)->(i+1,3)->(i+1,4)->(i,4) has (0,0,+dz) x (+dx,0,0) = (0,+dz*dx,0) = +Y!
  // - On Starboard side (+X normal): (+Y) x (+Z) = +X -> (i,5)->(i,4)->(i+1,4)->(i+1,5) has (0,+dy,0) x (0,0,+dz) = (+dy*dz,0,0) = +X!
  // - On Port side (-X normal): (+Z) x (+Y) = -X -> (i,1)->(i+1,1)->(i+1,2)->(i,2) has (0,0,+dz) x (0,+dy,0) = (-dz*dy,0,0) = -X!
  for (let i = 0; i < stations.length - 1; i++) {
    const b0 = i * STRIDE;
    const b1 = (i + 1) * STRIDE;
    // Port bottom (keel 0 -> port chine 1, outward normal -X/-Y)
    pushQuad(b0 + 0, b1 + 0, b1 + 1, b0 + 1);
    // Port topside (port chine 1 -> port sheer 2, outward normal -X)
    pushQuad(b0 + 1, b1 + 1, b1 + 2, b0 + 2);
    // Port deck (port sheer 2 -> deck center 3, outward normal +Y)
    pushQuad(b0 + 2, b1 + 2, b1 + 3, b0 + 3);
    // Starboard deck (deck center 3 -> stbd sheer 4, outward normal +Y)
    pushQuad(b0 + 3, b1 + 3, b1 + 4, b0 + 4);
    // Starboard topside (stbd chine 5 -> stbd sheer 4, outward normal +X)
    pushQuad(b0 + 5, b0 + 4, b1 + 4, b1 + 5);
    // Starboard bottom (keel 0 -> stbd chine 5, outward normal +X/-Y)
    pushQuad(b0 + 0, b0 + 5, b1 + 5, b1 + 0);
  }

  // Close stern transom (station 0, outward normal -Z: (+X) x (+Y) = +Z, so (+Y) x (+X) = -Z)
  if (stations[0].halfDeckW > 0.01) {
    const s0 = 0;
    idx.push(
      s0 + 0, s0 + 1, s0 + 2,
      s0 + 0, s0 + 2, s0 + 3,
      s0 + 0, s0 + 3, s0 + 4,
      s0 + 0, s0 + 4, s0 + 5
    );
  }

  // Close bow stem if non-zero width (outward normal +Z)
  const last = stations.length - 1;
  if (stations[last].halfDeckW > 0.01) {
    const sL = last * STRIDE;
    idx.push(
      sL + 0, sL + 2, sL + 1,
      sL + 0, sL + 3, sL + 2,
      sL + 0, sL + 4, sL + 3,
      sL + 0, sL + 5, sL + 4
    );
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Builds a high-resolution, zero-seam V-shaped Lord Kelvin foam wake mesh (~19.47° diverging echelon
 * cusp arms, foamy bow mustache, curved interior transverse wave fan, churning aerated stern prop-wash
 * or twin-waterjet rooster tails, plus twin katig outrigger V-wakes for Philippine bangkas).
 * Every triangle normal points strictly +Y upward, and perimeter vertex alpha feathers to 0.0!
 */
export function buildVesselWakeGeometry(
  length: number,
  beam: number,
  sternZ: number,
  bowZ: number,
  includeOutriggers = false,
  outriggerOffsetX = 0,
  twinJetOffsetX = 0,
  displacementIntensity = 1.0
): THREE.BufferGeometry {
  const pos: number[] = [];
  const norm: number[] = [];
  const col: number[] = []; // 4-component RGBA vertex color (alpha = 0 at all outer boundaries & under hull interior!)
  const wakeParams: number[] = []; // [uSigned, sFromBow01, sFromSternNorm, packedMode]
  const idx: number[] = [];

  const pushUpwardQuad = (a: number, b: number, c: number, d: number) => {
    const ax = pos[a * 3];
    const az = pos[a * 3 + 2];
    const bx = pos[b * 3];
    const bz = pos[b * 3 + 2];
    const cx = pos[c * 3];
    const cz = pos[c * 3 + 2];
    const ux = bx - ax;
    const uz = bz - az;
    const vx = cx - ax;
    const vz = cz - az;
    if (uz * vx - ux * vz >= 0) {
      idx.push(a, b, c, a, c, d);
    } else {
      idx.push(a, c, b, a, d, c);
    }
  };

  // Emit a continuous V-shaped Kelvin wake wedge centered around xCenter
  const addKelvinWedge = (opts: {
    xCenter: number;
    wBowZ: number;
    wSternZ: number;
    halfBeam: number;
    trailLen: number;
    kelvinTan: number;
    packedMode: number;
    uStops: readonly number[];
    rowFracs: readonly number[];
    maskHullInterior: boolean;
  }) => {
    const {
      xCenter,
      wBowZ,
      wSternZ,
      halfBeam,
      trailLen,
      kelvinTan,
      packedMode,
      uStops,
      rowFracs,
      maskHullInterior,
    } = opts;
    const baseVert = pos.length / 3;
    const cols = uStops.length;
    const rows = rowFracs.length;
    const zStart = wBowZ + Math.max(0.05, (wBowZ - wSternZ) * 0.025);
    const zEnd = wSternZ - trailLen;
    const totalSpanZ = zStart - zEnd;
    const hullLen = Math.max(0.1, wBowZ - wSternZ);

    for (let r = 0; r < rows; r++) {
      const sFromBow01 = rowFracs[r];
      const z = zStart - sFromBow01 * totalSpanZ;
      const distFromBow = Math.max(0, zStart - z);
      const sFromSternNorm = (wSternZ - z) / Math.max(0.1, trailLen);

      // Hull half-beam envelope along the vessel sides so the bow wave wraps around the hull flare cleanly
      let hullClearHalfW = halfBeam * 0.14;
      if (z >= wSternZ && z <= wBowZ) {
        const hullFrac = (wBowZ - z) / hullLen; // 0 at bow, 1 at stern
        const shoulderCurve = Math.sin(Math.min(1, hullFrac * 1.25) * Math.PI * 0.5);
        hullClearHalfW = halfBeam * (0.14 + 0.88 * shoulderCurve);
      } else if (z < wSternZ) {
        hullClearHalfW = halfBeam * 0.96;
      }

      // Kelvin 19.47° diverging outer boundary (kelvin cusp sits at |uSigned| ≈ 0.76, outer feather at 1.0)
      const kelvinHalfSpread = hullClearHalfW + distFromBow * kelvinTan;
      const outerHalfW = kelvinHalfSpread / 0.76;

      // Longitudinal boundary alpha: strictly 0.0 at row 0 (ahead of bow) and row rows-1 (far wake tail)
      const bowFade = r === 0 ? 0.0 : Math.min(1.0, sFromBow01 / 0.035);
      const tailFade =
        r === rows - 1
          ? 0.0
          : Math.pow(Math.max(0.0, 1.0 - Math.max(0.0, sFromSternNorm)), 0.72);
      const rowAlpha = bowFade * tailFade;

      for (let c = 0; c < cols; c++) {
        const uSigned = uStops[c];
        const absU = Math.abs(uSigned);
        const x = xCenter + uSigned * outerHalfW;

        // Lateral boundary alpha: strictly 0.0 at outer edges |uSigned| == 1.0
        const outerEdgeFade = c === 0 || c === cols - 1 ? 0.0 : Math.min(1.0, (1.0 - absU) / 0.22);

        // Suppress interior foam directly underneath the solid hull forward of the transom,
        // while keeping the bright hull-side bow-wave collar right outside the gunwales!
        let underHullMask = 1.0;
        if (maskHullInterior && z > wSternZ + hullLen * 0.06 && absU < 0.62) {
          underHullMask = 0.0;
        }

        const vAlpha = rowAlpha * outerEdgeFade * underHullMask;
        // Slight crest elevation along Kelvin cusp arms & stern prop-wash centerline
        const y = 0.005 + 0.006 * (1.0 - absU * 0.5) * tailFade;

        pos.push(x, y, z);
        norm.push(0, 1, 0);
        col.push(0.92, 0.98, 1.0, vAlpha);
        wakeParams.push(uSigned, sFromBow01, sFromSternNorm, packedMode);
      }
    }

    for (let r = 0; r < rows - 1; r++) {
      const r0 = baseVert + r * cols;
      const r1 = baseVert + (r + 1) * cols;
      for (let c = 0; c < cols - 1; c++) {
        pushUpwardQuad(r0 + c, r0 + c + 1, r1 + c + 1, r1 + c);
      }
    }
  };

  // Dense longitudinal sampling near bow, hull shoulders & stern boil, stretching far astern
  const MAIN_ROW_FRACS = [
    0.0, 0.018, 0.042, 0.078, 0.125, 0.18, 0.235, 0.285, 0.34,
    0.41, 0.49, 0.58, 0.68, 0.78, 0.87, 0.94, 1.0,
  ];
  const MAIN_U_STOPS = [-1.0, -0.85, -0.74, -0.58, -0.32, 0.0, 0.32, 0.58, 0.74, 0.85, 1.0];

  const trailMultiplier =
    twinJetOffsetX > 0
      ? 3.1
      : displacementIntensity >= 1.15
      ? 2.95
      : includeOutriggers
      ? 2.65
      : 2.75;
  const mainTrailLen = length * trailMultiplier;
  // Lord Kelvin theoretical half-angle ~19.47° (tan = 0.3535); fast planing hulls slightly narrower, heavy ships classic 19.5°
  const kelvinTan =
    twinJetOffsetX > 0
      ? 0.29
      : displacementIntensity >= 1.1
      ? 0.355
      : includeOutriggers
      ? 0.31
      : 0.33;
  const packedMainMode =
    (twinJetOffsetX > 0 ? 2.0 : 0.0) + Math.max(0.4, Math.min(1.8, displacementIntensity));

  addKelvinWedge({
    xCenter: 0,
    wBowZ: bowZ,
    wSternZ: sternZ,
    halfBeam: Math.max(0.18, beam * 0.5),
    trailLen: mainTrailLen,
    kelvinTan,
    packedMode: packedMainMode,
    uStops: MAIN_U_STOPS,
    rowFracs: MAIN_ROW_FRACS,
    maskHullInterior: twinJetOffsetX <= 0,
  });

  // Triple-V Philippine outrigger bangka wake: twin miniature Kelvin V-wakes peeling off port & starboard bamboo katig floats!
  if (includeOutriggers && outriggerOffsetX > 0) {
    const KATIG_ROW_FRACS = [0.0, 0.04, 0.11, 0.2, 0.31, 0.44, 0.58, 0.73, 0.87, 1.0];
    const KATIG_U_STOPS = [-1.0, -0.76, 0.0, 0.76, 1.0];
    for (const sign of [-1, 1]) {
      addKelvinWedge({
        xCenter: sign * outriggerOffsetX,
        wBowZ: bowZ * 0.84,
        wSternZ: sternZ * 0.82,
        halfBeam: 0.055,
        trailLen: length * 1.75,
        kelvinTan: 0.24,
        packedMode: 0.68,
        uStops: KATIG_U_STOPS,
        rowFracs: KATIG_ROW_FRACS,
        maskHullInterior: false,
      });
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 4));
  geo.setAttribute('aWakeParams', new THREE.Float32BufferAttribute(wakeParams, 4));
  geo.setIndex(idx);
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Exported helper for upgrading static moored lagoon bangka InstancedMesh in cityBuilder.ts
 * to a true sculpted multi-part double-ended Philippine outrigger canoe with 3-channel vertex colors
 * (white marine hull, royal-blue sheer trim, mahogany cockpit coaming, azure sun canopy, golden bamboo
 * katig floats, arched hardwood tarik cross-booms, and compact stern outboard motor).
 */
export function createSculptedMooredBangkaGeometry(): THREE.BufferGeometry {
  const parts: Array<{ geo: THREE.BufferGeometry; hex: number }> = [];

  // 1. Narrow double-ended canoe hull with upturned bow & stern finials (crisp marine white)
  const hull = buildLoftedNavalHullGeometry(
    [
      { z: -0.92, halfDeckW: 0.015, halfChineW: 0.01, sheerY: 0.24, chineY: 0.12, keelY: 0.08 },
      { z: -0.68, halfDeckW: 0.11, halfChineW: 0.08, sheerY: 0.15, chineY: 0.04, keelY: -0.02 },
      { z: 0.0, halfDeckW: 0.16, halfChineW: 0.12, sheerY: 0.14, chineY: 0.03, keelY: -0.03 },
      { z: 0.68, halfDeckW: 0.11, halfChineW: 0.08, sheerY: 0.16, chineY: 0.04, keelY: -0.02 },
      { z: 0.96, halfDeckW: 0.012, halfChineW: 0.008, sheerY: 0.27, chineY: 0.14, keelY: 0.1 },
    ],
    0.015
  );
  parts.push({ geo: hull, hex: 0xf8fafc });

  // 2. Royal-blue painted gunwale sheer trim strake
  const sheerTrim = buildLoftedNavalHullGeometry(
    [
      { z: -0.74, halfDeckW: 0.116, halfChineW: 0.098, sheerY: 0.162, chineY: 0.105, keelY: 0.1 },
      { z: 0.0, halfDeckW: 0.166, halfChineW: 0.146, sheerY: 0.152, chineY: 0.092, keelY: 0.088 },
      { z: 0.74, halfDeckW: 0.116, halfChineW: 0.098, sheerY: 0.172, chineY: 0.112, keelY: 0.106 },
    ],
    0
  );
  parts.push({ geo: sheerTrim, hex: 0x1d63b8 });

  // 3. Mahogany cockpit coaming & central passenger benches
  const coaming = new THREE.BoxGeometry(0.24, 0.065, 0.72);
  coaming.translate(0, 0.165, -0.04);
  parts.push({ geo: coaming, hex: 0x7c5333 });

  // 4. Pitched sun canopy tarp + longitudinal bamboo ridge pole
  const roofCurve = new THREE.CylinderGeometry(
    0.195,
    0.195,
    0.78,
    6,
    1,
    false,
    -Math.PI * 0.34,
    Math.PI * 0.68
  );
  roofCurve.rotateZ(Math.PI * 0.5);
  roofCurve.rotateY(Math.PI * 0.5);
  roofCurve.scale(1.0, 0.52, 1.0);
  roofCurve.translate(0, 0.245, -0.04);
  parts.push({ geo: roofCurve, hex: 0x2563eb });

  const ridgePole = new THREE.CylinderGeometry(0.014, 0.014, 0.86, 5);
  ridgePole.rotateX(Math.PI * 0.5);
  ridgePole.translate(0, 0.352, -0.04);
  parts.push({ geo: ridgePole, hex: 0xdcc78e });

  // 5. Twin tapered golden bamboo katig outrigger floats (Port & Starboard)
  for (const side of [-0.52, 0.52]) {
    const floatMid = new THREE.CylinderGeometry(0.028, 0.028, 1.18, 6);
    floatMid.rotateX(Math.PI * 0.5);
    floatMid.translate(side, 0.035, 0.02);
    parts.push({ geo: floatMid, hex: 0xdcc78e });

    const floatTip = new THREE.ConeGeometry(0.028, 0.24, 6);
    floatTip.rotateX(Math.PI * 0.52);
    floatTip.translate(side, 0.05, 0.72);
    parts.push({ geo: floatTip, hex: 0xd97706 });

    const sternTip = new THREE.ConeGeometry(0.026, 0.18, 6);
    sternTip.rotateX(-Math.PI * 0.5);
    sternTip.translate(side, 0.04, -0.64);
    parts.push({ geo: sternTip, hex: 0xc28a4b });
  }

  // 6. Fore & aft arched hardwood tarik cross-booms
  for (const cz of [-0.34, 0.36]) {
    const archCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.52, 0.045, cz),
      new THREE.Vector3(-0.24, 0.16, cz),
      new THREE.Vector3(0, 0.17, cz),
      new THREE.Vector3(0.24, 0.16, cz),
      new THREE.Vector3(0.52, 0.045, cz),
    ]);
    parts.push({
      geo: new THREE.TubeGeometry(archCurve, 8, 0.018, 5, false),
      hex: 0x855e3b,
    });
  }

  // 7. Compact stern marine motor housing
  const motorBox = new THREE.BoxGeometry(0.09, 0.085, 0.13);
  motorBox.translate(0, 0.195, -0.56);
  parts.push({ geo: motorBox, hex: 0x334155 });

  // Merge parts into single indexed BufferGeometry with position, normal & 3-float color
  const pArr: number[] = [];
  const nArr: number[] = [];
  const cArr: number[] = [];
  const iArr: number[] = [];
  const tmpCol = new THREE.Color();
  let vOff = 0;
  for (const { geo: g, hex } of parts) {
    tmpCol.setHex(hex);
    const nonIdx = g.index ? g : g.toNonIndexed();
    const pa = nonIdx.attributes.position as THREE.BufferAttribute;
    if (!nonIdx.attributes.normal) nonIdx.computeVertexNormals();
    const na = nonIdx.attributes.normal as THREE.BufferAttribute;
    for (let i = 0; i < pa.count; i++) {
      pArr.push(pa.getX(i), pa.getY(i), pa.getZ(i));
      nArr.push(na.getX(i), na.getY(i), na.getZ(i));
      cArr.push(tmpCol.r, tmpCol.g, tmpCol.b);
    }
    if (nonIdx.index) {
      for (let i = 0; i < nonIdx.index.count; i++) {
        iArr.push(nonIdx.index.getX(i) + vOff);
      }
    } else {
      for (let i = 0; i < pa.count; i++) iArr.push(vOff + i);
    }
    vOff += pa.count;
    g.dispose();
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.Float32BufferAttribute(pArr, 3));
  merged.setAttribute('normal', new THREE.Float32BufferAttribute(nArr, 3));
  merged.setAttribute('color', new THREE.Float32BufferAttribute(cArr, 3));
  merged.setIndex(iArr);
  merged.computeBoundingSphere();
  return merged;
}

/**
 * Builds the complete animated 3D Marine Fleet (Yachts, Outrigger Fishing Boats,
 * Coastal Trawlers & Samal RoRo Ferries) with shared geometries & materials.
 */
export function createMarineFleet(
  isSoftwareGl: boolean,
  routes: ReadonlyArray<MarineRouteSpec> = DAVAO_MARINE_ROUTES
): MarineFleetSystem {
  const group = new THREE.Group();
  group.name = 'davao-marine-fleet';

  const disposables: Array<{ dispose: () => void }> = [];
  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  // =========================================================================
  // 1. SHARED PBR MARINE MATERIALS (Varied Roughness & Metalness >= 0.25!)
  // =========================================================================
  const yachtHullWhiteMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xf7f9fc,
      roughness: 0.2,
      metalness: 0.16,
      envMapIntensity: 1.05,
    })
  );
  const yachtHullChampagneMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xf2ece1,
      roughness: 0.24,
      metalness: 0.22,
      envMapIntensity: 1.05,
    })
  );
  const yachtHullIceBlueMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xdce8f2,
      roughness: 0.22,
      metalness: 0.2,
      envMapIntensity: 1.05,
    })
  );

  const navyStripeMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x163d6b,
      roughness: 0.36,
      metalness: 0.28,
    })
  );
  const goldStripeMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xc59b48,
      roughness: 0.28,
      metalness: 0.72,
    })
  );
  const crimsonHullMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x9e2b25,
      roughness: 0.52,
      metalness: 0.14,
    })
  );
  const cobaltHullMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x1c5aa6,
      roughness: 0.48,
      metalness: 0.15,
    })
  );
  const marigoldHullMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xd98a1e,
      roughness: 0.5,
      metalness: 0.12,
    })
  );
  const seafoamHullMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x1f7a73,
      roughness: 0.54,
      metalness: 0.12,
    })
  );
  const trawlerTealHullMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x245e68,
      roughness: 0.58,
      metalness: 0.16,
    })
  );
  const trawlerBlueHullMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x234c7a,
      roughness: 0.58,
      metalness: 0.16,
    })
  );

  const teakDeckMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xb6814b,
      roughness: 0.8,
      metalness: 0.04,
    })
  );
  const weatheredTimberMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x85603f,
      roughness: 0.86,
      metalness: 0.03,
    })
  );
  const bambooOutriggerMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xd8c38a,
      roughness: 0.74,
      metalness: 0.04,
    })
  );
  const workDeckSteelMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x3a434d,
      roughness: 0.86,
      metalness: 0.18,
    })
  );
  const stainlessChromeMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xe6edf5,
      roughness: 0.18,
      metalness: 0.85,
    })
  );
  const tarpBlueMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x2168b5,
      roughness: 0.76,
      metalness: 0.04,
      side: THREE.DoubleSide,
    })
  );
  const tarpOrangeMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xd46524,
      roughness: 0.76,
      metalness: 0.04,
      side: THREE.DoubleSide,
    })
  );
  const seineNetMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x1d3f3c,
      roughness: 0.92,
      metalness: 0.02,
    })
  );

  // Glazed cabin windows (dark reflective smoked sapphire by day, warm interior glow at night!)
  const yachtGlassMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x12283c,
      emissive: new THREE.Color(0xffd694),
      emissiveIntensity: 0.05,
      roughness: 0.08,
      metalness: 0.65,
    })
  );
  const cabinWindowMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x1d354d,
      emissive: new THREE.Color(0xffcf7c),
      emissiveIntensity: 0.08,
      roughness: 0.15,
      metalness: 0.45,
    })
  );
  const fishingLanternMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xfff0c2,
      emissive: new THREE.Color(0xffb845),
      emissiveIntensity: 0.35,
      roughness: 0.2,
    })
  );
  const portRedLightMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xff3b30,
      emissive: new THREE.Color(0xff2e24),
      emissiveIntensity: 0.75,
      roughness: 0.25,
    })
  );
  const stbdGreenLightMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x28cd61,
      emissive: new THREE.Color(0x22c55e),
      emissiveIntensity: 0.75,
      roughness: 0.25,
    })
  );

  // Dynamic V-shaped Lord Kelvin foam wake shader (19.47° diverging echelon cusp arms,
  // bow spray mustache, interior transverse stern waves, and churning aerated prop-wash)
  const wakeTimeUniform = { value: 0 };
  const wakeNightUniform = { value: 0 };
  const wakeFoamMat = track(
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
      uniforms: {
        uWakeTime: wakeTimeUniform,
        uNightStrength: wakeNightUniform,
      },
      vertexShader: /* glsl */ `
        attribute vec4 color;
        attribute vec4 aWakeParams;
        varying vec4 vVertColor;
        varying vec4 vWakeParams;
        varying vec3 vWorldPos;

        void main() {
          vVertColor = color;
          vWakeParams = aWakeParams;
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uWakeTime;
        uniform float uNightStrength;

        varying vec4 vVertColor;
        varying vec4 vWakeParams;
        varying vec3 vWorldPos;

        float kHash(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
        }

        float kNoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(kHash(i), kHash(i + vec2(1.0, 0.0)), u.x),
            mix(kHash(i + vec2(0.0, 1.0)), kHash(i + vec2(1.0, 1.0)), u.x),
            u.y
          );
        }

        float kFoamLace(vec2 p) {
          float a = kNoise(p);
          float b = kNoise(p * 2.18 + vec2(5.3, -2.9));
          float web = 1.0 - abs(a * 2.0 - 1.0);
          return clamp(web * 0.60 + b * 0.50, 0.0, 1.0);
        }

        void main() {
          float envAlpha = vVertColor.a;
          if (envAlpha <= 0.003) discard;

          float dist = length(cameraPosition - vWorldPos);
          float distFade = 1.0 - smoothstep(1050.0, 2750.0, dist);
          if (distFade <= 0.003) discard;

          float pixelWorld = max(fwidth(vWorldPos.x) + fwidth(vWorldPos.z), dist * 0.0018);
          float microFade = 1.0 - smoothstep(0.9, 5.8, pixelWorld);

          float uSigned = clamp(vWakeParams.x, -1.0, 1.0);
          float absU = abs(uSigned);
          float sBow = clamp(vWakeParams.y, 0.0, 1.0);
          float sStern = vWakeParams.z;
          float packedMode = vWakeParams.w;
          float isTwinJet = step(1.95, packedMode);
          float dispStrength = packedMode - isTwinJet * 2.0;

          float lace = mix(
            0.70,
            kFoamLace(vec2(uSigned * 6.5, sBow * 24.0 - uWakeTime * 2.35)),
            microFade
          );
          float boil = mix(
            0.68,
            kNoise(vec2(uSigned * 11.0 + 3.1, sBow * 38.0 - uWakeTime * 3.8)),
            microFade
          );

          // 1. 19.47° Diverging Kelvin Cusp Arms (angled en-echelon feather wavelets along |uSigned| ~ 0.75)
          float armProfile = exp(-pow((absU - 0.75) / 0.135, 2.0));
          float echelonPhase = sBow * 34.0 - absU * 12.5 - uWakeTime * 6.8;
          float echelonWave = mix(0.80, 0.45 + 0.55 * sin(echelonPhase), microFade);
          float kelvinArms =
            armProfile *
            smoothstep(0.01, 0.055, sBow) *
            (1.0 - smoothstep(0.46, 1.0, sBow) * 0.58) *
            (0.60 + 0.54 * echelonWave) *
            (0.64 + 0.46 * lace) *
            1.22;

          // 2. Foamy Bow Mustache & Hull-Shoulder Spray Collar (sBow in 0.015..0.24)
          float bowCollar =
            exp(-pow((absU - 0.72) / 0.165, 2.0)) *
            smoothstep(0.008, 0.035, sBow) *
            (1.0 - smoothstep(0.10, 0.28, sBow)) *
            (0.78 + 0.35 * boil) *
            1.15;

          // 3. Churning Aerated Stern Prop-Wash / Twin Waterjet Rooster-Tail Plume
          float washLateral = mix(
            exp(-pow(absU / (0.18 + max(0.0, sStern) * 0.22), 2.0)),
            exp(-pow((absU - 0.34) / (0.12 + max(0.0, sStern) * 0.15), 2.0)),
            isTwinJet
          );
          float sternStart = smoothstep(-0.04, 0.04, sStern);
          float sternTail = 1.0 - smoothstep(0.22, 0.98, max(0.0, sStern));
          float propChurn = mix(0.82, 0.55 + 0.45 * sin(max(0.0, sStern) * 44.0 - uWakeTime * 9.5 + absU * 6.0), microFade);
          float propWash =
            washLateral *
            sternStart *
            sternTail *
            (0.62 + 0.48 * lace) *
            propChurn *
            1.32;

          // 4. Interior Kelvin Transverse Wave Fan inside the V-wedge behind the stern
          float inWedge = (1.0 - smoothstep(0.62, 0.80, absU)) * smoothstep(0.01, 0.08, sStern);
          float transCurve = max(0.0, sStern) * 29.0 * sqrt(1.0 + 0.56 * uSigned * uSigned) - uWakeTime * 5.8;
          float transCrests = smoothstep(0.20, 0.90, sin(transCurve)) * (0.45 + 0.55 * microFade);
          float cuspBoost = 0.58 + 0.68 * smoothstep(0.25, 0.72, absU);
          float transverseFan =
            inWedge *
            (1.0 - smoothstep(0.24, 0.92, max(0.0, sStern))) *
            transCrests *
            cuspBoost *
            (0.58 + 0.42 * boil) *
            0.62;

          // Subtle aerated turquoise bubble carpet filling the inner slipstream
          float aeratedSlipstream =
            inWedge *
            (1.0 - smoothstep(0.10, 0.82, max(0.0, sStern))) *
            (1.0 - smoothstep(0.0, 0.55, absU) * 0.50) *
            (0.48 + 0.52 * lace) *
            0.34;

          float combinedDensity =
            (kelvinArms + bowCollar * 0.92 + propWash + transverseFan + aeratedSlipstream) *
            dispStrength;

          float finalAlpha = clamp(combinedDensity * envAlpha * distFade, 0.0, 0.95);
          finalAlpha *= (1.0 - uNightStrength * 0.52);
          if (finalAlpha <= 0.008) discard;

          // Aerated turquoise-aquamarine subsurface slipstream grading to crisp sunlit whitewater foam crests
          float whiteCrestFactor = clamp((kelvinArms + bowCollar + propWash * 0.92) * 1.18, 0.0, 1.0);
          vec3 aeratedTurquoise = vec3(0.44, 0.88, 0.93);
          vec3 crispWhiteFoam = vec3(0.97, 0.995, 1.0);
          vec3 wakeCol = mix(aeratedTurquoise, crispWhiteFoam, whiteCrestFactor);

          if (uNightStrength > 0.05) {
            wakeCol = mix(wakeCol, vec3(0.30, 0.46, 0.68), uNightStrength * 0.74);
          }

          gl_FragColor = vec4(wakeCol, finalAlpha);
        }
      `,
    })
  );

  // =========================================================================
  // 2. SHARED PROCEDURAL GEOMETRIES BY VESSEL CLASS
  // =========================================================================

  // --- A. LUXURY MOTOR YACHT (~38m / 3.8u length, 9 sculpted parts) ---
  const yachtHullGeo = track(
    buildLoftedNavalHullGeometry(
      [
        { z: -1.72, halfDeckW: 0.46, halfChineW: 0.42, sheerY: 0.28, chineY: 0.04, keelY: -0.08 },
        { z: -1.1, halfDeckW: 0.52, halfChineW: 0.46, sheerY: 0.31, chineY: 0.04, keelY: -0.1 },
        { z: -0.2, halfDeckW: 0.55, halfChineW: 0.46, sheerY: 0.34, chineY: 0.05, keelY: -0.12 },
        { z: 0.75, halfDeckW: 0.46, halfChineW: 0.32, sheerY: 0.38, chineY: 0.07, keelY: -0.1 },
        { z: 1.45, halfDeckW: 0.24, halfChineW: 0.11, sheerY: 0.43, chineY: 0.12, keelY: -0.05 },
        { z: 1.92, halfDeckW: 0.02, halfChineW: 0.01, sheerY: 0.47, chineY: 0.2, keelY: 0.04 },
      ],
      0.025
    )
  );
  const yachtBootStripeGeo = track(
    buildLoftedNavalHullGeometry(
      [
        { z: -1.73, halfDeckW: 0.44, halfChineW: 0.43, sheerY: 0.12, chineY: 0.03, keelY: 0.01 },
        { z: -0.2, halfDeckW: 0.49, halfChineW: 0.47, sheerY: 0.13, chineY: 0.04, keelY: 0.01 },
        { z: 0.9, halfDeckW: 0.36, halfChineW: 0.31, sheerY: 0.16, chineY: 0.06, keelY: 0.02 },
        { z: 1.72, halfDeckW: 0.09, halfChineW: 0.05, sheerY: 0.22, chineY: 0.12, keelY: 0.06 },
      ],
      0
    )
  );
  const yachtSwimPlatformGeo = track(
    buildLoftedNavalHullGeometry(
      [
        { z: -2.02, halfDeckW: 0.41, halfChineW: 0.39, sheerY: 0.11, chineY: 0.05, keelY: 0.03 },
        { z: -1.68, halfDeckW: 0.45, halfChineW: 0.43, sheerY: 0.12, chineY: 0.05, keelY: 0.03 },
      ],
      0.005
    )
  );
  const yachtSalonGeo = track(
    buildLoftedNavalHullGeometry(
      [
        { z: -1.18, halfDeckW: 0.39, halfChineW: 0.42, sheerY: 0.64, chineY: 0.33, keelY: 0.32 },
        { z: -0.25, halfDeckW: 0.41, halfChineW: 0.44, sheerY: 0.66, chineY: 0.35, keelY: 0.34 },
        { z: 0.55, halfDeckW: 0.33, halfChineW: 0.38, sheerY: 0.62, chineY: 0.37, keelY: 0.36 },
        { z: 0.98, halfDeckW: 0.12, halfChineW: 0.22, sheerY: 0.48, chineY: 0.39, keelY: 0.38 },
      ],
      0.02
    )
  );
  const yachtSalonGlassGeo = track(
    buildLoftedNavalHullGeometry(
      [
        { z: -1.08, halfDeckW: 0.405, halfChineW: 0.425, sheerY: 0.6, chineY: 0.4, keelY: 0.39 },
        { z: -0.2, halfDeckW: 0.425, halfChineW: 0.445, sheerY: 0.61, chineY: 0.41, keelY: 0.4 },
        { z: 0.58, halfDeckW: 0.345, halfChineW: 0.385, sheerY: 0.59, chineY: 0.42, keelY: 0.41 },
        { z: 0.92, halfDeckW: 0.15, halfChineW: 0.21, sheerY: 0.51, chineY: 0.42, keelY: 0.41 },
      ],
      0.005
    )
  );
  const yachtFlybridgeGeo = track(
    buildLoftedNavalHullGeometry(
      [
        { z: -0.95, halfDeckW: 0.3, halfChineW: 0.32, sheerY: 0.84, chineY: 0.65, keelY: 0.64 },
        { z: -0.1, halfDeckW: 0.31, halfChineW: 0.33, sheerY: 0.85, chineY: 0.66, keelY: 0.65 },
        { z: 0.38, halfDeckW: 0.22, halfChineW: 0.26, sheerY: 0.8, chineY: 0.65, keelY: 0.64 },
      ],
      0.015
    )
  );
  // Raked radar arch + hardtop bimini
  const yachtBiminiGeo = track(
    buildLoftedNavalHullGeometry(
      [
        { z: -0.82, halfDeckW: 0.28, halfChineW: 0.29, sheerY: 1.08, chineY: 1.02, keelY: 1.01 },
        { z: -0.12, halfDeckW: 0.27, halfChineW: 0.28, sheerY: 1.1, chineY: 1.04, keelY: 1.03 },
      ],
      0.015
    )
  );
  const yachtArchStrutGeo = track(new THREE.CylinderGeometry(0.035, 0.055, 0.44, 6));
  const yachtRadomeGeo = track(new THREE.SphereGeometry(0.085, 10, 8));
  const yachtForeSunpadGeo = track(
    buildLoftedNavalHullGeometry(
      [
        { z: 0.96, halfDeckW: 0.22, halfChineW: 0.23, sheerY: 0.44, chineY: 0.39, keelY: 0.38 },
        { z: 1.46, halfDeckW: 0.11, halfChineW: 0.12, sheerY: 0.47, chineY: 0.42, keelY: 0.41 },
      ],
      0.01
    )
  );
  const yachtBowRailCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.34, 0.44, 0.85),
    new THREE.Vector3(-0.21, 0.49, 1.45),
    new THREE.Vector3(0, 0.54, 1.88),
    new THREE.Vector3(0.21, 0.49, 1.45),
    new THREE.Vector3(0.34, 0.44, 0.85),
  ]);
  const yachtBowRailGeo = track(new THREE.TubeGeometry(yachtBowRailCurve, 12, 0.016, 5, false));
  const yachtWakeGeo = track(buildVesselWakeGeometry(3.64, 1.1, -2.0, 1.92, false));

  // --- B. PHILIPPINE OUTRIGGER FISHING BOAT / BASNIG (~26m / 2.6u length, 10 parts) ---
  const bangkaHullGeo = track(
    buildLoftedNavalHullGeometry(
      [
        { z: -1.42, halfDeckW: 0.02, halfChineW: 0.015, sheerY: 0.38, chineY: 0.18, keelY: 0.1 },
        { z: -1.05, halfDeckW: 0.17, halfChineW: 0.12, sheerY: 0.23, chineY: 0.04, keelY: -0.05 },
        { z: -0.35, halfDeckW: 0.24, halfChineW: 0.18, sheerY: 0.21, chineY: 0.03, keelY: -0.07 },
        { z: 0.4, halfDeckW: 0.23, halfChineW: 0.17, sheerY: 0.22, chineY: 0.04, keelY: -0.07 },
        { z: 1.08, halfDeckW: 0.14, halfChineW: 0.09, sheerY: 0.26, chineY: 0.06, keelY: -0.04 },
        { z: 1.52, halfDeckW: 0.018, halfChineW: 0.01, sheerY: 0.44, chineY: 0.22, keelY: 0.12 },
      ],
      0.02
    )
  );
  const bangkaTrimGeo = track(
    buildLoftedNavalHullGeometry(
      [
        { z: -1.15, halfDeckW: 0.18, halfChineW: 0.15, sheerY: 0.24, chineY: 0.13, keelY: 0.12 },
        { z: 0.0, halfDeckW: 0.25, halfChineW: 0.22, sheerY: 0.22, chineY: 0.11, keelY: 0.1 },
        { z: 1.18, halfDeckW: 0.15, halfChineW: 0.12, sheerY: 0.28, chineY: 0.16, keelY: 0.15 },
      ],
      0
    )
  );
  const bangkaCabinGeo = track(
    buildLoftedNavalHullGeometry(
      [
        { z: -0.58, halfDeckW: 0.18, halfChineW: 0.19, sheerY: 0.5, chineY: 0.22, keelY: 0.21 },
        { z: 0.18, halfDeckW: 0.18, halfChineW: 0.19, sheerY: 0.52, chineY: 0.22, keelY: 0.21 },
        { z: 0.34, halfDeckW: 0.14, halfChineW: 0.17, sheerY: 0.48, chineY: 0.23, keelY: 0.22 },
      ],
      0.02
    )
  );
  const bangkaCabinWinGeo = track(
    buildLoftedNavalHullGeometry(
      [
        { z: -0.1, halfDeckW: 0.186, halfChineW: 0.192, sheerY: 0.48, chineY: 0.35, keelY: 0.34 },
        { z: 0.32, halfDeckW: 0.148, halfChineW: 0.172, sheerY: 0.46, chineY: 0.35, keelY: 0.34 },
      ],
      0.005
    )
  );
  const bangkaCanopyGeo = track(
    new THREE.CylinderGeometry(0.28, 0.28, 1.25, 6, 1, true, -Math.PI * 0.34, Math.PI * 0.68)
  );
  bangkaCanopyGeo.rotateZ(Math.PI * 0.5);
  bangkaCanopyGeo.rotateY(Math.PI * 0.5);
  bangkaCanopyGeo.scale(1, 0.38, 1);

  // Tapered bamboo katig outrigger float
  const katigFloatGeo = track(
    buildLoftedNavalHullGeometry(
      [
        { z: -1.18, halfDeckW: 0.015, halfChineW: 0.01, sheerY: 0.09, chineY: 0.05, keelY: 0.03 },
        { z: -0.82, halfDeckW: 0.042, halfChineW: 0.035, sheerY: 0.06, chineY: 0.02, keelY: -0.01 },
        { z: 0.2, halfDeckW: 0.045, halfChineW: 0.038, sheerY: 0.06, chineY: 0.02, keelY: -0.01 },
        { z: 0.92, halfDeckW: 0.038, halfChineW: 0.03, sheerY: 0.07, chineY: 0.03, keelY: 0.0 },
        { z: 1.28, halfDeckW: 0.012, halfChineW: 0.008, sheerY: 0.13, chineY: 0.08, keelY: 0.06 },
      ],
      0.01
    )
  );
  const tarikCrossCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.86, 0.06, 0),
    new THREE.Vector3(-0.48, 0.25, 0),
    new THREE.Vector3(0, 0.27, 0),
    new THREE.Vector3(0.48, 0.25, 0),
    new THREE.Vector3(0.86, 0.06, 0),
  ]);
  const tarikCrossGeo = track(new THREE.TubeGeometry(tarikCrossCurve, 10, 0.024, 5, false));
  const fishingMastGeo = track(new THREE.CylinderGeometry(0.02, 0.032, 0.95, 6));
  const lanternBulbGeo = track(new THREE.SphereGeometry(0.055, 8, 6));
  const bangkaWakeGeo = track(
    buildVesselWakeGeometry(2.9, 0.52, -1.42, 1.52, true, 0.86)
  );

  // --- C. COASTAL FISHING TRAWLER / PURSE SEINER (~28m / 2.8u length, 8 parts) ---
  const trawlerHullGeo = track(
    buildLoftedNavalHullGeometry(
      [
        { z: -1.35, halfDeckW: 0.44, halfChineW: 0.4, sheerY: 0.24, chineY: 0.04, keelY: -0.09 },
        { z: -0.6, halfDeckW: 0.49, halfChineW: 0.44, sheerY: 0.26, chineY: 0.04, keelY: -0.11 },
        { z: 0.35, halfDeckW: 0.48, halfChineW: 0.38, sheerY: 0.32, chineY: 0.06, keelY: -0.11 },
        { z: 1.02, halfDeckW: 0.31, halfChineW: 0.18, sheerY: 0.41, chineY: 0.09, keelY: -0.07 },
        { z: 1.48, halfDeckW: 0.025, halfChineW: 0.012, sheerY: 0.48, chineY: 0.18, keelY: 0.02 },
      ],
      0.02
    )
  );
  const trawlerDeckGeo = track(
    buildLoftedNavalHullGeometry(
      [
        { z: -1.3, halfDeckW: 0.4, halfChineW: 0.41, sheerY: 0.27, chineY: 0.24, keelY: 0.23 },
        { z: 0.85, halfDeckW: 0.34, halfChineW: 0.35, sheerY: 0.32, chineY: 0.28, keelY: 0.27 },
      ],
      0.01
    )
  );
  const trawlerWheelhouseGeo = track(
    buildLoftedNavalHullGeometry(
      [
        { z: 0.05, halfDeckW: 0.28, halfChineW: 0.3, sheerY: 0.72, chineY: 0.3, keelY: 0.29 },
        { z: 0.62, halfDeckW: 0.26, halfChineW: 0.28, sheerY: 0.74, chineY: 0.32, keelY: 0.31 },
        { z: 0.72, halfDeckW: 0.22, halfChineW: 0.25, sheerY: 0.76, chineY: 0.56, keelY: 0.55 },
      ],
      0.02
    )
  );
  const trawlerBridgeGlassGeo = track(
    buildLoftedNavalHullGeometry(
      [
        { z: 0.22, halfDeckW: 0.275, halfChineW: 0.285, sheerY: 0.69, chineY: 0.54, keelY: 0.53 },
        { z: 0.68, halfDeckW: 0.235, halfChineW: 0.255, sheerY: 0.7, chineY: 0.55, keelY: 0.54 },
      ],
      0.005
    )
  );
  const gantryLegGeo = track(new THREE.CylinderGeometry(0.026, 0.036, 0.92, 6));
  const netBoomGeo = track(new THREE.CylinderGeometry(0.022, 0.032, 1.05, 6));
  const seineNetMoundGeo = track(new THREE.SphereGeometry(0.28, 10, 8));
  seineNetMoundGeo.scale(1.15, 0.58, 0.95);
  const catchTubGeo = track(new THREE.CylinderGeometry(0.11, 0.1, 0.14, 8));
  const trawlerWakeGeo = track(buildVesselWakeGeometry(2.83, 0.98, -1.35, 1.48, false));

  // --- D. SAMAL ISLAND RORO / PASSENGER FERRY (~54m / 5.4u length, 8 parts) ---
  const ferryHullGeo = track(
    buildLoftedNavalHullGeometry(
      [
        { z: -2.65, halfDeckW: 0.86, halfChineW: 0.82, sheerY: 0.44, chineY: 0.06, keelY: -0.14 },
        { z: -1.4, halfDeckW: 0.94, halfChineW: 0.88, sheerY: 0.45, chineY: 0.06, keelY: -0.16 },
        { z: 0.8, halfDeckW: 0.94, halfChineW: 0.86, sheerY: 0.47, chineY: 0.06, keelY: -0.16 },
        { z: 1.95, halfDeckW: 0.68, halfChineW: 0.48, sheerY: 0.54, chineY: 0.1, keelY: -0.12 },
        { z: 2.75, halfDeckW: 0.14, halfChineW: 0.05, sheerY: 0.62, chineY: 0.18, keelY: -0.02 },
      ],
      0.02
    )
  );
  const ferryMainCabinGeo = track(
    buildLoftedNavalHullGeometry(
      [
        { z: -2.15, halfDeckW: 0.82, halfChineW: 0.84, sheerY: 1.02, chineY: 0.46, keelY: 0.45 },
        { z: 1.45, halfDeckW: 0.82, halfChineW: 0.84, sheerY: 1.02, chineY: 0.48, keelY: 0.47 },
        { z: 1.88, halfDeckW: 0.58, halfChineW: 0.64, sheerY: 1.0, chineY: 0.5, keelY: 0.49 },
      ],
      0.02
    )
  );
  const ferryUpperCabinGeo = track(
    buildLoftedNavalHullGeometry(
      [
        { z: -1.75, halfDeckW: 0.68, halfChineW: 0.72, sheerY: 1.44, chineY: 1.02, keelY: 1.01 },
        { z: 1.05, halfDeckW: 0.68, halfChineW: 0.72, sheerY: 1.44, chineY: 1.02, keelY: 1.01 },
        { z: 1.42, halfDeckW: 0.5, halfChineW: 0.56, sheerY: 1.42, chineY: 1.02, keelY: 1.01 },
      ],
      0.02
    )
  );
  const ferryWindowsBandGeo = track(
    buildLoftedNavalHullGeometry(
      [
        { z: -2.02, halfDeckW: 0.835, halfChineW: 0.845, sheerY: 0.88, chineY: 0.68, keelY: 0.67 },
        { z: 1.52, halfDeckW: 0.815, halfChineW: 0.825, sheerY: 0.88, chineY: 0.68, keelY: 0.67 },
      ],
      0.002
    )
  );
  const ferryUpperWinBandGeo = track(
    buildLoftedNavalHullGeometry(
      [
        { z: -1.62, halfDeckW: 0.695, halfChineW: 0.71, sheerY: 1.33, chineY: 1.15, keelY: 1.14 },
        { z: 1.18, halfDeckW: 0.675, halfChineW: 0.69, sheerY: 1.33, chineY: 1.15, keelY: 1.14 },
      ],
      0.002
    )
  );
  const ferryPilothouseGeo = track(
    buildLoftedNavalHullGeometry(
      [
        { z: 0.52, halfDeckW: 0.98, halfChineW: 0.98, sheerY: 1.76, chineY: 1.44, keelY: 1.43 },
        { z: 1.18, halfDeckW: 0.96, halfChineW: 0.96, sheerY: 1.78, chineY: 1.44, keelY: 1.43 },
        { z: 1.36, halfDeckW: 0.64, halfChineW: 0.68, sheerY: 1.76, chineY: 1.44, keelY: 1.43 },
      ],
      0.025
    )
  );
  const ferryBridgeWinGeo = track(
    buildLoftedNavalHullGeometry(
      [
        { z: 0.62, halfDeckW: 0.99, halfChineW: 0.99, sheerY: 1.72, chineY: 1.56, keelY: 1.55 },
        { z: 1.34, halfDeckW: 0.66, halfChineW: 0.68, sheerY: 1.72, chineY: 1.56, keelY: 1.55 },
      ],
      0.002
    )
  );
  const ferryFunnelGeo = track(new THREE.CylinderGeometry(0.14, 0.2, 0.58, 8));
  ferryFunnelGeo.scale(0.85, 1, 1.35);
  const lifeRaftGeo = track(new THREE.CylinderGeometry(0.075, 0.075, 0.22, 8));
  lifeRaftGeo.rotateZ(Math.PI * 0.5);
  const ferryWakeGeo = track(
    buildVesselWakeGeometry(5.4, 1.88, -2.65, 2.75, false, 0, 0, 1.16)
  );

  // --- E. TWIN-HULL WAVE-PIERCING PASSENGER FAST CRAFT (~39m / 3.9u length, 11 parts) ---
  const fastCraftDemiHullGeo = track(
    buildLoftedNavalHullGeometry(
      [
        { z: -1.92, halfDeckW: 0.17, halfChineW: 0.15, sheerY: 0.28, chineY: 0.04, keelY: -0.1 },
        { z: -0.8, halfDeckW: 0.19, halfChineW: 0.16, sheerY: 0.3, chineY: 0.04, keelY: -0.12 },
        { z: 0.65, halfDeckW: 0.17, halfChineW: 0.13, sheerY: 0.33, chineY: 0.05, keelY: -0.11 },
        { z: 1.52, halfDeckW: 0.09, halfChineW: 0.05, sheerY: 0.37, chineY: 0.08, keelY: -0.07 },
        { z: 2.02, halfDeckW: 0.015, halfChineW: 0.008, sheerY: 0.42, chineY: 0.14, keelY: 0.0 },
      ],
      0.012
    )
  );
  const fastCraftBridgedeckGeo = track(
    buildLoftedNavalHullGeometry(
      [
        { z: -1.82, halfDeckW: 0.68, halfChineW: 0.66, sheerY: 0.72, chineY: 0.27, keelY: 0.25 },
        { z: 0.55, halfDeckW: 0.68, halfChineW: 0.66, sheerY: 0.74, chineY: 0.28, keelY: 0.26 },
        { z: 1.48, halfDeckW: 0.46, halfChineW: 0.48, sheerY: 0.66, chineY: 0.31, keelY: 0.29 },
      ],
      0.02
    )
  );
  const fastCraftWindowBandGeo = track(
    buildLoftedNavalHullGeometry(
      [
        { z: -1.65, halfDeckW: 0.692, halfChineW: 0.682, sheerY: 0.63, chineY: 0.45, keelY: 0.44 },
        { z: 0.62, halfDeckW: 0.692, halfChineW: 0.682, sheerY: 0.64, chineY: 0.46, keelY: 0.45 },
        { z: 1.38, halfDeckW: 0.485, halfChineW: 0.495, sheerY: 0.6, chineY: 0.46, keelY: 0.45 },
      ],
      0.004
    )
  );
  const fastCraftStripeGeo = track(
    buildLoftedNavalHullGeometry(
      [
        { z: -1.78, halfDeckW: 0.69, halfChineW: 0.68, sheerY: 0.41, chineY: 0.31, keelY: 0.3 },
        { z: 0.7, halfDeckW: 0.69, halfChineW: 0.68, sheerY: 0.42, chineY: 0.32, keelY: 0.31 },
        { z: 1.44, halfDeckW: 0.475, halfChineW: 0.485, sheerY: 0.41, chineY: 0.33, keelY: 0.32 },
      ],
      0.002
    )
  );
  const fastCraftWheelhouseGeo = track(
    buildLoftedNavalHullGeometry(
      [
        { z: -0.45, halfDeckW: 0.46, halfChineW: 0.5, sheerY: 1.06, chineY: 0.73, keelY: 0.72 },
        { z: 0.62, halfDeckW: 0.44, halfChineW: 0.48, sheerY: 1.08, chineY: 0.74, keelY: 0.73 },
        { z: 0.98, halfDeckW: 0.3, halfChineW: 0.36, sheerY: 1.02, chineY: 0.74, keelY: 0.73 },
      ],
      0.02
    )
  );
  const fastCraftBridgeWinGeo = track(
    buildLoftedNavalHullGeometry(
      [
        { z: -0.15, halfDeckW: 0.468, halfChineW: 0.488, sheerY: 1.02, chineY: 0.84, keelY: 0.83 },
        { z: 0.95, halfDeckW: 0.312, halfChineW: 0.362, sheerY: 0.99, chineY: 0.84, keelY: 0.83 },
      ],
      0.004
    )
  );
  const fastCraftWaterjetGeo = track(new THREE.CylinderGeometry(0.085, 0.105, 0.24, 8));
  fastCraftWaterjetGeo.rotateX(Math.PI * 0.5);
  const fastCraftWakeGeo = track(
    buildVesselWakeGeometry(3.94, 1.38, -1.92, 2.02, false, 0, 0.48, 1.06)
  );

  // --- F. GEARED COASTAL CONTAINER & CARGO SHIP (~68m / 6.8u length, 14 parts) ---
  const cargoShipHullGeo = track(
    buildLoftedNavalHullGeometry(
      [
        { z: -3.35, halfDeckW: 0.96, halfChineW: 0.9, sheerY: 0.56, chineY: 0.06, keelY: -0.22 },
        { z: -2.1, halfDeckW: 1.08, halfChineW: 1.04, sheerY: 0.56, chineY: 0.06, keelY: -0.24 },
        { z: 1.45, halfDeckW: 1.08, halfChineW: 1.02, sheerY: 0.58, chineY: 0.06, keelY: -0.24 },
        { z: 2.55, halfDeckW: 0.82, halfChineW: 0.56, sheerY: 0.72, chineY: 0.1, keelY: -0.2 },
        { z: 3.45, halfDeckW: 0.14, halfChineW: 0.04, sheerY: 0.88, chineY: 0.22, keelY: -0.06 },
      ],
      0.02
    )
  );
  const cargoShipBootGeo = track(
    buildLoftedNavalHullGeometry(
      [
        { z: -3.37, halfDeckW: 0.93, halfChineW: 0.91, sheerY: 0.18, chineY: 0.02, keelY: -0.02 },
        { z: -1.8, halfDeckW: 1.06, halfChineW: 1.05, sheerY: 0.18, chineY: 0.02, keelY: -0.02 },
        { z: 1.55, halfDeckW: 1.05, halfChineW: 1.03, sheerY: 0.19, chineY: 0.02, keelY: -0.02 },
        { z: 2.65, halfDeckW: 0.64, halfChineW: 0.56, sheerY: 0.21, chineY: 0.04, keelY: 0.0 },
        { z: 3.46, halfDeckW: 0.08, halfChineW: 0.04, sheerY: 0.24, chineY: 0.05, keelY: 0.01 },
      ],
      0
    )
  );
  const cargoBulbBowGeo = track(new THREE.SphereGeometry(0.18, 10, 8));
  cargoBulbBowGeo.scale(0.82, 0.72, 1.85);
  const cargoWeatherDeckGeo = track(
    buildLoftedNavalHullGeometry(
      [
        { z: -3.15, halfDeckW: 0.92, halfChineW: 0.94, sheerY: 0.62, chineY: 0.56, keelY: 0.55 },
        { z: 2.15, halfDeckW: 0.94, halfChineW: 0.96, sheerY: 0.64, chineY: 0.58, keelY: 0.57 },
      ],
      0.015
    )
  );
  const cargoForecastleGeo = track(
    buildLoftedNavalHullGeometry(
      [
        { z: 2.18, halfDeckW: 0.84, halfChineW: 0.86, sheerY: 0.88, chineY: 0.62, keelY: 0.6 },
        { z: 3.42, halfDeckW: 0.15, halfChineW: 0.12, sheerY: 0.94, chineY: 0.74, keelY: 0.72 },
      ],
      0.02
    )
  );
  const cargoContainerBayWideGeo = track(new THREE.BoxGeometry(1.68, 0.66, 1.08));
  const cargoContainerBayUpperGeo = track(new THREE.BoxGeometry(1.16, 0.34, 1.04));
  const cargoDeckhouseGeo = track(
    buildLoftedNavalHullGeometry(
      [
        { z: -3.05, halfDeckW: 0.82, halfChineW: 0.84, sheerY: 1.98, chineY: 0.62, keelY: 0.6 },
        { z: -1.95, halfDeckW: 0.82, halfChineW: 0.84, sheerY: 2.0, chineY: 0.62, keelY: 0.6 },
      ],
      0.02
    )
  );
  const cargoAccomWinGeo = track(
    buildLoftedNavalHullGeometry(
      [
        { z: -3.0, halfDeckW: 0.835, halfChineW: 0.845, sheerY: 1.72, chineY: 1.48, keelY: 1.47 },
        { z: -1.93, halfDeckW: 0.835, halfChineW: 0.845, sheerY: 1.72, chineY: 1.48, keelY: 1.47 },
      ],
      0.002
    )
  );
  const cargoBridgeWingsGeo = track(
    buildLoftedNavalHullGeometry(
      [
        { z: -2.55, halfDeckW: 1.2, halfChineW: 1.2, sheerY: 2.36, chineY: 1.98, keelY: 1.97 },
        { z: -1.86, halfDeckW: 1.18, halfChineW: 1.18, sheerY: 2.38, chineY: 1.98, keelY: 1.97 },
      ],
      0.02
    )
  );
  const cargoBridgeGlassGeo = track(
    buildLoftedNavalHullGeometry(
      [
        { z: -2.42, halfDeckW: 1.21, halfChineW: 1.21, sheerY: 2.31, chineY: 2.11, keelY: 2.1 },
        { z: -1.84, halfDeckW: 1.19, halfChineW: 1.19, sheerY: 2.32, chineY: 2.11, keelY: 2.1 },
      ],
      0.002
    )
  );
  const cargoFunnelGeo = track(new THREE.CylinderGeometry(0.2, 0.28, 0.78, 8));
  cargoFunnelGeo.scale(0.86, 1.0, 1.35);
  const cargoCranePedestalGeo = track(new THREE.CylinderGeometry(0.11, 0.14, 0.92, 8));
  const cargoShipWakeGeo = track(
    buildVesselWakeGeometry(6.8, 2.16, -3.35, 3.45, false, 0, 0, 1.24)
  );

  // =========================================================================
  // 3. COMPOSITE VESSEL ASSEMBLERS (8–15 PARTS EACH)
  // =========================================================================

  const buildYachtInstance = (paletteIdx: number): THREE.Group => {
    const g = new THREE.Group();
    const hullMats = [yachtHullWhiteMat, yachtHullChampagneMat, yachtHullIceBlueMat];
    const stripeMats = [navyStripeMat, goldStripeMat, cobaltHullMat];
    const hMat = hullMats[paletteIdx % hullMats.length];
    const sMat = stripeMats[paletteIdx % stripeMats.length];

    const hull = new THREE.Mesh(yachtHullGeo, hMat);
    const stripe = new THREE.Mesh(yachtBootStripeGeo, sMat);
    const swimDeck = new THREE.Mesh(yachtSwimPlatformGeo, teakDeckMat);
    const salon = new THREE.Mesh(yachtSalonGeo, yachtHullWhiteMat);
    const glass = new THREE.Mesh(yachtSalonGlassGeo, yachtGlassMat);
    const flybridge = new THREE.Mesh(yachtFlybridgeGeo, yachtHullWhiteMat);
    const bimini = new THREE.Mesh(yachtBiminiGeo, yachtHullWhiteMat);
    const sunpad = new THREE.Mesh(yachtForeSunpadGeo, teakDeckMat);
    const bowRail = new THREE.Mesh(yachtBowRailGeo, stainlessChromeMat);

    // Swept radar arch struts
    for (const sx of [-0.26, 0.26]) {
      const strut = new THREE.Mesh(yachtArchStrutGeo, yachtHullWhiteMat);
      strut.position.set(sx, 0.92, -0.52);
      strut.rotation.x = -0.32;
      g.add(strut);
    }

    // Twin satcom radome spheres atop hardtop
    for (const rx of [-0.11, 0.11]) {
      const dome = new THREE.Mesh(yachtRadomeGeo, yachtHullWhiteMat);
      dome.position.set(rx, 1.17, -0.45);
      g.add(dome);
    }

    // Port & Starboard navigation lights
    const portNav = new THREE.Mesh(lanternBulbGeo, portRedLightMat);
    portNav.scale.setScalar(0.6);
    portNav.position.set(-0.32, 0.86, 0.05);
    const stbdNav = new THREE.Mesh(lanternBulbGeo, stbdGreenLightMat);
    stbdNav.scale.setScalar(0.6);
    stbdNav.position.set(0.32, 0.86, 0.05);

    const wake = new THREE.Mesh(yachtWakeGeo, wakeFoamMat);
    wake.renderOrder = 2;

    hull.castShadow = !isSoftwareGl;
    salon.castShadow = !isSoftwareGl;
    g.add(
      hull,
      stripe,
      swimDeck,
      salon,
      glass,
      flybridge,
      bimini,
      sunpad,
      bowRail,
      portNav,
      stbdNav,
      wake
    );
    return g;
  };

  const buildOutriggerFishingInstance = (paletteIdx: number): THREE.Group => {
    const g = new THREE.Group();
    const trimMats = [cobaltHullMat, crimsonHullMat, marigoldHullMat, seafoamHullMat];
    const canopyMats = [tarpBlueMat, tarpOrangeMat, tarpBlueMat, crimsonHullMat];
    const tMat = trimMats[paletteIdx % trimMats.length];
    const cMat = canopyMats[paletteIdx % canopyMats.length];

    const hull = new THREE.Mesh(bangkaHullGeo, yachtHullWhiteMat);
    const trim = new THREE.Mesh(bangkaTrimGeo, tMat);
    const cabin = new THREE.Mesh(bangkaCabinGeo, weatheredTimberMat);
    const cabWin = new THREE.Mesh(bangkaCabinWinGeo, cabinWindowMat);

    const canopy = new THREE.Mesh(bangkaCanopyGeo, cMat);
    canopy.position.set(0, 0.48, -0.22);

    // Port & Starboard tapered katig outrigger pontoons
    const katigPort = new THREE.Mesh(katigFloatGeo, bambooOutriggerMat);
    katigPort.position.set(-0.86, 0, 0.04);
    const katigStbd = new THREE.Mesh(katigFloatGeo, bambooOutriggerMat);
    katigStbd.position.set(0.86, 0, 0.04);

    // Three arched tarik cross-booms linking hull & outriggers
    for (const cz of [-0.62, 0.0, 0.66]) {
      const boom = new THREE.Mesh(tarikCrossGeo, weatheredTimberMat);
      boom.position.z = cz;
      g.add(boom);
    }

    // Fishing mast & twin warm basnig night-fishing lanterns
    const mast = new THREE.Mesh(fishingMastGeo, weatheredTimberMat);
    mast.position.set(0, 0.66, 0.42);
    const lanternFore = new THREE.Mesh(lanternBulbGeo, fishingLanternMat);
    lanternFore.position.set(0, 0.36, 1.12);
    const lanternMast = new THREE.Mesh(lanternBulbGeo, fishingLanternMat);
    lanternMast.position.set(0, 1.12, 0.42);

    // Insulated fish catch cooler on foredeck
    const cooler = new THREE.Mesh(catchTubGeo, tarpOrangeMat);
    cooler.position.set(0, 0.28, 0.68);

    const wake = new THREE.Mesh(bangkaWakeGeo, wakeFoamMat);
    wake.renderOrder = 2;

    hull.castShadow = !isSoftwareGl;
    g.add(
      hull,
      trim,
      cabin,
      cabWin,
      canopy,
      katigPort,
      katigStbd,
      mast,
      lanternFore,
      lanternMast,
      cooler,
      wake
    );
    return g;
  };

  const buildFishingTrawlerInstance = (paletteIdx: number): THREE.Group => {
    const g = new THREE.Group();
    const hullMats = [trawlerTealHullMat, trawlerBlueHullMat, seafoamHullMat];
    const hMat = hullMats[paletteIdx % hullMats.length];

    const hull = new THREE.Mesh(trawlerHullGeo, hMat);
    const deck = new THREE.Mesh(trawlerDeckGeo, weatheredTimberMat);
    const wheelhouse = new THREE.Mesh(trawlerWheelhouseGeo, yachtHullWhiteMat);
    const bridgeGlass = new THREE.Mesh(trawlerBridgeGlassGeo, cabinWindowMat);

    // Stern steel A-frame fishing gantry + angled purse-seine net derrick boom
    for (const gx of [-0.26, 0.26]) {
      const leg = new THREE.Mesh(gantryLegGeo, stainlessChromeMat);
      leg.position.set(gx, 0.68, -0.78);
      leg.rotation.z = gx > 0 ? 0.22 : -0.22;
      leg.rotation.x = -0.14;
      g.add(leg);
    }
    const boom = new THREE.Mesh(netBoomGeo, marigoldHullMat);
    boom.position.set(0, 0.88, -0.52);
    boom.rotation.x = -0.68;

    // Purse-seine net mound on aft working deck + bright float buoys
    const netMound = new THREE.Mesh(seineNetMoundGeo, seineNetMat);
    netMound.position.set(0, 0.36, -0.96);

    const tub1 = new THREE.Mesh(catchTubGeo, tarpOrangeMat);
    tub1.position.set(-0.16, 0.34, -0.35);
    const tub2 = new THREE.Mesh(catchTubGeo, tarpBlueMat);
    tub2.position.set(0.16, 0.34, -0.35);

    const mastLight = new THREE.Mesh(lanternBulbGeo, fishingLanternMat);
    mastLight.position.set(0, 1.14, -0.84);

    const wake = new THREE.Mesh(trawlerWakeGeo, wakeFoamMat);
    wake.renderOrder = 2;

    hull.castShadow = !isSoftwareGl;
    wheelhouse.castShadow = !isSoftwareGl;
    g.add(
      hull,
      deck,
      wheelhouse,
      bridgeGlass,
      boom,
      netMound,
      tub1,
      tub2,
      mastLight,
      wake
    );
    return g;
  };

  const buildSamalFerryInstance = (paletteIdx: number): THREE.Group => {
    const g = new THREE.Group();
    const hullMats = [navyStripeMat, crimsonHullMat];
    const hMat = hullMats[paletteIdx % hullMats.length];

    const hull = new THREE.Mesh(ferryHullGeo, hMat);
    const mainCabin = new THREE.Mesh(ferryMainCabinGeo, yachtHullWhiteMat);
    const upperCabin = new THREE.Mesh(ferryUpperCabinGeo, yachtHullWhiteMat);
    const lowerWin = new THREE.Mesh(ferryWindowsBandGeo, cabinWindowMat);
    const upperWin = new THREE.Mesh(ferryUpperWinBandGeo, cabinWindowMat);
    const pilothouse = new THREE.Mesh(ferryPilothouseGeo, yachtHullWhiteMat);
    const bridgeWin = new THREE.Mesh(ferryBridgeWinGeo, yachtGlassMat);

    // Twin raked exhaust funnels aft
    for (const fx of [-0.36, 0.36]) {
      const funnel = new THREE.Mesh(ferryFunnelGeo, hMat);
      funnel.position.set(fx, 1.66, -1.25);
      funnel.rotation.x = -0.18;
      g.add(funnel);
    }

    // Forward radar mast + port/starboard bridge wing navigation lights
    const radarMast = new THREE.Mesh(fishingMastGeo, yachtHullWhiteMat);
    radarMast.position.set(0, 2.12, 0.92);
    const portLight = new THREE.Mesh(lanternBulbGeo, portRedLightMat);
    portLight.position.set(-0.98, 1.78, 0.88);
    const stbdLight = new THREE.Mesh(lanternBulbGeo, stbdGreenLightMat);
    stbdLight.position.set(0.98, 1.78, 0.88);

    // SOLAS white cylindrical life-raft canisters along hull sides
    for (const side of [-0.86, 0.86]) {
      for (const lz of [-0.85, 0.15]) {
        const raft = new THREE.Mesh(lifeRaftGeo, yachtHullWhiteMat);
        raft.position.set(side, 1.06, lz);
        g.add(raft);
      }
    }

    // Dark vehicle RoRo stern & bow ramp visors
    const sternDeck = new THREE.Mesh(
      track(new THREE.BoxGeometry(1.42, 0.08, 0.62)),
      workDeckSteelMat
    );
    sternDeck.position.set(0, 0.47, -2.35);

    const wake = new THREE.Mesh(ferryWakeGeo, wakeFoamMat);
    wake.renderOrder = 2;

    hull.castShadow = !isSoftwareGl;
    mainCabin.castShadow = !isSoftwareGl;
    g.add(
      hull,
      mainCabin,
      upperCabin,
      lowerWin,
      upperWin,
      pilothouse,
      bridgeWin,
      radarMast,
      portLight,
      stbdLight,
      sternDeck,
      wake
    );
    return g;
  };

  const buildFastCraftInstance = (paletteIdx: number): THREE.Group => {
    const g = new THREE.Group();
    const liveryMats = [cobaltHullMat, tarpOrangeMat, seafoamHullMat];
    const stripeMat = liveryMats[paletteIdx % liveryMats.length];

    // Port & Starboard wave-piercing aluminum demi-hulls
    const portHull = new THREE.Mesh(fastCraftDemiHullGeo, yachtHullWhiteMat);
    portHull.position.x = -0.48;
    const stbdHull = new THREE.Mesh(fastCraftDemiHullGeo, yachtHullWhiteMat);
    stbdHull.position.x = 0.48;

    // Wide bridgedeck passenger salon + wraparound smoked glazing + fast-craft livery stripe
    const cabin = new THREE.Mesh(fastCraftBridgedeckGeo, yachtHullWhiteMat);
    const windowBand = new THREE.Mesh(fastCraftWindowBandGeo, yachtGlassMat);
    const stripe = new THREE.Mesh(fastCraftStripeGeo, stripeMat);

    // Elevated forward command bridge + wraparound glazing
    const wheelhouse = new THREE.Mesh(fastCraftWheelhouseGeo, yachtHullWhiteMat);
    const bridgeWin = new THREE.Mesh(fastCraftBridgeWinGeo, yachtGlassMat);

    // Twin stern waterjet propulsion nozzles
    const portJet = new THREE.Mesh(fastCraftWaterjetGeo, stainlessChromeMat);
    portJet.position.set(-0.48, 0.08, -1.98);
    const stbdJet = new THREE.Mesh(fastCraftWaterjetGeo, stainlessChromeMat);
    stbdJet.position.set(0.48, 0.08, -1.98);

    // Raked aerodynamic radar mast + SOLAS canisters + port/starboard navigation lights
    const mast = new THREE.Mesh(yachtArchStrutGeo, stainlessChromeMat);
    mast.position.set(0, 1.24, 0.18);
    mast.rotation.x = -0.28;

    for (const side of [-0.66, 0.66]) {
      const raft = new THREE.Mesh(lifeRaftGeo, yachtHullWhiteMat);
      raft.position.set(side, 0.76, -1.18);
      g.add(raft);
    }

    const portLight = new THREE.Mesh(lanternBulbGeo, portRedLightMat);
    portLight.scale.setScalar(0.75);
    portLight.position.set(-0.52, 1.06, 0.52);
    const stbdLight = new THREE.Mesh(lanternBulbGeo, stbdGreenLightMat);
    stbdLight.scale.setScalar(0.75);
    stbdLight.position.set(0.52, 1.06, 0.52);

    const wake = new THREE.Mesh(fastCraftWakeGeo, wakeFoamMat);
    wake.name = 'kelvin-wake';
    wake.renderOrder = 2;

    cabin.castShadow = !isSoftwareGl;
    portHull.castShadow = !isSoftwareGl;
    stbdHull.castShadow = !isSoftwareGl;

    g.add(
      portHull,
      stbdHull,
      cabin,
      windowBand,
      stripe,
      wheelhouse,
      bridgeWin,
      portJet,
      stbdJet,
      mast,
      portLight,
      stbdLight,
      wake
    );
    return g;
  };

  const buildCargoShipInstance = (paletteIdx: number): THREE.Group => {
    const g = new THREE.Group();
    const hullMats = [navyStripeMat, trawlerTealHullMat, trawlerBlueHullMat];
    const stackMats = [
      cobaltHullMat,
      crimsonHullMat,
      marigoldHullMat,
      seafoamHullMat,
      tarpOrangeMat,
    ];
    const hMat = hullMats[paletteIdx % hullMats.length];

    const hull = new THREE.Mesh(cargoShipHullGeo, hMat);
    const bootBelt = new THREE.Mesh(cargoShipBootGeo, crimsonHullMat);
    const bulbBow = new THREE.Mesh(cargoBulbBowGeo, crimsonHullMat);
    bulbBow.position.set(0, 0.04, 3.42);

    const weatherDeck = new THREE.Mesh(cargoWeatherDeckGeo, workDeckSteelMat);
    const forecastle = new THREE.Mesh(cargoForecastleGeo, hMat);

    // Three multi-tier colorful ISO shipping container bays along the cargo hold
    const bayPositionsZ = [-1.18, 0.12, 1.42];
    for (let b = 0; b < bayPositionsZ.length; b++) {
      const bz = bayPositionsZ[b];
      const lowerBay = new THREE.Mesh(
        cargoContainerBayWideGeo,
        stackMats[(paletteIdx + b) % stackMats.length]
      );
      lowerBay.position.set(0, 0.96, bz);
      lowerBay.castShadow = !isSoftwareGl;
      g.add(lowerBay);

      const upperBay = new THREE.Mesh(
        cargoContainerBayUpperGeo,
        stackMats[(paletteIdx + b + 2) % stackMats.length]
      );
      upperBay.position.set((b % 2 === 0 ? 1 : -1) * 0.18, 1.46, bz);
      g.add(upperBay);
    }

    // Geared midships cargo crane pedestal + angled derrick boom
    const cranePost = new THREE.Mesh(cargoCranePedestalGeo, yachtHullChampagneMat);
    cranePost.position.set(0, 1.08, 0.78);
    const craneBoom = new THREE.Mesh(netBoomGeo, marigoldHullMat);
    craneBoom.scale.set(1.15, 1.38, 1.15);
    craneBoom.position.set(0, 1.62, 1.22);
    craneBoom.rotation.x = 0.92;

    // Aft 4-deck white accommodation tower, overhanging bridge wings & raked funnel
    const deckhouse = new THREE.Mesh(cargoDeckhouseGeo, yachtHullWhiteMat);
    const accomWin = new THREE.Mesh(cargoAccomWinGeo, cabinWindowMat);
    const bridgeWings = new THREE.Mesh(cargoBridgeWingsGeo, yachtHullWhiteMat);
    const bridgeGlass = new THREE.Mesh(cargoBridgeGlassGeo, yachtGlassMat);

    const funnel = new THREE.Mesh(cargoFunnelGeo, tarpOrangeMat);
    funnel.position.set(0, 2.34, -2.72);
    funnel.rotation.x = -0.16;

    const radarMast = new THREE.Mesh(fishingMastGeo, stainlessChromeMat);
    radarMast.position.set(0, 2.78, -2.12);
    const bowMast = new THREE.Mesh(fishingMastGeo, yachtHullWhiteMat);
    bowMast.scale.set(0.85, 0.78, 0.85);
    bowMast.position.set(0, 1.24, 3.05);

    const portLight = new THREE.Mesh(lanternBulbGeo, portRedLightMat);
    portLight.position.set(-1.2, 2.38, -2.05);
    const stbdLight = new THREE.Mesh(lanternBulbGeo, stbdGreenLightMat);
    stbdLight.position.set(1.2, 2.38, -2.05);

    const wake = new THREE.Mesh(cargoShipWakeGeo, wakeFoamMat);
    wake.name = 'kelvin-wake';
    wake.renderOrder = 2;

    hull.castShadow = !isSoftwareGl;
    deckhouse.castShadow = !isSoftwareGl;

    g.add(
      hull,
      bootBelt,
      bulbBow,
      weatherDeck,
      forecastle,
      cranePost,
      craneBoom,
      deckhouse,
      accomWin,
      bridgeWings,
      bridgeGlass,
      funnel,
      radarMast,
      bowMast,
      portLight,
      stbdLight,
      wake
    );
    return g;
  };

  // =========================================================================
  // 4. SPAWN ALL ROUTE AGENTS & PRE-SAMPLE CLOSED SEA LOOPS
  // =========================================================================
  interface VesselRuntimeAgent {
    loop: SampledMarineLoop;
    vesselGroup: THREE.Group;
    wakeMesh: THREE.Mesh | null;
    poseScratch: EvaluatedVesselPose;
    prevHeadingRad: number;
  }

  const agents: VesselRuntimeAgent[] = [];
  const sampledLoops: SampledMarineLoop[] = [];

  for (const spec of routes) {
    const loop = sampleClosedMarineLoop(spec, 24);
    sampledLoops.push(loop);

    let vesselGroup: THREE.Group;
    switch (spec.kind) {
      case 'yacht':
        vesselGroup = buildYachtInstance(spec.paletteIndex);
        break;
      case 'fishing-outrigger':
        vesselGroup = buildOutriggerFishingInstance(spec.paletteIndex);
        break;
      case 'fishing-trawler':
        vesselGroup = buildFishingTrawlerInstance(spec.paletteIndex);
        break;
      case 'ferry':
        vesselGroup = buildSamalFerryInstance(spec.paletteIndex);
        break;
      case 'fast-craft':
        vesselGroup = buildFastCraftInstance(spec.paletteIndex);
        break;
      case 'cargo-ship':
        vesselGroup = buildCargoShipInstance(spec.paletteIndex);
        break;
    }

    // Locate the vessel's Kelvin wake child mesh so we can counter-level pitch/roll onto the exact sea plane!
    let wakeMesh: THREE.Mesh | null = null;
    for (let c = vesselGroup.children.length - 1; c >= 0; c--) {
      const ch = vesselGroup.children[c] as THREE.Mesh;
      if (ch.isMesh && ch.material === wakeFoamMat) {
        wakeMesh = ch;
        wakeMesh.rotation.order = 'ZXY';
        wakeMesh.frustumCulled = false;
        break;
      }
    }

    // CRITICAL: Euler order 'YXZ' applies Yaw (heading around world Y) FIRST,
    // followed by local Pitch (X) and local Roll (Z), preventing any 180-degree capsize!
    vesselGroup.rotation.order = 'YXZ';
    vesselGroup.scale.setScalar(spec.scale);
    vesselGroup.name = spec.id;
    group.add(vesselGroup);

    const poseScratch: EvaluatedVesselPose = {
      x: 0,
      y: 0,
      z: 0,
      tx: 0,
      tz: 1,
      headingRad: 0,
      pitchRad: 0,
      rollRad: 0,
    };
    evaluateMarineVesselPose(loop, 0, poseScratch);
    vesselGroup.position.set(poseScratch.x, poseScratch.y, poseScratch.z);
    vesselGroup.rotation.set(
      poseScratch.pitchRad,
      poseScratch.headingRad,
      poseScratch.rollRad
    );
    if (wakeMesh) {
      wakeMesh.position.y = (0.026 - poseScratch.y) / spec.scale;
      wakeMesh.rotation.set(-poseScratch.pitchRad, 0, -poseScratch.rollRad);
    }

    agents.push({
      loop,
      vesselGroup,
      wakeMesh,
      poseScratch,
      prevHeadingRad: poseScratch.headingRad,
    });
  }

  let prevElapsed = 0;

  const update = (elapsedSeconds: number, nightStrength: number) => {
    if (!group.visible) return;

    const dt = Math.max(0.001, Math.min(0.25, Math.abs(elapsedSeconds - prevElapsed) || 0.016));
    prevElapsed = elapsedSeconds;

    yachtGlassMat.emissiveIntensity = 0.06 + nightStrength * 2.1;
    cabinWindowMat.emissiveIntensity = 0.08 + nightStrength * 2.5;
    fishingLanternMat.emissiveIntensity = 0.35 + nightStrength * 3.8;
    portRedLightMat.emissiveIntensity = 0.65 + nightStrength * 2.4;
    stbdGreenLightMat.emissiveIntensity = 0.65 + nightStrength * 2.4;
    wakeTimeUniform.value = elapsedSeconds;
    wakeNightUniform.value = nightStrength;

    for (let i = 0; i < agents.length; i++) {
      const a = agents[i];
      const p = evaluateMarineVesselPose(a.loop, elapsedSeconds, a.poseScratch);
      a.vesselGroup.position.set(p.x, p.y, p.z);
      a.vesselGroup.rotation.set(p.pitchRad, p.headingRad, p.rollRad);

      if (a.wakeMesh) {
        let dHead = p.headingRad - a.prevHeadingRad;
        while (dHead > Math.PI) dHead -= Math.PI * 2;
        while (dHead < -Math.PI) dHead += Math.PI * 2;
        a.prevHeadingRad = p.headingRad;
        const turnYawSkew = Math.max(-0.08, Math.min(0.08, (dHead / dt) * 0.22));

        // Keep the entire Kelvin V-wake horizontal at world Y ~ 0.026..0.038 above sea level
        // so bow-up vessel pitch never submerges the trailing wake beneath the Y = 0 ocean mesh!
        a.wakeMesh.position.y = (0.026 - p.y) / a.loop.spec.scale;
        a.wakeMesh.rotation.set(-p.pitchRad, -turnYawSkew, -p.rollRad);
      }
    }
  };

  const setVisible = (visible: boolean) => {
    group.visible = visible;
  };

  const dispose = () => {
    for (const d of disposables) d.dispose();
  };

  return {
    group,
    sampledLoops,
    update,
    setVisible,
    dispose,
  };
}
