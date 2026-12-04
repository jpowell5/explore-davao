import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DAVAO_LANDMARKS,
  DAVAO_ORIGIN,
  buildLocalElevationProfile,
  computeCelestialLighting,
  davaoMainlandCoastX,
  landmarkToItineraryStop,
  latLngToWorldXZ,
  samalIslandMask,
  sampleCoastalSignedDistance,
  sampleElevationAtLatLng,
  sampleMarineBathymetryMeters,
  sampleRenderedTerrainWorldY,
  sampleTerrainHeightMeters,
  sampleTerrainWorldY,
  WARPED_TERRAIN_XS,
  WARPED_TERRAIN_ZS,
  worldXZToLatLng,
} from './davaoGeo';

test('latLngToWorldXZ and worldXZToLatLng round-trip accurately across Davao, Samal & Malagos', () => {
  const origin = latLngToWorldXZ(DAVAO_ORIGIN.lat, DAVAO_ORIGIN.lng);
  assert.ok(Math.abs(origin.x) < 1e-6);
  assert.ok(Math.abs(origin.z) < 1e-6);

  // Samal Island is strictly East (+X) of Davao City
  const samal = latLngToWorldXZ(7.1052, 125.6768);
  assert.ok(samal.x > 500, `Expected Samal X > 500, got ${samal.x}`);

  // Malagos is strictly Northwest (-X, -Z) of Downtown Davao
  const malagos = latLngToWorldXZ(7.1912, 125.4261);
  assert.ok(malagos.x < -1900 && malagos.z < -1200);

  const back = worldXZToLatLng(malagos.x, malagos.z);
  assert.ok(Math.abs(back.lat - 7.1912) < 1e-5);
  assert.ok(Math.abs(back.lng - 125.4261) < 1e-5);
});

test('Sunset sun sets strictly in the West (-X) and Morning sun rises strictly in the East (+X)', () => {
  const sunset = computeCelestialLighting('sunset');
  assert.ok(
    sunset.sunDir[0] < -0.95,
    `Sunset sun must point strictly West (-X), got x=${sunset.sunDir[0]}`
  );
  assert.ok(
    sunset.sunDir[1] > 0.02 && sunset.sunDir[1] < 0.16,
    `Sunset sun must hover near the western horizon, got y=${sunset.sunDir[1]}`
  );

  const morning = computeCelestialLighting('morning');
  assert.ok(
    morning.sunDir[0] > 0.9,
    `Morning sun must point strictly East (+X), got x=${morning.sunDir[0]}`
  );

  const night = computeCelestialLighting('night');
  assert.ok(night.sunDir[1] < -0.3, 'Night sun must be deep below horizon');
  assert.equal(night.nightLightStrength, 1.0);
  assert.equal(night.starIntensity, 1.0);
});

test('Terrain heightfield accurately models real SRTM elevations across Davao hills, Samal, Malagos & Mt. Apo', () => {
  // Downtown Davao Poblacion is low coastal land (~5..20m)
  const downtown = sampleTerrainHeightMeters(0, 0, 1.0);
  assert.ok(downtown > 2 && downtown < 28, `Expected coastal downtown elev, got ${downtown}`);

  // Pakiputan Strait between Davao coast and Samal Island is underwater (< -5m)
  const coastAtZero = davaoMainlandCoastX(0);
  const strait = sampleTerrainHeightMeters(coastAtZero + 220, 0, 1.0);
  assert.ok(strait < -5, `Expected Pakiputan Strait underwater (< -5m), got ${strait}`);

  // Real Davao Urban Hills: Shrine Hills (~130m), Ma-a/Langub (~133m), Buhangin (~69m)
  const shrineHills = sampleElevationAtLatLng(7.067, 125.578, 1.0);
  const maaHills = sampleElevationAtLatLng(7.0885, 125.5735, 1.0);
  const buhanginHills = sampleElevationAtLatLng(7.136, 125.612, 1.0);
  assert.ok(shrineHills > 105, `Expected Shrine Hills > 105m, got ${shrineHills}`);
  assert.ok(maaHills > 110, `Expected Ma-a/Langub hilltop > 110m, got ${maaHills}`);
  assert.ok(buhanginHills > 50, `Expected Buhangin hills > 50m, got ${buhanginHills}`);

  // Babak Wharf, North San Agustin, South Kaputian, and Talikud Island are all on island land
  const babakXZ = latLngToWorldXZ(7.1341, 125.686);
  assert.ok(samalIslandMask(babakXZ.x, babakXZ.z) > 0, 'Babak Wharf must be on Samal land');
  const babakElev = sampleElevationAtLatLng(7.1341, 125.686, 1.0);
  assert.ok(babakElev >= 2 && babakElev < 45, `Expected coastal Babak elev, got ${babakElev}`);
  const samalPutingBato = sampleElevationAtLatLng(7.065, 125.769, 1.0);
  assert.ok(samalPutingBato > 440, `Expected Samal Puting Bato ridge > 440m, got ${samalPutingBato}`);
  const kaputianXZ = latLngToWorldXZ(6.9708, 125.7294);
  assert.ok(samalIslandMask(kaputianXZ.x, kaputianXZ.z) > 0, 'Kaputian South Samal must be on land');
  const talikudXZ = latLngToWorldXZ(6.9535, 125.6968);
  assert.ok(samalIslandMask(talikudXZ.x, talikudXZ.z) > 0, 'Talikud Island must be on land');

  // Mintal -> Calinan -> Malagos -> Philippine Eagle Center climbs real SRTM slopes
  const mintalElev = sampleElevationAtLatLng(7.0908, 125.5042, 1.0);
  const calinanElev = sampleElevationAtLatLng(7.1902, 125.4525, 1.0);
  const malagosElev = sampleElevationAtLatLng(7.1912, 125.4261, 1.0);
  const eagleElev = sampleElevationAtLatLng(7.1849, 125.4153, 1.0);
  assert.ok(mintalElev > 95 && mintalElev < 150, `Expected Mintal ~113m, got ${mintalElev}`);
  assert.ok(calinanElev > 165 && calinanElev < 260, `Expected Calinan ~199m, got ${calinanElev}`);
  assert.ok(malagosElev > 300 && malagosElev < 420, `Expected Malagos ~334m, got ${malagosElev}`);
  assert.ok(eagleElev > malagosElev, `Expected Eagle Center > Malagos Resort, got ${eagleElev}`);

  // Real Mount Apo summit (~2,926m) in the western highlands
  const mtApo = sampleElevationAtLatLng(6.9875, 125.271, 1.0);
  assert.ok(mtApo > 2700, `Expected real Mt. Apo summit > 2700m, got ${mtApo}`);

  const shrineExag = sampleElevationAtLatLng(7.067, 125.578, 2.0);
  assert.ok(shrineExag > shrineHills * 1.6, 'Terrain exaggeration should amplify vertical relief');
});

