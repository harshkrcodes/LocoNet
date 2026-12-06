import { useCallback, useState } from 'react';
import api from '../services/api';
import { loadLocation, saveLocation } from '../utils/location';

// Older builds could have saved a preset "demo" location - ignore it so the user is asked for real GPS.
const loadRealLocation = () => {
  const saved = loadLocation();
  return saved && saved.source !== 'demo' ? saved : null;
};

/**
 * Shared GPS location picker. Persists to localStorage and syncs POST /api/location/update.
 * `fixCount` increases after every successful GPS fix (even at identical coordinates), so pages can
 * add it to their fetch effects to re-load nearby data on Refresh.
 */
export function useUserLocation() {
  const [location, setLocation] = useState(loadRealLocation); // { lat, lon, source }
  const [locating, setLocating] = useState(false);
  const [error, setError] = useState('');
  const [fixCount, setFixCount] = useState(0);

  const chooseGps = useCallback(() => {
    if (!navigator.geolocation) {
      setError('Geolocation is not supported by this browser.');
      return;
    }
    setLocating(true);
    setError('');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const loc = { lat: pos.coords.latitude, lon: pos.coords.longitude, source: 'gps' };
        saveLocation(loc);
        setLocation(loc);
        setFixCount((n) => n + 1);
        setLocating(false);
        api.post('/api/location/update', { lat: loc.lat, lon: loc.lon }).catch(() => {});
      },
      (err) => {
        setLocating(false);
        setError(
          err.code === err.PERMISSION_DENIED
            ? 'Location permission denied. Allow location access in your browser and try again.'
            : 'Could not get your location. Please try again.'
        );
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
    );
  }, []);

  return { location, locating, error, fixCount, chooseGps };
}
