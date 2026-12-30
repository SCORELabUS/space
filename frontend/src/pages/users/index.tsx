import { useState, useEffect } from 'react';
import { FiUserPlus } from 'react-icons/fi';
import useAuth from '@/hooks/useAuth';
import UsersFilters from '@/components/users/UsersFilters';
import UsersList from '@/components/users/UsersList';
import AddUserModal from '@/components/users/AddUserModal';
import { getUsers } from '@/api/users/usersApi';
import type { User } from '@/types/User';

export default function UsersPage() {
  const { user, config } = useAuth();
  const local = config.provider === 'local';
  const [users, setUsers] = useState<User[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [filters, setFilters] = useState({ search: '', pageSize: 10 });
  const [page, setPage] = useState(1);
  const [refresh, setRefresh] = useState(0);
  const [adding, setAdding] = useState(false);
  const [failed, setFailed] = useState(false);
  const [message, setMessage] = useState('');
  const refreshUsers = () => setRefresh(n => n + 1);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setFailed(false);
    const timeout = setTimeout(
      async () => {
        try {
          const response = await getUsers(
            user.apiKey,
            (page - 1) * filters.pageSize,
            filters.pageSize,
            filters.search.trim()
          );
          if (!active) return;
          const rows = response.data ?? [];
          const count = response.pagination?.total ?? rows.length;
          setTotal(count);
          setUsers(rows);
          setPage(Math.min(page, Math.ceil(count / filters.pageSize) || 1));
        } catch {
          if (active) setFailed(true);
        } finally {
          if (active) setLoading(false);
        }
      },
      filters.search ? 250 : 0
    );
    return () => {
      active = false;
      clearTimeout(timeout);
    };
  }, [user.apiKey, filters, page, refresh]);

  return (
    <>
      <div className="page-heading">
        <div>
          <h1>Users</h1>
          <p>
            {local
              ? 'Local accounts and platform roles'
              : 'SCORETech Identity accounts and platform roles'}
          </p>
        </div>
        {local && (
          <button className="btn btn-primary cursor-pointer" onClick={() => setAdding(true)}>
            <FiUserPlus />
            Add user
          </button>
        )}
      </div>
      <section className="panel">
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
          <h2>
            Accounts{' '}
            {!loading && !failed && <span className="ml-1 text-sm text-(--sub)">({total})</span>}
          </h2>
          <UsersFilters filters={filters} setFilters={setFilters} setPage={setPage} />
        </div>
        {message && (
          <p role="status" className="px-5 pb-3 text-(--brand)">
            {message}
          </p>
        )}
        {failed ? (
          <div role="alert" className="p-5">
            <p>Could not load users. Check your access or try again.</p>
            <button className="text-link cursor-pointer" onClick={refreshUsers}>
              Try again
            </button>
          </div>
        ) : (
          <UsersList
            users={users}
            loading={loading}
            page={page}
            setPage={setPage}
            totalPages={Math.ceil(total / filters.pageSize) || 1}
            onUserChanged={refreshUsers}
            notify={setMessage}
          />
        )}
      </section>
      {local && adding && (
        <AddUserModal
          onClose={() => setAdding(false)}
          onUserCreated={() => {
            setMessage('User created.');
            refreshUsers();
          }}
        />
      )}
    </>
  );
}
