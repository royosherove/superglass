import { describe, expect, it } from 'vitest'
import { afterClosing, closedWith, hasOtherTabs, isFull, isPinned, MAX_TABS, namesOnStrip, oneTab, stripWith, tabBeside, tabOf, withDrawingInFront, withFront, withNewTab, withoutTab, withPin, withTabAt } from './tabs'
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

  it('are full at a hundred, and not before, with those of diagrams inside shapes counted', () => {
    expect(MAX_TABS).toBe(100)
    const oneFree = stripOf(...Array.from({ length: 99 }, (_, at) => `d${at}`))
    expect([isFull(oneFree, 0), isFull(oneFree, 1), isFull(withNewTab(oneFree, 'last'), 0)]).toEqual([false, true, true])
    expect([isFull(stripOf('a'), 98), isFull(stripOf('a'), 99)]).toEqual([false, true])
  })

  it('stay one strip with one tab in front, every pinned tab left of every tab that is not, through any walk of new tabs, closings, switches and pins', () => {
    const roll = dice(7)
    // The dice's last digits come round quickly: each draw is read from the digits before them.
    const draw = (n: number): number => Math.floor(roll(n * 1000) / 1000)
    // It begins a few tabs below the most, so that it meets a full strip.
    let strip = stripWith(Array.from({ length: MAX_TABS - 4 }, (_, at) => `first${at}`), 'first0')
    let pins = 0
    let most = 1
    for (let step = 1; step <= 600; step++) {
      const at = strip.tabs[draw(strip.tabs.length)].key
      const act = draw(6)
      if (act === 0 && !isFull(strip, 0)) strip = withNewTab(strip, `d${step}`)
      else if (act === 1) strip = withoutTab(strip, at)
      else if (act === 2) strip = withFront(strip, at)
      else if (act === 3) strip = withDrawingInFront(strip, `d${step}`)
      else strip = withPin(strip, at, act === 4)
      expect(strip.tabs.length).toBeGreaterThan(0)
      expect(strip.tabs.filter((tab) => tab.key === strip.front)).toHaveLength(1)
      expect(new Set(strip.tabs.map((tab) => tab.key)).size).toBe(strip.tabs.length)
      const pinned = strip.tabs.map((tab) => tab.pinned === true)
      expect(pinned.lastIndexOf(true), JSON.stringify(pinned)).toBeLessThan(pinned.includes(false) ? pinned.indexOf(false) : pinned.length)
      pins += pinned.filter(Boolean).length
      most = Math.max(most, strip.tabs.length)
    }
    // The walk met a full strip and pinned tabs: the rule was held of something.
    expect(most).toBe(MAX_TABS)
    expect(pins).toBeGreaterThan(200)
  })
})

describe('the tabs that one press closes beside a tab', () => {
  const strip = stripOf('a', 'b', 'c', 'd')
  const key = (drawing: string): string => tabOf(strip, drawing)?.key ?? ''
  const closed = (drawing: string, which: 'others' | 'right'): string[] => closedWith(strip, key(drawing), which).map((one) => strip.tabs.find((tab) => tab.key === one)?.drawing ?? '')

  it('are every other tab, left to right', () => {
    expect(closed('b', 'others')).toEqual(['a', 'c', 'd'])
    expect(closed('d', 'others')).toEqual(['a', 'b', 'c'])
  })

  it('are the tabs right of it, and none for the last tab', () => {
    expect(closed('b', 'right')).toEqual(['c', 'd'])
    expect(closed('a', 'right')).toEqual(['b', 'c', 'd'])
    expect(closed('d', 'right')).toEqual([])
  })

  it('are none for a tab that is not on the strip', () => {
    expect(closedWith(strip, 'no such tab', 'others')).toEqual([])
    expect(closedWith(strip, 'no such tab', 'right')).toEqual([])
  })
})

describe('a pinned tab', () => {
  const strip = stripOf('a', 'b', 'c', 'd')
  const key = (drawing: string, of = strip): string => tabOf(of, drawing)?.key ?? ''
  const pin = (of: Strip, ...pinned: string[]): Strip => pinned.reduce((laid, drawing) => withPin(laid, key(drawing, laid), true), of)

  it('moves to the end of the pinned tabs, in the order of pinning, and who is in front does not change', () => {
    const pinned = pin(strip, 'c', 'a')
    expect(drawings(pinned)).toEqual(['c', 'a', 'b', 'd'])
    expect(frontTab(pinned).drawing).toBe('d')
    expect(['a', 'b', 'c', 'd'].map((drawing) => isPinned(pinned, key(drawing, pinned)))).toEqual([true, false, true, false])
    expect(withPin(pinned, key('c', pinned), true)).toBe(pinned)
  })

  it('that is let go is the first of the tabs that are not pinned', () => {
    const pinned = pin(strip, 'c', 'a', 'd')
    const loose = withPin(pinned, key('c', pinned), false)
    expect(drawings(loose)).toEqual(['a', 'd', 'c', 'b'])
    expect(isPinned(loose, key('c', loose))).toBe(false)
    expect(frontTab(loose).drawing).toBe('d')
    expect(withPin(strip, key('b'), false)).toBe(strip)
    expect(withPin(strip, 'no such tab', true)).toBe(strip)
  })

  it('never has a new tab among the pinned: with a pinned tab in front the new one is the first after them', () => {
    const pinned = withFront(pin(strip, 'a', 'b'), key('a'))
    const laid = withNewTab(pinned, 'e')
    expect(drawings(laid)).toEqual(['a', 'b', 'e', 'c', 'd'])
    expect(frontTab(laid).drawing).toBe('e')
    expect(drawings(withTabAt(pinned, 'f', 0))).toEqual(['a', 'b', 'f', 'c', 'd'])
    expect(drawings(withTabAt(pinned, 'g', 4, true))).toEqual(['a', 'b', 'g', 'c', 'd'])
    expect(drawings(withTabAt(pinned, 'h', 1, true))).toEqual(['a', 'h', 'b', 'c', 'd'])
  })

  it('stays pinned where an opening takes its tab', () => {
    const pinned = withFront(pin(strip, 'b'), key('b'))
    const taken = withDrawingInFront(pinned, 'z')
    expect(drawings(taken)).toEqual(['z', 'a', 'c', 'd'])
    expect(isPinned(taken, taken.front)).toBe(true)
  })

  it('is passed by where one press closes every other tab or the tabs to the right', () => {
    const pinned = pin(strip, 'c', 'a')
    const closed = (drawing: string, which: 'others' | 'right'): string[] => closedWith(pinned, key(drawing, pinned), which).map((one) => pinned.tabs.find((tab) => tab.key === one)?.drawing ?? '')
    expect(closed('b', 'others')).toEqual(['d'])
    expect(closed('c', 'right')).toEqual(['b', 'd'])
    expect(closed('a', 'others')).toEqual(['b', 'd'])
    const all = pin(strip, 'a', 'b', 'c', 'd')
    expect(closedWith(all, key('a', all), 'right')).toEqual([])
    expect(closedWith(all, key('a', all), 'others')).toEqual([])
  })

  it('stands first where a session begins with the tabs that were open, whatever order they were kept in', () => {
    const begun = stripWith(['a', 'b', 'c'], 'b', ['c', 'no such drawing'])
    expect(drawings(begun)).toEqual(['c', 'a', 'b'])
    expect(frontTab(begun).drawing).toBe('b')
    expect(begun.tabs.map((tab) => tab.pinned === true)).toEqual([true, false, false])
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
