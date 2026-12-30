import CustomSelect from '../CustomSelect';
import { useEffect, useId, useRef, useState } from 'react';
import {
  FiAlertCircle,
  FiCheckCircle,
  FiEye,
  FiEyeOff,
  FiKey,
  FiLink,
  FiLock,
  FiRefreshCw,
} from 'react-icons/fi';
import { previewSphere, sphereAccessRequired, sphereError } from '@/api/services/sphereApi';
import type {
  Manifest,
  Policy,
  SphereConfig,
  SyntaxUpgrade,
  PollingIntervalMinutes,
} from '@/api/services/sphereApi';
import { changePolicy, policyChoices, policyFor } from './spherePolicy';

export const allWarning =
  'If a plan or add-on is incompatible, SPACE switches that contract to the cheapest valid public plan with a numeric price and removes its add-ons. If no plan qualifies, the entire migration stops.';
const input =
  'min-h-11 min-w-0 w-full rounded-lg border border-(--edge) bg-(--sheet) px-3 py-2 text-(--ink) read-only:bg-(--soft)';
const secondary = 'btn btn-secondary min-h-11 cursor-pointer whitespace-normal';
const primary = 'btn btn-primary min-h-11 cursor-pointer whitespace-normal';

function Choice({
  group,
  selected,
  title,
  hint,
  onSelect,
}: {
  group: string;
  selected: boolean;
  title: string;
  hint: string;
  onSelect: () => void;
}) {
  const id = useId();
  return (
    <label
      className={`flex min-w-0 cursor-pointer items-start gap-2.5 rounded-lg border p-3 has-disabled:cursor-not-allowed ${
        selected
          ? 'border-(--brand) bg-(--hover)'
          : 'border-(--edge) bg-(--sheet) hover:bg-(--soft)'
      }`}
    >
      <input
        type="radio"
        name={group}
        checked={selected}
        onChange={onSelect}
        aria-labelledby={id}
        aria-describedby={`${id}-hint`}
        className="mt-0.5 size-4 shrink-0 cursor-pointer accent-(--brand)"
      />
      <span>
        <span id={id} className="block font-semibold">
          {title}
        </span>
        <span id={`${id}-hint`} className="mt-1 block text-[13px] leading-5 text-(--sub)">
          {hint}
        </span>
      </span>
    </label>
  );
}

