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
import type { User } from 'firebase/auth';
import type { RaceHistoryEntry, RacePersona, TrackConfig } from '../../game/types';
import { sanitizePersona, sanitizeTrackConfig } from '../../game/rules';
import {
  db,
  handleFirestoreError,
  OperationType,
  signInWithGoogle as firebaseSignInWithGoogle,
  signOutUser as firebaseSignOutUser,
  subscribeToAuth as firebaseSubscribeToAuth,
} from '../firebase';
import type { AuthUser, BackendProvider } from './types';

const MAX_CUSTOM_ITEMS = 10;
const MAX_HISTORY_ITEMS = 25;

function safeDocId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64);
  return cleaned.length > 0 ? cleaned : `doc_${Date.now()}`;
}

function toAuthUser(user: User | null): AuthUser | null {
  if (!user) return null;
  return {
    uid: user.uid,
    email: user.email,
    displayName: user.displayName,
  };
}

export function createFirebaseBackend(): BackendProvider {
  return {
    name: 'firebase',
    auth: {
      async signInWithGoogle(): Promise<AuthUser> {
        const user = await firebaseSignInWithGoogle();
        return {
          uid: user.uid,
          email: user.email,
          displayName: user.displayName,
        };
      },
      async signOut(): Promise<void> {
        await firebaseSignOutUser();
      },
      subscribeToAuth(cb: (user: AuthUser | null) => void): () => void {
        return firebaseSubscribeToAuth((fbUser) => cb(toAuthUser(fbUser)));
      },
    },
    storage: {
      async savePersona(uid: string, persona: RacePersona): Promise<void> {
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
      },

      async deletePersona(uid: string, personaId: string): Promise<void> {
        const docId = safeDocId(personaId);
        const path = `users/${uid}/customPersonas/${docId}`;
        try {
          await deleteDoc(doc(db, 'users', uid, 'customPersonas', docId));
        } catch (error) {
          handleFirestoreError(error, OperationType.DELETE, path);
        }
      },

      async loadPersonas(uid: string): Promise<RacePersona[]> {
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
      },

      async saveTrack(uid: string, track: TrackConfig): Promise<void> {
        const docId = safeDocId(track.id);
        const path = `users/${uid}/customTracks/${docId}`;
        try {
          // Store compact deterministic metadata (never store raw base64 photos!)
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
      },

      async deleteTrack(uid: string, trackId: string): Promise<void> {
        const docId = safeDocId(trackId);
        const path = `users/${uid}/customTracks/${docId}`;
        try {
          await deleteDoc(doc(db, 'users', uid, 'customTracks', docId));
        } catch (error) {
          handleFirestoreError(error, OperationType.DELETE, path);
        }
      },

      async loadTracks(uid: string): Promise<TrackConfig[]> {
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
      },

      async saveRaceHistory(uid: string, entry: RaceHistoryEntry): Promise<void> {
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
      },

      async loadRaceHistory(uid: string): Promise<RaceHistoryEntry[]> {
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
      },
    },
  };
}
