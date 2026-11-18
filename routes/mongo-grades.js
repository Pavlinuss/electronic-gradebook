const express = require('express');
const { Grade } = require('../models/mongo');
const { authenticate, isAdmin, isId } = require('./mongo-auth');

const router = express.Router();
router.use(authenticate);

function validBody(body, fields) {
  return body && typeof body === 'object' && !Array.isArray(body)
    && Object.keys(body).every((key) => fields.includes(key));
}

function gradeData(body) {
  if (!validBody(body, ['student', 'subject', 'value', 'date', 'comment', 'semester'])
    || !['student', 'subject', 'date'].every((key) => typeof body[key] === 'string')
    || !Number.isInteger(body.value)
    || (body.comment !== undefined && typeof body.comment !== 'string')
    || (body.semester !== undefined && ![1, 2].includes(body.semester))) return null;
  return { student: body.student, subject: body.subject, value: body.value,
    date: body.date, comment: body.comment ?? '', semester: body.semester ?? 1 };
}

function checkIds(req, res, next) {
  if (!isId(req.params.id) || (req.params.commentId && !isId(req.params.commentId))) {
    return res.status(400).json({ error: 'id must be a 24-character hexadecimal ObjectId' });
  }
  next();
}

function sendGrade(res, grade) {
  if (!grade) return res.status(404).json({ error: 'Grade or comment not found' });
  return res.json(grade);
}

router.get('/', async (req, res) => {
  const filter = {};
  for (const [key, value] of Object.entries(req.query)) {
    if (!['student', 'subject'].includes(key) || typeof value !== 'string' || !value.trim()) {
      return res.status(400).json({ error: 'Only non-empty student and subject query parameters are supported' });
    }
    // Escape user input rather than accepting arbitrary regular expressions or query operators.
    filter[key] = new RegExp(`^${value.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i');
  }
  res.json(await Grade.find(filter).sort({ _id: 1 }));
});

router.get('/:id', checkIds, async (req, res) => sendGrade(res, await Grade.findById(req.params.id)));

router.post('/', isAdmin, async (req, res) => {
  const data = gradeData(req.body);
  if (!data) return res.status(400).json({ error: 'Invalid grade fields or types' });
  const grade = await Grade.create(data);
  res.location(`/grades/${grade.id}`).status(201).json(grade);
});

router.put('/:id', isAdmin, checkIds, async (req, res) => {
  const data = gradeData(req.body);
  if (!data) return res.status(400).json({ error: 'Invalid grade fields or types' });
  sendGrade(res, await Grade.findByIdAndUpdate(req.params.id, { $set: data }, { returnDocument: 'after', runValidators: true }));
});

router.delete('/:id', isAdmin, checkIds, async (req, res) => {
  const grade = await Grade.findByIdAndDelete(req.params.id);
  if (!grade) return res.status(404).json({ error: 'Grade not found' });
  // Keep the existing React client's 204 contract. Mongoose returns the removed document internally.
  res.status(204).end();
});

router.post('/:id/comments', isAdmin, checkIds, async (req, res) => {
  if (!validBody(req.body, ['author', 'text'])
    || !['author', 'text'].every((key) => typeof req.body[key] === 'string' && req.body[key].trim())) {
    return res.status(400).json({ error: 'Provide only non-empty author and text strings' });
  }
  const grade = await Grade.findByIdAndUpdate(req.params.id,
    { $push: { comments: { author: req.body.author, text: req.body.text } } }, { returnDocument: 'after', runValidators: true });
  if (!grade) return res.status(404).json({ error: 'Grade not found' });
  res.status(201).json(grade);
});

router.put('/:id/comments/:commentId', isAdmin, checkIds, async (req, res) => {
  if (!validBody(req.body, ['text']) || typeof req.body.text !== 'string' || !req.body.text.trim()) {
    return res.status(400).json({ error: 'Provide only a non-empty text string' });
  }
  sendGrade(res, await Grade.findOneAndUpdate({ _id: req.params.id, 'comments._id': req.params.commentId },
    { $set: { 'comments.$.text': req.body.text } }, { returnDocument: 'after', runValidators: true }));
});

router.patch('/:id/comments/:commentId/like', isAdmin, checkIds, async (req, res) => {
  if (req.body !== undefined && (!validBody(req.body, []) || Object.keys(req.body).length)) {
    return res.status(400).json({ error: 'This endpoint does not accept fields' });
  }
  sendGrade(res, await Grade.findOneAndUpdate({ _id: req.params.id, 'comments._id': req.params.commentId },
    { $inc: { 'comments.$.likes': 1 } }, { returnDocument: 'after', runValidators: true }));
});

router.delete('/:id/comments/:commentId', isAdmin, checkIds, async (req, res) => {
  sendGrade(res, await Grade.findOneAndUpdate({ _id: req.params.id, 'comments._id': req.params.commentId },
    { $pull: { comments: { _id: req.params.commentId } } }, { returnDocument: 'after', runValidators: true }));
});

module.exports = router;
