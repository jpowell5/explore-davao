import * as THREE from 'three';

export const TEXTURE_ATLAS_DETAIL_SIZE = 1024;

export interface FacadeTextureSet {
  map: THREE.CanvasTexture;
  emissiveMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
}

export interface CityTextureAtlas {
  glassTower: FacadeTextureSet;
  hotelTower: FacadeTextureSet;
  campusCorridor: FacadeTextureSet;
  commercialMidrise: FacadeTextureSet;
  retailSolid: FacadeTextureSet;
  tropicalResidential: FacadeTextureSet;
  rooftopMap: THREE.CanvasTexture;
  rooftopNormalMap: THREE.CanvasTexture;
  rooftopRoughnessMap: THREE.CanvasTexture;
  corrugatedRoofMap: THREE.CanvasTexture;
  corrugatedRoofNormalMap: THREE.CanvasTexture;
  corrugatedRoofRoughnessMap: THREE.CanvasTexture;
  clayTileRoofMap: THREE.CanvasTexture;
  clayTileRoofNormalMap: THREE.CanvasTexture;
  clayTileRoofRoughnessMap: THREE.CanvasTexture;
  asphaltRoadMap: THREE.CanvasTexture;
  asphaltRoadEmissiveMap: THREE.CanvasTexture;
  intersectionAsphaltMap: THREE.CanvasTexture;
  sidewalkMap: THREE.CanvasTexture;
  sidewalkNormalMap: THREE.CanvasTexture;
  sidewalkRoughnessMap: THREE.CanvasTexture;
  crosswalkMap: THREE.CanvasTexture;
  coastalHighwayMap: THREE.CanvasTexture;
  coastalHighwayEmissiveMap: THREE.CanvasTexture;
  parkTurfMap: THREE.CanvasTexture;
  terrainDetailMap: THREE.CanvasTexture;
  terrainDetailNormalMap: THREE.CanvasTexture;
  urbanGridMap: THREE.CanvasTexture;
  urbanGridNormalMap: THREE.CanvasTexture;
  urbanGridEmissiveMap: THREE.CanvasTexture;
  karstLimestoneMap: THREE.CanvasTexture;
  karstLimestoneNormalMap: THREE.CanvasTexture;
  karstLimestoneRoughnessMap: THREE.CanvasTexture;
  dispose: () => void;
}

function makeSeededRand(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0xffffffff;
  };
}

function clampByte(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : v | 0;
}

/**
 * Deterministic 3x3 Sobel operator converting a single-channel [0..255] heightfield into an
 * OpenGL RGB tangent-space normal map (`THREE.TangentSpaceNormalMap`, `THREE.NoColorSpace`).
 *
 * Sign convention with Three.js `CanvasTexture` (`flipY = true`):
 * - Image `x` increases left-to-right (`+U` = `+Tangent X`), so `nx = -dh/dx * scale`.
 * - Image `y` increases top-to-bottom while UV `v` increases bottom-to-top (`v = 1 - y/h`),
 *   so `dh/dv = -dh/dy` and `ny = -dh/dv * scale = +dh/dy * scale`. Thus a raised horizontal
 *   cornice or balcony rail (`height = 255` below `height = 0` at smaller `y`) produces `ny > 0`
 *   (`G > 128`, facing upward toward zenith sunlight) along its top ledge and `ny < 0` (`G < 128`)
 *   along its underside soffit.
 */
export function computeSobelTangentNormalRGBA(
  heightField: Uint8Array,
  width: number,
  height: number,
  strength = 2.6,
  clampY = false
): Uint8ClampedArray {
  const out = new Uint8ClampedArray(width * height * 4);
  const scale = strength / 1020;
  const wMask = (width & (width - 1)) === 0 ? width - 1 : -1;
  const hMask = !clampY && (height & (height - 1)) === 0 ? height - 1 : -1;

  for (let y = 0; y < height; y++) {
    const ym1 = clampY
      ? y > 0
        ? y - 1
        : 0
      : hMask >= 0
      ? (y - 1) & hMask
      : (y - 1 + height) % height;
    const yp1 = clampY
      ? y + 1 < height
        ? y + 1
        : height - 1
      : hMask >= 0
      ? (y + 1) & hMask
      : (y + 1) % height;

    const rowTop = ym1 * width;
    const rowMid = y * width;
    const rowBot = yp1 * width;

    for (let x = 0; x < width; x++) {
      const xm1 = wMask >= 0 ? (x - 1) & wMask : (x - 1 + width) % width;
      const xp1 = wMask >= 0 ? (x + 1) & wMask : (x + 1) % width;

      const tl = heightField[rowTop + xm1];
      const tm = heightField[rowTop + x];
      const tr = heightField[rowTop + xp1];
      const ml = heightField[rowMid + xm1];
      const mr = heightField[rowMid + xp1];
      const bl = heightField[rowBot + xm1];
      const bm = heightField[rowBot + x];
      const br = heightField[rowBot + xp1];

      const gx = tr + (mr << 1) + br - (tl + (ml << 1) + bl);
      const gy = bl + (bm << 1) + br - (tl + (tm << 1) + tr);

      const nx = -gx * scale;
      const ny = gy * scale;
      const invLen = 1 / Math.sqrt(nx * nx + ny * ny + 1);

      const dst = (rowMid + x) << 2;
      out[dst] = Math.round((nx * invLen * 0.5 + 0.5) * 255);
      out[dst + 1] = Math.round((ny * invLen * 0.5 + 0.5) * 255);
      out[dst + 2] = Math.round((invLen * 0.5 + 0.5) * 255);
      out[dst + 3] = 255;
    }
  }

  return out;
}

/**
 * Fast TypedArray surface micro-relief & micro-roughness synthesizer for 1024x1024 canvases:
 * Injects deterministic multi-scale mineral/plaster/metal grain into height & roughness maps
 * (preserving smooth glass panes below `protectSmoothBelowRoughness`) and converts the height
 * canvas into an OpenGL RGB tangent-space normal map canvas in ~4ms.
 */
function bakeMicroDetailAndNormalCanvas(options: {
  heightCanvas: HTMLCanvasElement;
  roughCanvas?: HTMLCanvasElement;
  albedoCanvas?: HTMLCanvasElement;
  seed: number;
  normalStrength: number;
  heightGrainAmp: number;
  roughGrainAmp?: number;
  albedoGrainAmp?: number;
  protectSmoothBelowRoughness?: number;
  clampY?: boolean;
}): HTMLCanvasElement {
  const {
    heightCanvas,
    roughCanvas,
    albedoCanvas,
    seed,
    normalStrength,
    heightGrainAmp,
    roughGrainAmp = 0,
    albedoGrainAmp = 0,
    protectSmoothBelowRoughness = -1,
    clampY = false,
  } = options;

  const w = heightCanvas.width;
  const h = heightCanvas.height;
  const hCtx = heightCanvas.getContext('2d')!;
  const hData = hCtx.getImageData(0, 0, w, h).data;
  const heightField = new Uint8Array(w * h);

  const rCtx = roughCanvas ? roughCanvas.getContext('2d')! : null;
  const rImg = rCtx ? rCtx.getImageData(0, 0, w, h) : null;
  const rData = rImg ? rImg.data : null;

  const aCtx =
    albedoCanvas && albedoGrainAmp > 0 ? albedoCanvas.getContext('2d')! : null;
  const aImg = aCtx ? aCtx.getImageData(0, 0, w, h) : null;
  const aData = aImg ? aImg.data : null;

  // Precompute a small wrap-tileable 64x64 low-frequency blotch table for organic tropical patina
  const blotch = new Int8Array(64 * 64);
  let s = (seed ^ 0x9e3779b9) >>> 0;
  for (let i = 0; i < blotch.length; i++) {
    s = (s * 1664525 + 1013904223) >>> 0;
    blotch[i] = ((s >>> 24) & 0xff) - 128;
  }

  for (let y = 0; y < h; y++) {
    const by0 = (y >> 3) & 63;
    const by1 = (by0 + 1) & 63;
    const fy = y & 7;
    const rowOff = y * w;

    for (let x = 0; x < w; x++) {
      const idx = rowOff + x;
      const p4 = idx << 2;

      // Fast integer spatial hash + bilinear 8px patina blotch
      let hsh = (x * 374761393 + y * 668265263 + seed) >>> 0;
      hsh = Math.imul(hsh ^ (hsh >>> 13), 1274126177) >>> 0;
      const fine = ((hsh >>> 24) & 0xff) / 127.5 - 1.0;

      const bx0 = (x >> 3) & 63;
      const bx1 = (bx0 + 1) & 63;
      const fx = x & 7;
      const b00 = blotch[(by0 << 6) + bx0];
      const b10 = blotch[(by0 << 6) + bx1];
      const b01 = blotch[(by1 << 6) + bx0];
      const b11 = blotch[(by1 << 6) + bx1];
      const bTop = b00 * (8 - fx) + b10 * fx;
      const bBot = b01 * (8 - fx) + b11 * fx;
      const macro = (bTop * (8 - fy) + bBot * fy) / (128 * 64);

      const baseR = rData ? rData[p4 + 1] : 255;
      const isSmoothGlass =
        protectSmoothBelowRoughness >= 0 && baseR <= protectSmoothBelowRoughness;

      const hDelta = isSmoothGlass
        ? macro * (heightGrainAmp * 0.14)
        : fine * (heightGrainAmp * 0.62) + macro * (heightGrainAmp * 0.58);
      heightField[idx] = clampByte(Math.round(hData[p4] + hDelta));

      if (rData && roughGrainAmp > 0) {
        const rDelta = isSmoothGlass
          ? macro * Math.min(4.5, roughGrainAmp * 0.28) +
            fine * Math.min(2.0, roughGrainAmp * 0.12)
          : fine * (roughGrainAmp * 0.52) + macro * (roughGrainAmp * 0.72);
        let nextR = clampByte(Math.round(baseR + rDelta));
        if (isSmoothGlass && nextR > protectSmoothBelowRoughness) {
          nextR = protectSmoothBelowRoughness;
        }
        rData[p4] = nextR;
        rData[p4 + 1] = nextR;
        rData[p4 + 2] = nextR;
      }

      if (aData && albedoGrainAmp > 0 && !isSmoothGlass) {
        const aDelta = Math.round(
          fine * (albedoGrainAmp * 0.55) + macro * (albedoGrainAmp * 0.65)
        );
        aData[p4] = clampByte(aData[p4] + aDelta);
        aData[p4 + 1] = clampByte(aData[p4 + 1] + aDelta);
        aData[p4 + 2] = clampByte(aData[p4 + 2] + aDelta);
      }
    }
  }

  if (rCtx && rImg && roughGrainAmp > 0) {
    rCtx.putImageData(rImg, 0, 0);
  }
  if (aCtx && aImg && albedoGrainAmp > 0) {
    aCtx.putImageData(aImg, 0, 0);
  }

  const normalRGBA = computeSobelTangentNormalRGBA(
    heightField,
    w,
    h,
    normalStrength,
    clampY
  );
  const normalCanvas = document.createElement('canvas');
  normalCanvas.width = w;
  normalCanvas.height = h;
  const nCtx = normalCanvas.getContext('2d')!;
  const outImg = nCtx.createImageData(w, h);
  outImg.data.set(normalRGBA);
  nCtx.putImageData(outImg, 0, 0);
  return normalCanvas;
}

