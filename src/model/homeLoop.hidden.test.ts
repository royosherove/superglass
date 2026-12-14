import { describe, expect, it } from 'vitest'
import { hiddenHomeLoopTrip, homeLoopTripShown, homeLoopsOf, patchedHomeLoop, trueHomeLoop, withMember, withoutLostHomeLoops, withoutMember } from './homeLoop'
import { ringed } from './testing/homeLoops'
import type { ArchDocument, HomeLoop } from './types'

/** The trip of a loop that is not drawn (`hidden`). */

/** The document of `ringed` whose loop hides this trip. */
function hiding(hidden: HomeLoop['hidden'], out: string[] = [], back: string[] = []): ArchDocument {
  const doc = ringed(out, back)
  doc.loops = { h1: { ...(doc.loops?.h1 as HomeLoop), hidden } }
  return doc
}
const read = (doc: ArchDocument): HomeLoop => homeLoopsOf(doc)[0]

describe('the trip of a loop that is hidden', () => {
  it('a loop that says nothing shows both trips and is the very object, with no key of its own', () => {
    const doc = ringed()
    expect(read(doc)).toBe(doc.loops?.h1)
    expect(Object.keys(read(doc))).toEqual(['id', 'home', 'end', 'color'])
    expect([homeLoopTripShown(read(doc), 'out'), homeLoopTripShown(read(doc), 'back'), hiddenHomeLoopTrip(read(doc))]).toEqual([true, true, undefined])
  })

  it('the one question says which trip is shown, and what is no trip hides nothing', () => {
    expect([homeLoopTripShown(read(hiding('out')), 'out'), homeLoopTripShown(read(hiding('out')), 'back'), hiddenHomeLoopTrip(read(hiding('out')))]).toEqual([false, true, 'out'])
    expect([homeLoopTripShown(read(hiding('back')), 'out'), homeLoopTripShown(read(hiding('back')), 'back'), hiddenHomeLoopTrip(read(hiding('back')))]).toEqual([true, false, 'back'])
    for (const held of ['both', 'OUT', 7, ['out'], null, {}]) {
      const loop = read(hiding(held as HomeLoop['hidden']))
      expect([homeLoopTripShown(loop, 'out'), homeLoopTripShown(loop, 'back'), hiddenHomeLoopTrip(loop)]).toEqual([true, true, undefined])
    }
  })

  it('a patch hides a trip, hides the other, and shows both again with the word none', () => {
    const doc = ringed(['p1'], ['p2'])
    const hidden = patchedHomeLoop(doc, 'h1', { hidden: 'back' }) as HomeLoop
    expect(hidden).toEqual({ ...read(doc), hidden: 'back' })
    doc.loops = { h1: hidden }
    expect(patchedHomeLoop(doc, 'h1', { hidden: 'out' })).toEqual({ ...hidden, hidden: 'out' })
    const shown = patchedHomeLoop(doc, 'h1', { hidden: 'none' }) as HomeLoop
    expect(shown).toEqual(read(ringed(['p1'], ['p2'])))
    expect('hidden' in shown).toBe(false)
  })

  it('a patch that changes nothing answers the very loop', () => {
    const doc = hiding('out')
    expect(patchedHomeLoop(doc, 'h1', { hidden: 'out' })).toBe(read(doc))
    expect(patchedHomeLoop(doc, 'h1', { color: read(doc).color })).toBe(read(doc))
    const plain = ringed()
    expect(patchedHomeLoop(plain, 'h1', { hidden: 'none' })).toBe(read(plain))
  })

  it('a new colour, a new home or a new end alone leaves the hidden trip', () => {
    const doc = hiding('back', ['p1'])
    expect(patchedHomeLoop(doc, 'h1', { color: '#123456' })?.hidden).toBe('back')
    expect(patchedHomeLoop(doc, 'h1', { home: 'p2' })?.hidden).toBe('back')
    expect(patchedHomeLoop(doc, 'h1', { end: 'p3' })?.hidden).toBe('back')
  })

  it('a loop turned round keeps the same half of its ring hidden: the field changes with the lists', () => {
    const doc = hiding('out', ['p1'], ['p2', 'p3'])
    expect(patchedHomeLoop(doc, 'h1', { home: 'b', end: 'a' })).toEqual({ id: 'h1', home: 'b', end: 'a', color: read(doc).color, out: ['p2', 'p3'], back: ['p1'], hidden: 'back' })
    const back = hiding('back')
    expect(patchedHomeLoop(back, 'h1', { home: 'b', end: 'a' })?.hidden).toBe('out')
    expect('hidden' in (patchedHomeLoop(ringed(), 'h1', { home: 'b', end: 'a' }) as HomeLoop)).toBe(false)
  })

  it('a patch that turns the loop round and names a trip names it as the turned loop has it', () => {
    const doc = hiding('out', ['p1'])
    expect(patchedHomeLoop(doc, 'h1', { home: 'b', end: 'a', hidden: 'out' })).toMatchObject({ home: 'b', back: ['p1'], hidden: 'out' })
    expect('hidden' in (patchedHomeLoop(doc, 'h1', { home: 'b', end: 'a', hidden: 'none' }) as HomeLoop)).toBe(false)
  })

  it('whatever makes a loop from a loop keeps the hidden trip: a shape put in, taken out, cut by the rule or lost by an edit', () => {
    const doc = hiding('back', ['p1'])
    expect(withMember(read(doc), 'p2', 'p1')).toEqual({ ...read(doc), out: ['p1', 'p2'] })
    expect(withoutMember(read(doc), 'p1')).toEqual({ id: 'h1', home: 'a', end: 'b', color: read(doc).color, hidden: 'back' })
    const cut = hiding('out', ['p1', 'z'])
    expect(trueHomeLoop(cut.nodes, cut.loops?.h1 as HomeLoop)).toEqual({ ...(cut.loops?.h1 as HomeLoop), out: ['p1'] })
    const { p1: _gone, ...rest } = doc.nodes
    const after = withoutLostHomeLoops(doc, { ...doc, nodes: rest })
    expect(after.loops?.h1).toEqual({ id: 'h1', home: 'a', end: 'b', color: read(doc).color, hidden: 'back' })
  })
})
