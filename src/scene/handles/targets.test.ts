import { afterEach, describe, expect, it } from 'vitest'
import { createDocument, createEdge, createLayer, createNode } from '../../model/defaults'
import type { ArchDocument, ID, Selection } from '../../model/types'
import { isLayerInert } from '../../store/selectors'
import { useUI } from '../../store/uiStore'
import { ghostedLayerIds, resetDive, stepDive, unrevealedLayerIds } from '../layerDive'
import type { Ray3 } from './axisMath'
import { pickDropTarget } from './dropTarget'
import { layerResponds, resolveHandleTargets } from './targets'
import type { HandleContext } from './targets'

/** Two layers: `a` and `b` on the lower one (its id is `base`), `c` on `upper`; `ab` stays on the lower layer, `ac` is a riser. */
function sample(): ArchDocument {
  const doc = createDocument('t')
  doc.layers[0].id = 'base'
  doc.groundLayerId = 'base'
  const upper = createLayer('Upper', 1, 'upper')
  doc.layers.push(upper)
  for (const n of [
    createNode({ id: 'a', layerId: 'base', x: 0, z: 0 }),
    createNode({ id: 'b', layerId: 'base', x: 300, z: 0 }),
    createNode({ id: 'c', layerId: 'upper', x: 0, z: 200 }),
  ]) {
    doc.nodes[n.id] = n
  }
  for (const e of [createEdge({ id: 'ab', source: 'a', target: 'b' }), createEdge({ id: 'ac', source: 'a', target: 'c' })]) {
    doc.edges[e.id] = e
  }
  return doc
}

function ctx(over: Partial<HandleContext> = {}): HandleContext {
  return {
    tool: 'select',
    exporting: false,
    diagramTransition: null,
    editing: null,
    gesture: null,
    selection: { nodeIds: [], edgeIds: [] },
    viewMode: '2d',
    gizmo: true,
    layerInert: () => false,
    ownDrag: false,
    ...over,
  }
}

const one = { nodeIds: ['a'], edgeIds: [] }
const two = { nodeIds: ['a', 'b'], edgeIds: [] }
const upperOne = { nodeIds: ['c'], edgeIds: [] }
const acrossLayers = { nodeIds: ['a', 'c'], edgeIds: [] }
const edge = { nodeIds: [], edgeIds: ['ab'] }
const riser = { nodeIds: [], edgeIds: ['ac'] }

/** Everything but the given layers is inert: what putting those layers in focus does. */
const focusOn =
  (...layerIds: ID[]) =>
  (layerId: ID) =>
    !layerIds.includes(layerId)
/** The given layers are inert: what the dive does to the layers the camera has passed through. */
const ghosted =
  (...layerIds: ID[]) =>
  (layerId: ID) =>
    layerIds.includes(layerId)

describe('which handles to show', () => {
  it('nothing without a selection', () => {
    const doc = sample()
    expect(resolveHandleTargets(doc, ctx())).toEqual({ kind: 'none' })
  })

  it('one shape gets resize and rotate; height, lift and the gizmo only in the 3D view', () => {
    const doc = sample()
    expect(resolveHandleTargets(doc, ctx({ selection: one }))).toEqual({
      kind: 'node',
      nodeId: 'a',
      vertical: false,
      gizmo: false,
    })
    expect(resolveHandleTargets(doc, ctx({ selection: one, viewMode: '3d' }))).toEqual({
      kind: 'node',
      nodeId: 'a',
      vertical: true,
      gizmo: true,
    })
    expect(resolveHandleTargets(doc, ctx({ selection: one, viewMode: '3d', gizmo: false }))).toEqual({
      kind: 'node',
      nodeId: 'a',
      vertical: true,
      gizmo: false,
    })
  })

  it('several shapes get one gizmo, in the 3D view with the gizmo on, and nothing otherwise', () => {
    const doc = sample()
    expect(resolveHandleTargets(doc, ctx({ selection: two }))).toEqual({ kind: 'none' })
    expect(resolveHandleTargets(doc, ctx({ selection: two, viewMode: '3d', gizmo: false }))).toEqual({ kind: 'none' })
    expect(resolveHandleTargets(doc, ctx({ selection: two, viewMode: '3d' }))).toEqual({
      kind: 'several',
      nodeIds: ['a', 'b'],
    })
  })

  it('the gizmo of several shapes moves only the shapes that can be edited', () => {
    const doc = sample()
    doc.nodes.b.locked = true
    expect(resolveHandleTargets(doc, ctx({ selection: two, viewMode: '3d' }))).toEqual({ kind: 'several', nodeIds: ['a'] })
    doc.nodes.a.locked = true
    expect(resolveHandleTargets(doc, ctx({ selection: two, viewMode: '3d' }))).toEqual({ kind: 'none' })
  })

  it('one connector gets end and bend handles', () => {
    const doc = sample()
    expect(resolveHandleTargets(doc, ctx({ selection: edge }))).toEqual({ kind: 'edge', edgeId: 'ab' })
    expect(resolveHandleTargets(doc, ctx({ selection: riser }))).toEqual({ kind: 'edge', edgeId: 'ac' })
    expect(resolveHandleTargets(doc, ctx({ selection: { nodeIds: [], edgeIds: ['ab', 'ac'] } }))).toEqual({ kind: 'none' })
  })

  it('a shape selected together with connectors still gets its handles', () => {
    const doc = sample()
    const t = resolveHandleTargets(doc, ctx({ selection: { nodeIds: ['a'], edgeIds: ['ab'] } }))
    expect(t.kind).toBe('node')
  })
})

