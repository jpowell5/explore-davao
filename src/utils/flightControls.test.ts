import test from 'node:test';
import assert from 'node:assert/strict';
import {
  FLYOVER_WORLD_BOUNDS,
  advanceFreeFlightPose,
  applyIncrementalElevationStep,
  computeFreeFlightSpeedUnits,
  computeIncrementalElevationStepMeters,
  computeVerticalClimbSpeedUnits,
  isEditableElement,
  mapKeyboardEventToFlightAction,
} from './flightControls';
import type { FreeFlightAction } from '../types/explorer';

test('mapKeyboardEventToFlightAction preserves Q/E rotation and maps R/F, +/-, [ / ], PgUp/PgDn to elevation', () => {
  assert.equal(mapKeyboardEventToFlightAction('KeyW', 'w'), 'forward');
  assert.equal(mapKeyboardEventToFlightAction('ArrowUp', 'ArrowUp'), 'forward');
  assert.equal(mapKeyboardEventToFlightAction('KeyS', 's'), 'backward');
  assert.equal(mapKeyboardEventToFlightAction('ArrowDown', 'ArrowDown'), 'backward');
  assert.equal(mapKeyboardEventToFlightAction('KeyA', 'a'), 'left');
  assert.equal(mapKeyboardEventToFlightAction('ArrowLeft', 'ArrowLeft'), 'left');
  assert.equal(mapKeyboardEventToFlightAction('KeyD', 'd'), 'right');
  assert.equal(mapKeyboardEventToFlightAction('ArrowRight', 'ArrowRight'), 'right');
  assert.equal(mapKeyboardEventToFlightAction('KeyQ', 'q'), 'turnLeft');
  assert.equal(mapKeyboardEventToFlightAction('KeyE', 'e'), 'turnRight');
  assert.equal(mapKeyboardEventToFlightAction('KeyR', 'r'), 'climb');
  assert.equal(mapKeyboardEventToFlightAction('KeyF', 'f'), 'descend');
  assert.equal(mapKeyboardEventToFlightAction('Equal', '+'), 'climb');
  assert.equal(mapKeyboardEventToFlightAction('Minus', '-'), 'descend');
  assert.equal(mapKeyboardEventToFlightAction('PageUp', 'PageUp'), 'climb');
  assert.equal(mapKeyboardEventToFlightAction('PageDown', 'PageDown'), 'descend');
  assert.equal(mapKeyboardEventToFlightAction('ShiftLeft', 'Shift'), 'boost');
  assert.equal(mapKeyboardEventToFlightAction('KeyX', 'x'), null);
});

test('isEditableElement blocks keyboard capture inside form inputs', () => {
  assert.equal(isEditableElement('INPUT', false), true);
  assert.equal(isEditableElement('textarea', false), true);
  assert.equal(isEditableElement('SELECT', false), true);
  assert.equal(isEditableElement('DIV', true), true);
  assert.equal(isEditableElement('DIV', false), false);
  assert.equal(isEditableElement('CANVAS', false), false);
});

test('advanceFreeFlightPose flies forward North (-Z) and strafes East (+X) when facing North', () => {
  const flatGround = () => 1.0;
  // Facing due North: eye at z = 50, target at z = 0
  const startTarget = { x: 0, y: 10, z: 0 };
  const startEye = { x: 0, y: 25, z: 50 };

  const fwd = advanceFreeFlightPose({
    target: startTarget,
    eye: startEye,
    activeActions: new Set<FreeFlightAction>(['forward']),
    dtSeconds: 0.25,
    speedMode: 'cruise',
    exaggeration: 1.65,
    sampleGroundWorldY: flatGround,
  });

  assert.equal(fwd.moved, true);
  assert.ok(fwd.target.z < startTarget.z, 'Forward facing North moves toward -Z');
  assert.ok(Math.abs(fwd.target.x - startTarget.x) < 1e-6);
  assert.ok(Math.abs((fwd.eye.z - fwd.target.z) - 50) < 1e-6, 'Preserves horizontal camera range');

  const right = advanceFreeFlightPose({
    target: startTarget,
    eye: startEye,
    activeActions: new Set<FreeFlightAction>(['right']),
    dtSeconds: 0.25,
    speedMode: 'cruise',
    exaggeration: 1.65,
    sampleGroundWorldY: flatGround,
  });

  assert.ok(right.target.x > startTarget.x, 'Strafe Right facing North moves East (+X toward Samal)');
  assert.ok(Math.abs(right.target.z - startTarget.z) < 1e-6);
});

