import { useEffect, useState } from 'react';
import { FiCheck, FiCopy, FiKey, FiPlus, FiTrash2 } from 'react-icons/fi';
import useAuth from '@/hooks/useAuth';
import { useOrganization } from '@/hooks/useOrganization';
import { useCustomConfirm } from '@/hooks/useCustomConfirm';
import DirectoryDialog from '@/components/organizations/DirectoryDialog';
import { getOrganization, createApiKey, deleteApiKey } from '@/api/organizations/organizationsApi';
import type { Organization, OrganizationApiKey } from '@/types/Organization';

const scopes = {
  EVALUATION: 'Read services and evaluate access to features.',
  MANAGEMENT: 'Manage services and contracts, and evaluate access.',
  ALL: 'Full access, including destructive operations.',
};

type Scope = OrganizationApiKey['scope'];

export default function ApiKeysPage() {
  const { user } = useAuth();
  const { currentOrganization } = useOrganization();
  const id = currentOrganization?.id;
  const { showConfirm, confirmElement } = useCustomConfirm();
  const [organization, setOrganization] = useState<Organization>();
  const [loading, setLoading] = useState(true);
  const [refresh, setRefresh] = useState(0);
  const [adding, setAdding] = useState(false);
  const [scope, setScope] = useState<Scope>('EVALUATION');
  const [busy, setBusy] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!id) return;
    let active = true;
    setLoading(true);
    getOrganization(user.apiKey, id)
      .then(data => {
        if (active) setOrganization(data);
      })
      .catch(() => {
        if (active) setOrganization(undefined);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [id, refresh, user.apiKey]);

  useEffect(() => {
    if (!copiedKey) return;
    const timer = setTimeout(() => setCopiedKey(null), 2000);
    return () => clearTimeout(timer);
  }, [copiedKey]);

  async function create() {
    if (!id || busy) return;
    setBusy(true);
    setError('');
    try {
      setOrganization(await createApiKey(user.apiKey, id, { scope }));
      setAdding(false);
      setMessage('API key created. Copy it into your application to start using it.');
    } catch {
      setError(
        'Could not create the API key. Check the scope and your permissions, then try again.'
      );
    } finally {
      setBusy(false);
    }
  }

  async function remove(key: string) {
    if (!id || busy) return;
    if (
      !(await showConfirm(
        `Delete the API key ending in ${key.slice(-6)}? Applications using this key will lose access immediately.`,
        'danger'
      ))
    )
      return;
    setBusy(true);
    setError('');
    setMessage('');
    try {
      setOrganization(await deleteApiKey(user.apiKey, id, key));
      setMessage('API key deleted.');
    } catch {
      setError('Could not delete this key. Check your permissions and try again.');
    } finally {
      setBusy(false);
    }
  }

  async function copy(key: string) {
    setError('');
    setMessage('');
    try {
      await navigator.clipboard.writeText(key);
      setCopiedKey(key);
      setMessage('API key copied.');
    } catch {
      setError('Could not copy the API key. Allow clipboard access and try again.');
    }
  }

  if (loading) return <p role="status">Loading API keys…</p>;
  if (!organization || organization.id !== id)
    return (
      <div role="alert" className="panel p-5">
        <p>Could not load API keys.</p>
        <button className="text-link cursor-pointer" onClick={() => setRefresh(n => n + 1)}>
          Try again
        </button>
      </div>
    );
  const member = organization.members.find(m => m.username === user.username);
  const fullAccess =
    user.role === 'ADMIN' || organization.owner === user.username || member?.role === 'ADMIN';
  const manage = fullAccess || member?.role === 'MANAGER';
  const keys = organization.apiKeys ?? [];

  return (
    <>
      <div className="page-heading">
        <div>
          <h1>API keys</h1>
          <p>Programmatic access to {organization.name}</p>
        </div>
        {manage && (
          <button
            className="btn btn-primary cursor-pointer"
            disabled={busy}
            onClick={() => {
              setError('');
              setMessage('');
              setScope('EVALUATION');
              setAdding(true);
            }}
          >
            <FiPlus />
            Create API key
          </button>
        )}
      </div>
      {message && (
        <p role="status" className="mb-4 text-(--brand)">
          {message}
        </p>
      )}
      {error && !adding && (
        <p role="alert" className="mb-4 text-(--red)">
          {error}
        </p>
      )}
      <section className="panel">
        <h2 className="px-5 py-4">Organization keys ({keys.length})</h2>
        {!keys.length && (
          <p className="border-t border-(--edge) p-5 text-(--sub)">
            No keys yet.{' '}
            {manage
              ? 'Create a key to connect an application.'
              : 'Contact an administrator to create a key.'}
          </p>
        )}
        <ul className="divide-y divide-(--rule) border-t border-(--rule)">
          {keys.map(({ key, scope: access }) => (
            <li
              key={key}
              className="flex flex-wrap items-center justify-between gap-x-5 gap-y-2 px-5 py-4"
            >
              <div className="flex min-w-0 items-start gap-3">
                <FiKey size={18} className="mt-0.5 shrink-0 text-(--sub)" aria-hidden="true" />
                <div>
                  <strong className="capitalize">{access.toLowerCase()}</strong>
                  <p className="mt-1 text-sm text-(--sub)">{scopes[access]}</p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-1">
                <code className="mr-1 text-xs text-(--sub)">
                  {key.length > 12 ? key.slice(0, 6) : ''}••••{key.slice(-6)}
                </code>
                <button
                  className="icon-button cursor-pointer"
                  onClick={() => copy(key)}
                  title="Copy API key"
                  aria-label={`Copy API key ending in ${key.slice(-6)}`}
                >
                  {copiedKey === key ? <FiCheck className="text-(--brand)" /> : <FiCopy />}
                </button>
                {manage && (fullAccess || access !== 'ALL') && (
                  <button
                    className="icon-button cursor-pointer text-(--red)"
                    disabled={busy}
                    onClick={() => remove(key)}
                    title="Delete API key"
                    aria-label={`Delete API key ending in ${key.slice(-6)}`}
                  >
                    <FiTrash2 />
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      </section>
      {adding && (
        <DirectoryDialog
          title="Create API key"
          busy={busy}
          onClose={() => {
            setError('');
            setAdding(false);
          }}
        >
          <p>Choose the permissions this key needs in {organization.name}.</p>
          <fieldset disabled={busy}>
            <legend className="sr-only">Scope</legend>
            {(Object.keys(scopes) as Scope[])
              .filter(value => fullAccess || value !== 'ALL')
              .map(value => (
                <label
                  key={value}
                  className="flex min-h-11 cursor-pointer items-start gap-3 border-t border-(--rule) py-3"
                >
                  <input
                    type="radio"
                    name="scope"
                    checked={value === scope}
                    onChange={() => setScope(value)}
                    className="mt-1 cursor-pointer accent-(--brand)"
                  />
                  <span className="min-w-0">
                    <b className="capitalize">{value.toLowerCase()}</b>
                    <small className="mt-1 block text-(--sub)">{scopes[value]}</small>
                  </span>
                </label>
              ))}
          </fieldset>
          {error && (
            <p role="alert" className="text-(--red)">
              {error}
            </p>
          )}
          {busy && <p role="status">Creating key…</p>}
          <div className="flex flex-wrap justify-end gap-2">
            <button
              onClick={() => {
                setAdding(false);
                setError('');
              }}
              disabled={busy}
              className="btn btn-secondary cursor-pointer"
            >
              Cancel
            </button>
            <button onClick={create} disabled={busy} className="btn btn-primary cursor-pointer">
              Create API key
            </button>
          </div>
        </DirectoryDialog>
      )}
      {confirmElement}
    </>
  );
}
