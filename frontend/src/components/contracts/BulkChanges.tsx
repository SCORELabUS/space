import { useDraftGuard } from '@/hooks/useDraftGuard';
import { useEffect, useRef, useState } from 'react';
import { isAxiosError } from 'axios';
import axios from '@/lib/axios';
import { contractUrl, simulate } from '@/api/operations';
import { getContracts } from '@/api/contracts/contractsApi';
import { getPricingsFromService } from '@/api/services/servicesApi';
import { contractId, subscriptions, type ContractFilters } from '@/lib/contracts';
import { proposedChange, exportContracts, type Change } from '@/lib/contractChanges';
import { download } from '@/lib/export';
import type { Subscription } from '@/types/Subscription';
import type { Pricing } from '@/types/Services';
import { useOrganization } from '@/hooks/useOrganization';
import useAuth from '@/hooks/useAuth';
import DirectoryDialog from '../organizations/DirectoryDialog';
import CustomSelect from '../CustomSelect';
import '@/pages/operations/operations.css';

type Preview = {
  valid: boolean;
  contractVersion: string;
  usageWarnings: { usageLimit: string; consumed: number; newLimit: number }[];
  errors: { code: string }[];
  effective: { contractedServices: Record<string, string> };
  dormantServices: string[];
};
type Entry = {
  id: string;
  description: string;
  warnings: string[];
  blocked?: string;
  version?: string;
  body?: ReturnType<typeof proposedChange>;
  result?: string;
};

