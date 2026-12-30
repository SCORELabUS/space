import { useOrganization } from '@/hooks/useOrganization';
import { Link } from 'react-router';
import { workspaceUrl } from '@/lib/navigation';
import CustomSelect from '../CustomSelect';
import { useState } from 'react';
import {
  FiArrowLeft,
  FiArrowRight,
  FiCheck,
  FiCopy,
  FiEdit2,
  FiKey,
  FiTrash2,
} from 'react-icons/fi';
import useAuth from '@/hooks/useAuth';
import type { User } from '@/types/User';
import {
  updateUsername,
  changeUserRole,
  changeUserPassword,
  deleteUser,
} from '@/api/users/usersApi';
import { useCustomConfirm } from '@/hooks/useCustomConfirm';
import DirectoryDialog from '@/components/organizations/DirectoryDialog';
import ChangePasswordForm from './ChangePasswordForm';

export default function UsersList({
  users,
  loading,
  page,
  setPage,
  totalPages,
  onUserChanged,
  notify,
}: {
  users: User[];
  loading: boolean;
  page: number;
  setPage: (page: number) => void;
  totalPages: number;
  onUserChanged: () => void;
  notify: (message: string) => void;
}) {
  const { user: loggedUser, updateUser, logout, refreshOrganizations, config } = useAuth();
  const { organizations } = useOrganization();
  const local = config.provider === 'local';
  const [editing, setEditing] = useState('');
  const [usernameDraft, setUsernameDraft] = useState('');
  const [passwordModal, setPasswordModal] = useState('');
  const [copied, setCopied] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const { showConfirm, confirmElement } = useCustomConfirm();

  async function rename() {
    if (busy || !editing || !usernameDraft.trim() || usernameDraft.trim() === editing) return;
    setBusy(true);
    setError('');
    try {
      const updated = await updateUsername(loggedUser.apiKey, editing, usernameDraft.trim());
      if (editing === loggedUser.username) updateUser({ username: updated.username });
      setEditing('');
      notify('Username updated.');
      onUserChanged();
    } catch {
      setError('Could not save this username. Check that it is available and try again.');
    } finally {
      setBusy(false);
    }
  }

  async function copy(user: User) {
    setError('');
    try {
      await navigator.clipboard.writeText(user.apiKey);
      setCopied(user.username);
      notify('API key copied.');
      setTimeout(() => setCopied(''), 1500);
    } catch {
      setError('Could not copy the API key. Allow clipboard access and try again.');
    }
  }

  async function changeRole(username: string, role: User['role']) {
    const self = loggedUser.username === username;
    const warning =
      self && role === 'USER' ? ' You will lose administrator access and be signed out.' : '';
    if (
      !(await showConfirm(
        `Change the platform role of ${username} to ${role}?${warning}`,
        'warning'
      ))
    )
      return;
    setBusy(true);
    setError('');
    try {
      const updated = await changeUserRole(loggedUser.apiKey, username, role);
      if (self && updated.role === 'USER') return await logout();
      if (self) updateUser({ role: updated.role });
      notify('Platform role updated.');
      onUserChanged();
    } catch {
      setError('Could not change the role. Check your permissions and try again.');
    } finally {
      setBusy(false);
    }
  }

  async function remove(username: string) {
    if (
      !(await showConfirm(
        `Permanently delete ${username} and their account data? This cannot be undone.`,
        'danger'
      ))
    )
      return;
    setBusy(true);
    setError('');
    try {
      await deleteUser(loggedUser.apiKey, username);
      notify('User deleted.');
      await refreshOrganizations();
      onUserChanged();
    } catch {
      setError('Could not delete the account. Check your permissions and try again.');
    } finally {
      setBusy(false);
    }
  }

  const columns = local
    ? 'lg:grid-cols-[minmax(0,1fr)_155px_170px_220px]'
    : 'lg:grid-cols-[minmax(0,1fr)_155px_170px]';
  const closeEdit = () => {
    setEditing('');
    setError('');
  };

  return (
    <>
      {error && !editing && (
        <p role="alert" className="px-5 pb-4 text-(--red)">
          {error}
        </p>
      )}
      <div
        aria-hidden="true"
        className={`hidden items-center gap-4 border-y border-(--rule) bg-(--soft) px-5 py-3 text-xs font-medium text-(--sub) lg:grid ${columns}`}
      >
        <span>Username</span>
        <span>API key</span>
        <span>Platform role</span>
        {local && <span className="text-right">Actions</span>}
      </div>
      {loading || !users.length ? (
        <p className="p-8 text-center text-(--sub)" role="status">
          {loading ? 'Loading users…' : 'No users found. Try a different username.'}
        </p>
      ) : (
        <ul className="divide-y divide-(--rule) max-lg:border-t max-lg:border-(--edge)">
          {users.map(u => {
            const memberships = organizations.filter(
              o => o.owner === u.username || o.members.some(m => m.username === u.username)
            );
            const label = (!local && u.identityAlias) || u.username;
            return (
              <li
                key={u.username}
                className={`grid items-center gap-x-4 gap-y-2 px-5 py-3 sm:grid-cols-2 ${columns}`}
              >
                <div className="flex min-w-0 items-center gap-3">
                  <span className="account-mark" aria-hidden="true">
                    {Array.from(label)[0]?.toUpperCase()}
                  </span>
                  <div className="min-w-0 font-semibold [overflow-wrap:anywhere]">
                    {label}
                    {u.username === loggedUser.username && (
                      <small className="ml-1 font-normal text-(--sub)">(you)</small>
                    )}
                    {label !== u.username && (
                      <small className="block font-normal text-(--sub)">{u.username}</small>
                    )}
                    {memberships.length > 0 && (
                      <details className="mt-1 text-xs font-normal">
                        <summary className="cursor-pointer text-(--brand)">
                          Organizations ({memberships.length})
                        </summary>
                        {memberships.map(o => (
                          <Link
                            key={o.id}
                            to={workspaceUrl(o.id, '/')}
                            className="block cursor-pointer py-2 hover:underline"
                          >
                            {o.name}
                          </Link>
                        ))}
                      </details>
                    )}
                  </div>
                  {local && (
                    <button
                      className="icon-button cursor-pointer"
                      aria-label={`Edit username for ${label}`}
                      disabled={busy}
                      onClick={() => {
                        setEditing(u.username);
                        setUsernameDraft(u.username);
                        setError('');
                      }}
                    >
                      <FiEdit2 size={15} />
                    </button>
                  )}
                </div>
                <div className="flex items-center gap-1 text-(--sub)">
                  <span className="lg:hidden">API key</span>
                  {u.apiKey ? (
                    <>
                      <code className="text-xs">{u.apiKey.slice(0, 6)}••••</code>
                      <button
                        className="icon-button cursor-pointer"
                        onClick={() => copy(u)}
                        aria-label={`Copy API key for ${label}`}
                        title="Copy API key"
                      >
                        {copied === u.username ? (
                          <FiCheck className="text-(--brand)" />
                        ) : (
                          <FiCopy size={16} />
                        )}
                      </button>
                    </>
                  ) : (
                    'Unavailable'
                  )}
                </div>
                <label className="flex flex-wrap items-center gap-2">
                  <span className="text-(--sub) lg:hidden">Platform role</span>
                  <CustomSelect
                    className="min-w-0 cursor-pointer rounded-lg border px-2"
                    aria-label={`Platform role for ${label}`}
                    disabled={busy}
                    value={u.role}
                    onValueChange={nextValue => changeRole(u.username, nextValue as User['role'])}
                  >
                    <option value="USER">User</option>
                    <option value="ADMIN">Administrator</option>
                  </CustomSelect>
                </label>
                {local && (
                  <div className="flex flex-wrap items-center gap-2 lg:justify-end">
                    <button
                      className="text-link cursor-pointer"
                      onClick={() => setPasswordModal(u.username)}
                      disabled={busy || (u.role === 'ADMIN' && loggedUser.role !== 'ADMIN')}
                    >
                      <FiKey />
                      Change password
                    </button>
                    {loggedUser.role === 'ADMIN' && (
                      <button
                        className="icon-button cursor-pointer text-(--red)"
                        aria-label={`Delete user ${label}`}
                        title="Delete user"
                        onClick={() => remove(u.username)}
                        disabled={busy}
                      >
                        <FiTrash2 size={17} />
                      </button>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
      <div className="flex items-center justify-end gap-3 border-t border-(--rule) px-4 py-2 text-sm text-(--sub)">
        <button
          className="icon-button cursor-pointer"
          aria-label="Previous page"
          onClick={() => setPage(page - 1)}
          disabled={loading || page <= 1}
        >
          <FiArrowLeft />
        </button>
        <span>
          Page {page} of {totalPages}
        </span>
        <button
          className="icon-button cursor-pointer"
          aria-label="Next page"
          onClick={() => setPage(page + 1)}
          disabled={loading || page >= totalPages}
        >
          <FiArrowRight />
        </button>
      </div>
      {editing && (
        <DirectoryDialog title="Edit username" busy={busy} onClose={closeEdit}>
          <form
            className="grid min-w-0 gap-4"
            onSubmit={event => {
              event.preventDefault();
              void rename();
            }}
          >
            <label className="grid gap-2 font-medium">
              Username
              <input
                required
                minLength={3}
                maxLength={30}
                className="min-w-0 rounded-lg border px-3"
                value={usernameDraft}
                onChange={event => setUsernameDraft(event.target.value)}
                disabled={busy}
              />
            </label>
            {error && (
              <p role="alert" className="text-(--red)">
                {error}
              </p>
            )}
            <div className="flex flex-wrap justify-end gap-2">
              <button
                type="button"
                className="btn btn-secondary cursor-pointer"
                onClick={closeEdit}
                disabled={busy}
              >
                Cancel
              </button>
              <button
                type="submit"
                className="btn btn-primary cursor-pointer"
                disabled={busy || !usernameDraft.trim() || usernameDraft.trim() === editing}
              >
                Save
              </button>
            </div>
          </form>
        </DirectoryDialog>
      )}
      {passwordModal && (
        <ChangePasswordForm
          username={passwordModal}
          onCancel={() => setPasswordModal('')}
          onSubmit={async (username, password) => {
            await changeUserPassword(loggedUser.apiKey, username, password);
            setPasswordModal('');
            notify('Password changed.');
            onUserChanged();
          }}
        />
      )}
      {confirmElement}
    </>
  );
}
