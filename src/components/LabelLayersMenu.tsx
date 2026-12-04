import React, { useEffect, useRef, useState } from 'react';
import {
  Anchor,
  Building2,
  ChevronDown,
  Compass,
  Eye,
  EyeOff,
  Hotel,
  Landmark,
  Layers,
  MapPin,
  Route,
  Trees,
  Utensils,
} from 'lucide-react';
import type {
  DataDetailLevel,
  MapLabelVisibility,
  MapModeOption,
  WorldLayerVisibility,
} from '../types/explorer';
import {
  TOTAL_LABEL_CATEGORIES,
  countEnabledLabelCategories,
  disableAllLabelCategories,
  enableAllLabelCategories,
  soloLabelCategory,
  toggleLabelCategory,
  type LabelToggleKey,
} from '../scene/labelProjection';

export type { LabelToggleKey };

export const LABEL_LAYER_ITEMS: ReadonlyArray<{
  key: LabelToggleKey;
  label: string;
  subtitle: string;
  swatchClass: string;
  icon: React.ReactNode;
}> = [
  {
    key: 'landmarks',
    label: 'Landmarks, Ports & Schools',
    subtitle: 'Wharves, cathedrals, halls, schools & hospitals',
    swatchClass: 'bg-amber-400',
    icon: <Landmark className="w-3.5 h-3.5 text-amber-300 shrink-0" />,
  },
  {
    key: 'resorts',
    label: 'Resorts, Hotels & Inns',
    subtitle: 'Beach resorts, island coves, hotels & transient homes',
    swatchClass: 'bg-rose-400',
    icon: <Hotel className="w-3.5 h-3.5 text-rose-300 shrink-0" />,
  },
  {
    key: 'parks',
    label: 'Parks, Baywalks & Sanctuaries',
    subtitle: 'Babak Baywalk, Eagle Center, Malagos & beaches',
    swatchClass: 'bg-lime-400',
    icon: <Trees className="w-3.5 h-3.5 text-lime-300 shrink-0" />,
  },
  {
    key: 'businesses',
    label: 'Markets, 3S Shops & Businesses',
    subtitle: 'Public markets, Honda/Yamaha 3S, clinics & malls',
    swatchClass: 'bg-sky-400',
    icon: <Building2 className="w-3.5 h-3.5 text-sky-300 shrink-0" />,
  },
  {
    key: 'dining',
    label: 'Restaurants, Cafés & Grills',
    subtitle: 'Pahina Cafe, Grace BBQ, lechon, seafood & markets',
    swatchClass: 'bg-orange-400',
    icon: <Utensils className="w-3.5 h-3.5 text-orange-300 shrink-0" />,
  },
  {
    key: 'streets',
    label: 'Streets, Bridges & Highways',
    subtitle: 'Samal–Davao Bridge, Coastal Rd & Circumferential Rd',
    swatchClass: 'bg-emerald-400',
    icon: <Route className="w-3.5 h-3.5 text-emerald-300 shrink-0" />,
  },
  {
    key: 'districts',
    label: 'Districts, Barangays & Zones',
    subtitle: 'Villarica, Tambo, Bago Aplaya, Malagos & islands',
    swatchClass: 'bg-slate-200',
    icon: <Compass className="w-3.5 h-3.5 text-slate-200 shrink-0" />,
  },
];

