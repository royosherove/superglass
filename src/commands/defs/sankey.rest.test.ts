// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { agentWayOf } from '../../api/agentWays'
import { sankeyLaid } from '../../geometry/sankeyLaid'
import { weightedCrossings } from '../../geometry/sankeyOrder'
import { createDocument, createNode } from '../../model/defaults'
import { sankeyOf } from '../../model/sankey'
import { budget, type Link, withSankeyOf } from '../../model/testing/sankeys'
import type { ArchDocument, ID, SankeyHand, Vec2 } from '../../model/types'
import { useDoc } from '../../store/docStore'
import type { CommandDef } from '../meta'
import { SANKEY_BACK, SANKEY_COPY_TABLE, SANKEY_PLAIN, SANKEY_SELECT_WHOLE, SANKEY_STRAIGHTEN, SANKEY_TIDY, sankeyCommands } from './sankey'
import { BACK_ALREADY, COPY_REFUSED, copiedAsTable, NO_BAND_BENT, NO_BAND_PICKED, NO_ONE_BAND_PICKED, NO_RING, NO_SANKEY_PICKED, TIDY_NOTHING } from './sankeyWords'
import { doc, edge, resetApp, select, toasts, ui } from './testkit'

/**
 * The rest of what a person does with the Sankeys they picked: tidy the order of the bars, copy the amounts as
 * a table, select the whole Sankey, make a band a plain connector, say which band of a ring goes back, and
 * straighten a bent band.
 * What changes the drawing is one undo step; the clipboard is written only when the command runs.
 */

const steps = (): number => useDoc.getState().past.length
const command = (id: string): CommandDef => {
  const found = sankeyCommands().find((one) => one.id === id)
  if (!found) throw new Error(`No command ${id}`)
  return found
}
const whyNot = (id: string): unknown => {
  const { unavailable } = command(id).meta ?? {}
  return typeof unavailable === 'function' ? unavailable() : unavailable
}

/**
 * Three Sankeys: the budget (`sk1`), whose order has nothing to gain; two wells that feed two tanks crosswise
 * (`sk2`: the bars of the second column were made in the other order); and a ring of three (`sk3`) whose
 * smallest band, from Dry to Wash, is the one that the layout sends back.
 */
function drawing(): ArchDocument {
  const made = budget()
  for (const id of ['Tank B', 'Tank A']) made.nodes[id] = createNode({ id, layerId: made.layers[0].id, x: 0, z: 0, label: id })
  withSankeyOf(made, [['Well A', 'Tank A', 10], ['Well B', 'Tank B', 10]], 'sk2')
  withSankeyOf(made, [['Wash', 'Rinse', 10], ['Rinse', 'Dry', 10], ['Dry', 'Wash', 4]], 'sk3')
  return made
}

/** The bars of each column of a Sankey from the top, as the drawing lays them now. */
function standing(sankey: ID): ID[][] {
  const columns: ID[][] = []
  const places = [...(sankeyLaid(doc(), sankey)?.layout.bars ?? [])].sort(([, one], [, other]) => one.z - other.z)
  for (const [bar, place] of places) (columns[place.column] ??= []).push(bar)
  return columns
}

const goesBack = (band: ID): boolean | undefined => sankeyLaid(doc(), 'sk3')?.layout.bands.get(band)?.back

const written = vi.fn<(text: string) => Promise<void>>()

beforeEach(() => {
  resetApp(drawing())
  written.mockReset().mockResolvedValue(undefined)
  vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText: written } })
})
afterEach(() => vi.unstubAllGlobals())

describe('Tidy the order', () => {
  it('stands the bars of a column so that fewer bands cross, in one step that Undo takes back', () => {
    select(['Well A'])
    expect(standing('sk2')).toEqual([['Well A', 'Well B'], ['Tank B', 'Tank A']])
    const before = doc()
    const count = steps()
    void command(SANKEY_TIDY).run()
    const [wells, tanks] = standing('sk2')
    expect(wells.map((well) => well.slice(-1))).toEqual(tanks.map((tank) => tank.slice(-1)))
    expect(steps()).toBe(count + 1)
    expect(toasts()).toEqual([])
    useDoc.getState().undo()
    expect(doc()).toBe(before)
  })

  it('leaves a column that somebody set where it was set', () => {
    useDoc.getState().apply((draft) => {
      draft.sankeys!.sk2.columns = { 'Well B': 0 }
    })
    select(['Well A'])
    void command(SANKEY_TIDY).run()
    expect(sankeyOf(doc(), 'sk2')?.columns).toEqual({ 'Well B': 0 })
  })

  it('makes no step where the search finds nothing better, and says so', () => {
    select(['Rent'])
    const before = doc()
    void command(SANKEY_TIDY).run()
    expect(doc()).toBe(before)
    expect(toasts()).toEqual([TIDY_NOTHING])
  })

  it('tidies every picked Sankey in the one step', () => {
    select(['Rent', 'Well A'])
    const count = steps()
    void command(SANKEY_TIDY).run()
    expect(steps()).toBe(count + 1)
    expect(toasts()).toEqual([])
  })
})

