import { useCallback, useEffect, useRef, useState } from 'react';
import api, { USER_KEY } from '../services/api';
import { isConnected, publish, subscribe, useStompClient } from './useStompClient';

/**
 * 1-on-1 audio/video calls (direct calls and random-match calls share this one hook).
 *   SEND      /app/webrtc.signal   WebRTCSignalDTO { type, receiverId, sdp?, candidate?, data? }
 *   SUBSCRIBE /user/queue/webrtc   WebRTCSignalDTO (senderId stamped by the server)
 * type: OFFER | ANSWER | ICE | CALL_REJECT | CALL_END
 * OFFER.data is JSON { callType: 'AUDIO' | 'VIDEO', random?: true }. `random` is set by the SERVER only when the
 * two users are paired by random match; the receiver of such an OFFER auto-answers (no ring screen).
 */

const ICE_SERVERS = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
];
if (import.meta.env.VITE_TURN_URL) {
  ICE_SERVERS.push({
    urls: import.meta.env.VITE_TURN_URL,
    username: import.meta.env.VITE_TURN_USER,
    credential: import.meta.env.VITE_TURN_PASS,
  });
}

const RING_TIMEOUT_MS = 45000;
const CONNECT_TIMEOUT_MS = 25000; // after the answer: how long ICE may take before we give up
const DISCONNECT_GRACE_MS = 8000;
const EARLY_ICE_TTL_MS = 30000;

function myUserId() {
  try {
    return String(JSON.parse(localStorage.getItem(USER_KEY))?.userId || '').toLowerCase();
  } catch {
    return '';
  }
}

function mediaErrorMessage(err) {
  if (!navigator.mediaDevices?.getUserMedia) return 'Calls need a secure (HTTPS) connection.';
  if (err?.name === 'NotAllowedError') return 'Microphone or camera permission was denied.';
  if (err?.name === 'NotFoundError') return 'No microphone or camera found.';
  return 'Could not start the call.';
}

async function getMedia(callType) {
  if (!navigator.mediaDevices?.getUserMedia) throw new Error('insecure-context');
  return navigator.mediaDevices.getUserMedia({
    audio: true,
    video: callType === 'VIDEO' ? { facingMode: 'user' } : false,
  });
}

