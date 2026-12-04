import * as THREE from 'three';
import { sampleRenderedTerrainWorldY } from './davaoGeo';
import type { RealBuildingFootprint } from './realGeometry';

export interface MagsaysayParkComplex {
  group: THREE.Group;
  updateExaggeration: (exaggeration: number) => void;
  updateNightLighting: (nightStrength: number) => void;
  setVisible: (buildingsVisible: boolean) => void;
  dispose: () => void;
}

/**
 * Exact polygon enclosing the 3-hectare Ramon Magsaysay Park interior & seawall edge
 * (preserving adjacent civic landmarks on the west side of Leon Garcia / Quezon Blvd:
 *  Central Fire Station, Santa Ana Health Center, City Tourism Operations Office & Police Station).
 */
const MAGSAYSAY_PARK_INTERIOR_RING: ReadonlyArray<[number, number]> = [
  [152.4, -29.6],
  [152.4, -6.2],
  [148.6, -5.6],
  [141.7, -4.0],
  [137.4, -2.0],
  [132.2, -8.2],
  [138.3, -15.8],
  [138.9, -16.7],
  [138.2, -17.2],
  [137.3, -29.0],
];

function pointInRing2D(
  x: number,
  z: number,
  ring: ReadonlyArray<[number, number]>
): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0];
    const zi = ring[i][1];
    const xj = ring[j][0];
    const zj = ring[j][1];
    const intersect =
      zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

/**
 * Returns true if an OSM or procedural building footprint sits inside the custom-modeled
 * Ramon Magsaysay Park, Magsaysay Durian & Fruit Market, or Chinatown Unity Arch precincts
 * (while preserving Central Fire Station, Santa Ana Health Center, City Tourism Operations Office,
 *  and Santa Ana Police Station on the west side of the avenue).
 */
export function isReplacedByMagsaysayComplex(b: RealBuildingFootprint): boolean {
  const ring = b.p;
  if (!ring || ring.length < 3) return false;
  let cx = 0;
  let cz = 0;
  for (let i = 0; i < ring.length; i++) {
    cx += ring[i][0];
    cz += ring[i][1];
  }
  cx /= ring.length;
  cz /= ring.length;

  // Quick bounding-box reject outside Magsaysay / Sta. Ana South
  if (cx < 130.5 || cx > 154.0 || cz < -30.8 || cz > -0.8) return false;

  // 1. Davao Chinatown Arch of Unity footprint straddling R. Magsaysay Ave (cx ~ 131.18, cz ~ -13.12)
  if (cx >= 130.7 && cx <= 131.7 && cz >= -14.4 && cz <= -12.2) return true;

  // 2. Magsaysay Fruit Vendors Association flat box along M. L. Quezon Blvd (cx ~ 134.70, cz ~ -12.30)
  if (cx >= 132.1 && cx <= 138.6 && cz >= -16.5 && cz <= -9.3) return true;

  // 3. Preserve civic neighbors west of Leon Garcia Street / M. L. Quezon Boulevard
  if (cx < 136.6 && cz < -16.6) return false; // Tourism Office, Health Center, Central Fire Station
  if (cx < 132.2 && cz > -8.5) return false; // Santa Ana Police Station

  // 4. Stray coastal shacks overlapping the Magsaysay Park southern amphitheater & seawall
  if (cx >= 146.5 && cx <= 153.8 && cz >= -8.0 && cz <= -1.8) return true;
  if (cx >= 148.8 && cx <= 153.6 && cz >= -30.7 && cz <= -24.0) return true;

  // 5. Generic boxes inside Ramon Magsaysay Park (monument lawn, Kadayawan Village, amphitheater)
  return pointInRing2D(cx, cz, MAGSAYSAY_PARK_INTERIOR_RING);
}

/**
 * Returns true if (x, z) lies on a paved plaza, amphitheater, market stall, or cultural courtyard
 * inside Magsaysay Park where random procedural park trees must not sprout.
 */
export function isMagsaysayTreeClearZone(x: number, z: number): boolean {
  if (x < 130.2 || x > 153.2 || z < -29.8 || z > -2.5) return false;
  // Chinatown Unity Arch roadway approach
  if (Math.hypot(x - 131.18, z + 13.42) < 2.8) return true;
  // Magsaysay Durian & Fruit Market + sidewalk dining promenade along Quezon Blvd & Leon Garcia St
  const dxM = 138.15 - 132.45;
  const dzM = -16.15 - -9.75;
  const lenSqM = dxM * dxM + dzM * dzM;
  const tM = Math.max(0, Math.min(1, ((x - 132.45) * dxM + (z + 9.75) * dzM) / lenSqM));
  const distMainMarket = Math.hypot(x - (132.45 + dxM * tM), z - (-9.75 + dzM * tM));
  if (distMainMarket < 2.4) return true;
  if (x >= 136.8 && x <= 140.0 && z >= -23.8 && z <= -16.8) return true;
  // Ramon Magsaysay Monument central starburst plaza
  if (Math.hypot(x - 143.4, z + 16.2) < 4.4) return true;
  // Open-Air Amphitheater & Skating Rink bowl
  if (Math.hypot(x - 141.8, z + 6.4) < 4.2) return true;
  // Kadayawan Cultural Village house ring & courtyard
  if (x >= 145.0 && x <= 149.8 && z >= -25.6 && z <= -11.2) return true;
  // Seaside promenade deck
  if (x >= 149.4 && x <= 152.6 && z >= -29.2 && z <= -6.8) return true;
  return false;
}

function createMarketSignboardTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;

  const stalls = [
    { bg: '#166534', stripe: '#eab308', text: 'DAVAO DURIAN' },
    { bg: '#7e22ce', stripe: '#fde047', text: 'MANGOSTEEN' },
    { bg: '#b45309', stripe: '#fef08a', text: 'PUYAT & ARANCILLO' },
    { bg: '#15803d', stripe: '#bef264', text: 'POMELO & MARANG' },
    { bg: '#991b1b', stripe: '#fde047', text: 'FRESH RAMBUTAN' },
  ];
  const bayW = canvas.width / stalls.length;
  for (let i = 0; i < stalls.length; i++) {
    const st = stalls[i];
    const x0 = i * bayW;
    ctx.fillStyle = st.bg;
    ctx.fillRect(x0, 0, bayW, canvas.height);

    ctx.fillStyle = st.stripe;
    ctx.fillRect(x0, 0, bayW, 14);
    ctx.fillRect(x0, canvas.height - 16, bayW, 16);

    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 4;
    ctx.strokeRect(x0 + 6, 18, bayW - 12, canvas.height - 38);

    ctx.fillStyle = '#fffbeb';
    ctx.font = 'bold 22px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(st.text, x0 + bayW * 0.5, canvas.height * 0.52);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}

function createPaifangFriezeTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#991b1b';
  ctx.fillRect(0, 0, 512, 128);

  // Imperial gold lattice border
  ctx.strokeStyle = '#f59e0b';
  ctx.lineWidth = 8;
  ctx.strokeRect(8, 8, 496, 112);

  // Decorative jade & gold side panels
  ctx.fillStyle = '#065f46';
  ctx.fillRect(22, 22, 128, 84);
  ctx.fillRect(362, 22, 128, 84);
  ctx.strokeStyle = '#fbbf24';
  ctx.lineWidth = 4;
  ctx.strokeRect(26, 26, 120, 76);
  ctx.strokeRect(366, 26, 120, 76);

  // Central royal-blue & gold Unity Arch nameplate
  ctx.fillStyle = '#1e3a8a';
  ctx.fillRect(168, 18, 176, 92);
  ctx.strokeStyle = '#fde047';
  ctx.lineWidth = 6;
  ctx.strokeRect(172, 22, 168, 84);

  ctx.fillStyle = '#fef08a';
  ctx.font = 'bold 26px serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('ARCH OF UNITY', 256, 64);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createWovenSawaliTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#b98b56';
  ctx.fillRect(0, 0, 128, 128);

  const step = 16;
  for (let y = 0; y < 128; y += step) {
    for (let x = 0; x < 128; x += step) {
      const odd = ((x + y) / step) % 2 === 0;
      ctx.fillStyle = odd ? '#cfa16b' : '#9c6f3e';
      ctx.fillRect(x + 1, y + 1, step - 2, step - 2);
      ctx.fillStyle = odd ? '#dfb783' : '#875c30';
      ctx.fillRect(x + 3, y + 3, step - 6, step - 6);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 2);
  tex.needsUpdate = true;
  return tex;
}

export function createMagsaysayParkComplex(
  initialExaggeration: number,
  isSoftwareGl: boolean
): MagsaysayParkComplex {
  const group = new THREE.Group();
  group.name = 'ramon-magsaysay-park-complex';

  const disposables: Array<{ dispose: () => void }> = [];
  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  const anchoredNodes: Array<{
    obj: THREE.Object3D;
    x: number;
    z: number;
    yOffset: number;
  }> = [];

  const registerGrounded = (
    obj: THREE.Object3D,
    x: number,
    z: number,
    yOffset = 0.065
  ) => {
    obj.position.set(x, sampleRenderedTerrainWorldY(x, z, initialExaggeration) + yOffset, z);
    anchoredNodes.push({ obj, x, z, yOffset });
    group.add(obj);
  };

  // =========================================================================
  // SHARED PBR MATERIALS (Varied roughness/metalness per 3D craft rules)
  // =========================================================================
  const signboardTex = track(createMarketSignboardTexture());
  const paifangTex = track(createPaifangFriezeTexture());
  const sawaliTex = track(createWovenSawaliTexture());

  const warmEmissiveMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffe4a8,
      emissive: new THREE.Color(0xffa938),
      emissiveIntensity: 0.25,
      roughness: 0.28,
      metalness: 0.1,
    })
  );
  const lanternRedEmissiveMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xef4444,
      emissive: new THREE.Color(0xff3b1f),
      emissiveIntensity: 0.32,
      roughness: 0.35,
      metalness: 0.08,
    })
  );

  const plazaLightStoneMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xe7dfd3,
      roughness: 0.84,
      metalness: 0.04,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    })
  );
  const plazaTerracottaMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xc27d5c,
      roughness: 0.88,
      metalness: 0.03,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
    })
  );
  const promenadeConcreteMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xd4d0c8,
      roughness: 0.86,
      metalness: 0.05,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    })
  );
  const monumentWhiteMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xf7f5f0,
      roughness: 0.48,
      metalness: 0.06,
    })
  );
  const bronzeStatueMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x6e5034,
      roughness: 0.34,
      metalness: 0.78,
    })
  );
  const steelFrameMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x2f3742,
      roughness: 0.42,
      metalness: 0.68,
    })
  );
  const marketRoofGreenMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x1e5631,
      roughness: 0.56,
      metalness: 0.32,
    })
  );
  const marketAwningTerracottaMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xb84a27,
      roughness: 0.68,
      metalness: 0.12,
    })
  );
  const marketSignMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: signboardTex,
      roughness: 0.52,
      metalness: 0.08,
    })
  );
  const woodCounterMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x8b5a2b,
      roughness: 0.82,
      metalness: 0.04,
    })
  );
  const bambooPoleMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xb5894c,
      roughness: 0.74,
      metalness: 0.05,
    })
  );
  const sawaliWallMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: sawaliTex,
      roughness: 0.88,
      metalness: 0.02,
    })
  );
  const nipaThatchMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x7c5c38,
      roughness: 0.95,
      metalness: 0.01,
    })
  );
  const nipaDarkThatchMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x63482b,
      roughness: 0.96,
      metalness: 0.01,
    })
  );

  // Tropical fruit materials (Durian, Mangosteen, Pomelo, Rambutan, Open Golden Durian Pods)
  const durianOliveMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x768223,
      roughness: 0.86,
      metalness: 0.04,
      flatShading: true,
    })
  );
  const durianGoldHuskMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x9b8b26,
      roughness: 0.84,
      metalness: 0.05,
      flatShading: true,
    })
  );
  const durianFleshMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xfacc15,
      roughness: 0.38,
      metalness: 0.02,
    })
  );
  const mangosteenMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x43134f,
      roughness: 0.28,
      metalness: 0.08,
    })
  );
  const pomeloMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xa3cc3e,
      roughness: 0.52,
      metalness: 0.03,
    })
  );
  const rambutanMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xdc2626,
      roughness: 0.72,
      metalness: 0.04,
      flatShading: true,
    })
  );
  const waterDrumBlueMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x1d6feb,
      roughness: 0.36,
      metalness: 0.1,
    })
  );
  const tableWhiteMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xf1f5f9,
      roughness: 0.42,
      metalness: 0.06,
    })
  );
  const umbrellaMats = [
    track(new THREE.MeshStandardMaterial({ color: 0xd9381e, roughness: 0.62, metalness: 0.05 })),
    track(new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.62, metalness: 0.05 })),
    track(new THREE.MeshStandardMaterial({ color: 0x16a34a, roughness: 0.62, metalness: 0.05 })),
  ];
  const stoolMats = [
    track(new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.45, metalness: 0.05 })),
    track(new THREE.MeshStandardMaterial({ color: 0x2563eb, roughness: 0.45, metalness: 0.05 })),
    track(new THREE.MeshStandardMaterial({ color: 0x16a34a, roughness: 0.45, metalness: 0.05 })),
  ];

  // Chinatown Paifang materials
  const crimsonLacquerMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xb91c1c,
      roughness: 0.3,
      metalness: 0.18,
    })
  );
  const imperialGoldRoofMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xd99b16,
      roughness: 0.32,
      metalness: 0.52,
    })
  );
  const jadeBracketMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x0f766e,
      roughness: 0.44,
      metalness: 0.16,
    })
  );
  const paifangFriezeMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: paifangTex,
      roughness: 0.46,
      metalness: 0.14,
    })
  );

  // =========================================================================
  // SHARED REUSABLE GEOMETRIES
  // =========================================================================
  const postCylGeo = track(new THREE.CylinderGeometry(0.032, 0.036, 1, 6));
  postCylGeo.translate(0, 0.5, 0);
  const boxUnitGeo = track(new THREE.BoxGeometry(1, 1, 1));
  const durianSpikeGeo = track(new THREE.IcosahedronGeometry(0.102, 0));
  const smallFruitSphereGeo = track(new THREE.SphereGeometry(0.072, 7, 6));
  const pomeloSphereGeo = track(new THREE.SphereGeometry(0.088, 8, 6));
  const umbrellaCanopyGeo = track(new THREE.ConeGeometry(0.46, 0.2, 6));
  const stoolGeo = track(new THREE.CylinderGeometry(0.065, 0.08, 0.14, 6));
  stoolGeo.translate(0, 0.07, 0);
  const drumGeo = track(new THREE.CylinderGeometry(0.09, 0.09, 0.24, 8));
  drumGeo.translate(0, 0.12, 0);
  const bulbSphereGeo = track(new THREE.SphereGeometry(0.042, 6, 5));

  // Helper to build a multi-fruit Durian & Tropical Fruit Vendor Stall Bay
  const buildFruitMarketStrip = (
    x1: number,
    z1: number,
    x2: number,
    z2: number,
    bayCount: number,
    streetSideSign: 1 | -1
  ) => {
    const dx = x2 - x1;
    const dz = z2 - z1;
    const totalLen = Math.hypot(dx, dz);
    const rotY = Math.atan2(-dz, dx);
    const midX = (x1 + x2) * 0.5;
    const midZ = (z1 + z2) * 0.5;

    const stripGroup = new THREE.Group();
    stripGroup.rotation.y = rotY;

    // 1. Tiled sidewalk dining promenade + stall floor slab (width = 1.95u = 19.5m)
    const apronW = 1.92;
    const apron = new THREE.Mesh(boxUnitGeo, plazaLightStoneMat);
    apron.scale.set(totalLen + 0.45, 0.05, apronW);
    apron.position.set(0, 0.025, streetSideSign * 0.18);
    stripGroup.add(apron);

    const walkStrip = new THREE.Mesh(boxUnitGeo, plazaTerracottaMat);
    walkStrip.scale.set(totalLen + 0.35, 0.055, 0.52);
    walkStrip.position.set(0, 0.03, streetSideSign * 0.52);
    stripGroup.add(walkStrip);

    // 2. Main Open-Air Corrugated Market Canopy (depth = 0.88u = 8.8m) + Raised Ridge Ventilator
    const stallDepth = 0.88;
    const stallZ = -streetSideSign * 0.22;
    const eaveH = 0.44;

    const mainRoof = new THREE.Mesh(boxUnitGeo, marketRoofGreenMat);
    mainRoof.scale.set(totalLen + 0.24, 0.055, stallDepth + 0.18);
    mainRoof.position.set(0, eaveH + 0.06, stallZ);
    mainRoof.rotation.x = streetSideSign * 0.08;
    stripGroup.add(mainRoof);

    const ridgeCap = new THREE.Mesh(boxUnitGeo, steelFrameMat);
    ridgeCap.scale.set(totalLen + 0.28, 0.06, 0.24);
    ridgeCap.position.set(0, eaveH + 0.125, stallZ - streetSideSign * 0.05);
    stripGroup.add(ridgeCap);

    // 3. Colorful Vendor Signboard Fascia facing the street
    const fascia = new THREE.Mesh(boxUnitGeo, marketSignMat);
    fascia.scale.set(totalLen + 0.16, 0.115, 0.035);
    fascia.position.set(0, eaveH - 0.01, stallZ + streetSideSign * (stallDepth * 0.5 + 0.06));
    stripGroup.add(fascia);

    // 4. Lower Cantilevered Terracotta Sidewalk Sun-Shade Awning projecting over durian displays
    const awning = new THREE.Mesh(boxUnitGeo, marketAwningTerracottaMat);
    awning.scale.set(totalLen + 0.18, 0.032, 0.46);
    awning.position.set(0, 0.34, stallZ + streetSideSign * (stallDepth * 0.5 + 0.25));
    awning.rotation.x = streetSideSign * 0.18;
    stripGroup.add(awning);

    // Back partition wall (low slatted timber so park greenery still peeks above)
    const backWall = new THREE.Mesh(boxUnitGeo, sawaliWallMat);
    backWall.scale.set(totalLen, 0.36, 0.05);
    backWall.position.set(0, 0.18, stallZ - streetSideSign * (stallDepth * 0.46));
    stripGroup.add(backWall);

    // 5. Per-Bay Steel Columns, Slatted Wooden Durian Bins, Spiny Durian Pyramids,
    //    Mangosteen/Pomelo/Rambutan Heaps, Hanging Durian Strings & Sidewalk Dining Tables!
    const baySpan = totalLen / bayCount;
    for (let b = 0; b <= bayCount; b++) {
      const bx = -totalLen * 0.5 + b * baySpan;
      for (const zOff of [-stallDepth * 0.44, stallDepth * 0.46]) {
        const col = new THREE.Mesh(postCylGeo, steelFrameMat);
        col.scale.set(1, eaveH + 0.04, 1);
        col.position.set(bx, 0, stallZ + zOff);
        stripGroup.add(col);
      }
    }

    for (let b = 0; b < bayCount; b++) {
      const cx = -totalLen * 0.5 + (b + 0.5) * baySpan;
      const frontCounterZ = stallZ + streetSideSign * (stallDepth * 0.26);
      const rearRackZ = stallZ - streetSideSign * (stallDepth * 0.14);

      // Front wooden fruit display counter (2-stepped bin)
      const counterBase = new THREE.Mesh(boxUnitGeo, woodCounterMat);
      counterBase.scale.set(baySpan * 0.84, 0.15, 0.32);
      counterBase.position.set(cx, 0.085, frontCounterZ);
      stripGroup.add(counterBase);

      const rearShelf = new THREE.Mesh(boxUnitGeo, bambooPoleMat);
      rearShelf.scale.set(baySpan * 0.82, 0.23, 0.26);
      rearShelf.position.set(cx, 0.125, rearRackZ);
      stripGroup.add(rearShelf);

      // Spiny Durian Pyramid on the main wooden counter (iconic Puyat & Arancillo durians!)
      const durianMat = b % 2 === 0 ? durianOliveMat : durianGoldHuskMat;
      const basePositions: Array<[number, number, number]> = [
        [-0.17, 0.22, -0.06],
        [0.0, 0.22, -0.06],
        [0.17, 0.22, -0.06],
        [-0.09, 0.22, 0.07],
        [0.09, 0.22, 0.07],
        [-0.08, 0.34, 0.0],
        [0.08, 0.34, 0.0],
        [0.0, 0.45, 0.0],
      ];
      for (let dIdx = 0; dIdx < basePositions.length; dIdx++) {
        const [ox, oy, oz] = basePositions[dIdx];
        const dur = new THREE.Mesh(durianSpikeGeo, (b + dIdx) % 3 === 0 ? durianGoldHuskMat : durianMat);
        dur.scale.set(1.05, 1.24, 1.05);
        dur.rotation.set(dIdx * 0.5, b * 0.8 + dIdx, 0.25);
        dur.position.set(cx + ox, oy, frontCounterZ + oz);
        stripGroup.add(dur);
      }

      // Open freshly-cracked Golden Durian tray on weighing side of counter
      const openTray = new THREE.Mesh(boxUnitGeo, tableWhiteMat);
      openTray.scale.set(0.18, 0.025, 0.14);
      openTray.position.set(cx + baySpan * 0.29, 0.175, frontCounterZ + streetSideSign * 0.04);
      stripGroup.add(openTray);
      const fleshPod = new THREE.Mesh(smallFruitSphereGeo, durianFleshMat);
      fleshPod.scale.set(1.25, 0.65, 0.95);
      fleshPod.position.set(cx + baySpan * 0.29, 0.2, frontCounterZ + streetSideSign * 0.04);
      stripGroup.add(fleshPod);

      // Rear tiered crates: Mangosteen (deep purple), Pomelo (chartreuse), and Rambutan (crimson)
      const crateTypes = [mangosteenMat, pomeloMat, rambutanMat];
      const secondaryMat = crateTypes[b % crateTypes.length];
      const secGeo =
        b % 3 === 1 ? pomeloSphereGeo : b % 3 === 2 ? durianSpikeGeo : smallFruitSphereGeo;
      for (let fx = -2; fx <= 2; fx++) {
        for (let fz = -1; fz <= 1; fz++) {
          const fr = new THREE.Mesh(secGeo, secondaryMat);
          fr.scale.setScalar(0.88);
          fr.position.set(cx + fx * 0.095, 0.28 + (Math.abs(fx) === 0 ? 0.05 : 0), rearRackZ + fz * 0.065);
          stripGroup.add(fr);
        }
      }

      // Hanging Durians & Red Rambutan bunches suspended under the front awning eave!
      for (const hOff of [-baySpan * 0.26, baySpan * 0.24]) {
        const hangMat = hOff < 0 ? durianOliveMat : rambutanMat;
        const hangCluster = new THREE.Mesh(durianSpikeGeo, hangMat);
        hangCluster.scale.set(0.75, 0.95, 0.75);
        hangCluster.position.set(
          cx + hOff,
          0.285,
          stallZ + streetSideSign * (stallDepth * 0.5 + 0.18)
        );
        stripGroup.add(hangCluster);
      }

      // Warm market string-light bulb under each bay
      const bulb = new THREE.Mesh(bulbSphereGeo, warmEmissiveMat);
      bulb.position.set(cx, 0.35, stallZ + streetSideSign * (stallDepth * 0.42));
      stripGroup.add(bulb);

      // Blue plastic hand-washing water drum at every second stall (classic Davao durian stand detail!)
      if (b % 2 === 0) {
        const drum = new THREE.Mesh(drumGeo, waterDrumBlueMat);
        drum.position.set(
          cx - baySpan * 0.38,
          0.04,
          stallZ + streetSideSign * (stallDepth * 0.5 + 0.22)
        );
        stripGroup.add(drum);
      }

      // Sidewalk Durian Dining Table, 4 Colorful Stools & Market Umbrella along the promenade!
      const tableZ = stallZ + streetSideSign * (stallDepth * 0.5 + 0.64);
      const tTop = new THREE.Mesh(boxUnitGeo, b % 2 === 0 ? tableWhiteMat : woodCounterMat);
      tTop.scale.set(0.28, 0.03, 0.24);
      tTop.position.set(cx, 0.16, tableZ);
      stripGroup.add(tTop);

      const tPedestal = new THREE.Mesh(postCylGeo, steelFrameMat);
      tPedestal.scale.set(0.65, 0.15, 0.65);
      tPedestal.position.set(cx, 0.04, tableZ);
      stripGroup.add(tPedestal);

      // Fresh durian on dining table
      const tableDurian = new THREE.Mesh(smallFruitSphereGeo, durianFleshMat);
      tableDurian.scale.set(0.9, 0.55, 0.75);
      tableDurian.position.set(cx, 0.19, tableZ);
      stripGroup.add(tableDurian);

      const stoolOffsets: Array<[number, number]> = [
        [-0.2, 0],
        [0.2, 0],
        [0, -0.18],
        [0, 0.18],
      ];
      for (let sIdx = 0; sIdx < stoolOffsets.length; sIdx++) {
        const st = new THREE.Mesh(stoolGeo, stoolMats[(b + sIdx) % stoolMats.length]);
        st.position.set(cx + stoolOffsets[sIdx][0], 0.04, tableZ + stoolOffsets[sIdx][1]);
        stripGroup.add(st);
      }

      // Colorful hexagonal market umbrella over alternating sidewalk tables
      if (b % 2 === 0 || b === bayCount - 1) {
        const uPole = new THREE.Mesh(postCylGeo, steelFrameMat);
        uPole.scale.set(0.55, 0.44, 0.55);
        uPole.position.set(cx, 0.04, tableZ);
        stripGroup.add(uPole);

        const uCanopy = new THREE.Mesh(
          umbrellaCanopyGeo,
          umbrellaMats[(b >> 1) % umbrellaMats.length]
        );
        uCanopy.position.set(cx, 0.49, tableZ);
        stripGroup.add(uCanopy);
      }
    }

    stripGroup.traverse((child) => {
      if (child instanceof THREE.Mesh) {
        child.castShadow = !isSoftwareGl;
        child.receiveShadow = !isSoftwareGl;
      }
    });

    registerGrounded(stripGroup, midX, midZ, 0.068);
  };

  // 1A. Main Magsaysay Fruit Vendors Association Durian Market along M. L. Quezon Blvd
  //     Vector (133.35,-9.95)->(138.85,-16.05) runs NE (+X, -Z), so local -Z (-1) faces NW/SW directly onto M. L. Quezon Blvd!
  buildFruitMarketStrip(133.35, -9.95, 138.85, -16.05, 10, -1);

  // 1B. Northern Durian & Pomelo Annex Stalls along Leon Garcia St park frontage
  //     Set back cleanly east of Leon Garcia St curb so tables & umbrellas line the park sidewalk!
  buildFruitMarketStrip(139.05, -17.65, 138.65, -22.85, 6, -1);

  // =========================================================================
  // 2. DAVAO CHINATOWN ARCH OF UNITY (PAIFANG) OVER R. MAGSAYSAY AVENUE
  //    Spans R. Magsaysay Ave cleanly at (130.35, -13.40) clear of Quezon Blvd lanes!
  // =========================================================================
  const unityArchGroup = new THREE.Group();
  unityArchGroup.rotation.y = Math.PI * 0.5 - 0.05;

  // Upturned Chinese pagoda roof ExtrudeGeometry helper
  const makePagodaRoofMesh = (spanW: number, roofD: number, roofH: number) => {
    const shape = new THREE.Shape();
    const hw = spanW * 0.5;
    shape.moveTo(-hw - 0.24, roofH * 0.42);
    shape.quadraticCurveTo(-hw * 0.72, 0, -hw * 0.45, 0);
    shape.lineTo(hw * 0.45, 0);
    shape.quadraticCurveTo(hw * 0.72, 0, hw + 0.24, roofH * 0.42);
    shape.lineTo(hw * 0.52, roofH * 0.62);
    shape.lineTo(0, roofH);
    shape.lineTo(-hw * 0.52, roofH * 0.62);
    shape.closePath();

    const roofGeo = track(
      new THREE.ExtrudeGeometry(shape, {
        depth: roofD,
        bevelEnabled: true,
        bevelThickness: 0.03,
        bevelSize: 0.03,
        bevelSegments: 2,
      })
    );
    roofGeo.translate(0, 0, -roofD * 0.5);
    return new THREE.Mesh(roofGeo, imperialGoldRoofMat);
  };

  // Four crimson columns on carved white granite plinths straddling R. Magsaysay Ave curb
  const archColumnXs = [-1.24, -0.86, 0.86, 1.24];
  for (let i = 0; i < archColumnXs.length; i++) {
    const cx = archColumnXs[i];
    const isInner = Math.abs(cx) < 1.05;
    const colH = isInner ? 1.52 : 1.24;

    for (const cz of [-0.14, 0.14]) {
      const plinth = new THREE.Mesh(
        track(new THREE.CylinderGeometry(0.095, 0.12, 0.22, 8)),
        monumentWhiteMat
      );
      plinth.position.set(cx, 0.11, cz);
      unityArchGroup.add(plinth);

      const colMesh = new THREE.Mesh(
        track(new THREE.CylinderGeometry(0.072, 0.078, colH, 10)),
        crimsonLacquerMat
      );
      colMesh.position.set(cx, 0.22 + colH * 0.5, cz);
      unityArchGroup.add(colMesh);
    }
  }

  // Central high entablature beam & calligraphy nameplate (clear height = 1.20u = 12m above road!)
  const mainBeam = new THREE.Mesh(boxUnitGeo, paifangFriezeMat);
  mainBeam.scale.set(1.88, 0.32, 0.4);
  mainBeam.position.set(0, 1.38, 0);
  unityArchGroup.add(mainBeam);

  const jadeDougong = new THREE.Mesh(boxUnitGeo, jadeBracketMat);
  jadeDougong.scale.set(2.04, 0.09, 0.48);
  jadeDougong.position.set(0, 1.58, 0);
  unityArchGroup.add(jadeDougong);

  const centerPagodaRoof = makePagodaRoofMesh(2.14, 0.62, 0.35);
  centerPagodaRoof.position.set(0, 1.63, 0);
  unityArchGroup.add(centerPagodaRoof);

  // Golden rooftop ridge pearl finial
  const roofFinial = new THREE.Mesh(
    track(new THREE.SphereGeometry(0.08, 8, 8)),
    imperialGoldRoofMat
  );
  roofFinial.position.set(0, 2.03, 0);
  unityArchGroup.add(roofFinial);

  // Two lower flanking side-walkway pagoda tiers + glowing red Chinese lanterns
  for (const side of [-1, 1]) {
    const wingBeam = new THREE.Mesh(boxUnitGeo, crimsonLacquerMat);
    wingBeam.scale.set(0.48, 0.2, 0.34);
    wingBeam.position.set(side * 1.05, 1.15, 0);
    unityArchGroup.add(wingBeam);

    const wingBracket = new THREE.Mesh(boxUnitGeo, jadeBracketMat);
    wingBracket.scale.set(0.56, 0.075, 0.42);
    wingBracket.position.set(side * 1.05, 1.28, 0);
    unityArchGroup.add(wingBracket);

    const wingRoof = makePagodaRoofMesh(0.68, 0.52, 0.25);
    wingRoof.position.set(side * 1.06, 1.32, 0);
    unityArchGroup.add(wingRoof);

    // Traditional glowing red Chinese lanterns under central & side eaves
    const lantern = new THREE.Mesh(
      track(new THREE.SphereGeometry(0.07, 8, 6)),
      lanternRedEmissiveMat
    );
    lantern.scale.set(1, 1.25, 1);
    lantern.position.set(side * 0.56, 1.13, 0);
    unityArchGroup.add(lantern);

    const sideLantern = new THREE.Mesh(
      track(new THREE.SphereGeometry(0.06, 8, 6)),
      lanternRedEmissiveMat
    );
    sideLantern.scale.set(1, 1.2, 1);
    sideLantern.position.set(side * 1.05, 0.96, 0);
    unityArchGroup.add(sideLantern);
  }

  unityArchGroup.traverse((child) => {
    if (child instanceof THREE.Mesh) {
      child.castShadow = !isSoftwareGl;
      child.receiveShadow = !isSoftwareGl;
    }
  });
  registerGrounded(unityArchGroup, 130.35, -13.4, 0.065);

  // =========================================================================
  // 3. RAMON MAGSAYSAY MONUMENT (1960 25m White Three-Pillar Obelisk & Statue)
  //    & Radial Paved Park Walkways at (143.4, -16.2)
  // =========================================================================
  const monumentXZ = { x: 143.4, z: -16.2 };
  const monumentGroup = new THREE.Group();

  // Outer stone plaza disc (radius = 3.5u = 35m) + decorative terracotta star ring
  const outerPlaza = new THREE.Mesh(
    track(new THREE.CylinderGeometry(3.5, 3.55, 0.05, 28)),
    plazaLightStoneMat
  );
  outerPlaza.position.y = 0.025;
  monumentGroup.add(outerPlaza);

  const innerStarRing = new THREE.Mesh(
    track(new THREE.CylinderGeometry(2.15, 2.2, 0.065, 12)),
    plazaTerracottaMat
  );
  innerStarRing.position.y = 0.036;
  monumentGroup.add(innerStarRing);

  // 3-stepped hexagonal white marble pedestal base
  for (let st = 0; st < 3; st++) {
    const r = 1.45 - st * 0.28;
    const stepMesh = new THREE.Mesh(
      track(new THREE.CylinderGeometry(r * 0.96, r, 0.12, 6)),
      monumentWhiteMat
    );
    stepMesh.position.y = 0.09 + st * 0.12;
    monumentGroup.add(stepMesh);
  }

  // Sculpted tapered Three-Pillar Modernist Obelisk (2.55u = 25.5m tall!)
  const finShape = new THREE.Shape();
  finShape.moveTo(0.18, 0);
  finShape.lineTo(0.56, 0);
  finShape.lineTo(0.24, 2.38);
  finShape.lineTo(0.06, 2.52);
  finShape.lineTo(0.05, 1.15);
  finShape.lineTo(0.18, 0.85);
  finShape.closePath();

  const finGeo = track(
    new THREE.ExtrudeGeometry(finShape, {
      depth: 0.12,
      bevelEnabled: true,
      bevelThickness: 0.018,
      bevelSize: 0.018,
      bevelSegments: 2,
    })
  );
  finGeo.translate(0, 0, -0.06);

  const pylonFluteGeo = track(new THREE.BoxGeometry(0.055, 1.85, 0.055));
  for (let p = 0; p < 3; p++) {
    const ang = (p * Math.PI * 2) / 3 + Math.PI / 6;
    const fin = new THREE.Mesh(finGeo, monumentWhiteMat);
    fin.rotation.y = ang;
    fin.position.y = 0.38;
    monumentGroup.add(fin);

    // Warm vertical architectural uplight fluting strip along each pylon's inner spine
    const flute = new THREE.Mesh(pylonFluteGeo, warmEmissiveMat);
    flute.rotation.y = ang;
    flute.position.set(Math.cos(ang) * 0.22, 1.38, -Math.sin(ang) * 0.22);
    monumentGroup.add(flute);
  }

  // Upper bronze/gold unifying crown ring & apex spire
  const obeliskCollar = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.24, 0.28, 0.14, 12)),
    bronzeStatueMat
  );
  obeliskCollar.position.y = 2.48;
  monumentGroup.add(obeliskCollar);

  const obeliskSpire = new THREE.Mesh(
    track(new THREE.ConeGeometry(0.16, 0.36, 6)),
    monumentWhiteMat
  );
  obeliskSpire.position.y = 2.98;
  monumentGroup.add(obeliskSpire);

  // Central Pedestal & Heroic Bronze Statue of President Ramon Magsaysay
  const statuePedestal = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.16, 0.2, 0.32, 8)),
    monumentWhiteMat
  );
  statuePedestal.position.y = 0.54;
  monumentGroup.add(statuePedestal);

  const statueTorso = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.075, 0.09, 0.26, 8)),
    bronzeStatueMat
  );
  statueTorso.position.y = 0.83;
  monumentGroup.add(statueTorso);

  const statueShoulders = new THREE.Mesh(
    track(new THREE.BoxGeometry(0.2, 0.09, 0.1)),
    bronzeStatueMat
  );
  statueShoulders.position.y = 0.9;
  monumentGroup.add(statueShoulders);

  const statueHead = new THREE.Mesh(
    track(new THREE.SphereGeometry(0.052, 8, 8)),
    bronzeStatueMat
  );
  statueHead.position.y = 1.01;
  monumentGroup.add(statueHead);

  // Architectural plaza uplights & curved park benches around the outer plaza ring
  for (let b = 0; b < 6; b++) {
    const ang = (b * Math.PI) / 3;
    const uplight = new THREE.Mesh(
      track(new THREE.BoxGeometry(0.14, 0.08, 0.14)),
      warmEmissiveMat
    );
    uplight.position.set(Math.cos(ang) * 0.72, 0.42, Math.sin(ang) * 0.72);
    monumentGroup.add(uplight);

    const bench = new THREE.Mesh(boxUnitGeo, woodCounterMat);
    bench.scale.set(0.62, 0.09, 0.18);
    bench.position.set(Math.cos(ang + 0.52) * 2.95, 0.09, Math.sin(ang + 0.52) * 2.95);
    bench.rotation.y = -(ang + 0.52) + Math.PI * 0.5;
    monumentGroup.add(bench);
  }

  monumentGroup.traverse((child) => {
    if (child instanceof THREE.Mesh) {
      child.castShadow = !isSoftwareGl;
      child.receiveShadow = !isSoftwareGl;
    }
  });
  registerGrounded(monumentGroup, monumentXZ.x, monumentXZ.z, 0.068);

  // Paved radial park walkways connecting Durian Market, Tourism Gate, Monument, Amphitheater & Promenade
  const addParkWalkway = (
    x1: number,
    z1: number,
    x2: number,
    z2: number,
    width: number
  ) => {
    const dist = Math.hypot(x2 - x1, z2 - z1);
    const steps = Math.max(1, Math.ceil(dist / 2.6));
    const rotY = Math.atan2(-(z2 - z1), x2 - x1);
    const segLen = dist / steps + 0.08;
    const perpX = -(z2 - z1) / (dist + 1e-6);
    const perpZ = (x2 - x1) / (dist + 1e-6);
    for (let s = 0; s < steps; s++) {
      const f = (s + 0.5) / steps;
      const sx = x1 + (x2 - x1) * f;
      const sz = z1 + (z2 - z1) * f;
      const slab = new THREE.Mesh(boxUnitGeo, promenadeConcreteMat);
      slab.scale.set(segLen, 0.04, width);
      slab.rotation.y = rotY;
      slab.receiveShadow = !isSoftwareGl;
      registerGrounded(slab, sx, sz, 0.078);

      // Warm low-profile park walkway bollard lamp along alternating walkway edges
      const sideSign = s % 2 === 0 ? 1 : -1;
      const bx = sx + perpX * (width * 0.5 + 0.16) * sideSign;
      const bz = sz + perpZ * (width * 0.5 + 0.16) * sideSign;
      const bGrp = new THREE.Group();
      const bPost = new THREE.Mesh(postCylGeo, steelFrameMat);
      bPost.scale.set(0.65, 0.26, 0.65);
      bPost.position.y = 0.02;
      bGrp.add(bPost);
      const bCap = new THREE.Mesh(bulbSphereGeo, warmEmissiveMat);
      bCap.scale.setScalar(0.95);
      bCap.position.y = 0.31;
      bGrp.add(bCap);
      registerGrounded(bGrp, bx, bz, 0.078);
    }
  };

  addParkWalkway(136.0, -13.1, monumentXZ.x, monumentXZ.z, 0.68); // Durian Market -> Monument
  addParkWalkway(138.3, -20.2, monumentXZ.x, monumentXZ.z, 0.58); // Leon Garcia St -> Monument
  addParkWalkway(monumentXZ.x, monumentXZ.z, 141.8, -6.8, 0.68); // Monument -> Amphitheater & Skating Rink
  addParkWalkway(monumentXZ.x, monumentXZ.z, 150.4, -16.5, 0.68); // Monument -> Seaside Esplanade
  addParkWalkway(monumentXZ.x, monumentXZ.z, 149.6, -27.2, 0.62); // Monument -> Sta. Ana Port North Gate
  addParkWalkway(monumentXZ.x, monumentXZ.z, 147.2, -20.5, 0.52); // Monument -> Kadayawan Cultural Village

  // =========================================================================
  // 4. KADAYAWAN CULTURAL VILLAGE OF DAVAO'S 11 ETHNOLINGUISTIC TRIBES
  //    11 Authentic Composite Stilt, Bamboo, Sawali & Nipa Houses + Torogan
  // =========================================================================
  // Carved timber Kadayawan Village Gateway Arch at (145.6, -18.8)
  const kvGate = new THREE.Group();
  kvGate.rotation.y = -0.35;
  for (const side of [-0.52, 0.52]) {
    const gPost = new THREE.Mesh(postCylGeo, woodCounterMat);
    gPost.scale.set(1.8, 0.62, 1.8);
    gPost.position.set(side, 0, 0);
    kvGate.add(gPost);
  }
  const gHeader = new THREE.Mesh(boxUnitGeo, bambooPoleMat);
  gHeader.scale.set(1.36, 0.12, 0.14);
  gHeader.position.set(0, 0.58, 0);
  kvGate.add(gHeader);
  const gRoof = new THREE.Mesh(
    track(new THREE.ConeGeometry(0.88, 0.28, 4)),
    nipaThatchMat
  );
  gRoof.rotation.y = Math.PI * 0.25;
  gRoof.scale.set(1.2, 1, 0.45);
  gRoof.position.set(0, 0.78, 0);
  kvGate.add(gRoof);
  registerGrounded(kvGate, 145.5, -18.6, 0.062);

  // Steeply pitched traditional Lumad/Moro thatched gable roof geometry
  const tribalGableShape = new THREE.Shape();
  tribalGableShape.moveTo(-0.58, 0);
  tribalGableShape.lineTo(0.58, 0);
  tribalGableShape.lineTo(0, 0.56);
  tribalGableShape.closePath();
  const tribalGableGeo = track(
    new THREE.ExtrudeGeometry(tribalGableShape, {
      depth: 1.0,
      bevelEnabled: false,
    })
  );
  tribalGableGeo.translate(0, 0, -0.5);

  const tribalHouseSpecs: Array<{
    x: number;
    z: number;
    rotY: number;
    w: number;
    d: number;
    stiltH: number;
    isTorogan?: boolean;
    highPitch?: boolean;
  }> = [
    // Highland Lumad cluster (Ata, Matigsalug, Obu-Manuvu, Bagobo-Klata, Bagobo-Tagabawa, Bantawan)
    { x: 146.4, z: -24.4, rotY: 0.45, w: 0.78, d: 0.92, stiltH: 0.28, highPitch: true },
    { x: 148.1, z: -24.8, rotY: -0.35, w: 0.82, d: 0.96, stiltH: 0.32, highPitch: true },
    { x: 148.8, z: -22.6, rotY: 1.55, w: 0.86, d: 1.02, stiltH: 0.26 },
    { x: 146.8, z: -22.1, rotY: 0.15, w: 0.76, d: 0.88, stiltH: 0.3, highPitch: true },
    { x: 148.7, z: -20.3, rotY: 1.62, w: 0.84, d: 0.98, stiltH: 0.25 },
    { x: 146.9, z: -19.8, rotY: -0.2, w: 0.92, d: 0.92, stiltH: 0.22 },
    // Moro & Coastal cluster (Maranao Torogan, Maguindanaon, Iranun, Kagan, Tausug/Sama)
    { x: 147.6, z: -17.3, rotY: 1.58, w: 1.18, d: 1.48, stiltH: 0.28, isTorogan: true },
    { x: 148.7, z: -15.1, rotY: 1.72, w: 0.92, d: 1.12, stiltH: 0.24, highPitch: true },
    { x: 146.8, z: -14.5, rotY: 0.12, w: 0.84, d: 1.0, stiltH: 0.26 },
    { x: 148.6, z: -12.9, rotY: 1.85, w: 0.86, d: 1.04, stiltH: 0.28 },
    { x: 146.9, z: -12.1, rotY: -0.45, w: 0.82, d: 0.96, stiltH: 0.32, highPitch: true },
  ];

  for (let idx = 0; idx < tribalHouseSpecs.length; idx++) {
    const hSpec = tribalHouseSpecs[idx];
    const hGroup = new THREE.Group();
    hGroup.rotation.y = hSpec.rotY;

    // 1. Hardwood/bamboo stilts grounded beneath floor deck
    for (const sx of [-hSpec.w * 0.42, hSpec.w * 0.42]) {
      for (const sz of [-hSpec.d * 0.42, 0, hSpec.d * 0.42]) {
        const stilt = new THREE.Mesh(postCylGeo, hSpec.isTorogan ? woodCounterMat : bambooPoleMat);
        stilt.scale.set(hSpec.isTorogan ? 1.55 : 1.05, hSpec.stiltH + 0.06, hSpec.isTorogan ? 1.55 : 1.05);
        stilt.position.set(sx, -0.04, sz);
        hGroup.add(stilt);
      }
    }

    // 2. Raised bamboo/timber floor platform + front porch
    const deck = new THREE.Mesh(boxUnitGeo, woodCounterMat);
    deck.scale.set(hSpec.w + 0.1, 0.045, hSpec.d + 0.18);
    deck.position.set(0, hSpec.stiltH, 0.04);
    hGroup.add(deck);

    // 3. Slanted bamboo entry ladder at the front porch
    const ladder = new THREE.Mesh(boxUnitGeo, bambooPoleMat);
    ladder.scale.set(0.16, hSpec.stiltH * 1.25, 0.04);
    ladder.position.set(0, hSpec.stiltH * 0.5, hSpec.d * 0.56);
    ladder.rotation.x = -0.46;
    hGroup.add(ladder);

    // 4. Woven sawali / carved timber house walls
    const wallH = hSpec.isTorogan ? 0.38 : 0.3;
    const body = new THREE.Mesh(boxUnitGeo, sawaliWallMat);
    body.scale.set(hSpec.w, wallH, hSpec.d);
    body.position.set(0, hSpec.stiltH + wallH * 0.5 + 0.02, 0);
    hGroup.add(body);

    // Maranao Torogan flared carved Panolong wing-beams jutting from floor corners!
    if (hSpec.isTorogan) {
      for (const px of [-hSpec.w * 0.46, hSpec.w * 0.46]) {
        for (const pz of [-hSpec.d * 0.56, hSpec.d * 0.56]) {
          const panolong = new THREE.Mesh(boxUnitGeo, imperialGoldRoofMat);
          panolong.scale.set(0.07, 0.11, 0.28);
          panolong.position.set(px, hSpec.stiltH + 0.04, pz);
          panolong.rotation.x = pz > 0 ? -0.28 : 0.28;
          hGroup.add(panolong);
        }
      }
    }

    // 5. Steeply pitched Nipa/Cogon thatched gable roof + crossed bamboo ridge horns
    const roof = new THREE.Mesh(
      tribalGableGeo,
      idx % 2 === 0 ? nipaThatchMat : nipaDarkThatchMat
    );
    const pitchScale = hSpec.isTorogan ? 1.35 : hSpec.highPitch ? 1.18 : 0.95;
    roof.scale.set(hSpec.w * 1.18, pitchScale, hSpec.d * 1.22);
    roof.position.set(0, hSpec.stiltH + wallH + 0.01, 0);
    hGroup.add(roof);

    // Crossed rooftop ridge finials (traditional Lumad/Maranao gable ornament)
    for (const endZ of [-hSpec.d * 0.58, hSpec.d * 0.58]) {
      for (const tilt of [-0.55, 0.55]) {
        const horn = new THREE.Mesh(postCylGeo, bambooPoleMat);
        horn.scale.set(0.55, 0.24, 0.55);
        horn.position.set(0, hSpec.stiltH + wallH + 0.52 * pitchScale, endZ);
        horn.rotation.z = tilt;
        hGroup.add(horn);
      }
    }

    // Warm tribal porch lantern
    const porchGlow = new THREE.Mesh(bulbSphereGeo, warmEmissiveMat);
    porchGlow.position.set(0, hSpec.stiltH + wallH * 0.65, hSpec.d * 0.52);
    hGroup.add(porchGlow);

    hGroup.traverse((child) => {
      if (child instanceof THREE.Mesh) {
        child.castShadow = !isSoftwareGl;
        child.receiveShadow = !isSoftwareGl;
      }
    });
    registerGrounded(hGroup, hSpec.x, hSpec.z, 0.062);
  }

  // =========================================================================
  // 5. OPEN-AIR AMPHITHEATER, SKATING RINK & ACOUSTIC STAGE CANOPY
  //    Exact southern Magsaysay Park arena at (141.8, -6.4)
  // =========================================================================
  const amphiGroup = new THREE.Group();
  // Face stage SE -> seating bowl opens NW toward the Monument Plaza
  amphiGroup.rotation.y = 0.65;

  // Circular terrazzo skating & festival rink
  const rinkFloor = new THREE.Mesh(
    track(new THREE.CylinderGeometry(2.15, 2.2, 0.05, 28)),
    plazaLightStoneMat
  );
  rinkFloor.position.y = 0.025;
  amphiGroup.add(rinkFloor);

  const rinkCenterInlay = new THREE.Mesh(
    track(new THREE.RingGeometry(1.45, 1.62, 28)),
    plazaTerracottaMat
  );
  rinkCenterInlay.rotation.x = -Math.PI * 0.5;
  rinkCenterInlay.position.y = 0.058;
  amphiGroup.add(rinkCenterInlay);

  // 5-tier stepped semi-circular concrete amphitheater bleachers around the northern/western arc
  for (let tier = 0; tier < 5; tier++) {
    const innerR = 2.22 + tier * 0.28;
    const outerR = innerR + 0.29;
    const tierH = 0.1 + tier * 0.095;
    const arcGeo = track(
      new THREE.CylinderGeometry(outerR, outerR, tierH, 22, 1, false, Math.PI * 0.62, Math.PI * 1.16)
    );
    const tierMesh = new THREE.Mesh(arcGeo, promenadeConcreteMat);
    tierMesh.position.y = tierH * 0.5;
    amphiGroup.add(tierMesh);
  }

  // Raised Stage Deck + Sculpted White Acoustic Vaulted Stage Shell on the SE side
  const stageDeck = new THREE.Mesh(
    track(new THREE.CylinderGeometry(1.35, 1.42, 0.18, 16, 1, false, -Math.PI * 0.38, Math.PI * 0.76)),
    woodCounterMat
  );
  stageDeck.position.set(1.25, 0.09, 0);
  amphiGroup.add(stageDeck);

  const stageShell = new THREE.Mesh(
    track(
      new THREE.SphereGeometry(
        1.48,
        18,
        12,
        -Math.PI * 0.42,
        Math.PI * 0.84,
        0,
        Math.PI * 0.52
      )
    ),
    monumentWhiteMat
  );
  stageShell.scale.set(0.82, 0.86, 1.15);
  stageShell.position.set(1.55, 0.14, 0);
  amphiGroup.add(stageShell);

  const stageArchRib = new THREE.Mesh(
    track(new THREE.TorusGeometry(1.52, 0.065, 8, 20, Math.PI)),
    steelFrameMat
  );
  stageArchRib.rotation.y = Math.PI * 0.5;
  stageArchRib.position.set(1.12, 0.16, 0);
  amphiGroup.add(stageArchRib);

  const stageLightBar = new THREE.Mesh(boxUnitGeo, warmEmissiveMat);
  stageLightBar.scale.set(0.1, 0.08, 1.6);
  stageLightBar.position.set(1.15, 1.18, 0);
  amphiGroup.add(stageLightBar);

  amphiGroup.traverse((child) => {
    if (child instanceof THREE.Mesh) {
      child.castShadow = !isSoftwareGl;
      child.receiveShadow = !isSoftwareGl;
    }
  });
  registerGrounded(amphiGroup, 141.8, -6.4, 0.068);

  // =========================================================================
  // 6. MAGSAYSAY PARK SEASIDE ESPLANADE, GAZEBOS & WATERFRONT BALUSTRADE
  //    Links Sta. Ana Port (-28.8) along the Davao Gulf coast to (-7.5)
  // =========================================================================
  const seaWallPts: Array<[number, number]> = [
    [150.6, -28.8],
    [151.1, -22.5],
    [151.2, -16.0],
    [150.9, -11.8],
    [148.3, -7.4],
  ];
  for (let i = 0; i < seaWallPts.length - 1; i++) {
    const [x1, z1] = seaWallPts[i];
    const [x2, z2] = seaWallPts[i + 1];
    const segLen = Math.hypot(x2 - x1, z2 - z1);
    const rotY = Math.atan2(-(z2 - z1), x2 - x1);
    const mx = (x1 + x2) * 0.5;
    const mz = (z1 + z2) * 0.5;

    const esplanadeSeg = new THREE.Group();
    esplanadeSeg.rotation.y = rotY;

    const walkDeck = new THREE.Mesh(boxUnitGeo, promenadeConcreteMat);
    walkDeck.scale.set(segLen + 0.25, 0.12, 1.42);
    walkDeck.position.set(0, 0.04, 0);
    esplanadeSeg.add(walkDeck);

    // Warm tropical hardwood boardwalk inlay along the seaward viewing edge
    const timberInlay = new THREE.Mesh(
      boxUnitGeo,
      track(
        new THREE.MeshStandardMaterial({
          color: 0x8b5a36,
          roughness: 0.78,
          metalness: 0.04,
        })
      )
    );
    timberInlay.scale.set(segLen + 0.18, 0.03, 0.56);
    timberInlay.position.set(0, 0.095, 0.24);
    esplanadeSeg.add(timberInlay);

    const railTop = new THREE.Mesh(boxUnitGeo, monumentWhiteMat);
    railTop.scale.set(segLen + 0.2, 0.05, 0.08);
    railTop.position.set(0, 0.24, 0.62);
    esplanadeSeg.add(railTop);

    const postSteps = Math.max(2, Math.floor(segLen / 1.1));
    for (let p = 0; p <= postSteps; p++) {
      const px = -segLen * 0.5 + (p / postSteps) * segLen;
      const bollard = new THREE.Mesh(boxUnitGeo, monumentWhiteMat);
      bollard.scale.set(0.09, 0.22, 0.09);
      bollard.position.set(px, 0.14, 0.62);
      esplanadeSeg.add(bollard);

      if (p % 2 === 0 && p < postSteps) {
        const lampPole = new THREE.Mesh(postCylGeo, steelFrameMat);
        lampPole.scale.set(0.85, 0.76, 0.85);
        lampPole.position.set(px, 0.08, -0.52);
        esplanadeSeg.add(lampPole);

        const globe = new THREE.Mesh(bulbSphereGeo, warmEmissiveMat);
        globe.scale.setScalar(1.65);
        globe.position.set(px, 0.86, -0.52);
        esplanadeSeg.add(globe);

        // Timber coastal bench facing Samal Island
        const benchSeat = new THREE.Mesh(boxUnitGeo, monumentWhiteMat);
        benchSeat.scale.set(0.42, 0.06, 0.16);
        benchSeat.position.set(px + 0.45, 0.14, -0.34);
        esplanadeSeg.add(benchSeat);
      }
    }

    // Festoon warm string-light bulbs draped between esplanade lamp posts
    for (let fb = 0; fb < postSteps * 2; fb++) {
      const t = (fb + 0.5) / (postSteps * 2);
      const fx = -segLen * 0.5 + t * segLen;
      const sag = Math.sin(t * Math.PI * postSteps) * 0.09;
      const festoonBulb = new THREE.Mesh(bulbSphereGeo, warmEmissiveMat);
      festoonBulb.scale.setScalar(0.75);
      festoonBulb.position.set(fx, 0.8 - Math.abs(sag), -0.52);
      esplanadeSeg.add(festoonBulb);
    }

    registerGrounded(esplanadeSeg, mx, mz, 0.068);
  }

  // Shaded Waterfront Patio Umbrella & Table Clusters along Magsaysay Esplanade Lawn
  const umbrellaTerracottaMat = track(
    new THREE.MeshStandardMaterial({ color: 0xc85636, roughness: 0.72, metalness: 0.04 })
  );
  const umbrellaCreamMat = track(
    new THREE.MeshStandardMaterial({ color: 0xf7efe0, roughness: 0.74, metalness: 0.04 })
  );
  const esplanadeUmbrellaCanopyGeo = track(new THREE.ConeGeometry(0.46, 0.18, 8));
  const esplanadeTableTopGeo = track(new THREE.CylinderGeometry(0.24, 0.24, 0.04, 8));
  const esplanadeUmbrellaSpots: Array<[number, number, boolean]> = [
    [149.4, -26.2, true],
    [149.8, -20.8, false],
    [149.9, -18.4, true],
    [149.6, -15.4, false],
    [148.9, -10.2, true],
  ];
  for (const [ux, uz, isWarm] of esplanadeUmbrellaSpots) {
    const uGrp = new THREE.Group();
    const pole = new THREE.Mesh(postCylGeo, steelFrameMat);
    pole.scale.set(0.65, 0.58, 0.65);
    pole.position.y = 0.04;
    uGrp.add(pole);

    const tbl = new THREE.Mesh(esplanadeTableTopGeo, monumentWhiteMat);
    tbl.position.y = 0.24;
    uGrp.add(tbl);

    const canopy = new THREE.Mesh(
      esplanadeUmbrellaCanopyGeo,
      isWarm ? umbrellaTerracottaMat : umbrellaCreamMat
    );
    canopy.position.y = 0.64;
    uGrp.add(canopy);

    const underLantern = new THREE.Mesh(bulbSphereGeo, warmEmissiveMat);
    underLantern.scale.setScalar(0.85);
    underLantern.position.y = 0.54;
    uGrp.add(underLantern);

    registerGrounded(uGrp, ux, uz, 0.068);
  }

  // Two shaded octagonal Seaside Viewing Gazebos overlooking Samal Island
  for (const [gx, gz] of [
    [150.3, -23.8],
    [150.4, -13.6],
  ] as Array<[number, number]>) {
    const gazebo = new THREE.Group();
    const gBase = new THREE.Mesh(
      track(new THREE.CylinderGeometry(0.95, 1.02, 0.12, 8)),
      plazaLightStoneMat
    );
    gBase.position.y = 0.06;
    gazebo.add(gBase);

    for (let c = 0; c < 6; c++) {
      const a = (c * Math.PI) / 3;
      const col = new THREE.Mesh(postCylGeo, monumentWhiteMat);
      col.scale.set(1.25, 0.56, 1.25);
      col.position.set(Math.cos(a) * 0.78, 0.1, Math.sin(a) * 0.78);
      gazebo.add(col);
    }

    const gRoofLower = new THREE.Mesh(
      track(new THREE.ConeGeometry(1.12, 0.28, 8)),
      marketAwningTerracottaMat
    );
    gRoofLower.position.y = 0.78;
    gazebo.add(gRoofLower);

    const gRoofCupola = new THREE.Mesh(
      track(new THREE.ConeGeometry(0.52, 0.24, 8)),
      marketRoofGreenMat
    );
    gRoofCupola.position.y = 0.98;
    gazebo.add(gRoofCupola);

    const gLight = new THREE.Mesh(bulbSphereGeo, warmEmissiveMat);
    gLight.scale.setScalar(1.4);
    gLight.position.y = 0.62;
    gazebo.add(gLight);

    gazebo.traverse((child) => {
      if (child instanceof THREE.Mesh) {
        child.castShadow = !isSoftwareGl;
        child.receiveShadow = !isSoftwareGl;
      }
    });
    registerGrounded(gazebo, gx, gz, 0.068);
  }

  // Soft radial warm ground light-pool decals under Monument, Chinatown Arch, Durian Market & Esplanade
  const parkGlowTex = (() => {
    if (typeof document === 'undefined') {
      const data = new Uint8Array([255, 208, 128, 220]);
      const dt = new THREE.DataTexture(data, 1, 1);
      dt.needsUpdate = true;
      return track(dt);
    }
    const c = document.createElement('canvas');
    c.width = 64;
    c.height = 64;
    const ctx = c.getContext('2d')!;
    const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 31);
    g.addColorStop(0, 'rgba(255, 214, 138, 0.92)');
    g.addColorStop(0.42, 'rgba(255, 184, 92, 0.44)');
    g.addColorStop(0.78, 'rgba(255, 152, 64, 0.12)');
    g.addColorStop(1, 'rgba(255, 140, 52, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return track(tex);
  })();

  const parkGlowPoolMat = track(
    new THREE.MeshBasicMaterial({
      map: parkGlowTex,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    })
  );
  const parkGlowCircleGeo = track(new THREE.CircleGeometry(1, 16));
  parkGlowCircleGeo.rotateX(-Math.PI * 0.5);

  const parkGlowSpots: Array<[number, number, number]> = [
    [monumentXZ.x, monumentXZ.z, 4.4], // Ramon Magsaysay Monument plaza uplight pool (143.4, -16.2)
    [131.18, -13.42, 3.5], // Chinatown Unity Arch warm lantern spill
    [135.3, -13.0, 3.8], // Durian Market dining strip warm glow
    [147.5, -18.5, 3.8], // Kadayawan Cultural Village courtyard
    [141.8, -6.4, 3.6], // Amphitheater stage & skating rink apron
    [150.3, -23.8, 2.8], // North Seaside Gazebo
    [150.8, -18.6, 2.9], // Central Seaside Esplanade boardwalk
    [150.4, -13.6, 2.8], // South Seaside Gazebo
  ];
  const parkGlowMeshes: THREE.Mesh[] = [];
  for (const [px, pz, rad] of parkGlowSpots) {
    const gm = new THREE.Mesh(parkGlowCircleGeo, parkGlowPoolMat);
    gm.scale.set(rad, 1, rad);
    gm.renderOrder = 6;
    gm.visible = false;
    parkGlowMeshes.push(gm);
    registerGrounded(gm, px, pz, 0.095);
  }

  const updateExaggeration = (exaggeration: number) => {
    for (let i = 0; i < anchoredNodes.length; i++) {
      const n = anchoredNodes[i];
      n.obj.position.y = sampleRenderedTerrainWorldY(n.x, n.z, exaggeration) + n.yOffset;
    }
  };

  const updateNightLighting = (nightStrength: number) => {
    warmEmissiveMat.emissiveIntensity = 0.24 + nightStrength * 3.35;
    lanternRedEmissiveMat.emissiveIntensity = 0.34 + nightStrength * 3.1;
    const showPools = nightStrength > 0.02;
    parkGlowPoolMat.opacity = nightStrength * 0.58;
    for (let i = 0; i < parkGlowMeshes.length; i++) {
      parkGlowMeshes[i].visible = showPools;
    }
  };

  const setVisible = (buildingsVisible: boolean) => {
    group.visible = buildingsVisible;
  };

  const dispose = () => {
    for (const d of disposables) d.dispose();
  };

  return {
    group,
    updateExaggeration,
    updateNightLighting,
    setVisible,
    dispose,
  };
}
