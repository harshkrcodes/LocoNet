import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Circle, MapContainer, Marker, Popup, TileLayer, useMap } from 'react-leaflet';
import L from 'leaflet';
import { Loader2, LocateFixed, MapPinned, MessageCircle, Users } from 'lucide-react';
import api, { getErrorMessage } from '../services/api';
import { DEMO_LOCATION, formatDistance, loadLocation, saveLocation } from '../utils/location';
import { btnGhost } from '../utils/ui';
import AiMatchesCard from '../components/AiMatchesCard.jsx';

const RADII = [
  { label: '1 km', value: 1000 },
  { label: '5 km', value: 5000 },
  { label: '10 km', value: 10000 },
];
const ZOOM_BY_RADIUS = { 1000: 15, 5000: 13, 10000: 12 };

const dot = (color) =>
  L.divIcon({
    className: '',
    html: `<div style="width:16px;height:16px;border-radius:9999px;background:${color};border:2px solid #fff;box-shadow:0 0 0 4px ${color}55"></div>`,
    iconSize: [16, 16],
    iconAnchor: [8, 8],
    popupAnchor: [0, -10],
  });
const meIcon = dot('#3b82f6');
const userIcon = dot('#f97316');

function Recenter({ lat, lon, zoom }) {
  const map = useMap();
  useEffect(() => {
    map.setView([lat, lon], zoom);
  }, [lat, lon, zoom, map]);
  return null;
}

