import type {
  CameraState,
  FlightSpeed,
  ItineraryStop,
  LightingPreset,
  LightingPresetId,
  TerrainSettings,
  VistaPreset,
} from '../types/explorer';

export const DAVAO_CENTER = {
  lat: 7.0731,
  lng: 125.6128,
} as const;

export const INITIAL_CAMERA: CameraState = {
  center: {
    lat: 7.0695,
    lng: 125.603,
    altitude: 85,
  },
  range: 3050,
  heading: 72,
  tilt: 70,
  roll: 0,
  fov: 45,
};

export const DEFAULT_TERRAIN_SETTINGS: TerrainSettings = {
  altitudeMode: 'RELATIVE_TO_GROUND',
  markerElevationOffset: 85,
  extrudedPillars: true,
  showRoutePath: true,
  flightCruiseAltitude: 420,
  mapMode: 'HYBRID',
  detailClarity: 'crisp',
  terrainExaggeration: 1.65,
  dataDetailLevel: 'maximum',
  worldLayers: {
    buildings: true,
    roads: true,
    vegetation: true,
    reefsAndBoats: true,
    itineraryRoute: true,
  },
  labels: {
    enabled: true,
    resorts: true,
    landmarks: true,
    parks: true,
    businesses: true,
    dining: true,
    streets: true,
    districts: true,
  },
};

