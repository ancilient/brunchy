import {
  BarChart3, Bell, ClipboardList, CreditCard, History, Landmark, LayoutDashboard, LifeBuoy, LogOut, Megaphone, Moon, PartyPopper, Server,
  Settings, ShieldCheck, Store, Sun, Users, UtensilsCrossed,
} from 'lucide-react'
import { Suspense, useEffect, useState } from 'react'
import { Navigate, NavLink, Outlet } from 'react-router'
import { useAuth } from '../auth/AuthContext'
import type { Section } from '../lib/types'

interface NavItem { to: string; label: string; icon: typeof Users; section?: Section; adminOnly?: boolean }

/** Grouped navigation. An item shows only when the account may view its section (PDF 1). */
const NAV: { group: string; items: NavItem[] }[] = [
  { group: 'Operations', items: [
    { to: '/', label: 'Overview', icon: LayoutDashboard },
    { to: '/bills', label: 'Orders & bills', icon: ClipboardList, section: 'orders' },
  ] },
  { group: 'Money', items: [
    { to: '/payments', label: 'Payments & refunds', icon: CreditCard, section: 'payments' },
    { to: '/settlements', label: 'Vendor settlements', icon: Landmark, section: 'payments' },
    { to: '/reports', label: 'Reports & analytics', icon: BarChart3, section: 'payments' },
  ] },
  { group: 'Content', items: [
    { to: '/canteens', label: 'Canteens & stalls', icon: Store, section: 'content' },
    { to: '/menu', label: 'Menu & approvals', icon: UtensilsCrossed, section: 'content' },
    { to: '/ads', label: 'Ad slots', icon: Megaphone, section: 'ads' },
    { to: '/notifications', label: 'Notifications', icon: Bell, section: 'content' },
  ] },
  { group: 'People', items: [
    { to: '/people', label: 'Users & vendors', icon: Users },
    { to: '/support', label: 'Support & reviews', icon: LifeBuoy, section: 'users' },
  ] },
  { group: 'Admin', items: [
    { to: '/team', label: 'Team & access', icon: ShieldCheck, section: 'settings' },
    { to: '/settings', label: 'Fees & app settings', icon: Settings, section: 'settings' },
    { to: '/festivals', label: 'Festival themes', icon: PartyPopper, section: 'settings' },
    { to: '/system', label: 'System & security', icon: Server, section: 'settings' },
    { to: '/audit', label: 'Audit log', icon: History },
  ] },
]

function useTheme() {
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    try {
      const saved = localStorage.getItem('theme')
      if (saved === 'light' || saved === 'dark') return saved
    } catch { /* storage blocked */ }
    return matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
  })
  useEffect(() => {
    document.documentElement.dataset.theme = theme
    try { localStorage.setItem('theme', theme) } catch { /* storage blocked */ }
  }, [theme])
  return [theme, () => setTheme(theme === 'dark' ? 'light' : 'dark')] as const
}

export default function Layout() {
  const { user, loading, signOut, can } = useAuth()
  const [theme, toggleTheme] = useTheme()

  if (loading) return <div className="grid min-h-screen place-items-center text-[var(--muted)]">Loading…</div>
  if (!user) return <Navigate to="/signin" replace />

  // People page: students need "users", vendors need "vendors".
  // Reports: the cancellations report (PDF 3) is also open to accounts with orders access.
  const visible = (n: NavItem) => (n.to === '/people' ? can('users') || can('vendors') : n.to === '/reports' ? can('payments') || can('orders') : !n.section || can(n.section))

  return (
    <div className="flex min-h-screen bg-[var(--bg)]">
      <aside className="sticky top-0 flex h-screen w-60 shrink-0 flex-col border-r border-[var(--border)] bg-[var(--surface)]">
        <div className="px-5 py-4 text-lg font-semibold">Brunchy Admin</div>
        <nav className="flex-1 space-y-3 overflow-y-auto px-2 pb-3">
          {NAV.map((g) => {
            const items = g.items.filter(visible)
            if (!items.length) return null
            return (
              <div key={g.group}>
                <div className="px-3 pb-1 text-[11px] font-medium uppercase tracking-wide text-[var(--muted)]">{g.group}</div>
                {items.map(({ to, label, icon: Icon }) => (
                  <NavLink
                    key={to}
                    to={to}
                    end={to === '/'}
                    className={({ isActive }) =>
                      `flex items-center gap-3 rounded-md px-3 py-1.5 text-sm ${isActive ? 'bg-[var(--accent-soft)] font-medium text-[var(--accent)]' : 'hover:bg-[var(--hover)]'}`
                    }
                  >
                    <Icon size={17} aria-hidden /> {label}
                  </NavLink>
                ))}
              </div>
            )
          })}
        </nav>
        <div className="space-y-2 border-t border-[var(--border)] p-4 text-sm">
          <div>
            <div className="font-medium">{user.name}</div>
            <div className="text-xs capitalize text-[var(--muted)]">
              {user.role}{user.twoFactor && ' · 2FA'}{!user.contactAccess && ' · contacts masked'}
            </div>
          </div>
          <div className="flex gap-2">
            <button className="btn" onClick={toggleTheme} aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}>
              {theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
            </button>
            <button className="btn flex-1" onClick={() => signOut()}><LogOut size={16} /> Sign out</button>
          </div>
        </div>
      </aside>
      <main className="min-w-0 flex-1 p-6">
        <Suspense fallback={<p className="text-sm text-[var(--muted)]">Loading…</p>}>
          <Outlet />
        </Suspense>
      </main>
    </div>
  )
}
