import * as THREE from 'three';
import type {
  ItineraryStop,
  LightingPreset,
  TerrainSettings,
  WorldLayerVisibility,
} from '../types/explorer';
import type { CityTextureAtlas } from './textures';
import {
  WARPED_TERRAIN_XS,
  WARPED_TERRAIN_ZS,
  davaoMainlandCoastX,
  fbm2D,
  latLngToWorldXZ,
  metersToWorldY,
  samalEastCoastX,
  samalIslandMask,
  samalWestCoastX,
  sampleCoastalSignedDistance,
  sampleCoastalSignedInfo,
  sampleRenderedTerrainWorldY,
  sampleTerrainHeightMeters,
  type CelestialLightingConfig,
} from './davaoGeo';
import {
  ALL_REAL_BUILDINGS,
  ALL_REAL_ROADS,
  REAL_DAVAO_PARKS,
  REAL_DAVAO_TREE_ROWS,
  REAL_DAVAO_WATER_POLYS,
} from './davaoMapData';
import { createDvoAirportComplex } from './dvoAirport';
import {
  createMagsaysayParkComplex,
  isMagsaysayTreeClearZone,
} from './magsaysayPark';
import {
  createBucanaExtradosedBridge,
  sampleBucanaBridgeProfile,
} from './bucanaBridge';
import {
  createTimesBeachEsplanadeComplex,
  isTimesBeachInfillClearZone,
  isTimesBeachTreeClearZone,
  sampleCoastalAtGradeFactor,
  sampleRotundaRoadwayWorldY,
} from './timesBeachEsplanade';
import {
  ALL_RIVER_POLYGONS,
  EXACT_INLAND_RIVER_BRIDGES,
  HYDRO_AND_AIRPORT_DATA,
  isInsideAnyRiverWater,
  isInsideDvoAerodrome,
  sampleRiverChannelInfo,
  sampleRiverWaterSurfaceWorldY,
} from './hydrologyAndCoast';
import {
  COMPOUND_EXCLUSION_ZONES,
  LANDMARK_COASTAL_GROYNES,
  LANDMARK_COMPOUND_BUILDINGS,
  LANDMARK_SWIMMING_POOLS,
} from './landmarkCompounds';
import {
  REGIONAL_SECTOR_COUNT,
  buildLandmarkPoolsAndGroynesGeometry,
  buildRealParksGeometry,
  buildRealRoadGeometries,
  buildSectorizedBuildingsGeometry,
  createHighlandEmergentTreeGeometries,
  createOrchardUnderstoryGeometries,
  createRealisticPalmTreeGeometries,
  createRealisticRainTreeGeometries,
  createTropicalRoadsideShrubGeometry,
  getRegionalSectorIndex,
  type BuildingSectorChunk,
  type FloraSpecies,
  type RealBuildingFootprint,
  type RealRoadSegment,
  type RoadsideShrubSeed,
} from './realGeometry';
import { createBotanicalTextures } from './foliageTextures';
import {
  SIDC_LIMAO_ROUNDABOUT_XZ,
  SIDC_WESTERN_RAMPS_XZ,
  createSidcConnectorBridge,
  isBuildingClearedBySidcRightOfWay,
} from './sidcBridge';
import {
  CSM_FAR_CASCADE_SHADOW_LAYER,
  CSM_MID_CASCADE_SHADOW_LAYER,
  enableCsmCascadeLayers,
} from './hardwareRenderingPipeline';
import {
  createMarineFleet,
  createSculptedMooredBangkaGeometry,
} from './marineFleet';
import { createDavaoTrafficSystem } from './davaoTraffic';
import {
  generateUrbanBlockInfill,
  isMisTaggedOsmSlab,
} from './urbanBlockInfill';
import { createHeroWaterfrontsAndLandmarks } from './heroWaterfrontsAndLandmarks';
import {
  createNaturalLandscapesSystem,
  sampleBananaPlantationField,
} from './naturalLandscapes';
import {
  type WeatherModulatedState,
  type WetRoadShaderUniforms,
  enhanceAsphaltMaterialWithWetReflections,
} from './weatherAndDroneTours';
import {
  computeCloudShadowStrength,
  GLSL_INTERIOR_PARALLAX_PARS,
  GLSL_SUN_PROJECTED_CLOUD_SHADOW_PARS,
} from './atmosphericRealism';

interface TreePlacement {
  x: number;
  z: number;
  scale: number;
  rotY: number;
  tint: number;
}

export interface DavaoCityWorld {
  root: THREE.Group;
  terrainMesh: THREE.Mesh;
  markerHitTargets: THREE.Object3D[];
  updateTerrainExaggeration: (exaggeration: number) => void;
  updateAtmosphericLighting: (cfg: CelestialLightingConfig) => void;
  updateWeatherSurface: (state: WeatherModulatedState) => void;
  updateNightLighting: (nightStrength: number, elapsedSeconds: number) => void;
  updateDynamicElements: (
    elapsedSeconds: number,
    nightStrength: number,
    cameraPos: THREE.Vector3
  ) => void;
  updateItineraryOverlay: (
    stops: ItineraryStop[],
    activeStopIndex: number,
    lighting: LightingPreset,
    terrain: TerrainSettings
  ) => void;
  setWorldLayerVisibility: (layers: WorldLayerVisibility) => void;
  dispose: () => void;
}

export interface ItineraryLegArchControlPoints {
  p0: { x: number; y: number; z: number };
  p1: { x: number; y: number; z: number };
  p2: { x: number; y: number; z: number };
  p3: { x: number; y: number; z: number };
  archSpanLift: number;
}

/**
 * Computes smooth C∞ Cubic Bezier control points for a single itinerary leg arch,
 * ensuring short city hops (e.g. People's Park -> San Pedro Cathedral) and long
 * cross-strait jumps both form graceful, rounded parabolic rainbow arches that
 * clear any intervening terrain ridges with zero angular kinks.
 */
export function computeItineraryLegArchControlPoints(
  a: { x: number; y: number; z: number },
  b: { x: number; y: number; z: number },
  exaggeration: number
): ItineraryLegArchControlPoints {
  const horizDist = Math.hypot(b.x - a.x, b.z - a.z);
  let maxMidGroundY = Math.min(a.y, b.y);
  for (let s = 1; s <= 7; s++) {
    const f = s / 8;
    const mx = a.x + (b.x - a.x) * f;
    const mz = a.z + (b.z - a.z) * f;
    const gy = Math.max(0.18, sampleRenderedTerrainWorldY(mx, mz, exaggeration));
    if (gy > maxMidGroundY) maxMidGroundY = gy;
  }

  const archSpanLift = Math.min(
    115,
    Math.max(11.5, Math.pow(Math.max(1, horizDist), 0.78) * 0.92)
  );
  const baseTopY = Math.max(a.y, b.y, maxMidGroundY + 4.5);
  const shoulderY = baseTopY + archSpanLift * 1.28;

  return {
    p0: { x: a.x, y: a.y, z: a.z },
    p1: {
      x: a.x + (b.x - a.x) * 0.25,
      y: shoulderY,
      z: a.z + (b.z - a.z) * 0.25,
    },
    p2: {
      x: a.x + (b.x - a.x) * 0.75,
      y: shoulderY,
      z: a.z + (b.z - a.z) * 0.75,
    },
    p3: { x: b.x, y: b.y, z: b.z },
    archSpanLift,
  };
}

export function computeItineraryLegArchPoints(
  a: { x: number; y: number; z: number },
  b: { x: number; y: number; z: number },
  exaggeration: number,
  segments = 64
): Array<{ x: number; y: number; z: number }> {
  const { p0, p1, p2, p3 } = computeItineraryLegArchControlPoints(
    a,
    b,
    exaggeration
  );
  const count = Math.max(8, segments);
  const pts: Array<{ x: number; y: number; z: number }> = [];
  for (let i = 0; i <= count; i++) {
    const t = i / count;
    const mt = 1 - t;
    const w0 = mt * mt * mt;
    const w1 = 3 * mt * mt * t;
    const w2 = 3 * mt * t * t;
    const w3 = t * t * t;
    pts.push({
      x: w0 * p0.x + w1 * p1.x + w2 * p2.x + w3 * p3.x,
      y: w0 * p0.y + w1 * p1.y + w2 * p2.y + w3 * p3.y,
      z: w0 * p0.z + w1 * p1.z + w2 * p2.z + w3 * p3.z,
    });
  }
  return pts;
}

function makeSeededRand(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0xffffffff;
  };
}

