import CustomSelect from '../../components/CustomSelect';
import { useEffect, useState } from 'react';
import { FiUserPlus, FiTrash2, FiSearch, FiLogOut } from 'react-icons/fi';
import useAuth from '@/hooks/useAuth';
import { useOrganization } from '@/hooks/useOrganization';
import { useCustomConfirm } from '@/hooks/useCustomConfirm';
import {
  getOrganization,
  getOrganizations,
  removeMember,
  updateMemberRole,
  updateOrganization,
} from '@/api/organizations/organizationsApi';
import type { Organization, OrganizationMember } from '@/types/Organization';
import AddMembersDialog from './AddMembersDialog';

type Role = OrganizationMember['role'];
const roles: Role[] = ['ADMIN', 'MANAGER', 'EVALUATOR'];

export default function MembersPage() {
  const { user } = useAuth();
  const { currentOrganization, setCurrentOrganization, setOrganizations } = useOrganization();
  const id = currentOrganization?.id;
  const { showConfirm, confirmElement } = useCustomConfirm();
  const [org, setOrg] = useState<Organization>();
  const [loading, setLoading] = useState(true);
  const [refresh, setRefresh] = useState(0);
  const [query, setQuery] = useState('');
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!id) return;
    let active = true;
    setLoading(true);
    getOrganization(user.apiKey, id)
      .then(result => {
        if (active) setOrg(result);
      })
      .catch(() => {
        if (active) setOrg(undefined);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [id, user.apiKey, refresh]);

  function update(updated: Organization, notice: string) {
    setOrg(updated);
    setOrganizations(items => items.map(item => (item.id === updated.id ? updated : item)));
    setCurrentOrganization(current => (current?.id === updated.id ? updated : current));
    setMessage(notice);
    setError('');
  }

  async function changeRole(username: string, role: Role) {
    if (!org || busy) return;
    setBusy(true);
    setMessage('');
    try {
      update(await updateMemberRole(user.apiKey, org.id, username, role), 'Member role updated.');
    } catch {
      setError('Could not update this role. Check your permissions and try again.');
    } finally {
      setBusy(false);
    }
  }

  async function remove(username: string) {
    if (!org || busy) return;
    const self = username === user.username;
    const label = self ? `Leave ${org.name}?` : `Remove ${username} from ${org.name}?`;
    if (!(await showConfirm(label, 'danger'))) return;
    setBusy(true);
    setMessage('');
    setError('');
    let transferred = false;
    try {
      if (org.owner === username) {
        const next = roles.flatMap(role =>
          org.members.filter(m => m.role === role && m.username !== username)
        )[0];
        if (!next) return setError('Add a member and transfer ownership before leaving.');
        if (
          !(await showConfirm(
            `Transfer ownership to ${next.identityAlias ?? next.username} before you leave?`,
            'danger'
          ))
        )
          return;
        update(
          await updateOrganization(user.apiKey, org.id, { owner: next.username }),
          'Ownership transferred.'
        );
        transferred = true;
      }
      const updated = await removeMember(user.apiKey, org.id, username);
      if (!self) return update(updated, 'Member removed.');
      setOrg(updated);
      const all = await getOrganizations(user.apiKey);
      setOrganizations(all);
      setCurrentOrganization(current =>
        current?.id === org.id ? (all.find(item => item.default) ?? all[0] ?? null) : current
      );
      setMessage('You left the organization.');
    } catch {
      setError(
        transferred
          ? 'Ownership changed. Refresh to check your membership before trying to leave again.'
          : 'Could not complete the change. Check your permissions and try again.'
      );
    } finally {
      setBusy(false);
    }
  }

  if (loading) return <p role="status">Loading members…</p>;
  if (!org || org.id !== id)
    return (
      <div className="panel p-5" role="alert">
        <p>Could not load the members of this organization.</p>
        <button className="text-link cursor-pointer" onClick={() => setRefresh(n => n + 1)}>
          Try again
        </button>
      </div>
    );

  const myRole = org.members.find(member => member.username === user.username)?.role;
  const ownerAccess = user.role === 'ADMIN' || org.owner === user.username;
  const admin = ownerAccess || myRole === 'ADMIN';
  const manage = admin || myRole === 'MANAGER';
  const assignable = admin ? roles : roles.filter(role => role !== 'ADMIN');
  const name = (member: Pick<OrganizationMember, 'username' | 'identityAlias'>) =>
    (member.username === user.username ? user.identityAlias : undefined) ??
    member.identityAlias ??
    member.username;
  const all = [
    { username: org.owner, role: 'OWNER' as const, identityAlias: org.ownerAlias },
    ...org.members,
  ];
  const visible = all.filter(member =>
    (name(member) + ' ' + member.username).toLowerCase().includes(query.toLowerCase().trim())
  );

  return (
    <>
      <div className="page-heading">
        <div>
          <h1>Members</h1>
          <p>People and roles in {org.name}</p>
        </div>
        {manage && (
          <button
            className="btn btn-primary cursor-pointer"
            disabled={busy}
            onClick={() => setAdding(true)}
          >
            <FiUserPlus />
            Add members
          </button>
        )}
      </div>
      {message && (
        <p role="status" className="mb-4 text-(--brand)">
          {message}
        </p>
      )}
      {error && (
        <p role="alert" className="mb-4 text-(--red)">
          {error}
        </p>
      )}
      <section className="panel">
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
          <h2>Team ({visible.length})</h2>
          <label className="search-input min-w-0">
            <FiSearch aria-hidden="true" />
            <input
              type="search"
              aria-label="Search members"
              placeholder="Search members"
              value={query}
              onChange={e => setQuery(e.target.value)}
            />
          </label>
        </div>
        {!visible.length && (
          <div className="border-t border-(--edge) p-6 text-center text-(--sub)">
            <p>No members match your search.</p>
            <button className="text-link cursor-pointer" onClick={() => setQuery('')}>
              Clear search
            </button>
          </div>
        )}
        <ul>
          {visible.map(member => {
            const self = member.username === user.username;
            const canChange =
              manage && member.role !== 'OWNER' && (admin || member.role !== 'ADMIN');
            const canRemove = self
              ? !(org.default && member.role === 'OWNER')
              : ownerAccess && member.role !== 'OWNER';
            return (
              <li
                key={member.username}
                className="flex flex-wrap items-center justify-between gap-3 border-t border-(--rule) px-5 py-3"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <span aria-hidden="true" className="account-mark">
                    {Array.from(name(member))[0]?.toUpperCase()}
                  </span>
                  <div className="min-w-0 [overflow-wrap:anywhere]">
                    <strong>{name(member)}</strong>
                    {self && <small className="ml-1 text-(--sub)">(you)</small>}
                    {name(member) !== member.username && (
                      <small className="block text-(--sub)">{member.username}</small>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  {canChange ? (
                    <CustomSelect
                      className="min-w-32 cursor-pointer rounded-lg border px-2"
                      value={member.role}
                      aria-label={`Role for ${name(member)}`}
                      disabled={busy}
                      onValueChange={nextValue => changeRole(member.username, nextValue as Role)}
                    >
                      {assignable.map(role => (
                        <option key={role} value={role}>
                          {role[0] + role.slice(1).toLowerCase()}
                        </option>
                      ))}
                    </CustomSelect>
                  ) : (
                    <span className="status-tag neutral min-w-32 capitalize">
                      {member.role.toLowerCase()}
                    </span>
                  )}
                  {canRemove ? (
                    <button
                      aria-label={self ? 'Leave organization' : `Remove ${name(member)}`}
                      title={self ? 'Leave organization' : 'Remove member'}
                      disabled={busy}
                      onClick={() => remove(member.username)}
                      className="icon-button cursor-pointer text-(--red)"
                    >
                      {self ? <FiLogOut /> : <FiTrash2 />}
                    </button>
                  ) : (
                    <span className="w-[42px]" />
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      </section>
      {adding && (
        <AddMembersDialog
          organization={org}
          roles={assignable}
          onClose={() => setAdding(false)}
          onChange={(updated, count) =>
            update(updated, `Added ${count} member${count === 1 ? '' : 's'}.`)
          }
        />
      )}
      {confirmElement}
    </>
  );
}
