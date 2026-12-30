import { useState } from 'react';
import { isAxiosError } from 'axios';
import axios from '@/lib/axios';
import { contractUrl } from '@/api/operations';
import { contractId, subscriptions } from '@/lib/contracts';
import type { Subscription, HistoryEntry } from '@/types/Subscription';
import useAuth from '@/hooks/useAuth';
import { canManage } from '@/lib/workspace';
import { useOrganization } from '@/hooks/useOrganization';
import DirectoryDialog from '../organizations/DirectoryDialog';

export default function RestoreSubscription({
  contract,
  entry,
  onSaved,
}: {
  contract: Subscription;
  entry: HistoryEntry;
  onSaved: () => void;
}) {
  const { user } = useAuth();
  const org = useOrganization().currentOrganization;
  const [busy, setBusy] = useState(false);
  const [review, open] = useState<string[]>();
  const [error, fail] = useState('');
  if (!org || !canManage(user, org) || !contract.contractVersion || !entry.contractedServices)
    return null;
  const items = subscriptions({ ...entry, userContact: contract.userContact });
  const current = subscriptions(contract);
  if (
    !items.length ||
    current.length !== items.length ||
    current.some(c => !items.some(i => i.serviceName === c.serviceName))
  )
    return (
      <p className="mt-2 text-(--sub)">
        Service membership changed. Review each subscription separately.
      </p>
    );
  const body = {
    contractedServices: Object.fromEntries(items.map(i => [i.serviceName, i.pricingVersion])),
    subscriptionPlans: entry.subscriptionPlans ?? {},
    subscriptionAddOns: entry.subscriptionAddOns ?? {},
  };
  const path = contractUrl(org.id!, contractId(contract));
  const options = {
    params: { keepBillingPeriod: true },
    headers: { 'x-api-key': user.apiKey },
    timeout: 15000,
  };
  async function run(apply: boolean) {
    if (busy) return;
    setBusy(true);
    fail('');
    try {
      if (!apply) {
        const { data } = await axios.post(path + '/novation/preview', body, options);
        if (
          !data.valid ||
          data.contractVersion !== contract.contractVersion ||
          data.dormantServices.length ||
          items.some(i => data.effective.contractedServices[i.serviceName] !== i.pricingVersion)
        ) {
          fail(
            'This snapshot is unavailable or the contract changed. Refresh the contract and check the pricing.'
          );
          return;
        }
        open(
          data.usageWarnings.map(
            (w: { usageLimit: string; consumed: number; newLimit: number }) =>
              w.usageLimit + ' · ' + w.consumed + ' used / ' + w.newLimit
          )
        );
      } else {
        await axios.put(path, body, {
          ...options,
          headers: { ...options.headers, 'If-Match': '"' + contract.contractVersion + '"' },
        });
        onSaved();
      }
    } catch (e) {
      open(undefined);
      fail(
        isAxiosError(e) && e.response?.status === 412
          ? 'Contract changed. Reload before restoring.'
          : 'Unable to confirm restoration. Check the current contract and version.'
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <button disabled={busy} className="text-link cursor-pointer py-2" onClick={() => run(false)}>
        Review restoration
      </button>
      {error && <p role="alert">{error}</p>}
      {review && (
        <DirectoryDialog title="Restore subscription?" busy={busy} onClose={() => open(undefined)}>
          <p>
            Restore the previous versions, plans and add-ons as a new change. Keep current billing
            dates, renewal settings and consumption.
          </p>
          {items.map(i => {
            const from = current.find(c => c.serviceName === i.serviceName)!;
            return (
              <div className="wrap-anywhere" key={i.serviceName}>
                <strong>{i.serviceName}</strong>
                {[from, i].map((s, index) => (
                  <p key={index}>
                    {index ? 'Restore' : 'Current'} · {s.subscriptionPlan} v{s.pricingVersion}{' '}
                    {Object.entries(s.subscriptionAddOns ?? {}).map(
                      ([k, v]) => ' · ' + k + ' × ' + v
                    )}
                  </p>
                ))}
              </div>
            );
          })}
          {review.map((w, i) => (
            <p key={i} className="text-(--down)">
              {w}
            </p>
          ))}
          <button
            className="btn btn-primary cursor-pointer"
            disabled={busy}
            onClick={() => run(true)}
          >
            Restore subscription
          </button>
        </DirectoryDialog>
      )}
    </>
  );
}
