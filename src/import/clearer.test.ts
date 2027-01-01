import { beforeEach, describe, expect, it, vi } from 'vitest'
import { checkContent, checkReport } from '../api/check'
import { countJoins } from '../api/arrowsJoined'
import { countCrossings } from '../api/connectorCrossings'
import { edgeRunsIn } from '../api/edgeRuns'
import { applyOps } from '../api/ops'
import { zoneOfNode } from '../model/factory'
import { footprintBounds } from '../model/geometry'
import type { ArchDocument, ID, NodeItem } from '../model/types'
import { AS_ARRANGED } from './clearer'
import { byEnding } from './formats'
import { laidOut } from './laid'
import type { Drawn } from './laid'
import { box, chain, fan, joins } from './laid/testing/drawn'

// Every plan of a tidy is counted, with how many connectors it was asked for; the plan is the real one.
const asked = vi.hoisted(() => ({ tidies: [] as number[] }))
vi.mock('../api/connectorTidy', async (importOriginal) => {
  const real = await importOriginal<typeof import('../api/connectorTidy')>()
  const planTidy: typeof real.planTidy = (...given) => {
    asked.tidies.push(given[1].length)
    return real.planTidy(...given)
  }
  return { ...real, planTidy }
})

const docOf = (out: ReturnType<typeof laidOut>): ArchDocument => {
  if ('refused' in out) throw new Error(`refused: ${out.refused.kind}`)
  return out.doc
}
const plain = (drawn: Drawn): ArchDocument => docOf(laidOut('plan.mmd', drawn))
const clear = (drawn: Drawn): ArchDocument => docOf(laidOut('plan.mmd', drawn, AS_ARRANGED))
/** What of a diagram a layout decides. */
const drawnAs = ({ nodes, edges }: ArchDocument): unknown => ({ nodes: Object.values(nodes).map(({ id, position, size }) => ({ id, position, size })), edges })
const findings = (doc: ArchDocument): number => checkContent(doc, doc, null).length

/** So many boxes with these connectors, each written as the places of its two ends. */
const joined = (shapes: number, pairs: ReadonlyArray<readonly [number, number]>, direction: Drawn['direction'] = 'right'): Drawn => ({
  shapes: Array.from({ length: shapes }, (_, at) => box(`Berth ${at + 1}`)),
  zones: [],
  connectors: pairs.map(([from, to]) => joins(from, to)),
  direction,
})

/** Five lists that lead to a plan, to one another and to a letter: their connectors cross as they are first laid out. */
const HARBOUR: ReadonlyArray<readonly [number, number]> = [[0, 7], [1, 7], [2, 7], [4, 7], [5, 7], [1, 3], [3, 6], [7, 6], [1, 4], [2, 4]]

/** A drawing with these words on each of its shapes, or on each of its connectors. */
const named = (drawn: Drawn, label: string): Drawn => ({ ...drawn, shapes: drawn.shapes.map((shape) => ({ ...shape, label })) })
const said = (drawn: Drawn, label: string): Drawn => ({ ...drawn, connectors: drawn.connectors.map((connector) => ({ ...connector, label })) })

/** Pairs of so many places that a fixed sequence of numbers names, the same at every run. */
const scattered = (shapes: number, count: number): Array<readonly [number, number]> => {
  let at = 7
  const next = (): number => (at = (at * 16_807) % 2_147_483_647) % shapes
  return Array.from({ length: count }, () => [next(), next()] as const)
}

/** What a reader of the list makes of a text, opened as the doors open it, or without what they hand it. */
async function read(name: string, text: string, options = {}): Promise<ArchDocument> {
  const { importer } = await byEnding(name)!.load!()
  const made = await importer.read(new TextEncoder().encode(text), name, options)
  if ('refused' in made) throw new Error(`refused: ${made.refused.kind}`)
  return made.doc
}
const arrows = (arrow: string, end = ''): string[] => HARBOUR.map(([from, to]) => `b${from} ${arrow} b${to}${end}`)

/** A bakery from the order to the ledger, with a letter that goes back to the shopper. */
const BAKERY = `@startuml
actor Newcomer
package "Front of shop" {
  [Order desk] as desk
  [Waiting list book] as letter
}
package "Oven" {
  [Main oven] as oven
  [Taste table] as trial
  [Bread shelf row] as shelves
}
cloud "High street" {
  [Shop bar] as bell
  [Cake line] as cakes
  database "Sales records" as ledger
}
Newcomer --> desk : asks
desk --> letter : notes it
desk --> oven : kneading
oven --> trial : one slice
trial --> letter : tells the guest
oven --> shelves : baking
shelves --> bell : brings
bell --> cakes : next one
bell --> ledger : takes and gives
cakes --> ledger
letter --> Newcomer : calls for a name
@enduml`

