const { Assignment, AssignmentResult, User, Sequelize } = require('../models');

class ResultError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

const invalid = (message) => new ResultError(400, 'INVALID_INPUT', message);
const assignmentNotFound = () => new ResultError(404, 'NOT_FOUND', 'Assignment not found');
const studentNotFound = () => new ResultError(404, 'NOT_FOUND', 'Eligible student not found');
const resultFields = ['score', 'explanation', 'gradedAt'];

function isPositiveId(value) {
  return Number.isInteger(value) && value >= 1 && value <= 2147483647;
}

function parseId(value) {
  return typeof value === 'string' && /^[1-9]\d{0,9}$/.test(value) && isPositiveId(Number(value))
    ? Number(value)
    : null;
}

function allowedStudentIds() {
  const raw = process.env.GRADEBOOK_DEMO_STUDENT_IDS;
  if (!raw?.trim()) return [];
  const ids = raw.split(',').map((item) => parseId(item.trim()));
  return ids.includes(null) ? [] : [...new Set(ids)];
}

function assignmentIdFromRequest(req) {
  const id = parseId(req.params.id);
  if (id === null) throw invalid('id must be a positive 32-bit integer');
  return id;
}

function inputFromBody(body) {
  const fields = ['studentUserId', 'score', 'explanation'];
  if (!body || typeof body !== 'object' || Array.isArray(body)
    || Object.keys(body).length !== fields.length || fields.some((key) => !Object.hasOwn(body, key))) {
    throw invalid('Expected only studentUserId, score and explanation');
  }
  const { studentUserId, score, explanation } = body;
  if (!isPositiveId(studentUserId)) throw invalid('studentUserId must be a positive 32-bit integer');
  if (!Number.isInteger(score) || score < 2 || score > 5) throw invalid('score must be an integer from 2 to 5');
  if (typeof explanation !== 'string' || !explanation.isWellFormed() || explanation.includes('\0')) {
    throw invalid('explanation must be a valid string');
  }
  const text = explanation.trim();
  const length = [...text].length;
  if (length < 1 || length > 1000) throw invalid('explanation must contain 1 to 1000 characters after trimming');
  return { studentUserId, score, explanation: text };
}

function resultView(row) {
  return { score: row.score, explanation: row.explanation, gradedAt: row.gradedAt };
}

function rejectQuery(req, res, next) {
  if (Object.keys(req.query).length) return next(invalid('Query parameters are not supported'));
  next();
}

async function listStudents(req, res) {
  const ids = allowedStudentIds();
  if (ids.length === 0) return res.json([]);
  const students = await User.findAll({
    attributes: ['id'],
    where: { id: { [Sequelize.Op.in]: ids }, role: 'user' },
    order: [['id', 'ASC']],
    raw: true,
  });
  return res.json(students.map(({ id }) => ({ id, label: `Ученик #${id}` })));
}

async function createResult(req, res) {
  const assignmentId = assignmentIdFromRequest(req);
  const data = inputFromBody(req.body);
  if (!(await Assignment.findByPk(assignmentId, { attributes: ['id'] }))) throw assignmentNotFound();
  if (!allowedStudentIds().includes(data.studentUserId)
    || !(await User.findOne({ attributes: ['id'], where: { id: data.studentUserId, role: 'user' } }))) {
    throw studentNotFound();
  }

  try {
    const row = await AssignmentResult.create({ ...data, assignmentId, gradedBy: req.user.id });
    return res.status(201).json({ assignmentId, studentUserId: data.studentUserId, ...resultView(row) });
  } catch (error) {
    const { code, constraint } = error.parent ?? {};
    if (code === '23505' && constraint === 'assignment_results_assignment_student_unique') {
      throw new ResultError(409, 'DUPLICATE_RESULT', 'A result already exists for this student and assignment');
    }
    if (code === '23503' && constraint === 'assignment_results_assignment_fk') throw assignmentNotFound();
    if (code === '23503' && constraint === 'assignment_results_student_fk') throw studentNotFound();
    throw error;
  }
}

async function myResult(req, res) {
  const assignmentId = assignmentIdFromRequest(req);
  if (!(await Assignment.findByPk(assignmentId, { attributes: ['id'] }))) throw assignmentNotFound();
  const row = await AssignmentResult.findOne({
    attributes: resultFields,
    where: { assignmentId, studentUserId: req.user.id },
    raw: true,
  });
  return res.json(row ? resultView(row) : null);
}

async function myResults(req, res) {
  const rows = await AssignmentResult.findAll({
    attributes: ['assignmentId', ...resultFields],
    where: { studentUserId: req.user.id },
    order: [['gradedAt', 'DESC'], ['id', 'DESC']],
    raw: true,
  });
  return res.json(rows.map((row) => ({ assignmentId: row.assignmentId, ...resultView(row) })));
}

function resultErrorHandler(error, req, res, next) {
  if (res.headersSent) return next(error);
  res.set('Cache-Control', 'no-store');
  if (error instanceof ResultError) {
    return res.status(error.status).json({ error: error.message, code: error.code });
  }
  if (error instanceof URIError || (error.status >= 400 && error.status < 500 && error.type)) {
    return res.status(error instanceof URIError ? 400 : error.status)
      .json({ error: 'Invalid request', code: 'INVALID_INPUT' });
  }
  console.error(`Assignment results request failed (${error.name})`);
  return res.status(500).json({ error: 'Internal server error', code: 'INTERNAL_ERROR' });
}

module.exports = { listStudents, createResult, myResult, myResults, rejectQuery, resultErrorHandler };
