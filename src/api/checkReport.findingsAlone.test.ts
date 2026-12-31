import { afterEach, describe, expect, it, vi } from 'vitest'
import { loadSample, SAMPLES } from '../samples'
import type { ArchDocument } from '../model/types'
import { checkReport } from './check'
import { checkSteps } from './checkBound'
import { planCures } from './cures'
import { fixingSteps, leftToFix, planFix } from './fixOperation'
import { hiddenIn3d } from './hiddenIn3d'
import { applyOps, createFromOps } from './ops'
import { smallNamesIn } from './pictureNames'
import { depot } from './testing/depotDrawings'

/**
 * A check that is asked for its findings alone (`notes: false`) finds what the whole check finds and takes the same
 * steps, and does not work out how the drawing reads: what 3D hides, and the names that a picture draws small.
 */

vi.mock('./hiddenIn3d', async (importOriginal) => {
  const real = await importOriginal<typeof import('./hiddenIn3d')>()
  return { ...real, hiddenIn3d: vi.fn(real.hiddenIn3d) }
})

vi.mock('./pictureNames', async (importOriginal) => {
  const real = await importOriginal<typeof import('./pictureNames')>()
  return { ...real, smallNamesIn: vi.fn(real.smallNamesIn) }
})

const looksAtReading = (): number => vi.mocked(hiddenIn3d).mock.calls.length + vi.mocked(smallNamesIn).mock.calls.length

/** Two shapes with a diagram inside one of them, in which a connector goes round its own end. */
function loopInside(): ArchDocument {
  return createFromOps('Loop inside', [
    { op: 'addShape', kind: 'roundedBox', label: 'Oven', position: { x: 0, z: 0 } },
    { op: 'addShape', kind: 'roundedBox', label: 'Counter', position: { x: 400, z: 0 } },
    { op: 'connect', from: 'Oven', to: 'Counter' },
    { op: 'createSubDiagram', shape: 'Oven', name: 'Inside the oven' },
    { op: 'addShape', diagram: 'g1', kind: 'roundedBox', label: 'Dough', position: { x: 0, z: 0 } },
    { op: 'addShape', diagram: 'g1', kind: 'roundedBox', label: 'Bread', position: { x: -300, z: 40 } },
    { op: 'connect', diagram: 'g1', from: 'Dough', to: 'Bread', fromSide: 'e', toSide: 'w', label: 'bakes' },
  ]).doc
}

const apart = (doc: ArchDocument): ArchDocument => applyOps(doc, [{ op: 'setSettings', layersApart: true }]).doc

const DRAWINGS: ReadonlyArray<[string, () => ArchDocument]> = [
  ['a diagram inside a shape', loopInside],
  ['a depot with shapes close together', () => depot(1, { placed: 'tight' })],
  ...SAMPLES.map(({ id }): [string, () => ArchDocument] => [id, () => loadSample(id)!]),
  ...SAMPLES.slice(0, 2).map(({ id }): [string, () => ArchDocument] => [`${id} with its layers apart`, () => apart(loadSample(id)!)]),
]

describe('a check that is asked for its findings alone', () => {
  afterEach(() => vi.clearAllMocks())

  it.each(DRAWINGS)('finds what the whole check finds, in as many steps: %s', (_, make) => {
    const [wholeSteps, aloneSteps] = [checkSteps(), checkSteps()]
    const whole = checkReport(make(), {}, wholeSteps)
    vi.clearAllMocks()
    const alone = checkReport(make(), {}, aloneSteps, { notes: false })
    expect(looksAtReading()).toBe(0)
    expect(alone.findings).toEqual(whole.findings)
    expect(alone.checked.map(({ diagram, findings }) => [diagram, findings])).toEqual(whole.checked.map(({ diagram, findings }) => [diagram, findings]))
    expect(aloneSteps.taken).toBe(wholeSteps.taken)
  })

  it('stops at the same place where the steps are spent', () => {
    const steps = checkSteps()
    checkReport(depot(1, { placed: 'tight' }), {}, steps)
    for (const share of [0.3, 0.9, 0.999]) {
      const bound = Math.floor(steps.taken * share)
      const whole = checkReport(depot(1, { placed: 'tight' }), {}, checkSteps(bound))
      const alone = checkReport(depot(1, { placed: 'tight' }), {}, checkSteps(bound), { notes: false })
      expect(alone.findings).toEqual(whole.findings)
      expect(whole.findings[0].kind).toBe('too-large')
    }
  })

  it('is what a plan of cures asks, the operation fix of the diagrams it leaves, and the count of what a layout left', () => {
    const doc = depot(1, { placed: 'tight' })
    checkReport(doc)
    expect(looksAtReading(), 'the whole check looks').toBeGreaterThan(0)
    vi.clearAllMocks()
    expect(planCures(doc).before).toBeGreaterThan(0)
    expect(planFix(loopInside(), { everywhere: false }, null, fixingSteps()).elsewhere?.found).toHaveLength(1)
    expect(leftToFix(doc, new Map([[null, 5]]))?.count).toBe(5)
    expect(looksAtReading()).toBe(0)
  })
})
