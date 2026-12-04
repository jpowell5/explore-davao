import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildSampledCorridor,
  buildTrafficFleetSpec,
  buildVehicleClassGeometries,
  evaluateVehicleCorridorPose,
  type DavaoVehicleKind,
} from './davaoTraffic';
import { ALL_REAL_ROADS } from './davaoMapData';
import { sampleCoastalSignedDistance } from './davaoGeo';

test('all 7 Davao Region vehicle classes (motorbike, tricycle, payong, jeepney, sedan, suv, pickup) build multi-part grounded geometries without NaN vertices', () => {
  const kinds: DavaoVehicleKind[] = [
    'motorbike',
    'tricycle',
    'payong',
    'jeepney',
    'sedan',
    'suv',
    'pickup',
  ];

  for (const kind of kinds) {
    const built = buildVehicleClassGeometries(kind);
    assert.ok(
      built.partCount >= 10,
      `${kind} must be a composite multi-part vehicle (got ${built.partCount} parts)`
    );

    for (const [label, geo] of [
      ['body', built.bodyGeo],
      ['trim', built.trimGeo],
      ['headlight', built.headlightGeo],
      ['taillight', built.taillightGeo],
    ] as const) {
      const pos = geo.getAttribute('position');
      const norm = geo.getAttribute('normal');
      const col = geo.getAttribute('color');
      assert.ok(pos && pos.count >= 12, `${kind} ${label} has vertices`);
      assert.equal(norm.count, pos.count);
      assert.equal(col.count, pos.count);

      for (let i = 0; i < pos.count; i++) {
        assert.ok(
          Number.isFinite(pos.getX(i)) &&
            Number.isFinite(pos.getY(i)) &&
            Number.isFinite(pos.getZ(i)),
          `${kind} ${label} vertex ${i} is finite`
        );
      }
    }

    // Verify tire contact patch sits cleanly on road Y = 0
    built.trimGeo.computeBoundingBox();
    built.bodyGeo.computeBoundingBox();
    const trimBox = built.trimGeo.boundingBox!;
    const bodyBox = built.bodyGeo.boundingBox!;
    assert.ok(
      trimBox.min.y >= -0.008 && trimBox.min.y <= 0.012,
      `${kind} tires rest flush on road surface Y=0 (minY=${trimBox.min.y.toFixed(4)})`
    );
    assert.ok(
      trimBox.max.z > 0.14 && trimBox.min.z < -0.14,
      `${kind} spans front (+Z) to rear (-Z)`
    );

    if (kind === 'motorbike') {
      const totalWidth = Math.max(trimBox.max.x, bodyBox.max.x) - Math.min(trimBox.min.x, bodyBox.min.x);
      assert.ok(
        totalWidth < 0.22 && bodyBox.max.y > 0.22,
        `motorbike has compact two-wheel width (${totalWidth.toFixed(3)}) and tall helmeted rider (${bodyBox.max.y.toFixed(3)})`
      );
    }

    if (kind === 'tricycle' || kind === 'payong') {
      // Sidecar is mounted on the curbside right (-X) while motorbike is on the left (+X)
      assert.ok(
        trimBox.min.x < -0.18 && Math.abs(trimBox.min.x) > trimBox.max.x,
        `${kind} has true curbside (-X) passenger sidecar asymmetry (minX=${trimBox.min.x.toFixed(3)}, maxX=${trimBox.max.x.toFixed(3)})`
      );
    }

    built.bodyGeo.dispose();
    built.trimGeo.dispose();
    built.headlightGeo.dispose();
    built.taillightGeo.dispose();
  }
});

