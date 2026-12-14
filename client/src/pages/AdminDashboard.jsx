import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../api/client';
import { useConnectionStatus, useSocketEvent } from '../hooks/useSocket';
import { useToast } from '../context/ToastContext';
import { Field, LiveDot, Skeleton, ErrorNote, StatusBadge } from '../components/ui';
import Icon from '../components/Icon';
import { formatDay, formatWait, todayISO } from '../utils/format';

const EMPTY_DOCTOR = {
  name: '', email: '', phone: '', password: '', specialization: '', room: '',
  startTime: '09:00', endTime: '17:00', defaultMinutes: 10, maxPerDay: 40,
};

function HourlyChart({ data }) {
  const hours = Array.from({ length: 11 }, (_, i) => i + 8); // 8 am – 6 pm
  const byHour = Object.fromEntries(data.map((d) => [d.hour, d.served]));
  const max = Math.max(1, ...data.map((d) => d.served));
  const label = (h) => `${((h + 11) % 12) + 1}${h < 12 ? 'a' : 'p'}`;

  return (
    <figure className="chart">
      <figcaption className="section-title">Patients seen by hour</figcaption>
      <div className="chart__bars" role="img" aria-label={hours.map((h) => `${label(h)}: ${byHour[h] || 0}`).join(', ')}>
        {hours.map((h) => (
          <div key={h} className="chart__col">
            <span className="chart__val">{byHour[h] || ''}</span>
            <span className="chart__bar" style={{ height: `${((byHour[h] || 0) / max) * 100}%` }} />
            <span className="chart__hour">{label(h)}</span>
          </div>
        ))}
      </div>
    </figure>
  );
}

function AddDoctor({ onDone }) {
  const toast = useToast();
  const [form, setForm] = useState(EMPTY_DOCTOR);
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setErrors({});
    try {
      await api.post('/admin/doctors', form);
      toast(`${form.name} added`, 'success');
      onDone();
    } catch (err) {
      if (err.details) setErrors(Object.fromEntries(err.details.map((d) => [d.field, d.message])));
      else toast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="panel add-doctor" onSubmit={submit} noValidate>
      <h2 className="section-title">Add a doctor</h2>
      <div className="grid-2">
        <Field label="Full name" name="name" placeholder="Dr. Kavya Shah" value={form.name} onChange={set('name')} error={errors.name} />
        <Field label="Specialization" name="specialization" value={form.specialization} onChange={set('specialization')} error={errors.specialization} />
        <Field label="Login email" name="email" type="email" value={form.email} onChange={set('email')} error={errors.email} />
        <Field label="Temporary password" name="dpassword" type="password" value={form.password} onChange={set('password')} error={errors.password} hint="At least 8 characters." />
        <Field label="Room" name="room" value={form.room} onChange={set('room')} error={errors.room} />
        <Field label="Phone" name="dphone" type="tel" value={form.phone} onChange={set('phone')} />
        <Field label="Starts at" name="startTime" type="time" value={form.startTime} onChange={set('startTime')} error={errors.startTime} />
        <Field label="Ends at" name="endTime" type="time" value={form.endTime} onChange={set('endTime')} error={errors.endTime} />
        <Field label="Usual visit length (min)" name="defaultMinutes" type="number" min="3" max="120" value={form.defaultMinutes} onChange={set('defaultMinutes')} error={errors.defaultMinutes} />
        <Field label="Tokens per day" name="maxPerDay" type="number" min="1" max="500" value={form.maxPerDay} onChange={set('maxPerDay')} error={errors.maxPerDay} />
      </div>
      <div className="form-actions">
        <button type="button" className="btn btn--quiet" onClick={onDone}>
          Cancel
        </button>
        <button className="btn btn--primary" disabled={busy}>
          {busy ? 'Adding…' : 'Add doctor'}
        </button>
      </div>
    </form>
  );
}

