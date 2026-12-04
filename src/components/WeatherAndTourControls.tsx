import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  CloudFog,
  CloudRain,
  Film,
  Pause,
  Play,
  SkipForward,
  Sun,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type { DroneTourId, WeatherModeId } from '../types/explorer';
import {
  CINEMATIC_DRONE_TOURS,
  DRONE_TOUR_ORDER,
  WEATHER_MODE_ORDER,
  WEATHER_MODE_PRESETS,
  getDroneTourSpec,
} from '../scene/weatherAndDroneTours';

export function renderWeatherModeIcon(
  mode: WeatherModeId,
  className = 'w-3.5 h-3.5'
): React.ReactNode {
  switch (mode) {
    case 'clear-trade-wind':
      return <Sun className={className} />;
    case 'tropical-rain':
      return <CloudRain className={className} />;
    case 'highland-mist':
      return <CloudFog className={className} />;
  }
}

interface TopBarWeatherMenuProps {
  weatherMode: WeatherModeId;
  onChangeWeatherMode: (mode: WeatherModeId) => void;
  fullWidth?: boolean;
  popoverAlign?: 'left' | 'bottom';
}

export const TopBarWeatherMenu: React.FC<TopBarWeatherMenuProps> = ({
  weatherMode,
  onChangeWeatherMode,
  fullWidth = false,
  popoverAlign = 'bottom',
}) => {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const activePreset = WEATHER_MODE_PRESETS[weatherMode];

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const accentIconClass =
    weatherMode === 'tropical-rain'
      ? 'text-sky-400'
      : weatherMode === 'highland-mist'
      ? 'text-teal-300'
      : 'text-amber-400';

  return (
    <div ref={wrapRef} className={`relative ${fullWidth ? 'w-full' : ''}`}>
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={`Weather mode: ${activePreset.label}`}
        onClick={() => setOpen((prev) => !prev)}
        className={`px-2.5 py-1.5 rounded-xl bg-[#0f1722] hover:bg-[#162232] border border-white/14 text-xs font-medium text-slate-100 inline-flex items-center gap-2 shadow-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
          fullWidth ? 'w-full justify-between' : ''
        }`}
      >
        <span className="inline-flex items-center gap-2 min-w-0 truncate">
          <span className={`shrink-0 ${accentIconClass}`}>
            {renderWeatherModeIcon(weatherMode)}
          </span>
          <span className="truncate">{activePreset.shortLabel}</span>
        </span>
        <ChevronDown
          aria-hidden="true"
          className={`w-3.5 h-3.5 text-slate-400 shrink-0 transition-transform duration-150 ${
            open ? 'rotate-180 text-amber-400' : ''
          }`}
        />
      </button>

      {open && (
        <div
          role="listbox"
          aria-label="Select tropical weather mode"
          className={`absolute z-50 w-[290px] rounded-xl bg-[#0b1118]/98 border border-white/16 shadow-2xl p-1.5 space-y-1 ${
            popoverAlign === 'left'
              ? 'right-[calc(100%+10px)] top-0'
              : 'right-0 top-[calc(100%+8px)]'
          }`}
        >
          {WEATHER_MODE_ORDER.map((id) => {
            const preset = WEATHER_MODE_PRESETS[id];
            const selected = id === weatherMode;
            const iconColor =
              id === 'tropical-rain'
                ? 'text-sky-400'
                : id === 'highland-mist'
                ? 'text-teal-300'
                : 'text-amber-400';

            return (
              <button
                key={id}
                type="button"
                role="option"
                aria-selected={selected}
                onClick={() => {
                  onChangeWeatherMode(id);
                  setOpen(false);
                }}
                className={`w-full text-left rounded-lg px-3 py-2.5 flex items-start justify-between gap-2.5 transition-colors cursor-pointer ${
                  selected
                    ? 'bg-amber-500/16 border border-amber-400/45 text-white'
                    : 'border border-transparent hover:bg-white/[0.06] text-slate-200'
                }`}
              >
                <div className="flex items-start gap-2.5 min-w-0">
                  <span className={`mt-0.5 shrink-0 ${iconColor}`}>
                    {renderWeatherModeIcon(id, 'w-4 h-4')}
                  </span>
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-white whitespace-nowrap">
                      {preset.label}
                    </div>
                    <p className="text-[11px] text-slate-400 leading-snug mt-0.5">
                      {preset.description}
                    </p>
                  </div>
                </div>
                {selected && (
                  <Check
                    aria-hidden="true"
                    className="w-4 h-4 text-amber-400 shrink-0 mt-0.5"
                  />
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};

interface TopBarDroneTourButtonProps {
  activeTourId: DroneTourId | null;
  onToggleDroneTour: () => void;
  fullWidth?: boolean;
}

export const TopBarDroneTourButton: React.FC<TopBarDroneTourButtonProps> = ({
  activeTourId,
  onToggleDroneTour,
  fullWidth = false,
}) => {
  const isActive = activeTourId !== null;
  return (
    <button
      type="button"
      aria-pressed={isActive}
      aria-label={
        isActive ? 'Exit Cinematic Drone Tour' : 'Start Cinematic Drone Tour'
      }
      onClick={onToggleDroneTour}
      className={`px-2.5 py-1.5 rounded-xl border text-xs font-semibold inline-flex items-center gap-2 shadow-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
        fullWidth ? 'w-full' : ''
      } ${
        isActive
          ? 'bg-amber-500 hover:bg-amber-400 border-amber-400 text-slate-950'
          : 'bg-[#0f1722] hover:bg-[#162232] border-amber-400/45 text-amber-200'
      }`}
    >
      <Film className="w-3.5 h-3.5 shrink-0" />
      <span>{isActive ? 'Exit Tour' : 'Drone Tour'}</span>
    </button>
  );
};

interface TopBarSoundscapeButtonProps {
  enabled: boolean;
  dominantZoneLabel: string;
  onToggleSound: () => void;
  fullWidth?: boolean;
}

export const TopBarSoundscapeButton: React.FC<TopBarSoundscapeButtonProps> = ({
  enabled,
  dominantZoneLabel,
  onToggleSound,
  fullWidth = false,
}) => {
  return (
    <button
      type="button"
      aria-pressed={enabled}
      aria-label={
        enabled
          ? `Mute ambient soundscape (${dominantZoneLabel})`
          : 'Enable procedural ambient soundscape'
      }
      title={
        enabled
          ? `Ambient Sound On · ${dominantZoneLabel}`
          : 'Enable procedural ocean surf, rain, harbor horns & city soundscape'
      }
      onClick={onToggleSound}
      className={`px-2.5 py-1.5 rounded-xl border text-xs font-medium inline-flex items-center gap-2 shadow-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
        fullWidth ? 'w-full' : ''
      } ${
        enabled
          ? 'bg-[#0f1f2c] hover:bg-[#162b3c] border-sky-400/55 text-sky-100'
          : 'bg-[#0f1722] hover:bg-[#162232] border-white/14 text-slate-300 hover:text-white'
      }`}
    >
      {enabled ? (
        <Volume2 className="w-3.5 h-3.5 text-sky-400 shrink-0" />
      ) : (
        <VolumeX className="w-3.5 h-3.5 text-slate-400 shrink-0" />
      )}
      <span>{enabled ? 'Sound On' : 'Sound Off'}</span>
    </button>
  );
};

export interface ActiveDroneTourUiState {
  tourId: DroneTourId;
  progress01: number;
  chapterIndex: number;
  paused: boolean;
}

interface CinematicDroneTourDockProps {
  tourState: ActiveDroneTourUiState | null;
  drawerOpen: boolean;
  soundEnabled: boolean;
  dominantSoundZone: string;
  onSelectTour: (tourId: DroneTourId) => void;
  onTogglePause: () => void;
  onNextTour: () => void;
  onSeekProgress: (progress01: number) => void;
  onToggleSound: () => void;
  onExitTour: () => void;
}

function formatSecondsMMSS(totalSec: number): string {
  const s = Math.max(0, Math.round(totalSec));
  const mins = Math.floor(s / 60);
  const rem = s % 60;
  return `${mins}:${rem.toString().padStart(2, '0')}`;
}

export const CinematicDroneTourDock: React.FC<CinematicDroneTourDockProps> = ({
  tourState,
  drawerOpen,
  soundEnabled,
  dominantSoundZone,
  onSelectTour,
  onTogglePause,
  onNextTour,
  onSeekProgress,
  onToggleSound,
  onExitTour,
}) => {
  const [collapsed, setCollapsed] = useState(false);

  if (!tourState) return null;

  const spec = getDroneTourSpec(tourState.tourId);
  const chapter =
    spec.chapters[
      Math.max(0, Math.min(spec.chapters.length - 1, tourState.chapterIndex))
    ] ?? spec.chapters[0];
  const elapsedSec = tourState.progress01 * spec.durationSec;

  return (
    <section
      aria-label="Cinematic Drone Tour controls"
      data-testid="drone-tour-dock"
      className={`fixed bottom-20 lg:bottom-5 left-1/2 z-20 w-[calc(100%-2rem)] max-w-[620px] transition-transform duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] ${
        drawerOpen
          ? '-translate-x-1/2 lg:translate-x-[calc(-50%+84px)]'
          : '-translate-x-1/2 lg:translate-x-[calc(-50%-68px)]'
      }`}
    >
      {/* Top Collapse/Expand Handle */}
      <div className="flex justify-center mb-1.5">
        <button
          type="button"
          onClick={() => setCollapsed((prev) => !prev)}
          aria-expanded={!collapsed}
          aria-label={
            collapsed ? 'Show Drone Tour controls' : 'Minimize Drone Tour controls'
          }
          className="px-3 py-1 rounded-lg bg-[#0b1118]/94 hover:bg-[#141f2d] border border-white/14 text-[11px] font-medium text-slate-300 hover:text-white inline-flex items-center gap-1.5 shadow-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          {collapsed ? (
            <>
              <ChevronUp className="w-3.5 h-3.5 text-amber-400" />
              <span>Show Tour HUD · {chapter.title}</span>
            </>
          ) : (
            <>
              <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
              <span>Hide Controls</span>
            </>
          )}
        </button>
      </div>

      {!collapsed && (
        <div className="rounded-2xl bg-[#0b1118]/95 border border-white/15 shadow-2xl p-4 space-y-3">
          {/* Segmented Tour Route Selector */}
          <div
            role="tablist"
            aria-label="Cinematic Drone Tour routes"
            className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-white/[0.05] border border-white/[0.08]"
          >
            {CINEMATIC_DRONE_TOURS.map((tour) => {
              const selected = tour.id === tourState.tourId;
              return (
                <button
                  key={tour.id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => onSelectTour(tour.id)}
                  className={`py-1.5 px-2.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap truncate cursor-pointer ${
                    selected
                      ? 'bg-amber-500 text-slate-950 font-semibold shadow-sm'
                      : 'text-slate-300 hover:text-white hover:bg-white/[0.06]'
                  }`}
                >
                  {tour.shortLabel}
                </button>
              );
            })}
          </div>

          {/* Active Chapter Readout + Transport Buttons */}
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0 flex-1">
              <div className="text-[11px] text-slate-400 flex items-center gap-1.5 truncate">
                <span className="font-mono-tabular text-amber-300">
                  Chapter {tourState.chapterIndex + 1} of {spec.chapters.length}
                </span>
                <span aria-hidden="true">·</span>
                <span className="truncate">
                  {soundEnabled ? dominantSoundZone : 'Low-Altitude Spline'}
                </span>
              </div>
              <div className="text-sm font-display font-semibold text-white truncate mt-0.5">
                {chapter.title}
              </div>
              <div className="text-xs text-slate-400 truncate">
                {chapter.subtitle}
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                aria-pressed={soundEnabled}
                aria-label={
                  soundEnabled
                    ? 'Mute tour ambient soundscape'
                    : 'Unmute tour ambient soundscape'
                }
                title={soundEnabled ? 'Mute soundscape' : 'Enable soundscape'}
                onClick={onToggleSound}
                className={`p-2.5 rounded-xl border transition-colors cursor-pointer ${
                  soundEnabled
                    ? 'bg-sky-500/18 border-sky-400/50 text-sky-300 hover:bg-sky-500/28'
                    : 'bg-white/[0.06] border-white/10 text-slate-300 hover:text-white hover:bg-white/[0.12]'
                }`}
              >
                {soundEnabled ? (
                  <Volume2 className="w-4 h-4" />
                ) : (
                  <VolumeX className="w-4 h-4" />
                )}
              </button>

              <button
                type="button"
                onClick={onTogglePause}
                aria-label={
                  tourState.paused ? 'Resume drone tour' : 'Pause drone tour'
                }
                className="px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
              >
                {tourState.paused ? (
                  <>
                    <Play className="w-3.5 h-3.5 fill-current" />
                    <span>Resume</span>
                  </>
                ) : (
                  <>
                    <Pause className="w-3.5 h-3.5 fill-current" />
                    <span>Pause</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={onNextTour}
                aria-label="Next drone tour route"
                title={`Switch to ${
                  getDroneTourSpec(
                    DRONE_TOUR_ORDER[
                      (DRONE_TOUR_ORDER.indexOf(tourState.tourId) + 1) %
                        DRONE_TOUR_ORDER.length
                    ]
                  ).name
                }`}
                className="p-2.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-slate-200 hover:text-white transition-colors cursor-pointer"
              >
                <SkipForward className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={onExitTour}
                aria-label="Exit drone tour"
                className="px-3 py-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-slate-200 hover:text-white text-xs font-medium inline-flex items-center gap-1 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
                <span>Exit</span>
              </button>
            </div>
          </div>

          {/* Interactive Timeline Scrubber + Tabular Time */}
          <div className="flex items-center gap-3 pt-1">
            <span className="text-[11px] font-mono-tabular text-slate-300 w-9 text-right shrink-0">
              {formatSecondsMMSS(elapsedSec)}
            </span>
            <input
              type="range"
              aria-label="Drone tour progress"
              min={0}
              max={1000}
              step={1}
              value={Math.round(tourState.progress01 * 1000)}
              onChange={(e) => onSeekProgress(Number(e.target.value) / 1000)}
              className="vista-slider flex-1"
            />
            <span className="text-[11px] font-mono-tabular text-slate-400 w-9 shrink-0">
              {formatSecondsMMSS(spec.durationSec)}
            </span>
          </div>
        </div>
      )}
    </section>
  );
};
