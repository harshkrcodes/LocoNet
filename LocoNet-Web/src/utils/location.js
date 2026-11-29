import { LOCATION_KEY } from '../services/api';

export const DEMO_LOCATION = {
  lat: parseFloat(import.meta.env.VITE_DEMO_LAT) || 23.2599,
  lon: parseFloat(import.meta.env.VITE_DEMO_LON) || 77.4126,
};

export function saveLocation(loc) {
  try {
    localStorage.setItem(LOCATION_KEY, JSON.stringify(loc));
  } catch {
    /* ignore */
  }
}

export function loadLocation() {
  try {
    const raw = localStorage.getItem(LOCATION_KEY);
    if (!raw) return null;
    const loc = JSON.parse(raw);
    return typeof loc?.lat === 'number' && typeof loc?.lon === 'number' ? loc : null;
  } catch {
    return null;
  }
}

export function formatDistance(meters) {
  if (meters == null) return '';
  return meters < 1000 ? `${Math.round(meters)} m` : `${(meters / 1000).toFixed(1)} km`;
}
