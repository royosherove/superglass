// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { parseArtwork, registerShapeTheme, serializeArtwork } from '../art'
import { defaultShapeTheme } from '../art/registry'
import robot from '../art/testing/robot.svg?raw'
import { LOOKS, shapeIntoLook } from '../look/palette'
import { CONCEPTS, DEFAULT_EDGE_STYLE } from '../model/defaults'
import { connectDefaults, defaultLinkRole, LINK_ROLE_STYLE } from '../model/factory'
import { FIXTURE_PHASES, phasesFixture } from '../model/phasesFixture'
import type { NodeItem } from '../model/types'
import type { ShapeParts } from '../solid/parts'
import { nameRoom } from '../scene/nodes/labelLayout'
import { useDoc } from '../store/docStore'
import { whileTheStoreRefuses } from '../store/testing/refuses'
import { useUI } from '../store/uiStore'
import { scaledFontSize, SHAPE_TEXT_SIZE } from '../model/textSize'
import { readAgain, READ_AS_WRITTEN } from '../testing/readAgain'
import { addConnectedShape, addPickedShape, canAddConnected, connectInOrder, connectSelection, ledToFrom, shapeAsPicked } from './connectedShape'
import { registerAllCommands } from './defs'
import { connectorsFrom, doc, edge, LONG_NAME, LONG_NAME_CUT, node, resetApp, select, toasts, ui } from './defs/testkit'
import { runCommand } from './registry'

vi.mock('../export', async () => (await import('./defs/standIns')).exportStandIn())
vi.mock('../persistence', async () => (await import('./defs/standIns')).persistenceStandIn())
vi.mock('../scene/interaction', async () => (await import('./defs/standIns')).interactionStandIn())

beforeAll(() => registerAllCommands())
beforeEach(() => {
  resetApp()
})

const steps = () => useDoc.getState().past.length
const undo = () => useDoc.getState().undo()
/** The edge that ends at the given shape. */
const edgeInto = (id: string) => Object.values(doc().edges).find((e) => e.target.nodeId === id)!

describe('a shape picked for a drawing that says a size for the text on its shapes', () => {
  it('is made at the usual size of its kind in the share of the drawing, a shape of a person’s own too', () => {
    const layerId = doc().layers[0].id
    const picked = () => [shapeAsPicked({ kind: 'box' }, layerId), shapeAsPicked({ own: { kind: 'person', label: 'Mine' } }, layerId)].map((shape) => shape.style.fontSize)
    const usual = picked()
    useDoc.getState().setShapeTextSize(20)
    expect(picked()).toEqual(usual.map((size) => scaledFontSize(size, SHAPE_TEXT_SIZE, 20)))
    expect(picked()[0]).toBe(20)
  })
})

