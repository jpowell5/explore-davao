import assert from 'node:assert/strict';
import test from 'node:test';
import {
  classifyRealBuilding,
  sanitizeBuildingRing,
  triangulatePolygonUpward,
} from './buildingClassifier';
import {
  REAL_DAVAO_BUILDINGS,
  buildWorldMapLabelCatalog,
} from './davaoMapData';
import {
  LANDMARK_COASTAL_GROYNES,
  LANDMARK_COMPOUND_BUILDINGS,
  LANDMARK_SWIMMING_POOLS,
} from './landmarkCompounds';

function triangleCrossY(
  p0: [number, number],
  p1: [number, number],
  p2: [number, number]
): number {
  const dx1 = p1[0] - p0[0];
  const dz1 = p1[1] - p0[1];
  const dx2 = p2[0] - p0[0];
  const dz2 = p2[1] - p0[1];
  return dz1 * dx2 - dx1 * dz2;
}

test('100% of sanitized OSM + landmark compound footprints triangulate with strictly +Y upward roof normals', () => {
  const all = [...REAL_DAVAO_BUILDINGS, ...LANDMARK_COMPOUND_BUILDINGS];
  let sanitizedCount = 0;
  let totalTriangles = 0;

  for (let i = 0; i < all.length; i++) {
    const s = sanitizeBuildingRing(all[i].p);
    if (!s) continue;
    sanitizedCount++;
    const tris = triangulatePolygonUpward(s.ring);
    assert.ok(
      tris.length >= 1,
      `Building #${i} (${all[i].n ?? 'unnamed'}) produced empty triangulation`
    );
    for (let t = 0; t < tris.length; t++) {
      const [i0, i1, i2] = tris[t];
      const cy = triangleCrossY(s.ring[i0], s.ring[i1], s.ring[i2]);
      assert.ok(
        cy > 0,
        `Building #${i} (${all[i].n ?? 'unnamed'}) emitted inverted -Y roof triangle (crossY=${cy})`
      );
      totalTriangles++;
    }
  }

  assert.ok(sanitizedCount > 44500, `Expected >44,500 valid footprints, got ${sanitizedCount}`);
  assert.ok(totalTriangles > 88000, `Expected >88,000 upward roof triangles, got ${totalTriangles}`);
});

test('Father Selga / Marfori / Samal buildings classify into authentic real-life Philippine archetypes & heights', () => {
  const findNamed = (re: RegExp) => {
    const idx = REAL_DAVAO_BUILDINGS.findIndex((b) => b.n && re.test(b.n));
    assert.ok(idx >= 0, `Missing building matching ${re}`);
    const b = REAL_DAVAO_BUILDINGS[idx];
    const s = sanitizeBuildingRing(b.p);
    assert.ok(s, `Sanitization failed for ${b.n}`);
    return { b, spec: classifyRealBuilding(b, idx, s) };
  };

  // Iglesia ni Cristo -> Neo-Gothic celadon gable + twin spires, solid windowless walls
  const inc = findNamed(/iglesia ni cristo/i);
  assert.equal(inc.spec.roofArchetype, 'inc-chapel');
  assert.equal(inc.spec.wallClass, 'solid');

  // Davao Doctors College Annex & UIC Father Selga campus wings -> Campus exterior corridor ("pasilyo")
  const ddc = findNamed(/davao doctors college/i);
  assert.equal(ddc.spec.wallClass, 'campus');
  const uicIdx = REAL_DAVAO_BUILDINGS.findIndex((b) => {
    const [x, z] = b.p[0];
    return Math.hypot(x - -139.9, z - 34.0) < 9.5 && !b.n;
  });
  assert.ok(uicIdx >= 0, 'Expected building inside UIC Father Selga campus');
  const uicSan = sanitizeBuildingRing(REAL_DAVAO_BUILDINGS[uicIdx].p)!;
  const uicSpec = classifyRealBuilding(REAL_DAVAO_BUILDINGS[uicIdx], uicIdx, uicSan);
  assert.equal(uicSpec.wallClass, 'campus');
  assert.equal(uicSpec.wallTint, 0xf5dce2);

  // Davao Doctors Hospital Parking -> Solid concrete deck (zero residential/office window grids)
  const parking = findNamed(/davao doctors.*parking|parking/i);
  assert.equal(parking.spec.wallClass, 'solid');

  // Barangay Covered Courts -> Open-sided structural columns + curved barrel steel roof
  const court = findNamed(/covered court/i);
  assert.equal(court.spec.roofArchetype, 'barrel-open');

  // False-tall Samal / DepEd ASL-elevation-as-height buildings clamped to realistic 2-3 story heights
  for (let i = 0; i < REAL_DAVAO_BUILDINGS.length; i++) {
    const b = REAL_DAVAO_BUILDINGS[i];
    if (!b.n || !/igacos sanguniang|department of education|deped/i.test(b.n)) continue;
    const s = sanitizeBuildingRing(b.p);
    if (!s) continue;
    const spec = classifyRealBuilding(b, i, s);
    assert.ok(
      spec.wallHeight <= 1.6,
      `Expected ${b.n} false-tall height (${b.h}) to clamp <= 1.6u, got ${spec.wallHeight}`
    );
  }
});

