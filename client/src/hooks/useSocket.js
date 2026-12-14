import { useEffect, useState } from 'react';
import { io } from 'socket.io-client';
import { tokenStore } from '../api/client';

// One shared connection for the whole app, created lazily after login.
let socket = null;

export function getSocket() {
  if (!socket) {
    socket = io(import.meta.env.VITE_API_URL || undefined, {
      auth: (cb) => cb({ token: tokenStore.get() }),
      reconnectionDelayMax: 5000,
    });
  }
  return socket;
}

export function disconnectSocket() {
  socket?.disconnect();
  socket = null;
}

/** Live connection status for the "Live" indicator. */
export function useConnectionStatus() {
  const s = getSocket();
  const [connected, setConnected] = useState(s.connected);
  useEffect(() => {
    const on = () => setConnected(true);
    const off = () => setConnected(false);
    s.on('connect', on);
    s.on('disconnect', off);
    return () => {
      s.off('connect', on);
      s.off('disconnect', off);
    };
  }, [s]);
  return connected;
}

/**
 * Subscribes to an event while `enabled`, and runs `onConnect` on every (re)connect.
 * Rooms are forgotten when a socket reconnects, so onConnect is where we re-join
 * and re-fetch anything we may have missed while offline.
 */
export function useSocketEvent(event, handler, { onConnect, enabled = true, deps = [] } = {}) {
  useEffect(() => {
    if (!enabled) return;
    const s = getSocket();
    s.on(event, handler);
    if (onConnect) {
      s.on('connect', onConnect);
      if (s.connected) onConnect();
    }
    return () => {
      s.off(event, handler);
      if (onConnect) s.off('connect', onConnect);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [event, enabled, ...deps]);
}
