import { useEffect, useMemo, useRef, useState } from 'react';
import GradeFilters from './components/GradeFilters.jsx';
import GradeForm from './components/GradeForm.jsx';
import GradeList, { GradeListSkeleton } from './components/GradeList.jsx';
import Stats from './components/Stats.jsx';
import Auth from './components/Auth.jsx';
import SubjectChat from './components/SubjectChat.jsx';
import { CatalogPage, LoadError } from './components/Catalog.jsx';
import Today from './components/Today.jsx';
import { createApi, defaultApi, mongoTarget, postgresTarget } from './api.js';
import { useServerGrades } from './hooks/useServerGrades.js';
import { useCatalog } from './hooks/useCatalog.js';
import { calculateStats, filterAndSortGrades } from './utils/grades.js';
import { focusDestination, readDiaryRoute, sectionHash } from './utils/diaryRoutes.js';
import DiaryIcon from './components/DiaryIcon.jsx';

const mongoApi = createApi(mongoTarget.baseUrl);
const postgresApi = createApi(postgresTarget.baseUrl);
const mainApi = defaultApi.baseUrl === mongoApi.baseUrl ? postgresApi : defaultApi;
const defaultFilters = { query: '', semester: 'all', sort: 'date-desc' };
const catalogSections = [['subjects', 'Предметы'], ['assignments', 'Задания']];

export default function App() {
  const [api, setApi] = useState(defaultApi);
  const isMongo = api.baseUrl === mongoApi.baseUrl;
  const demoAccess = (
    <details className="demo-access">
      <summary>Демонстрационный режим</summary>
      <p>Демо MongoDB — отдельная копия дневника со своими записями, чатом и входом.</p>
      <button type="button" className="button button-ghost" onClick={() => setApi(isMongo ? mainApi : mongoApi)}>
        {isMongo ? 'Вернуться в основной дневник' : 'Открыть демо MongoDB'}
      </button>
    </details>
  );

  return (
    <Auth key={api.baseUrl} api={api} demoAccess={demoAccess} isMongo={isMongo}>
      {(session) => <Diary key={session.token} {...session} api={api} isMongo={isMongo} demoAccess={demoAccess} />}
    </Auth>
  );
}

function Diary({ baseUrl, token, user, logout, api, isMongo, demoAccess }) {
  const journal = useServerGrades(token, logout, api);
  const { grades, pending } = journal;
  const [hash, setHash] = useState(() => window.location.hash);
  const route = readDiaryRoute(hash);
  const [visited, setVisited] = useState({});
  const canWrite = user.role === 'admin';
  const catalog = useCatalog(api, token, logout, { ...visited, ...(route.section && { [route.section]: true }) },
    route.section === null, canWrite);
  const sections = [
    ...(catalog.available ? [['today', 'Сегодня']] : []),
    ['journal', 'Журнал'],
    ...(catalog.available ? catalogSections : []),
    ['chat', 'Чат'],
  ];
  const activeSection = sections.some(([id]) => id === route.section) ? route.section : sections[0][0];
  const waitingForCatalog = Boolean(api.fetchToday && !catalog.available && !catalog.today.unavailable && !catalog.today.error
    && route.section !== 'journal' && route.section !== 'chat');
  const activeTab = useRef(null);
  const previousHash = useRef(hash);
  const refreshOnReturn = useRef(null);
  refreshOnReturn.current = !canWrite && (activeSection === 'today' || activeSection === 'assignments')
    && catalog.results.own.data !== null && !catalog.results.own.loading ? catalog.results.refresh : null;

  useEffect(() => {
    let lastRefresh = 0;
    function refreshVisibleResults() {
      if (document.visibilityState !== 'visible' || !refreshOnReturn.current || Date.now() - lastRefresh < 5000) return;
      lastRefresh = Date.now();
      refreshOnReturn.current();
    }
    window.addEventListener('focus', refreshVisibleResults);
    document.addEventListener('visibilitychange', refreshVisibleResults);
    return () => {
      window.removeEventListener('focus', refreshVisibleResults);
      document.removeEventListener('visibilitychange', refreshVisibleResults);
    };
  }, []);

  useEffect(() => {
    const syncHash = () => setHash(window.location.hash);
    window.addEventListener('hashchange', syncHash);
    window.addEventListener('popstate', syncHash);
    return () => {
      window.removeEventListener('hashchange', syncHash);
      window.removeEventListener('popstate', syncHash);
    };
  }, []);

  useEffect(() => {
    if (previousHash.current === hash) return;
    previousHash.current = hash;
    if (!route.assignmentId && !route.create) focusDestination(activeTab.current);
  }, [hash, route.assignmentId, route.create]);

  useEffect(() => {
    const previousTitle = document.title;
    document.title = 'Электронный дневник';
    return () => { document.title = previousTitle; };
  }, []);

  useEffect(() => {
    setVisited((previous) => previous[activeSection] ? previous : { ...previous, [activeSection]: true });
  }, [activeSection]);

  function navigate(destination) {
    if (window.location.hash !== destination) window.history.pushState(null, '', destination);
    setHash(destination);
  }

  function follow(event) {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    navigate(event.currentTarget.hash);
  }

  return (
    <div className="app-shell diary-shell">
      <div className="diary-header">
        <header className="topbar">
          <div className="brand">
            <span className="brand-mark" aria-hidden="true"><DiaryIcon name="book" /></span>
            <div>
              <h1>Электронный дневник</h1>
              <p className="brand-caption">{isMongo ? 'Демонстрационный режим MongoDB' : 'Учебное пространство'}</p>
            </div>
          </div>
          <div className="account-actions">
            <div className="diary-account">
              <span className="diary-role">{canWrite ? 'Администратор' : catalog.available ? 'Ученик' : 'Просмотр'}</span>
              <span className="diary-email">{user.email}</span>
              {pending && <span className="diary-saving" role="status">Сохранение…</span>}
            </div>
            <button type="button" className="button button-ghost diary-logout" onClick={logout}>Выйти</button>
          </div>
        </header>
        <nav className="section-nav" aria-label="Разделы дневника">
          {sections.map(([id, label]) => <button key={id} type="button" className="button button-ghost"
            ref={id === activeSection ? activeTab : null} aria-current={id === activeSection ? 'page' : undefined}
            onClick={() => navigate(sectionHash(id))}><DiaryIcon name={id} /><span>{label}</span></button>)}
        </nav>
      </div>

      <main>
        {waitingForCatalog && <p className="panel" role="status">Открываем дневник…</p>}
        <Journal journal={journal} canWrite={canWrite} hidden={waitingForCatalog || activeSection !== 'journal'} />
        {api.fetchToday && !catalog.available && catalog.today.error && activeSection === 'journal' && (
          <div className="catalog-probe"><LoadError text={catalog.today.error} retry={catalog.today.retry} /></div>
        )}
        {activeSection === 'today' && <Today state={catalog.today} subjects={catalog.subjects} canWrite={canWrite}
          myResults={catalog.results} assignments={catalog.assignments} follow={follow} />}
        {catalog.available && ['subjects', 'assignments'].filter((resource) => visited[resource] || activeSection === resource).map((resource) => (
          <CatalogPage key={resource} resource={resource} state={catalog[resource]} subjects={catalog.subjects}
            hidden={activeSection !== resource} canWrite={canWrite} pending={catalog.pending} write={catalog.write} results={catalog.results}
            target={resource === 'assignments' && activeSection === resource ? route : null}
            clearTarget={() => {
              if (window.location.hash !== hash) return;
              const next = sectionHash('assignments');
              window.history.replaceState(null, '', next);
              previousHash.current = next;
              setHash(next);
            }}
            openSubjects={() => navigate(sectionHash('subjects'))} />
        ))}
        {(visited.chat || activeSection === 'chat') && <div hidden={activeSection !== 'chat'}>
          <SubjectChat baseUrl={baseUrl} token={token} grades={grades} />
        </div>}
      </main>

      <footer className="footer">
        <p>Электронный дневник</p>
        {demoAccess}
      </footer>
    </div>
  );
}

