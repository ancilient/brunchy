import { lazy } from 'react'
import { createBrowserRouter, Navigate, RouterProvider } from 'react-router'
import { useAuth } from './auth/AuthContext'
import Layout from './components/Layout'
import type { Section } from './lib/types'
import SignIn from './pages/SignIn'

// One chunk per page keeps the first load small (charts and tables load on demand).
const Ads = lazy(() => import('./pages/Ads'))
const Audit = lazy(() => import('./pages/Audit'))
const Bills = lazy(() => import('./pages/Bills'))
const Canteens = lazy(() => import('./pages/Canteens'))
const Festivals = lazy(() => import('./pages/Festivals'))
const Menu = lazy(() => import('./pages/Menu'))
const Notifications = lazy(() => import('./pages/Notifications'))
const Overview = lazy(() => import('./pages/Overview'))
const Payments = lazy(() => import('./pages/Payments'))
const People = lazy(() => import('./pages/People'))
const Reports = lazy(() => import('./pages/Reports'))
const Settings = lazy(() => import('./pages/Settings'))
const Settlements = lazy(() => import('./pages/Settlements'))
const Support = lazy(() => import('./pages/Support'))
const System = lazy(() => import('./pages/System'))
const Team = lazy(() => import('./pages/Team'))

/** Route guard: the section must be at least viewable for this account. */
function Need({ section, children }: { section: Section | Section[]; children: React.ReactNode }) {
  const { can } = useAuth()
  const ok = (Array.isArray(section) ? section : [section]).some((s) => can(s))
  return ok ? children : <Navigate to="/" replace />
}

const router = createBrowserRouter([
  { path: '/signin', element: <SignIn /> },
  {
    element: <Layout />,
    children: [
      { index: true, element: <Overview /> },
      { path: 'bills', element: <Need section="orders"><Bills /></Need> },
      { path: 'payments', element: <Need section="payments"><Payments /></Need> },
      { path: 'settlements', element: <Need section="payments"><Settlements /></Need> },
      { path: 'reports', element: <Need section={['payments', 'orders']}><Reports /></Need> },
      { path: 'canteens', element: <Need section="content"><Canteens /></Need> },
      { path: 'menu', element: <Need section="content"><Menu /></Need> },
      { path: 'ads', element: <Need section="ads"><Ads /></Need> },
      { path: 'notifications', element: <Need section="content"><Notifications /></Need> },
      { path: 'people', element: <Need section={['users', 'vendors']}><People /></Need> },
      { path: 'support', element: <Need section="users"><Support /></Need> },
      { path: 'team', element: <Need section="settings"><Team /></Need> },
      { path: 'settings', element: <Need section="settings"><Settings /></Need> },
      { path: 'festivals', element: <Need section="settings"><Festivals /></Need> },
      { path: 'system', element: <Need section="settings"><System /></Need> },
      { path: 'audit', element: <Audit /> },
      { path: '*', element: <Navigate to="/" replace /> },
    ],
  },
])

export default function App() {
  return <RouterProvider router={router} />
}
