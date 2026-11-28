import { lazy, Suspense } from 'react';
import { createBrowserRouter, Navigate, Outlet, type RouteObject } from 'react-router-dom';
import { GuestRoute, ProtectedRoute } from '@/components/auth/RouteGuards';
import { PageSpinner } from '@/components/ui';
import { AppLayout } from '@/layouts/AppLayout';
import { AuthLayout } from '@/layouts/AuthLayout';
import { PublicLayout } from '@/layouts/PublicLayout';

/** Pages are code-split; each one is a default export. */
const LandingPage = lazy(() => import('@/pages/LandingPage'));
const LoginPage = lazy(() => import('@/pages/auth/LoginPage'));
const RegisterPage = lazy(() => import('@/pages/auth/RegisterPage'));
const ForgotPasswordPage = lazy(() => import('@/pages/auth/ForgotPasswordPage'));
const HomePage = lazy(() => import('@/pages/app/HomePage'));
const NetworkPage = lazy(() => import('@/pages/app/NetworkPage'));
const MessagesPage = lazy(() => import('@/pages/app/MessagesPage'));
const StoryCreatePage = lazy(() => import('@/pages/app/StoryCreatePage'));
const StoryViewerPage = lazy(() => import('@/pages/app/StoryViewerPage'));
const NotificationsPage = lazy(() => import('@/pages/app/NotificationsPage'));
const SearchPage = lazy(() => import('@/pages/app/SearchPage'));
const SettingsPage = lazy(() => import('@/pages/app/SettingsPage'));
const PostPage = lazy(() => import('@/pages/app/PostPage'));
const ProfilePage = lazy(() => import('@/pages/app/ProfilePage'));
const MyProfileRedirect = lazy(() => import('@/pages/app/MyProfileRedirect'));
const StyleguidePage = lazy(() => import('@/pages/StyleguidePage'));
const NotFoundPage = lazy(() => import('@/pages/NotFoundPage'));

/** Root route: one Suspense boundary so every lazy page shows the same loading state. */
function RootBoundary() {
  return (
    <Suspense fallback={<PageSpinner />}>
      <Outlet />
    </Suspense>
  );
}

/*
 * Route map follows docs/ARCHITECTURE.md section 6. Planned routes not listed here
 * (/reset-password/:token, ...) are added with their features.
 * Routes under <AppLayout> require a signed-in user (ProtectedRoute); sign-in and register are guest-only.
 */
const routes: RouteObject[] = [
  {
    element: <RootBoundary />,
    children: [
      {
        element: <PublicLayout />,
        children: [{ index: true, element: <LandingPage /> }],
      },
      {
        element: <GuestRoute />,
        children: [
          {
            element: <AuthLayout />,
            children: [
              { path: 'login', element: <LoginPage /> },
              { path: 'register', element: <RegisterPage /> },
              { path: 'forgot-password', element: <ForgotPasswordPage /> },
            ],
          },
        ],
      },
      {
        element: <ProtectedRoute />,
        children: [
          {
            element: <AppLayout />,
            children: [
              { path: 'home', element: <HomePage /> },
              { path: 'profile', element: <MyProfileRedirect /> },
              { path: 'in/:username', element: <ProfilePage section="about" /> },
              { path: 'in/:username/posts', element: <ProfilePage section="posts" /> },
              { path: 'in/:username/followers', element: <ProfilePage section="followers" /> },
              { path: 'in/:username/following', element: <ProfilePage section="following" /> },
              { path: 'network', element: <NetworkPage /> },
              { path: 'messages', element: <MessagesPage /> },
              { path: 'messages/:conversationId', element: <MessagesPage /> },
              { path: 'stories/new', element: <StoryCreatePage /> },
              { path: 'stories/:username', element: <StoryViewerPage /> },
              { path: 'notifications', element: <NotificationsPage /> },
              { path: 'posts/:id', element: <PostPage /> },
              { path: 'search', element: <SearchPage /> },
              { path: 'settings', element: <Navigate to="/settings/profile" replace /> },
              { path: 'settings/profile', element: <SettingsPage /> },
            ],
          },
        ],
      },
      { path: 'styleguide', element: <StyleguidePage /> },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
];

export const router = createBrowserRouter(routes);
