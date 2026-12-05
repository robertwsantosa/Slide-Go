import * as THREE from 'three';
import type { CharacterId, KartId, ObstacleKind, PowerUpType } from './types';

/**
 * Shared procedural texture + geometry/material cache so multiple tracks & racers
 * reuse GPU resources without leaks or frame-rate degradation.
 */
export class SharedAssetLibrary {
  private textures: THREE.Texture[] = [];
  private geometries: THREE.BufferGeometry[] = [];
  private materials: THREE.Material[] = [];
  private maxAnisotropy: number;

  // Reusable textures
  public readonly merlionScaleTex: THREE.CanvasTexture;
  public readonly tissuePacketTex: THREE.CanvasTexture;
  public readonly tissueStackTex: THREE.CanvasTexture;
  public readonly roosterBowlTex: THREE.CanvasTexture;
  public readonly roosterInnerTex: THREE.CanvasTexture;
  public readonly sgMatTex: THREE.CanvasTexture;
  public readonly soupSpoonTex: THREE.CanvasTexture;
  public readonly soupSpoonHandleTex: THREE.CanvasTexture;
  public readonly stopLahTex: THREE.CanvasTexture;
  public readonly chevronRampTex: THREE.CanvasTexture;
  public readonly contactShadowTex: THREE.CanvasTexture;
  public readonly checkBannerTex: THREE.CanvasTexture;

  constructor(maxAnisotropy: number) {
    this.maxAnisotropy = Math.max(1, maxAnisotropy);
    this.merlionScaleTex = this.registerTex(this.makeMerlionScaleTexture());
    this.tissuePacketTex = this.registerTex(this.makeTissuePacketTexture());
    this.tissueStackTex = this.registerTex(this.makeTissueStackTexture());
    this.roosterBowlTex = this.registerTex(this.makeRoosterBowlTexture());
    this.roosterInnerTex = this.registerTex(this.makeRoosterInnerTexture());
    this.sgMatTex = this.registerTex(this.makeSgMatTexture());
    this.soupSpoonTex = this.registerTex(this.makeSoupSpoonTexture());
    this.soupSpoonHandleTex = this.registerTex(this.makeSoupSpoonHandleTexture());
    this.stopLahTex = this.registerTex(this.makeStopLahTexture());
    this.chevronRampTex = this.registerTex(this.makeChevronRampTexture());
    this.contactShadowTex = this.registerTex(this.makeContactShadowTexture(), false);
    this.checkBannerTex = this.registerTex(this.makeCheckeredBannerTexture());
  }

  private registerTex<T extends THREE.Texture>(tex: T, srgb = true): T {
    if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = this.maxAnisotropy;
    this.textures.push(tex);
    return tex;
  }

  public trackGeo<T extends THREE.BufferGeometry>(g: T): T {
    this.geometries.push(g);
    return g;
  }

  public trackMat<T extends THREE.Material>(m: T): T {
    this.materials.push(m);
    return m;
  }

