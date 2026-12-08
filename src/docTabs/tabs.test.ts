import { describe, expect, it } from 'vitest'
import { afterClosing, hasOtherTabs, isFull, MAX_TABS, namesOnStrip, oneTab, stripWith, tabBeside, tabOf, withDrawingInFront, withFront, withNewTab, withoutTab, withTabAt } from './tabs'
import type { Strip } from './tabs'
import { dice, frontTab } from './testing'

/** A strip of tabs on the drawings given, the last one made in front. */
function stripOf(...drawings: string[]): Strip {
  return drawings.slice(1).reduce(withNewTab, oneTab(drawings[0]))
}

const drawings = (strip: Strip): string[] => strip.tabs.map((tab) => tab.drawing)

describe('the tabs of the open diagrams', () => {
  it('begin as one tab, in front, at the top of its drawing', () => {
    const strip = oneTab('a')
    expect(strip.tabs).toHaveLength(1)
    expect(frontTab(strip)).toMatchObject({ drawing: 'a', way: [] })
  })

  it('begin with a tab for each drawing that was open before, in their order, the named one in front, and the next tab made has a key of its own', () => {
    const strip = stripWith(['a', 'b', 'c'], 'b')
    expect(drawings(strip)).toEqual(['a', 'b', 'c'])
    expect(frontTab(strip).drawing).toBe('b')
    const keys = withNewTab(strip, 'd').tabs.map((tab) => tab.key)
    expect(new Set(keys).size).toBe(4)
  })

  it('put a new tab directly right of the one in front, and in front', () => {
    const strip = withNewTab(withFront(stripOf('a', 'b'), stripOf('a', 'b').tabs[0].key), 'c')
    expect(drawings(strip)).toEqual(['a', 'c', 'b'])
    expect(frontTab(strip).drawing).toBe('c')
  })

  it('give every tab a key no other tab ever had', () => {
    const closed = withoutTab(stripOf('a', 'b', 'c'), stripOf('a', 'b', 'c').tabs[1].key)
    const keys = [...stripOf('a', 'b', 'c').tabs, ...withNewTab(closed, 'd').tabs].map((tab) => tab.key)
    expect(new Set(keys).size).toBe(4)
  })

  it('let an opening take the tab in front: the same tab shows another drawing', () => {
    const before = stripOf('a', 'b')
    const after = withDrawingInFront(before, 'c')
    expect(drawings(after)).toEqual(['a', 'c'])
    expect(after.front).toBe(before.front)
  })

  it('find the tab a drawing is open in, so that it is never opened twice', () => {
    const strip = stripOf('a', 'b')
    expect(tabOf(strip, 'a')?.key).toBe(strip.tabs[0].key)
    expect(tabOf(strip, 'z')).toBeUndefined()
  })

  it('bring the right neighbour to the front when the tab in front closes, else the left', () => {
    const three = stripOf('a', 'b', 'c')
    const middle = withFront(three, three.tabs[1].key)
    expect(frontTab(withoutTab(middle, middle.front)).drawing).toBe('c')
    expect(frontTab(withoutTab(three, three.front)).drawing).toBe('b')
  })

  it('leave the tab in front where it is when another tab closes', () => {
    const three = stripOf('a', 'b', 'c')
    const after = withoutTab(three, three.tabs[0].key)
    expect(drawings(after)).toEqual(['b', 'c'])
    expect(after.front).toBe(three.front)
  })

  it('never close the last tab', () => {
    const strip = oneTab('a')
    expect(afterClosing(strip, strip.front)).toBeNull()
    expect(withoutTab(strip, strip.front)).toBe(strip)
  })

  it('have other tabs from the second on: one tab has none to go to or to close', () => {
    expect(hasOtherTabs(stripOf('a'))).toBe(false)
    expect(hasOtherTabs(stripOf('a', 'b'))).toBe(true)
  })

  it('walk to the next and the previous tab round the ends', () => {
    const three = stripOf('a', 'b', 'c')
    expect(tabBeside(three, 1)).toBe(three.tabs[0].key)
    expect(tabBeside(three, -1)).toBe(three.tabs[1].key)
  })

  it('are full at eight, and not before', () => {
    expect(MAX_TABS).toBe(8)
    const seven = stripOf(...'abcdefg')
    expect(isFull(seven)).toBe(false)
    expect(isFull(withNewTab(seven, 'h'))).toBe(true)
  })

  it('stay one strip with one tab in front through any walk of new tabs, closings and switches', () => {
    const roll = dice(7)
    let strip = oneTab('d0')
    for (let step = 1; step <= 400; step++) {
      const at = strip.tabs[roll(strip.tabs.length)].key
      const act = roll(4)
      if (act === 0 && !isFull(strip)) strip = withNewTab(strip, `d${step}`)
      else if (act === 1) strip = withoutTab(strip, at)
      else if (act === 2) strip = withFront(strip, at)
      else strip = withDrawingInFront(strip, `d${step}`)
      expect(strip.tabs.length).toBeGreaterThan(0)
      expect(strip.tabs.filter((tab) => tab.key === strip.front)).toHaveLength(1)
      expect(new Set(strip.tabs.map((tab) => tab.key)).size).toBe(strip.tabs.length)
    }
  })
})

describe('the names on the strip', () => {
  it('are the diagrams’ own names where they differ', () => {
    expect(namesOnStrip(['Plan', 'Review'])).toEqual(['Plan', 'Review'])
  })

  it('number the second and every later tab of one name', () => {
    expect(namesOnStrip(['Untitled diagram', 'Plan', 'Untitled diagram', 'Untitled diagram'])).toEqual([
      'Untitled diagram',
      'Plan',
      'Untitled diagram 2',
      'Untitled diagram 3',
    ])
  })

  it('pass over a number that is another diagram’s own name', () => {
    expect(namesOnStrip(['Plan', 'Plan 2', 'Plan'])).toEqual(['Plan', 'Plan 2', 'Plan 3'])
  })

  it('are never alike, whatever the diagrams are called', () => {
    const roll = dice(11)
    const pool = ['Plan', 'Plan 2', 'Plan 3', 'Untitled diagram', 'Untitled diagram 2', '']
    for (let walk = 0; walk < 300; walk++) {
      const names = Array.from({ length: 2 + roll(7) }, () => pool[roll(pool.length)])
      const shown = namesOnStrip(names)
      expect(new Set(shown).size, names.join(' | ')).toBe(names.length)
      shown.forEach((said, i) => expect(said.startsWith(names[i])).toBe(true))
    }
  })
})

describe('a tab laid at a place of the strip', () => {
  it('stands there behind the one in front, with a key no tab had before', () => {
    const strip = stripOf('a', 'b')
    const laid = withTabAt(strip, 'c', 0)
    expect(laid.tabs.map((tab) => tab.drawing)).toEqual(['c', 'a', 'b'])
    expect(laid.front).toBe(strip.front)
    expect(strip.tabs.map((tab) => tab.key)).not.toContain(laid.tabs[0].key)
    expect(withTabAt(laid, 'd', 3).tabs.map((tab) => tab.drawing)).toEqual(['c', 'a', 'b', 'd'])
    expect(new Set(withTabAt(laid, 'd', 3).tabs.map((tab) => tab.key)).size).toBe(4)
  })
})
