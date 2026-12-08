import React, { lazy, Suspense } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { useAuth } from './context/AuthContext';
import { Layout } from './components/layout/Layout';
import { BrandMark } from './components/common/BrandMark';

const HomePage = lazy(() => import('./pages/HomePage').then((m) => ({ default: m.HomePage })));
const ExplorePage = lazy(() => import('./pages/ExplorePage').then((m) => ({ default: m.ExplorePage })));
const ReelsPage = lazy(() => import('./pages/ReelsPage').then((m) => ({ default: m.ReelsPage })));
const SharedPostPage = lazy(() => import('./pages/SharedPostPage').then((m) => ({ default: m.SharedPostPage })));
const MessagesPage = lazy(() => import('./pages/MessagesPage').then((m) => ({ default: m.MessagesPage })));
const NotificationsPage = lazy(() => import('./pages/NotificationsPage').then((m) => ({ default: m.NotificationsPage })));
const ProfilePage = lazy(() => import('./pages/ProfilePage').then((m) => ({ default: m.ProfilePage })));
const SettingsPage = lazy(() => import('./pages/SettingsPage').then((m) => ({ default: m.SettingsPage })));
const AdminPage = lazy(() => import('./pages/AdminPage').then((m) => ({ default: m.AdminPage })));
const LoginPage = lazy(() => import('./pages/LoginPage').then((m) => ({ default: m.LoginPage })));
const RegisterPage = lazy(() => import('./pages/RegisterPage').then((m) => ({ default: m.RegisterPage })));

/** Shown only when there is NO cached user and the backend is cold-starting */
const WakingScreen: React.FC<{ waking: boolean }> = ({ waking }) => (
  <div className="min-h-screen bg-[#0b0f19] flex flex-col items-center justify-center text-white gap-6">
    {/* Logo */}
    <div className="flex items-center gap-3">
      <BrandMark className="h-12 w-12" />
      <div>
        <h1 className="text-2xl font-black tracking-tight">SocialSphere</h1>
        <p className="text-xs text-slate-400">PLATFORM V1.0</p>
      </div>
    </div>

    {/* Status */}
    <div className="flex flex-col items-center gap-3">
      <div className="flex items-center gap-2">
        <div className="flex gap-1">
          {[0, 1, 2].map((i) => (
            <div
              key={i}
              className="w-2 h-2 rounded-full bg-violet-500 animate-bounce"
              style={{ animationDelay: `${i * 0.15}s` }}
            />
          ))}
        </div>
        <span className="text-sm text-slate-300">
          {waking ? 'Waking up server, please wait…' : 'Connecting…'}
        </span>
      </div>
      {waking && (
        <p className="text-xs text-slate-500 max-w-xs text-center">
          The server is starting up. This takes about 10–15 seconds on first load. Thank you for your patience!
        </p>
      )}
    </div>
  </div>
);

const ProtectedRoute: React.FC<{ children: React.ReactElement }> = ({ children }) => {
  const { isAuthenticated, isLoading, serverWaking } = useAuth();

  if (isLoading) {
    return <WakingScreen waking={serverWaking} />;
  }

  return isAuthenticated ? children : <Navigate to="/login" replace />;
};

const AdminRoute: React.FC<{ children: React.ReactElement }> = ({ children }) => {
  const { user, isAuthenticated, isLoading } = useAuth();

  if (isLoading) return null;
  if (!isAuthenticated) return <Navigate to="/admin/login" replace />;

  const hasAccess = user?.role === 'admin' || user?.role === 'moderator';
  return hasAccess ? children : <Navigate to="/" replace />;
};

export const App: React.FC = () => {
  return (
    <BrowserRouter>
      <Suspense fallback={<WakingScreen waking={false} />}>
      <Routes>
        {/* Public Auth Routes */}
        <Route path="/login" element={<LoginPage />} />
        <Route path="/admin/login" element={<LoginPage adminOnly />} />
        <Route path="/register" element={<RegisterPage />} />

        {/* Protected App Routes inside Master Layout */}
        <Route
          path="/"
          element={
            <ProtectedRoute>
              <Layout />
            </ProtectedRoute>
          }
        >
          <Route index element={<HomePage />} />
          <Route path="explore" element={<ExplorePage />} />
          <Route path="reels" element={<ReelsPage />} />
          <Route path="posts/:postId" element={<SharedPostPage />} />
          <Route path="messages" element={<MessagesPage />} />
          <Route path="notifications" element={<NotificationsPage />} />
          <Route path="profile/:username" element={<ProfilePage />} />
          <Route path="settings" element={<SettingsPage />} />
          <Route
            path="admin"
            element={
              <AdminRoute>
                <AdminPage />
              </AdminRoute>
            }
          />
        </Route>

        {/* Fallback */}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      </Suspense>
    </BrowserRouter>
  );
};
