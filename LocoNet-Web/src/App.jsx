import { Navigate, NavLink, Route, Routes, useLocation } from 'react-router-dom';
import { Building2, Inbox, LogOut, MapPin, Megaphone, Radio, Shuffle, Store, User } from 'lucide-react';
import { useAuth } from './context/AuthContext.jsx';
import { CallProvider } from './context/CallContext.jsx';
import ThemeToggle from './components/ThemeToggle.jsx';
import GetAppButton from './components/GetAppButton.jsx';
import LoginPage from './pages/LoginPage.jsx';
import SignupPage from './pages/SignupPage.jsx';
import MapPage from './pages/MapPage.jsx';
import ShoutsPage from './pages/ShoutsPage.jsx';
import ExplorePage from './pages/ExplorePage.jsx';
import InboxPage from './pages/InboxPage.jsx';
import ChatPage from './pages/ChatPage.jsx';
import RoomsPage from './pages/RoomsPage.jsx';
import ProfilePage from './pages/ProfilePage.jsx';
import RandomMatchPage from './pages/RandomMatchPage.jsx';
import AiAssistantWidget from './components/AiAssistantWidget.jsx';


function ProtectedRoute({ children }) {
  const { isAuthenticated } = useAuth();
  const location = useLocation();
  if (!isAuthenticated) {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }
  return children;
}

function PublicOnlyRoute({ children }) {
  const { isAuthenticated } = useAuth();
  return isAuthenticated ? <Navigate to="/map" replace /> : children;
}

const linkCls = ({ isActive }) =>
  'flex items-center gap-2 rounded-lg px-2 py-2 text-sm font-medium transition sm:px-3 ' +
  (isActive ? 'bg-indigo-600/20 text-indigo-300' : 'text-slate-400 hover:bg-slate-800 hover:text-slate-100');

const NAV = [
  { to: '/map', label: 'Map', icon: MapPin },
  { to: '/shouts', label: 'Shouts', icon: Megaphone },
  { to: '/explore', label: 'Explore', icon: Store },
  { to: '/random', label: 'Random', icon: Shuffle },
  { to: '/inbox', label: 'Inbox', icon: Inbox },
  { to: '/rooms', label: 'Rooms', icon: Building2 },
  { to: '/profile', label: 'Profile', icon: User },
];

function Navbar() {
  const { logout } = useAuth();
  return (
    <header className="sticky top-0 z-[2000] h-14 border-b border-slate-800 bg-slate-950/90 backdrop-blur">
      <div className="mx-auto flex h-full max-w-6xl items-center justify-between gap-1 px-2 sm:px-4">
        <NavLink to="/map" className="flex items-center gap-2 px-1 font-bold tracking-tight text-slate-100">
          <Radio className="h-5 w-5 text-indigo-400" />
          <span className="hidden lg:inline">LocoNet</span>
        </NavLink>

        <nav className="flex items-center gap-0.5 sm:gap-1">
          {NAV.map(({ to, label, icon: Icon }) => (
            <NavLink key={to} to={to} className={linkCls} aria-label={label}>
              <Icon className="h-4 w-4" />
              <span className="hidden md:inline">{label}</span>
            </NavLink>
          ))}
        </nav>

        <div className="flex items-center gap-1">
          {/* On phones the APK button lives on the Profile page instead */}
          <GetAppButton className="hidden lg:inline-flex" />
          <ThemeToggle />
          <button
            onClick={logout}
            className="flex items-center gap-2 rounded-lg p-2 text-sm text-slate-400 transition hover:bg-slate-800 hover:text-red-300"
            title="Log out"
            aria-label="Log out"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </div>
    </header>
  );
}

export default function App() {
  const { isAuthenticated } = useAuth();

  const shell = (
    <div className="flex min-h-screen flex-col bg-slate-950 text-slate-100">
      {isAuthenticated ? <Navbar /> : <ThemeToggle className="fixed right-3 top-3 z-50" />}
      <main className="flex-1">
        <Routes>
          <Route path="/login" element={<PublicOnlyRoute><LoginPage /></PublicOnlyRoute>} />
          <Route path="/signup" element={<PublicOnlyRoute><SignupPage /></PublicOnlyRoute>} />

          <Route path="/map" element={<ProtectedRoute><MapPage /></ProtectedRoute>} />
          <Route path="/shouts" element={<ProtectedRoute><ShoutsPage /></ProtectedRoute>} />
          <Route path="/explore" element={<ProtectedRoute><ExplorePage /></ProtectedRoute>} />
          <Route path="/random" element={<ProtectedRoute><RandomMatchPage /></ProtectedRoute>} />
          <Route path="/inbox" element={<ProtectedRoute><InboxPage /></ProtectedRoute>} />
          <Route path="/chat/:userId" element={<ProtectedRoute><ChatPage /></ProtectedRoute>} />
          <Route path="/rooms" element={<ProtectedRoute><RoomsPage /></ProtectedRoute>} />
          <Route path="/profile" element={<ProtectedRoute><ProfilePage /></ProtectedRoute>} />

          <Route path="*" element={<Navigate to={isAuthenticated ? '/map' : '/login'} replace />} />
        </Routes>
      </main>
      {isAuthenticated && <AiAssistantWidget/>}

    </div>
  );

  // CallProvider keeps the signaling socket open and renders the call overlay on every page
  return isAuthenticated ? <CallProvider>{shell}</CallProvider> : shell;
}