import { describe, expect, it } from 'vitest'
import type { ArchDocument, ID } from '../../model/types'
import { insideLeftOut, tooMuchInside } from './bound'
import { checkScenario, readFactory } from './graph'
import { countPlaced, mayPlaceTooMuch } from './placed'
import { ENGINE_LIMITS, simulate, startSimulation } from './simulate'
import { factoryDoc, scenario } from './testkit'
import type { ConnectorSpec, ShapeSpec } from './testkit'
import type { FactoryGraph } from './types'

type Inner = NonNullable<Parameters<typeof factoryDoc>[2]>

const MOST = ENGINE_LIMITS.placed
const figure = (count: number): string => count.toLocaleString('en-US')
const plain = (prefix: string, count: number): ShapeSpec[] => Array.from({ length: count }, (_, at) => ({ id: `${prefix}${at}` }))
const doors = (prefix: string, count: number, inside: ID): ShapeSpec[] => Array.from({ length: count }, (_, at) => ({ id: `${prefix}${at}`, inside }))
const doorsTo = (prefix: string, targets: readonly ID[]): ShapeSpec[] => targets.map((inside, at) => ({ id: `${prefix}${at}`, inside }))
const chain = (prefix: string, count: number): ConnectorSpec[] => Array.from({ length: count }, (_, at) => ({ id: `${prefix}c${at}`, from: `${prefix}${at}`, to: `${prefix}${at + 1}`, role: 'flow' as const }))
/** What a reading placed: the count's own unit. */
const placedIn = (graph: FactoryGraph): number => graph.stations.size + graph.links.size
const shapesDrawn = (doc: ArchDocument): number => [doc, ...Object.values(doc.diagrams ?? {})].reduce((sum, one) => sum + Object.keys(one.nodes).length, 0)

/** A page of `opening` shapes that open one diagram of `inside` shapes in a line, and `beside` shapes that open nothing. */
const fleet = (opening: number, inside: number, beside: number): ArchDocument =>
  factoryDoc([...doors('door', opening, 'in'), ...plain('beside', beside)], [], { in: { shapes: plain('in', inside), connectors: chain('in', 1) } })
/** How many shapes beside its doors the page of a fleet needs to come to `placed` in all. */
const besideFor = (placed: number, opening: number, inside: number): number => placed - opening * (inside + 1) - opening

/** Teams of agents of tools, each drawn once and opened from every shape of its kind: three levels under the page. */
function teams(): ArchDocument {
  const tool = { shapes: plain('part', 12), connectors: [...chain('part', 11), { id: 'again', from: 'part11', to: 'part0', role: 'link' as const }, { id: 'also', from: 'part5', to: 'part0', role: 'link' as const }] }
  const agent = { shapes: [...plain('note', 7), ...doors('tool', 10, 'tool')], connectors: [] }
  const team = { shapes: [...plain('desk', 2), ...doors('agent', 12, 'agent')], connectors: [] }
  return factoryDoc(doors('team', 40, 'team'), [], { team, agent, tool })
}
const TEAMS_PLACED = 40 + 40 * 14 + 40 * 12 * 17 + 40 * 12 * 10 * (12 + 13)

/** `count` diagrams whose shapes open every other one; the page opens all but the last. */
function everyOther(count: number): ArchDocument {
  const names = Array.from({ length: count }, (_, at) => `d${at}`)
  const inner: Inner = {}
  for (const name of names) inner[name] = { shapes: doorsTo(`${name}s`, names.filter((other) => other !== name)), connectors: [] }
  return factoryDoc(doorsTo('p', names.slice(0, count - 1)), [], inner)
}

/** `many` diagrams that each open `few` hubs, which each open all the `many`; the page opens the `many`. */
function hubs(many: number, few: number): ArchDocument {
  const outer = Array.from({ length: many }, (_, at) => `a${at}`)
  const hub = Array.from({ length: few }, (_, at) => `b${at}`)
  const inner: Inner = {}
  for (const name of outer) inner[name] = { shapes: doorsTo(`${name}s`, hub), connectors: [] }
  for (const name of hub) inner[name] = { shapes: doorsTo(`${name}s`, outer), connectors: [] }
  return factoryDoc(doorsTo('p', outer), [], inner)
}

