import type {
  CharacterId,
  CountdownSchedule,
  KartId,
  ObstacleKind,
  RacePersona,
  RacerStanding,
  SegmentElevation,
  TrackConfig,
  TrackPalette,
} from './types.ts';
import { buildDeterministicTrackLayout, CHARACTERS, KARTS, NEON_FUTURE_TRACK } from './presets.ts';

export const LANE_COUNT = 4;
export const LANE_WIDTH = 3.0;
export const LANE_CENTERS: readonly number[] = [-4.5, -1.5, 1.5, 4.5];

export const TRACK_TARGET_SECONDS = 45;
export const BASE_CRUISE_SPEED_MPS = 34.2; // 34.2 m/s * 45s = 1539m (5% slower & 5% shorter)

// Webcam control thresholds (exact spec values)
export const HEAD_TILT_EMA_ALPHA = 0.25;
export const HEAD_TILT_DEADZONE_DEG = 6;
export const HEAD_TILT_SWITCH_DEG = 10;
export const HEAD_TILT_HOLD_REPEAT_DEG = 20;
export const HEAD_TILT_HOLD_REPEAT_MS = 280;
export const HEAD_CALIBRATION_WINDOW_DEG = 18;

export const MOUTH_JUMP_TRIGGER = 0.55;
export const MOUTH_JUMP_RESET = 0.30;

// Head-bob jump thresholds (normalized image Y: smaller Y = higher on screen)
export const HEAD_BOB_EMA_ALPHA = 0.45;
export const HEAD_BOB_BASELINE_DRIFT = 0.03;
export const HEAD_BOB_TRIGGER_DELTA = 0.032;
export const HEAD_BOB_RESET_DELTA = 0.012;
export const HEAD_BOB_COOLDOWN_MS = 520;

// Shoulder shrug threshold reduced by 5% (0.10 -> 0.095) for easier activation
export const SHRUG_TRIGGER_RATIO = 0.095;
export const SHRUG_RESET_RATIO = 0.042;
export const SHRUG_COOLDOWN_MS = 1000;

// Hand-raise power-up thresholds (normalized wrist height above corresponding shoulder)
export const HAND_RAISE_TRIGGER_OFFSET = 0.06;
export const HAND_RAISE_RESET_OFFSET = -0.02;
export const HAND_RAISE_MIN_VISIBILITY = 0.35;
export const HAND_RAISE_COOLDOWN_MS = 1000;

export function getLaneCenterX(lane: number): number {
  const clamped = Math.max(0, Math.min(LANE_COUNT - 1, Math.round(lane)));
  return LANE_CENTERS[clamped];
}

export function computeNormalizedCruiseSpeed(
  lengthMeters: number,
  targetSeconds: number = TRACK_TARGET_SECONDS
): number {
  if (lengthMeters <= 0 || targetSeconds <= 0) return BASE_CRUISE_SPEED_MPS;
  return lengthMeters / targetSeconds;
}

export function elevationToHeight(elevation: SegmentElevation): number {
  if (elevation === 'up') return 3.6;
  if (elevation === 'down') return -2.2;
  return 0;
}

/**
 * Smooth C1 track ground height at world Z coordinate.
 */
export function getTrackElevationAtZ(track: TrackConfig, z: number): number {
  if (!track.segments.length) return 0;
  const clampedZ = Math.max(0, Math.min(track.lengthMeters, z));
  const segLen = track.lengthMeters / track.segments.length;
  const segFloat = clampedZ / segLen;
  const idx = Math.min(track.segments.length - 1, Math.floor(segFloat));
  const localT = segFloat - idx;

  const currentH = elevationToHeight(track.segments[idx].elevation);
  const prevH = idx > 0 ? elevationToHeight(track.segments[idx - 1].elevation) : 0;
  const nextH =
    idx < track.segments.length - 1 ? elevationToHeight(track.segments[idx + 1].elevation) : 0;

  // Smooth transition across first 25% and last 25% of each segment
  if (localT < 0.25) {
    const u = localT / 0.25;
    const smooth = u * u * (3 - 2 * u);
    const edgeMid = (prevH + currentH) * 0.5;
    return edgeMid + (currentH - edgeMid) * smooth;
  }
  if (localT > 0.75) {
    const u = (localT - 0.75) / 0.25;
    const smooth = u * u * (3 - 2 * u);
    const edgeMid = (currentH + nextH) * 0.5;
    return currentH + (edgeMid - currentH) * smooth;
  }
  return currentH;
}

