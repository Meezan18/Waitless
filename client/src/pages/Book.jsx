import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../api/client';
import { useToast } from '../context/ToastContext';
import { ErrorNote, Skeleton } from '../components/ui';
import Icon from '../components/Icon';
import { addDays, formatDay, formatWait, todayISO } from '../utils/format';

const DAYS = 7;

function whenPhrase(iso) {
  const label = formatDay(iso, { long: true });
  return label === 'Today' || label === 'Tomorrow' ? label.toLowerCase() : `on ${label}`;
}

function LoadMeter({ booked, max }) {
  const pct = Math.min(100, Math.round((booked / max) * 100));
  const tone = pct >= 90 ? 'full' : pct >= 60 ? 'busy' : 'calm';
  return (
    <span className={`meter meter--${tone}`} role="img" aria-label={`${booked} of ${max} tokens booked`}>
      <span className="meter__fill" style={{ width: `${pct}%` }} />
    </span>
  );
}

export default function Book() {
  const toast = useToast();
  const navigate = useNavigate();
  const today = todayISO();
  const dates = useMemo(() => Array.from({ length: DAYS }, (_, i) => addDays(today, i)), [today]);

  const [date, setDate] = useState(today);
  const [doctors, setDoctors] = useState(null);
  const [error, setError] = useState('');
  const [selected, setSelected] = useState(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [booked, setBooked] = useState(null);

  const load = useCallback(() => {
    setDoctors(null);
    setError('');
    api
      .get(`/doctors?date=${date}`)
      .then((d) => setDoctors(d.doctors))
      .catch((e) => setError(e.message));
  }, [date]);

  useEffect(load, [load]);

  async function confirm() {
    setBusy(true);
    try {
      const { appointment } = await api.post('/appointments', { doctorId: selected.id, date, reason: reason || undefined });
      setBooked({ ...appointment, doctor: selected });
    } catch (e) {
      toast(e.message, 'error');
    } finally {
      setBusy(false);
    }
  }

  if (booked) {
    return (
      <div className="confirm">
        <p className="confirm__label">Your token</p>
        <p className="confirm__token">{booked.token}</p>
        <h1 className="confirm__title">
          You're booked with {booked.doctor.name} {whenPhrase(booked.date)}.
        </h1>
        <p className="muted">
          {booked.doctor.room}. We'll text and email you when you're nearly up.
        </p>
        <div className="confirm__actions">
          <button className="btn btn--primary btn--lg" onClick={() => navigate(`/track/${booked.id}`)}>
            Track my place
          </button>
          <Link to="/app" className="btn btn--ghost btn--lg">
            Back to my visits
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="stack-lg">
      <div className="page-head">
        <div>
          <h1>Book a visit</h1>
          <p className="muted">Choose a day, then a doctor. Your token is issued as soon as you confirm.</p>
        </div>
      </div>

      <fieldset className="days">
        <legend className="section-title">Day</legend>
        <div className="days__row">
          {dates.map((d) => (
            <label key={d} className={`day ${d === date ? 'day--on' : ''}`}>
              <input
                type="radio"
                name="date"
                value={d}
                checked={d === date}
                onChange={() => {
                  setDate(d);
                  setSelected(null);
                }}
              />
              <span className="day__name">{formatDay(d)}</span>
              <span className="day__num">{new Date(`${d}T00:00:00Z`).getUTCDate()}</span>
            </label>
          ))}
        </div>
      </fieldset>

      <section aria-labelledby="doctor-title" className="stack">
        <h2 id="doctor-title" className="section-title">
          Doctor
        </h2>
        {error && <ErrorNote onRetry={load}>{error}</ErrorNote>}
        {!doctors && !error && <Skeleton height={240} />}
        {doctors?.length === 0 && <div className="empty">No doctors are taking bookings right now.</div>}
        {doctors && doctors.length > 0 && (
          <div className="doctor-list" role="radiogroup" aria-label="Doctors">
            {doctors.map((d) => {
              const full = d.spotsLeft === 0;
              const on = selected?.id === d.id;
              return (
                <button
                  key={d.id}
                  role="radio"
                  aria-checked={on}
                  disabled={full}
                  className={`doctor ${on ? 'doctor--on' : ''}`}
                  onClick={() => setSelected(d)}
                >
                  <span className="doctor__avatar" aria-hidden="true">
                    {d.name.replace('Dr. ', '').split(' ').map((p) => p[0]).join('')}
                  </span>
                  <span className="doctor__main">
                    <span className="doctor__name">{d.name}</span>
                    <span className="muted">
                      {d.specialization}, {d.room}, {d.startTime}–{d.endTime}
                    </span>
                  </span>
                  <span className="doctor__load">
                    <LoadMeter booked={d.booked} max={d.maxPerDay} />
                    <span className="doctor__spots">{full ? 'Fully booked' : `${d.spotsLeft} tokens left`}</span>
                  </span>
                  {date === today && (
                    <span className="doctor__wait">
                      <strong>{formatWait(d.estimatedWait)}</strong>
                      <span className="muted">wait if you book now</span>
                    </span>
                  )}
                  <span className="doctor__check" aria-hidden="true">
                    {on && <Icon name="check" size={18} />}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </section>

      {selected && (
        <section className="book-bar" aria-label="Confirm booking">
          <div className="field book-bar__reason">
            <label htmlFor="reason">Reason for visit (optional)</label>
            <input
              id="reason"
              maxLength={255}
              placeholder="e.g. fever for two days"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </div>
          <div className="book-bar__summary">
            <span>
              {selected.name}, {formatDay(date)}
            </span>
            <button className="btn btn--primary btn--lg" onClick={confirm} disabled={busy}>
              {busy ? 'Booking…' : 'Confirm and get token'}
            </button>
          </div>
        </section>
      )}
    </div>
  );
}
