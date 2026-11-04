import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, renderHook, waitFor, render, screen, fireEvent } from '@testing-library/react';
import { useServerGrades } from '../src/hooks/useServerGrades.js';
import Auth from '../src/components/Auth.jsx';
import { TOKEN_KEY } from '../src/api.js';

const grade = { id: 1, student: 'Ivan', subject: 'Math', value: 5, semester: 1, date: '2026-11-04', comment: '' };
const values = { ...grade };
delete values.id;
const response = (data, status = 200) => ({ ok: status >= 200 && status < 300, status, json: async () => data });
function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}
afterEach(() => { cleanup(); vi.unstubAllGlobals(); localStorage.clear(); });

describe('Server integration hook', () => {
  it('loads with JWT and cancels GET on unmount', async () => {
    const fetch = vi.fn().mockResolvedValue(response([grade]));
    vi.stubGlobal('fetch', fetch);
    const { result, unmount } = renderHook(() => useServerGrades('jwt', vi.fn()));
    // Use a stable callback to avoid retriggering the effect on each render.
    unmount();
    const logout = vi.fn();
    const mounted = renderHook(() => useServerGrades('jwt', logout));
    await waitFor(() => expect(mounted.result.current.loaded).toBe(true));
    expect(mounted.result.current.grades).toEqual([grade]);
    const options = fetch.mock.calls.at(-1)[1];
    expect(options.headers.Authorization).toBe('Bearer jwt');
    mounted.unmount();
    expect(options.signal.aborted).toBe(true);
  });

  it('adds immediately, replaces temporary ID and rolls back POST/PUT/DELETE errors', async () => {
    const fetch = vi.fn().mockResolvedValue(response([grade]));
    vi.stubGlobal('fetch', fetch);
    const logout = vi.fn();
    const { result } = renderHook(() => useServerGrades('jwt', logout));
    await waitFor(() => expect(result.current.loaded).toBe(true));

    const post = deferred();
    fetch.mockReturnValueOnce(post.promise);
    let operation;
    act(() => { operation = result.current.mutate('add', values); });
    expect(result.current.grades).toHaveLength(2);
    expect(result.current.grades[0].id).toMatch(/^pending-/);
    expect(result.current.pending).toBe(true);
    await act(async () => { post.resolve(response({ ...values, id: 2 }, 201)); await operation; });
    expect(result.current.grades[0].id).toBe(2);

    const snapshot = result.current.grades;
    for (const kind of ['add', 'update', 'delete']) {
      const failure = deferred();
      fetch.mockReturnValueOnce(failure.promise);
      act(() => { operation = result.current.mutate(kind, { ...values, value: 3 }, 1); });
      if (kind === 'update') expect(result.current.grades.find((item) => item.id === 1).value).toBe(3);
      if (kind === 'delete') expect(result.current.grades.some((item) => item.id === 1)).toBe(false);
      await act(async () => { failure.resolve(response({ error: 'Failed' }, 500)); await operation; });
      expect(result.current.grades).toEqual(snapshot);
      expect(result.current.error).toContain('Изменение отменено');
    }

    fetch.mockResolvedValueOnce(response({ ...values, id: 1, value: 4 }));
    await act(async () => { await result.current.mutate('update', { ...values, value: 4 }, 1); });
    expect(result.current.grades.find((item) => item.id === 1).value).toBe(4);
    fetch.mockResolvedValueOnce(response(null, 204));
    await act(async () => { await result.current.mutate('delete', null, 1); });
    expect(result.current.grades.some((item) => item.id === 1)).toBe(false);
  });

  it('handles network errors, retry and expired sessions', async () => {
    const fetch = vi.fn().mockRejectedValueOnce(new TypeError('offline')).mockResolvedValueOnce(response([grade]));
    vi.stubGlobal('fetch', fetch);
    const logout = vi.fn();
    const { result } = renderHook(() => useServerGrades('jwt', logout));
    await waitFor(() => expect(result.current.error).toContain('Сервер недоступен'));
    act(() => result.current.retry());
    await waitFor(() => expect(result.current.loaded).toBe(true));
    fetch.mockResolvedValueOnce(response({ error: 'Expired' }, 401));
    act(() => result.current.retry());
    await waitFor(() => expect(logout).toHaveBeenCalledOnce());
  });

  it('ignores late GET results after cancellation', async () => {
    const first = deferred();
    const fetch = vi.fn().mockReturnValueOnce(first.promise).mockResolvedValue(response([{ ...grade, id: 2 }]));
    vi.stubGlobal('fetch', fetch);
    const logout = vi.fn();
    const { result } = renderHook(() => useServerGrades('jwt', logout));
    act(() => result.current.retry());
    await waitFor(() => expect(result.current.grades[0]?.id).toBe(2));
    await act(async () => { first.resolve(response([grade])); });
    expect(result.current.grades[0].id).toBe(2);
  });
});

it('logs in, persists token, fetches profile and logs out', async () => {
  const fetch = vi.fn().mockResolvedValueOnce(response({ token: 'jwt' }))
    .mockResolvedValueOnce(response({ id: 1, email: 'test@example.com', role: 'user' }));
  vi.stubGlobal('fetch', fetch);
  render(<Auth>{({ user, logout }) => <button onClick={logout}>{user.email}</button>}</Auth>);
  fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'test@example.com' } });
  fireEvent.change(screen.getByLabelText('Пароль'), { target: { value: 'Password123!' } });
  fireEvent.click(screen.getByRole('button', { name: 'Войти' }));
  await screen.findByRole('button', { name: 'test@example.com' });
  expect(localStorage.getItem(TOKEN_KEY)).toBe('jwt');
  fireEvent.click(screen.getByRole('button', { name: 'test@example.com' }));
  expect(localStorage.getItem(TOKEN_KEY)).toBeNull();
  expect(screen.getByRole('button', { name: 'Войти' })).toBeTruthy();
});
