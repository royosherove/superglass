import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { registerCommands, unregisterCommands } from '../../commands/registry'
import type { Command } from '../../commands/registry'
import { EDIT_LABEL } from '../../commands/renameWords'
import { BASIC_KINDS, KINDS } from '../../model/defaults'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { TITLE as CHANGE_SHAPE } from '../../ui/turnInto/words'
import { bridge } from '../bridge'
import { addShapeAt, buildContextMenu, menuLabel } from './contextMenu'
import { actions, entry, everyWord, outline, rowsUnder } from './menuTestkit'
import { MORE } from './shapeMenuWords'
import { mountFakeStage } from './testing/fakeStage'
import { shapesNamed } from '../../api/testing/large'
import { LIMITS } from '../../model/validate'

const doc = () => useDoc.getState().doc
const ui = () => useUI.getState()
const AT = { x: 400, y: 300 }

const ran: string[] = []
function fake(id: string, keys?: string[], enabled = true): Command {
  return { id, title: id, group: 'Edit', keys, run: () => void ran.push(id), enabled: () => enabled }
}


let layer = ''

beforeEach(() => {
  vi.useFakeTimers()
  ran.length = 0
  useDoc.getState().newDocument('Test')
  layer = doc().layers[0].id
  useUI.setState({
    // These are Basic's menus, entry for entry as they were before there was an AI factory interface. What
    // that interface adds to them is in contextMenu.factory.test.ts.
    appMode: 'basic',
    selection: { nodeIds: [], edgeIds: [] },
    activeLayerId: layer,
    editing: null,
    toasts: [],
    hoveredNodeId: null,
    hoveredEdgeId: null,
    tool: 'select',
    placing: null,
  })
  registerCommands([
    fake('edit.text', ['Shift+Enter', 'F2']),
    fake('edit.options', ['Enter']),
    fake('edit.cut', ['Mod+X']),
    fake('edit.copy', ['Mod+C']),
    fake('edit.paste', ['Mod+V']),
    fake('edit.duplicate', ['Mod+D']),
    fake('edit.delete', ['Backspace', 'Delete']),
    fake('edit.lock', ['Shift+Mod+L']),
    fake('insert.connected.east', ['Mod+ArrowRight']),
    fake('insert.connected.south', ['Mod+ArrowDown']),
    fake('insert.connected.above', ['Alt+Mod+ArrowUp']),
    fake('insert.connected.below', ['Alt+Mod+ArrowDown']),
    fake('style.shape.diamond'),
    fake('style.shape.roundedBox'),
    { ...fake('shape.turnInto', ['Alt+T']), title: CHANGE_SHAPE },
    fake('style.reverse', ['Shift+X']),
    fake('style.cycleDash', ['Shift+D']),
    fake('style.cycleRouting', ['Shift+E']),
    fake('layer.addAbove', ['L']),
    fake('layer.addBelow', ['Shift+L']),
    fake('layer.sendUp', ['Shift+]']),
    fake('layer.sendDown', ['Shift+[']),
    fake('select.all', ['Mod+A']),
    fake('view.fit', ['1']),
    fake('insert.roundedBox', ['R']),
    fake('diagram.open', ['Mod+Enter']),
    fake('diagram.close', ['Shift+Mod+Enter']),
    fake('diagram.remove'),
    fake('diagram.applySimilar.type'),
    fake('diagram.applySimilar.shape'),
    fake('diagram.applySimilar.colour'),
    // 'file.export' and 'diagram.applySimilar.text' are deliberately left out: the menu must cope with a
    // command that is not there.
  ])
})

afterEach(() => {
  bridge.store = null
  vi.useRealTimers()
})

