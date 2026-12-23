import { produce } from 'immer'
import { describe, expect, it } from 'vitest'
import { createNode } from './defaults'
import { editFromPhase } from './phaseEdit'
import { newsOf, shapeAsOf, thatChange, withShapesAsOf } from './phases'
import { FIXTURE_PHASES, FIXTURE_TURNED, phasesFixture } from './phasesFixture'
import { becoming } from './testing/phaseEdits'
import type { ArchDocument, ID, LaterShape, NodeItem } from './types'

/*
 * A shape that bears another name from a later phase on: as of a phase, and as the one writer writes it. The
 * drawing has three phases; the shape is one that the first phase draws.
 */

const [FIRST, SECOND, THIRD] = Object.values(FIXTURE_PHASES)
const SHAPE = FIXTURE_TURNED.shape
const OTHER_SORT = { concept: FIXTURE_TURNED.later[0].concept }
/** A shape that comes in with the second phase. */
const LATE = 'n_reviewer_agent'
const OWN = phasesFixture().nodes[SHAPE].label
const NEW = 'Looked over twice'
const NEWER = 'Looked over by four'
const ASIDE = { x: 5, z: 7 }

/** What makes the shape of the fixture a sticky note, and what makes it a zone. */
const A_NOTE: Partial<NodeItem> = { kind: 'note', concept: undefined }
const A_ZONE: Partial<NodeItem> = { kind: 'zone', concept: undefined }

/** The fixture with this laid on the shape. */
function withShape(over: Partial<NodeItem>): ArchDocument {
  const doc = phasesFixture()
  doc.nodes[SHAPE] = { ...doc.nodes[SHAPE], ...over }
  return doc
}

const saying = (later: LaterShape[], over: Partial<NodeItem> = {}): ArchDocument => withShape({ ...over, later })

const nameAsOf = (doc: ArchDocument, phase: ID): string => shapeAsOf(doc, doc.nodes[SHAPE], phase).label

/** The name that a sort gives a new shape: a shape that bears it takes the name of the sort that it becomes. */
const nameOfSort = (sort: Pick<NodeItem, 'kind' | 'concept'>): string => createNode({ kind: sort.kind, concept: sort.concept, layerId: phasesFixture().nodes[SHAPE].layerId }).label

describe('a shape as of a phase, where the file says a name from a phase on', () => {
  it('bears that name from that phase on until a later phase says another, and the name of the file before', () => {
    const doc = saying([
      { from: SECOND, label: NEW },
      { from: THIRD, label: NEWER },
    ])
    expect([FIRST, SECOND, THIRD].map((phase) => nameAsOf(doc, phase))).toEqual([OWN, NEW, NEWER])
    expect(doc.nodes[SHAPE].label).toBe(OWN)
    expect(withShapesAsOf(doc, SECOND).nodes[SHAPE].label).toBe(NEW)
    expect(nameAsOf(saying([{ from: SECOND, label: NEW }]), THIRD)).toBe(NEW)
  })

  it('bears an empty name where the entry says one', () => {
    expect(nameAsOf(saying([{ from: SECOND, label: '' }]), SECOND)).toBe('')
  })

  it('a sticky note bears its one text in every phase, and stands where the same entry says', () => {
    const doc = saying([{ from: SECOND, position: ASIDE, label: NEW }], A_NOTE)
    const drawn = shapeAsOf(doc, doc.nodes[SHAPE], SECOND)
    expect([drawn.label, drawn.position]).toEqual([OWN, ASIDE])
  })

  it('a zone is the zone of the file in every phase', () => {
    const doc = saying([{ from: SECOND, label: NEW }], A_ZONE)
    expect(shapeAsOf(doc, doc.nodes[SHAPE], SECOND)).toBe(doc.nodes[SHAPE])
  })

  it('2,000 shapes that each say a name: asked twice, each answer is the same object, and a copy is made once', () => {
    const doc = phasesFixture()
    const ids = Array.from({ length: 2000 }, (_, at) => `n_named_${at}`)
    for (const [at, id] of ids.entries()) doc.nodes[id] = { ...doc.nodes[SHAPE], id, later: [{ from: SECOND, label: `${NEW} ${at}` }] }
    const once = ids.map((id) => shapeAsOf(doc, doc.nodes[id], THIRD))
    const twice = ids.map((id) => shapeAsOf(doc, doc.nodes[id], THIRD))
    const copies = new Set([...once, ...twice])
    for (const id of ids) copies.delete(doc.nodes[id])
    expect(copies.size).toBe(2000)
    expect(twice.every((shape, at) => shape === once[at])).toBe(true)
    expect(once[1999].label).toBe(`${NEW} 1999`)
  })
})

