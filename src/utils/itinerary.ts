import type {
  ElevationSample,
  ItineraryByDate,
  ItineraryStop,
  SavedTrip,
} from '../types/explorer';
import { computeDistanceMeters } from './camera';

export const ITINERARY_STORAGE_KEY = 'davao-vista-3d:itineraries:v1';
export const SAVED_TRIPS_STORAGE_KEY = 'davao-vista-3d:saved-trips:v1';
export const CURRENT_LOCATION_STOP_ID = 'current-location';

export function isCurrentLocationStop(
  stop: ItineraryStop | null | undefined
): boolean {
  return Boolean(
    stop &&
      (stop.id === CURRENT_LOCATION_STOP_ID ||
        stop.placeId === CURRENT_LOCATION_STOP_ID)
  );
}

export function formatLatLngSubtitle(
  lat: number,
  lng: number,
  prefix = 'Map View'
): string {
  return `${lat.toFixed(4)}° N, ${lng.toFixed(4)}° E · ${prefix}`;
}

export function createCurrentLocationStop(params: {
  lat: number;
  lng: number;
  elevationMeters?: number;
  address?: string;
}): ItineraryStop {
  return {
    id: CURRENT_LOCATION_STOP_ID,
    placeId: CURRENT_LOCATION_STOP_ID,
    name: 'Current Location',
    address: params.address ?? formatLatLngSubtitle(params.lat, params.lng),
    lat: params.lat,
    lng: params.lng,
    elevationMeters: params.elevationMeters,
    primaryType: 'Starting Origin',
  };
}

export function ensureCurrentLocationFirst(
  stops: ItineraryStop[],
  fallbackOrigin: {
    lat: number;
    lng: number;
    elevationMeters?: number;
    address?: string;
  }
): ItineraryStop[] {
  if (stops.length > 0 && isCurrentLocationStop(stops[0])) {
    return [
      stops[0],
      ...stops.slice(1).filter((s) => !isCurrentLocationStop(s)),
    ];
  }
  return [
    createCurrentLocationStop(fallbackOrigin),
    ...stops.filter((s) => !isCurrentLocationStop(s)),
  ];
}

export function countDestinationStops(stops: ItineraryStop[]): number {
  let count = 0;
  for (const s of stops) {
    if (!isCurrentLocationStop(s)) count += 1;
  }
  return count;
}

export function updateCurrentLocationInDate(
  itineraries: ItineraryByDate,
  dateKey: string,
  nextOrigin: ItineraryStop
): ItineraryByDate {
  const current = itineraries[dateKey];
  if (!current || current.length === 0) return itineraries;
  const destinations = current.filter((s) => !isCurrentLocationStop(s));
  if (destinations.length === 0) return itineraries;
  return {
    ...itineraries,
    [dateKey]: [createCurrentLocationStop(nextOrigin), ...destinations],
  };
}

export function getTodayDateKey(now: Date = new Date()): string {
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function formatDateLabel(dateKey: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey);
  if (!match) return dateKey;
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return date.toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });
}

export function defaultTripNameForDate(dateKey: string): string {
  return `Davao Trip · ${formatDateLabel(dateKey)}`;
}