export default function AdminDashboard() {
  const toast = useToast();
  const connected = useConnectionStatus();
  const [date, setDate] = useState(todayISO());
  const [data, setData] = useState(null);
  const [appointments, setAppointments] = useState([]);
  const [error, setError] = useState('');
  const [adding, setAdding] = useState(false);
  const [filter, setFilter] = useState('waiting');
  const pending = useRef(null);

  const load = useCallback(() => {
    Promise.all([api.get(`/admin/overview?date=${date}`), api.get(`/admin/appointments?date=${date}`)])
      .then(([overview, list]) => {
        setData(overview);
        setAppointments(list.appointments);
        setError('');
      })
      .catch((e) => setError(e.message));
  }, [date]);

  useEffect(load, [load]);

  // Many queues can change in quick succession; batch refetches.
  useSocketEvent(
    'queue:changed',
    () => {
      clearTimeout(pending.current);
      pending.current = setTimeout(load, 400);
    },
    { deps: [load], onConnect: load }
  );

  async function toggleDoctor(d) {
    try {
      await api.patch(`/admin/doctors/${d.id}`, { isActive: !d.isActive });
      toast(`${d.name} ${d.isActive ? 'paused' : 'is taking bookings again'}`, 'success');
      load();
    } catch (e) {
      toast(e.message, 'error');
    }
  }

  async function cancel(a) {
    if (!window.confirm(`Cancel token #${a.token} for ${a.patientName}?`)) return;
    try {
      await api.patch(`/appointments/${a.id}/cancel`);
      toast(`Token #${a.token} cancelled`, 'success');
      load();
    } catch (e) {
      toast(e.message, 'error');
    }
  }

  if (error && !data) return <ErrorNote onRetry={load}>{error}</ErrorNote>;
  if (!data) return <Skeleton height={480} />;

  const t = data.totals;
  const shown = filter === 'all' ? appointments : appointments.filter((a) => a.status === filter);

  return (
    <div className="stack-lg">
      <div className="page-head">
        <div>
          <h1>Clinic overview</h1>
          <p className="muted">{formatDay(date, { long: true })}, across {t.activeDoctors} active doctors.</p>
        </div>
        <div className="page-head__tools">
          <label className="date-pick">
            <span className="sr-only">Date</span>
            <Icon name="calendar" size={18} />
            <input type="date" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} />
          </label>
          <LiveDot connected={connected} />
        </div>
      </div>

      <dl className="kpis">
        <div className="kpi kpi--lead">
          <dt>Waiting now</dt>
          <dd>{t.waiting}</dd>
        </div>
        <div className="kpi">
          <dt>Seen</dt>
          <dd>{t.completed}</dd>
        </div>
        <div className="kpi">
          <dt>Booked</dt>
          <dd>{t.booked}</dd>
        </div>
        <div className="kpi">
          <dt>Missed</dt>
          <dd>{t.noShow}</dd>
        </div>
        <div className="kpi">
          <dt>Average visit</dt>
          <dd>
            {t.avgConsultMinutes}
            <small> min</small>
          </dd>
        </div>
      </dl>

      <div className="admin-grid">
        <section className="panel" aria-labelledby="doctors-title">
          <div className="panel__head">
            <h2 id="doctors-title" className="section-title">
              Doctors
            </h2>
            {!adding && (
              <button className="btn btn--quiet btn--sm" onClick={() => setAdding(true)}>
                <Icon name="plus" size={16} /> Add doctor
              </button>
            )}
          </div>
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th scope="col">Doctor</th>
                  <th scope="col">Serving</th>
                  <th scope="col">Waiting</th>
                  <th scope="col">Last in line waits</th>
                  <th scope="col">Bookings</th>
                </tr>
              </thead>
              <tbody>
                {data.doctors.map((d) => (
                  <tr key={d.id} className={d.isActive ? '' : 'is-muted'}>
                    <td>
                      {d.name}
                      <span className="muted table__sub">
                        {d.specialization}, {d.room}
                      </span>
                    </td>
                    <td className="num">{d.nowServing ? `#${d.nowServing}` : '—'}</td>
                    <td className="num">
                      <span className={`load-pill ${d.waiting >= 8 ? 'load-pill--high' : ''}`}>{d.waiting}</span>
                    </td>
                    <td className="num">{d.waiting ? formatWait(d.longestWait) : '—'}</td>
                    <td>
                      <button className={`switch ${d.isActive ? 'switch--on' : ''}`} role="switch" aria-checked={d.isActive} onClick={() => toggleDoctor(d)}>
                        <span className="switch__knob" aria-hidden="true" />
                        <span>{d.isActive ? 'Open' : 'Paused'}</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="panel">
          <HourlyChart data={data.hourly} />
        </section>
      </div>

      {adding && (
        <AddDoctor
          onDone={() => {
            setAdding(false);
            load();
          }}
        />
      )}

      <section className="panel" aria-labelledby="appts-title">
        <div className="panel__head">
          <h2 id="appts-title" className="section-title">
            Appointments
          </h2>
          <div className="segmented" role="group" aria-label="Filter appointments">
            {['all', 'waiting', 'in_consultation', 'completed', 'no_show', 'cancelled'].map((f) => (
              <button key={f} className={filter === f ? 'is-on' : ''} aria-pressed={filter === f} onClick={() => setFilter(f)}>
                {{ all: 'All', waiting: 'Waiting', in_consultation: 'With doctor', completed: 'Seen', no_show: 'Missed', cancelled: 'Cancelled' }[f]}
              </button>
            ))}
          </div>
        </div>
        {shown.length === 0 ? (
          <div className="empty">No appointments here.</div>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th scope="col">Token</th>
                  <th scope="col">Patient</th>
                  <th scope="col">Doctor</th>
                  <th scope="col">Status</th>
                  <th scope="col">
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {shown.map((a) => (
                  <tr key={a.id}>
                    <td className="num token-cell">#{a.token}</td>
                    <td>
                      {a.patientName}
                      {a.patientPhone && <span className="muted table__sub">{a.patientPhone}</span>}
                    </td>
                    <td>{a.doctorName}</td>
                    <td>
                      <StatusBadge status={a.status} />
                    </td>
                    <td className="row-actions">
                      {a.status === 'waiting' && (
                        <button className="btn btn--quiet btn--sm" onClick={() => cancel(a)}>
                          Cancel
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