function finalizeTexture(
  canvas: HTMLCanvasElement,
  isColor: boolean,
  maxAnisotropy: number,
  repeatX = 1,
  repeatY = 1,
  clampT = false
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = clampT ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = Math.min(16, Math.max(1, maxAnisotropy));
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

function initFacadeCanvases(size = TEXTURE_ATLAS_DETAIL_SIZE) {
  const albedoC = document.createElement('canvas');
  const emissiveC = document.createElement('canvas');
  const roughC = document.createElement('canvas');
  const bumpC = document.createElement('canvas');
  albedoC.width = emissiveC.width = roughC.width = bumpC.width = size;
  albedoC.height = emissiveC.height = roughC.height = bumpC.height = size;
  const aCtx = albedoC.getContext('2d')!;
  const eCtx = emissiveC.getContext('2d')!;
  const rCtx = roughC.getContext('2d')!;
  const bCtx = bumpC.getContext('2d')!;
  eCtx.fillStyle = '#000000';
  eCtx.fillRect(0, 0, size, size);
  return { size, albedoC, emissiveC, roughC, bumpC, aCtx, eCtx, rCtx, bCtx };
}

/**
 * 1. 1024x1024 Sleek Curtain-Wall Skyscraper Facade (Aeon Towers, Vivaldi, 202 Peaklane, Landco, Topaz)
 *    Crisp extruded anodized aluminum vertical fin mullions, structural silicone gasket grooves,
 *    recessed spandrel mechanical louvers, and mirror-smooth double-glazed panes (`roughness ~ 0.07`)
 *    paired with a Sobel-derived RGB tangent-space normalMap!
 */
function createGlassCurtainSet(maxAnisotropy: number): FacadeTextureSet {
  const { size, albedoC, emissiveC, roughC, bumpC, aCtx, eCtx, rCtx, bCtx } =
    initFacadeCanvases(TEXTURE_ATLAS_DETAIL_SIZE);
  const S = size / 512;
  const rand = makeSeededRand(1019);

  aCtx.fillStyle = '#3c556d';
  aCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#5c5c5c';
  rCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#c8c8c8';
  bCtx.fillRect(0, 0, size, size);

  const rows = 10;
  const cols = 10;
  const rowH = size / rows;
  const colW = size / cols;

  for (let r = 0; r < rows; r++) {
    const y = r * rowH;
    const isGround = r === rows - 1;
    // Anodized aluminum spandrel beam + crisp top nose bevel & deep underside drip groove
    aCtx.fillStyle = '#283a4c';
    aCtx.fillRect(0, y, size, rowH * 0.21);
    aCtx.fillStyle = '#68829c';
    aCtx.fillRect(0, y + 1 * S, size, 2.5 * S);
    aCtx.fillStyle = 'rgba(10, 16, 24, 0.52)';
    aCtx.fillRect(0, y + rowH * 0.19, size, 2.5 * S);

    // Satin brushed-aluminum spandrel roughness vs raised 3D transom cap & shadow reveal
    rCtx.fillStyle = '#626262';
    rCtx.fillRect(0, y, size, rowH * 0.21);
    bCtx.fillStyle = '#f8f8f8';
    bCtx.fillRect(0, y, size, rowH * 0.045);
    bCtx.fillStyle = '#dcdcdc';
    bCtx.fillRect(0, y + rowH * 0.045, size, rowH * 0.115);
    bCtx.fillStyle = '#181818';
    bCtx.fillRect(0, y + rowH * 0.16, size, 3.2 * S);

    // Spandrel mechanical intake louver blades on mechanical floor band
    if (r === 3 || r === 7) {
      for (let ly = y + 3 * S; ly < y + rowH * 0.18; ly += 2.8 * S) {
        aCtx.fillStyle = 'rgba(16, 26, 36, 0.48)';
        aCtx.fillRect(0, ly, size, 1.2 * S);
        bCtx.fillStyle = '#e8e8e8';
        bCtx.fillRect(0, ly - 1.1 * S, size, 1.1 * S);
        bCtx.fillStyle = '#2a2a2a';
        bCtx.fillRect(0, ly, size, 1.3 * S);
        rCtx.fillStyle = '#787878';
        rCtx.fillRect(0, ly, size, 1.4 * S);
      }
    }

    const floorLitProb = isGround ? 0.88 : 0.38 + rand() * 0.42;
    for (let c = 0; c < cols; c++) {
      const x = c * colW;
      // Extruded vertical curtain-wall fin mullion + dark EPDM gasket channels on both sides
      aCtx.fillStyle = '#1d2b38';
      aCtx.fillRect(x, y, 4.2 * S, rowH);
      aCtx.fillStyle = '#748fa8';
      aCtx.fillRect(x + 0.7 * S, y, 2.6 * S, rowH);

      bCtx.fillStyle = '#202020';
      bCtx.fillRect(x, y, 4.4 * S, rowH);
      bCtx.fillStyle = '#ffffff';
      bCtx.fillRect(x + 0.8 * S, y, 2.6 * S, rowH);

      rCtx.fillStyle = '#585858';
      rCtx.fillRect(x, y, 4.2 * S, rowH);

      const wx = x + 3.4 * S;
      const wy = y + rowH * 0.21;
      const ww = colW - 6.8 * S;
      const wh = rowH * 0.75;

      const g = aCtx.createLinearGradient(wx, wy, wx, wy + wh);
      const bright = rand() > 0.45;
      g.addColorStop(0, bright ? '#84b4da' : '#6c9ec4');
      g.addColorStop(0.52, '#416d90');
      g.addColorStop(1, '#26455f');
      aCtx.fillStyle = g;
      aCtx.fillRect(wx, wy, ww, wh);

      // Subtle architectural low-E glass tint variation + crisp secondary transom & sub-mullion
      aCtx.fillStyle = 'rgba(220, 240, 255, 0.11)';
      aCtx.fillRect(wx + 2 * S, wy + 2 * S, ww * 0.36, wh * 0.42);
      aCtx.fillStyle = 'rgba(22, 36, 52, 0.68)';
      aCtx.fillRect(wx + ww * 0.5 - 0.9 * S, wy, 1.8 * S, wh);
      aCtx.fillRect(wx, wy + wh * 0.68, ww, 1.5 * S);

      // Ultra-smooth reflective low-E glass roughness (#111..#1a1a1a => 0.066..0.102) with per-pane variation!
      const paneRoughByte = 15 + Math.floor(rand() * 11);
      rCtx.fillStyle = `rgb(${paneRoughByte},${paneRoughByte},${paneRoughByte})`;
      rCtx.fillRect(wx, wy, ww, wh);
      // Satin aluminum secondary sub-mullion & transom bar roughness
      rCtx.fillStyle = '#5c5c5c';
      rCtx.fillRect(wx + ww * 0.5 - 0.9 * S, wy, 1.8 * S, wh);
      rCtx.fillRect(wx, wy + wh * 0.68, ww, 1.5 * S);

      // Recessed glass plane in heightfield + subtle thermal pillowing + raised sub-mullion & transom
      const pillowGrad = bCtx.createLinearGradient(wx, wy, wx + ww, wy + wh);
      const pBias = Math.round((rand() - 0.5) * 8);
      pillowGrad.addColorStop(0, `rgb(${56 + pBias},${56 + pBias},${56 + pBias})`);
      pillowGrad.addColorStop(0.5, `rgb(${64 + pBias},${64 + pBias},${64 + pBias})`);
      pillowGrad.addColorStop(1, `rgb(${54 + pBias},${54 + pBias},${54 + pBias})`);
      bCtx.fillStyle = pillowGrad;
      bCtx.fillRect(wx, wy, ww, wh);

      bCtx.fillStyle = '#dadada';
      bCtx.fillRect(wx + ww * 0.5 - 0.9 * S, wy, 1.8 * S, wh);
      bCtx.fillRect(wx, wy + wh * 0.68, ww, 1.5 * S);

      if (rand() < floorLitProb) {
        const roll = rand();
        const col = isGround
          ? '#ffd894'
          : roll < 0.42
          ? '#ffe5b0'
          : roll < 0.74
          ? '#d8ecff'
          : roll < 0.9
          ? '#ffc46b'
          : '#bfe0ff';
        eCtx.save();
        eCtx.globalAlpha = isGround ? 0.95 : 0.56 + rand() * 0.42;
        const eg = eCtx.createLinearGradient(wx, wy, wx, wy + wh);
        eg.addColorStop(0, col);
        eg.addColorStop(0.75, col);
        eg.addColorStop(1, isGround ? '#fff0cc' : 'rgba(255, 198, 118, 0.55)');
        eCtx.fillStyle = eg;
        eCtx.fillRect(wx + 1.5 * S, wy + 1.5 * S, ww - 3 * S, wh - 3 * S);
        if (!isGround && rand() < 0.38) {
          eCtx.fillStyle = 'rgba(18, 28, 42, 0.42)';
          eCtx.fillRect(
            wx + 1.5 * S,
            wy + 1.5 * S,
            ww - 3 * S,
            wh * (0.25 + rand() * 0.25)
          );
        }
        eCtx.fillStyle = 'rgba(20, 32, 46, 0.72)';
        eCtx.fillRect(wx + ww * 0.5 - 0.9 * S, wy + 1 * S, 1.8 * S, wh - 2 * S);
        eCtx.restore();
      }
    }
  }

  const normalC = bakeMicroDetailAndNormalCanvas({
    heightCanvas: bumpC,
    roughCanvas: roughC,
    seed: 10191,
    normalStrength: 2.85,
    heightGrainAmp: 5,
    roughGrainAmp: 12,
    protectSmoothBelowRoughness: 34,
  });

  return {
    map: finalizeTexture(albedoC, true, maxAnisotropy),
    emissiveMap: finalizeTexture(emissiveC, true, maxAnisotropy),
    roughnessMap: finalizeTexture(roughC, false, maxAnisotropy),
    normalMap: finalizeTexture(normalC, false, maxAnisotropy),
  };
}

/**
 * 2. 1024x1024 Articulated Residential Condo & Hotel Tower Facade
 *    (Marco Polo, Avida, Abreeza Place/Residences, Verdon Parc, One Oasis, Seda, Park Inn, Royal Mandaya)
 *    Deeply recessed balcony alcoves, projecting concrete slab noses, glass/stainless balustrades,
 *    vertical balusters, and louvered split-AC condenser grilles with Sobel normalMap & micro-roughness!
 */
function createCondoHotelFacadeSet(maxAnisotropy: number): FacadeTextureSet {
  const { size, albedoC, emissiveC, roughC, bumpC, aCtx, eCtx, rCtx, bCtx } =
    initFacadeCanvases(TEXTURE_ATLAS_DETAIL_SIZE);
  const S = size / 512;
  const rand = makeSeededRand(2029);

  aCtx.fillStyle = '#ebe6de';
  aCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#d2d2d2';
  rCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#d4d4d4';
  bCtx.fillRect(0, 0, size, size);

  const rows = 8;
  const cols = 6;
  const rowH = size / rows;
  const colW = size / cols;

  for (let r = 0; r < rows; r++) {
    const y = r * rowH;
    const isGround = r === rows - 1;

    // Projecting architectural concrete floor slab nose + crisp drip groove & soffit shadow
    aCtx.fillStyle = '#f6f3ed';
    aCtx.fillRect(0, y, size, rowH * 0.19);
    aCtx.fillStyle = 'rgba(12, 16, 22, 0.24)';
    aCtx.fillRect(0, y + rowH * 0.19, size, 5 * S);

    bCtx.fillStyle = '#ffffff';
    bCtx.fillRect(0, y, size, rowH * 0.175);
    bCtx.fillStyle = '#161616';
    bCtx.fillRect(0, y + rowH * 0.175, size, 4.5 * S);
    rCtx.fillStyle = '#d6d6d6';
    rCtx.fillRect(0, y, size, rowH * 0.2);

    for (let c = 0; c < cols; c++) {
      const x = c * colW;
      // Precast architectural concrete formwork joint score on structural piers
      aCtx.fillStyle = 'rgba(70, 66, 58, 0.18)';
      aCtx.fillRect(x, y + rowH * 0.2, 1.6 * S, rowH * 0.8);
      bCtx.fillStyle = '#787878';
      bCtx.fillRect(x, y + rowH * 0.2, 2.2 * S, rowH * 0.8);

      const padX = colW * 0.19;
      const wx = x + padX;
      const wy = y + rowH * 0.23;
      const ww = colW - padX * 2;
      const wh = rowH * 0.69;

      // Deep recessed balcony alcove ceiling soffit & side-wall cheek return
      if (!isGround) {
        aCtx.fillStyle = 'rgba(16, 22, 30, 0.38)';
        aCtx.fillRect(wx - 2.5 * S, wy - 2 * S, ww + 5 * S, 6.5 * S);
        aCtx.fillRect(wx - 2.5 * S, wy, 5 * S, wh);
        bCtx.fillStyle = '#181818';
        bCtx.fillRect(wx - 2.5 * S, wy - 1.5 * S, ww + 5 * S, wh * 0.72);
      }

      // Recessed sliding balcony glass doors
      const g = aCtx.createLinearGradient(wx, wy, wx, wy + wh);
      g.addColorStop(0, '#6a8ba4');
      g.addColorStop(0.55, '#456177');
      g.addColorStop(1, '#293d4d');
      aCtx.fillStyle = g;
      aCtx.fillRect(wx, wy, ww, wh);

      // Smooth sliding door glass roughness & deep recess height BEFORE drawing protruding balustrade
      const doorRough = 22 + Math.floor(rand() * 10);
      rCtx.fillStyle = `rgb(${doorRough},${doorRough},${doorRough})`;
      rCtx.fillRect(wx, wy, ww, wh * 0.62);
      bCtx.fillStyle = '#282828';
      bCtx.fillRect(wx, wy, ww, wh * 0.62);

      // Powder-coated center sliding door mullion & interlock stile
      aCtx.fillStyle = '#eae5dc';
      aCtx.fillRect(wx + ww * 0.5 - 1.5 * S, wy, 3 * S, wh);
      bCtx.fillStyle = '#8c8c8c';
      bCtx.fillRect(wx + ww * 0.5 - 1.5 * S, wy, 3 * S, wh * 0.62);
      rCtx.fillStyle = '#707070';
      rCtx.fillRect(wx + ww * 0.5 - 1.5 * S, wy, 3 * S, wh * 0.62);

      if (!isGround) {
        // Protruding cantilevered balcony glass balustrade + stainless top handrail + vertical balusters + slab Curb
        aCtx.fillStyle = 'rgba(150, 180, 202, 0.80)';
        aCtx.fillRect(wx - 3 * S, wy + wh * 0.61, ww + 6 * S, wh * 0.23);
        aCtx.fillStyle = '#e2ddd3';
        aCtx.fillRect(wx - 4 * S, wy + wh * 0.84, ww + 8 * S, wh * 0.16);
        aCtx.fillStyle = '#f8f9fb';
        aCtx.fillRect(wx - 4 * S, wy + wh * 0.585, ww + 8 * S, 2.8 * S);

        // Strong 3D protruding height profile on handrail, glass balustrade, balusters & cantilevered slab edge!
        bCtx.fillStyle = '#dedede';
        bCtx.fillRect(wx - 3 * S, wy + wh * 0.61, ww + 6 * S, wh * 0.23);
        bCtx.fillStyle = '#ffffff';
        bCtx.fillRect(wx - 4 * S, wy + wh * 0.585, ww + 8 * S, 3 * S);
        bCtx.fillRect(wx - 4 * S, wy + wh * 0.84, ww + 8 * S, wh * 0.16);

        rCtx.fillStyle = '#343434';
        rCtx.fillRect(wx - 3 * S, wy + wh * 0.59, ww + 6 * S, wh * 0.25);
        rCtx.fillStyle = '#cacaca';
        rCtx.fillRect(wx - 4 * S, wy + wh * 0.84, ww + 8 * S, wh * 0.16);

        for (let bx = wx; bx <= wx + ww + 0.5; bx += ww * 0.25) {
          aCtx.fillStyle = 'rgba(52, 62, 72, 0.52)';
          aCtx.fillRect(bx - 0.9 * S, wy + wh * 0.6, 1.8 * S, wh * 0.25);
          bCtx.fillStyle = '#f8f8f8';
          bCtx.fillRect(bx - 1 * S, wy + wh * 0.6, 2 * S, wh * 0.25);
          rCtx.fillStyle = '#545454';
          rCtx.fillRect(bx - 1 * S, wy + wh * 0.6, 2 * S, wh * 0.25);
        }
      }

      // Louvered AC condenser niche beside balcony on alternating bays
      if (!isGround && c % 2 === 1) {
        const lx = x + colW - padX + 3 * S;
        const lw = Math.max(5 * S, padX - 6 * S);
        aCtx.fillStyle = '#b4ada1';
        aCtx.fillRect(lx, wy + 3 * S, lw, wh * 0.52);
        rCtx.fillStyle = '#888888';
        rCtx.fillRect(lx, wy + 3 * S, lw, wh * 0.52);
        for (let sy = wy + 5 * S; sy < wy + wh * 0.52; sy += 3 * S) {
          aCtx.fillStyle = '#58544e';
          aCtx.fillRect(lx + 1 * S, sy, lw - 2 * S, 1.4 * S);
          bCtx.fillStyle = '#eaeaea';
          bCtx.fillRect(lx + 1 * S, sy - 1.2 * S, lw - 2 * S, 1.2 * S);
          bCtx.fillStyle = '#2e2e2e';
          bCtx.fillRect(lx + 1 * S, sy, lw - 2 * S, 1.5 * S);
        }
      }

      if (rand() < (isGround ? 0.88 : 0.54)) {
        eCtx.save();
        eCtx.globalAlpha = isGround ? 0.94 : 0.64 + rand() * 0.34;
        const roll = rand();
        const suiteCol = isGround
          ? '#ffdc9c'
          : roll < 0.62
          ? '#ffca74'
          : roll < 0.88
          ? '#ffe9be'
          : '#dceeff';
        eCtx.fillStyle = suiteCol;
        const litH = isGround ? wh * 0.88 : wh * 0.58;
        eCtx.fillRect(wx + 2 * S, wy + 2 * S, ww - 4 * S, litH);
        if (!isGround && rand() < 0.45) {
          eCtx.fillStyle = 'rgba(30, 24, 18, 0.38)';
          const paneW = (ww - 4 * S) * 0.46;
          eCtx.fillRect(
            rand() < 0.5 ? wx + 2 * S : wx + ww - 2 * S - paneW,
            wy + 2 * S,
            paneW,
            litH
          );
        }
        eCtx.fillStyle = 'rgba(28, 32, 38, 0.72)';
        eCtx.fillRect(wx + ww * 0.5 - 1.5 * S, wy + 2 * S, 3 * S, litH);
        eCtx.restore();
      }
    }
  }

  const normalC = bakeMicroDetailAndNormalCanvas({
    heightCanvas: bumpC,
    roughCanvas: roughC,
    albedoCanvas: albedoC,
    seed: 20291,
    normalStrength: 3.1,
    heightGrainAmp: 9,
    roughGrainAmp: 18,
    albedoGrainAmp: 5,
    protectSmoothBelowRoughness: 46,
  });

  return {
    map: finalizeTexture(albedoC, true, maxAnisotropy),
    emissiveMap: finalizeTexture(emissiveC, true, maxAnisotropy),
    roughnessMap: finalizeTexture(roughC, false, maxAnisotropy),
    normalMap: finalizeTexture(normalC, false, maxAnisotropy),
  };
}

/**
 * 3. 1024x1024 Philippine Institutional Campus, School & Hospital Exterior Corridor ("Pasilyo") Facade
 */
function createCampusCorridorSet(maxAnisotropy: number): FacadeTextureSet {
  const { size, albedoC, emissiveC, roughC, bumpC, aCtx, eCtx, rCtx, bCtx } =
    initFacadeCanvases(TEXTURE_ATLAS_DETAIL_SIZE);
  const S = size / 512;
  const rand = makeSeededRand(5107);

  aCtx.fillStyle = '#f2efe9';
  aCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#d8d8d8';
  rCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#b8b8b8';
  bCtx.fillRect(0, 0, size, size);

  const floors = 4;
  const cols = 6;
  const rowH = size / floors;
  const colW = size / cols;

  for (let r = 0; r < floors; r++) {
    const y = r * rowH;
    aCtx.fillStyle = '#f7f5f0';
    aCtx.fillRect(0, y, size, rowH * 0.18);
    aCtx.fillStyle = '#cfd6dc';
    aCtx.fillRect(0, y + rowH * 0.18, size, rowH * 0.44);
    aCtx.fillStyle = '#f0ede7';
    aCtx.fillRect(0, y + rowH * 0.62, size, rowH * 0.38);
    aCtx.fillStyle = 'rgba(0, 0, 0, 0.14)';
    aCtx.fillRect(0, y + rowH * 0.18, size, 4 * S);
    aCtx.fillRect(0, y + rowH * 0.62, size, 3 * S);

    bCtx.fillStyle = '#f6f6f6';
    bCtx.fillRect(0, y, size, rowH * 0.18);
    bCtx.fillStyle = '#262626';
    bCtx.fillRect(0, y + rowH * 0.18, size, 3.5 * S);
    bCtx.fillStyle = '#f2f2f2';
    bCtx.fillRect(0, y + rowH * 0.62, size, rowH * 0.38);
    bCtx.fillStyle = '#ffffff';
    bCtx.fillRect(0, y + rowH * 0.61, size, 3.5 * S);

    for (let c = 0; c < cols; c++) {
      const x = c * colW;
      aCtx.fillStyle = '#f6f4ef';
      aCtx.fillRect(x, y, colW * 0.16, rowH);
      bCtx.fillStyle = '#ffffff';
      bCtx.fillRect(x, y, colW * 0.16, rowH);
      rCtx.fillStyle = '#cecece';
      rCtx.fillRect(x, y, colW * 0.16, rowH);

      const wx = x + colW * 0.22;
      const wy = y + rowH * 0.24;
      const ww = colW * 0.7;
      const wh = rowH * 0.32;
      const g = aCtx.createLinearGradient(wx, wy, wx, wy + wh);
      g.addColorStop(0, '#627d92');
      g.addColorStop(1, '#3f5668');
      aCtx.fillStyle = g;
      aCtx.fillRect(wx, wy, ww, wh);
      aCtx.fillStyle = '#eae7e0';
      aCtx.fillRect(wx + ww * 0.33, wy, 2 * S, wh);
      aCtx.fillRect(wx + ww * 0.66, wy, 2 * S, wh);

      rCtx.fillStyle = '#282828';
      rCtx.fillRect(wx, wy, ww, wh);
      bCtx.fillStyle = '#484848';
      bCtx.fillRect(wx, wy, ww, wh);
      bCtx.fillStyle = '#cccccc';
      bCtx.fillRect(wx + ww * 0.33, wy, 2 * S, wh);
      bCtx.fillRect(wx + ww * 0.66, wy, 2 * S, wh);

      if (rand() < 0.45) {
        eCtx.save();
        eCtx.globalAlpha = 0.62;
        eCtx.fillStyle = '#eef6ff';
        eCtx.fillRect(wx + 2 * S, wy + 2 * S, ww - 4 * S, wh - 4 * S);
        eCtx.restore();
      }
    }
  }

  const normalC = bakeMicroDetailAndNormalCanvas({
    heightCanvas: bumpC,
    roughCanvas: roughC,
    albedoCanvas: albedoC,
    seed: 51071,
    normalStrength: 2.75,
    heightGrainAmp: 9,
    roughGrainAmp: 16,
    albedoGrainAmp: 5,
    protectSmoothBelowRoughness: 50,
  });

  return {
    map: finalizeTexture(albedoC, true, maxAnisotropy),
    emissiveMap: finalizeTexture(emissiveC, true, maxAnisotropy),
    roughnessMap: finalizeTexture(roughC, false, maxAnisotropy),
    normalMap: finalizeTexture(normalC, false, maxAnisotropy),
  };
}

/**
 * 4. 1024x1024 Davao Poblacion Streetfront Shophouse & Low-Rise Commercial Facade (2–4 Stories)
 */
function createCommercialShophouseSet(maxAnisotropy: number): FacadeTextureSet {
  const { size, albedoC, emissiveC, roughC, bumpC, aCtx, eCtx, rCtx, bCtx } =
    initFacadeCanvases(TEXTURE_ATLAS_DETAIL_SIZE);
  const S = size / 512;
  const rand = makeSeededRand(3041);

  aCtx.fillStyle = '#ebe5dc';
  aCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#dadada';
  rCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#d2d2d2';
  bCtx.fillRect(0, 0, size, size);

  const floors = 4;
  const cols = 5;
  const rowH = size / floors;
  const colW = size / cols;

  for (let r = 0; r < floors; r++) {
    const y = r * rowH;
    const isGround = r === floors - 1;

    // Molded concrete cornice / belt course + cast drip shadow
    aCtx.fillStyle = '#e4ddd2';
    aCtx.fillRect(0, y, size, 9 * S);
    aCtx.fillStyle = 'rgba(18, 22, 28, 0.22)';
    aCtx.fillRect(0, y + 9 * S, size, 3.5 * S);
    bCtx.fillStyle = '#ffffff';
    bCtx.fillRect(0, y, size, 8 * S);
    bCtx.fillStyle = '#202020';
    bCtx.fillRect(0, y + 8 * S, size, 3 * S);

    // Subtle plaster ashlar / hollow-block coursing relief across masonry wall
    for (let my = y + 14 * S; my < y + rowH - 4 * S; my += 14 * S) {
      aCtx.fillStyle = 'rgba(85, 78, 68, 0.068)';
      aCtx.fillRect(0, my, size, 1.1 * S);
      bCtx.fillStyle = '#b4b4b4';
      bCtx.fillRect(0, my, size, 1.3 * S);
    }

    if (isGround) {
      const signPalette = ['#9e2a24', '#1d5687', '#1e6946', '#b86e18', '#8a2c28'];
      for (let c = 0; c < cols; c++) {
        const x = c * colW;
        aCtx.fillStyle = '#dfd8cc';
        aCtx.fillRect(x, y + 9 * S, 8 * S, rowH - 9 * S);
        bCtx.fillStyle = '#f8f8f8';
        bCtx.fillRect(x, y + 9 * S, 8 * S, rowH - 9 * S);

        const sx = x + 10 * S;
        const sw = colW - 14 * S;
        aCtx.fillStyle = signPalette[c % signPalette.length];
        aCtx.fillRect(sx, y + 10 * S, sw, 16 * S);
        aCtx.strokeStyle = '#f4dfb4';
        aCtx.lineWidth = 1.6 * S;
        aCtx.strokeRect(sx + 1.5 * S, y + 11.5 * S, sw - 3 * S, 13 * S);
        aCtx.fillStyle = '#fff5dc';
        aCtx.fillRect(sx + sw * 0.16, y + 16 * S, sw * 0.68, 4 * S);
        bCtx.fillStyle = '#ffffff';
        bCtx.fillRect(sx, y + 10 * S, sw, 16 * S);
        rCtx.fillStyle = '#4c4c4c';
        rCtx.fillRect(sx, y + 10 * S, sw, 16 * S);

        const wx = x + colW * 0.13;
        const wy = y + 31 * S;
        const ww = colW * 0.74;
        const wh = rowH - 38 * S;
        if (c % 4 === 2) {
          // Ribbed galvanized roll-up hardware shutter bay
          aCtx.fillStyle = '#c2c7cc';
          aCtx.fillRect(wx, wy, ww, wh);
          rCtx.fillStyle = '#686868';
          rCtx.fillRect(wx, wy, ww, wh);
          for (let sy = wy + 4 * S; sy < wy + wh; sy += 5.5 * S) {
            aCtx.fillStyle = '#8e959c';
            aCtx.fillRect(wx, sy, ww, 2 * S);
            bCtx.fillStyle = '#323232';
            bCtx.fillRect(wx, sy, ww, 2.2 * S);
            bCtx.fillStyle = '#f2f2f2';
            bCtx.fillRect(wx, sy + 2.2 * S, ww, 2.2 * S);
          }
        } else {
          const g = aCtx.createLinearGradient(wx, wy, wx, wy + wh);
          g.addColorStop(0, '#6c8699');
          g.addColorStop(0.65, '#465a69');
          g.addColorStop(1, '#2f3e4a');
          aCtx.fillStyle = g;
          aCtx.fillRect(wx, wy, ww, wh);
          aCtx.fillStyle = '#e5dfd4';
          aCtx.fillRect(wx + ww * 0.5 - 1.5 * S, wy, 3 * S, wh);
          aCtx.fillRect(wx, wy + wh * 0.28, ww, 2 * S);
          rCtx.fillStyle = '#1b1b1b';
          rCtx.fillRect(wx, wy, ww, wh);
          bCtx.fillStyle = '#343434';
          bCtx.fillRect(wx, wy, ww, wh);
          bCtx.fillStyle = '#d0d0d0';
          bCtx.fillRect(wx + ww * 0.5 - 1.5 * S, wy, 3 * S, wh);
          if (rand() < 0.88) {
            eCtx.fillStyle = '#ffd991';
            eCtx.fillRect(wx + 2 * S, wy + 2 * S, ww - 4 * S, wh - 4 * S);
            eCtx.fillStyle = 'rgba(255, 214, 138, 0.72)';
            eCtx.fillRect(sx + 3 * S, y + 13 * S, sw - 6 * S, 10 * S);
          }
        }
      }
    } else {
      for (let c = 0; c < cols; c++) {
        const x = c * colW;
        aCtx.fillStyle = 'rgba(255, 252, 246, 0.34)';
        aCtx.fillRect(x, y + 9 * S, 6 * S, rowH - 9 * S);
        bCtx.fillStyle = '#f0f0f0';
        bCtx.fillRect(x, y + 9 * S, 6 * S, rowH - 9 * S);

        const padX = colW * 0.23;
        const wx = x + padX;
        const wy = y + rowH * 0.25;
        const ww = colW - padX * 2;
        const wh = rowH * 0.5;

        aCtx.fillStyle = '#f7f3ec';
        aCtx.fillRect(wx - 5 * S, wy - 6 * S, ww + 10 * S, 6 * S);
        aCtx.fillRect(wx - 4 * S, wy + wh, ww + 8 * S, 4.5 * S);
        aCtx.fillStyle = 'rgba(18, 22, 28, 0.24)';
        aCtx.fillRect(wx - 4 * S, wy, ww + 8 * S, 4 * S);
        bCtx.fillStyle = '#ffffff';
        bCtx.fillRect(wx - 5 * S, wy - 6 * S, ww + 10 * S, 6 * S);
        bCtx.fillRect(wx - 4 * S, wy + wh, ww + 8 * S, 4.5 * S);

        const g = aCtx.createLinearGradient(wx, wy, wx, wy + wh);
        g.addColorStop(0, '#688296');
        g.addColorStop(1, '#344654');
        aCtx.fillStyle = g;
        aCtx.fillRect(wx, wy, ww, wh);
        aCtx.fillStyle = '#ede8de';
        aCtx.fillRect(wx, wy + wh * 0.32, ww, 2 * S);
        aCtx.fillRect(wx + ww * 0.5 - 1.2 * S, wy, 2.4 * S, wh);

        rCtx.fillStyle = '#202020';
        rCtx.fillRect(wx, wy, ww, wh);
        bCtx.fillStyle = '#383838';
        bCtx.fillRect(wx, wy, ww, wh);
        bCtx.fillStyle = '#d4d4d4';
        bCtx.fillRect(wx + ww * 0.5 - 1.2 * S, wy, 2.4 * S, wh);

        if (rand() < 0.46) {
          eCtx.save();
          eCtx.globalAlpha = 0.7 + rand() * 0.28;
          eCtx.fillStyle = rand() < 0.74 ? '#ffd280' : '#e4f2ff';
          eCtx.fillRect(wx + 2 * S, wy + 2 * S, ww - 4 * S, wh - 4 * S);
          eCtx.fillStyle = 'rgba(30, 34, 40, 0.68)';
          eCtx.fillRect(wx + ww * 0.5 - 1.2 * S, wy + 2 * S, 2.4 * S, wh - 4 * S);
          eCtx.restore();
        }
      }
    }
  }

  const normalC = bakeMicroDetailAndNormalCanvas({
    heightCanvas: bumpC,
    roughCanvas: roughC,
    albedoCanvas: albedoC,
    seed: 30411,
    normalStrength: 2.9,
    heightGrainAmp: 10,
    roughGrainAmp: 18,
    albedoGrainAmp: 6,
    protectSmoothBelowRoughness: 44,
  });

  return {
    map: finalizeTexture(albedoC, true, maxAnisotropy),
    emissiveMap: finalizeTexture(emissiveC, true, maxAnisotropy),
    roughnessMap: finalizeTexture(roughC, false, maxAnisotropy),
    normalMap: finalizeTexture(normalC, false, maxAnisotropy),
  };
}

/**
 * 5. 1024x1024 Clean Solid Architectural Precast / ACP Retail, Mall, Warehouse, Church & Parking Cladding
 */
function createSolidArchitecturalSet(maxAnisotropy: number): FacadeTextureSet {
  const { size, albedoC, emissiveC, roughC, bumpC, aCtx, eCtx, rCtx, bCtx } =
    initFacadeCanvases(TEXTURE_ATLAS_DETAIL_SIZE);
  const S = size / 512;
  const rand = makeSeededRand(6211);

  aCtx.fillStyle = '#eeebe6';
  aCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#d6d6d6';
  rCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#dcdcdc';
  bCtx.fillRect(0, 0, size, size);

  const panelCols = 8;
  const panelRows = 6;
  const pw = size / panelCols;
  const ph = size / panelRows;

  for (let r = 0; r < panelRows; r++) {
    for (let c = 0; c < panelCols; c++) {
      const x = c * pw;
      const y = r * ph;
      const shade = (rand() - 0.5) * 12;
      const v = Math.round(237 + shade);
      aCtx.fillStyle = `rgb(${v},${v - 2},${v - 5})`;
      aCtx.fillRect(x + 1 * S, y + 1 * S, pw - 2 * S, ph - 2 * S);

      const panelRough = Math.round(206 + (rand() - 0.5) * 24);
      rCtx.fillStyle = `rgb(${panelRough},${panelRough},${panelRough})`;
      rCtx.fillRect(x + 1 * S, y + 1 * S, pw - 2 * S, ph - 2 * S);

      if (r >= 1 && r <= 3) {
        for (let fx = x + 6 * S; fx < x + pw - 4 * S; fx += 8 * S) {
          aCtx.fillStyle = 'rgba(255, 255, 255, 0.24)';
          aCtx.fillRect(fx, y + 3 * S, 2 * S, ph - 6 * S);
          aCtx.fillStyle = 'rgba(70, 76, 84, 0.11)';
          aCtx.fillRect(fx + 2 * S, y + 3 * S, 2 * S, ph - 6 * S);
          bCtx.fillStyle = '#f6f6f6';
          bCtx.fillRect(fx, y + 3 * S, 2.5 * S, ph - 6 * S);
          bCtx.fillStyle = '#9e9e9e';
          bCtx.fillRect(fx + 2.5 * S, y + 3 * S, 2.5 * S, ph - 6 * S);
        }
      }
    }
  }

  aCtx.fillStyle = 'rgba(76, 82, 92, 0.26)';
  bCtx.fillStyle = '#383838';
  for (let c = 1; c < panelCols; c++) {
    aCtx.fillRect(c * pw - 1 * S, 0, 2.2 * S, size);
    bCtx.fillRect(c * pw - 1.5 * S, 0, 3 * S, size);
  }
  for (let r = 1; r < panelRows; r++) {
    aCtx.fillRect(0, r * ph - 1 * S, size, 2.2 * S);
    bCtx.fillRect(0, r * ph - 1.5 * S, size, 3 * S);
  }

  aCtx.fillStyle = 'rgba(72, 84, 98, 0.30)';
  aCtx.fillRect(0, ph * 0.38, size, 12 * S);
  bCtx.fillStyle = '#282828';
  for (let ly = ph * 0.38 + 1 * S; ly < ph * 0.38 + 12 * S; ly += 3 * S) {
    bCtx.fillRect(0, ly, size, 1.6 * S);
  }

  aCtx.fillStyle = '#dad6ce';
  aCtx.fillRect(0, size - 44 * S, size, 44 * S);
  bCtx.fillStyle = '#ededed';
  bCtx.fillRect(0, size - 44 * S, size, 44 * S);
  for (let c = 1; c < panelCols; c += 3) {
    const gx = c * pw + 6 * S;
    const gw = pw * 1.4;
    aCtx.fillStyle = '#5c768a';
    aCtx.fillRect(gx, size - 42 * S, gw, 36 * S);
    aCtx.fillStyle = '#e8e4dc';
    aCtx.fillRect(gx - 3 * S, size - 46 * S, gw + 6 * S, 4 * S);
    rCtx.fillStyle = '#242424';
    rCtx.fillRect(gx, size - 42 * S, gw, 36 * S);
    bCtx.fillStyle = '#323232';
    bCtx.fillRect(gx, size - 42 * S, gw, 36 * S);
    eCtx.fillStyle = '#ffe2a8';
    eCtx.fillRect(gx + 3 * S, size - 39 * S, gw - 6 * S, 30 * S);
  }
  eCtx.fillStyle = 'rgba(255, 222, 162, 0.52)';
  eCtx.fillRect(0, 10 * S, size, 5 * S);

  const normalC = bakeMicroDetailAndNormalCanvas({
    heightCanvas: bumpC,
    roughCanvas: roughC,
    albedoCanvas: albedoC,
    seed: 62111,
    normalStrength: 2.7,
    heightGrainAmp: 8,
    roughGrainAmp: 16,
    albedoGrainAmp: 5,
    protectSmoothBelowRoughness: 48,
  });

  return {
    map: finalizeTexture(albedoC, true, maxAnisotropy),
    emissiveMap: finalizeTexture(emissiveC, true, maxAnisotropy),
    roughnessMap: finalizeTexture(roughC, false, maxAnisotropy),
    normalMap: finalizeTexture(normalC, false, maxAnisotropy),
  };
}

/**
 * 6. 1024x1024 Authentic Filipino 1–2 Story Tropical Residential House & Samal Cottage Facade
 */
function createTropicalResidentialSet(maxAnisotropy: number): FacadeTextureSet {
  const { size, albedoC, emissiveC, roughC, bumpC, aCtx, eCtx, rCtx, bCtx } =
    initFacadeCanvases(TEXTURE_ATLAS_DETAIL_SIZE);
  const S = size / 512;
  const rand = makeSeededRand(4057);

  aCtx.fillStyle = '#f2ede4';
  aCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#dedede';
  rCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#d4d4d4';
  bCtx.fillRect(0, 0, size, size);

  const baseWeatherGrad = aCtx.createLinearGradient(0, size - 92 * S, 0, size - 30 * S);
  baseWeatherGrad.addColorStop(0, 'rgba(92, 84, 72, 0)');
  baseWeatherGrad.addColorStop(1, 'rgba(76, 68, 56, 0.16)');
  aCtx.fillStyle = baseWeatherGrad;
  aCtx.fillRect(0, size - 92 * S, size, 62 * S);

  const drawSoffitShadow = (topY: number, heightPx: number, alpha: number) => {
    const sg = aCtx.createLinearGradient(0, topY, 0, topY + heightPx);
    sg.addColorStop(0, `rgba(24, 28, 34, ${alpha})`);
    sg.addColorStop(0.55, `rgba(24, 28, 34, ${alpha * 0.35})`);
    sg.addColorStop(1, 'rgba(24, 28, 34, 0)');
    aCtx.fillStyle = sg;
    aCtx.fillRect(0, topY, size, heightPx);
  };
  drawSoffitShadow(12 * S, 28 * S, 0.24);
  drawSoffitShadow(size * 0.48 + 9 * S, 24 * S, 0.19);

  // Bottom concrete plinth skirt (UV v = 0..0.066)
  aCtx.fillStyle = '#c8c1b5';
  aCtx.fillRect(0, size - 34 * S, size, 34 * S);
  aCtx.fillStyle = '#b0a89b';
  aCtx.fillRect(0, size - 36 * S, size, 3 * S);
  bCtx.fillStyle = '#f2f2f2';
  bCtx.fillRect(0, size - 34 * S, size, 34 * S);
  rCtx.fillStyle = '#eeeeee';
  rCtx.fillRect(0, size - 34 * S, size, 34 * S);

  aCtx.fillStyle = '#e5dfd4';
  aCtx.fillRect(0, size * 0.48, size, 10 * S);
  aCtx.fillRect(0, 0, size, 13 * S);
  bCtx.fillStyle = '#fafafa';
  bCtx.fillRect(0, size * 0.48, size, 10 * S);
  bCtx.fillRect(0, 0, size, 13 * S);

  const bays = 3;
  const bayW = size / bays;

  const drawWindowWithCanopy = (
    wx: number,
    wy: number,
    ww: number,
    wh: number,
    litProb: number
  ) => {
    aCtx.fillStyle = '#faf7f2';
    aCtx.fillRect(wx - 8 * S, wy - 8 * S, ww + 16 * S, 7 * S);
    aCtx.fillRect(wx - 4 * S, wy + wh, ww + 8 * S, 5 * S);
    aCtx.fillStyle = 'rgba(18, 22, 28, 0.20)';
    aCtx.fillRect(wx - 6 * S, wy - 1 * S, ww + 12 * S, 5 * S);
    aCtx.fillStyle = 'rgba(60, 56, 48, 0.08)';
    aCtx.fillRect(wx - 3 * S, wy + wh + 5 * S, ww + 6 * S, 6 * S);
    bCtx.fillStyle = '#ffffff';
    bCtx.fillRect(wx - 8 * S, wy - 8 * S, ww + 16 * S, 7 * S);
    bCtx.fillRect(wx - 4 * S, wy + wh, ww + 8 * S, 5 * S);

    aCtx.fillStyle = '#f7f4ee';
    aCtx.fillRect(wx - 3 * S, wy - 1 * S, ww + 6 * S, wh + 2 * S);

    const g = aCtx.createLinearGradient(wx, wy, wx, wy + wh);
    g.addColorStop(0, '#5a7384');
    g.addColorStop(0.55, '#425766');
    g.addColorStop(1, '#2d3c47');
    aCtx.fillStyle = g;
    aCtx.fillRect(wx, wy, ww, wh);

    aCtx.fillStyle = '#ede8de';
    aCtx.fillRect(wx + ww * 0.5 - 1.5 * S, wy, 3 * S, wh);
    rCtx.fillStyle = '#222222';
    rCtx.fillRect(wx, wy, ww, wh);
    bCtx.fillStyle = '#484848';
    bCtx.fillRect(wx, wy, ww, wh);
    bCtx.fillStyle = '#d4d4d4';
    bCtx.fillRect(wx + ww * 0.5 - 1.5 * S, wy, 3 * S, wh);

    aCtx.fillStyle = 'rgba(235, 232, 224, 0.50)';
    for (let jy = wy + wh * 0.25; jy < wy + wh - 3 * S; jy += wh * 0.25) {
      aCtx.fillRect(wx, jy, ww, 1.3 * S);
      bCtx.fillStyle = '#888888';
      bCtx.fillRect(wx, jy, ww, 1.3 * S);
    }

    if (rand() < litProb + 0.1) {
      eCtx.save();
      eCtx.globalAlpha = 0.72 + rand() * 0.26;
      eCtx.fillStyle = rand() < 0.78 ? '#ffc66d' : '#ffe8b5';
      eCtx.fillRect(wx + 2 * S, wy + 2 * S, ww - 4 * S, wh - 4 * S);
      eCtx.fillStyle = 'rgba(36, 28, 20, 0.55)';
      eCtx.fillRect(wx + ww * 0.5 - 1.2 * S, wy + 2 * S, 2.4 * S, wh - 4 * S);
      eCtx.restore();
    }
  };

  for (let c = 0; c < bays; c++) {
    const bx = c * bayW;
    aCtx.fillStyle = 'rgba(255, 253, 248, 0.28)';
    aCtx.fillRect(bx, 13 * S, 6 * S, size - 47 * S);
    bCtx.fillStyle = '#e8e8e8';
    bCtx.fillRect(bx, 13 * S, 6 * S, size - 47 * S);

    const uw = bayW * 0.34;
    const uh = size * 0.16;
    const ux = bx + (bayW - uw) * 0.5;
    const uy = size * 0.16;
    drawWindowWithCanopy(ux, uy, uw, uh, 0.35);

    if (c === 1) {
      const dw = bayW * 0.24;
      const dh = size * 0.27;
      const dx = bx + (bayW - dw) * 0.5;
      const dy = size - 34 * S - dh;
      aCtx.fillStyle = '#faf7f2';
      aCtx.fillRect(dx - 11 * S, dy - 9 * S, dw + 22 * S, 8 * S);
      aCtx.fillStyle = 'rgba(18, 22, 28, 0.22)';
      aCtx.fillRect(dx - 9 * S, dy - 1 * S, dw + 18 * S, 5 * S);
      bCtx.fillStyle = '#ffffff';
      bCtx.fillRect(dx - 11 * S, dy - 9 * S, dw + 22 * S, 8 * S);
      aCtx.fillStyle = '#73482d';
      aCtx.fillRect(dx, dy, dw, dh);
      aCtx.strokeStyle = '#55321c';
      aCtx.lineWidth = 2 * S;
      aCtx.strokeRect(dx + 4 * S, dy + 5 * S, dw - 8 * S, dh * 0.42);
      aCtx.strokeRect(dx + 4 * S, dy + dh * 0.52, dw - 8 * S, dh * 0.4);
      bCtx.fillStyle = '#888888';
      bCtx.fillRect(dx, dy, dw, dh);
      bCtx.strokeStyle = '#525252';
      bCtx.lineWidth = 2 * S;
      bCtx.strokeRect(dx + 4 * S, dy + 5 * S, dw - 8 * S, dh * 0.42);
      bCtx.strokeRect(dx + 4 * S, dy + dh * 0.52, dw - 8 * S, dh * 0.4);
      rCtx.fillStyle = '#6c6c6c';
      rCtx.fillRect(dx, dy, dw, dh);
    } else {
      const gw = bayW * 0.36;
      const gh = size * 0.17;
      const gx = bx + (bayW - gw) * 0.5;
      const gy = size * 0.63;
      drawWindowWithCanopy(gx, gy, gw, gh, 0.48);
    }
  }

  const normalC = bakeMicroDetailAndNormalCanvas({
    heightCanvas: bumpC,
    roughCanvas: roughC,
    albedoCanvas: albedoC,
    seed: 40571,
    normalStrength: 2.65,
    heightGrainAmp: 12,
    roughGrainAmp: 20,
    albedoGrainAmp: 7,
    protectSmoothBelowRoughness: 44,
  });

  return {
    map: finalizeTexture(albedoC, true, maxAnisotropy),
    emissiveMap: finalizeTexture(emissiveC, true, maxAnisotropy),
    roughnessMap: finalizeTexture(roughC, false, maxAnisotropy),
    normalMap: finalizeTexture(normalC, false, maxAnisotropy),
  };
}

/**
 * 7. 1024x1024 Architectural Concrete/Membrane Flat Roof Albedo, Normal & Micro-Roughness Maps
 */
function createRooftopTextures(maxAnisotropy: number): {
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  const size = TEXTURE_ATLAS_DETAIL_SIZE;
  const S = size / 256;
  const c = document.createElement('canvas');
  const b = document.createElement('canvas');
  const r = document.createElement('canvas');
  c.width = b.width = r.width = size;
  c.height = b.height = r.height = size;
  const ctx = c.getContext('2d')!;
  const bCtx = b.getContext('2d')!;
  const rCtx = r.getContext('2d')!;
  const rand = makeSeededRand(9901);

  ctx.fillStyle = '#d6dade';
  ctx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#929292';
  bCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#d2d2d2';
  rCtx.fillRect(0, 0, size, size);

  const cell = 64 * S;
  for (let gy = 0; gy < 4; gy++) {
    for (let gx = 0; gx < 4; gx++) {
      const delta = Math.round((rand() - 0.5) * 14);
      const v = 214 + delta;
      ctx.fillStyle = `rgb(${v},${v + 2},${v + 4})`;
      ctx.fillRect(gx * cell + 1 * S, gy * cell + 1 * S, cell - 2 * S, cell - 2 * S);

      const rv = Math.round(202 + (rand() - 0.5) * 28);
      rCtx.fillStyle = `rgb(${rv},${rv},${rv})`;
      rCtx.fillRect(gx * cell + 1 * S, gy * cell + 1 * S, cell - 2 * S, cell - 2 * S);
    }
  }

  ctx.strokeStyle = 'rgba(82, 90, 100, 0.36)';
  ctx.lineWidth = 1.6 * S;
  bCtx.strokeStyle = '#282828';
  bCtx.lineWidth = 2.2 * S;
  for (let p = cell; p < size; p += cell) {
    ctx.beginPath();
    ctx.moveTo(p, 0);
    ctx.lineTo(p, size);
    ctx.moveTo(0, p);
    ctx.lineTo(size, p);
    ctx.stroke();

    bCtx.beginPath();
    bCtx.moveTo(p, 0);
    bCtx.lineTo(p, size);
    bCtx.moveTo(0, p);
    bCtx.lineTo(size, p);
    bCtx.stroke();

    ctx.fillStyle = 'rgba(248, 250, 252, 0.32)';
    ctx.fillRect(p + 1.5 * S, 0, 1.5 * S, size);
    ctx.fillRect(0, p + 1.5 * S, size, 1.5 * S);
    bCtx.fillStyle = '#d4d4d4';
    bCtx.fillRect(p + 1.8 * S, 0, 2 * S, size);
    bCtx.fillRect(0, p + 1.8 * S, size, 2 * S);
  }

  for (const [hx, hy] of [
    [24 * S, 24 * S],
    [156 * S, 156 * S],
  ] as const) {
    ctx.strokeStyle = 'rgba(72, 80, 90, 0.38)';
    ctx.lineWidth = 1.5 * S;
    ctx.strokeRect(hx, hy, 16 * S, 16 * S);
    bCtx.fillStyle = '#bebebe';
    bCtx.fillRect(hx, hy, 16 * S, 16 * S);
    bCtx.strokeStyle = '#303030';
    bCtx.lineWidth = 1.8 * S;
    bCtx.strokeRect(hx, hy, 16 * S, 16 * S);
    rCtx.fillStyle = '#929292';
    rCtx.fillRect(hx, hy, 16 * S, 16 * S);
  }

  const normalC = bakeMicroDetailAndNormalCanvas({
    heightCanvas: b,
    roughCanvas: r,
    albedoCanvas: c,
    seed: 99011,
    normalStrength: 2.55,
    heightGrainAmp: 14,
    roughGrainAmp: 24,
    albedoGrainAmp: 8,
  });

  return {
    map: finalizeTexture(c, true, maxAnisotropy),
    normalMap: finalizeTexture(normalC, false, maxAnisotropy),
    roughnessMap: finalizeTexture(r, false, maxAnisotropy),
  };
}

/**
 * 8. 1024x1024 Ribbed Corrugated GI Metal Sheet Roof Albedo, Sobel Tangent Normal & Micro-Roughness Maps
 *    Features continuous sinusoidal/trapezoidal standing-seam corrugation profiles across 40 ribs,
 *    overlapping purlin lap seams with hex-washer fastener dimples, raised 3D ridge cap flashing (`v = 1`),
 *    and eave gutter lip (`v = 0`) with sun-bleached / oxidized micro-roughness!
 */
function createCorrugatedRoofTextures(maxAnisotropy: number): {
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  const size = TEXTURE_ATLAS_DETAIL_SIZE;
  const S = size / 512;
  const c = document.createElement('canvas');
  const b = document.createElement('canvas');
  const r = document.createElement('canvas');
  c.width = b.width = r.width = size;
  c.height = b.height = r.height = size;
  const ctx = c.getContext('2d')!;
  const bCtx = b.getContext('2d')!;
  const rCtx = r.getContext('2d')!;
  const rand = makeSeededRand(8831);

  ctx.fillStyle = '#e4e8ec';
  ctx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#9c9c9c';
  rCtx.fillRect(0, 0, size, size);

  const ribs = 40;
  const ribW = size / ribs;
  const slopeTop = Math.round(18 * S);
  const slopeH = Math.round(size - 34 * S);

  for (let i = 0; i < ribs; i++) {
    const x = i * ribW;
    if (i % 5 === 0) {
      const sheetDelta = Math.round((rand() - 0.5) * 14);
      ctx.fillStyle =
        sheetDelta >= 0
          ? `rgba(255,255,255,${(sheetDelta / 120).toFixed(3)})`
          : `rgba(38,44,50,${(-sheetDelta / 110).toFixed(3)})`;
      ctx.fillRect(x, slopeTop, ribW * 5, slopeH);
    }

    // Smooth shaded corrugated rib albedo
    const aGrad = ctx.createLinearGradient(x, 0, x + ribW, 0);
    aGrad.addColorStop(0.0, 'rgba(255,255,255,0.16)');
    aGrad.addColorStop(0.24, 'rgba(255,255,255,0.38)');
    aGrad.addColorStop(0.5, 'rgba(255,255,255,0.0)');
    aGrad.addColorStop(0.76, 'rgba(26,34,42,0.24)');
    aGrad.addColorStop(1.0, 'rgba(255,255,255,0.10)');
    ctx.fillStyle = aGrad;
    ctx.fillRect(x, slopeTop, ribW, slopeH);

    // Continuous 3D corrugation height profile -> yields true angled left/right rib normals under Sobel!
    const hGrad = bCtx.createLinearGradient(x, 0, x + ribW, 0);
    hGrad.addColorStop(0.0, '#969696');
    hGrad.addColorStop(0.22, '#f4f4f4');
    hGrad.addColorStop(0.46, '#9c9c9c');
    hGrad.addColorStop(0.74, '#242424');
    hGrad.addColorStop(1.0, '#969696');
    bCtx.fillStyle = hGrad;
    bCtx.fillRect(x, slopeTop, ribW, slopeH);

    // Sun-polished metallic rib crown vs slightly oxidized/dusty valley micro-roughness
    const rGrad = rCtx.createLinearGradient(x, 0, x + ribW, 0);
    rGrad.addColorStop(0.0, '#8a8a8a');
    rGrad.addColorStop(0.24, '#707070');
    rGrad.addColorStop(0.74, '#bcbcbc');
    rGrad.addColorStop(1.0, '#8e8e8e');
    rCtx.fillStyle = rGrad;
    rCtx.fillRect(x, slopeTop, ribW, slopeH);
  }

  // Horizontal overlapping GI sheet purlin seams + fastener washer dimples + rainwater patina
  for (const rawY of [118, 224, 332, 434]) {
    const y = rawY * S;
    ctx.fillStyle = 'rgba(22, 28, 34, 0.25)';
    ctx.fillRect(0, y, size, 3.2 * S);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.28)';
    ctx.fillRect(0, y + 3.2 * S, size, 2.0 * S);
    const lapPatina = ctx.createLinearGradient(0, y + 5 * S, 0, y + 26 * S);
    lapPatina.addColorStop(0, 'rgba(54, 48, 38, 0.11)');
    lapPatina.addColorStop(1, 'rgba(54, 48, 38, 0)');
    ctx.fillStyle = lapPatina;
    ctx.fillRect(0, y + 5 * S, size, 21 * S);

    bCtx.fillStyle = '#ffffff';
    bCtx.fillRect(0, y - 2 * S, size, 2.6 * S);
    bCtx.fillStyle = '#1e1e1e';
    bCtx.fillRect(0, y + 0.8 * S, size, 2.8 * S);

    // Purlin tek-screw fastener heads along rib crowns
    for (let i = 0; i < ribs; i += 2) {
      const fx = i * ribW + ribW * 0.22;
      const fy = y - 4.5 * S;
      ctx.fillStyle = 'rgba(60, 68, 76, 0.55)';
      ctx.beginPath();
      ctx.arc(fx, fy, 1.4 * S, 0, Math.PI * 2);
      ctx.fill();
      bCtx.fillStyle = '#ffffff';
      bCtx.beginPath();
      bCtx.arc(fx, fy, 1.5 * S, 0, Math.PI * 2);
      bCtx.fill();
    }
  }

  const slopeGrad = ctx.createLinearGradient(0, 22 * S, 0, size - 22 * S);
  slopeGrad.addColorStop(0, 'rgba(255, 252, 244, 0.14)');
  slopeGrad.addColorStop(0.55, 'rgba(255, 255, 255, 0)');
  slopeGrad.addColorStop(1, 'rgba(30, 34, 38, 0.16)');
  ctx.fillStyle = slopeGrad;
  ctx.fillRect(0, 22 * S, size, size - 44 * S);

  // TOP (`v = 0.953 .. 1.0`): Raised 3D Roof Ridge Cap Flashing
  const ridgeGrad = ctx.createLinearGradient(0, 0, 0, 20 * S);
  ridgeGrad.addColorStop(0, '#fafcfd');
  ridgeGrad.addColorStop(0.48, '#edf1f5');
  ridgeGrad.addColorStop(0.82, '#cfd6de');
  ridgeGrad.addColorStop(1, '#9aa3ad');
  ctx.fillStyle = ridgeGrad;
  ctx.fillRect(0, 0, size, 19 * S);
  ctx.fillStyle = 'rgba(40, 48, 58, 0.26)';
  for (let rx = 16 * S; rx < size; rx += 32 * S) {
    ctx.fillRect(rx, 0, 1.8 * S, 19 * S);
  }
  const ridgeShadow = ctx.createLinearGradient(0, 19 * S, 0, 30 * S);
  ridgeShadow.addColorStop(0, 'rgba(14, 18, 24, 0.48)');
  ridgeShadow.addColorStop(0.5, 'rgba(14, 18, 24, 0.18)');
  ridgeShadow.addColorStop(1, 'rgba(14, 18, 24, 0)');
  ctx.fillStyle = ridgeShadow;
  ctx.fillRect(0, 19 * S, size, 11 * S);

  bCtx.fillStyle = '#ffffff';
  bCtx.fillRect(0, 0, size, 18 * S);
  bCtx.fillStyle = '#141414';
  bCtx.fillRect(0, 18 * S, size, 5 * S);
  rCtx.fillStyle = '#686868';
  rCtx.fillRect(0, 0, size, 19 * S);

  // BOTTOM (`v = 0.0 .. 0.047`): Eave Fascia, Gutter & Drip Edge
  const eavePreShadow = ctx.createLinearGradient(0, size - 26 * S, 0, size - 13 * S);
  eavePreShadow.addColorStop(0, 'rgba(20, 26, 32, 0)');
  eavePreShadow.addColorStop(1, 'rgba(20, 26, 32, 0.34)');
  ctx.fillStyle = eavePreShadow;
  ctx.fillRect(0, size - 26 * S, size, 13 * S);
  ctx.fillStyle = '#eef2f6';
  ctx.fillRect(0, size - 13 * S, size, 5 * S);
  ctx.fillStyle = '#555e68';
  ctx.fillRect(0, size - 8 * S, size, 8 * S);

  bCtx.fillStyle = '#202020';
  bCtx.fillRect(0, size - 18 * S, size, 5 * S);
  bCtx.fillStyle = '#f6f6f6';
  bCtx.fillRect(0, size - 13 * S, size, 7 * S);
  bCtx.fillStyle = '#181818';
  bCtx.fillRect(0, size - 6 * S, size, 6 * S);
  rCtx.fillStyle = '#747474';
  rCtx.fillRect(0, size - 14 * S, size, 14 * S);

  const normalC = bakeMicroDetailAndNormalCanvas({
    heightCanvas: b,
    roughCanvas: r,
    albedoCanvas: c,
    seed: 88311,
    normalStrength: 2.95,
    heightGrainAmp: 7,
    roughGrainAmp: 22,
    albedoGrainAmp: 5,
    clampY: true,
  });

  return {
    map: finalizeTexture(c, true, maxAnisotropy, 1, 1, true),
    normalMap: finalizeTexture(normalC, false, maxAnisotropy, 1, 1, true),
    roughnessMap: finalizeTexture(r, false, maxAnisotropy, 1, 1, true),
  };
}

