import { useEffect, useRef, useState } from 'react';
import { FiBell, FiCheck, FiClock, FiRefreshCw, FiPieChart, FiArrowRight } from 'react-icons/fi';
import Link from './WorkspaceLink';
import { useOrganization } from '@/hooks/useOrganization';
import { useInbox } from '@/hooks/useInbox';
import { describe, destination } from '@/lib/notices';

export default function Connection() {
  const org = useOrganization().currentOrganization;
  const { items, unread, error, writeError, mark, refresh } = useInbox();
  const [open, show] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    function outside(e: Event) {
      if (!root.current?.contains(e.target as Node)) show(false);
    }
    function escape(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        show(false);
        button.current?.focus();
      }
    }
    document.addEventListener('pointerdown', outside);
    document.addEventListener('focusin', outside);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('focusin', outside);
      document.removeEventListener('keydown', escape);
    };
  }, [open]);
  return (
    <div className="relative" ref={root}>
      <button
        ref={button}
        className="icon-button relative cursor-pointer"
        aria-label="Open notifications"
        title="Notifications"
        aria-expanded={open}
        aria-controls={open ? 'notification-list' : undefined}
        onClick={() => {
          if (!open) refresh();
          show(!open);
        }}
      >
        <FiBell />
        {unread.length > 0 && (
          <span className="absolute top-1 right-1 size-2 rounded-full bg-(--brand) ring-2 ring-(--sheet)">
            <span className="sr-only">{unread.length} unread</span>
          </span>
        )}
      </button>
      {open && (
        <section
          id="notification-list"
          aria-label="Notifications"
          className="panel fixed inset-x-3 top-15 z-50 flex max-h-[min(32rem,calc(100dvh-5rem))] flex-col overflow-hidden text-sm text-(--ink) shadow-xl sm:absolute sm:inset-x-auto sm:top-full sm:right-0 sm:mt-2 sm:w-96 motion-safe:animate-[inbox-in_150ms_ease-out]"
        >
          <div className="flex items-center justify-between gap-3 border-b border-(--rule) px-4 py-3">
            <div className="min-w-0">
              <h2 className="font-semibold">
                Notifications{' '}
                {unread.length > 0 && <span className="ml-1 text-(--brand)">{unread.length}</span>}
              </h2>
              <p className="truncate text-xs text-(--sub)">{org?.name}</p>
            </div>
            {unread.length > 0 && (
              <button
                className="text-link shrink-0 cursor-pointer text-xs"
                onClick={() => {
                  button.current?.focus();
                  void mark();
                }}
              >
                Mark all as read
              </button>
            )}
          </div>
          {writeError && (
            <p className="p-3" role="alert">
              Could not save read status. Try again.
            </p>
          )}
          {error && (
            <button className="cursor-pointer p-3 text-(--down)" onClick={refresh}>
              Unable to refresh · Retry
            </button>
          )}
          <div className="divide-y divide-(--rule) overflow-y-auto overscroll-contain">
            {!org ? (
              <p className="p-5">Select an organization to see its notifications.</p>
            ) : !items && !error ? (
              <p className="p-5">Checking for alerts…</p>
            ) : items?.length === 0 ? (
              <p className="p-5">No active alerts.</p>
            ) : (
              items?.slice(0, 15).map(a => {
                const Icon = { sync: FiRefreshCw, expiry: FiClock, quota: FiPieChart }[a.kind];
                return (
                  <div key={a.id} className="flex items-center pr-2 hover:bg-(--hover)">
                    <Link
                      to={destination(a)}
                      onClick={() => {
                        show(false);
                        if (!a.read) void mark([a]);
                      }}
                      className="flex min-w-0 flex-1 cursor-pointer items-start gap-3 px-4 py-3"
                    >
                      <Icon className="mt-1 shrink-0 text-(--sub)" />
                      <div className="min-w-0 wrap-anywhere">
                        <strong className={a.read ? 'font-medium' : 'font-semibold'}>
                          {a.target}
                        </strong>
                        <p className="text-xs leading-5 text-(--sub)">{describe(a)}</p>
                        <time dateTime={a.detectedAt} className="text-xs text-(--sub)">
                          Detected{' '}
                          {new Date(a.detectedAt).toLocaleString('en-GB', {
                            day: 'numeric',
                            month: 'short',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </time>
                      </div>
                    </Link>
                    {!a.read && (
                      <button
                        className="icon-button group cursor-pointer"
                        aria-label={'Mark as read · ' + a.target}
                        title="Mark as read"
                        onClick={() => {
                          button.current?.focus();
                          void mark([a]);
                        }}
                      >
                        <span className="size-2 rounded-full bg-(--brand) group-hover:hidden group-focus-visible:hidden" />
                        <FiCheck className="hidden group-hover:block group-focus-visible:block" />
                      </button>
                    )}
                  </div>
                );
              })
            )}
          </div>
          {org && (
            <Link
              className="text-link flex cursor-pointer items-center justify-center gap-2 border-t border-(--rule) p-3"
              to="/activity?tab=notifications"
              onClick={() => show(false)}
            >
              View all notifications <FiArrowRight />
            </Link>
          )}
        </section>
      )}
      {error && !open && (
        <p
          role="status"
          className="fixed bottom-4 left-1/2 z-40 -translate-x-1/2 rounded-lg bg-(--warm) px-4 py-2 text-(--down) shadow-md"
        >
          {navigator.onLine
            ? 'Notifications unavailable. Retrying…'
            : 'Offline · Waiting for connection'}
        </p>
      )}
    </div>
  );
}