test('evaluateVehicleCorridorPose separates opposing traffic into right-hand lanes and moves at constant arc-length speed', () => {
  const corridor = buildSampledCorridor({
    p: [
      [0, 10],
      [0, 0],
      [0, -10],
    ],
    t: 'primary',
    b: 0,
  });
  assert.ok(corridor, 'Sampled corridor created');

  // Northbound (0,10 -> 0,-10, dir = +1): facing North (-Z), right-hand lane is East (+X > 0)
  const northBound = evaluateVehicleCorridorPose(
    corridor,
    0.5,
    1.2,
    1,
    corridor.laneOffsetUnits,
    0
  );
  // Southbound (dir = -1): facing South (+Z), right-hand lane is West (-X < 0)
  const southBound = evaluateVehicleCorridorPose(
    corridor,
    0.5,
    1.2,
    -1,
    corridor.laneOffsetUnits,
    0
  );

  assert.ok(northBound.x > 0.2, 'Northbound drives in East (+X) right-hand lane');
  assert.ok(southBound.x < -0.2, 'Southbound drives in West (-X) right-hand lane');
  assert.ok(
    Math.abs(northBound.x - southBound.x) > 0.5,
    'Opposing lanes are cleanly separated'
  );

  // Constant speed check: 2 seconds at 1.5 u/s moves exactly 3.0 units North (-Z)
  const t0 = evaluateVehicleCorridorPose(corridor, 0.2, 1.5, 1, 0.32, 0);
  const t2 = evaluateVehicleCorridorPose(corridor, 0.2, 1.5, 1, 0.32, 2.0);
  assert.ok(Math.abs((t0.z - t2.z) - 3.0) < 1e-4, 'Moves at exact constant speed');
});

