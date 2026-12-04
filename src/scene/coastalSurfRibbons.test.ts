import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {
  buildCoastalSurfGeometry,
  createCoastalSurfSystem,
  extractCoastalSurfContours,
  isMainlandCoastalSeawallZone,
} from './coastalSurfRibbons';
import { computeCelestialLighting } from './davaoGeo';
import { isInsideAnyRiverWater } from './hydrologyAndCoast';

test('extractCoastalSurfContours covers Samal, Talikud, Times Beach Esplanade seawall, Magsaysay/Agdao causeways & mainland beaches while parting at river mouths and container quays', () => {
  const contours = extractCoastalSurfContours();
  assert.ok(contours.length >= 12, `Expected >= 12 surf contours, got ${contours.length}`);

  const ids = new Set(contours.map((c) => c.id));
  for (const requiredId of [
    'island-surf-samal',
    'island-surf-talikud',
    'seawall-times-beach-esplanade',
    'seawall-magsaysay-cove-causeway',
    'seawall-agdao-causeway',
  ]) {
    assert.ok(ids.has(requiredId), `Missing required surf contour ${requiredId}`);
  }

  const mainlandBeaches = contours.filter(
    (c) => c.id.startsWith('mainland-') && c.kind === 'sandy-beach'
  );
  const mainlandSeawalls = contours.filter(
    (c) => c.id.startsWith('mainland-') && c.kind === 'coastal-seawall'
  );
  assert.ok(mainlandBeaches.length >= 2, 'Expected mainland sandy-beach surf runs (Lanang/Panabo/Toril)');
  assert.ok(mainlandSeawalls.length >= 2, 'Expected mainland Coastal Road seawall surf runs');
  assert.equal(isMainlandCoastalSeawallZone(-230, 333), true);
  assert.equal(isMainlandCoastalSeawallZone(58, 102), true);

  for (const contour of contours) {
    assert.ok(contour.stations.length >= 4, `Contour ${contour.id} must have >= 4 stations`);
    for (const st of contour.stations) {
      assert.ok(Number.isFinite(st.x) && Number.isFinite(st.z), `Non-finite station on ${contour.id}`);
      const nLen = Math.hypot(st.nx, st.nz);
      assert.ok(Math.abs(nLen - 1.0) < 1e-3, `Seaward normal must be unit length on ${contour.id}`);
      assert.ok(st.widthUnits >= 1.5 && st.widthUnits <= 5.0);

      if (!contour.id.startsWith('island-surf-')) {
        assert.equal(
          isInsideAnyRiverWater(st.x, st.z, 1.0),
          false,
          `Mainland surf station on ${contour.id} at (${st.x.toFixed(1)}, ${st.z.toFixed(1)}) must part cleanly at river mouths`
        );
        const inStaAnaQuay = st.x >= 149.5 && st.x <= 173.5 && st.z >= -68.0 && st.z <= -30.0;
        const inSasaQuay = st.x >= 498.5 && st.x <= 519.5 && st.z >= -484.0 && st.z <= -466.0;
        assert.equal(
          inStaAnaQuay || inSasaQuay,
          false,
          `Surf station on ${contour.id} at (${st.x.toFixed(1)}, ${st.z.toFixed(1)}) must exclude commercial container quay walls`
        );
      }
    }
  }
});

test('buildCoastalSurfGeometry emits finite sea-surface vertices and strictly +Y upward triangle normals', () => {
  const contours = extractCoastalSurfContours();
  const geo = buildCoastalSurfGeometry(contours);
  const pos = geo.getAttribute('position') as THREE.BufferAttribute;
  const params = geo.getAttribute('aSurfParams') as THREE.BufferAttribute;
  const index = geo.getIndex()!;

  assert.ok(pos.count > 2000, `Expected rich coastal surf ribbon mesh, got ${pos.count} vertices`);
  assert.equal(params.count, pos.count);

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    assert.ok(Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z));
    assert.ok(
      y >= 0.02 && y <= 0.042,
      `Surf ribbon vertex Y=${y.toFixed(4)} must sit cleanly above sea level (0.02..0.042)`
    );
  }

  for (let t = 0; t < index.count; t += 3) {
    const ia = index.getX(t);
    const ib = index.getX(t + 1);
    const ic = index.getX(t + 2);
    const ux = pos.getX(ib) - pos.getX(ia);
    const uz = pos.getZ(ib) - pos.getZ(ia);
    const vx = pos.getX(ic) - pos.getX(ia);
    const vz = pos.getZ(ic) - pos.getZ(ia);
    const crossY = uz * vx - ux * vz;
    assert.ok(crossY >= -1e-6, `Surf triangle ${t / 3} must face strictly +Y upward (crossY=${crossY})`);
  }

  geo.dispose();

  const sys = createCoastalSurfSystem(computeCelestialLighting('midday'));
  assert.equal(sys.mesh.visible, true);
  sys.setVisible(false);
  assert.equal(sys.mesh.visible, false);
  sys.setVisible(true);
  sys.updateFrame(4.2);
  sys.dispose();
});
