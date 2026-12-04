import React, { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Bookmark,
  Calendar,
  Check,
  Compass,
  Crosshair,
  Eye,
  EyeOff,
  FolderOpen,
  LocateFixed,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type {
  DavaoLandmark,
  ItineraryByDate,
  ItineraryStop,
  LandmarkCategory,
  SavedTrip,
} from '../types/explorer';
import {
  DAVAO_LANDMARKS,
  LANDMARK_CATEGORY_TABS,
  landmarkToItineraryStop,
} from '../scene/davaoGeo';
import {
  computeTotalItineraryDistanceMeters,
  countDestinationStops,
  defaultTripNameForDate,
  ensureCurrentLocationFirst,
  formatDateLabel,
  isCurrentLocationStop,
} from '../utils/itinerary';
import { formatDistance } from '../utils/camera';
import {
  buildGoogleMapsPlaceUrl,
  isCtrlLeftClick,
  openUrlInNewTab,
} from '../utils/googleMapsLinks';
import labelsRaw from '../scene/data/davaoLabels.json';
import { SAMAL_AND_DAVAO_POIS } from '../scene/samalAndDavaoPois';

interface ItineraryPanelProps {
  selectedDate: string;
  itineraries: ItineraryByDate;
  currentOriginStop: ItineraryStop;
  currentLocationNote: string | null;
  savedTrips: SavedTrip[];
  activeTripId: string | null;
  routeOverlayActive: boolean;
  activeStopIndex: number;
  terrainExaggeration: number;
  pinDropMode: boolean;
  onTogglePinDropMode: () => void;
  onSetCurrentLocationFromView: () => void;
  onUseGpsForCurrentLocation: () => void;
  onSelectDate: (dateKey: string) => void;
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
}

interface RawSearchPlace {
  id: string;
  name: string;
  subType?: string;
  lat: number;
  lng: number;
}

const rawLabelGroups = labelsRaw as unknown as {
  landmarks?: RawSearchPlace[];
  parks?: RawSearchPlace[];
  businesses?: RawSearchPlace[];
  dining?: RawSearchPlace[];
};

const CURATED_POI_LANDMARKS: DavaoLandmark[] = SAMAL_AND_DAVAO_POIS.map(
  (poi, idx) => {
    const isSamal = poi.lng > 125.668;
    const isMalagos = poi.lng < 125.50 && poi.lat > 7.13;
    const regionLabel = isSamal
      ? 'Island Garden City of Samal'
      : isMalagos
      ? 'Malagos · Baguio District, Davao City'
      : 'Davao City, Philippines';
    const primaryType =
      poi.category === 'resort'
        ? 'Resort & Lodging'
        : poi.category === 'dining'
        ? 'Restaurant & Café'
        : poi.category === 'business'
        ? 'Local Business & Market'
        : poi.category === 'park'
        ? 'Park & Waterfront'
        : poi.category === 'district'
        ? 'Barangay & District'
        : 'Landmark & Port';
    return {
      id: `poi-${idx}-${poi.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
      name: poi.name,
      address: regionLabel,
      lat: poi.lat,
      lng: poi.lng,
      category: isSamal
        ? ('samal' as const)
        : isMalagos
        ? ('malagos' as const)
        : poi.category === 'dining'
        ? ('food' as const)
        : poi.category === 'park'
        ? ('nature' as const)
        : ('landmarks' as const),
      primaryType,
      rating: 4.6,
      description: `${poi.name} · ${regionLabel}`,
    };
  }
);

const EXTRA_OSM_LANDMARKS: DavaoLandmark[] = [
  ...(rawLabelGroups.landmarks ?? []),
  ...(rawLabelGroups.parks ?? []),
  ...(rawLabelGroups.businesses ?? []),
  ...(rawLabelGroups.dining ?? []),
].map((item) => {
  const isSamal = item.lng > 125.668;
  const isMalagos = item.lng < 125.50 && item.lat > 7.13;
  const regionLabel = isSamal
    ? 'Samal Island, Davao del Norte'
    : isMalagos
    ? 'Malagos · Calinan, Davao City'
    : 'Davao City, Philippines';
  return {
    id: item.id,
    name: item.name,
    address: regionLabel,
    lat: item.lat,
    lng: item.lng,
    category: isSamal
      ? ('samal' as const)
      : isMalagos
      ? ('malagos' as const)
      : ('landmarks' as const),
    primaryType: item.subType || 'Place',
    rating: 4.5,
    description: `${item.name} (${regionLabel})`,
  };
});

export const ItineraryPanel: React.FC<ItineraryPanelProps> = ({
  selectedDate,
  itineraries,
  currentOriginStop,
  currentLocationNote,
  savedTrips,
  activeTripId,
  routeOverlayActive,
  activeStopIndex,
  terrainExaggeration,
  pinDropMode,
  onTogglePinDropMode,
  onSetCurrentLocationFromView,
  onUseGpsForCurrentLocation,
  onSelectDate,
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
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [activeCategory, setActiveCategory] =
    useState<LandmarkCategory>('landmarks');
  const [newTripName, setNewTripName] = useState('');
  const [renamingTripId, setRenamingTripId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');

  const rawStops = itineraries[selectedDate] ?? [];
  const stops = useMemo(
    () => ensureCurrentLocationFirst(rawStops, currentOriginStop),
    [rawStops, currentOriginStop]
  );
  const destinationCount = countDestinationStops(stops);
  const savedDateKeys = Object.keys(itineraries).sort();
  const totalDistanceMeters = computeTotalItineraryDistanceMeters(stops);
  const activeTrip = useMemo(
    () => savedTrips.find((t) => t.id === activeTripId) ?? null,
    [savedTrips, activeTripId]
  );

  const filteredLandmarks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (q.length > 0) {
      const seen = new Set<string>();
      const matches: DavaoLandmark[] = [];
      for (const list of [
        DAVAO_LANDMARKS,
        CURATED_POI_LANDMARKS,
        EXTRA_OSM_LANDMARKS,
      ]) {
        for (const l of list) {
          const norm = l.name.toLowerCase();
          if (seen.has(norm)) continue;
          if (
            norm.includes(q) ||
            l.address.toLowerCase().includes(q) ||
            l.primaryType.toLowerCase().includes(q)
          ) {
            seen.add(norm);
            matches.push(l);
            if (matches.length >= 28) return matches;
          }
        }
      }
      return matches;
    }
    return DAVAO_LANDMARKS.filter((l) => l.category === activeCategory);
  }, [searchQuery, activeCategory]);

  return (
    <div className="space-y-5">
      {/* Date Selection Section */}
      <section aria-label="Itinerary date">
        <div className="flex items-center justify-between mb-2">
          <label
            htmlFor="itinerary-date-input"
            className="text-xs font-medium text-slate-300 flex items-center gap-1.5"
          >
            <Calendar className="w-3.5 h-3.5 text-amber-400" />
            Trip Date
          </label>
          <span className="text-xs text-slate-400 font-mono-tabular">
            {formatDateLabel(selectedDate)}
          </span>
        </div>

        <input
          id="itinerary-date-input"
          type="date"
          value={selectedDate}
          onChange={(e) => {
            if (e.target.value) onSelectDate(e.target.value);
          }}
          className="w-full px-3 py-2 rounded-lg bg-white/[0.06] border border-white/10 text-sm text-white focus:outline-none focus:border-amber-400/70 transition-colors"
        />

        {savedDateKeys.length > 0 && (
          <div className="mt-2.5 flex flex-wrap gap-1.5">
            {savedDateKeys.map((dateKey) => {
              const count = itineraries[dateKey]?.length ?? 0;
              const isSelected = dateKey === selectedDate;
              return (
                <button
                  key={dateKey}
                  type="button"
                  onClick={() => onSelectDate(dateKey)}
                  className={`px-2.5 py-1 rounded-md text-xs transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    isSelected
                      ? 'bg-amber-500/20 text-amber-300 border border-amber-400/40'
                      : 'bg-white/[0.04] text-slate-300 border border-white/10 hover:bg-white/[0.08]'
                  }`}
                >
                  {formatDateLabel(dateKey)} · {count}
                </button>
              );
            })}
          </div>
        )}
      </section>

      <div className="h-px bg-white/10" />

      {/* Search & Curated Davao / Samal Landmark Picker */}
      <section aria-label="Add location to itinerary">
        <div className="flex items-center justify-between mb-2">
          <label
            htmlFor="davao-place-search"
            className="text-xs font-medium text-slate-300"
          >
            Add Location in Sequence
          </label>
          <button
            type="button"
            onClick={onTogglePinDropMode}
            className={`px-2 py-1 rounded-md text-[11px] font-medium inline-flex items-center gap-1 transition-colors cursor-pointer ${
              pinDropMode
                ? 'bg-amber-500 text-slate-950 font-semibold'
                : 'bg-white/[0.06] text-slate-300 hover:bg-white/[0.12] border border-white/10'
            }`}
          >
            <Crosshair className="w-3 h-3" />
            {pinDropMode ? 'Click 3D Map...' : 'Drop Pin'}
          </button>
        </div>

        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            id="davao-place-search"
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search Davao, Samal Island, or Malagos..."
            autoComplete="off"
            className="w-full pl-9 pr-9 py-2.5 rounded-lg bg-white/[0.06] border border-white/10 text-sm text-white placeholder:text-slate-400 focus:outline-none focus:border-amber-400/70 transition-colors"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label="Clear place search"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-white cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {/* Category Filter Grid */}
        {!searchQuery && (
          <div className="mt-3 grid grid-cols-2 gap-1.5">
            {LANDMARK_CATEGORY_TABS.map((category) => {
              const isActive = activeCategory === category.id;
              return (
                <button
                  key={category.id}
                  type="button"
                  onClick={() => setActiveCategory(category.id)}
                  className={`px-2.5 py-1.5 rounded-md text-xs font-medium text-left transition-colors truncate cursor-pointer ${
                    isActive
                      ? 'bg-amber-500/20 text-amber-200 border border-amber-400/40'
                      : 'bg-white/[0.04] text-slate-300 border border-white/10 hover:bg-white/[0.08]'
                  }`}
                >
                  {category.label}
                </button>
              );
            })}
          </div>
        )}

        {/* Matching Davao & Samal Locations */}
        {filteredLandmarks.length > 0 ? (
          <ul className="mt-2.5 space-y-1.5 max-h-48 overflow-y-auto drawer-scroll pr-1">
            {filteredLandmarks.map((place) => {
              const alreadyAdded = stops.some((s) => s.placeId === place.id);
              return (
                <li
                  key={place.id}
                  onClick={(e) => {
                    if (isCtrlLeftClick(e)) return;
                    onPreviewPlace?.(place);
                  }}
                  className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] hover:border-white/20 transition-colors cursor-pointer"
                >
                  <div className="min-w-0 flex-1">
                    <a
                      href={buildGoogleMapsPlaceUrl({
                        name: place.name,
                        lat: place.lat,
                        lng: place.lng,
                        category:
                          place.category === 'food'
                            ? 'dining'
                            : place.category === 'nature'
                            ? 'park'
                            : 'landmark',
                      })}
                      target="_blank"
                      rel="noopener noreferrer"
                      title={`${place.name} (Click to fly over · Ctrl+Click to open in Google Maps)`}
                      onClick={(e) => {
                        if (isCtrlLeftClick(e)) {
                          e.stopPropagation();
                          return;
                        }
                        e.preventDefault();
                        e.stopPropagation();
                        onPreviewPlace?.(place);
                      }}
                      onContextMenu={(e) => {
                        if (e.ctrlKey) {
                          e.preventDefault();
                          e.stopPropagation();
                          openUrlInNewTab(
                            buildGoogleMapsPlaceUrl({
                              name: place.name,
                              lat: place.lat,
                              lng: place.lng,
                              category:
                                place.category === 'food'
                                  ? 'dining'
                                  : place.category === 'nature'
                                  ? 'park'
                                  : 'landmark',
                            })
                          );
                        }
                      }}
                      className="block no-underline text-xs font-semibold text-white hover:text-amber-300 truncate cursor-pointer transition-colors"
                    >
                      {place.name}
                    </a>
                    <div className="text-[11px] text-slate-400 truncate">
                      {place.primaryType} · {place.rating.toFixed(1)}★
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onAddStop(
                        landmarkToItineraryStop(place, terrainExaggeration)
                      );
                    }}
                    disabled={alreadyAdded}
                    aria-label={`Add ${place.name} to itinerary`}
                    className={`px-2.5 py-1 rounded text-xs font-medium whitespace-nowrap shrink-0 inline-flex items-center gap-1 transition-colors cursor-pointer ${
                      alreadyAdded
                        ? 'bg-white/5 text-slate-500 cursor-default'
                        : 'bg-amber-500/20 hover:bg-amber-500 text-amber-300 hover:text-slate-950'
                    }`}
                  >
                    {!alreadyAdded && <Plus className="w-3 h-3" />}
                    {alreadyAdded ? 'Added' : 'Add'}
                  </button>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="mt-2.5 text-xs text-slate-400">
            No matching landmark found. Use <strong className="text-slate-200">Drop Pin</strong> to click anywhere on the 3D city.
          </p>
        )}
      </section>

      <div className="h-px bg-white/10" />

      {/* Ordered Sequential Stops List (Always starting with 1. Current Location) */}
      <section aria-label="Sequential itinerary stops">
        <div className="flex items-center justify-between gap-2 mb-2.5">
          <div>
            <h3 className="font-display text-sm font-semibold text-white">
              Route Sequence
            </h3>
            <div className="text-xs text-slate-400 font-mono-tabular mt-0.5">
              {destinationCount === 0
                ? 'Starts at Current Location'
                : `${stops.length} stops${
                    totalDistanceMeters > 0
                      ? ` · ${formatDistance(totalDistanceMeters)}`
                      : ''
                  }`}
            </div>
          </div>

          {destinationCount > 0 && (
            <button
              type="button"
              onClick={routeOverlayActive ? onExitRouteMode : onResumeRouteMode}
              aria-label={
                routeOverlayActive
                  ? 'Exit route mode without deleting sequence'
                  : 'Show route sequence on map'
              }
              className={`px-2.5 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                routeOverlayActive
                  ? 'bg-white/[0.07] hover:bg-white/[0.14] border border-white/12 text-slate-200'
                  : 'bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold'
              }`}
            >
              {routeOverlayActive ? (
                <>
                  <EyeOff className="w-3.5 h-3.5" />
                  Exit Route View
                </>
              ) : (
                <>
                  <Eye className="w-3.5 h-3.5" />
                  Show on Map
                </>
              )}
            </button>
          )}
        </div>

        {destinationCount > 0 && !routeOverlayActive && (
          <div className="mb-2.5 px-3 py-2 rounded-lg bg-white/[0.04] border border-white/10 text-[11px] text-slate-300 leading-relaxed">
            Normal map mode active. Your loaded route sequence is preserved below—select{' '}
            <strong className="text-white">Show on Map</strong> or click any stop to display it again.
          </div>
        )}

        <ol className="space-y-2" data-testid="itinerary-stop-list">
          {stops.map((stop, index) => {
            const isOrigin = index === 0 && isCurrentLocationStop(stop);
            const isActive =
              (destinationCount > 0 && routeOverlayActive && index === activeStopIndex) ||
              (destinationCount === 0 && isOrigin);

            return (
              <li
                key={stop.id}
                data-stop-origin={isOrigin ? 'true' : undefined}
                className={`rounded-lg border transition-colors ${
                  isActive
                    ? 'bg-amber-500/12 border-amber-400/45'
                    : 'bg-white/[0.03] border-white/[0.09] hover:bg-white/[0.06]'
                }`}
              >
                <div className="p-2.5 flex items-start gap-2.5">
                  <button
                    type="button"
                    onClick={() => onFocusStop(index)}
                    aria-label={`Focus stop ${index + 1}: ${stop.name}`}
                    className={`w-6 h-6 rounded-md font-mono-tabular text-xs font-semibold flex items-center justify-center shrink-0 mt-0.5 cursor-pointer transition-colors ${
                      isActive
                        ? 'bg-amber-500 text-slate-950'
                        : 'bg-white/10 text-slate-200 hover:bg-white/20'
                    }`}
                  >
                    {index + 1}
                  </button>

                  <a
                    href={buildGoogleMapsPlaceUrl({
                      name: stop.name,
                      lat: stop.lat,
                      lng: stop.lng,
                      category: 'landmark',
                    })}
                    target="_blank"
                    rel="noopener noreferrer"
                    title={`${stop.name} (Click to focus · Ctrl+Click for Google Maps)`}
                    onClick={(e) => {
                      if (isCtrlLeftClick(e)) {
                        return;
                      }
                      e.preventDefault();
                      onFocusStop(index);
                    }}
                    onContextMenu={(e) => {
                      if (e.ctrlKey) {
                        e.preventDefault();
                        openUrlInNewTab(
                          buildGoogleMapsPlaceUrl({
                            name: stop.name,
                            lat: stop.lat,
                            lng: stop.lng,
                            category: 'landmark',
                          })
                        );
                      }
                    }}
                    className="flex-1 min-w-0 text-left no-underline cursor-pointer"
                  >
                    <div className="text-xs font-semibold text-white hover:text-amber-300 truncate transition-colors">
                      {stop.name}
                    </div>
                    <div className="text-[11px] text-slate-400 truncate mt-0.5 font-mono-tabular">
                      {stop.address}
                    </div>
                    {isOrigin && currentLocationNote && (
                      <div className="text-[11px] text-amber-300 truncate mt-1">
                        {currentLocationNote}
                      </div>
                    )}
                  </a>

                  {isOrigin ? (
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={onSetCurrentLocationFromView}
                        aria-label="Set Current Location to current map view"
                        title="Set Current Location to current 3D map view"
                        className="px-2 py-1 rounded text-[11px] font-medium bg-white/[0.07] hover:bg-white/[0.14] border border-white/10 text-slate-200 hover:text-white inline-flex items-center gap-1 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
                      >
                        <Crosshair className="w-3 h-3 text-amber-400" />
                        <span>Set View</span>
                      </button>
                      <button
                        type="button"
                        onClick={onUseGpsForCurrentLocation}
                        aria-label="Use device GPS for Current Location"
                        title="Use device GPS location"
                        className="p-1.5 text-slate-400 hover:text-amber-300 rounded cursor-pointer"
                      >
                        <LocateFixed className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onFocusStop(index)}
                        aria-label="Fly to Current Location"
                        title="Fly to Current Location"
                        className="p-1.5 text-slate-400 hover:text-amber-300 rounded cursor-pointer"
                      >
                        <Compass className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ) : (
                    <div className="flex items-center gap-0.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => onFocusStop(index)}
                        aria-label={`Fly to ${stop.name}`}
                        title="Fly to location"
                        className="p-1.5 text-slate-400 hover:text-amber-300 rounded cursor-pointer"
                      >
                        <Compass className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={index <= 1}
                        onClick={() => onReorderStop(index, index - 1)}
                        aria-label={`Move ${stop.name} up`}
                        title="Move up"
                        className="p-1.5 text-slate-400 hover:text-white disabled:opacity-30 disabled:cursor-not-allowed rounded cursor-pointer"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={index === stops.length - 1}
                        onClick={() => onReorderStop(index, index + 1)}
                        aria-label={`Move ${stop.name} down`}
                        title="Move down"
                        className="p-1.5 text-slate-400 hover:text-white disabled:opacity-30 disabled:cursor-not-allowed rounded cursor-pointer"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onRemoveStop(stop.id)}
                        aria-label={`Remove ${stop.name}`}
                        title="Remove stop"
                        className="p-1.5 text-slate-400 hover:text-rose-400 rounded cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              </li>
            );
          })}
        </ol>

        {destinationCount === 0 && (
          <p className="mt-2.5 px-3 py-2 rounded-lg border border-dashed border-white/15 text-[11px] text-slate-400 leading-relaxed">
            Add Davao & Samal stops above in order, then press Play to fly leg by leg starting from{' '}
            <strong className="text-slate-200">Current Location</strong>.
          </p>
        )}
      </section>

      <div className="h-px bg-white/10" />

      {/* Saved Trips Section Directly Under Route Sequence */}
      <section aria-label="Saved trips" data-testid="saved-trips-section">
        <div className="flex items-baseline justify-between mb-2.5">
          <h3 className="font-display text-sm font-semibold text-white flex items-center gap-1.5">
            <Bookmark className="w-3.5 h-3.5 text-amber-400" />
            Saved Trips
          </h3>
          <span className="text-xs text-slate-400 font-mono-tabular">
            {savedTrips.length} {savedTrips.length === 1 ? 'trip' : 'trips'}
          </span>
        </div>

        {/* Save Current Route Sequence as Named Trip */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (destinationCount === 0) return;
            onSaveTrip(newTripName);
            setNewTripName('');
          }}
          className="space-y-2 mb-3"
        >
          <label htmlFor="save-trip-name-input" className="sr-only">
            Trip name (optional date or notes)
          </label>
          <div className="flex items-center gap-1.5">
            <input
              id="save-trip-name-input"
              type="text"
              value={newTripName}
              onChange={(e) => setNewTripName(e.target.value)}
              placeholder={defaultTripNameForDate(selectedDate)}
              disabled={destinationCount === 0}
              className="flex-1 min-w-0 px-3 py-2 rounded-lg bg-white/[0.06] border border-white/10 text-xs text-white placeholder:text-slate-400 focus:outline-none focus:border-amber-400/70 disabled:opacity-45 transition-colors"
            />
            <button
              type="submit"
              disabled={destinationCount === 0}
              aria-label="Save current route sequence as trip"
              className="px-3 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:bg-white/10 disabled:text-slate-500 text-slate-950 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer disabled:cursor-not-allowed"
            >
              Save as Trip
            </button>
          </div>

          {activeTrip && destinationCount > 0 && (
            <div className="flex items-center justify-between gap-2 text-[11px] text-slate-400">
              <span className="truncate">
                Loaded: <strong className="text-slate-200">{activeTrip.name}</strong>
              </span>
              <button
                type="button"
                onClick={onUpdateActiveTrip}
                className="text-amber-300 hover:text-amber-200 font-medium whitespace-nowrap shrink-0 cursor-pointer"
              >
                Update Stops
              </button>
            </div>
          )}
        </form>

        {savedTrips.length === 0 ? (
          <p className="text-xs text-slate-400 leading-relaxed">
            Save your current Route Sequence as a named trip to reload anytime or rename with travel dates and notes.
          </p>
        ) : (
          <ul className="space-y-2" data-testid="saved-trips-list">
            {savedTrips.map((trip) => {
              const isLoaded = trip.id === activeTripId;
              const isRenaming = renamingTripId === trip.id;
              const tripDist = computeTotalItineraryDistanceMeters(trip.stops);

              return (
                <li
                  key={trip.id}
                  className={`p-2.5 rounded-lg border transition-colors ${
                    isLoaded
                      ? 'bg-amber-500/10 border-amber-400/40'
                      : 'bg-white/[0.03] border-white/[0.09]'
                  }`}
                >
                  {isRenaming ? (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        if (renameDraft.trim()) {
                          onRenameSavedTrip(trip.id, renameDraft);
                        }
                        setRenamingTripId(null);
                      }}
                      className="flex items-center gap-1.5"
                    >
                      <label htmlFor={`rename-trip-${trip.id}`} className="sr-only">
                        Rename trip {trip.name}
                      </label>
                      <input
                        id={`rename-trip-${trip.id}`}
                        type="text"
                        value={renameDraft}
                        onChange={(e) => setRenameDraft(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Escape') {
                            setRenamingTripId(null);
                          }
                        }}
                        autoFocus
                        className="flex-1 min-w-0 px-2.5 py-1.5 rounded-md bg-white/[0.08] border border-amber-400/60 text-xs text-white focus:outline-none"
                      />
                      <button
                        type="submit"
                        aria-label={`Save new name for ${trip.name}`}
                        className="p-1.5 rounded-md bg-amber-500 text-slate-950 hover:bg-amber-400 cursor-pointer"
                      >
                        <Check className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setRenamingTripId(null)}
                        aria-label="Cancel trip rename"
                        className="p-1.5 rounded-md bg-white/10 text-slate-300 hover:text-white cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </form>
                  ) : (
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-semibold text-white truncate">
                          {trip.name}
                        </div>
                        <div className="text-[11px] text-slate-400 font-mono-tabular mt-0.5 truncate">
                          {trip.stops.length}{' '}
                          {trip.stops.length === 1 ? 'stop' : 'stops'}
                          {tripDist > 0 ? ` · ${formatDistance(tripDist)}` : ''}
                          {' · '}
                          {formatDateLabel(trip.dateKey)}
                        </div>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => onLoadSavedTrip(trip)}
                          aria-label={`Load trip ${trip.name}`}
                          className="px-2 py-1 rounded text-[11px] font-medium bg-white/[0.08] hover:bg-amber-500 text-slate-200 hover:text-slate-950 inline-flex items-center gap-1 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
                        >
                          <FolderOpen className="w-3 h-3" />
                          Load
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setRenamingTripId(trip.id);
                            setRenameDraft(trip.name);
                          }}
                          aria-label={`Rename trip ${trip.name}`}
                          title="Rename trip"
                          className="p-1.5 text-slate-400 hover:text-white rounded cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteSavedTrip(trip.id)}
                          aria-label={`Delete trip ${trip.name}`}
                          title="Delete trip"
                          className="p-1.5 text-slate-400 hover:text-rose-400 rounded cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
};
