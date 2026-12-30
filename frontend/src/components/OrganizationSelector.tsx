import { useEffect, useState, useRef } from 'react';
import { FiArrowRight, FiCheck, FiPlus, FiSearch, FiX, FiStar } from 'react-icons/fi';
import { Link, useLocation, useNavigate } from 'react-router';
import useAuth from '@/hooks/useAuth';
import { useOrganization } from '@/hooks/useOrganization';
import { useShortcuts, type Shortcut } from '@/hooks/useShortcuts';
import {
  navigationFor,
  workspaceUrl,
  workspaceRoute,
  switchPath,
  detailName,
} from '@/lib/navigation';
import { canManage } from '@/lib/workspace';
import { getServicePage } from '@/api/services/servicesApi';
import { contactName, contractId } from '@/lib/contracts';
import { getContracts } from '@/api/contracts/contractsApi';
import OrganizationMark from './organizations/OrganizationMark';

interface Props {
  search: boolean;
  onClose: () => void;
  onCreate: () => void;
  onAction: (action: 'contract' | 'service') => void;
}
type Result = Shortcut & { action?: () => void };
export default function OrganizationSelector({ search, onClose, onCreate, onAction }: Props) {
  const { currentOrganization: org, organizations } = useOrganization();
  const { user } = useAuth();
  const { pathname, search: query } = useLocation();
  const { favorites, recent } = useShortcuts();
  const navigate = useNavigate();
  const [text, setText] = useState('');
  const [all, setAll] = useState(false);
  const [remote, setRemote] = useState<Result[]>([]);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const [index, setIndex] = useState(0);
  const results = useRef<HTMLDivElement>(null);
  const term = text.trim().toLowerCase();
  const matches = (label: string) => label.toLowerCase().includes(term);
  const id = org?.id;
  useEffect(() => {
    setLoading(false);
    setFailed(false);
    setRemote([]);
    setIndex(0);
    if (!search || !id || !term) return;
    const controller = new AbortController();
    const { signal } = controller;
    const queue = organizations
      .filter(o => o.id === id || all)
      .sort((a, b) => Number(b.id === id) - Number(a.id === id));
    setLoading(true);
    async function worker(single = false) {
      while (queue.length && !signal.aborted) {
        const o = queue.shift()!;
        const [services, contracts] = await Promise.allSettled([
          getServicePage(user.apiKey, o.id, { name: term, limit: 5 }, signal),
          getContracts(user.apiKey, o.id, { search: term, limit: 5 }, undefined, signal),
        ]);
        if (signal.aborted) return;
        if (services.status === 'rejected' || contracts.status === 'rejected') setFailed(true);
        const suffix = all ? ' · ' + o.name : '';
        const found = [
          ...(services.status === 'fulfilled' ? services.value : []).map(s => ({
            label: s.name,
            path: workspaceUrl(o.id, '/services/' + encodeURIComponent(s.name)),
            type: 'Service' + suffix,
          })),
          ...(contracts.status === 'fulfilled' ? contracts.value.data : []).map(c => ({
            label: contactName(c) + ' · ' + contractId(c),
            path: workspaceUrl(o.id, '/contracts/' + encodeURIComponent(contractId(c))),
            type: 'Contract' + suffix,
          })),
        ];
        if (found.length) setRemote(previous => [...previous, ...found]);
        if (single) return;
      }
    }
    const timer = setTimeout(async () => {
      // Keep the active workspace first. Limit subsequent requests to two organizations at a time.
      if (all) await worker(true);
      void Promise.all([worker(), worker()]).then(() => {
        if (!signal.aborted) setLoading(false);
      });
    }, 280);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [term, user.apiKey, id, organizations, search, all]);
  const path = workspaceRoute(pathname).path;
  const detail = detailName(path);
  const commands: Result[] = [];
  if (
    org &&
    canManage(user, org) &&
    (!workspaceRoute(pathname).orgId || workspaceRoute(pathname).orgId === org.id)
  ) {
    commands.push(
      {
        label: 'Add service',
        path: 'add-service',
        type: 'Create · ' + org.name,
        action: () => onAction('service'),
      },
      {
        label: 'Create contract',
        path: 'add-contract',
        type: 'Create · ' + org.name,
        action: () => onAction('contract'),
      }
    );
  }
  if (detail && path.startsWith('/services/')) {
    const filters = new URLSearchParams({ service: detail });
    commands.push(
      {
        label: 'Contracts for ' + detail,
        path: workspaceUrl(id, '/contracts/dashboard?' + filters),
        type: 'Related',
      },
      {
        label: 'Analyze ' + detail,
        path: workspaceUrl(id, '/contracts/dashboard?' + filters + '&view=analysis'),
        type: 'Related',
      }
    );
  }
  if (detail)
    commands.push({
      label: 'Copy link to ' + detail,
      path: 'copy',
      type: 'Action',
      action: () => {
        void navigator.clipboard
          .writeText(location.href)
          .catch(() => window.prompt('Copy this link', location.href));
        onClose();
      },
    });
  const links: Result[] = search
    ? [
        ...(!term ? recent.map(i => ({ ...i, type: 'Recent · ' + i.type })) : []),
        ...commands.filter(i =>
          matches(
            i.label +
              ' ' +
              i.type +
              (i.path === 'add-service'
                ? ' Create service'
                : i.path === 'add-contract'
                  ? ' Add contract'
                  : '')
          )
        ),
        ...favorites.filter(i => matches(i.label) && !recent.some(r => !term && r.path === i.path)),
        ...navigationFor(user.role)
          .filter(i => matches(i.label))
          .map(i => ({ ...i, path: workspaceUrl(id, i.path), type: i.group })),
      ]
    : [];
  const pinned = (orgId: string) => favorites.some(f => f.path === workspaceUrl(orgId, '/'));
  const orgs = (!search || term ? organizations.filter(o => matches(o.name)) : []).sort(
    (a, b) => Number(pinned(b.id)) - Number(pinned(a.id))
  );
  const switchTo = (orgId: string) => workspaceUrl(orgId, switchPath(pathname, query));
  const active = Math.min(index, links.length + orgs.length + remote.length - 1);
  function row(i: number) {
    return {
      className: 'switch-row cursor-pointer',
      'data-result': i,
      'data-current': active === i,
    };
  }
  return (
    <>
      <div className="flex items-center justify-between gap-2 pb-4">
        <h2 id="switch-title">{search ? 'Search SPACE' : 'Switch organization'}</h2>
        <button className="icon-button cursor-pointer" onClick={onClose} aria-label="Close">
          <FiX />
        </button>
      </div>
      <label className="search-input">
        <FiSearch aria-hidden />
        <input
          autoFocus
          type="search"
          aria-label="Search"
          value={text}
          maxLength={256}
          placeholder={search ? 'Pages, actions, services, contracts…' : 'Find an organization…'}
          onChange={e => setText(e.target.value)}
          onKeyDown={e => {
            if (e.nativeEvent.isComposing) return;
            const count = links.length + orgs.length + remote.length;
            if (!count) return;
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
              e.preventDefault();
              const i = (active + (e.key === 'ArrowDown' ? 1 : -1) + count) % count;
              setIndex(i);
              results.current
                ?.querySelector('[data-result="' + i + '"]')
                ?.scrollIntoView({ block: 'nearest' });
            } else if (e.key === 'Enter') {
              e.preventDefault();

              results.current
                ?.querySelector<HTMLElement>('[data-result="' + active + '"]')
                ?.click();
            }
          }}
        />
      </label>
      {search && organizations.length > 1 && (
        <label className="mt-3 flex cursor-pointer items-center gap-2 text-sm">
          <input type="checkbox" checked={all} onChange={e => setAll(e.target.checked)} />
          Search resources across all organizations
        </label>
      )}
      <span className="sr-only" role="status">
        {[...links, ...orgs.map(o => ({ label: o.name })), ...remote][active]?.label}
      </span>
      <div className="switch-results" ref={results}>
        {links.map((item, i) =>
          item.action ? (
            <button key={item.path} {...row(i)} onClick={item.action}>
              <FiPlus />
              <span className="flex-1 truncate">{item.label}</span>
              <small>{item.type}</small>
            </button>
          ) : (
            <Link key={item.path + item.type} to={item.path} {...row(i)} onClick={onClose}>
              <FiArrowRight />
              <span className="flex-1 truncate">{item.label}</span>
              <small>{item.type}</small>
            </Link>
          )
        )}
        {orgs.map((o, i) => (
          <button
            key={o.id}
            type="button"
            {...row(links.length + i)}
            onClick={() => {
              onClose();
              navigate(switchTo(o.id), {
                state:
                  pathname === '/organizations' ? { fromOrganizations: pathname + query } : null,
              });
            }}
          >
            <OrganizationMark logo={o.logo} icon={o.icon} name={o.name} />
            <span className="flex-1 truncate">{o.name}</span>
            {pinned(o.id) && <FiStar />}
            {o.default && <small>Default</small>}
            {o.id === id && <FiCheck aria-label="Current organization" />}
          </button>
        ))}
        {remote.map((item, i) => (
          <Link
            key={item.path}
            to={item.path}
            {...row(links.length + orgs.length + i)}
            onClick={onClose}
          >
            <FiArrowRight />
            <span className="flex-1 truncate">{item.label}</span>
            <small>{item.type}</small>
          </Link>
        ))}
        {loading && <p role="status">Searching…</p>}
        {failed && <p role="alert">Some results are unavailable. Try again.</p>}
        {!loading && !failed && active < 0 && (
          <p className="py-6 text-center" role="status">
            No results found.
          </p>
        )}
      </div>
      {!search && (
        <button className="btn btn-primary mt-4 cursor-pointer" onClick={onCreate}>
          <FiPlus />
          Create organization
        </button>
      )}
    </>
  );
}
