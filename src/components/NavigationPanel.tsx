import React from 'react';
import {
  Check,
  ChevronDown,
  Compass,
  Eye,
  Film,
  Layers,
  ListChecks,
  Play,
  RotateCw,
  Square,
} from 'lucide-react';
import type {
  CameraState,
  DroneTourId,
  FreeFlightSpeedMode,
  ItineraryStop,
  MapLabelVisibility,
  MapModeOption,
  VistaPreset,
} from '../types/explorer';
import { CINEMATIC_DRONE_TOURS } from '../scene/weatherAndDroneTours';
import {
  formatAltitude,
  getCompassCardinal,
} from '../utils/camera';
import {
  EXPLORATION_AREAS,
  type ExplorationArea,
  areaOverviewToVistaPreset,
  attractionToItineraryStop,
  attractionToVistaPreset,
  getExplorationAreaById,
  splitAreaDisplayTitle,
} from '../scene/explorationAreas';
import { isCtrlLeftClick } from '../utils/googleMapsLinks';
import { LabelLayersList } from './LabelLayersMenu';
import {
  TOTAL_LABEL_CATEGORIES,
  countEnabledLabelCategories,
} from '../scene/labelProjection';

interface NavigationPanelProps {
  camera: CameraState;
  terrainExaggeration: number;
  mapMode: MapModeOption;
  labels: MapLabelVisibility;
  isOrbiting: boolean;
  activeDroneTourId: DroneTourId | null;
  freeFlightSpeedMode: FreeFlightSpeedMode;
  onChangeFreeFlightSpeedMode: (mode: FreeFlightSpeedMode) => void;
  onStartDroneTour: (tourId: DroneTourId) => void;
  onStopDroneTour: () => void;
  onSelectPreset: (preset: VistaPreset) => void;
  onAddStop: (stop: ItineraryStop) => void;
  onOpenThingsToDo: (area: ExplorationArea) => void;
  onUpdateCameraImmediate: (partial: {
    altitude?: number;
    range?: number;
    tilt?: number;
    heading?: number;
    fov?: number;
  }) => void;
  onToggleOrbit: () => void;
  onChangeMapMode: (mode: MapModeOption) => void;
  onChangeLabels: (partial: Partial<MapLabelVisibility>) => void;
}

const COMPASS_POINTS = [
  { label: 'N', heading: 0 },
  { label: 'E · Samal', heading: 82 },
  { label: 'S · Gulf', heading: 175 },
  { label: 'W · Sunset', heading: 267 },
];

const TOTAL_ATTRACTIONS_COUNT = EXPLORATION_AREAS.reduce(
  (sum, area) => sum + area.attractions.length,
  0
);

