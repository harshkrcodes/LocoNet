import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Ban, Check, CheckCheck, Loader2, Lock, Phone, Quote, Send, Trash2, Video, X } from 'lucide-react';
import api, { getErrorMessage } from '../services/api';
import { useAuth } from '../context/AuthContext.jsx';
import { useCall } from '../context/CallContext.jsx';
import { errorText, useStompClient } from '../hooks/useStompClient';
import { dateLabel, dayKey, formatTime, parseServerDate, sortByTime } from '../utils/time';
import { inputCls } from '../utils/ui';

const QUOTE_RE = /^↩ Re: "([\s\S]*?)"\n\n([\s\S]*)$/;

const sameId = (a, b) => String(a).toLowerCase() === String(b).toLowerCase();
const isLocal = (m) => String(m.id).startsWith('local-');
const msgTime = (m) => parseServerDate(m.timestamp)?.getTime() ?? 0;

/**
 * Tick state for a message I sent.
 *  sent      -> single tick  (optimistic, or stored but no delivery info)
 *  delivered -> double tick
 *  read      -> double blue tick
 * MessageStatus values aren't in the shared backend files, so they're matched by name here.
 * `repliedAfter` infers "read" when the other person answered after this message.
 */
function tickState(msg, repliedAfter) {
  if (isLocal(msg)) return 'sent';
  const s = String(msg.status || '').toUpperCase();
  if (s === 'READ' || s === 'SEEN' || repliedAfter) return 'read';
  if (s === 'DELIVERED') return 'delivered';
  return 'sent';
}

function Ticks({ state }) {
  if (state === 'sent') return <Check className="h-3.5 w-3.5 text-indigo-200" aria-label="Sent" />;
  if (state === 'delivered') return <CheckCheck className="h-3.5 w-3.5 text-indigo-200" aria-label="Delivered" />;
  return <CheckCheck className="h-3.5 w-3.5 text-sky-300" aria-label="Read" />;
}

function Bubble({ msg, mine, tick, onDelete }) {
  const m = QUOTE_RE.exec(msg.content || '');
  return (
    <div className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
      <div
        className={
          'max-w-[80%] rounded-2xl px-3.5 py-2 text-sm shadow ' +
          (mine ? 'rounded-br-sm bg-indigo-600 text-white' : 'rounded-bl-sm bg-slate-800 text-slate-100')
        }
      >
        {m && (
          <div className={`mb-1.5 border-l-2 pl-2 text-xs ${mine ? 'border-indigo-300 text-indigo-100' : 'border-slate-500 text-slate-400'}`}>
            {m[1]}
          </div>
        )}
        <p className="whitespace-pre-wrap break-words">{m ? m[2] : msg.content}</p>
        <div className={`mt-1 flex items-center justify-end gap-1 text-[10px] ${mine ? 'text-indigo-200' : 'text-slate-500'}`}>
          {mine && onDelete && !isLocal(msg) && (
            <button onClick={() => onDelete(msg)} className="opacity-70 transition hover:opacity-100" aria-label="Delete message" title="Delete message">
              <Trash2 className="h-3 w-3" />
            </button>
          )}
          <span>{formatTime(msg.timestamp)}</span>
          {mine && tick && <Ticks state={tick} />}
        </div>
      </div>
    </div>
  );
}

