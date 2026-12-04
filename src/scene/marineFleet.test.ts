import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {
  DAVAO_MARINE_ROUTES,
  buildVesselWakeGeometry,
  createMarineFleet,
  createSculptedMooredBangkaGeometry,
  evaluateMarineVesselPose,
  sampleClosedMarineLoop,
} from './marineFleet';
import {
  sampleCoastalSignedDistance,
  sampleTerrainHeightMeters,
} from './davaoGeo';
import {
  SIDC_PYLON_EAST_XZ,
  SIDC_PYLON_WEST_XZ,
  computeSidcBridgeLayout,
} from './sidcBridge';

test('all marine fleet routes across Davao, Samal, Panabo & Tagum stay strictly in navigable open water without beaching', () => {
  assert.ok(DAVAO_MARINE_ROUTES.length >= 36);
  const kinds = new Set(DAVAO_MARINE_ROUTES.map((r) => r.kind));
  assert.deepEqual(
    kinds,
    new Set([
      'yacht',
      'fishing-outrigger',
      'fishing-trawler',
      'ferry',
      'fast-craft',
      'cargo-ship',
    ])
  );

  // Verify Sasa–Babak, Sta. Ana–Samal, Hijo Bay, and Cargo Ship sea lanes exist
  const ids = new Set(DAVAO_MARINE_ROUTES.map((r) => r.id));
  for (const requiredId of [
    'ferry-sasa-babak-roro-1',
    'fast-craft-sasa-babak-express',
    'fishing-outrigger-sasa-babak-crossing',
    'ferry-sta-ana-samal-roro',
    'fast-craft-sta-ana-samal-1',
    'fast-craft-sta-ana-kaputian-2',
    'ferry-hijo-bay-roro',
    'fast-craft-banana-beach-hijo',
    'fishing-outrigger-banana-beach-reef',
    'cargo-ship-pakiputan-main-channel',
    'cargo-ship-sasa-babak-freighter',
    'cargo-ship-davao-gulf-anchorage',
    'cargo-ship-talikud-strait-freighter',
  ]) {
    assert.ok(ids.has(requiredId), `Missing required sea route ${requiredId}`);
  }

  for (const spec of DAVAO_MARINE_ROUTES) {
    const loop = sampleClosedMarineLoop(spec, 32);
    assert.ok(loop.totalLength > 50, `${spec.id} should have meaningful loop length`);

    const sampleCount = loop.pointsXZ.length / 2;
    for (let i = 0; i < sampleCount; i++) {
      const x = loop.pointsXZ[i * 2];
      const z = loop.pointsXZ[i * 2 + 1];
      const shoreDist = sampleCoastalSignedDistance(x, z);
      const terrainElev = sampleTerrainHeightMeters(x, z, 1.0);
      assert.ok(
        shoreDist <= -1.1,
        `Route ${spec.id} sample ${i} at (${x.toFixed(1)}, ${z.toFixed(
          1
        )}) is too close to shore (shoreDist=${shoreDist.toFixed(2)})`
      );
      assert.ok(
        terrainElev < -0.2,
        `Route ${spec.id} sample ${i} at (${x.toFixed(1)}, ${z.toFixed(
          1
        )}) hits shallow/land terrain (elev=${terrainElev.toFixed(2)}m)`
      );
    }
  }
});

