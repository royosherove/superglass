import { describe, expect, it } from 'vitest'
import { markOnLeaving } from './firstMark'

describe('the rule of a mark: the first marked shape that is left', () => {
  it('what leaves a marked shape with no mark takes that shape’s', () => {
    expect(markOnLeaving(null, 'partner')).toBe('partner')
  })

  it('what leaves a marked shape with a mark keeps the one it came with: a mark says where it started', () => {
    expect(markOnLeaving('partner', 'task-board')).toBe('partner')
  })

  it('a shape with no mark leaves what it carries as it is', () => {
    expect(markOnLeaving('partner', null)).toBe('partner')
    expect(markOnLeaving(null, null)).toBeNull()
  })
})
