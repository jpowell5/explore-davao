import * as THREE from 'three';

/**
 * Procedural Botanical Foliage Cutout Atlas & Native Mindanao Bark Textures
 *
 * 4-Quadrant 1024x1024 Alpha-Cutout Foliage Atlas (UV [0..1]^2):
 *  - Quadrant 0 (Top-Left,     u: 0.04..0.46, v: 0.54..0.96):
 *      Narra (*Pterocarpus indicus*) & Rain Tree / Acacia (*Samanea saman*) compound pinnate leaf boughs
 *  - Quadrant 1 (Top-Right,    u: 0.54..0.96, v: 0.54..0.96):
 *      Durian (*Durio zibethinus*), Mango & Mindanao Dipterocarp (*Shorea* / Lauan) glossy broadleaf clusters
 *  - Quadrant 2 (Bottom-Left,  u: 0.04..0.46, v: 0.04..0.46):
 *      Philippine Coconut (*Cocos nucifera*) & Royal Palm (*Roystonea regia*) pinnate frond with individual pinnae
 *  - Quadrant 3 (Bottom-Right, u: 0.54..0.96, v: 0.04..0.46):
 *      Mt. Apo Almaciga (*Agathis philippinensis*), Montane Conifer & Riparian Bamboo (*Bambusa*) feathery sprays
 *
 * Color texels are normalized around bright neutral-botanical luminance (0.58..1.0) with subtle golden-lime
 * midribs and shaded interior occlusion so `InstancedMesh.setColorAt` species tints multiply cleanly without
 * darkening canopies into mud. Custom alpha-coverage mipmaps preserve crisp leaf cutouts close up AND lush
 * full-canopy density at multi-kilometer regional distances.
 */

export type FoliageQuadrantId = 'compound' | 'broadleaf' | 'palmFrond' | 'montaneBamboo';

export interface UVRect {
  u0: number;
  v0: number;
  u1: number;
  v1: number;
}

export const FOLIAGE_ATLAS_UV: Record<FoliageQuadrantId, UVRect> = {
  // Note: Canvas Y=0 is top (V=1 in Three.js flipY=true)
  compound: { u0: 0.035, v0: 0.535, u1: 0.465, v1: 0.965 },
  broadleaf: { u0: 0.535, v0: 0.535, u1: 0.965, v1: 0.965 },
  palmFrond: { u0: 0.035, v0: 0.035, u1: 0.465, v1: 0.465 },
  montaneBamboo: { u0: 0.535, v0: 0.035, u1: 0.965, v1: 0.465 },
};

export interface BotanicalTextureSet {
  foliageMap: THREE.Texture;
  foliageBump: THREE.Texture;
  hardwoodBarkMap: THREE.Texture;
  hardwoodBarkBump: THREE.Texture;
  palmBarkMap: THREE.Texture;
  palmBarkBump: THREE.Texture;
}

function makePrng(seedInit: number): () => number {
  let s = seedInit >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0xffffffff;
  };
}

function createHeadlessDataTexture(
  w: number,
  h: number,
  fillRgba: (x: number, y: number, out: [number, number, number, number]) => void,
  srgb: boolean,
  repeat = false
): THREE.DataTexture {
  const data = new Uint8Array(w * h * 4);
  const px: [number, number, number, number] = [255, 255, 255, 255];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      fillRgba(x, y, px);
      const idx = (y * w + x) * 4;
      data[idx] = px[0];
      data[idx + 1] = px[1];
      data[idx + 2] = px[2];
      data[idx + 3] = px[3];
    }
  }
  const tex = new THREE.DataTexture(data, w, h, THREE.RGBAFormat);
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  if (repeat) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
  } else {
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
  }
  tex.needsUpdate = true;
  return tex;
}

/**
 * Builds alpha-coverage-boosted mipmaps for an RGBA foliage cutout canvas so
 * `alphaTest` silhouettes stay crisp up close AND never thin out at 1–4km distance.
 */
function buildCoveragePreservingMipmaps(
  baseCanvas: HTMLCanvasElement,
  alphaBoostPerMip = 1.14
): HTMLCanvasElement[] {
  const mips: HTMLCanvasElement[] = [baseCanvas];
  let prev = baseCanvas;
  let w = baseCanvas.width;
  let h = baseCanvas.height;

  while (w > 1 || h > 1) {
    const nw = Math.max(1, w >> 1);
    const nh = Math.max(1, h >> 1);
    const c = document.createElement('canvas');
    c.width = nw;
    c.height = nh;
    const ctx = c.getContext('2d');
    const prevCtx = prev.getContext('2d');
    if (!ctx || !prevCtx) break;

    const src = prevCtx.getImageData(0, 0, w, h).data;
    const dstImg = ctx.createImageData(nw, nh);
    const dst = dstImg.data;

    for (let y = 0; y < nh; y++) {
      for (let x = 0; x < nw; x++) {
        let rSum = 0;
        let gSum = 0;
        let bSum = 0;
        let aWeight = 0;
        let aSum = 0;
        let samples = 0;

        for (let dy = 0; dy < 2; dy++) {
          const sy = Math.min(h - 1, y * 2 + dy);
          for (let dx = 0; dx < 2; dx++) {
            const sx = Math.min(w - 1, x * 2 + dx);
            const si = (sy * w + sx) * 4;
            const a = src[si + 3];
            aSum += a;
            samples++;
            if (a > 12) {
              rSum += src[si] * a;
              gSum += src[si + 1] * a;
              bSum += src[si + 2] * a;
              aWeight += a;
            }
          }
        }

        const di = (y * nw + x) * 4;
        if (aWeight > 0) {
          dst[di] = Math.min(255, Math.round(rSum / aWeight));
          dst[di + 1] = Math.min(255, Math.round(gSum / aWeight));
          dst[di + 2] = Math.min(255, Math.round(bSum / aWeight));
        } else {
          dst[di] = 178;
          dst[di + 1] = 205;
          dst[di + 2] = 165;
        }
        const avgA = aSum / Math.max(1, samples);
        dst[di + 3] = Math.min(255, Math.round(avgA * alphaBoostPerMip));
      }
    }

    ctx.putImageData(dstImg, 0, 0);
    mips.push(c);
    prev = c;
    w = nw;
    h = nh;
  }

  return mips;
}