export function saveRouteSequenceAsTrip(
  trips: SavedTrip[],
  params: {
    name?: string;
    dateKey: string;
    stops: ItineraryStop[];
    id?: string;
    nowIso?: string;
  }
): { trips: SavedTrip[]; created: SavedTrip | null } {
  if (!params.stops || params.stops.length === 0) {
    return { trips, created: null };
  }
  const nowIso = params.nowIso ?? new Date().toISOString();
  const trimmedName = (params.name ?? '').trim();
  const finalName = trimmedName || defaultTripNameForDate(params.dateKey);
  const created: SavedTrip = {
    id:
      params.id ??
      `trip-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    name: finalName,
    dateKey: params.dateKey,
    stops: params.stops.map((stop) => ({ ...stop })),
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  return {
    trips: [created, ...trips],
    created,
  };
}

export function updateSavedTripSequence(
  trips: SavedTrip[],
  tripId: string,
  stops: ItineraryStop[],
  dateKey?: string,
  nowIso?: string
): SavedTrip[] {
  if (!stops || stops.length === 0) return trips;
  const updatedAt = nowIso ?? new Date().toISOString();
  return trips.map((trip) =>
    trip.id === tripId
      ? {
          ...trip,
          dateKey: dateKey ?? trip.dateKey,
          stops: stops.map((stop) => ({ ...stop })),
          updatedAt,
        }
      : trip
  );
}

export function renameSavedTrip(
  trips: SavedTrip[],
  tripId: string,
  nextName: string,
  nowIso?: string
): SavedTrip[] {
  const trimmed = nextName.trim();
  if (!trimmed) return trips;
  const updatedAt = nowIso ?? new Date().toISOString();
  return trips.map((trip) =>
    trip.id === tripId
      ? {
          ...trip,
          name: trimmed,
          updatedAt,
        }
      : trip
  );
}

export function deleteSavedTrip(
  trips: SavedTrip[],
  tripId: string
): SavedTrip[] {
  return trips.filter((trip) => trip.id !== tripId);
}

export function serializeSavedTrips(trips: SavedTrip[]): string {
  return JSON.stringify(trips);
}

export function parseSavedTrips(raw: string | null): SavedTrip[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    const clean: SavedTrip[] = [];
    for (const entry of parsed) {
      if (!entry || typeof entry !== 'object') continue;
      const candidate = entry as Partial<SavedTrip>;
      if (
        typeof candidate.id !== 'string' ||
        typeof candidate.name !== 'string' ||
        !candidate.name.trim() ||
        typeof candidate.dateKey !== 'string' ||
        !/^\d{4}-\d{2}-\d{2}$/.test(candidate.dateKey) ||
        !Array.isArray(candidate.stops)
      ) {
        continue;
      }
      const validStops: ItineraryStop[] = [];
      for (const item of candidate.stops) {
        if (
          item &&
          typeof item === 'object' &&
          typeof item.id === 'string' &&
          typeof item.name === 'string' &&
          typeof item.lat === 'number' &&
          typeof item.lng === 'number'
        ) {
          validStops.push(item);
        }
      }
      if (validStops.length === 0) continue;
      const fallbackIso = '2026-01-01T00:00:00.000Z';
      clean.push({
        id: candidate.id,
        name: candidate.name.trim(),
        dateKey: candidate.dateKey,
        stops: validStops,
        createdAt:
          typeof candidate.createdAt === 'string'
            ? candidate.createdAt
            : fallbackIso,
        updatedAt:
          typeof candidate.updatedAt === 'string'
            ? candidate.updatedAt
            : fallbackIso,
      });
    }
    return clean;
  } catch {
    return [];
  }
}

export function addStopToDate(
  itineraries: ItineraryByDate,
  dateKey: string,
  stop: ItineraryStop,
  originStop?: ItineraryStop
): ItineraryByDate {
  const current = itineraries[dateKey] ?? [];
  const base = originStop
    ? ensureCurrentLocationFirst(current, originStop)
    : current;
  return {
    ...itineraries,
    [dateKey]: [...base, stop],
  };
}

export function removeStopFromDate(
  itineraries: ItineraryByDate,
  dateKey: string,
  stopId: string
): ItineraryByDate {
  if (stopId === CURRENT_LOCATION_STOP_ID) return itineraries;
  const current = itineraries[dateKey] ?? [];
  const next = current.filter((item) => item.id !== stopId);
  if (countDestinationStops(next) === 0) {
    const copy = { ...itineraries };
    delete copy[dateKey];
    return copy;
  }
  return {
    ...itineraries,
    [dateKey]: next,
  };
}

export function reorderStopInDate(
  itineraries: ItineraryByDate,
  dateKey: string,
  fromIndex: number,
  toIndex: number
): ItineraryByDate {
  const current = itineraries[dateKey] ?? [];
  const minIndex =
    current.length > 0 && isCurrentLocationStop(current[0]) ? 1 : 0;
  if (
    fromIndex < minIndex ||
    toIndex < minIndex ||
    fromIndex >= current.length ||
    toIndex >= current.length ||
    fromIndex === toIndex
  ) {
    return itineraries;
  }
  const updated = [...current];
  const [moved] = updated.splice(fromIndex, 1);
  updated.splice(toIndex, 0, moved);
  return {
    ...itineraries,
    [dateKey]: updated,
  };
}

export function updateStopElevation(
  itineraries: ItineraryByDate,
  dateKey: string,
  stopId: string,
  elevationMeters: number
): ItineraryByDate {
  const current = itineraries[dateKey];
  if (!current) return itineraries;
  return {
    ...itineraries,
    [dateKey]: current.map((stop) =>
      stop.id === stopId ? { ...stop, elevationMeters } : stop
    ),
  };
}

export interface FlightTransition {
  fromIndex: number;
  toIndex: number;
  isRestart: boolean;
  label: string;
}

/**
 * Computes the exact sequential leg executed when pressing the Play button:
 * - On Stop 1 (index 0) with >= 2 stops: flies from Stop 1 -> Stop 2 (0 -> 1).
 * - Press again on Stop 2 (index 1): flies from Stop 2 -> Stop 3 (1 -> 2).
 * - On the final stop: restarts smoothly back to Stop 1 (last -> 0).
 * - With 1 stop: focuses Stop 1 (0 -> 0).
 * - With 0 stops: returns null.
 */
export function getNextFlightTransition(
  currentStopIndex: number,
  totalStops: number
): FlightTransition | null {
  if (totalStops <= 0) return null;
  if (totalStops === 1) {
    return {
      fromIndex: 0,
      toIndex: 0,
      isRestart: false,
      label: 'Focus Stop 1',
    };
  }

  const safeCurrent = Math.max(0, Math.min(currentStopIndex, totalStops - 1));
  if (safeCurrent < totalStops - 1) {
    const nextIdx = safeCurrent + 1;
    return {
      fromIndex: safeCurrent,
      toIndex: nextIdx,
      isRestart: false,
      label: `Fly ${safeCurrent + 1} → ${nextIdx + 1}`,
    };
  }

  return {
    fromIndex: safeCurrent,
    toIndex: 0,
    isRestart: true,
    label: 'Restart → 1',
  };
}

export function getPreviousFlightTransition(
  currentStopIndex: number,
  totalStops: number
): FlightTransition | null {
  if (totalStops <= 1) return null;
  const safeCurrent = Math.max(0, Math.min(currentStopIndex, totalStops - 1));
  if (safeCurrent === 0) return null;
  const prevIdx = safeCurrent - 1;
  return {
    fromIndex: safeCurrent,
    toIndex: prevIdx,
    isRestart: false,
    label: `Back ${safeCurrent + 1} → ${prevIdx + 1}`,
  };
}

export function computeTotalItineraryDistanceMeters(stops: ItineraryStop[]): number {
  if (stops.length < 2) return 0;
  let total = 0;
  for (let i = 1; i < stops.length; i += 1) {
    total += computeDistanceMeters(stops[i - 1], stops[i]);
  }
  return total;
}

export function computeElevationStats(samples: ElevationSample[]): {
  minMeters: number;
  maxMeters: number;
  gainMeters: number;
} {
  if (samples.length === 0) {
    return { minMeters: 0, maxMeters: 0, gainMeters: 0 };
  }
  let minMeters = samples[0].elevationMeters;
  let maxMeters = samples[0].elevationMeters;
  let gainMeters = 0;

  for (let i = 0; i < samples.length; i += 1) {
    const elev = samples[i].elevationMeters;
    if (elev < minMeters) minMeters = elev;
    if (elev > maxMeters) maxMeters = elev;
    if (i > 0) {
      const diff = elev - samples[i - 1].elevationMeters;
      if (diff > 0) gainMeters += diff;
    }
  }

  return {
    minMeters: Math.round(minMeters),
    maxMeters: Math.round(maxMeters),
    gainMeters: Math.round(gainMeters),
  };
}

/**
 * Generates an elevated geodesic flight-arc polyline between sequential stops,
 * used when stops cross water (e.g. Davao City <-> Samal Island) or as immediate 3D visual link.
 */
export function buildElevatedArcCoordinates(
  stops: ItineraryStop[],
  baseOffsetMeters: number,
  arcLiftMeters = 120
): Array<{ lat: number; lng: number; altitude: number }> {
  if (stops.length < 2) return [];
  const points: Array<{ lat: number; lng: number; altitude: number }> = [];
  const stepsPerLeg = 32;

  for (let leg = 0; leg < stops.length - 1; leg += 1) {
    const start = stops[leg];
    const end = stops[leg + 1];
    const dist = computeDistanceMeters(start, end);
    const dynamicLift = Math.min(
      1150,
      Math.max(arcLiftMeters, Math.pow(Math.max(10, dist / 10), 0.78) * 9.2)
    );
    const shoulderAlt = baseOffsetMeters + dynamicLift * 1.28;

    for (let step = 0; step <= stepsPerLeg; step += 1) {
      if (leg > 0 && step === 0) continue;
      const t = step / stepsPerLeg;
      const mt = 1 - t;
      const w0 = mt * mt * mt;
      const w1 = 3 * mt * mt * t;
      const w2 = 3 * mt * t * t;
      const w3 = t * t * t;
      const lat =
        w0 * start.lat +
        w1 * (start.lat + (end.lat - start.lat) * 0.25) +
        w2 * (start.lat + (end.lat - start.lat) * 0.75) +
        w3 * end.lat;
      const lng =
        w0 * start.lng +
        w1 * (start.lng + (end.lng - start.lng) * 0.25) +
        w2 * (start.lng + (end.lng - start.lng) * 0.75) +
        w3 * end.lng;
      const altitude =
        w0 * baseOffsetMeters +
        w1 * shoulderAlt +
        w2 * shoulderAlt +
        w3 * baseOffsetMeters;
      points.push({
        lat,
        lng,
        altitude: Math.round(altitude),
      });
    }
  }

  return points;
}

export function serializeItineraries(itineraries: ItineraryByDate): string {
  return JSON.stringify(itineraries);
}

export function parseItineraries(raw: string | null): ItineraryByDate {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return {};
    }
    const clean: ItineraryByDate = {};
    for (const [dateKey, list] of Object.entries(parsed as Record<string, unknown>)) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey) || !Array.isArray(list)) continue;
      const validStops: ItineraryStop[] = [];
      for (const item of list) {
        if (
          item &&
          typeof item === 'object' &&
          typeof (item as ItineraryStop).id === 'string' &&
          typeof (item as ItineraryStop).name === 'string' &&
          typeof (item as ItineraryStop).lat === 'number' &&
          typeof (item as ItineraryStop).lng === 'number'
        ) {
          validStops.push(item as ItineraryStop);
        }
      }
      if (validStops.length > 0) {
        clean[dateKey] = validStops;
      }
    }
    return clean;
  } catch {
    return {};
  }
}