test('buildLocalElevationProfile computes continuous profile from Malagos to Samal Island', () => {
  const malagos = DAVAO_LANDMARKS.find((l) => l.id === 'malagos-garden-resort')!;
  const samal = DAVAO_LANDMARKS.find((l) => l.id === 'babak-samal-port')!;
  const stopA = landmarkToItineraryStop(malagos);
  const stopB = landmarkToItineraryStop(samal);
  const profile = buildLocalElevationProfile([stopA, stopB], 1.0, 20);
  assert.equal(profile.length, 20);
  assert.equal(profile[0].distanceKm, 0);
  assert.ok(profile[profile.length - 1].distanceKm > 25);
});

test('sampleRenderedTerrainWorldY matches warped terrain mesh vertices and interpolates triangles cleanly', () => {
  const ix = 160;
  const iz = 140;
  const vx = WARPED_TERRAIN_XS[ix];
  const vz = WARPED_TERRAIN_ZS[iz];
  assert.ok(
    Math.abs(sampleRenderedTerrainWorldY(vx, vz, 1.45) - sampleTerrainWorldY(vx, vz, 1.45)) < 1e-6,
    'sampleRenderedTerrainWorldY must equal exact vertex height at mesh grid nodes'
  );

  // Mid-triangle barycentric point must equal exact planar combination of vertices (a, d, b)
  const x1 = WARPED_TERRAIN_XS[ix + 1];
  const z1 = WARPED_TERRAIN_ZS[iz + 1];
  const tx = 0.25;
  const tz = 0.35; // tx + tz = 0.6 <= 1 -> Tri 1 (a, d, b)
  const px = vx + (x1 - vx) * tx;
  const pz = vz + (z1 - vz) * tz;
  const yA = sampleTerrainWorldY(vx, vz, 1.45);
  const yB = sampleTerrainWorldY(x1, vz, 1.45);
  const yD = sampleTerrainWorldY(vx, z1, 1.45);
  const expected = yA + tx * (yB - yA) + tz * (yD - yA);
  assert.ok(Math.abs(sampleRenderedTerrainWorldY(px, pz, 1.45) - expected) < 1e-6);
});

test('sampleCoastalSignedDistance and sampleMarineBathymetryMeters distinguish narrow shore, Babak coral shelf, and deep strait', () => {
  const babakShore = latLngToWorldXZ(7.1381, 125.6872); // Babak Public Market onshore
  assert.ok(sampleCoastalSignedDistance(babakShore.x, babakShore.z) > 0);
  assert.equal(sampleMarineBathymetryMeters(babakShore.x, babakShore.z).depthMeters, 0);

  // ~90m offshore west of Babak/Villarica sits on shallow fringing coral reef flat (< 3.5m deep)
  const babakReef = latLngToWorldXZ(7.1381, 125.6858);
  const reefSample = sampleMarineBathymetryMeters(babakReef.x, babakReef.z);
  assert.ok(reefSample.isCoralIsland, 'Babak reef must be classified as coralline island');
  assert.ok(reefSample.reefFlat > 0.2, `Expected shallow coral reef flat > 0.2, got ${reefSample.reefFlat}`);
  assert.ok(reefSample.depthMeters > 0.2 && reefSample.depthMeters < 4.0);

  // Mid-Pakiputan Strait drops into deep sapphire channel (> 20m)
  const midStrait = latLngToWorldXZ(7.125, 125.668);
  const deepSample = sampleMarineBathymetryMeters(midStrait.x, midStrait.z);
  assert.ok(deepSample.depthMeters > 20, `Expected deep strait > 20m, got ${deepSample.depthMeters}`);

  // Talikud Island NW Coral Garden / Isla Reta shelf (~120m offshore) features shallow sunlit coral reef terrace
  const talikudShoreCheck = sampleMarineBathymetryMeters(950, 1218);
  assert.equal(talikudShoreCheck.isCoralIsland, true, 'Talikud Island shelf must be classified as coralline island');
  assert.ok(
    talikudShoreCheck.reefFlat > 0.35,
    `Expected vibrant Talikud coral reef shelf > 0.35, got ${talikudShoreCheck.reefFlat.toFixed(2)}`
  );
  assert.ok(
    talikudShoreCheck.depthMeters > 0.15 && talikudShoreCheck.depthMeters < 6.5,
    `Expected sunlit Talikud coral shelf depth (0.15..6.5m) for underwater caustics, got ${talikudShoreCheck.depthMeters.toFixed(2)}m`
  );
});