export function isLaneClosedAtZ(track: TrackConfig, lane: number, z: number): boolean {
  for (let i = 0; i < track.segments.length; i++) {
    const seg = track.segments[i];
    if (z >= seg.startZ + 10 && z <= seg.endZ - 10) {
      return seg.narrowLanes.includes(lane);
    }
  }
  return false;
}

/**
 * Swept interval overlap along Z so fast karts never skip ramps, obstacles, or power-ups.
 */
export function checkSweptIntervalOverlap(
  prevZ: number,
  currZ: number,
  targetZ: number,
  halfLength: number
): boolean {
  const minSweep = Math.min(prevZ, currZ);
  const maxSweep = Math.max(prevZ, currZ);
  const objMin = targetZ - halfLength;
  const objMax = targetZ + halfLength;
  return maxSweep >= objMin && minSweep <= objMax;
}

/**
 * Head tilt steering processor:
 * - Natural non-inverted left/right (negative = left, positive = right)
 * - 0.25 EMA smoothing
 * - ±6° deadzone
 * - ±10° discrete lane-switch trigger
 * - ±20° fast hold repeat every 280ms
 */
export interface HeadTiltState {
  smoothedAngleDeg: number;
  baselineAngleDeg: number;
  armed: boolean;
  lastTriggerTimeMs: number;
  initialized: boolean;
}

export function createHeadTiltState(): HeadTiltState {
  return {
    smoothedAngleDeg: 0,
    baselineAngleDeg: 0,
    armed: true,
    lastTriggerTimeMs: 0,
    initialized: false,
  };
}

export function stepHeadTiltSteering(
  state: HeadTiltState,
  rawAngleDeg: number,
  nowMs: number
): { state: HeadTiltState; laneDelta: -1 | 0 | 1; relativeAngleDeg: number } {
  const smoothed = state.initialized
    ? state.smoothedAngleDeg + HEAD_TILT_EMA_ALPHA * (rawAngleDeg - state.smoothedAngleDeg)
    : rawAngleDeg;

  const relative = smoothed - state.baselineAngleDeg;
  const absRel = Math.abs(relative);

  let armed = state.armed;
  let lastTriggerTimeMs = state.lastTriggerTimeMs;
  let laneDelta: -1 | 0 | 1 = 0;

  if (absRel <= HEAD_TILT_DEADZONE_DEG) {
    armed = true;
  } else if (absRel >= HEAD_TILT_HOLD_REPEAT_DEG) {
    if (armed || nowMs - lastTriggerTimeMs >= HEAD_TILT_HOLD_REPEAT_MS) {
      laneDelta = relative < 0 ? -1 : 1;
      armed = false;
      lastTriggerTimeMs = nowMs;
    }
  } else if (absRel >= HEAD_TILT_SWITCH_DEG && armed) {
    laneDelta = relative < 0 ? -1 : 1;
    armed = false;
    lastTriggerTimeMs = nowMs;
  }

  return {
    state: {
      ...state,
      smoothedAngleDeg: smoothed,
      armed,
      lastTriggerTimeMs,
      initialized: true,
    },
    laneDelta,
    relativeAngleDeg: relative,
  };
}

/**
 * Mouth-open jump hysteresis detector (> 0.55 triggers, < 0.30 resets).
 */
export interface MouthJumpState {
  armed: boolean;
}

export function stepMouthJump(
  state: MouthJumpState,
  jawOpen: number
): { state: MouthJumpState; triggered: boolean } {
  if (state.armed && jawOpen > MOUTH_JUMP_TRIGGER) {
    return { state: { armed: false }, triggered: true };
  }
  if (!state.armed && jawOpen < MOUTH_JUMP_RESET) {
    return { state: { armed: true }, triggered: false };
  }
  return { state, triggered: false };
}

