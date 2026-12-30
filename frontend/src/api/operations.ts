import axios from '@/lib/axios';
export type Alert = {
  kind: 'sync' | 'quota' | 'expiry';
  target: string;
  date?: string;
  service?: string;
  name?: string;
  used?: number;
  limit?: number;
};
export type ActivityReport = {
  alerts: Alert[];
  audit: { _id: string; actor: string; action: string; resource: string; at: string }[];
  features: { feature: string; allowed: number; denied: number }[];
  days: { date: string; allowed: number; denied: number }[];
};
export const operations = (id: string, key: string, signal: AbortSignal, quotas = false) =>
  axios
    .get<ActivityReport>('/organizations/' + encodeURIComponent(id) + '/operations', {
      headers: { 'x-api-key': key },
      params: { quotas },
      signal,
      timeout: 20000,
    })
    .then(r => r.data);
export interface Snapshot {
  version: string;
  plan?: string;
  decisions: { feature: string; allowed: boolean; reason: string; exceeded: string[] }[];
  limits: {
    name: string;
    limit: number | null;
    used: number;
    requested: number;
    projected: number;
  }[];
}
export interface Scenario {
  service: string;
  version?: string;
  plan?: string;
  server?: boolean;
  addOns?: Record<string, number>;
  consumption?: Record<string, number>;
}
export type Outcome = {
  current: Snapshot;
  proposed: Snapshot | null;
  status: string;
  lost: string[];
  gained: string[];
};
export const contractUrl = (org: string, customer: string) =>
  '/organizations/' + encodeURIComponent(org) + '/contracts/' + encodeURIComponent(customer);
export const simulate = (
  id: string,
  key: string,
  customer: string,
  body: Scenario,
  signal?: AbortSignal
) =>
  axios
    .post<Outcome>(contractUrl(id, customer) + '/simulation', body, {
      headers: { 'x-api-key': key },
      timeout: 15000,
      signal,
    })
    .then(r => r.data);
export type Notice = Alert & { id: string; detectedAt: string; read: boolean };
const inboxPath = (id: string) => '/organizations/' + encodeURIComponent(id) + '/notifications';
export const inbox = (id: string, key: string, signal: AbortSignal) =>
  axios
    .get<Notice[]>(inboxPath(id), { headers: { 'x-api-key': key }, signal, timeout: 20000 })
    .then(r => r.data);
export const acknowledge = (id: string, key: string, ids: string[]) =>
  axios.patch(inboxPath(id), { ids }, { headers: { 'x-api-key': key }, timeout: 15000 });
