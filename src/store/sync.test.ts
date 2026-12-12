import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { homeLoopsOf } from '../model/homeLoop'
import { useDoc } from './docStore'
import { startStoreSync } from './sync'
import { useUI } from './uiStore'

const doc = () => useDoc.getState()
const ui = () => useUI.getState()
let stop: () => void

/** Three layers bottom → top, a shape on each, and a connector from the middle one to the top one. */
function threeLayers() {
  doc().newDocument('Sync')
  const bottom = doc().doc.layers[0].id
  const middle = doc().addLayer({ where: 'above' })
  const top = doc().addLayer({ where: 'above' })
  const a = doc().addNode({ layerId: bottom })
  const b = doc().addNode({ layerId: middle })
  const c = doc().addNode({ layerId: top })
  const bc = doc().addEdge({ source: b, target: c })!
  return { bottom, middle, top, a, b, c, bc }
}

beforeEach(() => {
  useUI.setState({
    selection: { nodeIds: [], edgeIds: [] },
    hoveredNodeId: null,
    hoveredEdgeId: null,
    editing: null,
    focusLayerIds: [],
    ghostLayerIds: [],
    pinnedLayerId: null,
    shownNodeIds: null,
    soloRestore: null,
    diagramTransition: null,
    activeLayerId: '',
  })
  doc().newDocument('Sync')
  stop = startStoreSync()
})
afterEach(() => stop())

