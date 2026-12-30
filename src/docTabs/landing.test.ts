import { describe, expect, it } from 'vitest'
import { findsEveryTabTaken, landingOf, wordForOwnDiagram } from './landing'
import type { Opening } from './landing'
import { isFull, MAX_TABS, oneTab, withDrawingInFront, withFront, withNewTab, withoutTab } from './tabs'
import type { Strip } from './tabs'
import { dice, frontTab } from './testing'

const plain = (drawing: string, over: Partial<Opening> = {}): Opening => ({ drawing, word: null, frontHasChanges: false, frontIsPractice: false, wasClosed: false, places: 0, ...over })

const two = withNewTab(oneTab('a'), 'b')
const full = Array.from({ length: MAX_TABS - 1 }, (_, i) => `more${i}`).reduce(withNewTab, oneTab('a'))

describe('where an opening lands', () => {
  it('takes the tab in front where that one has no changes to lose', () => {
    expect(landingOf(oneTab('a'), plain('x'))).toEqual({ at: 'front' })
  })

  it('opens in a new tab beside a diagram with changes that are not saved', () => {
    expect(landingOf(oneTab('a'), plain('x', { frontHasChanges: true }))).toEqual({ at: 'new' })
  })

  it('opens in a new tab by a person’s word, whatever the tab in front holds', () => {
    expect(landingOf(oneTab('a'), plain('x', { word: 'tab' }))).toEqual({ at: 'new' })
  })

  it('brings a diagram whose tab was closed back in a tab of its own', () => {
    expect(landingOf(oneTab('a'), plain('x', { wasClosed: true }))).toEqual({ at: 'new' })
  })

  it('takes the tab of a tutorial’s practice drawing, changed or not and whatever the door’s word: a practice drawing has no tabs', () => {
    expect(landingOf(oneTab('a'), plain('x', { frontIsPractice: true, frontHasChanges: true }))).toEqual({ at: 'front' })
    expect(landingOf(oneTab('a'), plain('x', { frontIsPractice: true, word: 'tab' }))).toEqual({ at: 'front' })
  })

  it('goes to the tab of a diagram that is open already, also by the word for a new tab', () => {
    const kept = two.tabs[0].key
    expect(landingOf(two, plain('a', { frontHasChanges: true }))).toEqual({ at: 'open', key: kept })
    expect(landingOf(two, plain('a', { word: 'tab' }))).toEqual({ at: 'open', key: kept })
  })

  it('lands in front, as before there were tabs, where every tab is taken', () => {
    expect(isFull(full, 0)).toBe(true)
    expect(landingOf(full, plain('x', { frontHasChanges: true, word: 'tab' }))).toEqual({ at: 'front' })
  })
})

describe('an opening that finds every tab taken', () => {
  it('is told of where a person’s word asked for a tab, whatever the tab in front holds', () => {
    expect(findsEveryTabTaken(full, plain('x', { word: 'tab' }))).toBe(true)
    expect(findsEveryTabTaken(full, plain('x', { word: 'tab', frontHasChanges: true }))).toBe(true)
  })

  it('is not told of without that word, where it lands as it did before there were tabs, nor while a place beside is free', () => {
    expect(findsEveryTabTaken(full, plain('x'))).toBe(false)
    expect(findsEveryTabTaken(full, plain('x', { frontHasChanges: true, wasClosed: true }))).toBe(false)
    expect(findsEveryTabTaken(two, plain('x', { word: 'tab' }))).toBe(false)
  })

  it('is not told of over a practice drawing, which has no tabs, nor of a diagram that is open already', () => {
    expect(findsEveryTabTaken(full, plain('x', { word: 'tab', frontIsPractice: true }))).toBe(false)
    expect(findsEveryTabTaken(full, plain(full.tabs[0].drawing, { word: 'tab' }))).toBe(false)
  })
})

describe('the tabs of diagrams inside shapes', () => {
  it('are counted with the others: an opening lands in front where the two together are as many as there can be', () => {
    const asked = plain('x', { word: 'tab', places: MAX_TABS - 2 })
    expect([landingOf(two, asked), findsEveryTabTaken(two, asked)]).toEqual([{ at: 'front' }, true])
    const oneLess = { ...asked, places: MAX_TABS - 3 }
    expect([landingOf(two, oneLess), findsEveryTabTaken(two, oneLess)]).toEqual([{ at: 'new' }, false])
  })
})

