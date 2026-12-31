import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createEdge, createLayer, createNode } from '../model/defaults'
import type { ArchDocument, SubDiagram } from '../model/types'
import { loadSample } from '../samples'
import { roomFor } from '../testing/time'
import { SIDE_STEP_WORK } from './check'
import { applyOps, BATCH_LAYOUT_WORK_AT_MOST, TOO_MUCH_ARRANGING } from './ops'
import { opened } from './pictureNames'
import { tries } from './testing/ordersAside'
import { crowded } from './testing/yard'

/**
 * What the layouts asked and told since it was last set to nought: the routes that their choosings of sides
 * tried, the steps that the router's searches took in those choosings and what the choosings told, what of that the
 * budget was told (`budget`: a choosing that a layout kept is told again), what the checks told, and what the batch
 * had told and tried as each layout ended. And the first shape of each drawing whose routes were all worked out.
 */
const seen = vi.hoisted(() => ({ choosing: false, routes: 0, steps: 0, told: 0, budget: 0, checked: 0, ends: [] as Array<{ told: number; routes: number }>, drawings: [] as string[] }))

// The check, the choosing of sides and the router are watched; each is the real one.
vi.mock('./check', async (importOriginal) => {
  const real = await importOriginal<typeof import('./check')>()
  const checkWork: typeof real.checkWork = (content) => {
    const units = real.checkWork(content)
    seen.checked += units
    return units
  }
  // The walk for loops is the last thing that a layout with "force" asks: what its batch told so far is noted as it ends.
  const loopsLeft: typeof real.loopsLeft = (...asked) => {
    try {
      return real.loopsLeft(...asked)
    } finally {
      seen.ends.push({ told: seen.checked + seen.budget, routes: seen.routes })
    }
  }
  return { ...real, checkWork, loopsLeft }
})

vi.mock('./pictureNames', async (importOriginal) => {
  const real = await importOriginal<typeof import('./pictureNames')>()
  return { ...real, opened: vi.fn(real.opened) }
})

vi.mock('./reroute', async (importOriginal) => {
  const real = await importOriginal<typeof import('./reroute')>()
  const { searchSteps } = await import('../geometry/path')
  const chooseSides: typeof real.chooseSides = (doc, content, only, told, ...bound) => {
    seen.choosing = true
    const before = searchSteps()
    try {
      return real.chooseSides(doc, content, only, told && ((units) => (seen.told += units, told(units))), ...bound)
    } finally {
      seen.steps += searchSteps() - before
      seen.choosing = false
    }
  }
  return { ...real, chooseSides }
})

vi.mock('./arrangedLeaves', async (importOriginal) => {
  const real = await importOriginal<typeof import('./arrangedLeaves')>()
  const noted = (told?: (units: number) => void) => (units: number): void => {
    seen.budget += units
    told?.(units)
  }
  const leftToFixIn: typeof real.leftToFixIn = (doc, diagram, told, ...rest) => real.leftToFixIn(doc, diagram, noted(told), ...rest)
  const finishConnectors: typeof real.finishConnectors = (doc, content, diagram, moved, arranged, asked) =>
    real.finishConnectors(doc, content, diagram, moved, arranged, { ...asked, sides: { ...asked.sides, told: noted(asked.sides.told) } })
  return { ...real, leftToFixIn, finishConnectors }
})

vi.mock('../geometry/routing', async (importOriginal) => {
  const real = await importOriginal<typeof import('../geometry/routing')>()
  const routeEdge: typeof real.routeEdge = (...asked) => {
    if (seen.choosing) seen.routes++
    return real.routeEdge(...asked)
  }
  const exactRoutes: typeof real.exactRoutes = (...asked) => {
    seen.drawings.push(Object.keys(asked[0].nodes)[0])
    return real.exactRoutes(...asked)
  }
  return { ...real, routeEdge, exactRoutes }
})

// One row puts the tries of other orders aside, and the tidy at the end of a layout: they are not told to the budget.
vi.mock('./layoutOrders', async (real) => (await import('./testing/ordersAside')).ordersAside(await real()))
vi.mock('./connectorTidy', async (importOriginal) => {
  const real = await importOriginal<typeof import('./connectorTidy')>()
  const planTidy: typeof real.planTidy = (doc, ids, ...rest) => {
    const { checked } = seen
    const plan = real.planTidy(doc, tries.aside ? [] : ids, ...rest)
    // The checks that a tidy counts are told with its own work.
    seen.checked = checked
    return plan
  }
  return { ...real, planTidy }
})

/** Sets what was seen to nought. */
function unseen(): void {
  Object.assign(seen, { routes: 0, steps: 0, told: 0, budget: 0, checked: 0, ends: [] })
}

/** Layouts that each move every shape: to the right and down by turns. */
const turn = (at: number): Record<string, unknown> => ({ op: 'layout', force: true, direction: at % 2 === 0 ? 'right' : 'down' })

