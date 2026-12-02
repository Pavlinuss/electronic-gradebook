import { useEffect, useMemo, useRef, useState } from 'react';
import GradeFilters from './components/GradeFilters.jsx';
import GradeForm from './components/GradeForm.jsx';
import GradeList, { GradeListSkeleton } from './components/GradeList.jsx';
import Stats from './components/Stats.jsx';
import Auth from './components/Auth.jsx';
import SubjectChat from './components/SubjectChat.jsx';
import { apiTargets, createApi, defaultApi } from './api.js';
import { useServerGrades } from './hooks/useServerGrades.js';
import {
  calculateStats,
  filterAndSortGrades,
  pluralizeGrades,
} from './utils/grades.js';

export default function App() {
  const [api, setApi] = useState(defaultApi);
  const target = apiTargets.find(({ baseUrl }) => baseUrl === api.baseUrl);
  const backendSelect = (
    <label className="field backend-select">
      Сервер данных
      <select value={api.baseUrl} onChange={(event) => setApi(createApi(event.target.value))}>
        {apiTargets.map(({ label, baseUrl }) => <option key={baseUrl} value={baseUrl}>{label}</option>)}
      </select>
    </label>
  );

  return (
    <Auth key={api.baseUrl} api={api} backendSelect={backendSelect}>
      {(session) => <Diary key={session.token} {...session} api={api} targetLabel={target.label} backendSelect={backendSelect} />}
    </Auth>
  );
}

function Diary({ baseUrl, token, user, logout, api, targetLabel, backendSelect }) {
  const { grades, loading: isLoading, loaded, error, notice, pending, mutate, retry } = useServerGrades(token, logout, api);
  const [editingId, setEditingId] = useState(null);
  const [filters, setFilters] = useState({ query: '', semester: 'all', sort: 'date-desc' });
  const formRef = useRef(null);

  const stats = useMemo(() => calculateStats(grades), [grades]);
  const visibleGrades = useMemo(
    () => filterAndSortGrades(grades, filters),
    [grades, filters],
  );
  const editingGrade = grades.find((grade) => grade.id === editingId) ?? null;

  useEffect(() => {
    const previousTitle = document.title;
    document.title = `Дневник · ${grades.length} ${pluralizeGrades(grades.length)}`;
    return () => { document.title = previousTitle; };
  }, [grades.length]);

  async function handleSubmit(values) {
    const success = await mutate(editingId ? 'update' : 'add', values, editingId);
    if (success) setEditingId(null);
    return success;
  }

  function handleEdit(grade) {
    setEditingId(grade.id);
    window.requestAnimationFrame(() => {
      formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      formRef.current?.querySelector('input')?.focus({ preventScroll: true });
    });
  }

  async function handleDelete(grade) {
    const confirmed = window.confirm(
      `Удалить оценку «${grade.subject}» у ученика ${grade.student}?`,
    );
    if (!confirmed) return;

    const success = await mutate('delete', null, grade.id);
    if (success && editingId === grade.id) setEditingId(null);
  }

  function resetFilters() {
    setFilters({ query: '', semester: 'all', sort: 'date-desc' });
  }

  const canWrite = user.role === 'admin';
  const disabled = pending || isLoading || !loaded;

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand">
          <span className="brand-mark" aria-hidden="true">ЭД</span>
          <div>
            <p className="eyebrow">Учебный год 2026/2027</p>
            <h1>Электронный дневник</h1>
          </div>
        </div>
        {backendSelect}
        <div className={`save-status is-${pending ? 'saving' : 'saved'}`} role="status" aria-live="polite">
          <span className="save-dot" aria-hidden="true" />
          {pending ? 'Сохранение на сервере…' : `${user.email} · ${user.role}`}
        </div>
        <button className="button button-ghost" onClick={logout}>Выйти</button>
      </header>

      <main>
        <section className="intro" aria-labelledby="intro-title">
          <div className="intro-copy">
            <p className="eyebrow">Успеваемость класса</p>
            <h2 id="intro-title">Оценки под контролем</h2>
            <p className="lede">
              Добавляйте записи, редактируйте их и находите нужное по ученику,
              предмету или семестру. Источник данных: {targetLabel}.
            </p>
            <p className="hint">
              <span className="hint-key">Enter</span>
              в текстовом поле отправляет форму. {canWrite ? 'Доступ администратора.' : 'Доступ только для чтения.'}
            </p>
          </div>
          <Stats stats={stats} />
        </section>

        <SubjectChat baseUrl={baseUrl} token={token} grades={grades} />

        {error && <div className="message error-message" role="alert">{error} <button className="button button-ghost" disabled={pending || isLoading} onClick={retry}>Повторить загрузку</button></div>}
        {notice && <p className="message" role="status">{notice}</p>}
        <div className={`workspace${canWrite ? '' : ' read-only'}`}>
          {canWrite && <section className="panel form-panel" ref={formRef} aria-labelledby="form-title">
            <GradeForm
              key={editingId ?? 'new'}
              grade={editingGrade}
              onSubmit={handleSubmit}
              onCancel={() => setEditingId(null)}
              disabled={disabled}
            />
          </section>}

          <section className="panel list-panel" aria-labelledby="list-title">
            <div className="panel-heading">
              <div>
                <p className="eyebrow">Журнал</p>
                <h2 id="list-title">Записи об успеваемости</h2>
              </div>
              <span className="count-pill">
                {visibleGrades.length} из {grades.length}
              </span>
              <button className="button button-ghost" disabled={disabled} onClick={retry}>Обновить</button>
            </div>

            <GradeFilters
              filters={filters}
              onChange={setFilters}
              onReset={resetFilters}
            />

            {isLoading
              ? <GradeListSkeleton />
              : (
                <GradeList
                  grades={visibleGrades}
                  editingId={editingId}
                  onEdit={handleEdit}
                  onDelete={handleDelete}
                  canWrite={canWrite}
                  disabled={disabled}
                />
              )}
          </section>
        </div>
      </main>

      <footer className="footer">
        <p>React → REST API + JWT · {targetLabel}. Токены хранятся отдельно для каждого сервера.</p>
        <p>Электронный дневник · лабораторная работа №7</p>
      </footer>
    </div>
  );
}