describe('one whole group', () => {
  /** `a` and `b` selected, and they are one whole group: what the question of the groups answers is handed in. */
  const whole = (over: Partial<HandleContext> = {}) => ctx({ selection: two, wholeGroup: true, ...over })

  it('gets one frame in the flat view and in the 3D view; with the gizmo on in 3D the gizmo and the handle of the heights of several stand too', () => {
    const doc = sample()
    expect(resolveHandleTargets(doc, whole())).toEqual({ kind: 'group', nodeIds: ['a', 'b'], several: false })
    expect(resolveHandleTargets(doc, whole({ gizmo: false }))).toEqual({ kind: 'group', nodeIds: ['a', 'b'], several: false })
    expect(resolveHandleTargets(doc, whole({ viewMode: '3d' }))).toEqual({ kind: 'group', nodeIds: ['a', 'b'], several: true })
    expect(resolveHandleTargets(doc, whole({ viewMode: '3d', gizmo: false }))).toEqual({ kind: 'group', nodeIds: ['a', 'b'], several: false })
  })

  it('gets it with connectors selected beside its shapes too', () => {
    expect(resolveHandleTargets(sample(), whole({ selection: { nodeIds: ['a', 'b'], edgeIds: ['ab'] } }))).toEqual({ kind: 'group', nodeIds: ['a', 'b'], several: false })
  })

  it('several shapes that are not one whole group get what they always got', () => {
    const doc = sample()
    for (const wholeGroup of [false, undefined]) {
      expect(resolveHandleTargets(doc, ctx({ selection: two, wholeGroup }))).toEqual({ kind: 'none' })
      expect(resolveHandleTargets(doc, ctx({ selection: two, wholeGroup, viewMode: '3d' }))).toEqual({ kind: 'several', nodeIds: ['a', 'b'] })
      expect(resolveHandleTargets(doc, ctx({ selection: two, wholeGroup, viewMode: '3d', gizmo: false }))).toEqual({ kind: 'none' })
    }
  })

  it('one shape gets the handles of one shape', () => {
    expect(resolveHandleTargets(sample(), ctx({ selection: one }))).toEqual({ kind: 'node', nodeId: 'a', vertical: false, gizmo: false })
  })

  it('the frame takes the selected shapes that can be changed: not a locked one, not one that is kept off the stage, and none on a layer that does not react', () => {
    const doc = sample()
    doc.nodes.b.locked = true
    expect(resolveHandleTargets(doc, whole())).toEqual({ kind: 'group', nodeIds: ['a'], several: false })
    doc.nodes.a.locked = true
    expect(resolveHandleTargets(doc, whole())).toEqual({ kind: 'none' })
    expect(resolveHandleTargets(doc, whole({ viewMode: '3d' }))).toEqual({ kind: 'none' })

    expect(resolveHandleTargets(sample(), whole({ shown: (id) => id !== 'b' }))).toEqual({ kind: 'group', nodeIds: ['a'], several: false })
    expect(resolveHandleTargets(sample(), whole({ layerInert: () => true }))).toEqual({ kind: 'none' })
  })

  it('has no frame while a picture is made, while the stage swaps diagrams, with another tool and while a text is typed', () => {
    const doc = sample()
    expect(resolveHandleTargets(doc, whole({ exporting: true }))).toEqual({ kind: 'none' })
    expect(resolveHandleTargets(doc, whole({ diagramTransition: 'entering' }))).toEqual({ kind: 'none' })
    expect(resolveHandleTargets(doc, whole({ tool: 'connect' }))).toEqual({ kind: 'none' })
    expect(resolveHandleTargets(doc, whole({ editing: { type: 'node', id: 'a' } }))).toEqual({ kind: 'none' })
  })

  it('has none under the gesture of another module, and keeps it during the drag of one of its own corners', () => {
    const doc = sample()
    for (const gesture of ['move', 'marquee', 'connect', 'resize'] as const) expect(resolveHandleTargets(doc, whole({ gesture }))).toEqual({ kind: 'none' })
    expect(resolveHandleTargets(doc, whole({ gesture: 'resize', ownDrag: true }))).toEqual({ kind: 'group', nodeIds: ['a', 'b'], several: false })
  })
})