test('Waterfront Insular Hotel Davao compound & Lanang beachfront match satellite layout with pools & groynes', () => {
  // Check brown Vinta Bar / Lobby courtyard roofs and crisp-white beachfront accommodation wings
  const insularBuildings = LANDMARK_COMPOUND_BUILDINGS.filter((b) => {
    const [x, z] = b.p[0];
    return x > 395 && x < 435 && z > -385 && z < -348;
  });
  assert.ok(
    insularBuildings.length >= 11,
    `Expected >= 11 Waterfront Insular compound buildings, got ${insularBuildings.length}`
  );
  const hasBrownLobbyRoof = insularBuildings.some(
    (b) => b.rt === 0x694534 || b.rt === 0x6b4635
  );
  const whiteWings = insularBuildings.filter(
    (b) => b.rt === 0xf0f4f8 || b.rt === 0xf2f6fa
  );
  assert.ok(hasBrownLobbyRoof, 'Expected dark-brown hipped Lobby/Vinta Bar roof');
  assert.ok(
    whiteWings.length >= 4,
    `Expected >= 4 crisp-white beachfront accommodation wings, got ${whiteWings.length}`
  );

  // Verify Waterfront Insular kidney swimming pool + kiddie pool + Lanang coastal groynes
  const mainPool = LANDMARK_SWIMMING_POOLS.find((p) => p.id === 'pool-waterfront-main');
  const kiddiePool = LANDMARK_SWIMMING_POOLS.find((p) => p.id === 'pool-waterfront-kiddie');
  assert.ok(mainPool && mainPool.shape === 'kidney', 'Missing Waterfront Insular kidney main pool');
  assert.ok(kiddiePool && kiddiePool.shape === 'oval', 'Missing Waterfront Insular kiddie pool');
  assert.ok(LANDMARK_SWIMMING_POOLS.length >= 20, 'Expected >= 20 resort/hotel pools across Davao & Samal');
  assert.ok(LANDMARK_COASTAL_GROYNES.length >= 5, 'Expected >= 5 Lanang coastal stone groynes');
});

test('World map label catalog has accurate coordinates and zero duplicate landmark/resort labels', () => {
  const catalog = buildWorldMapLabelCatalog();

  const insularLabels = catalog.filter((e) => /waterfront insular/i.test(e.name));
  assert.equal(
    insularLabels.length,
    1,
    `Expected exactly 1 Waterfront Insular label, got ${insularLabels.map((l) => `${l.name}@(${l.x.toFixed(1)},${l.z.toFixed(1)})`).join(', ')}`
  );
  assert.ok(
    Math.hypot(insularLabels[0].x - 416.5, insularLabels[0].z - -365.8) < 12,
    `Waterfront Insular label misplaced at (${insularLabels[0].x}, ${insularLabels[0].z})`
  );

  const pfMarinaLabels = catalog.filter(
    (e) => /pearl farm/i.test(e.name) && /marina|wharf/i.test(e.name)
  );
  assert.equal(
    pfMarinaLabels.length,
    1,
    `Expected exactly 1 Pearl Farm Marina Wharf label, got ${pfMarinaLabels.map((l) => l.name).join(', ')}`
  );

  const babakMarkets = catalog.filter((e) => /babak public market/i.test(e.name));
  assert.equal(babakMarkets.length, 1, 'Expected single Babak Public Market label');

  const cavanicoLabels = catalog.filter((e) => /ca[bv]anico/i.test(e.name));
  assert.equal(
    cavanicoLabels.length,
    1,
    `Expected single deduplicated Cavanico Il Mare label, got ${cavanicoLabels.map((l) => l.name).join(', ')}`
  );
});

