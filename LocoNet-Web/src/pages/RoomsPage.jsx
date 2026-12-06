import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft, Building2, Check, Loader2, LocateFixed, LogIn, LogOut, Plus, RefreshCw, Send, Trash2, Users, X,
} from 'lucide-react';
import api, { getErrorMessage } from '../services/api';
import { useAuth } from '../context/AuthContext.jsx';
import { errorText, useStompClient } from '../hooks/useStompClient';
import { useUserLocation } from '../hooks/useUserLocation';
import { formatDistance } from '../utils/location';
import { formatTime, mergeById } from '../utils/time';
import { btnGhost, btnPrimary, inputCls } from '../utils/ui';

const RADII = [
  { label: '1 km', value: 1000 },
  { label: '5 km', value: 5000 },
  { label: '10 km', value: 10000 },
];

/* ------------------------------------------------------------------ */
/* Room chat: history + live STOMP topic                               */
/* ------------------------------------------------------------------ */
function RoomChat({ room, meId, onBack, onLeave, onDelete }) {
  const { subscribe, publish, status } = useStompClient();
  const [messages, setMessages] = useState([]);
  const [names, setNames] = useState({});
  const [text, setText] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const bottomRef = useRef(null);
  const requested = useRef(new Set());
  const canDeleteRoom = Boolean(room.createdBy && meId && String(room.createdBy) === String(meId));

  // GET /api/societies/rooms/{societyId}/messages  (members only)
  useEffect(() => {
    let cancelled = false;
    api
      .get(`/api/societies/rooms/${room.id}/messages`)
      .then(({ data }) => !cancelled && setMessages((prev) => mergeById(prev, Array.isArray(data) ? data : [])))
      .catch((err) => !cancelled && setError(getErrorMessage(err)))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [room.id]);

  // Live: /topic/society/{societyId} (the broadcast includes our own messages — no optimistic add)
  useEffect(
    () => subscribe(`/topic/society/${room.id}`, (msg) => setMessages((prev) => mergeById(prev, [msg]))),
    [subscribe, room.id]
  );
  // Live deletions: /topic/society/{societyId}/deleted -> { messageId, societyId }
  useEffect(
    () =>
      subscribe(`/topic/society/${room.id}/deleted`, (evt) => {
        if (evt?.messageId) setMessages((prev) => prev.filter((m) => m.id !== evt.messageId));
      }),
    [subscribe, room.id]
  );
  useEffect(() => subscribe('/user/queue/errors', (payload) => setError(errorText(payload))), [subscribe]);

  // DELETE /api/societies/rooms/{societyId}/messages/{messageId} (own messages only)
  const deleteMessage = async (m) => {
    if (!window.confirm('Delete this message for everyone?')) return;
    try {
      await api.delete(`/api/societies/rooms/${room.id}/messages/${m.id}`);
      setMessages((prev) => prev.filter((x) => x.id !== m.id));
    } catch (err) {
      if (err?.response?.status === 404) setMessages((prev) => prev.filter((x) => x.id !== m.id));
      else setError(getErrorMessage(err));
    }
  };

  // SocietyMessageDTO only has senderId -> resolve display names lazily via GET /api/users/{id}
  useEffect(() => {
    const ids = [...new Set(messages.map((m) => m.senderId))].filter(
      (id) => id && id !== meId && !requested.current.has(id)
    );
    ids.forEach((id) => {
      requested.current.add(id);
      api
        .get(`/api/users/${id}`)
        .then(({ data }) => setNames((n) => ({ ...n, [id]: data.fullName })))
        .catch(() => {});
    });
  }, [messages, meId]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const send = (e) => {
    e.preventDefault();
    const content = text.trim();
    if (!content) return;
    // SEND /app/society.room.send  SocietyMessageDTO { societyId, content }
    if (!publish('/app/society.room.send', { societyId: room.id, content })) {
      setError('Not connected to the server. Reconnecting — try again in a moment.');
      return;
    }
    setError('');
    setText('');
  };

  return (
    <>
      <div className="flex items-center gap-2 border-b border-slate-800 px-3 py-2.5">
        <button onClick={onBack} className="rounded-lg p-2 text-slate-400 hover:bg-slate-800 lg:hidden" aria-label="Back">
          <ArrowLeft className="h-5 w-5" />
        </button>
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-indigo-600/25 text-indigo-300">
          <Building2 className="h-5 w-5" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold">{room.name}</p>
          <p className="flex items-center gap-1.5 text-[11px] text-slate-500">
            <span className={`h-1.5 w-1.5 rounded-full ${status === 'connected' ? 'bg-emerald-400' : 'bg-amber-400'}`} />
            {status === 'connected' ? 'Live' : 'Reconnecting…'}
          </p>
        </div>
        <button onClick={() => onLeave(room)} className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs text-slate-400 transition hover:bg-red-500/10 hover:text-red-300">
          <LogOut className="h-4 w-4" />
          Leave
        </button>
        {canDeleteRoom && (
          <button
            onClick={() => onDelete(room)}
            className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs text-red-400 transition hover:bg-red-500/10 hover:text-red-300"
            title="Delete room"
          >
            <Trash2 className="h-4 w-4" />
            Delete
          </button>
        )}
      </div>

      <div className="flex-1 space-y-2 overflow-y-auto px-3 py-4">
        {loading ? (
          <div className="flex justify-center py-10">
            <Loader2 className="h-6 w-6 animate-spin text-slate-500" />
          </div>
        ) : messages.length === 0 ? (
          <p className="py-10 text-center text-sm text-slate-500">No messages yet. Start the conversation.</p>
        ) : (
          messages.map((m) => {
            const mine = m.senderId === meId;
            return (
              <div key={m.id} className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
                <div
                  className={
                    'max-w-[80%] rounded-2xl px-3.5 py-2 text-sm shadow ' +
                    (mine ? 'rounded-br-sm bg-indigo-600 text-white' : 'rounded-bl-sm bg-slate-800 text-slate-100')
                  }
                >
                  {!mine && (
                    <p className="mb-0.5 text-[11px] font-semibold text-indigo-300">
                      {names[m.senderId] || `Member ${String(m.senderId).slice(0, 4)}`}
                    </p>
                  )}
                  <p className="whitespace-pre-wrap break-words">{m.content}</p>
                  <div className={`mt-1 flex items-center justify-end gap-2 text-[10px] ${mine ? 'text-indigo-200' : 'text-slate-500'}`}>
                    {mine && (
                      <button onClick={() => deleteMessage(m)} className="opacity-70 transition hover:opacity-100" aria-label="Delete message" title="Delete message">
                        <Trash2 className="h-3 w-3" />
                      </button>
                    )}
                    <span>{formatTime(m.timestamp)}</span>
                  </div>
                </div>
              </div>
            );
          })
        )}
        <div ref={bottomRef} />
      </div>

      {error && (
        <div className="flex items-start justify-between gap-2 border-t border-red-500/30 bg-red-500/10 px-4 py-2 text-xs text-red-300">
          <span>{error}</span>
          <button onClick={() => setError('')} aria-label="Dismiss"><X className="h-3.5 w-3.5" /></button>
        </div>
      )}

      <form onSubmit={send} className="flex items-center gap-2 border-t border-slate-800 p-3">
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder={`Message ${room.name}…`} className={inputCls} autoComplete="off" />
        <button type="submit" disabled={!text.trim()} className="shrink-0 rounded-lg bg-indigo-600 p-2.5 text-white transition hover:bg-indigo-500 disabled:opacity-50" aria-label="Send">
          <Send className="h-5 w-5" />
        </button>
      </form>
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Rooms page                                                          */
/* ------------------------------------------------------------------ */
export default function RoomsPage() {
  const { user } = useAuth();
  const meId = user?.userId ?? user?.id;
  const { location, locating, error: locError, fixCount, chooseGps } = useUserLocation();

  const [radius, setRadius] = useState(5000);
  const [rooms, setRooms] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState(null);
  const [activeRoom, setActiveRoom] = useState(null);
  const [showCreate, setShowCreate] = useState(false);
  const [form, setForm] = useState({ name: '', address: '' });
  const [creating, setCreating] = useState(false);

  // GET /api/societies/rooms/nearby?latitude&longitude&radiusMeters
  const fetchRooms = useCallback(async () => {
    if (!location) return;
    setLoading(true);
    setError('');
    try {
      const { data } = await api.get('/api/societies/rooms/nearby', {
        params: { latitude: location.lat, longitude: location.lon, radiusMeters: radius },
      });
      setRooms(Array.isArray(data) ? data : []);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [location, radius]);

  useEffect(() => {
    fetchRooms();
  }, [fetchRooms, fixCount]);

  // POST /api/societies/rooms/{societyId}/join  SocietyRoomRequest { latitude, longitude }
  const join = async (room) => {
    setBusyId(room.id);
    setError('');
    try {
      const { data } = await api.post(`/api/societies/rooms/${room.id}/join`, {
        latitude: location.lat,
        longitude: location.lon,
      });
      const updated = { ...room, ...data, joined: true };
      setRooms((prev) => prev.map((r) => (r.id === room.id ? updated : r)));
      setActiveRoom(updated);
    } catch (err) {
      setError(getErrorMessage(err, 'Could not join this room. You may be too far away.'));
    } finally {
      setBusyId(null);
    }
  };

  // DELETE /api/societies/rooms/{societyId}/leave
  const leave = async (room) => {
    if (!window.confirm(`Leave ${room.name}?`)) return;
    setBusyId(room.id);
    try {
      await api.delete(`/api/societies/rooms/${room.id}/leave`);
      setRooms((prev) => prev.map((r) => (r.id === room.id ? { ...r, joined: false } : r)));
      setActiveRoom((cur) => (cur?.id === room.id ? null : cur));
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setBusyId(null);
    }
  };

  // DELETE /api/societies/rooms/{societyId}
  const deleteRoom = async (room) => {
    if (!window.confirm(`Delete "${room.name}" permanently for everyone?`)) return;
    setBusyId(room.id);
    try {
      await api.delete(`/api/societies/rooms/${room.id}`);
      setRooms((prev) => prev.filter((r) => r.id !== room.id));
      setActiveRoom((cur) => (cur?.id === room.id ? null : cur));
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setBusyId(null);
    }
  };

  // POST /api/societies/rooms  SocietyRoomRequest { name, address, latitude, longitude }
  const createRoom = async (e) => {
    e.preventDefault();
    if (!form.name.trim() || !location) return;
    setCreating(true);
    setError('');
    try {
      const body = { name: form.name.trim(), latitude: location.lat, longitude: location.lon };
      if (form.address.trim()) body.address = form.address.trim();
      await api.post('/api/societies/rooms', body);
      setForm({ name: '', address: '' });
      setShowCreate(false);
      await fetchRooms();
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="mx-auto flex h-[calc(100dvh-3.5rem)] max-w-6xl gap-4 px-3 py-4 sm:px-4">
      {/* Left: rooms list */}
      <section className={`${activeRoom ? 'hidden lg:flex' : 'flex'} w-full min-w-0 flex-col lg:w-96 lg:shrink-0`}>
        <div className="mb-3 flex items-center justify-between">
          <h1 className="flex items-center gap-2 text-lg font-bold">
            <Building2 className="h-5 w-5 text-indigo-400" />
            Rooms nearby
          </h1>
          <div className="flex gap-2">
            <button onClick={() => setShowCreate((v) => !v)} disabled={!location} className={btnGhost}>
              <Plus className="h-4 w-4" />
              New
            </button>
          </div>
        </div>

        {/* Location source */}
        <div className="mb-3 space-y-2 rounded-xl border border-slate-800 bg-slate-900/60 p-3">
          <div className="flex gap-2">
            <button onClick={chooseGps} disabled={locating} className={`${btnGhost} flex-1`}>
              {locating ? <Loader2 className="h-4 w-4 animate-spin" /> : <LocateFixed className="h-4 w-4" />}
              My location
            </button>
            <button
              onClick={chooseGps}
              disabled={locating || loading}
              className={`${btnGhost} shrink-0 px-3`}
              title="Refresh location and nearby rooms"
              aria-label="Refresh"
            >
              <RefreshCw className={`h-4 w-4 ${locating || loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
          {location ? (
            <p className="text-[11px] text-slate-500">
              GPS · {location.lat.toFixed(4)}, {location.lon.toFixed(4)}
            </p>
          ) : (
            <p className="text-[11px] text-slate-500">Pick a location to find rooms around you.</p>
          )}
          <div className="grid grid-cols-3 gap-1 rounded-lg bg-slate-950 p-1">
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
        </div>

        {showCreate && (
          <form onSubmit={createRoom} className="mb-3 space-y-2 rounded-xl border border-slate-800 bg-slate-900/60 p-3">
            <input required maxLength={150} value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} placeholder="Room name" className={inputCls} />
            <input value={form.address} onChange={(e) => setForm((f) => ({ ...f, address: e.target.value }))} placeholder="Address (optional)" className={inputCls} />
            <p className="text-[11px] text-slate-500">The room is created at your current location.</p>
            <button type="submit" disabled={creating || !form.name.trim()} className={`${btnPrimary} w-full`}>
              {creating && <Loader2 className="h-4 w-4 animate-spin" />}
              Create room
            </button>
          </form>
        )}

        {(error || locError) && (
          <p className="mb-3 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-300">{error || locError}</p>
        )}

        <div className="flex-1 space-y-2 overflow-y-auto pr-1">
          {!location ? null : loading && rooms.length === 0 ? (
            <div className="flex justify-center py-10">
              <Loader2 className="h-6 w-6 animate-spin text-slate-500" />
            </div>
          ) : rooms.length === 0 ? (
            <p className="py-10 text-center text-sm text-slate-500">No rooms in this radius. Create the first one.</p>
          ) : (
            rooms.map((r) => {
              const canDelete = Boolean(r.createdBy && meId && String(r.createdBy) === String(meId));
              return (
                <div
                  key={r.id}
                  className={
                    'rounded-xl border p-3 transition ' +
                    (activeRoom?.id === r.id ? 'border-indigo-500 bg-indigo-500/10' : 'border-slate-800 bg-slate-900/60')
                  }
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold">{r.name}</p>
                      {r.address && <p className="truncate text-xs text-slate-500">{r.address}</p>}
                      <p className="mt-0.5 text-xs text-slate-400">{formatDistance(r.distanceMeters)} away</p>
                    </div>
                    {r.joined && (
                      <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] text-emerald-300">
                        <Check className="h-3 w-3" /> Joined
                      </span>
                    )}
                  </div>
                  <div className="mt-2.5 flex gap-2">
                    {r.joined ? (
                      <>
                        <button onClick={() => setActiveRoom(r)} className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-500">
                          <Users className="h-3.5 w-3.5" />
                          Open chat
                        </button>
                        <button onClick={() => leave(r)} disabled={busyId === r.id} className="rounded-lg border border-slate-700 px-3 py-1.5 text-xs text-slate-300 hover:border-red-500 hover:text-red-300 disabled:opacity-50">
                          Leave
                        </button>
                        {canDelete && (
                          <button
                            onClick={() => deleteRoom(r)}
                            disabled={busyId === r.id}
                            className="rounded-lg border border-red-500/40 px-2.5 py-1.5 text-xs text-red-400 hover:bg-red-500/10 disabled:opacity-50"
                            title="Delete room"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </>
                    ) : (
                      <button onClick={() => join(r)} disabled={busyId === r.id} className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-indigo-500/60 px-3 py-1.5 text-xs font-semibold text-indigo-300 hover:bg-indigo-500/10 disabled:opacity-50">
                        {busyId === r.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <LogIn className="h-3.5 w-3.5" />}
                        Join
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </section>

      {/* Right: room chat */}
      <section className={`${activeRoom ? 'flex' : 'hidden lg:flex'} min-w-0 flex-1 flex-col overflow-hidden rounded-xl border border-slate-800 bg-slate-900/40`}>
        {activeRoom ? (
          <RoomChat
            key={activeRoom.id}
            room={activeRoom}
            meId={meId}
            onBack={() => setActiveRoom(null)}
            onLeave={leave}
            onDelete={deleteRoom}
          />
        ) : (
          <div className="flex flex-1 flex-col items-center justify-center gap-2 text-center text-slate-500">
            <Building2 className="h-8 w-8" />
            <p className="text-sm">Join a room to start chatting with people nearby.</p>
          </div>
        )}
      </section>
    </div>
  );
}