describe('a diagram of a person’s own: a file, a recent one, a pasted one', () => {
  /** The opening as its door words it: a tab of its own, but for a blank diagram in front. */
  const own = (drawing: string, front: { blank?: true; changed?: true; practice?: true } = {}): Opening =>
    plain(drawing, { word: wordForOwnDiagram(front.blank === true), frontHasChanges: front.changed === true, frontIsPractice: front.practice === true })

  it('opens in a new tab beside a diagram that is not empty, changed or not', () => {
    expect(landingOf(oneTab('a'), own('x'))).toEqual({ at: 'new' })
    expect(landingOf(oneTab('a'), own('x', { changed: true }))).toEqual({ at: 'new' })
  })

  it('takes the tab of a blank diagram, one with nothing drawn that was never changed: no empty tab is left', () => {
    expect(landingOf(oneTab('a'), own('x', { blank: true }))).toEqual({ at: 'front' })
    expect(landingOf(two, own('x', { blank: true }))).toEqual({ at: 'front' })
  })

  it('takes the place of a practice drawing, and goes to its own tab where it is open already', () => {
    expect(landingOf(oneTab('a'), own('x', { practice: true }))).toEqual({ at: 'front' })
    expect(landingOf(two, own('a'))).toEqual({ at: 'open', key: two.tabs[0].key })
    expect(landingOf(two, own('a', { blank: true }))).toEqual({ at: 'open', key: two.tabs[0].key })
  })

  it('lands in front where every tab is taken, and is told why unless the tab it took was blank', () => {
    expect(landingOf(full, own('x'))).toEqual({ at: 'front' })
    expect(findsEveryTabTaken(full, own('x'))).toBe(true)
    expect(findsEveryTabTaken(full, own('x', { changed: true }))).toBe(true)
    expect(landingOf(full, own('x', { blank: true }))).toEqual({ at: 'front' })
    expect(findsEveryTabTaken(full, own('x', { blank: true }))).toBe(false)
  })
})

describe('any walk of openings, switches and closings', () => {
  it('never lets an opening take the tab of a changed diagram, nor a closed one land in front, while a place beside is free', () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      const roll = dice(seed)
      let strip: Strip = Array.from({ length: MAX_TABS - 3 }, (_, i) => `first${i}`).reduce(withNewTab, oneTab('d0'))
      const changed = new Set<string>()
      const closed = new Set<string>()
      for (let step = 1; step <= 500; step++) {
        const act = roll(5)
        const front = frontTab(strip).drawing
        if (act === 0) changed.add(front)
        else if (act === 1) strip = withFront(strip, strip.tabs[roll(strip.tabs.length)].key)
        else if (act === 2 && strip.tabs.length > 1) {
          const tab = strip.tabs[roll(strip.tabs.length)]
          closed.add(tab.drawing)
          strip = withoutTab(strip, tab.key)
        } else {
          // An opening: a new drawing, one that was closed, or one that is open in a tab.
          const pool = [`d${step}`, ...closed, ...strip.tabs.map((tab) => tab.drawing)]
          const drawing = pool[roll(pool.length)]
          if (drawing === front) continue
          const opening = plain(drawing, { word: roll(4) === 0 ? 'tab' : null, frontHasChanges: changed.has(front), wasClosed: closed.has(drawing) })
          const landing = landingOf(strip, opening)
          const open = strip.tabs.find((tab) => tab.drawing === drawing)
          if (open) {
            expect(landing).toEqual({ at: 'open', key: open.key })
            strip = withFront(strip, open.key)
          } else if (landing.at === 'new') {
            strip = withNewTab(strip, drawing)
          } else {
            expect(landing.at).toBe('front')
            if (!isFull(strip, 0)) {
              expect(changed.has(front), `step ${step}: over changes`).toBe(false)
              expect(closed.has(drawing), `step ${step}: a closed one in front`).toBe(false)
              expect(opening.word).toBeNull()
            }
            changed.delete(front)
            strip = withDrawingInFront(strip, drawing)
          }
          closed.delete(drawing)
          expect(new Set(strip.tabs.map((tab) => tab.drawing)).size, `step ${step}: one tab a drawing`).toBe(strip.tabs.length)
        }
      }
    }
  })
})
