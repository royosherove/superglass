// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import { flattenToRoot } from '../model/diagrams'
import { phasesOf, shapeAsOf } from '../model/phases'
import type { ArchDocument, ID, KindChoice } from '../model/types'
import { serializeDocument } from '../model/validate'
import { nameShapes } from '../scene/overlay/labelCommit'
import { useDoc } from '../store/docStore'
import { readAgain, READ_AS_WRITTEN } from '../testing/readAgain'
import { setPosition, setSize } from '../ui/inspector/edits'
import { applyOps } from './ops'
import { INSIDE_PRESS, orchardYard, orchardYardThatDiffers, SEASONS, shapesOfDiagram } from './testing/orchardYard'

/*
 * "fromPhase" of updateShape beside the hand of a person: the store with that phase in hand and the functions
 * that a field, a label and "Change shape" call. Both leave the same drawing, to the byte of its file; every
 * earlier phase draws every shape as before, and the phase draws what was sent.
 */

const s = () => useDoc.getState()
const { summer: SUMMER, autumn: AUTUMN } = SEASONS

afterEach(() => s().setPhaseForNew(null))

interface Act {
  name: string
  sent: Record<string, unknown>
  hand: (id: ID) => void
}

const become = (choice: KindChoice) => (id: ID) => s().becomeShape([id], choice)

/** One act each, with values that both doors keep alike. */
const ACTS: readonly Act[] = [
  { name: 'a place', sent: { position: { x: 360, z: 480 } }, hand: (id) => (setPosition([id], 'x', 360), setPosition([id], 'z', 480)) },
  { name: 'one number of a place', sent: { position: { z: 150 } }, hand: (id) => setPosition([id], 'z', 150) },
  { name: 'a name', sent: { label: 'Copper still' }, hand: (id) => nameShapes([id], 'Copper still') },
  { name: 'a width', sent: { size: { width: 330 } }, hand: (id) => setSize([id], 'width', 330) },
  { name: 'a size', sent: { size: { width: 330, depth: 270, height: 90 } }, hand: (id) => (setSize([id], 'width', 330), setSize([id], 'depth', 270), setSize([id], 'height', 90)) },
  { name: 'a kind', sent: { kind: 'ellipse' }, hand: become({ kind: 'ellipse' }) },
  { name: 'a concept', sent: { concept: 'code-review' }, hand: become({ concept: 'code-review' }) },
]

const ALL_AT_ONCE: Act = {
  name: 'a kind, a size, a name and a place at once',
  sent: { kind: 'ellipse', size: { width: 340, height: 95 }, label: 'Copper still', position: { x: 360, z: 480 } },
  hand: (id) => {
    become({ kind: 'ellipse' })(id)
    setSize([id], 'width', 340)
    setSize([id], 'height', 95)
    nameShapes([id], 'Copper still')
    setPosition([id], 'x', 360)
    setPosition([id], 'z', 480)
  },
}

const A_CONCEPT_AND_MORE: Act = {
  name: 'a concept, a height, a name and a place at once',
  sent: { concept: 'code-review', size: { height: 95 }, label: 'Copper still', position: { x: 360, z: 480 } },
  hand: (id) => {
    become({ concept: 'code-review' })(id)
    setSize([id], 'height', 95)
    nameShapes([id], 'Copper still')
    setPosition([id], 'x', 360)
    setPosition([id], 'z', 480)
  },
}

/** The diagram that a shape stands in: the shapes that a hand opens one behind the other to come there, and its id. */
interface Where {
  open: readonly ID[]
  diagram: ID | null
}
const MAIN: Where = { open: [], diagram: null }
const INSIDE: Where = { open: ['press'], diagram: INSIDE_PRESS }

/** The file that the hand leaves: with that phase in hand, and with the diagram open that the shape stands in. */
function byHand(doc: ArchDocument, { open }: Where, phase: ID, id: ID, hand: Act['hand']): ArchDocument {
  s().setDocument(structuredClone(doc))
  for (const shape of open) expect(s().enterDiagram(shape)).toBe(true)
  s().setPhaseForNew(phase)
  hand(id)
  return flattenToRoot(s().doc)
}