export default function BulkChanges({
  selected,
  filters,
  total,
  services,
  mode,
  close,
}: {
  selected: Subscription[];
  filters: ContractFilters;
  total: number;
  services: string[];
  mode: 'export' | 'impact';
  close: (changed: boolean) => void;
}) {
  const { user } = useAuth();
  const org = useOrganization().currentOrganization!.id!;
  const [change, set] = useState<Change>({
    service: filters.service ?? '',
    version: '',
    plan: '',
    renewal: '',
  });
  const { service, version, plan, renewal } = change;
  const [prices, load] = useState<Pricing[]>([]);
  const [message, say] = useState('');
  const [entries, show] = useState<Entry[]>();
  const [pending, busy] = useState(false);
  const [done, finish] = useState(false);
  const [progress, step] = useState(0);
  const task = useRef<AbortController | null>(null);
  useDraftGuard(pending || (!done && !!(plan || version || renewal)));
  const size = selected.length || total;
  const eligible = entries?.filter(e => !e.blocked && e.version && e.body) ?? [];
  useEffect(() => () => task.current?.abort(), []);
  useEffect(() => {
    if (!service || mode === 'export') return;
    let live = true;
    getPricingsFromService(user.apiKey, org, service)
      .then(p => {
        if (live) load(p);
      })
      .catch(() => {
        if (live) say('Unable to retrieve versions. Re-select this service to retry.');
      });
    return () => {
      live = false;
    };
  }, [service, org, user.apiKey, mode]);
  const plans = [
    ...new Set(
      prices.filter(p => !version || p.version === version).flatMap(p => Object.keys(p.plans ?? {}))
    ),
  ];
  const headers = { 'x-api-key': user.apiKey };
  async function read(signal: AbortSignal) {
    if (selected.length) return selected;
    const rows: Subscription[] = [];
    for (let page = 1; rows.length < total; page++) {
      const response = await getContracts(
        user.apiKey,
        org,
        { ...filters, page, limit: 100 },
        undefined,
        signal
      );
      if (!response.data.length || response.total !== total) throw new Error();
      rows.push(...response.data);
    }
    if (rows.length !== total || new Set(rows.map(contractId)).size !== total) throw new Error();
    return rows;
  }
  async function preview(row: Subscription, signal: AbortSignal): Promise<Entry> {
    const id = contractId(row);
    const item = subscriptions(row).find(s => s.serviceName === service);
    const entry: Entry = { id, description: '', warnings: [] };
    if ((plan || version) && !item) return { ...entry, blocked: 'Service not subscribed' };
    const auto = row.billingPeriod?.autoRenewal ?? row.billingPeriod?.autoRenew;
    const altered = !!(
      (version && version !== item?.pricingVersion) ||
      (plan && plan.toLowerCase() !== item?.subscriptionPlan?.toLowerCase())
    );
    if (!altered && (!renewal || auto === (renewal === 'on')))
      return { ...entry, blocked: 'No change' };
    const body = proposedChange(row, change);
    try {
      const { data } = await axios.post<Preview>(contractUrl(org, id) + '/novation/preview', body, {
        headers,
        params: { keepBillingPeriod: true },
        signal,
        timeout: 15000,
      });
      if (!data.valid)
        return { ...entry, blocked: data.errors.map(e => e.code).join(', ') || 'Invalid change' };
      if (!row.contractVersion || data.contractVersion !== row.contractVersion)
        return { ...entry, blocked: 'Contract changed. Reload the list.' };
      if (
        Object.entries(body.contractedServices).some(
          ([key, v]) => data.effective.contractedServices[key] !== v
        )
      )
        return { ...entry, blocked: 'Pricing policy requires another version' };
      if (data.dormantServices.length) return { ...entry, blocked: 'Disabled service' };
      entry.warnings = data.usageWarnings.map(
        w => w.usageLimit + ' · ' + w.consumed + ' used / ' + w.newLimit
      );
      if (altered && item) {
        const impact = await simulate(
          org,
          user.apiKey,
          id,
          { service, version: version || undefined, plan: plan || undefined },
          signal
        );
        if (impact.lost.length) entry.warnings.push('Lost access · ' + impact.lost.join(', '));
        if (impact.gained.length)
          entry.warnings.push('Gained access · ' + impact.gained.join(', '));
        if (
          [...impact.current.decisions, ...(impact.proposed?.decisions ?? [])].some(
            d => d.reason === 'Unavailable'
          )
        )
          entry.warnings.push('Some rules could not be evaluated');
        entry.description = `${item.subscriptionPlan ?? '—'} v${item.pricingVersion} → ${plan || item.subscriptionPlan || '—'} v${version || item.pricingVersion}`;
      }
      if (renewal) entry.description += ' · Auto-renewal ' + renewal;
      return { ...entry, body, version: data.contractVersion };
    } catch {
      return { ...entry, blocked: 'Preview unavailable' };
    }
  }
  async function run(excel = false) {
    const controller = new AbortController();
    task.current = controller;
    const { signal } = controller;
    busy(true);
    say('');
    step(0);
    try {
      const rows = await read(signal);
      if (signal.aborted) return;
      if (mode === 'export') {
        download('contracts', exportContracts(rows), excel);
        close(false);
        return;
      }
      const results: Entry[] = [];
      for (let i = 0; i < rows.length; i += 3) {
        const batch = await Promise.all(rows.slice(i, i + 3).map(row => preview(row, signal)));
        if (signal.aborted) return;
        results.push(...batch);
        step(results.length);
      }
      show(results);
    } catch {
      say('Could not load the full selection. Refresh contracts before trying again.');
    } finally {
      busy(false);
    }
  }
  async function apply() {
    if (!entries || pending || done) return;
    const controller = new AbortController();
    task.current = controller;
    busy(true);
    step(0);
    const results: Entry[] = [];
    for (const entry of entries) {
      if (controller.signal.aborted) break;
      if (entry.blocked || !entry.body || !entry.version) {
        results.push(entry);
        continue;
      }
      let result = 'Updated';
      try {
        await axios.put(contractUrl(org, entry.id), entry.body, {
          params: { keepBillingPeriod: true },
          headers: { ...headers, 'If-Match': '"' + entry.version + '"' },
          timeout: 20000,
        });
      } catch (e) {
        result =
          isAxiosError(e) && e.response?.status === 412
            ? 'Skipped · Contract changed'
            : 'Unconfirmed · Check contract before retrying';
      }
      results.push({ ...entry, result });
      step(results.length);
    }
    show(results);
    finish(true);
    busy(false);
  }
  return (
    <DirectoryDialog
      title={
        mode === 'export'
          ? 'Export contracts'
          : done
            ? 'Change results'
            : entries
              ? 'Review changes'
              : 'Contract changes'
      }
      busy={pending}
      onClose={() => {
        if (done || !(version || plan || renewal) || confirm('Discard this change preview?'))
          close(done);
      }}
    >
      <div className="op-form">
        <strong>
          {size} {selected.length ? 'selected' : 'matching'} {size === 1 ? 'contract' : 'contracts'}
        </strong>
        {mode === 'export' ? (
          <>
            <p className="my-3 text-(--sub)">
              One row per subscription, including billing and recorded usage. Store the export
              securely.
            </p>
            <div className="flex gap-2">
              <button
                className="btn btn-secondary cursor-pointer"
                disabled={pending}
                onClick={() => run()}
              >
                CSV
              </button>
              <button
                className="btn btn-primary cursor-pointer"
                disabled={pending}
                onClick={() => run(true)}
              >
                Excel XML
              </button>
            </div>
          </>
        ) : !entries ? (
          <fieldset disabled={pending}>
            <p className="mt-2 text-(--sub)">
              Preview the impact before applying. Billing dates, usage, add-ons and unrelated
              services stay unchanged.
            </p>
            <label>
              Service
              <CustomSelect
                disabled={pending}
                aria-label="Change service"
                value={service}
                onValueChange={service => {
                  load([]);
                  say('');
                  set({ ...change, service, plan: '', version: '' });
                }}
              >
                <option value="">Renewal only</option>
                {services.map(n => (
                  <option key={n}>{n}</option>
                ))}
              </CustomSelect>
            </label>
            {service && (
              <>
                <label>
                  Pricing version
                  <CustomSelect
                    disabled={pending}
                    aria-label="Pricing version"
                    value={version}
                    onValueChange={version => set({ ...change, version, plan: '' })}
                  >
                    <option value="">Keep version</option>
                    {prices.map(p => (
                      <option key={p.version}>{p.version}</option>
                    ))}
                  </CustomSelect>
                </label>
                <label>
                  Subscription plan
                  <CustomSelect
                    disabled={pending}
                    aria-label="Subscription plan"
                    value={plan}
                    onValueChange={plan => set({ ...change, plan })}
                  >
                    <option value="">Keep plan</option>
                    {plans.map(p => (
                      <option key={p}>{p}</option>
                    ))}
                  </CustomSelect>
                </label>
              </>
            )}
            <label>
              Auto-renewal
              <CustomSelect
                disabled={pending}
                aria-label="Auto-renewal"
                value={renewal}
                onValueChange={renewal => set({ ...change, renewal })}
              >
                <option value="">Keep setting</option>
                <option value="on">Enable</option>
                <option value="off">Disable</option>
              </CustomSelect>
            </label>
            <button
              className="btn btn-primary mt-5 w-full cursor-pointer"
              disabled={pending || (!plan && !version && !renewal)}
              onClick={() => run()}
            >
              Preview impact
            </button>
          </fieldset>
        ) : (
          <>
            <p className="my-3">
              {done
                ? entries.filter(e => e.result === 'Updated').length + ' updated'
                : eligible.length + ' ready'}{' '}
              · {entries.filter(e => e.blocked).length} excluded ·{' '}
              {entries.filter(e => e.warnings.length).length} with notices
            </p>
            {!done && (
              <p className="mb-3 text-(--sub)">
                Each contract is applied independently. Changes may partially succeed. Usage can
                change after preview.
              </p>
            )}
            <div className="max-h-[38vh] overflow-auto">
              {entries.map(e => (
                <div className="border-t border-(--rule) py-3 wrap-anywhere" key={e.id}>
                  <strong>{e.id}</strong>
                  <p>{e.blocked || e.description}</p>
                  {e.warnings.map(w => (
                    <p className="text-(--down)" key={w}>
                      {w}
                    </p>
                  ))}
                  {e.result && <b>{e.result}</b>}
                </div>
              ))}
            </div>
            <div className="mt-4 flex flex-wrap justify-end gap-2">
              {done ? (
                <button className="btn btn-primary cursor-pointer" onClick={() => close(true)}>
                  Done
                </button>
              ) : (
                <>
                  <button
                    disabled={pending}
                    className="btn btn-secondary cursor-pointer"
                    onClick={() => show(undefined)}
                  >
                    Edit
                  </button>
                  <button
                    disabled={!eligible.length || pending}
                    className="btn btn-primary cursor-pointer"
                    onClick={apply}
                  >
                    Apply to {eligible.length}
                  </button>
                </>
              )}
            </div>
          </>
        )}
        {pending && (
          <p role="status" className="mt-3">
            Processing {progress} / {size}…
          </p>
        )}
        {message && <p role="alert">{message}</p>}
      </div>
    </DirectoryDialog>
  );
}
