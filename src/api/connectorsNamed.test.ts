import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ArchDocument, EdgeItem, ID } from '../model/types'
import { LIMITS } from '../model/validate'
import { drawnConnectors } from './connectorCrossings'
import { tidiedAloneSays, tidyConnectorsAlone } from './connectorsAlone'
import type { TidyCounts } from './connectorsAlone'
import { givenUp, planTidy, tidied } from './connectorTidy'
import { applyOps } from './ops'
import type { OpResult } from './ops'
import { SIDES_WORK_AT_MOST } from './reroute'
import { cellared, market, TIDY_ALONE, wardedMarket } from './testing/marketStalls'
import { crowded } from './testing/yard'

/**
 * `layout` with "connectorsOnly" and "connectors": the connectors named are tidied as "Tidy the connectors" tidies
 * the ones that a person has selected, given up whole, and everything else stands. Every row counts or compares;
 * none reads a clock.
 */

vi.mock('./connectorTidy', async (importOriginal) => ({ ...(await importOriginal<typeof import('./connectorTidy')>()), planTidy: vi.fn() }))

const real = await vi.importActual<typeof import('./connectorTidy')>('./connectorTidy')
const plans = vi.mocked(planTidy)

beforeEach(() => {
  plans.mockReset()
  plans.mockImplementation(real.planTidy)
})

/** The fewest drawn connectors whose pairs alone reach the bound of one tidy, and those whose pairs reach it when they are read twice. */
const ONCE = 12_650
const TWICE = 8_945
const pairs = (connectors: number): number => (connectors * (connectors - 1)) / 2

function tidyNamed(doc: ArchDocument, connectors: unknown, extra: Record<string, unknown> = {}): { doc: ArchDocument; result: OpResult; warnings: string[] } {
  const applied = applyOps(doc, [{ ...TIDY_ALONE, connectors, ...extra }])
  return { doc: applied.doc, result: applied.results[0], warnings: applied.warnings }
}

/** The connectors of a table but those named. */
const others = (edges: Record<ID, EdgeItem>, named: readonly ID[]): EdgeItem[] => Object.values(edges).filter((edge) => !named.includes(edge.id))

/** The drawing with the connectors of its open diagram taken out. */
const withoutConnectors = (doc: ArchDocument): ArchDocument => ({ ...doc, edges: {} })

