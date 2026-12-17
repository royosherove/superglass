// @vitest-environment jsdom
import { PerspectiveCamera } from 'three'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { parseArtwork, registerShapeTheme, serializeArtwork } from '../../art'
import robot from '../../art/testing/robot.svg?raw'
import { KINDS } from '../../model/defaults'
import { holdsNoMore } from '../../model/held'
import { LIMITS } from '../../model/validate'
import { footprintBounds } from '../../model/geometry'
import { bridge } from '../../scene/bridge'
import { standInStage } from '../../scene/overlay/testing/fakeStage'
import { useDoc } from '../../store/docStore'
import { startShell } from '../../store/shellChoice'
import { whileTheStoreRefuses } from '../../store/testing/refuses'
import { useUI } from '../../store/uiStore'
import { loopsOf } from '../../ui/connectors/handling/loops'
import { saveCurrentView } from '../../ui/inspector/views'
import { flatStageSpeaksNow } from '../../ui/layerSign/speaks'
import { keyHint } from '../context'
import { HANDLE_HINT } from '../heightSays'
import { commandHint, commandUnavailable } from '../meta'
import { paletteRows } from '../palette/model'
import type { PaletteItem } from '../palette/model'
import { allCommands, installHotkeys, isEnabled, getCommand, runCommand } from '../registry'
import { heldConnectorLook, heldShapeStyle } from '../styleOps'
import { registerAllCommands } from './index'
import { doc, edge, node, position, press, resetApp, select, toasts, ui } from './testkit'

