import type { Organization } from '../types/Organization';
import type { RetrievedService } from '../types/Services';

export function canManage(user: { username: string; role: string }, org: Organization) {
  return (
    user.role === 'ADMIN' ||
    user.username === org.owner ||
    org.members.some(
      member => member.username === user.username && ['MANAGER', 'ADMIN'].includes(member.role)
    )
  );
}

export function serviceSummary(services: RetrievedService[]) {
  return {
    versions: services.reduce(
      (n, service) => n + Object.keys(service.activePricings ?? {}).length,
      0
    ),
    attention: services.filter(
      s => s.source === 'sphere' && ['blocked', 'degraded'].includes(s.sphere?.status ?? '')
    ),
  };
}

export type Visit = { type: 'service' | 'contract'; id: string };
export function recentKey(username: string, organization: string) {
  return 'space:recent:' + JSON.stringify([username, organization]);
}

export function decodeVisits(value: string | null): Visit[] {
  try {
    const list = JSON.parse(value ?? '[]');
    if (!Array.isArray(list)) return [];
    return list
      .filter(
        item =>
          item &&
          ['service', 'contract'].includes(item.type) &&
          typeof item.id === 'string' &&
          item.id.length > 0
      )
      .slice(0, 5);
  } catch {
    return [];
  }
}

export function prependVisit(list: Visit[], item: Visit) {
  return [item, ...list.filter(i => i.id !== item.id || i.type !== item.type)].slice(0, 5);
}

export function remember(username: string, organization: string, item: Visit) {
  const key = recentKey(username, organization);
  try {
    const visits = prependVisit(decodeVisits(sessionStorage.getItem(key)), item);
    sessionStorage.setItem(key, JSON.stringify(visits));
    window.dispatchEvent(new Event('space:visits'));
  } catch {
    /* Optional history may be unavailable in private browsing. */
  }
}
// The server migrates subscriptions to the newest remaining active pricing.
type Candidate = { version: string; createdAt: string | Date; plans?: object; addOns?: object };
export function archiveFallback(versions: Candidate[], removed: string) {
  const remaining = versions.filter(p => p.version !== removed);
  if (!remaining.length)
    throw new Error(
      'Keep at least one active pricing version. Add a version before archiving this one.'
    );
  const latest = remaining.reduce((max, p) =>
    new Date(p.createdAt) > new Date(max.createdAt) ? p : max
  );
  const plan = Object.keys(latest.plans ?? {})[0];
  if (plan) return { subscriptionPlan: plan };
  const addon = Object.keys(latest.addOns ?? {})[0];
  if (addon) return { subscriptionAddOns: { [addon]: 1 } };
  throw new Error('No subscription plan or add-on is available on the destination version.');
}
