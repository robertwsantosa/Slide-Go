import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BASE_CRUISE_SPEED_MPS,
  checkSweptIntervalOverlap,
  computeCountdownSchedule,
  computeNormalizedCruiseSpeed,
  computeRacerRankings,
  createHandRaiseState,
  createHeadBobJumpState,
  createHeadTiltState,
  createShoulderShrugState,
  evaluateCalibrationSample,
  getLaneCenterX,
  getTrackElevationAtZ,
  pickOpponentLoadouts,
  sanitizePersona,
  sanitizeTrackConfig,
  SHRUG_TRIGGER_RATIO,
  stepHandRaise,
  stepHeadBobJump,
  stepHeadTiltSteering,
  stepMouthJump,
  stepShoulderShrug,
} from './rules';
import { NEON_FUTURE_TRACK } from './presets';

test('track cruise speed normalizes 1539m to 45s uninterrupted at 34.2 m/s', () => {
  assert.equal(NEON_FUTURE_TRACK.lengthMeters, 1539);
  const speed = computeNormalizedCruiseSpeed(NEON_FUTURE_TRACK.lengthMeters, 45);
  assert.equal(speed, BASE_CRUISE_SPEED_MPS);
  assert.ok(Math.abs(NEON_FUTURE_TRACK.lengthMeters / speed - 45) < 1e-9);
});

test('head tilt steering respects 0.25 EMA, ±6° deadzone, ±10° switch, and ±20° hold repeat', () => {
  let state = createHeadTiltState();
  // First sample initializes at 0°
  let res = stepHeadTiltSteering(state, 0, 100);
  state = res.state;
  assert.equal(res.laneDelta, 0);

  // Small 5° tilt stays inside ±6° deadzone
  res = stepHeadTiltSteering(state, 5, 130);
  state = res.state;
  assert.equal(res.laneDelta, 0);

  // Sustained 16° tilt right converges above +10° and triggers exactly one +1 lane switch
  let triggeredCount = 0;
  let t = 160;
  for (let i = 0; i < 8; i++) {
    t += 33;
    res = stepHeadTiltSteering(state, 16, t);
    state = res.state;
    triggeredCount += res.laneDelta;
  }
  assert.equal(triggeredCount, 1);

  // Returning to neutral (0°) re-arms steering
  for (let i = 0; i < 12; i++) {
    t += 33;
    res = stepHeadTiltSteering(state, 0, t);
    state = res.state;
  }
  assert.equal(state.armed, true);

  // Strong -28° tilt left triggers fast hold repeat after 280ms
  let leftTriggers = 0;
  for (let i = 0; i < 20; i++) {
    t += 60;
    res = stepHeadTiltSteering(state, -28, t);
    state = res.state;
    if (res.laneDelta === -1) leftTriggers++;
  }
  assert.ok(leftTriggers >= 2, `Expected fast hold repeat >= 2 left shifts, got ${leftTriggers}`);
});

test('mouth jump uses >0.55 trigger and <0.30 hysteresis reset', () => {
  let state = { armed: true };
  let r = stepMouthJump(state, 0.5);
  assert.equal(r.triggered, false);

  r = stepMouthJump(r.state, 0.62);
  assert.equal(r.triggered, true);
  assert.equal(r.state.armed, false);

  // Still above 0.30 -> does not re-trigger
  r = stepMouthJump(r.state, 0.45);
  assert.equal(r.triggered, false);
  r = stepMouthJump(r.state, 0.7);
  assert.equal(r.triggered, false);

  // Drops below 0.30 -> re-arms
  r = stepMouthJump(r.state, 0.22);
  assert.equal(r.state.armed, true);

  // Triggers again cleanly
  r = stepMouthJump(r.state, 0.65);
  assert.equal(r.triggered, true);
});