/**
 * 9. 1024x1024 Spanish / Mediterranean Scalloped Barrel Clay Tile Roof Albedo, Sobel Normal & Micro-Roughness Maps
 */
function createClayTileRoofTextures(maxAnisotropy: number): {
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  const size = TEXTURE_ATLAS_DETAIL_SIZE;
  const S = size / 512;
  const c = document.createElement('canvas');
  const b = document.createElement('canvas');
  const r = document.createElement('canvas');
  c.width = b.width = r.width = size;
  c.height = b.height = r.height = size;
  const ctx = c.getContext('2d')!;
  const bCtx = b.getContext('2d')!;
  const rCtx = r.getContext('2d')!;
  const rand = makeSeededRand(6421);

  ctx.fillStyle = '#e7dfd6';
  ctx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#787878';
  bCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#b8b8b8';
  rCtx.fillRect(0, 0, size, size);

  const cols = 20;
  const rows = 13;
  const colW = size / cols;
  const slopeTop = 22 * S;
  const slopeBottom = size - 16 * S;
  const rowH = (slopeBottom - slopeTop) / rows;

  for (let row = 0; row < rows; row++) {
    const y0 = slopeTop + row * rowH;
    const y1 = y0 + rowH;

    for (let col = 0; col < cols; col++) {
      const x0 = col * colW;
      const kilnJitter = (rand() - 0.5) * 28;
      const baseV = Math.max(186, Math.min(250, Math.round(226 + kilnJitter)));

      const capGrad = ctx.createLinearGradient(x0, y0, x0 + colW * 0.62, y0);
      capGrad.addColorStop(0, `rgb(${baseV - 18},${baseV - 22},${baseV - 26})`);
      capGrad.addColorStop(
        0.36,
        `rgb(${Math.min(255, baseV + 22)},${Math.min(255, baseV + 18)},${Math.min(255, baseV + 14)})`
      );
      capGrad.addColorStop(0.75, `rgb(${baseV - 6},${baseV - 10},${baseV - 14})`);
      capGrad.addColorStop(1, `rgb(${baseV - 38},${baseV - 42},${baseV - 46})`);
      ctx.fillStyle = capGrad;
      ctx.fillRect(x0, y0, colW * 0.62, rowH + 1);

      const panGrad = ctx.createLinearGradient(x0 + colW * 0.62, y0, x0 + colW, y0);
      panGrad.addColorStop(0, `rgb(${baseV - 46},${baseV - 50},${baseV - 54})`);
      panGrad.addColorStop(0.5, `rgb(${baseV - 22},${baseV - 26},${baseV - 30})`);
      panGrad.addColorStop(1, `rgb(${baseV - 34},${baseV - 38},${baseV - 42})`);
      ctx.fillStyle = panGrad;
      ctx.fillRect(x0 + colW * 0.62, y0, colW * 0.38, rowH + 1);

      ctx.beginPath();
      ctx.arc(x0 + colW * 0.31, y1, colW * 0.32, 0.08 * Math.PI, 0.92 * Math.PI);
      ctx.lineWidth = 3.2 * S;
      ctx.strokeStyle = 'rgba(22, 16, 14, 0.42)';
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(x0 + colW * 0.31, y1 - 2.2 * S, colW * 0.3, 0.1 * Math.PI, 0.9 * Math.PI);
      ctx.lineWidth = 1.8 * S;
      ctx.strokeStyle = 'rgba(255, 250, 244, 0.38)';
      ctx.stroke();

      // Continuous barrel-tile arch + concave pan + course overlap step in heightfield
      const bGrad = bCtx.createLinearGradient(x0, y0, x0 + colW, y0);
      bGrad.addColorStop(0.0, '#888888');
      bGrad.addColorStop(0.16, '#dadada');
      bGrad.addColorStop(0.31, '#fafafa');
      bGrad.addColorStop(0.48, '#cccccc');
      bGrad.addColorStop(0.62, '#5c5c5c');
      bGrad.addColorStop(0.81, '#222222');
      bGrad.addColorStop(1.0, '#606060');
      bCtx.fillStyle = bGrad;
      bCtx.fillRect(x0, y0, colW, rowH);
      // Scalloped overlap drop at bottom of each course
      bCtx.fillStyle = '#121212';
      bCtx.fillRect(x0, y1 - 3.2 * S, colW * 0.64, 3.4 * S);
      bCtx.fillStyle = '#ffffff';
      bCtx.fillRect(x0 + colW * 0.08, y1 - 6.2 * S, colW * 0.46, 2.8 * S);

      // Kiln-glazed crown vs porous matte terracotta trough roughness
      const crownRough = 128 + Math.floor(rand() * 26);
      rCtx.fillStyle = `rgb(${crownRough},${crownRough},${crownRough})`;
      rCtx.fillRect(x0 + 2 * S, y0, colW * 0.56, rowH - 2 * S);
      rCtx.fillStyle = '#d4d4d4';
      rCtx.fillRect(x0 + colW * 0.6, y0, colW * 0.4, rowH);
    }

    ctx.fillStyle = 'rgba(24, 18, 14, 0.22)';
    ctx.fillRect(0, y1 - 1.5 * S, size, 2.2 * S);
  }

  // Mortared Half-Round Clay Ridge Cap (`v = 1.0`)
  const ridgeGrad = ctx.createLinearGradient(0, 0, 0, 21 * S);
  ridgeGrad.addColorStop(0, '#faf6f0');
  ridgeGrad.addColorStop(0.5, '#e8dfd4');
  ridgeGrad.addColorStop(0.85, '#c6bbb0');
  ridgeGrad.addColorStop(1, '#8e8379');
  ctx.fillStyle = ridgeGrad;
  ctx.fillRect(0, 0, size, 21 * S);
  for (let rx = 0; rx < size; rx += colW * 1.25) {
    ctx.fillStyle = 'rgba(40, 30, 24, 0.34)';
    ctx.fillRect(rx, 0, 2.5 * S, 20 * S);
    ctx.fillStyle = 'rgba(255, 252, 248, 0.42)';
    ctx.fillRect(rx + 2.5 * S, 1 * S, 3 * S, 18 * S);
  }
  ctx.fillStyle = 'rgba(222, 216, 206, 0.65)';
  ctx.fillRect(0, 18 * S, size, 4 * S);
  const rShadow = ctx.createLinearGradient(0, 22 * S, 0, 33 * S);
  rShadow.addColorStop(0, 'rgba(18, 14, 12, 0.5)');
  rShadow.addColorStop(1, 'rgba(18, 14, 12, 0)');
  ctx.fillStyle = rShadow;
  ctx.fillRect(0, 22 * S, size, 11 * S);

  bCtx.fillStyle = '#ffffff';
  bCtx.fillRect(0, 0, size, 20 * S);
  bCtx.fillStyle = '#121212';
  bCtx.fillRect(0, 20 * S, size, 5 * S);
  rCtx.fillStyle = '#848484';
  rCtx.fillRect(0, 0, size, 20 * S);

  // Scalloped Eave Bird-Stop & Fascia Trim (`v = 0.0`)
  ctx.fillStyle = '#ddd4c8';
  ctx.fillRect(0, size - 15 * S, size, 6 * S);
  ctx.fillStyle = '#4a423c';
  ctx.fillRect(0, size - 9 * S, size, 9 * S);
  for (let col = 0; col < cols; col++) {
    const cx = col * colW + colW * 0.31;
    ctx.fillStyle = '#1e1815';
    ctx.beginPath();
    ctx.arc(cx, size - 9 * S, colW * 0.24, Math.PI, 0);
    ctx.fill();
  }
  bCtx.fillStyle = '#f2f2f2';
  bCtx.fillRect(0, size - 15 * S, size, 6 * S);
  bCtx.fillStyle = '#141414';
  bCtx.fillRect(0, size - 9 * S, size, 9 * S);

  const normalC = bakeMicroDetailAndNormalCanvas({
    heightCanvas: b,
    roughCanvas: r,
    albedoCanvas: c,
    seed: 64211,
    normalStrength: 3.15,
    heightGrainAmp: 9,
    roughGrainAmp: 22,
    albedoGrainAmp: 7,
    clampY: true,
  });

  return {
    map: finalizeTexture(c, true, maxAnisotropy, 1, 1, true),
    normalMap: finalizeTexture(normalC, false, maxAnisotropy, 1, 1, true),
    roughnessMap: finalizeTexture(r, false, maxAnisotropy, 1, 1, true),
  };
}

