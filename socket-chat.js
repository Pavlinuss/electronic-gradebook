const { Server } = require('socket.io');
const { performance } = require('node:perf_hooks');

const ROOM_NAME = /^[\p{L}\p{N}][\p{L}\p{M}\p{N} ._+()#&,'/–-]*$/u;
const MAX_ROOM_LENGTH = 100;
const MAX_TEXT_LENGTH = 2000;
const MAX_PACKETS = 10;
const PACKETS_PER_SECOND = 5;

module.exports = function attachChat(server, { corsOptions, authenticate }) {
  const io = new Server(server, { cors: corsOptions, maxHttpBufferSize: 8 * 1024 });

  // Browser WebSockets do not enforce CORS. Check every Engine.IO request, including upgrades.
  io.engine.use((req, res, next) => {
    const origin = req.headers.origin;
    if (origin === undefined || corsOptions.origin.includes(origin)) return next();
    next(new Error('Origin not allowed'));
  });

  io.use(async (socket, next) => {
    const token = socket.handshake.auth?.token;
    if (typeof token !== 'string' || !token || /\s/u.test(token)) {
      return next(new Error('Bearer token is required'));
    }

    const req = { get: (name) => name === 'Authorization' ? `Bearer ${token}` : undefined };
    const res = {
      status: () => res,
      json: ({ error }) => next(new Error(error)),
    };
    try {
      await authenticate(req, res, (error) => {
        if (error || !req.user?.email) return next(new Error('Authentication unavailable'));
        socket.data.author = req.user.email;
        next();
      });
    } catch {
      next(new Error('Authentication unavailable'));
    }
  });

  io.on('connection', (socket) => {
    const { author } = socket.data;
    let credits = MAX_PACKETS;
    let lastUpdate = performance.now();

    // Check the shared per-socket budget before dispatching any application event.
    socket.use((packet, next) => {
      const now = performance.now();
      credits = Math.min(MAX_PACKETS, credits + (now - lastUpdate) * PACKETS_PER_SECOND / 1000);
      lastUpdate = now;
      if (credits < 1) {
        const ack = packet.at(-1);
        if (typeof ack === 'function') ack({ ok: false, error: 'Rate limit exceeded' });
        return;
      }
      credits -= 1;
      next();
    });

    function leave() {
      const { room } = socket.data;
      if (room === undefined) return;
      delete socket.data.room;
      socket.leave(`subject:${room}`);
      socket.to(`subject:${room}`).emit('room:presence', { room, author, action: 'leave' });
    }

    socket.on('room:join', (payload, ack) => {
      const reply = typeof ack === 'function' ? ack : () => {};
      const room = typeof payload?.room === 'string' ? payload.room.trim().normalize('NFC') : '';
      if (room.length > MAX_ROOM_LENGTH || !ROOM_NAME.test(room)) {
        return reply({ ok: false, error: 'Invalid room name' });
      }
      if (socket.data.room !== room) {
        leave();
        socket.join(`subject:${room}`);
        socket.data.room = room;
        io.to(`subject:${room}`).emit('room:presence', { room, author, action: 'join' });
      }
      reply({ ok: true });
    });

    socket.on('room:leave', (...args) => {
      leave();
      const ack = args.at(-1);
      if (typeof ack === 'function') ack({ ok: true });
    });

    socket.on('chat:send', (payload, ack) => {
      const reply = typeof ack === 'function' ? ack : () => {};
      const { room } = socket.data;
      if (room === undefined) return reply({ ok: false, error: 'Join a room first' });
      const text = typeof payload?.text === 'string' ? payload.text.trim() : '';
      if (!text || text.length > MAX_TEXT_LENGTH || /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f]/u.test(text)) {
        return reply({ ok: false, error: 'Invalid message text' });
      }
      io.to(`subject:${room}`).emit('chat:message', { room, text, author, createdAt: new Date().toISOString() });
      reply({ ok: true });
    });

    socket.on('disconnecting', leave);
  });

  return io;
};
