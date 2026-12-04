import React, { useState } from 'react';
import { PanelRightClose, PanelRightOpen } from 'lucide-react';
import type { FreeFlightSpeedMode } from '../types/explorer';

interface FreeFlightPadProps {
  speedMode: FreeFlightSpeedMode;
  onChangeSpeedMode: (mode: FreeFlightSpeedMode) => void;
}

const SPEED_MODES: Array<{ id: FreeFlightSpeedMode; label: string }> = [
  { id: 'precision', label: 'Slow' },
  { id: 'cruise', label: 'Cruise' },
  { id: 'rapid', label: 'Rapid' },
];

export const FreeFlightPad: React.FC<FreeFlightPadProps> = ({
  speedMode,
  onChangeSpeedMode,
}) => {
  const [isOpen, setIsOpen] = useState(true);
  const [hoveredSpeed, setHoveredSpeed] = useState<FreeFlightSpeedMode | null>(
    null
  );

  const activeModeLabel =
    SPEED_MODES.find((m) => m.id === speedMode)?.label ?? 'Cruise';

  return (
    <aside aria-label="Speed controls drawer" data-testid="free-flight-pad">
      {/* Docked Right-Edge Reopen Tab when Speed Control Drawer is Collapsed */}
      {!isOpen && (
        <div className="fixed bottom-5 right-0 z-30 pointer-events-auto">
          <button
            type="button"
            onClick={() => setIsOpen(true)}
            aria-label="Open speed controls"
            title="Slide out speed controls"
            data-testid="open-speed-drawer"
            className="h-[40px] px-2.5 rounded-l-xl bg-[#0b1118]/96 hover:bg-[#141f2d] border border-r-0 border-white/16 text-slate-200 hover:text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-2xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <PanelRightOpen className="w-4 h-4 text-amber-400 shrink-0" />
            <span>{activeModeLabel}</span>
          </button>
        </div>
      )}

      {/* Collapsible Bottom-Right Slide-Out Speed Control Drawer (without "Flight Speed" label) */}
      <div
        data-testid="free-flight-speed-bar"
        aria-hidden={!isOpen}
        onPointerDown={(e) => e.stopPropagation()}
        className={`fixed bottom-5 right-3 z-30 h-[40px] rounded-xl bg-[#0b1118]/95 border border-white/16 shadow-2xl p-1 flex items-center gap-1 text-slate-100 transition-transform duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] ${
          isOpen
            ? 'translate-x-0 pointer-events-auto'
            : 'translate-x-[calc(100%+20px)] pointer-events-none'
        }`}
      >
        <div
          className="flex items-center gap-1"
          role="group"
          aria-label="Map speed"
        >
          {SPEED_MODES.map((m) => {
            const selected = speedMode === m.id;
            const hovered = hoveredSpeed === m.id;
            const speedTitle =
              m.id === 'precision'
                ? 'Slow speed (0.4× · fine camera control)'
                : m.id === 'rapid'
                ? 'Rapid speed (2.5× · fast city traversal)'
                : 'Cruise speed (1.0× balanced speed)';

            return (
              <button
                key={m.id}
                type="button"
                data-testid={`map-flight-speed-${m.id}`}
                data-hovered={hovered ? 'true' : 'false'}
                aria-pressed={selected}
                aria-label={`${m.label} speed`}
                title={speedTitle}
                onPointerEnter={() => setHoveredSpeed(m.id)}
                onPointerLeave={() =>
                  setHoveredSpeed((prev) => (prev === m.id ? null : prev))
                }
                onMouseEnter={() => setHoveredSpeed(m.id)}
                onMouseLeave={() =>
                  setHoveredSpeed((prev) => (prev === m.id ? null : prev))
                }
                onPointerDown={(e) => {
                  e.stopPropagation();
                  if (e.button === 0 || e.pointerType !== 'mouse') {
                    onChangeSpeedMode(m.id);
                  }
                }}
                onClick={(e) => {
                  e.stopPropagation();
                  onChangeSpeedMode(m.id);
                }}
                className={`h-[30px] px-3.5 rounded-lg border text-xs inline-flex items-center justify-center select-none transition-colors duration-75 whitespace-nowrap cursor-pointer focus-visible:outline-2 focus-visible:outline-amber-400 ${
                  selected
                    ? 'bg-amber-500 text-slate-950 font-bold border-amber-300 shadow-sm'
                    : hovered
                    ? 'bg-[#22354f] text-amber-200 font-semibold border-amber-400/60 shadow-sm'
                    : 'bg-[#131e2c] hover:bg-[#22354f] text-slate-200 hover:text-amber-200 font-medium border-white/10 hover:border-amber-400/60'
                }`}
              >
                <span className="pointer-events-none">{m.label}</span>
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={() => setIsOpen(false)}
          aria-label="Collapse speed controls"
          title="Collapse speed controls into right edge"
          data-testid="collapse-speed-drawer"
          className="h-[30px] px-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/[0.08] inline-flex items-center justify-center transition-colors cursor-pointer shrink-0"
        >
          <PanelRightClose className="w-3.5 h-3.5" />
        </button>
      </div>
    </aside>
  );
};
