import CustomSelect from '../CustomSelect';
import { useState } from 'react';
import useAuth from '@/hooks/useAuth';
import { createUser } from '@/api/users/usersApi';
import DirectoryDialog from '@/components/organizations/DirectoryDialog';
import { PasswordFields } from './ChangePasswordForm';

export default function AddUserModal({
  onClose,
  onUserCreated,
}: {
  onClose: () => void;
  onUserCreated: () => void;
}) {
  const { user, refreshOrganizations } = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = new FormData(event.currentTarget);
    const username = String(form.get('username')).trim();
    const password = String(form.get('password'));
    if (username.length < 6) return setError('Username must be at least 6 characters.');
    if (/\s/.test(password)) return setError('Password cannot contain spaces.');
    if (password !== form.get('confirm')) return setError('Passwords do not match.');
    setError('');
    setBusy(true);
    try {
      await createUser(user.apiKey, {
        username,
        password,
        role: form.get('role') === 'ADMIN' ? 'ADMIN' : 'USER',
      });
      void refreshOrganizations();
      onUserCreated();
      onClose();
    } catch {
      setError('Could not create the user. Check that the username is available and try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <DirectoryDialog title="Add user" busy={busy} onClose={onClose}>
      <form onSubmit={submit} className="grid min-w-0 gap-4">
        <label className="grid gap-1.5 font-medium">
          Username
          <input
            required
            name="username"
            minLength={6}
            maxLength={30}
            autoComplete="off"
            className="min-w-0 rounded-lg border px-3"
          />
        </label>
        <label className="grid gap-1.5 font-medium">
          Platform role
          <CustomSelect name="role" className="min-w-0 cursor-pointer rounded-lg border px-3">
            <option value="USER">User</option>
            <option value="ADMIN">Administrator</option>
          </CustomSelect>
        </label>
        <PasswordFields minLength={6} />
        {error && (
          <p role="alert" className="text-(--red)">
            {error}
          </p>
        )}
        {busy && <p role="status">Creating user…</p>}
        <div className="flex flex-wrap justify-end gap-2">
          <button
            type="button"
            className="btn btn-secondary cursor-pointer"
            onClick={onClose}
            disabled={busy}
          >
            Cancel
          </button>
          <button type="submit" className="btn btn-primary cursor-pointer" disabled={busy}>
            Add user
          </button>
        </div>
      </form>
    </DirectoryDialog>
  );
}
