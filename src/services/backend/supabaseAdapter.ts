import type { RaceHistoryEntry, RacePersona, TrackConfig } from '../../game/types';
import { sanitizePersona, sanitizeTrackConfig } from '../../game/rules';
import type { AuthUser, BackendProvider } from './types';

const SESSION_STORAGE_KEY = 'slidego_supabase_session_v1';
const MAX_CUSTOM_ITEMS = 10;
const MAX_HISTORY_ITEMS = 25;

interface StoredSupabaseSession {
  access_token: string;
  refresh_token?: string;
  user: AuthUser;
}

function safeId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64);
  return cleaned.length > 0 ? cleaned : `row_${Date.now()}`;
}

function getSupabaseConfig(): { url: string; anonKey: string } {
  const url = String(import.meta.env.VITE_SUPABASE_URL || '').replace(/\/+$/, '');
  const anonKey = String(import.meta.env.VITE_SUPABASE_ANON_KEY || '');
  if (!url || !anonKey) {
    throw new Error(
      'Supabase backend is selected, but VITE_SUPABASE_URL or VITE_SUPABASE_ANON_KEY is missing. See DATABASE_MIGRATION.md.'
    );
  }
  return { url, anonKey };
}

function readStoredSession(): StoredSupabaseSession | null {
  try {
    const raw = localStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredSupabaseSession;
    if (!parsed?.access_token || !parsed?.user?.uid) return null;
    return parsed;
  } catch {
    return null;
  }
}

function writeStoredSession(session: StoredSupabaseSession | null): void {
  try {
    if (!session) {
      localStorage.removeItem(SESSION_STORAGE_KEY);
    } else {
      localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));
    }
  } catch {
    // Ignore storage quota errors
  }
}

/**
 * Lightweight, zero-dependency Supabase adapter (GoTrue OAuth + PostgREST REST API).
 * Implements the exact same `BackendProvider` contract as `firebaseAdapter.ts`.
 * Activate by applying `supabase/schema.sql` and setting:
 *   VITE_BACKEND_PROVIDER=supabase
 *   VITE_SUPABASE_URL=...
 *   VITE_SUPABASE_ANON_KEY=...
 */
