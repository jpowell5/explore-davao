import * as THREE from 'three';
import {
  sampleTagumFlyoverProfile,
  type RealRoadSegment,
} from './realGeometry';
import {
  isInsideAnyRiverWater,
  sampleRiverWaterSurfaceWorldY,
} from './hydrologyAndCoast';
import {
  sampleCoastalSignedDistance,
  sampleRenderedTerrainWorldY,
} from './davaoGeo';
import { sampleBucanaBridgeProfile } from './bucanaBridge';
import {
  sampleCoastalAtGradeFactor,
  sampleRotundaRoadwayWorldY,
} from './timesBeachEsplanade';

/**
 * Authentic Davao Region (Davao City, Samal Island, Panabo & Tagum) 3D Street Traffic System
 *
 * Modal mix & vehicle classes grounded in LTO Region XI registration statistics (~65–70% motorcycles/tricycles),
 * JICA Davao City transport surveys (main-highway tricycle ordinances vs heavy barangay/feeder sidecar share),
 * and Davao del Norte (Tagum TODA & Panabo/Samal 'payong-payong') street studies:
 *  - 'motorbike' : Solo & two-up ('habal-habal') commuter underbone/scooter with helmeted rider, fairing,
 *                  front fork, handlebars, rear top-box, two spoked wheels, single LED headlamp & ruby taillamp
 *  - 'tricycle'  : Authentic Philippine passenger sidecar — exposed 150cc motorcycle + helmeted driver on left (+X)
 *                  bolted via tubular steel struts to a covered curbside passenger sidecar ('kaha') on right (-X)
 *                  with TODA color-coded roof, slanted windshield, outer wheel/fender, and dual marker lights
 *  - 'payong'    : Iconic Tagum / Panabo / Samal 'payong-payong' — motorbike converted to carry passengers with
 *                  side-facing benches, third outrigger wheel, and wide gabled colorful shade canopy on steel posts
 *  - 'jeepney'   : Iconic Davao PUJ / Multicab Jeepney (route signboard, chrome slotted grille,
 *                  hood ornaments, roof rack, open window bays, rear estribo stepboard, colorful stripes)
 *  - 'pickup'    : Modern double-cab 4x4 pickup truck (Hilux / Ranger / Strada silhouette ubiquitous in Davao)
 *  - 'suv'       : Modern midsize SUV / MPV (Fortuner / Montero / Innova silhouette)
 *  - 'sedan'     : Modern compact sedan & signature white Davao metered taxi
 */

export type DavaoVehicleKind =
  | 'motorbike'
  | 'tricycle'
  | 'payong'
  | 'jeepney'
  | 'sedan'
  | 'suv'
  | 'pickup';

export type TrafficModalZone =
  | 'sidc_bridge'
  | 'davao_arterial'
  | 'davao_feeder'
  | 'samal'
  | 'panabo'
  | 'tagum';

export interface VehicleClassGeometries {
  kind: DavaoVehicleKind;
  bodyGeo: THREE.BufferGeometry;
  trimGeo: THREE.BufferGeometry;
  headlightGeo: THREE.BufferGeometry;
  taillightGeo: THREE.BufferGeometry;
  partCount: number;
}

export interface SampledTrafficCorridor {
  pointsXZ: Float32Array;
  cumLengths: Float32Array;
  totalLength: number;
  roadType: RealRoadSegment['t'];
  isBridge: boolean;
  isCoastal: boolean;
  isSidcBridge: boolean;
  isSamal: boolean;
  isOneWay?: boolean;
  isRotundaFlow?: boolean;
  densityOverride?: number;
  modalZone: TrafficModalZone;
  laneOffsetUnits: number;
}

export interface DavaoTrafficAgent {
  kind: DavaoVehicleKind;
  instanceSlot: number;
  corridorIndex: number;
  /** Initial normalized distance [0..1) along corridor */
  initialPhase: number;
  /** Constant travel speed in world units/sec (1.0 u/s = 10 m/s = 36 km/h) */
  speedUnitsPerSec: number;
  /** 1 = forward along polyline, -1 = reverse along polyline */
  dir: 1 | -1;
  /** Positive right-hand lane lateral offset in world units */
  laneOffset: number;
  /** Subtle per-vehicle scale factor */
  scale: number;
  /** Hex body paint color */
  paintHex: number;
}

export interface EvaluatedRoadVehiclePose {
  x: number;
  z: number;
  dirX: number;
  dirZ: number;
  headingRad: number;
  segIndex: number;
  localT: number;
}

export interface DavaoTrafficSystem {
  group: THREE.Group;
  agents: ReadonlyArray<DavaoTrafficAgent>;
  corridors: ReadonlyArray<SampledTrafficCorridor>;
  update: (
    elapsedSeconds: number,
    nightStrength: number,
    exaggeration: number,
    cameraPos?: { x: number; y?: number; z: number }
  ) => void;
  setVisible: (visible: boolean) => void;
  dispose: () => void;
}

interface ColoredPart {
  geo: THREE.BufferGeometry;
  hex: number;
}

function makeSeededRand(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/**
 * Merges multiple sub-geometries into one non-indexed BufferGeometry with position, normal,
 * and linear sRGB vertex color, disposing all source sub-geometries immediately.
 */
function mergeColoredParts(parts: ColoredPart[]): THREE.BufferGeometry {
  const prepared: Array<{
    geo: THREE.BufferGeometry;
    r: number;
    g: number;
    b: number;
  }> = [];
  let totalVerts = 0;
  const tmpColor = new THREE.Color();

  for (const part of parts) {
    const nonIdx = part.geo.index ? part.geo.toNonIndexed() : part.geo.clone();
    part.geo.dispose();
    if (!nonIdx.getAttribute('normal')) {
      nonIdx.computeVertexNormals();
    }
    const vCount = nonIdx.getAttribute('position').count;
    totalVerts += vCount;
    tmpColor.setHex(part.hex);
    prepared.push({
      geo: nonIdx,
      r: tmpColor.r,
      g: tmpColor.g,
      b: tmpColor.b,
    });
  }

  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const colors = new Float32Array(totalVerts * 3);

  let cursor = 0;
  for (const item of prepared) {
    const posAttr = item.geo.getAttribute('position') as THREE.BufferAttribute;
    const normAttr = item.geo.getAttribute('normal') as THREE.BufferAttribute;
    const count = posAttr.count;
    for (let i = 0; i < count; i++) {
      const o = (cursor + i) * 3;
      positions[o] = posAttr.getX(i);
      positions[o + 1] = posAttr.getY(i);
      positions[o + 2] = posAttr.getZ(i);
      normals[o] = normAttr.getX(i);
      normals[o + 1] = normAttr.getY(i);
      normals[o + 2] = normAttr.getZ(i);
      colors[o] = item.r;
      colors[o + 1] = item.g;
      colors[o + 2] = item.b;
    }
    cursor += count;
    item.geo.dispose();
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  merged.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  merged.computeBoundingBox();
  merged.computeBoundingSphere();
  return merged;
}

/**
 * Extrudes a 2D side silhouette [(zForward, yUp), ...] across vehicle width [-width/2 .. +width/2]
 * with optional subtle bevel so car hoods, windshields, pickup beds, jeepneys, motorbikes, and sidecars
 * have sculpted profiles instead of flat boxes.
 */
function createSideProfileExtrusion(
  profileZY: ReadonlyArray<readonly [number, number]>,
  widthX: number,
  bevel = 0.008,
  centerX = 0
): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(profileZY[0][0], profileZY[0][1]);
  for (let i = 1; i < profileZY.length; i++) {
    shape.lineTo(profileZY[i][0], profileZY[i][1]);
  }
  shape.closePath();

  const innerDepth = Math.max(0.01, widthX - bevel * 2);
  const geo = new THREE.ExtrudeGeometry(shape, {
    steps: 1,
    depth: innerDepth,
    bevelEnabled: bevel > 0,
    bevelThickness: bevel,
    bevelSize: bevel * 0.85,
    bevelSegments: 2,
  });
  geo.translate(0, 0, -innerDepth * 0.5);
  // Rotate -90 deg around +Y so shape X -> +Z (forward), shape Y -> +Y (up), extrude Z -> X (lateral)
  geo.rotateY(-Math.PI / 2);
  if (centerX !== 0) {
    geo.translate(centerX, 0, 0);
  }
  return geo;
}

function makeBox(
  sx: number,
  sy: number,
  sz: number,
  tx: number,
  ty: number,
  tz: number,
  rx = 0
): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(sx, sy, sz);
  if (rx !== 0) g.rotateX(rx);
  g.translate(tx, ty, tz);
  return g;
}

function makeSphere(
  radius: number,
  tx: number,
  ty: number,
  tz: number,
  scaleZ = 1
): THREE.BufferGeometry {
  const g = new THREE.SphereGeometry(radius, 10, 8);
  if (scaleZ !== 1) g.scale(1, 1, scaleZ);
  g.translate(tx, ty, tz);
  return g;
}

function pushWheelAssembly(
  trimParts: ColoredPart[],
  cx: number,
  radius: number,
  cz: number,
  tireWidth: number
): void {
  const tire = new THREE.CylinderGeometry(radius, radius, tireWidth, 12);
  tire.rotateZ(Math.PI / 2);
  tire.translate(cx, radius, cz);
  trimParts.push({ geo: tire, hex: 0x171a1f });

  const rim = new THREE.CylinderGeometry(
    radius * 0.58,
    radius * 0.58,
    tireWidth + 0.006,
    10
  );
  rim.rotateZ(Math.PI / 2);
  rim.translate(cx, radius, cz);
  trimParts.push({ geo: rim, hex: 0xd5dde6 });
}

/**
 * Builds composite multi-part geometries for each of the 7 Davao Region vehicle classes.
 * `bodyGeo` uses neutral bright grayscale shading (0xdce2e8 .. 0xffffff) so
 * `InstancedMesh.setColorAt(i, paintColor)` tints bodywork/canopies/helmets cleanly while keeping
 * `trimGeo` (black rubber tires, alloy rims, dark glass, chrome struts, rider jackets, yellow signboards)
 * unaffected by body paint.
 */
