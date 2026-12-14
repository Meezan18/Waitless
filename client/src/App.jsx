import { Link, Route, Routes } from 'react-router-dom';
import AppShell from './components/AppShell';
import ProtectedRoute from './components/ProtectedRoute';
import { Logo } from './components/Logo';
import Landing from './pages/Landing';
import { Login, Register } from './pages/AuthPages';
import PatientHome from './pages/PatientHome';
import Book from './pages/Book';
import Track from './pages/Track';
import DoctorDashboard from './pages/DoctorDashboard';
import AdminDashboard from './pages/AdminDashboard';
import { useTheme } from './hooks/useTheme';

function NotFound() {
  return (
    <div className="not-found">
      <Logo size={28} />
      <h1>This page isn't in the queue</h1>
      <p className="muted">The link may be old, or the page was moved.</p>
      <Link className="btn btn--primary" to="/">
        Go to the home page
      </Link>
    </div>
  );
}

export default function App() {
  useTheme(); // applies the saved theme before anything renders

  return (
    <Routes>
      <Route path="/" element={<Landing />} />
      <Route path="/login" element={<Login />} />
      <Route path="/register" element={<Register />} />

      <Route element={<ProtectedRoute />}>
        <Route element={<AppShell />}>
          <Route element={<ProtectedRoute roles={['patient']} />}>
            <Route path="/app" element={<PatientHome />} />
            <Route path="/book" element={<Book />} />
          </Route>
          <Route element={<ProtectedRoute roles={['patient', 'admin']} />}>
            <Route path="/track/:id" element={<Track />} />
          </Route>
          <Route element={<ProtectedRoute roles={['doctor']} />}>
            <Route path="/doctor" element={<DoctorDashboard />} />
          </Route>
          <Route element={<ProtectedRoute roles={['admin']} />}>
            <Route path="/admin" element={<AdminDashboard />} />
          </Route>
        </Route>
      </Route>

      <Route path="*" element={<NotFound />} />
    </Routes>
  );
}
