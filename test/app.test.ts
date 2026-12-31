import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { loadConfig } from '../src/config.ts';
import { startTestApp } from './helpers.ts';

let app: Awaited<ReturnType<typeof startTestApp>>;
before(async () => {
  app = await startTestApp();
});
after(() => app.stop());

test('health check answers', async () => {
  const res = await fetch(`${app.url}/health`);
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { status: 'ok' });
});

test('the server refuses to start with a short login secret', () => {
  assert.throws(() => loadConfig({ MONGODB_URI: 'mongodb://x', JWT_SECRET: 'short' }), /JWT_SECRET/);
});