type Recipe = (draft: ArchDocument) => void

/** The edit as the store hands it to the one writer. */
const under = (file: ArchDocument, phase: ID | null, recipe: Recipe) => editFromPhase(file, phase, (drawn) => produce(drawn, recipe))

const renamed =
  (id: ID, label: string): Recipe =>
  (draft) => {
    draft.nodes[id].label = label
  }

describe('a rename made while a later phase is in hand', () => {
  it('is written into the entry of that phase alone: every earlier phase draws the shape as it was, the phase in hand as the edit left it', () => {
    const file = phasesFixture()
    const { doc, caught } = under(file, SECOND, renamed(SHAPE, NEW))
    expect(doc.nodes[SHAPE]).toEqual({ ...file.nodes[SHAPE], later: [{ from: SECOND, label: NEW }] })
    expect(shapeAsOf(doc, doc.nodes[SHAPE], FIRST)).toEqual({ ...file.nodes[SHAPE], later: doc.nodes[SHAPE].later })
    expect([SECOND, THIRD].map((phase) => nameAsOf(doc, phase))).toEqual([NEW, NEW])
    expect(caught.shapes).toEqual([{ id: SHAPE, things: ['label'], sort: false }])
    expect(Object.keys(doc.nodes).filter((id) => doc.nodes[id] !== file.nodes[id])).toEqual([SHAPE])
  })

  it('leaves the name that a later phase says: its entry is the same object', () => {
    const file = saying([{ from: THIRD, label: NEWER }])
    const { doc } = under(file, SECOND, renamed(SHAPE, NEW))
    expect(doc.nodes[SHAPE].later).toEqual([
      { from: SECOND, label: NEW },
      { from: THIRD, label: NEWER },
    ])
    expect(doc.nodes[SHAPE].later?.[1]).toBe(file.nodes[SHAPE].later?.[0])
    expect([FIRST, SECOND, THIRD].map((phase) => nameAsOf(doc, phase))).toEqual([OWN, NEW, NEWER])
  })

  it('put back to the name that the phase before draws, takes the entry away', () => {
    const file = saying([{ from: SECOND, label: NEW }])
    const { doc } = under(file, SECOND, renamed(SHAPE, OWN))
    expect(doc.nodes[SHAPE]).toEqual(phasesFixture().nodes[SHAPE])
    expect('later' in doc.nodes[SHAPE]).toBe(false)
  })

  it.each([
    ['no phase', null, SHAPE],
    ['the first phase', FIRST, SHAPE],
    ['the phase that the shape comes in with', SECOND, LATE],
  ] as const)('with %s in hand is the name of the file, and nothing is caught', (_name, phase, id) => {
    const file = phasesFixture()
    const { doc, caught } = under(file, phase, renamed(id, NEW))
    expect(doc.nodes[id]).toEqual({ ...file.nodes[id], label: NEW })
    expect(caught.shapes).toEqual([])
  })

  it('of a zone is the name of the file', () => {
    const file = withShape(A_ZONE)
    const { doc, caught } = under(file, SECOND, renamed(SHAPE, NEW))
    expect(doc.nodes[SHAPE]).toEqual({ ...file.nodes[SHAPE], label: NEW })
    expect(caught.shapes).toEqual([])
  })

  it('of a sticky note is its text in every phase, while a move in the same edit is of that phase on', () => {
    const file = withShape(A_NOTE)
    const { doc, caught } = under(file, SECOND, (draft) => {
      Object.assign(draft.nodes[SHAPE], { label: NEW, position: ASIDE })
    })
    expect(doc.nodes[SHAPE]).toEqual({ ...file.nodes[SHAPE], label: NEW, later: [{ from: SECOND, position: ASIDE }] })
    expect(caught.shapes).toEqual([{ id: SHAPE, things: ['position'], sort: false }])
    const alone = under(file, SECOND, renamed(SHAPE, NEW))
    expect(alone.doc.nodes[SHAPE]).toEqual({ ...file.nodes[SHAPE], label: NEW })
    expect(alone.caught.shapes).toEqual([])
  })

  it('beside a change of sort stores the name that was typed, and never the name that the new sort makes by itself', () => {
    const file = withShape({ label: nameOfSort(phasesFixture().nodes[SHAPE]) })
    const turned = under(file, SECOND, becoming([SHAPE], OTHER_SORT)).doc
    expect(turned.nodes[SHAPE].later).toEqual([{ from: SECOND, ...OTHER_SORT }])
    expect(nameAsOf(turned, SECOND)).toBe(nameOfSort({ kind: 'box', ...OTHER_SORT }))
    expect(nameAsOf(turned, SECOND)).not.toBe(file.nodes[SHAPE].label)
    const both = under(file, SECOND, (draft) => {
      becoming([SHAPE], OTHER_SORT)(draft)
      draft.nodes[SHAPE].label = NEW
    }).doc
    expect(both.nodes[SHAPE]).toEqual({ ...file.nodes[SHAPE], later: [{ from: SECOND, ...OTHER_SORT, label: NEW }] })
  })
})