describe('shape menu', () => {
  let id = ''
  beforeEach(() => {
    id = useDoc.getState().addNode({ layerId: layer, kind: 'diamond' })
    ui().select({ nodeIds: [id] })
  })
  const menu = () => buildContextMenu({ type: 'node', id }, AT)

  it('is short and in a sensible order, with the rest one level down under “More”', () => {
    expect(outline(menu())).toEqual(['edit.text', 'edit.options', 'Open a new diagram inside', 'Add connected shape', CHANGE_SHAPE, '-', 'Copy', 'Duplicate', '-', MORE, '-', 'Delete'])
    expect(outline(rowsUnder(menu(), MORE))).toEqual(['Cut', '-', 'Move to layer', '-', 'Lock'])
    expect(menuLabel({ type: 'node', id })).toBe('Shape menu')
  })

  it('shows each command’s first shortcut and runs it', () => {
    const duplicate = entry(menu(), 'Duplicate')
    expect(duplicate.shortcut).toBe('Mod+D')
    expect(entry(menu(), 'edit.text').shortcut).toBe('Shift+Enter')
    expect(entry(menu(), 'edit.options').shortcut).toBe('Enter')
    duplicate.onSelect?.()
    expect(ran).toEqual(['edit.duplicate'])
  })

  it('greys out commands that are disabled or do not exist', () => {
    registerCommands([fake('edit.duplicate', ['Mod+D'], false)])
    expect(entry(menu(), 'Duplicate').disabled).toBe(true)
    expect(entry(menu(), 'Cut').disabled).toBe(false)
    const stage = buildContextMenu({ type: 'empty' }, AT)
    expect(entry(stage, 'Paste').disabled).toBe(false)
    const missing = entry(stage, 'Export')
    expect(missing.disabled).toBe(true)
    expect(missing.shortcut).toBeUndefined()
    missing.onSelect?.()
    expect(ran).toEqual([])
  })

  it('marks Delete as destructive', () => {
    expect(entry(menu(), 'Delete').danger).toBe(true)
  })

  it('offers Unlock only when everything selected is locked', () => {
    const other = useDoc.getState().addNode({ layerId: layer, x: 300 })
    ui().select({ nodeIds: [id, other] })
    useDoc.getState().updateNode(id, { locked: true })
    expect(everyWord(menu())).toContain('Lock')
    useDoc.getState().updateNode(other, { locked: true })
    expect(everyWord(menu())).toContain('Unlock')
  })

  it('lists the ways to add a connected shape with their arrow shortcuts', () => {
    const sub = entry(menu(), 'Add connected shape').submenu!
    expect(outline(sub)).toEqual(['To the right', 'Below', 'On the layer above', 'On the layer below'])
    expect(actions(sub).map((i) => i.shortcut)).toEqual([
      'Mod+ArrowRight',
      'Mod+ArrowDown',
      'Alt+Mod+ArrowUp',
      'Alt+Mod+ArrowDown',
    ])
    actions(sub)[2].onSelect?.()
    expect(ran).toEqual(['insert.connected.above'])
  })

  it('has one row “Change shape…” where the submenu of basic outlines was: the command, in its words, with its key', () => {
    const row = entry(menu(), CHANGE_SHAPE)
    expect(row.submenu).toBeUndefined()
    expect(row.shortcut).toBe('Alt+T')
    row.onSelect?.()
    expect(ran).toEqual(['shape.turnInto'])
  })

  it('leaves “Change shape…” out while its command is not there', () => {
    unregisterCommands(['shape.turnInto'])
    expect(outline(menu()).filter((label) => label.startsWith('Change shape'))).toEqual([])
  })

  it('has the two commands of a shape’s height under “Move to layer”: their rows, in their words, with their keys', () => {
    registerCommands([fake('arrange.taller', ['Shift+PageUp']), fake('arrange.shorter', ['Shift+PageDown'], false)])
    try {
      const labels = outline(rowsUnder(menu(), MORE))
      const from = labels.indexOf('Move to layer')
      expect(labels.slice(from, from + 4)).toEqual(['Move to layer', 'arrange.taller', 'arrange.shorter', '-'])
      const taller = entry(menu(), 'arrange.taller')
      expect(taller.shortcut).toBe('Shift+PageUp')
      taller.onSelect?.()
      expect(ran).toEqual(['arrange.taller'])
      expect(entry(menu(), 'arrange.shorter').disabled).toBe(true)
    } finally {
      unregisterCommands(['arrange.taller', 'arrange.shorter'])
    }
  })

  it('points commands at the spot that was right-clicked', () => {
    bridge.pointer.overStage = false
    entry(menu(), 'Copy').onSelect?.()
    expect(bridge.pointer).toEqual({ clientX: AT.x, clientY: AT.y, overStage: true })
  })

  describe('Move to layer', () => {
    let upper = ''
    let lower = ''
    beforeEach(() => {
      upper = useDoc.getState().addLayer({ where: 'above', name: 'Upper' })
      lower = useDoc.getState().addLayer({ where: 'below', name: 'Lower' })
    })
    const layers = () => actions(entry(menu(), 'Move to layer').submenu!)

    it('lists the layers top first, ticks the current one and shows the neighbours’ shortcuts', () => {
      expect(layers().map((i) => i.label)).toEqual(['Upper', 'Layer 1', 'Lower'])
      expect(layers().map((i) => i.checked)).toEqual([false, true, false])
      expect(layers().map((i) => i.disabled)).toEqual([false, true, false])
      expect(layers().map((i) => i.shortcut)).toEqual(['Shift+]', undefined, 'Shift+['])
    })

    it('moves the selection in one undo step and says so', () => {
      // A layer that loses its last shape goes by itself, as a step of its own (model/layersLeft.ts): that is not what this holds, so a shape stays on the layer the selection leaves.
      useDoc.getState().addNode({ layerId: doc().nodes[id].layerId })
      const steps = useDoc.getState().past.length
      layers()[0].onSelect?.()
      expect(doc().nodes[id].layerId).toBe(upper)
      expect(useDoc.getState().past.length).toBe(steps + 1)
      expect(ui().toasts.at(-1)?.message).toBe('Moved 1 shape to “Upper”.')
    })

    it('leaves locked shapes where they are', () => {
      const locked = useDoc.getState().addNode({ layerId: layer, x: 300 })
      useDoc.getState().updateNode(locked, { locked: true })
      ui().select({ nodeIds: [id, locked] })
      layers()[2].onSelect?.()
      expect(doc().nodes[id].layerId).toBe(lower)
      expect(doc().nodes[locked].layerId).toBe(layer)
    })

    it('does not offer locked layers, and shows a hidden one as the shape arrives on it', () => {
      useDoc.getState().updateLayer(upper, { locked: true })
      useDoc.getState().updateLayer(lower, { visible: false })
      expect(layers()[0].disabled).toBe(true)
      layers()[2].onSelect?.()
      expect(doc().layers.find((l) => l.id === lower)?.visible).toBe(true)
      expect(ui().toasts.at(-1)?.message).toBe('Moved 1 shape to “Lower”. It was hidden, so it is shown again.')
    })

    it('is greyed out when there is nowhere to move to', () => {
      useDoc.getState().removeLayer(upper)
      useDoc.getState().removeLayer(lower)
      expect(entry(menu(), 'Move to layer').disabled).toBe(true)
    })
  })
})

