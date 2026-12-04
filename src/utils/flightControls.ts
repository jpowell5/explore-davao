import type {
  FlightSpeed,
  FreeFlightAction,
  FreeFlightSpeedMode,
} from '../types/explorer';
import { WORLD_METERS_PER_UNIT } from '../scene/davaoGeo';

/**
 * Full 3D rendered world boundary in local world units (1 unit = 10 meters):
 * - West (-X = -3890): Mount Apo Summit & volcanic highlands (125.260°E)
 * - East (+X = +3280): East Samal, Hijo Bay & Maco coastal hills (125.908°E)
 * - North (-Z = -4880): Tagum City ("Palm City"), Mankilam Capitol & Apokon (7.514°N)
 * - South (+Z = +1715): Kaputian Peninsula & Talikud Island coral sanctuary (6.918°N)
 */
export const FLYOVER_WORLD_BOUNDS = {
  minX: -3890,
  maxX: 3280,
  minZ: -4880,
  maxZ: 1715,
  maxAltitudeUnits: 650, // 6,500 meters ASL
} as const;

export const FREE_FLIGHT_SPEED_MULTIPLIER: Record<FreeFlightSpeedMode, number> = {
  precision: 0.55,
  cruise: 1.0,
  rapid: 2.75,
};

export function speedModeToFlightSpeed(mode: FreeFlightSpeedMode): FlightSpeed {
  if (mode === 'precision') return 'scenic';
  if (mode === 'rapid') return 'quick';
  return 'normal';
}

export function flightSpeedToSpeedMode(speed: FlightSpeed): FreeFlightSpeedMode {
  if (speed === 'scenic') return 'precision';
  if (speed === 'quick') return 'rapid';
  return 'cruise';
}

export interface Vec3Like {
  x: number;
  y: number;
  z: number;
}

export function isEditableElement(
  tagName?: string | null,
  isContentEditable?: boolean
): boolean {
  if (isContentEditable) return true;
  if (!tagName) return false;
  const upper = tagName.toUpperCase();
  return (
    upper === 'INPUT' ||
    upper === 'TEXTAREA' ||
    upper === 'SELECT'
  );
}

/**
 * Maps physical keyboard events to semantic free-flight actions:
 * - WASD / Arrow keys: horizontal flight & strafing
 * - Q / E: heading rotation left / right (preserved per user preference)
 * - R / F (primary ergonomic vertical pair right next to E/D), plus +/-, [ / ], and PageUp / PageDown:
 *   finely incremental elevation climb / descent
 * - Shift: boost multiplier
 */
export function mapKeyboardEventToFlightAction(
  code: string,
  key: string
): FreeFlightAction | null {
  switch (code) {
    case 'KeyW':
    case 'ArrowUp':
      return 'forward';
    case 'KeyS':
    case 'ArrowDown':
      return 'backward';
    case 'KeyA':
    case 'ArrowLeft':
      return 'left';
    case 'KeyD':
    case 'ArrowRight':
      return 'right';
    case 'KeyQ':
      return 'turnLeft';
    case 'KeyE':
      return 'turnRight';
    case 'KeyR':
    case 'PageUp':
    case 'Equal':
    case 'NumpadAdd':
    case 'BracketRight':
      return 'climb';
    case 'KeyF':
    case 'PageDown':
    case 'Minus':
    case 'NumpadSubtract':
    case 'BracketLeft':
      return 'descend';
    case 'ShiftLeft':
    case 'ShiftRight':
      return 'boost';
  }

  switch (key) {
    case 'w':
    case 'W':
    case 'ArrowUp':
      return 'forward';
    case 's':
    case 'S':
    case 'ArrowDown':
      return 'backward';
    case 'a':
    case 'A':
    case 'ArrowLeft':
      return 'left';
    case 'd':
    case 'D':
    case 'ArrowRight':
      return 'right';
    case 'q':
    case 'Q':
      return 'turnLeft';
    case 'e':
    case 'E':
      return 'turnRight';
    case 'r':
    case 'R':
    case 'PageUp':
    case '+':
    case '=':
    case ']':
      return 'climb';
    case 'f':
    case 'F':
    case 'PageDown':
    case '-':
    case '_':
    case '[':
      return 'descend';
    case 'Shift':
      return 'boost';
    default:
      return null;
  }
}

export function hasMovementFlightAction(
  actions: ReadonlySet<FreeFlightAction>
): boolean {
  for (const act of actions) {
    if (act !== 'boost') return true;
  }
  return false;
}

