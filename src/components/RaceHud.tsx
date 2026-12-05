import React, { useEffect, useRef } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Pause,
  RotateCcw,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import type {
  JumpGestureMode,
  PowerUpGestureMode,
  PowerUpType,
  RaceHudSnapshot,
  TrackerTelemetry,
} from '../game/types';
import { formatRaceTime } from '../game/rules';

interface RaceHudProps {
  hud: RaceHudSnapshot;
  telemetry: TrackerTelemetry;
  webcamStream: MediaStream | null;
  muted: boolean;
  touchMode: boolean;
  jumpAction: JumpGestureMode;
  powerUpAction: PowerUpGestureMode;
  onToggleMute: () => void;
  onRestart: () => void;
  onPause: () => void;
  onSteer: (dir: -1 | 1) => void;
  onJump: () => void;
  onUsePowerUp: () => void;
}

const POWERUP_META: Record<PowerUpType, { label: string; color: string; short: string }> = {
  speed_boost: { label: 'Speed Booster', color: '#ff8a1f', short: 'TURBO' },
  bubble_mine: { label: 'Bubble Mine', color: '#38bdf8', short: 'MINE' },
  glue_shot: { label: 'Glue Shot', color: '#a3e635', short: 'GLUE' },
};

function PowerUpIcon({ type }: { type: PowerUpType }) {
  if (type === 'speed_boost') {
    return (
      <svg viewBox="0 0 24 24" className="h-7 w-7" aria-hidden="true">
        <path
          d="M13 2L4 14h6l-1 8 11-12h-6l-1-8z"
          fill="#ff8a1f"
          stroke="#090c14"
          strokeWidth="1.8"
          strokeLinejoin="round"
        />
      </svg>
    );
  }
  if (type === 'bubble_mine') {
    return (
      <svg viewBox="0 0 24 24" className="h-7 w-7" aria-hidden="true">
        {/* Grounded spiky floor bomb */}
        <line x1="12" y1="7" x2="12" y2="21" stroke="#ef4444" strokeWidth="2.4" strokeLinecap="round" />
        <line x1="4.5" y1="14" x2="19.5" y2="14" stroke="#ef4444" strokeWidth="2.4" strokeLinecap="round" />
        <line x1="6.8" y1="8.8" x2="17.2" y2="19.2" stroke="#ef4444" strokeWidth="2" strokeLinecap="round" />
        <line x1="17.2" y1="8.8" x2="6.8" y2="19.2" stroke="#ef4444" strokeWidth="2" strokeLinecap="round" />
        <circle cx="12" cy="14" r="5.5" fill="#1e293b" stroke="#94a3b8" strokeWidth="1.4" />
        {/* Lit fuse spark */}
        <circle cx="12" cy="4.8" r="2.2" fill="#fde047" stroke="#f97316" strokeWidth="1" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 24 24" className="h-7 w-7" aria-hidden="true">
      <path
        d="M12 3c2.5 4.2 6.5 7.4 6.5 11.4a6.5 6.5 0 1 1-13 0C5.5 10.4 9.5 7.2 12 3z"
        fill="#a3e635"
        stroke="#090c14"
        strokeWidth="1.8"
      />
    </svg>
  );
}

const RaceHudComponent: React.FC<RaceHudProps> = ({
  hud,
  telemetry,
  webcamStream,
  muted,
  touchMode,
  jumpAction,
  powerUpAction,
  onToggleMute,
  onRestart,
  onPause,
  onSteer,
  onJump,
  onUsePowerUp,
}) => {
  const pipVideoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    const el = pipVideoRef.current;
    if (!el) return;
    if (webcamStream) {
      el.srcObject = webcamStream;
      el.play().catch(() => {});
    } else {
      el.srcObject = null;
    }
  }, [webcamStream]);

  const tiltClamped = Math.max(-25, Math.min(25, telemetry.relativeHeadAngleDeg));
  const tiltPercent = ((tiltClamped + 25) / 50) * 100;
  const heldInfo = hud.heldPowerUp ? POWERUP_META[hud.heldPowerUp] : null;

  return (
    <div className="pointer-events-none fixed inset-0 z-20 p-3 sm:p-5">
      {/* Top-Left: Rank, Speed & Segment Timer */}
      <div className="flex items-start justify-between gap-4">
        <div
          data-testid="hud-top-left"
          className="rounded-2xl border border-white/15 bg-[#090c14]/82 px-4 py-2.5 shadow-lg"
        >
          <div className="flex items-baseline gap-4">
            <div>
              <div className="text-[10px] font-bold tracking-wider text-slate-400">
                {hud.isTrial ? 'MODE' : 'RANK'}
              </div>
              <div className="font-display text-2xl sm:text-3xl font-bold leading-none text-amber-400 hud-text-stroke font-mono-num">
                {hud.isTrial ? 'TRIAL' : `#${hud.rank}`}
                {!hud.isTrial && (
                  <span className="text-sm text-slate-400">/{hud.totalRacers}</span>
                )}
              </div>
            </div>

            <div className="h-8 w-px bg-white/15" aria-hidden="true" />

            <div>
              <div className="text-[10px] font-bold tracking-wider text-slate-400">SPEED</div>
              <div className="font-display text-2xl sm:text-3xl font-bold leading-none text-white font-mono-num">
                {hud.speedKmh}
                <span className="ml-1 text-xs font-medium text-sky-300">km/h</span>
              </div>
            </div>

            <div className="h-8 w-px bg-white/15" aria-hidden="true" />

            <div>
              <div className="text-[10px] font-bold tracking-wider text-slate-400">TIME</div>
              <div className="font-mono-num text-lg sm:text-xl font-bold leading-none text-slate-100">
                {formatRaceTime(hud.elapsedSec)}
              </div>
            </div>
          </div>
        </div>

        {/* Top-Right: Mute / Restart / Pause + Held Power-Up Slot */}
        <div className="flex flex-col items-end gap-2.5">
          <div className="pointer-events-auto flex items-center gap-2">
            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                onToggleMute();
              }}
              aria-label={muted ? 'Unmute audio' : 'Mute audio'}
              title="Mute [M]"
              className="flex h-10 w-10 items-center justify-center rounded-xl border border-white/15 bg-[#090c14]/85 text-slate-200 hover:border-amber-400 hover:text-white cursor-pointer"
            >
              {muted ? <VolumeX className="h-4 w-4 text-rose-400" /> : <Volume2 className="h-4 w-4" />}
            </button>
            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                onRestart();
              }}
              aria-label="Restart race"
              title="Restart [R]"
              className="flex h-10 w-10 items-center justify-center rounded-xl border border-white/15 bg-[#090c14]/85 text-slate-200 hover:border-sky-400 hover:text-white cursor-pointer"
            >
              <RotateCcw className="h-4 w-4" />
            </button>
            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                onPause();
              }}
              aria-label="Pause race"
              title="Pause [P]"
              className="flex h-10 w-10 items-center justify-center rounded-xl border border-white/15 bg-[#090c14]/85 text-slate-200 hover:border-amber-400 hover:text-white cursor-pointer"
            >
              <Pause className="h-4 w-4" />
            </button>
          </div>

          {/* Held Power-Up Slot */}
          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onUsePowerUp();
            }}
            disabled={!hud.heldPowerUp}
            aria-label={heldInfo ? `Use ${heldInfo.label}` : 'No power-up held'}
            className={`pointer-events-auto flex items-center gap-2.5 rounded-2xl border px-3.5 py-2 text-left transition-transform ${
              heldInfo
                ? 'border-amber-400 bg-[#0d1526]/92 shadow-[0_0_20px_rgba(255,138,31,0.3)] hover:scale-[1.03] cursor-pointer'
                : 'border-white/12 bg-[#090c14]/70 opacity-75 cursor-default'
            }`}
          >
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-white/15 bg-black/40">
              {hud.heldPowerUp ? (
                <PowerUpIcon type={hud.heldPowerUp} />
              ) : (
                <Zap className="h-5 w-5 text-slate-600" aria-hidden="true" />
              )}
            </div>
            <div>
              <div className="text-[10px] font-bold tracking-wider text-slate-400">POWER-UP</div>
              <div className="font-display text-sm font-bold text-white">
                {heldInfo ? heldInfo.label : 'Empty'}
              </div>
              <div className="text-[10px] text-amber-300">
                {heldInfo ? 'Shrug or [Space]' : 'Drive over pads'}
              </div>
            </div>
          </button>
        </div>
      </div>

      {/* Transient Top-Center Commentary Caption */}
      {hud.commentaryText && (
        <div className="pointer-events-none fixed left-1/2 top-4 -translate-x-1/2 max-w-[min(90vw,460px)] rounded-xl border border-amber-400/50 bg-[#090c14]/90 px-4 py-2 text-center shadow-xl">
          <div className="text-[10px] font-bold uppercase tracking-wider text-amber-400">
            {hud.commentarySpeaker || 'Announcer'}
          </div>
          <div className="text-sm font-semibold text-white">{hud.commentaryText}</div>
        </div>
      )}

      {/* Left Vertical Track Progress Bar (Green Player Dot + 3 Amber NPC Dots) */}
      <div
        aria-label="Race progress"
        className="fixed left-4 top-1/2 -translate-y-1/2 flex flex-col items-center gap-1.5 rounded-2xl border border-white/15 bg-[#090c14]/78 px-2.5 py-3 shadow-lg"
      >
        <span className="font-display text-[10px] font-bold text-amber-400">FIN</span>
        <div className="relative h-44 sm:h-56 w-2 rounded-full bg-slate-800">
          {/* Player fill bar */}
          <div
            className="absolute bottom-0 left-0 right-0 rounded-full bg-emerald-500/40"
            style={{ height: `${Math.round(hud.progress * 100)}%` }}
          />
          {/* Racer dots: 3 amber NPCs + 1 green player on top */}
          {hud.dots
            .filter((d) => !d.isPlayer)
            .map((dot) => (
              <div
                key={dot.id}
                title={dot.name}
                className="absolute left-1/2 h-3 w-3 -translate-x-1/2 translate-y-1/2 rounded-full border border-slate-950 bg-amber-400"
                style={{ bottom: `${Math.round(dot.progress * 100)}%` }}
              />
            ))}
          {hud.dots
            .filter((d) => d.isPlayer)
            .map((dot) => (
              <div
                key={dot.id}
                title="You"
                className="absolute left-1/2 z-10 h-3.5 w-3.5 -translate-x-1/2 translate-y-1/2 rounded-full border-2 border-white bg-emerald-500 shadow"
                style={{ bottom: `${Math.round(dot.progress * 100)}%` }}
              />
            ))}
        </div>
        <span className="font-mono-num text-[10px] font-bold text-slate-300">
          {Math.round(hud.progress * 100)}%
        </span>
      </div>

      {/* Bottom-Right Face-Cam PiP with Live Tilt Meter, Mouth Jump & Shrug Power Indicators */}
      <div
        data-testid="facecam-pip"
        className="fixed bottom-3 right-3 sm:bottom-5 sm:right-5 w-[184px] sm:w-[210px] overflow-hidden rounded-2xl border border-white/20 bg-[#090c14]/90 shadow-xl"
      >
        <div className="relative h-24 sm:h-28 w-full bg-[#060911]">
          <video
            ref={pipVideoRef}
            muted
            playsInline
            className={`h-full w-full -scale-x-100 object-cover ${
              webcamStream ? 'opacity-100' : 'opacity-0'
            }`}
          />
          {!webcamStream && (
            <div className="absolute inset-0 flex flex-col items-center justify-center px-3 text-center">
              <div className="font-display text-xs font-bold text-sky-300">KEYBOARD / TOUCH</div>
              <div className="mt-0.5 text-[10px] text-slate-400">A/D Steer · W Jump · Space</div>
            </div>
          )}
          <div className="absolute left-2 top-1.5 rounded bg-black/75 px-1.5 py-0.5 font-mono-num text-[10px] font-bold text-slate-200">
            {telemetry.active ? `${telemetry.relativeHeadAngleDeg}°` : 'CAM OFF'}
          </div>
        </div>

        {/* Live Sensor Indicators */}
        <div className="space-y-1.5 p-2.5">
          {/* Tilt Meter Bar */}
          <div>
            <div className="mb-0.5 flex justify-between text-[10px] font-semibold text-slate-400">
              <span>L</span>
              <span>TILT STEER</span>
              <span>R</span>
            </div>
            <div className="relative h-2 w-full overflow-hidden rounded-full bg-slate-800">
              <div className="absolute left-1/2 top-0 bottom-0 w-px bg-white/30" />
              <div
                className="absolute top-0 bottom-0 w-2.5 -translate-x-1/2 rounded-full bg-amber-400"
                style={{ left: `${tiltPercent}%` }}
              />
            </div>
          </div>

          {/* Jump & Power-Up Action Readouts */}
          <div className="grid grid-cols-2 gap-1.5 text-center text-[10px] font-bold">
            <div
              className={`rounded-md border px-1.5 py-1 ${
                telemetry.mouthJumpActive
                  ? 'border-sky-400 bg-sky-500/25 text-sky-200'
                  : 'border-white/10 bg-white/5 text-slate-400'
              }`}
            >
              {jumpAction === 'head_bob' ? 'HEAD BOB' : 'MOUTH JUMP'}
            </div>
            <div
              className={`rounded-md border px-1.5 py-1 ${
                telemetry.shrugActive
                  ? 'border-amber-400 bg-amber-500/25 text-amber-200'
                  : 'border-white/10 bg-white/5 text-slate-400'
              }`}
            >
              {powerUpAction === 'hand_raise' ? 'HAND PWR' : 'SHRUG PWR'}
            </div>
          </div>
        </div>
      </div>

      {/* Tap-Activated Touch Control Overlay (mobile / tablet / fallback) */}
      {touchMode && (
        <div className="pointer-events-auto fixed bottom-4 left-4 flex items-center gap-2 sm:left-20">
          <button
            type="button"
            onPointerDown={() => onSteer(-1)}
            aria-label="Steer Left"
            className="flex h-14 w-14 items-center justify-center rounded-2xl border border-white/25 bg-[#090c14]/88 text-white active:scale-95 cursor-pointer"
          >
            <ArrowLeft className="h-6 w-6" />
          </button>
          <button
            type="button"
            onPointerDown={() => onSteer(1)}
            aria-label="Steer Right"
            className="flex h-14 w-14 items-center justify-center rounded-2xl border border-white/25 bg-[#090c14]/88 text-white active:scale-95 cursor-pointer"
          >
            <ArrowRight className="h-6 w-6" />
          </button>
          <button
            type="button"
            onPointerDown={onJump}
            aria-label="Jump"
            className="flex h-14 w-14 items-center justify-center rounded-2xl border border-sky-400/50 bg-sky-500/25 text-white active:scale-95 cursor-pointer"
          >
            <ArrowUp className="h-6 w-6" />
          </button>
          <button
            type="button"
            onPointerDown={onUsePowerUp}
            aria-label="Activate Power-Up"
            className="flex h-14 w-14 items-center justify-center rounded-2xl border border-amber-400/60 bg-amber-500/25 text-amber-200 active:scale-95 cursor-pointer"
          >
            <Zap className="h-6 w-6" />
          </button>
        </div>
      )}
    </div>
  );
};

export const RaceHud = React.memo(RaceHudComponent);
