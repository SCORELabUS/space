import { useEffect, useLayoutEffect, useState, useRef } from 'react';
import { useLocation, useNavigate, useNavigationType } from 'react-router';
import { useOrganization } from './useOrganization';
import { workspaceRoute, workspaceUrl, isWorkspace } from '@/lib/navigation';

const offsets = new Map<string, number>();
export function useWorkspaceRoute() {
  const location = useLocation();
  const { pathname, search, state } = location;
  const navigate = useNavigate();
  const { currentOrganization, organizations, setCurrentOrganization, isLoading } =
    useOrganization();
  const { orgId, path } = workspaceRoute(pathname);
  const invalid =
    pathname.startsWith('/organizations/') && pathname !== '/organizations/' && !orgId;
  const id = currentOrganization?.id;
  const target = orgId && organizations.find(o => o.id === orgId);
  const mismatch = !!orgId && orgId !== id;
  const legacy = !orgId && !!id && isWorkspace(path);
  useEffect(() => {
    if (isLoading) return;
    if (mismatch && target) setCurrentOrganization(target);
    else if (legacy) navigate(workspaceUrl(id, path) + search, { replace: true, state });
  }, [
    mismatch,
    target,
    legacy,
    id,
    path,
    search,
    state,
    isLoading,
    navigate,
    setCurrentOrganization,
  ]);
  return {
    path,
    pending: isLoading || legacy || (mismatch && !!target),
    inaccessible: invalid || (mismatch && !target),
  };
}

// Restore only a return to the same list, after its async rows have rendered.
export function useListScroll(username: string) {
  const { pathname, search, state, key } = useLocation();
  const type = useNavigationType();
  const previous = useRef('');
  const [initial] = useState(() => window.history.scrollRestoration);
  useEffect(() => {
    window.history.scrollRestoration = 'manual';
    return () => {
      window.history.scrollRestoration = initial;
      offsets.clear();
    };
  }, [initial, username]);
  useLayoutEffect(() => {
    const address = username + ':' + pathname + search;
    const y = type === 'POP' || state?.restore ? (offsets.get(address) ?? 0) : 0;
    let lastScroll = 0;
    const remember = () => {
      lastScroll = window.scrollY;
    };
    window.addEventListener('scroll', remember, { passive: true });
    const main = document.getElementById('workspace')!;
    if (previous.current !== pathname) main.focus({ preventScroll: true });
    previous.current = pathname;
    const observer = new ResizeObserver(restore);
    function restore() {
      window.scrollTo({ top: y, behavior: 'instant' });
      remember();
      if (window.scrollY >= y - 1) observer.disconnect();
    }
    observer.observe(main);
    restore();
    const stop = () => observer.disconnect();
    const timer = setTimeout(stop, 8000);
    window.addEventListener('wheel', stop, { passive: true });
    window.addEventListener('touchstart', stop, { passive: true });
    return () => {
      stop();
      clearTimeout(timer);
      window.removeEventListener('wheel', stop);
      window.removeEventListener('touchstart', stop);
      window.removeEventListener('scroll', remember);
      offsets.delete(address);
      offsets.set(address, lastScroll);
      if (offsets.size > 80) offsets.delete(offsets.keys().next().value!);
    };
  }, [pathname, search, key, type, state, username]);
}