/**
 * Computes altitude-adaptive horizontal cruise speed in world units/second (1 unit = 10m).
 * Low street-level flight glides smoothly over blocks (~200-320 m/s), while high-altitude vistas
 * accelerate up to ~3.2 km/s (or ~7.5 km/s with Rapid/Shift) so crossing all 59 km from Samal
 * across Davao City and Malagos to Mount Apo is effortless.
 */
export function computeFreeFlightSpeedUnits(
  eyeHeightAboveGroundMeters: number,
  rangeMeters: number,
  speedMode: FreeFlightSpeedMode,
  boostActive: boolean
): number {
  const effectiveMeters = Math.max(
    90,
    eyeHeightAboveGroundMeters,
    rangeMeters * 0.44
  );
  const baseUnitsPerSec = Math.min(
    320,
    Math.max(20, 18 + effectiveMeters * 0.062)
  );
  const modeMult = FREE_FLIGHT_SPEED_MULTIPLIER[speedMode] ?? 1.0;
  const boostMult = boostActive ? 2.25 : 1.0;
  return baseUnitsPerSec * modeMult * boostMult;
}

/**
 * Responsive elevation step in meters for a single tap/click of R / F (or + / - / PgUp / PgDn):
 * - Slow (precision): 4.0 m near ground -> 10.0 m mid -> 25.0 m high
 * - Cruise: 10.0 m near ground -> 25.0 m mid -> 65.0 m high
 * - Rapid: 24.0 m near ground -> 60.0 m mid -> 150.0 m high
 */
export function computeIncrementalElevationStepMeters(
  eyeHeightAboveGroundMeters: number,
  speedMode: FreeFlightSpeedMode,
  boostActive: boolean
): number {
  const agl = Math.max(0, eyeHeightAboveGroundMeters);
  let baseMeters: number;
  if (speedMode === 'precision') {
    baseMeters = agl < 180 ? 4.0 : agl < 900 ? 10.0 : 25.0;
  } else if (speedMode === 'rapid') {
    baseMeters = agl < 180 ? 24.0 : agl < 900 ? 60.0 : 150.0;
  } else {
    baseMeters = agl < 180 ? 10.0 : agl < 900 ? 25.0 : 65.0;
  }
  return baseMeters * (boostActive ? 2.4 : 1.0);
}

/**
 * Brisk vertical climb/descent speed in world units/sec (1 unit = 10m) when holding R / F:
 * scales smoothly from ~65 m/s in Cruise near ground up to multi-km regional altitudes so
 * climbing and descending with R and F feels snappy and effortless.
 */
export function computeVerticalClimbSpeedUnits(
  eyeHeightAboveGroundMeters: number,
  speedMode: FreeFlightSpeedMode,
  boostActive: boolean
): number {
  const agl = Math.max(2.5, eyeHeightAboveGroundMeters);
  const baseUnitsPerSec = Math.min(165, 6.5 + agl * 0.055);
  const modeMult =
    speedMode === 'precision' ? 0.5 : speedMode === 'rapid' ? 2.35 : 1.0;
  return baseUnitsPerSec * modeMult * (boostActive ? 2.4 : 1.0);
}

export interface IncrementalElevationStepParams {
  target: Vec3Like;
  eye: Vec3Like;
  direction: 1 | -1;
  speedMode: FreeFlightSpeedMode;
  boostActive?: boolean;
  exaggeration: number;
  sampleGroundWorldY: (x: number, z: number, exaggeration: number) => number;
}

export interface IncrementalElevationStepResult {
  target: Vec3Like;
  eye: Vec3Like;
  stepMeters: number;
}

/**
 * Applies an exact incremental vertical step to both camera eye.y and look-target.y in lockstep,
 * preserving camera pitch/tilt while guarding minimum clearance (2.5 m / 0.25 world units above ground/water).
 */
export function applyIncrementalElevationStep({
  target,
  eye,
  direction,
  speedMode,
  boostActive = false,
  exaggeration,
  sampleGroundWorldY,
}: IncrementalElevationStepParams): IncrementalElevationStepResult {
  const eyeGroundY = Math.max(0, sampleGroundWorldY(eye.x, eye.z, exaggeration));
  const targetGroundY = Math.max(
    0,
    sampleGroundWorldY(target.x, target.z, exaggeration)
  );
  const aglMeters = Math.max(
    0,
    (eye.y - eyeGroundY) * WORLD_METERS_PER_UNIT
  );
  const stepMeters = computeIncrementalElevationStepMeters(
    aglMeters,
    speedMode,
    boostActive
  );
  const requestedDeltaUnits =
    (direction * stepMeters) / WORLD_METERS_PER_UNIT;

  const minEyeY = eyeGroundY + 0.25; // 2.5 m minimum clearance
  const maxEyeY = FLYOVER_WORLD_BOUNDS.maxAltitudeUnits + 220;
  const clampedEyeY = clampVal(eye.y + requestedDeltaUnits, minEyeY, maxEyeY);
  const appliedDeltaUnits = clampedEyeY - eye.y;

  const nextTargetY = clampVal(
    target.y + appliedDeltaUnits,
    Math.min(target.y, targetGroundY - 80),
    FLYOVER_WORLD_BOUNDS.maxAltitudeUnits
  );

  return {
    target: { x: target.x, y: nextTargetY, z: target.z },
    eye: { x: eye.x, y: clampedEyeY, z: eye.z },
    stepMeters: Math.abs(appliedDeltaUnits * WORLD_METERS_PER_UNIT),
  };
}

