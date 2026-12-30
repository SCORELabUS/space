import { useState } from 'react';
import { addPricingVersion } from '@/api/services/servicesApi';
import useAuth from '@/hooks/useAuth';
import { useOrganization } from '@/hooks/useOrganization';
import type { Service } from '@/types/Services';
import FileOrUrlInput from './FileOrUrlInput';
import DirectoryDialog from './organizations/DirectoryDialog';

interface AddVersionModalProps {
  onClose: (service?: Service) => void;
  serviceName: string;
}

export default function AddVersionModal({ onClose, serviceName }: AddVersionModalProps) {
  const [file, setFile] = useState<File | null>(null);
  const [url, setUrl] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const { user } = useAuth();
  const { currentOrganization } = useOrganization();
  async function upload() {
    if (!currentOrganization || busy) return;
    if (!file) {
      try {
        if (!['https:', 'http:'].includes(new URL(url).protocol)) throw new Error();
      } catch {
        setError('Choose a YAML file or enter an HTTP or HTTPS URL.');
        return;
      }
    }
    setError('');
    setBusy(true);
    try {
      const updated = await addPricingVersion(
        user.apiKey,
        currentOrganization.id,
        serviceName,
        file ?? url.trim()
      );
      onClose(updated);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to add version.');
      setBusy(false);
    }
  }
  return (
    <DirectoryDialog title="Add pricing version" busy={busy} onClose={() => onClose()}>
      <p>
        Upload an iPricing file for <strong>{serviceName}</strong> or import it from a URL.
      </p>
      <form
        className="grid gap-4"
        onSubmit={e => {
          e.preventDefault();
          void upload();
        }}
      >
        <fieldset disabled={busy} className="min-w-0">
          <FileOrUrlInput
            file={file}
            url={url}
            onFileChange={f => {
              setFile(f);
              if (f) setUrl('');
              setError('');
            }}
            onUrlChange={u => {
              setUrl(u);
              if (u) setFile(null);
              setError('');
            }}
          />
        </fieldset>
        {error && (
          <p role="alert" className="text-[var(--red)]">
            {error}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <button
            className="btn btn-secondary cursor-pointer"
            type="button"
            onClick={() => onClose()}
            disabled={busy}
          >
            Cancel
          </button>
          <button
            className="btn btn-primary cursor-pointer"
            disabled={busy || (!file && !url.trim())}
          >
            {busy ? 'Adding…' : file ? 'Upload version' : 'Add version'}
          </button>
        </div>
      </form>
    </DirectoryDialog>
  );
}
