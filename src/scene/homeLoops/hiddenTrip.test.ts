import { describe, expect, it } from 'vitest'
import { archHeights, passedHeights } from '../../geometry/homeLoopArch'
import type { LoopTrip } from '../../geometry/homeLoopArch'
import { layoutHomeLoops, shownSpans } from '../../geometry/homeLoopLayout'
import type { LaidHomeLoop } from '../../geometry/homeLoopLayout'
import { drawingOf, passing } from '../../geometry/testing/homeLoops'
import type { Placed } from '../../geometry/testing/homeLoops'
import { homeLoopsOf, patchedHomeLoop, putHomeLoop } from '../../model/homeLoop'
import type { HomeLoopTrip } from '../../model/homeLoop'
import type { ArchDocument } from '../../model/types'
import type { HeadPlacement } from '../edges/layout'
import { archedHomeLoop, drawnHomeLoop, HOME_LOOP_LOOK, lapSecondsOf, ringHeads, spanSegments, switchHeads, travellerAt } from './drawn'
import { createHomeLoopSheaves, loopsToDraw } from './sheaves'
import type { HomeLoopSheaves } from './sheaves'

/** A loop that hides one of its two trips: what is drawn of it in the flat view, in the 3D view and between the two, and what travels on it. */

const COLOR = '#41e0ff'
const BACKGROUND = '#101820'
const Y = HOME_LOOP_LOOK.lift
const TRIPS: readonly HomeLoopTrip[] = ['out', 'back']
/** The half of the ring that a trip of a loop is. */
const HALF: Record<HomeLoopTrip, LoopTrip> = { out: 'wayOut', back: 'wayBack' }
const other = (trip: HomeLoopTrip): HomeLoopTrip => (trip === 'out' ? 'back' : 'out')

/** The loop `h>e` of a drawing as it lies, with its two shapes and what the 3D view needs of it. */
function laidIn(doc: ArchDocument) {
  const laid = layoutHomeLoops(doc).get('h>e') as LaidHomeLoop
  const [home, end] = [doc.nodes.h, doc.nodes.e]
  const flat = (hidden?: HomeLoopTrip) => drawnHomeLoop(laid, home, end, COLOR, BACKGROUND, 0, hidden)
  const arched = (stands: HomeLoopTrip, hidden?: HomeLoopTrip) => archedHomeLoop(laid, home, end, COLOR, BACKGROUND, 0, archHeights(doc, laid), HALF[stands], passedHeights(doc, laid), hidden)
  return { doc, laid, home, end, spans: shownSpans(laid, home, end), flat, arched }
}

const SHAPES: Placed[] = [
  { id: 'h', x: 0, z: 0 },
  { id: 'e', x: 500, z: 0 },
  { id: 'p', x: 250, z: -200 },
  { id: 'q', x: 250, z: 200 },
]
/** A loop between two shapes that stand 500 apart on one layer. */
const plain = () => laidIn(drawingOf(SHAPES, [['h', 'e']]))
/** The same loop passing one shape on its trip out and one on its trip back. */
const through = () => laidIn(passing(passing(drawingOf(SHAPES, [['h', 'e']]), 'h>e', 'h', ['p']), 'h>e', 'e', ['q']))
/** The same loop with its end on a layer above. */
const across = () => laidIn(drawingOf([SHAPES[0], { ...SHAPES[1], layer: 'above' }], [['h', 'e']]))
/** A small shape that lies on the corner of a large one: the way out of their loop shows, and its way back never comes out from under them. */
const under = () => laidIn(drawingOf([{ id: 'h', x: 0, z: 0, width: 300, depth: 200 }, { id: 'e', x: 180, z: 60, width: 80, depth: 60 }], [['h', 'e']]))

const CASES = [
  ['between two shapes', plain],
  ['passing a shape on each trip', through],
  ['between two layers', across],
] as const

describe('a loop that hides a trip, in the flat view', () => {
  it.each(CASES)('%s: nothing of the hidden half is drawn, and the other half is drawn to the number', (_name, make) => {
    const { laid, spans, flat } = make()
    const whole = flat()
    expect(whole.segments.length).toBeGreaterThan(0)
    const [noOut, noBack] = [flat('out'), flat('back')]
    expect(noOut.segments).toEqual(spanSegments(laid, spans.wayBack, Y))
    expect(noBack.segments).toEqual(spanSegments(laid, spans.wayOut, Y))
    expect(noOut.heads).toEqual(ringHeads(laid, { wayOut: [], wayBack: spans.wayBack }, Y))
    expect(noBack.heads).toEqual(ringHeads(laid, { wayOut: spans.wayOut, wayBack: [] }, Y))
    expect([noOut.shown, noBack.shown]).toEqual([spans.wayBack, spans.wayOut])
    // The two halves together are the loop that hides nothing.
    expect([...noBack.segments, ...noOut.segments]).toEqual(whole.segments)
    expect([...noBack.heads, ...noOut.heads]).toEqual(whole.heads)
    expect([noOut.color, noOut.height]).toEqual([whole.color, whole.height])
  })

  it('a loop whose other half has nothing to draw is drawn whole', () => {
    const { spans, flat } = under()
    expect([spans.wayOut.length > 0, spans.wayBack]).toEqual([true, []])
    expect(flat('out')).toEqual(flat())
    expect(flat('back')).toEqual(flat())
  })
})