describe('when handles stay away', () => {
  it('while exporting, with another tool, or while a label is being typed', () => {
    const doc = sample()
    expect(resolveHandleTargets(doc, ctx({ selection: one, exporting: true })).kind).toBe('none')
    expect(resolveHandleTargets(doc, ctx({ selection: one, tool: 'hand' })).kind).toBe('none')
    expect(resolveHandleTargets(doc, ctx({ selection: one, tool: 'connect' })).kind).toBe('none')
    expect(resolveHandleTargets(doc, ctx({ selection: one, tool: 'place' })).kind).toBe('none')
    expect(resolveHandleTargets(doc, ctx({ selection: one, editing: { type: 'node', id: 'a' } })).kind).toBe('none')
  })

  it('while a loop is drawn out of a connection dot', () => {
    expect(resolveHandleTargets(sample(), ctx({ selection: one, gesture: 'homeLoop' })).kind).toBe('none')
  })

  it('during another gesture, but not during their own drag or while the camera moves', () => {
    const doc = sample()
    for (const gesture of ['move', 'marquee', 'connect'] as const) {
      expect(resolveHandleTargets(doc, ctx({ selection: one, gesture })).kind).toBe('none')
    }
    expect(resolveHandleTargets(doc, ctx({ selection: one, gesture: 'move', ownDrag: true })).kind).toBe('node')
    expect(resolveHandleTargets(doc, ctx({ selection: one, gesture: 'resize', ownDrag: true })).kind).toBe('node')
    expect(resolveHandleTargets(doc, ctx({ selection: one, gesture: 'orbit' })).kind).toBe('node')
    expect(resolveHandleTargets(doc, ctx({ selection: one, gesture: 'pan' })).kind).toBe('node')
  })

  it('on a locked shape, a locked layer or a hidden layer', () => {
    const locked = sample()
    locked.nodes.a.locked = true
    expect(resolveHandleTargets(locked, ctx({ selection: one })).kind).toBe('none')

    const lockedLayer = sample()
    lockedLayer.layers[0].locked = true
    expect(resolveHandleTargets(lockedLayer, ctx({ selection: one })).kind).toBe('none')

    const hidden = sample()
    hidden.layers[0].visible = false
    expect(resolveHandleTargets(hidden, ctx({ selection: one })).kind).toBe('none')
    expect(resolveHandleTargets(hidden, ctx({ selection: edge })).kind).toBe('none')
  })

  it('on a selection that no longer exists', () => {
    const doc = sample()
    expect(resolveHandleTargets(doc, ctx({ selection: { nodeIds: ['gone'], edgeIds: [] } })).kind).toBe('none')
    expect(resolveHandleTargets(doc, ctx({ selection: { nodeIds: [], edgeIds: ['gone'] } })).kind).toBe('none')
  })
})

