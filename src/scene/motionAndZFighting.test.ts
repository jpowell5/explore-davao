import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeBuildingDeconfliction,
  sampleTagumFlyoverProfile,
} from './realGeometry';
import {
  DVO_DYNAMIC_PHASE_OFFSETS,
  DVO_FLIGHT_CYCLE_SECONDS,
  evaluateDvoAirlinerLoop,
  type DvoAirlinerFlightPhase,
} from './dvoAirport';
import {
  buildTrafficFleetSpec,
  createDavaoTrafficSystem,
} from './davaoTraffic';
import { ALL_REAL_BUILDINGS, ALL_REAL_ROADS } from './davaoMapData';

test('computeBuildingDeconfliction eliminates coplanar wall/parapet Z-fighting on Felcris Centrale & nested glass towers across sector boundaries', () => {
  const podiumIdx = 365; // Felcris Centrale (h=2.4, s='c')
  const upriseIdx = 23664; // The Uprise (h=4.0, s='g')
  const towerIdx = 21979; // Felcris Centrale Building (h=6.4, s='g')

  assert.equal(ALL_REAL_BUILDINGS[podiumIdx].n, 'Felcris Centrale');
  assert.equal(ALL_REAL_BUILDINGS[upriseIdx].n, 'The Uprise');
  assert.equal(ALL_REAL_BUILDINGS[towerIdx].n, 'Felcris Centrale Building');

  const deconf = computeBuildingDeconfliction(ALL_REAL_BUILDINGS, 1.65);

  // Podium remains unculled and owns the ground-to-parapet facade
  assert.equal(deconf[podiumIdx].culled, false);

  // Nested glass towers step cleanly onto the Felcris Centrale podium roof (> 2.4u)
  assert.ok(
    deconf[upriseIdx].podiumRoofY > 2.4,
    `The Uprise must step onto Felcris Centrale podium roof (got ${deconf[upriseIdx].podiumRoofY.toFixed(3)})`
  );
  assert.ok(
    deconf[towerIdx].podiumRoofY > 2.4,
    `Felcris Centrale Building must step onto Felcris Centrale podium roof (got ${deconf[towerIdx].podiumRoofY.toFixed(3)})`
  );

  // Coplanar exterior edges on the taller glass towers must have edgeClips raising their lower bound above podium topY
  const upriseClips = deconf[upriseIdx].edgeClips.filter((c) => c && c.length > 0);
  const towerClips = deconf[towerIdx].edgeClips.filter((c) => c && c.length > 0);
  assert.ok(
    upriseClips.length >= 2,
    `The Uprise coplanar exterior walls must be clipped above podium parapet (got ${upriseClips.length} clipped edges)`
  );
  assert.ok(
    towerClips.length >= 2,
    `Felcris Centrale Building coplanar exterior walls must be clipped above podium parapet (got ${towerClips.length} clipped edges)`
  );
});

