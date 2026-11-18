const express = require('express');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const { User } = require('../models/mongo');
const jwtSecret = require('../config/auth');

const router = express.Router();
const dummyHash = bcrypt.hashSync('not-a-user-password', 10);
const isId = (id) => typeof id === 'string' && /^[a-f\d]{24}$/i.test(id);

function credentials(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)
    || Object.keys(body).some((key) => !['email', 'password'].includes(key))) return null;
  if (typeof body.email !== 'string' || typeof body.password !== 'string') return null;
  const email = body.email.trim().toLowerCase();
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
    || body.password.length < 8 || Buffer.byteLength(body.password) > 72) return null;
  return { email, password: body.password };
}

router.post('/register', async (req, res) => {
  const data = credentials(req.body);
  if (!data) return res.status(400).json({ error: 'Provide only a valid email and a password of 8 characters to 72 UTF-8 bytes' });
  const user = await User.create({ email: data.email, passwordHash: await bcrypt.hash(data.password, 10) });
  res.set('Cache-Control', 'no-store').status(201).json(user);
});

router.post('/login', async (req, res) => {
  const data = credentials(req.body);
  if (!data) return res.status(400).json({ error: 'Invalid email or password format' });
  const user = await User.findOne({ email: data.email }).select('+passwordHash');
  const matches = await bcrypt.compare(data.password, user?.passwordHash || dummyHash);
  if (!user || !matches) return res.status(401).json({ error: 'Invalid email or password' });
  const token = jwt.sign({ id: user.id, email: user.email }, jwtSecret(), { algorithm: 'HS256', expiresIn: '1h' });
  res.set('Cache-Control', 'no-store').json({ token, tokenType: 'Bearer', expiresIn: 3600 });
});

async function authenticate(req, res, next) {
  const match = /^Bearer ([^\s]+)$/i.exec(req.get('Authorization') || '');
  if (!match) return res.status(401).json({ error: 'Bearer token is required' });
  let payload;
  try { payload = jwt.verify(match[1], jwtSecret(), { algorithms: ['HS256'] }); }
  catch { return res.status(401).json({ error: 'Invalid or expired token' }); }
  if (!isId(payload.id) || !Number.isInteger(payload.exp)) return res.status(401).json({ error: 'Invalid token payload' });
  try {
    req.user = await User.findById(payload.id);
    if (!req.user) return res.status(401).json({ error: 'User no longer exists' });
    next();
  } catch (error) { next(error); }
}

function isAdmin(req, res, next) {
  if (req.user.role !== 'admin') return res.status(403).json({ error: 'Administrator access is required' });
  next();
}

module.exports = { router, authenticate, isAdmin, isId };
