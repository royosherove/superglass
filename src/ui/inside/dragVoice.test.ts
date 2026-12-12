import { describe, expect, it } from 'vitest'
import { contextHint, statusHint } from '../chrome/hints'
import type { HintContext } from '../chrome/hints'
import { keyNames } from '../chrome/keyNames'
import { carriedEndHint, rimHint } from './useInsideHint'

/** The status bar inside a shape with nothing selected, as `src/ui/chrome/hints.test.ts` builds it. */
function inside(patch: Partial<HintContext> = {}): HintContext {
  return { tool: 'select', gesture: null, viewMode: '2d', editing: false, panHeld: false, placing: null, selection: { nodes: 0, edges: 0 }, empty: false, keys: keyNames(false), inside: 'Inside CI', ...patch }
}

describe('the status bar and the arrows at the rim of an open diagram', () => {
  it('says that an arrow can be dragged while the pointer rests on it, before "Inside {diagram}" and before a notice', () => {
    const drag = rimHint(null, null, true, false)
    expect(drag).toBe('Drag the arrow onto a shape, or along its edge, to put it there.')
    expect(statusHint(inside(), { drag })).toBe(drag)
    expect(statusHint(inside(), { drag, notice: 'Live events are on.' })).toBe(drag)
  })

  it('says nothing of the rim while no arrow is pointed at or carried', () => {
    expect(rimHint(null, null, false, false)).toBeNull()
  })

  it('says one sentence while an arrow is carried, whichever part of it is in the hand: the one of every connector’s end', () => {
    expect(rimHint({ end: 'source' }, null, true, false)).toBe(carriedEndHint(false))
    expect(rimHint({ end: 'target' }, null, false, true)).toBe(carriedEndHint(true))
  })

  it('says why nothing is put on a shape that takes no part in a run', () => {
    expect(rimHint({ end: 'source' }, 'Lint', true, false)).toBe('Lint takes no part in a run: nothing comes out there. Esc leaves it as it was.')
    expect(rimHint({ end: 'target' }, 'Lint', true, false)).toBe('Lint takes no part in a run: nothing goes in there. Esc leaves it as it was.')
  })

  it('with nothing of the rim in hand the bar is what it was', () => {
    expect(statusHint(inside(), { drag: null })).toBe('Inside CI. Press Esc to go back.')
    expect(statusHint(inside(), {})).toBe(contextHint(inside()))
  })

  it('an arrow’s end in hand is taught as every connector’s end that is carried, with the keys of the keyboard in front of the person', () => {
    const anEnd = (isMac: boolean) => contextHint({ ...inside({ keys: keyNames(isMac) }), gesture: 'move', selection: { nodes: 0, edges: 1 }, handle: 'end' })
    expect(carriedEndHint(false)).toBe(anEnd(false))
    expect(carriedEndHint(true)).toBe(anEnd(true))
    expect(carriedEndHint(true)).toContain('Hold Cmd to place it freely')
    expect(statusHint(inside(), { drag: carriedEndHint(false) })).toBe(carriedEndHint(false))
  })
})
