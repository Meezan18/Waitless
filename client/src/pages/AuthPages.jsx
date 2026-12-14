import { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { Logo, Mark } from '../components/Logo';
import { Field } from '../components/ui';
import { useAuth, homeFor } from '../context/AuthContext';

const DEMO = [
  { label: 'Patient', email: 'patient@waitless.app' },
  { label: 'Doctor', email: 'ananya@waitless.app' },
  { label: 'Admin', email: 'admin@waitless.app' },
];

function AuthLayout({ title, subtitle, children }) {
  return (
    <div className="auth">
      <aside className="auth__brand" aria-hidden="true">
        <Link to="/" tabIndex={-1}>
          <Logo size={28} tone="dark" />
        </Link>
        <div className="auth__mark">
          <Mark size={280} tone="dark" />
        </div>
        <p className="auth__quote">The line moves. You don't have to stand in it.</p>
      </aside>
      <main id="main" className="auth__panel">
        <div className="auth__mobile-logo">
          <Link to="/" aria-label="Waitless home">
            <Logo size={26} />
          </Link>
        </div>
        <div className="auth__form">
          <h1>{title}</h1>
          <p className="muted">{subtitle}</p>
          {children}
        </div>
      </main>
    </div>
  );
}

export function Login() {
  const { user, login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [form, setForm] = useState({ email: '', password: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  if (user) return <Navigate to={homeFor(user.role)} replace />;

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const u = await login(form.email, form.password);
      navigate(location.state?.from || homeFor(u.role), { replace: true });
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthLayout title="Log in" subtitle="Patients, doctors and clinic staff all sign in here.">
      <form onSubmit={submit} noValidate>
        <Field
          label="Email"
          name="email"
          type="email"
          autoComplete="email"
          value={form.email}
          onChange={(e) => setForm({ ...form, email: e.target.value })}
          required
        />
        <Field
          label="Password"
          name="password"
          type="password"
          autoComplete="current-password"
          value={form.password}
          onChange={(e) => setForm({ ...form, password: e.target.value })}
          required
        />
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <button className="btn btn--primary btn--lg btn--block" disabled={busy}>
          {busy ? 'Logging in…' : 'Log in'}
        </button>
      </form>

      <div className="demo-logins">
        <p className="muted">Try a demo account (password: password123)</p>
        <div className="demo-logins__row">
          {DEMO.map((d) => (
            <button
              key={d.email}
              type="button"
              className="chip"
              onClick={() => setForm({ email: d.email, password: 'password123' })}
            >
              {d.label}
            </button>
          ))}
        </div>
      </div>

      <p className="auth__switch">
        New here? <Link to="/register">Create a patient account</Link>
      </p>
    </AuthLayout>
  );
}

export function Register() {
  const { user, register } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({ name: '', email: '', phone: '', password: '' });
  const [errors, setErrors] = useState({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  if (user) return <Navigate to={homeFor(user.role)} replace />;

  const set = (key) => (e) => setForm({ ...form, [key]: e.target.value });

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    setErrors({});
    try {
      await register(form);
      navigate('/book', { replace: true });
    } catch (err) {
      if (err.details) setErrors(Object.fromEntries(err.details.map((d) => [d.field, d.message])));
      else setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthLayout title="Create your account" subtitle="Book visits and track your place in line.">
      <form onSubmit={submit} noValidate>
        <Field label="Full name" name="name" autoComplete="name" value={form.name} onChange={set('name')} error={errors.name} required />
        <Field label="Email" name="email" type="email" autoComplete="email" value={form.email} onChange={set('email')} error={errors.email} required />
        <Field
          label="Mobile number"
          name="phone"
          type="tel"
          autoComplete="tel"
          placeholder="+91 98765 43210"
          hint="For a text when it's nearly your turn. Optional."
          value={form.phone}
          onChange={(e) => setForm({ ...form, phone: e.target.value.replace(/[\s-]/g, '') })}
          error={errors.phone}
        />
        <Field
          label="Password"
          name="password"
          type="password"
          autoComplete="new-password"
          hint="At least 8 characters."
          value={form.password}
          onChange={set('password')}
          error={errors.password}
          required
        />
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <button className="btn btn--primary btn--lg btn--block" disabled={busy}>
          {busy ? 'Creating account…' : 'Create account'}
        </button>
      </form>
      <p className="auth__switch">
        Already have an account? <Link to="/login">Log in</Link>
      </p>
    </AuthLayout>
  );
}