test('Samal West Coast peninsula (Caliclic, Limao, Moncado White House, Catagman) and Malipano Island sit strictly onshore with gentle beachfront terrace', () => {
  const coastalSites: Array<[string, number, number]> = [
    ['Paradise Island / Caliclic', 7.1058, 125.6642],
    ['Costa Marina / Limao', 7.0992, 125.6649],
    ['Discovery Samal / Limao', 7.0934, 125.6645],
    ['Villa Amparo / Below Moncado Ridge', 7.0879, 125.6662],
    ['Punta del Sol / Catagman', 7.0708, 125.6722],
    ['Pearl Farm / Aundanao', 7.0071, 125.72686],
    ['Malipano Island', 7.0095, 125.7192],
  ];

  for (const [label, lat, lng] of coastalSites) {
    const xz = latLngToWorldXZ(lat, lng);
    const mask = samalIslandMask(xz.x, xz.z);
    assert.ok(mask > 0, `${label} (${lat}, ${lng}) must sit onshore (samalIslandMask > 0), got ${mask}`);
    const shoreElev = sampleTerrainHeightMeters(xz.x, xz.z, 1.65);
    assert.ok(
      shoreElev > 1.5 && shoreElev < 48,
      `${label} must have coastal terrace/bluff elevation (1.5m..48m), got ${shoreElev}`
    );
  }
});

test('Northern Samal (San Agustin, Camudmud, Cogon, Canibad) follows closed OSM coastline with natural SRTM limestone ridge relief and labeled resorts', async () => {
  const { SAMAL_AND_DAVAO_POIS } = await import('./samalAndDavaoPois');

  const northSamalOnshore: Array<[string, number, number]> = [
    ['Holiday OceanView / Camudmud', 7.1762, 125.6935],
    ['Cavanico Il Mare / Camudmud', 7.1725, 125.6928],
    ['San Agustin Barangay Proper', 7.1845, 125.7065],
    ['Canibad Secret Paradise Ridge', 7.1635, 125.7365],
  ];

  for (const [label, lat, lng] of northSamalOnshore) {
    const xz = latLngToWorldXZ(lat, lng);
    assert.ok(
      samalIslandMask(xz.x, xz.z) > 0,
      `${label} must sit inside closed OSM Samal polygon, got ${samalIslandMask(xz.x, xz.z)}`
    );
  }

  // Open sea north of San Agustin tip (z < -1395) is strictly offshore (zero triangular northern spike!)
  assert.ok(samalIslandMask(1020, -1410) < 0, 'Open sea north of San Agustin must be offshore');

  // Natural Northern Samal SRTM ridge relief exceeds 35m ASL
  const sanAgustinHill = sampleElevationAtLatLng(7.182, 125.708, 1.0);
  assert.ok(sanAgustinHill > 35, `Expected North Samal limestone ridge > 35m, got ${sanAgustinHill}`);

  // Northern Samal resorts & businesses are present in POI catalog
  const northPois = SAMAL_AND_DAVAO_POIS.filter((p) => p.lat > 7.155 && p.lng > 125.675);
  assert.ok(
    northPois.length >= 25,
    `Expected >= 25 Northern Samal resorts/POIs mapped & labeled, got ${northPois.length}`
  );
});

