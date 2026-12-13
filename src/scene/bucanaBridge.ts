import * as THREE from 'three';
import { sampleRenderedTerrainWorldY } from './davaoGeo';
import { BUCANA_BRIDGE_SPAN } from './hydrologyAndCoast';
import { enableCsmCascadeLayers } from './hardwareRenderingPipeline';

/**
 * Three main extradosed pylons positioned symmetrically across the 323m-wide
 * Davao River mouth water channel (s = [-14.5 .. +17.8] in world units, 1u = 10m),
 * spaced 9.8u (98m) apart so all 3 twin-blade towers stand in the river mouth
 * exactly matching real photographs of the China-Aid Bucana (Davao River) Bridge.
 */
export const BUCANA_RIVER_PYLON_OFFSETS_S = [-9.85, 1.65, 13.15] as const;

/** Real DPWH pylon height above bridge deck: 19.5 meters = 1.95 world units */
export const BUCANA_PYLON_HEIGHT_ABOVE_DECK_UNITS = 1.95;

/** Nominal bridge deck surface world Y across the river mouth (~15.2m clearance above water) */
export const BUCANA_MAIN_DECK_BASE_Y = 1.52;

const SPAN_DX = BUCANA_BRIDGE_SPAN.x2 - BUCANA_BRIDGE_SPAN.x1;
const SPAN_DZ = BUCANA_BRIDGE_SPAN.z2 - BUCANA_BRIDGE_SPAN.z1;
const SPAN_LEN = BUCANA_BRIDGE_SPAN.spanUnits;
const UX = SPAN_DX / SPAN_LEN;
const UZ = SPAN_DZ / SPAN_LEN;

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

export interface BucanaBridgeProfileSample {
  /** Signed coordinate along bridge centerline relative to BUCANA_BRIDGE_SPAN center (-23.52 .. +23.52 on main span) */
  sAlong: number;
  /** Perpendicular distance (world units) from bridge centerline */
  perpDist: number;
  /** True when inside the custom-modeled main extradosed bridge superstructure */
  onMainSpan: boolean;
  /** [0..1] blend weight from ground-level coastal boulevard up onto the elevated bridge deck */
  bridgeBlend: number;
  /** Target roadway surface world Y */
  deckY: number;
}

/**
 * Computes the continuous roadway profile across the Bucana Extradosed Bridge and its
 * SW (Ecoland/Kabacan) and NE (Bucana) approach embankments so road meshes and vehicles
 * transition smoothly with zero steps or floating gaps.
 */
export function sampleBucanaBridgeProfile(
  x: number,
  z: number,
  exaggeration: number
): BucanaBridgeProfileSample {
  const relX = x - BUCANA_BRIDGE_SPAN.cx;
  const relZ = z - BUCANA_BRIDGE_SPAN.cz;
  const sAlong = relX * UX + relZ * UZ;
  const perpDist = Math.abs(-relX * UZ + relZ * UX);

  const halfMain = SPAN_LEN * 0.5; // 23.52u (235.2m)
  const approachRampLen = 28.0; // 280m smooth approach ramp on each bank

  if (perpDist > 6.5 || Math.abs(sAlong) > halfMain + approachRampLen) {
    const terrY = sampleRenderedTerrainWorldY(x, z, exaggeration);
    return {
      sAlong,
      perpDist,
      onMainSpan: false,
      bridgeBlend: 0,
      deckY: Math.max(0.24, terrY + 0.16),
    };
  }

  // Gentle parabolic navigation camber across the main river mouth (+0.16u = +1.6m at center pylon)
  const normS = Math.min(1, Math.abs(sAlong - 1.65) / (halfMain + 4.0));
  const mainSpanDeckY = BUCANA_MAIN_DECK_BASE_Y + (1 - normS * normS) * 0.16;

  const terrY = sampleRenderedTerrainWorldY(x, z, exaggeration);
  const atGradeY = Math.max(0.24, terrY + 0.16);

  let bridgeBlend = 1.0;
  if (Math.abs(sAlong) > halfMain) {
    bridgeBlend = 1 - smoothstep(halfMain, halfMain + approachRampLen, Math.abs(sAlong));
  }
  const latFade = 1 - smoothstep(2.4, 6.2, perpDist);
  bridgeBlend *= latFade;

  const deckY = atGradeY * (1 - bridgeBlend) + mainSpanDeckY * bridgeBlend;

  return {
    sAlong,
    perpDist,
    onMainSpan: Math.abs(sAlong) <= halfMain + 0.4 && perpDist <= 2.2,
    bridgeBlend,
    deckY,
  };
}

