# Swapping the Backend Layer

All Google login and cloud storage calls in **Slide & Go** (custom racer personas, custom race tracks, and race history) are routed through a swappable, provider-neutral backend layer. The app continues running on **Firebase** by default, with a ready-to-use **Supabase** adapter, PostgreSQL schema with row-level security, and zero UI changes required when switching providers.

## Architecture

- `src/services/backend/types.ts` — Shared `AuthUser`, `AuthProvider`, `CloudStorageProvider`, and `BackendProvider` interfaces.
- `src/services/backend/firebaseAdapter.ts` — Default adapter wrapping Firebase Auth and Firestore (`src/services/firebase.ts`).
- `src/services/backend/supabaseAdapter.ts` — Zero-dependency adapter using Supabase GoTrue OAuth and PostgREST REST API.
- `src/services/backend/index.ts` — Selects the active adapter based on `VITE_BACKEND_PROVIDER` (`firebase` by default).
- `src/services/storage.ts` — Local cache (`localStorage`) plus cloud persistence delegated to `backend.storage`.
- `supabase/schema.sql` — PostgreSQL table definitions and owner-scoped Row-Level Security (RLS) policies for Supabase.

## Switching from Firebase to Supabase (3 Steps)

1. **Create Tables & RLS Policies**
   In your Supabase project's **SQL Editor**, run [`supabase/schema.sql`](./supabase/schema.sql). This creates `profiles`, `custom_personas`, `custom_tracks`, and `race_history` with strict owner-only Row-Level Security (`auth.uid() = owner_id`).

2. **Enable Google OAuth in Supabase**
   Go to **Authentication → Providers → Google**, enable it with your Google OAuth Client ID and Secret, and add your app URL (e.g. `http://localhost:3000` and your production URL) under **Authentication → URL Configuration → Redirect URLs**.

3. **Set Environment Variables**
   Add the following to your environment (see `.env.example`):
   ```env
   VITE_BACKEND_PROVIDER=supabase
   VITE_SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
   VITE_SUPABASE_ANON_KEY=YOUR_SUPABASE_ANON_KEY
   ```
   Restart or rebuild the app. Remove those variables or set `VITE_BACKEND_PROVIDER=firebase` at any time to switch back to Firebase.

## Adding Another Database Provider

Create a new file in `src/services/backend/` that exports a factory function returning `BackendProvider`, then register its key in `src/services/backend/index.ts`. No changes to `src/App.tsx`, `src/components/*`, or `src/services/storage.ts` are needed.