describe('Tidy the order of a Sankey whose record says whether a place by hand is followed', () => {
  const FARM = 'farm'
  /** A mill feeds loaves and feed, a dairy curd, a press juice. */
  const LINKS: readonly Link[] = [['Mill', 'Loaves', 9], ['Mill', 'Feed', 3], ['Dairy', 'Curd', 6], ['Press', 'Juice', 8]]
  /** The second column in the order made: the bands of the mill cross the other two until Loaves stands above Curd and Juice. */
  const SECOND: readonly ID[] = ['Juice', 'Feed', 'Curd', 'Loaves']
  /** A place so far along the flow that the drawing never follows it: the bar stands on its slot, wherever in its column that is. */
  const NOT_FOLLOWED: SankeyHand = { x: 1500, z: 200 }
  /** A place beside the column that the drawing follows, more than a slot up. */
  const FOLLOWED: SankeyHand = { x: 40, z: -200 }

  /** Opens the farm with this entry of Loaves in its record and one of its bars picked; `standsThere` puts the bar that far from its slot, as a drag leaves it. */
  function farmWith(entry?: SankeyHand, standsThere = false): void {
    const made = createDocument('Farm')
    for (const id of ['Mill', 'Dairy', 'Press', ...SECOND]) made.nodes[id] = createNode({ id, layerId: made.layers[0].id, x: 0, z: 0, label: id })
    resetApp(withSankeyOf(made, LINKS, FARM))
    if (entry) {
      useDoc.getState().apply((draft) => {
        draft.sankeys![FARM].hand = { Loaves: entry }
        if (!standsThere) return
        draft.nodes.Loaves.position.x += entry.x ?? 0
        draft.nodes.Loaves.position.z += entry.z ?? 0
      })
    }
    select(['Mill'])
  }

  const followedAsLaid = (): boolean | undefined => sankeyLaid(doc(), FARM)?.hand.get('Loaves')?.followed
  const places = (): Record<ID, Vec2> => Object.fromEntries(SECOND.map((bar) => [bar, doc().nodes[bar].position]))
  /** What the crossings of the bands cost as the bars stand now. */
  const crossing = (): number =>
    weightedCrossings(standing(FARM), (sankeyLaid(doc(), FARM)?.bands ?? []).map((band) => ({ from: band.source.nodeId, to: band.target.nodeId, value: band.value })))
  const drawn = (): { order: ID[][]; crossing: number; places: Record<ID, Vec2> } => ({ order: standing(FARM), crossing: crossing(), places: places() })

  it('reads a bar whose place is not followed where it stands and writes it where the order puts it, in one step that Undo takes back', () => {
    farmWith()
    void command(SANKEY_TIDY).run()
    const withoutEntry = drawn()
    const entry = { ...NOT_FOLLOWED, followed: false }
    farmWith(entry)
    expect(followedAsLaid()).toBe(false)
    const before = doc()
    const count = steps()
    void command(SANKEY_TIDY).run()
    expect(drawn()).toEqual(withoutEntry)
    expect(steps()).toBe(count + 1)
    expect(toasts()).toEqual([])
    expect(sankeyOf(doc(), FARM)?.hand).toEqual({ Loaves: entry })
    useDoc.getState().undo()
    expect(doc()).toBe(before)
  })

  it('finds nothing more to gain once such a Sankey is tidied, and says so', () => {
    farmWith({ ...NOT_FOLLOWED, followed: false })
    void command(SANKEY_TIDY).run()
    const tidied = doc()
    void command(SANKEY_TIDY).run()
    expect(doc()).toBe(tidied)
    expect(toasts()).toEqual([TIDY_NOTHING])
  })

  it('reads a bar whose entry does not say it less its step and writes it with that step', () => {
    farmWith(NOT_FOLLOWED)
    void command(SANKEY_TIDY).run()
    expect(places()).toEqual({ Feed: { x: 592, z: 21 }, Curd: { x: 592, z: 96 }, Juice: { x: 592, z: 206 }, Loaves: { x: 592, z: 337 } })
  })

  it('reads a bar whose place is followed less its step and writes it with that step, whether its entry says so or not', () => {
    const tidied = (entry: SankeyHand): Record<ID, Vec2> => {
      farmWith(entry, true)
      expect(followedAsLaid()).toBe(true)
      void command(SANKEY_TIDY).run()
      return places()
    }
    const said = tidied({ ...FOLLOWED, followed: true })
    expect(said).toEqual({ Feed: { x: 592, z: 21 }, Loaves: { x: 632, z: -83 }, Curd: { x: 592, z: 234 }, Juice: { x: 592, z: 344 } })
    expect(tidied(FOLLOWED)).toEqual(said)
  })
})

