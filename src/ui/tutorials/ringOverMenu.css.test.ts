import { describe, expect, it } from 'vitest'
import { declarations, sheet } from '../../styles/testing/sheet'

/** The ring round a row of an open menu, as the sheet says it; the ring itself is ./ring.css.test.ts. */
const CSS = sheet('ui/tutorials/tutorials.css')
const reach = (selector: string): number => Number.parseFloat(declarations(CSS, selector).get('--tutorial-ring-halo') ?? '')

describe('the ring round a row of an open menu', () => {
  it('has a halo that reaches less far than round a button: the rows beside the ringed one stay readable', () => {
    expect(reach('.tutorial-ring[data-over-menu]')).toBeGreaterThanOrEqual(6)
    expect(reach('.tutorial-ring[data-over-menu]')).toBeLessThanOrEqual(reach('.tutorial-ring') / 2)
  })

  it('stands over the menu, where the ring otherwise stands under one', () => {
    expect(declarations(CSS, '.tutorial-ring[data-over-menu]').get('z-index')).toBe('calc(var(--z-popover) + 1)')
  })
})
