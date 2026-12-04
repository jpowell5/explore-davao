import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { PanelLeftClose, PanelLeftOpen, Route } from 'lucide-react';
import {
  DavaoCity3DCanvas,
  type DavaoCity3DHandle,
} from './components/DavaoCity3DCanvas';
import { LeftDrawer } from './components/LeftDrawer';
import { FlightControlDock } from './components/FlightControlDock';
import { FreeFlightPad } from './components/FreeFlightPad';
import { RightControlsDrawer } from './components/RightControlsDrawer';
import {
  CinematicDroneTourDock,
  type ActiveDroneTourUiState,
} from './components/WeatherAndTourControls';
import { ThingsToDoModal } from './components/ThingsToDoModal';
import type { ExplorationArea } from './scene/explorationAreas';
import {
  DRONE_TOUR_ORDER,
  WEATHER_MODE_ORDER,
  getDroneTourSpec,
} from './scene/weatherAndDroneTours';
import {
  AmbientSoundscapeEngine,
  computeSoundscapeWeights,
} from './utils/ambientSoundscape';
import type {
  CameraState,
  DataDetailLevel,
  DavaoLandmark,
  DrawerTab,
  DroneTourId,
  ElevationSample,
  FlightSpeed,
  FocusedMapTag,
  FreeFlightAction,
  FreeFlightSpeedMode,
  ItineraryByDate,
  ItineraryStop,
  LightingPresetId,
  MapLabelVisibility,
  MapModeOption,
  ProjectedMapLabel,
  SavedTrip,
  TerrainSettings,
  VistaPreset,
  WeatherModeId,
  WorldLayerVisibility,
} from './types/explorer';
import {
  DAVAO_VISTA_PRESETS,
  DEFAULT_TERRAIN_SETTINGS,
  INITIAL_CAMERA,
  LIGHTING_PRESETS,
  LIGHTING_PRESET_ORDER,
  buildStopCamera,
  clampCameraState,
  computeDistanceMeters,
  computeFlightDurationMs,
} from './utils/camera';
import {
  flightSpeedToSpeedMode,
  speedModeToFlightSpeed,
} from './utils/flightControls';
import { sampleElevationAtLatLng } from './scene/davaoGeo';
import {
  countEnabledLabelCategories,
  disableAllLabelCategories,
  enableAllLabelCategories,
} from './scene/labelProjection';
import {
  ITINERARY_STORAGE_KEY,
  SAVED_TRIPS_STORAGE_KEY,
  addStopToDate,
  countDestinationStops,
  createCurrentLocationStop,
  deleteSavedTrip,
  ensureCurrentLocationFirst,
  formatLatLngSubtitle,
  getNextFlightTransition,
  getPreviousFlightTransition,
  getTodayDateKey,
  parseItineraries,
  parseSavedTrips,
  removeStopFromDate,
  renameSavedTrip,
  reorderStopInDate,
  saveRouteSequenceAsTrip,
  serializeItineraries,
  serializeSavedTrips,
  updateCurrentLocationInDate,
  updateSavedTripSequence,
} from './utils/itinerary';

const EMPTY_STOPS: ItineraryStop[] = [];

