import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Circle, MapContainer, Marker, Popup, TileLayer, useMap } from 'react-leaflet';
import L from 'leaflet';
import { Loader2, LocateFixed, MessageCircle, RefreshCw, Store, Users } from 'lucide-react';
import api, { getErrorMessage } from '../services/api';
import { formatDistance, loadLocation, saveLocation } from '../utils/location';
import { btnGhost } from '../utils/ui';
import { useTheme } from '../context/ThemeContext';
import AiMatchesCard from '../components/AiMatchesCard.jsx';

const RADII = [
  { label: '1 km', value: 1000 },
  { label: '5 km', value: 5000 },
  { label: '10 km', value: 10000 },
];
const ZOOM_BY_RADIUS = { 1000: 15, 5000: 13, 10000: 12 };
const DEFAULT_CENTER = { lat: 20.5937, lon: 78.9629 };
const DEFAULT_ZOOM = 5;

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
const listingIcons = {
  SHOP: dot('#10b981'),
  FREELANCER: dot('#f59e0b'),
  STARTUP: dot('#a855f7'),
};

function spreadOverlappingPins(pins) {
  const thresholdDeg = 0.00016;
  const groups = [];
  const visited = new Array(pins.length).fill(false);

  for (let i = 0; i < pins.length; i++) {
    if (visited[i]) continue;
    visited[i] = true;
    const group = [pins[i]];
    for (let j = i + 1; j < pins.length; j++) {
      if (visited[j]) continue;
      if (
        Math.abs(pins[i].lat - pins[j].lat) <= thresholdDeg &&
        Math.abs(pins[i].lon - pins[j].lon) <= thresholdDeg
      ) {
        visited[j] = true;
        group.push(pins[j]);
      }
    }
    groups.push(group);
  }

  const coordsByKey = {};
  for (const group of groups) {
    if (group.length === 1) {
      coordsByKey[group[0].key] = [group[0].lat, group[0].lon];
      continue;
    }
    const radiusMeters = 14 + Math.min(group.length, 6) * 2;
    group.forEach((pin, idx) => {
      const angle = (2 * Math.PI * idx) / group.length;
      const dLat = (radiusMeters * Math.cos(angle)) / 111320;
      const dLon = (radiusMeters * Math.sin(angle)) / (111320 * Math.cos((pin.lat * Math.PI) / 180) || 1);
      coordsByKey[pin.key] = [pin.lat + dLat, pin.lon + dLon];
    });
  }
  return coordsByKey;
}

function Recenter({ lat, lon, zoom }) {
  const map = useMap();
  useEffect(() => {
    map.setView([lat, lon], zoom);
  }, [lat, lon, zoom, map]);
  return null;
}