export function buildVehicleClassGeometries(
  kind: DavaoVehicleKind
): VehicleClassGeometries {
  const bodyParts: ColoredPart[] = [];
  const trimParts: ColoredPart[] = [];
  const headParts: ColoredPart[] = [];
  const tailParts: ColoredPart[] = [];

  if (kind === 'motorbike') {
    // Philippine Commuter Underbone / Scooter & Two-Up Habal-Habal (L ~ 0.46u, W ~ 0.20u, H ~ 0.262u)
    // Proportioned for crisp street-level & 80m–250m oblique aerial readability against dark asphalt!
    // 1. Sculpted front aerodynamic leg-shield fairing & nose cowl
    bodyParts.push({
      geo: createSideProfileExtrusion(
        [
          [0.02, 0.064],
          [0.128, 0.068],
          [0.188, 0.132],
          [0.158, 0.192],
          [0.088, 0.184],
          [0.038, 0.106],
        ],
        0.114,
        0.007
      ),
      hex: 0xfbfdff,
    });
    // 2. Sculpted center spine, fuel tank & upswept rear tail fairing
    bodyParts.push({
      geo: createSideProfileExtrusion(
        [
          [-0.205, 0.132],
          [-0.052, 0.082],
          [0.052, 0.082],
          [0.068, 0.132],
          [-0.175, 0.158],
        ],
        0.108,
        0.006
      ),
      hex: 0xf2f6fb,
    });
    // 3. Front painted wheel fender + rear commuter delivery/utility top-box (ubiquitous in Davao)
    bodyParts.push({
      geo: makeBox(0.054, 0.024, 0.102, 0, 0.108, 0.172, 0.22),
      hex: 0xeaf0f7,
    });
    bodyParts.push({
      geo: makeBox(0.106, 0.062, 0.092, 0, 0.182, -0.188),
      hex: 0xf8fbff,
    });
    // 4. Rider glossy full-face safety helmet (body-tinted for crisp street-level visibility!)
    bodyParts.push({
      geo: makeSphere(0.043, 0, 0.244, -0.014, 1.12),
      hex: 0xffffff,
    });

    // 5. Contrast dark helmet visor, bright commuter shirt/vest torso, reaching arms, bent legs & two-up stepped saddle
    trimParts.push({
      geo: makeBox(0.064, 0.02, 0.028, 0, 0.244, 0.022),
      hex: 0x0f172a,
    });
    trimParts.push({
      geo: makeBox(0.118, 0.094, 0.084, 0, 0.182, -0.032, 0.22),
      hex: 0xe2e8f0,
    });
    trimParts.push({
      geo: makeBox(0.146, 0.028, 0.098, 0, 0.184, 0.048, -0.22),
      hex: 0xcbd5e1,
    });
    trimParts.push({
      geo: makeBox(0.128, 0.072, 0.066, 0, 0.108, -0.018, -0.34),
      hex: 0x1e293b,
    });
    trimParts.push({
      geo: makeBox(0.094, 0.032, 0.195, 0, 0.144, -0.062),
      hex: 0x171b22,
    });
    // 6. Chrome telescopic front forks, wide black handlebars, stalk mirrors, crankcase & upswept exhaust muffler
    trimParts.push({
      geo: makeBox(0.058, 0.135, 0.026, 0, 0.128, 0.138, -0.34),
      hex: 0xd8e2ec,
    });
    trimParts.push({
      geo: makeBox(0.196, 0.018, 0.024, 0, 0.202, 0.098),
      hex: 0x1b222c,
    });
    trimParts.push({
      geo: makeBox(0.208, 0.02, 0.016, 0, 0.224, 0.105),
      hex: 0xcbd5e1,
    });
    trimParts.push({
      geo: makeBox(0.074, 0.048, 0.11, 0, 0.076, -0.018),
      hex: 0x2b333e,
    });
    trimParts.push({
      geo: makeBox(0.026, 0.028, 0.165, -0.058, 0.084, -0.115, 0.16),
      hex: 0xdbe4ee,
    });

    // 7. Front & rear spoked commuter tires (contact patch at Y = 0)
    pushWheelAssembly(trimParts, 0, 0.052, 0.164, 0.034);
    pushWheelAssembly(trimParts, 0, 0.054, -0.152, 0.038);

    // 8. Bright single center LED headlamp + amber winkers + ruby rear brake lamp
    headParts.push(
      { geo: makeBox(0.054, 0.038, 0.026, 0, 0.168, 0.188), hex: 0xfff8e1 },
      { geo: makeBox(0.022, 0.016, 0.018, -0.054, 0.152, 0.178), hex: 0xffb703 },
      { geo: makeBox(0.022, 0.016, 0.018, 0.054, 0.152, 0.178), hex: 0xffb703 }
    );
    tailParts.push({
      geo: makeBox(0.052, 0.028, 0.024, 0, 0.152, -0.212),
      hex: 0xff3b30,
    });
  } else if (kind === 'tricycle') {
    // Authentic Philippine Motorized Passenger Sidecar (Davao Barangay / Tagum TODA / Samal Tricycle)
    // Unmistakable two-lobe asymmetric layout:
    //   +X (left / driver side) = Exposed 150cc Barako Motorcycle + handlebars + bright helmeted driver
    //   -X (right / curbside)   = Bolted steel passenger sidecar boat ('kaha') + TODA color-coded canopy + outer 3rd wheel!
    const motoX = 0.116;
    const carX = -0.094;

    // 1. Curbside steel passenger sidecar boat ('kaha') with curved prow, step-in doorway & rear trunk
    bodyParts.push({
      geo: createSideProfileExtrusion(
        [
          [-0.258, 0.056],
          [0.212, 0.056],
          [0.268, 0.126],
          [0.198, 0.176],
          [0.044, 0.164],
          [-0.048, 0.118],
          [-0.224, 0.184],
          [-0.266, 0.138],
        ],
        0.196,
        0.008,
        carX
      ),
      hex: 0xfbfdff,
    });
    // 2. Asymmetric TODA passenger cab canopy roof centered over the sidecar (-X)
    //    leaving the motorcycle nose, handlebars, rear wheel & rider unmistakably visible on +X!
    bodyParts.push({
      geo: createSideProfileExtrusion(
        [
          [-0.255, 0.278],
          [0.188, 0.272],
          [0.228, 0.244],
          [0.176, 0.236],
          [-0.255, 0.246],
        ],
        0.236,
        0.007,
        carX + 0.018
      ),
      hex: 0xf3f7fc,
    });
    // 3. Exposed motorcycle painted fuel tank, side cover & front wheel mudguard (+X) + outer sidecar wheel fender (-X)
    bodyParts.push({
      geo: makeBox(0.072, 0.056, 0.145, motoX, 0.148, 0.062),
      hex: 0xedf2f8,
    });
    bodyParts.push({
      geo: makeBox(0.052, 0.024, 0.102, motoX, 0.108, 0.238, 0.22),
      hex: 0xe6eef6,
    });
    bodyParts.push({
      geo: makeBox(0.056, 0.048, 0.152, -0.216, 0.096, -0.055),
      hex: 0xe2e8f0,
    });

    // 4. Crisp white TODA roof crest stripe & yellow franchise plate on sidecar brow
    trimParts.push({
      geo: makeBox(0.168, 0.014, 0.39, carX + 0.012, 0.284, -0.028),
      hex: 0xf8fafc,
    });
    trimParts.push({
      geo: makeBox(0.136, 0.028, 0.022, carX + 0.01, 0.264, 0.22),
      hex: 0xfacc15,
    });
    // 5. Heavy steel chassis cross-tubes bolting motorcycle (+X) to passenger sidecar (-X)
    trimParts.push({
      geo: makeBox(0.22, 0.026, 0.032, 0.012, 0.076, 0.098),
      hex: 0x334155,
    });
    trimParts.push({
      geo: makeBox(0.22, 0.026, 0.032, 0.012, 0.076, -0.132),
      hex: 0x334155,
    });
    // 6. Exposed 150cc motorcycle engine, frame, saddle & bright helmeted driver on +X
    trimParts.push({
      geo: makeBox(0.072, 0.066, 0.34, motoX, 0.094, -0.014),
      hex: 0x1e2530,
    });
    trimParts.push({
      geo: makeBox(0.076, 0.036, 0.19, motoX, 0.138, -0.112),
      hex: 0x14181f,
    });
    trimParts.push({
      geo: makeBox(0.092, 0.088, 0.078, motoX, 0.188, -0.058, 0.18),
      hex: 0xf1f5f9,
    });
    trimParts.push({
      geo: makeSphere(0.038, motoX, 0.248, -0.048, 1.08),
      hex: 0xfacc15,
    });
    // 7. Motorcycle chrome front fork, wide handlebars, sidecar slanted windshield, passenger bench, passenger & stanchions
    trimParts.push({
      geo: makeBox(0.04, 0.136, 0.028, motoX, 0.134, 0.204, -0.28),
      hex: 0xd8e2ec,
    });
    trimParts.push({
      geo: makeBox(0.162, 0.018, 0.022, motoX, 0.192, 0.166),
      hex: 0x1b222c,
    });
    trimParts.push({
      geo: makeBox(0.172, 0.082, 0.016, carX, 0.208, 0.178, -0.24),
      hex: 0x162638,
    });
    trimParts.push({
      geo: makeBox(0.158, 0.046, 0.11, carX, 0.114, -0.12),
      hex: 0x3f2a20,
    });
    trimParts.push({
      geo: makeBox(0.084, 0.076, 0.072, carX - 0.012, 0.178, -0.108),
      hex: 0xe2e8f0,
    });
    trimParts.push({
      geo: makeBox(0.016, 0.11, 0.016, carX - 0.084, 0.202, -0.224),
      hex: 0xd8e2ec,
    });
    trimParts.push({
      geo: makeBox(0.016, 0.11, 0.016, carX + 0.102, 0.202, -0.212),
      hex: 0xd8e2ec,
    });
    trimParts.push({
      geo: makeBox(0.152, 0.032, 0.058, carX, 0.146, -0.282),
      hex: 0xcbd5e1,
    });

    // 8. Three true asymmetric tricycle wheels (exposed front & rear moto wheels on +X, outer sidecar wheel on -X!)
    pushWheelAssembly(trimParts, motoX, 0.052, 0.238, 0.034);
    pushWheelAssembly(trimParts, motoX, 0.052, -0.204, 0.036);
    pushWheelAssembly(trimParts, -0.216, 0.05, -0.055, 0.036);

    // 9. Motorcycle round headlamp + sidecar white/amber clearance marker + dual rear red brake lamps
    headParts.push(
      { geo: makeBox(0.048, 0.042, 0.028, motoX, 0.174, 0.232), hex: 0xfff8e1 },
      { geo: makeBox(0.04, 0.028, 0.024, -0.154, 0.134, 0.266), hex: 0xffe58f }
    );
    tailParts.push(
      { geo: makeBox(0.04, 0.03, 0.024, motoX, 0.134, -0.234), hex: 0xff3b30 },
      { geo: makeBox(0.052, 0.03, 0.024, carX, 0.138, -0.27), hex: 0xff3b30 }
    );
  } else if (kind === 'payong') {
    // Davao del Norte (Tagum / Panabo / Carmen) & Samal 'Payong-Payong' —
    // Motorbike converted to carry passengers with open side-benches, outrigger 3rd wheel, and wide gabled shade canopy!
    const motoX = 0.062;
    const benchX = -0.096;

    // 1. Wide colorful pitched 'payong' umbrella-canopy roof (open-air below, with motorcycle nose protruding ahead!)
    bodyParts.push({
      geo: createSideProfileExtrusion(
        [
          [-0.268, 0.286],
          [0.168, 0.284],
          [0.184, 0.314],
          [-0.042, 0.332],
          [-0.276, 0.31],
        ],
        0.406,
        0.006,
        -0.028
      ),
      hex: 0xfbfdff,
    });
    // 2. Converted motorcycle fuel tank & front fender (+X) + passenger sidecar footwell apron & outer wheel fender (-X)
    bodyParts.push({
      geo: makeBox(0.07, 0.054, 0.148, motoX, 0.152, 0.078),
      hex: 0xeef3f9,
    });
    bodyParts.push({
      geo: makeBox(0.052, 0.024, 0.104, motoX, 0.108, 0.258, 0.22),
      hex: 0xe6eef6,
    });
    bodyParts.push({
      geo: makeBox(0.204, 0.036, 0.39, benchX, 0.076, -0.052),
      hex: 0xe8eef5,
    });
    bodyParts.push({
      geo: makeBox(0.056, 0.048, 0.152, -0.226, 0.098, -0.064),
      hex: 0xe2e8f0,
    });

    // 3. Festive yellow-gold canopy valance stripe + 4 slender galvanized steel corner canopy posts
    trimParts.push({
      geo: makeBox(0.416, 0.018, 0.448, -0.028, 0.282, -0.048),
      hex: 0xfbbf24,
    });
    for (const [px, pz] of [
      [-0.205, 0.148],
      [0.148, 0.148],
      [-0.205, -0.238],
      [0.148, -0.238],
    ] as const) {
      trimParts.push({
        geo: makeBox(0.018, 0.192, 0.018, px, 0.192, pz),
        hex: 0xd8e2ec,
      });
    }
    // 4. Open-air side passenger bench + backrest rail + seated passengers + motorcycle & rider
    trimParts.push({
      geo: makeBox(0.182, 0.038, 0.315, benchX, 0.122, -0.062),
      hex: 0x78350f,
    });
    trimParts.push({
      geo: makeBox(0.02, 0.066, 0.315, -0.194, 0.168, -0.062),
      hex: 0x94a3b8,
    });
    trimParts.push({
      geo: makeBox(0.088, 0.082, 0.156, benchX - 0.012, 0.184, -0.062),
      hex: 0x38bdf8,
    });
    trimParts.push({
      geo: makeBox(0.072, 0.066, 0.355, motoX, 0.094, -0.005),
      hex: 0x1e2530,
    });
    trimParts.push({
      geo: makeBox(0.09, 0.086, 0.078, motoX, 0.188, -0.048, 0.16),
      hex: 0xf8fafc,
    });
    trimParts.push({
      geo: makeSphere(0.037, motoX, 0.246, -0.04, 1.06),
      hex: 0xef4444,
    });
    trimParts.push({
      geo: makeBox(0.04, 0.138, 0.028, motoX, 0.136, 0.224, -0.28),
      hex: 0xd8e2ec,
    });
    trimParts.push({
      geo: makeBox(0.166, 0.018, 0.022, motoX, 0.194, 0.184),
      hex: 0x1b222c,
    });

    // 5. Three grounded wheels (protruding front moto wheel, rear moto wheel, outer payong sidecar wheel)
    pushWheelAssembly(trimParts, motoX, 0.052, 0.258, 0.034);
    pushWheelAssembly(trimParts, motoX, 0.052, -0.216, 0.036);
    pushWheelAssembly(trimParts, -0.226, 0.05, -0.064, 0.036);

    // 6. Front motorbike headlamp + outer canopy clearance marker + dual rear brake lights
    headParts.push(
      { geo: makeBox(0.048, 0.042, 0.028, motoX, 0.176, 0.25), hex: 0xfff8e1 },
      { geo: makeBox(0.038, 0.026, 0.022, -0.184, 0.114, 0.148), hex: 0xffe58f }
    );
    tailParts.push(
      { geo: makeBox(0.04, 0.03, 0.024, motoX, 0.132, -0.246), hex: 0xff3b30 },
      { geo: makeBox(0.052, 0.03, 0.024, benchX, 0.118, -0.254), hex: 0xff3b30 }
    );
  } else if (kind === 'sedan') {
    // Modern Sedan / Davao White Metered Taxi (L ~ 0.62u, W ~ 0.26u, H ~ 0.205u)
    bodyParts.push({
      geo: createSideProfileExtrusion(
        [
          [-0.3, 0.042],
          [0.29, 0.042],
          [0.31, 0.082],
          [0.285, 0.122],
          [0.135, 0.134],
          [0.045, 0.195],
          [-0.145, 0.195],
          [-0.245, 0.136],
          [-0.305, 0.126],
          [-0.312, 0.075],
        ],
        0.252,
        0.009
      ),
      hex: 0xfbfdff,
    });
    // Lower side skirts
    bodyParts.push({
      geo: makeBox(0.26, 0.024, 0.38, 0, 0.048, -0.01),
      hex: 0xdde3ea,
    });
    // Roof taxi / aero crest fin (subtle compact roof topper common on Davao sedans/taxis)
    trimParts.push({
      geo: makeBox(0.085, 0.022, 0.055, 0, 0.208, -0.01),
      hex: 0xfbbf24,
    });
    // Tinted glass greenhouse (windshield, side windows, rear glass)
    trimParts.push({
      geo: createSideProfileExtrusion(
        [
          [-0.228, 0.136],
          [0.12, 0.135],
          [0.04, 0.189],
          [-0.138, 0.189],
        ],
        0.226,
        0.004
      ),
      hex: 0x162435,
    });
    // Front dark grille & lower bumper + rear diffuser
    trimParts.push({
      geo: makeBox(0.21, 0.036, 0.02, 0, 0.074, 0.308),
      hex: 0x1f252e,
    });
    trimParts.push({
      geo: makeBox(0.24, 0.026, 0.022, 0, 0.058, -0.308),
      hex: 0x232933,
    });
    // Side mirrors, B-pillar window divider, foglight bezels & front/rear license plates
    trimParts.push({
      geo: makeBox(0.295, 0.018, 0.024, 0, 0.138, 0.095),
      hex: 0x262e38,
    });
    trimParts.push({
      geo: makeBox(0.232, 0.052, 0.016, 0, 0.162, -0.04),
      hex: 0x111822,
    });
    trimParts.push({
      geo: makeBox(0.054, 0.016, 0.008, 0, 0.058, 0.316),
      hex: 0xf8fafc,
    });
    trimParts.push({
      geo: makeBox(0.054, 0.016, 0.008, 0, 0.088, -0.316),
      hex: 0xf8fafc,
    });
    // 4 wheels
    const wR = 0.045;
    pushWheelAssembly(trimParts, -0.124, wR, 0.185, 0.036);
    pushWheelAssembly(trimParts, 0.124, wR, 0.185, 0.036);
    pushWheelAssembly(trimParts, -0.124, wR, -0.185, 0.036);
    pushWheelAssembly(trimParts, 0.124, wR, -0.185, 0.036);
    // Headlights, lower DRL foglamps & taillights
    headParts.push(
      { geo: makeBox(0.055, 0.022, 0.02, -0.088, 0.098, 0.308), hex: 0xfff6dc },
      { geo: makeBox(0.055, 0.022, 0.02, 0.088, 0.098, 0.308), hex: 0xfff6dc },
      { geo: makeBox(0.032, 0.012, 0.014, -0.092, 0.062, 0.311), hex: 0xffe9b0 },
      { geo: makeBox(0.032, 0.012, 0.014, 0.092, 0.062, 0.311), hex: 0xffe9b0 }
    );
    tailParts.push(
      { geo: makeBox(0.068, 0.024, 0.02, -0.086, 0.106, -0.309), hex: 0xff3b30 },
      { geo: makeBox(0.068, 0.024, 0.02, 0.086, 0.106, -0.309), hex: 0xff3b30 }
    );
  } else if (kind === 'suv') {
    // Modern SUV / MPV — Fortuner / Montero / Innova (L ~ 0.67u, W ~ 0.28u, H ~ 0.248u)
    bodyParts.push({
      geo: createSideProfileExtrusion(
        [
          [-0.325, 0.055],
          [0.315, 0.055],
          [0.335, 0.105],
          [0.308, 0.152],
          [0.145, 0.162],
          [0.052, 0.238],
          [-0.275, 0.236],
          [-0.318, 0.162],
          [-0.332, 0.105],
        ],
        0.274,
        0.01
      ),
      hex: 0xfafcff,
    });
    // Rear roof spoiler
    bodyParts.push({
      geo: makeBox(0.245, 0.016, 0.048, 0, 0.24, -0.282),
      hex: 0xe6ecf2,
    });
    // Wrap-around tinted SUV glasshouse
    trimParts.push({
      geo: createSideProfileExtrusion(
        [
          [-0.298, 0.162],
          [0.128, 0.162],
          [0.046, 0.231],
          [-0.268, 0.229],
        ],
        0.246,
        0.004
      ),
      hex: 0x152232,
    });
    // Silver roof rails + side running boards + bold front SUV grille
    trimParts.push({
      geo: makeBox(0.02, 0.014, 0.28, -0.095, 0.247, -0.11),
      hex: 0xd6dee8,
    });
    trimParts.push({
      geo: makeBox(0.02, 0.014, 0.28, 0.095, 0.247, -0.11),
      hex: 0xd6dee8,
    });
    trimParts.push({
      geo: makeBox(0.292, 0.018, 0.34, 0, 0.054, -0.02),
      hex: 0x222831,
    });
    trimParts.push({
      geo: makeBox(0.195, 0.052, 0.022, 0, 0.112, 0.331),
      hex: 0x1c222b,
    });
    trimParts.push({
      geo: makeBox(0.18, 0.025, 0.022, 0, 0.068, 0.334),
      hex: 0xcfd8e3,
    });
    // SUV side mirrors, wheel-arch cladding & rear chrome garnish bar
    trimParts.push({
      geo: makeBox(0.316, 0.022, 0.026, 0, 0.168, 0.105),
      hex: 0x222831,
    });
    trimParts.push({
      geo: makeBox(0.288, 0.022, 0.105, 0, 0.094, 0.205),
      hex: 0x1e242d,
    });
    trimParts.push({
      geo: makeBox(0.288, 0.022, 0.105, 0, 0.094, -0.205),
      hex: 0x1e242d,
    });
    trimParts.push({
      geo: makeBox(0.175, 0.015, 0.016, 0, 0.142, -0.332),
      hex: 0xd8e1eb,
    });
    // 4 SUV tires
    const wR = 0.054;
    pushWheelAssembly(trimParts, -0.136, wR, 0.205, 0.042);
    pushWheelAssembly(trimParts, 0.136, wR, 0.205, 0.042);
    pushWheelAssembly(trimParts, -0.136, wR, -0.205, 0.042);
    pushWheelAssembly(trimParts, 0.136, wR, -0.205, 0.042);
    // Headlights & taillights
    headParts.push(
      { geo: makeBox(0.058, 0.024, 0.022, -0.1, 0.128, 0.328), hex: 0xfff6dc },
      { geo: makeBox(0.058, 0.024, 0.022, 0.1, 0.128, 0.328), hex: 0xfff6dc }
    );
    tailParts.push(
      { geo: makeBox(0.068, 0.028, 0.022, -0.098, 0.135, -0.328), hex: 0xff3b30 },
      { geo: makeBox(0.068, 0.028, 0.022, 0.098, 0.135, -0.328), hex: 0xff3b30 }
    );
  } else if (kind === 'pickup') {
    // Davao Signature Double-Cab 4x4 Pickup — Hilux / Ranger / Strada (L ~ 0.73u, W ~ 0.286u, H ~ 0.248u)
    bodyParts.push({
      geo: createSideProfileExtrusion(
        [
          [-0.36, 0.062],
          [0.34, 0.062],
          [0.365, 0.11],
          [0.34, 0.156],
          [0.165, 0.166],
          [0.075, 0.242],
          [-0.105, 0.242],
          [-0.115, 0.158],
          [-0.355, 0.158],
          [-0.365, 0.108],
        ],
        0.278,
        0.009
      ),
      hex: 0xfafcff,
    });
    // Recessed dark cargo bedliner + black sports roll-bar behind double cab
    trimParts.push({
      geo: makeBox(0.236, 0.022, 0.228, 0, 0.154, -0.235),
      hex: 0x1e232a,
    });
    trimParts.push({
      geo: makeBox(0.246, 0.074, 0.026, 0, 0.194, -0.122),
      hex: 0x222830,
    });
    trimParts.push({
      geo: makeBox(0.022, 0.065, 0.12, -0.112, 0.186, -0.17, -0.45),
      hex: 0x222830,
    });
    trimParts.push({
      geo: makeBox(0.022, 0.065, 0.12, 0.112, 0.186, -0.17, -0.45),
      hex: 0x222830,
    });
    // Crew-cab tinted windows
    trimParts.push({
      geo: createSideProfileExtrusion(
        [
          [-0.098, 0.164],
          [0.148, 0.164],
          [0.068, 0.234],
          [-0.098, 0.234],
        ],
        0.252,
        0.004
      ),
      hex: 0x152334,
    });
    // Bold pickup front bull-bar grille + rear step bumper + side steps
    trimParts.push({
      geo: makeBox(0.215, 0.056, 0.024, 0, 0.116, 0.362),
      hex: 0x1b2028,
    });
    trimParts.push({
      geo: makeBox(0.275, 0.028, 0.028, 0, 0.072, -0.364),
      hex: 0x262c35,
    });
    trimParts.push({
      geo: makeBox(0.296, 0.018, 0.28, 0, 0.056, 0.03),
      hex: 0x20262f,
    });
    // Off-road fender flares, wide towing mirrors & tailgate handle trim
    trimParts.push({
      geo: makeBox(0.296, 0.024, 0.115, 0, 0.098, 0.228),
      hex: 0x1b2028,
    });
    trimParts.push({
      geo: makeBox(0.296, 0.024, 0.115, 0, 0.098, -0.222),
      hex: 0x1b2028,
    });
    trimParts.push({
      geo: makeBox(0.324, 0.024, 0.028, 0, 0.174, 0.128),
      hex: 0x1f252e,
    });
    trimParts.push({
      geo: makeBox(0.145, 0.018, 0.016, 0, 0.136, -0.368),
      hex: 0xcbd5e1,
    });
    // 4 chunky off-road tires
    const wR = 0.057;
    pushWheelAssembly(trimParts, -0.138, wR, 0.228, 0.046);
    pushWheelAssembly(trimParts, 0.138, wR, 0.228, 0.046);
    pushWheelAssembly(trimParts, -0.138, wR, -0.222, 0.046);
    pushWheelAssembly(trimParts, 0.138, wR, -0.222, 0.046);
    // Headlights & vertical pickup taillights
    headParts.push(
      { geo: makeBox(0.056, 0.026, 0.022, -0.104, 0.134, 0.358), hex: 0xfff6dc },
      { geo: makeBox(0.056, 0.026, 0.022, 0.104, 0.134, 0.358), hex: 0xfff6dc }
    );
    tailParts.push(
      { geo: makeBox(0.026, 0.054, 0.022, -0.126, 0.122, -0.362), hex: 0xff3b30 },
      { geo: makeBox(0.026, 0.054, 0.022, 0.126, 0.122, -0.362), hex: 0xff3b30 }
    );
  } else {
    // Iconic Philippine / Davao PUJ Jeepney (L ~ 0.86u, W ~ 0.30u, H ~ 0.295u)
    // 1. Lower painted body + classic rounded nose hood + driver cowl
    bodyParts.push({
      geo: createSideProfileExtrusion(
        [
          [-0.41, 0.058],
          [0.41, 0.058],
          [0.425, 0.145],
          [0.395, 0.172],
          [0.215, 0.178],
          [0.155, 0.268],
          [-0.395, 0.268],
          [-0.395, 0.168],
          [-0.41, 0.168],
        ],
        0.288,
        0.008
      ),
      hex: 0xfafcff,
    });
    // 2. Flared Jeepney front wheel fenders
    bodyParts.push({
      geo: makeBox(0.324, 0.026, 0.155, 0, 0.112, 0.285),
      hex: 0xe6ecf2,
    });
    // 3. Bright corrugated galvanized/chrome roof cap + protruding front sun-visor brow
    trimParts.push({
      geo: makeBox(0.306, 0.022, 0.62, 0, 0.278, -0.095),
      hex: 0xe8eef5,
    });
    trimParts.push({
      geo: makeBox(0.292, 0.018, 0.085, 0, 0.266, 0.225, 0.18),
      hex: 0xfbbf24,
    });
    // 4. Illuminated yellow Davao route signboard on roof brow + chrome roof cargo rack ('top-load')
    trimParts.push({
      geo: makeBox(0.185, 0.028, 0.024, 0, 0.292, 0.185),
      hex: 0xfacc15,
    });
    trimParts.push({
      geo: makeBox(0.245, 0.022, 0.36, 0, 0.298, -0.14),
      hex: 0xd8e1eb,
    });
    // 5. Open-air side passenger window bay dark interior + driver windshield + rear open doorway
    trimParts.push({
      geo: makeBox(0.294, 0.068, 0.44, 0, 0.212, -0.135),
      hex: 0x161f2b,
    });
    trimParts.push({
      geo: makeBox(0.256, 0.068, 0.032, 0, 0.216, 0.176, -0.32),
      hex: 0x18283a,
    });
    trimParts.push({
      geo: makeBox(0.145, 0.145, 0.03, 0, 0.165, -0.398),
      hex: 0x151b24,
    });
    // 6. Iconic chrome front bumper, vertical slotted grille, twin hood horse/horn ornaments & rear stepboard ('estribo')
    trimParts.push({
      geo: makeBox(0.32, 0.032, 0.036, 0, 0.066, 0.432),
      hex: 0xeef4fa,
    });
    trimParts.push({
      geo: makeBox(0.175, 0.078, 0.022, 0, 0.118, 0.424),
      hex: 0xe2eaf2,
    });
    trimParts.push({
      geo: makeBox(0.022, 0.034, 0.065, -0.055, 0.188, 0.345),
      hex: 0xf4f7fb,
    });
    trimParts.push({
      geo: makeBox(0.022, 0.034, 0.065, 0.055, 0.188, 0.345),
      hex: 0xf4f7fb,
    });
    // Festive yellow-gold & crimson side beltline stripes, chrome roof grab rails, rear ladder, twin mirror arms & mudflaps
    trimParts.push({
      geo: makeBox(0.298, 0.02, 0.56, 0, 0.152, -0.105),
      hex: 0xfbbf24,
    });
    trimParts.push({
      geo: makeBox(0.301, 0.013, 0.54, 0, 0.128, -0.105),
      hex: 0xdc2626,
    });
    trimParts.push({
      geo: makeBox(0.314, 0.01, 0.52, 0, 0.258, -0.12),
      hex: 0xe2eaf2,
    });
    trimParts.push({
      geo: makeBox(0.352, 0.024, 0.024, 0, 0.205, 0.225),
      hex: 0xd8e1eb,
    });
    trimParts.push({
      geo: makeBox(0.052, 0.108, 0.018, 0.096, 0.214, -0.406),
      hex: 0xd9e2ec,
    });
    trimParts.push({
      geo: makeBox(0.28, 0.02, 0.068, 0, 0.054, -0.432),
      hex: 0xd9e2ec,
    });
    trimParts.push({
      geo: makeBox(0.046, 0.032, 0.008, -0.142, 0.038, 0.212),
      hex: 0x171a1f,
    });
    trimParts.push({
      geo: makeBox(0.046, 0.032, 0.008, 0.142, 0.038, 0.212),
      hex: 0x171a1f,
    });
    // 4 Jeepney wheels
    const wR = 0.054;
    pushWheelAssembly(trimParts, -0.142, wR, 0.285, 0.042);
    pushWheelAssembly(trimParts, 0.142, wR, 0.285, 0.042);
    pushWheelAssembly(trimParts, -0.142, wR, -0.245, 0.042);
    pushWheelAssembly(trimParts, 0.142, wR, -0.245, 0.042);
    // Round twin Jeepney headlights + roof clearance markers + rear brake lights
    headParts.push(
      { geo: makeBox(0.044, 0.036, 0.024, -0.105, 0.122, 0.426), hex: 0xfff6dc },
      { geo: makeBox(0.044, 0.036, 0.024, 0.105, 0.122, 0.426), hex: 0xfff6dc },
      { geo: makeBox(0.14, 0.018, 0.02, 0, 0.292, 0.194), hex: 0xffe58f }
    );
    tailParts.push(
      { geo: makeBox(0.048, 0.032, 0.022, -0.112, 0.108, -0.412), hex: 0xff3b30 },
      { geo: makeBox(0.048, 0.032, 0.022, 0.112, 0.108, -0.412), hex: 0xff3b30 }
    );
  }

  const partCount =
    bodyParts.length + trimParts.length + headParts.length + tailParts.length;

  return {
    kind,
    bodyGeo: mergeColoredParts(bodyParts),
    trimGeo: mergeColoredParts(trimParts),
    headlightGeo: mergeColoredParts(headParts),
    taillightGeo: mergeColoredParts(tailParts),
    partCount,
  };
}

