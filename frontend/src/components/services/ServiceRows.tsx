import { workspaceRoute } from '@/lib/navigation';
import { useLocation } from 'react-router';
import Link from '@/components/WorkspaceLink';
import { FiAlertCircle, FiArrowRight, FiCheckCircle, FiClock, FiLayers } from 'react-icons/fi';
import type { RetrievedService } from '@/types/Services';

function SyncBadge({ service }: { service: RetrievedService }) {
  if (service.disabled) return <span className="status-tag neutral">Disabled</span>;
  if (service.source !== 'sphere') return <span className="status-tag neutral">Manual</span>;
  const status = service.sphere?.status;
  const warning = status === 'blocked' || status === 'degraded';
  return (
    <span className={`status-tag capitalize${warning ? ' attention' : ''}`}>
      {warning ? <FiAlertCircle /> : status === 'ready' ? <FiCheckCircle /> : <FiClock />}
      {status || 'SPHERE'}
    </span>
  );
}

export default function ServiceRows({
  services,
  ids,
  page,
  limit,
}: {
  services: RetrievedService[];
  ids: string[];
  page: number;
  limit: number;
}) {
  const location = useLocation();
  const { orgId, path } = workspaceRoute(location.pathname);
  const sequence = { page, limit, orgId, ids, total: ids.length };
  return (
    <>
      {services.map(service => {
        const active = Object.keys(service.activePricings ?? {}).length;
        const archived = Object.keys(service.archivedPricings ?? {}).length;
        return (
          <Link
            key={service.name}
            className="resource-row cursor-pointer"
            to={'/services/' + encodeURIComponent(service.name)}
            state={{ from: path + location.search, sequence }}
          >
            <span className="resource-icon">
              <FiLayers />
            </span>
            <span className="min-w-0 flex-1">
              <strong className="block truncate">{service.name}</strong>
              <small>
                {service.source === 'sphere' && 'SPHERE · '}
                {active} active {active === 1 ? 'version' : 'versions'} · {archived} archived
              </small>
            </span>
            <SyncBadge service={service} />
            <FiArrowRight aria-hidden />
          </Link>
        );
      })}
    </>
  );
}
