require('dotenv').config();
const express = require('express');
const cors = require('cors');
const { createServer } = require('node:http');
const { connectMongo, mongoose } = require('./config/mongo');
const { router: auth, authenticate } = require('./routes/mongo-auth');
const attachChat = require('./socket-chat');
const clientOrigins = require('./config/client-origins');

const app = express();
const corsOptions = {
  origin: clientOrigins(),
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'],
};
app.use(cors(corsOptions));
app.use(express.json({ limit: '100kb' }));
app.get('/', (req, res) => res.json({ name: 'Electronic gradebook MongoDB API', resource: '/grades' }));
app.get('/health', async (req, res) => {
  res.set('Cache-Control', 'no-store');
  try {
    if (mongoose.connection.readyState !== 1) return res.status(503).json({ status: 'unavailable' });
    await mongoose.connection.db.command({ ping: 1 });
    res.json({ status: 'ok' });
  } catch {
    res.status(503).json({ status: 'unavailable' });
  }
});
app.use('/auth', auth);
app.get('/profile', authenticate, (req, res) => res.set('Cache-Control', 'no-store').json(req.user));
app.use('/grades', require('./routes/mongo-grades'));
app.use((req, res) => res.status(404).json({ error: 'Route not found' }));
app.use((error, req, res, next) => {
  if (res.headersSent) return next(error);
  if (error.code === 11000) return res.status(409).json({ error: 'Email is already registered' });
  if (['ValidationError', 'CastError', 'StrictModeError'].includes(error.name)) {
    return res.status(400).json({ error: 'Invalid document fields or values' });
  }
  if (error.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid JSON body' });
  if (error.status >= 400 && error.status < 500) return res.status(error.status).json({ error: 'Invalid request body' });
  console.error(error.name);
  res.status(503).json({ error: 'Database or service unavailable' });
});

if (require.main === module) {
  (async () => {
    require('./config/auth')();
    await connectMongo();
    const port = process.env.MONGO_PORT || 3001;
    const server = createServer(app);
    const io = attachChat(server, { corsOptions, authenticate });
    server.listen(port, () => console.log(`MongoDB API running at http://localhost:${port}`));
    async function shutdown() {
      await io.close();
      await mongoose.disconnect();
    }
    process.once('SIGINT', shutdown);
    process.once('SIGTERM', shutdown);
  })().catch(async (error) => {
    console.error(`MongoDB startup failed (${error.name}); check MONGO_URI and JWT_SECRET`);
    await mongoose.disconnect();
    process.exitCode = 1;
  });
}

module.exports = app;