describe('layout with the connectors to tidy named', () => {
  const NAMED = ['ln1', 'ln5', 'ln9']

  it.each([
    ['a seeded market', () => market(11, 12, 18)],
    ['a market with a zone and a locked stall', wardedMarket],
  ] as const)('%s: the ones named get the routes of a selection, given up whole, and all else stands to the letter', (_name, make) => {
    const before = make()
    const plan = real.planTidy(before, NAMED, true)
    expect(Object.keys(plan.edges).length).toBeGreaterThan(0)
    const { doc, result, warnings } = tidyNamed(before, NAMED)
    expect(doc.edges).toEqual(tidied(before, plan).edges)
    expect(others(doc.edges, NAMED)).toEqual(others(before.edges, NAMED))
    expect(withoutConnectors(doc)).toEqual(withoutConnectors(before))
    expect([...(result.rerouted ?? [])].sort()).toEqual(Object.keys(plan.edges).sort())
    expect(result.ids).toEqual([])
    expect(result.say).toMatch(new RegExp(`^Tidied ${Object.keys(plan.edges).length} of 3 connectors; no shape moved\\.`))
    expect(warnings).toEqual([])
  })

  it('a connector named loses the bend points that the careful tidy of all of them may keep', () => {
    const before = market(11, 12, 18)
    expect(before.edges.ln1.waypoints).toHaveLength(1)
    expect(tidyNamed(before, ['ln1']).doc.edges.ln1.waypoints).toBeUndefined()
  })

  it('the same operation again changes nothing and says so', () => {
    const first = tidyNamed(market(11, 12, 18), NAMED)
    const second = tidyNamed(first.doc, NAMED)
    expect(second.doc).toEqual(first.doc)
    expect(second.result).toEqual({ op: 'layout', ids: [], rerouted: [], say: expect.stringMatching(/^The connectors are tidy already: nothing changed\./) })
  })

  it('an id counts once however often and in whatever order it is written', () => {
    const before = market(11, 12, 18)
    const once = tidyNamed(before, NAMED)
    const often = tidyNamed(before, Array.from({ length: 30_000 }, (_, at) => NAMED[2 - (at % 3)]))
    expect(often.doc).toEqual(once.doc)
    expect(often.result).toEqual(once.result)
  })

  it('the diagram inside a shape: its connector is tidied, and the diagram around it stands', () => {
    const before = cellared()
    const inside = (doc: ArchDocument) => Object.values(doc.diagrams ?? {})[0]
    const { doc, result } = tidyNamed(before, ['pp0'], { diagram: 'Cellar' })
    expect(result.rerouted).toEqual(['pp0'])
    expect(others(inside(doc).edges, ['pp0'])).toEqual(others(inside(before).edges, ['pp0']))
    expect(doc.edges).toEqual(before.edges)
    expect(doc.nodes).toEqual(before.nodes)
  })

  it('a connector between locked shapes is tidied when it is named', () => {
    const drawn = market(11, 12, 18)
    const { source, target } = drawn.edges.ln1
    const before = applyOps(drawn, [source, target].map(({ nodeId }) => ({ op: 'updateShape', shape: nodeId, locked: true }))).doc
    expect(tidyNamed(before, ['ln1']).result.rerouted).toEqual(['ln1'])
  })

  it('a connector on a hidden layer is left out and counted; where every one is, the answer says that none of them is drawn', () => {
    const before = applyOps(market(11, 12, 18), [{ op: 'addLayer', id: 'loft', name: 'Loft' }, { op: 'moveToLayer', shapes: ['st3'], layer: 'loft' }, { op: 'updateLayer', layer: 'loft', visible: false }]).doc
    const hidden = Object.values(before.edges).filter((edge) => edge.source.nodeId === 'st3' || edge.target.nodeId === 'st3').map((edge) => edge.id)
    const shown = drawnConnectors(before).find((edge) => edge.waypoints)!.id
    expect(hidden.length).toBeGreaterThan(0)
    const { doc, result } = tidyNamed(before, [shown, hidden[0]])
    expect(result.say).toMatch(/^Tidied 1 of 1 connector; no shape moved\./)
    expect(result.say).toContain('1 on a hidden layer was left out.')
    expect(doc.edges[hidden[0]]).toEqual(before.edges[hidden[0]])
    const none = tidyNamed(before, [hidden[0]])
    expect(none.result).toEqual({ op: 'layout', ids: [], rerouted: [], say: 'None of the connectors named is drawn: nothing changed. 1 on a hidden layer was left out.' })
    expect(none.doc).toEqual(before)
  })

  it('a connector from a shape to itself stays as it is, by the standing sentence', () => {
    const before = applyOps(market(3, 5, 0), [{ op: 'connect', id: 'round', from: 'st1', to: 'st1' }, { op: 'connect', id: 'on', from: 'st1', to: 'st2' }]).doc
    const { doc, result } = tidyNamed(before, ['round'])
    expect(result.say).toBe('A connector from a shape to itself or the band of a Sankey stays as it is: nothing changed.')
    expect(doc).toEqual(before)
  })
})

