import { useEffect, useRef, useState } from 'react';
import { formatDate, isIsoDate } from '../utils/grades.js';
import { AssignmentResult, ResultForm, ResultsRefresh } from './AssignmentResults.jsx';
import { assignmentHash, focusDestination } from '../utils/diaryRoutes.js';

const configurations = {
  subjects: { heading: 'Предметы', noun: 'предмет', empty: 'Предметов пока нет.', initial: { name: '' } },
  assignments: { heading: 'Задания', noun: 'задание', empty: 'Заданий пока нет.', initial: { subjectId: '', title: '', description: '', dueDate: '' } },
};

export function LoadError({ text, retry, disabled }) {
  return <div className="message error-message">
    <p role="alert">{text}</p>
    <button type="button" className="button button-ghost load-error-actions" onClick={retry} disabled={disabled}>Повторить загрузку</button>
  </div>;
}

export function CatalogPage({ resource, state, subjects, canWrite, pending, write, hidden, results, target, clearTarget, openSubjects }) {
  const { heading, noun, empty, initial } = configurations[resource];
  const isAssignment = resource === 'assignments';
  const [editor, setEditor] = useState(null);
  const [formError, setFormError] = useState('');
  const [actionError, setActionError] = useState('');
  const [needsRefresh, setNeedsRefresh] = useState(false);
  const [notice, setNotice] = useState('');
  const formRef = useRef(null);
  const addRef = useRef(null);
  const returnFocus = useRef(false);
  const subjectsReady = subjects.data !== null && !subjects.loading && !subjects.error;
  const subjectRequired = isAssignment && !subjectsReady;
  const subjectNames = new Map(subjects.data?.map(({ id, name }) => [id, name]));
  const canAdd = state.data !== null && !state.loading && !state.error && !subjectRequired
    && (!isAssignment || subjects.data.length > 0);
  const readOnly = Boolean(pending) || state.loading || Boolean(state.error);
  const editing = editor?.id != null;
  const createRequested = Boolean(isAssignment && canWrite && target?.create);
  const selectedId = isAssignment ? target?.assignmentId : undefined;
  const selectedExists = Boolean(state.data?.some(({ id }) => id === selectedId));
  const missingAssignment = Boolean(selectedId && !selectedExists && !state.error && !state.loading && state.data);
  const targetRef = useRef(null);
  const missingRef = useRef(null);
  const createHelpRef = useRef(null);
  const createHelp = createRequested && subjectsReady && subjects.data.length === 0;
  const createDenied = Boolean(isAssignment && target?.create && !canWrite);
  const destination = selectedId && selectedExists ? `assignment-${selectedId}`
    : missingAssignment ? 'missing' : createDenied ? 'denied' : createHelp ? 'prerequisite'
      : createRequested && editor && !readOnly && !subjectRequired ? (editing ? 'existing-editor' : 'create') : null;
  const lastFocused = useRef(null);
  const hasEditor = Boolean(editor);
  const appliedCreate = useRef(false);
  const suspendedEditor = Boolean(editor && selectedId);

  useEffect(() => {
    if (!createRequested) {
      appliedCreate.current = false;
      return;
    }
    if (canAdd && !pending && !appliedCreate.current && !editor) {
      appliedCreate.current = true;
      setEditor({ id: null, values: initial });
      setFormError('');
      setNotice('');
      setActionError('');
    }
  }, [createRequested, canAdd, pending, editor, initial]);

  useEffect(() => {
    if (hidden || !destination && !selectedId && !createRequested) lastFocused.current = null;
    if (hidden || !destination || lastFocused.current === destination) return;
    lastFocused.current = destination;
    const element = destination === 'create' || destination === 'existing-editor' ? formRef.current?.querySelector('select')
      : destination === 'missing' || destination === 'denied' ? missingRef.current
        : destination === 'prerequisite' ? createHelpRef.current : targetRef.current;
    focusDestination(element, selectedExists ? 'start' : 'nearest');
  }, [hidden, destination, selectedId, createRequested]);

  useEffect(() => {
    if (hidden || selectedId || createRequested) return;
    if (hasEditor) formRef.current?.querySelector('input, select')?.focus();
    else if (returnFocus.current) {
      addRef.current?.focus();
      returnFocus.current = false;
    }
  }, [editor?.id, hasEditor, hidden, selectedId, createRequested]);

  function openEditor(item) {
    setEditor(item ? { id: item.id, values: isAssignment
      ? { ...initial, subjectId: String(item.subjectId), title: item.title, description: item.description, dueDate: item.dueDate }
      : { name: item.name } } : { id: null, values: initial });
    setFormError('');
    setNotice('');
    setActionError('');
  }

  function closeEditor() {
    returnFocus.current = true;
    if (createRequested && !editing) clearTarget?.();
    setEditor(null);
    setFormError('');
  }

  function change(field, value) {
    setEditor((current) => ({ ...current, values: { ...current.values, [field]: value } }));
    if (formError) setFormError('');
  }

  async function submit(event) {
    event.preventDefault();
    if (!editor || readOnly || subjectRequired) return;
    const { id, values } = editor;
    const body = isAssignment ? { ...values, title: values.title.trim(), subjectId: Number(values.subjectId) }
      : { name: values.name.trim() };
    if (isAssignment && (!body.title || !subjectNames.has(body.subjectId) || !isIsoDate(body.dueDate))) {
      setFormError('Выберите предмет, укажите название задания и корректный срок сдачи.');
      return;
    }
    if (!isAssignment && !body.name) { setFormError('Укажите название предмета.'); return; }
    setFormError('');
    const result = await write(resource, editing ? 'PUT' : 'POST', id, body);
    if (!result) return;
    if (!result.ok) {
      setFormError(result.message);
      setNeedsRefresh(Boolean(result.shouldRefresh));
      return;
    }
    setNeedsRefresh(false);
    closeEditor();
    setNotice(editing ? 'Изменения сохранены.' : 'Запись добавлена.');
  }

  async function remove(item) {
    if (pending || editor || !window.confirm(`Удалить ${noun} «${item.name ?? item.title}»?`)) return;
    setActionError('');
    setNotice('');
    const result = await write(resource, 'DELETE', item.id);
    if (!result) return;
    if (!result.ok) {
      setActionError(result.message);
      setNeedsRefresh(Boolean(result.shouldRefresh));
      return;
    }
    setNeedsRefresh(false);
    setNotice('Запись удалена.');
  }

  async function refreshCatalog() {
    await Promise.all([state.retry(), ...(isAssignment ? [subjects.retry()] : [])]);
    setNeedsRefresh(false);
    setActionError('');
    setFormError('');
  }

  const values = editor?.values;
  return <section hidden={hidden} className="panel catalog-panel" aria-labelledby={`${resource}-title`}>
    <div className="panel-heading">
      <h2 id={`${resource}-title`}>{heading}</h2>
      {canWrite && <button ref={addRef} type="button" className="button button-primary" disabled={readOnly || !canAdd || Boolean(editor)}
        onClick={() => { if (selectedId) clearTarget?.(); openEditor(); }}>Добавить {noun}</button>}
    </div>
    {suspendedEditor && <div className="catalog-prerequisite">
      <p className="catalog-note">У вас остался черновик задания.</p>
      <button type="button" className="button button-ghost" onClick={clearTarget}>Вернуться к черновику</button>
    </div>}
    {needsRefresh && <button type="button" className="button button-ghost" onClick={refreshCatalog}
      disabled={Boolean(pending) || state.loading || (isAssignment && subjects.loading)}>Обновить список</button>}
    {isAssignment && !canWrite && results && <ResultsRefresh state={results.own} onRefresh={results.refresh} />}
    {state.error && <LoadError text={state.error} retry={state.retry} disabled={Boolean(pending)} />}
    {isAssignment && subjects.error && <LoadError text={subjects.error} retry={subjects.retry} disabled={Boolean(pending)} />}
    {actionError && <p className="message error-message" role="alert">{actionError}</p>}
    {notice && <p className="message" role="status">{notice}</p>}
    {isAssignment && canWrite && subjectsReady && subjects.data.length === 0 && <div className="catalog-prerequisite" ref={createHelpRef} tabIndex={-1}>
      <p className="catalog-note">Чтобы добавить задание, сначала создайте предмет в разделе «Предметы».</p>
      {openSubjects && <button type="button" className="button button-ghost" onClick={openSubjects}>Открыть предметы</button>}
    </div>}
    {(missingAssignment || createDenied) && <p className="message" tabIndex={-1} ref={missingRef}>
      {createDenied ? 'Публиковать задания может только администратор.' : 'Задание не найдено. Ниже — доступные задания.'}
    </p>}
    {isAssignment && canWrite && !subjectsReady && !subjects.error && <p role="status" className="catalog-note">Загрузка предметов для формы…</p>}
    {editor && !selectedId && <form className="catalog-form" id={isAssignment && !editing ? 'assignment-create' : undefined} ref={formRef}
      onSubmit={submit} aria-labelledby={`${resource}-form-title`}>
      <h3 id={`${resource}-form-title`}>{createRequested && !editing ? 'Опубликовать задание' : `${editing ? 'Изменить' : 'Добавить'} ${noun}`}</h3>
      {createRequested && editing && <p className="catalog-note">Сохраните или отмените текущие изменения — затем откроется форма нового задания.</p>}
      {formError && <p className="message error-message" role="alert">{formError}</p>}
      <fieldset disabled={readOnly || subjectRequired} className="form-grid">
        {isAssignment ? <>
          <label className="field"><span className="field-label">Предмет</span>
            <select required value={values.subjectId} onChange={(event) => change('subjectId', event.target.value)}>
              <option value="">Выберите предмет</option>
              {values.subjectId && !subjectNames.has(Number(values.subjectId)) && <option value={values.subjectId} disabled>Предмет недоступен</option>}
              {subjects.data?.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
            </select>
          </label>
          <label className="field"><span className="field-label">Срок сдачи</span>
            <input type="date" required value={values.dueDate} onChange={(event) => change('dueDate', event.target.value)} />
          </label>
          <label className="field field-wide"><span className="field-label">Название задания</span>
            <input required maxLength={150} value={values.title} onChange={(event) => change('title', event.target.value)} />
          </label>
          <label className="field field-wide"><span className="field-label">Описание</span>
            <textarea rows={3} maxLength={2000} value={values.description} onChange={(event) => change('description', event.target.value)} />
          </label>
        </> : <label className="field field-wide"><span className="field-label">Название предмета</span>
          <input required maxLength={100} value={values.name} onChange={(event) => change('name', event.target.value)} />
        </label>}
      </fieldset>
      <div className="form-actions">
        <button type="submit" className="button button-primary" disabled={readOnly || subjectRequired}>
          {pending === resource ? 'Сохранение…' : createRequested && !editing ? 'Опубликовать' : 'Сохранить'}
        </button>
        <button type="button" className="button button-ghost" disabled={Boolean(pending)} onClick={closeEditor}>Отмена</button>
      </div>
    </form>}
    {!state.error && (state.loading || state.data === null) && <p role="status">{isAssignment ? 'Загрузка заданий…' : 'Загрузка предметов…'}</p>}
    {state.error && state.data?.length > 0 && <p className="catalog-note">Показаны ранее загруженные записи.</p>}
    {state.data?.length > 0 && <ul className="catalog-list">
      {state.data.map((item) => <li className="catalog-item" key={item.id} id={isAssignment ? `assignment-${item.id}` : undefined}
        data-selected={selectedId === item.id ? 'true' : undefined} ref={selectedId === item.id ? targetRef : null}
        aria-labelledby={isAssignment ? `assignment-title-${item.id}` : undefined} tabIndex={isAssignment ? -1 : undefined}>
        {isAssignment ? <AssignmentDetails item={item} subject={subjectNames.get(item.subjectId)} /> : <h3>{item.name}</h3>}
        {isAssignment && <a className="assignment-permalink" href={assignmentHash(item.id)} aria-label={`Ссылка на задание «${item.title}»`}>Ссылка</a>}
        {canWrite && <div className="item-actions">
          <button type="button" className="button button-ghost" disabled={readOnly || Boolean(editor) || subjectRequired}
            onClick={() => { if (selectedId) clearTarget?.(); openEditor(item); }}>Изменить</button>
          <button type="button" className="button button-ghost" disabled={readOnly || Boolean(editor)} onClick={() => remove(item)}>Удалить</button>
        </div>}
        {isAssignment && results && (canWrite
          ? <ResultForm assignmentId={item.id} students={results.students} loadStudents={results.loadStudents}
            save={results.save} disabled={readOnly || Boolean(editor && !selectedId)} reveal={selectedId === item.id} />
          : <AssignmentResult state={results.own} result={results.byAssignment.get(item.id)} />)}
      </li>)}
    </ul>}
    {!state.loading && !state.error && state.data?.length === 0 && <p className="empty-state">{empty}</p>}
  </section>;
}

export function AssignmentDetails({ item, subject, titleTag: Title = 'h3' }) {
  return <div className="item-copy">
    <Title id={`assignment-title-${item.id}`}>{item.title}</Title>
    <p className="catalog-note">{subject && <>{subject} · </>}Срок сдачи: <time dateTime={item.dueDate}>{formatDate(item.dueDate)}</time></p>
    {item.description && <p className="item-description">{item.description}</p>}
  </div>;
}
