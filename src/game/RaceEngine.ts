import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type {
  CharacterId,
  GamePhase,
  KartId,
  PowerUpType,
  RaceHudSnapshot,
  RacePersona,
  RaceResultSummary,
  RacerStanding,
  TrackConfig,
} from './types';
import {
  checkSweptIntervalOverlap,
  computeNormalizedCruiseSpeed,
  computeRacerRankings,
  getLaneCenterX,
  getTrackElevationAtZ,
  isLaneClosedAtZ,
  LANE_COUNT,
  pickOpponentLoadouts,
} from './rules';
import { SharedAssetLibrary } from './models';
import {
  type ActiveObstacleMesh,
  buildTrackBundle,
  type BuiltTrackBundle,
} from './trackBuilder';

export interface RaceEngineCallbacks {
  onHudUpdate: (snapshot: RaceHudSnapshot) => void;
  onRaceFinish: (summary: RaceResultSummary) => void;
  onGameEvent: (
    event: 'jump' | 'ramp' | 'pickup' | 'powerup_use' | 'collision' | 'overtake' | 'overtaken' | 'victory',
    detail?: string
  ) => void;
}

interface RacerEntity {
  id: string;
  name: string;
  isPlayer: boolean;
  characterId: CharacterId;
  kartId: KartId;
  personalityIndex: number; // 0 aggressive, 1 tactical, 2 steady
  lane: number;
  x: number;
  y: number;
  z: number;
  prevZ: number;
  vy: number;
  speed: number;
  baseSpeed: number;
  grounded: boolean;
  boostTimer: number;
  slowTimer: number;
  hitInvulnTimer: number;
  spinTimer: number;
  heldPowerUp: PowerUpType | null;
  jumpBufferTimer: number;
  squashX: number;
  squashY: number;
  aiThinkTimer: number;
  finished: boolean;
  finishTimeSec: number;
  mesh: THREE.Group;
}

interface ActiveProjectile {
  ownerId: string;
  lane: number;
  z: number;
  prevZ: number;
  speed: number;
  life: number;
  mesh: THREE.Mesh;
}

interface ParticleSlot {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  scale: number;
  color: THREE.Color;
}

const MAX_PARTICLES = 120;
const GRAVITY = 34;
const JUMP_VELOCITY = 13.8;
const RAMP_VELOCITY = 18.6;

// Module-scope zero-GC scratch objects
const _dummy = new THREE.Object3D();
const _vCamTarget = new THREE.Vector3();
const _vLookTarget = new THREE.Vector3();
const _colorScratch = new THREE.Color();

export class WebGLUnavailableError extends Error {
  constructor(message = 'WebGL 2 is disabled or unavailable in this browser.') {
    super(message);
    this.name = 'WebGLUnavailableError';
  }
}

function isSoftwareGLContext(gl: WebGL2RenderingContext): boolean {
  try {
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) ?? '');
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

function createResilientWebGLRenderer(): {
  renderer: THREE.WebGLRenderer;
  isSoftwareGl: boolean;
} {
  // 1. Try hardware-accelerated WebGL2 with antialiasing (no throwaway context + loseContext thrashing)
  try {
    const hwCanvas = document.createElement('canvas');
    const hwGl = hwCanvas.getContext('webgl2', {
      antialias: true,
      alpha: false,
      depth: true,
      powerPreference: 'default',
      failIfMajorPerformanceCaveat: true,
    });
    if (hwGl && !hwGl.isContextLost()) {
      const isSoft = isSoftwareGLContext(hwGl);
      const renderer = new THREE.WebGLRenderer({
        canvas: hwCanvas,
        context: hwGl,
        antialias: !isSoft,
        powerPreference: 'default',
      });
      return { renderer, isSoftwareGl: isSoft };
    }
  } catch {
    // Fall through to software / relaxed WebGL2 attempt
  }

  // 2. Fallback: relaxed WebGL2 (allows SwiftShader / software rasterizers with antialias disabled)
  try {
    const swCanvas = document.createElement('canvas');
    const swGl = swCanvas.getContext('webgl2', {
      antialias: false,
      alpha: false,
      depth: true,
      powerPreference: 'default',
      failIfMajorPerformanceCaveat: false,
    });
    if (swGl && !swGl.isContextLost()) {
      const renderer = new THREE.WebGLRenderer({
        canvas: swCanvas,
        context: swGl,
        antialias: false,
        powerPreference: 'default',
      });
      return { renderer, isSoftwareGl: isSoftwareGLContext(swGl) };
    }
  } catch {
    // Fall through to typed WebGLUnavailableError
  }

  throw new WebGLUnavailableError(
    'Unable to initialize a 3D WebGL 2 graphics context. Enable hardware acceleration in your browser settings or try reloading the page.'
  );
}

export class RaceEngine {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private envRenderTarget: THREE.WebGLRenderTarget;
  private isSoftwareGl: boolean;
  private assets: SharedAssetLibrary;
  private callbacks: RaceEngineCallbacks;

  private keyLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private rimLight: THREE.DirectionalLight;

  private trackConfig: TrackConfig;
  private trackBundle: BuiltTrackBundle | null = null;
  private trackIsTrial = false;

  private persona: RacePersona;
  private playerCharId: CharacterId;
  private playerKartId: KartId;

  private phase: GamePhase = 'welcome';
  private isTrial = false;

  // Showcase vs Active Racers
  private showcaseGroup: THREE.Group;
  private racersGroup: THREE.Group;
  private fxGroup: THREE.Group;
  private racers: RacerEntity[] = [];
  private droppedMines: ActiveObstacleMesh[] = [];
  private projectiles: ActiveProjectile[] = [];

  // Zero-GC particle ring buffer
  private particleMesh: THREE.InstancedMesh;
  private particles: ParticleSlot[] = [];
  private particleCursor = 0;

  // Simulation timing & camera juice
  private frameId = 0;
  private running = false;
  private lastTimeMs = 0;
  private elapsedClockSec = 0;
  private raceElapsedSec = 0;
  private hudEmitAccum = 0;
  private hitstopTimer = 0;
  private cameraTrauma = 0;
  private currentFov = 62;
  private lastPlayerRank = 1;
  private topSpeedKmh = 0;
  private powerupsUsed = 0;
  private hitsTaken = 0;
  private commentaryText = '';
  private commentarySpeaker = '';
  private commentaryClearTimer = 0;

