import { freeze } from 'immer'
import { describe, expect, it } from 'vitest'
import { CLASSIC_THEME, registerShapeTheme } from '../art/registry'
import { renderSvg } from '../export/svg'
import { become } from './become'
import { createDocument, createNode } from './defaults'
import { contentOf } from './diagrams'
import { docAsOf, isNoMoment, shapeAsOf } from './phases'
import { FIXTURE_INSIDE, FIXTURE_PHASES, FIXTURE_TURNED, phasesFixture, phasesFixtureTurned } from './phasesFixture'
import type { ArchDocument, KindChoice, LaterShape, NodeItem } from './types'
import { LIMITS } from './validate'

/**
 * A shape that says what it is from a later phase on (`later`), as `shapeAsOf` and `docAsOf` answer it. The
 * drawing is the one in three phases; "Review" is a database from Pilot on in `phasesFixtureTurned`.
 */

const { today: TODAY, pilot: PILOT, scale: SCALE } = FIXTURE_PHASES
const REVIEW = FIXTURE_TURNED.shape
const DATABASE: KindChoice = { concept: 'database' }

/** What "Change shape" makes of a shape today: the rule of every door, laid on a copy. */
function changed(doc: ArchDocument, shape: NodeItem, ...choices: KindChoice[]): NodeItem {
  const copy = structuredClone(shape)
  for (const choice of choices) become(doc.settings.shapeTheme, copy, choice)
  return copy
}

/** The drawing in three phases with this under `later` of one shape of the main diagram. */
function saying(id: string, later: unknown, doc = phasesFixture()): ArchDocument {
  ;(doc.nodes[id] as { later?: unknown }).later = later
  return doc
}

/** The drawing with the diagram inside the reviewer agent open on the stage. */
function insideOpen(doc: ArchDocument): ArchDocument {
  const inside = doc.diagrams![FIXTURE_INSIDE]
  return { ...doc, ...contentOf(inside), openDiagramId: FIXTURE_INSIDE, trail: [{ ...contentOf(doc), diagramId: null, viaNodeId: 'n_reviewer_agent' }] }
}

/** A drawing of twelve phases that change no number, in which every shape changes its outline from each phase but the first. */
function elevenChangesEach(): ArchDocument {
  const doc = createDocument('Twelve phases')
  doc.phases = Array.from({ length: LIMITS.phases }, (_, at) => ({ id: `p_${at}`, name: `Phase ${at + 1}` }))
  const later: LaterShape[] = doc.phases.slice(1).map(({ id }, at) => ({ from: id, kind: at % 2 === 0 ? 'cylinder' : 'box' }))
  for (let at = 0; at < 20; at++) doc.nodes[`n_${at}`] = { ...createNode({ id: `n_${at}`, kind: 'roundedBox', layerId: doc.groundLayerId }), later: later.map((change) => ({ ...change })) }
  return doc
}