export interface BucanaBridgeSystem {
  group: THREE.Group;
  updateExaggeration: (exaggeration: number) => void;
  updateNightLighting: (nightStrength: number) => void;
  setVisible: (visible: boolean) => void;
  dispose: () => void;
}

function createBridgeRoadwayTexture(): THREE.CanvasTexture {
  const w = 256;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    // 4-lane asphalt deck + outer pedestrian walkways
    ctx.fillStyle = '#252a33';
    ctx.fillRect(0, 0, w, h);

    // Outer concrete pedestrian sidewalks (left & right 11%)
    ctx.fillStyle = '#c8c4bc';
    ctx.fillRect(0, 0, w * 0.11, h);
    ctx.fillRect(w * 0.89, 0, w * 0.11, h);

    // Crisp white shoulder lines
    ctx.fillStyle = '#eef3f8';
    ctx.fillRect(w * 0.13, 0, 3, h);
    ctx.fillRect(w * 0.87 - 3, 0, 3, h);

    // Double yellow center median divider
    ctx.fillStyle = '#eab543';
    ctx.fillRect(w * 0.49 - 2, 0, 2.5, h);
    ctx.fillRect(w * 0.51, 0, 2.5, h);

    // Dashed white lane dividers (2 lanes each direction)
    ctx.strokeStyle = 'rgba(238, 244, 250, 0.88)';
    ctx.lineWidth = 2.5;
    ctx.setLineDash([22, 20]);
    for (const xFrac of [0.31, 0.69]) {
      ctx.beginPath();
      ctx.moveTo(w * xFrac, 0);
      ctx.lineTo(w * xFrac, h);
      ctx.stroke();
    }
    ctx.setLineDash([]);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.repeat.set(16, 1);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Builds the 3D Bucana Extradosed Bridge spanning the Davao River mouth:
 * - 3 accurately proportioned twin-blade concrete extradosed pylons (19.5m above deck)
 *   positioned across the river mouth on oblong waterline pile-cap caissons
 * - Continuous prestressed white concrete box-girder deck with variable-depth haunches
 * - Double-plane low-angle extradosed stay cables (6 per side on each twin blade)
 * - Authentic dusk/night architectural lighting: illuminated white box-girder fascia,
 *   magenta-pink continuous deck edge LED strip, violet-magenta pylon crown strips, and span streetlamps
 */
export function createBucanaExtradosedBridge(
  initialExaggeration: number,
  isSoftwareGl: boolean
): BucanaBridgeSystem {
  const group = new THREE.Group();
  group.name = 'bucana-extradosed-bridge';
  group.position.set(BUCANA_BRIDGE_SPAN.cx, 0, BUCANA_BRIDGE_SPAN.cz);
  group.rotation.y = BUCANA_BRIDGE_SPAN.rotY;

  const disposables: Array<{ dispose: () => void }> = [];
  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  const deckTex = track(createBridgeRoadwayTexture());
  const deckTopMat = track(
    new THREE.MeshStandardMaterial({
      map: deckTex,
      color: 0xffffff,
      roughness: 0.82,
      metalness: 0.06,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    })
  );

  // Illuminated white concrete box-girder fascia & pylon upper shafts
  const whiteBoxGirderMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xf1f4f8,
      emissive: new THREE.Color(0xfff4e4),
      emissiveIntensity: 0.04,
      roughness: 0.46,
      metalness: 0.12,
    })
  );

  const pylonConcreteMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xebeff5,
      emissive: new THREE.Color(0xdbe4f3),
      emissiveIntensity: 0.03,
      roughness: 0.48,
      metalness: 0.14,
    })
  );

  const subPierConcreteMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xb9bfc7,
      roughness: 0.82,
      metalness: 0.06,
    })
  );

  const caissonConcreteMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x8f969e,
      roughness: 0.88,
      metalness: 0.04,
    })
  );

  // Signature magenta/pink continuous LED strip along the upper edge of the deck fascia
  const magentaDeckLedMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xd8dee6,
      emissive: new THREE.Color(0xf038c4),
      emissiveIntensity: 0,
      roughness: 0.34,
      metalness: 0.14,
    })
  );

  // Signature violet/purple vertical architectural LED accent strips on the 3 river-mouth pylons
  const violetPylonLedMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xd2d8e2,
      emissive: new THREE.Color(0x7c2cff),
      emissiveIntensity: 0,
      roughness: 0.32,
      metalness: 0.16,
    })
  );

  const stayCableMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xf2f6fb,
      emissive: new THREE.Color(0xdce8ff),
      emissiveIntensity: 0.02,
      roughness: 0.18,
      metalness: 0.85,
      envMapIntensity: 1.56,
    })
  );

  const lampPoleMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x7c8794,
      roughness: 0.38,
      metalness: 0.68,
    })
  );

  const spanLuminaireMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xfff7e2,
      emissive: new THREE.Color(0xffe29a),
      emissiveIntensity: 0.15,
      roughness: 0.2,
      metalness: 0.08,
    })
  );

  const halfSpan = SPAN_LEN * 0.5 + 0.5; // 24.02u
  const deckWidth = 2.22; // 22.24m real DPWH 4-lane + pedestrian sidewalks width
  const halfW = deckWidth * 0.5;

  const deckSurfaceAtS = (s: number): number => {
    const normS = Math.min(1, Math.abs(s - 1.65) / (SPAN_LEN * 0.5 + 4.0));
    return BUCANA_MAIN_DECK_BASE_Y + (1 - normS * normS) * 0.16;
  };

  // Variable box-girder depth: 0.48u haunched over the 3 main piers, 0.27u sleek mid-span
  const girderDepthAtS = (s: number): number => {
    let haunch = 0;
    for (const ps of BUCANA_RIVER_PYLON_OFFSETS_S) {
      const d = Math.abs(s - ps);
      haunch = Math.max(haunch, Math.exp(-(d * d) / (2.6 * 2.6)));
    }
    return 0.27 + haunch * 0.21;
  };

  // 1. Continuous Cambered Roadway Surface & Haunched White Prestressed Box-Girder Superstructure
  const SEGS = 48;
  const topPos: number[] = [];
  const topUv: number[] = [];
  const topIdx: number[] = [];

  const boxPos: number[] = [];
  const boxIdx: number[] = [];

  for (let i = 0; i <= SEGS; i++) {
    const f = i / SEGS;
    const s = -halfSpan + f * (halfSpan * 2);
    const yTop = deckSurfaceAtS(s);
    const depth = girderDepthAtS(s);
    const yBot = yTop - depth;

    topPos.push(s, yTop + 0.012, -halfW, s, yTop + 0.012, halfW);
    topUv.push(f, 0, f, 1);

    // Trapezoidal box-girder cross-section (vertical side fascia + sloped soffit)
    const botHalfW = halfW * 0.72;
    boxPos.push(
      s, yTop, -halfW,      // 0: N top outer
      s, yTop - 0.14, -halfW, // 1: N fascia lip
      s, yBot, -botHalfW,   // 2: N soffit corner
      s, yBot, botHalfW,    // 3: S soffit corner
      s, yTop - 0.14, halfW,  // 4: S fascia lip
      s, yTop, halfW        // 5: S top outer
    );

    if (i < SEGS) {
      const tb = i * 2;
      topIdx.push(tb, tb + 1, tb + 2, tb + 1, tb + 3, tb + 2);

      const bb = i * 6;
      const nb = (i + 1) * 6;
      // Outer side fascias + underside soffits
      const quads: Array<[number, number]> = [
        [0, 1],
        [1, 2],
        [2, 3],
        [3, 4],
        [4, 5],
      ];
      for (const [q0, q1] of quads) {
        boxIdx.push(
          bb + q0,
          nb + q0,
          nb + q1,
          bb + q0,
          nb + q1,
          bb + q1
        );
      }
    }
  }

  const topGeo = track(new THREE.BufferGeometry());
  topGeo.setAttribute('position', new THREE.Float32BufferAttribute(topPos, 3));
  topGeo.setAttribute('uv', new THREE.Float32BufferAttribute(topUv, 2));
  topGeo.setIndex(topIdx);
  topGeo.computeVertexNormals();
  const topMesh = new THREE.Mesh(topGeo, deckTopMat);
  topMesh.castShadow = !isSoftwareGl;
  topMesh.receiveShadow = !isSoftwareGl;
  group.add(topMesh);

  const boxGeo = track(new THREE.BufferGeometry());
  boxGeo.setAttribute('position', new THREE.Float32BufferAttribute(boxPos, 3));
  boxGeo.setIndex(boxIdx);
  boxGeo.computeVertexNormals();
  const boxMesh = new THREE.Mesh(boxGeo, whiteBoxGirderMat);
  boxMesh.castShadow = !isSoftwareGl;
  boxMesh.receiveShadow = !isSoftwareGl;
  group.add(boxMesh);

  // Continuous Magenta-Pink Architectural LED Edge Strip + Pedestrian Guardrails along both sides
  for (const sideZ of [-halfW - 0.02, halfW + 0.02]) {
    const ledPts: THREE.Vector3[] = [];
    for (let i = 0; i <= 24; i++) {
      const s = -halfSpan + (i / 24) * (halfSpan * 2);
      ledPts.push(new THREE.Vector3(s, deckSurfaceAtS(s) + 0.055, sideZ));
    }
    const ledCurve = new THREE.CatmullRomCurve3(ledPts);
    const ledGeo = track(new THREE.TubeGeometry(ledCurve, 32, 0.042, 5, false));
    group.add(new THREE.Mesh(ledGeo, magentaDeckLedMat));
  }

  // 2. Three River-Mouth Twin-Blade Extradosed Pylons, Pile-Cap Caissons & Double-Plane Stay Cables
  const caissonGeo = track(new THREE.BoxGeometry(1.42, 1.55, 2.58));
  const caissonNoseGeo = track(new THREE.CylinderGeometry(0.71, 0.76, 1.55, 12));
  const subPierLegGeo = track(new THREE.BoxGeometry(0.62, 1.0, 0.52));
  const pylonBladeGeo = track(new THREE.BoxGeometry(0.35, BUCANA_PYLON_HEIGHT_ABOVE_DECK_UNITS, 0.26));
  const pylonCapGeo = track(new THREE.BoxGeometry(0.37, 0.09, 0.28));
  // Slender vertical violet LED channel recessed along the center-line of each concrete blade
  const pylonLedStripGeo = track(
    new THREE.BoxGeometry(0.095, BUCANA_PYLON_HEIGHT_ABOVE_DECK_UNITS * 0.80, 0.30)
  );

  for (const sPylon of BUCANA_RIVER_PYLON_OFFSETS_S) {
    const yDeck = deckSurfaceAtS(sPylon);
    const ySoffit = yDeck - girderDepthAtS(sPylon);

    // Waterline oblong concrete pile-cap caisson (top at +0.26u above river water, anchored to -1.29u riverbed)
    const caissonTopY = 0.26;
    const caissonCenterY = caissonTopY - 1.55 * 0.5;
    const caissonBody = new THREE.Mesh(caissonGeo, caissonConcreteMat);
    caissonBody.position.set(sPylon, caissonCenterY, 0);
    caissonBody.castShadow = !isSoftwareGl;
    caissonBody.receiveShadow = !isSoftwareGl;
    group.add(caissonBody);

    for (const endZ of [-1.29, 1.29]) {
      const nose = new THREE.Mesh(caissonNoseGeo, caissonConcreteMat);
      nose.position.set(sPylon, caissonCenterY, endZ);
      nose.castShadow = !isSoftwareGl;
      nose.receiveShadow = !isSoftwareGl;
      group.add(nose);
    }

    // Twin concrete sub-deck pier shafts rising from pile cap to haunched box-girder soffit
    const pierH = Math.max(0.4, ySoffit - caissonTopY + 0.08);
    for (const pierZ of [-0.76, 0.76]) {
      const pierLeg = new THREE.Mesh(subPierLegGeo, subPierConcreteMat);
      pierLeg.scale.set(1, pierH, 1);
      pierLeg.position.set(sPylon, caissonTopY + pierH * 0.5, pierZ);
      pierLeg.castShadow = !isSoftwareGl;
      pierLeg.receiveShadow = !isSoftwareGl;
      group.add(pierLeg);
    }

    // Twin open vertical extradosed pylon blades (19.5m above deck, NO top crossbeam — open sky between blades!)
    const bladeZPositions = [-halfW + 0.06, halfW - 0.06] as const;
    for (const bz of bladeZPositions) {
      const bladeCenterY = yDeck + BUCANA_PYLON_HEIGHT_ABOVE_DECK_UNITS * 0.5;
      const blade = new THREE.Mesh(pylonBladeGeo, pylonConcreteMat);
      blade.position.set(sPylon, bladeCenterY, bz);
      blade.castShadow = !isSoftwareGl;
      blade.receiveShadow = !isSoftwareGl;
      group.add(blade);

      const cap = new THREE.Mesh(pylonCapGeo, whiteBoxGirderMat);
      cap.position.set(sPylon, yDeck + BUCANA_PYLON_HEIGHT_ABOVE_DECK_UNITS + 0.045, bz);
      cap.castShadow = !isSoftwareGl;
      cap.receiveShadow = !isSoftwareGl;
      group.add(cap);

      // Slender vertical violet architectural LED strip along the concrete blade (visible from both riverbanks)
      const ledStrip = new THREE.Mesh(pylonLedStripGeo, violetPylonLedMat);
      ledStrip.position.set(
        sPylon,
        yDeck + BUCANA_PYLON_HEIGHT_ABOVE_DECK_UNITS * 0.54,
        bz
      );
      group.add(ledStrip);

      // 6 extradosed stay cables fanning SW and 6 fanning NE on each cable plane
      for (const dir of [-1, 1] as const) {
        for (let c = 1; c <= 6; c++) {
          const anchorY = yDeck + 0.88 + c * 0.155; // Saddle zone 8.8m .. 18.1m above deck
          const deckReachS = sPylon + dir * (1.28 + c * 0.45); // Shallow extradosed harp reach 17m .. 40m
          const deckAnchorY = deckSurfaceAtS(deckReachS) + 0.08;

          const dx = deckReachS - sPylon;
          const dy = deckAnchorY - anchorY;
          const cableLen = Math.hypot(dx, dy);
          const cableGeo = track(new THREE.CylinderGeometry(0.024, 0.024, cableLen, 5));
          const cable = new THREE.Mesh(cableGeo, stayCableMat);
          cable.position.set(
            (sPylon + deckReachS) * 0.5,
            (anchorY + deckAnchorY) * 0.5,
            bz
          );
          cable.rotation.z = Math.atan2(dx, -dy);
          cable.castShadow = !isSoftwareGl;
          group.add(cable);
        }
      }
    }
  }

  // 3. Bank Abutment Transition Piers (underneath deck only at SW & NE shorelines)
  const bankPierAnchors: Array<{ mesh: THREE.Mesh; s: number; worldX: number; worldZ: number }> = [];
  for (const sBank of [-17.95, 21.05]) {
    const wx = BUCANA_BRIDGE_SPAN.cx + sBank * UX;
    const wz = BUCANA_BRIDGE_SPAN.cz + sBank * UZ;
    for (const pz of [-0.72, 0.72]) {
      const bankCol = new THREE.Mesh(subPierLegGeo, subPierConcreteMat);
      bankCol.position.set(sBank, 0.6, pz);
      bankCol.castShadow = !isSoftwareGl;
      bankCol.receiveShadow = !isSoftwareGl;
      group.add(bankCol);
      bankPierAnchors.push({ mesh: bankCol, s: sBank, worldX: wx, worldZ: wz });
    }
  }

  // 4. Mid-Span Bridge Streetlights (3 evenly spaced luminaires in each span gap, matching dusk reference photo)
  const poleGeo = track(new THREE.CylinderGeometry(0.022, 0.032, 0.82, 6));
  const lampHeadGeo = track(new THREE.SphereGeometry(0.065, 6, 6));
  const lampStationsS = [
    -20.5, -16.8, -13.2,
    -5.4, -3.25, -1.1,
    4.4, 6.55, 8.7,
    14.5, 17.8, 21.1,
  ];
  for (const ls of lampStationsS) {
    const yd = deckSurfaceAtS(ls);
    for (const side of [-1, 1]) {
      const pz = side * (halfW - 0.14);
      const pole = new THREE.Mesh(poleGeo, lampPoleMat);
      pole.position.set(ls, yd + 0.41, pz);
      group.add(pole);

      const bulb = new THREE.Mesh(lampHeadGeo, spanLuminaireMat);
      bulb.position.set(ls, yd + 0.83, pz - side * 0.08);
      group.add(bulb);
    }
  }

  const updateExaggeration = (exaggeration: number) => {
    for (const bp of bankPierAnchors) {
      const ty = Math.min(0.45, sampleRenderedTerrainWorldY(bp.worldX, bp.worldZ, exaggeration));
      const topY = deckSurfaceAtS(bp.s) - girderDepthAtS(bp.s) + 0.05;
      const h = Math.max(0.4, topY - (ty - 0.35));
      bp.mesh.scale.set(0.92, h, 0.92);
      bp.mesh.position.y = (ty - 0.35) + h * 0.5;
    }
  };

  updateExaggeration(initialExaggeration);
  if (!isSoftwareGl) {
    enableCsmCascadeLayers(group, { mid: true, far: true });
  }

  const dayTrimColor = new THREE.Color(0xd8dee6);
  const nightDeckLedColor = new THREE.Color(0xf766d8);
  const nightPylonLedColor = new THREE.Color(0x9a5cff);

  const updateNightLighting = (nightStrength: number) => {
    const ledBlend = Math.min(1, nightStrength * 1.45);
    magentaDeckLedMat.color.copy(dayTrimColor).lerp(nightDeckLedColor, ledBlend);
    violetPylonLedMat.color.copy(dayTrimColor).lerp(nightPylonLedColor, ledBlend);

    whiteBoxGirderMat.emissiveIntensity = nightStrength * 1.35;
    pylonConcreteMat.emissiveIntensity = nightStrength * 0.22;
    magentaDeckLedMat.emissiveIntensity = nightStrength * 3.85;
    violetPylonLedMat.emissiveIntensity = nightStrength * 3.75;
    stayCableMat.emissiveIntensity = 0.02 + nightStrength * 0.54;
    spanLuminaireMat.emissiveIntensity = nightStrength * 4.25;
  };

  updateNightLighting(0);

  const setVisible = (visible: boolean) => {
    group.visible = visible;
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