/** A bicycle shed: as it is first laid out, the line from the desk to the book lies on the edge of the bench. */
const SHED = `direction: down
rider: Visitor
yard: Front yard {
  loans: Counter of loans
  gate: Gate with a ticket check
}
shop: Workshop {
  desk: Front desk
  bench: Bench of a smith
  plan: Plan of the week
}
book: Loan records {shape: cylinder}
store: Store of saddles
rider -> yard.loans: asks
yard.loans -> yard.gate
yard.gate -> shop.desk: let in by
shop.desk -> shop.bench: hands on
shop.plan -> shop.bench
shop.desk -> book
shop.bench -> book
shop.bench -> store: borrows
yard.loans -> store: spare saddles`

/** A kiosk whose orders and answers run side by side: there is a place off every line for the words that have to move. */
const KIOSK = `guest: Guest
front: {
  tap: Tap
  bar: Counter staff
}
back: {
  cook: The cook
  menu: Menu
  jars: Jars
  cold: Cold box
}
guest -> front.tap: pours a glass
guest -> front.bar: order
front.bar -> back.cook: calls up
back.cook -> back.menu: checks price
back.menu -> back.cook: prices
back.cook -> back.jars: looks in
back.jars -> back.cook: some or none
back.cook -> back.cold: takes and fills
back.cold -> back.jars: fills again
front.tap -> back.cook: fresh water`

