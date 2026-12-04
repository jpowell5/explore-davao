import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SIDC_LIMAO_ROUNDABOUT_XZ,
  SIDC_MAIN_SPAN_CENTER_XZ,
  SIDC_PYLON_EAST_XZ,
  SIDC_PYLON_WEST_XZ,
  buildBridgeMeshesForExaggeration,
  computeSidcBridgeLayout,
  isBuildingClearedBySidcRightOfWay,
} from './sidcBridge';
import { sampleRenderedTerrainWorldY, worldXZToLatLng } from './davaoGeo';

test('SIDC Bridge main span, navigational clearance, and CAAP pylon heights match DPWH specs', () => {
  const layout1x = computeSidcBridgeLayout(1.0);

  // Main navigation span between West & East Pylons ~ 275 meters (27.5 world units)
  const mainSpanUnits = Math.hypot(
    SIDC_PYLON_EAST_XZ.x - SIDC_PYLON_WEST_XZ.x,
    SIDC_PYLON_EAST_XZ.z - SIDC_PYLON_WEST_XZ.z
  );
  assert.ok(
    mainSpanUnits >= 27.0 && mainSpanUnits <= 28.0,
    `Expected ~27.5u (275m) main span, got ${mainSpanUnits.toFixed(2)}u`
  );

  // Navigational clearance above sea level >= 47m (4.70 world units)
  assert.ok(
    layout1x.navClearanceWorldY >= 4.7 && layout1x.navClearanceWorldY <= 5.0,
    `Expected ~47m (4.7u) navigational clearance, got ${layout1x.navClearanceWorldY.toFixed(2)}u`
  );

  // CAAP pylon height limit ~ 73–77m (7.3–7.7 world units) at 1.0x terrain scale
  assert.ok(
    layout1x.pylonWestTopY >= 7.3 && layout1x.pylonWestTopY <= 7.8,
    `Expected ~75m West Pylon height, got ${layout1x.pylonWestTopY.toFixed(2)}u`
  );
  assert.ok(
    layout1x.pylonEastTopY >= 7.3 && layout1x.pylonEastTopY <= 7.8,
    `Expected ~75m East Pylon height, got ${layout1x.pylonEastTopY.toFixed(2)}u`
  );

  // Verify geographic coordinates of Limao Roundabout & Pakiputan Strait center
  const limaoGeo = worldXZToLatLng(
    SIDC_LIMAO_ROUNDABOUT_XZ.x,
    SIDC_LIMAO_ROUNDABOUT_XZ.z
  );
  assert.ok(Math.abs(limaoGeo.lat - 7.099) < 0.002);
  assert.ok(Math.abs(limaoGeo.lng - 125.6678) < 0.002);

  const centerGeo = worldXZToLatLng(
    SIDC_MAIN_SPAN_CENTER_XZ.x,
    SIDC_MAIN_SPAN_CENTER_XZ.z
  );
  assert.ok(centerGeo.lat > 7.1 && centerGeo.lat < 7.103);
  assert.ok(centerGeo.lng > 125.655 && centerGeo.lng < 125.659);
});

