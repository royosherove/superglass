import { expect, it, vi } from 'vitest'
import type { ArchDocument, ShapeKind } from '../model/types'
import { ordersIn } from './arrangedLeaves'
import { checkWork } from './check'
import { planTidy } from './connectorTidy'
import { labelsWork, lookWork } from './lookWork'
import { applyOps } from './ops'
import { chooseSides } from './reroute'
import { setDownAnywhere } from './testing/yard'

// The arrangements that a layout tries are counted by its choosings of sides: one for each.
vi.mock('./reroute', async (importOriginal) => {
  const real = await importOriginal<typeof import('./reroute')>()
  return { ...real, chooseSides: vi.fn(real.chooseSides) }
})

/** A drawing of 24 shapes and 24 connectors that cross, each shape with a label of so many letters. */
function labelled(letters: number, kind: ShapeKind): ArchDocument {
  const [{ doc }] = setDownAnywhere(1)
  for (const node of Object.values(doc.nodes)) Object.assign(node, { kind, label: 'flour and water '.repeat(Math.ceil(letters / 16)).slice(0, letters) })
  return doc
}

it('a look at a drawing of short names is hardly more work than holding its things against each other, and one at names of thousands of letters is mostly its letters', () => {
  const [short, long] = [labelled(12, 'person'), labelled(8_000, 'person')]
  expect(lookWork(short)).toBeLessThan(1.05 * checkWork(short))
  expect(checkWork(long)).toBe(checkWork(short))
  expect(lookWork(long)).toBeGreaterThan(10 * checkWork(long))
  expect(labelsWork(long)).toBe(lookWork(long) - checkWork(long))
})

it('a layout of 24 shapes tries many orders where their names are short, a few where each has 8,000 letters, and none where each has 10,000', () => {
  const tried = (letters: number): number => {
    vi.mocked(chooseSides).mockClear()
    applyOps(labelled(letters, 'person'), [{ op: 'layout' }])
    return vi.mocked(chooseSides).mock.calls.length
  }
  const [short, long, longest] = [tried(12), tried(8_000), tried(10_000)]
  expect(short).toBeGreaterThan(25)
  expect(long).toBeLessThan(8)
  expect(longest).toBe(1)
})

it.each([['24', 24], ['more connectors than a layout counts by their routes', 80]])('each count of the crossings of an arrangement tells its letters, with connectors: %s', (_, connectors) => {
  const told = (letters: number): number => {
    const doc = labelled(letters, 'box')
    for (let at = 24; at < connectors; at++) doc.edges[`e${at}`] = { ...doc.edges[`e${at % 24}`], id: `e${at}` }
    let units = 0
    ordersIn(doc, null).crossings(doc, [], (more) => (units += more))
    return units - labelsWork(doc)
  }
  expect(told(8_000)).toBe(told(12))
})

it('a tidy tells the letters of a drawing each time that it checks the whole of it', () => {
  // On the face of a box a label turns no route: the two drawings differ in their letters alone.
  const told = (doc: ArchDocument): number => {
    let units = 0
    planTidy(doc, Object.keys(doc.edges), true, undefined, (more) => (units += more))
    return units
  }
  const [short, long] = [labelled(12, 'box'), labelled(8_000, 'box')]
  const checks = (told(long) - told(short)) / (labelsWork(long) - labelsWork(short))
  expect(checks).toBeGreaterThan(0)
  expect(checks).toBeCloseTo(Math.round(checks), 6)
})
