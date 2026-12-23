import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ArchDocument, ID, SankeyHand, Vec2 } from '../model/types'
import { parseDocument, serializeDocument } from '../model/validate'
import { hundredth, sankeyLaid, sankeysForgotten } from './sankeyLaid'
import * as layoutFile from './sankeyLayout'
import { withBarsInHand, withSankeysSettled } from './sankeySettle'
import { moved, opened } from './testing/sankeys'
import { columnOf, fedOf, followedIn, saidByHand, seeded } from './testing/sankeysByHand'

/**
 * Bars of a Sankey that a hand holds where they cannot stay: the release puts them back, and until then every
 * other bar is laid where it lay when the hand took hold, with its bands as they hung.
 */

vi.mock('./sankeyLayout', async (original) => {
  const file = await original<typeof layoutFile>()
  return { ...file, sankeyLayout: vi.fn(file.sankeyLayout) }
})
const layouts = vi.mocked(layoutFile.sankeyLayout)

const laidOf = (doc: ArchDocument) => sankeyLaid(doc, 'sk1')!
const entries = (doc: ArchDocument): Record<ID, SankeyHand> | undefined => doc.sankeys!.sk1.hand
const bandOf = (bar: ID): ID => `e-hub-${bar}`

/** The bars out of hand that the laying of a drawing lays elsewhere than they stand in it. */
function laidElsewhere(doc: ArchDocument, inHand: readonly ID[]): ID[] {
  const { sankey, layout } = laidOf(doc)
  return [...layout.bars].flatMap(([id, place]) => {
    const stands = doc.nodes[id].position
    const lies = { x: hundredth(sankey.at.x + place.x), z: hundredth(sankey.at.z + place.z) }
    return inHand.includes(id) || (lies.x === stands.x && lies.z === stands.z) ? [] : [id]
  })
}

/** Where the laying of a drawing ends the bands of its fed bars that are out of hand. */
function endsOutOfHand(doc: ArchDocument, inHand: readonly ID[]): Record<ID, { from: Vec2; to: Vec2 }> {
  const { layout } = laidOf(doc)
  return Object.fromEntries(fedOf(doc).flatMap(({ id }) => (inHand.includes(id) ? [] : [[bandOf(id), { from: layout.bands.get(bandOf(id))!.from, to: layout.bands.get(bandOf(id))!.to }]])))
}

/** Whether the release of a drawing under the hand leaves these bars where they stood and the record saying what it said. */
function goesBack(start: ArchDocument, held: ArchDocument, bars: readonly ID[]): boolean {
  const after = withSankeysSettled(start, held, true)
  return bars.every((bar) => after.nodes[bar].position.x === start.nodes[bar].position.x && after.nodes[bar].position.z === start.nodes[bar].position.z) && JSON.stringify(entries(after)) === JSON.stringify(entries(start))
}

/** What the laying says of a drawing under the hand, asked as the stage asks: right after the step. */
interface Step {
  held: ArchDocument
  /** The bars out of hand that are laid elsewhere than they stand. */
  elsewhere: ID[]
  ends: ReturnType<typeof endsOutOfHand>
  /** Whether the release of this very step would put the bars in hand back: asked last, a release forgets the laying. */
  back: boolean
}

/** Each of so many equal steps of a hand that takes these bars as far as `whole`. */
function heldInSteps(start: ArchDocument, bars: readonly ID[], whole: Vec2, steps = 3): Step[] {
  const taken: Step[] = []
  for (let nth = 1; nth <= steps; nth++) {
    const before = taken[taken.length - 1]?.held ?? start
    const to = (bar: ID): Vec2 => ({ x: hundredth(start.nodes[bar].position.x + (whole.x * nth) / steps), z: hundredth(start.nodes[bar].position.z + (whole.z * nth) / steps) })
    const nodes = { ...before.nodes }
    for (const bar of bars) nodes[bar] = { ...nodes[bar], position: to(bar) }
    const held = withBarsInHand(start, { ...before, nodes })
    taken.push({ held, elsewhere: laidElsewhere(held, bars), ends: endsOutOfHand(held, bars), back: goesBack(start, held, bars) })
  }
  return taken
}

/** Nine bars of one length that one bar feeds, from the top. */
let column: ArchDocument
let fed: ReturnType<typeof fedOf>
/** How far across the flow one slot of the column lies from the next. */
let slot: number
/** A step that takes a fed bar out of its lane to where the band that feeds it has too little room, past the middle of the second bar below it. */
let tooNear: Vec2

beforeEach(() => {
  column = columnOf(9, 720)
  fed = fedOf(column)
  slot = fed[1].z - fed[0].z
  const { layout, thickness } = laidOf(column)
  tooNear = { x: hundredth(layout.bars.get('hub')!.x - layout.bars.get(fed[0].id)!.x + thickness + 6), z: hundredth(1.6 * slot) }
})

