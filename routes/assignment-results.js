const express = require('express');
const { authenticate, isAdmin } = require('../middleware/auth');
const {
  listStudents, createResult, myResult, myResults, rejectQuery, resultErrorHandler,
} = require('../controllers/assignment-results');

const router = express.Router();
const parseJson = express.json({ limit: '100kb' });
const noStore = (req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
};

// Auth and no-store are route-local so mounting at '/' does not affect legacy routes.
router.get('/demo/students', noStore, authenticate, isAdmin, rejectQuery, listStudents);
router.post('/assignments/:id/results', noStore, authenticate, isAdmin, rejectQuery, parseJson, createResult);
router.get('/assignments/:id/my-result', noStore, authenticate, rejectQuery, myResult);
router.get('/my-results', noStore, authenticate, rejectQuery, myResults);
router.use(resultErrorHandler);

module.exports = router;
