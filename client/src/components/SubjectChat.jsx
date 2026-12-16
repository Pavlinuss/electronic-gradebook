import { useEffect, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import { socketTargetFor } from '../api.js';

const ROOM_LIMIT = 100;
const TEXT_LIMIT = 2000;
const FEED_LIMIT = 100;
const ACK_TIMEOUT = 5000;
const DEFAULT_SUBJECTS = ['Математика', 'Информатика', 'История'];

export default function SubjectChat({ baseUrl, token, grades }) {
  const session = useRef(null);
  const nextEntryId = useRef(0);
  const feed = useRef(null);
  const followFeed = useRef(true);
  const [connection, setConnection] = useState('Подключение к чату…');
  const [connected, setConnected] = useState(false);
  const [roomInput, setRoomInput] = useState('');
  const [room, setRoom] = useState('');
  const [joining, setJoining] = useState('');
  const [sending, setSending] = useState(false);
  const [draft, setDraft] = useState('');
  const [entries, setEntries] = useState([]);
  const [connectionError, setConnectionError] = useState('');
  const [actionError, setActionError] = useState('');

  useEffect(() => {
    const [origin, options] = socketTargetFor(baseUrl);
    const socket = io(origin, { ...options, auth: { token }, autoConnect: false });
    let desiredRoom = '';
    let activeRoom = '';
    let historyRoom = '';
    let pendingJoin = null;
    let pendingSend = null;
    let disposed = false;

    function append(event) {
      if (!event.room || (event.room !== pendingJoin?.room && event.room !== activeRoom)) return;
      const entry = { ...event, id: ++nextEntryId.current };
      // The server can broadcast to the new room before acknowledging the join.
      if (pendingJoin?.room === event.room) {
        pendingJoin.entries.push(entry);
        if (pendingJoin.entries.length > FEED_LIMIT) pendingJoin.entries.shift();
      } else {
        setEntries((previous) => [...previous, entry].slice(-FEED_LIMIT));
      }
    }

    function join(target, restoring = false) {
      if (!socket.connected || pendingJoin || pendingSend || target === activeRoom) return;
      const request = { room: target, entries: [] };
      const previousRoom = activeRoom;
      pendingJoin = request;
      desiredRoom = target;
      setJoining(target);
      if (!restoring) setActionError('');
      socket.timeout(ACK_TIMEOUT).emit('room:join', { room: target }, (failure, ack) => {
        if (disposed || !socket.connected || pendingJoin !== request) return;
        pendingJoin = null;
        setJoining('');
        if (failure) {
          // The server may already have switched rooms, so sending is unsafe until a new join succeeds.
          activeRoom = '';
          setRoom('');
          setActionError('Сервер не подтвердил вход. Повторите вход в комнату.');
        } else if (!ack?.ok) {
          if (previousRoom) desiredRoom = previousRoom;
          setActionError(ack?.error || 'Не удалось войти в комнату.');
        } else {
          activeRoom = target;
          setRoom(target);
          const sameRoom = target === historyRoom;
          historyRoom = target;
          if (!sameRoom) {
            followFeed.current = true;
            setDraft('');
          }
          setEntries((previous) => [...(sameRoom ? previous : []), ...request.entries].slice(-FEED_LIMIT));
        }
      });
    }

    function send(text) {
      if (!socket.connected || !activeRoom || pendingJoin || pendingSend) return;
      const request = Symbol();
      pendingSend = request;
      setSending(true);
      setActionError('');
      socket.timeout(ACK_TIMEOUT).emit('chat:send', { text }, (failure, ack) => {
        if (disposed || !socket.connected || pendingSend !== request) return;
        pendingSend = null;
        setSending(false);
        if (failure) setActionError('Сервер не подтвердил отправку. Проверьте ленту перед повтором.');
        else if (!ack?.ok) setActionError(ack?.error || 'Не удалось отправить сообщение.');
        else setDraft('');
      });
    }

    session.current = { join, send, connect: () => {
      setConnection('Подключение к чату…');
      setConnectionError('');
      socket.connect();
    } };
    socket.on('connect', () => {
      setConnected(true);
      setConnection('Чат подключён');
      setConnectionError('');
      if (desiredRoom) join(desiredRoom, true);
    });
    socket.on('disconnect', () => {
      if (pendingSend) setActionError('Соединение прервано до подтверждения отправки. Проверьте ленту перед повтором.');
      activeRoom = '';
      pendingJoin = null;
      pendingSend = null;
      setConnected(false);
      setRoom('');
      setJoining('');
      setSending(false);
      setConnection(socket.active ? 'Переподключение к чату…' : 'Чат отключён');
    });
    socket.on('connect_error', (error) => {
      setConnectionError(`Чат недоступен: ${error.message}`);
      setConnection(socket.active ? 'Переподключение к чату…' : 'Чат отключён');
    });
    socket.on('chat:message', ({ room, text, author, createdAt }) => append({ room, text, author, createdAt }));
    socket.on('room:presence', ({ room, author, action }) => {
      if (action === 'join' || action === 'leave') append({ room, author, action });
    });
    socket.connect();

    return () => {
      disposed = true;
      session.current = null;
      socket.off();
      socket.disconnect();
    };
  }, [baseUrl, token]);

  useEffect(() => {
    if (followFeed.current) feed.current.scrollTop = feed.current.scrollHeight;
  }, [entries]);

  const targetRoom = roomInput.trim().normalize('NFC');
  const text = draft.trim();
  const subjects = [...new Set([...DEFAULT_SUBJECTS, ...grades.map(({ subject }) => subject.trim().normalize('NFC'))])]
    .filter((subject) => subject && subject.length <= ROOM_LIMIT)
    .slice(0, FEED_LIMIT);

  return (
    <section id="subject-chat" className="panel chat-panel" aria-labelledby="chat-title">
      <div className="panel-heading">
        <div>
          <p className="eyebrow">Общение</p>
          <h2 id="chat-title">Чат по предметам</h2>
        </div>
      </div>
      <p className="chat-no-history">Чат без истории. Сообщения видны в открытой комнате и не восстанавливаются после обновления страницы.</p>
      <p className="chat-status" role="status" aria-label="Статус чата">
        {connection}{joining ? ` · Вход: ${joining}…` : room ? ` · Комната: ${room}` : ''}
      </p>
      {(connectionError || actionError) && (
        <p className="message error-message" role="alert">{connectionError || actionError}</p>
      )}
      <form className="chat-controls" onSubmit={(event) => {
        event.preventDefault();
        if (targetRoom && targetRoom.length <= ROOM_LIMIT) session.current?.join(targetRoom);
      }}>
        <label className="field" htmlFor="chat-room">
          <span className="field-label">Комната (предмет)</span>
          <input id="chat-room" list="chat-subjects" value={roomInput} maxLength={ROOM_LIMIT}
            onChange={(event) => setRoomInput(event.target.value)} placeholder="Выберите или введите предмет" />
        </label>
        <datalist id="chat-subjects">
          {subjects.map((subject) => <option key={subject} value={subject} />)}
        </datalist>
        <button className="button button-primary" disabled={!connected || Boolean(joining) || sending || !targetRoom || targetRoom === room}>
          Войти в комнату
        </button>
        {!connected && (connectionError || connection === 'Чат отключён') && (
          <button type="button" className="button button-ghost" onClick={() => session.current?.connect()}>
            Переподключить чат
          </button>
        )}
      </form>
      <div className="chat-feed" role="log" aria-label="Лента чата" tabIndex={0} ref={feed} onScroll={({ currentTarget }) => {
        const { scrollHeight, scrollTop, clientHeight } = currentTarget;
        followFeed.current = scrollHeight - scrollTop - clientHeight < 8;
      }}>
        {room && entries.length ? (
          <ul>
            {entries.map(({ id, author, action, text: message, createdAt }) => (
              <li key={id} className={action ? 'chat-presence' : 'chat-entry'}>
                <strong>{author}</strong>
                {action ? (action === 'join' ? ' · вошёл в комнату' : ' · вышел из комнаты') : (
                  <>{createdAt && <time dateTime={createdAt}>{new Date(createdAt).toLocaleTimeString('ru-RU')}</time>}
                    <p>{message}</p></>
                )}
              </li>
            ))}
          </ul>
        ) : <p className="chat-presence">{room ? 'Пока нет сообщений.' : 'Войдите в комнату, чтобы начать чат.'}</p>}
      </div>
      <form className="chat-controls" onSubmit={(event) => {
        event.preventDefault();
        if (text && text.length <= TEXT_LIMIT) session.current?.send(text);
      }}>
        <label className="field" htmlFor="chat-message">
          <span className="field-label" id="chat-message-label">Сообщение</span>
          <textarea id="chat-message" value={draft} maxLength={TEXT_LIMIT} disabled={!connected || !room || Boolean(joining) || sending}
            onChange={(event) => setDraft(event.target.value)} aria-labelledby="chat-message-label" aria-describedby="chat-message-count" />
          <span className="field-counter" id="chat-message-count">{draft.length} / {TEXT_LIMIT}</span>
        </label>
        <button className="button button-primary" disabled={!connected || !room || Boolean(joining) || sending || !text}>
          {sending ? 'Отправка…' : 'Отправить'}
        </button>
      </form>
    </section>
  );
}
