import { useEffect, useRef, useState } from 'react';
import { addGrade, deleteGrade, fetchGrades, updateGrade } from '../api.js';

export function useServerGrades(token, onUnauthorized) {
  const [grades, setGrades] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [pending, setPending] = useState(false);
  const [revision, setRevision] = useState(0);
  const locked = useRef(false);
  const active = useRef(false);

  useEffect(() => {
    active.current = true;
    return () => { active.current = false; };
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError('');
    fetchGrades(token, controller.signal).then((data) => {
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
    // Cancels GET on logout, unmount, retry and StrictMode effect replay.
    return () => controller.abort();
  }, [token, revision, onUnauthorized]);

  async function mutate(kind, values, id) {
    if (locked.current || loading || !loaded) return false;
    locked.current = true;
    setPending(true);
    setError('');
    setNotice('');
    // Writes are serialized: a failed request can safely restore this snapshot.
    const snapshot = grades;
    const temporaryId = `pending-${crypto.randomUUID()}`;
    if (kind === 'add') setGrades((previous) => [{ id: temporaryId, ...values }, ...previous]);
    if (kind === 'update') setGrades((previous) => previous.map((grade) => grade.id === id ? { ...grade, ...values } : grade));
    if (kind === 'delete') setGrades((previous) => previous.filter((grade) => grade.id !== id));
    try {
      const saved = kind === 'add' ? await addGrade(token, values)
        : kind === 'update' ? await updateGrade(token, id, values) : await deleteGrade(token, id);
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