describe('what the layouts of a batch tell of the choosing of sides', () => {
  const drawing = crowded(12, 60)

  afterEach(() => {
    tries.aside = false
  })

  // In braces: a function that a hook returns is run again when its row ends.
  beforeEach(() => {
    unseen()
  })

  it('one layout with "force" of 12 crowded shapes and 60 connectors is carried out, and it tells the budget the steps that the searches of the router took for the routes of its choosings of sides, and for every route tried what the route is held against', () => {
    expect(applyOps(drawing, [turn(0)]).results).toHaveLength(1)
    expect(seen.routes, 'other sides are tried for most connectors').toBeGreaterThan(10 * 60)
    expect(seen.steps, 'most of those routes go round shapes').toBeGreaterThan(100 * seen.routes)
    expect(seen.told).toBe(seen.steps * SIDE_STEP_WORK + seen.routes * (12 + 60))
    expect(seen.checked + seen.told).toBeLessThan(BATCH_LAYOUT_WORK_AT_MOST)
  }, 60_000)

  it('ten thousand layouts with "force" of that drawing, to the right and down by turns, are refused at the first layout that begins after what they told of their checks and of their choosings has used the budget up, and nothing is asked after it', () => {
    tries.aside = true
    let refused: unknown
    try {
      applyOps(drawing, Array.from({ length: 10_000 }, (_, at) => turn(at)))
    } catch (error) {
      refused = error
    }
    const began = seen.ends.length
    expect(refused).toMatchObject({ index: began, op: 'layout', message: `ops[${began}] (layout): ${TOO_MUCH_ARRANGING}` })
    expect(began).toBeGreaterThan(1)
    // The budget was used up by the last layout that began, and not by the one before it.
    expect(seen.ends[began - 1].told).toBeGreaterThanOrEqual(BATCH_LAYOUT_WORK_AT_MOST)
    expect(seen.ends[began - 2].told).toBeLessThan(BATCH_LAYOUT_WORK_AT_MOST)
    // It is the choosings that used it up: the checks alone told less than half of it.
    expect(seen.checked).toBeLessThan(BATCH_LAYOUT_WORK_AT_MOST / 2)
    // The layout refused told nothing and tried no route.
    expect({ told: seen.checked + seen.budget, routes: seen.routes }).toEqual(seen.ends[began - 1])
  }, roomFor(75))
})

describe('layouts of one diagram of an example, many in one batch', () => {
  // Each of these has its main diagram as the one with the most connectors; the first is the dearest example to arrange.
  it.each(['agent-platform-2027', 'ai-software-factory', 'abstract-factory', 'workflow-3d', 'dev-workflow'])(
    'forty layouts with "force" of the main diagram of %s, to the right and down by turns, are carried out in one batch',
    (id) => {
      const example = loadSample(id)!
      expect(applyOps(example, Array.from({ length: 40 }, (_, at) => turn(at))).results).toHaveLength(40)
    },
    roomFor(56),
  )
})

/** So many shapes (n0, n1, …), each with a diagram inside it (d0, d1, …) of 46 shapes in a row (d0s0, d0s1, …), each joined to the next. */
function rowsInside(count: number): ArchDocument {
  const drawing = crowded(count, 0)
  drawing.diagrams = {}
  for (let at = 0; at < count; at++) {
    const id = `d${at}`
    const layer = createLayer('Layer 1', 0)
    const inside: SubDiagram = { id, name: `Inside ${at}`, layers: [layer], groundLayerId: layer.id, nodes: {}, edges: {}, views: [] }
    for (let k = 0; k < 46; k++) {
      inside.nodes[`${id}s${k}`] = createNode({ id: `${id}s${k}`, layerId: layer.id, x: k * 300, z: 0, label: `S${at}-${k}` })
      if (k > 0) inside.edges[`${id}e${k}`] = createEdge({ id: `${id}e${k}`, source: `${id}s${k - 1}`, target: `${id}s${k}` })
    }
    drawing.nodes[`n${at}`].explodesTo = id
    drawing.diagrams[id] = inside
  }
  return drawing
}

describe('what the layouts of a batch look through for connectors that loop over themselves', () => {
  /** How often the routes of each drawing were all worked out while `run` ran, by the first shape of the drawing: once for each check of it, each look for its loops and each choosing of sides in it. */
  function workedOut(run: () => unknown): Record<string, number> {
    seen.drawings.length = 0
    run()
    const times: Record<string, number> = {}
    for (const first of seen.drawings) times[first] = (times[first] ?? 0) + 1
    return times
  }

  it('one layout of each of 30 diagrams inside shapes, 46 shapes in a row each, is carried out in one batch: every diagram is looked through for loops once, and once more only by its own layout', () => {
    const drawing = rowsInside(30)
    const layoutOf = (at: number): Record<string, unknown> => ({ op: 'layout', force: true, diagram: `d${at}` })
    // One layout alone looks through every diagram once; the rest of what it asks is of the diagram that it arranges.
    const alone = workedOut(() => applyOps(drawing, [layoutOf(0)]))
    expect(alone).toEqual({ n0: 1, d0s0: alone.d0s0, ...Object.fromEntries(Array.from({ length: 29 }, (_, at) => [`d${at + 1}s0`, 1])) })
    const opens = vi.mocked(opened)
    opens.mockClear()
    const batch = workedOut(() => applyOps(drawing, Array.from({ length: 30 }, (_, at) => layoutOf(at))))
    expect(batch).toEqual({ n0: 1, d0s0: alone.d0s0, ...Object.fromEntries(Array.from({ length: 29 }, (_, at) => [`d${at + 1}s0`, alone.d0s0 + 1])) })
    // A copy of a diagram is made only to look through it: the 31 diagrams for the first layout, its own for each of the 29 after.
    expect(opens).toHaveBeenCalledTimes(31 + 29)
  }, 60_000)
})