  private makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d')!;
    return [c, ctx];
  }

  private makeMerlionScaleTexture(): THREE.CanvasTexture {
    const [c, ctx] = this.makeCanvas(256, 256);
    const grad = ctx.createLinearGradient(0, 0, 0, 256);
    grad.addColorStop(0, '#a7f3d0');
    grad.addColorStop(0.55, '#5eead4');
    grad.addColorStop(1, '#fde047');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 256);

    const rows = 8;
    const cols = 8;
    const sw = 256 / cols;
    const sh = 256 / rows;
    for (let r = 0; r < rows; r++) {
      for (let col = -1; col <= cols; col++) {
        const cx = col * sw + (r % 2 === 0 ? 0 : sw * 0.5) + sw * 0.5;
        const cy = r * sh;
        ctx.beginPath();
        ctx.arc(cx, cy, sw * 0.54, 0, Math.PI);
        ctx.fillStyle = r % 2 === 0 ? 'rgba(254, 240, 138, 0.52)' : 'rgba(94, 234, 212, 0.58)';
        ctx.fill();
        ctx.lineWidth = 2.5;
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.78)';
        ctx.stroke();
      }
    }
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    return tex;
  }

  private makeTissuePacketTexture(): THREE.CanvasTexture {
    const [c, ctx] = this.makeCanvas(512, 512);
    // Sleek satin medium silver-grey metallic foil wrapper (high contrast for white print & pulled tissues, matching Image 2)
    const bg = ctx.createLinearGradient(0, 0, 512, 512);
    bg.addColorStop(0, '#6e7682');
    bg.addColorStop(0.24, '#9ca4b0');
    bg.addColorStop(0.48, '#7a8390');
    bg.addColorStop(0.72, '#aab2be');
    bg.addColorStop(1, '#5e6672');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 512, 512);

    // Glossy silver plastic foil highlight streaks & subtle crinkle shadows
    for (let i = 0; i < 6; i++) {
      ctx.strokeStyle = i % 2 === 0 ? 'rgba(255, 255, 255, 0.22)' : 'rgba(30, 41, 59, 0.18)';
      ctx.lineWidth = i % 2 === 0 ? 12 : 7;
      ctx.beginPath();
      ctx.moveTo(18 + i * 88, 0);
      ctx.quadraticCurveTo(64 + i * 84, 256, 8 + i * 88, 512);
      ctx.stroke();
    }

    // Sleek dark metallic edge-fold border framing the front & back seams
    ctx.strokeStyle = 'rgba(30, 41, 59, 0.35)';
    ctx.lineWidth = 10;
    ctx.strokeRect(5, 5, 502, 502);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.shadowColor = 'rgba(15, 23, 42, 0.45)';
    ctx.shadowBlur = 4;
    ctx.shadowOffsetY = 2;

    // Crisp white pocket-pack typography on front top deck (clearly legible against satin silver!)
    ctx.fillStyle = '#ffffff';
    ctx.font = '800 46px "Plus Jakarta Sans", sans-serif';
    ctx.fillText('MINI TISSUES', 256, 108);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.94)';
    ctx.font = '700 25px "Plus Jakarta Sans", sans-serif';
    ctx.fillText('10 x 3-PLY TISSUES', 256, 154);

    // SG signature tagline
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 46px "Plus Jakarta Sans", sans-serif';
    ctx.fillText('From SG,', 256, 224);
    ctx.fillStyle = '#ffe4e6';
    ctx.font = '900 42px "Plus Jakarta Sans", sans-serif';
    ctx.fillText('with heart ♥', 256, 276);

    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;

    // Clean recessed dark oval dispenser slot near rear end where white tissues emerge
    ctx.fillStyle = '#334155';
    ctx.beginPath();
    ctx.ellipse(256, 418, 134, 48, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.72)';
    ctx.lineWidth = 5;
    ctx.stroke();

    return new THREE.CanvasTexture(c);
  }

  private makeTissueStackTexture(): THREE.CanvasTexture {
    const [c, ctx] = this.makeCanvas(256, 128);
    // Visible stacked multi-ply white paper layers inside clear plastic end wrap
    ctx.fillStyle = '#e5e7eb';
    ctx.fillRect(0, 0, 256, 128);
    for (let y = 6; y < 122; y += 6) {
      ctx.fillStyle = y % 12 === 0 ? '#ffffff' : '#d1d5db';
      ctx.fillRect(8, y, 240, 3);
    }
    // Glossy plastic wrap diagonal highlight across stacked tissues
    const sheen = ctx.createLinearGradient(0, 0, 256, 128);
    sheen.addColorStop(0, 'rgba(255,255,255,0.45)');
    sheen.addColorStop(0.4, 'rgba(255,255,255,0.05)');
    sheen.addColorStop(0.7, 'rgba(255,255,255,0.35)');
    sheen.addColorStop(1, 'rgba(148,163,184,0.22)');
    ctx.fillStyle = sheen;
    ctx.fillRect(0, 0, 256, 128);
    // Thin wrapper fold borders
    ctx.strokeStyle = '#9ca3af';
    ctx.lineWidth = 6;
    ctx.strokeRect(3, 3, 250, 122);
    return new THREE.CanvasTexture(c);
  }

  private makeRoosterBowlTexture(): THREE.CanvasTexture {
    // High-res 1024x512 exterior-only porcelain glaze (v=1 top rim -> y=0, v=0 bottom foot -> y=512)
    const [c, ctx] = this.makeCanvas(1024, 512);
    const baseGrad = ctx.createLinearGradient(0, 0, 0, 512);
    baseGrad.addColorStop(0, '#f5f6f1');
    baseGrad.addColorStop(0.72, '#eceee7');
    baseGrad.addColorStop(1, '#dde0d7');
    ctx.fillStyle = baseGrad;
    ctx.fillRect(0, 0, 1024, 512);

    // Classic cobalt-blue rim band along very top edge
    ctx.fillStyle = '#1e3a8a';
    ctx.fillRect(0, 0, 1024, 24);
    ctx.fillStyle = '#3b5998';
    ctx.fillRect(0, 28, 1024, 6);

    // Subtle foot-ring groove line near bottom
    ctx.fillStyle = 'rgba(71, 85, 105, 0.22)';
    ctx.fillRect(0, 428, 1024, 5);

    // Paint 2 HERO heritage Roosters at cx = 256 (front -Z) & cx = 768 (back +Z) when rotated by PI/2,
    // flanked cleanly on the left/right sides (cx = 0, 512, 1024) by classic green banana leaves —
    // matching the exact composition of the user's Rooster Bowl screenshot from BOTH front & rear views!
    const leafCenters = [0, 512, 1024];
    for (const leafX of leafCenters) {
      ctx.save();
      ctx.translate(leafX, 256);
      ctx.rotate(0.45);
      ctx.fillStyle = '#6da874';
      ctx.beginPath();
      ctx.moveTo(0, 74);
      ctx.quadraticCurveTo(-36, 16, -22, -70);
      ctx.quadraticCurveTo(0, -86, 26, -58);
      ctx.quadraticCurveTo(38, 14, 0, 74);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#1e3f24';
      ctx.lineWidth = 4.5;
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, 68);
      ctx.lineTo(1, -68);
      ctx.stroke();
      ctx.restore();
    }

    const centers = [256, 768];
    for (const cx of centers) {
      // 2. Green hand-brushed grass tufts underneath the rooster
      ctx.strokeStyle = '#1f542a';
      ctx.lineWidth = 7;
      ctx.lineCap = 'round';
      const grassOffsets = [-92, -74, -56, -24, 18, 52, 74, 92];
      for (const gx of grassOffsets) {
        ctx.beginPath();
        ctx.moveTo(cx + gx, 386);
        ctx.lineTo(cx + gx + (gx < 0 ? -14 : 12), 344 - (Math.abs(gx) % 18));
        ctx.stroke();
      }

      // 3. Dramatic sweeping jet-black curved sickle tail feathers (iconic heritage rooster silhouette!)
      ctx.fillStyle = '#111827';
      ctx.strokeStyle = '#0f172a';
      ctx.lineCap = 'round';
      // Main arching tail plumes
      ctx.beginPath();
      ctx.moveTo(cx + 12, 290);
      ctx.quadraticCurveTo(cx + 35, 130, cx + 118, 175);
      ctx.quadraticCurveTo(cx + 148, 220, cx + 112, 315);
      ctx.quadraticCurveTo(cx + 104, 242, cx + 76, 224);
      ctx.quadraticCurveTo(cx + 76, 282, cx + 44, 322);
      ctx.closePath();
      ctx.fill();

      // Secondary upper & outer sickle feathers
      ctx.lineWidth = 14;
      ctx.beginPath();
      ctx.moveTo(cx + 22, 272);
      ctx.quadraticCurveTo(cx + 70, 145, cx + 126, 228);
      ctx.stroke();
      ctx.lineWidth = 11;
      ctx.beginPath();
      ctx.moveTo(cx + 32, 295);
      ctx.quadraticCurveTo(cx + 92, 210, cx + 112, 326);
      ctx.stroke();

      // 4. Jet-black lower body & legs
      ctx.fillStyle = '#111827';
      ctx.beginPath();
      ctx.ellipse(cx - 10, 324, 58, 34, -0.06, 0, Math.PI * 2);
      ctx.fill();

      // Striding rooster legs
      ctx.strokeStyle = '#111827';
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.moveTo(cx - 24, 345);
      ctx.lineTo(cx - 38, 378);
      ctx.moveTo(cx + 18, 344);
      ctx.lineTo(cx + 42, 374);
      ctx.stroke();

      // 5. Bold bright crimson-red chest, neck & head
      ctx.fillStyle = '#c82817';
      ctx.beginPath();
      ctx.moveTo(cx - 72, 202);
      ctx.quadraticCurveTo(cx - 88, 292, cx - 34, 324);
      ctx.quadraticCurveTo(cx + 22, 322, cx + 26, 268);
      ctx.quadraticCurveTo(cx + 10, 225, cx - 38, 210);
      ctx.closePath();
      ctx.fill();

      // Subtle orange-red feather highlight strokes on neck
      ctx.strokeStyle = '#ea580c';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(cx - 52, 232);
      ctx.lineTo(cx - 32, 274);
      ctx.moveTo(cx - 34, 236);
      ctx.lineTo(cx - 12, 276);
      ctx.stroke();

      // Head
      ctx.fillStyle = '#c82817';
      ctx.beginPath();
      ctx.arc(cx - 66, 204, 24, 0, Math.PI * 2);
      ctx.fill();

      // Scalloped red comb on top of head
      ctx.fillStyle = '#dc2626';
      ctx.beginPath();
      ctx.arc(cx - 78, 178, 12, 0, Math.PI * 2);
      ctx.arc(cx - 64, 172, 13, 0, Math.PI * 2);
      ctx.arc(cx - 50, 178, 11, 0, Math.PI * 2);
      ctx.fill();

      // Red wattle hanging beneath beak
      ctx.fillStyle = '#dc2626';
      ctx.beginPath();
      ctx.ellipse(cx - 78, 232, 8, 14, 0.15, 0, Math.PI * 2);
      ctx.fill();

      // Crisp black beak & dark eye
      ctx.fillStyle = '#111827';
      ctx.beginPath();
      ctx.moveTo(cx - 86, 198);
      ctx.lineTo(cx - 108, 206);
      ctx.lineTo(cx - 85, 214);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.arc(cx - 73, 199, 4.5, 0, Math.PI * 2);
      ctx.fill();
    }

    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    return tex;
  }

  private makeRoosterInnerTexture(): THREE.CanvasTexture {
    const [c, ctx] = this.makeCanvas(512, 256);
    ctx.fillStyle = '#f5f6f1';
    ctx.fillRect(0, 0, 512, 256);
    // Iconic inner cobalt-blue rim bands matching screenshot
    ctx.fillStyle = '#1e3a8a';
    ctx.fillRect(0, 0, 512, 14);
    ctx.fillStyle = '#25428f';
    ctx.fillRect(0, 32, 512, 8);
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    return tex;
  }

  private makeSgMatTexture(): THREE.CanvasTexture {
    const [c, ctx] = this.makeCanvas(512, 512);
    // Warm woven crimson-and-gold Flying Mat hover rug
    ctx.fillStyle = '#fef2f2';
    ctx.fillRect(0, 0, 512, 512);

    // Subtle woven texture lines
    ctx.strokeStyle = 'rgba(220, 38, 38, 0.08)';
    ctx.lineWidth = 3;
    for (let y = 0; y < 512; y += 8) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(512, y);
      ctx.stroke();
    }

    // Outer crimson woven border + inner gold trim
    ctx.strokeStyle = '#dc2626';
    ctx.lineWidth = 32;
    ctx.strokeRect(24, 24, 464, 464);
    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = 6;
    ctx.strokeRect(52, 52, 408, 408);

    // Big bold "I ♥" and "SINGAPORE"
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#111827';
    ctx.font = '900 120px "Plus Jakarta Sans", sans-serif';
    ctx.fillText('I', 180, 195);
    ctx.fillStyle = '#dc2626';
    ctx.font = '900 132px sans-serif';
    ctx.fillText('♥', 312, 200);
    ctx.fillStyle = '#111827';
    ctx.font = '900 62px "Chakra Petch", sans-serif';
    ctx.fillText('SINGAPORE', 256, 345);

    return new THREE.CanvasTexture(c);
  }

  private makeSoupSpoonTexture(): THREE.CanvasTexture {
    const [c, ctx] = this.makeCanvas(512, 512);
    // Peranakan porcelain spoon interior (matching reference image 1):
    // Cream ceramic outer rim -> vibrant rose-magenta surround -> jade-green oval medallion -> pink peony & leaves
    ctx.fillStyle = '#fdf8e8';
    ctx.fillRect(0, 0, 512, 512);

    // Vibrant rose-magenta porcelain glaze filling the scoop interior
    const roseGrad = ctx.createRadialGradient(256, 256, 120, 256, 256, 250);
    roseGrad.addColorStop(0, '#db4b80');
    roseGrad.addColorStop(0.75, '#b82e60');
    roseGrad.addColorStop(1, '#9f2351');
    ctx.fillStyle = roseGrad;
    ctx.beginPath();
    ctx.ellipse(256, 256, 228, 232, 0, 0, Math.PI * 2);
    ctx.fill();

    // Gold-ochre porcelain rim trim line
    ctx.strokeStyle = '#d97706';
    ctx.lineWidth = 7;
    ctx.stroke();

    // Blue & yellow Peranakan auspicious ribbon flourishes around the pink border
    ctx.strokeStyle = '#3b82f6';
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.moveTo(118, 124);
    ctx.bezierCurveTo(160, 76, 210, 128, 256, 86);
    ctx.bezierCurveTo(304, 128, 354, 76, 394, 124);
    ctx.stroke();

    // Yellow blossom accent near front-tip of scoop
    ctx.fillStyle = '#facc15';
    ctx.beginPath();
    ctx.arc(140, 392, 24, 0, Math.PI * 2);
    ctx.arc(166, 378, 18, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#713f12';
    ctx.lineWidth = 4;
    ctx.stroke();

    // Emerald-jade central oval medallion
    const jadeGrad = ctx.createRadialGradient(256, 256, 20, 256, 256, 155);
    jadeGrad.addColorStop(0, '#6ee7b7');
    jadeGrad.addColorStop(0.65, '#34b37e');
    jadeGrad.addColorStop(1, '#1e8a5e');
    ctx.fillStyle = jadeGrad;
    ctx.beginPath();
    ctx.ellipse(256, 260, 128, 152, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = 7;
    ctx.strokeStyle = '#fef9c3';
    ctx.stroke();

    // Lush green peony leaves inside jade medallion
    ctx.fillStyle = '#a3e635';
    ctx.strokeStyle = '#14532d';
    ctx.lineWidth = 4;
    for (const [lx, ly, rot] of [
      [195, 295, -0.6],
      [318, 232, 0.55],
      [285, 326, 0.9],
      [215, 206, -1.1],
    ]) {
      ctx.save();
      ctx.translate(lx, ly);
      ctx.rotate(rot);
      ctx.beginPath();
      ctx.ellipse(0, 0, 34, 18, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // Multi-layered Peranakan pink-and-cream peony flower in the medallion center
    for (let i = 0; i < 8; i++) {
      const ang = (i / 8) * Math.PI * 2;
      ctx.fillStyle = i % 2 === 0 ? '#be185d' : '#f472b6';
      ctx.beginPath();
      ctx.arc(256 + Math.cos(ang) * 40, 262 + Math.sin(ang) * 40, 28, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#fce7f3';
      ctx.lineWidth = 3;
      ctx.stroke();
    }
    for (let i = 0; i < 6; i++) {
      const ang = (i / 6) * Math.PI * 2 + 0.3;
      ctx.fillStyle = '#fbcfe8';
      ctx.beginPath();
      ctx.arc(256 + Math.cos(ang) * 18, 262 + Math.sin(ang) * 18, 18, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#fde047';
    ctx.beginPath();
    ctx.arc(256, 262, 14, 0, Math.PI * 2);
    ctx.fill();

    return new THREE.CanvasTexture(c);
  }

  private makeSoupSpoonHandleTexture(): THREE.CanvasTexture {
    const [c, ctx] = this.makeCanvas(256, 512);
    // Cream ceramic outer border along spoon handle
    ctx.fillStyle = '#fdf8e8';
    ctx.fillRect(0, 0, 256, 512);

    // Rich emerald-jade porcelain handle glaze with gold-ochre rim trim
    const jade = ctx.createLinearGradient(0, 0, 256, 512);
    jade.addColorStop(0, '#5eead4');
    jade.addColorStop(0.25, '#22a06b');
    jade.addColorStop(0.75, '#198754');
    jade.addColorStop(1, '#34d399');
    ctx.fillStyle = jade;
    ctx.fillRect(24, 14, 208, 484);
    ctx.strokeStyle = '#d97706';
    ctx.lineWidth = 8;
    ctx.strokeRect(24, 14, 208, 484);

    // Yellow auspicious ribbon scroll along the handle
    ctx.strokeStyle = '#fde047';
    ctx.lineWidth = 14;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(82, 430);
    ctx.bezierCurveTo(44, 340, 205, 310, 128, 240);
    ctx.bezierCurveTo(60, 180, 200, 160, 140, 108);
    ctx.stroke();
    ctx.strokeStyle = '#713f12';
    ctx.lineWidth = 3;
    ctx.stroke();

    // Signature pink folded parasol/umbrella motif in the middle of the handle (from Image 1!)
    ctx.save();
    ctx.translate(128, 272);
    ctx.rotate(-0.18);
    ctx.fillStyle = '#ec4899';
    ctx.beginPath();
    ctx.moveTo(0, -88);
    ctx.lineTo(-34, 48);
    ctx.lineTo(34, 48);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#fce7f3';
    ctx.lineWidth = 5;
    ctx.stroke();
    ctx.strokeStyle = '#4c1d95';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(0, -98);
    ctx.lineTo(0, 74);
    ctx.stroke();
    ctx.restore();

    // Iconic round hanging hole near top-back tip of the spoon handle!
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.arc(128, 66, 22, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#fdf8e8';
    ctx.lineWidth = 8;
    ctx.stroke();

    return new THREE.CanvasTexture(c);
  }

  private makeStopLahTexture(): THREE.CanvasTexture {
    const [c, ctx] = this.makeCanvas(512, 192);
    ctx.fillStyle = '#facc15';
    ctx.fillRect(0, 0, 512, 192);

    // Diagonal hazard stripes at top & bottom
    ctx.fillStyle = '#111827';
    for (let x = -40; x < 560; x += 48) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x + 24, 0);
      ctx.lineTo(x + 8, 34);
      ctx.lineTo(x - 16, 34);
      ctx.closePath();
      ctx.fill();

      ctx.beginPath();
      ctx.moveTo(x, 158);
      ctx.lineTo(x + 24, 158);
      ctx.lineTo(x + 8, 192);
      ctx.lineTo(x - 16, 192);
      ctx.closePath();
      ctx.fill();
    }

    // Center white/red board with "STOP LAH!"
    ctx.fillStyle = '#dc2626';
    ctx.fillRect(18, 42, 476, 108);
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '900 76px "Chakra Petch", sans-serif';
    ctx.fillText('STOP LAH!', 256, 98);

    return new THREE.CanvasTexture(c);
  }

  private makeChevronRampTexture(): THREE.CanvasTexture {
    const [c, ctx] = this.makeCanvas(256, 512);
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, 256, 512);

    // Bright turbo cyan & amber chevron arrows pointing forward (-Z -> top)
    for (let i = 0; i < 4; i++) {
      const y = 75 + i * 116;
      ctx.strokeStyle = i % 2 === 0 ? '#38bdf8' : '#ff8a1f';
      ctx.lineWidth = 28;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(36, y + 48);
      ctx.lineTo(128, y - 22);
      ctx.lineTo(220, y + 48);
      ctx.stroke();
    }
    return new THREE.CanvasTexture(c);
  }

  private makeContactShadowTexture(): THREE.CanvasTexture {
    const [c, ctx] = this.makeCanvas(128, 128);
    const g = ctx.createRadialGradient(64, 64, 6, 64, 64, 60);
    g.addColorStop(0, 'rgba(0, 0, 0, 0.72)');
    g.addColorStop(0.55, 'rgba(0, 0, 0, 0.34)');
    g.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
    return new THREE.CanvasTexture(c);
  }

  private makeCheckeredBannerTexture(): THREE.CanvasTexture {
    const [c, ctx] = this.makeCanvas(512, 128);
    const sz = 32;
    for (let y = 0; y < 128; y += sz) {
      for (let x = 0; x < 512; x += sz) {
        ctx.fillStyle = ((x / sz + y / sz) % 2 === 0) ? '#ffffff' : '#0f172a';
        ctx.fillRect(x, y, sz, sz);
      }
    }
    return new THREE.CanvasTexture(c);
  }

  // ---- COMPOSITE 3D CHARACTERS (bottom-center grounded at y=0) ----

  public buildCharacter(id: CharacterId): THREE.Group {
    const group = new THREE.Group();
    group.name = `char_${id}`;

    if (id === 'merlion') {
      // 1. Upright sculpted aqua-pastel & yellow fish-scale tail body
      const bodyGeo = this.trackGeo(new THREE.CylinderGeometry(0.28, 0.44, 0.88, 16));
      const bodyMat = this.trackMat(
        new THREE.MeshStandardMaterial({
          color: 0xffffff,
          map: this.merlionScaleTex,
          roughness: 0.42,
          metalness: 0.08,
        })
      );
      const body = new THREE.Mesh(bodyGeo, bodyMat);
      body.position.set(0, 0.44, 0);
      body.castShadow = true;
      group.add(body);

      // Curved sculpted tail fin behind body
      const finGeo = this.trackGeo(new THREE.ConeGeometry(0.32, 0.56, 6));
      const finMat = this.trackMat(
        new THREE.MeshStandardMaterial({ color: 0x5eead4, roughness: 0.35, metalness: 0.12 })
      );
      const fin = new THREE.Mesh(finGeo, finMat);
      fin.position.set(0, 0.34, 0.38);
      fin.rotation.x = 0.85;
      group.add(fin);

      // 2. White-stone / cream sculpted lion head + mane petals
      const creamMat = this.trackMat(
        new THREE.MeshStandardMaterial({ color: 0xf8f6ef, roughness: 0.58, metalness: 0.04 })
      );
      const head = new THREE.Mesh(this.trackGeo(new THREE.SphereGeometry(0.39, 18, 16)), creamMat);
      head.position.set(0, 1.06, -0.04);
      head.castShadow = true;
      group.add(head);

      // Snout
      const snout = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.34, 0.22, 0.28)), creamMat);
      snout.position.set(0, 0.99, -0.34);
      group.add(snout);

      // Flowing sculpted mane ridges radiating behind head
      const maneMat = this.trackMat(
        new THREE.MeshStandardMaterial({ color: 0xede9dd, roughness: 0.65, metalness: 0.05 })
      );
      for (let i = 0; i < 8; i++) {
        const ang = (i / 8) * Math.PI * 2;
        const tuft = new THREE.Mesh(this.trackGeo(new THREE.ConeGeometry(0.14, 0.36, 6)), maneMat);
        tuft.position.set(Math.cos(ang) * 0.34, 1.06 + Math.sin(ang) * 0.30, 0.08);
        tuft.rotation.z = ang - Math.PI * 0.5;
        tuft.rotation.x = 0.25;
        group.add(tuft);
      }

      // Chibi dark eyes + warm nose
      const eyeMat = this.trackMat(
        new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.15, metalness: 0.2 })
      );
      for (const sx of [-0.15, 0.15]) {
        const eye = new THREE.Mesh(this.trackGeo(new THREE.SphereGeometry(0.06, 10, 10)), eyeMat);
        eye.position.set(sx, 1.12, -0.36);
        group.add(eye);
      }
      const nose = new THREE.Mesh(
        this.trackGeo(new THREE.SphereGeometry(0.065, 10, 10)),
        this.trackMat(new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.4 }))
      );
      nose.position.set(0, 1.04, -0.49);
      group.add(nose);

      // Cute white-stone water crown crest
      const crest = new THREE.Mesh(
        this.trackGeo(new THREE.TorusGeometry(0.22, 0.045, 8, 16)),
        this.trackMat(new THREE.MeshStandardMaterial({ color: 0x2dd4bf, roughness: 0.25, metalness: 0.4 }))
      );
      crest.position.set(0, 1.42, -0.02);
      crest.rotation.x = Math.PI * 0.5;
      group.add(crest);
    } else if (id === 'taurus') {
      // Reddish bull body with cool metallic lower hoof/leg detail + sculpted horns
      const redMat = this.trackMat(
        new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.48, metalness: 0.12 })
      );
      const coolLowerMat = this.trackMat(
        new THREE.MeshStandardMaterial({ color: 0x0ea5e9, roughness: 0.24, metalness: 0.65 })
      );
      const ivoryMat = this.trackMat(
        new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.32, metalness: 0.1 })
      );
      const goldMat = this.trackMat(
        new THREE.MeshStandardMaterial({ color: 0xfbbf24, roughness: 0.2, metalness: 0.85 })
      );

      // Cool lower base / hooves
      const lower = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.36, 0.42, 0.34, 14)), coolLowerMat);
      lower.position.set(0, 0.17, 0);
      group.add(lower);

      // Muscular chibi torso
      const torso = new THREE.Mesh(this.trackGeo(new THREE.SphereGeometry(0.42, 16, 14)), redMat);
      torso.scale.set(1.1, 0.95, 0.92);
      torso.position.set(0, 0.58, 0);
      torso.castShadow = true;
      group.add(torso);

      // Bull head
      const head = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.68, 0.56, 0.58)), redMat);
      head.position.set(0, 1.12, -0.06);
      head.castShadow = true;
      group.add(head);

      // Sculpted curved horns (2 segments each side)
      for (const sx of [-1, 1]) {
        const hornBase = new THREE.Mesh(this.trackGeo(new THREE.ConeGeometry(0.11, 0.44, 10)), ivoryMat);
        hornBase.position.set(sx * 0.42, 1.38, -0.04);
        hornBase.rotation.z = -sx * 0.72;
        hornBase.rotation.x = -0.22;
        group.add(hornBase);

        const shoulderPad = new THREE.Mesh(this.trackGeo(new THREE.SphereGeometry(0.16, 10, 10)), coolLowerMat);
        shoulderPad.position.set(sx * 0.44, 0.72, 0);
        group.add(shoulderPad);
      }

      // Gold nose ring + fierce eyes
      const ring = new THREE.Mesh(this.trackGeo(new THREE.TorusGeometry(0.09, 0.025, 8, 16)), goldMat);
      ring.position.set(0, 0.95, -0.37);
      group.add(ring);

      const eyeMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0xfef08a, emissive: 0xf59e0b, emissiveIntensity: 0.7 }));
      for (const sx of [-0.16, 0.16]) {
        const eye = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.11, 0.07, 0.05)), eyeMat);
        eye.position.set(sx, 1.16, -0.35);
        group.add(eye);
      }
    } else if (id === 'gemini') {
      // Elegant celestial twin figure with dual indigo/gold cloak and twin star halos
      const indigoMat = this.trackMat(
        new THREE.MeshStandardMaterial({ color: 0x4f46e5, roughness: 0.35, metalness: 0.25 })
      );
      const goldMat = this.trackMat(
        new THREE.MeshStandardMaterial({ color: 0xfbbf24, roughness: 0.2, metalness: 0.85, emissive: 0x92400e, emissiveIntensity: 0.25 })
      );
      const pearlMat = this.trackMat(
        new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.25, metalness: 0.15 })
      );

      // Flowing dual-tone celestial robe
      const robe = new THREE.Mesh(this.trackGeo(new THREE.ConeGeometry(0.42, 0.88, 14)), indigoMat);
      robe.position.set(0, 0.44, 0);
      robe.castShadow = true;
      group.add(robe);

      // Gold sash ring
      const sash = new THREE.Mesh(this.trackGeo(new THREE.TorusGeometry(0.32, 0.05, 10, 20)), goldMat);
      sash.position.set(0, 0.62, 0);
      sash.rotation.x = Math.PI * 0.5;
      group.add(sash);

      // Chibi head + starlight visor
      const head = new THREE.Mesh(this.trackGeo(new THREE.SphereGeometry(0.36, 18, 16)), pearlMat);
      head.position.set(0, 1.06, 0);
      head.castShadow = true;
      group.add(head);

      const visor = new THREE.Mesh(
        this.trackGeo(new THREE.BoxGeometry(0.46, 0.14, 0.16)),
        this.trackMat(new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0284c7, emissiveIntensity: 0.85, roughness: 0.15 }))
      );
      visor.position.set(0, 1.07, -0.28);
      group.add(visor);

      // Twin floating celestial halos & companion twin stars
      for (const sx of [-1, 1]) {
        const halo = new THREE.Mesh(this.trackGeo(new THREE.TorusGeometry(0.16, 0.03, 8, 18)), goldMat);
        halo.position.set(sx * 0.24, 1.48, 0.04);
        halo.rotation.x = Math.PI * 0.42;
        halo.rotation.y = sx * 0.35;
        group.add(halo);

        const twinOrb = new THREE.Mesh(
          this.trackGeo(new THREE.OctahedronGeometry(0.13, 0)),
          sx < 0 ? goldMat : this.trackMat(new THREE.MeshStandardMaterial({ color: 0x818cf8, emissive: 0x4f46e5, emissiveIntensity: 0.6, roughness: 0.2 }))
        );
        twinOrb.position.set(sx * 0.54, 0.96, 0.08);
        group.add(twinOrb);
      }
    } else {
      // Virgo: flowing sculpted hair + refined beveled wings
      const gownMat = this.trackMat(
        new THREE.MeshStandardMaterial({ color: 0xf472b6, roughness: 0.45, metalness: 0.1 })
      );
      const hairMat = this.trackMat(
        new THREE.MeshStandardMaterial({ color: 0xfef08a, roughness: 0.38, metalness: 0.18 })
      );
      const wingMat = this.trackMat(
        new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.2, metalness: 0.3, emissive: 0xe0f2fe, emissiveIntensity: 0.22 })
      );
      const skinMat = this.trackMat(
        new THREE.MeshStandardMaterial({ color: 0xffe4d6, roughness: 0.52 })
      );

      const dress = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.24, 0.42, 0.82, 16)), gownMat);
      dress.position.set(0, 0.41, 0);
      dress.castShadow = true;
      group.add(dress);

      const head = new THREE.Mesh(this.trackGeo(new THREE.SphereGeometry(0.35, 18, 16)), skinMat);
      head.position.set(0, 1.04, -0.02);
      head.castShadow = true;
      group.add(head);

      // Sculpted flowing hair cap + cascading side locks
      const hairCap = new THREE.Mesh(
        this.trackGeo(new THREE.SphereGeometry(0.38, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.62)),
        hairMat
      );
      hairCap.position.set(0, 1.09, 0.04);
      group.add(hairCap);

      for (const sx of [-1, 1]) {
        const lock = new THREE.Mesh(this.trackGeo(new THREE.CapsuleGeometry(0.11, 0.45, 4, 8)), hairMat);
        lock.position.set(sx * 0.30, 0.82, 0.16);
        lock.rotation.z = sx * 0.18;
        lock.rotation.x = 0.22;
        group.add(lock);
      }

      // Refined beveled wings using ExtrudeGeometry
      const wingShape = new THREE.Shape();
      wingShape.moveTo(0, 0);
      wingShape.quadraticCurveTo(0.48, 0.32, 0.82, 0.52);
      wingShape.quadraticCurveTo(0.66, 0.12, 0.48, -0.18);
      wingShape.quadraticCurveTo(0.24, -0.22, 0, -0.12);
      wingShape.closePath();

      const wingGeo = this.trackGeo(
        new THREE.ExtrudeGeometry(wingShape, {
          depth: 0.05,
          bevelEnabled: true,
          bevelThickness: 0.02,
          bevelSize: 0.02,
          bevelSegments: 2,
        })
      );

      for (const sx of [-1, 1]) {
        const wing = new THREE.Mesh(wingGeo, wingMat);
        wing.position.set(sx * 0.14, 0.72, 0.24);
        wing.scale.x = sx;
        wing.rotation.y = -sx * 0.42;
        group.add(wing);
      }

      // Eyes + emerald laurel crown
      const eyeMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.15 }));
      for (const sx of [-0.13, 0.13]) {
        const eye = new THREE.Mesh(this.trackGeo(new THREE.SphereGeometry(0.055, 10, 10)), eyeMat);
        eye.position.set(sx, 1.06, -0.34);
        group.add(eye);
      }
      const crown = new THREE.Mesh(
        this.trackGeo(new THREE.TorusGeometry(0.26, 0.035, 8, 18)),
        this.trackMat(new THREE.MeshStandardMaterial({ color: 0x34d399, roughness: 0.25, metalness: 0.55 }))
      );
      crown.position.set(0, 1.35, -0.01);
      crown.rotation.x = Math.PI * 0.5;
      group.add(crown);
    }

    return group;
  }

  // ---- COMPOSITE 3D KARTS (bottom-center grounded, rider seat height returned) ----

  public buildKart(id: KartId): { group: THREE.Group; seatY: number } {
    const group = new THREE.Group();
    group.name = `kart_${id}`;
    let seatY = 0.52;

    const thrusterMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        emissive: 0x0ea5e9,
        emissiveIntensity: 1.4,
        roughness: 0.2,
      })
    );
    const darkPodMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.35, metalness: 0.7 })
    );

    if (id === 'tissue_packet') {
      // Sleek satin silver metallic pocket tissue packet with stacked paper ends & ruffled white tissues (Image 2)
      const wrapTopMat = this.trackMat(
        new THREE.MeshStandardMaterial({
          color: 0xffffff,
          map: this.tissuePacketTex,
          roughness: 0.26,
          metalness: 0.14,
        })
      );
      const wrapSideMat = this.trackMat(
        new THREE.MeshStandardMaterial({
          color: 0x7c8593,
          roughness: 0.28,
          metalness: 0.18,
        })
      );
      const stackEndMat = this.trackMat(
        new THREE.MeshStandardMaterial({
          color: 0xffffff,
          map: this.tissueStackTex,
          roughness: 0.42,
          metalness: 0.06,
        })
      );

      // Main puffed pocket packet hull: Box face order [+X, -X, +Y, -Y, +Z, -Z]
      const hull = new THREE.Mesh(
        this.trackGeo(new THREE.BoxGeometry(1.72, 0.56, 2.38)),
        [wrapSideMat, wrapSideMat, wrapTopMat, wrapSideMat, stackEndMat, stackEndMat]
      );
      hull.position.set(0, 0.44, 0);
      group.add(hull);

      // Crinkled metallic wrapper edge seams hugging top-left & top-right edges
      for (const sx of [-0.86, 0.86]) {
        const seam = new THREE.Mesh(
          this.trackGeo(new THREE.CylinderGeometry(0.065, 0.065, 2.36, 8)),
          wrapSideMat
        );
        seam.rotation.x = Math.PI * 0.5;
        seam.position.set(sx, 0.70, 0);
        group.add(seam);
      }

      // Sculptural crisp pure-white 3-ply tissue sheets emerging cleanly from the rear oval slot (+Z)
      const tissuePaperMat = this.trackMat(
        new THREE.MeshStandardMaterial({
          color: 0xffffff,
          roughness: 0.86,
          metalness: 0.01,
          side: THREE.DoubleSide,
        })
      );
      const tissueFoldMat = this.trackMat(
        new THREE.MeshStandardMaterial({
          color: 0xe8edf3,
          roughness: 0.9,
          metalness: 0.01,
          side: THREE.DoubleSide,
        })
      );

      // Primary tall folded white tissue sheet billowing back behind rider (matches Image 2 tall upright fold!)
      const sheet1Shape = new THREE.Shape();
      sheet1Shape.moveTo(-0.42, 0);
      sheet1Shape.quadraticCurveTo(-0.50, 0.48, -0.36, 0.98);
      sheet1Shape.quadraticCurveTo(0.0, 1.06, 0.38, 0.94);
      sheet1Shape.quadraticCurveTo(0.50, 0.46, 0.38, 0);
      sheet1Shape.closePath();
      const sheet1Geo = this.trackGeo(
        new THREE.ExtrudeGeometry(sheet1Shape, { depth: 0.045, bevelEnabled: false })
      );
      const sheet1 = new THREE.Mesh(sheet1Geo, tissuePaperMat);
      sheet1.position.set(0.06, 0.70, 0.82);
      sheet1.rotation.x = 0.28; // lean slightly backward toward +Z rear so it clears the rider's head!
      sheet1.rotation.y = 0.16;
      group.add(sheet1);

      // Secondary tucked corner tissue ruffle beside the main sheet (just like Image 2!)
      const sheet2Shape = new THREE.Shape();
      sheet2Shape.moveTo(-0.34, 0);
      sheet2Shape.quadraticCurveTo(-0.48, 0.34, -0.24, 0.66);
      sheet2Shape.quadraticCurveTo(0.08, 0.68, 0.30, 0.48);
      sheet2Shape.quadraticCurveTo(0.36, 0.20, 0.24, 0);
      sheet2Shape.closePath();
      const sheet2Geo = this.trackGeo(
        new THREE.ExtrudeGeometry(sheet2Shape, { depth: 0.045, bevelEnabled: false })
      );
      const sheet2 = new THREE.Mesh(sheet2Geo, tissueFoldMat);
      sheet2.position.set(-0.22, 0.70, 0.76);
      sheet2.rotation.x = 0.22;
      sheet2.rotation.y = -0.34;
      sheet2.rotation.z = 0.22;
      group.add(sheet2);

      // Subtle compact rear hover thrusters tucked underneath
      for (const sx of [-0.46, 0.46]) {
        const pod = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.14, 0.17, 0.2, 10)), darkPodMat);
        pod.rotation.x = Math.PI * 0.5;
        pod.position.set(sx, 0.22, 1.2);
        group.add(pod);

        const glow = new THREE.Mesh(this.trackGeo(new THREE.CircleGeometry(0.12, 10)), thrusterMat);
        glow.position.set(sx, 0.22, 1.31);
        group.add(glow);
      }
      seatY = 0.72;
    } else if (id === 'paper_airplane') {
      // Folded crisp white origami dart
      const paperMat = this.trackMat(
        new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.62, metalness: 0.04, side: THREE.DoubleSide })
      );
      const foldAccentMat = this.trackMat(
        new THREE.MeshStandardMaterial({ color: 0xe0f2fe, roughness: 0.45, metalness: 0.1 })
      );

      // Delta origami wing shape extruded cleanly
      const wingShape = new THREE.Shape();
      wingShape.moveTo(0, 1.55); // nose
      wingShape.lineTo(1.22, -1.25);
      wingShape.lineTo(0.24, -0.92);
      wingShape.lineTo(0, -1.18);
      wingShape.lineTo(-0.24, -0.92);
      wingShape.lineTo(-1.22, -1.25);
      wingShape.closePath();

      const wingGeo = this.trackGeo(
        new THREE.ExtrudeGeometry(wingShape, {
          depth: 0.08,
          bevelEnabled: true,
          bevelThickness: 0.02,
          bevelSize: 0.02,
          bevelSegments: 1,
        })
      );
      wingGeo.rotateX(-Math.PI * 0.5);
      const wings = new THREE.Mesh(wingGeo, paperMat);
      wings.position.set(0, 0.42, 0);
      group.add(wings);

      // Center vertical folded keel underside
      const keel = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.14, 0.38, 2.35)), foldAccentMat);
      keel.position.set(0, 0.28, 0.05);
      group.add(keel);

      // Glowing fold stripe along spine
      const stripe = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.12, 0.04, 2.2)), thrusterMat);
      stripe.position.set(0, 0.51, 0.05);
      group.add(stripe);
      seatY = 0.52;
    } else if (id === 'rooster_bowl') {
      // Authentic heritage porcelain Rooster Bowl: separate outer wall (v=0..1 upright!) & clean inner wall
      const outerPoints = [
        new THREE.Vector2(0.56, 0.12),
        new THREE.Vector2(0.58, 0.24),
        new THREE.Vector2(0.76, 0.36),
        new THREE.Vector2(0.92, 0.58),
        new THREE.Vector2(1.04, 0.84),
        new THREE.Vector2(1.08, 0.94),
      ];
      const outerGeo = this.trackGeo(new THREE.LatheGeometry(outerPoints, 32));
      const outerMat = this.trackMat(
        new THREE.MeshStandardMaterial({
          color: 0xffffff,
          map: this.roosterBowlTex,
          roughness: 0.16,
          metalness: 0.04,
        })
      );
      const outerBowl = new THREE.Mesh(outerGeo, outerMat);
      // Orient so one of the 3 crisp roosters faces directly toward the chase camera (+Z) & showcase view
      outerBowl.rotation.y = Math.PI * 0.5;
      group.add(outerBowl);

      // Separate inner porcelain basin with classic inner double cobalt-blue rim line
      const innerPoints = [
        new THREE.Vector2(1.02, 0.94),
        new THREE.Vector2(0.95, 0.78),
        new THREE.Vector2(0.80, 0.50),
        new THREE.Vector2(0.52, 0.30),
        new THREE.Vector2(0.01, 0.28),
      ];
      const innerGeo = this.trackGeo(new THREE.LatheGeometry(innerPoints, 28));
      const innerMat = this.trackMat(
        new THREE.MeshStandardMaterial({
          color: 0xffffff,
          map: this.roosterInnerTex,
          roughness: 0.18,
          metalness: 0.04,
          side: THREE.BackSide,
        })
      );
      group.add(new THREE.Mesh(innerGeo, innerMat));

      // Solid white porcelain foot base bottom
      const footBase = new THREE.Mesh(
        this.trackGeo(new THREE.CylinderGeometry(0.57, 0.55, 0.12, 24)),
        this.trackMat(new THREE.MeshStandardMaterial({ color: 0xebede6, roughness: 0.25 }))
      );
      footBase.position.y = 0.16;
      group.add(footBase);

      // Crisp cobalt-blue glazed lip ring around top edge
      const rim = new THREE.Mesh(
        this.trackGeo(new THREE.TorusGeometry(1.05, 0.042, 10, 32)),
        this.trackMat(new THREE.MeshStandardMaterial({ color: 0x1e3a8a, roughness: 0.2 }))
      );
      rim.rotation.x = Math.PI * 0.5;
      rim.position.y = 0.94;
      group.add(rim);

      const hoverRing = new THREE.Mesh(this.trackGeo(new THREE.TorusGeometry(0.52, 0.05, 8, 20)), thrusterMat);
      hoverRing.rotation.x = Math.PI * 0.5;
      hoverRing.position.y = 0.10;
      group.add(hoverRing);
      seatY = 0.34;
    } else if (id === 'sg_mat') {
      // Woven "Flying Mat" hover rug with golden fringed ends
      const matTop = this.trackMat(
        new THREE.MeshStandardMaterial({
          color: 0xffffff,
          map: this.sgMatTex,
          roughness: 0.78,
          metalness: 0.02,
        })
      );
      const rug = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(1.88, 0.14, 2.36)), matTop);
      rug.position.set(0, 0.36, 0);
      group.add(rug);

      // Fringed tassels front & back
      const tasselMat = this.trackMat(
        new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.85 })
      );
      for (const sz of [-1.28, 1.28]) {
        for (let i = -3; i <= 3; i++) {
          const tassel = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.11, 0.06, 0.22)), tasselMat);
          tassel.position.set(i * 0.25, 0.35, sz);
          group.add(tassel);
        }
      }

      // Hover energy glow pad underneath
      const glowPad = new THREE.Mesh(this.trackGeo(new THREE.PlaneGeometry(1.5, 1.9)), thrusterMat);
      glowPad.rotation.x = Math.PI * 0.5;
      glowPad.position.y = 0.26;
      group.add(glowPad);
      seatY = 0.44;
    } else {
      // Peranakan Ceramic Soup Spoon (closely modeled on Image 1 with graceful curved tail handle at the back!)
      const creamCeramicMat = this.trackMat(
        new THREE.MeshStandardMaterial({ color: 0xfdf8e8, roughness: 0.18, metalness: 0.06 })
      );
      const scoopInnerMat = this.trackMat(
        new THREE.MeshStandardMaterial({
          color: 0xffffff,
          map: this.soupSpoonTex,
          roughness: 0.16,
          metalness: 0.05,
          side: THREE.DoubleSide,
        })
      );
      const handleTopMat = this.trackMat(
        new THREE.MeshStandardMaterial({
          color: 0xffffff,
          map: this.soupSpoonHandleTex,
          roughness: 0.18,
          metalness: 0.06,
          side: THREE.DoubleSide,
        })
      );

      // 1. Thick glossy cream-ivory outer porcelain scoop shell (front of kart, -Z)
      const outerScoop = new THREE.Mesh(
        this.trackGeo(new THREE.SphereGeometry(0.98, 24, 14, 0, Math.PI * 2, Math.PI * 0.50, Math.PI * 0.50)),
        creamCeramicMat
      );
      outerScoop.scale.set(0.94, 0.64, 1.32);
      outerScoop.position.set(0, 0.72, -0.42);
      group.add(outerScoop);

      // 2. Vibrant rose-pink & emerald-jade medallion glazed inner scoop floor (clearly visible inside scoop!)
      const innerBowlDisc = new THREE.Mesh(
        this.trackGeo(new THREE.CircleGeometry(0.89, 28)),
        scoopInnerMat
      );
      innerBowlDisc.rotation.x = -Math.PI * 0.5;
      innerBowlDisc.scale.set(0.92, 1.28, 1);
      innerBowlDisc.position.set(0, 0.42, -0.42);
      group.add(innerBowlDisc);

      // Inner curved rose-magenta scoop wall
      const innerWall = new THREE.Mesh(
        this.trackGeo(new THREE.SphereGeometry(0.93, 24, 12, 0, Math.PI * 2, Math.PI * 0.52, Math.PI * 0.36)),
        this.trackMat(
          new THREE.MeshStandardMaterial({ color: 0xc93a6e, roughness: 0.18, side: THREE.BackSide })
        )
      );
      innerWall.scale.set(0.93, 0.62, 1.30);
      innerWall.position.set(0, 0.72, -0.42);
      group.add(innerWall);

      // 3. Thick rounded cream ceramic rim wrapping the scoop bowl
      const lip = new THREE.Mesh(this.trackGeo(new THREE.TorusGeometry(0.93, 0.075, 10, 28)), creamCeramicMat);
      lip.rotation.x = Math.PI * 0.5;
      lip.scale.set(0.94, 1.31, 1);
      lip.position.set(0, 0.71, -0.42);
      group.add(lip);

      // 4. Seamless upward-curved Peranakan ceramic tail handle sweeping behind the rider (+Z)!
      // Build top painted face + thick matching cream ceramic underside & side walls from the EXACT same curve
      const segs = 14;
      const tailPositions: number[] = [];
      const tailUvs: number[] = [];
      const tailIndices: number[] = [];
      const shellPositions: number[] = [];
      const shellIndices: number[] = [];
      const thickness = 0.11;

      for (let i = 0; i <= segs; i++) {
        const t = i / segs; // 0 = neck joining scoop (z=+0.50), 1 = rounded tip at back (z=+2.36)
        const z = 0.50 + t * 1.86;
        // Graceful classic Chinese soup spoon S-curve rising upward toward the back tip
        const y = 0.68 + Math.pow(t, 1.18) * 1.02;
        // Gently tapers wider near neck, slimmer mid-shaft, softly rounded tip
        const halfW = t > 0.88 ? Math.max(0.06, 0.25 * (1 - ((t - 0.88) / 0.12) * 0.62)) : 0.35 - t * 0.10;
        const rimW = halfW + 0.035;

        // Top painted Peranakan surface
        tailPositions.push(-halfW, y, z, halfW, y, z);
        tailUvs.push(0, t, 1, t);

        // Matching solid cream ceramic underside & side rails directly hugging the exact same curve!
        // 4 cross-section vertices per slice: [0: topLeft, 1: topRight, 2: botRight, 3: botLeft]
        shellPositions.push(
          -rimW, y - 0.015, z,
           rimW, y - 0.015, z,
           rimW * 0.84, y - thickness, z + 0.04,
          -rimW * 0.84, y - thickness, z + 0.04
        );

        if (i < segs) {
          const a = i * 2;
          const b = a + 1;
          const c = a + 2;
          const d = a + 3;
          tailIndices.push(a, c, b, b, c, d);

          const s0 = i * 4;
          const s1 = (i + 1) * 4;
          // Right side wall (1 -> 2)
          shellIndices.push(s0 + 1, s1 + 1, s0 + 2, s0 + 2, s1 + 1, s1 + 2);
          // Bottom underside (2 -> 3)
          shellIndices.push(s0 + 2, s1 + 2, s0 + 3, s0 + 3, s1 + 2, s1 + 3);
          // Left side wall (3 -> 0)
          shellIndices.push(s0 + 3, s1 + 3, s0 + 0, s0 + 0, s1 + 3, s1 + 0);
        }
      }
      // Close back tip cap of ceramic shell
      const last = segs * 4;
      shellIndices.push(last + 0, last + 1, last + 2, last + 0, last + 2, last + 3);

      const tailTopGeo = this.trackGeo(new THREE.BufferGeometry());
      tailTopGeo.setAttribute('position', new THREE.Float32BufferAttribute(tailPositions, 3));
      tailTopGeo.setAttribute('uv', new THREE.Float32BufferAttribute(tailUvs, 2));
      tailTopGeo.setIndex(tailIndices);
      tailTopGeo.computeVertexNormals();
      group.add(new THREE.Mesh(tailTopGeo, handleTopMat));

      const tailShellGeo = this.trackGeo(new THREE.BufferGeometry());
      tailShellGeo.setAttribute('position', new THREE.Float32BufferAttribute(shellPositions, 3));
      tailShellGeo.setIndex(shellIndices);
      tailShellGeo.computeVertexNormals();
      const shellMat = this.trackMat(
        new THREE.MeshStandardMaterial({ color: 0xfdf8e8, roughness: 0.18, metalness: 0.06, side: THREE.DoubleSide })
      );
      group.add(new THREE.Mesh(tailShellGeo, shellMat));

      // Rounded cream ceramic tip cap hugging the very top-back end cleanly
      const tipCap = new THREE.Mesh(this.trackGeo(new THREE.SphereGeometry(0.18, 12, 10)), creamCeramicMat);
      tipCap.scale.set(1.1, 0.36, 0.85);
      tipCap.position.set(0, 1.66, 2.36);
      tipCap.rotation.x = 0.56;
      group.add(tipCap);

      seatY = 0.44;
    }

    // Contact shadow disc grounded under every kart (prevents floating look)
    const shadow = new THREE.Mesh(
      this.trackGeo(new THREE.CircleGeometry(1.45, 20)),
      this.trackMat(
        new THREE.MeshBasicMaterial({
          map: this.contactShadowTex,
          transparent: true,
          opacity: 0.52,
          depthWrite: false,
        })
      )
    );
    shadow.rotation.x = -Math.PI * 0.5;
    shadow.position.y = 0.03;
    shadow.name = 'contact_shadow';
    group.add(shadow);

    return { group, seatY };
  }

  public buildRacerAssembly(charId: CharacterId, kartId: KartId): THREE.Group {
    const root = new THREE.Group();
    const { group: kart, seatY } = this.buildKart(kartId);
    const char = this.buildCharacter(charId);
    char.position.y = seatY;
    root.add(kart);
    root.add(char);
    return root;
  }

  // ---- OVERSIZED COMICAL LANE-BOUNDED OBSTACLES (shared template builders) ----

  public buildObstacleTemplate(kind: ObstacleKind): THREE.Group {
    const g = new THREE.Group();

    if (kind === 'cone') {
      const orange = this.trackMat(new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.4 }));
      const white = this.trackMat(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.3 }));
      const pupil = this.trackMat(new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.15 }));

      const base = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(1.55, 0.18, 1.55)), orange);
      base.position.y = 0.09;
      g.add(base);

      const cone = new THREE.Mesh(this.trackGeo(new THREE.ConeGeometry(0.68, 1.85, 14)), orange);
      cone.position.y = 1.02;
      g.add(cone);

      const stripe = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.32, 0.46, 0.34, 14)), white);
      stripe.position.y = 1.05;
      g.add(stripe);

      // Googly eyes
      for (const sx of [-0.22, 0.22]) {
        const eyeW = new THREE.Mesh(this.trackGeo(new THREE.SphereGeometry(0.18, 10, 10)), white);
        eyeW.position.set(sx, 1.48, 0.25);
        g.add(eyeW);
        const eyeP = new THREE.Mesh(this.trackGeo(new THREE.SphereGeometry(0.085, 8, 8)), pupil);
        eyeP.position.set(sx + (sx > 0 ? 0.04 : -0.02), 1.48, 0.40);
        g.add(eyeP);
      }
    } else if (kind === 'barrier') {
      const legMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.4, metalness: 0.5 }));
      const signMat = this.trackMat(
        new THREE.MeshStandardMaterial({ color: 0xffffff, map: this.stopLahTex, roughness: 0.35 })
      );

      for (const sx of [-0.95, 0.95]) {
        const leg = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.18, 1.55, 0.24)), legMat);
        leg.position.set(sx, 0.78, 0);
        g.add(leg);
      }
      const board = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(2.35, 0.92, 0.18)), signMat);
      board.position.set(0, 1.15, 0);
      g.add(board);
    } else if (kind === 'kopi_spill') {
      const kopiMat = this.trackMat(
        new THREE.MeshStandardMaterial({ color: 0x3b1f0b, roughness: 0.12, metalness: 0.2 })
      );
      const puddle = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(1.18, 1.24, 0.05, 18)), kopiMat);
      puddle.position.y = 0.04;
      g.add(puddle);

      // Cartoon yellow banana peel
      const bananaMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.35 }));
      for (let i = 0; i < 3; i++) {
        const ang = (i / 3) * Math.PI * 2;
        const peel = new THREE.Mesh(this.trackGeo(new THREE.CapsuleGeometry(0.11, 0.45, 4, 8)), bananaMat);
        peel.position.set(Math.cos(ang) * 0.28, 0.22, Math.sin(ang) * 0.28);
        peel.rotation.z = Math.cos(ang) * 0.85;
        peel.rotation.x = Math.sin(ang) * 0.85;
        g.add(peel);
      }

      // Tipped plastic kopi cup
      const cupMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.45 }));
      const cup = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.24, 0.18, 0.52, 12)), cupMat);
      cup.position.set(-0.55, 0.26, 0.22);
      cup.rotation.z = 1.35;
      g.add(cup);
    } else if (kind === 'durian_bin') {
      const binMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.45, metalness: 0.25 }));
      const durianMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0xa3e635, roughness: 0.65 }));

      const bin = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.76, 0.62, 1.45, 14)), binMat);
      bin.position.y = 0.72;
      g.add(bin);

      // Spiky durian cluster overflowing top
      for (const [dx, dy, dz] of [
        [0, 1.56, 0],
        [-0.36, 1.38, 0.22],
        [0.36, 1.38, -0.18],
      ]) {
        const d = new THREE.Mesh(this.trackGeo(new THREE.IcosahedronGeometry(0.36, 0)), durianMat);
        d.position.set(dx, dy, dz);
        g.add(d);
      }
    } else if (kind === 'speed_bump') {
      const bumpMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.4 }));
      const darkStripe = this.trackMat(new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.5 }));
      const springMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.22, metalness: 0.85 }));

      for (const sx of [-0.65, 0.65]) {
        const coil = new THREE.Mesh(this.trackGeo(new THREE.TorusGeometry(0.24, 0.06, 6, 14)), springMat);
        coil.rotation.x = Math.PI * 0.5;
        coil.position.set(sx, 0.18, 0);
        g.add(coil);
      }
      const bar = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.34, 0.34, 2.25, 12)), bumpMat);
      bar.rotation.z = Math.PI * 0.5;
      bar.position.y = 0.44;
      g.add(bar);
      for (const sx of [-0.6, 0, 0.6]) {
        const ring = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.36, 0.36, 0.24, 12)), darkStripe);
        ring.rotation.z = Math.PI * 0.5;
        ring.position.set(sx, 0.44, 0);
        g.add(ring);
      }
    } else {
      // Grounded Floor Mine Bomb: solid dark-iron spiky bomb seated directly on the road (NO sphere bubble!)
      const ironMat = this.trackMat(
        new THREE.MeshStandardMaterial({ color: 0x1e2430, roughness: 0.34, metalness: 0.78 })
      );
      const spikeMat = this.trackMat(
        new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.3, metalness: 0.72 })
      );
      const redGlowMat = this.trackMat(
        new THREE.MeshStandardMaterial({
          color: 0xef4444,
          emissive: 0xdc2626,
          emissiveIntensity: 1.15,
          roughness: 0.25,
        })
      );
      const sparkMat = this.trackMat(
        new THREE.MeshStandardMaterial({
          color: 0xfef08a,
          emissive: 0xff8a1f,
          emissiveIntensity: 1.4,
          roughness: 0.2,
        })
      );

      // Ground contact shadow + bright crimson danger ring right on the road surface
      const shadow = new THREE.Mesh(
        this.trackGeo(new THREE.CircleGeometry(1.06, 16)),
        this.trackMat(
          new THREE.MeshBasicMaterial({
            map: this.contactShadowTex,
            transparent: true,
            opacity: 0.7,
            depthWrite: false,
          })
        )
      );
      shadow.rotation.x = -Math.PI * 0.5;
      shadow.position.y = 0.025;
      g.add(shadow);

      const hazardRing = new THREE.Mesh(
        this.trackGeo(new THREE.RingGeometry(0.76, 0.98, 20)),
        redGlowMat
      );
      hazardRing.rotation.x = -Math.PI * 0.5;
      hazardRing.position.y = 0.04;
      g.add(hazardRing);

      // Heavy iron mine base flange seated flat on the road
      const baseFoot = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.58, 0.72, 0.16, 14)), spikeMat);
      baseFoot.position.y = 0.08;
      g.add(baseFoot);

      // Round dark-iron bomb sphere resting directly on base
      const bombBody = new THREE.Mesh(this.trackGeo(new THREE.SphereGeometry(0.60, 16, 14)), ironMat);
      bombBody.position.y = 0.62;
      g.add(bombBody);

      // 6 horizontal + 4 upper-diagonal mine detonator spikes with glowing red tips
      const spikeGeo = this.trackGeo(new THREE.CylinderGeometry(0.06, 0.12, 0.38, 8));
      const tipGeo = this.trackGeo(new THREE.SphereGeometry(0.09, 8, 8));
      for (let i = 0; i < 6; i++) {
        const ang = (i / 6) * Math.PI * 2;
        const dirX = Math.cos(ang);
        const dirZ = Math.sin(ang);
        const spike = new THREE.Mesh(spikeGeo, spikeMat);
        spike.position.set(dirX * 0.62, 0.62, dirZ * 0.62);
        spike.rotation.z = -dirX * Math.PI * 0.5;
        spike.rotation.x = dirZ * Math.PI * 0.5;
        g.add(spike);

        const tip = new THREE.Mesh(tipGeo, redGlowMat);
        tip.position.set(dirX * 0.82, 0.62, dirZ * 0.82);
        g.add(tip);
      }
      for (let i = 0; i < 4; i++) {
        const ang = (i / 4) * Math.PI * 2 + Math.PI * 0.25;
        const dirX = Math.cos(ang);
        const dirZ = Math.sin(ang);
        const tip = new THREE.Mesh(tipGeo, redGlowMat);
        tip.position.set(dirX * 0.56, 1.02, dirZ * 0.56);
        g.add(tip);
      }

      // Top bomb collar, fuse stem & glowing orange-yellow ignition spark
      const cap = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.20, 0.24, 0.18, 10)), spikeMat);
      cap.position.y = 1.22;
      g.add(cap);

      const fuse = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.045, 0.045, 0.28, 6)), sparkMat);
      fuse.position.set(0.04, 1.40, 0);
      fuse.rotation.z = -0.25;
      g.add(fuse);

      const spark = new THREE.Mesh(this.trackGeo(new THREE.OctahedronGeometry(0.17, 0)), sparkMat);
      spark.position.set(0.09, 1.56, 0);
      g.add(spark);
    }

    return g;
  }

  public buildRampTemplate(length: number): THREE.Group {
    const g = new THREE.Group();
    const rampHeight = 1.65;
    const rampWidth = 2.4;

    const rampMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: this.chevronRampTex,
        emissive: 0x38bdf8,
        emissiveIntensity: 0.35,
        roughness: 0.32,
      })
    );
    const bodyMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.45, metalness: 0.55 })
    );
    const sideMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0xff7a1a, emissive: 0xff5a00, emissiveIntensity: 0.48, roughness: 0.28 })
    );
    const lipMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x38bdf8, emissiveIntensity: 0.95, roughness: 0.2 })
    );

    // One-way launch wedge: low entry (y=0) at +Z (facing approaching player) -> high lip (y=1.65) at -Z (forward)
    // rotateY(+PI/2) maps (x, y, z) -> (z, y, -x), so x = -length/2 -> z = +length/2 (ground entry)
    // and x = +length/2 -> z = -length/2 (high launch lip).
    const shape = new THREE.Shape();
    shape.moveTo(-length * 0.5, 0);
    shape.lineTo(length * 0.5, 0);
    shape.lineTo(length * 0.5, rampHeight);
    shape.closePath();

    const geo = this.trackGeo(
      new THREE.ExtrudeGeometry(shape, { depth: rampWidth, bevelEnabled: false })
    );
    geo.translate(0, 0, -rampWidth * 0.5);
    geo.rotateY(Math.PI * 0.5);

    const wedgeMesh = new THREE.Mesh(geo, [sideMat, bodyMat]);
    g.add(wedgeMesh);

    // Single razor-sharp chevron turbo surface lying cleanly flush atop the wedge hypotenuse
    const slopeAngle = Math.atan2(rampHeight, length);
    const deckLen = Math.hypot(length, rampHeight);
    const deck = new THREE.Mesh(this.trackGeo(new THREE.PlaneGeometry(rampWidth - 0.16, deckLen)), rampMat);
    deck.position.set(0, rampHeight * 0.5 + 0.03, 0);
    deck.rotation.x = -Math.PI * 0.5 + slopeAngle;
    g.add(deck);

    // Glowing cyan launch lip bar at the top front edge (-Z) so launch direction is unmistakable
    const lipBar = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(rampWidth + 0.08, 0.14, 0.2)),
      lipMat
    );
    lipBar.position.set(0, rampHeight + 0.04, -length * 0.5 + 0.08);
    g.add(lipBar);

    return g;
  }

  public buildPowerUpTemplate(type: PowerUpType): THREE.Group {
    // Floating power-up pickup item enclosed in a glossy translucent sphere (no rotation)
    const g = new THREE.Group();
    const color =
      type === 'speed_boost' ? 0xff8a1f : type === 'bubble_mine' ? 0xef4444 : 0xa3e635;
    const sphereTint =
      type === 'speed_boost' ? 0xfdba74 : type === 'bubble_mine' ? 0xfca5a5 : 0xd9f99d;

    const darkCapMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.45, metalness: 0.65 })
    );
    const glowMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color,
        emissive: color,
        emissiveIntensity: 1.05,
        roughness: 0.22,
        metalness: 0.3,
      })
    );

    // Subtle grounded contact shadow & soft lane marker ring on asphalt below the floating sphere
    const shadow = new THREE.Mesh(
      this.trackGeo(new THREE.CircleGeometry(0.82, 16)),
      this.trackMat(
        new THREE.MeshBasicMaterial({
          map: this.contactShadowTex,
          transparent: true,
          opacity: 0.45,
          depthWrite: false,
        })
      )
    );
    shadow.rotation.x = -Math.PI * 0.5;
    shadow.position.y = 0.03;
    g.add(shadow);

    const floorHalo = new THREE.Mesh(
      this.trackGeo(new THREE.RingGeometry(0.56, 0.70, 20)),
      this.trackMat(
        new THREE.MeshBasicMaterial({
          color,
          transparent: true,
          opacity: 0.52,
          side: THREE.DoubleSide,
          depthWrite: false,
        })
      )
    );
    floorHalo.rotation.x = -Math.PI * 0.5;
    floorHalo.position.y = 0.04;
    g.add(floorHalo);

    // Child group animated smoothly up & down in RaceEngine.stepSimulation()
    const floatGroup = new THREE.Group();
    floatGroup.name = 'float_orb';
    floatGroup.position.y = 1.25;

    // 3D power-up emblem centered inside the floating sphere
    if (type === 'speed_boost') {
      const body = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.28, 0.32, 0.64, 12)), glowMat);
      body.position.y = -0.10;
      floatGroup.add(body);
      const cone = new THREE.Mesh(
        this.trackGeo(new THREE.ConeGeometry(0.30, 0.34, 12)),
        this.trackMat(new THREE.MeshStandardMaterial({ color: 0xfef08a, emissive: 0xff8a1f, emissiveIntensity: 0.8 }))
      );
      cone.position.y = 0.38;
      floatGroup.add(cone);
    } else if (type === 'bubble_mine') {
      const ironMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0x1e2430, roughness: 0.32, metalness: 0.78 }));
      const core = new THREE.Mesh(this.trackGeo(new THREE.SphereGeometry(0.36, 12, 10)), ironMat);
      core.position.y = -0.04;
      floatGroup.add(core);
      for (let i = 0; i < 4; i++) {
        const ang = (i / 4) * Math.PI * 2;
        const stud = new THREE.Mesh(this.trackGeo(new THREE.SphereGeometry(0.085, 6, 6)), glowMat);
        stud.position.set(Math.cos(ang) * 0.40, -0.04, Math.sin(ang) * 0.40);
        floatGroup.add(stud);
      }
      const spark = new THREE.Mesh(
        this.trackGeo(new THREE.OctahedronGeometry(0.13, 0)),
        this.trackMat(new THREE.MeshStandardMaterial({ color: 0xfef08a, emissive: 0xff8a1f, emissiveIntensity: 1.2 }))
      );
      spark.position.y = 0.42;
      floatGroup.add(spark);
    } else {
      const jar = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.32, 0.35, 0.64, 12)), glowMat);
      jar.position.y = -0.06;
      floatGroup.add(jar);
      const lid = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.22, 0.22, 0.14, 10)), darkCapMat);
      lid.position.y = 0.32;
      floatGroup.add(lid);
    }

    // Translucent glossy enclosing sphere around the floating power-up item
    const bubbleMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: sphereTint,
        emissive: color,
        emissiveIntensity: 0.42,
        roughness: 0.12,
        metalness: 0.08,
        transparent: true,
        opacity: 0.30,
        depthWrite: false,
      })
    );
    const outerSphere = new THREE.Mesh(this.trackGeo(new THREE.SphereGeometry(0.86, 18, 14)), bubbleMat);
    floatGroup.add(outerSphere);

    // Crisp white specular glint on the upper-left side of the sphere so it reads clearly at speed
    const glint = new THREE.Mesh(
      this.trackGeo(new THREE.SphereGeometry(0.12, 8, 6)),
      this.trackMat(
        new THREE.MeshBasicMaterial({
          color: 0xffffff,
          transparent: true,
          opacity: 0.72,
          depthWrite: false,
        })
      )
    );
    glint.scale.set(1.3, 0.75, 0.5);
    glint.position.set(-0.42, 0.46, 0.52);
    floatGroup.add(glint);

    g.add(floatGroup);
    return g;
  }

  public dispose(): void {
    this.textures.forEach((t) => t.dispose());
    this.geometries.forEach((g) => g.dispose());
    this.materials.forEach((m) => m.dispose());
    this.textures = [];
    this.geometries = [];
    this.materials = [];
  }
}
