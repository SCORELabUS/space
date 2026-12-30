export const destinations = [
  { label: 'Overview', path: '/', group: 'Workspace' },
  { label: 'Contracts', path: '/contracts/dashboard', group: 'Workspace' },
  { label: 'Services', path: '/services', group: 'Workspace' },
  { label: 'Playground', path: '/playground', group: 'Workspace' },
  { label: 'Activity', path: '/activity', group: 'Organization' },
  { label: 'Members', path: '/members', group: 'Organization' },
  { label: 'API keys', path: '/api-keys', group: 'Organization' },
  { label: 'Settings', path: '/organization-settings', group: 'Organization' },
  { label: 'Organizations', path: '/organizations', group: 'Administration' },
  { label: 'Users', path: '/users', group: 'Administration' },
  { label: 'Monitoring', path: '/instance-monitoring', group: 'Administration' },
  { label: 'Profile settings', path: '/settings', group: 'Account' },
] as const;

export function navigationFor(role: string) {
  return destinations.filter(
    item => item.group !== 'Administration' || role.trim().toUpperCase() === 'ADMIN'
  );
}
export function currentDestination(pathname: string) {
  pathname = workspaceRoute(pathname).path;
  return (
    destinations.find(
      item =>
        item.path === pathname ||
        (item.path !== '/' && pathname.startsWith(item.path.split('/dashboard')[0] + '/'))
    ) ?? destinations[0]
  );
}
export function backToList(fallback: string, from: unknown) {
  return typeof from === 'string' && (from === fallback || from.startsWith(fallback + '?'))
    ? from
    : fallback;
}
/** Preserve deep links across local sign-in. Only restore destinations handled by this router. */
export function signInTarget(from?: { pathname?: string; search?: string }) {
  const path = from?.pathname;
  if (
    typeof path !== 'string' ||
    !path.startsWith('/') ||
    /(?:^|\/)(?:\.|%2e){1,2}(?:\/|$)/i.test(path) ||
    /[?#\s]/.test(path) ||
    path.includes('\\') ||
    (!(workspaceRoute(path).orgId && isWorkspace(workspaceRoute(path).path)) &&
      !destinations.some(item => item.path === path) &&
      !/^\/(contracts|services)\/[^/]+$/.test(path))
  )
    return '/';
  return (
    path + (typeof from?.search === 'string' && from.search.startsWith('?') ? from.search : '')
  );
}
const scoped = /^\/organizations\/([a-zA-Z0-9_-]+)(\/.*)?$/;
export function workspaceRoute(pathname: string) {
  const match = pathname.match(scoped);
  return { orgId: match?.[1], path: match ? match[2] || '/' : pathname };
}
export function isWorkspace(path: string) {
  return /^\/(?:services(?:\/[^/]+)?|contracts\/[^/]+|playground|activity|members|api-keys|organization-settings)?$/.test(
    path
  );
}
export function workspaceUrl(id: string | undefined, path: string) {
  if (!id || !isWorkspace(path.split(/[?#]/)[0])) return path;
  return '/organizations/' + encodeURIComponent(id) + (path === '/' ? '' : path);
}

export function switchPath(pathname: string, query: string) {
  const { path } = workspaceRoute(pathname);
  if (!isWorkspace(path)) return '/';
  const list = currentDestination(path).path;
  if (list === '/contracts/dashboard' && new URLSearchParams(query).get('view') === 'analysis')
    return list + '?view=analysis';
  return list;
}

export function detailName(path: string) {
  if (!/^\/(services|contracts)\/[^/]+$/.test(path) || path === '/contracts/dashboard') return '';
  try {
    return decodeURIComponent(path.split('/')[2]);
  } catch {
    return '';
  }
}
