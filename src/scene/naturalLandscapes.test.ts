import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildFarmAccessTracksGeometry,
  buildRiverSandbarsGeometry,
  classifyHighlandBiome,
  classifyNamedRiverSystem,
  createBananaPackinghouseGeometry,
  createCavendishBananaClusterGeometries,
  createCorallineLimestoneCliffGeometries,
  createCoveKarstSeaStackGeometry,
  createMangroveClusterGeometries,
  createMontanePineGeometries,
  createRiparianBambooGeometries,
  createVolcanicSummitBoulderGeometry,
  generateNaturalLandscapePlan,
  minDistanceToMarineFleetRoute,
  sampleBananaPlantationField,
} from './naturalLandscapes';
import { isInsideAnyRiverWater } from './hydrologyAndCoast';
import {
  createHighlandEmergentTreeGeometries,
  createOrchardUnderstoryGeometries,
  createRealisticPalmTreeGeometries,
  createRealisticRainTreeGeometries,
  createTropicalRoadsideShrubGeometry,
} from './realGeometry';

test('Cavendish banana plantation blocks, access tracks, packinghouses & coconuts populate Panabo, Carmen, and Hijo plains', () => {
  const plan = generateNaturalLandscapePlan();

  const bananaByCorridor = { panabo: 0, carmen: 0, hijo: 0 };
  for (const b of plan.bananaClusters) {
    bananaByCorridor[b.corridor]++;
    assert.equal(
      isInsideAnyRiverWater(b.x, b.z, 1.5),
      false,
      `Banana cluster (${b.x}, ${b.z}) must not sit inside river water`
    );
  }
  assert.ok(bananaByCorridor.panabo > 120, `Expected substantial Panabo banana rows, got ${bananaByCorridor.panabo}`);
  assert.ok(bananaByCorridor.carmen > 120, `Expected substantial Carmen banana rows, got ${bananaByCorridor.carmen}`);
  assert.ok(bananaByCorridor.hijo > 80, `Expected substantial Hijo banana rows, got ${bananaByCorridor.hijo}`);

  const packByCorridor = { panabo: 0, carmen: 0, hijo: 0 };
  for (const p of plan.packinghouses) {
    packByCorridor[p.corridor]++;
    assert.equal(isInsideAnyRiverWater(p.x, p.z, 3.0), false);
  }
  assert.ok(plan.packinghouses.length >= 12, `Expected >= 12 banana packinghouses, got ${plan.packinghouses.length}`);
  assert.ok(packByCorridor.panabo >= 2 && packByCorridor.carmen >= 2 && packByCorridor.hijo >= 2);
  assert.ok(plan.farmTracks.length >= 40, `Expected >= 40 farm access track segments, got ${plan.farmTracks.length}`);
  assert.ok(plan.coconutWindbreaks.length >= 400, `Expected >= 400 coconut grove/windbreak palms, got ${plan.coconutWindbreaks.length}`);

  // Verify Panabo City Proper urban center is excluded from commercial banana blocks
  const panaboUrbanSample = sampleBananaPlantationField(805, -2640, 14, 0.01, 40, 0.9);
  assert.equal(panaboUrbanSample.inBelt, false);
});

test('Mangrove belts, river sandbars, and bamboo-lined banks populate Davao, Lasang, Tuganay, Madaum, and Hijo rivers', () => {
  const plan = generateNaturalLandscapePlan();
  const requiredSystems = ['davao', 'lasang', 'tuganay', 'madaum', 'hijo'] as const;

  assert.equal(classifyNamedRiverSystem('davao-river', 'Davao River'), 'davao');
  assert.equal(classifyNamedRiverSystem('lasang-river-5', 'Lasang River'), 'lasang');
  assert.equal(classifyNamedRiverSystem('tuganay-river-line-31', 'Tuganay River'), 'tuganay');
  assert.equal(classifyNamedRiverSystem('madaum-river-18', 'Madaum River'), 'madaum');
  assert.equal(classifyNamedRiverSystem('hijo-river-19', 'Hijo River'), 'hijo');

  for (const sys of requiredSystems) {
    const mCount = plan.mangroves.filter((m) => m.riverSystem === sys).length;
    const bCount = plan.bambooClumps.filter((b) => b.riverSystem === sys).length;
    const sCount = plan.sandbars.filter((s) => s.riverSystem === sys).length;

    assert.ok(mCount >= 8, `Expected estuarine mangroves on ${sys}, got ${mCount}`);
    assert.ok(bCount >= 10, `Expected riparian bamboo clumps on ${sys}, got ${bCount}`);
    assert.ok(sCount >= 2, `Expected river sandbars on ${sys}, got ${sCount}`);
  }

  for (const bamboo of plan.bambooClumps) {
    assert.equal(
      isInsideAnyRiverWater(bamboo.x, bamboo.z, 0),
      false,
      `Bamboo clump (${bamboo.x}, ${bamboo.z}) must stand on dry riverbank, not in open channel`
    );
  }
});

