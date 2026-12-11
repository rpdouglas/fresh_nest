// Accessible portaled Popover and instant RailTooltip primitives for OfficeNav (P3-E52):
// - Portaled to document.body with fixed coordinates so `<nav class="overflow-y-auto">` never clips them.
// - Click/Enter/Space toggle (no hover-only flyout traps per WCAG 1.4.13); Escape closes and restores focus.
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import { createPortal } from 'react-dom'

interface NavPopoverProps {
  open: boolean
  anchorRef: RefObject<HTMLElement | null>
  onClose: () => void
  ariaLabel: string
  placement?: 'right-start' | 'right-end' | 'bottom-start'
  widthClass?: string
  children: ReactNode
}

export function NavPopover({
  open,
  anchorRef,
  onClose,
  ariaLabel,
  placement = 'right-start',
  widthClass = 'w-64',
  children,
}: NavPopoverProps) {
  const panelRef = useRef<HTMLDivElement>(null)
  const [coords, setCoords] = useState<{ top: number; left: number }>({ top: 16, left: 72 })

  useLayoutEffect(() => {
    if (!open || !anchorRef.current) return
    const updatePosition = () => {
      const anchor = anchorRef.current
      const panel = panelRef.current
      if (!anchor) return
      const rect = anchor.getBoundingClientRect()
      const panelHeight = panel?.offsetHeight ?? 320
      const panelWidth = panel?.offsetWidth ?? 256
      const margin = 8
      let left = placement === 'bottom-start' ? rect.left : rect.right + margin
      let top = placement === 'bottom-start' ? rect.bottom + margin : placement === 'right-end' ? rect.bottom - panelHeight : rect.top

      if (left + panelWidth > window.innerWidth - margin) {
        left = Math.max(margin, window.innerWidth - panelWidth - margin)
      }
      if (top + panelHeight > window.innerHeight - margin) {
        top = Math.max(margin, window.innerHeight - panelHeight - margin)
      }
      if (top < margin) top = margin
      setCoords({ top, left })
    }
    updatePosition()
    window.addEventListener('resize', updatePosition)
    window.addEventListener('scroll', updatePosition, true)
    return () => {
      window.removeEventListener('resize', updatePosition)
      window.removeEventListener('scroll', updatePosition, true)
    }
  }, [open, anchorRef, placement])

  useEffect(() => {
    if (!open) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        onClose()
        anchorRef.current?.focus()
      }
    }
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node | null
      if (!target) return
      if (panelRef.current?.contains(target) || anchorRef.current?.contains(target)) return
      onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('pointerdown', onPointerDown)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('pointerdown', onPointerDown)
    }
  }, [open, onClose, anchorRef])

  if (!open || typeof document === 'undefined') return null

  return createPortal(
    <div
      ref={panelRef}
      role="dialog"
      aria-label={ariaLabel}
      style={{ top: coords.top, left: coords.left }}
      className={`fixed z-50 max-h-[calc(100vh-16px)] overflow-y-auto rounded border border-sand bg-white p-2 text-charcoal shadow-xl print:hidden ${widthClass}`}
    >
      {children}
    </div>,
    document.body,
  )
}

interface RailTooltipProps {
  label: string
  enabled: boolean
  children: ReactNode
}

/** Portaled instant tooltip shown on hover AND keyboard focus when the desktop sidebar is collapsed. */
export function RailTooltip({ label, enabled, children }: RailTooltipProps) {
  const wrapperRef = useRef<HTMLDivElement>(null)
  const [visible, setVisible] = useState(false)
  const [coords, setCoords] = useState<{ top: number; left: number }>({ top: 0, left: 0 })

  const show = () => {
    if (!enabled || !wrapperRef.current) return
    const rect = wrapperRef.current.getBoundingClientRect()
    setCoords({ top: rect.top + rect.height / 2, left: rect.right + 10 })
    setVisible(true)
  }

  const hide = () => setVisible(false)

  useEffect(() => {
    if (!enabled && visible) setVisible(false)
  }, [enabled, visible])

  return (
    <div
      ref={wrapperRef}
      onMouseEnter={show}
      onMouseLeave={hide}
      onFocus={show}
      onBlur={hide}
      className="relative"
    >
      {children}
      {enabled &&
        visible &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            role="tooltip"
            style={{ top: coords.top, left: coords.left, transform: 'translateY(-50%)' }}
            className="pointer-events-none fixed z-50 whitespace-nowrap rounded border border-charcoal/15 bg-charcoal px-2.5 py-1 font-body text-sm font-medium text-white shadow-soft"
          >
            {label}
          </div>,
          document.body,
        )}
    </div>
  )
}
