type CleanupFn = () => Promise<void>;

const uiListeners = new Set<() => void>();
let cleanupFn: CleanupFn | null = null;
let handling = false;
let expired = false;

export function registerSessionExpiredCleanup(fn: CleanupFn): void {
  cleanupFn = fn;
}

export async function notifySessionExpired(): Promise<boolean> {
  if (expired || handling) return false;
  handling = true;
  expired = true;
  try {
    if (cleanupFn) {
      await cleanupFn();
    }
  } catch (e) {
    console.warn('Session expiry cleanup error:', e);
  } finally {
    handling = false;
  }
  uiListeners.forEach((fn) => {
    try {
      fn();
    } catch {}
  });
  return true;
}

export function resetSessionExpired(): void {
  expired = false;
  handling = false;
}

export function subscribeSessionExpired(fn: () => void): () => void {
  uiListeners.add(fn);
  return () => uiListeners.delete(fn);
}
