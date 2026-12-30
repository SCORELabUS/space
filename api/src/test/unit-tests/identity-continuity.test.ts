import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createHash } from 'node:crypto';
import {
  ScoretechIdentityService,
  IdentityError,
} from '../../main/services/identity/ScoretechIdentityService';

const mocks = vi.hoisted(() => ({ resolve: vi.fn() }));
vi.mock('../../main/config/container', () => ({ default: { resolve: mocks.resolve } }));
const issuer = 'https://login.example/realm';
const entries = new Map<string, unknown>();
const cache = {
  get: async (k: string) => entries.get(k),
  set: async (k: string, v: unknown) => entries.set(k, v),
  setIfAbsent: async (k: string, v: unknown) => {
    if (entries.has(k)) return false;
    entries.set(k, v);
    return true;
  },
  replaceIfCurrent: async (k: string, old: unknown, next?: { value: unknown }) => {
    if (entries.get(k) !== old) return false;
    if (next) entries.set(k, next.value);
    else entries.delete(k);
    return true;
  },
};
const account = { id: 'one', username: 'test', role: 'USER' };
const users = { findByScoretechIdentity: async () => account };
const exchange = vi.fn();
function client() {
  const service = new ScoretechIdentityService();
  Object.assign(service, { exchange });
  return service;
}
const hour = 3600000;
const key = 'sso:scoretech:session:' + createHash('sha256').update('browser').digest('hex');

describe('SCORETech session continuity', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.stubEnv('SPACE_FRONTEND_URL', 'https://space.example/');
    vi.stubEnv('SCORETECH_IDENTITY_ISSUER', issuer);
    vi.stubEnv('SCORETECH_IDENTITY_CLIENT_ID', 'space');
    vi.stubEnv('SCORETECH_IDENTITY_CLIENT_SECRET', 'fixture');
    vi.stubEnv('SCORETECH_LEGACY_PASSWORD_LOGIN', 'false');
    entries.clear();
    entries.set(key, {
      issuer,
      subject: 'sub',
      userId: 'one',
      refreshToken: 'initial',
      verifiedUntil: Date.now() + 60000,
      expiresAt: Date.now() + 30 * 24 * hour,
    });
    mocks.resolve.mockImplementation(name => (name === 'cacheService' ? cache : users));
    exchange.mockReset().mockImplementation(async () => ({
      subject: 'sub',
      refreshToken: 'rotated',
      verifiedUntil: Date.now() + 60000,
      lifetime: 30 * 86400,
    }));
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });
  it('resumes overnight, coalesces requests and extends both server and browser expiry', async () => {
    const service = client();
    const extend = vi.fn();
    vi.setSystemTime(Date.now() + 14 * hour);
    const results = await Promise.all(
      Array.from({ length: 12 }, () => service.authenticate('browser', extend))
    );
    expect(results.every(r => r?.id === account.id)).toBe(true);
    expect(extend).toHaveBeenCalledWith(30 * 24 * hour);
    expect(exchange).toHaveBeenCalledTimes(1);
    expect(entries.get(key)).toMatchObject({
      expiresAt: Date.now() + 30 * 24 * hour,
      refreshToken: 'rotated',
    });
    vi.setSystemTime(Date.now() + 2 * hour);
    await service.authenticate('browser');
    expect(exchange.mock.calls[1][0].refresh_token).toBe('rotated');
  });
  it('waits for rotation on another instance', async () => {
    vi.setSystemTime(Date.now() + 4 * hour);
    const results = await Promise.all([
      client().authenticate('browser'),
      client().authenticate('browser'),
    ]);
    expect(results.every(r => r?.id === account.id)).toBe(true);
    expect(exchange).toHaveBeenCalledTimes(1);
  });
  it('keeps the session on a provider outage but removes it on confirmed rejection', async () => {
    const service = client();
    vi.setSystemTime(Date.now() + hour);
    exchange
      .mockRejectedValueOnce(new IdentityError('unavailable'))
      .mockRejectedValueOnce(new IdentityError('invalid'));
    await expect(service.authenticate('browser')).rejects.toThrow();
    expect(entries.has(key)).toBe(true);
    expect(await service.authenticate('browser')).toBeNull();
    expect(entries.has(key)).toBe(false);
  });
});
