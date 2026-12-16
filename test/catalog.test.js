const { test } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const { randomUUID, randomBytes } = require('node:crypto');
const { isolatedDatabaseUrl } = require('./isolated-database');
require('dotenv').config();

const databaseUrl = process.env.TEST_DATABASE_URL;
const resources = [['/subjects', 'GET'], ['/subjects/1', 'GET'], ['/subjects', 'POST'],
  ['/subjects/1', 'PUT'], ['/subjects/1', 'DELETE'], ['/assignments', 'GET'], ['/assignments/1', 'GET'],
  ['/assignments', 'POST'], ['/assignments/1', 'PUT'], ['/assignments/1', 'DELETE'], ['/today', 'GET']];

async function start(app, t) {
  const server = app.listen(0, '127.0.0.1');
  t.after(() => new Promise((resolve) => server.close(resolve)));
  await once(server, 'listening');
  return `http://127.0.0.1:${server.address().port}`;
}

function requester(base) {
  return async (path, { method = 'GET', token, body } = {}) => {
    const url = base + path;
    const response = await fetch(url, {
      method,
      headers: { ...(token && { Authorization: `Bearer ${token}` }),
        ...(body !== undefined && { 'Content-Type': 'application/json' }) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await response.text();
    return { url, status: response.status, headers: response.headers, text, body: text ? JSON.parse(text) : null };
  };
}

function expectStatus(reply, status) {
  assert.equal(reply.status, status, `${reply.url}: ${reply.text}`);
}

function expectError(reply, status, code) {
  expectStatus(reply, status);
  assert.equal(reply.body.code, code);
  assert.equal(typeof reply.body.error, 'string');
  assert.ok(reply.body.error.trim());
}

function expectCreated(reply, collection, data) {
  expectStatus(reply, 201);
  const { id } = reply.body;
  assert.ok(Number.isInteger(id) && id > 0);
  assert.deepEqual(reply.body, { id, ...data });
  const location = reply.headers.get('location');
  assert.ok(location);
  for (const prefix of ['', '/api']) {
    const url = new URL(location, new URL(prefix + collection, reply.url));
    assert.equal(url.origin, new URL(reply.url).origin);
    assert.equal(url.pathname, `${prefix}${collection}/${id}`);
  }
  return id;
}

function expectDeleted(reply) {
  expectStatus(reply, 204);
  assert.equal(reply.text, '');
}

test('PostgreSQL destructive-suite URL guard accepts only literal loopback test databases', () => {
  assert.equal(isolatedDatabaseUrl('postgresql://u:p@127.0.0.1:15432/catalog_test').pathname, '/catalog_test');
  for (const url of [
    'postgres://u:p@192.168.0.106/catalog_test', 'postgres://localhost/catalog_test',
    'postgres://127.0.0.1/gradebook', 'postgres://127.0.0.1/catalog_test/other',
    'postgres://127.0.0.1/catalog_test?host=192.168.0.106', 'postgres://127.0.0.1/catalog_test#x',
    'postgres://127.0.0.1/catalog_test%2Fother', 'postgres://127.0.0.1,192.168.0.106/catalog_test',
    'postgres://127.0.0.1@192.168.0.106/catalog_test', 'mongodb://127.0.0.1/catalog_test', 'not-a-url',
  ]) assert.throws(() => isolatedDatabaseUrl(url), { name: 'AssertionError' });
});

test('Enabled catalog HTTP integration with a migrated, isolated PostgreSQL database', {
  skip: !databaseUrl && 'Set TEST_DATABASE_URL to a migrated literal loopback database ending in _test',
  timeout: 30_000,
}, async (t) => {
  const uri = isolatedDatabaseUrl(databaseUrl);
  process.env.DATABASE_URL = uri.href;
  process.env.GRADEBOOK_DEMO_CATALOG = 'true';
  process.env.JWT_SECRET = randomBytes(32).toString('hex');
  const { sequelize, User, Subject, Assignment, Sequelize } = require('../models');
  const label = `Catalog ${randomUUID()}`;
  const emails = ['reader', 'admin'].map((role) => `${role}-${randomUUID()}@example.com`);
  const { Op } = Sequelize;
  let verifiedDatabase = false;
  t.after(async () => {
    try {
      if (verifiedDatabase) {
        const where = { name: { [Op.iLike]: `${label}%` } };
        const subjects = await Subject.findAll({ where, attributes: ['id'] });
        await Assignment.destroy({ where: { subjectId: subjects.map(({ id }) => id) } });
        await Subject.destroy({ where });
        await User.destroy({ where: { email: emails } });
      }
    } finally {
      await sequelize.close();
    }
  });
  const [[{ database }]] = await sequelize.query('SELECT current_database() AS database');
  assert.equal(database, uri.pathname.slice(1));
  verifiedDatabase = true;
  const app = require('../server');
  const request = requester(await start(app, t));
  const password = 'CatalogPass123!';
  async function user(email, promote) {
    const credentials = { email, password };
    const registered = await request('/auth/register', { method: 'POST', body: credentials });
    expectStatus(registered, 201);
    assert.equal(registered.body.role, 'user');
    assert.equal(registered.body.passwordHash, undefined);
    if (promote) await User.update({ role: 'admin' }, { where: { id: registered.body.id } });
    const login = await request('/auth/login', { method: 'POST', body: credentials });
    expectStatus(login, 200);
    assert.ok(login.body.token);
    return login.body.token;
  }
  const reader = await user(emails[0], false);
  const admin = await user(emails[1], true);
  const read = (path) => request(path, { token: reader });
  const write = (path, method, body) => request(path, { method, body, token: admin });

  await t.test('all catalog routes require Bearer; only admins can write', async () => {
    for (const [path, method] of resources) {
      expectStatus(await request(path, { method }), 401);
      if (method !== 'GET') expectStatus(await request(path, { method, token: reader }), 403);
    }
    expectStatus(await request('/subjects', { token: 'invalid-token' }), 401);
    assert.ok(Array.isArray((await read('/subjects')).body));
    assert.ok(Array.isArray((await read('/assignments')).body));
    expectStatus(await request('/today?unexpected=1'), 401);
    expectStatus(await request('/subjects?unexpected=1', { method: 'POST', token: reader }), 403);
    for (const path of ['/subjects?unexpected=1', '/subjects/1?unexpected=1', '/today?unexpected=1',
      '/assignments?unexpected=1', '/assignments?subjectId=1&subjectId=2', '/assignments/1?subjectId=1']) {
      expectError(await read(path), 400, 'INVALID_INPUT');
    }
    expectError(await write('/subjects?unexpected=1', 'POST', { name: `${label} Invalid query` }), 400, 'INVALID_INPUT');
  });

  await t.test('subjects: CRUD, duplicate names regardless of case, input and absent resource errors', async () => {
    let name = `${label} Mathematics`;
    expectError(await write('/subjects', 'POST', { name: ' ' }), 400, 'INVALID_INPUT');
    expectError(await write('/subjects', 'POST', {}), 400, 'INVALID_INPUT');
    const id = expectCreated(await write('/subjects', 'POST', { name }), '/subjects', { name });
    const path = `/subjects/${id}`;
    expectError(await write('/subjects', 'POST', { name: name.toUpperCase() }), 409, 'DUPLICATE_SUBJECT');
    assert.deepEqual((await read(path)).body, { id, name });
    assert.ok((await read('/subjects')).body.some((subject) => subject.id === id && subject.name === name));
    const otherName = `${label} History`;
    const otherId = expectCreated(await write('/subjects', 'POST', { name: otherName }), '/subjects', { name: otherName });
    expectError(await write(path, 'PUT', { name: otherName.toLowerCase() }), 409, 'DUPLICATE_SUBJECT');
    name = `${label} Geometry`;
    const updated = await write(path, 'PUT', { name });
    expectStatus(updated, 200);
    assert.deepEqual(updated.body, { id, name });
    assert.equal((await Subject.findByPk(id)).name, name);
    expectDeleted(await write(path, 'DELETE'));
    assert.equal(await Subject.findByPk(id), null);
    expectError(await read(path), 404, 'NOT_FOUND');
    expectError(await write(path, 'PUT', { name }), 404, 'NOT_FOUND');
    expectError(await write(path, 'DELETE'), 404, 'NOT_FOUND');
    expectError(await read('/subjects/NaN'), 400, 'INVALID_INPUT');
    expectDeleted(await write(`/subjects/${otherId}`, 'DELETE'));
  });

  await t.test('assignments: CRUD, persistence, (dueDate,id) order, filters and subject delete restriction', async () => {
    async function subject(suffix) {
      const data = { name: `${label} ${suffix}` };
      return expectCreated(await write('/subjects', 'POST', data), '/subjects', data);
    }
    const subjectId = await subject('Physics');
    const otherSubjectId = await subject('Literature');
    const row = { subjectId, title: 'Read chapter 4', description: 'Pages 30–42', dueDate: '2028-02-29' };
    for (const invalid of [
      { ...row, title: '  ' }, { ...row, subjectId: 'not-an-id' }, { ...row, dueDate: '2027-02-29' },
      { ...row, dueDate: '2028-02-29T00:00:00Z' }, { ...row, dueDate: '2028-2-29' },
    ]) expectError(await write('/assignments', 'POST', invalid), 400, 'INVALID_INPUT');
    expectError(await read('/assignments?subjectId=bad'), 400, 'INVALID_INPUT');
    const late = expectCreated(await write('/assignments', 'POST', row), '/assignments', row);
    const first = { ...row, dueDate: '2028-02-28', title: 'Earlier assignment' };
    const early = expectCreated(await write('/assignments', 'POST', first), '/assignments', first);
    const sameDay = { ...row, subjectId: otherSubjectId, title: 'Same day, other subject' };
    const tied = expectCreated(await write('/assignments', 'POST', sameDay), '/assignments', sameDay);
    const ordered = (await read('/assignments')).body.filter(({ id }) => [late, early, tied].includes(id));
    assert.deepEqual(ordered, [{ id: early, ...first }, { id: late, ...row }, { id: tied, ...sameDay }]);
    assert.deepEqual((await read(`/assignments?subjectId=${subjectId}`)).body, [{ id: early, ...first }, { id: late, ...row }]);
    assert.deepEqual((await read(`/assignments?subjectId=${otherSubjectId}`)).body, [{ id: tied, ...sameDay }]);
    const path = `/assignments/${late}`;
    const deletedSubjectData = { name: `${label} Removed subject` };
    const deletedSubject = expectCreated(await write('/subjects', 'POST', deletedSubjectData), '/subjects', deletedSubjectData);
    expectDeleted(await write(`/subjects/${deletedSubject}`, 'DELETE'));
    const missingReference = { ...row, subjectId: deletedSubject };
    expectError(await write('/assignments', 'POST', missingReference), 404, 'NOT_FOUND');
    expectError(await write(path, 'PUT', missingReference), 404, 'NOT_FOUND');
    assert.deepEqual((await read(path)).body, { id: late, ...row });
    expectError(await write(`/subjects/${subjectId}`, 'DELETE'), 409, 'SUBJECT_IN_USE');
    assert.equal((await read(path)).body.subjectId, subjectId);
    const newRow = { subjectId: otherSubjectId, title: 'Reassigned', description: 'New details', dueDate: '2028-03-01' };
    const updated = await write(path, 'PUT', newRow);
    expectStatus(updated, 200);
    assert.deepEqual(updated.body, { id: late, ...newRow });
    assert.deepEqual((await read(path)).body, { id: late, ...newRow });
    const saved = await Assignment.findByPk(late);
    for (const [key, value] of Object.entries(newRow)) assert.equal(saved.get(key), value);
    expectDeleted(await write(path, 'DELETE'));
    assert.equal(await Assignment.findByPk(late), null);
    expectError(await read(path), 404, 'NOT_FOUND');
    expectError(await write(path, 'PUT', newRow), 404, 'NOT_FOUND');
    expectError(await write(path, 'DELETE'), 404, 'NOT_FOUND');
    expectError(await read('/assignments/NaN'), 400, 'INVALID_INPUT');
    expectDeleted(await write(`/assignments/${early}`, 'DELETE'));
    expectDeleted(await write(`/subjects/${subjectId}`, 'DELETE'));
    expectDeleted(await write(`/assignments/${tied}`, 'DELETE'));
    expectDeleted(await write(`/subjects/${otherSubjectId}`, 'DELETE'));
  });

  await t.test('PostgreSQL constraints protect concurrent subject names and references', async () => {
    const name = `${label} Concurrent`;
    const [winner, duplicate] = (await Promise.all([
      write('/subjects', 'POST', { name }), write('/subjects', 'POST', { name: name.toUpperCase() }),
    ])).sort((a, b) => a.status - b.status);
    expectStatus(winner, 201);
    expectError(duplicate, 409, 'DUPLICATE_SUBJECT');
    const { id: subjectId } = winner.body;
    const matchingSubjects = await Subject.findAll({ where: { name: { [Op.iLike]: name } } });
    assert.deepEqual(matchingSubjects.map(({ id }) => id), [subjectId]);

    const row = { subjectId, title: 'Concurrent assignment', description: '', dueDate: '2028-01-01' };
    const [created, deleted] = await Promise.all([
      write('/assignments', 'POST', row), write(`/subjects/${subjectId}`, 'DELETE'),
    ]);
    const survivingSubject = await Subject.findByPk(subjectId);
    const survivingAssignments = await Assignment.findAll({ where: { subjectId } });
    if (created.status === 201) {
      const id = expectCreated(created, '/assignments', row);
      expectError(deleted, 409, 'SUBJECT_IN_USE');
      assert.equal(survivingSubject.id, subjectId);
      assert.deepEqual(survivingAssignments.map((assignment) => assignment.toJSON()), [{ id, ...row }]);
    } else {
      expectError(created, 404, 'NOT_FOUND');
      expectDeleted(deleted);
      assert.equal(survivingSubject, null);
      assert.deepEqual(survivingAssignments, []);
    }
  });

  await t.test('Today uses Minsk calendar day and includes exactly today through today+7', async (subtest) => {
    const data = { name: `${label} Calendar` };
    const subjectId = expectCreated(await write('/subjects', 'POST', data), '/subjects', data);
    const byDay = new Map();
    for (const dueDate of ['2028-01-08', '2027-12-31', '2028-01-01', '2028-01-09', '2028-01-04']) {
      const row = { subjectId, title: `Calendar ${dueDate}`, description: 'Boundary test', dueDate };
      byDay.set(dueDate, { id: expectCreated(await write('/assignments', 'POST', row), '/assignments', row), ...row });
    }
    // UTC is still December 31; midnight has already passed in Minsk.
    subtest.mock.timers.enable({ apis: ['Date'], now: Date.parse('2027-12-31T21:05:00Z') });
    try {
      // Login under the same test clock: real tokens otherwise expire before this fixed date.
      const login = await request('/auth/login', { method: 'POST', body: { email: emails[0], password } });
      expectStatus(login, 200);
      const today = await request('/today', { token: login.body.token });
      expectStatus(today, 200);
      assert.equal(today.headers.get('cache-control'), 'no-store');
      const { assignments } = today.body;
      assert.ok(Array.isArray(assignments));
      assert.deepEqual(today.body, { date: '2028-01-01', timeZone: 'Europe/Minsk', assignments });
      assert.ok(assignments.every(({ dueDate }) => dueDate >= '2028-01-01' && dueDate <= '2028-01-08'));
      assert.deepEqual(assignments.filter((row) => row.subjectId === subjectId),
        ['2028-01-01', '2028-01-04', '2028-01-08'].map((day) => byDay.get(day)));

      // Runner-local data is optional and must not change the catalog window or caching.
      for (const announcement of [{ title: 'Reminder', text: 'Check the deadlines.' },
        { title: 'Calendar reminder', text: 'Review the next assignment.', subjectId }]) {
        app.locals.demoWeekAnnouncement = announcement;
        const reply = await request('/today', { token: login.body.token });
        expectStatus(reply, 200);
        assert.equal(reply.headers.get('cache-control'), 'no-store');
        assert.deepEqual(reply.body, { ...today.body, announcement });
      }
      delete app.locals.demoWeekAnnouncement;
      assert.deepEqual((await request('/today', { token: login.body.token })).body, today.body);
    } finally {
      delete app.locals.demoWeekAnnouncement;
      subtest.mock.timers.reset();
    }
  });
});
