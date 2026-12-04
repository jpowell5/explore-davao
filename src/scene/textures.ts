import * as THREE from 'three';

export interface FacadeTextureSet {
  map: THREE.CanvasTexture;
  emissiveMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
}

export interface CityTextureAtlas {
  glassTower: FacadeTextureSet;
  hotelTower: FacadeTextureSet;
  campusCorridor: FacadeTextureSet;
  commercialMidrise: FacadeTextureSet;
  retailSolid: FacadeTextureSet;
  tropicalResidential: FacadeTextureSet;
  rooftopMap: THREE.CanvasTexture;
  rooftopBumpMap: THREE.CanvasTexture;
  corrugatedRoofMap: THREE.CanvasTexture;
  corrugatedRoofBumpMap: THREE.CanvasTexture;
  corrugatedRoofRoughnessMap: THREE.CanvasTexture;
  clayTileRoofMap: THREE.CanvasTexture;
  clayTileRoofBumpMap: THREE.CanvasTexture;
  clayTileRoofRoughnessMap: THREE.CanvasTexture;
  asphaltRoadMap: THREE.CanvasTexture;
  asphaltRoadEmissiveMap: THREE.CanvasTexture;
  intersectionAsphaltMap: THREE.CanvasTexture;
  sidewalkMap: THREE.CanvasTexture;
  sidewalkBumpMap: THREE.CanvasTexture;
  crosswalkMap: THREE.CanvasTexture;
  coastalHighwayMap: THREE.CanvasTexture;
  coastalHighwayEmissiveMap: THREE.CanvasTexture;
  parkTurfMap: THREE.CanvasTexture;
  terrainDetailMap: THREE.CanvasTexture;
  urbanGridMap: THREE.CanvasTexture;
  urbanGridBumpMap: THREE.CanvasTexture;
  urbanGridEmissiveMap: THREE.CanvasTexture;
  dispose: () => void;
}

function makeSeededRand(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0xffffffff;
  };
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

function initFacadeCanvases(size = 512) {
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
 * 1. Sleek Curtain-Wall Skyscraper Facade (Aeon Towers, Vivaldi, 202 Peaklane, Landco, Topaz)
 *    Note: Canvas y=0 corresponds to UV v=1 (top), y=size corresponds to UV v=0 (ground).
 */
function createGlassCurtainSet(maxAnisotropy: number): FacadeTextureSet {
  const { size, albedoC, emissiveC, roughC, bumpC, aCtx, eCtx, rCtx, bCtx } =
    initFacadeCanvases(512);
  const rand = makeSeededRand(1019);

  aCtx.fillStyle = '#3f5870';
  aCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#484848';
  rCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#d4d4d4';
  bCtx.fillRect(0, 0, size, size);

  const rows = 10;
  const cols = 10;
  const rowH = size / rows;
  const colW = size / cols;

  for (let r = 0; r < rows; r++) {
    const y = r * rowH;
    const isGround = r === rows - 1;
    // Anodized aluminum spandrel beam + shadow reveal groove between floors
    aCtx.fillStyle = '#293b4d';
    aCtx.fillRect(0, y, size, rowH * 0.21);
    aCtx.fillStyle = '#5c748c';
    aCtx.fillRect(0, y + 1, size, 2.5);
    aCtx.fillStyle = 'rgba(10, 16, 24, 0.48)';
    aCtx.fillRect(0, y + rowH * 0.19, size, 2.5);

    // Metallic spandrel roughness & crisp extruded mullion bump relief
    rCtx.fillStyle = '#565656';
    rCtx.fillRect(0, y, size, rowH * 0.21);
    bCtx.fillStyle = '#fafafa';
    bCtx.fillRect(0, y, size, rowH * 0.16);
    bCtx.fillStyle = '#1e1e1e';
    bCtx.fillRect(0, y + rowH * 0.16, size, 3);

    // Spandrel mechanical intake louver shadow lines on every 4th mechanical band
    if (r === 3) {
      aCtx.fillStyle = 'rgba(18, 28, 38, 0.45)';
      bCtx.fillStyle = '#303030';
      for (let ly = y + 3; ly < y + rowH * 0.18; ly += 3) {
        aCtx.fillRect(0, ly, size, 1.3);
        bCtx.fillRect(0, ly, size, 1.3);
      }
    }

    const floorLitProb = isGround ? 0.88 : 0.38 + rand() * 0.42;
    for (let c = 0; c < cols; c++) {
      const x = c * colW;
      // Raised vertical curtain-wall fin mullion between bays
      aCtx.fillStyle = '#68829a';
      aCtx.fillRect(x, y, 2.4, rowH);
      bCtx.fillStyle = '#ffffff';
      bCtx.fillRect(x, y, 3, rowH);
      rCtx.fillStyle = '#424242';
      rCtx.fillRect(x, y, 3, rowH);

      const wx = x + 3.2;
      const wy = y + rowH * 0.21;
      const ww = colW - 6.4;
      const wh = rowH * 0.75;

      const g = aCtx.createLinearGradient(wx, wy, wx, wy + wh);
      const bright = rand() > 0.45;
      g.addColorStop(0, bright ? '#8cbbe0' : '#74a5ca');
      g.addColorStop(0.52, '#487599');
      g.addColorStop(1, '#2c4c68');
      aCtx.fillStyle = g;
      aCtx.fillRect(wx, wy, ww, wh);

      // Subtle diagonal sky reflection sheen + crisp transom & vertical mullion
      aCtx.fillStyle = 'rgba(220, 240, 255, 0.14)';
      aCtx.fillRect(wx + 2, wy + 2, ww * 0.36, wh * 0.42);
      aCtx.fillStyle = 'rgba(24, 38, 54, 0.62)';
      aCtx.fillRect(wx + ww * 0.5 - 0.8, wy, 1.6, wh);
      aCtx.fillRect(wx, wy + wh * 0.68, ww, 1.4);

      // Mirror-smooth curtain glass roughness (#121212) vs deeply recessed glass pane in bump (#3c3c3c)
      rCtx.fillStyle = '#121212';
      rCtx.fillRect(wx, wy, ww, wh);
      bCtx.fillStyle = '#3c3c3c';
      bCtx.fillRect(wx, wy, ww, wh);
      bCtx.fillStyle = '#c8c8c8';
      bCtx.fillRect(wx + ww * 0.5 - 0.8, wy, 1.6, wh);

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
        eCtx.fillRect(wx + 1.5, wy + 1.5, ww - 3, wh - 3);
        if (!isGround && rand() < 0.38) {
          eCtx.fillStyle = 'rgba(18, 28, 42, 0.42)';
          eCtx.fillRect(wx + 1.5, wy + 1.5, ww - 3, wh * (0.25 + rand() * 0.25));
        }
        eCtx.fillStyle = 'rgba(20, 32, 46, 0.68)';
        eCtx.fillRect(wx + ww * 0.5 - 0.8, wy + 1, 1.6, wh - 2);
        eCtx.restore();
      }
    }
  }

  return {
    map: finalizeTexture(albedoC, true, maxAnisotropy),
    emissiveMap: finalizeTexture(emissiveC, true, maxAnisotropy),
    roughnessMap: finalizeTexture(roughC, false, maxAnisotropy),
    bumpMap: finalizeTexture(bumpC, false, maxAnisotropy),
  };
}

/**
 * 2. Articulated Residential Condo & Hotel Tower Facade
 *    (Marco Polo, Avida, Abreeza Place/Residences, Verdon Parc, One Oasis, Seda, Park Inn, Royal Mandaya)
 *    Bright architectural concrete piers, recessed sliding glass doors, and horizontal balcony railings!
 */
