import test from 'node:test';
import assert from 'node:assert/strict';
import { computeCelestialLighting, sampleRenderedTerrainWorldY } from './davaoGeo';
import {
  CINEMATIC_DRONE_TOURS,
  DRONE_TOUR_ORDER,
  WEATHER_MODE_ORDER,
  WEATHER_MODE_PRESETS,
  applyWeatherToLighting,
  sampleDroneTourPose,
} from './weatherAndDroneTours';
import { computeSoundscapeWeights } from '../utils/ambientSoundscape';

test('applyWeatherToLighting modulates atmosphere, wet roads, rain, and storm night lights deterministically', () => {
  assert.deepEqual(WEATHER_MODE_ORDER, [
    'clear-trade-wind',
    'tropical-rain',
    'highland-mist',
  ]);
  for (const mode of WEATHER_MODE_ORDER) {
    assert.ok(WEATHER_MODE_PRESETS[mode].label.length > 5);
  }

  const afternoonBase = computeCelestialLighting('afternoon');
  const nightBase = computeCelestialLighting('night');

  const clearState = applyWeatherToLighting(afternoonBase, 'clear-trade-wind');
  assert.equal(clearState.rainIntensity, 0);
  assert.equal(clearState.mistIntensity, 0);
  assert.equal(clearState.wetRoadStrength, 0);
  assert.equal(clearState.waterRainRipple, 0);
  assert.equal(clearState.lighting.cloudCoverage, afternoonBase.cloudCoverage);

  const rainDayState = applyWeatherToLighting(afternoonBase, 'tropical-rain');
  assert.equal(rainDayState.rainIntensity, 1);
  assert.equal(rainDayState.wetRoadStrength, 1);
  assert.equal(rainDayState.waterRainRipple, 1);
  assert.ok(
    rainDayState.lighting.cloudCoverage >= 0.9,
    'Tropical rain shower must have dense overcast cloud cover'
  );
  assert.ok(
    rainDayState.lighting.nightLightStrength >= 0.72,
    'Daytime storm squalls must trigger warm streetlamps, building windows, and vehicle lights'
  );
  assert.ok(rainDayState.wetLampReflectionStrength >= 0.9);
  assert.ok(rainDayState.lighting.fogDensity > afternoonBase.fogDensity * 1.5);

  const rainNightState = applyWeatherToLighting(nightBase, 'tropical-rain');
  assert.equal(rainNightState.wetRoadStrength, 1);
  assert.equal(rainNightState.lighting.nightLightStrength, 1);

  const mistState = applyWeatherToLighting(afternoonBase, 'highland-mist');
  assert.equal(mistState.rainIntensity, 0);
  assert.equal(mistState.mistIntensity, 1);
  assert.ok(mistState.wetRoadStrength > 0 && mistState.wetRoadStrength < 0.4);
  assert.ok(mistState.lighting.fogDensity > afternoonBase.fogDensity);
});

