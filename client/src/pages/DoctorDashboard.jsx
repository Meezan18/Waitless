import { useCallback, useEffect, useState } from 'react';
import { api } from '../api/client';
import { getSocket, useConnectionStatus, useSocketEvent } from '../hooks/useSocket';
import { useToast } from '../context/ToastContext';
import { LiveDot, Skeleton, ErrorNote, StatusBadge } from '../components/ui';
import { formatWait, minutesSince, todayISO, plural } from '../utils/format';

function useElapsed(startedAt) {
  const [mins, setMins] = useState(() => minutesSince(startedAt));
  useEffect(() => {
    setMins(minutesSince(startedAt));
    if (!startedAt) return;
    const id = setInterval(() => setMins(minutesSince(startedAt)), 10000);
    return () => clearInterval(id);
  }, [startedAt]);
  return Math.floor(mins);
}

export default function DoctorDashboard() {
  const toast = useToast();
  const connected = useConnectionStatus();
  const date = todayISO();
  const [queue, setQueue] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');

  const load = useCallback(() => {
    api
      .get(`/queue/me?date=${date}`)
      .then((q) => {
        setQueue(q);
        setError('');
      })
      .catch((e) => setError(e.message));
  }, [date]);

  useEffect(load, [load]);

  // Patients booking or cancelling change this queue too; refetch whenever it changes.
  useSocketEvent('queue:changed', load, {
    deps: [date],
    onConnect: () => {
      getSocket().emit('staff:join', { date });
      load();
    },
  });

  const elapsed = useElapsed(queue?.nowServing?.startedAt);

  async function act(kind, fn) {
    setBusy(kind);
    try {
      await fn();
    } catch (e) {
      toast(e.message, 'error');
    } finally {
      setBusy('');
      load();
    }
  }

  const callNext = () =>
    act('next', async () => {
      const { called } = await api.post('/queue/me/next', { date });
      toast(called ? `Calling token #${called.token}` : 'Queue is clear. No one left waiting.', called ? 'success' : 'info');
    });

  const finish = () => act('finish', () => api.post('/queue/me/complete', { date }));

  const noShow = (appt) =>
    act(`noshow-${appt.id}`, async () => {
      await api.post(`/queue/appointments/${appt.id}/no-show`);
      toast(`Token #${appt.token} marked as missed`, 'info');
    });

  // Keyboard shortcut for the most frequent action.
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'n' && !e.metaKey && !e.ctrlKey && !['INPUT', 'TEXTAREA'].includes(e.target.tagName) && !busy) callNext();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }); // eslint-disable-line react-hooks/exhaustive-deps

  if (error && !queue) return <ErrorNote onRetry={load}>{error}</ErrorNote>;
  if (!queue) return <Skeleton height={420} />;

  const current = queue.nowServing;
  const next = queue.waiting[0];
  const over = current && elapsed > queue.avgMinutes * 1.5;

  return (
    <div className="stack-lg">
      <div className="page-head">
        <div>
          <h1>{queue.doctor.name}</h1>
          <p className="muted">
            {queue.doctor.room}. Today's queue, {plural(queue.counts.waiting, 'patient', 'patients')} waiting.
          </p>
        </div>
        <LiveDot connected={connected} />
      </div>

      <div className="desk">
        <section className={`now ${current ? '' : 'now--idle'}`} aria-labelledby="now-title">
          <h2 id="now-title" className="now__label">
            {current ? 'With you now' : 'Nobody with you'}
          </h2>
          {current ? (
            <>
              <p className="now__token">#{current.token}</p>
              <p className="now__name">{current.patientName}</p>
              {current.reason && <p className="now__reason">{current.reason}</p>}
              <p className={`now__timer ${over ? 'now__timer--over' : ''}`}>
                {elapsed} min in consultation
                {over && `, longer than your ${Math.round(queue.avgMinutes)} min average`}
              </p>
            </>
          ) : (
            <p className="now__idle">
              {next ? `Token #${next.token}, ${next.patientName}, is waiting.` : 'The queue is empty. New bookings appear here instantly.'}
            </p>
          )}

          <div className="now__actions">
            <button className="btn btn--accent btn--xl" onClick={callNext} disabled={Boolean(busy) || (!next && !current)}>
              {busy === 'next' ? 'Calling…' : next ? `Call next: #${next.token}` : 'Finish and close queue'}
            </button>
            {current && (
              <div className="now__secondary">
                <button className="btn btn--on-dark" onClick={finish} disabled={Boolean(busy)}>
                  Finish without calling
                </button>
                <button className="btn btn--on-dark" onClick={() => noShow(current)} disabled={Boolean(busy)}>
                  Patient didn't come
                </button>
              </div>
            )}
          </div>
          <p className="now__hint">
            Press <kbd>N</kbd> to call the next patient
          </p>
        </section>

        <aside className="desk__stats" aria-label="Today so far">
          <div className="stat">
            <span className="stat__num">{queue.counts.waiting}</span>
            <span className="stat__label">Waiting</span>
          </div>
          <div className="stat">
            <span className="stat__num">{queue.counts.completed}</span>
            <span className="stat__label">Seen</span>
          </div>
          <div className="stat">
            <span className="stat__num">{Math.round(queue.avgMinutes)}<small> min</small></span>
            <span className="stat__label">Your average visit</span>
          </div>
          <div className="stat">
            <span className="stat__num">{queue.counts.noShow}</span>
            <span className="stat__label">Missed</span>
          </div>
        </aside>
      </div>

      <section aria-labelledby="waiting-title" className="stack">
        <h2 id="waiting-title" className="section-title">
          Waiting
        </h2>
        {queue.waiting.length === 0 ? (
          <div className="empty">Nobody is waiting.</div>
        ) : (
          <div className="table-wrap">
            <table className="table table--queue">
              <thead>
                <tr>
                  <th scope="col">Token</th>
                  <th scope="col">Patient</th>
                  <th scope="col">Reason</th>
                  <th scope="col">Expected in</th>
                  <th scope="col">
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {queue.waiting.map((w, i) => (
                  <tr key={w.id} className={i === 0 ? 'is-next' : ''}>
                    <td className="num token-cell">#{w.token}</td>
                    <td>
                      {w.patientName}
                      {i === 0 && <span className="next-tag">Next</span>}
                    </td>
                    <td className="muted">{w.reason || '—'}</td>
                    <td className="num">{formatWait(w.etaMinutes)}</td>
                    <td className="row-actions">
                      <button className="btn btn--quiet btn--sm" onClick={() => noShow(w)} disabled={Boolean(busy)}>
                        Mark missed
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {queue.history.length > 0 && (
        <section aria-labelledby="history-title" className="stack">
          <h2 id="history-title" className="section-title">
            Earlier today
          </h2>
          <ul className="history">
            {queue.history.map((h) => (
              <li key={h.id}>
                <span className="num">#{h.token}</span>
                <span>{h.patientName}</span>
                <StatusBadge status={h.status} />
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
