import { HelpCircle } from 'lucide-react'
import { useTranslation } from 'react-i18next'

interface HelpLinkProps {
  /** Path inside the VitePress docs site (e.g. '/docs/admin/timesheets-and-auto-approve.html'). */
  href: string
  /** i18n key for the accessible label & tooltip. */
  labelKey: string
}

/**
 * Subtle contextual '?' link opening the matching internal VitePress guide page (P3-E24 / ADR-025).
 * Maintains a 48px touch target for phone/tablet accessibility.
 */
export default function HelpLink({ href, labelKey }: HelpLinkProps) {
  const { t } = useTranslation()
  const label = t(labelKey)
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={label}
      title={label}
      className="inline-flex min-h-[48px] min-w-[48px] shrink-0 items-center justify-center rounded border border-sand bg-white text-text-muted transition-colors hover:border-slate-brand hover:bg-cream hover:text-slate-dark focus:outline-none focus:ring-2 focus:ring-slate-brand print:hidden"
    >
      <HelpCircle className="h-5 w-5" aria-hidden="true" />
    </a>
  )
}
