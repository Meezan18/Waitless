import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../api/client';
import { getSocket, useConnectionStatus, useSocketEvent } from '../hooks/useSocket';
import { useToast } from '../context/ToastContext';
import QueueLane from '../components/QueueLane';
import { LiveDot, Skeleton, ErrorNote, StatusBadge } from '../components/ui';
import Icon from '../components/Icon';
import { formatDay, formatWait, plural, todayISO } from '../utils/format';

const ENDED = {
  completed: { title: 'Visit complete', body: 'Hope you feel better soon.' },
  cancelled: { title: 'This booking was cancelled', body: 'You can book another visit any time.' },
  no_show: { title: 'Your turn was missed', body: 'The doctor called your token while you were away. Book again or speak to the front desk.' },
};

/** Counts down the server's estimate between updates, so the number keeps moving. */
function useLiveEta(etaMinutes, updatedAt) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 15000);
    return () => clearInterval(id);
  }, []);
  if (etaMinutes == null) return null;
  const elapsed = (now - new Date(updatedAt).getTime()) / 60000;
  return Math.max(etaMinutes > 0 ? 1 : 0, Math.round(etaMinutes - elapsed));
}

/** Optional browser alerts when the patient is nearly up, on this device. */
function useDeviceAlerts() {
  const supported = typeof Notification !== 'undefined';
  const [enabled, setEnabled] = useState(supported && Notification.permission === 'granted');
  const sent = useRef(new Set());

  const enable = async () => {
    if (!supported) return false;
    const result = await Notification.requestPermission();
    setEnabled(result === 'granted');
    return result === 'granted';
  };

  const alertOnce = (key, title, body) => {
    if (!enabled || sent.current.has(key)) return;
    sent.current.add(key);
    new Notification(title, { body, icon: '/favicon.svg', tag: key });
    navigator.vibrate?.([200, 100, 200]);
  };

  return { supported, enabled, enable, alertOnce };
}

