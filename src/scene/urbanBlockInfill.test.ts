import assert from 'node:assert/strict';
import test from 'node:test';
import { sampleCoastalSignedDistance } from './davaoGeo';
import { ALL_REAL_BUILDINGS, GLOBAL_ROAD_CLEARANCE_INDEX } from './davaoMapData';
import { isInsideAnyRiverWater, isInsideDvoAerodrome } from './hydrologyAndCoast';
import { isReplacedByMagsaysayComplex } from './magsaysayPark';
import {
  createRoadClearanceIndex,
  isFootprintEncroachingRoad,
} from './timesBeachEsplanade';
import {
  generateUrbanBlockInfill,
  isMisTaggedOsmSlab,
} from './urbanBlockInfill';

test('generateUrbanBlockInfill decodes real Overture Maps Davao & Samal footprints and streets with zero road/water/airport encroachment', () => {
  const t0 = performance.now();
  const { extraRoads, extraBuildings } = generateUrbanBlockInfill();
  const decodeMs = performance.now() - t0;

  assert.ok(
    decodeMs < 1000,
    `Expected fast Overture binary decoding (< 1000ms), took ${decodeMs.toFixed(1)}ms`
  );
  assert.ok(
    extraRoads.length >= 5000,
    `Expected >= 5,000 missing real Overture street segments, got ${extraRoads.length}`
  );
  assert.ok(
    extraBuildings.length >= 95000,
    `Expected >= 95,000 real Overture footprints across Davao & Samal, got ${extraBuildings.length}`
  );

  // Verify the mis-tagged unnamed 90m Verdon Parc perimeter polygon is detected while Martel Tower is preserved
  const misTaggedVerdon = ALL_REAL_BUILDINGS.filter(isMisTaggedOsmSlab);
  assert.equal(
    misTaggedVerdon.length,
    1,
    'Detects the single mis-tagged unnamed 90m Verdon Parc OSM polygon'
  );

  // Count buildings inside the user's Google Maps reference screenshot box (Ecoland, Verdon Parc, Phase 4, Kabacan, Bucana: X -235..-20, Z 184..325)
  let osmInRefBox = 0;
  for (const b of ALL_REAL_BUILDINGS) {
    if (isMisTaggedOsmSlab(b)) continue;
    const [x, z] = b.p[0];
    if (x >= -235 && x <= -20 && z >= 184 && z <= 325) osmInRefBox++;
  }

  let overtureInRefBox = 0;
  let overtureInKabacan = 0;
  let overtureInSouthernStrip = 0;
  let overtureOnSamal = 0;
  let verdonTowers = 0;

  for (const b of extraBuildings) {
    const [x, z] = b.p[0];
    if (x >= -235 && x <= -20 && z >= 184 && z <= 325) {
      overtureInRefBox++;
    }
    if (x >= -118 && x <= -72 && z >= 215 && z <= 306) {
      overtureInKabacan++;
    }
    if (x >= -205 && x <= -70 && z >= 280 && z <= 322) {
      overtureInSouthernStrip++;
    }
    if (x > 530) {
      overtureOnSamal++;
    }
    if (b.n && b.n.includes('Verdon Parc')) {
      verdonTowers++;
    }
  }

  const totalInRefBox = osmInRefBox + overtureInRefBox;
  assert.ok(
    totalInRefBox >= 4400,
    `Expected >= 4,400 real OSM + Overture buildings in Ecoland/Phase 4/Kabacan/Bucana box (OSM alone was ${osmInRefBox}), got ${totalInRefBox}`
  );
  assert.ok(
    overtureInKabacan >= 550,
    `Expected Kabacan/Malamboon west of Davao River to have >= 550 real Overture buildings, got ${overtureInKabacan}`
  );
  assert.ok(
    overtureInSouthernStrip >= 750,
    `Expected Southern Ecoland & Southern Kabacan to have >= 750 real Overture buildings, got ${overtureInSouthernStrip}`
  );
  assert.ok(
    overtureOnSamal >= 12000,
    `Expected Samal Island to have >= 12,000 real Overture buildings, got ${overtureOnSamal}`
  );
  assert.ok(
    verdonTowers >= 3,
    `Expected Verdon Parc mid-rise resort-condo wings placed, got ${verdonTowers}`
  );

  // Exhaustively verify 100% of extraBuildings (all ~99,600 footprints, zero sampling skip!)
  // for road, Magsaysay complex, river, sea, and DVO aerodrome clearance
  const extraRoadIndex = createRoadClearanceIndex(extraRoads);
  let roadViolations = 0;
  let waterOrAirportViolations = 0;
  for (let i = 0; i < extraBuildings.length; i++) {
    const b = extraBuildings[i];
    if (
      isReplacedByMagsaysayComplex(b) ||
      isFootprintEncroachingRoad(b, GLOBAL_ROAD_CLEARANCE_INDEX) ||
      isFootprintEncroachingRoad(b, extraRoadIndex)
    ) {
      roadViolations++;
    }
    for (const [px, pz] of b.p) {
      if (
        isInsideAnyRiverWater(px, pz, 0.5) ||
        isInsideDvoAerodrome(px, pz, 2.0) ||
        sampleCoastalSignedDistance(px, pz) < 0.9
      ) {
        waterOrAirportViolations++;
      }
    }
  }

  assert.equal(
    roadViolations,
    0,
    `Zero Overture footprints may encroach on OSM or Overture roads (found ${roadViolations})`
  );
  assert.equal(
    waterOrAirportViolations,
    0,
    `Zero Overture footprints may sit in river channels, sea, or DVO aerodrome (found ${waterOrAirportViolations})`
  );
});