test('SIDC Bridge highway approaches join flush at grade on both sides and never clip terrain or float piers', () => {
  for (const exaggeration of [1.0, 1.65, 2.4]) {
    const layout = computeSidcBridgeLayout(exaggeration);

    // 1. All 3 Western Davao Highway Ramps touch down flush onto J.P. Laurel, R. Castillo & Daang Maharlika
    assert.equal(layout.ramps.length, 3);
    for (const ramp of layout.ramps) {
      const startPt = ramp[0];
      const groundY = sampleRenderedTerrainWorldY(startPt.x, startPt.z, exaggeration);
      const deltaY = startPt.y - groundY;
      assert.ok(
        deltaY >= 0.13 && deltaY <= 0.18,
        `Western ramp touchdown should be flush road grade (+0.145u), got +${deltaY.toFixed(3)}u`
      );

      // End of ramp merges smoothly with start of main 4-lane viaduct
      const endPt = ramp[ramp.length - 1];
      assert.ok(
        Math.abs(endPt.y - layout.mainSpine[0].y) < 0.05,
        `Western ramp end Y (${endPt.y}) must match main viaduct start Y (${layout.mainSpine[0].y})`
      );
    }

    // 2. Eastern Samal Limao spine throat lands flush with Limao Roundabout & Samal Circumferential Road
    const eastEnd = layout.mainSpine[layout.mainSpine.length - 1];
    const eastGroundY = sampleRenderedTerrainWorldY(eastEnd.x, eastEnd.z, exaggeration);
    const eastDelta = eastEnd.y - eastGroundY;
    assert.ok(
      eastDelta >= 0.14 && eastDelta <= 0.25,
      `Samal Limao eastern landing must meet Circumferential Rd at grade, got +${eastDelta.toFixed(3)}u at ${exaggeration}x`
    );

    // 3. Zero main-spine points ever dip below rendered terrain
    for (const pt of layout.mainSpine) {
      const gY = sampleRenderedTerrainWorldY(pt.x, pt.z, exaggeration);
      assert.ok(
        pt.y >= gY + 0.14,
        `Main spine clipped terrain at (${pt.x.toFixed(1)}, ${pt.z.toFixed(1)}): y=${pt.y.toFixed(2)} vs gY=${gY.toFixed(2)}`
      );
    }

    // 4. Every viaduct pier extends cleanly below ground/seabed (zero floating piers) and keeps 275m shipping lane clear
    assert.ok(layout.piers.length >= 18);
    for (const pier of layout.piers) {
      assert.ok(
        pier.bottomY < pier.groundY - 0.5,
        `Pier at (${pier.x.toFixed(1)}, ${pier.z.toFixed(1)}) must anchor into ground/seabed`
      );
      const distToChannel = Math.hypot(
        pier.x - SIDC_MAIN_SPAN_CENTER_XZ.x,
        pier.z - SIDC_MAIN_SPAN_CENTER_XZ.z
      );
      assert.ok(
        distToChannel >= 13.5,
        `Pier intruded into 275m main navigation channel: dist=${distToChannel.toFixed(2)}u`
      );
    }
  }

  // Right-of-way check clears footprints under R. Castillo / Vicente Hizon viaduct & Limao Roundabout
  assert.equal(isBuildingClearedBySidcRightOfWay(388.0, -333.8, 1.2), true);
  assert.equal(
    isBuildingClearedBySidcRightOfWay(
      SIDC_LIMAO_ROUNDABOUT_XZ.x,
      SIDC_LIMAO_ROUNDABOUT_XZ.z,
      0.8
    ),
    true
  );
  // Waterfront Insular Hotel (416.5, -365.8) is untouched
  assert.equal(isBuildingClearedBySidcRightOfWay(416.5, -365.8, 1.2), false);

  // Verify every asphalt roadway & roundabout vertex normal faces strictly UPWARD (+Y), never upside-down
  const meshes = buildBridgeMeshesForExaggeration(1.65);
  const asphaltNormals = meshes.asphaltGeo.getAttribute('normal');
  assert.ok(asphaltNormals.count > 200);
  for (let i = 0; i < asphaltNormals.count; i++) {
    const ny = asphaltNormals.getY(i);
    assert.ok(
      ny > 0.85,
      `Expected upward +Y normal on SIDC asphalt vertex ${i}, got ny=${ny.toFixed(3)}`
    );
  }
  const islandNormals = meshes.roundaboutIslandGeo.getAttribute('normal');
  for (let i = 0; i < islandNormals.count; i++) {
    assert.ok(islandNormals.getY(i) > 0.85);
  }
  meshes.asphaltGeo.dispose();
  meshes.concreteBoxGeo.dispose();
  meshes.whiteParapetGeo.dispose();
  meshes.roundaboutIslandGeo.dispose();
});

