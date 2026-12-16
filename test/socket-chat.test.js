const { createServer } = require('node:http');
const { once } = require('node:events');
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { io: connect } = require('socket.io-client');
const attachChat = require('../socket-chat');

test('chat authenticates, acknowledges, and broadcasts only inside a room', { timeout: 8000 }, async (t) => {
  const server = createServer();
  const origin = 'http://localhost:5173';
  const io = attachChat(server, {
    corsOptions: { origin: [origin] },
    authenticate(req, res, next) {
      const token = req.get('Authorization')?.slice('Bearer '.length);
      if (!['alice', 'bob', 'carol'].includes(token)) {
        return res.status(401).json({ error: 'Unauthorized' });
      }
      req.user = { email: `${token}@example.test` };
      return next();
    },
  });
  const clients = [];
  t.after(async () => {
    for (const socket of clients) socket.disconnect();
    await io.close();
  });
  const listening = once(server, 'listening');
  server.listen(0, '127.0.0.1');
  await listening;

  function client(token, requestOrigin = origin) {
    const socket = connect(`http://127.0.0.1:${server.address().port}`, {
      auth: { token }, autoConnect: false, reconnection: false,
      transports: ['websocket'], extraHeaders: { Origin: requestOrigin },
    });
    clients.push(socket);
    return socket;
  }

  for (const socket of [client('unknown'), client('alice', 'https://other.example')]) {
    const rejected = new Promise((resolve, reject) => {
      socket.once('connect_error', resolve);
      socket.once('connect', () => reject(new Error('Unexpected connection')));
    });
    socket.connect();
    await rejected;
  }

  const [alice, bob, carol] = ['alice', 'bob', 'carol'].map((token) => client(token));
  await Promise.all([alice, bob, carol].map(async (socket) => {
    const ready = new Promise((resolve, reject) => {
      socket.once('connect', resolve);
      socket.once('connect_error', reject);
    });
    socket.connect();
    await ready;
  }));
  const send = (socket, event, data) => socket.timeout(1000).emitWithAck(event, data);
  const room = 'Математика';
  assert.equal((await send(alice, 'chat:send', { text: 'No room' })).ok, false);
  assert.equal((await send(alice, 'room:join', { room })).ok, true);
  assert.equal((await send(carol, 'room:join', { room: 'Физика' })).ok, true);
  const joined = once(alice, 'room:presence');
  assert.equal((await send(bob, 'room:join', { room })).ok, true);
  assert.deepEqual((await joined)[0], { room, author: 'bob@example.test', action: 'join' });
  assert.equal((await send(alice, 'chat:send', { text: '   ' })).ok, false);

  const bobMessage = once(bob, 'chat:message');
  const aliceMessage = once(alice, 'chat:message');
  const outsideMessages = [];
  carol.on('chat:message', (message) => outsideMessages.push(message));
  assert.equal((await send(alice, 'chat:send', { text: 'Hello', author: 'forged' })).ok, true);
  const [message] = await bobMessage;
  assert.deepEqual((await aliceMessage)[0], message);
  assert.equal(message.room, room);
  assert.equal(message.text, 'Hello');
  assert.equal(message.author, 'alice@example.test');
  assert.ok(Number.isFinite(Date.parse(message.createdAt)));

  const switched = once(alice, 'room:presence');
  assert.equal((await send(bob, 'room:join', { room: 'Физика' })).ok, true);
  assert.deepEqual((await switched)[0], { room, author: 'bob@example.test', action: 'leave' });
  const disconnected = once(carol, 'room:presence');
  bob.disconnect();
  assert.deepEqual((await disconnected)[0], { room: 'Физика', author: 'bob@example.test', action: 'leave' });
  assert.deepEqual(outsideMessages, []);
});
