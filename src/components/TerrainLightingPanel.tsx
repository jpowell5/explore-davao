import React, { useMemo } from 'react';
import {
  CloudSun,
  Compass,
  Crosshair,
  Database,
  Layers,
  Loader2,
  Moon,
  Mountain,
  SlidersHorizontal,
  Sun,
  Sunrise,
  Sunset,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type {
  AltitudeModeOption,
  DetailClarity,
  ElevationSample,
  LightingPresetId,
  MapLabelVisibility,
  MapModeOption,
  TerrainSettings,
  WeatherModeId,
  WorldLayerVisibility,
} from '../types/explorer';
import type { SoundscapeMixWeights } from '../utils/ambientSoundscape';
import {
  WEATHER_MODE_ORDER,
  WEATHER_MODE_PRESETS,
} from '../scene/weatherAndDroneTours';
import { renderWeatherModeIcon } from './WeatherAndTourControls';
import {
  LIGHTING_PRESETS,
  LIGHTING_PRESET_ORDER,
} from '../utils/camera';
import { computeElevationStats } from '../utils/itinerary';
import {
  DataDetailSelector,
  LabelLayersList,
  WorldLayersList,
} from './LabelLayersMenu';
import {
  TOTAL_LABEL_CATEGORIES,
  countEnabledLabelCategories,
} from '../scene/labelProjection';

interface TerrainLightingPanelProps {
  lightingId: LightingPresetId;
  weatherMode: WeatherModeId;
  soundEnabled: boolean;
  soundVolume: number;
  soundWeights: SoundscapeMixWeights;
  terrain: TerrainSettings;
  centerElevationMeters: number | null;
  isProbingElevation: boolean;
  elevationProfile: ElevationSample[];
  onChangeLighting: (id: LightingPresetId) => void;
  onChangeWeatherMode: (mode: WeatherModeId) => void;
  onToggleSound: () => void;
  onChangeSoundVolume: (vol01: number) => void;
  onChangeTerrain: (next: Partial<TerrainSettings>) => void;
  onChangeMapMode: (mode: MapModeOption) => void;
  onChangeLabels: (partial: Partial<MapLabelVisibility>) => void;
  onChangeWorldLayers: (partial: Partial<WorldLayerVisibility>) => void;
  onProbeElevation: () => void;
  onFaceWestSunset: () => void;
}

const ALTITUDE_MODES: Array<{
  value: AltitudeModeOption;
  label: string;
  hint: string;
}> = [
  {
    value: 'RELATIVE_TO_GROUND',
    label: 'Relative to Terrain',
    hint: 'Floats above Davao & Samal terrain elevation',
  },
  {
    value: 'RELATIVE_TO_MESH',
    label: 'Relative to Rooftops',
    hint: 'Clears high-rise towers and structures',
  },
  {
    value: 'ABSOLUTE',
    label: 'Absolute (Sea Level)',
    hint: 'Fixed meters above Davao Gulf sea level',
  },
  {
    value: 'CLAMP_TO_GROUND',
    label: 'Clamp to Surface',
    hint: 'Pinned close to ground topography',
  },
];

function renderLightingIcon(id: LightingPresetId) {
  switch (id) {
    case 'morning':
      return <Sunrise className="w-4 h-4" />;
    case 'midday':
      return <Sun className="w-4 h-4" />;
    case 'afternoon':
      return <CloudSun className="w-4 h-4" />;
    case 'sunset':
      return <Sunset className="w-4 h-4" />;
    case 'twilight':
      return <Mountain className="w-4 h-4" />;
    case 'night':
      return <Moon className="w-4 h-4" />;
  }
}

export const TerrainLightingPanel: React.FC<TerrainLightingPanelProps> = ({
  lightingId,
  weatherMode,
  soundEnabled,
  soundVolume,
  soundWeights,
  terrain,
  centerElevationMeters,
  isProbingElevation,
  elevationProfile,
  onChangeLighting,
  onChangeWeatherMode,
  onToggleSound,
  onChangeSoundVolume,
  onChangeTerrain,
  onChangeMapMode,
  onChangeLabels,
  onChangeWorldLayers,
  onProbeElevation,
  onFaceWestSunset,
}) => {
  const stats = useMemo(
    () => computeElevationStats(elevationProfile),
    [elevationProfile]
  );

  const svgPath = useMemo(() => {
    if (elevationProfile.length < 2) return '';
    const width = 280;
    const height = 74;
    const minVal = Math.min(0, stats.minMeters);
    const maxVal = Math.max(minVal + 20, stats.maxMeters + 10);
    const range = maxVal - minVal;

    return elevationProfile
      .map((sample, idx) => {
        const x = (idx / (elevationProfile.length - 1)) * width;
        const y =
          height - ((sample.elevationMeters - minVal) / range) * (height - 10) - 4;
        return `${idx === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`;
      })
      .join(' ');
  }, [elevationProfile, stats]);

  const activePreset = LIGHTING_PRESETS[lightingId];

  return (
    <div className="space-y-5">
      {/* Data Detail Levels & 3D World Layer Visibility */}
      <section aria-label="Data detail levels and 3D world layers" className="space-y-3.5">
        <div className="flex items-center justify-between">
          <h3 className="font-display text-sm font-semibold text-white flex items-center gap-1.5">
            <Database className="w-3.5 h-3.5 text-amber-400" />
            Data Detail &amp; 3D Layers
          </h3>
          <span className="text-[11px] font-mono-tabular text-amber-300 capitalize">
            {terrain.dataDetailLevel}
          </span>
        </div>

        <DataDetailSelector
          value={terrain.dataDetailLevel}
          onChange={(level) => onChangeTerrain({ dataDetailLevel: level })}
        />

        <div>
          <div className="flex items-center justify-between mb-1.5">
            <span className="text-xs font-medium text-slate-300 flex items-center gap-1.5">
              <Layers className="w-3.5 h-3.5 text-amber-400" />
              3D World Geometry Layers
            </span>
          </div>
          <WorldLayersList
            worldLayers={terrain.worldLayers}
            onChangeWorldLayers={onChangeWorldLayers}
          />
        </div>

        <div>
          <div className="flex items-center justify-between mb-1.5">
            <span className="text-xs font-medium text-slate-300">
              Map Label Categories
            </span>
            <span className="text-[11px] font-mono-tabular text-slate-400">
              {countEnabledLabelCategories(terrain.labels)} / {TOTAL_LABEL_CATEGORIES} on
            </span>
          </div>
          <LabelLayersList
            labels={terrain.labels}
            onChangeMapMode={onChangeMapMode}
            onChangeLabels={onChangeLabels}
            compact
          />
        </div>
      </section>

      <div className="h-px bg-white/10" />

      {/* Physically Directional Sky & Lighting Presets */}
      <section aria-label="Lighting options">
        <div className="flex items-baseline justify-between mb-2">
          <h3 className="font-display text-sm font-semibold text-white">
            Atmosphere &amp; Lighting
          </h3>
          <span className="text-xs font-mono-tabular text-amber-300">
            {activePreset.timeLabel}
          </span>
        </div>
        <p className="text-xs text-slate-400 mb-3 leading-snug">
          {activePreset.description}
        </p>

        <div
          className="grid grid-cols-2 gap-1.5"
          role="radiogroup"
          aria-label="Time of day lighting"
        >
          {LIGHTING_PRESET_ORDER.map((id) => {
            const preset = LIGHTING_PRESETS[id];
            const isSelected = id === lightingId;
            return (
              <button
                key={id}
                type="button"
                role="radio"
                aria-checked={isSelected}
                onClick={() => onChangeLighting(id)}
                className={`px-3 py-2 rounded-lg border text-left transition-colors flex items-center gap-2 cursor-pointer ${
                  isSelected
                    ? 'bg-amber-500/18 border-amber-400/50 text-white'
                    : 'bg-white/[0.03] border-white/[0.09] text-slate-300 hover:bg-white/[0.07]'
                }`}
              >
                <span
                  className={
                    isSelected ? 'text-amber-300 shrink-0' : 'text-slate-400 shrink-0'
                  }
                >
                  {renderLightingIcon(id)}
                </span>
                <div className="min-w-0">
                  <div className="text-xs font-medium leading-tight truncate">
                    {preset.label}
                  </div>
                  <div className="text-[10px] font-mono-tabular text-slate-400 mt-0.5">
                    {preset.timeLabel}
                  </div>
                </div>
              </button>
            );
          })}
        </div>

        {lightingId === 'sunset' && (
          <button
            type="button"
            onClick={onFaceWestSunset}
            className="mt-2.5 w-full py-2 px-3 rounded-lg bg-orange-500/18 hover:bg-orange-500/28 border border-orange-400/40 text-orange-200 text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
          >
            <Compass className="w-3.5 h-3.5 text-orange-300" />
            Aim Camera West Toward Setting Sun (264° W)
          </button>
        )}

        {/* Tropical Weather Modes */}
        <div className="mt-4 pt-4 border-t border-white/[0.08] space-y-2.5">
          <div className="flex items-baseline justify-between gap-2">
            <h4 className="text-xs font-semibold text-white">
              Tropical Weather Mode
            </h4>
            <span className="text-[11px] font-mono-tabular text-amber-300">
              {WEATHER_MODE_PRESETS[weatherMode].shortLabel}
            </span>
          </div>

          <div
            className="space-y-1.5"
            role="radiogroup"
            aria-label="Tropical weather mode"
          >
            {WEATHER_MODE_ORDER.map((modeId) => {
              const wPreset = WEATHER_MODE_PRESETS[modeId];
              const selected = modeId === weatherMode;
              const iconTone =
                modeId === 'tropical-rain'
                  ? 'text-sky-400'
                  : modeId === 'highland-mist'
                  ? 'text-teal-300'
                  : 'text-amber-400';

              return (
                <button
                  key={modeId}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => onChangeWeatherMode(modeId)}
                  className={`w-full text-left rounded-lg border px-3 py-2 transition-colors flex items-start gap-2.5 cursor-pointer ${
                    selected
                      ? 'bg-amber-500/16 border-amber-400/50 text-white'
                      : 'bg-white/[0.03] border-white/[0.09] text-slate-300 hover:bg-white/[0.07]'
                  }`}
                >
                  <span className={`mt-0.5 shrink-0 ${iconTone}`}>
                    {renderWeatherModeIcon(modeId, 'w-4 h-4')}
                  </span>
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-white">
                      {wPreset.label}
                    </div>
                    <p className="text-[11px] text-slate-400 leading-snug mt-0.5">
                      {wPreset.description}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Procedural Ambient Soundscape */}
        <div className="mt-4 pt-4 border-t border-white/[0.08] space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h4 className="text-xs font-semibold text-white">
                Ambient Soundscape
              </h4>
              <div className="text-[11px] text-slate-400">
                {soundWeights.dominantZoneLabel}
              </div>
            </div>
            <button
              type="button"
              aria-pressed={soundEnabled}
              onClick={onToggleSound}
              className={`px-3 py-1.5 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                soundEnabled
                  ? 'bg-sky-500/20 border-sky-400/55 text-sky-100'
                  : 'bg-white/[0.05] border-white/12 text-slate-300 hover:text-white'
              }`}
            >
              {soundEnabled ? (
                <Volume2 className="w-3.5 h-3.5 text-sky-400" />
              ) : (
                <VolumeX className="w-3.5 h-3.5 text-slate-400" />
              )}
              <span>{soundEnabled ? 'Sound On' : 'Sound Off'}</span>
            </button>
          </div>

          <div>
            <div className="flex items-center justify-between text-xs mb-1">
              <label htmlFor="ambient-sound-volume" className="text-slate-300">
                Master Soundscape Level
              </label>
              <span className="font-mono-tabular text-slate-200">
                {Math.round(soundVolume * 100)}%
              </span>
            </div>
            <input
              id="ambient-sound-volume"
              type="range"
              min={0}
              max={100}
              step={5}
              value={Math.round(soundVolume * 100)}
              onChange={(e) =>
                onChangeSoundVolume(Number(e.target.value) / 100)
              }
              className="vista-slider"
            />
          </div>

          <div className="text-[11px] text-slate-400 font-mono-tabular flex items-center flex-wrap gap-x-2 gap-y-0.5">
            <span>Surf {Math.round(soundWeights.oceanSurf * 100)}%</span>
            <span aria-hidden="true">·</span>
            <span>Rain {Math.round(soundWeights.tropicalRain * 100)}%</span>
            <span aria-hidden="true">·</span>
            <span>Horns {Math.round(soundWeights.harborHornActivity * 100)}%</span>
            <span aria-hidden="true">·</span>
            <span>City {Math.round(soundWeights.cityAtmosphere * 100)}%</span>
          </div>
        </div>
      </section>

      <div className="h-px bg-white/10" />

      {/* Terrain Elevation & Relief Exaggeration Settings */}
      <section aria-label="Terrain elevation settings" className="space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="font-display text-sm font-semibold text-white">
            Terrain Elevation
          </h3>
          <button
            type="button"
            onClick={onProbeElevation}
            disabled={isProbingElevation}
            className="px-2.5 py-1 rounded-md bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-xs text-slate-200 inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-60"
          >
            {isProbingElevation ? (
              <Loader2 className="w-3 h-3 animate-spin text-amber-400" />
            ) : (
              <Crosshair className="w-3 h-3 text-amber-400" />
            )}
            Probe Ground
          </button>
        </div>

        {/* Live SRTM DEM Elevation Readout */}
        <div className="px-3 py-2.5 rounded-lg bg-white/[0.04] border border-white/[0.08] flex items-center justify-between">
          <div>
            <div className="text-[11px] text-slate-400">
              True Ground Elevation (SRTM DEM)
            </div>
            <div className="text-sm font-mono-tabular font-semibold text-white mt-0.5">
              {centerElevationMeters !== null
                ? `${centerElevationMeters} m above sea level`
                : 'Click Probe Ground'}
            </div>
          </div>
          <Mountain className="w-4 h-4 text-amber-400/80 shrink-0" />
        </div>

        {/* Real-Time 3D Terrain Relief Scale */}
        <div>
          <div className="flex items-center justify-between text-xs mb-1.5">
            <label htmlFor="terrain-relief-scale" className="text-slate-300">
              3D Topographic Relief Scale
            </label>
            <span className="font-mono-tabular text-amber-300">
              {terrain.terrainExaggeration.toFixed(2)}×
            </span>
          </div>
          <input
            id="terrain-relief-scale"
            type="range"
            min={1.0}
            max={3.0}
            step={0.05}
            value={terrain.terrainExaggeration}
            onChange={(e) =>
              onChangeTerrain({ terrainExaggeration: Number(e.target.value) })
            }
            className="vista-slider"
          />
          <div className="mt-2 grid grid-cols-3 gap-1">
            {[
              { val: 1.0, label: '1.0× Geodetic' },
              { val: 1.45, label: '1.45× Natural' },
              { val: 2.2, label: '2.2× Dramatic' },
            ].map((preset) => {
              const active =
                Math.abs(terrain.terrainExaggeration - preset.val) < 0.04;
              return (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() =>
                    onChangeTerrain({ terrainExaggeration: preset.val })
                  }
                  className={`py-1 px-1.5 rounded border text-[11px] font-medium transition-colors cursor-pointer ${
                    active
                      ? 'bg-amber-500/20 border-amber-400/55 text-amber-200'
                      : 'bg-white/[0.03] border-white/10 text-slate-300 hover:bg-white/[0.08]'
                  }`}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>
          <p className="text-[11px] text-slate-400 mt-1.5 leading-snug">
            Real 1-arcsecond SRTM elevation across Mt. Apo (2,954m), Malagos (334–554m), Shrine Hills (130m), and Samal Puting Bato (499m).
          </p>
        </div>

        {/* Altitude Reference Mode */}
        <div>
          <label
            htmlFor="terrain-altitude-mode"
            className="block text-xs text-slate-300 mb-1.5"
          >
            3D Elevation Anchor Mode
          </label>
          <select
            id="terrain-altitude-mode"
            value={terrain.altitudeMode}
            onChange={(e) =>
              onChangeTerrain({
                altitudeMode: e.target.value as AltitudeModeOption,
              })
            }
            className="w-full px-3 py-2 rounded-lg bg-[#111a26] border border-white/12 text-xs text-white focus:outline-none focus:border-amber-400/70"
          >
            {ALTITUDE_MODES.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
          <p className="text-[11px] text-slate-400 mt-1">
            {ALTITUDE_MODES.find((o) => o.value === terrain.altitudeMode)?.hint}
          </p>
        </div>

        {/* Marker & Path Elevation Offset */}
        <div>
          <div className="flex items-center justify-between text-xs mb-1.5">
            <label htmlFor="terrain-marker-offset" className="text-slate-300">
              Marker Elevation Height
            </label>
            <span className="font-mono-tabular text-amber-300">
              +{terrain.markerElevationOffset} m
            </span>
          </div>
          <input
            id="terrain-marker-offset"
            type="range"
            min={0}
            max={400}
            step={10}
            disabled={terrain.altitudeMode === 'CLAMP_TO_GROUND'}
            value={terrain.markerElevationOffset}
            onChange={(e) =>
              onChangeTerrain({ markerElevationOffset: Number(e.target.value) })
            }
            className="vista-slider disabled:opacity-40"
          />
        </div>

        {/* Extruded Pillars & Route Path Toggles */}
        <div className="space-y-2">
          <label className="flex items-center justify-between px-3 py-2 rounded-lg bg-white/[0.03] border border-white/[0.08] cursor-pointer">
            <span className="text-xs text-slate-200">
              Extrude Elevation Pillars to Ground
            </span>
            <input
              type="checkbox"
              checked={terrain.extrudedPillars}
              onChange={(e) =>
                onChangeTerrain({ extrudedPillars: e.target.checked })
              }
              className="w-4 h-4 accent-amber-500 rounded cursor-pointer"
            />
          </label>

          <label className="flex items-center justify-between px-3 py-2 rounded-lg bg-white/[0.03] border border-white/[0.08] cursor-pointer">
            <span className="text-xs text-slate-200">
              Show 3D Route Flight Corridor
            </span>
            <input
              type="checkbox"
              checked={terrain.showRoutePath}
              onChange={(e) => {
                const checked = e.target.checked;
                onChangeTerrain({ showRoutePath: checked });
                onChangeWorldLayers({ itineraryRoute: checked });
              }}
              className="w-4 h-4 accent-amber-500 rounded cursor-pointer"
            />
          </label>
        </div>

        {/* Render Resolution Quality */}
        <div className="pt-1">
          <div className="flex items-center justify-between mb-1.5">
            <span className="text-xs font-medium text-slate-300 flex items-center gap-1.5">
              <SlidersHorizontal className="w-3.5 h-3.5 text-amber-400" />
              3D Render Sharpness
            </span>
            <span className="text-[11px] text-slate-400 capitalize">
              {terrain.detailClarity}
            </span>
          </div>
          <div
            className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-white/[0.05] border border-white/10"
            role="radiogroup"
            aria-label="Detail sharpness level"
          >
            {(
              [
                { id: 'standard', label: 'Standard' },
                { id: 'crisp', label: 'Crisp' },
                { id: 'ultra', label: 'Ultra' },
              ] as Array<{ id: DetailClarity; label: string }>
            ).map((option) => {
              const active = terrain.detailClarity === option.id;
              return (
                <button
                  key={option.id}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => onChangeTerrain({ detailClarity: option.id })}
                  className={`py-1.5 px-2 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                    active
                      ? 'bg-amber-500 text-slate-950 font-semibold'
                      : 'text-slate-300 hover:text-white hover:bg-white/[0.06]'
                  }`}
                >
                  {option.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Itinerary Path Elevation Profile */}
        <div className="pt-1">
          <div className="flex items-baseline justify-between mb-1.5">
            <span className="text-xs font-medium text-slate-300">
              Itinerary Elevation Profile
            </span>
            {elevationProfile.length >= 2 && (
              <span className="text-[11px] font-mono-tabular text-slate-400">
                Peak {stats.maxMeters}m · +{stats.gainMeters}m gain
              </span>
            )}
          </div>

          {elevationProfile.length >= 2 ? (
            <div className="p-2.5 rounded-lg bg-white/[0.04] border border-white/[0.08]">
              <svg
                viewBox="0 0 280 74"
                className="w-full h-[74px] overflow-visible"
                role="img"
                aria-label={`Elevation profile from ${stats.minMeters}m to ${stats.maxMeters}m`}
              >
                <defs>
                  <linearGradient id="elevFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#e5a93c" stopOpacity="0.4" />
                    <stop offset="100%" stopColor="#e5a93c" stopOpacity="0.02" />
                  </linearGradient>
                </defs>
                <path
                  d={`${svgPath} L 280 74 L 0 74 Z`}
                  fill="url(#elevFill)"
                />
                <path
                  d={svgPath}
                  fill="none"
                  stroke="#e5a93c"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
              <div className="mt-1 flex items-center justify-between text-[10px] font-mono-tabular text-slate-400">
                <span>Start · {elevationProfile[0].elevationMeters}m</span>
                <span>
                  End · {elevationProfile[elevationProfile.length - 1].elevationMeters}m
                </span>
              </div>
            </div>
          ) : (
            <p className="text-[11px] text-slate-400 leading-relaxed">
              Add at least 2 itinerary locations to inspect the live terrain elevation profile between stops.
            </p>
          )}
        </div>
      </section>
    </div>
  );
};
