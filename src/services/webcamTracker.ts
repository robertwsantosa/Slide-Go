import {
  FaceLandmarker,
  FilesetResolver,
  PoseLandmarker,
} from '@mediapipe/tasks-vision';
import type { JumpGestureMode, PowerUpGestureMode, TrackerTelemetry } from '../game/types';
import {
  createHandRaiseState,
  createHeadBobJumpState,
  createHeadTiltState,
  createShoulderShrugState,
  evaluateCalibrationSample,
  type HandRaiseState,
  type HeadBobJumpState,
  type HeadTiltState,
  type MouthJumpState,
  type ShoulderShrugState,
  stepHandRaise,
  stepHeadBobJump,
  stepHeadTiltSteering,
  stepMouthJump,
  stepShoulderShrug,
} from '../game/rules';

export interface WebcamTrackerCallbacks {
  onSteer: (delta: -1 | 1) => void;
  onJump: () => void;
  onPowerUp: () => void;
  onTelemetry: (telemetry: TrackerTelemetry) => void;
}

const WASM_ROOT = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.22-rc.20250304/wasm';
const FACE_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';
const POSE_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task';

/**
 * Filter verbose TFLite / XNNPACK info messages emitted on stderr/console.info during MediaPipe WASM init.
 */
function withFilteredTfliteLogs<T>(fn: () => Promise<T>): Promise<T> {
  const origInfo = console.info;
  const origWarn = console.warn;
  const origError = console.error;
  const isXnnpackNoise = (args: unknown[]) =>
    args.some(
      (a) =>
        typeof a === 'string' &&
        /INFO:\s*Created TensorFlow Lite XNNPACK delegate|XNNPACK delegate for CPU|GL version:/i.test(a)
    );

  console.info = (...args: unknown[]) => {
    if (!isXnnpackNoise(args)) origInfo.apply(console, args);
  };
  console.warn = (...args: unknown[]) => {
    if (!isXnnpackNoise(args)) origWarn.apply(console, args);
  };
  console.error = (...args: unknown[]) => {
    if (!isXnnpackNoise(args)) origError.apply(console, args);
  };

  return fn().finally(() => {
    console.info = origInfo;
    console.warn = origWarn;
    console.error = origError;
  });
}

export class WebcamTracker {
  private callbacks: WebcamTrackerCallbacks;
  private videoEl: HTMLVideoElement | null = null;
  private stream: MediaStream | null = null;
  private faceLandmarker: FaceLandmarker | null = null;
  private poseLandmarker: PoseLandmarker | null = null;
  private backend: 'gpu' | 'cpu' | 'off' = 'off';

  private running = false;
  private timerId = 0;
  private frameCounter = 0;
  private lastProcessMs = 0;
  private lastVideoTime = -1;
  private lastTelemetryEmitMs = 0;

  // Active gesture action modes (toggled live from Settings)
  private jumpMode: JumpGestureMode = 'mouth_open';
  private powerUpMode: PowerUpGestureMode = 'shoulder_shrug';

  // Input state machines (pure math from rules.ts)
  private headState: HeadTiltState = createHeadTiltState();
  private mouthState: MouthJumpState = { armed: true };
  private headBobState: HeadBobJumpState = createHeadBobJumpState();
  private shrugState: ShoulderShrugState = createShoulderShrugState();
  private handRaiseState: HandRaiseState = createHandRaiseState();

  // Calibration accumulators
  private calibrating = false;
  private calGoodMs = 0;
  private calAngleSum = 0;
  private calLeftY = 0;
  private calRightY = 0;
  private calHeadY = 0;
  private calWidth = 0;
  private calPoseSamples = 0;
  private calFaceSamples = 0;

  // Latest raw signals
  private latestFaceDetected = false;
  private latestPoseDetected = false;
  private latestRawAngle = 0;
  private latestJawOpen = 0;
  private latestLiftRatio = 0;
  private latestShoulderLeftY = 0.72;
  private latestShoulderRightY = 0.72;
  private latestShoulderWidth = 0.32;
  private latestHeadY = 0.44;
  private errorMessage: string | null = null;

  constructor(callbacks: WebcamTrackerCallbacks) {
    this.callbacks = callbacks;
  }

  public setCallbacks(callbacks: WebcamTrackerCallbacks): void {
    this.callbacks = callbacks;
  }

