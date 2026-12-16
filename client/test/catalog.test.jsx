import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import App from '../src/App.jsx';
import { mongoTarget, postgresTarget, tokenKeyFor } from '../src/api.js';

const pg = postgresTarget.baseUrl;
const math = { id: 11, name: 'Математика' };
const deadline = { id: 21, subjectId: math.id, title: 'Решить задачи', description: 'Страницы 30–42', dueDate: '2026-12-14' };
const later = { ...deadline, id: 22, title: 'Повторить теорию', dueDate: '2026-12-21' };
const grade = { id: 31, subject: 'Алгебра', student: 'Иван', value: 5, semester: 1, date: '2026-12-10', comment: '' };
const today = { date: '2026-12-14', timeZone: 'Europe/Minsk', assignments: [later, deadline] };
const response = (data, status = 200) => ({ status, ok: status < 400, json: async () => data });
const error = (status, code) => response({ error: code, code }, status);

function flow({ role = 'user', handlers = {}, getPostgresToken = () => 'pg-jwt' } = {}) {
  const user = { id: 101, email: 'reader@example.com', role };
  const defaults = {
    [`GET ${pg}/profile`]: () => response(user),
    [`GET ${pg}/grades`]: () => response([grade]),
    [`GET ${pg}/today`]: () => response(today),
    [`GET ${pg}/my-results`]: () => response([]),
    [`GET ${pg}/subjects`]: () => response([math]),
    [`GET ${pg}/assignments`]: () => response([deadline, later]),
    ...handlers,
  };
  const fetch = vi.fn(async (url, options) => {
    const method = options.method ?? 'GET';
    const key = `${method} ${url}`;
    const handle = defaults[key];
    expect(handle, `unexpected HTTP request ${key}`).toBeTypeOf('function');
    const token = url.startsWith(`${mongoTarget.baseUrl}/`) ? 'mongo-jwt' : getPostgresToken();
    expect(options.headers.Authorization).toBe(url.endsWith('/auth/login') ? undefined : `Bearer ${token}`);
    return handle(options.body ? JSON.parse(options.body) : undefined, options);
  });
  vi.stubGlobal('fetch', fetch);
  localStorage.setItem(tokenKeyFor(pg), 'pg-jwt');
  render(<App />);
  return fetch;
}

function queryCalls(fetch, method, url) {
  return fetch.mock.calls.filter(([target, options]) => target === url && (options.method ?? 'GET') === method);
}

function button(name, scope = screen) {
  return scope.getByRole('button', { name });
}

async function open(name) {
  const nav = await screen.findByRole('navigation', { name: 'Разделы дневника' });
  const tab = await within(nav).findByRole('button', { name });
  fireEvent.click(tab);
  expect(tab.getAttribute('aria-current')).toBe('page');
}

function change(scope, label, value) {
  fireEvent.change(scope.getByLabelText(label, { exact: true }), { target: { value } });
}

function itemWith(heading) {
  const listItem = screen.getByRole('heading', { name: heading }).closest('li');
  expect(listItem).not.toBeNull();
  return within(listItem);
}

function deferred() {
  let resolve;
  const promise = new Promise((done) => { resolve = done; });
  return { promise, resolve };
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  localStorage.clear();
  window.history.replaceState(null, '', window.location.pathname);
});

