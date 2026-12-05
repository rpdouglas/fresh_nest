import { ExternalLink, LogOut, RefreshCw, User } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

interface Props {
  email: string
  /** When the report on screen was loaded from Camelo; null for a report that loads its own data. */
  loadedAt: Date | null
  busy: boolean
  onRefresh: () => void
  onSignOut: () => void
}

const ADMIN_PORTAL_URL = (import.meta.env.VITE_ADMIN_URL ?? '').trim() || 'https://www.freshnestco.ca/admin'

/** Who is signed in, Admin Portal link (until PR 4), Refresh, EN/FR toggle (mobile) and Sign out. */
export default function AccountMenu(p: Props) {
  const { t, i18n } = useTranslation()
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  const activeLang = i18n.resolvedLanguage === 'fr' ? 'fr' : 'en'

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    const onDown = (e: PointerEvent) => !box.current?.contains(e.target as Node) && setOpen(false)
    window.addEventListener('keydown', onKey)
    window.addEventListener('pointerdown', onDown)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('pointerdown', onDown)
    }
  }, [open])

  const item =
    'flex min-h-[48px] w-full items-center gap-2.5 rounded px-3 text-left font-body text-base font-medium text-charcoal transition-colors hover:bg-cream disabled:opacity-50'
  return (
    <div ref={box} className="relative">
      <button
        type="button"
        aria-label={t('ops.nav.account')}
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="flex h-12 w-12 flex-none items-center justify-center rounded border border-sand bg-white text-charcoal transition-colors hover:border-slate-brand hover:bg-cream focus:outline-none focus:ring-2 focus:ring-slate-brand"
      >
        <User className="h-5 w-5" aria-hidden="true" />
      </button>
      {open && (
        <div className="absolute top-14 right-0 z-40 flex w-72 flex-col gap-1 rounded border border-sand bg-white p-2 text-charcoal shadow-soft">
          <p className="border-b border-sand px-3 pt-1 pb-2 font-body text-sm break-all text-text-muted">
            {t('ops.nav.signedInAs', { email: p.email })}
            {p.loadedAt && (
              <>
                <br />
                {t('ops.nav.loadedFromCamelo', {
                  time: p.loadedAt.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }),
                })}
              </>
            )}
          </p>
          <a
            href={ADMIN_PORTAL_URL}
            target="_blank"
            rel="noopener noreferrer"
            className={item}
            onClick={() => setOpen(false)}
          >
            <ExternalLink className="h-4 w-4 text-slate-brand" aria-hidden="true" />
            {t('ops.nav.adminPortal')} ↗
          </a>
          <button
            type="button"
            className={item}
            disabled={p.busy}
            onClick={() => {
              p.onRefresh()
              setOpen(false)
            }}
          >
            <RefreshCw className="h-4 w-4 text-slate-brand" aria-hidden="true" />
            {p.busy ? t('ops.common.loading') : t('ops.common.refreshData')}
          </button>
          <button
            type="button"
            className={`${item} lg:hidden`}
            onClick={() => {
              void i18n.changeLanguage(activeLang === 'en' ? 'fr' : 'en')
              setOpen(false)
            }}
          >
            {activeLang === 'en' ? t('ops.common.switchToFrench') : t('ops.common.switchToEnglish')}
          </button>
          <button type="button" className={item} onClick={p.onSignOut}>
            <LogOut className="h-4 w-4 text-text-muted" aria-hidden="true" />
            {t('ops.common.signOut')}
          </button>
        </div>
      )}
    </div>
  )
}
