import DiaryIcon from './DiaryIcon.jsx';

export const subjectTone = (id) => id ? `tone-${id % 5}` : 'tone-neutral';

export default function TodayLink({ to, follow, children, primary = false, icon = 'arrow' }) {
  return <a className={`today-link${primary ? ' today-link-primary' : ''}`} href={to} onClick={follow}>
    {children}<DiaryIcon name={icon} />
  </a>;
}
