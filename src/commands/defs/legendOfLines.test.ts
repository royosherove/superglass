// @vitest-environment jsdom
import { readFileSync } from 'node:fs'
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { legendsStanding } from '../../api/legendStanding'
import { applyOps } from '../../api/ops'
import { createDocument, createEdge, createLayer, createNode } from '../../model/defaults'
import { flattenToRoot } from '../../model/diagrams'
import { footprintBounds } from '../../model/geometry'
import { withSankeyOf } from '../../model/testing/sankeys'
import type { ArchDocument, EdgeItem, NodeItem } from '../../model/types'
import { LIMITS } from '../../model/validate'
import { useDoc } from '../../store/docStore'
import { commandHint, commandMeta, commandUnavailable } from '../meta'
import { paletteRows } from '../palette/model'
import type { PaletteItem } from '../palette/model'
import { allCommands, getCommand, isEnabled, runCommand } from '../registry'
import { registerAllCommands } from './index'
import { LEGEND_COMMAND, LEGEND_HINT, LEGEND_REFUSED, LEGEND_TITLE, legendAdded, legendMadeAnew, NO_LINE_TO_LIST } from './legendOfLinesWords'
import { doc, resetApp, toasts, ui } from './testkit'

vi.mock('../../export', async () => (await import('./standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('./standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('./standIns')).interactionStandIn())

const command = () => getCommand(LEGEND_COMMAND)!
const enabled = () => isEnabled(command())
const steps = () => useDoc.getState().past.length
const written = (drawing: ArchDocument = doc()) => JSON.stringify(drawing)
/** The ids of the commands the list of commands finds for what was typed, best first. */
const found = (typed: string) =>
  paletteRows(allCommands(), typed)
    .filter((row): row is PaletteItem => row.type === 'command')
    .map((row) => row.command.id)

/** Runs the row as a press of Enter on it does, and waits until the operations are loaded and the legend is laid or refused. */
async function press(): Promise<boolean> {
  const ran = runCommand(LEGEND_COMMAND)
  await vi.dynamicImportSettled()
  await new Promise((done) => setTimeout(done, 0))
  return ran
}

const TOW = (): EdgeItem => createEdge({ id: 'tow', source: 'buoy', target: 'crane' })
const MOOR = (): EdgeItem => createEdge({ id: 'moor', source: 'crane', target: 'ferry', style: { dash: 'dashed', color: '#7a4b2a' } })
const HAUL = (): EdgeItem => createEdge({ id: 'haul', source: 'ferry', target: 'buoy', style: { width: 4, color: '#2a6f7a' } })

/** A harbour on two layers, Tide under Deck: three shapes on Tide, joined by the connectors given (three, each in a style of its own, unless told). */
function harbour(lines: readonly EdgeItem[] = [TOW(), MOOR(), HAUL()]): ArchDocument {
  const made = createDocument('Harbour')
  made.layers = [createLayer('Tide', 0, 'tide'), createLayer('Deck', 1, 'deck')]
  made.groundLayerId = 'tide'
  ;(['buoy', 'crane', 'ferry'] as const).forEach((id, at) => (made.nodes[id] = createNode({ id, layerId: 'tide', x: 260 * at, z: 0, label: id })))
  for (const line of lines) made.edges[line.id] = line
  return made
}

/** The harbour without a connector, whose crane holds a diagram of two shapes joined by one connector. */
const withWinch = (): ArchDocument =>
  applyOps(harbour([]), [
    { op: 'createSubDiagram', shape: 'crane', name: 'Winch' },
    { op: 'addShape', diagram: 'Winch', kind: 'box', label: 'drum', id: 'drum' },
    { op: 'addShape', diagram: 'Winch', kind: 'box', label: 'pawl', id: 'pawl' },
    { op: 'connect', diagram: 'Winch', from: 'drum', to: 'pawl' },
  ]).doc

const ONE_OPERATION = (open: ArchDocument, more: Record<string, unknown> = {}) => [{ op: 'addLegend', ...(open.openDiagramId != null && { diagram: open.openDiagramId }), ...more }]

/** Whether the one operation is refused on the open diagram for want of a connector. */
function refusedForWantOfALine(): boolean {
  try {
    applyOps(doc(), ONE_OPERATION(doc()))
    return false
  } catch (error) {
    return /has no connector for a legend to list/.test(String(error))
  }
}

const zoneOfLegend = (): NodeItem => legendsStanding(doc()).zones[0]
const corner = (zone: NodeItem) => ({ x: footprintBounds(zone).minX, z: footprintBounds(zone).minZ })
const change = (recipe: (draft: ArchDocument) => void): void => useDoc.getState().apply(recipe)

beforeAll(() => registerAllCommands())
beforeEach(() => void resetApp(harbour()))

describe('“Add a legend of the lines”: the row', () => {
  it('is a row of the Insert group with no key and no tick, in both interfaces', () => {
    expect(command()).toMatchObject({ title: LEGEND_TITLE, group: 'Insert' })
    expect([command().keys, command().checked, commandMeta(LEGEND_COMMAND)?.only]).toEqual([undefined, undefined, undefined])
    for (const mode of ['factory', 'basic'] as const) {
      ui().setAppMode(mode)
      expect(enabled(), mode).toBe(true)
    }
  })

  it('leads the list for its title typed whole', () => {
    expect(found(LEGEND_TITLE.toLowerCase())[0]).toBe(LEGEND_COMMAND)
  })

  it('says on its second line what a press will do: a first legend, then the one that stands made anew', async () => {
    expect(commandHint(LEGEND_COMMAND)).toBe(LEGEND_HINT.first)
    await press()
    expect(commandHint(LEGEND_COMMAND)).toBe(LEGEND_HINT.again)
  })

  it('holds both reasons and both second lines to 67 letters and the room of its row, and every saying to 120 letters', () => {
    for (const text of [...Object.values(LEGEND_HINT), ...Object.values(NO_LINE_TO_LIST)]) {
      expect(text.length, text).toBeLessThanOrEqual(67)
      expect(LEGEND_TITLE.length * 6.1 + text.length * 5.05, text).toBeLessThanOrEqual(496 - 4)
    }
    // The most that a document holds: thirty rows, two shapes a row changed, its connectors and its loops.
    const most = { rows: 30, unlisted: LIMITS.edges / 2 }
    const sayings = [legendAdded(most), legendMadeAnew(most, { stay: 60, connectorsGone: LIMITS.edges / 2, loopsGone: LIMITS.loopsInAll }), ...Object.values(LEGEND_REFUSED)]
    for (const said of sayings) expect(said.length, said).toBeLessThanOrEqual(120)
  })

  it('names the operations in a late import alone, and never the whole of the api', () => {
    const source = readFileSync('src/commands/defs/legendOfLines.ts', 'utf8')
    expect(source).toContain("import('../../api/ops')")
    expect(source).not.toMatch(/from '\.\.\/\.\.\/api\/ops'/)
    expect(source).not.toMatch(/'\.\.\/\.\.\/api(?:\/index)?'/)
  })
})

describe('“Add a legend of the lines” is greyed exactly where the operation is refused for want of a connector', () => {
  it.each<[string, () => void, string | undefined]>([
    ['with no connector', () => void resetApp(harbour([])), NO_LINE_TO_LIST.none],
    ['with the bands of a Sankey alone', () => void resetApp(withSankeyOf(createDocument('Ledger'), [['rent', 'spent', 40], ['fuel', 'spent', 25]])), NO_LINE_TO_LIST.bands],
    ['with one connector', () => void resetApp(harbour([TOW()])), undefined],
    ['with a connector in the diagram inside a shape alone, asked from outside', () => void resetApp(withWinch()), NO_LINE_TO_LIST.none],
    ['with a connector in the diagram inside a shape alone, asked from inside', () => (resetApp(withWinch()), void useDoc.getState().enterDiagram('crane')), undefined],
    ['with thirty-one styles', () => void resetApp(harbour(Array.from({ length: 31 }, (_, at) => createEdge({ id: `rope-${at}`, source: 'buoy', target: 'crane', style: { width: 1 + at / 100 } })))), undefined],
  ])('%s', async (_, open, reason) => {
    open()
    expect(refusedForWantOfALine()).toBe(reason !== undefined)
    expect([enabled(), commandUnavailable(LEGEND_COMMAND)]).toEqual([reason === undefined, reason])
    if (reason === undefined) return
    const before = steps()
    expect(await press()).toBe(false)
    expect([steps(), toasts()]).toEqual([before, []])
  })
})

describe('“Add a legend of the lines” against its operation', () => {
  it('leaves the drawing that the one operation answers, to the letter, in one step of Undo', async () => {
    const before = doc()
    const answered = applyOps(before, ONE_OPERATION(before, { layer: 'tide' })).doc
    await press()
    expect(written(flattenToRoot(doc()))).toBe(written(answered))
    expect(steps()).toBe(1)
    useDoc.getState().undo()
    expect(written()).toBe(written(before))
    useDoc.getState().redo()
    expect(written(flattenToRoot(doc()))).toBe(written(answered))
  })

  it('selects the zone named Legend and says how many rows it has, and how to make it anew', async () => {
    await press()
    expect(zoneOfLegend()).toMatchObject({ kind: 'zone', label: 'Legend' })
    expect(ui().selection.nodeIds).toEqual([zoneOfLegend().id])
    expect(toasts()).toEqual([legendAdded({ rows: 3, unlisted: 0 })])
    expect(toasts()[0]).toBe('Legend added: 3 rows. Run the command again after you restyle lines.')
  })

  it('says how many kinds of line have no row where there are more than thirty', async () => {
    resetApp(harbour(Array.from({ length: 33 }, (_, at) => createEdge({ id: `rope-${at}`, source: 'buoy', target: 'crane', style: { width: 1 + at / 100 } }))))
    await press()
    expect(toasts()).toEqual(['Legend added: 30 rows, 3 kinds not listed. Run the command again after you restyle lines.'])
  })

  it('keeps the shapes of the legend on the stage where show only is on', async () => {
    ui().showOnly(['buoy', 'crane', 'ferry'])
    await press()
    const legend = legendsStanding(doc()).shapes
    expect(legend).toHaveLength(7)
    expect(ui().shownNodeIds).toEqual(expect.arrayContaining(legend))
  })

  it('lays the legend with no phase while a later phase is in hand', async () => {
    const phased = harbour()
    phased.phases = [
      { id: 'ebb', name: 'Ebb' },
      { id: 'flood', name: 'Flood' },
    ]
    resetApp(phased)
    useDoc.getState().setPhaseForNew('flood')
    await press()
    const legend = legendsStanding(doc()).shapes.map((id) => doc().nodes[id])
    expect(legend).toHaveLength(7)
    expect(legend.every((shape) => shape.phase === undefined)).toBe(true)
  })
})

describe('“Add a legend of the lines” run a second time', () => {
  it('makes the one legend anew on its layer and at its corner, from the lines as they are now, in one step more', async () => {
    await press()
    const first = zoneOfLegend()
    // Haul is restyled as Tow is: two kinds of line are left.
    change((draft) => void (draft.edges.haul.style = { ...draft.edges.tow.style }))
    const before = steps()
    await press()
    expect(legendsStanding(doc())).toMatchObject({ zones: [{ layerId: first.layerId }], changed: 0 })
    expect(legendsStanding(doc()).shapes).toHaveLength(5)
    expect(zoneOfLegend().id).not.toBe(first.id)
    expect(corner(zoneOfLegend())).toEqual(corner(first))
    expect(steps()).toBe(before + 1)
    expect(ui().selection.nodeIds).toEqual([zoneOfLegend().id])
    expect(toasts()).toContain('Legend made anew: 2 rows.')
  })

  it('leaves what a person added and what they changed, takes a connector to a row with the row, counts both, and one Undo brings all of it back', async () => {
    await press()
    const first = zoneOfLegend()
    change((draft) => {
      draft.nodes.gull = createNode({ id: 'gull', layerId: first.layerId, x: first.position.x, z: first.position.z, label: 'gull' })
      draft.nodes[`${first.id}-text-1`].kind = 'box'
      draft.edges.snag = createEdge({ id: 'snag', source: 'buoy', target: `${first.id}-text-2` })
    })
    const before = doc()
    await press()
    expect(legendsStanding(doc()).zones).toHaveLength(1)
    expect([doc().nodes.gull?.id, doc().nodes[`${first.id}-text-1`]?.kind, doc().edges.snag]).toEqual(['gull', 'box', undefined])
    expect(toasts()).toContain(legendMadeAnew({ rows: 3, unlisted: 0 }, { stay: 1, connectorsGone: 1, loopsGone: 0 }))
    expect(toasts()).toContain('Legend made anew: 3 rows. 1 changed shape stays. 1 connector went with it.')
    useDoc.getState().undo()
    expect(written()).toBe(written(before))
  })
})

describe('“Add a legend of the lines” with a diagram inside a shape open', () => {
  it('lists the connectors of that diagram alone and stands there, the person stays inside, and Undo holds', async () => {
    resetApp(withWinch())
    useDoc.getState().enterDiagram('crane')
    const before = doc()
    await press()
    expect([doc().openDiagramId, doc().trail?.map((frame) => frame.viaNodeId)]).toEqual([before.openDiagramId, ['crane']])
    expect(legendsStanding(doc()).shapes).toHaveLength(3)
    expect(legendsStanding(flattenToRoot(doc())).zones).toEqual([])
    expect(flattenToRoot(doc())).toEqual(applyOps(before, ONE_OPERATION(before, { layer: ui().activeLayerId })).doc)
    expect(steps()).toBe(1)
    useDoc.getState().undo()
    expect(written()).toBe(written(before))
  })
})

describe('“Add a legend of the lines” and the layers', () => {
  it('lays a first legend on the layer in hand', async () => {
    ui().setActiveLayer('deck')
    await press()
    expect(legendsStanding(doc()).shapes.map((id) => doc().nodes[id].layerId)).toEqual(Array(7).fill('deck'))
  })

  it.each([
    ['hidden', (draft: ArchDocument) => void (draft.layers[1].visible = false), /^Deck is hidden\. Show it/],
    ['locked', (draft: ArchDocument) => void (draft.layers[1].locked = true), /^Deck is locked\. Unlock it/],
  ])('lays nothing on a layer in hand that is %s, and says why once', async (_, shut, says) => {
    ui().setActiveLayer('deck')
    change(shut)
    const before = steps()
    await press()
    expect([steps(), legendsStanding(doc()).zones, toasts().length]).toEqual([before, [], 1])
    expect(toasts()[0]).toMatch(says)
  })

  it('makes a legend anew on the layer of the legend, whatever layer is in hand, and not where that layer is hidden or locked', async () => {
    ui().setActiveLayer('deck')
    await press()
    ui().setActiveLayer('tide')
    await press()
    expect(zoneOfLegend()).toMatchObject({ id: 'legend-2', layerId: 'deck' })
    for (const shut of [(draft: ArchDocument) => void (draft.layers[1].visible = false), (draft: ArchDocument) => void ((draft.layers[1].visible = true), (draft.layers[1].locked = true))]) {
      change(shut)
      ui().setActiveLayer('tide')
      const before = steps()
      await press()
      expect([steps(), zoneOfLegend().id]).toEqual([before, 'legend-2'])
    }
    expect(toasts().filter((said) => /^Deck is (?:hidden|locked)\./.test(said))).toHaveLength(2)
  })
})

describe('“Add a legend of the lines” where the operation refuses', () => {
  it('says that the drawing is full, files no step and selects nothing', async () => {
    const full = harbour()
    const filler = createNode({ id: 'crate', layerId: 'tide', x: 0, z: -400, label: '' })
    for (let at = Object.keys(full.nodes).length; at < LIMITS.nodes - 6; at++) full.nodes[`crate-${at}`] = { ...filler, id: `crate-${at}` }
    resetApp(full)
    await press()
    expect([toasts(), steps(), ui().selection.nodeIds, legendsStanding(doc()).zones]).toEqual([[LEGEND_REFUSED.full], 0, [], []])
  })

  it('says that the legend would reach past the edge where the one that stands lies too near it', async () => {
    await press()
    change((draft) => void (draft.nodes[zoneOfLegend().id].position.x = 999_990))
    const before = doc()
    await press()
    expect(toasts()).toContain(LEGEND_REFUSED.edge)
    expect(doc()).toBe(before)
  })

  it('says plainly that no legend was added where the only connectors end at the legend that stands', async () => {
    resetApp(harbour([TOW()]))
    await press()
    change((draft) => {
      draft.edges.tow.source.nodeId = `${zoneOfLegend().id}-text-1`
    })
    const before = doc()
    expect(enabled()).toBe(true)
    await press()
    expect(toasts()).toContain(LEGEND_REFUSED.other)
    expect(doc()).toBe(before)
  })
})