function createCondoHotelFacadeSet(maxAnisotropy: number): FacadeTextureSet {
  const { size, albedoC, emissiveC, roughC, bumpC, aCtx, eCtx, rCtx, bCtx } =
    initFacadeCanvases(512);
  const rand = makeSeededRand(2029);

  // High-value architectural concrete/stucco base so vertexColors paint clean whites, creams & terracottas
  aCtx.fillStyle = '#ebe6de';
  aCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#d4d4d4';
  rCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#dcdcdc';
  bCtx.fillRect(0, 0, size, size);

  const rows = 8;
  const cols = 6;
  const rowH = size / rows;
  const colW = size / cols;

  for (let r = 0; r < rows; r++) {
    const y = r * rowH;
    const isGround = r === rows - 1;

    // Projecting white concrete floor slab band + deep soffit drip shadow
    aCtx.fillStyle = '#f6f3ed';
    aCtx.fillRect(0, y, size, rowH * 0.19);
    aCtx.fillStyle = 'rgba(12, 16, 22, 0.22)';
    aCtx.fillRect(0, y + rowH * 0.19, size, 5);
    bCtx.fillStyle = '#ffffff';
    bCtx.fillRect(0, y, size, rowH * 0.18);
    bCtx.fillStyle = '#181818';
    bCtx.fillRect(0, y + rowH * 0.18, size, 4);
    rCtx.fillStyle = '#d8d8d8';
    rCtx.fillRect(0, y, size, rowH * 0.2);

    for (let c = 0; c < cols; c++) {
      const x = c * colW;
      // Precast architectural concrete joint score on structural piers
      aCtx.fillStyle = 'rgba(70, 66, 58, 0.16)';
      aCtx.fillRect(x, y + rowH * 0.2, 1.5, rowH * 0.8);
      bCtx.fillStyle = '#9c9c9c';
      bCtx.fillRect(x, y + rowH * 0.2, 2, rowH * 0.8);

      const padX = colW * 0.19;
      const wx = x + padX;
      const wy = y + rowH * 0.23;
      const ww = colW - padX * 2;
      const wh = rowH * 0.69;

      // Deep recessed balcony alcove soffit & side-cheek shadow
      if (!isGround) {
        aCtx.fillStyle = 'rgba(18, 24, 32, 0.34)';
        aCtx.fillRect(wx - 2, wy - 2, ww + 4, 6);
        aCtx.fillRect(wx - 2, wy, 5, wh);
        bCtx.fillStyle = '#222222';
        bCtx.fillRect(wx - 2, wy - 1, ww + 4, wh * 0.72);
      }

      // Recessed sliding balcony glass doors
      const g = aCtx.createLinearGradient(wx, wy, wx, wy + wh);
      g.addColorStop(0, '#6a8ba4');
      g.addColorStop(0.55, '#466278');
      g.addColorStop(1, '#2b3f4f');
      aCtx.fillStyle = g;
      aCtx.fillRect(wx, wy, ww, wh);

      // White aluminum center mullion & tempered-glass / metal-rail balcony balustrade across lower 36%
      aCtx.fillStyle = '#eae5dc';
      aCtx.fillRect(wx + ww * 0.5 - 1.5, wy, 3, wh);
      if (!isGround) {
        // Frosted/tinted glass balcony balustrade + stainless top handrail + vertical balusters
        aCtx.fillStyle = 'rgba(154, 182, 202, 0.78)';
        aCtx.fillRect(wx - 3, wy + wh * 0.62, ww + 6, wh * 0.22);
        aCtx.fillStyle = '#e2ddd3';
        aCtx.fillRect(wx - 4, wy + wh * 0.84, ww + 8, wh * 0.16);
        aCtx.fillStyle = '#f8f9fa';
        aCtx.fillRect(wx - 4, wy + wh * 0.59, ww + 8, 2.6);
        aCtx.fillStyle = 'rgba(52, 62, 72, 0.45)';
        for (let bx = wx; bx <= wx + ww; bx += ww * 0.25) {
          aCtx.fillRect(bx - 0.8, wy + wh * 0.6, 1.6, wh * 0.25);
        }
        // Strong outward 3D bump on balcony balustrade & slab nose vs recessed sliding glass behind it!
        bCtx.fillStyle = '#f8f8f8';
        bCtx.fillRect(wx - 4, wy + wh * 0.59, ww + 8, wh * 0.41);
        rCtx.fillStyle = '#363636';
        rCtx.fillRect(wx - 3, wy + wh * 0.59, ww + 6, wh * 0.25);
      }

      // Louvered AC condenser grille beside balcony on alternating bays
      if (!isGround && c % 2 === 1) {
        const lx = x + colW - padX + 3;
        const lw = Math.max(5, padX - 6);
        aCtx.fillStyle = '#b4ada1';
        aCtx.fillRect(lx, wy + 3, lw, wh * 0.52);
        aCtx.fillStyle = '#5c5852';
        bCtx.fillStyle = '#484848';
        for (let sy = wy + 5; sy < wy + wh * 0.52; sy += 3.2) {
          aCtx.fillRect(lx + 1, sy, lw - 2, 1.4);
          bCtx.fillRect(lx + 1, sy, lw - 2, 1.5);
        }
      }

      rCtx.fillStyle = '#1e1e1e';
      rCtx.fillRect(wx, wy, ww, wh * 0.6);
      bCtx.fillStyle = '#303030';
      bCtx.fillRect(wx, wy, ww, wh * 0.58);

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
        eCtx.fillRect(wx + 2, wy + 2, ww - 4, litH);
        if (!isGround && rand() < 0.45) {
          eCtx.fillStyle = 'rgba(30, 24, 18, 0.38)';
          const paneW = (ww - 4) * 0.46;
          eCtx.fillRect(
            rand() < 0.5 ? wx + 2 : wx + ww - 2 - paneW,
            wy + 2,
            paneW,
            litH
          );
        }
        eCtx.fillStyle = 'rgba(28, 32, 38, 0.72)';
        eCtx.fillRect(wx + ww * 0.5 - 1.5, wy + 2, 3, litH);
        eCtx.restore();
      }
    }
  }

  return {
    map: finalizeTexture(albedoC, true, maxAnisotropy),
    emissiveMap: finalizeTexture(emissiveC, true, maxAnisotropy),
    roughnessMap: finalizeTexture(roughC, false, maxAnisotropy),
    bumpMap: finalizeTexture(bumpC, false, maxAnisotropy),
  };
}

/**
 * 3. Philippine Institutional Campus, School & Hospital Exterior Corridor ("Pasilyo") Facade
 *    (UIC Father Selga & Bonifacio, Davao Doctors College & Hospital, Ateneo, UM, SPMC, Davao City Hall)
 *    Features continuous horizontal concrete sun-breaker walkways/parapets + recessed shaded corridor bays!
 */
function createCampusCorridorSet(maxAnisotropy: number): FacadeTextureSet {
  const { size, albedoC, emissiveC, roughC, bumpC, aCtx, eCtx, rCtx, bCtx } =
    initFacadeCanvases(512);
  const rand = makeSeededRand(5107);

  // Clean bright painted institutional concrete base
  aCtx.fillStyle = '#f2efe9';
  aCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#dcdcdc';
  rCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#e2e2e2';
  bCtx.fillRect(0, 0, size, size);

  const floors = 4; // 4 floors per 14.4m tile => exact 3.6m institutional story height!
  const cols = 6;
  const rowH = size / floors;
  const colW = size / cols;

  for (let r = 0; r < floors; r++) {
    const y = r * rowH;
    // Upper lintel / sun-breaker brow (top 18% of floor)
    aCtx.fillStyle = '#f7f5f0';
    aCtx.fillRect(0, y, size, rowH * 0.18);
    // Shaded open corridor / classroom transom band (middle 44% of floor)
    aCtx.fillStyle = '#cfd6dc';
    aCtx.fillRect(0, y + rowH * 0.18, size, rowH * 0.44);
    // Solid painted concrete exterior pasilyo parapet wall (bottom 38% of floor — iconic Philippine campus look!)
    aCtx.fillStyle = '#f0ede7';
    aCtx.fillRect(0, y + rowH * 0.62, size, rowH * 0.38);
    // Crisp shadow line under floor slab & parapet cap
    aCtx.fillStyle = 'rgba(0, 0, 0, 0.12)';
    aCtx.fillRect(0, y + rowH * 0.18, size, 4);
    aCtx.fillRect(0, y + rowH * 0.62, size, 3);

    bCtx.fillStyle = '#ffffff';
    bCtx.fillRect(0, y, size, rowH * 0.18);
    bCtx.fillRect(0, y + rowH * 0.62, size, rowH * 0.38);

    for (let c = 0; c < cols; c++) {
      const x = c * colW;
      // Crisp structural concrete column dividing bays
      aCtx.fillStyle = '#f6f4ef';
      aCtx.fillRect(x, y, colW * 0.16, rowH);
      bCtx.fillStyle = '#ffffff';
      bCtx.fillRect(x, y, colW * 0.16, rowH);

      // Modest horizontal classroom/hospital ribbon window inside shaded bay
      const wx = x + colW * 0.22;
      const wy = y + rowH * 0.24;
      const ww = colW * 0.7;
      const wh = rowH * 0.32;
      const g = aCtx.createLinearGradient(wx, wy, wx, wy + wh);
      g.addColorStop(0, '#627d92');
      g.addColorStop(1, '#3f5668');
      aCtx.fillStyle = g;
      aCtx.fillRect(wx, wy, ww, wh);
      // White window muntins
      aCtx.fillStyle = '#eae7e0';
      aCtx.fillRect(wx + ww * 0.33, wy, 2, wh);
      aCtx.fillRect(wx + ww * 0.66, wy, 2, wh);

      rCtx.fillStyle = '#383838';
      rCtx.fillRect(wx, wy, ww, wh);
      bCtx.fillStyle = '#585858';
      bCtx.fillRect(wx, wy, ww, wh);

      if (rand() < 0.45) {
        eCtx.save();
        eCtx.globalAlpha = 0.62;
        eCtx.fillStyle = '#eef6ff';
        eCtx.fillRect(wx + 2, wy + 2, ww - 4, wh - 4);
        eCtx.restore();
      }
    }
  }

  return {
    map: finalizeTexture(albedoC, true, maxAnisotropy),
    emissiveMap: finalizeTexture(emissiveC, true, maxAnisotropy),
    roughnessMap: finalizeTexture(roughC, false, maxAnisotropy),
    bumpMap: finalizeTexture(bumpC, false, maxAnisotropy),
  };
}

/**
 * 4. Davao Poblacion Streetfront Shophouse & Low-Rise Commercial Facade (2–4 Stories)
 *    Ground-floor storefront & awning at bottom (v=0..0.28) + clean plaster upper floors
 *    with realistically spaced casement windows (no dense black checkerboard!).
 */
