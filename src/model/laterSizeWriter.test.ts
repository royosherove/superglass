import { produce } from 'immer'
import { describe, expect, it } from 'vitest'
import { editFromPhase } from './phaseEdit'
import { shapeAsOf } from './phases'
import { FIXTURE_PHASES, FIXTURE_TURNED, phasesFixture, phasesFixtureTurned } from './phasesFixture'
import { becoming } from './testing/phaseEdits'
import type { ArchDocument, ID, LaterShape, NodeItem, Size3 } from './types'
import { parseDocument, serializeDocument } from './validate'

/*
 * A size from a later phase on, where it is written and where it is settled. The drawing is the fixture of
 * three phases; the shape is one that the first phase draws, and `OTHER_SORT` is the ready-made shape that the
 * fixture turns it into.
 */

const [FIRST, SECOND, THIRD] = Object.values(FIXTURE_PHASES)
const SHAPE = FIXTURE_TURNED.shape
const OTHER_SORT = { concept: FIXTURE_TURNED.later[0].concept }
const OWN = phasesFixture().nodes[SHAPE].size
/** The size that the other sort makes of the shape, and a measure in which it is not the shape's own. */
const MADE = shapeAsOf(phasesFixtureTurned(), phasesFixtureTurned().nodes[SHAPE], SECOND).size
const MEASURE = (Object.keys(OWN) as Array<keyof Size3>).find((key) => OWN[key] !== MADE[key]) as keyof Size3
const WIDE = OWN.width + 40

type Recipe = (draft: ArchDocument) => void

const under = (file: ArchDocument, phase: ID | null, recipe: Recipe) => editFromPhase(file, phase, (drawn) => produce(drawn, recipe))

const resized =
  (id: ID, size: Partial<Size3>): Recipe =>
  (draft) => {
    Object.assign(draft.nodes[id].size, size)
  }

/** The fixture in which the shape says this under `later`. */
function saying(later: LaterShape[]): ArchDocument {
  const doc = phasesFixture()
  doc.nodes[SHAPE] = { ...doc.nodes[SHAPE], later }
  return doc
}

const sizeAsOf = (doc: ArchDocument, phase: ID): Size3 => shapeAsOf(doc, doc.nodes[SHAPE], phase).size
const withoutLater = ({ later: _later, ...shape }: NodeItem) => shape

describe('the writer, for a recipe that resizes while a later phase is in hand', () => {
  it('leaves every earlier phase as it was and draws the phase in hand as the recipe left it; the entry says the measures that changed and no other', () => {
    const file = phasesFixture()
    const { doc, caught } = under(file, SECOND, resized(SHAPE, { width: WIDE, depth: OWN.depth }))
    expect(doc.nodes[SHAPE]).toEqual({ ...file.nodes[SHAPE], later: [{ from: SECOND, size: { width: WIDE } }] })
    expect(caught).toEqual({ shapes: [{ id: SHAPE, things: ['size'], sort: false }], bends: [] })
    expect(sizeAsOf(doc, FIRST)).toEqual(OWN)
    expect(sizeAsOf(doc, SECOND)).toEqual({ ...OWN, width: WIDE })
    expect(sizeAsOf(doc, THIRD)).toEqual({ ...OWN, width: WIDE })
  })

  it('keeps the size that a later phase says of its own, as the same entry', () => {
    const file = saying([{ from: THIRD, size: { width: WIDE + 5 } }])
    const { doc } = under(file, SECOND, resized(SHAPE, { width: WIDE }))
    expect(doc.nodes[SHAPE].later).toEqual([
      { from: SECOND, size: { width: WIDE } },
      { from: THIRD, size: { width: WIDE + 5 } },
    ])
    expect(doc.nodes[SHAPE].later?.[1]).toBe(file.nodes[SHAPE].later?.[0])
    expect(sizeAsOf(doc, THIRD).width).toBe(WIDE + 5)
  })

  it('takes the entry away where the size is put back to what the phase before draws', () => {
    const file = saying([{ from: SECOND, size: { width: WIDE } }])
    const { doc } = under(file, SECOND, resized(SHAPE, { width: OWN.width }))
    expect(doc.nodes[SHAPE]).toEqual(withoutLater(file.nodes[SHAPE]))
  })

  it.each([
    ['the first phase', FIRST, SHAPE],
    ['no phase', null, SHAPE],
    ['a shape that comes in with the phase in hand', SECOND, 'n_reviewer_agent'],
  ])('with %s the size goes into the shape itself, as with no phases', (_name, phase, id) => {
    const file = phasesFixture()
    const { doc, caught } = under(file, phase, resized(id, { width: WIDE }))
    expect(doc.nodes[id]).toEqual({ ...file.nodes[id], size: { ...file.nodes[id].size, width: WIDE } })
    expect(caught.shapes).toEqual([])
  })

  it('stores no worked-out size for a change of sort under a phase', () => {
    const file = phasesFixture()
    const { doc } = under(file, SECOND, becoming([SHAPE], OTHER_SORT))
    expect(doc.nodes[SHAPE].later).toEqual([{ from: SECOND, ...OTHER_SORT }])
    expect(doc.nodes[SHAPE].size).toEqual(OWN)
    expect(sizeAsOf(doc, SECOND)).toEqual(MADE)
  })

  it('stores the size alone where the shape is another sort there, and the measure that the sort makes is not said', () => {
    const file = phasesFixtureTurned()
    const { doc } = under(file, SECOND, resized(SHAPE, { width: WIDE, depth: MADE.depth }))
    expect(doc.nodes[SHAPE]).toEqual({ ...file.nodes[SHAPE], later: [{ from: SECOND, ...OTHER_SORT, size: { width: WIDE } }] })
    expect(sizeAsOf(doc, FIRST)).toEqual(OWN)
    expect(sizeAsOf(doc, SECOND)).toEqual({ ...MADE, width: WIDE })
  })
})