/**
 * Head-bob compensated shoulder shrug detector:
 * - Either or both shoulders rising >= 10% of shoulder width triggers power-up
 * - <= 4.5% resets
 * - 1000ms cooldown
 *
 * Note: In image coordinates, smaller Y is HIGHER up on screen.
 * Lift = (baselineY - currentY) - headBobDeltaY, normalized by shoulderWidth.
 */
export interface ShoulderShrugState {
  baselineLeftY: number;
  baselineRightY: number;
  baselineHeadY: number;
  baselineWidth: number;
  calibrated: boolean;
  armed: boolean;
  lastTriggerMs: number;
}

export function createShoulderShrugState(): ShoulderShrugState {
  return {
    baselineLeftY: 0.72,
    baselineRightY: 0.72,
    baselineHeadY: 0.45,
    baselineWidth: 0.32,
    calibrated: false,
    armed: true,
    lastTriggerMs: -10000,
  };
}

export function stepShoulderShrug(
  state: ShoulderShrugState,
  leftShoulderY: number,
  rightShoulderY: number,
  shoulderWidth: number,
  headY: number,
  nowMs: number
): { state: ShoulderShrugState; triggered: boolean; liftRatio: number } {
  if (!state.calibrated) {
    return { state, triggered: false, liftRatio: 0 };
  }

  const width = Math.max(0.08, state.baselineWidth || shoulderWidth);
  // Head upward movement (positive when head moves up in frame)
  const headUpDelta = state.baselineHeadY - headY;
  // Compensate shoulder rise by subtracting whole-body/head vertical bob
  const leftLift = (state.baselineLeftY - leftShoulderY - headUpDelta) / width;
  const rightLift = (state.baselineRightY - rightShoulderY - headUpDelta) / width;
  const maxLift = Math.max(leftLift, rightLift);

  let armed = state.armed;
  let lastTriggerMs = state.lastTriggerMs;
  let triggered = false;

  if (!armed && maxLift <= SHRUG_RESET_RATIO) {
    armed = true;
  }

  if (armed && maxLift >= SHRUG_TRIGGER_RATIO && nowMs - lastTriggerMs >= SHRUG_COOLDOWN_MS) {
    triggered = true;
    armed = false;
    lastTriggerMs = nowMs;
  }

  return {
    state: { ...state, armed, lastTriggerMs },
    triggered,
    liftRatio: Math.max(0, maxLift),
  };
}

/**
 * Head-bob jump detector (upward bounce of nose/head landmark above resting baseline):
 * - Smooths headY with fast EMA, slowly adapts baseline when settled so posture shifts stay accurate
 * - Upward delta >= 0.032 triggers jump; <= 0.012 resets; 520ms cooldown
 */
export interface HeadBobJumpState {
  baselineHeadY: number;
  smoothedHeadY: number;
  initialized: boolean;
  armed: boolean;
  lastTriggerMs: number;
}

export function createHeadBobJumpState(initialHeadY = 0.45): HeadBobJumpState {
  return {
    baselineHeadY: initialHeadY,
    smoothedHeadY: initialHeadY,
    initialized: false,
    armed: true,
    lastTriggerMs: -10000,
  };
}

export function stepHeadBobJump(
  state: HeadBobJumpState,
  rawHeadY: number,
  nowMs: number
): { state: HeadBobJumpState; triggered: boolean; liftDelta: number } {
  if (!state.initialized) {
    return {
      state: {
        baselineHeadY: rawHeadY,
        smoothedHeadY: rawHeadY,
        initialized: true,
        armed: true,
        lastTriggerMs: state.lastTriggerMs,
      },
      triggered: false,
      liftDelta: 0,
    };
  }

  const smoothed = state.smoothedHeadY + HEAD_BOB_EMA_ALPHA * (rawHeadY - state.smoothedHeadY);
  const liftDelta = state.baselineHeadY - smoothed; // positive when head moves UP

  let baseline = state.baselineHeadY;
  // Gently track slow posture drift when not actively bobbing upward
  if (state.armed && liftDelta < HEAD_BOB_TRIGGER_DELTA * 0.55) {
    baseline += HEAD_BOB_BASELINE_DRIFT * (smoothed - baseline);
  }

  let armed = state.armed;
  let lastTriggerMs = state.lastTriggerMs;
  let triggered = false;

  if (!armed && liftDelta <= HEAD_BOB_RESET_DELTA) {
    armed = true;
  }

  if (armed && liftDelta >= HEAD_BOB_TRIGGER_DELTA && nowMs - lastTriggerMs >= HEAD_BOB_COOLDOWN_MS) {
    triggered = true;
    armed = false;
    lastTriggerMs = nowMs;
  }

  return {
    state: {
      baselineHeadY: baseline,
      smoothedHeadY: smoothed,
      initialized: true,
      armed,
      lastTriggerMs,
    },
    triggered,
    liftDelta: Math.max(0, liftDelta),
  };
}