function createCommercialShophouseSet(maxAnisotropy: number): FacadeTextureSet {
  const { size, albedoC, emissiveC, roughC, bumpC, aCtx, eCtx, rCtx, bCtx } =
    initFacadeCanvases(512);
  const rand = makeSeededRand(3041);

  aCtx.fillStyle = '#ebe5dc';
  aCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#dedede';
  rCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#dadada';
  bCtx.fillRect(0, 0, size, size);

  const floors = 4; // 4 floors per 13.6m tile => 3.4m per commercial story
  const cols = 5;
  const rowH = size / floors;
  const colW = size / cols;

  for (let r = 0; r < floors; r++) {
    const y = r * rowH;
    const isGround = r === floors - 1; // y near bottom => UV v near 0 (ground level!)

    // Molded concrete cornice / belt course + cast drip shadow
    aCtx.fillStyle = '#e4ddd2';
    aCtx.fillRect(0, y, size, 9);
    aCtx.fillStyle = 'rgba(18, 22, 28, 0.20)';
    aCtx.fillRect(0, y + 9, size, 3.5);
    bCtx.fillStyle = '#ffffff';
    bCtx.fillRect(0, y, size, 8);
    bCtx.fillStyle = '#242424';
    bCtx.fillRect(0, y + 8, size, 3);

    // Subtle plaster ashlar / hollow-block coursing relief across masonry wall
    for (let my = y + 14; my < y + rowH - 4; my += 14) {
      aCtx.fillStyle = 'rgba(85, 78, 68, 0.065)';
      aCtx.fillRect(0, my, size, 1);
      bCtx.fillStyle = '#bebebe';
      bCtx.fillRect(0, my, size, 1.2);
    }

    if (isGround) {
      // Poblacion / Chinatown commercial fascia signboard band + shadow reveal
      const signPalette = ['#9e2a24', '#1d5687', '#1e6946', '#b86e18', '#8a2c28'];
      for (let c = 0; c < cols; c++) {
        const x = c * colW;
        // Fluted shophouse party-wall pilaster column
        aCtx.fillStyle = '#dfd8cc';
        aCtx.fillRect(x, y + 9, 8, rowH - 9);
        bCtx.fillStyle = '#f8f8f8';
        bCtx.fillRect(x, y + 9, 8, rowH - 9);

        // Illuminated shopfront signboard plaque with crisp gold/ivory border
        const sx = x + 10;
        const sw = colW - 14;
        aCtx.fillStyle = signPalette[c % signPalette.length];
        aCtx.fillRect(sx, y + 10, sw, 16);
        aCtx.strokeStyle = '#f4dfb4';
        aCtx.lineWidth = 1.6;
        aCtx.strokeRect(sx + 1.5, y + 11.5, sw - 3, 13);
        // Stylized graphic bar suggesting shop lettering
        aCtx.fillStyle = '#fff5dc';
        aCtx.fillRect(sx + sw * 0.16, y + 16, sw * 0.68, 4);
        bCtx.fillStyle = '#ffffff';
        bCtx.fillRect(sx, y + 10, sw, 16);
        rCtx.fillStyle = '#525252';
        rCtx.fillRect(sx, y + 10, sw, 16);

        const wx = x + colW * 0.13;
        const wy = y + 31;
        const ww = colW * 0.74;
        const wh = rowH - 38;
        if (c % 4 === 2) {
          // Ribbed galvanized roll-up hardware shutter bay with deep bump grooves
          aCtx.fillStyle = '#c2c7cc';
          aCtx.fillRect(wx, wy, ww, wh);
          rCtx.fillStyle = '#6c6c6c';
          rCtx.fillRect(wx, wy, ww, wh);
          for (let sy = wy + 4; sy < wy + wh; sy += 6) {
            aCtx.fillStyle = '#8e959c';
            aCtx.fillRect(wx, sy, ww, 2);
            bCtx.fillStyle = '#383838';
            bCtx.fillRect(wx, sy, ww, 2.2);
            bCtx.fillStyle = '#efefef';
            bCtx.fillRect(wx, sy + 2.2, ww, 2.2);
          }
        } else {
          const g = aCtx.createLinearGradient(wx, wy, wx, wy + wh);
          g.addColorStop(0, '#6c8699');
          g.addColorStop(0.65, '#465a69');
          g.addColorStop(1, '#2f3e4a');
          aCtx.fillStyle = g;
          aCtx.fillRect(wx, wy, ww, wh);
          aCtx.fillStyle = '#e5dfd4';
          aCtx.fillRect(wx + ww * 0.5 - 1.5, wy, 3, wh);
          aCtx.fillRect(wx, wy + wh * 0.28, ww, 2);
          rCtx.fillStyle = '#1c1c1c';
          rCtx.fillRect(wx, wy, ww, wh);
          bCtx.fillStyle = '#363636';
          bCtx.fillRect(wx, wy, ww, wh);
          if (rand() < 0.88) {
            eCtx.fillStyle = '#ffd991';
            eCtx.fillRect(wx + 2, wy + 2, ww - 4, wh - 4);
            // Warm backlit shopfront fascia & display glow
            eCtx.fillStyle = 'rgba(255, 214, 138, 0.72)';
            eCtx.fillRect(sx + 3, y + 13, sw - 6, 10);
          }
        }
      }
    } else {
      // Upper shophouse floors: painted concrete pilasters, molded window hoods, casement mullions & AC louvers
      for (let c = 0; c < cols; c++) {
        const x = c * colW;
        // Fluted vertical party-wall pilaster relief
        aCtx.fillStyle = 'rgba(255, 252, 246, 0.34)';
        aCtx.fillRect(x, y + 9, 6, rowH - 9);
        bCtx.fillStyle = '#f0f0f0';
        bCtx.fillRect(x, y + 9, 6, rowH - 9);

        const padX = colW * 0.23;
        const wx = x + padX;
        const wy = y + rowH * 0.25;
        const ww = colW - padX * 2;
        const wh = rowH * 0.5;

        // Projecting concrete tropical sun-hood ("media agua") & sill + cast shadow
        aCtx.fillStyle = '#f7f3ec';
        aCtx.fillRect(wx - 5, wy - 6, ww + 10, 6);
        aCtx.fillRect(wx - 4, wy + wh, ww + 8, 4.5);
        aCtx.fillStyle = 'rgba(18, 22, 28, 0.24)';
        aCtx.fillRect(wx - 4, wy, ww + 8, 4);
        bCtx.fillStyle = '#ffffff';
        bCtx.fillRect(wx - 5, wy - 6, ww + 10, 6);
        bCtx.fillRect(wx - 4, wy + wh, ww + 8, 4.5);

        const g = aCtx.createLinearGradient(wx, wy, wx, wy + wh);
        g.addColorStop(0, '#688296');
        g.addColorStop(1, '#344654');
        aCtx.fillStyle = g;
        aCtx.fillRect(wx, wy, ww, wh);
        // Casement window frame & wrought-iron/concrete sill balustrade detail
        aCtx.fillStyle = '#ede8de';
        aCtx.fillRect(wx, wy + wh * 0.32, ww, 2);
        aCtx.fillRect(wx + ww * 0.5 - 1.2, wy, 2.4, wh);

        rCtx.fillStyle = '#222222';
        rCtx.fillRect(wx, wy, ww, wh);
        bCtx.fillStyle = '#3c3c3c';
        bCtx.fillRect(wx, wy, ww, wh);

        if (rand() < 0.46) {
          eCtx.save();
          eCtx.globalAlpha = 0.7 + rand() * 0.28;
          eCtx.fillStyle = rand() < 0.74 ? '#ffd280' : '#e4f2ff';
          eCtx.fillRect(wx + 2, wy + 2, ww - 4, wh - 4);
          eCtx.fillStyle = 'rgba(30, 34, 40, 0.68)';
          eCtx.fillRect(wx + ww * 0.5 - 1.2, wy + 2, 2.4, wh - 4);
          eCtx.restore();
        }
      }
    }
  }

  return {
    map: finalizeTexture(albedoC, true, maxAnisotropy),
    emissiveMap: finalizeTexture(emissiveC, true, maxAnisotropy),
    roughnessMap: finalizeTexture(roughC, false, maxAnisotropy),
    bumpMap: finalizeTexture(bumpC, false, maxAnisotropy),
  };
}

/**
 * 5. Clean Solid Architectural Precast / ACP Retail, Mall, Warehouse, Church & Parking Cladding
 *    ZERO residential/office square window grids! Crisp architectural panel seams, vertical
 *    fluted ribs, subtle horizontal louver bands, and clean ground-level plinth/glazing.
 */
function createSolidArchitecturalSet(maxAnisotropy: number): FacadeTextureSet {
  const { size, albedoC, emissiveC, roughC, bumpC, aCtx, eCtx, rCtx, bCtx } =
    initFacadeCanvases(512);
  const rand = makeSeededRand(6211);

  // High-value architectural precast concrete / ACP panel base
  aCtx.fillStyle = '#eeebe6';
  aCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#dadada';
  rCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#dcdcdc';
  bCtx.fillRect(0, 0, size, size);

  // Subtle architectural panel grid & vertical fluted precast reveals (looks great on malls, churches & warehouses!)
  const panelCols = 8;
  const panelRows = 6;
  const pw = size / panelCols;
  const ph = size / panelRows;

  for (let r = 0; r < panelRows; r++) {
    for (let c = 0; c < panelCols; c++) {
      const x = c * pw;
      const y = r * ph;
      const shade = (rand() - 0.5) * 11;
      const v = Math.round(237 + shade);
      aCtx.fillStyle = `rgb(${v},${v - 2},${v - 5})`;
      aCtx.fillRect(x + 1, y + 1, pw - 2, ph - 2);
      // Vertical architectural fluted precast rib micro-relief on alternating tiers
      if (r >= 1 && r <= 3) {
        for (let fx = x + 6; fx < x + pw - 4; fx += 8) {
          aCtx.fillStyle = 'rgba(255, 255, 255, 0.22)';
          aCtx.fillRect(fx, y + 3, 2, ph - 6);
          aCtx.fillStyle = 'rgba(70, 76, 84, 0.10)';
          aCtx.fillRect(fx + 2, y + 3, 2, ph - 6);
          bCtx.fillStyle = '#f2f2f2';
          bCtx.fillRect(fx, y + 3, 2.5, ph - 6);
          bCtx.fillStyle = '#ababab';
          bCtx.fillRect(fx + 2.5, y + 3, 2.5, ph - 6);
        }
      }
    }
  }

  // Fine architectural reveal joints (deep recessed shadow groove in bumpMap)
  aCtx.fillStyle = 'rgba(76, 82, 92, 0.24)';
  bCtx.fillStyle = '#484848';
  for (let c = 1; c < panelCols; c++) {
    aCtx.fillRect(c * pw - 1, 0, 2.2, size);
    bCtx.fillRect(c * pw - 1.5, 0, 3, size);
  }
  for (let r = 1; r < panelRows; r++) {
    aCtx.fillRect(0, r * ph - 1, size, 2.2);
    bCtx.fillRect(0, r * ph - 1.5, size, 3);
  }

  // Architectural clerestory / mechanical ventilation louver band near upper fascia
  aCtx.fillStyle = 'rgba(72, 84, 98, 0.30)';
  aCtx.fillRect(0, ph * 0.38, size, 12);
  bCtx.fillStyle = '#2e2e2e';
  for (let ly = ph * 0.38 + 1; ly < ph * 0.38 + 12; ly += 3) {
    bCtx.fillRect(0, ly, size, 1.6);
  }

  // Clean grounded stone plinth & recessed commercial entrance band at bottom (y = size - 54..size => v = 0..0.11)
  aCtx.fillStyle = '#dad6ce';
  aCtx.fillRect(0, size - 44, size, 44);
  // Spaced storefront entrance portals along ground base only
  for (let c = 1; c < panelCols; c += 3) {
    const gx = c * pw + 6;
    const gw = pw * 1.4;
    aCtx.fillStyle = '#5c768a';
    aCtx.fillRect(gx, size - 42, gw, 36);
    aCtx.fillStyle = '#e8e4dc';
    aCtx.fillRect(gx - 3, size - 46, gw + 6, 4);
    rCtx.fillStyle = '#2e2e2e';
    rCtx.fillRect(gx, size - 42, gw, 36);
    eCtx.fillStyle = '#ffe2a8';
    eCtx.fillRect(gx + 3, size - 39, gw - 6, 30);
  }
  // Subtle architectural LED fascia cove accent along upper mall/civic parapet
  eCtx.fillStyle = 'rgba(255, 222, 162, 0.52)';
  eCtx.fillRect(0, 10, size, 5);

  return {
    map: finalizeTexture(albedoC, true, maxAnisotropy),
    emissiveMap: finalizeTexture(emissiveC, true, maxAnisotropy),
    roughnessMap: finalizeTexture(roughC, false, maxAnisotropy),
    bumpMap: finalizeTexture(bumpC, false, maxAnisotropy),
  };
}

