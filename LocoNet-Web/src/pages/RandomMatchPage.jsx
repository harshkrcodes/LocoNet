import { useEffect, useRef, useState } from 'react';
import { Ban, Loader2, Mic, MicOff, Send, Shuffle, SkipForward, Square, Video, VideoOff } from 'lucide-react';
import api, { getErrorMessage } from '../services/api';
import { useCall } from '../context/CallContext.jsx';
import { errorText, useStompClient } from '../hooks/useStompClient';
import { btnPrimary, inputCls } from '../utils/ui';
import { IcebreakerChips } from '../components/AiAssistantWidget.jsx';

/**
 * Omegle-style random match.
 *   SEND      /app/random.join | /app/random.next | /app/random.leave
 *   SEND      /app/random.chat            { content }          (ephemeral, never stored)
 *   SUBSCRIBE /user/queue/random          { event, matchUserId, matchName, isInitiator }
 *   SUBSCRIBE /user/queue/random-chat     { content, senderId, sentAt }
 * After MATCHED the server-assigned INITIATOR sends the WebRTC OFFER over the normal /app/webrtc.signal
 * pipeline; the RECEIVER only waits and auto-answers (embedded call — no ring screen, no call-history logging).
 * The server stamps random OFFERs, so no client-side ordering assumptions are needed.
 */
