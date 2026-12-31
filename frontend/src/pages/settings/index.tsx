import { IdentityAvatar } from '@/components/auth/identity-avatar/IdentityAvatar';
import { useShortcuts } from '@/hooks/useShortcuts';
import { Link } from 'react-router';
import { FiX } from 'react-icons/fi';
import { useOrganization } from '@/hooks/useOrganization';
import { workspaceRoute } from '@/lib/navigation';
import { useNavigate } from 'react-router';
import { useState } from 'react';
import { FiLogOut } from 'react-icons/fi';
import ScoretechConnection from '@/components/auth/ScoretechConnection';
import SphereSignIn from '@/components/auth/SphereSignIn';
import useAuth from '@/hooks/useAuth';

export default function SettingsPage() {
  const { favorites, toggle, busy, error: syncError, retry } = useShortcuts();
  const { organizations } = useOrganization();
  const { user, logout, config } = useAuth();
  const [signingOut, setSigningOut] = useState(false);
  const [error, setError] = useState('');

  async function signOut() {
    setSigningOut(true);
    setError('');
    try {
      await logout();
      navigate('/', { replace: true });
    } catch {
      setError('Could not sign out. Please try again.');
    } finally {
      setSigningOut(false);
    }
  }

  const navigate = useNavigate();
  const name = user.displayName || user.identityAlias || user.username;
  return (
    <>
      <div className="page-heading">
        <div>
          <h1>Profile settings</h1>
        </div>
        <button
          className="btn btn-secondary cursor-pointer"
          onClick={signOut}
          disabled={signingOut}
        >
          <FiLogOut />
          {signingOut ? 'Signing out…' : 'Sign out'}
        </button>
      </div>
      {error && (
        <p className="mb-4 text-(--red)" role="alert">
          {error}
        </p>
      )}
      <div className="grid min-w-0 gap-5 [&_section>div]:flex-wrap">
        <section className="panel p-5">
          <h2>Account</h2>
          <div className="mt-5 flex items-center gap-3">
            <IdentityAvatar className="account-mark" fallback={Array.from(name)[0]?.toUpperCase()} />
            <div className="min-w-0">
              <p className="font-semibold">{name}</p>
              <p className="mt-1 text-(--sub)">
                @{user.identityAlias || user.username} ·{' '}
                {user.role === 'ADMIN' ? 'Platform administrator' : 'User'}
              </p>
            </div>
          </div>
        </section>
        <section className="panel p-5">
          <h2>Favorites and saved views</h2>
          <p className="mt-1 mb-4 text-(--sub)">Synced across devices signed in to this account.</p>
          {syncError && (
            <p role="alert">
              {syncError}{' '}
              <button onClick={retry} className="text-link cursor-pointer">
                Retry
              </button>
            </p>
          )}
          {!syncError && !favorites.length && (
            <p className="text-(--sub)">
              {busy
                ? 'Syncing…'
                : 'Use the star in the header to save a workspace, record or filtered view.'}
            </p>
          )}
          {favorites.map(item => (
            <div key={item.path} className="flex items-center gap-3 border-t border-(--rule) py-2">
              <Link className="min-w-0 flex-1 cursor-pointer hover:text-(--brand)" to={item.path}>
                <strong className="block truncate">{item.label}</strong>
                <span className="text-sm text-(--sub)">
                  {item.type} ·{' '}
                  {
                    organizations.find(o => o.id === workspaceRoute(item.path.split('?')[0]).orgId)
                      ?.name
                  }
                </span>
              </Link>
              <button
                className="icon-button cursor-pointer"
                aria-label={'Remove ' + item.label}
                disabled={busy}
                onClick={() => void toggle(item)}
              >
                <FiX />
              </button>
            </div>
          ))}
        </section>
        {config.provider === 'local' ? (
          <SphereSignIn mode="link" />
        ) : (
          <ScoretechConnection accountUrl={config.accountUrl} />
        )}
      </div>
    </>
  );
}