describe('a shape as of a phase', () => {
  it('is the shape itself where it says nothing of later phases, for no phase, a word that is no phase, the first phase and a phase before its first change', () => {
    const plain = phasesFixture()
    for (const phase of [TODAY, PILOT, SCALE, null, 'p_none']) expect(shapeAsOf(plain, plain.nodes[REVIEW], phase)).toBe(plain.nodes[REVIEW])
    const doc = saying('n_build', [{ from: SCALE, concept: 'database' }])
    for (const phase of [TODAY, PILOT, null, 'p_none']) expect(shapeAsOf(doc, doc.nodes.n_build, phase)).toBe(doc.nodes.n_build)
    expect(shapeAsOf(doc, doc.nodes.n_build, SCALE)).not.toBe(doc.nodes.n_build)
  })

  it('is from its phase on exactly what "Change shape" makes of the shape today, and keeps what it says of phases', () => {
    const doc = phasesFixtureTurned()
    const review = doc.nodes[REVIEW]
    expect(shapeAsOf(doc, review, TODAY)).toBe(review)
    const turned = changed(doc, review, DATABASE)
    expect(turned).toMatchObject({ concept: 'database', id: REVIEW, position: review.position, label: 'Review', later: FIXTURE_TURNED.later })
    expect(turned.kind).not.toBe(review.kind)
    expect(shapeAsOf(doc, review, PILOT)).toEqual(turned)
    expect(shapeAsOf(doc, review, SCALE)).toEqual(turned)
  })

  it('lays two changes in the order of the phases, each from the one before and never each from the first', () => {
    const doc = saying(REVIEW, [
      { from: SCALE, concept: 'queue' },
      { from: PILOT, kind: 'cylinder' },
    ])
    const review = doc.nodes[REVIEW]
    // A fill that a pipe starts with and a reviewer does not: kept from the reviewer, the pipe's own from the pipe on.
    review.style.fill = createNode({ kind: 'cylinder', layerId: review.layerId }).style.fill
    const stepByStep = changed(doc, review, { kind: 'cylinder' }, { concept: 'queue' })
    expect(shapeAsOf(doc, review, PILOT)).toEqual(changed(doc, review, { kind: 'cylinder' }))
    expect(shapeAsOf(doc, review, SCALE)).toEqual(stepByStep)
    expect(stepByStep.style.fill).not.toBe(changed(doc, review, { concept: 'queue' }).style.fill)
  })

  it('keeps a name, a size and a colour that a person set, and lets those that were the old shape\'s own follow the new one', () => {
    const doc = phasesFixtureTurned()
    const database = createNode({ concept: 'database', theme: CLASSIC_THEME, layerId: 'l_line' })
    const untouched = { ...createNode({ id: 'n_untouched', concept: 'reviewer', theme: CLASSIC_THEME, layerId: 'l_line' }), later: [{ from: PILOT, ...DATABASE }] }
    expect(shapeAsOf(doc, untouched, PILOT)).toMatchObject({ label: database.label, size: database.size, style: database.style, kind: database.kind })
    const set = structuredClone(untouched)
    set.label = 'Our reviewers'
    set.size.width = 333
    set.style.fill = '#123456'
    expect(shapeAsOf(doc, set, PILOT)).toMatchObject({ label: 'Our reviewers', size: { ...database.size, width: 333 }, style: { ...database.style, fill: '#123456' } })
  })

  it('never writes the shape it is handed: a frozen drawing is answered and stays as it was', () => {
    const doc = freeze(phasesFixtureTurned(), true)
    const before = structuredClone(doc)
    expect(shapeAsOf(doc, doc.nodes[REVIEW], PILOT).concept).toBe('database')
    expect(docAsOf(doc, SCALE).nodes[REVIEW].concept).toBe('database')
    expect(doc).toEqual(before)
  })

  it('answers the same object when it is asked again, and for a later phase that lays the same changes', () => {
    const doc = phasesFixtureTurned()
    const first = shapeAsOf(doc, doc.nodes[REVIEW], PILOT)
    expect(shapeAsOf(doc, doc.nodes[REVIEW], PILOT)).toBe(first)
    expect(shapeAsOf(doc, doc.nodes[REVIEW], SCALE)).toBe(first)
  })

  it('works the answer out again once a set of pictures has come', () => {
    const doc = phasesFixtureTurned()
    const first = shapeAsOf(doc, doc.nodes[REVIEW], PILOT)
    const gone = registerShapeTheme({ id: 'later-test', name: 'Later test', description: '' }, {})
    try {
      const second = shapeAsOf(doc, doc.nodes[REVIEW], PILOT)
      expect(second).not.toBe(first)
      expect(second).toEqual(first)
      expect(shapeAsOf(doc, doc.nodes[REVIEW], PILOT)).toBe(second)
    } finally {
      gone()
    }
  })

  it.each<[title: string, later: unknown]>([
    ['a ready-made shape that is not known', [{ from: PILOT, concept: 'x-acme.widget' }]],
    ['a ready-made shape that is drawn as a zone', [{ from: PILOT, concept: 'cloud-region' }]],
    ['an outline that is a zone, a picture or none', [{ from: PILOT, kind: 'zone' }, { from: PILOT, kind: 'art' }, { from: PILOT, kind: 'image' }, { from: PILOT, kind: 'toString' }]],
    ['a phase that is no text', [{ from: 7, concept: 'database' }, { from: null, kind: 'box' }, { concept: 'database' }]],
    ['both a ready-made shape and an outline', [{ from: PILOT, concept: 'database', kind: 'box' }]],
    ['what is no change', [null, 7, 'database', [], undefined]],
    ['what is no list', 'database'],
    ['a number', 7],
    ['a change from the first phase', [{ from: TODAY, concept: 'database' }]],
  ])('passes over %s, whatever memory holds: the shape itself', (_title, later) => {
    const doc = saying(REVIEW, later)
    for (const phase of [TODAY, PILOT, SCALE]) expect(shapeAsOf(doc, doc.nodes[REVIEW], phase)).toBe(doc.nodes[REVIEW])
    expect(docAsOf(doc, PILOT).nodes[REVIEW]).toBe(doc.nodes[REVIEW])
  })

  it('leaves a zone a zone in every phase, whatever it says', () => {
    const doc = saying(REVIEW, [{ from: PILOT, concept: 'database' }])
    doc.nodes[REVIEW] = { ...createNode({ id: REVIEW, kind: 'zone', layerId: 'l_line' }), later: doc.nodes[REVIEW].later }
    expect(shapeAsOf(doc, doc.nodes[REVIEW], SCALE)).toBe(doc.nodes[REVIEW])
  })

  it('passes over a change that cannot be laid on what memory holds, and answers the whole shape as it was just before it', () => {
    const doc = saying(REVIEW, [
      { from: PILOT, kind: 'cylinder' },
      { from: SCALE, concept: 'database' },
    ])
    // What is set for a run holds itself: the rule of a ready-made shape reads it as a text, which throws.
    const ring: Record<string, unknown> = {}
    ring.self = ring
    ;(doc.nodes[REVIEW] as { sim: unknown }).sim = ring
    const pilot = shapeAsOf(doc, doc.nodes[REVIEW], PILOT)
    expect(pilot.kind).toBe('cylinder')
    expect(() => shapeAsOf(doc, doc.nodes[REVIEW], SCALE)).not.toThrow()
    expect(shapeAsOf(doc, doc.nodes[REVIEW], SCALE)).toEqual(pilot)
  })

  it('takes its own picture off the copy and leaves it on the shape of the drawing', () => {
    const doc = saying(REVIEW, [{ from: PILOT, kind: 'box' }])
    const own = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">\n  <path d="M2 2h20v20H2z"/>\n</svg>\n'
    doc.nodes[REVIEW] = { ...createNode({ id: REVIEW, kind: 'art', artSvg: own, layerId: 'l_line' }), later: doc.nodes[REVIEW].later }
    const asOf = shapeAsOf(doc, doc.nodes[REVIEW], PILOT)
    expect([asOf.kind, asOf.artSvg, asOf.art]).toEqual(['box', undefined, undefined])
    expect([doc.nodes[REVIEW].kind, doc.nodes[REVIEW].artSvg]).toEqual(['art', own])
  })
})