export const WORLD_LAYER_ITEMS: ReadonlyArray<{
  key: keyof WorldLayerVisibility;
  label: string;
  subtitle: string;
  icon: React.ReactNode;
}> = [
  {
    key: 'buildings',
    label: '3D Buildings & Landmarks',
    subtitle: 'OSM footprints, barrio houses, resorts & wharves',
    icon: <Building2 className="w-3.5 h-3.5 text-amber-300 shrink-0" />,
  },
  {
    key: 'roads',
    label: 'Highways, Streets & Bridges',
    subtitle: 'Samal–Davao Bridge, Coastal Rd & Samal Circumferential',
    icon: <Route className="w-3.5 h-3.5 text-emerald-300 shrink-0" />,
  },
  {
    key: 'vegetation',
    label: 'Trees, Palms & Orchards',
    subtitle: 'Coconut groves, mango/acacia canopy & cacao estates',
    icon: <Trees className="w-3.5 h-3.5 text-lime-300 shrink-0" />,
  },
  {
    key: 'reefsAndBoats',
    label: 'Coral Reefs, Sandbars & Boats',
    subtitle: 'Submerged sandbars, seagrass, fish cages & bangkas',
    icon: <Anchor className="w-3.5 h-3.5 text-cyan-300 shrink-0" />,
  },
  {
    key: 'itineraryRoute',
    label: 'Itinerary Pins & Flight Arc',
    subtitle: '3D stop markers and sequential fly-through path',
    icon: <MapPin className="w-3.5 h-3.5 text-orange-300 shrink-0" />,
  },
];

const DATA_DETAIL_OPTIONS: ReadonlyArray<{
  id: DataDetailLevel;
  label: string;
  hint: string;
}> = [
  { id: 'minimal', label: 'Minimal', hint: 'Major landmarks, districts & highways only' },
  { id: 'standard', label: 'Standard', hint: 'Curated resorts, parks, markets & arterials' },
  { id: 'maximum', label: 'Maximum', hint: 'Every resort, shop, school, café & barrio street' },
];

interface DataDetailSelectorProps {
  value: DataDetailLevel;
  onChange: (level: DataDetailLevel) => void;
}

export const DataDetailSelector: React.FC<DataDetailSelectorProps> = ({
  value,
  onChange,
}) => {
  const activeHint = DATA_DETAIL_OPTIONS.find((d) => d.id === value)?.hint;
  return (
    <div>
      <div
        className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-white/[0.05] border border-white/10"
        role="radiogroup"
        aria-label="Map data detail level"
      >
        {DATA_DETAIL_OPTIONS.map((opt) => {
          const active = value === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              role="radio"
              aria-checked={active}
              data-testid={`data-detail-${opt.id}`}
              onClick={() => onChange(opt.id)}
              className={`py-1.5 px-2 rounded-md text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                active
                  ? 'bg-amber-500 text-slate-950 font-semibold'
                  : 'text-slate-300 hover:text-white hover:bg-white/[0.06]'
              }`}
            >
              {opt.label}
            </button>
          );
        })}
      </div>
      {activeHint && (
        <p className="text-[11px] text-slate-400 mt-1 leading-snug">{activeHint}</p>
      )}
    </div>
  );
};

interface WorldLayersListProps {
  worldLayers: WorldLayerVisibility;
  onChangeWorldLayers: (partial: Partial<WorldLayerVisibility>) => void;
  compact?: boolean;
}

export const WorldLayersList: React.FC<WorldLayersListProps> = ({
  worldLayers,
  onChangeWorldLayers,
  compact = false,
}) => {
  return (
    <div className="space-y-1.5">
      {WORLD_LAYER_ITEMS.map((item) => {
        const checked = worldLayers[item.key];
        return (
          <label
            key={item.key}
            className={`flex items-center justify-between gap-2.5 px-2.5 py-2 rounded-lg border cursor-pointer transition-colors ${
              checked
                ? 'bg-white/[0.05] border-white/[0.13]'
                : 'bg-white/[0.02] border-white/[0.06] opacity-75'
            }`}
          >
            <span className="flex items-center gap-2.5 min-w-0">
              <input
                type="checkbox"
                checked={checked}
                aria-label={`Show ${item.label}`}
                onChange={(e) =>
                  onChangeWorldLayers({ [item.key]: e.target.checked })
                }
                className="w-3.5 h-3.5 accent-amber-500 rounded shrink-0 cursor-pointer"
              />
              {item.icon}
              <span className="min-w-0">
                <span className="block text-xs font-medium text-white truncate">
                  {item.label}
                </span>
                {!compact && (
                  <span className="block text-[11px] text-slate-400 truncate">
                    {item.subtitle}
                  </span>
                )}
              </span>
            </span>
          </label>
        );
      })}
    </div>
  );
};