function createCanvasBadgeTexture(
  text: string,
  options: {
    bg: string;
    border: string;
    color: string;
    width?: number;
    height?: number;
    fontSize?: number;
    circle?: boolean;
  }
): THREE.CanvasTexture {
  const w = options.width ?? 256;
  const h = options.height ?? 64;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, w, h);

  if (options.circle) {
    const r = Math.min(w, h) * 0.42;
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, r, 0, Math.PI * 2);
    ctx.fillStyle = options.bg;
    ctx.fill();
    ctx.lineWidth = 6;
    ctx.strokeStyle = options.border;
    ctx.stroke();
  } else {
    const rad = 14;
    ctx.beginPath();
    ctx.roundRect(6, 6, w - 12, h - 12, rad);
    ctx.fillStyle = options.bg;
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = options.border;
    ctx.stroke();
  }

  ctx.fillStyle = options.color;
  ctx.font = `700 ${options.fontSize ?? 26}px "Plus Jakarta Sans", system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, w / 2, h / 2 + 1);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function cleanRing2D(raw: ReadonlyArray<[number, number]>): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  for (let i = 0; i < raw.length; i++) {
    const [x, z] = raw[i];
    if (out.length > 0) {
      const [px, pz] = out[out.length - 1];
      if (Math.hypot(x - px, z - pz) < 0.05) continue;
    }
    out.push([x, z]);
  }
  if (out.length >= 2) {
    const [fx, fz] = out[0];
    const [lx, lz] = out[out.length - 1];
    if (Math.hypot(fx - lx, fz - lz) < 0.05) {
      out.pop();
    }
  }
  return out;
}

function signedArea2D(ring: ReadonlyArray<[number, number]>): number {
  let area = 0;
  for (let i = 0; i < ring.length; i++) {
    const [x1, z1] = ring[i];
    const [x2, z2] = ring[(i + 1) % ring.length];
    area += x1 * z2 - x2 * z1;
  }
  return area * 0.5;
}

/**
 * Builds exact satellite- & OpenStreetMap-contoured river multipolygons (`davao-river`,
 * `matina-river`, `talomo-river`, `bago-river`, `lipadas-river`) with dry river islands,
 * subdivided cross-channel triangles (zero land pokethrough), and smooth RGBA vertex-alpha
 * feathering at Davao Gulf estuary mouths so rivers blend organically into the ocean!
 */
export function buildRealWaterwaysGeometry(exaggeration: number): THREE.BufferGeometry {
  const pos: number[] = [];
  const uv: number[] = [];
  const col: number[] = [];
  const idx: number[] = [];

  // Slightly lighter, natural tropical sapphire-cobalt river colors (converted from sRGB to Three.js linear RGB!)
  const deepChannelCol = new THREE.Color(0x144b8c);
  const bankEdgeCol = new THREE.Color(0x1e5ea3);
  const mouthSeaCol = new THREE.Color(0x0d3972);
  const inlandPondCol = new THREE.Color(0x185396);

  for (const river of ALL_RIVER_POLYGONS) {
    const cleanOuter = cleanRing2D(river.outer);
    if (cleanOuter.length < 3) continue;
    const outerArea = signedArea2D(cleanOuter);
    const orderedOuter = outerArea > 0 ? [...cleanOuter].reverse() : cleanOuter;

    const orderedHoles: Array<Array<[number, number]>> = [];
    for (const hRaw of river.holes) {
      const ch = cleanRing2D(hRaw);
      if (ch.length < 3) continue;
      const hArea = signedArea2D(ch);
      orderedHoles.push(hArea < 0 ? [...ch].reverse() : ch);
    }

    const contourV2 = orderedOuter.map(([x, z]) => new THREE.Vector2(x, z));
    const holesV2 = orderedHoles.map((hr) => hr.map(([x, z]) => new THREE.Vector2(x, z)));
    const tris = THREE.ShapeUtils.triangulateShape(contourV2, holesV2);
    if (tris.length === 0) continue;

    const flatPts: Array<[number, number]> = [...orderedOuter];
    for (const hr of orderedHoles) {
      flatPts.push(...hr);
    }

    let triIndices: Array<[number, number, number]> = tris.map(([a, b, c]) => [a, b, c]);

    // Watertight 0-T-junction Conforming Edge Subdivision:
    //   - Southern Davao rivers: MAX_EDGE = 2.0u (20m, 7 passes)
    //   - Northern Lasang–Panabo–Carmen–Tagum floodplain rivers: MAX_EDGE = 5.5u (55m, 4 passes)
    // Every edge > MAX_EDGE is flagged globally per pass so both adjacent triangles share
    // the exact midpoint vertex with zero cracks or T-junction gaps!
    const isNorthRiver =
      river.mouthXZ[1] < -1760 || river.id.startsWith('north-');
    const MAX_EDGE = isNorthRiver ? 16.0 : 2.0;
    const maxSubdivPasses = isNorthRiver ? 2 : 7;
    const edgeKey = (u: number, v: number): string => (u < v ? `${u}_${v}` : `${v}_${u}`);
    const dist2D = (u: number, v: number): number =>
      Math.hypot(flatPts[u][0] - flatPts[v][0], flatPts[u][1] - flatPts[v][1]);

    for (let pass = 0; pass < maxSubdivPasses; pass++) {
      const edgeMidMap = new Map<string, number>();
      const maybeFlagEdge = (u: number, v: number) => {
        if (dist2D(u, v) <= MAX_EDGE) return;
        const k = edgeKey(u, v);
        if (edgeMidMap.has(k)) return;
        const pu = flatPts[u];
        const pv = flatPts[v];
        const mIdx = flatPts.length;
        flatPts.push([(pu[0] + pv[0]) * 0.5, (pu[1] + pv[1]) * 0.5]);
        edgeMidMap.set(k, mIdx);
      };

      for (let t = 0; t < triIndices.length; t++) {
        const [a, b, c] = triIndices[t];
        maybeFlagEdge(a, b);
        maybeFlagEdge(b, c);
        maybeFlagEdge(c, a);
      }
      if (edgeMidMap.size === 0) break;

      const nextTris: Array<[number, number, number]> = [];
      for (let t = 0; t < triIndices.length; t++) {
        const [a, b, c] = triIndices[t];
        const mAB = edgeMidMap.get(edgeKey(a, b));
        const mBC = edgeMidMap.get(edgeKey(b, c));
        const mCA = edgeMidMap.get(edgeKey(c, a));
        const splitCount =
          (mAB !== undefined ? 1 : 0) +
          (mBC !== undefined ? 1 : 0) +
          (mCA !== undefined ? 1 : 0);

        if (splitCount === 0) {
          nextTris.push([a, b, c]);
        } else if (splitCount === 3) {
          nextTris.push(
            [a, mAB!, mCA!],
            [mAB!, b, mBC!],
            [mCA!, mBC!, c],
            [mAB!, mBC!, mCA!]
          );
        } else if (splitCount === 1) {
          let v0 = a,
            v1 = b,
            v2 = c,
            m01 = mAB;
          if (mBC !== undefined) {
            v0 = b;
            v1 = c;
            v2 = a;
            m01 = mBC;
          } else if (mCA !== undefined) {
            v0 = c;
            v1 = a;
            v2 = b;
            m01 = mCA;
          }
          nextTris.push([v0, m01!, v2], [m01!, v1, v2]);
        } else {
          // splitCount === 2: rotate cyclically so (v2, v0) is the single unsplit edge
          let v0 = a,
            v1 = b,
            v2 = c,
            m01 = mAB,
            m12 = mBC;
          if (mAB === undefined) {
            v0 = b;
            v1 = c;
            v2 = a;
            m01 = mBC;
            m12 = mCA;
          } else if (mBC === undefined) {
            v0 = c;
            v1 = a;
            v2 = b;
            m01 = mCA;
            m12 = mAB;
          }
          nextTris.push([m01!, v1, m12!]);
          if (dist2D(v0, m12!) <= dist2D(m01!, v2)) {
            nextTris.push([v0, m01!, m12!], [v0, m12!, v2]);
          } else {
            nextTris.push([v0, m01!, v2], [m01!, m12!, v2]);
          }
        }
      }
      triIndices = nextTris;
    }

    const base = pos.length / 3;
    const [mx, mz] = river.mouthXZ;
    const mRad = Math.max(6, river.mouthRadius);
    const radProbes = isNorthRiver ? [1.85] : [0.72, 1.42];
    const angProbeCount = isNorthRiver ? 4 : 8;
    const angProbeStep = (Math.PI * 2) / angProbeCount;

    for (let i = 0; i < flatPts.length; i++) {
      const [x, z] = flatPts[i];
      const rInfo = sampleRiverChannelInfo(x, z, exaggeration);
      const shoreSigned = sampleCoastalSignedDistance(x, z);
      const distMouth = Math.hypot(x - mx, z - mz);

      const hydroY = Math.max(0.01, rInfo.waterSurfaceM / 10 + 0.035);
      let maxEnvTerrY = sampleRenderedTerrainWorldY(x, z, exaggeration);
      // Sample surrounding in-channel / waterline-lip points so piecewise-linear
      // terrain grid creases across curved river bends never poke through!
      for (const rad of radProbes) {
        for (let k = 0; k < angProbeCount; k++) {
          const ang = k * angProbeStep;
          const sx = x + Math.cos(ang) * rad;
          const sz = z + Math.sin(ang) * rad;
          const sInfo = sampleRiverChannelInfo(sx, sz, exaggeration);
          if (!sInfo.inIsland && sInfo.signedBankDist >= -0.45) {
            const ty = sampleRenderedTerrainWorldY(sx, sz, exaggeration);
            if (ty > maxEnvTerrY) maxEnvTerrY = ty;
          }
        }
      }

      // Feather every river estuary smoothly into the Gulf surf line (shoreSigned -> 0) so no blue river polygon overlaps surf!
      const mouthZone = Math.max(
        rInfo.oceanBlend,
        shoreSigned < 8.5 ? Math.max(0, Math.min(1, (7.5 - shoreSigned) / 6.8)) : 0
      );
      const safeFloorY = maxEnvTerrY + 0.072 * (1 - mouthZone);
      const y = Math.max(hydroY, safeFloorY);

      pos.push(x, y, z);
      uv.push(x * 0.08, z * 0.08);

      // Rich deep sapphire-cobalt midstream + slightly lighter cobalt bank edge,
      // blending smoothly into deep Davao Gulf blue and feathering alpha -> 0 at the estuary mouth!
      const deepFactor = Math.max(0, Math.min(1, rInfo.signedBankDist / 2.4));
      let rC = bankEdgeCol.r * (1 - deepFactor) + deepChannelCol.r * deepFactor;
      let gC = bankEdgeCol.g * (1 - deepFactor) + deepChannelCol.g * deepFactor;
      let bC = bankEdgeCol.b * (1 - deepFactor) + deepChannelCol.b * deepFactor;

      let alpha = 1.0;
      if (shoreSigned < 9.5 || distMouth < mRad * 2.4) {
        const seaFade = Math.max(0, Math.min(1, (9.2 - shoreSigned) / 8.2));
        rC = rC * (1 - seaFade) + mouthSeaCol.r * seaFade;
        gC = gC * (1 - seaFade) + mouthSeaCol.g * seaFade;
        bC = bC * (1 - seaFade) + mouthSeaCol.b * seaFade;
        const rawAlpha = Math.max(0, Math.min(1, (shoreSigned - 0.55) / 7.6));
        alpha = rawAlpha * rawAlpha * (3 - 2 * rawAlpha);
      }

      col.push(rC, gC, bC, alpha);
    }

    // Exact conforming-mesh envelope pass: guarantee every inland river triangle's 3 edge midpoints
    // and centroid sit strictly above piecewise-linear WARPED_TERRAIN ridges (preserving shared vertices = 0 T-junctions!)
    const envPasses = isNorthRiver ? 1 : 2;
    for (let pass = 0; pass < envPasses; pass++) {
      for (let t = 0; t < triIndices.length; t++) {
        const [a, b, c] = triIndices[t];
        const ia = (base + a) * 3;
        const ib = (base + b) * 3;
        const ic = (base + c) * 3;

        const pairs: Array<[number, number]> = [
          [ia, ib],
          [ib, ic],
          [ic, ia],
        ];
        for (let p = 0; p < 3; p++) {
          const [u, v] = pairs[p];
          const ex = (pos[u] + pos[v]) * 0.5;
          const ez = (pos[u + 2] + pos[v + 2]) * 0.5;
          const eShore = sampleCoastalSignedDistance(ex, ez);
          if (eShore < 2.5) continue;
          const eInfo = sampleRiverChannelInfo(ex, ez, exaggeration);
          if (!eInfo.inRiverWater || eInfo.inIsland) continue;
          const minMidY = sampleRenderedTerrainWorldY(ex, ez, exaggeration) + 0.048;
          const curMidY = (pos[u + 1] + pos[v + 1]) * 0.5;
          if (curMidY < minMidY) {
            const lift = minMidY - curMidY + 0.004;
            pos[u + 1] += lift;
            pos[v + 1] += lift;
          }
        }

        const cxT = (pos[ia] + pos[ib] + pos[ic]) / 3;
        const czT = (pos[ia + 2] + pos[ib + 2] + pos[ic + 2]) / 3;
        if (sampleCoastalSignedDistance(cxT, czT) >= 2.5) {
          const cInfo = sampleRiverChannelInfo(cxT, czT, exaggeration);
          if (cInfo.inRiverWater && !cInfo.inIsland) {
            const minCenY = sampleRenderedTerrainWorldY(cxT, czT, exaggeration) + 0.052;
            const curCenY = (pos[ia + 1] + pos[ib + 1] + pos[ic + 1]) / 3;
            if (curCenY < minCenY) {
              const lift = minCenY - curCenY + 0.004;
              pos[ia + 1] += lift;
              pos[ib + 1] += lift;
              pos[ic + 1] += lift;
            }
          }
        }
      }
    }

    for (let t = 0; t < triIndices.length; t++) {
      const [a, b, c] = triIndices[t];
      idx.push(base + a, base + c, base + b);
    }
  }

  for (const wp of REAL_DAVAO_WATER_POLYS) {
    const ring = cleanRing2D(wp.p);
    if (ring.length < 3) continue;
    let cx = 0;
    let cz = 0;
    for (let i = 0; i < ring.length; i++) {
      cx += ring[i][0];
      cz += ring[i][1];
    }
    cx /= ring.length;
    cz /= ring.length;

    const area = signedArea2D(ring);
    const absArea = Math.abs(area);
    // Exclude tiny drainage ditches (< 12 sq units = 1,200 m²), covered M. Roxas Ave median box culvert, and stray Lanang boundary ditch (`water[10]`)
    if (absArea < 12) continue;
    if (cx > -12 && cx < 46 && cz > 8 && cz < 76) continue;
    if (cx > 388 && cz < -350 && cz > -408) continue;
    if (isInsideAnyRiverWater(cx, cz, 2.5) || isInsideDvoAerodrome(cx, cz, 2.5)) continue;
    let minVertexShore = sampleCoastalSignedDistance(cx, cz);
    let riverVertexHits = 0;
    for (let i = 0; i < ring.length; i++) {
      const [vx, vz] = ring[i];
      const vs = sampleCoastalSignedDistance(vx, vz);
      if (vs < minVertexShore) minVertexShore = vs;
      if (isInsideAnyRiverWater(vx, vz, 2.2)) riverVertexHits++;
    }
    // Exclude intertidal shore polygons and curved river segments whose centroid fell outside an S-bend!
    if (minVertexShore < 1.85 || riverVertexHits >= 2) continue;

    const ordered = area > 0 ? [...ring].reverse() : ring;
    const contour = ordered.map(([x, z]) => new THREE.Vector2(x, z));
    const tris = THREE.ShapeUtils.triangulateShape(contour, []);
    if (tris.length === 0) continue;

    const base = pos.length / 3;
    let pondSurfaceY = 0.14;
    for (let i = 0; i < ordered.length; i++) {
      const [x, z] = ordered[i];
      const ty = sampleRenderedTerrainWorldY(x, z, exaggeration) + 0.065;
      if (ty > pondSurfaceY) pondSurfaceY = ty;
    }
    for (const [a, b, c] of tris) {
      const mx = (ordered[a][0] + ordered[b][0] + ordered[c][0]) / 3;
      const mz = (ordered[a][1] + ordered[b][1] + ordered[c][1]) / 3;
      const tMid = sampleRenderedTerrainWorldY(mx, mz, exaggeration) + 0.065;
      if (tMid > pondSurfaceY) pondSurfaceY = tMid;
    }
    for (let i = 0; i < ordered.length; i++) {
      const [x, z] = ordered[i];
      pos.push(x, pondSurfaceY, z);
      uv.push(x * 0.1, z * 0.1);
      col.push(inlandPondCol.r, inlandPondCol.g, inlandPondCol.b, 1.0);
    }
    for (const [a, b, c] of tris) {
      idx.push(base + a, base + c, base + b);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 4));
  if (pos.length / 3 > 65535) {
    geo.setIndex(new THREE.Uint32BufferAttribute(idx, 1));
  } else {
    geo.setIndex(new THREE.Uint16BufferAttribute(idx, 1));
  }
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

const URBAN_PARCEL_HUBS: ReadonlyArray<{
  cx: number;
  cz: number;
  rx: number;
  rz: number;
  maxElev: number;
  strength: number;
}> = [
  // Greater Davao Urban Core (Poblacion, Sta. Ana, Obrero, Bajada, Agdao, Ecoland, Matina)
  { cx: 22, cz: -55, rx: 325, rz: 430, maxElev: 52, strength: 1.0 },
  // Lanang, Pampanga, Damosa & Sasa
  { cx: 295, cz: -435, rx: 195, rz: 265, maxElev: 48, strength: 0.96 },
  // Buhangin, Cabantian & Tigatto
  { cx: 78, cz: -565, rx: 235, rz: 245, maxElev: 88, strength: 0.92 },
  // Ma-a, Catalunan Pequeno & Mintal Corridor
  { cx: -480, cz: -35, rx: 390, rz: 275, maxElev: 148, strength: 0.88 },
  // Talomo, Bago Aplaya, Dumoy & Toril
  { cx: -485, cz: 560, rx: 285, rz: 365, maxElev: 68, strength: 0.92 },
  // Panacan, Tibungco, Ilang, Bunawan & Lasang
  { cx: 415, cz: -1085, rx: 225, rz: 470, maxElev: 58, strength: 0.9 },
  // Calinan Town Proper
  { cx: -1780, cz: -1340, rx: 165, rz: 165, maxElev: 235, strength: 0.88 },
  // Samal Island: Babak, Villarica, Miranda, Caliclic, Limao & Peñaplata
  { cx: 815, cz: -710, rx: 118, rz: 155, maxElev: 62, strength: 0.84 },
  { cx: 605, cz: -330, rx: 82, rz: 120, maxElev: 52, strength: 0.78 },
  { cx: 955, cz: -180, rx: 105, rz: 115, maxElev: 132, strength: 0.8 },
  // Northern Corridor: Panabo City, Carmen, Madaum Poblacion & Tagum City ("Palm City")
  { cx: 805, cz: -2640, rx: 215, rz: 235, maxElev: 46, strength: 0.9 },
  { cx: 1055, cz: -3215, rx: 125, rz: 140, maxElev: 36, strength: 0.82 },
  { cx: 2065, cz: -3465, rx: 85, rz: 95, maxElev: 32, strength: 0.68 },
  { cx: 2110, cz: -4185, rx: 315, rz: 355, maxElev: 58, strength: 0.95 },
];

function smoothstep01(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / Math.max(1e-6, edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function sampleUrbanParcelWeight(
  x: number,
  z: number,
  geodM: number,
  slope: number,
  shoreSigned: number
): number {
  if (shoreSigned <= 1.2 || slope >= 0.11 || geodM <= 2.15) return 0;
  if (isInsideDvoAerodrome(x, z, 2.0) || isInsideAnyRiverWater(x, z, 2.4)) return 0;

  let maxHub = 0;
  for (let i = 0; i < URBAN_PARCEL_HUBS.length; i++) {
    const h = URBAN_PARCEL_HUBS[i];
    if (geodM > h.maxElev + 18) continue;
    const dx = (x - h.cx) / h.rx;
    const dz = (z - h.cz) / h.rz;
    const dSq = dx * dx + dz * dz;
    if (dSq >= 1.25) continue;
    const d = Math.sqrt(dSq);
    const elevFade = 1 - smoothstep01(h.maxElev - 8, h.maxElev + 18, geodM);
    const radialFade = 1 - smoothstep01(0.48, 1.08, d);
    const w = radialFade * elevFade * h.strength;
    if (w > maxHub) maxHub = w;
  }
  if (maxHub <= 0.005) return 0;

  const slopeGate = 1 - smoothstep01(0.036, 0.095, slope);
  const shoreGate = smoothstep01(1.35, 4.8, shoreSigned);
  return Math.max(0, Math.min(1, maxHub * slopeGate * shoreGate));
}

function createTreeContactShadowTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const half = size * 0.5;
  const grad = ctx.createRadialGradient(half, half, size * 0.04, half, half, half);
  grad.addColorStop(0.0, 'rgba(8, 16, 10, 0.62)');
  grad.addColorStop(0.42, 'rgba(9, 18, 11, 0.36)');
  grad.addColorStop(0.76, 'rgba(10, 20, 12, 0.12)');
  grad.addColorStop(1.0, 'rgba(10, 20, 12, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

const GLSL_CLOUD_SHADOW_PARS = GLSL_SUN_PROJECTED_CLOUD_SHADOW_PARS;

function createWarpedRegionalTerrainGeometry(): THREE.BufferGeometry {
  // Uses the exact shared high-resolution piecewise grid (429 x 346 = 148,434 vertices, ~68m coastal resolution)
  // exported by davaoGeo.ts so sampleRenderedTerrainWorldY matches every rendered triangle 1:1!
  const xs = WARPED_TERRAIN_XS;
  const zs = WARPED_TERRAIN_ZS;

  const cols = xs.length;
  const rows = zs.length;
  const count = cols * rows;
  const positions = new Float32Array(count * 3);
  const uvs = new Float32Array(count * 2);

  let p = 0;
  let u = 0;
  for (let r = 0; r < rows; r++) {
    const z = zs[r];
    for (let c = 0; c < cols; c++) {
      const x = xs[c];
      positions[p++] = x;
      positions[p++] = 0;
      positions[p++] = z;
      uvs[u++] = (x + 3950) / 5830;
      uvs[u++] = (z + 1900) / 3660;
    }
  }

  const quadCount = (cols - 1) * (rows - 1);
  const indices =
    count > 65535
      ? new Uint32Array(quadCount * 6)
      : new Uint16Array(quadCount * 6);
  let k = 0;
  for (let r = 0; r < rows - 1; r++) {
    const rowOff = r * cols;
    for (let c = 0; c < cols - 1; c++) {
      const a = rowOff + c;
      const b = a + 1;
      const d = a + cols;
      const e = d + 1;
      indices[k++] = a;
      indices[k++] = d;
      indices[k++] = b;
      indices[k++] = b;
      indices[k++] = d;
      indices[k++] = e;
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(new THREE.BufferAttribute(indices, 1));
  return geo;
}

export function buildDavaoCityWorld(
  atlas: CityTextureAtlas,
  isSoftwareGl: boolean,
  initialExaggeration = 1.65
): DavaoCityWorld {
  const root = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];
  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };
  const dummy = new THREE.Object3D();

  // Merge street-aligned block-by-block urban & barangay infill with complete audited OSM buildings & roads
  const infill = generateUrbanBlockInfill();
  // Trim stray OSM slipway / barge service lines at Sasa Wharf that cut out over Sasa Port apron & Pakiputan Strait water
  const rawAllRoads: RealRoadSegment[] = [...ALL_REAL_ROADS, ...infill.extraRoads];
  const allRoads: RealRoadSegment[] = [];
  for (let ri = 0; ri < rawAllRoads.length; ri++) {
    const rd = rawAllRoads[ri];
    if (rd.t === 'local') {
      let touchesSasaZone = false;
      for (let pi = 0; pi < rd.p.length; pi++) {
        const [px, pz] = rd.p[pi];
        if (px > 498.5 && pz > -503 && pz < -462) {
          touchesSasaZone = true;
          break;
        }
      }
      if (touchesSasaZone) {
        let curRun: Array<[number, number]> = [];
        for (let pi = 0; pi < rd.p.length; pi++) {
          const pt = rd.p[pi];
          const [px, pz] = pt;
          const inSasaApronOrBay =
            (px >= 500.2 && pz >= -484.5 && pz <= -464.0) ||
            (px >= 507.5 && pz >= -500.0 && pz <= -462.0);
          if (inSasaApronOrBay) {
            if (curRun.length >= 2) {
              allRoads.push({ ...rd, p: curRun });
            }
            curRun = [];
          } else {
            curRun.push(pt);
          }
        }
        if (curRun.length >= 2) {
          allRoads.push({ ...rd, p: curRun });
        }
        continue;
      }
    }
    allRoads.push(rd);
  }
  const isFootprintClearedBySidc = (b: RealBuildingFootprint): boolean => {
    const ring = b.p;
    if (!ring.length) return false;
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    let cx = 0, cz = 0;
    for (let i = 0; i < ring.length; i++) {
      const px = ring[i][0];
      const pz = ring[i][1];
      if (px < minX) minX = px;
      if (px > maxX) maxX = px;
      if (pz < minZ) minZ = pz;
      if (pz > maxZ) maxZ = pz;
      cx += px;
      cz += pz;
    }
    if (maxX < 328 || minX > 620 || maxZ < -368 || minZ > -268) return false;
    const h = b.h ?? 1.0;
    cx /= ring.length;
    cz /= ring.length;
    if (isBuildingClearedBySidcRightOfWay(cx, cz, h)) return true;
    for (let i = 0; i < ring.length; i++) {
      const p0 = ring[i];
      const p1 = ring[(i + 1) % ring.length];
      if (isBuildingClearedBySidcRightOfWay(p0[0], p0[1], h)) return true;
      if (isBuildingClearedBySidcRightOfWay((p0[0] + p1[0]) * 0.5, (p0[1] + p1[1]) * 0.5, h)) {
        return true;
      }
    }
    return false;
  };

  // Exclude stray low OSM footprints situated 100% in open sea (e.g. moored barges/fish rafts
  // mapped as building=yes off Sasa Wharf), while preserving tall reclaimed towers (Azuela Cove) & shore piers
  const isStrayOffshoreFootprint = (b: RealBuildingFootprint): boolean => {
    const ring = b.p;
    if (!ring.length || (b.h ?? 1.0) >= 2.5) return false;
    for (let i = 0; i < ring.length; i++) {
      if (sampleCoastalSignedDistance(ring[i][0], ring[i][1]) >= -0.75) {
        return false;
      }
    }
    return true;
  };

  const northernHeroClearZones: Array<[number, number, number]> = [
    [2113.02, -4149.9, 5.2], // New Tagum City Hall & Atrium
    [2158.64, -4076.86, 6.2], // Christ the King Cathedral & Giant Rosary
    [1988.5, -4236.1, 6.2], // Davao del Norte Provincial Capitol & Sports Complex
    [792.1, -2564.2, 4.8], // Panabo City Hall & Freedom Park
  ];
  const tfCenterXZ = latLngToWorldXZ(7.44865, 125.81072);
  const tfCos = Math.cos(0.906);
  const tfSin = Math.sin(0.906);
  const isClearedByNorthernHeroLandmark = (b: RealBuildingFootprint): boolean => {
    if (!b.p || b.p.length === 0 || b.n) return false;
    const p0x = b.p[0][0];
    const p0z = b.p[0][1];
    // Keep Sasa Port terminal & container quay clear of synthetic infill houses
    if (p0x >= 499.8 && p0x <= 515.0 && p0z >= -485.8 && p0z <= -466.5) {
      return true;
    }
    if (p0z > -2520) return false;
    for (let v = 0; v < b.p.length; v++) {
      const [bx, bz] = b.p[v];
      for (let i = 0; i < northernHeroClearZones.length; i++) {
        const [hx, hz, hr] = northernHeroClearZones[i];
        if (Math.hypot(bx - hx, bz - hz) <= hr) return true;
      }
      // Keep Tagum National Highway Flyover deck & MSE ramps clear of stray unnamed footprints
      if (Math.abs(bx - tfCenterXZ.x) < 20 && Math.abs(bz - tfCenterXZ.z) < 20) {
        const dx = bx - tfCenterXZ.x;
        const dz = bz - tfCenterXZ.z;
        const lx = dx * tfCos - dz * tfSin;
        const lz = dx * tfSin + dz * tfCos;
        if (Math.abs(lx) <= 16.6 && Math.abs(lz) <= 2.05) return true;
      }
    }
    return false;
  };

  const allBuildings: RealBuildingFootprint[] = [
    ...ALL_REAL_BUILDINGS.filter(
      (b) =>
        !isMisTaggedOsmSlab(b) &&
        !isFootprintClearedBySidc(b) &&
        !isStrayOffshoreFootprint(b) &&
        !isClearedByNorthernHeroLandmark(b)
    ),
    ...LANDMARK_COMPOUND_BUILDINGS,
    ...infill.extraBuildings.filter((b) => !isClearedByNorthernHeroLandmark(b)),
  ];

  // Shared zero-allocation atmospheric & moving-cloud-shadow uniforms across terrain, buildings & rivers
  const envShaderUniforms = {
    uEnvTime: { value: 0 },
    uSunDir: { value: new THREE.Vector3(-0.78, 0.56, 0.28) },
    uSunColor: { value: new THREE.Color(0xffe3b0) },
    uCloudShadowStrength: { value: 0.45 },
    uShowUrbanParcels: { value: 1.0 },
    uUrbanNightGlow: { value: 0.0 },
    uNightLightStrength: { value: 0.0 },
  };

  const wetRoadUniforms: WetRoadShaderUniforms = {
    uWetRoadStrength: { value: 0.0 },
    uWetLampStrength: { value: 0.0 },
    uWetSkyHorizon: { value: new THREE.Color(0xe8d6be) },
    uWetSkyZenith: { value: new THREE.Color(0x14498f) },
    uWetSunDir: { value: new THREE.Vector3(-0.78, 0.56, 0.28) },
    uWetSunColor: { value: new THREE.Color(0xffe3b0) },
    uEnvTime: envShaderUniforms.uEnvTime,
  };

  // =========================================================================
  // 1. REAL 1-ARCSECOND SRTM TOPOGRAPHIC TERRAIN MESH
  //    With Seamless Multi-Town Courtyard/Driveway Parcel Mosaic, Rural Soil/Crop
  //    Variation, Per-Pixel Narrow Shoreline Sand & Drifting Cumulus Cloud Shadows!
  // =========================================================================
  const terrainGeo = track(createWarpedRegionalTerrainGeometry());
  const posAttr = terrainGeo.attributes.position as THREE.BufferAttribute;
  const colorArray = new Float32Array(posAttr.count * 3);
  const metaArray = new Float32Array(posAttr.count * 4);
  const tmpColor = new THREE.Color();
  const cliffColor = new THREE.Color();
  const clearingColor = new THREE.Color();

  const populateTerrainVertices = (exaggeration: number) => {
    for (let i = 0; i < posAttr.count; i++) {
      const x = posAttr.getX(i);
      const z = posAttr.getZ(i);
      const elevMeters = sampleTerrainHeightMeters(x, z, exaggeration);
      const geodM = sampleTerrainHeightMeters(x, z, 1.0);
      const { shoreSigned, isSamal } = sampleCoastalSignedInfo(x, z);
      posAttr.setY(i, metersToWorldY(elevMeters));

      const inMalagosBelt = x < -950 && z < -550 && geodM < 680;

      const dhdx =
        (sampleTerrainHeightMeters(x + 5, z, exaggeration) -
          sampleTerrainHeightMeters(x - 5, z, exaggeration)) /
        100;
      const dhdz =
        (sampleTerrainHeightMeters(x, z + 5, exaggeration) -
          sampleTerrainHeightMeters(x, z - 5, exaggeration)) /
        100;
      const slope = Math.hypot(dhdx, dhdz);

      const urbanWeight = sampleUrbanParcelWeight(x, z, geodM, slope, shoreSigned);
      metaArray[i * 4] = shoreSigned;
      metaArray[i * 4 + 1] = isSamal ? 1.0 : 0.0;
      metaArray[i * 4 + 2] = urbanWeight;
      metaArray[i * 4 + 3] = geodM;

      // Heterogeneous satellite canopy vs sun-cured grass & volcanic loam mosaic
      const canopyPatch = fbm2D(x * 0.022 + 3.4, z * 0.022 - 1.8, 3);
      const meadowPatch = fbm2D(x * 0.015 - 7.1, z * 0.015 + 4.9, 2);
      const soilPatch = fbm2D(x * 0.028 + 11.2, z * 0.028 - 9.4, 2);
      const zone6Dist = Math.hypot(x - 836, z + 672);
      const zone6Pasture = Math.exp(-(zone6Dist * zone6Dist) / (30 * 30));

      const riverSample = sampleRiverChannelInfo(x, z, exaggeration);
      const inRiverBed = riverSample.inRiverWater;
      if (inRiverBed) {
        tmpColor.setHex(0x06244a);
      } else if (isSamal) {
        if (geodM < 34) {
          tmpColor
            .setHex(0x214e25)
            .lerp(cliffColor.setHex(0x356b31), canopyPatch);
        } else if (geodM < 165) {
          const t = (geodM - 34) / 131;
          tmpColor.setHex(0x255528).lerp(cliffColor.setHex(0x3e7535), t * 0.7 + canopyPatch * 0.3);
        } else {
          const t = Math.min(1, (geodM - 165) / 335);
          tmpColor.setHex(0x285929).lerp(cliffColor.setHex(0x183f20), t);
        }
        const pastureWeight = Math.min(
          0.86,
          zone6Pasture * 0.85 + Math.max(0, (meadowPatch - 0.56) * 1.65) * (geodM < 120 ? 1 : 0.35)
        );
        if (pastureWeight > 0.02 && shoreSigned > 1.8) {
          clearingColor.setHex(0x6d774d).lerp(cliffColor.setHex(0x7d7d59), zone6Pasture);
          tmpColor.lerp(clearingColor, pastureWeight);
        }
        // Exposed pale cream coralline limestone headlands along Northern Samal & Talikud Island
        const inKarstZone = z < -560 || z > 1200;
        if (inKarstZone && geodM > 3.2 && (shoreSigned < 3.6 || slope > 0.11)) {
          const karstBlend = Math.min(
            0.84,
            (1 - Math.min(1, Math.max(0, (shoreSigned - 0.8) / 3.2))) * 0.62 +
              Math.max(0, (slope - 0.09) / 0.22) * 0.65
          );
          tmpColor.lerp(cliffColor.setHex(0xd4cbb2), karstBlend);
        }
      } else if (inMalagosBelt) {
        const nearEagle = Math.hypot(x + 2182, z + 1236) < 230;
        if (nearEagle) {
          tmpColor.setHex(0x174220);
        } else if (geodM < 360) {
          const t = Math.max(0, Math.min(1, (geodM - 120) / 240));
          tmpColor.setHex(0x2a5e28).lerp(cliffColor.setHex(0x1f4f24), t);
        } else {
          tmpColor.setHex(0x194623);
        }
      } else if (geodM < 68) {
        tmpColor
          .setHex(0x265227)
          .lerp(cliffColor.setHex(0x3a6d33), canopyPatch);
        if (meadowPatch > 0.56 && shoreSigned > 2.2) {
          tmpColor.lerp(clearingColor.setHex(0x5e6d44), (meadowPatch - 0.56) * 1.25);
        }
        if (soilPatch > 0.64 && shoreSigned > 3.5 && urbanWeight < 0.35) {
          tmpColor.lerp(clearingColor.setHex(0x5c4c38), (soilPatch - 0.64) * 1.05);
        }
        // Commercial Cavendish banana plantation blocks across Panabo, Carmen & Hijo plains
        const bananaSample = sampleBananaPlantationField(
          x,
          z,
          geodM,
          slope,
          shoreSigned,
          urbanWeight
        );
        if (bananaSample.inBelt) {
          if (bananaSample.isAccessTrack) {
            tmpColor.lerp(clearingColor.setHex(0x7c5438), bananaSample.blockWeight * 0.78);
          } else {
            clearingColor
              .setHex(0x2d6424)
              .lerp(cliffColor.setHex(0x417c2e), bananaSample.rowPhase);
            tmpColor.lerp(clearingColor, bananaSample.blockWeight * 0.72);
          }
        }
      } else if (geodM < 220) {
        const t = (geodM - 68) / 152;
        tmpColor.setHex(0x275528).lerp(cliffColor.setHex(0x3d7032), t * 0.75 + canopyPatch * 0.25);
        if (soilPatch > 0.64 && slope < 0.14) {
          tmpColor.lerp(clearingColor.setHex(0x584632), (soilPatch - 0.64) * 0.95);
        }
      } else if (geodM < 680) {
        // Calinan & Malagos volcanic foothill orchards & rainforest
        const t = (geodM - 220) / 460;
        tmpColor.setHex(0x295c2a).lerp(cliffColor.setHex(0x1c4a26), t);
      } else if (geodM < 2150) {
        // Montane pine & mossy cloud forest floor (cool spruce/pine-needle deep green)
        const t = (geodM - 680) / 1470;
        tmpColor.setHex(0x19482c).lerp(cliffColor.setHex(0x1d3f2e), t);
      } else if (geodM < 2520) {
        // Subalpine heather/krummholz scrub transitioning into dark volcanic scree
        const t = (geodM - 2150) / 370;
        tmpColor.setHex(0x3a462b).lerp(cliffColor.setHex(0x4b4944), t);
      } else {
        // Mt. Apo rocky volcanic andesite/basalt summit & sulfur fumarole crater vents!
        const t = Math.min(1, (geodM - 2520) / 380);
        tmpColor.setHex(0x4a4743).lerp(cliffColor.setHex(0x6c675f), t * 0.75 + canopyPatch * 0.25);
        if (geodM > 2630 && soilPatch > 0.56) {
          tmpColor.lerp(
            clearingColor.setHex(0xb49f54),
            Math.min(0.68, (soilPatch - 0.56) * 1.5)
          );
        }
      }

      // Estuarine muddy mangrove belt tint around tidal river mouths
      if (!inRiverBed && !isSamal && shoreSigned < 6.0 && riverSample.riverId && riverSample.geodWaterElevM < 3.5) {
        tmpColor.lerp(clearingColor.setHex(0x223624), 0.48);
      }

      // Smoothly warm underlying neighborhood earth/turf where urbanWeight > 0 (ZERO hard #4b5154 gray slab cutoff!)
      if (!inRiverBed && urbanWeight > 0.01) {
        tmpColor.lerp(clearingColor.setHex(0x43573d), urbanWeight * 0.62);
      }

      // Exposed karst limestone bluffs on Samal/Talikud vs volcanic basalt/andesite cliffs on Mainland steep slopes
      // (In the humid 650–2,080m montane pine/cloud-forest belt, slopes up to 0.40 stay forested!)
      const rockSlopeThresh = !isSamal && geodM >= 650 && geodM <= 2080 ? 0.38 : 0.14;
      if (geodM >= 3.0 && slope > rockSlopeThresh) {
        const rockWeight = Math.min(0.84, ((slope - rockSlopeThresh) / 0.3) * 0.84);
        cliffColor.setHex(
          isSamal ? 0xd4cab0 : geodM > 2050 ? 0x3b3835 : geodM >= 650 ? 0x2f3b2c : 0x625343
        );
        tmpColor.lerp(cliffColor, rockWeight);
      }

      colorArray[i * 3] = tmpColor.r;
      colorArray[i * 3 + 1] = tmpColor.g;
      colorArray[i * 3 + 2] = tmpColor.b;
    }

    posAttr.needsUpdate = true;
    terrainGeo.setAttribute('color', new THREE.BufferAttribute(colorArray, 3));
    terrainGeo.setAttribute('aTerrainMeta', new THREE.BufferAttribute(metaArray, 4));
    terrainGeo.computeVertexNormals();
    terrainGeo.computeBoundingSphere();
  };

  populateTerrainVertices(initialExaggeration);

  const terrainMat = track(
    new THREE.MeshStandardMaterial({
      map: atlas.terrainDetailMap,
      normalMap: atlas.urbanGridNormalMap,
      normalScale: new THREE.Vector2(0.32, 0.32),
      vertexColors: true,
      roughness: 0.93,
      metalness: 0.02,
      envMapIntensity: 0.32,
      side: THREE.DoubleSide,
    })
  );

  // Seamless Multi-Scale Terrain Shader:
  // 1) Smoothly blends neighborhood courtyard driveways/walkways/lawns (`uUrbanParcelMap` at 1:1 world scale)
  //    across all regional towns with ZERO hard boundary seam and ZERO coplanar road Z-fighting;
  // 2) Adds subtle rural plantation row texture, warm laterite soil pockets & dry-grass variation;
  // 3) Renders stratified Cebu/Samal/Talikud karst limestone bluffs with 1024px bedding & micro-roughness;
  // 4) Preserves narrow elevation-gated beaches & projects drifting cumulus cloud shadows!
  terrainMat.onBeforeCompile = (shader) => {
    shader.uniforms.uUrbanParcelMap = { value: atlas.urbanGridMap };
    shader.uniforms.uUrbanEmissiveMap = { value: atlas.urbanGridEmissiveMap };
    shader.uniforms.uKarstLimestoneMap = { value: atlas.karstLimestoneMap };
    shader.uniforms.uKarstLimestoneRoughnessMap = { value: atlas.karstLimestoneRoughnessMap };
    shader.uniforms.uEnvTime = envShaderUniforms.uEnvTime;
    shader.uniforms.uCloudShadowStrength = envShaderUniforms.uCloudShadowStrength;
    shader.uniforms.uCloudShadowSunDir = envShaderUniforms.uSunDir;
    shader.uniforms.uShowUrbanParcels = envShaderUniforms.uShowUrbanParcels;
    shader.uniforms.uUrbanNightGlow = envShaderUniforms.uUrbanNightGlow;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
attribute vec4 aTerrainMeta;
varying vec4 vTerrainMeta;
varying vec3 vTerrainPos;
varying float vFlatness;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
vTerrainMeta = aTerrainMeta;
vTerrainPos = position;
vFlatness = clamp(normal.y, 0.0, 1.0);`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
uniform sampler2D uUrbanParcelMap;
uniform sampler2D uUrbanEmissiveMap;
uniform sampler2D uKarstLimestoneMap;
uniform sampler2D uKarstLimestoneRoughnessMap;
uniform float uShowUrbanParcels;
uniform float uUrbanNightGlow;
varying vec4 vTerrainMeta;
varying vec3 vTerrainPos;
varying float vFlatness;
${GLSL_CLOUD_SHADOW_PARS}`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
float shoreDist = vTerrainMeta.x;
float isSamalFrag = step(0.5, vTerrainMeta.y);
float urbanRaw = clamp(vTerrainMeta.z, 0.0, 1.0) * uShowUrbanParcels;
float geodElevM = vTerrainMeta.w;
float fragWorldSize = fwidth(vTerrainPos.x) + fwidth(vTerrainPos.z);
float detailNearFade = 1.0 - smoothstep(2.4, 14.0, fragWorldSize);
float detailMidFade = 1.0 - smoothstep(5.5, 32.0, fragWorldSize);

// A1. Subdivided Commercial Cavendish Banana Plantation Blocks, Laterite Farm Access Tracks & Drainage Canals
//     Across Panabo, Carmen & Hijo alluvial plains (z: -4060 .. -1820)
if (isSamalFrag < 0.5 && vTerrainPos.z < -1820.0 && vTerrainPos.z > -4060.0 && vTerrainPos.x > 40.0 && vTerrainPos.x < 2940.0 && shoreDist > 3.4 && geodElevM >= 2.5 && geodElevM <= 62.0) {
  float plainFlat = smoothstep(0.92, 0.992, vFlatness) * (1.0 - smoothstep(0.08, 0.30, urbanRaw));
  if (plainFlat > 0.02) {
    // Rotated plantation grid (-0.19 rad: cos=0.9820, sin=-0.1889) matching naturalLandscapes.ts
    float pU = vTerrainPos.x * 0.982004 + vTerrainPos.z * 0.188859;
    float pV = -vTerrainPos.x * 0.188859 + vTerrainPos.z * 0.982004;
    vec2 blockId = floor(vec2(pU / 24.0, pV / 30.0));
    float bRoll = cshHash(blockId);
    if (bRoll <= 0.82) {
      float locU = pU - blockId.x * 24.0;
      float locV = pV - blockId.y * 30.0;
      float minEdge = min(min(locU, 24.0 - locU), min(locV, 30.0 - locV));
      float altDir = step(0.45, cshHash(blockId + vec2(19.0, -7.0)));
      float rowCoord = mix(locV, locU, altDir);
      float rowWave = 0.5 + 0.5 * sin(rowCoord * 7.39);
      vec3 bananaCanopy = mix(vec3(0.14, 0.33, 0.11), vec3(0.24, 0.46, 0.16), rowWave * detailNearFade + 0.35 * (1.0 - detailNearFade));
      float ditchMask = smoothstep(0.28, 0.36, minEdge) * (1.0 - smoothstep(0.50, 0.64, minEdge));
      float trackMask = 1.0 - smoothstep(0.22, 0.34, minEdge);
      vec3 parcelCol = mix(bananaCanopy, vec3(0.11, 0.13, 0.08), ditchMask * 0.75 * detailMidFade);
      parcelCol = mix(parcelCol, vec3(0.46, 0.30, 0.19), trackMask * 0.88 * detailMidFade);
      diffuseColor.rgb = mix(diffuseColor.rgb, parcelCol, plainFlat * 0.68);
    }
  }
}

// A2. General Rural & Foothill Ground Micro-Variation (orchard rows, volcanic loam & sun-cured meadow)
if (vTerrainPos.y >= 0.20 && shoreDist > 1.8 && geodElevM < 2050.0) {
  float ruralMask = (1.0 - urbanRaw * 0.85) * smoothstep(0.82, 0.97, vFlatness);
  if (ruralMask > 0.02) {
    float fieldPatch = cshNoise(vTerrainPos.xz * 0.024 + vec2(4.1, -2.7));
    float soilNoise = cshNoise(vTerrainPos.xz * 0.068 - vec2(8.3, 5.2));
    float rowAngle = fieldPatch > 0.5 ? (vTerrainPos.x * 2.1 + vTerrainPos.z * 0.45) : (vTerrainPos.z * 2.1 - vTerrainPos.x * 0.45);
    float cropRows = (0.5 + 0.5 * sin(rowAngle)) * smoothstep(0.42, 0.68, fieldPatch) * (1.0 - smoothstep(140.0, 520.0, geodElevM)) * detailNearFade;
    diffuseColor.rgb *= mix(1.0, 0.91 + 0.16 * cropRows, ruralMask * 0.5);

    float loamMask = smoothstep(0.62, 0.84, soilNoise) * ruralMask * (1.0 - smoothstep(620.0, 1050.0, geodElevM)) * detailMidFade;
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.24, 0.18, 0.12), loamMask * 0.32);
    float dryGrassMask = smoothstep(0.64, 0.86, fieldPatch) * (1.0 - loamMask) * ruralMask * (1.0 - smoothstep(680.0, 1200.0, geodElevM)) * detailMidFade;
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.27, 0.31, 0.16), dryGrassMask * 0.25);
  }

  // B. Seamless Filipino neighborhood courtyard mosaic (staggered patios, driveways, garden paths & lawns)
  float urbanFlatGate = smoothstep(0.88, 0.985, vFlatness) * smoothstep(0.21, 0.30, vTerrainPos.y);
  float urbanBlend = urbanRaw * urbanFlatGate;
  if (urbanBlend > 0.008) {
    vec2 uvWarp = vec2(
      cshNoise(vTerrainPos.xz * 0.014 + vec2(2.3, -5.1)) - 0.5,
      cshNoise(vTerrainPos.xz * 0.014 + vec2(-7.4, 3.8)) - 0.5
    ) * 0.22;
    vec2 parcelUV = vTerrainPos.xz * 0.042 + uvWarp;
    vec3 parcelAlbedo = texture2D(uUrbanParcelMap, parcelUV).rgb;
    float softGardenVar = 0.91 + 0.18 * cshNoise(vTerrainPos.xz * 0.085 + vec2(11.2, -4.6));
    parcelAlbedo *= softGardenVar;
    vec3 harmonizedUrban = mix(diffuseColor.rgb, parcelAlbedo * 0.78 + diffuseColor.rgb * 0.26, 0.84);
    vec3 farUrbanEarth = mix(diffuseColor.rgb, vec3(0.18, 0.24, 0.15), 0.45);
    vec3 targetUrbanCol = mix(farUrbanEarth, harmonizedUrban, detailNearFade);
    diffuseColor.rgb = mix(diffuseColor.rgb, targetUrbanCol, clamp(urbanBlend * 0.86, 0.0, 0.86));
  }
}

// A3. Stratified Coralline Karst Limestone Cliffs & Coastal Escarpments (Samal & Talikud Bluffs)
float karstRoughnessMod = 1.0;
if (isSamalFrag > 0.5 && vTerrainPos.y > 0.02) {
  float northOrTalikudBoost = (vTerrainPos.z < -420.0 || vTerrainPos.z > 1080.0) ? 1.0 : 0.72;
  float steepKarst = (1.0 - smoothstep(0.74, 0.955, vFlatness)) * northOrTalikudBoost;
  float bluffEdge = (1.0 - smoothstep(0.5, 4.2, shoreDist)) * smoothstep(3.0, 10.5, geodElevM);
  float karstMask = clamp(max(steepKarst, bluffEdge * 0.84), 0.0, 0.94);
  if (karstMask > 0.02) {
    vec2 karstUV = vec2(
      (vTerrainPos.x * 0.78 + vTerrainPos.z * 0.62) * 0.072,
      geodElevM * 0.056 + cshNoise(vTerrainPos.xz * 0.08) * 0.14
    );
    vec3 karstTexSrgb = texture2D(uKarstLimestoneMap, karstUV).rgb;
    vec3 karstLinear = pow(max(karstTexSrgb, vec3(0.001)), vec3(2.2));
    float strata = 0.5 + 0.5 * sin(geodElevM * 1.42 + cshNoise(vTerrainPos.xz * 0.12) * 2.1);
    vec3 coralCream = mix(vec3(0.48, 0.44, 0.36), vec3(0.76, 0.71, 0.59), strata);
    vec3 stratifiedKarst = mix(coralCream, karstLinear * 1.18, 0.68 * detailMidFade + 0.25);
    diffuseColor.rgb = mix(diffuseColor.rgb, stratifiedKarst, karstMask);
    float karstMicroRough = texture2D(uKarstLimestoneRoughnessMap, karstUV).g;
    karstRoughnessMod = mix(1.0, 0.78 + karstMicroRough * 0.30, karstMask * detailMidFade);
  }
}

// A4. Mt. Apo Subalpine Scree, Craggy Volcanic Andesite Talus & Sulfur Fumarole Streaks (> 2,050m ASL)
//     Note: diffuseColor.rgb is in linear light space!
if (geodElevM > 2050.0) {
  float summitGate = smoothstep(2050.0, 2460.0, geodElevM);
  float rockFrac = cshNoise(vTerrainPos.xz * 0.075 + vec2(3.1, -6.4));
  float fineTalus = cshNoise(vTerrainPos.xz * 0.22 - vec2(5.7, 2.9));
  vec3 andesiteCol = mix(vec3(0.044, 0.040, 0.038), vec3(0.128, 0.118, 0.104), rockFrac * 0.68 + fineTalus * 0.32);
  // Steep gullies & ridges expose raw basalt/andesite scree catching warm sunlight & crisp cloud shadows
  float slopeScree = (1.0 - smoothstep(0.68, 0.90, vFlatness)) * smoothstep(2050.0, 2220.0, geodElevM);
  diffuseColor.rgb = mix(diffuseColor.rgb, andesiteCol, clamp(summitGate * 0.88 + slopeScree * 0.45, 0.0, 0.94));
  if (geodElevM > 2560.0) {
    float fumarole = smoothstep(0.58, 0.82, cshNoise(vTerrainPos.xz * 0.052 + vec2(-9.2, 4.4))) * smoothstep(2560.0, 2740.0, geodElevM);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.42, 0.33, 0.082), fumarole * 0.68);
  }
}

// C. Narrow elevation-gated beaches & submarine coastal shelf
float jitterFade = 1.0 - smoothstep(1.2, 6.0, fragWorldSize);
float microJitter = (sin(vTerrainPos.x * 0.36 + vTerrainPos.z * 0.17) * cos(vTerrainPos.z * 0.31 - vTerrainPos.x * 0.13)) * 0.12 * jitterFade;
float sAdj = shoreDist + microJitter;
vec3 drySand = mix(vec3(0.46, 0.43, 0.38), vec3(0.77, 0.72, 0.60), isSamalFrag);
vec3 wetSand = mix(vec3(0.29, 0.27, 0.24), vec3(0.57, 0.52, 0.42), isSamalFrag);
float beachWidth = mix(0.78, 1.08, isSamalFrag);
if (vTerrainPos.y < 0.008) {
  float subMix = smoothstep(0.008, -0.22, vTerrainPos.y);
  diffuseColor.rgb = mix(wetSand, vec3(0.04, 0.16, 0.24), subMix);
} else if (vTerrainPos.y < 0.235 && sAdj < beachWidth) {
  float elevGate = 1.0 - smoothstep(0.11, 0.235, vTerrainPos.y);
  float flatGate = smoothstep(0.84, 0.96, vFlatness);
  float coveWave = 0.5 + 0.5 * sin(vTerrainPos.z * 0.065 + sin(vTerrainPos.x * 0.04) * 1.4);
  float coveMask = mix(0.72, 0.36 + 0.64 * smoothstep(0.26, 0.74, coveWave), isSamalFrag);
  float wetMix = smoothstep(0.0, 0.09, vTerrainPos.y);
  vec3 sandCol = mix(wetSand, drySand, wetMix);
  float distFade = 1.0 - smoothstep(beachWidth * 0.52, beachWidth, sAdj);
  float sandWeight = clamp(distFade * elevGate * flatGate * coveMask, 0.0, 0.92);
  diffuseColor.rgb = mix(diffuseColor.rgb, sandCol, sandWeight);
}

// D. Sun-projected multi-layered cumulus cloud shadows across Davao City & Mt. Apo slopes!
diffuseColor.rgb = applyCloudShadowTint3D(diffuseColor.rgb, vTerrainPos);`
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
roughnessFactor = clamp(roughnessFactor * karstRoughnessMod, 0.20, 1.0);`
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
if (uUrbanNightGlow > 0.01 && vTerrainMeta.z > 0.04 && vTerrainPos.y > 0.21) {
  float uNear = 1.0 - smoothstep(3.5, 18.0, fwidth(vTerrainPos.x) + fwidth(vTerrainPos.z));
  vec3 yardLantern = texture2D(uUrbanEmissiveMap, vTerrainPos.xz * 0.042).rgb;
  totalEmissiveRadiance += yardLantern * vec3(1.0, 0.78, 0.45) * uUrbanNightGlow * vTerrainMeta.z * uNear;
}`
      );
  };
  terrainMat.customProgramCacheKey = () => 'davao-seamless-parcel-cloud-terrain-v9';

  const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
  terrainMesh.receiveShadow = !isSoftwareGl;
  terrainMesh.name = 'davao-terrain';
  root.add(terrainMesh);

  // Exact Satellite & OpenStreetMap Davao, Talomo, Matina, Bago, Lasang, Tuganay, Madaum & Libuganon Rivers
  // Extended with animated downstream ripples, subtle bank sheen, cloud shadows & warm solar glints!
  const riverMat = track(
    new THREE.MeshLambertMaterial({
      color: 0xffffff,
      vertexColors: true,
      emissive: new THREE.Color(0x0c3976),
      emissiveIntensity: 0.36,
      transparent: true,
      depthWrite: false,
      reflectivity: 0,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
    })
  );
  riverMat.onBeforeCompile = (shader) => {
    shader.uniforms.uEnvTime = envShaderUniforms.uEnvTime;
    shader.uniforms.uCloudShadowStrength = envShaderUniforms.uCloudShadowStrength;
    shader.uniforms.uCloudShadowSunDir = envShaderUniforms.uSunDir;
    shader.uniforms.uSunDir = envShaderUniforms.uSunDir;
    shader.uniforms.uSunColor = envShaderUniforms.uSunColor;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec3 vRiverWorldPos;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
vRiverWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
uniform vec3 uSunDir;
uniform vec3 uSunColor;
varying vec3 vRiverWorldPos;
${GLSL_CLOUD_SHADOW_PARS}`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
float rFragSize = fwidth(vRiverWorldPos.x) + fwidth(vRiverWorldPos.z);
float rMicroFade = 1.0 - smoothstep(0.9, 5.5, rFragSize);
float rMedFade = 1.0 - smoothstep(2.2, 14.0, rFragSize);
vec2 rFlowA = vRiverWorldPos.xz * 0.24 + vec2(-uEnvTime * 0.22, uEnvTime * 0.16);
vec2 rFlowB = vRiverWorldPos.xz * 0.52 - vec2(uEnvTime * 0.14, -uEnvTime * 0.26);
float ripA = cshNoise(rFlowA);
float ripB = cshNoise(rFlowB);
// Subtle bank-edge shallow turquoise tint & gentle current ripples
float bankProximity = smoothstep(0.072, 0.112, diffuseColor.g);
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.062, 0.28, 0.46), bankProximity * 0.32 * rMedFade);
float bankFoam = bankProximity * smoothstep(0.62, 0.90, ripA * 0.6 + ripB * 0.4) * rMicroFade * 0.28;
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.80, 0.90, 0.95), bankFoam);
diffuseColor.rgb *= (0.94 + 0.12 * ripA * rMedFade) * sampleMovingCloudShadow3D(vRiverWorldPos);
diffuseColor.a *= smoothstep(0.015, 0.068, vRiverWorldPos.y);`
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
if (uSunDir.y > 0.0) {
  float rPix = fwidth(vRiverWorldPos.x) + fwidth(vRiverWorldPos.z);
  float rGlintFade = 1.0 - smoothstep(1.0, 6.5, rPix);
  vec2 rp1 = vRiverWorldPos.xz * 0.24 + vec2(-uEnvTime * 0.22, uEnvTime * 0.16);
  float eps = 0.24;
  float h0 = cshNoise(rp1);
  float hx = cshNoise(rp1 + vec2(eps, 0.0));
  float hz = cshNoise(rp1 + vec2(0.0, eps));
  vec3 rNorm = normalize(vec3((h0 - hx) * 0.28 * rGlintFade, 1.0, (h0 - hz) * 0.28 * rGlintFade));
  vec3 rView = normalize(cameraPosition - vRiverWorldPos);
  vec3 rHalf = normalize(normalize(uSunDir) + rView);
  float rSpec = pow(max(dot(rNorm, rHalf), 0.0), 110.0) * 0.95 * rGlintFade + pow(max(dot(rNorm, rHalf), 0.0), 28.0) * 0.18;
  totalEmissiveRadiance += uSunColor * rSpec * smoothstep(0.0, 0.08, uSunDir.y) * sampleMovingCloudShadow3D(vRiverWorldPos);
}`
      );
  };
  riverMat.customProgramCacheKey = () => 'davao-animated-river-glints-v4';

  const riverMesh = new THREE.Mesh(
    buildRealWaterwaysGeometry(initialExaggeration),
    riverMat
  );
  riverMesh.renderOrder = 2;
  root.add(riverMesh);

  // =========================================================================
  // 2. REAL OSM PARKS, WOODS, CACAO/DURIAN ORCHARDS & CORAL BEACHES (842 Polygons!)
  // =========================================================================
  const parkMat = track(
    new THREE.MeshStandardMaterial({
      map: atlas.parkTurfMap,
      vertexColors: true,
      roughness: 0.93,
      metalness: 0.02,
      envMapIntensity: 0.32,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    })
  );
  parkMat.onBeforeCompile = (shader) => {
    shader.uniforms.uEnvTime = envShaderUniforms.uEnvTime;
    shader.uniforms.uCloudShadowStrength = envShaderUniforms.uCloudShadowStrength;
    shader.uniforms.uCloudShadowSunDir = envShaderUniforms.uSunDir;
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec3 vParkWorldPos;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
vParkWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec3 vParkWorldPos;
${GLSL_CLOUD_SHADOW_PARS}`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
diffuseColor.rgb = applyCloudShadowTint3D(diffuseColor.rgb, vParkWorldPos);`
      );
  };
  parkMat.customProgramCacheKey = () => 'davao-park-cloud-shadow-v2';

  let parksData = buildRealParksGeometry(
    REAL_DAVAO_PARKS,
    REAL_DAVAO_TREE_ROWS,
    initialExaggeration
  );
  const parksMesh = new THREE.Mesh(parksData.parksGeo, parkMat);
  parksMesh.receiveShadow = !isSoftwareGl;
  root.add(parksMesh);

  // =========================================================================
  // 3. REAL OSM ROAD NETWORK (14,170 Roads across Davao, Samal & Malagos!)
  //    + DAVAO CITY COASTAL BYPASS HIGHWAY & BUCANA CABLE-STAYED BRIDGE
  // =========================================================================
  const coastalMat = track(
    new THREE.MeshStandardMaterial({
      map: atlas.coastalHighwayMap,
      emissiveMap: atlas.coastalHighwayEmissiveMap,
      emissive: new THREE.Color(0xffd28a),
      emissiveIntensity: 0,
      roughness: 0.78,
      metalness: 0.08,
      polygonOffset: true,
      polygonOffsetFactor: -5,
      polygonOffsetUnits: -5,
    })
  );
  const coastalConcreteMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xa2a7ad,
      roughness: 0.86,
      metalness: 0.06,
      side: THREE.DoubleSide,
    })
  );
  const arterialRoadMat = track(
    new THREE.MeshStandardMaterial({
      map: atlas.asphaltRoadMap,
      emissiveMap: atlas.asphaltRoadEmissiveMap,
      emissive: new THREE.Color(0xffc975),
      emissiveIntensity: 0,
      roughness: 0.92,
      metalness: 0.03,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
    })
  );
  const localRoadMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x252a31,
      roughness: 0.94,
      metalness: 0.02,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    })
  );
  const sidewalkMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: atlas.sidewalkMap,
      normalMap: atlas.sidewalkNormalMap,
      normalScale: new THREE.Vector2(0.78, 0.78),
      roughnessMap: atlas.sidewalkRoughnessMap,
      roughness: 0.92,
      metalness: 0.03,
      envMapIntensity: 0.36,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    })
  );
  const intersectionPadMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: atlas.intersectionAsphaltMap,
      roughness: 0.9,
      metalness: 0.03,
      polygonOffset: true,
      polygonOffsetFactor: -5,
      polygonOffsetUnits: -5,
    })
  );
  const crosswalkMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: atlas.crosswalkMap,
      transparent: true,
      alphaTest: 0.08,
      depthWrite: false,
      roughness: 0.78,
      metalness: 0.02,
      polygonOffset: true,
      polygonOffsetFactor: -7,
      polygonOffsetUnits: -7,
    })
  );

  const wetRoadMaterials: Array<{
    mat: THREE.MeshStandardMaterial;
    dryRoughness: number;
    dryMetalness: number;
  }> = [
    { mat: coastalMat, dryRoughness: 0.78, dryMetalness: 0.08 },
    { mat: arterialRoadMat, dryRoughness: 0.92, dryMetalness: 0.03 },
    { mat: localRoadMat, dryRoughness: 0.94, dryMetalness: 0.02 },
    { mat: intersectionPadMat, dryRoughness: 0.9, dryMetalness: 0.03 },
  ];
  enhanceAsphaltMaterialWithWetReflections(
    coastalMat,
    wetRoadUniforms,
    'davao-wet-coastal-v1'
  );
  enhanceAsphaltMaterialWithWetReflections(
    arterialRoadMat,
    wetRoadUniforms,
    'davao-wet-arterial-v1'
  );
  enhanceAsphaltMaterialWithWetReflections(
    localRoadMat,
    wetRoadUniforms,
    'davao-wet-local-v1'
  );
  enhanceAsphaltMaterialWithWetReflections(
    intersectionPadMat,
    wetRoadUniforms,
    'davao-wet-intersection-v1'
  );

  let roadBuild = buildRealRoadGeometries(allRoads, initialExaggeration);
  const coastalDeckMesh = new THREE.Mesh(roadBuild.coastalDeckGeo, coastalMat);
  const coastalParapetMesh = new THREE.Mesh(roadBuild.coastalParapetGeo, coastalConcreteMat);
  const arterialMesh = new THREE.Mesh(roadBuild.arterialGeo, arterialRoadMat);

  const localRoadsGroup = new THREE.Group();
  const populateLocalRoadGroup = (geos: THREE.BufferGeometry[]) => {
    while (localRoadsGroup.children.length > 0) {
      const m = localRoadsGroup.children[0] as THREE.Mesh;
      localRoadsGroup.remove(m);
      m.geometry.dispose();
    }
    for (const g of geos) {
      const m = new THREE.Mesh(g, localRoadMat);
      m.userData.maxCullDist = 1950;
      localRoadsGroup.add(m);
    }
  };
  populateLocalRoadGroup(roadBuild.localGeos);

  const intersectionPadGroup = new THREE.Group();
  const populateIntersectionPadGroup = (geos: THREE.BufferGeometry[]) => {
    while (intersectionPadGroup.children.length > 0) {
      const m = intersectionPadGroup.children[0] as THREE.Mesh;
      intersectionPadGroup.remove(m);
      m.geometry.dispose();
    }
    for (const g of geos) {
      if (g.attributes.position && g.attributes.position.count > 0) {
        const pm = new THREE.Mesh(g, intersectionPadMat);
        pm.receiveShadow = !isSoftwareGl;
        pm.userData.maxCullDist = 520;
        intersectionPadGroup.add(pm);
      } else {
        g.dispose();
      }
    }
  };
  populateIntersectionPadGroup(roadBuild.intersectionPadGeos);

  const crosswalkGroup = new THREE.Group();
  const populateCrosswalkGroup = (geos: THREE.BufferGeometry[]) => {
    while (crosswalkGroup.children.length > 0) {
      const m = crosswalkGroup.children[0] as THREE.Mesh;
      crosswalkGroup.remove(m);
      m.geometry.dispose();
    }
    for (const g of geos) {
      if (g.attributes.position && g.attributes.position.count > 0) {
        const cm = new THREE.Mesh(g, crosswalkMat);
        cm.renderOrder = 1;
        cm.userData.maxCullDist = 520;
        crosswalkGroup.add(cm);
      } else {
        g.dispose();
      }
    }
  };
  populateCrosswalkGroup(roadBuild.crosswalkGeos);

  const sidewalksGroup = new THREE.Group();
  const populateSidewalkGroup = (geos: THREE.BufferGeometry[]) => {
    while (sidewalksGroup.children.length > 0) {
      const m = sidewalksGroup.children[0] as THREE.Mesh;
      sidewalksGroup.remove(m);
      m.geometry.dispose();
    }
    for (const g of geos) {
      if (g.attributes.position && g.attributes.position.count > 0) {
        const sm = new THREE.Mesh(g, sidewalkMat);
        sm.receiveShadow = !isSoftwareGl;
        sm.userData.maxCullDist = 480;
        sidewalksGroup.add(sm);
      } else {
        g.dispose();
      }
    }
  };
  populateSidewalkGroup(roadBuild.sidewalkGeos);

  coastalDeckMesh.castShadow = !isSoftwareGl;
  coastalDeckMesh.receiveShadow = !isSoftwareGl;
  coastalParapetMesh.castShadow = !isSoftwareGl;
  coastalParapetMesh.receiveShadow = !isSoftwareGl;
  arterialMesh.receiveShadow = !isSoftwareGl;
  if (!isSoftwareGl) {
    coastalDeckMesh.layers.enable(CSM_MID_CASCADE_SHADOW_LAYER);
    coastalDeckMesh.layers.enable(CSM_FAR_CASCADE_SHADOW_LAYER);
    coastalParapetMesh.layers.enable(CSM_MID_CASCADE_SHADOW_LAYER);
  }
  root.add(
    coastalDeckMesh,
    coastalParapetMesh,
    arterialMesh,
    localRoadsGroup,
    intersectionPadGroup,
    crosswalkGroup,
    sidewalksGroup
  );

  // Concrete Viaduct Piers cleanly underneath the Davao City Coastal Bypass box girder
  const pierGeo = track(new THREE.BoxGeometry(1.15, 3.8, 0.72));
  pierGeo.translate(0, -1.9, 0);
  const coastalPiersInst = new THREE.InstancedMesh(
    pierGeo,
    coastalConcreteMat,
    Math.max(1, roadBuild.coastalPierPositions.length)
  );
  coastalPiersInst.castShadow = !isSoftwareGl;
  coastalPiersInst.receiveShadow = !isSoftwareGl;
  if (!isSoftwareGl) {
    coastalPiersInst.layers.enable(CSM_MID_CASCADE_SHADOW_LAYER);
    coastalPiersInst.layers.enable(CSM_FAR_CASCADE_SHADOW_LAYER);
  }
  const updateCoastalPiers = (
    pierList: Array<[number, number, number, number]>
  ) => {
    const count = Math.min(pierList.length, coastalPiersInst.instanceMatrix.count);
    for (let i = 0; i < count; i++) {
      const [px, topY, pz, rotY] = pierList[i];
      dummy.position.set(px, topY - 0.56, pz);
      dummy.rotation.set(0, rotY, 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      coastalPiersInst.setMatrixAt(i, dummy.matrix);
    }
    coastalPiersInst.count = count;
    coastalPiersInst.instanceMatrix.needsUpdate = true;
    coastalPiersInst.computeBoundingSphere();
  };
  updateCoastalPiers(roadBuild.coastalPierPositions);
  root.add(coastalPiersInst);

  // Iconic 3-Pylon BUCANA EXTRADOSED BRIDGE over the Davao River Mouth
  const bucanaBridge = createBucanaExtradosedBridge(
    initialExaggeration,
    isSoftwareGl
  );
  root.add(bucanaBridge.group);

  // Completed SAMAL ISLAND–DAVAO CITY CONNECTOR (SIDC) EXTRADOSED BRIDGE
  // Connecting R. Castillo–Daang Maharlika–J.P. Laurel (Davao) to Samal Circumferential Rd (Limao)
  const sidcBridge = createSidcConnectorBridge(
    atlas,
    initialExaggeration,
    isSoftwareGl
  );
  root.add(sidcBridge.group);

  // Enhance Bucana & SIDC bridge asphalt decks with wet-road specular reflections
  const seenBridgeMats = new Set<THREE.Material>();
  let bridgeWetIdx = 0;
  for (const bridgeRoot of [bucanaBridge.group, sidcBridge.group]) {
    bridgeRoot.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      const m = obj.material;
      if (
        m instanceof THREE.MeshStandardMaterial &&
        m.polygonOffset &&
        !m.transparent &&
        !seenBridgeMats.has(m)
      ) {
        seenBridgeMats.add(m);
        bridgeWetIdx += 1;
        wetRoadMaterials.push({
          mat: m,
          dryRoughness: m.roughness,
          dryMetalness: m.metalness,
        });
        enhanceAsphaltMaterialWithWetReflections(
          m,
          wetRoadUniforms,
          `davao-wet-bridge-v1-${bridgeWetIdx}`
        );
      }
    });
  }

  // Exact OpenStreetMap Inland Davao River Bridges (Bolton, Gov. Generoso/Bankerohan, Maa–San Rafael, C.P. Garcia Diversion)
  const bridgeSteelMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xecf1f6,
      roughness: 0.24,
      metalness: 0.74,
      envMapIntensity: 1.38,
    })
  );
  const bridgeConcreteMat = track(
    new THREE.MeshStandardMaterial({ color: 0x8a9199, roughness: 0.86, metalness: 0.06 })
  );
  const bridgeLampMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffe6b0,
      emissive: new THREE.Color(0xffbe55),
      emissiveIntensity: 0,
      roughness: 0.2,
    })
  );
  const cableMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xf0f5fa,
      emissive: new THREE.Color(0x90c8ff),
      emissiveIntensity: 0,
      roughness: 0.18,
      metalness: 0.85,
      envMapIntensity: 1.56,
    })
  );

  const inlandBridgeRefs: Array<{ group: THREE.Group; x: number; z: number }> = [];
  for (const bLoc of EXACT_INLAND_RIVER_BRIDGES) {
    const bg = new THREE.Group();
    const rotY = Math.atan2(-(bLoc.z2 - bLoc.z1), bLoc.x2 - bLoc.x1);
    const deckLen = bLoc.spanUnits + 2.4;
    const deckW = bLoc.deckWidth;
    bg.rotation.y = rotY;

    // Continuous asphalt roadway deck + concrete box-girder soffit & parapets
    const girder = new THREE.Mesh(
      track(new THREE.BoxGeometry(deckLen, 0.36, deckW + 0.34)),
      bridgeConcreteMat
    );
    girder.position.set(0, -0.16, 0);
    bg.add(girder);

    const asphaltDeck = new THREE.Mesh(
      track(new THREE.BoxGeometry(deckLen, 0.08, deckW)),
      arterialRoadMat
    );
    asphaltDeck.position.set(0, 0.05, 0);
    bg.add(asphaltDeck);

    for (const sz of [-(deckW * 0.5 + 0.12), deckW * 0.5 + 0.12]) {
      const parapet = new THREE.Mesh(
        track(new THREE.BoxGeometry(deckLen, 0.24, 0.16)),
        bridgeConcreteMat
      );
      parapet.position.set(0, 0.18, sz);
      bg.add(parapet);

      if (bLoc.style === 'tied-arch') {
        const archRadius = bLoc.spanUnits * 0.38;
        const arch = new THREE.Mesh(
          track(new THREE.TorusGeometry(archRadius, 0.16, 8, 22, Math.PI)),
          bridgeSteelMat
        );
        arch.position.set(0, 0.12, sz);
        bg.add(arch);

        for (let hx = -archRadius * 0.78; hx <= archRadius * 0.78; hx += archRadius * 0.39) {
          const hLen = Math.sqrt(Math.max(0.1, archRadius * archRadius - hx * hx));
          const hanger = new THREE.Mesh(
            track(new THREE.CylinderGeometry(0.035, 0.035, hLen, 5)),
            cableMat
          );
          hanger.position.set(hx, 0.12 + hLen * 0.5, sz);
          bg.add(hanger);
        }
      }

      for (let lx = -deckLen * 0.38; lx <= deckLen * 0.38; lx += 4.2) {
        const lamp = new THREE.Mesh(
          track(new THREE.BoxGeometry(0.22, 0.22, 0.22)),
          bridgeLampMat
        );
        lamp.position.set(lx, 1.15, sz);
        bg.add(lamp);
      }
    }

    // Substructure river piers
    for (const px of [-bLoc.spanUnits * 0.28, bLoc.spanUnits * 0.28]) {
      const pier = new THREE.Mesh(
        track(new THREE.CylinderGeometry(0.28, 0.36, 2.8, 8)),
        bridgeConcreteMat
      );
      pier.position.set(px, -1.55, 0);
      bg.add(pier);
    }

    if (!isSoftwareGl) {
      bg.traverse((child) => {
        if (child instanceof THREE.Mesh) {
          child.castShadow = true;
          child.receiveShadow = true;
        }
      });
      enableCsmCascadeLayers(bg, { mid: true, far: true });
    }
    inlandBridgeRefs.push({ group: bg, x: bLoc.cx, z: bLoc.cz });
    root.add(bg);
  }

  // =========================================================================
  // 4. 45,319 EXACT REAL-WORLD OSM BLOCK-BY-BLOCK BUILDINGS
  //    Spanning All 10 Contiguous Sectors of Davao City, Samal Island & Malagos!
  // =========================================================================
  interface WallParallaxConfig {
    colsU: number;
    storiesV: number;
    sillFrac: number;
    winHeightFrac: number;
    aspectWOverH: number;
    roomDepth: number;
    roughCutoff: number;
    retailMallMode: number;
  }

  const createWallMaterial = (
    set: CityTextureAtlas['glassTower'],
    metalness: number,
    baseRoughness: number,
    aoStartUv: number,
    aoEndUv: number,
    cacheTag: string,
    parallaxCfg?: WallParallaxConfig
  ) => {
    const normScaleVal = cacheTag === 'glass' ? 0.85 : 1.08;
    const weatherStrength = cacheTag === 'glass' ? 0.035 : cacheTag === 'condo' ? 0.075 : 0.11;
    const mat = track(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: set.map,
        emissiveMap: set.emissiveMap,
        emissive: new THREE.Color(0xfff0d6),
        emissiveIntensity: 0,
        roughnessMap: set.roughnessMap,
        roughness: baseRoughness,
        metalness,
        normalMap: set.normalMap,
        normalScale: new THREE.Vector2(normScaleVal, normScaleVal),
        vertexColors: true,
        envMapIntensity:
          cacheTag === 'glass'
            ? 1.58
            : cacheTag === 'condo'
            ? 0.92
            : metalness > 0.09
            ? 0.66
            : 0.48,
      })
    );
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uEnvTime = envShaderUniforms.uEnvTime;
      shader.uniforms.uCloudShadowStrength = envShaderUniforms.uCloudShadowStrength;
      shader.uniforms.uCloudShadowSunDir = envShaderUniforms.uSunDir;
      shader.uniforms.uWallNightStrength = envShaderUniforms.uNightLightStrength;
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
varying float vWallFootUvY;
varying vec2 vWallUv;
varying vec3 vWallWorldPos;
varying vec3 vWallWorldNormal;`
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
vWallFootUvY = uv.y;
vWallUv = uv;
vWallWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
vWallWorldNormal = normalize(mat3(modelMatrix) * objectNormal);`
        );

      const parallaxPars = parallaxCfg ? GLSL_INTERIOR_PARALLAX_PARS : '';
      const parallaxFrag = parallaxCfg
        ? `
float wallRoughTex = texture2D(roughnessMap, vWallUv).g;
float glassPaneMask = 1.0 - smoothstep(${(parallaxCfg.roughCutoff - 0.05).toFixed(3)}, ${(parallaxCfg.roughCutoff + 0.05).toFixed(3)}, wallRoughTex);
// Preserve crisp exterior curtain-wall mullions & floor-spandrel bars even across mipmaps!
vec2 extBayFrac = fract(vec2(vWallUv.x * ${(parallaxCfg.colsU * 2.0).toFixed(2)}, vWallUv.y * ${parallaxCfg.storiesV.toFixed(2)}));
float extBayFrame =
  smoothstep(0.045, 0.085, extBayFrac.x) * (1.0 - smoothstep(0.915, 0.955, extBayFrac.x)) *
  smoothstep(${parallaxCfg.sillFrac.toFixed(3)}, ${(parallaxCfg.sillFrac + 0.045).toFixed(3)}, extBayFrac.y) *
  (1.0 - smoothstep(${(parallaxCfg.sillFrac + parallaxCfg.winHeightFrac - 0.045).toFixed(3)}, ${(parallaxCfg.sillFrac + parallaxCfg.winHeightFrac).toFixed(3)}, extBayFrac.y));
glassPaneMask *= mix(1.0, extBayFrame, ${cacheTag === 'glass' ? '0.94' : '0.35'});
if (glassPaneMask > 0.02) {
  float rawStory = vWallUv.y * ${parallaxCfg.storiesV.toFixed(2)};
  float storyIdx = floor(rawStory);
  float winLocalV = clamp((fract(rawStory) - ${parallaxCfg.sillFrac.toFixed(3)}) / ${parallaxCfg.winHeightFrac.toFixed(3)}, 0.002, 0.998);
  vec2 roomCoord = vec2(vWallUv.x * ${parallaxCfg.colsU.toFixed(2)}, storyIdx + winLocalV);
  // Malls & lower podium stories (<2.0) get warm retail concourse interior mode
  float mallOrPodium = max(${parallaxCfg.retailMallMode.toFixed(2)}, 1.0 - smoothstep(0.8, 2.2, storyIdx));
  vec3 roomRad = computeInteriorParallaxRadiance(
    vWallWorldPos,
    vWallWorldNormal,
    roomCoord,
    ${parallaxCfg.aspectWOverH.toFixed(3)},
    ${parallaxCfg.roomDepth.toFixed(3)},
    uWallNightStrength,
    mallOrPodium
  );
  // Photographic HDR gain (unclipped so ceiling troffers, floors, side walls & dark rooms read sharply!)
  float duskGain = 0.22 + uWallNightStrength * 1.18;
  diffuseColor.rgb *= mix(1.0, 0.26, glassPaneMask * smoothstep(0.12, 0.72, uWallNightStrength));
  totalEmissiveRadiance = mix(totalEmissiveRadiance * 0.35, roomRad * duskGain, glassPaneMask);
}`
        : '';

      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
uniform float uWallNightStrength;
varying float vWallFootUvY;
varying vec2 vWallUv;
varying vec3 vWallWorldPos;
varying vec3 vWallWorldNormal;
${GLSL_CLOUD_SHADOW_PARS}
${parallaxPars}`
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
float groundContactAO = mix(0.54, 1.0, smoothstep(${aoStartUv.toFixed(4)}, ${aoEndUv.toFixed(4)}, vWallFootUvY));
float tropWeatherPatch = cshNoise(vWallWorldPos.xz * 0.22 + vec2(vWallWorldPos.y * 0.34, -3.7));
float rainSplashFoot = (1.0 - smoothstep(0.0, ${(aoEndUv * 1.65 + 0.04).toFixed(4)}, vWallFootUvY)) * (0.6 + 0.4 * tropWeatherPatch);
vec3 weatheredTint = mix(vec3(1.0), vec3(0.90, 0.91, 0.86), rainSplashFoot * ${(weatherStrength * 2.1).toFixed(3)});
weatheredTint *= 1.0 + (tropWeatherPatch - 0.5) * ${weatherStrength.toFixed(3)};
diffuseColor.rgb = applyCloudShadowTint3D(diffuseColor.rgb * groundContactAO * weatheredTint, vWallWorldPos);`
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `#include <roughnessmap_fragment>
if (roughnessFactor > 0.16) {
  float microW = cshNoise(vWallWorldPos.xz * 0.45 + vec2(vWallWorldPos.y * 0.65, 2.1)) - 0.5;
  roughnessFactor = clamp(roughnessFactor + microW * ${(weatherStrength * 0.75).toFixed(3)}, 0.04, 1.0);
}`
        )
        .replace(
          '#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>
${parallaxFrag}`
        );
    };
    mat.customProgramCacheKey = () => `davao-wall-ao-cloud-parallax-${cacheTag}-v5`;
    return mat;
  };

  const glassWallMat = createWallMaterial(atlas.glassTower, 0.58, 0.6, 0.0, 0.072, 'glass', {
    colsU: 5.0,
    storiesV: 10.0,
    sillFrac: 0.04,
    winHeightFrac: 0.75,
    aspectWOverH: 1.65,
    roomDepth: 0.86,
    roughCutoff: 0.17,
    retailMallMode: 0.0,
  });
  const condoWallMat = createWallMaterial(atlas.hotelTower, 0.14, 0.76, 0.0, 0.088, 'condo', {
    colsU: 6.0,
    storiesV: 8.0,
    sillFrac: 0.08,
    winHeightFrac: 0.69,
    aspectWOverH: 1.48,
    roomDepth: 0.82,
    roughCutoff: 0.24,
    retailMallMode: 0.0,
  });
  const campusWallMat = createWallMaterial(atlas.campusCorridor, 0.08, 0.82, 0.0, 0.135, 'campus');
  const commWallMat = createWallMaterial(atlas.commercialMidrise, 0.1, 0.84, 0.0, 0.145, 'comm', {
    colsU: 5.0,
    storiesV: 4.0,
    sillFrac: 0.16,
    winHeightFrac: 0.60,
    aspectWOverH: 1.55,
    roomDepth: 0.78,
    roughCutoff: 0.22,
    retailMallMode: 0.0,
  });
  const solidWallMat = createWallMaterial(atlas.retailSolid, 0.08, 0.85, 0.0, 0.115, 'solid', {
    colsU: 2.67,
    storiesV: 9.0,
    sillFrac: 0.08,
    winHeightFrac: 0.78,
    aspectWOverH: 1.85,
    roomDepth: 0.90,
    roughCutoff: 0.26,
    retailMallMode: 1.0,
  });
  const resWallMat = createWallMaterial(atlas.tropicalResidential, 0.05, 0.88, 0.064, 0.275, 'res');

  const injectCloudShadowOnMaterial = (mat: THREE.MeshStandardMaterial, key: string) => {
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uEnvTime = envShaderUniforms.uEnvTime;
      shader.uniforms.uCloudShadowStrength = envShaderUniforms.uCloudShadowStrength;
      shader.uniforms.uCloudShadowSunDir = envShaderUniforms.uSunDir;
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
varying vec3 vCloudWorldPos;`
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
vCloudWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`
        );
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
varying vec3 vCloudWorldPos;
${GLSL_CLOUD_SHADOW_PARS}`
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
diffuseColor.rgb = applyCloudShadowTint3D(diffuseColor.rgb, vCloudWorldPos);`
        );
    };
    mat.customProgramCacheKey = () => `davao-roof-cloud-${key}-v3`;
  };

  injectCloudShadowOnMaterial(sidewalkMat, 'sidewalk');

  const corrugatedRoofMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: atlas.corrugatedRoofMap,
      roughnessMap: atlas.corrugatedRoofRoughnessMap,
      normalMap: atlas.corrugatedRoofNormalMap,
      normalScale: new THREE.Vector2(1.12, 1.12),
      vertexColors: true,
      roughness: 0.76,
      metalness: 0.34,
      envMapIntensity: 0.84,
      side: THREE.DoubleSide,
    })
  );
  injectCloudShadowOnMaterial(corrugatedRoofMat, 'corrugated');

  const clayTileRoofMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: atlas.clayTileRoofMap,
      roughnessMap: atlas.clayTileRoofRoughnessMap,
      normalMap: atlas.clayTileRoofNormalMap,
      normalScale: new THREE.Vector2(1.15, 1.15),
      vertexColors: true,
      roughness: 0.78,
      metalness: 0.06,
      envMapIntensity: 0.44,
      side: THREE.DoubleSide,
    })
  );
  injectCloudShadowOnMaterial(clayTileRoofMat, 'clay-tile');

  const roofDeckMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: atlas.rooftopMap,
      roughnessMap: atlas.rooftopRoughnessMap,
      normalMap: atlas.rooftopNormalMap,
      normalScale: new THREE.Vector2(0.86, 0.86),
      vertexColors: true,
      roughness: 0.9,
      metalness: 0.08,
      envMapIntensity: 0.42,
    })
  );
  injectCloudShadowOnMaterial(roofDeckMat, 'deck');

  const poolWaterMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      normalMap: atlas.terrainDetailNormalMap,
      normalScale: new THREE.Vector2(0.16, 0.16),
      emissive: new THREE.Color(0x10b4c8),
      emissiveIntensity: 0.16,
      roughness: 0.045,
      metalness: 0.28,
      envMapIntensity: 1.68,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    })
  );
  const poolDeckMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: atlas.rooftopMap,
      roughnessMap: atlas.rooftopRoughnessMap,
      normalMap: atlas.rooftopNormalMap,
      normalScale: new THREE.Vector2(0.65, 0.65),
      vertexColors: true,
      roughness: 0.86,
      metalness: 0.04,
      envMapIntensity: 0.38,
    })
  );
  const groyneStoneMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: atlas.rooftopMap,
      roughnessMap: atlas.rooftopRoughnessMap,
      normalMap: atlas.rooftopNormalMap,
      normalScale: new THREE.Vector2(0.95, 0.95),
      vertexColors: true,
      roughness: 0.94,
      metalness: 0.03,
    })
  );

  let realBldgData = buildSectorizedBuildingsGeometry(
    allBuildings,
    initialExaggeration,
    allRoads
  );
  let poolsAndGroynesData = buildLandmarkPoolsAndGroynesGeometry(
    LANDMARK_SWIMMING_POOLS,
    LANDMARK_COASTAL_GROYNES,
    initialExaggeration
  );

  const poolWaterMesh = new THREE.Mesh(poolsAndGroynesData.poolWaterGeo, poolWaterMat);
  const poolDeckMesh = new THREE.Mesh(poolsAndGroynesData.poolDeckGeo, poolDeckMat);
  const groynesMesh = new THREE.Mesh(poolsAndGroynesData.groynesGeo, groyneStoneMat);
  poolDeckMesh.receiveShadow = !isSoftwareGl;
  root.add(poolDeckMesh, poolWaterMesh, groynesMesh);

  const buildingsGroup = new THREE.Group();
  const populateBuildingsGroup = (sectors: BuildingSectorChunk[]) => {
    while (buildingsGroup.children.length > 0) {
      const m = buildingsGroup.children[0] as THREE.Mesh;
      buildingsGroup.remove(m);
      m.geometry.dispose();
    }
    for (const sec of sectors) {
      const pairs: Array<
        [THREE.BufferGeometry, THREE.Material, number, boolean, boolean]
      > = [
        [sec.wallsByClass.glass, glassWallMat, 3600, true, true],
        [sec.wallsByClass.condo, condoWallMat, 3600, true, true],
        [sec.wallsByClass.campus, campusWallMat, 2800, true, true],
        [sec.wallsByClass.commercial, commWallMat, 2600, true, true],
        [sec.wallsByClass.solid, solidWallMat, 2600, true, false],
        [sec.wallsByClass.residential, resWallMat, 1950, false, false],
        [sec.pitchedRoofsGeo, corrugatedRoofMat, 1950, false, false],
        [sec.clayTileRoofsGeo, clayTileRoofMat, 1950, false, false],
        [sec.flatRoofsGeo, roofDeckMat, 2600, true, false],
      ];
      for (const [geo, mat, maxCullDist, castMid, castFar] of pairs) {
        if (geo.attributes.position && geo.attributes.position.count > 0) {
          if (!geo.boundingSphere) geo.computeBoundingSphere();
          const m = new THREE.Mesh(geo, mat);
          m.castShadow = !isSoftwareGl;
          m.receiveShadow = !isSoftwareGl;
          if (!isSoftwareGl) {
            if (castMid) m.layers.enable(CSM_MID_CASCADE_SHADOW_LAYER);
            if (castFar) m.layers.enable(CSM_FAR_CASCADE_SHADOW_LAYER);
          }
          m.userData.maxCullDist = maxCullDist;
          buildingsGroup.add(m);
        } else {
          geo.dispose();
        }
      }
    }
  };
  populateBuildingsGroup(realBldgData.sectors);
  root.add(buildingsGroup);

  // Rooftop red aviation beacons strictly on tall real Davao skyscrapers
  const runwayBeaconMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xff3b30,
      emissive: new THREE.Color(0xff2e24),
      emissiveIntensity: 0,
      roughness: 0.2,
    })
  );
  const beaconInst = new THREE.InstancedMesh(
    track(new THREE.SphereGeometry(0.22, 6, 6)),
    runwayBeaconMat,
    Math.max(1, realBldgData.beaconPositions.length)
  );
  const updateTowerBeacons = (positions: Array<[number, number, number]>) => {
    const count = Math.min(positions.length, beaconInst.instanceMatrix.count);
    for (let i = 0; i < count; i++) {
      const [bx, by, bz] = positions[i];
      dummy.position.set(bx, by, bz);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      beaconInst.setMatrixAt(i, dummy.matrix);
    }
    beaconInst.count = count;
    beaconInst.instanceMatrix.needsUpdate = true;
    beaconInst.computeBoundingSphere();
  };
  updateTowerBeacons(realBldgData.beaconPositions);
  root.add(beaconInst);

  // =========================================================================
  // 5. COMPOSITE 3D HERO ARCHITECTURAL LANDMARKS
  //    (People's Park, San Pedro Cathedral, DVO Airport, Samal Piers & Resorts,
  //     Malagos Garden Resort Butterfly Dome & Chocolate Museum,
  //     Philippine Eagle Center Rainforest Canopy Dome!)
  // =========================================================================
  const heroGroup = new THREE.Group();
  const landmarkWarmEmissiveMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffd78c,
      emissive: new THREE.Color(0xffaa3b),
      emissiveIntensity: 0,
      roughness: 0.35,
      metalness: 0.2,
    })
  );
  const heroWhiteStoneMat = track(
    new THREE.MeshStandardMaterial({ color: 0xeee8dc, roughness: 0.72, metalness: 0.05 })
  );
  const heroCopperMat = track(
    new THREE.MeshStandardMaterial({ color: 0xc28848, roughness: 0.36, metalness: 0.65 })
  );
  const heroWoodMat = track(
    new THREE.MeshStandardMaterial({ color: 0x7b5638, roughness: 0.84, metalness: 0.04 })
  );
  const conservatoryGlassMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xbfe7dc,
      emissive: new THREE.Color(0x6bd4b8),
      emissiveIntensity: 0,
      roughness: 0.18,
      metalness: 0.35,
      transparent: true,
      opacity: 0.82,
      depthWrite: false,
    })
  );
  const fountainWaterMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x269bb8,
      normalMap: atlas.terrainDetailNormalMap,
      normalScale: new THREE.Vector2(0.22, 0.22),
      emissive: new THREE.Color(0x1b6d8a),
      emissiveIntensity: 0,
      roughness: 0.05,
      metalness: 0.26,
      envMapIntensity: 1.55,
    })
  );

  // 5A. People's Park Iconic Durian Dome & Reflecting Pond (exact OSM Durian Dome coordinates)
  const peoplesParkXZ = latLngToWorldXZ(7.07039, 125.60811);
  const peoplesParkGroup = new THREE.Group();
  const ppBase = new THREE.Mesh(
    track(new THREE.CylinderGeometry(3.8, 4.2, 0.28, 24)),
    heroWhiteStoneMat
  );
  ppBase.position.y = 0.18;
  peoplesParkGroup.add(ppBase);
  const ppDome = new THREE.Mesh(
    track(new THREE.SphereGeometry(2.45, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.55)),
    heroCopperMat
  );
  ppDome.position.y = 0.34;
  peoplesParkGroup.add(ppDome);
  const ppRing = new THREE.Mesh(
    track(new THREE.TorusGeometry(2.55, 0.15, 8, 24)),
    landmarkWarmEmissiveMat
  );
  ppRing.rotation.x = Math.PI / 2;
  ppRing.position.y = 0.5;
  peoplesParkGroup.add(ppRing);
  const ppPond = new THREE.Mesh(
    track(new THREE.CylinderGeometry(2.6, 2.6, 0.14, 20)),
    fountainWaterMat
  );
  ppPond.position.set(4.8, 0.2, 2.4);
  peoplesParkGroup.add(ppPond);
  heroGroup.add(peoplesParkGroup);

  // 5B. San Pedro Cathedral Signature Ark Roof & Bell Tower Crown (aligned 1:1 to NW–SE OSM footprint!)
  const sanPedroXZ = latLngToWorldXZ(7.06473, 125.60951);
  const cathedralGroup = new THREE.Group();
  cathedralGroup.rotation.y = -0.64;
  const cathRoof = new THREE.Mesh(
    track(new THREE.CylinderGeometry(2.2, 2.2, 5.6, 16, 1, false, -Math.PI * 0.35, Math.PI * 0.7)),
    heroCopperMat
  );
  cathRoof.rotation.x = Math.PI / 2;
  cathRoof.rotation.z = Math.PI;
  cathRoof.position.set(0, 2.45, 0);
  cathedralGroup.add(cathRoof);
  const bellTower = new THREE.Mesh(
    track(new THREE.BoxGeometry(1.15, 4.8, 1.15)),
    heroWhiteStoneMat
  );
  bellTower.position.set(2.35, 2.4, 1.85);
  cathedralGroup.add(bellTower);
  const bellLantern = new THREE.Mesh(
    track(new THREE.BoxGeometry(0.92, 0.92, 0.92)),
    landmarkWarmEmissiveMat
  );
  bellLantern.position.set(2.35, 5.15, 1.85);
  cathedralGroup.add(bellLantern);
  heroGroup.add(cathedralGroup);

  // 5C. Complete 1:1 Francisco Bangoy International Airport (DVO / RPMD) & PAF Tactical Airbase
  const dvoAirport = createDvoAirportComplex(
    atlas,
    initialExaggeration,
    isSoftwareGl
  );
  if (!isSoftwareGl) {
    enableCsmCascadeLayers(dvoAirport.group, { mid: true, far: true });
  }
  root.add(dvoAirport.group);

  // 5C-2. Ramon Magsaysay Park, Durian & Tropical Fruit Market, Kadayawan 11-Tribe Village & Chinatown Unity Arch
  const magsaysayPark = createMagsaysayParkComplex(initialExaggeration, isSoftwareGl);
  if (!isSoftwareGl) {
    enableCsmCascadeLayers(magsaysayPark.group, { mid: true, far: false });
  }
  root.add(magsaysayPark.group);

  // 5C-3. Circular Times Beach & Roxas Rotundas, Davao Coastal Road Esplanade & Bogsers Seafood Strip
  const timesBeachEsplanade = createTimesBeachEsplanadeComplex(
    initialExaggeration,
    isSoftwareGl
  );
  if (!isSoftwareGl) {
    enableCsmCascadeLayers(timesBeachEsplanade.group, { mid: true, far: false });
  }
  root.add(timesBeachEsplanade.group);

  // 5D. MALAGOS GARDEN RESORT (Butterfly Sanctuary Geodesic Dome, Chocolate Museum & Botanical Plaza)
  const malagosResortXZ = latLngToWorldXZ(7.19101, 125.42738);
  const malagosResortGroup = new THREE.Group();
  const mgTerrace = new THREE.Mesh(
    track(new THREE.CylinderGeometry(7.2, 7.8, 0.4, 24)),
    heroWhiteStoneMat
  );
  mgTerrace.position.y = 0.2;
  malagosResortGroup.add(mgTerrace);

  const butterflyDome = new THREE.Mesh(
    track(new THREE.IcosahedronGeometry(3.5, 2)),
    conservatoryGlassMat
  );
  butterflyDome.scale.set(1.1, 0.65, 1.1);
  butterflyDome.position.set(-1.6, 1.5, 0);
  butterflyDome.renderOrder = 3;
  malagosResortGroup.add(butterflyDome);

  const domeRing = new THREE.Mesh(
    track(new THREE.TorusGeometry(3.8, 0.16, 8, 24)),
    bridgeSteelMat
  );
  domeRing.rotation.x = Math.PI / 2;
  domeRing.position.set(-1.6, 0.45, 0);
  malagosResortGroup.add(domeRing);

  // Malagos Chocolate Museum timber & copper hall
  const chocoHall = new THREE.Mesh(
    track(new THREE.BoxGeometry(5.6, 1.65, 3.4)),
    heroWoodMat
  );
  chocoHall.position.set(4.8, 0.85, 1.4);
  malagosResortGroup.add(chocoHall);
  const chocoRoof = new THREE.Mesh(
    track(new THREE.ConeGeometry(4.1, 1.25, 4)),
    heroCopperMat
  );
  chocoRoof.rotation.y = Math.PI / 4;
  chocoRoof.scale.set(1.15, 1, 0.78);
  chocoRoof.position.set(4.8, 2.25, 1.4);
  malagosResortGroup.add(chocoRoof);
  const chocoGlow = new THREE.Mesh(
    track(new THREE.BoxGeometry(4.8, 0.55, 0.2)),
    landmarkWarmEmissiveMat
  );
  chocoGlow.position.set(4.8, 0.85, 3.12);
  malagosResortGroup.add(chocoGlow);
  const mgFountain = new THREE.Mesh(
    track(new THREE.CylinderGeometry(2.1, 2.2, 0.22, 18)),
    fountainWaterMat
  );
  mgFountain.position.set(2.4, 0.42, -3.2);
  malagosResortGroup.add(mgFountain);
  heroGroup.add(malagosResortGroup);

  // 5E. PHILIPPINE EAGLE CENTER (Rainforest Raptor Sanctuary Dome, Canopy Walkway & Conservation Lodge)
  const eagleCenterXZ = latLngToWorldXZ(7.1849, 125.4153);
  const eagleCenterGroup = new THREE.Group();
  const aviaryPlinth = new THREE.Mesh(
    track(new THREE.CylinderGeometry(5.2, 5.8, 0.45, 20)),
    heroWhiteStoneMat
  );
  aviaryPlinth.position.y = 0.22;
  eagleCenterGroup.add(aviaryPlinth);

  const aviaryDome = new THREE.Mesh(
    track(new THREE.SphereGeometry(4.4, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.56)),
    conservatoryGlassMat
  );
  aviaryDome.position.y = 0.4;
  aviaryDome.renderOrder = 3;
  eagleCenterGroup.add(aviaryDome);

  for (let r = 0; r < 3; r++) {
    const rib = new THREE.Mesh(
      track(new THREE.TorusGeometry(4.42, 0.11, 6, 24, Math.PI)),
      bridgeSteelMat
    );
    rib.rotation.y = (r * Math.PI) / 3;
    rib.position.y = 0.4;
    eagleCenterGroup.add(rib);
  }

  // Elevated rainforest canopy walkway & conservation pavilion
  const walkway = new THREE.Mesh(
    track(new THREE.BoxGeometry(9.5, 0.22, 1.2)),
    heroWoodMat
  );
  walkway.position.set(6.8, 1.65, 0);
  eagleCenterGroup.add(walkway);
  for (const px of [3.8, 6.8, 9.8]) {
    const post = new THREE.Mesh(
      track(new THREE.CylinderGeometry(0.16, 0.2, 1.65, 6)),
      heroWoodMat
    );
    post.position.set(px, 0.82, 0);
    eagleCenterGroup.add(post);
  }
  const eagleLodge = new THREE.Mesh(
    track(new THREE.BoxGeometry(4.6, 1.5, 3.6)),
    heroWoodMat
  );
  eagleLodge.position.set(12.2, 0.78, 0);
  eagleCenterGroup.add(eagleLodge);
  const eagleLodgeRoof = new THREE.Mesh(
    track(new THREE.ConeGeometry(3.8, 1.35, 4)),
    heroCopperMat
  );
  eagleLodgeRoof.rotation.y = Math.PI / 4;
  eagleLodgeRoof.position.set(12.2, 2.2, 0);
  eagleCenterGroup.add(eagleLodgeRoof);
  heroGroup.add(eagleCenterGroup);

  // 5F. SAMAL ISLAND CIVIC & RESORT HERO LANDMARKS (Babak RORO Port, Peñaplata Civic Hall, Pearl Farm Parola & Stilt Villas)
  const penaplataXZ = latLngToWorldXZ(7.0729, 125.7095);
  const penaplataCivicGroup = new THREE.Group();
  const civicBody = new THREE.Mesh(
    track(new THREE.BoxGeometry(6.8, 1.9, 3.8)),
    heroWhiteStoneMat
  );
  civicBody.position.y = 0.95;
  penaplataCivicGroup.add(civicBody);
  const civicPortico = new THREE.Mesh(
    track(new THREE.CylinderGeometry(2.1, 2.3, 2.3, 16)),
    heroWhiteStoneMat
  );
  civicPortico.position.set(0, 1.15, 1.4);
  penaplataCivicGroup.add(civicPortico);
  const civicDome = new THREE.Mesh(
    track(new THREE.SphereGeometry(1.95, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.5)),
    heroCopperMat
  );
  civicDome.position.set(0, 2.3, 1.4);
  penaplataCivicGroup.add(civicDome);
  heroGroup.add(penaplataCivicGroup);

  // Piers & Samal Stilt Cottages + Realistic Multi-Part Sta. Ana Port & Twin Finger Piers
  const sasaXZ = latLngToWorldXZ(7.1165, 125.658);
  const babakXZ = latLngToWorldXZ(7.1341, 125.6841);
  const paradiseSamalXZ = { x: samalWestCoastX(-346.5), z: -346.5 };
  const pearlFarmXZ = { x: samalWestCoastX(729.5), z: 729.5 };
  const kaputianXZ = latLngToWorldXZ(6.9735, 125.7215);
  const talikudPierXZ = latLngToWorldXZ(6.9525, 125.7025);
  const monfortXZ = latLngToWorldXZ(7.16536, 125.69274);

  // Monfort Bat Sanctuary Eco-Pavilion & Viewing Deck on North Samal Limestone Ridge
  const monfortGroup = new THREE.Group();
  const mfDeck = new THREE.Mesh(
    track(new THREE.BoxGeometry(4.4, 0.26, 2.8)),
    heroWoodMat
  );
  mfDeck.position.y = 0.22;
  monfortGroup.add(mfDeck);
  const mfRoof = new THREE.Mesh(
    track(new THREE.ConeGeometry(2.6, 1.05, 6)),
    heroCopperMat
  );
  mfRoof.position.y = 1.48;
  monfortGroup.add(mfRoof);
  const mfLantern = new THREE.Mesh(
    track(new THREE.SphereGeometry(0.28, 8, 8)),
    landmarkWarmEmissiveMat
  );
  mfLantern.position.y = 0.88;
  monfortGroup.add(mfLantern);
  heroGroup.add(monfortGroup);

  const portSlateRoofMat = track(
    new THREE.MeshStandardMaterial({ color: 0x2d4b63, roughness: 0.56, metalness: 0.28 })
  );
  const portFenderMat = track(
    new THREE.MeshStandardMaterial({ color: 0x23272c, roughness: 0.88, metalness: 0.08 })
  );
  const portBollardMat = track(
    new THREE.MeshStandardMaterial({ color: 0xe6b422, roughness: 0.45, metalness: 0.35 })
  );

  const buildPier = (x: number, z: number, len: number, rotY: number, isResort: boolean) => {
    const pg = new THREE.Group();
    pg.position.set(x, 0.36, z);
    pg.rotation.y = rotY;
    const deckW = isResort ? 1.45 : 2.35;
    const deck = new THREE.Mesh(
      track(new THREE.BoxGeometry(len, 0.26, deckW)),
      isResort ? heroWoodMat : bridgeConcreteMat
    );
    deck.position.x = len * 0.5;
    pg.add(deck);

    // Support piles underneath pier deck
    for (let px = 2.2; px < len - 0.6; px += 3.2) {
      for (const pz of [-deckW * 0.38, deckW * 0.38]) {
        const pile = new THREE.Mesh(
          track(new THREE.CylinderGeometry(0.11, 0.13, 1.6, 6)),
          isResort ? heroWoodMat : bridgeConcreteMat
        );
        pile.position.set(px, -0.82, pz);
        pg.add(pile);
      }
    }

    // Open-sided pitched boarding canopy at pier head (4 posts + realistic hipped/gable roof — zero pyramids!)
    const headX = len - 1.55;
    const canopyL = 2.6;
    const canopyW = deckW + 0.45;
    for (const cxOff of [-canopyL * 0.4, canopyL * 0.4]) {
      for (const czOff of [-deckW * 0.4, deckW * 0.4]) {
        const post = new THREE.Mesh(
          track(new THREE.CylinderGeometry(0.07, 0.08, 1.05, 6)),
          isResort ? heroWoodMat : bridgeSteelMat
        );
        post.position.set(headX + cxOff, 0.65, czOff);
        pg.add(post);
      }
    }
    const roofBase = new THREE.Mesh(
      track(new THREE.BoxGeometry(canopyL + 0.28, 0.12, canopyW)),
      isResort ? heroWoodMat : bridgeSteelMat
    );
    roofBase.position.set(headX, 1.2, 0);
    pg.add(roofBase);
    const ridgeGeo = track(
      new THREE.ConeGeometry(canopyW * 0.56, 0.36, 4)
    );
    ridgeGeo.rotateY(Math.PI * 0.25);
    ridgeGeo.scale((canopyL + 0.32) / (canopyW * 0.79), 1, 1);
    const roofRidge = new THREE.Mesh(
      ridgeGeo,
      isResort ? heroCopperMat : portSlateRoofMat
    );
    roofRidge.position.set(headX, 1.44, 0);
    pg.add(roofRidge);

    const lantern = new THREE.Mesh(
      track(new THREE.BoxGeometry(0.55, 0.14, 0.28)),
      landmarkWarmEmissiveMat
    );
    lantern.position.set(headX, 1.12, 0);
    pg.add(lantern);
    heroGroup.add(pg);
  };
  void sasaXZ; // Sasa Port is built as a full deep-water container & RoRo terminal in heroWaterfrontsAndLandmarks.ts
  buildPier(paradiseSamalXZ.x, paradiseSamalXZ.z, 11.5, Math.PI + 0.1, true);
  buildPier(pearlFarmXZ.x, pearlFarmXZ.z, 13.5, Math.PI + 0.2, true);
  buildPier(kaputianXZ.x, kaputianXZ.z, 12.0, Math.PI * 0.78, true);
  buildPier(talikudPierXZ.x, talikudPierXZ.z, 10.5, -0.55, true);

  // =========================================================================
  // 5F-2. STA. ANA PORT, MAGSAYSAY COVE SEAWALL CAUSEWAY & TWIN OSM FINGER PIERS
  //       OSM-contoured concrete quay strictly east of Davao City Coastal Road,
  //       rock-riprap seawall causeway across Magsaysay Cove (zero buried asphalt!),
  //       PPA Terminal, PCG Watchtower, PCG Patrol Vessel & Talikud Bancas!
  // =========================================================================
  const staAnaPortGroup = new THREE.Group();
  const staAnaApronMat = track(
    new THREE.MeshStandardMaterial({ color: 0x868c94, roughness: 0.86, metalness: 0.05 })
  );
  const staAnaRiprapMat = track(
    new THREE.MeshStandardMaterial({ color: 0x4b5158, roughness: 0.95, metalness: 0.03 })
  );
  const pcgBlueMat = track(
    new THREE.MeshStandardMaterial({ color: 0x174878, roughness: 0.42, metalness: 0.25 })
  );
  const pcgOrangeMat = track(
    new THREE.MeshStandardMaterial({ color: 0xe8591c, roughness: 0.45, metalness: 0.18 })
  );

  // 1. Grounded Coastal Road Seawall Causeway & Basalt Riprap Revetment (z: -98.6 .. -9.2)
  //    Supports Davao City Coastal Road (y >= 0.48) cleanly across Magsaysay Cove & Agdao shore
  const staCausewaySpine: ReadonlyArray<readonly [number, number]> = [
    [156.9, -9.2],
    [156.3, -16.8],
    [155.7, -24.4],
    [155.1, -32.1],
    [154.4, -39.7],
    [153.8, -47.3],
    [153.2, -54.9],
    [152.6, -62.5],
    [152.3, -66.3],
    [151.9, -74.5],
    [151.6, -83.2],
    [151.8, -91.8],
    [150.8, -98.6],
  ];
  for (let i = 0; i < staCausewaySpine.length - 1; i++) {
    const [x1, z1] = staCausewaySpine[i];
    const [x2, z2] = staCausewaySpine[i + 1];
    const segLen = Math.hypot(x2 - x1, z2 - z1) + 0.28;
    const mx = (x1 + x2) * 0.5;
    const mz = (z1 + z2) * 0.5;
    const rotY = Math.atan2(-(z2 - z1), x2 - x1);

    // Sloped basalt rock-riprap breakwater base anchored into seabed (y = -0.32 .. +0.26)
    const riprap = new THREE.Mesh(
      track(new THREE.BoxGeometry(segLen, 0.58, 3.05)),
      staAnaRiprapMat
    );
    riprap.position.set(mx + 0.18, -0.03, mz);
    riprap.rotation.y = rotY;
    staAnaPortGroup.add(riprap);

    // Concrete seawall embankment cap & bayside promenade (top y = 0.44, cleanly below road y = 0.48)
    const seawallDeck = new THREE.Mesh(
      track(new THREE.BoxGeometry(segLen, 0.48, 2.38)),
      bridgeConcreteMat
    );
    seawallDeck.position.set(mx + 0.14, 0.2, mz);
    seawallDeck.rotation.y = rotY;
    staAnaPortGroup.add(seawallDeck);

    // Seaward concrete wave-deflector parapet outside Sta. Ana Port apron (Magsaysay Cove & Agdao)
    if (mz > -29.8 || mz < -67.2) {
      const seaCurb = new THREE.Mesh(
        track(new THREE.BoxGeometry(segLen, 0.14, 0.14)),
        heroWhiteStoneMat
      );
      seaCurb.position.set(mx + 1.24, 0.5, mz);
      seaCurb.rotation.y = rotY;
      staAnaPortGroup.add(seaCurb);
    }
  }

  // 2. OSM-Contoured Sta. Ana Port Concrete Quay (strictly EAST of Coastal Road, z: -67.5 .. -30.1)
  //    In ExtrudeGeometry + rotateX(-PI/2): shape (wx, -wz) -> world (wx, y, wz)
  const quayOutline: Array<[number, number]> = [
    [155.92, -30.1],
    [159.78, -30.1],
    [159.88, -32.6],
    [158.88, -47.85],
    [158.75, -49.3],
    [157.35, -67.4],
    [153.45, -67.4],
    [153.68, -62.5],
    [154.28, -54.9],
    [154.88, -47.3],
    [155.48, -39.7],
  ];
  const quayShape = new THREE.Shape();
  quayShape.moveTo(quayOutline[0][0], -quayOutline[0][1]);
  for (let i = 1; i < quayOutline.length; i++) {
    quayShape.lineTo(quayOutline[i][0], -quayOutline[i][1]);
  }
  quayShape.closePath();
  const quayGeo = track(
    new THREE.ExtrudeGeometry(quayShape, {
      depth: 0.56,
      bevelEnabled: true,
      bevelThickness: 0.035,
      bevelSize: 0.035,
      bevelSegments: 2,
    })
  );
  quayGeo.rotateX(-Math.PI * 0.5);
  const staApron = new THREE.Mesh(quayGeo, staAnaApronMat);
  // Top sits at y = 0.43 (cleanly below Coastal Road y >= 0.48, bottom anchored at y = -0.13)
  staApron.position.y = -0.13;
  staAnaPortGroup.add(staApron);

  // Eastern seawall yellow safety bullnose & rubber marine fenders along North Cargo Quay & South Terminal Quay
  for (const [x1, z1, x2, z2] of [
    [157.35, -67.2, 158.75, -49.4],
    [158.88, -47.7, 159.88, -32.7],
  ] as const) {
    const segLen = Math.hypot(x2 - x1, z2 - z1);
    const segRot = Math.atan2(-(z2 - z1), x2 - x1);
    const bullnose = new THREE.Mesh(
      track(new THREE.BoxGeometry(segLen, 0.085, 0.14)),
      portBollardMat
    );
    bullnose.position.set((x1 + x2) * 0.5 - 0.08, 0.47, (z1 + z2) * 0.5);
    bullnose.rotation.y = segRot;
    staAnaPortGroup.add(bullnose);
  }
  for (let fz = -65.0; fz <= -33.2; fz += 2.6) {
    const fx = fz < -48.5 ? 157.35 + ((fz + 67.4) / 18.1) * 1.4 : 158.88 + ((fz + 47.85) / 15.25) * 0.98;
    const qBollard = new THREE.Mesh(
      track(new THREE.CylinderGeometry(0.065, 0.085, 0.22, 6)),
      portBollardMat
    );
    qBollard.position.set(fx - 0.18, 0.54, fz);
    staAnaPortGroup.add(qBollard);

    const qFender = new THREE.Mesh(
      track(new THREE.BoxGeometry(0.14, 0.32, 0.48)),
      portFenderMat
    );
    qFender.position.set(fx + 0.05, 0.28, fz + 0.85);
    staAnaPortGroup.add(qFender);
  }

  // 3. Exact OpenStreetMap Twin Concrete Finger Piers jutting into Sta. Ana Bay
  //    Pier 1 (North Coast Guard / Cargo Pier: 14.2m wide) & Pier 2 (South Talikud/Isla Reta Ferry Pier: 20.8m wide!)
  const staAnaFingerSpecs = [
    { x1: 158.78, z1: -48.58, x2: 165.32, z2: -49.2, width: 1.42 },
    { x1: 159.8, z1: -31.8, x2: 166.88, z2: -32.06, width: 2.08 },
  ];
  for (const fp of staAnaFingerSpecs) {
    const dx = fp.x2 - fp.x1;
    const dz = fp.z2 - fp.z1;
    const pLen = Math.hypot(dx, dz);
    const pRot = Math.atan2(-dz, dx);
    const fGroup = new THREE.Group();
    fGroup.position.set(fp.x1, 0.36, fp.z1);
    fGroup.rotation.y = pRot;

    const fDeck = new THREE.Mesh(
      track(new THREE.BoxGeometry(pLen, 0.28, fp.width)),
      bridgeConcreteMat
    );
    fDeck.position.set(pLen * 0.5, 0, 0);
    fGroup.add(fDeck);

    // Yellow safety edge curbs, black rubber marine fenders & mooring bollards
    for (const side of [-1, 1]) {
      const curb = new THREE.Mesh(
        track(new THREE.BoxGeometry(pLen, 0.08, 0.1)),
        portBollardMat
      );
      curb.position.set(pLen * 0.5, 0.17, side * (fp.width * 0.5 - 0.06));
      fGroup.add(curb);

      for (let fx = 1.1; fx < pLen - 0.4; fx += 1.65) {
        const fender = new THREE.Mesh(
          track(new THREE.BoxGeometry(0.42, 0.26, 0.12)),
          portFenderMat
        );
        fender.position.set(fx, -0.02, side * (fp.width * 0.5 + 0.05));
        fGroup.add(fender);

        const bollard = new THREE.Mesh(
          track(new THREE.CylinderGeometry(0.06, 0.08, 0.22, 6)),
          portBollardMat
        );
        bollard.position.set(fx, 0.24, side * (fp.width * 0.5 - 0.14));
        fGroup.add(bollard);
      }

      for (let px = 1.2; px < pLen; px += 2.1) {
        const pile = new THREE.Mesh(
          track(new THREE.CylinderGeometry(0.11, 0.13, 1.5, 6)),
          bridgeConcreteMat
        );
        pile.position.set(px, -0.78, side * (fp.width * 0.36));
        fGroup.add(pile);
      }
    }

    // Covered passenger walkway canopy, skylight spine & safety handrails along the inner 74% of each finger pier
    const shadeLen = pLen * 0.74;
    const shadeW = fp.width * 0.68;
    const shadeCenter = shadeLen * 0.5 + 0.3;
    const shadeRoof = new THREE.Mesh(
      track(new THREE.BoxGeometry(shadeLen, 0.08, shadeW)),
      pcgBlueMat
    );
    shadeRoof.position.set(shadeCenter, 0.72, 0);
    fGroup.add(shadeRoof);

    const shadeFascia = new THREE.Mesh(
      track(new THREE.BoxGeometry(shadeLen + 0.06, 0.045, shadeW + 0.06)),
      heroWhiteStoneMat
    );
    shadeFascia.position.set(shadeCenter, 0.69, 0);
    fGroup.add(shadeFascia);

    const shadeSkylight = new THREE.Mesh(
      track(new THREE.BoxGeometry(shadeLen * 0.92, 0.055, shadeW * 0.32)),
      landmarkWarmEmissiveMat
    );
    shadeSkylight.position.set(shadeCenter, 0.78, 0);
    fGroup.add(shadeSkylight);

    for (const side of [-1, 1]) {
      const handrail = new THREE.Mesh(
        track(new THREE.BoxGeometry(shadeLen, 0.025, 0.025)),
        bridgeSteelMat
      );
      handrail.position.set(shadeCenter, 0.34, side * (shadeW * 0.42));
      fGroup.add(handrail);
    }

    for (let sx = 0.6; sx <= shadeLen + 0.25; sx += 1.55) {
      for (const sz of [-shadeW * 0.42, shadeW * 0.42]) {
        const post = new THREE.Mesh(
          track(new THREE.CylinderGeometry(0.035, 0.038, 0.56, 6)),
          bridgeSteelMat
        );
        post.position.set(sx, 0.42, sz);
        fGroup.add(post);
      }
    }

    staAnaPortGroup.add(fGroup);
  }

  // Moored Talikud / Isla Reta Passenger Outrigger Bangkas alongside widened South Finger Pier 2
  const staAnaBangkaGeo = track(createSculptedMooredBangkaGeometry());
  const staAnaBangkaMat = track(
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.06 })
  );
  for (const [bx, bz, bRot, bScale] of [
    [163.4, -30.18, 0.04, 1.18],
    [166.9, -30.18, 0.12, 1.05],
  ] as const) {
    const bangka = new THREE.Mesh(staAnaBangkaGeo, staAnaBangkaMat);
    bangka.position.set(bx, 0.05, bz);
    bangka.rotation.y = bRot;
    bangka.scale.setScalar(bScale);
    staAnaPortGroup.add(bangka);
  }

  // 4. PPA Passenger Terminal Hall & Philippine Coast Guard Station Davao (cleanly east of Coastal Road)
  const ppaNavRedMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xff5a5a,
      emissive: new THREE.Color(0xef4444),
      emissiveIntensity: 0.95,
      roughness: 0.25,
    })
  );
  const ppaNavGreenMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x4ade80,
      emissive: new THREE.Color(0x22c55e),
      emissiveIntensity: 0.95,
      roughness: 0.25,
    })
  );
  const ppaPlinth = new THREE.Mesh(
    track(new THREE.BoxGeometry(2.65, 0.12, 6.9)),
    bridgeConcreteMat
  );
  ppaPlinth.position.set(157.45, 0.49, -40.2);
  staAnaPortGroup.add(ppaPlinth);

  const ppaHall = new THREE.Mesh(
    track(new THREE.BoxGeometry(2.35, 0.96, 6.6)),
    heroWhiteStoneMat
  );
  ppaHall.position.set(157.45, 0.95, -40.2);
  staAnaPortGroup.add(ppaHall);

  // Seaside (+X) & Landside (-X) illuminated passenger departure glazing ribbons + structural stone mullions
  const ppaGlowSea = new THREE.Mesh(
    track(new THREE.BoxGeometry(0.12, 0.52, 5.8)),
    landmarkWarmEmissiveMat
  );
  ppaGlowSea.position.set(158.62, 0.92, -40.2);
  staAnaPortGroup.add(ppaGlowSea);

  const ppaGlowLand = new THREE.Mesh(
    track(new THREE.BoxGeometry(0.12, 0.46, 5.2)),
    landmarkWarmEmissiveMat
  );
  ppaGlowLand.position.set(156.28, 0.89, -40.2);
  staAnaPortGroup.add(ppaGlowLand);

  const ppaMullionGeo = track(new THREE.BoxGeometry(2.48, 0.88, 0.12));
  for (let mz = -42.9; mz <= -37.5; mz += 0.9) {
    const mullion = new THREE.Mesh(ppaMullionGeo, heroWhiteStoneMat);
    mullion.position.set(157.45, 0.94, mz);
    staAnaPortGroup.add(mullion);
  }

  // Overhanging marine slate roof + vaulted clerestory daylight/night lantern spine
  const ppaRoof = new THREE.Mesh(
    track(new THREE.BoxGeometry(2.85, 0.18, 7.12)),
    portSlateRoofMat
  );
  ppaRoof.position.set(157.45, 1.51, -40.2);
  staAnaPortGroup.add(ppaRoof);

  const ppaClerestoryGlow = new THREE.Mesh(
    track(new THREE.BoxGeometry(1.08, 0.28, 4.85)),
    landmarkWarmEmissiveMat
  );
  ppaClerestoryGlow.position.set(157.45, 1.72, -40.2);
  staAnaPortGroup.add(ppaClerestoryGlow);

  const ppaClerestoryCap = new THREE.Mesh(
    track(new THREE.BoxGeometry(1.36, 0.1, 5.15)),
    pcgBlueMat
  );
  ppaClerestoryCap.position.set(157.45, 1.9, -40.2);
  staAnaPortGroup.add(ppaClerestoryCap);

  // Landside drop-off portico canopy + colonnade steel pillars
  const ppaCanopy = new THREE.Mesh(
    track(new THREE.BoxGeometry(0.76, 0.09, 4.8)),
    pcgBlueMat
  );
  ppaCanopy.position.set(155.98, 1.04, -40.2);
  staAnaPortGroup.add(ppaCanopy);
  const ppaColGeo = track(new THREE.CylinderGeometry(0.045, 0.05, 0.56, 6));
  for (let cz = -42.2; cz <= -38.1; cz += 1.35) {
    const col = new THREE.Mesh(ppaColGeo, bridgeSteelMat);
    col.position.set(155.68, 0.73, cz);
    staAnaPortGroup.add(col);
  }

  // Philippine Coast Guard Port Control VTS Watchtower (360° illuminated cab, catwalk, radar & red beacon)
  const pcgBase = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.64, 0.72, 0.24, 8)),
    pcgBlueMat
  );
  pcgBase.position.set(158.2, 0.55, -45.6);
  staAnaPortGroup.add(pcgBase);

  const pcgTower = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.42, 0.54, 2.15, 8)),
    heroWhiteStoneMat
  );
  pcgTower.position.set(158.2, 1.62, -45.6);
  staAnaPortGroup.add(pcgTower);

  const pcgCatwalk = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.74, 0.68, 0.1, 12)),
    bridgeSteelMat
  );
  pcgCatwalk.position.set(158.2, 2.68, -45.6);
  staAnaPortGroup.add(pcgCatwalk);

  const pcgCabFascia = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.56, 0.52, 0.16, 8)),
    pcgBlueMat
  );
  pcgCabFascia.position.set(158.2, 2.79, -45.6);
  staAnaPortGroup.add(pcgCabFascia);

  const pcgCabGlass = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.64, 0.56, 0.42, 8)),
    landmarkWarmEmissiveMat
  );
  pcgCabGlass.position.set(158.2, 3.06, -45.6);
  staAnaPortGroup.add(pcgCabGlass);

  // Slanted VTS control-cab corner mullions
  const vtsMullionGeo = track(new THREE.BoxGeometry(0.05, 0.45, 0.05));
  for (let m = 0; m < 8; m++) {
    const a = (m * Math.PI) / 4;
    const vm = new THREE.Mesh(vtsMullionGeo, bridgeSteelMat);
    vm.position.set(158.2 + Math.cos(a) * 0.59, 3.06, -45.6 + Math.sin(a) * 0.59);
    staAnaPortGroup.add(vm);
  }

  const pcgCap = new THREE.Mesh(
    track(new THREE.ConeGeometry(0.72, 0.32, 8)),
    heroWhiteStoneMat
  );
  pcgCap.position.set(158.2, 3.42, -45.6);
  staAnaPortGroup.add(pcgCap);

  const pcgRadarMast = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.035, 0.045, 0.48, 6)),
    bridgeSteelMat
  );
  pcgRadarMast.position.set(158.2, 3.74, -45.6);
  staAnaPortGroup.add(pcgRadarMast);

  const pcgRadarBar = new THREE.Mesh(
    track(new THREE.BoxGeometry(0.62, 0.07, 0.11)),
    heroWhiteStoneMat
  );
  pcgRadarBar.position.set(158.2, 3.84, -45.6);
  pcgRadarBar.rotation.y = 0.52;
  staAnaPortGroup.add(pcgRadarBar);

  const pcgRedBeacon = new THREE.Mesh(
    track(new THREE.SphereGeometry(0.09, 8, 8)),
    ppaNavRedMat
  );
  pcgRedBeacon.position.set(158.2, 4.02, -45.6);
  staAnaPortGroup.add(pcgRedBeacon);

  // 5. Composite 9-Part Philippine Coast Guard Patrol Vessel berthed alongside Pier 1
  const pcgVessel = new THREE.Group();
  pcgVessel.position.set(162.8, 0.06, -47.2);
  pcgVessel.rotation.y = -0.09;
  const vHull = new THREE.Mesh(
    track(new THREE.BoxGeometry(3.4, 0.42, 0.78)),
    heroWhiteStoneMat
  );
  vHull.position.set(0, 0.2, 0);
  pcgVessel.add(vHull);
  const vBow = new THREE.Mesh(
    track(new THREE.ConeGeometry(0.55, 1.05, 4)),
    heroWhiteStoneMat
  );
  vBow.rotation.z = -Math.PI * 0.5;
  vBow.rotation.x = Math.PI * 0.25;
  vBow.scale.set(0.55, 1, 1);
  vBow.position.set(2.15, 0.22, 0);
  pcgVessel.add(vBow);
  const vStripe = new THREE.Mesh(
    track(new THREE.BoxGeometry(3.44, 0.1, 0.81)),
    pcgOrangeMat
  );
  vStripe.position.set(0, 0.28, 0);
  pcgVessel.add(vStripe);
  const vCabin = new THREE.Mesh(
    track(new THREE.BoxGeometry(1.38, 0.42, 0.58)),
    heroWhiteStoneMat
  );
  vCabin.position.set(0.2, 0.6, 0);
  pcgVessel.add(vCabin);
  const vBridgeBrow = new THREE.Mesh(
    track(new THREE.BoxGeometry(0.54, 0.07, 0.64)),
    pcgBlueMat
  );
  vBridgeBrow.position.set(0.7, 0.79, 0);
  pcgVessel.add(vBridgeBrow);
  const vBridgeGlass = new THREE.Mesh(
    track(new THREE.BoxGeometry(0.48, 0.16, 0.61)),
    landmarkWarmEmissiveMat
  );
  vBridgeGlass.position.set(0.7, 0.68, 0);
  pcgVessel.add(vBridgeGlass);
  const vCabinWindows = new THREE.Mesh(
    track(new THREE.BoxGeometry(0.72, 0.11, 0.6)),
    landmarkWarmEmissiveMat
  );
  vCabinWindows.position.set(-0.08, 0.62, 0);
  pcgVessel.add(vCabinWindows);
  const vMast = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.03, 0.04, 0.78, 5)),
    bridgeSteelMat
  );
  vMast.position.set(0.15, 1.15, 0);
  pcgVessel.add(vMast);
  const vNavSphereGeo = track(new THREE.SphereGeometry(0.065, 6, 6));
  const vPortLight = new THREE.Mesh(vNavSphereGeo, ppaNavRedMat);
  vPortLight.position.set(0.68, 0.82, -0.34);
  pcgVessel.add(vPortLight);
  const vStbdLight = new THREE.Mesh(vNavSphereGeo, ppaNavGreenMat);
  vStbdLight.position.set(0.68, 0.82, 0.34);
  pcgVessel.add(vStbdLight);
  const vMastLight = new THREE.Mesh(vNavSphereGeo, landmarkWarmEmissiveMat);
  vMastLight.position.set(0.15, 1.56, 0);
  pcgVessel.add(vMastLight);
  staAnaPortGroup.add(pcgVessel);

  heroGroup.add(staAnaPortGroup);

  // =========================================================================
  // 5G. PORT OF BABAK RECLAIMED TRAPEZOIDAL WHARF, DAVSAM FERRY PIER,
  //     BABAK BAYWALK, FLOATING MARICULTURE FISH CAGES & OUTRIGGER BANGKAS
  // =========================================================================
  const babakPortGroup = new THREE.Group();
  babakPortGroup.position.set(babakXZ.x - 4.5, 0.22, babakXZ.z);
  const wharfAsphaltMat = track(
    new THREE.MeshStandardMaterial({ color: 0x73777c, roughness: 0.89, metalness: 0.04 })
  );
  const wharfCurbMat = track(
    new THREE.MeshStandardMaterial({ color: 0xa4a8ad, roughness: 0.8, metalness: 0.05 })
  );

  // Reclaimed trapezoidal concrete port apron (~145m seaward reach x ~96m width, matching image_28837ca2.png)
  const wharfShape = new THREE.Shape();
  wharfShape.moveTo(4.2, -4.6);
  wharfShape.lineTo(-10.5, -4.1);
  wharfShape.lineTo(-12.2, 4.3);
  wharfShape.lineTo(4.2, 5.1);
  wharfShape.closePath();
  const wharfApronGeo = track(
    new THREE.ExtrudeGeometry(wharfShape, { depth: 0.42, bevelEnabled: false })
  );
  wharfApronGeo.rotateX(Math.PI * 0.5);
  wharfApronGeo.translate(0, 0.24, 0);
  babakPortGroup.add(new THREE.Mesh(wharfApronGeo, wharfAsphaltMat));

  // Twin northwest RORO finger piers & south Davsam Ferry slip
  const northFinger1 = new THREE.Mesh(
    track(new THREE.BoxGeometry(5.6, 0.3, 0.85)),
    wharfCurbMat
  );
  northFinger1.position.set(-12.6, 0.14, -4.4);
  northFinger1.rotation.y = 0.08;
  babakPortGroup.add(northFinger1);

  const northFinger2 = new THREE.Mesh(
    track(new THREE.BoxGeometry(4.8, 0.28, 0.72)),
    wharfCurbMat
  );
  northFinger2.position.set(-12.0, 0.14, -5.6);
  northFinger2.rotation.y = 0.16;
  babakPortGroup.add(northFinger2);

  const southRoroPier = new THREE.Mesh(
    track(new THREE.BoxGeometry(6.8, 0.32, 1.35)),
    wharfCurbMat
  );
  southRoroPier.position.set(-14.6, 0.12, 3.6);
  babakPortGroup.add(southRoroPier);

  const portTerminal = new THREE.Mesh(
    track(new THREE.BoxGeometry(3.8, 0.92, 2.2)),
    heroWhiteStoneMat
  );
  portTerminal.position.set(-2.4, 0.68, -0.8);
  babakPortGroup.add(portTerminal);
  const portTerminalRoof = new THREE.Mesh(
    track(new THREE.BoxGeometry(4.2, 0.18, 2.6)),
    bridgeSteelMat
  );
  portTerminalRoof.position.set(-2.4, 1.22, -0.8);
  babakPortGroup.add(portTerminalRoof);

  // Subtle Babak Baywalk seawall promenade north of the wharf
  const baywalkPromenade = new THREE.Mesh(
    track(new THREE.BoxGeometry(1.45, 0.26, 11.5)),
    wharfCurbMat
  );
  baywalkPromenade.position.set(3.4, 0.12, -10.5);
  babakPortGroup.add(baywalkPromenade);
  heroGroup.add(babakPortGroup);

  // Marine Reef Lagoon Props Group (Floating Mariculture Fish Cages + Outrigger Bangka Boats)
  const marinePropsGroup = new THREE.Group();
  root.add(marinePropsGroup);

  const cageFloatMat = track(
    new THREE.MeshStandardMaterial({ color: 0xd9e4ec, roughness: 0.55, metalness: 0.15 })
  );
  const cageNetMat = track(
    new THREE.MeshStandardMaterial({ color: 0x164c58, roughness: 0.9, metalness: 0.05 })
  );
  // 4-cell composite mariculture fish pen module
  const cageModuleGeos: THREE.BufferGeometry[] = [];
  for (const offX of [-1.05, 0, 1.05]) {
    const beam = new THREE.BoxGeometry(0.14, 0.12, 2.2);
    beam.translate(offX, 0.06, 0);
    cageModuleGeos.push(beam);
  }
  for (const offZ of [-1.05, 0, 1.05]) {
    const cross = new THREE.BoxGeometry(2.2, 0.12, 0.14);
    cross.translate(0, 0.06, offZ);
    cageModuleGeos.push(cross);
  }
  const hut = new THREE.BoxGeometry(0.38, 0.32, 0.38);
  hut.translate(0.52, 0.24, -0.52);
  cageModuleGeos.push(hut);
  const fishCageFrameGeo = track(new THREE.BufferGeometry());
  {
    const pArr: number[] = [];
    const nArr: number[] = [];
    const iArr: number[] = [];
    let vOff = 0;
    for (const g of cageModuleGeos) {
      const pa = g.attributes.position as THREE.BufferAttribute;
      const na = g.attributes.normal as THREE.BufferAttribute;
      for (let i = 0; i < pa.count; i++) {
        pArr.push(pa.getX(i), pa.getY(i), pa.getZ(i));
        nArr.push(na.getX(i), na.getY(i), na.getZ(i));
      }
      if (g.index) {
        for (let i = 0; i < g.index.count; i++) iArr.push(g.index.getX(i) + vOff);
      }
      vOff += pa.count;
      g.dispose();
    }
    fishCageFrameGeo.setAttribute('position', new THREE.Float32BufferAttribute(pArr, 3));
    fishCageFrameGeo.setAttribute('normal', new THREE.Float32BufferAttribute(nArr, 3));
    fishCageFrameGeo.setIndex(iArr);
  }
  const fishCageWaterPoolGeo = track(new THREE.BoxGeometry(1.96, 0.06, 1.96));
  fishCageWaterPoolGeo.translate(0, 0.02, 0);

  // Exact offshore fish cage clusters along the Babak–Tambo, Limao & Malipano outer coral drop-offs
  const fishCageClusters: Array<[number, number, number]> = [
    [764, -748, 0.22],
    [768, -743, 0.22],
    [759, -754, 0.22],
    [772, -774, 0.18],
    [776, -769, 0.18],
    [768, -780, 0.18],
    [781, -798, 0.25],
    [785, -793, 0.25],
    [756, -722, 0.15],
    [760, -717, 0.15],
    [536, -242, -0.25],
    [540, -237, -0.25],
    [1112, 665, 0.12],
    [1116, 671, 0.12],
  ];
  const fishCagesInst = new THREE.InstancedMesh(
    fishCageFrameGeo,
    cageFloatMat,
    fishCageClusters.length
  );
  const fishCagePoolsInst = new THREE.InstancedMesh(
    fishCageWaterPoolGeo,
    cageNetMat,
    fishCageClusters.length
  );
  for (let i = 0; i < fishCageClusters.length; i++) {
    const [fx, fz, rot] = fishCageClusters[i];
    dummy.position.set(fx, 0.04, fz);
    dummy.rotation.set(0, rot, 0);
    dummy.scale.setScalar(1.15);
    dummy.updateMatrix();
    fishCagesInst.setMatrixAt(i, dummy.matrix);
    fishCagePoolsInst.setMatrixAt(i, dummy.matrix);
  }
  fishCagesInst.instanceMatrix.needsUpdate = true;
  fishCagePoolsInst.instanceMatrix.needsUpdate = true;
  fishCagesInst.computeBoundingSphere();
  fishCagePoolsInst.computeBoundingSphere();
  marinePropsGroup.add(fishCagesInst, fishCagePoolsInst);

  // Sculpted double-ended Philippine Outrigger Bangka Boats moored across shallow turquoise lagoons
  const bangkaHullMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      roughness: 0.48,
      metalness: 0.08,
    })
  );
  const bangkaMergedGeo = track(createSculptedMooredBangkaGeometry());

  const bangkaRand = makeSeededRand(44182);
  const bangkaAnchors: Array<[number, number]> = [
    [782, -700], [786, -712], [778, -718], [789, -726], [783, -734], [776, -729],
    [792, -744], [786, -752], [796, -762], [756, -648], [728, -612],
    // Samal West Coast Beachfront Resorts (Paradise Island, Blue Waters, Costa Marina, Limao, Discovery Samal)
    [544, -356], [546, -342], [545, -324], [547, -296], [549, -270],
    [564, -246], [564, -240], [566, -237], [548, -246],
    [548, -222], [552, -196], [558, -168],
    [634, 12], [1196, 652], [1208, 1178], [842, 1365],
    // Northern Gulf: Banana Beach & Madaum / Hijo Bay
    [2112, -3148], [2178, -3178],
  ];
  const bangkaTints = [0xffffff, 0xf2f7ff, 0xfffaf0, 0xecfeff];
  const bangkaColorScratch = new THREE.Color();
  const validBangkas: Array<{ x: number; z: number; rot: number; scale: number; tint: number }> = [];
  for (let a = 0; a < bangkaAnchors.length; a++) {
    const [ax, az] = bangkaAnchors[a];
    for (let k = 0; k < 3; k++) {
      let placed = false;
      for (let attempt = 0; attempt < 6 && !placed; attempt++) {
        const bx = ax + (bangkaRand() - 0.5) * 7.2 - attempt * 0.9;
        const bz = az + (bangkaRand() - 0.5) * 8.0;
        const shore = sampleCoastalSignedDistance(bx, bz);
        const elev = sampleTerrainHeightMeters(bx, bz, 1.0);
        if (shore <= -0.45 && elev <= -0.18) {
          validBangkas.push({
            x: bx,
            z: bz,
            rot: bangkaRand() * Math.PI * 2,
            scale: 0.88 + bangkaRand() * 0.34,
            tint: bangkaTints[(a * 3 + k) % bangkaTints.length],
          });
          placed = true;
        }
      }
    }
  }
  const bangkaInst = new THREE.InstancedMesh(
    bangkaMergedGeo,
    bangkaHullMat,
    Math.max(1, validBangkas.length)
  );
  bangkaInst.count = validBangkas.length;
  for (let i = 0; i < validBangkas.length; i++) {
    const b = validBangkas[i];
    dummy.position.set(b.x, 0.035, b.z);
    dummy.rotation.set(0, b.rot, 0);
    dummy.scale.setScalar(b.scale);
    dummy.updateMatrix();
    bangkaInst.setMatrixAt(i, dummy.matrix);
    bangkaColorScratch.setHex(b.tint);
    bangkaInst.setColorAt(i, bangkaColorScratch);
  }
  bangkaInst.instanceMatrix.needsUpdate = true;
  if (bangkaInst.instanceColor) bangkaInst.instanceColor.needsUpdate = true;
  bangkaInst.computeBoundingSphere();
  marinePropsGroup.add(bangkaInst);

  // Pearl Farm Parola Watchtower & Overwater Stilt Villas are built in heroWaterfrontsAndLandmarks.ts

  // =========================================================================
  // 5H. NORTHERN CORRIDOR COMPOSITE HERO LANDMARKS (PANABO, BANANA BEACH & TAGUM CITY)
  // =========================================================================
  const tagumGoldMat = track(
    new THREE.MeshStandardMaterial({ color: 0xd4a44c, roughness: 0.34, metalness: 0.52 })
  );
  const tagumGlassMat = track(
    new THREE.MeshStandardMaterial({ color: 0x225a7a, roughness: 0.22, metalness: 0.48 })
  );
  const trackClayMat = track(
    new THREE.MeshStandardMaterial({ color: 0xb64b34, roughness: 0.86, metalness: 0.04 })
  );
  const turfFieldMat = track(
    new THREE.MeshStandardMaterial({ color: 0x2c6e34, roughness: 0.9, metalness: 0.02 })
  );

  // 1. Tagum National Highway Flyover (7.44865, 125.81072) — exact OSM trunk viaduct alignment with flush grounded MSE ramps
  const tagumFlyoverXZ = latLngToWorldXZ(7.44865, 125.81072);
  const tagumFlyoverGroup = new THREE.Group();
  tagumFlyoverGroup.rotation.y = 0.906; // Exact OSM Daang Maharlika trunk bridge tangent through downtown Tagum
  const flyoverAsphaltMat = track(
    new THREE.MeshStandardMaterial({ color: 0x2b3038, roughness: 0.88, metalness: 0.04 })
  );
  const flyoverYellowLineMat = track(
    new THREE.MeshStandardMaterial({ color: 0xe6b422, roughness: 0.55, metalness: 0.04 })
  );
  const tfMainDeck = new THREE.Mesh(track(new THREE.BoxGeometry(15.6, 0.24, 1.56)), flyoverAsphaltMat);
  tfMainDeck.position.set(0, 1.38, 0);
  tagumFlyoverGroup.add(tfMainDeck);
  const tfCenterStripe = new THREE.Mesh(
    track(new THREE.BoxGeometry(15.56, 0.025, 0.06)),
    flyoverYellowLineMat
  );
  tfCenterStripe.position.set(0, 1.505, 0);
  tagumFlyoverGroup.add(tfCenterStripe);
  for (const laneEdgeZ of [-0.66, 0.66]) {
    const edgeStripe = new THREE.Mesh(
      track(new THREE.BoxGeometry(15.56, 0.022, 0.036)),
      heroWhiteStoneMat
    );
    edgeStripe.position.set(0, 1.504, laneEdgeZ);
    tagumFlyoverGroup.add(edgeStripe);
  }
  const tfGirder = new THREE.Mesh(track(new THREE.BoxGeometry(15.6, 0.34, 1.68)), bridgeConcreteMat);
  tfGirder.position.set(0, 1.12, 0);
  tagumFlyoverGroup.add(tfGirder);
  const rampRun = 8.4;
  const rampRise = 1.48;
  const rampLen = Math.hypot(rampRun, rampRise);
  const rampAngle = Math.atan2(rampRise, rampRun);
  for (const side of [-1, 1]) {
    const rampDeck = new THREE.Mesh(
      track(new THREE.BoxGeometry(rampLen, 0.22, 1.54)),
      flyoverAsphaltMat
    );
    const rxMid = side * (7.8 + rampRun * 0.5);
    const ryMid = 1.38 - rampRise * 0.5;
    rampDeck.position.set(rxMid, ryMid, 0);
    rampDeck.rotation.z = -side * rampAngle;
    tagumFlyoverGroup.add(rampDeck);

    const rampCenterStripe = new THREE.Mesh(
      track(new THREE.BoxGeometry(rampLen - 0.1, 0.025, 0.06)),
      flyoverYellowLineMat
    );
    rampCenterStripe.position.set(rxMid, ryMid + 0.12, 0);
    rampCenterStripe.rotation.z = -side * rampAngle;
    tagumFlyoverGroup.add(rampCenterStripe);

    for (const pSide of [-1, 1]) {
      const rampParapet = new THREE.Mesh(
        track(new THREE.BoxGeometry(rampLen, 0.2, 0.11)),
        heroWhiteStoneMat
      );
      rampParapet.position.set(rxMid, ryMid + 0.17, pSide * 0.77);
      rampParapet.rotation.z = -side * rampAngle;
      tagumFlyoverGroup.add(rampParapet);
    }

    // Solid MSE retaining-wall abutment under each ramp so ramps are 100% grounded into highway grade
    const mseWall = new THREE.Mesh(
      track(new THREE.BoxGeometry(rampRun * 0.96, 0.88, 1.58)),
      bridgeConcreteMat
    );
    mseWall.position.set(side * (7.8 + rampRun * 0.48), 0.34, 0);
    mseWall.rotation.z = -side * (rampAngle * 0.58);
    tagumFlyoverGroup.add(mseWall);

    const parapet = new THREE.Mesh(track(new THREE.BoxGeometry(15.6, 0.22, 0.12)), heroWhiteStoneMat);
    parapet.position.set(0, 1.56, side * 0.78);
    tagumFlyoverGroup.add(parapet);
  }
  for (let px = -6.4; px <= 6.4; px += 3.2) {
    const pier = new THREE.Mesh(track(new THREE.CylinderGeometry(0.24, 0.28, 1.36, 8)), bridgeConcreteMat);
    pier.position.set(px, 0.48, 0);
    tagumFlyoverGroup.add(pier);
  }
  heroGroup.add(tagumFlyoverGroup);

  // 2. Davao del Norte Provincial Capitol & Sports Complex (7.4562, 125.7928) — 7-part capitol + stadium
  const ddnCapitolXZ = latLngToWorldXZ(7.4562, 125.7928);
  const ddnCapitolGroup = new THREE.Group();
  const capBase = new THREE.Mesh(track(new THREE.BoxGeometry(6.8, 1.55, 3.4)), heroWhiteStoneMat);
  capBase.position.set(0, 0.8, -3.6);
  ddnCapitolGroup.add(capBase);
  const capPortico = new THREE.Mesh(track(new THREE.BoxGeometry(2.6, 1.72, 1.2)), heroWhiteStoneMat);
  capPortico.position.set(0, 0.88, -1.55);
  ddnCapitolGroup.add(capPortico);
  const capDrum = new THREE.Mesh(track(new THREE.CylinderGeometry(1.12, 1.22, 0.78, 12)), heroWhiteStoneMat);
  capDrum.position.set(0, 1.92, -3.6);
  ddnCapitolGroup.add(capDrum);
  const capDome = new THREE.Mesh(
    track(new THREE.SphereGeometry(1.1, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.5)),
    heroCopperMat
  );
  capDome.position.set(0, 2.28, -3.6);
  ddnCapitolGroup.add(capDome);
  const trackOval = new THREE.Mesh(track(new THREE.CylinderGeometry(4.4, 4.5, 0.12, 24)), trackClayMat);
  trackOval.scale.set(1.35, 1, 0.88);
  trackOval.position.set(0, 0.08, 4.2);
  ddnCapitolGroup.add(trackOval);
  const pitchField = new THREE.Mesh(track(new THREE.CylinderGeometry(3.1, 3.1, 0.14, 24)), turfFieldMat);
  pitchField.scale.set(1.38, 1, 0.84);
  pitchField.position.set(0, 0.1, 4.2);
  ddnCapitolGroup.add(pitchField);
  const grandstand = new THREE.Mesh(track(new THREE.BoxGeometry(6.4, 0.95, 1.35)), portSlateRoofMat);
  grandstand.position.set(0, 0.65, 8.45);
  ddnCapitolGroup.add(grandstand);
  heroGroup.add(ddnCapitolGroup);

  // 5. Panabo City Hall & Freedom Park (7.3050, 125.6845) — 5-part civic hall & monument plaza clear of Daang Maharlika & Santo Niño Church
  const panaboHallXZ = latLngToWorldXZ(7.305, 125.6845);
  const panaboHallGroup = new THREE.Group();
  panaboHallGroup.rotation.y = -0.38; // Facing Daang Maharlika & Freedom Park promenade
  const phPlaza = new THREE.Mesh(track(new THREE.BoxGeometry(6.2, 0.18, 5.8)), bridgeConcreteMat);
  phPlaza.position.set(0, 0.09, 0.5);
  panaboHallGroup.add(phPlaza);
  const phBody = new THREE.Mesh(track(new THREE.BoxGeometry(4.8, 1.68, 2.6)), heroWhiteStoneMat);
  phBody.position.set(0, 0.95, -1.3);
  panaboHallGroup.add(phBody);
  const phRoof = new THREE.Mesh(track(new THREE.BoxGeometry(5.2, 0.22, 3.0)), heroCopperMat);
  phRoof.position.set(0, 1.88, -1.3);
  panaboHallGroup.add(phRoof);
  const phPortico = new THREE.Mesh(track(new THREE.BoxGeometry(1.85, 1.35, 1.05)), tagumGlassMat);
  phPortico.position.set(0, 0.82, 0.22);
  panaboHallGroup.add(phPortico);
  const phObelisk = new THREE.Mesh(track(new THREE.ConeGeometry(0.28, 1.75, 4)), tagumGoldMat);
  phObelisk.position.set(0, 1.02, 2.25);
  panaboHallGroup.add(phObelisk);
  heroGroup.add(panaboHallGroup);

  // Composite 3D Moving Marine Fleet (Luxury Motor Yachts, Philippine Outrigger Fishing Boats,
  // Coastal Purse-Seiner Trawlers & Samal Island RoRo Ferries) cruising across Pakiputan Strait & Davao Gulf!
  const marineFleet = createMarineFleet(isSoftwareGl);
  root.add(marineFleet.group);

  const placeHeroLandmarks = (exaggeration: number) => {
    bucanaBridge.updateExaggeration(exaggeration);
    for (const br of inlandBridgeRefs) {
      const riverY = sampleRiverWaterSurfaceWorldY(br.x, br.z, exaggeration);
      const terrY = sampleRenderedTerrainWorldY(br.x, br.z, exaggeration);
      br.group.position.set(
        br.x,
        Math.max(0.55, riverY + 0.56, terrY + 0.24),
        br.z
      );
    }
    staAnaPortGroup.position.set(
      0,
      Math.max(0, sampleRotundaRoadwayWorldY(154.5, -42.0, exaggeration) - 0.48),
      0
    );
    peoplesParkGroup.position.set(
      peoplesParkXZ.x,
      sampleRenderedTerrainWorldY(peoplesParkXZ.x, peoplesParkXZ.z, exaggeration) + 0.04,
      peoplesParkXZ.z
    );
    cathedralGroup.position.set(
      sanPedroXZ.x,
      sampleRenderedTerrainWorldY(sanPedroXZ.x, sanPedroXZ.z, exaggeration) + 0.04,
      sanPedroXZ.z
    );
    dvoAirport.updateExaggeration(exaggeration);
    magsaysayPark.updateExaggeration(exaggeration);
    timesBeachEsplanade.updateExaggeration(exaggeration);
    malagosResortGroup.position.set(
      malagosResortXZ.x,
      sampleRenderedTerrainWorldY(malagosResortXZ.x, malagosResortXZ.z, exaggeration) + 0.04,
      malagosResortXZ.z
    );
    eagleCenterGroup.position.set(
      eagleCenterXZ.x,
      sampleRenderedTerrainWorldY(eagleCenterXZ.x, eagleCenterXZ.z, exaggeration) + 0.04,
      eagleCenterXZ.z
    );
    penaplataCivicGroup.position.set(
      penaplataXZ.x,
      sampleRenderedTerrainWorldY(penaplataXZ.x, penaplataXZ.z, exaggeration) + 0.04,
      penaplataXZ.z
    );
    monfortGroup.position.set(
      monfortXZ.x,
      sampleRenderedTerrainWorldY(monfortXZ.x, monfortXZ.z, exaggeration) + 0.04,
      monfortXZ.z
    );
    tagumFlyoverGroup.position.set(
      tagumFlyoverXZ.x,
      sampleRenderedTerrainWorldY(tagumFlyoverXZ.x, tagumFlyoverXZ.z, exaggeration) + 0.04,
      tagumFlyoverXZ.z
    );
    ddnCapitolGroup.position.set(
      ddnCapitolXZ.x,
      sampleRenderedTerrainWorldY(ddnCapitolXZ.x, ddnCapitolXZ.z, exaggeration) + 0.04,
      ddnCapitolXZ.z
    );
    panaboHallGroup.position.set(
      panaboHallXZ.x,
      sampleRenderedTerrainWorldY(panaboHallXZ.x, panaboHallXZ.z, exaggeration) + 0.04,
      panaboHallXZ.z
    );
  };
  placeHeroLandmarks(initialExaggeration);
  if (!isSoftwareGl) {
    heroGroup.traverse((child) => {
      if (child instanceof THREE.Mesh) {
        const mat = Array.isArray(child.material) ? child.material[0] : child.material;
        if (mat && (!mat.transparent || mat.opacity >= 0.65) && mat.depthWrite !== false) {
          child.castShadow = true;
          child.receiveShadow = true;
        }
      }
    });
    enableCsmCascadeLayers(heroGroup, { mid: true, far: true });
  }
  root.add(heroGroup);

  // =========================================================================
  // 6. PHYSICAL GROUNDED 3D STREETLAMPS & REAL-CORRIDOR NIGHT ROAD TRAFFIC
  // =========================================================================
  const poleGeo = track(new THREE.CylinderGeometry(0.055, 0.085, 1.45, 6));
  poleGeo.translate(0, 0.725, 0);
  const armGeo = track(new THREE.BoxGeometry(0.08, 0.08, 0.65));
  armGeo.translate(0, 1.42, 0.25);
  const bulbGeo = track(new THREE.BoxGeometry(0.26, 0.14, 0.38));
  bulbGeo.translate(0, 1.38, 0.48);

  const poleMat = track(
    new THREE.MeshStandardMaterial({ color: 0x3b424c, roughness: 0.55, metalness: 0.7 })
  );
  const streetBulbMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xfff0cc,
      emissive: new THREE.Color(0xffbb52),
      emissiveIntensity: 0,
      roughness: 0.2,
    })
  );

  const lampCap = Math.max(1, roadBuild.streetLampPositions.length);
  const lampPolesInst = new THREE.InstancedMesh(poleGeo, poleMat, lampCap);
  const lampArmsInst = new THREE.InstancedMesh(armGeo, poleMat, lampCap);
  const lampBulbsInst = new THREE.InstancedMesh(bulbGeo, streetBulbMat, lampCap);

  const placeStreetLamps = (
    lamps: Array<{ x: number; y: number; z: number; rotY: number; isCoastal: boolean }>
  ) => {
    const count = Math.min(lamps.length, lampCap);
    for (let i = 0; i < count; i++) {
      const l = lamps[i];
      dummy.position.set(l.x, l.y, l.z);
      dummy.rotation.set(0, l.rotY, 0);
      dummy.scale.setScalar(l.isCoastal ? 1.15 : 1.0);
      dummy.updateMatrix();
      lampPolesInst.setMatrixAt(i, dummy.matrix);
      lampArmsInst.setMatrixAt(i, dummy.matrix);
      lampBulbsInst.setMatrixAt(i, dummy.matrix);
    }
    lampPolesInst.count = count;
    lampArmsInst.count = count;
    lampBulbsInst.count = count;
    lampPolesInst.instanceMatrix.needsUpdate = true;
    lampArmsInst.instanceMatrix.needsUpdate = true;
    lampBulbsInst.instanceMatrix.needsUpdate = true;
    lampPolesInst.computeBoundingSphere();
    lampArmsInst.computeBoundingSphere();
    lampBulbsInst.computeBoundingSphere();
  };
  placeStreetLamps(roadBuild.streetLampPositions);
  root.add(lampPolesInst, lampArmsInst, lampBulbsInst);

  // Hero Waterfronts, Port Cranes/Containers/Ferries, SM Lanang & Azuela Cove, Samal & Banana Beach Resorts,
  // Tagum's New City Hall & Christ the King Cathedral / Giant Rosary, and Night Streetlamp & Harbor Light Pools
  const heroWaterfronts = createHeroWaterfrontsAndLandmarks({
    isSoftwareGl,
    maxAnisotropy: atlas.glassTower.map.anisotropy,
    initialExaggeration,
    streetLampPositions: roadBuild.streetLampPositions,
  });
  if (!isSoftwareGl) {
    enableCsmCascadeLayers(heroWaterfronts.group, { mid: true, far: true });
    enableCsmCascadeLayers(heroWaterfronts.marineGroup, { mid: true, far: false });
  }
  root.add(
    heroWaterfronts.group,
    heroWaterfronts.marineGroup,
    heroWaterfronts.streetLampPoolsInst
  );

  // 24/7 Authentic 3D Davao & Samal Road Traffic (Jeepneys, Sidecar Tricycles, Modern Pickups, SUVs & Sedans/Taxis)
  const davaoTraffic = createDavaoTrafficSystem({
    allRoads,
    sidcCorridors: sidcBridge.trafficCorridors,
    sampleSidcDeckY: sidcBridge.sampleDeckTrafficY,
    isSoftwareGl,
  });
  root.add(davaoTraffic.group);

  // =========================================================================
  // 7. BLOCK-BY-BLOCK AERIAL-GRADE MULTI-SPECIES TROPICAL VEGETATION
  //    (2D Building/Road Occupancy Grid -> Zero Overlap + Every City Block,
  //     Samal Island Beach/Jungle & Malagos Orchard/Rainforest Populated!)
  // =========================================================================
  const OCC_MIN_X = -2360;
  const OCC_MAX_X = 3050;
  const OCC_MIN_Z = -4850;
  const OCC_MAX_Z = 2010;
  const OCC_CELL = 2.2; // 22m parcel occupancy grid spanning Davao, Samal, Malagos, Panabo & Tagum City
  const OCC_W = Math.ceil((OCC_MAX_X - OCC_MIN_X) / OCC_CELL);
  const OCC_H = Math.ceil((OCC_MAX_Z - OCC_MIN_Z) / OCC_CELL);
  // Bits: 1 = building, 2 = road, 4 = placed tree crown spacing, 8 = built-block neighborhood
  const occGrid = new Uint8Array(OCC_W * OCC_H);

  const toGridX = (wx: number) => Math.floor((wx - OCC_MIN_X) / OCC_CELL);
  const toGridZ = (wz: number) => Math.floor((wz - OCC_MIN_Z) / OCC_CELL);

  // Spatial index of curbside shrub/tree seeds so exact sub-meter building wall clearance can be tested in O(1)
  const shrubCount = roadBuild.roadsideShrubSeeds.length;
  // Bits: 1 = overlaps building wall/eave (<1.8m, block shrub), 2 = within 4.2m of building wall (block tall tree crown)
  const shrubBuildingFlags = new Uint8Array(shrubCount);
  const shrubCellHead = new Int32Array(OCC_W * OCC_H).fill(-1);
  const shrubCellNext = new Int32Array(shrubCount).fill(-1);
  for (let si = 0; si < shrubCount; si++) {
    const seed = roadBuild.roadsideShrubSeeds[si];
    const gx = toGridX(seed.x);
    const gz = toGridZ(seed.z);
    if (gx >= 0 && gx < OCC_W && gz >= 0 && gz < OCC_H) {
      const cell = gz * OCC_W + gx;
      shrubCellNext[si] = shrubCellHead[cell];
      shrubCellHead[cell] = si;
    }
  }

  // 7.1 Mark all real + infill building footprints + 2-cell (33m) courtyard neighborhood halo
  for (let bi = 0; bi < allBuildings.length; bi++) {
    const ring = allBuildings[bi].p;
    let bMinX = Infinity,
      bMaxX = -Infinity,
      bMinZ = Infinity,
      bMaxZ = -Infinity;
    for (let i = 0; i < ring.length; i++) {
      const [rx, rz] = ring[i];
      if (rx < bMinX) bMinX = rx;
      if (rx > bMaxX) bMaxX = rx;
      if (rz < bMinZ) bMinZ = rz;
      if (rz > bMaxZ) bMaxZ = rz;
    }
    const gx0 = Math.max(0, toGridX(bMinX - 0.08));
    const gx1 = Math.min(OCC_W - 1, toGridX(bMaxX + 0.08));
    const gz0 = Math.max(0, toGridZ(bMinZ - 0.08));
    const gz1 = Math.min(OCC_H - 1, toGridZ(bMaxZ + 0.08));
    for (let gz = gz0; gz <= gz1; gz++) {
      const rowOff = gz * OCC_W;
      for (let gx = gx0; gx <= gx1; gx++) {
        occGrid[rowOff + gx] |= 1;
      }
    }

    // Exact sub-meter curbside shrub & street-tree wall clearance check
    const sgx0 = Math.max(0, toGridX(bMinX - 0.45));
    const sgx1 = Math.min(OCC_W - 1, toGridX(bMaxX + 0.45));
    const sgz0 = Math.max(0, toGridZ(bMinZ - 0.45));
    const sgz1 = Math.min(OCC_H - 1, toGridZ(bMaxZ + 0.45));
    for (let gz = sgz0; gz <= sgz1; gz++) {
      const rowOff = gz * OCC_W;
      for (let gx = sgx0; gx <= sgx1; gx++) {
        let si = shrubCellHead[rowOff + gx];
        while (si !== -1) {
          if ((shrubBuildingFlags[si] & 3) !== 3) {
            const sx = roadBuild.roadsideShrubSeeds[si].x;
            const sz = roadBuild.roadsideShrubSeeds[si].z;
            if (
              sx >= bMinX - 0.44 &&
              sx <= bMaxX + 0.44 &&
              sz >= bMinZ - 0.44 &&
              sz <= bMaxZ + 0.44
            ) {
              // Exact distance + point-in-polygon check against footprint ring
              let inside = false;
              let minEdgeSq = Infinity;
              for (let k = 0, j = ring.length - 1; k < ring.length; j = k++) {
                const xk = ring[k][0], zk = ring[k][1];
                const xj = ring[j][0], zj = ring[j][1];
                if (zk > sz !== zj > sz && sx < ((xj - xk) * (sz - zk)) / (zj - zk + 1e-9) + xk) {
                  inside = !inside;
                }
                const ex = xk - xj, ez = zk - zj;
                const el2 = ex * ex + ez * ez || 1e-8;
                const t = Math.max(0, Math.min(1, ((sx - xj) * ex + (sz - zj) * ez) / el2));
                const dx = sx - (xj + t * ex);
                const dz = sz - (zj + t * ez);
                const dSq = dx * dx + dz * dz;
                if (dSq < minEdgeSq) minEdgeSq = dSq;
              }
              if (inside || minEdgeSq < 0.2 * 0.2) {
                shrubBuildingFlags[si] |= 3;
              } else if (minEdgeSq < 0.44 * 0.44) {
                shrubBuildingFlags[si] |= 2;
              }
            }
          }
          si = shrubCellNext[si];
        }
      }
    }

    // Mark surrounding block courtyard / street-setback halo (Bit 8)
    const hx0 = Math.max(0, gx0 - 2);
    const hx1 = Math.min(OCC_W - 1, gx1 + 2);
    const hz0 = Math.max(0, gz0 - 2);
    const hz1 = Math.min(OCC_H - 1, gz1 + 2);
    for (let gz = hz0; gz <= hz1; gz++) {
      const rowOff = gz * OCC_W;
      for (let gx = hx0; gx <= hx1; gx++) {
        occGrid[rowOff + gx] |= 8;
      }
    }
  }

  // 7.1b Mark hero waterfront & civic compounds (SM Lanang, Azuela Cove, Tagum City Hall, Tagum Cathedral, Banana Beach, Panabo Wharf)
  const heroExclusionBoxes: Array<{ cx: number; cz: number; hw: number; hd: number }> = [
    ...heroWaterfronts.diagnostics.landCompoundFootprints.map((fp) => ({
      cx: fp.cx,
      cz: fp.cz,
      hw: Math.max(fp.w, fp.d) * 0.56,
      hd: Math.max(fp.w, fp.d) * 0.56,
    })),
    { cx: 2231.5, cz: -3240.5, hw: 5.8, hd: 4.4 }, // Banana Beach pavilion, pool & shore deck
    { cx: 958.5, cz: -2436.5, hw: 6.5, hd: 6.5 }, // Panabo banana-export quay
  ];
  for (const hb of heroExclusionBoxes) {
    const gx0 = Math.max(0, toGridX(hb.cx - hb.hw));
    const gx1 = Math.min(OCC_W - 1, toGridX(hb.cx + hb.hw));
    const gz0 = Math.max(0, toGridZ(hb.cz - hb.hd));
    const gz1 = Math.min(OCC_H - 1, toGridZ(hb.cz + hb.hd));
    for (let gz = gz0; gz <= gz1; gz++) {
      const rowOff = gz * OCC_W;
      for (let gx = gx0; gx <= gx1; gx++) {
        occGrid[rowOff + gx] |= 1;
        let si = shrubCellHead[rowOff + gx];
        while (si !== -1) {
          shrubBuildingFlags[si] |= 3;
          si = shrubCellNext[si];
        }
      }
    }
  }

  // 7.2 Mark all real + infill road segments so zero trees stand on asphalt
  for (let ri = 0; ri < allRoads.length; ri++) {
    const r = allRoads[ri];
    const pts = r.p;
    const pad = r.t === 'trunk' || r.t === 'coastal' || r.t === 'primary' ? 1 : 0;
    for (let i = 0; i < pts.length - 1; i++) {
      const [x1, z1] = pts[i];
      const [x2, z2] = pts[i + 1];
      const dist = Math.hypot(x2 - x1, z2 - z1);
      const steps = Math.max(1, Math.ceil(dist / (OCC_CELL * 0.65)));
      for (let s = 0; s <= steps; s++) {
        const f = s / steps;
        const gx = toGridX(x1 + (x2 - x1) * f);
        const gz = toGridZ(z1 + (z2 - z1) * f);
        if (gx < 1 || gx >= OCC_W - 1 || gz < 1 || gz >= OCC_H - 1) continue;
        occGrid[gz * OCC_W + gx] |= 2 | 8;
        if (pad > 0) {
          occGrid[gz * OCC_W + gx - 1] |= 2;
          occGrid[gz * OCC_W + gx + 1] |= 2;
          occGrid[(gz - 1) * OCC_W + gx] |= 2;
          occGrid[(gz + 1) * OCC_W + gx] |= 2;
        }
      }
    }
  }

  // Keep entire DVO Airport / PAF Airbase, Sta. Ana Wharf apron, and Port of Babak clear of random trees
  for (let wx = 202; wx <= 504; wx += OCC_CELL) {
    for (let wz = -700; wz <= -446; wz += OCC_CELL) {
      if (!isInsideDvoAerodrome(wx, wz, 2.0)) continue;
      const gx = toGridX(wx);
      const gz = toGridZ(wz);
      if (gx >= 0 && gx < OCC_W && gz >= 0 && gz < OCC_H) {
        occGrid[gz * OCC_W + gx] |= 1;
      }
    }
  }
  for (let wx = 151.5; wx <= 168.0; wx += 0.8) {
    for (let wz = -102.0; wz <= -28.0; wz += 0.8) {
      const gx = toGridX(wx);
      const gz = toGridZ(wz);
      if (gx >= 0 && gx < OCC_W && gz >= 0 && gz < OCC_H) {
        occGrid[gz * OCC_W + gx] |= 1;
      }
    }
  }
  // Keep Magsaysay Durian Market, Monument Plaza, Kadayawan Houses, Amphitheater & Unity Arch clear of random trees
  for (let wx = 130.4; wx <= 152.8; wx += 0.75) {
    for (let wz = -29.6; wz <= -2.6; wz += 0.75) {
      if (!isMagsaysayTreeClearZone(wx, wz)) continue;
      const gx = toGridX(wx);
      const gz = toGridZ(wz);
      if (gx >= 0 && gx < OCC_W && gz >= 0 && gz < OCC_H) {
        occGrid[gz * OCC_W + gx] |= 1;
      }
    }
  }
  // Keep Times Beach Rotunda, Coastal Esplanade, Bogsers Seafood Strip & Roxas Rotunda clear of random trees
  for (let wx = -246.5; wx <= -203.5; wx += 0.8) {
    for (let wz = 312.5; wz <= 340.5; wz += 0.8) {
      if (!isTimesBeachTreeClearZone(wx, wz)) continue;
      const gx = toGridX(wx);
      const gz = toGridZ(wz);
      if (gx >= 0 && gx < OCC_W && gz >= 0 && gz < OCC_H) {
        occGrid[gz * OCC_W + gx] |= 1;
      }
    }
  }
  for (let wx = 52.0; wx <= 64.5; wx += 0.8) {
    for (let wz = 94.5; wz <= 107.5; wz += 0.8) {
      if (!isTimesBeachTreeClearZone(wx, wz)) continue;
      const gx = toGridX(wx);
      const gz = toGridZ(wz);
      if (gx >= 0 && gx < OCC_W && gz >= 0 && gz < OCC_H) {
        occGrid[gz * OCC_W + gx] |= 1;
      }
    }
  }
  for (let wx = babakXZ.x - 22; wx <= babakXZ.x + 2; wx += 0.8) {
    for (let wz = babakXZ.z - 8; wz <= babakXZ.z + 7; wz += 0.8) {
      const gx = toGridX(wx);
      const gz = toGridZ(wz);
      if (gx >= 0 && gx < OCC_W && gz >= 0 && gz < OCC_H) {
        occGrid[gz * OCC_W + gx] |= 1;
      }
    }
  }
  // Keep Sasa Port container quay & Roxas Avenue Night Market promenade clear of random & curbside median trees
  for (let wx = 499.0; wx <= 515.0; wx += 0.8) {
    for (let wz = -486.0; wz <= -466.0; wz += 0.8) {
      const gx = toGridX(wx);
      const gz = toGridZ(wz);
      if (gx >= 0 && gx < OCC_W && gz >= 0 && gz < OCC_H) {
        const cell = gz * OCC_W + gx;
        occGrid[cell] |= 1;
        let si = shrubCellHead[cell];
        while (si !== -1) {
          const seed = roadBuild.roadsideShrubSeeds[si];
          if (seed.x >= 499.5 && seed.x <= 515.0 && seed.z >= -485.8 && seed.z <= -466.0) {
            shrubBuildingFlags[si] |= 3;
          }
          si = shrubCellNext[si];
        }
      }
    }
  }
  {
    const rxAx = -6.95;
    const rxAz = 11.45;
    const rxDx = 40.50 - rxAx;
    const rxDz = 68.80 - rxAz;
    const rxLen = Math.hypot(rxDx, rxDz);
    const rxUx = rxDx / rxLen;
    const rxUz = rxDz / rxLen;
    const rxNx = -rxUz;
    const rxNz = rxUx;
    for (let s = 1.5; s <= 67.5; s += 0.75) {
      for (let d = -1.15; d <= 1.15; d += 0.45) {
        const wx = rxAx + rxUx * s + rxNx * d;
        const wz = rxAz + rxUz * s + rxNz * d;
        const gx = toGridX(wx);
        const gz = toGridZ(wz);
        if (gx >= 0 && gx < OCC_W && gz >= 0 && gz < OCC_H) {
          const cell = gz * OCC_W + gx;
          occGrid[cell] |= 1;
          let si = shrubCellHead[cell];
          while (si !== -1) {
            const seed = roadBuild.roadsideShrubSeeds[si];
            const relX = seed.x - rxAx;
            const relZ = seed.z - rxAz;
            const along = relX * rxUx + relZ * rxUz;
            const lat = relX * rxNx + relZ * rxNz;
            if (along >= 1.5 && along <= 67.5 && Math.abs(lat) <= 1.35) {
              shrubBuildingFlags[si] |= 3;
            }
            si = shrubCellNext[si];
          }
        }
      }
    }
  }
  // Keep Samal–Davao Connector Bridge Limao Roundabout & Y-splitter ramps clear of random trees
  for (let dx = -9.8; dx <= 9.8; dx += 0.85) {
    for (let dz = -9.8; dz <= 9.8; dz += 0.85) {
      const gx = toGridX(SIDC_LIMAO_ROUNDABOUT_XZ.x + dx);
      const gz = toGridZ(SIDC_LIMAO_ROUNDABOUT_XZ.z + dz);
      if (gx >= 0 && gx < OCC_W && gz >= 0 && gz < OCC_H) {
        occGrid[gz * OCC_W + gx] |= 2;
      }
    }
  }
  for (const ramp of SIDC_WESTERN_RAMPS_XZ) {
    for (let i = 0; i < ramp.pts.length - 1; i++) {
      const [x1, z1] = ramp.pts[i];
      const [x2, z2] = ramp.pts[i + 1];
      const steps = Math.max(1, Math.ceil(Math.hypot(x2 - x1, z2 - z1) / 0.9));
      for (let s = 0; s <= steps; s++) {
        const f = s / steps;
        const gx = toGridX(x1 + (x2 - x1) * f);
        const gz = toGridZ(z1 + (z2 - z1) * f);
        if (gx >= 1 && gx < OCC_W - 1 && gz >= 1 && gz < OCC_H - 1) {
          occGrid[gz * OCC_W + gx] |= 2;
        }
      }
    }
  }
  // Keep all resort & hotel swimming pools + sun-decks clear of tree trunks while palms frame the perimeter!
  for (const pool of LANDMARK_SWIMMING_POOLS) {
    const padX = pool.length * 0.5 + (pool.deckMargin ?? 0.24) + 0.45;
    const padZ = pool.width * 0.5 + (pool.deckMargin ?? 0.24) + 0.45;
    const maxR = Math.max(padX, padZ);
    const gx0 = Math.max(0, toGridX(pool.cx - maxR));
    const gx1 = Math.min(OCC_W - 1, toGridX(pool.cx + maxR));
    const gz0 = Math.max(0, toGridZ(pool.cz - maxR));
    const gz1 = Math.min(OCC_H - 1, toGridZ(pool.cz + maxR));
    for (let gz = gz0; gz <= gz1; gz++) {
      const rowOff = gz * OCC_W;
      for (let gx = gx0; gx <= gx1; gx++) {
        occGrid[rowOff + gx] |= 1;
      }
    }
  }

  // 7.3 Regional Natural & Agricultural Landscapes Pass:
  //     (1) Cavendish banana blocks, laterite farm access tracks, packinghouses & coconut windbreaks;
  //     (2) Estuarine mangrove belts, river sandbars & bamboo-lined banks (Davao, Lasang, Tuganay, Madaum & Hijo);
  //     (3) Northern Samal & Talikud Island coralline limestone cliffs & cove sea-stack formations;
  //     (4) Calinan–Malagos–Mt. Apo altitude-graded orchards, montane pine forest & volcanic summit boulders!
  const naturalLandscapes = createNaturalLandscapesSystem({
    occ: {
      occGrid,
      occMinX: OCC_MIN_X,
      occMinZ: OCC_MIN_Z,
      occCell: OCC_CELL,
      occW: OCC_W,
      occH: OCC_H,
    },
    atlas,
    envUniforms: envShaderUniforms,
    initialExaggeration,
    isSoftwareGl,
  });
  if (!isSoftwareGl) {
    enableCsmCascadeLayers(naturalLandscapes.group, { mid: true, far: false });
  }
  root.add(naturalLandscapes.group);

  const treesBySpecies: Record<FloraSpecies, TreePlacement[]> = {
    rain: [],
    palm: [],
    orchard: [],
    emergent: [],
  };

  for (const cp of naturalLandscapes.plan.coconutWindbreaks) {
    treesBySpecies.palm.push(cp);
  }
  for (const fo of naturalLandscapes.plan.foothillOrchards) {
    treesBySpecies.orchard.push({
      x: fo.x,
      z: fo.z,
      scale: fo.scale,
      rotY: fo.rotY,
      tint: fo.tint,
    });
  }

  const treeRand = makeSeededRand(61239);
  const rainTints = [0x458b3d, 0x529b45, 0x3b7d35, 0x5da54c, 0x4a9140];
  const palmTints = [0x4e993f, 0x5ba646, 0x438a37, 0x67b04e];
  const orchardTints = [0x438738, 0x509641, 0x3a7931, 0x5ba048];
  const emergentTints = [0x367733, 0x41863c, 0x2e6a2c, 0x4c9344];

  const tryPlaceTree = (
    wx: number,
    wz: number,
    species: FloraSpecies,
    scale: number,
    tint: number,
    allowBeach = false
  ): boolean => {
    const gx = toGridX(wx);
    const gz = toGridZ(wz);
    if (gx < 1 || gx >= OCC_W - 1 || gz < 1 || gz >= OCC_H - 1) return false;
    const cellIdx = gz * OCC_W + gx;
    if ((occGrid[cellIdx] & 7) !== 0) return false;
    if (isInsideAnyRiverWater(wx, wz, 0.85) || isInsideDvoAerodrome(wx, wz, 2.2)) return false;
    const shore = sampleCoastalSignedDistance(wx, wz);
    if (shore < (allowBeach ? 0.55 : 1.15)) return false;
    const elev = sampleTerrainHeightMeters(wx, wz, 1.0);
    if (elev < (allowBeach ? 0.6 : 1.4)) return false;
    // Strict altitude biome discipline: no lowland coconut palms above 360m, and hand off cleanly to montane pines above 780m
    if (species === 'palm' && elev > 360) return false;
    if ((species === 'rain' || species === 'orchard') && elev > 780) return false;
    if (species === 'emergent' && elev > 1050) return false;
    // Keep Zone 6 Villarica open green meadows clear except scattered hedgerow trees
    if (Math.hypot(wx - 836, wz + 672) < 25 && treeRand() > 0.14) return false;

    for (let dz = -1; dz <= 1; dz++) {
      const rOff = (gz + dz) * OCC_W;
      for (let dx = -1; dx <= 1; dx++) {
        occGrid[rOff + gx + dx] |= 4;
      }
    }
    treesBySpecies[species].push({
      x: wx,
      z: wz,
      scale,
      rotY: treeRand() * Math.PI * 2,
      tint,
    });
    return true;
  };

  // Layer A: All real OSM Park, Forest, Orchard, Beach & Tree-Row Trees
  for (const pt of parksData.parkTrees) {
    tryPlaceTree(
      pt.x,
      pt.z,
      pt.species,
      pt.scale * 0.94,
      pt.tint,
      pt.species === 'palm'
    );
  }

  // Layer B: Coconut & Royal Palms lining Davao City Coastal Road Esplanade
  for (let i = 0; i < roadBuild.coastalPierPositions.length; i++) {
    const [px, , pz, rotY] = roadBuild.coastalPierPositions[i];
    const sideX = Math.cos(rotY) * 2.1;
    const sideZ = -Math.sin(rotY) * 2.1;
    tryPlaceTree(
      px + sideX,
      pz + sideZ,
      'palm',
      0.76 + treeRand() * 0.26,
      palmTints[Math.floor(treeRand() * palmTints.length)],
      true
    );
  }

  // Layer B2: Curated Coconut Palm Gardens around Waterfront Insular Hotel Davao & Beachfront Resort Pools
  for (const pool of LANDMARK_SWIMMING_POOLS) {
    if (pool.deckLift && pool.deckLift > 0.3) continue; // Skip elevated rooftop/podium pools
    const ringCount = pool.id === 'pool-waterfront-main' ? 12 : 6;
    const rBase = Math.max(pool.length, pool.width) * 0.5 + (pool.deckMargin ?? 0.36) + 1.35;
    for (let k = 0; k < ringCount; k++) {
      const a = (k / ringCount) * Math.PI * 2 + 0.28;
      const px = pool.cx + Math.cos(a) * (rBase + (treeRand() - 0.5) * 0.8);
      const pz = pool.cz + Math.sin(a) * (rBase * 0.88 + (treeRand() - 0.5) * 0.8);
      tryPlaceTree(
        px,
        pz,
        'palm',
        0.78 + treeRand() * 0.24,
        palmTints[Math.floor(treeRand() * palmTints.length)],
        true
      );
    }
  }
  // Waterfront Insular Hotel Davao signature beachfront & palm-court grove framing exact OSM pool (423.73, -369.40)
  const insularPalmSpots: Array<[number, number]> = [
    [420.2, -366.8], [420.6, -369.2], [421.4, -371.8], [426.4, -367.0],
    [427.2, -369.4], [426.6, -371.8], [424.8, -373.4], [429.4, -369.8],
    [430.5, -368.0], [425.2, -360.8], [421.2, -361.8], [418.2, -370.2],
  ];
  for (const [ipx, ipz] of insularPalmSpots) {
    tryPlaceTree(
      ipx,
      ipz,
      'palm',
      0.82 + treeRand() * 0.22,
      palmTints[Math.floor(treeRand() * palmTints.length)],
      true
    );
  }
  // Landscaped coconut palms inside the SIDC Limao Roundabout central island on Samal Circumferential Rd
  for (let k = 0; k < 4; k++) {
    const a = (k / 4) * Math.PI * 2 + 0.4;
    treesBySpecies.palm.push({
      x: SIDC_LIMAO_ROUNDABOUT_XZ.x + Math.cos(a) * 0.72,
      z: SIDC_LIMAO_ROUNDABOUT_XZ.z + Math.sin(a) * 0.72,
      scale: 0.72,
      rotY: a,
      tint: palmTints[k % palmTints.length],
    });
  }

  // Layer C: BLOCK-BY-BLOCK URBAN & BARANGAY VEGETATION PASS (16.5m Parcel Precision)
  for (let gz = 2; gz < OCC_H - 2; gz++) {
    const rowOff = gz * OCC_W;
    const wz = OCC_MIN_Z + (gz + 0.5) * OCC_CELL;
    for (let gx = 2; gx < OCC_W - 2; gx++) {
      const flags = occGrid[rowOff + gx];
      if ((flags & 8) === 0 || (flags & 7) !== 0) continue;

      const wx = OCC_MIN_X + (gx + 0.5) * OCC_CELL;
      const inDenseDowntown = wx > -340 && wx < 420 && wz > -480 && wz < 340;
      const onSamal = samalIslandMask(wx, wz) > -15;
      const inMalagosCalinan = wx < -1150 && wz < -700;

      const prob = inMalagosCalinan
        ? 0.36
        : onSamal
        ? 0.44
        : inDenseDowntown
        ? 0.28
        : 0.3;
      if (treeRand() > prob) continue;

      const jx = wx + (treeRand() - 0.5) * 0.65;
      const jz = wz + (treeRand() - 0.5) * 0.65;
      const elev = sampleTerrainHeightMeters(jx, jz, 1.0);
      if (elev < 1.3) continue;

      const r = treeRand();
      let species: FloraSpecies = 'rain';
      let scale = 0.78 + treeRand() * 0.24;
      let tint = rainTints[Math.floor(treeRand() * rainTints.length)];

      if (onSamal) {
        if (r < 0.56) {
          species = 'palm';
          scale = 0.8 + treeRand() * 0.32;
          tint = palmTints[Math.floor(treeRand() * palmTints.length)];
        } else if (r < 0.8) {
          species = 'rain';
          scale = 0.78 + treeRand() * 0.26;
          tint = rainTints[Math.floor(treeRand() * rainTints.length)];
        } else {
          species = 'orchard';
          scale = 0.78 + treeRand() * 0.26;
          tint = orchardTints[Math.floor(treeRand() * orchardTints.length)];
        }
      } else if (inMalagosCalinan) {
        if (r < 0.54) {
          species = 'orchard';
          scale = 0.78 + treeRand() * 0.28;
          tint = orchardTints[Math.floor(treeRand() * orchardTints.length)];
        } else if (elev > 320 && r > 0.76) {
          species = 'emergent';
          scale = 0.82 + treeRand() * 0.3;
          tint = emergentTints[Math.floor(treeRand() * emergentTints.length)];
        }
      } else {
        const nearCoast = sampleCoastalSignedDistance(jx, jz) < 62;
        if (nearCoast && r < 0.64) {
          species = 'palm';
          scale = 0.8 + treeRand() * 0.3;
          tint = palmTints[Math.floor(treeRand() * palmTints.length)];
        } else if (r < 0.38) {
          species = 'palm';
          scale = 0.78 + treeRand() * 0.28;
          tint = palmTints[Math.floor(treeRand() * palmTints.length)];
        } else if (r < 0.72) {
          species = 'orchard';
          scale = 0.76 + treeRand() * 0.26;
          tint = orchardTints[Math.floor(treeRand() * orchardTints.length)];
        }
      }

      tryPlaceTree(jx, jz, species, scale, tint, onSamal && elev < 8);
    }
  }

  // Layer D: SAMAL ISLAND (INCLUDING NORTHERN SAMAL), TALIKUD & MAINLAND COASTAL GROVES + HILLSIDE CANOPY
  for (let sz = -1382; sz <= 1960; sz += 3.6) {
    const westShoreX = samalWestCoastX(sz);
    for (let band = 0; band < 2; band++) {
      const tx = westShoreX + 1.4 + band * 3.0 + treeRand() * 1.8;
      const tz = sz + (treeRand() - 0.5) * 2.4;
      if (samalIslandMask(tx, tz) > 1.2) {
        const isPalm = band === 0 || treeRand() < 0.62;
        tryPlaceTree(
          tx,
          tz,
          isPalm ? 'palm' : 'rain',
          0.76 + treeRand() * 0.34,
          isPalm
            ? palmTints[Math.floor(treeRand() * palmTints.length)]
            : rainTints[Math.floor(treeRand() * rainTints.length)],
          true
        );
      }
    }
    const eastShoreX = samalEastCoastX(sz);
    const ex = eastShoreX - 2.2 - treeRand() * 4.5;
    const ez = sz + (treeRand() - 0.5) * 3.0;
    if (samalIslandMask(ex, ez) > 1.5) {
      tryPlaceTree(
        ex,
        ez,
        'palm',
        0.74 + treeRand() * 0.32,
        palmTints[Math.floor(treeRand() * palmTints.length)],
        true
      );
    }
  }
  // D1b. Talikud & Malipano Islands coral cove palm fringe
  for (let a = 0; a < 110; a++) {
    const ang = (a / 110) * Math.PI * 2;
    const tx = 885 + Math.cos(ang) * (155 + (treeRand() - 0.5) * 22);
    const tz = 1455 + Math.sin(ang) * (205 + (treeRand() - 0.5) * 24);
    if (samalIslandMask(tx, tz) > 1.5) {
      tryPlaceTree(
        tx,
        tz,
        'palm',
        0.76 + treeRand() * 0.3,
        palmTints[Math.floor(treeRand() * palmTints.length)],
        true
      );
    }
  }
  for (let a = 0; a < 28; a++) {
    const ang = (a / 28) * Math.PI * 2;
    const mx = 1168 + Math.cos(ang) * (18 + treeRand() * 10);
    const mz = 712 + Math.sin(ang) * (26 + treeRand() * 12);
    if (samalIslandMask(mx, mz) > 1.2) {
      tryPlaceTree(
        mx,
        mz,
        a % 2 === 0 ? 'palm' : 'rain',
        0.74 + treeRand() * 0.28,
        palmTints[Math.floor(treeRand() * palmTints.length)],
        true
      );
    }
  }
  // D1c. Davao Mainland South Coastline Palm & Talisay Fringe (Talomo -> Bago Aplaya -> Dumoy -> Toril)
  for (let mz = 180; mz <= 1220; mz += 4.5) {
    const mShoreX = davaoMainlandCoastX(mz);
    for (let band = 0; band < 2; band++) {
      const tx = mShoreX - 1.6 - band * 3.6 - treeRand() * 2.2;
      const tz = mz + (treeRand() - 0.5) * 2.8;
      const isPalm = band === 0 || treeRand() < 0.55;
      tryPlaceTree(
        tx,
        tz,
        isPalm ? 'palm' : 'rain',
        0.74 + treeRand() * 0.3,
        isPalm
          ? palmTints[Math.floor(treeRand() * palmTints.length)]
          : rainTints[Math.floor(treeRand() * rainTints.length)],
        true
      );
    }
  }
  // D2. Lush Samal (including San Agustin / Camudmud / Tagpopongan North Hills), Malipano & Talikud interior tropical forest
  for (let i = 0; i < 5200; i++) {
    const tx = 556 + treeRand() * 1490;
    const tz = -1382 + treeRand() * 3360;
    const mask = samalIslandMask(tx, tz);
    if (mask < 3) continue;
    const elev = sampleTerrainHeightMeters(tx, tz, 1.0);
    if (elev < 1.5) continue;

    const r = treeRand();
    if (elev < 22 || r < 0.52) {
      tryPlaceTree(
        tx,
        tz,
        'palm',
        0.8 + treeRand() * 0.32,
        palmTints[Math.floor(treeRand() * palmTints.length)],
        true
      );
    } else if (elev > 58 && r > 0.62) {
      tryPlaceTree(
        tx,
        tz,
        'emergent',
        0.8 + treeRand() * 0.3,
        emergentTints[Math.floor(treeRand() * emergentTints.length)]
      );
    } else if (r < 0.76) {
      tryPlaceTree(
        tx,
        tz,
        'rain',
        0.78 + treeRand() * 0.26,
        rainTints[Math.floor(treeRand() * rainTints.length)]
      );
    } else {
      tryPlaceTree(
        tx,
        tz,
        'orchard',
        0.78 + treeRand() * 0.26,
        orchardTints[Math.floor(treeRand() * orchardTints.length)]
      );
    }
  }

  // Layer E: MALAGOS, EAGLE SANCTUARY, CALINAN & SOUTH DAVAO FOOTHILLS
  for (let i = 0; i < 1650; i++) {
    const focusEagle = i < 950;
    const cx = focusEagle ? eagleCenterXZ.x : malagosResortXZ.x;
    const cz = focusEagle ? eagleCenterXZ.z : malagosResortXZ.z;
    const rad = (focusEagle ? 16 : 12) + Math.pow(treeRand(), 0.68) * (focusEagle ? 230 : 185);
    const ang = treeRand() * Math.PI * 2;
    const tx = cx + Math.cos(ang) * rad;
    const tz = cz + Math.sin(ang) * rad;

    if (Math.hypot(tx - malagosResortXZ.x, tz - malagosResortXZ.z) < 11) continue;
    if (Math.hypot(tx - eagleCenterXZ.x, tz - eagleCenterXZ.z) < 10) continue;

    const r = treeRand();
    if (focusEagle && r < 0.62) {
      tryPlaceTree(
        tx,
        tz,
        'emergent',
        0.8 + treeRand() * 0.38,
        emergentTints[Math.floor(treeRand() * emergentTints.length)]
      );
    } else if (r < 0.55) {
      tryPlaceTree(
        tx,
        tz,
        'orchard',
        0.76 + treeRand() * 0.3,
        orchardTints[Math.floor(treeRand() * orchardTints.length)]
      );
    } else {
      tryPlaceTree(
        tx,
        tz,
        'rain',
        0.78 + treeRand() * 0.34,
        rainTints[Math.floor(treeRand() * rainTints.length)]
      );
    }
  }

  for (let i = 0; i < 2450; i++) {
    const regionRoll = i / 2450;
    const tx =
      regionRoll < 0.48
        ? -2280 + treeRand() * 1450
        : regionRoll < 0.78
        ? -1320 + treeRand() * 1080
        : -680 + treeRand() * 1120;
    const tz =
      regionRoll < 0.48
        ? -1540 + treeRand() * 980
        : regionRoll < 0.78
        ? 220 + treeRand() * 1020
        : -780 + treeRand() * 1240;
    const elev = sampleTerrainHeightMeters(tx, tz, 1.0);
    if (elev < 2.0 || elev > 620) continue;

    const inNorthCorridor = regionRoll < 0.48;
    const snappedX = inNorthCorridor ? Math.round(tx / 3.4) * 3.4 + (treeRand() - 0.5) * 0.5 : tx;
    const snappedZ = inNorthCorridor ? Math.round(tz / 3.4) * 3.4 + (treeRand() - 0.5) * 0.5 : tz;

    const r = treeRand();
    if (inNorthCorridor && r < 0.64) {
      tryPlaceTree(
        snappedX,
        snappedZ,
        'orchard',
        0.76 + treeRand() * 0.3,
        orchardTints[Math.floor(treeRand() * orchardTints.length)]
      );
    } else if (elev > 260 && r > 0.6) {
      tryPlaceTree(
        snappedX,
        snappedZ,
        'emergent',
        0.8 + treeRand() * 0.36,
        emergentTints[Math.floor(treeRand() * emergentTints.length)]
      );
    } else {
      tryPlaceTree(
        snappedX,
        snappedZ,
        'rain',
        0.76 + treeRand() * 0.32,
        rainTints[Math.floor(treeRand() * rainTints.length)]
      );
    }
  }

  // 7.8 Northern Davao–Panabo–Carmen–Madaum–Tagum Corridor Flora:
  //     Signature Royal Palms along Tagum National Highway ("Palm City of the South") & Hijo Bay,
  //     plus structured banana/coconut plantations across Panabo ("Banana Capital") & Carmen!
  for (let i = 0; i < 4200; i++) {
    const band = i / 4200;
    let tx: number;
    let tz: number;
    if (band < 0.24) {
      // Tagum Royal Palm Highway & Civic Core avenues
      const u = treeRand();
      tz = -4580 + u * 860;
      const hwyX = 2135 - ((tz + 4150) / 900) * 620;
      const side = treeRand() < 0.5 ? -1 : 1;
      tx = hwyX + side * (1.8 + treeRand() * 14.0);
    } else if (band < 0.58) {
      // Panabo, Carmen & Sto. Tomas banana/coconut agricultural plains
      tz = -3650 + treeRand() * 2150;
      tx = -420 + treeRand() * 1950;
    } else if (band < 0.82) {
      // Madaum, Banana Beach & Hijo Bay coastal coconut belt
      tz = -3950 + treeRand() * 1250;
      tx = 1450 + treeRand() * 1350;
    } else {
      // Tagum & Magugpo residential neighborhoods & Libuganon riverbanks
      tz = -4720 + treeRand() * 980;
      tx = 1550 + treeRand() * 1250;
    }

    const elev = sampleTerrainHeightMeters(tx, tz, 1.0);
    if (elev < 1.2 || elev > 420) continue;
    const shore = sampleCoastalSignedDistance(tx, tz);
    if (shore < 0.7) continue;

    const r = treeRand();
    if (band < 0.24 || shore < 8.5 || (band >= 0.82 && r < 0.42)) {
      tryPlaceTree(
        tx,
        tz,
        'palm',
        0.82 + treeRand() * 0.34,
        palmTints[Math.floor(treeRand() * palmTints.length)],
        shore < 3.5
      );
    } else if (band < 0.72 && r < 0.68) {
      const snappedX = Math.round(tx / 3.6) * 3.6 + (treeRand() - 0.5) * 0.45;
      const snappedZ = Math.round(tz / 3.6) * 3.6 + (treeRand() - 0.5) * 0.45;
      tryPlaceTree(
        snappedX,
        snappedZ,
        'orchard',
        0.74 + treeRand() * 0.28,
        orchardTints[Math.floor(treeRand() * orchardTints.length)]
      );
    } else {
      tryPlaceTree(
        tx,
        tz,
        'rain',
        0.76 + treeRand() * 0.34,
        rainTints[Math.floor(treeRand() * rainTints.length)]
      );
    }
  }

  // 7.9 Roadside Tropical Boulevard Palms, Shade Trees & Flowering Hedges (Bougainvillea / Hibiscus)
  //     Uses exact sub-meter polygon wall-clearance flags (shrubBuildingFlags) so urban streets across
  //     Davao, Samal, Panabo & Tagum stay lush without touching walls or sidewalks!
  const filteredShrubsBySector: RoadsideShrubSeed[][] = Array.from(
    { length: REGIONAL_SECTOR_COUNT },
    () => []
  );
  for (let i = 0; i < roadBuild.roadsideShrubSeeds.length; i++) {
    if ((shrubBuildingFlags[i] & 1) !== 0) continue;
    const s = roadBuild.roadsideShrubSeeds[i];
    const gx = toGridX(s.x);
    const gz = toGridZ(s.z);
    if (gx < 1 || gx >= OCC_W - 1 || gz < 1 || gz >= OCC_H - 1) continue;
    const cellIdx = gz * OCC_W + gx;
    const flags = occGrid[cellIdx];
    if (isInsideAnyRiverWater(s.x, s.z, 0.65) || isInsideDvoAerodrome(s.x, s.z, 1.8)) continue;
    if (isMagsaysayTreeClearZone(s.x, s.z) || isTimesBeachTreeClearZone(s.x, s.z)) continue;
    const shore = sampleCoastalSignedDistance(s.x, s.z);
    if (shore < 0.5) continue;
    const elev = sampleTerrainHeightMeters(s.x, s.z, 1.0);
    if (elev < 0.9) continue;

    // Curbside planting spots with >=4.4m wall clearance also anchor boulevard palms & tropical shade trees!
    if (i % 2 === 0 && (shrubBuildingFlags[i] & 2) === 0 && (flags & 4) === 0) {
      const onSamalOrTagum = samalIslandMask(s.x, s.z) > -8 || s.z <= -3650 || shore < 42;
      const usePalm = onSamalOrTagum ? treeRand() < 0.78 : treeRand() < 0.62;
      const species: FloraSpecies = usePalm ? 'palm' : 'rain';
      const scale = usePalm ? 0.78 + treeRand() * 0.28 : 0.74 + treeRand() * 0.22;
      const tint = usePalm
        ? palmTints[Math.floor(treeRand() * palmTints.length)]
        : rainTints[Math.floor(treeRand() * rainTints.length)];
      for (let dz = -1; dz <= 1; dz++) {
        const rOff = (gz + dz) * OCC_W;
        for (let dx = -1; dx <= 1; dx++) {
          occGrid[rOff + gx + dx] |= 4;
        }
      }
      treesBySpecies[species].push({
        x: s.x,
        z: s.z,
        scale,
        rotY: treeRand() * Math.PI * 2,
        tint,
      });
    }

    filteredShrubsBySector[getRegionalSectorIndex(s.x, s.z)].push(s);
  }

  const botanicalTex = createBotanicalTextures(atlas.glassTower.map.anisotropy);
  track(botanicalTex.foliageMap);
  track(botanicalTex.foliageBump);
  track(botanicalTex.hardwoodBarkMap);
  track(botanicalTex.hardwoodBarkBump);
  track(botanicalTex.palmBarkMap);
  track(botanicalTex.palmBarkBump);

  const shrubGeo = track(createTropicalRoadsideShrubGeometry());
  const shrubMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: botanicalTex.foliageMap,
      bumpMap: botanicalTex.foliageBump,
      bumpScale: 0.05,
      alphaTest: 0.38,
      side: THREE.DoubleSide,
      roughness: 0.8,
      metalness: 0.02,
    })
  );
  injectCloudShadowOnMaterial(shrubMat, 'shrub');

  const shrubBatches: Array<{
    mesh: THREE.InstancedMesh;
    list: RoadsideShrubSeed[];
  }> = [];
  for (let s = 0; s < REGIONAL_SECTOR_COUNT; s++) {
    const list = filteredShrubsBySector[s];
    if (list.length === 0) continue;
    const mesh = new THREE.InstancedMesh(shrubGeo, shrubMat, list.length);
    mesh.castShadow = false;
    mesh.receiveShadow = !isSoftwareGl;
    root.add(mesh);
    shrubBatches.push({ mesh, list });
  }

  const rainGeos = createRealisticRainTreeGeometries();
  track(rainGeos.trunkGeo);
  track(rainGeos.canopyGeo);
  const palmGeos = createRealisticPalmTreeGeometries();
  track(palmGeos.trunkGeo);
  track(palmGeos.frondsGeo);
  const orchardGeos = createOrchardUnderstoryGeometries();
  track(orchardGeos.trunkGeo);
  track(orchardGeos.canopyGeo);
  const emergentGeos = createHighlandEmergentTreeGeometries();
  track(emergentGeos.trunkGeo);
  track(emergentGeos.canopyGeo);

  const barkMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x9b8269,
      map: botanicalTex.hardwoodBarkMap,
      bumpMap: botanicalTex.hardwoodBarkBump,
      bumpScale: 0.08,
      roughness: 0.92,
      metalness: 0.02,
    })
  );
  injectCloudShadowOnMaterial(barkMat, 'hardwood-bark');

  const palmBarkMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xb2a38f,
      map: botanicalTex.palmBarkMap,
      bumpMap: botanicalTex.palmBarkBump,
      bumpScale: 0.09,
      roughness: 0.9,
      metalness: 0.02,
    })
  );
  injectCloudShadowOnMaterial(palmBarkMat, 'palm-bark');

  const foliageMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: botanicalTex.foliageMap,
      bumpMap: botanicalTex.foliageBump,
      bumpScale: 0.06,
      alphaTest: 0.38,
      side: THREE.DoubleSide,
      roughness: 0.78,
      metalness: 0.01,
    })
  );
  injectCloudShadowOnMaterial(foliageMat, 'tree-foliage');

  const treeShadowTex = track(createTreeContactShadowTexture());
  const treeShadowGeo = track(new THREE.CircleGeometry(1.0, 10));
  treeShadowGeo.rotateX(-Math.PI / 2);
  const treeShadowMat = track(
    new THREE.MeshBasicMaterial({
      map: treeShadowTex,
      transparent: true,
      opacity: 0.76,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    })
  );

  const floraBatches: Array<{
    trunks: THREE.InstancedMesh;
    crowns: THREE.InstancedMesh;
    shadows: THREE.InstancedMesh;
    shadowRadius: number;
    list: TreePlacement[];
  }> = [];

  const addSectorizedSpeciesPairs = (
    tGeo: THREE.BufferGeometry,
    cGeo: THREE.BufferGeometry,
    tMat: THREE.Material,
    allTrees: TreePlacement[],
    shadowRadius: number
  ) => {
    const sectorLists: TreePlacement[][] = Array.from(
      { length: REGIONAL_SECTOR_COUNT },
      () => []
    );
    for (let i = 0; i < allTrees.length; i++) {
      const t = allTrees[i];
      sectorLists[getRegionalSectorIndex(t.x, t.z)].push(t);
    }
    for (let s = 0; s < REGIONAL_SECTOR_COUNT; s++) {
      const list = sectorLists[s];
      if (list.length === 0) continue;
      const trunks = new THREE.InstancedMesh(tGeo, tMat, list.length);
      const crowns = new THREE.InstancedMesh(cGeo, foliageMat, list.length);
      const shadows = new THREE.InstancedMesh(treeShadowGeo, treeShadowMat, list.length);
      trunks.castShadow = !isSoftwareGl;
      trunks.receiveShadow = !isSoftwareGl;
      crowns.castShadow = !isSoftwareGl;
      crowns.receiveShadow = !isSoftwareGl;
      if (!isSoftwareGl) {
        trunks.layers.enable(CSM_MID_CASCADE_SHADOW_LAYER);
        crowns.layers.enable(CSM_MID_CASCADE_SHADOW_LAYER);
      }
      shadows.renderOrder = 1;
      shadows.userData.skipGTAO = true;
      root.add(shadows, trunks, crowns);
      floraBatches.push({ trunks, crowns, shadows, shadowRadius, list });
    }
  };

  addSectorizedSpeciesPairs(rainGeos.trunkGeo, rainGeos.canopyGeo, barkMat, treesBySpecies.rain, 0.95);
  addSectorizedSpeciesPairs(palmGeos.trunkGeo, palmGeos.frondsGeo, palmBarkMat, treesBySpecies.palm, 0.68);
  addSectorizedSpeciesPairs(orchardGeos.trunkGeo, orchardGeos.canopyGeo, barkMat, treesBySpecies.orchard, 0.74);
  addSectorizedSpeciesPairs(emergentGeos.trunkGeo, emergentGeos.canopyGeo, barkMat, treesBySpecies.emergent, 1.28);

  const placeAllTrees = (exaggeration: number) => {
    const col = new THREE.Color();
    const upAxis = new THREE.Vector3(0, 1, 0);
    const slopeNorm = new THREE.Vector3();
    const shadowQuat = new THREE.Quaternion();
    const shadowPos = new THREE.Vector3();
    const shadowScale = new THREE.Vector3();
    const shadowMat4 = new THREE.Matrix4();

    for (const batch of floraBatches) {
      const { trunks, crowns, shadows, shadowRadius, list } = batch;
      for (let i = 0; i < list.length; i++) {
        const t = list[i];
        // Anchor directly onto the exact rendered terrain triangle Y (no +0.12 float; root skirts extend to -0.38!)
        const rawY = sampleRenderedTerrainWorldY(t.x, t.z, exaggeration);
        const y = Math.max(0.05, rawY);
        dummy.position.set(t.x, y, t.z);
        dummy.rotation.set(0, t.rotY, 0);
        dummy.scale.setScalar(t.scale);
        dummy.updateMatrix();
        trunks.setMatrixAt(i, dummy.matrix);
        crowns.setMatrixAt(i, dummy.matrix);
        col.setHex(t.tint);
        crowns.setColorAt(i, col);

        // Align soft radial contact-shadow disc to exact local terrain normal so hillside trees never clip!
        const yPx = sampleRenderedTerrainWorldY(t.x + 0.45, t.z, exaggeration);
        const yMx = sampleRenderedTerrainWorldY(t.x - 0.45, t.z, exaggeration);
        const yPz = sampleRenderedTerrainWorldY(t.x, t.z + 0.45, exaggeration);
        const yMz = sampleRenderedTerrainWorldY(t.x, t.z - 0.45, exaggeration);
        slopeNorm.set(yMx - yPx, 0.9, yMz - yPz).normalize();
        shadowQuat.setFromUnitVectors(upAxis, slopeNorm);
        const rDisc = shadowRadius * t.scale;
        shadowPos.set(
          t.x + 0.08 * t.scale,
          Math.max(0.06, rawY) + 0.032,
          t.z - 0.06 * t.scale
        );
        shadowScale.set(rDisc, 1, rDisc);
        shadowMat4.compose(shadowPos, shadowQuat, shadowScale);
        shadows.setMatrixAt(i, shadowMat4);
      }
      trunks.count = list.length;
      crowns.count = list.length;
      shadows.count = list.length;
      trunks.instanceMatrix.needsUpdate = true;
      crowns.instanceMatrix.needsUpdate = true;
      shadows.instanceMatrix.needsUpdate = true;
      if (crowns.instanceColor) crowns.instanceColor.needsUpdate = true;
      trunks.computeBoundingSphere();
      crowns.computeBoundingSphere();
      shadows.computeBoundingSphere();
    }

    for (const sb of shrubBatches) {
      const { mesh, list } = sb;
      for (let i = 0; i < list.length; i++) {
        const s = list[i];
        const rawY = sampleRenderedTerrainWorldY(s.x, s.z, exaggeration);
        dummy.position.set(s.x, Math.max(0.05, rawY), s.z);
        dummy.rotation.set(0, s.rotY, 0);
        dummy.scale.setScalar(s.scale);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
        col.setHex(s.tint);
        mesh.setColorAt(i, col);
      }
      mesh.count = list.length;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      mesh.computeBoundingSphere();
    }
  };
  placeAllTrees(initialExaggeration);

  // =========================================================================
  // 8. DYNAMIC 3D ITINERARY MARKER BEACONS & ELEVATED FLIGHT CORRIDOR ARC
  // =========================================================================
  const itineraryGroup = new THREE.Group();
  itineraryGroup.userData.skipGTAO = true;
  root.add(itineraryGroup);
  const markerHitTargets: THREE.Object3D[] = [];
  let itineraryDisposables: Array<{ dispose: () => void }> = [];

  const clearItineraryGroup = () => {
    while (itineraryGroup.children.length > 0) {
      itineraryGroup.remove(itineraryGroup.children[0]);
    }
    for (const d of itineraryDisposables) d.dispose();
    itineraryDisposables = [];
    markerHitTargets.length = 0;
  };

  let currentExaggeration = initialExaggeration;

  const updateItineraryOverlay = (
    stops: ItineraryStop[],
    activeStopIndex: number,
    lighting: LightingPreset,
    terrain: TerrainSettings
  ) => {
    clearItineraryGroup();
    if (stops.length === 0) return;

    const ex = terrain.terrainExaggeration;
    const stopWorldPoints: THREE.Vector3[] = [];

    stops.forEach((stop, idx) => {
      const xz = latLngToWorldXZ(stop.lat, stop.lng);
      const groundY = Math.max(0.18, sampleRenderedTerrainWorldY(xz.x, xz.z, ex));
      const offsetY =
        terrain.altitudeMode === 'CLAMP_TO_GROUND'
          ? 2.2
          : Math.max(2.5, metersToWorldY(terrain.markerElevationOffset) + 1.5);
      const pinY =
        terrain.altitudeMode === 'ABSOLUTE'
          ? Math.max(groundY + 1.5, metersToWorldY(terrain.markerElevationOffset))
          : groundY + offsetY;

      stopWorldPoints.push(new THREE.Vector3(xz.x, pinY + 1.35, xz.z));
      const isActive = idx === activeStopIndex;

      if (terrain.extrudedPillars && pinY - groundY > 0.6) {
        const pillarH = pinY - groundY;
        const pillarGeo = new THREE.CylinderGeometry(0.18, 0.28, pillarH, 10);
        const pillarMat = new THREE.MeshStandardMaterial({
          color: isActive ? lighting.pinActiveBg : lighting.pinDefaultBg,
          emissive: new THREE.Color(isActive ? lighting.pinActiveBg : lighting.pinDefaultBg),
          emissiveIntensity: isActive ? 0.9 : 0.45,
          roughness: 0.3,
        });
        itineraryDisposables.push(pillarGeo, pillarMat);
        const pillar = new THREE.Mesh(pillarGeo, pillarMat);
        pillar.position.set(xz.x, groundY + pillarH * 0.5, xz.z);
        itineraryGroup.add(pillar);

        const ringGeo = new THREE.RingGeometry(1.1, 1.8, 24);
        ringGeo.rotateX(-Math.PI / 2);
        const ringMat = new THREE.MeshBasicMaterial({
          color: isActive ? lighting.pinActiveBg : lighting.pinDefaultBg,
          side: THREE.DoubleSide,
        });
        itineraryDisposables.push(ringGeo, ringMat);
        const ring = new THREE.Mesh(ringGeo, ringMat);
        ring.position.set(xz.x, groundY + 0.3, xz.z);
        itineraryGroup.add(ring);
      }

      const badgeTex = createCanvasBadgeTexture(String(idx + 1), {
        bg: isActive ? lighting.pinActiveBg : lighting.pinDefaultBg,
        border: isActive ? lighting.pinActiveBorder : lighting.pinDefaultBorder,
        color: '#ffffff',
        width: 128,
        height: 128,
        fontSize: 56,
        circle: true,
      });
      const badgeMat = new THREE.SpriteMaterial({
        map: badgeTex,
        transparent: true,
        depthTest: false,
      });
      itineraryDisposables.push(badgeTex, badgeMat);

      const badge = new THREE.Sprite(badgeMat);
      badge.position.set(xz.x, pinY + 1.4, xz.z);
      const scale = isActive ? 8.5 : 6.8;
      badge.scale.set(scale, scale, 1);
      badge.renderOrder = 20;
      badge.userData = { stopIndex: idx, stopId: stop.id };
      itineraryGroup.add(badge);
      markerHitTargets.push(badge);

      if (isActive) {
        const displayStopName =
          stop.name.length > 38
            ? `${stop.name.slice(0, 36).trimEnd()}…`
            : stop.name;
        const nameTex = createCanvasBadgeTexture(displayStopName, {
          bg: 'rgba(11, 17, 24, 0.94)',
          border: lighting.pinActiveBg,
          color: '#ffffff',
          width: 560,
          height: 60,
          fontSize: 21,
        });
        const nameMat = new THREE.SpriteMaterial({
          map: nameTex,
          transparent: true,
          depthTest: false,
        });
        itineraryDisposables.push(nameTex, nameMat);
        const nameSprite = new THREE.Sprite(nameMat);
        nameSprite.position.set(xz.x, pinY + 7.2, xz.z);
        nameSprite.scale.set(34, 3.9, 1);
        nameSprite.renderOrder = 21;
        nameSprite.userData = { stopIndex: idx, stopId: stop.id };
        itineraryGroup.add(nameSprite);
        markerHitTargets.push(nameSprite);
      }
    });

    if (terrain.showRoutePath && stopWorldPoints.length >= 2) {
      const tubeMat = new THREE.MeshStandardMaterial({
        color: lighting.routeStrokeColor,
        emissive: new THREE.Color(lighting.routeStrokeColor),
        emissiveIntensity: 0.95,
        roughness: 0.25,
      });
      itineraryDisposables.push(tubeMat);

      for (let i = 0; i < stopWorldPoints.length - 1; i++) {
        const a = stopWorldPoints[i];
        const b = stopWorldPoints[i + 1];
        const { p0, p1, p2, p3 } = computeItineraryLegArchControlPoints(
          a,
          b,
          ex
        );
        const legCurve = new THREE.CubicBezierCurve3(
          new THREE.Vector3(p0.x, p0.y, p0.z),
          new THREE.Vector3(p1.x, p1.y, p1.z),
          new THREE.Vector3(p2.x, p2.y, p2.z),
          new THREE.Vector3(p3.x, p3.y, p3.z)
        );
        const legTubeGeo = new THREE.TubeGeometry(legCurve, 64, 0.44, 12, false);
        itineraryDisposables.push(legTubeGeo);
        const legMesh = new THREE.Mesh(legTubeGeo, tubeMat);
        itineraryGroup.add(legMesh);
      }
    }
  };

  // =========================================================================
  // 9. REAL-TIME UPDATE HOOKS
  // =========================================================================
  const emissiveWallMaterials = [
    glassWallMat,
    condoWallMat,
    campusWallMat,
    commWallMat,
    solidWallMat,
    resWallMat,
  ];

  const updateTerrainExaggeration = (exaggeration: number) => {
    if (Math.abs(exaggeration - currentExaggeration) < 0.001) return;
    currentExaggeration = exaggeration;
    populateTerrainVertices(exaggeration);
    placeHeroLandmarks(exaggeration);
    placeAllTrees(exaggeration);

    riverMesh.geometry.dispose();
    riverMesh.geometry = buildRealWaterwaysGeometry(exaggeration);

    parksMesh.geometry.dispose();
    parksData = buildRealParksGeometry(
      REAL_DAVAO_PARKS,
      REAL_DAVAO_TREE_ROWS,
      exaggeration
    );
    parksMesh.geometry = parksData.parksGeo;

    realBldgData = buildSectorizedBuildingsGeometry(
      allBuildings,
      exaggeration,
      allRoads
    );
    populateBuildingsGroup(realBldgData.sectors);
    updateTowerBeacons(realBldgData.beaconPositions);

    poolWaterMesh.geometry.dispose();
    poolDeckMesh.geometry.dispose();
    groynesMesh.geometry.dispose();
    poolsAndGroynesData = buildLandmarkPoolsAndGroynesGeometry(
      LANDMARK_SWIMMING_POOLS,
      LANDMARK_COASTAL_GROYNES,
      exaggeration
    );
    poolWaterMesh.geometry = poolsAndGroynesData.poolWaterGeo;
    poolDeckMesh.geometry = poolsAndGroynesData.poolDeckGeo;
    groynesMesh.geometry = poolsAndGroynesData.groynesGeo;

    coastalDeckMesh.geometry.dispose();
    coastalParapetMesh.geometry.dispose();
    arterialMesh.geometry.dispose();
    roadBuild = buildRealRoadGeometries(allRoads, exaggeration);
    coastalDeckMesh.geometry = roadBuild.coastalDeckGeo;
    coastalParapetMesh.geometry = roadBuild.coastalParapetGeo;
    arterialMesh.geometry = roadBuild.arterialGeo;
    populateLocalRoadGroup(roadBuild.localGeos);
    populateIntersectionPadGroup(roadBuild.intersectionPadGeos);
    populateCrosswalkGroup(roadBuild.crosswalkGeos);
    populateSidewalkGroup(roadBuild.sidewalkGeos);
    updateCoastalPiers(roadBuild.coastalPierPositions);
    placeStreetLamps(roadBuild.streetLampPositions);
    heroWaterfronts.placeStreetLampLightPools(roadBuild.streetLampPositions);
    heroWaterfronts.updateExaggeration(exaggeration);
    bucanaBridge.updateExaggeration(exaggeration);
    sidcBridge.updateExaggeration(exaggeration);
    dvoAirport.updateExaggeration(exaggeration);
    magsaysayPark.updateExaggeration(exaggeration);
    timesBeachEsplanade.updateExaggeration(exaggeration);
    naturalLandscapes.updateExaggeration(exaggeration);
    davaoTraffic.update(0, 0, exaggeration, {
      x: Number.isFinite(lastCullCamX) ? lastCullCamX : 20,
      y: 20,
      z: Number.isFinite(lastCullCamZ) ? lastCullCamZ : -50,
    });
  };

  let roadLayerVisible = true;
  let vegetationLayerVisible = true;
  let lastCullCamX = Infinity;
  let lastCullCamZ = Infinity;

  const cullMeshGroupByDistance = (
    grp: THREE.Group,
    camX: number,
    camZ: number
  ) => {
    const children = grp.children;
    for (let i = 0; i < children.length; i++) {
      const m = children[i] as THREE.Mesh;
      const bs = m.geometry.boundingSphere;
      const maxDist = (m.userData.maxCullDist as number) || 2200;
      if (!bs) {
        m.visible = true;
        continue;
      }
      const edgeDist = Math.max(0, Math.hypot(bs.center.x - camX, bs.center.z - camZ) - bs.radius);
      m.visible = edgeDist <= maxDist;
    }
  };

  const updateSectorDistanceCulling = (camX: number, camZ: number, force = false) => {
    if (!force && Math.hypot(camX - lastCullCamX, camZ - lastCullCamZ) < 18) {
      return;
    }
    lastCullCamX = camX;
    lastCullCamZ = camZ;

    cullMeshGroupByDistance(buildingsGroup, camX, camZ);
    cullMeshGroupByDistance(localRoadsGroup, camX, camZ);
    cullMeshGroupByDistance(intersectionPadGroup, camX, camZ);
    cullMeshGroupByDistance(crosswalkGroup, camX, camZ);
    cullMeshGroupByDistance(sidewalksGroup, camX, camZ);

    for (let i = 0; i < floraBatches.length; i++) {
      const b = floraBatches[i];
      if (!vegetationLayerVisible) {
        b.trunks.visible = false;
        b.crowns.visible = false;
        b.shadows.visible = false;
        continue;
      }
      const bs = b.crowns.boundingSphere;
      const edgeDist = bs
        ? Math.max(0, Math.hypot(bs.center.x - camX, bs.center.z - camZ) - bs.radius)
        : 0;
      const inRange = edgeDist <= 1950;
      b.trunks.visible = inRange;
      b.crowns.visible = inRange;
      b.shadows.visible = inRange && edgeDist <= 680;
    }

    for (let i = 0; i < shrubBatches.length; i++) {
      const sb = shrubBatches[i];
      if (!vegetationLayerVisible) {
        sb.mesh.visible = false;
        continue;
      }
      const bs = sb.mesh.boundingSphere;
      const edgeDist = bs
        ? Math.max(0, Math.hypot(bs.center.x - camX, bs.center.z - camZ) - bs.radius)
        : 0;
      sb.mesh.visible = edgeDist <= 460;
    }

    naturalLandscapes.updateDistanceCulling(camX, camZ);
  };

  const setWorldLayerVisibility = (layers: WorldLayerVisibility) => {
    buildingsGroup.visible = layers.buildings;
    beaconInst.visible = layers.buildings;
    heroGroup.visible = layers.buildings;
    envShaderUniforms.uShowUrbanParcels.value = layers.buildings ? 1.0 : 0.0;
    poolWaterMesh.visible = layers.buildings;
    poolDeckMesh.visible = layers.buildings;
    groynesMesh.visible = layers.buildings;
    dvoAirport.setVisible(layers.buildings, layers.roads);
    magsaysayPark.setVisible(layers.buildings);
    timesBeachEsplanade.setVisible(layers.buildings, layers.roads);

    roadLayerVisible = layers.roads;
    coastalDeckMesh.visible = layers.roads;
    coastalParapetMesh.visible = layers.roads;
    coastalPiersInst.visible = layers.roads;
    arterialMesh.visible = layers.roads;
    localRoadsGroup.visible = layers.roads;
    intersectionPadGroup.visible = layers.roads;
    crosswalkGroup.visible = layers.roads;
    sidewalksGroup.visible = layers.roads;
    bucanaBridge.setVisible(layers.roads);
    sidcBridge.setVisible(layers.roads);
    for (const br of inlandBridgeRefs) br.group.visible = layers.roads;
    lampPolesInst.visible = layers.roads;
    lampArmsInst.visible = layers.roads;
    lampBulbsInst.visible = layers.roads;
    davaoTraffic.setVisible(layers.roads);

    vegetationLayerVisible = layers.vegetation;
    parksMesh.visible = layers.vegetation;
    updateSectorDistanceCulling(
      Number.isFinite(lastCullCamX) ? lastCullCamX : 20,
      Number.isFinite(lastCullCamZ) ? lastCullCamZ : -50,
      true
    );

    marinePropsGroup.visible = layers.reefsAndBoats;
    marineFleet.setVisible(layers.reefsAndBoats);
    heroWaterfronts.setVisible(
      layers.buildings,
      layers.roads,
      layers.reefsAndBoats
    );
    naturalLandscapes.setVisible(
      layers.buildings,
      layers.roads,
      layers.vegetation
    );

    itineraryGroup.visible = layers.itineraryRoute;
  };

  const updateAtmosphericLighting = (cfg: CelestialLightingConfig) => {
    envShaderUniforms.uSunDir.value.set(...cfg.sunDir).normalize();
    envShaderUniforms.uSunColor.value.set(cfg.sunColor);
    envShaderUniforms.uCloudShadowStrength.value = computeCloudShadowStrength(cfg);
    envShaderUniforms.uNightLightStrength.value = cfg.nightLightStrength;
    treeShadowMat.opacity = 0.22 + 0.62 * (1 - cfg.nightLightStrength);
    wetRoadUniforms.uWetSkyHorizon.value.set(cfg.skyHorizon);
    wetRoadUniforms.uWetSkyZenith.value.set(cfg.skyZenith);
    wetRoadUniforms.uWetSunDir.value.set(...cfg.sunDir).normalize();
    wetRoadUniforms.uWetSunColor.value.set(cfg.sunColor);
  };

  const updateWeatherSurface = (state: WeatherModulatedState) => {
    const w = state.wetRoadStrength;
    wetRoadUniforms.uWetRoadStrength.value = w;
    wetRoadUniforms.uWetLampStrength.value = state.wetLampReflectionStrength;
    wetRoadUniforms.uWetSkyHorizon.value.set(state.lighting.skyHorizon);
    wetRoadUniforms.uWetSkyZenith.value.set(state.lighting.skyZenith);
    wetRoadUniforms.uWetSunDir.value.set(...state.lighting.sunDir).normalize();
    wetRoadUniforms.uWetSunColor.value.set(state.lighting.sunColor);
    for (const entry of wetRoadMaterials) {
      entry.mat.roughness = THREE.MathUtils.lerp(entry.dryRoughness, 0.11, w);
      entry.mat.metalness = THREE.MathUtils.lerp(entry.dryMetalness, 0.24, w);
      entry.mat.envMapIntensity = THREE.MathUtils.lerp(0.5, 1.64, w);
    }
  };

  const updateNightLighting = (nightStrength: number, elapsedSeconds: number) => {
    envShaderUniforms.uEnvTime.value = elapsedSeconds;
    envShaderUniforms.uUrbanNightGlow.value = nightStrength * 0.85;
    envShaderUniforms.uNightLightStrength.value = nightStrength;
    const windowGlow = Math.max(0.02, nightStrength * 3.35);
    for (const mat of emissiveWallMaterials) {
      mat.emissiveIntensity = windowGlow;
    }
    poolWaterMat.emissiveIntensity = 0.16 + nightStrength * 1.15;
    streetBulbMat.emissiveIntensity = nightStrength * 5.2;
    coastalMat.emissiveIntensity = nightStrength * 1.75;
    arterialRoadMat.emissiveIntensity = nightStrength * 1.5;
    bridgeLampMat.emissiveIntensity = nightStrength * 3.8;
    cableMat.emissiveIntensity = nightStrength * 1.25;
    bucanaBridge.updateNightLighting(nightStrength);
    sidcBridge.updateNightLighting(nightStrength, elapsedSeconds);
    dvoAirport.updateNightLighting(nightStrength, elapsedSeconds);
    magsaysayPark.updateNightLighting(nightStrength);
    timesBeachEsplanade.updateNightLighting(nightStrength);
    heroWaterfronts.updateNightLighting(nightStrength, elapsedSeconds);
    landmarkWarmEmissiveMat.emissiveIntensity = nightStrength * 3.1;
    conservatoryGlassMat.emissiveIntensity = nightStrength * 1.35;
    fountainWaterMat.emissiveIntensity = nightStrength * 1.5;

    const blink = 0.55 + 0.45 * Math.sin(elapsedSeconds * 3.2);
    runwayBeaconMat.emissiveIntensity = (0.35 + nightStrength * 4.4) * blink;
  };

  const updateDynamicElements = (
    elapsedSeconds: number,
    nightStrength: number,
    cameraPos: THREE.Vector3
  ) => {
    envShaderUniforms.uEnvTime.value = elapsedSeconds;
    updateSectorDistanceCulling(cameraPos.x, cameraPos.z, false);
    dvoAirport.updateDynamic(elapsedSeconds, nightStrength, cameraPos);
    marineFleet.update(elapsedSeconds, nightStrength);
    if (roadLayerVisible) {
      davaoTraffic.update(
        elapsedSeconds,
        nightStrength,
        currentExaggeration,
        cameraPos
      );
    }
  };

  const dispose = () => {
    clearItineraryGroup();
    riverMesh.geometry.dispose();
    parksMesh.geometry.dispose();
    poolWaterMesh.geometry.dispose();
    poolDeckMesh.geometry.dispose();
    groynesMesh.geometry.dispose();
    populateBuildingsGroup([]);
    populateLocalRoadGroup([]);
    populateIntersectionPadGroup([]);
    populateCrosswalkGroup([]);
    populateSidewalkGroup([]);
    for (const b of floraBatches) {
      b.trunks.dispose();
      b.crowns.dispose();
      b.shadows.dispose();
    }
    for (const sb of shrubBatches) {
      sb.mesh.dispose();
    }
    fishCagesInst.dispose();
    fishCagePoolsInst.dispose();
    bangkaInst.dispose();
    coastalDeckMesh.geometry.dispose();
    coastalParapetMesh.geometry.dispose();
    arterialMesh.geometry.dispose();
    bucanaBridge.dispose();
    sidcBridge.dispose();
    dvoAirport.dispose();
    magsaysayPark.dispose();
    timesBeachEsplanade.dispose();
    heroWaterfronts.dispose();
    naturalLandscapes.dispose();
    marineFleet.dispose();
    davaoTraffic.dispose();
    for (const d of disposables) d.dispose();
  };

  return {
    root,
    terrainMesh,
    markerHitTargets,
    updateTerrainExaggeration,
    updateAtmosphericLighting,
    updateWeatherSurface,
    updateNightLighting,
    updateDynamicElements,
    updateItineraryOverlay,
    setWorldLayerVisibility,
    dispose,
  };
}