/** The column with its second bar aside by hand, followed, and its seventh waiting on its slot with an entry that says a place over the second: typed with both marks, as a file says them. */
function withAWaitingBar(): { start: ArchDocument; waiting: ID; over: Vec2 } {
  const [aside, waiting] = [fed[1].id, fed[6].id]
  const over = { x: 80, z: hundredth(fed[1].z - fed[6].z + 3) }
  const atRest = opened(saidByHand(column, { [aside]: { x: 80 }, [waiting]: over }, [aside]))
  const start = parseDocument(followedIn(serializeDocument(atRest), { [aside]: true, [waiting]: false })).doc
  return { start, waiting, over }
}

describe('a bar held where it cannot stay', () => {
  it('leaves every other bar laid where it stands, and its bands ending where they ended, at each step that takes a waiting bar to the place of its entry', () => {
    const { start, waiting, over } = withAWaitingBar()
    const ends = endsOutOfHand(start, [waiting])
    const steps = heldInSteps(start, [waiting], over)
    expect(steps[2].back).toBe(true)
    expect(steps.map((step) => step.elsewhere.length)).toEqual([0, 0, 0])
    for (const step of steps) expect(step.ends).toEqual(ends)
  })

  it.each([
    { what: 'no entry', aside: 0, from: (): ArchDocument => column },
    { what: 'an entry that says a place and not whether it is followed', aside: 90, from: (bar: ID): ArchDocument => opened(saidByHand(column, { [bar]: { x: 90 } })) },
  ])('leaves every other bar laid where it stands at each step: a bar with $what', ({ aside, from }) => {
    const bar = fed[3].id
    const start = from(bar)
    const whole = { x: tooNear.x - aside, z: tooNear.z }
    const ends = endsOutOfHand(start, [bar])
    const steps = heldInSteps(start, [bar], whole)
    expect(steps[2].back).toBe(true)
    expect(steps.map((step) => step.elsewhere.length)).toEqual([0, 0, 0])
    expect(steps[2].ends).toEqual(ends)
  })

  it('leaves a third bar and its band where they were while two bars in one hand are held past it', () => {
    const [one, other, third] = [fed[2].id, fed[3].id, fed[4].id]
    const end = endsOutOfHand(column, [one, other])[bandOf(third)]
    const steps = heldInSteps(column, [one, other], tooNear)
    expect(steps[2].back).toBe(true)
    expect(steps.map((step) => step.elsewhere)).toEqual([[], [], []])
    expect(steps[2].ends[bandOf(third)]).toEqual(end)
  })

  it('ends the bands of the bar in hand where they ended when the hand took hold: where the release puts the bar back', () => {
    const bar = fed[3].id
    const hung = laidOf(column).layout.bands.get(bandOf(bar))
    const held = withBarsInHand(column, moved(column, [bar], tooNear))
    expect(laidOf(held).layout.bands.get(bandOf(bar))).toEqual(hung)
  })
})

describe('a bar held where it can stay', () => {
  it('is laid where the hand has it, at a place that is followed', () => {
    const bar = fed[3].id
    const aside = { x: 70, z: hundredth(0.4 * slot) }
    const held = withBarsInHand(column, moved(column, [bar], aside))
    expect(entries(held)).toEqual({ [bar]: aside })
    expect(laidElsewhere(held, [])).toEqual([])
  })

  it('changes places with the neighbour that it passed in the lane of its column: that neighbour is laid a slot on while the hand holds', () => {
    const [bar, neighbour] = [fed[3].id, fed[4].id]
    const slotOfBar = laidOf(column).layout.bars.get(bar)!.z
    const held = withBarsInHand(column, moved(column, [bar], { x: 0, z: hundredth(1.2 * slot) }))
    expect(laidElsewhere(held, [bar])).toEqual([neighbour])
    expect(laidOf(held).layout.bars.get(neighbour)!.z).toBe(slotOfBar)
  })

})

describe('a drawing in which more changed than the bar that is held where it cannot stay', () => {
  const bar = (): ID => fed[3].id
  const last = (): ID => fed[7].id
  const lastLies = (doc: ArchDocument) => laidOf(doc).layout.bars.get(last())!
  const heldTooNear = (): ArchDocument => withBarsInHand(column, moved(column, [bar()], tooNear))

  it('is laid as it stands where a band changed its amount meanwhile', () => {
    const { length } = lastLies(column)
    const held = heldTooNear()
    const thicker = withBarsInHand(column, { ...held, edges: { ...held.edges, [bandOf(last())]: { ...held.edges[bandOf(last())], value: 4 } } })
    expect(lastLies(thicker).length).toBeGreaterThan(length)
  })

  it('is laid as it stands where a step that is no hand\'s moved another bar up its column meanwhile', () => {
    const { z } = lastLies(column)
    const both = withBarsInHand(column, moved(heldTooNear(), [last()], { x: 0, z: hundredth(-2.2 * slot) }), new Set([bar()]))
    expect(lastLies(both).z).toBeLessThan(z)
  })

  it('is laid as it stands where the record says another frame meanwhile', () => {
    const { z } = lastLies(column)
    const held = heldTooNear()
    const wider = withBarsInHand(column, { ...held, sankeys: { sk1: { ...held.sankeys!.sk1, across: 900 } } })
    expect(lastLies(wider).z).toBeGreaterThan(z)
  })
})