it('shows student Today without the common journal and links tasks and personal results to the right assignment', async () => {
  const report = { ...deadline, id: 23, title: 'Сдать отчёт', dueDate: '2026-12-01' };
  await act(async () => flow({ handlers: {
    [`GET ${pg}/assignments`]: () => response([report, deadline, later]),
    [`GET ${pg}/my-results`]: () => response([{ assignmentId: report.id, score: 5, explanation: 'Вывод обоснован', gradedAt: '2026-12-14T08:00:00Z' }]),
  } }));
  const review = within(screen.getByRole('region', { name: 'Сегодня' }));
  expect(button('Сегодня').getAttribute('aria-current')).toBe('page');
  expect(review.queryByText(/общего журнала|Алгебра · Иван/)).toBeNull();
  expect(review.queryByRole('button', { name: 'Открыть журнал' })).toBeNull();
  expect(review.queryByRole('link', { name: 'Опубликовать задание' })).toBeNull();
  const deadlines = within(review.getByRole('region', { name: 'Ближайшие задания' }));
  expect(deadlines.getByRole('heading', { name: deadline.title })).toBeTruthy();
  expect(deadlines.getByRole('time').dateTime).toBe(deadline.dueDate);
  expect(deadlines.getByRole('link', { name: 'Открыть задание' }).getAttribute('href')).toBe('#assignments/21');
  const upcoming = within(review.getByRole('region', { name: 'Дальше по плану' }));
  expect(upcoming.getByRole('heading', { name: later.title })).toBeTruthy();
  expect(upcoming.getByRole('time').dateTime).toBe(later.dueDate);
  const results = within(review.getByRole('region', { name: 'Мои результаты' }));
  const resultLink = await results.findByRole('link', { name: /открыть задание/i });
  expect(resultLink.getAttribute('href')).toBe('#assignments/23');
  expect(results.getByText(/Вывод обоснован/)).toBeTruthy();
  fireEvent.click(resultLink);
  const assignment = await screen.findByRole('region', { name: 'Задания' });
  const card = (await within(assignment).findByRole('heading', { name: report.title })).closest('li');
  expect(card.id).toBe('assignment-23');
  await waitFor(() => expect(document.activeElement).toBe(card));

  for (const [section, writeAction] of [['Журнал', 'Добавить оценку'], ['Предметы', 'Добавить предмет'], ['Задания', 'Добавить задание']]) {
    await open(section);
    expect(screen.queryByRole('button', { name: writeAction })).toBeNull();
  }
  for (const name of ['Изменить', 'Удалить']) {
    expect(screen.queryByRole('button', { name })).toBeNull();
  }
});

it('restores an assignment hash after remount and returns to Today with browser Back', async () => {
  window.history.replaceState(null, '', '#today');
  flow();
  const deadlines = within(await screen.findByRole('region', { name: 'Ближайшие задания' }));
  const link = deadlines.getByRole('link', { name: 'Открыть задание' });
  fireEvent.click(link);
  async function expectTarget() {
    const assignments = within(await screen.findByRole('region', { name: 'Задания' }));
    const card = (await assignments.findByRole('heading', { name: deadline.title })).closest('li');
    expect(window.location.hash).toBe('#assignments/21');
    expect(button('Задания').getAttribute('aria-current')).toBe('page');
    expect(card.id).toBe('assignment-21');
    expect(card.tabIndex).toBe(-1);
    await waitFor(() => expect(document.activeElement).toBe(card));
  }
  await expectTarget();
  cleanup();
  flow();
  await expectTarget();
  window.history.back();
  expect(await screen.findByRole('heading', { name: 'Сегодня' })).toBeTruthy();
  expect(window.location.hash).toBe('#today');
  expect(button('Сегодня').getAttribute('aria-current')).toBe('page');
});

it('shows empty student Today and no announcement when the server omits it', async () => {
  const fetch = flow({ handlers: { [`GET ${pg}/today`]: () => response({ ...today, assignments: [] }) } });
  const review = within(await screen.findByRole('region', { name: 'Сегодня' }));
  expect(await review.findByText('На этот период нет заданий.')).toBeTruthy();
  expect(await review.findByText('У вас пока нет результатов по заданиям.')).toBeTruthy();
  expect(review.queryByRole('link', { name: 'Открыть задание' })).toBeNull();
  expect(review.queryByRole('region', { name: 'Объявление' })).toBeNull();
  expect(queryCalls(fetch, 'GET', `${pg}/assignments`)).toHaveLength(0);
});

it.each([undefined, math.id])('renders the optional Today announcement with subjectId %s', async (subjectId) => {
  const announcement = { title: 'Важно', text: 'Сроки обновлены', ...(subjectId !== undefined && { subjectId }) };
  flow({ handlers: { [`GET ${pg}/today`]: () => response({ ...today, announcement }) } });
  const notice = within(await screen.findByRole('region', { name: 'Объявление' }));
  expect(notice.getByText(announcement.title)).toBeTruthy();
  expect(notice.getByText(announcement.text)).toBeTruthy();
  if (subjectId) expect(await notice.findByText(math.name)).toBeTruthy();
  else expect(notice.queryByText(math.name)).toBeNull();
});