describe('a drawing that comes to more shapes and connectors than a run takes', () => {
  const over = fleet(300, 334, 1)
  const overPlaced = 301 + 300 * 335

  it('is read as its page alone, with one problem and no other, at the first shape that opens the diagram that adds most', () => {
    expect(countPlaced(over).placed).toBe(overPlaced)
    const graph = readFactory(over)
    expect(placedIn(graph)).toBe(301)
    expect([...graph.stations.values()].every((station) => station.parent === null && station.inner === undefined)).toBe(true)
    expect(graph.problems).toEqual([
      {
        level: 'error',
        code: 'tooMuchInside',
        at: { node: 'door0' },
        say: `This drawing is too large to run: the diagram inside door0 is opened from 300 shapes, which makes ${figure(overPlaced)} shapes and connectors, and a run takes ${figure(MOST)} at the most. Open it from fewer shapes, or make it smaller.`,
      },
    ])
    expect(insideLeftOut(graph)).toBe(graph.problems[0])
  })

  it('reads whole where it comes to exactly what a run takes, and as its page with one shape more', () => {
    const beside = besideFor(MOST, 300, 331)
    const whole = readFactory(fleet(300, 331, beside))
    expect(placedIn(whole)).toBe(MOST)
    expect(insideLeftOut(whole)).toBeUndefined()
    expect(whole.stations.has('door299/in330')).toBe(true)

    const page = readFactory(fleet(300, 331, beside + 1))
    expect(placedIn(page)).toBe(300 + beside + 1)
    expect(page.problems.map((problem) => problem.code)).toEqual(['tooMuchInside'])
  })

  it('places its page, however many copies of a diagram inside the drawing asks for', () => {
    const doc = fleet(749, 1000, 251)
    expect(placedIn(readFactory(doc))).toBe(1000)
    expect(countPlaced(doc)).toMatchObject({ placed: 1000 + 749 * 1001, ways: 2 })
  })

  it('names the shape that opens the diagram that adds most where it stands, two levels down, and says how often that diagram is opened in all', () => {
    const graph = readFactory(teams())
    expect(placedIn(graph)).toBe(40)
    expect(graph.problems).toHaveLength(1)
    expect(graph.problems[0]).toMatchObject({
      code: 'tooMuchInside',
      at: { node: 'tool0', diagram: 'agent' },
      say: `This drawing is too large to run: the diagram inside tool0 is opened ${figure(40 * 12 * 10)} times in all, which makes ${figure(TEAMS_PLACED)} shapes and connectors, and a run takes ${figure(MOST)} at the most. Open it from fewer shapes, or make it smaller.`,
    })
  })

  it('says of no story that a step, a start or a change names something that is gone', () => {
    const graph = readFactory(over)
    const story = scenario({
      starts: [{ at: { node: 'in0', diagram: 'in' }, when: 0 }, { at: { node: 'nowhere' }, when: 0 }],
      steps: [
        { id: 'inside', hops: [{ edge: 'inc0', diagram: 'in' }], say: '' },
        { id: 'gone', hops: [{ edge: 'nothing' }], say: '' },
      ],
      changes: [{ target: { node: 'in1', diagram: 'in' }, set: { workers: 2 } }],
      expects: [{ at: { node: 'in1', diagram: 'in' }, measure: 'waiting', is: 'under', value: 1 }],
    })
    expect(checkScenario(graph, story)).toEqual([])
  })

  it('is not run: a run stops at once with nothing started and says the one problem', () => {
    const graph = readFactory(over)
    const run = simulate(graph, scenario({ load: 'stream', clock: { lasts: 3600 } }))
    expect({ stopped: run.stopped, ended: run.ended, started: run.totals.started, spans: run.spans.length, items: run.items.length }).toEqual({ stopped: 'tooBig', ended: 0, started: 0, spans: 0, items: 0 })
    expect(run.marks).toEqual([{ time: 0, kind: 'problem', say: graph.problems[0].say }])
    expect(startSimulation(graph, scenario()).done).toBe(true)
  })

  it('still runs a diagram inside that is read alone: that reading is counted from the diagram itself', () => {
    const alone = readFactory(over, { root: 'in' })
    expect(placedIn(alone)).toBe(335)
    expect(insideLeftOut(alone)).toBeUndefined()
    expect(simulate(alone, scenario()).stopped).toBe('finished')
  })

  it('reads a page whole that holds more than a run takes by itself: it has no diagram inside to leave out', () => {
    const graph = readFactory(factoryDoc([{ id: 'start', role: 'source' }, ...plain('s', MOST)], [{ id: 'on', from: 'start', to: 's0', role: 'flow' }]))
    expect(placedIn(graph)).toBe(MOST + 2)
    expect(insideLeftOut(graph)).toBeUndefined()
  })

  it('says a shape by its name on one line, and "this shape" where it has none', () => {
    const marks = String.fromCodePoint(0x41, 0x202e, 0x0a, 0x09, 0x62)
    const doc = fleet(300, 334, 1)
    doc.nodes.door0.label = marks
    expect(readFactory(doc).problems[0].say).toContain(`the diagram inside ${String.fromCodePoint(0x41, 0x202e, 0x20, 0x62)} is opened from 300 shapes`)
    doc.nodes.door0.label = ''
    doc.nodes.door0.kind = 'nothingOfTheKind' as never
    expect(readFactory(doc).problems[0].say).toContain('the diagram inside this shape is opened from 300 shapes')
  })
})

