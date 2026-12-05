import React from 'react';
import { ChevronLeft, ChevronRight, Settings } from 'lucide-react';
import type { CharacterId, JumpGestureMode, KartId, PowerUpGestureMode } from '../game/types';
import { CHARACTERS, KARTS } from '../game/presets';

interface WelcomeOverlayProps {
  characterId: CharacterId;
  kartId: KartId;
  jumpAction: JumpGestureMode;
  powerUpAction: PowerUpGestureMode;
  onCycleCharacter: (dir: -1 | 1) => void;
  onCycleKart: (dir: -1 | 1) => void;
  onOpenSettings: () => void;
  onStartTrial: () => void;
  onOpenRaceSetup: () => void;
  onStartQuickRace: () => void;
  signedInFirstName: string | null;
}

export const WelcomeOverlay: React.FC<WelcomeOverlayProps> = ({
  characterId,
  kartId,
  jumpAction,
  powerUpAction,
  onCycleCharacter,
  onCycleKart,
  onOpenSettings,
  onStartTrial,
  onOpenRaceSetup,
  onStartQuickRace,
  signedInFirstName,
}) => {
  const activeChar = CHARACTERS.find((c) => c.id === characterId) ?? CHARACTERS[0];
  const activeKart = KARTS.find((k) => k.id === kartId) ?? KARTS[0];
  const powerUpLabel = powerUpAction === 'hand_raise' ? 'hand raise' : 'shoulder shrug';
  const jumpLabel = jumpAction === 'head_bob' ? 'head bob' : 'opening-mouth';

  return (
    <div className="pointer-events-none fixed inset-0 z-10 flex flex-col justify-between p-4 sm:p-6">
      {/* Top Row: Stylized SLIDE & GO Emblem (Top-Left) + Settings Button (Top-Right) */}
      <div className="flex items-start justify-between gap-4">
        {/* Bespoke inline SVG "SLIDE & GO" Emblem */}
        <div className="pointer-events-auto select-none" aria-label="Slide and Go">
          <svg
            viewBox="0 0 320 76"
            className="h-12 w-auto sm:h-16 drop-shadow-[0_6px_18px_rgba(0,0,0,0.75)]"
            role="img"
            aria-label="SLIDE & GO"
          >
            {/* Skewed racing backing plate */}
            <path
              d="M14 10 L306 10 L292 66 L0 66 Z"
              fill="#090c14"
              fillOpacity="0.86"
              stroke="#ff8a1f"
              strokeWidth="3"
            />
            {/* Speed accent chevron bars */}
            <path d="M18 18 L34 18 L24 58 L8 58 Z" fill="#38bdf8" />
            <path d="M38 18 L48 18 L38 58 L28 58 Z" fill="#ff8a1f" />
            {/* Stylized wordmark */}
            <text
              x="62"
              y="49"
              fill="#ffffff"
              fontFamily="'Chakra Petch', sans-serif"
              fontWeight="700"
              fontStyle="italic"
              fontSize="36"
              letterSpacing="1.5"
            >
              SLIDE
            </text>
            <text
              x="176"
              y="49"
              fill="#ff8a1f"
              fontFamily="'Chakra Petch', sans-serif"
              fontWeight="700"
              fontStyle="italic"
              fontSize="34"
            >
              &amp;
            </text>
            <text
              x="212"
              y="49"
              fill="#38bdf8"
              fontFamily="'Chakra Petch', sans-serif"
              fontWeight="700"
              fontStyle="italic"
              fontSize="38"
              letterSpacing="1"
            >
              GO
            </text>
          </svg>
        </div>

        {/* Top-Right Settings Button */}
        <button
          type="button"
          onClick={onOpenSettings}
          aria-label="Settings"
          className="pointer-events-auto inline-flex items-center gap-2 rounded-xl border border-white/20 bg-[#0c111e]/85 px-4 py-2.5 text-sm font-semibold text-slate-100 shadow-lg transition-transform duration-150 hover:scale-[1.03] hover:border-amber-400/70 hover:text-white focus-visible:outline-2 focus-visible:outline-amber-400 whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Settings className="h-4 w-4 text-amber-400" aria-hidden="true" />
          <span>Settings</span>
        </button>
      </div>

      {/* Right-Side (~70% height from bottom): 50%-transparent Character & Kart Selector Box */}
      <aside
        aria-label="Character and Kart selection"
        className="pointer-events-auto fixed right-4 sm:right-6 bottom-[62%] sm:bottom-[58%] w-[264px] sm:w-[292px] rounded-2xl border border-white/20 bg-[#090c14]/50 p-4 shadow-xl"
      >
        <div className="space-y-3.5">
          {/* Character Selector (Name Only — No Subtitles) */}
          <div>
            <div className="mb-1.5 text-xs font-semibold tracking-wide text-slate-200">
              Character:
            </div>
            <div className="flex items-center justify-between gap-2 rounded-xl border border-white/15 bg-[#090c14]/60 px-2 py-1.5">
              <button
                type="button"
                onClick={() => onCycleCharacter(-1)}
                aria-label="Previous character"
                className="flex h-9 w-9 items-center justify-center rounded-lg bg-white/10 text-white transition-colors hover:bg-amber-500/80 hover:text-slate-950 focus-visible:outline-2 focus-visible:outline-amber-400 cursor-pointer"
              >
                <ChevronLeft className="h-5 w-5" aria-hidden="true" />
              </button>
              <span
                data-testid="selected-character-name"
                className="font-display text-base sm:text-lg font-bold tracking-wide text-white truncate px-1 text-center"
              >
                {activeChar.name}
              </span>
              <button
                type="button"
                onClick={() => onCycleCharacter(1)}
                aria-label="Next character"
                className="flex h-9 w-9 items-center justify-center rounded-lg bg-white/10 text-white transition-colors hover:bg-amber-500/80 hover:text-slate-950 focus-visible:outline-2 focus-visible:outline-amber-400 cursor-pointer"
              >
                <ChevronRight className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>
          </div>

          {/* Kart Selector (Name Only — No Subtitles) */}
          <div>
            <div className="mb-1.5 text-xs font-semibold tracking-wide text-slate-200">
              Kart:
            </div>
            <div className="flex items-center justify-between gap-2 rounded-xl border border-white/15 bg-[#090c14]/60 px-2 py-1.5">
              <button
                type="button"
                onClick={() => onCycleKart(-1)}
                aria-label="Previous kart"
                className="flex h-9 w-9 items-center justify-center rounded-lg bg-white/10 text-white transition-colors hover:bg-sky-400/90 hover:text-slate-950 focus-visible:outline-2 focus-visible:outline-sky-400 cursor-pointer"
              >
                <ChevronLeft className="h-5 w-5" aria-hidden="true" />
              </button>
              <span
                data-testid="selected-kart-name"
                className="font-display text-base sm:text-lg font-bold tracking-wide text-white truncate px-1 text-center"
              >
                {activeKart.name}
              </span>
              <button
                type="button"
                onClick={() => onCycleKart(1)}
                aria-label="Next kart"
                className="flex h-9 w-9 items-center justify-center rounded-lg bg-white/10 text-white transition-colors hover:bg-sky-400/90 hover:text-slate-950 focus-visible:outline-2 focus-visible:outline-sky-400 cursor-pointer"
              >
                <ChevronRight className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>
      </aside>

      {/* Bottom Center: Symmetric 3-Button Row + Prominent Control Bar */}
      <div className="flex flex-col items-center gap-3 pb-1">
        {/* Symmetric 3-Button Row: Trial (Left), Slide & Go (Centered), Quick Race (Right) */}
        <div className="pointer-events-auto grid w-full max-w-[600px] grid-cols-3 items-center gap-3 sm:gap-4">
          <button
            type="button"
            onClick={onStartTrial}
            className="h-12 sm:h-14 rounded-xl border border-sky-400/50 bg-[#0c1424]/90 px-3 sm:px-5 font-display text-sm sm:text-base font-bold tracking-wide text-sky-200 shadow-lg transition-transform duration-150 hover:scale-[1.03] hover:bg-sky-500/25 hover:text-white focus-visible:outline-2 focus-visible:outline-sky-400 whitespace-nowrap cursor-pointer"
          >
            Trial
          </button>

          <button
            type="button"
            onClick={onOpenRaceSetup}
            data-start="true"
            className="h-14 sm:h-16 rounded-xl border-2 border-amber-300 bg-[#ff7a1a] px-3 sm:px-6 font-display text-base sm:text-xl font-bold tracking-wide text-slate-950 shadow-[0_10px_28px_rgba(255,122,26,0.45)] transition-transform duration-150 hover:scale-[1.04] hover:bg-[#ff8f3a] focus-visible:outline-2 focus-visible:outline-white whitespace-nowrap cursor-pointer"
          >
            Slide &amp; Go
          </button>

          <button
            type="button"
            onClick={onStartQuickRace}
            className="h-12 sm:h-14 rounded-xl border border-emerald-400/50 bg-[#0b1b19]/90 px-3 sm:px-5 font-display text-sm sm:text-base font-bold tracking-wide text-emerald-200 shadow-lg transition-transform duration-150 hover:scale-[1.03] hover:bg-emerald-500/25 hover:text-white focus-visible:outline-2 focus-visible:outline-emerald-400 whitespace-nowrap cursor-pointer"
          >
            Quick Race
          </button>
        </div>

        {/* Prominent Bottom Control Bar + Signed-In Greeting */}
        <div className="pointer-events-auto w-full max-w-[820px] rounded-xl border border-white/15 bg-[#090c14]/88 px-4 py-2.5 text-center shadow-lg">
          {signedInFirstName && (
            <p className="mb-0.5 text-xs sm:text-sm font-bold text-amber-300">
              Ready to race, {signedInFirstName}?
            </p>
          )}
          <p className="text-xs sm:text-sm font-semibold text-white">
            Control: Steering by head tilt, Power-up by {powerUpLabel} &amp; Jumping by {jumpLabel}
          </p>
          <p className="mt-0.5 text-[11px] sm:text-xs text-slate-400">
            Keyboard fallback: A / D or Arrows to steer · W / Up to jump · Space for power-up · P to pause
          </p>
        </div>
      </div>
    </div>
  );
};
