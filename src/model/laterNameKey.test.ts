import { afterEach, describe, expect, it, vi } from 'vitest'
import { createDocument, createNode } from './defaults'
import { shapeAsOf } from './phases'
import type { ArchDocument, ID, LaterShape, NodeItem } from './types'

/*
 * What the layer of later phases works to answer a shape whose every entry says a long name: the work is
 * counted, never timed. The drawing has thirteen phases, and each shape says a name of 10,000 letters from
 * each of the twelve later ones on.
 */

const PHASES: ID[] = Array.from({ length: 13 }, (_, at) => `ph_stage_${at}`)
const LAST = PHASES[PHASES.length - 1]
const LETTERS = 10_000
const ASKS = 5

/** A name of 10,000 letters that no other phase and no other shape says. */
const longName = (shape: number, phase: number): string => `${shape}.${phase} `.padEnd(LETTERS, 'n')

/** How often the name of an entry was read. */
let reads = 0

/** An entry whose name counts each read of it. */
function countedEntry(from: ID, name: string): LaterShape {
  const entry = { from } as LaterShape
  Object.defineProperty(entry, 'label', { enumerable: true, get: () => ((reads += 1), name) })
  return entry
}

/** A drawing of `shapes` shapes of the first phase, each renamed by every later phase. */
function drawing(shapes: number): ArchDocument {
  const doc = createDocument()
  doc.phases = PHASES.map((id, at) => ({ id, name: `Stage ${at}` }))
  const layer = Object.keys(doc.layers)[0]
  for (let shape = 0; shape < shapes; shape += 1) {
    const node: NodeItem = { ...createNode({ kind: 'box', layerId: layer }), label: `Shape ${shape}` }
    node.later = PHASES.slice(1).map((from, at) => countedEntry(from, longName(shape, at + 1)))
    doc.nodes[node.id] = node
  }
  return doc
}

/** Every shape asked as of the last phase, `ASKS` times over: the letters that were written out as JSON on the way, and the reads of a name. */
function workOf(doc: ArchDocument): { written: number; reads: number; answers: NodeItem[] } {
  const stringify = JSON.stringify
  let written = 0
  const spy = vi.spyOn(JSON, 'stringify').mockImplementation((...args: Parameters<typeof stringify>) => {
    const text = stringify(...args)
    written += text?.length ?? 0
    return text
  })
  reads = 0
  let answers: NodeItem[] = []
  for (let ask = 0; ask < ASKS; ask += 1) answers = Object.values(doc.nodes).map((shape) => shapeAsOf(doc, shape, LAST))
  spy.mockRestore()
  return { written, reads, answers }
}

afterEach(() => vi.restoreAllMocks())

describe('a shape that says a long name from each of twelve later phases on, asked as of the last', () => {
  it('bears the name of the last phase, and is the same object at every ask', () => {
    const doc = drawing(3)
    const first = Object.values(doc.nodes).map((shape) => shapeAsOf(doc, shape, LAST))
    expect(first.map((shape) => shape.label)).toEqual([0, 1, 2].map((shape) => longName(shape, 12)))
    expect(Object.values(doc.nodes).map((shape) => shapeAsOf(doc, shape, LAST))).toEqual(first)
    Object.values(doc.nodes).forEach((shape, at) => expect(shapeAsOf(doc, shape, LAST)).toBe(first[at]))
    expect(shapeAsOf(doc, Object.values(doc.nodes)[0], PHASES[5]).label).toBe(longName(0, 5))
  })

  it('writes no letter of a name out to answer', () => {
    expect(workOf(drawing(40)).written).toBe(0)
  })

  it('reads the names of twice the shapes no more than about twice as often', () => {
    const [some, twice] = [workOf(drawing(40)), workOf(drawing(80))]
    expect(some.reads).toBeGreaterThan(0)
    expect(twice.reads).toBeLessThanOrEqual(some.reads * 2.2)
    // Each entry is read a few times at an ask, however long its name is.
    expect(some.reads).toBeLessThanOrEqual(40 * 12 * ASKS * 8)
  })

  it('answers anew for a shape that says other entries', () => {
    const doc = drawing(1)
    const shape = Object.values(doc.nodes)[0]
    const before = shapeAsOf(doc, shape, LAST)
    const said = { ...shape, later: [...(shape.later ?? []).slice(0, 11), { from: LAST, label: 'Short' }] }
    expect(shapeAsOf(doc, said, LAST).label).toBe('Short')
    expect(shapeAsOf(doc, shape, LAST)).toBe(before)
  })
})
