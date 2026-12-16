import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createDocument } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { applyOps } from './ops'

// Every asking of the engine's reading is watched, with how many shapes that reading placed; the reading itself is the real one.
const placed = vi.hoisted(() => [] as number[])
vi.mock('../factory/engine', async (importOriginal) => {
  const real = await importOriginal<typeof import('../factory/engine')>()
  const readFactory: typeof real.readFactory = (...given) => {
    const graph = real.readFactory(...given)
    placed.push(graph.stations.size)
    return graph
  }
  return { ...real, readFactory }
})

const STORY = 'Asks'
const SIZES = [100, 1_000, 2_000]
/** A batch with no operation, a setting and a new shape, each with how many shapes it adds. */
const BATCHES: Array<{ ops: Array<Record<string, unknown>>; adds: number }> = [
  { ops: [], adds: 0 },
  { ops: [{ op: 'setSettings', showGrid: false }], adds: 0 },
  { ops: [{ op: 'addShape', label: 'One more' }], adds: 1 },
]

/**
 * A drawing with so many shapes in the diagram inside the shape Holder and as many on its page, made in memory.
 * Holder alone opens that diagram, or with `many` three of four shapes of the page open it. The shape Asker hands
 * on to Docs: the one step of the story, where `story` asks for one (`steps: false` leaves the story without it).
 */
function drawing(inside: number, { many = false, story = false, steps = true } = {}): ArchDocument {
  const doc = applyOps(createDocument('Large'), [
    { op: 'addShape', label: 'Holder' },
    { op: 'createSubDiagram', shape: 'Holder', name: 'Inside' },
    { op: 'addShape', concept: 'rag-db', label: 'Docs' },
    { op: 'addShape', label: 'Asker' },
    { op: 'addShape', diagram: 'Inside', label: 'In' },
    { op: 'connect', from: 'Holder', to: 'Docs' },
    { op: 'connect', from: 'Asker', to: 'Docs' },
    ...(story ? [{ op: 'setScenario', scenario: STORY, steps: steps ? [{ hop: 'Asker -> Docs', say: 'It asks.' }] : [] }] : []),
  ]).doc
  const [holder, docs, asker] = Object.values(doc.nodes)
  const within = Object.values(doc.diagrams ?? {})[0]
  const [first] = Object.values(within.nodes)
  const at = (place: number) => ({ x: (place % 100) * 220, z: Math.floor(place / 100) * 140 })
  for (let place = 3; place < inside; place++) {
    const from = place % 4 === 0 ? docs : many ? holder : asker
    doc.nodes[`p${place}`] = { ...structuredClone(from), id: `p${place}`, label: `P ${place}`, position: at(place) }
  }
  for (let place = 1; place < inside; place++) within.nodes[`i${place}`] = { ...structuredClone(first), id: `i${place}`, label: `I ${place}`, position: at(place) }
  return doc
}

/** How many shapes the readings of one batch on that drawing placed, one figure a reading. */
function placedBy(doc: ArchDocument, ops: Array<Record<string, unknown>>): number[] {
  placed.length = 0
  applyOps(doc, ops)
  return [...placed]
}

describe('how often a batch reads its drawing as a factory', () => {
  beforeEach(() => {
    placed.length = 0
  })

  it('a batch on a drawing with no story reads the factory no time, with 100, 1,000 and 2,000 shapes inside a shape: a batch with no operation, a setting and a new shape', () => {
    for (const doc of [...SIZES.map((inside) => drawing(inside)), drawing(100, { many: true })]) {
      for (const { ops } of BATCHES) expect(placedBy(doc, ops)).toEqual([])
    }
  })

  it('a batch on a drawing whose stories have no step reads the factory no time', () => {
    const doc = drawing(100, { story: true, steps: false })
    expect(doc.factory?.scenarios).toHaveLength(1)
    for (const { ops } of BATCHES) expect(placedBy(doc, ops)).toEqual([])
  })

  it('a batch on a drawing with a story that has a step reads the factory once, and places each shape of the drawing once where one shape opens the diagram inside', () => {
    for (const inside of SIZES) {
      const doc = drawing(inside, { story: true })
      for (const { ops, adds } of BATCHES) expect(placedBy(doc, ops)).toEqual([2 * inside + adds])
    }
  })

  it('a batch that leaves a story with more steps that cannot happen reads the factory twice and names the story', () => {
    const doc = drawing(100, { story: true })
    placed.length = 0
    // The connector of the step leaves a shape now that the work of the story has not reached.
    const { warnings } = applyOps(doc, [{ op: 'updateConnector', connector: { from: 'Asker', to: 'Docs' }, from: 'Holder' }])
    expect(warnings).toEqual([`Scenario "${STORY}": 1 of its steps cannot happen now.`])
    expect(placed).toHaveLength(2)
  })

  it('an unwrap in a drawing with no story reads the factory once, for its way in, and says no story', () => {
    const none = drawing(100)
    const emptied = applyOps(drawing(100, { story: true }), [{ op: 'removeScenario', scenario: STORY }]).doc
    expect(none.factory).toBeUndefined()
    expect(emptied.factory?.scenarios).toEqual([])
    for (const doc of [none, emptied]) {
      placed.length = 0
      const { results } = applyOps(doc, [{ op: 'unwrapShape', shape: 'Holder' }])
      expect(placed).toHaveLength(1)
      expect(results[0].say).toMatch(/^Unwrapped /)
      expect(results[0].say).not.toMatch(/stor(y|ies)/)
    }
  })

  it('a drawing laid in memory whose stories are no list of stories: a batch throws where the list cannot be read, and says nothing of a story whose steps are no list', () => {
    const whole = drawing(100, { story: true }).factory!
    const [story] = whole.scenarios
    const laid = (scenarios: unknown): ArchDocument => ({ ...drawing(100), factory: { ...whole, scenarios } as unknown as ArchDocument['factory'] })
    for (const scenarios of [5, 'abc', {}, new Set([story]), [5, 'text', null], [story, null]]) {
      expect(() => applyOps(laid(scenarios), [])).toThrow(TypeError)
      expect(() => applyOps(laid(scenarios), [{ op: 'unwrapShape', shape: 'Holder' }])).toThrow(TypeError)
    }
    for (const steps of ['abc', 7, { length: 2 }, {}]) {
      expect(applyOps(laid([{ ...story, steps }]), []).warnings).toEqual([])
      expect(() => applyOps(laid([{ ...story, steps }]), [{ op: 'unwrapShape', shape: 'Holder' }])).toThrow(TypeError)
    }
  })
})