describe('the drawing as of a phase, where a shape changes later', () => {
  it('hands back the very same shapes where none says anything of later phases', () => {
    const doc = phasesFixture()
    for (const phase of [TODAY, PILOT]) for (const shape of Object.values(docAsOf(doc, phase).nodes)) expect(shape).toBe(doc.nodes[shape.id])
  })

  it('hands the shape itself as of Today and the later shape as of Pilot and of Scale, with the number that Scale changes laid on it', () => {
    const doc = phasesFixtureTurned()
    const turned = changed(doc, doc.nodes[REVIEW], DATABASE)
    expect(docAsOf(doc, TODAY).nodes[REVIEW]).toBe(doc.nodes[REVIEW])
    expect(docAsOf(doc, PILOT).nodes[REVIEW]).toEqual(turned)
    expect(docAsOf(doc, SCALE).nodes[REVIEW]).toEqual({ ...turned, factory: docAsOf(phasesFixture(), SCALE).nodes[REVIEW].factory })
    expect(docAsOf(doc, SCALE).nodes[REVIEW].factory).toMatchObject({ workers: 6 })
    // The number is laid on a copy: the answer that is remembered for the shape holds none.
    expect(shapeAsOf(doc, doc.nodes[REVIEW], SCALE).factory).toEqual(doc.nodes[REVIEW].factory)
  })

  it('is equal to itself when it is asked again of its own answer', () => {
    for (const phase of [PILOT, SCALE]) {
      const asOf = docAsOf(phasesFixtureTurned(), phase)
      expect(docAsOf(asOf, phase)).toEqual(asOf)
    }
  })

  it('turns a shape that comes in with Pilot at Scale, and keeps the diagram inside it', () => {
    const doc = saying('n_reviewer_agent', [{ from: SCALE, concept: 'database' }])
    expect(docAsOf(doc, TODAY).nodes.n_reviewer_agent).toBeUndefined()
    expect(docAsOf(doc, PILOT).nodes.n_reviewer_agent).toBe(doc.nodes.n_reviewer_agent)
    const scale = docAsOf(doc, SCALE)
    expect(scale.nodes.n_reviewer_agent).toMatchObject({ concept: 'database', explodesTo: FIXTURE_INSIDE })
    expect(Object.keys(scale.diagrams![FIXTURE_INSIDE].nodes).sort()).toEqual(['n_reviewer_agent_read', 'n_reviewer_agent_rules'])
  })

  it('turns a shape of a diagram inside, where the main diagram is open and where that diagram is', () => {
    const doc = phasesFixture()
    const read = doc.diagrams![FIXTURE_INSIDE].nodes.n_reviewer_agent_read
    read.later = [{ from: SCALE, kind: 'note' }]
    const turned = changed(doc, read, { kind: 'note' })
    expect(docAsOf(doc, PILOT).diagrams![FIXTURE_INSIDE].nodes.n_reviewer_agent_read).toBe(read)
    expect(docAsOf(doc, SCALE).diagrams![FIXTURE_INSIDE].nodes.n_reviewer_agent_read).toEqual(turned)
    const open = insideOpen(saying(REVIEW, FIXTURE_TURNED.later, doc))
    const scale = docAsOf(open, SCALE)
    expect(scale.nodes.n_reviewer_agent_read).toEqual(turned)
    // The main diagram is a frame of the trail now: its shape is turned there too.
    expect(scale.trail![0].nodes[REVIEW].concept).toBe('database')
  })

  it('lays a change of a phase that names a ready-made shape on the shape as it is as of that phase', () => {
    const doc = phasesFixtureTurned()
    doc.phases![2].changes = [{ target: { concept: 'database' }, set: { workers: 3 }, say: 'Every database: 3 at once' }]
    expect(docAsOf(doc, SCALE).nodes[REVIEW].factory).toMatchObject({ workers: 3 })
    expect(docAsOf(phasesFixture(), SCALE).nodes[REVIEW].factory?.workers).not.toBe(3)
  })

  it('hands back, asked a second time for each of twelve phases, the very shapes of the first asking', () => {
    const doc = elevenChangesEach()
    const ask = (): NodeItem[] => doc.phases!.flatMap((phase) => Object.values(docAsOf(doc, phase.id).nodes))
    const first = ask()
    const second = ask()
    expect(first).toHaveLength(12 * 20)
    second.forEach((shape, index) => expect(shape).toBe(first[index]))
    // As of the first phase the shapes of the drawing; as of the last an outline that is not the first one.
    expect(first[0]).toBe(doc.nodes.n_0)
    expect(first.at(-1)).toMatchObject({ kind: 'cylinder' })
  })

  it('draws the turned shape and the ends of its connectors and nothing else another way: as of Today the SVG is one text, as of Pilot it differs there alone', () => {
    const plain = phasesFixture()
    const turned = phasesFixtureTurned()
    const svg = (doc: ArchDocument, phase: string): string => renderSvg(docAsOf(doc, phase)).svg
    expect(svg(turned, TODAY)).toBe(svg(plain, TODAY))
    expect(svg(turned, PILOT)).not.toBe(svg(plain, PILOT))
    // Review standing as a database with no word of later phases: the drawing that Pilot is held against.
    const byTheDoor = phasesFixture()
    byTheDoor.nodes[REVIEW] = changed(plain, plain.nodes[REVIEW], DATABASE)
    expect(svg(turned, PILOT)).toBe(svg(byTheDoor, PILOT))
  })
})

