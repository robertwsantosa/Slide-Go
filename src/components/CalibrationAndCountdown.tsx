import React, { useEffect, useRef } from 'react';
import { CheckCircle2, AlertTriangle, SkipForward } from 'lucide-react';
import type { CountdownStep, GamePhase, RacePersona, TrackerTelemetry } from '../game/types';

interface CalibrationAndCountdownProps {
  phase: GamePhase;
  countdownStep: CountdownStep;
  persona: RacePersona;
  trackName: string;
  isTrial: boolean;
  telemetry: TrackerTelemetry;
  webcamStream: MediaStream | null;
  onSkipCalibration: () => void;
  onCancelToWelcome: () => void;
}

export const CalibrationAndCountdown: React.FC<CalibrationAndCountdownProps> = ({
  phase,
  countdownStep,
  persona,
  trackName,
  isTrial,
  telemetry,
  webcamStream,
  onSkipCalibration,
  onCancelToWelcome,
}) => {
  const calVideoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    const el = calVideoRef.current;
    if (!el) return;
    if (webcamStream) {
      el.srcObject = webcamStream;
      el.play().catch(() => {});
    } else {
      el.srcObject = null;
    }
  }, [webcamStream, phase]);

  if (phase === 'calibrating') {
    const isOk = telemetry.calibrationStatus === 'CALIBRATION OK!';
    return (
      <div
        className="fixed inset-0 z-30 flex items-center justify-center bg-black/70 p-4"
        role="dialog"
        aria-modal="true"
        aria-labelledby="calibration-title"
      >
        <div className="w-full max-w-lg rounded-2xl border border-white/15 bg-[#0e1424] p-5 sm:p-6 text-slate-100 shadow-2xl">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 id="calibration-title" className="font-display text-xl font-bold text-white">
                Pre-Race Calibration
              </h2>
              <p className="mt-0.5 text-xs text-slate-400">
                {isTrial ? 'Trial Practice' : persona.race_name} · {trackName}
              </p>
            </div>
            <button
              type="button"
              onClick={onCancelToWelcome}
              className="rounded-lg border border-white/15 px-3 py-1.5 text-xs font-semibold text-slate-300 hover:bg-white/10 hover:text-white cursor-pointer"
            >
              Back
            </button>
          </div>

          {/* Live Camera Preview & Upright Frame */}
          <div className="relative mt-4 h-52 w-full overflow-hidden rounded-xl border border-white/15 bg-[#060911]">
            <video
              ref={calVideoRef}
              muted
              playsInline
              className={`h-full w-full -scale-x-100 object-cover ${
                webcamStream ? 'opacity-100' : 'opacity-0'
              }`}
            />
            {!webcamStream && (
              <div className="absolute inset-0 flex flex-col items-center justify-center px-6 text-center">
                <p className="text-sm font-semibold text-white">
                  {telemetry.errorMessage || 'Starting webcam tracking...'}
                </p>
                <p className="mt-1.5 text-xs text-slate-400">
                  No webcam needed — click Skip below to race immediately with Keyboard (A/D, W, Space) or Touch.
                </p>
              </div>
            )}

            {/* Center guide oval */}
            {webcamStream && (
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                <div
                  className={`h-36 w-28 rounded-full border-2 ${
                    isOk ? 'border-emerald-400' : 'border-amber-400/80'
                  }`}
                />
              </div>
            )}

            {/* Live Angle & Status Readout */}
            <div className="absolute bottom-2.5 left-2.5 right-2.5 flex items-center justify-between rounded-lg bg-[#090c14]/88 px-3 py-2">
              <div className="flex items-center gap-2">
                {isOk ? (
                  <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
                ) : (
                  <AlertTriangle className="h-4 w-4 text-amber-400 shrink-0" />
                )}
                <span
                  data-testid="calibration-status"
                  className={`font-display text-sm font-bold ${
                    isOk ? 'text-emerald-400' : 'text-amber-300'
                  }`}
                >
                  {telemetry.calibrationStatus}
                </span>
              </div>
              <span className="font-mono-num text-xs font-bold text-slate-200">
                Tilt: {telemetry.rawHeadAngleDeg}° (target ±18°)
              </span>
            </div>
          </div>

          {/* Auto-advance progress bar */}
          <div className="mt-4">
            <div className="mb-1 flex justify-between text-xs text-slate-300">
              <span>Hold head upright &amp; shoulders relaxed to lock baseline</span>
              <span className="font-mono-num">{Math.round(telemetry.calibrationProgress * 100)}%</span>
            </div>
            <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-800">
              <div
                className="h-full rounded-full bg-emerald-400 transition-all duration-100"
                style={{ width: `${Math.round(telemetry.calibrationProgress * 100)}%` }}
              />
            </div>
          </div>

          <div className="mt-5 flex items-center justify-between gap-3">
            <p className="text-[11px] text-slate-400">
              Natural steering: tilt left = left lane, tilt right = right lane
            </p>
            <button
              type="button"
              onClick={onSkipCalibration}
              className="inline-flex items-center gap-2 rounded-xl bg-[#ff7a1a] px-5 py-2.5 font-display text-sm font-bold text-slate-950 hover:bg-[#ff8f3a] whitespace-nowrap cursor-pointer"
            >
              <span>Skip &amp; Race</span>
              <SkipForward className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (phase === 'countdown_ready' || phase === 'countdown_321') {
    const isReady = countdownStep === 'READY';
    const isGo = countdownStep === 'GO!';

    return (
      <div className="pointer-events-none fixed inset-0 z-30 flex flex-col items-center justify-center p-6 text-center">
        {isReady ? (
          <div className="max-w-xl rounded-2xl border border-amber-400/50 bg-[#090c14]/88 px-8 py-6 shadow-2xl">
            <div className="font-display text-sm font-bold tracking-widest text-sky-300 uppercase">
              {isTrial ? 'TRIAL PRACTICE' : persona.race_name}
            </div>
            <div
              data-testid="countdown-display"
              className="mt-2 font-display text-4xl sm:text-5xl font-bold text-amber-400 hud-title-stroke"
            >
              GET READY!
            </div>
            <p className="mt-2 text-base sm:text-lg font-semibold text-white">
              &ldquo;{persona.start_announcement}&rdquo;
            </p>
          </div>
        ) : (
          <div
            data-testid="countdown-display"
            className={`font-display font-bold leading-none hud-title-stroke ${
              isGo
                ? 'text-8xl sm:text-9xl text-emerald-400'
                : 'text-8xl sm:text-[10rem] text-amber-400'
            }`}
          >
            {countdownStep}
          </div>
        )}
      </div>
    );
  }

  return null;
};
