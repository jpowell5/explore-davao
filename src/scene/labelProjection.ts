import type {
  DataDetailLevel,
  MapLabelCategory,
  MapLabelVisibility,
  ProjectedMapLabel,
} from '../types/explorer';

export interface WorldMapLabelEntry {
  id: string;
  name: string;
  category: MapLabelCategory;
  subType?: string;
  lat: number;
  lng: number;
  x: number;
  z: number;
  baseY: number;
  priority: number;
  minDist: number;
  maxDist: number;
}

export interface ProjectLabelsInput {
  entries: WorldMapLabelEntry[];
  visibility: MapLabelVisibility;
  /** Controls density & minimum priority threshold ('minimal' | 'standard' | 'maximum') */
  dataDetailLevel?: DataDetailLevel;
  /** Column-major 4x4 projectionMatrix * matrixWorldInverse (Three.js Matrix4.elements) */
  vpElements: ArrayLike<number>;
  cameraPos: { x: number; y: number; z: number };
  viewportWidth: number;
  viewportHeight: number;
  maxVisible?: number;
  /** Optional left inset when the left drawer is open so labels avoid hiding under it */
  leftInsetPx?: number;
  /** Optional focused/pinned label from a clicked card that must always display when in view */
  pinnedEntry?: WorldMapLabelEntry | null;
}

