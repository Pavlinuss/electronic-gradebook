import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { io } from 'socket.io-client';
import App from '../src/App.jsx';
import SubjectChat from '../src/components/SubjectChat.jsx';
import { initialApiUrl, mongoTarget, socketTargetFor, tokenKeyFor } from '../src/api.js';

vi.mock('socket.io-client', () => ({ io: vi.fn() }));

function mockSocket() {
  const handlers = new Map();
  const socket = {
    connected: false,
    active: true,
    on: vi.fn((event, handler) => handlers.set(event, handler)),
    off: vi.fn(() => handlers.clear()),
    connect: vi.fn(),
    disconnect: vi.fn(),
    emit: vi.fn(),
    trigger(event, payload) {
      if (event === 'connect') socket.connected = true;
      if (event === 'disconnect') socket.connected = false;
      handlers.get(event)?.(payload);
    },
  };
  socket.timeout = vi.fn(() => socket);
  return socket;
}

afterEach(() => {
  cleanup();
  io.mockReset();
  vi.unstubAllGlobals();
  localStorage.clear();
  window.history.replaceState(null, '', window.location.pathname);
});

function enterRoom(name) {
  fireEvent.change(screen.getByLabelText('Комната (предмет)'), { target: { value: name } });
  fireEvent.click(screen.getByRole('button', { name: 'Войти в комнату' }));
}

it('joins a manual room, handles presence before ack, and isolates the capped feed', () => {
  const socket = mockSocket();
  io.mockReturnValue(socket);
  render(<SubjectChat baseUrl="http://localhost:3001" token="jwt" grades={[]} />);
  act(() => socket.trigger('connect'));
  enterRoom('  Math  ');
  expect(socket.emit).toHaveBeenLastCalledWith('room:join', { room: 'Math' }, expect.any(Function));
  expect(screen.getByLabelText('Сообщение').disabled).toBe(true);
  const join = socket.emit.mock.lastCall[2];
  const author = 'math@example.com';
  act(() => {
    socket.trigger('room:presence', { room: 'Math', author, action: 'join' });
    join(null, { ok: true });
  });
  const feed = within(screen.getByRole('log', { name: 'Лента чата' }));
  expect(feed.getByText(/вошёл в комнату/)).toBeTruthy();
  act(() => socket.trigger('room:presence', { room: 'Math', author, action: 'leave' }));
  expect(feed.getByText(/вышел из комнаты/)).toBeTruthy();
  act(() => {
    for (let index = 0; index < 105; index += 1) {
      socket.trigger('chat:message', { room: 'Math', author, text: `message ${index}`, createdAt: '2026-12-02T08:00:00Z' });
    }
    socket.trigger('chat:message', { room: 'Other', author, text: 'not in room' });
  });
  expect(feed.getAllByRole('listitem')).toHaveLength(100);
  expect(feed.queryByText('message 4')).toBeNull();
  expect(feed.getByText('message 5')).toBeTruthy();
  expect(feed.queryByText('not in room')).toBeNull();

  enterRoom('History');
  act(() => socket.emit.mock.lastCall[2](null, { ok: false, error: 'Invalid room' }));
  expect(screen.getByRole('alert').textContent).toBe('Invalid room');
  expect(screen.getByRole('status', { name: 'Статус чата' }).textContent).toContain('Комната: Math');
  enterRoom('History');
  act(() => socket.emit.mock.lastCall[2](new Error('timeout')));
  expect(screen.getByLabelText('Сообщение').disabled).toBe(true);
  enterRoom('History');
  act(() => socket.emit.mock.lastCall[2](null, { ok: true }));
  expect(feed.queryAllByRole('listitem')).toHaveLength(0);
});

