import type {
  CameraState,
  ItineraryStop,
  MapLabelCategory,
  VistaPreset,
} from '../types/explorer';
import { clampCameraState } from '../utils/camera';
import { sampleElevationAtLatLng } from './davaoGeo';

export interface ExplorationAttraction {
  id: string;
  name: string;
  subtitle: string;
  description: string;
  lat: number;
  lng: number;
  labelCategory: MapLabelCategory;
  range: number;
  heading: number;
  tilt: number;
  fov?: number;
  altitudeOffsetMeters?: number;
  durationMillis?: number;
}

export interface ExplorationArea {
  id: string;
  name: string;
  shortLabel: string;
  districtSpan: string;
  summary: string;
  overviewPreset: VistaPreset;
  thingsToDo: string[];
  attractions: ExplorationAttraction[];
}

export const EXPLORATION_AREAS: ReadonlyArray<ExplorationArea> = [
  // =========================================================================
  // 1. DOWNTOWN POBLACION & CIVIC CORE
  // =========================================================================
  {
    id: 'downtown-poblacion',
    name: 'Downtown Poblacion & Civic Core',
    shortLabel: 'Downtown Poblacion',
    districtSpan: 'San Pedro · Roxas Ave · Bankerohan',
    summary:
      'Davao’s walkable historic, civic, and street-food heart framed by People’s Park, San Pedro Cathedral, City Hall, and the lower Davao River.',
    overviewPreset: {
      id: 'area-downtown-poblacion',
      name: 'Downtown Poblacion Overview',
      subtitle: 'Block-by-block sweep over People’s Park, San Pedro St, Roxas Ave & Bankerohan',
      camera: {
        center: { lat: 7.0688, lng: 125.6096, altitude: 32 },
        range: 1450,
        heading: 42,
        tilt: 64,
        roll: 0,
        fov: 44,
      },
      durationMillis: 2800,
    },
    thingsToDo: [
      'Stroll beneath the sculpted Durian Dome, indigenous Lumad statues, and rainforest gardens inside People’s Park.',
      'Sample charcoal-grilled seafood, chicken inasal, and fresh durian along the bustling Roxas Avenue Night Market.',
      'Tour Spanish-era heritage around San Pedro Cathedral, neoclassical Davao City Hall, Rizal Park, and Museo Dabawenyo.',
      'Shop Mindanao handwoven malong textiles, brassware, and South Sea pearls at Poblacion Market Central.',
      'Browse overflowing stalls of Puyat durian, pomelo, mangosteen, and marang at Bankerohan Public Market.',
    ],
    attractions: [
      {
        id: 'dt-peoples-park',
        name: "People's Park Davao & Durian Dome",
        subtitle: 'Urban Rainforest Park · Palma Gil St',
        description:
          'Four-hectare urban garden anchored by the iconic white Durian Dome, dancing fountain plaza, and Mindanao tribal sculptures.',
        lat: 7.07039,
        lng: 125.60811,
        labelCategory: 'park',
        range: 360,
        heading: 38,
        tilt: 60,
        altitudeOffsetMeters: 18,
      },
      {
        id: 'dt-san-pedro-cathedral',
        name: 'San Pedro Cathedral',
        subtitle: 'Historic Cathedral · San Pedro St',
        description:
          'Davao’s oldest church (founded 1847), celebrated for its modernist vinta-prow curved roof and coral-stone bellfry.',
        lat: 7.06473,
        lng: 125.60951,
        labelCategory: 'landmark',
        range: 340,
        heading: 52,
        tilt: 60,
        altitudeOffsetMeters: 18,
      },
      {
        id: 'dt-city-hall-rizal-park',
        name: 'Davao City Hall & Rizal Park',
        subtitle: 'Civic Heritage Plaza · San Pedro St',
        description:
          '1926 neoclassical City Hall facing palm-lined Rizal Park, Quezon Park, and the historic kilometer-zero civic square.',
        lat: 7.06435,
        lng: 125.60855,
        labelCategory: 'landmark',
        range: 360,
        heading: 66,
        tilt: 61,
        altitudeOffsetMeters: 18,
      },
      {
        id: 'dt-museo-dabawenyo-osmena',
        name: 'Museo Dabawenyo & Osmeña Park',
        subtitle: 'Cultural Museum & Plaza · C.M. Recto',
        description:
          'Heritage civic green and galleries showcasing Davao’s 11 ethnolinguistic Moro and Lumad communities and pioneer history.',
        lat: 7.06361,
        lng: 125.60928,
        labelCategory: 'park',
        range: 380,
        heading: 34,
        tilt: 61,
        altitudeOffsetMeters: 18,
      },
      {
        id: 'dt-roxas-night-market',
        name: 'Roxas Avenue Night Market & Ateneo',
        subtitle: 'Street Food Boulevard · Roxas Ave',
        description:
          'Tree-lined university avenue that transforms nightly into Mindanao’s most famous open-air street food and massage promenade.',
        lat: 7.0714,
        lng: 125.6134,
        labelCategory: 'dining',
        range: 420,
        heading: 332,
        tilt: 63,
        altitudeOffsetMeters: 20,
      },
      {
        id: 'dt-poblacion-market-central',
        name: 'Poblacion Market Central & Freedom Park',
        subtitle: 'Artisan Souvenirs & Plaza · C. Bangoy St',
        description:
          'Modern cultural bazaar housing the legacy Aldevinco textile, pearl, and Mindanao craft merchants beside Freedom Park.',
        lat: 7.07278,
        lng: 125.61159,
        labelCategory: 'business',
        range: 380,
        heading: 28,
        tilt: 61,
        altitudeOffsetMeters: 20,
      },
      {
        id: 'dt-marco-polo-apo-view',
        name: 'Marco Polo & Apo View Heritage Block',
        subtitle: 'Skyline Hotels · C.M. Recto & J. Camus',
        description:
          'Twin downtown hospitality landmarks anchoring the commercial crossroads of C.M. Recto Avenue and Bonifacio Street.',
        lat: 7.07206,
        lng: 125.61128,
        labelCategory: 'resort',
        range: 430,
        heading: 56,
        tilt: 63,
        altitudeOffsetMeters: 28,
      },
      {
        id: 'dt-bankerohan-market',
        name: 'Bankerohan Fruit & Public Market',
        subtitle: '24-Hour Fruit Hub · Quirino Ave & Davao River',
        description:
          'Sprawling riverside wholesale and retail market famed for fresh durian, native hot sikwate chocolate, and bulalo stalls.',
        lat: 7.0685,
        lng: 125.6018,
        labelCategory: 'business',
        range: 460,
        heading: 248,
        tilt: 63,
        altitudeOffsetMeters: 18,
      },
      {
        id: 'dt-dbone-collector',
        name: "D' Bone Collector Museum",
        subtitle: 'Natural History Museum · Bucana–San Pedro Ext',
        description:
          'Three-story educational collection of over 700 preserved marine, avian, and terrestrial skeletons including sperm whales.',
        lat: 7.06107,
        lng: 125.61261,
        labelCategory: 'landmark',
        range: 390,
        heading: 78,
        tilt: 62,
        altitudeOffsetMeters: 16,
      },
    ],
  },

  // =========================================================================
  // 2. CHINATOWN, STA. ANA WHARF & MAGSAYSAY WATERFRONT
  // =========================================================================
  {
    id: 'chinatown-sta-ana-waterfront',
    name: 'Chinatown, Sta. Ana Wharf & Magsaysay Park',
    shortLabel: 'Chinatown & Sta. Ana',
    districtSpan: 'Magsaysay Ave · Uyanguren · Sta. Ana · Agdao',
    summary:
      'Mindanao’s largest Chinatown meeting Davao’s historic maritime port—home to ornate friendship arches, seaside Magsaysay Park, Kadayawan tribal houses, and sidewalk durian stalls.',
    overviewPreset: {
      id: 'area-chinatown-sta-ana',
      name: 'Chinatown & Sta. Ana Waterfront Overview',
      subtitle: 'Bayfront sweep over Magsaysay Park, Durian Market, Chinatown Arch & Sta. Ana Twin Piers',
      camera: {
        center: { lat: 7.0754, lng: 125.6258, altitude: 22 },
        range: 1080,
        heading: 58,
        tilt: 62,
        roll: 0,
        fov: 44,
      },
      durationMillis: 2800,
    },
    thingsToDo: [
      'Feast on freshly cracked Puyat and Arancillo durian at the open-air Magsaysay Fruit Vendors sidewalk tables.',
      'Explore the 11 traditional Moro and Lumad stilt and bamboo houses at the Kadayawan Cultural Village inside Magsaysay Park.',
      'Walk beneath the Davao Chinatown Unity Arch along Quezon Blvd and Uyanguren for dim sum, hopia, and wholesale bazaars.',
      'Watch wooden island bancas and Talikud passenger boats load along historic Sta. Ana Port & Twin Piers.',
      'Visit serene Lon Wa Buddhist Temple on Cabaguio Avenue to admire its golden Buddha hall and Italian marble courtyard.',
    ],
    attractions: [
      {
        id: 'csa-magsaysay-park',
        name: 'Ramon Magsaysay Park & Amphitheater',
        subtitle: 'Bayfront Heritage Park · Quezon Blvd',
        description:
          'Three-hectare waterfront park featuring the 1960 Magsaysay obelisk monument, skating rink, seawall promenade, and open-air amphitheater.',
        lat: 7.07368,
        lng: 125.62563,
        labelCategory: 'park',
        range: 280,
        heading: 62,
        tilt: 58,
        altitudeOffsetMeters: 14,
      },
      {
        id: 'csa-durian-market',
        name: 'Magsaysay Park Durian & Fruit Stalls',
        subtitle: 'Iconic Fruit Market · Leon Garcia & Quezon Blvd',
        description:
          'Street-facing row of fruit stalls piled high with spiky Davao durian, mangosteen, lanzones, and pomelo.',
        lat: 7.07462,
        lng: 125.62518,
        labelCategory: 'dining',
        range: 220,
        heading: 54,
        tilt: 55,
        altitudeOffsetMeters: 12,
      },
      {
        id: 'csa-kadayawan-village',
        name: 'Kadayawan 11-Tribe Cultural Village',
        subtitle: 'Indigenous Architecture · Magsaysay Park',
        description:
          'Authentic cluster of 11 traditional houses built by Davao’s Ata, Bagobo-Klata, Tagabawa, Matigsalug, Obo Manuvu, and Moro tribes.',
        lat: 7.07505,
        lng: 125.62618,
        labelCategory: 'landmark',
        range: 240,
        heading: 72,
        tilt: 56,
        altitudeOffsetMeters: 12,
      },
      {
        id: 'csa-chinatown-arch',
        name: 'Davao Chinatown Unity Arch & Uyanguren',
        subtitle: '44-Hectare Chinatown · Ramon Magsaysay Ave',
        description:
          'Pagoda-roofed red-and-gold gateway marking Mindanao’s premier Chinese-Filipino trading boulevard and culinary strip.',
        lat: 7.07435,
        lng: 125.62445,
        labelCategory: 'landmark',
        range: 250,
        heading: 288,
        tilt: 58,
        altitudeOffsetMeters: 14,
      },
      {
        id: 'csa-sta-ana-wharf',
        name: 'Sta. Ana Port & Twin Finger Piers',
        subtitle: 'Historic Island Ferry Port · Sta. Ana Ave',
        description:
          'Historic harbor gateway with twin concrete piers where day-trippers board boats for Talikud Island and Kaputian.',
        lat: 7.07675,
        lng: 125.62715,
        labelCategory: 'landmark',
        range: 420,
        heading: 78,
        tilt: 61,
        altitudeOffsetMeters: 14,
      },
      {
        id: 'csa-coast-guard-promenade',
        name: 'Philippine Coast Guard & Sta. Ana Seawall',
        subtitle: 'Maritime Station · Sta. Ana Harbor',
        description:
          'Harborfront maritime operations station overlooking anchored inter-island vessels and Pakiputan Strait.',
        lat: 7.0779,
        lng: 125.627,
        labelCategory: 'landmark',
        range: 380,
        heading: 96,
        tilt: 60,
        altitudeOffsetMeters: 14,
      },
      {
        id: 'csa-agdao-market',
        name: 'Agdao Public Market & District Center',
        subtitle: 'Local Seafood & Produce Hub · Lapu-Lapu St',
        description:
          'Lively neighborhood market district celebrated for fresh Gulf tuna cuts, kinilaw ingredients, and native delicacies.',
        lat: 7.08127,
        lng: 125.62221,
        labelCategory: 'business',
        range: 460,
        heading: 42,
        tilt: 62,
        altitudeOffsetMeters: 16,
      },
      {
        id: 'csa-lon-wa-temple',
        name: 'Lon Wa Buddhist Temple',
        subtitle: 'Largest Buddhist Temple in Mindanao · Cabaguio Ave',
        description:
          'Tranquil Mahayana Buddhist sanctuary adorned with carved dragons, bonsai courtyards, and a gold-leaf Guan Yin statue.',
        lat: 7.09547,
        lng: 125.6207,
        labelCategory: 'landmark',
        range: 420,
        heading: 38,
        tilt: 61,
        altitudeOffsetMeters: 18,
      },
    ],
  },

  // =========================================================================
  // 3. COASTAL BYPASS, TIMES BEACH & BUCANA WATERFRONT
  // =========================================================================
  {
    id: 'coastal-esplanade-times-beach',
    name: 'Coastal Bypass, Times Beach & Bucana Waterfront',
    shortLabel: 'Coastal Road & Times Beach',
    districtSpan: 'Bucana · Times Beach · Ecoland · Bago Aplaya',
    summary:
      'Davao’s modern 4-lane oceanfront boulevard sweeping across the Bucana Cable-Stayed Bridge, Times Beach Rotunda, shaded coastal esplanades, and seaside seafood strips.',
    overviewPreset: {
      id: 'area-coastal-times-beach',
      name: 'Davao Coastal Road & Times Beach Overview',
      subtitle: 'Oceanfront glide along Bucana Bridge, Coastal Esplanade, Times Beach Rotunda & Bago Aplaya',
      camera: {
        center: { lat: 7.0495, lng: 125.6015, altitude: 28 },
        range: 1950,
        heading: 36,
        tilt: 67,
        roll: 0,
        fov: 45,
      },
      durationMillis: 2900,
    },
    thingsToDo: [
      'Walk, jog, or cycle the palm-lined Davao Coastal Road Esplanade at late afternoon with open Davao Gulf breezes.',
      'Cross the iconic cable-stayed Bucana Bridge spanning the mouth of the Davao River.',
      'Pause at the landscaped Times Beach Rotunda & Coastal Esplanade seawall pavilions overlooking gulf waters.',
      'Dine al fresco on grilled tuna panga, baked scallops, and garlic crab along Bogsers & Times Beach Seafood Strip.',
      'Catch sunset views further south along Talomo Beach, Bago Aplaya Esplanade, and Dumoy’s resort shoreline.',
    ],
    attractions: [
      {
        id: 'ctb-times-beach-rotunda',
        name: 'Times Beach Rotunda & Coastal Esplanade',
        subtitle: 'Circular Waterfront Roundabout · Matina Aplaya',
        description:
          'Landscaped circular coastal roundabout with flared Y-splitter approaches, terracotta seawall promenade, and twin rock breakwaters.',
        lat: 7.0432,
        lng: 125.59195,
        labelCategory: 'park',
        range: 275,
        heading: 168,
        tilt: 56,
        altitudeOffsetMeters: 10,
      },
      {
        id: 'ctb-bogsers-seafood-strip',
        name: 'Bogsers & Times Beach Seafood Strip',
        subtitle: 'Coastal Dampa Dining · Times Beach Rd',
        description:
          'Beloved seaside dining row serving charcoal-grilled Davao tuna belly, kinilaw, and fresh Davao Gulf shellfish.',
        lat: 7.04328,
        lng: 125.59066,
        labelCategory: 'dining',
        range: 240,
        heading: 82,
        tilt: 54,
        altitudeOffsetMeters: 10,
      },
      {
        id: 'ctb-coastal-esplanade-ecoland',
        name: 'Davao Coastal Road Esplanade',
        subtitle: 'Linear Oceanfront Park · Ecoland–Bucana',
        description:
          'Wide seaside promenade, dedicated bike lanes, and pocket parks tracing the curve of Davao Gulf.',
        lat: 7.0492,
        lng: 125.6022,
        labelCategory: 'park',
        range: 520,
        heading: 38,
        tilt: 63,
        altitudeOffsetMeters: 14,
      },
      {
        id: 'ctb-bucana-bridge',
        name: 'Bucana Cable-Stayed Bridge & River Mouth',
        subtitle: '3-Pylon Extradosed Estuary Crossing · Bucana',
        description:
          'Four-lane extradosed coastal highway bridge with three twin-blade river-mouth pylons spanning where the Davao River meets Davao Gulf.',
        lat: 7.04731,
        lng: 125.60718,
        labelCategory: 'landmark',
        range: 460,
        heading: 142,
        tilt: 64,
        altitudeOffsetMeters: 16,
      },
      {
        id: 'ctb-roxas-coastal-rotunda',
        name: 'Roxas Coastal Rotunda & Quezon Junction',
        subtitle: 'Northern Coastal Gateway · Poblacion Coast',
        description:
          'Circular waterfront interchange linking the Davao City Coastal Bypass Road directly into Roxas Avenue and Magsaysay Park.',
        lat: 7.06372,
        lng: 125.61817,
        labelCategory: 'street',
        range: 320,
        heading: 45,
        tilt: 56,
        altitudeOffsetMeters: 12,
      },
      {
        id: 'ctb-sm-city-ecoland',
        name: 'SM City Davao (Ecoland)',
        subtitle: 'Southern Shopping & Transit Hub · Quimpo Blvd',
        description:
          'Major southern Davao retail and entertainment complex minutes inland from Times Beach and Ecoland Bus Terminal.',
        lat: 7.04906,
        lng: 125.5885,
        labelCategory: 'business',
        range: 520,
        heading: 142,
        tilt: 62,
        altitudeOffsetMeters: 20,
      },
      {
        id: 'ctb-talomo-bonguyan',
        name: 'Talomo & Bonguyan Beachfront',
        subtitle: 'Historic WWII Landing Coast · Talomo',
        description:
          'Breezy volcanic-sand shoreline and coastal resorts where Davao’s western bypass meets Talomo Bay.',
        lat: 7.04133,
        lng: 125.58057,
        labelCategory: 'resort',
        range: 580,
        heading: 195,
        tilt: 64,
        altitudeOffsetMeters: 14,
      },
      {
        id: 'ctb-bago-aplaya-esplanade',
        name: 'Bago Aplaya Esplanade & Dumoy Bay',
        subtitle: 'Southern Baywalk · Bago Aplaya',
        description:
          'Scenic southern coastal promenade looking across calm Dumoy waters toward Samal and Talikud Islands.',
        lat: 7.04045,
        lng: 125.53752,
        labelCategory: 'park',
        range: 720,
        heading: 128,
        tilt: 65,
        altitudeOffsetMeters: 16,
      },
      {
        id: 'ctb-mergrande-dumoy',
        name: 'Mergrande Ocean Resort (Dumoy)',
        subtitle: 'Beachfront Resort Park · Dumoy',
        description:
          'Sprawling family oceanfront resort with palm lawns, pools, and unobstructed views across Davao Gulf.',
        lat: 7.0315,
        lng: 125.5299,
        labelCategory: 'resort',
        range: 520,
        heading: 112,
        tilt: 62,
        altitudeOffsetMeters: 14,
      },
    ],
  },

  // =========================================================================
  // 4. SHRINE HILLS, JACK'S RIDGE & MATINA OVERLOOKS
  // =========================================================================
  {
    id: 'shrine-hills-matina',
    name: "Shrine Hills, Jack's Ridge & Matina Overlooks",
    shortLabel: 'Shrine Hills & Matina',
    districtSpan: 'Shrine Hills · Ma-a · Matina Crossing',
    summary:
      'Sculpted 130-meter limestone and sandstone ridge rising dramatically behind Matina and the Davao River S-bends, famed for sweeping day-and-night city panoramas.',
    overviewPreset: {
      id: 'area-shrine-hills-matina',
      name: 'Shrine Hills & City Relief Overview',
      subtitle: '130m ridge overlook facing East across Davao River, Poblacion CBD & Samal Island',
      camera: {
        center: { lat: 7.0655, lng: 125.586, altitude: 115 },
        range: 2150,
        heading: 76,
        tilt: 71,
        roll: 0,
        fov: 45,
      },
      durationMillis: 3000,
    },
    thingsToDo: [
      "Reserve a cliff-edge table at Jack's Ridge at dusk to watch downtown Davao and Samal Island light up across the gulf.",
      'Inspect World War II Japanese tunnel remnants and historic amphitheater walkways perched on Shrine Hills.',
      'Light a candle and enjoy quiet hillside breezes at the Shrine of the Holy Infant Jesus of Prague.',
      'Unwind over live acoustic sets, local craft beer, and grilled specialties at Matina Town Square (MTS).',
      'Turn camera heading West from the Shrine Hills crest to frame fiery sunsets behind Mount Apo.',
    ],
    attractions: [
      {
        id: 'shm-jacks-ridge',
        name: "Jack's Ridge Resort & Viewpoint",
        subtitle: '115m Hilltop Overlook · Shrine Hills Rd',
        description:
          'Iconic mountainside dining deck, Taklobo Restaurant, and Karlo’s Gourmet Coffee overlooking the entire Davao basin.',
        lat: 7.06626,
        lng: 125.58217,
        labelCategory: 'resort',
        range: 460,
        heading: 78,
        tilt: 68,
        altitudeOffsetMeters: 22,
      },
      {
        id: 'shm-infant-jesus-prague',
        name: 'Shrine of the Holy Infant Jesus of Prague',
        subtitle: 'Hilltop Pilgrimage Sanctuary · Shrine Hills',
        description:
          'Open-air hilltop chapel and tree-shaded prayer grounds crowning the southern crest of Shrine Hills.',
        lat: 7.0586,
        lng: 125.5902,
        labelCategory: 'landmark',
        range: 480,
        heading: 64,
        tilt: 64,
        altitudeOffsetMeters: 20,
      },
      {
        id: 'shm-west-sunset-overlook',
        name: 'Shrine Hills Western Mt. Apo Sunset Crest',
        subtitle: 'Panoramic Ridge Vista · 130m Elevation',
        description:
          'High ridge vantage facing strictly West across green foothills toward 2,954 m Mount Apo at golden hour.',
        lat: 7.0668,
        lng: 125.5845,
        labelCategory: 'park',
        range: 1650,
        heading: 262,
        tilt: 78,
        altitudeOffsetMeters: 35,
      },
      {
        id: 'shm-matina-town-square',
        name: 'Matina Town Square (MTS)',
        subtitle: 'Nightlife & Acoustic Hub · MacArthur Hwy',
        description:
          'Landmark open-air entertainment courtyard hosting homegrown Davao bands, cafés, and artisanal food stalls.',
        lat: 7.0616,
        lng: 125.5955,
        labelCategory: 'dining',
        range: 390,
        heading: 48,
        tilt: 61,
        altitudeOffsetMeters: 18,
      },
      {
        id: 'shm-nccc-maa',
        name: 'NCCC Mall Ma-a & MacArthur Junction',
        subtitle: 'Commercial Crossroads · Ma-a Rd',
        description:
          'Modern multi-level lifestyle mall anchoring the busy junction between MacArthur Highway and Ma-a Road.',
        lat: 7.06279,
        lng: 125.59367,
        labelCategory: 'business',
        range: 430,
        heading: 32,
        tilt: 62,
        altitudeOffsetMeters: 22,
      },
      {
        id: 'shm-davao-river-meander',
        name: 'Ma-a – Buhangin Davao River S-Bend',
        subtitle: 'Scenic River Valley · Ma-a',
        description:
          'Sweeping sapphire-blue meander of the Davao River curving around green riverside terraces below Shrine Hills.',
        lat: 7.0785,
        lng: 125.5965,
        labelCategory: 'park',
        range: 920,
        heading: 158,
        tilt: 66,
        altitudeOffsetMeters: 24,
      },
    ],
  },

  // =========================================================================
  // 5. LANANG RESORT COAST, BAJADA SKYLINE & SIDC BRIDGE
  // =========================================================================
  {
    id: 'lanang-bajada-waterfront',
    name: 'Lanang Resort Coast, Bajada & SIDC Bridge',
    shortLabel: 'Lanang, Bajada & SIDC Bridge',
    districtSpan: 'Obrero · Bajada · Lanang · Sasa Strait',
    summary:
      'Davao’s modern northern commercial and beachfront corridor—linking Bajada’s glass towers and malls to heritage beachfront resorts and the Samal–Davao Connector Bridge.',
    overviewPreset: {
      id: 'area-lanang-bajada-sidc',
      name: 'Lanang Coast & SIDC Bridge Overview',
      subtitle: 'Sweep across Lanang resorts, Azuela Cove & the 4-lane Samal–Davao Connector Bridge',
      camera: {
        center: { lat: 7.1015, lng: 125.651, altitude: 42 },
        range: 2450,
        heading: 32,
        tilt: 65,
        roll: 0,
        fov: 46,
      },
      durationMillis: 2900,
    },
    thingsToDo: [
      'Fly end-to-end across the 4-lane extradosed Samal–Davao Connector Bridge (SIDC) spanning Pakiputan Strait.',
      'Relax by the beachfront lagoon pool and Leandro Locsin pavilions at Waterfront Insular Hotel Davao.',
      'Dine along the seaside promenade at Azuela Cove or catch exhibitions at SM Lanang Premier & SMX Convention Center.',
      'Explore upscale shopping at Abreeza Ayala Mall and admire Aeon Towers along J.P. Laurel Avenue in Bajada.',
      'Cafe-hop and dine along tree-shaded F. Torres Street in Obrero or watch barges cross at Km 11 Sasa Wharf.',
    ],
    attractions: [
      {
        id: 'lbs-sidc-bridge',
        name: 'Samal–Davao Connector Bridge (SIDC)',
        subtitle: 'Extradosed Strait Crossing · Pakiputan Strait',
        description:
          'Landmark 3.98 km 4-lane bridge with twin 75 m pylons and 275 m marine navigation span linking Lanang to Samal.',
        lat: 7.10136,
        lng: 125.65693,
        labelCategory: 'landmark',
        range: 1450,
        heading: 22,
        tilt: 64,
        altitudeOffsetMeters: 42,
      },
      {
        id: 'lbs-waterfront-insular',
        name: 'Waterfront Insular Hotel Davao',
        subtitle: 'Beachfront Heritage Resort · Lanang',
        description:
          'Iconic 1960s National Artist Leandro Locsin beachfront resort set in coconut gardens facing Samal Island.',
        lat: 7.1068,
        lng: 125.65038,
        labelCategory: 'resort',
        range: 360,
        heading: 78,
        tilt: 60,
        altitudeOffsetMeters: 16,
      },
      {
        id: 'lbs-azuela-cove',
        name: 'Azuela Cove Waterfront Estate',
        subtitle: 'Seaside Dining & Residences · Lanang',
        description:
          '25-hectare master-planned waterside enclave with seaside dining pavilions, green lawns, and strait views.',
        lat: 7.10225,
        lng: 125.64479,
        labelCategory: 'business',
        range: 480,
        heading: 86,
        tilt: 62,
        altitudeOffsetMeters: 20,
      },
      {
        id: 'lbs-dusit-lanang',
        name: 'Dusit Thani Residence & dusitD2 Davao',
        subtitle: 'Luxury Hospitality · Maryknoll Dr, Lanang',
        description:
          'Contemporary Thai-inspired luxury hotel and residence complex near the northern Lanang shoreline.',
        lat: 7.10929,
        lng: 125.65062,
        labelCategory: 'resort',
        range: 420,
        heading: 64,
        tilt: 61,
        altitudeOffsetMeters: 22,
      },
      {
        id: 'lbs-pearl-farm-marina',
        name: 'Pearl Farm Marina Wharf & Lanang Aplaya',
        subtitle: 'Private Resort Jetty · Lanang Coast',
        description:
          'Sheltered mainland departure lounge and wooden jetty for private transfers across the gulf to Pearl Farm.',
        lat: 7.10455,
        lng: 125.65085,
        labelCategory: 'resort',
        range: 340,
        heading: 95,
        tilt: 59,
        altitudeOffsetMeters: 14,
      },
      {
        id: 'lbs-sm-lanang',
        name: 'SM Lanang Premier & Park Inn',
        subtitle: 'Lifestyle Mall & SMX Convention · J.P. Laurel Ave',
        description:
          'Premier northern Davao shopping, convention, and fountain complex connected via skybridge to Park Inn by Radisson.',
        lat: 7.0987,
        lng: 125.6316,
        labelCategory: 'business',
        range: 540,
        heading: 42,
        tilt: 62,
        altitudeOffsetMeters: 24,
      },
      {
        id: 'lbs-aeon-abreeza',
        name: 'Aeon Towers & Abreeza Ayala District',
        subtitle: 'High-Rise Business District · Bajada',
        description:
          '33-story glass skyscraper, Seda Hotel, and Abreeza Ayala Mall forming Bajada’s modern urban skyline.',
        lat: 7.0908,
        lng: 125.6114,
        labelCategory: 'landmark',
        range: 540,
        heading: 38,
        tilt: 63,
        altitudeOffsetMeters: 38,
      },
      {
        id: 'lbs-torres-culinary',
        name: 'F. Torres Street Dining Row',
        subtitle: 'Cafés & Bistros · Barrio Obrero',
        description:
          'Vibrant neighborhood gastronomy strip packed with specialty coffee roasters, dessert bars, and Davao fusion kitchens.',
        lat: 7.0815,
        lng: 125.6142,
        labelCategory: 'dining',
        range: 420,
        heading: 26,
        tilt: 61,
        altitudeOffsetMeters: 18,
      },
      {
        id: 'lbs-sasa-barge-wharf',
        name: 'Km 11 Sasa Barge & Samal Ferry Crossing',
        subtitle: 'Roll-On/Roll-Off Strait Port · Sasa',
        description:
          'Busy 10-minute maritime crossing where shuttles and barges ply the narrowest stretch of Pakiputan Strait to Babak.',
        lat: 7.1165,
        lng: 125.658,
        labelCategory: 'landmark',
        range: 640,
        heading: 76,
        tilt: 63,
        altitudeOffsetMeters: 18,
      },
    ],
  },

  // =========================================================================
  // 6. DAVAO AIRPORT (DVO), BUHANGIN & CROCODILE PARK RIVERFRONT
  // =========================================================================
  {
    id: 'airport-buhangin-riverfront',
    name: 'Davao Airport (DVO), Buhangin & Riverfront',
    shortLabel: 'DVO Airport & Riverfront',
    districtSpan: 'DVO Airport · Buhangin · Ma-a Riverfront · Panacan',
    summary:
      'Mindanao’s busiest international aviation hub (Runway 05/23) flanked by rolling Buhangin hills and the lush Davao Riverfront eco-park valley.',
    overviewPreset: {
      id: 'area-airport-buhangin',
      name: 'DVO International Airport & Buhangin Overview',
      subtitle: 'Aerial approach along 3,211m Runway 05/23, Malay-inspired Main Terminal & CAAP Tower',
      camera: {
        center: { lat: 7.1278, lng: 125.6456, altitude: 42 },
        range: 1950,
        heading: 52,
        tilt: 65,
        roll: 0,
        fov: 45,
      },
      durationMillis: 2900,
    },
    thingsToDo: [
      'Fly an approach down 3,211 m Runway 05/23 past the Malay-inspired DVO Passenger Terminal, jet bridges, and CAAP Control Tower.',
      'Visit Davao Crocodile Park & Zoo to see giant saltwater crocodiles, raptors, and cultural fire dances at Riverfront Corporate City.',
      'Walk through tropical blooms and fluttering native lepidoptera at the Davao Butterfly House in Ma-a.',
      'Explore Buhangin’s elevated residential hills and northern coastal port terminals along Panacan.',
    ],
    attractions: [
      {
        id: 'abr-dvo-runway-overview',
        name: 'Francisco Bangoy International Airport (DVO)',
        subtitle: 'Runway 05/23 & Aprons · Buhangin–Sasa',
        description:
          'Full 3,211-meter precision runway, parallel taxiways, cargo terminal, and commercial jet aprons serving Mindanao.',
        lat: 7.1278,
        lng: 125.6456,
        labelCategory: 'landmark',
        range: 1350,
        heading: 56,
        tilt: 63,
        altitudeOffsetMeters: 28,
      },
      {
        id: 'abr-dvo-main-terminal',
        name: 'DVO Main Passenger Terminal & Canopy',
        subtitle: 'Malay-Inspired Architecture · Daang Maharlika',
        description:
          'Sweeping multi-tiered Mindanao roof canopy, landside drop-off viaduct, and boarding jet bridges.',
        lat: 7.1292,
        lng: 125.6458,
        labelCategory: 'landmark',
        range: 460,
        heading: 148,
        tilt: 59,
        altitudeOffsetMeters: 22,
      },
      {
        id: 'abr-caap-tower-paf',
        name: 'CAAP Control Tower & Tactical Airbase',
        subtitle: 'Air Traffic Control · DVO Airfield',
        description:
          'Civil Aviation Authority control tower and Philippine Air Force Tactical Operations Group 11 flightline.',
        lat: 7.12758,
        lng: 125.64292,
        labelCategory: 'landmark',
        range: 440,
        heading: 118,
        tilt: 60,
        altitudeOffsetMeters: 24,
      },
      {
        id: 'abr-crocodile-park',
        name: 'Davao Crocodile Park & Riverfront City',
        subtitle: 'Wildlife & Eco-Adventure Park · Ma-a',
        description:
          'Lush river-bend conservation and family park housing saltwater crocodiles, wildlife exhibits, and riverside cafés.',
        lat: 7.09721,
        lng: 125.59898,
        labelCategory: 'park',
        range: 560,
        heading: 64,
        tilt: 62,
        altitudeOffsetMeters: 22,
      },
      {
        id: 'abr-butterfly-house',
        name: 'Davao Butterfly House & Tropical Garden',
        subtitle: 'Botanical Enclosure · Riverfront Corporate City',
        description:
          'Landscaped tropical conservatory showcasing Mindanao butterfly species, orchids, and forest walkways.',
        lat: 7.09575,
        lng: 125.59559,
        labelCategory: 'park',
        range: 420,
        heading: 48,
        tilt: 60,
        altitudeOffsetMeters: 20,
      },
      {
        id: 'abr-citygate-buhangin',
        name: 'Gaisano Grand Citygate & Buhangin Hills',
        subtitle: 'Northern Upland Hub · Tigatto–Buhangin',
        description:
          'Commercial center nestled at the foot of Buhangin and Tigatto’s green terraced hills overlooking the Davao River.',
        lat: 7.11087,
        lng: 125.6119,
        labelCategory: 'business',
        range: 580,
        heading: 38,
        tilt: 63,
        altitudeOffsetMeters: 24,
      },
      {
        id: 'abr-panacan-coast',
        name: 'Panacan Northern Port & Strait Coast',
        subtitle: 'Maritime Industrial Corridor · Panacan',
        description:
          'Northern Davao coastal gateway facing Babak and North Samal across the widening waters of Pakiputan Strait.',
        lat: 7.14613,
        lng: 125.6634,
        labelCategory: 'district',
        range: 1150,
        heading: 84,
        tilt: 65,
        altitudeOffsetMeters: 22,
      },
    ],
  },

  // =========================================================================
  // 7. SAMAL ISLAND: BABAK, LIMAO & NORTH SAMAL COVES
  // =========================================================================
  {
    id: 'samal-west-babak-north',
    name: 'Samal Island: Babak, Limao & North Coves',
    shortLabel: 'Samal · Babak & North',
    districtSpan: 'Limao · Caliclic · Babak · Tambo · San Agustin · Canibad',
    summary:
      'Samal Island’s sun-drenched western reef coast, bustling Port of Babak, world-famous Monfort Bat Sanctuary, and secluded northern yacht marinas and karst beaches.',
    overviewPreset: {
      id: 'area-samal-babak-north',
      name: 'Babak & Northern Samal Reefs Overview',
      subtitle: 'Port of Babak wharf, turquoise coral sandbars, Villarica resorts & northern coves',
      camera: {
        center: { lat: 7.1368, lng: 125.6868, altitude: 24 },
        range: 1850,
        heading: 32,
        tilt: 64,
        roll: 0,
        fov: 45,
      },
      durationMillis: 3100,
    },
    thingsToDo: [
      'Marvel at over two million Geoffroy’s rousette fruit bats roosting inside the limestone sinkholes of Monfort Bat Sanctuary.',
      'Swim and snorkel right off powdery coral beaches at Paradise Island, Costa Marina, Discovery Samal, and Bluejaz Waterpark.',
      'Stroll Babak Baywalk at sunset facing Davao’s skyline and sample crispy Samal lechon and grilled squid in Villarica.',
      'Cruise north to Holiday OceanView Yacht Marina, Cavanico Il Mare, and the white-sand pocket coves of San Agustin.',
      'Cross Samal’s northern ridge to dramatic eastern limestone bluffs and sapphire waters at Canibad Secret Paradise.',
    ],
    attractions: [
      {
        id: 'sbn-port-of-babak',
        name: 'Port of Babak, Baywalk & Villarica',
        subtitle: 'Island Harbor & Town Proper · Babak District',
        description:
          'Vibrant gateway port, coastal promenade, public market, and shallow turquoise reef shelf facing Sasa.',
        lat: 7.1342,
        lng: 125.6838,
        labelCategory: 'landmark',
        range: 620,
        heading: 44,
        tilt: 62,
        altitudeOffsetMeters: 16,
      },
      {
        id: 'sbn-paradise-island',
        name: 'Paradise Island Park & Beach Resort',
        subtitle: 'White-Sand Coral Beach · Caliclic, Babak',
        description:
          'Immaculate palm-shaded white beach and protected house reef just minutes across Pakiputan Strait.',
        lat: 7.1058,
        lng: 125.6648,
        labelCategory: 'resort',
        range: 460,
        heading: 72,
        tilt: 61,
        altitudeOffsetMeters: 14,
      },
      {
        id: 'sbn-discovery-samal',
        name: "Discovery Samal & Chema's by the Sea",
        subtitle: 'Luxury Beachfront Resorts · Limao Coast',
        description:
          'Terraced hillside suites, infinity pools, and sunset jetties looking directly west at the Davao City skyline.',
        lat: 7.0934,
        lng: 125.66628,
        labelCategory: 'resort',
        range: 480,
        heading: 66,
        tilt: 61,
        altitudeOffsetMeters: 18,
      },
      {
        id: 'sbn-limao-roundabout-costa',
        name: 'Limao SIDC Roundabout & Costa Marina',
        subtitle: 'Eastern Bridge Landing · Brgy. Limao',
        description:
          'Samal landing roundabout of the SIDC Connector Bridge above Costa Marina’s white-sand shoreline.',
        lat: 7.09904,
        lng: 125.6678,
        labelCategory: 'street',
        range: 560,
        heading: 268,
        tilt: 63,
        altitudeOffsetMeters: 22,
      },
      {
        id: 'sbn-bluejaz-waterpark',
        name: 'Bluejaz Beach Resort & Waterpark',
        subtitle: 'Coastal Slides & Reefs · Caliclic',
        description:
          'Family beachfront resort with twisting hillside water slides and clear snorkeling waters along western Samal.',
        lat: 7.1155,
        lng: 125.6695,
        labelCategory: 'resort',
        range: 460,
        heading: 78,
        tilt: 61,
        altitudeOffsetMeters: 16,
      },
      {
        id: 'sbn-monfort-bat-cave',
        name: 'Monfort Bat Cave Sanctuary',
        subtitle: 'Guinness World Record Colony · Brgy. Tambo',
        description:
          'Protected five-opening limestone cave sanctuary sheltering the world’s largest single colony of fruit-eating bats.',
        lat: 7.16536,
        lng: 125.69274,
        labelCategory: 'landmark',
        range: 480,
        heading: 58,
        tilt: 62,
        altitudeOffsetMeters: 22,
      },
      {
        id: 'sbn-holiday-oceanview',
        name: 'Holiday OceanView Samal & Yacht Marina',
        subtitle: 'Marina & Hillside Villas · Camudmud',
        description:
          'Sheltered yacht basin, breakwater jetty, and terraced resort villas along North Samal’s northwest coast.',
        lat: 7.1708,
        lng: 125.7016,
        labelCategory: 'resort',
        range: 560,
        heading: 68,
        tilt: 62,
        altitudeOffsetMeters: 18,
      },
      {
        id: 'sbn-san-agustin-coves',
        name: 'San Agustin & Ilihan Coral Coves',
        subtitle: 'Northern Tip White-Sand Coves · North Samal',
        description:
          'Crystal-clear northern Samal coral shallows linking Cavanico Il Mare, Ilihan, La Concha, and San Agustin beaches.',
        lat: 7.1855,
        lng: 125.6985,
        labelCategory: 'park',
        range: 780,
        heading: 42,
        tilt: 63,
        altitudeOffsetMeters: 18,
      },
      {
        id: 'sbn-canibad-cove',
        name: 'Canibad Secret Paradise Cove',
        subtitle: 'Hidden Eastern Karst Beach · San Isidro',
        description:
          'Steep emerald limestone cliffs framing a secluded crescent of powdery sand and deep cobalt water on Northeast Samal.',
        lat: 7.1695,
        lng: 125.7413,
        labelCategory: 'resort',
        range: 640,
        heading: 232,
        tilt: 63,
        altitudeOffsetMeters: 24,
      },
      {
        id: 'sbn-secdea-resort',
        name: 'Secdea Beach Resort & Mangroves',
        subtitle: 'Eastern Lagoon Resort · San Isidro',
        description:
          'Tranquil eastern Samal peninsula resort bordered by white sandbars, coastal mangroves, and Ligid Island views.',
        lat: 7.1528,
        lng: 125.7645,
        labelCategory: 'resort',
        range: 620,
        heading: 245,
        tilt: 62,
        altitudeOffsetMeters: 16,
      },
    ],
  },

  // =========================================================================
  // 8. SAMAL SOUTH: PEARL FARM, KAPUTIAN & TALIKUD ISLAND
  // =========================================================================
  {
    id: 'samal-central-kaputian-talikud',
    name: 'Samal South: Pearl Farm, Kaputian & Talikud',
    shortLabel: 'Samal South & Talikud',
    districtSpan: 'Peñaplata · Mt. Puting Bato · Pearl Farm · Kaputian · Talikud',
    summary:
      'Central Samal’s waterfalls and 499 m summit sweeping south to iconic overwater stilt villas at Pearl Farm, Kaputian white beaches, and Talikud Island’s coral sanctuaries.',
    overviewPreset: {
      id: 'area-samal-south-talikud',
      name: 'Pearl Farm, Kaputian & Talikud Overview',
      subtitle: 'Emerald lagoons, Malipano Island, Kaputian white sand & Talikud marine sanctuary',
      camera: {
        center: { lat: 6.988, lng: 125.712, altitude: 52 },
        range: 3400,
        heading: 196,
        tilt: 69,
        roll: 0,
        fov: 46,
      },
      durationMillis: 3300,
    },
    thingsToDo: [
      'Take a refreshing dip beneath lush forest travertine cascades and natural pools at Hagimit Falls Nature Park.',
      'Trek 499-meter Mount Puting Bato—the highest point on Samal Island—for sweeping 360° gulf and mountain views.',
      'Plunge down the giant sea slide and snorkel giant clams at Maxima AquaFun & Marine Sanctuary.',
      'Admire the Samal-house stilt architecture and Parola watchtower at Pearl Farm Beach Resort and Malipano Island.',
      'Hop an outrigger boat from Kaputian Beach to Talikud Island for Isla Reta, Babu Santa, and Coral Garden snorkeling.',
    ],
    attractions: [
      {
        id: 'skt-pearl-farm',
        name: 'Pearl Farm Beach Resort & Malipano Island',
        subtitle: 'Iconic Overwater Resort · Aundanao, Kaputian',
        description:
          'Former pearl-culturing cove famed for Samal stilt villas, iconic Parola lighthouse, and sheltered Malipano lagoon.',
        lat: 7.0071,
        lng: 125.72686,
        labelCategory: 'resort',
        range: 680,
        heading: 64,
        tilt: 62,
        altitudeOffsetMeters: 18,
      },
      {
        id: 'skt-kaputian-beach',
        name: 'Kaputian Beach Park & Southern Tip',
        subtitle: 'Public White-Sand Cove · Poblacion Kaputian',
        description:
          'Powdery white coral beach and turquoise shallows at Samal’s southern tip facing across the channel to Talikud Island.',
        lat: 6.9655,
        lng: 125.7258,
        labelCategory: 'resort',
        range: 640,
        heading: 215,
        tilt: 62,
        altitudeOffsetMeters: 16,
      },
      {
        id: 'skt-talikud-coral-sanctuary',
        name: 'Talikud Island & Coral Garden Sanctuary',
        subtitle: 'Marine Protected Island · Southwest of Samal',
        description:
          'Crystal-clear island-hopping haven renowned for vibrant hard-and-soft coral gardens and giant Tridacna clam beds.',
        lat: 6.9445,
        lng: 125.6925,
        labelCategory: 'park',
        range: 1450,
        heading: 205,
        tilt: 65,
        altitudeOffsetMeters: 28,
      },
      {
        id: 'skt-isla-reta-babusanta',
        name: 'Isla Reta & Babu Santa Beaches (Talikud)',
        subtitle: 'Powdery Island Coves · North Talikud Coast',
        description:
          'Shady talisay-lined white-sand beaches on northern Talikud Island ideal for swimming, snorkeling, and beach camping.',
        lat: 6.9535,
        lng: 125.6945,
        labelCategory: 'resort',
        range: 580,
        heading: 168,
        tilt: 62,
        altitudeOffsetMeters: 16,
      },
      {
        id: 'skt-sabang-cliff-hof-gorei',
        name: 'Sabang Cliff & Hof Gorei Beach Cove',
        subtitle: 'Cliff Diving & Boutique Cove · Kaputian',
        description:
          'Dramatic coral-limestone cliff jump spot and secluded hillside beach bungalows south of Pearl Farm.',
        lat: 6.9825,
        lng: 125.7262,
        labelCategory: 'park',
        range: 620,
        heading: 78,
        tilt: 63,
        altitudeOffsetMeters: 20,
      },
      {
        id: 'skt-hagimit-falls',
        name: 'Hagimit Falls Nature Park',
        subtitle: 'Freshwater Cascades · Peñaplata',
        description:
          'Series of gentle limestone waterfalls and cool emerald swimming basins shaded by tropical canopy in central Samal.',
        lat: 7.0645,
        lng: 125.7248,
        labelCategory: 'park',
        range: 520,
        heading: 48,
        tilt: 61,
        altitudeOffsetMeters: 22,
      },
      {
        id: 'skt-mt-puting-bato',
        name: 'Mount Puting Bato (499m Summit)',
        subtitle: 'Highest Peak on Samal · Guilon Ridge',
        description:
          'White-limestone ridge crowning eastern Samal with commanding views over both Davao Gulf and Mayo Bay.',
        lat: 7.0652,
        lng: 125.7688,
        labelCategory: 'landmark',
        range: 1250,
        heading: 268,
        tilt: 68,
        altitudeOffsetMeters: 35,
      },
      {
        id: 'skt-penaplata-city-hall',
        name: 'IGACOS City Hall & Peñaplata Freedom Park',
        subtitle: 'Civic Plateau Center · Peñaplata',
        description:
          'Administrative heart of the Island Garden City of Samal perched along the central upland circumferential highway.',
        lat: 7.0729,
        lng: 125.7095,
        labelCategory: 'landmark',
        range: 560,
        heading: 56,
        tilt: 61,
        altitudeOffsetMeters: 22,
      },
      {
        id: 'skt-maxima-aquafun',
        name: 'Maxima AquaFun & Marine Sanctuary',
        subtitle: 'Canopy Slide & Dive Cove · Cawag, Peñaplata',
        description:
          'Steep forested slope featuring a 40-meter water slide launching swimmers straight into deep protected reef waters.',
        lat: 7.0492,
        lng: 125.6895,
        labelCategory: 'resort',
        range: 520,
        heading: 72,
        tilt: 62,
        altitudeOffsetMeters: 20,
      },
      {
        id: 'skt-moncado-white-house',
        name: 'General Moncado White House',
        subtitle: 'Historic Hilltop Landmark · Limao–Catagman',
        description:
          'Historic mid-century white landmark residence overlooking western Samal’s coconut terraces.',
        lat: 7.0879,
        lng: 125.67835,
        labelCategory: 'landmark',
        range: 480,
        heading: 64,
        tilt: 61,
        altitudeOffsetMeters: 22,
      },
    ],
  },

  // =========================================================================
  // 9. MALAGOS HIGHLANDS, EAGLE SANCTUARY & CALINAN
  // =========================================================================
  {
    id: 'malagos-calinan-highlands',
    name: 'Malagos Highlands, Eagle Sanctuary & Calinan',
    shortLabel: 'Malagos & Calinan Uplands',
    districtSpan: 'Mintal · Calinan · Malagos · Baguio District',
    summary:
      'Cool 350 m–650 m volcanic agricultural highlands northwest of downtown—world-renowned home of the Philippine Eagle, tree-to-bar Malagos chocolate, and misty orchards.',
    overviewPreset: {
      id: 'area-malagos-calinan',
      name: 'Malagos & Eagle Sanctuary Overview',
      subtitle: 'Volcanic upland plateau, dipterocarp rainforest canopy & cacao-durian estates',
      camera: {
        center: { lat: 7.1888, lng: 125.4245, altitude: 380 },
        range: 1650,
        heading: 262,
        tilt: 69,
        roll: 0,
        fov: 45,
      },
      durationMillis: 3400,
    },
    thingsToDo: [
      'Observe majestic, critically endangered Philippine Eagles beneath old-growth rainforest canopy at the Philippine Eagle Center.',
      'Craft single-origin chocolate bars and stroll through orchid and butterfly domes at Malagos Garden Resort & Chocolate Museum.',
      'Unwind beside cool mountain streams and towering bamboo culms at Davao Bamboo Sanctuary & Ecological Park.',
      'Sample highland strawberries, organic greens, and fresh fruit harvests at Bemwa Farm and Calinan Town Center.',
      'Explore pre-war Japanese heritage markers and university avenues in Mintal on the climb up from downtown.',
    ],
    attractions: [
      {
        id: 'mch-philippine-eagle-center',
        name: 'Philippine Eagle Center (Malagos Watershed)',
        subtitle: 'Rainforest Conservation Sanctuary · Baguio District',
        description:
          'World-famous conservation breeding forest protecting the national bird of the Philippines alongside endemic owls and hornbills.',
        lat: 7.1849,
        lng: 125.4153,
        labelCategory: 'landmark',
        range: 620,
        heading: 255,
        tilt: 65,
        altitudeOffsetMeters: 28,
      },
      {
        id: 'mch-malagos-garden-chocolate',
        name: 'Malagos Garden Resort & Chocolate Museum',
        subtitle: 'Tree-to-Bar Cacao Estate · Malagos',
        description:
          'Lush 12-hectare nature resort featuring the interactive Chocolate Museum, Chocolate Spa, Bird Dome, and artisanal cheese cellar.',
        lat: 7.19101,
        lng: 125.42738,
        labelCategory: 'resort',
        range: 540,
        heading: 274,
        tilt: 64,
        altitudeOffsetMeters: 24,
      },
      {
        id: 'mch-cacao-durian-orchards',
        name: 'Malagos Cacao & Durian Highland Orchards',
        subtitle: 'Volcanic Soil Groves · Malagos Proper',
        description:
          'Rolling fertile volcanic slopes producing internationally awarded Trinitario cacao beans, Puyat durian, and mangosteen.',
        lat: 7.1898,
        lng: 125.4324,
        labelCategory: 'park',
        range: 680,
        heading: 248,
        tilt: 66,
        altitudeOffsetMeters: 26,
      },
      {
        id: 'mch-bamboo-sanctuary',
        name: 'Davao Bamboo Sanctuary & Ecological Park',
        subtitle: 'Highland Bamboo Groves · Purok 5 Malagos',
        description:
          'Cool upland eco-park featuring dozens of ornamental and giant bamboo varieties, viewing decks, and quiet picnic pavilions.',
        lat: 7.1785,
        lng: 125.4358,
        labelCategory: 'park',
        range: 560,
        heading: 262,
        tilt: 64,
        altitudeOffsetMeters: 24,
      },
      {
        id: 'mch-bemwa-farm',
        name: 'Bemwa Highland Farm (Salumay–Baguio)',
        subtitle: 'Misty Mountain Agro-Park · Upper Uplands',
        description:
          'Crisp high-elevation vegetable, sunflower, and strawberry farm along the scenic mountain road toward Buda.',
        lat: 7.2145,
        lng: 125.3985,
        labelCategory: 'park',
        range: 760,
        heading: 285,
        tilt: 66,
        altitudeOffsetMeters: 30,
      },
      {
        id: 'mch-calinan-center',
        name: 'Calinan Town Center & Fruit Trading Hub',
        subtitle: 'Upland Crossroads · Davao–Bukidnon Hwy',
        description:
          'Bustling agricultural town plaza and fruit trading gateway linking Davao City to Malagos and Bukidnon.',
        lat: 7.1902,
        lng: 125.4525,
        labelCategory: 'district',
        range: 740,
        heading: 268,
        tilt: 64,
        altitudeOffsetMeters: 24,
      },
      {
        id: 'mch-mintal-heritage',
        name: 'Mintal "Little Tokyo" Heritage District',
        subtitle: 'Historic Foothill Town · Tugbok District',
        description:
          'Tree-lined foothill community preserving pre-WWII Japanese abaca-era monuments, UP Mindanao access, and heritage parks.',
        lat: 7.0908,
        lng: 125.5042,
        labelCategory: 'landmark',
        range: 680,
        heading: 256,
        tilt: 63,
        altitudeOffsetMeters: 22,
      },
    ],
  },

  // =========================================================================
  // 10. TORIL, EDEN PINE HIGHLANDS & MT. APO FOOTHILLS
  // =========================================================================
  {
    id: 'toril-eden-mt-apo-foothills',
    name: 'Toril, Eden Pine Highlands & Mt. Apo Foothills',
    shortLabel: 'Toril, Eden & Mt. Apo',
    districtSpan: 'Toril · Bayabas · Eden (800m) · Mt. Apo Slopes',
    summary:
      'Cool pine-forested mountain resorts above Toril climbing toward the grand volcanic massif of 2,954-meter Mount Apo—the highest peak in the Philippines.',
    overviewPreset: {
      id: 'area-toril-eden-apo',
      name: 'Toril, Eden & Mt. Apo Foothills Overview',
      subtitle: 'Soar above Eden’s 800m pine ridges looking West toward volcanic Mount Apo',
      camera: {
        center: { lat: 7.0325, lng: 125.4425, altitude: 820 },
        range: 2650,
        heading: 258,
        tilt: 72,
        roll: 0,
        fov: 46,
      },
      durationMillis: 3400,
    },
    thingsToDo: [
      'Explore 80 hectares of cool man-made Benguet pine forest, trails, and mountain villas at Eden Nature Park & Resort.',
      'Ride the Skycycle, Skyrider zipline, and Skywheel high above the 800-meter mountain canopy overlooking Davao Gulf.',
      'Savor an organic hillside harvest buffet and fresh mountain salads grown in Eden’s terraced gardens.',
      'Visit lively Toril Poblacion market and coastal resorts along Daliao and Lizada before climbing into the foothills.',
      'Watch dramatic golden-orange sunsets descend directly behind the volcanic ridges of Mount Apo.',
    ],
    attractions: [
      {
        id: 'tea-eden-nature-park',
        name: 'Eden Nature Park & Pine Resort',
        subtitle: '800m Mountain Pine Sanctuary · Bayabas, Toril',
        description:
          'Beloved cool-climate highland eco-resort featuring 100,000+ pine trees, amphitheater gardens, skycycle, and gulf panoramas.',
        lat: 7.0325,
        lng: 125.4425,
        labelCategory: 'resort',
        range: 760,
        heading: 96,
        tilt: 65,
        altitudeOffsetMeters: 32,
      },
      {
        id: 'tea-mt-apo-foothills',
        name: 'Mount Apo Eastern Volcanic Foothills',
        subtitle: 'Highland Volcanic Slopes · 1,100m+ Ridge',
        description:
          'Dramatic forested volcanic ridges rising westward toward 2,954 m Mount Apo Natural Park.',
        lat: 7.022,
        lng: 125.385,
        labelCategory: 'park',
        range: 2850,
        heading: 258,
        tilt: 74,
        altitudeOffsetMeters: 55,
      },
      {
        id: 'tea-toril-poblacion',
        name: 'Toril Poblacion & Public Market Plaza',
        subtitle: 'Southern Foothill Gateway · Toril District',
        description:
          'Bustling southern Davao market district where coastal highways branch uphill toward Eden and Catigan.',
        lat: 7.0185,
        lng: 125.4985,
        labelCategory: 'district',
        range: 780,
        heading: 248,
        tilt: 64,
        altitudeOffsetMeters: 22,
      },
      {
        id: 'tea-daliao-villa-margarita',
        name: 'Daliao Coast & Villa Margarita Beach',
        subtitle: 'Southern Gulf Shoreline · Toril Coast',
        description:
          'Calm southern Davao Gulf waterfront looking back northeast across Dumoy, Davao City, and Samal Island.',
        lat: 7.0268,
        lng: 125.5231,
        labelCategory: 'resort',
        range: 680,
        heading: 62,
        tilt: 64,
        altitudeOffsetMeters: 16,
      },
      {
        id: 'tea-regional-grand-panorama',
        name: 'Full Regional Panorama (Mt. Apo to Samal)',
        subtitle: '23 km High-Altitude Sweep · Entire Basin',
        description:
          'Grand aerial overview uniting the volcanic uplands, Davao River basin, Pakiputan Strait, Samal, and Talikud in one frame.',
        lat: 7.088,
        lng: 125.605,
        labelCategory: 'landmark',
        range: 23500,
        heading: 68,
        tilt: 69,
        fov: 50,
        altitudeOffsetMeters: 580,
        durationMillis: 3800,
      },
    ],
  },

  // =========================================================================
  // 11. PANABO CITY, CARMEN & BANANA BEACH (HIJO BAY CORRIDOR)
  // =========================================================================
  {
    id: 'panabo-carmen-banana-beach',
    name: 'Panabo City, Carmen & Banana Beach',
    shortLabel: 'Panabo, Carmen & Hijo Bay',
    districtSpan: 'Lasang · Panabo City · Carmen · Madaum · Hijo Bay',
    summary:
      'Lush northern Davao Gulf coastal plain and plantation corridor—linking Lasang River, Panabo City ("Banana Capital of the Philippines"), Carmen’s Tuganay River crossing, and Hijo Bay’s Banana Beach pier.',
    overviewPreset: {
      id: 'area-panabo-carmen-hijo',
      name: 'Panabo, Carmen & Hijo Bay Overview',
      subtitle: 'Sweep across Panabo City Hall, Daang Maharlika plantations & Banana Beach Pier',
      camera: {
        center: { lat: 7.3125, lng: 125.6885, altitude: 36 },
        range: 2250,
        heading: 38,
        tilt: 65,
        roll: 0,
        fov: 45,
      },
      durationMillis: 3100,
    },
    thingsToDo: [
      'Follow the Royal Palm and plantation corridor up Daang Maharlika from Lasang River into downtown Panabo City.',
      'Stroll Panabo Freedom Park and the civic plaza at Panabo City Hall in the heart of Davao del Norte’s banana belt.',
      'Walk out along the timber-and-concrete Hijo Plantation Pier and relax under beachfront coconut groves at Banana Beach in Madaum.',
      'Cross the tied-arch Tuganay River Bridge at Carmen on the scenic approach to Hijo Bay and Tagum City.',
      'Watch cargo vessels load export harvests along Panabo Coastal Wharf facing Northern Samal Island.',
    ],
    attractions: [
      {
        id: 'pcb-panabo-city-hall',
        name: 'Panabo City Hall & Freedom Park',
        subtitle: 'Civic Plaza & Park · Daang Maharlika, Panabo',
        description:
          'Landscaped municipal plaza, civic hall portico, and commercial hub of the Banana Capital of the Philippines.',
        lat: 7.305,
        lng: 125.6845,
        labelCategory: 'landmark',
        range: 520,
        heading: 42,
        tilt: 61,
        altitudeOffsetMeters: 20,
      },
      {
        id: 'pcb-banana-beach-pier',
        name: 'Banana Beach & Hijo Plantation Pier',
        subtitle: 'Eco-Resort & Bay Pier · Madaum, Hijo Bay',
        description:
          'Famous beachfront plantation eco-resort featuring a scenic pier jutting into Hijo Bay, forest trails, and calm gulf waters.',
        lat: 7.3672,
        lng: 125.8148,
        labelCategory: 'resort',
        range: 560,
        heading: 322,
        tilt: 61,
        altitudeOffsetMeters: 16,
      },
      {
        id: 'pcb-carmen-tuganay',
        name: 'Carmen Municipal Plaza & Tuganay River',
        subtitle: 'Town Center & River Bridge · Carmen',
        description:
          'Bustling Davao del Norte crossroads town anchored by its municipal plaza and the Tuganay River highway bridge.',
        lat: 7.3592,
        lng: 125.7062,
        labelCategory: 'landmark',
        range: 620,
        heading: 36,
        tilt: 62,
        altitudeOffsetMeters: 20,
      },
      {
        id: 'pcb-panabo-coastal-wharf',
        name: 'Panabo Coastal Wharf & Cagangohan Shore',
        subtitle: 'Gulf Maritime Terminal · Cagangohan, Panabo',
        description:
          'Active Davao Gulf port terminal and coastal barangays looking southeast toward San Agustin and North Samal.',
        lat: 7.2945,
        lng: 125.6985,
        labelCategory: 'landmark',
        range: 680,
        heading: 112,
        tilt: 63,
        altitudeOffsetMeters: 18,
      },
      {
        id: 'pcb-madaum-estuary',
        name: 'Madaum River Estuary & Mangrove Coast',
        subtitle: 'Estuary & Mangroves · Head of Davao Gulf',
        description:
          'Winding tidal river mouth and lush coastal mangrove belt where the Madaum and Hijo rivers meet Davao Gulf.',
        lat: 7.3765,
        lng: 125.8095,
        labelCategory: 'park',
        range: 680,
        heading: 335,
        tilt: 63,
        altitudeOffsetMeters: 18,
      },
      {
        id: 'pcb-lasang-gateway',
        name: 'Lasang River & Bunawan Northern Gateway',
        subtitle: 'Northern City Boundary · Bunawan–Lasang',
        description:
          'River bridge and coastal neighborhood corridor linking Davao City’s Bunawan district to Panabo City.',
        lat: 7.2565,
        lng: 125.6695,
        labelCategory: 'landmark',
        range: 680,
        heading: 28,
        tilt: 63,
        altitudeOffsetMeters: 18,
      },
    ],
  },

  // =========================================================================
  // 12. TAGUM CITY: PALM CITY OF THE SOUTH
  // =========================================================================
  {
    id: 'tagum-palm-city',
    name: 'Tagum City: Palm City of the South',
    shortLabel: 'Tagum City · Palm City',
    districtSpan: 'Magugpo · Apokon · Mankilam · Visayan Village · San Agustin',
    summary:
      'Vibrant capital of Davao del Norte famed for Royal Palm-lined avenues, the elevated National Highway Flyover, monumental New City Hall, Giant Rosary Cathedral, and Provincial Capitol.',
    overviewPreset: {
      id: 'area-tagum-palm-city',
      name: 'Tagum City ("Palm City") Overview',
      subtitle: 'Sweep over the National Highway Flyover, New Tagum City Hall, Magugpo & Capitol',
      camera: {
        center: { lat: 7.4475, lng: 125.8045, altitude: 44 },
        range: 1850,
        heading: 34,
        tilt: 65,
        roll: 0,
        fov: 45,
      },
      durationMillis: 3300,
    },
    thingsToDo: [
      'Admire the monumental atrium, grand ceremonial steps, and palm-lined civic gardens of the New Tagum City Hall in Apokon.',
      'Fly along Royal Palm-lined Daang Maharlika over the elevated Tagum National Highway Flyover at Pioneer Avenue.',
      'Visit Christ the King Cathedral—the largest cathedral in Mindanao—and walk beside its towering wooden Giant Rosary.',
      'Tour the domed Davao del Norte Provincial Capitol and Olympic-standard Davao del Norte Sports & Tourism Complex in Mankilam.',
      'Experience Tagum’s famed evening street-food night market around Rotary Park, Tagum Cultural Center, and Botanical Park.',
    ],
    attractions: [
      {
        id: 'tpc-new-city-hall',
        name: 'New Tagum City Hall & Atrium',
        subtitle: 'Modern Civic Complex · JV Ayala Ave, Apokon',
        description:
          'Grand contemporary seat of Tagum City featuring brise-soleil wings, ceremonial plaza steps, and Royal Palm promenades.',
        lat: 7.4485,
        lng: 125.8038,
        labelCategory: 'landmark',
        range: 460,
        heading: 38,
        tilt: 60,
        altitudeOffsetMeters: 22,
      },
      {
        id: 'tpc-national-flyover',
        name: 'Tagum National Highway Flyover',
        subtitle: 'Elevated Urban Viaduct · Magugpo Poblacion',
        description:
          'Signature 4-lane concrete viaduct carrying Daang Maharlika above downtown Tagum’s bustling Pioneer and Sobrecarey intersections.',
        lat: 7.44865,
        lng: 125.81072,
        labelCategory: 'landmark',
        range: 540,
        heading: 28,
        tilt: 62,
        altitudeOffsetMeters: 22,
      },
      {
        id: 'tpc-christ-the-king',
        name: 'Christ the King Cathedral & Giant Rosary',
        subtitle: 'Cathedral & Pilgrimage Park · Gonzales Ave',
        description:
          'Monumental cathedral and belfry paired with the famous ironwood Giant Rosary in landscaped pilgrimage gardens.',
        lat: 7.4418,
        lng: 125.8082,
        labelCategory: 'landmark',
        range: 480,
        heading: 52,
        tilt: 60,
        altitudeOffsetMeters: 22,
      },
      {
        id: 'tpc-davnor-capitol-sports',
        name: 'Davao del Norte Provincial Capitol & Sports Complex',
        subtitle: 'Capitol Dome & Stadium · Mankilam',
        description:
          'Provincial government center anchored by the domed Capitol building, aquatic stadium, and red athletic track oval.',
        lat: 7.4562,
        lng: 125.7928,
        labelCategory: 'landmark',
        range: 640,
        heading: 32,
        tilt: 62,
        altitudeOffsetMeters: 24,
      },
      {
        id: 'tpc-cultural-rotary-park',
        name: 'Tagum Cultural Center & Rotary Park',
        subtitle: 'Downtown Plaza & Night Market · Magugpo',
        description:
          'Lively urban plaza, open-air cultural pavilion, and shaded walkways in the commercial heart of Tagum City.',
        lat: 7.4456,
        lng: 125.8076,
        labelCategory: 'park',
        range: 460,
        heading: 44,
        tilt: 60,
        altitudeOffsetMeters: 20,
      },
      {
        id: 'tpc-botanical-park',
        name: 'Tagum Botanical Park & San Agustin Ridge',
        subtitle: 'Forest Arboretum · Brgy. San Agustin',
        description:
          'Tranquil green hillside sanctuary dotted with native Mindanao hardwoods, palms, and viewing decks north of downtown.',
        lat: 7.4695,
        lng: 125.8215,
        labelCategory: 'park',
        range: 620,
        heading: 215,
        tilt: 62,
        altitudeOffsetMeters: 24,
      },
    ],
  },
];

