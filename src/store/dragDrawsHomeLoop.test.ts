import { describe, expect, it } from 'vitest'
import { dragDrawsHomeLoop } from './dragDrawsHomeLoop'

describe('in which view a drag from a connection dot draws a loop', () => {
  it('in the flat view, and not in the 3D view', () => {
    expect(dragDrawsHomeLoop('2d')).toBe(true)
    expect(dragDrawsHomeLoop('3d')).toBe(false)
  })
})