describe('the drawing of a file, made as clear as "Arrange the shapes" makes it', () => {
  beforeEach(() => {
    asked.tidies = []
  })

  it.each(['right', 'down'] as const)('leaves fewer crossings and nothing more to fix, running %s', (direction) => {
    const drawn = joined(8, HARBOUR, direction)
    const [first, made] = [plain(drawn), clear(drawn)]
    expect(countCrossings(first)).toBeGreaterThan(1)
    expect(countCrossings(made)).toBe(0)
    expect(findings(made)).toBeLessThanOrEqual(findings(first))
  })

  it('keeps the direction: what a shape leads to stands after it', () => {
    for (const direction of ['right', 'down'] as const) {
      const { nodes, edges } = clear(joined(8, HARBOUR, direction))
      for (const { source, target } of Object.values(edges)) {
        const [from, to] = [footprintBounds(nodes[source.nodeId]), footprintBounds(nodes[target.nodeId])]
        if (direction === 'right') expect(to.minX).toBeGreaterThan(from.maxX)
        else expect(to.minZ).toBeGreaterThan(from.maxZ)
      }
    }
  })

  it('keeps every shape in its zone', () => {
    const drawn = joined(8, HARBOUR)
    const zoned: Drawn = { ...drawn, zones: [{ label: 'Quay' }, { label: 'Office' }], shapes: drawn.shapes.map((shape, at) => ({ ...shape, zone: at % 2 })) }
    const made = clear(zoned)
    expect(Object.values(made.nodes).flatMap((node: NodeItem, at) => (node.kind === 'zone' ? [] : [zoneOfNode(made, node)?.id === `z${(at % 2) + 1}`]))).toEqual(Array(8).fill(true))
  })

  it('leads two connectors apart that turn away from each other on one line', async () => {
    expect(countJoins(await read('bakery.puml', BAKERY, AS_ARRANGED))).toBe(0)
  })

  it('leads a connector clear of the edge of a shape that it does not join', async () => {
    expect(edgeRunsIn(await read('shed.d2', SHED)).map(({ edge }) => edge.id)).toEqual(['e6'])
    expect(edgeRunsIn(await read('shed.d2', SHED, AS_ARRANGED))).toEqual([])
  })

  it('moves the words of a connector along its line, off the shape that they lie on', async () => {
    const [first, made] = [await read('bakery.puml', BAKERY), await read('bakery.puml', BAKERY, AS_ARRANGED)]
    const onAShape = (doc: ArchDocument): ID[] => checkContent(doc, doc, null).flatMap(({ kind, connectors }) => (kind === 'label' ? connectors : []))
    expect(onAShape(first)).toContain('e9')
    expect(onAShape(made)).toEqual([])
    expect(made.edges.e9.labelAlong).toBeGreaterThan(0)
    expect({ ...made.edges.e9, labelAlong: undefined }).toEqual({ ...first.edges.e9, labelAlong: undefined })
  })

  it('moves no words onto the line of another connector or onto an arrowhead where a place is free of both', async () => {
    const made = await read('kiosk.d2', KIOSK, AS_ARRANGED)
    const moved = Object.values(made.edges).filter(({ labelAlong }) => labelAlong !== undefined).map(({ id }) => id)
    expect(moved).toContain('e7')
    expect(checkContent(made, made, null)).toEqual([])
    const lieThere = (checkReport(made).notes ?? []).filter(({ kind }) => kind === 'words-on-line' || kind === 'words-on-head').map(({ connectors = [] }) => connectors[0])
    expect(lieThere.filter((id) => moved.includes(id))).toEqual([])
  })

  it('leaves the words of nothing for a layout to move', async () => {
    const made = await read('bakery.puml', BAKERY, AS_ARRANGED)
    const { doc, results } = applyOps(made, [{ op: 'layout', direction: 'down', force: true }])
    expect((results[0] as { labelsMoved?: ID[] }).labelsMoved ?? []).toEqual([])
    expect(doc.edges.e9.labelAlong).toBe(made.edges.e9.labelAlong)
  })

  it('moves words clear in a drawing whose connectors cross too often to be tidied', () => {
    const crossed = joined(40, scattered(40, 120))
    const made = clear(said(crossed, 'crates'))
    expect(asked.tidies).toEqual([])
    const onAShape = (doc: ArchDocument): number => checkContent(doc, doc, null).filter(({ kind }) => kind === 'label').length
    expect(onAShape(made)).toBeLessThan(onAShape(plain(said(crossed, 'crates'))))
  })

  it('makes the same diagram of the same drawing twice', () => {
    const drawn = joined(8, HARBOUR)
    expect(drawnAs(clear(drawn))).toEqual(drawnAs(clear(drawn)))
  })

  it('leaves a drawing with nothing to better as it is first laid out', () => {
    expect(drawnAs(clear(chain(6)))).toEqual(drawnAs(plain(chain(6))))
  })

  it('turns no connector that keeps a side that the file names, and moves no shape for the others then', () => {
    const drawn = joined(8, HARBOUR)
    const sided: Drawn = { ...drawn, connectors: drawn.connectors.map((connector, at) => (at === 0 ? { ...connector, fromSide: 'e', toSide: 'w' } : connector)) }
    const [first, made] = [plain(sided), clear(sided)]
    expect([first.edges.e1.source.side, first.edges.e1.target.side]).toEqual(['e', 'w'])
    expect(made.edges.e1).toEqual(first.edges.e1)
    expect(asked.tidies).toEqual([HARBOUR.length - 1])
    expect(countCrossings(made)).toBeLessThan(countCrossings(first))
    expect(Object.values(made.nodes)).toEqual(Object.values(first.nodes))
  })

  it.each([
    ['a drawing larger than the bound', joined(200, scattered(200, 100))],
    ['a drawing that crosses more than the bound', joined(40, scattered(40, 120))],
    ['a drawing whose names hold more letters than the bound', named(joined(8, HARBOUR), 'quay '.repeat(800))],
    ['a drawing whose connectors hold more letters than the bound', said(joined(8, HARBOUR), 'crates '.repeat(500))],
  ])('lets the first layout of %s stand, and begins nothing', (_, drawn) => {
    expect(drawnAs(clear(drawn))).toEqual(drawnAs(plain(drawn)))
    expect(asked.tidies).toEqual([])
  })

  it('lets the first layout stand where the work comes to its bound on the way', () => {
    // Each shape leads to one or two of the twelve after it.
    const pairs = Array.from({ length: 120 }, (_, at) => [at % 90, (at + 1 + ((at * 7) % 12)) % 90] as const)
    const drawn = joined(90, pairs.filter(([from, to]) => from < to), 'down')
    expect(drawnAs(clear(drawn))).toEqual(drawnAs(plain(drawn)))
    expect(asked.tidies).toHaveLength(1)
  }, 20_000)

  it('is not asked of a drawing that stands in equal cells', () => {
    expect(drawnAs(clear(fan(300)))).toEqual(drawnAs(plain(fan(300))))
    expect(asked.tidies).toEqual([])
  })

  it.each([
    ['a Mermaid file', 'plan.mmd', ['flowchart LR', ...arrows('-->')].join('\n')],
    ['a DOT file', 'plan.gv', ['digraph { rankdir=LR;', ...arrows('->', ';'), '}'].join('\n')],
    ['a PlantUML file', 'plan.puml', ['@startuml', 'left to right direction', ...[0, 1, 2, 3, 4, 5, 6, 7].map((at) => `component b${at}`), ...arrows('-->'), '@enduml'].join('\n')],
    ['a Markdown file', 'plan.md', ['# The harbour', '', '```mermaid', 'flowchart LR', ...arrows('-->'), '```', ''].join('\n')],
    ['a D2 file', 'plan.d2', ['direction: right', ...arrows('->')].join('\n')],
  ])('is handed on by the reader of %s', async (_, name, text) => {
    const [first, made] = [await read(name, text), await read(name, text, AS_ARRANGED)]
    expect(countCrossings(first)).toBeGreaterThan(1)
    expect(countCrossings(made)).toBe(0)
  })
})
