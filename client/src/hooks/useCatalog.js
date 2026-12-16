import { useCallback, useEffect, useRef, useState } from 'react';
import { isIsoDate } from '../utils/grades.js';
import { useAssignmentResults } from './useAssignmentResults.js';

const idle = { data: null, loading: false, error: '', unavailable: false };
const positiveId = (id) => Number.isInteger(id) && id > 0;
const isSubject = (item) => positiveId(item?.id) && typeof item.name === 'string';
const isAssignment = (item) => positiveId(item?.id) && positiveId(item.subjectId)
  && typeof item.title === 'string' && typeof item.description === 'string' && isIsoDate(item.dueDate);
const isList = (items, validate) => Array.isArray(items) && items.every(validate);

function useCatalogRead(enabled, load, logout, { errorText, optional = false }) {
  const [state, setState] = useState(idle);
  const request = useRef(null);

  const retry = useCallback(async () => {
    if (!enabled) return;
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setState((previous) => ({ ...previous, loading: true, error: '' }));
    try {
      const data = await load(controller.signal);
      if (!controller.signal.aborted) setState({ ...idle, data });
    } catch (failure) {
      if (controller.signal.aborted) return;
      if (failure.status === 401) {
        logout();
      } else if (optional && failure.status === 404) {
        setState({ ...idle, unavailable: true });
      } else {
        setState((previous) => ({ ...previous, loading: false, error: errorText }));
      }
    } finally {
      if (request.current === controller) request.current = null;
    }
  }, [enabled, errorText, load, logout, optional]);

  useEffect(() => {
    retry();
    return () => request.current?.abort();
  }, [retry]);

  function update(apply) {
    setState((previous) => ({ ...previous, data: apply(previous.data) }));
  }

  return { ...state, retry, update };
}

export function useCatalog(api, token, logout, visited, defaultToToday, canWrite) {
  const loadToday = useCallback(async (signal) => {
    const data = await api.fetchToday(token, signal);
    if (!isIsoDate(data?.date) || typeof data.timeZone !== 'string' || !isList(data.assignments, isAssignment)) {
      throw new Error('Некорректный обзор сроков');
    }
    const { announcement, ...today } = data;
    if (typeof announcement?.title === 'string' && announcement.title.trim()
      && typeof announcement.text === 'string' && announcement.text.trim()) {
      today.announcement = { title: announcement.title, text: announcement.text,
        subjectId: positiveId(announcement.subjectId) ? announcement.subjectId : undefined };
    }
    return today;
  }, [api, token]);
  const loadSubjects = useCallback(async (signal) => {
    const data = await api.fetchCatalog('subjects', token, signal);
    if (!isList(data, isSubject)) throw new Error('Некорректный список предметов');
    return data;
  }, [api, token]);
  const loadAssignments = useCallback(async (signal) => {
    const data = await api.fetchCatalog('assignments', token, signal);
    if (!isList(data, isAssignment)) throw new Error('Некорректный список заданий');
    return data;
  }, [api, token]);

  const today = useCatalogRead(Boolean(api.fetchToday), loadToday, logout,
    { optional: true, errorText: 'Не удалось загрузить ближайшие сроки.' });
  const available = today.data !== null;
  const subjects = useCatalogRead(available && Boolean(visited.subjects || visited.assignments || visited.today || defaultToToday), loadSubjects, logout,
    { errorText: 'Не удалось загрузить предметы.' });
  const results = useAssignmentResults({ api, token, logout, enabled: available, canWrite,
    visited: { ...visited, today: visited.today || defaultToToday } });
  // Load the full catalog for titles, including assignments outside the seven-day review.
  const needsAssignmentTitles = results.own.data?.length > 0;
  const assignments = useCatalogRead(available && Boolean(visited.assignments || needsAssignmentTitles), loadAssignments, logout,
    { errorText: 'Не удалось загрузить задания.' });

  const operation = useRef(null);
  const [pending, setPending] = useState(null);
  useEffect(() => () => operation.current?.abort(), []);

  async function write(resource, method, id, body) {
    const list = resource === 'subjects' ? subjects : assignments;
    if (!available || operation.current || list.data === null || list.loading || list.error) return null;
    const controller = new AbortController();
    operation.current = controller;
    setPending(resource);
    try {
      const saved = await api.writeCatalog(resource, method, token, id, body, controller.signal);
      if (controller.signal.aborted) return null;
      if (method !== 'DELETE' && !(resource === 'subjects' ? isSubject(saved) : isAssignment(saved))) {
        throw new Error('Некорректная запись');
      }
      list.update((items) => method === 'DELETE' ? items.filter((item) => item.id !== id)
        : method === 'PUT' ? items.map((item) => item.id === id ? saved : item) : [...items, saved]);
      if (resource === 'assignments') today.retry();
      return { ok: true };
    } catch (failure) {
      if (controller.signal.aborted) return null;
      if (failure.status === 401) {
        logout();
        return null;
      }
      const code = failure.code || failure.message;
      let message = method === 'DELETE' ? 'Не удалось удалить запись. Попробуйте снова.' : 'Не удалось сохранить изменения. Попробуйте снова.';
      if (failure.status === 409 && code === 'DUPLICATE_SUBJECT') message = 'Предмет с таким названием уже существует.';
      if (failure.status === 409 && code === 'SUBJECT_IN_USE') message = 'Этот предмет нельзя удалить: к нему относятся задания.';
      if (failure.status === 409 && code === 'ASSIGNMENT_IN_USE') message = 'Это задание нельзя удалить: по нему уже выставлены результаты.';
      if (failure.status === 403) message = 'У вас нет прав для этого действия.';
      const shouldRefresh = failure.status === 404;
      if (shouldRefresh) message = 'Запись или выбранный предмет больше недоступны. Обновите список.';
      return { ok: false, message, shouldRefresh };
    } finally {
      if (operation.current === controller) operation.current = null;
      if (!controller.signal.aborted) setPending(null);
    }
  }

  async function refreshResults() {
    const own = await results.own.retry();
    if (!own || assignments.data === null || assignments.loading) return;
    const knownIds = new Set(assignments.data.map(({ id }) => id));
    if (own.some(({ assignmentId }) => !knownIds.has(assignmentId))) await assignments.retry();
  }

  return { available, today, subjects, assignments, results: { ...results, refresh: refreshResults }, pending, write };
}
