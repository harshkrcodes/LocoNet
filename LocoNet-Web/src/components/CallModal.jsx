import { useEffect, useRef, useState } from 'react';
import { Mic, MicOff, Phone, PhoneOff, Video, VideoOff } from 'lucide-react';

function Timer({ since }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  const total = Math.max(0, Math.floor((now - since) / 1000));
  const mm = String(Math.floor(total / 60)).padStart(2, '0');
  const ss = String(total % 60).padStart(2, '0');
  return <span className="tabular-nums">{mm}:{ss}</span>;
}

const roundBtn = 'flex h-14 w-14 items-center justify-center rounded-full text-white transition active:scale-95';

export default function CallModal({ call: c }) {
  const {
    callState, call, localStream, remoteStream, muted, cameraOff, activeSince, notice,
    acceptCall, rejectCall, hangup, toggleMute, toggleCamera,
  } = c;

  const remoteRef = useRef(null);
  const localRef = useRef(null);

  useEffect(() => {
    const el = remoteRef.current;
    if (!el) return;
    el.srcObject = remoteStream || null;
    if (remoteStream) el.play?.().catch(() => {}); // autoplay can be blocked until a gesture; Accept/Call counts as one
  }, [remoteStream, callState]);

  useEffect(() => {
    if (localRef.current) localRef.current.srcObject = localStream || null;
  }, [localStream, callState]);

  if (callState === 'idle') {
    return notice ? (
      <div className="fixed bottom-6 left-1/2 z-[3000] -translate-x-1/2 rounded-full border border-slate-700 bg-slate-900 px-4 py-2 text-sm text-slate-100 shadow-xl">
        {notice}
      </div>
    ) : null;
  }

  // Random-match calls are rendered inside RandomMatchPage, not as a full-screen overlay.
  if (call?.embedded) return null;

  const isVideo = call?.callType === 'VIDEO';
  const showRemoteVideo = isVideo && callState === 'active';
  const name = call?.peerName || 'Contact';

  const statusText = {
    incoming: `Incoming ${isVideo ? 'video' : 'audio'} call`,
    outgoing: 'Calling…',
    connecting: 'Connecting…',
    active: null,
  }[callState];

  return (
    <div className="force-dark fixed inset-0 z-[3000] flex flex-col bg-slate-950/95 text-slate-100 backdrop-blur" role="dialog" aria-label="Call">
      {/* Remote media (kept mounted so audio always plays) */}
      <video
        ref={remoteRef}
        autoPlay
        playsInline
        className={showRemoteVideo ? 'absolute inset-0 h-full w-full object-cover' : 'pointer-events-none absolute h-1 w-1 opacity-0'}
      />

      {/* Local preview */}
      <video
        ref={localRef}
        autoPlay
        muted
        playsInline
        className={
          isVideo && localStream
            ? 'absolute right-3 top-3 z-20 h-36 w-28 -scale-x-100 rounded-xl border border-slate-700 bg-slate-900 object-cover shadow-xl'
            : 'pointer-events-none absolute h-1 w-1 opacity-0'
        }
      />

      {/* Identity */}
      {!showRemoteVideo ? (
        <div className="relative z-10 flex flex-1 flex-col items-center justify-center gap-3 px-6 text-center">
          <div className="flex h-24 w-24 items-center justify-center rounded-full bg-indigo-600/25 text-4xl font-bold text-indigo-300">
            {name.charAt(0).toUpperCase()}
          </div>
          <h2 className="text-2xl font-semibold">{name}</h2>
          <p className="text-sm text-slate-400">
            {statusText ?? <Timer since={activeSince || Date.now()} />}
          </p>
        </div>
      ) : (
        <div className="relative z-10 flex flex-1 items-start justify-start p-4">
          <div className="rounded-full bg-black/50 px-3 py-1 text-sm">
            {name} · <Timer since={activeSince || Date.now()} />
          </div>
        </div>
      )}

      {/* Controls */}
      <div className="relative z-10 flex items-center justify-center gap-5 bg-gradient-to-t from-black/70 to-transparent px-6 pb-10 pt-6">
        {callState === 'incoming' ? (
          <>
            <button onClick={rejectCall} className={`${roundBtn} bg-red-600 hover:bg-red-500`} aria-label="Decline">
              <PhoneOff className="h-6 w-6" />
            </button>
            <button onClick={acceptCall} className={`${roundBtn} bg-emerald-600 hover:bg-emerald-500`} aria-label="Accept">
              {isVideo ? <Video className="h-6 w-6" /> : <Phone className="h-6 w-6" />}
            </button>
          </>
        ) : (
          <>
            <button
              onClick={toggleMute}
              className={`${roundBtn} ${muted ? 'bg-white text-slate-900' : 'bg-slate-700 hover:bg-slate-600'}`}
              aria-label={muted ? 'Unmute' : 'Mute'}
            >
              {muted ? <MicOff className="h-6 w-6" /> : <Mic className="h-6 w-6" />}
            </button>
            {isVideo && (
              <button
                onClick={toggleCamera}
                className={`${roundBtn} ${cameraOff ? 'bg-white text-slate-900' : 'bg-slate-700 hover:bg-slate-600'}`}
                aria-label={cameraOff ? 'Turn camera on' : 'Turn camera off'}
              >
                {cameraOff ? <VideoOff className="h-6 w-6" /> : <Video className="h-6 w-6" />}
              </button>
            )}
            <button onClick={hangup} className={`${roundBtn} bg-red-600 hover:bg-red-500`} aria-label="Hang up">
              <PhoneOff className="h-6 w-6" />
            </button>
          </>
        )}
      </div>
    </div>
  );
}