test('shoulder shrug detects >=10% lift of either shoulder with head-bob compensation & 1s cooldown', () => {
  let state = {
    ...createShoulderShrugState(),
    baselineLeftY: 0.70,
    baselineRightY: 0.70,
    baselineHeadY: 0.40,
    baselineWidth: 0.30,
    calibrated: true,
  };

  // Whole-body bob upward by 0.04 (both head and shoulders move up by 0.04) -> compensated lift is 0!
  let r = stepShoulderShrug(state, 0.66, 0.66, 0.30, 0.36, 1000);
  state = r.state;
  assert.equal(r.triggered, false);
  assert.ok(r.liftRatio < 0.01);

  // Right shoulder alone lifts by 0.036 (= 12% of 0.30 width) while head stays steady -> triggers!
  r = stepShoulderShrug(state, 0.70, 0.664, 0.30, 0.40, 1100);
  state = r.state;
  assert.equal(r.triggered, true);

  // Drops back to rest (<= 4.5%)
  r = stepShoulderShrug(state, 0.70, 0.695, 0.30, 0.40, 1300);
  state = r.state;
  assert.equal(state.armed, true);

  // Within 1000ms cooldown (at 1800ms) -> suppressed
  r = stepShoulderShrug(state, 0.66, 0.70, 0.30, 0.40, 1800);
  state = r.state;
  assert.equal(r.triggered, false);

  // After 1000ms cooldown (at 2200ms) -> left shoulder alone triggers at reduced 9.5% threshold!
  assert.equal(SHRUG_TRIGGER_RATIO, 0.095);
  r = stepShoulderShrug(state, 0.671, 0.70, 0.30, 0.40, 2200); // lift = 0.029 / 0.30 = 9.67%
  assert.equal(r.triggered, true);
});

test('head bob jump triggers on quick upward nod, resets on return, and enforces cooldown', () => {
  let state = createHeadBobJumpState(0.45);
  let r = stepHeadBobJump(state, 0.45, 100);
  state = r.state;
  assert.equal(r.triggered, false);

  // Quick upward bob from 0.45 to 0.39 (converges over 2 frames above 0.032 delta)
  r = stepHeadBobJump(state, 0.39, 140);
  state = r.state;
  const r2 = stepHeadBobJump(state, 0.39, 180);
  state = r2.state;
  assert.equal(r.triggered || r2.triggered, true);
  assert.equal(state.armed, false);

  // Return to rest re-arms
  for (let i = 0; i < 6; i++) {
    const res = stepHeadBobJump(state, 0.45, 220 + i * 40);
    state = res.state;
  }
  assert.equal(state.armed, true);
});

test('hand raise triggers when either visible wrist rises above shoulder with hysteresis & cooldown', () => {
  let state = createHandRaiseState();
  // Wrists resting below shoulders
  let r = stepHandRaise(state, 0.70, 0.70, { y: 0.85, visibility: 0.9 }, { y: 0.85, visibility: 0.9 }, 1000);
  assert.equal(r.triggered, false);

  // Low-visibility phantom wrist is ignored
  r = stepHandRaise(r.state, 0.70, 0.70, { y: 0.40, visibility: 0.1 }, { y: 0.85, visibility: 0.9 }, 1100);
  assert.equal(r.triggered, false);

  // Right hand clearly raised above shoulder (0.70 - 0.58 = 0.12 >= 0.06)
  r = stepHandRaise(r.state, 0.70, 0.70, { y: 0.85, visibility: 0.9 }, { y: 0.58, visibility: 0.85 }, 1200);
  assert.equal(r.triggered, true);
  assert.equal(r.state.armed, false);

  // Hand lowered below shoulder re-arms
  r = stepHandRaise(r.state, 0.70, 0.70, { y: 0.85, visibility: 0.9 }, { y: 0.78, visibility: 0.9 }, 1500);
  assert.equal(r.state.armed, true);

  // Within 1000ms cooldown -> suppressed
  r = stepHandRaise(r.state, 0.70, 0.70, { y: 0.55, visibility: 0.9 }, { y: 0.78, visibility: 0.9 }, 1900);
  assert.equal(r.triggered, false);

  // After cooldown -> left hand triggers!
  r = stepHandRaise(r.state, 0.70, 0.70, { y: 0.55, visibility: 0.9 }, { y: 0.78, visibility: 0.9 }, 2300);
  assert.equal(r.triggered, true);
});

