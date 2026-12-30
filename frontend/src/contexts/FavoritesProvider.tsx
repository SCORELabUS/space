import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { isAxiosError } from 'axios';
import { profileFavorites, type Shortcut } from '@/api/users/favorites';
import { FavoritesContext } from '@/hooks/useShortcuts';
import { useOrganization } from '@/hooks/useOrganization';
import useAuth from '@/hooks/useAuth';
import { workspaceRoute, signInTarget } from '@/lib/navigation';

function legacy(key: string) {
  try {
    const items = JSON.parse(localStorage.getItem(key) ?? '[]');
    if (Array.isArray(items))
      return items.filter((s): s is Shortcut => {
        if (
          typeof s?.path !== 'string' ||
          typeof s.label !== 'string' ||
          !['Organization', 'Services', 'Contracts', 'Saved view'].includes(s.type)
        )
          return false;
        const pathname = s.path.split('?')[0];
        return !!workspaceRoute(pathname).orgId && signInTarget({ pathname }) === pathname;
      });
  } catch {
    /* No readable browser copy. */
  }
  return [];
}

export default function FavoritesProvider({ children }: { children: ReactNode }) {
  const {
    user: { username, apiKey },
  } = useAuth();
  const { organizations, isLoading } = useOrganization();
  const [favorites, setFavorites] = useState<Shortcut[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(true);
  const [retryCount, retry] = useState(0);
  const writing = useRef(false);
  const read = useRef<AbortController | null>(null);
  const refresh = useCallback(async () => {
    if (isLoading || writing.current) return;
    read.current?.abort();
    const controller = new AbortController();
    read.current = controller;
    const { signal } = controller;
    const key = 'space:bookmarks:' + username;
    try {
      let items = await profileFavorites(apiKey, undefined, signal);
      if (signal.aborted) return;
      setFavorites(items);
      const pending = legacy(key);
      for (const item of [...pending].reverse()) {
        if (signal.aborted) return;
        const id = workspaceRoute(item.path.split('?')[0]).orgId;
        if (!organizations.some(org => org.id === id)) continue;
        if (!items.some(saved => saved.path === item.path)) {
          items = await profileFavorites(apiKey, { operation: 'add', favorite: item }, signal);
        }
        if (signal.aborted) return;
        setFavorites(items);
        const remaining = legacy(key).filter(s => s.path !== item.path);
        if (remaining.length) localStorage.setItem(key, JSON.stringify(remaining));
        else localStorage.removeItem(key);
      }
      if (!signal.aborted) {
        setFavorites(items);
        setError('');
      }
    } catch {
      if (!signal.aborted) setError('Favorites could not sync. Try again.');
    } finally {
      if (!signal.aborted) setBusy(false);
    }
  }, [username, apiKey, isLoading, organizations]);

  useEffect(() => {
    void refresh();
    const refreshVisible = () => {
      if (!document.hidden) void refresh();
    };
    window.addEventListener('focus', refreshVisible);
    document.addEventListener('visibilitychange', refreshVisible);
    const timer = setInterval(refreshVisible, 30000);
    return () => {
      read.current?.abort();
      clearInterval(timer);
      window.removeEventListener('focus', refreshVisible);
      document.removeEventListener('visibilitychange', refreshVisible);
    };
  }, [refresh, retryCount]);

  async function toggle(item: Shortcut) {
    if (busy || writing.current) return false;
    writing.current = true;
    read.current?.abort();
    setBusy(true);
    try {
      const operation = favorites.some(s => s.path === item.path) ? 'remove' : 'add';
      setFavorites(await profileFavorites(apiKey, { operation, favorite: item }));
      setError('');
      return true;
    } catch (e) {
      setError(
        isAxiosError(e) && e.response?.status === 409
          ? 'Remove a favorite before adding another.'
          : 'Could not update favorites. Try again.'
      );
      return false;
    } finally {
      writing.current = false;
      setBusy(false);
    }
  }
  return (
    <FavoritesContext.Provider
      value={{ favorites, toggle, busy, error, retry: () => retry(n => n + 1) }}
    >
      {children}
    </FavoritesContext.Provider>
  );
}