function drawPointedLeaflet(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  len: number,
  wid: number,
  angle: number,
  baseR: number,
  baseG: number,
  baseB: number,
  veinBright: number,
  dripTip = 0.25
) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(angle);

  const grad = ctx.createLinearGradient(0, -wid * 0.5, 0, wid * 0.5);
  grad.addColorStop(0, `rgb(${Math.min(255, baseR + 18)}, ${Math.min(255, baseG + 22)}, ${Math.min(255, baseB + 10)})`);
  grad.addColorStop(0.48, `rgb(${baseR}, ${baseG}, ${baseB})`);
  grad.addColorStop(1, `rgb(${Math.max(40, baseR - 24)}, ${Math.max(48, baseG - 22)}, ${Math.max(35, baseB - 20)})`);

  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.bezierCurveTo(len * 0.24, -wid * 0.58, len * (0.72 - dripTip * 0.2), -wid * 0.44, len, 0);
  ctx.bezierCurveTo(len * (0.72 - dripTip * 0.2), wid * 0.44, len * 0.24, wid * 0.58, 0, 0);
  ctx.closePath();
  ctx.fill();

  // Crisp botanical central midrib
  ctx.strokeStyle = `rgba(${Math.min(255, baseR + veinBright)}, ${Math.min(255, baseG + veinBright + 8)}, ${Math.min(255, baseB + Math.round(veinBright * 0.6))}, 0.88)`;
  ctx.lineWidth = Math.max(1.0, wid * 0.09);
  ctx.beginPath();
  ctx.moveTo(len * 0.04, 0);
  ctx.lineTo(len * 0.88, 0);
  ctx.stroke();

  ctx.restore();
}

/**
 * Generates the complete botanical texture suite (foliage cutout atlas + bump,
 * fissured tropical hardwood bark + bump, ringed coconut/royal palm bark + bump).
 */