it('keeps a draft on timeout and requires rejoin after reconnect before sending', () => {
  const socket = mockSocket();
  io.mockReturnValue(socket);
  render(<SubjectChat baseUrl="http://localhost:3000" token="jwt" grades={[]} />);
  act(() => socket.trigger('connect_error', new Error('offline')));
  expect(screen.getByRole('alert').textContent).toContain('offline');
  act(() => socket.trigger('connect'));
  enterRoom('Math');
  act(() => socket.emit.mock.lastCall[2](null, { ok: true }));
  const message = screen.getByRole('textbox', { name: 'Сообщение' });
  expect(message.maxLength).toBe(2000);
  expect(screen.getByLabelText('Комната (предмет)').maxLength).toBe(100);
  fireEvent.change(message, { target: { value: '  hello  ' } });
  fireEvent.click(screen.getByRole('button', { name: 'Отправить' }));
  expect(socket.timeout).toHaveBeenLastCalledWith(5000);
  expect(socket.emit).toHaveBeenLastCalledWith('chat:send', { text: 'hello' }, expect.any(Function));
  act(() => socket.emit.mock.lastCall[2](new Error('timeout')));
  expect(message.value).toBe('  hello  ');
  expect(screen.getByRole('alert').textContent).toContain('не подтвердил отправку');
  act(() => socket.trigger('disconnect'));
  expect(message.disabled).toBe(true);
  act(() => socket.trigger('connect'));
  expect(socket.emit).toHaveBeenLastCalledWith('room:join', { room: 'Math' }, expect.any(Function));
  expect(message.disabled).toBe(true);
  act(() => socket.emit.mock.lastCall[2](null, { ok: true }));
  expect(message.disabled).toBe(false);
  expect(message.value).toBe('  hello  ');
  fireEvent.click(screen.getByRole('button', { name: 'Отправить' }));
  act(() => socket.emit.mock.lastCall[2](null, { ok: true }));
  expect(message.value).toBe('');
});

it('uses the authenticated API and token, then closes sockets on API switch and logout', async () => {
  const first = mockSocket();
  const second = mockSocket();
  io.mockReturnValueOnce(first).mockReturnValueOnce(second);
  vi.stubGlobal('fetch', vi.fn(async (url) => ({
    ok: true,
    json: async () => url.endsWith('/profile') ? { email: 'demo@example.com', role: 'user' } : [],
  })));
  render(<App />);
  expect(io).not.toHaveBeenCalled();
  cleanup();
  localStorage.setItem(tokenKeyFor(initialApiUrl), 'first-jwt');
  localStorage.setItem(tokenKeyFor(mongoTarget.baseUrl), 'second-jwt');
  render(<App />);

  const chat = await screen.findByRole('button', { name: 'Чат' });
  expect(io).not.toHaveBeenCalled();
  fireEvent.click(chat);
  const region = await screen.findByRole('region', { name: 'Чат по предметам' });
  const [firstUrl, firstOptions] = socketTargetFor(initialApiUrl);
  expect(io).toHaveBeenCalledWith(firstUrl, { ...firstOptions, auth: { token: 'first-jwt' }, autoConnect: false });
  act(() => first.trigger('connect'));
  enterRoom('Math');
  act(() => {
    first.emit.mock.lastCall[2](null, { ok: true });
    first.trigger('chat:message', { room: 'Math', author: 'demo@example.com', text: 'Only PostgreSQL', createdAt: '2026-12-02T08:00:00Z' });
  });
  expect(within(region).getByText('Only PostgreSQL')).toBeTruthy();
  fireEvent.change(within(region).getByLabelText('Сообщение'), { target: { value: 'Unsaved PostgreSQL draft' } });
  expect(window.location.hash).toBe('#chat');
  fireEvent.click(screen.getByRole('button', { name: 'Журнал' }));
  expect(window.location.hash).toBe('#journal');
  expect(screen.queryByRole('region', { name: 'Чат по предметам' })).toBeNull();
  window.history.back();
  const resumed = within(await screen.findByRole('region', { name: 'Чат по предметам' }));
  expect(window.location.hash).toBe('#chat');
  expect(io).toHaveBeenCalledTimes(1);
  expect(first.disconnect).not.toHaveBeenCalled();
  expect(resumed.getByText('Only PostgreSQL')).toBeTruthy();
  expect(resumed.getByLabelText('Сообщение').value).toBe('Unsaved PostgreSQL draft');

  fireEvent.click(screen.getByText('Демонстрационный режим', { selector: 'summary' }));
  fireEvent.click(screen.getByRole('button', { name: 'Открыть демо MongoDB' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Чат' }));
  const [secondUrl, secondOptions] = socketTargetFor(mongoTarget.baseUrl);
  await waitFor(() => expect(io).toHaveBeenLastCalledWith(secondUrl, { ...secondOptions, auth: { token: 'second-jwt' }, autoConnect: false }));
  const otherRegion = await screen.findByRole('region', { name: 'Чат по предметам' });
  expect(within(otherRegion).queryByText('Only PostgreSQL')).toBeNull();
  expect(within(otherRegion).getByLabelText('Сообщение').value).toBe('');
  expect(first.off).toHaveBeenCalledOnce();
  expect(first.disconnect).toHaveBeenCalledOnce();
  fireEvent.click(screen.getByRole('button', { name: 'Выйти' }));
  expect(second.disconnect).toHaveBeenCalledOnce();
  expect(screen.queryByRole('region', { name: 'Чат по предметам' })).toBeNull();
});
