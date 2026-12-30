import { useDraftGuard } from '@/hooks/useDraftGuard';
import OrganizationIconPicker from '@/components/organizations/OrganizationIconPicker';
import CustomSelect from '../../components/CustomSelect';
import { useEffect, useState } from 'react';
import Link from '@/components/WorkspaceLink';
import { FiArrowRight } from 'react-icons/fi';
import useAuth from '@/hooks/useAuth';
import { useOrganization } from '@/hooks/useOrganization';
import { updateOrganization, getOrganization } from '@/api/organizations/organizationsApi';
import OrganizationMark from '@/components/organizations/OrganizationMark';
import DirectoryDialog from '@/components/organizations/DirectoryDialog';
import type { Organization, UpdateOrganizationRequest } from '@/types/Organization';

export default function OrganizationSettingsPage() {
  const { user } = useAuth();
  const { currentOrganization, setCurrentOrganization, setOrganizations } = useOrganization();
  const id = currentOrganization?.id;
  const [organization, setOrganization] = useState<Organization>();
  const [organizationName, setOrganizationName] = useState('');
  const [newOwner, setNewOwner] = useState('');
  const [transferring, setTransferring] = useState(false);
  const [loading, setLoading] = useState(true);
  const [refresh, setRefresh] = useState(0);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  useEffect(() => {
    if (!id) return;
    let active = true;
    setLoading(true);
    getOrganization(user.apiKey, id)
      .then(org => {
        if (!active) return;
        setOrganization(org);
        setOrganizationName(org.name);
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
  }, [id, user.apiKey, refresh]);

  async function save(change: UpdateOrganizationRequest) {
    if (!id || saving) return false;
    setSaving(true);
    setSuccess('');
    setError('');
    try {
      const updated = await updateOrganization(user.apiKey, id, change);
      setOrganization(updated);
      if (change.name) setOrganizationName(updated.name);
      setCurrentOrganization(current => (current?.id === updated.id ? updated : current));
      setOrganizations(all => all.map(org => (org.id === updated.id ? updated : org)));
      setNewOwner('');
      setTransferring(false);
      setSuccess(
        'logoPixels' in change
          ? change.logoPixels
            ? 'Organization logo updated.'
            : 'Organization logo removed.'
          : 'icon' in change
            ? 'Organization icon updated.'
            : change.owner
              ? 'Ownership transferred.'
              : 'Organization name updated.'
      );
      return true;
    } catch {
      setError(
        change.owner
          ? 'Could not transfer ownership. Check that the new owner is still a member.'
          : 'logoPixels' in change
            ? 'Could not save the logo. Check your permissions and try again.'
            : 'icon' in change
              ? 'Could not save the icon. Check your permissions and try again.'
              : 'Could not update the name. Check your permissions and try again.'
      );
      return false;
    } finally {
      setSaving(false);
    }
  }

  useDraftGuard(!!organization && organization.name !== organizationName && !saving);
  if (loading) return <p role="status">Loading organization settings…</p>;
  if (!organization || organization.id !== id)
    return (
      <div className="panel p-5" role="alert">
        <p>Could not load the organization.</p>
        <button className="text-link cursor-pointer" onClick={() => setRefresh(n => n + 1)}>
          Try again
        </button>
      </div>
    );

  const ownerAccess = user.role === 'ADMIN' || user.username === organization.owner;
  const manager = organization.members.some(
    m => m.username === user.username && ['ADMIN', 'MANAGER'].includes(m.role)
  );
  const ownerName =
    (organization.owner === user.username ? user.identityAlias : undefined) ??
    organization.ownerAlias ??
    organization.owner;
  if (!ownerAccess && !manager)
    return (
      <div className="panel p-5">
        <h1>Organization settings</h1>
        <p className="mt-2 text-(--sub)">
          Ask the owner of {organization.name} for permission to manage this organization.
        </p>
      </div>
    );

  function closeTransfer() {
    setTransferring(false);
    setNewOwner('');
    setError('');
  }

  return (
    <>
      <div className="page-heading">
        <div>
          <h1>Organization settings</h1>
          <p>Identity, ownership and access for {organization.name}</p>
        </div>
      </div>
      {success && (
        <p role="status" className="mb-4 text-(--brand)">
          {success}
        </p>
      )}
      {error && !transferring && (
        <p role="alert" className="mb-4 text-(--red)">
          {error}
        </p>
      )}
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,3fr)_minmax(280px,2fr)]">
        <div className="grid min-w-0 gap-5">
          <section className="panel p-5 sm:p-6">
            <div className="mb-5 flex items-center gap-3">
              <OrganizationMark
                logo={organization.logo}
                icon={organization.icon}
                name={organization.name}
                className="size-10"
              />
              <h2>Identity</h2>
            </div>
            <form
              onSubmit={event => {
                event.preventDefault();
                if (
                  ownerAccess &&
                  organizationName.trim() &&
                  organizationName.trim() !== organization.name
                )
                  void save({ name: organizationName.trim() });
              }}
            >
              <label htmlFor="org-name" className="mb-2 block font-medium">
                Organization name
              </label>
              <div className="flex flex-wrap gap-2">
                <input
                  id="org-name"
                  required
                  className="w-full min-w-0 flex-1 basis-44 rounded-lg border px-3"
                  value={organizationName}
                  readOnly={!ownerAccess}
                  onChange={event => setOrganizationName(event.target.value)}
                  disabled={saving}
                />
                {ownerAccess && (
                  <button
                    type="submit"
                    className="btn btn-primary cursor-pointer"
                    disabled={
                      saving ||
                      !organizationName.trim() ||
                      organizationName.trim() === organization.name
                    }
                  >
                    Save name
                  </button>
                )}
              </div>
              {!ownerAccess && (
                <p className="mt-2 text-sm text-(--sub)">
                  The owner or a platform administrator can rename this organization.
                </p>
              )}
            </form>
            {ownerAccess && (
              <OrganizationIconPicker
                name={organization.name}
                logo={organization.logo}
                icon={organization.icon}
                busy={saving}
                saveLogo={logoPixels => save({ logoPixels })}
                save={icon => void save({ icon })}
              />
            )}
            <dl className="mt-5 grid gap-4 border-t border-(--edge) pt-4">
              <div>
                <dt className="mb-1 text-(--sub)">Organization ID</dt>
                <dd className="font-mono text-[13px]">{organization.id}</dd>
              </div>
              <div>
                <dt className="mb-1 text-(--sub)">Owner</dt>
                <dd className="font-medium">
                  {ownerName}
                  {organization.owner === user.username && ' (you)'}
                </dd>
              </div>
            </dl>
          </section>
          {ownerAccess && (
            <section className="panel p-5 sm:p-6">
              <h2>Transfer ownership</h2>
              <p className="mt-2 text-(--sub)">
                {organization.default
                  ? 'Default organizations cannot be transferred.'
                  : !organization.members.length
                    ? 'Add a member first to transfer ownership.'
                    : 'Choose a member to become the owner. The current owner becomes an administrator.'}
              </p>
              {!organization.default && !!organization.members.length && (
                <button
                  className="btn btn-secondary mt-4 cursor-pointer"
                  disabled={saving}
                  onClick={() => {
                    setTransferring(true);
                    setError('');
                    setSuccess('');
                  }}
                >
                  Transfer ownership
                </button>
              )}
            </section>
          )}
        </div>
        <section className="panel">
          <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-3">
            <h2>Members ({organization.members.length})</h2>
            <Link className="text-link cursor-pointer" to="/members">
              Manage <FiArrowRight />
            </Link>
          </div>
          {!organization.members.length && (
            <p className="border-t border-(--edge) p-5 text-(--sub)">No additional members yet.</p>
          )}
          <ul className="max-h-[55vh] overflow-y-auto">
            {organization.members.map(member => (
              <li
                key={member.username}
                className="flex flex-wrap items-center justify-between gap-3 border-t border-(--rule) px-5 py-4"
              >
                <span className="font-medium [overflow-wrap:anywhere]">
                  {member.identityAlias ?? member.username}
                </span>
                <span className="status-tag neutral capitalize">{member.role.toLowerCase()}</span>
              </li>
            ))}
          </ul>
        </section>
      </div>
      {transferring && (
        <DirectoryDialog title="Transfer ownership" busy={saving} onClose={closeTransfer}>
          <label className="grid gap-2 font-medium">
            New owner
            <CustomSelect
              className="w-full min-w-0 cursor-pointer rounded-lg border px-3"
              value={newOwner}
              onValueChange={nextValue => setNewOwner(nextValue)}
              disabled={saving}
            >
              <option value="">Select a member</option>
              {organization.members.map(member => (
                <option key={member.username} value={member.username}>
                  {member.identityAlias ?? member.username} ({member.role})
                </option>
              ))}
            </CustomSelect>
          </label>
          {newOwner && (
            <p className="rounded-lg bg-(--warm) p-3 text-(--down)">
              <strong>{newOwner}</strong> will own {organization.name}. The current owner,{' '}
              {ownerName}, becomes an administrator.
            </p>
          )}
          {saving && <p role="status">Transferring ownership…</p>}
          {error && (
            <p role="alert" className="text-(--red)">
              {error}
            </p>
          )}
          <div className="flex flex-wrap justify-end gap-2">
            <button
              className="btn btn-secondary cursor-pointer"
              onClick={closeTransfer}
              disabled={saving}
            >
              Cancel
            </button>
            <button
              className="btn btn-primary cursor-pointer"
              onClick={() => save({ owner: newOwner })}
              disabled={saving || !newOwner}
            >
              Confirm transfer
            </button>
          </div>
        </DirectoryDialog>
      )}
    </>
  );
}
