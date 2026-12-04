import type { MapLabelCategory } from '../types/explorer';

export interface GoogleMapsLinkTarget {
  name: string;
  lat: number;
  lng: number;
  category?: MapLabelCategory;
  subType?: string;
}

/**
 * Cleans display-only elevation/formatting tokens (e.g. "SHRINE HILLS · 130M" -> "Shrine Hills")
 * and path slashes so the place name resolves cleanly in Google Maps search URLs.
 */
export function cleanLabelNameForGoogleMaps(
  rawName: string,
  category?: MapLabelCategory
): string {
  let cleaned = rawName
    .replace(/\s*·\s*[\d,]+\s*m\b/gi, '')
    .replace(/\s*·\s*/g, ', ')
    .replace(/\/+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (
    category === 'district' &&
    cleaned.length > 2 &&
    cleaned === cleaned.toUpperCase()
  ) {
    cleaned = cleaned
      .toLowerCase()
      .replace(/\b([a-z])/g, (m) => m.toUpperCase())
      .replace(/\bCbd\b/g, 'CBD')
      .replace(/\bDvo\b/g, 'DVO');
  }

  return cleaned || rawName.trim();
}

/**
 * Infers the geographic locality suffix (Davao City, Samal Island, Talikud Island, etc.)
 * from coordinates so Google Maps opens the exact local restaurant, hotel, or business.
 */
export function resolveLocalityForCoords(
  cleanName: string,
  lat: number,
  lng: number
): string {
  const lower = cleanName.toLowerCase();
  const hasPhilippines = /\bphilippines\b/i.test(lower);

  // Talikud Island (southwest of Kaputian, Samal)
  if (lat < 6.958 && lng > 125.672) {
    if (/\btalikud\b/i.test(lower)) {
      return hasPhilippines ? '' : 'Samal, Philippines';
    }
    return 'Talikud Island, Samal, Philippines';
  }

  // Island Garden City of Samal (IGaCoS)
  if (lng > 125.666 && lat > 6.955) {
    if (/\bsamal\b|\bigacos\b/i.test(lower)) {
      return hasPhilippines ? '' : 'Philippines';
    }
    return 'Samal Island, Philippines';
  }

  // Mount Apo summit & high slopes
  if (lat < 7.01 && lng < 125.33) {
    if (/\bdavao\b/i.test(lower)) {
      return hasPhilippines ? '' : 'Philippines';
    }
    return 'Davao, Philippines';
  }

  // Mainland Davao City (Poblacion, Sta. Ana, Lanang, Matina, Talomo, Toril, Calinan, Malagos)
  if (/\bdavao\b/i.test(lower)) {
    return hasPhilippines ? '' : 'Philippines';
  }
  return 'Davao City, Philippines';
}

/**
 * Builds a Google Maps URL that searches for the specific restaurant, hotel, resort,
 * business, park, landmark, street, or district anchored directly at its exact (lat, lng).
 */
export function buildGoogleMapsPlaceUrl(target: GoogleMapsLinkTarget): string {
  const cleanName = cleanLabelNameForGoogleMaps(target.name, target.category);
  const locality = resolveLocalityForCoords(cleanName, target.lat, target.lng);
  const fullQuery = locality ? `${cleanName}, ${locality}` : cleanName;

  const zoom =
    target.category === 'district'
      ? 14
      : target.category === 'street'
      ? 17
      : target.category === 'landmark' || target.category === 'park'
      ? 18
      : 19;

  const latStr = target.lat.toFixed(6);
  const lngStr = target.lng.toFixed(6);
  return `https://www.google.com/maps/search/${encodeURIComponent(fullQuery)}/@${latStr},${lngStr},${zoom}z`;
}

/**
 * Returns true when a mouse/pointer click event represents Ctrl + Left Click
 * (also supporting Meta/Cmd + Left Click for macOS convenience).
 */
export function isCtrlLeftClick(event: {
  button?: number;
  ctrlKey?: boolean;
  metaKey?: boolean;
}): boolean {
  const isLeftButton = event.button === undefined || event.button === 0;
  return isLeftButton && Boolean(event.ctrlKey || event.metaKey);
}

/**
 * Opens an external URL in a new browser tab using a temporary native `<a target="_blank">`
 * element (avoiding `window.open` restrictions in sandboxed iframes).
 */
export function openUrlInNewTab(url: string): void {
  if (typeof document === 'undefined') return;
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.target = '_blank';
  anchor.rel = 'noopener noreferrer';
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
}