/**
 * 10. 1024x1024 Raised Curbed Concrete Sidewalk Albedo, Sobel Tangent Normal & Micro-Roughness Maps!
 *     UV `u = 0.0 .. 0.22` = vertical curb face + rounded bullnose nosing;
 *     UV `u = 0.22 .. 1.0` = broom-brushed concrete sidewalk slabs with transverse control joints.
 */
function createSidewalkTextures(maxAnisotropy: number): {
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  const size = TEXTURE_ATLAS_DETAIL_SIZE;
  const S = size / 256;
  const c = document.createElement('canvas');
  const b = document.createElement('canvas');
  const r = document.createElement('canvas');
  c.width = b.width = r.width = size;
  c.height = b.height = r.height = size;
  const ctx = c.getContext('2d')!;
  const bCtx = b.getContext('2d')!;
  const rCtx = r.getContext('2d')!;
  const rand = makeSeededRand(5391);

  ctx.fillStyle = '#cfc9be';
  ctx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#a8a8a8';
  bCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#d4d4d4';
  rCtx.fillRect(0, 0, size, size);

  // Curb face (x = 0 .. 44*S) & sunlit rounded curb bullnose (x = 44*S .. 64*S)
  const curbGrad = ctx.createLinearGradient(0, 0, 64 * S, 0);
  curbGrad.addColorStop(0, '#7c7972');
  curbGrad.addColorStop(0.62, '#a7a299');
  curbGrad.addColorStop(0.76, '#ebe6dc');
  curbGrad.addColorStop(0.92, '#dcd6ca');
  curbGrad.addColorStop(1, '#cfc9be');
  ctx.fillStyle = curbGrad;
  ctx.fillRect(0, 0, 66 * S, size);

  const curbHeightGrad = bCtx.createLinearGradient(0, 0, 64 * S, 0);
  curbHeightGrad.addColorStop(0.0, '#4a4a4a');
  curbHeightGrad.addColorStop(0.62, '#828282');
  curbHeightGrad.addColorStop(0.76, '#f6f6f6');
  curbHeightGrad.addColorStop(0.92, '#cccccc');
  curbHeightGrad.addColorStop(1.0, '#a8a8a8');
  bCtx.fillStyle = curbHeightGrad;
  bCtx.fillRect(0, 0, 66 * S, size);

  // Foot-traffic & rain-polished curb bullnose roughness vs rougher gutter & planting edge
  rCtx.fillStyle = '#ececec';
  rCtx.fillRect(0, 0, 40 * S, size);
  rCtx.fillStyle = '#a4a4a4';
  rCtx.fillRect(42 * S, 0, 20 * S, size);

  // Outer building/planting edge bevel
  ctx.fillStyle = '#b4aea2';
  ctx.fillRect(size - 18 * S, 0, 18 * S, size);
  bCtx.fillStyle = '#686868';
  bCtx.fillRect(size - 14 * S, 0, 14 * S, size);

  // Per-slab tonal & roughness variation + transverse concrete control joints
  const jointStep = 32 * S;
  for (let y = 0; y < size; y += jointStep) {
    const delta = Math.round((rand() - 0.5) * 12);
    ctx.fillStyle =
      delta >= 0
        ? `rgba(255, 252, 246, ${(delta / 130).toFixed(3)})`
        : `rgba(60, 56, 50, ${(-delta / 130).toFixed(3)})`;
    ctx.fillRect(60 * S, y + 2 * S, size - 78 * S, jointStep - 3 * S);

    const slabRough = Math.round(206 + (rand() - 0.5) * 26);
    rCtx.fillStyle = `rgb(${slabRough},${slabRough},${slabRough})`;
    rCtx.fillRect(62 * S, y + 2 * S, size - 80 * S, jointStep - 3 * S);

    ctx.fillStyle = 'rgba(58, 54, 48, 0.42)';
    ctx.fillRect(0, y, size, 2.0 * S);
    ctx.fillStyle = 'rgba(250, 248, 242, 0.38)';
    ctx.fillRect(44 * S, y + 2.0 * S, size - 58 * S, 1.4 * S);

    bCtx.fillStyle = '#202020';
    bCtx.fillRect(0, y, size, 2.2 * S);
    bCtx.fillStyle = '#dedede';
    bCtx.fillRect(44 * S, y + 2.2 * S, size - 58 * S, 1.6 * S);
  }

  // Longitudinal mid-walk score line
  ctx.fillStyle = 'rgba(72, 68, 62, 0.24)';
  ctx.fillRect(154 * S, 0, 1.6 * S, size);
  bCtx.fillStyle = '#424242';
  bCtx.fillRect(154 * S, 0, 1.8 * S, size);

  const normalC = bakeMicroDetailAndNormalCanvas({
    heightCanvas: b,
    roughCanvas: r,
    albedoCanvas: c,
    seed: 53911,
    normalStrength: 2.75,
    heightGrainAmp: 13,
    roughGrainAmp: 22,
    albedoGrainAmp: 8,
  });

  return {
    map: finalizeTexture(c, true, maxAnisotropy, 1, 1),
    normalMap: finalizeTexture(normalC, false, maxAnisotropy, 1, 1),
    roughnessMap: finalizeTexture(r, false, maxAnisotropy, 1, 1),
  };
}

