const TIME_ZONE = 'Europe/Minsk';
const formatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: TIME_ZONE, calendar: 'gregory', numberingSystem: 'latn',
  year: 'numeric', month: '2-digit', day: '2-digit',
});

function isGregorianDate(value) {
  if (typeof value !== 'string' || value.length !== 10 || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith('0000')) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function todayWindow(now) {
  const parts = Object.fromEntries(formatter.formatToParts(now).map(({ type, value }) => [type, value]));
  const date = `${parts.year.padStart(4, '0')}-${parts.month}-${parts.day}`;
  // Use UTC only for calendar arithmetic, not for deciding which day it is in Minsk.
  const through = new Date(`${date}T00:00:00.000Z`);
  through.setUTCDate(through.getUTCDate() + 7);
  return { date, throughDate: through.toISOString().split('T')[0], timeZone: TIME_ZONE };
}

module.exports = { isGregorianDate, todayWindow };