interface LabelLayersListProps {
  labels: MapLabelVisibility;
  onChangeMapMode: (mode: MapModeOption) => void;
  onChangeLabels: (partial: Partial<MapLabelVisibility>) => void;
  compact?: boolean;
}

export const LabelLayersList: React.FC<LabelLayersListProps> = ({
  labels,
  onChangeLabels,
  compact = false,
}) => {
  const activeCount = countEnabledLabelCategories(labels);

  const handleEnableAll = () => {
    onChangeLabels(enableAllLabelCategories());
  };

  const handleDisableAll = () => {
    onChangeLabels(disableAllLabelCategories());
  };

  const handleToggleItem = (key: LabelToggleKey, checked: boolean) => {
    onChangeLabels(toggleLabelCategory(labels, key, checked));
  };

  const handleSoloCategory = (targetKey: LabelToggleKey) => {
    onChangeLabels(soloLabelCategory(targetKey));
  };

  return (
    <div className="space-y-2.5">
      <div className="grid grid-cols-2 gap-1.5 p-1 rounded-lg bg-white/[0.05] border border-white/10">
        <button
          type="button"
          onClick={handleEnableAll}
          className={`py-1.5 px-2.5 rounded-md text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer ${
            labels.enabled && activeCount === TOTAL_LABEL_CATEGORIES
              ? 'bg-amber-500 text-slate-950 font-semibold'
              : 'text-slate-200 hover:text-white hover:bg-white/[0.06]'
          }`}
        >
          <Eye className="w-3.5 h-3.5" />
          All Labels On
        </button>
        <button
          type="button"
          onClick={handleDisableAll}
          className={`py-1.5 px-2.5 rounded-md text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer ${
            !labels.enabled || activeCount === 0
              ? 'bg-amber-500 text-slate-950 font-semibold'
              : 'text-slate-200 hover:text-white hover:bg-white/[0.06]'
          }`}
        >
          <EyeOff className="w-3.5 h-3.5" />
          All Labels Off
        </button>
      </div>

      <div className="space-y-1.5">
        {LABEL_LAYER_ITEMS.map((item) => {
          const isChecked = labels.enabled && labels[item.key];
          return (
            <div
              key={item.key}
              className={`flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg border transition-colors ${
                isChecked
                  ? 'bg-white/[0.05] border-white/[0.13]'
                  : 'bg-white/[0.02] border-white/[0.06] opacity-75'
              }`}
            >
              <label className="flex items-center gap-2.5 min-w-0 flex-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={isChecked}
                  aria-label={`Show ${item.label} labels`}
                  onChange={(e) => handleToggleItem(item.key, e.target.checked)}
                  className="w-3.5 h-3.5 accent-amber-500 rounded shrink-0 cursor-pointer"
                />
                {item.icon}
                <span className="min-w-0">
                  <span className="block text-xs font-medium text-white truncate">
                    {item.label}
                  </span>
                  {!compact && (
                    <span className="block text-[11px] text-slate-400 truncate">
                      {item.subtitle}
                    </span>
                  )}
                </span>
              </label>

              <button
                type="button"
                onClick={() => handleSoloCategory(item.key)}
                aria-label={`Show only ${item.label} labels`}
                className="px-2 py-0.5 rounded text-[10px] font-medium text-slate-400 hover:text-amber-300 hover:bg-white/[0.07] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Only
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
};

interface TopBarLabelMenuProps {
  labels: MapLabelVisibility;
  dataDetailLevel: DataDetailLevel;
  worldLayers: WorldLayerVisibility;
  onChangeMapMode: (mode: MapModeOption) => void;
  onChangeLabels: (partial: Partial<MapLabelVisibility>) => void;
  onChangeDataDetailLevel: (level: DataDetailLevel) => void;
  onChangeWorldLayers: (partial: Partial<WorldLayerVisibility>) => void;
  fullWidth?: boolean;
  popoverAlign?: 'left' | 'bottom';
}

export const TopBarLabelMenu: React.FC<TopBarLabelMenuProps> = ({
  labels,
  dataDetailLevel,
  worldLayers,
  onChangeMapMode,
  onChangeLabels,
  onChangeDataDetailLevel,
  onChangeWorldLayers,
  fullWidth = false,
  popoverAlign = 'bottom',
}) => {
  const [open, setOpen] = useState(false);
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const activeCount = countEnabledLabelCategories(labels);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (
        wrapperRef.current &&
        !wrapperRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const compactLabel =
    activeCount > 0
      ? `Layers · ${activeCount}/${TOTAL_LABEL_CATEGORIES}`
      : 'Layers · Clean';
  const defaultLabel =
    activeCount > 0
      ? `Data & Layers · ${activeCount}/${TOTAL_LABEL_CATEGORIES}`
      : 'Data & Layers · Clean';

  return (
    <div ref={wrapperRef} className={`relative ${fullWidth ? 'w-full' : ''}`}>
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-label="Configure data detail levels, 3D layers, and map labels"
        className={`px-2.5 py-1.5 rounded-xl border text-xs font-medium inline-flex items-center gap-2 shadow-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
          fullWidth ? 'w-full justify-between' : ''
        } ${
          activeCount > 0
            ? 'bg-[#0f1722] hover:bg-[#162232] border-amber-400/45 text-amber-200'
            : 'bg-[#0f1722] hover:bg-[#162232] border-white/14 text-slate-300'
        }`}
      >
        <span className="inline-flex items-center gap-2 min-w-0 truncate">
          <Layers className="w-3.5 h-3.5 shrink-0" />
          <span className="truncate">
            {fullWidth ? compactLabel : defaultLabel}
          </span>
        </span>
        <ChevronDown
          className={`w-3.5 h-3.5 shrink-0 transition-transform duration-150 ${
            open ? 'rotate-180' : ''
          }`}
        />
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Data detail levels, 3D world layers, and map labels"
          data-testid="label-layers-popover"
          className={`absolute w-[336px] overflow-y-auto drawer-scroll rounded-xl bg-[#0b1118]/98 border border-white/16 shadow-2xl p-3.5 text-slate-100 z-50 space-y-3.5 ${
            popoverAlign === 'left'
              ? 'right-[calc(100%+10px)] -top-24 max-h-[calc(100vh-2rem)]'
              : 'right-0 mt-2 max-h-[80vh]'
          }`}
        >
          <div>
            <div className="flex items-baseline justify-between mb-1.5">
              <h3 className="font-display text-xs font-semibold text-white">
                Data Density Level
              </h3>
              <span className="text-[10px] font-mono-tabular text-amber-300 capitalize">
                {dataDetailLevel}
              </span>
            </div>
            <DataDetailSelector
              value={dataDetailLevel}
              onChange={onChangeDataDetailLevel}
            />
          </div>

          <div className="h-px bg-white/10" />

          <div>
            <div className="flex items-baseline justify-between mb-2">
              <h3 className="font-display text-xs font-semibold text-white">
                Map Label Categories
              </h3>
              <span className="text-[11px] font-mono-tabular text-slate-400">
                {activeCount} / {TOTAL_LABEL_CATEGORIES} on
              </span>
            </div>

            <LabelLayersList
              labels={labels}
              onChangeMapMode={onChangeMapMode}
              onChangeLabels={onChangeLabels}
              compact
            />
          </div>

          <div className="h-px bg-white/10" />

          <div>
            <div className="flex items-baseline justify-between mb-2">
              <h3 className="font-display text-xs font-semibold text-white">
                3D World Geometry Layers
              </h3>
            </div>
            <WorldLayersList
              worldLayers={worldLayers}
              onChangeWorldLayers={onChangeWorldLayers}
              compact
            />
          </div>
        </div>
      )}
    </div>
  );
};
