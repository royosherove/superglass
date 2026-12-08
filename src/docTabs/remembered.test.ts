import { describe, expect, it } from 'vitest'
import { asRemembered, rememberedOf, standingAgain, withTabAtItsPlace } from './remembered'
import type { Remembered } from './remembered'
import { oneTab, withDrawingInFront, withFront, withNewTab } from './tabs'
import type { Strip } from './tabs'

const three = withFront(['b', 'c'].reduce(withNewTab, oneTab('a')), 'tab-2')
const all = (): boolean => true
const own = (): null => null
const drawingsOf = (strip: { tabs: readonly { drawing: string }[] }): string[] => strip.tabs.map((tab) => tab.drawing)
const inFront = (strip: { tabs: readonly { key: string; drawing: string }[]; front: string }): string | undefined => strip.tabs.find((tab) => tab.key === strip.front)?.drawing

describe('what the browser remembers of the open tabs', () => {
  it('is the drawings in the strip’s order and the one in front', () => {
    expect(rememberedOf(three, all, own)).toEqual({ drawings: ['a', 'b', 'c'], front: 'b', workspace: {} })
  })

  it('leaves out a tab behind the front that cannot come back to a page loaded anew, and never the one in front', () => {
    expect(rememberedOf(three, (tab) => tab.drawing === 'c', own)).toEqual({ drawings: ['b', 'c'], front: 'b', workspace: {} })
    expect(rememberedOf(three, () => false, own)).toEqual({ drawings: ['b'], front: 'b', workspace: {} })
  })

  it('keeps, of a tab that shows a diagram of the workspace, the id the workspace knows it by: that one comes back from the workspace', () => {
    const places: Record<string, string> = { b: 'plan', c: 'map' }
    const placeOf = (tab: { drawing: string }): string | null => places[tab.drawing] ?? null
    expect(rememberedOf(three, () => false, placeOf)).toEqual({ drawings: ['b', 'c'], front: 'b', workspace: { b: 'plan', c: 'map' } })
  })

  it('is read back from storage as it was written, and is nothing where storage holds anything else', () => {
    const written: unknown = JSON.parse(JSON.stringify(rememberedOf(three, all, (tab) => (tab.drawing === 'a' ? 'plan-2' : null))))
    expect(asRemembered(written)).toEqual({ drawings: ['a', 'b', 'c'], front: 'b', workspace: { a: 'plan-2' } })
    for (const other of [null, 'a', 7, [], {}, { drawings: 'a', front: 'a' }, { drawings: ['a'] }, { drawings: ['a'], front: 'z' }]) expect(asRemembered(other), JSON.stringify(other)).toBeNull()
    expect(asRemembered({ drawings: ['a', 3, 'a', 'b'], front: 'b' })).toEqual({ drawings: ['a', 'b'], front: 'b', workspace: {} })
  })

  it('does not remember a drawing whose place in the workspace is not an id a workspace gives: nothing else is ever asked of a server', () => {
    for (const place of ['../secret', 'plan/../../etc', 'http://elsewhere', 'Plan', 'a b', '', '-plan', 'x'.repeat(81), 7, null, ['plan'], { id: 'plan' }]) {
      const held = { drawings: ['a', 'b', 'c'], front: 'b', workspace: { a: 'plan', c: place } }
      expect(asRemembered(held), JSON.stringify(place)).toEqual({ drawings: ['a', 'b'], front: 'b', workspace: { a: 'plan' } })
      expect(asRemembered({ ...held, front: 'c' }), JSON.stringify(place)).toBeNull()
    }
    expect(asRemembered({ drawings: ['a', 'b'], front: 'b', workspace: { z: 'plan', constructor: 'plan' } })).toEqual({ drawings: ['a', 'b'], front: 'b', workspace: {} })
    expect(asRemembered({ drawings: ['a', 'b'], front: 'b', workspace: 'plan' })).toEqual({ drawings: ['a', 'b'], front: 'b', workspace: {} })
  })
})

