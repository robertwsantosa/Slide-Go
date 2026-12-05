import { useCallback, useEffect, useRef, useState } from 'react';
import { backend, type AuthUser } from './services/backend';
import type {
  CharacterId,
  CountdownStep,
  GamePhase,
  KartId,
  RaceHistoryEntry,
  RaceHudSnapshot,
  RacePersona,
  RaceResultSummary,
  RaceSettings,
  TrackConfig,
  TrackerTelemetry,
} from './game/types';
import { CHARACTERS, KARTS, NEON_FUTURE_TRACK, PRESET_PERSONAS } from './game/presets';
import { computeCountdownSchedule } from './game/rules';
import { RaceEngine } from './game/RaceEngine';
import { audioEngine } from './services/audioEngine';
import { generateCustomPersona, generateCustomTrack } from './services/api';
import { WebcamTracker } from './services/webcamTracker';
import {
  deletePersonaFromCloud,
  loadLocalCustomPersonas,
  loadLocalCustomTracks,
  loadLocalRaceHistory,
  loadLocalSettings,
  loadPersonasFromCloud,
  loadRaceHistoryFromCloud,
  loadTracksFromCloud,
  saveLocalCustomPersonas,
  saveLocalCustomTracks,
  saveLocalRaceHistory,
  saveLocalSettings,
  savePersonaToCloud,
  saveRaceHistoryToCloud,
  saveTrackToCloud,
} from './services/storage';
import { WelcomeOverlay } from './components/WelcomeOverlay';
import { SettingsModal } from './components/SettingsModal';
import { RaceSetupModal } from './components/RaceSetupModal';
import { SnapTrackModal } from './components/SnapTrackModal';
import { RaceHud } from './components/RaceHud';
import { CalibrationAndCountdown } from './components/CalibrationAndCountdown';
import { PauseModal, ResultsModal } from './components/PauseAndResultsModal';
import { ErrorBoundary } from './components/ErrorBoundary';

const INITIAL_HUD: RaceHudSnapshot = {
  rank: 1,
  totalRacers: 4,
  speedKmh: 0,
  elapsedSec: 0,
  progress: 0,
  heldPowerUp: null,
  activeBoostSec: 0,
  glueSlowSec: 0,
  dots: [],
  isTrial: false,
  commentaryText: '',
  commentarySpeaker: '',
};

const INITIAL_TELEMETRY: TrackerTelemetry = {
  active: false,
  backend: 'off',
  faceDetected: false,
  poseDetected: false,
  rawHeadAngleDeg: 0,
  smoothedHeadAngleDeg: 0,
  relativeHeadAngleDeg: 0,
  jawOpen: 0,
  mouthJumpActive: false,
  shoulderLiftRatio: 0,
  shrugActive: false,
  calibrated: false,
  calibrationProgress: 0,
  calibrationStatus: 'NOT READY YET',
  errorMessage: null,
};

