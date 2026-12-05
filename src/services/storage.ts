import type {
  JumpGestureMode,
  PowerUpGestureMode,
  RaceHistoryEntry,
  RacePersona,
  RaceSettings,
  TrackConfig,
} from '../game/types';
import { sanitizePersona } from '../game/rules';
import { backend } from './backend';

const LS_PERSONAS = 'slidego_custom_personas_v1';
const LS_TRACKS = 'slidego_custom_tracks_v1';
const LS_HISTORY = 'slidego_race_history_v1';
const LS_SETTINGS = 'slidego_settings_v1';

const MAX_CUSTOM_ITEMS = 10;
const MAX_HISTORY_ITEMS = 25;

export const DEFAULT_SETTINGS: RaceSettings = {
  playerMode: 'single',
  cameraMode: 'third_person',
  sfxEnabled: true,
  voiceEnabled: true,
  cameraEnabled: true,
  jumpAction: 'mouth_open',
  powerUpAction: 'shoulder_shrug',
};

function sanitizeJumpAction(val: unknown): JumpGestureMode {
  return val === 'head_bob' ? 'head_bob' : 'mouth_open';
}

function sanitizePowerUpAction(val: unknown): PowerUpGestureMode {
  return val === 'hand_raise' ? 'hand_raise' : 'shoulder_shrug';
}

// ---- Local Storage Helpers ----

export function loadLocalSettings(): RaceSettings {
  try {
    const raw = localStorage.getItem(LS_SETTINGS);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<RaceSettings>;
    return {
      playerMode: 'single',
      cameraMode: 'third_person',
      sfxEnabled: typeof parsed.sfxEnabled === 'boolean' ? parsed.sfxEnabled : true,
      voiceEnabled: typeof parsed.voiceEnabled === 'boolean' ? parsed.voiceEnabled : true,
      cameraEnabled: typeof parsed.cameraEnabled === 'boolean' ? parsed.cameraEnabled : true,
      jumpAction: sanitizeJumpAction(parsed.jumpAction),
      powerUpAction: sanitizePowerUpAction(parsed.powerUpAction),
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveLocalSettings(settings: RaceSettings): void {
  try {
    localStorage.setItem(LS_SETTINGS, JSON.stringify(settings));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadLocalCustomPersonas(): RacePersona[] {
  try {
    const raw = localStorage.getItem(LS_PERSONAS);
    if (!raw) return [];
    const arr = JSON.parse(raw);
    if (!Array.isArray(arr)) return [];
    return arr.slice(0, MAX_CUSTOM_ITEMS).map((item) => sanitizePersona(item));
  } catch {
    return [];
  }
}

export function saveLocalCustomPersonas(personas: RacePersona[]): void {
  try {
    localStorage.setItem(LS_PERSONAS, JSON.stringify(personas.slice(0, MAX_CUSTOM_ITEMS)));
  } catch {
    // Ignore
  }
}

export function loadLocalCustomTracks(): TrackConfig[] {
  try {
    const raw = localStorage.getItem(LS_TRACKS);
    if (!raw) return [];
    const arr = JSON.parse(raw);
    if (!Array.isArray(arr)) return [];
    return arr.slice(0, MAX_CUSTOM_ITEMS).filter((t) => t && typeof t.id === 'string' && t.palette);
  } catch {
    return [];
  }
}

export function saveLocalCustomTracks(tracks: TrackConfig[]): void {
  try {
    localStorage.setItem(LS_TRACKS, JSON.stringify(tracks.slice(0, MAX_CUSTOM_ITEMS)));
  } catch {
    // Ignore
  }
}

export function loadLocalRaceHistory(): RaceHistoryEntry[] {
  try {
    const raw = localStorage.getItem(LS_HISTORY);
    if (!raw) return [];
    const arr = JSON.parse(raw);
    if (!Array.isArray(arr)) return [];
    return arr.slice(0, MAX_HISTORY_ITEMS);
  } catch {
    return [];
  }
}

export function saveLocalRaceHistory(entries: RaceHistoryEntry[]): void {
  try {
    localStorage.setItem(LS_HISTORY, JSON.stringify(entries.slice(0, MAX_HISTORY_ITEMS)));
  } catch {
    // Ignore
  }
}

// ---- Provider-Agnostic Cloud Persistence Helpers (delegates to active BackendProvider) ----

export async function savePersonaToCloud(uid: string, persona: RacePersona): Promise<void> {
  return backend.storage.savePersona(uid, persona);
}

export async function deletePersonaFromCloud(uid: string, personaId: string): Promise<void> {
  return backend.storage.deletePersona(uid, personaId);
}

export async function loadPersonasFromCloud(uid: string): Promise<RacePersona[]> {
  return backend.storage.loadPersonas(uid);
}

export async function saveTrackToCloud(uid: string, track: TrackConfig): Promise<void> {
  return backend.storage.saveTrack(uid, track);
}

export async function deleteTrackFromCloud(uid: string, trackId: string): Promise<void> {
  return backend.storage.deleteTrack(uid, trackId);
}

export async function loadTracksFromCloud(uid: string): Promise<TrackConfig[]> {
  return backend.storage.loadTracks(uid);
}

export async function saveRaceHistoryToCloud(
  uid: string,
  entry: RaceHistoryEntry
): Promise<void> {
  return backend.storage.saveRaceHistory(uid, entry);
}

export async function loadRaceHistoryFromCloud(uid: string): Promise<RaceHistoryEntry[]> {
  return backend.storage.loadRaceHistory(uid);
}