/**
 * 6. Authentic Filipino 1–2 Story Tropical Residential House & Samal Cottage Facade
 *    Calibrated to 6.4m vertical tile (`tileV = 0.64` world units = 2 true residential stories):
 *    - A 1-story bungalow (`3.3–4.1m`) samples ONLY the bottom half (`v = 0.05..0.55` = 1 single floor!)
 *    - A 2-story family home (`5.6–6.6m`) samples `v = 0.05..0.98` (= 2 clean residential floors!)
 *    - Features smooth painted hollow-block plaster, concrete foundation plinth, wide clean wall
 *      surfaces, concrete sun-brows ("media agua"), and realistic spaced jalousie/sliding windows!
 */
function createTropicalResidentialSet(maxAnisotropy: number): FacadeTextureSet {
  const { size, albedoC, emissiveC, roughC, bumpC, aCtx, eCtx, rCtx, bCtx } =
    initFacadeCanvases(512);
  const rand = makeSeededRand(4057);

  // Warm sunlit smooth Filipino painted plaster base (high value so vertexColors tint cleanly!)
  aCtx.fillStyle = '#f2ede4';
  aCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#e2e2e2';
  rCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#d4d4d4';
  bCtx.fillRect(0, 0, size, size);

  // Subtle warm plaster trowel grain + realistic hollow-block / plaster micro-relief
  for (let i = 0; i < 3200; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const v = 228 + Math.floor(rand() * 22);
    aCtx.fillStyle = `rgba(${v},${v - 2},${v - 6},0.36)`;
    aCtx.fillRect(x, y, 3, 2);
    const bv = 196 + Math.floor(rand() * 34);
    bCtx.fillStyle = `rgba(${bv},${bv},${bv},0.28)`;
    bCtx.fillRect(x, y, 2, 2);
  }

  // Subtle tropical monsoon dampness & splash patina near foundation skirt
  const baseWeatherGrad = aCtx.createLinearGradient(0, size - 92, 0, size - 30);
  baseWeatherGrad.addColorStop(0, 'rgba(92, 84, 72, 0)');
  baseWeatherGrad.addColorStop(1, 'rgba(76, 68, 56, 0.16)');
  aCtx.fillStyle = baseWeatherGrad;
  aCtx.fillRect(0, size - 92, size, 62);

  // Soft under-eave soffit shadow band at top of each residential story (v~1.0 and v~0.50)
  const drawSoffitShadow = (topY: number, heightPx: number, alpha: number) => {
    const sg = aCtx.createLinearGradient(0, topY, 0, topY + heightPx);
    sg.addColorStop(0, `rgba(24, 28, 34, ${alpha})`);
    sg.addColorStop(0.55, `rgba(24, 28, 34, ${alpha * 0.35})`);
    sg.addColorStop(1, 'rgba(24, 28, 34, 0)');
    aCtx.fillStyle = sg;
    aCtx.fillRect(0, topY, size, heightPx);
  };
  drawSoffitShadow(12, 28, 0.24);
  drawSoffitShadow(size * 0.48 + 9, 24, 0.19);

  // Bottom concrete plinth skirt (y = size - 34..size => UV v = 0..0.066, also used by buried foundation skirt!)
  aCtx.fillStyle = '#c8c1b5';
  aCtx.fillRect(0, size - 34, size, 34);
  aCtx.fillStyle = '#b0a89b';
  aCtx.fillRect(0, size - 36, size, 3);
  bCtx.fillStyle = '#f0f0f0';
  bCtx.fillRect(0, size - 34, size, 34);
  rCtx.fillStyle = '#f2f2f2';
  rCtx.fillRect(0, size - 34, size, 34);

  // Mid-height 2nd-floor concrete belt molding (y = size * 0.48) & eave fascia trim (y = 0..14)
  aCtx.fillStyle = '#e5dfd4';
  aCtx.fillRect(0, size * 0.48, size, 10);
  aCtx.fillRect(0, 0, size, 13);
  bCtx.fillStyle = '#fafafa';
  bCtx.fillRect(0, size * 0.48, size, 10);
  bCtx.fillRect(0, 0, size, 13);

  // ONLY 2 residential story bands across 512px, and ONLY 3 spaced bays across 512px (8.4m horizontal tile => 1 window per ~2.8m, ~68% clean painted wall!)
  const bays = 3;
  const bayW = size / bays;

  // Story 0 = upper floor (y = 18 .. size*0.48), Story 1 = ground floor (y = size*0.50 .. size - 34)
  const drawWindowWithCanopy = (
    wx: number,
    wy: number,
    ww: number,
    wh: number,
    litProb: number
  ) => {
    // Projecting concrete "media agua" window canopy & sill + cast shadow under canopy
    aCtx.fillStyle = '#faf7f2';
    aCtx.fillRect(wx - 8, wy - 8, ww + 16, 7);
    aCtx.fillRect(wx - 4, wy + wh, ww + 8, 5);
    aCtx.fillStyle = 'rgba(18, 22, 28, 0.20)';
    aCtx.fillRect(wx - 6, wy - 1, ww + 12, 5);
    aCtx.fillStyle = 'rgba(60, 56, 48, 0.08)';
    aCtx.fillRect(wx - 3, wy + wh + 5, ww + 6, 6);
    bCtx.fillStyle = '#ffffff';
    bCtx.fillRect(wx - 8, wy - 8, ww + 16, 7);
    bCtx.fillRect(wx - 4, wy + wh, ww + 8, 5);

    // Outer white/wood window trim frame
    aCtx.fillStyle = '#f7f4ee';
    aCtx.fillRect(wx - 3, wy - 1, ww + 6, wh + 2);

    // Tinted residential casement/jalousie glass
    const g = aCtx.createLinearGradient(wx, wy, wx, wy + wh);
    g.addColorStop(0, '#5a7384');
    g.addColorStop(0.55, '#425766');
    g.addColorStop(1, '#2d3c47');
    aCtx.fillStyle = g;
    aCtx.fillRect(wx, wy, ww, wh);

    // Crisp 2-pane sliding / jalousie horizontal & vertical mullions
    aCtx.fillStyle = '#ede8de';
    aCtx.fillRect(wx + ww * 0.5 - 1.5, wy, 3, wh);
    aCtx.fillStyle = 'rgba(235, 232, 224, 0.48)';
    for (let jy = wy + wh * 0.25; jy < wy + wh - 3; jy += wh * 0.25) {
      aCtx.fillRect(wx, jy, ww, 1.3);
    }

    rCtx.fillStyle = '#242424';
    rCtx.fillRect(wx, wy, ww, wh);
    bCtx.fillStyle = '#525252';
    bCtx.fillRect(wx, wy, ww, wh);

    if (rand() < litProb + 0.1) {
      eCtx.save();
      eCtx.globalAlpha = 0.72 + rand() * 0.26;
      eCtx.fillStyle = rand() < 0.78 ? '#ffc66d' : '#ffe8b5';
      eCtx.fillRect(wx + 2, wy + 2, ww - 4, wh - 4);
      eCtx.fillStyle = 'rgba(36, 28, 20, 0.55)';
      eCtx.fillRect(wx + ww * 0.5 - 1.2, wy + 2, 2.4, wh - 4);
      eCtx.restore();
    }
  };

  for (let c = 0; c < bays; c++) {
    const bx = c * bayW;
    // Subtle corner/bay pilaster relief strip
    aCtx.fillStyle = 'rgba(255, 253, 248, 0.28)';
    aCtx.fillRect(bx, 13, 6, size - 47);
    bCtx.fillStyle = '#e8e8e8';
    bCtx.fillRect(bx, 13, 6, size - 47);

    // Upper-story window (spacious clean stucco margins on both sides!)
    const uw = bayW * 0.34;
    const uh = size * 0.16;
    const ux = bx + (bayW - uw) * 0.5;
    const uy = size * 0.16;
    drawWindowWithCanopy(ux, uy, uw, uh, 0.35);

    // Ground-story bay: middle bay gets a warm timber front door + porch light, side bays get residential windows
    if (c === 1) {
      const dw = bayW * 0.24;
      const dh = size * 0.27;
      const dx = bx + (bayW - dw) * 0.5;
      const dy = size - 34 - dh;
      // Porch canopy over front door + cast shadow
      aCtx.fillStyle = '#faf7f2';
      aCtx.fillRect(dx - 11, dy - 9, dw + 22, 8);
      aCtx.fillStyle = 'rgba(18, 22, 28, 0.22)';
      aCtx.fillRect(dx - 9, dy - 1, dw + 18, 5);
      bCtx.fillStyle = '#ffffff';
      bCtx.fillRect(dx - 11, dy - 9, dw + 22, 8);
      // Warm Philippine mahogany/narra paneled front door
      aCtx.fillStyle = '#73482d';
      aCtx.fillRect(dx, dy, dw, dh);
      aCtx.strokeStyle = '#55321c';
      aCtx.lineWidth = 2;
      aCtx.strokeRect(dx + 4, dy + 5, dw - 8, dh * 0.42);
      aCtx.strokeRect(dx + 4, dy + dh * 0.52, dw - 8, dh * 0.4);
      bCtx.fillStyle = '#888888';
      bCtx.fillRect(dx, dy, dw, dh);
      rCtx.fillStyle = '#6e6e6e';
      rCtx.fillRect(dx, dy, dw, dh);
    } else {
      const gw = bayW * 0.36;
      const gh = size * 0.17;
      const gx = bx + (bayW - gw) * 0.5;
      const gy = size * 0.63;
      drawWindowWithCanopy(gx, gy, gw, gh, 0.48);
    }
  }

  return {
    map: finalizeTexture(albedoC, true, maxAnisotropy),
    emissiveMap: finalizeTexture(emissiveC, true, maxAnisotropy),
    roughnessMap: finalizeTexture(roughC, false, maxAnisotropy),
    bumpMap: finalizeTexture(bumpC, false, maxAnisotropy),
  };
}

