import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addStopToDate,
  buildElevatedArcCoordinates,
  computeElevationStats,
  computeTotalItineraryDistanceMeters,
  deleteSavedTrip,
  getNextFlightTransition,
  getPreviousFlightTransition,
  parseItineraries,
  parseSavedTrips,
  removeStopFromDate,
  renameSavedTrip,
  reorderStopInDate,
  saveRouteSequenceAsTrip,
  serializeItineraries,
  serializeSavedTrips,
  updateSavedTripSequence,
} from './itinerary';
import type { ItineraryStop } from '../types/explorer';

const makeStop = (id: string, name: string, lat: number, lng: number): ItineraryStop => ({
  id,
  placeId: `place_${id}`,
  name,
  address: 'Davao City, Philippines',
  lat,
  lng,
});

test('sequential Play transitions advance 1 -> 2, 2 -> 3, and restart at end', () => {
  assert.equal(getNextFlightTransition(0, 0), null);

  const single = getNextFlightTransition(0, 1);
  assert.equal(single?.toIndex, 0);
  assert.equal(single?.isRestart, false);

  const firstPress = getNextFlightTransition(0, 3);
  assert.deepEqual(firstPress, {
    fromIndex: 0,
    toIndex: 1,
    isRestart: false,
    label: 'Fly 1 → 2',
  });

  const secondPress = getNextFlightTransition(1, 3);
  assert.deepEqual(secondPress, {
    fromIndex: 1,
    toIndex: 2,
    isRestart: false,
    label: 'Fly 2 → 3',
  });

  const thirdPress = getNextFlightTransition(2, 3);
  assert.deepEqual(thirdPress, {
    fromIndex: 2,
    toIndex: 0,
    isRestart: true,
    label: 'Restart → 1',
  });
});

test('previous flight transition steps backward and stops at index 0', () => {
  assert.equal(getPreviousFlightTransition(0, 3), null);
  const back = getPreviousFlightTransition(2, 3);
  assert.equal(back?.fromIndex, 2);
  assert.equal(back?.toIndex, 1);
});

test('date-keyed itinerary add, reorder, remove, and persistence round-trip', () => {
  const date = '2026-12-05';
  const s1 = makeStop('a', 'Location A', 7.065, 125.608);
  const s2 = makeStop('b', 'Location B', 7.082, 125.619);
  const s3 = makeStop('c', 'Location C', 7.095, 125.712);

  let state = addStopToDate({}, date, s1);
  state = addStopToDate(state, date, s2);
  state = addStopToDate(state, date, s3);
  assert.equal(state[date].length, 3);

  state = reorderStopInDate(state, date, 2, 0);
  assert.deepEqual(
    state[date].map((s) => s.id),
    ['c', 'a', 'b']
  );

  const serialized = serializeItineraries(state);
  const restored = parseItineraries(serialized);
  assert.deepEqual(restored, state);

  state = removeStopFromDate(state, date, 'a');
  assert.deepEqual(
    state[date].map((s) => s.id),
    ['c', 'b']
  );
});

test('parseItineraries safely rejects malformed JSON and invalid date keys', () => {
  assert.deepEqual(parseItineraries('{not-valid-json'), {});
  assert.deepEqual(parseItineraries(JSON.stringify({ invalidDate: [] })), {});
});

test('buildElevatedArcCoordinates creates smooth 32-step Cubic Bezier elevated arc points across legs', () => {
  const stops = [
    makeStop('1', 'Davao', 7.07, 125.61),
    makeStop('2', 'Samal', 7.09, 125.71),
  ];
  const arc = buildElevatedArcCoordinates(stops, 80);
  assert.equal(arc.length, 33);
  assert.equal(arc[0].altitude, 80);
  assert.equal(arc[arc.length - 1].altitude, 80);
  const mid = arc[Math.floor(arc.length / 2)];
  assert.ok(mid.altitude > 120, `Expected smooth Bezier midpoint arc lift, got ${mid.altitude}`);
});