describe('inert layers: out of focus, or ghosted by the dive', () => {
  it('a shape on a layer that is out of focus has no handles; one on a layer in focus keeps them', () => {
    const doc = sample()
    const layerInert = focusOn('upper')
    expect(resolveHandleTargets(doc, ctx({ selection: one, layerInert })).kind).toBe('none')
    expect(resolveHandleTargets(doc, ctx({ selection: one, viewMode: '3d', layerInert })).kind).toBe('none')
    expect(resolveHandleTargets(doc, ctx({ selection: upperOne, viewMode: '3d', layerInert }))).toEqual({
      kind: 'node',
      nodeId: 'c',
      vertical: true,
      gizmo: true,
    })
  })

  it('several layers can be in focus at once', () => {
    const doc = sample()
    const layerInert = focusOn('base', 'upper')
    expect(resolveHandleTargets(doc, ctx({ selection: one, layerInert })).kind).toBe('node')
    expect(resolveHandleTargets(doc, ctx({ selection: upperOne, layerInert })).kind).toBe('node')
  })

  it('a shape on a layer the camera has dived through has no handles; the layer underneath keeps them', () => {
    const doc = sample()
    const layerInert = ghosted('upper')
    expect(resolveHandleTargets(doc, ctx({ selection: upperOne, viewMode: '3d', layerInert })).kind).toBe('none')
    expect(resolveHandleTargets(doc, ctx({ selection: one, viewMode: '3d', layerInert })).kind).toBe('node')
  })

  it('the gizmo of several shapes leaves out the shapes on inert layers, and goes when none is left', () => {
    const doc = sample()
    const view = { selection: acrossLayers, viewMode: '3d' as const }
    expect(resolveHandleTargets(doc, ctx(view))).toEqual({ kind: 'several', nodeIds: ['a', 'c'] })
    expect(resolveHandleTargets(doc, ctx({ ...view, layerInert: ghosted('upper') }))).toEqual({ kind: 'several', nodeIds: ['a'] })
    expect(resolveHandleTargets(doc, ctx({ ...view, layerInert: focusOn('upper') }))).toEqual({ kind: 'several', nodeIds: ['c'] })
    expect(resolveHandleTargets(doc, ctx({ ...view, layerInert: ghosted('base', 'upper') }))).toEqual({ kind: 'none' })
  })

  it('what "show only" has taken off the stage has no handles', () => {
    const doc = sample()
    const only = (...ids: ID[]) => (id: ID) => ids.includes(id)
    // One shape: handles when it is among the shapes shown, none when it is not.
    expect(resolveHandleTargets(doc, ctx({ selection: one, shown: only('a', 'b') })).kind).toBe('node')
    expect(resolveHandleTargets(doc, ctx({ selection: one, shown: only('b') })).kind).toBe('none')
    // Several shapes: the gizmo moves the ones that are shown, and goes when none is.
    const view = { selection: acrossLayers, viewMode: '3d' as const }
    expect(resolveHandleTargets(doc, ctx({ ...view, shown: only('c') }))).toEqual({ kind: 'several', nodeIds: ['c'] })
    expect(resolveHandleTargets(doc, ctx({ ...view, shown: only('b') }))).toEqual({ kind: 'none' })
    // A connector is on the stage only when both of its ends are.
    expect(resolveHandleTargets(doc, ctx({ selection: edge, shown: only('a', 'b') })).kind).toBe('edge')
    expect(resolveHandleTargets(doc, ctx({ selection: edge, shown: only('a') })).kind).toBe('none')
    // Nothing said about it: everything is on the stage.
    expect(resolveHandleTargets(doc, ctx({ selection: one })).kind).toBe('node')
  })

  it('a connector takes the weaker of its two ends: one end on an inert layer and its handles go', () => {
    const doc = sample()
    // Within the layer in focus: handles. Within a layer out of focus: none.
    expect(resolveHandleTargets(doc, ctx({ selection: edge, layerInert: focusOn('base') })).kind).toBe('edge')
    expect(resolveHandleTargets(doc, ctx({ selection: edge, layerInert: focusOn('upper') })).kind).toBe('none')
    // A riser between a layer that reacts and one that does not is drawn faint, so it is left alone too.
    expect(resolveHandleTargets(doc, ctx({ selection: riser, layerInert: focusOn('base') })).kind).toBe('none')
    expect(resolveHandleTargets(doc, ctx({ selection: riser, layerInert: focusOn('upper') })).kind).toBe('none')
    expect(resolveHandleTargets(doc, ctx({ selection: riser, layerInert: ghosted('upper') })).kind).toBe('none')
    expect(resolveHandleTargets(doc, ctx({ selection: riser, layerInert: focusOn('base', 'upper') })).kind).toBe('edge')
  })

  it('follows the editor: the layers in focus and the layers ghosted by the dive, as the store has them', () => {
    const doc = sample()
    const live = (selection: HandleContext['selection']) =>
      resolveHandleTargets(doc, ctx({ selection, viewMode: '3d', layerInert: isLayerInert })).kind
    expect([live(one), live(upperOne), live(riser)]).toEqual(['node', 'node', 'edge'])

    useUI.getState().setFocusLayers(['upper'])
    expect([live(one), live(upperOne), live(riser)]).toEqual(['none', 'node', 'none'])
    useUI.getState().toggleFocusLayer('base')
    expect([live(one), live(upperOne), live(riser)]).toEqual(['node', 'node', 'edge'])
    useUI.getState().setFocusLayers([])

    useUI.getState().setGhostLayers(['upper'])
    expect([live(one), live(upperOne), live(riser)]).toEqual(['node', 'none', 'none'])
    useUI.getState().setGhostLayers([])
    expect([live(one), live(upperOne), live(riser)]).toEqual(['node', 'node', 'edge'])
  })

  afterEach(() => {
    useUI.setState({ focusLayerIds: [], ghostLayerIds: [] })
  })
})