test('Limao SIDC Roundabout clips Circumferential Road cleanly outside ring and builds flared Y-splitter ramps', async () => {
  const {
    DAVAO_ROTUNDA_SPECS,
    sanitizeRotundaAndApproachRoads,
    sampleRotundaRoadwayWorldY,
  } = await import('./timesBeachEsplanade');
  const { ALL_REAL_ROADS } = await import('./davaoMapData');

  const limaoRotunda = DAVAO_ROTUNDA_SPECS.find((r) => r.id === 'limao-sidc-rotunda');
  assert.ok(limaoRotunda, 'limao-sidc-rotunda must be registered in DAVAO_ROTUNDA_SPECS');
  assert.equal(limaoRotunda.ramps.length, 6, 'Limao roundabout must have 6 flared entry/exit Y-splitter ramps');
  assert.equal(limaoRotunda.splitterIslands.length, 3, 'Limao roundabout must have 3 curbed splitter islands');

  // Verify sanitizeRotundaAndApproachRoads clips every road chord outside r = 6.85 around Limao center
  const sanitized = sanitizeRotundaAndApproachRoads(ALL_REAL_ROADS);
  for (const road of sanitized) {
    for (let i = 0; i < road.p.length - 1; i++) {
      const ax = road.p[i][0];
      const az = road.p[i][1];
      const bx = road.p[i + 1][0];
      const bz = road.p[i + 1][1];
      if (Math.hypot(ax - SIDC_LIMAO_ROUNDABOUT_XZ.x, az - SIDC_LIMAO_ROUNDABOUT_XZ.z) > 35) continue;
      const dA = Math.hypot(ax - SIDC_LIMAO_ROUNDABOUT_XZ.x, az - SIDC_LIMAO_ROUNDABOUT_XZ.z);
      const dB = Math.hypot(bx - SIDC_LIMAO_ROUNDABOUT_XZ.x, bz - SIDC_LIMAO_ROUNDABOUT_XZ.z);
      const dMid = Math.hypot(
        (ax + bx) * 0.5 - SIDC_LIMAO_ROUNDABOUT_XZ.x,
        (az + bz) * 0.5 - SIDC_LIMAO_ROUNDABOUT_XZ.z
      );
      assert.ok(
        dA >= 6.85 && dB >= 6.85 && dMid >= 6.85,
        `Road "${road.n}" intruded inside Limao circulatory ring: dA=${dA.toFixed(2)}, dMid=${dMid.toFixed(2)}, dB=${dB.toFixed(2)}`
      );
    }
  }

  // Verify Sta. Ana Wharf–Magsaysay Cove Coastal Road floor stays strictly above seawall causeway (y >= 0.48)
  for (const z of [-95, -75, -55, -38, -22, -12]) {
    const roadY = sampleRotundaRoadwayWorldY(153.5, z, 1.65);
    assert.ok(
      roadY >= 0.48,
      `Sta. Ana Coastal Road at z=${z} must stay >= 0.48u above water, got ${roadY.toFixed(3)}u`
    );
  }
});

test('North Tagum extension loads 220,000+ Overture houses, dense northern streets, rivers, and positive DEM elevation', async () => {
  const { sampleElevationAtLatLng } = await import('./davaoGeo');
  const { generateUrbanBlockInfill } = await import('./urbanBlockInfill');
  const { ALL_REAL_ROADS } = await import('./davaoMapData');
  const { ALL_RIVER_POLYGONS } = await import('./hydrologyAndCoast');

  const tagumElev = sampleElevationAtLatLng(7.4485, 125.8038, 1.0);
  const panaboElev = sampleElevationAtLatLng(7.3082, 125.6842, 1.0);
  assert.ok(tagumElev >= 8 && tagumElev <= 80, `Tagum City Hall elevation expected 8..80m, got ${tagumElev}m`);
  assert.ok(panaboElev >= 4 && panaboElev <= 60, `Panabo City Hall elevation expected 4..60m, got ${panaboElev}m`);

  const infill = generateUrbanBlockInfill();
  let northHouses = 0;
  for (const b of infill.extraBuildings) {
    if (b.p.length > 0 && b.p[0][1] < -1450) northHouses++;
  }
  assert.ok(
    northHouses >= 200000,
    `Expected >= 200,000 real Overture houses/buildings between Davao and Tagum, got ${northHouses}`
  );

  let northLocalRoads = 0;
  for (const r of infill.extraRoads) {
    if (r.p.length > 0 && r.p[0][1] < -1450) northLocalRoads++;
  }
  let northMajorRoads = 0;
  for (const r of ALL_REAL_ROADS) {
    if (r.p.length > 0 && r.p[0][1] < -1450) northMajorRoads++;
  }
  assert.ok(
    northLocalRoads + northMajorRoads >= 15000,
    `Expected >= 15,000 northern road segments, got ${northLocalRoads + northMajorRoads}`
  );
  assert.ok(ALL_RIVER_POLYGONS.length >= 45, `Expected northern rivers merged into ALL_RIVER_POLYGONS`);
});
