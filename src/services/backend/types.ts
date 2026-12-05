import type { RaceHistoryEntry, RacePersona, TrackConfig } from '../../game/types';

export type BackendProviderName = 'firebase' | 'supabase';

/**
 * Provider-neutral authenticated user shape used across UI & App state.
 * Decouples React components from `firebase/auth` or `@supabase/supabase-js` SDK types.
 */
export interface AuthUser {
  uid: string;
  email: string | null;
  displayName: string | null;
}

export interface AuthProvider {
  signInWithGoogle(): Promise<AuthUser>;
  signOut(): Promise<void>;
  subscribeToAuth(cb: (user: AuthUser | null) => void): () => void;
}

export interface CloudStorageProvider {
  savePersona(uid: string, persona: RacePersona): Promise<void>;
  deletePersona(uid: string, personaId: string): Promise<void>;
  loadPersonas(uid: string): Promise<RacePersona[]>;

  saveTrack(uid: string, track: TrackConfig): Promise<void>;
  deleteTrack(uid: string, trackId: string): Promise<void>;
  loadTracks(uid: string): Promise<TrackConfig[]>;

  saveRaceHistory(uid: string, entry: RaceHistoryEntry): Promise<void>;
  loadRaceHistory(uid: string): Promise<RaceHistoryEntry[]>;
}

export interface BackendProvider {
  readonly name: BackendProviderName;
  readonly auth: AuthProvider;
  readonly storage: CloudStorageProvider;
}
