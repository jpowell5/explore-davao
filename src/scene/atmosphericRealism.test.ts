import test from 'node:test';
import assert from 'node:assert/strict';
import { computeCelestialLighting } from './davaoGeo';
import { applyWeatherToLighting } from './weatherAndDroneTours';
import {
  CLOUD_HIGH_ALT_UNITS,
  CLOUD_LOW_ALT_UNITS,
  computeCloudShadowStrength,
  computeCrepuscularBeamProfile,
  createAtmosphericRealismSystem,
  evaluateCloudShadowTransmittance3D,
  evaluateHighCumulusField,
  evaluateLowCumulusField,
  projectCloudShadowSampleXZ,
  raycastInteriorRoomBox,
} from './atmosphericRealism';

test('multi-layer cumulus fields tile seamlessly across domain boundaries and drift over time', () => {
  const d0 = evaluateLowCumulusField(125.0, -240.0, 0);
  const dWrapped = evaluateLowCumulusField(125.0 + 3600.0, -240.0 - 3600.0, 0);
  assert.ok(
    Math.abs(d0 - dWrapped) < 1e-6,
    `Expected periodic low cumulus field to wrap seamlessly, got ${d0} vs ${dWrapped}`
  );

  const h0 = evaluateHighCumulusField(-2900.0, 820.0, 0);
  const hWrapped = evaluateHighCumulusField(-2900.0 + 5400.0, 820.0 + 5400.0, 0);
  assert.ok(
    Math.abs(h0 - hWrapped) < 1e-6,
    `Expected periodic high cumulus field to wrap seamlessly, got ${h0} vs ${hWrapped}`
  );

  const dDrifted = evaluateLowCumulusField(125.0, -240.0, 45.0);
  assert.notEqual(d0, dDrifted, 'Expected cloud density at fixed point to drift with trade winds');
});

test('sun-projected 3D cloud shadows shift with solar angle and elevation across city and Mt. Apo slopes', () => {
  const afternoonCfg = computeCelestialLighting('afternoon');
  const strength = computeCloudShadowStrength(afternoonCfg);
  assert.ok(strength > 0.35, `Expected crisp afternoon cloud shadow strength, got ${strength}`);

  // Lowland downtown Davao vs elevated Mt. Apo slope along identical XZ must project differently under slanted sun!
  const cityProj = projectCloudShadowSampleXZ(
    -2800,
    4.0,
    880,
    afternoonCfg.sunDir,
    CLOUD_HIGH_ALT_UNITS
  );
  const apoSlopeProj = projectCloudShadowSampleXZ(
    -2800,
    340.0,
    880,
    afternoonCfg.sunDir,
    CLOUD_HIGH_ALT_UNITS
  );
  const shiftDist = Math.hypot(cityProj.x - apoSlopeProj.x, cityProj.z - apoSlopeProj.z);
  assert.ok(
    shiftDist > 120,
    `Expected elevated Mt. Apo slope to shift sun-projected cloud sample >120u vs sea level, got ${shiftDist}`
  );

  // Sample across a grid on Mt. Apo slopes & downtown Davao to verify clear sunlit vs shadowed contrast
  let minTrans = 1.0;
  let maxTrans = 0.0;
  for (let i = 0; i < 40; i++) {
    const tCity = evaluateCloudShadowTransmittance3D(
      -200 + i * 38,
      2.5,
      -150 + i * 24,
      afternoonCfg.sunDir,
      strength,
      12.0
    );
    const tApo = evaluateCloudShadowTransmittance3D(
      -3600 + i * 42,
      260.0,
      500 + i * 22,
      afternoonCfg.sunDir,
      strength,
      12.0
    );
    minTrans = Math.min(minTrans, tCity, tApo);
    maxTrans = Math.max(maxTrans, tCity, tApo);
  }
  assert.ok(minTrans < 0.72, `Expected shadowed regions with transmittance < 0.72, got ${minTrans}`);
  assert.ok(maxTrans > 0.96, `Expected sunlit clearings with transmittance > 0.96, got ${maxTrans}`);

  // Nighttime disables solar cloud shadows cleanly
  const nightCfg = computeCelestialLighting('night');
  assert.equal(computeCloudShadowStrength(nightCfg), 0);
  assert.ok(CLOUD_HIGH_ALT_UNITS > CLOUD_LOW_ALT_UNITS);
});

