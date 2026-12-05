import React from 'react';
import { Home, Play, RotateCcw, Trophy } from 'lucide-react';
import type { RaceResultSummary } from '../game/types';
import { CHARACTERS, KARTS } from '../game/presets';
import { formatRaceTime, sortStandingsForDisplay } from '../game/rules';

interface PauseModalProps {
  open: boolean;
  onResume: () => void;
  onRestart: () => void;
  onReturnWelcome: () => void;
}

export const PauseModal: React.FC<PauseModalProps> = ({
  open,
  onResume,
  onRestart,
  onReturnWelcome,
}) => {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-black/75 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pause-modal-title"
    >
      <div className="w-full max-w-sm rounded-2xl border border-white/15 bg-[#0e1424] p-6 text-center text-slate-100 shadow-2xl">
        <h2 id="pause-modal-title" className="font-display text-2xl font-bold text-white">
          Race Paused
        </h2>
        <p className="mt-1 text-xs text-slate-400">
          Catch your breath — press P or Esc anytime to resume.
        </p>

        <div className="mt-5 flex flex-col gap-2.5">
          <button
            type="button"
            onClick={onResume}
            className="inline-flex h-12 items-center justify-center gap-2 rounded-xl bg-[#ff7a1a] font-display text-base font-bold text-slate-950 hover:bg-[#ff8f3a] cursor-pointer"
          >
            <Play className="h-4 w-4 fill-current" aria-hidden="true" />
            <span>Resume Race</span>
          </button>
          <button
            type="button"
            onClick={onRestart}
            className="inline-flex h-11 items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/5 text-sm font-semibold text-white hover:bg-white/15 cursor-pointer"
          >
            <RotateCcw className="h-4 w-4" aria-hidden="true" />
            <span>Restart</span>
          </button>
          <button
            type="button"
            onClick={onReturnWelcome}
            className="inline-flex h-11 items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/5 text-sm font-semibold text-slate-300 hover:bg-white/15 hover:text-white cursor-pointer"
          >
            <Home className="h-4 w-4" aria-hidden="true" />
            <span>Back to Welcome</span>
          </button>
        </div>
      </div>
    </div>
  );
};

interface ResultsModalProps {
  result: RaceResultSummary | null;
  onRaceAgain: () => void;
  onReturnWelcome: () => void;
}

export const ResultsModal: React.FC<ResultsModalProps> = ({
  result,
  onRaceAgain,
  onReturnWelcome,
}) => {
  if (!result) return null;

  const standings = sortStandingsForDisplay(result.standings);
  const getChar = (id: string) => CHARACTERS.find((c) => c.id === id)?.name || id;
  const getKart = (id: string) => KARTS.find((k) => k.id === id)?.name || id;

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-black/80 p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-labelledby="results-modal-title"
    >
      {/* Scrollable container safe against short / landscape screens */}
      <div className="sg-scroll max-h-[88vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-amber-400/35 bg-[#0e1424] p-5 sm:p-6 text-slate-100 shadow-2xl">
        <div className="text-center">
          <div className="inline-flex items-center gap-2 text-xs font-bold tracking-wider text-amber-400 uppercase">
            <Trophy className="h-4 w-4" aria-hidden="true" />
            <span>{result.isTrial ? 'Trial Practice Complete' : result.trackName}</span>
          </div>
          <h2
            id="results-modal-title"
            className="mt-1 font-display text-3xl sm:text-4xl font-bold text-white"
          >
            {result.isTrial
              ? 'Smooth Run!'
              : result.playerRank === 1
                ? '1st Place Victory!'
                : `Finished #${result.playerRank}`}
          </h2>
          <p className="mt-2 text-sm font-medium text-amber-200">
            &ldquo;{result.victoryLine}&rdquo;
          </p>
        </div>

        {/* 3 Tabular Stat Tiles */}
        <div className="mt-5 grid grid-cols-3 gap-2.5 text-center">
          <div className="rounded-xl border border-white/10 bg-[#131b2e] p-3">
            <div className="text-[11px] text-slate-400">Finish Time</div>
            <div className="mt-1 font-mono-num text-lg sm:text-xl font-bold text-white">
              {formatRaceTime(result.finishTimeSec)}
            </div>
          </div>
          <div className="rounded-xl border border-white/10 bg-[#131b2e] p-3">
            <div className="text-[11px] text-slate-400">Peak Speed</div>
            <div className="mt-1 font-mono-num text-lg sm:text-xl font-bold text-sky-300">
              {result.topSpeedKmh} <span className="text-xs font-normal">km/h</span>
            </div>
          </div>
          <div className="rounded-xl border border-white/10 bg-[#131b2e] p-3">
            <div className="text-[11px] text-slate-400">Power-Ups / Hits</div>
            <div className="mt-1 font-mono-num text-lg sm:text-xl font-bold text-amber-300">
              {result.powerupsUsed} / {result.hitsTaken}
            </div>
          </div>
        </div>

        {/* Standings List */}
        {!result.isTrial && (
          <div className="mt-5 overflow-hidden rounded-xl border border-white/10 bg-[#131b2e]">
            <div className="border-b border-white/10 px-4 py-2 text-xs font-bold text-slate-400">
              Final Standings · {result.personaName}
            </div>
            <div className="divide-y divide-white/10">
              {standings.map((row) => (
                <div
                  key={row.id}
                  className={`flex items-center justify-between px-4 py-2.5 text-sm ${
                    row.isPlayer ? 'bg-amber-500/15 font-bold text-white' : 'text-slate-300'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <span className="font-mono-num w-6 text-amber-400">#{row.rank}</span>
                    <div>
                      <div>{row.name}</div>
                      <div className="text-[11px] font-normal text-slate-400">
                        {getChar(row.characterId)} · {getKart(row.kartId)}
                      </div>
                    </div>
                  </div>
                  <span className="font-mono-num text-xs text-slate-200">
                    {formatRaceTime(row.finishTimeSec)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Action Buttons */}
        <div className="mt-6 grid grid-cols-2 gap-3">
          <button
            type="button"
            onClick={onReturnWelcome}
            className="inline-flex h-12 items-center justify-center gap-2 rounded-xl border border-white/20 bg-white/5 text-sm font-semibold text-slate-200 hover:bg-white/15 hover:text-white cursor-pointer"
          >
            <Home className="h-4 w-4" aria-hidden="true" />
            <span>Welcome</span>
          </button>
          <button
            type="button"
            onClick={onRaceAgain}
            data-start="true"
            className="inline-flex h-12 items-center justify-center gap-2 rounded-xl bg-[#ff7a1a] font-display text-base font-bold text-slate-950 hover:bg-[#ff8f3a] cursor-pointer"
          >
            <RotateCcw className="h-4 w-4" aria-hidden="true" />
            <span>Race Again</span>
          </button>
        </div>
      </div>
    </div>
  );
};
