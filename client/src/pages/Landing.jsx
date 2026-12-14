import { useEffect, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { Logo } from '../components/Logo';
import QueueLane from '../components/QueueLane';
import { ThemeToggle } from '../components/AppShell';
import { useAuth, homeFor } from '../context/AuthContext';
import { formatWait } from '../utils/format';

// A self-running preview of the live tracker: the line moves every couple of seconds.
function useDemoQueue() {
  const reduced = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const [ahead, setAhead] = useState(reduced ? 3 : 5);

  useEffect(() => {
    if (reduced) return;
    const id = setInterval(() => setAhead((a) => (a <= -1 ? 5 : a - 1)), 2200);
    return () => clearInterval(id);
  }, [reduced]);

  const turn = ahead < 0;
  return { ahead: Math.max(ahead, 0), turn, nowServing: 14 - Math.max(ahead, 0) - 1 + (turn ? 1 : 0) };
}

const steps = [
  { title: 'Book from your phone', body: 'Pick a doctor and a day. You see how busy each doctor is before you choose.' },
  { title: 'Get your token instantly', body: 'Your number is issued the moment you book. No paper slips, no counter.' },
  { title: 'Watch the line move', body: 'Your place and wait time update live as the doctor sees each patient.' },
  { title: 'Walk in on time', body: "We text and email you when you're nearly up, and again when it's your turn." },
];

export default function Landing() {
  const { user } = useAuth();
  const demo = useDemoQueue();
  if (user) return <Navigate to={homeFor(user.role)} replace />;

  const eta = demo.ahead * 8 + 3;

  return (
    <div className="landing">
      <header className="landing__bar">
        <Logo size={28} />
        <nav className="landing__nav" aria-label="Account">
          <ThemeToggle />
          <Link to="/login" className="btn btn--quiet">
            Log in
          </Link>
          <Link to="/register" className="btn btn--primary">
            Create account
          </Link>
        </nav>
      </header>

      <main id="main">
        <section className="hero">
          <div className="hero__copy">
            <h1 className="hero__title">Wait at home, not in the waiting room.</h1>
            <p className="hero__lede">
              Book a doctor, get your token, and watch the line move in real time. We'll tell you when to walk in.
            </p>
            <div className="hero__actions">
              <Link to="/register" className="btn btn--primary btn--lg">
                Book an appointment
              </Link>
              <Link to="/login" className="btn btn--ghost btn--lg">
                Doctor or staff login
              </Link>
            </div>
          </div>

          <div className="hero__demo" aria-label="Preview of the live queue tracker">
            <div className="demo-card">
              <div className="demo-card__head">
                <div>
                  <p className="demo-card__doctor">Dr. Ananya Rao</p>
                  <p className="muted">General Physician, Room 101</p>
                </div>
                <span className="live">
                  <span className="live__dot" aria-hidden="true" />
                  Live
                </span>
              </div>
              <p className="demo-card__status" aria-live="off">
                {demo.turn ? "It's your turn" : demo.ahead === 0 ? "You're next" : `${demo.ahead} people ahead of you`}
              </p>
              <p className="demo-card__eta">{demo.turn ? 'Please go to Room 101' : `About ${formatWait(eta)} to go`}</p>
              <QueueLane
                ahead={demo.ahead}
                nowServing={demo.nowServing}
                room="Room 101"
                yourToken={14}
                state={demo.turn ? 'turn' : 'waiting'}
              />
            </div>
          </div>
        </section>

        <section className="how" aria-labelledby="how-title">
          <h2 id="how-title" className="section-title">
            How a visit works
          </h2>
          <ol className="how__steps">
            {steps.map((s, i) => (
              <li key={s.title} className="how__step">
                <span className="how__num" aria-hidden="true">
                  {i + 1}
                </span>
                <h3>{s.title}</h3>
                <p>{s.body}</p>
              </li>
            ))}
          </ol>
        </section>

        <section className="clinics" aria-labelledby="clinics-title">
          <div className="clinics__copy">
            <h2 id="clinics-title" className="section-title">
              For clinics, a calmer front desk
            </h2>
            <p>
              Doctors call the next patient with one tap. Admins see every queue, wait time and no-show across the clinic as it
              happens. Wait estimates learn each doctor's real pace instead of guessing.
            </p>
          </div>
          <dl className="clinics__facts">
            <div>
              <dt>One tap</dt>
              <dd>to call the next token</dd>
            </div>
            <div>
              <dt>Live</dt>
              <dd>positions on every patient's phone</dd>
            </div>
            <div>
              <dt>SMS + email</dt>
              <dd>alerts before each turn</dd>
            </div>
          </dl>
        </section>
      </main>

      <footer className="landing__foot">
        <Logo size={20} />
        <p className="muted">Built with React, Node.js, Express, MySQL and Socket.IO.</p>
      </footer>
    </div>
  );
}
