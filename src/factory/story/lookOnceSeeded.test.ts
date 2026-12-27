import { describe, expect, it } from 'vitest'
import type { ID, Scenario, ScenarioStep, StepLook } from '../../model/types'
import type { Beat } from '../engine/types'
import { looksAt } from './looksAt'
import { namesWornAt, namesWornAtStep } from './namesWorn'

/*
 * Two hundred made-up stories of a print shop, by a seed: looks that stay and looks for one step mixed, as
 * drawn among them, steps told together, two diagrams, and beats in another order than the steps. At every
 * stop the sentences say the name that the stage wears.
 */

const BINDERY = 'bindery'
const SHAPES: readonly { nodeId: ID; diagram: ID | null; label: string }[] = [
  { nodeId: 'press', diagram: null, label: 'Press' },
  { nodeId: 'cutter', diagram: null, label: 'Cutter' },
  { nodeId: 'folder', diagram: null, label: 'Folder' },
  { nodeId: 'press', diagram: BINDERY, label: 'Stitcher' },
  { nodeId: 'glue', diagram: BINDERY, label: 'Glue pot' },
]

/** A generator of numbers from 0 up to 1 by a seed: the same seed gives the same numbers. */
function numbersBy(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state)
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296
  }
}

function madeUp(seed: number): { scenario: Scenario; beats: Beat[]; ids: ID[] } {
  const next = numbersBy(seed)
  const upTo = (most: number): number => Math.floor(next() * most)
  const ids = Array.from({ length: 2 + upTo(8) }, (_, at) => `p${at + 1}`)
  const steps: ScenarioStep[] = ids.map((id) => {
    const looks: StepLook[] = Array.from({ length: upTo(4) }, () => {
      const { nodeId: node, diagram } = SHAPES[upTo(SHAPES.length)]
      const ref = diagram === null ? { node } : { node, diagram }
      if (next() < 0.15) return { ...ref, asDrawn: true }
      const says = [next() < 0.7 ? { label: `${node} ${upTo(5)}` } : {}, next() < 0.3 ? { state: `s${upTo(3)}` } : {}, next() < 0.3 ? { style: { fill: '#2f8f83' } } : {}]
      const said = Object.assign({}, ...says) as Pick<StepLook, 'label' | 'state' | 'style'>
      return { ...ref, ...(Object.keys(said).length > 0 ? said : { label: `${node} kept` }), ...(next() < 0.5 ? { forThisStep: true as const } : {}) }
    })
    return { id, hops: [], say: id, ...(looks.length > 0 ? { looks } : {}) }
  })
  // The steps in an order of their own, some left untold, cut into stops of one, two or three.
  const order = ids.map((id) => ({ id, key: next() })).sort((a, b) => a.key - b.key).filter(() => next() < 0.9).map(({ id }) => id)
  const told: ID[][] = []
  while (order.length > 0) told.push(order.splice(0, 1 + upTo(3)))
  return { scenario: { id: `run${seed}`, name: 'A print run', steps } as Scenario, beats: told.map((list, index) => ({ index, step: list[0], steps: list }) as unknown as Beat), ids }
}

const oneEachOf = (ids: readonly ID[]): Beat[] => ids.map((id, index) => ({ index, step: id, steps: [id] }) as unknown as Beat)
const byStage = (scenario: Scenario, beats: readonly Beat[], beat: number): string[] => SHAPES.map((shape) => looksAt(scenario, beats, beat, shape.diagram).get(shape.nodeId)?.label ?? shape.label)

const SEEDS = Array.from({ length: 200 }, (_, at) => 4201 + at * 37)

describe('200 made-up stories with looks for one step', () => {
  it('at every stop the sentences say the names that the stage wears', () => {
    let once = 0
    for (const seed of SEEDS) {
      const { scenario, beats } = madeUp(seed)
      once += scenario.steps.flatMap((step) => step.looks ?? []).filter((look) => look.forThisStep).length
      for (let beat = -1; beat <= beats.length; beat++) expect(SHAPES.map(namesWornAt(scenario, beats, beat)), `seed ${seed}, beat ${beat}`).toEqual(byStage(scenario, beats, beat))
    }
    expect(once).toBeGreaterThan(200)
  })

  it('at a step that no beat tells they say what the stage wears where each step is told in a stop of its own, in the order of the story', () => {
    for (const seed of SEEDS) {
      const { scenario, ids } = madeUp(seed)
      const beats = oneEachOf(ids)
      ids.forEach((id, at) => expect(SHAPES.map(namesWornAtStep(scenario, [id])), `seed ${seed}, step ${id}`).toEqual(byStage(scenario, beats, at)))
    }
  })

  it('of steps told together they count the looks for one step of each, as a stop that tells them after every step before them', () => {
    for (const seed of SEEDS) {
      const { scenario, ids } = madeUp(seed)
      const next = numbersBy(seed + 1)
      const together = ids.filter(() => next() < 0.4)
      if (together.length === 0) continue
      const last = ids.lastIndexOf(together[together.length - 1])
      const before = ids.slice(0, last).filter((id) => !together.includes(id))
      const beats = [...oneEachOf(before), { index: before.length, step: together[0], steps: together } as unknown as Beat]
      expect(SHAPES.map(namesWornAtStep(scenario, together)), `seed ${seed}, steps ${together.join(' ')}`).toEqual(byStage(scenario, beats, before.length))
    }
  })

  it('reads each look once for all the stops of a story, however often a stop is asked', () => {
    for (const seed of SEEDS.slice(0, 20)) {
      const { scenario, beats } = madeUp(seed)
      const counts: number[] = []
      for (const look of scenario.steps.flatMap((step) => step.looks ?? [])) {
        const place = counts.push(0) - 1
        const node = look.node
        Object.defineProperty(look, 'node', { enumerable: true, get: () => (counts[place]++, node) })
      }
      SHAPES.map(namesWornAt(scenario, beats, 0))
      const first = [...counts]
      for (let again = 0; again < 3; again++) for (let beat = 0; beat < beats.length; beat++) SHAPES.map(namesWornAt(scenario, beats, beat))
      expect(counts, `seed ${seed}`).toEqual(first)
    }
  })
})
