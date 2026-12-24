import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Check, Inbox, Loader2, RefreshCw, Trash2, UserPlus, X } from 'lucide-react';
import api, { getErrorMessage } from '../services/api';
import { useAuth } from '../context/AuthContext.jsx';
import { useStompClient } from '../hooks/useStompClient';
import { parseServerDate, timeAgo } from '../utils/time';
import { btnGhost } from '../utils/ui';

const STATUS = { ACCEPT: 'ACCEPTED', REJECT: 'REJECTED' };

const preview = (text = '') => text.replace(/^↩ Re: ".*?"\n\n/s, '↩ ');

export default function InboxPage({ unreadByUser = {}, onClearUnread }) {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { subscribe } = useStompClient();

  const [inbox, setInbox] = useState([]);
  const [pending, setPending] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState(null);

  const load = useCallback(async () => {
    const [inboxRes, pendingRes] = await Promise.allSettled([
      api.get('/api/inbox'),
      api.get('/api/connections/pending'),
    ]);
    if (inboxRes.status === 'fulfilled') {
      const list = Array.isArray(inboxRes.value.data) ? [...inboxRes.value.data] : [];
      list.sort(
        (a, b) => (parseServerDate(b.timestamp)?.getTime() ?? 0) - (parseServerDate(a.timestamp)?.getTime() ?? 0)
      );
      setInbox(list);
      setError('');
    } else {
      setError(getErrorMessage(inboxRes.reason));
    }
    if (pendingRes.status === 'fulfilled') {
      setPending(Array.isArray(pendingRes.value.data) ? pendingRes.value.data : []);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => subscribe('/user/queue/messages', () => load()), [subscribe, load]);

  const respond = async (connectionId, status) => {
    setBusyId(connectionId);
    try {
      await api.put('/api/connections/respond', null, { params: { connectionId, status } });
      setPending((prev) => prev.filter((p) => p.id !== connectionId));
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setBusyId(null);
    }
  };

  const deleteChat = async (row) => {
    if (!window.confirm(`Delete your chat with ${row.fullName || 'this user'}?`)) return;
    try {
      await api.delete(`/api/chat/conversations/${row.userId}`);
      onClearUnread?.(row.userId);
      setInbox((prev) => prev.filter((r) => r.userId !== row.userId));
    } catch (err) {
      setError(getErrorMessage(err));
    }
  };

  return (
    <div className="mx-auto max-w-2xl px-3 py-5 sm:px-4">
      <div className="mb-4 flex items-center justify-between">
        <h1 className="flex items-center gap-2 text-lg font-bold">
          <Inbox className="h-5 w-5 text-indigo-400" />
          Inbox
        </h1>
        <button onClick={load} className={btnGhost} title="Refresh">
          <RefreshCw className="h-4 w-4" />
          <span className="hidden sm:inline">Refresh</span>
        </button>
      </div>

      {error && (
        <p className="mb-4 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-300">{error}</p>
      )}

      {pending.length > 0 && (
        <section className="mb-6">
          <h2 className="mb-2 flex items-center gap-2 text-sm font-semibold text-slate-300">
            <UserPlus className="h-4 w-4" />
            Connection requests
          </h2>
          <ul className="space-y-2">
            {pending.map((c) => {
              const iAmSender = c.sender?.id === user?.userId;
              const other = iAmSender ? c.receiver : c.sender;
              return (
                <li key={c.id} className="flex items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-900/60 p-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold">{other?.fullName || 'Unknown user'}</p>
                    <p className="truncate text-xs text-slate-500">
                      {[other?.intent, other?.userTier].filter(Boolean).join(' · ') || 'Wants to connect'}
                    </p>
                  </div>
                  {iAmSender ? (
                    <span className="shrink-0 text-xs text-slate-500">Awaiting response</span>
                  ) : (
                    <div className="flex shrink-0 gap-2">
                      <button
                        disabled={busyId === c.id}
                        onClick={() => respond(c.id, STATUS.REJECT)}
                        className="rounded-lg border border-slate-700 p-2 text-slate-300 transition hover:border-red-500 hover:text-red-300 disabled:opacity-50"
                        aria-label="Decline"
                      >
                        <X className="h-4 w-4" />
                      </button>
                      <button
                        disabled={busyId === c.id}
                        onClick={() => respond(c.id, STATUS.ACCEPT)}
                        className="rounded-lg bg-indigo-600 p-2 text-white transition hover:bg-indigo-500 disabled:opacity-50"
                        aria-label="Accept"
                      >
                        {busyId === c.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
                      </button>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <section>
        <h2 className="mb-2 text-sm font-semibold text-slate-300">Conversations</h2>
        {loading ? (
          <div className="flex justify-center py-10">
            <Loader2 className="h-6 w-6 animate-spin text-slate-500" />
          </div>
        ) : inbox.length === 0 ? (
          <p className="py-10 text-center text-sm text-slate-500">
            No conversations yet. Find someone on the map and tap Message.
          </p>
        ) : (
          <ul className="divide-y divide-slate-800 overflow-hidden rounded-xl border border-slate-800 bg-slate-900/40">
            {inbox.map((row) => {
              const liveUnread = Number(unreadByUser[String(row.userId)]) || 0;
              const backendUnread = Number(row.unreadCount) || 0;
              const count = Math.max(liveUnread, backendUnread);
              const hasUnread = count > 0;

              return (
                <li
                  key={row.userId}
                  className={`flex items-center transition hover:bg-slate-800/60 ${hasUnread ? 'bg-indigo-500/5' : ''}`}
                >
                  <button
                    onClick={() => {
                      onClearUnread?.(row.userId);
                      navigate(`/chat/${row.userId}`, { state: { name: row.fullName } });
                    }}
                    className="flex min-w-0 flex-1 items-center gap-3 px-4 py-3 text-left transition"
                  >
                    <div className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-indigo-600/25 font-bold text-indigo-300">
                      {(row.fullName || '?').charAt(0).toUpperCase()}
                      {hasUnread && (
                        <span className="absolute bottom-0 right-0 h-3 w-3 rounded-full bg-emerald-400 ring-2 ring-slate-950" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className={`truncate text-sm ${hasUnread ? 'font-bold text-white' : 'font-semibold'}`}>
                          {row.fullName}
                        </span>
                        <span className={`shrink-0 text-[11px] ${hasUnread ? 'font-semibold text-emerald-400' : 'text-slate-500'}`}>
                          {timeAgo(row.timestamp)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span className={`truncate text-sm ${hasUnread ? 'font-medium text-slate-100' : 'text-slate-500'}`}>
                          {preview(row.lastMessage)}
                        </span>
                        {hasUnread && (
                          <span className="shrink-0 rounded-full bg-emerald-500 px-2 py-0.5 text-[11px] font-bold text-slate-950">
                            {count}
                          </span>
                        )}
                      </div>
                    </div>
                  </button>
                  <button
                    onClick={() => deleteChat(row)}
                    className="mr-2 shrink-0 rounded-lg p-2 text-slate-500 transition hover:bg-red-500/10 hover:text-red-300"
                    aria-label="Delete chat"
                    title="Delete chat"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}