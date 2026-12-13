import React, {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { Compass, X } from 'lucide-react';
import type {
  CameraState,
  DroneTourId,
  ElevationSample,
  FocusedMapTag,
  FreeFlightAction,
  FreeFlightSpeedMode,
  ItineraryStop,
  LightingPreset,
  ProjectedMapLabel,
  TerrainSettings,
  WeatherModeId,
} from '../types/explorer';
import { clampCameraState, normalizeHeading } from '../utils/camera';
import {
  advanceFreeFlightPose,
  applyIncrementalElevationStep,
  hasMovementFlightAction,
  isEditableElement,
  mapKeyboardEventToFlightAction,
} from '../utils/flightControls';
import {
  buildGoogleMapsPlaceUrl,
  isCtrlLeftClick,
  openUrlInNewTab,
} from '../utils/googleMapsLinks';
import {
  WORLD_METERS_PER_UNIT,
  buildLocalElevationProfile,
  computeCelestialLighting,
  latLngToWorldXZ,
  metersToWorldY,
  sampleRenderedTerrainWorldY,
  sampleTrueGeodeticElevationAtLatLng,
  worldXZToLatLng,
  worldYToMeters,
} from '../scene/davaoGeo';
import {
  createCityTextureAtlas,
  type CityTextureAtlas,
} from '../scene/textures';
import {
  createLiveSkyEnvironmentGenerator,
  createSkyAndWaterSystem,
} from '../scene/skyAndWater';
import { createAtmosphericRealismSystem } from '../scene/atmosphericRealism';
import { buildDavaoCityWorld, type DavaoCityWorld } from '../scene/cityBuilder';
import { buildWorldMapLabelCatalog } from '../scene/davaoMapData';
import {
  projectAndCullMapLabels,
  type WorldMapLabelEntry,
} from '../scene/labelProjection';
import {
  applyWeatherToLighting,
  createWeatherEffectsSystem,
  getDroneTourSpec,
  sampleDroneTourPose,
  type WeatherEffectsSystem,
} from '../scene/weatherAndDroneTours';
import {
  createHardwareShadowAndPostPipeline,
  shouldUseHardwareRenderingPipeline,
  type HardwareShadowAndPostPipeline,
} from '../scene/hardwareRenderingPipeline';

export interface DavaoCity3DHandle {
  flyToCamera: (target: CameraState, durationMillis?: number) => void;
  setImmediateCamera: (
    target: CameraState,
    lightingId?: LightingPreset['id']
  ) => void;
  applyWeatherImmediate: (
    weatherId: WeatherModeId,
    lightingId?: LightingPreset['id']
  ) => void;
  startDroneTour: (
    tourId: DroneTourId,
    initialProgress01?: number,
    startPaused?: boolean
  ) => void;
  setDroneTourPaused: (paused: boolean) => void;
  seekDroneTour: (progress01: number) => void;
  stopDroneTour: () => void;
  flyAroundCurrent: (durationMillis?: number) => void;
  stopFlight: () => void;
  startFlightAction: (action: FreeFlightAction) => void;
  stopFlightAction: (action: FreeFlightAction) => void;
  stepFlightAction: (action: FreeFlightAction, durationSec?: number) => void;
  probeElevationAt: (lat: number, lng: number) => Promise<number | null>;
}

interface DavaoCity3DCanvasProps {
  camera: CameraState;
  lighting: LightingPreset;
  weatherMode: WeatherModeId;
  terrain: TerrainSettings;
  stops: ItineraryStop[];
  activeStopIndex: number;
  selectedPopoverStopId: string | null;
  pinDropMode: boolean;
  drawerOpen: boolean;
  freeFlightSpeedMode: FreeFlightSpeedMode;
  focusedMapTag?: FocusedMapTag | null;
  onActiveFlightActionsChange?: (actions: FreeFlightAction[]) => void;
  onDroneTourProgressChange?: (state: {
    tourId: DroneTourId;
    progress01: number;
    chapterIndex: number;
    paused: boolean;
  }) => void;
  onDroneTourCancel?: () => void;
  onCameraChange: (next: CameraState) => void;
  onAnimationEnd: () => void;
  onSelectStop: (index: number, stop: ItineraryStop) => void;
  onClosePopover: () => void;
  onFlyToStop: (index: number) => void;
  onDropCustomStop: (lat: number, lng: number, elevationMeters: number) => void;
  onFocusMapLabel?: (label: ProjectedMapLabel) => void;
  onElevationProfileChange: (samples: ElevationSample[]) => void;
  onCenterElevationChange: (meters: number | null) => void;
}

interface FlightAnimation {
  startTime: number;
  durationMs: number;
  baseDurationMs: number;
  fromTarget: THREE.Vector3;
  toTarget: THREE.Vector3;
  fromRange: number;
  toRange: number;
  fromHeading: number;
  toHeading: number;
  fromTilt: number;
  toTilt: number;
  fromFov: number;
  toFov: number;
  arcLift: number;
}

function enforceCameraAboveTerrain(
  target: THREE.Vector3,
  eye: THREE.Vector3,
  exaggeration: number
) {
  const eyeGroundY = Math.max(
    0,
    sampleRenderedTerrainWorldY(eye.x, eye.z, exaggeration)
  );
  const minEyeY = eyeGroundY + 0.25; // 2.5m minimum clearance above exact rendered triangle / sea
  if (eye.y < minEyeY) {
    eye.y = minEyeY;
  }
}

function cameraStateToTargetAndEye(
  state: CameraState,
  exaggeration: number,
  outTarget: THREE.Vector3,
  outEye: THREE.Vector3
) {
  const xz = latLngToWorldXZ(state.center.lat, state.center.lng);
  const groundY = Math.max(
    0,
    sampleRenderedTerrainWorldY(xz.x, xz.z, exaggeration)
  );
  const targetY = Math.max(groundY + 0.35, metersToWorldY(state.center.altitude));
  outTarget.set(xz.x, targetY, xz.z);

  const rangeUnits = state.range / WORLD_METERS_PER_UNIT;
  const hRad = (normalizeHeading(state.heading) * Math.PI) / 180;
  const tiltRad = (Math.max(2, Math.min(86, state.tilt)) * Math.PI) / 180;

  const horiz = rangeUnits * Math.sin(tiltRad);
  const vert = rangeUnits * Math.cos(tiltRad);

  // Heading 0° = North (-Z), 90° = East (+X Samal), 270° = West (-X Sunset/Mt. Apo)
  const eyeX = outTarget.x - horiz * Math.sin(hRad);
  const eyeZ = outTarget.z + horiz * Math.cos(hRad);
  const eyeGroundY = Math.max(
    0,
    sampleRenderedTerrainWorldY(eyeX, eyeZ, exaggeration)
  );
  outEye.set(
    eyeX,
    Math.max(eyeGroundY + 0.4, outTarget.y + vert),
    eyeZ
  );
}

function targetAndEyeToCameraState(
  target: THREE.Vector3,
  eye: THREE.Vector3,
  fov: number
): CameraState {
  const ll = worldXZToLatLng(target.x, target.z);
  const dx = target.x - eye.x;
  const dy = eye.y - target.y;
  const dz = target.z - eye.z;
  const horiz = Math.hypot(dx, dz);
  const distUnits = Math.hypot(horiz, dy);
  const tilt = (Math.atan2(horiz, Math.max(0.001, dy)) * 180) / Math.PI;
  const heading = normalizeHeading((Math.atan2(dx, -dz) * 180) / Math.PI);

  return clampCameraState({
    center: {
      lat: ll.lat,
      lng: ll.lng,
      altitude: Math.max(0, worldYToMeters(target.y)),
    },
    eyeAltitudeMeters: Math.max(
      0.5,
      Math.round(worldYToMeters(eye.y) * 10) / 10
    ),
    range: distUnits * WORLD_METERS_PER_UNIT,
    heading,
    tilt,
    roll: 0,
    fov,
  });
}

function shortestAngleDelta(fromDeg: number, toDeg: number): number {
  let diff = ((toDeg - fromDeg + 540) % 360) - 180;
  if (diff < -180) diff += 360;
  return diff;
}

function buildPinnedWorldLabelEntry(
  tag: FocusedMapTag | null | undefined,
  exaggeration: number
): WorldMapLabelEntry | null {
  if (!tag) return null;
  const xz = latLngToWorldXZ(tag.lat, tag.lng);
  const groundY = Math.max(
    0,
    sampleRenderedTerrainWorldY(xz.x, xz.z, exaggeration)
  );
  return {
    id: tag.id,
    name: tag.name,
    category: tag.category,
    subType: tag.subType,
    lat: tag.lat,
    lng: tag.lng,
    x: xz.x,
    z: xz.z,
    baseY: groundY + 1.15,
    priority: 15,
    minDist: 0,
    maxDist: 9999,
  };
}

export const DavaoCity3DCanvas = forwardRef<
  DavaoCity3DHandle,
  DavaoCity3DCanvasProps
>(
  (
    {
      camera: cameraProp,
      lighting,
      weatherMode,
      terrain,
      stops,
      activeStopIndex,
      selectedPopoverStopId,
      pinDropMode,
      drawerOpen,
      freeFlightSpeedMode,
      focusedMapTag = null,
      onActiveFlightActionsChange,
      onDroneTourProgressChange,
      onDroneTourCancel,
      onCameraChange,
      onAnimationEnd,
      onSelectStop,
      onClosePopover,
      onFlyToStop,
      onDropCustomStop,
      onFocusMapLabel,
      onElevationProfileChange,
      onCenterElevationChange,
    },
    ref
  ) => {
    const mountRef = useRef<HTMLDivElement | null>(null);
    const labelCatalogRef = useRef<WorldMapLabelEntry[]>([]);
    const forceLabelRefreshRef = useRef(true);
    const [projectedLabels, setProjectedLabels] = useState<ProjectedMapLabel[]>(
      []
    );

    // Refs to bridge React props/callbacks cleanly into our single-init Three.js engine
    const propsRef = useRef({
      cameraProp,
      lighting,
      weatherMode,
      terrain,
      stops,
      activeStopIndex,
      pinDropMode,
      drawerOpen,
      freeFlightSpeedMode,
      focusedMapTag,
      onActiveFlightActionsChange,
      onDroneTourProgressChange,
      onDroneTourCancel,
      onCameraChange,
      onAnimationEnd,
      onSelectStop,
      onDropCustomStop,
      onCenterElevationChange,
    });
    propsRef.current = {
      cameraProp,
      lighting,
      weatherMode,
      terrain,
      stops,
      activeStopIndex,
      pinDropMode,
      drawerOpen,
      freeFlightSpeedMode,
      focusedMapTag,
      onActiveFlightActionsChange,
      onDroneTourProgressChange,
      onDroneTourCancel,
      onCameraChange,
      onAnimationEnd,
      onSelectStop,
      onDropCustomStop,
      onCenterElevationChange,
    };

    const engineRef = useRef<{
      camera: THREE.PerspectiveCamera;
      controls: OrbitControls;
      scene: THREE.Scene;
      renderer: THREE.WebGLRenderer;
      sunLight: THREE.DirectionalLight;
      hemiLight: THREE.HemisphereLight;
      ambientLight: THREE.AmbientLight;
      fog: THREE.FogExp2;
      skyAndWater: ReturnType<typeof createSkyAndWaterSystem>;
      weatherFx: WeatherEffectsSystem;
      atmosphericFx: ReturnType<typeof createAtmosphericRealismSystem>;
      hwPipeline: HardwareShadowAndPostPipeline | null;
      cityWorld: DavaoCityWorld | null;
      flight: FlightAnimation | null;
      droneTour: {
        tourId: DroneTourId;
        progress01: number;
        durationSec: number;
        paused: boolean;
        chapterIndex: number;
      } | null;
      orbitActive: boolean;
      orbitSpeedRad: number;
      nightStrength: number;
      appliedLightingId: LightingPreset['id'];
      appliedWeatherMode: WeatherModeId;
      startPerfTime: number;
      camSeq: number;
      isSoftwareGl: boolean;
      beginAction: (action: FreeFlightAction) => void;
      endAction: (action: FreeFlightAction) => void;
      queueStepAction: (action: FreeFlightAction, durationSec?: number) => void;
      applyLighting: (
        lightingId: LightingPreset['id'],
        weatherOverride?: WeatherModeId
      ) => void;
      applySpeedMode: (mode: FreeFlightSpeedMode) => void;
      refreshLabelsNow: () => void;
      markerDirty: (frames?: number) => void;
    } | null>(null);

    // Sync local terrain elevation profile whenever stops or terrain relief scale change
    useEffect(() => {
      if (stops.length < 2) {
        onElevationProfileChange([]);
        return;
      }
      const samples = buildLocalElevationProfile(stops, 1.0, 34);
      onElevationProfileChange(samples);
    }, [stops, onElevationProfileChange]);

    // Sync lighting preset + tropical weather mode into sky dome, sun light, water ripples, fog, wet roads & rain/mist
    useEffect(() => {
      const eng = engineRef.current;
      if (!eng) return;
      eng.applyLighting(lighting.id, weatherMode);
      eng.camSeq += 1;
      mountRef.current?.setAttribute('data-target-seq', String(eng.camSeq));
      eng.markerDirty(2);
    }, [lighting.id, weatherMode]);

    // Sync Flight Speed (Slow / Cruise / Rapid) immediately into OrbitControls, active flights & orbits
    useEffect(() => {
      engineRef.current?.applySpeedMode(freeFlightSpeedMode);
    }, [freeFlightSpeedMode]);

    const appliedExaggerationRef = useRef<number>(terrain.terrainExaggeration);

    // Rebuild 3D terrain & draped buildings/roads ONLY when vertical exaggeration actually changes
    useEffect(() => {
      const eng = engineRef.current;
      if (!eng || !eng.cityWorld) return;
      if (appliedExaggerationRef.current === terrain.terrainExaggeration) return;
      appliedExaggerationRef.current = terrain.terrainExaggeration;
      eng.cityWorld.updateTerrainExaggeration(terrain.terrainExaggeration);
      eng.hwPipeline?.registerMaterialsUnder(eng.cityWorld.root);
      eng.weatherFx.updateExaggeration(terrain.terrainExaggeration);
      eng.atmosphericFx.updateExaggeration(terrain.terrainExaggeration);
      labelCatalogRef.current = buildWorldMapLabelCatalog(
        terrain.terrainExaggeration
      );
      forceLabelRefreshRef.current = true;
      eng.refreshLabelsNow();
      eng.markerDirty();
    }, [terrain.terrainExaggeration]);

    // Refresh projected 3D label layout immediately when label toggles, detail tier, drawer inset, or focused tag change
    useEffect(() => {
      const eng = engineRef.current;
      if (!eng) return;
      forceLabelRefreshRef.current = true;
      eng.refreshLabelsNow();
      eng.markerDirty();
    }, [terrain.labels, terrain.dataDetailLevel, drawerOpen, focusedMapTag]);

    // Sync 3D World Layer toggles (Buildings, Roads, Vegetation, Reefs & Boats, Itinerary)
    useEffect(() => {
      const eng = engineRef.current;
      if (!eng) return;
      eng.cityWorld?.setWorldLayerVisibility(terrain.worldLayers);
      eng.skyAndWater.setReefsVisible(terrain.worldLayers.reefsAndBoats);
      eng.markerDirty();
    }, [terrain.worldLayers]);

    // Update lightweight 3D itinerary pins & route arcs
    useEffect(() => {
      const eng = engineRef.current;
      if (!eng || !eng.cityWorld) return;
      eng.cityWorld.updateItineraryOverlay(
        stops,
        activeStopIndex,
        lighting,
        terrain
      );
      eng.hwPipeline?.registerMaterialsUnder(eng.cityWorld.root);
      eng.markerDirty();
    }, [
      stops,
      activeStopIndex,
      lighting,
      terrain.showRoutePath,
      terrain.extrudedPillars,
      terrain.markerElevationOffset,
      terrain.terrainExaggeration,
    ]);

    // Sync detailClarity pixel ratio sharpness boost on hardware GPUs
    useEffect(() => {
      const eng = engineRef.current;
      if (!eng || eng.isSoftwareGl) return;
      const dpr = window.devicePixelRatio || 1;
      const cap =
        terrain.detailClarity === 'ultra'
          ? 2.25
          : terrain.detailClarity === 'crisp'
          ? 2.0
          : 1.5;
      const nextDpr = Math.min(dpr, cap);
      eng.renderer.setPixelRatio(nextDpr);
      if (eng.hwPipeline && mountRef.current) {
        eng.hwPipeline.setSize(
          Math.max(1, mountRef.current.clientWidth),
          Math.max(1, mountRef.current.clientHeight),
          nextDpr
        );
      }
    }, [terrain.detailClarity]);

    // Mount Three.js WebGL engine once
    useEffect(() => {
      const container = mountRef.current;
      if (!container) return;

      // Detect software WebGL renderer strictly via GPU driver string (never UA)
      let isSoftwareGl = false;
      try {
        const probeCanvas = document.createElement('canvas');
        const gl =
          probeCanvas.getContext('webgl2') || probeCanvas.getContext('webgl');
        if (!gl) {
          isSoftwareGl = true;
        } else {
          const dbg = gl.getExtension('WEBGL_debug_renderer_info');
          const param = dbg ? dbg.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
          const rendererStr = String(gl.getParameter(param) || '');
          gl.getExtension('WEBGL_lose_context')?.loseContext();
          isSoftwareGl =
            /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(
              rendererStr
            );
        }
      } catch {
        isSoftwareGl = true;
      }

      const useHardwarePipeline = shouldUseHardwareRenderingPipeline(
        isSoftwareGl,
        window.location.search
      );
      const shadowSoftwareGuard = !useHardwarePipeline;

      const width = Math.max(1, container.clientWidth);
      const height = Math.max(1, container.clientHeight);

      const renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl && !useHardwarePipeline,
        powerPreference: 'high-performance',
        preserveDrawingBuffer: isSoftwareGl,
      });
      renderer.setPixelRatio(
        isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2)
      );
      renderer.setSize(width, height);
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.06;
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.shadowMap.enabled = useHardwarePipeline;
      renderer.shadowMap.type = THREE.PCFShadowMap;
      renderer.domElement.style.display = 'block';
      renderer.domElement.style.width = '100%';
      renderer.domElement.style.height = '100%';
      renderer.domElement.setAttribute('aria-label', '3D model of Davao City and Samal Island');
      container.dataset.hwPipeline = useHardwarePipeline ? '1' : '0';
      container.appendChild(renderer.domElement);

      const scene = new THREE.Scene();

      const initLightCfg = computeCelestialLighting(propsRef.current.lighting.id);
      const initWeatherState = applyWeatherToLighting(
        initLightCfg,
        propsRef.current.weatherMode
      );
      const fog = new THREE.FogExp2(
        initWeatherState.lighting.fogColor,
        initWeatherState.lighting.fogDensity
      );
      scene.fog = fog;
      scene.background = new THREE.Color(initWeatherState.lighting.skyZenith);
      scene.environmentIntensity = initWeatherState.lighting.envIntensity;

      const camera = new THREE.PerspectiveCamera(
        propsRef.current.cameraProp.fov,
        width / height,
        0.8,
        48000
      );

      // Software-WebGL fallback directional light (suppressed when hardware 3-cascade CSM is active)
      const sunLight = new THREE.DirectionalLight(
        initWeatherState.lighting.sunColor,
        initWeatherState.lighting.sunIntensity
      );
      sunLight.position.set(
        initWeatherState.lighting.sunDir[0] * 1200,
        Math.max(40, initWeatherState.lighting.sunDir[1] * 1200),
        initWeatherState.lighting.sunDir[2] * 1200
      );
      const activeInitSunDir: [number, number, number] =
        initWeatherState.lighting.sunDir[1] < -0.02
          ? initWeatherState.lighting.moonDir
          : initWeatherState.lighting.sunDir;
      if (!useHardwarePipeline) {
        scene.add(sunLight);
        scene.add(sunLight.target);
      }

      const hemiLight = new THREE.HemisphereLight(
        initWeatherState.lighting.hemiSkyColor,
        initWeatherState.lighting.hemiGroundColor,
        initWeatherState.lighting.hemiIntensity
      );
      scene.add(hemiLight);

      const ambientLight = new THREE.AmbientLight(
        initWeatherState.lighting.ambientColor,
        initWeatherState.lighting.ambientIntensity
      );
      scene.add(ambientLight);

      // Mount GLSL sky dome + live procedural sky PMREM environment map + ocean water + surf + weather effects immediately
      const skyAndWater = createSkyAndWaterSystem(initWeatherState.lighting);
      skyAndWater.setRainRipple(initWeatherState.waterRainRipple);
      skyAndWater.updateLighting(initWeatherState.lighting);
      scene.add(skyAndWater.skyMesh);
      scene.add(skyAndWater.waterMesh);
      scene.add(skyAndWater.surfMesh);
      skyAndWater.setReefsVisible(
        propsRef.current.terrain.worldLayers.reefsAndBoats
      );
      const liveSkyEnv = createLiveSkyEnvironmentGenerator(
        renderer,
        scene,
        skyAndWater.skyMesh
      );
      liveSkyEnv.update();
      const weatherFx = createWeatherEffectsSystem(
        isSoftwareGl,
        propsRef.current.terrain.terrainExaggeration
      );
      weatherFx.group.userData.skipGTAO = true;
      weatherFx.updateWeatherState(
        initWeatherState,
        propsRef.current.terrain.terrainExaggeration
      );
      scene.add(weatherFx.group);
      const atmosphericFx = createAtmosphericRealismSystem(
        initWeatherState.lighting,
        propsRef.current.terrain.terrainExaggeration
      );
      atmosphericFx.group.userData.skipGTAO = true;
      atmosphericFx.updateAtmosphere(
        initWeatherState,
        propsRef.current.terrain.terrainExaggeration
      );
      scene.add(atmosphericFx.group);
      let atlas: CityTextureAtlas | null = null;
      container.dataset.ready = '0';
      (window as unknown as { __davaoSceneReady?: boolean }).__davaoSceneReady =
        false;

      // OrbitControls for effortless 360° city exploration & zooming
      const controls = new OrbitControls(camera, renderer.domElement);
      controls.enableDamping = !isSoftwareGl;
      controls.dampingFactor = 0.07;
      controls.rotateSpeed = 0.72;
      controls.zoomSpeed = 1.05;
      controls.panSpeed = 0.9;
      controls.screenSpacePanning = false;
      controls.minPolarAngle = 0.08;
      controls.maxPolarAngle = Math.PI * 0.488;
      controls.minDistance = 12; // 120m tight architectural close-up!
      controls.maxDistance = 5200; // 52km regional vista spanning Mount Apo, Davao, Samal & Tagum City!

      // Position initial camera cleanly
      const tmpTarget = new THREE.Vector3();
      const tmpEye = new THREE.Vector3();
      cameraStateToTargetAndEye(
        propsRef.current.cameraProp,
        propsRef.current.terrain.terrainExaggeration,
        tmpTarget,
        tmpEye
      );
      controls.target.copy(tmpTarget);
      camera.position.copy(tmpEye);
      controls.update();
      camera.updateMatrixWorld();

      // Hardware-GPU 3-cascade CSM + EffectComposer (GTAO -> selective HDR Bloom -> SMAA -> ACES Filmic OutputPass)
      const hwPipeline: HardwareShadowAndPostPipeline | null =
        useHardwarePipeline
          ? createHardwareShadowAndPostPipeline({
              renderer,
              scene,
              camera,
              cssWidth: width,
              cssHeight: height,
              initialLighting: initWeatherState.lighting,
              isSoftwareDiagnostic: isSoftwareGl,
            })
          : null;
      hwPipeline?.registerMaterialsUnder(scene);

      // Track active WASD / Arrow / UI flight pad actions without re-mounting WebGL
      const heldKeyboardActions = new Set<FreeFlightAction>();
      const heldUiActions = new Set<FreeFlightAction>();
      const consumedSincePress = new Set<FreeFlightAction>();
      const pendingStepDurations = new Map<FreeFlightAction, number>();
      const elevationHoldSince = new Map<FreeFlightAction, number>();
      let pendingDiscreteElevSteps = 0;
      const mergedActions = new Set<FreeFlightAction>();

      const emitActiveActions = () => {
        const cb = propsRef.current.onActiveFlightActionsChange;
        if (!cb) return;
        const combined = new Set<FreeFlightAction>();
        heldKeyboardActions.forEach((a) => combined.add(a));
        heldUiActions.forEach((a) => combined.add(a));
        cb(Array.from(combined));
      };

      const cancelScriptedMotionForManualFlight = () => {
        let hadMotion = false;
        if (engineState.flight || engineState.orbitActive) {
          engineState.flight = null;
          engineState.orbitActive = false;
          hadMotion = true;
        }
        if (hadMotion) {
          propsRef.current.onAnimationEnd();
        }
      };

      let softwareDirtyFrames = 1;
      const markSoftwareDirty = (frames = 1) => {
        if (softwareDirtyFrames < frames) softwareDirtyFrames = frames;
      };

      const engineState = {
        camera,
        controls,
        scene,
        renderer,
        sunLight,
        hemiLight,
        ambientLight,
        fog,
        skyAndWater,
        weatherFx,
        atmosphericFx,
        hwPipeline,
        cityWorld: null as DavaoCityWorld | null,
        flight: null as FlightAnimation | null,
        droneTour: null as {
          tourId: DroneTourId;
          progress01: number;
          durationSec: number;
          paused: boolean;
          chapterIndex: number;
        } | null,
        orbitActive: false,
        orbitSpeedRad: (Math.PI * 2) / 24,
        nightStrength: initLightCfg.nightLightStrength,
        appliedLightingId: propsRef.current.lighting.id,
        appliedWeatherMode: propsRef.current.weatherMode,
        startPerfTime: 0,
        camSeq: 0,
        isSoftwareGl,
        markerDirty: (frames = 1) => markSoftwareDirty(frames),
        beginAction: (action: FreeFlightAction) => {
          if (engineState.droneTour) return;
          if (action !== 'boost') cancelScriptedMotionForManualFlight();
          markSoftwareDirty(1);
          if (!heldUiActions.has(action)) {
            heldUiActions.add(action);
            consumedSincePress.delete(action);
            if (action === 'climb' || action === 'descend') {
              // Immediate finely calibrated elevation step on press, gliding smoothly if held > 200ms
              pendingDiscreteElevSteps += action === 'climb' ? 1 : -1;
              elevationHoldSince.set(action, performance.now());
            }
            emitActiveActions();
          }
        },
        endAction: (action: FreeFlightAction) => {
          elevationHoldSince.delete(action);
          markSoftwareDirty(1);
          if (heldUiActions.delete(action)) {
            emitActiveActions();
          }
        },
        queueStepAction: (action: FreeFlightAction, durationSec = 0.22) => {
          if (engineState.droneTour) return;
          if (action !== 'boost') cancelScriptedMotionForManualFlight();
          markSoftwareDirty(1);
          if (action === 'climb' || action === 'descend') {
            pendingDiscreteElevSteps += action === 'climb' ? 1 : -1;
            return;
          }
          const modeScale =
            propsRef.current.freeFlightSpeedMode === 'rapid'
              ? 1.38
              : propsRef.current.freeFlightSpeedMode === 'precision'
              ? 0.78
              : 1.0;
          const cur = pendingStepDurations.get(action) ?? 0;
          pendingStepDurations.set(
            action,
            Math.min(0.85, cur + durationSec * modeScale)
          );
        },
        applyLighting: (
          lightingId: LightingPreset['id'],
          weatherOverride?: WeatherModeId
        ) => {
          const activeWeather = weatherOverride ?? propsRef.current.weatherMode;
          const baseCfg = computeCelestialLighting(lightingId);
          const weatherState = applyWeatherToLighting(baseCfg, activeWeather);
          const cfg = weatherState.lighting;

          engineState.nightStrength = cfg.nightLightStrength;
          engineState.appliedLightingId = lightingId;
          engineState.appliedWeatherMode = activeWeather;

          skyAndWater.setRainRipple(weatherState.waterRainRipple);
          skyAndWater.updateLighting(cfg);
          liveSkyEnv.update();
          weatherFx.updateWeatherState(
            weatherState,
            propsRef.current.terrain.terrainExaggeration
          );
          atmosphericFx.updateAtmosphere(
            weatherState,
            propsRef.current.terrain.terrainExaggeration
          );
          engineState.cityWorld?.updateAtmosphericLighting(cfg);
          engineState.cityWorld?.updateWeatherSurface(weatherState);

          // At night, use subtle moonlight direction so dark architecture keeps crisp 3D depth!
          const activeDir = cfg.sunDir[1] < -0.02 ? cfg.moonDir : cfg.sunDir;
          activeInitSunDir[0] = activeDir[0];
          activeInitSunDir[1] = activeDir[1];
          activeInitSunDir[2] = activeDir[2];
          if (hwPipeline) {
            hwPipeline.syncLighting(cfg, weatherState.rainIntensity);
          } else {
            const snapX = Math.round(controls.target.x / 16) * 16;
            const snapZ = Math.round(controls.target.z / 16) * 16;
            sunLight.target.position.set(snapX, 0, snapZ);
            sunLight.target.updateMatrixWorld();
            sunLight.position.set(
              snapX + activeDir[0] * 1100,
              Math.max(45, activeDir[1] * 1100),
              snapZ + activeDir[2] * 1100
            );
            sunLight.color.set(cfg.sunColor);
            sunLight.intensity = cfg.sunIntensity;
          }

          hemiLight.color.set(cfg.hemiSkyColor);
          hemiLight.groundColor.set(cfg.hemiGroundColor);
          hemiLight.intensity = cfg.hemiIntensity;

          ambientLight.color.set(cfg.ambientColor);
          ambientLight.intensity = cfg.ambientIntensity;

          fog.color.set(cfg.fogColor);
          fog.density = cfg.fogDensity;
          scene.background = new THREE.Color(cfg.skyZenith);
          scene.environmentIntensity = cfg.envIntensity;
          renderer.toneMappingExposure = cfg.exposure;
          engineState.cityWorld?.updateNightLighting(
            cfg.nightLightStrength,
            (performance.now() - startPerfTime) / 1000
          );
          markSoftwareDirty(2);
        },
        applySpeedMode: (mode: FreeFlightSpeedMode) => {
          if (mode === 'precision') {
            controls.panSpeed = 0.45;
            controls.zoomSpeed = 0.65;
            controls.rotateSpeed = 0.48;
          } else if (mode === 'rapid') {
            controls.panSpeed = 1.85;
            controls.zoomSpeed = 1.72;
            controls.rotateSpeed = 1.05;
          } else {
            controls.panSpeed = 0.95;
            controls.zoomSpeed = 1.08;
            controls.rotateSpeed = 0.72;
          }

          if (engineState.orbitActive) {
            const orbitRevSec =
              mode === 'precision' ? 64 : mode === 'rapid' ? 16 : 36;
            engineState.orbitSpeedRad = (Math.PI * 2) / orbitRevSec;
          }

          if (engineState.flight && !engineState.isSoftwareGl) {
            const fl = engineState.flight;
            const now = performance.now();
            const rawT = Math.min(
              0.999,
              Math.max(0, (now - fl.startTime) / Math.max(1, fl.durationMs))
            );
            const durFactor =
              mode === 'precision' ? 2.6 : mode === 'rapid' ? 0.38 : 1.0;
            const nextDurationMs = Math.max(
              420,
              Math.round(fl.baseDurationMs * durFactor)
            );
            fl.durationMs = nextDurationMs;
            fl.startTime = now - rawT * nextDurationMs;
          }
          markSoftwareDirty(1);
        },
        refreshLabelsNow: () => {
          syncAdaptiveDepthPlanes();
          const labelVis = propsRef.current.terrain.labels;
          const pinnedEntry = buildPinnedWorldLabelEntry(
            propsRef.current.focusedMapTag,
            propsRef.current.terrain.terrainExaggeration
          );
          if (!labelVis.enabled && !pinnedEntry) {
            setProjectedLabels([]);
            return;
          }
          camera.updateMatrixWorld();
          const vp = new THREE.Matrix4().multiplyMatrices(
            camera.projectionMatrix,
            camera.matrixWorldInverse
          );
          const leftInset =
            propsRef.current.drawerOpen && container.clientWidth >= 1024
              ? 372
              : 0;
          setProjectedLabels(
            projectAndCullMapLabels({
              entries: labelCatalogRef.current,
              visibility: labelVis,
              dataDetailLevel: propsRef.current.terrain.dataDetailLevel,
              vpElements: vp.elements,
              cameraPos: camera.position,
              viewportWidth: container.clientWidth,
              viewportHeight: Math.max(
                240,
                container.clientHeight - (engineState.droneTour ? 175 : 0)
              ),
              leftInsetPx: leftInset,
              pinnedEntry,
            })
          );
        },
      };
      engineState.applySpeedMode(propsRef.current.freeFlightSpeedMode);
      engineRef.current = engineState;

      // Cancel automated flight or drone tour if user grabs the 3D scene directly
      const onControlStart = () => {
        cancelScriptedMotionForManualFlight();
      };

      let lastSyncTime = 0;
      const syncCameraToReact = (force = false) => {
        const now = performance.now();
        if (!force && now - lastSyncTime < 90) return;
        lastSyncTime = now;
        const nextCam = targetAndEyeToCameraState(
          controls.target,
          camera.position,
          camera.fov
        );
        propsRef.current.onCameraChange(nextCam);
        const elev = sampleTrueGeodeticElevationAtLatLng(
          nextCam.center.lat,
          nextCam.center.lng
        );
        propsRef.current.onCenterElevationChange(elev);
      };

      const onControlChange = () => {
        // Keep BOTH orbit target AND camera eye strictly above exact rendered terrain triangles & water!
        const exag = propsRef.current.terrain.terrainExaggeration;
        const targetGroundY = Math.max(
          0,
          sampleRenderedTerrainWorldY(
            controls.target.x,
            controls.target.z,
            exag
          )
        );
        if (controls.target.y < targetGroundY + 0.15) {
          controls.target.y = targetGroundY + 0.15;
        }
        enforceCameraAboveTerrain(controls.target, camera.position, exag);
        markSoftwareDirty(1);
        syncCameraToReact(false);
      };

      const onControlEnd = () => {
        markSoftwareDirty(1);
        syncCameraToReact(true);
      };

      controls.addEventListener('start', onControlStart);
      controls.addEventListener('change', onControlChange);
      controls.addEventListener('end', onControlEnd);

      // Raycasting for clicking 3D itinerary markers OR dropping a custom stop on terrain
      const raycaster = new THREE.Raycaster();
      const pointerNdc = new THREE.Vector2();
      let pointerDownX = 0;
      let pointerDownY = 0;

      const onPointerDown = (e: PointerEvent) => {
        pointerDownX = e.clientX;
        pointerDownY = e.clientY;
      };

      const onPointerUp = (e: PointerEvent) => {
        const moveDist = Math.hypot(
          e.clientX - pointerDownX,
          e.clientY - pointerDownY
        );
        if (moveDist > 5) return; // Dragged camera, not a click

        const rect = renderer.domElement.getBoundingClientRect();
        pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
        pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
        raycaster.setFromCamera(pointerNdc, camera);

        const activeCityWorld = engineState.cityWorld;
        if (!activeCityWorld) return;

        // 1. Check 3D itinerary stop markers first
        if (activeCityWorld.markerHitTargets.length > 0) {
          const hits = raycaster.intersectObjects(
            activeCityWorld.markerHitTargets,
            false
          );
          if (hits.length > 0) {
            const stopIndex = hits[0].object.userData?.stopIndex;
            if (
              typeof stopIndex === 'number' &&
              propsRef.current.stops[stopIndex]
            ) {
              const hitStop = propsRef.current.stops[stopIndex];
              if (isCtrlLeftClick(e)) {
                openUrlInNewTab(
                  buildGoogleMapsPlaceUrl({
                    name: hitStop.name,
                    lat: hitStop.lat,
                    lng: hitStop.lng,
                    category: 'landmark',
                  })
                );
                return;
              }
              propsRef.current.onSelectStop(stopIndex, hitStop);
              return;
            }
          }
        }

        // 2. If Pin-Drop mode is active (or Shift+Click), drop a custom itinerary stop right on 3D terrain!
        if (propsRef.current.pinDropMode || e.shiftKey) {
          const terrainHits = raycaster.intersectObject(
            activeCityWorld.terrainMesh,
            false
          );
          if (terrainHits.length > 0) {
            const pt = terrainHits[0].point;
            const ll = worldXZToLatLng(pt.x, pt.z);
            const elev = sampleTrueGeodeticElevationAtLatLng(ll.lat, ll.lng);
            propsRef.current.onDropCustomStop(ll.lat, ll.lng, elev);
          }
        }
      };

      renderer.domElement.addEventListener('pointerdown', onPointerDown);
      renderer.domElement.addEventListener('pointerup', onPointerUp);

      // Window keyboard listeners: WASD + Arrows, Q/E rotate, R/F (plus +/-, [/], PgUp/PgDn) incremental elevation, Shift boost
      const onWindowKeyDown = (e: KeyboardEvent) => {
        if (engineState.droneTour) return;
        if (e.metaKey || e.ctrlKey || e.altKey) return;
        const targetEl = e.target as HTMLElement | null;
        if (
          isEditableElement(targetEl?.tagName, targetEl?.isContentEditable)
        ) {
          return;
        }
        const action = mapKeyboardEventToFlightAction(e.code, e.key);
        if (!action) return;

        if (
          e.code === 'ArrowUp' ||
          e.code === 'ArrowDown' ||
          e.code === 'ArrowLeft' ||
          e.code === 'ArrowRight' ||
          e.code === 'PageUp' ||
          e.code === 'PageDown'
        ) {
          e.preventDefault();
        }

        if (action !== 'boost') {
          cancelScriptedMotionForManualFlight();
        }
        markSoftwareDirty(1);
        if (!heldKeyboardActions.has(action)) {
          heldKeyboardActions.add(action);
          consumedSincePress.delete(action);
          if (action === 'climb' || action === 'descend') {
            // Exact incremental step on initial key press; smooth glide engages if held > 200ms
            pendingDiscreteElevSteps += action === 'climb' ? 1 : -1;
            elevationHoldSince.set(action, performance.now());
          }
          emitActiveActions();
        }
      };

      const onWindowKeyUp = (e: KeyboardEvent) => {
        const action = mapKeyboardEventToFlightAction(e.code, e.key);
        if (!action) return;
        elevationHoldSince.delete(action);
        markSoftwareDirty(1);
        if (heldKeyboardActions.delete(action)) {
          // Ensure quick keyboard taps between frames on horizontal/turn keys still produce a crisp nudge
          if (
            action !== 'boost' &&
            action !== 'climb' &&
            action !== 'descend' &&
            !consumedSincePress.has(action)
          ) {
            const cur = pendingStepDurations.get(action) ?? 0;
            pendingStepDurations.set(action, Math.max(cur, 0.2));
          }
          emitActiveActions();
        }
      };

      const onWindowBlur = () => {
        if (heldKeyboardActions.size > 0 || heldUiActions.size > 0) {
          heldKeyboardActions.clear();
          heldUiActions.clear();
          elevationHoldSince.clear();
          emitActiveActions();
        }
      };

      window.addEventListener('keydown', onWindowKeyDown);
      window.addEventListener('keyup', onWindowKeyUp);
      window.addEventListener('blur', onWindowBlur);

      // Resize observer for crisp full-viewport fit without redundant buffer clears
      let lastW = width;
      let lastH = height;
      const handleResize = () => {
        const w = Math.max(1, container.clientWidth);
        const h = Math.max(1, container.clientHeight);
        if (w === lastW && h === lastH) return;
        lastW = w;
        lastH = h;
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);
        if (hwPipeline) {
          hwPipeline.setSize(w, h, renderer.getPixelRatio());
          if (!isSoftwareGl) {
            hwPipeline.renderFrame(0.016);
          }
        } else if (!isSoftwareGl) {
          renderer.render(scene, camera);
        }
        forceLabelRefreshRef.current = true;
        markSoftwareDirty(1);
      };
      const resizeObserver = new ResizeObserver(handleResize);
      resizeObserver.observe(container);

      // Software-WebGL fence-based frame pacing (prevents headless Chromium main-thread starvation!)
      const glCtx = renderer.getContext();
      let disposed = false;
      let rafId = 0;
      let timerId = 0;
      const startPerfTime = performance.now();
      engineState.startPerfTime = startPerfTime;
      let prevTime = startPerfTime;

      // Initialize night materials & environment intensity immediately
      engineState.applyLighting(propsRef.current.lighting.id);

      let initBuildTimer = 0;
      const runDeferredWorldBuild = () => {
        if (disposed) return;
        const maxAniso = isSoftwareGl
          ? 1
          : renderer.capabilities.getMaxAnisotropy();
        atlas = createCityTextureAtlas(maxAniso);
        const exagNow = propsRef.current.terrain.terrainExaggeration;
        const builtWorld = buildDavaoCityWorld(
          atlas,
          shadowSoftwareGuard,
          exagNow
        );
        appliedExaggerationRef.current = exagNow;
        engineState.cityWorld = builtWorld;
        scene.add(builtWorld.root);
        labelCatalogRef.current = buildWorldMapLabelCatalog(exagNow);
        forceLabelRefreshRef.current = true;
        builtWorld.setWorldLayerVisibility(propsRef.current.terrain.worldLayers);
        skyAndWater.setReefsVisible(
          propsRef.current.terrain.worldLayers.reefsAndBoats
        );
        builtWorld.updateItineraryOverlay(
          propsRef.current.stops,
          propsRef.current.activeStopIndex,
          propsRef.current.lighting,
          propsRef.current.terrain
        );
        hwPipeline?.registerMaterialsUnder(scene);
        engineState.applyLighting(propsRef.current.lighting.id);
        const elapsedSec = (performance.now() - startPerfTime) / 1000;
        builtWorld.updateDynamicElements(
          elapsedSec,
          engineState.nightStrength,
          camera.position
        );
        markSoftwareDirty(2);
      };
      const scheduleDeferredWorldBuild = () => {
        if (disposed) return;
        initBuildTimer = window.setTimeout(runDeferredWorldBuild, 600);
      };
      if (document.readyState === 'complete') {
        scheduleDeferredWorldBuild();
      } else {
        window.addEventListener('load', scheduleDeferredWorldBuild, {
          once: true,
        });
      }

      let renderedFrames = 0;
      let cityRenderedFrames = 0;
      const markFrameComplete = (
        drawnSeq: number,
        drawnLighting: string,
        drawnWeather: string,
        drewCityWorld: boolean
      ) => {
        renderedFrames += 1;
        if (drewCityWorld) {
          cityRenderedFrames += 1;
          if (cityRenderedFrames >= 1) {
            container.dataset.ready = '1';
            (
              window as unknown as { __davaoSceneReady?: boolean }
            ).__davaoSceneReady = true;
          }
        }
        const ll = worldXZToLatLng(controls.target.x, controls.target.z);
        container.dataset.frames = String(renderedFrames);
        container.dataset.cityFrames = String(cityRenderedFrames);
        container.dataset.renderedSeq = String(drawnSeq);
        container.dataset.renderedLighting = drawnLighting;
        container.dataset.renderedWeather = drawnWeather;
        container.dataset.droneTour = engineState.droneTour?.tourId ?? '';
        container.dataset.flying =
          engineState.flight || (engineState.droneTour && !engineState.droneTour.paused)
            ? '1'
            : '0';
        container.dataset.lat = ll.lat.toFixed(5);
        container.dataset.lng = ll.lng.toFixed(5);
      };

      const afterDraw = (
        next: () => void,
        drawnSeq: number,
        drawnLighting: string,
        drawnWeather: string,
        drewCityWorld: boolean
      ) => {
        if (disposed) return;
        if (!isSoftwareGl) {
          markFrameComplete(
            drawnSeq,
            drawnLighting,
            drawnWeather,
            drewCityWorld
          );
          rafId = requestAnimationFrame(next);
          return;
        }
        const pauseMs =
          softwareDirtyFrames > 0 ? 85 : hwPipeline ? 2400 : 520;
        const gl2 = glCtx as WebGL2RenderingContext;
        if (typeof gl2.fenceSync === 'function') {
          const sync = gl2.fenceSync(gl2.SYNC_GPU_COMMANDS_COMPLETE, 0);
          gl2.flush();
          const poll = () => {
            if (disposed) {
              if (sync) gl2.deleteSync(sync);
              return;
            }
            const state = sync ? gl2.getSyncParameter(sync, gl2.SYNC_STATUS) : null;
            if (state === gl2.UNSIGNALED) {
              timerId = window.setTimeout(poll, 12);
            } else {
              if (sync) gl2.deleteSync(sync);
              markFrameComplete(
                drawnSeq,
                drawnLighting,
                drawnWeather,
                drewCityWorld
              );
              timerId = window.setTimeout(next, pauseMs);
            }
          };
          timerId = window.setTimeout(poll, 12);
        } else {
          markFrameComplete(
            drawnSeq,
            drawnLighting,
            drawnWeather,
            drewCityWorld
          );
          timerId = window.setTimeout(next, pauseMs);
        }
      };

      const scratchTarget = new THREE.Vector3();
      const scratchOffset = new THREE.Vector3();
      const scratchDroneEye = new THREE.Vector3();
      const scratchDroneTarget = new THREE.Vector3();
      const scratchVP = new THREE.Matrix4();
      let lastLabelSync = 0;
      let lastTourHudSync = 0;
      let lastCamSig = '';

      const syncAdaptiveDepthPlanes = () => {
        const exag = propsRef.current.terrain.terrainExaggeration;
        const eyeGround = Math.max(
          0,
          sampleRenderedTerrainWorldY(camera.position.x, camera.position.z, exag)
        );
        const eyeClearance = Math.max(0.25, camera.position.y - eyeGround);
        const targetDist = camera.position.distanceTo(controls.target);
        const desiredNear = Math.max(
          0.8,
          Math.min(520, Math.min(eyeClearance, targetDist) * 0.35)
        );
        const desiredFar = Math.max(48000, desiredNear + 48000);
        if (
          Math.abs(camera.near - desiredNear) / camera.near > 0.08 ||
          Math.abs(camera.far - desiredFar) > 250
        ) {
          camera.near = desiredNear;
          camera.far = desiredFar;
          camera.updateProjectionMatrix();
        }
      };

      const stepFrame = () => {
        if (disposed) return;
        const now = performance.now();
        const rawDt = Math.max(0.001, (now - prevTime) / 1000);
        const dt = Math.min(0.05, rawDt);
        const flightDt = Math.min(0.45, rawDt);
        prevTime = now;
        const elapsed = (now - startPerfTime) / 1000;

        const exag = propsRef.current.terrain.terrainExaggeration;

        mergedActions.clear();
        heldKeyboardActions.forEach((a) => {
          if (a === 'climb' || a === 'descend') {
            const since = elevationHoldSince.get(a) ?? now;
            if (now - since >= 85) {
              mergedActions.add(a);
              consumedSincePress.add(a);
            }
          } else {
            mergedActions.add(a);
            consumedSincePress.add(a);
          }
        });
        heldUiActions.forEach((a) => {
          if (a === 'climb' || a === 'descend') {
            const since = elevationHoldSince.get(a) ?? now;
            if (now - since >= 85) {
              mergedActions.add(a);
              consumedSincePress.add(a);
            }
          } else {
            mergedActions.add(a);
            consumedSincePress.add(a);
          }
        });

        if (softwareDirtyFrames > 0) softwareDirtyFrames -= 1;
        const drawnSeq = engineState.camSeq;
        const drawnLighting = engineState.appliedLightingId;
        const drawnWeather = engineState.appliedWeatherMode;
        let activeRollRad = 0;

        // 1. Update Cinematic Drone Tour spline OR smooth itinerary/vista flight OR WASD/Arrow free-flight
        if (engineState.droneTour) {
          const tour = engineState.droneTour;
          const speedScale =
            propsRef.current.freeFlightSpeedMode === 'rapid'
              ? 1.45
              : propsRef.current.freeFlightSpeedMode === 'precision'
              ? 0.65
              : 1.0;

          if (!tour.paused) {
            tour.progress01 += (rawDt * speedScale) / Math.max(8, tour.durationSec);
            if (tour.progress01 >= 1) {
              tour.progress01 = tour.progress01 % 1;
            }
            markSoftwareDirty(1);
          }

          const pose = sampleDroneTourPose(
            tour.tourId,
            tour.progress01,
            exag,
            scratchDroneEye,
            scratchDroneTarget
          );
          controls.target.copy(pose.targetWorld);
          camera.position.copy(pose.eyeWorld);
          if (Math.abs(camera.fov - pose.fov) > 0.05) {
            camera.fov = pose.fov;
            camera.updateProjectionMatrix();
          }
          camera.up.set(0, 1, 0);
          camera.lookAt(pose.targetWorld);
          activeRollRad = (pose.rollDeg * Math.PI) / 180;

          const prevChapter = tour.chapterIndex;
          tour.chapterIndex = pose.chapterIndex;
          if (
            prevChapter !== pose.chapterIndex ||
            now - lastTourHudSync >= 125
          ) {
            lastTourHudSync = now;
            propsRef.current.onDroneTourProgressChange?.({
              tourId: tour.tourId,
              progress01: tour.progress01,
              chapterIndex: pose.chapterIndex,
              paused: tour.paused,
            });
          }
          syncCameraToReact(false);
        } else if (engineState.flight) {
          const fl = engineState.flight;
          const rawT = Math.min(1, (now - fl.startTime) / Math.max(1, fl.durationMs));
          const ease =
            fl.durationMs >= 8000
              ? 0.5 - 0.5 * Math.cos(rawT * Math.PI)
              : rawT < 0.5
              ? 4 * rawT * rawT * rawT
              : 1 - Math.pow(-2 * rawT + 2, 3) / 2;

          scratchTarget.lerpVectors(fl.fromTarget, fl.toTarget, ease);
          scratchTarget.y += Math.sin(rawT * Math.PI) * fl.arcLift;

          const curRange =
            fl.fromRange + (fl.toRange - fl.fromRange) * ease +
            Math.sin(rawT * Math.PI) * fl.arcLift * 1.3;
          const curHeading = normalizeHeading(
            fl.fromHeading + shortestAngleDelta(fl.fromHeading, fl.toHeading) * ease
          );
          const curTilt = fl.fromTilt + (fl.toTilt - fl.fromTilt) * ease;
          const curFov = fl.fromFov + (fl.toFov - fl.fromFov) * ease;

          const hRad = (curHeading * Math.PI) / 180;
          const tiltRad = (Math.max(2, Math.min(86, curTilt)) * Math.PI) / 180;
          const horiz = curRange * Math.sin(tiltRad);
          const vert = curRange * Math.cos(tiltRad);

          controls.target.copy(scratchTarget);
          camera.position.set(
            scratchTarget.x - horiz * Math.sin(hRad),
            Math.max(1.5, scratchTarget.y + vert),
            scratchTarget.z + horiz * Math.cos(hRad)
          );
          enforceCameraAboveTerrain(controls.target, camera.position, exag);
          if (Math.abs(camera.fov - curFov) > 0.05) {
            camera.fov = curFov;
            camera.updateProjectionMatrix();
          }
          controls.update();

          if (rawT >= 1) {
            engineState.flight = null;
            syncCameraToReact(true);
            propsRef.current.onAnimationEnd();
          } else {
            syncCameraToReact(false);
          }
        } else if (
          hasMovementFlightAction(mergedActions) ||
          pendingStepDurations.size > 0 ||
          pendingDiscreteElevSteps !== 0
        ) {
          let movedAny = false;
          const sMode = propsRef.current.freeFlightSpeedMode;
          const boostHeld =
            heldKeyboardActions.has('boost') || heldUiActions.has('boost');

          // Apply exact incremental R / F (or +/-, [/], PgUp/PgDn) elevation steps first
          if (pendingDiscreteElevSteps !== 0) {
            const stepsCount = Math.min(6, Math.abs(pendingDiscreteElevSteps));
            const dir: 1 | -1 = pendingDiscreteElevSteps > 0 ? 1 : -1;
            for (let s = 0; s < stepsCount; s++) {
              const stepped = applyIncrementalElevationStep({
                target: controls.target,
                eye: camera.position,
                direction: dir,
                speedMode: sMode,
                boostActive: boostHeld,
                exaggeration: exag,
                sampleGroundWorldY: sampleRenderedTerrainWorldY,
              });
              controls.target.set(
                stepped.target.x,
                stepped.target.y,
                stepped.target.z
              );
              camera.position.set(stepped.eye.x, stepped.eye.y, stepped.eye.z);
              movedAny = true;
            }
            pendingDiscreteElevSteps = 0;
          }

          if (hasMovementFlightAction(mergedActions)) {
            const nextPose = advanceFreeFlightPose({
              target: controls.target,
              eye: camera.position,
              activeActions: mergedActions,
              dtSeconds: flightDt,
              speedMode: sMode,
              exaggeration: exag,
              sampleGroundWorldY: sampleRenderedTerrainWorldY,
            });
            if (nextPose.moved) {
              controls.target.set(
                nextPose.target.x,
                nextPose.target.y,
                nextPose.target.z
              );
              camera.position.set(
                nextPose.eye.x,
                nextPose.eye.y,
                nextPose.eye.z
              );
              movedAny = true;
            }
          }

          if (pendingStepDurations.size > 0) {
            for (const [act, stepSec] of Array.from(
              pendingStepDurations.entries()
            )) {
              const stepSet = new Set<FreeFlightAction>([act]);
              if (boostHeld) stepSet.add('boost');
              const nextPose = advanceFreeFlightPose({
                target: controls.target,
                eye: camera.position,
                activeActions: stepSet,
                dtSeconds: stepSec,
                speedMode: sMode,
                exaggeration: exag,
                sampleGroundWorldY: sampleRenderedTerrainWorldY,
              });
              if (nextPose.moved) {
                controls.target.set(
                  nextPose.target.x,
                  nextPose.target.y,
                  nextPose.target.z
                );
                camera.position.set(
                  nextPose.eye.x,
                  nextPose.eye.y,
                  nextPose.eye.z
                );
                movedAny = true;
              }
            }
            pendingStepDurations.clear();
          }

          enforceCameraAboveTerrain(controls.target, camera.position, exag);
          controls.update();
          if (movedAny) {
            syncCameraToReact(true);
          }
        } else if (engineState.orbitActive) {
          scratchOffset.subVectors(camera.position, controls.target);
          scratchOffset.applyAxisAngle(
            THREE.Object3D.DEFAULT_UP,
            engineState.orbitSpeedRad * dt
          );
          camera.position.copy(controls.target).add(scratchOffset);
          enforceCameraAboveTerrain(controls.target, camera.position, exag);
          controls.update();
          syncCameraToReact(false);
        } else {
          controls.update();
        }

        // Final unconditional per-frame guard: camera eye can NEVER dip below exact rendered terrain triangle
        const preRenderEyeGroundY = Math.max(
          0,
          sampleRenderedTerrainWorldY(
            camera.position.x,
            camera.position.z,
            exag
          )
        );
        if (camera.position.y < preRenderEyeGroundY + 0.25) {
          camera.position.y = preRenderEyeGroundY + 0.25;
          camera.lookAt(controls.target);
        }

        if (Math.abs(activeRollRad) > 0.0002) {
          camera.rotateZ(activeRollRad);
        }

        // Keep legacy fallback shadow frustum snapped only when CSM is not active
        if (!isSoftwareGl && !hwPipeline) {
          const snapX = Math.round(controls.target.x / 16) * 16;
          const snapZ = Math.round(controls.target.z / 16) * 16;
          if (
            sunLight.target.position.x !== snapX ||
            sunLight.target.position.z !== snapZ
          ) {
            sunLight.target.position.set(snapX, 0, snapZ);
            sunLight.target.updateMatrixWorld();
            sunLight.position.set(
              snapX + activeInitSunDir[0] * 1100,
              Math.max(45, activeInitSunDir[1] * 1100),
              snapZ + activeInitSunDir[2] * 1100
            );
          }
        }

        // 3. Update animated sky dome, ocean ripples, 3D cumulus & sunset sunbeams, tropical rain/mist, Samal ferries & corridor traffic
        skyAndWater.updateFrame(elapsed, camera.position);
        atmosphericFx.updateFrame(elapsed, camera.position);
        weatherFx.updateFrame(elapsed, camera.position);
        if (engineState.cityWorld) {
          engineState.cityWorld.updateNightLighting(
            engineState.nightStrength,
            elapsed
          );
          engineState.cityWorld.updateDynamicElements(
            elapsed,
            engineState.nightStrength,
            camera.position
          );
        }

        const hadCityWorldOnDraw = Boolean(engineState.cityWorld);
        syncAdaptiveDepthPlanes();
        if (hwPipeline) {
          hwPipeline.renderFrame(dt);
        } else {
          renderer.render(scene, camera);
        }

        // 4. Project & collision-cull razor-sharp 3D Map Labels (Places, Resorts, Businesses, Streets, Districts + Pinned Card Tag)
        const labelVis = propsRef.current.terrain.labels;
        const activeFocusTag = propsRef.current.focusedMapTag;
        if (
          (labelVis.enabled || activeFocusTag) &&
          (forceLabelRefreshRef.current || now - lastLabelSync >= 65)
        ) {
          const camSig = `${Math.round(camera.position.x * 2)},${Math.round(camera.position.y * 2)},${Math.round(camera.position.z * 2)},${Math.round(controls.target.x * 2)},${Math.round(controls.target.z * 2)},${propsRef.current.terrain.dataDetailLevel},${container.clientWidth}x${container.clientHeight},${activeFocusTag?.id ?? ''},${engineState.droneTour ? 1 : 0}`;
          if (forceLabelRefreshRef.current || camSig !== lastCamSig) {
            lastLabelSync = now;
            lastCamSig = camSig;
            forceLabelRefreshRef.current = false;
            camera.updateMatrixWorld();
            scratchVP.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
            const leftInset =
              propsRef.current.drawerOpen && container.clientWidth >= 1024 ? 372 : 0;
            const pinnedEntry = buildPinnedWorldLabelEntry(
              activeFocusTag,
              propsRef.current.terrain.terrainExaggeration
            );
            const nextLabels = projectAndCullMapLabels({
              entries: labelCatalogRef.current,
              visibility: labelVis,
              dataDetailLevel: propsRef.current.terrain.dataDetailLevel,
              vpElements: scratchVP.elements,
              cameraPos: camera.position,
              viewportWidth: container.clientWidth,
              viewportHeight: Math.max(
                240,
                container.clientHeight - (engineState.droneTour ? 175 : 0)
              ),
              leftInsetPx: leftInset,
              pinnedEntry,
            });
            setProjectedLabels(nextLabels);
          }
        }

        afterDraw(
          stepFrame,
          drawnSeq,
          drawnLighting,
          drawnWeather,
          hadCityWorldOnDraw
        );
      };

      // Initial true SRTM geodetic elevation readout
      propsRef.current.onCenterElevationChange(
        sampleTrueGeodeticElevationAtLatLng(
          propsRef.current.cameraProp.center.lat,
          propsRef.current.cameraProp.center.lng
        )
      );

      rafId = requestAnimationFrame(stepFrame);

      return () => {
        disposed = true;
        cancelAnimationFrame(rafId);
        clearTimeout(timerId);
        clearTimeout(initBuildTimer);
        window.removeEventListener('load', scheduleDeferredWorldBuild);
        (
          window as unknown as { __davaoSceneReady?: boolean }
        ).__davaoSceneReady = false;
        resizeObserver.disconnect();
        controls.removeEventListener('start', onControlStart);
        controls.removeEventListener('change', onControlChange);
        controls.removeEventListener('end', onControlEnd);
        renderer.domElement.removeEventListener('pointerdown', onPointerDown);
        renderer.domElement.removeEventListener('pointerup', onPointerUp);
        window.removeEventListener('keydown', onWindowKeyDown);
        window.removeEventListener('keyup', onWindowKeyUp);
        window.removeEventListener('blur', onWindowBlur);
        controls.dispose();
        skyAndWater.dispose();
        atmosphericFx.dispose();
        weatherFx.dispose();
        engineState.cityWorld?.dispose();
        atlas?.dispose();
        liveSkyEnv.dispose();
        hwPipeline?.dispose();
        renderer.dispose();
        if (renderer.domElement.parentNode === container) {
          container.removeChild(renderer.domElement);
        }
        engineRef.current = null;
      };
    }, []);

    // Expose imperative camera flight, weather, drone tour & elevation probe methods to App.tsx
    useImperativeHandle(
      ref,
      () => ({
        flyToCamera: (targetCamera: CameraState, durationMillis = 3200) => {
          const eng = engineRef.current;
          if (!eng) return;
          if (eng.droneTour) {
            eng.droneTour = null;
            eng.controls.enabled = true;
            eng.camera.up.set(0, 1, 0);
            propsRef.current.onDroneTourCancel?.();
          }
          const clamped = clampCameraState(targetCamera);
          const curState = targetAndEyeToCameraState(
            eng.controls.target,
            eng.camera.position,
            eng.camera.fov
          );
          const toTarget = new THREE.Vector3();
          const toEye = new THREE.Vector3();
          cameraStateToTargetAndEye(
            clamped,
            propsRef.current.terrain.terrainExaggeration,
            toTarget,
            toEye
          );

          const travelDist = eng.controls.target.distanceTo(toTarget);
          const arcLift = Math.min(55, Math.max(0, travelDist * 0.12));

          eng.orbitActive = false;
          const startMode = propsRef.current.freeFlightSpeedMode;
          const startDurFactor =
            startMode === 'precision' ? 2.6 : startMode === 'rapid' ? 0.38 : 1.0;
          const normalizedBaseMs = Math.max(
            450,
            Math.round(durationMillis / startDurFactor)
          );
          const effDuration = eng.isSoftwareGl
            ? Math.min(durationMillis, 320)
            : Math.max(450, durationMillis);
          mountRef.current?.setAttribute('data-flying', '1');
          eng.flight = {
            startTime: performance.now(),
            durationMs: effDuration,
            baseDurationMs: normalizedBaseMs,
            fromTarget: eng.controls.target.clone(),
            toTarget,
            fromRange: curState.range / WORLD_METERS_PER_UNIT,
            toRange: clamped.range / WORLD_METERS_PER_UNIT,
            fromHeading: curState.heading,
            toHeading: clamped.heading,
            fromTilt: curState.tilt,
            toTilt: clamped.tilt,
            fromFov: curState.fov,
            toFov: clamped.fov,
            arcLift,
          };
          eng.markerDirty();
        },
        setImmediateCamera: (
          targetCamera: CameraState,
          lightingId?: LightingPreset['id']
        ) => {
          const eng = engineRef.current;
          if (!eng) return;
          if (eng.droneTour) {
            eng.droneTour = null;
            eng.controls.enabled = true;
            eng.camera.up.set(0, 1, 0);
            propsRef.current.onDroneTourCancel?.();
          }
          if (lightingId) {
            eng.applyLighting(lightingId, eng.appliedWeatherMode);
          }
          const clamped = clampCameraState(targetCamera);
          eng.flight = null;
          eng.orbitActive = false;
          eng.camSeq += 1;
          mountRef.current?.setAttribute('data-target-seq', String(eng.camSeq));
          mountRef.current?.setAttribute('data-flying', '0');
          cameraStateToTargetAndEye(
            clamped,
            propsRef.current.terrain.terrainExaggeration,
            eng.controls.target,
            eng.camera.position
          );
          eng.camera.fov = clamped.fov;
          eng.camera.updateProjectionMatrix();
          eng.controls.update();
          eng.cityWorld?.updateDynamicElements(
            (performance.now() - eng.startPerfTime) / 1000,
            eng.nightStrength,
            eng.camera.position
          );
          forceLabelRefreshRef.current = true;
          eng.refreshLabelsNow();
          eng.markerDirty(2);
          propsRef.current.onCameraChange(
            targetAndEyeToCameraState(
              eng.controls.target,
              eng.camera.position,
              eng.camera.fov
            )
          );
          propsRef.current.onCenterElevationChange(
            sampleTrueGeodeticElevationAtLatLng(
              clamped.center.lat,
              clamped.center.lng
            )
          );
        },
        applyWeatherImmediate: (
          weatherId: WeatherModeId,
          lightingId?: LightingPreset['id']
        ) => {
          const eng = engineRef.current;
          if (!eng) return;
          eng.applyLighting(
            lightingId ?? propsRef.current.lighting.id,
            weatherId
          );
          eng.camSeq += 1;
          mountRef.current?.setAttribute('data-target-seq', String(eng.camSeq));
          eng.markerDirty(2);
        },
        startDroneTour: (
          tourId: DroneTourId,
          initialProgress01 = 0,
          startPaused = false
        ) => {
          const eng = engineRef.current;
          if (!eng) return;
          const spec = getDroneTourSpec(tourId);
          const clampedU = Math.max(0, Math.min(1, initialProgress01));
          const pose = sampleDroneTourPose(
            spec.id,
            clampedU,
            propsRef.current.terrain.terrainExaggeration
          );
          eng.flight = null;
          eng.orbitActive = false;
          eng.controls.enabled = false;
          eng.droneTour = {
            tourId: spec.id,
            progress01: clampedU,
            durationSec: spec.durationSec,
            paused: startPaused,
            chapterIndex: pose.chapterIndex,
          };
          eng.controls.target.copy(pose.targetWorld);
          eng.camera.position.copy(pose.eyeWorld);
          eng.camera.fov = pose.fov;
          eng.camera.updateProjectionMatrix();
          eng.camera.lookAt(pose.targetWorld);
          eng.cityWorld?.updateDynamicElements(
            (performance.now() - eng.startPerfTime) / 1000,
            eng.nightStrength,
            eng.camera.position
          );
          eng.camSeq += 1;
          mountRef.current?.setAttribute('data-target-seq', String(eng.camSeq));
          mountRef.current?.setAttribute(
            'data-flying',
            startPaused ? '0' : '1'
          );
          forceLabelRefreshRef.current = true;
          eng.refreshLabelsNow();
          eng.markerDirty(2);
          propsRef.current.onCameraChange(pose.cameraState);
          propsRef.current.onDroneTourProgressChange?.({
            tourId: spec.id,
            progress01: clampedU,
            chapterIndex: pose.chapterIndex,
            paused: startPaused,
          });
        },
        setDroneTourPaused: (paused: boolean) => {
          const eng = engineRef.current;
          if (!eng || !eng.droneTour) return;
          eng.droneTour.paused = paused;
          eng.camSeq += 1;
          mountRef.current?.setAttribute('data-target-seq', String(eng.camSeq));
          eng.markerDirty(2);
          propsRef.current.onDroneTourProgressChange?.({
            tourId: eng.droneTour.tourId,
            progress01: eng.droneTour.progress01,
            chapterIndex: eng.droneTour.chapterIndex,
            paused,
          });
        },
        seekDroneTour: (progress01: number) => {
          const eng = engineRef.current;
          if (!eng || !eng.droneTour) return;
          const clampedU = Math.max(0, Math.min(1, progress01));
          const pose = sampleDroneTourPose(
            eng.droneTour.tourId,
            clampedU,
            propsRef.current.terrain.terrainExaggeration
          );
          eng.droneTour.progress01 = clampedU;
          eng.droneTour.chapterIndex = pose.chapterIndex;
          eng.controls.target.copy(pose.targetWorld);
          eng.camera.position.copy(pose.eyeWorld);
          eng.camera.fov = pose.fov;
          eng.camera.updateProjectionMatrix();
          eng.camera.lookAt(pose.targetWorld);
          eng.cityWorld?.updateDynamicElements(
            (performance.now() - eng.startPerfTime) / 1000,
            eng.nightStrength,
            eng.camera.position
          );
          eng.camSeq += 1;
          mountRef.current?.setAttribute('data-target-seq', String(eng.camSeq));
          forceLabelRefreshRef.current = true;
          eng.refreshLabelsNow();
          eng.markerDirty(2);
          propsRef.current.onCameraChange(pose.cameraState);
          propsRef.current.onDroneTourProgressChange?.({
            tourId: eng.droneTour.tourId,
            progress01: clampedU,
            chapterIndex: pose.chapterIndex,
            paused: eng.droneTour.paused,
          });
        },
        stopDroneTour: () => {
          const eng = engineRef.current;
          if (!eng || !eng.droneTour) return;
          eng.droneTour = null;
          eng.controls.enabled = true;
          eng.camera.up.set(0, 1, 0);
          eng.controls.update();
          eng.camSeq += 1;
          mountRef.current?.setAttribute('data-target-seq', String(eng.camSeq));
          mountRef.current?.setAttribute('data-flying', '0');
          eng.markerDirty(2);
        },
        flyAroundCurrent: (durationMillis = 24000) => {
          const eng = engineRef.current;
          if (!eng) return;
          if (eng.droneTour) {
            eng.droneTour = null;
            eng.controls.enabled = true;
            eng.camera.up.set(0, 1, 0);
            propsRef.current.onDroneTourCancel?.();
          }
          eng.flight = null;
          eng.orbitActive = true;
          eng.orbitSpeedRad = (Math.PI * 2) / Math.max(6, durationMillis / 1000);
          eng.markerDirty();
        },
        stopFlight: () => {
          const eng = engineRef.current;
          if (!eng) return;
          eng.flight = null;
          eng.orbitActive = false;
          if (eng.droneTour) {
            eng.droneTour = null;
            eng.controls.enabled = true;
            eng.camera.up.set(0, 1, 0);
          }
          mountRef.current?.setAttribute('data-flying', '0');
          eng.markerDirty();
        },
        startFlightAction: (action: FreeFlightAction) => {
          engineRef.current?.beginAction(action);
        },
        stopFlightAction: (action: FreeFlightAction) => {
          engineRef.current?.endAction(action);
        },
        stepFlightAction: (action: FreeFlightAction, durationSec = 0.24) => {
          engineRef.current?.queueStepAction(action, durationSec);
        },
        probeElevationAt: async (lat: number, lng: number) => {
          const elev = sampleTrueGeodeticElevationAtLatLng(lat, lng);
          propsRef.current.onCenterElevationChange(elev);
          return elev;
        },
      }),
      []
    );

    const activePopoverStop = selectedPopoverStopId
      ? stops.find((s) => s.id === selectedPopoverStopId) ?? null
      : null;
    const activePopoverIndex = activePopoverStop
      ? stops.findIndex((s) => s.id === activePopoverStop.id)
      : -1;

    return (
      <div className="relative w-full h-full overflow-hidden bg-[#070d16]">
        {/* Isolated empty mount div owned strictly by Three.js WebGLRenderer */}
        <div
          ref={mountRef}
          className={`w-full h-full ${pinDropMode ? 'cursor-crosshair' : 'cursor-grab active:cursor-grabbing'}`}
          data-testid="davao-3d-canvas"
          data-speed-mode={freeFlightSpeedMode}
        />

        {/* Crisp, Collision-Culled 3D Projected Map Labels across all 7 granular categories */}
        {(terrain.labels.enabled || Boolean(focusedMapTag)) && projectedLabels.length > 0 && (
          <div
            className="pointer-events-none fixed inset-0 z-10 overflow-hidden select-none"
            data-testid="map-labels-overlay"
            aria-label="Map resort, landmark, park, business, dining, street, and district labels"
          >
            {projectedLabels.map((lbl) => {
              const baseTransform = `translate3d(${lbl.x}px, ${lbl.y}px, 0) translate(-50%, -50%)`;
              const googleMapsUrl = buildGoogleMapsPlaceUrl(lbl);
              const labelTooltip = `${
                lbl.subType ? `${lbl.name} · ${lbl.subType}` : lbl.name
              } (Click to focus · Ctrl+Click for Google Maps)`;

              const handleLabelClick = (
                e: React.MouseEvent<HTMLAnchorElement>
              ) => {
                e.stopPropagation();
                if (isCtrlLeftClick(e)) {
                  // Allow native <a target="_blank"> to open Google Maps in a new tab without moving the 3D camera
                  return;
                }
                e.preventDefault();
                onFocusMapLabel?.(lbl);
              };

              const handleLabelContextMenu = (
                e: React.MouseEvent<HTMLAnchorElement>
              ) => {
                // Support macOS physical Control + Left Click (which dispatches contextmenu with ctrlKey=true)
                if (e.ctrlKey) {
                  e.preventDefault();
                  e.stopPropagation();
                  openUrlInNewTab(googleMapsUrl);
                }
              };

              const pinnedRing = lbl.isPinned
                ? 'z-20 ring-2 ring-amber-400/95 shadow-2xl'
                : '';

              if (lbl.category === 'street') {
                return (
                  <a
                    key={lbl.id}
                    href={googleMapsUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    data-label-category="street"
                    data-pinned-tag={lbl.isPinned ? 'true' : undefined}
                    title={labelTooltip}
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={handleLabelClick}
                    onContextMenu={handleLabelContextMenu}
                    style={{
                      transform: baseTransform,
                      opacity: lbl.opacity,
                    }}
                    className={`pointer-events-auto no-underline absolute top-0 left-0 px-2 py-0.5 rounded bg-[#0c1a17]/90 hover:bg-[#132924] border border-emerald-400/45 text-[10px] font-medium text-emerald-100 tracking-tight whitespace-nowrap shadow-md cursor-pointer transition-colors ${pinnedRing}`}
                  >
                    {lbl.name}
                  </a>
                );
              }

              if (lbl.category === 'district') {
                return (
                  <a
                    key={lbl.id}
                    href={googleMapsUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    data-label-category="district"
                    data-pinned-tag={lbl.isPinned ? 'true' : undefined}
                    title={labelTooltip}
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={handleLabelClick}
                    onContextMenu={handleLabelContextMenu}
                    style={{
                      transform: baseTransform,
                      opacity: lbl.opacity,
                    }}
                    className={`pointer-events-auto no-underline absolute top-0 left-0 px-2.5 py-1 rounded-md bg-[#0a121d]/92 hover:bg-[#142235] border border-violet-300/50 text-[11px] font-display font-bold tracking-wider text-white whitespace-nowrap shadow-lg cursor-pointer transition-colors ${pinnedRing}`}
                  >
                    {lbl.name}
                  </a>
                );
              }

              const styleByCat =
                lbl.category === 'resort'
                  ? {
                      pill: 'bg-[#210d16]/94 hover:bg-[#331423] border-rose-400/60 text-rose-50',
                      dot: 'bg-rose-400',
                    }
                  : lbl.category === 'park'
                  ? {
                      pill: 'bg-[#0b1b13]/94 hover:bg-[#132c20] border-lime-400/55 text-lime-50',
                      dot: 'bg-lime-400',
                    }
                  : lbl.category === 'business'
                  ? {
                      pill: 'bg-[#0b1522]/92 hover:bg-[#13253a] border-sky-400/50 text-sky-50',
                      dot: 'bg-sky-400',
                    }
                  : lbl.category === 'dining'
                  ? {
                      pill: 'bg-[#1d120c]/92 hover:bg-[#2d1c12] border-orange-400/55 text-orange-50',
                      dot: 'bg-orange-400',
                    }
                  : {
                      pill: 'bg-[#0d141e]/94 hover:bg-[#182436] border-amber-400/65 text-white',
                      dot: 'bg-amber-400',
                    };

              return (
                <a
                  key={lbl.id}
                  href={googleMapsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  data-label-category={lbl.category}
                  data-pinned-tag={lbl.isPinned ? 'true' : undefined}
                  title={labelTooltip}
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={handleLabelClick}
                  onContextMenu={handleLabelContextMenu}
                  style={{
                    transform: baseTransform,
                    opacity: lbl.opacity,
                  }}
                  className={`pointer-events-auto no-underline absolute top-0 left-0 rounded-md border whitespace-nowrap inline-flex items-center gap-1.5 shadow-md cursor-pointer transition-colors ${
                    lbl.isPinned
                      ? 'px-2.5 py-1 text-xs font-bold z-20 ring-2 ring-amber-400/95 shadow-2xl'
                      : 'px-2 py-0.5 text-[11px] font-medium'
                  } ${styleByCat.pill}`}
                >
                  <span
                    className={`${lbl.isPinned ? 'w-2 h-2' : 'w-1.5 h-1.5'} rounded-full shrink-0 ${styleByCat.dot}`}
                  />
                  <span>{lbl.name}</span>
                </a>
              );
            })}
          </div>
        )}

        {/* Selected Stop Quick Info Card (solid-translucent, zero backdrop-blur over WebGL) */}
        {activePopoverStop && activePopoverIndex >= 0 && (
          <div
            className="fixed top-4 right-[204px] z-20 w-[260px] rounded-xl bg-[#0b1118]/95 border border-white/15 shadow-2xl p-3.5 text-slate-100"
            role="dialog"
            aria-label={`Stop ${activePopoverIndex + 1} details`}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="text-[11px] font-mono-tabular text-amber-400 font-semibold">
                  Stop {activePopoverIndex + 1} of {stops.length}
                </div>
                <a
                  href={buildGoogleMapsPlaceUrl({
                    name: activePopoverStop.name,
                    lat: activePopoverStop.lat,
                    lng: activePopoverStop.lng,
                    category: 'landmark',
                  })}
                  target="_blank"
                  rel="noopener noreferrer"
                  title={`${activePopoverStop.name} (Ctrl+Click to open in Google Maps)`}
                  onClick={(e) => {
                    if (!isCtrlLeftClick(e)) {
                      e.preventDefault();
                      onFlyToStop(activePopoverIndex);
                    }
                  }}
                  onContextMenu={(e) => {
                    if (e.ctrlKey) {
                      e.preventDefault();
                      openUrlInNewTab(
                        buildGoogleMapsPlaceUrl({
                          name: activePopoverStop.name,
                          lat: activePopoverStop.lat,
                          lng: activePopoverStop.lng,
                          category: 'landmark',
                        })
                      );
                    }
                  }}
                  className="block no-underline text-sm font-display font-semibold text-white hover:text-amber-300 truncate mt-0.5 cursor-pointer transition-colors"
                >
                  {activePopoverStop.name}
                </a>
              </div>
              <button
                type="button"
                onClick={onClosePopover}
                aria-label="Close stop card"
                className="p-1 text-slate-400 hover:text-white rounded cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <p className="text-[11px] text-slate-300 mt-1 leading-snug">
              {activePopoverStop.address}
            </p>
            <div className="mt-2 flex items-center justify-between text-[11px] text-slate-400 font-mono-tabular">
              <span>
                {activePopoverStop.elevationMeters !== undefined
                  ? `Elev ${activePopoverStop.elevationMeters} m`
                  : `${activePopoverStop.lat.toFixed(4)}°N`}
              </span>
              {activePopoverStop.primaryType && (
                <span className="truncate max-w-[130px]">
                  {activePopoverStop.primaryType}
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={() => onFlyToStop(activePopoverIndex)}
              className="mt-2.5 w-full py-1.5 px-3 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
            >
              <Compass className="w-3.5 h-3.5" />
              Focus Camera Here
            </button>
          </div>
        )}
      </div>
    );
  }
);

DavaoCity3DCanvas.displayName = 'DavaoCity3DCanvas';