describe('adding a connected shape', () => {
  it('needs exactly one selected shape', () => {
    expect(canAddConnected()).toBe(false)
    expect(addConnectedShape('right')).toBeNull()
    select(['a', 'b'])
    expect(canAddConnected()).toBe(false)
    select([], ['ab'])
    expect(canAddConnected()).toBe(false)
    select(['c'])
    expect(canAddConnected()).toBe(true)
  })

  it('adds a shape of the same kind and look, one gap away, with its default label', () => {
    useDoc.getState().updateNode('c', { size: { height: 120 }, style: { fill: '#ff6b63' } })
    select(['c'])
    const id = addConnectedShape('right')!
    expect(node(id)).toMatchObject({
      kind: 'cylinder',
      layerId: 'base',
      label: 'Database',
      // c is 120 wide at x = 480: its edge at 540, a gap of 80, half the new shape's width.
      position: { x: 680, z: 0 },
      size: { width: 120, depth: 120, height: 120 },
    })
    expect(node(id).style).toEqual(node('c').style)
  })

  it('gives the new shape no property that this build does not know', () => {
    // Laid past the types on the style itself, as a file of a newer build lays it.
    useDoc.getState().apply((draft) => {
      Object.assign(draft.nodes.c.style, { gloss: 0.4 })
    })
    select(['c'])
    const id = addConnectedShape('right')!
    expect(node(id).style).not.toHaveProperty('gloss')
    expect(node(id).style.fill).toBe(node('c').style.fill)
    expect(node('c').style).toHaveProperty('gloss', 0.4)
  })

  it('gives the connector to the new shape no property that this build does not know', () => {
    // In Basic the new connector takes all of the look of the one that it continues.
    useUI.setState({ appMode: 'basic' })
    useDoc.getState().apply((draft) => {
      Object.assign(draft.edges.bc.style, { gloss: 0.4 })
    })
    select(['c'])
    const id = addConnectedShape('right')!
    expect(edgeInto(id).style).not.toHaveProperty('gloss')
    expect(edge('bc').style).toHaveProperty('gloss', 0.4)
  })

  it('gives the new shape the glow of its source', () => {
    useDoc.getState().apply((draft) => {
      draft.nodes.c.style.glow = 0.4
    })
    select(['c'])
    const id = addConnectedShape('right')!
    expect(node(id).style.glow).toBe(0.4)
  })

  it('gives the connector to the new shape the glow of the one that it continues', () => {
    // In Basic the new connector takes all of the look of the one that it continues.
    useUI.setState({ appMode: 'basic' })
    useDoc.getState().apply((draft) => {
      draft.edges.bc.style.glow = 0.4
    })
    select(['c'])
    const id = addConnectedShape('right')!
    expect(edgeInto(id).style.glow).toBe(0.4)
  })

  it('connects the selected shape to the new one, on the sides that face each other', () => {
    select(['c'])
    const east = addConnectedShape('right')!
    expect(edgeInto(east)).toMatchObject({ source: { nodeId: 'c', side: 'e' }, target: { nodeId: east, side: 'w' } })
    select(['c'])
    const west = addConnectedShape('left')!
    expect(edgeInto(west)).toMatchObject({ source: { nodeId: 'c', side: 'w' }, target: { nodeId: west, side: 'e' } })
    select(['c'])
    const north = addConnectedShape('up')!
    expect(edgeInto(north)).toMatchObject({ source: { nodeId: 'c', side: 'n' }, target: { nodeId: north, side: 's' } })
    expect(node(north).position).toEqual({ x: 480, z: -200 })
    select(['c'])
    const south = addConnectedShape('down')!
    expect(edgeInto(south)).toMatchObject({ source: { nodeId: 'c', side: 's' }, target: { nodeId: south, side: 'n' } })
    expect(node(south).position).toEqual({ x: 480, z: 200 })
  })

  it('selects the new shape and starts editing its text', () => {
    select(['c'])
    const id = addConnectedShape('right')!
    expect(ui().selection).toEqual({ nodeIds: [id], edgeIds: [] })
    expect(ui().editing).toEqual({ type: 'node', id })
    expect(ui().tool).toBe('select')
  })

  it('is one undo step', () => {
    select(['c'])
    const before = steps()
    addConnectedShape('right')
    expect(steps()).toBe(before + 1)
    undo()
    expect(Object.keys(doc().nodes)).toHaveLength(4)
    expect(Object.keys(doc().edges)).toHaveLength(2)
  })

  it('builds a chain when repeated, and a fan when the source is selected again', () => {
    select(['c'])
    const first = addConnectedShape('right')!
    const second = addConnectedShape('right')!
    expect(edgeInto(second).source.nodeId).toBe(first)
    expect(node(second).position.x).toBeGreaterThan(node(first).position.x)
    // Back to c: its right-hand slot is taken, so the next one becomes a sibling below it.
    select(['c'])
    const sibling = addConnectedShape('right')!
    expect(node(sibling).position).toEqual({ x: node(first).position.x, z: 160 })
    expect(edgeInto(sibling).source.nodeId).toBe('c')
  })

  it('continues the look of the connector that arrives at the source', () => {
    useUI.setState({ appMode: 'basic' })
    select(['b'])
    const id = addConnectedShape('down')!
    // b is reached by the dashed, curved, blue connector from a.
    expect(edgeInto(id)).toMatchObject({ routing: 'curved', style: { dash: 'dashed', color: '#2f5fd0' } })
    expect(edgeInto(id).style).toEqual(edge('ab').style)
  })

  it('follows a concept: its label, not its flow role', () => {
    // Any concept that makes its shapes send data, such as a user or a trigger.
    const concept = CONCEPTS.find((c) => c.sim?.role === 'source') ?? CONCEPTS[0]
    const first = useDoc.getState().addNode({ id: 'first', concept: concept.id, layerId: 'top', x: 0, z: 0 })
    select([first])
    const id = addConnectedShape('right')!
    expect(node(id)).toMatchObject({ kind: concept.kind, concept: concept.id, label: concept.label })
    expect(node(id).style).toEqual(node(first).style)
    expect(node(id).sim).toBeUndefined()
  })

  it('follows a shape made of a picture of its own with another made of the same picture', () => {
    const artSvg = serializeArtwork(parseArtwork(robot).artwork!)
    const first = useDoc.getState().addNode({ id: 'first', artSvg, label: 'Robot', layerId: 'top', x: 0, z: 0, style: { fill: '#ff6b63' } })
    select([first])
    const id = addConnectedShape('right')!
    // The same picture, size and colour; the caption is the new shape's to fill in.
    expect(node(id)).toMatchObject({ kind: 'art', artSvg, label: '', size: node(first).size })
    expect(node(id).style).toEqual(node(first).style)
    expect('art' in node(id)).toBe(false)
    expect(ui().editing).toEqual({ type: 'node', id })
  })

  it('follows a shape of parts with another of the same parts, which reads back as it was drawn', () => {
    const parts: ShapeParts = { superglass: 'shape/1', parts: [{ is: 'box', at: [0, 0.5, 0], size: [1, 1, 1], opacity: 0.4 }] }
    const first = useDoc.getState().addNode({ id: 'first', parts, label: 'Kiosk', layerId: 'top', x: 0, z: 0 })
    select([first])
    const id = addConnectedShape('right')!
    expect(node(id)).toMatchObject({ kind: 'art', parts: node(first).parts, partsLook: [{ part: 1, opacity: 0.4 }], size: node(first).size })
    expect(readAgain(doc())).toMatchObject(READ_AS_WRITTEN)
  })

  it('follows a concept drawn by a shape theme with the same concept in the same theme', () => {
    registerShapeTheme({ id: 'toys', name: 'Toys', description: '' }, { slack: robot })
    useDoc.getState().setShapeTheme('toys')
    const first = useDoc.getState().addNode({ id: 'first', concept: 'slack', layerId: 'top', x: 0, z: 0 })
    expect(node(first)).toMatchObject({ kind: 'art', art: 'toys/slack' })
    for (const where of ['right', 'below'] as const) {
      select([first])
      const id = addConnectedShape(where)!
      expect(node(id), where).toMatchObject({ kind: 'art', art: 'toys/slack', concept: 'slack', label: 'Slack', size: node(first).size })
      expect(node(id).style).toEqual(node(first).style)
    }
    // The new shapes belong to the theme as much as the first: all three change with it.
    useDoc.getState().setShapeTheme('classic')
    const slacks = Object.values(doc().nodes).filter((n) => n.concept === 'slack')
    expect(slacks.map((n) => n.kind)).toEqual(['roundedBox', 'roundedBox', 'roundedBox'])
  })

  it('follows a picture with a plain box rather than a copy of the picture', () => {
    const picture = useDoc.getState().addNode({ id: 'pic', kind: 'image', layerId: 'top', imageSrc: 'data:image/png;base64,AA' })
    select([picture])
    const id = addConnectedShape('right')!
    expect(node(id).kind).toBe('roundedBox')
    expect(node(id).imageSrc).toBeUndefined()
  })

  it('the plain box that follows a picture comes at the text size that the drawing says for its shapes', () => {
    useDoc.getState().setShapeTextSize(20)
    const picture = useDoc.getState().addNode({ id: 'pic', kind: 'image', layerId: 'top', imageSrc: 'data:image/png;base64,AA' })
    select([picture])
    expect(node(addConnectedShape('right')!).style.fontSize).toBe(20)
  })

  it('in 3D asks for no shape on a layer above the top one that the drawing did not take', () => {
    useUI.setState({ viewMode: '3d' })
    select([useDoc.getState().addNode({ layerId: 'top', x: 0, z: 0 })])
    let added: string | null = 'unasked'

    const asked = whileTheStoreRefuses(() => (added = addConnectedShape('above')))

    expect(added).toBeNull()
    expect(asked).toBe(1)
  })

  it('in 3D goes to the layer above, directly over its source, and makes that layer active', () => {
    useUI.setState({ viewMode: '3d' })
    select(['c'])
    const before = steps()
    const id = addConnectedShape('above')!
    expect(node(id)).toMatchObject({ layerId: 'mid', position: { x: 480, z: 0 }, kind: 'cylinder' })
    expect(edgeInto(id)).toMatchObject({ source: { nodeId: 'c', side: 'up' }, target: { nodeId: id, side: 'down' } })
    expect(ui().activeLayerId).toBe('mid')
    expect(steps()).toBe(before + 1)
  })

  it.each(['above', 'below'] as const)(
    'in the flat view of AI factory stands to the right of its source on the layer %s, joined side to side, so that nothing hides a shape or a name',
    (where) => {
      select(['c'])
      const id = addConnectedShape(where)!
      // Every layer lies in one plane on the screen there: where "Add connected shape to the right" puts a shape.
      expect(node(id).layerId).not.toBe('base')
      expect(node(id).position).toEqual({ x: 680, z: 0 })
      expect(edgeInto(id)).toMatchObject({ source: { nodeId: 'c', side: 'e' }, target: { nodeId: id, side: 'w' } })
    },
  )

  it('in the flat view of AI factory steps clear of the next shape in its source’s line, which is on another layer', () => {
    select(['a'])
    const id = addConnectedShape('above')!
    // b stands to the right of a on the base layer: the new shape of the layer above fans out down the screen.
    expect(node(id).layerId).toBe('mid')
    expect(node(id).position.x).toBe(node('b').position.x)
    expect(node(id).position.z).toBeGreaterThanOrEqual((node(id).size.depth + node('b').size.depth) / 2)
  })

  it('in the flat view of Basic goes directly over its source, as it always did', () => {
    useUI.setState({ appMode: 'basic' })
    select(['c'])
    expect(node(addConnectedShape('above')!)).toMatchObject({ layerId: 'mid', position: { x: 480, z: 0 } })
  })

  it('moves aside on the other layer when the spot over the source is taken', () => {
    useUI.setState({ viewMode: '3d' })
    select(['a'])
    const id = addConnectedShape('above')!
    // m sits directly over a.
    expect(node(id).layerId).toBe('mid')
    expect(node(id).position).not.toEqual({ x: 0, z: 0 })
  })

  it('creates the layer below when the stack ends there, all as one undo step', () => {
    useUI.setState({ viewMode: '3d' })
    select(['a'])
    const before = steps()
    const id = addConnectedShape('below')!
    expect(doc().layers).toHaveLength(4)
    expect(doc().layers[1].id).toBe('base')
    expect(node(id).layerId).toBe(doc().layers[0].id)
    expect(ui().activeLayerId).toBe(doc().layers[0].id)
    expect(edgeInto(id)).toMatchObject({ source: { side: 'down' }, target: { side: 'up' } })
    expect(steps()).toBe(before + 1)
    undo()
    expect(doc().layers.map((l) => l.id)).toEqual(['base', 'mid', 'top'])
    expect(node(id)).toBeUndefined()
  })

  it('shows a hidden neighbour layer, and refuses a locked one', () => {
    useDoc.getState().updateLayer('mid', { visible: false })
    select(['c'])
    const id = addConnectedShape('above')!
    expect(doc().layers[1].visible).toBe(true)
    expect(node(id).layerId).toBe('mid')
    useDoc.getState().updateLayer('top', { locked: true })
    select([id])
    const count = Object.keys(doc().nodes).length
    expect(addConnectedShape('above')).toBeNull()
    expect(Object.keys(doc().nodes)).toHaveLength(count)
    expect(toasts().at(-1)).toMatch(/^Top is locked/)
  })

  it('says a locked neighbour layer of a long name by its first thirty-nine letters and the ellipsis', () => {
    useDoc.getState().updateLayer('mid', { name: LONG_NAME, locked: true })
    select(['c'])
    expect(addConnectedShape('above')).toBeNull()
    expect(toasts().at(-1)).toMatch(new RegExp(`^${LONG_NAME_CUT} is locked\\. Unlock it`))
  })

  it('takes the layer it lands on into focus, so both ends of the new connector stay lit', () => {
    ui().setFocusLayers(['base'])
    select(['c'])
    const id = addConnectedShape('above')!
    expect(ui().focusLayerIds).toEqual(['base', 'mid'])
    expect(ui().activeLayerId).toBe('mid')
    // The new shape is in focus, so it stays selected and its text is being edited.
    expect(ui().selection.nodeIds).toEqual([id])
    expect(ui().editing).toEqual({ type: 'node', id })
    // A layer that had to be made for it joins the focus as well.
    select(['a'])
    const below = addConnectedShape('below')!
    expect(ui().focusLayerIds).toEqual(['base', 'mid', node(below).layerId])
    // On the same layer, and without focus, nothing about focus changes.
    select([below])
    addConnectedShape('right')
    expect(ui().focusLayerIds).toHaveLength(3)
    ui().setFocusLayers([])
    select(['c'])
    addConnectedShape('above')
    expect(ui().focusLayerIds).toEqual([])
  })

  it('runs from the insert.connected commands', () => {
    select(['c'])
    expect(runCommand('insert.connected.east')).toBe(true)
    expect(Object.keys(doc().nodes)).toHaveLength(5)
    expect(ui().editing?.type).toBe('node')
    select([])
    expect(runCommand('insert.connected.east')).toBe(false)
  })
})