export function useWebRTC() {
  useStompClient(); // keep the shared socket open app-wide so incoming calls ring on any page

  const [callState, setCallState] = useState('idle'); // idle | outgoing | incoming | connecting | active
  const [call, setCall] = useState(null); // { peerId, peerName, callType, direction, embedded }
  const [localStream, setLocalStream] = useState(null);
  const [remoteStream, setRemoteStream] = useState(null);
  const [muted, setMuted] = useState(false);
  const [cameraOff, setCameraOff] = useState(false);
  const [activeSince, setActiveSince] = useState(null);
  const [notice, setNotice] = useState('');

  const phaseRef = useRef('idle');
  const callRef = useRef(null);
  const pcRef = useRef(null);
  const localStreamRef = useRef(null);
  const remoteStreamRef = useRef(null);
  const pendingOfferRef = useRef(null);
  const pendingIceRef = useRef([]); // ICE for the current call, held until remoteDescription is set
  const earlyIceRef = useRef(new Map()); // senderId -> { at, list }: ICE that beat its OFFER here
  const ringTimerRef = useRef(null);
  const connectTimerRef = useRef(null);
  const disconnectTimerRef = useRef(null);
  const noticeTimerRef = useRef(null);
  const loggedRef = useRef(false);
  const randomModeRef = useRef(false); // random match page is open: accept server-flagged random OFFERs

  const setPhase = useCallback((p) => {
    phaseRef.current = p;
    setCallState(p);
  }, []);

  const showNotice = useCallback((text) => {
    clearTimeout(noticeTimerRef.current);
    setNotice(text);
    noticeTimerRef.current = setTimeout(() => setNotice(''), 3000);
  }, []);

  /** Returns false when the socket is down so callers can fail loudly instead of hanging on "Connecting…". */
  const sendSignal = useCallback(
    (type, receiverId, extra = {}) => publish('/app/webrtc.signal', { type, receiverId, ...extra }),
    []
  );

  const clearTimers = () => {
    clearTimeout(ringTimerRef.current);
    clearTimeout(connectTimerRef.current);
    clearTimeout(disconnectTimerRef.current);
  };

  const cleanup = useCallback(
    (noticeText) => {
      clearTimers();
      const pc = pcRef.current;
      if (pc) {
        pc.onicecandidate = null;
        pc.ontrack = null;
        pc.onconnectionstatechange = null;
        pc.oniceconnectionstatechange = null;
        try {
          pc.close();
        } catch {
          /* already closed */
        }
      }
      pcRef.current = null;
      localStreamRef.current?.getTracks().forEach((t) => t.stop());
      localStreamRef.current = null;
      remoteStreamRef.current = null;
      pendingOfferRef.current = null;
      pendingIceRef.current = [];
      loggedRef.current = false;
      callRef.current = null;
      setCall(null);
      setLocalStream(null);
      setRemoteStream(null);
      setMuted(false);
      setCameraOff(false);
      setActiveSince(null);
      setPhase('idle');
      if (noticeText) showNotice(noticeText);
    },
    [setPhase, showNotice]
  );

  const begin = useCallback(
    (info, phase) => {
      callRef.current = info;
      setCall(info);
      setPhase(phase);
    },
    [setPhase]
  );

  // Both sides log once the call connects so the backend's call history (which unlocks video) is recorded.
  const logCall = useCallback(() => {
    const c = callRef.current;
    if (!c || c.embedded || loggedRef.current) return; // random-match calls never unlock call permissions
    loggedRef.current = true;
    api.post('/api/users/calls/log', { receiverId: c.peerId, callType: c.callType }).catch(() => {});
  }, []);

  const markActive = useCallback(() => {
    clearTimeout(connectTimerRef.current);
    clearTimeout(disconnectTimerRef.current);
    if (phaseRef.current !== 'active' && callRef.current) {
      setPhase('active');
      setActiveSince(Date.now());
      logCall();
    }
  }, [logCall, setPhase]);

  /** Give ICE a bounded time: a call must never sit on "Connecting…" forever. */
  const armConnectTimeout = useCallback(
    (peerId) => {
      clearTimeout(connectTimerRef.current);
      connectTimerRef.current = setTimeout(() => {
        if (callRef.current?.peerId === peerId && phaseRef.current !== 'active') {
          sendSignal('CALL_END', peerId);
          cleanup('Could not connect. Your network may be blocking direct calls.');
        }
      }, CONNECT_TIMEOUT_MS);
    },
    [cleanup, sendSignal]
  );

  const createPeer = useCallback(
    (peerId) => {
      const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS, iceCandidatePoolSize: 2 });
      pcRef.current = pc;

      pc.onicecandidate = (e) => {
        if (e.candidate) {
          sendSignal('ICE', peerId, { candidate: JSON.stringify(e.candidate.toJSON()) });
        }
      };

      pc.ontrack = (e) => {
        let stream = e.streams?.[0];
        if (!stream) {
          stream = remoteStreamRef.current || new MediaStream();
          stream.addTrack(e.track);
        }
        remoteStreamRef.current = stream;
        setRemoteStream(stream);
      };

      const onState = () => {
        if (pcRef.current !== pc) return;
        const conn = pc.connectionState;
        const ice = pc.iceConnectionState;
        if (conn === 'connected' || ice === 'connected' || ice === 'completed') {
          markActive();
        } else if (conn === 'failed' || ice === 'failed') {
          sendSignal('CALL_END', peerId);
          cleanup('Connection failed');
        } else if (conn === 'disconnected' || ice === 'disconnected') {
          clearTimeout(disconnectTimerRef.current);
          disconnectTimerRef.current = setTimeout(() => {
            if (pcRef.current === pc && ['disconnected', 'failed'].includes(pc.iceConnectionState)) {
              sendSignal('CALL_END', peerId);
              cleanup('Connection lost');
            }
          }, DISCONNECT_GRACE_MS);
        }
      };
      pc.onconnectionstatechange = onState;
      pc.oniceconnectionstatechange = onState;
      return pc;
    },
    [cleanup, markActive, sendSignal]
  );

  /** Adds queued ICE once remoteDescription exists (never before - that throws and the candidate is lost). */
  const flushIce = useCallback(async () => {
    const pc = pcRef.current;
    if (!pc || !pc.remoteDescription) return;
    const queued = pendingIceRef.current;
    pendingIceRef.current = [];
    for (const cand of queued) {
      try {
        await pc.addIceCandidate(cand);
      } catch {
        /* stale candidate from a cancelled attempt */
      }
    }
  }, []);

  const stashEarlyIce = (senderId, cand) => {
    const map = earlyIceRef.current;
    const now = Date.now();
    for (const [k, v] of map) if (now - v.at > EARLY_ICE_TTL_MS) map.delete(k);
    const entry = map.get(senderId) || { at: now, list: [] };
    if (entry.list.length < 50) entry.list.push(cand);
    map.set(senderId, entry);
  };

  // ---------- outgoing ----------
  const startCall = useCallback(
    async (peerId, peerName, callType, options = {}) => {
      if (phaseRef.current !== 'idle') {
        if (options.embedded && callRef.current?.embedded) {
          cleanup(); // leftover random-match call: reset and carry on
        } else {
          showNotice('Finish your current call first.');
          return;
        }
      }
      if (!isConnected()) {
        showNotice('Not connected to the server yet. Try again in a moment.');
        return;
      }
      const info = { peerId, peerName, callType, direction: 'outgoing', embedded: Boolean(options.embedded) };
      begin(info, 'outgoing');
      try {
        const stream = await getMedia(callType);
        if (callRef.current !== info) {
          stream.getTracks().forEach((t) => t.stop());
          return; // cancelled while the permission prompt was open
        }
        localStreamRef.current = stream;
        setLocalStream(stream);

        const pc = createPeer(peerId);
        stream.getTracks().forEach((t) => pc.addTrack(t, stream));
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        if (callRef.current !== info) return;
        if (!sendSignal('OFFER', peerId, { sdp: offer.sdp, data: JSON.stringify({ callType }) })) {
          cleanup('Not connected to the server. Try again in a moment.');
          return;
        }

        ringTimerRef.current = setTimeout(() => {
          sendSignal('CALL_END', peerId);
          cleanup(info.embedded ? 'Could not connect.' : 'No answer');
        }, RING_TIMEOUT_MS);
      } catch (err) {
        if (callRef.current === info) cleanup(mediaErrorMessage(err));
      }
    },
    [begin, cleanup, createPeer, sendSignal, showNotice]
  );

  // ---------- incoming ----------
  const acceptCall = useCallback(async () => {
    const c = callRef.current;
    if (!c || phaseRef.current !== 'incoming') return;
    clearTimeout(ringTimerRef.current);
    setPhase('connecting'); // synchronous guard against double taps
    armConnectTimeout(c.peerId);
    try {
      const stream = await getMedia(c.callType);
      if (callRef.current?.peerId !== c.peerId) {
        stream.getTracks().forEach((t) => t.stop());
        return; // caller hung up while the permission prompt was open
      }
      localStreamRef.current = stream;
      setLocalStream(stream);

      const pc = createPeer(c.peerId);
      stream.getTracks().forEach((t) => pc.addTrack(t, stream));
      await pc.setRemoteDescription({ type: 'offer', sdp: pendingOfferRef.current });
      await flushIce();
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      if (!sendSignal('ANSWER', c.peerId, { sdp: answer.sdp })) {
        cleanup('Not connected to the server. Try again in a moment.');
      }
    } catch (err) {
      if (callRef.current) {
        sendSignal('CALL_REJECT', c.peerId);
        cleanup(mediaErrorMessage(err));
      }
    }
  }, [armConnectTimeout, cleanup, createPeer, flushIce, sendSignal, setPhase]);

  /** Returns true when the OFFER became the current call (and should be auto-accepted if `autoAccept`). */
  const onOffer = useCallback(
    (sig) => {
      let meta = {};
      try {
        meta = JSON.parse(sig.data || '{}');
      } catch {
        /* legacy payload */
      }
      const random = meta.random === true;
      const callType = String(meta.callType || (/m=video/.test(sig.sdp || '') ? 'VIDEO' : 'AUDIO')).toUpperCase();
      const senderKey = String(sig.senderId).toLowerCase();
      let autoAccept = random;

      if (random && !randomModeRef.current) {
        sendSignal('CALL_REJECT', sig.senderId); // not on the random page: never ring for a random pairing
        return { accepted: false };
      }

      // Both people pressed Call at the same moment. Lower id keeps calling, higher id yields and answers.
      const cur = callRef.current;
      if (phaseRef.current === 'outgoing' && cur && String(cur.peerId).toLowerCase() === senderKey && !random) {
        if (myUserId() && myUserId() < senderKey) return { accepted: false }; // I win: they will yield to my offer
        cleanup(); // I yield: drop my own attempt silently (no CALL_END) and take their offer
        autoAccept = true;
      }

      if (random && callRef.current?.embedded) cleanup(); // leftover state from the previous stranger

      if (phaseRef.current !== 'idle') {
        sendSignal('CALL_REJECT', sig.senderId); // busy
        return { accepted: false };
      }

      const info = { peerId: sig.senderId, peerName: 'Incoming call', callType, direction: 'incoming', embedded: random };
      pendingOfferRef.current = sig.sdp;
      const early = earlyIceRef.current.get(senderKey);
      earlyIceRef.current.delete(senderKey);
      pendingIceRef.current = early ? early.list : [];
      begin(info, 'incoming');

      if (!random) {
        api
          .get(`/api/users/${sig.senderId}`)
          .then(({ data }) => {
            if (callRef.current === info) {
              const named = { ...info, peerName: data.fullName || info.peerName };
              callRef.current = named;
              setCall(named);
            }
          })
          .catch(() => {});
      }

      if (!autoAccept) {
        ringTimerRef.current = setTimeout(() => {
          sendSignal('CALL_REJECT', sig.senderId);
          cleanup('Missed call');
        }, RING_TIMEOUT_MS);
      }
      return { accepted: true, autoAccept };
    },
    [begin, cleanup, sendSignal]
  );

  const rejectCall = useCallback(() => {
    const c = callRef.current;
    if (c) sendSignal('CALL_REJECT', c.peerId);
    cleanup();
  }, [cleanup, sendSignal]);

  // hangup({ silent: true }) skips the "Call ended" toast (used by random match Next/Stop).
  const hangup = useCallback(
    (opts) => {
      const c = callRef.current;
      const wasActive = phaseRef.current === 'active';
      if (c) sendSignal('CALL_END', c.peerId);
      cleanup(wasActive && opts?.silent !== true ? 'Call ended' : null);
    },
    [cleanup, sendSignal]
  );

  /** Reads refs (not render state), so it is safe to call right after a state change. */
  const endEmbeddedCall = useCallback(() => {
    if (callRef.current?.embedded) hangup({ silent: true });
  }, [hangup]);

  const setRandomMode = useCallback((on) => {
    randomModeRef.current = Boolean(on);
  }, []);

  // ---------- signaling dispatcher ----------
  const handleSignal = async (sig) => {
    if (!sig?.type || !sig.senderId) return;
    try {
      const c = callRef.current;
      const fromPeer = c && String(c.peerId).toLowerCase() === String(sig.senderId).toLowerCase();
      switch (sig.type) {
        case 'OFFER': {
          const res = onOffer(sig);
          if (res.accepted && res.autoAccept) acceptCall();
          break;
        }
        case 'ANSWER': {
          const pc = pcRef.current;
          if (!fromPeer || !pc || pc.signalingState !== 'have-local-offer') return;
          clearTimeout(ringTimerRef.current);
          await pc.setRemoteDescription({ type: 'answer', sdp: sig.sdp });
          if (phaseRef.current === 'outgoing') setPhase('connecting');
          armConnectTimeout(sig.senderId);
          await flushIce();
          break;
        }
        case 'ICE': {
          if (!sig.candidate) return;
          const cand = JSON.parse(sig.candidate);
          if (!fromPeer) {
            stashEarlyIce(String(sig.senderId).toLowerCase(), cand); // arrived before its OFFER
            return;
          }
          const pc = pcRef.current;
          if (pc?.remoteDescription) {
            try {
              await pc.addIceCandidate(cand);
            } catch {
              /* stale candidate */
            }
          } else {
            pendingIceRef.current.push(cand);
          }
          break;
        }
        case 'CALL_REJECT':
          if (fromPeer) cleanup(c.embedded ? null : 'Call declined');
          break;
        case 'CALL_END':
          if (fromPeer) cleanup(c.embedded ? null : phaseRef.current === 'incoming' ? 'Missed call' : 'Call ended');
          break;
        default:
          break;
      }
    } catch (err) {
      console.error('[WebRTC] signal error', err);
    }
  };

  const handlerRef = useRef(handleSignal);
  handlerRef.current = handleSignal;

  useEffect(() => subscribe('/user/queue/webrtc', (sig) => handlerRef.current(sig)), []);
  useEffect(() => () => cleanup(), [cleanup]);

  // ---------- in-call controls ----------
  const toggleMute = useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      localStreamRef.current?.getAudioTracks().forEach((t) => (t.enabled = !next));
      return next;
    });
  }, []);

  const toggleCamera = useCallback(() => {
    setCameraOff((prev) => {
      const next = !prev;
      localStreamRef.current?.getVideoTracks().forEach((t) => (t.enabled = !next));
      return next;
    });
  }, []);

  return {
    callState,
    call,
    localStream,
    remoteStream,
    muted,
    cameraOff,
    activeSince,
    notice,
    startCall,
    acceptCall,
    rejectCall,
    hangup,
    endEmbeddedCall,
    toggleMute,
    toggleCamera,
    setRandomMode,
  };
}