describe('the least work of a tidy of named connectors', () => {
  const noPlanMayBeMade = (): void => {
    plans.mockImplementation(() => {
      throw new Error('a plan was made')
    })
  }
  const dueOne = 'No connector changed. It ended early at its bound of work with 1 connector still due: the same operation again is not sure to reach it. For one connector use updateConnector fromSide / toSide / waypoints.'
  /** A crowded drawing whose first connector has a bend point, and its second none and no side. */
  const crowdedWithBend = (connectors: number): { drawing: ArchDocument; bent: ID; plain: ID } => {
    const drawing = crowded(3_000, connectors)
    const [bent, plain] = drawnConnectors(drawing)
    bent.waypoints = [{ x: 12, z: 34 }]
    drawing.edges[plain.id] = givenUp(plain)
    return { drawing, bent: bent.id, plain: plain.id }
  }

  it('is reckoned from every drawn connector: one named in a drawing whose count reaches the bound asks no plan', () => {
    noPlanMayBeMade()
    let heard = 0
    const { drawing, plain } = crowdedWithBend(ONCE)
    const alone = tidyConnectorsAlone(drawing, SIDES_WORK_AT_MOST, (units) => (heard += units), [plain])
    expect(plans).not.toHaveBeenCalled()
    expect(alone.plan).toBeNull()
    expect(alone.changed).toEqual([])
    expect(alone.counts).toMatchObject({ asked: 1, changed: 0, endedEarly: true, due: 1 })
    expect(alone.say).toBe(dueOne)
    expect(heard).toBe(pairs(ONCE))
  })

  it('is twice that for one that has bend points to give up: where that reaches the bound no plan is asked and it keeps them', () => {
    expect(2 * pairs(TWICE)).toBeGreaterThanOrEqual(SIDES_WORK_AT_MOST)
    expect(2 * pairs(TWICE - 1)).toBeLessThan(SIDES_WORK_AT_MOST)
    noPlanMayBeMade()
    const { drawing, bent } = crowdedWithBend(TWICE)
    const applied = tidyNamed(drawing, [bent])
    expect(plans).not.toHaveBeenCalled()
    expect(applied.result).toEqual({ op: 'layout', ids: [], rerouted: [], say: dueOne })
    expect(applied.doc.edges).toEqual(drawing.edges)
  })

  it('the plan is asked once for one that has nothing to give up there, and for one with bend points in a drawing of one connector fewer', () => {
    const small = market(11, 12, 18)
    plans.mockReturnValue(real.planTidy(small, ['ln1'], true))
    const at = crowdedWithBend(TWICE)
    tidyConnectorsAlone(at.drawing, SIDES_WORK_AT_MOST, undefined, [at.plain])
    expect(plans).toHaveBeenCalledTimes(1)
    const under = crowdedWithBend(TWICE - 1)
    tidyConnectorsAlone(under.drawing, SIDES_WORK_AT_MOST, undefined, [under.bent])
    expect(plans).toHaveBeenCalledTimes(2)
    for (const [, , whole, , , workAtMost] of plans.mock.calls) expect([whole, workAtMost]).toEqual([true, SIDES_WORK_AT_MOST])
  })

  it('no plan is asked where every one named stays as it is, and no work is told', () => {
    noPlanMayBeMade()
    let heard = 0
    const before = applyOps(market(11, 12, 18), [{ op: 'connect', id: 'round', from: 'st1', to: 'st1' }]).doc
    const alone = tidyConnectorsAlone(before, SIDES_WORK_AT_MOST, (units) => (heard += units), ['round'])
    expect(alone.counts).toMatchObject({ asked: 1, nothingToChoose: true, endedEarly: false, due: 0 })
    expect(heard).toBe(0)
  })

  it('a plan that the bound ends is written as it is, and the answer says that it ended early', () => {
    const drawing = market(11, 12, 18)
    const bound = 2 * pairs(18) + 1
    const alone = tidyConnectorsAlone(drawing, bound, undefined, ['ln1', 'ln5', 'ln9'])
    expect(alone.plan).toEqual(real.planTidy(drawing, ['ln1', 'ln5', 'ln9'], true, undefined, undefined, bound))
    expect(alone.changed.length).toBeGreaterThan(0)
    expect(alone.counts.endedEarly).toBe(true)
    expect(alone.say).toContain('It ended early at its bound of work')
  })

  it('says one line within 400 letters at the largest counts that a drawing holds', () => {
    const crossings = pairs(LIMITS.edges) * (LIMITS.waypoints + 3) ** 2
    const most: TidyCounts = { named: true, asked: LIMITS.edges, changed: LIMITS.edges, handMadeGone: LIMITS.edges, crossingsBefore: crossings, crossings: crossings - 1, through: LIMITS.edges, straightThrough: 1, curvedThrough: LIMITS.edges - 2, round: LIMITS.edges, inside: true, hidden: LIMITS.edges, nothingToChoose: false, endedEarly: true, due: LIMITS.edges }
    for (const counts of [most, { ...most, changed: 0 }, { ...most, changed: 0, asked: 0, endedEarly: false }]) expect(tidiedAloneSays(counts).length).toBeLessThanOrEqual(400)
  })
})