describe('a second copy added after the same shape, under a first copy whose name has four lines', () => {
  /** An agent drawn as a picture with its name under it, a copy to its right with that long name, and a second copy. */
  function twoCopies(): { first: NodeItem; second: NodeItem } {
    useDoc.getState().setShapeTheme(defaultShapeTheme())
    useDoc.getState().addNode({ id: 'agent', concept: 'agent', layerId: 'base', x: 0, z: 400 })
    select(['agent'])
    const first = addConnectedShape('right')!
    useDoc.getState().updateNode(first, { label: 'Triage agent for every incoming customer request of the day' })
    ui().setEditing(null)
    select(['agent'])
    const second = addConnectedShape('right')!
    return { first: node(first), second: node(second) }
  }

  it('in AI factory stands clear of that name, as a picked shape does', () => {
    const { first, second } = twoCopies()
    expect(second.position.x).toBe(first.position.x)
    expect(second.position.z - second.size.depth / 2).toBeGreaterThan(first.position.z + nameRoom(first)!.bottom)
  })

  it('in Basic stands one slot under the first and on its name, as it always did', () => {
    useUI.setState({ appMode: 'basic' })
    const { first, second } = twoCopies()
    expect(second.position.x).toBe(first.position.x)
    expect(second.position.z - second.size.depth / 2).toBeLessThan(first.position.z + nameRoom(first)!.bottom)
  })
})