test('Francisco Bangoy International Airport (DVO) Runway 05/23 is planar-graded and clear of encroaching buildings or tall OLS towers', async () => {
  const {
    DVO_RWY05_XZ,
    DVO_RWY23_XZ,
    distanceToDvoRunwayCenterline,
    isInsideDvoAerodrome,
  } = await import('./hydrologyAndCoast');
  const { ALL_REAL_BUILDINGS } = await import('./davaoMapData');

  // Sample 10 points along Runway 05/23 centerline: smooth planar grade between 20m and 29m ASL at 1.0x
  let prevElev = -Infinity;
  for (let i = 0; i <= 10; i++) {
    const t = i / 10;
    const rx = DVO_RWY05_XZ.x + (DVO_RWY23_XZ.x - DVO_RWY05_XZ.x) * t;
    const rz = DVO_RWY05_XZ.z + (DVO_RWY23_XZ.z - DVO_RWY05_XZ.z) * t;
    const elev = sampleTerrainHeightMeters(rx, rz, 1.0);
    assert.ok(elev >= 19.8 && elev <= 29.2, `Runway 05/23 elev out of planar range: ${elev}`);
    assert.ok(elev >= prevElev - 0.15, `Runway 05/23 grade must rise smoothly SW->NE`);
    prevElev = elev;
  }

  for (const b of ALL_REAL_BUILDINGS) {
    let cx = 0;
    let cz = 0;
    for (const [px, pz] of b.p) {
      cx += px;
      cz += pz;
    }
    cx /= b.p.length;
    cz /= b.p.length;
    assert.equal(
      isInsideDvoAerodrome(cx, cz, 1.5),
      false,
      `Generic building footprint must not encroach inside DVO Aerodrome at (${cx.toFixed(1)}, ${cz.toFixed(1)})`
    );
    if (distanceToDvoRunwayCenterline(cx, cz) < 48) {
      assert.ok(
        (b.h ?? 0.65) <= 1.25,
        `Building near DVO Runway centerline violates OLS height cap: h=${b.h}`
      );
    }
  }
});

test('Davao River follows monotonic hydraulic profile to Bucana mouth with incised channel bed, dry islands, and zero submerged buildings', async () => {
  const { HYDRO_AND_AIRPORT_DATA, sampleRiverChannelInfo } = await import('./hydrologyAndCoast');
  const { ALL_REAL_BUILDINGS } = await import('./davaoMapData');

  const spine = HYDRO_AND_AIRPORT_DATA.davaoRiverSpine;
  const upstream = sampleRiverChannelInfo(spine[2][0], spine[2][1], 1.65);
  const midstream = sampleRiverChannelInfo(spine[Math.floor(spine.length * 0.55)][0], spine[Math.floor(spine.length * 0.55)][1], 1.65);
  const mouth = sampleRiverChannelInfo(-57.2, 284.5, 1.65);

  assert.ok(upstream.waterSurfaceM > midstream.waterSurfaceM, 'Upstream Davao River must sit higher than midstream');
  assert.ok(midstream.waterSurfaceM > mouth.waterSurfaceM, 'Midstream Davao River must sit higher than Bucana mouth');
  assert.ok(mouth.waterSurfaceM < 0.85, `Bucana mouth must meet Davao Gulf near sea level, got ${mouth.waterSurfaceM}m`);

  // Channel bed inside river water is strictly incised below waterSurfaceM (zero land pokethrough!)
  const bankerohanMid = sampleRiverChannelInfo(-121.3, 85.0, 1.65);
  assert.equal(bankerohanMid.inRiverWater, true);
  const bedElev = sampleTerrainHeightMeters(-121.3, 85.0, 1.65);
  assert.ok(bedElev < bankerohanMid.waterSurfaceM - 1.5, 'Davao River channel bed must sit strictly below water surface');

  // River islands sit dry above waterSurfaceM
  const davaoRiver = HYDRO_AND_AIRPORT_DATA.rivers.find((r) => r.id === 'davao-river')!;
  assert.ok(davaoRiver.holes.length >= 2, 'Davao River should preserve real dry river islands');
  const isl = davaoRiver.holes[0];
  const ix = isl.reduce((s, p) => s + p[0], 0) / isl.length;
  const iz = isl.reduce((s, p) => s + p[1], 0) / isl.length;
  const islInfo = sampleRiverChannelInfo(ix, iz, 1.65);
  assert.equal(islInfo.inIsland, true);
  assert.ok(sampleTerrainHeightMeters(ix, iz, 1.65) > islInfo.waterSurfaceM + 1.0, 'River island must be dry above water');

  // Zero ALL_REAL_BUILDINGS centroids sit inside river water
  for (const b of ALL_REAL_BUILDINGS) {
    let cx = 0;
    let cz = 0;
    for (const [px, pz] of b.p) {
      cx += px;
      cz += pz;
    }
    cx /= b.p.length;
    cz /= b.p.length;
    const r = sampleRiverChannelInfo(cx, cz, 1.0);
    assert.ok(!(r.inRiverWater && r.signedBankDist > 0.15), `Building centroid submerged in ${r.riverId} at (${cx}, ${cz})`);
  }
});

test('Waterfront Insular Hotel Davao compound & Sta. Ana Coastal Road continuation match exact OSM alignments', async () => {
  const { LANDMARK_COMPOUND_BUILDINGS, LANDMARK_SWIMMING_POOLS } = await import('./landmarkCompounds');
  const { ALL_REAL_ROADS } = await import('./davaoMapData');

  const wfPool = LANDMARK_SWIMMING_POOLS.find((p) => p.id === 'pool-waterfront-main');
  assert.ok(wfPool, 'Waterfront Insular main swimming pool must exist');
  assert.ok(
    Math.hypot(wfPool.cx - 423.73, wfPool.cz - -369.4) < 1.2,
    `Waterfront Insular pool must sit at exact OSM centroid (423.73, -369.40), got (${wfPool.cx}, ${wfPool.cz})`
  );
  assert.ok((wfPool.p?.length ?? 0) >= 8, 'Waterfront Insular pool must use exact OSM polygon contour');

  const wfWings = LANDMARK_COMPOUND_BUILDINGS.filter((b) => {
    const [x, z] = b.p[0];
    return x > 409 && x < 434 && z > -378 && z < -356;
  });
  assert.ok(wfWings.length >= 12, `Expected complete Waterfront Insular compound (>= 12 structures), got ${wfWings.length}`);

  // Davao City Coastal Road continues north past Sta. Ana Wharf [152.3, -66.3] into R. Castillo St [139.9, -121.8]
  const northCoastal = ALL_REAL_ROADS.find(
    (r) =>
      r.t === 'coastal' &&
      r.p.some(([x, z]) => Math.hypot(x - 139.9, z - -121.8) < 1.5)
  );
  assert.ok(northCoastal, 'Davao City Coastal Road must connect north past Sta. Ana Wharf to R. Castillo Street');
});

