import type { Alert } from '@/api/operations';
export const date = (value: string) =>
  new Date(value).toLocaleDateString('en-GB', {
    timeZone: 'UTC',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
// Truncate so a customer just below the limit never appears to have reached it.
const percent = new Intl.NumberFormat('en', {
  maximumFractionDigits: 1,
  style: 'percent',
});
export const describe = (a: Alert) =>
  a.kind === 'quota'
    ? `${percent.format(Math.floor((1000 * a.used!) / a.limit!) / 1000)} · ${a.service} · ${a.name} · ${a.used?.toLocaleString('en')} / ${a.limit?.toLocaleString('en')} used`
    : a.kind === 'sync'
      ? 'SPHERE sync needs attention'
      : 'Auto-renewal off · Ends ' + date(a.date!);
export const destination = (a: Alert) =>
  (a.kind === 'sync' ? '/services/' : '/contracts/') + encodeURIComponent(a.target);
