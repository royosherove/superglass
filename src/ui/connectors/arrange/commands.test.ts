// @vitest-environment jsdom
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { registerAllCommands } from '../../../commands/defs'
import { doc, edge, position, press, resetApp, select, toasts, ui } from '../../../commands/defs/testkit'
import type { FakeCamera } from '../../../commands/defs/testkit'
import { commandMeta, commandUnavailable } from '../../../commands/meta'
import { paletteRows } from '../../../commands/palette/model'
import type { PaletteItem } from '../../../commands/palette/model'
import { allCommands, chordConflicts, getCommand, installHotkeys, isEnabled, runCommand, shortcutLabel } from '../../../commands/registry'
import { checkContent } from '../../../api/check'
import { connectorsThrough } from '../../../api/connectorTidy'
import { countCrossings } from '../../../api/connectorCrossings'
import { crossingsNow } from '../../../api/layoutShapes'
import { acrossAnEdge, atTheEdge, deepOnOneSpot, furthest, nested, zoneOfTwoLarge } from '../../../api/testing/pastAFile'
import { corridor, lineThroughTheRoom, wideOverSmall } from '../../../api/testing/yard'
import { useRun } from '../../../factory/runStore'
import { createDocument, createEdge, createNode } from '../../../model/defaults'
import { footprintCorners } from '../../../model/geometry'
import type { ArchDocument } from '../../../model/types'
import { EXTENT, WORLD } from '../../../model/validate'
import { householdBudget } from '../../../samples/sankey/budget'
import { agentPlatform } from '../../../samples/factory/agentPlatform'
import { layeredSystem } from '../../../samples/layeredSystem'
import { landedInView } from '../../../scene/layerMotion/landing'
import type { StageSeen } from '../../../scene/layerMotion/landing'
import { useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'
import { matesOf } from '../../../model/group'
import { GROUP } from '../../groups/commands'
import {
  arrangedFacts,
  arrangedLayerToast,
  arrangedShownToast,
  arrangedToast,
  closeBy,
  inTheWay,
  noRoom,
  pastTheDrawing,
  tooLong,
  ARRANGE_ALREADY,
  ARRANGE_HINT,
  ARRANGE_LAYER_HINT,
  ARRANGE_LAYER_NO_SHAPES,
  ARRANGE_LAYER_NONE_FREE,
  ARRANGE_NEEDS_TWO,
  ARRANGE_ZONES_TOO_DEEP,
  leftConnectors,
  tidiedFacts,
  tidiedToast,
  TIDY_ALREADY,
  TIDY_ALREADY_SELECTED,
  TIDY_HINT,
  TIDY_LOOPS_STAY,
  TIDY_UNAVAILABLE,
} from './sentences'

vi.mock('../../../export', async () => (await import('../../../commands/defs/standIns')).exportStandIn())
vi.mock('../../../persistence', async () => (await import('../../../commands/defs/standIns')).persistenceStandIn())
/** The stage these tests look at: none, as no canvas is mounted here, until a test hands one over. */
const looked = vi.hoisted(() => ({ at: null as StageSeen | null }))
vi.mock('../../../scene/layerMotion/seen', () => ({ stageSeen: () => looked.at }))

let uninstall = () => {}
let undo: string | undefined
let camera: FakeCamera

beforeAll(() => {
  registerAllCommands()
  uninstall = installHotkeys(window)
  undo = shortcutLabel('edit.undo')
})
afterAll(() => uninstall())
beforeEach(() => {
  camera = resetApp()
  // "Show only" of a test that failed halfway is not left on for the next.
  ui().showOnly(null)
  looked.at = null
})

const TIDY = 'arrange.tidyConnectors'
const enabled = (id: string) => isEnabled(getCommand(id)!)
const steps = () => useDoc.getState().past.length
/** The connector b to c with a bend point, a side and a place along it: three hand-made things. */
function handMake(): void {
  useDoc.getState().apply((d) => {
    d.edges.bc.waypoints = [{ x: 360, z: -120 }]
    d.edges.bc.source.side = 'n'
    d.edges.bc.source.offset = 0.4
  })
}

describe('the command "Tidy the connectors"', () => {
  it('is in Arrange with its chord, its hint and the words a person would look for', () => {
    const command = getCommand(TIDY)!
    expect(command).toMatchObject({ title: 'Tidy the connectors', group: 'Arrange', keys: ['Alt+Shift+T'] })
    expect(commandMeta(TIDY)?.hint).toBe(TIDY_HINT)
    for (const word of ['auto arrange', 'layout', 'untangle', 'clean up', 'reroute', 'organise']) expect(command.keywords).toContain(word)
    expect(chordConflicts().filter((clash) => /arrange\.(tidyConnectors|shapes)/.test(JSON.stringify(clash)))).toEqual([])
  })

  it('is found in the palette by the owner’s words and by what else a person would type', () => {
    const found = (query: string): string[] =>
      paletteRows(allCommands(), query)
        .filter((row): row is PaletteItem => row.type === 'command')
        .map((row) => row.command.id)
    for (const query of ['auto arrange', 'layout', 'untangle', 'clean up', 'reroute', 'organise']) {
      expect(found(query).slice(0, 3).sort(), query).toEqual(['arrange.shapes.down', 'arrange.shapes.right', TIDY])
    }
    expect(found('tidy')[0]).toBe(TIDY)
    expect(found('tidy')).toContain('arrange.shapes.right')
  })

  it('runs on Alt+Shift+T', () => {
    handMake()
    const before = steps()
    const event = press('Alt+Shift+T')
    expect(event.defaultPrevented).toBe(true)
    expect(steps()).toBe(before + 1)
    expect(edge('bc').waypoints).toBeUndefined()
    expect(toasts()[0]).toBe(tidiedToast(1, 1, undo))
  })

  it('says "tidy already" and writes nothing where the set is as the app would route it', () => {
    const before = steps()
    expect(runCommand(TIDY)).toBe(true)
    expect(toasts()).toEqual([TIDY_ALREADY])
    expect(steps()).toBe(before)
  })

  it('with nothing selected takes every connector, in one undo step that Mod+Z takes back whole', () => {
    handMake()
    const was = structuredClone(doc())
    const before = steps()
    expect(runCommand(TIDY)).toBe(true)
    expect(steps()).toBe(before + 1)
    expect(edge('bc').waypoints).toBeUndefined()
    expect(edge('bc').source).toEqual({ nodeId: 'b', side: 'auto' })
    expect(toasts()[0]).toBe(tidiedToast(1, 1, undo))
    expect(toasts()[0]).toBe(`Tidied 1 connector. ${undo} brings 1 hand-made route back.`)
    // The look, the kind of line, the label and the role are what they were.
    expect({ ...edge('bc'), source: null, target: null, waypoints: null }).toEqual({ ...was.edges.bc, source: null, target: null, waypoints: null })
    expect(edge('ab')).toEqual(was.edges.ab)
    useDoc.getState().undo()
    expect(doc()).toEqual(was)
    // A second press of the tidied drawing changes nothing.
    useDoc.getState().redo()
    const again = steps()
    runCommand(TIDY)
    expect(steps()).toBe(again)
    expect(toasts()).toContain(TIDY_ALREADY)
  })

  it('a selected connector is given up whole, and only it; a selected shape brings its connectors', () => {
    handMake()
    useDoc.getState().apply((d) => {
      d.edges.ab.waypoints = [{ x: 120, z: 160 }]
    })
    const was = structuredClone(doc())
    select([], ['ab'])
    runCommand(TIDY)
    expect(edge('ab').waypoints).toBeUndefined()
    expect(edge('ab').routing).toBe('curved')
    expect(edge('bc')).toEqual(was.edges.bc)
    expect(toasts()[0]).toBe(tidiedToast(1, 1, undo))
    expect(toasts()[1]).toBe(tidiedFacts({ kept: 0, crossings: 0, crossingsBefore: 0, through: 0, freedOnly: 1, left: 0 }))
    expect(toasts()[1]).toBe('1 straight or curved one was only freed of its bend points.')
    useDoc.getState().undo()
    expect(doc()).toEqual(was)

    select(['c'])
    runCommand(TIDY)
    expect(edge('bc').waypoints).toBeUndefined()
    expect(edge('ab')).toEqual(was.edges.ab)
    expect(ui().selection).toEqual({ nodeIds: ['c'], edgeIds: [] })
  })

  it('writes an end field by field: where a connector goes in at (`inside`) stays through a tidy and an arrangement', () => {
    handMake()
    useDoc.getState().apply((d) => {
      d.edges.bc.source.inside = 'out-of-b'
      d.edges.bc.target.inside = 'into-c'
    })
    const was = structuredClone(doc())
    runCommand(TIDY)
    expect(edge('bc').waypoints).toBeUndefined()
    expect(edge('bc').source).toEqual({ nodeId: 'b', side: 'auto', inside: 'out-of-b' })
    expect(edge('bc').target).toEqual({ ...was.edges.bc.target, inside: 'into-c' })
    useDoc.getState().undo()
    expect(doc()).toEqual(was)

    // An arrangement gives the moved shapes' connectors up in the same way.
    useDoc.getState().apply((d) => {
      d.nodes.c.position = { x: 40, z: 380 }
    })
    runCommand('arrange.shapes.right')
    expect(edge('bc').waypoints).toBeUndefined()
    expect(edge('bc').source.offset).toBeUndefined()
    expect(edge('bc').source.inside).toBe('out-of-b')
    expect(edge('bc').target.inside).toBe('into-c')
  })

  it('leaves what cannot be reached and counts it: "show only", and a layer in focus', () => {
    handMake()
    const was = structuredClone(doc())
    ui().showOnly(['a', 'b'])
    runCommand(TIDY)
    // b to c has an end off the stage: it is as it was, and the toast says so.
    expect(edge('bc')).toEqual(was.edges.bc)
    expect(toasts()).toEqual([TIDY_ALREADY, leftConnectors(1)])
    ui().showOnly(null)

    // With the layer above in focus the connectors of the base layer are dimmed: nothing here to tidy.
    ui().setFocusLayers(['mid'])
    expect(enabled(TIDY)).toBe(false)
    expect(commandUnavailable(TIDY)).toBe(TIDY_UNAVAILABLE)
    expect(runCommand(TIDY)).toBe(false)
    expect(edge('bc')).toEqual(was.edges.bc)
  })

  /** A connector from a to itself as a person left it: out of the bottom dot, with bend points of their own. */
  function drawLoop(): void {
    useDoc.getState().apply((d) => {
      d.edges.loop = createEdge({ id: 'loop', source: 'a', target: 'a', sourceSide: 's', waypoints: [{ x: 200, z: 200 }, { x: -200, z: 200 }] })
    })
  }

  it('with loops alone pointed at it says that a loop stays as it is, and writes nothing', () => {
    drawLoop()
    const was = structuredClone(doc())
    const before = steps()
    select([], ['loop'])
    expect(runCommand(TIDY)).toBe(true)
    expect(toasts()).toEqual([TIDY_LOOPS_STAY])
    expect(TIDY_LOOPS_STAY).toBe('A connector from a shape to itself stays as it is. Only connectors between two shapes are tidied.')
    expect(steps()).toBe(before)
    expect(doc()).toEqual(was)
  })

  it('with nothing selected a loop stays as it stood, and the count is of the connectors that changed', () => {
    drawLoop()
    handMake()
    const loop = structuredClone(edge('loop'))
    runCommand(TIDY)
    expect(toasts()[0]).toBe(tidiedToast(1, 1, undo))
    expect(edge('bc').waypoints).toBeUndefined()
    expect(edge('loop')).toEqual(loop)
  })

  it('is greyed for a selection that touches no connector', () => {
    select(['m'])
    expect(enabled(TIDY)).toBe(false)
    expect(commandUnavailable(TIDY)).toBe('There is no connector here to tidy')
    select(['a'])
    expect(enabled(TIDY)).toBe(true)
  })
})

describe('the commands "Arrange the shapes"', () => {
  const RIGHT = 'arrange.shapes.right'
  const DOWN = 'arrange.shapes.down'

  it('are in Arrange with no chord, and greyed for one shape or for connectors alone', () => {
    expect(getCommand(RIGHT)).toMatchObject({ title: 'Arrange the shapes left to right', group: 'Arrange' })
    expect(getCommand(DOWN)).toMatchObject({ title: 'Arrange the shapes top to bottom', group: 'Arrange' })
    expect(getCommand(RIGHT)!.keys ?? []).toEqual([])
    expect(getCommand(DOWN)!.keys ?? []).toEqual([])
    expect(enabled(RIGHT)).toBe(true)
    select(['a'])
    expect(enabled(RIGHT)).toBe(false)
    expect(commandUnavailable(RIGHT)).toBe(ARRANGE_NEEDS_TWO)
    select([], ['ab'])
    expect(enabled(DOWN)).toBe(false)
    expect(commandUnavailable(DOWN)).toBe(ARRANGE_NEEDS_TWO)
    select(['a', 'b'])
    expect(enabled(RIGHT)).toBe(true)
  })

  it('arrange everything in one undo step, give the moved shapes’ connectors up, fit the view and say so', () => {
    handMake()
    useDoc.getState().apply((d) => {
      d.nodes.c.position = { x: 40, z: 380 }
    })
    const was = structuredClone(doc())
    const before = steps()
    expect(runCommand(RIGHT)).toBe(true)
    expect(steps()).toBe(before + 1)
    const moved = Object.keys(was.nodes).filter((id) => position(id)!.x !== was.nodes[id].position.x || position(id)!.z !== was.nodes[id].position.z)
    expect(moved.length).toBeGreaterThan(0)
    expect(moved).toContain('c')
    // Left to right: a shape stands to the right of the one that hands work to it.
    expect(position('b')!.x).toBeGreaterThan(position('a')!.x)
    expect(position('c')!.x).toBeGreaterThan(position('b')!.x)
    expect(edge('bc').waypoints).toBeUndefined()
    expect(edge('bc').source.offset).toBeUndefined()
    const layers = new Set(moved.map((id) => was.nodes[id].layerId)).size
    expect(toasts()[0]).toBe(arrangedToast(moved.length, layers, 'right', undo))
    expect(toasts()[1]).toBe('1 hand-made route went with the old arrangement.')
    expect(camera.calls).toContainEqual(['fit', 'all'])
    expect(ui().selection).toEqual({ nodeIds: [], edgeIds: [] })
    useDoc.getState().undo()
    expect(doc()).toEqual(was)

    // A second press of the arranged drawing moves nothing and writes nothing.
    useDoc.getState().redo()
    const again = steps()
    runCommand(RIGHT)
    expect(steps()).toBe(again)
    expect(toasts()).toContain(ARRANGE_ALREADY)
  })

  it('tidy the connectors of shapes that stand arranged, in one undo step, and leave the camera; the next press writes nothing', () => {
    expect(runCommand(RIGHT)).toBe(true)
    const { x, z } = position('c')!
    // Over the far side of c and back: it runs through the shape.
    useDoc.getState().apply((d) => {
      d.edges.bc.waypoints = [{ x: x + 240, z }, { x: x + 240, z: z - 200 }]
    })
    const was = structuredClone(doc())
    const [before, said, seen] = [steps(), toasts().length, camera.calls.length]
    expect(runCommand(RIGHT)).toBe(true)
    expect(steps()).toBe(before + 1)
    expect(doc().nodes).toEqual(was.nodes)
    expect(edge('bc').waypoints).toBeUndefined()
    expect(toasts().slice(said)).toContain(`${ARRANGE_ALREADY} ${tidiedToast(1, 1, undo)}`)
    expect(camera.calls.length).toBe(seen)

    runCommand(RIGHT)
    expect(steps()).toBe(before + 1)
    expect(toasts().at(-1)).toBe(ARRANGE_ALREADY)
    useDoc.getState().undo()
    expect(doc()).toEqual(was)
  })

  it('say what stays where fewer than two of the selected shapes can move, and write nothing', () => {
    useDoc.getState().apply((d) => {
      d.nodes.a.locked = true
      d.nodes.b.position = { x: 240, z: 200 }
    })
    const was = structuredClone(doc())
    const before = steps()
    select(['a', 'b'])
    expect(runCommand(RIGHT)).toBe(true)
    expect(toasts()).toEqual(['1 shape that is locked or not on the stage stayed where it was.'])
    expect(steps()).toBe(before)
    expect(doc()).toEqual(was)
    // Both locked: greyed, in the app's own words.
    useDoc.getState().apply((d) => {
      d.nodes.b.locked = true
    })
    expect(enabled(RIGHT)).toBe(false)
    expect(commandUnavailable(RIGHT)).toBe('The selected shapes are locked, or on a hidden or locked layer')
  })

  it.each([RIGHT, DOWN])('%s leaves the selected bars of a Sankey where it lays them, says so at each press and gives Undo no step', (command) => {
    resetApp(householdBudget())
    const bars = Object.values(doc().nodes).filter(({ label }) => ['Needs', 'Wants', 'Savings'].includes(label)).map(({ id }) => id)
    expect(bars).toHaveLength(3)
    const was = doc()
    const before = steps()
    select(bars)
    for (const press of [1, 2]) {
      useUI.setState({ toasts: [] })
      runCommand(command)
      expect(toasts(), `press ${press}`).toEqual(['Left the bars of Sankeys where their Sankeys lay them (bars: 3, Sankeys: 1).'])
    }
    expect(doc()).toBe(was)
    expect(steps()).toBe(before)
  })

  it('arrange the other selected shapes of a selection that holds a bar of a Sankey, and say that the bar stayed', () => {
    const budget = householdBudget()
    const layerId = budget.layers[0].id
    budget.nodes.jar = createNode({ id: 'jar', layerId, x: 3_000, z: 0, label: 'jar' })
    budget.nodes.purse = createNode({ id: 'purse', layerId, x: 3_060, z: 300, label: 'purse' })
    budget.edges.fill = createEdge({ id: 'fill', source: 'jar', target: 'purse' })
    resetApp(budget)
    const was = doc()
    const before = steps()
    const needs = Object.values(was.nodes).find(({ label }) => label === 'Needs')
    select(['jar', 'purse', needs?.id ?? ''])
    runCommand(RIGHT)
    expect(toasts()).toEqual([arrangedToast(2, 1, 'right', undo), 'Left the bars of Sankeys where their Sankeys lay them (bars: 1, Sankeys: 1).'])
    expect(steps()).toBe(before + 1)
    expect(Object.keys(was.nodes).filter((id) => doc().nodes[id] !== was.nodes[id]).sort()).toEqual(['jar', 'purse'])
  })

  it('refuse where a shape that stays stands in the way, and name a way out that works', () => {
    useDoc.getState().apply((d) => {
      d.nodes.c.position = { x: 40, z: 380 }
    })
    // Where the arrangement puts c: a shape that stays is set down exactly there.
    runCommand(RIGHT)
    const there = { ...position('c')! }
    useDoc.getState().undo()
    useDoc.getState().apply((d) => {
      d.nodes.wall = createNode({ id: 'wall', layerId: 'base', x: there.x, z: there.z, label: 'Wall' })
      d.nodes.wall.locked = true
    })
    const was = structuredClone(doc())
    const before = steps()
    useUI.setState({ toasts: [] })
    expect(runCommand(RIGHT)).toBe(true)
    expect(toasts()).toEqual(['1 shape that stays where it is stands in the way. Unlock it, or arrange a selection.'])
    expect(toasts()).toEqual([inTheWay(1, 'lock')])
    expect([steps(), doc()]).toEqual([before, was])
  })

  it.each(['factory', 'basic'] as const)('in %s the way out that refusal names works with "Select all": the shapes that can move are arranged as a selection, and the camera stays', (appMode) => {
    useUI.setState({ appMode })
    useDoc.getState().apply((d) => {
      d.nodes.c.position = { x: 40, z: 380 }
    })
    runCommand(RIGHT)
    const there = { ...position('c')! }
    useDoc.getState().undo()
    useDoc.getState().apply((d) => {
      d.nodes.wall = createNode({ id: 'wall', layerId: 'base', x: there.x, z: there.z, label: 'Wall' })
      d.nodes.wall.locked = true
    })
    const was = structuredClone(doc())
    const before = steps()
    useUI.setState({ toasts: [] })
    runCommand(RIGHT)
    expect(toasts()).toEqual([inTheWay(1, 'lock')])

    // The way out, taken the shortest way: every shape that can move, and the connectors with them.
    runCommand('select.all')
    const all = structuredClone(ui().selection)
    expect(all.nodeIds).toEqual(['a', 'b', 'c', 'm'])
    useUI.setState({ toasts: [] })
    camera.calls.length = 0
    expect(runCommand(RIGHT)).toBe(true)
    const moved = Object.keys(was.nodes).filter((id) => position(id)!.x !== was.nodes[id].position.x || position(id)!.z !== was.nodes[id].position.z)
    expect(moved.length).toBeGreaterThan(1)
    expect(toasts()[0]).toBe(arrangedToast(moved.length, new Set(moved.map((id) => was.nodes[id].layerId)).size, 'right', undo))
    expect(toasts().join(' ')).not.toContain('stands in the way')
    expect(steps()).toBe(before + 1)
    // Arranged among themselves, clear of the shape that stays, which is where it was.
    expect(doc().nodes.wall).toEqual(was.nodes.wall)
    const now = doc()
    expect(checkContent(now, now, null).filter((finding) => finding.kind === 'overlap' || finding.kind === 'stacked')).toEqual([])
    expect(position('b')!.x).toBeGreaterThan(position('a')!.x)
    expect(position('c')!.x).toBeGreaterThan(position('b')!.x)
    // As for any selection the camera stays, and the selection is what it was.
    expect(camera.calls.filter(([name]) => name === 'fit')).toEqual([])
    expect(ui().selection).toEqual(all)
    useDoc.getState().undo()
    expect(doc()).toEqual(was)
  })

  it('leave a zone that holds a locked shape where it is with all that is in it, and count them; a locked zone likewise', () => {
    const build = () => {
      const one = createDocument('A zone with a locked shape')
      const layer = one.layers[0].id
      one.nodes.zone = createNode({ id: 'zone', layerId: layer, kind: 'zone', x: 0, z: 0, label: 'Zone', size: { width: 700, depth: 400 } })
      one.nodes.a = createNode({ id: 'a', layerId: layer, x: -200, z: 60, label: 'a' })
      one.nodes.b = createNode({ id: 'b', layerId: layer, x: 200, z: -60, label: 'b' })
      one.nodes.c = createNode({ id: 'c', layerId: layer, x: 2000, z: 300, label: 'c' })
      one.nodes.d = createNode({ id: 'd', layerId: layer, x: 2400, z: -200, label: 'd' })
      one.edges.ab = createEdge({ id: 'ab', source: 'a', target: 'b' })
      one.edges.cd = createEdge({ id: 'cd', source: 'c', target: 'd' })
      return one
    }
    for (const locked of ['a', 'zone']) {
      const one = build()
      one.nodes[locked].locked = true
      resetApp(one)
      const was = structuredClone(doc())
      const before = steps()
      expect(runCommand(RIGHT)).toBe(true)
      expect(toasts(), locked).toEqual([arrangedToast(2, 1, 'right', undo), '3 shapes stayed where they were: 1 is locked or not on the stage, and a zone stays whole.'])
      expect(toasts()[1], locked).toBe(arrangedFacts({ handMade: 0, through: 0, stayed: 1, held: 2 }))
      for (const id of ['zone', 'a', 'b']) expect(doc().nodes[id], `${locked}: ${id}`).toEqual(was.nodes[id])
      expect(position('d')!.x, locked).toBeGreaterThan(position('c')!.x)
      expect(steps(), locked).toBe(before + 1)
      useDoc.getState().undo()
      expect(doc(), locked).toEqual(was)
    }
  })

  it('while "Show only" is on, say that the connectors which now run through a shape are not on the stage', () => {
    resetApp(lineThroughTheRoom())
    ui().showOnly(['flour', 'dough'])
    const was = structuredClone(doc())
    useUI.setState({ toasts: [] })
    expect(runCommand(RIGHT)).toBe(true)
    expect(toasts()).toEqual([arrangedShownToast(2, 'right', undo), '1 connector that is not on the stage now runs through a shape.'])
    expect(toasts()[1]).toBe(arrangedFacts({ handMade: 0, through: 1, throughOffStage: 1, stayed: 0 }))
    // It is the line between the two shapes off the stage, and it was not written.
    expect(edge('pq')).toEqual(was.edges.pq)
    const through = checkContent(doc(), doc(), null)
      .filter((finding) => finding.kind === 'through')
      .flatMap((finding) => finding.connectors)
    expect(through).toEqual(['pq'])
    ui().showOnly(null)
  })

  it('while "Show only" is on arrange what is shown as a selection is: clear of what is off the stage, which neither moves nor refuses', () => {
    useDoc.getState().apply((d) => {
      d.nodes.c.position = { x: 40, z: 380 }
    })
    // A shape exactly where the arrangement of everything puts c, then taken off the stage.
    runCommand(RIGHT)
    const there = { ...position('c')! }
    useDoc.getState().undo()
    useDoc.getState().apply((d) => {
      d.nodes.wall = createNode({ id: 'wall', layerId: 'base', x: there.x, z: there.z, label: 'Wall' })
    })
    ui().showOnly(['a', 'b', 'c', 'm'])
    const was = structuredClone(doc())
    const before = steps()
    useUI.setState({ toasts: [] })
    camera.calls.length = 0
    expect(runCommand(RIGHT)).toBe(true)
    expect(toasts()[0]).toBe(`Arranged the 4 shapes that are shown, left to right. ${undo} puts everything back.`)
    expect(toasts()[0]).toBe(arrangedShownToast(4, 'right', undo))
    expect(steps()).toBe(before + 1)
    // The shape that is off the stage is where it was, and nothing was set down on it.
    expect(doc().nodes.wall).toEqual(was.nodes.wall)
    const now = doc()
    const stacked = checkContent(now, now, null).filter((finding) => finding.kind === 'overlap' || finding.kind === 'stacked')
    expect(stacked).toEqual([])
    expect(position('b')!.x).toBeGreaterThan(position('a')!.x)
    expect(position('c')!.x).toBeGreaterThan(position('b')!.x)
    // As for a selection, the camera stays; the selection is still empty and "Show only" still on.
    expect(camera.calls.filter(([name]) => name === 'fit')).toEqual([])
    expect(ui().selection).toEqual({ nodeIds: [], edgeIds: [] })
    expect(ui().shownNodeIds).toEqual(['a', 'b', 'c', 'm'])
    useDoc.getState().undo()
    expect(doc()).toEqual(was)
  })

  it('arrange a selection among themselves: only those shapes move, and the camera stays', () => {
    useDoc.getState().apply((d) => {
      d.nodes.b.position = { x: 240, z: 200 }
    })
    const was = structuredClone(doc())
    select(['a', 'b'])
    expect(runCommand(DOWN)).toBe(true)
    for (const id of ['c', 'm']) expect(position(id)).toEqual(was.nodes[id].position)
    // Top to bottom: b stands under a.
    expect(position('b')!.z).toBeGreaterThan(position('a')!.z)
    expect(position('b')!.x).toBe(position('a')!.x)
    expect(camera.calls.filter(([name]) => name === 'fit')).toEqual([])
    expect(ui().selection).toEqual({ nodeIds: ['a', 'b'], edgeIds: [] })
    useDoc.getState().undo()
    expect(doc()).toEqual(was)
  })

  it('name a connector that runs through a shape since the press where it is one of shapes that stayed too', () => {
    resetApp(lineThroughTheRoom())
    select(['flour', 'dough'])
    expect(runCommand(RIGHT)).toBe(true)
    // The two were set down on the line of a hand-made connector between shapes that did not move.
    expect(checkContent(doc(), doc(), null).filter(({ kind }) => kind === 'through').flatMap(({ connectors }) => connectors)).toEqual(['pq'])
    expect(toasts()).toEqual([arrangedToast(2, 1, 'right', undo), '“p” to “q” now runs through “flour”. Tidy with nothing selected to lead it round.'])
  })

  it('name the connector that runs through a shape since the press and the shape; a tidy of the selection says that it looked at no other, and one with nothing selected leads it round', () => {
    resetApp(layeredSystem())
    const ids = ['API gateway', 'Shopping assistant', 'Language model'].map((name) => Object.values(doc().nodes).find(({ label }) => label.replace(/\s+/g, ' ') === name)?.id ?? '')
    select(ids)
    runCommand(DOWN)
    expect(toasts()[1]).toBe('“Order events” to “Event archive” now runs through “Language model”. Tidy with nothing selected to lead it round. 2 crossings now, none before.')
    useUI.setState({ toasts: [] })
    runCommand(TIDY)
    expect(toasts()).toEqual([TIDY_ALREADY_SELECTED])
    select([])
    runCommand(TIDY)
    expect([...connectorsThrough(doc())]).toEqual([])
  })

  it('a selection that finds no place with room round it: the second message names the two shapes that stand closest, and a second press says so again', () => {
    const drawing = corridor(100, true)
    resetApp(drawing)
    select(['flour', 'dough'])
    expect(runCommand(RIGHT)).toBe(true)
    const said = closeBy('“flour”', '“north”', 10)
    expect(toasts()).toEqual([arrangedToast(2, 1, 'right', undo), said])
    const before = steps()
    runCommand(RIGHT)
    expect(toasts()).toEqual(expect.arrayContaining([ARRANGE_ALREADY, said]))
    expect(steps()).toBe(before)
  })

  it('says both numbers where the connectors of the drawing cross more often than before', () => {
    // In the layered example every place near by costs a crossing.
    const drawing = layeredSystem()
    resetApp(drawing)
    select(['n_api_gateway', 'n_catalog', 'n_orders', 'n_model'])
    runCommand(RIGHT)
    expect(countCrossings(doc())).toBeGreaterThan(countCrossings(drawing))
    expect(toasts()[1]).toContain(crossingsNow(countCrossings(doc()), countCrossings(drawing)))
  })

  it('a selection whose search for room ends at its bound of work: one message says what to do, no shape moves and Undo gets no step', () => {
    const { drawing, wide } = wideOverSmall(900)
    resetApp(drawing)
    const was = structuredClone(doc())
    const before = steps()
    select(wide)
    expect(runCommand(RIGHT)).toBe(true)
    expect(toasts()).toEqual([tooLong(900)])
    expect([steps(), doc()]).toEqual([before, was])
  })

  describe('an arrangement that a drawing file cannot hold', () => {
    const RIGHT_BOTH = [RIGHT, 'arrange.layer.right']
    const DOWN_BOTH = [DOWN, 'arrange.layer.down']
    /** Each press says the one message; the document, the steps of Undo and the view are those of before the press. */
    function leftAsItIs(commands: readonly string[], drawing: () => ArchDocument, said: string, first: () => void = () => {}): void {
      for (const command of commands) {
        const lens = resetApp(drawing())
        ui().showOnly(null)
        first()
        const was = structuredClone(doc())
        const before = steps()
        expect(runCommand(command)).toBe(true)
        expect([command, toasts()]).toEqual([command, [said]])
        expect([steps(), doc()]).toEqual([before, was])
        expect(lens.calls.filter(([name]) => name === 'fit')).toEqual([])
      }
    }
    const ids = (drawing: () => ArchDocument): string[] => Object.keys(drawing().nodes)

    it('long shapes on one spot, each way, the shapes and this layer: one message says what to do, no shape moves and Undo gets no step', () => {
      leftAsItIs(RIGHT_BOTH, () => deepOnOneSpot('depth'), pastTheDrawing(4, 0, true))
      leftAsItIs(DOWN_BOTH, () => deepOnOneSpot('width'), pastTheDrawing(4, 0, true))
    })

    it('a zone of two large shapes, each way, the shapes and this layer: one message says what to do, no shape moves and Undo gets no step', () => {
      leftAsItIs([...RIGHT_BOTH, ...DOWN_BOTH], zoneOfTwoLarge, pastTheDrawing(0, 1, false))
    })

    it('shapes on one spot at the edge of the drawing: one message says what to do, no shape moves and Undo gets no step', () => {
      leftAsItIs(RIGHT_BOTH, atTheEdge, pastTheDrawing(2, 0, false))
    })

    it('a selection of every shape, a selection of some and what "Show only" shows: the same message, no shape moves and Undo gets no step', () => {
      leftAsItIs([RIGHT], deepOnOneSpot, pastTheDrawing(4, 0, true), () => select(ids(deepOnOneSpot)))
      leftAsItIs(RIGHT_BOTH, deepOnOneSpot, pastTheDrawing(4, 0, true), () => ui().showOnly(ids(deepOnOneSpot)))
      leftAsItIs([RIGHT], atTheEdge, pastTheDrawing(1, 0, false), () => select(['s0', 's1']))
      leftAsItIs(RIGHT_BOTH, atTheEdge, pastTheDrawing(2, 0, false), () => ui().showOnly(ids(atTheEdge)))
    })

    it('zones 101 deep inside one another, each way, the shapes and this layer: one message names two ways out, nothing is written and nothing is logged', () => {
      const logged = vi.spyOn(console, 'error').mockImplementation(() => {})
      leftAsItIs([...RIGHT_BOTH, ...DOWN_BOTH], () => nested(101), ARRANGE_ZONES_TOO_DEEP)
      expect(logged).not.toHaveBeenCalled()
      logged.mockRestore()
      expect(ARRANGE_ZONES_TOO_DEEP).not.toContain('failed')
    })

    it('zones too deep: a selection is arranged, and so is everything once a zone is taken out; zones 100 deep are arranged as they are', () => {
      resetApp(nested(101))
      select(['s0', 's1', 's2'])
      expect(runCommand(RIGHT)).toBe(true)
      // The three are set in a row; the middle one stands where it stood.
      expect(toasts()).toEqual([arrangedToast(2, 1, 'right', undo)])

      resetApp(nested(101))
      useDoc.getState().apply((draft) => {
        draft.nodes.z100.position = { x: 300_000, z: 0 }
      })
      expect(runCommand(RIGHT)).toBe(true)
      expect(toasts()[0]).toBe(arrangedToast(104, 1, 'right', undo))

      resetApp(nested(100))
      expect(runCommand(RIGHT)).toBe(true)
      expect(toasts()[0]).toBe(arrangedToast(103, 1, 'right', undo))
    })

    it('is carried out once the way out that the message names is taken: no shape outside the drawing, none across the edge of its zone', () => {
      /** The drawing changed as the message says, then "Arrange the shapes left to right". */
      const after = (drawing: ArchDocument, change: (nodes: ArchDocument['nodes']) => void): string[] => {
        resetApp(drawing)
        useDoc.getState().apply((draft) => {
          change(draft.nodes)
        })
        expect(runCommand(RIGHT)).toBe(true)
        expect([furthest(doc()) <= WORLD, acrossAnEdge(doc())]).toEqual([true, []])
        return toasts()
      }
      // The largest shapes made smaller.
      expect(after(deepOnOneSpot(), (nodes) => Object.values(nodes).forEach((node) => (node.size.depth = 1000)))).toEqual([arrangedToast(24, 1, 'right', undo)])
      // Far shapes moved nearer the middle.
      expect(after(atTheEdge(), (nodes) => Object.values(nodes).forEach((node) => (node.position.x = 0)))).toEqual([arrangedToast(4, 1, 'right', undo)])
      // The shapes of the zone made smaller.
      expect(after(zoneOfTwoLarge(), (nodes) => ['s0', 's1'].forEach((id) => (nodes[id].size = { ...nodes[id].size, width: 20_000, depth: 20_000 })))).toEqual([arrangedToast(3, 1, 'right', undo)])
      expect(Math.max(doc().nodes.zone.size.width, doc().nodes.zone.size.depth)).toBeLessThanOrEqual(EXTENT)
      // One shape taken out of the zone.
      expect(after(zoneOfTwoLarge(), (nodes) => (nodes.s1.position = { x: 300_000, z: 0 }))).toEqual([arrangedToast(3, 1, 'right', undo)])
      expect(Math.max(doc().nodes.zone.size.width, doc().nodes.zone.size.depth)).toBeLessThanOrEqual(EXTENT)
    })
  })

  it.each(['factory', 'basic'] as const)('in %s a selection of every shape that can move is arranged as everything is: zones carried, the view fitted', (appMode) => {
    const two = createDocument('Two sides of a zone')
    const layer = two.layers[0].id
    two.nodes.zone = createNode({ id: 'zone', layerId: layer, kind: 'zone', x: 0, z: 0, label: 'Zone', size: { width: 1000, depth: 200 } })
    two.nodes.a = createNode({ id: 'a', layerId: layer, x: -400, z: 0, label: 'a' })
    two.nodes.b = createNode({ id: 'b', layerId: layer, x: 4000, z: 0, label: 'b' })
    two.nodes.far = createNode({ id: 'far', layerId: layer, x: 8000, z: 0, label: 'far' })
    two.edges.ab = createEdge({ id: 'ab', source: 'a', target: 'b' })
    const lens = resetApp(two)
    useUI.setState({ appMode })
    const was = structuredClone(doc())
    const before = steps()

    // A part of the drawing, two shapes too far apart for a zone to keep the one, is a selection: refused, with the way out for a part.
    select(['a', 'b'])
    expect(runCommand(RIGHT)).toBe(true)
    expect(toasts()).toEqual([noRoom({ shapes: 2, apart: true })])
    expect([steps(), doc()]).toEqual([before, was])

    // What the press does with nothing selected.
    select([])
    useUI.setState({ toasts: [] })
    expect(runCommand(RIGHT)).toBe(true)
    const everything = structuredClone(doc())
    const said = [...toasts()]
    expect(said[0]).toBe(arrangedToast(4, 1, 'right', undo))
    // The zone went with the shape in it.
    expect(everything.nodes.zone).not.toEqual(was.nodes.zone)
    useDoc.getState().undo()
    expect(doc()).toEqual(was)

    // Everything, as "Select all" leaves it (the zone and the connector too): somebody who did that means the drawing.
    runCommand('select.all')
    const all = structuredClone(ui().selection)
    expect(all).toEqual({ nodeIds: ['zone', 'a', 'b', 'far'], edgeIds: ['ab'] })
    useUI.setState({ toasts: [] })
    lens.calls.length = 0
    expect(runCommand(RIGHT)).toBe(true)
    expect(doc()).toEqual(everything)
    expect(toasts()).toEqual(said)
    expect(lens.calls).toContainEqual(['fit', 'all'])
    expect(ui().selection).toEqual(all)
    expect(steps()).toBe(before + 1)
    useDoc.getState().undo()
    expect(doc()).toEqual(was)

    // While "Show only" is on it is a selection still (nothing off the stage may move): refused as a part is.
    ui().showOnly(['zone', 'a', 'b', 'far'])
    useUI.setState({ toasts: [] })
    lens.calls.length = 0
    expect(runCommand(RIGHT)).toBe(true)
    expect(toasts()).toEqual([noRoom({ shapes: 3, apart: true })])
    expect(doc()).toEqual(was)
    expect(lens.calls.filter(([name]) => name === 'fit')).toEqual([])
    ui().showOnly(null)
  })

  it('the reference with everything selected is arranged as with nothing selected, not sent to its eight zones one at a time', () => {
    const lens = resetApp(agentPlatform())
    const was = structuredClone(doc())
    expect(runCommand(RIGHT)).toBe(true)
    const everything = structuredClone(doc())
    const said = [...toasts()]
    useDoc.getState().undo()
    expect(doc()).toEqual(was)

    runCommand('select.all')
    expect(ui().selection.nodeIds.length).toBe(Object.keys(was.nodes).length)
    useUI.setState({ toasts: [] })
    lens.calls.length = 0
    expect(runCommand(RIGHT)).toBe(true)
    expect(toasts()).toEqual(said)
    expect(toasts()[0]).toMatch(/^Arranged \d+ shapes on \d+ layers, left to right\. /)
    expect(doc()).toEqual(everything)
    expect(lens.calls).toContainEqual(['fit', 'all'])
    useDoc.getState().undo()
    expect(doc()).toEqual(was)
  })
})

describe('the commands "Arrange this layer"', () => {
  const RIGHT = 'arrange.layer.right'
  const DOWN = 'arrange.layer.down'
  const OTHERS = ['a', 'b', 'c']
  const places = (ids: readonly string[]) => ids.map((id) => ({ ...position(id)! }))

  /**
   * The sample with a second and a third shape on "Mid", out of line with the layer under them: Cache takes
   * from Client, hands on to Queue, and Queue hands on to Store on the layer below and to Worker.
   */
  function midInHand(): void {
    useDoc.getState().apply((d) => {
      d.nodes.n = createNode({ id: 'n', layerId: 'mid', x: -400, z: 500, label: 'Queue' })
      d.nodes.w = createNode({ id: 'w', layerId: 'mid', x: 700, z: -300, label: 'Worker' })
      d.edges.am = createEdge({ id: 'am', source: 'a', target: 'm' })
      d.edges.mn = createEdge({ id: 'mn', source: 'm', target: 'n', waypoints: [{ x: -200, z: 250 }] })
      d.edges.nc = createEdge({ id: 'nc', source: 'n', target: 'c', waypoints: [{ x: 100, z: 300 }] })
      d.edges.nw = createEdge({ id: 'nw', source: 'n', target: 'w' })
    })
    ui().setActiveLayer('mid')
  }

  it('are in Arrange with no chord and a hint of their own; the two that arrange everything say theirs', () => {
    expect(getCommand(RIGHT)).toMatchObject({ title: 'Arrange this layer left to right', group: 'Arrange' })
    expect(getCommand(DOWN)).toMatchObject({ title: 'Arrange this layer top to bottom', group: 'Arrange' })
    for (const id of [RIGHT, DOWN]) {
      expect(getCommand(id)!.keys ?? [], id).toEqual([])
      expect(commandMeta(id)?.hint, id).toBe(ARRANGE_LAYER_HINT)
    }
    for (const id of ['arrange.shapes.right', 'arrange.shapes.down']) expect(commandMeta(id)?.hint, id).toBe(ARRANGE_HINT)
    expect(chordConflicts().filter((clash) => /arrange\.layer/.test(JSON.stringify(clash)))).toEqual([])
  })

  it('are found by the words that find the arrangement of everything, behind the three that lead', () => {
    const found = (query: string): string[] =>
      paletteRows(allCommands(), query)
        .filter((row): row is PaletteItem => row.type === 'command')
        .map((row) => row.command.id)
    for (const query of ['auto arrange', 'layout', 'untangle', 'clean up', 'reroute', 'organise']) {
      expect(found(query), query).toEqual(expect.arrayContaining([RIGHT, DOWN]))
      expect(found(query).slice(0, 3), query).not.toEqual(expect.arrayContaining([RIGHT]))
    }
  })

  it('are greyed with a reason of their own: a layer with no shape, and a layer none of whose shapes can move', () => {
    expect(enabled(RIGHT)).toBe(true)
    // One shape is enough, and what is selected does not matter.
    ui().setActiveLayer('mid')
    expect(enabled(RIGHT)).toBe(true)
    select(['a'])
    expect([enabled(RIGHT), enabled(DOWN)]).toEqual([true, true])
    select([], ['ab'])
    expect(enabled(RIGHT)).toBe(true)
    select([])
    ui().setActiveLayer('top')
    for (const id of [RIGHT, DOWN]) {
      expect(enabled(id), id).toBe(false)
      expect(commandUnavailable(id), id).toBe(ARRANGE_LAYER_NO_SHAPES)
    }
    const before = steps()
    runCommand(RIGHT)
    expect([steps(), toasts()]).toEqual([before, []])
    ui().setActiveLayer('base')
    for (const held of ['locked', 'hidden', 'every shape locked'] as const) {
      useDoc.getState().apply((d) => {
        d.layers[0].locked = held === 'locked'
        d.layers[0].visible = held !== 'hidden'
        for (const id of OTHERS) d.nodes[id].locked = held === 'every shape locked'
      })
      expect(enabled(DOWN), held).toBe(false)
      expect(commandUnavailable(DOWN), held).toBe(ARRANGE_LAYER_NONE_FREE)
    }
  })

  it.each([
    ['factory', '2d'],
    ['factory', '3d'],
    ['basic', '2d'],
    ['basic', '3d'],
  ] as const)('in %s, %s: arrange the layer in hand and no other in one undo step, whatever is selected, name the layer and, with no stage to measure, leave the camera', (appMode, viewMode) => {
    useUI.setState({ appMode, viewMode })
    midInHand()
    select(['a', 'b'], ['bc'])
    const was = structuredClone(doc())
    const before = steps()
    const others = places(OTHERS)
    expect(runCommand(RIGHT)).toBe(true)
    expect(steps()).toBe(before + 1)
    expect(places(OTHERS)).toEqual(others)
    const moved = ['m', 'n', 'w'].filter((id) => position(id)!.x !== was.nodes[id].position.x || position(id)!.z !== was.nodes[id].position.z)
    expect(moved.length).toBeGreaterThan(0)
    // Left to right, along the connectors of the layer.
    expect(position('n')!.x).toBeGreaterThan(position('m')!.x)
    expect(position('w')!.x).toBeGreaterThan(position('n')!.x)
    // The connectors of the moved shapes are routed anew, those that leave the layer too; the others are as they were.
    expect([edge('mn').waypoints, edge('nc').waypoints]).toEqual([undefined, undefined])
    expect([edge('ab'), edge('bc')]).toEqual([was.edges.ab, was.edges.bc])
    expect(toasts()[0]).toBe(`Arranged ${moved.length} shapes on Mid, left to right. ${undo} puts everything back.`)
    expect(toasts()[0]).toBe(arrangedLayerToast(moved.length, 'Mid', 'right', undo))
    expect(toasts()[1]).toBe('2 hand-made routes went with the old arrangement.')
    expect(camera.calls.filter(([name]) => name === 'fit')).toEqual([])
    expect(ui().selection).toEqual({ nodeIds: ['a', 'b'], edgeIds: ['bc'] })
    expect(ui().activeLayerId).toBe('mid')

    // One Undo puts every shape and every connector back; one Redo lays them again.
    const arranged = structuredClone(doc())
    useDoc.getState().undo()
    expect(doc()).toEqual(was)
    useDoc.getState().redo()
    expect(doc()).toEqual(arranged)

    // A second press says that the shapes are arranged already and writes nothing.
    const again = steps()
    useUI.setState({ toasts: [] })
    runCommand(RIGHT)
    expect(steps()).toBe(again)
    expect(toasts()).toEqual([ARRANGE_ALREADY])

    // Top to bottom is a step of its own.
    runCommand(DOWN)
    expect(steps()).toBe(again + 1)
    expect(places(OTHERS)).toEqual(others)
    expect(position('n')!.z).toBeGreaterThan(position('m')!.z)
    expect(toasts()).toContain(arrangedLayerToast(Object.keys(was.nodes).filter((id) => was.nodes[id].layerId === 'mid').length, 'Mid', 'down', undo))
  })

  /**
   * A stage that looks straight down at one pixel a unit, with nothing floating over it: exactly as wide and as
   * deep as the box round these shapes where they stand now.
   */
  function stageRound(ids: readonly string[]): StageSeen {
    const corners = ids.flatMap((id) => footprintCorners(doc().nodes[id]))
    const left = Math.min(...corners.map((corner) => corner.x))
    const top = Math.min(...corners.map((corner) => corner.z))
    const width = Math.max(...corners.map((corner) => corner.x)) - left
    const height = Math.max(...corners.map((corner) => corner.z)) - top
    return { width, height, free: null, corners: [], draws: (point) => ({ x: point.x - left, y: point.z - top }) }
  }
  const fits = () => camera.calls.filter(([name]) => name === 'fit')

  it.each([
    ['factory', '2d'],
    ['factory', '3d'],
    ['basic', '2d'],
    ['basic', '3d'],
  ] as const)(
    'in %s, %s: where every shape of the layer stands whole in view after the press the camera stays; where one does not, by one unit, the view goes where "Zoom to fit" takes it, once, and Undo leaves it there',
    (appMode, viewMode) => {
      useUI.setState({ appMode, viewMode })
      midInHand()
      const was = structuredClone(doc())
      // Where the press puts the shapes: pressed once with no stage to measure, and taken back.
      runCommand(RIGHT)
      const stage = stageRound(['m', 'n', 'w'])
      const arranged = structuredClone(doc())
      useDoc.getState().undo()
      expect(fits()).toEqual([])

      // The stage holds the layer as the press leaves it, to its very edge: nothing is asked of the camera.
      looked.at = stage
      runCommand(RIGHT)
      expect(doc()).toEqual(arranged)
      expect(fits()).toEqual([])
      useDoc.getState().undo()

      // The same stage, one unit narrower: one shape of the layer is cut at its edge, and the view is fitted once.
      looked.at = { ...stage, width: stage.width - 1 }
      useUI.setState({ toasts: [] })
      runCommand(RIGHT)
      expect(doc()).toEqual(arranged)
      expect(fits()).toEqual([['fit', 'all']])
      // The message is the one of every press: no word about the view.
      const moved = ['m', 'n', 'w'].filter((id) => position(id)!.x !== was.nodes[id].position.x || position(id)!.z !== was.nodes[id].position.z)
      expect(toasts()).toEqual([arrangedLayerToast(moved.length, 'Mid', 'right', undo), '2 hand-made routes went with the old arrangement.'])

      // A second press moves nothing and asks nothing, though the stage still cuts that shape.
      runCommand(RIGHT)
      expect(fits()).toEqual([['fit', 'all']])
      // Undo puts the shapes back and Redo lays them again: neither asks the camera anything.
      useDoc.getState().undo()
      expect(doc()).toEqual(was)
      useDoc.getState().redo()
      expect(doc()).toEqual(arranged)
      expect(fits()).toEqual([['fit', 'all']])
    },
  )

  it('a shape of the layer that is off the stage is not asked about: with "Show only" on, the shapes shown are held in view and the camera stays', () => {
    midInHand()
    ui().showOnly(['a', 'm', 'n'])
    runCommand(RIGHT)
    // The stage holds the two shapes shown; Worker, which is not on the stage, stands outside it.
    looked.at = stageRound(['m', 'n'])
    expect(landedInView(doc(), ['w'], looked.at)).toBe(false)
    useDoc.getState().undo()
    runCommand(RIGHT)
    expect(landedInView(doc(), ['m', 'n'], looked.at)).toBe(true)
    expect(fits()).toEqual([])
  })

  it('the selected shapes stay in sight: where one of them ends out of view the camera makes its least move to them, once and with no word; where all are in view it stays', () => {
    useDoc.getState().apply((d) => {
      d.nodes.b.position = { x: 240, z: 200 }
    })
    // A stage that shows Store and neither of the two shapes that are arranged.
    looked.at = stageRound(['c'])
    select(['a', 'b'])
    expect(runCommand('arrange.shapes.down')).toBe(true)
    expect(position('b')!.x).toBe(position('a')!.x)
    expect(fits()).toEqual([['fit', ['a', 'b'], { least: true }]])
    expect(toasts().join(' ')).not.toMatch(/view|window/)
    // The stage holds both as the press leaves them.
    looked.at = stageRound(['a', 'b'])
    useDoc.getState().undo()
    expect(runCommand('arrange.shapes.down')).toBe(true)
    expect(fits()).toHaveLength(1)
  })

  it('the selected shapes are arranged with the camera left alone while a run holds the view', () => {
    looked.at = stageRound(['c'])
    useUI.setState({ appMode: 'factory' })
    useRun.setState({ cameraHeld: true })
    select(['a', 'b'])
    expect(runCommand('arrange.shapes.down')).toBe(true)
    expect(landedInView(doc(), ['a', 'b'], looked.at)).toBe(false)
    expect(fits()).toEqual([])
    useRun.setState({ cameraHeld: false })
  })

  it('a layer with no name is said as "this layer", and a long name is cut as elsewhere', () => {
    midInHand()
    useDoc.getState().apply((d) => {
      d.layers[1].name = '  '
    })
    runCommand(RIGHT)
    expect(toasts()[0]).toMatch(/^Arranged \d shapes on this layer, left to right\. /)
    useDoc.getState().undo()
    useDoc.getState().apply((d) => {
      d.layers[1].name = 'Services that answer the requests of people and of agents'
    })
    useUI.setState({ toasts: [] })
    runCommand(RIGHT)
    expect(toasts()[0]).toMatch(/^Arranged \d shapes on Services that answer the requests of [^,]*…, left to right\. /)
    expect(toasts()[0].length).toBeLessThanOrEqual(120)
  })

  it('a locked shape of the layer stays and is counted; a locked or hidden layer beside it is not', () => {
    midInHand()
    useDoc.getState().apply((d) => {
      d.nodes.w.locked = true
      d.layers[0].locked = true
    })
    const was = structuredClone(doc())
    runCommand(RIGHT)
    expect(doc().nodes.w).toEqual(was.nodes.w)
    expect(places(OTHERS)).toEqual(OTHERS.map((id) => was.nodes[id].position))
    expect(toasts()[1]).toBe(arrangedFacts({ handMade: 2, through: 0, stayed: 1 }))
    expect(toasts()[1]).toContain('1 shape that is locked or not on the stage stayed where it was.')
  })

  it('refuse where a shape of the layer that stays stands in the way, with the sentence of the arrangement of everything', () => {
    midInHand()
    runCommand(RIGHT)
    const there = { ...position('n')! }
    useDoc.getState().undo()
    useDoc.getState().apply((d) => {
      d.nodes.wall = createNode({ id: 'wall', layerId: 'mid', x: there.x, z: there.z, label: 'Wall' })
      d.nodes.wall.locked = true
    })
    const was = structuredClone(doc())
    const before = steps()
    useUI.setState({ toasts: [] })
    runCommand(RIGHT)
    expect(toasts()).toEqual([inTheWay(1, 'lock')])
    expect([steps(), doc()]).toEqual([before, was])
  })

  it('a zone of the layer is carried with what is in it, and a zone of another layer is neither moved nor fitted', () => {
    midInHand()
    useDoc.getState().apply((d) => {
      d.nodes.zone = createNode({ id: 'zone', layerId: 'mid', kind: 'zone', x: 150, z: -150, label: 'Zone', size: { width: 1400, depth: 700 } })
      d.nodes.wide = createNode({ id: 'wide', layerId: 'base', kind: 'zone', x: 240, z: 0, label: 'Wide', size: { width: 1600, depth: 900 } })
    })
    const was = structuredClone(doc())
    runCommand(DOWN)
    expect(doc().nodes.wide).toEqual(was.nodes.wide)
    expect(places(OTHERS)).toEqual(OTHERS.map((id) => was.nodes[id].position))
    const zone = doc().nodes.zone
    for (const id of ['m', 'w']) {
      expect(Math.abs(position(id)!.x - zone.position.x), id).toBeLessThan(zone.size.width / 2)
      expect(Math.abs(position(id)!.z - zone.position.z), id).toBeLessThan(zone.size.depth / 2)
    }
  })

  it('a group of the layer is still a group after the press', () => {
    midInHand()
    select(['m', 'n'])
    expect(runCommand(GROUP)).toBe(true)
    select([])
    expect(matesOf(doc(), 'm').sort()).toEqual(['m', 'n'])
    runCommand(RIGHT)
    expect(matesOf(doc(), 'm').sort()).toEqual(['m', 'n'])
    expect(matesOf(doc(), 'w')).toEqual([])
  })

  it('while "Show only" is on arrange the shapes of the layer that are shown, among themselves, and say so', () => {
    midInHand()
    ui().showOnly(['a', 'm', 'n'])
    const was = structuredClone(doc())
    const before = steps()
    useUI.setState({ toasts: [] })
    expect(runCommand(RIGHT)).toBe(true)
    expect(steps()).toBe(before + 1)
    expect(toasts()[0]).toBe(`Arranged the 2 shapes shown on Mid, left to right. ${undo} puts everything back.`)
    // What is off the stage stayed, on the layer in hand too; and so did the layer below.
    expect(doc().nodes.w).toEqual(was.nodes.w)
    expect(places(OTHERS)).toEqual(OTHERS.map((id) => was.nodes[id].position))
    expect(position('n')!.x).toBeGreaterThan(position('m')!.x)
    expect(ui().shownNodeIds).toEqual(['a', 'm', 'n'])
    useDoc.getState().undo()
    expect(doc()).toEqual(was)

    // One shown shape of the layer is not arranged alone: nothing is written.
    ui().showOnly(['a', 'm'])
    useUI.setState({ toasts: [] })
    runCommand(RIGHT)
    expect([steps(), toasts()]).toEqual([before, [ARRANGE_ALREADY]])
  })
})