describe('the other sort of the fixture', () => {
  it('the other sort of the fixture makes a size of its own', () => {
    expect(MEASURE).toBeDefined()
  })
})

describe('an entry that says another sort and a size, read from a file', () => {
  const readBack = (later: LaterShape[]) => {
    const { doc, warnings } = parseDocument(serializeDocument(saying(later)))
    return { later: doc.nodes[SHAPE].later, warnings, doc }
  }

  it('keeps a measure that is the shape’s own where the sort makes another: it is drawn so, and comes back as it was written', () => {
    const later: LaterShape[] = [{ from: SECOND, ...OTHER_SORT, size: { [MEASURE]: OWN[MEASURE] } }]
    const read = readBack(later)
    expect([read.later, read.warnings]).toEqual([later, []])
    expect(sizeAsOf(read.doc, SECOND)).toEqual({ ...MADE, [MEASURE]: OWN[MEASURE] })
    expect(serializeDocument(parseDocument(serializeDocument(read.doc)).doc)).toBe(serializeDocument(read.doc))
  })

  it('loses a size that the sort makes anyway, with the sentence of a size', () => {
    const read = readBack([{ from: SECOND, ...OTHER_SORT, size: { ...MADE } }])
    expect(read.later).toEqual([{ from: SECOND, ...OTHER_SORT }])
    expect(read.warnings).toEqual([`Shape "${SHAPE}": it is resized from a phase on to 3 widths, depths or heights that it has already; removed those values.`])
  })

  it('a later entry is held against the size that stands just before it', () => {
    const read = readBack([
      { from: SECOND, size: { width: WIDE } },
      { from: THIRD, size: { width: WIDE, depth: OWN.depth + 3 } },
    ])
    expect(read.later).toEqual([
      { from: SECOND, size: { width: WIDE } },
      { from: THIRD, size: { depth: OWN.depth + 3 } },
    ])
    expect(read.warnings).toEqual([`Shape "${SHAPE}": it is resized from a phase on to a width, a depth or a height that it has already; removed that value.`])
  })
})


describe('a size that the shape has already, read from a file', () => {
  const readBack = (later: LaterShape[]) => {
    const { doc, warnings } = parseDocument(serializeDocument(saying(later)))
    return { later: doc.nodes[SHAPE].later, warnings }
  }

  it('goes with the sentence of a size, each measure counted, and the place beside it has its own', () => {
    const one = readBack([{ from: SECOND, size: { width: OWN.width, depth: OWN.depth + 3 } }])
    expect(one.warnings).toEqual([`Shape "${SHAPE}": it is resized from a phase on to a width, a depth or a height that it has already; removed that value.`])
    expect(one.later).toEqual([{ from: SECOND, size: { depth: OWN.depth + 3 } }])
    const all = readBack([{ from: SECOND, position: { ...phasesFixture().nodes[SHAPE].position }, size: { ...OWN } }])
    expect(all.warnings).toEqual([
      `Shape "${SHAPE}": it moves from a phase on to the place where it stands already; removed that move.`,
      `Shape "${SHAPE}": it is resized from a phase on to 3 widths, depths or heights that it has already; removed those values.`,
    ])
    expect(all.later).toBeUndefined()
  })
})
