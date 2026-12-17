import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createDocument, createEdge, createNode } from '../model/defaults'
import type { ArchDocument, SubDiagram } from '../model/types'
import { loadSample } from '../samples'
import { roomFor } from '../testing/time'
import { checkContent, checkWork, loopsLeft, ROUTE_WORK } from './check'
import { tooLong } from './layoutShapes'
import { applyOps, BATCH_LAYOUT_WORK_AT_MOST, TOO_MUCH_ARRANGING } from './ops'
import { crowded, wideOverSmall } from './testing/yard'

/** What the layouts told the budget of their batch since it was last set to nought: by their checks, and by their choosings of sides. */
const told = vi.hoisted(() => ({ checks: 0, sides: 0 }))

// The askings of the check by a layout are watched, and what each check tells; the check itself is the real one.
vi.mock('./check', async (importOriginal) => {
  const real = await importOriginal<typeof import('./check')>()
  const checkWork: typeof real.checkWork = (content) => {
    const units = real.checkWork(content)
    told.checks += units
    return units
  }
  return { ...real, checkContent: vi.fn(real.checkContent), checkWork, loopsLeft: vi.fn(real.loopsLeft) }
})

// So are the choosings of sides, and what each tells.
vi.mock('./reroute', async (importOriginal) => {
  const real = await importOriginal<typeof import('./reroute')>()
  const chooseSides: typeof real.chooseSides = (doc, content, only, count, ...bound) => real.chooseSides(doc, content, only, count && ((units) => (told.sides += units, count(units))), ...bound)
  return { ...real, chooseSides: vi.fn(chooseSides) }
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
  }, roomFor(53))

  it('layouts of a small drawing of many connectors are refused where the routes that their checks work out, with what their choosings of sides tell, have used the budget up, and one such layout is far under it', () => {
    const chain = createDocument('Chain')
    for (let at = 0; at < 60; at++) {
      chain.nodes[`n${at}`] = createNode({ id: `n${at}`, layerId: chain.layers[0].id, x: at * 300, z: 0, label: `N${at}` })
      if (at > 0) chain.edges[`e${at}`] = createEdge({ id: `e${at}`, source: `n${at - 1}`, target: `n${at}` })
    }
    const force = { op: 'layout', force: true }
    // Arranged once before: each layout after it moves nothing, so it asks the same checks of the same drawing and
    // each of its choosings works out the first route of every connector and tries no other side.
    const drawing = applyOps(chain, [force]).doc
    told.sides = 0
    const each = askings(() => applyOps(drawing, [force])).asked
    // A connector between two shapes that stand side by side is routed without a search: such a choosing tells next to nothing.
    const chosen = told.sides
    const work = each * checkWork(drawing) + chosen
    expect(chosen).toBeLessThan(0.01 * work)
    expect(each * 59 * ROUTE_WORK, 'the routes of the checks are nearly all that such a layout tells').toBeGreaterThan(0.9 * work)
    expect(BATCH_LAYOUT_WORK_AT_MOST / work, 'one layout is far under the budget').toBeGreaterThan(100)
    const begin = Math.ceil(BATCH_LAYOUT_WORK_AT_MOST / work)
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

/**
 * `example` with so many diagrams inside it (big1, big2, and so on), each a copy of its main diagram under ids of
 * its own, opened by a new shape of the main diagram.
 */
function withCopiesInside(example: ArchDocument, count: number): ArchDocument {
  const drawing = structuredClone(example)
  const main = JSON.stringify({ layers: drawing.layers, groundLayerId: drawing.groundLayerId, nodes: drawing.nodes, edges: drawing.edges })
  const ids = [...drawing.layers.map((layer) => layer.id), ...Object.keys(drawing.nodes), ...Object.keys(drawing.edges)]
  const opener = Object.values(drawing.nodes).find((node) => node.kind !== 'zone' && node.kind !== 'text')!
  drawing.diagrams = { ...drawing.diagrams }
  for (let k = 1; k <= count; k++) {
    // Every id is written anew wherever it stands: as a key, and where a shape, a connector or a layer names another.
    let copy = main
    for (const id of ids) copy = copy.split(`"${id}"`).join(`"k${k}x${id}"`)
    const inside = JSON.parse(copy) as Pick<SubDiagram, 'layers' | 'groundLayerId' | 'nodes' | 'edges'>
    for (const node of Object.values(inside.nodes)) delete node.explodesTo
    drawing.diagrams[`big${k}`] = { id: `big${k}`, name: `Big ${k}`, ...inside, views: [] }
    drawing.nodes[`opens${k}`] = { ...structuredClone(opener), id: `opens${k}`, label: `Opens ${k}`, position: { ...opener.position, x: 5000 + k * 400 }, explodesTo: `big${k}` }
  }
  return drawing
}

describe('what a batch of layouts that somebody would send tells the budget', () => {
  /** What the layouts of `ops` told the budget of their batch, which is carried out on `drawing`. */
  function toldBy(drawing: ArchDocument, ops: unknown[]): number {
    Object.assign(told, { checks: 0, sides: 0 })
    expect(applyOps(drawing, ops).results).toHaveLength(ops.length)
    return told.checks + told.sides
  }

  it.each([
    ['agent-platform-2027', 'plain', {}],
    ['agent-platform-2027', 'with "force"', { force: true }],
    ['ai-software-factory', 'plain', {}],
    ['ai-software-factory', 'with "force"', { force: true }],
  ])(
    'one layout of each of eight diagrams inside %s, each a copy of its main diagram, is carried out in one batch: %s',
    (id, _how, extra) => {
      const drawing = withCopiesInside(loadSample(id)!, 8)
      expect(applyOps(drawing, Array.from({ length: 8 }, (_, at) => ({ op: 'layout', diagram: `big${at + 1}`, ...extra }))).results).toHaveLength(8)
    },
    roomFor(17),
  )

  it.each(['agent-platform-2027', 'ai-software-factory'])(
    'a layout with "force" of every diagram of %s, in one batch, tells under a quarter of the budget',
    (id) => {
      const example = loadSample(id)!
      const ops = [{ op: 'layout', force: true }, ...Object.keys(example.diagrams ?? {}).map((diagram) => ({ op: 'layout', force: true, diagram }))]
      expect(toldBy(example, ops)).toBeLessThan(BATCH_LAYOUT_WORK_AT_MOST / 4)
    },
    60_000,
  )

  it('one layout of 4,000 shapes that stand arranged tells under a quarter of the budget', () => {
    const arranged = applyOps(crowded(4_000, 2), [{ op: 'layout', force: true }]).doc
    expect(toldBy(arranged, [{ op: 'layout' }])).toBeLessThan(BATCH_LAYOUT_WORK_AT_MOST / 4)
  }, 60_000)

  it.each([
    ['plain', {}],
    ['with "force"', { force: true }],
  ])('one grid of 4,000 loose shapes tells under a quarter of the budget: %s', (_how, extra) => {
    expect(toldBy(crowded(4_000, 0), [{ op: 'layout', strategy: 'grid', ...extra }])).toBeLessThan(BATCH_LAYOUT_WORK_AT_MOST / 4)
  }, 60_000)
})
