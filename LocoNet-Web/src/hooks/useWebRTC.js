import { useCallback, useEffect, useRef, useState } from 'react';
import api from '../services/api';
import { isConnected, publish, subscribe, useStompClient } from './useStompClient';

/**
 * 1-on-1 audio/video calls.
 *   SEND      /app/webrtc.signal   WebRTCSignalDTO { type, receiverId, sdp?, candidate?, data? }
 *   SUBSCRIBE /user/queue/webrtc   WebRTCSignalDTO (senderId stamped by the server)
 * type: OFFER | ANSWER | ICE | CALL_REJECT | CALL_END
 * OFFER.data carries JSON { callType: 'AUDIO' | 'VIDEO' }; ICE.candidate is a JSON string.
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
  const [call, setCall] = useState(null); // { peerId, peerName, callType, direction }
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
  const pendingIceRef = useRef([]);
  const ringTimerRef = useRef(null);
  const noticeTimerRef = useRef(null);
  const loggedRef = useRef(false);
  const autoAnswerRef = useRef(null); // random match: peer id whose OFFER is accepted automatically

  const setPhase = useCallback((p) => {
    phaseRef.current = p;
    setCallState(p);
  }, []);

  const showNotice = useCallback((text) => {
    clearTimeout(noticeTimerRef.current);
    setNotice(text);
    noticeTimerRef.current = setTimeout(() => setNotice(''), 3000);
  }, []);

  const sendSignal = useCallback(
    (type, receiverId, extra = {}) => publish('/app/webrtc.signal', { type, receiverId, ...extra }),
    []
  );

  const cleanup = useCallback(
    (noticeText) => {
      clearTimeout(ringTimerRef.current);
      const pc = pcRef.current;
      if (pc) {
        pc.onicecandidate = null;
        pc.ontrack = null;
        pc.onconnectionstatechange = null;
        pc.close();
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

  // Both sides log once the call connects, so the backend's call history (which unlocks
  // video for this pair) is recorded no matter which direction it checks.
  const logCall = useCallback(() => {
    const c = callRef.current;
    if (!c || c.embedded || loggedRef.current) return; // random-match calls never unlock call permissions
    loggedRef.current = true;
    api.post('/api/users/calls/log', { receiverId: c.peerId, callType: c.callType }).catch(() => {});
  }, []);

  const createPeer = useCallback(
    (peerId) => {
      const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });
      pcRef.current = pc;

      pc.onicecandidate = (e) => {
        if (e.candidate) {
          sendSignal('ICE', peerId, { candidate: JSON.stringify(e.candidate.toJSON()) });
        }
      };

      pc.ontrack = (e) => {
        if (!remoteStreamRef.current) remoteStreamRef.current = new MediaStream();
        remoteStreamRef.current.addTrack(e.track);
        setRemoteStream(remoteStreamRef.current);
      };

      pc.onconnectionstatechange = () => {
        if (pcRef.current !== pc) return;
        if (pc.connectionState === 'connected') {
          if (phaseRef.current !== 'active') {
            setPhase('active');
            setActiveSince(Date.now());
            logCall();
          }
        } else if (pc.connectionState === 'failed') {
          sendSignal('CALL_END', peerId);
          cleanup('Connection failed');
        }
      };
      return pc;
    },
    [cleanup, logCall, sendSignal, setPhase]
  );

  const flushIce = useCallback(async () => {
    const pc = pcRef.current;
    if (!pc || !pc.remoteDescription) return;
    const queued = pendingIceRef.current;
    pendingIceRef.current = [];
    for (const cand of queued) {
      try {
        await pc.addIceCandidate(cand);
      } catch {
        /* stale candidate */
      }
    }
  }, []);

  // ---------- outgoing ----------
  const startCall = useCallback(
    async (peerId, peerName, callType, options = {}) => {
      if (phaseRef.current !== 'idle') return;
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
        sendSignal('OFFER', peerId, { sdp: offer.sdp, data: JSON.stringify({ callType }) });

        ringTimerRef.current = setTimeout(() => {
          sendSignal('CALL_END', peerId);
          cleanup('No answer');
        }, RING_TIMEOUT_MS);
      } catch (err) {
        cleanup(mediaErrorMessage(err));
      }
    },
    [begin, cleanup, createPeer, sendSignal, showNotice]
  );

  // ---------- incoming ----------
  const onOffer = useCallback(
    (sig) => {
      if (phaseRef.current !== 'idle') {
        sendSignal('CALL_REJECT', sig.senderId); // busy
        return;
      }
      let meta = {};
      try {
        meta = JSON.parse(sig.data || '{}');
      } catch {
        /* legacy payload */
      }
      const callType = String(
        meta.callType || (/m=video/.test(sig.sdp || '') ? 'VIDEO' : 'AUDIO')
      ).toUpperCase();

      const info = {
        peerId: sig.senderId,
        peerName: 'Incoming call',
        callType,
        direction: 'incoming',
        embedded: autoAnswerRef.current === sig.senderId,
      };
      pendingOfferRef.current = sig.sdp;
      pendingIceRef.current = [];
      begin(info, 'incoming');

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

      ringTimerRef.current = setTimeout(() => {
        sendSignal('CALL_REJECT', sig.senderId);
        cleanup('Missed call');
      }, RING_TIMEOUT_MS);
    },
    [begin, cleanup, sendSignal]
  );

  const acceptCall = useCallback(async () => {
    const c = callRef.current;
    if (!c || phaseRef.current !== 'incoming') return;
    clearTimeout(ringTimerRef.current);
    setPhase('connecting');
    try {
      const stream = await getMedia(c.callType);
      if (!callRef.current) {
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
      sendSignal('ANSWER', c.peerId, { sdp: answer.sdp });
    } catch (err) {
      sendSignal('CALL_REJECT', c.peerId);
      cleanup(mediaErrorMessage(err));
    }
  }, [cleanup, createPeer, flushIce, sendSignal, setPhase]);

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

  // Random match: auto-accept the OFFER from the paired stranger (no ring screen).
  const allowAutoAnswer = useCallback((peerId) => {
    autoAnswerRef.current = peerId;
  }, []);
  const clearAutoAnswer = useCallback(() => {
    autoAnswerRef.current = null;
  }, []);

  // ---------- signaling dispatcher ----------
  const handleSignal = async (sig) => {
    if (!sig?.type || !sig.senderId) return;
    try {
      const c = callRef.current;
      switch (sig.type) {
        case 'OFFER':
          onOffer(sig);
          if (
            autoAnswerRef.current &&
            autoAnswerRef.current === sig.senderId &&
            callRef.current?.peerId === sig.senderId &&
            phaseRef.current === 'incoming'
          ) {
            acceptCall();
          }
          break;
        case 'ANSWER': {
          const pc = pcRef.current;
          if (!c || c.peerId !== sig.senderId || !pc) return;
          clearTimeout(ringTimerRef.current);
          await pc.setRemoteDescription({ type: 'answer', sdp: sig.sdp });
          if (phaseRef.current === 'outgoing') setPhase('connecting');
          await flushIce();
          break;
        }
        case 'ICE': {
          if (!c || c.peerId !== sig.senderId || !sig.candidate) return;
          const cand = JSON.parse(sig.candidate);
          const pc = pcRef.current;
          if (pc?.remoteDescription) await pc.addIceCandidate(cand);
          else pendingIceRef.current.push(cand);
          break;
        }
        case 'CALL_REJECT':
          if (c && c.peerId === sig.senderId) cleanup('Call declined');
          break;
        case 'CALL_END':
          if (c && c.peerId === sig.senderId) {
            cleanup(phaseRef.current === 'incoming' ? 'Missed call' : 'Call ended');
          }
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
    toggleMute,
    toggleCamera,
    allowAutoAnswer,
    clearAutoAnswer,
  };
}
