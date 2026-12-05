import type { RacePersona, TrackConfig, VoiceName } from '../game/types';

export interface PersonaGenerateResponse {
  persona: RacePersona;
  cached?: boolean;
  modelUsed?: string;
}

export interface TrackGenerateResponse {
  track: TrackConfig;
  cached?: boolean;
  modelUsed?: string;
}

export interface TtsResponse {
  audioBase64: string | null;
  mimeType: string | null;
  source: string;
  modelUsed?: string;
}

export async function generateCustomPersona(prompt: string): Promise<PersonaGenerateResponse> {
  const res = await fetch('/api/persona/generate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ prompt }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Persona generation failed (HTTP ${res.status})`);
  }
  return data as PersonaGenerateResponse;
}

export async function generateCustomTrack(payload: {
  imageBase64: string;
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
  hint?: string;
}): Promise<TrackGenerateResponse> {
  const res = await fetch('/api/track/generate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Track generation failed (HTTP ${res.status})`);
  }
  return data as TrackGenerateResponse;
}

export async function synthesizeVoiceClip(payload: {
  text: string;
  voiceStyle: string;
  voiceName: VoiceName;
}): Promise<TtsResponse> {
  const res = await fetch('/api/tts', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    return { audioBase64: null, mimeType: null, source: 'browser_fallback' };
  }
  return (await res.json()) as TtsResponse;
}