function Journal({ journal, canWrite, hidden }) {
  const { grades, loading, loaded, error, notice, pending, mutate, retry } = journal;
  const [editor, setEditor] = useState(null);
  const [filters, setFilters] = useState(defaultFilters);
  const formRef = useRef(null);
  const addRef = useRef(null);
  const returnFocus = useRef(false);
  const editingId = editor?.id ?? null;
  const stats = useMemo(() => calculateStats(grades), [grades]);
  const visibleGrades = useMemo(() => filterAndSortGrades(grades, filters), [grades, filters]);
  const disabled = pending || loading || !loaded;

  useEffect(() => {
    if (hidden) return;
    if (editor) formRef.current?.querySelector('input')?.focus();
    else if (returnFocus.current) { addRef.current?.focus(); returnFocus.current = false; }
  }, [editor, hidden]);

  function closeEditor() {
    returnFocus.current = true;
    setEditor(null);
  }

  async function handleSubmit(values) {
    const success = await mutate(editingId === null ? 'add' : 'update', values, editingId);
    if (success) closeEditor();
    return success;
  }

  async function handleDelete(grade) {
    if (!window.confirm(`Удалить оценку «${grade.subject}» у ученика ${grade.student}?`)) return;
    const success = await mutate('delete', null, grade.id);
    if (success && editingId === grade.id) closeEditor();
  }

  return (
    <section className="panel list-panel journal-panel" hidden={hidden} aria-labelledby="list-title">
      <div className="panel-heading">
        <div><p className="eyebrow">Журнал</p><h2 id="list-title">Записи об успеваемости</h2></div>
        <div className="item-actions">
          <button type="button" className="button button-ghost" disabled={pending || loading} onClick={retry}>Обновить</button>
          {canWrite && <button ref={addRef} type="button" className="button button-primary" aria-expanded={Boolean(editor)}
            disabled={disabled || Boolean(editor)} onClick={() => setEditor({ grade: null })}>Добавить оценку</button>}
        </div>
      </div>
      <p className="catalog-note">Общий демонстрационный журнал. {canWrite ? 'Вы можете изменять записи.' : 'Доступ только для чтения.'}</p>
      {error && <LoadError text={error} retry={retry} disabled={pending || loading} />}
      {notice && <p className="message" role="status">{notice}</p>}
      {canWrite && editor && <section className="catalog-form" ref={formRef} aria-labelledby="form-title">
        <GradeForm key={editingId ?? 'new'} grade={editor.grade} onSubmit={handleSubmit} onCancel={closeEditor} disabled={disabled} />
      </section>}
      {loaded && <GradeFilters filters={filters} onChange={setFilters} onReset={() => setFilters(defaultFilters)} />}
      {loading ? <GradeListSkeleton /> : loaded && (visibleGrades.length > 0 || !error) && (
        <GradeList grades={visibleGrades} editingId={editingId} onEdit={(grade) => setEditor({ id: grade.id, grade })}
          onDelete={handleDelete} canWrite={canWrite} disabled={disabled || Boolean(editor)} />
      )}
      {loaded && !loading && <details className="journal-stats"><summary>Статистика журнала</summary><Stats stats={stats} /></details>}
    </section>
  );
}
