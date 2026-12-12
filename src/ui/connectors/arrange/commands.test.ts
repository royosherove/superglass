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
import { createDocument, createEdge, createNode } from '../../../model/defaults'
import { agentPlatform } from '../../../samples/factory/agentPlatform'
import { useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'
import { arrangedFacts, arrangedShownToast, arrangedToast, inTheWay, noRoom, ARRANGE_ALREADY, ARRANGE_NEEDS_TWO, leftConnectors, tidiedFacts, tidiedToast, TIDY_ALREADY, TIDY_HINT, TIDY_LOOPS_STAY, TIDY_UNAVAILABLE } from './sentences'

vi.mock('../../../export', async () => (await import('../../../commands/defs/standIns')).exportStandIn())
vi.mock('../../../persistence', async () => (await import('../../../commands/defs/standIns')).persistenceStandIn())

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
    // a above b; p and q far to either side, joined by a hand-made line with a bend point where each of the two will stand.
    const one = createDocument('A line where the block will stand')
    const layer = one.layers[0].id
    for (const [id, x, z] of [['a', 0, 0], ['b', 0, 300], ['p', -700, 160], ['q', 700, 160]] as const) one.nodes[id] = createNode({ id, layerId: layer, x, z, label: id })
    one.edges.ab = createEdge({ id: 'ab', source: 'a', target: 'b' })
    one.edges.pq = createEdge({ id: 'pq', source: 'p', target: 'q', waypoints: [{ x: -140, z: 160 }, { x: 140, z: 160 }] })
    resetApp(one)
    ui().showOnly(['a', 'b'])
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

  it('say how many connectors run through a shape since the press, those of shapes that stayed too', () => {
    resetApp(agentPlatform())
    const through = (): string[] =>
      checkContent(doc(), doc(), null)
        .filter((finding) => finding.kind === 'through')
        .flatMap((finding) => finding.connectors)
    const five = ['Post to conversation', 'Ask a person', 'LLM gateway', 'AWS Bedrock', 'Tool gateway'].map((label) => Object.values(doc().nodes).find((node) => node.label.replace(/\s+/g, ' ') === label)!.id)
    const had = through()
    select(five)
    expect(runCommand(RIGHT)).toBe(true)
    // The five were set down on the lines of hand-made connectors between shapes that did not move.
    const fresh = through().filter((id) => !had.includes(id))
    expect(fresh.length).toBeGreaterThan(0)
    expect(toasts()[0]).toBe(arrangedToast(5, 1, 'right', undo))
    expect(toasts()[1]).toContain(arrangedFacts({ handMade: 0, through: fresh.length, stayed: 0 }))
    expect(toasts()[1]).toMatch(/ now runs? through a shape\.$/)
  })

  it.each(['factory', 'basic'] as const)('in %s a selection of every shape that can move is arranged as everything is: zones carried, the view fitted', (appMode) => {
    const two = createDocument('Two sides of a zone')
    const layer = two.layers[0].id
    two.nodes.zone = createNode({ id: 'zone', layerId: layer, kind: 'zone', x: 0, z: 0, label: 'Zone', size: { width: 1000, depth: 200 } })
    two.nodes.a = createNode({ id: 'a', layerId: layer, x: -400, z: 0, label: 'a' })
    two.nodes.b = createNode({ id: 'b', layerId: layer, x: 640, z: 0, label: 'b' })
    two.nodes.far = createNode({ id: 'far', layerId: layer, x: 3000, z: 0, label: 'far' })
    two.edges.ab = createEdge({ id: 'ab', source: 'a', target: 'b' })
    const lens = resetApp(two)
    useUI.setState({ appMode })
    const was = structuredClone(doc())
    const before = steps()

    // A part of the drawing, of two zones, is a selection: refused, with the way out for a part.
    select(['a', 'b'])
    expect(runCommand(RIGHT)).toBe(true)
    expect(toasts()).toEqual([noRoom(2, true)])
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
    expect(toasts()).toEqual([noRoom(3, true)])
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
