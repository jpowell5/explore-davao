import test from 'node:test';
import assert from 'node:assert/strict';
import {
  enableAllLabelCategories,
  projectAndCullMapLabels,
  type WorldMapLabelEntry,
} from './labelProjection';

// Identity 4x4 column-major matrix: world (x, y, z) maps directly to NDC (x, y, z) with w = 1
const IDENTITY_VP = [
  1, 0, 0, 0,
  0, 1, 0, 0,
  0, 0, 1, 0,
  0, 0, 0, 1,
];

function makeLabelAtScreen(
  id: string,
  name: string,
  sx: number,
  sy: number,
  viewportW = 1440,
  viewportH = 900
): WorldMapLabelEntry {
  const ndcX = (sx / viewportW - 0.5) * 2;
  const ndcY = -(sy / viewportH - 0.5) * 2;
  return {
    id,
    name,
    category: 'park',
    lat: 7.06,
    lng: 125.6,
    x: ndcX,
    baseY: ndcY,
    z: 0,
    priority: 10,
    minDist: 0,
    maxDist: 5000,
  };
}

test('projectAndCullMapLabels culls labels over bottom-right Shortcuts and Flight Speed HUD', () => {
  const vw = 1440;
  const vh = 900;

  const entries: WorldMapLabelEntry[] = [
    // Inside bottom-right Flight Speed bar (x=1300, y=870)
    makeLabelAtScreen('over-speed', 'Over Speed Bar', 1300, 870, vw, vh),
    // Inside Shortcuts button & tooltip margin above Flight Speed (x=1320, y=800)
    makeLabelAtScreen('over-shortcuts', 'Over Shortcuts', 1320, 800, vw, vh),
    // Inside bottom-left Route View button (x=90, y=870)
    makeLabelAtScreen('over-route-view', 'Over Route View', 90, 870, vw, vh),
    // Inside open central map area (x=720, y=450)
    makeLabelAtScreen('center-park', 'People’s Park', 720, 450, vw, vh),
  ];

  const projected = projectAndCullMapLabels({
    entries,
    visibility: enableAllLabelCategories(),
    vpElements: IDENTITY_VP,
    cameraPos: { x: 0, y: 0, z: 100 },
    viewportWidth: vw,
    viewportHeight: vh,
  });

  const ids = projected.map((p) => p.id);
  assert.deepEqual(ids, ['center-park']);
});

test('projectAndCullMapLabels clamps pinned focus tag above bottom-right Flight Speed HUD', () => {
  const vw = 1440;
  const vh = 900;
  const pinnedNearBottomRight = makeLabelAtScreen(
    'pinned-coastal',
    'Times Beach Esplanade',
    1320,
    875,
    vw,
    vh
  );

  const projected = projectAndCullMapLabels({
    entries: [],
    visibility: enableAllLabelCategories(),
    vpElements: IDENTITY_VP,
    cameraPos: { x: 0, y: 0, z: 100 },
    viewportWidth: vw,
    viewportHeight: vh,
    pinnedEntry: pinnedNearBottomRight,
  });

  assert.equal(projected.length, 1);
  // Bottom-right HUD starts at vh - 136 = 764, so pinned tag center + halfH (13) must stay <= 764
  assert.ok(
    projected[0].y + 13 <= vh - 136,
    `Expected pinned tag y (${projected[0].y}) to stay clear above bottom-right HUD (${vh - 136})`
  );
});

test('projectAndCullMapLabels clamps pinned focus tag left of top-right Vista & Altitude HUD', () => {
  const vw = 1440;
  const vh = 900;
  const pinnedNearTopRight = makeLabelAtScreen(
    'pinned-samal',
    'ISLAND GARDEN CITY OF SAMAL',
    1310,
    84,
    vw,
    vh
  );

  const projected = projectAndCullMapLabels({
    entries: [],
    visibility: enableAllLabelCategories(),
    vpElements: IDENTITY_VP,
    cameraPos: { x: 0, y: 0, z: 100 },
    viewportWidth: vw,
    viewportHeight: vh,
    pinnedEntry: pinnedNearTopRight,
  });

  assert.equal(projected.length, 1);
  assert.ok(
    projected[0].x < vw - 162,
    `Expected pinned tag x (${projected[0].x}) to shift left of right-rail HUD (${vw - 162})`
  );
});
