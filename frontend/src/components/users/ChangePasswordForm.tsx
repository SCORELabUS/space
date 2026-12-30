import { useState } from 'react';
import DirectoryDialog from '@/components/organizations/DirectoryDialog';

export function PasswordFields({ minLength = 5 }: { minLength?: number }) {
  return (
    <>
      <label className="grid gap-1.5 font-medium">
        New password
        <input
          required
          type="password"
          name="password"
          minLength={minLength}
          autoComplete="new-password"
          className="min-w-0 rounded-lg border px-3"
          aria-describedby="password-hint"
        />
      </label>
      <small id="password-hint" className="-mt-2 text-(--sub)">
        At least {minLength} characters, without spaces.
      </small>
      <label className="grid gap-1.5 font-medium">
        Confirm password
        <input
          required
          type="password"
          name="confirm"
          minLength={minLength}
          autoComplete="new-password"
          className="min-w-0 rounded-lg border px-3"
        />
      </label>
    </>
  );
}

export default function ChangePasswordForm({
  username,
  onSubmit,
  onCancel,
}: {
  username: string;
  onSubmit: (username: string, password: string) => Promise<void>;
  onCancel: () => void;
}) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = new FormData(event.currentTarget);
    const password = String(form.get('password'));
    if (/\s/.test(password)) return setError('Password cannot contain spaces.');
    if (password !== form.get('confirm')) return setError('Passwords do not match.');
    setError('');
    setBusy(true);
    try {
      await onSubmit(username, password);
    } catch {
      setError('Could not change the password. Check your access and try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <DirectoryDialog title="Change password" onClose={onCancel} busy={busy}>
      <form className="grid min-w-0 gap-4" onSubmit={submit}>
        <p>
          Set a new password for <strong>{username}</strong>.
        </p>
        <PasswordFields />
        {error && (
          <p role="alert" className="text-(--red)">
            {error}
          </p>
        )}
        {busy && <p role="status">Changing password…</p>}
        <div className="flex flex-wrap justify-end gap-2">
          <button
            className="btn btn-secondary cursor-pointer"
            type="button"
            disabled={busy}
            onClick={onCancel}
          >
            Cancel
          </button>
          <button className="btn btn-primary cursor-pointer" type="submit" disabled={busy}>
            Change password
          </button>
        </div>
      </form>
    </DirectoryDialog>
  );
}