export function classifyTrafficModalZone(
  midX: number,
  midZ: number,
  roadType: RealRoadSegment['t'],
  isSidcBridge: boolean
): TrafficModalZone {
  if (isSidcBridge) return 'sidc_bridge';
  if (midZ <= -3650) return 'tagum';
  if (midZ <= -1450) return 'panabo';
  if (midX > 520 && midZ > -1450) return 'samal';
  if (
    roadType === 'coastal' ||
    roadType === 'trunk' ||
    roadType === 'primary'
  ) {
    return 'davao_arterial';
  }
  return 'davao_feeder';
}

export function buildSampledCorridor(
  seg: RealRoadSegment,
  opts: {
    isSidcBridge?: boolean;
    isOneWay?: boolean;
    isRotundaFlow?: boolean;
    minLen?: number;
    densityOverride?: number;
  } = {}
): SampledTrafficCorridor | null {
  const pts = seg.p;
  if (!pts || pts.length < 2) return null;

  // Subdivide spans longer than 2.8u so pre-cached road/bridge/viaduct elevation vertices track ramps smoothly
  const maxSpan = seg.b === 1 ? 2.2 : 3.4;
  const rawSubdivided: Array<[number, number]> = [pts[0]];
  for (let i = 1; i < pts.length; i++) {
    const prev = rawSubdivided[rawSubdivided.length - 1];
    const dx = pts[i][0] - prev[0];
    const dz = pts[i][1] - prev[1];
    const dist = Math.hypot(dx, dz);
    if (dist < 0.08) continue;
    const steps = Math.max(1, Math.ceil(dist / maxSpan));
    for (let s = 1; s <= steps; s++) {
      const f = s / steps;
      rawSubdivided.push([prev[0] + dx * f, prev[1] + dz * f]);
    }
  }
  if (rawSubdivided.length < 2) return null;

  // For non-bridge roads, keep only the longest contiguous onshore run so pier stubs or misaligned
  // coastal polylines never send vehicles driving into open ocean water.
  let filtered: Array<[number, number]> = rawSubdivided;
  if (seg.b !== 1 && !opts.isSidcBridge) {
    let bestRun: Array<[number, number]> = [];
    let currentRun: Array<[number, number]> = [];
    for (let i = 0; i < rawSubdivided.length; i++) {
      const pt = rawSubdivided[i];
      if (sampleCoastalSignedDistance(pt[0], pt[1]) >= -1.2) {
        currentRun.push(pt);
        if (currentRun.length > bestRun.length) {
          bestRun = currentRun;
        }
      } else {
        currentRun = [];
      }
    }
    filtered = bestRun;
  }
  if (filtered.length < 2) return null;

  const n = filtered.length;
  const pointsXZ = new Float32Array(n * 2);
  const cumLengths = new Float32Array(n);
  let total = 0;

  for (let i = 0; i < n; i++) {
    pointsXZ[i * 2] = filtered[i][0];
    pointsXZ[i * 2 + 1] = filtered[i][1];
    if (i > 0) {
      total += Math.hypot(
        filtered[i][0] - filtered[i - 1][0],
        filtered[i][1] - filtered[i - 1][1]
      );
    }
    cumLengths[i] = total;
  }

  const minLen =
    opts.minLen ??
    (seg.b === 1
      ? 1.5
      : seg.t === 'local'
      ? 4.8
      : seg.t === 'tertiary' || seg.t === 'secondary'
      ? 3.6
      : 3.8);
  if (total < minLen) return null;

  const midIdx = Math.floor(n / 2);
  const midX = pointsXZ[midIdx * 2];
  const midZ = pointsXZ[midIdx * 2 + 1];
  const isSamal = midX > 520 && midZ > -1450;
  const isSidcBridge = Boolean(opts.isSidcBridge);
  const isCoastal = seg.t === 'coastal';
  const modalZone = classifyTrafficModalZone(
    midX,
    midZ,
    seg.t,
    isSidcBridge
  );

  // Calibrated to road half-widths in realGeometry.ts:
  // trunk=0.83, primary/coastal=0.68, secondary=0.53, tertiary=0.39, local=0.28
  const laneOffsetUnits = isSidcBridge
    ? 0.45
    : seg.t === 'trunk'
    ? 0.39
    : isCoastal || seg.t === 'primary'
    ? 0.32
    : seg.t === 'secondary'
    ? 0.26
    : seg.t === 'tertiary'
    ? 0.2
    : 0.14;

  return {
    pointsXZ,
    cumLengths,
    totalLength: total,
    roadType: seg.t,
    isBridge: seg.b === 1,
    isCoastal,
    isSidcBridge,
    isSamal,
    isOneWay: opts.isOneWay,
    isRotundaFlow: opts.isRotundaFlow,
    densityOverride: opts.densityOverride,
    modalZone,
    laneOffsetUnits,
  };
}