export function getExplorationAreaById(id: string): ExplorationArea {
  return (
    EXPLORATION_AREAS.find((area) => area.id === id) ?? EXPLORATION_AREAS[0]
  );
}

/**
 * Splits a regional area title (e.g. "Shrine Hills, Jack's Ridge & Matina Overlooks" or
 * "Downtown Poblacion & Civic Core") into a bold primary place name and lighter secondary context
 * so dropdown menus scan effortlessly without visual density.
 */
export function splitAreaDisplayTitle(name: string): {
  primary: string;
  secondary: string;
} {
  const colonIdx = name.indexOf(':');
  if (colonIdx > 0) {
    return {
      primary: name.slice(0, colonIdx).trim(),
      secondary: `· ${name.slice(colonIdx + 1).trim()}`,
    };
  }
  const commaIdx = name.indexOf(',');
  if (commaIdx > 0) {
    return {
      primary: name.slice(0, commaIdx).trim(),
      secondary: `· ${name.slice(commaIdx + 1).trim()}`,
    };
  }
  const ampIdx = name.indexOf(' & ');
  if (ampIdx > 0) {
    return {
      primary: name.slice(0, ampIdx).trim(),
      secondary: `· ${name.slice(ampIdx + 3).trim()}`,
    };
  }
  return { primary: name.trim(), secondary: '' };
}

