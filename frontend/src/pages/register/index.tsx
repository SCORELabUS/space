import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import SpaceCard from '@/components/space-card';
import AccessLayout from '@/layouts/background';
import FormError from '@/components/FormError';
import { registerUser } from '@/api/users/usersApi';
import useAuth from '@/hooks/useAuth';

export default function RegisterPage() {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [created, setCreated] = useState(false);
  const { login } = useAuth();
  const navigate = useNavigate();
  useEffect(() => {
    document.title = 'Create an account · SPACE';
  }, []);

  async function register(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const fields = new FormData(event.currentTarget);
    const username = String(fields.get('username')).trim();
    const password = String(fields.get('password'));
    if (username.length < 3) return setError('Username must be at least 3 characters.');
    if (password.length < 5 || /\s/.test(password))
      return setError('Use at least 5 characters without spaces.');
    if (password !== fields.get('confirm-password')) return setError('Passwords do not match.');
    setError('');
    setBusy(true);
    try {
      await registerUser({ username, password });
      setCreated(true);
      await login(username, password);
      navigate('/', { replace: true });
    } catch {
      setError(
        'Could not create your account. Check that the username is available and try again.'
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <AccessLayout>
      <SpaceCard>
        <h1>Create an account</h1>
        {created ? (
          <p role="status">{busy ? 'Signing you in…' : 'Account created. Sign in to continue.'}</p>
        ) : (
          <form onSubmit={register}>
            <FormError message={error} />
            <label htmlFor="username">
              Username
              <input
                id="username"
                name="username"
                autoComplete="username"
                required
                minLength={3}
                maxLength={30}
              />
            </label>
            <label htmlFor="password">
              Password
              <input
                id="password"
                name="password"
                type="password"
                autoComplete="new-password"
                required
                minLength={5}
                aria-describedby="password-help"
              />
              <small id="password-help" className="font-normal text-(--sub)">
                At least 5 characters, without spaces.
              </small>
            </label>
            <label htmlFor="confirm-password">
              Confirm password
              <input
                id="confirm-password"
                name="confirm-password"
                type="password"
                autoComplete="new-password"
                required
              />
            </label>
            <button type="submit" className="btn btn-primary mt-1 cursor-pointer" disabled={busy}>
              {busy ? 'Creating account…' : 'Create account'}
            </button>
          </form>
        )}
        <p className="access-footer">
          {!created && 'Already have an account? '}
          <Link className="text-link cursor-pointer" to="/">
            Sign in
          </Link>
        </p>
      </SpaceCard>
    </AccessLayout>
  );
}