describe('connecting the selection', () => {
  it('joins the shapes in selection order and skips pairs that are joined already', () => {
    select(['a', 'b', 'm'])
    expect(connectSelection()).toBe(1)
    const added = Object.values(doc().edges).find((e) => !['ab', 'bc'].includes(e.id))!
    expect(edge(added.id)).toMatchObject({ source: { nodeId: 'b' }, target: { nodeId: 'm' } })
    expect(connectSelection()).toBe(0)
  })
})

describe('connecting shapes in a given order', () => {
  it('joins a pair from the first to the second in one undo step, and leaves the selection as it was', () => {
    select(['a'])
    const before = steps()
    expect(connectInOrder(['c', 'a'])).toBe(1)
    expect(connectorsFrom('c', 'a')).toHaveLength(1)
    expect(steps()).toBe(before + 1)
    expect(ui().selection.nodeIds).toEqual(['a'])
  })

  it('leaves a pair alone that is joined in that direction already, and joins it the other way round', () => {
    expect(connectInOrder(['a', 'b'])).toBe(0)
    expect(connectInOrder(['b', 'a'])).toBe(1)
  })

  it('joins a pair once, though it is named twice', () => {
    expect(connectInOrder(['c', 'a', 'c', 'a'])).toBe(2)
    expect(connectorsFrom('c', 'a')).toHaveLength(1)
    expect(connectorsFrom('a', 'c')).toHaveLength(1)
  })

  it('passes over a shape that is not in the open diagram', () => {
    expect(connectInOrder(['a', 'gone', 'c'])).toBe(1)
    expect(connectorsFrom('a', 'c')).toHaveLength(1)
  })

  it('says which shapes a connector already leads to from one', () => {
    expect([...ledToFrom(doc(), 'a')]).toEqual(['b'])
    expect([...ledToFrom(doc(), 'c')]).toEqual([])
  })

  it.each(['factory', 'basic'] as const)('in %s walks the diagram’s connectors no more often for four pairs than for one', (appMode) => {
    /** How often the connectors of the diagram are listed while the given shapes are joined, on the small document afresh. */
    const walks = (ids: string[]): number => {
      resetApp()
      ui().setAppMode(appMode)
      let listed = 0
      const edges = new Proxy(doc().edges, { ownKeys: (target) => ((listed += 1), Reflect.ownKeys(target)) })
      useDoc.setState({ doc: { ...doc(), edges } })
      expect(connectInOrder(ids)).toBe(ids.length - 1)
      return listed
    }
    expect(walks(['c', 'a', 'm', 'b', 'm'])).toBe(walks(['c', 'a']))
  })
})