export function createBotanicalTextures(maxAnisotropy = 4): BotanicalTextureSet {
  if (typeof document === 'undefined') {
    const foliageMap = createHeadlessDataTexture(
      64,
      64,
      (x, y, out) => {
        const edge = (x % 32) < 3 || (x % 32) > 28 || (y % 32) < 3 || (y % 32) > 28;
        out[0] = 205;
        out[1] = 232;
        out[2] = 188;
        out[3] = edge ? 0 : 255;
      },
      true,
      false
    );
    const foliageBump = createHeadlessDataTexture(
      64,
      64,
      (x, y, out) => {
        const v = 128 + ((x * 17 + y * 31) % 64);
        out[0] = v;
        out[1] = v;
        out[2] = v;
        out[3] = 255;
      },
      false,
      false
    );
    const hardwoodBarkMap = createHeadlessDataTexture(
      32,
      64,
      (_x, y, out) => {
        const v = 110 + ((y * 13) % 36);
        out[0] = v;
        out[1] = Math.round(v * 0.84);
        out[2] = Math.round(v * 0.68);
        out[3] = 255;
      },
      true,
      true
    );
    const hardwoodBarkBump = createHeadlessDataTexture(
      32,
      64,
      (x, _y, out) => {
        const v = 100 + ((x * 29) % 90);
        out[0] = v;
        out[1] = v;
        out[2] = v;
        out[3] = 255;
      },
      false,
      true
    );
    const palmBarkMap = createHeadlessDataTexture(
      32,
      64,
      (_x, y, out) => {
        const ring = y % 5 === 0 ? 168 : 132;
        out[0] = ring;
        out[1] = Math.round(ring * 0.92);
        out[2] = Math.round(ring * 0.8);
        out[3] = 255;
      },
      true,
      true
    );
    const palmBarkBump = createHeadlessDataTexture(
      32,
      64,
      (_x, y, out) => {
        const ring = y % 5 === 0 ? 210 : 118;
        out[0] = ring;
        out[1] = ring;
        out[2] = ring;
        out[3] = 255;
      },
      false,
      true
    );
    return {
      foliageMap,
      foliageBump,
      hardwoodBarkMap,
      hardwoodBarkBump,
      palmBarkMap,
      palmBarkBump,
    };
  }

  const SIZE = 1024;
  const HALF = SIZE / 2; // 512 per quadrant
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = SIZE;
  colorCanvas.height = SIZE;
  const ctx = colorCanvas.getContext('2d')!;
  ctx.clearRect(0, 0, SIZE, SIZE);

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = SIZE;
  bumpCanvas.height = SIZE;
  const bCtx = bumpCanvas.getContext('2d')!;
  bCtx.fillStyle = 'rgb(110, 110, 110)';
  bCtx.fillRect(0, 0, SIZE, SIZE);

  const rand = makePrng(904217);

  // ============================================================================
  // QUADRANT 0 (Canvas Top-Left: x=0..512, y=0..512 -> UV v=0.5..1.0):
  // Narra (*Pterocarpus indicus*) & Rain Tree (*Samanea saman*) Compound Leaf Bough
  // ============================================================================
  {
    ctx.save();
    ctx.beginPath();
    ctx.rect(12, 12, HALF - 24, HALF - 24);
    ctx.clip();

    const cx = HALF * 0.5;
    const cy = HALF * 0.54;

    // 1. Deep shaded interior leaf mass + crisp sunlit outer compound pinnate sprays
    for (let layer = 0; layer < 2; layer++) {
      const count = layer === 0 ? 12 : 16;
      for (let s = 0; s < count; s++) {
        const sprayAng = (s / count) * Math.PI * 2 + layer * 0.24 + (rand() - 0.5) * 0.18;
        const startR = layer === 0 ? 6 + rand() * 22 : 38 + rand() * 54;
        const rachisLen = layer === 0 ? 100 + rand() * 42 : 118 + rand() * 52;
        const sx = cx + Math.cos(sprayAng) * startR;
        const sy = cy + Math.sin(sprayAng) * startR * 0.92;
        const ex = sx + Math.cos(sprayAng) * rachisLen;
        const ey = sy + Math.sin(sprayAng) * rachisLen * 0.92;

        // Woody olive-brown compound leaf stem (rachis)
        ctx.strokeStyle = layer === 0 ? 'rgba(92, 78, 52, 0.94)' : 'rgba(148, 138, 88, 0.96)';
        ctx.lineWidth = layer === 0 ? 3.2 : 2.2;
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(ex, ey);
        ctx.stroke();

        // Pairs of pinnate oval Narra/Acacia leaflets along rachis + terminal leaflet
        const pairs = 5 + Math.floor(rand() * 3);
        for (let p = 1; p <= pairs; p++) {
          const t = p / (pairs + 0.65);
          const px = sx + (ex - sx) * t;
          const py = sy + (ey - sy) * t;
          const taper = Math.sin(t * Math.PI * 0.88 + 0.2);
          const lLen = (layer === 0 ? 34 : 30) * (0.68 + 0.44 * taper);
          const lWid = (layer === 0 ? 16 : 13.5) * (0.7 + 0.34 * taper);
          // Strong ambient-occlusion contrast between shaded inner layer and sunlit outer sprays
          const shade = layer === 0 ? 0.44 + rand() * 0.16 : 0.84 + rand() * 0.2;
          const rCol = Math.min(246, Math.round(176 * shade + rand() * 18));
          const gCol = Math.min(255, Math.round(222 * shade + rand() * 16));
          const bCol = Math.min(225, Math.round(142 * shade + rand() * 14));

          for (const side of [-1, 1]) {
            const leafAng = sprayAng + side * (0.72 + (1 - t) * 0.24) + (rand() - 0.5) * 0.12;
            drawPointedLeaflet(ctx, px, py, lLen, lWid, leafAng, rCol, gCol, bCol, 34, 0.18);
            drawPointedLeaflet(bCtx, px, py, lLen, lWid, leafAng, layer === 0 ? 132 : 195, layer === 0 ? 132 : 195, layer === 0 ? 132 : 195, 58, 0.18);
          }
        }
        // Terminal leaflet
        drawPointedLeaflet(
          ctx,
          ex * 0.96 + sx * 0.04,
          ey * 0.96 + sy * 0.04,
          27,
          13,
          sprayAng,
          208,
          244,
          168,
          34,
          0.22
        );
      }
    }
    ctx.restore();
  }

  // ============================================================================
  // QUADRANT 1 (Canvas Top-Right: x=512..1024, y=0..512 -> UV u=0.5..1, v=0.5..1):
  // Durian (*Durio zibethinus*), Mango & Dipterocarp (*Shorea*) Glossy Broadleaves
  // ============================================================================
  {
    ctx.save();
    ctx.beginPath();
    ctx.rect(HALF + 12, 12, HALF - 24, HALF - 24);
    ctx.clip();

    const cx = HALF + HALF * 0.5;
    const cy = HALF * 0.54;

    // Forked woody twigs
    ctx.strokeStyle = 'rgba(112, 84, 56, 0.96)';
    for (let b = 0; b < 9; b++) {
      const ba = (b / 9) * Math.PI * 2 + 0.15;
      ctx.lineWidth = 4.2;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + Math.cos(ba) * 145, cy + Math.sin(ba) * 145);
      ctx.stroke();
    }

    // 3 tiers: deep shaded rainforest interior, warm bronze-gold Durian undersides, sunlit glossy upper leaves
    const totalLeaves = 72;
    for (let i = 0; i < totalLeaves; i++) {
      const tier = i < 24 ? 0 : i < 38 ? 1 : 2;
      const ang = (i * 2.39996) + (rand() - 0.5) * 0.26; // golden-angle phyllotaxis
      const maxR = tier === 0 ? 112 : tier === 1 ? 152 : 164;
      const dist = Math.sqrt((i % 26) / 26) * maxR + (tier === 2 ? 14 : 0);
      const lx = cx + Math.cos(ang) * dist * 0.92;
      const ly = cy + Math.sin(ang) * dist * 0.88;
      const leafAng = ang + (rand() - 0.5) * 0.55;
      const lLen = (tier === 0 ? 64 : 58) + rand() * 22;
      const lWid = lLen * (0.34 + rand() * 0.08);

      let rCol: number;
      let gCol: number;
      let bCol: number;
      if (tier === 0) {
        // Deep rainforest shaded interior for strong 3D canopy self-shadowing
        rCol = 78 + Math.floor(rand() * 24);
        gCol = 114 + Math.floor(rand() * 26);
        bCol = 72 + Math.floor(rand() * 18);
      } else if (tier === 1) {
        // Characteristic coppery-gold underside glint of Davao Durian & Dipterocarp leaves
        rCol = 192 + Math.floor(rand() * 28);
        gCol = 184 + Math.floor(rand() * 24);
        bCol = 118 + Math.floor(rand() * 20);
      } else {
        // Sunlit glossy tropical broadleaf upper surface
        rCol = 182 + Math.floor(rand() * 36);
        gCol = 228 + Math.floor(rand() * 26);
        bCol = 148 + Math.floor(rand() * 24);
      }

      drawPointedLeaflet(ctx, lx, ly, lLen, lWid, leafAng, rCol, gCol, bCol, 38, 0.36);
      drawPointedLeaflet(
        bCtx,
        lx,
        ly,
        lLen,
        lWid,
        leafAng,
        tier === 0 ? 128 : 196,
        tier === 0 ? 128 : 196,
        tier === 0 ? 128 : 196,
        64,
        0.36
      );
    }
    ctx.restore();
  }

  // ============================================================================
  // QUADRANT 2 (Canvas Bottom-Left: x=0..512, y=512..1024 -> UV u=0..0.5, v=0..0.5):
  // Authentic Coconut (*Cocos nucifera*) & Royal Palm Pinnate Frond
  // 22 separated pairs (19.8px pitch vs ~6.2px blade width = crisp ~13px sky gaps between leaflets!)
  // ============================================================================
  {
    ctx.save();
    ctx.beginPath();
    ctx.rect(12, HALF + 12, HALF - 24, HALF - 24);
    ctx.clip();

    const spineX = HALF * 0.5; // x = 256 -> u = 0.25
    const baseY = SIZE - 34;   // y = 990 -> v = 0.033
    const tipY = HALF + 32;    // y = 544 -> v = 0.469
    const frondSpanY = baseY - tipY; // 446px

    const pinnaePairs = 22;
    for (let p = 0; p < pinnaePairs; p++) {
      const t = p / (pinnaePairs - 1); // 0 = base, 1 = tip
      const py = baseY - t * frondSpanY * 0.96;

      // Envelope: narrow near petiole base, widest at 25..65%, tapering cleanly to tip
      const env =
        t < 0.1
          ? 0.38 + (t / 0.1) * 0.62
          : Math.pow(Math.max(0.08, Math.sin((t * 0.86 + 0.12) * Math.PI)), 0.68);
      const pinnaLen = 208 * env * (0.94 + rand() * 0.1);
      // Narrow individual leaflet blade (~5.2..7.0px) so ~12.8px transparent sky separates every leaflet!
      const pinnaWid = 5.2 + (1 - t) * 1.8;

      // Pinnae sweep forward toward the tip increasingly near the apex
      const sweepUp = 0.22 + t * 0.72;

      for (const side of [-1, 1]) {
        const jitter = (rand() - 0.5) * 0.045;
        const ang = side === 1 ? -sweepUp + jitter : Math.PI + sweepUp + jitter;
        // Alternate slightly sunlit vs shaded pinnae along rachis for unmistakable feathery 3D texture
        const altShade = (p % 2 === 0 ? 1.0 : 0.84) * (0.88 + Math.sin(t * Math.PI) * 0.16);
        const rCol = Math.min(245, Math.round(174 * altShade + (t < 0.16 ? 24 : 0)));
        const gCol = Math.min(255, Math.round(224 * altShade));
        const bCol = Math.min(220, Math.round(132 * altShade));

        ctx.save();
        ctx.translate(spineX + side * (2.5 * (1 - t * 0.65)), py);
        ctx.rotate(ang);

        // V-folded palm leaflet blade (sunlit upper half, rich shaded lower half)
        const pGrad = ctx.createLinearGradient(0, -pinnaWid * 0.55, 0, pinnaWid * 0.55);
        pGrad.addColorStop(0, `rgb(${Math.min(255, rCol + 28)}, ${Math.min(255, gCol + 22)}, ${Math.min(255, bCol + 14)})`);
        pGrad.addColorStop(0.48, `rgb(${rCol}, ${gCol}, ${bCol})`);
        pGrad.addColorStop(1, `rgb(${Math.max(48, rCol - 54)}, ${Math.max(68, gCol - 48)}, ${Math.max(36, bCol - 40)})`);

        ctx.fillStyle = pGrad;
        ctx.beginPath();
        ctx.moveTo(0, -pinnaWid * 0.34);
        ctx.quadraticCurveTo(pinnaLen * 0.46, -pinnaWid * 0.52, pinnaLen, 0);
        ctx.quadraticCurveTo(pinnaLen * 0.46, pinnaWid * 0.52, 0, pinnaWid * 0.34);
        ctx.closePath();
        ctx.fill();

        // Central leaflet rib on bump map
        bCtx.save();
        bCtx.translate(spineX + side * 2.0, py);
        bCtx.rotate(ang);
        bCtx.strokeStyle = p % 2 === 0 ? 'rgb(218, 218, 218)' : 'rgb(172, 172, 172)';
        bCtx.lineWidth = pinnaWid * 0.55;
        bCtx.beginPath();
        bCtx.moveTo(0, 0);
        bCtx.lineTo(pinnaLen * 0.95, 0);
        bCtx.stroke();
        bCtx.restore();

        ctx.restore();
      }
    }

    // Terminal twin-tip pinnae at frond apex
    for (const side of [-1, 1]) {
      drawPointedLeaflet(
        ctx,
        spineX,
        tipY + 12,
        42,
        5.2,
        -Math.PI * 0.5 + side * 0.2,
        186,
        232,
        142,
        32,
        0.15
      );
    }

    // Central woody golden-olive palm rachis spine tapering from petiole to apex
    const rachisGrad = ctx.createLinearGradient(spineX, baseY, spineX, tipY);
    rachisGrad.addColorStop(0, 'rgb(178, 158, 92)');
    rachisGrad.addColorStop(0.45, 'rgb(176, 198, 112)');
    rachisGrad.addColorStop(1, 'rgb(168, 214, 128)');
    ctx.fillStyle = rachisGrad;
    ctx.beginPath();
    ctx.moveTo(spineX - 6.8, baseY);
    ctx.lineTo(spineX - 1.2, tipY);
    ctx.lineTo(spineX + 1.2, tipY);
    ctx.lineTo(spineX + 6.8, baseY);
    ctx.closePath();
    ctx.fill();

    bCtx.fillStyle = 'rgb(238, 238, 238)';
    bCtx.beginPath();
    ctx.moveTo(spineX - 6.5, baseY);
    bCtx.moveTo(spineX - 6.5, baseY);
    bCtx.lineTo(spineX - 1.2, tipY);
    bCtx.lineTo(spineX + 1.2, tipY);
    bCtx.lineTo(spineX + 6.5, baseY);
    bCtx.closePath();
    bCtx.fill();

    ctx.restore();
  }

  // ============================================================================
  // QUADRANT 3 (Canvas Bottom-Right: x=512..1024, y=512..1024 -> UV u=0.5..1, v=0..0.5):
  // Mt. Apo Almaciga (*Agathis*), Montane Conifer & Bamboo Lance-Leaf Fan Spray
  // ============================================================================
  {
    ctx.save();
    ctx.beginPath();
    ctx.rect(HALF + 12, HALF + 12, HALF - 24, HALF - 24);
    ctx.clip();

    const cx = HALF + HALF * 0.5;
    const baseY = SIZE - 42;

    // Fanning resinous branchlets from bottom-center upward
    const mainShoots = 9;
    for (let s = 0; s < mainShoots; s++) {
      const f = (s / (mainShoots - 1)) - 0.5; // -0.5 .. +0.5
      const shootAng = -Math.PI * 0.5 + f * 2.15;
      const shootLen = 285 + (1 - Math.abs(f)) * 95;
      const ex = cx + Math.cos(shootAng) * shootLen * 0.72;
      const ey = baseY + Math.sin(shootAng) * shootLen * 0.88;

      ctx.strokeStyle = 'rgba(116, 94, 64, 0.95)';
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.moveTo(cx, baseY - 12);
      ctx.lineTo(ex, ey);
      ctx.stroke();

      const whorls = 11;
      for (let w = 1; w <= whorls; w++) {
        const t = w / whorls;
        const wx = cx + (ex - cx) * t;
        const wy = (baseY - 12) + (ey - (baseY - 12)) * t;
        const needleLen = (58 - t * 20) * (0.85 + rand() * 0.28);
        const needleWid = 6.8 + (1 - t) * 2.2;
        const shade = (w % 2 === 0 ? 0.96 : 0.74) * (0.78 + t * 0.24);
        for (const side of [-1, 1]) {
          const na = shootAng + side * (0.52 + (1 - t) * 0.26) + (rand() - 0.5) * 0.12;
          const rCol = Math.round((152 + rand() * 34) * shade);
          const gCol = Math.round((208 + rand() * 32) * shade);
          const bCol = Math.round((138 + rand() * 24) * shade);
          drawPointedLeaflet(ctx, wx, wy, needleLen, needleWid, na, rCol, gCol, bCol, 32, 0.35);
          drawPointedLeaflet(bCtx, wx, wy, needleLen, needleWid, na, 185, 185, 185, 55, 0.35);
        }
      }
    }
    ctx.restore();
  }

  const foliageMap = new THREE.CanvasTexture(colorCanvas);
  foliageMap.colorSpace = THREE.SRGBColorSpace;
  foliageMap.wrapS = THREE.ClampToEdgeWrapping;
  foliageMap.wrapT = THREE.ClampToEdgeWrapping;
  foliageMap.mipmaps = buildCoveragePreservingMipmaps(colorCanvas, 1.05);
  foliageMap.generateMipmaps = false;
  foliageMap.minFilter = THREE.LinearMipmapLinearFilter;
  foliageMap.magFilter = THREE.LinearFilter;
  foliageMap.anisotropy = maxAnisotropy;
  foliageMap.needsUpdate = true;

  const foliageBump = new THREE.CanvasTexture(bumpCanvas);
  foliageBump.colorSpace = THREE.NoColorSpace;
  foliageBump.wrapS = THREE.ClampToEdgeWrapping;
  foliageBump.wrapT = THREE.ClampToEdgeWrapping;
  foliageBump.anisotropy = maxAnisotropy;
  foliageBump.needsUpdate = true;

  // ============================================================================
  // FISSURED TROPICAL HARDWOOD BARK (Narra / Dipterocarp / Durian, 256x512)
  // ============================================================================
  const hwCanvas = document.createElement('canvas');
  hwCanvas.width = 256;
  hwCanvas.height = 512;
  const hwCtx = hwCanvas.getContext('2d')!;

  const hwBumpCanvas = document.createElement('canvas');
  hwBumpCanvas.width = 256;
  hwBumpCanvas.height = 512;
  const hwBCtx = hwBumpCanvas.getContext('2d')!;

  hwCtx.fillStyle = '#7b634b';
  hwCtx.fillRect(0, 0, 256, 512);
  hwBCtx.fillStyle = 'rgb(135, 135, 135)';
  hwBCtx.fillRect(0, 0, 256, 512);

  for (let x = 0; x < 256; x += 3) {
    const ridge = Math.sin(x * 0.24) * 0.5 + Math.cos(x * 0.61) * 0.5;
    const lum = Math.round(108 + ridge * 28 + (rand() - 0.5) * 18);
    hwCtx.fillStyle = `rgb(${lum + 16}, ${Math.round(lum * 0.84)}, ${Math.round(lum * 0.65)})`;
    hwCtx.fillRect(x, 0, 3, 512);

    const bVal = Math.round(128 + ridge * 55);
    hwBCtx.fillStyle = `rgb(${bVal}, ${bVal}, ${bVal})`;
    hwBCtx.fillRect(x, 0, 3, 512);
  }

  // Longitudinal bark fissures & tropical lichen flecks
  for (let i = 0; i < 220; i++) {
    const fx = rand() * 256;
    const fy = rand() * 512;
    const fh = 28 + rand() * 76;
    hwCtx.strokeStyle = i % 3 === 0 ? 'rgba(44, 31, 20, 0.62)' : 'rgba(156, 134, 106, 0.35)';
    hwCtx.lineWidth = 1.4 + rand() * 2.4;
    hwCtx.beginPath();
    hwCtx.moveTo(fx, fy);
    hwCtx.lineTo(fx + (rand() - 0.5) * 7, fy + fh);
    hwCtx.stroke();

    hwBCtx.strokeStyle = i % 3 === 0 ? 'rgba(42, 42, 42, 0.85)' : 'rgba(218, 218, 218, 0.5)';
    hwBCtx.lineWidth = 1.6 + rand() * 2.2;
    hwBCtx.beginPath();
    hwBCtx.moveTo(fx, fy);
    hwBCtx.lineTo(fx + (rand() - 0.5) * 7, fy + fh);
    hwBCtx.stroke();
  }
  for (let m = 0; m < 48; m++) {
    const mx = rand() * 256;
    const my = rand() * 512;
    hwCtx.fillStyle = m % 2 === 0 ? 'rgba(132, 148, 108, 0.24)' : 'rgba(168, 158, 136, 0.22)';
    hwCtx.beginPath();
    hwCtx.ellipse(mx, my, 5 + rand() * 9, 8 + rand() * 14, rand() * Math.PI, 0, Math.PI * 2);
    hwCtx.fill();
  }

  const hardwoodBarkMap = new THREE.CanvasTexture(hwCanvas);
  hardwoodBarkMap.colorSpace = THREE.SRGBColorSpace;
  hardwoodBarkMap.wrapS = THREE.RepeatWrapping;
  hardwoodBarkMap.wrapT = THREE.RepeatWrapping;
  hardwoodBarkMap.anisotropy = maxAnisotropy;
  hardwoodBarkMap.needsUpdate = true;

  const hardwoodBarkBump = new THREE.CanvasTexture(hwBumpCanvas);
  hardwoodBarkBump.colorSpace = THREE.NoColorSpace;
  hardwoodBarkBump.wrapS = THREE.RepeatWrapping;
  hardwoodBarkBump.wrapT = THREE.RepeatWrapping;
  hardwoodBarkBump.anisotropy = maxAnisotropy;
  hardwoodBarkBump.needsUpdate = true;

  // ============================================================================
  // RINGED COCONUT & ROYAL PALM TRUNK BARK (256x512)
  // ============================================================================
  const pmCanvas = document.createElement('canvas');
  pmCanvas.width = 256;
  pmCanvas.height = 512;
  const pmCtx = pmCanvas.getContext('2d')!;

  const pmBumpCanvas = document.createElement('canvas');
  pmBumpCanvas.width = 256;
  pmBumpCanvas.height = 512;
  const pmBCtx = pmBumpCanvas.getContext('2d')!;

  // Weathered silver-tan tropical coconut trunk base
  pmCtx.fillStyle = '#9a8b78';
  pmCtx.fillRect(0, 0, 256, 512);
  pmBCtx.fillStyle = 'rgb(128, 128, 128)';
  pmBCtx.fillRect(0, 0, 256, 512);

  // Fine fibrous vertical striation
  for (let x = 0; x < 256; x += 2) {
    const v = Math.round(142 + (rand() - 0.5) * 24);
    pmCtx.fillStyle = `rgba(${v + 12}, ${v + 2}, ${v - 14}, 0.55)`;
    pmCtx.fillRect(x, 0, 2, 512);
  }

  // Characteristic horizontal annular leaf-scar rings along the entire coconut/royal trunk!
  for (let y = 6; y < 512; y += 14) {
    const wave = (rand() - 0.5) * 2.5;
    pmCtx.strokeStyle = 'rgba(72, 58, 44, 0.72)';
    pmCtx.lineWidth = 3.2;
    pmCtx.beginPath();
    pmCtx.moveTo(0, y);
    pmCtx.bezierCurveTo(85, y + wave, 170, y - wave, 256, y);
    pmCtx.stroke();

    pmCtx.strokeStyle = 'rgba(196, 184, 164, 0.62)';
    pmCtx.lineWidth = 2.0;
    pmCtx.beginPath();
    pmCtx.moveTo(0, y + 3);
    pmCtx.bezierCurveTo(85, y + 3 + wave, 170, y + 3 - wave, 256, y + 3);
    pmCtx.stroke();

    pmBCtx.strokeStyle = 'rgb(52, 52, 52)';
    pmBCtx.lineWidth = 3.4;
    pmBCtx.beginPath();
    pmBCtx.moveTo(0, y);
    pmBCtx.lineTo(256, y);
    pmBCtx.stroke();

    pmBCtx.strokeStyle = 'rgb(218, 218, 218)';
    pmBCtx.lineWidth = 2.4;
    pmBCtx.beginPath();
    pmBCtx.moveTo(0, y + 3.2);
    pmBCtx.lineTo(256, y + 3.2);
    pmBCtx.stroke();
  }

  const palmBarkMap = new THREE.CanvasTexture(pmCanvas);
  palmBarkMap.colorSpace = THREE.SRGBColorSpace;
  palmBarkMap.wrapS = THREE.RepeatWrapping;
  palmBarkMap.wrapT = THREE.RepeatWrapping;
  palmBarkMap.anisotropy = maxAnisotropy;
  palmBarkMap.needsUpdate = true;

  const palmBarkBump = new THREE.CanvasTexture(pmBumpCanvas);
  palmBarkBump.colorSpace = THREE.NoColorSpace;
  palmBarkBump.wrapS = THREE.RepeatWrapping;
  palmBarkBump.wrapT = THREE.RepeatWrapping;
  palmBarkBump.anisotropy = maxAnisotropy;
  palmBarkBump.needsUpdate = true;

  return {
    foliageMap,
    foliageBump,
    hardwoodBarkMap,
    hardwoodBarkBump,
    palmBarkMap,
    palmBarkBump,
  };
}

