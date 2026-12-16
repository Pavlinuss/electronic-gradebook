const icons = {
  book: 'M3 5a3 3 0 0 1 3-3h13v16H6a3 3 0 0 0 0 6h13M3 21V5m4 14h12v5M8 7h6m-6 4h4',
  today: 'M4 5h16v15H4zM4 9h16M8 3v4m8-4v4m-8 6h2m4 0h2m-8 3h2',
  journal: 'M5 4h14v16H5zM9 4v16m3-11h4m-4 4h4m-4 4h4',
  subjects: 'M4 7l8-4 8 4-8 4-8-4Zm0 5 8 4 8-4m-16 5 8 4 8-4',
  assignments: 'M7 4h10l3 3v13H7zM14 4v5h6M10 12h7m-7 4h7M4 7v12',
  chat: 'M4 5h16v11h-7l-5 4v-4H4zM8 10h8m-8 3h5',
  arrow: 'M4 12h15m-6-6 6 6-6 6',
  plus: 'M12 5v14M5 12h14',
  result: 'M7 4h10v5a5 5 0 0 1-10 0V4Zm0 2H4v2a4 4 0 0 0 4 4m9-6h3v2a4 4 0 0 1-4 4m-4 2v5m-4 1h8',
  announcement: 'M4 9h5l9-4v14l-9-4H4zM7 15l2 5h3l-2-5m11-5v4',
};

export default function DiaryIcon({ name }) {
  return <svg viewBox={name === 'book' ? '0 0 24 26' : '0 0 24 24'} width="20" height="20" fill="none"
    stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
    <path d={icons[name]} />
  </svg>;
}
