import { useCallback, useState } from 'react';
import api from '../services/api';
import { DEMO_LOCATION, loadLocation, saveLocation } from '../utils/location';

/** Shared GPS / Demo Hub location picker. Persists to localStorage and syncs POST /api/location/update. */
export function useUserLocation() {
  const [location, setLocation] = useState(() => loadLocation()); // { lat, lon, source }
  const [locating, setLocating] = useState(false);
  const [error, setError] = useState('');

  const apply = useCallback((lat, lon, source) => {
    const loc = { lat, lon, source };
    saveLocation(loc);
    setLocation(loc);
    api.post('/api/location/update', { lat, lon }).catch(() => {});
  }, []);

  const chooseDemo = useCallback(() => {
    setError('');
    apply(DEMO_LOCATION.lat, DEMO_LOCATION.lon, 'demo');
  }, [apply]);

  const chooseGps = useCallback(() => {
    if (!navigator.geolocation) {
      setError('Geolocation is not supported. Use the Demo Hub instead.');
      return;
    }
    setLocating(true);
    setError('');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        apply(pos.coords.latitude, pos.coords.longitude, 'gps');
        setLocating(false);
      },
      (err) => {
        setLocating(false);
        setError(
          err.code === err.PERMISSION_DENIED
            ? 'Location permission denied. Use the Demo Hub instead.'
            : 'Could not get your location. Use the Demo Hub instead.'
        );
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 }
    );
  }, [apply]);

  return { location, locating, error, chooseGps, chooseDemo };
}
