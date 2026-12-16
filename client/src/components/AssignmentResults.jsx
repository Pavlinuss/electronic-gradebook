import { useEffect, useId, useRef, useState } from 'react';
import { assignmentHash, sectionHash } from '../utils/diaryRoutes.js';
import DiaryIcon from './DiaryIcon.jsx';
import TodayLink, { subjectTone } from './TodayLink.jsx';
import './AssignmentResults.css';

const scores = [2, 3, 4, 5];
const initial = { studentUserId: '', score: '', explanation: '' };
const resultDate = new Intl.DateTimeFormat('ru-RU', { dateStyle: 'medium', timeStyle: 'short' });

export function ResultsLoadError({ text, retry }) {
  return <div className="message error-message">
    <p role="alert">{text}</p>
    <button type="button" className="button button-ghost" onClick={retry}>Повторить загрузку</button>
  </div>;
}

export function ResultForm({ assignmentId, students, loadStudents, save, disabled, reveal }) {
  const formId = useId();
  const detailsRef = useRef(null);
  useEffect(() => {
    if (reveal && detailsRef.current) detailsRef.current.open = true;
  }, [reveal]);
  const [values, setValues] = useState(initial);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const operation = useRef(null);
  useEffect(() => () => operation.current?.abort(), []);

  const ready = !students.loading && !students.error && students.data?.length > 0;
  const canSubmit = !disabled && ready && !pending;
  const selectionAvailable = students.data?.some(({ id }) => id === Number(values.studentUserId));

  function change(field, value) {
    setValues((previous) => ({ ...previous, [field]: value }));
    setError('');
    setNotice('');
  }

  async function submit(event) {
    event.preventDefault();
    if (!canSubmit || operation.current) return;
    const studentUserId = Number(values.studentUserId);
    const score = Number(values.score);
    const explanation = values.explanation.trim();
    if (!selectionAvailable || !scores.includes(score)) {
      setError('Выберите ученика и оценку от 2 до 5.');
      return;
    }
    if (!explanation || [...explanation].length > 1000) {
      setError('Введите пояснение длиной от 1 до 1000 символов.');
      return;
    }
    const controller = new AbortController();
    operation.current = controller;
    setPending(true);
    setError('');
    setNotice('');
    try {
      const result = await save(assignmentId, { studentUserId, score, explanation }, controller.signal);
      if (!result || controller.signal.aborted) return;
      if (!result.ok) {
        setError(result.message);
        return;
      }
      setValues(initial);
      setNotice('Результат сохранён.');
    } finally {
      if (operation.current === controller) operation.current = null;
      if (!controller.signal.aborted) setPending(false);
    }
  }

  return <details ref={detailsRef} className="result-editor" onToggle={(event) => { if (event.currentTarget.open) loadStudents(); }}>
    <summary id={formId}>Выставить результат</summary>
    <form className="catalog-form" aria-labelledby={formId} onSubmit={submit}>
      {students.loading && <p role="status" className="catalog-note">Загрузка списка учеников…</p>}
      {students.error && <ResultsLoadError text={students.error} retry={students.retry} />}
      {!students.loading && !students.error && students.data?.length === 0 && <p className="catalog-note">Нет учеников, которым можно выставить результат.</p>}
      {error && <p role="alert" className="message error-message">{error}</p>}
      {notice && <p role="status" className="message">{notice}</p>}
      <fieldset className="form-grid" disabled={!canSubmit}>
        <label className="field"><span className="field-label">Ученик</span>
          <select required value={values.studentUserId} onChange={(event) => change('studentUserId', event.target.value)}>
            <option value="">Выберите ученика</option>
            {values.studentUserId && !selectionAvailable && <option value={values.studentUserId} disabled>Ученик недоступен</option>}
            {students.data?.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
          </select>
        </label>
        <label className="field"><span className="field-label">Оценка</span>
          <select required value={values.score} onChange={(event) => change('score', event.target.value)}>
            <option value="">Выберите оценку</option>
            {scores.map((score) => <option key={score} value={score}>{score}</option>)}
          </select>
        </label>
        <label className="field field-wide"><span className="field-label">Пояснение</span>
          <textarea required rows={3} value={values.explanation} onChange={(event) => change('explanation', event.target.value)} />
        </label>
      </fieldset>
      <div className="form-actions">
        <button type="submit" className="button button-primary" disabled={!canSubmit}>{pending ? 'Сохранение…' : 'Сохранить результат'}</button>
      </div>
    </form>
  </details>;
}

function ResultDetails({ result }) {
  return <div className="result-details">
    <p><strong>Оценка: {result.score}</strong></p>
    <p className="item-description"><strong>Пояснение: </strong>{result.explanation}</p>
    <p className="catalog-note">Выставлено: <time dateTime={result.gradedAt}>{resultDate.format(new Date(result.gradedAt))}</time></p>
  </div>;
}

export function AssignmentResult({ state, result }) {
  if (result) return <ResultDetails result={result} />;
  if (state.loading || state.error || state.data === null) return null;
  return <p className="catalog-note result-details">Результат ещё не выставлен</p>;
}

export function ResultsRefresh({ state, onRefresh = state.retry }) {
  return <>
    <button type="button" className="button button-ghost results-refresh" disabled={state.loading} onClick={onRefresh}>Обновить результаты</button>
    {state.loading && <p role="status">Загрузка моих результатов…</p>}
    {state.error && <p role="alert" className="message error-message">{state.error}</p>}
    {state.error && state.data?.length > 0 && <p className="catalog-note">Показаны ранее загруженные результаты.</p>}
  </>;
}

export function MyResults({ state, assignments, refresh, subjectNames, follow }) {
  const titleId = useId();
  const ordered = [...(state.data ?? [])].sort((a, b) => Date.parse(b.gradedAt) - Date.parse(a.gradedAt) || b.assignmentId - a.assignmentId);
  const [latest, ...earlier] = ordered;
  const known = new Map(assignments.data?.map((item) => [item.id, item]));

  function resultCard(result, featured = false) {
    const assignment = known.get(result.assignmentId);
    const subject = subjectNames?.get(assignment?.subjectId);
    return <div className={`today-result ${subjectTone(assignment?.subjectId)}`}>
      <div className="today-result-head">
        <div>
          <p className="today-subject"><span aria-hidden="true" />{subject ?? (featured ? 'Последний результат' : 'Результат')}</p>
          <h4>{assignment?.title ?? `Задание №${result.assignmentId}`}</h4>
        </div>
        <span className="today-score" aria-label={`Оценка: ${result.score}`}>{result.score}<small aria-hidden="true">из 5</small></span>
      </div>
      <p className="today-result-explanation">{result.explanation}</p>
      <p className="today-note">Выставлено: <time dateTime={result.gradedAt}>{resultDate.format(new Date(result.gradedAt))}</time></p>
      <TodayLink to={assignmentHash(result.assignmentId)} follow={follow}>Открыть задание</TodayLink>
    </div>;
  }

  return <section className="today-panel today-results" aria-labelledby={titleId}>
    <div className="today-panel-heading">
      <span className="today-panel-icon"><DiaryIcon name="result" /></span>
      <div><h3 id={titleId}>Мои результаты</h3><p>Личные оценки по заданиям</p></div>
    </div>
    {latest && resultCard(latest, true)}
    {earlier.length > 0 && <details className="today-result-history">
      <summary>Предыдущие результаты ({earlier.length})</summary>
      <ul className="today-result-list">{earlier.map((result) => <li key={result.assignmentId}>{resultCard(result)}</li>)}</ul>
    </details>}
    {!state.loading && !state.error && state.data?.length === 0 && <div className="today-empty">
      <p>У вас пока нет результатов по заданиям.</p>
      <TodayLink to={sectionHash('assignments')} follow={follow}>Посмотреть задания</TodayLink>
    </div>}
    {latest && assignments.error && <ResultsLoadError text={assignments.error} retry={assignments.retry} />}
    <ResultsRefresh state={state} onRefresh={refresh} />
  </section>;
}