test('golden crepuscular sunbeams peak over western highlands at sunset and attenuate in rain/midday/night', () => {
  const sunsetProfile = computeCrepuscularBeamProfile(computeCelestialLighting('sunset'), 0);
  const middayProfile = computeCrepuscularBeamProfile(computeCelestialLighting('midday'), 0);
  const nightProfile = computeCrepuscularBeamProfile(computeCelestialLighting('night'), 0);
  const rainySunset = computeCrepuscularBeamProfile(computeCelestialLighting('sunset'), 1.0);

  assert.ok(sunsetProfile.worldShaftOpacity > 0.8, 'Expected strong 3D highland sunbeams at sunset');
  assert.ok(sunsetProfile.skyRayIntensity > 0.85, 'Expected strong sky-dome crepuscular rays at sunset');
  assert.equal(middayProfile.worldShaftOpacity, 0, 'Expected zero low-angle western sunbeams at midday');
  assert.equal(nightProfile.worldShaftOpacity, 0, 'Expected zero sunbeams at night');
  assert.ok(
    rainySunset.worldShaftOpacity < sunsetProfile.worldShaftOpacity * 0.25,
    'Expected heavy tropical rain overcast to attenuate sunset sunbeams'
  );
});

test('analytic 3D interior room-parallax raycast hits ceiling, floor, side walls, and shifts with camera angle', () => {
  // Looking upward into an upper-story window hits the recessed ceiling
  const upHit = raycastInteriorRoomBox(0.5, 0.72, 0.05, 0.65, 0.75, 0.85);
  assert.equal(upHit.surface, 'ceiling');
  assert.ok(Math.abs(upHit.hitY - 1.0) < 1e-4);

  // Looking downward into a concourse/tower window hits the interior floor
  const downHit = raycastInteriorRoomBox(0.5, 0.28, -0.05, -0.65, 0.75, 0.85);
  assert.equal(downHit.surface, 'floor');
  assert.ok(Math.abs(downHit.hitY - 0.0) < 1e-4);

  // Viewing sharply from the left hits the right interior partition wall
  const obliqueHit = raycastInteriorRoomBox(0.68, 0.5, 0.78, 0.04, 0.62, 0.85);
  assert.equal(obliqueHit.surface, 'side-wall');
  assert.ok(Math.abs(obliqueHit.hitX - 1.0) < 1e-4);

  // Head-on vs oblique view produces genuine horizontal parallax shift on the back wall
  const headOn = raycastInteriorRoomBox(0.5, 0.5, 0.0, 0.0, 1.0, 0.80);
  const angled = raycastInteriorRoomBox(0.5, 0.5, 0.32, 0.0, 0.94, 0.80);
  assert.equal(headOn.surface, 'back-wall');
  assert.equal(angled.surface, 'back-wall');
  assert.ok(
    angled.hitX > headOn.hitX + 0.2,
    `Expected positive parallax shift on back wall, got ${headOn.hitX} -> ${angled.hitX}`
  );
});

test('createAtmosphericRealismSystem keeps mountain clouds off in Clear Sun and enables them in Highland Mist', () => {
  const sunsetCfg = computeCelestialLighting('sunset');
  const sys = createAtmosphericRealismSystem(sunsetCfg, 1.65);
  assert.ok(sys.lowCumulusCount >= 40, `Expected >=40 low cumulus clusters, got ${sys.lowCumulusCount}`);
  assert.ok(sys.highCumulusCount >= 50, `Expected >=50 high/orographic cumulus clusters, got ${sys.highCumulusCount}`);
  assert.equal(sys.sunbeamShaftCount, 48);
  assert.equal(sys.lowCumulusVisible, false, '3D mountain clouds must default off in Clear Sun');
  assert.equal(sys.highCumulusVisible, false, 'High orographic mountain clouds must default off in Clear Sun');

  const clearAfternoon = applyWeatherToLighting(
    computeCelestialLighting('afternoon'),
    'clear-trade-wind'
  );
  sys.updateAtmosphere(clearAfternoon, 1.65);
  assert.equal(sys.lowCumulusVisible, false, 'Clear Sun must not show 3D mountain-obscuring clouds');
  assert.equal(sys.highCumulusVisible, false, 'Clear Sun must not show high mountain-obscuring clouds');

  const highlandMist = applyWeatherToLighting(
    computeCelestialLighting('afternoon'),
    'highland-mist'
  );
  sys.updateAtmosphere(highlandMist, 1.65);
  assert.equal(sys.lowCumulusVisible, true, 'Highland Mist must enable 3D cumulus/mountain clouds');
  assert.equal(sys.highCumulusVisible, true, 'Highland Mist must enable high orographic mountain clouds');

  const tropicalRain = applyWeatherToLighting(
    computeCelestialLighting('afternoon'),
    'tropical-rain'
  );
  sys.updateAtmosphere(tropicalRain, 1.65);
  assert.equal(sys.lowCumulusVisible, false, 'Rain Shower uses storm canopy rather than Highland Mist clouds');
  assert.equal(sys.highCumulusVisible, false);

  sys.dispose();
});
