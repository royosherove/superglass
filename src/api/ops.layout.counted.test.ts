import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createDocument, createEdge, createNode } from '../model/defaults'
import { checkContent, checkWork, loopsLeft, ROUTE_WORK } from './check'
import { tooLong } from './layoutShapes'
import { applyOps, BATCH_LAYOUT_WORK_AT_MOST, TOO_MUCH_ARRANGING } from './ops'
import { wideOverSmall } from './testing/yard'

// The askings of the check by a layout are watched; the check itself is the real one.
vi.mock('./check', async (importOriginal) => {
  const real = await importOriginal<typeof import('./check')>()
  return { ...real, checkContent: vi.fn(real.checkContent), loopsLeft: vi.fn(real.loopsLeft) }
})

const checks = vi.mocked(checkContent)
const walks = vi.mocked(loopsLeft)

/** What `run` answers, and how often the check of a drawing and the walk for loops were asked meanwhile. */
function askings<T>(run: () => T): { answer: T; asked: number } {
  checks.mockClear()
  walks.mockClear()
  return { answer: run(), asked: checks.mock.calls.length + walks.mock.calls.length }
}

describe('what the layouts of a batch ask of the check', () => {
  // In braces: a function that a hook returns is run again when its row ends.
  beforeEach(() => {
    checks.mockClear()
    walks.mockClear()
  })

  it('layouts of every layer of 3,000 shapes in rows are refused where the checks that they asked have used the budget up, and a batch of twice the layouts asks the check no more often', () => {
    // Arranged once before: each layout after it asks the same checks of the same drawing, which holds no diagram inside a shape.
    const drawing = applyOps(wideOverSmall(1_500).drawing, [{ op: 'layout', force: true }]).doc
    const force = { op: 'layout', force: true }
    const each = askings(() => applyOps(drawing, [force])).asked
    const begin = Math.ceil(BATCH_LAYOUT_WORK_AT_MOST / (each * checkWork(drawing)))
    const asked = [begin + 1, 2 * (begin + 1)].map((count) => {
      const batch = askings(() => {
        expect(() => applyOps(drawing, Array.from({ length: count }, () => force))).toThrow(`ops[${begin}] (layout): ${TOO_MUCH_ARRANGING}`)
      })
      return batch.asked
    })
    expect(each).toBeGreaterThan(0)
    expect(asked).toEqual([begin * each, begin * each])
  }, 60_000)

  it('layouts of a small drawing of many connectors are refused where the routes that their checks work out have used the budget up, and one such layout is far under it', () => {
    const chain = createDocument('Chain')
    for (let at = 0; at < 60; at++) {
      chain.nodes[`n${at}`] = createNode({ id: `n${at}`, layerId: chain.layers[0].id, x: at * 300, z: 0, label: `N${at}` })
      if (at > 0) chain.edges[`e${at}`] = createEdge({ id: `e${at}`, source: `n${at - 1}`, target: `n${at}` })
    }
    const force = { op: 'layout', force: true }
    // Arranged once before: each layout after it asks the same checks of the same drawing.
    const drawing = applyOps(chain, [force]).doc
    const each = askings(() => applyOps(drawing, [force])).asked
    const told = each * checkWork(drawing)
    expect(each * 59 * ROUTE_WORK, 'the routes are nearly all that such a layout tells').toBeGreaterThan(0.9 * told)
    expect(BATCH_LAYOUT_WORK_AT_MOST / told, 'one layout is far under the budget').toBeGreaterThan(100)
    const begin = Math.ceil(BATCH_LAYOUT_WORK_AT_MOST / told)
    expect(() => applyOps(drawing, Array.from({ length: begin + 1 }, () => force))).toThrow(`ops[${begin}] (layout): ${TOO_MUCH_ARRANGING}`)
  }, 60_000)

  it('a layout of some shapes whose search for room ended at its bound asks the check no time, and its answer counts no findings', () => {
    const { drawing, wide } = wideOverSmall(900)
    const { answer, asked } = askings(() => applyOps(drawing, [{ op: 'layout', shapes: wide }]))
    expect(asked).toBe(0)
    expect(answer.results).toEqual([{ op: 'layout', ids: [], layers: [drawing.layers[0].id], rerouted: [], say: 'Left the 900 shapes where they are.' }])
    expect(answer.warnings).toEqual([`ops[0] (layout): ${tooLong(900)}`])
  }, 60_000)

  it('such a layout still names the zone that it left out and the locked shape, and says nothing after them', () => {
    const { drawing, wide } = wideOverSmall(900)
    drawing.nodes.s0.locked = true
    drawing.nodes.area = createNode({ id: 'area', layerId: drawing.layers[0].id, kind: 'zone', x: -90_000, z: -90_000, label: 'Area', size: { width: 400, depth: 400 } })
    const { answer, asked } = askings(() => applyOps(drawing, [{ op: 'layout', shapes: [...wide, 's0', 'area'] }]))
    expect(asked).toBe(0)
    expect(answer.results[0]).toMatchObject({ ids: [], say: 'Left the 901 shapes where they are.' })
    expect(answer.results[0]).not.toHaveProperty('findings')
    expect(answer.warnings).toEqual([
      'ops[0] (layout): left 1 zone of "shapes" out ("Area" (area)): arranging shapes moves and resizes no zone.',
      `ops[0] (layout): ${tooLong(900)}`,
      'ops[0] (layout): left 1 locked shape where it is (s0).',
    ])
  }, 60_000)
})