/**
 * Hand-raise power-up detector using MediaPipe Pose wrist landmarks relative to shoulders:
 * - Either visible wrist lifted >= 0.06 above its shoulder triggers power-up
 * - Dropping back to/below shoulder (<= -0.02) re-arms; 1000ms cooldown
 */
export interface HandRaiseState {
  armed: boolean;
  lastTriggerMs: number;
}

export function createHandRaiseState(): HandRaiseState {
  return { armed: true, lastTriggerMs: -10000 };
}

export function stepHandRaise(
  state: HandRaiseState,
  leftShoulderY: number,
  rightShoulderY: number,
  leftWrist: { y: number; visibility?: number } | null | undefined,
  rightWrist: { y: number; visibility?: number } | null | undefined,
  nowMs: number
): { state: HandRaiseState; triggered: boolean; raiseOffset: number } {
  let maxOffset = -1;

  if (
    leftWrist &&
    (leftWrist.visibility === undefined || leftWrist.visibility >= HAND_RAISE_MIN_VISIBILITY) &&
    leftWrist.y >= -0.05 &&
    leftWrist.y <= 1.05
  ) {
    maxOffset = Math.max(maxOffset, leftShoulderY - leftWrist.y);
  }
  if (
    rightWrist &&
    (rightWrist.visibility === undefined || rightWrist.visibility >= HAND_RAISE_MIN_VISIBILITY) &&
    rightWrist.y >= -0.05 &&
    rightWrist.y <= 1.05
  ) {
    maxOffset = Math.max(maxOffset, rightShoulderY - rightWrist.y);
  }

  let armed = state.armed;
  let lastTriggerMs = state.lastTriggerMs;
  let triggered = false;

  if (!armed && maxOffset <= HAND_RAISE_RESET_OFFSET) {
    armed = true;
  }

  if (
    armed &&
    maxOffset >= HAND_RAISE_TRIGGER_OFFSET &&
    nowMs - lastTriggerMs >= HAND_RAISE_COOLDOWN_MS
  ) {
    triggered = true;
    armed = false;
    lastTriggerMs = nowMs;
  }

  return {
    state: { armed, lastTriggerMs },
    triggered,
    raiseOffset: Math.max(0, maxOffset),
  };
}

/**
 * Evaluate pre-race calibration readiness (±18° upright window + face detected).
 */
export function evaluateCalibrationSample(
  faceDetected: boolean,
  headAngleDeg: number
): { ok: boolean; status: 'CALIBRATION OK!' | 'NOT READY YET' } {
  const ok = faceDetected && Math.abs(headAngleDeg) <= HEAD_CALIBRATION_WINDOW_DEG;
  return {
    ok,
    status: ok ? 'CALIBRATION OK!' : 'NOT READY YET',
  };
}

/**
 * Assign remaining unpicked characters and karts to the 3 NPCs.
 */
