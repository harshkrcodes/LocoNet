import { useEffect, useState } from 'react';
import { Client } from '@stomp/stompjs';
import { TOKEN_KEY } from '../services/api';

/**
 * One shared STOMP connection for the whole app (plain WebSocket — the backend's /ws
 * endpoint has no SockJS). The JWT goes in the STOMP CONNECT "Authorization" header,
 * which is exactly what StompAuthChannelInterceptor reads.
 *
 * Subscriptions registered via subscribe() survive reconnects: they are re-attached
 * automatically every time the socket comes back.
 */

const WS_URL = import.meta.env.VITE_WS_URL || 'ws://localhost:8080/ws';

let client = null;
let status = 'disconnected'; // disconnected | connecting | connected | reconnecting | error
let users = 0;
let teardownTimer = null;
let seq = 0;
const statusListeners = new Set();
const subs = new Map(); // id -> { id, destination, callback, handle }

function setStatus(next) {
  status = next;
  statusListeners.forEach((fn) => fn(next));
}

function parseBody(body) {
  try {
    return JSON.parse(body);
  } catch {
    return body; // e.g. plain-string error messages from @SendToUser("/queue/errors")
  }
}

function attach(entry) {
  if (!client?.connected || entry.handle) return;
  entry.handle = client.subscribe(entry.destination, (msg) =>
    entry.callback(parseBody(msg.body), msg)
  );
}

function ensureClient() {
  if (client) return client;
  client = new Client({
    brokerURL: WS_URL,
    reconnectDelay: 5000,
    heartbeatIncoming: 10000,
    heartbeatOutgoing: 10000,
    // Re-read the token on every (re)connect attempt
    beforeConnect: (c) => {
      c.connectHeaders = { Authorization: `Bearer ${localStorage.getItem(TOKEN_KEY) || ''}` };
      setStatus(status === 'disconnected' ? 'connecting' : 'reconnecting');
    },
    onConnect: () => {
      setStatus('connected');
      subs.forEach((entry) => {
        entry.handle = null;
        attach(entry);
      });
    },
    onWebSocketClose: () => setStatus(client?.active ? 'reconnecting' : 'disconnected'),
    onStompError: (frame) => {
      console.error('[STOMP] error:', frame.headers?.message, frame.body);
      setStatus('error');
    },
  });
  return client;
}

/** Subscribe to a destination. Returns an unsubscribe function. */
export function subscribe(destination, callback) {
  const entry = { id: ++seq, destination, callback, handle: null };
  subs.set(entry.id, entry);
  attach(entry); // no-op until connected; onConnect attaches pending entries
  return () => {
    subs.delete(entry.id);
    try {
      entry.handle?.unsubscribe();
    } catch {
      /* socket already closed */
    }
  };
}

/** Publish a JSON body. Returns false if the socket is not connected. */
export function publish(destination, body) {
  if (!client?.connected) return false;
  client.publish({
    destination,
    body: typeof body === 'string' ? body : JSON.stringify(body),
    headers: { 'content-type': 'application/json' },
  });
  return true;
}

export const isConnected = () => Boolean(client?.connected);

/** Turn whatever /user/queue/errors delivers (string or ChatErrorDTO) into text. */
export function errorText(payload) {
  if (!payload) return 'Request rejected.';
  if (typeof payload === 'string') return payload;
  return payload.message || 'Request rejected.';
}

/**
 * Mount this in any component that needs realtime. The connection is opened by the
 * first consumer and closed shortly after the last one unmounts (e.g. on logout).
 */
export function useStompClient() {
  const [current, setCurrent] = useState(status);

  useEffect(() => {
    clearTimeout(teardownTimer);
    users += 1;
    const c = ensureClient();
    if (!c.active) c.activate();
    statusListeners.add(setCurrent);
    setCurrent(status);

    return () => {
      statusListeners.delete(setCurrent);
      users -= 1;
      if (users === 0) {
        teardownTimer = setTimeout(() => {
          if (users === 0 && client) client.deactivate();
        }, 1500);
      }
    };
  }, []);

  return { status: current, connected: current === 'connected', subscribe, publish, isConnected };
}
