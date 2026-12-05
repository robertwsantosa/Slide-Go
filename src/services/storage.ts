import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore';
import type { RaceHistoryEntry, RacePersona, RaceSettings, TrackConfig } from '../game/types';
import { sanitizePersona, sanitizeTrackConfig } from '../game/rules';
import { db, handleFirestoreError, OperationType } from './firebase';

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
};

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

// ---- Firestore Owner-Scoped Persistence Helpers ----

function safeDocId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64);
  return cleaned.length > 0 ? cleaned : `doc_${Date.now()}`;
}

export async function savePersonaToCloud(uid: string, persona: RacePersona): Promise<void> {
  const docId = safeDocId(persona.id);
  const path = `users/${uid}/customPersonas/${docId}`;
  try {
    await setDoc(doc(db, 'users', uid, 'customPersonas', docId), {
      ownerId: uid,
      personaId: docId,
      race_name: persona.race_name.slice(0, 60),
      intro_sentence: persona.intro_sentence.slice(0, 120),
      start_announcement: persona.start_announcement.slice(0, 100),
      voice_style: persona.voice_style.slice(0, 140),
      voice_name: persona.voice_name,
      obstacle_sequence: persona.obstacle_sequence.slice(0, 6),
      npc_personas: persona.npc_personas.slice(0, 3),
      event_quips: persona.event_quips,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deletePersonaFromCloud(uid: string, personaId: string): Promise<void> {
  const docId = safeDocId(personaId);
  const path = `users/${uid}/customPersonas/${docId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'customPersonas', docId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function loadPersonasFromCloud(uid: string): Promise<RacePersona[]> {
  const path = `users/${uid}/customPersonas`;
  try {
    const q = query(
      collection(db, 'users', uid, 'customPersonas'),
      where('ownerId', '==', uid),
      orderBy('createdAt', 'desc'),
      limit(MAX_CUSTOM_ITEMS)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return sanitizePersona(
        {
          id: data.personaId || d.id,
          race_name: data.race_name,
          intro_sentence: data.intro_sentence,
          start_announcement: data.start_announcement,
          voice_style: data.voice_style,
          voice_name: data.voice_name,
          obstacle_sequence: data.obstacle_sequence,
          npc_personas: data.npc_personas,
          event_quips: data.event_quips,
          isCustom: true,
        },
        d.id
      );
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveTrackToCloud(uid: string, track: TrackConfig): Promise<void> {
  const docId = safeDocId(track.id);
  const path = `users/${uid}/customTracks/${docId}`;
  try {
    // Store compact deterministic metadata (never store raw base64 photos in Firestore!)
    await setDoc(doc(db, 'users', uid, 'customTracks', docId), {
      ownerId: uid,
      trackId: docId,
      name: track.name.slice(0, 50),
      theme_summary: track.theme_summary.slice(0, 180),
      environmentStyle: track.environmentStyle,
      palette: track.palette,
      segmentElevations: track.segments.map((s) => s.elevation).slice(0, 12),
      narrowSegmentIndices: track.segments
        .filter((s) => s.narrowLanes.length > 0)
        .map((s) => s.index)
        .slice(0, 3),
      hazardDensity: track.segments[0]?.hazardDensity ?? 0.85,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function loadTracksFromCloud(uid: string): Promise<TrackConfig[]> {
  const path = `users/${uid}/customTracks`;
  try {
    const q = query(
      collection(db, 'users', uid, 'customTracks'),
      where('ownerId', '==', uid),
      orderBy('createdAt', 'desc'),
      limit(MAX_CUSTOM_ITEMS)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return sanitizeTrackConfig({
        id: data.trackId || d.id,
        name: data.name,
        theme_summary: data.theme_summary,
        environmentStyle: data.environmentStyle,
        palette: data.palette,
        segmentElevations: data.segmentElevations,
        narrowSegmentIndices: data.narrowSegmentIndices,
        hazardDensity: data.hazardDensity,
      });
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveRaceHistoryToCloud(
  uid: string,
  entry: RaceHistoryEntry
): Promise<void> {
  const docId = safeDocId(entry.id);
  const path = `users/${uid}/raceHistory/${docId}`;
  try {
    await setDoc(doc(db, 'users', uid, 'raceHistory', docId), {
      ownerId: uid,
      entryId: docId,
      trackName: entry.trackName.slice(0, 50),
      personaName: entry.personaName.slice(0, 60),
      characterId: entry.characterId,
      kartId: entry.kartId,
      rank: entry.rank,
      finishTimeSec: entry.finishTimeSec,
      topSpeedKmh: entry.topSpeedKmh,
      powerupsUsed: entry.powerupsUsed,
      hitsTaken: entry.hitsTaken,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function loadRaceHistoryFromCloud(uid: string): Promise<RaceHistoryEntry[]> {
  const path = `users/${uid}/raceHistory`;
  try {
    const q = query(
      collection(db, 'users', uid, 'raceHistory'),
      where('ownerId', '==', uid),
      orderBy('createdAt', 'desc'),
      limit(MAX_HISTORY_ITEMS)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      const ts = data.createdAt?.toMillis ? data.createdAt.toMillis() : Date.now();
      return {
        id: data.entryId || d.id,
        createdAtMs: ts,
        trackName: String(data.trackName || 'Neon Future'),
        personaName: String(data.personaName || 'Great Singapore Chope Dash'),
        characterId: data.characterId || 'merlion',
        kartId: data.kartId || 'tissue_packet',
        rank: Number(data.rank || 1),
        finishTimeSec: Number(data.finishTimeSec || 45),
        topSpeedKmh: Number(data.topSpeedKmh || 130),
        powerupsUsed: Number(data.powerupsUsed || 0),
        hitsTaken: Number(data.hitsTaken || 0),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}