export default function SphereFields({
  value,
  onChange,
  apiKey,
  organizationId,
  onValidated,
  onSyntaxUpgrade,
  locked = false,
  hasApiKey = false,
  serviceName,
  disabled = false,
}: {
  value: SphereConfig;
  onChange: (v: SphereConfig) => void;
  apiKey: string;
  organizationId: string;
  onValidated?: (valid: boolean) => void;
  onSyntaxUpgrade?: (upgrade?: SyntaxUpgrade) => void;
  locked?: boolean;
  hasApiKey?: boolean;
  serviceName?: string;
  disabled?: boolean;
}) {
  const id = useId();
  const [manifest, setManifest] = useState<Manifest | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [needsKey, setNeedsKey] = useState(false);
  const [showKey, setShowKey] = useState(false);
  const [verifiedIdentity, setVerifiedIdentity] = useState('');
  const revision = useRef(0);
  const pending = useRef<AbortController | null>(null);
  const callbacks = useRef({ onValidated, onSyntaxUpgrade });
  callbacks.current = { onValidated, onSyntaxUpgrade };
  const identity = JSON.stringify([
    apiKey,
    organizationId,
    serviceName,
    value.permanentUrl,
    value.sphereApiKey,
  ]);
  const ready = Boolean(manifest && verifiedIdentity === identity);
  const usesSavedKey = hasApiKey && value.sphereApiKey === undefined;
  const enteringKey = needsKey || typeof value.sphereApiKey === 'string';

  useEffect(() => {
    const lifecycle = revision;
    const requestController = pending;
    lifecycle.current++;
    requestController.current?.abort();
    setBusy(false);
    setManifest(null);
    setVerifiedIdentity('');
    setError('');
    setNeedsKey(false);
    callbacks.current.onValidated?.(false);
    callbacks.current.onSyntaxUpgrade?.(undefined);
    return () => {
      lifecycle.current++;
      requestController.current?.abort();
    };
  }, [identity]);

  function invalidate() {
    revision.current++;
    pending.current?.abort();
    setBusy(false);
    setError('');
    setManifest(null);
    setVerifiedIdentity('');
    onValidated?.(false);
    onSyntaxUpgrade?.(undefined);
  }

  function changeCredential(key: string | null | undefined) {
    invalidate();
    setNeedsKey(false);
    if (!key) setShowKey(false);
    const { sphereApiKey: _old, ...rest } = value;
    onChange({
      ...rest,
      ...(key !== undefined ? { sphereApiKey: key } : {}),
      selectedVersionId: undefined,
      acceptedSyntaxUpgradeVersionId: undefined,
    });
  }

  async function check(config = value) {
    if (disabled || !organizationId || !config.permanentUrl) return;
    const request = ++revision.current;
    pending.current?.abort();
    const controller = new AbortController();
    pending.current = controller;
    const requestIdentity = JSON.stringify([
      apiKey,
      organizationId,
      serviceName,
      config.permanentUrl,
      config.sphereApiKey,
    ]);
    setBusy(true);
    setError('');
    onValidated?.(false);
    onSyntaxUpgrade?.(undefined);
    // Discover versions before asking for a specific selection when none exists yet.
    const query =
      config.policy.endsWith('_pick') && !config.selectedVersionId
        ? { ...config, policy: policyFor(policyChoices(config.policy).scope, 'last') }
        : config;
    try {
      const result = await previewSphere(
        apiKey,
        organizationId,
        query,
        serviceName,
        controller.signal
      );
      if (request !== revision.current || controller.signal.aborted) return;
      const selection =
        result.versions.find(v => v.versionId === result.latestVersionId) ?? result.versions[0];
      if (!selection)
        throw new Error(
          'No accessible pricing versions. Check the link and your SPHERE permissions.'
        );
      setManifest(result);
      setVerifiedIdentity(requestIdentity);
      setNeedsKey(false);
      onSyntaxUpgrade?.(result.syntaxUpgrade);
      if (config.policy.endsWith('_pick') && !config.selectedVersionId) {
        onChange({
          ...config,
          selectedVersionId: selection.versionId,
          acceptedSyntaxUpgradeVersionId: undefined,
        });
      }
      onValidated?.(true);
    } catch (error) {
      if (request !== revision.current || controller.signal.aborted) return;
      setManifest(null);
      setVerifiedIdentity('');
      const accessRequired = sphereAccessRequired(error);
      if (accessRequired) setNeedsKey(true);
      // The access card explains anonymous restrictions; reserve the alert for failed keys and other errors.
      setError(accessRequired && !config.sphereApiKey && !usesSavedKey ? '' : sphereError(error));
    } finally {
      if (request === revision.current) setBusy(false);
    }
  }

  function choose(policy: Policy) {
    if (!manifest || disabled || busy) return;
    const { next, targetChanged } = changePolicy(value, manifest, policy);
    onChange(next);
    if (targetChanged) void check(next);
  }

  const { scope, selection } = policyChoices(value.policy);
  const target = manifest?.versions.find(
    v => v.versionId === (selection === 'pick' ? value.selectedVersionId : manifest.latestVersionId)
  );
  const privateCount = manifest?.versions.filter(v => v.private).length ?? 0;
  const checkDisabled = busy || disabled || !organizationId || !value.permanentUrl;
  const linkHelp = enteringKey
    ? 'The key below determines which versions SPACE can use.'
    : usesSavedKey
      ? 'SPACE checks access with the saved SPHERE key.'
      : 'Public versions only. For a private version, check the link and then add a SPHERE API key.';

  return (
    <div className="mt-4 grid min-w-0 gap-4 text-sm text-(--ink)">
      <div className="min-w-0">
        <label className="font-semibold" htmlFor={`${id}-url`}>
          SPHERE permanent link
        </label>
        <p id={`${id}-link-help`} className="mt-1 mb-2 text-[13px] text-(--sub)">
          {linkHelp}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <input
            id={`${id}-url`}
            type="url"
            readOnly={locked}
            disabled={disabled}
            value={value.permanentUrl}
            placeholder="https://sphere.score.us.es/p/…"
            aria-describedby={`${id}-link-help${error && !enteringKey ? ' ' + id + '-error' : ''}`}
            className={`${input} flex-[1_1_15rem]`}
            onChange={event => {
              invalidate();
              setNeedsKey(false);
              setShowKey(false);
              const { sphereApiKey: _key, ...rest } = value;
              onChange({
                ...rest,
                permanentUrl: event.target.value,
                selectedVersionId: undefined,
                acceptedSyntaxUpgradeVersionId: undefined,
              });
            }}
          />
          {!enteringKey && (
            <button
              type="button"
              disabled={checkDisabled}
              className={secondary}
              onClick={() => check()}
            >
              {busy ? (
                <FiRefreshCw className="animate-spin motion-reduce:animate-none" aria-hidden />
              ) : (
                <FiLink aria-hidden />
              )}
              {busy ? 'Checking…' : 'Check pricing'}
            </button>
          )}
        </div>
      </div>

      {(enteringKey || usesSavedKey) && (
        <section
          aria-labelledby={`${id}-access`}
          className="min-w-0 rounded-lg border border-(--edge) bg-(--soft) p-4"
        >
          <h3 id={`${id}-access`} className="flex items-center gap-2 text-sm">
            <FiLock aria-hidden className="text-(--brand)" />
            {ready
              ? 'Access verified'
              : usesSavedKey && !enteringKey
                ? 'Saved SPHERE key'
                : 'SPHERE access'}
          </h3>
          <p id={`${id}-key-help`} className="mt-1 text-[13px] leading-5 text-(--sub)">
            {usesSavedKey && !enteringKey
              ? 'The saved key stays hidden. You can replace it or switch to public access.'
              : ready
                ? 'This key can read the pricing. SPACE encrypts it when you save.'
                : needsKey
                  ? 'This pricing may be private. Enter a SPHERE API key with access to continue.'
                  : 'Use a key that can read the private versions you need.'}
          </p>
          {enteringKey && (
            <div className="mt-3">
              <label className="mb-2 block font-medium" htmlFor={`${id}-key`}>
                SPHERE API key
              </label>
              <div className="relative">
                <input
                  id={`${id}-key`}
                  type={showKey ? 'text' : 'password'}
                  value={typeof value.sphereApiKey === 'string' ? value.sphereApiKey : ''}
                  disabled={disabled}
                  autoComplete="off"
                  spellCheck={false}
                  aria-describedby={`${id}-key-help${error ? ' ' + id + '-error' : ''}`}
                  className={`${input} pr-12 font-mono`}
                  placeholder="sk-…"
                  onChange={event => changeCredential(event.target.value)}
                />
                <button
                  type="button"
                  aria-label={showKey ? 'Hide API key' : 'Show API key'}
                  aria-pressed={showKey}
                  disabled={disabled}
                  onClick={() => setShowKey(shown => !shown)}
                  className="icon-button absolute top-0 right-0 min-h-11 cursor-pointer"
                >
                  {showKey ? <FiEyeOff aria-hidden /> : <FiEye aria-hidden />}
                </button>
              </div>
            </div>
          )}
          <div className="mt-3 flex flex-wrap justify-end gap-2">
            {hasApiKey && value.sphereApiKey !== undefined && (
              <button
                type="button"
                disabled={disabled || busy}
                className={secondary}
                onClick={() => changeCredential(undefined)}
              >
                Keep saved key
              </button>
            )}
            {usesSavedKey && !enteringKey && (
              <>
                <button
                  type="button"
                  disabled={disabled || busy}
                  className={secondary}
                  onClick={() => changeCredential('')}
                >
                  Replace key
                </button>
                <button
                  type="button"
                  disabled={disabled || busy}
                  className={secondary}
                  onClick={() => changeCredential(null)}
                >
                  Remove key
                </button>
              </>
            )}
            {enteringKey && (
              <>
                <button
                  type="button"
                  disabled={disabled || busy}
                  className={secondary}
                  onClick={() => changeCredential(hasApiKey ? null : undefined)}
                >
                  Use public access
                </button>
                <button
                  type="button"
                  disabled={checkDisabled || !value.sphereApiKey?.trim()}
                  className={primary}
                  onClick={() => check()}
                >
                  {busy ? (
                    <FiRefreshCw className="animate-spin motion-reduce:animate-none" aria-hidden />
                  ) : (
                    <FiKey aria-hidden />
                  )}
                  {busy ? 'Validating…' : 'Validate key'}
                </button>
              </>
            )}
          </div>
        </section>
      )}

      {error && (
        <p id={`${id}-error`} role="alert" className="text-(--red)">
          {error}
        </p>
      )}
      {value.sphereApiKey === null && (
        <p role="status" className="text-(--sub)">
          The saved key will be removed when you save. Check public access before continuing.
        </p>
      )}

      {ready && manifest && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2 border-y border-(--rule) py-3">
            <div role="status" className="flex min-w-0 items-start gap-2.5">
              <FiCheckCircle className="mt-0.5 shrink-0 text-(--positive)" aria-hidden />
              <div className="min-w-0">
                <p className="font-semibold">{manifest.name}</p>
                <p className="text-[13px] text-(--sub)">
                  {manifest.versions.length} accessible{' '}
                  {manifest.versions.length === 1 ? 'version' : 'versions'}
                  {privateCount > 0 && ` · ${privateCount} private`}
                </p>
              </div>
            </div>
            {!enteringKey && !usesSavedKey && (
              <button
                type="button"
                disabled={disabled || busy}
                className="text-link min-h-11 cursor-pointer"
                onClick={() => changeCredential('')}
              >
                <FiKey aria-hidden />
                Use a SPHERE API key
              </button>
            )}
          </div>

          <fieldset disabled={disabled || busy} className="min-w-0">
            <legend className="mb-2 font-semibold">Which version should SPACE use?</legend>
            <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,13rem),1fr))] gap-2">
              <Choice
                group={`${id}-selection`}
                selected={selection === 'last'}
                title="Latest accessible version"
                hint="Follow new releases automatically when you have access."
                onSelect={() => choose(policyFor(scope, 'last'))}
              />
              <Choice
                group={`${id}-selection`}
                selected={selection === 'pick'}
                title="Fixed version"
                hint="Stay on the release you choose until you change it."
                onSelect={() => choose(policyFor(scope, 'pick'))}
              />
            </div>
            {selection === 'pick' && (
              <>
                <label className="mt-3 mb-2 block font-medium" htmlFor={`${id}-version`}>
                  Pricing version
                </label>
                <CustomSelect
                  id={`${id}-version`}
                  className="w-full"
                  value={value.selectedVersionId ?? ''}
                  onValueChange={nextValue => {
                    const next = {
                      ...value,
                      selectedVersionId: nextValue,
                      acceptedSyntaxUpgradeVersionId: undefined,
                    };
                    onChange(next);
                    void check(next);
                  }}
                >
                  <option value="" disabled>
                    Select a version
                  </option>
                  {manifest.versions.map(version => (
                    <option key={version.versionId} value={version.versionId}>
                      {version.version}
                      {version.private ? ' · Private' : ''} ·{' '}
                      {new Date(version.createdAt).toLocaleDateString()}
                    </option>
                  ))}
                </CustomSelect>
              </>
            )}
          </fieldset>

          <fieldset disabled={disabled || busy} className="min-w-0">
            <legend className="mb-2 font-semibold">Which contracts should use it?</legend>
            <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,13rem),1fr))] gap-2">
              <Choice
                group={`${id}-scope`}
                selected={scope === 'new'}
                title="New contracts only"
                hint="Existing contracts keep their current pricing."
                onSelect={() => choose(policyFor('new', selection))}
              />
              <Choice
                group={`${id}-scope`}
                selected={scope === 'all'}
                title="All contracts"
                hint="Move existing contracts to the target version as well."
                onSelect={() => choose(policyFor('all', selection))}
              />
            </div>
            {scope === 'all' && (
              <p
                role="status"
                className="mt-3 flex gap-2 rounded-lg bg-(--warm) p-3 text-[13px] leading-5 text-(--down)"
              >
                <FiAlertCircle className="mt-0.5 shrink-0" aria-hidden />
                {allWarning}
              </p>
            )}
          </fieldset>

          <div className="flex flex-wrap items-end justify-between gap-3">
            <div className="min-w-0 flex-[1_1_13rem]">
              <label className="mb-2 block font-semibold" htmlFor={`${id}-polling`}>
                Check for new versions
              </label>
              <CustomSelect
                id={`${id}-polling`}
                className="w-full"
                disabled={disabled || busy}
                value={value.pollIntervalMinutes ?? 5}
                onValueChange={nextValue =>
                  onChange({
                    ...value,
                    pollIntervalMinutes: Number(nextValue) as PollingIntervalMinutes,
                  })
                }
              >
                <option value="1">Every minute</option>
                <option value="5">Every 5 minutes</option>
                <option value="15">Every 15 minutes</option>
              </CustomSelect>
            </div>
            {target && (
              <div
                role="status"
                className="min-w-0 flex-[1_1_12rem] rounded-lg bg-(--soft) px-3 py-2"
              >
                <span className="block text-[13px] text-(--sub)">Target pricing version</span>
                <p className="font-semibold">
                  {target.version}
                  {target.private ? ' · Private' : ''}
                </p>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
