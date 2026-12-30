import { SaveLocation } from '@/components/Shortcuts';
import CustomSelect from '../../components/CustomSelect';
import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { FiChevronLeft, FiChevronRight, FiPlus } from 'react-icons/fi';
import ServicesFilters from '@/components/services-filters';
import ServiceRows from '@/components/services/ServiceRows';
import AddServiceModal from '@/components/AddServiceModal';
import { useServiceDirectory } from '@/hooks/useServiceDirectory';
import { useOrganization } from '@/hooks/useOrganization';
import useAuth from '@/hooks/useAuth';
import { canManage } from '@/lib/workspace';
import type { Service, ServiceQueryFilters } from '@/types/Services';

export default function ServicesPage() {
  const { user } = useAuth();
  const { currentOrganization } = useOrganization();
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const [adding, setAdding] = useState(false);
  const disabled = params.get('status') === 'disabled';
  const { services, loading, error, reload } = useServiceDirectory(disabled);
  const name = params.get('name') ?? '';
  const order = params.get('order') === 'desc' ? 'desc' : 'asc';
  const limit = [5, 10, 20, 50].find(n => n === Number(params.get('limit'))) ?? 10;
  const filtered = services.filter(s => s.name.toLowerCase().includes(name.toLowerCase().trim()));
  if (order === 'desc') filtered.reverse();
  const pages = Math.max(1, Math.ceil(filtered.length / limit));
  const page = Math.min(pages, Math.max(1, parseInt(params.get('page') || '') || 1));
  const filters = { name, order, limit, page, disabled } as const;
  function update(next: ServiceQueryFilters) {
    const query = new URLSearchParams();
    if (next.name) query.set('name', next.name);
    if (next.disabled) query.set('status', 'disabled');
    if (next.order === 'desc') query.set('order', 'desc');
    if (next.limit && next.limit !== 10) query.set('limit', String(next.limit));
    if (next.page && next.page > 1) query.set('page', String(next.page));
    setParams(query, { replace: true });
  }
  function close(created?: Service) {
    setAdding(false);
    if (created) navigate('/services/' + encodeURIComponent(created.name));
  }
  return (
    <>
      <div className="page-heading">
        <div>
          <div className="flex flex-wrap items-center gap-1">
            <h1>Services</h1>
            <div className="flex items-center">
              <SaveLocation />
            </div>
          </div>
          <p>Pricing versions and synchronization for {currentOrganization?.name}</p>
        </div>
        {currentOrganization && canManage(user, currentOrganization) && (
          <button className="btn btn-primary cursor-pointer" onClick={() => setAdding(true)}>
            <FiPlus />
            Add service
          </button>
        )}
      </div>
      <AddServiceModal open={adding} onClose={close} />
      <section className="panel">
        <ServicesFilters filters={filters} setFilters={update} />
        {loading ? (
          <p className="p-8" role="status">
            Loading services…
          </p>
        ) : error ? (
          <p className="p-8" role="alert">
            Unable to load services.{' '}
            <button className="text-link cursor-pointer" onClick={reload}>
              Try again
            </button>
          </p>
        ) : !filtered.length ? (
          <div className="px-5 py-12 text-center">
            <h2>{name || disabled ? 'No matching services' : 'No services yet'}</h2>
            {name || disabled ? (
              <button className="text-link cursor-pointer" onClick={() => update({})}>
                Clear filters
              </button>
            ) : (
              <p className="mt-2">
                A manager can add a service from a pricing file, a URL or SPHERE.
              </p>
            )}
          </div>
        ) : (
          <>
            <ServiceRows
              ids={filtered.map(s => s.name)}
              page={page}
              limit={limit}
              services={filtered.slice((page - 1) * limit, page * limit)}
            />
            <div className="pagination">
              <span>
                {filtered.length} {filtered.length === 1 ? 'service' : 'services'}
              </span>
              <div>
                <button
                  className="icon-button cursor-pointer"
                  aria-label="Previous page"
                  onClick={() => update({ ...filters, page: page - 1 })}
                  disabled={page <= 1}
                >
                  <FiChevronLeft />
                </button>
                <CustomSelect
                  className="cursor-pointer rounded-lg border px-2"
                  aria-label="Page"
                  value={page}
                  onValueChange={nextValue => update({ ...filters, page: Number(nextValue) })}
                >
                  {Array.from({ length: pages }, (_, i) => (
                    <option key={i} value={i + 1}>
                      {i + 1} / {pages}
                    </option>
                  ))}
                </CustomSelect>
                <button
                  className="icon-button cursor-pointer"
                  aria-label="Next page"
                  onClick={() => update({ ...filters, page: page + 1 })}
                  disabled={page >= pages}
                >
                  <FiChevronRight />
                </button>
              </div>
            </div>
          </>
        )}
      </section>
    </>
  );
}
