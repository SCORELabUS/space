import Connection from '@/components/Connection';
import useAuth from '@/hooks/useAuth';
import { useWorkspaceRoute, useListScroll } from '@/hooks/useWorkspaceRoute';
import { InboxContext, useInboxState } from '@/hooks/useInbox';
import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router';
import Link from '@/components/WorkspaceLink';
import {
  FiChevronDown,
  FiChevronRight,
  FiMenu,
  FiMoon,
  FiSearch,
  FiSidebar,
  FiSun,
} from 'react-icons/fi';
import Sidebar from './components/sidebar';
import OrganizationSelector from '@/components/OrganizationSelector';
import CreateOrganizationModal from '@/components/CreateOrganizationModal';
import { useSettings } from '@/contexts/settings';
import { useOrganization } from '@/hooks/useOrganization';
import { currentDestination, workspaceUrl, backToList, detailName } from '@/lib/navigation';

const AddServiceModal = lazy(() => import('@/components/AddServiceModal'));
const CreateContract = lazy(() => import('@/components/contracts/CreateContract'));

type Panel = 'navigation' | 'switch' | 'search' | 'create' | null;
export default function LoggedLayout() {
  const { pathname, state, search } = useLocation();
  const version = pathname.includes('/services/')
    ? new URLSearchParams(search).get('version')
    : null;
  const { user } = useAuth();
  const navigate = useNavigate();
  const [command, setCommand] = useState<'contract' | 'service' | null>(null);
  useEffect(() => {
    setCommand(null);
  }, [pathname]);
  const { path, pending, inaccessible } = useWorkspaceRoute();
  useListScroll(user.username);
  const detail = detailName(path);
  const { currentOrganization } = useOrganization();
  const [compact, setCompact] = useState(() => localStorage.getItem('space:compact') === '1');
  const [panel, setPanel] = useState<Panel>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const { darkMode, setDarkMode } = useSettings();
  const destination = currentDestination(pathname);
  const global = ['Account', 'Administration'].includes(destination.group);
  const close = () => {
    const element = dialog.current;
    if (
      panel !== 'navigation' ||
      !element?.open ||
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      setPanel(null);
      return;
    }
    if (element.classList.contains('leaving')) return;
    element.classList.add('leaving');
    const finish = () => {
      element.classList.remove('leaving');
      setPanel(current => (current === 'navigation' ? null : current));
    };
    const animation = element
      .getAnimations()
      .find(a => a instanceof CSSAnimation && a.animationName === 'slide-out');
    if (animation) void animation.finished.then(finish, finish);
    else finish();
  };
  const pick = () => setPanel('switch');

  useEffect(() => {
    const element = dialog.current!;
    if (panel && panel !== 'create') {
      if (!element.open) element.showModal();
      if (panel === 'navigation') element.focus({ preventScroll: true });
      else element.querySelector('input')?.focus();
    } else element.close();
  }, [panel]);
  useEffect(() => {
    function handle(event: KeyboardEvent) {
      if (!(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== 'k') return;
      event.preventDefault();
      if (!document.querySelector('dialog[open], [aria-modal=true], .fixed.inset-0'))
        setPanel('search');
    }
    window.addEventListener('keydown', handle);
    return () => window.removeEventListener('keydown', handle);
  }, []);
  useEffect(() => {
    document.title =
      (detail ? detail + ' · ' : '') +
      destination.label +
      (global || !currentOrganization ? '' : ' · ' + currentOrganization.name) +
      ' · SPACE';
  }, [destination, global, currentOrganization, detail]);
  const inbox = useInboxState(currentOrganization?.id, user.apiKey, user.username);
  return (
    <InboxContext.Provider value={inbox}>
      <div className={`console-shell${compact ? ' compact' : ''}`}>
        <a href="#workspace" className="skip-link cursor-pointer">
          Skip to content
        </a>
        <aside className="rail desktop-rail">
          <Sidebar compact={compact} selectOrganization={pick} />
        </aside>
        <div className="console-body">
          <header className="console-header">
            <div className="breadcrumbs">
              <button
                type="button"
                className="desktop-toggle icon-button cursor-pointer"
                aria-label={compact ? 'Expand sidebar' : 'Collapse sidebar'}
                aria-expanded={!compact}
                onClick={() => {
                  localStorage.setItem('space:compact', compact ? '0' : '1');
                  setCompact(!compact);
                }}
              >
                <FiSidebar />
              </button>
              <button
                type="button"
                className="mobile-toggle icon-button cursor-pointer"
                aria-label="Open navigation"
                onClick={() => setPanel('navigation')}
              >
                <FiMenu />
              </button>
              {global ? (
                <span>{destination.group}</span>
              ) : currentOrganization && !inaccessible && !pending ? (
                <div className="org-trail">
                  {path === '/' ? (
                    <button
                      className="org-home cursor-pointer truncate"
                      onClick={pick}
                      aria-haspopup="dialog"
                      title="Switch organization"
                    >
                      <span className="truncate">{currentOrganization.name}</span>
                      <FiChevronDown aria-hidden />
                    </button>
                  ) : (
                    <>
                      <Link
                        className="org-home truncate cursor-pointer"
                        to="/"
                        title={'Overview · ' + currentOrganization.name}
                      >
                        {currentOrganization.name}
                      </Link>
                      <button
                        className="switch-here cursor-pointer"
                        aria-haspopup="dialog"
                        onClick={pick}
                        title="Switch organization"
                        aria-label="Switch organization"
                      >
                        <FiChevronDown />
                      </button>
                    </>
                  )}
                </div>
              ) : (
                <button className="cursor-pointer truncate" onClick={pick}>
                  Choose organization
                </button>
              )}
              {path !== '/' && (
                <>
                  <FiChevronRight />
                  <Link
                    className="cursor-pointer"
                    to={backToList(destination.path, state?.from)}
                    state={{ restore: true }}
                  >
                    {destination.label}
                  </Link>
                </>
              )}
              {detail && (
                <>
                  <FiChevronRight />{' '}
                  {version ? (
                    <>
                      <Link
                        className="crumb-detail truncate cursor-pointer"
                        to={pathname}
                        state={state}
                      >
                        {detail}
                      </Link>
                      <FiChevronRight />
                      <span className="crumb-detail truncate">v{version}</span>
                    </>
                  ) : (
                    <span className="crumb-detail truncate">{detail}</span>
                  )}
                </>
              )}
            </div>
            <div className="flex items-center gap-1 sm:gap-3">
              <button
                className="search-button cursor-pointer"
                title="Search SPACE"
                aria-keyshortcuts="Control+k Meta+k"
                onClick={() => setPanel('search')}
              >
                <FiSearch />
                <span>Search SPACE</span>
                <kbd aria-hidden="true">
                  {/Mac|iPhone|iPad/.test(navigator.platform) ? '⌘' : 'Ctrl'} K
                </kbd>
              </button>
              <Connection key={pathname + currentOrganization?.id} />
              <button
                className="icon-button cursor-pointer"
                aria-label={darkMode ? 'Use light theme' : 'Use dark theme'}
                onClick={() => setDarkMode(!darkMode)}
              >
                {darkMode ? <FiSun /> : <FiMoon />}
              </button>
            </div>
          </header>
          <main tabIndex={-1} id="workspace">
            <div
              className={
                detail
                  ? state?.direction === -1
                    ? 'page-enter detail-return'
                    : 'page-enter detail-enter'
                  : 'page-enter'
              }
              key={pathname + (global ? '' : currentOrganization?.id)}
            >
              {pending && !global ? (
                <p role="status">Loading workspace…</p>
              ) : inaccessible ? (
                <section className="panel p-6">
                  <h1>Organization unavailable</h1>
                  <p className="my-4">Check your access or choose another organization.</p>
                  <button className="btn btn-primary cursor-pointer" onClick={pick}>
                    Choose organization
                  </button>
                </section>
              ) : !currentOrganization && !global ? (
                <div className="panel p-8">
                  <h1>Choose an organization</h1>
                  <p className="mt-2 mb-5">
                    Select a workspace or create one to start managing services.
                  </p>
                  <button className="btn btn-primary cursor-pointer" onClick={pick}>
                    Choose organization
                  </button>
                </div>
              ) : (
                <Suspense fallback={<p role="status">Loading page…</p>}>
                  <Outlet />
                </Suspense>
              )}
            </div>
          </main>
        </div>
        <dialog
          ref={dialog}
          className={panel === 'navigation' ? 'mobile-drawer rail' : 'switch-dialog panel'}
          aria-label={panel === 'navigation' ? 'Navigation' : undefined}
          aria-labelledby={panel === 'navigation' ? undefined : 'switch-title'}
          onCancel={event => {
            event.preventDefault();
            close();
          }}
          onClick={event => {
            if (event.target === event.currentTarget) close();
          }}
        >
          {panel === 'navigation' && <Sidebar close={close} selectOrganization={pick} />}
          {(panel === 'switch' || panel === 'search') && (
            <div className="p-5">
              <OrganizationSelector
                key={panel}
                onAction={action => {
                  close();
                  setCommand(action);
                }}
                search={panel === 'search'}
                onClose={close}
                onCreate={() => setPanel('create')}
              />
            </div>
          )}
        </dialog>
        <Suspense
          fallback={
            <p role="status" className="panel fixed right-5 bottom-5 p-3">
              Opening form…
            </p>
          }
        >
          {command === 'contract' && <CreateContract close={() => setCommand(null)} />}
          {command === 'service' && (
            <AddServiceModal
              open
              onClose={created => {
                setCommand(null);
                if (created)
                  navigate(
                    workspaceUrl(
                      currentOrganization?.id,
                      '/services/' + encodeURIComponent(created.name)
                    )
                  );
              }}
            />
          )}
        </Suspense>
        <CreateOrganizationModal isOpen={panel === 'create'} onClose={close} />
      </div>
    </InboxContext.Provider>
  );
}