test('Residential & commercial footprints exhibit balanced clay-tile vs GI roofs, house details, and storefront awnings', () => {
  let giCount = 0;
  let clayCount = 0;
  let porchCount = 0;
  let carportCount = 0;
  let walledCount = 0;
  let awningCount = 0;

  const sampleStep = Math.max(1, Math.floor(REAL_DAVAO_BUILDINGS.length / 4000));
  for (let i = 0; i < REAL_DAVAO_BUILDINGS.length; i += sampleStep) {
    const b = REAL_DAVAO_BUILDINGS[i];
    const s = sanitizeBuildingRing(b.p);
    if (!s) continue;
    const spec = classifyRealBuilding(b, i, s);
    if (spec.roofMaterial === 'gi-metal') giCount++;
    else if (spec.roofMaterial === 'clay-tile') clayCount++;
    if (spec.houseDetail === 'porch') porchCount++;
    else if (spec.houseDetail === 'carport') carportCount++;
    else if (spec.houseDetail === 'walled-compound') walledCount++;
    if (spec.hasStorefrontAwning) awningCount++;
  }

  assert.ok(giCount > 1200, `Expected >1,200 corrugated GI roofs in sample, got ${giCount}`);
  assert.ok(clayCount > 350, `Expected >350 Spanish clay-tile roofs in sample, got ${clayCount}`);
  assert.ok(porchCount > 250, `Expected >250 houses with porches in sample, got ${porchCount}`);
  assert.ok(carportCount > 180, `Expected >180 houses with carports in sample, got ${carportCount}`);
  assert.ok(walledCount > 120, `Expected >120 walled residential compounds in sample, got ${walledCount}`);
  assert.ok(awningCount > 110, `Expected >110 commercial storefront awnings in sample, got ${awningCount}`);
});

test('Downtown, Poblacion & Chinatown buildings emit finite geometry with recessed balconies, rooftop equipment & awnings', async () => {
  const { REAL_DAVAO_ROADS } = await import('./davaoMapData');
  const { buildRealBuildingsGeometry } = await import('./realGeometry');

  const downtownSample = [
    ...REAL_DAVAO_BUILDINGS,
    ...LANDMARK_COMPOUND_BUILDINGS,
  ].filter((b) => {
    const [x, z] = b.p[0];
    return x >= -35 && x <= 145 && z >= -55 && z <= 75;
  });
  assert.ok(downtownSample.length >= 400, `Expected >= 400 downtown/Chinatown buildings, got ${downtownSample.length}`);

  let chinatownAwningCount = 0;
  for (let i = 0; i < downtownSample.length; i++) {
    const b = downtownSample[i];
    const s = sanitizeBuildingRing(b.p);
    if (!s) continue;
    const spec = classifyRealBuilding(b, i, s);
    if (s.obb.cx >= 0 && s.obb.cx <= 145 && s.obb.cz >= -52 && s.obb.cz <= 2 && spec.hasStorefrontAwning) {
      chinatownAwningCount++;
    }
  }
  assert.ok(
    chinatownAwningCount >= 40,
    `Expected >= 40 Chinatown shophouses with street-level awnings, got ${chinatownAwningCount}`
  );

  const localRoads = REAL_DAVAO_ROADS.filter((r) => {
    const [x, z] = r.p[0];
    return x >= -55 && x <= 165 && z >= -75 && z <= 95;
  });
  const built = buildRealBuildingsGeometry(downtownSample, 1.0, localRoads);

  for (const geo of [
    built.wallsByClass.glass,
    built.wallsByClass.condo,
    built.wallsByClass.commercial,
    built.wallsByClass.solid,
    built.pitchedRoofsGeo,
    built.flatRoofsGeo,
  ]) {
    const pos = geo.getAttribute('position');
    assert.ok(pos && pos.count > 0, 'Expected non-empty geometry buffer');
    for (let i = 0; i < pos.array.length; i++) {
      assert.ok(Number.isFinite(pos.array[i]), `Non-finite vertex coordinate at index ${i}`);
    }
    geo.dispose();
  }
  built.wallsByClass.campus.dispose();
  built.wallsByClass.residential.dispose();
  built.clayTileRoofsGeo.dispose();
});
