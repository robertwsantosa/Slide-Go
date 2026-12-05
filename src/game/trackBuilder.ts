import * as THREE from 'three';
import type { ObstacleKind, PowerUpType, TrackConfig } from './types';
import { getLaneCenterX, getTrackElevationAtZ, LANE_COUNT, LANE_WIDTH } from './rules';
import { SharedAssetLibrary } from './models';

export interface ActiveObstacleMesh {
  id: string;
  kind: ObstacleKind;
  lane: number;
  z: number;
  hit: boolean;
  mesh: THREE.Object3D;
}

export interface ActiveRampMesh {
  id: string;
  lane: number;
  z: number;
  length: number;
  mesh: THREE.Object3D;
}

export interface ActivePowerUpMesh {
  id: string;
  type: PowerUpType;
  lane: number;
  z: number;
  collected: boolean;
  mesh: THREE.Object3D;
  floatGroup: THREE.Object3D | null;
}

export interface BuiltTrackBundle {
  root: THREE.Group;
  obstacles: ActiveObstacleMesh[];
  ramps: ActiveRampMesh[];
  powerups: ActivePowerUpMesh[];
  dispose: () => void;
}

function makeRoadTexture(track: TrackConfig, maxAnisotropy: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d')!;

  ctx.fillStyle = track.palette.roadBase;
  ctx.fillRect(0, 0, 512, 512);

  // Subtle wet-asphalt reflection sheen bands (warm orange left, cool cyan/violet right)
  const sheen = ctx.createLinearGradient(0, 0, 512, 0);
  sheen.addColorStop(0, 'rgba(255,122,26,0.18)');
  sheen.addColorStop(0.22, 'rgba(255,138,31,0.06)');
  sheen.addColorStop(0.5, 'rgba(15,23,42,0.12)');
  sheen.addColorStop(0.78, 'rgba(168,85,247,0.08)');
  sheen.addColorStop(1, 'rgba(56,189,248,0.20)');
  ctx.fillStyle = sheen;
  ctx.fillRect(0, 0, 512, 512);

  // Micro asphalt grain
  ctx.fillStyle = 'rgba(255,255,255,0.025)';
  for (let i = 0; i < 650; i++) {
    const x = (i * 73) % 512;
    const y = (i * 137) % 512;
    ctx.fillRect(x, y, 2, 6);
  }

  // Outer edge solid neon strips
  ctx.fillStyle = track.palette.railPrimary;
  ctx.fillRect(8, 0, 12, 512);
  ctx.fillStyle = track.palette.railSecondary;
  ctx.fillRect(492, 0, 12, 512);

  // 3 internal lane dividers (4 equal lanes)
  ctx.fillStyle = track.palette.roadLaneLine;
  for (let laneDiv = 1; laneDiv < LANE_COUNT; laneDiv++) {
    const x = Math.round((laneDiv / LANE_COUNT) * 512) - 4;
    for (let y = 16; y < 512; y += 96) {
      ctx.fillRect(x, y, 8, 52);
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, Math.round(track.lengthMeters / 16));
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function makeBuildingFacadeTexture(track: TrackConfig, maxAnisotropy: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 512;
  const ctx = c.getContext('2d')!;

  ctx.fillStyle = track.palette.buildingBase;
  ctx.fillRect(0, 0, 256, 512);

  // Lit window grid
  for (let row = 0; row < 16; row++) {
    for (let col = 0; col < 6; col++) {
      const lit = ((row * 7 + col * 13) % 5) !== 0;
      if (!lit) continue;
      const isWarm = (row + col) % 3 !== 0;
      ctx.fillStyle = isWarm ? track.palette.buildingWindow : track.palette.railSecondary;
      ctx.globalAlpha = 0.28 + ((row * 3 + col) % 4) * 0.16;
      ctx.fillRect(14 + col * 39, 14 + row * 31, 24, 16);
    }
  }
  ctx.globalAlpha = 1;

  // Vertical neon signage stripe
  ctx.fillStyle = track.palette.accentWarm;
  ctx.fillRect(4, 30, 6, 440);
  ctx.fillStyle = track.palette.accentCool;
  ctx.fillRect(246, 80, 6, 360);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

/**
 * Builds an entire 4-lane track with hills/dips, instanced Neon Future skyline/lanterns/arches,
 * and shared-asset obstacles/ramps/powerups. Returns an explicit dispose() for zero GPU leaks.
 */
export function buildTrackBundle(
  track: TrackConfig,
  assets: SharedAssetLibrary,
  maxAnisotropy: number,
  options: { isTrial: boolean }
): BuiltTrackBundle {
  const root = new THREE.Group();
  root.name = `track_${track.id}`;

  const localGeos: THREE.BufferGeometry[] = [];
  const localMats: THREE.Material[] = [];
  const localTex: THREE.Texture[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    localGeos.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    localMats.push(m);
    return m;
  };

  // 1. Continuous elevated 4-lane road ribbon (extends from z = -40 to lengthMeters + 120)
  const roadWidth = LANE_COUNT * LANE_WIDTH + 0.8; // 12.8m
  const zStart = -40;
  const zEnd = track.lengthMeters + 120;
  const stepZ = 6;
  const rows = Math.ceil((zEnd - zStart) / stepZ);

  const positions = new Float32Array((rows + 1) * 2 * 3);
  const uvs = new Float32Array((rows + 1) * 2 * 2);
  const indices: number[] = [];

  for (let i = 0; i <= rows; i++) {
    const z = zStart + i * stepZ;
    const y = getTrackElevationAtZ(track, z);
    const v = (z - zStart) / (zEnd - zStart);

    // Note: Track runs forward along -Z in Three.js world space (worldZ = -trackZ)
    const worldZ = -z;
    const pIdx = i * 6;
    positions[pIdx + 0] = -roadWidth * 0.5;
    positions[pIdx + 1] = y;
    positions[pIdx + 2] = worldZ;

    positions[pIdx + 3] = roadWidth * 0.5;
    positions[pIdx + 4] = y;
    positions[pIdx + 5] = worldZ;

    const uIdx = i * 4;
    uvs[uIdx + 0] = 0;
    uvs[uIdx + 1] = v;
    uvs[uIdx + 2] = 1;
    uvs[uIdx + 3] = v;

    if (i < rows) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      indices.push(a, b, c, b, d, c);
    }
  }

  const roadGeo = trackGeo(new THREE.BufferGeometry());
  roadGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  roadGeo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  roadGeo.setIndex(indices);
  roadGeo.computeVertexNormals();

  const roadTex = makeRoadTexture(track, maxAnisotropy);
  localTex.push(roadTex);
  const roadMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x8f9db8,
      map: roadTex,
      roughness: 0.48,
      metalness: 0.14,
      envMapIntensity: 0.45,
    })
  );
  const roadMesh = new THREE.Mesh(roadGeo, roadMat);
  roadMesh.receiveShadow = true;
  root.add(roadMesh);

  // Under-deck dark road bed so elevated hills feel solid (not paper-thin)
  const bedPositions = positions.slice();
  for (let i = 0; i < bedPositions.length; i += 3) {
    bedPositions[i + 1] -= 0.7;
  }
  const bedGeo = trackGeo(new THREE.BufferGeometry());
  bedGeo.setAttribute('position', new THREE.BufferAttribute(bedPositions, 3));
  bedGeo.setIndex(indices);
  bedGeo.computeVertexNormals();
  const bedMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x090d16, roughness: 0.9, side: THREE.DoubleSide })
  );
  root.add(new THREE.Mesh(bedGeo, bedMat));

  // Ground horizon apron outside road so scene never floats in an empty void
  const apronGeo = trackGeo(new THREE.PlaneGeometry(240, track.lengthMeters + 360));
  const apronMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: track.palette.fogColor,
      roughness: 0.92,
      metalness: 0.05,
    })
  );
  const apron = new THREE.Mesh(apronGeo, apronMat);
  apron.rotation.x = -Math.PI * 0.5;
  apron.position.set(0, -4.5, -track.lengthMeters * 0.5);
  root.add(apron);

  // 2. Instanced Side Neon Guardrails (1 draw call per side!)
  const railPostCount = Math.floor(track.lengthMeters / 16) + 2;
  const railBarGeo = trackGeo(new THREE.BoxGeometry(0.28, 0.45, 15.6));
  const railLeftMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: track.palette.railPrimary,
      emissive: track.palette.railPrimary,
      emissiveIntensity: 0.85,
      roughness: 0.3,
    })
  );
  const railRightMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: track.palette.railSecondary,
      emissive: track.palette.railSecondary,
      emissiveIntensity: 0.85,
      roughness: 0.3,
    })
  );
  const leftRails = new THREE.InstancedMesh(railBarGeo, railLeftMat, railPostCount);
  const rightRails = new THREE.InstancedMesh(railBarGeo, railRightMat, railPostCount);
  const dummy = new THREE.Object3D();

  for (let i = 0; i < railPostCount; i++) {
    const z = -20 + i * 16;
    const y0 = getTrackElevationAtZ(track, z - 8);
    const y1 = getTrackElevationAtZ(track, z + 8);
    const ym = (y0 + y1) * 0.5;
    const slopePitch = Math.atan2(y1 - y0, 16);

    dummy.position.set(-roadWidth * 0.5 - 0.25, ym + 0.42, -z);
    dummy.rotation.set(slopePitch, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    leftRails.setMatrixAt(i, dummy.matrix);

    dummy.position.set(roadWidth * 0.5 + 0.25, ym + 0.42, -z);
    dummy.updateMatrix();
    rightRails.setMatrixAt(i, dummy.matrix);
  }
  leftRails.instanceMatrix.needsUpdate = true;
  rightRails.instanceMatrix.needsUpdate = true;
  leftRails.computeBoundingSphere();
  rightRails.computeBoundingSphere();
  root.add(leftRails, rightRails);

  // 3. Instanced Neon City Skyline Buildings (1 draw call for ~150 architectural towers!)
  const bldgPerSide = 74;
  const bldgCount = bldgPerSide * 2;
  const bldgGeo = trackGeo(new THREE.BoxGeometry(1, 1, 1));
  const bldgTex = makeBuildingFacadeTexture(track, maxAnisotropy);
  localTex.push(bldgTex);
  const bldgMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: bldgTex,
      roughness: 0.65,
      metalness: 0.2,
    })
  );
  const buildings = new THREE.InstancedMesh(bldgGeo, bldgMat, bldgCount);
  const tintColor = new THREE.Color();

  for (let i = 0; i < bldgPerSide; i++) {
    const z = -25 + i * ((track.lengthMeters + 140) / bldgPerSide);
    const groundY = getTrackElevationAtZ(track, z);

    for (let side = 0; side < 2; side++) {
      const idx = i * 2 + side;
      const sx = side === 0 ? -1 : 1;
      const hash = ((i * 37 + side * 91) % 100) / 100;
      const w = 6 + hash * 7;
      const h = 14 + ((i * 53 + side * 29) % 24);
      const d = 10 + hash * 8;
      const xOffset = roadWidth * 0.5 + 5.2 + w * 0.5 + (i % 3) * 1.4;

      dummy.position.set(sx * xOffset, groundY - 3.5 + h * 0.5, -z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(w, h, d);
      dummy.updateMatrix();
      buildings.setMatrixAt(idx, dummy.matrix);

      tintColor.set(side === 0 ? '#ffffff' : '#e2e8f0');
      buildings.setColorAt(idx, tintColor);
    }
  }
  buildings.instanceMatrix.needsUpdate = true;
  if (buildings.instanceColor) buildings.instanceColor.needsUpdate = true;
  buildings.computeBoundingSphere();
  root.add(buildings);

  // 4. Instanced Glowing Lanterns & Overhead Neon Arches (2 draw calls total!)
  const archCount = Math.floor(track.lengthMeters / 95);
  const archGeo = trackGeo(new THREE.TorusGeometry(roadWidth * 0.54, 0.24, 8, 20, Math.PI));
  const archMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: track.palette.accentWarm,
      emissive: track.palette.accentWarm,
      emissiveIntensity: 0.95,
      roughness: 0.25,
    })
  );
  const arches = new THREE.InstancedMesh(archGeo, archMat, archCount);
  for (let i = 0; i < archCount; i++) {
    const z = 75 + i * 95;
    const y = getTrackElevationAtZ(track, z);
    dummy.position.set(0, y + 0.2, -z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1.05, 1);
    dummy.updateMatrix();
    arches.setMatrixAt(i, dummy.matrix);
  }
  arches.instanceMatrix.needsUpdate = true;
  arches.computeBoundingSphere();
  root.add(arches);

  const lanternCount = Math.floor(track.lengthMeters / 36) * 2;
  const lanternGeo = trackGeo(new THREE.SphereGeometry(0.62, 10, 8));
  const lanternMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: track.palette.lanternColor,
      emissive: track.palette.lanternColor,
      emissiveIntensity: 1.25,
      roughness: 0.3,
    })
  );
  const lanterns = new THREE.InstancedMesh(lanternGeo, lanternMat, lanternCount);
  for (let i = 0; i < lanternCount; i++) {
    const pairIdx = Math.floor(i / 2);
    const sx = i % 2 === 0 ? -1 : 1;
    const z = 18 + pairIdx * 36;
    const y = getTrackElevationAtZ(track, z);
    dummy.position.set(sx * (roadWidth * 0.5 + 1.6), y + 4.4 + (pairIdx % 2) * 0.7, -z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(0.85, 1.15, 0.85);
    dummy.updateMatrix();
    lanterns.setMatrixAt(i, dummy.matrix);
  }
  lanterns.instanceMatrix.needsUpdate = true;
  lanterns.computeBoundingSphere();
  root.add(lanterns);

  // 5. Start & Finish Gantry Arches
  const buildGantry = (zPos: number, glowHex: string) => {
    const g = new THREE.Group();
    const y = getTrackElevationAtZ(track, zPos);
    const postMat = trackMat(
      new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.35, metalness: 0.65 })
    );
    const neonMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: glowHex,
        emissive: glowHex,
        emissiveIntensity: 1.1,
        roughness: 0.25,
      })
    );
    for (const sx of [-1, 1]) {
      const post = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.75, 7.6, 0.75)), postMat);
      post.position.set(sx * (roadWidth * 0.5 + 0.5), y + 3.8, -zPos);
      g.add(post);
    }
    const banner = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(roadWidth + 1.6, 1.5, 0.45)),
      trackMat(
        new THREE.MeshStandardMaterial({
          color: 0xffffff,
          map: assets.checkBannerTex,
          roughness: 0.35,
        })
      )
    );
    banner.position.set(0, y + 6.9, -zPos);
    g.add(banner);

    const trim = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(roadWidth + 1.8, 0.24, 0.55)), neonMat);
    trim.position.set(0, y + 6.05, -zPos);
    g.add(trim);
    return g;
  };

  root.add(buildGantry(8, track.palette.railSecondary));
  root.add(buildGantry(track.lengthMeters, track.palette.railPrimary));

  // 6. Narrow-lane construction pylons (visual cues where a lane is closed in normal race)
  if (!options.isTrial) {
    const narrowBlocks: Array<{ x: number; y: number; z: number }> = [];
    for (const seg of track.segments) {
      for (const lane of seg.narrowLanes) {
        for (let z = seg.startZ + 16; z < seg.endZ - 14; z += 18) {
          narrowBlocks.push({
            x: getLaneCenterX(lane),
            y: getTrackElevationAtZ(track, z),
            z,
          });
        }
      }
    }
    if (narrowBlocks.length > 0) {
      const nbGeo = trackGeo(new THREE.BoxGeometry(2.55, 1.15, 2.1));
      const nbMat = trackMat(
        new THREE.MeshStandardMaterial({
          color: 0xf59e0b,
          emissive: 0xb45309,
          emissiveIntensity: 0.35,
          roughness: 0.45,
        })
      );
      const nbInst = new THREE.InstancedMesh(nbGeo, nbMat, narrowBlocks.length);
      narrowBlocks.forEach((b, i) => {
        dummy.position.set(b.x, b.y + 0.58, -b.z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        nbInst.setMatrixAt(i, dummy.matrix);
      });
      nbInst.instanceMatrix.needsUpdate = true;
      nbInst.computeBoundingSphere();
      root.add(nbInst);
    }
  }

  // 7. Reusable Obstacle Instances (omitted in Trial Mode!)
  const obstacles: ActiveObstacleMesh[] = [];
  if (!options.isTrial) {
    const obstacleTemplates = new Map<ObstacleKind, THREE.Group>();
    const getObsTemplate = (kind: ObstacleKind) => {
      let tpl = obstacleTemplates.get(kind);
      if (!tpl) {
        tpl = assets.buildObstacleTemplate(kind);
        obstacleTemplates.set(kind, tpl);
      }
      return tpl;
    };

    for (const hz of track.hazards) {
      const clone = getObsTemplate(hz.kind).clone(true);
      const y = getTrackElevationAtZ(track, hz.z);
      clone.position.set(getLaneCenterX(hz.lane), y, -hz.z);
      root.add(clone);
      obstacles.push({
        id: hz.id,
        kind: hz.kind,
        lane: hz.lane,
        z: hz.z,
        hit: false,
        mesh: clone,
      });
    }
  }

  // 8. Reusable Chevron Turbo Ramps (kept active in both normal race and Trial!)
  const ramps: ActiveRampMesh[] = [];
  const rampTemplate = assets.buildRampTemplate(12);
  for (const r of track.ramps) {
    const clone = rampTemplate.clone(true);
    const y = getTrackElevationAtZ(track, r.z);
    clone.position.set(getLaneCenterX(r.lane), y, -r.z);
    root.add(clone);
    ramps.push({
      id: r.id,
      lane: r.lane,
      z: r.z,
      length: r.length,
      mesh: clone,
    });
  }

  // 9. Reusable Power-Up Pickups (ALWAYS active in both normal race and Trial!)
  const powerups: ActivePowerUpMesh[] = [];
  const puTemplates = new Map<PowerUpType, THREE.Group>();
  const getPuTemplate = (type: PowerUpType) => {
    let tpl = puTemplates.get(type);
    if (!tpl) {
      tpl = assets.buildPowerUpTemplate(type);
      puTemplates.set(type, tpl);
    }
    return tpl;
  };

  for (const pu of track.powerups) {
    const clone = getPuTemplate(pu.type).clone(true);
    const y = getTrackElevationAtZ(track, pu.z);
    clone.position.set(getLaneCenterX(pu.lane), y, -pu.z);
    root.add(clone);
    powerups.push({
      id: pu.id,
      type: pu.type,
      lane: pu.lane,
      z: pu.z,
      collected: false,
      mesh: clone,
      floatGroup: clone.getObjectByName('float_orb') ?? null,
    });
  }

  return {
    root,
    obstacles,
    ramps,
    powerups,
    dispose: () => {
      root.clear();
      localGeos.forEach((g) => g.dispose());
      localMats.forEach((m) => m.dispose());
      localTex.forEach((t) => t.dispose());
    },
  };
}