describe('the diagram inside a shape', () => {
  let id = ''
  beforeEach(() => {
    id = useDoc.getState().addNode({ layerId: layer, kind: 'diamond', label: 'Orders' })
    ui().select({ nodeIds: [id] })
  })
  const menu = () => buildContextMenu({ type: 'node', id }, AT)
  const similar = () => actions(entry(menu(), 'Use this diagram for').submenu!)

  it('is offered to a shape that has none, with the key that opens it', () => {
    const open = entry(menu(), 'Open a new diagram inside')
    expect(open.shortcut).toBe('Mod+Enter')
    expect(open.disabled).toBe(false)
    expect(everyWord(menu())).not.toContain('Open the diagram inside')
    expect(everyWord(menu())).not.toContain('Use this diagram for')
    expect(everyWord(menu())).not.toContain('Remove the diagram inside')
    open.onSelect?.()
    expect(ran).toEqual(['diagram.open'])
  })

  // visual-chrome-2: in the properties panel, the selection toolbar and the View menu "Create a diagram inside"
  // adds an empty diagram and stays where it is (diagram.create). This entry goes in, so it may not borrow
  // those words.
  it('does not word going into a new diagram as creating one', () => {
    expect(everyWord(menu())).not.toContain('Create a diagram inside')
    useDoc.getState().createSubDiagram(id)
    expect(everyWord(menu())).not.toContain('Create a diagram inside')
  })

  it('can be opened, shared and removed once the shape has one', () => {
    useDoc.getState().createSubDiagram(id)
    expect(outline(menu()).slice(0, 3)).toEqual(['edit.text', 'edit.options', 'Open the diagram inside'])
    expect(outline(rowsUnder(menu(), MORE)).slice(-3)).toEqual(['-', 'Use this diagram for', 'Remove the diagram inside'])
    expect(everyWord(menu())).not.toContain('Open a new diagram inside')
    expect(entry(menu(), 'Open the diagram inside').shortcut).toBe('Mod+Enter')
    entry(menu(), 'Open the diagram inside').onSelect?.()
    entry(menu(), 'Remove the diagram inside').onSelect?.()
    expect(ran).toEqual(['diagram.open', 'diagram.remove'])
  })

  it('treats a link to a diagram that no longer exists as no diagram', () => {
    useDoc.getState().updateNode(id, { explodesTo: 'gone' })
    expect(everyWord(menu())).toContain('Open a new diagram inside')
    expect(everyWord(menu())).not.toContain('Open the diagram inside')
  })

  it('is left out when more than the one shape is selected', () => {
    useDoc.getState().createSubDiagram(id)
    const other = useDoc.getState().addNode({ layerId: layer, x: 300 })
    const edge = useDoc.getState().addEdge({ source: id, target: other })!
    const plain = [
      ['edit.text', 'edit.options', 'Add connected shape', CHANGE_SHAPE, '-', 'Copy', 'Duplicate', '-', MORE, '-', 'Delete'],
      ['Cut', '-', 'Move to layer', '-', 'Lock'],
    ]
    const levels = () => [outline(menu()), outline(rowsUnder(menu(), MORE))]
    ui().select({ nodeIds: [id, other] })
    expect(levels()).toEqual(plain)
    // A connector selected along with the shape: the commands want the shape alone.
    ui().select({ nodeIds: [id], edgeIds: [edge] })
    expect(levels()).toEqual(plain)
    ui().select({ nodeIds: [id] })
    expect(everyWord(menu())).toContain('Open the diagram inside')
  })

  it('offers to unwrap a shape with a diagram inside, after "Remove the diagram inside", only where the command is there', () => {
    useDoc.getState().createSubDiagram(id)
    expect(everyWord(menu())).not.toContain('Unwrap')
    registerCommands([{ ...fake('diagram.unwrap', ['Shift+Mod+G']), title: 'Unwrap this shape' }])
    try {
      const rows = outline(rowsUnder(menu(), MORE))
      expect(rows.slice(rows.indexOf('Remove the diagram inside'))).toEqual(['Remove the diagram inside', 'Unwrap'])
      entry(menu(), 'Unwrap').onSelect?.()
      expect(ran).toEqual(['diagram.unwrap'])
      // A shape with no diagram inside has the one row it had.
      useDoc.getState().linkSubDiagram([id], null)
      expect(everyWord(menu())).toContain('Open a new diagram inside')
      expect(everyWord(menu())).not.toContain('Unwrap')
    } finally {
      unregisterCommands(['diagram.unwrap'])
    }
  })

  it('offers Group for two shapes or more where the row that opens the diagram stands for one, and to wrap them in a new shape one level down', () => {
    const other = useDoc.getState().addNode({ layerId: layer, x: 300 })
    const edge = useDoc.getState().addEdge({ source: id, target: other })!
    registerCommands([{ ...fake('diagram.wrap'), title: 'Wrap the selection in a new shape' }, { ...fake('arrange.group', ['Mod+G']), title: 'Group' }])
    try {
      ui().select({ nodeIds: [id, other], edgeIds: [edge] })
      expect(outline(menu()).slice(0, 4)).toEqual(['edit.text', 'edit.options', 'Group', 'Add connected shape'])
      expect(entry(menu(), 'Group')).toMatchObject({ shortcut: 'Mod+G', disabled: false })
      // Wrap is the last row under “More”, in a block of its own, with no key.
      expect(outline(rowsUnder(menu(), 'More')).slice(-2)).toEqual(['-', 'Wrap in a new shape'])
      const wrap = entry(menu(), 'Wrap in a new shape')
      expect(wrap.disabled).toBe(false)
      expect(wrap.shortcut).toBeUndefined()
      wrap.onSelect?.()
      expect(ran).toEqual(['diagram.wrap'])
      // One shape, alone or with a connector: the menu is as it was.
      ui().select({ nodeIds: [id] })
      expect(everyWord(menu())).not.toContain('Wrap in a new shape')
      ui().select({ nodeIds: [id], edgeIds: [edge] })
      expect(everyWord(menu())).not.toContain('Wrap in a new shape')
    } finally {
      unregisterCommands(['diagram.wrap', 'arrange.group'])
    }
    // No such command: no entry in its place.
    ui().select({ nodeIds: [id, other] })
    expect(outline(menu()).slice(0, 3)).toEqual(['edit.text', 'edit.options', 'Add connected shape'])
  })

  it('says how many shapes each way of sharing would reach, and greys out the ones that reach none', () => {
    useDoc.getState().createSubDiagram(id)
    const fill = doc().nodes[id].style.fill
    // Two more diamonds (one in another colour), and a box in the diamond's colour.
    useDoc.getState().addNode({ layerId: layer, kind: 'diamond', x: 300 })
    const recoloured = useDoc.getState().addNode({ layerId: layer, kind: 'diamond', x: 600 })
    useDoc.getState().updateNode(recoloured, { style: { fill: '#123456' } })
    const box = useDoc.getState().addNode({ layerId: layer, kind: 'box', x: 900 })
    useDoc.getState().updateNode(box, { style: { fill } })

    expect(similar().map((i) => i.label)).toEqual([
      'Shapes of the same type (2)',
      'Shapes of the same shape (2)',
      'Shapes with the same text (0)',
      'Shapes of the same colour (2)',
    ])
    expect(similar().map((i) => i.disabled)).toEqual([false, false, true, false])
    similar()[0].onSelect?.()
    similar()[3].onSelect?.()
    expect(ran).toEqual(['diagram.applySimilar.type', 'diagram.applySimilar.colour'])
  })

  it('greys out a way of sharing whose command is disabled or missing, whatever it would reach', () => {
    useDoc.getState().createSubDiagram(id)
    useDoc.getState().addNode({ layerId: layer, kind: 'diamond', label: 'orders ', x: 300 })
    registerCommands([fake('diagram.applySimilar.shape', undefined, false)])
    expect(similar().map((i) => i.label)).toEqual([
      'Shapes of the same type (1)',
      'Shapes of the same shape (1)',
      'Shapes with the same text (1)',
      'Shapes of the same colour (1)',
    ])
    // 'shape' is disabled, 'text' was never registered.
    expect(similar().map((i) => i.disabled)).toEqual([false, true, true, false])
    similar()[2].onSelect?.()
    expect(ran).toEqual([])
  })

  it('greys out the whole submenu when the shape is one of a kind', () => {
    useDoc.getState().createSubDiagram(id)
    expect(similar().every((i) => i.disabled)).toBe(true)
    expect(entry(menu(), 'Use this diagram for').disabled).toBe(true)
  })

  it('leaves out of the count the shapes that already open the diagram', () => {
    const diagram = useDoc.getState().createSubDiagram(id)!
    const twin = useDoc.getState().addNode({ layerId: layer, kind: 'diamond', x: 300 })
    const third = useDoc.getState().addNode({ layerId: layer, kind: 'diamond', x: 600 })
    expect(similar()[1].label).toBe('Shapes of the same shape (2)')
    useDoc.getState().linkSubDiagram([twin], diagram)
    expect(similar()[1].label).toBe('Shapes of the same shape (1)')
    // A shape that opens some other diagram would be changed, so it still counts.
    useDoc.getState().createSubDiagram(third)
    expect(similar()[1].label).toBe('Shapes of the same shape (1)')
    useDoc.getState().linkSubDiagram([third], diagram)
    expect(similar()[1].label).toBe('Shapes of the same shape (0)')
    expect(similar()[1].disabled).toBe(true)
  })

  it('marks removing as destructive', () => {
    useDoc.getState().createSubDiagram(id)
    expect(entry(menu(), 'Remove the diagram inside').danger).toBe(true)
  })
})

