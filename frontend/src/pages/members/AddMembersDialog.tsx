import CustomSelect from '../../components/CustomSelect';
import { useEffect, useState } from 'react';
import { FiX } from 'react-icons/fi';
import useAuth from '@/hooks/useAuth';
import { searchUsers } from '@/api/users/usersApi';
import { addMember } from '@/api/organizations/organizationsApi';
import DirectoryDialog from '@/components/organizations/DirectoryDialog';
import type { Organization, OrganizationMember } from '@/types/Organization';

type Candidate = Pick<OrganizationMember, 'username' | 'identityAlias'>;

export default function AddMembersDialog({
  organization,
  roles,
  onChange,
  onClose,
}: {
  organization: Organization;
  roles: OrganizationMember['role'][];
  onChange: (updated: Organization, count: number) => void;
  onClose: () => void;
}) {
  const { user } = useAuth();
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<Candidate[]>([]);
  const [selected, setSelected] = useState<OrganizationMember[]>([]);
  const [searching, setSearching] = useState(false);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const search = query.trim();

  useEffect(() => {
    setResults([]);
    setFailed(false);
    if (search.length < 4) return;
    let active = true;
    setSearching(true);
    const timer = setTimeout(async () => {
      try {
        const response = await searchUsers(user.apiKey, search, 10);
        if (active)
          setResults(
            response.data.filter(
              candidate =>
                candidate.username !== organization.owner &&
                !organization.members.some(member => candidate.username === member.username) &&
                !selected.some(member => candidate.username === member.username)
            )
          );
      } catch {
        if (active) setFailed(true);
      } finally {
        if (active) setSearching(false);
      }
    }, 300);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [search, user.apiKey, selected, organization]);

  async function submit() {
    if (busy || !selected.length) return;
    setBusy(true);
    setError('');
    const remaining: OrganizationMember[] = [];
    let updated: Organization | undefined;
    for (const member of selected) {
      try {
        updated = await addMember(user.apiKey, organization.id, {
          username: member.username,
          role: member.role,
        });
      } catch {
        remaining.push(member);
      }
    }
    if (updated) onChange(updated, selected.length - remaining.length);
    setBusy(false);
    if (!remaining.length) return onClose();
    setSelected(remaining);
    setError(
      `Could not add ${remaining.map(m => m.identityAlias ?? m.username).join(', ')}. Check their roles and try again.`
    );
  }

  return (
    <DirectoryDialog title="Add members" onClose={onClose} busy={busy}>
      <p>
        Add existing users to <strong>{organization.name}</strong> and choose their roles.
      </p>
      <div>
        <label className="grid gap-2 font-medium">
          Search users
          <input
            className="min-w-0 rounded-lg border px-3"
            type="search"
            autoComplete="off"
            value={query}
            disabled={busy}
            onChange={event => setQuery(event.target.value)}
            aria-describedby="member-search-help"
          />
        </label>
        <p id="member-search-help" className="mt-2 text-xs text-(--sub)" role="status">
          {search.length < 4
            ? 'Type at least 4 characters of a username.'
            : searching
              ? 'Searching…'
              : failed
                ? 'Could not search the directory. Edit your search to try again.'
                : results.length === 0
                  ? 'No matching users available to add.'
                  : `${results.length} results`}
        </p>
        {search.length >= 4 && (
          <div className="mt-2 max-h-40 overflow-auto p-1">
            {results.map(candidate => (
              <button
                key={candidate.username}
                disabled={busy}
                className="flex min-h-11 w-full cursor-pointer flex-wrap items-center justify-between gap-1 rounded-md px-2 py-1 text-left hover:bg-(--hover)"
                onClick={() => {
                  setSelected([...selected, { ...candidate, role: 'EVALUATOR' }]);
                  setQuery('');
                }}
              >
                <strong className="[overflow-wrap:anywhere]">
                  {candidate.identityAlias ?? candidate.username}
                </strong>
                {candidate.identityAlias && (
                  <small className="text-(--sub)">{candidate.username}</small>
                )}
              </button>
            ))}
          </div>
        )}
      </div>
      {selected.length > 0 && (
        <div>
          <h3>Selected users ({selected.length})</h3>
          {selected.map(member => (
            <div
              key={member.username}
              className="mt-2 flex flex-wrap items-center justify-between gap-1 border-t border-(--rule) pt-2"
            >
              <span className="[overflow-wrap:anywhere]">
                {member.identityAlias ?? member.username}
              </span>
              <div className="flex items-center gap-2">
                <CustomSelect
                  className="cursor-pointer rounded-lg border px-2"
                  value={member.role}
                  aria-label={`Role for ${member.username}`}
                  disabled={busy}
                  onValueChange={nextValue =>
                    setSelected(
                      selected.map(m =>
                        m === member
                          ? { ...m, role: nextValue as OrganizationMember['role'] }
                          : m
                      )
                    )
                  }
                >
                  {roles.map(role => (
                    <option value={role} key={role}>
                      {role[0] + role.slice(1).toLowerCase()}
                    </option>
                  ))}
                </CustomSelect>
                <button
                  className="icon-button cursor-pointer"
                  aria-label={`Deselect ${member.username}`}
                  disabled={busy}
                  onClick={() => setSelected(selected.filter(m => m !== member))}
                >
                  <FiX />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
      {error && (
        <p role="alert" className="text-(--red)">
          {error}
        </p>
      )}
      {busy && <p role="status">Adding members…</p>}
      <div className="flex flex-wrap justify-end gap-2">
        <button className="btn btn-secondary cursor-pointer" disabled={busy} onClick={onClose}>
          Cancel
        </button>
        <button
          className="btn btn-primary cursor-pointer"
          disabled={busy || !selected.length}
          onClick={submit}
        >
          {selected.length
            ? `Add ${selected.length} member${selected.length === 1 ? '' : 's'}`
            : 'Add members'}
        </button>
      </div>
    </DirectoryDialog>
  );
}