vi.mock('../../export', async () => (await import('./standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('./standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('./standIns')).interactionStandIn())

let uninstall = () => {}

beforeAll(() => {
  registerAllCommands()
  uninstall = installHotkeys(window)
})

afterAll(() => uninstall())

beforeEach(() => {
  resetApp()
})

const undo = () => useDoc.getState().undo()
const steps = () => useDoc.getState().past.length
const enabled = (id: string) => isEnabled(getCommand(id)!)
const checked = (id: string) => getCommand(id)!.checked?.()
const layerIds = () => doc().layers.map((l) => l.id)
const visible = () => Object.fromEntries(doc().layers.map((l) => [l.id, l.visible]))

describe('select', () => {
  it('selects everything that can be reached, and nothing', () => {
    press('Mod+A')
    expect(ui().selection.nodeIds.sort()).toEqual(['a', 'b', 'c', 'm'])
    expect(ui().selection.edgeIds.sort()).toEqual(['ab', 'bc'])
    press('Shift+Mod+A')
    expect(ui().selection).toEqual({ nodeIds: [], edgeIds: [] })
  })

  it('leaves out hidden and locked layers', () => {
    useDoc.getState().updateLayer('mid', { visible: false })
    runCommand('select.all')
    expect(ui().selection.nodeIds.sort()).toEqual(['a', 'b', 'c'])
    useDoc.getState().updateLayer('mid', { visible: true })
    useDoc.getState().updateLayer('base', { locked: true })
    runCommand('select.all')
    expect(ui().selection.nodeIds).toEqual(['m'])
  })

  it('leaves out layers that are out of focus', () => {
    ui().setFocusLayers(['base'])
    runCommand('select.all')
    expect(ui().selection.nodeIds.sort()).toEqual(['a', 'b', 'c'])
    expect(ui().selection.edgeIds.sort()).toEqual(['ab', 'bc'])
    ui().setFocusLayers(['mid', 'top'])
    runCommand('select.all')
    expect(ui().selection).toEqual({ nodeIds: ['m'], edgeIds: [] })
    ui().setFocusLayers(['base', 'mid'])
    runCommand('select.all')
    expect(ui().selection.nodeIds.sort()).toEqual(['a', 'b', 'c', 'm'])
  })

  it('leaves out layers the dive has turned into ghosts', () => {
    ui().setGhostLayers(['mid'])
    runCommand('select.all')
    expect(ui().selection.nodeIds.sort()).toEqual(['a', 'b', 'c'])
    ui().setGhostLayers(['base'])
    runCommand('select.all')
    expect(ui().selection).toEqual({ nodeIds: ['m'], edgeIds: [] })
  })

  it('Tab and Alt+arrow pass over inert layers', () => {
    ui().setGhostLayers(['mid'])
    const seen: string[] = []
    for (let i = 0; i < 4; i++) {
      press('Tab')
      seen.push(ui().selection.nodeIds[0])
    }
    expect(seen).toEqual(['a', 'b', 'c', 'a'])
    press('Shift+Tab')
    expect(ui().selection.nodeIds).toEqual(['c'])
    ui().setGhostLayers([])
    // Out of focus: the row on the base layer is not there to walk along.
    ui().setFocusLayers(['mid'])
    select(['m'])
    press('Alt+ArrowRight')
    expect(ui().selection.nodeIds).toEqual(['m'])
    press('Tab')
    expect(ui().selection.nodeIds).toEqual(['m'])
    ui().setFocusLayers([])
    press('Alt+ArrowRight')
    expect(ui().selection.nodeIds).toEqual(['b'])
  })

  it('finds only the connectors and look-alikes that can be reached', () => {
    useDoc.getState().addEdge({ id: 'am', source: 'a', target: 'm' })
    ui().setFocusLayers(['mid'])
    select(['m'])
    runCommand('select.sameKind')
    expect(ui().selection.nodeIds).toEqual(['m'])
    // A riser to a dimmed layer is as faint as its fainter end, so it is out of reach, as it is for the pointer.
    runCommand('select.connectors')
    expect(ui().selection).toEqual({ nodeIds: ['m'], edgeIds: [] })
    expect(toasts().at(-1)).toMatch(/cannot be reached/)
    // With both of its layers in focus it can be selected.
    ui().setFocusLayers(['mid', 'base'])
    select(['m'])
    runCommand('select.connectors')
    expect(ui().selection).toEqual({ nodeIds: [], edgeIds: ['am'] })
    ui().setFocusLayers(['top'])
    expect(enabled('select.layer')).toBe(true)
    ui().setGhostLayers(['top'])
    expect(enabled('select.layer')).toBe(false)
  })

  it('Tab walks through the shapes in reading order, the active layer first, and round again', () => {
    const seen: string[] = []
    for (let i = 0; i < 5; i++) {
      press('Tab')
      seen.push(ui().selection.nodeIds[0])
    }
    expect(seen).toEqual(['a', 'b', 'c', 'm', 'a'])
    press('Shift+Tab')
    expect(ui().selection.nodeIds).toEqual(['m'])
  })

  it('makes the layer of the newly selected shape the active one', () => {
    select(['c'])
    press('Tab')
    expect(ui().selection.nodeIds).toEqual(['m'])
    expect(ui().activeLayerId).toBe('mid')
  })

  it('Tab skips locked shapes', () => {
    useDoc.getState().updateNode('b', { locked: true })
    select(['a'])
    press('Tab')
    expect(ui().selection.nodeIds).toEqual(['c'])
  })

  it('Tab walks through connectors while a connector is selected', () => {
    select([], ['ab'])
    press('Tab')
    expect(ui().selection).toEqual({ nodeIds: [], edgeIds: ['bc'] })
    press('Tab')
    expect(ui().selection.edgeIds).toEqual(['ab'])
  })

  it('Tab belongs to a focused control, not to the stage', () => {
    const button = document.createElement('button')
    document.body.appendChild(button)
    button.focus()
    const event = press('Tab', button)
    expect(event.defaultPrevented).toBe(false)
    expect(ui().selection.nodeIds).toEqual([])
    button.remove()
  })

  it('Alt+arrow selects the nearest shape that way', () => {
    select(['b'])
    press('Alt+ArrowRight')
    expect(ui().selection.nodeIds).toEqual(['c'])
    press('Alt+ArrowLeft')
    press('Alt+ArrowLeft')
    expect(ui().selection.nodeIds).toEqual(['a'])
    // Nothing further left: the selection stays.
    press('Alt+ArrowLeft')
    expect(ui().selection.nodeIds).toEqual(['a'])
  })

  it('Alt+arrow starts at the first shape when nothing is selected', () => {
    press('Alt+ArrowDown')
    expect(ui().selection.nodeIds).toEqual(['a'])
  })

  it('selects everything on the active layer', () => {
    runCommand('select.layer')
    expect(ui().selection.nodeIds.sort()).toEqual(['a', 'b', 'c'])
    expect(ui().selection.edgeIds.sort()).toEqual(['ab', 'bc'])
    useDoc.getState().updateLayer('base', { visible: false })
    expect(enabled('select.layer')).toBe(false)
  })

  it('goes from shapes to their connectors, and to all shapes of a kind', () => {
    select(['a'])
    runCommand('select.connectors')
    expect(ui().selection).toEqual({ nodeIds: [], edgeIds: ['ab'] })
    select(['a'])
    runCommand('select.sameKind')
    expect(ui().selection.nodeIds.sort()).toEqual(['a', 'm'])
  })
})

describe('arrange', () => {
  beforeEach(() => {
    useDoc.getState().updateNode('b', { position: { z: 100 } })
    useDoc.getState().updateNode('c', { position: { z: -60 } })
    useDoc.getState().setDocument(doc())
    select(['a', 'b', 'c'])
  })

  it('aligns edges with Shift+Mod+arrows', () => {
    press('Shift+Mod+ArrowLeft')
    expect(['a', 'b', 'c'].map((id) => footprintBounds(node(id)).minX)).toEqual([-80, -80, -80])
    undo()
    press('Shift+Mod+ArrowRight')
    expect(['a', 'b', 'c'].map((id) => footprintBounds(node(id)).maxX)).toEqual([540, 540, 540])
    undo()
    press('Shift+Mod+ArrowUp')
    expect(['a', 'b', 'c'].map((id) => footprintBounds(node(id)).minZ)).toEqual([-120, -120, -120])
    undo()
    press('Shift+Mod+ArrowDown')
    expect(['a', 'b', 'c'].map((id) => footprintBounds(node(id)).maxZ)).toEqual([155, 155, 155])
  })

  it('aligns centres', () => {
    press('Alt+Shift+H')
    expect(['a', 'b', 'c'].map((id) => position(id).x)).toEqual([230, 230, 230])
    undo()
    press('Alt+Shift+V')
    expect(['a', 'b', 'c'].map((id) => position(id).z)).toEqual([17.5, 17.5, 17.5])
  })

  it('is one undo step however many shapes move', () => {
    const before = steps()
    runCommand('arrange.alignLeft')
    expect(steps()).toBe(before + 1)
  })

  it('lines the others up with a locked shape', () => {
    useDoc.getState().updateNode('b', { locked: true })
    runCommand('arrange.alignLeft')
    const left = footprintBounds(node('b')).minX
    expect(position('b')).toEqual({ x: 240, z: 100 })
    expect(['a', 'c'].map((id) => footprintBounds(node(id)).minX)).toEqual([left, left])
  })

  it('needs two shapes to align and three to space out', () => {
    select(['a'])
    expect(enabled('arrange.alignLeft')).toBe(false)
    select(['a', 'b'])
    expect(enabled('arrange.alignLeft')).toBe(true)
    expect(enabled('arrange.distributeX')).toBe(false)
    select(['a', 'b', 'c'])
    expect(enabled('arrange.distributeX')).toBe(true)
  })

  it('spaces shapes evenly, keeping the outer two in place', () => {
    useDoc.getState().updateNode('b', { position: { x: 100 } })
    runCommand('arrange.distributeX')
    const [a, b, c] = ['a', 'b', 'c'].map((id) => footprintBounds(node(id)))
    expect(position('a').x).toBe(0)
    expect(position('c').x).toBe(480)
    expect(b.minX - a.maxX).toBeCloseTo(c.minX - b.maxX)
    runCommand('arrange.distributeZ')
    expect(position('a').z).toBeCloseTo((footprintBounds(node('c')).maxZ + footprintBounds(node('b')).minZ) / 2)
  })

  it('rotates to the next 15 degrees, each shape about its own centre', () => {
    select(['a', 'b'])
    press('Shift+R')
    press('Shift+R')
    expect([node('a').rotation, node('b').rotation]).toEqual([30, 30])
    expect(position('a')).toEqual({ x: 0, z: 0 })
    press('Alt+Shift+R')
    expect(node('a').rotation).toBe(15)
    runCommand('arrange.resetRotation')
    expect([node('a').rotation, node('b').rotation]).toEqual([0, 0])
    expect(enabled('arrange.resetRotation')).toBe(false)
  })

  it('lifts by a grid step and never below the layer', () => {
    select(['a'])
    expect(enabled('arrange.liftDown')).toBe(false)
    runCommand('arrange.liftUp')
    runCommand('arrange.liftUp')
    expect(node('a').lift).toBe(40)
    runCommand('arrange.liftDown')
    expect(node('a').lift).toBe(20)
    runCommand('arrange.liftDown')
    runCommand('arrange.liftDown')
    expect(node('a').lift).toBe(0)
    runCommand('arrange.liftUp')
    runCommand('arrange.dropToLayer')
    expect(node('a').lift).toBe(0)
  })

  it('makes shapes taller and shorter by 8, down to 2', () => {
    select(['a'])
    runCommand('arrange.taller')
    expect(node('a').size.height).toBe(36)
    for (let i = 0; i < 6; i++) runCommand('arrange.shorter')
    expect(node('a').size.height).toBe(2)
  })

  it('holds a height at the greatest a file keeps, and leaves a shape a file gave no height as it is when made shorter', () => {
    select(['a'])
    useDoc.getState().updateNode('a', { size: { height: 99_996 } })
    runCommand('arrange.taller')
    runCommand('arrange.taller')
    expect(node('a').size.height).toBe(100_000)
    useDoc.getState().updateNode('a', { size: { height: 0 } })
    runCommand('arrange.shorter')
    expect(node('a').size.height).toBe(0)
  })

  it('says in the flat view what a press did to a height: one message, which the next one replaces', () => {
    select(['a'])
    runCommand('arrange.taller')
    expect(toasts()).toEqual(['Height 36. It shows in the 3D view.'])
    runCommand('arrange.taller')
    expect(toasts()).toEqual(['Height 44. It shows in the 3D view.'])
    select(['a', 'c'])
    runCommand('arrange.shorter')
    expect(toasts()).toEqual(['2 shapes are 8 shorter. It shows in the 3D view.'])
  })

  /** Gives the commands a 3D stage to ask, with a camera that looks at the middle of shape "a" from `eye`. */
  function lookFrom(eye: [x: number, y: number, z: number]) {
    const camera = new PerspectiveCamera(40, 16 / 9, 1, 20000)
    camera.position.set(...eye)
    camera.lookAt(0, 14, 0)
    camera.updateMatrixWorld()
    standInStage({ camera })
  }

  it('says in the 3D view what a press did where the view looks straight down, as the Top view does', () => {
    try {
      select(['a'])
      ui().setViewMode('3d')
      lookFrom([0, 900, 1])
      runCommand('arrange.taller')
      expect(node('a').size.height).toBe(36)
      expect(toasts()).toEqual(['Height 36. It shows when the view is turned.'])
      runCommand('arrange.taller')
      expect(toasts()).toEqual(['Height 44. It shows when the view is turned.'])
      // At a slant the shape is seen to change: nothing is said, and what was said stays its time.
      lookFrom([0, 600, 700])
      runCommand('arrange.shorter')
      expect(node('a').size.height).toBe(36)
      expect(toasts()).toEqual(['Height 44. It shows when the view is turned.'])
    } finally {
      bridge.store = null
    }
  })

  it('greys both for a locked shape, with the reason every change of a shape is greyed by', () => {
    useDoc.getState().updateNode('a', { locked: true })
    select(['a'])
    for (const id of ['arrange.taller', 'arrange.shorter']) {
      expect(isEnabled(getCommand(id)!), id).toBe(false)
      expect(commandUnavailable(id), id).toMatch(/^The selected shape is locked\. Unlock it/)
      expect(commandHint(id), id).toBeUndefined()
    }
    // A shape that may be changed beside it: both run, and change that one alone.
    select(['a', 'c'])
    expect(isEnabled(getCommand('arrange.taller')!)).toBe(true)
    runCommand('arrange.taller')
    expect([node('a').size.height, node('c').size.height]).toEqual([28, 98])
  })

  it('greys both for a shape that may not be changed beside a text that may, with the reason of the shape that has a height', () => {
    useDoc.getState().addNode({ id: 't', layerId: 'mid', kind: 'text', x: 0, z: 300 })
    useDoc.getState().updateNode('a', { locked: true })
    select(['a', 't'])
    for (const id of ['arrange.taller', 'arrange.shorter']) {
      expect(isEnabled(getCommand(id)!), id).toBe(false)
      expect(commandUnavailable(id), id).toBe('The shape that has a height is locked. Unlock it first')
      expect(commandHint(id), id).toBeUndefined()
    }
    // Its layer keeps it, not a lock of its own: unlocking the shape would not help, and is not said.
    useDoc.getState().updateNode('a', { locked: false })
    useDoc.getState().updateLayer('base', { locked: true })
    select(['a', 't'])
    expect(isEnabled(getCommand('arrange.taller')!)).toBe(false)
    expect(commandUnavailable('arrange.taller')).toBe('The shape that has a height is on a hidden or locked layer')
  })

  it('says nothing of a height in 3D, where the shape is seen to change, nor after a press that changed nothing', () => {
    select(['a'])
    ui().setViewMode('3d')
    runCommand('arrange.taller')
    expect(node('a').size.height).toBe(36)
    expect(toasts()).toEqual([])
    ui().setViewMode('2d')
    useDoc.getState().updateNode('a', { size: { height: 2 } })
    runCommand('arrange.shorter')
    expect(toasts()).toEqual([])
  })

  it('makes a zone taller, and no text: which shape has a height is one rule', () => {
    useDoc.getState().addNode({ id: 'z', layerId: 'base', kind: 'zone', x: 0, z: 300 })
    useDoc.getState().addNode({ id: 't', layerId: 'base', kind: 'text', x: 300, z: 300 })
    const text = node('t').size.height
    select(['z', 't'])
    runCommand('arrange.taller')
    expect(node('z').size.height).toBe(KINDS.zone.size.height + 8)
    expect(node('t').size.height).toBe(text)
  })

  it('names the handle in the list of commands, and says nothing there while only text is selected', () => {
    select(['a'])
    expect(commandHint('arrange.taller')).toBe(HANDLE_HINT)
    expect(commandHint('arrange.shorter')).toBe(HANDLE_HINT)
    useDoc.getState().addNode({ id: 't', layerId: 'base', kind: 'text', x: 0, z: 300 })
    select(['t'])
    expect(commandHint('arrange.taller')).toBeUndefined()
    expect(commandHint('arrange.shorter')).toBeUndefined()
  })

  it('is found by the words people type for a height', () => {
    for (const word of ['increase', 'higher', 'tall', 'bigger', 'grow', 'size', 'resize', 'height']) {
      expect(getCommand('arrange.taller')!.keywords, word).toMatch(new RegExp(`\\b${word}\\b`))
    }
    for (const word of ['decrease', 'reduce', 'low', 'smaller', 'shrink', 'size', 'resize', 'height', 'lower']) {
      expect(getCommand('arrange.shorter')!.keywords, word).toMatch(new RegExp(`\\b${word}\\b`))
    }
  })

  it('folds a run of steps into one undo step', () => {
    select(['a'])
    const before = steps()
    runCommand('arrange.taller')
    runCommand('arrange.taller')
    runCommand('arrange.taller')
    expect(steps()).toBe(before + 1)
    undo()
    expect(node('a').size.height).toBe(KINDS.roundedBox.size.height)
  })

  it('changes no connector when a shape is rotated or straightened: its ends keep their sides and their places', () => {
    const lines = JSON.stringify(doc().edges)
    select(['a'])
    for (const id of ['arrange.rotateCw', 'arrange.rotateCw', 'arrange.rotateCcw', 'arrange.resetRotation']) {
      runCommand(id)
      expect(JSON.stringify(doc().edges), id).toBe(lines)
    }
    // What the knob and the field "Rotation" write.
    useDoc.getState().updateNode('a', { rotation: 75 })
    expect(JSON.stringify(doc().edges)).toBe(lines)
    expect(Object.keys(doc().edges).length).toBeGreaterThan(0)
  })

  it('leaves locked shapes alone', () => {
    useDoc.getState().updateNode('a', { locked: true })
    select(['a'])
    runCommand('arrange.rotateCw')
    runCommand('arrange.taller')
    expect(node('a').rotation).toBe(0)
    expect(node('a').size.height).toBe(28)
    expect(toasts()[0]).toMatch(/^Locked shapes stay where they are/)
  })

  it('gives the others the footprint of the first selected', () => {
    select(['b', 'a', 'c'])
    runCommand('arrange.matchSize')
    expect(['a', 'c'].map((id) => [node(id).size.width, node(id).size.depth])).toEqual([
      [150, 110],
      [150, 110],
    ])
    expect(node('c').size.height).toBe(90)
  })
})

describe('style', () => {
  it('toggles bold and italic: on for all unless all have it', () => {
    select(['a', 'b'])
    useDoc.getState().updateNode('a', { style: { bold: false } })
    press('Mod+B')
    expect([node('a').style.bold, node('b').style.bold]).toEqual([true, true])
    expect(checked('style.bold')).toBe(true)
    press('Mod+B')
    expect([node('a').style.bold, node('b').style.bold]).toEqual([false, false])
    press('Mod+I')
    expect(node('a').style.italic).toBe(true)
  })

  it('works on the shape whose label is being typed', () => {
    const input = document.createElement('textarea')
    document.body.appendChild(input)
    ui().setEditing({ type: 'node', id: 'c' })
    const event = press('Mod+B', input)
    expect(event.defaultPrevented).toBe(true)
    expect(node('c').style.bold).toBe(false)
    press('Shift+Mod+.', input)
    expect(node('c').style.fontSize).toBe(16)
    input.remove()
  })

  it('steps the text size up and down', () => {
    select(['a'])
    press('Shift+Mod+.')
    expect(node('a').style.fontSize).toBe(16)
    press('Shift+Mod+,')
    press('Shift+Mod+,')
    expect(node('a').style.fontSize).toBe(14)
  })

  it('steps the text of a selected connector from the size at which it is drawn', () => {
    select([], ['ab'])
    press('Shift+Mod+.')
    expect(edge('ab').style.fontSize).toBe(14)
    press('Shift+Mod+,')
    press('Shift+Mod+,')
    expect(edge('ab').style.fontSize).toBe(12)
    expect(edge('bc').style.fontSize).toBeUndefined()
  })

  it('steps a connector from the size its drawing says for connectors, and leaves that number alone', () => {
    useDoc.getState().updateSettings({ connectorFontSize: 20 })
    select([], ['ab'])
    press('Shift+Mod+.')
    expect(edge('ab').style.fontSize).toBe(24)
    expect(doc().settings.connectorFontSize).toBe(20)
  })

  it('steps a connector whose own size is off the ladder onto it', () => {
    useDoc.getState().updateEdges(['ab'], { style: { fontSize: 26 } })
    select([], ['ab'])
    press('Shift+Mod+.')
    expect(edge('ab').style.fontSize).toBe(28)
    press('Shift+Mod+,')
    expect(edge('ab').style.fontSize).toBe(24)
  })

  it('steps a connector and a shape in one press, and one undo gives both back', () => {
    select(['a'], ['ab'])
    const before = steps()
    press('Shift+Mod+.')
    expect([node('a').style.fontSize, edge('ab').style.fontSize]).toEqual([16, 14])
    expect(steps()).toBe(before + 1)
    undo()
    expect([node('a').style.fontSize, edge('ab').style.fontSize]).toEqual([15, undefined])
  })

  it('writes nothing where the text of a connector is past the end of the ladder', () => {
    useDoc.getState().updateSettings({ connectorFontSize: 150 })
    select([], ['ab'])
    const before = { doc: doc(), steps: steps() }
    press('Shift+Mod+.')
    expect(doc()).toBe(before.doc)
    expect(steps()).toBe(before.steps)
    press('Shift+Mod+,')
    expect(edge('ab').style.fontSize).toBe(128)
  })

  it('offers the text size steps for a connector, and says what to select when nothing is selected', () => {
    select([])
    for (const id of ['style.fontLarger', 'style.fontSmaller']) {
      expect(enabled(id), id).toBe(false)
      expect(commandUnavailable(id), id).toBe('Select a shape or a connector first')
    }
    expect(commandUnavailable('style.bold')).toBe('Select a shape first')
    select([], ['ab'])
    expect(['style.fontLarger', 'style.fontSmaller', 'style.bold'].map(enabled)).toEqual([true, true, false])
  })

  it('steps the selected connector from inside a text field, and keeps the chord from the browser', () => {
    const input = document.createElement('textarea')
    document.body.appendChild(input)
    select([], ['ab'])
    const event = press('Shift+Mod+.', input)
    expect(event.defaultPrevented).toBe(true)
    expect(edge('ab').style.fontSize).toBe(14)
    input.remove()
  })

  it('fills the selected shapes with a swatch', () => {
    select(['a', 'b'])
    expect(checked('style.fill.red')).toBe(false)
    runCommand('style.fill.red')
    expect([node('a').style.fill, node('b').style.fill]).toEqual(['#ff6b63', '#ff6b63'])
    expect(checked('style.fill.red')).toBe(true)
    select([])
    expect(enabled('style.fill.red')).toBe(false)
  })

  it('colours the selected connectors', () => {
    select([], ['bc'])
    runCommand('style.line.red')
    expect(edge('bc').style.color).toBe('#e5383b')
    runCommand('style.line.auto')
    expect(edge('bc').style.color).toBe('auto')
  })

  it('changes the shape, keeping its place and whatever was customised', () => {
    select(['a'])
    runCommand('style.shape.diamond')
    expect(node('a')).toMatchObject({ kind: 'diamond', position: { x: 0, z: 0 }, label: 'Client' })
    // The blue fill was chosen, so it stays; the size was the default, so it becomes the diamond's.
    expect(node('a').style.fill).toBe('#45b6ff')
    expect(node('a').size).toEqual(KINDS.diamond.size)
    expect(checked('style.shape.diamond')).toBe(true)
    undo()
    expect(node('a').kind).toBe('roundedBox')
  })

  it('cannot turn a shape into a picture it does not have', () => {
    select(['a'])
    expect(enabled('style.shape.image')).toBe(false)
  })

  it('turns a shape made of artwork into a basic shape, which is then no longer made of it', () => {
    const artSvg = serializeArtwork(parseArtwork(robot).artwork!)
    const own = useDoc.getState().addNode({ id: 'own', layerId: 'base', artSvg, label: 'Robot', x: 0, z: 300 })
    expect(node(own)).toMatchObject({ kind: 'art', artSvg, size: { width: 96, depth: 96, height: 24 } })
    select([own])
    expect(enabled('style.shape.hexagon')).toBe(true)
    runCommand('style.shape.hexagon')
    expect(node(own)).toMatchObject({ kind: 'hexagon', label: 'Robot', position: { x: 0, z: 300 } })
    expect('artSvg' in node(own)).toBe(false)
    // Its size and colour were the artwork's own, so the hexagon is the one the rail would have dropped.
    expect(node(own).size).toEqual(KINDS.hexagon.size)
    expect(node(own).style.fill).toBe(KINDS.hexagon.style.fill)
    undo()
    expect(node(own)).toMatchObject({ kind: 'art', artSvg })
  })

  it('takes a concept out of its shape theme when its shape is changed', () => {
    registerShapeTheme({ id: 'toys', name: 'Toys', description: '' }, { slack: robot })
    useDoc.getState().setShapeTheme('toys')
    const slack = useDoc.getState().addNode({ id: 'slack', layerId: 'base', concept: 'slack', x: 0, z: 300 })
    expect(node(slack)).toMatchObject({ kind: 'art', art: 'toys/slack', concept: 'slack' })
    select([slack])
    runCommand('style.shape.box')
    expect(node(slack)).toMatchObject({ kind: 'box', label: 'Slack' })
    expect('art' in node(slack)).toBe(false)
    expect(node(slack).concept).toBeUndefined()
    // It is a plain box now: another theme leaves it alone.
    const box = node(slack)
    useDoc.getState().setShapeTheme('classic')
    expect(node(slack)).toBe(box)
  })

  it('makes a ready-made shape that is drawn as an outline that plain outline, in the classic shape theme', () => {
    const queue = useDoc.getState().addNode({ id: 'queue', layerId: 'base', concept: 'queue', x: 0, z: 300 })
    expect(node(queue)).toMatchObject({ kind: 'pipe', concept: 'queue' })
    select([queue])
    runCommand('style.shape.pipe')
    expect(node(queue)).toMatchObject({ kind: 'pipe', label: 'Queue' })
    expect(node(queue).concept).toBeUndefined()
    undo()
    expect(node(queue).concept).toBe('queue')
    // A plain pipe is one already: nothing changes, and no undo step is made.
    runCommand('style.shape.pipe')
    const steps = useDoc.getState().past.length
    runCommand('style.shape.pipe')
    expect(useDoc.getState().past).toHaveLength(steps)
  })

  it('does not offer artwork as a shape to change into', () => {
    select(['a'])
    expect(getCommand('style.shape.art')).toBeUndefined()
    expect(runCommand('style.shape.art')).toBe(false)
    expect(node('a').kind).toBe('roundedBox')
  })

  it('steps a connector through line styles and routings', () => {
    select([], ['bc'])
    press('Shift+D')
    expect(edge('bc').style.dash).toBe('dashed')
    press('Shift+D')
    expect(edge('bc').style.dash).toBe('dotted')
    press('Shift+D')
    expect(edge('bc').style.dash).toBe('solid')
    press('Shift+E')
    expect(edge('bc').routing).toBe('straight')
    press('Shift+E')
    expect(edge('bc').routing).toBe('curved')
    press('Shift+E')
    expect(edge('bc').routing).toBe('orthogonal')
    runCommand('style.cycleArrows')
    expect(edge('bc').style).toMatchObject({ arrowStart: 'arrow', arrowEnd: 'arrow' })
    // Heads that a person stepped to are said: they stay where the app lays a look anew.
    expect(edge('bc').headsSaid).toBe('both')
  })

  it('Shift+E round to right-angled gives back a bend point that would make the line loop, as the picker does', () => {
    // A straight connector pulled once holds one bend point: a right-angled line through it is a hairpin.
    useDoc.getState().updateEdges(['bc'], { routing: 'straight', waypoints: [{ x: 300, z: 40 }] })
    const before = doc()
    const had = steps()
    expect(loopsOf({ ...before, edges: { ...before.edges, bc: { ...before.edges.bc, routing: 'orthogonal' } } }, 'bc')).toBeGreaterThan(0)
    select([], ['bc'])
    // To curved the bend point stays; to right-angled it is given back, in that key's own undo step.
    press('Shift+E')
    expect(edge('bc')).toMatchObject({ routing: 'curved', waypoints: [{ x: 300, z: 40 }] })
    press('Shift+E')
    expect(edge('bc').routing).toBe('orthogonal')
    expect(edge('bc').waypoints).toBeUndefined()
    expect(loopsOf(doc(), 'bc')).toBe(0)
    expect(steps()).toBe(had + 2)
    undo()
    expect(edge('bc')).toMatchObject({ routing: 'curved', waypoints: [{ x: 300, z: 40 }] })
    undo()
    expect(doc()).toBe(before)
    // Bend points that make a clean way round (up, across, down) stay through the same key.
    useDoc.getState().updateEdges(['bc'], { routing: 'curved', waypoints: [{ x: 240, z: -160 }, { x: 480, z: -160 }] })
    press('Shift+E')
    expect(edge('bc')).toMatchObject({ routing: 'orthogonal', waypoints: [{ x: 240, z: -160 }, { x: 480, z: -160 }] })
    expect(loopsOf(doc(), 'bc')).toBe(0)
  })

  it('reverses a connector: the ends swap, the arrowheads stay with their ends', () => {
    select([], ['ab'])
    press('Shift+X')
    expect(edge('ab').source.nodeId).toBe('b')
    expect(edge('ab').target.nodeId).toBe('a')
    expect(edge('ab').style).toMatchObject({ arrowStart: 'none', arrowEnd: 'arrow' })
    press('Shift+X')
    expect(edge('ab').source.nodeId).toBe('a')
  })

  it('copies a style and pastes it onto other shapes and connectors', () => {
    expect(enabled('style.paste')).toBe(false)
    select(['a'], ['ab'])
    press('Alt+Mod+C')
    expect(toasts()[0]).toMatch(/^Copied the shape and connector styles/)
    select(['b', 'c'], ['bc'])
    expect(enabled('style.paste')).toBe(true)
    press('Alt+Mod+V')
    expect(node('b').style).toEqual(node('a').style)
    expect(node('c').style).toEqual(node('a').style)
    expect(edge('bc').style).toEqual(edge('ab').style)
    expect(edge('bc').routing).toBe('curved')
    // One undo step for the whole paste.
    undo()
    expect(node('b').style.fill).toBe('#2fc55e')
    expect(edge('bc').routing).toBe('orthogonal')
  })

  describe('with properties that this build does not know on the styles', () => {
    // Laid past the types on the styles themselves, as a file of a newer build lays them.
    beforeEach(() => {
      useDoc.getState().apply((draft) => {
        Object.assign(draft.nodes.a.style, { fromSource: 'march' })
        Object.assign(draft.nodes.b.style, { gloss: 0.4 })
        Object.assign(draft.edges.ab.style, { fromSource: 'march' })
        Object.assign(draft.edges.bc.style, { gloss: 0.4 })
      })
      select(['a'], ['ab'])
      press('Alt+Mod+C')
      select(['b'], ['bc'])
    })

    it('the copied style of a shape carries none', () => {
      expect(heldShapeStyle()).not.toHaveProperty('fromSource')
      expect(heldShapeStyle()).toMatchObject({ fill: node('a').style.fill })
    })

    it('the copied style of a connector carries none', () => {
      expect(heldConnectorLook()?.style).not.toHaveProperty('fromSource')
      expect(heldConnectorLook()?.style).toMatchObject({ color: edge('ab').style.color })
    })

    it('a paste leaves the shape its own, and gives it none of the source', () => {
      press('Alt+Mod+V')
      expect(node('b').style).toEqual({ ...heldShapeStyle(), gloss: 0.4 })
      expect(node('a').style).toHaveProperty('fromSource', 'march')
    })

    it('a paste leaves the connector its own, and gives it none of the source', () => {
      press('Alt+Mod+V')
      expect(edge('bc').style).toEqual({ ...heldConnectorLook()?.style, gloss: 0.4 })
      expect(edge('ab').style).toHaveProperty('fromSource', 'march')
    })
  })

  describe('with a glow', () => {
    const copyFromFirst = () => {
      select(['a'], ['ab'])
      press('Alt+Mod+C')
      select(['b'], ['bc'])
    }

    it('the copied style holds the glow of its source, and a paste lays it', () => {
      useDoc.getState().apply((draft) => {
        draft.nodes.a.style.glow = 0.4
        draft.edges.ab.style.glow = 1
      })
      copyFromFirst()
      expect(heldShapeStyle()).toHaveProperty('glow', 0.4)
      expect(heldConnectorLook()?.style).toHaveProperty('glow', 1)
      press('Alt+Mod+V')
      expect(node('b').style.glow).toBe(0.4)
      expect(edge('bc').style.glow).toBe(1)
    })

    it('a pasted style that has no glow takes the glow off', () => {
      useDoc.getState().apply((draft) => {
        draft.nodes.b.style.glow = 0.4
        draft.edges.bc.style.glow = 1
      })
      copyFromFirst()
      press('Alt+Mod+V')
      expect(node('b').style).not.toHaveProperty('glow')
      expect(edge('bc').style).not.toHaveProperty('glow')
    })
  })
})

describe('a command that makes a layer or saves a view, where the drawing takes none more', () => {
  it.each(['layer.addAbove', 'layer.addBelow', 'layer.duplicate'])('%s leaves the active layer the one in hand and says nothing', (id) => {
    const active = ui().activeLayerId

    whileTheStoreRefuses(() => runCommand(id))

    expect(ui().activeLayerId).toBe(active)
    expect(toasts()).toEqual([])
  })

  it('view.saveView does not say that the view was saved', () => {
    whileTheStoreRefuses(() => runCommand('view.saveView'))

    expect(doc().views).toEqual([])
    expect(toasts()).toEqual([])
  })

  it('the button of the saved views is handed no view', () => {
    let saved: string | null = 'unasked'

    whileTheStoreRefuses(() => (saved = saveCurrentView()))

    expect(saved).toBeNull()
  })
})

describe('a drawing whose diagram holds as many layers or saved views as its file may', () => {
  it('makes no layer by layer.addAbove: the layer in hand stays the active one and one sentence says why', () => {
    while (doc().layers.length < LIMITS.layers) useDoc.getState().addLayer({ where: 'above' })
    const active = ui().activeLayerId

    runCommand('layer.addAbove')

    expect(doc().layers).toHaveLength(LIMITS.layers)
    expect(ui().activeLayerId).toBe(active)
    expect(toasts()).toEqual([holdsNoMore({ of: 'layers', limit: LIMITS.layers })])
  })

  it('saves no view by view.saveView: one sentence says why, and none that a view was saved', () => {
    for (let at = 0; at < LIMITS.views; at++) runCommand('view.saveView')
    useUI.setState({ toasts: [] })

    runCommand('view.saveView')

    expect(doc().views).toHaveLength(LIMITS.views)
    expect(toasts()).toEqual([holdsNoMore({ of: 'saved views', limit: LIMITS.views })])
  })
})

describe('layers', () => {
  it('adds a layer above or below the active one and makes it active', () => {
    press('L')
    expect(layerIds()).toHaveLength(4)
    expect(layerIds().indexOf(ui().activeLayerId)).toBe(1)
    ui().setActiveLayer('base')
    press('Shift+L')
    expect(layerIds().indexOf(ui().activeLayerId)).toBe(0)
    expect(layerIds().indexOf('base')).toBe(1)
  })

  it('steps the active layer up and down the stack', () => {
    press(']')
    expect(ui().activeLayerId).toBe('mid')
    press(']')
    expect(ui().activeLayerId).toBe('top')
    press(']')
    expect(ui().activeLayerId).toBe('top')
    press('[')
    press('[')
    expect(ui().activeLayerId).toBe('base')
    expect(enabled('layer.down')).toBe(false)
  })

  it('moves the selection up a layer and follows it', () => {
    select(['a', 'b'])
    const before = steps()
    press('Shift+]')
    expect([node('a').layerId, node('b').layerId]).toEqual(['mid', 'mid'])
    expect(ui().activeLayerId).toBe('mid')
    expect(ui().selection.nodeIds).toEqual(['a', 'b'])
    expect(steps()).toBe(before + 1)
    press('Shift+[')
    expect(node('a').layerId).toBe('base')
    expect(ui().activeLayerId).toBe('base')
  })

  it('adds a layer when the selection is already at the end of the stack, as one undo step', () => {
    select(['a'])
    press('Shift+[')
    expect(layerIds()).toHaveLength(4)
    expect(layerIds()[1]).toBe('base')
    expect(node('a').layerId).toBe(layerIds()[0])
    expect(ui().activeLayerId).toBe(layerIds()[0])
    undo()
    expect(layerIds()).toEqual(['base', 'mid', 'top'])
    expect(node('a').layerId).toBe('base')
  })

  it('keeps the storeys of a selection that spans layers', () => {
    select(['a', 'm'])
    runCommand('layer.sendUp')
    expect([node('a').layerId, node('m').layerId]).toEqual(['mid', 'top'])
  })

  it('shows a hidden layer that shapes are moved onto, and refuses a locked one', () => {
    useDoc.getState().updateLayer('mid', { visible: false })
    select(['a'])
    runCommand('layer.sendUp')
    expect(visible().mid).toBe(true)
    useDoc.getState().updateLayer('top', { locked: true })
    runCommand('layer.sendUp')
    expect(node('a').layerId).toBe('mid')
    expect(toasts().at(-1)).toMatch(/“Top” is locked/)
  })

  it('follows the last selected shape that goes, where a locked layer keeps the one selected last', () => {
    const attic = useDoc.getState().addLayer({ relativeTo: 'top', where: 'above' })
    useDoc.getState().moveNodesToLayer(['a'], attic)
    useDoc.getState().updateLayer('base', { locked: true })
    select(['a', 'm'])
    press('Shift+[')
    expect([node('a').layerId, node('m').layerId]).toEqual(['top', 'mid'])
    expect(ui().activeLayerId).toBe('top')
  })

  it('takes what stands in a selected zone along, as a drag of the zone does', () => {
    useDoc.getState().addNode({ id: 'zone', kind: 'zone', layerId: 'base', x: 120, z: 0, size: { width: 500, depth: 300 } })
    select(['zone'])
    press('Shift+]')
    expect(['zone', 'a', 'b', 'c'].map((id) => node(id).layerId)).toEqual(['mid', 'mid', 'mid', 'base'])
  })

  it('says that a layer was made, also with the layers pane open', () => {
    // A layer that loses its last shape goes by itself, as a step of its own (model/layersLeft.ts): that is not what this holds, so a shape stays on mid and on top.
    for (const layerId of ['mid', 'top']) useDoc.getState().addNode({ id: `${layerId}-stays`, layerId, x: 300, z: 0 })
    select(['m'])
    press('Shift+]')
    expect(toasts()).toEqual([])
    press('Shift+]')
    expect(toasts()).toEqual(['Made the layer “Layer 4” and moved 1 shape to it.'])
  })

  it('says how far the shapes of two layers went, while the layers pane is hidden', () => {
    ui().togglePanel('layers')
    select(['a', 'm'])
    press('Shift+]')
    expect(toasts()).toEqual(['Moved 2 shapes one layer up.'])
  })

  it('finds the two commands by the words a person has for taking a shape to another layer', () => {
    const found = (query: string) =>
      paletteRows(allCommands(), query)
        .filter((row): row is PaletteItem => row.type === 'command')
        .map((row) => row.command.id)
    for (const words of ['move to layer', 'another layer', 'change layer', 'drag layer']) {
      expect(found(words), words).toEqual(expect.arrayContaining(['layer.sendUp', 'layer.sendDown']))
    }
  })

  it('reorders the active layer in the stack', () => {
    press('Alt+]')
    expect(layerIds()).toEqual(['mid', 'base', 'top'])
    press('Alt+[')
    expect(layerIds()).toEqual(['base', 'mid', 'top'])
    expect(enabled('layer.reorderDown')).toBe(false)
  })

  it('shows and hides the active layer, dropping what is on it from the selection', () => {
    select(['a', 'm'])
    press('Shift+H')
    expect(visible()).toEqual({ base: false, mid: true, top: true })
    expect(checked('layer.toggleVisible')).toBe(false)
    expect(ui().selection.nodeIds).toEqual(['m'])
    press('Shift+H')
    expect(visible().base).toBe(true)
  })

  it('solos the active layer and brings the others back', () => {
    useDoc.getState().updateLayer('top', { visible: false })
    const before = steps()
    press('Shift+S')
    expect(visible()).toEqual({ base: true, mid: false, top: false })
    expect(ui().soloRestore).toEqual({ base: true, mid: true, top: false })
    expect(checked('layer.solo')).toBe(true)
    press('Shift+S')
    expect(visible()).toEqual({ base: true, mid: true, top: false })
    expect(ui().soloRestore).toBeNull()
    // Solo is a way of looking, not an edit: the history is as it was.
    expect(steps()).toBe(before)
  })

  it('moves solo along when the active layer changes', () => {
    press('Shift+S')
    press(']')
    expect(visible()).toEqual({ base: false, mid: true, top: false })
    expect(ui().activeLayerId).toBe('mid')
    press('L')
    const added = ui().activeLayerId
    expect(visible()).toEqual({ base: false, mid: false, [added]: true, top: false })
    press('Shift+S')
    expect(visible()).toEqual({ base: true, mid: true, [added]: true, top: true })
  })

  it('switches solo to another layer that was made active by hand', () => {
    press('Shift+S')
    ui().setActiveLayer('top')
    press('Shift+S')
    expect(visible()).toEqual({ base: false, mid: false, top: true })
    press('Shift+S')
    expect(visible()).toEqual({ base: true, mid: true, top: true })
  })

  it('leaves solo through the visibility switch of the soloed layer, and through Show all', () => {
    press('Shift+S')
    press('Shift+H')
    expect(visible()).toEqual({ base: true, mid: true, top: true })
    expect(ui().soloRestore).toBeNull()
    press('Shift+S')
    press('Shift+A')
    expect(visible()).toEqual({ base: true, mid: true, top: true })
    expect(ui().soloRestore).toBeNull()
    expect(enabled('layer.showAll')).toBe(false)
  })

  it('locks the active layer and drops its shapes from the selection', () => {
    select(['a', 'm'])
    press('Shift+K')
    expect(doc().layers[0].locked).toBe(true)
    expect(checked('layer.toggleLock')).toBe(true)
    expect(ui().selection.nodeIds).toEqual(['m'])
  })

  it('focuses on the active layer with Shift+F, and turns focus off again', () => {
    select(['a', 'm'], ['ab'])
    press('Shift+F')
    expect(ui().focusLayerIds).toEqual(['base'])
    expect(checked('layer.focus')).toBe(true)
    // What is on the dimmed layers no longer answers to the pointer, so it leaves the selection.
    expect(ui().selection).toEqual({ nodeIds: ['a'], edgeIds: ['ab'] })
    press('Shift+F')
    expect(ui().focusLayerIds).toEqual([])
    expect(checked('layer.focus')).toBe(false)
  })

  it('turns focus off with Shift+F whichever layers are in focus', () => {
    ui().setFocusLayers(['mid', 'top'])
    expect(ui().activeLayerId).toBe('top')
    press('Shift+F')
    expect(ui().focusLayerIds).toEqual([])
    // …and the next press focuses on the layer that is active now.
    press('Shift+F')
    expect(ui().focusLayerIds).toEqual(['top'])
  })

  it('adds the active layer to the layers in focus with Shift+Mod+F, and takes it out again', () => {
    press('Shift+Mod+F')
    expect(ui().focusLayerIds).toEqual(['base'])
    expect(checked('layer.focusToggle')).toBe(true)
    // A layer made active some other way (a name tab on the stage) can be added to the ones in focus.
    ui().setActiveLayer('mid')
    expect(checked('layer.focusToggle')).toBe(false)
    press('Shift+Mod+F')
    expect(ui().focusLayerIds).toEqual(['base', 'mid'])
    select(['a', 'm'])
    press('Shift+Mod+F')
    expect(ui().focusLayerIds).toEqual(['base'])
    // Work carries on where there is still focus, and what was dimmed leaves the selection.
    expect(ui().activeLayerId).toBe('base')
    expect(ui().selection.nodeIds).toEqual(['a'])
    press('Shift+Mod+F')
    expect(ui().focusLayerIds).toEqual([])
    expect(checked('layer.focus')).toBe(false)
  })

  it('moves focus along when the active layer changes, as a click on a layer does', () => {
    press('Shift+F')
    press(']')
    expect(ui().activeLayerId).toBe('mid')
    expect(ui().focusLayerIds).toEqual(['mid'])
    press('L')
    expect(ui().focusLayerIds).toEqual([ui().activeLayerId])
    // Stepping between layers that are both in focus leaves the focus as it is.
    ui().setFocusLayers(['base', 'mid'])
    expect(ui().activeLayerId).toBe('mid')
    press('[')
    expect(ui().activeLayerId).toBe('base')
    expect(ui().focusLayerIds).toEqual(['base', 'mid'])
  })

  it('takes focus along with shapes that are sent to another layer', () => {
    select(['a'])
    press('Shift+F')
    press('Shift+]')
    expect(node('a').layerId).toBe('mid')
    expect(ui().focusLayerIds).toEqual(['mid'])
    expect(ui().selection.nodeIds).toEqual(['a'])
  })

  it('stays in focus on the neighbour when the only layer in focus is deleted', () => {
    ui().setActiveLayer('mid')
    press('Shift+F')
    runCommand('layer.delete')
    expect(ui().activeLayerId).toBe('base')
    expect(ui().focusLayerIds).toEqual(['base'])
  })

  it('starts renaming the active layer, bringing the layers panel back when it is hidden', () => {
    ui().setShowUI(false)
    ui().togglePanel('layers')
    runCommand('layer.rename')
    expect(ui().renamingLayerId).toBe('base')
    expect(ui().showUI).toBe(true)
    expect(ui().panels.layers).toBe(true)
  })

  it('duplicates the active layer with its shapes and makes the copy active', () => {
    runCommand('layer.duplicate')
    expect(layerIds()).toHaveLength(4)
    const copy = layerIds()[1]
    expect(ui().activeLayerId).toBe(copy)
    expect(Object.values(doc().nodes).filter((n) => n.layerId === copy)).toHaveLength(3)
    expect(toasts()[0]).toMatch(/^Duplicated “Base” as “Base copy”/)
  })

  it('deletes the active layer, says it can be undone, and carries on with a neighbour', () => {
    ui().setActiveLayer('mid')
    runCommand('layer.delete')
    expect(layerIds()).toEqual(['base', 'top'])
    expect(ui().activeLayerId).toBe('base')
    expect(toasts()[0]).toMatch(/^Deleted layer “Mid” with 1 shape\. Press .+ to bring it back\.$/)
    undo()
    expect(layerIds()).toEqual(['base', 'mid', 'top'])
    expect(node('m')).toBeDefined()
  })

  it('never deletes the last layer', () => {
    runCommand('layer.delete')
    runCommand('layer.delete')
    expect(layerIds()).toHaveLength(1)
    expect(enabled('layer.delete')).toBe(false)
    expect(runCommand('layer.delete')).toBe(false)
  })

  it('brings the other layers back before deleting the soloed one', () => {
    press('Shift+S')
    runCommand('layer.delete')
    expect(visible()).toEqual({ mid: true, top: true })
  })

  it('spreads the layers apart and together in steps of 40, between 0 and 600', () => {
    press('Alt+=')
    expect(doc().settings.layerSpacing).toBe(280)
    press('Alt+-')
    press('Alt+-')
    expect(doc().settings.layerSpacing).toBe(200)
    for (let i = 0; i < 20; i++) press('Alt+-')
    expect(doc().settings.layerSpacing).toBe(0)
    expect(enabled('layer.spreadLess')).toBe(false)
    for (let i = 0; i < 30; i++) press('Alt+=')
    expect(doc().settings.layerSpacing).toBe(600)
  })

  /** Two acts that bring another layer in hand and do no more: a step up the stack, a layer added. */
  function bringALayerInHandTwoWays(): void {
    press(']')
    expect(ui().activeLayerId).toBe('mid')
    // By its command: in the simple UI a letter typed on the drawing starts the name of a shape.
    runCommand('layer.addAbove')
    expect([layerIds().length, ui().activeLayerId]).toEqual([4, layerIds()[2]])
  }

  it('leaves the layer in hand to the sign of the flat stage in AI factory: no toast says it a second time', () => {
    ui().togglePanel('layers')
    expect(flatStageSpeaksNow()).toBe(true)
    bringALayerInHandTwoWays()
    expect(toasts()).toEqual([])
  })

  it('says there too that shapes were moved: on the flat stage a shape on another layer looks as it did', () => {
    ui().togglePanel('layers')
    expect(flatStageSpeaksNow()).toBe(true)
    select(['a'])
    press('Shift+]')
    expect(toasts()).toEqual(['Moved 1 shape to “Mid”.'])
  })

  it.each([
    ['in the 3D view', { viewMode: '3d' }],
    ['in Basic', { appMode: 'basic' }],
  ] as const)('says the layer in hand by a toast %s, where no sign does', (_where, stage) => {
    useUI.setState(stage)
    ui().togglePanel('layers')
    bringALayerInHandTwoWays()
    expect(toasts()).toEqual(['Now on layer “Mid”.', 'Added “Layer 4” above and made it the active layer.'])
  })

  it('says what happened when the layers panel is not there to show it', () => {
    useUI.setState({ viewMode: '3d' })
    press(']')
    expect(toasts()).toEqual([])
    ui().togglePanel('layers')
    press(']')
    expect(toasts()).toEqual(['Now on layer “Top”.'])
  })

  describe('in the simple UI, where no sign is mounted and the layer’s button stands at the foot', () => {
    beforeEach(() => startShell('lean'))
    afterEach(() => startShell(null))

    const STAGES = [
      ['on AI factory’s flat stage', {}],
      ['in the 3D view', { viewMode: '3d' }],
      ['on a plain diagram', { appMode: 'basic' }],
    ] as const

    it.each(STAGES.flatMap(([where, stage]) => [[where, 'switched on', stage, false] as const, [where, 'away', stage, true] as const]))(
      'says the layer in hand by a toast %s, with the layers’ part %s',
      (_where, _part, stage, away) => {
        useUI.setState(stage)
        if (away) ui().togglePanel('layers')
        bringALayerInHandTwoWays()
        expect(toasts()).toEqual(['Now on layer “Mid”.', 'Added “Layer 4” above and made it the active layer.'])
      },
    )

    // The sign said it before the drop; here the button at the foot says "(hidden)" or "(locked)", and the drop its reason.
    it.each(STAGES)('says at the drop why a shape did not land on a hidden layer and on a locked one, %s', (_where, stage) => {
      useUI.setState(stage)
      const shapes = Object.keys(doc().nodes).length
      useDoc.getState().updateLayer('base', { visible: false })
      // A box into the hand by its command: here a typed letter starts the name of a shape.
      runCommand('insert.roundedBox')
      press('Enter')
      useDoc.getState().updateLayer('base', { visible: true, locked: true })
      press('Enter')
      expect(Object.keys(doc().nodes)).toHaveLength(shapes)
      expect(toasts()).toEqual([`Base is hidden. Show it${keyHint('layer.toggleVisible')} to add shapes to it.`, `Base is locked. Unlock it${keyHint('layer.toggleLock')} to add shapes to it.`])
    })
  })
})