export function createSupabaseBackend(): BackendProvider {
  const listeners = new Set<(user: AuthUser | null) => void>();
  let currentSession: StoredSupabaseSession | null = readStoredSession();

  const notify = () => {
    const u = currentSession?.user ?? null;
    listeners.forEach((cb) => cb(u));
  };

  async function restFetch<T>(
    path: string,
    init: RequestInit & { prefer?: string } = {}
  ): Promise<T> {
    const { url, anonKey } = getSupabaseConfig();
    const token = currentSession?.access_token;
    if (!token) {
      throw new Error('Not signed in to Supabase.');
    }
    const headers: Record<string, string> = {
      apikey: anonKey,
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    };
    if (init.prefer) {
      headers.Prefer = init.prefer;
    }
    const res = await fetch(`${url}/rest/v1/${path}`, {
      ...init,
      headers: { ...headers, ...(init.headers as Record<string, string> | undefined) },
    });
    if (!res.ok) {
      const body = await res.text().catch(() => '');
      throw new Error(`Supabase REST error (${res.status}): ${body.slice(0, 200)}`);
    }
    if (res.status === 204) return undefined as T;
    const text = await res.text();
    return (text ? JSON.parse(text) : undefined) as T;
  }

  async function hydrateFromHashIfPresent(): Promise<void> {
    if (typeof window === 'undefined' || !window.location.hash.includes('access_token=')) return;
    const params = new URLSearchParams(window.location.hash.slice(1));
    const accessToken = params.get('access_token');
    const refreshToken = params.get('refresh_token') || undefined;
    if (!accessToken) return;

    try {
      const { url, anonKey } = getSupabaseConfig();
      const res = await fetch(`${url}/auth/v1/user`, {
        headers: { apikey: anonKey, Authorization: `Bearer ${accessToken}` },
      });
      if (!res.ok) return;
      const data = (await res.json()) as {
        id: string;
        email?: string | null;
        user_metadata?: { full_name?: string; name?: string };
      };
      const user: AuthUser = {
        uid: data.id,
        email: data.email ?? null,
        displayName:
          data.user_metadata?.full_name || data.user_metadata?.name || data.email?.split('@')[0] || 'Racer',
      };
      currentSession = { access_token: accessToken, refresh_token: refreshToken, user };
      writeStoredSession(currentSession);
      window.history.replaceState(null, '', window.location.pathname + window.location.search);

      // Upsert profile row
      await restFetch('profiles?on_conflict=id', {
        method: 'POST',
        prefer: 'resolution=merge-duplicates,return=minimal',
        body: JSON.stringify({
          id: user.uid,
          display_name: (user.displayName || 'Racer').slice(0, 60),
          updated_at: new Date().toISOString(),
        }),
      }).catch(() => {});

      notify();
    } catch {
      // Ignore malformed OAuth hash
    }
  }

  return {
    name: 'supabase',
    auth: {
      async signInWithGoogle(): Promise<AuthUser> {
        const { url } = getSupabaseConfig();
        const redirectTo = encodeURIComponent(window.location.origin + window.location.pathname);
        window.location.assign(`${url}/auth/v1/authorize?provider=google&redirect_to=${redirectTo}`);
        // Navigation redirects away; return pending promise cleanly
        return new Promise<AuthUser>(() => {});
      },

      async signOut(): Promise<void> {
        const token = currentSession?.access_token;
        currentSession = null;
        writeStoredSession(null);
        notify();
        if (token) {
          try {
            const { url, anonKey } = getSupabaseConfig();
            await fetch(`${url}/auth/v1/logout`, {
              method: 'POST',
              headers: { apikey: anonKey, Authorization: `Bearer ${token}` },
            });
          } catch {
            // Local session is already cleared
          }
        }
      },

      subscribeToAuth(cb: (user: AuthUser | null) => void): () => void {
        listeners.add(cb);
        cb(currentSession?.user ?? null);
        void hydrateFromHashIfPresent();
        return () => {
          listeners.delete(cb);
        };
      },
    },

    storage: {
      async savePersona(uid: string, persona: RacePersona): Promise<void> {
        const id = safeId(persona.id);
        await restFetch('custom_personas?on_conflict=owner_id,persona_id', {
          method: 'POST',
          prefer: 'resolution=merge-duplicates,return=minimal',
          body: JSON.stringify({
            owner_id: uid,
            persona_id: id,
            race_name: persona.race_name.slice(0, 60),
            intro_sentence: persona.intro_sentence.slice(0, 120),
            start_announcement: persona.start_announcement.slice(0, 100),
            voice_style: persona.voice_style.slice(0, 140),
            voice_name: persona.voice_name,
            obstacle_sequence: persona.obstacle_sequence.slice(0, 6),
            npc_personas: persona.npc_personas.slice(0, 3),
            event_quips: persona.event_quips,
          }),
        });
      },

      async deletePersona(uid: string, personaId: string): Promise<void> {
        const id = safeId(personaId);
        await restFetch(
          `custom_personas?owner_id=eq.${encodeURIComponent(uid)}&persona_id=eq.${encodeURIComponent(id)}`,
          { method: 'DELETE', prefer: 'return=minimal' }
        );
      },

      async loadPersonas(uid: string): Promise<RacePersona[]> {
        const rows = await restFetch<Array<Record<string, unknown>>>(
          `custom_personas?owner_id=eq.${encodeURIComponent(uid)}&order=created_at.desc&limit=${MAX_CUSTOM_ITEMS}`
        );
        return (rows || []).map((row) =>
          sanitizePersona(
            {
              id: String(row.persona_id || ''),
              race_name: row.race_name as string,
              intro_sentence: row.intro_sentence as string,
              start_announcement: row.start_announcement as string,
              voice_style: row.voice_style as string,
              voice_name: row.voice_name as RacePersona['voice_name'],
              obstacle_sequence: row.obstacle_sequence as RacePersona['obstacle_sequence'],
              npc_personas: row.npc_personas as RacePersona['npc_personas'],
              event_quips: row.event_quips as RacePersona['event_quips'],
              isCustom: true,
            },
            String(row.persona_id || '')
          )
        );
      },

      async saveTrack(uid: string, track: TrackConfig): Promise<void> {
        const id = safeId(track.id);
        await restFetch('custom_tracks?on_conflict=owner_id,track_id', {
          method: 'POST',
          prefer: 'resolution=merge-duplicates,return=minimal',
          body: JSON.stringify({
            owner_id: uid,
            track_id: id,
            name: track.name.slice(0, 50),
            theme_summary: track.theme_summary.slice(0, 180),
            environment_style: track.environmentStyle,
            palette: track.palette,
            segment_elevations: track.segments.map((s) => s.elevation).slice(0, 12),
            narrow_segment_indices: track.segments
              .filter((s) => s.narrowLanes.length > 0)
              .map((s) => s.index)
              .slice(0, 3),
            hazard_density: track.segments[0]?.hazardDensity ?? 0.85,
          }),
        });
      },

      async deleteTrack(uid: string, trackId: string): Promise<void> {
        const id = safeId(trackId);
        await restFetch(
          `custom_tracks?owner_id=eq.${encodeURIComponent(uid)}&track_id=eq.${encodeURIComponent(id)}`,
          { method: 'DELETE', prefer: 'return=minimal' }
        );
      },

      async loadTracks(uid: string): Promise<TrackConfig[]> {
        const rows = await restFetch<Array<Record<string, unknown>>>(
          `custom_tracks?owner_id=eq.${encodeURIComponent(uid)}&order=created_at.desc&limit=${MAX_CUSTOM_ITEMS}`
        );
        return (rows || []).map((row) =>
          sanitizeTrackConfig({
            id: String(row.track_id || ''),
            name: row.name as string,
            theme_summary: row.theme_summary as string,
            environmentStyle: row.environment_style as TrackConfig['environmentStyle'],
            palette: row.palette as Partial<TrackConfig['palette']>,
            segmentElevations: row.segment_elevations as TrackConfig['segments'][number]['elevation'][],
            narrowSegmentIndices: row.narrow_segment_indices as number[],
            hazardDensity: Number(row.hazard_density ?? 0.85),
          })
        );
      },

      async saveRaceHistory(uid: string, entry: RaceHistoryEntry): Promise<void> {
        const id = safeId(entry.id);
        await restFetch('race_history?on_conflict=owner_id,entry_id', {
          method: 'POST',
          prefer: 'resolution=merge-duplicates,return=minimal',
          body: JSON.stringify({
            owner_id: uid,
            entry_id: id,
            track_name: entry.trackName.slice(0, 50),
            persona_name: entry.personaName.slice(0, 60),
            character_id: entry.characterId,
            kart_id: entry.kartId,
            rank: entry.rank,
            finish_time_sec: entry.finishTimeSec,
            top_speed_kmh: entry.topSpeedKmh,
            powerups_used: entry.powerupsUsed,
            hits_taken: entry.hitsTaken,
          }),
        });
      },

      async loadRaceHistory(uid: string): Promise<RaceHistoryEntry[]> {
        const rows = await restFetch<Array<Record<string, unknown>>>(
          `race_history?owner_id=eq.${encodeURIComponent(uid)}&order=created_at.desc&limit=${MAX_HISTORY_ITEMS}`
        );
        return (rows || []).map((row) => ({
          id: String(row.entry_id || ''),
          createdAtMs: row.created_at ? Date.parse(String(row.created_at)) || Date.now() : Date.now(),
          trackName: String(row.track_name || 'Neon Future'),
          personaName: String(row.persona_name || 'Great Singapore Chope Dash'),
          characterId: (row.character_id as RaceHistoryEntry['characterId']) || 'merlion',
          kartId: (row.kart_id as RaceHistoryEntry['kartId']) || 'tissue_packet',
          rank: Number(row.rank || 1),
          finishTimeSec: Number(row.finish_time_sec || 45),
          topSpeedKmh: Number(row.top_speed_kmh || 130),
          powerupsUsed: Number(row.powerups_used || 0),
          hitsTaken: Number(row.hits_taken || 0),
        }));
      },
    },
  };
}
