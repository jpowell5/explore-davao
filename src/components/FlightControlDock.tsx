import React from 'react';
import {
  EyeOff,
  Play,
  RotateCcw,
  SkipBack,
  Square,
} from 'lucide-react';
import type { FlightSpeed, ItineraryStop } from '../types/explorer';
import {
  formatDateLabel,
  getNextFlightTransition,
  getPreviousFlightTransition,
} from '../utils/itinerary';

interface FlightControlDockProps {
  selectedDate: string;
  stops: ItineraryStop[];
  routeOverlayActive: boolean;
  activeStopIndex: number;
  isFlying: boolean;
  flightSpeed: FlightSpeed;
  drawerOpen: boolean;
  onPlayNext: () => void;
  onPlayPrevious: () => void;
  onStopFlight: () => void;
  onJumpToStop: (index: number) => void;
  onChangeFlightSpeed: (speed: FlightSpeed) => void;
  onExitRouteMode: () => void;
  onResumeRouteMode?: () => void;
  onOpenItineraryDrawer?: () => void;
}

const SPEED_OPTIONS: Array<{ id: FlightSpeed; label: string }> = [
  { id: 'scenic', label: 'Scenic' },
  { id: 'normal', label: 'Normal' },
  { id: 'quick', label: 'Quick' },
];

export const FlightControlDock: React.FC<FlightControlDockProps> = ({
  selectedDate,
  stops,
  routeOverlayActive,
  activeStopIndex,
  isFlying,
  flightSpeed,
  drawerOpen,
  onPlayNext,
  onPlayPrevious,
  onStopFlight,
  onJumpToStop,
  onChangeFlightSpeed,
  onExitRouteMode,
}) => {
  if (!routeOverlayActive || stops.length === 0) {
    return null;
  }

  const nextTransition = getNextFlightTransition(activeStopIndex, stops.length);
  const prevTransition = getPreviousFlightTransition(activeStopIndex, stops.length);
  const currentStop = stops[activeStopIndex] ?? null;
  const nextStop =
    nextTransition && stops[nextTransition.toIndex]
      ? stops[nextTransition.toIndex]
      : null;

  return (
    <div
      className={`fixed bottom-20 lg:bottom-5 left-4 z-20 transition-transform duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] w-[calc(100%-2rem)] sm:w-[440px] xl:w-[500px] ${
        drawerOpen ? 'lg:translate-x-[368px]' : ''
      }`}
      data-testid="flight-control-dock"
    >
      <div className="rounded-2xl bg-[#0b1118]/94 border border-white/14 shadow-2xl px-4 py-3">
        <div className="space-y-2.5">
            {/* Top Row: Active Stop Metadata + Play / Exit Actions */}
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0 flex-1">
                <div className="text-[11px] font-mono-tabular text-slate-400 flex items-center gap-1.5">
                  <span>{formatDateLabel(selectedDate)}</span>
                  <span aria-hidden="true">·</span>
                  <span className="text-amber-300">
                    Stop {activeStopIndex + 1} of {stops.length}
                  </span>
                  {isFlying && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="text-sky-300">In flight</span>
                    </>
                  )}
                </div>
                <div className="text-sm font-display font-semibold text-white truncate mt-0.5">
                  {currentStop?.name}
                </div>
                {nextStop && stops.length > 1 && (
                  <div className="text-[11px] text-slate-400 truncate">
                    Next: {nextTransition?.isRestart ? 'Return to ' : ''}
                    {nextStop.name}
                  </div>
                )}
              </div>

              {/* Playback Transport + Non-Destructive Exit Route Controls */}
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={onExitRouteMode}
                  aria-label="Exit route mode without deleting stops"
                  title="Hide route sequence on map without deleting stops"
                  className="px-2.5 py-2.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-slate-300 hover:text-white text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
                >
                  <EyeOff className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Exit Route</span>
                </button>

                <button
                  type="button"
                  onClick={onPlayPrevious}
                  disabled={!prevTransition}
                  aria-label="Fly to previous stop"
                  title="Previous stop"
                  className="p-2.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-slate-200 disabled:opacity-30 disabled:cursor-not-allowed transition-colors cursor-pointer"
                >
                  <SkipBack className="w-4 h-4" />
                </button>

                {isFlying ? (
                  <button
                    type="button"
                    onClick={onStopFlight}
                    aria-label="Stop camera flight"
                    className="px-4 py-2.5 rounded-xl bg-rose-500 hover:bg-rose-400 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
                  >
                    <Square className="w-3.5 h-3.5 fill-current" />
                    Stop Flight
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={onPlayNext}
                    disabled={!nextTransition}
                    aria-label={
                      nextTransition
                        ? `Play flight: ${nextTransition.label}`
                        : 'Play itinerary flight'
                    }
                    className="px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors shadow-sm cursor-pointer disabled:opacity-40"
                  >
                    {nextTransition?.isRestart ? (
                      <RotateCcw className="w-3.5 h-3.5" />
                    ) : (
                      <Play className="w-3.5 h-3.5 fill-current" />
                    )}
                    {nextTransition?.label ?? 'Play'}
                  </button>
                )}
              </div>
            </div>

            {/* Bottom Row: Sequential Stop Steps + Flight Speed */}
            <div className="pt-2 border-t border-white/[0.08] flex items-center justify-between gap-3">
              <div
                className="flex items-center gap-1 overflow-x-auto max-w-[330px]"
                aria-label="Stop sequence selector"
              >
                {stops.map((stop, idx) => {
                  const isActive = idx === activeStopIndex;
                  return (
                    <button
                      key={stop.id}
                      type="button"
                      onClick={() => onJumpToStop(idx)}
                      aria-label={`Jump to stop ${idx + 1}: ${stop.name}`}
                      title={`${idx + 1}. ${stop.name}`}
                      className={`h-6 min-w-[24px] px-1.5 rounded-md font-mono-tabular text-[11px] font-semibold transition-colors shrink-0 cursor-pointer ${
                        isActive
                          ? 'bg-amber-500 text-slate-950'
                          : 'bg-white/[0.07] text-slate-300 hover:bg-white/[0.15]'
                      }`}
                    >
                      {idx + 1}
                    </button>
                  );
                })}
              </div>

              <div
                className="flex items-center gap-0.5 p-0.5 rounded-lg bg-white/[0.05] shrink-0"
                aria-label="Flight speed"
              >
                {SPEED_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onChangeFlightSpeed(opt.id)}
                    className={`px-2 py-1 rounded-md text-[11px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
                      flightSpeed === opt.id
                        ? 'bg-white/15 text-white'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
      </div>
    </div>
  );
};