describe('Copy as a table', () => {
  it('writes the rows of the picked Sankey between tabs to the clipboard when it runs, and says how many', async () => {
    select([], ['e-Well A-Tank A'])
    const before = doc()
    expect(command(SANKEY_COPY_TABLE).enabled?.()).toBe(true)
    expect(written).not.toHaveBeenCalled()
    await command(SANKEY_COPY_TABLE).run()
    expect(written.mock.calls).toEqual([['Well A\tTank A\t10\nWell B\tTank B\t10']])
    expect(toasts()).toEqual([copiedAsTable(2)])
    expect(copiedAsTable(2)).toBe('Copied 2 rows as a table.')
    expect(copiedAsTable(1)).toBe('Copied 1 row as a table.')
    expect(doc()).toBe(before)
  })

  it('writes an amount with the unit of its Sankey, as a pasted table reads it', async () => {
    useDoc.getState().setSankeyUnit('sk2', '$')
    select(['Well A'])
    await command(SANKEY_COPY_TABLE).run()
    expect(written.mock.calls).toEqual([['Well A\tTank A\t$10\nWell B\tTank B\t$10']])
  })

  it('says so where the browser does not let the page write the clipboard', async () => {
    written.mockRejectedValue(new Error('not allowed'))
    select(['Well A'])
    await command(SANKEY_COPY_TABLE).run()
    expect(toasts()).toEqual([COPY_REFUSED])
  })
})

describe('Select the whole Sankey', () => {
  it('selects every bar and every band of the picked Sankeys, and changes nothing of the drawing', () => {
    select(['Tank A', 'Wash'])
    const before = doc()
    void command(SANKEY_SELECT_WHOLE).run()
    expect(ui().selection.nodeIds).toEqual(['Tank B', 'Tank A', 'Well A', 'Well B', 'Wash', 'Rinse', 'Dry'])
    expect(ui().selection.edgeIds).toEqual(['e-Well A-Tank A', 'e-Well B-Tank B', 'e-Wash-Rinse', 'e-Rinse-Dry', 'e-Dry-Wash'])
    expect(doc()).toBe(before)
  })
})

describe('Make it a plain connector', () => {
  it('makes the picked bands connectors as wide as they were, in one step that Undo takes back', () => {
    useDoc.getState().updateEdge('e-Well A-Tank A', { style: { width: 4 } })
    select([], ['e-Well A-Tank A'])
    const before = doc()
    const count = steps()
    void command(SANKEY_PLAIN).run()
    expect(edge('e-Well A-Tank A')).toMatchObject({ style: { width: 4 }, value: 10 })
    expect(edge('e-Well A-Tank A').sankey).toBeUndefined()
    expect(edge('e-Well B-Tank B').sankey).toBe('sk2')
    expect(steps()).toBe(count + 1)
    useDoc.getState().undo()
    expect(doc()).toBe(before)
  })

  it('takes the Sankey away with its last band', () => {
    select([], ['e-Well A-Tank A', 'e-Well B-Tank B'])
    void command(SANKEY_PLAIN).run()
    expect(sankeyOf(doc(), 'sk2')).toBeUndefined()
    expect(sankeyOf(doc(), 'sk3')).toBeDefined()
  })

  it('answers for a band, and says so for a bar and for a connector that is no band', () => {
    select(['Well A'])
    expect([command(SANKEY_PLAIN).enabled?.(), whyNot(SANKEY_PLAIN)]).toEqual([false, NO_BAND_PICKED])
    select([], ['e-Well A-Tank A'])
    expect([command(SANKEY_PLAIN).enabled?.(), whyNot(SANKEY_PLAIN)]).toEqual([true, undefined])
  })
})

