import { formatDate } from '../utils/grades.js';
import { assignmentHash, publishHash, sectionHash } from '../utils/diaryRoutes.js';
import { LoadError } from './Catalog.jsx';
import { MyResults } from './AssignmentResults.jsx';
import DiaryIcon from './DiaryIcon.jsx';
import TodayLink, { subjectTone } from './TodayLink.jsx';
import './Today.css';

const overviewDate = new Intl.DateTimeFormat('ru-RU', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
const shortDate = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long', timeZone: 'UTC' });
const asCalendarDate = (iso) => new Date(`${iso}T00:00:00Z`);

function DueDate({ date, today }) {
  const days = (asCalendarDate(date) - asCalendarDate(today)) / 86400000;
  return <time className={`today-due${days === 0 ? ' today-due-now' : ''}`} dateTime={date}>
    {days === 0 ? 'Сегодня, ' : days === 1 ? 'Завтра, ' : ''}{shortDate.format(asCalendarDate(date))}
  </time>;
}

function DeadlineCard({ item, subject, today, follow, spotlight }) {
  return <div className={`today-deadline ${subjectTone(item.subjectId)}${spotlight ? ' today-spotlight' : ''}`}>
    <div className="today-deadline-meta">
      <span className="today-subject"><span aria-hidden="true" />{subject ?? 'Учебное задание'}</span>
      <DueDate date={item.dueDate} today={today} />
    </div>
    <h4>{item.title}</h4>
    {spotlight && item.description && <p className="today-task-description">{item.description}</p>}
    <TodayLink to={assignmentHash(item.id)} follow={follow} primary={spotlight}>Открыть задание</TodayLink>
  </div>;
}

function AdminActions({ item, follow, canReview }) {
  return <section className="today-panel today-admin" aria-labelledby="today-admin-title">
    <div className="today-panel-heading">
      <span className="today-panel-icon"><DiaryIcon name="assignments" /></span>
      <h3 id="today-admin-title">Быстрые действия</h3>
    </div>
    <div className="today-admin-action">
      <TodayLink to={publishHash} follow={follow} primary icon="plus">Опубликовать задание</TodayLink>
      <p>Выберите предмет, задайте срок и опубликуйте работу.</p>
    </div>
    <div className="today-admin-action">
      {item ? <>
        <TodayLink to={assignmentHash(item.id)} follow={follow}>К проверке</TodayLink>
        <p>Перейти к ближайшему заданию <strong>«{item.title}»</strong> и выставить результат.</p>
      </> : <>
        <p>{canReview ? 'На ближайшие дни работ нет. Другие задания можно открыть для проверки в каталоге.' : 'Проверку можно открыть из карточки задания в каталоге.'}</p>
        <TodayLink to={sectionHash('assignments')} follow={follow}>Перейти к заданиям</TodayLink>
      </>}
    </div>
  </section>;
}

export default function Today({ state, subjects, canWrite, myResults, assignments, follow }) {
  const subjectNames = new Map(subjects.data?.map(({ id, name }) => [id, name]));
  const deadlines = [...(state.data?.assignments ?? [])].sort((a, b) => a.dueDate.localeCompare(b.dueDate) || a.id - b.id);
  const [nearest, ...upcoming] = deadlines;
  const { date, announcement } = state.data ?? {};
  const announcementSubject = subjectNames.get(announcement?.subjectId);

  return <section aria-labelledby="today-title" className="today-page">
    <div className="section-title today-hero">
      <div>
        <p className="today-kicker">{canWrite ? 'Рабочий день' : 'Мой учебный день'}</p>
        <h2 id="today-title">Сегодня</h2>
        {date && <p className="today-date"><DiaryIcon name="today" /><time dateTime={date}>{overviewDate.format(asCalendarDate(date))}</time></p>}
      </div>
      <p className="today-hero-copy">{canWrite ? 'Ближайшие сроки, публикация заданий и выставление результатов.' : 'Всё важное на ближайшие дни: задания, сроки и ваши результаты.'}</p>
    </div>
    {state.error && <LoadError text={state.error} retry={state.retry} />}
    <div className="today-grid">
      <section className="today-panel today-work" aria-labelledby="deadlines-title">
        <div className="today-panel-heading">
          <span className="today-panel-icon"><DiaryIcon name="today" /></span>
          <div><h3 id="deadlines-title">Ближайшие задания</h3><p>Сегодня и следующие 7 дней</p></div>
        </div>
        {state.loading && <p role="status" className="today-note">Обновляем сроки…</p>}
        {subjects.error && <LoadError text={subjects.error} retry={subjects.retry} />}
        {state.error && nearest && <p className="today-note">Показаны ранее загруженные сроки.</p>}
        {nearest && <DeadlineCard item={nearest} subject={subjectNames.get(nearest.subjectId)} today={date} follow={follow} spotlight />}
        {!state.loading && !state.error && state.data && !nearest && <div className="today-empty">
          <p>На этот период нет заданий.</p>
          <TodayLink to={sectionHash('assignments')} follow={follow}>Все задания</TodayLink>
        </div>}
      </section>
      {canWrite ? <AdminActions item={nearest} follow={follow} canReview={Boolean(state.data && !state.error && !state.loading)} />
        : <MyResults state={myResults.own} assignments={assignments} refresh={myResults.refresh} subjectNames={subjectNames} follow={follow} />}
      {upcoming.length > 0 && <section className="today-panel today-upcoming" aria-labelledby="upcoming-title">
        <div className="today-panel-heading">
          <span className="today-panel-icon"><DiaryIcon name="assignments" /></span>
          <h3 id="upcoming-title">Дальше по плану</h3>
        </div>
        <ul className="today-deadline-list">
          {upcoming.map((item) => <li key={item.id}>
            <DeadlineCard item={item} subject={subjectNames.get(item.subjectId)} today={date} follow={follow} />
          </li>)}
        </ul>
      </section>}
      {announcement && <section className={`today-panel today-announcement ${subjectTone(announcement.subjectId)}`} aria-labelledby="today-announcement-title">
        <div className="today-panel-heading">
          <span className="today-panel-icon"><DiaryIcon name="announcement" /></span>
          <h3 id="today-announcement-title">Объявление</h3>
        </div>
        {announcementSubject && <p className="today-subject"><span aria-hidden="true" />{announcementSubject}</p>}
        <h4>{announcement.title}</h4>
        <p className="today-announcement-copy">{announcement.text}</p>
      </section>}
    </div>
  </section>;
}
