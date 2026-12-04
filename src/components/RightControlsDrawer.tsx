import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Building2,
  ChevronLeft,
  ChevronRight,
  Compass,
  Keyboard,
  Minus,
  Mountain,
  PanelLeftOpen,
  PanelRightClose,
  PanelRightOpen,
  Plus,
  RotateCcw,
  RotateCw,
  Route,
  Sun,
  Sunset,
  Trees,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { TopBarLabelMenu } from './LabelLayersMenu';
import {
  TopBarDroneTourButton,
  TopBarWeatherMenu,
} from './WeatherAndTourControls';
import type {
  CameraState,
  DataDetailLevel,
  DroneTourId,
  FreeFlightAction,
  FreeFlightSpeedMode,
  LightingPreset,
  LightingPresetId,
  MapLabelVisibility,
  MapModeOption,
  WeatherModeId,
  WorldLayerVisibility,
} from '../types/explorer';
import { formatPreciseElevation, getCompassCardinal } from '../utils/camera';
import { computeIncrementalElevationStepMeters } from '../utils/flightControls';

interface RightControlsDrawerProps {
  isOpen: boolean;
  onToggleOpen: () => void;
  leftDrawerOpen: boolean;
  onOpenLeftDrawer: () => void;
  activeDroneTourId: DroneTourId | null;
  onToggleDroneTour: () => void;
  weatherMode: WeatherModeId;
  onChangeWeatherMode: (mode: WeatherModeId) => void;
  soundEnabled: boolean;
  dominantZoneLabel: string;
  onToggleSound: () => void;
  labels: MapLabelVisibility;
  dataDetailLevel: DataDetailLevel;
  worldLayers: WorldLayerVisibility;
  onChangeMapMode: (mode: MapModeOption) => void;
  onChangeLabels: (partial: Partial<MapLabelVisibility>) => void;
  onChangeDataDetailLevel: (level: DataDetailLevel) => void;
  onChangeWorldLayers: (partial: Partial<WorldLayerVisibility>) => void;
  lightingId: LightingPresetId;
  activeLighting: LightingPreset;
  onCycleLighting: () => void;
  onFaceWestSunset: () => void;
  onFlyTagumVista: () => void;
  onFlyMalagosVista: () => void;
  onFlyDowntownVista: () => void;
  onFlySamalBridge: () => void;
  onFlySamalVista: () => void;
  camera: CameraState;
  onStepFineUp: () => void;
  onStepFineDown: () => void;
  onRiseUp: () => void;
  onDescend: () => void;
  onResetNorth: () => void;
  activeFlightActions: ReadonlyArray<FreeFlightAction>;
  freeFlightSpeedMode: FreeFlightSpeedMode;
  onFlightActionStart: (action: FreeFlightAction) => void;
  onFlightActionEnd: (action: FreeFlightAction) => void;
  onFlightActionStep: (action: FreeFlightAction) => void;
}