/**
 * 11. 1024x1024 Stratified Visayan / Cebu / Samal Pleistocene Coralline Karst Limestone Cliff Set
 *     Features undulating horizontal reef-limestone bedding strata, dark undercut wave-notched fissures,
 *     vertical tropical rain-dissolution karren flutes & mineral seep streaks, porous fossilized coral
 *     makatea vugs/pitting, Sobel RGB tangent-space normalMap, and damp-fissure vs chalky-crown micro-roughness!
 */
function createKarstLimestoneTextures(maxAnisotropy: number): {
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  const size = TEXTURE_ATLAS_DETAIL_SIZE;
  const c = document.createElement('canvas');
  const b = document.createElement('canvas');
  const r = document.createElement('canvas');
  c.width = b.width = r.width = size;
  c.height = b.height = r.height = size;
  const ctx = c.getContext('2d')!;
  const bCtx = b.getContext('2d')!;
  const rCtx = r.getContext('2d')!;
  const rand = makeSeededRand(7489);

  // Warm buff-ivory coralline limestone base
  ctx.fillStyle = '#d9d0b8';
  ctx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#9c9c9c';
  bCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#d8d8d8';
  rCtx.fillRect(0, 0, size, size);

  // 1. Undulating horizontal Pleistocene reef-limestone bedding strata & undercut solution notches
  const strataCount = 14;
  let yCursor = 0;
  for (let sIdx = 0; sIdx < strataCount; sIdx++) {
    const nextY =
      sIdx === strataCount - 1
        ? size
        : Math.round(((sIdx + 1) / strataCount) * size + (rand() - 0.5) * 26);
    const bandH = Math.max(24, nextY - yCursor);
    const warmth = (rand() - 0.5) * 24;
    const lum = Math.round(212 + warmth);
    const bedGrad = ctx.createLinearGradient(0, yCursor, 0, yCursor + bandH);
    bedGrad.addColorStop(
      0.0,
      `rgb(${clampByte(lum + 18)},${clampByte(lum + 12)},${clampByte(lum - 4)})`
    );
    bedGrad.addColorStop(
      0.68,
      `rgb(${clampByte(lum - 4)},${clampByte(lum - 10)},${clampByte(lum - 24)})`
    );
    bedGrad.addColorStop(
      1.0,
      `rgb(${clampByte(lum - 36)},${clampByte(lum - 40)},${clampByte(lum - 50)})`
    );
    ctx.fillStyle = bedGrad;
    ctx.fillRect(0, yCursor, size, bandH);

    // Protruding limestone bench top -> undercut bedding recess in heightfield
    const hGrad = bCtx.createLinearGradient(0, yCursor, 0, yCursor + bandH);
    const benchH = Math.round(176 + (rand() - 0.5) * 44);
    hGrad.addColorStop(0.0, `rgb(${clampByte(benchH + 34)},${clampByte(benchH + 34)},${clampByte(benchH + 34)})`);
    hGrad.addColorStop(0.62, `rgb(${benchH},${benchH},${benchH})`);
    hGrad.addColorStop(0.9, '#4c4c4c');
    hGrad.addColorStop(1.0, '#1e1e1e');
    bCtx.fillStyle = hGrad;
    bCtx.fillRect(0, yCursor, size, bandH);

    // Chalky sun-baked limestone face (`#dcdcdc`) vs damp calcite-glazed bedding notch (`#8a8a8a`)
    const bedRough = Math.round(214 + (rand() - 0.5) * 22);
    rCtx.fillStyle = `rgb(${bedRough},${bedRough},${bedRough})`;
    rCtx.fillRect(0, yCursor, size, bandH - 8);
    rCtx.fillStyle = '#8e8e8e';
    rCtx.fillRect(0, yCursor + bandH - 8, size, 8);

    // Wave-wrapped undulating bedding-plane fissure crack across full width
    const phaseA = rand() * Math.PI * 2;
    const phaseB = rand() * Math.PI * 2;
    ctx.strokeStyle = 'rgba(46, 42, 34, 0.56)';
    ctx.lineWidth = 4.2;
    bCtx.strokeStyle = '#141414';
    bCtx.lineWidth = 6.5;

    ctx.beginPath();
    bCtx.beginPath();
    for (let x = 0; x <= size; x += 16) {
      const t = (x / size) * Math.PI * 2;
      const wy =
        yCursor +
        Math.sin(t * 2 + phaseA) * 5.5 +
        Math.cos(t * 5 + phaseB) * 2.8;
      if (x === 0) {
        ctx.moveTo(x, wy);
        bCtx.moveTo(x, wy);
      } else {
        ctx.lineTo(x, wy);
        bCtx.lineTo(x, wy);
      }
    }
    ctx.stroke();
    bCtx.stroke();

    yCursor = nextY;
  }

  // 2. Vertical tropical karst dissolution flutes (rillenkarren) & dark cyanobacterial/mineral seep streaks
  for (let i = 0; i < 68; i++) {
    const fx = rand() * size;
    const fy = rand() * size * 0.65;
    const flen = 120 + rand() * 420;
    const fw = 4 + rand() * 14;
    const seepGrad = ctx.createLinearGradient(fx, fy, fx, fy + flen);
    seepGrad.addColorStop(0, 'rgba(54, 52, 42, 0)');
    seepGrad.addColorStop(0.25, 'rgba(52, 50, 40, 0.34)');
    seepGrad.addColorStop(0.75, 'rgba(62, 58, 46, 0.26)');
    seepGrad.addColorStop(1, 'rgba(54, 52, 42, 0)');
    ctx.fillStyle = seepGrad;
    ctx.fillRect(fx - fw * 0.5, fy, fw, flen);

    // Damp mineral seep is smoother (lower roughness) and recessed into vertical karren rills
    rCtx.fillStyle = 'rgba(116, 116, 116, 0.55)';
    rCtx.fillRect(fx - fw * 0.4, fy, fw * 0.8, flen);
    bCtx.fillStyle = 'rgba(42, 42, 42, 0.46)';
    bCtx.fillRect(fx - fw * 0.35, fy, fw * 0.7, flen);
    bCtx.fillStyle = 'rgba(236, 236, 236, 0.35)';
    bCtx.fillRect(fx + fw * 0.35, fy, 2.5, flen * 0.85);
  }

  // 3. Porous fossilized coral vugs, makatea solution pits & pale calcite nodules (wrap-safe)
  for (let i = 0; i < 520; i++) {
    const px = rand() * size;
    const py = rand() * size;
    const rad = 2.2 + rand() * 7.5;
    const isPit = rand() < 0.68;
    for (let oy = -size; oy <= size; oy += size) {
      for (let ox = -size; ox <= size; ox += size) {
        const cx = px + ox;
        const cy = py + oy;
        if (cx < -rad || cx > size + rad || cy < -rad || cy > size + rad) continue;
        if (isPit) {
          ctx.fillStyle = 'rgba(58, 52, 42, 0.36)';
          ctx.beginPath();
          ctx.arc(cx, cy, rad, 0, Math.PI * 2);
          ctx.fill();

          bCtx.fillStyle = '#242424';
          bCtx.beginPath();
          bCtx.arc(cx, cy, rad, 0, Math.PI * 2);
          bCtx.fill();

          rCtx.fillStyle = '#f2f2f2';
          rCtx.beginPath();
          rCtx.arc(cx, cy, rad, 0, Math.PI * 2);
          rCtx.fill();
        } else {
          // Sun-bleached calcite / fossil coral clast highlight
          ctx.fillStyle = 'rgba(248, 243, 230, 0.38)';
          ctx.beginPath();
          ctx.arc(cx, cy, rad * 1.15, 0, Math.PI * 2);
          ctx.fill();

          bCtx.fillStyle = '#ededed';
          bCtx.beginPath();
          bCtx.arc(cx, cy, rad * 1.1, 0, Math.PI * 2);
          bCtx.fill();
        }
      }
    }
  }

  const normalC = bakeMicroDetailAndNormalCanvas({
    heightCanvas: b,
    roughCanvas: r,
    albedoCanvas: c,
    seed: 74891,
    normalStrength: 3.35,
    heightGrainAmp: 18,
    roughGrainAmp: 24,
    albedoGrainAmp: 10,
  });

  return {
    map: finalizeTexture(c, true, maxAnisotropy, 1, 1),
    normalMap: finalizeTexture(normalC, false, maxAnisotropy, 1, 1),
    roughnessMap: finalizeTexture(r, false, maxAnisotropy, 1, 1),
  };
}

function createIntersectionAsphaltTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 512;
  const S = size / 256;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d')!;
  const rand = makeSeededRand(9941);

  ctx.fillStyle = '#23272e';
  ctx.fillRect(0, 0, size, size);

  const wear = ctx.createRadialGradient(
    size * 0.5,
    size * 0.5,
    10 * S,
    size * 0.5,
    size * 0.5,
    size * 0.46
  );
  wear.addColorStop(0, 'rgba(54, 59, 68, 0.34)');
  wear.addColorStop(0.68, 'rgba(42, 47, 54, 0.16)');
  wear.addColorStop(1, 'rgba(28, 32, 38, 0)');
  ctx.fillStyle = wear;
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 3200; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const g = 28 + Math.floor(rand() * 20);
    ctx.fillStyle = `rgb(${g},${g + 2},${g + 5})`;
    ctx.fillRect(x, y, 2 * S, 2 * S);
  }

  ctx.fillStyle = '#383d45';
  ctx.beginPath();
  ctx.arc(size * 0.52, size * 0.48, 9 * S, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#1b1e24';
  ctx.lineWidth = 1.8 * S;
  ctx.stroke();

  return finalizeTexture(c, true, maxAnisotropy, 1, 1);
}

function createCrosswalkTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const w = 256;
  const h = 256;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  const rand = makeSeededRand(4483);

  ctx.clearRect(0, 0, w, h);

  const padGrad = ctx.createLinearGradient(0, 8, 0, h - 8);
  padGrad.addColorStop(0, 'rgba(33, 37, 44, 0)');
  padGrad.addColorStop(0.12, 'rgba(33, 37, 44, 0.88)');
  padGrad.addColorStop(0.88, 'rgba(33, 37, 44, 0.88)');
  padGrad.addColorStop(1, 'rgba(33, 37, 44, 0)');
  ctx.fillStyle = padGrad;
  ctx.fillRect(6, 6, w - 12, h - 12);

  ctx.fillStyle = '#eef2f6';
  ctx.fillRect(14, 206, w - 28, 22);

  const barCount = 7;
  const marginX = 16;
  const spanX = w - marginX * 2;
  const slotW = spanX / barCount;
  const barW = slotW * 0.56;
  for (let i = 0; i < barCount; i++) {
    const bx = marginX + i * slotW + (slotW - barW) * 0.5;
    ctx.fillStyle = '#f2f5f8';
    ctx.fillRect(bx, 22, barW, 154);
    ctx.strokeStyle = 'rgba(180, 188, 198, 0.55)';
    ctx.lineWidth = 1.2;
    ctx.strokeRect(bx, 22, barW, 154);
  }

  for (let i = 0; i < 650; i++) {
    const x = 14 + rand() * (w - 28);
    const y = 20 + rand() * 212;
    const g = 42 + Math.floor(rand() * 32);
    ctx.fillStyle = `rgba(${g},${g + 3},${g + 6},0.22)`;
    ctx.fillRect(x, y, 3, 2);
  }

  return finalizeTexture(c, true, maxAnisotropy, 1, 1, true);
}

function createAsphaltRoadTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const w = 512;
  const h = 512;
  const S = w / 256;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  const rand = makeSeededRand(7723);

  ctx.fillStyle = '#22262d';
  ctx.fillRect(0, 0, w, h);

  ctx.fillStyle = '#6c727a';
  ctx.fillRect(0, 0, 12 * S, h);
  ctx.fillRect(w - 12 * S, 0, 12 * S, h);
  ctx.fillStyle = '#484d54';
  ctx.fillRect(12 * S, 0, 3 * S, h);
  ctx.fillRect(w - 15 * S, 0, 3 * S, h);

  for (let i = 0; i < 3200; i++) {
    const x = 16 * S + rand() * (w - 32 * S);
    const y = rand() * h;
    const g = 28 + Math.floor(rand() * 20);
    ctx.fillStyle = `rgb(${g},${g + 2},${g + 5})`;
    ctx.fillRect(x, y, 2 * S, 2 * S);
  }

  ctx.fillStyle = '#d9ac36';
  ctx.fillRect(w / 2 - 4 * S, 0, 2.5 * S, h);
  ctx.fillRect(w / 2 + 1.5 * S, 0, 2.5 * S, h);

  ctx.fillStyle = 'rgba(225, 232, 240, 0.72)';
  for (let y = 10 * S; y < h; y += 52 * S) {
    ctx.fillRect(w * 0.27, y, 2.5 * S, 24 * S);
    ctx.fillRect(w * 0.73 - 2.5 * S, y, 2.5 * S, 24 * S);
  }

  return finalizeTexture(c, true, maxAnisotropy, 1, 1);
}

function createAsphaltEmissiveTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const w = 256;
  const h = 256;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, w, h);

  const drawPool = (cx: number, cy: number, r: number) => {
    const g = ctx.createRadialGradient(cx, cy, 4, cx, cy, r);
    g.addColorStop(0, 'rgba(255, 198, 108, 0.85)');
    g.addColorStop(0.45, 'rgba(255, 168, 66, 0.38)');
    g.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
  };
  drawPool(42, 64, 72);
  drawPool(w - 42, 192, 72);

  ctx.fillStyle = 'rgba(255, 200, 110, 0.14)';
  ctx.fillRect(w / 2 - 4, 0, 8, h);

  return finalizeTexture(c, true, maxAnisotropy, 1, 1);
}