describe('a loop that hides a trip, in the 3D view', () => {
  const eachStanding = CASES.flatMap(([name, make]) => TRIPS.map((stands) => [name, stands, make] as const))

  it.each(eachStanding)('%s, the trip %s standing: with the other trip hidden its dashed line, its upright pieces and its arrowhead are gone and the arch is as it was', (_name, stands, make) => {
    const { arched } = make()
    const whole = arched(stands)
    const drawn = arched(stands, other(stands))
    expect(whole.shadow?.pieces.length).toBeGreaterThan(0)
    expect(drawn.segments).toEqual(whole.segments)
    expect(drawn.heads).toEqual(whole.heads.slice(-1))
    expect(drawn.shadow).toEqual({ pieces: [], color: whole.shadow?.color })
    expect(drawn.arch).toEqual({ ...whole.arch, floor: [] })
    expect([drawn.color, drawn.height]).toEqual([whole.color, whole.height])
  })

  it.each(eachStanding)('%s, the trip %s standing: with that trip hidden its arch, its hops and the arrowhead where it lands are gone and the dashed line is as it was', (_name, stands, make) => {
    const { arched, spans } = make()
    const whole = arched(stands)
    const drawn = arched(stands, stands)
    expect(whole.segments.length).toBeGreaterThan(0)
    expect(drawn.segments).toEqual([])
    expect(drawn.heads).toEqual(whole.heads.slice(0, -1))
    expect(drawn.shadow).toEqual(whole.shadow)
    expect(drawn.arch).toEqual({ ...whole.arch, away: true })
    expect(drawn.shown).toEqual(spans[HALF[other(stands)]])
  })

  it('a loop that hides nothing is drawn as it was, to the number', () => {
    for (const [, make] of CASES) for (const stands of TRIPS) expect(make().arched(stands, undefined)).toEqual(make().arched(stands))
  })

  it('a loop whose arch never comes out from under its shapes is drawn whole with the trip that lies hidden, and one whose lying trip has nothing to draw is drawn whole with its arch hidden', () => {
    const { arched, spans } = under()
    expect('arch' in arched('back')).toBe(false)
    expect(arched('back').segments.length).toBeGreaterThan(0)
    expect(arched('back', 'out')).toEqual(arched('back'))
    expect([spans.wayBack, 'arch' in arched('out')]).toEqual([[], true])
    expect(arched('out', 'out')).toEqual(arched('out'))
  })
})

describe('what travels on a loop that hides a trip', () => {
  const head = (): HeadPlacement => ({ kind: 'arrow', at: { x: 0, y: 0, z: 0 }, direction: { x: 0, y: 0, z: 0 }, length: 0, width: 0, thickness: 0 })
  /** Where a traveller stands at this place of the lap, or null where it is not drawn. */
  const at = (laid: LaidHomeLoop, drawn: ReturnType<typeof drawnHomeLoop>, place: number): HeadPlacement | null => {
    const stood = head()
    return travellerAt(laid, drawn.shown, place, drawn.height, stood, drawn.arch) ? stood : null
  }
  // The first half of a lap is the way out, the second the way back.
  const PLACE: Record<HomeLoopTrip, number> = { out: 0.25, back: 0.75 }

  it.each(TRIPS)('in the flat view an arrowhead travels the half that is drawn as it did, and none the hidden trip %s', (hidden) => {
    const { laid, flat } = plain()
    expect(at(laid, flat(), PLACE[hidden])).not.toBeNull()
    expect(at(laid, flat(hidden), PLACE[hidden])).toBeNull()
    expect(at(laid, flat(hidden), PLACE[other(hidden)])).toEqual(at(laid, flat(), PLACE[other(hidden)]))
  })

  it.each(TRIPS)('in the 3D view with the trip %s standing: none over an arch that is hidden, none on a dashed line that is hidden, and the other as it did', (stands) => {
    const { laid, arched } = plain()
    const whole = arched(stands)
    expect([at(laid, whole, PLACE.out), at(laid, whole, PLACE.back)].every((stood) => stood !== null)).toBe(true)
    const noArch = arched(stands, stands)
    expect(at(laid, noArch, PLACE[stands])).toBeNull()
    expect(at(laid, noArch, PLACE[other(stands)])).toEqual(at(laid, whole, PLACE[other(stands)]))
    const noLine = arched(stands, other(stands))
    expect(at(laid, noLine, PLACE[other(stands)])).toBeNull()
    expect(at(laid, noLine, PLACE[stands])).toEqual(at(laid, whole, PLACE[stands]))
  })

  it('the lap keeps its seconds: they are read from how the loop lies alone', () => {
    const doc = plain().doc
    const hidden = { ...doc, loops: { 'h>e': patchedHomeLoop(doc, 'h>e', { hidden: 'out' })! } }
    expect(lapSecondsOf(layoutHomeLoops(hidden).get('h>e') as LaidHomeLoop)).toBe(lapSecondsOf(plain().laid))
    expect(layoutHomeLoops(hidden).get('h>e')).toEqual(plain().laid)
  })
})