/**
 * docs/design/ai-factory-spec.md, 3.2 ("When a connector is made in AI factory"; before it, point 9 of section
 * 11 of ai-factory-core.md): every way of making a connector gives it `connectDefaults` once, in the same edit:
 * its role's look, and its data flow off when it is a use or a relation. These two continue the colour, the
 * opacity and the routing of a connector already at the source, and take dash, width and arrowheads from the role.
 */
describe('a connector made by a command in the AI factory interface', () => {
  const basic = () => useUI.setState({ appMode: 'basic' })
  const add = (id: string, concept: string, x: number) => useDoc.getState().addNode({ id, concept, layerId: 'top', x, z: 0 })
  /** The connector from one shape to another. */
  const between = (source: string, target: string) => connectorsFrom(source, target)[0]
  const lookOf = (role: keyof typeof LINK_ROLE_STYLE) => ({ ...DEFAULT_EDGE_STYLE, ...LINK_ROLE_STYLE[role] })

  it('continues the colour, the opacity and the routing of the one at the source, and looks like a hand-off', () => {
    // b is reached by the dashed, curved, blue connector from a, which is also thick, faint and has two arrowheads.
    useDoc.getState().apply((draft) => void Object.assign(draft.edges.ab.style, { width: 6, opacity: 0.5, arrowStart: 'arrow' }))
    select(['b'])
    const id = addConnectedShape('down')!
    expect(edgeInto(id).routing).toBe('curved')
    expect(edgeInto(id).style).toEqual({ ...lookOf('flow'), color: '#2f5fd0', opacity: 0.5 })
    // What the connector is stays unsaid: it goes on following the rules.
    expect(edgeInto(id).factory).toBeUndefined()
  })

  it('looks like a call to a model and like “uses” to a computer, whatever the one it continues looks like', () => {
    add('agent', 'ephemeral-agent', 0)
    add('model', 'bedrock', 240)
    add('computer', 'computer', 480)
    useDoc.getState().addEdge({ id: 'am', source: 'agent', target: 'model', style: { color: '#ff6b63', dash: 'dotted', width: 4 } })
    // A model added after a model: the connector ends at a model that hands no work on, so it is a call.
    select(['model'])
    const model = addConnectedShape('right')!
    expect(node(model).concept).toBe('bedrock')
    expect(edgeInto(model).style).toEqual({ ...lookOf('call'), color: '#ff6b63' })
    expect(edgeInto(model).style.width).toBe(1.75)
    // A computer added after a computer: "uses", dashed with a dot at its end.
    select(['computer'])
    const computer = addConnectedShape('right')!
    expect(edgeInto(computer).style).toEqual(lookOf('uses'))
    expect(edgeInto(computer).style).toMatchObject({ dash: 'dashed', arrowEnd: 'dot' })
  })

  it('gives the look in the same edit: one undo takes the shape and its connector away', () => {
    add('model', 'bedrock', 240)
    select(['model'])
    const before = steps()
    const id = addConnectedShape('right')!
    expect(steps()).toBe(before + 1)
    undo()
    expect(node(id)).toBeUndefined()
    expect(Object.values(doc().edges).some((e) => e.target.nodeId === id)).toBe(false)
  })

  it('makes a relation that carries data between two shapes that both stay out of a run, each in one undo step: a shape added with its connector, “Connect the selection” and a pair joined in order', () => {
    add('gull', 'threat-actor', 0)
    add('reef', 'threat-asset', 240)
    add('buoy', 'threat-control', 480)
    const made: Array<() => ReturnType<typeof between>> = [
      () => (select(['gull']), edgeInto(addConnectedShape('down')!)),
      () => (select(['gull', 'reef']), connectSelection(), between('gull', 'reef')),
      () => (connectInOrder(['reef', 'buoy']), between('reef', 'buoy')),
    ]
    for (const make of made) {
      const before = steps()
      const joint = make()
      expect(steps()).toBe(before + 1)
      expect(defaultLinkRole(doc(), joint)).toBe('link')
      expect(joint.style).toEqual(lookOf('link'))
      expect('flow' in joint, 'nothing is stored about its data flow').toBe(false)
      expect(joint.factory).toBeUndefined()
    }
  })

  it('makes a relation with one end in a run with its data flow off, as before', () => {
    add('gull', 'threat-actor', 0)
    add('agent', 'ephemeral-agent', 240)
    select(['gull', 'agent'])
    expect(connectSelection()).toBe(1)
    expect(defaultLinkRole(doc(), between('gull', 'agent'))).toBe('link')
    expect(between('gull', 'agent').flow).toEqual({ enabled: false })
  })

  it('gives each connector of “Connect the selection” the look of what it is', () => {
    add('agent', 'ephemeral-agent', 0)
    add('model', 'bedrock', 240)
    add('computer', 'computer', 480)
    add('pr', 'pull-request', 720)
    select(['agent', 'model'])
    expect(connectSelection()).toBe(1)
    select(['agent', 'computer'])
    expect(connectSelection()).toBe(1)
    select(['agent', 'pr'])
    const before = steps()
    expect(connectSelection()).toBe(1)
    expect(steps()).toBe(before + 1)
    expect(between('agent', 'model').style).toEqual(lookOf('call'))
    expect(between('agent', 'computer').style).toEqual(lookOf('uses'))
    expect(between('agent', 'pr').style).toEqual(lookOf('flow'))
    expect(between('agent', 'model').factory).toBeUndefined()
  })

  it('asks what each connector is of the diagram with all the new connectors in it', () => {
    add('agent', 'ephemeral-agent', 0)
    add('reviewer', 'reviewer', 240)
    add('pr', 'pull-request', 480)
    add('agent2', 'ephemeral-agent', 0)
    add('reviewer2', 'reviewer', 240)
    // An agent that asks a reviewer who hands nothing on: a call.
    select(['agent2', 'reviewer2'])
    expect(connectSelection()).toBe(1)
    expect(between('agent2', 'reviewer2').style).toEqual(lookOf('call'))
    // Agent, then a reviewer, then the pull request, joined in one go: a line of hand-offs.
    select(['agent', 'reviewer', 'pr'])
    expect(connectSelection()).toBe(2)
    expect(between('agent', 'reviewer').style).toEqual(lookOf('flow'))
    expect(between('reviewer', 'pr').style).toEqual(lookOf('flow'))
  })

  it('gives a connector that reads otherwise once another is made the look of what it is now, in the same undo step (the lead’s addenda 29 o and 36)', () => {
    add('agent', 'ephemeral-agent', 0)
    add('reviewer', 'reviewer', 240)
    add('merge', 'merge-queue', 480)
    // Drawn left to right. The agent asks a reviewer who hands nothing on: thin, as a call.
    select(['agent', 'reviewer'])
    expect(connectSelection()).toBe(1)
    expect(defaultLinkRole(doc(), between('agent', 'reviewer'))).toBe('call')
    expect(between('agent', 'reviewer').style).toEqual(lookOf('call'))
    // The reviewer hands on to the merge: the first connector is a hand-off now, and looks it.
    const before = steps()
    select(['reviewer', 'merge'])
    expect(connectSelection()).toBe(1)
    expect(steps()).toBe(before + 1)
    expect(defaultLinkRole(doc(), between('agent', 'reviewer'))).toBe('flow')
    expect(between('agent', 'reviewer').style).toEqual(lookOf('flow'))
    expect(between('reviewer', 'merge').style).toEqual(lookOf('flow'))
    // Nothing is stored of what either is.
    expect(between('agent', 'reviewer').factory).toBeUndefined()
    // One undo takes the new connector away and the first is thin again.
    undo()
    expect(between('reviewer', 'merge')).toBeUndefined()
    expect(between('agent', 'reviewer').style).toEqual(lookOf('call'))
  })

  it('does the same when the shape that hands on is added with “Add a connected shape”, and leaves a look a person chose alone', () => {
    add('agent', 'ephemeral-agent', 0)
    add('reviewer', 'reviewer', 240)
    add('agent2', 'ephemeral-agent', 0)
    add('reviewer2', 'reviewer', 240)
    for (const pair of [['agent', 'reviewer'], ['agent2', 'reviewer2']]) {
      select(pair)
      expect(connectSelection()).toBe(1)
    }
    // The second call was made dotted and red by a person: it is theirs from then on.
    useDoc.getState().apply((draft) => void Object.assign(draft.edges[between('agent2', 'reviewer2').id].style, { dash: 'dotted', color: '#ff6b63' }))
    const mine = { ...between('agent2', 'reviewer2').style }
    // A shape after each reviewer: both calls are hand-offs now.
    select(['reviewer'])
    const next = addConnectedShape('right')!
    select(['reviewer2'])
    addConnectedShape('right')
    expect(defaultLinkRole(doc(), between('agent', 'reviewer'))).toBe('flow')
    expect(defaultLinkRole(doc(), between('agent2', 'reviewer2'))).toBe('flow')
    expect(between('agent', 'reviewer').style).toEqual(lookOf('flow'))
    expect(between('agent2', 'reviewer2').style).toEqual(mine)
    // In the same undo step as the shape and its connector.
    select([next])
    undo()
    undo()
    expect(node(next)).toBeUndefined()
    expect(between('agent', 'reviewer').style).toEqual(lookOf('call'))
  })

  it('turns the data flow off for a use and a relation, and leaves it on for a hand-off and a call', () => {
    add('agent', 'ephemeral-agent', 0)
    add('model', 'bedrock', 240)
    add('computer', 'computer', 480)
    add('pr', 'pull-request', 720)
    useDoc.getState().addNode({ id: 'remark', kind: 'note', layerId: 'top', x: 960, z: 0 })
    // "Add a connected shape" from a computer an agent uses: the new use is dashed with a dot, its data flow off.
    select(['agent', 'computer'])
    expect(connectSelection()).toBe(1)
    select(['computer'])
    const computer = addConnectedShape('right')!
    expect(edgeInto(computer).style).toMatchObject({ dash: 'dashed', arrowEnd: 'dot' })
    expect(edgeInto(computer).flow).toEqual({ enabled: false })
    expect(between('agent', 'computer').flow).toEqual({ enabled: false })
    // A note takes no part in a run: a connector to it is a relation, dotted, with no arrowhead and no data flow.
    select(['agent', 'remark'])
    expect(connectSelection()).toBe(1)
    expect(between('agent', 'remark').style).toEqual(lookOf('link'))
    expect(between('agent', 'remark').flow).toEqual({ enabled: false })
    // A call and a hand-off carry data in Basic as they always did: nothing is written about their flow.
    select(['agent', 'model'])
    expect(connectSelection()).toBe(1)
    select(['agent', 'pr'])
    expect(connectSelection()).toBe(1)
    expect(between('agent', 'model').flow).toBeUndefined()
    expect(between('agent', 'pr').flow).toBeUndefined()
    // No role is stored on any of them: each goes on being read from the drawing, and a use stays a use.
    for (const target of ['computer', 'remark', 'model', 'pr']) expect(between('agent', target).factory, target).toBeUndefined()
    expect(defaultLinkRole(doc(), between('agent', 'computer'))).toBe('uses')
    expect(defaultLinkRole(doc(), edgeInto(computer))).toBe('uses')
    expect(defaultLinkRole(doc(), between('agent', 'remark'))).toBe('link')
  })

  it('is what `connectDefaults` answers for the diagram as it will be: the one function every way of making a connector asks', () => {
    add('agent', 'ephemeral-agent', 0)
    add('computer', 'computer', 480)
    add('model', 'bedrock', 240)
    for (const target of ['computer', 'model']) {
      select(['agent', target])
      expect(connectSelection()).toBe(1)
      const made = between('agent', target)
      // Asked again of the diagram it is now in, as it was made (the default look, data flow untouched).
      const asMade = { ...made, style: { ...DEFAULT_EDGE_STYLE }, flow: undefined }
      const answer = connectDefaults(doc(), asMade)
      expect(made.style, target).toEqual(answer.style)
      expect(made.flow, target).toEqual(answer.flow)
    }
  })

  it('makes its one undo step take the data flow away with the connector', () => {
    add('agent', 'ephemeral-agent', 0)
    add('computer', 'computer', 480)
    select(['agent', 'computer'])
    const before = steps()
    expect(connectSelection()).toBe(1)
    expect(steps()).toBe(before + 1)
    undo()
    expect(between('agent', 'computer')).toBeUndefined()
  })

  it('changes nothing in Basic: the whole look of the one at the source, and a plain connector between the selected', () => {
    basic()
    add('agent', 'ephemeral-agent', 0)
    add('model', 'bedrock', 240)
    add('computer', 'computer', 480)
    useDoc.getState().addEdge({ id: 'am', source: 'agent', target: 'model', style: { color: '#ff6b63', dash: 'dotted', width: 4 } })
    select(['model'])
    const model = addConnectedShape('right')!
    expect(edgeInto(model).style).toEqual(edge('am').style)
    select(['agent', 'computer'])
    expect(connectSelection()).toBe(1)
    expect(between('agent', 'computer').style).toEqual(DEFAULT_EDGE_STYLE)
    // Nor does an older connector take another look when a new one changes what it would be in a run.
    const older = { ...between('agent', 'computer').style }
    select(['computer', 'model'])
    connectSelection()
    expect(between('agent', 'computer').style).toEqual(older)
    // And its data flow is never turned off there: packets travel a new connector as they always did.
    expect(between('agent', 'computer').flow).toBeUndefined()
    expect(edgeInto(model).flow).toBeUndefined()
    select(['computer'])
    const computer = addConnectedShape('right')!
    expect(edgeInto(computer).flow).toBeUndefined()
    expect(edgeInto(computer).style).toEqual(DEFAULT_EDGE_STYLE)
  })
})

