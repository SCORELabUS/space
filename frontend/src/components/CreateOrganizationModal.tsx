import { useState } from 'react';
import { useNavigate } from 'react-router';
import useAuth from '@/hooks/useAuth';
import { useOrganization } from '@/hooks/useOrganization';
import { createOrganization } from '@/api/organizations/organizationsApi';
import DirectoryDialog from './organizations/DirectoryDialog';

export default function CreateOrganizationModal({
  isOpen,
  onClose,
}: {
  isOpen: boolean;
  onClose: () => void;
}) {
  return isOpen ? <CreateOrganization onClose={onClose} /> : null;
}

function CreateOrganization({ onClose }: { onClose: () => void }) {
  const { user } = useAuth();
  const { setOrganizations, setCurrentOrganization } = useOrganization();
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const navigate = useNavigate();
  async function create() {
    if (!name.trim() || busy) return;
    setBusy(true);
    setError('');
    try {
      const created = await createOrganization(user.apiKey, {
        name: name.trim(),
        owner: user.username,
      });
      setOrganizations(previous => [created, ...previous.filter(o => o.id !== created.id)]);
      setCurrentOrganization(created);
      onClose();
      navigate('/organizations/' + encodeURIComponent(created.id));
    } catch (reason) {
      setBusy(false);
      setError(reason instanceof Error ? reason.message : 'Failed to create organization.');
    }
  }
  return (
    <DirectoryDialog title="Create organization" onClose={onClose} busy={busy}>
      <form
        className="grid gap-4"
        onSubmit={e => {
          e.preventDefault();
          void create();
        }}
      >
        <label>
          Organization name
          <input
            className="mt-2 block w-full rounded-lg border px-3"
            required
            autoComplete="off"
            value={name}
            onChange={event => setName(event.target.value)}
            disabled={busy}
          />
        </label>
        {error && (
          <p role="alert" className="text-[var(--red)]">
            {error}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <button
            className="btn btn-secondary cursor-pointer"
            type="button"
            onClick={onClose}
            disabled={busy}
          >
            Cancel
          </button>
          <button className="btn btn-primary cursor-pointer" disabled={!name.trim() || busy}>
            {busy ? 'Creating…' : 'Create organization'}
          </button>
        </div>
      </form>
    </DirectoryDialog>
  );
}