/**
 * Clean architectural concrete/gravel flat roof membrane + bump relief (ZERO giant fake X-crosses!).
 */
function createRooftopTextures(maxAnisotropy: number): {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} {
  const size = 256;
  const c = document.createElement('canvas');
  const b = document.createElement('canvas');
  c.width = b.width = size;
  c.height = b.height = size;
  const ctx = c.getContext('2d')!;
  const bCtx = b.getContext('2d')!;
  const rand = makeSeededRand(9901);

  // Neutral high-value concrete deck so vertexColors control exact roof tone cleanly
  ctx.fillStyle = '#d6dade';
  ctx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#8a8a8a';
  bCtx.fillRect(0, 0, size, size);

  // Subtle weathered waterproofing membrane / slab tonal variation per tile quadrant
  for (let gy = 0; gy < 4; gy++) {
    for (let gx = 0; gx < 4; gx++) {
      const delta = Math.round((rand() - 0.5) * 14);
      const v = 214 + delta;
      ctx.fillStyle = `rgb(${v},${v + 2},${v + 4})`;
      ctx.fillRect(gx * 64 + 1, gy * 64 + 1, 62, 62);
    }
  }

  // Crisp concrete expansion joint grid, slab bevels & recessed scupper drain grates
  ctx.strokeStyle = 'rgba(82, 90, 100, 0.36)';
  ctx.lineWidth = 1.8;
  bCtx.strokeStyle = '#2c2c2c';
  bCtx.lineWidth = 2.6;
  for (let p = 64; p < size; p += 64) {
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

    // Sunlit bevel lip beside control joint
    ctx.fillStyle = 'rgba(248, 250, 252, 0.32)';
    ctx.fillRect(p + 1.5, 0, 1.5, size);
    ctx.fillRect(0, p + 1.5, size, 1.5);
    bCtx.fillStyle = '#cccccc';
    bCtx.fillRect(p + 2, 0, 2, size);
    bCtx.fillRect(0, p + 2, size, 2);
  }
  // Subtle roof access hatch & storm drain scupper detail in two quadrants
  for (const [hx, hy] of [[24, 24], [156, 156]] as const) {
    ctx.strokeStyle = 'rgba(72, 80, 90, 0.38)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(hx, hy, 16, 16);
    bCtx.fillStyle = '#b4b4b4';
    bCtx.fillRect(hx, hy, 16, 16);
    bCtx.strokeStyle = '#343434';
    bCtx.strokeRect(hx, hy, 16, 16);
  }

  // Fine weathered aggregate & tropical rain-pond patina micro-grain
  for (let i = 0; i < 3000; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const v = 186 + Math.floor(rand() * 50);
    ctx.fillStyle = `rgba(${v},${v + 1},${v + 2},0.42)`;
    ctx.fillRect(x, y, 2, 2);
    const bv = 112 + Math.floor(rand() * 56);
    bCtx.fillStyle = `rgba(${bv},${bv},${bv},0.4)`;
    bCtx.fillRect(x, y, 2, 2);
  }

  return {
    map: finalizeTexture(c, true, maxAnisotropy),
    bumpMap: finalizeTexture(b, false, maxAnisotropy),
  };
}

/**
 * Ribbed Corrugated GI Sheet / Spanish-Tile Roof Albedo, Bump & Roughness Maps for Pitched Roofs & Barrel Vaults!
 * Mapped with `wrapS = RepeatWrapping` (horizontal ribs along U) and `wrapT = ClampToEdgeWrapping`
 * where `v = 0.0` (canvas bottom `y = 511`) is the EAVE GUTTER / DRIP EDGE and `v = 1.0` (canvas top `y = 0`)
 * is the 3D RAISED RIDGE CAP FLASHING!
 */
function createCorrugatedRoofTextures(maxAnisotropy: number): {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  const size = 512;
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
  rCtx.fillStyle = '#a4a4a4';
  rCtx.fillRect(0, 0, size, size);

  // 1. Parallel standing-seam / corrugated GI & clay-rib profiles running down roof slope (y = 20 .. 492)
  const ribs = 40;
  const ribW = size / ribs;
  for (let i = 0; i < ribs; i++) {
    const x = i * ribW;
    // Slight per-sheet tonal weathering so roofs don't look machine-uniform
    if (i % 5 === 0) {
      const sheetDelta = Math.round((rand() - 0.5) * 14);
      ctx.fillStyle =
        sheetDelta >= 0
          ? `rgba(255,255,255,${(sheetDelta / 120).toFixed(3)})`
          : `rgba(38,44,50,${(-sheetDelta / 110).toFixed(3)})`;
      ctx.fillRect(x, 18, ribW * 5, size - 36);
    }

    // Sunlit rib crown
    ctx.fillStyle = 'rgba(255, 255, 255, 0.36)';
    ctx.fillRect(x, 18, ribW * 0.36, size - 34);
    // Shaded rib valley
    ctx.fillStyle = 'rgba(28, 36, 44, 0.23)';
    ctx.fillRect(x + ribW * 0.52, 18, ribW * 0.36, size - 34);

    bCtx.fillStyle = '#ececec';
    bCtx.fillRect(x, 18, ribW * 0.4, size - 34);
    bCtx.fillStyle = '#282828';
    bCtx.fillRect(x + ribW * 0.5, 18, ribW * 0.4, size - 34);

    rCtx.fillStyle = '#8c8c8c';
    rCtx.fillRect(x, 18, ribW * 0.38, size - 34);
    rCtx.fillStyle = '#bcbcbc';
    rCtx.fillRect(x + ribW * 0.5, 18, ribW * 0.4, size - 34);
  }

  // 2. Horizontal overlapping GI sheet purlin seams + fastener shadow line + subtle rainwater patina
  for (const y of [118, 224, 332, 434]) {
    ctx.fillStyle = 'rgba(22, 28, 34, 0.24)';
    ctx.fillRect(0, y, size, 3.5);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.28)';
    ctx.fillRect(0, y + 3.5, size, 2.0);
    const lapPatina = ctx.createLinearGradient(0, y + 5, 0, y + 26);
    lapPatina.addColorStop(0, 'rgba(54, 48, 38, 0.10)');
    lapPatina.addColorStop(1, 'rgba(54, 48, 38, 0)');
    ctx.fillStyle = lapPatina;
    ctx.fillRect(0, y + 5, size, 21);

    bCtx.fillStyle = '#ffffff';
    bCtx.fillRect(0, y - 2, size, 3);
    bCtx.fillStyle = '#222222';
    bCtx.fillRect(0, y + 1, size, 3);
  }

  // 3. Subtle tropical sun-bleach near ridge & weathered patina near lower eave + organic micro-grain
  const slopeGrad = ctx.createLinearGradient(0, 22, 0, size - 22);
  slopeGrad.addColorStop(0, 'rgba(255, 252, 244, 0.14)');
  slopeGrad.addColorStop(0.55, 'rgba(255, 255, 255, 0)');
  slopeGrad.addColorStop(1, 'rgba(30, 34, 38, 0.16)');
  ctx.fillStyle = slopeGrad;
  ctx.fillRect(0, 22, size, size - 44);

  for (let i = 0; i < 3200; i++) {
    const x = rand() * size;
    const y = 22 + rand() * (size - 44);
    const isDark = rand() < 0.38;
    ctx.fillStyle = isDark
      ? 'rgba(64, 58, 48, 0.14)'
      : 'rgba(248, 250, 252, 0.20)';
    ctx.fillRect(x, y, 2.5, 2.5);
    const rv = 136 + Math.floor(rand() * 72);
    rCtx.fillStyle = `rgba(${rv},${rv},${rv},0.35)`;
    rCtx.fillRect(x, y, 3, 3);
  }

  // 4. TOP OF CANVAS (`y = 0 .. 24`, UV `v = 0.953 .. 1.0`): RAISED 3D ROOF RIDGE CAP FLASHING!
  const ridgeGrad = ctx.createLinearGradient(0, 0, 0, 20);
  ridgeGrad.addColorStop(0, '#fafcfd');
  ridgeGrad.addColorStop(0.48, '#edf1f5');
  ridgeGrad.addColorStop(0.82, '#cfd6de');
  ridgeGrad.addColorStop(1, '#9aa3ad');
  ctx.fillStyle = ridgeGrad;
  ctx.fillRect(0, 0, size, 19);
  // Segment joints along ridge cap tiles
  ctx.fillStyle = 'rgba(40, 48, 58, 0.26)';
  for (let rx = 16; rx < size; rx += 32) {
    ctx.fillRect(rx, 0, 1.8, 19);
  }
  // Crisp cast drop-shadow right under the ridge cap skirt onto the ribbed slope
  const ridgeShadow = ctx.createLinearGradient(0, 19, 0, 30);
  ridgeShadow.addColorStop(0, 'rgba(14, 18, 24, 0.48)');
  ridgeShadow.addColorStop(0.5, 'rgba(14, 18, 24, 0.18)');
  ridgeShadow.addColorStop(1, 'rgba(14, 18, 24, 0)');
  ctx.fillStyle = ridgeShadow;
  ctx.fillRect(0, 19, size, 11);

  bCtx.fillStyle = '#ffffff';
  bCtx.fillRect(0, 0, size, 18);
  bCtx.fillStyle = '#141414';
  bCtx.fillRect(0, 18, size, 5);
  rCtx.fillStyle = '#6c6c6c';
  rCtx.fillRect(0, 0, size, 19);

  // 5. BOTTOM OF CANVAS (`y = 488 .. 512`, UV `v = 0.0 .. 0.047`): EAVE FASCIA, GUTTER & DRIP SHADOW!
  const eavePreShadow = ctx.createLinearGradient(0, size - 26, 0, size - 13);
  eavePreShadow.addColorStop(0, 'rgba(20, 26, 32, 0)');
  eavePreShadow.addColorStop(1, 'rgba(20, 26, 32, 0.34)');
  ctx.fillStyle = eavePreShadow;
  ctx.fillRect(0, size - 26, size, 13);
  // Bright metal gutter rim + deep dark eave drip-edge lip
  ctx.fillStyle = '#eef2f6';
  ctx.fillRect(0, size - 13, size, 5);
  ctx.fillStyle = '#555e68';
  ctx.fillRect(0, size - 8, size, 8);

  bCtx.fillStyle = '#202020';
  bCtx.fillRect(0, size - 18, size, 5);
  bCtx.fillStyle = '#f6f6f6';
  bCtx.fillRect(0, size - 13, size, 7);
  bCtx.fillStyle = '#181818';
  bCtx.fillRect(0, size - 6, size, 6);
  rCtx.fillStyle = '#787878';
  rCtx.fillRect(0, size - 14, size, 14);

  return {
    map: finalizeTexture(c, true, maxAnisotropy, 1, 1, true),
    bumpMap: finalizeTexture(b, false, maxAnisotropy, 1, 1, true),
    roughnessMap: finalizeTexture(r, false, maxAnisotropy, 1, 1, true),
  };
}