/**
 * Evaluates a vehicle's world (X, Z) and forward heading along a sampled corridor at constant
 * arc-length speed, offsetting strictly to the vehicle's RIGHT-HAND lane (Philippine traffic rule)
 * so dir = +1 and dir = -1 vehicles pass cleanly in opposite lanes without head-on overlap.
 */
export function evaluateVehicleCorridorPose(
  corridor: SampledTrafficCorridor,
  initialPhase: number,
  speedUnitsPerSec: number,
  dir: 1 | -1,
  laneOffset: number,
  elapsedSeconds: number
): EvaluatedRoadVehiclePose {
  const total = corridor.totalLength;
  const distTravelled = initialPhase * total + elapsedSeconds * speedUnitsPerSec * dir;
  let s = distTravelled % total;
  if (s < 0) s += total;

  const cum = corridor.cumLengths;
  const count = cum.length;
  let lo = 0;
  let hi = count - 2;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (cum[mid] <= s) lo = mid;
    else hi = mid - 1;
  }

  const segStart = cum[lo];
  const segLen = Math.max(1e-4, cum[lo + 1] - segStart);
  const localT = Math.max(0, Math.min(1, (s - segStart) / segLen));

  const ax = corridor.pointsXZ[lo * 2];
  const az = corridor.pointsXZ[lo * 2 + 1];
  const bx = corridor.pointsXZ[(lo + 1) * 2];
  const bz = corridor.pointsXZ[(lo + 1) * 2 + 1];

  const dx = bx - ax;
  const dz = bz - az;
  const rawLen = Math.hypot(dx, dz) || 1;

  // Actual velocity unit vector of this vehicle
  const dirX = (dx / rawLen) * dir;
  const dirZ = (dz / rawLen) * dir;

  // Right-hand side perpendicular unit vector in Three.js (+X East, -Z North): forward x up = (-dirZ, 0, dirX)
  const rightX = -dirZ;
  const rightZ = dirX;

  const x = ax + dx * localT + rightX * laneOffset;
  const z = az + dz * localT + rightZ * laneOffset;
  const headingRad = Math.atan2(dirX, dirZ);

  return { x, z, dirX, dirZ, headingRad, segIndex: lo, localT };
}