function SlideAndGoApp() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<RaceEngine | null>(null);
  const trackerRef = useRef<WebcamTracker | null>(null);
  const countdownTimersRef = useRef<number[]>([]);

  // Core game state
  const [phase, setPhase] = useState<GamePhase>('welcome');
  const [isTrial, setIsTrial] = useState(false);
  const [countdownStep, setCountdownStep] = useState<CountdownStep>('READY');
  const [webglError, setWebglError] = useState<string | null>(null);
  const [rendererRetryKey, setRendererRetryKey] = useState(0);

  // Selection state
  const [characterId, setCharacterId] = useState<CharacterId>('merlion');
  const [kartId, setKartId] = useState<KartId>('tissue_packet');
  const [selectedPersona, setSelectedPersona] = useState<RacePersona>(PRESET_PERSONAS[0]);
  const [selectedTrack, setSelectedTrack] = useState<TrackConfig>(NEON_FUTURE_TRACK);

  // Persisted packs & history
  const [customPersonas, setCustomPersonas] = useState<RacePersona[]>(() =>
    loadLocalCustomPersonas()
  );
  const [customTracks, setCustomTracks] = useState<TrackConfig[]>(() => loadLocalCustomTracks());
  const [raceHistory, setRaceHistory] = useState<RaceHistoryEntry[]>(() => loadLocalRaceHistory());
  const [settings, setSettings] = useState<RaceSettings>(() => loadLocalSettings());
  const [muted, setMuted] = useState(false);

  // Modals
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [setupOpen, setSetupOpen] = useState(false);
  const [snapOpen, setSnapOpen] = useState(false);

  // Live HUD, Telemetry & Results
  const [hud, setHud] = useState<RaceHudSnapshot>(INITIAL_HUD);
  const [telemetry, setTelemetry] = useState<TrackerTelemetry>(INITIAL_TELEMETRY);
  const [webcamStream, setWebcamStream] = useState<MediaStream | null>(null);
  const [raceResult, setRaceResult] = useState<RaceResultSummary | null>(null);
  const [touchMode, setTouchMode] = useState(false);

  // Cloud Auth state (provider-neutral: Firebase default, Supabase optional)
  const [user, setUser] = useState<AuthUser | null>(null);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  // Refs to latest mutable values so Three.js & MediaPipe callbacks never trigger remounts
  const phaseRef = useRef<GamePhase>(phase);
  phaseRef.current = phase;
  const personaRef = useRef<RacePersona>(selectedPersona);
  personaRef.current = selectedPersona;
  const trackRef = useRef<TrackConfig>(selectedTrack);
  trackRef.current = selectedTrack;
  const charRef = useRef<CharacterId>(characterId);
  charRef.current = characterId;
  const kartRef = useRef<KartId>(kartId);
  kartRef.current = kartId;
  const isTrialRef = useRef<boolean>(isTrial);
  isTrialRef.current = isTrial;
  const userRef = useRef<AuthUser | null>(user);
  userRef.current = user;
  const settingsRef = useRef<RaceSettings>(settings);
  settingsRef.current = settings;
  const modalsOpenRef = useRef(false);
  modalsOpenRef.current = settingsOpen || setupOpen || snapOpen;

  const clearCountdownTimers = useCallback(() => {
    countdownTimersRef.current.forEach((id) => window.clearTimeout(id));
    countdownTimersRef.current = [];
  }, []);

  // Mirror game state to document.body.dataset.state for testability & shell hygiene
  useEffect(() => {
    const mapped =
      phase === 'welcome'
        ? 'title'
        : phase === 'racing'
          ? 'playing'
          : phase === 'paused'
            ? 'paused'
            : phase === 'results'
              ? 'gameover'
              : phase;
    document.body.dataset.state = mapped;
  }, [phase]);

  // Sync audio engine config
  useEffect(() => {
    audioEngine.setConfig({
      sfxEnabled: settings.sfxEnabled,
      voiceEnabled: settings.voiceEnabled,
      muted,
    });
  }, [settings.sfxEnabled, settings.voiceEnabled, muted]);

  // Pre-warm persona voice assets in background whenever persona changes
  useEffect(() => {
    audioEngine.prewarmPersona(selectedPersona);
  }, [selectedPersona]);

  // Cloud Auth subscription + sync on sign-in
  useEffect(() => {
    return backend.auth.subscribeToAuth((nextUser) => {
      setUser(nextUser);
      if (nextUser) {
        void (async () => {
          try {
            const [cloudPersonas, cloudTracks, cloudHistory] = await Promise.all([
              loadPersonasFromCloud(nextUser.uid),
              loadTracksFromCloud(nextUser.uid),
              loadRaceHistoryFromCloud(nextUser.uid),
            ]);
            if (cloudPersonas.length > 0) {
              setCustomPersonas((prev) => {
                const merged = [
                  ...cloudPersonas,
                  ...prev.filter((p) => !cloudPersonas.some((cp) => cp.id === p.id)),
                ].slice(0, 10);
                saveLocalCustomPersonas(merged);
                return merged;
              });
            }
            if (cloudTracks.length > 0) {
              setCustomTracks((prev) => {
                const merged = [
                  ...cloudTracks,
                  ...prev.filter((t) => !cloudTracks.some((ct) => ct.id === t.id)),
                ].slice(0, 10);
                saveLocalCustomTracks(merged);
                return merged;
              });
            }
            if (cloudHistory.length > 0) {
              setRaceHistory((prev) => {
                const merged = [
                  ...cloudHistory,
                  ...prev.filter((h) => !cloudHistory.some((ch) => ch.id === h.id)),
                ].slice(0, 25);
                saveLocalRaceHistory(merged);
                return merged;
              });
            }
          } catch (err) {
            console.warn('Cloud sync load warning:', err);
          }
        })();
      }
    });
  }, []);

  // Game event handler -> SFX + Persona voice quips (omitting jump yells per spec!)
  const handleGameEvent = useCallback(
    (
      event:
        | 'jump'
        | 'ramp'
        | 'pickup'
        | 'powerup_use'
        | 'collision'
        | 'overtake'
        | 'overtaken'
        | 'victory',
      detail?: string
    ) => {
      const p = personaRef.current;
      const pick = (arr?: string[]) =>
        arr && arr.length > 0 ? arr[Math.floor(Math.random() * arr.length)] : '';

      if (event === 'jump') {
        audioEngine.playSfx('jump');
        return; // Omit jump yells to keep commentary crisp
      }
      if (event === 'ramp') {
        audioEngine.playSfx('ramp');
        return;
      }
      if (event === 'pickup') {
        audioEngine.playSfx('pickup');
        return;
      }
      if (event === 'powerup_use') {
        audioEngine.playSfx(
          detail === 'speed_boost' ? 'boost' : detail === 'bubble_mine' ? 'mine' : 'glue'
        );
        const line = pick(p.event_quips.powerup_use);
        if (line) {
          engineRef.current?.showCommentary(p.race_name, line);
          void audioEngine.playQuip(p, line);
        }
        return;
      }
      if (event === 'collision') {
        audioEngine.playSfx('collision');
        const line = pick(p.event_quips.collision);
        if (line) {
          engineRef.current?.showCommentary(p.race_name, line);
          void audioEngine.playQuip(p, line);
        }
        return;
      }
      if (event === 'overtake') {
        const line = pick(p.event_quips.overtake);
        if (line) {
          engineRef.current?.showCommentary(p.race_name, line);
          void audioEngine.playQuip(p, line);
        }
        return;
      }
      if (event === 'overtaken') {
        const line = pick(p.event_quips.overtaken);
        if (line) {
          engineRef.current?.showCommentary(p.race_name, line);
          void audioEngine.playQuip(p, line);
        }
        return;
      }
      if (event === 'victory') {
        audioEngine.playSfx('victory');
        if (detail) {
          void audioEngine.playQuip(p, detail, true);
        }
      }
    },
    []
  );

  // Race completion -> Freeze summary + persist non-Trial races
  const handleRaceFinish = useCallback((summary: RaceResultSummary) => {
    setRaceResult(summary);
    setPhase('results');

    if (!summary.isTrial) {
      const entry: RaceHistoryEntry = {
        id: `race_${Date.now()}`,
        createdAtMs: Date.now(),
        trackName: summary.trackName,
        personaName: summary.personaName,
        characterId: summary.characterId,
        kartId: summary.kartId,
        rank: summary.playerRank,
        finishTimeSec: summary.finishTimeSec,
        topSpeedKmh: summary.topSpeedKmh,
        powerupsUsed: summary.powerupsUsed,
        hitsTaken: summary.hitsTaken,
      };
      setRaceHistory((prev) => {
        const next = [entry, ...prev].slice(0, 25);
        saveLocalRaceHistory(next);
        return next;
      });
      if (userRef.current) {
        void saveRaceHistoryToCloud(userRef.current.uid, entry).catch((err) =>
          console.warn('Could not save race history to cloud:', err)
        );
      }
    }
  }, []);

  // Synchronized 2-Phase Countdown (Phase 1 READY voice intro -> Phase 2 3-2-1-GO! visuals -> Physics starts strictly at GO!)
  const startSynchronizedCountdown = useCallback(() => {
    clearCountdownTimers();
    const activePersona = personaRef.current;

    setPhase('countdown_ready');
    setCountdownStep('READY');
    engineRef.current?.setPhase('countdown_ready');

    void (async () => {
      // Begin playing announcer's introductory voice clip FIRST
      const measuredMs = await audioEngine.playStartAnnouncement(activePersona);
      if (phaseRef.current !== 'countdown_ready') return;

      const schedule = computeCountdownSchedule(activePersona.start_announcement, measuredMs);

      const t3 = window.setTimeout(() => {
        if (phaseRef.current !== 'countdown_ready' && phaseRef.current !== 'countdown_321') return;
        setPhase('countdown_321');
        engineRef.current?.setPhase('countdown_321');
        setCountdownStep('3');
        audioEngine.playSfx('countdown_tick');
      }, schedule.t3Ms);

      const t2 = window.setTimeout(() => {
        if (phaseRef.current !== 'countdown_321') return;
        setCountdownStep('2');
        audioEngine.playSfx('countdown_tick');
      }, schedule.t2Ms);

      const t1 = window.setTimeout(() => {
        if (phaseRef.current !== 'countdown_321') return;
        setCountdownStep('1');
        audioEngine.playSfx('countdown_tick');
      }, schedule.t1Ms);

      const tGo = window.setTimeout(() => {
        if (phaseRef.current !== 'countdown_321') return;
        setCountdownStep('GO!');
        audioEngine.playSfx('countdown_go');
        // Activate race physics & inputs STRICTLY at GO!
        engineRef.current?.triggerGo();
        setPhase('racing');
      }, schedule.tGoMs);

      countdownTimersRef.current = [t3, t2, t1, tGo];
    })();
  }, [clearCountdownTimers]);

  // Ref for auto-advancing calibration into countdown
  const countdownStartRef = useRef(startSynchronizedCountdown);
  countdownStartRef.current = startSynchronizedCountdown;

  // Mount Three.js RaceEngine ONCE (stable WebGL lifecycle!)
  useEffect(() => {
    const mount = canvasMountRef.current;
    if (!mount) return;

    let engine: RaceEngine | null = null;
    try {
      setWebglError(null);
      engine = new RaceEngine({
        container: mount,
        track: trackRef.current,
        persona: personaRef.current,
        characterId: charRef.current,
        kartId: kartRef.current,
        callbacks: {
          onHudUpdate: (snap) => setHud(snap),
          onRaceFinish: (summary) => handleRaceFinish(summary),
          onGameEvent: (evt, detail) => handleGameEvent(evt, detail),
        },
      });
      engineRef.current = engine;
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Unable to initialize 3D WebGL 2 graphics in this browser.';
      setWebglError(msg);
      engineRef.current = null;
      return;
    }

    const tracker = new WebcamTracker({
      onSteer: (delta) => {
        if (phaseRef.current === 'racing') {
          audioEngine.playSfx('steer');
          engineRef.current?.steerPlayer(delta);
        }
      },
      onJump: () => {
        if (phaseRef.current === 'racing') {
          engineRef.current?.triggerPlayerJump();
        }
      },
      onPowerUp: () => {
        if (phaseRef.current === 'racing') {
          engineRef.current?.triggerPlayerPowerUp();
        }
      },
      onTelemetry: (tel) => {
        setTelemetry(tel);
        if (phaseRef.current === 'calibrating' && tel.calibrated) {
          countdownStartRef.current();
        }
      },
    });
    tracker.setGestureModes({
      jumpAction: settingsRef.current.jumpAction,
      powerUpAction: settingsRef.current.powerUpAction,
    });
    trackerRef.current = tracker;

    // Support ?autostart=1 query param to skip directly into playing
    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1') {
      engine.prepareRace({
        track: trackRef.current,
        persona: personaRef.current,
        characterId: charRef.current,
        kartId: kartRef.current,
        isTrial: false,
        initialPhase: 'racing',
      });
      engine.triggerGo();
      setPhase('racing');
    }

    return () => {
      clearCountdownTimers();
      tracker.dispose();
      trackerRef.current = null;
      engine?.dispose();
      engineRef.current = null;
    };
  }, [clearCountdownTimers, handleGameEvent, handleRaceFinish, rendererRetryKey]);

  // Sync character/kart/track/persona changes into live 3D Showcase
  useEffect(() => {
    engineRef.current?.setSelection(characterId, kartId);
  }, [characterId, kartId]);

  useEffect(() => {
    engineRef.current?.setTrack(selectedTrack);
  }, [selectedTrack]);

  useEffect(() => {
    engineRef.current?.setPersona(selectedPersona);
  }, [selectedPersona]);

  // Sync webcam gesture mode toggles to live tracker
  useEffect(() => {
    trackerRef.current?.setGestureModes({
      jumpAction: settings.jumpAction,
      powerUpAction: settings.powerUpAction,
    });
  }, [settings.jumpAction, settings.powerUpAction]);

  // Launch Race or Trial -> Calibration -> Countdown -> Race
  const launchSession = useCallback(
    (trialMode: boolean, skipCalibration = false) => {
      audioEngine.unlock();
      audioEngine.stopVoice();
      clearCountdownTimers();
      setSetupOpen(false);
      setSettingsOpen(false);
      setSnapOpen(false);
      setRaceResult(null);
      setIsTrial(trialMode);
      isTrialRef.current = trialMode;

      engineRef.current?.prepareRace({
        track: trackRef.current,
        persona: personaRef.current,
        characterId: charRef.current,
        kartId: kartRef.current,
        isTrial: trialMode,
        initialPhase: skipCalibration ? 'countdown_ready' : 'calibrating',
      });

      if (settingsRef.current.cameraEnabled && trackerRef.current) {
        void trackerRef.current.start().then((ok) => {
          setWebcamStream(ok ? trackerRef.current?.getStream() ?? null : null);
          if (ok && !skipCalibration) {
            trackerRef.current?.beginCalibration();
          } else if (ok && skipCalibration) {
            trackerRef.current?.lockCalibrationNow();
          }
        });
      } else {
        trackerRef.current?.stop();
        setWebcamStream(null);
      }

      if (skipCalibration) {
        startSynchronizedCountdown();
      } else {
        setPhase('calibrating');
      }
    },
    [clearCountdownTimers, startSynchronizedCountdown]
  );

  const returnToWelcome = useCallback(() => {
    clearCountdownTimers();
    audioEngine.stopVoice();
    trackerRef.current?.stop();
    setWebcamStream(null);
    setRaceResult(null);
    setIsTrial(false);
    setPhase('welcome');
    engineRef.current?.setPhase('welcome');
  }, [clearCountdownTimers]);

  const togglePause = useCallback(() => {
    if (phaseRef.current === 'racing') {
      audioEngine.stopVoice();
      setPhase('paused');
      engineRef.current?.setPhase('paused');
    } else if (phaseRef.current === 'paused') {
      setPhase('racing');
      engineRef.current?.setPhase('racing');
    }
  }, []);

  // Global keyboard controls (A/D or Left/Right, W/Up jump, Space power-up, P/Esc pause, R restart, M mute)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
      ) {
        return;
      }

      const key = e.key.toLowerCase();

      if (key === 'escape') {
        if (snapOpen) {
          e.preventDefault();
          setSnapOpen(false);
          return;
        }
        if (setupOpen) {
          e.preventDefault();
          setSetupOpen(false);
          return;
        }
        if (settingsOpen) {
          e.preventDefault();
          setSettingsOpen(false);
          return;
        }
      }

      if (key === 'm') {
        setMuted((prev) => !prev);
        return;
      }

      if (phaseRef.current === 'welcome' && !modalsOpenRef.current) {
        if (key === 'enter' || e.code === 'Space') {
          e.preventDefault();
          launchSession(false, false);
        }
        return;
      }

      if (phaseRef.current === 'racing' || phaseRef.current === 'paused') {
        if (key === 'p' || key === 'escape') {
          e.preventDefault();
          togglePause();
          return;
        }
        if (key === 'r') {
          e.preventDefault();
          launchSession(isTrialRef.current, true);
          return;
        }
      }

      if (phaseRef.current !== 'racing') return;

      if (e.repeat) return; // Discrete edge-triggered actions

      if (key === 'a' || key === 'arrowleft') {
        e.preventDefault();
        audioEngine.playSfx('steer');
        engineRef.current?.steerPlayer(-1);
      } else if (key === 'd' || key === 'arrowright') {
        e.preventDefault();
        audioEngine.playSfx('steer');
        engineRef.current?.steerPlayer(1);
      } else if (key === 'w' || key === 'arrowup') {
        e.preventDefault();
        engineRef.current?.triggerPlayerJump();
      } else if (e.code === 'Space') {
        e.preventDefault();
        engineRef.current?.triggerPlayerPowerUp();
      }
    };

    const onTouchStart = () => setTouchMode(true);

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('touchstart', onTouchStart, { passive: true, once: true });
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('touchstart', onTouchStart);
    };
  }, [launchSession, togglePause, snapOpen, setupOpen, settingsOpen]);

  // Character & Kart cycling
  const cycleCharacter = (dir: -1 | 1) => {
    audioEngine.unlock();
    audioEngine.playSfx('click');
    const idx = CHARACTERS.findIndex((c) => c.id === characterId);
    const next = (idx + dir + CHARACTERS.length) % CHARACTERS.length;
    setCharacterId(CHARACTERS[next].id);
  };

  const cycleKart = (dir: -1 | 1) => {
    audioEngine.unlock();
    audioEngine.playSfx('click');
    const idx = KARTS.findIndex((k) => k.id === kartId);
    const next = (idx + dir + KARTS.length) % KARTS.length;
    setKartId(KARTS[next].id);
  };

  // Settings update
  const updateSettings = (patch: Partial<RaceSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      saveLocalSettings(next);
      return next;
    });
  };

  // Cloud Auth handlers
  const handleSignIn = async () => {
    setAuthError(null);
    setAuthBusy(true);
    try {
      await backend.auth.signInWithGoogle();
    } catch (err) {
      setAuthError(
        err instanceof Error ? err.message : 'Google Sign-In failed or was cancelled.'
      );
    } finally {
      setAuthBusy(false);
    }
  };

  const handleSignOut = async () => {
    setAuthBusy(true);
    try {
      await backend.auth.signOut();
    } finally {
      setAuthBusy(false);
    }
  };

  // Tell-and-Generate Custom Persona
  const handleGeneratePersona = async (prompt: string) => {
    const res = await generateCustomPersona(prompt);
    const persona = res.persona;
    setCustomPersonas((prev) => {
      const next = [persona, ...prev.filter((p) => p.id !== persona.id)].slice(0, 10);
      saveLocalCustomPersonas(next);
      return next;
    });
    setSelectedPersona(persona);
    audioEngine.prewarmPersona(persona);
    if (userRef.current) {
      void savePersonaToCloud(userRef.current.uid, persona).catch((err) =>
        console.warn('Could not save persona to cloud:', err)
      );
    }
  };

  const handleDeleteCustomPersona = (personaId: string) => {
    setCustomPersonas((prev) => {
      const next = prev.filter((p) => p.id !== personaId);
      saveLocalCustomPersonas(next);
      return next;
    });
    if (selectedPersona.id === personaId) {
      setSelectedPersona(PRESET_PERSONAS[0]);
    }
    if (userRef.current) {
      void deletePersonaFromCloud(userRef.current.uid, personaId).catch((err) =>
        console.warn('Could not delete persona from cloud:', err)
      );
    }
  };

  // Snap-and-Generate Custom Track (from camera capture or uploaded file)
  const handleBuildTrackFromBase64 = async (
    imageBase64: string,
    mimeType: 'image/jpeg' | 'image/png' | 'image/webp',
    hint: string
  ) => {
    const res = await generateCustomTrack({ imageBase64, mimeType, hint });
    const track = res.track;
    setCustomTracks((prev) => {
      const next = [track, ...prev.filter((t) => t.id !== track.id)].slice(0, 10);
      saveLocalCustomTracks(next);
      return next;
    });
    setSelectedTrack(track);
    if (userRef.current) {
      void saveTrackToCloud(userRef.current.uid, track).catch((err) =>
        console.warn('Could not save custom track to cloud:', err)
      );
    }
  };

  const handleUploadTrackPhoto = async (file: File, hint: string) => {
    const mimeType =
      file.type === 'image/png'
        ? 'image/png'
        : file.type === 'image/webp'
          ? 'image/webp'
          : 'image/jpeg';
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () =>
        typeof reader.result === 'string'
          ? resolve(reader.result)
          : reject(new Error('Could not read file.'));
      reader.onerror = () => reject(new Error('Failed to read photo file.'));
      reader.readAsDataURL(file);
    });
    await handleBuildTrackFromBase64(dataUrl, mimeType, hint);
  };

  const signedInFirstName = user?.displayName?.trim().split(/\s+/)[0] || null;

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-[#090c14]">
      {/* Isolated Full-Bleed Three.js WebGL Mount (never unmounted by HUD state updates!) */}
      <div
        ref={canvasMountRef}
        data-testid="race-canvas-container"
        className="fixed inset-0 z-0 h-full w-full"
      />

      {/* Graceful fallback when WebGL 2 is disabled in the user's browser */}
      {webglError && (
        <div
          role="alert"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#090c14] p-6 text-slate-100"
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-700/80 bg-slate-900/95 p-6 text-center shadow-2xl">
            <h1 className="font-display text-2xl font-black tracking-wide text-amber-400">
              3D Graphics Unavailable
            </h1>
            <p className="mt-3 text-sm leading-relaxed text-slate-300">{webglError}</p>
            <p className="mt-2 text-xs text-slate-400">
              In Chrome or Edge, turn on <strong className="text-slate-200">Use graphics acceleration when available</strong> in Settings &rarr; System, then reopen this tab.
            </p>
            <div className="mt-5 flex items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => setRendererRetryKey((k) => k + 1)}
                className="cursor-pointer rounded-xl bg-amber-500 px-5 py-2.5 text-sm font-bold text-slate-950 transition hover:bg-amber-400"
              >
                Retry 3D View
              </button>
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="cursor-pointer rounded-xl border border-slate-600 bg-slate-800 px-5 py-2.5 text-sm font-semibold text-slate-100 transition hover:bg-slate-700"
              >
                Reload Page
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Welcome Screen Overlay */}
      {phase === 'welcome' && (
        <WelcomeOverlay
          characterId={characterId}
          kartId={kartId}
          onCycleCharacter={cycleCharacter}
          onCycleKart={cycleKart}
          onOpenSettings={() => {
            audioEngine.unlock();
            setSettingsOpen(true);
          }}
          onStartTrial={() => launchSession(true, false)}
          onOpenRaceSetup={() => {
            audioEngine.unlock();
            audioEngine.prewarmPersona(selectedPersona);
            setSetupOpen(true);
          }}
          onStartQuickRace={() => launchSession(false, false)}
          signedInFirstName={signedInFirstName}
          jumpAction={settings.jumpAction}
          powerUpAction={settings.powerUpAction}
        />
      )}

      {/* Pre-Race Calibration & 2-Phase Synchronized Countdown */}
      <CalibrationAndCountdown
        phase={phase}
        countdownStep={countdownStep}
        persona={selectedPersona}
        trackName={selectedTrack.name}
        isTrial={isTrial}
        telemetry={telemetry}
        webcamStream={webcamStream}
        onSkipCalibration={() => {
          trackerRef.current?.lockCalibrationNow();
          startSynchronizedCountdown();
        }}
        onCancelToWelcome={returnToWelcome}
      />

      {/* Live Racing HUD */}
      {(phase === 'racing' || phase === 'paused' || phase === 'countdown_ready' || phase === 'countdown_321') && (
        <RaceHud
          hud={hud}
          telemetry={telemetry}
          webcamStream={webcamStream}
          muted={muted}
          touchMode={touchMode}
          jumpAction={settings.jumpAction}
          powerUpAction={settings.powerUpAction}
          onToggleMute={() => setMuted((prev) => !prev)}
          onRestart={() => launchSession(isTrial, true)}
          onPause={togglePause}
          onSteer={(dir) => {
            audioEngine.playSfx('steer');
            engineRef.current?.steerPlayer(dir);
          }}
          onJump={() => engineRef.current?.triggerPlayerJump()}
          onUsePowerUp={() => engineRef.current?.triggerPlayerPowerUp()}
        />
      )}

      {/* Modals (mounted only when open to avoid unnecessary React reconciliation during 60fps racing) */}
      {settingsOpen && (
        <SettingsModal
          open={settingsOpen}
          onClose={() => setSettingsOpen(false)}
          user={user}
          authBusy={authBusy}
          authError={authError}
          onSignIn={handleSignIn}
          onSignOut={handleSignOut}
          settings={settings}
          onUpdateSettings={updateSettings}
          history={raceHistory}
        />
      )}

      {setupOpen && (
        <RaceSetupModal
          open={setupOpen}
          onClose={() => setSetupOpen(false)}
          selectedPersona={selectedPersona}
          customPersonas={customPersonas}
          onSelectPersona={(p) => {
            setSelectedPersona(p);
            audioEngine.prewarmPersona(p);
          }}
          onGeneratePersona={handleGeneratePersona}
          onDeleteCustomPersona={handleDeleteCustomPersona}
          selectedTrack={selectedTrack}
          customTracks={customTracks}
          onSelectTrack={(t) => setSelectedTrack(t)}
          onOpenSnapCamera={() => setSnapOpen(true)}
          onUploadTrackPhoto={handleUploadTrackPhoto}
          onStartRace={() => launchSession(false, false)}
        />
      )}

      {snapOpen && (
        <SnapTrackModal
          open={snapOpen}
          onClose={() => setSnapOpen(false)}
          onCaptureImage={handleBuildTrackFromBase64}
        />
      )}

      {phase === 'paused' && (
        <PauseModal
          open={true}
          onResume={togglePause}
          onRestart={() => launchSession(isTrial, true)}
          onReturnWelcome={returnToWelcome}
        />
      )}

      {phase === 'results' && raceResult && (
        <ResultsModal
          result={raceResult}
          onRaceAgain={() => launchSession(isTrial, true)}
          onReturnWelcome={returnToWelcome}
        />
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <SlideAndGoApp />
    </ErrorBoundary>
  );
}