/**
 * Spanish / Mediterranean Scalloped Barrel Clay Tile Roof Albedo, Bump & Roughness Maps!
 * Neutral high-value alabaster base so vertexColors tint terracotta, burnt sienna, mission brown,
 * and glazed resort green tiles cleanly. Mapped with `wrapS = RepeatWrapping` and `wrapT = ClampToEdgeWrapping`
 * (`v = 1.0` = mortared barrel ridge cap, `v = 0.0` = scalloped eave lip).
 */
function createClayTileRoofTextures(maxAnisotropy: number): {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  const size = 512;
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
  rCtx.fillStyle = '#bababa';
  rCtx.fillRect(0, 0, size, size);

  const cols = 20;
  const rows = 13;
  const colW = size / cols;
  const slopeTop = 22;
  const slopeBottom = size - 16;
  const rowH = (slopeBottom - slopeTop) / rows;

  // 1. Overlapping curved Spanish barrel tiles (cap + pan courses with staggered subtle kiln shade)
  for (let row = 0; row < rows; row++) {
    const y0 = slopeTop + row * rowH;
    const y1 = y0 + rowH;

    for (let col = 0; col < cols; col++) {
      const x0 = col * colW;
      const kilnJitter = (rand() - 0.5) * 26;
      const baseV = Math.max(188, Math.min(250, Math.round(226 + kilnJitter)));

      // Convex cap tile (left 58% of column)
      const capGrad = ctx.createLinearGradient(x0, y0, x0 + colW * 0.62, y0);
      capGrad.addColorStop(0, `rgb(${baseV - 18},${baseV - 22},${baseV - 26})`);
      capGrad.addColorStop(0.36, `rgb(${Math.min(255, baseV + 22)},${Math.min(255, baseV + 18)},${Math.min(255, baseV + 14)})`);
      capGrad.addColorStop(0.75, `rgb(${baseV - 6},${baseV - 10},${baseV - 14})`);
      capGrad.addColorStop(1, `rgb(${baseV - 38},${baseV - 42},${baseV - 46})`);
      ctx.fillStyle = capGrad;
      ctx.fillRect(x0, y0, colW * 0.62, rowH + 1);

      // Concave pan channel (right 38% of column)
      const panGrad = ctx.createLinearGradient(x0 + colW * 0.62, y0, x0 + colW, y0);
      panGrad.addColorStop(0, `rgb(${baseV - 46},${baseV - 50},${baseV - 54})`);
      panGrad.addColorStop(0.5, `rgb(${baseV - 22},${baseV - 26},${baseV - 30})`);
      panGrad.addColorStop(1, `rgb(${baseV - 34},${baseV - 38},${baseV - 42})`);
      ctx.fillStyle = panGrad;
      ctx.fillRect(x0 + colW * 0.62, y0, colW * 0.38, rowH + 1);

      // Scalloped horizontal course overlap shadow at bottom of each barrel tile!
      ctx.fillStyle = 'rgba(20, 16, 14, 0.38)';
      ctx.beginPath();
      ctx.arc(x0 + colW * 0.31, y1, colW * 0.32, 0.08 * Math.PI, 0.92 * Math.PI);
      ctx.lineWidth = 3.2;
      ctx.strokeStyle = 'rgba(22, 16, 14, 0.42)';
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(x0 + colW * 0.31, y1 - 2.2, colW * 0.3, 0.1 * Math.PI, 0.9 * Math.PI);
      ctx.lineWidth = 1.8;
      ctx.strokeStyle = 'rgba(255, 250, 244, 0.38)';
      ctx.stroke();

      // Bump map: high rounded crown on cap tile, deep trough in pan + step at course lip
      const bGrad = bCtx.createLinearGradient(x0, y0, x0 + colW, y0);
      bGrad.addColorStop(0, '#969696');
      bGrad.addColorStop(0.32, '#f6f6f6');
      bGrad.addColorStop(0.62, '#686868');
      bGrad.addColorStop(0.82, '#262626');
      bGrad.addColorStop(1, '#585858');
      bCtx.fillStyle = bGrad;
      bCtx.fillRect(x0, y0, colW, rowH);
      bCtx.fillStyle = '#161616';
      bCtx.fillRect(x0, y1 - 3, colW * 0.64, 3.2);

      // Roughness: slightly smoother glazed/sun-polished crown, rougher matte pan trough
      rCtx.fillStyle = rand() > 0.5 ? '#8e8e8e' : '#9a9a9a';
      rCtx.fillRect(x0 + 2, y0, colW * 0.56, rowH - 2);
      rCtx.fillStyle = '#cecece';
      rCtx.fillRect(x0 + colW * 0.6, y0, colW * 0.4, rowH);
    }

    // Subtle horizontal course shadow line
    ctx.fillStyle = 'rgba(24, 18, 14, 0.22)';
    ctx.fillRect(0, y1 - 1.5, size, 2.2);
  }

  // 2. Organic tropical lichen / kiln speckle micro-patina
  for (let i = 0; i < 3400; i++) {
    const x = rand() * size;
    const y = slopeTop + rand() * (slopeBottom - slopeTop);
    ctx.fillStyle =
      rand() < 0.45 ? 'rgba(48, 38, 28, 0.14)' : 'rgba(255, 250, 244, 0.16)';
    ctx.fillRect(x, y, 2.4, 2.4);
  }

  // 3. TOP (`y = 0 .. 24`, UV `v = 1.0`): Mortared Half-Round Clay Ridge Cap Tiles!
  const ridgeGrad = ctx.createLinearGradient(0, 0, 0, 21);
  ridgeGrad.addColorStop(0, '#faf6f0');
  ridgeGrad.addColorStop(0.5, '#e8dfd4');
  ridgeGrad.addColorStop(0.85, '#c6bbb0');
  ridgeGrad.addColorStop(1, '#8e8379');
  ctx.fillStyle = ridgeGrad;
  ctx.fillRect(0, 0, size, 21);
  for (let rx = 0; rx < size; rx += colW * 1.25) {
    ctx.fillStyle = 'rgba(40, 30, 24, 0.34)';
    ctx.fillRect(rx, 0, 2.5, 20);
    ctx.fillStyle = 'rgba(255, 252, 248, 0.42)';
    ctx.fillRect(rx + 2.5, 1, 3, 18);
  }
  // Mortar bed & cast shadow below ridge cap
  ctx.fillStyle = 'rgba(222, 216, 206, 0.65)';
  ctx.fillRect(0, 18, size, 4);
  const rShadow = ctx.createLinearGradient(0, 22, 0, 33);
  rShadow.addColorStop(0, 'rgba(18, 14, 12, 0.5)');
  rShadow.addColorStop(1, 'rgba(18, 14, 12, 0)');
  ctx.fillStyle = rShadow;
  ctx.fillRect(0, 22, size, 11);

  bCtx.fillStyle = '#ffffff';
  bCtx.fillRect(0, 0, size, 20);
  bCtx.fillStyle = '#121212';
  bCtx.fillRect(0, 20, size, 5);

  // 4. BOTTOM (`y = size - 16 .. size`, UV `v = 0.0`): Scalloped Eave Bird-Stop & Fascia Trim
  ctx.fillStyle = '#ddd4c8';
  ctx.fillRect(0, size - 15, size, 6);
  ctx.fillStyle = '#4a423c';
  ctx.fillRect(0, size - 9, size, 9);
  for (let col = 0; col < cols; col++) {
    const cx = col * colW + colW * 0.31;
    ctx.fillStyle = '#1e1815';
    ctx.beginPath();
    ctx.arc(cx, size - 9, colW * 0.24, Math.PI, 0);
    ctx.fill();
  }
  bCtx.fillStyle = '#f2f2f2';
  bCtx.fillRect(0, size - 15, size, 6);
  bCtx.fillStyle = '#141414';
  bCtx.fillRect(0, size - 9, size, 9);

  return {
    map: finalizeTexture(c, true, maxAnisotropy, 1, 1, true),
    bumpMap: finalizeTexture(b, false, maxAnisotropy, 1, 1, true),
    roughnessMap: finalizeTexture(r, false, maxAnisotropy, 1, 1, true),
  };
}

/**
 * Raised Curbed Concrete Sidewalk Albedo & Bump Maps!
 * UV `u = 0.0 .. 0.22` = vertical curb face + rounded curb nosing;
 * UV `u = 0.22 .. 1.0` = brushed concrete sidewalk slabs with transverse expansion joints.
 */
