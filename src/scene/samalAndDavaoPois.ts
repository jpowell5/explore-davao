import type { MapLabelCategory } from '../types/explorer';
import { latLngToWorldXZ, samalIslandMask } from './davaoGeo';
import { SUPPLEMENT_DATA } from './hydrologyAndCoast';

export interface GeoVerifiedPoi {
  name: string;
  lat: number;
  lng: number;
  category: MapLabelCategory;
  priority: number;
}

const CURATED_SAMAL_AND_DAVAO_POIS: ReadonlyArray<GeoVerifiedPoi> = [
  // =========================================================================
  // 1. NORTHERN SAMAL RESORTS, MARINAS, SCHOOLS & BARANGAYS
  //    (San Agustin, Camudmud, Cogon, Tagpopongan, Balet, Canibad, San Isidro)
  // =========================================================================
  { name: 'Holiday OceanView Samal Resort', lat: 7.1704, lng: 125.7024, category: 'resort', priority: 9.7 },
  { name: 'Holiday OceanView Yacht Marina', lat: 7.1716, lng: 125.7008, category: 'landmark', priority: 9.2 },
  { name: 'Cavanico Il Mare Beach Resort', lat: 7.17828, lng: 125.69318, category: 'resort', priority: 9.5 },
  { name: 'Ilihan Beach Resort', lat: 7.1896, lng: 125.6978, category: 'resort', priority: 9.4 },
  { name: 'Heavenly Beach Resort', lat: 7.1882, lng: 125.6956, category: 'resort', priority: 9.3 },
  { name: 'La Concha Beach Resort', lat: 7.1904, lng: 125.7004, category: 'resort', priority: 9.3 },
  { name: 'San Agustin White Sand Cove', lat: 7.1922, lng: 125.7048, category: 'park', priority: 9.2 },
  { name: 'Bataan–Tagpopongan Beach Club', lat: 7.1865, lng: 125.7165, category: 'resort', priority: 9.1 },
  { name: 'Canibad Secret Paradise Resort', lat: 7.1695, lng: 125.7413, category: 'resort', priority: 9.5 },
  { name: 'Kembali Coast Samal', lat: 7.0185, lng: 125.7248, category: 'resort', priority: 9.3 },
  { name: 'Secdea Beach Resort', lat: 7.1528, lng: 125.7645, category: 'resort', priority: 9.5 },
  { name: 'Club Asiano Beach Resort', lat: 7.1642, lng: 125.6922, category: 'resort', priority: 9.1 },
  { name: 'RMPC Beach Resort', lat: 7.1592, lng: 125.6904, category: 'resort', priority: 9.0 },
  { name: 'Marex Beach Resort', lat: 7.1558, lng: 125.6892, category: 'resort', priority: 9.1 },
  { name: 'La Luchi Beach Resort', lat: 7.1534, lng: 125.6884, category: 'resort', priority: 9.0 },
  { name: 'Camudmud National High School', lat: 7.1728, lng: 125.7058, category: 'landmark', priority: 8.9 },
  { name: 'Cogon Public Market & Plaza', lat: 7.1795, lng: 125.7115, category: 'business', priority: 9.0 },
  { name: 'San Isidro Public Market', lat: 7.1585, lng: 125.7485, category: 'business', priority: 8.9 },
  { name: 'San Agustin', lat: 7.1885, lng: 125.7065, category: 'district', priority: 9.2 },
  { name: 'Cogon (North Samal)', lat: 7.1805, lng: 125.7135, category: 'district', priority: 9.0 },
  { name: 'Tagpopongan', lat: 7.1835, lng: 125.7245, category: 'district', priority: 8.9 },
  { name: 'Camudmud', lat: 7.1715, lng: 125.7065, category: 'district', priority: 9.1 },
  { name: 'Balet', lat: 7.1585, lng: 125.7195, category: 'district', priority: 8.9 },
  { name: 'Aumbay', lat: 7.1245, lng: 125.7525, category: 'district', priority: 8.8 },

  // =========================================================================
  // 2. BABAK, VILLARICA & TAMBO — SAMAL ISLAND
  // =========================================================================
  { name: 'Port of Babak', lat: 7.1342, lng: 125.6838, category: 'landmark', priority: 9.8 },
  { name: 'Davsam Ferry Samal', lat: 7.1339, lng: 125.6831, category: 'landmark', priority: 9.3 },
  { name: 'Babak Baywalk', lat: 7.1355, lng: 125.6866, category: 'park', priority: 9.2 },
  { name: 'Babak Public Market', lat: 7.13698, lng: 125.68689, category: 'business', priority: 9.3 },
  { name: 'Babak Bamboo Beach Resort', lat: 7.1408, lng: 125.6873, category: 'resort', priority: 9.4 },
  { name: 'Baum', lat: 7.1432, lng: 125.6873, category: 'dining', priority: 8.9 },
  { name: 'Island Hills Village Resort - Tambo Jamboree', lat: 7.1492, lng: 125.6898, category: 'resort', priority: 9.3 },
  { name: "Moyekz's Lechon Samal", lat: 7.1441, lng: 125.6929, category: 'dining', priority: 8.9 },
  { name: 'The Pickle Grounds', lat: 7.1434, lng: 125.6986, category: 'park', priority: 8.8 },
  { name: 'Infinity Inn', lat: 7.1411, lng: 125.7014, category: 'resort', priority: 8.7 },
  { name: 'Mambu House Grill & Restaurant', lat: 7.1397, lng: 125.6974, category: 'dining', priority: 8.9 },
  { name: 'Angel Villarica Central Elementary School', lat: 7.1386, lng: 125.6908, category: 'landmark', priority: 9.1 },
  { name: 'Residencia Mercedita Transient Home', lat: 7.1361, lng: 125.6968, category: 'resort', priority: 8.8 },
  { name: 'PAHINA CAFE', lat: 7.1344, lng: 125.6881, category: 'dining', priority: 8.9 },
  { name: 'Grace BBQ Babak', lat: 7.1338, lng: 125.6857, category: 'dining', priority: 8.8 },
  { name: 'Yamaha 3S Shop - LYR Marketing', lat: 7.1327, lng: 125.6859, category: 'business', priority: 8.7 },
  { name: 'Binos Marketing Corp. (Honda 3S Shop)', lat: 7.1321, lng: 125.6852, category: 'business', priority: 8.7 },
  { name: 'Mia Bubble Express Laundry Services', lat: 7.1304, lng: 125.6869, category: 'business', priority: 8.3 },
  { name: 'Davao Medical Equipment', lat: 7.1294, lng: 125.6871, category: 'business', priority: 8.4 },
  { name: 'Pahulayan Massage and Spa', lat: 7.1301, lng: 125.6841, category: 'business', priority: 8.5 },
  { name: 'Babak Island Hotel', lat: 7.1288, lng: 125.6832, category: 'resort', priority: 9.1 },
  { name: 'Sunset Rest House', lat: 7.1277, lng: 125.6822, category: 'resort', priority: 8.7 },
  { name: 'MGM Excels Tutorial Center', lat: 7.1283, lng: 125.6895, category: 'business', priority: 8.2 },
  { name: 'Zone 6 Villarica', lat: 7.1315, lng: 125.6936, category: 'district', priority: 8.9 },
  { name: 'Les Angelees Place', lat: 7.1328, lng: 125.6963, category: 'dining', priority: 8.5 },
  { name: 'Kakanin sa Samal', lat: 7.1302, lng: 125.6969, category: 'dining', priority: 8.4 },
  { name: 'Babak–Samal–Kaputian Rd', lat: 7.1369, lng: 125.6892, category: 'street', priority: 9.1 },
  { name: 'Villarica', lat: 7.1375, lng: 125.6938, category: 'district', priority: 9.1 },
  { name: 'Tambo', lat: 7.1525, lng: 125.6895, category: 'district', priority: 8.9 },
  { name: 'Miranda', lat: 7.1218, lng: 125.6805, category: 'district', priority: 8.8 },

  // =========================================================================
  // 3. CENTRAL & SOUTH SAMAL ISLAND + TALIKUD RESORTS & LANDMARKS
  // =========================================================================
  { name: 'Monfort Bat Sanctuary', lat: 7.16536, lng: 125.69274, category: 'landmark', priority: 9.5 },
  { name: 'Camp Holiday Resort & Recreation Area', lat: 7.1212, lng: 125.674, category: 'resort', priority: 9.2 },
  { name: 'Mahan Garden Resort', lat: 7.11776, lng: 125.67212, category: 'resort', priority: 8.8 },
  { name: 'Agape 2 Beach Resort', lat: 7.12523, lng: 125.6802, category: 'resort', priority: 8.7 },
  { name: 'Bluejaz Beach Resort and Waterpark', lat: 7.1155, lng: 125.6695, category: 'resort', priority: 9.2 },
  { name: 'Coco Beach Resort', lat: 7.11504, lng: 125.67017, category: 'resort', priority: 8.7 },
  { name: 'Caliclic Beach Resort', lat: 7.11254, lng: 125.66911, category: 'resort', priority: 8.8 },
  { name: 'Paradise Island Park & Beach Resort', lat: 7.1058, lng: 125.6648, category: 'resort', priority: 9.7 },
  { name: 'Limao Bridge Roundabout', lat: 7.09904, lng: 125.6678, category: 'street', priority: 10.1 },
  { name: 'R. Castillo–Maharlika Bridge Interchange', lat: 7.10398, lng: 125.64415, category: 'street', priority: 10.1 },
  { name: 'Costa Marina Beach Resort', lat: 7.09773, lng: 125.66455, category: 'resort', priority: 9.2 },
  { name: "Chema's by the Sea Resort", lat: 7.09486, lng: 125.66461, category: 'resort', priority: 9.2 },
  { name: 'Discovery Samal', lat: 7.0934, lng: 125.66628, category: 'resort', priority: 9.6 },
  { name: 'Villa Amparo Garden Beach Resort', lat: 7.0865, lng: 125.6688, category: 'resort', priority: 9.1 },
  { name: 'General Moncado White House', lat: 7.0879, lng: 125.67835, category: 'landmark', priority: 9.1 },
  { name: 'Sunset Beach Park', lat: 7.0798, lng: 125.6712, category: 'resort', priority: 9.0 },
  { name: 'Punta del Sol Beach Resort', lat: 7.0708, lng: 125.6742, category: 'resort', priority: 9.1 },
  { name: 'Bali Bali Beach Resort', lat: 7.0585, lng: 125.7168, category: 'resort', priority: 9.0 },
  { name: 'Peñaplata Freedom Park & City Hall', lat: 7.0729, lng: 125.7095, category: 'landmark', priority: 9.5 },
  { name: 'Samal Public Market (Peñaplata)', lat: 7.0748, lng: 125.7068, category: 'business', priority: 8.9 },
  { name: 'Hagimit Falls Nature Park', lat: 7.0645, lng: 125.7248, category: 'park', priority: 9.3 },
  { name: 'Maxima AquaFun & Marine Sanctuary', lat: 7.0492, lng: 125.6895, category: 'resort', priority: 9.1 },
  { name: 'Mount Puting Bato Peak', lat: 7.0652, lng: 125.7688, category: 'landmark', priority: 9.4 },
  { name: 'Pearl Farm Beach Resort', lat: 7.0071, lng: 125.72686, category: 'resort', priority: 9.8 },
  { name: 'Malipano Island Villas', lat: 7.0095, lng: 125.7185, category: 'resort', priority: 9.2 },
  { name: 'Hof Gorei Beach Resort', lat: 6.99392, lng: 125.72789, category: 'resort', priority: 9.1 },
  { name: 'Coralis Beach Resort', lat: 6.9885, lng: 125.7275, category: 'resort', priority: 8.9 },
  { name: 'Sabang Cliff', lat: 6.9749, lng: 125.72464, category: 'park', priority: 9.0 },
  { name: 'Kaputian Beach Park', lat: 6.9655, lng: 125.7258, category: 'resort', priority: 9.4 },
  { name: 'Isla Reta Beach Resort', lat: 6.9535, lng: 125.6945, category: 'resort', priority: 9.4 },
  { name: 'Babu Santa Beach Resort', lat: 6.9462, lng: 125.6892, category: 'resort', priority: 9.0 },
  { name: 'Dayang Beach Resort', lat: 6.9596, lng: 125.6975, category: 'resort', priority: 8.9 },
  { name: 'Limao', lat: 7.0945, lng: 125.6725, category: 'district', priority: 8.8 },
  { name: 'Catagman', lat: 7.0785, lng: 125.6795, category: 'district', priority: 8.7 },
  { name: 'Aundanao', lat: 7.0365, lng: 125.7245, category: 'district', priority: 8.7 },
  { name: 'Kaputian', lat: 6.9695, lng: 125.7295, category: 'district', priority: 9.3 },
  { name: 'Talikud Island', lat: 6.9445, lng: 125.6925, category: 'district', priority: 9.4 },

  // =========================================================================
  // 4. DAVAO MAINLAND HOTELS, AIRPORT FACILITIES, PORTS & BUSINESS CENTERS
  // =========================================================================
  { name: 'DVO Main Passenger Terminal', lat: 7.1292, lng: 125.6458, category: 'landmark', priority: 9.5 },
  { name: 'CAAP Davao Control Tower', lat: 7.12758, lng: 125.64292, category: 'landmark', priority: 9.1 },
  { name: 'PAF Tactical Operations Group 11', lat: 7.1235, lng: 125.6462, category: 'landmark', priority: 8.9 },
  { name: 'Sta. Ana Wharf Passenger Terminal', lat: 7.0766, lng: 125.6272, category: 'landmark', priority: 9.4 },
  { name: 'Kadayawan Cultural Village', lat: 7.07505, lng: 125.62618, category: 'landmark', priority: 9.1 },
  { name: 'Philippine Coast Guard Station Davao', lat: 7.0779, lng: 125.627, category: 'landmark', priority: 9.0 },
  { name: 'Marco Polo Davao', lat: 7.07206, lng: 125.61128, category: 'resort', priority: 9.6 },
  { name: 'Apo View Hotel', lat: 7.06941, lng: 125.6078, category: 'resort', priority: 9.1 },
  { name: 'The Royal Mandaya Hotel', lat: 7.0695, lng: 125.61037, category: 'resort', priority: 9.1 },
  { name: 'Seda Abreeza', lat: 7.08955, lng: 125.61055, category: 'resort', priority: 9.3 },
  { name: 'Park Inn by Radisson Davao', lat: 7.0974, lng: 125.6305, category: 'resort', priority: 9.3 },
  { name: 'SMX Convention Center Davao', lat: 7.0981, lng: 125.6311, category: 'landmark', priority: 9.2 },
  { name: 'Azuela Cove Waterfront & Marina', lat: 7.1011, lng: 125.6499, category: 'landmark', priority: 9.6 },
  { name: 'The Residences at Azuela Cove', lat: 7.1012, lng: 125.6493, category: 'resort', priority: 9.3 },
  { name: 'Acacia Hotel Davao', lat: 7.09933, lng: 125.62825, category: 'resort', priority: 9.1 },
  { name: 'Waterfront Insular Hotel Davao', lat: 7.1068, lng: 125.65038, category: 'resort', priority: 9.8 },
  { name: 'Cafe Uno · Vinta Bar', lat: 7.106, lng: 125.6508, category: 'dining', priority: 8.7 },
  { name: 'Pearl Farm Marina Wharf', lat: 7.10455, lng: 125.65085, category: 'resort', priority: 9.2 },
  { name: 'Lanang Aplaya Resort', lat: 7.10362, lng: 125.64984, category: 'resort', priority: 9.1 },
  { name: 'Garden Bay Resort & Restaurant', lat: 7.10795, lng: 125.65155, category: 'resort', priority: 9.0 },
  { name: 'E&G International Language Academy', lat: 7.10885, lng: 125.65215, category: 'landmark', priority: 8.8 },
  { name: 'Dusit Thani Residence & dusitD2 Davao', lat: 7.10929, lng: 125.65062, category: 'resort', priority: 9.5 },
  { name: 'Grand Regal Hotel Davao', lat: 7.10394, lng: 125.64123, category: 'resort', priority: 8.9 },
  { name: 'Bonguyan Beach Resort', lat: 7.04133, lng: 125.58057, category: 'resort', priority: 8.9 },
  { name: 'Mergrande Ocean Resort', lat: 7.0315, lng: 125.5299, category: 'resort', priority: 9.2 },
  { name: 'Villa Margarita Beach Resort', lat: 7.0268, lng: 125.5231, category: 'resort', priority: 8.9 },
  { name: 'Bago Aplaya Esplanade', lat: 7.04045, lng: 125.53752, category: 'park', priority: 9.1 },
  { name: 'Talomo Beach', lat: 7.0432, lng: 125.5768, category: 'park', priority: 8.9 },
  { name: 'Dumoy', lat: 7.0325, lng: 125.5321, category: 'district', priority: 9.0 },
  { name: 'Bago Aplaya', lat: 7.0412, lng: 125.5394, category: 'district', priority: 9.1 },
  { name: 'Toril Poblacion', lat: 7.0185, lng: 125.4985, category: 'district', priority: 9.2 },
  { name: 'Eden Nature Park & Resort', lat: 7.0325, lng: 125.4425, category: 'resort', priority: 9.5 },
  { name: 'Malagos Garden Resort', lat: 7.19101, lng: 125.42738, category: 'resort', priority: 9.7 },
  { name: 'Philippine Eagle Center', lat: 7.1849, lng: 125.4153, category: 'landmark', priority: 9.8 },
  { name: 'Bemwa Farm', lat: 7.2145, lng: 125.3985, category: 'park', priority: 9.0 },
];

/**
 * Full geo-verified directory of resorts, hotels, marinas, public markets, schools, clinics,
 * businesses, dining, and barangays across all of Samal Island (including Northern Samal),
 * Talikud Island, Davao City Mainland, and Malagos.
 */
export const SAMAL_AND_DAVAO_POIS: ReadonlyArray<GeoVerifiedPoi> = (() => {
  const merged: GeoVerifiedPoi[] = [...CURATED_SAMAL_AND_DAVAO_POIS];
  for (let i = 0; i < SUPPLEMENT_DATA.samalPois.length; i++) {
    const sp = SUPPLEMENT_DATA.samalPois[i];
    const xz = latLngToWorldXZ(sp.lat, sp.lng);
    if (samalIslandMask(xz.x, xz.z) <= 0) continue;
    merged.push({
      name: sp.name,
      lat: sp.lat,
      lng: sp.lng,
      category: sp.category,
      priority:
        sp.category === 'resort'
          ? Math.max(sp.priority, 8.85)
          : Math.max(sp.priority, 8.15),
    });
  }
  return merged;
})();