describe('This band goes back', () => {
  it('is ticked on the band that goes back, which says that it does already', () => {
    expect(goesBack('e-Dry-Wash')).toBe(true)
    select([], ['e-Dry-Wash'])
    expect([command(SANKEY_BACK).checked?.(), command(SANKEY_BACK).enabled?.(), whyNot(SANKEY_BACK)]).toEqual([true, false, BACK_ALREADY])
  })

  it('sends another band of the ring back in its place, in one step that Undo takes back', () => {
    select([], ['e-Rinse-Dry'])
    expect([command(SANKEY_BACK).checked?.(), command(SANKEY_BACK).enabled?.(), whyNot(SANKEY_BACK)]).toEqual([false, true, undefined])
    const before = doc()
    const count = steps()
    void command(SANKEY_BACK).run()
    expect([goesBack('e-Rinse-Dry'), goesBack('e-Dry-Wash'), goesBack('e-Wash-Rinse')]).toEqual([true, false, false])
    expect([edge('e-Rinse-Dry').back, edge('e-Dry-Wash').back]).toEqual([true, undefined])
    expect(steps()).toBe(count + 1)
    useDoc.getState().undo()
    expect(doc()).toBe(before)
  })

  it('is greyed with its reason on a band that closes no ring, and where no one band is picked', () => {
    select([], ['e-Well A-Tank A'])
    expect([command(SANKEY_BACK).enabled?.(), whyNot(SANKEY_BACK)]).toEqual([false, NO_RING])
    expect(NO_RING).toBe('This band closes no ring')
    select([], ['e-Rinse-Dry', 'e-Dry-Wash'])
    expect([command(SANKEY_BACK).enabled?.(), whyNot(SANKEY_BACK)]).toEqual([false, NO_ONE_BAND_PICKED])
    select(['Wash'])
    expect([command(SANKEY_BACK).enabled?.(), whyNot(SANKEY_BACK)]).toEqual([false, NO_ONE_BAND_PICKED])
  })
})

describe('the rest of the commands of a Sankey', () => {
  it('are greyed with the reason of the others while nothing of a Sankey is picked', () => {
    select([])
    for (const id of [SANKEY_TIDY, SANKEY_COPY_TABLE, SANKEY_SELECT_WHOLE]) expect([command(id).enabled?.(), whyNot(id)], id).toEqual([false, NO_SANKEY_PICKED])
  })

  it('have each a way for an agent, and the clipboard stays with the person', () => {
    expect(agentWayOf(SANKEY_TIDY)).toEqual({ op: 'setSankey' })
    expect(agentWayOf(SANKEY_COPY_TABLE)).toEqual({ person: 'browser' })
    expect(agentWayOf(SANKEY_SELECT_WHOLE)).toEqual({ view: 'select' })
    expect(agentWayOf(SANKEY_PLAIN)).toEqual({ op: 'updateConnector' })
    expect(agentWayOf(SANKEY_BACK)).toEqual({ op: 'updateConnector' })
    expect(agentWayOf(SANKEY_STRAIGHTEN)).toEqual({ op: 'updateConnector' })
  })
})

describe('“Sankey: straighten this band”', () => {
  const bend = (bows: Record<ID, number>): void => useDoc.setState((s) => ({ doc: { ...s.doc, edges: { ...s.doc.edges, ...Object.fromEntries(Object.entries(bows).map(([id, bow]) => [id, { ...s.doc.edges[id], bow }])) } } }))

  it('takes the bend off every picked band that says one, in one step, and leaves the others as they are', () => {
    bend({ 'e-Well A-Tank A': 30, 'e-Well B-Tank B': -12, 'e-Wash-Rinse': 9 })
    select([], ['e-Well A-Tank A', 'e-Well B-Tank B', 'e-Rinse-Dry'])
    const before = steps()
    expect([command(SANKEY_STRAIGHTEN).title, command(SANKEY_STRAIGHTEN).keys, command(SANKEY_STRAIGHTEN).enabled?.()]).toEqual(['Sankey: straighten this band', undefined, true])
    command(SANKEY_STRAIGHTEN).run()
    expect(['e-Well A-Tank A', 'e-Well B-Tank B', 'e-Rinse-Dry'].map((id) => Object.hasOwn(edge(id), 'bow'))).toEqual([false, false, false])
    expect([edge('e-Wash-Rinse').bow, steps() - before]).toEqual([9, 1])
  })

  it('is greyed with its reason while no picked band says a bend, and with the reason of a band while none is picked', () => {
    select([], ['e-Rinse-Dry'])
    expect([command(SANKEY_STRAIGHTEN).enabled?.(), whyNot(SANKEY_STRAIGHTEN)]).toEqual([false, NO_BAND_BENT])
    select(['Wash'])
    expect([command(SANKEY_STRAIGHTEN).enabled?.(), whyNot(SANKEY_STRAIGHTEN)]).toEqual([false, NO_BAND_PICKED])
  })
})
