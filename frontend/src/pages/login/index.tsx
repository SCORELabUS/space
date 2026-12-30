import ScoretechSignIn from '@/components/auth/ScoretechSignIn';
import SphereSignIn from '@/components/auth/SphereSignIn';
import { useEffect, useState } from 'react';
import { signInTarget } from '@/lib/navigation';
import { Link, useLocation, useNavigate } from 'react-router';
import SpaceCard from '@/components/space-card';
import AccessLayout from '@/layouts/background';
import useAuth from '@/hooks/useAuth';
import FormError from '@/components/FormError';

export default function LoginPage() {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [showLegacy, setShowLegacy] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const { login, config } = useAuth();
  const navigate = useNavigate();
  const target = signInTarget(useLocation().state?.from);
  const managed = config.provider === 'scoretech';
  const legacyEnabled = managed && config.legacyPasswordLogin;
  useEffect(() => {
    document.title = 'Sign in · SPACE';
  }, []);

  async function handleLogin(event: React.FormEvent) {
    event.preventDefault();
    if (signingIn) return;
    setError('');
    setSigningIn(true);
    try {
      await login(username, password);
      if (target !== '/') navigate(target, { replace: true });
    } catch (error) {
      setError(
        managed || (error as Error).message.toLowerCase().includes('unauthorized')
          ? (error as Error).message
          : 'Sign-in failed. Check your credentials and try again.'
      );
    } finally {
      setSigningIn(false);
    }
  }

  return (
    <AccessLayout>
      <SpaceCard>
        <div>
          <h1>Sign in to SPACE</h1>
          <p className="mt-2 text-(--sub)">
            {managed
              ? 'Use your SCORETech Identity account.'
              : 'Access your organizations, services and contracts.'}
          </p>
        </div>
        {managed && (
          <div className="grid gap-2">
            <ScoretechSignIn target={target} allowLegacy={legacyEnabled} />
            {legacyEnabled && (
              <button
                type="button"
                aria-expanded={showLegacy}
                aria-controls="space-password-form"
                className="text-link cursor-pointer"
                disabled={signingIn}
                onClick={() => {
                  setShowLegacy(value => !value);
                  setPassword('');
                  setError('');
                }}
              >
                {showLegacy ? 'Hide password sign-in' : 'Use an existing SPACE password'}
              </button>
            )}
          </div>
        )}
        {(!managed || (legacyEnabled && showLegacy)) && (
          <form id="space-password-form" onSubmit={handleLogin}>
            {!managed && <SphereSignIn />}
            <FormError message={error} />
            <label htmlFor="username">
              Username
              <input
                id="username"
                name="username"
                required
                autoComplete="username"
                value={username}
                onChange={e => setUsername(e.target.value)}
              />
            </label>
            <label htmlFor="password">
              Password
              <input
                id="password"
                name="password"
                required
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={e => setPassword(e.target.value)}
              />
            </label>
            <button
              className="btn btn-primary mt-1 cursor-pointer"
              type="submit"
              disabled={signingIn}
            >
              {signingIn ? 'Signing in…' : 'Sign in'}
            </button>
          </form>
        )}
        {!managed && (
          <p className="access-footer">
            New to SPACE?{' '}
            <Link className="text-link cursor-pointer" to="/register">
              Create an account
            </Link>
          </p>
        )}
      </SpaceCard>
    </AccessLayout>
  );
}