test('Saved Trips can be created from a Route Sequence, renamed with dates/notes, updated, persisted, and deleted', () => {
  const stops = [
    makeStop('1', "People's Park Davao", 7.0703, 125.6105),
    makeStop('2', 'San Pedro Cathedral', 7.0644, 125.6088),
  ];
  const savedRes = saveRouteSequenceAsTrip([], {
    name: '',
    dateKey: '2026-12-18',
    stops,
  });
  assert.ok(savedRes.created, 'Expected saved trip to be created');
  assert.equal(savedRes.trips.length, 1);
  assert.equal(savedRes.created?.stops.length, 2);
  assert.ok(savedRes.created?.name.includes('Trip ·'), 'Falls back to readable date trip name');

  const tripId = savedRes.created!.id;
  const renamed = renameSavedTrip(
    savedRes.trips,
    tripId,
    'Dec 18, 2026 · Downtown & Durian Walk'
  );
  assert.equal(renamed[0].name, 'Dec 18, 2026 · Downtown & Durian Walk');

  const updated = updateSavedTripSequence(
    renamed,
    tripId,
    [...stops, makeStop('3', 'Magsaysay Durian Market', 7.0743, 125.6251)],
    '2026-12-19'
  );
  assert.equal(updated[0].stops.length, 3);
  assert.equal(updated[0].dateKey, '2026-12-19');

  const roundTrip = parseSavedTrips(serializeSavedTrips(updated));
  assert.equal(roundTrip.length, 1);
  assert.equal(roundTrip[0].name, 'Dec 18, 2026 · Downtown & Durian Walk');
  assert.equal(roundTrip[0].stops.length, 3);

  const afterDelete = deleteSavedTrip(roundTrip, tripId);
  assert.equal(afterDelete.length, 0);
});

test('computeElevationStats and total distance calculate accurately', () => {
  const stats = computeElevationStats([
    { distanceKm: 0, elevationMeters: 10, lat: 7.07, lng: 125.61 },
    { distanceKm: 1, elevationMeters: 55, lat: 7.08, lng: 125.61 },
    { distanceKm: 2, elevationMeters: 30, lat: 7.09, lng: 125.61 },
    { distanceKm: 3, elevationMeters: 90, lat: 7.1, lng: 125.61 },
  ]);
  assert.deepEqual(stats, { minMeters: 10, maxMeters: 90, gainMeters: 105 });

  const dist = computeTotalItineraryDistanceMeters([
    makeStop('1', 'A', 7.07, 125.61),
    makeStop('2', 'B', 7.08, 125.61),
  ]);
  assert.ok(dist > 1000 && dist < 1200);
});

test('Route Sequence always starts with Current Location as item 1 and protects index 0', async () => {
  const {
    CURRENT_LOCATION_STOP_ID,
    countDestinationStops,
    createCurrentLocationStop,
    ensureCurrentLocationFirst,
    isCurrentLocationStop,
    updateCurrentLocationInDate,
  } = await import('./itinerary');

  const origin = createCurrentLocationStop({
    lat: 7.0695,
    lng: 125.603,
    elevationMeters: 18,
  });
  assert.equal(origin.id, CURRENT_LOCATION_STOP_ID);
  assert.equal(origin.name, 'Current Location');
  assert.equal(isCurrentLocationStop(origin), true);

  // Empty sequence still begins with Current Location as item 1
  const emptySeq = ensureCurrentLocationFirst([], origin);
  assert.equal(emptySeq.length, 1);
  assert.equal(emptySeq[0].name, 'Current Location');
  assert.equal(countDestinationStops(emptySeq), 0);

  // Adding stops prepends Current Location at index 0
  const date = '2026-12-20';
  const s1 = makeStop('park', "People's Park Davao", 7.0704, 125.6081);
  const s2 = makeStop('cathedral', 'San Pedro Cathedral', 7.0647, 125.6095);

  let state = addStopToDate({}, date, s1, origin);
  state = addStopToDate(state, date, s2, origin);
  assert.deepEqual(
    state[date].map((s) => s.name),
    ['Current Location', "People's Park Davao", 'San Pedro Cathedral']
  );
  assert.equal(countDestinationStops(state[date]), 2);

  // Cannot reorder Current Location (index 0) or move another stop above it
  const blockedMove = reorderStopInDate(state, date, 1, 0);
  assert.deepEqual(
    blockedMove[date].map((s) => s.name),
    ['Current Location', "People's Park Davao", 'San Pedro Cathedral']
  );

  // Reordering destination stops (indices >= 1) works cleanly
  state = reorderStopInDate(state, date, 2, 1);
  assert.deepEqual(
    state[date].map((s) => s.name),
    ['Current Location', 'San Pedro Cathedral', "People's Park Davao"]
  );

  // Updating Current Location updates index 0 while preserving destinations
  const updatedOrigin = createCurrentLocationStop({
    lat: 7.0987,
    lng: 125.6316,
    address: 'Current Map View · 7.0987° N, 125.6316° E',
  });
  state = updateCurrentLocationInDate(state, date, updatedOrigin);
  assert.equal(state[date][0].lat, 7.0987);
  assert.equal(state[date].length, 3);

  // Removing Current Location is ignored; removing all destinations cleans up the date
  state = removeStopFromDate(state, date, CURRENT_LOCATION_STOP_ID);
  assert.equal(state[date].length, 3);
  state = removeStopFromDate(state, date, 'cathedral');
  assert.equal(state[date].length, 2);
  state = removeStopFromDate(state, date, 'park');
  assert.equal(state[date], undefined);
});
