import { LocalStorage } from './storage';
import { getBaseUrl } from './client';
import { notifySessionExpired } from './sessionEvents';

let inboxWs: any = null;
const inboxListeners = new Set<(event: any) => void>();
let reconnectTimer: any = null;
let wsReconnectAttempts = 0;

async function handleWsReconnect(token: string) {
  if (wsReconnectAttempts >= 3) {
    let timer: any = null;
    try {
      const controller = new AbortController();
      timer = setTimeout(() => controller.abort(), 8000);
      const res = await fetch(`${getBaseUrl()}/auth/me`, {
        headers: { Authorization: `Bearer ${token}` },
        signal: controller.signal,
      });
      if (res.status === 401) {
        await notifySessionExpired();
        return;
      }
    } catch {
    } finally {
      if (timer) clearTimeout(timer);
    }
  }
  reconnectTimer = setTimeout(connectInboxWebSocket, wsReconnectAttempts >= 3 ? 10000 : 4000);
}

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

      ws.onopen = () => {
        wsReconnectAttempts = 0;
      };

      ws.onclose = (e: any) => {
        inboxWs = null;
        if (e?.code === 1008) {
          notifySessionExpired();
          return;
        }
        wsReconnectAttempts += 1;
        handleWsReconnect(token);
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