const MOTORBIKE_PALETTE = [
  0xef4444, // Honda Click / XRM Racing Red
  0x2563eb, // Yamaha Mio / Sniper Team Blue
  0xfacc15, // Commuter Cyber Yellow + High-Vis Helmet
  0xf8fafc, // NMAX / PCX Pearl White
  0xf97316, // Repsol / Delivery Bright Tangerine
  0x22c55e, // Raider / Kawasaki Vivid Lime Green
  0x06b6d4, // Electric Aqua Scooter
];

const TRICYCLE_PALETTE = [
  0x2563eb, // Tagum / Davao Barangay Royal Blue TODA Sidecar
  0xdc2626, // Crimson Red TODA Sidecar
  0x16a34a, // Emerald Green TODA Sidecar
  0xfacc15, // Sunshine Yellow Samal / Tagum Sidecar
  0xf97316, // Bright Mandarin TODA Sidecar
  0xf8fafc, // Crisp White & Chrome Sidecar
];

const PAYONG_PALETTE = [
  0x0284c7, // Panabo / Tagum Sky-Blue Tarp Canopy
  0xe11d48, // Fiesta Rose-Crimson Payong Canopy
  0x16a34a, // Tropical Leaf Green Payong Canopy
  0xeab308, // Golden Marigold Payong Canopy
  0xf97316, // Warm Sunburst Orange Payong Canopy
];

const SEDAN_PALETTE = [
  0xf8fafc, // Davao White Metered Taxi (high frequency!)
  0xf8fafc, // Davao White Taxi / Pearl White Vios
  0xdbe2ea, // Metallic Silver
  0x333c48, // Graphite Gray
  0xb91c1c, // Mazda / Vios Soul Red
  0x1d4ed8, // Deep Metallic Blue
];

const SUV_PALETTE = [
  0xf4f7fb, // Pearl White Fortuner
  0x262d36, // Attitude Black Montero
  0xcbd5e1, // Sterling Silver Innova
  0x6b5b4b, // Avant-Garde Bronze
  0x475569, // Gunmetal Titanium
];

const PICKUP_PALETTE = [
  0xea580c, // Ranger Wildtrak Cyber Orange
  0xf8fafc, // Hilux Super White
  0x334155, // Hilux Conquest Dark Gray
  0x991b1b, // Crimson Red Strada
  0xc8d2dc, // Metallic Silver Navara
  0x1e3a8a, // Deep Sapphire Blue
];

const JEEPNEY_PALETTE = [
  0xeab308, // Classic Davao Route Golden Yellow
  0xdc2626, // Festive Sarao Crimson Red
  0x0284c7, // Toril / Sasa Sky-Royal Blue
  0x16a34a, // Buhangin / Calinan Emerald Green
  0xf8fafc, // Davao Modernized White Multicab PUJ
  0xf97316, // Tangerine Sunburst PUJ
];

function pickPaintHex(kind: DavaoVehicleKind, rand: () => number): number {
  const pal =
    kind === 'motorbike'
      ? MOTORBIKE_PALETTE
      : kind === 'tricycle'
      ? TRICYCLE_PALETTE
      : kind === 'payong'
      ? PAYONG_PALETTE
      : kind === 'sedan'
      ? SEDAN_PALETTE
      : kind === 'suv'
      ? SUV_PALETTE
      : kind === 'pickup'
      ? PICKUP_PALETTE
      : JEEPNEY_PALETTE;
  return pal[Math.floor(rand() * pal.length)];
}

/**
 * Selects a vehicle class for a corridor using empirical LTO Region XI, JICA Davao City,
 * and Tagum/Panabo/Samal traffic survey modal splits.
 */
export function chooseVehicleKind(
  corridor: SampledTrafficCorridor,
  rand: () => number
): DavaoVehicleKind {
  const r = rand();
  // Local narrow barangay streets strongly favor motorbikes, sidecars & payong-payong everywhere
  if (corridor.roadType === 'local') {
    if (corridor.modalZone === 'tagum' || corridor.modalZone === 'panabo' || corridor.modalZone === 'samal') {
      if (r < 0.36) return 'tricycle';
      if (r < 0.58) return 'payong';
      if (r < 0.9) return 'motorbike';
      if (r < 0.96) return 'jeepney';
      return 'sedan';
    }
    if (r < 0.42) return 'motorbike';
    if (r < 0.72) return 'tricycle';
    if (r < 0.84) return 'payong';
    if (r < 0.92) return 'jeepney';
    return 'sedan';
  }

  switch (corridor.modalZone) {
    case 'sidc_bridge':
      // Cross-strait extradosed bridge: fast commuter motorbikes, sedans/taxis, SUVs, 4x4 pickups & modernized PUJs
      if (r < 0.34) return 'motorbike';
      if (r < 0.56) return 'sedan';
      if (r < 0.74) return 'suv';
      if (r < 0.92) return 'pickup';
      return 'jeepney';

    case 'tagum':
      // Tagum City ("Tricycle Capital of the Philippines"): famous oversized TODA sidecars, payong-payong & motorbikes
      if (r < 0.32) return 'tricycle';
      if (r < 0.46) return 'payong';
      if (r < 0.76) return 'motorbike';
      if (r < 0.85) return 'jeepney';
      if (r < 0.91) return 'pickup';
      if (r < 0.96) return 'sedan';
      return 'suv';

    case 'panabo':
      // Panabo City, Carmen & Hijo / Banana Beach: heartland of payong-payong canopies, TODA tricycles & motorbikes
      if (r < 0.24) return 'tricycle';
      if (r < 0.42) return 'payong';
      if (r < 0.74) return 'motorbike';
      if (r < 0.84) return 'jeepney';
      if (r < 0.92) return 'pickup';
      if (r < 0.96) return 'sedan';
      return 'suv';

    case 'samal':
      // Island Garden City of Samal (IGACOS): dominated by motorcycles/habal-habal, passenger sidecars & payong-payong
      if (r < 0.26) return 'tricycle';
      if (r < 0.4) return 'payong';
      if (r < 0.76) return 'motorbike';
      if (r < 0.86) return 'jeepney';
      if (r < 0.93) return 'pickup';
      if (r < 0.97) return 'suv';
      return 'sedan';

    case 'davao_arterial':
      // Davao City National Highways & Primary Avenues (J.P. Laurel, MacArthur, Quimpo, Coastal Rd):
      // City ordinance restricts tricycles on main highways (only ~3% at feeder junctions), while motorcycles (~40%),
      // PUJ jeepneys, white taxis/sedans, 4x4 pickups & SUVs dominate!
      if (r < 0.4) return 'motorbike';
      if (r < 0.58) return 'jeepney';
      if (r < 0.74) return 'sedan';
      if (r < 0.87) return 'pickup';
      if (r < 0.97) return 'suv';
      return 'tricycle';

    case 'davao_feeder':
    default:
      // Downtown Davao secondary/tertiary grids, Agdao, Buhangin, Toril, Matina & Calinan feeder streets:
      // Bustling mix of commuter motorbikes, barangay passenger sidecars, payong-payong, PUJs & taxis!
      if (r < 0.36) return 'motorbike';
      if (r < 0.6) return 'tricycle';
      if (r < 0.68) return 'payong';
      if (r < 0.82) return 'jeepney';
      if (r < 0.9) return 'sedan';
      if (r < 0.95) return 'pickup';
      return 'suv';
  }
}

