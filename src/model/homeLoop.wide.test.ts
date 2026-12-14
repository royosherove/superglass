import { describe, expect, it } from 'vitest'
import { createHomeLoop, homeLoopWide, homeLoopsOf, patchedHomeLoop, trueHomeLoop, withMember, withoutLostHomeLoops, withoutMember } from './homeLoop'
import { ringed } from './testing/homeLoops'
import type { ArchDocument, HomeLoop } from './types'

/** How wide a loop is (`wide`): half its width over half its length, above 0 and at most 1. */

/** The document of `ringed` whose loop holds this beside its keys. */
function holding(held: object, out: string[] = [], back: string[] = []): ArchDocument {
  const doc = ringed(out, back)
  doc.loops = { h1: { ...(doc.loops?.h1 as HomeLoop), ...held } }
  return doc
}
const read = (doc: ArchDocument): HomeLoop => homeLoopsOf(doc)[0]
const patched = (doc: ArchDocument, patch: Parameters<typeof patchedHomeLoop>[2]): HomeLoop => patchedHomeLoop(doc, 'h1', patch) as HomeLoop

describe('how wide a loop is', () => {
  it('a loop that says no width is the very object, with no key of its own, and answers none', () => {
    const doc = ringed()
    expect(Object.keys(read(doc))).toEqual(['id', 'home', 'end', 'color'])
    expect(homeLoopWide(read(doc))).toBeUndefined()
    expect(patchedHomeLoop(doc, 'h1', { wide: null })).toBe(read(doc))
  })

  it('the one question answers a number above 0 and at most 1, and none for whatever else memory holds', () => {
    for (const wide of [1, 0.5, 0.05, 0.000001]) expect(homeLoopWide(read(holding({ wide })))).toBe(wide)
    for (const held of [0, -0, -0.5, 1.000001, 2, Number.NaN, Number.POSITIVE_INFINITY, '0.5', null, [0.5], {}, true]) {
      expect(homeLoopWide(read(holding({ wide: held })))).toBeUndefined()
    }
  })

  it('a patch lays the width, and its key stands after the lists and before the texts', () => {
    const doc = holding({ outLabel: 'asks', hidden: 'back' }, ['p1'], ['p2'])
    const after = patched(doc, { wide: 1 })
    expect(after).toEqual({ ...read(doc), wide: 1 })
    expect(Object.keys(after)).toEqual(['id', 'home', 'end', 'color', 'out', 'back', 'wide', 'outLabel', 'hidden'])
  })

  it('null takes the width away and leaves no key', () => {
    const doc = holding({ wide: 0.5 }, ['p1'])
    const after = patched(doc, { wide: null })
    expect(after).toEqual({ id: 'h1', home: 'a', end: 'b', color: read(doc).color, out: ['p1'] })
    expect('wide' in after).toBe(false)
  })

  it('a patch that says the width that stands answers the very loop', () => {
    const doc = holding({ wide: 0.5 })
    expect(patchedHomeLoop(doc, 'h1', { wide: 0.5 })).toBe(read(doc))
  })

  it('a new colour, a text, a hidden trip, a new home or a new end leaves the width as it is', () => {
    const doc = holding({ wide: 0.05 }, ['p1'])
    for (const patch of [{ color: '#123456' }, { outLabel: 'asks' }, { hidden: 'out' as const }, { home: 'p2' }, { end: 'p3' }]) expect(patched(doc, patch).wide).toBe(0.05)
  })

  it('a loop turned round keeps its one width', () => {
    const doc = holding({ wide: 1 }, ['p1'], ['p2', 'p3'])
    expect(patched(doc, { home: 'b', end: 'a' })).toEqual({ id: 'h1', home: 'b', end: 'a', color: read(doc).color, out: ['p2', 'p3'], back: ['p1'], wide: 1 })
  })

  it('whatever makes a loop from a loop keeps the width: a shape put in, taken out, cut by the rule or lost by an edit', () => {
    const doc = holding({ wide: 0.3 }, ['p1'])
    expect(withMember(read(doc), 'p2', 'p1')).toEqual({ ...read(doc), out: ['p1', 'p2'] })
    expect(withoutMember(read(doc), 'p1')).toEqual({ id: 'h1', home: 'a', end: 'b', color: read(doc).color, wide: 0.3 })
    const cut = holding({ wide: 0.3 }, ['p1', 'z'])
    expect(trueHomeLoop(cut.nodes, cut.loops?.h1 as HomeLoop)).toEqual({ ...(cut.loops?.h1 as HomeLoop), out: ['p1'] })
    const { p1: _gone, ...rest } = doc.nodes
    expect(withoutLostHomeLoops(doc, { ...doc, nodes: rest }).loops?.h1).toEqual({ id: 'h1', home: 'a', end: 'b', color: read(doc).color, wide: 0.3 })
  })

  it('a new loop has the width it is given, and no key where it is given none', () => {
    const doc = ringed()
    expect(createHomeLoop(doc, { id: 'h2', home: 'p1', end: 'p2', color: '#123456', wide: 1, outLabel: 'asks' })).toEqual({ id: 'h2', home: 'p1', end: 'p2', color: '#123456', wide: 1, outLabel: 'asks' })
    expect(Object.keys(createHomeLoop(doc, { id: 'h2', home: 'p1', end: 'p2', color: '#123456' }) as HomeLoop)).toEqual(['id', 'home', 'end', 'color'])
  })

  it.each([0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY])('a width of %s makes no loop and changes none', (wide) => {
    expect(createHomeLoop(ringed(), { id: 'h2', home: 'p1', end: 'p2', wide })).toBeNull()
    expect(patchedHomeLoop(holding({ wide: 0.5 }), 'h1', { wide })).toBeNull()
  })

  it('a property that this build does not know stays on the loop through a join, a leave, a turn and a patch, after its own keys', () => {
    const doc = holding({ glow: 0.4, animate: 'march' }, ['p1'])
    const kept = { glow: 0.4, animate: 'march' }
    expect(withMember(read(doc), 'p2', 'p1')).toEqual({ ...read(doc), out: ['p1', 'p2'] })
    expect(withoutMember(read(doc), 'p1')).toEqual({ id: 'h1', home: 'a', end: 'b', color: read(doc).color, ...kept })
    expect(patched(doc, { home: 'b', end: 'a' })).toEqual({ id: 'h1', home: 'b', end: 'a', color: read(doc).color, back: ['p1'], ...kept })
    expect(Object.keys(patched(doc, { wide: 1, hidden: 'out' }))).toEqual(['id', 'home', 'end', 'color', 'out', 'wide', 'hidden', 'glow', 'animate'])
  })
})
