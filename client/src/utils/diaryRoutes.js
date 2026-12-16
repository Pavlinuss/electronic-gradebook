const sections = new Set(['today', 'journal', 'subjects', 'assignments', 'chat']);

export const sectionHash = (section) => `#${section}`;
export const assignmentHash = (id) => `#assignments/${id}`;
export const publishHash = '#assignments/new';

export function readDiaryRoute(hash) {
  const path = hash.slice(1);
  if (sections.has(path)) return { section: path };
  if (hash === publishHash) return { section: 'assignments', create: true };
  const match = /^assignments\/([1-9]\d*)$/.exec(path);
  const assignmentId = match ? Number(match[1]) : null;
  if (!Number.isSafeInteger(assignmentId)) return { section: null };
  return { section: 'assignments', assignmentId };
}

export function focusDestination(element, block = 'nearest') {
  if (!element) return;
  element.focus({ preventScroll: true });
  element.scrollIntoView?.({ block, behavior: 'instant' });
}