describe('what of a name the settler of entries keeps', () => {
  const theme = phasesFixture().settings.shapeTheme
  const shape = phasesFixture().nodes[SHAPE]

  it('counts a name that the shape has already just before as a name, apart from a place and a measure', () => {
    const entries: LaterShape[] = [
      { from: SECOND, label: OWN, position: ASIDE },
      { from: THIRD, label: NEW, position: ASIDE, size: { width: shape.size.width } },
    ]
    expect(thatChange(theme, shape, entries)).toEqual({ kept: [{ from: SECOND, position: ASIDE }, { from: THIRD, label: NEW }], same: 0, there: 1, named: 1, sized: 1 })
  })

  it('keeps a name beside another sort as the same object, and takes off the name that the sort makes anyway', () => {
    const bySort = { ...shape, label: nameOfSort(shape) }
    const own: LaterShape = { from: SECOND, ...OTHER_SORT, label: NEW }
    expect(thatChange(theme, bySort, [own]).kept[0]).toBe(own)
    const made = thatChange(theme, bySort, [{ from: SECOND, ...OTHER_SORT, label: nameOfSort({ kind: 'box', ...OTHER_SORT }) }])
    expect(made).toMatchObject({ kept: [{ from: SECOND, ...OTHER_SORT }], named: 1, there: 0 })
    expect(made.kept[0]).not.toHaveProperty('label')
  })
})

describe('the news of a phase, of a shape that bears another name from it on', () => {
  const WIDE = 222
  const of = (name: string) => ({ id: SHAPE, diagram: null, name })

  it('lists it as renamed by the name that the phase before draws, and as no change of shape or of size', () => {
    const doc = saying([{ from: SECOND, label: NEW }, { from: THIRD, label: NEWER }])
    expect(newsOf(doc, SECOND)).toEqual({ ...newsOf(phasesFixture(), SECOND), renamed: [of(OWN)] })
    expect(newsOf(doc, THIRD).renamed).toEqual([of(NEW)])
    expect(newsOf(doc, FIRST).renamed).toEqual([])
  })

  it('lists it once: with its other size as resized, with its other sort as reshaped, each of them saying renamed', () => {
    const sized = newsOf(saying([{ from: SECOND, label: NEW, size: { width: WIDE } }]), SECOND)
    expect([sized.resized, sized.renamed, sized.reshaped]).toEqual([[{ ...of(OWN), renamed: true }], [], []])
    const turned = newsOf(saying([{ from: SECOND, ...OTHER_SORT, label: NEW }]), SECOND)
    expect(turned.reshaped.map(({ drawn: _drawn, ...said }) => said)).toEqual([{ ...of(OWN), renamed: true }])
    expect([turned.resized, turned.renamed]).toEqual([[], []])
  })

  it('names a shape that is resized after a rename by the name that it bears then, and says no rename of it there', () => {
    const news = newsOf(saying([{ from: SECOND, label: NEW }, { from: THIRD, size: { width: WIDE } }]), THIRD)
    expect([news.resized, news.renamed]).toEqual([[of(NEW)], []])
  })

  it('lists no shape whose name a later phase says as it is already', () => {
    expect(newsOf(saying([{ from: SECOND, label: OWN }]), SECOND).renamed).toEqual([])
  })
})
