require('dotenv').config();
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const { randomUUID, randomBytes } = require('node:crypto');
const { connectMongo, mongoose } = require('../config/mongo');
const { Grade, User } = require('../models/mongo');

test('MongoDB HTTP integration: auth, CRUD, nested comments and validation', {
  skip: !process.env.TEST_MONGO_URI && 'Set TEST_MONGO_URI to run real MongoDB integration tests',
}, async (t) => {
  const uri = process.env.TEST_MONGO_URI;
  // Never clean collections or drop a database; delete only this test's records.
  assert.match(new URL(uri).pathname, /\/_?[a-z\d_-]+_test$/i, 'Use a separate database ending in _test');
  process.env.JWT_SECRET ||= randomBytes(32).toString('hex');
  let server;
  let gradeId;
  const email = `mongo-${randomUUID()}@example.com`;
  const password = 'MongoTestPass123!';
  try {
    await connectMongo(uri);
    server = require('../server-mongo').listen(0, '127.0.0.1');
    await once(server, 'listening');
    const base = `http://127.0.0.1:${server.address().port}`;
    async function request(path, method = 'GET', body, token) {
      const response = await fetch(`${base}${path}`, { method,
        headers: { ...(body !== undefined && { 'Content-Type': 'application/json' }),
          ...(token && { Authorization: `Bearer ${token}` }) },
        body: body === undefined ? undefined : JSON.stringify(body) });
      return { status: response.status, body: response.status === 204 ? null : await response.json(), headers: response.headers };
    }
    const grade = { student: 'Lab Six Student', subject: 'MongoDB', value: 5, date: '2026-11-18', semester: 1 };
    let token;
    await t.test('register, duplicate, login, profile, dynamic administrator role', async () => {
      assert.equal((await request('/grades')).status, 401);
      assert.equal((await request('/auth/register', 'POST', { email, password, role: 'admin' })).status, 400);
      const registered = await request('/auth/register', 'POST', { email, password });
      assert.equal(registered.status, 201);
      assert.equal(registered.body.role, 'user');
      assert.equal(registered.body.passwordHash, undefined);
      assert.match(registered.body.id, /^[a-f\d]{24}$/);
      assert.equal((await request('/auth/register', 'POST', { email, password })).status, 409);
      assert.equal((await request('/auth/login', 'POST', { email, password: 'incorrect' })).status, 401);
      const login = await request('/auth/login', 'POST', { email, password });
      assert.equal(login.status, 200);
      token = login.body.token;
      assert.equal((await request('/profile', 'GET', undefined, token)).body.email, email);
      for (const [path, method, body] of [['/grades', 'POST', grade], ['/grades/invalid', 'PUT', grade], ['/grades/invalid', 'DELETE']]) {
        assert.equal((await request(path, method, body, token)).status, 403);
      }
      await User.updateOne({ email }, { $set: { role: 'admin' } });
      assert.equal((await request('/profile', 'GET', undefined, token)).body.role, 'admin');
    });
    await t.test('grade create, read, filters and invalid documents', async () => {
      for (const body of [{ ...grade, value: '5' }, { ...grade, value: 6 }, { ...grade, date: '2026-02-30' },
        { ...grade, student: ' ' }, { ...grade, semester: '1' }, { ...grade, $set: { value: 5 } }]) {
        assert.equal((await request('/grades', 'POST', body, token)).status, 400);
      }
      const created = await request('/grades', 'POST', grade, token);
      assert.equal(created.status, 201);
      gradeId = created.body.id;
      assert.equal(created.headers.get('location'), `/grades/${gradeId}`);
      assert.deepEqual(created.body.comments, []);
      assert.equal((await request(`/grades/${gradeId}`, 'GET', undefined, token)).body.value, 5);
      assert.equal((await Grade.findById(gradeId)).student, grade.student);
      const list = await request('/grades?subject=mongodb', 'GET', undefined, token);
      assert.ok(list.body.some((item) => item.id === gradeId));
      assert.equal((await request('/grades?student[$ne]=x', 'GET', undefined, token)).status, 400);
      assert.equal((await request('/grades/invalid', 'GET', undefined, token)).status, 400);
      assert.equal((await request(`/grades/${new mongoose.Types.ObjectId()}`, 'GET', undefined, token)).status, 404);
    });
    await t.test('embedded array add, positional edit, concurrent atomic increments and removal', async () => {
      const path = `/grades/${gradeId}/comments`;
      assert.equal((await request(path, 'POST', { author: 'Teacher', text: '' }, token)).status, 400);
      const added = await request(path, 'POST', { author: 'Teacher', text: 'Good work' }, token);
      assert.equal(added.status, 201);
      const commentId = added.body.comments[0]._id;
      assert.ok(commentId);
      const edited = await request(`${path}/${commentId}`, 'PUT', { text: 'Excellent work' }, token);
      assert.equal(edited.body.comments[0].text, 'Excellent work');
      const likes = await Promise.all(Array.from({ length: 5 }, () => request(`${path}/${commentId}/like`, 'PATCH', {}, token)));
      assert.ok(likes.every((response) => response.status === 200));
      assert.equal((await Grade.findById(gradeId)).comments[0].likes, 5);
      assert.equal((await request(`${path}/${commentId}`, 'PUT', { text: 'x'.repeat(1001) }, token)).status, 400);
      const replaced = await request(`/grades/${gradeId}`, 'PUT', { ...grade, value: 4 }, token);
      assert.equal(replaced.status, 200);
      assert.equal(replaced.body.comments.length, 1);
      assert.equal(replaced.body.comments[0].likes, 5);
      assert.equal((await request(`${path}/${new mongoose.Types.ObjectId()}/like`, 'PATCH', {}, token)).status, 404);
      assert.deepEqual((await request(`${path}/${commentId}`, 'DELETE', undefined, token)).body.comments, []);
      await request(path, 'POST', { author: 'Teacher', text: 'Deleted with parent' }, token);
    });
    await t.test('CORS, malformed JSON, deletion and revoked user', async () => {
      const cors = await fetch(`${base}/grades`, { method: 'OPTIONS', headers: {
        Origin: 'http://localhost:5173', 'Access-Control-Request-Method': 'PATCH',
        'Access-Control-Request-Headers': 'authorization,content-type',
      } });
      assert.equal(cors.status, 204);
      assert.equal(cors.headers.get('access-control-allow-origin'), 'http://localhost:5173');
      assert.match(cors.headers.get('access-control-allow-methods'), /PATCH/);
      const malformed = await fetch(`${base}/grades`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{' });
      assert.equal(malformed.status, 400);
      assert.equal((await request(`/grades/${gradeId}`, 'DELETE', undefined, token)).status, 204);
      assert.equal(await Grade.findById(gradeId), null);
      assert.equal((await request(`/grades/${gradeId}`, 'GET', undefined, token)).status, 404);
      await User.deleteOne({ email });
      assert.equal((await request('/grades', 'GET', undefined, token)).status, 401);
    });
  } finally {
    if (server) await new Promise((resolve) => server.close(resolve));
    if (mongoose.connection.readyState === 1) {
      if (gradeId) await Grade.deleteOne({ _id: gradeId });
      await User.deleteOne({ email });
    }
    await mongoose.disconnect();
  }
});
