import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useAuth, homeFor } from '../context/AuthContext';
import { useTheme } from '../hooks/useTheme';
import { Logo } from './Logo';
import Icon from './Icon';

const NAV = {
  patient: [
    { to: '/app', label: 'My visits', end: true },
    { to: '/book', label: 'Book' },
  ],
  doctor: [{ to: '/doctor', label: 'My queue' }],
  admin: [{ to: '/admin', label: 'Clinic overview' }],
};

export function ThemeToggle() {
  const [theme, toggle] = useTheme();
  return (
    <button className="icon-btn" onClick={toggle} aria-label={theme === 'dark' ? 'Use light theme' : 'Use dark theme'}>
      <Icon name={theme === 'dark' ? 'sun' : 'moon'} />
    </button>
  );
}

export default function AppShell() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  return (
    <div className="shell">
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <header className="topbar">
        <div className="topbar__inner">
          <Link to={homeFor(user.role)} className="topbar__brand" aria-label="Waitless home">
            <Logo size={26} />
          </Link>
          <nav className="topbar__nav" aria-label="Main">
            {NAV[user.role].map((item) => (
              <NavLink key={item.to} to={item.to} end={item.end} className="topbar__link">
                {item.label}
              </NavLink>
            ))}
          </nav>
          <div className="topbar__end">
            <ThemeToggle />
            <span className="topbar__user">
              <span className="avatar" aria-hidden="true">
                {user.name.split(' ').map((p) => p[0]).slice(0, 2).join('')}
              </span>
              <span className="topbar__name">{user.name}</span>
            </span>
            <button
              className="icon-btn"
              aria-label="Log out"
              onClick={() => {
                logout();
                navigate('/');
              }}
            >
              <Icon name="logout" />
            </button>
          </div>
        </div>
      </header>
      <main id="main" className="page">
        <Outlet />
      </main>
    </div>
  );
}
