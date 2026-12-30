import { createContext, useContext, useEffect, useState } from 'react';
import useAuth from './useAuth';
import { useOrganization } from './useOrganization';
import { workspaceRoute, workspaceUrl } from '@/lib/navigation';
import { decodeVisits, recentKey } from '@/lib/workspace';
import type { Shortcut } from '@/api/users/favorites';
export type { Shortcut } from '@/api/users/favorites';

export const FavoritesContext = createContext<{
  favorites: Shortcut[];
  toggle: (item: Shortcut) => Promise<boolean>;
  busy: boolean;
  error: string;
  retry: () => void;
} | null>(null);

export function useShortcuts() {
  const profile = useContext(FavoritesContext);
  const { user } = useAuth();
  const { currentOrganization, organizations } = useOrganization();
  const id = currentOrganization?.id;
  const [, update] = useState(0);
  useEffect(() => {
    const refresh = () => update(n => n + 1);
    window.addEventListener('space:visits', refresh);
    return () => window.removeEventListener('space:visits', refresh);
  }, []);
  if (!profile) throw new Error('Missing favorites provider');
  let recent: Shortcut[] = [];
  try {
    if (id)
      recent = decodeVisits(sessionStorage.getItem(recentKey(user.username, id))).map(v => ({
        label: v.id,
        type: v.type === 'contract' ? 'Contract' : 'Service',
        path: workspaceUrl(id, '/' + v.type + 's/' + encodeURIComponent(v.id)),
      }));
  } catch {
    /* Session storage is optional. */
  }
  const favorites = profile.favorites.filter(s =>
    organizations.some(o => o.id === workspaceRoute(s.path.split('?')[0]).orgId)
  );
  return { ...profile, favorites, recent };
}
