const { test } = require('node:test');
const assert = require('node:assert/strict');
const { Assignment, AssignmentResult, User, Sequelize } = require('../models');
const { createResult, listStudents, myResult, myResults, rejectQuery } = require('../controllers/assignment-results');

function response() {
  return {
    statusCode: 200,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
}

function configuredIds(t, value) {
  const old = process.env.GRADEBOOK_DEMO_STUDENT_IDS;
  t.after(() => {
    if (old === undefined) delete process.env.GRADEBOOK_DEMO_STUDENT_IDS;
    else process.env.GRADEBOOK_DEMO_STUDENT_IDS = old;
  });
  if (value === undefined) delete process.env.GRADEBOOK_DEMO_STUDENT_IDS;
  else process.env.GRADEBOOK_DEMO_STUDENT_IDS = value;
}

const gradedAt = new Date('2026-12-13T12:00:00Z');
const view = { score: 5, explanation: 'Отлично', gradedAt };
const validRequest = () => ({
  params: { id: '9' }, user: { id: 31 },
  body: { studentUserId: 7, score: 5, explanation: '\u00a0Отлично \n' },
});

for (const value of [undefined, '7,anything']) {
  test(`empty eligibility on allowlist ${value === undefined ? 'absent' : 'malformed'}`, async (t) => {
    configuredIds(t, value);
    const read = t.mock.method(User, 'findAll', () => assert.fail('must not query users'));
    const res = response();
    await listStudents({}, res);
    assert.deepEqual(res.body, []);
    assert.equal(read.mock.callCount(), 0);
  });
}

test('student list queries only allowlisted regular users and projects no account data', async (t) => {
  configuredIds(t, ' 7, 8, 7 ');
  t.mock.method(User, 'findAll', async (options) => {
    assert.deepEqual(options.where, { id: { [Sequelize.Op.in]: [7, 8] }, role: 'user' });
    assert.deepEqual(options.attributes, ['id']);
    return [{ id: 7, email: 'synthetic@example.invalid' }];
  });
  const res = response();
  await listStudents({}, res);
  assert.deepEqual(res.body, [{ id: 7, label: 'Ученик #7' }]);
});

test('strict input validation rejects invalid data before querying', async (t) => {
  t.mock.method(Assignment, 'findByPk', () => assert.fail('must not query assignments'));
  for (const patch of [
    { studentUserId: '7' }, { studentUserId: 2147483648 }, { score: '5' }, { score: 1 }, { score: 4.5 },
    { explanation: '\u2000\n' }, { explanation: 'a\0b' }, { explanation: '\ud800' },
    { explanation: '🙂'.repeat(1001) }, { gradedBy: 123 },
  ]) {
    const req = validRequest();
    Object.assign(req.body, patch);
    await assert.rejects(createResult(req, response()), { code: 'INVALID_INPUT', status: 400 });
  }
  const req = validRequest();
  req.params.id = '09';
  await assert.rejects(createResult(req, response()), { code: 'INVALID_INPUT', status: 400 });
  rejectQuery({ query: { studentUserId: '7' } }, response(), (error) => assert.equal(error.code, 'INVALID_INPUT'));
});

test('create trims explanation and stores authenticated grader; only known constraint errors are mapped', async (t) => {
  configuredIds(t, '7,8');
  t.mock.method(Assignment, 'findByPk', async (id) => id === 9 ? { id } : null);
  t.mock.method(User, 'findOne', async ({ where }) => {
    assert.equal(where.role, 'user');
    return where.id === 7 ? { id: 7 } : null;
  });
  let dbError;
  const insert = t.mock.method(AssignmentResult, 'create', async (data) => {
    assert.deepEqual(data, { assignmentId: 9, studentUserId: 7, gradedBy: 31, score: 5, explanation: 'Отлично' });
    if (dbError) throw dbError;
    return { ...data, gradedAt };
  });
  for (const req of [
    { ...validRequest(), params: { id: '10' } },
    { ...validRequest(), body: { ...validRequest().body, studentUserId: 8 } },
    { ...validRequest(), body: { ...validRequest().body, studentUserId: 9 } },
  ]) await assert.rejects(createResult(req, response()), { code: 'NOT_FOUND', status: 404 });
  assert.equal(insert.mock.callCount(), 0);

  const res = response();
  await createResult(validRequest(), res);
  assert.equal(res.statusCode, 201);
  assert.deepEqual(res.body, { assignmentId: 9, studentUserId: 7, ...view });
  for (const [code, constraint, status, apiCode] of [
    ['23505', 'assignment_results_assignment_student_unique', 409, 'DUPLICATE_RESULT'],
    ['23503', 'assignment_results_assignment_fk', 404, 'NOT_FOUND'],
    ['23503', 'assignment_results_student_fk', 404, 'NOT_FOUND'],
  ]) {
    dbError = Object.assign(new Error(), { parent: { code, constraint } });
    await assert.rejects(createResult(validRequest(), response()), { code: apiCode, status });
  }
  dbError = Object.assign(new Error(), { parent: { code: '23505', constraint: 'some_other_constraint' } });
  await assert.rejects(createResult(validRequest(), response()), (error) => error === dbError);
});

test('reads filter by the authenticated user in the SQL options and project private views', async (t) => {
  t.mock.method(Assignment, 'findByPk', async (id) => id === 9 ? { id } : null);
  let singleRow = { ...view, gradedBy: 31, studentUserId: 7, assignmentId: 9 };
  const find = t.mock.method(AssignmentResult, 'findOne', async (options) => {
    assert.deepEqual(options.where, { studentUserId: 7, assignmentId: 9 });
    assert.deepEqual(options.attributes, ['score', 'explanation', 'gradedAt']);
    return singleRow;
  });
  t.mock.method(AssignmentResult, 'findAll', async (options) => {
    assert.deepEqual(options.where, { studentUserId: 7 });
    assert.deepEqual(options.order, [['gradedAt', 'DESC'], ['id', 'DESC']]);
    assert.deepEqual(options.attributes, ['assignmentId', 'score', 'explanation', 'gradedAt']);
    return [singleRow];
  });
  const req = { user: { id: 7 }, params: { id: '9' }, query: {} };
  const res = response();
  await myResult(req, res);
  assert.deepEqual(res.body, view);
  await myResults(req, res);
  assert.deepEqual(res.body, [{ assignmentId: 9, ...view }]);
  singleRow = null;
  await myResult(req, res);
  assert.equal(res.body, null);
  await assert.rejects(myResult({ ...req, params: { id: '10' } }, res), { code: 'NOT_FOUND', status: 404 });
  assert.equal(find.mock.callCount(), 2);
});