test('sampleDroneTourPose maintains closed-loop C1 spline smoothness, Jack’s Ridge + Samal coverage, and strict terrain clearance across all 3 tours', () => {
  assert.equal(CINEMATIC_DRONE_TOURS.length, 3);

  const grandSpec = CINEMATIC_DRONE_TOURS.find(
    (t) => t.id === 'downtown-coastal'
  )!;
  assert.ok(grandSpec, 'downtown-coastal tour exists');
  assert.equal(
    grandSpec.chapters.length,
    8,
    'Grand Davao tour should have 8 chapters covering Downtown, Coastal Rd, Jack’s Ridge, Ma-a, Bajada, Samal Bridge & Samal Island'
  );
  assert.ok(
    grandSpec.durationSec >= 100,
    `Grand Davao tour should be >= 100s long (got ${grandSpec.durationSec}s)`
  );

  let visitedJacksRidge = false;
  let visitedSamalIsland = false;

  for (const tourId of DRONE_TOUR_ORDER) {
    let prevEye = null as { x: number; y: number; z: number } | null;
    const seenChapters = new Set<number>();

    const startPose = sampleDroneTourPose(tourId, 0, 1.65);
    const endPose = sampleDroneTourPose(tourId, 1, 1.65);
    const seamEyeDist = startPose.eyeWorld.distanceTo(endPose.eyeWorld);
    const seamTargetDist = startPose.targetWorld.distanceTo(
      endPose.targetWorld
    );
    assert.ok(
      seamEyeDist < 0.01 && seamTargetDist < 0.01,
      `Tour ${tourId} must form an exact closed loop (eye seam=${seamEyeDist.toFixed(4)}, target seam=${seamTargetDist.toFixed(4)})`
    );

    const samples = 120;
    for (let i = 0; i <= samples; i++) {
      const u = i / samples;
      const pose = sampleDroneTourPose(tourId, u, 1.65);

      assert.ok(Number.isFinite(pose.eyeWorld.x));
      assert.ok(Number.isFinite(pose.eyeWorld.y));
      assert.ok(Number.isFinite(pose.eyeWorld.z));
      assert.ok(Number.isFinite(pose.targetWorld.x));
      assert.ok(Number.isFinite(pose.targetWorld.y));
      assert.ok(Number.isFinite(pose.targetWorld.z));

      const groundY = Math.max(
        0,
        sampleRenderedTerrainWorldY(pose.eyeWorld.x, pose.eyeWorld.z, 1.65)
      );
      assert.ok(
        pose.eyeWorld.y >= groundY + 2.15,
        `Tour ${tourId} at u=${u.toFixed(2)} dipped too low (${pose.eyeWorld.y} vs ground ${groundY})`
      );

      assert.ok(
        pose.cameraState.center.lat > 6.95 && pose.cameraState.center.lat < 7.55
      );
      assert.ok(
        pose.cameraState.center.lng > 125.35 && pose.cameraState.center.lng < 125.9
      );

      if (tourId === 'downtown-coastal') {
        if (
          pose.cameraState.center.lng < 125.592 &&
          pose.cameraState.center.lat > 7.055 &&
          pose.cameraState.center.lat < 7.095
        ) {
          visitedJacksRidge = true;
        }
        if (pose.cameraState.center.lng > 125.662) {
          visitedSamalIsland = true;
        }
      }

      if (prevEye) {
        const stepDist = Math.hypot(
          pose.eyeWorld.x - prevEye.x,
          pose.eyeWorld.y - prevEye.y,
          pose.eyeWorld.z - prevEye.z
        );
        assert.ok(
          stepDist < 120,
          `Tour ${tourId} had an abrupt discontinuity (${stepDist.toFixed(1)} units) at u=${u.toFixed(2)}`
        );
      }
      prevEye = {
        x: pose.eyeWorld.x,
        y: pose.eyeWorld.y,
        z: pose.eyeWorld.z,
      };
      seenChapters.add(pose.chapterIndex);
    }

    assert.ok(
      seenChapters.size >= 4,
      `Tour ${tourId} should progress through all landmark chapters`
    );
  }

  assert.ok(visitedJacksRidge, 'Grand Davao tour must climb up to Jack’s Ridge');
  assert.ok(
    visitedSamalIsland,
    'Grand Davao tour must fly across the Samal Bridge over Samal Island before returning'
  );
});

test('computeSoundscapeWeights adapts ocean surf, rain, harbor horns, city hum, and highland breeze spatially', () => {
  // 1. Pakiputan Strait / Sasa Wharf in Clear Sun
  const harborClear = computeSoundscapeWeights({
    lat: 7.105,
    lng: 125.657,
    eyeAltitudeMeters: 55,
    weatherMode: 'clear-trade-wind',
  });
  assert.equal(harborClear.tropicalRain, 0);
  assert.ok(harborClear.oceanSurf > 0.55);
  assert.ok(harborClear.harborHornActivity > 0.65);

  // 2. Downtown Davao in Tropical Rain Shower
  const downtownRain = computeSoundscapeWeights({
    lat: 7.0695,
    lng: 125.6095,
    eyeAltitudeMeters: 70,
    weatherMode: 'tropical-rain',
  });
  assert.ok(downtownRain.tropicalRain > 0.8);
  assert.ok(downtownRain.cityAtmosphere > 0.45);

  // 3. Malagos Highlands in Morning Highland Mist
  const malagosMist = computeSoundscapeWeights({
    lat: 7.1888,
    lng: 125.4245,
    eyeAltitudeMeters: 420,
    weatherMode: 'highland-mist',
  });
  assert.equal(malagosMist.tropicalRain, 0);
  assert.ok(malagosMist.highlandBreeze > 0.65);
});
