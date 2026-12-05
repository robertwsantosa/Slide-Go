import React from 'react';
import { LogIn, LogOut, Trophy, Volume2, VolumeX, Camera, X } from 'lucide-react';
import type { AuthUser } from '../services/backend';
import type { RaceHistoryEntry, RaceSettings } from '../game/types';
import { CHARACTERS, KARTS } from '../game/presets';
import { formatRaceTime } from '../game/rules';

interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
  user: AuthUser | null;
  authBusy: boolean;
  authError: string | null;
  onSignIn: () => void;
  onSignOut: () => void;
  settings: RaceSettings;
  onUpdateSettings: (patch: Partial<RaceSettings>) => void;
  history: RaceHistoryEntry[];
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  open,
  onClose,
  user,
  authBusy,
  authError,
  onSignIn,
  onSignOut,
  settings,
  onUpdateSettings,
  history,
}) => {
  if (!open) return null;

  const getCharName = (id: string) => CHARACTERS.find((c) => c.id === id)?.name || id;
  const getKartName = (id: string) => KARTS.find((k) => k.id === id)?.name || id;

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-black/75 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-modal-title"
    >
      <div className="flex max-h-[86vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-white/15 bg-[#0e1424] text-slate-100 shadow-2xl">
        {/* Persistent Sticky Header with Close 'X' */}
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-white/10 bg-[#0b101d] px-6 py-4">
          <h2 id="settings-modal-title" className="font-display text-xl font-bold text-white">
            Settings &amp; Garage
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Settings"
            className="flex h-10 w-10 items-center justify-center rounded-xl border border-white/15 bg-white/5 text-slate-200 transition-colors hover:bg-white/15 hover:text-white cursor-pointer"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="sg-scroll flex-1 space-y-6 overflow-y-auto px-6 py-5">
          {/* Firebase Google Sign-In */}
          <section className="space-y-3">
            <h3 className="text-sm font-bold text-amber-300">Account &amp; Cloud Sync</h3>
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-[#131b2e] p-4">
              <div>
                {user ? (
                  <>
                    <p className="font-semibold text-white">
                      {user.displayName || 'Signed-In Racer'}
                    </p>
                    <p className="text-xs text-slate-400">
                      {user.email} · Race history &amp; custom AI packs synced to cloud
                    </p>
                  </>
                ) : (
                  <>
                    <p className="font-semibold text-white">Guest Racer</p>
                    <p className="text-xs text-slate-400">
                      Sign in with Google to save custom personas, snapped tracks, and race history across devices.
                    </p>
                  </>
                )}
              </div>

              {user ? (
                <button
                  type="button"
                  onClick={onSignOut}
                  disabled={authBusy}
                  className="inline-flex items-center gap-2 rounded-xl border border-white/20 bg-white/5 px-4 py-2 text-sm font-semibold text-slate-100 hover:bg-white/15 whitespace-nowrap cursor-pointer disabled:opacity-50"
                >
                  <LogOut className="h-4 w-4" aria-hidden="true" />
                  <span>Sign Out</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onSignIn}
                  disabled={authBusy}
                  className="inline-flex items-center gap-2 rounded-xl bg-amber-500 px-4 py-2 text-sm font-bold text-slate-950 hover:bg-amber-400 whitespace-nowrap cursor-pointer disabled:opacity-50"
                >
                  <LogIn className="h-4 w-4" aria-hidden="true" />
                  <span>{authBusy ? 'Signing in...' : 'Sign in with Google'}</span>
                </button>
              )}
            </div>
            {authError && (
              <p className="text-xs font-medium text-rose-400" role="alert">
                {authError}
              </p>
            )}
          </section>

          {/* Player Mode & Game Mode */}
          <section className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2 rounded-xl border border-white/10 bg-[#131b2e] p-4">
              <h3 className="text-sm font-bold text-amber-300">Player Mode</h3>
              <div className="space-y-2 text-sm">
                <div className="flex items-center justify-between rounded-lg border border-amber-400/50 bg-amber-500/15 px-3 py-2 text-white">
                  <span className="font-semibold">Single Player vs 3 NPCs</span>
                  <span className="text-xs font-bold text-amber-300">Active</span>
                </div>
                <div className="flex items-center justify-between rounded-lg border border-white/10 bg-black/20 px-3 py-2 text-slate-500">
                  <span>PVP via Room Code</span>
                  <span className="text-xs">Planned</span>
                </div>
              </div>
            </div>

            <div className="space-y-2 rounded-xl border border-white/10 bg-[#131b2e] p-4">
              <h3 className="text-sm font-bold text-amber-300">Camera &amp; Game Mode</h3>
              <div className="rounded-lg border border-sky-400/50 bg-sky-500/15 px-3 py-2.5 text-sm text-white">
                <div className="font-semibold">3D Third-Person View</div>
                <p className="mt-0.5 text-xs text-slate-300">
                  Hovering slightly above your character across 4 neon lanes.
                </p>
              </div>
            </div>
          </section>

          {/* Audio & Webcam Toggles */}
          <section className="space-y-3">
            <h3 className="text-sm font-bold text-amber-300">Audio &amp; Tracking</h3>
            <div className="grid gap-3 sm:grid-cols-3">
              <button
                type="button"
                onClick={() => onUpdateSettings({ sfxEnabled: !settings.sfxEnabled })}
                className={`flex items-center justify-between rounded-xl border px-4 py-3 text-sm font-semibold transition-colors cursor-pointer ${
                  settings.sfxEnabled
                    ? 'border-emerald-400/50 bg-emerald-500/15 text-white'
                    : 'border-white/10 bg-[#131b2e] text-slate-400'
                }`}
              >
                <span className="inline-flex items-center gap-2">
                  {settings.sfxEnabled ? <Volume2 className="h-4 w-4 text-emerald-400" /> : <VolumeX className="h-4 w-4" />}
                  SFX
                </span>
                <span className="text-xs font-bold">{settings.sfxEnabled ? 'ON' : 'OFF'}</span>
              </button>

              <button
                type="button"
                onClick={() => onUpdateSettings({ voiceEnabled: !settings.voiceEnabled })}
                className={`flex items-center justify-between rounded-xl border px-4 py-3 text-sm font-semibold transition-colors cursor-pointer ${
                  settings.voiceEnabled
                    ? 'border-emerald-400/50 bg-emerald-500/15 text-white'
                    : 'border-white/10 bg-[#131b2e] text-slate-400'
                }`}
              >
                <span className="inline-flex items-center gap-2">
                  {settings.voiceEnabled ? <Volume2 className="h-4 w-4 text-emerald-400" /> : <VolumeX className="h-4 w-4" />}
                  Voice
                </span>
                <span className="text-xs font-bold">{settings.voiceEnabled ? 'ON' : 'OFF'}</span>
              </button>

              <button
                type="button"
                onClick={() => onUpdateSettings({ cameraEnabled: !settings.cameraEnabled })}
                className={`flex items-center justify-between rounded-xl border px-4 py-3 text-sm font-semibold transition-colors cursor-pointer ${
                  settings.cameraEnabled
                    ? 'border-sky-400/50 bg-sky-500/15 text-white'
                    : 'border-white/10 bg-[#131b2e] text-slate-400'
                }`}
              >
                <span className="inline-flex items-center gap-2">
                  <Camera className="h-4 w-4 text-sky-400" />
                  Webcam
                </span>
                <span className="text-xs font-bold">{settings.cameraEnabled ? 'ON' : 'OFF'}</span>
              </button>
            </div>
          </section>

          {/* Webcam Gesture Action Toggles */}
          <section className="space-y-3">
            <h3 className="text-sm font-bold text-amber-300">Webcam Action Controls</h3>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2 rounded-xl border border-white/10 bg-[#131b2e] p-4">
                <div className="text-xs font-bold tracking-wide text-slate-300 uppercase">
                  Jump Action
                </div>
                <div className="grid grid-cols-2 gap-2" role="group" aria-label="Jump action gesture">
                  <button
                    type="button"
                    aria-pressed={settings.jumpAction === 'mouth_open'}
                    onClick={() => onUpdateSettings({ jumpAction: 'mouth_open' })}
                    className={`rounded-lg border px-3 py-2 text-xs font-bold transition-colors cursor-pointer ${
                      settings.jumpAction === 'mouth_open'
                        ? 'border-sky-400 bg-sky-500/20 text-white'
                        : 'border-white/10 bg-black/20 text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    Mouth Open
                  </button>
                  <button
                    type="button"
                    aria-pressed={settings.jumpAction === 'head_bob'}
                    onClick={() => onUpdateSettings({ jumpAction: 'head_bob' })}
                    className={`rounded-lg border px-3 py-2 text-xs font-bold transition-colors cursor-pointer ${
                      settings.jumpAction === 'head_bob'
                        ? 'border-sky-400 bg-sky-500/20 text-white'
                        : 'border-white/10 bg-black/20 text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    Head Bob
                  </button>
                </div>
                <p className="text-[11px] text-slate-400">
                  {settings.jumpAction === 'mouth_open'
                    ? 'Open your mouth wide to hop over obstacles.'
                    : 'Give a quick upward head bob to hop over obstacles.'}
                </p>
              </div>

              <div className="space-y-2 rounded-xl border border-white/10 bg-[#131b2e] p-4">
                <div className="text-xs font-bold tracking-wide text-slate-300 uppercase">
                  Power-Up Action
                </div>
                <div className="grid grid-cols-2 gap-2" role="group" aria-label="Power-up action gesture">
                  <button
                    type="button"
                    aria-pressed={settings.powerUpAction === 'shoulder_shrug'}
                    onClick={() => onUpdateSettings({ powerUpAction: 'shoulder_shrug' })}
                    className={`rounded-lg border px-3 py-2 text-xs font-bold transition-colors cursor-pointer ${
                      settings.powerUpAction === 'shoulder_shrug'
                        ? 'border-amber-400 bg-amber-500/20 text-white'
                        : 'border-white/10 bg-black/20 text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    Shoulder Shrug
                  </button>
                  <button
                    type="button"
                    aria-pressed={settings.powerUpAction === 'hand_raise'}
                    onClick={() => onUpdateSettings({ powerUpAction: 'hand_raise' })}
                    className={`rounded-lg border px-3 py-2 text-xs font-bold transition-colors cursor-pointer ${
                      settings.powerUpAction === 'hand_raise'
                        ? 'border-amber-400 bg-amber-500/20 text-white'
                        : 'border-white/10 bg-black/20 text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    Hand Raise
                  </button>
                </div>
                <p className="text-[11px] text-slate-400">
                  {settings.powerUpAction === 'shoulder_shrug'
                    ? 'Lift either shoulder slightly upward to fire power-ups.'
                    : 'Raise either hand above shoulder level on screen.'}
                </p>
              </div>
            </div>
          </section>

          {/* Race History */}
          <section className="space-y-2.5">
            <div className="flex items-center justify-between">
              <h3 className="inline-flex items-center gap-2 text-sm font-bold text-amber-300">
                <Trophy className="h-4 w-4" aria-hidden="true" />
                Race History
              </h3>
              <span className="text-xs text-slate-400">Trial runs are not recorded</span>
            </div>

            {history.length === 0 ? (
              <div className="rounded-xl border border-white/10 bg-[#131b2e] p-5 text-center text-sm text-slate-400">
                No completed races yet. Hit Quick Race or Slide &amp; Go to set your first record!
              </div>
            ) : (
              <div className="divide-y divide-white/10 rounded-xl border border-white/10 bg-[#131b2e]">
                {history.slice(0, 12).map((entry) => (
                  <div
                    key={entry.id}
                    className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm"
                  >
                    <div>
                      <div className="font-semibold text-white">
                        #{entry.rank} · {entry.trackName}
                      </div>
                      <div className="text-xs text-slate-400">
                        {entry.personaName} · {getCharName(entry.characterId)} on {getKartName(entry.kartId)}
                      </div>
                    </div>
                    <div className="text-right font-mono-num text-xs text-slate-200">
                      <div className="font-bold text-amber-300">{formatRaceTime(entry.finishTimeSec)}</div>
                      <div className="text-slate-400">{entry.topSpeedKmh} km/h peak</div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* About & Rules */}
          <section className="space-y-2 rounded-xl border border-white/10 bg-[#131b2e] p-4 text-xs leading-relaxed text-slate-300">
            <h3 className="text-sm font-bold text-amber-300">About &amp; Controls</h3>
            <p>
              <strong>Slide &amp; Go</strong> is a quick-break (~45s) 3D arcade kart racer designed for hands-free webcam control with instant keyboard &amp; touch fallbacks.
            </p>
            <ul className="list-disc space-y-1 pl-4 text-slate-300">
              <li><strong>Head Tilt Steer:</strong> Tilt left/right past 10° to switch lanes; hold past 20° for rapid multi-lane slide.</li>
              <li>
                <strong>{settings.jumpAction === 'mouth_open' ? 'Mouth Open Jump:' : 'Head Bob Jump:'}</strong>{' '}
                {settings.jumpAction === 'mouth_open'
                  ? 'Open mouth wide to hop cleanly over cones, kopi spills, durian bins, and STOP LAH! barriers.'
                  : 'Bounce your head briefly upward to hop cleanly over cones, kopi spills, durian bins, and STOP LAH! barriers.'}
              </li>
              <li>
                <strong>{settings.powerUpAction === 'shoulder_shrug' ? 'Shoulder Shrug Power-Up:' : 'Hand Raise Power-Up:'}</strong>{' '}
                {settings.powerUpAction === 'shoulder_shrug'
                  ? 'Shrug either or both shoulders upward to deploy your held Speed Booster, Bubble Mine, or Glue Shot.'
                  : 'Raise either hand above your shoulder in frame to deploy your held Speed Booster, Bubble Mine, or Glue Shot.'}
              </li>
              <li><strong>Keyboard Fallback:</strong> A/D or Left/Right steer, W/Up jump, Space power-up, P/Esc pause, R restart, M mute.</li>
            </ul>
          </section>
        </div>
      </div>
    </div>
  );
};
