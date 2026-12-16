const { test } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const { randomBytes } = require('node:crypto');

const resources = [
  ['/subjects', 'GET'], ['/subjects/1', 'GET'], ['/subjects', 'POST'],
  ['/subjects/1', 'PUT'], ['/subjects/1', 'DELETE'], ['/assignments', 'GET'], ['/assignments/1', 'GET'],
  ['/assignments', 'POST'], ['/assignments/1', 'PUT'], ['/assignments/1', 'DELETE'], ['/today', 'GET'],
  ['/demo/students', 'GET'], ['/assignments/1/results', 'POST'], ['/assignments/1/my-result', 'GET'], ['/my-results', 'GET'],
];

// No PostgreSQL/Mongo connection and no writes are needed to verify route registration.
test('Catalog is off by default on PostgreSQL and absent on Mongo even with flag enabled', async (t) => {
  process.env.JWT_SECRET = randomBytes(32).toString('hex');
  process.env.DATABASE_URL = 'postgres://unused@127.0.0.1:1/unused_test';
  // The project's .env may opt in locally. Prevent dotenv from restoring that flag in this process.
  t.mock.method(require('dotenv'), 'config', () => ({}));
  delete process.env.GRADEBOOK_DEMO_CATALOG;
  const { sequelize } = require('../models');
  t.after(() => sequelize.close());
  const postgres = require('../server');
  process.env.GRADEBOOK_DEMO_CATALOG = 'true';
  const mongo = require('../server-mongo');
  for (const app of [postgres, mongo]) {
    const server = app.listen(0, '127.0.0.1');
    t.after(() => new Promise((resolve) => server.close(resolve)));
    await once(server, 'listening');
    const base = `http://127.0.0.1:${server.address().port}`;
    for (const [path, method] of resources) {
      const reply = await fetch(base + path, { method });
      assert.equal(reply.status, 404, `${method} ${path}`);
      assert.deepEqual(await reply.json(), { error: 'Route not found' });
    }
    const grades = await fetch(`${base}/grades`);
    assert.equal(grades.status, 401);
    await grades.text();
    assert.equal((await (await fetch(base)).json()).resource, '/grades');
  }
});
