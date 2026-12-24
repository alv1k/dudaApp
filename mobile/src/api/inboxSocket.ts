import { LocalStorage } from './storage';
import { getBaseUrl } from './client';
import { notifySessionExpired } from './sessionEvents';

let inboxWs: any = null;
const inboxListeners = new Set<(event: any) => void>();
let reconnectTimer: any = null;

export function connectInboxWebSocket() {
  if (inboxWs && (inboxWs.readyState === 0 || inboxWs.readyState === 1)) {
    return;
  }
  if (reconnectTimer) {
    clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }

  LocalStorage.getToken().then((token) => {
    if (!token) return;
    try {
      const baseUrl = getBaseUrl();
      const wsUrl = baseUrl.replace(/^http/, 'ws') + '/inbox/ws' + (token ? `?token=${encodeURIComponent(token)}` : '');
      const ws = new WebSocket(wsUrl);
      inboxWs = ws;

      ws.onmessage = (e: any) => {
        try {
          const payload = JSON.parse(e.data);
          inboxListeners.forEach((fn) => {
            try {
              fn(payload);
            } catch (err) {
              console.warn('inbox listener error:', err);
            }
          });
        } catch {}
      };

      ws.onclose = (e: any) => {
        inboxWs = null;
        if (e?.code === 1008) {
          notifySessionExpired();
          return;
        }
        reconnectTimer = setTimeout(connectInboxWebSocket, 4000);
      };

      ws.onerror = () => {
        try {
          ws.close();
        } catch {}
      };
    } catch {
      reconnectTimer = setTimeout(connectInboxWebSocket, 5000);
    }
  });
}

export function disconnectInboxWebSocket() {
  if (reconnectTimer) {
    clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }
  if (inboxWs) {
    try {
      inboxWs.onclose = null;
      inboxWs.onerror = null;
      inboxWs.close();
    } catch {}
    inboxWs = null;
  }
}

export function subscribeToInboxEvents(listener: (event: any) => void) {
  inboxListeners.add(listener);
  connectInboxWebSocket();
  return () => {
    inboxListeners.delete(listener);
  };
}
