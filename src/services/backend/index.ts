import { createFirebaseBackend } from './firebaseAdapter';
import { createSupabaseBackend } from './supabaseAdapter';
import type { BackendProvider, BackendProviderName } from './types';

export type { AuthProvider, AuthUser, BackendProvider, BackendProviderName, CloudStorageProvider } from './types';

function resolveProviderName(): BackendProviderName {
  const raw = String(import.meta.env.VITE_BACKEND_PROVIDER || 'firebase')
    .trim()
    .toLowerCase();
  return raw === 'supabase' ? 'supabase' : 'firebase';
}

let cachedBackend: BackendProvider | null = null;

/**
 * Single active Auth + Cloud Database backend instance.
 * Defaults to Firebase (Firestore + Firebase Auth); switch to Supabase by setting
 * `VITE_BACKEND_PROVIDER=supabase` with `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`.
 */
export function getBackend(): BackendProvider {
  if (!cachedBackend) {
    cachedBackend =
      resolveProviderName() === 'supabase'
        ? createSupabaseBackend()
        : createFirebaseBackend();
  }
  return cachedBackend;
}

export const backend: BackendProvider = getBackend();