interface Rect2D {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

function rectsOverlap(a: Rect2D, b: Rect2D): boolean {
  return !(a.x2 < b.x1 || a.x1 > b.x2 || a.y2 < b.y1 || a.y1 > b.y2);
}

export type LabelToggleKey = Exclude<keyof MapLabelVisibility, 'enabled'>;

export const TOTAL_LABEL_CATEGORIES = 7;

export function enableAllLabelCategories(): MapLabelVisibility {
  return {
    enabled: true,
    landmarks: true,
    resorts: true,
    parks: true,
    businesses: true,
    dining: true,
    streets: true,
    districts: true,
  };
}

export function disableAllLabelCategories(): MapLabelVisibility {
  return {
    enabled: false,
    landmarks: false,
    resorts: false,
    parks: false,
    businesses: false,
    dining: false,
    streets: false,
    districts: false,
  };
}

export function soloLabelCategory(targetKey: LabelToggleKey): MapLabelVisibility {
  return {
    enabled: true,
    landmarks: targetKey === 'landmarks',
    resorts: targetKey === 'resorts',
    parks: targetKey === 'parks',
    businesses: targetKey === 'businesses',
    dining: targetKey === 'dining',
    streets: targetKey === 'streets',
    districts: targetKey === 'districts',
  };
}

export function toggleLabelCategory(
  current: MapLabelVisibility,
  key: LabelToggleKey,
  checked: boolean
): MapLabelVisibility {
  if (!current.enabled) {
    return checked ? soloLabelCategory(key) : disableAllLabelCategories();
  }
  const nextState: MapLabelVisibility = {
    ...current,
    [key]: checked,
  };
  const anyLeft =
    nextState.landmarks ||
    nextState.resorts ||
    nextState.parks ||
    nextState.businesses ||
    nextState.dining ||
    nextState.streets ||
    nextState.districts;
  if (!anyLeft) {
    return disableAllLabelCategories();
  }
  return {
    ...nextState,
    enabled: true,
  };
}

export function countEnabledLabelCategories(vis: MapLabelVisibility): number {
  if (!vis.enabled) return 0;
  let count = 0;
  if (vis.landmarks) count++;
  if (vis.resorts) count++;
  if (vis.parks) count++;
  if (vis.businesses) count++;
  if (vis.dining) count++;
  if (vis.streets) count++;
  if (vis.districts) count++;
  return count;
}

export function isCategoryVisible(
  category: MapLabelCategory,
  vis: MapLabelVisibility
): boolean {
  if (!vis.enabled) return false;
  switch (category) {
    case 'landmark':
      return vis.landmarks;
    case 'resort':
      return vis.resorts;
    case 'park':
      return vis.parks;
    case 'business':
      return vis.businesses;
    case 'dining':
      return vis.dining;
    case 'street':
      return vis.streets;
    case 'district':
      return vis.districts;
  }
}

/**
 * Projects 3D world-space Davao & Samal places, resorts, businesses, street names, and districts
 * into crisp, collision-culled 2D viewport coordinates with smooth distance LOD and data detail tiers.
 */
export function projectAndCullMapLabels(
  input: ProjectLabelsInput
): ProjectedMapLabel[] {
  const {
    entries,
    visibility,
    dataDetailLevel = 'maximum',
    vpElements: m,
    cameraPos,
    viewportWidth,
    viewportHeight,
    maxVisible,
    leftInsetPx = 0,
    pinnedEntry = null,
  } = input;

  if (viewportWidth <= 0 || viewportHeight <= 0) {
    return [];
  }
  if (!visibility.enabled && !pinnedEntry) {
    return [];
  }

  const minPriority =
    dataDetailLevel === 'minimal'
      ? 9.15
      : dataDetailLevel === 'standard'
      ? 7.9
      : 0;
  const effectiveMaxVisible =
    maxVisible ??
    (dataDetailLevel === 'minimal'
      ? 22
      : dataDetailLevel === 'standard'
      ? 44
      : 72);

  const minX = leftInsetPx + 14;
  const maxX = Math.max(minX + 120, viewportWidth - 20);
  const minY = 22;
  const maxY = Math.max(minY + 60, viewportHeight - 24);

  const padX = 5;
  const padY = 3;

  // Reserve HUD exclusion zones so projected <a title="..."> map labels and tooltips
  // never intrude over Shortcuts, Flight Speed, Route View, or the right-hand Controls Drawer.
  const bottomRightHudRect: Rect2D = {
    x1: Math.max(0, viewportWidth - 348),
    y1: Math.max(0, viewportHeight - 136),
    x2: viewportWidth,
    y2: viewportHeight,
  };
  const rightRailHudRect: Rect2D = {
    x1: Math.max(0, viewportWidth - 208),
    y1: 8,
    x2: viewportWidth,
    y2: Math.min(viewportHeight, 596),
  };
  const bottomLeftHudRect: Rect2D = {
    x1: 0,
    y1: Math.max(0, viewportHeight - 76),
    x2: Math.min(viewportWidth, leftInsetPx + 196),
    y2: viewportHeight,
  };

  const acceptedRects: Rect2D[] = [
    bottomRightHudRect,
    rightRailHudRect,
    bottomLeftHudRect,
  ];
  const result: ProjectedMapLabel[] = [];

  // 1. Project the pinned/focused card tag FIRST so it is guaranteed visible when in front of the camera
  if (pinnedEntry) {
    const pClipX =
      m[0] * pinnedEntry.x +
      m[4] * pinnedEntry.baseY +
      m[8] * pinnedEntry.z +
      m[12];
    const pClipY =
      m[1] * pinnedEntry.x +
      m[5] * pinnedEntry.baseY +
      m[9] * pinnedEntry.z +
      m[13];
    const pClipZ =
      m[2] * pinnedEntry.x +
      m[6] * pinnedEntry.baseY +
      m[10] * pinnedEntry.z +
      m[14];
    const pClipW =
      m[3] * pinnedEntry.x +
      m[7] * pinnedEntry.baseY +
      m[11] * pinnedEntry.z +
      m[15];

    if (pClipW > 0.001) {
      const pNdcX = pClipX / pClipW;
      const pNdcY = pClipY / pClipW;
      const pNdcZ = pClipZ / pClipW;
      if (
        pNdcZ >= -1.05 &&
        pNdcZ <= 1.05 &&
        pNdcX >= -1.25 &&
        pNdcX <= 1.25 &&
        pNdcY >= -1.25 &&
        pNdcY <= 1.25
      ) {
        const rawSx = (pNdcX * 0.5 + 0.5) * viewportWidth;
        const rawSy = (-pNdcY * 0.5 + 0.5) * viewportHeight;
        const pCharW =
          pinnedEntry.category === 'district'
            ? 7.4
            : pinnedEntry.category === 'street'
            ? 6.2
            : 6.8;
        const pWidth = Math.min(
          Math.max(120, maxX - minX - 8),
          Math.max(68, pinnedEntry.name.length * pCharW + 30)
        );
        const pHeight = 26;

        const halfW = pWidth * 0.5;
        const halfH = pHeight * 0.5;
        let clampedSx = Math.max(
          minX + halfW,
          Math.min(maxX - halfW, rawSx)
        );
        let clampedSy = Math.max(
          minY + halfH,
          Math.min(maxY - halfH, rawSy)
        );

        // Keep pinned tag clear of the right-edge Vista & Altitude rail HUD
        if (
          clampedSx + halfW + padX > rightRailHudRect.x1 &&
          clampedSy + halfH + padY > rightRailHudRect.y1 &&
          clampedSy - halfH - padY < rightRailHudRect.y2
        ) {
          clampedSx = Math.max(
            minX + halfW,
            rightRailHudRect.x1 - halfW - padX - 4
          );
        }

        // Keep pinned tag clear of the bottom-right Shortcuts + Flight Speed HUD
        if (
          clampedSx + halfW + padX > bottomRightHudRect.x1 &&
          clampedSy + halfH + padY > bottomRightHudRect.y1
        ) {
          clampedSy = Math.max(
            minY + halfH,
            bottomRightHudRect.y1 - halfH - padY - 2
          );
        }

        acceptedRects.push({
          x1: clampedSx - halfW - padX,
          y1: clampedSy - halfH - padY,
          x2: clampedSx + halfW + padX,
          y2: clampedSy + halfH + padY,
        });

        result.push({
          id: pinnedEntry.id,
          name: pinnedEntry.name,
          category: pinnedEntry.category,
          subType: pinnedEntry.subType,
          lat: pinnedEntry.lat,
          lng: pinnedEntry.lng,
          x: Math.round(clampedSx * 10) / 10,
          y: Math.round(clampedSy * 10) / 10,
          opacity: 1,
          priority: Math.max(15, pinnedEntry.priority),
          isPinned: true,
        });
      }
    }
  }

  if (!visibility.enabled) {
    return result;
  }

  const pinnedNormName = pinnedEntry
    ? pinnedEntry.name.trim().toLowerCase()
    : '';

  interface Candidate {
    entry: WorldMapLabelEntry;
    sx: number;
    sy: number;
    dist: number;
    opacity: number;
    score: number;
    width: number;
    height: number;
  }

  const candidates: Candidate[] = [];

  for (let i = 0; i < entries.length; i++) {
    const e = entries[i];
    if (pinnedEntry) {
      if (e.id === pinnedEntry.id) continue;
      if (e.name.trim().toLowerCase() === pinnedNormName) continue;
      // Suppress overlapping catalog twin at virtually the same world coordinate (< 3.2 units = 32m)
      if (
        Math.hypot(e.x - pinnedEntry.x, e.z - pinnedEntry.z) < 3.2 &&
        (pinnedNormName.includes(e.name.trim().toLowerCase()) ||
          e.name.trim().toLowerCase().includes(pinnedNormName))
      ) {
        continue;
      }
    }
    if (!isCategoryVisible(e.category, visibility)) continue;
    if (e.priority < minPriority) continue;

    const dx = e.x - cameraPos.x;
    const dy = e.baseY - cameraPos.y;
    const dz = e.z - cameraPos.z;
    const dist = Math.hypot(dx, dy, dz);

    const distScale =
      dataDetailLevel === 'minimal'
        ? 0.78
        : dataDetailLevel === 'standard'
        ? 0.92
        : 1.08;
    if (dist < e.minDist || dist > e.maxDist * distScale) continue;

    // Multiply column-major 4x4 matrix * (x, baseY, z, 1)
    const clipX = m[0] * e.x + m[4] * e.baseY + m[8] * e.z + m[12];
    const clipY = m[1] * e.x + m[5] * e.baseY + m[9] * e.z + m[13];
    const clipZ = m[2] * e.x + m[6] * e.baseY + m[10] * e.z + m[14];
    const clipW = m[3] * e.x + m[7] * e.baseY + m[11] * e.z + m[15];

    if (clipW <= 0.001) continue;

    const ndcX = clipX / clipW;
    const ndcY = clipY / clipW;
    const ndcZ = clipZ / clipW;

    if (ndcZ < -1 || ndcZ > 1 || ndcX < -1.05 || ndcX > 1.05 || ndcY < -1.05 || ndcY > 1.05) {
      continue;
    }

    const sx = (ndcX * 0.5 + 0.5) * viewportWidth;
    const sy = (-ndcY * 0.5 + 0.5) * viewportHeight;

    const charW = e.category === 'district' ? 7.2 : e.category === 'street' ? 6.0 : 6.4;
    const width = Math.min(220, Math.max(58, e.name.length * charW + 24));
    const height = e.category === 'district' ? 24 : e.category === 'street' ? 20 : 22;

    if (
      sx - width * 0.5 < minX ||
      sx + width * 0.5 > maxX ||
      sy - height * 0.5 < minY ||
      sy + height * 0.5 > maxY
    ) {
      continue;
    }

    // Smooth fade near minDist and maxDist boundaries
    const fadeIn =
      e.minDist > 12 ? Math.min(1, (dist - e.minDist) / Math.max(18, e.minDist * 0.35)) : 1;
    const fadeOut = Math.min(
      1,
      (e.maxDist - dist) / Math.max(25, e.maxDist * 0.22)
    );
    const opacity = Math.max(0.15, Math.min(1, Math.min(fadeIn, fadeOut)));

    // Favor higher priority + closer labels
    const score = e.priority * 10 - dist * 0.045;

    candidates.push({
      entry: e,
      sx,
      sy,
      dist,
      opacity,
      score,
      width,
      height,
    });
  }

  candidates.sort((a, b) => b.score - a.score);

  for (let i = 0; i < candidates.length && result.length < effectiveMaxVisible; i++) {
    const c = candidates[i];
    const rect: Rect2D = {
      x1: c.sx - c.width * 0.5 - padX,
      y1: c.sy - c.height * 0.5 - padY,
      x2: c.sx + c.width * 0.5 + padX,
      y2: c.sy + c.height * 0.5 + padY,
    };

    let overlaps = false;
    for (let j = 0; j < acceptedRects.length; j++) {
      if (rectsOverlap(rect, acceptedRects[j])) {
        overlaps = true;
        break;
      }
    }
    if (overlaps) continue;

    acceptedRects.push(rect);
    result.push({
      id: c.entry.id,
      name: c.entry.name,
      category: c.entry.category,
      subType: c.entry.subType,
      lat: c.entry.lat,
      lng: c.entry.lng,
      x: Math.round(c.sx * 10) / 10,
      y: Math.round(c.sy * 10) / 10,
      opacity: Math.round(c.opacity * 100) / 100,
      priority: c.entry.priority,
    });
  }

  return result;
}
