export type LightingPresetId =
  | 'morning'
  | 'midday'
  | 'afternoon'
  | 'sunset'
  | 'twilight'
  | 'night';

export type WeatherModeId =
  | 'clear-trade-wind'
  | 'tropical-rain'
  | 'highland-mist';

export interface WeatherModePreset {
  id: WeatherModeId;
  label: string;
  shortLabel: string;
  description: string;
}

export type DroneTourId =
  | 'downtown-coastal'
  | 'samal-bridge-resorts'
  | 'tagum-palm-landmarks';

export interface DroneTourChapter {
  progressStart: number;
  title: string;
  subtitle: string;
  lat: number;
  lng: number;
}

export interface DroneTourSpec {
  id: DroneTourId;
  name: string;
  shortLabel: string;
  subtitle: string;
  durationSec: number;
  chapters: DroneTourChapter[];
}

export type AltitudeModeOption =
  | 'RELATIVE_TO_GROUND'
  | 'RELATIVE_TO_MESH'
  | 'ABSOLUTE'
  | 'CLAMP_TO_GROUND';

export type MapModeOption = 'HYBRID' | 'SATELLITE';

export type DetailClarity = 'standard' | 'crisp' | 'ultra';

export type FlightSpeed = 'scenic' | 'normal' | 'quick';

export type FreeFlightSpeedMode = 'precision' | 'cruise' | 'rapid';

export type FreeFlightAction =
  | 'forward'
  | 'backward'
  | 'left'
  | 'right'
  | 'turnLeft'
  | 'turnRight'
  | 'climb'
  | 'descend'
  | 'boost';

export type DrawerTab = 'itinerary' | 'navigation' | 'terrain';

export type LandmarkCategory =
  | 'landmarks'
  | 'samal'
  | 'malagos'
  | 'tagum'
  | 'food'
  | 'nature';

export interface DavaoLandmark {
  id: string;
  name: string;
  address: string;
  lat: number;
  lng: number;
  category: LandmarkCategory;
  primaryType: string;
  rating: number;
  description: string;
}

export interface LatLngAltitudePoint {
  lat: number;
  lng: number;
  altitude: number;
}

export interface CameraState {
  center: LatLngAltitudePoint;
  range: number;
  heading: number;
  tilt: number;
  roll: number;
  fov: number;
  eyeAltitudeMeters?: number;
}

export interface LightingPreset {
  id: LightingPresetId;
  label: string;
  timeLabel: string;
  description: string;
  sunAzimuthDeg: number;
  sunElevationDeg: number;
  routeStrokeColor: string;
  routeOuterColor: string;
  pinActiveBg: string;
  pinActiveBorder: string;
  pinDefaultBg: string;
  pinDefaultBorder: string;
  accentDot: string;
}

export type MapLabelCategory =
  | 'resort'
  | 'landmark'
  | 'park'
  | 'business'
  | 'dining'
  | 'street'
  | 'district';

export interface MapLabelVisibility {
  enabled: boolean;
  resorts: boolean;
  landmarks: boolean;
  parks: boolean;
  businesses: boolean;
  dining: boolean;
  streets: boolean;
  districts: boolean;
}

export type DataDetailLevel = 'minimal' | 'standard' | 'maximum';

export interface WorldLayerVisibility {
  buildings: boolean;
  roads: boolean;
  vegetation: boolean;
  reefsAndBoats: boolean;
  itineraryRoute: boolean;
}

export interface FocusedMapTag {
  id: string;
  name: string;
  lat: number;
  lng: number;
  category: MapLabelCategory;
  subType?: string;
}

export interface ProjectedMapLabel {
  id: string;
  name: string;
  category: MapLabelCategory;
  subType?: string;
  lat: number;
  lng: number;
  x: number;
  y: number;
  opacity: number;
  priority: number;
  isPinned?: boolean;
}

export interface TerrainSettings {
  altitudeMode: AltitudeModeOption;
  markerElevationOffset: number;
  extrudedPillars: boolean;
  showRoutePath: boolean;
  flightCruiseAltitude: number;
  mapMode: MapModeOption;
  detailClarity: DetailClarity;
  terrainExaggeration: number;
  dataDetailLevel: DataDetailLevel;
  worldLayers: WorldLayerVisibility;
  labels: MapLabelVisibility;
}

export interface ItineraryStop {
  id: string;
  placeId: string;
  name: string;
  address: string;
  lat: number;
  lng: number;
  elevationMeters?: number;
  primaryType?: string;
  rating?: number;
}

export type ItineraryByDate = Record<string, ItineraryStop[]>;

export interface SavedTrip {
  id: string;
  name: string;
  dateKey: string;
  stops: ItineraryStop[];
  createdAt: string;
  updatedAt: string;
}

export interface ElevationSample {
  distanceKm: number;
  elevationMeters: number;
  lat: number;
  lng: number;
}

export interface VistaPreset {
  id: string;
  name: string;
  subtitle: string;
  camera: CameraState;
  durationMillis: number;
  focusTag?: FocusedMapTag;
}

export interface FlightLegState {
  activeStopIndex: number;
  isFlying: boolean;
  flightFromIndex: number | null;
  flightToIndex: number | null;
}