  public setGestureModes(modes: {
    jumpAction: JumpGestureMode;
    powerUpAction: PowerUpGestureMode;
  }): void {
    if (this.jumpMode !== modes.jumpAction) {
      this.jumpMode = modes.jumpAction;
      this.mouthState = { armed: true };
      this.headBobState = createHeadBobJumpState(this.latestHeadY);
    }
    if (this.powerUpMode !== modes.powerUpAction) {
      this.powerUpMode = modes.powerUpAction;
      this.handRaiseState = createHandRaiseState();
      this.shrugState = { ...this.shrugState, armed: true };
    }
  }

  public getStream(): MediaStream | null {
    return this.stream;
  }

  public attachVideoElement(el: HTMLVideoElement | null): void {
    this.videoEl = el;
    if (el && this.stream) {
      el.srcObject = this.stream;
      el.play().catch(() => {});
    }
  }

  public beginCalibration(): void {
    this.calibrating = true;
    this.calGoodMs = 0;
    this.calAngleSum = 0;
    this.calLeftY = 0;
    this.calRightY = 0;
    this.calHeadY = 0;
    this.calWidth = 0;
    this.calPoseSamples = 0;
    this.calFaceSamples = 0;
    this.shrugState = createShoulderShrugState();
    this.emitTelemetry(true);
  }

  public lockCalibrationNow(): void {
    this.calibrating = false;
    if (this.calFaceSamples > 0) {
      this.headState = {
        ...createHeadTiltState(),
        baselineAngleDeg: this.calAngleSum / this.calFaceSamples,
      };
    }
    const avgHeadY =
      this.calPoseSamples > 0 ? this.calHeadY / this.calPoseSamples : this.latestHeadY;
    this.headBobState = {
      ...createHeadBobJumpState(avgHeadY),
      initialized: true,
    };
    this.handRaiseState = createHandRaiseState();

    if (this.calPoseSamples > 0) {
      this.shrugState = {
        ...createShoulderShrugState(),
        baselineLeftY: this.calLeftY / this.calPoseSamples,
        baselineRightY: this.calRightY / this.calPoseSamples,
        baselineHeadY: avgHeadY,
        baselineWidth: Math.max(0.1, this.calWidth / this.calPoseSamples),
        calibrated: true,
      };
    } else {
      this.shrugState = {
        ...createShoulderShrugState(),
        baselineLeftY: this.latestShoulderLeftY,
        baselineRightY: this.latestShoulderRightY,
        baselineHeadY: this.latestHeadY,
        baselineWidth: Math.max(0.1, this.latestShoulderWidth),
        calibrated: true,
      };
    }
    this.emitTelemetry(true);
  }

