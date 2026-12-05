import * as THREE from 'three';
import type { ObstacleKind, PowerUpType, TrackConfig } from './types';
import { SharedAssetLibrary } from './models';
import { getLaneCenterX, getTrackElevationAtZ, LANE_COUNT, LANE_WIDTH } from './rules';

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

function hexToRgba(hex: string, alpha: number): string {
  const c = new THREE.Color(hex);
  const r = Math.round(c.r * 255);
  const g = Math.round(c.g * 255);
  const b = Math.round(c.b * 255);
  return `rgba(${r},${g},${b},${alpha})`;
}

function makeRoadTexture(track: TrackConfig, maxAnisotropy: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d')!;
  const style = track.environmentStyle;

  ctx.fillStyle = track.palette.roadBase;
  ctx.fillRect(0, 0, 512, 512);

  if (style === 'neon_alley') {
    // Preserve exact original Neon Future wet-asphalt reflection sheen
    const sheen = ctx.createLinearGradient(0, 0, 512, 0);
    sheen.addColorStop(0, 'rgba(255,122,26,0.18)');
    sheen.addColorStop(0.22, 'rgba(255,138,31,0.06)');
    sheen.addColorStop(0.5, 'rgba(15,23,42,0.12)');
    sheen.addColorStop(0.78, 'rgba(168,85,247,0.08)');
    sheen.addColorStop(1, 'rgba(56,189,248,0.20)');
    ctx.fillStyle = sheen;
    ctx.fillRect(0, 0, 512, 512);
  } else if (style === 'tropical_future') {
    // Soft sun-dappled tropical parkway shoulders & gentle warm center highlight
    const sheen = ctx.createLinearGradient(0, 0, 512, 0);
    sheen.addColorStop(0, hexToRgba(track.palette.railPrimary, 0.24));
    sheen.addColorStop(0.18, 'rgba(255,255,255,0.05)');
    sheen.addColorStop(0.5, 'rgba(254,249,195,0.10)');
    sheen.addColorStop(0.82, 'rgba(255,255,255,0.05)');
    sheen.addColorStop(1, hexToRgba(track.palette.railSecondary, 0.24));
    ctx.fillStyle = sheen;
    ctx.fillRect(0, 0, 512, 512);

    // Subtle stone/parkway transverse paver seams
    ctx.fillStyle = 'rgba(255,255,255,0.05)';
    for (let y = 0; y < 512; y += 64) {
      ctx.fillRect(20, y, 472, 2);
    }
  } else if (style === 'retro_arcade') {
    // Synthwave glowing horizontal beat grid
    const sheen = ctx.createLinearGradient(0, 0, 512, 0);
    sheen.addColorStop(0, hexToRgba(track.palette.railPrimary, 0.26));
    sheen.addColorStop(0.5, 'rgba(0,0,0,0.08)');
    sheen.addColorStop(1, hexToRgba(track.palette.railSecondary, 0.26));
    ctx.fillStyle = sheen;
    ctx.fillRect(0, 0, 512, 512);

    ctx.fillStyle = hexToRgba(track.palette.accentCool, 0.28);
    for (let y = 0; y < 512; y += 64) {
      ctx.fillRect(16, y, 480, 4);
    }
  } else {
    // Palette-matched edge reflections for sunset_boulevard & cyber_highway
    const sheen = ctx.createLinearGradient(0, 0, 512, 0);
    sheen.addColorStop(0, hexToRgba(track.palette.railPrimary, 0.22));
    sheen.addColorStop(0.25, hexToRgba(track.palette.accentWarm, 0.06));
    sheen.addColorStop(0.5, 'rgba(255,255,255,0.04)');
    sheen.addColorStop(0.75, hexToRgba(track.palette.accentCool, 0.06));
    sheen.addColorStop(1, hexToRgba(track.palette.railSecondary, 0.22));
    ctx.fillStyle = sheen;
    ctx.fillRect(0, 0, 512, 512);
  }

  // Micro asphalt grain
  ctx.fillStyle = 'rgba(255,255,255,0.025)';
  for (let i = 0; i < 650; i++) {
    const x = (i * 73) % 512;
    const y = (i * 137) % 512;
    ctx.fillRect(x, y, 2, 6);
  }

  // Outer edge solid curb/neon strips
  ctx.fillStyle = track.palette.railPrimary;
  ctx.fillRect(8, 0, 14, 512);
  ctx.fillStyle = track.palette.railSecondary;
  ctx.fillRect(490, 0, 14, 512);

  // 3 internal lane dividers (4 equal lanes)
  ctx.fillStyle = track.palette.roadLaneLine;
  for (let laneDiv = 1; laneDiv < LANE_COUNT; laneDiv++) {
    const x = Math.round((laneDiv / LANE_COUNT) * 512) - 4;
    if (style === 'cyber_highway') {
      for (let y = 12; y < 512; y += 64) {
        ctx.fillRect(x - 3, y, 3, 36);
        ctx.fillRect(x + 4, y, 3, 36);
      }
    } else {
      for (let y = 16; y < 512; y += 96) {
        ctx.fillRect(x, y, 8, 52);
      }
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
  const style = track.environmentStyle;

  ctx.fillStyle = track.palette.buildingBase;
  ctx.fillRect(0, 0, 256, 512);

  if (style === 'tropical_future') {
    // Warm heritage shophouse facade with arched windows & cheerful pastel trim
    ctx.fillStyle = '#fef3c7';
    ctx.fillRect(0, 0, 256, 512);
    // Lower wainscoting band
    ctx.fillStyle = track.palette.buildingBase;
    ctx.fillRect(0, 390, 256, 122);
    // Horizontal cornice bands
    ctx.fillStyle = track.palette.accentWarm;
    ctx.fillRect(0, 18, 256, 16);
    ctx.fillRect(0, 240, 256, 12);
    // Heritage shuttered arched windows
    for (const wy of [80, 290]) {
      for (let col = 0; col < 3; col++) {
        const wx = 26 + col * 76;
        ctx.fillStyle = track.palette.railSecondary;
        ctx.fillRect(wx - 6, wy, 64, 96);
        ctx.fillStyle = track.palette.buildingWindow;
        ctx.fillRect(wx + 4, wy + 12, 44, 74);
        ctx.fillStyle = '#fef9c3';
        ctx.beginPath();
        ctx.arc(wx + 26, wy + 12, 22, Math.PI, 0);
        ctx.fill();
      }
    }
  } else if (style === 'sunset_boulevard') {
    // Art-Deco coastal villa horizontal sunlit ribbons
    for (let row = 0; row < 10; row++) {
      ctx.fillStyle = row % 2 === 0 ? track.palette.buildingWindow : track.palette.accentWarm;
      ctx.globalAlpha = row % 2 === 0 ? 0.55 : 0.24;
      ctx.fillRect(16, 22 + row * 48, 224, 20);
    }
    ctx.globalAlpha = 1;
    ctx.fillStyle = track.palette.railPrimary;
    ctx.fillRect(0, 0, 256, 14);
  } else if (style === 'retro_arcade') {
    // Bold horizontal synthwave scanlines & glowing pixel squares
    ctx.strokeStyle = track.palette.accentCool;
    ctx.lineWidth = 4;
    for (let y = 24; y < 512; y += 36) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(256, y);
      ctx.stroke();
    }
    for (let x = 32; x < 256; x += 64) {
      ctx.strokeStyle = track.palette.railPrimary;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, 512);
      ctx.stroke();
    }
  } else {
    // Classic Neon Alley / Cyber Highway lit window grid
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
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

/**
 * Lightly tint non-textured accent meshes on cloned obstacle/ramp templates for custom tracks
 * while keeping shared materials & Neon Future completely untouched.
 */
function tintTemplateAccents(
  tpl: THREE.Group,
  primaryHex: string,
  secondaryHex: string,
  trackMat: <T extends THREE.Material>(m: T) => T,
  kind: ObstacleKind
): void {
  if (kind === 'bubble_mine' || kind === 'kopi_spill' || kind === 'durian_bin') {
    // Keep iron spiky floor bomb, kopi puddle, and durian bin iconic & unmistakable!
    return;
  }
  const primary = new THREE.Color(primaryHex);
  const secondary = new THREE.Color(secondaryHex);
  let meshIndex = 0;
  tpl.traverse((child) => {
    if (!(child instanceof THREE.Mesh)) return;
    const mat = child.material;
    if (!(mat instanceof THREE.MeshStandardMaterial) || mat.map) return;
    // Only tint colored safety accents (skip pure white stripes or very dark charcoal bases)
    const hsl = { h: 0, s: 0, l: 0 };
    mat.color.getHSL(hsl);
    if (hsl.s < 0.25) return;
    const cloned = trackMat(mat.clone());
    cloned.color.lerp(meshIndex % 2 === 0 ? primary : secondary, 0.55);
    if (cloned.emissiveIntensity > 0) {
      cloned.emissive.lerp(meshIndex % 2 === 0 ? primary : secondary, 0.5);
    }
    child.material = cloned;
    meshIndex++;
  });
}

/**
 * Builds an entire 4-lane track with hills/dips, style-specific instanced scenery
 * (only ~5-8 draw calls total for peak performance!), and shared-asset obstacles/ramps/powerups.
 * Returns an explicit dispose() for zero GPU memory leaks.
 */
export function buildTrackBundle(
  track: TrackConfig,
  assets: SharedAssetLibrary,
  maxAnisotropy: number,
  options: { isTrial: boolean }
): BuiltTrackBundle {
  const root = new THREE.Group();
  root.name = `track_${track.id}`;
  const style = track.environmentStyle;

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
      // Keep Neon Future exact tint; let custom themed roads show their true generated palette!
      color: style === 'neon_alley' ? 0x8f9db8 : 0xffffff,
      map: roadTex,
      roughness: style === 'tropical_future' ? 0.68 : 0.48,
      metalness: style === 'tropical_future' ? 0.05 : 0.14,
      envMapIntensity: style === 'tropical_future' ? 0.3 : 0.45,
    })
  );
  const roadMesh = new THREE.Mesh(roadGeo, roadMat);
  roadMesh.receiveShadow = true;
  root.add(roadMesh);

  // Under-deck road bed so elevated hills feel solid (not paper-thin)
  const bedPositions = positions.slice();
  for (let i = 0; i < bedPositions.length; i += 3) {
    bedPositions[i + 1] -= 0.7;
  }
  const bedGeo = trackGeo(new THREE.BufferGeometry());
  bedGeo.setAttribute('position', new THREE.BufferAttribute(bedPositions, 3));
  bedGeo.setIndex(indices);
  bedGeo.computeVertexNormals();
  const bedColor =
    style === 'tropical_future'
      ? 0x5c3d24
      : style === 'sunset_boulevard'
        ? 0x452b3b
        : 0x090d16;
  const bedMat = trackMat(
    new THREE.MeshStandardMaterial({ color: bedColor, roughness: 0.9, side: THREE.DoubleSide })
  );
  root.add(new THREE.Mesh(bedGeo, bedMat));

  // Ground horizon apron outside road so scene never floats in an empty void
  const apronGeo = trackGeo(new THREE.PlaneGeometry(260, track.lengthMeters + 360));
  const apronColor =
    style === 'tropical_future'
      ? '#1f6e3a'
      : style === 'sunset_boulevard'
        ? '#3b2438'
        : track.palette.fogColor;
  const apronMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: apronColor,
      roughness: 0.94,
      metalness: 0.04,
    })
  );
  const apron = new THREE.Mesh(apronGeo, apronMat);
  apron.rotation.x = -Math.PI * 0.5;
  apron.position.set(0, -4.2, -track.lengthMeters * 0.5);
  root.add(apron);

  // 2. Instanced Side Guardrails (1 draw call per side!)
  const railPostCount = Math.floor(track.lengthMeters / 16) + 2;
  const railBarGeo = trackGeo(
    style === 'tropical_future'
      ? new THREE.BoxGeometry(0.36, 0.52, 15.6)
      : new THREE.BoxGeometry(0.28, 0.45, 15.6)
  );
  const railEmissive = style === 'tropical_future' ? 0.35 : 0.85;
  const railLeftMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: track.palette.railPrimary,
      emissive: track.palette.railPrimary,
      emissiveIntensity: railEmissive,
      roughness: style === 'tropical_future' ? 0.55 : 0.3,
    })
  );
  const railRightMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: track.palette.railSecondary,
      emissive: track.palette.railSecondary,
      emissiveIntensity: railEmissive,
      roughness: style === 'tropical_future' ? 0.55 : 0.3,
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

  const tintColor = new THREE.Color();

  // 3 & 4. Style-Specific Instanced Environment Scenery (tiny draw-call budget!)
  if (style === 'tropical_future') {
    // A. Lush Tropical Leafy Trees flanking both sides (2 draw calls total: trunks + multi-cluster canopies!)
    const treePairs = 62;
    const trunkGeo = trackGeo(new THREE.CylinderGeometry(0.32, 0.58, 1, 7));
    const trunkMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x7c4a21, roughness: 0.9 }));
    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, treePairs * 2);

    const canopyGeo = trackGeo(new THREE.DodecahedronGeometry(1, 0));
    const canopyMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.78 }));
    const canopies = new THREE.InstancedMesh(canopyGeo, canopyMat, treePairs * 2 * 3);
    const leafShades = ['#15803d', '#166534', '#22c55e', '#14532d', '#4d7c0f'];

    for (let i = 0; i < treePairs; i++) {
      const z = -16 + i * ((track.lengthMeters + 120) / treePairs);
      const gy = getTrackElevationAtZ(track, z);
      for (let side = 0; side < 2; side++) {
        const tIdx = i * 2 + side;
        const sx = side === 0 ? -1 : 1;
        const h = 5.5 + ((i * 29 + side * 17) % 5);
        const xOff = roadWidth * 0.5 + 3.4 + ((i * 13 + side * 7) % 4) * 1.15;

        dummy.position.set(sx * xOff, gy - 1.5 + h * 0.5, -z);
        dummy.rotation.set(0, (i * 0.7) % Math.PI, sx * -0.06);
        dummy.scale.set(1, h, 1);
        dummy.updateMatrix();
        trunks.setMatrixAt(tIdx, dummy.matrix);

        // 3 lush leaf clusters forming a full mural-style tropical tree crown
        const crownY = gy - 1.2 + h;
        const offsets = [
          [0, 1.3, 0, 2.7, 2.0, 2.5],
          [sx * 1.3, 0.4, 0.9, 2.0, 1.6, 1.9],
          [sx * -1.1, 0.6, -0.8, 1.9, 1.5, 1.8],
        ];
        for (let k = 0; k < 3; k++) {
          const [ox, oy, oz, scx, scy, scz] = offsets[k];
          const cIdx = tIdx * 3 + k;
          dummy.position.set(sx * xOff + ox, crownY + oy, -z + oz);
          dummy.rotation.set(k * 0.4, i * 0.8 + k, 0);
          dummy.scale.set(scx, scy, scz);
          dummy.updateMatrix();
          canopies.setMatrixAt(cIdx, dummy.matrix);
          tintColor.set(leafShades[(i + side * 2 + k) % leafShades.length]);
          canopies.setColorAt(cIdx, tintColor);
        }
      }
    }
    trunks.instanceMatrix.needsUpdate = true;
    canopies.instanceMatrix.needsUpdate = true;
    if (canopies.instanceColor) canopies.instanceColor.needsUpdate = true;
    trunks.computeBoundingSphere();
    canopies.computeBoundingSphere();
    root.add(trunks, canopies);

    // B. Heritage Shophouses / Tropical Pavilions with Pitched Terracotta Roofs (2 draw calls!)
    const housePairs = 26;
    const houseTex = makeBuildingFacadeTexture(track, maxAnisotropy);
    localTex.push(houseTex);
    const houseGeo = trackGeo(new THREE.BoxGeometry(1, 1, 1));
    const houseMat = trackMat(
      new THREE.MeshStandardMaterial({ color: 0xffffff, map: houseTex, roughness: 0.72 })
    );
    const houses = new THREE.InstancedMesh(houseGeo, houseMat, housePairs * 2);

    const roofGeo = trackGeo(new THREE.ConeGeometry(0.82, 1, 4));
    roofGeo.rotateY(Math.PI * 0.25);
    const roofMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.65 }));
    const roofs = new THREE.InstancedMesh(roofGeo, roofMat, housePairs * 2);
    const roofColors = ['#dc2626', '#ea580c', '#b91c1c', '#d97706'];

    for (let i = 0; i < housePairs; i++) {
      const z = 8 + i * ((track.lengthMeters + 80) / housePairs);
      const gy = getTrackElevationAtZ(track, z);
      for (let side = 0; side < 2; side++) {
        const idx = i * 2 + side;
        const sx = side === 0 ? -1 : 1;
        const w = 7.5 + ((i * 19 + side * 11) % 4);
        const h = 7.2 + ((i * 23 + side * 13) % 5);
        const d = 10.5;
        const xOff = roadWidth * 0.5 + 11.2 + w * 0.5;

        dummy.position.set(sx * xOff, gy - 2.4 + h * 0.5, -z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(w, h, d);
        dummy.updateMatrix();
        houses.setMatrixAt(idx, dummy.matrix);

        const roofH = 3.6;
        dummy.position.set(sx * xOff, gy - 2.4 + h + roofH * 0.5, -z);
        dummy.scale.set(w * 1.12, roofH, d * 1.08);
        dummy.updateMatrix();
        roofs.setMatrixAt(idx, dummy.matrix);
        tintColor.set(roofColors[(i + side) % roofColors.length]);
        roofs.setColorAt(idx, tintColor);
      }
    }
    houses.instanceMatrix.needsUpdate = true;
    roofs.instanceMatrix.needsUpdate = true;
    if (roofs.instanceColor) roofs.instanceColor.needsUpdate = true;
    houses.computeBoundingSphere();
    roofs.computeBoundingSphere();
    root.add(houses, roofs);

    // C. Fluffy Floating Stylized Mural Clouds high above the track (1 draw call!)
    const cloudCount = 34;
    const cloudGeo = trackGeo(new THREE.SphereGeometry(1, 10, 8));
    const cloudMat = trackMat(
      new THREE.MeshBasicMaterial({ color: 0xe0f2fe, transparent: true, opacity: 0.92 })
    );
    const clouds = new THREE.InstancedMesh(cloudGeo, cloudMat, cloudCount * 3);
    for (let i = 0; i < cloudCount; i++) {
      const z = 12 + i * (track.lengthMeters / cloudCount);
      const gy = getTrackElevationAtZ(track, z);
      const cx = ((i % 3) - 1) * 14 + (i % 2 === 0 ? 4 : -4);
      const cy = gy + 15.5 + (i % 4) * 2.2;
      const puffs = [
        [0, 0.3, 0, 4.4, 1.5, 2.2],
        [-3.0, -0.1, 0.2, 3.0, 1.15, 1.8],
        [3.1, -0.1, -0.2, 3.2, 1.2, 1.8],
      ];
      for (let p = 0; p < 3; p++) {
        const [ox, oy, oz, sx, sy, sz] = puffs[p];
        dummy.position.set(cx + ox, cy + oy, -z + oz);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(sx, sy, sz);
        dummy.updateMatrix();
        clouds.setMatrixAt(i * 3 + p, dummy.matrix);
      }
    }
    clouds.instanceMatrix.needsUpdate = true;
    clouds.computeBoundingSphere();
    root.add(clouds);

    // D. Warm Timber Pergola Gateway Arches & Cheerful Multi-Color Festival Globes (2 draw calls!)
    const archCount = Math.floor(track.lengthMeters / 95);
    const pergolaGeo = trackGeo(new THREE.BoxGeometry(roadWidth + 2.4, 0.55, 0.7));
    const pergolaMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x8b5a2b, roughness: 0.78 }));
    const pergolas = new THREE.InstancedMesh(pergolaGeo, pergolaMat, archCount);
    const pillarGeo = trackGeo(new THREE.CylinderGeometry(0.32, 0.38, 7.2, 8));
    const pillars = new THREE.InstancedMesh(pillarGeo, pergolaMat, archCount * 2);

    for (let i = 0; i < archCount; i++) {
      const z = 75 + i * 95;
      const y = getTrackElevationAtZ(track, z);
      dummy.position.set(0, y + 6.9, -z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      pergolas.setMatrixAt(i, dummy.matrix);

      for (let s = 0; s < 2; s++) {
        dummy.position.set((s === 0 ? -1 : 1) * (roadWidth * 0.5 + 0.8), y + 3.4, -z);
        dummy.updateMatrix();
        pillars.setMatrixAt(i * 2 + s, dummy.matrix);
      }
    }
    pergolas.instanceMatrix.needsUpdate = true;
    pillars.instanceMatrix.needsUpdate = true;
    pergolas.computeBoundingSphere();
    pillars.computeBoundingSphere();
    root.add(pergolas, pillars);

    // Cheerful colorful tropical lanterns / fruit globes (durian gold, chili red, parrot blue, emerald)
    const globeCount = Math.floor(track.lengthMeters / 34) * 2;
    const globeGeo = trackGeo(new THREE.SphereGeometry(0.58, 10, 8));
    const globeMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.3 }));
    const globes = new THREE.InstancedMesh(globeGeo, globeMat, globeCount);
    const muralPalette = [
      track.palette.accentWarm,
      track.palette.railPrimary,
      track.palette.railSecondary,
      track.palette.lanternColor,
      '#4285f4',
      '#ea4335',
      '#fbbc05',
      '#34a853',
    ];
    for (let i = 0; i < globeCount; i++) {
      const pairIdx = Math.floor(i / 2);
      const sx = i % 2 === 0 ? -1 : 1;
      const z = 18 + pairIdx * 34;
      const y = getTrackElevationAtZ(track, z);
      dummy.position.set(sx * (roadWidth * 0.5 + 1.5), y + 3.2 + (pairIdx % 2) * 0.65, -z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(0.95, 1.15, 0.95);
      dummy.updateMatrix();
      globes.setMatrixAt(i, dummy.matrix);
      tintColor.set(muralPalette[(pairIdx + (i % 2) * 3) % muralPalette.length]);
      globes.setColorAt(i, tintColor);
    }
    globes.instanceMatrix.needsUpdate = true;
    if (globes.instanceColor) globes.instanceColor.needsUpdate = true;
    globes.computeBoundingSphere();
    root.add(globes);
  } else if (style === 'sunset_boulevard') {
    // Tall coastal palm trees + pastel beachfront Art-Deco villas + golden sunset arches
    const palmPairs = 54;
    const trunkGeo = trackGeo(new THREE.CylinderGeometry(0.24, 0.42, 1, 7));
    const trunkMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x6b4423, roughness: 0.85 }));
    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, palmPairs * 2);

    const frondGeo = trackGeo(new THREE.ConeGeometry(0.95, 3.8, 4));
    const frondMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.72 }));
    const fronds = new THREE.InstancedMesh(frondGeo, frondMat, palmPairs * 2 * 4);

    for (let i = 0; i < palmPairs; i++) {
      const z = -18 + i * ((track.lengthMeters + 120) / palmPairs);
      const gy = getTrackElevationAtZ(track, z);
      for (let side = 0; side < 2; side++) {
        const idx = i * 2 + side;
        const sx = side === 0 ? -1 : 1;
        const h = 9.5 + (i % 4) * 1.4;
        const xOff = roadWidth * 0.5 + 3.4;

        dummy.position.set(sx * xOff, gy - 1.5 + h * 0.5, -z);
        dummy.rotation.set(0, 0, sx * 0.14);
        dummy.scale.set(1, h, 1);
        dummy.updateMatrix();
        trunks.setMatrixAt(idx, dummy.matrix);

        const topX = sx * (xOff - Math.sin(0.14) * h * 0.5);
        const topY = gy - 1.2 + h;
        for (let f = 0; f < 4; f++) {
          const ang = (f / 4) * Math.PI * 2 + i * 0.5;
          dummy.position.set(topX + Math.cos(ang) * 1.4, topY + 0.1, -z + Math.sin(ang) * 1.4);
          dummy.rotation.set(Math.sin(ang) * 1.2, ang, -Math.cos(ang) * 1.2);
          dummy.scale.set(1, 1, 0.35);
          dummy.updateMatrix();
          fronds.setMatrixAt(idx * 4 + f, dummy.matrix);
        }
      }
    }
    trunks.instanceMatrix.needsUpdate = true;
    fronds.instanceMatrix.needsUpdate = true;
    trunks.computeBoundingSphere();
    fronds.computeBoundingSphere();
    root.add(trunks, fronds);

    const bldgPairs = 34;
    const bldgTex = makeBuildingFacadeTexture(track, maxAnisotropy);
    localTex.push(bldgTex);
    const bldgMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xffffff, map: bldgTex, roughness: 0.55 }));
    const villas = new THREE.InstancedMesh(trackGeo(new THREE.BoxGeometry(1, 1, 1)), bldgMat, bldgPairs * 2);
    for (let i = 0; i < bldgPairs; i++) {
      const z = -10 + i * ((track.lengthMeters + 100) / bldgPairs);
      const gy = getTrackElevationAtZ(track, z);
      for (let side = 0; side < 2; side++) {
        const sx = side === 0 ? -1 : 1;
        const w = 7 + (i % 4) * 1.5;
        const h = 9 + ((i * 19 + side * 7) % 10);
        dummy.position.set(sx * (roadWidth * 0.5 + 10 + w * 0.5), gy - 3 + h * 0.5, -z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(w, h, 11);
        dummy.updateMatrix();
        villas.setMatrixAt(i * 2 + side, dummy.matrix);
      }
    }
    villas.instanceMatrix.needsUpdate = true;
    villas.computeBoundingSphere();
    root.add(villas);

    const archCount = Math.floor(track.lengthMeters / 95);
    const archMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: track.palette.accentWarm,
        emissive: track.palette.accentWarm,
        emissiveIntensity: 0.9,
        roughness: 0.25,
      })
    );
    const arches = new THREE.InstancedMesh(
      trackGeo(new THREE.TorusGeometry(roadWidth * 0.56, 0.28, 8, 22, Math.PI)),
      archMat,
      archCount
    );
    for (let i = 0; i < archCount; i++) {
      const z = 75 + i * 95;
      dummy.position.set(0, getTrackElevationAtZ(track, z) + 0.2, -z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1.08, 1);
      dummy.updateMatrix();
      arches.setMatrixAt(i, dummy.matrix);
    }
    arches.instanceMatrix.needsUpdate = true;
    arches.computeBoundingSphere();
    root.add(arches);
  } else if (style === 'retro_arcade') {
    // Low-poly synthwave pyramids + hexagonal arcade gates + floating pixel octahedrons
    const pyrPairs = 48;
    const bldgTex = makeBuildingFacadeTexture(track, maxAnisotropy);
    localTex.push(bldgTex);
    const pyrGeo = trackGeo(new THREE.ConeGeometry(1, 1, 4));
    pyrGeo.rotateY(Math.PI * 0.25);
    const pyrMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xffffff, map: bldgTex, roughness: 0.4 }));
    const pyramids = new THREE.InstancedMesh(pyrGeo, pyrMat, pyrPairs * 2);

    for (let i = 0; i < pyrPairs; i++) {
      const z = -20 + i * ((track.lengthMeters + 140) / pyrPairs);
      const gy = getTrackElevationAtZ(track, z);
      for (let side = 0; side < 2; side++) {
        const sx = side === 0 ? -1 : 1;
        const base = 7 + (i % 4) * 2.5;
        const h = 11 + ((i * 29 + side * 11) % 16);
        dummy.position.set(sx * (roadWidth * 0.5 + 6.5 + base * 0.6), gy - 3.5 + h * 0.5, -z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(base, h, base);
        dummy.updateMatrix();
        pyramids.setMatrixAt(i * 2 + side, dummy.matrix);
      }
    }
    pyramids.instanceMatrix.needsUpdate = true;
    pyramids.computeBoundingSphere();
    root.add(pyramids);

    // Angular hexagonal overhead arcade gates
    const archCount = Math.floor(track.lengthMeters / 90);
    const hexMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: track.palette.accentCool,
        emissive: track.palette.accentCool,
        emissiveIntensity: 1.05,
      })
    );
    const arches = new THREE.InstancedMesh(
      trackGeo(new THREE.TorusGeometry(roadWidth * 0.56, 0.26, 6, 6, Math.PI)),
      hexMat,
      archCount
    );
    for (let i = 0; i < archCount; i++) {
      const z = 70 + i * 90;
      dummy.position.set(0, getTrackElevationAtZ(track, z) + 0.2, -z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1.05, 1);
      dummy.updateMatrix();
      arches.setMatrixAt(i, dummy.matrix);
    }
    arches.instanceMatrix.needsUpdate = true;
    arches.computeBoundingSphere();
    root.add(arches);

    // Floating glowing diamond pixel gems
    const gemCount = Math.floor(track.lengthMeters / 36) * 2;
    const gemMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: track.palette.lanternColor,
        emissive: track.palette.lanternColor,
        emissiveIntensity: 1.2,
      })
    );
    const gems = new THREE.InstancedMesh(trackGeo(new THREE.OctahedronGeometry(0.72, 0)), gemMat, gemCount);
    for (let i = 0; i < gemCount; i++) {
      const pairIdx = Math.floor(i / 2);
      const sx = i % 2 === 0 ? -1 : 1;
      const z = 18 + pairIdx * 36;
      dummy.position.set(sx * (roadWidth * 0.5 + 1.8), getTrackElevationAtZ(track, z) + 4.2, -z);
      dummy.rotation.set(0, Math.PI * 0.25, 0);
      dummy.scale.set(0.9, 1.3, 0.9);
      dummy.updateMatrix();
      gems.setMatrixAt(i, dummy.matrix);
    }
    gems.instanceMatrix.needsUpdate = true;
    gems.computeBoundingSphere();
    root.add(gems);
  } else {
    // neon_alley (exact original Neon Future!) & cyber_highway (sleek angled towers & light blades)
    const isCyber = style === 'cyber_highway';
    const bldgPerSide = 74;
    const bldgCount = bldgPerSide * 2;
    const bldgGeo = trackGeo(new THREE.BoxGeometry(1, 1, 1));
    const bldgTex = makeBuildingFacadeTexture(track, maxAnisotropy);
    localTex.push(bldgTex);
    const bldgMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: bldgTex,
        roughness: isCyber ? 0.35 : 0.65,
        metalness: isCyber ? 0.45 : 0.2,
      })
    );
    const buildings = new THREE.InstancedMesh(bldgGeo, bldgMat, bldgCount);

    for (let i = 0; i < bldgPerSide; i++) {
      const z = -25 + i * ((track.lengthMeters + 140) / bldgPerSide);
      const groundY = getTrackElevationAtZ(track, z);

      for (let side = 0; side < 2; side++) {
        const idx = i * 2 + side;
        const sx = side === 0 ? -1 : 1;
        const hash = ((i * 37 + side * 91) % 100) / 100;
        const w = isCyber ? 4.5 + hash * 4.5 : 6 + hash * 7;
        const h = isCyber ? 18 + ((i * 53 + side * 29) % 28) : 14 + ((i * 53 + side * 29) % 24);
        const d = 10 + hash * 8;
        const xOffset = roadWidth * 0.5 + (isCyber ? 6.8 : 5.2) + w * 0.5 + (i % 3) * 1.4;

        dummy.position.set(sx * xOffset, groundY - 3.5 + h * 0.5, -z);
        dummy.rotation.set(0, 0, isCyber ? sx * -0.07 : 0);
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

    // Overhead arches
    const archCount = Math.floor(track.lengthMeters / 95);
    const archGeo = trackGeo(
      isCyber
        ? new THREE.TorusGeometry(roadWidth * 0.54, 0.22, 4, 4, Math.PI)
        : new THREE.TorusGeometry(roadWidth * 0.54, 0.24, 8, 20, Math.PI)
    );
    const archMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: isCyber ? track.palette.accentCool : track.palette.accentWarm,
        emissive: isCyber ? track.palette.accentCool : track.palette.accentWarm,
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

    // Lanterns (or vertical light blades on cyber_highway)
    const lanternCount = Math.floor(track.lengthMeters / 36) * 2;
    const lanternGeo = trackGeo(
      isCyber ? new THREE.BoxGeometry(0.18, 2.8, 0.42) : new THREE.SphereGeometry(0.62, 10, 8)
    );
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
      dummy.position.set(
        sx * (roadWidth * 0.5 + 1.6),
        y + (isCyber ? 2.4 : 4.4 + (pairIdx % 2) * 0.7),
        -z
      );
      dummy.rotation.set(0, 0, isCyber ? sx * -0.18 : 0);
      dummy.scale.set(isCyber ? 1 : 0.85, isCyber ? 1 : 1.15, isCyber ? 1 : 0.85);
      dummy.updateMatrix();
      lanterns.setMatrixAt(i, dummy.matrix);
    }
    lanterns.instanceMatrix.needsUpdate = true;
    lanterns.computeBoundingSphere();
    root.add(lanterns);
  }

  // 5. Start & Finish Gantry Arches
  const buildGantry = (zPos: number, glowHex: string) => {
    const g = new THREE.Group();
    const y = getTrackElevationAtZ(track, zPos);
    const postMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: style === 'tropical_future' ? 0x7c4a21 : 0x1e293b,
        roughness: style === 'tropical_future' ? 0.72 : 0.35,
        metalness: style === 'tropical_future' ? 0.1 : 0.65,
      })
    );
    const neonMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: glowHex,
        emissive: glowHex,
        emissiveIntensity: style === 'tropical_future' ? 0.55 : 1.1,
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
          color: style === 'neon_alley' ? 0xf59e0b : track.palette.accentWarm,
          emissive: style === 'neon_alley' ? 0xb45309 : track.palette.accentWarm,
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
        if (style !== 'neon_alley') {
          tintTemplateAccents(
            tpl,
            track.palette.railPrimary,
            track.palette.accentWarm,
            trackMat,
            kind
          );
        }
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
  if (style !== 'neon_alley') {
    const lipColor = new THREE.Color(track.palette.railSecondary);
    rampTemplate.traverse((child) => {
      if (!(child instanceof THREE.Mesh)) return;
      const mat = child.material;
      if (!(mat instanceof THREE.MeshStandardMaterial) || mat.map) return;
      if (mat.emissiveIntensity > 0.5) {
        const cloned = trackMat(mat.clone());
        cloned.color.copy(lipColor);
        cloned.emissive.copy(lipColor);
        child.material = cloned;
      }
    });
  }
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
