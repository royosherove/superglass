import { describe, expect, it } from 'vitest'
import { exactRoutes } from '../geometry/routing'
import { createDocument, createEdge, createLayer, createNode } from '../model/defaults'
import type { ArchDocument, ID } from '../model/types'
import { loadSample, SAMPLES } from '../samples'
import { checkAnswered, checkReport, describeCheck } from './check'
import { checkSteps, CheckStopped, READING_STEPS_AT_MOST, STEPS_OF_A_PAIR } from './checkBound'
import type { CheckSteps } from './checkBound'
import { crowdedIn, crowdedWords } from './crowdedWords'
import type { Sight } from './crowdedWords'
import { labelsNear } from './labelNear'
import { applyOps } from './ops'

/**
 * What a check says of reading, in 3D and of labels, is counted by itself: past its bound those notes are left out
 * and one note says so, and the findings are the same. The rows count steps; none reads a clock. The bakery is made up.
 */

/** Trays in rows. `far`: one more, a long way off. `floors`: the layers they stand on in turn. */
function trays(count: number, { far = false, floors = 1, label = '' } = {}): ArchDocument {
  const doc = createDocument('Bakery')
  while (doc.layers.length < floors) doc.layers.push(createLayer(`Floor ${doc.layers.length + 1}`, doc.layers.length))
  const side = Math.ceil(Math.sqrt(count))
  const put = (id: ID, layer: number, x: number, z: number): void => {
    doc.nodes[id] = createNode({ id, kind: 'box', label, layerId: doc.layers[layer].id, x, z, size: { width: 40, depth: 40, height: 20 } })
  }
  for (let at = 0; at < count; at++) put(`t${at}`, at % floors, (at % side) * 80, Math.floor(at / side) * 80)
  if (far) put('far', 0, 200_000, 200_000)
  return doc
}

/** So many connectors close beside one another, each with a label of ten lines that lies over those of the others. `say`: what each says. */
function labelled(count: number, say = (at: number): string => `bread of day ${at}\n`.repeat(10).trim()): ArchDocument {
  const doc = createDocument('Bakery')
  const layerId = doc.layers[0].id
  for (let at = 0; at < count; at++) {
    for (const [side, x] of [['oven', 0], ['shop', 700]] as const) doc.nodes[`${side}${at}`] = createNode({ id: `${side}${at}`, kind: 'box', label: '', layerId, x, z: at * 6, size: { width: 40, depth: 2, height: 20 } })
    doc.edges[`c${at}`] = createEdge({ id: `c${at}`, source: `oven${at}`, target: `shop${at}`, label: say(at), routing: 'straight' })
  }
  return doc
}

const LEFT_OUT = { kind: 'reading-left-out', message: 'What is hard to read was not looked for in main. The drawing is too large for that: look at a picture.', shapes: [] }
/** The steps that the notes on reading take of a drawing. */
const readingOf = (doc: ArchDocument): number => {
  const reading = checkSteps()
  checkReport(doc, {}, checkSteps(), { reading })
  return reading.taken
}

