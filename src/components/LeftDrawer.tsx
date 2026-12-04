import React from 'react';
import {
  Compass,
  MapPin,
  Mountain,
  PanelLeftClose,
} from 'lucide-react';
import type {
  CameraState,
  DavaoLandmark,
  DrawerTab,
  DroneTourId,
  ElevationSample,
  FreeFlightSpeedMode,
  ItineraryByDate,
  ItineraryStop,
  LightingPresetId,
  MapLabelVisibility,
  MapModeOption,
  SavedTrip,
  TerrainSettings,
  VistaPreset,
  WeatherModeId,
  WorldLayerVisibility,
} from '../types/explorer';
import type { ExplorationArea } from '../scene/explorationAreas';
import type { SoundscapeMixWeights } from '../utils/ambientSoundscape';
import { ItineraryPanel } from './ItineraryPanel';
import { NavigationPanel } from './NavigationPanel';
import { TerrainLightingPanel } from './TerrainLightingPanel';

interface LeftDrawerProps {
  isOpen: boolean;
  activeTab: DrawerTab;
  selectedDate: string;
  itineraries: ItineraryByDate;
  currentOriginStop: ItineraryStop;
  currentLocationNote: string | null;
  savedTrips: SavedTrip[];
  activeTripId: string | null;
  routeOverlayActive: boolean;
  activeStopIndex: number;
  camera: CameraState;
  lightingId: LightingPresetId;
  weatherMode: WeatherModeId;
  soundEnabled: boolean;
  soundVolume: number;
  soundWeights: SoundscapeMixWeights;
  activeDroneTourId: DroneTourId | null;
  terrain: TerrainSettings;
  isOrbiting: boolean;
  freeFlightSpeedMode: FreeFlightSpeedMode;
  pinDropMode: boolean;
  centerElevationMeters: number | null;
  isProbingElevation: boolean;
  elevationProfile: ElevationSample[];
  onClose: () => void;
  onChangeTab: (tab: DrawerTab) => void;
  onSelectDate: (dateKey: string) => void;
  onSetCurrentLocationFromView: () => void;
  onUseGpsForCurrentLocation: () => void;
  onAddStop: (stop: ItineraryStop) => void;
  onRemoveStop: (stopId: string) => void;
  onReorderStop: (fromIndex: number, toIndex: number) => void;
  onFocusStop: (index: number) => void;
  onExitRouteMode: () => void;
  onResumeRouteMode: () => void;
  onSaveTrip: (name?: string) => void;
  onUpdateActiveTrip: () => void;
  onLoadSavedTrip: (trip: SavedTrip) => void;
  onRenameSavedTrip: (tripId: string, nextName: string) => void;
  onDeleteSavedTrip: (tripId: string) => void;
  onPreviewPlace?: (place: DavaoLandmark) => void;
  onTogglePinDropMode: () => void;
  onStartDroneTour: (tourId: DroneTourId) => void;
  onStopDroneTour: () => void;
  onSelectPreset: (preset: VistaPreset) => void;
  onOpenThingsToDo: (area: ExplorationArea) => void;
  onUpdateCameraImmediate: (partial: {
    altitude?: number;
    range?: number;
    tilt?: number;
    heading?: number;
    fov?: number;
  }) => void;
  onToggleOrbit: () => void;
  onChangeFreeFlightSpeedMode: (mode: FreeFlightSpeedMode) => void;
  onChangeMapMode: (mode: MapModeOption) => void;
  onChangeLabels: (partial: Partial<MapLabelVisibility>) => void;
  onChangeWorldLayers: (partial: Partial<WorldLayerVisibility>) => void;
  onChangeLighting: (id: LightingPresetId) => void;
  onChangeWeatherMode: (mode: WeatherModeId) => void;
  onToggleSound: () => void;
  onChangeSoundVolume: (vol01: number) => void;
  onChangeTerrain: (next: Partial<TerrainSettings>) => void;
  onProbeElevation: () => void;
  onFaceWestSunset: () => void;
}

const TABS: Array<{ id: DrawerTab; label: string; icon: React.ReactNode }> = [
  { id: 'itinerary', label: 'Itinerary', icon: <MapPin className="w-3.5 h-3.5" /> },
  { id: 'navigation', label: 'Navigation', icon: <Compass className="w-3.5 h-3.5" /> },
  { id: 'terrain', label: 'Terrain & Data', icon: <Mountain className="w-3.5 h-3.5" /> },
];