describe('what is remembered for the drawing under the hand', () => {
  let start: ArchDocument
  let held: ArchDocument
  const bar = (): ID => fed[3].id
  /** Where every bar of a drawing is laid, and where each band ends. */
  const lies = (doc: ArchDocument): unknown => ({ bars: [...laidOf(doc).layout.bars], bands: [...laidOf(doc).layout.bands] })

  beforeEach(() => {
    start = column
    held = withBarsInHand(start, moved(start, [bar()], tooNear))
    laidOf(held)
  })

  it('does not answer for the drawing of the start, which is what Escape gives back: it is laid as before the hand took hold', () => {
    const before = lies(columnOf(9, 720))
    expect(held.sankeys).toBe(start.sankeys)
    expect(lies(start)).toEqual(before)
    expect(laidElsewhere(start, [])).toEqual([])
  })

  it('does not answer after the release: every bar is laid where it stands and the drawing is that of the start', () => {
    const after = withSankeysSettled(start, held, true)
    expect(after).toEqual(start)
    expect(laidElsewhere(after, [])).toEqual([])
  })

  it('does not answer for tables that were changed in place since and then forgotten, as an operation does: they are laid as they are now', () => {
    const long = laidOf(held).layout.bars.get(fed[7].id)!.length
    held.edges[bandOf(fed[7].id)].value = 4
    sankeysForgotten(held)
    expect(laidOf(held).layout.bars.get(fed[7].id)!.length).toBeGreaterThan(long)
  })

  it('gives the same drawing under the hand to a step that is asked again with its own answer', () => {
    expect(withBarsInHand(start, held)).toBe(held)
    expect(laidElsewhere(held, [bar()])).toEqual([])
  })
})

describe('what a hold that goes back costs', () => {
  it('asks one layout for the step and none for whoever asks the laying of the drawing under the hand after it', () => {
    const bar = fed[3].id
    const first = withBarsInHand(column, moved(column, [bar], { x: tooNear.x / 2, z: tooNear.z / 2 }))
    layouts.mockClear()
    const held = withBarsInHand(column, moved(first, [bar], { x: tooNear.x / 2, z: tooNear.z / 2 }))
    const forTheStep = layouts.mock.calls.length
    laidOf(held)
    expect([forTheStep, layouts.mock.calls.length - forTheStep]).toEqual([1, 0])
  })
})

describe('300 columns that follow from a seed, with marks typed in both senses', () => {
  /** A column of 6 to 14 bars with one to three entries, a slot of another bar or a free place aside, each typed with a mark by chance; then one or two bars and the place that a hand takes them to. */
  function seededHold(seed: number): { start: ArchDocument; bars: ID[]; whole: Vec2 } {
    const next = seeded(seed)
    const whole = (least: number, most: number): number => least + Math.floor(next() * (most - least + 1))
    const made = columnOf(whole(6, 14), 100 * whole(3, 9))
    const bars = fedOf(made)
    const step = bars[1].z - bars[0].z
    const hand: Record<ID, SankeyHand> = {}
    for (let more = whole(1, 3); more > 0; more--) {
      const [bar, other] = [bars[whole(0, bars.length - 1)], bars[whole(0, bars.length - 1)]]
      const [x, z] = next() < 0.5 ? [0, hundredth(other.z - bar.z)] : [40 + 10 * whole(0, 6), hundredth(other.z - bar.z + whole(-4, 4))]
      if (x !== 0 || z !== 0) hand[bar.id] = { ...(x !== 0 && { x }), ...(z !== 0 && { z }) }
    }
    const standing = Object.keys(hand).filter(() => next() < 0.5)
    const marks = Object.fromEntries(Object.keys(hand).flatMap((bar) => (next() < 0.7 ? [[bar, next() < 0.5]] : [])))
    // The typed file is opened as the app opens it: settled once, whatever its marks say.
    const start = Object.keys(hand).length > 0 ? opened(parseDocument(followedIn(serializeDocument(opened(saidByHand(made, hand, standing))), marks)).doc) : made
    const first = whole(0, bars.length - 1)
    const inHand = next() < 0.5 ? [bars[first].id] : [bars[first].id, bars[(first + 1) % bars.length].id]
    // Three holds of five end near the bar that feeds the column, where a band has too little room.
    const along = next() < 0.6 ? -548 - 30 * next() : -300 + 420 * next()
    return { start, bars: inHand, whole: { x: hundredth(along), z: hundredth((next() * 6 - 3) * step) } }
  }

  it('lay every bar out of hand where it stands at each step whose release would put the bars in hand back', () => {
    const elsewhere: string[] = []
    let goBack = 0
    for (let seed = 1; seed <= 300; seed++) {
      const { start, bars, whole } = seededHold(seed)
      heldInSteps(start, bars, whole).forEach((step, nth) => {
        if (!step.back) return
        goBack++
        if (step.elsewhere.length > 0) elsewhere.push(`seed ${seed}, step ${nth + 1}`)
      })
    }
    expect(elsewhere).toEqual([])
    expect(goBack).toBeGreaterThan(100)
  })
})
