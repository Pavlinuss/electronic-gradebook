const { test } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const { randomBytes, randomUUID } = require('node:crypto');
const { isolatedDatabaseUrl } = require('./isolated-database');
require('dotenv').config();

const databaseUrl = process.env.TEST_DATABASE_URL;

test('Assignment results: real PostgreSQL HTTP auth, allowlist, privacy, integrity and legacy isolation', {
  skip: !databaseUrl && 'Set TEST_DATABASE_URL to a migrated literal loopback database ending in _test',
  timeout: 30_000,
}, async (t) => {
  const uri = isolatedDatabaseUrl(databaseUrl);
  process.env.DATABASE_URL = uri.href;
  process.env.GRADEBOOK_DEMO_CATALOG = 'true';
  process.env.JWT_SECRET = randomBytes(32).toString('hex');
  delete process.env.GRADEBOOK_DEMO_STUDENT_IDS;
  const { sequelize, User, Subject, Assignment, AssignmentResult } = require('../models');
  const label = `Results ${randomUUID()}`;
  const emails = ['teacher', 'anna', 'boris', 'outside'].map((role) => `${role}-${randomUUID()}@example.com`);
  const password = 'ResultsPass123!';
  let verifiedDatabase = false;
  let server;
  t.after(async () => {
    if (server) await new Promise((resolve) => server.close(resolve));
    try {
      if (verifiedDatabase) {
        const subject = await Subject.findOne({ where: { name: label } });
        if (subject) {
          const assignments = await Assignment.findAll({ where: { subjectId: subject.id } });
          await AssignmentResult.destroy({ where: { assignmentId: assignments.map(({ id }) => id) } });
          await Assignment.destroy({ where: { subjectId: subject.id } });
          await subject.destroy();
        }
        await User.destroy({ where: { email: emails } });
      }
    } finally {
      await sequelize.close();
    }
  });
  const [[{ database }]] = await sequelize.query('SELECT current_database() AS database');
  assert.equal(database, uri.pathname.slice(1));
  verifiedDatabase = true;
  server = require('../server').listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}`;

  async function request(path, { method = 'GET', token, body } = {}) {
    const response = await fetch(base + path, {
      method,
      headers: { ...(token && { Authorization: `Bearer ${token}` }),
        ...(body !== undefined && { 'Content-Type': 'application/json' }) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const raw = await response.text();
    return { method, path, status: response.status, headers: response.headers, body: raw ? JSON.parse(raw) : null };
  }
  function expect(reply, status, code) {
    assert.equal(reply.status, status, `${reply.method} ${reply.path}: ${JSON.stringify(reply.body)}`);
    if (code !== undefined) {
      assert.equal(reply.body.code, code);
      assert.ok(reply.body.error?.trim());
    }
    if (/^\/demo\/students|^\/my-results|^\/assignments\/[^/]+\/(results|my-result)/.test(reply.path)) {
      assert.equal(reply.headers.get('cache-control'), 'no-store');
    }
    return reply.body;
  }
  async function user(email, promote = false) {
    const credentials = { email, password };
    const { id } = expect(await request('/auth/register', { method: 'POST', body: credentials }), 201);
    if (promote) await User.update({ role: 'admin' }, { where: { id } });
    const { token } = expect(await request('/auth/login', { method: 'POST', body: credentials }), 200);
    assert.ok(token);
    return { id, token, email };
  }
  const admin = await user(emails[0], true);
  const anna = await user(emails[1]);
  const boris = await user(emails[2]);
  const outside = await user(emails[3]);
  const adminRequest = (path, method = 'GET', body) => request(path, { method, body, token: admin.token });
  const { id: subjectId } = expect(await adminRequest('/subjects', 'POST', { name: label }), 201);
  async function addAssignment(title) {
    return expect(await adminRequest('/assignments', 'POST', { subjectId, title, description: '', dueDate: '2028-01-01' }), 201).id;
  }
  const assignmentId = await addAssignment('Results fixture');
  const secondId = await addAssignment('Other results fixture');
  const missingId = await addAssignment('Deleted results fixture');
  expect(await adminRequest(`/assignments/${missingId}`, 'DELETE'), 204);
  const resultPath = `/assignments/${assignmentId}/results`;
  const myResultPath = `/assignments/${assignmentId}/my-result`;
  const postBody = { studentUserId: anna.id, score: 5, explanation: '  Clear proof  ' };
  const read = (path, who) => request(path, { token: who.token });

  await t.test('route-local auth/RBAC and query validation', async () => {
    for (const [path, method] of [['/demo/students', 'GET'], [resultPath, 'POST'], [myResultPath, 'GET'], ['/my-results', 'GET']]) {
      expect(await request(`${path}?studentUserId=${anna.id}`, { method }), 401);
      expect(await request(`${path}?studentUserId=${anna.id}`, { method, token: admin.token }), 400, 'INVALID_INPUT');
    }
    expect(await read('/demo/students?unexpected=1', anna), 403);
    expect(await request(`${resultPath}?unexpected=1`, { method: 'POST', token: anna.token, body: postBody }), 403);
    expect(await read('/assignments/NaN/my-result', anna), 400, 'INVALID_INPUT');
    expect(await read(`/assignments/${missingId}/my-result`, anna), 404, 'NOT_FOUND');
    assert.equal(expect(await read(myResultPath, anna), 200), null);
  });

  await t.test('allowlist fails closed and exposes only ID/label for explicitly eligible users', async () => {
    assert.deepEqual(expect(await adminRequest('/demo/students'), 200), []);
    expect(await adminRequest(resultPath, 'POST', postBody), 404, 'NOT_FOUND');
    process.env.GRADEBOOK_DEMO_STUDENT_IDS = `${anna.id},2147483648`;
    assert.deepEqual(expect(await adminRequest('/demo/students'), 200), []);
    expect(await adminRequest(resultPath, 'POST', postBody), 404, 'NOT_FOUND');
    process.env.GRADEBOOK_DEMO_STUDENT_IDS = ` ${boris.id}, ${admin.id}, ${anna.id}, ${anna.id} `;
    assert.deepEqual(expect(await adminRequest('/demo/students'), 200), [anna.id, boris.id]
      .sort((a, b) => a - b).map((id) => ({ id, label: `Ученик #${id}` })));
    for (const studentUserId of [outside.id, admin.id]) {
      expect(await adminRequest(resultPath, 'POST', { ...postBody, studentUserId }), 404, 'NOT_FOUND');
    }
    expect(await adminRequest(`/assignments/${missingId}/results`, 'POST', postBody), 404, 'NOT_FOUND');
    for (const invalid of [
      { ...postBody, studentUserId: String(anna.id) }, { ...postBody, gradedBy: admin.id },
      { ...postBody, score: '5' }, { ...postBody, score: 1 }, { ...postBody, score: 6 }, { ...postBody, score: 4.5 },
      { ...postBody, explanation: '\t \n' }, { ...postBody, explanation: 'x'.repeat(1001) },
    ]) expect(await adminRequest(resultPath, 'POST', invalid), 400, 'INVALID_INPUT');
  });

  await t.test('one concurrent write wins; each JWT sees only its own result, distinct from legacy grades', async () => {
    const legacy = `/grades?student=${encodeURIComponent(anna.email)}`;
    assert.deepEqual(expect(await read(legacy, anna), 200), []);
    const replies = await Promise.all([
      adminRequest(resultPath, 'POST', postBody),
      adminRequest(resultPath, 'POST', { ...postBody, score: 4, explanation: 'Alternate proof' }),
    ]);
    replies.sort((a, b) => a.status - b.status);
    const winner = expect(replies[0], 201);
    expect(replies[1], 409, 'DUPLICATE_RESULT');
    assert.match(winner.gradedAt, /^\d{4}-\d{2}-\d{2}T.*Z$/);
    assert.ok(Number.isFinite(Date.parse(winner.gradedAt)));
    const input = winner.score === postBody.score ? { score: 5, explanation: 'Clear proof' }
      : { score: 4, explanation: 'Alternate proof' };
    const own = { ...input, gradedAt: winner.gradedAt };
    assert.deepEqual(winner, { assignmentId, studentUserId: anna.id, ...own });
    const saved = await AssignmentResult.findAll({ where: { assignmentId, studentUserId: anna.id } });
    assert.equal(saved.length, 1);
    assert.equal(saved[0].gradedBy, admin.id);
    assert.equal(saved[0].score, own.score);
    assert.equal(saved[0].explanation, own.explanation);
    assert.deepEqual(expect(await read(myResultPath, anna), 200), own);
    assert.deepEqual(expect(await read('/my-results', anna), 200), [{ assignmentId, ...own }]);
    for (const account of [boris, outside, admin]) {
      assert.equal(expect(await read(myResultPath, account), 200), null);
      assert.deepEqual(expect(await read('/my-results', account), 200), []);
    }
    const borisResult = expect(await adminRequest(resultPath, 'POST', { studentUserId: boris.id, score: 2, explanation: 'Different feedback' }), 201);
    const borisView = { score: borisResult.score, explanation: borisResult.explanation, gradedAt: borisResult.gradedAt };
    assert.deepEqual(expect(await read(myResultPath, boris), 200), borisView);
    assert.deepEqual(expect(await read('/my-results', boris), 200), [{ assignmentId, ...borisView }]);
    assert.deepEqual(expect(await read(myResultPath, anna), 200), own);
    assert.deepEqual(expect(await read(legacy, anna), 200), []);
    expect(await adminRequest(`/assignments/${assignmentId}`, 'DELETE'), 409, 'ASSIGNMENT_IN_USE');
    assert.ok(await Assignment.findByPk(assignmentId));
    assert.equal(await AssignmentResult.count({ where: { assignmentId } }), 2);
  });

  await t.test('PostgreSQL enforces CHECKs outside HTTP', async () => {
    const row = { assignmentId: secondId, studentUserId: anna.id, gradedBy: admin.id, score: 5, explanation: 'Valid' };
    for (const [candidate, constraint] of [
      [{ ...row, score: 6 }, 'assignment_results_score_check'],
      [{ ...row, explanation: '\t \n' }, 'assignment_results_explanation_check'],
      [{ ...row, explanation: ' trailing ' }, 'assignment_results_explanation_check'],
    ]) {
      await assert.rejects(AssignmentResult.create(candidate), (error) =>
        error.parent?.code === '23514' && error.parent.constraint === constraint);
    }
    assert.equal(await AssignmentResult.count({ where: { assignmentId: secondId } }), 0);
  });
});
