import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ChevronDown, ChevronUp, Loader2, MessageCircle, RefreshCw, Sparkles } from 'lucide-react';
import api from '../services/api';
import { formatDistance } from '../utils/location';

const scoreCls = (s) =>
  s >= 75
    ? 'bg-emerald-500/15 text-emerald-300'
    : s >= 50
      ? 'bg-indigo-500/15 text-indigo-300'
      : 'bg-amber-500/15 text-amber-300';

/**
 * AI Smart Matches — GET /api/ai/matches?lat&lon&radiusMeters
 * -> [{ userId, fullName, intent, userTier, distanceInMeters, matchPercentage, matchReason }]
 * Collapsed by default; the model is only called once the user opens it.
 */
export default function AiMatchesCard({ position, radius }) {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [matches, setMatches] = useState(null); // null = not loaded yet
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const requestId = useRef(0);

  const load = useCallback(async () => {
    if (!position) return;
    const id = ++requestId.current;
    setLoading(true);
    setError('');
    try {
      const { data } = await api.get('/api/ai/matches', {
        params: { lat: position.lat, lon: position.lon, radiusMeters: radius },
        timeout: 45000, // model call + nearby search
      });
      if (id === requestId.current) setMatches(Array.isArray(data) ? data : []);
    } catch {
      // never surface provider / technical details - just a neutral retry hint
      if (id === requestId.current) setError('Couldn\'t load matches right now. Tap refresh to try again.');
    } finally {
      if (id === requestId.current) setLoading(false);
    }
  }, [position?.lat, position?.lon, radius]); // eslint-disable-line react-hooks/exhaustive-deps

  // Fetch when opened, and refresh when location/radius changes while open
  useEffect(() => {
    if (open) load();
  }, [open, load]);

  return (
    <div className="rounded-xl border border-slate-800 bg-slate-950/90 shadow-xl shadow-black/50 backdrop-blur">
      <button
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center justify-between gap-2 px-3 py-2.5 text-left"
        aria-expanded={open}
      >
        <span className="flex items-center gap-2 text-sm font-semibold">
          <Sparkles className="h-4 w-4 text-indigo-400" />
          AI Smart Matches
        </span>
        {open ? <ChevronUp className="h-4 w-4 text-slate-500" /> : <ChevronDown className="h-4 w-4 text-slate-500" />}
      </button>

      {open && (
        <div className="space-y-2 border-t border-slate-800 p-3">
          {!position ? (
            <p className="text-xs text-slate-500">Waiting for your location…</p>
          ) : loading && !matches ? (
            <p className="flex items-center gap-2 text-xs text-slate-400">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              Finding people who think like you…
            </p>
          ) : error ? (
            <p className="rounded-lg border border-red-500/30 bg-red-500/10 px-2.5 py-2 text-xs text-red-300">{error}</p>
          ) : matches && matches.length === 0 ? (
            <p className="text-xs text-slate-400">
              No matches nearby yet. Add a bio and interests in your{' '}
              <Link to="/profile" className="font-medium text-indigo-400 hover:text-indigo-300">profile</Link>{' '}
              to unlock them, or try a larger radius.
            </p>
          ) : (
            <ul className="max-h-72 space-y-2 overflow-y-auto">
              {(matches || []).map((m) => (
                <li key={m.userId} className="rounded-lg border border-slate-800 bg-slate-900/60 p-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold">{m.fullName}</p>
                      <p className="text-[11px] text-slate-500">{formatDistance(m.distanceInMeters)} away</p>
                    </div>
                    <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-bold ${scoreCls(m.matchPercentage)}`}>
                      {m.matchPercentage}%
                    </span>
                  </div>
                  <p className="mt-1.5 text-xs text-slate-300">{m.matchReason}</p>
                  <button
                    onClick={() => navigate(`/chat/${m.userId}`, { state: { name: m.fullName } })}
                    className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-md bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-500"
                  >
                    <MessageCircle className="h-3.5 w-3.5" />
                    Message
                  </button>
                </li>
              ))}
            </ul>
          )}

          <div className="flex items-center justify-between pt-1">
            <span className="text-[10px] text-slate-500">
              {matches && matches.length > 0 ? 'Based on bio & interests' : ''}
            </span>
            <button
              onClick={load}
              disabled={loading || !position}
              className="inline-flex items-center gap-1 text-[11px] text-slate-400 hover:text-slate-100 disabled:opacity-50"
            >
              <RefreshCw className={`h-3 w-3 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
