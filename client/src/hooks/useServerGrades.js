import { useEffect, useRef, useState } from 'react';
import { defaultApi } from '../api.js';

export function useServerGrades(token, onUnauthorized, api = defaultApi) {
  const [grades, setGrades] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [pending, setPending] = useState(false);
  const [revision, setRevision] = useState(0);
  const locked = useRef(false);
  const active = useRef(false);
  const temporaryIdSequence = useRef(0);

  useEffect(() => {
    active.current = true;
    return () => { active.current = false; };
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError('');
    api.fetchGrades(token, controller.signal).then((data) => {
      if (controller.signal.aborted) return;
      setGrades(data);
      setLoaded(true);
    }).catch((failure) => {
      if (controller.signal.aborted) return;
      setError(failure.message);
      if (failure.status === 401) onUnauthorized();
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false);
    });
    return () => controller.abort();
  }, [api, token, revision, onUnauthorized]);

  async function mutate(kind, values, id) {
    if (locked.current || loading || !loaded) return false;
    locked.current = true;
    const snapshot = grades;
    try {
      setPending(true);
      setError('');
      setNotice('');
      // This ID is only used in local state, so it needs no secure-context API.
      const temporaryId = kind === 'add' ? `pending-${++temporaryIdSequence.current}` : undefined;
      if (kind === 'add') setGrades((previous) => [{ ...values, id: temporaryId }, ...previous]);
      if (kind === 'update') setGrades((previous) => previous.map((grade) => grade.id === id ? { ...grade, ...values } : grade));
      if (kind === 'delete') setGrades((previous) => previous.filter((grade) => grade.id !== id));
      const saved = kind === 'add' ? await api.addGrade(token, values)
        : kind === 'update' ? await api.updateGrade(token, id, values) : await api.deleteGrade(token, id);
      if (!active.current) return false;
      if (kind !== 'delete') {
        setGrades((previous) => previous.map((grade) => grade.id === (kind === 'add' ? temporaryId : id) ? saved : grade));
      }
      setNotice('Изменения сохранены на сервере.');
      return true;
    } catch (failure) {
      if (!active.current) return false;
      setGrades(snapshot);
      setError(`${failure.message} Изменение отменено.`);
      if (failure.status === 401) onUnauthorized();
      return false;
    } finally {
      locked.current = false;
      if (active.current) setPending(false);
    }
  }

  return { grades, loading, loaded, error, notice, pending, mutate,
    retry: () => { if (!locked.current) setRevision((previous) => previous + 1); } };
}