test('River mesh uses deep sapphire-blue colors, zero T-junctions, and sits strictly above rendered terrain along Davao River', async () => {
  const { buildRealWaterwaysGeometry } = await import('./cityBuilder');
  const { sampleRiverChannelInfo } = await import('./hydrologyAndCoast');

  const exag = 1.35;
  const geo = buildRealWaterwaysGeometry(exag);
  const pos = geo.getAttribute('position');
  const col = geo.getAttribute('color');
  const index = geo.getIndex()!;
  assert.ok(pos.count > 1000 && index.count > 3000, 'Expected densely subdivided river mesh');

  // 1. Verify deep sapphire-blue linear vertex colors (blue >> green >> red, never washed-out light cyan)
  for (let i = 0; i < col.count; i++) {
    const r = col.getX(i);
    const g = col.getY(i);
    const b = col.getZ(i);
    assert.ok(b > g * 3.2, `Expected deep blue dominance (b=${b} vs g=${g}) at vertex ${i}`);
    assert.ok(g < 0.14, `Expected controlled green channel (<0.14 linear) to avoid pale cyan, got ${g}`);
    assert.ok(r < 0.025, `Expected low red channel (<0.025 linear), got ${r}`);
  }

  // 2. Verify zero terrain pokethrough across every inland Davao River triangle centroid & edge midpoints
  let checkedTris = 0;
  for (let t = 0; t < index.count; t += 3) {
    const ia = index.getX(t);
    const ib = index.getX(t + 1);
    const ic = index.getX(t + 2);
    const ax = pos.getX(ia), ay = pos.getY(ia), az = pos.getZ(ia);
    const bx = pos.getX(ib), by = pos.getY(ib), bz = pos.getZ(ib);
    const cx = pos.getX(ic), cy = pos.getY(ic), cz = pos.getZ(ic);

    const mx = (ax + bx + cx) / 3;
    const my = (ay + by + cy) / 3;
    const mz = (az + bz + cz) / 3;
    if (sampleCoastalSignedDistance(mx, mz) < 2.8) continue;
    const rInfo = sampleRiverChannelInfo(mx, mz, exag);
    if (!rInfo.inRiverWater || rInfo.signedBankDist < 0.25) continue;

    checkedTris++;
    const terrCenterY = sampleRenderedTerrainWorldY(mx, mz, exag);
    assert.ok(
      my > terrCenterY + 0.005,
      `Terrain pokethrough at river centroid (${mx.toFixed(1)}, ${mz.toFixed(1)}): riverY=${my.toFixed(3)} <= terrY=${terrCenterY.toFixed(3)}`
    );

    const mids: Array<[number, number, number]> = [
      [(ax + bx) * 0.5, (ay + by) * 0.5, (az + bz) * 0.5],
      [(bx + cx) * 0.5, (by + cy) * 0.5, (bz + cz) * 0.5],
      [(cx + ax) * 0.5, (cy + ay) * 0.5, (cz + az) * 0.5],
    ];
    for (const [ex, ey, ez] of mids) {
      const mInfo = sampleRiverChannelInfo(ex, ez, exag);
      if (!mInfo.inRiverWater || mInfo.signedBankDist < 0.25) continue;
      const terrMidY = sampleRenderedTerrainWorldY(ex, ez, exag);
      assert.ok(
        ey > terrMidY + 0.002,
        `Terrain pokethrough at river edge midpoint (${ex.toFixed(1)}, ${ez.toFixed(1)}): riverY=${ey.toFixed(3)} <= terrY=${terrMidY.toFixed(3)}`
      );
    }
  }
  assert.ok(checkedTris > 800, `Expected >= 800 inland river triangles verified, got ${checkedTris}`);
  geo.dispose();
});