test('swept interval collision catches fast karts crossing a ramp in a single frame', () => {
  // Kart moves from z=100 to z=114 in one high-speed frame across a ramp at z=107 (halfLen=5)
  assert.equal(checkSweptIntervalOverlap(100, 114, 107, 5), true);
  assert.equal(checkSweptIntervalOverlap(80, 95, 107, 5), false);
  assert.equal(checkSweptIntervalOverlap(115, 125, 107, 5), false);
});

test('opponent loadout selection uses only unpicked characters and karts', () => {
  const ops = pickOpponentLoadouts('merlion', 'tissue_packet', 42);
  assert.equal(ops.length, 3);
  for (const op of ops) {
    assert.notEqual(op.characterId, 'merlion');
    assert.notEqual(op.kartId, 'tissue_packet');
  }
  const uniqueChars = new Set(ops.map((o) => o.characterId));
  const uniqueKarts = new Set(ops.map((o) => o.kartId));
  assert.equal(uniqueChars.size, 3);
  assert.equal(uniqueKarts.size, 3);
});

test('two-phase synchronized countdown places READY intro before 3, 2, 1, GO!', () => {
  const sched = computeCountdownSchedule('Starting already ah in 3, 2, 1, Go!', 3600);
  assert.ok(sched.readyDurationMs >= 850, 'READY phase must hold before visual 3');
  assert.equal(sched.t3Ms, sched.readyDurationMs);
  assert.ok(sched.t2Ms > sched.t3Ms);
  assert.ok(sched.t1Ms > sched.t2Ms);
  assert.ok(sched.tGoMs > sched.t1Ms);
});

test('calibration evaluation enforces ±18° window', () => {
  assert.equal(evaluateCalibrationSample(true, 10).status, 'CALIBRATION OK!');
  assert.equal(evaluateCalibrationSample(true, -18).status, 'CALIBRATION OK!');
  assert.equal(evaluateCalibrationSample(true, 22).status, 'NOT READY YET');
  assert.equal(evaluateCalibrationSample(false, 0).status, 'NOT READY YET');
});

test('racer rankings order finished racers by time then active racers by progress', () => {
  const ranked = computeRacerRankings([
    { id: 'npc1', z: 1400, finished: false, finishTimeSec: 0 },
    { id: 'player', z: 1620, finished: true, finishTimeSec: 44.2 },
    { id: 'npc2', z: 1620, finished: true, finishTimeSec: 43.8 },
    { id: 'npc3', z: 1510, finished: false, finishTimeSec: 0 },
  ]);
  assert.deepEqual(
    ranked.map((r) => [r.id, r.rank]),
    [
      ['npc2', 1],
      ['player', 2],
      ['npc3', 3],
      ['npc1', 4],
    ]
  );
});

test('track elevation, lane centers, and sanitization stay valid', () => {
  assert.equal(getLaneCenterX(0), -4.5);
  assert.equal(getLaneCenterX(3), 4.5);
  assert.ok(Number.isFinite(getTrackElevationAtZ(NEON_FUTURE_TRACK, 250)));

  const persona = sanitizePersona({ race_name: 'Kopi Cup', start_announcement: 'Huat ah!' });
  assert.match(persona.start_announcement, /3, 2, 1, Go!/i);
  assert.equal(persona.npc_personas.length, 3);

  const track = sanitizeTrackConfig({ name: 'Marina Bay Night', palette: { railPrimary: 'bad-hex' } });
  assert.equal(track.lengthMeters, 1539);
  assert.equal(track.palette.railPrimary, NEON_FUTURE_TRACK.palette.railPrimary);
});
