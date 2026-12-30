import { useSearchParams } from 'react-router';
import Link from '@/components/WorkspaceLink';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import {
  FiAlertCircle,
  FiArrowUpRight,
  FiCheck,
  FiLock,
  FiPause,
  FiPlay,
  FiRefreshCw,
  FiSettings,
} from 'react-icons/fi';
import {
  previewSphere,
  runSynchronization,
  updateSynchronization,
  resumeSynchronization,
  sphereAccessRequired,
  sphereError,
} from '@/api/services/sphereApi';
import type { Manifest, SphereConfig, SyncState, SphereVersion } from '@/api/services/sphereApi';
import SphereFields, { allWarning } from './SphereFields';
import { policyChoices, policyFor } from './spherePolicy';
import { disableService } from '@/api/services/servicesApi';
import { spherePricingUrl } from '@/lib/sphereUrl';
import { useCustomConfirm } from '@/hooks/useCustomConfirm';
import PricingContractCounts from './PricingContractCounts';

const primary = 'btn btn-primary min-h-11 cursor-pointer whitespace-normal';
const secondary = 'btn btn-secondary min-h-11 cursor-pointer whitespace-normal';
const statusLabels: Record<string, string> = {
  ready: 'Up to date',
  queued: 'Update queued',
  checking: 'Checking for updates',
  applying: 'Updating contracts',
  degraded: 'Connection issue',
  blocked: 'Blocked',
};
const date = (value?: string) =>
  value
    ? new Date(value).toLocaleString(undefined, {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
    : 'Not yet available';

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-b border-(--rule) py-2.5 last:border-none">
      <dt className="text-(--sub)">{label}</dt>
      <dd className="min-w-0 font-medium">{children}</dd>
    </div>
  );
}

function pricingLink(permanentUrl: string) {
  try {
    const url = new URL(spherePricingUrl(permanentUrl, import.meta.env.SPHERE_PUBLIC_URL));
    return ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password
      ? url.href
      : null;
  } catch {
    return null;
  }
}