test('Coralline limestone cliffs and cove karst sea stacks populate Northern Samal and Talikud clear of marine routes', () => {
  const plan = generateNaturalLandscapePlan();

  const northSamalCliffs = plan.limestoneCliffs.filter((c) => c.zone === 'north-samal').length;
  const talikudCliffs = plan.limestoneCliffs.filter((c) => c.zone === 'talikud').length;
  const northSamalStacks = plan.coveKarstStacks.filter((s) => s.zone === 'north-samal').length;
  const talikudStacks = plan.coveKarstStacks.filter((s) => s.zone === 'talikud').length;

  assert.ok(northSamalCliffs >= 30, `Expected Northern Samal limestone cliffs, got ${northSamalCliffs}`);
  assert.ok(talikudCliffs >= 25, `Expected Talikud limestone cliffs, got ${talikudCliffs}`);
  assert.ok(northSamalStacks >= 8, `Expected Northern Samal cove karst sea stacks, got ${northSamalStacks}`);
  assert.ok(talikudStacks >= 6, `Expected Talikud cove karst sea stacks, got ${talikudStacks}`);

  for (const st of plan.coveKarstStacks) {
    const routeClearance = minDistanceToMarineFleetRoute(st.x, st.z);
    assert.ok(
      routeClearance >= 5.0,
      `Cove karst sea stack (${st.x}, ${st.z}) too close to marine vessel route (${routeClearance.toFixed(2)}u)`
    );
  }
});

test('Highland biomes grade cleanly by altitude from Calinan/Malagos orchards to montane pines and Mt. Apo volcanic boulders', () => {
  assert.equal(classifyHighlandBiome(85, 0.04), 'lowland');
  assert.equal(classifyHighlandBiome(210, 0.06), 'foothill-orchard'); // Calinan
  assert.equal(classifyHighlandBiome(480, 0.09), 'foothill-orchard'); // Malagos
  assert.equal(classifyHighlandBiome(1350, 0.16), 'montane-pine');
  assert.equal(classifyHighlandBiome(2320, 0.18), 'subalpine-scrub');
  assert.equal(classifyHighlandBiome(2780, 0.25), 'volcanic-summit'); // Mt. Apo summit

  const plan = generateNaturalLandscapePlan();
  assert.ok(plan.foothillOrchards.length >= 250, `Expected >= 250 foothill orchard trees, got ${plan.foothillOrchards.length}`);
  assert.ok(plan.montanePines.length >= 600, `Expected >= 600 montane pines, got ${plan.montanePines.length}`);
  assert.ok(plan.subalpineScrubs.length >= 80, `Expected >= 80 subalpine shrubs, got ${plan.subalpineScrubs.length}`);
  assert.ok(plan.volcanicBoulders.length >= 150, `Expected >= 150 volcanic summit boulders, got ${plan.volcanicBoulders.length}`);

  for (const o of plan.foothillOrchards) {
    assert.ok(o.elevMeters >= 135 && o.elevMeters < 680);
  }
  for (const p of plan.montanePines) {
    assert.ok(p.elevMeters >= 680 && p.elevMeters <= 2180);
  }
  for (const b of plan.volcanicBoulders) {
    assert.ok(b.elevMeters >= 2150);
  }
});

test('Composite 3D landscape geometries and draped meshes generate finite, non-empty vertex buffers', () => {
  const plan = generateNaturalLandscapePlan();
  const geos = [
    createCavendishBananaClusterGeometries().stemsAndBagsGeo,
    createCavendishBananaClusterGeometries().frondsGeo,
    createBananaPackinghouseGeometry(),
    createMangroveClusterGeometries().rootsGeo,
    createMangroveClusterGeometries().crownGeo,
    createRiparianBambooGeometries().culmsGeo,
    createRiparianBambooGeometries().plumesGeo,
    createCorallineLimestoneCliffGeometries().cliffGeo,
    createCoveKarstSeaStackGeometry(),
    createMontanePineGeometries().trunkGeo,
    createMontanePineGeometries().crownGeo,
    createVolcanicSummitBoulderGeometry(),
    buildFarmAccessTracksGeometry(plan.farmTracks.slice(0, 12), 1.65),
    buildRiverSandbarsGeometry(plan.sandbars.slice(0, 12), 1.65),
  ];

  for (const g of geos) {
    const pos = g.attributes.position;
    assert.ok(pos && pos.count > 12, 'Geometry must have valid vertex count');
    for (let i = 0; i < pos.array.length; i++) {
      assert.ok(Number.isFinite(pos.array[i]), 'Geometry vertex coordinate must be finite');
    }
    g.dispose();
  }
});

