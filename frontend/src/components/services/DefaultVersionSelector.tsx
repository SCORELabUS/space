import CustomSelect from '../CustomSelect';
import { useEffect, useId, useState } from 'react';
import { getNewContractsPricing, getService, setDefaultVersion } from '@/api/services/servicesApi';
import type { Pricing } from '@/types/Services';

export default function DefaultVersionSelector({
  apiKey,
  organizationId,
  serviceName,
  activePricings,
  canManage,
}: {
  apiKey: string;
  organizationId: string;
  serviceName: string;
  activePricings: Pricing[];
  canManage: boolean;
}) {
  const id = useId();
  const [selected, setSelected] = useState('');
  const [saved, setSaved] = useState<string | null>(null);
  const [effective, setEffective] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError('');
    setNotice('');
    Promise.all([
      getService(apiKey, organizationId, serviceName, controller.signal),
      getNewContractsPricing(apiKey, organizationId, serviceName, controller.signal),
    ])
      .then(([service, pricing]) => {
        if (controller.signal.aborted) return;
        setSaved(service.defaultVersion ?? '');
        setSelected(service.defaultVersion ?? '');
        setEffective(pricing.version);
      })
      .catch(() => {
        if (!controller.signal.aborted)
          setError('Unable to load the version for new contracts. Please retry.');
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [apiKey, organizationId, serviceName, activePricings, retry]);

  async function save() {
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const service = await setDefaultVersion(
        apiKey,
        organizationId,
        serviceName,
        selected || null
      );
      setSaved(service.defaultVersion ?? '');
      setSelected(service.defaultVersion ?? '');
      const pricing = await getNewContractsPricing(apiKey, organizationId, serviceName);
      setEffective(pricing.version);
      setNotice('Version for new contracts saved. Existing contracts are unchanged.');
    } catch (error) {
      const message = (error as { response?: { data?: { error?: string } } }).response?.data?.error;
      setError(
        message || 'Unable to confirm the version for new contracts. Please reload and try again.'
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <section aria-labelledby={`${id}-title`} className="panel mb-5 text-(--ink)">
      <div className="panel-heading">
        <h2 id={`${id}-title`}>Version for new contracts</h2>
        {effective && !loading && !error && (
          <span className="status-tag neutral max-w-full wrap-anywhere">
            Current version <strong className="font-mono">{effective}</strong>
          </span>
        )}
      </div>
      <div className="space-y-4 p-4 sm:p-5">
        <p id={`${id}-help`} className="text-sm text-(--sub)">
          {canManage
            ? 'Use the latest active version automatically or choose one below. Existing contracts keep their current pricing.'
            : 'Existing contracts keep their current pricing. An organization manager can change the default for new contracts.'}
        </p>
        {loading ? (
          <p role="status" className="text-(--sub)">
            Loading version…
          </p>
        ) : (
          !error && (
            <div className="flex flex-wrap items-end gap-3">
              <div className="min-w-0 flex-[1_1_14rem]">
                <label htmlFor={id} className="mb-2 block font-semibold">
                  Pricing version
                </label>
                <CustomSelect
                  id={id}
                  value={selected}
                  disabled={!canManage || saving}
                  aria-describedby={`${id}-help`}
                  onValueChange={nextValue => {
                    setSelected(nextValue);
                    setNotice('');
                  }}
                  className="min-h-11 w-full cursor-pointer rounded-lg border border-(--edge) bg-(--sheet) px-3 text-(--ink)"
                >
                  <option value="">Latest active version (automatic)</option>
                  {activePricings.map(pricing => (
                    <option key={pricing.version} value={pricing.version}>
                      {pricing.version}
                    </option>
                  ))}
                </CustomSelect>
              </div>
              {canManage && (
                <button
                  type="button"
                  onClick={save}
                  disabled={saving || saved === null || selected === saved}
                  className="btn btn-primary min-h-11 cursor-pointer max-sm:w-full"
                >
                  {saving ? 'Saving…' : 'Save version'}
                </button>
              )}
            </div>
          )
        )}
        {notice && (
          <p role="status" className="text-sm text-(--positive)">
            {notice}
          </p>
        )}
        {error && (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-3 text-sm text-(--red)"
          >
            <p className="min-w-0 flex-[1_1_14rem]">{error}</p>
            <button
              type="button"
              onClick={() => setRetry(value => value + 1)}
              className="btn btn-secondary min-h-11 cursor-pointer"
            >
              Reload setting
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
