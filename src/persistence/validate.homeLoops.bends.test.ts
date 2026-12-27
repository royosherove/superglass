import { describe, expect, it } from 'vitest'
import { layoutHomeLoops } from '../geometry/homeLoopLayout'
import { HOME_LOOP_BEND_BY_MOST, HOME_LOOP_COLORS, homeLoopBends, homeLoopsOf, putHomeLoop } from '../model/homeLoop'
import { LIMITS, parseDocument, serializeDocument, WORLD } from '../model/validate'
import { expectSound, handwritten } from './testing/documents'
import type { Raw } from './testing/documents'

/** What a file may say as the points that bend a side of a loop (`outBends`, `backBends`), and what the reader does with the rest. */

const shape = (label: string, x = 0, layerId = 'l_1'): Raw => ({ layerId, kind: 'box', label, position: { x, z: 0 } })
const LAYERS = [{ id: 'l_1', name: 'l_1', visible: true, locked: false, color: '#5b8cff' }]
/** A file whose loop `h1` runs from `a` to `b` and says this beside them. */
const file = (says: Raw): Raw => handwritten({ layers: LAYERS, nodes: { a: shape('a'), b: shape('b', 500) }, loops: { h1: { home: 'a', end: 'b', color: HOME_LOOP_COLORS[0], ...says } } })
/** The loop `h1` as a file says it, key by key in the order of the file. */
const written = (text: string): Raw => (JSON.parse(text) as { loops: { h1: Raw } }).loops.h1
/** The points of a trip of the loop `h1` as a file says them. */
const bendsIn = (text: string, trip: 'out' | 'back'): unknown => Object.fromEntries(Object.entries(written(text)))[`${trip}Bends`]
/** The reader's sentences that are about a loop. */
const said = (warnings: readonly string[]) => warnings.filter((warning) => /loop/i.test(warning))
const BARE = [['id', 'h1'], ['home', 'a'], ['end', 'b'], ['color', HOME_LOOP_COLORS[0]]]
/** What the reader says of the list `outBends` of a loop that says this, and what the file then holds there. */
function read(outBends: unknown): { says: string[]; kept: unknown } {
  const { doc, warnings } = expectSound(file({ outBends }))
  expect(homeLoopsOf(doc)).toHaveLength(1)
  return { says: said(warnings), kept: bendsIn(serializeDocument(doc), 'out') }
}
const gone = (place: number, why: string) => `Loop "h1": point ${place} of "outBends" was removed: ${why}.`
/** A name that reaches the prototype of an object, made from its code points. */
const PROTO = String.fromCodePoint(95, 95, 112, 114, 111, 116, 111, 95, 95)
/** Six places of a side that stand 17 degrees apart: as many as a side holds. */
const SIX = [46, 63, 80, 97, 114, 131].map((degrees) => (1 - Math.cos((degrees * Math.PI) / 180)) / 2)