  private resizeObserver: ResizeObserver;
  private contextLostHandler: (e: Event) => void;
  private contextRestoredHandler: () => void;

  constructor(options: {
    container: HTMLElement;
    track: TrackConfig;
    persona: RacePersona;
    characterId: CharacterId;
    kartId: KartId;
    callbacks: RaceEngineCallbacks;
  }) {
    this.container = options.container;
    this.trackConfig = options.track;
    this.persona = options.persona;
    this.playerCharId = options.characterId;
    this.playerKartId = options.kartId;
    this.callbacks = options.callbacks;

    const { renderer, isSoftwareGl } = createResilientWebGLRenderer();
    this.isSoftwareGl = isSoftwareGl;
    this.renderer = renderer;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    // Cap DPR at 1.5 on Retina displays (cuts 2x pixel fill by ~44% while staying razor-sharp)
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 1.5)
    );
    // Grounded contact shadow discs handle shadows cleanly without a costly 2nd shadow-map scene pass every frame
    this.renderer.shadowMap.enabled = false;

    const w = Math.max(1, this.container.clientWidth || window.innerWidth);
    const h = Math.max(1, this.container.clientHeight || window.innerHeight);
    this.renderer.setSize(w, h, false);
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.style.display = 'block';
    this.container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    // Tighten far clip to 250m (beyond 240m is already opaque fog -> culls ~40% of distant track geometry)
    this.camera = new THREE.PerspectiveCamera(62, w / h, 0.2, 250);

    // Mandatory studio environment reflections (RoomEnvironment)
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.envRenderTarget = pmrem.fromScene(new RoomEnvironment(), 0.04);
    this.scene.environment = this.envRenderTarget.texture;
    pmrem.dispose();

    // Balanced 3-point warm/cool lighting rig
    this.hemiLight = new THREE.HemisphereLight(0x93c5fd, 0x1e1b4b, 0.92);
    this.scene.add(this.hemiLight);

    this.keyLight = new THREE.DirectionalLight(0xfff1d6, 1.55);
    this.keyLight.position.set(16, 28, 18);
    this.scene.add(this.keyLight);
    this.scene.add(this.keyLight.target);

    this.rimLight = new THREE.DirectionalLight(0x38bdf8, 0.85);
    this.rimLight.position.set(-14, 12, -22);
    this.scene.add(this.rimLight);

    // Shared asset library
    this.assets = new SharedAssetLibrary(this.renderer.capabilities.getMaxAnisotropy());

    this.showcaseGroup = new THREE.Group();
    this.racersGroup = new THREE.Group();
    this.fxGroup = new THREE.Group();
    this.scene.add(this.showcaseGroup, this.racersGroup, this.fxGroup);

    // Pre-allocated pooled particle InstancedMesh
    const pGeo = new THREE.OctahedronGeometry(0.18, 0);
    const pMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.particleMesh = new THREE.InstancedMesh(pGeo, pMat, MAX_PARTICLES);
    this.particleMesh.frustumCulled = false;
    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.particles.push({
        active: false,
        x: 0,
        y: -999,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        life: 0,
        maxLife: 0.5,
        scale: 1,
        color: new THREE.Color(0xffffff),
      });
      _dummy.position.set(0, -999, 0);
      _dummy.scale.setScalar(0.001);
      _dummy.updateMatrix();
      this.particleMesh.setMatrixAt(i, _dummy.matrix);
      this.particleMesh.setColorAt(i, _colorScratch.set(0xffffff));
    }
    this.particleMesh.instanceMatrix.needsUpdate = true;
    if (this.particleMesh.instanceColor) this.particleMesh.instanceColor.needsUpdate = true;
    this.scene.add(this.particleMesh);

    // Build initial track & showcase and immediately snap camera so frame 0 is never dark
    this.applyTrackEnvironment(this.trackConfig, false);
    this.rebuildShowcaseActor();
    this.snapWelcomeCamera();

    // Pre-warm shaders on GPU
    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    // Resize observer
    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(this.container);

    this.contextLostHandler = (e: Event) => {
      e.preventDefault();
      this.stopLoop();
    };
    this.contextRestoredHandler = () => {
      this.startLoop();
    };
    this.renderer.domElement.addEventListener('webglcontextlost', this.contextLostHandler);
    this.renderer.domElement.addEventListener('webglcontextrestored', this.contextRestoredHandler);

    this.startLoop();
  }

  public setCallbacks(callbacks: RaceEngineCallbacks): void {
    this.callbacks = callbacks;
  }

  public setSelection(characterId: CharacterId, kartId: KartId): void {
    if (this.playerCharId === characterId && this.playerKartId === kartId) return;
    this.playerCharId = characterId;
    this.playerKartId = kartId;
    this.rebuildShowcaseActor();
    if (this.phase === 'welcome') {
      this.renderer.render(this.scene, this.camera);
    }
  }

  public setPersona(persona: RacePersona): void {
    this.persona = persona;
  }

  public setTrack(track: TrackConfig): void {
    if (this.trackConfig.id === track.id && this.trackBundle && this.trackIsTrial === this.isTrial) {
      return;
    }
    this.trackConfig = track;
    this.applyTrackEnvironment(track, this.isTrial);
    if (this.phase === 'welcome') {
      this.rebuildShowcaseActor();
      this.snapWelcomeCamera();
      this.renderer.render(this.scene, this.camera);
    }
  }

  public setPhase(phase: GamePhase): void {
    this.phase = phase;
    if (phase === 'welcome') {
      this.isTrial = false;
      this.racersGroup.visible = false;
      this.showcaseGroup.visible = true;
      this.clearDynamicEntities();
      if (this.trackIsTrial) {
        this.applyTrackEnvironment(this.trackConfig, false);
      }
      this.rebuildShowcaseActor();
      this.snapWelcomeCamera();
      this.renderer.render(this.scene, this.camera);
    }
  }

  public showCommentary(speaker: string, text: string, durationSec = 3.2): void {
    this.commentarySpeaker = speaker;
    this.commentaryText = text;
    this.commentaryClearTimer = durationSec;
    this.emitHud();
  }

  /**
   * Prepare the starting grid for either a 4-racer competitive race or solo Trial mode.
   */
  public prepareRace(options: {
    track: TrackConfig;
    persona: RacePersona;
    characterId: CharacterId;
    kartId: KartId;
    isTrial: boolean;
    initialPhase: GamePhase;
  }): void {
    this.trackConfig = options.track;
    this.persona = options.persona;
    this.playerCharId = options.characterId;
    this.playerKartId = options.kartId;
    this.isTrial = options.isTrial;
    this.phase = options.initialPhase;

    // Only rebuild track geometry if track ID or trial flag changed!
    if (!this.trackBundle || this.trackBundle.root.name !== `track_${options.track.id}` || this.trackIsTrial !== options.isTrial) {
      this.applyTrackEnvironment(options.track, options.isTrial);
    } else {
      // Reset collectible & obstacle states cleanly without rebuilding GPU buffers
      for (const obs of this.trackBundle.obstacles) {
        obs.hit = false;
        obs.mesh.visible = true;
        obs.mesh.rotation.set(0, 0, 0);
      }
      for (const pu of this.trackBundle.powerups) {
        pu.collected = false;
        pu.mesh.visible = true;
      }
    }

    this.clearDynamicEntities();
    this.showcaseGroup.visible = false;
    this.racersGroup.visible = true;
    this.racersGroup.clear();
    this.racers = [];

    this.raceElapsedSec = 0;
    this.hitstopTimer = 0;
    this.cameraTrauma = 0;
    this.topSpeedKmh = 0;
    this.powerupsUsed = 0;
    this.hitsTaken = 0;
    this.lastPlayerRank = 1;
    this.commentaryText = '';
    this.commentarySpeaker = '';

    const cruiseSpeed = computeNormalizedCruiseSpeed(
      this.trackConfig.lengthMeters,
      this.trackConfig.targetSeconds
    );

    const playerStartLane = 1;
    const playerMesh = this.assets.buildRacerAssembly(this.playerCharId, this.playerKartId);
    const startY = getTrackElevationAtZ(this.trackConfig, 14);
    playerMesh.position.set(getLaneCenterX(playerStartLane), startY, -14);
    this.racersGroup.add(playerMesh);

    this.racers.push({
      id: 'player',
      name: 'You',
      isPlayer: true,
      characterId: this.playerCharId,
      kartId: this.playerKartId,
      personalityIndex: 0,
      lane: playerStartLane,
      x: getLaneCenterX(playerStartLane),
      y: startY,
      z: 14,
      prevZ: 14,
      vy: 0,
      speed: 0,
      baseSpeed: cruiseSpeed,
      grounded: true,
      boostTimer: 0,
      slowTimer: 0,
      hitInvulnTimer: 0,
      spinTimer: 0,
      heldPowerUp: null,
      jumpBufferTimer: 0,
      squashX: 1,
      squashY: 1,
      aiThinkTimer: 0,
      finished: false,
      finishTimeSec: 0,
      mesh: playerMesh,
    });

    if (!options.isTrial) {
      const oppLoadouts = pickOpponentLoadouts(
        this.playerCharId,
        this.playerKartId,
        Date.now() % 10000
      );
      const npcLanes = [0, 2, 3];
      const npcStartZ = [14.8, 16.0, 13.4];
      for (let i = 0; i < 3; i++) {
        const loadout = oppLoadouts[i];
        const npcInfo = this.persona.npc_personas[i] ?? {
          name: `Rival ${i + 1}`,
          personality: 'Competitive',
        };
        const lane = npcLanes[i];
        const startZ = npcStartZ[i];
        const npcY = getTrackElevationAtZ(this.trackConfig, startZ);
        const mesh = this.assets.buildRacerAssembly(loadout.characterId, loadout.kartId);
        mesh.position.set(getLaneCenterX(lane), npcY, -startZ);
        this.racersGroup.add(mesh);

        // Slight personality speed tuning around player cruise speed
        const speedFactor = i === 0 ? 1.015 : i === 1 ? 0.995 : 0.985;
        this.racers.push({
          id: `npc_${i}`,
          name: npcInfo.name,
          isPlayer: false,
          characterId: loadout.characterId,
          kartId: loadout.kartId,
          personalityIndex: i,
          lane,
          x: getLaneCenterX(lane),
          y: npcY,
          z: startZ,
          prevZ: startZ,
          vy: 0,
          speed: 0,
          baseSpeed: cruiseSpeed * speedFactor,
          grounded: true,
          boostTimer: 0,
          slowTimer: 0,
          hitInvulnTimer: 0,
          spinTimer: 0,
          heldPowerUp: null,
          jumpBufferTimer: 0,
          squashX: 1,
          squashY: 1,
          aiThinkTimer: 0.4 + i * 0.25,
          finished: false,
          finishTimeSec: 0,
          mesh,
        });
      }
    }

    // Snap camera nicely behind player grid position
    const p = this.racers[0];
    this.camera.position.set(p.x, p.y + 4.4, -p.z + 8.6);
    this.camera.lookAt(p.x, p.y + 1.5, -p.z - 14);
    this.emitHud();
  }

  public triggerGo(): void {
    this.phase = 'racing';
    for (const r of this.racers) {
      r.speed = r.baseSpeed * 0.45; // snappy launch right at GO!
    }
    this.emitParticles(this.racers[0].x, this.racers[0].y + 0.5, -this.racers[0].z + 1.2, 18, 0xff8a1f);
  }

  // ---- PLAYER CONTROLS ----

  public steerPlayer(delta: -1 | 1): void {
    if (this.phase !== 'racing') return;
    const p = this.racers[0];
    if (!p || p.finished) return;
    const nextLane = Math.max(0, Math.min(LANE_COUNT - 1, p.lane + delta));
    if (nextLane !== p.lane) {
      p.lane = nextLane;
    }
  }

  public triggerPlayerJump(): void {
    if (this.phase !== 'racing') return;
    const p = this.racers[0];
    if (!p || p.finished) return;
    p.jumpBufferTimer = 0.14;
  }

  public triggerPlayerPowerUp(): void {
    if (this.phase !== 'racing') return;
    const p = this.racers[0];
    if (!p || p.finished || !p.heldPowerUp) return;
    this.activateRacerPowerUp(p);
  }

  private activateRacerPowerUp(r: RacerEntity): void {
    const type = r.heldPowerUp;
    if (!type) return;
    r.heldPowerUp = null;

    if (r.isPlayer) {
      this.powerupsUsed += 1;
      this.callbacks.onGameEvent('powerup_use', type);
    }

    if (type === 'speed_boost') {
      r.boostTimer = 2.4;
      r.slowTimer = 0;
      if (r.isPlayer) this.cameraTrauma = Math.min(1, this.cameraTrauma + 0.25);
      this.emitParticles(r.x, r.y + 0.6, -r.z + 1.1, 18, 0xff8a1f);
    } else if (type === 'bubble_mine') {
      // Drop a live ducky bubble mine right behind racer
      const mineZ = Math.max(10, r.z - 4.2);
      const mineMesh = this.assets.buildObstacleTemplate('bubble_mine');
      mineMesh.position.set(getLaneCenterX(r.lane), getTrackElevationAtZ(this.trackConfig, mineZ), -mineZ);
      this.fxGroup.add(mineMesh);
      this.droppedMines.push({
        id: `mine_${Date.now()}_${Math.random()}`,
        kind: 'bubble_mine',
        lane: r.lane,
        z: mineZ,
        hit: false,
        mesh: mineMesh,
      });
      this.emitParticles(r.x, r.y + 0.8, -mineZ, 10, 0x38bdf8);
    } else if (type === 'glue_shot') {
      // Launch forward lime-green sticky splat projectile
      const projGeo = new THREE.SphereGeometry(0.52, 10, 10);
      const projMat = new THREE.MeshStandardMaterial({
        color: 0xa3e635,
        emissive: 0x65a30d,
        emissiveIntensity: 0.9,
        roughness: 0.2,
      });
      const projMesh = new THREE.Mesh(projGeo, projMat);
      projMesh.position.set(r.x, r.y + 0.95, -(r.z + 2.5));
      this.fxGroup.add(projMesh);
      this.projectiles.push({
        ownerId: r.id,
        lane: r.lane,
        z: r.z + 2.5,
        prevZ: r.z + 2.5,
        speed: r.baseSpeed * 2.2,
        life: 2.2,
        mesh: projMesh,
      });
      this.emitParticles(r.x, r.y + 0.9, -(r.z + 2.5), 10, 0xa3e635);
    }
  }

  private applyTrackEnvironment(track: TrackConfig, isTrial: boolean): void {
    const isInitialLoad = this.trackBundle === null;
    if (this.trackBundle) {
      this.scene.remove(this.trackBundle.root);
      this.trackBundle.dispose();
      this.trackBundle = null;
    }

    const skyBg = new THREE.Color(track.palette.skyHorizon);
    const skyLum = 0.2126 * skyBg.r + 0.7152 * skyBg.g + 0.0722 * skyBg.b;
    const isBrightDay = track.environmentStyle === 'tropical_future' || skyLum > 0.35;

    this.scene.background = skyBg;
    this.scene.fog = new THREE.FogExp2(track.palette.fogColor, isBrightDay ? 0.0046 : 0.0072);

    if (isBrightDay) {
      this.hemiLight.color.set(0xfffbeb);
      this.hemiLight.groundColor.set(track.environmentStyle === 'tropical_future' ? 0x2d6a3e : 0x475569);
      this.hemiLight.intensity = 1.18;
      this.keyLight.intensity = 1.65;
      this.rimLight.color.set(track.palette.accentWarm);
      this.rimLight.intensity = 0.72;
    } else {
      this.hemiLight.color.set(track.palette.railSecondary);
      this.hemiLight.groundColor.set(track.palette.skyTop);
      this.hemiLight.intensity = 0.92;
      this.keyLight.intensity = 1.55;
      this.rimLight.color.set(track.palette.accentCool);
      this.rimLight.intensity = 0.85;
    }

    this.trackIsTrial = isTrial;
    this.trackBundle = buildTrackBundle(
      track,
      this.assets,
      this.renderer.capabilities.getMaxAnisotropy(),
      { isTrial }
    );
    this.scene.add(this.trackBundle.root);

    if (isInitialLoad && !this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }
  }

  private rebuildShowcaseActor(): void {
    this.showcaseGroup.clear();
    const assembly = this.assets.buildRacerAssembly(this.playerCharId, this.playerKartId);
    const y = getTrackElevationAtZ(this.trackConfig, 13.2);
    assembly.position.set(-0.45, y + 0.24, -13.2);
    assembly.scale.setScalar(1.16);
    // Heroic 3/4 showcase angle facing camera with clear right-side breathing room
    assembly.rotation.y = Math.PI * 0.84;
    this.showcaseGroup.add(assembly);
  }

  private snapWelcomeCamera(): void {
    const baseY = getTrackElevationAtZ(this.trackConfig, 13.2);
    this.camera.position.set(-0.35, baseY + 2.35, -7.8);
    this.camera.lookAt(0.25, baseY + 1.25, -14.5);
    this.keyLight.position.set(14, baseY + 22, -4);
    this.keyLight.target.position.set(0, baseY, -14);
  }

  private clearDynamicEntities(): void {
    for (const m of this.droppedMines) {
      this.fxGroup.remove(m.mesh);
    }
    this.droppedMines = [];
    for (const pr of this.projectiles) {
      this.fxGroup.remove(pr.mesh);
      pr.mesh.geometry.dispose();
      (pr.mesh.material as THREE.Material).dispose();
    }
    this.projectiles = [];
  }

  private emitParticles(x: number, y: number, z: number, count: number, hex: number): void {
    for (let i = 0; i < count; i++) {
      const slot = this.particles[this.particleCursor];
      this.particleCursor = (this.particleCursor + 1) % MAX_PARTICLES;
      slot.active = true;
      slot.x = x + (Math.random() - 0.5) * 0.9;
      slot.y = y + (Math.random() - 0.5) * 0.4;
      slot.z = z + (Math.random() - 0.5) * 0.9;
      slot.vx = (Math.random() - 0.5) * 7.5;
      slot.vy = 2.5 + Math.random() * 6.5;
      slot.vz = (Math.random() - 0.5) * 7.5;
      slot.maxLife = 0.35 + Math.random() * 0.35;
      slot.life = slot.maxLife;
      slot.scale = 0.7 + Math.random() * 0.9;
      slot.color.setHex(hex);
    }
  }

  private updateParticles(dt: number): void {
    let anyDirty = false;
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      anyDirty = true;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        _dummy.position.set(0, -999, 0);
        _dummy.scale.setScalar(0.001);
        _dummy.updateMatrix();
        this.particleMesh.setMatrixAt(i, _dummy.matrix);
        continue;
      }
      p.vy -= 18 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      const t = p.life / p.maxLife;
      _dummy.position.set(p.x, p.y, p.z);
      _dummy.rotation.set(p.life * 6, p.life * 4, 0);
      _dummy.scale.setScalar(p.scale * t);
      _dummy.updateMatrix();
      this.particleMesh.setMatrixAt(i, _dummy.matrix);
      this.particleMesh.setColorAt(i, p.color);
    }
    if (anyDirty) {
      this.particleMesh.instanceMatrix.needsUpdate = true;
      if (this.particleMesh.instanceColor) this.particleMesh.instanceColor.needsUpdate = true;
    }
  }

  // ---- MAIN SIMULATION STEP ----

  private stepSimulation(rawDt: number): void {
    const dt = Math.min(rawDt, 0.05);
    this.elapsedClockSec += dt;

    if (this.commentaryClearTimer > 0) {
      this.commentaryClearTimer = Math.max(0, this.commentaryClearTimer - dt);
      if (this.commentaryClearTimer === 0) {
        this.commentaryText = '';
        this.commentarySpeaker = '';
      }
    }

    if (this.phase === 'welcome') {
      this.stepWelcomeShowcase(dt);
      this.stepPowerUpFloat();
      this.updateParticles(dt);
      return;
    }

    if (this.phase === 'paused' || this.phase === 'results') {
      this.updateParticles(dt);
      return;
    }

    if (this.phase === 'calibrating' || this.phase === 'countdown_ready' || this.phase === 'countdown_321') {
      this.stepGridIdle(dt);
      this.stepPowerUpFloat();
      this.updateParticles(dt);
      return;
    }

    // Active RACING phase
    if (this.hitstopTimer > 0) {
      this.hitstopTimer = Math.max(0, this.hitstopTimer - dt);
      this.stepPowerUpFloat();
      this.updateCameraFollow(dt);
      this.updateParticles(dt);
      return;
    }

    this.raceElapsedSec += dt;
    this.stepRacers(dt);
    this.stepProjectiles(dt);
    this.stepPowerUpFloat();
    this.updateCameraFollow(dt);
    this.updateParticles(dt);

    // Emit HUD snapshot at 8Hz to keep React decoupled from 60fps loop
    this.hudEmitAccum += dt;
    if (this.hudEmitAccum >= 0.125) {
      this.hudEmitAccum = 0;
      this.emitHud();
    }
  }

  private stepWelcomeShowcase(dt: number): void {
    const actor = this.showcaseGroup.children[0];
    const baseY = getTrackElevationAtZ(this.trackConfig, 13.2);
    if (actor) {
      actor.position.y = baseY + 0.26 + Math.sin(this.elapsedClockSec * 2.4) * 0.14;
      actor.rotation.y = Math.PI * 0.84 + Math.sin(this.elapsedClockSec * 0.65) * 0.28;
    }

    // Heroic wide 3/4 track framing with negative space on right for selector box & bottom for CTA row
    const swayX = Math.sin(this.elapsedClockSec * 0.45) * 0.55;
    _vCamTarget.set(-0.35 + swayX, baseY + 2.35, -7.8);
    _vLookTarget.set(0.25, baseY + 1.25, -14.5);
    const damp = 1 - Math.exp(-5 * dt);
    this.camera.position.lerp(_vCamTarget, damp);
    this.camera.lookAt(_vLookTarget);

    this.keyLight.position.set(14, baseY + 22, -4);
    this.keyLight.target.position.set(0, baseY, -14);
  }

  private stepGridIdle(dt: number): void {
    for (let i = 0; i < this.racers.length; i++) {
      const r = this.racers[i];
      const groundY = getTrackElevationAtZ(this.trackConfig, r.z);
      r.mesh.position.set(r.x, groundY + Math.sin(this.elapsedClockSec * 5 + i) * 0.05, -r.z);
    }
    this.updateCameraFollow(dt);
  }

  private stepPowerUpFloat(): void {
    if (!this.trackBundle) return;
    const playerZ = this.racers[0]?.z ?? 0;
    const t = this.elapsedClockSec * 2.8;
    for (const pu of this.trackBundle.powerups) {
      if (pu.collected || !pu.floatGroup) continue;
      const dz = pu.z - playerZ;
      if (dz < -20 || dz > 260) continue;
      pu.floatGroup.position.y = 1.25 + Math.sin(t + pu.z * 0.17) * 0.22;
    }
  }

  private stepRacers(dt: number): void {
    const player = this.racers[0];
    if (!player) return;

    for (const r of this.racers) {
      r.prevZ = r.z;

      if (r.boostTimer > 0) r.boostTimer = Math.max(0, r.boostTimer - dt);
      if (r.slowTimer > 0) r.slowTimer = Math.max(0, r.slowTimer - dt);
      if (r.hitInvulnTimer > 0) r.hitInvulnTimer = Math.max(0, r.hitInvulnTimer - dt);
      if (r.spinTimer > 0) r.spinTimer = Math.max(0, r.spinTimer - dt);
      if (r.jumpBufferTimer > 0) r.jumpBufferTimer = Math.max(0, r.jumpBufferTimer - dt);

      if (!r.isPlayer && !r.finished) {
        this.stepNpcDecision(r, player, dt);
      }

      // Compute target speed
      let targetSpeed = r.baseSpeed;
      if (r.finished) {
        targetSpeed = r.baseSpeed * 0.35;
      } else {
        if (!r.isPlayer) {
          // Gentle rubber-banding keeps 45s races dramatic & fair
          const gap = player.z - r.z;
          const rubber = Math.max(-0.08, Math.min(0.11, gap * 0.0022));
          targetSpeed *= 1 + rubber;
        }
        if (r.boostTimer > 0) targetSpeed *= 1.42;
        if (r.slowTimer > 0) targetSpeed *= 0.56;
      }

      const accel = r.boostTimer > 0 ? 7.5 : 4.2;
      r.speed += (targetSpeed - r.speed) * (1 - Math.exp(-accel * dt));

      // Forward progress
      r.z += r.speed * dt;

      // Narrow lane guard: automatically nudge racer out of closed construction lane
      if (!this.isTrial && isLaneClosedAtZ(this.trackConfig, r.lane, r.z)) {
        const safeLane = r.lane === 0 ? 1 : r.lane === 3 ? 2 : r.lane;
        if (safeLane !== r.lane) {
          r.lane = safeLane;
          r.slowTimer = Math.max(r.slowTimer, 0.55);
          if (r.isPlayer) this.cameraTrauma = Math.min(1, this.cameraTrauma + 0.22);
        }
      }

      // Smooth spring-damped lateral lane movement
      const targetX = getLaneCenterX(r.lane);
      const prevX = r.x;
      r.x += (targetX - r.x) * (1 - Math.exp(-13 * dt));
      const latVel = (r.x - prevX) / Math.max(dt, 0.001);

      // Jump trigger from input buffer
      if (r.grounded && r.jumpBufferTimer > 0) {
        r.vy = JUMP_VELOCITY;
        r.grounded = false;
        r.jumpBufferTimer = 0;
        r.squashX = 0.84;
        r.squashY = 1.2;
        if (r.isPlayer) {
          this.callbacks.onGameEvent('jump');
        }
        this.emitParticles(r.x, r.y + 0.15, -r.z, 6, 0x38bdf8);
      }

      // Vertical physics relative to curved hill elevation
      const groundY = getTrackElevationAtZ(this.trackConfig, r.z);
      if (!r.grounded) {
        r.vy -= GRAVITY * dt;
        r.y += r.vy * dt;
        if (r.y <= groundY) {
          r.y = groundY;
          r.vy = 0;
          r.grounded = true;
          r.squashX = 1.2;
          r.squashY = 0.8;
          this.emitParticles(r.x, groundY + 0.12, -r.z, 6, 0xe2e8f0);
        }
      } else {
        r.y = groundY;
      }

      // Damped squash-and-stretch recovery
      r.squashX += (1 - r.squashX) * (1 - Math.exp(-14 * dt));
      r.squashY += (1 - r.squashY) * (1 - Math.exp(-14 * dt));

      // Swept collision checks (ramps, powerups, obstacles, dropped mines)
      if (!r.finished && this.trackBundle) {
        this.checkRacerCollisions(r);
      }

      // Check finish line
      if (!r.finished && r.z >= this.trackConfig.lengthMeters) {
        r.finished = true;
        r.finishTimeSec = this.raceElapsedSec;
        if (r.isPlayer) {
          this.handlePlayerFinish();
        }
      }

      // Track player top speed
      if (r.isPlayer) {
        const kmh = Math.round(r.speed * 3.6);
        if (kmh > this.topSpeedKmh) this.topSpeedKmh = kmh;
        if (r.boostTimer > 0 && Math.random() < 0.55) {
          this.emitParticles(r.x, r.y + 0.35, -r.z + 1.2, 1, 0xff8a1f);
        }
      }

      // Soft anti-clipping nudge if two racers occupy the exact same Z/X spot
      for (const other of this.racers) {
        if (other === r || other.finished || r.finished) continue;
        const dx = r.x - other.x;
        const dz = r.z - other.z;
        if (Math.abs(dx) < 1.35 && Math.abs(dz) < 2.2) {
          const pushZ = dz >= 0 ? 0.35 : -0.35;
          r.z = Math.max(8, r.z + pushZ * dt * 8);
        }
      }

      // Sync mesh transform + banking tilt + spin recovery
      const hoverBob = r.grounded ? Math.sin(this.elapsedClockSec * 10 + r.z * 0.25) * 0.05 : 0;
      r.mesh.position.set(r.x, r.y + hoverBob, -r.z);
      r.mesh.scale.set(r.squashX, r.squashY, 1);
      const bankZ = Math.max(-0.28, Math.min(0.28, -latVel * 0.025));
      const pitchX = r.grounded ? 0 : Math.max(-0.35, Math.min(0.35, r.vy * 0.022));
      const spinY = r.spinTimer > 0 ? r.spinTimer * Math.PI * 5 : 0;
      r.mesh.rotation.set(pitchX, spinY, bankZ);

      // Adjust grounded shadow disc relative to height above track
      const heightAbove = Math.max(0, r.y - groundY);
      const shadowObj = r.mesh.getObjectByName('contact_shadow');
      if (shadowObj) {
        shadowObj.position.y = -heightAbove + 0.03;
        const sScale = Math.max(0.45, 1 - heightAbove * 0.14);
        shadowObj.scale.setScalar(sScale);
      }
    }

    // Track overtake / overtaken events for player
    if (!this.isTrial && !player.finished) {
      const ranked = computeRacerRankings(this.racers);
      const pEntry = ranked.find((x) => x.isPlayer);
      if (pEntry) {
        if (pEntry.rank < this.lastPlayerRank && this.raceElapsedSec > 2.5) {
          this.callbacks.onGameEvent('overtake');
        } else if (pEntry.rank > this.lastPlayerRank && this.raceElapsedSec > 2.5) {
          this.callbacks.onGameEvent('overtaken');
        }
        this.lastPlayerRank = pEntry.rank;
      }
    }
  }

  private checkRacerCollisions(r: RacerEntity): void {
    if (!this.trackBundle) return;
    const groundY = getTrackElevationAtZ(this.trackConfig, r.z);
    const heightAboveGround = r.y - groundY;

    // 1. Swept Chevron Turbo Ramps (never skipped at high speed!)
    for (const ramp of this.trackBundle.ramps) {
      if (Math.abs(getLaneCenterX(ramp.lane) - r.x) > 1.45) continue;
      if (
        r.grounded &&
        checkSweptIntervalOverlap(r.prevZ, r.z, ramp.z, ramp.length * 0.55)
      ) {
        r.vy = RAMP_VELOCITY;
        r.grounded = false;
        r.boostTimer = Math.max(r.boostTimer, 1.45);
        r.squashX = 0.82;
        r.squashY = 1.24;
        this.emitParticles(r.x, r.y + 0.4, -r.z, 14, 0x38bdf8);
        if (r.isPlayer) {
          this.cameraTrauma = Math.min(1, this.cameraTrauma + 0.2);
          this.callbacks.onGameEvent('ramp');
        }
      }
    }

    // 2. Swept Power-Up Pickups (active in both normal race and Trial!)
    for (const pu of this.trackBundle.powerups) {
      if (pu.collected) continue;
      if (Math.abs(getLaneCenterX(pu.lane) - r.x) > 1.55) continue;
      if (checkSweptIntervalOverlap(r.prevZ, r.z, pu.z, 1.9)) {
        pu.collected = true;
        pu.mesh.visible = false;
        r.heldPowerUp = pu.type;
        this.emitParticles(r.x, r.y + 1.0, -pu.z, 12, 0xfbbf24);
        if (r.isPlayer) {
          this.callbacks.onGameEvent('pickup', pu.type);
          this.emitHud();
        }
      }
    }

    // 3. Swept Obstacles & Dropped Bubble Mines (omitted in Trial!)
    if (this.isTrial || r.hitInvulnTimer > 0) return;

    const allHazards = this.droppedMines.length
      ? [...this.trackBundle.obstacles, ...this.droppedMines]
      : this.trackBundle.obstacles;

    for (const obs of allHazards) {
      if (obs.hit) continue;
      if (Math.abs(getLaneCenterX(obs.lane) - r.x) > 1.28) continue;
      if (!checkSweptIntervalOverlap(r.prevZ, r.z, obs.z, 1.35)) continue;

      // Jumping cleanly clears low & medium obstacles!
      const clearanceNeeded = obs.kind === 'barrier' ? 1.35 : 0.85;
      if (heightAboveGround >= clearanceNeeded) continue;

      obs.hit = true;
      obs.mesh.visible = false;
      r.slowTimer = Math.max(r.slowTimer, 1.35);
      r.hitInvulnTimer = 1.1;
      r.spinTimer = 0.42;
      r.speed *= 0.58;
      this.emitParticles(r.x, r.y + 0.8, -obs.z, 18, 0xef4444);

      if (r.isPlayer) {
        this.hitsTaken += 1;
        this.hitstopTimer = 0.045;
        this.cameraTrauma = Math.min(1, this.cameraTrauma + 0.55);
        this.callbacks.onGameEvent('collision', obs.kind);
      }
      break;
    }
  }

  private stepProjectiles(dt: number): void {
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const pr = this.projectiles[i];
      pr.prevZ = pr.z;
      pr.z += pr.speed * dt;
      pr.life -= dt;
      pr.mesh.position.set(
        getLaneCenterX(pr.lane),
        getTrackElevationAtZ(this.trackConfig, pr.z) + 0.95,
        -pr.z
      );

      let hitTarget = false;
      for (const r of this.racers) {
        if (r.id === pr.ownerId || r.finished) continue;
        if (Math.abs(getLaneCenterX(pr.lane) - r.x) > 1.45) continue;
        if (checkSweptIntervalOverlap(pr.prevZ, pr.z, r.z, 1.8)) {
          r.slowTimer = Math.max(r.slowTimer, 2.2);
          r.spinTimer = 0.4;
          r.speed *= 0.55;
          this.emitParticles(r.x, r.y + 0.9, -r.z, 16, 0xa3e635);
          if (r.isPlayer) {
            this.hitsTaken += 1;
            this.cameraTrauma = Math.min(1, this.cameraTrauma + 0.45);
            this.callbacks.onGameEvent('collision', 'glue_shot');
          }
          hitTarget = true;
          break;
        }
      }

      if (hitTarget || pr.life <= 0) {
        this.fxGroup.remove(pr.mesh);
        pr.mesh.geometry.dispose();
        (pr.mesh.material as THREE.Material).dispose();
        this.projectiles.splice(i, 1);
      }
    }
  }

  private stepNpcDecision(npc: RacerEntity, _player: RacerEntity, dt: number): void {
    npc.aiThinkTimer -= dt;
    if (npc.aiThinkTimer > 0) return;

    // 3 distinct NPC decision policies
    npc.aiThinkTimer = npc.personalityIndex === 0 ? 0.24 : npc.personalityIndex === 1 ? 0.32 : 0.42;

    if (!this.trackBundle) return;

    // Look ahead for danger in current lane
    const lookAhead = 28;
    const laneDanger = (lane: number): boolean => {
      if (isLaneClosedAtZ(this.trackConfig, lane, npc.z + 18)) return true;
      return this.trackBundle!.obstacles.some(
        (o) => !o.hit && o.lane === lane && o.z > npc.z + 2 && o.z < npc.z + lookAhead
      );
    };

    if (laneDanger(npc.lane)) {
      // Tactical NPC jumps over short obstacles sometimes; otherwise switches to safest adjacent lane
      if (npc.personalityIndex === 1 && npc.grounded && Math.random() < 0.35) {
        npc.jumpBufferTimer = 0.1;
      } else {
        const candidates = [npc.lane - 1, npc.lane + 1, 0, 1, 2, 3].filter(
          (l, idx, arr) => l >= 0 && l < LANE_COUNT && l !== npc.lane && arr.indexOf(l) === idx
        );
        const safe = candidates.find((l) => !laneDanger(l));
        if (safe !== undefined) {
          npc.lane = safe;
        } else if (npc.grounded) {
          npc.jumpBufferTimer = 0.1;
        }
      }
    } else if (npc.personalityIndex === 1) {
      // Tactical NPC hunts nearby ramps or power-ups
      const nearbyPu = this.trackBundle.powerups.find(
        (pu) => !pu.collected && pu.z > npc.z + 8 && pu.z < npc.z + 32 && Math.abs(pu.lane - npc.lane) === 1
      );
      if (nearbyPu && !laneDanger(nearbyPu.lane)) {
        npc.lane = nearbyPu.lane;
      }
    }

    // Use held powerup opportunistically
    if (npc.heldPowerUp && Math.random() < 0.35) {
      this.activateRacerPowerUp(npc);
    }
  }

  private handlePlayerFinish(): void {
    const player = this.racers[0];
    // Estimate finish times for unfinished NPCs smoothly based on remaining distance
    const standings: RacerStanding[] = computeRacerRankings(this.racers).map((r) => {
      const rem = Math.max(0, this.trackConfig.lengthMeters - r.z);
      const estTime = r.finished
        ? r.finishTimeSec
        : this.raceElapsedSec + rem / Math.max(18, r.baseSpeed);
      return {
        id: r.id,
        name: r.name,
        characterId: r.characterId,
        kartId: r.kartId,
        isPlayer: r.isPlayer,
        rank: r.rank,
        finishTimeSec: Number(estTime.toFixed(2)),
        finished: r.finished,
      };
    });

    const playerStanding = standings.find((s) => s.isPlayer)!;
    const victoryLines = this.persona.event_quips.victory;
    const victoryLine =
      playerStanding.rank === 1
        ? victoryLines[Math.floor(Math.random() * victoryLines.length)] || 'Number One!'
        : this.isTrial
          ? 'Trial run complete! Ready for the real showdown?'
          : `Finished #${playerStanding.rank}! Shake it off and slide back in!`;

    this.phase = 'results';
    this.emitParticles(player.x, player.y + 1.8, -player.z, 36, 0xfbbf24);
    if (playerStanding.rank === 1 || this.isTrial) {
      this.callbacks.onGameEvent('victory', victoryLine);
    }

    this.callbacks.onRaceFinish({
      isTrial: this.isTrial,
      trackId: this.trackConfig.id,
      trackName: this.trackConfig.name,
      personaId: this.persona.id,
      personaName: this.persona.race_name,
      characterId: this.playerCharId,
      kartId: this.playerKartId,
      playerRank: playerStanding.rank,
      finishTimeSec: Number(player.finishTimeSec.toFixed(2)),
      topSpeedKmh: this.topSpeedKmh,
      powerupsUsed: this.powerupsUsed,
      hitsTaken: this.hitsTaken,
      standings,
      victoryLine,
    });
  }

  private updateCameraFollow(dt: number): void {
    const p = this.racers[0];
    if (!p) return;

    const damp = 1 - Math.exp(-8.5 * dt);
    const groundY = getTrackElevationAtZ(this.trackConfig, p.z);
    const camY = Math.max(groundY + 4.0, p.y + 3.6);
    _vCamTarget.set(p.x * 0.72, camY, -p.z + 8.4);
    this.camera.position.lerp(_vCamTarget, damp);

    // Subtle decaying trauma shake
    if (this.cameraTrauma > 0) {
      this.cameraTrauma = Math.max(0, this.cameraTrauma - dt * 1.9);
      const shake = this.cameraTrauma * this.cameraTrauma;
      this.camera.position.x += (Math.random() - 0.5) * shake * 0.7;
      this.camera.position.y += (Math.random() - 0.5) * shake * 0.5;
    }

    // Dynamic FOV kick on speed boost
    const targetFov = p.boostTimer > 0 ? 74 : 62;
    if (Math.abs(this.currentFov - targetFov) > 0.1) {
      this.currentFov += (targetFov - this.currentFov) * (1 - Math.exp(-7 * dt));
      this.camera.fov = this.currentFov;
      this.camera.updateProjectionMatrix();
    }

    _vLookTarget.set(p.x * 0.55, groundY + 1.55, -p.z - 15);
    this.camera.lookAt(_vLookTarget);

    // Keep shadow frustum anchored tightly around player
    this.keyLight.position.set(p.x + 14, groundY + 26, -p.z + 14);
    this.keyLight.target.position.set(p.x, groundY, -p.z - 8);
  }

  private emitHud(): void {
    const player = this.racers[0];
    if (!player) return;

    const ranked = computeRacerRankings(this.racers);
    const playerRanked = ranked.find((r) => r.isPlayer);
    const len = Math.max(1, this.trackConfig.lengthMeters);

    this.callbacks.onHudUpdate({
      rank: playerRanked?.rank ?? 1,
      totalRacers: this.racers.length,
      speedKmh: Math.round(player.speed * 3.6),
      elapsedSec: this.raceElapsedSec,
      progress: Math.max(0, Math.min(1, player.z / len)),
      heldPowerUp: player.heldPowerUp,
      activeBoostSec: player.boostTimer,
      glueSlowSec: player.slowTimer,
      dots: ranked.map((r) => ({
        id: r.id,
        name: r.name,
        isPlayer: r.isPlayer,
        progress: Math.max(0, Math.min(1, r.z / len)),
        rank: r.rank,
      })),
      isTrial: this.isTrial,
      commentaryText: this.commentaryText,
      commentarySpeaker: this.commentarySpeaker,
    });
  }

  // ---- RENDER LOOP (GPU rAF + Software WebGL afterDraw pacing) ----

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (!gl || typeof gl.fenceSync !== 'function') {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (!this.running) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private tick = (): void => {
    if (!this.running) return;
    const now = performance.now();
    const rawDt = this.lastTimeMs ? (now - this.lastTimeMs) / 1000 : 1 / 60;
    this.lastTimeMs = now;

    this.stepSimulation(rawDt);
    this.renderer.render(this.scene, this.camera);

    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  private startLoop(): void {
    if (this.running) return;
    this.running = true;
    this.lastTimeMs = performance.now();
    if (this.isSoftwareGl) {
      this.tick();
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  }

  private stopLoop(): void {
    this.running = false;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
  }

  private handleResize(): void {
    const w = Math.max(1, this.container.clientWidth || window.innerWidth);
    const h = Math.max(1, this.container.clientHeight || window.innerHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
    this.renderer.render(this.scene, this.camera);
  }

  public dispose(): void {
    this.stopLoop();
    this.resizeObserver.disconnect();
    this.renderer.domElement.removeEventListener('webglcontextlost', this.contextLostHandler);
    this.renderer.domElement.removeEventListener('webglcontextrestored', this.contextRestoredHandler);

    this.clearDynamicEntities();
    if (this.trackBundle) {
      this.trackBundle.dispose();
      this.trackBundle = null;
    }
    this.particleMesh.geometry.dispose();
    (this.particleMesh.material as THREE.Material).dispose();
    this.assets.dispose();
    this.envRenderTarget.dispose();
    this.renderer.dispose();

    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