  public async start(videoEl?: HTMLVideoElement | null): Promise<boolean> {
    if (videoEl) this.videoEl = videoEl;
    if (this.running && this.stream) {
      if (this.videoEl) {
        this.videoEl.srcObject = this.stream;
        this.videoEl.play().catch(() => {});
      }
      return true;
    }

    this.errorMessage = null;
    if (!navigator.mediaDevices?.getUserMedia) {
      this.errorMessage = 'Webcam API unavailable — keyboard & touch controls active.';
      this.emitTelemetry(true);
      return false;
    }

    try {
      this.stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: 'user',
          width: { ideal: 320, max: 480 },
          height: { ideal: 240, max: 360 },
          frameRate: { ideal: 24, max: 30 },
        },
        audio: false,
      });

      if (!this.videoEl) {
        this.videoEl = document.createElement('video');
        this.videoEl.muted = true;
        this.videoEl.playsInline = true;
      }
      this.videoEl.srcObject = this.stream;
      await this.videoEl.play();

      await this.initMediaPipeModels();
      this.running = true;
      this.lastProcessMs = performance.now();
      this.loop();
      this.emitTelemetry(true);
      return true;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Camera access declined';
      this.errorMessage = `${msg} — use Keyboard (A/D, W, Space) or Touch buttons.`;
      this.stop();
      this.emitTelemetry(true);
      return false;
    }
  }

  private async initMediaPipeModels(): Promise<void> {
    if (this.faceLandmarker && this.poseLandmarker) return;

    await withFilteredTfliteLogs(async () => {
      const vision = await FilesetResolver.forVisionTasks(WASM_ROOT);
      try {
        this.faceLandmarker = await FaceLandmarker.createFromOptions(vision, {
          baseOptions: { modelAssetPath: FACE_MODEL_URL, delegate: 'GPU' },
          runningMode: 'VIDEO',
          numFaces: 1,
          outputFaceBlendshapes: true,
        });
        this.poseLandmarker = await PoseLandmarker.createFromOptions(vision, {
          baseOptions: { modelAssetPath: POSE_MODEL_URL, delegate: 'GPU' },
          runningMode: 'VIDEO',
          numPoses: 1,
        });
        this.backend = 'gpu';
      } catch {
        // Automatic GPU -> CPU fallback
        this.faceLandmarker = await FaceLandmarker.createFromOptions(vision, {
          baseOptions: { modelAssetPath: FACE_MODEL_URL, delegate: 'CPU' },
          runningMode: 'VIDEO',
          numFaces: 1,
          outputFaceBlendshapes: true,
        });
        this.poseLandmarker = await PoseLandmarker.createFromOptions(vision, {
          baseOptions: { modelAssetPath: POSE_MODEL_URL, delegate: 'CPU' },
          runningMode: 'VIDEO',
          numPoses: 1,
        });
        this.backend = 'cpu';
      }
    });
  }

  private loop = (): void => {
    if (!this.running) return;
    // Schedule off requestAnimationFrame (~38ms cadence) so vision inference doesn't collide with Three.js render ticks
    this.timerId = window.setTimeout(this.loop, 38);

    const now = performance.now();
    const dtMs = Math.min(100, now - this.lastProcessMs);
    this.lastProcessMs = now;

    if (!this.videoEl || this.videoEl.readyState < 2 || this.videoEl.currentTime === this.lastVideoTime) {
      return;
    }
    this.lastVideoTime = this.videoEl.currentTime;
    this.frameCounter += 1;

    // Strictly alternate FaceLandmarker (2 of 3 ticks, ~17-20Hz) and PoseLandmarker Lite (1 of 3 ticks, ~8-9Hz)
    // so both models NEVER run back-to-back in the same frame and cause micro-stutters!
    const runPoseThisTick = this.frameCounter % 3 === 0 && Boolean(this.poseLandmarker);

    if (!runPoseThisTick && this.faceLandmarker) {
      try {
        const faceRes = this.faceLandmarker.detectForVideo(this.videoEl, now);
        const lm = faceRes.faceLandmarks?.[0];
        if (lm && lm.length > 263) {
          this.latestFaceDetected = true;
          const leftCorner = lm[33];
          const rightCorner = lm[263];
          const dx = rightCorner.x - leftCorner.x;
          const dy = rightCorner.y - leftCorner.y;
          const rawDeg = -(Math.atan2(dy, dx) * 180) / Math.PI;
          this.latestRawAngle = rawDeg;
          this.latestHeadY = lm[1]?.y ?? (leftCorner.y + rightCorner.y) * 0.5;

          const categories = faceRes.faceBlendshapes?.[0]?.categories;
          const jawCat = categories?.find((c) => c.categoryName === 'jawOpen');
          if (jawCat) {
            this.latestJawOpen = jawCat.score;
          } else if (lm[13] && lm[14]) {
            const eyeDist = Math.max(0.05, Math.hypot(dx, dy));
            this.latestJawOpen = Math.min(1, Math.abs(lm[14].y - lm[13].y) / (eyeDist * 0.48));
          }

          if (!this.calibrating) {
            const steer = stepHeadTiltSteering(this.headState, rawDeg, now);
            this.headState = steer.state;
            if (steer.laneDelta !== 0) {
              this.callbacks.onSteer(steer.laneDelta);
            }

            if (this.jumpMode === 'mouth_open') {
              const jump = stepMouthJump(this.mouthState, this.latestJawOpen);
              this.mouthState = jump.state;
              if (jump.triggered) {
                this.callbacks.onJump();
              }
            } else {
              const bob = stepHeadBobJump(this.headBobState, this.latestHeadY, now);
              this.headBobState = bob.state;
              if (bob.triggered) {
                this.callbacks.onJump();
              }
            }
          }
        } else {
          this.latestFaceDetected = false;
        }
      } catch {
        // Keep loop resilient
      }
    } else if (runPoseThisTick && this.poseLandmarker) {
      try {
        const poseRes = this.poseLandmarker.detectForVideo(this.videoEl, now);
        const plm = poseRes.landmarks?.[0];
        if (plm && plm.length > 12 && plm[11] && plm[12]) {
          this.latestPoseDetected = true;
          this.latestShoulderLeftY = plm[11].y;
          this.latestShoulderRightY = plm[12].y;
          this.latestShoulderWidth = Math.max(0.08, Math.abs(plm[12].x - plm[11].x));
          const noseY = plm[0]?.y ?? this.latestHeadY;

          if (!this.calibrating) {
            if (this.powerUpMode === 'shoulder_shrug') {
              const shrug = stepShoulderShrug(
                this.shrugState,
                this.latestShoulderLeftY,
                this.latestShoulderRightY,
                this.latestShoulderWidth,
                noseY,
                now
              );
              this.shrugState = shrug.state;
              this.latestLiftRatio = shrug.liftRatio;
              if (shrug.triggered) {
                this.callbacks.onPowerUp();
              }
            } else {
              const raise = stepHandRaise(
                this.handRaiseState,
                this.latestShoulderLeftY,
                this.latestShoulderRightY,
                plm[15],
                plm[16],
                now
              );
              this.handRaiseState = raise.state;
              this.latestLiftRatio = raise.raiseOffset;
              if (raise.triggered) {
                this.callbacks.onPowerUp();
              }
            }
          }
        } else {
          this.latestPoseDetected = false;
        }
      } catch {
        // Keep loop resilient
      }
    }

    // 3. Pre-Race Calibration progression (~1.4s stable hold)
    if (this.calibrating) {
      const check = evaluateCalibrationSample(this.latestFaceDetected, this.latestRawAngle);
      if (check.ok) {
        this.calGoodMs += dtMs;
        this.calAngleSum += this.latestRawAngle;
        this.calFaceSamples += 1;
        if (this.latestPoseDetected) {
          this.calLeftY += this.latestShoulderLeftY;
          this.calRightY += this.latestShoulderRightY;
          this.calHeadY += this.latestHeadY;
          this.calWidth += this.latestShoulderWidth;
          this.calPoseSamples += 1;
        }
        if (this.calGoodMs >= 1350) {
          this.lockCalibrationNow();
        }
      } else {
        this.calGoodMs = Math.max(0, this.calGoodMs - dtMs * 1.4);
      }
    }

    const emitIntervalMs = this.calibrating ? 90 : 150;
    if (now - this.lastTelemetryEmitMs >= emitIntervalMs) {
      this.lastTelemetryEmitMs = now;
      this.emitTelemetry(false);
    }
  };

  private emitTelemetry(force: boolean): void {
    const check = evaluateCalibrationSample(this.latestFaceDetected, this.latestRawAngle);
    const relativeHeadAngleDeg = this.headState.smoothedAngleDeg - this.headState.baselineAngleDeg;
    const calProg = this.calibrating ? Math.min(1, this.calGoodMs / 1350) : this.shrugState.calibrated ? 1 : 0;

    if (force || this.running) {
      this.callbacks.onTelemetry({
        active: this.running,
        backend: this.backend,
        faceDetected: this.latestFaceDetected,
        poseDetected: this.latestPoseDetected,
        rawHeadAngleDeg: Math.round(this.latestRawAngle),
        smoothedHeadAngleDeg: Math.round(this.headState.smoothedAngleDeg),
        relativeHeadAngleDeg: Math.round(relativeHeadAngleDeg),
        jawOpen: Number(this.latestJawOpen.toFixed(2)),
        mouthJumpActive:
          this.jumpMode === 'mouth_open' ? !this.mouthState.armed : !this.headBobState.armed,
        shoulderLiftRatio: Number(this.latestLiftRatio.toFixed(3)),
        shrugActive:
          this.powerUpMode === 'shoulder_shrug'
            ? !this.shrugState.armed
            : !this.handRaiseState.armed,
        calibrated: this.shrugState.calibrated && !this.calibrating,
        calibrationProgress: Number(calProg.toFixed(2)),
        calibrationStatus: check.status,
        errorMessage: this.errorMessage,
      });
    }
  }

  public stop(): void {
    this.running = false;
    window.clearTimeout(this.timerId);
    if (this.stream) {
      this.stream.getTracks().forEach((t) => t.stop());
      this.stream = null;
    }
    if (this.videoEl) {
      this.videoEl.srcObject = null;
    }
    this.backend = 'off';
  }

  public dispose(): void {
    this.stop();
    this.faceLandmarker?.close();
    this.poseLandmarker?.close();
    this.faceLandmarker = null;
    this.poseLandmarker = null;
  }
}
