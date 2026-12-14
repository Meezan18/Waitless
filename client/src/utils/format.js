const CLINIC_TZ = 'Asia/Kolkata';

export function todayISO() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: CLINIC_TZ }).format(new Date());
}

export function addDays(iso, n) {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export function formatDay(iso, { long = false } = {}) {
  const today = todayISO();
  if (iso === today) return 'Today';
  if (iso === addDays(today, 1)) return 'Tomorrow';
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-IN', {
    timeZone: 'UTC',
    weekday: long ? 'long' : 'short',
    day: 'numeric',
    month: 'short',
  });
}

export function formatWait(minutes) {
  if (minutes == null) return '—';
  if (minutes <= 0) return 'Now';
  if (minutes < 60) return `${minutes} min`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m ? `${h} h ${m} min` : `${h} h`;
}

/** Elapsed minutes since a UTC "YYYY-MM-DD HH:MM:SS" string from the API. */
export function minutesSince(sqlUtc) {
  if (!sqlUtc) return 0;
  return Math.max(0, (Date.now() - new Date(`${sqlUtc.replace(' ', 'T')}Z`).getTime()) / 60000);
}

export function clockTime(date = new Date()) {
  return date.toLocaleTimeString('en-IN', { timeZone: CLINIC_TZ, hour: 'numeric', minute: '2-digit' });
}

export const STATUS_LABEL = {
  waiting: 'Waiting',
  in_consultation: 'With doctor',
  completed: 'Seen',
  cancelled: 'Cancelled',
  no_show: 'Missed',
};

export const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