const byOperation = (doc: ArchDocument, { diagram }: Where, phase: ID, id: ID, sent: Act['sent']): ArchDocument =>
  applyOps(doc, [{ op: 'updateShape', shape: id, ...(diagram !== null && { diagram }), fromPhase: phase, ...sent }]).doc

/** Every shape of every diagram as each phase before this one draws it. */
function drawnBeforeThen(doc: ArchDocument, phase: ID): unknown {
  const phases = phasesOf(doc).map(({ id }) => id)
  const diagrams = [null, ...Object.keys(doc.diagrams ?? {})]
  return phases.slice(0, phases.indexOf(phase)).map((before) =>
    diagrams.map((diagram) => Object.values(shapesOfDiagram(doc, diagram)).map((shape) => ({ ...shapeAsOf(doc, shape, before), later: undefined }))))
}

function expectBothAlike(doc: ArchDocument, where: Where, phase: ID, id: ID, { sent, hand }: Act): void {
  const operated = byOperation(doc, where, phase, id, sent)
  expect(serializeDocument(operated)).not.toBe(serializeDocument(doc))
  expect(serializeDocument(operated)).toBe(serializeDocument(byHand(doc, where, phase, id, hand)))
  expect(readAgain(operated)).toMatchObject(READ_AS_WRITTEN)
}

/** The drawing, the shape and the phases in which it is drawn and differs from phase to phase. */
const PLACES = [
  ['a shape that no phase says anything of', orchardYard, 'press', [SUMMER, AUTUMN]],
  ['a shape that two phases say something of', orchardYardThatDiffers, 'cart', [SUMMER, AUTUMN]],
  ['a shape that comes in with the first of them', orchardYard, 'lamp', [SUMMER, AUTUMN]],
] as const

describe('an operation from a phase on and the hand of a person with that phase in hand', () => {
  const rows = PLACES.flatMap(([what, drawing, id, phases]) => phases.flatMap((phase) => [...ACTS, ALL_AT_ONCE, A_CONCEPT_AND_MORE].map((act) => ({ what, act: act.name, phase, drawing, id, row: act }))))

  it.each(rows)('leave the same file: $act of $what, from $phase', ({ drawing, id, phase, row }) => {
    expectBothAlike(drawing(), MAIN, phase, id, row)
  })

  it.each([SUMMER, AUTUMN])('leave the same file of a zone that is moved and sized from %s: what stands in it stays', (phase) => {
    expectBothAlike(orchardYard(), MAIN, phase, 'field', ACTS[0])
    expectBothAlike(orchardYard(), MAIN, phase, 'field', { name: '', sent: { size: { width: 720, depth: 510 } }, hand: (id) => (setSize([id], 'width', 720), setSize([id], 'depth', 510)) })
  })

  it.each([ALL_AT_ONCE, ...ACTS])('leave the same file of a shape in a diagram inside: $name', (act) => {
    for (const phase of [SUMMER, AUTUMN]) expectBothAlike(orchardYard(), INSIDE, phase, 'screw', act)
  })

  it('leave the same file of a shape two diagrams deep, and of one in a diagram that comes in with a phase', () => {
    const deep = applyOps(orchardYard(), [
      { op: 'createSubDiagram', shape: 'screw', diagram: 'Inside Press', name: 'Inside Screw' },
      { op: 'addShape', id: 'thread', label: 'Thread', kind: 'box', diagram: 'Inside Screw', position: { x: 0, z: 0 } },
    ]).doc
    const idOf = (name: string): ID => Object.entries(deep.diagrams ?? {}).find(([, inside]) => inside.name === name)![0]
    for (const phase of [SUMMER, AUTUMN]) {
      expectBothAlike(deep, { open: ['press', 'screw'], diagram: idOf('Inside Screw') }, phase, 'thread', ALL_AT_ONCE)
      expectBothAlike(deep, { open: ['lamp'], diagram: idOf('Inside Lamp') }, phase, 'wick', ALL_AT_ONCE)
    }
    // "Lamp" and what stands inside it are first drawn in Summer: from there on it is the shape itself that is written.
    expect(byOperation(deep, { open: ['lamp'], diagram: idOf('Inside Lamp') }, SUMMER, 'wick', { label: 'Long wick' }).diagrams?.[idOf('Inside Lamp')].nodes.wick).toMatchObject({ label: 'Long wick' })
    expect(byOperation(deep, { open: ['press', 'screw'], diagram: idOf('Inside Screw') }, SUMMER, 'thread', { label: 'Fine thread' }).diagrams?.[idOf('Inside Screw')].nodes.thread).toMatchObject({ label: 'Thread', later: [{ from: SUMMER, label: 'Fine thread' }] })
  })

  it.each([...ACTS, ALL_AT_ONCE, A_CONCEPT_AND_MORE])('leave the same file of a shape that says something of the phase with which its diagram comes in: $name', (act) => {
    const doc = orchardYard()
    const [insideLamp, { nodes }] = Object.entries(doc.diagrams ?? {}).find(([, inside]) => inside.name === 'Inside Lamp')!
    nodes.wick.later = [{ from: SUMMER, kind: 'cylinder', label: 'Long wick', position: { x: 40, z: 80 }, size: { width: 200, depth: 160 } }]
    for (const phase of [SUMMER, AUTUMN]) expectBothAlike(doc, { open: ['lamp'], diagram: insideLamp }, phase, 'wick', act)
  })

  it('leave the same file of a zone in a diagram inside', () => {
    for (const phase of [SUMMER, AUTUMN]) expectBothAlike(orchardYard(), INSIDE, phase, 'tray', ACTS[0])
  })
})