export default function Track() {
  const { id } = useParams();
  const toast = useToast();
  const connected = useConnectionStatus();
  const alerts = useDeviceAlerts();

  const [appointment, setAppointment] = useState(null);
  const [snapshot, setSnapshot] = useState(null);
  const [error, setError] = useState('');
  const [cancelling, setCancelling] = useState(false);

  const load = useCallback(async () => {
    try {
      const data = await api.get(`/appointments/${id}/track`);
      setAppointment(data.appointment);
      setSnapshot(data.snapshot);
      setError('');
    } catch (e) {
      setError(e.message);
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  const room = appointment && { doctorId: appointment.doctorId, date: appointment.date };
  const isLive = appointment && ['waiting', 'in_consultation'].includes(appointment.status);

  // Join the doctor's queue room. On every (re)connect we re-join and refetch,
  // so nothing that happened while offline is missed.
  useSocketEvent(
    'queue:update',
    (snap) => {
      if (snap.doctor.id !== room.doctorId || snap.date !== room.date) return;
      setSnapshot(snap);
      const stillQueued = snap.waiting.some((w) => w.token === appointment.token) || snap.nowServing?.token === appointment.token;
      if (!stillQueued) load(); // our status changed (seen, missed, cancelled)
      else if (snap.nowServing?.token === appointment.token && appointment.status !== 'in_consultation') {
        setAppointment((a) => ({ ...a, status: 'in_consultation' }));
      }
    },
    {
      enabled: Boolean(isLive),
      deps: [appointment?.id, appointment?.status],
      onConnect: () => {
        getSocket().emit('queue:join', room);
        load();
      },
    }
  );

  // Safety net: refresh once a minute in case the socket is blocked by a network.
  useEffect(() => {
    if (!isLive) return;
    const t = setInterval(load, 60000);
    return () => clearInterval(t);
  }, [isLive, load]);

  const me = snapshot?.waiting.find((w) => w.token === appointment?.token);
  const isTurn = snapshot?.nowServing?.token === appointment?.token;
  const eta = useLiveEta(me?.etaMinutes, snapshot?.updatedAt);

  useEffect(() => {
    if (!appointment) return;
    if (isTurn) alerts.alertOnce(`turn-${appointment.id}`, "It's your turn", `Please go to ${snapshot.doctor.room} now.`);
    else if (me && me.ahead <= 2)
      alerts.alertOnce(`near-${appointment.id}`, 'Almost your turn', `${plural(me.ahead, 'person is', 'people are')} ahead of you.`);
  }, [isTurn, me?.ahead]); // eslint-disable-line react-hooks/exhaustive-deps

  async function cancel() {
    if (!window.confirm(`Cancel token #${appointment.token}? You'll lose your place in line.`)) return;
    setCancelling(true);
    try {
      await api.patch(`/appointments/${appointment.id}/cancel`);
      toast('Booking cancelled', 'success');
      load();
    } catch (e) {
      toast(e.message, 'error');
    } finally {
      setCancelling(false);
    }
  }

  if (error && !appointment) return <ErrorNote onRetry={load}>{error}</ErrorNote>;
  if (!appointment || !snapshot) return <Skeleton height={420} />;

  const { doctor } = snapshot;
  const ended = ENDED[appointment.status];
  const isToday = appointment.date === todayISO();

  let headline;
  let sub;
  if (isTurn) {
    headline = "It's your turn";
    sub = `Please go to ${doctor.room} now.`;
  } else if (me) {
    headline = me.ahead === 0 ? "You're next" : `${plural(me.ahead, 'person', 'people')} ahead of you`;
    sub = !isToday
      ? `Your visit is ${formatDay(appointment.date, { long: true })}. Live tracking starts on the day.`
      : eta === 0
        ? 'The doctor will call you any moment.'
        : `About ${formatWait(eta)} to go.`;
  }

  return (
    <div className="track">
      <Link to="/app" className="back-link">
        <Icon name="back" size={18} /> My visits
      </Link>

      {ended ? (
        <section className="track__ended">
          <StatusBadge status={appointment.status} />
          <h1>{ended.title}</h1>
          <p className="muted">
            Token #{appointment.token} with {doctor.name}, {formatDay(appointment.date)}. {ended.body}
          </p>
          <Link to="/book" className="btn btn--primary">
            Book another visit
          </Link>
        </section>
      ) : (
        <section className={`tracker ${isTurn ? 'tracker--turn' : ''}`} aria-labelledby="tracker-title">
          <div className="tracker__top">
            <div>
              <p className="tracker__doctor">{doctor.name}</p>
              <p className="tracker__meta">
                {doctor.specialization}, {doctor.room}, {formatDay(appointment.date)}
              </p>
            </div>
            {isToday && <LiveDot connected={connected} />}
          </div>

          <div className="tracker__main">
            <div className="tracker__token" aria-label={`Your token number ${appointment.token}`}>
              <span className="tracker__token-label">Your token</span>
              <span className="tracker__token-num">{appointment.token}</span>
            </div>
            <div className="tracker__status" aria-live="polite">
              <h1 id="tracker-title">{headline}</h1>
              <p>{sub}</p>
            </div>
          </div>

          <QueueLane
            ahead={me?.ahead ?? 0}
            nowServing={snapshot.nowServing?.token}
            room={doctor.room}
            yourToken={appointment.token}
            state={isTurn ? 'turn' : 'waiting'}
          />

          <dl className="tracker__facts">
            <div>
              <dt>In the queue</dt>
              <dd>{snapshot.counts.waiting}</dd>
            </div>
            <div>
              <dt>Average visit</dt>
              <dd>{Math.round(snapshot.avgMinutes)} min</dd>
            </div>
            <div>
              <dt>Seen today</dt>
              <dd>{snapshot.counts.completed}</dd>
            </div>
          </dl>
        </section>
      )}

      {!ended && !isTurn && (
        <div className="track__actions">
          {alerts.supported && !alerts.enabled && isToday && (
            <button
              className="btn btn--ghost"
              onClick={async () => {
                if (await alerts.enable()) toast("We'll alert this device when you're nearly up", 'success');
              }}
            >
              <Icon name="bell" size={18} /> Alert me on this device
            </button>
          )}
          {appointment.status === 'waiting' && (
            <button className="btn btn--danger-quiet" onClick={cancel} disabled={cancelling}>
              {cancelling ? 'Cancelling…' : 'Cancel booking'}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
