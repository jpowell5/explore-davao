import React from 'react';
import { ArrowDown, ArrowUp, Compass, Plus, Minus } from 'lucide-react';
import type { CameraState } from '../types/explorer';
import { formatPreciseElevation, getCompassCardinal } from '../utils/camera';

interface AltitudeRailProps {
  camera: CameraState;
  onStepFineUp: () => void;
  onStepFineDown: () => void;
  onRiseUp: () => void;
  onDescend: () => void;
  onResetNorth: () => void;
}

export const AltitudeRail: React.FC<AltitudeRailProps> = ({
  camera,
  onStepFineUp,
  onStepFineDown,
  onRiseUp,
  onDescend,
  onResetNorth,
}) => {
  const eyeElev = camera.eyeAltitudeMeters ?? camera.center.altitude;

  return (
    <div
      className="fixed right-4 top-[290px] z-20 hidden sm:flex flex-col items-center gap-2"
      aria-label="Quick altitude and orientation controls"
    >
      <div className="rounded-xl bg-[#0b1118]/92 border border-white/14 shadow-xl p-1.5 flex flex-col items-center gap-1 min-w-[52px]">
        <button
          type="button"
          onClick={onRiseUp}
          aria-label="Rise camera vista higher (+240m)"
          title="Rise Vista Higher (+240m)"
          className="w-9 h-7 rounded-lg flex items-center justify-center text-slate-200 hover:text-amber-300 hover:bg-white/[0.08] transition-colors cursor-pointer"
        >
          <ArrowUp className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={onStepFineUp}
          aria-label="Fine step elevation up (R or +)"
          title="Fine Step Elevation Up (R / +)"
          className="w-9 h-7 rounded-lg flex items-center justify-center text-amber-300 bg-white/[0.04] hover:bg-amber-500/20 transition-colors cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
        </button>

        <div className="py-1 px-1 text-center border-y border-white/[0.08] w-full">
          <div
            className="text-[10px] font-mono-tabular font-semibold text-amber-300 leading-none whitespace-nowrap"
            data-testid="rail-elevation-readout"
          >
            {formatPreciseElevation(eyeElev)}
          </div>
          <div className="text-[9px] text-slate-400 mt-0.5 font-mono-tabular">
            R / F
          </div>
        </div>

        <button
          type="button"
          onClick={onStepFineDown}
          aria-label="Fine step elevation down (F or -)"
          title="Fine Step Elevation Down (F / −)"
          className="w-9 h-7 rounded-lg flex items-center justify-center text-amber-300 bg-white/[0.04] hover:bg-amber-500/20 transition-colors cursor-pointer"
        >
          <Minus className="w-3.5 h-3.5" />
        </button>

        <button
          type="button"
          onClick={onDescend}
          aria-label="Descend camera vista closer (-220m)"
          title="Descend Vista Closer (-220m)"
          className="w-9 h-7 rounded-lg flex items-center justify-center text-slate-200 hover:text-amber-300 hover:bg-white/[0.08] transition-colors cursor-pointer"
        >
          <ArrowDown className="w-4 h-4" />
        </button>
      </div>

      <div className="rounded-xl bg-[#0b1118]/92 border border-white/14 shadow-xl p-1.5 flex flex-col items-center min-w-[52px]">
        <button
          type="button"
          onClick={onResetNorth}
          aria-label="Align camera north"
          title={`Compass ${Math.round(camera.heading)}° ${getCompassCardinal(camera.heading)} — click to face North (Q/E rotates)`}
          className="w-9 h-9 rounded-lg flex flex-col items-center justify-center text-slate-200 hover:text-white hover:bg-white/[0.08] transition-colors cursor-pointer"
        >
          <Compass
            className="w-4 h-4 text-amber-400 transition-transform duration-300"
            style={{ transform: `rotate(${-camera.heading}deg)` }}
          />
          <span className="text-[9px] font-mono-tabular text-slate-300 leading-none mt-0.5">
            {getCompassCardinal(camera.heading)}
          </span>
        </button>
      </div>
    </div>
  );
};