describe('what the keys add while a phase is in hand', () => {
  const { today: TODAY, pilot: PILOT } = FIXTURE_PHASES
  const takeInHand = (phase: string | null) => useDoc.getState().setPhaseForNew(phase)

  beforeEach(() => {
    resetApp(phasesFixture())
    takeInHand(PILOT)
  })
  // The phase in hand is the store's and no drawing's: a new drawing does not put it down.
  afterEach(() => takeInHand(null))

  it('a shape added beside the selected one while a phase is in hand comes in with it, and so does its connector', () => {
    select(['n_ticket'])
    const added = addConnectedShape('down')!
    expect(node(added).phase).toBe(PILOT)
    expect(edgeInto(added).phase).toBe(PILOT)
  })

  it('a shape picked from the list and dropped beside the selected one comes in with the phase in hand, and so does its connector', () => {
    select(['n_ticket'])
    const picked = addPickedShape({ concept: 'reviewer' }, 'l_line')!
    expect(node(picked).phase).toBe(PILOT)
    expect(edgeInto(picked).phase).toBe(PILOT)
  })

  it('the connectors of “Connect the selected shapes” come in with the phase in hand', () => {
    select(['n_ticket', 'n_review', 'n_production'])
    expect(connectSelection()).toBe(2)
    expect(connectorsFrom('n_ticket', 'n_review')[0].phase).toBe(PILOT)
    expect(connectorsFrom('n_review', 'n_production')[0].phase).toBe(PILOT)
  })

  it('with no phase in hand, and with the first in hand, what the keys add is there from the first phase', () => {
    for (const inHand of [null, TODAY]) {
      takeInHand(inHand)
      select(['n_ticket'])
      const added = addConnectedShape('down')!
      expect(node(added)).not.toHaveProperty('phase')
      expect(edgeInto(added)).not.toHaveProperty('phase')
      expect(connectInOrder([added, 'n_production'])).toBe(1)
      expect(connectorsFrom(added, 'n_production')[0]).not.toHaveProperty('phase')
    }
  })
})

