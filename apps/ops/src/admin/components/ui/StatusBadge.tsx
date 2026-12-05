import type { ReactNode } from 'react'
import { cn } from '@freshnest/shared'

export type StatusBadgeTone =
  | 'neutral'
  | 'brand'
  | 'info'
  | 'success'
  | 'warning'
  | 'danger'

interface StatusBadgeProps {
  tone?: StatusBadgeTone
  children: ReactNode
  className?: string
}

const TONE_CLASSES: Record<StatusBadgeTone, string> = {
  neutral: 'bg-cream text-charcoal border-sand',
  brand: 'bg-slate-pale text-slate-dark border-slate-light',
  info: 'bg-slate-pale text-slate-dark border-sand',
  success: 'bg-green-100 text-green-800 border-green-300',
  warning: 'bg-amber-100 text-amber-900 border-amber-300',
  danger: 'bg-red-100 text-red-800 border-red-300',
}

/**
 * P3-E43: Shared WCAG AA status badge across Admin Portal (Leads, Bookings, Agreements, Reviews, Home).
 * Uses brand `rounded` (4px) and high-contrast token combinations (>= 4.5:1).
 */
export function StatusBadge({ tone = 'neutral', children, className }: StatusBadgeProps) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 px-2.5 py-0.5 rounded border font-body text-base font-medium leading-snug',
        TONE_CLASSES[tone],
        className,
      )}
    >
      {children}
    </span>
  )
}