test('Native Mindanao trees (Palm, Narra/Rain Tree, Durian/Orchard, Dipterocarp Emergent) carry valid leaf/bark UVs and realistic heights (1u = 10m)', () => {
  const palm = createRealisticPalmTreeGeometries();
  const rain = createRealisticRainTreeGeometries();
  const orchard = createOrchardUnderstoryGeometries();
  const emergent = createHighlandEmergentTreeGeometries();
  const shrub = createTropicalRoadsideShrubGeometry();
  const montane = createMontanePineGeometries();

  const allParts = [
    palm.trunkGeo,
    palm.frondsGeo,
    rain.trunkGeo,
    rain.canopyGeo,
    orchard.trunkGeo,
    orchard.canopyGeo,
    emergent.trunkGeo,
    emergent.canopyGeo,
    shrub,
    montane.trunkGeo,
    montane.crownGeo,
  ];

  for (const geo of allParts) {
    const pos = geo.attributes.position;
    const norm = geo.attributes.normal;
    const uv = geo.attributes.uv;
    assert.ok(pos && pos.count >= 24, 'Botanical geometry must have substantive 3D vertices');
    assert.ok(norm && norm.count === pos.count, 'Botanical geometry must have matching vertex normals');
    assert.ok(uv && uv.count === pos.count, 'Botanical geometry must carry UV coordinates for leaf/bark textures');
    let uvSpanU = 0;
    let minU = Infinity;
    let maxU = -Infinity;
    for (let i = 0; i < uv.array.length; i += 2) {
      const u = uv.array[i];
      const v = uv.array[i + 1];
      assert.ok(Number.isFinite(u) && Number.isFinite(v), 'UV coordinates must be finite');
      if (u < minU) minU = u;
      if (u > maxU) maxU = u;
    }
    uvSpanU = maxU - minU;
    assert.ok(uvSpanU > 0.08, `Expected non-degenerate UV mapping span, got ${uvSpanU}`);
    geo.computeBoundingBox();
  }

  // Verify realistic Mindanao tree heights above ground (1 world unit = 10 meters)
  const orchardTop = orchard.canopyGeo.boundingBox!.max.y;
  const rainTop = rain.canopyGeo.boundingBox!.max.y;
  const palmTop = palm.frondsGeo.boundingBox!.max.y;
  const emergentTop = emergent.canopyGeo.boundingBox!.max.y;
  const shrubTop = shrub.boundingBox!.max.y;

  assert.ok(orchardTop >= 0.72 && orchardTop <= 1.02, `Durian/Orchard tree top (${orchardTop}u) should be ~7.2–10.2m`);
  assert.ok(rainTop >= 1.1 && rainTop <= 1.45, `Narra/Rain tree top (${rainTop}u) should be ~11.0–14.5m`);
  assert.ok(palmTop >= 1.45 && palmTop <= 1.88, `Coconut/Royal palm top (${palmTop}u) should be ~14.5–18.8m`);
  assert.ok(emergentTop >= 2.1 && emergentTop <= 2.58, `Dipterocarp emergent top (${emergentTop}u) should be ~21.0–25.8m`);
  assert.ok(shrubTop >= 0.12 && shrubTop <= 0.3, `Roadside shrub top (${shrubTop}u) should be ~1.2–3.0m`);

  // Verify buried root skirts prevent floating on sloped terrain
  assert.ok(palm.trunkGeo.boundingBox!.min.y <= -0.3, 'Palm trunk must anchor below ground');
  assert.ok(rain.trunkGeo.boundingBox!.min.y <= -0.3, 'Narra trunk must anchor below ground');
  assert.ok(emergent.trunkGeo.boundingBox!.min.y <= -0.35, 'Dipterocarp trunk must anchor below ground');

  for (const geo of allParts) geo.dispose();
});
