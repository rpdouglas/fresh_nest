import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import SEO from '@/components/seo/SEO'

const OPS_ORIGIN =
  (import.meta.env.VITE_OPS_URL as string | undefined)?.trim().replace(/\/+$/, '') ||
  'https://ops.freshnestco.ca'

/**
 * Layer 3 of the triple `/admin` redirect (ADR-024):
 * Ensures visitors whose browser still holds an older customer-site Service Worker are
 * forwarded cleanly to `ops.freshnestco.ca` preserving `/admin/*` path, query (`?tab=*`), and hash.
 */
export default function AdminRedirect() {
  const { t } = useTranslation()
  const target =
    typeof window !== 'undefined'
      ? `${OPS_ORIGIN}${window.location.pathname}${window.location.search}${window.location.hash}`
      : `${OPS_ORIGIN}/today`

  useEffect(() => {
    if (typeof window !== 'undefined' && window.location.origin !== OPS_ORIGIN) {
      window.location.replace(target)
    }
  }, [target])

  return (
    <main className="flex min-h-screen items-center justify-center bg-warm-white px-4 py-12">
      <SEO title={t('adminRedirect.title')} description={t('adminRedirect.body')} noindex />
      <div className="w-full max-w-md rounded border border-sand bg-white p-8 text-center shadow-sm">
        <h1 className="font-display text-3xl font-bold text-charcoal">{t('adminRedirect.title')}</h1>
        <p className="mt-3 font-body text-base text-text-muted">{t('adminRedirect.body')}</p>
        <a
          href={target}
          className="mt-6 inline-flex min-h-[48px] items-center justify-center rounded bg-slate-brand px-6 font-body text-base font-medium text-white transition-colors hover:bg-slate-dark focus:outline-none focus:ring-2 focus:ring-slate-brand"
        >
          {t('adminRedirect.cta')}
        </a>
      </div>
    </main>
  )
}