describe('store sync', () => {
  it('keeps the active layer valid when its layer is deleted', () => {
    const { top, bottom } = threeLayers()
    ui().setActiveLayer(top)
    doc().removeLayer(top)
    expect(doc().doc.layers.some((l) => l.id === ui().activeLayerId)).toBe(true)
    expect(ui().activeLayerId).toBe(bottom)
  })

  it('drops selected things that no longer exist', () => {
    const { a, b, bc } = threeLayers()
    ui().select({ nodeIds: [a, b], edgeIds: [bc] })
    doc().removeNodes([b])
    expect(ui().selection).toEqual({ nodeIds: [a], edgeIds: [] })
  })

  it('lets go of what is selected on a layer that an undo locks or hides again', () => {
    const { middle, top, a, b, c, bc } = threeLayers()
    // locked, unlocked, a shape on it selected, and the unlocking undone: the layer is locked with its shape selected
    doc().updateLayer(middle, { locked: true })
    doc().updateLayer(middle, { locked: false })
    ui().select({ nodeIds: [a, b], edgeIds: [bc] })
    ui().setEditing({ type: 'node', id: b })
    doc().undo()
    expect(doc().doc.layers.find((l) => l.id === middle)?.locked).toBe(true)
    // the connector still has an end on a layer one can work on, so it stays
    expect(ui().selection).toEqual({ nodeIds: [a], edgeIds: [bc] })
    expect(ui().editing).toBeNull()

    // hiding the layer of its other end takes the connector out of reach as well
    ui().select({ nodeIds: [a, c], edgeIds: [bc] })
    doc().updateLayer(top, { visible: false })
    expect(ui().selection).toEqual({ nodeIds: [a], edgeIds: [] })
  })

  it('leaves a selection on a layer that was locked all along to whoever made it', () => {
    const { middle, a, b } = threeLayers()
    doc().updateLayer(middle, { locked: true })
    ui().select({ nodeIds: [a, b] })
    doc().updateNode(a, { label: 'Moved on' })
    expect(ui().selection.nodeIds).toEqual([a, b])
  })

  it('leaves a selection on a layer that was a ghost all along to whoever made it while another layer comes back, and lets go of it when its layer fades again', () => {
    const { middle, top, c } = threeLayers()
    ui().setGhostLayers([top, middle])
    // a going by the finder: a shape on a faded layer that the camera's move brings back
    ui().select({ nodeIds: [c] })
    // the fade gives the layers back a frame apart: the other one first
    ui().setGhostLayers([top])
    expect(ui().selection.nodeIds).toEqual([c])
    ui().setGhostLayers([])
    expect(ui().selection.nodeIds).toEqual([c])
    ui().setGhostLayers([top])
    expect(ui().selection.nodeIds).toEqual([])
  })

  it('leaves the layer in hand on a layer that was a ghost all along while another layer comes back, and moves it on when that layer fades again', () => {
    const { middle, top, c } = threeLayers()
    ui().setGhostLayers([top, middle])
    // a going by the finder: a shape on a faded layer is selected and its layer is in hand
    ui().select({ nodeIds: [c] })
    ui().setActiveLayer(top)
    // the fade gives the layers back a frame apart: the other one first
    ui().setGhostLayers([top])
    expect(ui().activeLayerId).toBe(top)
    ui().setGhostLayers([])
    expect(ui().activeLayerId).toBe(top)
    ui().setGhostLayers([top])
    expect(ui().activeLayerId).toBe(middle)
  })

  it('leaves a selection on a layer that was out of focus all along while another layer joins the focus', () => {
    const { bottom, middle, c } = threeLayers()
    ui().setFocusLayers([bottom])
    ui().select({ nodeIds: [c] })
    ui().toggleFocusLayer(middle)
    expect(ui().selection.nodeIds).toEqual([c])
  })

  it('ends the renaming of the open diagram when another diagram comes onto the stage', () => {
    const { a } = threeLayers()
    doc().createSubDiagram(a)
    doc().enterDiagram(a)
    ui().setRenamingDiagram(true)
    doc().exitDiagram()
    expect(ui().renamingDiagram).toBe(false)
  })

  it('moves the active layer into the focus set and lets go of what is out of focus', () => {
    const { bottom, middle, top, a, b, c, bc } = threeLayers()
    ui().setActiveLayer(bottom)
    ui().select({ nodeIds: [a, b, c], edgeIds: [bc] })
    ui().setFocusLayers([middle])
    expect(ui().activeLayerId).toBe(middle)
    // the connector reaches the top layer, which is out of focus
    expect(ui().selection).toEqual({ nodeIds: [b], edgeIds: [] })
    ui().toggleFocusLayer(top)
    expect(ui().focusLayerIds).toEqual([middle, top])
    // the active layer was already in focus, so it stays put; turning focus off does not move it either
    expect(ui().activeLayerId).toBe(middle)
    ui().setFocusLayers([])
    expect(ui().activeLayerId).toBe(middle)
  })

  it('when the active layer fades under the camera, carries on with the highest layer still solid', () => {
    const { middle, top, c, b } = threeLayers()
    ui().setActiveLayer(top)
    ui().select({ nodeIds: [c, b] })
    ui().setGhostLayers([top])
    expect(ui().activeLayerId).toBe(middle)
    expect(ui().selection.nodeIds).toEqual([b])
    // a quiet move: the layer the camera carried the user to is not one they picked
    expect(ui().pinnedLayerId).toBe(top)
  })

  it('puts the displaced layer back as the active one when it is solid again', () => {
    const { bottom, middle, top } = threeLayers()
    ui().setActiveLayer(top)
    ui().setGhostLayers([top])
    ui().setGhostLayers([top, middle])
    expect(ui().activeLayerId).toBe(bottom)
    // coming back up one layer is not enough: the layer the user chose is still a ghost
    ui().setGhostLayers([top])
    expect(ui().activeLayerId).toBe(bottom)
    ui().setGhostLayers([])
    expect(ui().activeLayerId).toBe(top)
    // and it is given back once, not held on to
    ui().setActiveLayer(middle)
    ui().setGhostLayers([top])
    ui().setGhostLayers([])
    expect(ui().activeLayerId).toBe(middle)
  })

  it('leaves the active layer where the user put it when they picked another layer meanwhile', () => {
    const { bottom, middle, top } = threeLayers()
    ui().setActiveLayer(top)
    ui().setGhostLayers([top])
    expect(ui().activeLayerId).toBe(middle)
    ui().setActiveLayer(bottom)
    ui().setGhostLayers([])
    expect(ui().activeLayerId).toBe(bottom)

    // picking the very layer the fade moved them to counts as well (the pin is what changes)
    ui().setActiveLayer(top)
    ui().setPinnedLayer(null)
    ui().setGhostLayers([top])
    expect(ui().activeLayerId).toBe(middle)
    ui().setActiveLayer(middle)
    ui().setGhostLayers([])
    expect(ui().activeLayerId).toBe(middle)
  })

  it('does not give the displaced layer back while it is out of focus, hidden or gone', () => {
    const { bottom, middle, top } = threeLayers()
    ui().setActiveLayer(top)
    ui().setGhostLayers([top])
    doc().updateLayer(top, { visible: false })
    ui().setGhostLayers([])
    expect(ui().activeLayerId).toBe(middle)
    // that was its one chance: it is not sprung on the user later
    doc().updateLayer(top, { visible: true })
    ui().setGhostLayers([bottom])
    ui().setGhostLayers([])
    expect(ui().activeLayerId).toBe(middle)

    ui().setActiveLayer(top)
    ui().setGhostLayers([top])
    ui().setFocusLayers([bottom])
    ui().setGhostLayers([])
    expect(ui().activeLayerId).toBe(bottom)
    ui().setFocusLayers([])
    expect(ui().activeLayerId).toBe(bottom)
  })

  it('never moves the active layer while a shape is exploding or collapsing, and catches up afterwards', () => {
    const { middle, top, c } = threeLayers()
    ui().setActiveLayer(top)
    ui().select({ nodeIds: [c] })
    ui().setDiagramTransition('leaving')
    ui().setGhostLayers([top])
    expect(ui().activeLayerId).toBe(top)
    expect(ui().selection.nodeIds).toEqual([c])
    ui().setGhostLayers([])
    ui().setDiagramTransition(null)
    expect(ui().activeLayerId).toBe(top)

    // a layer that is still a ghost when the transition ends is left then, and given back when it returns
    ui().setDiagramTransition('entering')
    ui().setGhostLayers([top])
    ui().setDiagramTransition(null)
    expect(ui().activeLayerId).toBe(middle)
    expect(ui().selection.nodeIds).toEqual([c])
    ui().setGhostLayers([])
    expect(ui().activeLayerId).toBe(top)
  })

  it('undoing "Add layer" goes back to the layer the user was on, above or below', () => {
    const { bottom, middle, top } = threeLayers()
    ui().setActiveLayer(top)
    const added = doc().addLayer({ relativeTo: top, where: 'above' })
    ui().setActiveLayer(added)
    doc().undo()
    expect(ui().activeLayerId).toBe(top)

    // a layer added below: the one underneath the removed layer is not where the user was
    ui().setActiveLayer(middle)
    const below = doc().addLayer({ relativeTo: middle, where: 'below' })
    ui().setActiveLayer(below)
    doc().undo()
    expect(ui().activeLayerId).toBe(middle)
    expect(ui().activeLayerId).not.toBe(bottom)
  })

  it('falls back to a neighbour of the layer that went, the one below first', () => {
    const { bottom, middle, top } = threeLayers()
    // nothing is known about where the user was before
    useUI.setState({ activeLayerId: middle })
    useUI.setState({ activeLayerId: top })
    doc().removeLayer(middle)
    doc().removeLayer(top)
    expect(ui().activeLayerId).toBe(bottom)
    doc().undo()
    doc().undo()
    useUI.setState({ activeLayerId: bottom })
    useUI.setState({ activeLayerId: middle })
    doc().removeLayer(bottom)
    doc().removeLayer(middle)
    expect(ui().activeLayerId).toBe(top)
  })

  it('keeps focus on when the layer in focus is taken back by an undo', () => {
    const { middle } = threeLayers()
    ui().setActiveLayer(middle)
    ui().setFocusLayers([middle])
    const added = doc().addLayer({ relativeTo: middle, where: 'above' })
    ui().setActiveLayer(added)
    ui().setFocusLayers([added])
    doc().undo()
    expect(ui().activeLayerId).toBe(middle)
    expect(ui().focusLayerIds).toEqual([middle])
  })

  it('forgets focus, ghosts and the selection when another diagram comes onto the stage', () => {
    const { middle, b } = threeLayers()
    ui().setFocusLayers([middle])
    ui().select({ nodeIds: [b] })
    doc().createSubDiagram(b)
    doc().enterDiagram(b)
    expect(ui().focusLayerIds).toEqual([])
    expect(ui().selection.nodeIds).toEqual([])
    expect(doc().doc.layers.some((l) => l.id === ui().activeLayerId)).toBe(true)
    expect(doc().exitDiagram()).toBe(b)
    expect(doc().doc.layers.some((l) => l.id === ui().activeLayerId)).toBe(true)
  })

  it('a visit to the diagram inside a shape comes back to the layers as they were', () => {
    const { bottom, middle, top, b } = threeLayers()
    ui().setActiveLayer(top)
    ui().setFocusLayers([top, middle])
    const restore = { [bottom]: true, [middle]: true, [top]: true }
    ui().setSoloRestore(restore)
    doc().createSubDiagram(b)
    doc().enterDiagram(b)
    expect(ui().focusLayerIds).toEqual([])
    expect(ui().soloRestore).toBeNull()
    expect(ui().pinnedLayerId).toBeNull()
    expect(ui().activeLayerId).toBe(doc().doc.layers[0].id)
    doc().exitDiagram()
    expect(ui().activeLayerId).toBe(top)
    expect(ui().pinnedLayerId).toBe(top)
    expect(ui().focusLayerIds).toEqual([top, middle])
    expect(ui().soloRestore).toEqual(restore)
    expect(ui().selection.nodeIds).toEqual([])
  })

  it('remembers how the inner diagram was left as well', () => {
    const { b } = threeLayers()
    doc().createSubDiagram(b)
    doc().enterDiagram(b)
    const inner = doc().doc.layers[0].id
    const upper = doc().addLayer({ where: 'above' })
    ui().setActiveLayer(upper)
    ui().setFocusLayers([upper])
    doc().exitDiagram()
    doc().enterDiagram(b)
    expect(ui().activeLayerId).toBe(upper)
    expect(ui().focusLayerIds).toEqual([upper])
    expect(inner).not.toBe(upper)
  })

  it('puts back only what still holds, and nothing from another document', () => {
    const { middle, top, b } = threeLayers()
    ui().setActiveLayer(top)
    ui().setFocusLayers([top])
    ui().setSoloRestore({ [top]: true, [middle]: true })
    doc().createSubDiagram(b)
    doc().enterDiagram(b)
    // the layer is removed from the diagram underneath while the inner one is open (another tab, an agent)
    useDoc.setState((s) => {
      const trail = (s.doc.trail ?? []).map((frame) => ({ ...frame, layers: frame.layers.filter((l) => l.id !== top) }))
      return { doc: { ...s.doc, trail } }
    })
    doc().exitDiagram()
    expect(doc().doc.layers.some((l) => l.id === top)).toBe(false)
    expect(doc().doc.layers.some((l) => l.id === ui().activeLayerId)).toBe(true)
    expect(ui().focusLayerIds).toEqual([])
    expect(ui().soloRestore).toBeNull()

    const again = threeLayers()
    ui().setActiveLayer(again.top)
    doc().createSubDiagram(again.b)
    doc().enterDiagram(again.b)
    doc().newDocument('Another')
    expect(ui().activeLayerId).toBe(doc().doc.groundLayerId)
    expect(ui().focusLayerIds).toEqual([])
  })
})

