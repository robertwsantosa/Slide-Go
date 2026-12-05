# Database & Auth Migration Guide

Slide & Go routes all user login and cloud persistence (generated racer personas, custom race tracks, and race history) through a provider-neutral interface so you can switch between **Firebase** (default) and **Supabase** without editing any UI components.

## Architecture

- `src/services/backend/types.ts` — Shared `AuthUser`, `AuthProvider`, `CloudStorageProvider`, and `BackendProvider` interfaces.
- `src/services/backend/firebaseAdapter.ts` — Default adapter wrapping Firebase Auth & Firestore (`src/services/firebase.ts`).
- `src/services/backend/supabaseAdapter.ts` — Zero-dependency adapter using Supabase GoTrue OAuth and PostgREST REST API.
- `src/services/backend/index.ts` — Selects the active adapter from `VITE_BACKEND_PROVIDER` (`firebase` by default).
- `src/services/storage.ts` — Local cache (`localStorage`) + cloud calls delegated to `backend.storage`.

## Switching from Firebase to Supabase (3 Steps)

1. **Create Tables & RLS Policies**
   In your Supabase project's **SQL Editor**, run [`supabase/schema.sql`](./supabase/schema.sql). This creates `profiles`, `custom_personas`, `custom_tracks`, and `race_history` with strict owner-only Row-Level Security (`auth.uid() = owner_id`).

2. **Enable Google OAuth in Supabase**
   Go to **Authentication → Providers → Google**, enable it with your Google OAuth Client ID/Secret, and add your app URL (e.g. `http://localhost:3000` and your production URL) under **Authentication → URL Configuration → Redirect URLs**.

3. **Set Environment Variables**
   Add the following to your environment (see `.env.example`):
   ```env
   VITE_BACKEND_PROVIDER=supabase
   VITE_SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
   VITE_SUPABASE_ANON_KEY=YOUR_SUPABASE_ANON_KEY
   ```
   Restart/rebuild the app. Remove or set `VITE_BACKEND_PROVIDER=firebase` at any time to switch back.

## Adding Another Database Provider

Create a new file in `src/services/backend/` that exports a function returning `BackendProvider`, then register its key in `src/services/backend/index.ts`. No changes to `src/App.tsx`, `src/components/*`, or `src/services/storage.ts` are needed.
