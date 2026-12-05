import React, { useRef, useState } from 'react';
import { Camera, Check, Loader2, Play, Sparkles, Trash2, Upload, X } from 'lucide-react';
import type { RacePersona, TrackConfig } from '../game/types';
import { NEON_FUTURE_TRACK, PRESET_PERSONAS } from '../game/presets';
import { countWords } from '../game/rules';

interface RaceSetupModalProps {
  open: boolean;
  onClose: () => void;
  selectedPersona: RacePersona;
  customPersonas: RacePersona[];
  onSelectPersona: (persona: RacePersona) => void;
  onGeneratePersona: (prompt: string) => Promise<void>;
  onDeleteCustomPersona: (personaId: string) => void;
  selectedTrack: TrackConfig;
  customTracks: TrackConfig[];
  onSelectTrack: (track: TrackConfig) => void;
  onOpenSnapCamera: () => void;
  onUploadTrackPhoto: (file: File, hint: string) => Promise<void>;
  onStartRace: () => void;
}

const PERSONA_IDEAS = [
  'Hawker centre kopi uncle shouting drink orders at top speed',
  'Hyper anime mecha pilot racing through midnight Tokyo traffic',
  'Cheeky pirate captain racing across glowing cyber reefs',
];

export const RaceSetupModal: React.FC<RaceSetupModalProps> = ({
  open,
  onClose,
  selectedPersona,
  customPersonas,
  onSelectPersona,
  onGeneratePersona,
  onDeleteCustomPersona,
  selectedTrack,
  customTracks,
  onSelectTrack,
  onOpenSnapCamera,
  onUploadTrackPhoto,
  onStartRace,
}) => {
  const [prompt, setPrompt] = useState('');
  const [personaBusy, setPersonaBusy] = useState(false);
  const [personaError, setPersonaError] = useState<string | null>(null);

  const [uploadBusy, setUploadBusy] = useState(false);
  const [trackError, setTrackError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  if (!open) return null;

  const words = countWords(prompt);
  const overWordLimit = words > 35;

  const handleGeneratePersona = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!prompt.trim()) {
      setPersonaError('Enter a short persona idea first (up to 35 words).');
      return;
    }
    if (overWordLimit) {
      setPersonaError('Keep your persona prompt to 35 words or fewer.');
      return;
    }
    setPersonaError(null);
    setPersonaBusy(true);
    try {
      await onGeneratePersona(prompt.trim());
      setPrompt('');
    } catch (err) {
      setPersonaError(
        err instanceof Error ? err.message : 'Failed to generate persona. Please try again.'
      );
    } finally {
      setPersonaBusy(false);
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setTrackError(null);
    setUploadBusy(true);
    try {
      await onUploadTrackPhoto(file, '');
    } catch (err) {
      setTrackError(
        err instanceof Error ? err.message : 'Failed to generate track from photo. Please try again.'
      );
    } finally {
      setUploadBusy(false);
    }
  };

  const allTracks: TrackConfig[] = [NEON_FUTURE_TRACK, ...customTracks];

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-black/78 p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-labelledby="race-setup-title"
    >
      <div className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-white/15 bg-[#0e1424] text-slate-100 shadow-2xl">
        {/* Sticky Header */}
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-white/10 bg-[#0b101d] px-6 py-4">
          <div>
            <h2 id="race-setup-title" className="font-display text-xl font-bold text-white">
              Race Setup
            </h2>
            <p className="text-xs text-slate-400">
              Pick or generate an AI commentator persona and race track before launch.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Race Setup"
            className="flex h-10 w-10 items-center justify-center rounded-xl border border-white/15 bg-white/5 text-slate-200 hover:bg-white/15 hover:text-white cursor-pointer"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {/* Scrollable Two-Column Setup Body */}
        <div className="sg-scroll grid flex-1 gap-6 overflow-y-auto p-6 lg:grid-cols-2">
          {/* LEFT COLUMN: RACE PERSONA SETUP */}
          <section className="space-y-4">
            <div>
              <h3 className="font-display text-base font-bold text-amber-300">
                1. Race Persona &amp; Commentary
              </h3>
              <p className="text-xs text-slate-400">
                Shapes rival names, race start countdown voice, and live overtake/collision quips.
              </p>
            </div>

            {/* Built-in Presets */}
            <div className="space-y-2">
              {PRESET_PERSONAS.map((p) => {
                const active = selectedPersona.id === p.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => onSelectPersona(p)}
                    className={`w-full rounded-xl border p-3.5 text-left transition-colors cursor-pointer ${
                      active
                        ? 'border-amber-400 bg-amber-500/15'
                        : 'border-white/10 bg-[#131b2e] hover:border-white/25'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-display text-sm font-bold text-white">{p.race_name}</span>
                      {active && <Check className="h-4 w-4 text-amber-400 shrink-0" />}
                    </div>
                    <p className="mt-1 text-xs text-slate-300">&ldquo;{p.intro_sentence}&rdquo;</p>
                    <p className="mt-1 text-[11px] text-slate-400">
                      Rivals: {p.npc_personas.map((n) => n.name).join(' · ')}
                    </p>
                  </button>
                );
              })}

              {/* Saved Custom AI Personas */}
              {customPersonas.map((p) => {
                const active = selectedPersona.id === p.id;
                return (
                  <div
                    key={p.id}
                    className={`flex items-start justify-between gap-2 rounded-xl border p-3.5 transition-colors ${
                      active
                        ? 'border-sky-400 bg-sky-500/15'
                        : 'border-white/10 bg-[#131b2e] hover:border-white/25'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => onSelectPersona(p)}
                      className="flex-1 text-left cursor-pointer"
                    >
                      <div className="flex items-center gap-2">
                        <span className="font-display text-sm font-bold text-white">
                          {p.race_name}
                        </span>
                        <span className="text-[11px] font-medium text-sky-300">Custom AI</span>
                      </div>
                      <p className="mt-1 text-xs text-slate-300">&ldquo;{p.intro_sentence}&rdquo;</p>
                      <p className="mt-1 text-[11px] text-slate-400">
                        Rivals: {p.npc_personas.map((n) => n.name).join(' · ')}
                      </p>
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteCustomPersona(p.id)}
                      aria-label={`Delete persona ${p.race_name}`}
                      className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-rose-500/20 hover:text-rose-300 cursor-pointer shrink-0"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                );
              })}
            </div>

            {/* Tell-and-Generate Form */}
            <form
              onSubmit={handleGeneratePersona}
              className="space-y-2.5 rounded-xl border border-white/12 bg-[#11192b] p-4"
            >
              <div className="flex items-center justify-between">
                <label htmlFor="persona-prompt-input" className="text-xs font-bold text-sky-300">
                  Tell-and-Generate Custom AI Persona
                </label>
                <span
                  className={`font-mono-num text-[11px] ${
                    overWordLimit ? 'font-bold text-rose-400' : 'text-slate-400'
                  }`}
                >
                  {words} / 35 words
                </span>
              </div>
              <textarea
                id="persona-prompt-input"
                rows={2}
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                placeholder="Describe any vibe, slang, or announcer style (≤35 words)..."
                className="w-full resize-none rounded-lg border border-white/15 bg-[#0a0f1c] px-3 py-2 text-sm text-white placeholder-slate-500 focus:border-sky-400 focus:outline-none"
              />
              <div className="flex flex-wrap gap-1.5">
                {PERSONA_IDEAS.map((idea, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => setPrompt(idea)}
                    className="rounded-md border border-white/10 bg-white/5 px-2 py-1 text-[11px] text-slate-300 hover:border-sky-400/50 hover:text-white cursor-pointer"
                  >
                    Idea {idx + 1}
                  </button>
                ))}
              </div>
              {personaError && (
                <p className="text-xs font-medium text-rose-400" role="alert">
                  {personaError}
                </p>
              )}
              <button
                type="submit"
                disabled={personaBusy || overWordLimit}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-sky-500 px-4 py-2.5 text-sm font-bold text-slate-950 transition-colors hover:bg-sky-400 disabled:opacity-50 cursor-pointer"
              >
                {personaBusy ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    <span>Generating AI Persona...</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="h-4 w-4" aria-hidden="true" />
                    <span>Generate Custom Persona</span>
                  </>
                )}
              </button>
            </form>
          </section>

          {/* RIGHT COLUMN: RACE TRACK SETUP */}
          <section className="space-y-4">
            <div>
              <h3 className="font-display text-base font-bold text-amber-300">
                2. Race Track &amp; Snap-and-Generate
              </h3>
              <p className="text-xs text-slate-400">
                Normalized to ~45s uninterrupted run with reusable 60fps geometry.
              </p>
            </div>

            <div className="space-y-2">
              {allTracks.map((t) => {
                const active = selectedTrack.id === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => onSelectTrack(t)}
                    className={`w-full rounded-xl border p-3.5 text-left transition-colors cursor-pointer ${
                      active
                        ? 'border-amber-400 bg-amber-500/15'
                        : 'border-white/10 bg-[#131b2e] hover:border-white/25'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-display text-sm font-bold text-white">{t.name}</span>
                      <div className="flex items-center gap-1.5">
                        <span
                          className="h-3 w-3 rounded-sm border border-white/20"
                          style={{ backgroundColor: t.palette.railPrimary }}
                          aria-hidden="true"
                        />
                        <span
                          className="h-3 w-3 rounded-sm border border-white/20"
                          style={{ backgroundColor: t.palette.railSecondary }}
                          aria-hidden="true"
                        />
                        <span
                          className="h-3 w-3 rounded-sm border border-white/20"
                          style={{ backgroundColor: t.palette.accentCool }}
                          aria-hidden="true"
                        />
                        {active && <Check className="ml-1 h-4 w-4 text-amber-400 shrink-0" />}
                      </div>
                    </div>
                    <p className="mt-1 text-xs text-slate-300">{t.theme_summary}</p>
                    <p className="mt-1 text-[11px] text-slate-400">
                      {t.targetSeconds}s circuit · {t.hazards.length} hazards · {t.ramps.length} turbo ramps
                    </p>
                  </button>
                );
              })}
            </div>

            {/* Snap-and-Generate Controls */}
            <div className="space-y-3 rounded-xl border border-white/12 bg-[#11192b] p-4">
              <div className="text-xs font-bold text-amber-300">
                Snap-and-Generate AI Custom Track
              </div>
              <p className="text-xs text-slate-400">
                Snap your surroundings or upload any photo — Gemini Vision extracts the color palette, hills, narrow lanes, and hazard layout into a smooth 60fps circuit.
              </p>

              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={onOpenSnapCamera}
                  className="inline-flex items-center justify-center gap-2 rounded-xl bg-amber-500 px-3 py-2.5 text-sm font-bold text-slate-950 hover:bg-amber-400 whitespace-nowrap cursor-pointer"
                >
                  <Camera className="h-4 w-4" aria-hidden="true" />
                  <span>Snap Photo</span>
                </button>

                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={uploadBusy}
                  className="inline-flex items-center justify-center gap-2 rounded-xl border border-white/20 bg-white/5 px-3 py-2.5 text-sm font-semibold text-white hover:bg-white/15 whitespace-nowrap cursor-pointer disabled:opacity-50"
                >
                  {uploadBusy ? (
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <Upload className="h-4 w-4" aria-hidden="true" />
                  )}
                  <span>{uploadBusy ? 'Building...' : 'Upload Photo'}</span>
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={handleFileChange}
                  className="hidden"
                  aria-label="Upload photo for AI track"
                />
              </div>

              {trackError && (
                <p className="text-xs font-medium text-rose-400" role="alert">
                  {trackError}
                </p>
              )}
            </div>
          </section>
        </div>

        {/* Sticky Bottom Launch Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/10 bg-[#0b101d] px-6 py-4">
          <div className="text-xs text-slate-300">
            Active Pack:{' '}
            <strong className="text-white">{selectedPersona.race_name}</strong> ·{' '}
            <strong className="text-amber-300">{selectedTrack.name}</strong>
          </div>
          <button
            type="button"
            onClick={onStartRace}
            className="inline-flex items-center gap-2 rounded-xl bg-[#ff7a1a] px-6 py-3 font-display text-base font-bold text-slate-950 shadow-lg transition-transform hover:scale-[1.03] hover:bg-[#ff8f3a] whitespace-nowrap cursor-pointer"
          >
            <Play className="h-4 w-4 fill-current" aria-hidden="true" />
            <span>Start Race</span>
          </button>
        </div>
      </div>
    </div>
  );
};