describe('store sync: a picked loop', () => {
  /** Two layers, a shape on each and a third beside the first, with a loop from the first to the second, picked. */
  function picked() {
    doc().newDocument('Sync')
    const bottom = doc().doc.layers[0].id
    const top = doc().addLayer({ where: 'above' })
    const a = doc().addNode({ layerId: bottom })
    const b = doc().addNode({ layerId: top })
    const c = doc().addNode({ layerId: bottom })
    const loop = doc().addHomeLoop({ home: a, end: b })!
    useUI.setState({ viewMode: '2d', presenting: false })
    ui().pickHomeLoop(loop)
    return { bottom, top, a, b, c, loop }
  }
  const pick = () => ui().pickedHomeLoopId
  afterEach(() => useUI.setState({ viewMode: '2d', presenting: false, pickedHomeLoopId: null }))

  it('a pick stays through a change that leaves its loop in reach', () => {
    const { a, c, top, loop } = picked()
    doc().updateNode(a, { position: { x: 40 } })
    doc().removeItems([c], [])
    doc().updateLayer(top, { locked: true })
    expect(pick()).toBe(loop)
  })

  it('a pick stands when the view turns to 3D and back', () => {
    const { loop } = picked()
    useUI.setState({ viewMode: '3d' })
    expect(pick()).toBe(loop)
    useUI.setState({ viewMode: '2d' })
    expect(pick()).toBe(loop)
  })

  it('a pick is let go when its loop or a shape of it goes, and when presenting begins', () => {
    const lost: Record<string, (made: ReturnType<typeof picked>) => void> = {
      'the loop is removed': ({ loop }) => doc().removeHomeLoop(loop),
      'the loop is taken back by Undo': () => doc().undo(),
      'a shape of it is removed': ({ b }) => doc().removeItems([b], []),
      'a layer of it is hidden': ({ top }) => doc().updateLayer(top, { visible: false }),
      'both its layers are locked': ({ bottom, top }) => {
        doc().updateLayer(bottom, { locked: true })
        doc().updateLayer(top, { locked: true })
      },
      'a layer of it goes out of focus': ({ bottom }) => useUI.setState({ focusLayerIds: [bottom] }),
      'a layer of it turns to a ghost': ({ top }) => useUI.setState({ ghostLayerIds: [top] }),
      'a shape of it is taken off the stage': ({ a, c }) => useUI.setState({ shownNodeIds: [a, c] }),
      'presenting begins': () => useUI.setState({ presenting: true }),
      'the diagram inside a shape opens': ({ c }) => {
        doc().createSubDiagram(c)
        doc().enterDiagram(c)
      },
      'another document comes': () => doc().newDocument('Another'),
    }
    for (const [what, happens] of Object.entries(lost)) {
      const made = picked()
      expect(pick(), what).toBe(made.loop)
      happens(made)
      expect(pick(), what).toBeNull()
    }
  })

  it('another document that has a loop of the same id does not take the pick over', () => {
    const { loop } = picked()
    const same = structuredClone(doc().doc)
    doc().setDocument({ ...same, id: 'another' })
    expect(homeLoopsOf(doc().doc).map((one) => one.id)).toEqual([loop])
    expect(pick()).toBeNull()
  })
})