it('opens the assignment creation form directly from teacher Today after data loads', async () => {
  const list = deferred();
  flow({ role: 'admin', handlers: { [`GET ${pg}/assignments`]: () => list.promise } });
  const link = await screen.findByRole('link', { name: 'Опубликовать задание' });
  expect(link.getAttribute('href')).toBe('#assignments/new');
  expect(screen.queryByRole('region', { name: 'Мои результаты' })).toBeNull();
  fireEvent.click(link);
  const assignments = within(await screen.findByRole('region', { name: 'Задания' }));
  expect(assignments.queryByRole('form')).toBeNull();
  await act(async () => list.resolve(response([deadline, later])));
  const form = await assignments.findByRole('form', { name: 'Опубликовать задание' });
  expect(window.location.hash).toBe('#assignments/new');
  expect(button('Задания').getAttribute('aria-current')).toBe('page');
  expect(form.id).toBe('assignment-create');
  const subject = within(form).getByLabelText('Предмет');
  expect(within(subject).getByRole('option', { name: math.name }).value).toBe(String(math.id));
  await waitFor(() => expect(document.activeElement).toBe(subject));
});

it('directs a teacher with no subjects to the subjects section instead of an unusable assignment form', async () => {
  const fetch = flow({ role: 'admin', handlers: {
    [`GET ${pg}/today`]: () => response({ ...today, assignments: [] }),
    [`GET ${pg}/subjects`]: () => response([]),
  } });
  const publish = await screen.findByRole('link', { name: 'Опубликовать задание' });
  fireEvent.click(publish);
  const assignments = within(await screen.findByRole('region', { name: 'Задания' }));
  expect(await assignments.findByText(/сначала создайте предмет/i)).toBeTruthy();
  expect(button('Добавить задание', assignments).disabled).toBe(true);
  expect(assignments.queryByRole('form', { name: 'Опубликовать задание' })).toBeNull();
  fireEvent.click(button('Открыть предметы', assignments));
  expect(window.location.hash).toBe('#subjects');
  expect(await screen.findByText('Предметов пока нет.')).toBeTruthy();
  expect(button('Предметы').getAttribute('aria-current')).toBe('page');
  expect(screen.queryByRole('form', { name: 'Добавить задание' })).toBeNull();
  expect(queryCalls(fetch, 'POST', `${pg}/assignments`)).toHaveLength(0);
});

it('opens grading for only the requested assignment from teacher Today', async () => {
  const eligible = vi.fn(() => response([{ id: 42, label: 'Ученик #42' }]));
  flow({ role: 'admin', handlers: { [`GET ${pg}/demo/students`]: eligible } });
  const link = await screen.findByRole('link', { name: 'К проверке' });
  expect(eligible).not.toHaveBeenCalled();
  expect(link.getAttribute('href')).toBe('#assignments/21');
  fireEvent.click(link);
  const assignments = within(await screen.findByRole('region', { name: 'Задания' }));
  const card = (await assignments.findByRole('heading', { name: deadline.title })).closest('li');
  const resultForm = await within(card).findByRole('form', { name: 'Выставить результат' });
  expect(resultForm.closest('details').open).toBe(true);
  expect(itemWith(later.title).getByText('Выставить результат').closest('details').open).toBe(false);
  await within(resultForm).findByRole('option', { name: 'Ученик #42' });
  await waitFor(() => expect(document.activeElement).toBe(card));
});

it('does not override an explicitly opened journal when capability probing resolves late', async () => {
  const probe = deferred();
  flow({ handlers: { [`GET ${pg}/today`]: () => probe.promise } });
  const journal = await screen.findByRole('button', { name: 'Журнал' });
  fireEvent.click(journal);
  await act(async () => probe.resolve(response(today)));
  expect(await screen.findByRole('button', { name: 'Сегодня' })).toBeTruthy();
  expect(journal.getAttribute('aria-current')).toBe('page');
  expect(screen.queryByRole('region', { name: 'Сегодня' })).toBeNull();
});

