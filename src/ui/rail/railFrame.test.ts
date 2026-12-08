import { describe, expect, it } from 'vitest'
import { STAGE_TOP, stageTop } from './railFrame'

const railAt = (top: number) => ({ getBoundingClientRect: () => ({ top }) as DOMRect })

describe('where the stage starts, for the flyouts beside the rail', () => {
  it('is the top edge of the rail: under the top bar in Basic, under the strip in AI factory', () => {
    // Basic: the 44px top bar. AI factory: the top bar and the 36px strip of views and scenarios.
    expect(stageTop(railAt(44))).toBe('44px')
    expect(stageTop(railAt(80))).toBe('80px')
  })

  it('is a whole number of pixels, whatever the zoom makes of the edge', () => {
    expect(stageTop(railAt(79.6))).toBe('80px')
    expect(stageTop(railAt(44.25))).toBe('44px')
    expect(stageTop(railAt(0))).toBe('0px')
  })

  it('is not known without a rail to ask, or with one that is not laid out', () => {
    expect(stageTop(null)).toBeNull()
    expect(stageTop(undefined)).toBeNull()
    expect(stageTop(railAt(Number.NaN))).toBeNull()
    expect(stageTop(railAt(-300))).toBeNull()
  })

  it('is handed to the flyout as a custom property', () => {
    expect(STAGE_TOP).toBe('--rail-stage-top')
  })
})