export function buildTrafficFleetSpec(
  allRoads: ReadonlyArray<RealRoadSegment>,
  sidcCorridors: ReadonlyArray<Array<[number, number]>>
): {
  corridors: SampledTrafficCorridor[];
  agents: DavaoTrafficAgent[];
} {
  const rand = makeSeededRand(8021707);
  const corridors: SampledTrafficCorridor[] = [];

  type RegionKey = 'davao' | 'samal' | 'panabo' | 'tagum';
  // Include virtually 100% of arterial, secondary & tertiary corridors across every city so no avenue has empty gaps,
  // plus evenly sampled urban local/barangay corridors across Davao, Samal, Panabo & Tagum!
  const localCaps: Record<RegionKey, number> = {
    davao: 240,
    samal: 80,
    panabo: 95,
    tagum: 120,
  };
  const localPools: Record<RegionKey, RealRoadSegment[]> = {
    davao: [],
    samal: [],
    panabo: [],
    tagum: [],
  };

  const classifyRegion = (mx: number, mz: number): RegionKey => {
    if (mz <= -3650) return 'tagum';
    if (mz <= -1450) return 'panabo';
    if (mx > 520 && mz > -1450) return 'samal';
    return 'davao';
  };

  // 1. Add all valid coastal, trunk, primary, secondary & tertiary corridors directly (zero avenue gaps!)
  //    and collect local neighborhood streets per region for even south-to-north sampling.
  for (let i = 0; i < allRoads.length; i++) {
    const r = allRoads[i];
    const mid = r.p[r.p.length >> 1];
    if (!mid) continue;

    if (
      r.t === 'coastal' ||
      r.t === 'trunk' ||
      r.t === 'primary' ||
      r.t === 'secondary'
    ) {
      // Tagum National Highway Flyover comprises twin one-way divided 2-lane viaduct decks (NB & SB)
      const isTagumFlyoverDeck =
        r.b === 1 &&
        r.t === 'trunk' &&
        mid[0] > 2100 &&
        mid[0] < 2280 &&
        mid[1] < -4050 &&
        mid[1] > -4250;
      const sampled = buildSampledCorridor(
        r,
        isTagumFlyoverDeck
          ? { isOneWay: true, densityOverride: 24 }
          : undefined
      );
      if (sampled) corridors.push(sampled);
    } else if (r.t === 'tertiary') {
      if (mid[0] >= -1850 && mid[0] <= 2850 && mid[1] >= -4800 && mid[1] <= 1550) {
        const sampled = buildSampledCorridor(r);
        if (sampled) corridors.push(sampled);
      }
    } else if (r.t === 'local') {
      if (mid[0] >= -1550 && mid[0] <= 2650 && mid[1] >= -4700 && mid[1] <= 1400) {
        const reg = classifyRegion(mid[0], mid[1]);
        localPools[reg].push(r);
      }
    }
  }

  // 2. Evenly sample local neighborhood/barangay streets across each region
  for (const reg of ['davao', 'samal', 'panabo', 'tagum'] as const) {
    const pool = localPools[reg];
    const cap = localCaps[reg];
    if (pool.length === 0 || cap <= 0) continue;
    const step = Math.max(1, pool.length / (cap * 1.3));
    let added = 0;
    let cursor = 0;
    let lastIdx = -1;
    while (added < cap && Math.floor(cursor) < pool.length) {
      const idx = Math.floor(cursor);
      cursor += step;
      if (idx === lastIdx) continue;
      lastIdx = idx;
      const sampled = buildSampledCorridor(pool[idx]);
      if (sampled && sampled.totalLength >= 5.0) {
        corridors.push(sampled);
        added++;
      }
    }
  }

  // 3. Samal–Davao Connector Bridge (SIDC) continuous 4-lane cross-strait corridors
  for (const pts of sidcCorridors) {
    const sampled = buildSampledCorridor(
      {
        p: pts,
        t: 'trunk',
        b: 1,
        n: 'Samal–Davao Connector Bridge',
      },
      { isSidcBridge: true, densityOverride: 34 }
    );
    if (sampled) corridors.push(sampled);
  }

  // 4. Dedicated multi-lane hero bridge & roundabout circulation streams:
  //    - Bucana Extradosed Bridge (Eastbound & Westbound 2-lane streams across the 5-pylon extradosed span)
  //    - Times Beach Rotunda, Roxas Coastal Rotunda & Limao SIDC Roundabout counter-clockwise multi-lane flow
  const heroMultiLaneFlows: Array<{
    seg: RealRoadSegment;
    density: number;
    rotundaFlow?: boolean;
  }> = [
    // Bucana Extradosed Bridge & Coastal Expressway Eastbound (aligned strictly to paved bridge & headland)
    {
      seg: {
        p: [
          [-133.5, 314.2],
          [-127.3, 313.1],
          [-120.0, 311.9],
          [-111.8, 310.5],
          [-105.8, 309.2],
          [-99.0, 306.4],
          [-92.0, 302.5],
          [-84.1, 298.0],
          [-82.4, 297.0],
          [-69.8, 289.7],
          [-62.0, 285.1],
          [-54.3, 280.6],
          [-46.5, 276.1],
          [-41.7, 273.3],
          [-34.7, 269.2],
          [-25.0, 263.5],
          [-20.1, 259.2],
          [-18.5, 252.5],
          [-18.3, 240.6],
          [-18.1, 228.4],
        ],
        t: 'coastal',
        b: 1,
        n: 'Bucana Bridge Eastbound',
      },
      density: 26,
    },
    // Bucana Extradosed Bridge & Coastal Expressway Westbound (aligned strictly to paved bridge & headland)
    {
      seg: {
        p: [
          [-18.1, 228.4],
          [-18.3, 240.6],
          [-18.5, 252.5],
          [-20.1, 259.2],
          [-25.0, 263.5],
          [-34.7, 269.2],
          [-41.7, 273.3],
          [-46.5, 276.1],
          [-54.3, 280.6],
          [-62.0, 285.1],
          [-69.8, 289.7],
          [-82.4, 297.0],
          [-84.1, 298.0],
          [-92.0, 302.5],
          [-99.0, 306.4],
          [-105.8, 309.2],
          [-111.8, 310.5],
          [-120.0, 311.9],
          [-127.3, 313.1],
          [-133.5, 314.2],
        ],
        t: 'coastal',
        b: 1,
        n: 'Bucana Bridge Westbound',
      },
      density: 26,
    },
    // Times Beach Rotunda — West-to-East Coastal Road through-stream (counter-clockwise southern arc)
    {
      seg: {
        p: [
          [-262.0, 337.2],
          [-244.2, 333.76],
          [-240.2, 333.12],
          [-236.2, 332.98],
          [-233.2, 333.08],
          [-230.8, 333.18],
          [-229.55, 332.95],
          [-228.55, 332.45],
          [-226.4, 331.42],
          [-222.8, 330.08],
          [-218.6, 329.06],
          [-214.3, 328.32],
          [-196.0, 325.4],
        ],
        t: 'coastal',
        b: 0,
        n: 'Times Beach Rotunda Eastbound',
      },
      density: 16,
      rotundaFlow: true,
    },
    // Times Beach Rotunda — East-to-West Coastal Road through-stream (counter-clockwise northern arc)
    {
      seg: {
        p: [
          [-196.0, 324.8],
          [-214.3, 327.66],
          [-218.8, 328.38],
          [-223.4, 328.92],
          [-226.6, 328.88],
          [-228.95, 328.52],
          [-230.35, 328.15],
          [-231.75, 328.55],
          [-232.65, 329.45],
          [-234.15, 330.88],
          [-237.4, 332.02],
          [-240.8, 332.66],
          [-244.2, 333.14],
          [-262.0, 336.5],
        ],
        t: 'coastal',
        b: 0,
        n: 'Times Beach Rotunda Westbound',
      },
      density: 16,
      rotundaFlow: true,
    },
    // Times Beach Rotunda — Tulip Drive Southbound into Eastbound Coastal Road
    {
      seg: {
        p: [
          [-233.2, 310.0],
          [-232.82, 318.1],
          [-232.35, 321.8],
          [-232.18, 325.4],
          [-232.45, 327.95],
          [-232.82, 329.85],
          [-232.55, 331.65],
          [-231.35, 332.85],
          [-229.75, 332.98],
          [-228.55, 332.45],
          [-226.4, 331.42],
          [-222.8, 330.08],
          [-214.3, 328.32],
        ],
        t: 'primary',
        b: 0,
        n: 'Times Beach Tulip Southbound Merge',
      },
      density: 11,
      rotundaFlow: true,
    },
    // Roxas Coastal Rotunda — SW-to-NE Coastal Road through-stream
    {
      seg: {
        p: [
          [40.5, 110.8],
          [50.9, 105.15],
          [53.8, 103.85],
          [56.4, 103.15],
          [58.5, 103.35],
          [59.75, 102.95],
          [60.55, 102.15],
          [61.95, 100.35],
          [63.5, 98.67],
          [65.06, 97.77],
          [75.5, 91.8],
        ],
        t: 'coastal',
        b: 0,
        n: 'Roxas Rotunda NE Stream',
      },
      density: 14,
      rotundaFlow: true,
    },
    // Roxas Coastal Rotunda — NE-to-SW Coastal Road through-stream
    {
      seg: {
        p: [
          [75.1, 91.2],
          [64.72, 97.19],
          [62.92, 98.2],
          [60.55, 98.65],
          [58.65, 98.45],
          [57.15, 98.85],
          [56.25, 99.55],
          [55.9, 100.35],
          [54.5, 101.85],
          [52.6, 103.35],
          [50.6, 104.55],
          [40.1, 110.2],
        ],
        t: 'coastal',
        b: 0,
        n: 'Roxas Rotunda SW Stream',
      },
      density: 14,
      rotundaFlow: true,
    },
    // Limao SIDC Samal Roundabout — Eastbound SIDC landing curving into Samal Circumferential North
    {
      seg: {
        p: [
          [590.5, -289.25],
          [597.15, -288.06],
          [600.25, -287.42],
          [603.2, -286.32],
          [605.35, -285.05],
          [607.15, -284.42],
          [609.05, -284.95],
          [609.95, -286.85],
          [609.05, -288.75],
          [607.55, -290.8],
          [606.75, -294.5],
          [605.8, -302.0],
        ],
        t: 'primary',
        b: 0,
        n: 'Limao SIDC Roundabout Northbound',
      },
      density: 12,
      rotundaFlow: true,
    },
  ];

  for (const h of heroMultiLaneFlows) {
    const sampled = buildSampledCorridor(h.seg, {
      isOneWay: true,
      isRotundaFlow: h.rotundaFlow,
      minLen: 1.5,
      densityOverride: h.density,
    });
    if (sampled) corridors.push(sampled);
  }

  const agents: DavaoTrafficAgent[] = [];
  const slotCounters: Record<DavaoVehicleKind, number> = {
    motorbike: 0,
    tricycle: 0,
    payong: 0,
    jeepney: 0,
    sedan: 0,
    suv: 0,
    pickup: 0,
  };

  for (let c = 0; c < corridors.length; c++) {
    const cor = corridors[c];
    // Lively Philippine street density (~65–95m per vehicle across lanes, denser on hero bridges & rotundas)
    const baseDensity =
      cor.densityOverride ??
      (cor.isSidcBridge
        ? 34
        : cor.isCoastal
        ? Math.min(22, Math.max(5, Math.round(cor.totalLength / 6.8)))
        : cor.roadType === 'trunk' || cor.roadType === 'primary'
        ? Math.min(16, Math.max(3, Math.round(cor.totalLength / 7.5)))
        : cor.roadType === 'secondary'
        ? Math.min(12, Math.max(3, Math.round(cor.totalLength / 8.5)))
        : cor.roadType === 'tertiary'
        ? Math.min(8, Math.max(2, Math.round(cor.totalLength / 9.5)))
        : Math.min(5, Math.max(2, Math.round(cor.totalLength / 11))));

    const isFourLaneAvenue =
      cor.roadType === 'trunk' ||
      cor.roadType === 'primary' ||
      cor.roadType === 'coastal';

    for (let k = 0; k < baseDensity; k++) {
      const dir: 1 | -1 = cor.isOneWay ? 1 : k % 2 === 0 ? 1 : -1;
      const kind = chooseVehicleKind(cor, rand);
      const slot = slotCounters[kind]++;

      // Empirical Philippine modal speed differentials (1.0 u/s = 10 m/s = 36 km/h):
      // - Payong-payong & Passenger Sidecars: ~22–31 km/h (0.62–0.86 u/s)
      // - PUJ Jeepneys: ~32–46 km/h (0.90–1.28 u/s)
      // - Commuter Motorbikes: ~38–58 km/h (1.06–1.62 u/s)
      // - Modern Sedans / SUVs / Pickups: ~43–72 km/h (1.20–2.00 u/s)
      const baseSpeed =
        kind === 'payong'
          ? 0.6 + rand() * 0.2
          : kind === 'tricycle'
          ? 0.66 + rand() * 0.22
          : kind === 'jeepney'
          ? 0.92 + rand() * 0.34
          : kind === 'motorbike'
          ? (cor.roadType === 'local' ? 0.88 : 1.08) + rand() * 0.5
          : cor.isRotundaFlow
          ? 1.15 + rand() * 0.35
          : cor.isSidcBridge || cor.isCoastal || (cor.isOneWay && cor.isBridge)
          ? 1.48 + rand() * 0.48
          : 1.18 + rand() * 0.42;

      // Multi-lane & sub-lane lateral discipline:
      // - On directional rotunda ramp/ring streams, split across two compact circulatory lanes (-0.14 / +0.15)
      //   centered inside the flared Y-ramps and 2-lane roundabout ring!
      // - On one-way 2-lane viaduct/flyover decks (Tagum Flyover), split across left (-0.21) & right (+0.23) lanes!
      // - On 4-lane divided avenues (SIDC, Coastal, Trunk, Primary), slow sidecars & PUJ jeepneys favor outer curb lane,
      //   while cars/SUVs/pickups & motorbikes flow smoothly across both inner & outer lanes!
      let laneOffset: number;
      if (cor.isRotundaFlow) {
        const innerRingLane = -0.14;
        const outerRingLane = 0.15;
        if (kind === 'tricycle' || kind === 'payong' || kind === 'jeepney') {
          laneOffset = outerRingLane;
        } else if (kind === 'motorbike') {
          laneOffset = rand() < 0.48 ? innerRingLane - 0.03 : outerRingLane + 0.04;
        } else {
          laneOffset = k % 2 === 0 ? innerRingLane : outerRingLane;
        }
      } else if (cor.isOneWay && cor.roadType === 'trunk') {
        const fastLane = -0.21;
        const curbLane = 0.23;
        if (kind === 'tricycle' || kind === 'payong') {
          laneOffset = curbLane + 0.04;
        } else if (kind === 'jeepney') {
          laneOffset = rand() < 0.8 ? curbLane : fastLane;
        } else if (kind === 'motorbike') {
          laneOffset =
            rand() < 0.42 ? fastLane - 0.03 : curbLane + (rand() < 0.5 ? -0.04 : 0.05);
        } else {
          laneOffset = k % 2 === 0 ? fastLane : curbLane;
        }
      } else if (isFourLaneAvenue) {
        const innerLane = cor.roadType === 'trunk' ? 0.22 : 0.185;
        const outerLane = cor.roadType === 'trunk' ? 0.54 : 0.455;
        if (kind === 'tricycle' || kind === 'payong') {
          laneOffset = outerLane + 0.035;
        } else if (kind === 'jeepney') {
          laneOffset = rand() < 0.82 ? outerLane : innerLane;
        } else if (kind === 'motorbike') {
          const track = rand();
          laneOffset =
            track < 0.38
              ? innerLane - 0.04
              : track < 0.76
              ? outerLane - 0.05
              : outerLane + 0.055;
        } else {
          laneOffset = rand() < 0.54 ? innerLane : outerLane;
        }
      } else if (cor.roadType === 'local') {
        const factor =
          kind === 'motorbike' ? (k % 4 < 2 ? 0.8 : 1.14) : 1.0;
        laneOffset = cor.laneOffsetUnits * factor;
      } else if (kind === 'tricycle' || kind === 'payong') {
        laneOffset = cor.laneOffsetUnits * 1.18;
      } else if (kind === 'motorbike') {
        laneOffset = cor.laneOffsetUnits * (rand() < 0.52 ? 0.72 : 1.16);
      } else {
        laneOffset = cor.laneOffsetUnits * 0.96;
      }

      const scale =
        kind === 'motorbike'
          ? 1.0 + rand() * 0.14
          : kind === 'tricycle' || kind === 'payong'
          ? 0.98 + rand() * 0.12
          : 0.94 + rand() * 0.12;

      agents.push({
        kind,
        instanceSlot: slot,
        corridorIndex: c,
        initialPhase: (k / baseDensity + rand() * (0.68 / baseDensity)) % 1,
        speedUnitsPerSec: baseSpeed,
        dir,
        laneOffset,
        scale,
        paintHex: pickPaintHex(kind, rand),
      });
    }
  }

  return { corridors, agents };
}