it('falls back to the journal for a catalog hash when Today is disabled and does not probe Mongo on switching', async () => {
  window.history.replaceState(null, '', '#assignments/21');
  const fetch = flow({ handlers: {
    [`GET ${pg}/today`]: () => error(404, 'NOT_FOUND'),
    [`GET ${mongoTarget.baseUrl}/profile`]: () => response({ id: 'mongo-user', email: 'mongo@example.com', role: 'user' }),
    [`GET ${mongoTarget.baseUrl}/grades`]: () => response([{ ...grade, id: 'mongo-grade', student: 'Только Mongo' }]),
  } });
  localStorage.setItem(tokenKeyFor(mongoTarget.baseUrl), 'mongo-jwt');
  expect(await screen.findByText('Иван')).toBeTruthy();
  await waitFor(() => expect(queryCalls(fetch, 'GET', `${pg}/today`)).toHaveLength(1));
  expect(button('Журнал').getAttribute('aria-current')).toBe('page');
  expect(screen.queryByRole('button', { name: 'Сегодня' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Предметы' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Задания' })).toBeNull();
  fireEvent.click(screen.getByText('Демонстрационный режим', { selector: 'summary' }));
  fireEvent.click(button('Открыть демо MongoDB'));
  expect(await screen.findByText('Только Mongo')).toBeTruthy();
  expect(screen.queryByText('Иван')).toBeNull();
  expect(screen.queryByRole('button', { name: 'Предметы' })).toBeNull();
  expect(fetch.mock.calls.filter(([url]) => url.startsWith(`${mongoTarget.baseUrl}/`)).map(([url]) => url).sort())
    .toEqual(['grades', 'profile'].map((path) => `${mongoTarget.baseUrl}/${path}`));
  expect(queryCalls(fetch, 'GET', `${pg}/subjects`)).toHaveLength(0);
});

it('admin can create, edit and delete subjects; duplicate and in-use conflicts leave data intact', async () => {
  const history = { id: 12, name: 'История' };
  const post = vi.fn().mockReturnValueOnce(error(409, 'DUPLICATE_SUBJECT')).mockReturnValueOnce(response(history, 201));
  const put = vi.fn(() => response({ ...history, name: 'История Беларуси' }));
  const remove = vi.fn(() => response(null, 204));
  const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValue(true);
  flow({ role: 'admin', handlers: {
    [`POST ${pg}/subjects`]: post,
    [`PUT ${pg}/subjects/${history.id}`]: put,
    [`DELETE ${pg}/subjects/${math.id}`]: () => error(409, 'SUBJECT_IN_USE'),
    [`DELETE ${pg}/subjects/${history.id}`]: remove,
  } });
  await open('Предметы');
  await screen.findByRole('heading', { name: math.name });
  const add = button('Добавить предмет');
  fireEvent.click(add);
  const form = within(screen.getByRole('form', { name: 'Добавить предмет' }));
  expect(document.activeElement).toBe(form.getByLabelText('Название предмета'));
  change(form, 'Название предмета', '  МАТЕМАТИКА  ');
  fireEvent.click(button('Сохранить', form));
  expect((await form.findByRole('alert')).textContent).toMatch(/уже существует/i);
  expect(form.getByLabelText('Название предмета').value).toBe('  МАТЕМАТИКА  ');
  expect(post.mock.calls[0][0]).toEqual({ name: 'МАТЕМАТИКА' });
  change(form, 'Название предмета', history.name);
  fireEvent.click(button('Сохранить', form));
  await screen.findByRole('heading', { name: history.name });
  expect(screen.queryByRole('form')).toBeNull();
  expect(document.activeElement).toBe(add);
  fireEvent.click(button('Изменить', itemWith(history.name)));
  const editor = within(screen.getByRole('form', { name: 'Изменить предмет' }));
  expect(editor.getByLabelText('Название предмета').value).toBe(history.name);
  change(editor, 'Название предмета', 'История Беларуси');
  fireEvent.click(button('Сохранить', editor));
  await screen.findByRole('heading', { name: 'История Беларуси' });
  expect(put.mock.calls[0][0]).toEqual({ name: 'История Беларуси' });
  fireEvent.click(button('Удалить', itemWith('История Беларуси')));
  expect(confirm).toHaveBeenCalledTimes(1);
  expect(remove).not.toHaveBeenCalled();
  fireEvent.click(button('Удалить', itemWith(math.name)));
  expect((await screen.findByRole('alert')).textContent).toMatch(/относятся задания/i);
  expect(screen.getByRole('heading', { name: math.name })).toBeTruthy();
  fireEvent.click(button('Удалить', itemWith('История Беларуси')));
  await waitFor(() => expect(screen.queryByRole('heading', { name: 'История Беларуси' })).toBeNull());
  expect(remove).toHaveBeenCalledTimes(1);
});

