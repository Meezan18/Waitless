// Date helpers. "Today" is always computed in the clinic's timezone (TZ env var),
// not the server's, so a server hosted in another region still opens the right queue.

const CLINIC_TZ = process.env.TZ || 'Asia/Kolkata';

function todayInClinic(now = new Date()) {
  // en-CA formats as YYYY-MM-DD
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: CLINIC_TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

function isValidDateString(value) {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value));
}

/** MySQL DATETIME string (UTC) for "now". */
function nowSql() {
  return new Date().toISOString().slice(0, 19).replace('T', ' ');
}

/** Minutes between two MySQL DATETIME strings (UTC) or Date objects. */
function minutesBetween(start, end = new Date()) {
  const s = start instanceof Date ? start : new Date(`${start.replace(' ', 'T')}Z`);
  const e = end instanceof Date ? end : new Date(`${end.replace(' ', 'T')}Z`);
  return (e - s) / 60000;
}

module.exports = { todayInClinic, isValidDateString, nowSql, minutesBetween, CLINIC_TZ };
