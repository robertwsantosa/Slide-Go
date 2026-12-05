export type CharacterId = 'merlion' | 'taurus' | 'gemini' | 'virgo';

export type KartId =
  | 'tissue_packet'
  | 'paper_airplane'
  | 'rooster_bowl'
  | 'sg_mat'
  | 'soup_spoon';

export type PowerUpType = 'speed_boost' | 'bubble_mine' | 'glue_shot';

export type ObstacleKind =
  | 'cone'
  | 'barrier'
  | 'kopi_spill'
  | 'durian_bin'
  | 'speed_bump'
  | 'bubble_mine';

export type VoiceName = 'Puck' | 'Charon' | 'Kore' | 'Fenrir' | 'Zephyr';

export type GamePhase =
  | 'welcome'
  | 'calibrating'
  | 'countdown_ready'
  | 'countdown_321'
  | 'racing'
  | 'paused'
  | 'results';

export type CountdownStep = 'READY' | '3' | '2' | '1' | 'GO!';

export interface CharacterOption {
  id: CharacterId;
  name: string;
  accentHex: string;
}

export interface KartOption {
  id: KartId;
  name: string;
  accentHex: string;
}

export interface NpcPersona {
  name: string;
  personality: string;
}

export interface PersonaEventQuips {
  jump?: string[];
  powerup_use: string[];
  collision: string[];
  overtake: string[];
  overtaken: string[];
  victory: string[];
}

export interface RacePersona {
  id: string;
  race_name: string;
  intro_sentence: string;
  start_announcement: string;
  voice_style: string;
  voice_name: VoiceName;
  obstacle_sequence: string[];
  npc_personas: [NpcPersona, NpcPersona, NpcPersona];
  event_quips: PersonaEventQuips;
  isCustom?: boolean;
  createdAt?: number;
  modelUsed?: string;
}

export type SegmentElevation = 'flat' | 'up' | 'down';

export interface TrackSegment {
  index: number;
  startZ: number;
  endZ: number;
  elevation: SegmentElevation;
  narrowLanes: number[];
  hazardDensity: number;
}

export interface TrackHazard {
  id: string;
  kind: ObstacleKind;
  lane: number; // 0..3
  z: number;
}

export interface TrackRamp {
  id: string;
  lane: number; // 0..3
  z: number;
  length: number;
}

export interface TrackPowerUpNode {
  id: string;
  type: PowerUpType;
  lane: number; // 0..3
  z: number;
}

export interface TrackPalette {
  skyTop: string;
  skyHorizon: string;
  fogColor: string;
  roadBase: string;
  roadLaneLine: string;
  railPrimary: string;
  railSecondary: string;
  accentWarm: string;
  accentCool: string;
  buildingBase: string;
  buildingWindow: string;
  lanternColor: string;
}

export interface TrackConfig {
  id: string;
  name: string;
  theme_summary: string;
  lengthMeters: number;
  targetSeconds: number;
  palette: TrackPalette;
  environmentStyle: 'neon_alley' | 'cyber_highway' | 'tropical_future' | 'retro_arcade' | 'sunset_boulevard';
  segments: TrackSegment[];
  hazards: TrackHazard[];
  ramps: TrackRamp[];
  powerups: TrackPowerUpNode[];
  isCustom?: boolean;
  createdAt?: number;
  modelUsed?: string;
}

export type JumpGestureMode = 'mouth_open' | 'head_bob';
export type PowerUpGestureMode = 'shoulder_shrug' | 'hand_raise';

export interface RaceSettings {
  playerMode: 'single' | 'pvp_future';
  cameraMode: 'third_person';
  sfxEnabled: boolean;
  voiceEnabled: boolean;
  cameraEnabled: boolean;
  jumpAction: JumpGestureMode;
  powerUpAction: PowerUpGestureMode;
}

export interface RacerHudDot {
  id: string;
  name: string;
  isPlayer: boolean;
  progress: number; // 0..1
  rank: number;
}

export interface RaceHudSnapshot {
  rank: number;
  totalRacers: number;
  speedKmh: number;
  elapsedSec: number;
  progress: number;
  heldPowerUp: PowerUpType | null;
  activeBoostSec: number;
  glueSlowSec: number;
  dots: RacerHudDot[];
  isTrial: boolean;
  commentaryText: string;
  commentarySpeaker: string;
}

export interface RacerStanding {
  id: string;
  name: string;
  characterId: CharacterId;
  kartId: KartId;
  isPlayer: boolean;
  rank: number;
  finishTimeSec: number;
  finished: boolean;
}

export interface RaceResultSummary {
  isTrial: boolean;
  trackId: string;
  trackName: string;
  personaId: string;
  personaName: string;
  characterId: CharacterId;
  kartId: KartId;
  playerRank: number;
  finishTimeSec: number;
  topSpeedKmh: number;
  powerupsUsed: number;
  hitsTaken: number;
  standings: RacerStanding[];
  victoryLine: string;
}

export interface RaceHistoryEntry {
  id: string;
  createdAtMs: number;
  trackName: string;
  personaName: string;
  characterId: CharacterId;
  kartId: KartId;
  rank: number;
  finishTimeSec: number;
  topSpeedKmh: number;
  powerupsUsed: number;
  hitsTaken: number;
}

export interface TrackerTelemetry {
  active: boolean;
  backend: 'gpu' | 'cpu' | 'off';
  faceDetected: boolean;
  poseDetected: boolean;
  rawHeadAngleDeg: number;
  smoothedHeadAngleDeg: number;
  relativeHeadAngleDeg: number;
  jawOpen: number;
  mouthJumpActive: boolean;
  shoulderLiftRatio: number;
  shrugActive: boolean;
  calibrated: boolean;
  calibrationProgress: number;
  calibrationStatus: 'CALIBRATION OK!' | 'NOT READY YET';
  errorMessage: string | null;
}

export interface CountdownSchedule {
  readyDurationMs: number;
  beatMs: number;
  t3Ms: number;
  t2Ms: number;
  t1Ms: number;
  tGoMs: number;
  totalMs: number;
}