describe('store sync: show only', () => {
  it('lets go of what is selected, hovered or edited once it is no longer shown', () => {
    const { a, b, c, bc } = threeLayers()
    ui().select({ nodeIds: [a, b, c], edgeIds: [bc] })
    ui().setHovered({ nodeId: a, edgeId: bc })
    ui().setEditing({ type: 'node', id: a })
    ui().showOnly([b, c])
    expect(ui().selection).toEqual({ nodeIds: [b, c], edgeIds: [bc] })
    expect(ui().hoveredNodeId).toBeNull()
    expect(ui().hoveredEdgeId).toBe(bc)
    expect(ui().editing).toBeNull()
    // a connector needs both of its ends on the stage
    ui().setEditing({ type: 'edge', id: bc })
    ui().showOnly([b])
    expect(ui().selection).toEqual({ nodeIds: [b], edgeIds: [] })
    expect(ui().hoveredEdgeId).toBeNull()
    expect(ui().editing).toBeNull()
    // showing everything again brings nothing back by itself, and takes nothing away
    ui().showOnly(null)
    expect(ui().selection).toEqual({ nodeIds: [b], edgeIds: [] })
  })

  it('leaves the active layer alone, even when nothing on it is shown', () => {
    const { top, a } = threeLayers()
    ui().setActiveLayer(top)
    ui().showOnly([a])
    expect(ui().activeLayerId).toBe(top)
  })

  it('drops shapes that are gone from the set, and shows everything when none is left', () => {
    const { a, b } = threeLayers()
    ui().showOnly([a, b])
    doc().removeNodes([a])
    expect(ui().shownNodeIds).toEqual([b])
    doc().removeNodes([b])
    expect(ui().shownNodeIds).toBeNull()
  })

  it('shapes that arrive while only some are shown join them', () => {
    const { bottom, a, b } = threeLayers()
    ui().showOnly([a])
    const drawn = doc().addNode({ layerId: bottom })
    expect(ui().shownNodeIds).toEqual([a, drawn])
    // taking it back and bringing it back again keeps it in sight; what was hidden stays hidden
    doc().undo()
    expect(ui().shownNodeIds).toEqual([a])
    doc().redo()
    expect(ui().shownNodeIds).toEqual([a, drawn])
    expect(ui().shownNodeIds).not.toContain(b)
  })

  it('is cleared when another diagram comes onto the stage', () => {
    const { a, b } = threeLayers()
    ui().showOnly([a, b])
    doc().createSubDiagram(b)
    doc().enterDiagram(b)
    expect(ui().shownNodeIds).toBeNull()
    doc().exitDiagram()
    expect(ui().shownNodeIds).toBeNull()
  })
})