describe('connector menu', () => {
  it('edits, restyles and deletes the connector', () => {
    const a = useDoc.getState().addNode({ layerId: layer })
    const b = useDoc.getState().addNode({ layerId: layer, x: 300 })
    const e = useDoc.getState().addEdge({ source: a, target: b })!
    ui().select({ edgeIds: [e] })
    const menu = buildContextMenu({ type: 'edge', id: e }, AT)
    expect(outline(menu)).toEqual([
      EDIT_LABEL,
      'edit.options',
      '-',
      'style.reverse',
      'style.cycleDash',
      'style.cycleRouting',
      '-',
      'Delete',
    ])
    expect(entry(menu, 'style.reverse').shortcut).toBe('Shift+X')
    entry(menu, 'style.cycleDash').onSelect?.()
    entry(menu, 'style.cycleRouting').onSelect?.()
    expect(ran).toEqual(['style.cycleDash', 'style.cycleRouting'])
    expect(menuLabel({ type: 'edge', id: e })).toBe('Connector menu')
  })

  it('offers "Remove all bend points" after the two rows of the connector’s look, only while a selected connector has a bend point', async () => {
    const { connectorHandlingCommands } = await import('../../ui/connectors/handling/commands')
    const { splitDefs } = await import('../../commands/meta')
    registerCommands(splitDefs(connectorHandlingCommands()))
    const a = useDoc.getState().addNode({ layerId: layer })
    const b = useDoc.getState().addNode({ layerId: layer, x: 300 })
    const e = useDoc.getState().addEdge({ source: a, target: b })!
    ui().select({ edgeIds: [e] })
    const rows = () => outline(buildContextMenu({ type: 'edge', id: e }, AT))
    expect(rows()).not.toContain('Remove all bend points')
    useDoc.getState().apply((d) => {
      d.edges[e].waypoints = [{ x: 150, z: 60 }]
    })
    expect(rows()).toEqual([EDIT_LABEL, 'edit.options', '-', 'style.reverse', 'style.cycleDash', 'style.cycleRouting', 'Remove all bend points', '-', 'Delete'])
    entry(buildContextMenu({ type: 'edge', id: e }, AT), 'Remove all bend points').onSelect?.()
    vi.runAllTimers()
    expect(doc().edges[e].waypoints).toBeUndefined()
    expect(rows()).not.toContain('Remove all bend points')
  })

  it('offers the tidy and the arrangements where the hand is: on the stage, on a connector, on two shapes', async () => {
    const { connectorArrangeCommands } = await import('../../ui/connectors/arrange/commands')
    const { splitDefs } = await import('../../commands/meta')
    const mine = splitDefs(connectorArrangeCommands())
    registerCommands(mine)
    try {
      const a = useDoc.getState().addNode({ layerId: layer })
      const b = useDoc.getState().addNode({ layerId: layer, x: 300 })
      const e = useDoc.getState().addEdge({ source: a, target: b })!
      // The empty stage: one row that opens all three; it stands after "Zoom to fit".
      ui().select({ nodeIds: [], edgeIds: [] })
      const stage = buildContextMenu({ type: 'empty' }, AT)
      const at = outline(stage).indexOf('Zoom to fit')
      expect(outline(stage).slice(at, at + 3)).toEqual(['Zoom to fit', 'Auto arrange', '-'])
      expect(actions(entry(stage, 'Auto arrange').submenu!).map((row) => row.label)).toEqual([
        'Tidy the connectors',
        'Arrange the shapes left to right',
        'Arrange the shapes top to bottom',
        'Arrange this layer left to right',
        'Arrange this layer top to bottom',
      ])
      // A connector: the tidy of the selection, after the rows about its routing and before Delete.
      ui().select({ edgeIds: [e] })
      const one = outline(buildContextMenu({ type: 'edge', id: e }, AT))
      expect(one.indexOf('Tidy this connector')).toBeGreaterThan(one.indexOf('style.cycleRouting'))
      expect(one.slice(-3)).toEqual(['Tidy this connector', '-', 'Delete'])
      const back = useDoc.getState().addEdge({ source: b, target: a })!
      ui().select({ edgeIds: [e, back] })
      expect(everyWord(buildContextMenu({ type: 'edge', id: e }, AT))).toContain('Tidy these connectors')
      // Two shapes or more are arranged among themselves; one shape has no such row.
      ui().select({ nodeIds: [a, b], edgeIds: [] })
      const two = buildContextMenu({ type: 'node', id: a }, AT)
      expect(actions(entry(two, 'Arrange these shapes').submenu!).map((row) => row.label)).toEqual(['Left to right', 'Top to bottom'])
      ui().select({ nodeIds: [a], edgeIds: [] })
      expect(everyWord(buildContextMenu({ type: 'node', id: a }, AT))).not.toContain('Arrange these shapes')
    } finally {
      unregisterCommands(mine.map((command) => command.id))
    }
  })

  it('says where a connector goes in and comes out, for an end at a shape with a diagram inside (src/ui/inside)', () => {
    const store = useDoc.getState()
    const a = store.addNode({ layerId: layer, label: 'Source' })
    const w = store.addNode({ layerId: layer, x: 300, label: 'Pipeline' })
    const into = store.addEdge({ source: a, target: w })!
    const out = store.addEdge({ source: w, target: a })!
    // The diagram inside: two shapes that can be led to, and a zone, which cannot.
    store.createSubDiagram(w, 'Inside')
    store.enterDiagram(w)
    const inner = doc().layers[0].id
    const lint = store.addNode({ layerId: inner, label: 'Lint' })
    const build = store.addNode({ layerId: inner, x: 300, label: 'Build' })
    store.addNode({ layerId: inner, kind: 'zone', x: 600, label: 'Checks' })
    store.exitDiagram()

    ui().select({ edgeIds: [into] })
    const menu = buildContextMenu({ type: 'edge', id: into }, AT)
    // Before "Delete", with a line of its own; the rest of the menu is what it was.
    expect(outline(menu)).toEqual([EDIT_LABEL, 'edit.options', '-', 'style.reverse', 'style.cycleDash', 'style.cycleRouting', '-', 'Goes in at', '-', 'Delete'])
    const rows = entry(menu, 'Goes in at').submenu!
    expect(outline(rows)).toEqual(['Where the app chooses', '-', 'Lint', 'Build', '-', 'Open it and show me'])
    expect(entry(rows, 'Where the app chooses').checked).toBe(true)
    const steps = useDoc.getState().past.length
    entry(rows, 'Build').onSelect?.()
    expect(doc().edges[into].target.inside).toBe(build)
    expect(useDoc.getState().past.length).toBe(steps + 1)
    const again = entry(buildContextMenu({ type: 'edge', id: into }, AT), 'Goes in at').submenu!
    expect(actions(again).filter((row) => row.checked).map((row) => row.label)).toEqual(['Build'])
    entry(again, 'Where the app chooses').onSelect?.()
    expect(Object.hasOwn(doc().edges[into].target, 'inside')).toBe(false)

    // The connector that leaves the shape: "Comes out of", with what a run does when nothing is said first, and
    // under the shapes the line about the rest of the work.
    ui().select({ edgeIds: [out] })
    const leaving = entry(buildContextMenu({ type: 'edge', id: out }, AT), 'Comes out of').submenu!
    expect(outline(leaving)).toEqual(['When the inside is done', '-', 'Lint', 'Build', '-', 'Only work that ends at this shape leaves here.', '-', 'Open it and show me'])
    expect(entry(leaving, 'Only work that ends at this shape leaves here.')).toMatchObject({ disabled: true, description: 'The rest needs a connector that says nothing, or one of its own.' })
    entry(leaving, 'Lint').onSelect?.()
    expect(doc().edges[out].source.inside).toBe(lint)

    // Two connectors selected, or a connector with a shape: no such row.
    ui().select({ edgeIds: [into, out] })
    expect(everyWord(buildContextMenu({ type: 'edge', id: into }, AT))).not.toContain('Goes in at')
  })
})