describe('a loop that hides a trip, in the arrays of the stage and between the two views', () => {
  const SLOTS = 12
  const take = (drawn: HomeLoopSheaves, doc: ArchDocument, arched: boolean): void => drawn.take(loopsToDraw(doc, layoutHomeLoops(doc), SLOTS, arched))
  /** The drawing with the trip that its loop hides changed. */
  const hiding = (doc: ArchDocument, hidden: HomeLoopTrip | 'none'): ArchDocument => {
    const next = { ...doc }
    putHomeLoop(next, patchedHomeLoop(doc, 'h>e', { hidden })!)
    return next
  }
  /** How many pieces of its line, arrowheads and pieces of its dashed line the stage draws of the loop. */
  const counts = (drawn: HomeLoopSheaves) => (({ pieces, heads, shadows }) => ({ pieces, heads, shadows }))(drawn.standing.get('h>e')!)

  it('a loop to draw carries the trip that its loop hides, and one that hides nothing has no such key', () => {
    const { doc } = plain()
    expect('hidden' in loopsToDraw(doc, layoutHomeLoops(doc), SLOTS)[0]).toBe(false)
    expect(loopsToDraw(hiding(doc, 'back'), layoutHomeLoops(doc), SLOTS)[0].hidden).toBe('back')
    expect(homeLoopsOf(hiding(doc, 'back'))[0].hidden).toBe('back')
  })

  it('a change of the hidden trip alone draws the loop anew at once, and a second take of the same loops writes nothing', () => {
    const { doc, flat } = plain()
    const drawn = createHomeLoopSheaves()
    take(drawn, doc, false)
    const whole = counts(drawn)
    const before = drawn.writes.points
    take(drawn, hiding(doc, 'out'), false)
    expect(drawn.writes.points).toBe(before + 1)
    expect(counts(drawn)).toEqual({ pieces: flat('out').segments.length / 2, heads: 1, shadows: 0 })
    const hidden = hiding(doc, 'out')
    take(drawn, hidden, false)
    take(drawn, hidden, false)
    expect(drawn.writes.points).toBe(before + 1)
    take(drawn, hiding(hidden, 'none'), false)
    expect(counts(drawn)).toEqual(whole)
  })

  it('in 3D the stage draws no piece of a hidden arch and no piece of a hidden dashed line, and every other loop as it did', () => {
    const doc = drawingOf([...SHAPES, { id: 'f', x: 0, z: 600 }], [['h', 'e'], ['h', 'f']])
    const drawn = createHomeLoopSheaves()
    take(drawn, doc, true)
    const whole = counts(drawn)
    const beside = { ...drawn.standing.get('h>f') }
    expect(whole.pieces * whole.shadows).toBeGreaterThan(0)
    // The usual arch is the way out.
    take(drawn, hiding(doc, 'out'), true)
    expect(counts(drawn)).toEqual({ pieces: 0, heads: 1, shadows: whole.shadows })
    take(drawn, hiding(doc, 'back'), true)
    expect(counts(drawn)).toEqual({ pieces: whole.pieces, heads: 1, shadows: 0 })
    expect(drawn.standing.get('h>f')).toEqual(beside)
  })

  it.each(TRIPS)('between the two views the arrowhead of the hidden trip %s is on its way in neither, and the other goes as it did', (stands) => {
    const { laid, home, end, arched } = plain()
    const whole = switchHeads(laid, home, end, arched(stands).arch, HALF[stands])
    const NONE = { lying: null, standing: null }
    expect(switchHeads(laid, home, end, arched(stands, stands).arch, HALF[stands], stands)).toEqual({ lies: whole.lies, rises: NONE })
    expect(switchHeads(laid, home, end, arched(stands, other(stands)).arch, HALF[stands], other(stands))).toEqual({ lies: NONE, rises: whole.rises })
  })

  it('a switch to the flat view and back writes the hidden half in no frame', () => {
    const { doc, flat } = plain()
    const drawn = createHomeLoopSheaves()
    take(drawn, hiding(doc, 'out'), true)
    const standing = counts(drawn)
    for (const share of [0.25, 0.5, 0.75]) {
      drawn.turn(share)
      expect(counts(drawn)).toEqual(standing)
    }
    drawn.turn(1)
    expect(counts(drawn).pieces).toBe(flat('out').segments.length / 2)
    drawn.turn(0)
    expect(counts(drawn)).toEqual(standing)
  })
})
