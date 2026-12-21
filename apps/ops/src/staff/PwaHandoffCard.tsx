import { Check, Copy, Smartphone } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { createPwaHandoffCode, isFirebaseConfigured } from '../lib/firebase'

export function PwaHandoffCard({ isDevMock }: { isDevMock: boolean }) {
  const { t } = useTranslation()
  const [code, setCode] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [copied, setCopied] = useState(false)
  const [error, setError] = useState<string | null>(null)

  if (isDevMock || !isFirebaseConfigured) return null

  const handleGenerate = async () => {
    if (loading) return
    setLoading(true)
    setError(null)
    setCopied(false)
    try {
      const res = await createPwaHandoffCode()
      setCode(res.code)
    } catch (err) {
      setError(err instanceof Error ? err.message : t('ops.handoff.generateError'))
    } finally {
      setLoading(false)
    }
  }

  const handleCopy = async () => {
    if (!code) return
    try {
      await navigator.clipboard.writeText(code)
      setCopied(true)
    } catch {
      // Clipboard may be restricted in some browsers; code is already visible to read/type.
    }
  }

  return (
    <section
      id="pwa-handoff"
      aria-labelledby="pwa-handoff-heading"
      className="rounded border border-sand bg-white p-5 shadow-soft"
    >
      <div className="flex items-start gap-3">
        <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded bg-slate-pale text-slate-dark">
          <Smartphone className="h-5 w-5" aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 id="pwa-handoff-heading" className="font-display text-xl font-bold text-charcoal">
            {t('ops.handoff.cardTitle')}
          </h2>
          <p className="mt-1 font-body text-base text-text-muted">{t('ops.handoff.cardBody')}</p>
        </div>
      </div>

      {error && (
        <div role="alert" className="mt-4 rounded border border-red-200 bg-red-50 p-3 font-body text-base text-red-800">
          {error}
        </div>
      )}

      {code ? (
        <div className="mt-4 space-y-3 rounded border border-sand bg-cream/70 p-4">
          <p className="font-body text-sm font-medium text-text-muted">{t('ops.handoff.codeValidNote')}</p>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span
              data-testid="pwa-handoff-code"
              className="font-display text-3xl font-bold tracking-[0.25em] text-charcoal tabular-nums"
            >
              {code}
            </span>
            <button
              type="button"
              onClick={() => void handleCopy()}
              className="inline-flex min-h-[48px] items-center gap-2 rounded border border-sand bg-white px-4 py-2 font-body text-base font-medium text-charcoal hover:bg-warm-white focus:outline-none focus:ring-2 focus:ring-slate-brand"
            >
              {copied ? <Check className="h-5 w-5 text-emerald-700" aria-hidden="true" /> : <Copy className="h-5 w-5" aria-hidden="true" />}
              {copied ? t('ops.handoff.copied') : t('ops.handoff.copyCode')}
            </button>
          </div>
          <p className="font-body text-base text-charcoal">{t('ops.handoff.instructions')}</p>
          <button
            type="button"
            disabled={loading}
            onClick={() => void handleGenerate()}
            className="min-h-[48px] rounded border border-sand bg-white px-4 py-2 font-body text-base font-medium text-charcoal hover:bg-warm-white disabled:opacity-50"
          >
            {t('ops.handoff.regenerate')}
          </button>
        </div>
      ) : (
        <div className="mt-4">
          <button
            type="button"
            disabled={loading}
            onClick={() => void handleGenerate()}
            className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded bg-slate-brand px-5 py-2.5 font-body text-base font-medium text-white shadow-soft transition-colors hover:bg-slate-dark focus:outline-none focus:ring-2 focus:ring-slate-brand disabled:opacity-50 sm:w-auto"
          >
            <Smartphone className="h-5 w-5" aria-hidden="true" />
            {loading ? t('ops.handoff.generating') : t('ops.handoff.generateButton')}
          </button>
        </div>
      )}
    </section>
  )
}