it('admin retries assignment load, keeps a draft pending, and refreshes Today after assignment CRUD', async () => {
  let assignments = [deadline];
  const getAssignments = vi.fn().mockReturnValueOnce(error(503, 'UNAVAILABLE')).mockImplementation(() => response(assignments));
  const save = deferred();
  const post = vi.fn(async (values) => {
    await save.promise;
    const created = { id: 22, ...values };
    assignments = [...assignments, created];
    return response(created, 201);
  });
  const put = vi.fn((values) => {
    const updated = { id: 22, ...values };
    assignments = assignments.map((row) => row.id === 22 ? updated : row);
    return response(updated);
  });
  const remove = vi.fn(() => {
    assignments = assignments.filter(({ id }) => id !== 22);
    return response(null, 204);
  });
  vi.spyOn(window, 'confirm').mockReturnValue(true);
  const fetch = flow({ role: 'admin', handlers: {
    [`GET ${pg}/today`]: () => response({ ...today, assignments }),
    [`GET ${pg}/assignments`]: getAssignments,
    [`POST ${pg}/assignments`]: post,
    [`PUT ${pg}/assignments/22`]: put,
    [`DELETE ${pg}/assignments/22`]: remove,
  } });
  await open('Задания');
  const tab = within(screen.getByRole('region', { name: 'Задания' }));
  await tab.findByRole('alert');
  expect(button('Добавить задание', tab).disabled).toBe(true);
  fireEvent.click(button('Повторить загрузку', tab));
  await tab.findByRole('heading', { name: deadline.title });
  expect(getAssignments).toHaveBeenCalledTimes(2);
  fireEvent.click(button('Добавить задание', tab));
  const form = within(screen.getByRole('form', { name: 'Добавить задание' }));
  change(form, 'Предмет', String(math.id));
  change(form, 'Название задания', '  Подготовить доклад  ');
  change(form, 'Описание', 'Три слайда');
  change(form, 'Срок сдачи', '2026-12-19');
  fireEvent.click(button('Сохранить', form));
  expect(post.mock.calls[0][0]).toEqual({ subjectId: math.id, title: 'Подготовить доклад', description: 'Три слайда', dueDate: '2026-12-19' });
  expect(button('Отмена', form).disabled).toBe(true);
  expect(screen.queryByRole('heading', { name: 'Подготовить доклад' })).toBeNull();
  await act(async () => save.resolve());
  await tab.findByRole('heading', { name: 'Подготовить доклад' });
  await open('Сегодня');
  expect(await screen.findByRole('heading', { name: 'Подготовить доклад' })).toBeTruthy();
  await open('Задания');
  fireEvent.click(button('Изменить', itemWith('Подготовить доклад')));
  const editForm = within(screen.getByRole('form', { name: 'Изменить задание' }));
  expect(editForm.getByLabelText('Срок сдачи').value).toBe('2026-12-19');
  change(editForm, 'Название задания', 'Сдать доклад');
  fireEvent.click(button('Сохранить', editForm));
  await tab.findByRole('heading', { name: 'Сдать доклад' });
  expect(put).toHaveBeenCalledTimes(1);
  fireEvent.click(button('Удалить', itemWith('Сдать доклад')));
  await waitFor(() => expect(tab.queryByRole('heading', { name: 'Сдать доклад' })).toBeNull());
  expect(remove).toHaveBeenCalledTimes(1);
  await open('Сегодня');
  expect(screen.queryByRole('heading', { name: 'Сдать доклад' })).toBeNull();
  expect(queryCalls(fetch, 'GET', `${pg}/today`).length).toBeGreaterThanOrEqual(4);
});

