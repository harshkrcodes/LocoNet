import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Loader2, LocateFixed, MapPinned, Megaphone, MessageCircle, RefreshCw, Send, Trash2 } from 'lucide-react';
import api, { getErrorMessage } from '../services/api';
import { useAuth } from '../context/AuthContext.jsx';
import { DEMO_LOCATION, loadLocation, saveLocation } from '../utils/location';
import { dateLabel, parseServerDate } from '../utils/time';
import { btnGhost, btnPrimary, inputCls } from '../utils/ui';

const RADII = [
  { label: '1 km', value: 1000 },
  { label: '5 km', value: 5000 },
  { label: '10 km', value: 10000 },
];

const DAY_MS = 24 * 60 * 60 * 1000; // shouts expire after 24 hours

/** Absolute time of a shout: prefer the server-computed epoch, fall back to the zone-less createdAt. */
function shoutDate(shout) {
  if (shout.createdAtEpochMillis != null) return new Date(shout.createdAtEpochMillis);
  return parseServerDate(shout.createdAt);
}

/** e.g. "Today · 14:05" / "Yesterday · 21:30" (24-hour clock, viewer's local time) */
function formatShoutTime(shout) {
  const d = shoutDate(shout);
  if (!d) return '';
  const time = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
  return `${dateLabel(d)} · ${time}`;
}