function createSidewalkTextures(maxAnisotropy: number): {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} {
  const w = 256;
  const h = 256;
  const c = document.createElement('canvas');
  const b = document.createElement('canvas');
  c.width = b.width = w;
  c.height = b.height = h;
  const ctx = c.getContext('2d')!;
  const bCtx = b.getContext('2d')!;
  const rand = makeSeededRand(5391);

  // Warm sun-washed Philippine concrete sidewalk base
  ctx.fillStyle = '#cfc9be';
  ctx.fillRect(0, 0, w, h);
  bCtx.fillStyle = '#929292';
  bCtx.fillRect(0, 0, w, h);

  // Curb face (x = 0 .. 44) & bright sunlit curb bullnose (x = 44 .. 62)
  const curbGrad = ctx.createLinearGradient(0, 0, 64, 0);
  curbGrad.addColorStop(0, '#7c7972');
  curbGrad.addColorStop(0.62, '#a7a299');
  curbGrad.addColorStop(0.76, '#ebe6dc');
  curbGrad.addColorStop(0.92, '#dcd6ca');
  curbGrad.addColorStop(1, '#cfc9be');
  ctx.fillStyle = curbGrad;
  ctx.fillRect(0, 0, 66, h);

  bCtx.fillStyle = '#5c5c5c';
  bCtx.fillRect(0, 0, 40, h);
  bCtx.fillStyle = '#f0f0f0';
  bCtx.fillRect(42, 0, 18, h);

  // Outer building/planting edge bevel (x = 236 .. 256)
  ctx.fillStyle = '#b4aea2';
  ctx.fillRect(w - 18, 0, 18, h);
  bCtx.fillStyle = '#686868';
  bCtx.fillRect(w - 14, 0, 14, h);

  // Subtle per-slab tonal variation & transverse concrete control joints every 32px
  const jointStep = 32;
  for (let y = 0; y < h; y += jointStep) {
    const delta = Math.round((rand() - 0.5) * 12);
    ctx.fillStyle =
      delta >= 0
        ? `rgba(255, 252, 246, ${(delta / 130).toFixed(3)})`
        : `rgba(60, 56, 50, ${(-delta / 130).toFixed(3)})`;
    ctx.fillRect(60, y + 2, w - 78, jointStep - 3);

    // Control joint groove + highlight lip
    ctx.fillStyle = 'rgba(58, 54, 48, 0.42)';
    ctx.fillRect(0, y, w, 2.2);
    ctx.fillStyle = 'rgba(250, 248, 242, 0.38)';
    ctx.fillRect(44, y + 2.2, w - 58, 1.5);

    bCtx.fillStyle = '#242424';
    bCtx.fillRect(0, y, w, 2.5);
    bCtx.fillStyle = '#dadada';
    bCtx.fillRect(44, y + 2.5, w - 58, 1.8);
  }

  // Longitudinal mid-walk score line on wider sidewalks
  ctx.fillStyle = 'rgba(72, 68, 62, 0.22)';
  ctx.fillRect(154, 0, 1.6, h);
  bCtx.fillStyle = '#4c4c4c';
  bCtx.fillRect(154, 0, 1.8, h);

  // Brushed concrete aggregate & subtle tropical rain-stain micro-grain
  for (let i = 0; i < 2800; i++) {
    const x = rand() * w;
    const y = rand() * h;
    const v = 165 + Math.floor(rand() * 75);
    ctx.fillStyle = `rgba(${v},${v - 2},${v - 6},0.28)`;
    ctx.fillRect(x, y, 2, 1.6);
    const bv = 110 + Math.floor(rand() * 68);
    bCtx.fillStyle = `rgba(${bv},${bv},${bv},0.34)`;
    bCtx.fillRect(x, y, 2, 2);
  }

  return {
    map: finalizeTexture(c, true, maxAnisotropy, 1, 1),
    bumpMap: finalizeTexture(b, false, maxAnisotropy, 1, 1),
  };
}

/**
 * Clean Asphalt Intersection Junction Pad Texture (zero lane stripes, subtle turning tire wear + manhole).
 */
function createIntersectionAsphaltTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d')!;
  const rand = makeSeededRand(9941);

  ctx.fillStyle = '#23272e';
  ctx.fillRect(0, 0, size, size);

  // Subtle radial intersection polish / tire wear in center
  const wear = ctx.createRadialGradient(size * 0.5, size * 0.5, 10, size * 0.5, size * 0.5, size * 0.46);
  wear.addColorStop(0, 'rgba(54, 59, 68, 0.34)');
  wear.addColorStop(0.68, 'rgba(42, 47, 54, 0.16)');
  wear.addColorStop(1, 'rgba(28, 32, 38, 0)');
  ctx.fillStyle = wear;
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 2400; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const g = 28 + Math.floor(rand() * 20);
    ctx.fillStyle = `rgb(${g},${g + 2},${g + 5})`;
    ctx.fillRect(x, y, 2, 2);
  }

  // Subtle cast-iron utility manhole cover near center
  ctx.fillStyle = '#383d45';
  ctx.beginPath();
  ctx.arc(size * 0.52, size * 0.48, 9, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#1b1e24';
  ctx.lineWidth = 1.8;
  ctx.stroke();

  return finalizeTexture(c, true, maxAnisotropy, 1, 1);
}

/**
 * Crisp Continental White Pedestrian Crosswalk (Zebra Bars + Stop Line) RGBA Decal Texture!
 * UV `u = 0 .. 1` across road width; UV `v = 0 .. 1` along road approach (`v = 0.08..0.20` = stop bar,
 * `v = 0.32..0.94` = bold high-visibility continental zebra bars with subtle wheel-track wear).
 */
function createCrosswalkTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const w = 256;
  const h = 256;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  const rand = makeSeededRand(4483);

  ctx.clearRect(0, 0, w, h);

  // Subtle dark asphalt backing under zebra zone so markings read razor-sharp against underlying lane lines
  const padGrad = ctx.createLinearGradient(0, 8, 0, h - 8);
  padGrad.addColorStop(0, 'rgba(33, 37, 44, 0)');
  padGrad.addColorStop(0.12, 'rgba(33, 37, 44, 0.88)');
  padGrad.addColorStop(0.88, 'rgba(33, 37, 44, 0.88)');
  padGrad.addColorStop(1, 'rgba(33, 37, 44, 0)');
  ctx.fillStyle = padGrad;
  ctx.fillRect(6, 6, w - 12, h - 12);

  // Thick white stop bar (`y = 204 .. 230`, near vehicle approach side)
  ctx.fillStyle = '#eef2f6';
  ctx.fillRect(14, 206, w - 28, 22);

  // 7 bold continental pedestrian zebra bars (`y = 22 .. 176`)
  const barCount = 7;
  const marginX = 16;
  const spanX = w - marginX * 2;
  const slotW = spanX / barCount;
  const barW = slotW * 0.56;
  for (let i = 0; i < barCount; i++) {
    const bx = marginX + i * slotW + (slotW - barW) * 0.5;
    ctx.fillStyle = '#f2f5f8';
    ctx.fillRect(bx, 22, barW, 154);
    // Subtle thermoplastic edge bevel
    ctx.strokeStyle = 'rgba(180, 188, 198, 0.55)';
    ctx.lineWidth = 1.2;
    ctx.strokeRect(bx, 22, barW, 154);
  }

  // Subtle realistic tire-track wear scuffing across thermoplastic paint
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
  const w = 256;
  const h = 256;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  const rand = makeSeededRand(7723);

  ctx.fillStyle = '#22262d';
  ctx.fillRect(0, 0, w, h);

  ctx.fillStyle = '#6c727a';
  ctx.fillRect(0, 0, 12, h);
  ctx.fillRect(w - 12, 0, 12, h);
  ctx.fillStyle = '#484d54';
  ctx.fillRect(12, 0, 3, h);
  ctx.fillRect(w - 15, 0, 3, h);

  for (let i = 0; i < 2000; i++) {
    const x = 16 + rand() * (w - 32);
    const y = rand() * h;
    const g = 28 + Math.floor(rand() * 20);
    ctx.fillStyle = `rgb(${g},${g + 2},${g + 5})`;
    ctx.fillRect(x, y, 2, 2);
  }

  ctx.fillStyle = '#d9ac36';
  ctx.fillRect(w / 2 - 4, 0, 2.5, h);
  ctx.fillRect(w / 2 + 1.5, 0, 2.5, h);

  ctx.fillStyle = 'rgba(225, 232, 240, 0.72)';
  for (let y = 10; y < h; y += 52) {
    ctx.fillRect(w * 0.27, y, 2.5, 24);
    ctx.fillRect(w * 0.73 - 2.5, y, 2.5, 24);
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
  bumpMap: THREE.CanvasTexture;
  emissiveMap: THREE.CanvasTexture;
} {
  const size = 512;
  const c = document.createElement('canvas');
  const b = document.createElement('canvas');
  const e = document.createElement('canvas');
  c.width = b.width = e.width = size;
  c.height = b.height = e.height = size;
  const ctx = c.getContext('2d')!;
  const bCtx = b.getContext('2d')!;
  const eCtx = e.getContext('2d')!;
  const rand = makeSeededRand(4829);

  // Natural tropical neighborhood ground base: lush carabao-grass & warm garden loam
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

  // 1. Soft mottled tropical lawn, swept garden earth ("bakuran") & leaf-mulch patches (seamless wrapped)
  for (let i = 0; i < 220; i++) {
    const cx = rand() * size;
    const cy = rand() * size;
    const rad = 18 + rand() * 44;
    const roll = rand();
    const colorStop =
      roll < 0.46
        ? 'rgba(74, 102, 54, 0.46)' // sun-lit carabao grass
        : roll < 0.80
        ? 'rgba(88, 76, 58, 0.42)'  // warm swept tropical garden earth
        : 'rgba(50, 74, 42, 0.48)'; // shaded mango/banana garden canopy turf
    drawWrapped((ox, oy) => {
      const g = ctx.createRadialGradient(cx + ox, cy + oy, rad * 0.15, cx + ox, cy + oy, rad);
      g.addColorStop(0, colorStop);
      g.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(cx + ox, cy + oy, rad, 0, Math.PI * 2);
      ctx.fill();
    });
  }

  // 2. Staggered, rotated residential courtyard pads, driveways & garden footpaths (zero rigid grid lines!)
  for (let i = 0; i < 92; i++) {
    const px = rand() * size;
    const py = rand() * size;
    const ang = (rand() - 0.5) * Math.PI; // varied compound orientations matching angled streets
    const pw = 16 + rand() * 20;
    const ph = 12 + rand() * 16;
    const padRoll = rand();
    const cVal = 96 + Math.floor(rand() * 24);
    const padFill =
      padRoll < 0.58
        ? `rgba(${cVal}, ${cVal - 2}, ${cVal - 8}, 0.56)` // weathered brushed concrete patio/carport
        : `rgba(${cVal + 6}, ${cVal - 6}, ${cVal - 18}, 0.52)`; // compacted gravel/terracotta courtyard
    const hasWalkway = rand() < 0.78;
    const walkLen = 14 + rand() * 22;
    const hasLantern = rand() < 0.58;

    drawWrapped((ox, oy) => {
      ctx.save();
      ctx.translate(px + ox, py + oy);
      ctx.rotate(ang);
      ctx.fillStyle = padFill;
      ctx.fillRect(-pw * 0.5, -ph * 0.5, pw, ph);

      // Subtle garden hedge / planter shadow along two sides of the courtyard pad
      ctx.fillStyle = 'rgba(30, 48, 24, 0.44)';
      ctx.fillRect(-pw * 0.5 - 2, -ph * 0.5 - 2, pw + 4, 2.5);
      ctx.fillRect(-pw * 0.5 - 2, -ph * 0.5, 2.5, ph);

      // Narrow driveway / stepping-stone footpath extending from the courtyard
      if (hasWalkway) {
        ctx.fillStyle = 'rgba(116, 114, 106, 0.54)';
        ctx.fillRect(-3.2, ph * 0.5, 6.4, walkLen * 0.65);
        ctx.fillStyle = 'rgba(130, 126, 116, 0.58)';
        for (let st = 0; st < 4; st++) {
          ctx.fillRect(-ph * 0.5 - 5 - st * 4.8, -2, 3.2, 3.4);
        }
      }
      ctx.restore();

      bCtx.save();
      bCtx.translate(px + ox, py + oy);
      bCtx.rotate(ang);
      bCtx.fillStyle = '#9a9a9a';
      bCtx.fillRect(-pw * 0.5, -ph * 0.5, pw, ph);
      if (hasWalkway) {
        bCtx.fillStyle = '#a8a8a8';
        bCtx.fillRect(-3.2, ph * 0.5, 6.4, walkLen * 0.65);
      }
      bCtx.restore();

      if (hasLantern) {
        const lr = 11 + (i % 7) * 2;
        const lg = eCtx.createRadialGradient(px + ox, py + oy, 1.2, px + ox, py + oy, lr);
        lg.addColorStop(0, 'rgba(255, 196, 104, 0.34)');
        lg.addColorStop(1, 'rgba(0, 0, 0, 0)');
        eCtx.fillStyle = lg;
        eCtx.beginPath();
        eCtx.arc(px + ox, py + oy, lr, 0, Math.PI * 2);
        eCtx.fill();
      }
    });
  }

  // 3. Organic turf, soil & pebble micro-grain across the entire tile
  for (let i = 0; i < 8200; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const pick = rand();
    ctx.fillStyle =
      pick < 0.50
        ? 'rgba(56, 86, 44, 0.28)'
        : pick < 0.82
        ? 'rgba(104, 92, 72, 0.24)'
        : 'rgba(138, 136, 128, 0.20)';
    ctx.fillRect(x, y, 2, 2);
    const bv = 96 + Math.floor(rand() * 64);
    bCtx.fillStyle = `rgba(${bv},${bv},${bv},0.28)`;
    bCtx.fillRect(x, y, 2, 2);
  }

  return {
    map: finalizeTexture(c, true, maxAnisotropy, 1, 1),
    bumpMap: finalizeTexture(b, false, maxAnisotropy, 1, 1),
    emissiveMap: finalizeTexture(e, true, maxAnisotropy, 1, 1),
  };
}

function createTerrainDetailTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 512;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const rand = makeSeededRand(5519);

  // Neutral high-value organic base so terrain vertexColors stay faithful while gaining rich soil/grass micro-variation
  ctx.fillStyle = '#dde3d7';
  ctx.fillRect(0, 0, size, size);

  // Soft mottled grass tufts, sun-cured meadow patches & volcanic loam pockets
  for (let i = 0; i < 460; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 7 + rand() * 26;
    const g = ctx.createRadialGradient(x, y, 1, x, y, r);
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
  }

  // Subtle agricultural field / footpath micro-traces
  ctx.strokeStyle = 'rgba(168, 148, 122, 0.16)';
  ctx.lineWidth = 1.6;
  for (let i = 0; i < 14; i++) {
    const x0 = rand() * size;
    const y0 = rand() * size;
    const ang = rand() * Math.PI;
    const len = 36 + rand() * 72;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x0 + Math.cos(ang) * len, y0 + Math.sin(ang) * len);
    ctx.stroke();
  }

  for (let i = 0; i < 11500; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 1 + rand() * 2.8;
    const shade = 178 + Math.floor(rand() * 70);
    ctx.fillStyle = `rgba(${shade},${shade + 4},${shade - 3},0.36)`;
    ctx.fillRect(x, y, r, r);
  }

  return finalizeTexture(c, true, maxAnisotropy, 64, 64);
}

function createCoastalHighwayTextures(maxAnisotropy: number): {
  map: THREE.CanvasTexture;
  emissiveMap: THREE.CanvasTexture;
} {
  const w = 256;
  const h = 256;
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
  ctx.fillRect(0, 0, 18, h);
  ctx.fillStyle = '#2f6d63';
  ctx.fillRect(18, 0, 8, h);

  ctx.fillStyle = '#7e8690';
  ctx.fillRect(w - 14, 0, 14, h);

  for (let i = 0; i < 1800; i++) {
    const x = 28 + rand() * (w - 44);
    const y = rand() * h;
    const g = 30 + Math.floor(rand() * 18);
    ctx.fillStyle = `rgb(${g},${g + 2},${g + 5})`;
    ctx.fillRect(x, y, 2, 2);
  }

  ctx.fillStyle = '#ecc240';
  ctx.fillRect(w - 18, 0, 3, h);
  ctx.fillStyle = 'rgba(236, 242, 248, 0.85)';
  ctx.fillRect(28, 0, 2.5, h);
  for (let y = 10; y < h; y += 48) {
    ctx.fillRect(w * 0.42, y, 2.5, 22);
    ctx.fillRect(w * 0.68, y, 2.5, 22);
  }

  eCtx.fillStyle = '#000000';
  eCtx.fillRect(0, 0, w, h);
  const drawPool = (cx: number, cy: number, r: number, col: string) => {
    const g = eCtx.createRadialGradient(cx, cy, 4, cx, cy, r);
    g.addColorStop(0, col);
    g.addColorStop(0.5, 'rgba(255, 188, 92, 0.34)');
    g.addColorStop(1, 'rgba(0, 0, 0, 0)');
    eCtx.fillStyle = g;
    ctx.beginPath();
    eCtx.beginPath();
    eCtx.arc(cx, cy, r, 0, Math.PI * 2);
    eCtx.fill();
  };
  drawPool(w * 0.56, 64, 78, 'rgba(255, 222, 154, 0.88)');
  drawPool(w * 0.56, 192, 78, 'rgba(255, 222, 154, 0.88)');
  eCtx.fillStyle = 'rgba(255, 184, 88, 0.24)';
  eCtx.fillRect(4, 0, 12, h);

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
    g.addColorStop(0, bright ? 'rgba(235, 244, 226, 0.32)' : 'rgba(138, 158, 130, 0.34)');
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
  const terrainDetailMap = createTerrainDetailTexture(maxAnisotropy);
  const urbanGrid = createUrbanGridTextures(maxAnisotropy);

  const disposeSet = (set: FacadeTextureSet) => {
    set.map.dispose();
    set.emissiveMap.dispose();
    set.roughnessMap.dispose();
    set.bumpMap.dispose();
  };

  return {
    glassTower,
    hotelTower,
    campusCorridor,
    commercialMidrise,
    retailSolid,
    tropicalResidential,
    rooftopMap: rooftop.map,
    rooftopBumpMap: rooftop.bumpMap,
    corrugatedRoofMap: corrugated.map,
    corrugatedRoofBumpMap: corrugated.bumpMap,
    corrugatedRoofRoughnessMap: corrugated.roughnessMap,
    clayTileRoofMap: clayTile.map,
    clayTileRoofBumpMap: clayTile.bumpMap,
    clayTileRoofRoughnessMap: clayTile.roughnessMap,
    asphaltRoadMap,
    asphaltRoadEmissiveMap,
    intersectionAsphaltMap,
    sidewalkMap: sidewalk.map,
    sidewalkBumpMap: sidewalk.bumpMap,
    crosswalkMap,
    coastalHighwayMap: coastal.map,
    coastalHighwayEmissiveMap: coastal.emissiveMap,
    parkTurfMap,
    terrainDetailMap,
    urbanGridMap: urbanGrid.map,
    urbanGridBumpMap: urbanGrid.bumpMap,
    urbanGridEmissiveMap: urbanGrid.emissiveMap,
    dispose: () => {
      disposeSet(glassTower);
      disposeSet(hotelTower);
      disposeSet(campusCorridor);
      disposeSet(commercialMidrise);
      disposeSet(retailSolid);
      disposeSet(tropicalResidential);
      rooftop.map.dispose();
      rooftop.bumpMap.dispose();
      corrugated.map.dispose();
      corrugated.bumpMap.dispose();
      corrugated.roughnessMap.dispose();
      clayTile.map.dispose();
      clayTile.bumpMap.dispose();
      clayTile.roughnessMap.dispose();
      asphaltRoadMap.dispose();
      asphaltRoadEmissiveMap.dispose();
      intersectionAsphaltMap.dispose();
      sidewalk.map.dispose();
      sidewalk.bumpMap.dispose();
      crosswalkMap.dispose();
      coastal.map.dispose();
      coastal.emissiveMap.dispose();
      parkTurfMap.dispose();
      terrainDetailMap.dispose();
      urbanGrid.map.dispose();
      urbanGrid.bumpMap.dispose();
      urbanGrid.emissiveMap.dispose();
    },
  };
}
