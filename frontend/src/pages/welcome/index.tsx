import { SaveLocation } from '@/components/Shortcuts';
import { useEffect, useState } from 'react';
import { useLocation } from 'react-router';
import Link from '@/components/WorkspaceLink';
import {
  FiAlertTriangle,
  FiArrowLeft,
  FiArrowRight,
  FiArrowUpRight,
  FiChevronRight,
  FiClock,
  FiFileText,
  FiGitBranch,
  FiLayers,
  FiSearch,
} from 'react-icons/fi';
import { useOrganization } from '@/hooks/useOrganization';
import { useServiceDirectory } from '@/hooks/useServiceDirectory';
import useAuth from '@/hooks/useAuth';
import { getContractDetail, getContracts } from '@/api/contracts/contractsApi';
import type { Subscription } from '@/types/Subscription';
import OrganizationMark from '@/components/organizations/OrganizationMark';
import ServiceRows from '@/components/services/ServiceRows';
import { contactName, contractId } from '@/lib/contracts';
import { decodeVisits, recentKey, serviceSummary, type Visit } from '@/lib/workspace';
import { backToList } from '@/lib/navigation';

type Shortcut = Visit & { name: string };
const shortcut = (c: Subscription): Shortcut => ({
  type: 'contract',
  id: contractId(c),
  name: contactName(c),
});

function savedVisits(key: string) {
  try {
    return decodeVisits(sessionStorage.getItem(key));
  } catch {
    return [];
  }
}