describe('what layout refuses in "connectors"', () => {
  const drawing = applyOps(market(11, 12, 18), [{ op: 'updateConnector', connector: 'ln2', label: 'Quinces' }]).doc
  const refused = (op: Record<string, unknown>): string => {
    const bytes = JSON.stringify(drawing)
    let message = ''
    try {
      applyOps(drawing, [{ op: 'addShape', label: 'Before it' }, { op: 'layout', ...op }])
    } catch (error) {
      message = error instanceof Error ? error.message : String(error)
    }
    expect(JSON.stringify(drawing)).toBe(bytes)
    expect(plans).not.toHaveBeenCalled()
    return message
  }

  it.each([
    ['an empty list', [], 'an empty list'],
    ['null', null, 'null'],
    ['a text', 'ln1', '"ln1"'],
    ['a number', 7, '7'],
    ['true', true, 'true'],
  ] as const)('%s: one sentence says what is taken', (_name, connectors, said) => {
    expect(refused({ connectorsOnly: true, connectors })).toBe(`ops[1] (layout): "connectors" must be a list of the ids of the connectors to tidy, one or more, not ${said}.`)
  })

  it.each([
    ['an id that is not there', 'ln99', '"ln99"'],
    ['the label of a connector', 'Quinces', '"Quinces"'],
    ['the id of a shape', 'st1', '"st1"'],
    ['a number', 3, '3'],
    ['null', null, 'null'],
    ['a list', ['ln1'], 'a list'],
    ['the word constructor', 'constructor', '"constructor"'],
    ['the word __proto__', '__proto__', '"__proto__"'],
  ] as const)('%s in the list: refused by name, and nothing is written', (_name, sent, said) => {
    const message = refused({ connectorsOnly: true, connectors: ['ln1', sent] })
    expect(message).toMatch(/^ops\[1\] \(layout\): "connectors" takes the ids of connectors in .+, and no label: .+ is none of them\.$/)
    expect(message).toContain(`: ${said} is none of them.`)
  })

  it.each([
    ['without connectorsOnly', {}],
    ['with connectorsOnly false', { connectorsOnly: false }],
  ] as const)('%s: refused in one sentence that names both words', (_name, fields) => {
    expect(refused({ ...fields, connectors: ['ln1'] })).toBe('ops[1] (layout): "connectors" names the connectors to tidy and goes with "connectorsOnly": true: send both, or neither.')
  })

  it('a word that says how shapes are arranged is refused beside both', () => {
    expect(refused({ connectorsOnly: true, connectors: ['ln1'], force: true })).toBe('ops[1] (layout): "connectorsOnly" moves no shape and "force" says how shapes are arranged: send one of the two.')
  })

  it('says a long text in the list back in a few letters only', () => {
    const sent = 'quince '.repeat(15_000)
    expect(refused({ connectorsOnly: true, connectors: [sent] }).length).toBeLessThan(300)
  })
})
