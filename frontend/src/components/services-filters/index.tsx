import CustomSelect from '../CustomSelect';
import { FiSearch } from 'react-icons/fi';
import type { ServiceQueryFilters } from '@/types/Services';

interface Props {
  readonly filters: ServiceQueryFilters;
  readonly setFilters: (next: ServiceQueryFilters) => void;
}

export default function ServicesFilters({ filters, setFilters }: Props) {
  const update = (values: ServiceQueryFilters) => setFilters({ ...filters, ...values, page: 1 });
  return (
    <form className="filter-strip" onSubmit={event => event.preventDefault()}>
      <label className="search-input">
        <FiSearch />
        <input
          type="search"
          value={filters.name ?? ''}
          aria-label="Service name"
          placeholder="Search services"
          onChange={event => update({ name: event.target.value })}
        />
      </label>
      <CustomSelect
        id="service-status"
        aria-label="Status"
        value={filters.disabled ? 'disabled' : 'active'}
        onValueChange={nextValue => update({ disabled: nextValue === 'disabled' })}
      >
        <option value="active">Active</option>
        <option value="disabled">Disabled</option>
      </CustomSelect>
      <CustomSelect
        aria-label="Order"
        value={filters.order}
        onValueChange={nextValue => update({ order: nextValue as 'asc' | 'desc' })}
      >
        <option value="asc">Name A–Z</option>
        <option value="desc">Name Z–A</option>
      </CustomSelect>
      <CustomSelect
        aria-label="Services per page"
        value={filters.limit}
        onValueChange={nextValue => update({ limit: Number(nextValue) })}
      >
        {[5, 10, 20, 50].map(n => (
          <option key={n} value={n}>
            {n} per page
          </option>
        ))}
      </CustomSelect>
    </form>
  );
}
