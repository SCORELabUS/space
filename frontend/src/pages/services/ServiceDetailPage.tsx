import { SaveLocation } from '@/components/Shortcuts';
import RecordNavigation from '@/components/RecordNavigation';
import { useEffect, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router';
import Link from '@/components/WorkspaceLink';
import { FiArrowLeft, FiFileText, FiUpload } from 'react-icons/fi';
import SphereSyncPanel from '@/components/services/SphereSyncPanel';
import DefaultVersionSelector from '@/components/services/DefaultVersionSelector';
import { getSynchronization, type SyncState } from '@/api/services/sphereApi';
import {
  changePricingAvailability,
  disableService,
  getPricingsFromService,
} from '@/api/services/servicesApi';
import useAuth from '@/hooks/useAuth';
import { useOrganization } from '@/hooks/useOrganization';
import DragDropPricings from '@/components/drag-and-drop-pricings';
import type { Pricing } from '@/types/Services';
import { useCustomAlert } from '@/hooks/useCustomAlert';
import AddServiceModal from '@/components/AddServiceModal';
import AddVersionModal from '@/components/AddVersionModal';
import ServiceOptionsMenu from '@/components/ServiceOptionsMenu';
import { useCustomConfirm } from '@/hooks/useCustomConfirm';
import CustomConfirm from '@/components/CustomConfirm';
import { backToList } from '@/lib/navigation';
import { canManage, remember } from '@/lib/workspace';

export default function ServiceDetailPage() {
  const { name } = useParams();
  const { user } = useAuth();
  const { currentOrganization } = useOrganization();
  // Never carry a SPHERE credential draft across sessions, services or organizations.
  if (!currentOrganization || !name) return null;
  const canDisable =
    user.role === 'ADMIN' ||
    currentOrganization.owner === user.username ||
    currentOrganization.members.some(m => m.username === user.username && m.role === 'ADMIN');
  return (
    <ServiceDetailContent
      key={JSON.stringify([name, user.username, user.apiKey, currentOrganization.id])}
      name={name}
      id={currentOrganization.id}
      manage={canManage(user, currentOrganization)}
      admin={canDisable}
    />
  );
}

function ServiceDetailContent({
  name,
  id,
  manage,
  admin,
}: {
  name: string;
  id: string;
  manage: boolean;
  admin: boolean;
}) {
  const { user } = useAuth();
  const [state, setState] = useState<SyncState>();
  const [stale, setStale] = useState(false);
  const [versions, setVersions] = useState<{ active: Pricing[]; archived: Pricing[] }>();
  const [failure, setFailure] = useState(false);
  const [reload, setReload] = useState(0);
  const [moving, setMoving] = useState<{ pricing: Pricing; to: 'active' | 'archived' }>();
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState(false);
  const { showAlert, alertElement } = useCustomAlert();
  const { showConfirm, confirmElement } = useCustomConfirm();
  const navigate = useNavigate();
  const back = backToList('/services', useLocation().state?.from);
  const refresh = () => setReload(n => n + 1);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    let timer: ReturnType<typeof setTimeout>;
    async function poll() {
      try {
        const sync = await getSynchronization(user.apiKey, id, name, signal);
        if (signal.aborted) return;
        setState(sync);
        setStale(false);
        if (sync.source === 'manual') return;
      } catch {
        if (signal.aborted) return;
        setStale(true);
      }
      timer = setTimeout(poll, 5000);
    }
    void poll();
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [name, id, user.apiKey, reload]);

  const source = state?.source;
  useEffect(() => {
    if (source) remember(user.username, id, { type: 'service', id: name });
    if (source !== 'manual') return;
    let current = true;
    setFailure(false);
    setVersions(undefined);
    Promise.all([
      getPricingsFromService(user.apiKey, id, name, 'active'),
      getPricingsFromService(user.apiKey, id, name, 'archived'),
    ])
      .then(([active, archived]) => {
        if (current) setVersions({ active, archived });
      })
      .catch(() => {
        if (current) setFailure(true);
      });
    return () => {
      current = false;
    };
  }, [source, name, id, user.apiKey, user.username, reload]);

  async function moveVersion() {
    if (!moving || busy || !manage) return;
    setMoving(undefined);
    setBusy(true);
    try {
      await changePricingAvailability(user.apiKey, id, name, moving.pricing.version, moving.to);
      refresh();
    } catch (reason) {
      await showAlert(
        reason instanceof Error ? reason.message : 'Failed to move version.',
        'danger'
      );
    } finally {
      setBusy(false);
    }
  }

  async function disable() {
    if (
      !admin ||
      !(await showConfirm(
        `Disable ${name}? Its features will be unavailable until reactivated. Existing contracts, usage and billing dates will be preserved.`,
        'danger'
      ))
    )
      return;
    try {
      if (!(await disableService(user.apiKey, id, name)))
        throw new Error('Unable to disable service.');
      await showAlert(`${name} has been disabled.`, 'success');
      navigate(back);
    } catch (reason) {
      await showAlert(
        reason instanceof Error ? reason.message : 'Unable to disable service.',
        'danger'
      );
    }
  }

  return (
    <>
      {alertElement}
      {confirmElement}
      <div className="record-links">
        {' '}
        <Link className="back-link text-link cursor-pointer" to={back} state={{ restore: true }}>
          <FiArrowLeft />
          Back to services
        </Link>
        <RecordNavigation id={name} back={back} />
      </div>
      <div className="page-heading">
        <div>
          <div className="flex flex-wrap items-center gap-1">
            <h1>{name}</h1>
            <div className="flex items-center">
              <SaveLocation />
            </div>
          </div>
          {state && (
            <p>
              {state.disabled && 'Disabled · '}
              {source === 'manual' ? 'Manual pricing' : 'SPHERE synchronization'}
            </p>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            to={'/contracts/dashboard?' + new URLSearchParams({ service: name })}
            className="btn btn-secondary cursor-pointer"
          >
            <FiFileText />
            Contracts
          </Link>
          <Link
            className="btn btn-secondary cursor-pointer"
            to={'/contracts/dashboard?' + new URLSearchParams({ service: name, view: 'analysis' })}
          >
            Analysis
          </Link>
          {manage && (
            <Link
              className="btn btn-secondary cursor-pointer"
              to={'/contracts/dashboard?' + new URLSearchParams({ service: name, bulk: 'impact' })}
            >
              Pricing impact
            </Link>
          )}
          {source === 'manual' && manage && (
            <button
              className="btn btn-primary cursor-pointer"
              onClick={() => setAdding(true)}
              disabled={busy}
            >
              <FiUpload />
              {state?.disabled ? 'Add service' : 'Add version'}
            </button>
          )}
          {source === 'manual' && !state?.disabled && (
            <ServiceOptionsMenu canDisableService={admin} onDisableService={disable} />
          )}
        </div>
      </div>
      {(failure || stale) && (
        <p className="panel mb-4 px-5" role="alert">
          {stale ? 'Could not refresh service details.' : 'Could not load pricing versions.'}{' '}
          <button className="text-link cursor-pointer" onClick={refresh}>
            Try again
          </button>
        </p>
      )}
      {((!state && !stale) || (source === 'manual' && !versions && !failure)) && (
        <p role="status">Loading pricing versions…</p>
      )}
      {state?.source === 'sphere' && (
        <SphereSyncPanel
          state={state}
          apiKey={user.apiKey}
          organizationId={id}
          service={name}
          onChange={setState}
          canDisable={admin}
          canManage={manage}
        />
      )}
      {source === 'manual' && versions && (
        <>
          {state?.disabled ? (
            <div className="panel p-5">
              <h2>Service disabled</h2>
              <p className="mt-1 text-[var(--sub)]">
                To reactivate this service, a manager can use Add service with a pricing file or URL
                whose saasName is <strong>{name}</strong>. Existing contracts retain their billing
                periods and usage.
              </p>
            </div>
          ) : (
            <DefaultVersionSelector
              apiKey={user.apiKey}
              organizationId={id}
              serviceName={name}
              activePricings={versions.active}
              canManage={manage}
            />
          )}
          <div className="mt-6 mb-4">
            <h2>Pricing versions</h2>
            {manage && !state?.disabled && (
              <p className="mt-1 text-[var(--sub)]">
                Use the version menu or drag a version between lists to change availability.
              </p>
            )}
          </div>
          <DragDropPricings
            activePricings={versions.active}
            archivedPricings={versions.archived}
            canEdit={manage && !busy && !state?.disabled}
            canDelete={admin && !busy && !state?.disabled}
            onMove={(pricing, to) => {
              if (to === 'deleted') refresh();
              else setMoving({ pricing, to });
            }}
          />
        </>
      )}
      {adding && manage && state?.disabled && (
        <AddServiceModal
          open
          onClose={created => {
            setAdding(false);
            if (!created) return;
            if (created.name.toLowerCase() === name.toLowerCase()) refresh();
            else navigate('/services/' + encodeURIComponent(created.name));
          }}
        />
      )}
      {adding && manage && !state?.disabled && (
        <AddVersionModal
          serviceName={name}
          onClose={created => {
            setAdding(false);
            if (created) refresh();
          }}
        />
      )}
      {moving && (
        <CustomConfirm
          title={
            moving.to === 'archived' ? 'Archive pricing version?' : 'Activate pricing version?'
          }
          action={moving.to === 'archived' ? 'Archive' : 'Activate'}
          type="warning"
          message={
            moving.to === 'archived'
              ? `Archive ${moving.pricing.version}? Contracts using this version will move to the most recent remaining active version.`
              : `Make ${moving.pricing.version} available for new contracts?`
          }
          onCancel={() => setMoving(undefined)}
          onConfirm={moveVersion}
        />
      )}
    </>
  );
}
