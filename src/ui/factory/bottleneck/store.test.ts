// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'
import { asideFor, initialBottleneck, keptFor, useBottleneck } from './store'

/*
 * What only the Bottleneck view knows (ai-factory-toc.md, T3.7): the cursor, what was put aside, what was kept,
 * what was made the drawing's own, the card's fold, and what of it this browser remembers under
 * `superglass.bottleneck`.
 */

const KEY = 'superglass.bottleneck'
const kept = (): unknown => JSON.parse(localStorage.getItem(KEY) ?? 'null')

beforeEach(() => {
  localStorage.clear()
  useBottleneck.setState(initialBottleneck())
})

describe('the view’s own store', () => {
  it('starts with nothing in hand, nothing aside, nothing kept, and the card whole', () => {
    expect(initialBottleneck()).toEqual({ cursor: {}, aside: {}, kept: {}, adopted: null, cardFolded: false, cardLow: false, cardUnfolded: false, asked: null })
  })

  it('gives whoever flips the card’s fold the other form than the one on the stage, also while the card is short by itself', () => {
    const now = () => {
      const { cardFolded, cardUnfolded } = useBottleneck.getState()
      return { cardFolded, cardUnfolded }
    }
    const store = useBottleneck.getState()
    // With room for the whole card: folded, and unfolded again.
    store.foldCard(true)
    expect(now()).toEqual({ cardFolded: true, cardUnfolded: false })
    store.foldCard(false)
    expect(now()).toEqual({ cardFolded: false, cardUnfolded: false })
    // The card says it is short by itself (the dock is open and the whole card would scroll). Asked to fold, as a
    // command that flips the fold asks: the person sees the short form, so they get the whole one, for now.
    store.noteCardLow(true)
    store.foldCard(true)
    expect(now()).toEqual({ cardFolded: false, cardUnfolded: true })
    // Whole now: flipped again, it is the person's fold.
    store.foldCard(true)
    expect(now()).toEqual({ cardFolded: true, cardUnfolded: true })
    // Unfolded while it would be short by itself: it stays whole, in one press.
    store.forgetUnfolded()
    store.foldCard(false)
    expect(now()).toEqual({ cardFolded: false, cardUnfolded: true })
    // The dock was closed: that the whole card was asked for is forgotten.
    store.forgetUnfolded()
    expect(now()).toEqual({ cardFolded: false, cardUnfolded: false })
    // Only the person's fold is remembered in this browser.
    store.foldCard(true)
    expect(kept()).toMatchObject({ cardFolded: false })
    store.noteCardLow(false)
    store.foldCard(false)
    store.foldCard(true)
    expect(kept()).toEqual({ aside: {}, kept: {}, cardFolded: true })
  })

  it('keeps the list’s cursor for each scenario, and gives it back to the rule with null', () => {
    const store = useBottleneck.getState()
    store.setCursor('a', 'allHours')
    store.setCursor('b', 'oneMore')
    expect(useBottleneck.getState().cursor).toEqual({ a: 'allHours', b: 'oneMore' })
    const before = useBottleneck.getState().cursor
    store.setCursor('a', 'allHours')
    expect(useBottleneck.getState().cursor).toBe(before)
    store.setCursor('a', null)
    expect(useBottleneck.getState().cursor.a).toBeNull()
  })

  it('puts a thing to try aside once for a scenario, takes it up again, and remembers it in this browser', () => {
    const store = useBottleneck.getState()
    store.putAside('a', 'oneMore')
    store.putAside('a', 'oneMore')
    store.putAside('a', 'budget')
    expect(asideFor(useBottleneck.getState(), 'a')).toEqual(['oneMore', 'budget'])
    expect(asideFor(useBottleneck.getState(), 'other')).toEqual([])
    expect(kept()).toMatchObject({ aside: { a: ['oneMore', 'budget'] } })
    store.takeUp('a', 'oneMore')
    store.takeUp('a', 'budget')
    expect(useBottleneck.getState().aside).toEqual({})
    // A new session reads what the browser kept.
    store.putAside('a', 'startLess')
    expect(initialBottleneck().aside).toEqual({ a: ['startLess'] })
  })

  it('notes what was kept, the oldest first, forgets the last when it is taken back, and remembers it', () => {
    const store = useBottleneck.getState()
    store.noteKept('a', { play: 'allHours', for: 'reviewers', ground: '[1]' })
    store.noteKept('a', { play: null, for: null, ground: '[1,2]' })
    expect(keptFor(useBottleneck.getState(), 'a')).toEqual([
      { play: 'allHours', for: 'reviewers', ground: '[1]' },
      { play: null, for: null, ground: '[1,2]' },
    ])
    expect(initialBottleneck().kept.a).toHaveLength(2)
    store.dropKept('a')
    expect(keptFor(useBottleneck.getState(), 'a')).toEqual([{ play: 'allHours', for: 'reviewers', ground: '[1]' }])
    store.dropKept('a')
    store.dropKept('a')
    expect(useBottleneck.getState().kept).toEqual({})
  })

  it('remembers how many of the scenario’s own changes a keep added, so that a new page takes the whole keep back in one step', () => {
    const store = useBottleneck.getState()
    store.noteKept('a', { play: 'sendLess', for: 'reviewers', ground: '[1,2]', added: 2 } as never)
    expect(kept()).toMatchObject({ kept: { a: [{ play: 'sendLess', for: 'reviewers', ground: '[1,2]', added: 2 }] } })
    // A new page of the same browser reads it back whole.
    expect(keptFor(initialBottleneck(), 'a')).toEqual([{ play: 'sendLess', for: 'reviewers', ground: '[1,2]', added: 2 }])
    // Only a whole number of one or more, and no more than a scenario holds changes, is taken back from the browser.
    for (const bad of [0, -1, 1.5, 101, '2', null, Number.NaN]) {
      localStorage.setItem(KEY, JSON.stringify({ kept: { a: [{ play: 'sendLess', for: 'reviewers', ground: '[1,2]', added: bad }] } }))
      expect(keptFor(initialBottleneck(), 'a')).toEqual([{ play: 'sendLess', for: 'reviewers', ground: '[1,2]' }])
    }
  })

  it('folds the card and remembers the fold; what was made the drawing’s own and what was asked are the session’s', () => {
    const store = useBottleneck.getState()
    store.foldCard(true)
    store.noteAdopted('oneMore')
    store.ask(4)
    store.ask(4)
    expect(useBottleneck.getState()).toMatchObject({ cardFolded: true, adopted: 'oneMore', asked: { of: 4, tick: 2 } })
    expect(initialBottleneck()).toMatchObject({ cardFolded: true, adopted: null, asked: null })
    expect(kept()).not.toHaveProperty('adopted')
    expect(kept()).not.toHaveProperty('cursor')
  })

  it('starts as new from what this build does not keep: not ours to trust', () => {
    for (const bad of ['{', '[]', '7', JSON.stringify({ aside: { a: 'oneMore', b: [3, '', 'x'.repeat(200)], c: ['ok', 'ok'] }, kept: { a: [{ play: 3, for: {}, ground: 4 }, { ground: '[]' }], b: 'no' }, cardFolded: 'yes' })]) {
      localStorage.setItem(KEY, bad)
      const read = initialBottleneck()
      expect(read.cardFolded).toBe(false)
      expect(Object.keys(read.aside).every((id) => read.aside[id].every((play) => typeof play === 'string' && play.length <= 80))).toBe(true)
    }
    expect(initialBottleneck().aside).toEqual({ c: ['ok'] })
    expect(initialBottleneck().kept).toEqual({ a: [{ play: null, for: null, ground: '[]' }] })
  })
})