describe('reveal on zoom: a layer that has not come into view yet', () => {
  /** What the stage does in every frame: move the reveal on for where the camera is, and publish the result. */
  function lookDownFrom(doc: ArchDocument, height: number): void {
    stepDive(doc, { y: height, forwardY: -1 }, { dive: false, reveal: true }, 10)
    useUI.getState().setGhostLayers(ghostedLayerIds())
  }
  const live = (doc: ArchDocument, selection: HandleContext['selection']) =>
    resolveHandleTargets(doc, ctx({ selection, viewMode: '3d', layerInert: isLayerInert })).kind
  /** A connector end dropped straight down on the plan point (x, z). */
  const dropAt = (doc: ArchDocument, x: number, z: number) => {
    const ray: Ray3 = { origin: { x, y: 9000, z }, direction: { x: 0, y: -1, z: 0 } }
    return pickDropTarget(doc, ray, (n) => layerResponds(doc, isLayerInert, n.layerId))?.id ?? null
  }

  it('has no handles on its shapes or its connectors, and nothing a connector end can be dropped on', () => {
    const doc = sample()
    lookDownFrom(doc, 6000)
    expect(unrevealedLayerIds()).toEqual(['base'])
    // `a` and `b` are on the layer below, which is not drawn at all; `c` is on the layer in view.
    expect([one, upperOne, edge, riser].map((selection) => live(doc, selection))).toEqual(['none', 'node', 'none', 'none'])
    // The gizmo of a selection that spans both layers moves only what is in view.
    const across = ctx({ selection: acrossLayers, viewMode: '3d', layerInert: isLayerInert })
    expect(resolveHandleTargets(doc, across)).toEqual({ kind: 'several', nodeIds: ['c'] })
    expect(dropAt(doc, 300, 0)).toBeNull()
    expect(dropAt(doc, 0, 200)).toBe('c')
  })

  it('gets them all back once the camera has zoomed in far enough for it to appear', () => {
    const doc = sample()
    lookDownFrom(doc, 6000)
    lookDownFrom(doc, 260)
    expect(unrevealedLayerIds()).toEqual([])
    expect([one, upperOne, edge, riser].map((selection) => live(doc, selection))).toEqual(['node', 'node', 'edge', 'edge'])
    expect(dropAt(doc, 300, 0)).toBe('b')
  })

  afterEach(() => {
    resetDive()
    useUI.setState({ ghostLayerIds: [] })
  })
})

describe('while a shape explodes into its diagram or a diagram collapses back', () => {
  it('there are no handles of any kind, not even for a handle that was being dragged', () => {
    const doc = sample()
    for (const diagramTransition of ['entering', 'leaving'] as const) {
      expect(resolveHandleTargets(doc, ctx({ selection: one, diagramTransition })).kind).toBe('none')
      expect(resolveHandleTargets(doc, ctx({ selection: one, viewMode: '3d', diagramTransition })).kind).toBe('none')
      expect(resolveHandleTargets(doc, ctx({ selection: two, viewMode: '3d', diagramTransition })).kind).toBe('none')
      expect(resolveHandleTargets(doc, ctx({ selection: edge, diagramTransition })).kind).toBe('none')
      expect(
        resolveHandleTargets(doc, ctx({ selection: one, gesture: 'resize', ownDrag: true, diagramTransition })).kind,
      ).toBe('none')
    }
    expect(resolveHandleTargets(doc, ctx({ selection: one, diagramTransition: null })).kind).toBe('node')
  })
})

describe('connectors across layers', () => {
  it('keep their handles when one end is on a locked layer, lose them when an end is hidden', () => {
    const doc = sample()
    doc.layers[1].locked = true
    expect(resolveHandleTargets(doc, ctx({ selection: riser })).kind).toBe('edge')
    doc.layers[0].locked = true
    expect(resolveHandleTargets(doc, ctx({ selection: riser })).kind).toBe('none')
    doc.layers[0].locked = false
    doc.layers[1].locked = false
    doc.layers[1].visible = false
    expect(resolveHandleTargets(doc, ctx({ selection: riser })).kind).toBe('none')
  })

  it('a locked end does not rescue a connector whose other end is inert', () => {
    const doc = sample()
    doc.layers[1].locked = true
    expect(resolveHandleTargets(doc, ctx({ selection: riser, layerInert: ghosted('base') })).kind).toBe('none')
    expect(resolveHandleTargets(doc, ctx({ selection: riser, layerInert: ghosted('upper') })).kind).toBe('none')
  })
})