test('buildTrafficFleetSpec populates Davao, Samal, Panabo & Tagum roads with empirical LTO/JICA motorbike and passenger sidecar mixes', () => {
  const { corridors, agents } = buildTrafficFleetSpec(ALL_REAL_ROADS, [
    [
      [350, -340],
      [480, -312],
      [610, -290],
    ],
  ]);

  assert.ok(corridors.length >= 250, `Expected >= 250 active road corridors across arterial & local streets, got ${corridors.length}`);
  assert.ok(agents.length >= 1200, `Expected >= 1200 Davao Region vehicles, got ${agents.length}`);

  const counts: Record<DavaoVehicleKind, number> = {
    motorbike: 0,
    tricycle: 0,
    payong: 0,
    jeepney: 0,
    sedan: 0,
    suv: 0,
    pickup: 0,
  };
  let davaoArterialTotal = 0;
  let davaoArterialSidecars = 0;
  let provincialAndFeederTotal = 0;
  let provincialAndFeederSidecars = 0;

  for (const ag of agents) {
    counts[ag.kind]++;
    const cor = corridors[ag.corridorIndex];
    const isSidecar = ag.kind === 'tricycle' || ag.kind === 'payong';
    if (cor.modalZone === 'davao_arterial') {
      davaoArterialTotal++;
      if (isSidecar) davaoArterialSidecars++;
    } else if (
      cor.modalZone === 'tagum' ||
      cor.modalZone === 'panabo' ||
      cor.modalZone === 'samal' ||
      cor.modalZone === 'davao_feeder'
    ) {
      provincialAndFeederTotal++;
      if (isSidecar) provincialAndFeederSidecars++;
    }
  }

  assert.ok(counts.motorbike >= 350, `Includes abundant commuter motorbikes (${counts.motorbike})`);
  assert.ok(counts.tricycle >= 220, `Includes abundant TODA/barangay passenger sidecars (${counts.tricycle})`);
  assert.ok(counts.payong >= 100, `Includes abundant Tagum/Panabo/Samal payong-payong canopies (${counts.payong})`);
  assert.ok(counts.jeepney >= 120, `Includes plenty of Davao Jeepneys (${counts.jeepney})`);
  assert.ok(
    counts.sedan + counts.suv + counts.pickup >= 220,
    `Includes modern sedans/taxis, SUVs, and pickups (${counts.sedan + counts.suv + counts.pickup})`
  );

  // LTO Region XI modal invariant: motorcycles + tricycles/payong-payong form the regional majority (>= 55%)
  const twoAndThreeWheelShare =
    (counts.motorbike + counts.tricycle + counts.payong) / agents.length;
  assert.ok(
    twoAndThreeWheelShare >= 0.55,
    `Motorbikes + passenger sidecars form >= 55% of regional traffic (got ${(twoAndThreeWheelShare * 100).toFixed(1)}%)`
  );

  // JICA Davao ordinance vs Tagum/Panabo/Samal TODA invariant:
  // Sidecar share on Tagum/Panabo/Samal & Davao feeder streets must far exceed Davao main highways
  const arterialSidecarShare = davaoArterialSidecars / Math.max(1, davaoArterialTotal);
  const feederSidecarShare = provincialAndFeederSidecars / Math.max(1, provincialAndFeederTotal);
  assert.ok(
    arterialSidecarShare <= 0.08 && feederSidecarShare >= 0.3,
    `Davao arterial sidecar share (${(arterialSidecarShare * 100).toFixed(1)}%) respects highway restrictions while Tagum/Panabo/Samal/feeder streets (${(feederSidecarShare * 100).toFixed(1)}%) teem with sidecars`
  );

  // Verify regional, downtown & local street coverage across Davao, Samal, Panabo & Tagum City
  let davaoCorridors = 0;
  let samalCorridors = 0;
  let panaboCorridors = 0;
  let tagumCorridors = 0;
  let tagumDowntownCorridors = 0;
  let davaoDowntownCorridors = 0;
  let localCorridors = 0;
  for (const c of corridors) {
    if (c.roadType === 'local') localCorridors++;
    const midIdx = (c.pointsXZ.length >> 2) * 2;
    const mx = c.pointsXZ[midIdx];
    const mz = c.pointsXZ[midIdx + 1];
    if (mx > 1950 && mx < 2350 && mz > -4350 && mz < -3950) {
      tagumDowntownCorridors++;
    }
    if (mx > -120 && mx < 180 && mz > -180 && mz < 120) {
      davaoDowntownCorridors++;
    }
    if (mz <= -3650) tagumCorridors++;
    else if (mz <= -1450) panaboCorridors++;
    else if (mx > 520 && mz > -1450) samalCorridors++;
    else davaoCorridors++;
  }
  assert.ok(localCorridors >= 30, `Includes local neighborhood/barangay corridors (${localCorridors})`);
  assert.ok(davaoCorridors >= 80, `Davao has active street traffic (${davaoCorridors})`);
  assert.ok(davaoDowntownCorridors >= 15, `Downtown Davao has active street traffic (${davaoDowntownCorridors})`);
  assert.ok(samalCorridors >= 25, `Samal has active street traffic (${samalCorridors})`);
  assert.ok(panaboCorridors >= 25, `Panabo/Carmen has active street traffic (${panaboCorridors})`);
  assert.ok(tagumCorridors >= 30, `Tagum City has active street traffic (${tagumCorridors})`);
  assert.ok(tagumDowntownCorridors >= 12, `Downtown Tagum City has active street traffic (${tagumDowntownCorridors})`);

  // Verify zero non-bridge corridors or Bucana Coastal Road vehicles venture into open ocean water
  let oceanViolations = 0;
  for (const c of corridors) {
    if (c.isSidcBridge) continue;
    const nPts = c.pointsXZ.length / 2;
    for (let i = 0; i < nPts; i++) {
      const px = c.pointsXZ[i * 2];
      const pz = c.pointsXZ[i * 2 + 1];
      const sd = sampleCoastalSignedDistance(px, pz);
      if (!c.isBridge && sd < -1.5) {
        oceanViolations++;
      }
      // Specifically guard the Davao Gulf east of the Bucana Coastal Road headland
      if (px > -16.5 && pz > 230 && sd < -2.0) {
        oceanViolations++;
      }
    }
  }
  assert.equal(
    oceanViolations,
    0,
    `Expected zero traffic corridor vertices in open ocean water, found ${oceanViolations}`
  );
});


