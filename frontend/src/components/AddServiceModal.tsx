import CustomSelect from './CustomSelect';
import SphereFields from './services/SphereFields';
import { createSphereService, sphereAccessRequired, sphereError } from '@/api/services/sphereApi';
import type { SphereConfig, SyntaxUpgrade } from '@/api/services/sphereApi';
import { useEffect, useState } from 'react';
import DirectoryDialog from './organizations/DirectoryDialog';
import type { Service } from '@/types/Services';
import { createService } from '@/api/services/servicesApi';
import useAuth from '@/hooks/useAuth';
import { useOrganization } from '@/hooks/useOrganization';
import FileOrUrlInput from './FileOrUrlInput';

interface AddServiceModalProps {
  open: boolean;
  onClose: (service?: Service) => void;
}

export default function AddServiceModal({ open, onClose }: AddServiceModalProps) {
  const [source, setSource] = useState<'file' | 'url' | 'sphere'>('file');
  const [sphere, setSphere] = useState<SphereConfig>({
    permanentUrl: '',
    policy: 'new_last',
    pollIntervalMinutes: 5,
  });
  const [validated, setValidated] = useState(false);
  const [accessRevision, setAccessRevision] = useState(0);
  const [syntaxUpgrade, setSyntaxUpgrade] = useState<SyntaxUpgrade>();
  const [busy, setBusy] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [url, setUrl] = useState('');
  const [error, setError] = useState('');

  const { user } = useAuth();
  const { currentOrganization } = useOrganization();
  useEffect(() => {
    setFile(null);
    setUrl('');
    setSource('file');
    setSphere({ permanentUrl: '', policy: 'new_last', pollIntervalMinutes: 5 });
    setValidated(false);
    setSyntaxUpgrade(undefined);
    setError('');
  }, [open, currentOrganization?.id]);

  const handleUpload = async () => {
    if (!currentOrganization) {
      setError('Please select an organization first.');
      return;
    }
    if (busy) return;
    if (
      source === 'sphere' &&
      (!validated || (sphere.policy.endsWith('_pick') && !sphere.selectedVersionId))
    ) {
      setError('Validate access to the SPHERE pricing and select a version.');
      return;
    }
    if (
      source === 'sphere' &&
      syntaxUpgrade &&
      sphere.acceptedSyntaxUpgradeVersionId !== syntaxUpgrade.versionId
    ) {
      setError('Confirm the Pricing2Yaml update before linking this service.');
      return;
    }
    if (source === 'file' && (!file || !/\.ya?ml$/i.test(file.name))) {
      setError('Please select a YAML file.');
      return;
    }
    if (source === 'url') {
      try {
        const parsed = new URL(url);
        if (!['https:', 'http:'].includes(parsed.protocol)) throw new Error();
      } catch {
        setError('Please provide a valid YAML URL.');
        return;
      }
    }
    setBusy(true);
    setError('');
    try {
      const service =
        source === 'sphere'
          ? await createSphereService(user.apiKey, currentOrganization.id, sphere)
          : await createService(
              user.apiKey,
              currentOrganization.id,
              source === 'file' ? file! : url
            );
      setFile(null);
      setUrl('');
      setValidated(false);
      setSyntaxUpgrade(undefined);
      setSphere({ permanentUrl: '', policy: 'new_last', pollIntervalMinutes: 5 });
      onClose(service);
    } catch (error) {
      if (source === 'sphere' && sphereAccessRequired(error)) {
        setValidated(false);
        setSyntaxUpgrade(undefined);
        setAccessRevision(revision => revision + 1);
      }
      setError(sphereError(error));
    } finally {
      setBusy(false);
    }
  };

  if (!open) return null;
  return (
    <DirectoryDialog title="Add service" busy={busy} onClose={() => onClose()}>
      <p>Start with an iPricing file, a YAML URL or a live link to SPHERE.</p>
      <label className="w-full text-gray-700 dark:text-gray-200">
        Pricing source
        <CustomSelect
          disabled={busy}
          className="mt-1 w-full"
          value={source}
          onValueChange={nextValue => {
            setSource(nextValue as typeof source);
            setSphere({ permanentUrl: '', policy: 'new_last', pollIntervalMinutes: 5 });
            setError('');
            setValidated(false);
            setSyntaxUpgrade(undefined);
          }}
        >
          <option value="file">Upload YAML file</option>
          <option value="url">YAML URL</option>
          <option value="sphere">Link to SPHERE</option>
        </CustomSelect>
      </label>
      {source === 'sphere' ? (
        <>
          <SphereFields
            key={`${currentOrganization?.id}:${accessRevision}`}
            value={sphere}
            onChange={setSphere}
            apiKey={user.apiKey}
            organizationId={currentOrganization?.id ?? ''}
            onValidated={setValidated}
            onSyntaxUpgrade={setSyntaxUpgrade}
            disabled={busy}
          />
          {syntaxUpgrade && (
            <section
              role="alert"
              className="w-full rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-100"
            >
              <p className="font-semibold">Pricing2Yaml update required</p>
              <p className="mt-1">
                The selected pricing uses syntax {syntaxUpgrade.from}. SPACE will update it to{' '}
                {syntaxUpgrade.to} before linking it. Review the resulting pricing after creation.
              </p>
              <label className="mt-3 flex cursor-pointer items-start gap-2">
                <input
                  type="checkbox"
                  className="mt-1 cursor-pointer"
                  checked={sphere.acceptedSyntaxUpgradeVersionId === syntaxUpgrade.versionId}
                  onChange={event =>
                    setSphere({
                      ...sphere,
                      acceptedSyntaxUpgradeVersionId: event.target.checked
                        ? syntaxUpgrade.versionId
                        : undefined,
                    })
                  }
                />
                <span>I understand and want to apply this update.</span>
              </label>
            </section>
          )}
        </>
      ) : source === 'file' ? (
        <div className="w-full">
          <label className="block text-gray-700 dark:text-gray-200 mb-2">Pricing file</label>
          <FileOrUrlInput
            file={file}
            url=""
            onFileChange={selectedFile => {
              setFile(selectedFile);
              setError('');
            }}
            onUrlChange={() => undefined}
            accept=".yaml,.yml"
            showUrl={false}
          />
        </div>
      ) : (
        <label className="w-full text-gray-700 dark:text-gray-200">
          YAML URL
          <input
            type="url"
            className="mt-1 min-h-11 w-full rounded-lg border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 p-2"
            value={url}
            onChange={e => setUrl(e.target.value)}
          />
        </label>
      )}
      {error && (
        <p role="alert" className="mt-3 text-sm text-red-700 dark:text-red-300">
          {error}
        </p>
      )}

      <div className="flex justify-end gap-2">
        <button
          type="button"
          className="btn btn-secondary cursor-pointer"
          disabled={busy}
          onClick={() => onClose()}
        >
          Cancel
        </button>
        <button
          type="button"
          className="btn btn-primary cursor-pointer"
          disabled={
            busy ||
            (source === 'sphere' &&
              (!validated ||
                Boolean(
                  syntaxUpgrade && sphere.acceptedSyntaxUpgradeVersionId !== syntaxUpgrade.versionId
                )))
          }
          onClick={handleUpload}
        >
          {busy ? 'Adding…' : source === 'sphere' ? 'Link service' : 'Add service'}
        </button>
      </div>
    </DirectoryDialog>
  );
}