export const DAVAO_VISTA_PRESETS: VistaPreset[] = [
  {
    id: 'samal-davao-bridge',
    name: 'Samal–Davao Connector Bridge',
    subtitle: 'Finished 4-lane extradosed bridge linking R. Castillo–Maharlika to Samal Limao Roundabout',
    camera: {
      center: { lat: 7.1015, lng: 125.6556, altitude: 45 },
      range: 2450,
      heading: 18,
      tilt: 64,
      roll: 0,
      fov: 46,
    },
    durationMillis: 2600,
    focusTag: {
      id: 'preset-samal-davao-bridge',
      name: 'Samal–Davao Connector Bridge',
      lat: 7.1015,
      lng: 125.6556,
      category: 'landmark',
      subType: 'Pakiputan Strait Extradosed Crossing',
    },
  },
  {
    id: 'samal-vista',
    name: 'Samal Island Vista',
    subtitle: 'Rise high above Davao City looking east across Pakiputan Strait to Samal Island',
    camera: {
      center: { lat: 7.082, lng: 125.646, altitude: 220 },
      range: 11200,
      heading: 82,
      tilt: 74,
      roll: 0,
      fov: 48,
    },
    durationMillis: 3600,
    focusTag: {
      id: 'preset-samal-vista',
      name: 'ISLAND GARDEN CITY OF SAMAL',
      lat: 7.085,
      lng: 125.712,
      category: 'district',
      subType: 'Pakiputan Strait & Samal Island',
    },
  },
  {
    id: 'babak-port-villarica',
    name: 'Samal · Port of Babak & Villarica Reefs',
    subtitle: 'Port of Babak wharf, fringing coral sandbars, fish cages & Villarica–Tambo resorts',
    camera: {
      center: { lat: 7.1368, lng: 125.6868, altitude: 16 },
      range: 1360,
      heading: 32,
      tilt: 63,
      roll: 0,
      fov: 44,
    },
    durationMillis: 3000,
    focusTag: {
      id: 'preset-babak-port-villarica',
      name: 'Port of Babak & Villarica Reefs',
      lat: 7.1368,
      lng: 125.6868,
      category: 'landmark',
      subType: 'Babak Wharf & Fringing Reefs',
    },
  },
  {
    id: 'shrine-hills-relief',
    name: 'Shrine Hills & City Relief',
    subtitle: 'Sculpted 130m Shrine Hills & Ma-a ridges overlooking Davao River, CBD & Samal',
    camera: {
      center: { lat: 7.0655, lng: 125.586, altitude: 110 },
      range: 2250,
      heading: 76,
      tilt: 71,
      roll: 0,
      fov: 45,
    },
    durationMillis: 3000,
    focusTag: {
      id: 'preset-shrine-hills-relief',
      name: 'Shrine Hills',
      lat: 7.0655,
      lng: 125.586,
      category: 'park',
      subType: 'Matina Overlook Ridge',
    },
  },
  {
    id: 'samal-babak-closeup',
    name: 'Samal North · Babak & Mt. Puting Bato',
    subtitle: 'Babak Wharf, coastal palms & Peñaplata terraces rising to 499m Mt. Puting Bato',
    camera: {
      center: { lat: 7.116, lng: 125.689, altitude: 45 },
      range: 1550,
      heading: 108,
      tilt: 70,
      roll: 0,
      fov: 45,
    },
    durationMillis: 3200,
    focusTag: {
      id: 'preset-samal-babak-closeup',
      name: 'Babak & Mt. Puting Bato',
      lat: 7.116,
      lng: 125.689,
      category: 'landmark',
      subType: 'North Samal Island',
    },
  },
  {
    id: 'samal-south-kaputian',
    name: 'Samal South · Pearl Farm & Kaputian',
    subtitle: 'Pearl Farm stilt villas, Kaputian coral coves & Talikud Island marine sanctuary',
    camera: {
      center: { lat: 6.992, lng: 125.712, altitude: 55 },
      range: 2650,
      heading: 196,
      tilt: 71,
      roll: 0,
      fov: 46,
    },
    durationMillis: 3200,
    focusTag: {
      id: 'preset-samal-south-kaputian',
      name: 'Pearl Farm & Kaputian Coves',
      lat: 6.992,
      lng: 125.712,
      category: 'resort',
      subType: 'South Samal & Talikud Strait',
    },
  },
  {
    id: 'malagos-highlands',
    name: 'Malagos & Eagle Sanctuary',
    subtitle: '334m–554m volcanic upland plateau, cacao orchards & Eagle Sanctuary ridges',
    camera: {
      center: { lat: 7.1888, lng: 125.4245, altitude: 360 },
      range: 1480,
      heading: 262,
      tilt: 69,
      roll: 0,
      fov: 45,
    },
    durationMillis: 3400,
    focusTag: {
      id: 'preset-malagos-highlands',
      name: 'Malagos & Philippine Eagle Center',
      lat: 7.1888,
      lng: 125.4245,
      category: 'park',
      subType: 'Malagos Highlands · Baguio District',
    },
  },
  {
    id: 'west-sunset-apo',
    name: 'Western Sunset & Mt. Apo',
    subtitle: 'Face strictly West across Davao hills toward 2,954m Mount Apo and setting sun',
    camera: {
      center: { lat: 7.068, lng: 125.595, altitude: 120 },
      range: 3200,
      heading: 262,
      tilt: 80,
      roll: 0,
      fov: 47,
    },
    durationMillis: 3400,
    focusTag: {
      id: 'preset-west-sunset-apo',
      name: 'Western Sunset · Mt. Apo',
      lat: 7.068,
      lng: 125.595,
      category: 'landmark',
      subType: 'Facing 2,954m Mount Apo',
    },
  },
  {
    id: 'davao-downtown',
    name: 'Downtown Poblacion',
    subtitle: 'Block-by-block sweep over People’s Park, San Pedro Cathedral, Roxas Ave & CBD',
    camera: {
      center: { lat: 7.0696, lng: 125.6098, altitude: 32 },
      range: 1150,
      heading: 42,
      tilt: 63,
      roll: 0,
      fov: 44,
    },
    durationMillis: 2600,
    focusTag: {
      id: 'preset-davao-downtown',
      name: 'DOWNTOWN POBLACION',
      lat: 7.0696,
      lng: 125.6098,
      category: 'district',
      subType: 'San Pedro · Roxas Ave · People’s Park',
    },
  },
  {
    id: 'coastal-road-highway',
    name: 'Davao Coastal Road Highway',
    subtitle: 'Sweep along the oceanfront Davao City Coastal Bypass Road, Bucana Bridge & esplanade',
    camera: {
      center: { lat: 7.0575, lng: 125.6105, altitude: 38 },
      range: 1350,
      heading: 36,
      tilt: 69,
      roll: 0,
      fov: 45,
    },
    durationMillis: 2800,
    focusTag: {
      id: 'preset-coastal-road-highway',
      name: 'Davao City Coastal Bypass Road',
      lat: 7.0575,
      lng: 125.6105,
      category: 'landmark',
      subType: 'Times Beach & Bucana Waterfront',
    },
  },
  {
    id: 'talomo-bago-aplaya-coast',
    name: 'South Coast · Talomo & Bago Aplaya',
    subtitle: 'Davao City Coastal Road terminus, Bonguyan, Bago Aplaya & Dumoy volcanic-sand bay',
    camera: {
      center: { lat: 7.0445, lng: 125.576, altitude: 22 },
      range: 2350,
      heading: 218,
      tilt: 72,
      roll: 0,
      fov: 45,
    },
    durationMillis: 2800,
    focusTag: {
      id: 'preset-talomo-bago-aplaya-coast',
      name: 'Talomo & Bago Aplaya Coast',
      lat: 7.0445,
      lng: 125.576,
      category: 'park',
      subType: 'South Davao Bayfront',
    },
  },
  {
    id: 'panabo-banana-beach',
    name: 'Panabo, Carmen & Banana Beach',
    subtitle: 'Sweep across Panabo City, Tuganay River & Hijo Bay Banana Beach plantation pier',
    camera: {
      center: { lat: 7.3672, lng: 125.8148, altitude: 28 },
      range: 1650,
      heading: 318,
      tilt: 66,
      roll: 0,
      fov: 45,
    },
    durationMillis: 3200,
    focusTag: {
      id: 'preset-panabo-banana-beach',
      name: 'Banana Beach & Hijo Plantation Pier',
      lat: 7.3672,
      lng: 125.8148,
      category: 'resort',
      subType: 'Hijo Bay · Madaum, Tagum–Panabo Coast',
    },
  },
  {
    id: 'tagum-city-vista',
    name: 'Tagum City · Palm City of the South',
    subtitle: 'Royal Palm highway flyover, New Tagum City Hall, Christ the King Cathedral & Capitol',
    camera: {
      center: { lat: 7.4475, lng: 125.8045, altitude: 48 },
      range: 1850,
      heading: 34,
      tilt: 66,
      roll: 0,
      fov: 45,
    },
    durationMillis: 3400,
    focusTag: {
      id: 'preset-tagum-city-vista',
      name: 'TAGUM CITY · PALM CITY',
      lat: 7.4475,
      lng: 125.8045,
      category: 'district',
      subType: 'New City Hall · Flyover · Davao del Norte Capitol',
    },
  },
  {
    id: 'high-panorama',
    name: 'High Regional Panorama',
    subtitle: 'Elevated regional sweep spanning Tagum, Panabo, Malagos uplands, Davao & Samal Island',
    camera: {
      center: { lat: 7.145, lng: 125.635, altitude: 680 },
      range: 34000,
      heading: 42,
      tilt: 70,
      roll: 0,
      fov: 50,
    },
    durationMillis: 3800,
  },
];

