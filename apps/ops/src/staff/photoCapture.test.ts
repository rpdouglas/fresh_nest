import { describe, expect, it } from 'vitest'
import { computeScaledDimensions } from './photoCapture'

describe('photoCapture (P3-E58)', () => {
  it('scales oversized photos down proportionally to maxWidth while keeping small photos unchanged', () => {
    expect(computeScaledDimensions(4032, 3024, 1600)).toEqual({ width: 1600, height: 1200 })
    expect(computeScaledDimensions(1200, 900, 1600)).toEqual({ width: 1200, height: 900 })
    expect(computeScaledDimensions(800, 1200, 1600)).toEqual({ width: 800, height: 1200 })
  })
})
