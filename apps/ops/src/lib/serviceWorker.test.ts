import { describe, expect, it } from 'vitest'
import { ALWAYS_KEPT, serviceWorkerSource, versionOf } from './serviceWorker'

const files = (source: string): string[] => JSON.parse(/const FILES = (.*)/.exec(source)![1])

describe('serviceWorkerSource', () => {
  it('precaches only the entry shell and icons, excluding lazy office/admin/chart chunks', () => {
    const shell = ['assets/index-a1.js', 'assets/index-b2.css', 'index.html', 'sw.js']
    const allBuild = [...shell, 'assets/PayrollView-z9.js', 'assets/AdminLeads-y8.js', 'assets/leaflet-x7.js']
    const kept = files(serviceWorkerSource(shell, allBuild))
    expect(kept).toEqual([...ALWAYS_KEPT, '/assets/index-a1.js', '/assets/index-b2.css'])
    expect(kept).not.toContain('/assets/PayrollView-z9.js')
    expect(kept).not.toContain('/assets/AdminLeads-y8.js')
    expect(kept).not.toContain('/assets/leaflet-x7.js')
  })

  it('never keeps data or /docs/: requests under /api/ and /docs/ are left to the network', () => {
    const src = serviceWorkerSource([])
    expect(src).toContain("url.pathname.startsWith('/api/')")
    expect(src).toContain("url.pathname === '/docs'")
    expect(src).toContain("url.pathname.startsWith('/docs/')")
  })

  it('has a new version when either the shell or a lazy chunk changes, and the same one when unchanged', () => {
    const a = serviceWorkerSource(['assets/index-a1.js'], ['assets/index-a1.js', 'assets/PayrollView-v1.js'])
    expect(serviceWorkerSource(['assets/index-a1.js'], ['assets/index-a1.js', 'assets/PayrollView-v1.js'])).toBe(a)
    expect(serviceWorkerSource(['assets/index-a1.js'], ['assets/index-a1.js', 'assets/PayrollView-v2.js'])).not.toBe(a)
    expect(serviceWorkerSource(['assets/index-c3.js'])).not.toBe(serviceWorkerSource(['assets/index-a1.js']))
    expect(versionOf(['b', 'a'])).toBe(versionOf(['a', 'b']))
  })

  it('is a script that parses', () => {
    expect(() => new Function(serviceWorkerSource(['assets/index-a1.js']))).not.toThrow()
  })

  it('P3-E57: runtime-caches visited /assets/* chunks and cleans up old fnc-assets-* caches on activate', () => {
    const src = serviceWorkerSource(['assets/index-a1.js'])
    expect(src).toContain("const ASSETS = 'fnc-assets-")
    expect(src).toContain("url.pathname.startsWith('/assets/')")
    expect(src).toContain("n.startsWith('fnc-assets-') && n !== ASSETS")
  })
})
