import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, Loader2, ShieldAlert, X } from 'lucide-react';
import api, { getErrorMessage } from '../services/api';
import { loadLocation } from '../utils/location';

const CATEGORIES = [
  { key: 'MEDICAL', label: 'Medical Emergency' },
  { key: 'PREGNANCY', label: 'Pregnancy / Delivery' },
  { key: 'SAFETY', label: 'Personal Safety' },
];

export default function SosModal({ open, onClose, activeSos, onSosTriggered, onSosResolved }) {
  const [category, setCategory] = useState('MEDICAL');
  const [note, setNote] = useState('');
  const [radiusKm, setRadiusKm] = useState(2);
  const [holdProgress, setHoldProgress] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [resolving, setResolving] = useState(false);
  const [error, setError] = useState('');
  const timerRef = useRef(null);
  const startRef = useRef(0);

  useEffect(() => {
    if (!open) {
      setHoldProgress(0);
      setError('');
      clearInterval(timerRef.current);
    }
  }, [open]);

  if (!open) return null;

  const triggerSos = async () => {
    const loc = loadLocation();
    if (!loc?.lat || !loc?.lon) {
      setError('Location missing. Open Map tab once so GPS is synced.');
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      const res = await api.post('/api/sos/trigger', {
        latitude: loc.lat,
        longitude: loc.lon,
        category,
        note: note.trim() || null,
        radiusMeters: radiusKm * 1000,
      });
      setNote('');
      onSosTriggered?.(res.data);
      onClose();
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSubmitting(false);
      setHoldProgress(0);
    }
  };

  const startHold = () => {
    if (submitting) return;
    setError('');
    clearInterval(timerRef.current);
    startRef.current = Date.now();
    timerRef.current = setInterval(() => {
      const pct = Math.min(100, ((Date.now() - startRef.current) / 3000) * 100);
      setHoldProgress(pct);
      if (pct >= 100) {
        clearInterval(timerRef.current);
        triggerSos();
      }
    }, 50);
  };

  const cancelHold = () => {
    clearInterval(timerRef.current);
    if (!submitting) setHoldProgress(0);
  };

  const handleResolve = async () => {
    if (!activeSos?.id) return;
    setResolving(true);
    setError('');
    try {
      const res = await api.post(`/api/sos/${activeSos.id}/resolve`);
      onSosResolved?.(res.data);
      onClose();
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setResolving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[3000] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
      <div className="w-full max-w-md space-y-4 rounded-2xl border border-red-500/40 bg-slate-950 p-5 text-slate-100 shadow-2xl">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-red-400">
            <ShieldAlert className="h-5 w-5" />
            <h2 className="text-base font-bold">Emergency SOS</h2>
          </div>
          <button onClick={onClose} className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white">
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="text-xs text-slate-400">
          Alerts users active within the selected radius over live STOMP channels. Use only for real emergencies.
        </p>

        {activeSos?.status === 'ACTIVE' && (
          <div className="flex items-center justify-between gap-3 rounded-xl border border-amber-500/50 bg-amber-950/90 p-3">
            <div className="text-xs text-amber-100">
              <p className="font-semibold text-amber-200">Active SOS: {activeSos.category}</p>
              <p className="text-amber-100/85">{activeSos.note || 'Nearby users notified'}</p>
            </div>
            <button
              type="button"
              onClick={handleResolve}
              disabled={resolving}
              className="flex shrink-0 items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-60"
            >
              {resolving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CheckCircle2 className="h-3.5 w-3.5" />}
              Resolve
            </button>
          </div>
        )}

        <div className="grid grid-cols-3 gap-1.5">
          {CATEGORIES.map((c) => (
            <button
              key={c.key}
              type="button"
              onClick={() => setCategory(c.key)}
              className={
                'rounded-lg border px-2 py-2 text-xs font-semibold transition ' +
                (category === c.key
                  ? 'border-red-500 bg-red-600/25 text-red-200'
                  : 'border-slate-800 bg-slate-900 text-slate-400 hover:text-slate-100')
              }
            >
              {c.label}
            </button>
          ))}
        </div>

        <div>
          <label className="mb-1 block text-xs text-slate-400">Alert Radius: {radiusKm} km</label>
          <input
            type="range"
            min={1}
            max={10}
            value={radiusKm}
            onChange={(e) => setRadiusKm(Number(e.target.value))}
            className="w-full accent-red-500"
          />
        </div>

        <div>
          <label className="mb-1 block text-xs text-slate-400">Short Note (optional)</label>
          <input
            type="text"
            maxLength={280}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Floor, landmark, or help needed..."
            className="w-full rounded-lg border border-slate-800 bg-slate-900 px-3 py-2 text-sm text-slate-100 outline-none focus:border-red-500"
          />
        </div>

        {error && (
          <div className="rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-300">
            {error}
          </div>
        )}

        <button
          type="button"
          disabled={submitting}
          onMouseDown={startHold}
          onMouseUp={cancelHold}
          onMouseLeave={cancelHold}
          onTouchStart={startHold}
          onTouchEnd={cancelHold}
          className="relative flex w-full items-center justify-center gap-2 overflow-hidden rounded-xl bg-red-600 py-3 text-sm font-bold text-white shadow-lg shadow-red-900/40"
        >
          <span
            className="pointer-events-none absolute inset-y-0 left-0 bg-red-950/50 transition-[width] duration-75"
            style={{ width: `${holdProgress}%` }}
          />
          <span className="relative flex items-center gap-2">
            {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <AlertTriangle className="h-4 w-4" />}
            {submitting ? 'Sending SOS…' : holdProgress > 0 ? `Hold… ${Math.round(holdProgress)}%` : 'Hold 3s to Trigger SOS'}
          </span>
        </button>
      </div>
    </div>
  );
}