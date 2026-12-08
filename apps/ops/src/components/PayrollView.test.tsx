// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ReviewSheet } from '../types'
import PayrollView from './PayrollView'

function makeSheet(overrides: Partial<ReviewSheet> = {}): ReviewSheet {
  return {
    id: 'ts-1',
    state: 'APPROVED',
    from: '2026-10-02T13:00:00.000Z',
    to: '2026-10-02T16:00:00.000Z',
    totalDuration: 180,
    timezone: 'America/Toronto',
    approvedAt: '2026-10-02T17:00:00.000Z',
    employee: { id: 'emp-1', name: 'Avery Stone' },
    group: { id: 'grp-1', name: 'Cleaner' },
    client: { id: 'cli-1', name: 'Diane Lafleur' },
    jobSite: { id: 'site-1', name: 'Diane Lafleur', address: '123 Main St' },
    ...overrides,
  }
}

describe('PayrollView', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('uses page-scroll-grid instead of frozen-grid so desktop scrolls with the page', () => {
    render(
      <PayrollView
        periodStart="2026-10-02"
        timesheets={[makeSheet()]}
        shifts={[]}
        loadedAt={Date.now()}
        onChanged={vi.fn()}
        onApplied={vi.fn()}
        editor={null}
        expire={vi.fn()}
      />,
    )

    const table = screen.getByRole('table')
    const wrapper = table.parentElement
    expect(wrapper).toHaveClass('page-scroll-grid', 'stack-on-phone')
    expect(wrapper).not.toHaveClass('frozen-grid')
  })

  it('scrolls the Clock-ins detail panel into view on employee or day click, but not on timesheet reload', () => {
    const scrollIntoView = vi.fn()
    Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', {
      configurable: true,
      value: scrollIntoView,
    })
    const matchMedia = vi.fn().mockReturnValue({ matches: false })
    Object.defineProperty(window, 'matchMedia', { configurable: true, value: matchMedia })

    const sheet = makeSheet()
    const { rerender } = render(
      <PayrollView
        periodStart="2026-10-02"
        timesheets={[sheet]}
        shifts={[]}
        loadedAt={Date.now()}
        onChanged={vi.fn()}
        onApplied={vi.fn()}
        editor={null}
        expire={vi.fn()}
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Show all clock-ins for Avery Stone' }))
    expect(screen.getByRole('region', { name: 'Clock-ins' })).toBeInTheDocument()
    expect(scrollIntoView).toHaveBeenCalledTimes(1)
    expect(scrollIntoView).toHaveBeenLastCalledWith({ behavior: 'smooth', block: 'start' })

    // Re-rendering with refreshed timesheets must not jump scroll position.
    rerender(
      <PayrollView
        periodStart="2026-10-02"
        timesheets={[makeSheet({ totalDuration: 195 })]}
        shifts={[]}
        loadedAt={Date.now() + 1000}
        onChanged={vi.fn()}
        onApplied={vi.fn()}
        editor={null}
        expire={vi.fn()}
      />,
    )
    expect(scrollIntoView).toHaveBeenCalledTimes(1)

    // Clicking a day cell scrolls the Detail panel into view again.
    fireEvent.click(screen.getByRole('button', { name: /Avery Stone, Fri Oct 2: show clock-ins/ }))
    expect(scrollIntoView).toHaveBeenCalledTimes(2)
  })

  it('uses instant scrolling when prefers-reduced-motion is enabled', () => {
    const scrollIntoView = vi.fn()
    Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', {
      configurable: true,
      value: scrollIntoView,
    })
    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      value: vi.fn().mockReturnValue({ matches: true }),
    })

    render(
      <PayrollView
        periodStart="2026-10-02"
        timesheets={[makeSheet()]}
        shifts={[]}
        loadedAt={Date.now()}
        onChanged={vi.fn()}
        onApplied={vi.fn()}
        editor={null}
        expire={vi.fn()}
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Show all clock-ins for Avery Stone' }))
    expect(scrollIntoView).toHaveBeenCalledWith({ behavior: 'auto', block: 'start' })
  })
})