export function createDavaoTrafficSystem(params: {
  allRoads: ReadonlyArray<RealRoadSegment>;
  sidcCorridors: ReadonlyArray<Array<[number, number]>>;
  sampleSidcDeckY: (x: number, z: number, exaggeration: number) => number;
  isSoftwareGl: boolean;
}): DavaoTrafficSystem {
  const { allRoads, sidcCorridors, sampleSidcDeckY, isSoftwareGl } = params;
  const group = new THREE.Group();
  group.name = 'davao-street-traffic';

  const { corridors, agents } = buildTrafficFleetSpec(allRoads, sidcCorridors);

  const kinds: DavaoVehicleKind[] = [
    'motorbike',
    'tricycle',
    'payong',
    'jeepney',
    'sedan',
    'suv',
    'pickup',
  ];

  const paintMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: 0.34,
    metalness: 0.22,
    envMapIntensity: 0.85,
  });

  const trimMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: 0.58,
    metalness: 0.24,
    envMapIntensity: 0.65,
  });

  const headlightMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    emissive: new THREE.Color(0xfff7e2),
    emissiveIntensity: 0.42,
    roughness: 0.16,
    metalness: 0.04,
  });

  const taillightMat = new THREE.MeshStandardMaterial({
    color: 0xff2620,
    vertexColors: true,
    emissive: new THREE.Color(0xff1a18),
    emissiveIntensity: 0.52,
    roughness: 0.2,
    metalness: 0.04,
  });

  const createVehicleShadowTexture = (): THREE.Texture => {
    const size = 64;
    if (typeof document !== 'undefined') {
      const canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        const g = ctx.createRadialGradient(
          size * 0.5,
          size * 0.5,
          size * 0.08,
          size * 0.5,
          size * 0.5,
          size * 0.49
        );
        g.addColorStop(0.0, 'rgba(8, 12, 18, 0.92)');
        g.addColorStop(0.55, 'rgba(8, 12, 18, 0.58)');
        g.addColorStop(0.84, 'rgba(8, 12, 18, 0.18)');
        g.addColorStop(1.0, 'rgba(8, 12, 18, 0.0)');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, size, size);
        const tex = new THREE.CanvasTexture(canvas);
        tex.needsUpdate = true;
        return tex;
      }
    }
    const data = new Uint8Array(size * size * 4);
    const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
    tex.needsUpdate = true;
    return tex;
  };

  const createHeadlightBeamTexture = (): THREE.Texture => {
    const w = 64;
    const h = 128;
    if (typeof document !== 'undefined') {
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.clearRect(0, 0, w, h);
        // Twin overlapping forward headlamp cones (v=0 near bumper -> v=1 far ahead on asphalt)
        for (const cx of [w * 0.36, w * 0.64]) {
          const grad = ctx.createRadialGradient(cx, h * 0.92, 1.5, cx, h * 0.42, h * 0.54);
          grad.addColorStop(0.0, 'rgba(255, 250, 232, 0.85)');
          grad.addColorStop(0.32, 'rgba(255, 244, 210, 0.42)');
          grad.addColorStop(0.72, 'rgba(255, 238, 190, 0.12)');
          grad.addColorStop(1.0, 'rgba(255, 238, 190, 0.0)');
          ctx.fillStyle = grad;
          ctx.fillRect(0, 0, w, h);
        }
        const tex = new THREE.CanvasTexture(canvas);
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.needsUpdate = true;
        return tex;
      }
    }
    const data = new Uint8Array(w * h * 4);
    const tex = new THREE.DataTexture(data, w, h, THREE.RGBAFormat);
    tex.needsUpdate = true;
    return tex;
  };

  const shadowTex = createVehicleShadowTexture();
  const shadowGeo = new THREE.PlaneGeometry(1, 1);
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowMat = new THREE.MeshBasicMaterial({
    map: shadowTex,
    transparent: true,
    opacity: 0.44,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });

  // Single shared additive InstancedMesh for crisp night forward headlight road cones (1 draw call total!)
  const beamTex = createHeadlightBeamTexture();
  const beamGeo = new THREE.PlaneGeometry(0.58, 1.85);
  beamGeo.rotateX(-Math.PI / 2);
  beamGeo.translate(0, 0, 1.12); // Projects forward (+Z) ahead of front bumper
  const beamMat = new THREE.MeshBasicMaterial({
    map: beamTex,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -3,
  });
  const MAX_HEADLIGHT_BEAMS = 900;
  const headlightBeamInst = new THREE.InstancedMesh(
    beamGeo,
    beamMat,
    MAX_HEADLIGHT_BEAMS
  );
  headlightBeamInst.count = 0;
  headlightBeamInst.frustumCulled = false;
  headlightBeamInst.renderOrder = 2;
  group.add(headlightBeamInst);

  const shadowDimensions: Record<DavaoVehicleKind, readonly [number, number]> = {
    motorbike: [0.24, 0.54],
    tricycle: [0.48, 0.64],
    payong: [0.5, 0.66],
    jeepney: [0.39, 0.96],
    sedan: [0.33, 0.72],
    suv: [0.36, 0.78],
    pickup: [0.37, 0.84],
  };

  interface ClassMeshes {
    geos: VehicleClassGeometries;
    bodyInst: THREE.InstancedMesh;
    trimInst: THREE.InstancedMesh;
    headInst: THREE.InstancedMesh;
    tailInst: THREE.InstancedMesh;
    shadowInst: THREE.InstancedMesh;
    shadowSize: readonly [number, number];
    capacity: number;
    activeCount: number;
    activeShadowCount: number;
  }

  const kindToIdx: Record<DavaoVehicleKind, number> = {
    motorbike: 0,
    tricycle: 1,
    payong: 2,
    jeepney: 3,
    sedan: 4,
    suv: 5,
    pickup: 6,
  };

  const classList: ClassMeshes[] = [];
  const colorScratch = new THREE.Color();

  for (const kind of kinds) {
    const classAgents = agents.filter((a) => a.kind === kind);
    const cap = Math.max(1, classAgents.length);
    const geos = buildVehicleClassGeometries(kind);

    const bodyInst = new THREE.InstancedMesh(geos.bodyGeo, paintMat, cap);
    const trimInst = new THREE.InstancedMesh(geos.trimGeo, trimMat, cap);
    const headInst = new THREE.InstancedMesh(geos.headlightGeo, headlightMat, cap);
    const tailInst = new THREE.InstancedMesh(geos.taillightGeo, taillightMat, cap);
    const shadowInst = new THREE.InstancedMesh(shadowGeo, shadowMat, cap);

    bodyInst.count = 0;
    trimInst.count = 0;
    headInst.count = 0;
    tailInst.count = 0;
    shadowInst.count = 0;

    bodyInst.castShadow = !isSoftwareGl;
    trimInst.castShadow = !isSoftwareGl;
    shadowInst.renderOrder = 1;

    // Vehicles move dynamically across 59 km; active-radius compaction limits drawn instances to nearby streets
    bodyInst.frustumCulled = false;
    trimInst.frustumCulled = false;
    headInst.frustumCulled = false;
    tailInst.frustumCulled = false;
    shadowInst.frustumCulled = false;

    // Allocate instanceColor buffer up front so active compaction can write RGB directly
    colorScratch.setHex(0xffffff);
    bodyInst.setColorAt(0, colorScratch);

    group.add(shadowInst, bodyInst, trimInst, headInst, tailInst);
    classList.push({
      geos,
      bodyInst,
      trimInst,
      headInst,
      tailInst,
      shadowInst,
      shadowSize: shadowDimensions[kind],
      capacity: cap,
      activeCount: 0,
      activeShadowCount: 0,
    });
  }

  // Precompute agent kind index & linear RGB paint values once at startup
  const agentKindIdx = new Uint8Array(agents.length);
  const agentPaintRGB = new Float32Array(agents.length * 3);
  for (let i = 0; i < agents.length; i++) {
    const ag = agents[i];
    agentKindIdx[i] = kindToIdx[ag.kind];
    colorScratch.setHex(ag.paintHex);
    agentPaintRGB[i * 3] = colorScratch.r;
    agentPaintRGB[i * 3 + 1] = colorScratch.g;
    agentPaintRGB[i * 3 + 2] = colorScratch.b;
  }

  // Precompute per-corridor XZ bounding circles & agent index lists for fast spatial culling
  const corCenterX = new Float32Array(corridors.length);
  const corCenterZ = new Float32Array(corridors.length);
  const corRadius = new Float32Array(corridors.length);
  const corAgentIndices: number[][] = Array.from(
    { length: corridors.length },
    () => []
  );

  for (let c = 0; c < corridors.length; c++) {
    const pts = corridors[c].pointsXZ;
    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (let p = 0; p < pts.length; p += 2) {
      const x = pts[p];
      const z = pts[p + 1];
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (z < minZ) minZ = z;
      if (z > maxZ) maxZ = z;
    }
    const cx = (minX + maxX) * 0.5;
    const cz = (minZ + maxZ) * 0.5;
    corCenterX[c] = cx;
    corCenterZ[c] = cz;
    corRadius[c] = Math.hypot(maxX - minX, maxZ - minZ) * 0.5 + 2.0;
  }
  for (let i = 0; i < agents.length; i++) {
    corAgentIndices[agents[i].corridorIndex].push(i);
  }

  const sampleRoadSurfaceY = (
    cor: SampledTrafficCorridor,
    px: number,
    pz: number,
    exaggeration: number
  ): number => {
    if (cor.isSidcBridge) {
      // sampleSidcDeckY includes a legacy +0.12 offset; subtract 0.095 so tires roll flush on bridge asphalt
      return sampleSidcDeckY(px, pz, exaggeration) - 0.095;
    }

    const overRiver = isInsideAnyRiverWater(px, pz, 0.35);
    const riverDeckMin = overRiver
      ? sampleRiverWaterSurfaceWorldY(px, pz, exaggeration) + 0.56
      : 0.12;

    if (cor.isCoastal) {
      const bucana = sampleBucanaBridgeProfile(px, pz, exaggeration);
      if (bucana.bridgeBlend > 0.001) {
        return Math.max(riverDeckMin, bucana.deckY) + 0.008;
      }
      const coastalAtGrade = sampleCoastalAtGradeFactor(px, pz);
      const renderedY = sampleRenderedTerrainWorldY(px, pz, exaggeration);
      const elevatedY = Math.max(riverDeckMin, 1.12, renderedY + 0.34);
      const atGradeY = Math.max(
        riverDeckMin,
        sampleRotundaRoadwayWorldY(px, pz, exaggeration)
      );
      return elevatedY * (1 - coastalAtGrade) + atGradeY * coastalAtGrade + 0.008;
    }

    const nearRotunda =
      Math.hypot(px - -230.35, pz - 330.65) < 19.5 ||
      Math.hypot(px - 58.35, pz - 100.95) < 15.0 ||
      Math.hypot(px - 607.55, pz - -286.85) < 15.0 ||
      (px >= 146 && px <= 160 && pz >= -70 && pz <= -25);
    if (nearRotunda && !cor.isBridge) {
      return (
        Math.max(
          riverDeckMin,
          sampleRotundaRoadwayWorldY(px, pz, exaggeration)
        ) + 0.008
      );
    }

    const renderedY = sampleRenderedTerrainWorldY(px, pz, exaggeration);
    const lift =
      cor.roadType === 'trunk'
        ? 0.16
        : cor.roadType === 'primary'
        ? 0.14
        : cor.roadType === 'secondary'
        ? 0.12
        : 0.09;
    const bridgeMin = Math.max(riverDeckMin, cor.isBridge ? 1.15 : 0.12);
    const flyoverLift = cor.isBridge
      ? sampleTagumFlyoverProfile(px, pz).liftUnits
      : 0;
    return Math.max(bridgeMin, renderedY + lift) + flyoverLift + 0.004;
  };

  // Lazy per-corridor elevation cache: computed only when a corridor enters active camera range!
  const corridorVertexY: Float32Array[] = corridors.map(
    (c) => new Float32Array(c.cumLengths.length)
  );
  const corridorYValid = new Uint8Array(corridors.length);
  let cachedExaggeration = Number.NaN;

  const ensureCorridorVertexY = (c: number, exaggeration: number): Float32Array => {
    const yArr = corridorVertexY[c];
    if (corridorYValid[c] === 1) return yArr;
    const cor = corridors[c];
    const n = yArr.length;
    for (let i = 0; i < n; i++) {
      yArr[i] = sampleRoadSurfaceY(
        cor,
        cor.pointsXZ[i * 2],
        cor.pointsXZ[i * 2 + 1],
        exaggeration
      );
    }
    corridorYValid[c] = 1;
    return yArr;
  };

  // Pre-allocated transform scratch (zero GC in animation loop!)
  const dummy = new THREE.Object3D();
  dummy.rotation.order = 'YXZ';
  const shadowDummy = new THREE.Object3D();
  shadowDummy.rotation.order = 'YXZ';
  let visibleState = true;

  const update = (
    elapsedSeconds: number,
    nightStrength: number,
    exaggeration: number,
    cameraPos?: { x: number; y?: number; z: number }
  ) => {
    if (!visibleState || agents.length === 0) return;

    if (Math.abs(exaggeration - cachedExaggeration) > 1e-4) {
      corridorYValid.fill(0);
      cachedExaggeration = exaggeration;
    }

    // Daytime subtle DRL/reflector sheen -> Dusk/Sunset/Night crisp white headlamps & vivid ruby taillights!
    headlightMat.emissiveIntensity = 0.4 + nightStrength * 5.8;
    taillightMat.emissiveIntensity = 0.5 + nightStrength * 5.2;
    shadowMat.opacity = 0.44 - nightStrength * 0.22;
    const showBeams = nightStrength > 0.08;
    beamMat.opacity = showBeams ? Math.min(0.46, (nightStrength - 0.06) * 0.55) : 0;
    let activeBeamCount = 0;

    for (let k = 0; k < classList.length; k++) {
      classList[k].activeCount = 0;
      classList[k].activeShadowCount = 0;
    }

    const hasCam = cameraPos !== undefined;
    const camX = cameraPos ? cameraPos.x : 0;
    const camZ = cameraPos ? cameraPos.z : 0;
    const camY = cameraPos?.y ?? 15;
    // Render 100% of vehicles within 3.6 km – 7.5 km around the camera (beyond this, a 4m car is < 0.5 px)
    const activeRadius = hasCam
      ? Math.min(750, Math.max(360, camY * 10 + 250))
      : 1e9;
    const shadowMaxDistSq = 185 * 185;
    const beamMaxDistSq = 180 * 180;

    for (let c = 0; c < corridors.length; c++) {
      if (hasCam) {
        const dx = corCenterX[c] - camX;
        const dz = corCenterZ[c] - camZ;
        const limit = activeRadius + corRadius[c];
        if (dx * dx + dz * dz > limit * limit) continue;
      }

      const cor = corridors[c];
      const yArr = ensureCorridorVertexY(c, exaggeration);
      const indices = corAgentIndices[c];

      for (let j = 0; j < indices.length; j++) {
        const agIdx = indices[j];
        const ag = agents[agIdx];
        const meshes = classList[agentKindIdx[agIdx]];

        const pose = evaluateVehicleCorridorPose(
          cor,
          ag.initialPhase,
          ag.speedUnitsPerSec,
          ag.dir,
          ag.laneOffset,
          elapsedSeconds
        );

        if (hasCam) {
          const vx = pose.x - camX;
          const vz = pose.z - camZ;
          if (vx * vx + vz * vz > activeRadius * activeRadius) continue;
        }

        const slot = meshes.activeCount;
        if (slot >= meshes.capacity) continue;
        meshes.activeCount = slot + 1;

        const segIdx = pose.segIndex;
        const y0 = yArr[segIdx];
        const y1 = yArr[segIdx + 1];
        const yCenter = y0 + (y1 - y0) * pose.localT;
        const segLen = Math.max(
          0.1,
          cor.cumLengths[segIdx + 1] - cor.cumLengths[segIdx]
        );
        const dyForward = (y1 - y0) * ag.dir;
        // In YXZ Euler with local +Z forward: negative X rotation pitches nose (+Z) UP on climbs!
        const slopePitch = -Math.atan2(dyForward, segLen);
        const clampedPitch = Math.max(-0.22, Math.min(0.22, slopePitch));

        dummy.position.set(pose.x, yCenter, pose.z);
        dummy.rotation.set(clampedPitch, pose.headingRad, 0);
        dummy.scale.setScalar(ag.scale);
        dummy.updateMatrix();

        meshes.bodyInst.setMatrixAt(slot, dummy.matrix);
        meshes.trimInst.setMatrixAt(slot, dummy.matrix);
        meshes.headInst.setMatrixAt(slot, dummy.matrix);
        meshes.tailInst.setMatrixAt(slot, dummy.matrix);
        if (meshes.bodyInst.instanceColor) {
          const cOff = agIdx * 3;
          meshes.bodyInst.instanceColor.setXYZ(
            slot,
            agentPaintRGB[cOff],
            agentPaintRGB[cOff + 1],
            agentPaintRGB[cOff + 2]
          );
        }

        const distSq = hasCam
          ? (pose.x - camX) * (pose.x - camX) + (pose.z - camZ) * (pose.z - camZ)
          : 0;
        if (distSq <= shadowMaxDistSq) {
          const sSlot = meshes.activeShadowCount++;
          shadowDummy.position.set(pose.x, yCenter + 0.005, pose.z);
          shadowDummy.rotation.set(clampedPitch, pose.headingRad, 0);
          shadowDummy.scale.set(
            meshes.shadowSize[0] * ag.scale,
            1,
            meshes.shadowSize[1] * ag.scale
          );
          shadowDummy.updateMatrix();
          meshes.shadowInst.setMatrixAt(sSlot, shadowDummy.matrix);
        }

        if (
          showBeams &&
          distSq <= beamMaxDistSq &&
          activeBeamCount < MAX_HEADLIGHT_BEAMS
        ) {
          const bSlot = activeBeamCount++;
          const beamWidthScale =
            ag.kind === 'motorbike'
              ? 0.56
              : ag.kind === 'tricycle' || ag.kind === 'payong'
              ? 0.78
              : 1.0;
          shadowDummy.position.set(pose.x, yCenter + 0.012, pose.z);
          shadowDummy.rotation.set(clampedPitch, pose.headingRad, 0);
          shadowDummy.scale.set(
            beamWidthScale * ag.scale,
            1,
            (ag.kind === 'motorbike' ? 0.78 : 1.0) * ag.scale
          );
          shadowDummy.updateMatrix();
          headlightBeamInst.setMatrixAt(bSlot, shadowDummy.matrix);
        }
      }
    }

    headlightBeamInst.count = activeBeamCount;
    if (activeBeamCount > 0) {
      headlightBeamInst.instanceMatrix.clearUpdateRanges();
      headlightBeamInst.instanceMatrix.addUpdateRange(0, activeBeamCount * 16);
      headlightBeamInst.instanceMatrix.needsUpdate = true;
    }

    for (let k = 0; k < classList.length; k++) {
      const m = classList[k];
      const n = m.activeCount;
      const sn = m.activeShadowCount;
      m.bodyInst.count = n;
      m.trimInst.count = n;
      m.headInst.count = n;
      m.tailInst.count = n;
      m.shadowInst.count = sn;

      if (n > 0) {
        m.bodyInst.instanceMatrix.clearUpdateRanges();
        m.bodyInst.instanceMatrix.addUpdateRange(0, n * 16);
        m.bodyInst.instanceMatrix.needsUpdate = true;

        m.trimInst.instanceMatrix.clearUpdateRanges();
        m.trimInst.instanceMatrix.addUpdateRange(0, n * 16);
        m.trimInst.instanceMatrix.needsUpdate = true;

        m.headInst.instanceMatrix.clearUpdateRanges();
        m.headInst.instanceMatrix.addUpdateRange(0, n * 16);
        m.headInst.instanceMatrix.needsUpdate = true;

        m.tailInst.instanceMatrix.clearUpdateRanges();
        m.tailInst.instanceMatrix.addUpdateRange(0, n * 16);
        m.tailInst.instanceMatrix.needsUpdate = true;

        if (m.bodyInst.instanceColor) {
          m.bodyInst.instanceColor.clearUpdateRanges();
          m.bodyInst.instanceColor.addUpdateRange(0, n * 3);
          m.bodyInst.instanceColor.needsUpdate = true;
        }
      }
      if (sn > 0) {
        m.shadowInst.instanceMatrix.clearUpdateRanges();
        m.shadowInst.instanceMatrix.addUpdateRange(0, sn * 16);
        m.shadowInst.instanceMatrix.needsUpdate = true;
      }
    }
  };

  const setVisible = (visible: boolean) => {
    visibleState = visible;
    group.visible = visible;
  };

  const dispose = () => {
    for (const m of classList) {
      m.bodyInst.dispose();
      m.trimInst.dispose();
      m.headInst.dispose();
      m.tailInst.dispose();
      m.shadowInst.dispose();
      m.geos.bodyGeo.dispose();
      m.geos.trimGeo.dispose();
      m.geos.headlightGeo.dispose();
      m.geos.taillightGeo.dispose();
    }
    headlightBeamInst.dispose();
    beamGeo.dispose();
    beamMat.dispose();
    beamTex.dispose();
    shadowGeo.dispose();
    shadowMat.dispose();
    shadowTex.dispose();
    paintMat.dispose();
    trimMat.dispose();
    headlightMat.dispose();
    taillightMat.dispose();
  };

  return {
    group,
    agents,
    corridors,
    update,
    setVisible,
    dispose,
  };
}