test('Ramon Magsaysay Park, Durian Market & Chinatown Unity Arch replace generic OSM boxes while preserving adjacent civic buildings', async () => {
  const { ALL_REAL_BUILDINGS } = await import('./davaoMapData');
  const { DAVAO_LANDMARKS } = await import('./davaoGeo');
  const { SAMAL_AND_DAVAO_POIS } = await import('./samalAndDavaoPois');
  const { isMagsaysayTreeClearZone, isReplacedByMagsaysayComplex } = await import('./magsaysayPark');

  // 1. Bogus road-blocking Unity Arch house (131.18, -13.12), flat Fruit Vendors box (134.7, -12.3),
  //    and generic Magsaysay Park interior boxes (143.46, -11.42) must be excluded from ALL_REAL_BUILDINGS
  assert.equal(
    isReplacedByMagsaysayComplex({
      p: [
        [131.3, -12.5],
        [131.1, -12.4],
        [131.0, -14.1],
        [131.2, -14.1],
      ],
      h: 1.05,
      s: 'c',
    }),
    true,
    'Unity Arch generic house footprint must be replaced by Chinatown Paifang arch'
  );
  assert.equal(
    isReplacedByMagsaysayComplex({
      p: [
        [132.3, -9.9],
        [137.9, -16.2],
        [138.3, -15.9],
        [132.7, -9.6],
      ],
      h: 0.46,
      s: 'c',
    }),
    true,
    'Magsaysay Fruit Vendors Association flat box must be replaced by 3D Durian Market'
  );

  for (const b of ALL_REAL_BUILDINGS) {
    let cx = 0;
    let cz = 0;
    for (const [x, z] of b.p) {
      cx += x;
      cz += z;
    }
    cx /= b.p.length;
    cz /= b.p.length;
    assert.ok(
      !(cx >= 130.7 && cx <= 131.7 && cz >= -14.4 && cz <= -12.2),
      `Unity Arch road-blocking footprint should be removed from ALL_REAL_BUILDINGS at (${cx}, ${cz})`
    );
    assert.ok(
      !(cx >= 140.0 && cx <= 150.5 && cz >= -26.0 && cz <= -7.0),
      `Generic suburban house inside Magsaysay Park should be removed at (${cx}, ${cz})`
    );
  }

  // 2. Adjacent real civic buildings west of Leon Garcia St (Tourism Office, Fire Station, Police Station) must remain
  const hasTourismOffice = ALL_REAL_BUILDINGS.some((b) => {
    const [x, z] = b.p[0];
    return Math.hypot(x - 135.0, z - -22.8) < 1.5;
  });
  const hasFireStation = ALL_REAL_BUILDINGS.some((b) => {
    const [x, z] = b.p[0];
    return Math.hypot(x - 133.6, z - -27.1) < 1.5;
  });
  assert.ok(hasTourismOffice, 'City Tourism Operations Office footprint must be preserved');
  assert.ok(hasFireStation, 'Central Fire Station footprint must be preserved');

  // 3. Tree-clear zones cover Monument Plaza, Durian Market & Amphitheater
  assert.equal(isMagsaysayTreeClearZone(143.4, -16.2), true);
  assert.equal(isMagsaysayTreeClearZone(135.3, -13.0), true);
  assert.equal(isMagsaysayTreeClearZone(141.8, -6.4), true);

  // 4. Landmarks & POIs exist for Magsaysay Park, Durian Market & Kadayawan Cultural Village
  assert.ok(
    DAVAO_LANDMARKS.some((l) => l.id === 'magsaysay-durian-market'),
    'Magsaysay Durian & Fruit Market landmark must exist'
  );
  assert.ok(
    SAMAL_AND_DAVAO_POIS.some((p) => p.name === 'Kadayawan Cultural Village'),
    'Kadayawan Cultural Village POI must exist'
  );
});

test('3D itinerary leg jump uses a smooth rounded Cubic Bezier arch with zero angular kinks', async () => {
  const { computeItineraryLegArchPoints } = await import('./cityBuilder');
  const { latLngToWorldXZ, sampleRenderedTerrainWorldY } = await import('./davaoGeo');

  // Exact downtown hop from user screenshot: People's Park Davao -> San Pedro Cathedral
  const p1 = latLngToWorldXZ(7.0703, 125.6105);
  const p2 = latLngToWorldXZ(7.0644, 125.6088);
  const y1 = sampleRenderedTerrainWorldY(p1.x, p1.z, 1.0) + 9.35;
  const y2 = sampleRenderedTerrainWorldY(p2.x, p2.z, 1.0) + 9.35;

  const pts = computeItineraryLegArchPoints(
    { x: p1.x, y: y1, z: p1.z },
    { x: p2.x, y: y2, z: p2.z },
    1.0,
    64
  );
  assert.equal(pts.length, 65);

  const mid = pts[32];
  const endpointMaxY = Math.max(y1, y2);
  assert.ok(
    mid.y > endpointMaxY + 11,
    `Expected graceful rounded arch apex well above endpoints, got mid.y=${mid.y.toFixed(2)} vs endpointMaxY=${endpointMaxY.toFixed(2)}`
  );

  // Verify zero sharp V-shaped midpoint kinks: every consecutive 3D segment turn angle must be < 5.5 degrees
  let maxTurnDeg = 0;
  for (let i = 1; i < pts.length - 1; i++) {
    const ux = pts[i].x - pts[i - 1].x;
    const uy = pts[i].y - pts[i - 1].y;
    const uz = pts[i].z - pts[i - 1].z;
    const vx = pts[i + 1].x - pts[i].x;
    const vy = pts[i + 1].y - pts[i].y;
    const vz = pts[i + 1].z - pts[i].z;
    const uLen = Math.hypot(ux, uy, uz);
    const vLen = Math.hypot(vx, vy, vz);
    const cosTheta = Math.max(
      -1,
      Math.min(1, (ux * vx + uy * vy + uz * vz) / (uLen * vLen))
    );
    const turnDeg = (Math.acos(cosTheta) * 180) / Math.PI;
    if (turnDeg > maxTurnDeg) maxTurnDeg = turnDeg;
  }
  assert.ok(
    maxTurnDeg < 5.5,
    `Expected smooth continuous arch (< 5.5° max segment turn), got ${maxTurnDeg.toFixed(2)}°`
  );
});

