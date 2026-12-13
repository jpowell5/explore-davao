import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {
  TEXTURE_ATLAS_DETAIL_SIZE,
  computeSobelTangentNormalRGBA,
} from './textures';
import { createLiveSkyEnvironmentGenerator } from './skyAndWater';
import { applyBuildingColorTempAndWeathering } from './realGeometry';
import {
  createCorallineLimestoneCliffGeometries,
  createCoveKarstSeaStackGeometry,
} from './naturalLandscapes';

test('procedural texture atlas detail resolution is upgraded to 1024x1024', () => {
  assert.equal(TEXTURE_ATLAS_DETAIL_SIZE, 1024);
});

test('computeSobelTangentNormalRGBA produces accurate OpenGL tangent-space normals', () => {
  const w = 16;
  const h = 16;
  const flat = new Uint8Array(w * h).fill(120);
  const flatRgba = computeSobelTangentNormalRGBA(flat, w, h, 2.8);
  for (let i = 0; i < w * h; i++) {
    const p = i * 4;
    assert.equal(flatRgba[p], 128);
    assert.equal(flatRgba[p + 1], 128);
    assert.equal(flatRgba[p + 2], 255);
    assert.equal(flatRgba[p + 3], 255);
  }

  // Raised horizontal cornice band across rows y = 6..9 (image y increases top-to-bottom)
  const cornice = new Uint8Array(w * h).fill(20);
  for (let y = 6; y <= 9; y++) {
    for (let x = 0; x < w; x++) {
      cornice[y * w + x] = 240;
    }
  }
  const corniceRgba = computeSobelTangentNormalRGBA(cornice, w, h, 3.0, true);
  // Top ledge of cornice (y = 6, smaller y = 5 is recessed): normal tilts +Y upward (G > 128)
  const topIdx = (6 * w + 8) * 4;
  assert.ok(
    corniceRgba[topIdx + 1] > 165,
    `expected upward +Y normal (G > 165) on cornice top ledge, got ${corniceRgba[topIdx + 1]}`
  );
  assert.equal(corniceRgba[topIdx], 128);

  // Underside soffit of cornice (y = 9, larger y = 10 is recessed): normal tilts -Y downward (G < 128)
  const botIdx = (9 * w + 8) * 4;
  assert.ok(
    corniceRgba[botIdx + 1] < 90,
    `expected downward -Y normal (G < 90) on cornice soffit, got ${corniceRgba[botIdx + 1]}`
  );

  // Raised vertical curtain-wall mullion across columns x = 7..8
  const mullion = new Uint8Array(w * h).fill(24);
  for (let y = 0; y < h; y++) {
    mullion[y * w + 7] = 245;
    mullion[y * w + 8] = 245;
  }
  const mullionRgba = computeSobelTangentNormalRGBA(mullion, w, h, 3.0);
  // Left bevel (x = 7, x = 6 is recessed): normal tilts -X left (R < 128)
  const leftIdx = (8 * w + 7) * 4;
  // Right bevel (x = 8, x = 9 is recessed): normal tilts +X right (R > 128)
  const rightIdx = (8 * w + 8) * 4;
  assert.ok(mullionRgba[leftIdx] < 90);
  assert.ok(mullionRgba[rightIdx] > 165);

  // Verify unit-length normalization across all pixels
  for (let i = 0; i < w * h; i++) {
    const nx = (mullionRgba[i * 4] / 255) * 2 - 1;
    const ny = (mullionRgba[i * 4 + 1] / 255) * 2 - 1;
    const nz = (mullionRgba[i * 4 + 2] / 255) * 2 - 1;
    const len = Math.hypot(nx, ny, nz);
    assert.ok(Math.abs(len - 1) < 0.025, `expected unit normal length, got ${len}`);
    assert.ok(nz > 0, 'tangent-space Z must stay positive');
  }
});