describe.each(LOOKS)('while the drawing is in the look "%s"', (look) => {
  const PICKS = [{ kind: 'box' }, { kind: 'note' }, { kind: 'zone' }, { concept: 'database' }, { own: { kind: 'box', label: 'Mine', style: { fill: '#c0ffee' } } }] as const

  it('a shape that is picked comes in the look, and the one that is picked for a connector lands in it in one step', () => {
    const layerId = doc().layers[0].id
    const plain = PICKS.map((spec) => shapeAsPicked(spec, layerId))
    useDoc.getState().setDrawingLook(look)
    expect(PICKS.map((spec) => shapeAsPicked(spec, layerId).style)).toEqual(plain.map((shape) => shapeIntoLook(shape, doc().settings).style))
    select(['b'])
    const before = steps()
    const id = addPickedShape({ kind: 'box' }, layerId)!
    expect([node(id).style, steps()]).toEqual([shapeIntoLook(plain[0], doc().settings).style, before + 1])
  })

  it('a shape that is made like its source has the style of its source to the letter, with what is kept beside it, and out of the look both are as with no look', () => {
    select(['a'])
    const twin = node(addConnectedShape('right')!).style
    undo()
    useDoc.getState().setDrawingLook(look)
    select(['a'])
    const id = addConnectedShape('right')!
    expect(node(id).style).toEqual(node('a').style)
    useDoc.getState().setDrawingLook('none')
    expect([node(id).style, node('a').style]).toEqual([twin, twin])
  })
})