export function pickOpponentLoadouts(
  playerCharId: CharacterId,
  playerKartId: KartId,
  seed: number = 1337
): Array<{ characterId: CharacterId; kartId: KartId }> {
  const otherChars = CHARACTERS.map((c) => c.id).filter((id) => id !== playerCharId);
  const otherKarts = KARTS.map((k) => k.id).filter((id) => id !== playerKartId);

  // Deterministic shuffle using seed
  const shuffle = <T,>(arr: T[], s: number): T[] => {
    const out = [...arr];
    let state = s >>> 0;
    for (let i = out.length - 1; i > 0; i--) {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
      const j = state % (i + 1);
      [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
  };

  const chars = shuffle(otherChars, seed);
  const karts = shuffle(otherKarts, seed + 97);

  return [0, 1, 2].map((i) => ({
    characterId: chars[i % chars.length],
    kartId: karts[i % karts.length],
  }));
}

/**
 * Rank racers: finished racers first (lowest finishTimeSec), then highest Z distance.
 */
export function computeRacerRankings<
  T extends { id: string; z: number; finished: boolean; finishTimeSec: number },
>(racers: T[]): Array<T & { rank: number }> {
  const sorted = [...racers].sort((a, b) => {
    if (a.finished && b.finished) return a.finishTimeSec - b.finishTimeSec;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.z - a.z;
  });
  return sorted.map((r, idx) => ({ ...r, rank: idx + 1 }));
}

/**
 * Two-phase synchronized countdown scheduler:
 * Phase 1 (READY): Announcer speaks the introductory words (e.g. "Starting already ah in ")
 * Phase 2 (3 -> 2 -> 1 -> GO!): Visual beats align with the spoken "3, 2, 1, Go!" tail
 * of the already-playing audio clip. Physics/input activates strictly at tGoMs.
 */
export function computeCountdownSchedule(
  announcement: string,
  measuredAudioDurationMs?: number | null
): CountdownSchedule {
  const clean = announcement.trim();
  // Locate where "3" starts in the spoken text to estimate lead ratio
  const idx3 = clean.search(/\b3\b/);
  const totalChars = Math.max(12, clean.length);
  const leadChars = idx3 > 0 ? idx3 : Math.floor(totalChars * 0.52);
  const leadRatio = Math.max(0.32, Math.min(0.68, leadChars / totalChars));

  const beatMs = 700; // crisp 3 -> 2 -> 1 -> GO! cadence

  if (measuredAudioDurationMs && measuredAudioDurationMs >= 2600 && measuredAudioDurationMs <= 9000) {
    // Anchor the 3-2-1-Go sequence to the trailing portion of the voice clip
    const countdownSpanMs = Math.min(beatMs * 3.1, measuredAudioDurationMs * (1 - leadRatio * 0.72));
    const readyDurationMs = Math.max(850, Math.round(measuredAudioDurationMs - countdownSpanMs));
    const syncedBeatMs = Math.max(520, Math.min(820, Math.round(countdownSpanMs / 3.15)));
    const t3Ms = readyDurationMs;
    const t2Ms = t3Ms + syncedBeatMs;
    const t1Ms = t2Ms + syncedBeatMs;
    const tGoMs = t1Ms + syncedBeatMs;
    return {
      readyDurationMs,
      beatMs: syncedBeatMs,
      t3Ms,
      t2Ms,
      t1Ms,
      tGoMs,
      totalMs: tGoMs + 650,
    };
  }

  // Deterministic timing from phrase length when audio duration isn't yet measured
  const wordsBefore3 = clean
    .slice(0, Math.max(0, idx3 > 0 ? idx3 : leadChars))
    .split(/\s+/)
    .filter(Boolean).length;
  const readyDurationMs = Math.max(950, Math.min(2400, 520 + wordsBefore3 * 290));
  const t3Ms = readyDurationMs;
  const t2Ms = t3Ms + beatMs;
  const t1Ms = t2Ms + beatMs;
  const tGoMs = t1Ms + beatMs;

  return {
    readyDurationMs,
    beatMs,
    t3Ms,
    t2Ms,
    t1Ms,
    tGoMs,
    totalMs: tGoMs + 650,
  };
}

export function sanitizeHexColor(value: unknown, fallback: string): string {
  if (typeof value === 'string' && /^#[0-9a-fA-F]{6}$/.test(value.trim())) {
    return value.trim().toLowerCase();
  }
  return fallback;
}

export function sanitizePersona(raw: Partial<RacePersona>, fallbackId?: string): RacePersona {
  const safeStr = (val: unknown, fb: string, maxLen = 120): string => {
    if (typeof val !== 'string') return fb;
    const trimmed = val.trim().slice(0, maxLen);
    return trimmed.length > 0 ? trimmed : fb;
  };
  const safeList = (val: unknown, fb: string[], maxItems = 4): string[] => {
    if (!Array.isArray(val)) return fb;
    const cleaned = val
      .filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
      .map((x) => x.trim().slice(0, 120))
      .slice(0, maxItems);
    return cleaned.length > 0 ? cleaned : fb;
  };

  const validVoices = ['Puck', 'Charon', 'Kore', 'Fenrir', 'Zephyr'] as const;
  const voiceName = validVoices.includes(raw.voice_name as (typeof validVoices)[number])
    ? (raw.voice_name as RacePersona['voice_name'])
    : 'Puck';

  const rawNpcs = Array.isArray(raw.npc_personas) ? raw.npc_personas : [];
  const npc0 = {
    name: safeStr(rawNpcs[0]?.name, 'Turbo Rival', 40),
    personality: safeStr(rawNpcs[0]?.personality, 'Aggressive speedster', 80),
  };
  const npc1 = {
    name: safeStr(rawNpcs[1]?.name, 'Tactical Ace', 40),
    personality: safeStr(rawNpcs[1]?.personality, 'Smart lane weaver', 80),
  };
  const npc2 = {
    name: safeStr(rawNpcs[2]?.name, 'Steady Cruiser', 40),
    personality: safeStr(rawNpcs[2]?.personality, 'Calm and consistent', 80),
  };

  let startAnnouncement = safeStr(
    raw.start_announcement,
    'Get ready to slide in 3, 2, 1, Go!',
    100
  );
  if (!/3.*2.*1/i.test(startAnnouncement)) {
    startAnnouncement = `${startAnnouncement.replace(/[.!?]+$/, '')} in 3, 2, 1, Go!`;
  }

  return {
    id: safeStr(raw.id, fallbackId || `custom_persona_${Date.now()}`, 80),
    race_name: safeStr(raw.race_name, 'Custom Neon Sprint', 60),
    intro_sentence: safeStr(raw.intro_sentence, 'Lock in and slide out!', 110),
    start_announcement: startAnnouncement,
    voice_style: safeStr(raw.voice_style, 'Upbeat, crisp arcade race announcer', 140),
    voice_name: voiceName,
    obstacle_sequence: safeList(raw.obstacle_sequence, ['barrier', 'ramp', 'cone', 'speed_bump'], 6),
    npc_personas: [npc0, npc1, npc2],
    event_quips: {
      jump: safeList(raw.event_quips?.jump, ['Airborne!'], 3),
      powerup_use: safeList(raw.event_quips?.powerup_use, ['Power-up deployed!'], 3),
      collision: safeList(raw.event_quips?.collision, ['Watch the lane!'], 3),
      overtake: safeList(raw.event_quips?.overtake, ['Passing clean!'], 3),
      overtaken: safeList(raw.event_quips?.overtaken, ['Not so fast—catch up!'], 3),
      victory: safeList(raw.event_quips?.victory, ['Champion of the track!'], 3),
    },
    isCustom: raw.isCustom ?? true,
    createdAt: typeof raw.createdAt === 'number' ? raw.createdAt : Date.now(),
    modelUsed: typeof raw.modelUsed === 'string' ? raw.modelUsed : undefined,
  };
}

export function sanitizeTrackConfig(raw: {
  id?: string;
  name?: string;
  theme_summary?: string;
  palette?: Partial<TrackPalette>;
  environmentStyle?: TrackConfig['environmentStyle'];
  segmentElevations?: SegmentElevation[];
  narrowSegmentIndices?: number[];
  preferredObstacles?: ObstacleKind[];
  hazardDensity?: number;
  seed?: number;
  modelUsed?: string;
}): TrackConfig {
  const basePalette = NEON_FUTURE_TRACK.palette;
  const palette: TrackPalette = {
    skyTop: sanitizeHexColor(raw.palette?.skyTop, basePalette.skyTop),
    skyHorizon: sanitizeHexColor(raw.palette?.skyHorizon, basePalette.skyHorizon),
    fogColor: sanitizeHexColor(raw.palette?.fogColor, basePalette.fogColor),
    roadBase: sanitizeHexColor(raw.palette?.roadBase, basePalette.roadBase),
    roadLaneLine: sanitizeHexColor(raw.palette?.roadLaneLine, basePalette.roadLaneLine),
    railPrimary: sanitizeHexColor(raw.palette?.railPrimary, basePalette.railPrimary),
    railSecondary: sanitizeHexColor(raw.palette?.railSecondary, basePalette.railSecondary),
    accentWarm: sanitizeHexColor(raw.palette?.accentWarm, basePalette.accentWarm),
    accentCool: sanitizeHexColor(raw.palette?.accentCool, basePalette.accentCool),
    buildingBase: sanitizeHexColor(raw.palette?.buildingBase, basePalette.buildingBase),
    buildingWindow: sanitizeHexColor(raw.palette?.buildingWindow, basePalette.buildingWindow),
    lanternColor: sanitizeHexColor(raw.palette?.lanternColor, basePalette.lanternColor),
  };

  const validStyles: TrackConfig['environmentStyle'][] = [
    'neon_alley',
    'cyber_highway',
    'tropical_future',
    'retro_arcade',
    'sunset_boulevard',
  ];
  const environmentStyle = validStyles.includes(raw.environmentStyle as TrackConfig['environmentStyle'])
    ? (raw.environmentStyle as TrackConfig['environmentStyle'])
    : 'neon_alley';

  const validElevations: SegmentElevation[] = ['flat', 'up', 'down'];
  const segmentElevations: SegmentElevation[] =
    Array.isArray(raw.segmentElevations) && raw.segmentElevations.length >= 6
      ? raw.segmentElevations
          .slice(0, 12)
          .map((e) => (validElevations.includes(e) ? e : 'flat'))
      : ['flat', 'up', 'flat', 'down', 'flat', 'up', 'flat', 'down', 'flat', 'up', 'down', 'flat'];

  const narrowSegmentIndices = Array.isArray(raw.narrowSegmentIndices)
    ? raw.narrowSegmentIndices.filter((n) => Number.isInteger(n) && n >= 1 && n <= 10).slice(0, 3)
    : [3, 8];

  const validObs: ObstacleKind[] = [
    'cone',
    'barrier',
    'kopi_spill',
    'durian_bin',
    'speed_bump',
    'bubble_mine',
  ];
  const preferredObstacles = Array.isArray(raw.preferredObstacles)
    ? raw.preferredObstacles.filter((o): o is ObstacleKind => validObs.includes(o))
    : validObs;

  const lengthMeters = 1539; // Normalized to 45s at 34.2 m/s (5% slower & 5% shorter)
  const seed = typeof raw.seed === 'number' && Number.isFinite(raw.seed) ? raw.seed : Date.now() % 999999;

  const layout = buildDeterministicTrackLayout({
    seed,
    lengthMeters,
    segmentElevations,
    narrowSegmentIndices,
    preferredObstacles,
    hazardDensity: typeof raw.hazardDensity === 'number' ? raw.hazardDensity : 0.85,
  });

  const cleanName =
    typeof raw.name === 'string' && raw.name.trim().length > 0
      ? raw.name.trim().slice(0, 50)
      : 'AI Snapped Circuit';

  const cleanSummary =
    typeof raw.theme_summary === 'string' && raw.theme_summary.trim().length > 0
      ? raw.theme_summary.trim().slice(0, 180)
      : 'Custom AI-generated 4-lane track derived from your captured scene.';

  return {
    id: raw.id && /^[a-zA-Z0-9_-]+$/.test(raw.id) ? raw.id : `track_custom_${Date.now()}`,
    name: cleanName,
    theme_summary: cleanSummary,
    lengthMeters,
    targetSeconds: TRACK_TARGET_SECONDS,
    palette,
    environmentStyle,
    ...layout,
    isCustom: true,
    createdAt: Date.now(),
    modelUsed: raw.modelUsed,
  };
}

export function formatRaceTime(seconds: number): string {
  const safe = Math.max(0, seconds);
  const mins = Math.floor(safe / 60);
  const secs = Math.floor(safe % 60);
  const tenths = Math.floor((safe * 10) % 10);
  return `${mins}:${secs.toString().padStart(2, '0')}.${tenths}`;
}

export function countWords(text: string): number {
  return text.trim().split(/\s+/).filter(Boolean).length;
}

export function sortStandingsForDisplay(standings: RacerStanding[]): RacerStanding[] {
  return [...standings].sort((a, b) => a.rank - b.rank);
}