test('createLiveSkyEnvironmentGenerator captures skyMesh unclipped at origin and disposes prior targets', () => {
  const mainScene = new THREE.Scene();
  const cityTower = new THREE.Mesh(new THREE.BoxGeometry(1, 10, 1));
  mainScene.add(cityTower);

  const skyMesh = new THREE.Mesh(new THREE.SphereGeometry(36000, 8, 6));
  skyMesh.position.set(145, 28, -320);
  mainScene.add(skyMesh);

  const calls: Array<{
    childCount: number;
    hasCityTower: boolean;
    skyPos: [number, number, number];
    sigma?: number;
    near?: number;
    far?: number;
  }> = [];
  const disposedTargets: number[] = [];
  let rtCounter = 0;
  let pmremDisposed = false;

  const liveEnv = createLiveSkyEnvironmentGenerator(
    {} as THREE.WebGLRenderer,
    mainScene,
    skyMesh,
    () => ({
      fromScene: (captureScene, sigma, near, far) => {
        const id = ++rtCounter;
        calls.push({
          childCount: captureScene.children.length,
          hasCityTower: captureScene.children.includes(cityTower),
          skyPos: [skyMesh.position.x, skyMesh.position.y, skyMesh.position.z],
          sigma,
          near,
          far,
        });
        const rt = new THREE.WebGLRenderTarget(16, 16);
        const origDispose = rt.dispose.bind(rt);
        rt.dispose = () => {
          disposedTargets.push(id);
          origDispose();
        };
        return rt;
      },
      dispose: () => {
        pmremDisposed = true;
      },
    })
  );

  // 1st capture (e.g., Sunset initialization)
  const tex1 = liveEnv.update();
  assert.equal(mainScene.environment, tex1);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].childCount, 1);
  assert.equal(calls[0].hasCityTower, false);
  assert.deepEqual(calls[0].skyPos, [0, 0, 0]);
  assert.equal(calls[0].sigma, 0);
  assert.equal(calls[0].near, 100);
  assert.equal(calls[0].far, 45000);
  // Restored back to mainScene at camera-centered position
  assert.equal(skyMesh.parent, mainScene);
  assert.deepEqual(
    [skyMesh.position.x, skyMesh.position.y, skyMesh.position.z],
    [145, 28, -320]
  );
  assert.deepEqual(disposedTargets, []);

  // 2nd capture (e.g., switching to Rain Shower or Blue-Hour Twilight)
  const tex2 = liveEnv.update();
  assert.notEqual(tex2, tex1);
  assert.equal(mainScene.environment, tex2);
  assert.deepEqual(disposedTargets, [1]);

  // Cleanup disposes active RT and PMREMGenerator
  liveEnv.dispose();
  assert.equal(mainScene.environment, null);
  assert.deepEqual(disposedTargets, [1, 2]);
  assert.equal(pmremDisposed, true);
});

test('applyBuildingColorTempAndWeathering varies glass, masonry, and roof color temperature while preserving overrides', () => {
  const glassRBs: number[] = [];
  const masonryRBs: number[] = [];

  for (let i = 0; i < 24; i++) {
    const wGlass = new THREE.Color(0xdbeaf6);
    const rGlass = new THREE.Color(0x646c74);
    const pGlass = new THREE.Color();
    applyBuildingColorTempAndWeathering(wGlass, rGlass, pGlass, {
      cx: 40 + i * 7.3,
      cz: -120 + i * 5.1,
      buildingIndex: i,
      wallClass: 'glass',
      hasExplicitWallTint: false,
      hasExplicitRoofTint: false,
      coastSignedDist: 6,
    });
    glassRBs.push(wGlass.r / Math.max(0.01, wGlass.b));

    const wCondo = new THREE.Color(0xf0ede6);
    const rCondo = new THREE.Color(0x8e4a36);
    const pCondo = new THREE.Color();
    applyBuildingColorTempAndWeathering(wCondo, rCondo, pCondo, {
      cx: 85 + i * 9.7,
      cz: -210 + i * 6.4,
      buildingIndex: 100 + i,
      wallClass: 'condo',
      hasExplicitWallTint: false,
      hasExplicitRoofTint: false,
      coastSignedDist: 12,
    });
    masonryRBs.push(wCondo.r / Math.max(0.01, wCondo.b));
    assert.ok(pCondo.r < wCondo.r && pCondo.b < wCondo.b, 'plinth should have monsoon splash darkening');
  }

  assert.ok(
    Math.max(...glassRBs) - Math.min(...glassRBs) > 0.04,
    'glass towers should exhibit subtle warm/cool low-E color-temperature spread'
  );
  assert.ok(
    Math.max(...masonryRBs) - Math.min(...masonryRBs) > 0.08,
    'masonry/condo towers should exhibit warm/cool architectural color-temperature spread'
  );

  // Explicit landmark color overrides must remain untouched
  const landmarkWall = new THREE.Color(0x2468ac);
  const landmarkRoof = new THREE.Color(0xca3422);
  const landmarkPlinth = new THREE.Color();
  const expectedWallHex = landmarkWall.getHex();
  const expectedRoofHex = landmarkRoof.getHex();
  applyBuildingColorTempAndWeathering(landmarkWall, landmarkRoof, landmarkPlinth, {
    cx: 12.5,
    cz: -44.2,
    buildingIndex: 7,
    wallClass: 'commercial',
    hasExplicitWallTint: true,
    hasExplicitRoofTint: true,
  });
  assert.equal(landmarkWall.getHex(), expectedWallHex);
  assert.equal(landmarkRoof.getHex(), expectedRoofHex);
});

test('3D stratified karst limestone cliffs and sea stacks include strata-aligned UVs', () => {
  const cliff = createCorallineLimestoneCliffGeometries();
  const stack = createCoveKarstSeaStackGeometry();

  assert.ok(cliff.cliffGeo.attributes.uv, 'cliffGeo must include uv attribute for 1024px karst normal/roughness maps');
  assert.equal(cliff.cliffGeo.attributes.uv.count, cliff.cliffGeo.attributes.position.count);
  assert.ok(stack.attributes.uv, 'karst sea-stack geo must include uv attribute');
  assert.equal(stack.attributes.uv.count, stack.attributes.position.count);

  cliff.cliffGeo.dispose();
  cliff.capScrubGeo.dispose();
  stack.dispose();
});