describe('store sync: who holds "show only" (docs/design/ai-factory-spec.md, 5.1)', () => {
  it('keeps the holder while some shapes are left, and nobody holds the set once everything is shown again', () => {
    const { a, b } = threeLayers()
    ui().showOnly([a, b], 'story')
    doc().removeNodes([a])
    expect(ui().shownNodeIds).toEqual([b])
    expect(ui().shownBy).toBe('story')
    doc().removeNodes([b])
    expect(ui().shownNodeIds).toBeNull()
    expect(ui().shownBy).toBeNull()
  })

  it('a shape that arrives joins the set and leaves it with whoever held it', () => {
    const { bottom, a } = threeLayers()
    ui().showOnly([a], 'story')
    const drawn = doc().addNode({ layerId: bottom })
    expect(ui().shownNodeIds).toEqual([a, drawn])
    expect(ui().shownBy).toBe('story')
  })

  it('nobody holds it when another diagram comes onto the stage', () => {
    const { a, b } = threeLayers()
    ui().showOnly([a, b], 'story')
    doc().createSubDiagram(b)
    doc().enterDiagram(b)
    expect(ui().shownNodeIds).toBeNull()
    expect(ui().shownBy).toBeNull()
  })
})

describe('store sync: presenting ends (2.8)', () => {
  /** Presenting as `factory.present` starts it: the interface hidden first, then the flag. */
  const present = (): void => {
    useUI.setState({ appMode: 'factory', showUI: true, presenting: false })
    ui().setShowUI(false)
    ui().setPresenting(true)
  }
  afterEach(() => useUI.setState({ appMode: 'factory', showUI: true, presenting: false }))

  it('when the interface is shown again', () => {
    present()
    expect(ui().presenting).toBe(true)
    ui().setShowUI(true)
    expect(ui().presenting).toBe(false)
  })

  it('when the interface changes, either way: AI factory is left, or Basic is', () => {
    present()
    useUI.setState({ appMode: 'basic' })
    expect(ui().presenting).toBe(false)
    expect(ui().appMode).toBe('basic')
    // Basic presents its own slides: opening AI factory ends that too.
    ui().setShowUI(false)
    ui().setPresenting(true)
    expect(ui()).toMatchObject({ presenting: true, appMode: 'basic' })
    useUI.setState({ appMode: 'factory' })
    expect(ui().presenting).toBe(false)
    expect(ui().appMode).toBe('factory')
  })

  it('and goes on through everything else: another view, the selection, a change to the diagram', () => {
    const { a } = threeLayers()
    present()
    ui().setFactoryView('story')
    ui().setFactoryView('build')
    ui().select({ nodeIds: [a] })
    doc().removeNodes([a])
    ui().setShowUI(false)
    expect(ui().presenting).toBe(true)
  })

  it('turns nothing on: showing the interface while nothing is presented is just that', () => {
    useUI.setState({ appMode: 'factory', showUI: false, presenting: false })
    ui().setShowUI(true)
    expect(ui().presenting).toBe(false)
    useUI.setState({ appMode: 'basic' })
    expect(ui().presenting).toBe(false)
  })
})