test('Times Beach Rotunda & Roxas Rotunda sanitize interior road chords, eliminate road-encroaching buildings, and extend northern coastline smoothly', async () => {
  const { ALL_REAL_BUILDINGS, ALL_REAL_ROADS, GLOBAL_ROAD_CLEARANCE_INDEX } = await import('./davaoMapData');
  const { isFootprintEncroachingRoad } = await import('./timesBeachEsplanade');

  // 1. Zero sanitized ALL_REAL_BUILDINGS encroach on any road centerline
  for (const b of ALL_REAL_BUILDINGS) {
    assert.equal(
      isFootprintEncroachingRoad(b, GLOBAL_ROAD_CLEARANCE_INDEX),
      false,
      `Building at (${b.p[0][0]}, ${b.p[0][1]}) should not encroach on road`
    );
  }

  // 2. Interior polygonal roundabout chords inside Times Beach Rotunda (-230.35, 330.65) and Roxas Rotunda (58.35, 100.95) are stripped,
  // while all three Roxas Rotunda outer trunk handoff vertices ([51.4, 104.6], [64.5, 97.7], [56.8, 94.6]) remain intact with zero gap!
  let hasRoxasSwHandoff = false;
  let hasRoxasNeHandoff = false;
  let hasRoxasNwHandoff = false;
  for (const r of ALL_REAL_ROADS) {
    for (const [rx, rz] of r.p) {
      const distToTimesCenter = Math.hypot(rx - -230.35, rz - 330.65);
      assert.ok(
        distToTimesCenter >= 3.4,
        `Polygonal road vertex (${rx}, ${rz}) inside Times Beach Rotunda island should be trimmed cleanly to circular ring`
      );
      const distToRoxasCenter = Math.hypot(rx - 58.35, rz - 100.95);
      assert.ok(
        distToRoxasCenter >= 6.25,
        `Polygonal road vertex (${rx}, ${rz}) inside Roxas Rotunda Y-splitter envelope should be trimmed cleanly`
      );
      if (Math.hypot(rx - 51.4, rz - 104.6) < 0.25) hasRoxasSwHandoff = true;
      if (Math.hypot(rx - 64.5, rz - 97.7) < 0.25) hasRoxasNeHandoff = true;
      if (Math.hypot(rx - 56.8, rz - 94.6) < 0.25) hasRoxasNwHandoff = true;
    }
  }
  assert.equal(hasRoxasSwHandoff, true, 'Roxas Rotunda SW Coastal Road handoff [51.4, 104.6] must be continuous');
  assert.equal(hasRoxasNeHandoff, true, 'Roxas Rotunda NE Coastal Road handoff [64.5, 97.7] must be continuous without a gap');
  assert.equal(hasRoxasNwHandoff, true, 'Roxas Rotunda NW M. Roxas Extension handoff [56.8, 94.6] must be continuous without a gap');

  // 3. Times Beach Rotunda defines 6 tangential directional Y-splitter ramps, 3 curbed splitter islands, infill exclusion, and +Y upward normals
  const {
    DAVAO_ROTUNDA_SPECS,
    createTimesBeachEsplanadeComplex,
    isTimesBeachInfillClearZone,
    sampleCoastalAtGradeFactor,
  } = await import('./timesBeachEsplanade');
  const timesSpec = DAVAO_ROTUNDA_SPECS.find((s) => s.id === 'times-beach-rotunda')!;
  assert.equal(timesSpec.ramps.length, 6, 'Times Beach Rotunda must have 6 directional entry/exit Y-ramps');
  assert.equal(timesSpec.splitterIslands.length, 3, 'Times Beach Rotunda must have 3 raised triangular splitter islands');
  assert.equal(isTimesBeachInfillClearZone(-230.35, 328.4), true, 'Synthetic grid streets must be excluded from Times Beach Rotunda');
  assert.ok(sampleCoastalAtGradeFactor(-230.35, 330.65) > 0.99, 'Times Beach Coastal Rd must run at-grade');
  assert.ok(sampleCoastalAtGradeFactor(-150.0, 315.0) > 0.99, 'Ecoland Coastal Rd must run at-grade without elevated viaduct walls');

  const tbComplex = createTimesBeachEsplanadeComplex(1.45, true);
  let customSurfaceMeshCount = 0;
  tbComplex.group.traverse((obj) => {
    if ('isMesh' in obj && obj.isMesh && !('isInstancedMesh' in obj && obj.isInstancedMesh)) {
      const mesh = obj as import('three').Mesh;
      if (mesh.geometry.type === 'BufferGeometry') {
        const nAttr = mesh.geometry.getAttribute('normal');
        assert.ok(nAttr && nAttr.count >= 4, 'Custom Times Beach surface mesh must have vertex normals');
        let sumNy = 0;
        for (let i = 0; i < nAttr.count; i++) sumNy += nAttr.getY(i);
        assert.ok(
          sumNy > 0,
          `Times Beach surface mesh #${customSurfaceMeshCount} (${nAttr.count} verts) must have +Y upward average normal, got sumNy=${sumNy.toFixed(2)}`
        );
        customSurfaceMeshCount++;
      }
    }
  });
  assert.equal(customSurfaceMeshCount, 8, 'All 8 custom Times Beach surface meshes must be present and upward-facing');
  tbComplex.dispose();

  // 4. Bucana Extradosed Bridge has 3 twin-blade pylons across the Davao River mouth at 19.5m (1.95u) height above deck
  const {
    BUCANA_PYLON_HEIGHT_ABOVE_DECK_UNITS,
    BUCANA_RIVER_PYLON_OFFSETS_S,
    sampleBucanaBridgeProfile,
  } = await import('./bucanaBridge');
  const { BUCANA_BRIDGE_SPAN, isInsideAnyRiverWater } = await import('./hydrologyAndCoast');
  assert.equal(BUCANA_RIVER_PYLON_OFFSETS_S.length, 3, 'Bucana Bridge must have 3 pylons across the river mouth');
  assert.equal(BUCANA_PYLON_HEIGHT_ABOVE_DECK_UNITS, 1.95, 'Bucana Bridge pylons must be 19.5m (1.95u) above deck');
  const ux = (BUCANA_BRIDGE_SPAN.x2 - BUCANA_BRIDGE_SPAN.x1) / BUCANA_BRIDGE_SPAN.spanUnits;
  const uz = (BUCANA_BRIDGE_SPAN.z2 - BUCANA_BRIDGE_SPAN.z1) / BUCANA_BRIDGE_SPAN.spanUnits;
  for (const sOffset of BUCANA_RIVER_PYLON_OFFSETS_S) {
    const px = BUCANA_BRIDGE_SPAN.cx + ux * sOffset;
    const pz = BUCANA_BRIDGE_SPAN.cz + uz * sOffset;
    assert.equal(
      isInsideAnyRiverWater(px, pz, 0.2),
      true,
      `Bucana pylon at s=${sOffset} (${px.toFixed(2)}, ${pz.toFixed(2)}) must stand in the Davao River mouth channel`
    );
    const prof = sampleBucanaBridgeProfile(px, pz, 1.45);
    assert.equal(prof.onMainSpan, true);
    assert.ok(prof.deckY >= 1.5 && prof.deckY <= 1.75);
  }

  // 5. Real Overture northern coastline extends smoothly from Bunawan/Lasang through Panabo & Carmen to Tagum/Hijo Bay
  assert.ok(sampleCoastalSignedDistance(320, -1820) > 20, 'Onshore Bunawan/Lasang at x=320, z=-1820 must be positive land');
  assert.ok(sampleCoastalSignedDistance(600, -1820) < -20, 'Offshore Bunawan Bay at x=600, z=-1820 must be negative sea');
  assert.ok(sampleCoastalSignedDistance(780, -2600) > 20, 'Onshore Panabo City at x=780, z=-2600 must be positive land');
  assert.ok(sampleCoastalSignedDistance(2110, -4140) > 20, 'Onshore Tagum City at x=2110, z=-4140 must be positive land');
  const d1545 = sampleCoastalSignedDistance(400, -1545);
  const d1565 = sampleCoastalSignedDistance(400, -1565);
  assert.ok(Math.abs(d1545 - d1565) < 25, `Smooth Overture coastline across z = -1550 (${d1545} vs ${d1565})`);

  // 6. Northern Davao Gulf / Hijo Bay shallow reef-shoal transition and warm/cool atmospheric lighting contrast
  const onshoreHijo = sampleMarineBathymetryMeters(2232, -3255);
  assert.equal(onshoreHijo.depthMeters, 0, 'Onshore Banana Beach / Hijo coast must have 0m marine depth');

  const shallowHijo = sampleMarineBathymetryMeters(2232, -3225);
  assert.ok(
    shallowHijo.depthMeters > 0.2 && shallowHijo.depthMeters < 4.5,
    `Expected shallow Hijo Bay shoal depth (0.2..4.5m) ~115m offshore, got ${shallowHijo.depthMeters.toFixed(2)}m`
  );
  assert.ok(
    shallowHijo.reefFlat > 0.3,
    `Expected clear shallow shoal/reef transition at Hijo Bay, got reefFlat=${shallowHijo.reefFlat.toFixed(2)}`
  );

  const deepHijo = sampleMarineBathymetryMeters(2232, -3150);
  assert.ok(
    deepHijo.depthMeters > 16,
    `Expected deep Hijo Bay (>16m) offshore, got ${deepHijo.depthMeters.toFixed(2)}m`
  );

  const afternoon = computeCelestialLighting('afternoon');
  assert.ok(afternoon.sunIntensity >= 2.2, 'Afternoon key light must provide crisp directional illumination');
  assert.equal(afternoon.nightLightStrength, 0);
});

