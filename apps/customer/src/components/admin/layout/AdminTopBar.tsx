import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import type { User } from 'firebase/auth'
import { ChevronDown, ExternalLink, Globe, LogOut, Search } from 'lucide-react'
import { cn } from '@/lib/utils/utils'

interface AdminTopBarProps {
  title: string
  user: User
  isOwner: boolean
  onSignOut: () => Promise<void> | void
  onOpenPalette: () => void
}

/**
 * P3-E43: Compact sticky 64px top utility bar replacing the 200px ceremony header.
 * Features: `text-2xl` section title, `Ctrl/⌘-K` command palette trigger, EN/FR toggle,
 * and `rounded` Account menu popover (fixing `rounded-full` avatar and `text-sm` email drift).
 */
export function AdminTopBar({
  title,
  user,
  isOwner,
  onSignOut,
  onOpenPalette,
}: AdminTopBarProps) {
  const { t, i18n } = useTranslation()
  const [menuOpen, setMenuOpen] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)

  const currentLang = i18n.language.startsWith('fr') ? 'fr' : 'en'
  const nextLang = currentLang === 'fr' ? 'en' : 'fr'

  useEffect(() => {
    if (!menuOpen) return
    const onPointerDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false)
      }
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false)
    }
    document.addEventListener('mousedown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('mousedown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [menuOpen])

  const displayName = user.displayName || t('admin.dashboard.fallbackName')
  const initial = (user.displayName?.charAt(0) || user.email?.charAt(0) || 'A').toUpperCase()

  return (
    <header className="sticky top-0 z-20 h-16 bg-white border-b border-sand px-4 md:px-6 flex items-center justify-between gap-3">
      <div className="min-w-0 flex items-center gap-3">
        <h1 className="font-display text-2xl font-bold text-charcoal truncate">
          {title}
        </h1>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        {/* Command Palette Trigger */}
        <button
          type="button"
          onClick={onOpenPalette}
          aria-label={t('admin.shell.searchButton')}
          className={cn(
            'min-h-[48px] min-w-[48px] px-3 rounded border border-sand bg-warm-white hover:bg-cream',
            'text-charcoal font-body text-base inline-flex items-center justify-center gap-2 transition-colors',
            'focus:outline-none focus:ring-2 focus:ring-slate-brand',
          )}
        >
          <Search className="w-5 h-5 text-slate-brand shrink-0" aria-hidden="true" />
          <span className="hidden sm:inline text-text-muted">
            {t('admin.shell.searchButton')}
          </span>
          <kbd className="hidden lg:inline-flex items-center px-2 py-0.5 rounded border border-sand bg-white font-body text-sm text-text-muted">
            {t('admin.shell.searchShortcut')}
          </kbd>
        </button>

        {/* EN / FR Toggle */}
        <button
          type="button"
          onClick={() => {
            void i18n.changeLanguage(nextLang)
          }}
          aria-label={t('admin.shell.switchLanguage')}
          className={cn(
            'min-h-[48px] min-w-[48px] px-3 rounded border border-sand bg-white hover:bg-cream',
            'text-charcoal font-body text-base font-medium inline-flex items-center justify-center gap-1.5 transition-colors',
            'focus:outline-none focus:ring-2 focus:ring-slate-brand',
          )}
        >
          <Globe className="w-4 h-4 text-slate-brand shrink-0" aria-hidden="true" />
          <span>{t('admin.shell.switchLanguageShort')}</span>
        </button>

        {/* Account Menu */}
        <div className="relative" ref={menuRef}>
          <button
            type="button"
            onClick={() => setMenuOpen((prev) => !prev)}
            aria-expanded={menuOpen}
            aria-haspopup="menu"
            aria-label={t('admin.shell.accountMenuLabel')}
            className={cn(
              'min-h-[48px] px-2 sm:px-3 rounded border border-sand bg-white hover:bg-cream',
              'inline-flex items-center gap-2 text-charcoal font-body text-base transition-colors',
              'focus:outline-none focus:ring-2 focus:ring-slate-brand',
            )}
          >
            {user.photoURL ? (
              <img
                src={user.photoURL}
                alt={displayName}
                className="w-8 h-8 rounded object-cover border border-sand shrink-0"
                width={32}
                height={32}
                referrerPolicy="no-referrer"
              />
            ) : (
              <span className="w-8 h-8 rounded bg-slate-pale text-slate-dark font-body text-base font-semibold inline-flex items-center justify-center shrink-0">
                {initial}
              </span>
            )}
            <span className="hidden md:inline font-medium max-w-[140px] truncate">
              {displayName}
            </span>
            <ChevronDown className="w-4 h-4 text-text-muted shrink-0" aria-hidden="true" />
          </button>

          {menuOpen && (
            <div
              role="menu"
              className="absolute right-0 mt-2 w-72 max-w-[calc(100vw-2rem)] bg-white border border-sand rounded shadow-lg p-3 space-y-3 z-40"
            >
              <div className="border-b border-sand pb-3 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <p className="font-body text-base font-semibold text-charcoal truncate">
                    {displayName}
                  </p>
                  <span className="px-2 py-0.5 rounded bg-slate-pale text-slate-dark font-body text-sm font-medium shrink-0">
                    {isOwner ? t('admin.shell.roleOwner') : t('admin.shell.roleManager')}
                  </span>
                </div>
                {user.email && (
                  <p className="font-body text-base text-text-muted break-all">
                    {user.email}
                  </p>
                )}
              </div>

              <div className="space-y-1">
                <Link
                  to="/"
                  role="menuitem"
                  onClick={() => setMenuOpen(false)}
                  className="min-h-[48px] w-full px-3 rounded font-body text-base text-charcoal hover:bg-cream flex items-center gap-2.5 transition-colors focus:outline-none focus:ring-2 focus:ring-slate-brand"
                >
                  <ExternalLink className="w-4 h-4 text-slate-brand shrink-0" aria-hidden="true" />
                  <span>{t('admin.shell.viewPublicSite')}</span>
                </Link>

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false)
                    void onSignOut()
                  }}
                  className="min-h-[48px] w-full px-3 rounded font-body text-base text-charcoal hover:bg-cream flex items-center gap-2.5 transition-colors focus:outline-none focus:ring-2 focus:ring-slate-brand"
                >
                  <LogOut className="w-4 h-4 text-slate-brand shrink-0" aria-hidden="true" />
                  <span>{t('admin.dashboard.signOut')}</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </header>
  )
}