test('evaluateDvoAirlinerLoop executes all 8 DVO Runway 05/23 flight phases smoothly and maintains safe separation across all 3 staggered airliners', () => {
  const seenPhases = new Set<DvoAirlinerFlightPhase>();
  let minTouchdownAlt = Infinity;
  let maxClimbAlt = 0;
  let sawTouchdownSmoke = false;
  let sawRetractedGear = false;
  let sawDeployedGear = false;
  let minPairDist = Infinity;
  let minRunwayPairDist = Infinity;

  const isRunwayCenterlinePhase = (p: DvoAirlinerFlightPhase) =>
    p === 'approach' ||
    p === 'touchdown' ||
    p === 'rollout' ||
    p === 'lineup' ||
    p === 'takeoff';

  for (let t = 0; t < DVO_FLIGHT_CYCLE_SECONDS; t += 0.5) {
    const states = DVO_DYNAMIC_PHASE_OFFSETS.map((off) =>
      evaluateDvoAirlinerLoop(t, off, 1.65)
    );
    const k = evaluateDvoAirlinerLoop(t, 0, 1.65);
    assert.ok(
      Number.isFinite(k.x) &&
        Number.isFinite(k.y) &&
        Number.isFinite(k.z) &&
        Number.isFinite(k.headingRad) &&
        Number.isFinite(k.pitchRad) &&
        Number.isFinite(k.rollRad),
      `Non-finite airliner kinematics at t=${t}s`
    );
    seenPhases.add(k.phase);
    if (k.phase === 'touchdown' || k.phase === 'rollout' || k.phase === 'taxi') {
      if (k.altAboveSurface < minTouchdownAlt) minTouchdownAlt = k.altAboveSurface;
    }
    if (k.phase === 'climb' || k.phase === 'pattern') {
      if (k.altAboveSurface > maxClimbAlt) maxClimbAlt = k.altAboveSurface;
    }
    if (k.touchdownSmokeFactor > 0.25) sawTouchdownSmoke = true;
    if (k.gearDeploy === 0) sawRetractedGear = true;
    if (k.gearDeploy === 1) sawDeployedGear = true;

    for (let i = 0; i < states.length; i++) {
      for (let j = i + 1; j < states.length; j++) {
        const d = Math.hypot(
          states[i].x - states[j].x,
          states[i].y - states[j].y,
          states[i].z - states[j].z
        );
        if (d < minPairDist) minPairDist = d;
        if (
          isRunwayCenterlinePhase(states[i].phase) &&
          isRunwayCenterlinePhase(states[j].phase) &&
          d < minRunwayPairDist
        ) {
          minRunwayPairDist = d;
        }
      }
    }
  }

  assert.deepEqual(
    seenPhases,
    new Set<DvoAirlinerFlightPhase>([
      'approach',
      'touchdown',
      'rollout',
      'taxi',
      'lineup',
      'takeoff',
      'climb',
      'pattern',
    ])
  );
  assert.ok(minTouchdownAlt <= 0.001, 'Airliner touches down flush on runway surface');
  assert.ok(maxClimbAlt >= 10.0, 'Airliner climbs above 100m over Pakiputan Strait');
  assert.ok(sawTouchdownSmoke, 'Main-gear tire smoke triggers on touchdown');
  assert.ok(sawDeployedGear && sawRetractedGear, 'Landing gear deploys on approach and retracts on climb');
  assert.ok(
    minPairDist >= 7.5,
    `All 3 staggered DVO airliners must maintain >= 75m ICAO parallel-taxiway separation (min=${minPairDist.toFixed(2)}u)`
  );
  assert.ok(
    minRunwayPairDist >= 45.0,
    `All DVO runway-centerline operations must maintain >= 450m longitudinal separation (min=${minRunwayPairDist.toFixed(2)}u)`
  );
});

test('Tagum National Highway Flyover viaduct rises cleanly at midspan and carries dense multi-lane traffic alongside SIDC, Bucana & Rotundas', () => {
  // Midpoint of Tagum National Highway Flyover (~2186.45, -4152.58)
  const midSample = sampleTagumFlyoverProfile(2186.45, -4152.58);
  assert.equal(midSample.inSpan, true);
  assert.ok(
    midSample.liftUnits > 0.88,
    `Tagum Flyover midspan must lift >= 0.88u (~8.8m) above grade (got ${midSample.liftUnits.toFixed(3)})`
  );

  // Far beyond approach ends must have 0 lift
  const farSample = sampleTagumFlyoverProfile(2100.0, -4040.0);
  assert.equal(farSample.liftUnits, 0);

  const { corridors, agents } = buildTrafficFleetSpec(ALL_REAL_ROADS, [
    [
      [350, -340],
      [487.5, -312.5],
      [597.4, -288.6],
    ],
  ]);

  const sidcCorridors = corridors.filter((c) => c.isSidcBridge);
  const rotundaCorridors = corridors.filter((c) => c.isRotundaFlow);
  const tagumFlyoverCorridors = corridors.filter(
    (c) =>
      c.isBridge &&
      c.isOneWay &&
      c.roadType === 'trunk' &&
      c.pointsXZ[0] > 2100 &&
      c.pointsXZ[1] < -4050
  );

  assert.equal(sidcCorridors.length, 1);
  assert.ok(rotundaCorridors.length >= 5, `Expected >= 5 roundabout circulation streams, got ${rotundaCorridors.length}`);
  assert.equal(tagumFlyoverCorridors.length, 2, 'Both NB and SB Tagum Flyover viaduct decks have one-way multi-lane corridors');

  const tagumFlyoverAgents = agents.filter((a) =>
    tagumFlyoverCorridors.includes(corridors[a.corridorIndex])
  );
  assert.equal(tagumFlyoverAgents.length, 48, '48 multi-lane vehicles stream across NB & SB Tagum Flyover decks');

  // Verify runtime traffic system updates cleanly with night headlight beams enabled
  const sys = createDavaoTrafficSystem({
    allRoads: ALL_REAL_ROADS,
    sidcCorridors: [
      [
        [350, -340],
        [487.5, -312.5],
        [597.4, -288.6],
      ],
    ],
    sampleSidcDeckY: () => 5.2,
    isSoftwareGl: true,
  });
  sys.update(12.5, 0.95, 1.65, { x: 2186, y: 12, z: -4152 });
  sys.dispose();
});