/**
 * Converts an ExplorationAttraction into a terrain-calibrated 3D VistaPreset
 * so highland spots (Shrine Hills, Malagos, Eden, Mt. Puting Bato) and coastal
 * coves alike frame right above the exact rendered ground elevation, with a
 * guaranteed pinned 3D map name tag.
 */
export function attractionToVistaPreset(
  attraction: ExplorationAttraction,
  terrainExaggeration = 1.65
): VistaPreset {
  const groundMeters = Math.max(
    0,
    sampleElevationAtLatLng(attraction.lat, attraction.lng, terrainExaggeration)
  );
  const offset = attraction.altitudeOffsetMeters ?? 20;
  const camera: CameraState = clampCameraState({
    center: {
      lat: attraction.lat,
      lng: attraction.lng,
      altitude: groundMeters + offset,
    },
    range: attraction.range,
    heading: attraction.heading,
    tilt: attraction.tilt,
    roll: 0,
    fov: attraction.fov ?? 43,
  });

  return {
    id: `flyover-${attraction.id}`,
    name: attraction.name,
    subtitle: attraction.subtitle,
    camera,
    durationMillis: attraction.durationMillis ?? 2700,
    focusTag: {
      id: `focus-${attraction.id}`,
      name: attraction.name,
      lat: attraction.lat,
      lng: attraction.lng,
      category: attraction.labelCategory,
      subType: attraction.subtitle,
    },
  };
}

