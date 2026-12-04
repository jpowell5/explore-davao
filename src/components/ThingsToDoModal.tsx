import React, { useEffect } from 'react';
import { X } from 'lucide-react';
import type { ExplorationArea } from '../scene/explorationAreas';

interface ThingsToDoModalProps {
  area: ExplorationArea | null;
  drawerOpen: boolean;
  onClose: () => void;
}

export const ThingsToDoModal: React.FC<ThingsToDoModalProps> = ({
  area,
  drawerOpen,
  onClose,
}) => {
  useEffect(() => {
    if (!area) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [area, onClose]);

  if (!area) return null;

  return (
    <div
      data-testid="things-to-do-backdrop"
      onClick={onClose}
      className={`fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-black/50 ${
        drawerOpen ? 'lg:pl-[392px] lg:pr-8' : ''
      }`}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="things-to-do-modal-title"
        data-testid="things-to-do-card"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl max-h-[85vh] overflow-y-auto rounded-2xl bg-[#0b121b]/98 border border-white/16 shadow-2xl p-6 sm:p-8 drawer-scroll"
      >
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="text-sm text-slate-400 flex items-center flex-wrap gap-x-2 gap-y-0.5">
              <span>{area.districtSpan}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono-tabular text-amber-300">
                {area.thingsToDo.length} things to do
              </span>
            </div>
            <h2
              id="things-to-do-modal-title"
              className="font-display text-2xl sm:text-[26px] font-bold text-white tracking-tight mt-1.5 [text-wrap:balance]"
            >
              Things to Do in {area.name}
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close things to do"
            className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition-colors shrink-0 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <p className="text-base text-slate-300 leading-relaxed mt-3">
          {area.summary}
        </p>

        <div className="h-px bg-white/12 my-5" />

        <ol className="divide-y divide-white/10">
          {area.thingsToDo.map((activity, idx) => (
            <li
              key={`${area.id}-modal-todo-${idx}`}
              className="py-4 first:pt-0 last:pb-0 flex items-baseline gap-4"
            >
              <span className="font-mono-tabular text-base sm:text-lg font-bold text-amber-400 shrink-0">
                {String(idx + 1).padStart(2, '0')}.
              </span>
              <span className="text-base sm:text-[17px] text-slate-100 leading-relaxed">
                {activity}
              </span>
            </li>
          ))}
        </ol>

        <p className="mt-6 pt-4 border-t border-white/10 text-xs text-slate-400">
          Click anywhere outside this card or press Esc to close.
        </p>
      </div>
    </div>
  );
};