describe('layers a connector end can be dropped on', () => {
  it('are shown, not locked and not inert', () => {
    const doc = sample()
    const nothingInert = () => false
    expect(layerResponds(doc, nothingInert, 'base')).toBe(true)
    expect(layerResponds(doc, nothingInert, 'missing')).toBe(false)
    expect(layerResponds(doc, ghosted('upper'), 'base')).toBe(true)
    expect(layerResponds(doc, ghosted('upper'), 'upper')).toBe(false)
    expect(layerResponds(doc, focusOn('upper'), 'base')).toBe(false)
    doc.layers[0].locked = true
    expect(layerResponds(doc, nothingInert, 'base')).toBe(false)
    doc.layers[0].locked = false
    doc.layers[0].visible = false
    expect(layerResponds(doc, nothingInert, 'base')).toBe(false)
  })
})

describe('the picked loop', () => {
  const picked = { pickedLoopId: 'h1' }

  it('gets a handle on each of its two ends, and nothing gets them while no loop is picked', () => {
    expect(resolveHandleTargets(sample(), ctx(picked))).toEqual({ kind: 'homeLoop', loopId: 'h1' })
    expect(resolveHandleTargets(sample(), ctx({ ...picked, viewMode: '3d' }))).toEqual({ kind: 'homeLoop', loopId: 'h1' })
    expect(resolveHandleTargets(sample(), ctx()).kind).toBe('none')
    expect(resolveHandleTargets(sample(), ctx({ pickedLoopId: null })).kind).toBe('none')
  })

  it('has none while a picture is made, while the stage swaps diagrams, while a text is typed and with another tool', () => {
    const doc = sample()
    expect(resolveHandleTargets(doc, ctx({ ...picked, exporting: true })).kind).toBe('none')
    expect(resolveHandleTargets(doc, ctx({ ...picked, diagramTransition: 'entering' })).kind).toBe('none')
    expect(resolveHandleTargets(doc, ctx({ ...picked, editing: { type: 'node', id: 'a' } })).kind).toBe('none')
    for (const tool of ['hand', 'connect', 'place'] as const) expect(resolveHandleTargets(doc, ctx({ ...picked, tool })).kind).toBe('none')
  })

  it('has none under another gesture, and keeps them during the drag of one of them and while the camera moves', () => {
    const doc = sample()
    for (const gesture of ['move', 'marquee', 'connect', 'homeLoop'] as const) expect(resolveHandleTargets(doc, ctx({ ...picked, gesture })).kind).toBe('none')
    expect(resolveHandleTargets(doc, ctx({ ...picked, gesture: 'move', ownDrag: true })).kind).toBe('homeLoop')
    expect(resolveHandleTargets(doc, ctx({ ...picked, gesture: 'orbit' })).kind).toBe('homeLoop')
  })
})