export default function WelcomePage() {
  const { user } = useAuth();
  const { currentOrganization: org } = useOrganization();
  const location = useLocation();
  const directory = useServiceDirectory();
  const [contracts, setContracts] = useState<{ total?: number; list: Shortcut[] }>();
  const [visits, setVisits] = useState<Shortcut[]>([]);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const id = org?.id;
  useEffect(() => {
    if (!id) return;
    const controller = new AbortController();
    const { signal } = controller;
    getContracts(user.apiKey, id, { limit: 4, status: 'active' }, undefined, signal)
      .then(({ data, total }) => {
        if (!signal.aborted) setContracts({ list: data.map(shortcut), total });
      })
      .catch(() => {
        if (!signal.aborted) setFailed(true);
      });
    const history = savedVisits(recentKey(user.username, id));
    Promise.all(
      history.map(async (visit): Promise<Shortcut | null> => {
        if (visit.type === 'service') return { ...visit, name: visit.id };
        try {
          return shortcut(await getContractDetail(user.apiKey, id, visit.id));
        } catch {
          return null;
        }
      })
    ).then(rows => {
      if (!signal.aborted) setVisits(rows.filter(row => row !== null));
    });
    return () => controller.abort();
  }, [id, user.apiKey, user.username, attempt]);
  if (!org) return null;
  const valid = visits.filter(
    item => item.type === 'contract' || directory.services.some(s => s.name === item.id)
  );
  const rows = valid.length ? valid.slice(0, 4) : contracts?.list;
  const { versions, attention } = serviceSummary(directory.services);
  const stats = [
    {
      title: 'Active contracts',
      Icon: FiFileText,
      path: '/contracts/dashboard?status=active',
      value: contracts?.total,
    },
    {
      title: 'Services',
      Icon: FiLayers,
      path: '/services',
      value: directory.loading || directory.error ? undefined : directory.services.length,
    },
    {
      title: 'Active pricing versions',
      Icon: FiGitBranch,
      path: '/services',
      value: directory.loading || directory.error ? undefined : versions,
    },
  ];
  return (
    <>
      {location.state?.fromOrganizations && user.role === 'ADMIN' && (
        <Link
          className="back-link text-link cursor-pointer"
          state={{ restore: true }}
          to={backToList('/organizations', location.state.fromOrganizations)}
        >
          <FiArrowLeft />
          Back to organizations
        </Link>
      )}
      <div className="page-heading">
        <div className="flex items-center gap-3">
          <OrganizationMark logo={org.logo} icon={org.icon} name={org.name} className="size-12" />
          <div>
            <div className="flex flex-wrap items-center gap-1">
              <h1>{org.name}</h1>
              <div className="flex items-center">
                <SaveLocation />
              </div>
            </div>
            <div className="flex flex-wrap gap-x-4 text-sm">
              <Link className="text-link cursor-pointer" to="/members">
                Members
              </Link>
              <Link className="text-link cursor-pointer" to="/organization-settings">
                Settings
              </Link>
            </div>
          </div>
        </div>
        <Link
          className="btn btn-primary cursor-pointer"
          to="/contracts/dashboard"
          state={{ focusSearch: true }}
        >
          <FiSearch />
          Find contract
        </Link>
      </div>
      {contracts?.total === 0 && !directory.error && !directory.loading && (
        <section className="panel mb-5 p-5">
          <h2>Set up your workspace</h2>
          <p className="mt-1 text-(--sub)">
            Start with a pricing, subscribe a customer and verify access before integrating SPACE.
          </p>
          <div className="mt-4 flex flex-wrap gap-4">
            <Link to="/services" className="text-link cursor-pointer">
              1. {versions ? 'Review pricing' : 'Add a service'}
            </Link>
            <Link to="/contracts/dashboard" className="text-link cursor-pointer">
              2. Create a contract
            </Link>
            <Link to="/playground" className="text-link cursor-pointer">
              3. Test access
            </Link>
            <Link to="/api-keys" className="text-link cursor-pointer">
              4. Connect your app
            </Link>
          </div>
        </section>
      )}
      {attention.map(service => (
        <div
          key={service.name}
          className="panel mb-5 flex flex-wrap items-center gap-4 p-5 bg-[var(--warm)]"
        >
          <FiAlertTriangle className="text-xl text-[var(--down)]" />
          <div className="min-w-0 flex-1 basis-52">
            <strong className="break-words">
              {service.name} · Synchronization {service.sphere?.status}
            </strong>
            <p className="mt-1 text-[13px]">
              Check the latest sync with SPHERE before changing pricing versions.
            </p>
          </div>
          <Link
            className="btn btn-secondary cursor-pointer"
            to={'/services/' + encodeURIComponent(service.name)}
          >
            Review <FiArrowRight />
          </Link>
        </div>
      ))}
      {(failed || directory.error) && (
        <p role="alert" className="mb-4">
          Some workspace data is unavailable.{' '}
          <button
            className="text-link cursor-pointer"
            onClick={() => {
              if (failed) {
                setFailed(false);
                setAttempt(n => n + 1);
              }
              if (directory.error) directory.reload();
            }}
          >
            Try again
          </button>
        </p>
      )}
      <div className="overview-stats panel">
        {stats.map(({ title, Icon, path, value }) => (
          <Link key={title} to={path} className="overview-stat cursor-pointer">
            <span>
              <Icon />
              {title}
            </span>
            <strong>{value?.toLocaleString('en') ?? '—'}</strong>
            <FiArrowUpRight />
          </Link>
        ))}
      </div>
      <div className="overview-panels">
        <section className="panel">
          <div className="panel-heading">
            <h2>Services</h2>
            <Link className="text-link cursor-pointer" to="/services">
              View all <FiArrowRight />
            </Link>
          </div>
          {directory.services.length ? (
            <ServiceRows
              ids={directory.services.map(s => s.name)}
              limit={10}
              page={1}
              services={directory.services.slice(0, 4)}
            />
          ) : (
            <p className="p-5">
              {directory.loading
                ? 'Loading services…'
                : directory.error
                  ? 'Services unavailable'
                  : 'No services yet.'}
            </p>
          )}
        </section>
        <section className="panel">
          <div className="panel-heading">
            <h2>{valid.length ? 'Pick up where you left off' : 'Active contracts'}</h2>
            {valid.length ? (
              <FiClock />
            ) : (
              <Link className="text-link cursor-pointer" to="/contracts/dashboard?status=active">
                View all <FiArrowRight />
              </Link>
            )}
          </div>
          {rows?.length ? (
            rows.map(row => (
              <Link
                className="resource-row cursor-pointer"
                key={row.type + row.id}
                to={
                  (row.type === 'service' ? '/services/' : '/contracts/') +
                  encodeURIComponent(row.id)
                }
              >
                <span className="resource-icon">
                  {row.type === 'service' ? <FiLayers /> : <FiFileText />}
                </span>
                <span className="min-w-0 flex-1">
                  <strong className="block truncate">{row.name}</strong>
                  <small className="truncate">
                    {row.type === 'service' ? 'Service' : 'Contract · ' + row.id}
                  </small>
                </span>
                <FiChevronRight />
              </Link>
            ))
          ) : (
            <p className="p-5">
              {failed
                ? 'Contracts unavailable'
                : contracts
                  ? 'No active contracts.'
                  : 'Loading contracts…'}
            </p>
          )}
        </section>
      </div>
    </>
  );
}