function createUrbanGridTextures(maxAnisotropy: number): {
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  emissiveMap: THREE.CanvasTexture;
} {
  const size = TEXTURE_ATLAS_DETAIL_SIZE;
  const S = size / 512;
  const c = document.createElement('canvas');
  const b = document.createElement('canvas');
  const e = document.createElement('canvas');
  c.width = b.width = e.width = size;
  c.height = b.height = e.height = size;
  const ctx = c.getContext('2d')!;
  const bCtx = b.getContext('2d')!;
  const eCtx = e.getContext('2d')!;
  const rand = makeSeededRand(4829);

  ctx.fillStyle = '#405635';
  ctx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#787878';
  bCtx.fillRect(0, 0, size, size);
  eCtx.fillStyle = '#000000';
  eCtx.fillRect(0, 0, size, size);

  const drawWrapped = (fn: (ox: number, oy: number) => void) => {
    for (let oy = -size; oy <= size; oy += size) {
      for (let ox = -size; ox <= size; ox += size) {
        fn(ox, oy);
      }
    }
  };

  for (let i = 0; i < 220; i++) {
    const cx = rand() * size;
    const cy = rand() * size;
    const rad = (18 + rand() * 44) * S;
    const roll = rand();
    const colorStop =
      roll < 0.46
        ? 'rgba(74, 102, 54, 0.46)'
        : roll < 0.8
        ? 'rgba(88, 76, 58, 0.42)'
        : 'rgba(50, 74, 42, 0.48)';
    drawWrapped((ox, oy) => {
      if (
        cx + ox < -rad ||
        cx + ox > size + rad ||
        cy + oy < -rad ||
        cy + oy > size + rad
      ) {
        return;
      }
      const g = ctx.createRadialGradient(
        cx + ox,
        cy + oy,
        rad * 0.15,
        cx + ox,
        cy + oy,
        rad
      );
      g.addColorStop(0, colorStop);
      g.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(cx + ox, cy + oy, rad, 0, Math.PI * 2);
      ctx.fill();
    });
  }

  for (let i = 0; i < 92; i++) {
    const px = rand() * size;
    const py = rand() * size;
    const ang = (rand() - 0.5) * Math.PI;
    const pw = (16 + rand() * 20) * S;
    const ph = (12 + rand() * 16) * S;
    const padRoll = rand();
    const cVal = 96 + Math.floor(rand() * 24);
    const padFill =
      padRoll < 0.58
        ? `rgba(${cVal}, ${cVal - 2}, ${cVal - 8}, 0.56)`
        : `rgba(${cVal + 6}, ${cVal - 6}, ${cVal - 18}, 0.52)`;
    const hasWalkway = rand() < 0.78;
    const walkLen = (14 + rand() * 22) * S;
    const hasLantern = rand() < 0.58;
    const bound = pw + ph + walkLen;

    drawWrapped((ox, oy) => {
      if (
        px + ox < -bound ||
        px + ox > size + bound ||
        py + oy < -bound ||
        py + oy > size + bound
      ) {
        return;
      }
      ctx.save();
      ctx.translate(px + ox, py + oy);
      ctx.rotate(ang);
      ctx.fillStyle = padFill;
      ctx.fillRect(-pw * 0.5, -ph * 0.5, pw, ph);

      ctx.fillStyle = 'rgba(30, 48, 24, 0.44)';
      ctx.fillRect(-pw * 0.5 - 2 * S, -ph * 0.5 - 2 * S, pw + 4 * S, 2.5 * S);
      ctx.fillRect(-pw * 0.5 - 2 * S, -ph * 0.5, 2.5 * S, ph);

      if (hasWalkway) {
        ctx.fillStyle = 'rgba(116, 114, 106, 0.54)';
        ctx.fillRect(-3.2 * S, ph * 0.5, 6.4 * S, walkLen * 0.65);
        ctx.fillStyle = 'rgba(130, 126, 116, 0.58)';
        for (let st = 0; st < 4; st++) {
          ctx.fillRect(
            -ph * 0.5 - 5 * S - st * 4.8 * S,
            -2 * S,
            3.2 * S,
            3.4 * S
          );
        }
      }
      ctx.restore();

      bCtx.save();
      bCtx.translate(px + ox, py + oy);
      bCtx.rotate(ang);
      bCtx.fillStyle = '#a4a4a4';
      bCtx.fillRect(-pw * 0.5, -ph * 0.5, pw, ph);
      if (hasWalkway) {
        bCtx.fillStyle = '#b4b4b4';
        bCtx.fillRect(-3.2 * S, ph * 0.5, 6.4 * S, walkLen * 0.65);
      }
      bCtx.restore();

      if (hasLantern) {
        const lr = (11 + (i % 7) * 2) * S;
        const lg = eCtx.createRadialGradient(
          px + ox,
          py + oy,
          1.2 * S,
          px + ox,
          py + oy,
          lr
        );
        lg.addColorStop(0, 'rgba(255, 196, 104, 0.34)');
        lg.addColorStop(1, 'rgba(0, 0, 0, 0)');
        eCtx.fillStyle = lg;
        eCtx.beginPath();
        eCtx.arc(px + ox, py + oy, lr, 0, Math.PI * 2);
        eCtx.fill();
      }
    });
  }

  const normalC = bakeMicroDetailAndNormalCanvas({
    heightCanvas: b,
    albedoCanvas: c,
    seed: 48291,
    normalStrength: 2.1,
    heightGrainAmp: 15,
    albedoGrainAmp: 9,
  });

  return {
    map: finalizeTexture(c, true, maxAnisotropy, 1, 1),
    normalMap: finalizeTexture(normalC, false, maxAnisotropy, 1, 1),
    emissiveMap: finalizeTexture(e, true, maxAnisotropy, 1, 1),
  };
}

function createTerrainDetailTextures(maxAnisotropy: number): {
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
} {
  const size = TEXTURE_ATLAS_DETAIL_SIZE;
  const S = size / 512;
  const c = document.createElement('canvas');
  const b = document.createElement('canvas');
  c.width = b.width = size;
  c.height = b.height = size;
  const ctx = c.getContext('2d')!;
  const bCtx = b.getContext('2d')!;
  const rand = makeSeededRand(5519);

  ctx.fillStyle = '#dde3d7';
  ctx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);

  for (let i = 0; i < 460; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = (7 + rand() * 26) * S;
    const g = ctx.createRadialGradient(x, y, 1 * S, x, y, r);
    const roll = rand();
    g.addColorStop(
      0,
      roll < 0.42
        ? 'rgba(246, 249, 236, 0.28)'
        : roll < 0.78
        ? 'rgba(146, 162, 138, 0.30)'
        : 'rgba(176, 152, 124, 0.24)'
    );
    g.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();

    bCtx.fillStyle = roll < 0.45 ? 'rgba(164,164,164,0.28)' : 'rgba(96,96,96,0.28)';
    bCtx.beginPath();
    bCtx.arc(x, y, r * 0.75, 0, Math.PI * 2);
    bCtx.fill();
  }

  ctx.strokeStyle = 'rgba(168, 148, 122, 0.16)';
  ctx.lineWidth = 1.6 * S;
  for (let i = 0; i < 14; i++) {
    const x0 = rand() * size;
    const y0 = rand() * size;
    const ang = rand() * Math.PI;
    const len = (36 + rand() * 72) * S;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x0 + Math.cos(ang) * len, y0 + Math.sin(ang) * len);
    ctx.stroke();
  }

  const normalC = bakeMicroDetailAndNormalCanvas({
    heightCanvas: b,
    albedoCanvas: c,
    seed: 55191,
    normalStrength: 1.9,
    heightGrainAmp: 16,
    albedoGrainAmp: 11,
  });

  return {
    map: finalizeTexture(c, true, maxAnisotropy, 64, 64),
    normalMap: finalizeTexture(normalC, false, maxAnisotropy, 64, 64),
  };
}

function createCoastalHighwayTextures(maxAnisotropy: number): {
  map: THREE.CanvasTexture;
  emissiveMap: THREE.CanvasTexture;
} {
  const w = 512;
  const h = 512;
  const S = w / 256;
  const c = document.createElement('canvas');
  const e = document.createElement('canvas');
  c.width = e.width = w;
  c.height = e.height = h;
  const ctx = c.getContext('2d')!;
  const eCtx = e.getContext('2d')!;
  const rand = makeSeededRand(9187);

  ctx.fillStyle = '#242931';
  ctx.fillRect(0, 0, w, h);

  ctx.fillStyle = '#998975';
  ctx.fillRect(0, 0, 18 * S, h);
  ctx.fillStyle = '#2f6d63';
  ctx.fillRect(18 * S, 0, 8 * S, h);

  ctx.fillStyle = '#7e8690';
  ctx.fillRect(w - 14 * S, 0, 14 * S, h);

  for (let i = 0; i < 2800; i++) {
    const x = 28 * S + rand() * (w - 44 * S);
    const y = rand() * h;
    const g = 30 + Math.floor(rand() * 18);
    ctx.fillStyle = `rgb(${g},${g + 2},${g + 5})`;
    ctx.fillRect(x, y, 2 * S, 2 * S);
  }

  ctx.fillStyle = '#ecc240';
  ctx.fillRect(w - 18 * S, 0, 3 * S, h);
  ctx.fillStyle = 'rgba(236, 242, 248, 0.85)';
  ctx.fillRect(28 * S, 0, 2.5 * S, h);
  for (let y = 10 * S; y < h; y += 48 * S) {
    ctx.fillRect(w * 0.42, y, 2.5 * S, 22 * S);
    ctx.fillRect(w * 0.68, y, 2.5 * S, 22 * S);
  }

  eCtx.fillStyle = '#000000';
  eCtx.fillRect(0, 0, w, h);
  const drawPool = (cx: number, cy: number, r: number, col: string) => {
    const g = eCtx.createRadialGradient(cx, cy, 4 * S, cx, cy, r);
    g.addColorStop(0, col);
    g.addColorStop(0.5, 'rgba(255, 188, 92, 0.34)');
    g.addColorStop(1, 'rgba(0, 0, 0, 0)');
    eCtx.fillStyle = g;
    eCtx.beginPath();
    eCtx.arc(cx, cy, r, 0, Math.PI * 2);
    eCtx.fill();
  };
  drawPool(w * 0.56, 64 * S, 78 * S, 'rgba(255, 222, 154, 0.88)');
  drawPool(w * 0.56, 192 * S, 78 * S, 'rgba(255, 222, 154, 0.88)');
  eCtx.fillStyle = 'rgba(255, 184, 88, 0.24)';
  eCtx.fillRect(4 * S, 0, 12 * S, h);

  return {
    map: finalizeTexture(c, true, maxAnisotropy, 1, 1),
    emissiveMap: finalizeTexture(e, true, maxAnisotropy, 1, 1),
  };
}

function createParkTurfTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const rand = makeSeededRand(3117);

  ctx.fillStyle = '#ced8c8';
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 180; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 8 + rand() * 22;
    const g = ctx.createRadialGradient(x, y, 1, x, y, r);
    const bright = rand() > 0.48;
    g.addColorStop(
      0,
      bright ? 'rgba(235, 244, 226, 0.32)' : 'rgba(138, 158, 130, 0.34)'
    );
    g.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  for (let i = 0; i < 4600; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const v = rand();
    ctx.fillStyle =
      v > 0.65
        ? 'rgba(222, 234, 212, 0.35)'
        : v > 0.3
        ? 'rgba(164, 182, 154, 0.35)'
        : 'rgba(128, 146, 120, 0.35)';
    ctx.fillRect(x, y, 1.5, 2.5);
  }

  return finalizeTexture(c, true, maxAnisotropy, 1, 1);
}

export function createCityTextureAtlas(maxAnisotropy: number): CityTextureAtlas {
  const glassTower = createGlassCurtainSet(maxAnisotropy);
  const hotelTower = createCondoHotelFacadeSet(maxAnisotropy);
  const campusCorridor = createCampusCorridorSet(maxAnisotropy);
  const commercialMidrise = createCommercialShophouseSet(maxAnisotropy);
  const retailSolid = createSolidArchitecturalSet(maxAnisotropy);
  const tropicalResidential = createTropicalResidentialSet(maxAnisotropy);
  const rooftop = createRooftopTextures(maxAnisotropy);
  const corrugated = createCorrugatedRoofTextures(maxAnisotropy);
  const clayTile = createClayTileRoofTextures(maxAnisotropy);
  const asphaltRoadMap = createAsphaltRoadTexture(maxAnisotropy);
  const asphaltRoadEmissiveMap = createAsphaltEmissiveTexture(maxAnisotropy);
  const intersectionAsphaltMap = createIntersectionAsphaltTexture(maxAnisotropy);
  const sidewalk = createSidewalkTextures(maxAnisotropy);
  const crosswalkMap = createCrosswalkTexture(maxAnisotropy);
  const coastal = createCoastalHighwayTextures(maxAnisotropy);
  const parkTurfMap = createParkTurfTexture(maxAnisotropy);
  const terrainDetail = createTerrainDetailTextures(maxAnisotropy);
  const urbanGrid = createUrbanGridTextures(maxAnisotropy);
  const karstLimestone = createKarstLimestoneTextures(maxAnisotropy);

  const disposeSet = (set: FacadeTextureSet) => {
    set.map.dispose();
    set.emissiveMap.dispose();
    set.roughnessMap.dispose();
    set.normalMap.dispose();
  };

  return {
    glassTower,
    hotelTower,
    campusCorridor,
    commercialMidrise,
    retailSolid,
    tropicalResidential,
    rooftopMap: rooftop.map,
    rooftopNormalMap: rooftop.normalMap,
    rooftopRoughnessMap: rooftop.roughnessMap,
    corrugatedRoofMap: corrugated.map,
    corrugatedRoofNormalMap: corrugated.normalMap,
    corrugatedRoofRoughnessMap: corrugated.roughnessMap,
    clayTileRoofMap: clayTile.map,
    clayTileRoofNormalMap: clayTile.normalMap,
    clayTileRoofRoughnessMap: clayTile.roughnessMap,
    asphaltRoadMap,
    asphaltRoadEmissiveMap,
    intersectionAsphaltMap,
    sidewalkMap: sidewalk.map,
    sidewalkNormalMap: sidewalk.normalMap,
    sidewalkRoughnessMap: sidewalk.roughnessMap,
    crosswalkMap,
    coastalHighwayMap: coastal.map,
    coastalHighwayEmissiveMap: coastal.emissiveMap,
    parkTurfMap,
    terrainDetailMap: terrainDetail.map,
    terrainDetailNormalMap: terrainDetail.normalMap,
    urbanGridMap: urbanGrid.map,
    urbanGridNormalMap: urbanGrid.normalMap,
    urbanGridEmissiveMap: urbanGrid.emissiveMap,
    karstLimestoneMap: karstLimestone.map,
    karstLimestoneNormalMap: karstLimestone.normalMap,
    karstLimestoneRoughnessMap: karstLimestone.roughnessMap,
    dispose: () => {
      disposeSet(glassTower);
      disposeSet(hotelTower);
      disposeSet(campusCorridor);
      disposeSet(commercialMidrise);
      disposeSet(retailSolid);
      disposeSet(tropicalResidential);
      rooftop.map.dispose();
      rooftop.normalMap.dispose();
      rooftop.roughnessMap.dispose();
      corrugated.map.dispose();
      corrugated.normalMap.dispose();
      corrugated.roughnessMap.dispose();
      clayTile.map.dispose();
      clayTile.normalMap.dispose();
      clayTile.roughnessMap.dispose();
      asphaltRoadMap.dispose();
      asphaltRoadEmissiveMap.dispose();
      intersectionAsphaltMap.dispose();
      sidewalk.map.dispose();
      sidewalk.normalMap.dispose();
      sidewalk.roughnessMap.dispose();
      crosswalkMap.dispose();
      coastal.map.dispose();
      coastal.emissiveMap.dispose();
      parkTurfMap.dispose();
      terrainDetail.map.dispose();
      terrainDetail.normalMap.dispose();
      urbanGrid.map.dispose();
      urbanGrid.normalMap.dispose();
      urbanGrid.emissiveMap.dispose();
      karstLimestone.map.dispose();
      karstLimestone.normalMap.dispose();
      karstLimestone.roughnessMap.dispose();
    },
  };
}