describe('what each phase draws after an operation from a phase on', () => {
  it.each([...ACTS, ALL_AT_ONCE])('$name: every earlier phase draws every shape as before', ({ sent }) => {
    for (const phase of [SUMMER, AUTUMN]) {
      for (const [drawing, id, where] of [[orchardYard, 'press', MAIN], [orchardYardThatDiffers, 'cart', MAIN], [orchardYard, 'plate', INSIDE]] as const) {
        const doc = drawing()
        const after = byOperation(doc, where, phase, id, sent)
        expect(drawnBeforeThen(after, phase)).toEqual(drawnBeforeThen(doc, phase))
        const drawn = shapeAsOf(after, shapesOfDiagram(after, where.diagram)[id], phase)
        const { concept, kind, label, position, size } = sent as Partial<typeof drawn>
        expect(drawn).toMatchObject({ ...(concept && { concept }), ...(kind && { kind }), ...(label && { label }), ...(position && { position }), ...(size && { size }) })
      }
    }
  })

  it('a word that a still later phase says stays', () => {
    const after = byOperation(orchardYardThatDiffers(), MAIN, SUMMER, 'cart', ALL_AT_ONCE.sent)
    expect(after.nodes.cart.later?.at(-1)).toEqual({ from: AUTUMN, kind: 'cylinder', size: { width: 222 } })
  })

  it('a change in a diagram inside moves nothing of the main one, and nothing of the main one moves a diagram inside', () => {
    const doc = orchardYard()
    const inside = byOperation(doc, INSIDE, SUMMER, 'screw', ALL_AT_ONCE.sent)
    expect(inside.nodes).toEqual(doc.nodes)
    expect(inside.edges).toEqual(doc.edges)
    expect(inside.diagrams?.[INSIDE_PRESS].edges).toEqual(doc.diagrams?.[INSIDE_PRESS].edges)
    expect(byOperation(doc, MAIN, SUMMER, 'press', ALL_AT_ONCE.sent).diagrams).toEqual(doc.diagrams)
  })
})