export const LIGHTING_PRESETS: Record<LightingPresetId, LightingPreset> = {
  morning: {
    id: 'morning',
    label: 'Morning',
    timeLabel: '06:30 PHT',
    description: 'Sun rising in the East over Samal Island with warm golden light',
    sunAzimuthDeg: 94,
    sunElevationDeg: 12,
    routeStrokeColor: '#0EA5E9',
    routeOuterColor: '#FFFFFF',
    pinActiveBg: '#EA580C',
    pinActiveBorder: '#FFF7ED',
    pinDefaultBg: '#0284C7',
    pinDefaultBorder: '#F0F9FF',
    accentDot: '#F59E0B',
  },
  midday: {
    id: 'midday',
    label: 'Midday',
    timeLabel: '12:15 PHT',
    description: 'High equatorial tropical sun illuminating Davao Gulf coral shallows',
    sunAzimuthDeg: 185,
    sunElevationDeg: 72,
    routeStrokeColor: '#F59E0B',
    routeOuterColor: '#FFFFFF',
    pinActiveBg: '#D97706',
    pinActiveBorder: '#FFFFFF',
    pinDefaultBg: '#0F172A',
    pinDefaultBorder: '#F8FAFC',
    accentDot: '#38BDF8',
  },
  afternoon: {
    id: 'afternoon',
    label: 'Afternoon',
    timeLabel: '15:45 PHT',
    description: 'Crisp golden tropical afternoon light casting architectural shadows',
    sunAzimuthDeg: 250,
    sunElevationDeg: 34,
    routeStrokeColor: '#F59E0B',
    routeOuterColor: '#1E293B',
    pinActiveBg: '#DC2626',
    pinActiveBorder: '#FEF2F2',
    pinDefaultBg: '#B45309',
    pinDefaultBorder: '#FFFBEB',
    accentDot: '#FB923C',
  },
  sunset: {
    id: 'sunset',
    label: 'Sunset',
    timeLabel: '17:52 PHT',
    description: 'Orange sun setting strictly in the West behind Mt. Apo with sunlit clouds',
    sunAzimuthDeg: 264,
    sunElevationDeg: 4.5,
    routeStrokeColor: '#FBBF24',
    routeOuterColor: '#451A03',
    pinActiveBg: '#F97316',
    pinActiveBorder: '#FFF7ED',
    pinDefaultBg: '#9A3412',
    pinDefaultBorder: '#FFEDD5',
    accentDot: '#F97316',
  },
  twilight: {
    id: 'twilight',
    label: 'Twilight',
    timeLabel: '18:35 PHT',
    description: 'Indigo blue hour after sunset as Davao towers and streetlamps ignite',
    sunAzimuthDeg: 266,
    sunElevationDeg: -2.5,
    routeStrokeColor: '#38BDF8',
    routeOuterColor: '#0C4A6E',
    pinActiveBg: '#F59E0B',
    pinActiveBorder: '#FEF3C7',
    pinDefaultBg: '#0284C7',
    pinDefaultBorder: '#E0F2FE',
    accentDot: '#818CF8',
  },
  night: {
    id: 'night',
    label: 'Night',
    timeLabel: '21:15 PHT',
    description: 'Illuminated 3D building windows, grounded streetlamps, bridges & starry gulf',
    sunAzimuthDeg: 270,
    sunElevationDeg: -28,
    routeStrokeColor: '#FACC15',
    routeOuterColor: '#422006',
    pinActiveBg: '#FACC15',
    pinActiveBorder: '#FEFCE8',
    pinDefaultBg: '#38BDF8',
    pinDefaultBorder: '#E0F2FE',
    accentDot: '#FACC15',
  },
};

