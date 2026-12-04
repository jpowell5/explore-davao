import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DAVAO_VISTA_PRESETS,
  DEFAULT_TERRAIN_SETTINGS,
  FLIGHT_DURATION_MS,
  LIGHTING_PRESETS,
  buildStopCamera,
  clampCameraState,
  computeBearingDegrees,
  computeDistanceMeters,
  computeFlightDurationMs,
  formatAltitude,
  formatPreciseElevation,
  getCompassCardinal,
  normalizeHeading,
} from './camera';

test('normalizeHeading wraps negative and >360 headings into [0, 360)', () => {
  assert.equal(normalizeHeading(0), 0);
  assert.equal(normalizeHeading(360), 0);
  assert.equal(normalizeHeading(-90), 270);
  assert.equal(normalizeHeading(450), 90);
});

test('clampCameraState enforces valid Davao, Samal, and Malagos bounds', () => {
  const clamped = clampCameraState({
    center: { lat: 7.07, lng: 125.61, altitude: 99999 },
    range: 20,
    heading: -45,
    tilt: 95,
    roll: 90,
    fov: 10,
  });

  assert.equal(clamped.center.altitude, 6500);
  assert.equal(clamped.range, 120);
  assert.equal(clamped.heading, 315);
  assert.equal(clamped.tilt, 85);
  assert.equal(clamped.fov, 20);

  // Malagos & Philippine Eagle Center (7.1849°N, 125.4153°E) and Mount Apo (6.9875°N, 125.271°E) must not be clamped away
  const eagleCam = clampCameraState({
    center: { lat: 7.1849, lng: 125.4153, altitude: 420 },
    range: 900,
    heading: 290,
    tilt: 62,
    roll: 0,
    fov: 42,
  });
  assert.equal(eagleCam.center.lat, 7.1849);
  assert.equal(eagleCam.center.lng, 125.4153);

  const apoCam = clampCameraState({
    center: { lat: 6.9875, lng: 125.271, altitude: 2926 },
    range: 3500,
    heading: 262,
    tilt: 72,
    roll: 0,
    fov: 46,
  });
  assert.equal(apoCam.center.lng, 125.271);
  assert.equal(apoCam.center.altitude, 2926);
});

test('DEFAULT_TERRAIN_SETTINGS enables all 7 granular map label categories, maximum data detail, and world layers', () => {
  const { labels, worldLayers, dataDetailLevel } = DEFAULT_TERRAIN_SETTINGS;
  assert.equal(dataDetailLevel, 'maximum');
  assert.equal(worldLayers.buildings, true);
  assert.equal(worldLayers.roads, true);
  assert.equal(worldLayers.vegetation, true);
  assert.equal(worldLayers.reefsAndBoats, true);
  assert.equal(worldLayers.itineraryRoute, true);
  assert.equal(labels.enabled, true);
  assert.equal(labels.resorts, true);
  assert.equal(labels.landmarks, true);
  assert.equal(labels.parks, true);
  assert.equal(labels.businesses, true);
  assert.equal(labels.dining, true);
  assert.equal(labels.streets, true);
  assert.equal(labels.districts, true);
});

test('computeBearingDegrees points East (~70-95°) from Davao City to Samal Island', () => {
  const bearing = computeBearingDegrees(
    { lat: 7.0731, lng: 125.6128 },
    { lat: 7.095, lng: 125.712 }
  );
  assert.ok(bearing > 65 && bearing < 95, `Expected east bearing, got ${bearing}`);
});

test('computeDistanceMeters calculates realistic distance across Pakiputan Strait', () => {
  const dist = computeDistanceMeters(
    { lat: 7.0731, lng: 125.6128 },
    { lat: 7.1052, lng: 125.6768 }
  );
  assert.ok(dist > 6000 && dist < 9500, `Expected ~7.9km, got ${dist}`);
});

test('buildStopCamera aligns heading from origin to destination stop', () => {
  const cam = buildStopCamera(
    {
      id: 'b',
      placeId: 'p2',
      name: 'Samal',
      address: 'Samal Island',
      lat: 7.1052,
      lng: 125.6768,
      elevationMeters: 12,
    },
    {
      id: 'a',
      placeId: 'p1',
      name: 'Poblacion',
      address: 'Davao City',
      lat: 7.0719,
      lng: 125.6085,
      elevationMeters: 10,
    },
    80
  );

  assert.ok(cam.heading > 50 && cam.heading < 80);
  assert.equal(cam.range, 720);
});

test('Vista presets include Samal, Malagos, and Western Sunset with accurate bearings', () => {
  assert.ok(
    LIGHTING_PRESETS.sunset.sunAzimuthDeg >= 255 &&
      LIGHTING_PRESETS.sunset.sunAzimuthDeg <= 275
  );
  const samal = DAVAO_VISTA_PRESETS.find((p) => p.id === 'samal-vista');
  const babak = DAVAO_VISTA_PRESETS.find((p) => p.id === 'samal-babak-closeup');
  const malagos = DAVAO_VISTA_PRESETS.find((p) => p.id === 'malagos-highlands');
  const westSunset = DAVAO_VISTA_PRESETS.find((p) => p.id === 'west-sunset-apo');
  const babakPort = DAVAO_VISTA_PRESETS.find((p) => p.id === 'babak-port-villarica');
  assert.ok(samal && samal.camera.heading > 65 && samal.camera.heading < 95);
  assert.ok(babak && babak.camera.center.lng > 125.67);
  assert.ok(babakPort && babakPort.camera.center.lat > 7.13 && babakPort.camera.center.lng > 125.68);
  assert.ok(malagos && malagos.camera.center.lat > 7.18 && malagos.camera.center.lng < 125.44);
  assert.ok(westSunset && westSunset.camera.heading > 250 && westSunset.camera.heading < 275);
});

test('formatAltitude, formatPreciseElevation, and getCompassCardinal format HUD strings cleanly', () => {
  assert.equal(formatAltitude(420), '420 m');
  assert.equal(formatAltitude(2450), '2.45 km');
  assert.equal(formatPreciseElevation(18.44), '18.4 m');
  assert.equal(formatPreciseElevation(425.6), '426 m');
  assert.equal(formatPreciseElevation(1284), '1.284 km');
  assert.equal(getCompassCardinal(0), 'N');
  assert.equal(getCompassCardinal(85), 'E');
  assert.equal(getCompassCardinal(265), 'W');
});

test('Scenic flyover mode uses slow, leisurely 12s–20s durations scaled by leg distance', () => {
  assert.equal(FLIGHT_DURATION_MS.scenic, 12000);
  const shortScenic = computeFlightDurationMs(
    'scenic',
    { lat: 7.0703, lng: 125.6105 },
    { lat: 7.0644, lng: 125.6088 }
  );
  const crossStraitScenic = computeFlightDurationMs(
    'scenic',
    { lat: 7.0703, lng: 125.6105 },
    { lat: 7.1355, lng: 125.6875 }
  );
  const normalShort = computeFlightDurationMs(
    'normal',
    { lat: 7.0703, lng: 125.6105 },
    { lat: 7.0644, lng: 125.6088 }
  );
  assert.ok(shortScenic >= 12000, `Expected >= 12000ms scenic hop, got ${shortScenic}`);
  assert.ok(crossStraitScenic > shortScenic && crossStraitScenic <= 20000);
  assert.ok(shortScenic >= normalShort * 3, 'Scenic mode is at least 3x slower than normal');
});
