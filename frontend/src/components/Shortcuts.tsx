import { useState } from 'react';
import { Link, useLocation } from 'react-router';
import { FiClock, FiStar, FiX, FiLink } from 'react-icons/fi';
import { useShortcuts } from '@/hooks/useShortcuts';
import { useOrganization } from '@/hooks/useOrganization';
import { currentDestination, detailName, workspaceRoute } from '@/lib/navigation';
import DirectoryDialog from './organizations/DirectoryDialog';

export function Shortcuts({ close }: { close?: () => void }) {
  const { favorites, recent, toggle, busy } = useShortcuts();
  const { organizations } = useOrganization();
  const [error, setError] = useState(false);
  return (
    <>
      {[
        { name: 'Favorites', items: favorites, Icon: FiStar },
        { name: 'Recent', items: recent, Icon: FiClock },
      ].map(
        ({ name, items, Icon }) =>
          items.length > 0 && (
            <details key={name} className="rail-shortcuts">
              <summary className="rail-link cursor-pointer" title={name}>
                <Icon />
                <span>{name}</span>
              </summary>
              {items.map(item => {
                const org = organizations.find(
                  o => o.id === workspaceRoute(item.path.split('?')[0]).orgId
                );
                return (
                  <div className="flex items-center" key={item.path}>
                    <Link
                      className="rail-link min-w-0 flex-1 cursor-pointer"
                      to={item.path}
                      onClick={close}
                    >
                      <span className="truncate">
                        {item.label}
                        <small className="block truncate">
                          {item.type}
                          {item.type !== 'Organization' && ' · ' + org?.name}
                        </small>
                      </span>
                    </Link>
                    {name === 'Favorites' && (
                      <button
                        className="icon-button cursor-pointer"
                        aria-label={'Remove ' + item.label + ' from favorites'}
                        disabled={busy}
                        onClick={async () => setError(!(await toggle(item)))}
                      >
                        <FiX />
                      </button>
                    )}
                  </div>
                );
              })}
            </details>
          )
      )}
      {error && <p role="alert">Could not update favorites.</p>}
    </>
  );
}

export function SaveLocation() {
  const { pathname, search } = useLocation();
  const { currentOrganization } = useOrganization();
  const { favorites, toggle, busy } = useShortcuts();
  const { path, orgId } = workspaceRoute(pathname);
  const [naming, setNaming] = useState(false);
  const [notice, setNotice] = useState('');
  const detail = detailName(path);
  const list = ['/contracts/dashboard', '/services'].includes(path);
  if (!orgId || orgId !== currentOrganization?.id || (!list && !detail && path !== '/'))
    return null;
  const view = list && !!search;
  const url = pathname + search;
  const saved = favorites.some(item => item.path === url);
  const action = saved ? 'Remove from favorites' : view ? 'Save view' : 'Add to favorites';
  const label = detail || (list ? currentDestination(path).label : currentOrganization.name);
  async function save(title: string) {
    const ok = await toggle({
      label: title,
      path: url,
      type: view ? 'Saved view' : path === '/' ? 'Organization' : currentDestination(path).label,
    });
    if (ok) setNaming(false);
    setNotice(ok ? '' : 'Could not update favorites.');
  }
  return (
    <>
      <button
        className={view ? 'save-view cursor-pointer' : 'icon-button cursor-pointer'}
        disabled={busy}
        title={action}
        aria-label={action}
        aria-pressed={saved}
        onClick={() => (view && !saved ? setNaming(true) : save(label))}
      >
        <FiStar fill={saved ? 'currentColor' : 'none'} />
        {view && <span className="hidden lg:inline">{saved ? 'Saved' : 'Save view'}</span>}
      </button>
      <button
        className="icon-button cursor-pointer"
        aria-label="Copy link"
        title="Copy link"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(window.location.href);
            setNotice('Link copied');
          } catch {
            setNotice('Copy the address from your browser.');
          }
        }}
      >
        <FiLink />
      </button>
      {notice && (
        <button
          role="status"
          className="panel fixed top-16 right-4 z-50 cursor-pointer px-4 py-3"
          onClick={() => setNotice('')}
        >
          {notice} ×
        </button>
      )}
      {naming && (
        <DirectoryDialog title="Save view" onClose={() => setNaming(false)}>
          <form
            className="grid gap-4"
            onSubmit={e => {
              e.preventDefault();
              const value = String(new FormData(e.currentTarget).get('title')).trim();
              if (value) save(value);
            }}
          >
            <label className="grid gap-2">
              View name
              <input
                name="title"
                required
                maxLength={70}
                pattern=".*\S.*"
                defaultValue={label + ' · ' + currentOrganization.name}
              />
            </label>
            <p className="text-(--sub)">
              Syncs these filters across devices signed in to your SPACE account.
            </p>
            {notice && <p role="alert">{notice}</p>}
            <button disabled={busy} className="btn btn-primary cursor-pointer">
              Save view
            </button>
          </form>
        </DirectoryDialog>
      )}
    </>
  );
}