describe('the handles in the film of a recording', () => {
  const doc = sample()
  const nothing: Selection = { nodeIds: [], edgeIds: [] }
  /** The film laid `laid`, and the person has in hand what `over` says. */
  const film = (laid: Selection, over: Partial<HandleContext> = {}) => resolveHandleTargets(doc, ctx({ exporting: true, filmed: true, selection: laid, ...over }))
  const frameOfA = { kind: 'node', nodeId: 'a', vertical: false, gizmo: false }
  /** The same shape in a picture of the 3D view: with what stands beside it, the handle of its height, the arrow that lifts and the move arrows. */
  const besideA = { kind: 'node', nodeId: 'a', vertical: true, gizmo: true }
  /**
   * What a person can have in hand while a film is drawn. What they hold selected is not among it: a film is
   * handed what it laid in the place of their selection (Handles.tsx, whose rows hold that).
   */
  const IN_HAND: Array<[string, Partial<HandleContext>]> = [
    ['nothing', {}],
    ['a picked loop', { pickedLoopId: 'loop-7' }],
    ['the hand tool', { tool: 'hand' }],
    ['the connect tool', { tool: 'connect' }],
    ['the tool that places a shape', { tool: 'place' }],
    ['the gizmo off', { gizmo: false }],
    ['the 3D view with the gizmo on', { viewMode: '3d', gizmo: true }],
    ['the 3D view with the gizmo off', { viewMode: '3d', gizmo: false }],
    ['a name that is typed', { editing: { type: 'node', id: 'b' } }],
    ['a text of a connector that is typed', { editing: { type: 'edge', id: 'ac' } }],
    ['a move under way', { gesture: 'move' }],
    ['a marquee under way', { gesture: 'marquee' }],
    ['a connector that is being drawn', { gesture: 'connect' }],
    ['a handle in a drag', { gesture: 'resize', ownDrag: true }],
  ]
  /** A picture of the 3D view: the view that the film laid for the picture, with whatever the person has as their switch of the move arrows. */
  const in3d = ([, person]: [string, Partial<HandleContext>]) => person.viewMode === '3d'

  it.each(IN_HAND)('are those of the one shape that the film laid, on its top face alone in a picture of the flat view and with what stands beside it in one of the 3D view, whatever the person has in hand: %s', (name, person) => {
    expect(film(one, person)).toEqual(in3d([name, person]) ? besideA : frameOfA)
  })

  it.each(IN_HAND)('one laid shape in a picture of the 3D view has the handle of its height and the move arrows beside it, whatever the person has in hand: %s', (_, person) => {
    expect(film(one, { ...person, viewMode: '3d' })).toEqual(besideA)
  })

  it.each(IN_HAND)('one laid shape in a picture of the flat view has nothing beside it, whatever the person has in hand: %s', (_, person) => {
    expect(film(one, { ...person, viewMode: '2d' })).toEqual(frameOfA)
  })

  it('one laid shape in a picture of the 3D view has no handle where it is locked, off the stage, on a layer out of focus or not held by the drawing', () => {
    const locked = sample()
    locked.nodes.a.locked = true
    expect(resolveHandleTargets(locked, ctx({ exporting: true, filmed: true, viewMode: '3d', selection: one }))).toEqual({ kind: 'none' })
    expect(film(one, { viewMode: '3d', shown: (id) => id !== 'a' })).toEqual({ kind: 'none' })
    expect(film(one, { viewMode: '3d', layerInert: (layer) => layer === 'base' })).toEqual({ kind: 'none' })
    expect(film({ nodeIds: ['gone'], edgeIds: [] }, { viewMode: '3d' })).toEqual({ kind: 'none' })
  })

  it.each(IN_HAND)('are those of the one connector that the film laid, whatever the person has in hand: %s', (_, person) => {
    expect(film(edge, person)).toEqual({ kind: 'edge', edgeId: 'ab' })
  })

  it.each(IN_HAND.filter((row) => !in3d(row)))('are the frame of the one whole group that the film laid, with no gizmo, whatever the person has in hand: %s', (_, person) => {
    expect(film(two, { wholeGroup: true, ...person })).toEqual({ kind: 'group', nodeIds: ['a', 'b'], several: false })
  })

  it.each(IN_HAND.filter(in3d))('are the frame of the one whole group that the film laid and the move arrows of several shapes, in a picture of %s', (_, person) => {
    expect(film(two, { wholeGroup: true, ...person })).toEqual({ kind: 'group', nodeIds: ['a', 'b'], several: true })
  })

  it('are those of the shape where the film laid one shape and a connector, as at work', () => {
    const both = { nodeIds: ['a'], edgeIds: ['ab'] }
    expect(film(both)).toEqual(frameOfA)
    expect(resolveHandleTargets(doc, ctx({ selection: both }))).toEqual(frameOfA)
  })

  it('are the frame round the shapes of a laid whole group that take handles alone', () => {
    expect(film(two, { wholeGroup: true, shown: (id) => id !== 'b' })).toEqual({ kind: 'group', nodeIds: ['a'], several: false })
  })

  it.each<[string, Selection, Partial<HandleContext>]>([
    ['two shapes that are no whole group', two, {}],
    ['two shapes that are no whole group, in a picture of the flat view with the switch of the move arrows off', two, { gizmo: false }],
    ['two shapes in a picture of the 3D view of which neither takes handles', two, { viewMode: '3d', shown: () => false }],
    ['a whole group of which no shape takes handles', two, { wholeGroup: true, shown: () => false }],
    ['two connectors', { nodeIds: [], edgeIds: ['ab', 'ac'] }, {}],
    ['a connector that the drawing on the stage does not hold', { nodeIds: [], edgeIds: ['gone'] }, {}],
    ['the id of a shape among the connectors', { nodeIds: [], edgeIds: ['a'] }, {}],
    ['a connector with an end on a layer out of focus', riser, { layerInert: (layer) => layer === 'upper' }],
    ['a connector with an end that show only took off the stage', edge, { shown: (id) => id !== 'b' }],
    ['nothing, though the person has a picked loop', nothing, { pickedLoopId: 'loop-7' }],
    ['a shape that the drawing on the stage does not hold', { nodeIds: ['gone'], edgeIds: [] }, {}],
    ['a shape that show only took off the stage', one, { shown: (id) => id !== 'a' }],
    ['a shape on a layer out of focus', one, { layerInert: (layer) => layer === 'base' }],
  ])('are none where the film laid %s', (_, laid, person) => {
    expect(film(laid, person)).toEqual({ kind: 'none' })
  })

  /** The switch of the move arrows as a person can have it: a film reads neither. */
  const SWITCH: Array<[string, boolean]> = [
    ['on', true],
    ['off', false],
  ]

  it.each(SWITCH)('are the move arrows of two laid shapes that are no whole group in a picture of the 3D view, with the switch of the person %s', (_, gizmo) => {
    expect(film(two, { viewMode: '3d', gizmo })).toEqual({ kind: 'several', nodeIds: ['a', 'b'] })
  })

  it.each(SWITCH)('are the frame without the move arrows for a laid whole group in a picture of the flat view, with the switch of the person %s', (_, gizmo) => {
    expect(film(two, { wholeGroup: true, viewMode: '2d', gizmo })).toEqual({ kind: 'group', nodeIds: ['a', 'b'], several: false })
  })

  it.each(SWITCH)('one laid shape in a picture of the 3D view has the handle of its height and the move arrows beside it, with the switch of the person %s', (_, gizmo) => {
    expect(film(one, { viewMode: '3d', gizmo })).toEqual(besideA)
  })

  it('the move arrows of two laid shapes are of the one that takes handles: the other is locked, on a layer out of focus or off the stage', () => {
    const locked = sample()
    locked.nodes.b.locked = true
    expect(resolveHandleTargets(locked, ctx({ exporting: true, filmed: true, viewMode: '3d', selection: two }))).toEqual({ kind: 'several', nodeIds: ['a'] })
    expect(film(acrossLayers, { viewMode: '3d', layerInert: (layer) => layer === 'upper' })).toEqual({ kind: 'several', nodeIds: ['a'] })
    expect(film(two, { viewMode: '3d', shown: (id) => id !== 'b' })).toEqual({ kind: 'several', nodeIds: ['a'] })
  })

  it('an id that the drawing on the stage does not hold is left out of the move arrows and throws nothing', () => {
    expect(film({ nodeIds: ['a', 'gone', 'b'], edgeIds: [] }, { viewMode: '3d' })).toEqual({ kind: 'several', nodeIds: ['a', 'b'] })
    expect(film({ nodeIds: ['gone', 'lost'], edgeIds: [] }, { viewMode: '3d' })).toEqual({ kind: 'none' })
  })

  it('are none for a connector with an end on a hidden layer, and for a shape on a locked layer', () => {
    const hidden = sample()
    hidden.layers[1].visible = false
    expect(resolveHandleTargets(hidden, ctx({ exporting: true, filmed: true, selection: riser }))).toEqual({ kind: 'none' })
    const locked = sample()
    locked.layers[0].locked = true
    expect(resolveHandleTargets(locked, ctx({ exporting: true, filmed: true, selection: one }))).toEqual({ kind: 'none' })
  })

  it.each(IN_HAND)('are those of the loop that the film laid as picked where it laid nothing selected, whatever the person has in hand: %s', (_, person) => {
    expect(film(nothing, { filmLoopId: 'loop-3', ...person })).toEqual({ kind: 'homeLoop', loopId: 'loop-3' })
  })

  it('are those of the shape or of the connector where the film laid one that takes handles and a picked loop: the order at work', () => {
    expect(film(one, { filmLoopId: 'loop-3' })).toEqual(frameOfA)
    expect(film(edge, { filmLoopId: 'loop-3' })).toEqual({ kind: 'edge', edgeId: 'ab' })
    expect(film({ nodeIds: [], edgeIds: ['gone'] }, { filmLoopId: 'loop-3' })).toEqual({ kind: 'homeLoop', loopId: 'loop-3' })
    expect(film(one, { filmLoopId: 'loop-3', shown: (id) => id !== 'a' })).toEqual({ kind: 'none' })
  })

  it('the loop that a film laid is read in that film alone: not at work, and not in a capture that is no such film', () => {
    expect(resolveHandleTargets(doc, ctx({ filmLoopId: 'loop-3' }))).toEqual({ kind: 'none' })
    expect(resolveHandleTargets(doc, ctx({ filmLoopId: 'loop-3', pickedLoopId: 'loop-7' }))).toEqual({ kind: 'homeLoop', loopId: 'loop-7' })
    expect(resolveHandleTargets(doc, ctx({ exporting: true, filmLoopId: 'loop-3' }))).toEqual({ kind: 'none' })
  })

  it('are none in a capture that is no such film, whatever is handed in as selected', () => {
    for (const selection of [one, edge, two]) {
      expect(resolveHandleTargets(doc, ctx({ exporting: true, selection, wholeGroup: true }))).toEqual({ kind: 'none' })
      expect(resolveHandleTargets(doc, ctx({ exporting: true, filmed: false, selection, wholeGroup: true }))).toEqual({ kind: 'none' })
      expect(resolveHandleTargets(doc, ctx({ exporting: true, selection, viewMode: '3d', gizmo: true }))).toEqual({ kind: 'none' })
    }
  })
})