test('all marine fleet routes maintain safe clearance from SIDC bridge pylons and marine piers', () => {
  const bridgeLayout = computeSidcBridgeLayout(1.65);
  const marinePiers = bridgeLayout.piers.filter((p) => p.isMarine);

  for (const spec of DAVAO_MARINE_ROUTES) {
    const loop = sampleClosedMarineLoop(spec, 36);
    const sampleCount = loop.pointsXZ.length / 2;
    for (let i = 0; i < sampleCount; i++) {
      const x = loop.pointsXZ[i * 2];
      const z = loop.pointsXZ[i * 2 + 1];

      const dWestPylon = Math.hypot(
        x - SIDC_PYLON_WEST_XZ.x,
        z - SIDC_PYLON_WEST_XZ.z
      );
      const dEastPylon = Math.hypot(
        x - SIDC_PYLON_EAST_XZ.x,
        z - SIDC_PYLON_EAST_XZ.z
      );
      assert.ok(
        dWestPylon >= 4.5,
        `Route ${spec.id} approaches too close to SIDC West Pylon (${dWestPylon.toFixed(
          2
        )}u at ${x.toFixed(1)}, ${z.toFixed(1)})`
      );
      assert.ok(
        dEastPylon >= 4.5,
        `Route ${spec.id} approaches too close to SIDC East Pylon (${dEastPylon.toFixed(
          2
        )}u at ${x.toFixed(1)}, ${z.toFixed(1)})`
      );

      for (const pier of marinePiers) {
        const dPier = Math.hypot(x - pier.x, z - pier.z);
        assert.ok(
          dPier >= 2.4,
          `Route ${spec.id} approaches too close to SIDC marine pier (${pier.x.toFixed(
            1
          )}, ${pier.z.toFixed(1)}): d=${dPier.toFixed(2)}u`
        );
      }
    }
  }
});

test('vessels advance smoothly bow-first (+Z) and stay strictly upright even when sailing due North', () => {
  const fleet = createMarineFleet(true);
  assert.equal(fleet.group.children.length, DAVAO_MARINE_ROUTES.length);

  // Verify composite multi-part structure (>= 8 meshes per vessel, zero single-box vessels)
  for (const child of fleet.group.children) {
    let meshCount = 0;
    child.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) meshCount += 1;
    });
    assert.ok(
      meshCount >= 8,
      `Vessel ${child.name} must be a composite multi-part 3D model (got ${meshCount} meshes)`
    );
  }

  const upVec = new THREE.Vector3();
  const fwdVec = new THREE.Vector3();

  // Check across 40 time steps that every vessel moves and never capsizes (up.y > 0.99)
  for (let idx = 0; idx < fleet.sampledLoops.length; idx++) {
    const loop = fleet.sampledLoops[idx];
    const vesselObj = fleet.group.children[idx] as THREE.Group;

    const p0 = evaluateMarineVesselPose(loop, 0);
    const p3 = evaluateMarineVesselPose(loop, 3.0);
    const movedDist = Math.hypot(p3.x - p0.x, p3.z - p0.z);
    assert.ok(
      movedDist > 2.5,
      `Vessel ${loop.spec.id} should visibly move over 3 seconds (moved ${movedDist.toFixed(
        2
      )}u)`
    );

    for (let t = 0; t <= 120; t += 3) {
      fleet.update(t, 0.25);
      vesselObj.updateMatrixWorld(true);

      upVec.set(0, 1, 0).applyQuaternion(vesselObj.quaternion);
      assert.ok(
        upVec.y > 0.995,
        `Vessel ${vesselObj.name} tilted/capsized at t=${t}s: up.y=${upVec.y.toFixed(4)}`
      );

      const pose = evaluateMarineVesselPose(loop, t);
      fwdVec.set(0, 0, 1).applyQuaternion(vesselObj.quaternion);
      const horizDot =
        (fwdVec.x * pose.tx + fwdVec.z * pose.tz) /
        Math.max(1e-5, Math.hypot(fwdVec.x, fwdVec.z));
      assert.ok(
        horizDot > 0.995,
        `Vessel ${vesselObj.name} bow (+Z) must align with velocity tangent (dot=${horizDot.toFixed(
          4
        )})`
      );
    }
  }

  const mooredGeo = createSculptedMooredBangkaGeometry();
  const mooredPos = mooredGeo.attributes.position as THREE.BufferAttribute;
  const mooredCol = mooredGeo.attributes.color as THREE.BufferAttribute;
  assert.ok(mooredPos.count > 80);
  assert.ok(mooredCol && mooredCol.count === mooredPos.count, 'Moored bangka has 3-channel vertex colors');
  mooredGeo.dispose();
  fleet.dispose();
});