export const LIGHTING_PRESET_ORDER: LightingPresetId[] = [
  'morning',
  'midday',
  'afternoon',
  'sunset',
  'twilight',
  'night',
];

export const FLIGHT_DURATION_MS: Record<FlightSpeed, number> = {
  scenic: 12000,
  normal: 3600,
  quick: 1050,
};

/**
 * Computes calm, distance-calibrated flyover duration in milliseconds.
 * Scenic mode glides unhurriedly (12s–20s depending on leg distance) so landmarks,
 * rivers, and coastlines can be admired during a flyover.
 */
export function computeFlightDurationMs(
  speed: FlightSpeed,
  from?: { lat: number; lng: number } | null,
  to?: { lat: number; lng: number } | null
): number {
  const base = FLIGHT_DURATION_MS[speed];
  if (!from || !to) return base;
  const distMeters = computeDistanceMeters(from, to);
  if (speed === 'scenic') {
    return base + Math.min(8000, Math.round(distMeters * 0.55));
  }
  if (speed === 'normal') {
    return base + Math.min(1600, Math.round(distMeters * 0.12));
  }
  return base;
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function normalizeHeading(degrees: number): number {
  const mod = ((degrees % 360) + 360) % 360;
  return Number.isFinite(mod) ? mod : 0;
}

export function clampCameraState(camera: CameraState): CameraState {
  const next: CameraState = {
    center: {
      lat: clamp(camera.center.lat, 6.88, 7.52),
      lng: clamp(camera.center.lng, 125.25, 125.91),
      altitude: clamp(camera.center.altitude, 0, 6500),
    },
    range: clamp(camera.range, 120, 52000),
    heading: normalizeHeading(camera.heading),
    tilt: clamp(camera.tilt, 5, 85),
    roll: clamp(camera.roll, -45, 45),
    fov: clamp(camera.fov, 20, 74),
  };
  if (typeof camera.eyeAltitudeMeters === 'number' && Number.isFinite(camera.eyeAltitudeMeters)) {
    next.eyeAltitudeMeters = clamp(camera.eyeAltitudeMeters, 0, 18000);
  }
  return next;
}

/**
 * Computes initial compass bearing in degrees [0, 360) from point A to point B.
 */
export function computeBearingDegrees(
  from: { lat: number; lng: number },
  to: { lat: number; lng: number }
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const toDeg = (rad: number) => (rad * 180) / Math.PI;

  const lat1 = toRad(from.lat);
  const lat2 = toRad(to.lat);
  const dLng = toRad(to.lng - from.lng);

  if (Math.abs(from.lat - to.lat) < 1e-7 && Math.abs(from.lng - to.lng) < 1e-7) {
    return 62;
  }

  const y = Math.sin(dLng) * Math.cos(lat2);
  const x =
    Math.cos(lat1) * Math.sin(lat2) -
    Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLng);

  return normalizeHeading(toDeg(Math.atan2(y, x)));
}