export default function ShoutsPage() {
  const { user } = useAuth();
  const navigate = useNavigate();

  const [location, setLocation] = useState(() => loadLocation());
  const [shouts, setShouts] = useState([]);
  const [loading, setLoading] = useState(false);
  const [locating, setLocating] = useState(false);
  const [error, setError] = useState('');

  const [content, setContent] = useState('');
  const [radius, setRadius] = useState(5000);
  const [posting, setPosting] = useState(false);
  const [deletingId, setDeletingId] = useState(null);

  // GET /api/shouts/nearby?latitude&longitude
  const fetchShouts = useCallback(async () => {
    if (!location) return;
    setLoading(true);
    setError('');
    try {
      const { data } = await api.get('/api/shouts/nearby', {
        params: { latitude: location.lat, longitude: location.lon },
      });
      const now = Date.now();
      const list = (Array.isArray(data) ? data : []).filter((s) => {
        const d = shoutDate(s);
        return d && now - d.getTime() <= DAY_MS; // only the last 24 hours
      });
      list.sort((a, b) => (shoutDate(b)?.getTime() ?? 0) - (shoutDate(a)?.getTime() ?? 0));
      setShouts(list);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [location]);

  useEffect(() => {
    fetchShouts();
  }, [fetchShouts]);

  const useDemoHub = () => {
    const loc = { lat: DEMO_LOCATION.lat, lon: DEMO_LOCATION.lon, source: 'demo' };
    saveLocation(loc);
    setLocation(loc);
    api.post('/api/location/update', { lat: loc.lat, lon: loc.lon }).catch(() => {});
  };

  const useGps = () => {
    if (!navigator.geolocation) {
      setError('Geolocation is not supported. Use the Demo Hub instead.');
      return;
    }
    setLocating(true);
    setError('');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const loc = { lat: pos.coords.latitude, lon: pos.coords.longitude, source: 'gps' };
        saveLocation(loc);
        setLocation(loc);
        setLocating(false);
        api.post('/api/location/update', { lat: loc.lat, lon: loc.lon }).catch(() => {});
      },
      () => {
        setLocating(false);
        setError('Could not get your location. Use the Demo Hub instead.');
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  // POST /api/shouts { content, latitude, longitude, radiusMeters }
  const postShout = async (e) => {
    e.preventDefault();
    if (!content.trim() || !location) return;
    setPosting(true);
    setError('');
    try {
      const { data } = await api.post('/api/shouts', {
        content: content.trim(),
        latitude: location.lat,
        longitude: location.lon,
        radiusMeters: radius,
      });
      setShouts((prev) => [data, ...prev.filter((s) => s.id !== data.id)]);
      setContent('');
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setPosting(false);
    }
  };

  const replyInChat = (s) =>
    navigate(`/chat/${s.authorId}`, { state: { name: s.authorName, quote: s.content } });

  // DELETE /api/shouts/{id} — author only (403 / 404 come back as { message })
  const deleteShout = async (s) => {
    if (!window.confirm('Delete this shout?')) return;
    setDeletingId(s.id);
    setError('');
    try {
      await api.delete(`/api/shouts/${s.id}`);
      setShouts((prev) => prev.filter((x) => x.id !== s.id));
    } catch (err) {
      setError(getErrorMessage(err));
      if (err?.response?.status === 404) setShouts((prev) => prev.filter((x) => x.id !== s.id)); // already gone
    } finally {
      setDeletingId(null);
    }
  };

  // No location yet -> ask for one
  if (!location) {
    return (
      <div className="mx-auto max-w-md px-4 py-16 text-center">
        <Megaphone className="mx-auto mb-3 h-8 w-8 text-indigo-400" />
        <h1 className="text-lg font-bold">Shouts need a location</h1>
        <p className="mt-1 text-sm text-slate-400">Pick where to listen and shout from.</p>
        <div className="mt-5 flex flex-col gap-2 sm:flex-row sm:justify-center">
          <button onClick={useGps} disabled={locating} className={btnPrimary}>
            {locating ? <Loader2 className="h-4 w-4 animate-spin" /> : <LocateFixed className="h-4 w-4" />}
            Use my location
          </button>
          <button onClick={useDemoHub} className={btnGhost}>
            <MapPinned className="h-4 w-4" />
            Use Demo Hub
          </button>
        </div>
        {error && <p className="mt-4 text-sm text-red-300">{error}</p>}
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-2xl px-3 py-5 sm:px-4">
      <div className="mb-4 flex items-center justify-between">
        <div>
          <h1 className="flex items-center gap-2 text-lg font-bold">
            <Megaphone className="h-5 w-5 text-indigo-400" />
            Nearby Shouts
          </h1>
          <p className="text-xs text-slate-500">
            {location.source === 'demo' ? 'Demo hub' : 'Your location'} · {location.lat.toFixed(3)}, {location.lon.toFixed(3)}
          </p>
        </div>
        <button onClick={fetchShouts} disabled={loading} className={btnGhost} title="Refresh">
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          <span className="hidden sm:inline">Refresh</span>
        </button>
      </div>

      {/* Compose */}
      <form onSubmit={postShout} className="mb-5 space-y-3 rounded-xl border border-slate-800 bg-slate-900/60 p-4">
        <textarea
          value={content}
          onChange={(e) => setContent(e.target.value)}
          rows={3}
          maxLength={280}
          placeholder="Shout something to people nearby…"
          className={`${inputCls} resize-none`}
        />
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <span className="text-xs text-slate-400">Reach</span>
            <div className="flex gap-1 rounded-lg bg-slate-950 p-1">
              {RADII.map((r) => (
                <button
                  key={r.value}
                  type="button"
                  onClick={() => setRadius(r.value)}
                  className={
                    'rounded-md px-2.5 py-1 text-xs font-semibold transition ' +
                    (radius === r.value ? 'bg-indigo-600 text-white' : 'text-slate-400 hover:text-slate-100')
                  }
                >
                  {r.label}
                </button>
              ))}
            </div>
          </div>
          <div className="flex items-center gap-3">
            <span className="text-[11px] text-slate-500">{content.length}/280</span>
            <button type="submit" disabled={posting || !content.trim()} className={btnPrimary}>
              {posting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
              Shout
            </button>
          </div>
        </div>
      </form>

      {error && (
        <p className="mb-4 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-300">{error}</p>
      )}

      {/* Feed */}
      {loading && shouts.length === 0 ? (
        <div className="flex justify-center py-10">
          <Loader2 className="h-6 w-6 animate-spin text-slate-500" />
        </div>
      ) : shouts.length === 0 ? (
        <p className="py-10 text-center text-sm text-slate-500">No shouts nearby yet. Be the first!</p>
      ) : (
        <ul className="space-y-3">
          {shouts.map((s) => {
            const mine = s.authorId === user?.userId;
            return (
              <li key={s.id} className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2">
                    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-indigo-600/25 text-sm font-bold text-indigo-300">
                      {(s.authorName || '?').charAt(0).toUpperCase()}
                    </div>
                    <span className="truncate text-sm font-semibold">{s.authorName}</span>
                    {mine && <span className="rounded-full bg-slate-800 px-2 py-0.5 text-[10px] text-slate-400">You</span>}
                  </div>
                  <span className="shrink-0 text-xs text-slate-500">{formatShoutTime(s)}</span>
                </div>
                <p className="whitespace-pre-wrap break-words text-sm text-slate-200">{s.content}</p>
                {mine ? (
                  <button
                    onClick={() => deleteShout(s)}
                    disabled={deletingId === s.id}
                    className="mt-3 inline-flex items-center gap-1.5 rounded-lg border border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-300 transition hover:border-red-500 hover:text-red-300 disabled:opacity-50"
                  >
                    {deletingId === s.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
                    Delete
                  </button>
                ) : (
                  <button
                    onClick={() => replyInChat(s)}
                    className="mt-3 inline-flex items-center gap-1.5 rounded-lg border border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:border-indigo-500 hover:text-indigo-300"
                  >
                    <MessageCircle className="h-3.5 w-3.5" />
                    Reply in Chat
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
