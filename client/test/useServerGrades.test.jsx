import { afterEach, expect, it, vi } from 'vitest';
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { useServerGrades } from '../src/hooks/useServerGrades.js';

const values = { student: 'Ivan', subject: 'Math', value: 5, semester: 1, date: '2026-11-04', comment: '' };
const grade = { ...values, id: 1 };

async function setup() {
  const api = {
    fetchGrades: vi.fn().mockResolvedValue([grade]),
    addGrade: vi.fn(),
    updateGrade: vi.fn(),
    deleteGrade: vi.fn(),
  };
  const onUnauthorized = vi.fn();
  const { result } = renderHook(() => useServerGrades('jwt', onUnauthorized, api));
  await waitFor(() => expect(result.current.loading).toBe(false));
  return { result, api };
}

function deferCall(mock) {
  let resolve;
  let reject;
  mock.mockReturnValueOnce(new Promise((yes, no) => { resolve = yes; reject = no; }));
  return { resolve, reject };
}

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it.each([
  ['without randomUUID (LAN HTTP)', {}],
  ['without crypto', undefined],
])('adds optimistically %s, rolls back and allows the next add', async (_label, crypto) => {
  vi.stubGlobal('crypto', crypto);
  const { result, api } = await setup();
  const first = deferCall(api.addGrade);
  let operation;
  act(() => { operation = result.current.mutate('add', values).catch((error) => error); });
  const temporaryId = result.current.grades[0].id;
  expect(temporaryId).toMatch(/^pending-/);
  expect(result.current.grades).toEqual([{ ...values, id: temporaryId }, grade]);
  expect(result.current.pending).toBe(true);
  expect(api.addGrade).toHaveBeenCalledWith('jwt', values);

  await act(async () => { expect(await result.current.mutate('add', values)).toBe(false); });
  expect(api.addGrade).toHaveBeenCalledTimes(1);
  await act(async () => {
    first.reject(new Error('Failed'));
    expect(await operation).toBe(false);
  });
  expect(result.current.grades).toEqual([grade]);
  expect(result.current.error).toContain('Изменение отменено');
  expect(result.current.pending).toBe(false);

  const second = deferCall(api.addGrade);
  act(() => { operation = result.current.mutate('add', values); });
  expect(result.current.grades[0].id).toMatch(/^pending-/);
  expect(result.current.grades[0].id).not.toBe(temporaryId);
  const saved = { ...values, id: 2 };
  await act(async () => {
    second.resolve(saved);
    expect(await operation).toBe(true);
  });
  expect(result.current.grades).toEqual([saved, grade]);
  expect(result.current.pending).toBe(false);
});

it.each(['update', 'delete'])('%s does not request a temporary ID and preserves optimism and rollback', async (kind) => {
  const randomUUID = vi.fn(() => 'unexpected-uuid');
  vi.stubGlobal('crypto', { randomUUID });
  const { result, api } = await setup();
  const changed = { ...values, value: 3 };
  const call = deferCall(kind === 'update' ? api.updateGrade : api.deleteGrade);
  let operation;
  act(() => { operation = result.current.mutate(kind, changed, grade.id); });
  expect(result.current.grades).toEqual(kind === 'update' ? [{ ...grade, ...changed }] : []);
  expect(result.current.pending).toBe(true);
  await act(async () => {
    call.reject(new Error('Failed'));
    expect(await operation).toBe(false);
  });
  expect(result.current.grades).toEqual([grade]);
  expect(result.current.pending).toBe(false);
  expect(randomUUID).not.toHaveBeenCalled();
});
