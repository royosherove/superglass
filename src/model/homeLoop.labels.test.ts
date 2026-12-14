import { describe, expect, it } from 'vitest'
import { createHomeLoop, homeLoopLabel, homeLoopLabelPatch, homeLoopsOf, patchedHomeLoop, trueHomeLoop, withMember, withoutLostHomeLoops, withoutMember } from './homeLoop'
import { ringed } from './testing/homeLoops'
import type { ArchDocument, HomeLoop } from './types'

/** The two texts of a loop: one on its way out (`outLabel`), one on its way back (`backLabel`). */

/** The document of `ringed` whose loop says these texts. */
function saying(said: Pick<HomeLoop, 'outLabel' | 'backLabel'>, out: string[] = [], back: string[] = []): ArchDocument {
  const doc = ringed(out, back)
  doc.loops = { h1: { ...(doc.loops?.h1 as HomeLoop), ...said } }
  return doc
}
const read = (doc: ArchDocument): HomeLoop => homeLoopsOf(doc)[0]
const BOTH = { outLabel: 'asks', backLabel: 'answers' }

describe('the two texts of a loop', () => {
  it('a loop that says nothing is the very object, with no key of its own, and answers no text', () => {
    const doc = ringed()
    expect(read(doc)).toBe(doc.loops?.h1)
    expect(Object.keys(read(doc))).toEqual(['id', 'home', 'end', 'color'])
    expect([homeLoopLabel(read(doc), 'out'), homeLoopLabel(read(doc), 'back')]).toEqual([undefined, undefined])
    expect(patchedHomeLoop(doc, 'h1', { outLabel: null, backLabel: '  ' })).toBe(read(doc))
  })

  it('the one question says the text of each trip, and what is no text says nothing', () => {
    expect([homeLoopLabel(read(saying(BOTH)), 'out'), homeLoopLabel(read(saying(BOTH)), 'back')]).toEqual(['asks', 'answers'])
    for (const held of ['', '  \n', 7, ['asks'], null, {}]) {
      expect(homeLoopLabel(read(saying({ outLabel: held as string })), 'out')).toBeUndefined()
    }
  })

  it('a patch lays a text on one trip and leaves the other; the keys stand after the lists', () => {
    const doc = ringed(['p1'], ['p2'])
    const out = patchedHomeLoop(doc, 'h1', homeLoopLabelPatch('out', 'asks')) as HomeLoop
    expect(out).toEqual({ ...read(doc), outLabel: 'asks' })
    doc.loops = { h1: out }
    const both = patchedHomeLoop(doc, 'h1', homeLoopLabelPatch('back', 'answers\ntwice')) as HomeLoop
    expect(Object.entries(both).slice(4)).toEqual([['out', ['p1']], ['back', ['p2']], ['outLabel', 'asks'], ['backLabel', 'answers\ntwice']])
  })

  it.each([null, '', '   ', '\n\t'])('a text that is %j takes the text of that trip away and leaves no key', (empty) => {
    const doc = saying(BOTH, ['p1'])
    const after = patchedHomeLoop(doc, 'h1', { backLabel: empty }) as HomeLoop
    expect(after).toEqual({ id: 'h1', home: 'a', end: 'b', color: read(doc).color, out: ['p1'], outLabel: 'asks' })
    expect('backLabel' in after).toBe(false)
  })

  it('a patch that says the texts that stand answers the very loop', () => {
    const doc = saying(BOTH)
    expect(patchedHomeLoop(doc, 'h1', { ...BOTH })).toBe(read(doc))
  })

  it('a new colour, a new home or a new end alone leaves both texts where they are', () => {
    const doc = saying(BOTH, ['p1'])
    for (const patch of [{ color: '#123456' }, { home: 'p2' }, { end: 'p3' }]) expect(patchedHomeLoop(doc, 'h1', patch)).toMatchObject(BOTH)
  })

  it('a loop turned round swaps its two texts with its two lists, so each stays on its stretch of the ring', () => {
    const doc = saying(BOTH, ['p1'], ['p2', 'p3'])
    expect(patchedHomeLoop(doc, 'h1', { home: 'b', end: 'a' })).toEqual({ id: 'h1', home: 'b', end: 'a', color: read(doc).color, out: ['p2', 'p3'], back: ['p1'], outLabel: 'answers', backLabel: 'asks' })
    const one = patchedHomeLoop(saying({ outLabel: 'asks' }), 'h1', { home: 'b', end: 'a' }) as HomeLoop
    expect([one.backLabel, 'outLabel' in one]).toEqual(['asks', false])
  })

  it('a text sent with the turn is laid on the trip of the turned loop, after the swap', () => {
    const doc = saying(BOTH)
    expect(patchedHomeLoop(doc, 'h1', { home: 'b', end: 'a', outLabel: 'new' })).toMatchObject({ home: 'b', outLabel: 'new', backLabel: 'asks' })
    const cleared = patchedHomeLoop(doc, 'h1', { home: 'b', end: 'a', backLabel: null }) as HomeLoop
    expect([cleared.outLabel, 'backLabel' in cleared]).toEqual(['answers', false])
  })

  it('whatever makes a loop from a loop keeps both texts: a shape put in, taken out, cut by the rule or lost by an edit', () => {
    const doc = saying(BOTH, ['p1'])
    expect(withMember(read(doc), 'p2', 'p1')).toEqual({ ...read(doc), out: ['p1', 'p2'] })
    expect(withoutMember(read(doc), 'p1')).toEqual({ id: 'h1', home: 'a', end: 'b', color: read(doc).color, ...BOTH })
    const cut = saying(BOTH, ['p1', 'z'])
    expect(trueHomeLoop(cut.nodes, cut.loops?.h1 as HomeLoop)).toEqual({ ...(cut.loops?.h1 as HomeLoop), out: ['p1'] })
    const { p1: _gone, ...rest } = doc.nodes
    expect(withoutLostHomeLoops(doc, { ...doc, nodes: rest }).loops?.h1).toEqual({ id: 'h1', home: 'a', end: 'b', color: read(doc).color, ...BOTH })
  })

  it('a hidden trip stands after the texts, and both are kept together', () => {
    const doc = saying(BOTH)
    expect(Object.keys(patchedHomeLoop(doc, 'h1', { hidden: 'back' }) as HomeLoop)).toEqual(['id', 'home', 'end', 'color', 'outLabel', 'backLabel', 'hidden'])
  })

  it('a new loop says the texts it is given, and none where they are blank', () => {
    const doc = ringed()
    expect(createHomeLoop(doc, { id: 'h2', home: 'p1', end: 'p2', color: '#123456', outLabel: 'asks', backLabel: ' ' })).toEqual({ id: 'h2', home: 'p1', end: 'p2', color: '#123456', outLabel: 'asks' })
    expect(Object.keys(createHomeLoop(doc, { id: 'h2', home: 'p1', end: 'p2', color: '#123456' }) as HomeLoop)).toEqual(['id', 'home', 'end', 'color'])
  })
})
