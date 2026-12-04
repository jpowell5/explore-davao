import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createHeroWaterfrontsAndLandmarks } from './heroWaterfrontsAndLandmarks';
import { GLOBAL_ROAD_CLEARANCE_INDEX } from './davaoMapData';
import {
  distanceToDvoRunwayCenterline,
  isInsideDvoAerodrome,
} from './hydrologyAndCoast';
import {
  createRoadClearanceIndex,
  isFootprintEncroachingRoad,
} from './timesBeachEsplanade';
import { generateUrbanBlockInfill } from './urbanBlockInfill';

test('hero waterfronts, landmarks, port cranes, resorts & night pools satisfy spatial & OLS invariants', () => {
  const extraRoadIndex = createRoadClearanceIndex(
    generateUrbanBlockInfill().extraRoads
  );
  const sampleLamps = [
    { x: 154.2, y: 0.48, z: -42.0, rotY: 0, isCoastal: true },
    { x: 205.0, y: 0.86, z: -298.0, rotY: 1.2, isCoastal: false },
    { x: 2108.0, y: 2.55, z: -4148.0, rotY: 0.5, isCoastal: false },
  ];

  const handle = createHeroWaterfrontsAndLandmarks({
    isSoftwareGl: true,
    maxAnisotropy: 4,
    initialExaggeration: 1.0,
    streetLampPositions: sampleLamps,
  });

  // 1. Cranes, ISO containers, passenger walkways, Roxas Night Market, Chinatown lanterns & Rosary beads
  assert.ok(handle.diagnostics.craneCount >= 7, 'Expected >= 7 detailed harbor quay cranes across Sta. Ana, Sasa, Babak & Panabo');
  assert.ok(
    handle.diagnostics.containerCount >= 115,
    `Expected >= 115 stacked ISO containers across ports, got ${handle.diagnostics.containerCount}`
  );
  assert.ok(
    handle.diagnostics.passengerWalkwayCount >= 6,
    `Expected >= 6 covered port passenger walkways at Sta. Ana Wharf & Sasa Port, got ${handle.diagnostics.passengerWalkwayCount}`
  );
  assert.ok(
    handle.diagnostics.roxasStallCount >= 56,
    `Expected >= 56 Roxas Night Market canopy stalls, got ${handle.diagnostics.roxasStallCount}`
  );
  assert.ok(
    handle.diagnostics.roxasStringBulbCount >= 140,
    `Expected >= 140 warm festoon string-light bulbs over Roxas Night Market, got ${handle.diagnostics.roxasStringBulbCount}`
  );
  assert.ok(
    handle.diagnostics.chinatownLanternPositions.length >= 24,
    `Expected >= 24 Chinatown street lantern posts along Magsaysay & Santa Ana avenues, got ${handle.diagnostics.chinatownLanternPositions.length}`
  );
  for (const st of handle.diagnostics.roxasStallPositions) {
    const poly: Array<[number, number]> = [
      [st.x - 0.14, st.z - 0.14],
      [st.x + 0.14, st.z - 0.14],
      [st.x + 0.14, st.z + 0.14],
      [st.x - 0.14, st.z + 0.14],
    ];
    assert.equal(
      isFootprintEncroachingRoad({ p: poly, h: 0.34, s: 'c', n: 'Roxas Night Market Stall' }, GLOBAL_ROAD_CLEARANCE_INDEX),
      false,
      `Roxas Night Market stall at (${st.x.toFixed(2)}, ${st.z.toFixed(2)}) encroaches road`
    );
    assert.equal(
      isFootprintEncroachingRoad({ p: poly, h: 0.34, s: 'c', n: 'Roxas Night Market Stall' }, extraRoadIndex),
      false,
      `Roxas Night Market stall at (${st.x.toFixed(2)}, ${st.z.toFixed(2)}) encroaches local road`
    );
  }
  for (const lp of handle.diagnostics.chinatownLanternPositions) {
    const poly: Array<[number, number]> = [
      [lp.x - 0.12, lp.z - 0.12],
      [lp.x + 0.12, lp.z - 0.12],
      [lp.x + 0.12, lp.z + 0.12],
      [lp.x - 0.12, lp.z + 0.12],
    ];
    assert.equal(
      isFootprintEncroachingRoad({ p: poly, h: 0.58, s: 'c' }, GLOBAL_ROAD_CLEARANCE_INDEX),
      false,
      `Chinatown lantern post at (${lp.x.toFixed(2)}, ${lp.z.toFixed(2)}) encroaches road`
    );
  }
  assert.equal(
    handle.diagnostics.rosaryBeadCount,
    59,
    'Tagum Giant Rosary should render all 59 beads'
  );

  // 2. Every resort beach umbrella & lounger pair sits strictly onshore (never floating in water)
  assert.ok(
    handle.diagnostics.beachUmbrellaPositions.length >= 45,
    'Expected >= 45 beach umbrellas across Samal, Waterfront & Banana Beach'
  );
  for (const u of handle.diagnostics.beachUmbrellaPositions) {
    assert.ok(
      u.coastSigned >= 0.35,
      `Beach umbrella at (${u.x.toFixed(1)}, ${u.z.toFixed(1)}) encroaches water: coastSigned=${u.coastSigned.toFixed(2)}`
    );
  }

  // 3. Every berthed ferry, catamaran & marina yacht sits strictly in open coastal water (never grounded on dry land)
  assert.ok(
    handle.diagnostics.berthedVesselPositions.length >= 10,
    'Expected >= 10 berthed ferries, reefer vessels, resort cruisers, catamaran & marina yachts'
  );
  for (const v of handle.diagnostics.berthedVesselPositions) {
    assert.ok(
      v.coastSigned <= -0.35,
      `Berthed vessel "${v.name}" at (${v.x.toFixed(1)}, ${v.z.toFixed(1)}) is on land: coastSigned=${v.coastSigned.toFixed(2)}`
    );
  }

  // 4. Hero land compounds respect DVO Runway OLS & aerodrome clearance and stay clear of all regional & local roads
  for (const fp of handle.diagnostics.landCompoundFootprints) {
    assert.equal(
      isInsideDvoAerodrome(fp.cx, fp.cz, 2.0),
      false,
      `${fp.name} must not enter DVO aerodrome`
    );
    const rwyDist = distanceToDvoRunwayCenterline(fp.cx, fp.cz);
    if (rwyDist < 48) {
      assert.ok(
        fp.topH <= 1.25,
        `${fp.name} violates DVO Runway OLS height cap`
      );
    }
    const c = Math.cos(fp.rotY);
    const s = Math.sin(fp.rotY);
    const hw = fp.w * 0.42;
    const hd = fp.d * 0.42;
    const poly = [
      [-hw, -hd],
      [hw, -hd],
      [hw, hd],
      [-hw, hd],
    ].map(([lx, lz]) => [fp.cx + lx * c + lz * s, fp.cz - lx * s + lz * c] as [number, number]);
    assert.equal(
      isFootprintEncroachingRoad({ p: poly, h: fp.topH, s: 'c' }, GLOBAL_ROAD_CLEARANCE_INDEX),
      false,
      `${fp.name} core footprint must not encroach onto arterial roadways`
    );
    assert.equal(
      isFootprintEncroachingRoad({ p: poly, h: fp.topH, s: 'c' }, extraRoadIndex),
      false,
      `${fp.name} core footprint must not encroach onto local/northern roadways`
    );
  }

  // 5. Night lighting toggles ground light-pool decals & harbor water shimmer off at day (zero cost) and on at night
  assert.ok(
    handle.waterShimmerInst.count >= 18,
    `Expected >= 18 harbor/resort water shimmer reflections, got ${handle.waterShimmerInst.count}`
  );
  handle.updateNightLighting(0, 0);
  assert.equal(handle.streetLampPoolsInst.visible, false);
  assert.equal(handle.waterShimmerInst.visible, false);

  handle.updateNightLighting(1.0, 4.2);
  assert.equal(handle.streetLampPoolsInst.visible, true);
  assert.equal(handle.waterShimmerInst.visible, true);

  handle.setVisible(true, false, false);
  assert.equal(handle.streetLampPoolsInst.visible, false);
  assert.equal(handle.waterShimmerInst.visible, false);
  handle.setVisible(true, true, true);
  assert.equal(handle.streetLampPoolsInst.visible, true);
  assert.equal(handle.waterShimmerInst.visible, true);

  // 6. Finite geometry & matrix sanity across all meshes
  handle.updateExaggeration(1.65);
  let meshCount = 0;
  for (const root of [handle.group, handle.marineGroup]) {
    root.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        meshCount++;
        assert.ok(Number.isFinite(obj.position.x) && Number.isFinite(obj.position.y) && Number.isFinite(obj.position.z));
      }
    });
  }
  assert.ok(meshCount >= 140, `Expected rich multi-part hero hierarchy, got ${meshCount} meshes`);

  handle.dispose();
});