describe('the points of a loop, in a file', () => {
  it('are kept with no sentence, written after the width and before the texts, each as `at` then `by`, and the file is written the same again', () => {
    const { doc, warnings } = expectSound(file({ backLabel: 'answers', backBends: [{ by: 0.5, at: 0.5 }], wide: 0.4, outBends: [{ at: 0.3, by: 2 }, { at: 0.6, by: 1.5 }] }))
    expect(said(warnings)).toEqual([])
    const text = serializeDocument(doc)
    expect(Object.entries(written(text))).toEqual([...BARE, ['wide', 0.4], ['outBends', [{ at: 0.3, by: 2 }, { at: 0.6, by: 1.5 }]], ['backBends', [{ at: 0.5, by: 0.5 }]], ['backLabel', 'answers']])
    expect(JSON.stringify(bendsIn(text, 'back'))).toBe('[{"at":0.5,"by":0.5}]')
    const again = parseDocument(JSON.parse(text))
    expect([again.warnings, again.repairs, serializeDocument(again.doc)]).toEqual([[], 0, text])
  })

  it('a list is held in the order of `at`, with no sentence, and read again says nothing', () => {
    const { says, kept } = read([{ at: 0.7, by: 2 }, { at: 0.2, by: 3 }, { at: 0.45, by: 1 }])
    expect([says, kept]).toEqual([[], [{ at: 0.2, by: 3 }, { at: 0.45, by: 1 }, { at: 0.7, by: 2 }]])
  })

  it('a number written as a text is read as the number, with one sentence', () => {
    const { says, kept } = read([{ at: '0.5', by: 2 }])
    expect([says, kept]).toEqual([['Loop "h1": "at" of point 1 of "outBends" was the text "0.5", read as a number.'], [{ at: 0.5, by: 2 }]])
  })

  it('null and an empty list are a field left out: no sentence and no key', () => {
    for (const held of [null, []]) expect(read(held)).toEqual({ says: [], kept: undefined })
  })

  it.each<[string, unknown, string]>([
    ['a text', 'points', '"points"'],
    ['a number', 5, '5'],
    ['an object with a length', { length: 2, 0: { at: 0.5, by: 2 }, 1: { at: 0.3, by: 2 } }, 'an object'],
    ['true', true, 'true'],
  ])('what is no list (%s) is ignored with one sentence, and the loop is kept', (_, held, named) => {
    expect(read(held)).toEqual({ says: [`Loop "h1": "outBends" was ${named}, not a list of points; ignored.`], kept: undefined })
  })

  it.each<[string, unknown, string]>([
    ['null', null, 'it was empty, not a point'],
    ['a text', 'x', 'it was "x", not a point'],
    ['a number', 7, 'it was 7, not a point'],
    ['a list', [0.5, 2], 'it was a list, not a point'],
    ['`at` as true', { at: true, by: 2 }, 'its "at" was true, not a number'],
    ['`by` as true', { at: 0.4, by: true }, 'its "by" was true, not a number'],
    ['`at` as a text of no number', { at: 'half', by: 2 }, 'its "at" was "half", not a usable number'],
    ['no `by`', { at: 0.4 }, 'its "by" was empty, not a number'],
    ['`by` beyond every number', (JSON.parse('[{"at":0.4,"by":1e999}]') as unknown[])[0], 'its "by" was Infinity, not a usable number'],
    ['`at` of 0', { at: 0, by: 2 }, 'its "at" was 0, not from 0.1464 to 0.8536'],
    ['`at` below 0', { at: -0.5, by: 2 }, 'its "at" was -0.5, not from 0.1464 to 0.8536'],
    ['`at` past the side', { at: 0.9, by: 2 }, 'its "at" was 0.9, not from 0.1464 to 0.8536'],
    ['`by` of 0', { at: 0.4, by: 0 }, 'its "by" was 0, not above 0'],
    ['`by` below 0', { at: 0.4, by: -2 }, 'its "by" was -2, not above 0'],
    ['its numbers on its prototype alone', JSON.parse(`{"${PROTO}":{"at":0.4,"by":2}}`), 'its "at" was empty, not a number'],
  ])('an entry that is no point (%s) is left out with one sentence that names its list and its number, and the others stay', (_, entry, why) => {
    expect(read([{ at: 0.3, by: 2 }, entry, { at: 0.7, by: 3 }])).toEqual({ says: [gone(2, why)], kept: [{ at: 0.3, by: 2 }, { at: 0.7, by: 3 }] })
  })

  it('the same `at` twice, or two points too near each other: the earlier in the list stays', () => {
    expect(read([{ at: 0.5, by: 2 }, { at: 0.5, by: 3 }, { at: 0.3, by: 1 }, { at: 0.32, by: 1 }])).toEqual({
      says: [gone(2, 'it stands too near point 1 of the list'), gone(4, 'it stands too near point 3 of the list')],
      kept: [{ at: 0.3, by: 1 }, { at: 0.5, by: 2 }],
    })
  })

  it('a point is copied with its two numbers alone: what an entry holds beside them is dropped, also under a name that reaches a prototype', () => {
    const entry = JSON.parse(`{"at":0.5,"by":2,"glow":1,"${PROTO}":{"by":9},"constructor":{"at":1}}`) as unknown
    const { doc } = expectSound(file({ outBends: [entry] }))
    const [point] = homeLoopBends(homeLoopsOf(doc)[0], 'out')
    expect(point).toEqual({ at: 0.5, by: 2 })
    expect([Object.keys(point), Object.getPrototypeOf(point) === Object.prototype, point === entry]).toEqual([['at', 'by'], true, false])
    expect(({} as { by?: number }).by).toBeUndefined()
  })

  it('what memory holds in the place of a list is written as the points of the rule alone, and the file is read again with nothing to say', () => {
    const { doc } = expectSound(file({ outBends: [{ at: 0.3, by: 2 }] }))
    const holding = (held: unknown) => ({ ...doc, loops: { h1: { ...homeLoopsOf(doc)[0], outBends: held, backBends: held } } }) as typeof doc
    const cases: [unknown, unknown][] = [
      ['points', undefined],
      [['x', 5, null, { at: 0.5 }], undefined],
      [[{ at: 0.6, by: 2, more: 'kept?' }, { at: 0.3, by: 1.5 }, { at: 0.31, by: 9 }], [{ at: 0.3, by: 1.5 }, { at: 0.6, by: 2 }]],
    ]
    for (const [held, kept] of cases) {
      const text = serializeDocument(holding(held))
      expect([bendsIn(text, 'out'), bendsIn(text, 'back')]).toEqual([kept, kept])
      const again = parseDocument(JSON.parse(text))
      expect([again.warnings, again.repairs, serializeDocument(again.doc)]).toEqual([[], 0, text])
    }
  })

  it('a list of which nothing stands leaves no key, and the loop is kept', () => {
    expect(read(['x', { at: 2, by: 1 }])).toEqual({ says: [gone(1, 'it was "x", not a point'), gone(2, 'its "at" was 2, not from 0.1464 to 0.8536')], kept: undefined })
  })

  it('a list that claims 10,000 points is cut before anything is made of it: six entries are read and one sentence says so', () => {
    let asked = 0
    const huge = new Proxy(Array.from({ length: 10_000 }, (_, place) => ({ at: SIX[place % 6], by: 2 })), {
      get: (list, key) => {
        if (typeof key === 'string' && /^\d+$/.test(key)) asked++
        return Reflect.get(list, key) as unknown
      },
    })
    // Laid on the file after it is made, so that nothing has walked the list before the reader meets it.
    const raw = Object.assign(file({}), { loops: { h1: { home: 'a', end: 'b', color: HOME_LOOP_COLORS[0], backBends: huge } } })
    const { doc, warnings } = parseDocument(raw)
    expect(asked).toBe(LIMITS.loopBends)
    expect(said(warnings)).toEqual(['Loop "h1": "backBends" had 10,000 points; kept the first 6.'])
    expect(homeLoopBends(homeLoopsOf(doc)[0], 'back')).toHaveLength(6)
  })

  it.each(['sideBends', 'OutBends'])('a key that is no side (%s) is left out and said as any name that nobody knows', (name) => {
    const { doc, warnings } = expectSound(file({ [name]: [{ at: 0.5, by: 2 }] }))
    expect(said(warnings)).toEqual([`Ignored the unknown property "${name}" on a loop.`])
    expect(Object.entries(written(serializeDocument(doc)))).toEqual(BARE)
  })

  it('points on a loop that a rule removes are not read: no sentence of a point', () => {
    const { doc, warnings } = expectSound(handwritten({ layers: LAYERS, nodes: { a: shape('a') }, loops: { h1: { home: 'a', end: 'gone', color: HOME_LOOP_COLORS[0], outBends: ['x', { at: 9 }] } } }))
    expect(homeLoopsOf(doc)).toEqual([])
    expect(warnings.filter((warning) => /point|Bends/.test(warning))).toEqual([])
  })

  it('a ring round its pair keeps its points in the file and is laid as one that says none', () => {
    const upper = { id: 'l_2', name: 'l_2', visible: true, locked: false, color: '#5b8cff' }
    const ring = (says: Raw): Raw => handwritten({ layers: [...LAYERS, upper], nodes: { a: shape('a'), b: shape('b', 0, 'l_2') }, loops: { h1: { home: 'a', end: 'b', color: HOME_LOOP_COLORS[0], ...says } } })
    const { doc, warnings } = expectSound(ring({ outBends: [{ at: 0.5, by: 3 }] }))
    expect(said(warnings)).toEqual([])
    expect(bendsIn(serializeDocument(doc), 'out')).toEqual([{ at: 0.5, by: 3 }])
    expect(layoutHomeLoops(doc).get('h1')).toEqual(layoutHomeLoops(expectSound(ring({})).doc).get('h1'))
  })

  /** The reader's sentence of a `by` that it limited: the point of this place, from 1, of this list. */
  const limited = (place: number, list: string, was: string) => `Loop "h1": "by" of point ${place} of "${list}" was ${was}, limited to 1000000.`
  const LARGEST = '1.7976931348623157e+308'

  it.each<[string, unknown, string]>([
    ['the next number above the bound', 1000000.0000000001, '1000000.0000000001'],
    ['a number of 308 digits', JSON.parse('7'.repeat(308)), '7.777777777777778e+307'],
    ['the largest number', Number.MAX_VALUE, LARGEST],
    ['a text of 308 digits', '7'.repeat(308), `the text "${'7'.repeat(40)}…"`],
  ])('`by` at %s: the point stays at the bound with one sentence of one line, and the file written and opened again says nothing', (_, by, was) => {
    const { doc, warnings } = expectSound(file({ outBends: [{ at: 0.3, by: 2 }, { at: 0.6, by }] }))
    expect(said(warnings)).toEqual([limited(2, 'outBends', was)])
    expect(said(warnings)[0].length).toBeLessThanOrEqual(120)
    expect(said(warnings)[0]).not.toMatch(/[\r\n]/)
    const text = serializeDocument(doc)
    expect(bendsIn(text, 'out')).toEqual([{ at: 0.3, by: 2 }, { at: 0.6, by: HOME_LOOP_BEND_BY_MOST }])
    const again = parseDocument(text)
    expect([again.repairs, again.warnings, serializeDocument(again.doc)]).toEqual([0, [], text])
  })

  it('`by` at the bound is read with nothing to say', () => {
    expect(read([{ at: 0.5, by: 1_000_000 }])).toEqual({ says: [], kept: [{ at: 0.5, by: 1_000_000 }] })
  })

  it('twelve points above the bound on one loop: twelve sentences and no more, each point at the bound', () => {
    const six = SIX.map((at) => ({ at, by: Number.MAX_VALUE }))
    const { doc, warnings } = expectSound(file({ outBends: six, backBends: six }))
    expect(said(warnings)).toEqual(['outBends', 'backBends'].flatMap((list) => SIX.map((_, place) => limited(place + 1, list, LARGEST))))
    expect(homeLoopsOf(doc).flatMap((loop) => [...homeLoopBends(loop, 'out'), ...homeLoopBends(loop, 'back')].map((point) => point.by))).toEqual(Array.from({ length: 12 }, () => HOME_LOOP_BEND_BY_MOST))
  })

  it.each<[string, Raw, Raw, Raw]>([
    ['a loop of the least width', { wide: 0.000001 }, shape('a'), shape('b', 500)],
    ['a loop 100,000 long', {}, shape('a'), shape('b', 100_000)],
    ['a loop of the least width between the far corners of the world', { wide: 0.000001 }, { ...shape('a'), position: { x: -WORLD, z: -WORLD } }, { ...shape('b'), position: { x: WORLD, z: WORLD } }],
  ])('`by` at the largest number on %s: one sentence for each point, each point at the bound, and the loop lies as the one that holds the largest number, by finite numbers', (_, says, a, b) => {
    const raw = handwritten({ layers: LAYERS, nodes: { a, b }, loops: { h1: { home: 'a', end: 'b', color: HOME_LOOP_COLORS[0], ...says, outBends: [{ at: 0.5, by: Number.MAX_VALUE }], backBends: [{ at: 0.3, by: Number.MAX_VALUE }] } } })
    const { doc, warnings } = expectSound(raw)
    expect(said(warnings)).toEqual([limited(1, 'outBends', LARGEST), limited(1, 'backBends', LARGEST)])
    expect(homeLoopsOf(doc).map((loop) => [loop.outBends, loop.backBends])).toEqual([[[{ at: 0.5, by: HOME_LOOP_BEND_BY_MOST }], [{ at: 0.3, by: HOME_LOOP_BEND_BY_MOST }]]])
    const laid = layoutHomeLoops(doc).get('h1')
    const unlimited = { ...doc }
    putHomeLoop(unlimited, { ...homeLoopsOf(doc)[0], outBends: [{ at: 0.5, by: Number.MAX_VALUE }], backBends: [{ at: 0.3, by: Number.MAX_VALUE }] })
    expect(layoutHomeLoops(unlimited).get('h1')).toEqual(laid)
    const numbers = [laid?.rx, laid?.ry, laid?.bend?.longer, ...(laid?.bend?.knots ?? []).flatMap((knot) => [knot.a, knot.width])]
    expect(numbers.length).toBeGreaterThan(8)
    expect(numbers.every((one) => Number.isFinite(one))).toBe(true)
  })

  /** A file of as many loops as a document keeps, between 64 shapes in a row, each loop with these points on both of its sides. */
  function fullOfLoops(six: Raw[]): Raw {
    const count = 64
    const nodes = Object.fromEntries(Array.from({ length: count }, (_, at) => [`s${at}`, shape(`s${at}`, at * 200)]))
    const pairs = Array.from({ length: count }, (_, home) => Array.from({ length: count }, (_, end) => [home, end])).flat().filter(([home, end]) => home !== end).slice(0, LIMITS.loops)
    const loops = Object.fromEntries(pairs.map(([home, end], at) => [`m${at}`, { home: `s${home}`, end: `s${end}`, color: HOME_LOOP_COLORS[0], outBends: six, backBends: six }]))
    return handwritten({ layers: LAYERS, nodes, loops })
  }

  it(`${LIMITS.loops} loops whose twelve points all lie above the bound: each point stays at the bound, the list of sentences keeps its bound, and the file written and opened again says nothing`, () => {
    const { doc, warnings, repairs } = parseDocument(fullOfLoops(SIX.map((at) => ({ at, by: Number.MAX_VALUE }))))
    // Each of the 64 shapes of a file written by hand is one repair of its own.
    expect([warnings.length, repairs]).toEqual([LIMITS.warnings, 12 * LIMITS.loops + 64])
    expect(said(warnings).every((sentence) => sentence.endsWith(`was ${LARGEST}, limited to 1000000.`))).toBe(true)
    const points = homeLoopsOf(doc).flatMap((loop) => [...homeLoopBends(loop, 'out'), ...homeLoopBends(loop, 'back')])
    expect([points.length, points.every((point) => point.by === HOME_LOOP_BEND_BY_MOST)]).toEqual([12 * LIMITS.loops, true])
    const text = serializeDocument(doc)
    const again = parseDocument(JSON.parse(text))
    expect([again.warnings, again.repairs, serializeDocument(again.doc) === text]).toEqual([[], 0, true])
  })

  it(`${LIMITS.loops} loops with six points on each side are read with nothing to say and written the same again`, () => {
    const { doc, warnings } = parseDocument(fullOfLoops(SIX.map((at, place) => ({ at, by: 0.5 + place }))))
    expect([said(warnings), homeLoopsOf(doc).length]).toEqual([[], LIMITS.loops])
    const text = serializeDocument(doc)
    expect(homeLoopsOf(doc).every((loop) => homeLoopBends(loop, 'out').length === 6 && homeLoopBends(loop, 'back').length === 6)).toBe(true)
    const again = parseDocument(JSON.parse(text))
    expect([again.warnings, again.repairs, serializeDocument(again.doc) === text]).toEqual([[], 0, true])
  })
})