describe('the tabs that stand again as a page begins', () => {
  const remembered: Remembered = { drawings: ['a', 'b', 'c'], front: 'b', workspace: {} }

  it('are the remembered ones in their order, with the same one in front', () => {
    const { strip, leftOut, asked } = standingAgain(remembered, 'b', all)
    expect(drawingsOf(strip)).toEqual(['a', 'b', 'c'])
    expect(inFront(strip)).toBe('b')
    expect(leftOut).toEqual([])
    expect(asked).toEqual([])
    expect(new Set(strip.tabs.map((tab) => tab.key)).size).toBe(3)
    expect(strip.made).toBe(3)
  })

  it('leave out a tab whose diagram can no longer be read, and name it', () => {
    const { strip, leftOut } = standingAgain(remembered, 'b', (drawing) => drawing !== 'a')
    expect(drawingsOf(strip)).toEqual(['b', 'c'])
    expect(inFront(strip)).toBe('b')
    expect(leftOut).toEqual(['a'])
  })

  it('never ask whether the diagram on the stage can be read: it is there', () => {
    const asked: string[] = []
    standingAgain(remembered, 'b', (drawing) => asked.push(drawing) > 0)
    expect(asked).toEqual(['a', 'c'])
  })

  it('give the stage’s diagram the place of the tab that was in front, where the page begins on another diagram', () => {
    const { strip, leftOut } = standingAgain(remembered, 'new', all)
    expect(drawingsOf(strip)).toEqual(['a', 'new', 'c'])
    expect(inFront(strip)).toBe('new')
    expect(leftOut).toEqual([])
  })

  it('bring the stage’s diagram to the front at its own place: the tab that was in front stands behind it where it can be read, and is left out without a word where it cannot', () => {
    const readable = standingAgain(remembered, 'c', all)
    expect(drawingsOf(readable.strip)).toEqual(['a', 'b', 'c'])
    expect(inFront(readable.strip)).toBe('c')
    const { strip, leftOut } = standingAgain(remembered, 'c', (drawing) => drawing === 'a')
    expect(drawingsOf(strip)).toEqual(['a', 'c'])
    expect(inFront(strip)).toBe('c')
    expect(leftOut).toEqual([])
  })

  it('are the one tab of the stage’s diagram where nothing else can be read', () => {
    const { strip, leftOut } = standingAgain(remembered, 'b', () => false)
    expect(drawingsOf(strip)).toEqual(['b'])
    expect(leftOut).toEqual(['a', 'c'])
  })
})

describe('the tabs of workspace diagrams as a page begins', () => {
  const remembered: Remembered = { drawings: ['a', 'mine', 'b', 'c'], front: 'a', workspace: { a: 'plan', b: 'map', c: 'notes' } }

  it('do not stand at once and are not left out: each is asked of the workspace, with the place its tab had', () => {
    const read: string[] = []
    const { strip, leftOut, asked, standing } = standingAgain(remembered, 'mine', (drawing) => read.push(drawing) > 0)
    expect(drawingsOf(strip)).toEqual(['mine'])
    expect(inFront(strip)).toBe('mine')
    expect(leftOut).toEqual([])
    expect(asked).toEqual([
      { drawing: 'a', at: 0, place: 'plan' },
      { drawing: 'b', at: 2, place: 'map' },
      { drawing: 'c', at: 3, place: 'notes' },
    ])
    expect(standing).toEqual([null, strip.front, null, null])
    // A copy the browser may hold of a workspace diagram is never asked for.
    expect(read).toEqual([])
  })

  it('stand at the places they had, in every order in which the workspace answers', () => {
    const orders = [
      ['a', 'b', 'c'],
      ['a', 'c', 'b'],
      ['b', 'a', 'c'],
      ['b', 'c', 'a'],
      ['c', 'a', 'b'],
      ['c', 'b', 'a'],
    ]
    for (const order of orders) {
      const began = standingAgain(remembered, 'mine', all)
      let laid: { strip: Strip; standing: readonly (string | null)[] } = began
      for (const drawing of order) laid = withTabAtItsPlace(laid.strip, laid.standing, began.asked.find((tab) => tab.drawing === drawing)!.at, drawing)
      expect(drawingsOf(laid.strip), order.join()).toEqual(['a', 'mine', 'b', 'c'])
      expect(inFront(laid.strip), order.join()).toBe('mine')
      expect(new Set(laid.strip.tabs.map((tab) => tab.key)).size, order.join()).toBe(4)
    }
  })

  it('stand right of the nearest tab that stood before them and still stands, and first on the strip where none does', () => {
    const began = standingAgain(remembered, 'mine', all)
    // The tab of the page's own diagram was closed meanwhile, and another diagram is open in its place.
    const other: Strip = { ...oneTab('other'), tabs: [{ key: 'tab-9', drawing: 'other', way: [] }], front: 'tab-9', made: 9 }
    const withB = withTabAtItsPlace(other, began.standing, 2, 'b')
    expect(drawingsOf(withB.strip)).toEqual(['b', 'other'])
    expect(drawingsOf(withTabAtItsPlace(withB.strip, withB.standing, 3, 'c').strip)).toEqual(['b', 'c', 'other'])
  })

  it('leave the tab in front to its link where the page begins on a diagram that had no tab: that one stands in its place, and a tab after it is laid after it', () => {
    const { strip, asked, standing } = standingAgain({ drawings: ['a', 'b'], front: 'a', workspace: { a: 'plan', b: 'map' } }, 'new', all)
    expect(drawingsOf(strip)).toEqual(['new'])
    expect(asked).toEqual([{ drawing: 'b', at: 1, place: 'map' }])
    // The link brings the diagram that was in front, which takes the tab of the one that stood in for it.
    const linked = withDrawingInFront(strip, 'a')
    expect(drawingsOf(withTabAtItsPlace(linked, standing, 1, 'b').strip)).toEqual(['a', 'b'])
  })

  it('never ask the workspace for the diagram on the stage, and take no place from a name that every object has', () => {
    expect(standingAgain(remembered, 'a', all).asked.map((tab) => tab.drawing)).toEqual(['b', 'c'])
    expect(standingAgain({ drawings: ['constructor', 'b'], front: 'b', workspace: {} }, 'b', all).asked).toEqual([])
  })
})