export default function RandomMatchPage() {
  const call = useCall();
  const { subscribe, publish, status } = useStompClient();

  const [phase, setPhase] = useState('idle'); // idle | searching | matched | partner_left
  const [mode, setMode] = useState('VIDEO'); // VIDEO | AUDIO — used when WE initiate the call
  const [match, setMatch] = useState(null); // { id, name, isInitiator }
  const [messages, setMessages] = useState([]);
  const [text, setText] = useState('');
  const [error, setError] = useState('');

  const remoteRef = useRef(null);
  const localRef = useRef(null);
  const bottomRef = useRef(null);
  const startTimer = useRef(null);
  const connectWatchdog = useRef(null);

  // Latest values for the long-lived STOMP callbacks
  const callRef = useRef(call);
  callRef.current = call;
  const matchRef = useRef(null);
  const nextRef = useRef(() => {});
  const phaseRef = useRef('idle');
  phaseRef.current = phase;
  const modeRef = useRef(mode);
  modeRef.current = mode;

  const embedded = Boolean(call.call?.embedded);
  const remoteStream = embedded ? call.remoteStream : null;
  const localStream = embedded ? call.localStream : null;
  const inCall = embedded && call.callState === 'active';

  const endCallQuietly = () => {
    clearTimeout(startTimer.current);
    clearTimeout(connectWatchdog.current);
    callRef.current.endEmbeddedCall(); // ref-based: works even before React re-renders
  };

  const resetMatch = () => {
    matchRef.current = null;
    setMatch(null);
    setMessages([]);
    setText('');
  };

  // ---- STOMP subscriptions (registered once; they survive reconnects) ----
  useEffect(() => {
    const offEvents = subscribe('/user/queue/random', (evt) => {
      switch (evt?.event) {
        case 'WAITING':
          setPhase('searching');
          break;

        case 'MATCHED': {
          const initiator = evt.role ? evt.role === 'INITIATOR' : Boolean(evt.isInitiator ?? evt.initiator);
          const m = { id: evt.matchUserId, name: evt.matchName || 'Stranger', isInitiator: initiator, matchId: evt.matchId };
          endCallQuietly(); // clear anything left from the previous stranger before starting fresh
          matchRef.current = m;
          setMatch(m);
          setMessages([]);
          setError('');
          setPhase('matched');
          if (m.isInitiator) {
            // Strict roles: only the initiator creates and sends the OFFER; the receiver just waits and answers.
            clearTimeout(startTimer.current);
            startTimer.current = setTimeout(() => {
              if (matchRef.current?.id === m.id) {
                callRef.current.startCall(m.id, m.name, modeRef.current, { embedded: true });
              }
            }, 250);
          }
          // Safety net: never sit on "Connecting…" forever - move on to someone else.
          clearTimeout(connectWatchdog.current);
          connectWatchdog.current = setTimeout(() => {
            if (matchRef.current?.id === m.id && callRef.current.callState !== 'active') {
              setError('Could not connect the call. Finding someone else…');
              nextRef.current();
            }
          }, 30000);
          break;
        }

        case 'PARTNER_LEFT':
          endCallQuietly();
          setPhase('partner_left');
          break;

        case 'LEFT':
          endCallQuietly();
          setPhase('idle');
          break;

        default:
          break;
      }
    });

    const offChat = subscribe('/user/queue/random-chat', (msg) => {
      if (!msg?.content || msg.senderId !== matchRef.current?.id) return;
      setMessages((prev) => [...prev, { id: `${Date.now()}-${Math.random()}`, mine: false, content: msg.content }]);
    });

    const offErrors = subscribe('/user/queue/errors', (payload) => {
      if (phaseRef.current === 'idle') return;
      setError(errorText(payload));
      // the server rejected the last line (e.g. abusive text) -> flag it
      setMessages((prev) => {
        const idx = [...prev].map((m) => m.mine).lastIndexOf(true);
        if (idx < 0 || Date.now() - prev[idx].at > 5000) return prev;
        const copy = [...prev];
        copy[idx] = { ...copy[idx], failed: true };
        return copy;
      });
    });

    return () => {
      offEvents();
      offChat();
      offErrors();
    };
  }, [subscribe]); // eslint-disable-line react-hooks/exhaustive-deps

  // Random mode lets the hook auto-answer server-flagged random OFFERs, and only while this page is open.
  useEffect(() => {
    callRef.current.setRandomMode(true);
    return () => callRef.current.setRandomMode(false);
  }, []);

  // Leaving the page = leaving the queue / partner
  useEffect(
    () => () => {
      clearTimeout(startTimer.current);
      clearTimeout(connectWatchdog.current);
      callRef.current.endEmbeddedCall();
      if (phaseRef.current !== 'idle') publish('/app/random.leave', {});
    },
    [publish]
  );

  // Attach streams to the <video> elements
  useEffect(() => {
    const el = remoteRef.current;
    if (!el) return;
    el.srcObject = remoteStream || null;
    if (remoteStream) el.play?.().catch(() => {});
  }, [remoteStream, phase]);

  useEffect(() => {
    if (localRef.current) localRef.current.srcObject = localStream || null;
  }, [localStream, phase]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  // ---- actions ----
  const find = () => {
    if (call.callState !== 'idle' && !embedded) {
      setError('Finish your current call before starting a random match.');
      return;
    }
    if (!publish('/app/random.join', {})) {
      setError('Not connected to the server yet. Try again in a moment.');
      return;
    }
    setError('');
    setPhase('searching');
  };

  const next = () => {
    if (phaseRef.current === 'idle') return;
    endCallQuietly();
    resetMatch();
    if (!publish('/app/random.next', {})) {
      setError('Not connected to the server yet. Try again in a moment.');
      setPhase('idle');
      return;
    }
    setError('');
    setPhase('searching');
  };

  nextRef.current = next;

  const stop = () => {
    endCallQuietly();
    publish('/app/random.leave', {});
    resetMatch();
    setError('');
    setPhase('idle');
  };

  const block = async () => {
    if (!match) return;
    if (!window.confirm(`Block ${match.name}? You won't be matched with them again.`)) return;
    try {
      await api.post(`/api/users/block/${match.id}`);
    } catch (err) {
      setError(getErrorMessage(err));
      return;
    }
    next();
  };

  const sendChat = (e) => {
    e.preventDefault();
    const content = text.trim();
    if (!content || phase !== 'matched') return;
    if (!publish('/app/random.chat', { content })) {
      setError('Not connected to the server. Try again in a moment.');
      return;
    }
    setError('');
    setMessages((prev) => [...prev, { id: `${Date.now()}-${Math.random()}`, mine: true, content, at: Date.now() }]);
    setText('');
  };

  const searching = phase === 'searching';
  const matched = phase === 'matched';
  const left = phase === 'partner_left';
  const showVideoFeed = inCall && call.call?.callType === 'VIDEO';

  return (
    <div className="mx-auto flex h-[calc(100dvh-3.5rem)] max-w-5xl flex-col gap-3 p-3 lg:flex-row">
      {/* Stage */}
      <section className="flex min-h-0 flex-1 flex-col gap-3">
        <div className="force-dark relative flex-1 overflow-hidden rounded-2xl bg-slate-950">
          <video
            ref={remoteRef}
            autoPlay
            playsInline
            className={showVideoFeed ? 'absolute inset-0 h-full w-full object-cover' : 'pointer-events-none absolute h-1 w-1 opacity-0'}
          />
          <video
            ref={localRef}
            autoPlay
            muted
            playsInline
            className={
              localStream && call.call?.callType === 'VIDEO'
                ? 'absolute right-3 top-3 z-10 h-32 w-24 -scale-x-100 rounded-xl border border-slate-700 bg-slate-900 object-cover shadow-xl sm:h-40 sm:w-28'
                : 'pointer-events-none absolute h-1 w-1 opacity-0'
            }
          />

          {!showVideoFeed && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 px-6 text-center text-slate-100">
              {phase === 'idle' && (
                <>
                  <div className="rounded-full bg-indigo-600/25 p-4">
                    <Shuffle className="h-8 w-8 text-indigo-300" />
                  </div>
                  <h1 className="text-xl font-bold">Meet someone new</h1>
                  <p className="max-w-xs text-sm text-slate-400">
                    Get paired with a random LocoNet user for a live video or audio chat. Be kind — abusive text is filtered and you can block anyone.
                  </p>
                </>
              )}
              {searching && (
                <>
                  <Loader2 className="h-10 w-10 animate-spin text-indigo-300" />
                  <p className="text-sm text-slate-300">Looking for someone to talk to…</p>
                </>
              )}
              {matched && (
                <>
                  <div className="flex h-20 w-20 items-center justify-center rounded-full bg-indigo-600/25 text-3xl font-bold text-indigo-300">
                    {(match?.name || '?').charAt(0).toUpperCase()}
                  </div>
                  <p className="text-lg font-semibold">{match?.name}</p>
                  <p className="flex items-center gap-2 text-sm text-slate-400">
                    {inCall ? (
                      'Connected — voice call live'
                    ) : (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        Connecting {match?.isInitiator ? mode.toLowerCase() : ''} call…
                      </>
                    )}
                  </p>
                </>
              )}
              {left && (
                <>
                  <p className="text-lg font-semibold">{match?.name || 'Your match'} left the chat</p>
                  <p className="text-sm text-slate-400">Press Next to meet someone else.</p>
                </>
              )}
            </div>
          )}

          {showVideoFeed && (
            <div className="absolute left-3 top-3 z-10 rounded-full bg-black/50 px-3 py-1 text-sm text-slate-100">{match?.name}</div>
          )}
        </div>

        {/* Controls */}
        <div className="flex flex-wrap items-center justify-center gap-2">
          {phase === 'idle' || left ? (
            <>
              <div className="flex gap-1 rounded-lg bg-slate-900 p-1">
                {[
                  { v: 'VIDEO', label: 'Video', icon: Video },
                  { v: 'AUDIO', label: 'Audio', icon: Mic },
                ].map(({ v, label, icon: Icon }) => (
                  <button
                    key={v}
                    onClick={() => setMode(v)}
                    className={
                      'inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition ' +
                      (mode === v ? 'bg-indigo-600 text-white' : 'text-slate-400 hover:text-slate-100')
                    }
                  >
                    <Icon className="h-3.5 w-3.5" />
                    {label}
                  </button>
                ))}
              </div>
              {left ? (
                <>
                  <button onClick={next} className={btnPrimary}>
                    <SkipForward className="h-4 w-4" />
                    Next
                  </button>
                  <button onClick={stop} className="inline-flex items-center gap-2 rounded-lg border border-slate-700 px-4 py-2.5 text-sm font-medium text-slate-300 hover:bg-slate-800">
                    <Square className="h-4 w-4" />
                    Stop
                  </button>
                </>
              ) : (
                <button onClick={find} disabled={status !== 'connected'} className={btnPrimary}>
                  <Shuffle className="h-4 w-4" />
                  {status === 'connected' ? 'Find Random Match' : 'Connecting…'}
                </button>
              )}
            </>
          ) : (
            <>
              {inCall && (
                <>
                  <button
                    onClick={call.toggleMute}
                    className={`rounded-full p-3 transition ${call.muted ? 'bg-slate-100 text-slate-900' : 'bg-slate-800 text-slate-100 hover:bg-slate-700'}`}
                    aria-label={call.muted ? 'Unmute' : 'Mute'}
                  >
                    {call.muted ? <MicOff className="h-5 w-5" /> : <Mic className="h-5 w-5" />}
                  </button>
                  {call.call?.callType === 'VIDEO' && (
                    <button
                      onClick={call.toggleCamera}
                      className={`rounded-full p-3 transition ${call.cameraOff ? 'bg-slate-100 text-slate-900' : 'bg-slate-800 text-slate-100 hover:bg-slate-700'}`}
                      aria-label={call.cameraOff ? 'Turn camera on' : 'Turn camera off'}
                    >
                      {call.cameraOff ? <VideoOff className="h-5 w-5" /> : <Video className="h-5 w-5" />}
                    </button>
                  )}
                </>
              )}
              <button onClick={next} disabled={searching} className={btnPrimary}>
                <SkipForward className="h-4 w-4" />
                Next
              </button>
              <button onClick={stop} className="inline-flex items-center gap-2 rounded-lg border border-slate-700 px-4 py-2.5 text-sm font-medium text-slate-300 transition hover:bg-slate-800">
                <Square className="h-4 w-4" />
                Stop
              </button>
              {matched && (
                <button
                  onClick={block}
                  className="inline-flex items-center gap-2 rounded-lg px-3 py-2.5 text-sm text-slate-500 transition hover:bg-red-500/10 hover:text-red-300"
                  title="Block this user"
                >
                  <Ban className="h-4 w-4" />
                  <span className="hidden sm:inline">Block</span>
                </button>
              )}
            </>
          )}
        </div>
      </section>

      {/* Quick chat */}
      <section className="flex h-56 min-h-0 flex-col overflow-hidden rounded-2xl border border-slate-800 bg-slate-900/60 lg:h-auto lg:w-80">
        <div className="border-b border-slate-800 px-4 py-2.5 text-sm font-semibold">
          Quick chat {match && matched ? `· ${match.name}` : ''}
        </div>

        <div className="flex-1 space-y-2 overflow-y-auto px-3 py-3">
          {!matched && messages.length === 0 ? (
            <p className="py-6 text-center text-xs text-slate-500">
              {left ? 'Chat ended.' : 'Messages appear here once you are matched. Nothing is saved.'}
            </p>
          ) : (
            messages.map((m) => (
              <div key={m.id} className={`flex ${m.mine ? 'justify-end' : 'justify-start'}`}>
                <div
                  className={
                    'max-w-[85%] rounded-2xl px-3 py-1.5 text-sm ' +
                    (m.mine ? 'rounded-br-sm bg-indigo-600 text-white' : 'rounded-bl-sm bg-slate-800 text-slate-100') +
                    (m.failed ? ' opacity-60 ring-1 ring-red-500' : '')
                  }
                >
                  <p className="whitespace-pre-wrap break-words">{m.content}</p>
                  {m.failed && <p className="mt-0.5 text-[10px] text-red-200">Not delivered</p>}
                </div>
              </div>
            ))
          )}
          <div ref={bottomRef} />
        </div>

        {error && <p className="border-t border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-300">{error}</p>}

        {matched && (
          <div className="border-t border-slate-800 px-2.5 pt-2">
            <IcebreakerChips context={match?.name} onPick={(t) => setText(t)} />
          </div>
        )}

        <form onSubmit={sendChat} className="flex items-center gap-2 border-t border-slate-800 p-2.5">
          <input
            value={text}
            onChange={(e) => setText(e.target.value)}
            disabled={!matched}
            maxLength={500}
            placeholder={matched ? 'Say something nice…' : 'Waiting for a match…'}
            className={inputCls}
            autoComplete="off"
          />
          <button
            type="submit"
            disabled={!matched || !text.trim()}
            className="shrink-0 rounded-lg bg-indigo-600 p-2.5 text-white transition hover:bg-indigo-500 disabled:opacity-50"
            aria-label="Send"
          >
            <Send className="h-4 w-4" />
          </button>
        </form>
      </section>
    </div>
  );
}