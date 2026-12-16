const express = require('express');
const { Op } = require('sequelize');
const { Subject, Assignment } = require('../models');
const { authenticate, isAdmin } = require('../middleware/auth');
const { isGregorianDate, todayWindow } = require('../utils/catalog-date');

const parseJson = express.json({ limit: '100kb' });
const assignmentOrder = [['dueDate', 'ASC'], ['id', 'ASC']];

class CatalogError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

const invalid = (message, status = 400) => new CatalogError(status, 'INVALID_INPUT', message);
const notFound = (resource) => new CatalogError(404, 'NOT_FOUND', `${resource} not found`);

function catalogErrorHandler(error, req, res, next) {
  if (res.headersSent) return next(error);
  if (error instanceof CatalogError) {
    return res.status(error.status).json({ error: error.message, code: error.code });
  }
  if (error instanceof URIError || (error.status >= 400 && error.status < 500 && error.type)) {
    return res.status(400).json({ error: 'Invalid request', code: 'INVALID_INPUT' });
  }
  console.error(`Demo catalog request failed (${error.name})`);
  return res.status(500).json({ error: 'Internal server error', code: 'INTERNAL_ERROR' });
}

function validateBody(body, allowed) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw invalid('Expected a JSON object');
  if (Object.keys(body).some((key) => !allowed.includes(key))) throw invalid('Unknown fields are not allowed');
}

function text(value, field, min, max, trim = false) {
  if (typeof value !== 'string' || !value.isWellFormed() || value.includes('\0')) {
    throw invalid(`${field} must be a string`);
  }
  const result = trim ? value.trim() : value;
  const length = [...result].length;
  if (length < min || length > max) throw invalid(`${field} must contain ${min} to ${max} characters`);
  return result;
}

function positiveId(value, label) {
  if (!Number.isInteger(value) || value < 1 || value > 2147483647) {
    throw invalid(`${label} must be a positive 32-bit integer`);
  }
  return value;
}

function idFromString(value, label) {
  return positiveId(typeof value === 'string' && /^[1-9]\d{0,9}$/.test(value) ? Number(value) : NaN, label);
}

function subjectData(body) {
  validateBody(body, ['name']);
  return { name: text(body.name, 'name', 1, 100, true) };
}

function assignmentData(body) {
  validateBody(body, ['subjectId', 'title', 'description', 'dueDate']);
  if (!isGregorianDate(body.dueDate)) throw invalid('dueDate must be a valid Gregorian date in YYYY-MM-DD format');
  return {
    subjectId: positiveId(body.subjectId, 'subjectId'),
    title: text(body.title, 'title', 1, 150, true),
    description: body.description === undefined ? '' : text(body.description, 'description', 0, 2000),
    dueDate: body.dueDate,
  };
}

function catalogDbError(error, method) {
  const { code, constraint } = error.parent ?? {};
  if (code === '23505' && constraint === 'subjects_lower_name_unique') {
    return new CatalogError(409, 'DUPLICATE_SUBJECT', 'A subject with that name already exists');
  }
  if (code === '23503' && constraint === 'assignments_subject_fk') {
    return method === 'DELETE'
      ? new CatalogError(409, 'SUBJECT_IN_USE', 'The subject still has assignments')
      : notFound('Subject');
  }
  if (method === 'DELETE' && code === '23503' && constraint === 'assignment_results_assignment_fk') {
    return new CatalogError(409, 'ASSIGNMENT_IN_USE', 'The assignment still has results');
  }
  return error;
}

function noQuery(req, res, next) {
  if (Object.keys(req.query).length) throw invalid('Query parameters are not supported');
  next();
}

function resourceRouter({ name, segment, model, data, list, listQuery = [noQuery] }) {
  const router = express.Router();
  router.use(authenticate);
  router.get('/', ...listQuery, list);
  router.get('/:id', noQuery, async (req, res) => {
    const row = await model.findByPk(idFromString(req.params.id, 'id'));
    if (!row) throw notFound(name);
    res.json(row);
  });
  router.post('/', isAdmin, noQuery, parseJson, async (req, res) => {
    const row = await model.create(data(req.body));
    // A relative reference preserves the external /api/ prefix when the proxy strips it.
    const location = req.originalUrl.split('?')[0].endsWith('/') ? String(row.id) : `${segment}/${row.id}`;
    res.location(location).status(201).json(row);
  });
  router.put('/:id', isAdmin, noQuery, parseJson, async (req, res) => {
    const id = idFromString(req.params.id, 'id');
    const [count, [row]] = await model.update(data(req.body), { where: { id }, returning: true });
    if (!count) throw notFound(name);
    res.json(row);
  });
  router.delete('/:id', isAdmin, noQuery, async (req, res) => {
    const count = await model.destroy({ where: { id: idFromString(req.params.id, 'id') } });
    if (!count) throw notFound(name);
    res.status(204).end();
  });
  router.use((error, req, res, next) => catalogErrorHandler(catalogDbError(error, req.method), req, res, next));
  return router;
}

const subjects = resourceRouter({
  name: 'Subject', segment: 'subjects', model: Subject, data: subjectData,
  async list(req, res) {
    res.json(await Subject.findAll({ order: [['id', 'ASC']] }));
  },
});

const assignments = resourceRouter({
  name: 'Assignment', segment: 'assignments', model: Assignment, data: assignmentData, listQuery: [],
  async list(req, res) {
    if (Object.keys(req.query).some((key) => key !== 'subjectId')) throw invalid('Only one subjectId filter is supported');
    const where = {};
    if (req.query.subjectId !== undefined) where.subjectId = idFromString(req.query.subjectId, 'subjectId');
    res.json(await Assignment.findAll({ where, order: assignmentOrder }));
  },
});

const today = express.Router();
today.get('/', (req, res, next) => { res.set('Cache-Control', 'no-store'); next(); }, authenticate, noQuery, async (req, res) => {
  const { date, throughDate, timeZone } = todayWindow(new Date());
  const rows = await Assignment.findAll({
    where: { dueDate: { [Op.between]: [date, throughDate] } },
    order: assignmentOrder,
  });
  // Only the disposable local runner sets this in-process option. An ordinary
  // catalog instance has no announcement and keeps its original response shape.
  const announcement = req.app.locals.demoWeekAnnouncement;
  res.json({ date, timeZone, assignments: rows, ...(announcement && { announcement }) });
});
today.use(catalogErrorHandler);

module.exports = { subjects, assignments, today };