export default function SphereSyncPanel({
  state,
  apiKey,
  organizationId,
  service,
  onChange,
  canManage,
  canDisable,
}: {
  state: SyncState;
  apiKey: string;
  organizationId: string;
  service: string;
  onChange: (state: SyncState) => void;
  canManage: boolean;
  canDisable: boolean;
}) {
  const config = state.configuration!;
  const pricingUrl = pricingLink(config.permanentUrl);
  const settingsId = useId();
  const settingsTitle = useRef<HTMLHeadingElement>(null);
  const editButton = useRef<HTMLButtonElement>(null);
  const wasEditing = useRef(false);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<SphereConfig>(config);
  const [pending, setPending] = useState<'sync' | 'save' | 'disable' | 'resume' | 'switch' | null>(
    null
  );
  const [draftValidated, setDraftValidated] = useState(false);
  const [accessRevision, setAccessRevision] = useState(0);
  const [error, setError] = useState('');
  const [manifest, setManifest] = useState<Manifest | null>(null);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [historyError, setHistoryError] = useState('');
  const [historyRevision, setHistoryRevision] = useState(0);
  const { showConfirm, confirmElement } = useCustomConfirm();
  const { permanentUrl, policy, selectedVersionId } = config;
  const targetId = config.target.versionId;
  const { scope, selection } = policyChoices(policy);
  const allContracts = scope === 'all';
  const latest = selection === 'last';
  const applying = config.status === 'applying';
  const busy = pending !== null;
  const locked = busy || applying;

  useEffect(() => {
    if (editing) settingsTitle.current?.focus();
    else if (wasEditing.current) editButton.current?.focus();
    wasEditing.current = editing;
  }, [editing]);

  useEffect(() => {
    const controller = new AbortController();
    setHistoryLoading(true);
    setHistoryError('');
    previewSphere(
      apiKey,
      organizationId,
      { permanentUrl, policy, selectedVersionId },
      service,
      controller.signal
    )
      .then(result => {
        if (!controller.signal.aborted) setManifest(result);
      })
      .catch(error => {
        if (!controller.signal.aborted) {
          setManifest(null);
          setHistoryError(sphereError(error));
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setHistoryLoading(false);
      });
    return () => controller.abort();
  }, [
    apiKey,
    organizationId,
    permanentUrl,
    policy,
    selectedVersionId,
    targetId,
    config.lastCheckedAt,
    config.lastSyncedAt,
    historyRevision,
    service,
  ]);

  async function execute(save: boolean) {
    setPending(save ? 'save' : 'sync');
    setError('');
    try {
      const result = await (save
        ? updateSynchronization(apiKey, organizationId, service, draft)
        : runSynchronization(apiKey, organizationId, service));
      onChange(result);
      if (save) {
        setEditing(false);
        setDraft(result.configuration!);
        setDraftValidated(false);
      }
      setHistoryRevision(value => value + 1);
    } catch (error) {
      if (save && sphereAccessRequired(error)) {
        setDraftValidated(false);
        setAccessRevision(revision => revision + 1);
      }
      setError(sphereError(error));
    } finally {
      setPending(null);
    }
  }

  async function changeAvailability(resume: boolean) {
    if (
      !resume &&
      !(await showConfirm(
        'Disable this service? Its features will be unavailable. Contracts, usage, billing dates and pricing versions will be preserved.',
        'warning'
      ))
    )
      return;
    setPending(resume ? 'resume' : 'disable');
    setError('');
    try {
      if (resume) onChange(await resumeSynchronization(apiKey, organizationId, service));
      else {
        if (!(await disableService(apiKey, organizationId, service)))
          throw new Error('Unable to disable the service. Try again.');
        onChange({ ...state, disabled: true });
      }
      setEditing(false);
      setDraft(config);
      setDraftValidated(false);
      setHistoryRevision(value => value + 1);
    } catch (error) {
      setError(sphereError(error));
    } finally {
      setPending(null);
    }
  }

  async function switchVersion(version: { version: string; versionId: string }) {
    const followLatest = version.versionId === manifest?.latestVersionId;
    const impact = allContracts
      ? `SPACE will move all contracts to this version. ${allWarning}`
      : 'New contracts will use this version. Existing contracts keep their current pricing.';
    const mode = followLatest
      ? 'SPACE will keep following the latest accessible version.'
      : `SPACE will stay pinned to v${version.version} and ignore newer releases until you change it.`;
    if (!(await showConfirm(`Switch to v${version.version}? ${mode} ${impact}`, 'warning'))) return;
    setPending('switch');
    setError('');
    try {
      onChange(
        await updateSynchronization(apiKey, organizationId, service, {
          permanentUrl,
          pollIntervalMinutes: config.pollIntervalMinutes,
          policy: policyFor(scope, followLatest ? 'last' : 'pick'),
          selectedVersionId: followLatest ? undefined : version.versionId,
        })
      );
      setHistoryRevision(value => value + 1);
    } catch (error) {
      setError(sphereError(error));
    } finally {
      setPending(null);
    }
  }

  const desiredId = latest ? manifest?.latestVersionId : selectedVersionId;
  const desired =
    desiredId === targetId
      ? config.target
      : manifest?.versions.find(version => version.versionId === desiredId);
  const interval = config.pollIntervalMinutes ?? 5;
  const [query] = useSearchParams();
  const focusVersion = query.get('version');
  useEffect(() => {
    if (focusVersion)
      document.querySelector('[data-version-focus="true"]')?.scrollIntoView({ block: 'center' });
  }, [focusVersion]);
  const canSwitch = canManage && !state.disabled && !!manifest;
  const healthy = !state.disabled && config.status === 'ready';
  const attention = state.disabled || ['degraded', 'blocked'].includes(config.status);
  const versions: Pick<SphereVersion, 'version' | 'versionId' | 'createdAt' | 'private'>[] =
    manifest
      ? [...manifest.versions].sort(
          (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
        )
      : state.retainedVersions.map(v => ({
          version: v.version,
          versionId: v.version,
          createdAt: '',
        }));

  function toggleSettings() {
    setDraft(config);
    setDraftValidated(false);
    setError('');
    setEditing(!editing);
  }

  return (
    <section
      aria-label="SPHERE synchronization"
      className="grid min-w-0 gap-5 text-sm text-(--ink)"
    >
      {state.disabled && (
        <div
          role="status"
          className="flex flex-wrap items-center gap-4 rounded-lg bg-(--warm) p-4 text-(--down)"
        >
          <div className="min-w-0 flex-[1_1_24rem]">
            <p className="flex items-center gap-2 font-semibold">
              <FiPause aria-hidden />
              Service disabled
            </p>
            <p className="mt-1">
              SPACE preserves contracts, usage, billing dates and pricing versions. Reactivating the
              service restores features and resumes the current policy.
            </p>
          </div>
          {canManage && (
            <button
              type="button"
              className={primary}
              disabled={busy}
              onClick={() => changeAvailability(true)}
            >
              <FiPlay aria-hidden />
              {pending === 'resume' ? 'Reactivating…' : 'Reactivate service'}
            </button>
          )}
        </div>
      )}
      {error && !editing && (
        <p role="alert" className="panel p-4 text-(--red)">
          {error}
        </p>
      )}
      {(config.error || state.run?.error) && (
        <div role="status" className="flex gap-3 rounded-lg bg-(--warm) p-4 text-(--down)">
          <FiAlertCircle aria-hidden className="mt-0.5 shrink-0" />
          <div>
            <p className="font-semibold">Synchronization needs attention</p>
            <p className="mt-1">{config.error || state.run?.error}</p>
            <p className="mt-1">
              SPACE keeps the last applied pricing.{' '}
              {canManage && !state.disabled && 'Review the settings and synchronize again.'}
            </p>
          </div>
        </div>
      )}
      {applying && (
        <p role="status" className="panel p-4">
          Updating contracts · {state.run?.migrated ?? 0} updated · {state.run?.replaced ?? 0} plans
          replaced. The applied version will change when the update completes.
        </p>
      )}

      <div className="grid min-w-0 grid-cols-[repeat(auto-fit,minmax(min(100%,24rem),1fr))] gap-5">
        <div className="panel flex flex-col">
          <div className="panel-heading">
            <h2>SPHERE synchronization</h2>
            <span
              role="status"
              className={`status-tag ${healthy ? '' : attention ? 'attention' : 'neutral'}`}
            >
              {state.disabled ? (
                <FiPause aria-hidden />
              ) : healthy ? (
                <FiCheck aria-hidden />
              ) : attention ? (
                <FiAlertCircle aria-hidden />
              ) : (
                <FiRefreshCw aria-hidden />
              )}
              {state.disabled ? 'Disabled' : (statusLabels[config.status] ?? config.status)}
            </span>
          </div>
          <dl className="px-4 py-1 sm:px-5">
            <Fact label="Pricing">{config.name}</Fact>
            <Fact label="Applied version">
              <strong className="font-mono text-(--brand)">v{config.target.version}</strong>
              {config.target.private && ' · Private'}
            </Fact>
            <Fact label="Published">{date(config.target.createdAt)}</Fact>
            <Fact label="Last version check">{date(config.lastCheckedAt)}</Fact>
            <Fact label="Last successful update">{date(config.lastSyncedAt)}</Fact>
            <Fact label="Last completed migration">
              {config.migrated ?? 0} updated · {config.replaced ?? 0} plans replaced
            </Fact>
          </dl>
          <div className="mt-auto flex flex-wrap items-center justify-between gap-2 px-4 pt-2 pb-4 sm:px-5">
            {pricingUrl && (
              <a
                href={pricingUrl}
                target="_blank"
                rel="noreferrer"
                className="text-link min-h-11 cursor-pointer"
              >
                Open in SPHERE <FiArrowUpRight aria-hidden />
              </a>
            )}
            {canManage && !state.disabled && (
              <button
                type="button"
                disabled={locked}
                className={primary}
                onClick={() => execute(false)}
              >
                <FiRefreshCw
                  className={pending === 'sync' ? 'animate-spin motion-reduce:animate-none' : ''}
                  aria-hidden
                />
                {pending === 'sync' ? 'Synchronizing…' : 'Synchronize now'}
              </button>
            )}
          </div>
        </div>
        <div className="panel flex flex-col">
          <div className="panel-heading">
            <h2>Update policy</h2>
          </div>
          <dl className="px-4 py-1 sm:px-5">
            <Fact label="Version selection">
              {latest ? 'Latest accessible version' : 'Fixed version'}
            </Fact>
            <Fact label="Target version">
              {historyLoading
                ? 'Checking…'
                : desired
                  ? `v${desired.version}${desired.private ? ' · Private' : ''}`
                  : 'Unavailable'}
            </Fact>
            <Fact label="Contract scope">
              {allContracts ? 'All contracts' : 'New contracts only'}
            </Fact>
            <Fact label="Automatic checks">
              {state.disabled
                ? 'Paused'
                : interval === 1
                  ? 'Every minute'
                  : `Every ${interval} minutes`}
            </Fact>
          </dl>
          <p
            className={`mx-4 mb-4 rounded-lg p-3 text-[13px] leading-5 sm:mx-5 ${allContracts ? 'bg-(--warm) text-(--down)' : 'bg-(--soft) text-(--sub)'}`}
          >
            {allContracts
              ? allWarning
              : 'New contracts use the applied version. Existing contracts keep their current pricing.'}
          </p>
          {!state.disabled && (canDisable || canManage) && (
            <div className="mt-auto flex flex-wrap items-center justify-end gap-2 px-4 pb-4 sm:px-5">
              {canDisable && (
                <button
                  type="button"
                  disabled={locked}
                  className="text-link mr-auto min-h-11 cursor-pointer text-(--red)"
                  onClick={() => changeAvailability(false)}
                >
                  <FiPause aria-hidden />
                  {pending === 'disable' ? 'Disabling…' : 'Disable service'}
                </button>
              )}
              {canManage && (
                <button
                  ref={editButton}
                  type="button"
                  className={secondary}
                  disabled={locked}
                  aria-expanded={editing}
                  aria-controls={editing ? settingsId : undefined}
                  onClick={toggleSettings}
                >
                  <FiSettings aria-hidden />
                  {editing ? 'Cancel editing' : 'Edit synchronization'}
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {canManage && !state.disabled && editing && (
        <div id={settingsId} className="panel">
          <div className="panel-heading">
            <h2 tabIndex={-1} ref={settingsTitle}>
              Synchronization settings
            </h2>
          </div>
          <div className="p-4 sm:p-5">
            <p className="text-(--sub)">
              Check the pricing link to load accessible versions and update the policy.
            </p>
            <SphereFields
              key={accessRevision}
              value={draft}
              onChange={setDraft}
              apiKey={apiKey}
              organizationId={organizationId}
              serviceName={service}
              hasApiKey={config.hasApiKey}
              disabled={locked}
              onValidated={setDraftValidated}
              locked
            />
            {error && (
              <p role="alert" className="mt-4 text-(--red)">
                {error}
              </p>
            )}
            <div className="mt-5 flex flex-wrap justify-end gap-2">
              <button type="button" className={secondary} disabled={busy} onClick={toggleSettings}>
                Cancel
              </button>
              <button
                type="button"
                className={primary}
                onClick={() => execute(true)}
                disabled={
                  locked ||
                  !draftValidated ||
                  (draft.policy.endsWith('_pick') && !draft.selectedVersionId)
                }
              >
                {pending === 'save' ? 'Saving…' : 'Save synchronization'}
              </button>
            </div>
          </div>
        </div>
      )}

      <PricingContractCounts
        focusVersion={focusVersion}
        renderCount={(version, count) => (
          <Link
            className="text-link cursor-pointer"
            aria-label={count + ' contracts for version ' + version}
            to={'/contracts/dashboard?' + new URLSearchParams({ service, version })}
          >
            {count.toLocaleString()} <FiArrowUpRight />
          </Link>
        )}
        counts={state.contractCounts}
        versions={versions.map(version => version.version)}
        target={config.target.version}
        disabled={state.disabled}
      />

      <div className="panel">
        <div className="panel-heading">
          <h2>Pricing versions</h2>
          {!historyLoading && (
            <span className="status-tag neutral">
              {versions.length} {manifest ? 'accessible' : 'retained'}
            </span>
          )}
        </div>
        {historyLoading ? (
          <p role="status" className="p-5 text-(--sub)">
            Loading versions…
          </p>
        ) : (
          <>
            {historyError && (
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-(--rule) p-4 sm:px-5">
                <div className="min-w-0 flex-[1_1_20rem]" role="status">
                  <p>SPHERE history is unavailable. Showing versions retained in SPACE.</p>
                  <details className="mt-1 text-[13px] text-(--sub)">
                    <summary className="cursor-pointer font-medium">Connection details</summary>
                    <p className="mt-1">{historyError}</p>
                  </details>
                </div>
                <button
                  type="button"
                  className={secondary}
                  onClick={() => setHistoryRevision(value => value + 1)}
                >
                  <FiRefreshCw aria-hidden />
                  Retry loading versions
                </button>
              </div>
            )}
            {versions.length ? (
              <div className="@container max-h-80 overflow-auto">
                <table className="w-full table-fixed text-left">
                  <caption className="sr-only">
                    Accessible pricing versions and local availability
                  </caption>
                  <thead className="sticky top-0 bg-(--soft) text-[13px] text-(--sub)">
                    <tr>
                      <th scope="col" className="px-4 py-3 font-medium sm:px-5">
                        Version
                      </th>
                      <th scope="col" className="hidden px-3 py-3 font-medium @2xl:table-cell">
                        Published
                      </th>
                      <th scope="col" className="px-3 py-3 font-medium">
                        Availability
                      </th>
                      {canSwitch && (
                        <th
                          scope="col"
                          className="hidden px-5 py-3 text-right font-medium @2xl:table-cell"
                        >
                          Actions
                        </th>
                      )}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-(--rule)">
                    {versions.map(version => {
                      const applied = version.version === config.target.version;
                      const retained = state.retainedVersions.some(
                        v => v.version === version.version
                      );
                      const change = !applied && canSwitch && (
                        <button
                          type="button"
                          disabled={locked || editing}
                          aria-label={`Switch to version ${version.version}`}
                          onClick={() => switchVersion(version)}
                          className="text-link min-h-11 cursor-pointer text-left"
                        >
                          Use this version
                        </button>
                      );
                      return (
                        <tr key={version.versionId}>
                          <th scope="row" className="px-4 py-3 font-medium wrap-anywhere sm:px-5">
                            <span className="flex flex-wrap items-center gap-2">
                              <span className="font-mono">v{version.version}</span>
                              {version.private && (
                                <span className="status-tag neutral">
                                  <FiLock aria-hidden />
                                  Private
                                </span>
                              )}
                            </span>
                            {version.createdAt && (
                              <span className="mt-1 block text-xs font-normal text-(--sub) @2xl:hidden">
                                {date(version.createdAt)}
                              </span>
                            )}
                          </th>
                          <td className="hidden px-3 py-3 text-[13px] text-(--sub) @2xl:table-cell">
                            {version.createdAt ? date(version.createdAt) : 'Unavailable'}
                          </td>
                          <td className="px-3 py-3">
                            {applied ? (
                              <span className="status-tag">Applied target</span>
                            ) : retained ? (
                              'Retained in SPACE'
                            ) : (
                              'SPHERE only'
                            )}
                            {change && <div className="@2xl:hidden">{change}</div>}
                          </td>
                          {canSwitch && (
                            <td className="hidden px-5 text-right @2xl:table-cell">{change}</td>
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="p-5 text-(--sub)">
                No versions available. Check the published versions in SPHERE.
              </p>
            )}
          </>
        )}
        <div className="flex flex-wrap items-center justify-between gap-x-4 border-t border-(--rule) px-4 py-3 sm:px-5">
          <p className="min-w-0 flex-[1_1_23rem] text-[13px] leading-5 text-(--sub)">
            SPACE keeps the applied version and any versions used by contracts. Other releases
            remain in SPHERE.
          </p>
          {pricingUrl && (
            <a
              className="text-link min-h-11 cursor-pointer"
              href={pricingUrl}
              target="_blank"
              rel="noreferrer"
            >
              Manage versions in SPHERE <FiArrowUpRight aria-hidden />
            </a>
          )}
        </div>
      </div>
      {confirmElement}
    </section>
  );
}