export default function MapPage() {
  const navigate = useNavigate();
  const [position, setPosition] = useState(() => loadLocation()); // { lat, lon, source }
  const [useDemo, setUseDemo] = useState(() => loadLocation()?.source === 'demo');
  const [radius, setRadius] = useState(5000);
  const [users, setUsers] = useState([]);
  const [locating, setLocating] = useState(false);
  const [loadingNearby, setLoadingNearby] = useState(false);
  const [error, setError] = useState('');

  // Save locally + sync to backend: POST /api/location/update { lat, lon }
  const applyPosition = useCallback(async (lat, lon, source) => {
    const loc = { lat, lon, source };
    setPosition(loc);
    saveLocation(loc);
    try {
      await api.post('/api/location/update', { lat, lon });
    } catch (err) {
      setError(`Location sync failed: ${getErrorMessage(err)}`);
    }
  }, []);

  const locateMe = useCallback(() => {
    if (!navigator.geolocation) {
      setError('Geolocation is not supported by this browser. Try the Demo Hub.');
      return;
    }
    setLocating(true);
    setError('');
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        await applyPosition(pos.coords.latitude, pos.coords.longitude, 'gps');
        setLocating(false);
      },
      (err) => {
        setLocating(false);
        setError(
          err.code === err.PERMISSION_DENIED
            ? 'Location permission denied. Switch on "Demo Hub" to preview nearby users.'
            : 'Could not get your location. Switch on "Demo Hub" to preview nearby users.'
        );
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 }
    );
  }, [applyPosition]);

  const toggleDemo = () => {
    if (useDemo) {
      setUseDemo(false);
      locateMe();
    } else {
      setUseDemo(true);
      setError('');
      applyPosition(DEMO_LOCATION.lat, DEMO_LOCATION.lon, 'demo');
    }
  };

  // Initial positioning
  useEffect(() => {
    if (useDemo) applyPosition(DEMO_LOCATION.lat, DEMO_LOCATION.lon, 'demo');
    else locateMe();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // GET /api/location/nearby?lat&lon&radiusMeters
  useEffect(() => {
    if (!position) return;
    let cancelled = false;
    setLoadingNearby(true);
    api
      .get('/api/location/nearby', {
        params: { lat: position.lat, lon: position.lon, radiusMeters: radius },
      })
      .then((res) => !cancelled && setUsers(Array.isArray(res.data) ? res.data : []))
      .catch((err) => !cancelled && setError(getErrorMessage(err)))
      .finally(() => !cancelled && setLoadingNearby(false));
    return () => {
      cancelled = true;
    };
  }, [position?.lat, position?.lon, radius]); // eslint-disable-line react-hooks/exhaustive-deps

  const center = position || { lat: DEMO_LOCATION.lat, lon: DEMO_LOCATION.lon };
  const zoom = ZOOM_BY_RADIUS[radius];
  const visibleUsers = users.filter((u) => u.latitude != null && u.longitude != null);

  return (
    <div className="relative h-[calc(100dvh-3.5rem)] w-full">
      {/* Control panel */}
      <div className="absolute left-3 right-3 top-3 z-[1000] max-h-[calc(100%-1.5rem)] space-y-3 overflow-y-auto sm:right-auto sm:w-80">
        <div className="space-y-3 rounded-xl border border-slate-800 bg-slate-950/90 p-3 shadow-xl shadow-black/50 backdrop-blur">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-semibold">
              <Users className="h-4 w-4 text-indigo-400" />
              {loadingNearby ? 'Searching…' : `${visibleUsers.length} nearby`}
            </div>
            {(loadingNearby || locating) && <Loader2 className="h-4 w-4 animate-spin text-slate-400" />}
          </div>

          <div className="grid grid-cols-3 gap-1 rounded-lg bg-slate-900 p-1">
            {RADII.map((r) => (
              <button
                key={r.value}
                onClick={() => setRadius(r.value)}
                className={
                  'rounded-md py-1.5 text-xs font-semibold transition ' +
                  (radius === r.value ? 'bg-indigo-600 text-white' : 'text-slate-400 hover:text-slate-100')
                }
              >
                {r.label}
              </button>
            ))}
          </div>

          <div className="flex gap-2">
            <button onClick={locateMe} disabled={locating || useDemo} className={`${btnGhost} flex-1`}>
              <LocateFixed className="h-4 w-4" />
              My location
            </button>
            <button
              onClick={toggleDemo}
              className={
                'inline-flex flex-1 items-center justify-center gap-2 rounded-lg border px-3 py-2 text-sm font-medium transition ' +
                (useDemo
                  ? 'border-amber-500/50 bg-amber-500/15 text-amber-300'
                  : 'border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800')
              }
            >
              <MapPinned className="h-4 w-4" />
              Demo Hub {useDemo ? 'ON' : 'OFF'}
            </button>
          </div>

          {position && (
            <p className="text-[11px] text-slate-500">
              {position.source === 'demo' ? 'Using demo hub location' : 'Using your GPS location'} ·{' '}
              {position.lat.toFixed(4)}, {position.lon.toFixed(4)}
            </p>
          )}

          {error && (
            <p className="rounded-lg border border-red-500/30 bg-red-500/10 px-2.5 py-2 text-xs text-red-300">{error}</p>
          )}
        </div>

        <AiMatchesCard position={position} radius={radius} />
      </div>

      <MapContainer center={[center.lat, center.lon]} zoom={zoom} scrollWheelZoom className="h-full w-full">
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />
        <Recenter lat={center.lat} lon={center.lon} zoom={zoom} />

        {position && (
          <>
            <Circle
              center={[position.lat, position.lon]}
              radius={radius}
              pathOptions={{ color: '#6366f1', weight: 2, fillColor: '#6366f1', fillOpacity: 0.1 }}
            />
            <Marker position={[position.lat, position.lon]} icon={meIcon}>
              <Popup>
                <strong>You are here</strong>
              </Popup>
            </Marker>
          </>
        )}

        {visibleUsers.map((u) => (
          <Marker key={u.id} position={[u.latitude, u.longitude]} icon={userIcon}>
            <Popup>
              <div className="min-w-[160px] space-y-2">
                <div>
                  <p className="text-sm font-semibold">{u.fullName}</p>
                  <p className="text-xs text-slate-400">{formatDistance(u.distanceInMeters)} away</p>
                </div>
                <div className="flex flex-wrap gap-1.5 text-[11px]">
                  {u.intent && (
                    <span className="rounded-full bg-indigo-500/20 px-2 py-0.5 text-indigo-300">{u.intent}</span>
                  )}
                  {u.userTier && (
                    <span className="rounded-full bg-amber-500/20 px-2 py-0.5 text-amber-300">{u.userTier}</span>
                  )}
                </div>
                <button
                  onClick={() => navigate(`/chat/${u.id}`, { state: { name: u.fullName } })}
                  className="flex w-full items-center justify-center gap-1.5 rounded-md bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-500"
                >
                  <MessageCircle className="h-3.5 w-3.5" />
                  Message
                </button>
              </div>
            </Popup>
          </Marker>
        ))}
      </MapContainer>
    </div>
  );
}
