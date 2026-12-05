import type { RacePersona, VoiceName } from '../game/types';
import { synthesizeVoiceClip } from './api';

interface CachedAudioClip {
  objectUrl: string;
  durationMs: number;
}

/**
 * Unified Web Audio procedural SFX + Pre-rendered Cascading Persona Voice Engine.
 * - Zero external audio file 404s
 * - Pre-renders persona clips in background before race start (omits jump yells per spec)
 * - Falls back seamlessly to browser SpeechSynthesis + Web Audio cues
 */
class AudioEngine {
  private ctx: AudioContext | null = null;
  private sfxEnabled = true;
  private voiceEnabled = true;
  private muted = false;

  private clipCache = new Map<string, CachedAudioClip>();
  private inflight = new Map<string, Promise<CachedAudioClip | null>>();
  private activeAudioEl: HTMLAudioElement | null = null;
  private lastQuipTimeMs = 0;

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AC =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (AC) {
        this.ctx = new AC();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public unlock(): void {
    this.ensureContext();
  }

  public setConfig(opts: { sfxEnabled?: boolean; voiceEnabled?: boolean; muted?: boolean }): void {
    if (opts.sfxEnabled !== undefined) this.sfxEnabled = opts.sfxEnabled;
    if (opts.voiceEnabled !== undefined) this.voiceEnabled = opts.voiceEnabled;
    if (opts.muted !== undefined) this.muted = opts.muted;
    if (this.muted || !this.voiceEnabled) {
      this.stopVoice();
    }
  }

  public stopVoice(): void {
    if (this.activeAudioEl) {
      this.activeAudioEl.pause();
      this.activeAudioEl.currentTime = 0;
      this.activeAudioEl = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  }

  private getKey(voiceName: VoiceName, voiceStyle: string, text: string): string {
    return `${voiceName}|${voiceStyle.slice(0, 48)}|${text}`;
  }

  private async fetchAndDecodeClip(
    text: string,
    voiceStyle: string,
    voiceName: VoiceName
  ): Promise<CachedAudioClip | null> {
    const key = this.getKey(voiceName, voiceStyle, text);
    const existing = this.clipCache.get(key);
    if (existing) return existing;

    const pending = this.inflight.get(key);
    if (pending) return pending;

    const promise = (async (): Promise<CachedAudioClip | null> => {
      try {
        const res = await synthesizeVoiceClip({ text, voiceStyle, voiceName });
        if (!res.audioBase64) return null;

        const binary = atob(res.audioBase64);
        const bytes = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i++) {
          bytes[i] = binary.charCodeAt(i);
        }
        const blob = new Blob([bytes], { type: res.mimeType || 'audio/wav' });
        const objectUrl = URL.createObjectURL(blob);

        // Measure duration cleanly via Audio metadata (fallback to WAV byte calculation)
        let durationMs = Math.round((bytes.length / 48000) * 1000); // 24kHz * 2 bytes/sample = 48000 B/s
        try {
          const probe = new Audio(objectUrl);
          const measured = await new Promise<number>((resolve) => {
            const timer = window.setTimeout(() => resolve(durationMs), 900);
            probe.addEventListener(
              'loadedmetadata',
              () => {
                window.clearTimeout(timer);
                resolve(
                  Number.isFinite(probe.duration) && probe.duration > 0
                    ? Math.round(probe.duration * 1000)
                    : durationMs
                );
              },
              { once: true }
            );
            probe.addEventListener(
              'error',
              () => {
                window.clearTimeout(timer);
                resolve(durationMs);
              },
              { once: true }
            );
          });
          durationMs = measured;
        } catch {
          // Keep byte-calculated duration
        }

        const entry: CachedAudioClip = { objectUrl, durationMs };
        this.clipCache.set(key, entry);
        return entry;
      } catch {
        return null;
      } finally {
        this.inflight.delete(key);
      }
    })();

    this.inflight.set(key, promise);
    return promise;
  }

  /**
   * Background pre-rendering prior to race start (omits jump yells to keep commentary crisp).
   */
  public prewarmPersona(persona: RacePersona): void {
    const lines = [
      persona.start_announcement,
      persona.event_quips.powerup_use[0],
      persona.event_quips.collision[0],
      persona.event_quips.overtake[0],
      persona.event_quips.overtaken[0],
      persona.event_quips.victory[0],
    ].filter((x): x is string => Boolean(x && x.trim()));

    // Prioritize start announcement immediately, then stagger remaining lines politely
    if (lines[0]) {
      void this.fetchAndDecodeClip(lines[0], persona.voice_style, persona.voice_name);
    }
    lines.slice(1).forEach((line, idx) => {
      window.setTimeout(() => {
        void this.fetchAndDecodeClip(line, persona.voice_style, persona.voice_name);
      }, 250 * (idx + 1));
    });
  }

  /**
   * Plays the persona's start announcement right at READY phase start and returns
   * the actual audio duration (or null if muted/browser fallback) so visual 3-2-1-GO syncs cleanly.
   */
  public async playStartAnnouncement(persona: RacePersona): Promise<number | null> {
    this.stopVoice();
    if (this.muted || !this.voiceEnabled) return null;

    const clip = await this.fetchAndDecodeClip(
      persona.start_announcement,
      persona.voice_style,
      persona.voice_name
    );

    if (clip) {
      try {
        const audio = new Audio(clip.objectUrl);
        audio.volume = 0.92;
        this.activeAudioEl = audio;
        await audio.play();
        return clip.durationMs;
      } catch {
        // Fallback to browser SpeechSynthesis below
      }
    }

    this.speakBrowserFallback(persona.start_announcement, 1.02);
    return null;
  }

  public async playQuip(persona: RacePersona, text: string, force = false): Promise<void> {
    if (this.muted || !this.voiceEnabled || !text.trim()) return;
    const now = Date.now();
    if (!force && now - this.lastQuipTimeMs < 3600) return;
    this.lastQuipTimeMs = now;

    this.stopVoice();
    const key = this.getKey(persona.voice_name, persona.voice_style, text);
    const cached = this.clipCache.get(key);
    const clip = cached ?? (await this.fetchAndDecodeClip(text, persona.voice_style, persona.voice_name));

    if (this.muted || !this.voiceEnabled) return;

    if (clip) {
      try {
        const audio = new Audio(clip.objectUrl);
        audio.volume = 0.88;
        this.activeAudioEl = audio;
        await audio.play();
        return;
      } catch {
        // Fallback
      }
    }
    this.speakBrowserFallback(text, 1.06);
  }

  private speakBrowserFallback(text: string, rate = 1.0): void {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(text);
      utter.rate = rate;
      utter.volume = 0.85;
      window.speechSynthesis.speak(utter);
    } catch {
      // Ignore synthesis failure on headless browsers
    }
  }