export const NavigationPanel: React.FC<NavigationPanelProps> = ({
  camera,
  terrainExaggeration,
  labels,
  isOrbiting,
  activeDroneTourId,
  freeFlightSpeedMode,
  onChangeFreeFlightSpeedMode,
  onStartDroneTour,
  onStopDroneTour,
  onSelectPreset,
  onAddStop,
  onOpenThingsToDo,
  onUpdateCameraImmediate,
  onToggleOrbit,
  onChangeMapMode,
  onChangeLabels,
}) => {
  const [selectedAreaId, setSelectedAreaId] = React.useState<string>(
    EXPLORATION_AREAS[0].id
  );
  const [areaMenuOpen, setAreaMenuOpen] = React.useState(false);
  const [selectedFlyoverId, setSelectedFlyoverId] = React.useState<string | null>(
    null
  );
  const [recentlyAddedId, setRecentlyAddedId] = React.useState<string | null>(
    null
  );
  const addedTimerRef = React.useRef<number | null>(null);
  const areaDropdownRef = React.useRef<HTMLDivElement | null>(null);

  React.useEffect(() => {
    return () => {
      if (addedTimerRef.current !== null) {
        window.clearTimeout(addedTimerRef.current);
      }
    };
  }, []);

  React.useEffect(() => {
    if (!areaMenuOpen) return;
    const onPointerDownOutside = (e: PointerEvent) => {
      if (
        areaDropdownRef.current &&
        !areaDropdownRef.current.contains(e.target as Node)
      ) {
        setAreaMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setAreaMenuOpen(false);
      }
    };
    window.addEventListener('pointerdown', onPointerDownOutside);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', onPointerDownOutside);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [areaMenuOpen]);

  const selectedArea = React.useMemo(
    () => getExplorationAreaById(selectedAreaId),
    [selectedAreaId]
  );

  const selectedAreaTitleParts = React.useMemo(
    () => splitAreaDisplayTitle(selectedArea.name),
    [selectedArea.name]
  );

  const handleSelectAreaById = (nextId: string) => {
    const nextArea = getExplorationAreaById(nextId);
    setSelectedAreaId(nextArea.id);
    setAreaMenuOpen(false);
    const overviewPreset = areaOverviewToVistaPreset(
      nextArea,
      terrainExaggeration
    );
    setSelectedFlyoverId(overviewPreset.id);
    onSelectPreset(overviewPreset);
  };

  const handleFlyAreaOverview = () => {
    const overviewPreset = areaOverviewToVistaPreset(
      selectedArea,
      terrainExaggeration
    );
    setSelectedFlyoverId(overviewPreset.id);
    onSelectPreset(overviewPreset);
  };

  const handleAddAttractionStop = (
    attr: (typeof selectedArea.attractions)[number]
  ) => {
    onAddStop(
      attractionToItineraryStop(
        attr,
        selectedArea.shortLabel,
        terrainExaggeration
      )
    );
    setRecentlyAddedId(attr.id);
    if (addedTimerRef.current !== null) {
      window.clearTimeout(addedTimerRef.current);
    }
    addedTimerRef.current = window.setTimeout(() => {
      setRecentlyAddedId((prev) => (prev === attr.id ? null : prev));
    }, 1400);
  };

  const isAreaOverviewSelected =
    selectedFlyoverId === selectedArea.overviewPreset.id;

  return (
    <div className="space-y-5">
      {/* Cinematic Low-Altitude Spline Drone Tours */}
      <section aria-label="Cinematic Drone Tours" className="space-y-2.5">
        <div className="flex items-baseline justify-between gap-2">
          <h3 className="font-display text-sm font-semibold text-white flex items-center gap-1.5">
            <Film className="w-3.5 h-3.5 text-amber-400 shrink-0" />
            <span>Cinematic Drone Tours</span>
          </h3>
          {activeDroneTourId ? (
            <button
              type="button"
              onClick={onStopDroneTour}
              className="text-[11px] font-semibold text-amber-300 hover:text-amber-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Exit Tour
            </button>
          ) : (
            <span className="text-[11px] font-mono-tabular text-slate-400 whitespace-nowrap shrink-0">
              3 spline routes
            </span>
          )}
        </div>

        <div className="space-y-2" role="list" aria-label="Drone tour routes">
          {CINEMATIC_DRONE_TOURS.map((tour) => {
            const isRunning = activeDroneTourId === tour.id;
            return (
              <div key={tour.id} role="listitem">
                <button
                  type="button"
                  aria-pressed={isRunning}
                  onClick={() =>
                    isRunning ? onStopDroneTour() : onStartDroneTour(tour.id)
                  }
                  className={`w-full text-left rounded-lg border px-3.5 py-2.5 transition-colors cursor-pointer ${
                    isRunning
                      ? 'bg-amber-500/18 border-amber-400/55'
                      : 'bg-white/[0.03] border-white/[0.09] hover:bg-white/[0.07] hover:border-white/20'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-white truncate">
                      {tour.name}
                    </span>
                    <span className="inline-flex items-center gap-1 text-[11px] font-mono-tabular text-amber-300 shrink-0 whitespace-nowrap">
                      {isRunning ? (
                        <>
                          <Square className="w-2.5 h-2.5 fill-current" />
                          <span>Stop</span>
                        </>
                      ) : (
                        <>
                          <Play className="w-2.5 h-2.5 fill-current" />
                          <span>{tour.durationSec}s</span>
                        </>
                      )}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-400 mt-0.5 leading-snug">
                    {tour.subtitle}
                  </p>
                </button>
              </div>
            );
          })}
        </div>
      </section>

      <div className="h-px bg-white/10" />

      {/* Regional Exploration Dropdown, Things to Do & Full Attraction Flyovers */}
      <section
        aria-label="Explore regional areas and attractions"
        className="space-y-4"
      >
        <div className="flex items-baseline justify-between gap-2">
          <h3 className="font-display text-sm font-semibold text-white">
            Explore Areas &amp; Attractions
          </h3>
          <span className="text-[11px] font-mono-tabular text-slate-400 whitespace-nowrap shrink-0">
            {EXPLORATION_AREAS.length} areas · {TOTAL_ATTRACTIONS_COUNT} flyovers
          </span>
        </div>

        {/* Readable Custom Area Selector Dropdown with Bold Initial Place Name */}
        <div className="space-y-1.5" ref={areaDropdownRef}>
          <label
            id="navigation-area-label"
            htmlFor="navigation-area-select"
            className="block text-xs font-medium text-slate-300"
          >
            Region or District
          </label>
          <div className="relative">
            <button
              id="navigation-area-select"
              type="button"
              aria-haspopup="listbox"
              aria-expanded={areaMenuOpen}
              aria-labelledby="navigation-area-label navigation-area-select"
              onClick={() => setAreaMenuOpen((prev) => !prev)}
              className="w-full text-left rounded-xl bg-[#111923] border border-white/16 hover:border-amber-400/55 focus:border-amber-400 focus:outline-none px-3.5 py-2.5 pr-9 text-[13.5px] leading-snug text-white transition-colors cursor-pointer"
            >
              <span className="block truncate">
                <strong className="font-bold text-white">
                  {selectedAreaTitleParts.primary}
                </strong>
                {selectedAreaTitleParts.secondary && (
                  <span className="font-normal text-slate-300 ml-1.5">
                    {selectedAreaTitleParts.secondary}
                  </span>
                )}
              </span>
              <ChevronDown
                aria-hidden="true"
                className={`pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-300 transition-transform duration-150 ${
                  areaMenuOpen ? 'rotate-180 text-amber-400' : ''
                }`}
              />
            </button>

            {areaMenuOpen && (
              <ul
                role="listbox"
                aria-labelledby="navigation-area-label"
                data-testid="navigation-area-listbox"
                className="absolute left-0 right-0 top-[calc(100%+6px)] z-50 max-h-[380px] overflow-y-auto drawer-scroll rounded-xl bg-[#0c141e] border border-white/18 shadow-2xl divide-y divide-white/[0.07] py-1"
              >
                {EXPLORATION_AREAS.map((area) => {
                  const isCurrent = area.id === selectedArea.id;
                  const parts = splitAreaDisplayTitle(area.name);
                  return (
                    <li key={area.id} role="presentation">
                      <button
                        type="button"
                        role="option"
                        aria-selected={isCurrent}
                        onClick={() => handleSelectAreaById(area.id)}
                        className={`w-full text-left px-3.5 py-2.5 flex items-start justify-between gap-2.5 transition-colors cursor-pointer ${
                          isCurrent
                            ? 'bg-amber-500/18 text-white'
                            : 'hover:bg-white/[0.07] text-slate-200'
                        }`}
                      >
                        <span className="text-[13.5px] leading-snug">
                          <strong
                            className={`font-bold ${
                              isCurrent ? 'text-amber-300' : 'text-white'
                            }`}
                          >
                            {parts.primary}
                          </strong>
                          {parts.secondary && (
                            <span className="font-normal text-slate-300 ml-1.5">
                              {parts.secondary}
                            </span>
                          )}
                        </span>
                        {isCurrent && (
                          <Check
                            aria-hidden="true"
                            className="w-4 h-4 text-amber-400 shrink-0 mt-0.5"
                          />
                        )}
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>

        {/* Area Summary + Area Overview Flyover Action */}
        <div className="rounded-xl bg-white/[0.03] border border-white/10 p-3.5 space-y-2.5">
          <div className="text-[11px] text-slate-400 flex items-center flex-wrap gap-x-1.5 gap-y-0.5">
            <span>{selectedArea.districtSpan}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono-tabular text-amber-300/90">
              {selectedArea.attractions.length} attractions
            </span>
          </div>
          <p className="text-xs text-slate-300 leading-relaxed">
            {selectedArea.summary}
          </p>
          <button
            type="button"
            aria-label={`Fly over ${selectedArea.name} overview`}
            aria-pressed={isAreaOverviewSelected}
            onClick={handleFlyAreaOverview}
            className={`w-full py-2 px-3 rounded-lg text-xs font-semibold inline-flex items-center justify-between gap-2 transition-colors whitespace-nowrap cursor-pointer ${
              isAreaOverviewSelected
                ? 'bg-amber-500 text-slate-950'
                : 'bg-amber-500/16 hover:bg-amber-500/26 border border-amber-400/40 text-amber-200'
            }`}
          >
            <span className="inline-flex items-center gap-1.5 truncate">
              <Compass className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">
                Fly Over {selectedArea.shortLabel}
              </span>
            </span>
            <span className="font-mono-tabular text-[11px] opacity-85 shrink-0">
              {formatAltitude(selectedArea.overviewPreset.camera.range)}
            </span>
          </button>
        </div>

        {/* Things to Do Trigger Button (opens large centered card over map) */}
        <button
          type="button"
          onClick={() => onOpenThingsToDo(selectedArea)}
          className="w-full py-2.5 px-3.5 rounded-lg bg-white/[0.05] hover:bg-white/[0.10] border border-white/14 hover:border-amber-400/45 text-xs font-semibold text-white inline-flex items-center justify-between gap-2 transition-colors whitespace-nowrap cursor-pointer"
        >
          <span className="inline-flex items-center gap-2 truncate">
            <ListChecks className="w-4 h-4 text-amber-400 shrink-0" />
            <span className="truncate">
              Things to Do in {selectedArea.shortLabel}
            </span>
          </span>
          <span className="font-mono-tabular text-[11px] text-slate-400 shrink-0">
            {selectedArea.thingsToDo.length}
          </span>
        </button>

        {/* Whole-Card Attraction Flyover Buttons (Ctrl+Click adds stop) */}
        <div className="space-y-2">
          <div className="flex items-baseline justify-between gap-2">
            <h4 className="text-xs font-semibold text-slate-200">
              Attractions &amp; Flyovers
            </h4>
            <span className="text-[11px] text-slate-400 whitespace-nowrap shrink-0">
              Click to fly · Ctrl+Click +Stop
            </span>
          </div>

          <div
            className="space-y-2"
            role="list"
            aria-label={`Attractions in ${selectedArea.name}`}
          >
            {selectedArea.attractions.map((attr) => {
              const preset = attractionToVistaPreset(attr, terrainExaggeration);
              const isSelected = selectedFlyoverId === preset.id;
              const isAdded = recentlyAddedId === attr.id;

              return (
                <div key={attr.id} role="listitem">
                  <button
                    type="button"
                    aria-pressed={isSelected}
                    title={`${attr.name} — Click to fly over · Ctrl+Click to add as itinerary stop`}
                    onClick={(e) => {
                      if (isCtrlLeftClick(e)) {
                        e.preventDefault();
                        handleAddAttractionStop(attr);
                        return;
                      }
                      setSelectedFlyoverId(preset.id);
                      onSelectPreset(preset);
                    }}
                    onContextMenu={(e) => {
                      if (e.ctrlKey) {
                        e.preventDefault();
                        handleAddAttractionStop(attr);
                      }
                    }}
                    className={`group w-full text-left rounded-lg border px-3.5 py-2.5 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/70 ${
                      isAdded
                        ? 'bg-emerald-500/14 border-emerald-400/50'
                        : isSelected
                        ? 'bg-amber-500/14 border-amber-400/50'
                        : 'bg-white/[0.025] border-white/[0.09] hover:bg-white/[0.06] hover:border-white/20'
                    }`}
                  >
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-[13px] font-bold text-white group-hover:text-amber-300 transition-colors leading-snug">
                        {attr.name}
                      </span>
                      <span
                        className={`text-[11px] font-mono-tabular whitespace-nowrap shrink-0 ${
                          isAdded ? 'text-emerald-300 font-medium' : 'text-slate-400'
                        }`}
                      >
                        {isAdded ? 'Added to route' : formatAltitude(attr.range)}
                      </span>
                    </div>
                    <div className="text-[11.5px] text-slate-400 mt-0.5">
                      {attr.subtitle}
                    </div>
                    <p className="text-xs text-slate-300/90 mt-1 leading-relaxed">
                      {attr.description}
                    </p>
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      <div className="h-px bg-white/10" />

      {/* Flight Speed Selector positioned right above Camera & Altitude */}
      <section aria-label="Flight speed" className="space-y-2">
        <h3 className="font-display text-sm font-semibold text-white">
          Flight Speed
        </h3>
        <div
          className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-white/[0.04] border border-white/10"
          role="group"
          aria-label="Flight speed mode"
        >
          {(
            [
              { id: 'precision', label: 'Slow (±4m)' },
              { id: 'cruise', label: 'Cruise (±10m)' },
              { id: 'rapid', label: 'Rapid (±24m)' },
            ] as const
          ).map((mode) => (
            <button
              key={mode.id}
              type="button"
              aria-pressed={freeFlightSpeedMode === mode.id}
              onClick={() => onChangeFreeFlightSpeedMode(mode.id)}
              className={`py-1.5 px-2 rounded-md text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                freeFlightSpeedMode === mode.id
                  ? 'bg-amber-500 text-slate-950 font-semibold'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              {mode.label}
            </button>
          ))}
        </div>
      </section>

      <div className="h-px bg-white/10" />

      {/* Precision 3D Camera Sliders */}
      <section aria-label="3D camera controls" className="space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="font-display text-sm font-semibold text-white">
            Camera & Altitude
          </h3>
          <button
            type="button"
            onClick={onToggleOrbit}
            className={`px-2.5 py-1 rounded-md text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              isOrbiting
                ? 'bg-amber-500 text-slate-950'
                : 'bg-white/[0.06] text-slate-200 hover:bg-white/[0.12] border border-white/10'
            }`}
          >
            {isOrbiting ? (
              <>
                <Square className="w-3 h-3 fill-current" />
                Stop Orbit
              </>
            ) : (
              <>
                <RotateCw className="w-3 h-3" />
                360° Orbit
              </>
            )}
          </button>
        </div>

        {/* Rise Up / Camera Target Altitude */}
        <div>
          <div className="flex items-center justify-between text-xs mb-1.5">
            <label htmlFor="nav-altitude-slider" className="text-slate-300">
              Target Altitude (Rise Up)
            </label>
            <span className="font-mono-tabular text-amber-300">
              {formatAltitude(camera.center.altitude)}
            </span>
          </div>
          <input
            id="nav-altitude-slider"
            type="range"
            min={0}
            max={4000}
            step={25}
            value={Math.round(camera.center.altitude)}
            onChange={(e) =>
              onUpdateCameraImmediate({ altitude: Number(e.target.value) })
            }
            className="vista-slider"
          />
          <div className="mt-2 grid grid-cols-4 gap-1">
            {[
              { label: 'Street', alt: 25, range: 480, tilt: 64, fov: 40 },
              { label: 'Skyline', alt: 110, range: 2600, tilt: 68, fov: 44 },
              { label: 'Vista', alt: 320, range: 10500, tilt: 74, fov: 48 },
              { label: 'Samal High', alt: 680, range: 16500, tilt: 70, fov: 50 },
            ].map((tier) => (
              <button
                key={tier.label}
                type="button"
                onClick={() =>
                  onUpdateCameraImmediate({
                    altitude: tier.alt,
                    range: tier.range,
                    tilt: tier.tilt,
                    fov: tier.fov,
                  })
                }
                className="py-1 px-1.5 rounded bg-white/[0.05] hover:bg-white/[0.11] text-[11px] text-slate-300 hover:text-white transition-colors whitespace-nowrap cursor-pointer"
              >
                {tier.label}
              </button>
            ))}
          </div>
        </div>

        {/* Camera Distance / Range */}
        <div>
          <div className="flex items-center justify-between text-xs mb-1.5">
            <label htmlFor="nav-range-slider" className="text-slate-300">
              Viewing Distance (Range)
            </label>
            <span className="font-mono-tabular text-slate-200">
              {formatAltitude(camera.range)}
            </span>
          </div>
          <input
            id="nav-range-slider"
            type="range"
            min={120}
            max={28000}
            step={120}
            value={Math.round(camera.range)}
            onChange={(e) =>
              onUpdateCameraImmediate({ range: Number(e.target.value) })
            }
            className="vista-slider"
          />
        </div>

        {/* Camera Tilt */}
        <div>
          <div className="flex items-center justify-between text-xs mb-1.5">
            <label htmlFor="nav-tilt-slider" className="text-slate-300">
              Horizon Tilt
            </label>
            <span className="font-mono-tabular text-slate-200">
              {Math.round(camera.tilt)}°
            </span>
          </div>
          <input
            id="nav-tilt-slider"
            type="range"
            min={5}
            max={85}
            step={1}
            value={Math.round(camera.tilt)}
            onChange={(e) =>
              onUpdateCameraImmediate({ tilt: Number(e.target.value) })
            }
            className="vista-slider"
          />
        </div>

        {/* Compass Heading */}
        <div>
          <div className="flex items-center justify-between text-xs mb-1.5">
            <label htmlFor="nav-heading-slider" className="text-slate-300">
              Compass Bearing
            </label>
            <span className="font-mono-tabular text-slate-200">
              {Math.round(camera.heading)}° {getCompassCardinal(camera.heading)}
            </span>
          </div>
          <input
            id="nav-heading-slider"
            type="range"
            min={0}
            max={359}
            step={1}
            value={Math.round(camera.heading) % 360}
            onChange={(e) =>
              onUpdateCameraImmediate({ heading: Number(e.target.value) })
            }
            className="vista-slider"
          />
          <div className="mt-2 grid grid-cols-4 gap-1">
            {COMPASS_POINTS.map((pt) => (
              <button
                key={pt.label}
                type="button"
                onClick={() => onUpdateCameraImmediate({ heading: pt.heading })}
                className="py-1 px-1.5 rounded bg-white/[0.05] hover:bg-white/[0.11] text-[11px] text-slate-300 hover:text-white transition-colors truncate cursor-pointer"
              >
                {pt.label}
              </button>
            ))}
          </div>
        </div>

        {/* Field of View */}
        <div>
          <div className="flex items-center justify-between text-xs mb-1.5">
            <label htmlFor="nav-fov-slider" className="text-slate-300 flex items-center gap-1.5">
              <Eye className="w-3.5 h-3.5 text-slate-400" />
              Lens Field of View
            </label>
            <span className="font-mono-tabular text-slate-200">
              {Math.round(camera.fov)}°
            </span>
          </div>
          <input
            id="nav-fov-slider"
            type="range"
            min={22}
            max={72}
            step={1}
            value={Math.round(camera.fov)}
            onChange={(e) =>
              onUpdateCameraImmediate({ fov: Number(e.target.value) })
            }
            className="vista-slider"
          />
        </div>
      </section>

      <div className="h-px bg-white/10" />

      {/* 3D Map Labels: 6 Granular Label Category Toggles */}
      <section aria-label="Map labels visibility">
        <div className="flex items-center justify-between mb-2">
          <span className="text-xs font-medium text-slate-300 flex items-center gap-1.5">
            <Layers className="w-3.5 h-3.5 text-amber-400" />
            Map Label Layers
          </span>
          <span className="text-[11px] font-mono-tabular text-slate-400">
            {countEnabledLabelCategories(labels)} / {TOTAL_LABEL_CATEGORIES} active
          </span>
        </div>

        <LabelLayersList
          labels={labels}
          onChangeMapMode={onChangeMapMode}
          onChangeLabels={onChangeLabels}
        />
      </section>
    </div>
  );
};
