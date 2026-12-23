import { useEffect, useState } from 'react';
import { Navigate, NavLink, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { AlertTriangle, Building2, Inbox, LogOut, MapPin, Megaphone, Radio, Shuffle, Store, User, X } from 'lucide-react';
import { useAuth } from './context/AuthContext.jsx';
import { CallProvider } from './context/CallContext.jsx';
import { subscribe, useStompClient } from './hooks/useStompClient.js';
import ThemeToggle from './components/ThemeToggle.jsx';
import GetAppButton from './components/GetAppButton.jsx';
import SosModal from './components/SosModal.jsx';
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

function Navbar({ onOpenSos, hasActiveSos }) {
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
          <button
            type="button"
            onClick={onOpenSos}
            className={
              'flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition ' +
              (hasActiveSos
                ? 'animate-pulse border-red-400 bg-red-600 text-white'
                : 'border-red-500/40 bg-red-500/15 text-red-300 hover:bg-red-600 hover:text-white')
            }
          >
            <AlertTriangle className="h-3.5 w-3.5" />
            <span>SOS</span>
          </button>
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

function RealtimeSosBridge({ onIncomingAlert }) {
  useStompClient();

  useEffect(() => {
    const onAlert = (payload) => {
      if (payload && typeof payload === 'object' && payload.id) {
        onIncomingAlert(payload);
      }
    };
    const unsubTopic = subscribe('/topic/sos', onAlert);
    const unsubQueue = subscribe('/user/queue/sos', onAlert);
    return () => {
      unsubTopic();
      unsubQueue();
    };
  }, [onIncomingAlert]);

  return null;
}

export default function App() {
  const { isAuthenticated, user } = useAuth();
  const navigate = useNavigate();
  const [sosModalOpen, setSosModalOpen] = useState(false);
  const [myActiveSos, setMyActiveSos] = useState(null);
  const [alertBanner, setAlertBanner] = useState(null);

  const handleIncomingSos = (payload) => {
    if (payload.status === 'RESOLVED') {
      if (alertBanner?.id === payload.id) setAlertBanner(null);
      if (myActiveSos?.id === payload.id) setMyActiveSos(null);
      return;
    }
    if (user?.id && payload.senderId === user.id) {
      setMyActiveSos(payload);
      return;
    }
    setAlertBanner(payload);
  };

  const shell = (
    <div className="flex min-h-screen flex-col bg-slate-950 text-slate-100">
      {isAuthenticated ? (
        <>
          <RealtimeSosBridge onIncomingAlert={handleIncomingSos} />
          <Navbar onOpenSos={() => setSosModalOpen(true)} hasActiveSos={myActiveSos?.status === 'ACTIVE'} />
          {alertBanner && (
            <div className="sticky top-14 z-[1900] flex items-center justify-between gap-3 border-b border-red-500/40 bg-red-950/95 px-4 py-2.5 text-xs text-red-100 backdrop-blur">
              <div className="flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 shrink-0 text-red-400" />
                <span>
                  <strong>{alertBanner.category} SOS</strong> from <strong>{alertBanner.senderName}</strong>
                  {alertBanner.note ? ` — ${alertBanner.note}` : ''}
                </span>
              </div>
              <div className="flex items-center gap-2">
                {alertBanner.senderId && (
                  <button
                    type="button"
                    onClick={() => navigate(`/chat/${alertBanner.senderId}`, { state: { name: alertBanner.senderName } })}
                    className="rounded-md bg-red-600 px-2.5 py-1 font-semibold text-white hover:bg-red-500"
                  >
                    Help / Chat
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setAlertBanner(null)}
                  className="rounded p-1 text-red-300 hover:bg-red-900/60"
                  aria-label="Dismiss SOS alert"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          )}
        </>
      ) : (
        <ThemeToggle className="fixed right-3 top-3 z-50" />
      )}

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

      {isAuthenticated && (
        <>
          <SosModal
            open={sosModalOpen}
            onClose={() => setSosModalOpen(false)}
            activeSos={myActiveSos}
            onSosTriggered={(evt) => setMyActiveSos(evt)}
            onSosResolved={() => setMyActiveSos(null)}
          />
          <AiAssistantWidget />
        </>
      )}
    </div>
  );

  return isAuthenticated ? <CallProvider>{shell}</CallProvider> : shell;
}