describe('the count of a drawing too large to run', () => {
  it('ends where the drawing passes what a run takes: it takes fewer steps than the drawing has shapes, and says that it ended early', () => {
    for (const doc of [everyOther(141), hubs(952, 10)]) {
      const count = countPlaced(doc)
      expect(count.placed).toBeGreaterThan(MOST)
      expect(count.cut).toBe(true)
      expect(count.ways).toBeLessThan(shapesDrawn(doc))
    }
  })

  it('is whole where no way is left when the drawing passes what a run takes, and under it', () => {
    expect(countPlaced(fleet(300, 334, 1)).cut).toBeUndefined()
    expect(countPlaced(teams())).toMatchObject({ placed: TEAMS_PLACED, most: { diagram: 'tool', door: 'team0/agent0/tool0', copies: 40 * 12 * 10 } })
    expect(countPlaced(teams()).cut).toBeUndefined()
    expect(countPlaced(fleet(3, 5, 1)).cut).toBeUndefined()
  })

  it('that ended early is said as at least so many times and more than so many shapes and connectors', () => {
    const doc = hubs(952, 10)
    const { placed, most } = countPlaced(doc)
    expect(most?.copies).toBe(1)
    const say = readFactory(doc).problems[0].say
    expect(say).toBe(
      `This drawing is too large to run: the diagram inside ${most?.door.split('/').pop()} is opened at least 1 time, which makes more than ${figure(placed)} shapes and connectors, and a run takes ${figure(MOST)} at the most. Open it from fewer shapes, or make it smaller.`,
    )
  })

  it('past what a number holds to the unit is said as more than the last number that it does', () => {
    const problem = tooMuchInside({ at: { node: 'door' }, name: 'Door', copies: 1, fromThePage: true, placed: 2 ** 60, cut: false }, MOST)
    expect(problem.say).toContain(`is opened at least 1 time, which makes more than ${figure(Number.MAX_SAFE_INTEGER)} shapes and connectors`)
  })
})

describe('whether a drawing can place too much, asked before the count', () => {
  it('is no at exactly what a run takes and yes with one shape more', () => {
    const beside = besideFor(MOST, 300, 331)
    expect(mayPlaceTooMuch(fleet(300, 331, beside))).toBe(false)
    expect(mayPlaceTooMuch(fleet(300, 331, beside + 1))).toBe(true)
  })

  it('is asked of a diagram that is read alone as of a drawing of its own', () => {
    expect(mayPlaceTooMuch(fleet(300, 334, 1))).toBe(true)
    expect(mayPlaceTooMuch(fleet(300, 334, 1), { root: 'in' })).toBe(false)
  })

  it('is yes where only connectors with an end missing bring the drawing past what a run takes: the count stays under it and the drawing reads whole', () => {
    const loose: ConnectorSpec[] = Array.from({ length: 334 }, (_, at) => ({ id: `loose${at}`, from: 'in0', to: 'nobody', role: 'flow' }))
    const doc = factoryDoc(doors('door', 300, 'in'), [], { in: { shapes: plain('in', 1), connectors: loose } })

    expect(mayPlaceTooMuch(doc)).toBe(true)
    expect(countPlaced(doc).placed).toBe(300 + 300)
    const graph = readFactory(doc)
    expect(placedIn(graph)).toBe(300 + 300)
    expect(insideLeftOut(graph)).toBeUndefined()
  })
})
