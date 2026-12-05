// Lightweight, strictly isolated Staff & Contractor shell under /me/* (ADR-024).
// Lazy-loaded ONLY for `contractor` / `staff` / `supervisor` roles — imports ZERO office views,
// ZERO Camelo report code, ZERO recharts/leaflet, and triggers ZERO office `/api/*` requests.
// PR 3 replaces the placeholder cards with the migrated FSM MyLeadsPage, LeadPage, and ProfilePage.
import { ClipboardList, LogOut, User } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Navigate, NavLink, Route, Routes } from 'react-router-dom'
import type { Editor } from '../useEditor'

interface StaffShellProps {
  editor: Editor
  onSignOut: () => void
}

export default function StaffShell({ editor, onSignOut }: StaffShellProps) {
  const { t, i18n } = useTranslation()
  const activeLang = i18n.resolvedLanguage === 'fr' ? 'fr' : 'en'

  return (
    <div className="flex min-h-screen flex-col bg-warm-white pb-20 text-charcoal md:pb-0">
      <header className="border-b border-sand bg-white px-4 py-3">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded bg-slate-brand font-display text-lg font-bold text-white">
              FN
            </span>
            <h1 className="truncate font-display text-2xl font-bold text-charcoal">{t('ops.staff.title')}</h1>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void i18n.changeLanguage(activeLang === 'en' ? 'fr' : 'en')}
              aria-label={activeLang === 'en' ? t('ops.common.switchToFrench') : t('ops.common.switchToEnglish')}
              className="min-h-[48px] min-w-[48px] rounded border border-sand bg-warm-white px-3 font-body text-base font-medium text-charcoal hover:bg-cream focus:outline-none focus:ring-2 focus:ring-slate-brand"
            >
              {activeLang === 'en' ? 'FR' : 'EN'}
            </button>
            <button
              type="button"
              onClick={onSignOut}
              className="inline-flex min-h-[48px] items-center gap-2 rounded border border-sand bg-warm-white px-3 font-body text-base font-medium text-charcoal hover:bg-cream focus:outline-none focus:ring-2 focus:ring-slate-brand"
            >
              <LogOut className="h-5 w-5" aria-hidden="true" />
              <span className="hidden sm:inline">{t('ops.common.signOut')}</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-6">
        <Routes>
          <Route
            path="/me/leads/*"
            element={
              <section className="rounded border border-sand bg-white p-6 shadow-soft">
                <h2 className="font-display text-2xl font-bold text-charcoal">{t('ops.staff.leadsComingTitle')}</h2>
                <p className="mt-2 font-body text-base text-text-muted">{t('ops.staff.leadsComingBody')}</p>
              </section>
            }
          />
          <Route
            path="/me/profile"
            element={
              <section className="rounded border border-sand bg-white p-6 shadow-soft">
                <h2 className="font-display text-2xl font-bold text-charcoal">{t('ops.staff.profileTitle')}</h2>
                <p className="mt-2 font-body text-base text-charcoal">
                  {t('ops.staff.profileEmail', { email: editor.email })}
                </p>
                {editor.claimRole && (
                  <p className="mt-1 font-body text-base text-text-muted">
                    {t('ops.staff.profileRole', { role: editor.claimRole })}
                  </p>
                )}
              </section>
            }
          />
          <Route path="*" element={<Navigate to="/me/leads" replace />} />
        </Routes>
      </main>

      <nav
        aria-label={t('ops.staff.navLabel')}
        className="fixed inset-x-0 bottom-0 z-30 flex border-t border-sand bg-white pb-[env(safe-area-inset-bottom)] shadow-soft"
      >
        <div className="mx-auto flex w-full max-w-3xl">
          <NavLink
            to="/me/leads"
            className={({ isActive }) =>
              `flex min-h-[48px] flex-1 items-center justify-center gap-2 px-3 py-2 font-body text-base font-medium transition-colors ${
                isActive ? 'bg-slate-pale text-slate-dark' : 'text-text-muted hover:text-charcoal'
              }`
            }
          >
            <ClipboardList className="h-5 w-5" aria-hidden="true" />
            {t('ops.staff.myLeads')}
          </NavLink>
          <NavLink
            to="/me/profile"
            className={({ isActive }) =>
              `flex min-h-[48px] flex-1 items-center justify-center gap-2 px-3 py-2 font-body text-base font-medium transition-colors ${
                isActive ? 'bg-slate-pale text-slate-dark' : 'text-text-muted hover:text-charcoal'
              }`
            }
          >
            <User className="h-5 w-5" aria-hidden="true" />
            {t('ops.staff.profile')}
          </NavLink>
        </div>
      </nav>
    </div>
  )
}
