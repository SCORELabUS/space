import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import { isAxiosError } from 'axios';
import DirectoryDialog from '../organizations/DirectoryDialog';
import CustomSelect from '../CustomSelect';
import { useServiceDirectory } from '@/hooks/useServiceDirectory';
import { useOrganization } from '@/hooks/useOrganization';
import useAuth from '@/hooks/useAuth';
import { canManage } from '@/lib/workspace';
import { workspaceUrl } from '@/lib/navigation';
import { createContract } from '@/api/contracts/contractsApi';
import { getPricingsFromService } from '@/api/services/servicesApi';
import type { Pricing } from '@/types/Services';

export default function CreateContract({ close }: { close: () => void }) {
  const { currentOrganization: org } = useOrganization();
  const { user } = useAuth();
  const { services, loading, error, reload } = useServiceDirectory();
  const [name, select] = useState('');
  const [versions, setVersions] = useState<Pricing[]>();
  const [version, setVersion] = useState('');
  const [plan, setPlan] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const navigate = useNavigate();
  const id = org?.id;
  useEffect(() => {
    if (!name || !id) return;
    let active = true;
    getPricingsFromService(user.apiKey, id, name)
      .then(items => {
        if (!active) return;
        setVersions(items);
        const preferred = services.find(s => s.name === name)?.defaultVersion?.replace(/_/g, '.');
        const latest = items
          .slice()
          .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())[0];
        setVersion(items.find(i => i.version === preferred)?.version ?? latest?.version ?? '');
      })
      .catch(() => {
        if (active) setMessage('Unable to load pricing. Select the service again.');
      });
    return () => {
      active = false;
    };
  }, [name, user.apiKey, id, services]);
  if (!org || !canManage(user, org)) return null;
  const pricing = versions?.find(v => v.version === version);
  const plans = Object.keys(pricing?.plans ?? {});
  return (
    <DirectoryDialog title="Create contract" busy={busy} onClose={close}>
      <form
        className="grid gap-4"
        onSubmit={async e => {
          e.preventDefault();
          if (busy || !plan || !pricing) return;
          const data = new FormData(e.currentTarget);
          const userId = String(data.get('userId')).trim(),
            username = String(data.get('username')).trim();
          if (!userId || !username || ['.', '..', 'dashboard'].includes(userId)) {
            setMessage('Enter a valid customer ID and username.');
            return;
          }
          setBusy(true);
          setMessage('');
          try {
            await createContract(user.apiKey, org.id, { userId, username }, name, version, plan);
            close();
            navigate(workspaceUrl(org.id, '/contracts/' + encodeURIComponent(userId)));
          } catch (err) {
            setMessage(
              isAxiosError(err) && err.response?.status === 409
                ? 'Check for an existing contract or an unavailable service.'
                : 'Could not create the contract. Check the customer and pricing selection.'
            );
            setBusy(false);
          }
        }}
      >
        <p className="text-(--sub)">
          New subscription in {org.name} using the default billing period.
        </p>
        <fieldset disabled={busy} className="grid min-w-0 gap-3">
          <label className="grid gap-1">
            Customer ID
            <input required name="userId" />
          </label>
          <label className="grid gap-1">
            Username
            <input required name="username" />
          </label>
          <label className="grid min-w-0 gap-1">
            Service
            <CustomSelect
              value={name}
              onValueChange={v => {
                select(v);
                setVersions(undefined);
                setVersion('');
                setPlan('');
                setMessage('');
              }}
            >
              <option value="">{loading ? 'Loading services…' : 'Choose service'}</option>
              {services.map(s => (
                <option key={s.name}>{s.name}</option>
              ))}
            </CustomSelect>
          </label>
          {error ? (
            <button className="text-link cursor-pointer" type="button" onClick={reload}>
              Retry loading services
            </button>
          ) : (
            !loading && !services.length && <p>Add an active service first.</p>
          )}
          {name && !versions && !message && <p role="status">Loading pricing…</p>}
          {versions && (
            <>
              <label className="grid gap-1">
                Pricing version
                <CustomSelect
                  value={version}
                  onValueChange={v => {
                    setVersion(v);
                    setPlan('');
                  }}
                >
                  {versions.map(v => (
                    <option key={v.version}>{v.version}</option>
                  ))}
                </CustomSelect>
              </label>
              <label className="grid gap-1">
                Plan
                <CustomSelect value={plan} onValueChange={setPlan}>
                  <option value="" disabled>
                    {plans.length ? 'Choose plan' : 'No plans in this version'}
                  </option>
                  {plans.map(p => (
                    <option key={p} value={p}>
                      {p}
                      {pricing?.plans?.[p].private ? ' · Private' : ''}
                    </option>
                  ))}
                </CustomSelect>
              </label>
            </>
          )}
        </fieldset>
        {message && (
          <p role="alert" className="text-(--red)">
            {message}
          </p>
        )}
        <button className="btn btn-primary cursor-pointer" disabled={busy || !plan}>
          {busy ? 'Creating…' : 'Create contract'}
        </button>
      </form>
    </DirectoryDialog>
  );
}
