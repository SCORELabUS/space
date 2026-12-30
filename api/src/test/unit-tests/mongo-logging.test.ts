import { afterEach, describe, expect, it, vi } from 'vitest';
import mongoose from 'mongoose';
import { initMongoose } from '../../main/config/mongoose';

const uri = 'mongodb://fixture:secret-fixture@localhost:27017/example';
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe('MongoDB startup diagnostics', () => {
  it('passes the URI only to the driver', async () => {
    vi.stubEnv('MONGO_URI', uri);
    const logs = ['log', 'info', 'warn', 'error'].map(method =>
      vi.spyOn(console, method as 'log').mockImplementation(() => {})
    );
    const connect = vi.spyOn(mongoose, 'connect').mockResolvedValue(mongoose);
    await initMongoose();
    expect(connect).toHaveBeenCalledWith(uri);
    expect(JSON.stringify(logs.map(log => log.mock.calls))).not.toContain('secret-fixture');
  });

  it('retains the driver code without forwarding credentials in errors', async () => {
    vi.stubEnv('MONGO_URI', uri);
    vi.spyOn(mongoose, 'connect').mockRejectedValue(Object.assign(new Error(uri), { code: 18 }));
    const error = await initMongoose().catch((e: Error) => e);
    expect(String(error)).toContain('code 18');
    expect(String(error)).not.toContain('secret-fixture');
  });
});
