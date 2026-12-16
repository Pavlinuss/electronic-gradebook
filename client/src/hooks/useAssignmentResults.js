import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

const idle = { data: null, loading: false, error: '' };
const isId = (value) => Number.isInteger(value) && value > 0 && value <= 2147483647;
const isStudent = (item) => isId(item?.id) && typeof item.label === 'string';
const isResult = (item) => isId(item?.assignmentId)
  && Number.isInteger(item.score) && item.score >= 2 && item.score <= 5
  && typeof item.explanation === 'string'
  && typeof item.gradedAt === 'string' && Number.isFinite(Date.parse(item.gradedAt));

function useResultsRead(enabled, load, logout, validate, errorText) {
  const [state, setState] = useState(null);
  const activeRequest = useRef(null);

  const retry = useCallback(async () => {
    if (!enabled) return;
    activeRequest.current?.abort();
    const controller = new AbortController();
    activeRequest.current = controller;
    setState((previous) => ({ ...idle, data: previous?.load === load ? previous.data : null, load, loading: true }));
    try {
      const data = await load(controller.signal);
      if (!Array.isArray(data) || !data.every(validate)) throw new Error('Некорректный ответ сервера');
      if (controller.signal.aborted) return;
      setState({ ...idle, load, data });
      return data;
    } catch (failure) {
      if (controller.signal.aborted) return;
      if (failure.status === 401) logout();
      else setState((previous) => ({ ...previous, loading: false, error: errorText }));
    } finally {
      if (activeRequest.current === controller) activeRequest.current = null;
    }
  }, [enabled, errorText, load, logout, validate]);

  useEffect(() => {
    if (enabled) retry();
    else setState(null);
    return () => activeRequest.current?.abort();
  }, [enabled, retry]);

  const visible = !enabled ? idle : state?.load === load ? state : { ...idle, loading: true };
  return { ...visible, retry };
}

export function useAssignmentResults({ api, token, logout, enabled, canWrite, visited }) {
  const loadStudents = useCallback((signal) => api.fetchDemoStudents(token, signal), [api, token]);
  const loadOwn = useCallback((signal) => api.fetchMyResults(token, signal), [api, token]);
  const [needsStudents, setNeedsStudents] = useState(false);
  const students = useResultsRead(enabled && canWrite && needsStudents, loadStudents, logout,
    isStudent, 'Не удалось загрузить список учеников.');
  const own = useResultsRead(enabled && !canWrite && Boolean(visited.today || visited.assignments), loadOwn, logout,
    isResult, 'Не удалось загрузить мои результаты.');
  const byAssignment = useMemo(() => new Map(own.data?.map((result) => [result.assignmentId, result])), [own.data]);

  const save = useCallback(async (assignmentId, body, signal) => {
    if (!enabled || !canWrite) return null;
    try {
      await api.postAssignmentResult(token, assignmentId, body, signal);
      return signal.aborted ? null : { ok: true };
    } catch (failure) {
      if (signal.aborted) return null;
      if (failure.status === 401) {
        logout();
        return null;
      }
      if (failure.status === 409 && failure.code === 'DUPLICATE_RESULT') {
        return { ok: false, message: 'Результат для этого ученика уже выставлен.' };
      }
      if (failure.status === 403) return { ok: false, message: 'У вас нет прав выставлять результаты.' };
      if (failure.status === 404) return { ok: false, message: 'Задание или выбранный ученик больше недоступны.' };
      return { ok: false, message: 'Не удалось сохранить результат. Попробуйте снова.' };
    }
  }, [api, token, logout, enabled, canWrite]);

  return { students, own, byAssignment, save, loadStudents: () => setNeedsStudents(true) };
}