export interface AdvanceFreeFlightParams {
  target: Vec3Like;
  eye: Vec3Like;
  activeActions: ReadonlySet<FreeFlightAction>;
  dtSeconds: number;
  speedMode: FreeFlightSpeedMode;
  exaggeration: number;
  sampleGroundWorldY: (x: number, z: number, exaggeration: number) => number;
}

export interface AdvanceFreeFlightResult {
  target: Vec3Like;
  eye: Vec3Like;
  moved: boolean;
}

function clampVal(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

/**
 * Advances the 3D camera eye and orbit look-target smoothly across the entire rendered world
 * using WASD / Arrow directional inputs, Q/E yaw banking, and R/F vertical climb/descent,
 * automatically contouring above terrain ridges (Shrine Hills, Puting Bato, Malagos, Mt. Apo)
 * and clamping cleanly to the 58.9 km x 36.6 km rendered terrain perimeter.
 */
export function advanceFreeFlightPose({
  target,
  eye,
  activeActions,
  dtSeconds,
  speedMode,
  exaggeration,
  sampleGroundWorldY,
}: AdvanceFreeFlightParams): AdvanceFreeFlightResult {
  if (!hasMovementFlightAction(activeActions) || dtSeconds <= 0) {
    return {
      target: { ...target },
      eye: { ...eye },
      moved: false,
    };
  }

  const dt = clampVal(dtSeconds, 0.001, 0.48);
  let nextEyeX = eye.x;
  let nextEyeY = eye.y;
  let nextEyeZ = eye.z;
  let nextTargetX = target.x;
  let nextTargetY = target.y;
  let nextTargetZ = target.z;

  // 1. Apply smooth Q / E heading turn around camera eye so forward flight steers naturally
  const turnInput =
    (activeActions.has('turnRight') ? 1 : 0) -
    (activeActions.has('turnLeft') ? 1 : 0);
  if (turnInput !== 0) {
    const yawMult =
      speedMode === 'precision' ? 0.72 : speedMode === 'rapid' ? 1.48 : 1.0;
    const yawRateRad = 1.15 * yawMult;
    const angle = -turnInput * yawRateRad * dt;
    const cosA = Math.cos(angle);
    const sinA = Math.sin(angle);
    const relX = nextTargetX - nextEyeX;
    const relZ = nextTargetZ - nextEyeZ;
    // Rotate horizontal look vector around +Y axis
    nextTargetX = nextEyeX + relX * cosA + relZ * sinA;
    nextTargetZ = nextEyeZ - relX * sinA + relZ * cosA;
  }

  // 2. Compute horizontal forward and right unit vectors in Three.js (+X East, -Z North)
  let lookDX = nextTargetX - nextEyeX;
  let lookDZ = nextTargetZ - nextEyeZ;
  let horizLen = Math.hypot(lookDX, lookDZ);
  if (horizLen < 1e-4) {
    lookDX = 0;
    lookDZ = -1;
    horizLen = 1;
  }
  const fwdX = lookDX / horizLen;
  const fwdZ = lookDZ / horizLen;
  // Right-handed cross product: forward (fwdX, 0, fwdZ) x up (0, 1, 0) = (-fwdZ, 0, fwdX)
  const rightX = -fwdZ;
  const rightZ = fwdX;

  const forwardInput =
    (activeActions.has('forward') ? 1 : 0) -
    (activeActions.has('backward') ? 1 : 0);
  const strafeInput =
    (activeActions.has('right') ? 1 : 0) -
    (activeActions.has('left') ? 1 : 0);
  const climbInput =
    (activeActions.has('climb') ? 1 : 0) -
    (activeActions.has('descend') ? 1 : 0);

  const prevTargetGroundY = Math.max(
    0,
    sampleGroundWorldY(nextTargetX, nextTargetZ, exaggeration)
  );
  const eyeGroundBefore = Math.max(
    0,
    sampleGroundWorldY(nextEyeX, nextEyeZ, exaggeration)
  );
  const eyeHeightMeters = Math.max(
    15,
    (nextEyeY - eyeGroundBefore) * WORLD_METERS_PER_UNIT
  );
  const rangeMeters =
    Math.hypot(
      nextTargetX - nextEyeX,
      nextTargetY - nextEyeY,
      nextTargetZ - nextEyeZ
    ) * WORLD_METERS_PER_UNIT;

  const boostActive = activeActions.has('boost');
  const horizSpeedUnits = computeFreeFlightSpeedUnits(
    eyeHeightMeters,
    rangeMeters,
    speedMode,
    boostActive
  );

  // Normalize diagonal WASD movement so W+D doesn't exceed cruise speed by sqrt(2)
  let dirX = fwdX * forwardInput + rightX * strafeInput;
  let dirZ = fwdZ * forwardInput + rightZ * strafeInput;
  const dirMag = Math.hypot(dirX, dirZ);
  if (dirMag > 1e-5) {
    dirX /= dirMag;
    dirZ /= dirMag;
  }

  const desiredDX = dirX * horizSpeedUnits * dt;
  const desiredDZ = dirZ * horizSpeedUnits * dt;

  const clampedTargetX = clampVal(
    nextTargetX + desiredDX,
    FLYOVER_WORLD_BOUNDS.minX,
    FLYOVER_WORLD_BOUNDS.maxX
  );
  const clampedTargetZ = clampVal(
    nextTargetZ + desiredDZ,
    FLYOVER_WORLD_BOUNDS.minZ,
    FLYOVER_WORLD_BOUNDS.maxZ
  );

  // Translate eye by exact clamped target delta so camera range/tilt never compress at world borders
  const actualDX = clampedTargetX - nextTargetX;
  const actualDZ = clampedTargetZ - nextTargetZ;
  nextTargetX = clampedTargetX;
  nextTargetZ = clampedTargetZ;
  nextEyeX += actualDX;
  nextEyeZ += actualDZ;

  // 3. Terrain-following elevation contour + finely controlled R/F vertical climb/descent
  const nextTargetGroundY = Math.max(
    0,
    sampleGroundWorldY(nextTargetX, nextTargetZ, exaggeration)
  );
  const nextEyeGroundY = Math.max(
    0,
    sampleGroundWorldY(nextEyeX, nextEyeZ, exaggeration)
  );
  const terrainDeltaY =
    dirMag > 1e-5
      ? nextTargetGroundY - prevTargetTargetGroundSafe(prevTargetGroundY)
      : 0;
  const climbSpeedUnits = computeVerticalClimbSpeedUnits(
    eyeHeightMeters,
    speedMode,
    boostActive
  );
  const desiredClimbUnits = climbInput * climbSpeedUnits * dt;

  // Preserve camera pitch/tilt by shifting eye.y and target.y in lockstep during R/F elevation dialing
  const minEyeY = nextEyeGroundY + 0.25; // 2.5m minimum clearance for close street/beach inspection
  const maxEyeY = FLYOVER_WORLD_BOUNDS.maxAltitudeUnits + 220;
  const baseEyeY = nextEyeY + terrainDeltaY;
  const baseTargetY = nextTargetY + terrainDeltaY;

  let finalEyeY = clampVal(baseEyeY + desiredClimbUnits, minEyeY, maxEyeY);
  const appliedClimbUnits = finalEyeY - baseEyeY;
  let finalTargetY = clampVal(
    baseTargetY + appliedClimbUnits,
    climbInput !== 0 ? -120 : nextTargetGroundY + 0.2,
    FLYOVER_WORLD_BOUNDS.maxAltitudeUnits
  );

  // When flying horizontally into rising mountain ridges without explicit descent, keep camera safely above terrain
  if (dirMag > 1e-5 && climbInput >= 0) {
    const eyeToTargetOffsetY = nextEyeY - nextTargetY;
    finalTargetY = Math.max(finalTargetY, nextTargetGroundY + 0.35);
    finalEyeY = Math.max(
      finalEyeY,
      Math.max(nextTargetGroundY, nextEyeGroundY) + 0.6,
      finalTargetY + Math.max(0.35, eyeToTargetOffsetY)
    );
  }

  return {
    target: { x: nextTargetX, y: finalTargetY, z: nextTargetZ },
    eye: { x: nextEyeX, y: finalEyeY, z: nextEyeZ },
    moved: true,
  };
}

function prevTargetTargetGroundSafe(val: number): number {
  return Number.isFinite(val) ? val : 0;
}
