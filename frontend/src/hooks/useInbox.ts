import { createContext, useContext, useState, useEffect, useRef } from 'react';
import { inbox, acknowledge, type Notice } from '@/api/operations';

type State = {
  scope: string;
  items?: Notice[];
  error?: boolean;
  pending?: boolean;
  writeError?: boolean;
};
export function useInboxState(id: string | undefined, key: string, username: string) {
  const scope = JSON.stringify([id, username]);
  const [state, set] = useState<State>({ scope });
  const current = state.scope === scope ? state : { scope };
  const reload = useRef(() => {});
  useEffect(() => {
    const controller = new AbortController();
    let running = false;
    async function check() {
      if (!id || running || document.hidden) return;
      if (!navigator.onLine) {
        set(s => ({ ...s, error: true }));
        return;
      }
      running = true;
      set(s => ({ ...(s.scope === scope ? s : { scope }), pending: true }));
      try {
        const items = await inbox(id, key, controller.signal);
        if (!controller.signal.aborted)
          set(s => {
            const read = new Set(
              s.scope === scope ? s.items?.filter(n => n.read).map(n => n.id) : []
            );
            return {
              ...s,
              scope,
              items: items.map(n => (read.has(n.id) ? { ...n, read: true } : n)),
              error: false,
              pending: false,
            };
          });
      } catch {
        if (!controller.signal.aborted) set(s => ({ ...s, error: true, pending: false }));
      } finally {
        running = false;
      }
    }
    reload.current = check;
    void check();
    const timer = setInterval(check, 60000);
    window.addEventListener('online', check);
    window.addEventListener('offline', check);
    document.addEventListener('visibilitychange', check);
    return () => {
      controller.abort();
      clearInterval(timer);
      window.removeEventListener('online', check);
      window.removeEventListener('offline', check);
      document.removeEventListener('visibilitychange', check);
    };
  }, [scope, id, key]);
  const unread = current.items?.filter(n => !n.read) ?? [];
  async function mark(items = unread) {
    if (!id) return;
    const ids = items.filter(n => !n.read).map(n => n.id);
    try {
      for (let i = 0; i < ids.length; i += 500) await acknowledge(id, key, ids.slice(i, i + 500));
      set(s =>
        s.scope !== scope
          ? s
          : {
              ...s,
              writeError: false,
              items: s.items?.map(n => (ids.includes(n.id) ? { ...n, read: true } : n)),
            }
      );
    } catch {
      set(s => (s.scope !== scope ? s : { ...s, writeError: true }));
    }
  }
  return { ...current, mark, unread, refresh: () => reload.current() };
}
export const InboxContext = createContext<ReturnType<typeof useInboxState> | null>(null);
export const useInbox = () => useContext(InboxContext)!;