test('advanceFreeFlightPose contours smoothly above rising mountain terrain and clamps to rendered world bounds', () => {
  // Simulated mountain rising steeply to the West (-X)
  const mountainGround = (x: number) => (x < 0 ? Math.min(300, -x * 0.25) : 0);

  // Facing West (-X): eye at x = 40, target at x = 0
  const res = advanceFreeFlightPose({
    target: { x: 0, y: 8, z: 0 },
    eye: { x: 40, y: 24, z: 0 },
    activeActions: new Set<FreeFlightAction>(['forward', 'boost']),
    dtSeconds: 0.4,
    speedMode: 'rapid',
    exaggeration: 1.65,
    sampleGroundWorldY: mountainGround,
  });

  const newGround = mountainGround(res.target.x);
  assert.ok(res.target.x < 0, 'Flew West into mountain terrain');
  assert.ok(res.target.y > newGround + 0.49, 'Target lifted safely above rising mountain terrain');
  assert.ok(res.eye.y > res.target.y, 'Camera eye remained cleanly above target');

  // Test clamping at far Eastern Samal rendered world edge
  const clampedEast = advanceFreeFlightPose({
    target: { x: FLYOVER_WORLD_BOUNDS.maxX - 2, y: 12, z: 0 },
    eye: { x: FLYOVER_WORLD_BOUNDS.maxX - 42, y: 28, z: 0 },
    activeActions: new Set<FreeFlightAction>(['forward', 'boost']),
    dtSeconds: 0.4,
    speedMode: 'rapid',
    exaggeration: 1.65,
    sampleGroundWorldY: () => 0,
  });

  assert.equal(clampedEast.target.x, FLYOVER_WORLD_BOUNDS.maxX);
  assert.ok(
    Math.abs((clampedEast.target.x - clampedEast.eye.x) - 40) < 1e-5,
    'Eye-to-target offset preserved cleanly at world boundary'
  );
});

test('computeFreeFlightSpeedUnits scales with altitude and boost mode', () => {
  const streetSpeed = computeFreeFlightSpeedUnits(60, 350, 'cruise', false);
  const vistaSpeed = computeFreeFlightSpeedUnits(1800, 9500, 'cruise', false);
  const boostedVista = computeFreeFlightSpeedUnits(1800, 9500, 'rapid', true);

  assert.ok(vistaSpeed > streetSpeed * 3, 'High-altitude vista flies faster than street close-up');
  assert.ok(boostedVista > vistaSpeed * 4, 'Rapid + Shift boost accelerates regional traversal');
});

test('applyIncrementalElevationStep dials faster 4m/10m/24m vertical increments and rapid held R/F climb speed', () => {
  assert.equal(computeIncrementalElevationStepMeters(45, 'precision', false), 4.0);
  assert.equal(computeIncrementalElevationStepMeters(45, 'cruise', false), 10.0);
  assert.equal(computeIncrementalElevationStepMeters(45, 'rapid', false), 24.0);
  assert.ok(
    computeVerticalClimbSpeedUnits(120, 'cruise', false) >= 12,
    'Held R/F climb speed moves briskly'
  );

  const groundFn = () => 1.0; // 10m ground
  const startEye = { x: 10, y: 5.0, z: 20 }; // 50m ASL (40m AGL)
  const startTarget = { x: 10, y: 1.5, z: -10 };

  const upStep = applyIncrementalElevationStep({
    target: startTarget,
    eye: startEye,
    direction: 1,
    speedMode: 'precision',
    exaggeration: 1.65,
    sampleGroundWorldY: groundFn,
  });

  assert.ok(Math.abs(upStep.stepMeters - 4.0) < 1e-6, 'Precision step moves 4.0 meters');
  assert.ok(Math.abs((upStep.eye.y - startEye.y) - 0.4) < 1e-6, 'Eye rises 0.4 world units (4.0m)');
  assert.ok(
    Math.abs((upStep.eye.y - upStep.target.y) - (startEye.y - startTarget.y)) < 1e-6,
    'Camera eye-to-target vertical offset (pitch) stays locked'
  );

  // Descending near ground clamps smoothly at groundY + 0.25 (2.5m AGL)
  const nearGround = applyIncrementalElevationStep({
    target: { x: 10, y: 0.4, z: -10 },
    eye: { x: 10, y: 1.35, z: 20 },
    direction: -1,
    speedMode: 'cruise',
    exaggeration: 1.65,
    sampleGroundWorldY: groundFn,
  });
  assert.equal(nearGround.eye.y, 1.25);
});

test('Rapid speed mode accelerates free-flight ~2.75x over Cruise and maps bidirectionally to quick flightSpeed', async () => {
  const { speedModeToFlightSpeed, flightSpeedToSpeedMode } = await import('./flightControls');
  assert.equal(speedModeToFlightSpeed('precision'), 'scenic');
  assert.equal(speedModeToFlightSpeed('cruise'), 'normal');
  assert.equal(speedModeToFlightSpeed('rapid'), 'quick');
  assert.equal(flightSpeedToSpeedMode('scenic'), 'precision');
  assert.equal(flightSpeedToSpeedMode('normal'), 'cruise');
  assert.equal(flightSpeedToSpeedMode('quick'), 'rapid');

  const cruise = computeFreeFlightSpeedUnits(120, 600, 'cruise', false);
  const rapid = computeFreeFlightSpeedUnits(120, 600, 'rapid', false);
  assert.ok(rapid >= cruise * 2.7, `Expected rapid (${rapid}) >= 2.7x cruise (${cruise})`);
});