export default function App() {
  const cityRef = useRef<DavaoCity3DHandle | null>(null);

  const [drawerOpen, setDrawerOpen] = useState(() => {
    if (typeof window === 'undefined') return true;
    const d = new URLSearchParams(window.location.search).get('drawer');
    return d === '0' ? false : true;
  });
  const [rightDrawerOpen, setRightDrawerOpen] = useState(() => {
    if (typeof window === 'undefined') return true;
    const r = new URLSearchParams(window.location.search).get('rightDrawer');
    return r === '0' ? false : true;
  });
  const [activeTab, setActiveTab] = useState<DrawerTab>('itinerary');
  const [lightingId, setLightingId] = useState<LightingPresetId>(() => {
    if (typeof window === 'undefined') return 'afternoon';
    const rawQ = new URLSearchParams(window.location.search).get('lighting');
    const q = rawQ === 'dusk' ? 'twilight' : rawQ;
    if (
      q &&
      (LIGHTING_PRESET_ORDER as readonly string[]).includes(q)
    ) {
      return q as LightingPresetId;
    }
    return 'afternoon';
  });
  const [weatherMode, setWeatherMode] = useState<WeatherModeId>(() => {
    if (typeof window === 'undefined') return 'clear-trade-wind';
    const w = new URLSearchParams(window.location.search).get('weather');
    if (w && (WEATHER_MODE_ORDER as readonly string[]).includes(w)) {
      return w as WeatherModeId;
    }
    return 'clear-trade-wind';
  });
  const [activeDroneTour, setActiveDroneTour] =
    useState<ActiveDroneTourUiState | null>(null);
  const lastDroneTourIdRef = useRef<DroneTourId>('downtown-coastal');

  const soundEngineRef = useRef<AmbientSoundscapeEngine | null>(null);
  const [soundEnabled, setSoundEnabled] = useState(false);
  const [soundVolume, setSoundVolume] = useState(0.55);

  const [terrain, setTerrain] = useState<TerrainSettings>(
    DEFAULT_TERRAIN_SETTINGS
  );
  const [camera, setCamera] = useState<CameraState>(() => {
    if (typeof window === 'undefined') return INITIAL_CAMERA;
    const p = new URLSearchParams(window.location.search);
    const lat = Number(p.get('lat'));
    const lng = Number(p.get('lng'));
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || !p.has('lat') || !p.has('lng')) {
      return INITIAL_CAMERA;
    }
    return clampCameraState({
      ...INITIAL_CAMERA,
      center: {
        lat,
        lng,
        altitude: Number(p.get('alt') ?? INITIAL_CAMERA.center.altitude),
      },
      range: Number(p.get('range') ?? INITIAL_CAMERA.range),
      tilt: Number(p.get('tilt') ?? INITIAL_CAMERA.tilt),
      heading: Number(p.get('heading') ?? INITIAL_CAMERA.heading),
    });
  });
  const [isOrbiting, setIsOrbiting] = useState(false);
  const [pinDropMode, setPinDropMode] = useState(false);

  const soundWeights = useMemo(
    () =>
      computeSoundscapeWeights({
        lat: camera.center.lat,
        lng: camera.center.lng,
        eyeAltitudeMeters:
          camera.eyeAltitudeMeters ?? camera.center.altitude + 60,
        weatherMode,
      }),
    [
      camera.center.lat,
      camera.center.lng,
      camera.center.altitude,
      camera.eyeAltitudeMeters,
      weatherMode,
    ]
  );

  // Sync procedural Web Audio ambient soundscape engine whenever camera or weather updates
  useEffect(() => {
    soundEngineRef.current?.updateFromCamera(camera, weatherMode);
  }, [camera, weatherMode]);

  useEffect(() => {
    return () => {
      soundEngineRef.current?.dispose();
      soundEngineRef.current = null;
    };
  }, []);

  const handleToggleSound = useCallback(() => {
    if (!soundEngineRef.current) {
      soundEngineRef.current = new AmbientSoundscapeEngine();
      soundEngineRef.current.setVolume(soundVolume);
    }
    const next = !soundEngineRef.current.isEnabled();
    const ok = soundEngineRef.current.setEnabled(next);
    soundEngineRef.current.updateFromCamera(camera, weatherMode);
    setSoundEnabled(next ? ok : false);
  }, [camera, soundVolume, weatherMode]);

  const handleChangeSoundVolume = useCallback((vol01: number) => {
    setSoundVolume(vol01);
    soundEngineRef.current?.setVolume(vol01);
  }, []);

  const handleStartDroneTour = useCallback(
    (tourId: DroneTourId, initialProgress01 = 0, startPaused = false) => {
      lastDroneTourIdRef.current = tourId;
      setIsOrbiting(false);
      setIsFlying(false);
      setSelectedPopoverStopId(null);
      const spec = getDroneTourSpec(tourId);
      const firstChapter = spec.chapters[0];
      if (firstChapter) {
        setFocusedMapTag({
          id: `tour-${spec.id}`,
          name: firstChapter.title,
          lat: firstChapter.lat,
          lng: firstChapter.lng,
          category: 'landmark',
          subType: spec.name,
        });
      }
      setActiveDroneTour({
        tourId: spec.id,
        progress01: initialProgress01,
        chapterIndex: 0,
        paused: startPaused,
      });
      cityRef.current?.startDroneTour(spec.id, initialProgress01, startPaused);
    },
    []
  );

  const handleStopDroneTour = useCallback(() => {
    setActiveDroneTour(null);
    cityRef.current?.stopDroneTour();
  }, []);

  const handleToggleDroneTourFromHeader = useCallback(() => {
    if (activeDroneTour) {
      handleStopDroneTour();
    } else {
      handleStartDroneTour(lastDroneTourIdRef.current, 0, false);
    }
  }, [activeDroneTour, handleStartDroneTour, handleStopDroneTour]);

  const handleTogglePauseDroneTour = useCallback(() => {
    if (!activeDroneTour) return;
    const nextPaused = !activeDroneTour.paused;
    setActiveDroneTour((prev) =>
      prev ? { ...prev, paused: nextPaused } : null
    );
    cityRef.current?.setDroneTourPaused(nextPaused);
  }, [activeDroneTour]);

  const handleNextDroneTour = useCallback(() => {
    const curId = activeDroneTour?.tourId ?? lastDroneTourIdRef.current;
    const idx = DRONE_TOUR_ORDER.indexOf(curId);
    const nextId = DRONE_TOUR_ORDER[(idx + 1) % DRONE_TOUR_ORDER.length];
    handleStartDroneTour(nextId, 0, false);
  }, [activeDroneTour, handleStartDroneTour]);

  const handleSeekDroneTour = useCallback((progress01: number) => {
    const clamped = Math.max(0, Math.min(1, progress01));
    setActiveDroneTour((prev) =>
      prev ? { ...prev, progress01: clamped } : null
    );
    cityRef.current?.seekDroneTour(clamped);
  }, []);

  const handleDroneTourProgressChange = useCallback(
    (nextState: ActiveDroneTourUiState) => {
      setActiveDroneTour((prev) => {
        if (
          prev &&
          prev.tourId === nextState.tourId &&
          prev.chapterIndex !== nextState.chapterIndex
        ) {
          const spec = getDroneTourSpec(nextState.tourId);
          const ch = spec.chapters[nextState.chapterIndex];
          if (ch) {
            setFocusedMapTag({
              id: `tour-${spec.id}-${nextState.chapterIndex}`,
              name: ch.title,
              lat: ch.lat,
              lng: ch.lng,
              category: 'landmark',
              subType: spec.name,
            });
          }
        }
        return nextState;
      });
    },
    []
  );

  const handleDroneTourCancel = useCallback(() => {
    setActiveDroneTour(null);
  }, []);

  useEffect(() => {
    const win = window as Window & {
      __setDavaoCamera?: (
        next: Partial<CameraState> & {
          lat?: number;
          lng?: number;
          drawer?: boolean;
          rightDrawer?: boolean;
          lighting?: LightingPresetId;
          weather?: WeatherModeId;
        }
      ) => void;
      __setDavaoLighting?: (preset: LightingPresetId) => void;
      __setDavaoWeather?: (mode: WeatherModeId) => void;
      __startDavaoDroneTour?: (
        tourId: DroneTourId,
        progress01?: number,
        paused?: boolean
      ) => void;
      __stopDavaoDroneTour?: () => void;
    };
    win.__setDavaoLighting = (preset) => {
      const norm = (preset as string) === 'dusk' ? 'twilight' : preset;
      if ((LIGHTING_PRESET_ORDER as readonly string[]).includes(norm)) {
        setLightingId(norm as LightingPresetId);
      }
    };
    win.__setDavaoWeather = (mode) => {
      if ((WEATHER_MODE_ORDER as readonly string[]).includes(mode)) {
        setWeatherMode(mode);
        cityRef.current?.applyWeatherImmediate(mode);
      }
    };
    win.__startDavaoDroneTour = (tourId, progress01 = 0, paused = false) => {
      if ((DRONE_TOUR_ORDER as readonly string[]).includes(tourId)) {
        handleStartDroneTour(tourId, progress01, paused);
      }
    };
    win.__stopDavaoDroneTour = () => {
      handleStopDroneTour();
    };
    win.__setDavaoCamera = (next) => {
      if (typeof next.drawer === 'boolean') {
        setDrawerOpen(next.drawer);
      }
      if (typeof next.rightDrawer === 'boolean') {
        setRightDrawerOpen(next.rightDrawer);
      }
      const normLighting =
        (next.lighting as string | undefined) === 'dusk'
          ? ('twilight' as LightingPresetId)
          : next.lighting;
      if (
        normLighting &&
        (LIGHTING_PRESET_ORDER as readonly string[]).includes(normLighting)
      ) {
        setLightingId(normLighting);
      }
      if (
        next.weather &&
        (WEATHER_MODE_ORDER as readonly string[]).includes(next.weather)
      ) {
        setWeatherMode(next.weather);
        cityRef.current?.applyWeatherImmediate(next.weather, normLighting);
      }
      const target = clampCameraState({
        ...INITIAL_CAMERA,
        ...next,
        center: {
          lat: next.lat ?? next.center?.lat ?? INITIAL_CAMERA.center.lat,
          lng: next.lng ?? next.center?.lng ?? INITIAL_CAMERA.center.lng,
          altitude: next.center?.altitude ?? 8,
        },
      });
      setActiveDroneTour(null);
      cityRef.current?.stopFlight();
      setIsFlying(false);
      setIsOrbiting(false);
      setCamera(target);
      cityRef.current?.setImmediateCamera(target, normLighting);
    };
    return () => {
      delete win.__setDavaoCamera;
      delete win.__setDavaoLighting;
      delete win.__setDavaoWeather;
      delete win.__startDavaoDroneTour;
      delete win.__stopDavaoDroneTour;
    };
  }, [handleStartDroneTour, handleStopDroneTour]);

  const [selectedDate, setSelectedDate] = useState<string>(() =>
    getTodayDateKey()
  );
  const [itineraries, setItineraries] = useState<ItineraryByDate>(() => {
    if (typeof window === 'undefined') return {};
    return parseItineraries(window.localStorage.getItem(ITINERARY_STORAGE_KEY));
  });
  const [savedTrips, setSavedTrips] = useState<SavedTrip[]>(() => {
    if (typeof window === 'undefined') return [];
    return parseSavedTrips(window.localStorage.getItem(SAVED_TRIPS_STORAGE_KEY));
  });
  const [activeTripId, setActiveTripId] = useState<string | null>(null);
  const [routeOverlayActive, setRouteOverlayActive] = useState(true);
  const [routeViewDrawerOpen, setRouteViewDrawerOpen] = useState(true);

  const [activeStopIndex, setActiveStopIndex] = useState(0);
  const [selectedPopoverStopId, setSelectedPopoverStopId] = useState<
    string | null
  >(null);
  const [isFlying, setIsFlying] = useState(false);
  const [flightSpeed, setFlightSpeed] = useState<FlightSpeed>('normal');
  const [freeFlightSpeedMode, setFreeFlightSpeedMode] =
    useState<FreeFlightSpeedMode>('cruise');
  const [activeFlightActions, setActiveFlightActions] = useState<
    FreeFlightAction[]
  >([]);

  const handleChangeFreeFlightSpeedMode = useCallback(
    (mode: FreeFlightSpeedMode) => {
      setFreeFlightSpeedMode(mode);
      setFlightSpeed(speedModeToFlightSpeed(mode));
    },
    []
  );

  const handleChangeFlightSpeed = useCallback((speed: FlightSpeed) => {
    setFlightSpeed(speed);
    setFreeFlightSpeedMode(flightSpeedToSpeedMode(speed));
  }, []);

  const [centerElevationMeters, setCenterElevationMeters] = useState<
    number | null
  >(null);
  const [isProbingElevation, setIsProbingElevation] = useState(false);
  const [elevationProfile, setElevationProfile] = useState<ElevationSample[]>(
    []
  );
  const [thingsToDoArea, setThingsToDoArea] =
    useState<ExplorationArea | null>(null);
  const [focusedMapTag, setFocusedMapTag] =
    useState<FocusedMapTag | null>(null);

  const [currentOriginStop, setCurrentOriginStop] = useState<ItineraryStop>(() => {
    const startLat = camera.center.lat;
    const startLng = camera.center.lng;
    const startElev = Math.max(
      0,
      Math.round(
        sampleElevationAtLatLng(
          startLat,
          startLng,
          DEFAULT_TERRAIN_SETTINGS.terrainExaggeration
        )
      )
    );
    return createCurrentLocationStop({
      lat: startLat,
      lng: startLng,
      elevationMeters: startElev,
    });
  });
  const [currentLocationNote, setCurrentLocationNote] = useState<string | null>(
    null
  );
  const noteTimerRef = useRef<number | null>(null);

  const flashCurrentLocationNote = useCallback((msg: string) => {
    setCurrentLocationNote(msg);
    if (noteTimerRef.current !== null) {
      window.clearTimeout(noteTimerRef.current);
    }
    noteTimerRef.current = window.setTimeout(() => {
      setCurrentLocationNote(null);
      noteTimerRef.current = null;
    }, 3600);
  }, []);

  useEffect(() => {
    return () => {
      if (noteTimerRef.current !== null) {
        window.clearTimeout(noteTimerRef.current);
      }
    };
  }, []);

  const rawDateStops = itineraries[selectedDate] ?? EMPTY_STOPS;
  const stops = useMemo(
    () => ensureCurrentLocationFirst(rawDateStops, currentOriginStop),
    [rawDateStops, currentOriginStop]
  );
  const destinationCount = countDestinationStops(stops);
  const activeMapStops =
    routeOverlayActive && destinationCount > 0 ? stops : EMPTY_STOPS;
  const activeLighting = LIGHTING_PRESETS[lightingId];

  const handleElevationProfileChange = useCallback(
    (samples: ElevationSample[]) => {
      setElevationProfile((prev) =>
        prev.length === 0 && samples.length === 0 ? prev : samples
      );
    },
    []
  );

  // Persist user itineraries locally
  useEffect(() => {
    try {
      window.localStorage.setItem(
        ITINERARY_STORAGE_KEY,
        serializeItineraries(itineraries)
      );
    } catch {
      // Ignore storage quota errors
    }
  }, [itineraries]);

  // Persist named saved trips locally
  useEffect(() => {
    try {
      window.localStorage.setItem(
        SAVED_TRIPS_STORAGE_KEY,
        serializeSavedTrips(savedTrips)
      );
    } catch {
      // Ignore storage quota errors
    }
  }, [savedTrips]);

  // Keep activeStopIndex valid whenever date or stop list changes
  useEffect(() => {
    if (destinationCount === 0) {
      setActiveStopIndex(0);
      setSelectedPopoverStopId(null);
    } else if (activeStopIndex >= stops.length) {
      setActiveStopIndex(stops.length - 1);
    }
  }, [destinationCount, stops.length, activeStopIndex]);

  const handleSelectDate = useCallback((dateKey: string) => {
    setSelectedDate(dateKey);
    setActiveStopIndex(0);
    setSelectedPopoverStopId(null);
    setIsFlying(false);
  }, []);

  const flyToStopIndex = useCallback(
    (
      targetIndex: number,
      fromIndex: number | null,
      overrideStops?: ItineraryStop[]
    ) => {
      const list = overrideStops ?? stops;
      const destination = list[targetIndex];
      if (!destination) return;
      const origin =
        fromIndex !== null && fromIndex !== targetIndex
          ? list[fromIndex] ?? null
          : null;

      if (destinationCount > 0 || (overrideStops && countDestinationStops(overrideStops) > 0)) {
        setRouteOverlayActive(true);
      }
      setIsOrbiting(false);
      setActiveStopIndex(targetIndex);
      if (destinationCount > 0 || (overrideStops && countDestinationStops(overrideStops) > 0)) {
        setSelectedPopoverStopId(destination.id);
      }
      setFocusedMapTag({
        id: `stop-${destination.id}`,
        name: destination.name,
        lat: destination.lat,
        lng: destination.lng,
        category: 'landmark',
        subType: destination.primaryType,
      });
      setIsFlying(true);

      if (origin && computeDistanceMeters(camera.center, origin) > 140) {
        const startCam = buildStopCamera(
          origin,
          null,
          terrain.markerElevationOffset
        );
        cityRef.current?.setImmediateCamera(startCam);
      }

      const targetCamera = buildStopCamera(
        destination,
        origin,
        terrain.markerElevationOffset
      );
      const durationMs = computeFlightDurationMs(
        flightSpeed,
        origin ?? camera.center,
        destination
      );
      cityRef.current?.flyToCamera(targetCamera, durationMs);
    },
    [
      stops,
      destinationCount,
      terrain.markerElevationOffset,
      flightSpeed,
      camera.center,
    ]
  );

  const applyUpdatedCurrentOrigin = useCallback(
    (nextOrigin: ItineraryStop, noteText: string, flyThere = false) => {
      setCurrentOriginStop(nextOrigin);
      setItineraries((prev) =>
        updateCurrentLocationInDate(prev, selectedDate, nextOrigin)
      );
      setFocusedMapTag({
        id: `stop-${nextOrigin.id}`,
        name: nextOrigin.name,
        lat: nextOrigin.lat,
        lng: nextOrigin.lng,
        category: 'landmark',
        subType: nextOrigin.address,
      });
      flashCurrentLocationNote(noteText);
      if (flyThere) {
        const cam = buildStopCamera(
          nextOrigin,
          null,
          terrain.markerElevationOffset
        );
        setIsOrbiting(false);
        setIsFlying(true);
        cityRef.current?.flyToCamera(cam, 1800);
      }
    },
    [selectedDate, terrain.markerElevationOffset, flashCurrentLocationNote]
  );

  const handleSetCurrentLocationFromView = useCallback(() => {
    const lat = camera.center.lat;
    const lng = camera.center.lng;
    const elev = Math.max(
      0,
      Math.round(
        sampleElevationAtLatLng(lat, lng, terrain.terrainExaggeration)
      )
    );
    const nextOrigin = createCurrentLocationStop({
      lat,
      lng,
      elevationMeters: elev,
      address: formatLatLngSubtitle(lat, lng, 'Current Map View'),
    });
    applyUpdatedCurrentOrigin(nextOrigin, 'Set to current 3D map view', false);
  }, [camera.center.lat, camera.center.lng, terrain.terrainExaggeration, applyUpdatedCurrentOrigin]);

  const handleUseGpsForCurrentLocation = useCallback(() => {
    const fallbackToView = (reason: string) => {
      const lat = camera.center.lat;
      const lng = camera.center.lng;
      const elev = Math.max(
        0,
        Math.round(
          sampleElevationAtLatLng(lat, lng, terrain.terrainExaggeration)
        )
      );
      const nextOrigin = createCurrentLocationStop({
        lat,
        lng,
        elevationMeters: elev,
        address: formatLatLngSubtitle(lat, lng, 'Current Map View'),
      });
      applyUpdatedCurrentOrigin(nextOrigin, reason, false);
    };

    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      fallbackToView('GPS unavailable · using current 3D view');
      return;
    }

    flashCurrentLocationNote('Locating via GPS...');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const { latitude, longitude } = pos.coords;
        const inDavaoWorld =
          latitude >= 6.88 &&
          latitude <= 7.52 &&
          longitude >= 125.25 &&
          longitude <= 125.91;
        if (!inDavaoWorld) {
          fallbackToView('Outside Davao 3D region · using map view');
          return;
        }
        const elev = Math.max(
          0,
          Math.round(
            sampleElevationAtLatLng(
              latitude,
              longitude,
              terrain.terrainExaggeration
            )
          )
        );
        const gpsOrigin = createCurrentLocationStop({
          lat: latitude,
          lng: longitude,
          elevationMeters: elev,
          address: formatLatLngSubtitle(latitude, longitude, 'GPS Location'),
        });
        applyUpdatedCurrentOrigin(gpsOrigin, 'Updated from device GPS', true);
      },
      () => {
        fallbackToView('GPS permission off · using current 3D view');
      },
      { enableHighAccuracy: true, timeout: 6000, maximumAge: 60000 }
    );
  }, [
    camera.center.lat,
    camera.center.lng,
    terrain.terrainExaggeration,
    applyUpdatedCurrentOrigin,
    flashCurrentLocationNote,
  ]);

  const handleAddStop = useCallback(
    (stop: ItineraryStop) => {
      const originForDate = stops[0];
      const nextItineraries = addStopToDate(
        itineraries,
        selectedDate,
        stop,
        originForDate
      );
      const nextStops = nextItineraries[selectedDate] ?? [];
      setItineraries(nextItineraries);
      setRouteOverlayActive(true);
      setFocusedMapTag({
        id: `stop-${stop.id}`,
        name: stop.name,
        lat: stop.lat,
        lng: stop.lng,
        category: 'landmark',
        subType: stop.primaryType,
      });

      const newIndex = nextStops.length - 1;
      const prevStop = newIndex > 0 ? nextStops[newIndex - 1] : null;
      const nextCamera = buildStopCamera(
        stop,
        prevStop,
        terrain.markerElevationOffset
      );
      setIsOrbiting(false);
      setActiveStopIndex(destinationCount === 0 ? 0 : activeStopIndex);
      cityRef.current?.flyToCamera(
        nextCamera,
        flightSpeed === 'scenic'
          ? 6800
          : flightSpeed === 'quick'
          ? 900
          : 2200
      );
    },
    [
      stops,
      destinationCount,
      itineraries,
      selectedDate,
      terrain.markerElevationOffset,
      activeStopIndex,
      flightSpeed,
    ]
  );

  const handleDropCustomStop = useCallback(
    (lat: number, lng: number, elevationMeters: number) => {
      const isSamal = lng > 125.668;
      const isMalagos = lng < 125.49 && lat > 7.13;
      const stopNum = destinationCount + 1;
      const customStop: ItineraryStop = {
        id: `custom-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        placeId: `custom-${lat.toFixed(4)}-${lng.toFixed(4)}`,
        name: isSamal
          ? `Samal Pin #${stopNum}`
          : isMalagos
          ? `Malagos Pin #${stopNum}`
          : `Davao Pin #${stopNum}`,
        address: `${lat.toFixed(4)}° N, ${lng.toFixed(4)}° E`,
        lat,
        lng,
        elevationMeters,
        primaryType: 'Custom 3D Map Pin',
      };
      setPinDropMode(false);
      handleAddStop(customStop);
    },
    [destinationCount, handleAddStop]
  );

  const handleRemoveStop = useCallback(
    (stopId: string) => {
      setItineraries((prev) => removeStopFromDate(prev, selectedDate, stopId));
      if (selectedPopoverStopId === stopId) {
        setSelectedPopoverStopId(null);
      }
    },
    [selectedDate, selectedPopoverStopId]
  );

  const handleReorderStop = useCallback(
    (fromIndex: number, toIndex: number) => {
      setRouteOverlayActive(true);
      setItineraries((prev) =>
        reorderStopInDate(prev, selectedDate, fromIndex, toIndex)
      );
      if (activeStopIndex === fromIndex) {
        setActiveStopIndex(toIndex);
      }
    },
    [selectedDate, activeStopIndex]
  );

  const handleExitRouteMode = useCallback(() => {
    setRouteOverlayActive(false);
    setSelectedPopoverStopId(null);
    setIsFlying(false);
    cityRef.current?.stopFlight();
  }, []);

  const handleResumeRouteMode = useCallback(() => {
    setRouteOverlayActive(true);
  }, []);

  const handleEnableRouteView = useCallback(() => {
    setRouteOverlayActive(true);
    setTerrain((prev) =>
      prev.worldLayers.itineraryRoute && prev.showRoutePath
        ? prev
        : {
            ...prev,
            showRoutePath: true,
            worldLayers: { ...prev.worldLayers, itineraryRoute: true },
          }
    );
    if (destinationCount === 0) {
      setDrawerOpen(true);
      setActiveTab('itinerary');
    }
  }, [destinationCount]);

  const handleSaveTrip = useCallback(
    (tripName?: string) => {
      if (destinationCount === 0) return;
      const res = saveRouteSequenceAsTrip(savedTrips, {
        name: tripName,
        dateKey: selectedDate,
        stops,
      });
      if (res.created) {
        setSavedTrips(res.trips);
        setActiveTripId(res.created.id);
        setRouteOverlayActive(true);
      }
    },
    [savedTrips, selectedDate, stops, destinationCount]
  );

  const handleUpdateActiveTrip = useCallback(() => {
    if (!activeTripId || destinationCount === 0) return;
    setSavedTrips((prev) =>
      updateSavedTripSequence(prev, activeTripId, stops, selectedDate)
    );
  }, [activeTripId, stops, destinationCount, selectedDate]);

  const handleLoadSavedTrip = useCallback(
    (trip: SavedTrip) => {
      const normalizedStops = ensureCurrentLocationFirst(
        trip.stops.map((s) => ({ ...s })),
        currentOriginStop
      );
      setCurrentOriginStop(normalizedStops[0]);
      setItineraries((prev) => ({
        ...prev,
        [trip.dateKey]: normalizedStops,
      }));
      setSelectedDate(trip.dateKey);
      setActiveTripId(trip.id);
      setRouteOverlayActive(true);
      setActiveStopIndex(0);
      if (normalizedStops.length > 0) {
        flyToStopIndex(0, null, normalizedStops);
      }
    },
    [currentOriginStop, flyToStopIndex]
  );

  const handleRenameSavedTrip = useCallback(
    (tripId: string, nextName: string) => {
      setSavedTrips((prev) => renameSavedTrip(prev, tripId, nextName));
    },
    []
  );

  const handleDeleteSavedTrip = useCallback((tripId: string) => {
    setSavedTrips((prev) => deleteSavedTrip(prev, tripId));
    setActiveTripId((prev) => (prev === tripId ? null : prev));
  }, []);

  // Sequential Play Button: flies 1 (Current Location) -> 2 on first press, 2 -> 3 on second press, etc.
  const handlePlayNext = useCallback(() => {
    if (destinationCount === 0) return;
    const transition = getNextFlightTransition(activeStopIndex, stops.length);
    if (!transition) return;
    flyToStopIndex(transition.toIndex, transition.fromIndex);
  }, [destinationCount, activeStopIndex, stops.length, flyToStopIndex]);

  const handlePlayPrevious = useCallback(() => {
    if (destinationCount === 0) return;
    const transition = getPreviousFlightTransition(activeStopIndex, stops.length);
    if (!transition) return;
    flyToStopIndex(transition.toIndex, transition.fromIndex);
  }, [destinationCount, activeStopIndex, stops.length, flyToStopIndex]);

  const handleStopFlight = useCallback(() => {
    setIsFlying(false);
    setIsOrbiting(false);
    cityRef.current?.stopFlight();
  }, []);

  const handleFocusStop = useCallback(
    (index: number) => {
      flyToStopIndex(index, activeStopIndex);
    },
    [flyToStopIndex, activeStopIndex]
  );

  const handleSelectPreset = useCallback(
    (preset: VistaPreset) => {
      setIsOrbiting(false);
      setIsFlying(true);
      setSelectedPopoverStopId(null);
      setFocusedMapTag(
        preset.focusTag ?? {
          id: `preset-${preset.id}`,
          name: preset.name,
          lat: preset.camera.center.lat,
          lng: preset.camera.center.lng,
          category: 'landmark',
          subType: preset.subtitle,
        }
      );
      const durationMs =
        flightSpeed === 'scenic'
          ? Math.max(preset.durationMillis * 2.8, 9800)
          : flightSpeed === 'quick'
          ? Math.max(850, Math.round(preset.durationMillis * 0.36))
          : preset.durationMillis;
      cityRef.current?.flyToCamera(preset.camera, durationMs);
    },
    [flightSpeed]
  );

  const handleFlySamalVista = useCallback(() => {
    const samalPreset =
      DAVAO_VISTA_PRESETS.find((p) => p.id === 'samal-vista') ??
      DAVAO_VISTA_PRESETS[0];
    handleSelectPreset(samalPreset);
  }, [handleSelectPreset]);

  const handleFlySamalBridge = useCallback(() => {
    const bridgePreset = DAVAO_VISTA_PRESETS.find(
      (p) => p.id === 'samal-davao-bridge'
    );
    if (bridgePreset) handleSelectPreset(bridgePreset);
  }, [handleSelectPreset]);

  const handleFlyDowntownVista = useCallback(() => {
    const downtownPreset = DAVAO_VISTA_PRESETS.find(
      (p) => p.id === 'davao-downtown'
    );
    if (downtownPreset) handleSelectPreset(downtownPreset);
  }, [handleSelectPreset]);

  const handleFlyMalagosVista = useCallback(() => {
    const malagosPreset = DAVAO_VISTA_PRESETS.find(
      (p) => p.id === 'malagos-highlands'
    );
    if (malagosPreset) handleSelectPreset(malagosPreset);
  }, [handleSelectPreset]);

  const handleFlyTagumVista = useCallback(() => {
    const tagumPreset = DAVAO_VISTA_PRESETS.find(
      (p) => p.id === 'tagum-city-vista'
    );
    if (tagumPreset) handleSelectPreset(tagumPreset);
  }, [handleSelectPreset]);

  const handleFaceWestSunset = useCallback(() => {
    const westPreset =
      DAVAO_VISTA_PRESETS.find((p) => p.id === 'west-sunset-apo') ??
      DAVAO_VISTA_PRESETS[0];
    handleSelectPreset(westPreset);
  }, [handleSelectPreset]);

  const handleUpdateCameraImmediate = useCallback(
    (partial: {
      altitude?: number;
      range?: number;
      tilt?: number;
      heading?: number;
      fov?: number;
    }) => {
      setIsOrbiting(false);
      setIsFlying(false);
      const next = clampCameraState({
        ...camera,
        center: {
          ...camera.center,
          altitude: partial.altitude ?? camera.center.altitude,
        },
        range: partial.range ?? camera.range,
        tilt: partial.tilt ?? camera.tilt,
        heading: partial.heading ?? camera.heading,
        fov: partial.fov ?? camera.fov,
      });
      cityRef.current?.setImmediateCamera(next);
    },
    [camera]
  );

  const handleToggleOrbit = useCallback(() => {
    if (isOrbiting) {
      setIsOrbiting(false);
      cityRef.current?.stopFlight();
    } else {
      setIsOrbiting(true);
      setIsFlying(false);
      cityRef.current?.flyAroundCurrent(
        flightSpeed === 'scenic'
          ? 64000
          : flightSpeed === 'quick'
          ? 16000
          : 36000
      );
    }
  }, [isOrbiting, flightSpeed]);

  const handleChangeMapMode = useCallback((mapMode: MapModeOption) => {
    setTerrain((prev) => ({
      ...prev,
      mapMode,
      labels:
        mapMode === 'SATELLITE'
          ? disableAllLabelCategories()
          : countEnabledLabelCategories({ ...prev.labels, enabled: true }) > 0
          ? { ...prev.labels, enabled: true }
          : enableAllLabelCategories(),
    }));
  }, []);

  const handleChangeLabels = useCallback(
    (partial: Partial<MapLabelVisibility>) => {
      setTerrain((prev) => {
        const nextLabels = { ...prev.labels, ...partial };
        return {
          ...prev,
          mapMode: nextLabels.enabled ? 'HYBRID' : 'SATELLITE',
          labels: nextLabels,
        };
      });
    },
    []
  );

  const handleFocusMapLabel = useCallback(
    (label: ProjectedMapLabel) => {
      setIsOrbiting(false);
      setIsFlying(true);
      setFocusedMapTag({
        id: label.id,
        name: label.name,
        lat: label.lat,
        lng: label.lng,
        category: label.category,
        subType: label.subType,
      });
      const groundElev = Math.max(
        0,
        sampleElevationAtLatLng(
          label.lat,
          label.lng,
          terrain.terrainExaggeration
        )
      );
      cityRef.current?.flyToCamera(
        clampCameraState({
          center: {
            lat: label.lat,
            lng: label.lng,
            altitude: groundElev + 24,
          },
          range: label.category === 'district' ? 2200 : 420,
          heading: 42,
          tilt: 62,
          roll: 0,
          fov: 42,
        }),
        flightSpeed === 'scenic'
          ? 8600
          : flightSpeed === 'quick'
          ? 900
          : 2400
      );
    },
    [terrain.terrainExaggeration, flightSpeed]
  );

  const handlePreviewPlace = useCallback(
    (place: DavaoLandmark) => {
      setIsOrbiting(false);
      setIsFlying(true);
      setSelectedPopoverStopId(null);
      const tagCategory =
        place.category === 'food'
          ? 'dining'
          : place.category === 'nature'
          ? 'park'
          : place.primaryType.toLowerCase().includes('resort')
          ? 'resort'
          : place.primaryType.toLowerCase().includes('business') ||
            place.primaryType.toLowerCase().includes('market')
          ? 'business'
          : 'landmark';
      setFocusedMapTag({
        id: `place-${place.id}`,
        name: place.name,
        lat: place.lat,
        lng: place.lng,
        category: tagCategory,
        subType: place.primaryType,
      });
      const groundElev = Math.max(
        0,
        sampleElevationAtLatLng(
          place.lat,
          place.lng,
          terrain.terrainExaggeration
        )
      );
      cityRef.current?.flyToCamera(
        clampCameraState({
          center: {
            lat: place.lat,
            lng: place.lng,
            altitude: groundElev + 22,
          },
          range: 420,
          heading: 42,
          tilt: 62,
          roll: 0,
          fov: 42,
        }),
        flightSpeed === 'scenic'
          ? 7600
          : flightSpeed === 'quick'
          ? 880
          : 2300
      );
    },
    [terrain.terrainExaggeration, flightSpeed]
  );

  const handleChangeTerrain = useCallback((next: Partial<TerrainSettings>) => {
    setTerrain((prev) => ({ ...prev, ...next }));
  }, []);

  const handleChangeDataDetailLevel = useCallback((level: DataDetailLevel) => {
    setTerrain((prev) => ({ ...prev, dataDetailLevel: level }));
  }, []);

  const handleChangeWorldLayers = useCallback(
    (partial: Partial<WorldLayerVisibility>) => {
      setTerrain((prev) => {
        const nextWorldLayers = { ...prev.worldLayers, ...partial };
        return {
          ...prev,
          showRoutePath:
            partial.itineraryRoute !== undefined
              ? partial.itineraryRoute
              : prev.showRoutePath,
          worldLayers: nextWorldLayers,
        };
      });
    },
    []
  );

  const handleProbeElevation = useCallback(async () => {
    setIsProbingElevation(true);
    try {
      await cityRef.current?.probeElevationAt(
        camera.center.lat,
        camera.center.lng
      );
    } finally {
      setIsProbingElevation(false);
    }
  }, [camera.center.lat, camera.center.lng]);

  const handleCycleLighting = useCallback(() => {
    const idx = LIGHTING_PRESET_ORDER.indexOf(lightingId);
    const next = LIGHTING_PRESET_ORDER[(idx + 1) % LIGHTING_PRESET_ORDER.length];
    setLightingId(next);
  }, [lightingId]);

  const handleRiseUp = useCallback(() => {
    const stepAlt = flightSpeed === 'quick' ? 420 : flightSpeed === 'scenic' ? 140 : 240;
    const stepRange = flightSpeed === 'quick' ? 3600 : flightSpeed === 'scenic' ? 1200 : 2200;
    const dur = flightSpeed === 'quick' ? 580 : flightSpeed === 'scenic' ? 2200 : 1200;
    const next = clampCameraState({
      ...camera,
      center: {
        ...camera.center,
        altitude: camera.center.altitude + stepAlt,
      },
      range: camera.range + stepRange,
      tilt: Math.min(76, Math.max(camera.tilt, 68)),
    });
    cityRef.current?.flyToCamera(next, dur);
  }, [camera, flightSpeed]);

  const handleDescend = useCallback(() => {
    const stepAlt = flightSpeed === 'quick' ? 380 : flightSpeed === 'scenic' ? 130 : 220;
    const stepRange = flightSpeed === 'quick' ? 3000 : flightSpeed === 'scenic' ? 1050 : 1800;
    const dur = flightSpeed === 'quick' ? 580 : flightSpeed === 'scenic' ? 2200 : 1200;
    const next = clampCameraState({
      ...camera,
      center: {
        ...camera.center,
        altitude: Math.max(20, camera.center.altitude - stepAlt),
      },
      range: Math.max(260, camera.range - stepRange),
    });
    cityRef.current?.flyToCamera(next, dur);
  }, [camera, flightSpeed]);

  const handleResetNorth = useCallback(() => {
    const next = clampCameraState({
      ...camera,
      heading: 0,
    });
    cityRef.current?.flyToCamera(next, 1000);
  }, [camera]);

  const handleAnimationEnd = useCallback(() => {
    setIsFlying(false);
    setIsOrbiting(false);
  }, []);

  return (
    <div className="relative w-screen h-screen overflow-hidden bg-[#070d16]">
      {/* Full-Viewport Custom PBR 3D Model of Davao City, Pakiputan Strait & Samal Island */}
      <main className="w-full h-full">
        <DavaoCity3DCanvas
          ref={cityRef}
          camera={camera}
          lighting={activeLighting}
          weatherMode={weatherMode}
          terrain={terrain}
          stops={activeMapStops}
          activeStopIndex={activeStopIndex}
          selectedPopoverStopId={
            routeOverlayActive && destinationCount > 0
              ? selectedPopoverStopId
              : null
          }
          pinDropMode={pinDropMode}
          drawerOpen={drawerOpen}
          freeFlightSpeedMode={freeFlightSpeedMode}
          focusedMapTag={focusedMapTag}
          onActiveFlightActionsChange={setActiveFlightActions}
          onDroneTourProgressChange={handleDroneTourProgressChange}
          onDroneTourCancel={handleDroneTourCancel}
          onCameraChange={setCamera}
          onAnimationEnd={handleAnimationEnd}
          onSelectStop={(idx, stop) => {
            setActiveStopIndex(idx);
            setSelectedPopoverStopId(stop.id);
            setFocusedMapTag({
              id: `stop-${stop.id}`,
              name: stop.name,
              lat: stop.lat,
              lng: stop.lng,
              category: 'landmark',
              subType: stop.primaryType,
            });
          }}
          onClosePopover={() => setSelectedPopoverStopId(null)}
          onFlyToStop={handleFocusStop}
          onDropCustomStop={handleDropCustomStop}
          onFocusMapLabel={handleFocusMapLabel}
          onElevationProfileChange={handleElevationProfileChange}
          onCenterElevationChange={setCenterElevationMeters}
        />
      </main>

      {/* Collapsible Right-Hand Vertical Controls Drawer (houses all scene, tour, weather, layer, vista & altitude buttons) */}
      <RightControlsDrawer
        isOpen={rightDrawerOpen}
        onToggleOpen={() => setRightDrawerOpen((prev) => !prev)}
        leftDrawerOpen={drawerOpen}
        onOpenLeftDrawer={() => setDrawerOpen(true)}
        activeDroneTourId={activeDroneTour?.tourId ?? null}
        onToggleDroneTour={handleToggleDroneTourFromHeader}
        weatherMode={weatherMode}
        onChangeWeatherMode={setWeatherMode}
        soundEnabled={soundEnabled}
        dominantZoneLabel={soundWeights.dominantZoneLabel}
        onToggleSound={handleToggleSound}
        labels={terrain.labels}
        dataDetailLevel={terrain.dataDetailLevel}
        worldLayers={terrain.worldLayers}
        onChangeMapMode={handleChangeMapMode}
        onChangeLabels={handleChangeLabels}
        onChangeDataDetailLevel={handleChangeDataDetailLevel}
        onChangeWorldLayers={handleChangeWorldLayers}
        lightingId={lightingId}
        activeLighting={activeLighting}
        onCycleLighting={handleCycleLighting}
        onFaceWestSunset={handleFaceWestSunset}
        onFlyTagumVista={handleFlyTagumVista}
        onFlyMalagosVista={handleFlyMalagosVista}
        onFlyDowntownVista={handleFlyDowntownVista}
        onFlySamalBridge={handleFlySamalBridge}
        onFlySamalVista={handleFlySamalVista}
        camera={camera}
        onStepFineUp={() => cityRef.current?.stepFlightAction('climb')}
        onStepFineDown={() => cityRef.current?.stepFlightAction('descend')}
        onRiseUp={handleRiseUp}
        onDescend={handleDescend}
        onResetNorth={handleResetNorth}
        activeFlightActions={activeFlightActions}
        freeFlightSpeedMode={freeFlightSpeedMode}
        onFlightActionStart={(action) => cityRef.current?.startFlightAction(action)}
        onFlightActionEnd={(action) => cityRef.current?.stopFlightAction(action)}
        onFlightActionStep={(action) => cityRef.current?.stepFlightAction(action)}
      />

      {/* Left Slide-Out Drawer: Itinerary, Navigation & Terrain Elevation */}
      <LeftDrawer
        isOpen={drawerOpen}
        activeTab={activeTab}
        selectedDate={selectedDate}
        itineraries={itineraries}
        currentOriginStop={currentOriginStop}
        currentLocationNote={currentLocationNote}
        savedTrips={savedTrips}
        activeTripId={activeTripId}
        routeOverlayActive={routeOverlayActive}
        activeStopIndex={activeStopIndex}
        camera={camera}
        lightingId={lightingId}
        weatherMode={weatherMode}
        soundEnabled={soundEnabled}
        soundVolume={soundVolume}
        soundWeights={soundWeights}
        activeDroneTourId={activeDroneTour?.tourId ?? null}
        terrain={terrain}
        isOrbiting={isOrbiting}
        freeFlightSpeedMode={freeFlightSpeedMode}
        pinDropMode={pinDropMode}
        centerElevationMeters={centerElevationMeters}
        isProbingElevation={isProbingElevation}
        elevationProfile={elevationProfile}
        onClose={() => setDrawerOpen(false)}
        onChangeTab={setActiveTab}
        onSelectDate={handleSelectDate}
        onSetCurrentLocationFromView={handleSetCurrentLocationFromView}
        onUseGpsForCurrentLocation={handleUseGpsForCurrentLocation}
        onAddStop={handleAddStop}
        onRemoveStop={handleRemoveStop}
        onReorderStop={handleReorderStop}
        onFocusStop={handleFocusStop}
        onExitRouteMode={handleExitRouteMode}
        onResumeRouteMode={handleResumeRouteMode}
        onSaveTrip={handleSaveTrip}
        onUpdateActiveTrip={handleUpdateActiveTrip}
        onLoadSavedTrip={handleLoadSavedTrip}
        onRenameSavedTrip={handleRenameSavedTrip}
        onDeleteSavedTrip={handleDeleteSavedTrip}
        onPreviewPlace={handlePreviewPlace}
        onTogglePinDropMode={() => setPinDropMode((prev) => !prev)}
        onStartDroneTour={(tourId) => handleStartDroneTour(tourId, 0, false)}
        onStopDroneTour={handleStopDroneTour}
        onSelectPreset={handleSelectPreset}
        onOpenThingsToDo={setThingsToDoArea}
        onUpdateCameraImmediate={handleUpdateCameraImmediate}
        onToggleOrbit={handleToggleOrbit}
        onChangeFreeFlightSpeedMode={handleChangeFreeFlightSpeedMode}
        onChangeMapMode={handleChangeMapMode}
        onChangeLabels={handleChangeLabels}
        onChangeWorldLayers={handleChangeWorldLayers}
        onChangeLighting={setLightingId}
        onChangeWeatherMode={setWeatherMode}
        onToggleSound={handleToggleSound}
        onChangeSoundVolume={handleChangeSoundVolume}
        onChangeTerrain={handleChangeTerrain}
        onProbeElevation={() => void handleProbeElevation()}
        onFaceWestSunset={handleFaceWestSunset}
      />

      {/* Bottom-Right Collapsible Slide-Out Speed Control Drawer */}
      <FreeFlightPad
        speedMode={freeFlightSpeedMode}
        onChangeSpeedMode={handleChangeFreeFlightSpeedMode}
      />

      {/* Collapsible Bottom Cinematic Drone Tour Dock */}
      <CinematicDroneTourDock
        tourState={activeDroneTour}
        drawerOpen={drawerOpen}
        soundEnabled={soundEnabled}
        dominantSoundZone={soundWeights.dominantZoneLabel}
        onSelectTour={(tourId) => handleStartDroneTour(tourId, 0, false)}
        onTogglePause={handleTogglePauseDroneTour}
        onNextTour={handleNextDroneTour}
        onSeekProgress={handleSeekDroneTour}
        onToggleSound={handleToggleSound}
        onExitTour={handleStopDroneTour}
      />

      {/* Lower-Left Collapsible Slide-Out Route View Drawer */}
      {!activeDroneTour && (!routeOverlayActive || destinationCount === 0) && (
        <aside
          aria-label="Route view drawer"
          className={`fixed bottom-5 left-0 z-20 transition-transform duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] ${
            drawerOpen ? 'lg:translate-x-[368px]' : 'translate-x-0'
          }`}
        >
          {!routeViewDrawerOpen && (
            <button
              type="button"
              onClick={() => setRouteViewDrawerOpen(true)}
              aria-label="Open route view drawer"
              title="Slide out Route View control"
              data-testid="open-route-view-drawer"
              className="h-[40px] px-2.5 rounded-r-xl bg-[#0b1118]/96 hover:bg-[#141f2d] border border-l-0 border-white/16 text-slate-200 hover:text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-2xl transition-colors whitespace-nowrap shrink-0 cursor-pointer pointer-events-auto"
            >
              <PanelLeftOpen className="w-4 h-4 text-amber-400 shrink-0" />
              <Route className="w-3.5 h-3.5 text-slate-300 shrink-0" />
            </button>
          )}

          <div
            data-testid="route-view-drawer"
            aria-hidden={!routeViewDrawerOpen}
            className={`ml-3 h-[40px] rounded-xl bg-[#0b1118]/95 border border-white/16 shadow-2xl p-1 flex items-center gap-1 transition-transform duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] ${
              routeViewDrawerOpen
                ? 'translate-x-0 pointer-events-auto'
                : '-translate-x-[calc(100%+20px)] pointer-events-none'
            }`}
          >
            <button
              type="button"
              onClick={() => setRouteViewDrawerOpen(false)}
              aria-label="Collapse route view drawer"
              title="Collapse Route View into left edge"
              data-testid="collapse-route-view-drawer"
              className="h-[30px] px-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/[0.08] inline-flex items-center justify-center transition-colors cursor-pointer shrink-0"
            >
              <PanelLeftClose className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              data-testid="enable-route-view-button"
              onClick={handleEnableRouteView}
              aria-label={
                destinationCount > 0
                  ? `Enable Route View (${stops.length} stops)`
                  : 'Enable Route View'
              }
              className="h-[30px] px-3 rounded-lg bg-[#131e2c] hover:bg-[#22354f] border border-white/10 hover:border-amber-400/60 text-slate-100 hover:text-amber-200 text-xs font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Route className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              <span>Route View</span>
              {destinationCount > 0 && (
                <span className="font-mono-tabular text-amber-300">
                  · {stops.length}
                </span>
              )}
            </button>
          </div>
        </aside>
      )}

      {/* Floating Bottom Sequential Play Flight Controller (paused/hidden while Drone Tour Dock is active) */}
      {!activeDroneTour && (
        <FlightControlDock
          selectedDate={selectedDate}
          stops={activeMapStops}
          routeOverlayActive={routeOverlayActive && destinationCount > 0}
          activeStopIndex={activeStopIndex}
          isFlying={isFlying}
          flightSpeed={flightSpeed}
          drawerOpen={drawerOpen}
          onPlayNext={handlePlayNext}
          onPlayPrevious={handlePlayPrevious}
          onStopFlight={handleStopFlight}
          onJumpToStop={handleFocusStop}
          onChangeFlightSpeed={handleChangeFlightSpeed}
          onExitRouteMode={handleExitRouteMode}
          onResumeRouteMode={handleResumeRouteMode}
          onOpenItineraryDrawer={() => {
            setDrawerOpen(true);
            setActiveTab('itinerary');
          }}
        />
      )}

      {/* Centered Large-Print Things to Do Modal Over Map */}
      <ThingsToDoModal
        area={thingsToDoArea}
        drawerOpen={drawerOpen}
        onClose={() => setThingsToDoArea(null)}
      />
    </div>
  );
}