/**
 * Helper to create a curved 3D botanical leaf-bough card mapped to a quadrant of the foliage atlas,
 * with spherical outward-radiating vertex normals from `crownCenter` so intersecting leaf boughs
 * shade smoothly as lush 3D crowns rather than flat crossed planes.
 */
export function createCurvedLeafBoughGeometry(opts: {
  width: number;
  length: number;
  archHeight: number;
  vFold?: number;
  quadrant: FoliageQuadrantId;
  localMatrix: THREE.Matrix4;
  crownCenter: THREE.Vector3;
  upBias?: number;
}): THREE.BufferGeometry {
  const {
    width,
    length,
    archHeight,
    vFold = 0.04,
    quadrant,
    localMatrix,
    crownCenter,
    upBias = 0.36,
  } = opts;
  const q = FOLIAGE_ATLAS_UV[quadrant];

  // 2x2 curved grid (9 vertices, 8 triangles) anchored at (0,0,0) base and arching along +Z
  const segX = 2;
  const segZ = 2;
  const pos: number[] = [];
  const norm: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];

  const vTmp = new THREE.Vector3();
  const nTmp = new THREE.Vector3();

  for (let iz = 0; iz <= segZ; iz++) {
    const tz = iz / segZ; // 0 = base, 1 = tip
    const archY = Math.sin(tz * Math.PI) * archHeight - tz * tz * archHeight * 0.42;
    const vCoord = q.v0 + tz * (q.v1 - q.v0);

    for (let ix = 0; ix <= segX; ix++) {
      const tx = ix / segX; // 0 .. 1
      const sx = (tx - 0.5) * width;
      const foldDrop = Math.abs(tx - 0.5) * 2 * vFold;
      vTmp.set(sx, archY - foldDrop, tz * length);
      vTmp.applyMatrix4(localMatrix);

      pos.push(vTmp.x, vTmp.y, vTmp.z);

      nTmp.subVectors(vTmp, crownCenter);
      nTmp.y += upBias;
      if (nTmp.lengthSq() < 1e-6) nTmp.set(0, 1, 0);
      else nTmp.normalize();
      norm.push(nTmp.x, nTmp.y, nTmp.z);

      const uCoord = q.u0 + tx * (q.u1 - q.u0);
      uv.push(uCoord, vCoord);
    }
  }

  const stride = segX + 1;
  for (let iz = 0; iz < segZ; iz++) {
    for (let ix = 0; ix < segX; ix++) {
      const a = iz * stride + ix;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  return geo;
}

/**
 * Helper to create a realistic 3-segment curved V-folded pinnate palm frond
 * mapped to the `palmFrond` quadrant (Quadrant 2) of the botanical atlas.
 */
export function createPinnatePalmFrondGeometry(opts: {
  length: number;
  width: number;
  riseAngle: number;
  droopAngle: number;
  azimuth: number;
  crownX: number;
  crownY: number;
  crownZ?: number;
  roll?: number;
}): THREE.BufferGeometry {
  const {
    length,
    width,
    riseAngle,
    droopAngle,
    azimuth,
    crownX,
    crownY,
    crownZ = 0,
    roll = 0,
  } = opts;
  const q = FOLIAGE_ATLAS_UV.palmFrond;

  // 2 segments across X (left leaflet wing -> central rachis spine -> right leaflet wing)
  // 4 segments along Z (smooth parabolic arch from crownshaft to drooping frond tip)
  const segX = 2;
  const segZ = 4;
  const pos: number[] = [];
  const norm: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];

  const rotMat = new THREE.Matrix4();
  const euler = new THREE.Euler(0, azimuth, roll, 'YXZ');
  rotMat.makeRotationFromEuler(euler);

  const vTmp = new THREE.Vector3();
  const nTmp = new THREE.Vector3();
  const crownCenter = new THREE.Vector3(crownX, crownY - 0.12, crownZ);

  for (let iz = 0; iz <= segZ; iz++) {
    const t = iz / segZ; // 0 = petiole at crown, 1 = frond apex
    // Parabolic arch: rises initially by `riseAngle`, then gravity bends it down by `droopAngle`
    const pitchAtT = riseAngle * (1 - t * 0.85) - droopAngle * t * t;
    const horizR = length * (t * 0.92 + 0.08 * Math.sin(t * Math.PI * 0.5)) * Math.cos(pitchAtT * 0.55);
    const vertY = length * (Math.sin(riseAngle) * t * (1 - 0.52 * t) - Math.sin(droopAngle) * 0.48 * t * t * t);

    // Pinnae width envelope along frond
    const wScale = t < 0.1 ? 0.35 + (t / 0.1) * 0.65 : Math.sin((t * 0.85 + 0.12) * Math.PI);
    const halfW = width * 0.5 * Math.max(0.18, wScale);
    const vDrop = halfW * 0.34; // realistic downward V-fold of coconut pinnae from central rachis

    const vCoord = q.v0 + t * (q.v1 - q.v0);

    for (let ix = 0; ix <= segX; ix++) {
      const tx = ix / segX; // 0 = left edge, 0.5 = spine, 1 = right edge
      const lx = (tx - 0.5) * 2 * halfW;
      const ly = vertY - Math.abs(tx - 0.5) * 2 * vDrop;
      const lz = horizR;

      vTmp.set(lx, ly, lz).applyMatrix4(rotMat);
      vTmp.x += crownX;
      vTmp.y += crownY;
      vTmp.z += crownZ;
      pos.push(vTmp.x, vTmp.y, vTmp.z);

      nTmp.subVectors(vTmp, crownCenter);
      nTmp.y += 0.45;
      nTmp.normalize();
      norm.push(nTmp.x, nTmp.y, nTmp.z);

      const uCoord = q.u0 + tx * (q.u1 - q.u0);
      uv.push(uCoord, vCoord);
    }
  }

  const stride = segX + 1;
  for (let iz = 0; iz < segZ; iz++) {
    for (let ix = 0; ix < segX; ix++) {
      const a = iz * stride + ix;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  return geo;
}

/**
 * Merges multiple BufferGeometries while preserving `position`, `normal`, and `uv` attributes.
 */
export function mergeBotanicalGeos(geos: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const pos: number[] = [];
  const norm: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  let vOffset = 0;

  for (const g of geos) {
    const p = g.attributes.position as THREE.BufferAttribute;
    const n = g.attributes.normal as THREE.BufferAttribute;
    const u = g.attributes.uv as THREE.BufferAttribute | undefined;

    for (let i = 0; i < p.count; i++) {
      pos.push(p.getX(i), p.getY(i), p.getZ(i));
      norm.push(n.getX(i), n.getY(i), n.getZ(i));
      if (u) {
        uv.push(u.getX(i), u.getY(i));
      } else {
        uv.push(0.5, 0.5);
      }
    }

    if (g.index) {
      for (let i = 0; i < g.index.count; i++) {
        idx.push(g.index.getX(i) + vOffset);
      }
    } else {
      for (let i = 0; i < p.count; i++) {
        idx.push(i + vOffset);
      }
    }

    vOffset += p.count;
    g.dispose();
  }

  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
  out.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  out.setIndex(idx);
  out.computeBoundingSphere();
  return out;
}