/**
 * Haversine distance in meters between two geographic points.
 */
export function computeDistanceMeters(
  a: { lat: number; lng: number },
  b: { lat: number; lng: number }
): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);

  const sinDLat = Math.sin(dLat / 2);
  const sinDLng = Math.sin(dLng / 2);
  const h =
    sinDLat * sinDLat + Math.cos(lat1) * Math.cos(lat2) * sinDLng * sinDLng;
  return 2 * R * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

/**
 * Builds a crisp architectural arrival camera state for flying to an itinerary stop.
 */
export function buildStopCamera(
  destination: ItineraryStop,
  origin?: ItineraryStop | null,
  markerOffsetMeters = 85
): CameraState {
  const heading = origin
    ? computeBearingDegrees(origin, destination)
    : 58;
  const baseElevation = destination.elevationMeters ?? 15;
  const targetAltitude = clamp(baseElevation + Math.min(markerOffsetMeters * 0.45, 75), 18, 2200);

  return clampCameraState({
    center: {
      lat: destination.lat,
      lng: destination.lng,
      altitude: targetAltitude,
    },
    range: 720,
    heading,
    tilt: 64,
    roll: 0,
    fov: 42,
  });
}

export function formatAltitude(meters: number): string {
  if (!Number.isFinite(meters)) return '0 m';
  if (meters >= 1000) {
    return `${(meters / 1000).toFixed(2)} km`;
  }
  return `${Math.round(meters)} m`;
}

export function formatPreciseElevation(meters: number): string {
  if (!Number.isFinite(meters)) return '0.0 m';
  const clamped = Math.max(0, meters);
  if (clamped < 200) {
    return `${clamped.toFixed(1)} m`;
  }
  if (clamped < 1000) {
    return `${Math.round(clamped)} m`;
  }
  return `${(clamped / 1000).toFixed(3)} km`;
}

export function formatDistance(meters: number): string {
  if (!Number.isFinite(meters) || meters <= 0) return '0 m';
  if (meters >= 1000) {
    return `${(meters / 1000).toFixed(1)} km`;
  }
  return `${Math.round(meters)} m`;
}

export function getCompassCardinal(heading: number): string {
  const h = normalizeHeading(heading);
  const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  return dirs[Math.round(h / 45) % 8];
}
