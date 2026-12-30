import { Link } from 'react-router';
import { workspaceUrl } from '@/lib/navigation';
import { useEffect, useState } from 'react';
import { FiTrash2 } from 'react-icons/fi';
import useAuth from '@/hooks/useAuth';
import type { Organization } from '@/types/Organization';
import type { ActivityRow, OrganizationRef } from '@/api/organizations/activity';
import {
  deleteOrganization,
  getOrganization,
  updateOrganization,
} from '@/api/organizations/organizationsApi';
import DirectoryDialog from './DirectoryDialog';

export default function OrganizationActions({
  target,
  onClose,
  onChanged,
}: {
  target: OrganizationRef | ActivityRow;
  onClose: () => void;
  onChanged: (notice: string) => void;
}) {
  const { user, refreshOrganizations } = useAuth();
  const [org, setOrg] = useState<Organization>();
  const [name, setName] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    let ignore = false;
    setError('');
    getOrganization(user.apiKey, target.id)
      .then(result => {
        if (ignore) return;
        setOrg(result);
        setName(result.name);
      })
      .catch(() => {
        if (!ignore)
          setError('Unable to load organization details. Check your access or try again.');
      });
    return () => {
      ignore = true;
    };
  }, [target.id, user.apiKey, retry]);

  async function save() {
    if (busy || !org) return;
    setError('');
    setBusy(true);
    try {
      if (confirming) await deleteOrganization(user.apiKey, target.id);
      else await updateOrganization(user.apiKey, target.id, { name: name.trim() });
      onChanged(confirming ? 'Organization deleted.' : 'Organization name updated.');
      void refreshOrganizations();
    } catch {
      setBusy(false);
      setError(
        confirming
          ? 'Could not delete the organization. Check your permissions and try again.'
          : 'Could not save this name. Check the name and your permissions, then try again.'
      );
    }
  }

  return (
    <DirectoryDialog
      title={confirming ? 'Delete organization?' : 'Manage organization'}
      busy={busy}
      onClose={onClose}
    >
      {error && (
        <p role="alert" className="text-red-700 dark:text-red-300">
          {error}
        </p>
      )}
      {!org ? (
        error ? (
          <button className="btn btn-secondary cursor-pointer" onClick={() => setRetry(n => n + 1)}>
            Try again
          </button>
        ) : (
          <p role="status">Loading details…</p>
        )
      ) : confirming ? (
        <>
          <p className="[overflow-wrap:anywhere]">
            Permanently delete <strong>{org.name}</strong> and its data? This cannot be undone.
          </p>
          <div className="flex flex-wrap justify-end gap-2">
            <button
              className="btn btn-secondary cursor-pointer"
              disabled={busy}
              onClick={() => {
                setConfirming(false);
                setError('');
              }}
            >
              Cancel
            </button>
            <button
              className="btn cursor-pointer bg-red-700! text-white! hover:bg-red-800!"
              disabled={busy}
              onClick={save}
            >
              Delete organization
            </button>
          </div>
        </>
      ) : (
        <>
          <nav aria-label="Open workspace" className="flex flex-wrap gap-x-4">
            {[
              ['Services', '/services'],
              ['Contracts', '/contracts/dashboard'],
              ['Members', '/members'],
              ['Settings', '/organization-settings'],
            ].map(([label, path]) => (
              <Link key={path} to={workspaceUrl(org.id, path)} className="text-link cursor-pointer">
                {label}
              </Link>
            ))}
          </nav>
          <form
            className="grid gap-3"
            onSubmit={event => {
              event.preventDefault();
              if (name.trim() && name.trim() !== org.name) void save();
            }}
          >
            <label className="grid gap-2 font-medium">
              Organization name
              <input
                required
                disabled={busy}
                value={name}
                onChange={event => setName(event.target.value)}
              />
            </label>
            <div className="flex flex-wrap justify-end gap-2">
              <button
                type="button"
                className="btn btn-secondary cursor-pointer"
                disabled={busy}
                onClick={onClose}
              >
                Cancel
              </button>
              <button
                type="submit"
                className="btn btn-primary cursor-pointer"
                disabled={busy || !name.trim() || name.trim() === org.name}
              >
                Save name
              </button>
            </div>
          </form>
          {'activity' in target && (
            <dl className="grid gap-2 rounded-lg bg-(--soft) p-3">
              <div className="flex justify-between gap-2">
                <dt>Evaluations</dt>
                <dd>{target.evaluations?.toLocaleString('en') ?? 'No data'}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt>Previous period</dt>
                <dd>{target.previousEvaluations?.toLocaleString('en') ?? 'No data'}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt>Contracts</dt>
                <dd>{target.contracts.toLocaleString('en')}</dd>
              </div>
              <div className="flex flex-wrap justify-between gap-2">
                <dt>Last evaluation</dt>
                <dd>
                  {target.lastEvaluationAt
                    ? new Date(target.lastEvaluationAt).toUTCString()
                    : 'None recorded'}
                </dd>
              </div>
            </dl>
          )}
          <div className="grid gap-2 border-y border-(--edge) py-4">
            <p className="[overflow-wrap:anywhere]">
              <b>Owner</b> · {org.ownerAlias ?? org.owner}
            </p>
            <h3 className="font-semibold">Members ({org.members.length})</h3>
            <ul className="max-h-44 overflow-auto">
              {org.members.map(member => (
                <li key={member.username} className="flex items-center justify-between gap-4 py-1">
                  <span className="[overflow-wrap:anywhere]">
                    {member.identityAlias ?? member.username}
                  </span>
                  <span className="text-xs text-(--sub) capitalize">
                    {member.role.toLowerCase()}
                  </span>
                </li>
              ))}
            </ul>
          </div>
          {org.default ? (
            <p className="text-(--sub)">Default organizations cannot be deleted.</p>
          ) : (
            <button
              className="flex min-h-11 cursor-pointer items-center gap-2 justify-self-start font-medium text-red-700 dark:text-red-300"
              disabled={busy}
              onClick={() => {
                setConfirming(true);
                setError('');
              }}
            >
              <FiTrash2 />
              Delete organization…
            </button>
          )}
        </>
      )}
      {busy && <p role="status">{confirming ? 'Deleting organization…' : 'Saving name…'}</p>}
    </DirectoryDialog>
  );
}
