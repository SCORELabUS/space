import CustomSelect from '../CustomSelect';
import { FiSearch } from 'react-icons/fi';

type Filters = { search: string; pageSize: number };

export default function UsersFilters({
  filters,
  setFilters,
  setPage,
}: {
  filters: Filters;
  setFilters: (next: Filters) => void;
  setPage: (page: number) => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-3">
      <label className="search-input min-w-0 flex-1 basis-40">
        <FiSearch aria-hidden="true" />
        <input
          type="search"
          aria-label="Search by username"
          placeholder="Search by username"
          value={filters.search}
          onChange={event => {
            setFilters({ ...filters, search: event.target.value });
            setPage(1);
          }}
        />
      </label>
      <label className="flex items-center gap-2 text-(--sub)">
        Rows
        <CustomSelect
          className="cursor-pointer rounded-lg border px-2"
          value={filters.pageSize}
          onValueChange={nextValue => {
            setFilters({ ...filters, pageSize: Number(nextValue) });
            setPage(1);
          }}
        >
          {[5, 10, 20, 50].map(size => (
            <option value={size} key={size}>
              {size}
            </option>
          ))}
        </CustomSelect>
      </label>
    </div>
  );
}