describe('the steps of the notes on reading', () => {
  it.each([
    ['one shape is far from the others', trays(60, { far: true })],
    ['labels lie over one another', labelled(30)],
  ])('past their bound the notes are left out, one note says so, and the findings and the steps of the check are the same: %s', (_, doc) => {
    const [steps, stepsBounded] = [checkSteps(), checkSteps()]
    const whole = checkReport(doc, {}, steps)
    const bounded = checkReport(doc, {}, stepsBounded, { reading: checkSteps(500) })
    expect(whole.checked[0].in3d).toBe('usual')
    expect(whole.notes ?? []).not.toContainEqual(LEFT_OUT)
    expect(bounded.findings).toEqual(whole.findings)
    expect(stepsBounded.taken).toBe(steps.taken)
    expect(bounded.notes?.filter((note) => note.kind !== 'crossings')).toEqual([LEFT_OUT])
    expect(bounded.checked).toEqual(whole.checked.map(({ in3d: _in3d, ...row }) => row))
  })

  it('a shape that is far away makes the others small and close in the picture: every one that a place is held against counts', () => {
    expect(readingOf(trays(400, { far: true }))).toBeGreaterThan(10 * readingOf(trays(400)))
  })

  it('every two labels that are kept as a pair count, and again in each place that is tried', () => {
    const doc = labelled(40)
    const flat: Sight = { view: doc, routes: exactRoutes(doc), eye: null }
    const takenBy = (look: (steps: CheckSteps) => unknown): number => {
      const steps = checkSteps()
      look(steps)
      return steps.taken
    }
    const once = takenBy((steps) => crowdedIn(flat, steps))
    expect(once).toBeGreaterThan(STEPS_OF_A_PAIR * crowdedIn(flat).size)
    expect(takenBy((steps) => crowdedWords(flat, null, [], 1, { steps, mayMove: () => false }))).toBe(once)
    expect(takenBy((steps) => crowdedWords(flat, null, [], 1, { steps }))).toBeGreaterThan(once)
    expect(() => crowdedIn(flat, checkSteps(once - 1))).toThrow(CheckStopped)
  })

  it('the labels that nearly touch something count what they are held against', () => {
    const doc = labelled(12, (at) => (at % 6 === 0 ? 'bread' : ''))
    const flat: Sight = { view: doc, routes: exactRoutes(doc), eye: null }
    const steps = checkSteps()
    labelsNear(flat, flat, [], [], 5, steps)
    expect(steps.taken).toBeGreaterThan(0)
  })

  it('names of two layers that lie over one another in the picture count', () => {
    // Shapes with no height hide nothing: what is counted is their names alone.
    const named = (floors: number): ArchDocument => {
      const doc = trays(40, { floors, label: 'Rye bread' })
      for (const node of Object.values(doc.nodes)) doc.nodes[node.id] = { ...node, kind: 'actor', position: { x: 0, z: 0 }, size: { ...node.size, height: 1 } }
      return doc
    }
    expect(readingOf(named(1))).toBeGreaterThan(0)
    expect(readingOf(named(2))).toBeGreaterThan(5 * readingOf(named(1)))
  })

  it('a diagram after the one that took them is still checked, and the one note names both', () => {
    const start = trays(60, { far: true })
    const doc = applyOps(start, [
      { op: 'createSubDiagram', shape: 't0', name: 'Oven' },
      { op: 'addShape', diagram: 'g1', id: 'a', kind: 'box', label: 'Door', position: { x: 0, z: 0 } },
      { op: 'addShape', diagram: 'g1', id: 'b', kind: 'box', label: 'Lamp', position: { x: 10, z: 10 } },
    ]).doc
    const bounded = checkReport(doc, {}, checkSteps(), { reading: checkSteps(500) })
    expect(bounded.findings).toEqual(checkReport(doc).findings)
    expect(bounded.findings).toContainEqual(expect.objectContaining({ kind: 'overlap', diagram: 'g1' }))
    expect(bounded.notChecked).toEqual([])
    const said = 'What is hard to read was not looked for in 2 diagrams: main, g1 "Oven". The drawing is too large or too crowded for that: arrange the shapes with { "op": "layout", "diagram": "g1" }, then check again. Of the others look at a picture.'
    expect(bounded.notes?.filter((note) => note.kind === 'reading-left-out')).toEqual([{ kind: 'reading-left-out', message: said, shapes: [] }])
    expect(describeCheck(bounded)).toContain(`\n- ${said}\n`)
  })

  it('where shapes lie on one another the next step is to arrange them, and after it the notes are there', () => {
    const heap = trays(60)
    for (const node of Object.values(heap.nodes)) heap.nodes[node.id] = { ...node, position: { x: 0, z: 0 } }
    const leftOut = (doc: ArchDocument): string[] => (checkReport(doc, {}, checkSteps(), { reading: checkSteps(20_000) }).notes ?? []).flatMap(({ kind, message }) => (kind === 'reading-left-out' ? [message] : []))
    expect(leftOut(heap)).toEqual(['What is hard to read was not looked for in main. The drawing is too large or too crowded for that: arrange the shapes with { "op": "layout" }, then check again.'])
    expect(leftOut(applyOps(heap, [{ op: 'layout' }]).doc)).toEqual([])
  })

  it('a check that has no steps left for them says the same', () => {
    const doc = trays(60)
    const taken = checkSteps()
    checkReport(doc, {}, taken)
    expect(checkReport(doc, {}, checkSteps(taken.taken + 100)).notes).toEqual([LEFT_OUT])
  })

  it('3,000 shapes side by side keep their notes', () => {
    const doc = trays(3000)
    const reading = checkSteps(READING_STEPS_AT_MOST)
    const report = checkReport(doc, {}, checkSteps(), { reading })
    expect(report.checked[0].in3d).toBe('usual')
    expect(report.notes ?? []).toEqual([])
    expect(reading.taken).toBeLessThan(READING_STEPS_AT_MOST / 4)
  })

  it('no example comes near the bound', () => {
    for (const { id } of SAMPLES) expect([id, checkAnswered(loadSample(id) as ArchDocument).notes?.some((note) => note.kind === 'reading-left-out') ?? false, readingOf(loadSample(id) as ArchDocument) < READING_STEPS_AT_MOST / 10]).toEqual([id, false, true])
  })
})