describe('the whole drawing where a shape changes later', () => {
  /** Two shapes in two phases: nothing is gone from a phase and no phase changes a number. */
  function twoPhases(): ArchDocument {
    const doc = createDocument('Two phases')
    doc.phases = [
      { id: 'p_now', name: 'Now' },
      { id: 'p_next', name: 'Next' },
    ]
    doc.nodes.n_a = createNode({ id: 'n_a', concept: 'reviewer', layerId: doc.groundLayerId })
    doc.nodes.n_b = createNode({ id: 'n_b', concept: 'queue', layerId: doc.groundLayerId, phase: 'p_next' })
    return doc
  }

  it('is the factory of no phase where any shape of any diagram is another shape from a later phase on', () => {
    expect(isNoMoment(twoPhases())).toBe(false)
    const main = twoPhases()
    main.nodes.n_a.later = [{ from: 'p_next', concept: 'database' }]
    expect(isNoMoment(main)).toBe(true)
    const inside = twoPhases()
    inside.diagrams = { g_in: { id: 'g_in', name: 'Inside', layers: inside.layers, groundLayerId: inside.groundLayerId, nodes: { n_c: { ...createNode({ id: 'n_c', kind: 'box', layerId: inside.groundLayerId }), later: [{ from: 'p_next', kind: 'cylinder' }] } }, edges: {}, views: [] } }
    expect(isNoMoment(inside)).toBe(true)
  })

  it('is still a moment where a list is empty or the drawing has no phases', () => {
    const empty = twoPhases()
    empty.nodes.n_a.later = []
    expect(isNoMoment(empty)).toBe(false)
    const none = twoPhases()
    none.nodes.n_a.later = [{ from: 'p_next', concept: 'database' }]
    delete none.phases
    expect(isNoMoment(none)).toBe(false)
  })
})