  // ---- PROCEDURAL WEB AUDIO SFX (weight-scaled, pitch-varied) ----

  public playSfx(
    kind:
      | 'click'
      | 'steer'
      | 'jump'
      | 'ramp'
      | 'pickup'
      | 'boost'
      | 'mine'
      | 'glue'
      | 'collision'
      | 'countdown_tick'
      | 'countdown_go'
      | 'victory'
  ): void {
    if (this.muted || !this.sfxEnabled) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const jitter = 0.94 + Math.random() * 0.12;

    const tone = (
      freqStart: number,
      freqEnd: number,
      dur: number,
      type: OscillatorType,
      gainPeak: number,
      delay = 0
    ) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freqStart, now + delay);
      osc.frequency.exponentialRampToValueAtTime(Math.max(30, freqEnd), now + delay + dur);

      gain.gain.setValueAtTime(0.0001, now + delay);
      gain.gain.linearRampToValueAtTime(gainPeak, now + delay + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + delay + dur);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + delay);
      osc.stop(now + delay + dur + 0.02);
    };

    switch (kind) {
      case 'click':
        tone(520 * jitter, 760 * jitter, 0.06, 'triangle', 0.08);
        break;
      case 'steer':
        tone(280 * jitter, 420 * jitter, 0.075, 'sine', 0.07);
        break;
      case 'jump':
        tone(260 * jitter, 680 * jitter, 0.16, 'triangle', 0.14);
        break;
      case 'ramp':
        tone(340, 1180, 0.28, 'sawtooth', 0.13);
        tone(510, 1520, 0.25, 'triangle', 0.1, 0.05);
        break;
      case 'pickup':
        tone(587, 880, 0.09, 'triangle', 0.12);
        tone(880, 1318, 0.14, 'triangle', 0.12, 0.07);
        break;
      case 'boost':
        tone(180, 920, 0.38, 'sawtooth', 0.14);
        tone(360, 1280, 0.34, 'triangle', 0.11, 0.04);
        break;
      case 'mine':
        tone(440, 220, 0.16, 'sine', 0.12);
        break;
      case 'glue':
        tone(320, 160, 0.18, 'square', 0.1);
        tone(520, 290, 0.12, 'triangle', 0.08, 0.04);
        break;
      case 'collision':
        tone(170, 52, 0.24, 'sawtooth', 0.22);
        tone(95, 38, 0.28, 'square', 0.16, 0.02);
        break;
      case 'countdown_tick':
        tone(523.25, 523.25, 0.14, 'triangle', 0.14);
        break;
      case 'countdown_go':
        tone(783.99, 1046.5, 0.34, 'triangle', 0.18);
        tone(523.25, 783.99, 0.32, 'sawtooth', 0.09);
        break;
      case 'victory':
        tone(523.25, 523.25, 0.14, 'triangle', 0.15, 0);
        tone(659.25, 659.25, 0.14, 'triangle', 0.15, 0.13);
        tone(783.99, 783.99, 0.16, 'triangle', 0.16, 0.26);
        tone(1046.5, 1046.5, 0.42, 'triangle', 0.18, 0.4);
        break;
    }
  }
}

export const audioEngine = new AudioEngine();
