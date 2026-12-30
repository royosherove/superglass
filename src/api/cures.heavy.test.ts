import { afterEach, describe, expect, it, vi } from 'vitest'
import { searchSteps } from '../geometry/path'
import { createNode } from '../model/defaults'
import type { ArchDocument, SubDiagram } from '../model/types'
import { checkReport } from './check'
import { checkSteps } from './checkBound'
import { planCures } from './cures'
import { depot } from './testing/depotDrawings'

/**
 * A plan of cures (./cures.ts) for a drawing that is heavy: with large pictures, with long texts, and with long
 * ways to search. Each row counts what the plan hands to the check or what it tells of its steps, never a clock.
 */

vi.mock('./check', async (original) => {
  const real = await original<typeof import('./check')>()
  return { ...real, checkReport: vi.fn(real.checkReport) }
})
const checks = vi.mocked(checkReport)

const LETTERS = 40_000_000

/** The drawing with one shape more, away from all others. */
function beside(doc: ArchDocument, more: object): ArchDocument {
  const shape = { ...createNode({ kind: 'image', layerId: doc.groundLayerId, x: 9000, z: 9000 }), id: 'photo', ...more }
  return { ...doc, nodes: { ...doc.nodes, photo: shape } }
}

/** The drawing with a copy of itself inside. */
function withInside(doc: ArchDocument): ArchDocument {
  const { layers, groundLayerId, nodes, edges, views } = doc
  const inside: SubDiagram = { id: 'g1', name: 'Hall', layers, groundLayerId, nodes, edges, views }
  return { ...doc, diagrams: { g1: inside } }
}

describe('a plan of cures for a heavy drawing', () => {
  afterEach(() => void checks.mockReset())

  const doc = depot(3, { placed: 'laid', routing: 'straight' })

  it('hands no check the text of a picture, and cures what it cures without one', () => {
    const picture = beside(doc, { imageSrc: `data:image/png;base64,${'A'.repeat(LETTERS)}` })
    const plan = planCures(withInside(picture), { stepsAtMost: 40_000_000 })
    expect(checks.mock.calls.length).toBeGreaterThan(5)
    const handed = checks.mock.calls.flatMap(([one]) => [one, ...Object.values(one.diagrams ?? {})].flatMap(({ nodes }) => Object.values(nodes)))
    expect(handed.some(({ id }) => id === 'photo')).toBe(true)
    expect(handed.filter(({ imageSrc }) => imageSrc !== undefined)).toEqual([])
    expect(plan).toEqual(planCures(withInside(beside(doc, {})), { stepsAtMost: 40_000_000 }))
    expect(picture.nodes.photo.imageSrc).toHaveLength(LETTERS + 22)
  })

  it('counts the letters of the drawing as steps before each check', () => {
    const tells = (drawing: ArchDocument): { steps: number; checked: number } => {
      const steps = checkSteps(Infinity)
      checks.mockClear()
      planCures(drawing, { steps })
      return { steps: steps.taken, checked: checks.mock.calls.length }
    }
    const [short, long] = [tells(beside(doc, { artSvg: '' })), tells(beside(doc, { artSvg: ' '.repeat(100_000) }))]
    expect(long.checked).toBe(short.checked)
    expect(long.steps - short.steps).toBeGreaterThanOrEqual(100_000 * long.checked)
  })

  it('reads the shapes of a drawing with many layers once: the list that the ways share cannot be written', () => {
    planCures(withInside(doc))
    for (const [one] of checks.mock.calls) {
      const looked = one.diagrams?.g1 ?? one
      expect(Object.isFrozen(looked.nodes)).toBe(true)
    }
  })

  it('counts the searches of the level that it reads once more before the first way is tried', () => {
    const crowded = depot(4, { placed: 'tight', times: 5 })
    const steps = checkSteps()
    const before = searchSteps()
    checkReport(crowded, {}, steps)
    const once = searchSteps() - before
    const from = searchSteps()
    expect(planCures(crowded, { stepsAtMost: steps.taken * 1.5 }).ended).toBe(true)
    expect(searchSteps() - from).toBeLessThan(once * 1.1)
  })
})