export const RightControlsDrawer: React.FC<RightControlsDrawerProps> = ({
  isOpen,
  onToggleOpen,
  leftDrawerOpen,
  onOpenLeftDrawer,
  activeDroneTourId,
  onToggleDroneTour,
  weatherMode,
  onChangeWeatherMode,
  soundEnabled,
  dominantZoneLabel,
  onToggleSound,
  labels,
  dataDetailLevel,
  worldLayers,
  onChangeMapMode,
  onChangeLabels,
  onChangeDataDetailLevel,
  onChangeWorldLayers,
  lightingId,
  activeLighting,
  onCycleLighting,
  onFaceWestSunset,
  onFlyTagumVista,
  onFlyMalagosVista,
  onFlyDowntownVista,
  onFlySamalBridge,
  onFlySamalVista,
  camera,
  onStepFineUp,
  onStepFineDown,
  onRiseUp,
  onDescend,
  onResetNorth,
  activeFlightActions,
  freeFlightSpeedMode,
  onFlightActionStart,
  onFlightActionEnd,
  onFlightActionStep,
}) => {
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const shortcutsWrapperRef = useRef<HTMLDivElement | null>(null);
  const pointerDownTimeRef = useRef<Partial<Record<FreeFlightAction, number>>>(
    {}
  );

  useEffect(() => {
    if (!isOpen && shortcutsOpen) {
      setShortcutsOpen(false);
    }
  }, [isOpen, shortcutsOpen]);

  useEffect(() => {
    if (!shortcutsOpen) return;
    const onPointerDownOutside = (e: PointerEvent) => {
      if (
        shortcutsWrapperRef.current &&
        !shortcutsWrapperRef.current.contains(e.target as Node)
      ) {
        setShortcutsOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShortcutsOpen(false);
      }
    };
    window.addEventListener('pointerdown', onPointerDownOutside);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', onPointerDownOutside);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [shortcutsOpen]);

  const eyeElev = camera.eyeAltitudeMeters ?? camera.center.altitude;
  const isActionActive = (act: FreeFlightAction) =>
    activeFlightActions.includes(act);
  const fineStepMeters = computeIncrementalElevationStepMeters(
    eyeElev,
    freeFlightSpeedMode,
    isActionActive('boost')
  );

  const bindFlightButton = (action: FreeFlightAction) => ({
    onPointerDown: (e: React.PointerEvent<HTMLButtonElement>) => {
      e.preventDefault();
      pointerDownTimeRef.current[action] = performance.now();
      onFlightActionStart(action);
    },
    onPointerUp: () => {
      const started = pointerDownTimeRef.current[action] ?? 0;
      delete pointerDownTimeRef.current[action];
      onFlightActionEnd(action);
      if (
        action !== 'climb' &&
        action !== 'descend' &&
        performance.now() - started < 160
      ) {
        onFlightActionStep(action);
      }
    },
    onPointerLeave: () => {
      if (pointerDownTimeRef.current[action] !== undefined) {
        delete pointerDownTimeRef.current[action];
        onFlightActionEnd(action);
      }
    },
    onPointerCancel: () => {
      delete pointerDownTimeRef.current[action];
      onFlightActionEnd(action);
    },
    onClick: (e: React.MouseEvent<HTMLButtonElement>) => {
      if (e.detail === 0) {
        onFlightActionStep(action);
      }
    },
  });

  const keyBtnClass = (active: boolean) =>
    `h-9 rounded-lg border text-xs font-semibold flex flex-col items-center justify-center select-none transition-colors cursor-pointer ${
      active
        ? 'bg-amber-500 text-slate-950 border-amber-300 shadow-sm'
        : 'bg-white/[0.06] hover:bg-white/[0.15] text-slate-100 border-white/12'
    }`;

  const audioAriaLabel = soundEnabled
    ? `Mute ambient soundscape (${dominantZoneLabel})`
    : 'Enable ambient soundscape';
  const audioTitle = soundEnabled
    ? `Ambient Sound On · ${dominantZoneLabel} (click to mute)`
    : 'Ambient Sound Off (click to enable soundscape)';

  return (
    <>
      {/* Left-Edge Reopen Tab when Explorer Drawer is Collapsed */}
      {!leftDrawerOpen && (
        <div className="fixed top-3 left-0 z-30 pointer-events-auto">
          <button
            type="button"
            onClick={onOpenLeftDrawer}
            aria-label="Open explorer drawer"
            className="px-2.5 py-2 rounded-r-xl bg-[#0b1118]/96 hover:bg-[#141f2d] border border-l-0 border-white/14 text-slate-200 hover:text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <PanelLeftOpen className="w-3.5 h-3.5 text-amber-400 shrink-0" />
            <span>Explorer</span>
          </button>
        </div>
      )}

      {/* Docked Right-Edge Reopen Tab + Audio Icon when Right Controls Drawer is Collapsed */}
      {!isOpen && (
        <div className="fixed top-3 right-0 z-30 flex flex-col items-end gap-1.5 pointer-events-auto">
          <button
            type="button"
            onClick={onToggleOpen}
            aria-label="Open controls drawer"
            data-testid="open-right-drawer"
            className="px-2.5 py-2.5 rounded-l-xl bg-[#0b1118]/96 hover:bg-[#141f2d] border border-r-0 border-white/16 text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-2xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <PanelRightOpen className="w-4 h-4 text-amber-400 shrink-0" />
            <span>Controls</span>
          </button>

          <button
            type="button"
            aria-pressed={soundEnabled}
            aria-label={audioAriaLabel}
            title={audioTitle}
            onClick={onToggleSound}
            className={`p-2.5 rounded-l-xl border border-r-0 shadow-xl transition-colors cursor-pointer ${
              soundEnabled
                ? 'bg-[#0f1f2c]/96 hover:bg-[#162b3c] border-sky-400/55 text-sky-300'
                : 'bg-[#0b1118]/96 hover:bg-[#141f2d] border-white/14 text-slate-400 hover:text-white'
            }`}
          >
            {soundEnabled ? (
              <Volume2 className="w-4 h-4" />
            ) : (
              <VolumeX className="w-4 h-4" />
            )}
          </button>
        </div>
      )}

      {/* Collapsible Right-Hand Vertical Controls Drawer */}
      <aside
        aria-label="Right controls drawer"
        aria-hidden={!isOpen}
        data-testid="right-controls-drawer"
        className={`fixed top-3 right-3 z-30 w-[184px] rounded-2xl bg-[#0b1118]/96 border border-white/15 shadow-2xl p-2.5 flex flex-col gap-1.5 transition-transform duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] ${
          isOpen
            ? 'translate-x-0 pointer-events-auto'
            : 'translate-x-[calc(100%+20px)] pointer-events-none'
        }`}
      >
        {/* Panel Header with Audio Icon Toggle & Collapse Toggle */}
        <div className="flex items-center justify-between gap-1.5 px-1 pb-1 border-b border-white/10">
          <span className="font-display text-xs font-bold text-white tracking-tight whitespace-nowrap">
            Scene Controls
          </span>
          <div className="inline-flex items-center gap-1 shrink-0">
            <button
              type="button"
              aria-pressed={soundEnabled}
              aria-label={audioAriaLabel}
              title={audioTitle}
              data-testid="audio-toggle-icon"
              onClick={onToggleSound}
              className={`p-1 rounded-lg border transition-colors cursor-pointer ${
                soundEnabled
                  ? 'bg-sky-500/18 border-sky-400/50 text-sky-300 hover:bg-sky-500/28'
                  : 'border-transparent text-slate-400 hover:text-white hover:bg-white/[0.08]'
              }`}
            >
              {soundEnabled ? (
                <Volume2 className="w-3.5 h-3.5" />
              ) : (
                <VolumeX className="w-3.5 h-3.5" />
              )}
            </button>

            <button
              type="button"
              onClick={onToggleOpen}
              aria-label="Collapse controls drawer"
              title="Collapse controls into right edge"
              data-testid="collapse-right-drawer"
              className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-white/[0.08] transition-colors cursor-pointer"
            >
              <PanelRightClose className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Layers (Top), Weather (Directly Above Afternoon), & Lighting Stack */}
        <div className="flex flex-col gap-1.5">
          <TopBarLabelMenu
            labels={labels}
            dataDetailLevel={dataDetailLevel}
            worldLayers={worldLayers}
            onChangeMapMode={onChangeMapMode}
            onChangeLabels={onChangeLabels}
            onChangeDataDetailLevel={onChangeDataDetailLevel}
            onChangeWorldLayers={onChangeWorldLayers}
            fullWidth
            popoverAlign="left"
          />

          <TopBarWeatherMenu
            weatherMode={weatherMode}
            onChangeWeatherMode={onChangeWeatherMode}
            fullWidth
            popoverAlign="left"
          />

          <button
            type="button"
            onClick={onCycleLighting}
            aria-label={`Change lighting preset, current: ${activeLighting.label}`}
            className="w-full px-2.5 py-1.5 rounded-xl bg-[#0f1722] hover:bg-[#162232] border border-white/14 text-xs font-medium text-slate-100 inline-flex items-center justify-between gap-1.5 shadow-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span className="inline-flex items-center gap-2 min-w-0 truncate">
              <Sun className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              <span className="truncate">{activeLighting.label}</span>
            </span>
            <span className="text-[10px] text-slate-400 font-mono-tabular shrink-0">
              {activeLighting.timeLabel}
            </span>
          </button>

          {lightingId === 'sunset' && (
            <button
              type="button"
              onClick={onFaceWestSunset}
              className="w-full px-2.5 py-1.5 rounded-xl bg-orange-500/90 hover:bg-orange-400 text-slate-950 text-xs font-semibold inline-flex items-center gap-2 shadow-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Sunset className="w-3.5 h-3.5 shrink-0" />
              <span>West Sunset</span>
            </button>
          )}
        </div>

        <div className="h-px bg-white/10 my-0.5" />

        {/* Drone Tour (Directly Above Tagum City) & Quick Regional Vistas Stack */}
        <nav
          aria-label="Quick regional vistas"
          data-testid="right-vista-stack"
          className="flex flex-col items-stretch gap-1.5"
        >
          <TopBarDroneTourButton
            activeTourId={activeDroneTourId}
            onToggleDroneTour={onToggleDroneTour}
            fullWidth
          />

          <button
            type="button"
            onClick={onFlyTagumVista}
            className="w-full px-2.5 py-1.5 rounded-xl bg-[#0f1722] hover:bg-[#162232] border border-teal-400/45 text-teal-200 text-xs font-semibold inline-flex items-center gap-2 shadow-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Compass className="w-3.5 h-3.5 text-teal-400 shrink-0" />
            <span>Tagum City</span>
          </button>

          <button
            type="button"
            onClick={onFlyMalagosVista}
            className="w-full px-2.5 py-1.5 rounded-xl bg-[#0f1722] hover:bg-[#162232] border border-emerald-400/40 text-emerald-200 text-xs font-semibold inline-flex items-center gap-2 shadow-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Trees className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            <span>Malagos</span>
          </button>

          <button
            type="button"
            onClick={onFlyDowntownVista}
            className="w-full px-2.5 py-1.5 rounded-xl bg-[#0f1722] hover:bg-[#162232] border border-cyan-400/45 text-cyan-200 text-xs font-semibold inline-flex items-center gap-2 shadow-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Building2 className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
            <span>Downtown</span>
          </button>

          <button
            type="button"
            onClick={onFlySamalBridge}
            className="w-full px-2.5 py-1.5 rounded-xl bg-[#0f1722] hover:bg-[#162232] border border-sky-400/50 text-sky-200 text-xs font-semibold inline-flex items-center gap-2 shadow-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Route className="w-3.5 h-3.5 text-sky-400 shrink-0" />
            <span>Samal Bridge</span>
          </button>

          <button
            type="button"
            onClick={onFlySamalVista}
            data-testid="samal-vista-button"
            className="w-full px-2.5 py-1.5 rounded-xl bg-[#0f1722] hover:bg-[#162232] border border-teal-400/45 text-teal-200 text-xs font-semibold inline-flex items-center gap-2 shadow-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Mountain className="w-3.5 h-3.5 text-teal-400 shrink-0" />
            <span>Samal Vista</span>
          </button>
        </nav>

        <div className="h-px bg-white/10 my-0.5" />

        {/* Compact Altitude & Compass Orientation Controls */}
        <div
          aria-label="Quick altitude and orientation controls"
          className="flex flex-col gap-1.5 pt-0.5"
        >
          <div className="flex items-center justify-between gap-1.5 px-1">
            <span
              className="text-[11px] font-mono-tabular font-semibold text-amber-300 whitespace-nowrap"
              data-testid="rail-elevation-readout"
            >
              Alt {formatPreciseElevation(eyeElev)}
            </span>

            <button
              type="button"
              onClick={onResetNorth}
              aria-label="Align camera north"
              title={`Compass ${Math.round(camera.heading)}° ${getCompassCardinal(camera.heading)} — click to face North`}
              className="px-2 py-1 rounded-lg bg-[#0f1722] hover:bg-[#162232] border border-white/12 text-slate-200 hover:text-white inline-flex items-center gap-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Compass
                className="w-3.5 h-3.5 text-amber-400 transition-transform duration-300 shrink-0"
                style={{ transform: `rotate(${-camera.heading}deg)` }}
              />
              <span className="text-[10px] font-mono-tabular font-medium">
                {getCompassCardinal(camera.heading)}
              </span>
            </button>
          </div>

          <div className="grid grid-cols-4 gap-1">
            <button
              type="button"
              onClick={onRiseUp}
              aria-label="Rise camera vista higher (+240m)"
              title="Rise Vista Higher (+240m)"
              className="h-7 rounded-lg bg-[#0f1722] hover:bg-[#162232] border border-white/10 flex items-center justify-center text-slate-200 hover:text-amber-300 transition-colors cursor-pointer"
            >
              <ArrowUp className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              onClick={onStepFineUp}
              aria-label="Fine step elevation up (R or +)"
              title="Fine Step Elevation Up (R / +)"
              className="h-7 rounded-lg bg-[#0f1722] hover:bg-amber-500/20 border border-white/10 flex items-center justify-center text-amber-300 transition-colors cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              onClick={onStepFineDown}
              aria-label="Fine step elevation down (F or -)"
              title="Fine Step Elevation Down (F / −)"
              className="h-7 rounded-lg bg-[#0f1722] hover:bg-amber-500/20 border border-white/10 flex items-center justify-center text-amber-300 transition-colors cursor-pointer"
            >
              <Minus className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              onClick={onDescend}
              aria-label="Descend camera vista closer (-220m)"
              title="Descend Vista Closer (-220m)"
              className="h-7 rounded-lg bg-[#0f1722] hover:bg-[#162232] border border-white/10 flex items-center justify-center text-slate-200 hover:text-amber-300 transition-colors cursor-pointer"
            >
              <ArrowDown className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        <div className="h-px bg-white/10 my-0.5" />

        {/* Bottom of Right-Hand Menu: Shortcuts Button + Left-Anchored Popover */}
        <div ref={shortcutsWrapperRef} className="relative">
          {shortcutsOpen && (
            <div
              id="flight-shortcuts-popover"
              data-testid="flight-shortcuts-popover"
              role="region"
              aria-label="Flight shortcut keys and controls"
              onPointerDown={(e) => e.stopPropagation()}
              className="absolute right-[calc(100%+10px)] bottom-0 w-[264px] rounded-2xl bg-[#0b1118]/96 border border-white/16 shadow-2xl p-3 text-slate-100"
            >
              <div className="flex items-center justify-between gap-2 pb-2 mb-2 border-b border-white/10">
                <div className="flex items-center gap-2 min-w-0">
                  <Keyboard className="w-3.5 h-3.5 text-amber-400 shrink-0 pointer-events-none" />
                  <span className="font-display text-xs font-semibold text-white whitespace-nowrap">
                    Shortcut Keys
                  </span>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="text-[11px] font-mono-tabular text-slate-300 whitespace-nowrap">
                    Elev{' '}
                    <strong
                      className="text-amber-300 font-semibold"
                      data-testid="hud-eye-elevation"
                    >
                      {formatPreciseElevation(eyeElev)}
                    </strong>
                  </span>
                  <button
                    type="button"
                    onClick={() => setShortcutsOpen(false)}
                    aria-label="Close shortcut keys menu"
                    className="p-1 rounded-md text-slate-400 hover:text-white hover:bg-white/[0.08] transition-colors cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5 pointer-events-none" />
                  </button>
                </div>
              </div>

              {/* Interactive Directional & Heading Keys */}
              <div className="grid grid-cols-3 gap-1.5">
                <button
                  type="button"
                  aria-label="Rotate camera left (Q)"
                  title="Rotate Left (Q)"
                  {...bindFlightButton('turnLeft')}
                  className={keyBtnClass(isActionActive('turnLeft'))}
                >
                  <RotateCcw className="w-3.5 h-3.5 pointer-events-none" />
                  <span className="text-[9px] font-mono-tabular opacity-85 leading-none mt-0.5 pointer-events-none">
                    Q · Rot
                  </span>
                </button>

                <button
                  type="button"
                  aria-label="Fly forward (W or Up Arrow)"
                  title="Fly Forward (W / ↑)"
                  {...bindFlightButton('forward')}
                  className={keyBtnClass(isActionActive('forward'))}
                >
                  <ArrowUp className="w-4 h-4 pointer-events-none" />
                  <span className="text-[9px] font-mono-tabular opacity-85 leading-none pointer-events-none">
                    W · ↑
                  </span>
                </button>

                <button
                  type="button"
                  aria-label="Rotate camera right (E)"
                  title="Rotate Right (E)"
                  {...bindFlightButton('turnRight')}
                  className={keyBtnClass(isActionActive('turnRight'))}
                >
                  <RotateCw className="w-3.5 h-3.5 pointer-events-none" />
                  <span className="text-[9px] font-mono-tabular opacity-85 leading-none mt-0.5 pointer-events-none">
                    E · Rot
                  </span>
                </button>

                <button
                  type="button"
                  aria-label="Fly left (A or Left Arrow)"
                  title="Fly Left (A / ←)"
                  {...bindFlightButton('left')}
                  className={keyBtnClass(isActionActive('left'))}
                >
                  <ArrowLeft className="w-4 h-4 pointer-events-none" />
                  <span className="text-[9px] font-mono-tabular opacity-85 leading-none pointer-events-none">
                    A · ←
                  </span>
                </button>

                <button
                  type="button"
                  aria-label="Fly backward (S or Down Arrow)"
                  title="Fly Backward (S / ↓)"
                  {...bindFlightButton('backward')}
                  className={keyBtnClass(isActionActive('backward'))}
                >
                  <ArrowDown className="w-4 h-4 pointer-events-none" />
                  <span className="text-[9px] font-mono-tabular opacity-85 leading-none pointer-events-none">
                    S · ↓
                  </span>
                </button>

                <button
                  type="button"
                  aria-label="Fly right (D or Right Arrow)"
                  title="Fly Right (D / →)"
                  {...bindFlightButton('right')}
                  className={keyBtnClass(isActionActive('right'))}
                >
                  <ArrowRight className="w-4 h-4 pointer-events-none" />
                  <span className="text-[9px] font-mono-tabular opacity-85 leading-none pointer-events-none">
                    D · →
                  </span>
                </button>
              </div>

              {/* Elevation Step Controls */}
              <div className="mt-2 pt-2 border-t border-white/10">
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    aria-label={`Raise elevation by ${fineStepMeters}m (R, +, or PageUp)`}
                    title={`Raise Elevation +${fineStepMeters}m (R / + / PgUp)`}
                    {...bindFlightButton('climb')}
                    className={`py-1.5 px-2.5 rounded-lg border text-[11px] font-medium inline-flex items-center justify-between gap-1 transition-colors whitespace-nowrap cursor-pointer ${
                      isActionActive('climb')
                        ? 'bg-amber-500 text-slate-950 border-amber-300 font-semibold'
                        : 'bg-white/[0.06] hover:bg-white/[0.15] text-slate-100 border-white/12'
                    }`}
                  >
                    <span className="pointer-events-none">+Elev</span>
                    <span className="text-[10px] font-mono-tabular opacity-80 pointer-events-none">
                      R · +
                    </span>
                  </button>

                  <button
                    type="button"
                    aria-label={`Lower elevation by ${fineStepMeters}m (F, -, or PageDown)`}
                    title={`Lower Elevation -${fineStepMeters}m (F / - / PgDn)`}
                    {...bindFlightButton('descend')}
                    className={`py-1.5 px-2.5 rounded-lg border text-[11px] font-medium inline-flex items-center justify-between gap-1 transition-colors whitespace-nowrap cursor-pointer ${
                      isActionActive('descend')
                        ? 'bg-amber-500 text-slate-950 border-amber-300 font-semibold'
                        : 'bg-white/[0.06] hover:bg-white/[0.15] text-slate-100 border-white/12'
                    }`}
                  >
                    <span className="pointer-events-none">-Elev</span>
                    <span className="text-[10px] font-mono-tabular opacity-80 pointer-events-none">
                      F · −
                    </span>
                  </button>
                </div>
              </div>

              {/* Clean Keyboard Shortcut Reference Summary */}
              <dl className="mt-2 pt-2 border-t border-white/10 space-y-1 text-[11px]">
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-slate-400">Move horizontally</dt>
                  <dd className="font-mono-tabular text-slate-200">WASD / Arrows</dd>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-slate-400">Rotate heading</dt>
                  <dd className="font-mono-tabular text-slate-200">Q / E</dd>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-slate-400">Step ±{fineStepMeters}m elev</dt>
                  <dd className="font-mono-tabular text-slate-200">R / F · PgUp/Dn</dd>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-slate-400">Temporary boost</dt>
                  <dd className="font-mono-tabular text-amber-300">Hold Shift</dd>
                </div>
              </dl>
            </div>
          )}

          <button
            type="button"
            data-testid="flight-shortcuts-toggle"
            aria-expanded={shortcutsOpen}
            aria-controls="flight-shortcuts-popover"
            aria-label="Shortcut keys"
            title="Show flight shortcut keys"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              setShortcutsOpen((prev) => !prev);
            }}
            className={`w-full px-2.5 py-1.5 rounded-xl border text-xs font-semibold inline-flex items-center justify-between gap-2 shadow-md select-none transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              shortcutsOpen
                ? 'bg-[#1a2738] text-amber-200 border-amber-400/75'
                : 'bg-[#0f1722] hover:bg-[#162232] text-slate-200 hover:text-white border-white/14'
            }`}
          >
            <span className="inline-flex items-center gap-2">
              <Keyboard className="w-3.5 h-3.5 text-amber-400 shrink-0 pointer-events-none" />
              <span className="pointer-events-none">Shortcuts</span>
            </span>
            {shortcutsOpen ? (
              <ChevronRight className="w-3.5 h-3.5 text-amber-300 shrink-0 pointer-events-none" />
            ) : (
              <ChevronLeft className="w-3.5 h-3.5 text-slate-400 shrink-0 pointer-events-none" />
            )}
          </button>
        </div>
      </aside>
    </>
  );
};
