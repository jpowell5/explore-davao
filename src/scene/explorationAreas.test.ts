import test from 'node:test';
import assert from 'node:assert/strict';
import {
  EXPLORATION_AREAS,
  areaOverviewToVistaPreset,
  attractionToItineraryStop,
  attractionToVistaPreset,
  getExplorationAreaById,
  splitAreaDisplayTitle,
} from './explorationAreas';
import { buildWorldMapLabelCatalog } from './davaoMapData';
import {
  WARPED_TERRAIN_XS,
  WARPED_TERRAIN_ZS,
  latLngToWorldXZ,
} from './davaoGeo';

test('EXPLORATION_AREAS covers key Davao, Waterfront, Shrine Hills, Samal, Malagos, and Eden regions with rich things to do, focusTag, and readable split titles', () => {
  assert.ok(
    EXPLORATION_AREAS.length >= 9,
    `Expected at least 9 distinct regional areas, got ${EXPLORATION_AREAS.length}`
  );

  const areaIds = new Set<string>();
  const attractionIds = new Set<string>();
  let totalAttractions = 0;

  const minX = WARPED_TERRAIN_XS[0];
  const maxX = WARPED_TERRAIN_XS[WARPED_TERRAIN_XS.length - 1];
  const minZ = WARPED_TERRAIN_ZS[0];
  const maxZ = WARPED_TERRAIN_ZS[WARPED_TERRAIN_ZS.length - 1];

  const catalog = buildWorldMapLabelCatalog(1.65);
  const catalogNamesLower = new Set(
    catalog.map((entry) => entry.name.trim().toLowerCase())
  );
  assert.ok(
    catalogNamesLower.has("d' bone collector museum"),
    "World map label catalog must include D' Bone Collector Museum"
  );

  for (const area of EXPLORATION_AREAS) {
    assert.equal(areaIds.has(area.id), false, `Duplicate area id: ${area.id}`);
    areaIds.add(area.id);
    assert.ok(area.thingsToDo.length >= 4, `Area ${area.name} should list >= 4 things to do`);
    assert.ok(area.attractions.length >= 5, `Area ${area.name} should list >= 5 attractions`);

    const parts = splitAreaDisplayTitle(area.name);
    assert.ok(parts.primary.length >= 4, `Primary bold place name missing for ${area.name}`);
    assert.ok(parts.secondary.startsWith('· '), `Secondary context should start with '· ' for ${area.name}`);

    const ovXZ = latLngToWorldXZ(
      area.overviewPreset.camera.center.lat,
      area.overviewPreset.camera.center.lng
    );
    assert.ok(
      ovXZ.x > minX + 40 && ovXZ.x < maxX - 40 && ovXZ.z > minZ + 40 && ovXZ.z < maxZ - 40,
      `Area overview ${area.id} (${ovXZ.x}, ${ovXZ.z}) must sit inside rendered 3D terrain bounds`
    );

    const calibratedOverview = areaOverviewToVistaPreset(area, 1.65);
    assert.ok(calibratedOverview.camera.range >= 120);
    assert.ok(calibratedOverview.focusTag && calibratedOverview.focusTag.name.length > 0);

    for (const attr of area.attractions) {
      assert.equal(
        attractionIds.has(attr.id),
        false,
        `Duplicate attraction id: ${attr.id}`
      );
      attractionIds.add(attr.id);
      totalAttractions += 1;

      const xz = latLngToWorldXZ(attr.lat, attr.lng);
      assert.ok(
        xz.x > minX + 30 && xz.x < maxX - 30 && xz.z > minZ + 30 && xz.z < maxZ - 30,
        `Attraction ${attr.name} (${xz.x}, ${xz.z}) must sit strictly inside rendered 3D terrain bounds`
      );

      const preset = attractionToVistaPreset(attr, 1.65);
      assert.equal(preset.camera.center.lat, attr.lat);
      assert.equal(preset.camera.center.lng, attr.lng);
      assert.ok(
        preset.camera.center.altitude >= 10,
        `Attraction ${attr.name} flyover altitude should sit safely above sea/ground`
      );
      assert.ok(preset.focusTag);
      assert.equal(preset.focusTag?.name, attr.name);
      const hasCatalogEntryAtAttraction =
        catalogNamesLower.has(attr.name.trim().toLowerCase()) ||
        catalog.some(
          (entry) => Math.hypot(entry.x - xz.x, entry.z - xz.z) <= 38
        );
      assert.ok(
        hasCatalogEntryAtAttraction,
        `Attraction "${attr.name}" must be represented in buildWorldMapLabelCatalog`
      );

      const stop = attractionToItineraryStop(attr, area.shortLabel, 1.65);
      assert.equal(stop.name, attr.name);
      assert.ok(stop.elevationMeters !== undefined && stop.elevationMeters >= 0);
    }
  }

  const coastalArea = getExplorationAreaById('coastal-esplanade-times-beach');
  const bucanaAttr = coastalArea.attractions.find(
    (a) => a.id === 'ctb-bucana-bridge'
  );
  assert.ok(bucanaAttr, 'Bucana Bridge attraction must exist');
  const bucanaXZ = latLngToWorldXZ(bucanaAttr.lat, bucanaAttr.lng);
  assert.ok(
    Math.hypot(bucanaXZ.x - -62.05, bucanaXZ.z - 285.15) < 3.5,
    `Bucana Bridge preset must sit directly at Davao River mouth span (-62.05, 285.15), got (${bucanaXZ.x.toFixed(2)}, ${bucanaXZ.z.toFixed(2)})`
  );

  assert.ok(
    totalAttractions >= 75,
    `Expected comprehensive regional flyover directory (>= 75 attractions), got ${totalAttractions}`
  );
  assert.equal(getExplorationAreaById('shrine-hills-matina').id, 'shrine-hills-matina');
  assert.equal(getExplorationAreaById('unknown-fallback').id, EXPLORATION_AREAS[0].id);
});

