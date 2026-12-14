import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { StatusBadge, Skeleton, ErrorNote } from '../components/ui';
import Icon from '../components/Icon';
import { formatDay } from '../utils/format';

export default function PatientHome() {
  const { user } = useAuth();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  const load = useCallback(() => {
    setError('');
    api.get('/appointments/mine').then(setData).catch((e) => setError(e.message));
  }, []);

  useEffect(load, [load]);

  const firstName = user.name.split(' ')[0];

  return (
    <div className="stack-lg">
      <div className="page-head">
        <div>
          <h1>Hello, {firstName}</h1>
          <p className="muted">Your tokens and visits, all in one place.</p>
        </div>
        <Link to="/book" className="btn btn--primary">
          <Icon name="plus" size={18} /> Book a visit
        </Link>
      </div>

      {error && <ErrorNote onRetry={load}>{error}</ErrorNote>}
      {!data && !error && <Skeleton height={180} />}

      {data && (
        <>
          <section aria-labelledby="upcoming-title" className="stack">
            <h2 id="upcoming-title" className="section-title">
              Upcoming
            </h2>
            {data.upcoming.length === 0 ? (
              <div className="empty">
                <p>You have no upcoming visits.</p>
                <Link to="/book" className="btn btn--primary">
                  Book a visit
                </Link>
              </div>
            ) : (
              <ul className="ticket-list">
                {data.upcoming.map((a) => (
                  <li key={a.id}>
                    <Link to={`/track/${a.id}`} className="ticket">
                      <span className="ticket__token">
                        <span className="ticket__hash" aria-hidden="true">#</span>
                        {a.token}
                      </span>
                      <span className="ticket__body">
                        <span className="ticket__doctor">{a.doctorName}</span>
                        <span className="muted">
                          {a.specialization}, {a.room}
                        </span>
                      </span>
                      <span className="ticket__when">
                        <strong>{formatDay(a.date)}</strong>
                        {a.date === data.today ? (
                          <span className="ticket__track">
                            Track live <Icon name="chevron" size={16} />
                          </span>
                        ) : (
                          <StatusBadge status={a.status} />
                        )}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {data.past.length > 0 && (
            <section aria-labelledby="past-title" className="stack">
              <h2 id="past-title" className="section-title">
                Past visits
              </h2>
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th scope="col">Date</th>
                      <th scope="col">Doctor</th>
                      <th scope="col">Token</th>
                      <th scope="col">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.past.map((a) => (
                      <tr key={a.id}>
                        <td>{formatDay(a.date)}</td>
                        <td>
                          {a.doctorName}
                          <span className="muted table__sub">{a.specialization}</span>
                        </td>
                        <td className="num">#{a.token}</td>
                        <td>
                          <StatusBadge status={a.status} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </>
      )}
    </div>
  );
}