describe('stage menu', () => {
  const menu = () => buildContextMenu({ type: 'empty' }, AT)

  it('is short and in a sensible order', () => {
    expect(outline(menu())).toEqual([
      'Paste',
      '-',
      'Add shape',
      'Add layer above',
      'Add layer below',
      '-',
      'Select all',
      'Zoom to fit',
      '-',
      'Export',
    ])
    expect(entry(menu(), 'Zoom to fit').shortcut).toBe('1')
    expect(menuLabel({ type: 'empty' })).toBe('Stage menu')
  })

  it('leads with the way back while the inside of a shape is open', () => {
    const outer = useDoc.getState().addNode({ layerId: layer, label: 'Orders' })
    useDoc.getState().createSubDiagram(outer, 'Order pipeline')
    useDoc.getState().enterDiagram(outer)
    expect(outline(menu()).slice(0, 3)).toEqual(['Back to “Test”', '-', 'Paste'])
    const back = entry(menu(), 'Back to “Test”')
    expect(back.shortcut).toBe('Shift+Mod+Enter')
    back.onSelect?.()
    expect(ran).toEqual(['diagram.close'])

    // One level further in, the way back leads to the diagram in between, not to the root.
    const inner = useDoc.getState().addNode({ layerId: doc().layers[0].id, label: 'Queue' })
    useDoc.getState().createSubDiagram(inner)
    useDoc.getState().enterDiagram(inner)
    expect(outline(menu())[0]).toBe('Back to “Order pipeline”')

    useDoc.getState().exitDiagram()
    useDoc.getState().exitDiagram()
    expect(outline(menu())[0]).toBe('Paste')
  })

  it('words the way back so that it fits the menu, whatever the diagram outside is called', () => {
    const outer = useDoc.getState().addNode({ layerId: layer })
    useDoc.getState().createSubDiagram(outer)
    useDoc.getState().renameDocument('Everything the order system does\nfrom checkout to delivery')
    useDoc.getState().enterDiagram(outer)
    expect(outline(menu())[0]).toBe('Back to “Everything the order system doe…”')
    // A file from elsewhere may carry no name at all: then it is the View menu's and the breadcrumb's words.
    useDoc.getState().apply((d) => {
      d.name = ' '
    })
    expect(outline(menu())[0]).toBe('Back to the diagram above')
  })

  it('offers every basic shape, with the key that inserts it', () => {
    const sub = actions(entry(menu(), 'Add shape').submenu!)
    expect(sub.map((i) => i.label)).toEqual(BASIC_KINDS.map((k) => KINDS[k].name))
    expect(sub[0].shortcut).toBe('R')
    expect(sub[1].shortcut).toBeUndefined()
  })

  it('drops the shape where the stage was clicked, snapped, selected and ready to be named', () => {
    mountFakeStage()
    const steps = useDoc.getState().past.length
    const sub = actions(entry(buildContextMenu({ type: 'empty' }, { x: 507, y: 191 }), 'Add shape').submenu!)
    sub.find((i) => i.label === KINDS.cylinder.name)!.onSelect?.()
    const added = Object.values(doc().nodes)
    expect(added).toHaveLength(1)
    // Pixel (507, 191) is world (107, −109); the grid is 20.
    expect(added[0]).toMatchObject({ kind: 'cylinder', layerId: layer, position: { x: 100, z: -100 } })
    expect(ui().selection.nodeIds).toEqual([added[0].id])
    expect(ui().editing).toEqual({ type: 'node', id: added[0].id })
    expect(useDoc.getState().past.length).toBe(steps + 1)
  })

  it('drops on the active layer’s own plane and keeps the exact spot when snapping is off', () => {
    mountFakeStage()
    const upper = useDoc.getState().addLayer({ where: 'above' })
    useUI.setState({ activeLayerId: upper })
    useDoc.getState().updateSettings({ snapToGrid: false })
    const id = addShapeAt('box', { x: 507, y: 191 })!
    expect(doc().nodes[id].layerId).toBe(upper)
    expect(doc().nodes[id].position.x).toBeCloseTo(107)
    expect(doc().nodes[id].position.z).toBeCloseTo(-109)
  })

  it('puts an armed tool down: the shape has been added', () => {
    mountFakeStage()
    ui().startPlacing({ kind: 'diamond' })
    addShapeAt('box', AT)
    expect(ui().tool).toBe('select')
    expect(ui().placing).toBeNull()
  })

  it('adds no shape to a drawing that holds as many shapes as its file may: nothing is selected, no name opens and an armed tool stays in hand', () => {
    mountFakeStage()
    useDoc.getState().setDocument(shapesNamed(LIMITS.nodes, 'a'))
    useUI.setState({ activeLayerId: doc().layers[0].id })
    ui().startPlacing({ kind: 'diamond' })

    expect(addShapeAt('box', AT)).toBeNull()

    expect(Object.keys(doc().nodes)).toHaveLength(LIMITS.nodes)
    expect(ui().selection.nodeIds).toEqual([])
    expect(ui().editing).toBeNull()
    expect(ui().tool).toBe('place')
  })

  it('says why it cannot add to a hidden or locked layer', () => {
    mountFakeStage()
    useDoc.getState().updateLayer(layer, { visible: false })
    expect(addShapeAt('box', AT)).toBeNull()
    expect(ui().toasts.at(-1)?.message).toBe('Layer 1 is hidden. Show it to add shapes to it.')
    registerCommands([fake('layer.toggleLock', ['Shift+K'])])
    useDoc.getState().updateLayer(layer, { visible: true, locked: true })
    expect(addShapeAt('box', AT)).toBeNull()
    // The way out comes with its shortcut when there is one.
    expect(ui().toasts.at(-1)?.message).toMatch(/^Layer 1 is locked\. Unlock it \(.+\) to add shapes to it\.$/)
    expect(Object.keys(doc().nodes)).toHaveLength(0)
  })

  it('does not stack the same message twice', () => {
    mountFakeStage()
    useDoc.getState().updateLayer(layer, { visible: false })
    addShapeAt('box', AT)
    addShapeAt('box', AT)
    expect(ui().toasts).toHaveLength(1)
  })

  it('adds nothing when the scene is not there to say where the click landed', () => {
    expect(addShapeAt('box', AT)).toBeNull()
    expect(Object.keys(doc().nodes)).toHaveLength(0)
    expect(ui().toasts.at(-1)?.tone).toBe('error')
  })
})