export default function MapPage() {
  const navigate = useNavigate();
  const { theme } = useTheme();
  const [position, setPosition] = useState(() => {
    const saved = loadLocation();
    return saved && saved.source !== 'demo' ? saved : null;
  });
  const [refreshTick, setRefreshTick] = useState(0);
  const [radius, setRadius] = useState(5000);
  const [users, setUsers] = useState([]);
  const [listings, setListings] = useState([]);
  const [showListings, setShowListings] = useState(true);
  const [locating, setLocating] = useState(false);
  const [loadingNearby, setLoadingNearby] = useState(false);
  const [error, setError] = useState('');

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
      setError('Geolocation is not supported by this browser.');
      return;
    }
    setLocating(true);
    setError('');
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        await applyPosition(pos.coords.latitude, pos.coords.longitude, 'gps');
        setRefreshTick((n) => n + 1);
        setLocating(false);
      },
      (err) => {
        setLocating(false);
        setError(
          err.code === err.PERMISSION_DENIED
            ? 'Location permission denied. Allow location access in your browser and try again.'
            : 'Could not get your location. Please try again.'
        );
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 }
    );
  }, [applyPosition]);

  useEffect(() => {
    locateMe();
  }, [locateMe]);

  useEffect(() => {
    if (!position) return;
    let cancelled = false;
    setLoadingNearby(true);

    Promise.allSettled([
      api.get('/api/location/nearby', {
        params: { lat: position.lat, lon: position.lon, radiusMeters: radius },
      }),
      api.get('/api/listings/nearby', {
        params: { lat: position.lat, lon: position.lon, radiusMeters: radius },
      }),
    ])
      .then(([usersRes, listingsRes]) => {
        if (cancelled) return;
        if (usersRes.status === 'fulfilled') {
          setUsers(Array.isArray(usersRes.value.data) ? usersRes.value.data : []);
        } else {
          setError(getErrorMessage(usersRes.reason));
        }
        if (listingsRes.status === 'fulfilled') {
          setListings(Array.isArray(listingsRes.value.data) ? listingsRes.value.data : []);
        }
      })
      .finally(() => !cancelled && setLoadingNearby(false));

    return () => {
      cancelled = true;
    };
  }, [position?.lat, position?.lon, radius, refreshTick]);

  const center = position || DEFAULT_CENTER;
  const zoom = position ? ZOOM_BY_RADIUS[radius] : DEFAULT_ZOOM;

  const sortedUsers = useMemo(
    () =>
      [...users].sort(
        (a, b) => (a.distanceInMeters ?? Number.MAX_SAFE_INTEGER) - (b.distanceInMeters ?? Number.MAX_SAFE_INTEGER)
      ),
    [users]
  );

  const visibleUsers = useMemo(
    () => sortedUsers.filter((u) => u.latitude != null && u.longitude != null),
    [sortedUsers]
  );

  const visibleListings = useMemo(
    () => (showListings ? listings.filter((l) => l.latitude != null && l.longitude != null) : []),
    [listings, showListings]
  );

  const pinCoords = useMemo(() => {
    const all = [];
    if (position) all.push({ key: 'me', lat: position.lat, lon: position.lon });
    visibleUsers.forEach((u) => all.push({ key: `user-${u.id}`, lat: u.latitude, lon: u.longitude }));
    visibleListings.forEach((l) => all.push({ key: `listing-${l.id}`, lat: l.latitude, lon: l.longitude }));
    return spreadOverlappingPins(all);
  }, [position, visibleUsers, visibleListings]);

  return (
    <div className="relative h-[calc(100dvh-3.5rem)] w-full">
      <div className="absolute left-3 right-3 top-3 z-[1000] max-h-[calc(100%-1.5rem)] space-y-3 overflow-y-auto sm:right-auto sm:w-80">
        <div className="space-y-3 rounded-xl border border-slate-800 bg-slate-950/90 p-3 shadow-xl shadow-black/50 backdrop-blur">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-semibold">
              <Users className="h-4 w-4 text-indigo-400" />
              {loadingNearby
                ? 'Searching…'
                : `${sortedUsers.length} nearby · ${listings.length} places`}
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

          <button
            type="button"
            onClick={() => setShowListings((v) => !v)}
            className={
              'flex w-full items-center justify-between rounded-lg border px-3 py-1.5 text-xs font-medium transition ' +
              (showListings
                ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                : 'border-slate-800 bg-slate-900 text-slate-400')
            }
          >
            <span className="flex items-center gap-1.5">
              <Store className="h-3.5 w-3.5" />
              Shops, Freelancers & Startups
            </span>
            <span>{showListings ? 'On' : 'Off'}</span>
          </button>

          <div className="flex gap-2">
            <button onClick={locateMe} disabled={locating} className={`${btnGhost} flex-1`}>
              <LocateFixed className="h-4 w-4" />
              My location
            </button>
            <button
              onClick={locateMe}
              disabled={locating || loadingNearby}
              className={`${btnGhost} shrink-0 px-3`}
              title="Refresh location and nearby places"
              aria-label="Refresh"
            >
              <RefreshCw className={`h-4 w-4 ${locating || loadingNearby ? 'animate-spin' : ''}`} />
            </button>
          </div>

          {sortedUsers.length > 0 && (
            <div className="max-h-52 space-y-1.5 overflow-y-auto border-t border-slate-800 pt-2">
              {sortedUsers.map((u) => (
                <div
                  key={u.id}
                  className="flex items-center justify-between gap-2 rounded-lg bg-slate-900/80 px-2.5 py-2"
                >
                  <div className="min-w-0">
                    <p className="truncate text-xs font-semibold text-slate-100">{u.fullName}</p>
                    <p className="truncate text-[11px] text-slate-400">
                      {u.bio || u.intent || 'Nearby member'} · {formatDistance(u.distanceInMeters)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => navigate(`/chat/${u.id}`, { state: { name: u.fullName } })}
                    className="shrink-0 rounded-md bg-indigo-600 px-2 py-1 text-[11px] font-semibold text-white hover:bg-indigo-500"
                  >
                    Message
                  </button>
                </div>
              ))}
            </div>
          )}

          {position && (
            <p className="text-[11px] text-slate-500">
              Using your GPS location · {position.lat.toFixed(4)}, {position.lon.toFixed(4)}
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
          key={theme}
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          className={theme === 'dark' ? '[filter:invert(100%)_hue-rotate(180deg)_brightness(95%)_contrast(90%)]' : ''}
        />
        <Recenter lat={center.lat} lon={center.lon} zoom={zoom} />

        {position && (
          <>
            <Circle
              center={[position.lat, position.lon]}
              radius={radius}
              pathOptions={{ color: '#6366f1', weight: 2, fillColor: '#6366f1', fillOpacity: 0.1 }}
            />
            <Marker position={pinCoords.me || [position.lat, position.lon]} icon={meIcon}>
              <Popup>
                <strong>You are here</strong>
              </Popup>
            </Marker>
          </>
        )}

        {visibleUsers.map((u) => (
          <Marker
            key={u.id}
            position={pinCoords[`user-${u.id}`] || [u.latitude, u.longitude]}
            icon={userIcon}
          >
            <Popup>
              <div className="min-w-[160px] max-w-[220px] space-y-2">
                <div>
                  <p className="break-words text-sm font-semibold">{u.fullName}</p>
                  <p className="text-xs text-slate-400">{formatDistance(u.distanceInMeters)} away</p>
                </div>
                {u.bio && <p className="break-words text-xs text-slate-300">{u.bio}</p>}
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

        {visibleListings.map((item) => {
          const icon = listingIcons[item.category] || listingIcons.SHOP;
          const desc = item.description ? String(item.description) : '';
          const shortDesc = desc.length > 120 ? `${desc.slice(0, 120).trimEnd()}…` : desc;

          return (
            <Marker
              key={`listing-${item.id}`}
              position={pinCoords[`listing-${item.id}`] || [item.latitude, item.longitude]}
              icon={icon}
            >
              <Popup>
                <div className="min-w-[175px] max-w-[220px] space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="rounded-full bg-emerald-500/20 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                      {item.category}
                    </span>
                    <span className="text-[11px] text-slate-400">{formatDistance(item.distanceInMeters)}</span>
                  </div>
                  <div>
                    <p className="break-words [overflow-wrap:anywhere] text-sm font-semibold">{item.title}</p>
                    <p className="text-xs text-slate-400">by {item.ownerName}</p>
                  </div>
                  <p className="break-words [overflow-wrap:anywhere] text-xs text-slate-300">{shortDesc}</p>
                  {!item.mine && item.ownerId && (
                    <button
                      onClick={() =>
                        navigate(`/chat/${item.ownerId}`, {
                          state: { name: item.ownerName, businessName: item.title },
                        })
                      }
                      className="flex w-full items-center justify-center gap-1.5 rounded-md bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-500"
                    >
                      <MessageCircle className="h-3.5 w-3.5" />
                      Message
                    </button>
                  )}
                </div>
              </Popup>
            </Marker>
          );
        })}
      </MapContainer>
    </div>
  );
}