export const LeftDrawer: React.FC<LeftDrawerProps> = ({
  isOpen,
  activeTab,
  selectedDate,
  itineraries,
  currentOriginStop,
  currentLocationNote,
  savedTrips,
  activeTripId,
  routeOverlayActive,
  activeStopIndex,
  camera,
  lightingId,
  weatherMode,
  soundEnabled,
  soundVolume,
  soundWeights,
  activeDroneTourId,
  terrain,
  isOrbiting,
  freeFlightSpeedMode,
  pinDropMode,
  centerElevationMeters,
  isProbingElevation,
  elevationProfile,
  onClose,
  onChangeTab,
  onSelectDate,
  onSetCurrentLocationFromView,
  onUseGpsForCurrentLocation,
  onAddStop,
  onRemoveStop,
  onReorderStop,
  onFocusStop,
  onExitRouteMode,
  onResumeRouteMode,
  onSaveTrip,
  onUpdateActiveTrip,
  onLoadSavedTrip,
  onRenameSavedTrip,
  onDeleteSavedTrip,
  onPreviewPlace,
  onTogglePinDropMode,
  onStartDroneTour,
  onStopDroneTour,
  onSelectPreset,
  onOpenThingsToDo,
  onUpdateCameraImmediate,
  onToggleOrbit,
  onChangeFreeFlightSpeedMode,
  onChangeMapMode,
  onChangeLabels,
  onChangeWorldLayers,
  onChangeLighting,
  onChangeWeatherMode,
  onToggleSound,
  onChangeSoundVolume,
  onChangeTerrain,
  onProbeElevation,
  onFaceWestSunset,
}) => {
  return (
    <aside
      aria-label="Explorer controls drawer"
      aria-hidden={!isOpen}
      data-testid="left-drawer"
      data-open={isOpen ? 'true' : 'false'}
      className={`fixed top-0 left-0 bottom-0 z-40 w-full max-w-[368px] flex flex-col bg-[#0b1118]/95 border-r border-white/12 shadow-2xl transition-transform duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] ${
        isOpen ? 'translate-x-0' : '-translate-x-full pointer-events-none'
      }`}
    >
      {/* Drawer Header */}
      <div className="px-5 pt-4 pb-3.5 border-b border-white/10 flex items-center justify-between gap-3 shrink-0">
        <div>
          <h1 className="font-display text-base font-bold text-white tracking-tight">
            Davao Vista 3D
          </h1>
          <p className="text-[11px] text-slate-400">
            Davao City · Samal Island · Malagos Highlands
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Collapse drawer"
          className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-white/[0.08] transition-colors cursor-pointer"
        >
          <PanelLeftClose className="w-4 h-4" />
        </button>
      </div>

      {/* Segmented Navigation Tabs */}
      <div className="px-5 pt-3 pb-2 shrink-0">
        <div
          className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-white/[0.05] border border-white/[0.08]"
          role="tablist"
          aria-label="Explorer tools"
        >
          {TABS.map((tab) => {
            const selected = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => onChangeTab(tab.id)}
                className={`py-2 px-2 rounded-md text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  selected
                    ? 'bg-amber-500 text-slate-950 font-semibold shadow-sm'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                {tab.icon}
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Scrollable Panel Content */}
      <div className="flex-1 overflow-y-auto px-5 py-4 drawer-scroll">
        {activeTab === 'itinerary' && (
          <ItineraryPanel
            selectedDate={selectedDate}
            itineraries={itineraries}
            currentOriginStop={currentOriginStop}
            currentLocationNote={currentLocationNote}
            savedTrips={savedTrips}
            activeTripId={activeTripId}
            routeOverlayActive={routeOverlayActive}
            activeStopIndex={activeStopIndex}
            terrainExaggeration={terrain.terrainExaggeration}
            pinDropMode={pinDropMode}
            onTogglePinDropMode={onTogglePinDropMode}
            onSetCurrentLocationFromView={onSetCurrentLocationFromView}
            onUseGpsForCurrentLocation={onUseGpsForCurrentLocation}
            onSelectDate={onSelectDate}
            onAddStop={onAddStop}
            onRemoveStop={onRemoveStop}
            onReorderStop={onReorderStop}
            onFocusStop={onFocusStop}
            onExitRouteMode={onExitRouteMode}
            onResumeRouteMode={onResumeRouteMode}
            onSaveTrip={onSaveTrip}
            onUpdateActiveTrip={onUpdateActiveTrip}
            onLoadSavedTrip={onLoadSavedTrip}
            onRenameSavedTrip={onRenameSavedTrip}
            onDeleteSavedTrip={onDeleteSavedTrip}
            onPreviewPlace={onPreviewPlace}
          />
        )}

        {activeTab === 'navigation' && (
          <NavigationPanel
            camera={camera}
            terrainExaggeration={terrain.terrainExaggeration}
            mapMode={terrain.mapMode}
            labels={terrain.labels}
            isOrbiting={isOrbiting}
            activeDroneTourId={activeDroneTourId}
            freeFlightSpeedMode={freeFlightSpeedMode}
            onChangeFreeFlightSpeedMode={onChangeFreeFlightSpeedMode}
            onStartDroneTour={onStartDroneTour}
            onStopDroneTour={onStopDroneTour}
            onSelectPreset={onSelectPreset}
            onAddStop={onAddStop}
            onOpenThingsToDo={onOpenThingsToDo}
            onUpdateCameraImmediate={onUpdateCameraImmediate}
            onToggleOrbit={onToggleOrbit}
            onChangeMapMode={onChangeMapMode}
            onChangeLabels={onChangeLabels}
          />
        )}

        {activeTab === 'terrain' && (
          <TerrainLightingPanel
            lightingId={lightingId}
            weatherMode={weatherMode}
            soundEnabled={soundEnabled}
            soundVolume={soundVolume}
            soundWeights={soundWeights}
            terrain={terrain}
            centerElevationMeters={centerElevationMeters}
            isProbingElevation={isProbingElevation}
            elevationProfile={elevationProfile}
            onChangeLighting={onChangeLighting}
            onChangeWeatherMode={onChangeWeatherMode}
            onToggleSound={onToggleSound}
            onChangeSoundVolume={onChangeSoundVolume}
            onChangeTerrain={onChangeTerrain}
            onChangeMapMode={onChangeMapMode}
            onChangeLabels={onChangeLabels}
            onChangeWorldLayers={onChangeWorldLayers}
            onProbeElevation={onProbeElevation}
            onFaceWestSunset={onFaceWestSunset}
          />
        )}
      </div>
    </aside>
  );
};