export default function ChatPage() {
  const { userId: peerId } = useParams();
  const { state } = useLocation();
  const navigate = useNavigate();
  const { user } = useAuth();
  const call = useCall();
  const { subscribe, publish, status } = useStompClient();

  const [peerName, setPeerName] = useState(state?.name || '');
  const [quote, setQuote] = useState(state?.quote || '');
  const [messages, setMessages] = useState([]);
  const [loading, setLoading] = useState(true);
  const [text, setText] = useState('');
  const [perms, setPerms] = useState({ canAudioCall: false, canVideoCall: false });
  const [error, setError] = useState('');
  const [hint, setHint] = useState('');
  const bottomRef = useRef(null);
  const activePeer = useRef(peerId);
  const callIdle = call.callState === 'idle';

  useEffect(() => {
    activePeer.current = peerId;
  }, [peerId]);

  // History: GET /api/chat/history?otherUserId=  (also re-run to refresh delivery/read status)
  const loadHistory = useCallback(async () => {
    const { data } = await api.get('/api/chat/history', { params: { otherUserId: peerId } });
    if (!sameId(activePeer.current, peerId)) return;
    const server = sortByTime(Array.isArray(data) ? data : []);
    setMessages((prev) => {
      // keep optimistic messages the server hasn't returned yet
      const pending = prev.filter(
        (m) =>
          isLocal(m) &&
          !server.some(
            (s) => sameId(s.senderId, m.senderId) && s.content === m.content && Math.abs(msgTime(s) - msgTime(m)) < 120000
          )
      );
      return [...server, ...pending];
    });
  }, [peerId]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setMessages([]);
    setError('');
    loadHistory()
      .catch((err) => !cancelled && setError(getErrorMessage(err)))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [loadHistory]);

  // Pick up read/delivered updates when the tab comes back into focus
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible') loadHistory().catch(() => {});
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [loadHistory]);

  // Name when opened directly (no router state): GET /api/users/{id}
  useEffect(() => {
    if (state?.name) {
      setPeerName(state.name);
      return;
    }
    let cancelled = false;
    api
      .get(`/api/users/${peerId}`)
      .then(({ data }) => !cancelled && setPeerName(data.fullName || ''))
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [peerId, state?.name]);

  // Mutual-trust call permissions: GET /api/users/permissions/{targetId}
  const refreshPerms = useCallback(() => {
    api
      .get(`/api/users/permissions/${peerId}`)
      .then(({ data }) => setPerms({ canAudioCall: !!data.canAudioCall, canVideoCall: !!data.canVideoCall }))
      .catch(() => {});
  }, [peerId]);

  // On open, and again whenever a call ends (a finished audio call can unlock video)
  useEffect(() => {
    if (callIdle) refreshPerms();
  }, [refreshPerms, callIdle]);

  // Realtime: incoming 1-on-1 messages (server pushes to receiver only; no echo to sender)
  useEffect(
    () =>
      subscribe('/user/queue/messages', (msg) => {
        if (!sameId(msg.senderId, peerId)) return;
        setMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));
        refreshPerms();
        loadHistory().catch(() => {}); // refresh statuses of my earlier messages
      }),
    [subscribe, peerId, refreshPerms, loadHistory]
  );

  // Live deletions (mine from another tab, or the other person's): { messageId, senderId, receiverId }
  useEffect(
    () =>
      subscribe('/user/queue/message-deletions', (evt) => {
        if (!evt?.messageId) return;
        setMessages((prev) => prev.filter((m) => !sameId(m.id, evt.messageId)));
      }),
    [subscribe]
  );

  // Rejected STOMP SENDs arrive here
  useEffect(() => subscribe('/user/queue/errors', (payload) => setError(errorText(payload))), [subscribe]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  // Date separators + tick states
  const items = useMemo(() => {
    const lastPeerTime = messages
      .filter((m) => sameId(m.senderId, peerId))
      .reduce((max, m) => Math.max(max, msgTime(m)), 0);

    const out = [];
    let lastKey = null;
    for (const m of messages) {
      const d = parseServerDate(m.timestamp);
      const key = d ? dayKey(d) : 'unknown';
      if (key !== lastKey) {
        out.push({ type: 'sep', id: `sep-${key}`, label: d ? dateLabel(d) : '' });
        lastKey = key;
      }
      const mine = sameId(m.senderId, user?.userId);
      out.push({
        type: 'msg',
        id: m.id,
        msg: m,
        mine,
        tick: mine ? tickState(m, lastPeerTime > 0 && msgTime(m) <= lastPeerTime) : null,
      });
    }
    return out;
  }, [messages, peerId, user?.userId]);

  const send = (e) => {
    e.preventDefault();
    const body = text.trim();
    if (!body) return;

    const q = quote.replace(/"/g, "'").replace(/\s+/g, ' ').trim();
    const content = q ? `↩ Re: "${q}"\n\n${body}` : body;

    // SEND /app/chat  ChatMessageDTO { receiverId, content } (senderId is stamped server-side)
    if (!publish('/app/chat', { receiverId: peerId, content })) {
      setError('Not connected to the server. Reconnecting — try again in a moment.');
      return;
    }
    setError('');
    setMessages((prev) => [
      ...prev,
      {
        id: `local-${Date.now()}`,
        senderId: user.userId,
        receiverId: peerId,
        content,
        timestamp: new Date().toISOString(),
      },
    ]);
    setText('');
    setQuote('');
    if (!perms.canAudioCall) setTimeout(refreshPerms, 800); // first message unlocks audio
  };

  const tryCall = (type) => {
    const unlocked = type === 'AUDIO' ? perms.canAudioCall : perms.canVideoCall;
    if (!unlocked) {
      setHint(
        type === 'AUDIO'
          ? 'Audio calls unlock once the two of you have exchanged messages.'
          : 'Video calls unlock after you complete an audio call together.'
      );
      return;
    }
    setHint('');
    call.startCall(peerId, peerName || 'Contact', type);
  };

  // DELETE /api/chat/messages/{messageId} — own messages only; the other side is updated over STOMP
  const deleteMessage = async (msg) => {
    if (!window.confirm('Delete this message for everyone?')) return;
    try {
      await api.delete(`/api/chat/messages/${msg.id}`);
      setMessages((prev) => prev.filter((m) => !sameId(m.id, msg.id)));
    } catch (err) {
      if (err?.response?.status === 404) setMessages((prev) => prev.filter((m) => !sameId(m.id, msg.id)));
      else setError(getErrorMessage(err));
    }
  };

  // DELETE /api/chat/conversations/{otherUserId} — clears + hides this chat for me only
  const deleteChat = async () => {
    if (!window.confirm(`Delete your chat with ${peerName || 'this user'}? This only removes it for you.`)) return;
    try {
      await api.delete(`/api/chat/conversations/${peerId}`);
      navigate('/inbox', { replace: true });
    } catch (err) {
      setError(getErrorMessage(err));
    }
  };

  // POST /api/users/block/{targetId}, then the conversation is removed from my inbox as well
  const blockUser = async () => {
    if (!window.confirm(`Block ${peerName || 'this user'} and delete this chat? You can unblock them later from your profile.`)) return;
    try {
      await api.post(`/api/users/block/${peerId}`);
      await api.delete(`/api/chat/conversations/${peerId}`).catch(() => {});
      navigate('/inbox', { replace: true });
    } catch (err) {
      setError(getErrorMessage(err));
    }
  };

  const Chip = ({ ok, okText, lockText }) => (
    <span
      className={
        'inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] ' +
        (ok ? 'bg-emerald-500/15 text-emerald-300' : 'bg-slate-800 text-slate-400')
      }
    >
      {ok ? <Check className="h-3 w-3" /> : <Lock className="h-3 w-3" />}
      {ok ? okText : lockText}
    </span>
  );

  const callBtn = (unlocked) =>
    'relative rounded-lg p-2 transition disabled:opacity-40 ' +
    (unlocked ? 'text-indigo-300 hover:bg-indigo-600/20' : 'text-slate-500 hover:bg-slate-800');

  return (
    <div className="mx-auto flex h-[calc(100dvh-3.5rem)] max-w-3xl flex-col">
      {/* Header */}
      <div className="flex items-center gap-2 border-b border-slate-800 px-3 py-2.5">
        <button onClick={() => navigate('/inbox')} className="rounded-lg p-2 text-slate-400 hover:bg-slate-800" aria-label="Back">
          <ArrowLeft className="h-5 w-5" />
        </button>
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-indigo-600/25 font-bold text-indigo-300">
          {(peerName || '?').charAt(0).toUpperCase()}
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold">{peerName || 'Chat'}</p>
          <p className="flex items-center gap-1.5 text-[11px] text-slate-500">
            <span className={`h-1.5 w-1.5 rounded-full ${status === 'connected' ? 'bg-emerald-400' : 'bg-amber-400'}`} />
            {status === 'connected' ? 'Live' : 'Reconnecting…'}
          </p>
        </div>
        <button onClick={() => tryCall('AUDIO')} disabled={!callIdle} className={callBtn(perms.canAudioCall)} aria-label="Audio call">
          <Phone className="h-5 w-5" />
          {!perms.canAudioCall && <Lock className="absolute -right-0.5 -top-0.5 h-3 w-3" />}
        </button>
        <button onClick={() => tryCall('VIDEO')} disabled={!callIdle} className={callBtn(perms.canVideoCall)} aria-label="Video call">
          <Video className="h-5 w-5" />
          {!perms.canVideoCall && <Lock className="absolute -right-0.5 -top-0.5 h-3 w-3" />}
        </button>
        <button onClick={deleteChat} className="rounded-lg p-2 text-slate-500 transition hover:bg-red-500/10 hover:text-red-300" aria-label="Delete chat" title="Delete chat">
          <Trash2 className="h-5 w-5" />
        </button>
        <button onClick={blockUser} className="rounded-lg p-2 text-slate-500 transition hover:bg-red-500/10 hover:text-red-300" aria-label="Block user" title="Block user">
          <Ban className="h-5 w-5" />
        </button>
      </div>

      {/* Call unlock status */}
      <div className="flex flex-wrap gap-2 border-b border-slate-800/60 px-3 py-2">
        <Chip ok={perms.canAudioCall} okText="Audio unlocked" lockText="Audio locked · send a message to unlock" />
        <Chip ok={perms.canVideoCall} okText="Video unlocked" lockText="Video locked · complete an audio call to unlock" />
      </div>
      {hint && <p className="bg-indigo-500/10 px-4 py-2 text-xs text-indigo-200">{hint}</p>}

      {/* Messages */}
      <div className="flex-1 space-y-2 overflow-y-auto px-3 py-4">
        {loading ? (
          <div className="flex justify-center py-10">
            <Loader2 className="h-6 w-6 animate-spin text-slate-500" />
          </div>
        ) : messages.length === 0 ? (
          <p className="py-10 text-center text-sm text-slate-500">No messages yet. Say hello to {peerName || 'them'}.</p>
        ) : (
          items.map((it) =>
            it.type === 'sep' ? (
              <div key={it.id} className="flex justify-center py-1.5">
                <span className="rounded-full bg-slate-800 px-3 py-1 text-[11px] font-medium text-slate-400">{it.label}</span>
              </div>
            ) : (
              <Bubble key={it.id} msg={it.msg} mine={it.mine} tick={it.tick} onDelete={deleteMessage} />
            )
          )
        )}
        <div ref={bottomRef} />
      </div>

      {error && (
        <div className="flex items-start justify-between gap-2 border-t border-red-500/30 bg-red-500/10 px-4 py-2 text-xs text-red-300">
          <span>{error}</span>
          <button onClick={() => setError('')} aria-label="Dismiss"><X className="h-3.5 w-3.5" /></button>
        </div>
      )}

      {/* Quote reply banner (from "Reply in Chat" on a shout) */}
      {quote && (
        <div className="flex items-start gap-2 border-t border-slate-800 bg-slate-900 px-4 py-2">
          <Quote className="mt-0.5 h-4 w-4 shrink-0 text-indigo-400" />
          <div className="min-w-0 flex-1">
            <p className="text-[11px] font-medium text-indigo-300">Replying to a shout</p>
            <p className="line-clamp-2 break-words text-xs text-slate-400">{quote}</p>
          </div>
          <button onClick={() => setQuote('')} className="rounded p-1 text-slate-500 hover:text-slate-200" aria-label="Remove quote">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Composer */}
      <form onSubmit={send} className="flex items-center gap-2 border-t border-slate-800 p-3">
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Type a message…"
          className={inputCls}
          autoComplete="off"
        />
        <button
          type="submit"
          disabled={!text.trim()}
          className="shrink-0 rounded-lg bg-indigo-600 p-2.5 text-white transition hover:bg-indigo-500 disabled:opacity-50"
          aria-label="Send"
        >
          <Send className="h-5 w-5" />
        </button>
      </form>
    </div>
  );
}