it('loads eligible students on demand and keeps the grading draft after a duplicate', async () => {
  const eligible = vi.fn().mockReturnValueOnce(error(503, 'UNAVAILABLE'))
    .mockReturnValue(response([{ id: 42, label: 'Ученик #42' }]));
  const failed = deferred();
  const post = vi.fn().mockReturnValueOnce(failed.promise).mockReturnValue(response({
    assignmentId: deadline.id, studentUserId: 42, score: 4, explanation: 'Проверить второй шаг', gradedAt: '2026-12-14T08:00:00Z',
  }, 201));
  const fetch = flow({ role: 'admin', handlers: {
    [`GET ${pg}/demo/students`]: eligible,
    [`POST ${pg}/assignments/${deadline.id}/results`]: post,
  } });
  await open('Задания');
  await screen.findByRole('heading', { name: deadline.title });
  expect(eligible).not.toHaveBeenCalled();
  const item = itemWith(deadline.title);
  fireEvent.click(item.getByText('Выставить результат', { selector: 'summary' }));
  const formNode = await item.findByRole('form', { name: 'Выставить результат' });
  const form = within(formNode);
  expect((await form.findByRole('alert')).textContent).toMatch(/загрузить список учеников/i);
  expect(button('Сохранить результат', form).disabled).toBe(true);
  fireEvent.click(button('Повторить загрузку', form));
  await form.findByRole('option', { name: 'Ученик #42' });
  change(form, 'Ученик', '42');
  change(form, 'Оценка', '5');
  change(form, 'Пояснение', '  Проверить второй шаг  ');
  fireEvent.click(button('Сохранить результат', form));
  fireEvent.submit(formNode); // even a second submit event may not start another POST
  expect(post).toHaveBeenCalledTimes(1);
  expect(post.mock.calls[0][0]).toEqual({ studentUserId: 42, score: 5, explanation: 'Проверить второй шаг' });
  await act(async () => failed.resolve(error(409, 'DUPLICATE_RESULT')));
  expect((await form.findByRole('alert')).textContent).toMatch(/уже выставлен/i);
  expect(form.getByLabelText('Ученик').value).toBe('42');
  expect(form.getByLabelText('Пояснение').value).toBe('  Проверить второй шаг  ');
  change(form, 'Оценка', '4');
  fireEvent.click(button('Сохранить результат', form));
  expect(await form.findByText('Результат сохранён.')).toBeTruthy();
  expect(post.mock.calls[1][0]).toEqual({ studentUserId: 42, score: 4, explanation: 'Проверить второй шаг' });
  expect(form.getByLabelText('Пояснение').value).toBe('');
  expect(queryCalls(fetch, 'GET', `${pg}/my-results`)).toHaveLength(0);
});

it('does not show previous personal results when another reader logs in during a refresh', async () => {
  const oldRefresh = deferred();
  let token = 'pg-jwt';
  const oldResult = { assignmentId: deadline.id, score: 5, explanation: 'Личное пояснение первого', gradedAt: '2026-12-14T08:00:00Z' };
  const getResults = vi.fn().mockReturnValueOnce(response([oldResult])).mockReturnValueOnce(oldRefresh.promise)
    .mockReturnValue(response([]));
  flow({ getPostgresToken: () => token, handlers: {
    [`POST ${pg}/auth/login`]: () => { token = 'new-account-jwt'; return response({ token }); },
    [`GET ${pg}/my-results`]: getResults,
  } });
  const oldRegion = within(await screen.findByRole('region', { name: 'Мои результаты' }));
  expect(await oldRegion.findByText(/Личное пояснение первого/)).toBeTruthy();
  expect(screen.queryByText('Выставить результат', { selector: 'summary' })).toBeNull();
  fireEvent.click(button('Обновить результаты', oldRegion));
  expect(getResults).toHaveBeenCalledTimes(2);
  const pendingSignal = getResults.mock.calls[1][1].signal;
  fireEvent.click(button('Выйти'));
  expect(pendingSignal.aborted).toBe(true);
  change(screen, 'Email', 'second@example.com');
  change(screen, 'Пароль', 'Password123!');
  fireEvent.click(button('Войти'));
  const newRegion = within(await screen.findByRole('region', { name: 'Мои результаты' }));
  expect(await newRegion.findByText('У вас пока нет результатов по заданиям.')).toBeTruthy();
  await act(async () => oldRefresh.resolve(response([{ ...oldResult, explanation: 'Запоздалое первое пояснение' }])));
  expect(newRegion.queryByText(/Личное пояснение первого|Запоздалое первое пояснение/)).toBeNull();
  expect(newRegion.getByText('У вас пока нет результатов по заданиям.')).toBeTruthy();
});