export function areaOverviewToVistaPreset(
  area: ExplorationArea,
  terrainExaggeration = 1.65
): VistaPreset {
  const base = area.overviewPreset;
  const groundMeters = Math.max(
    0,
    sampleElevationAtLatLng(
      base.camera.center.lat,
      base.camera.center.lng,
      terrainExaggeration
    )
  );
  return {
    ...base,
    camera: clampCameraState({
      ...base.camera,
      center: {
        ...base.camera.center,
        altitude: Math.max(base.camera.center.altitude, groundMeters + 24),
      },
    }),
    focusTag: {
      id: `focus-area-${area.id}`,
      name: area.shortLabel.toUpperCase(),
      lat: base.camera.center.lat,
      lng: base.camera.center.lng,
      category: 'district',
      subType: area.districtSpan,
    },
  };
}

export function attractionToItineraryStop(
  attraction: ExplorationAttraction,
  areaName: string,
  terrainExaggeration = 1.65
): ItineraryStop {
  return {
    id: `${attraction.id}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    placeId: attraction.id,
    name: attraction.name,
    address: `${attraction.subtitle} · ${areaName}`,
    lat: attraction.lat,
    lng: attraction.lng,
    elevationMeters: Math.max(
      0,
      sampleElevationAtLatLng(attraction.lat, attraction.lng, terrainExaggeration)
    ),
    primaryType: attraction.subtitle.split('·')[0]?.trim() || 'Attraction',
    rating: 4.7,
  };
}