test('dynamic V-shaped Kelvin foam wakes diverge astern, feather perimeter alpha to 0, and stay level above sea surface across pitch and roll', () => {
  const cargoWake = buildVesselWakeGeometry(6.8, 2.16, -3.35, 3.45, false, 0, 0, 1.24);
  const bangkaWake = buildVesselWakeGeometry(2.9, 0.52, -1.42, 1.52, true, 0.86, 0, 1.0);

  // Outrigger bangka wake has additional port & starboard bamboo katig V-wakes
  assert.ok(
    bangkaWake.getAttribute('position').count > cargoWake.getAttribute('position').count,
    'Outrigger bangka wake should include triple-V katig outrigger wake fans'
  );

  for (const [label, geo] of [
    ['cargo-ship', cargoWake],
    ['fishing-outrigger', bangkaWake],
  ] as const) {
    const pos = geo.getAttribute('position') as THREE.BufferAttribute;
    const col = geo.getAttribute('color') as THREE.BufferAttribute;
    const params = geo.getAttribute('aWakeParams') as THREE.BufferAttribute;
    const idx = geo.getIndex()!;

    let maxBowSpanX = 0;
    let maxAsternSpanX = 0;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      const a = col.getW(i);
      const uSigned = params.getX(i);
      const sBow = params.getY(i);
      assert.ok(Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z));
      if (sBow < 0.05) maxBowSpanX = Math.max(maxBowSpanX, Math.abs(x));
      if (sBow > 0.85) maxAsternSpanX = Math.max(maxAsternSpanX, Math.abs(x));

      // Strict 0.0 alpha feathering on outer lateral edges, bow tip, and far wake tail
      if (Math.abs(Math.abs(uSigned) - 1.0) < 1e-5 || sBow < 1e-5 || sBow > 1.0 - 1e-5) {
        assert.equal(a, 0, `${label} wake outer boundary vertex ${i} must feather alpha to 0`);
      }
    }
    assert.ok(
      maxAsternSpanX > maxBowSpanX * 2.8,
      `${label} Kelvin V-wake must diverge strongly astern (bow=${maxBowSpanX.toFixed(2)}, astern=${maxAsternSpanX.toFixed(2)})`
    );

    for (let t = 0; t < idx.count; t += 3) {
      const ia = idx.getX(t);
      const ib = idx.getX(t + 1);
      const ic = idx.getX(t + 2);
      const ux = pos.getX(ib) - pos.getX(ia);
      const uz = pos.getZ(ib) - pos.getZ(ia);
      const vx = pos.getX(ic) - pos.getX(ia);
      const vz = pos.getZ(ic) - pos.getZ(ia);
      assert.ok(uz * vx - ux * vz >= -1e-6, `${label} wake triangle must face +Y upward`);
    }
    geo.dispose();
  }

  // Verify live world-space Y of wake vertices never dips below sea level Y = 0.0 during vessel pitch/roll
  const fleet = createMarineFleet(true);
  const worldPt = new THREE.Vector3();
  for (const t of [0, 4.5, 11.2, 23.8]) {
    fleet.update(t, 0);
    fleet.group.updateMatrixWorld(true);
    for (const vessel of fleet.group.children) {
      let wakeMesh: THREE.Mesh | null = null;
      for (const ch of vessel.children) {
        if ((ch as THREE.Mesh).isMesh && (ch as THREE.Mesh).geometry.getAttribute('aWakeParams')) {
          wakeMesh = ch as THREE.Mesh;
          break;
        }
      }
      assert.ok(wakeMesh, `Vessel ${vessel.name} must include a Kelvin wake mesh`);
      const pos = wakeMesh.geometry.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < pos.count; i += 9) {
        worldPt.set(pos.getX(i), pos.getY(i), pos.getZ(i)).applyMatrix4(wakeMesh.matrixWorld);
        assert.ok(
          worldPt.y >= 0.022 && worldPt.y <= 0.05,
          `Wake vertex on ${vessel.name} at t=${t}s must stay horizontal above sea surface (got worldY=${worldPt.y.toFixed(4)})`
        );
      }
    }
  }
  fleet.dispose();
});

