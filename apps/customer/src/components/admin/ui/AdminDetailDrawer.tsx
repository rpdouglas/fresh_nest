import { useRef, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { X } from 'lucide-react'
import { cn } from '@/lib/utils/utils'
import { useDialogBehavior } from './useDialogBehavior'

interface AdminDetailDrawerProps {
  open: boolean
  onClose: () => void
  title: string
  subtitle?: string
  labelledBy: string
  /** Optional width class on md+ (defaults to `max-w-2xl`). */
  widthClassName?: string
  children: ReactNode
}

/**
 * P3-E43: Reusable right-hand slide-over detail drawer on desktop (`max-w-2xl`) and full-screen
 * sheet on phones. Reuses `useDialogBehavior` for focus trap, Escape-to-close, body scroll lock,
 * and focus return.
 */
export function AdminDetailDrawer({
  open,
  onClose,
  title,
  subtitle,
  labelledBy,
  widthClassName = 'max-w-2xl',
  children,
}: AdminDetailDrawerProps) {
  const { t } = useTranslation()
  const panelRef = useRef<HTMLDivElement>(null)
  useDialogBehavior(open, panelRef, onClose)

  if (!open) return null

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-charcoal/40"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={labelledBy}
        tabIndex={-1}
        className={cn(
          'w-full h-full bg-white border-l border-sand shadow-xl flex flex-col overflow-hidden',
          'max-md:max-w-none max-md:border-l-0',
          widthClassName,
        )}
      >
        <div className="shrink-0 flex items-center justify-between gap-4 px-4 md:px-6 py-3 border-b border-sand bg-warm-white">
          <div className="min-w-0">
            <h2 id={labelledBy} className="font-display text-2xl font-bold text-charcoal truncate">
              {title}
            </h2>
            {subtitle && (
              <p className="font-body text-base text-text-muted truncate mt-0.5">
                {subtitle}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('admin.drawer.close')}
            className="shrink-0 min-h-[48px] min-w-[48px] inline-flex items-center justify-center rounded border border-sand bg-white text-charcoal hover:bg-cream transition-colors focus:outline-none focus:ring-2 focus:ring-slate-brand"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-4 md:px-6 py-5">
          {children}
        </div>
      </div>
    </div>
  )
}
