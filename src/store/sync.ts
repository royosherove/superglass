import { scenariosOf } from '../model/factory'
import { homeLoopResponds, homeLoopsOf } from '../model/homeLoop'
import type { ArchDocument, EdgeItem, ID } from '../model/types'
import { useDoc } from './docStore'
import { isLayerInert, isNodeShown } from './selectors'
import { useUI } from './uiStore'
import type { EditingTarget, UIState } from './uiStore'

type UIPatch = Partial<ReturnType<typeof useUI.getState>>

/** How the user had a diagram's layers set up when it last left the stage, to put back when it returns. */
interface LayerMemory {
  activeLayerId: ID
  pinnedLayerId: ID | null
  focusLayerIds: ID[]
  soloRestore: Record<ID, boolean> | null
}

/** The layers a change hid or locked: shown and unlocked before it, not both after. Null when there are none. */
function layersShutBy(before: ArchDocument, doc: ArchDocument): Set<ID> | null {
  if (before.layers === doc.layers) return null
  const wasOpen = new Set(before.layers.filter((l) => l.visible && !l.locked).map((l) => l.id))
  const shut = doc.layers.filter((l) => (!l.visible || l.locked) && wasOpen.has(l.id)).map((l) => l.id)
  return shut.length > 0 ? new Set(shut) : null
}

/**
 * The pointer's rule for a connector, as far as hiding and locking go (scene/interaction/rules.ts): both ends on
 * layers that are shown, and at least one of them on a layer that is not locked.
 */
function connectorInReach(doc: ArchDocument, edge: EdgeItem): boolean {
  const layerOf = (nodeId: ID) => doc.layers.find((l) => l.id === doc.nodes[nodeId]?.layerId)
  const a = layerOf(edge.source.nodeId)
  const b = layerOf(edge.target.nodeId)
  return !!a && !!b && a.visible && b.visible && (!a.locked || !b.locked)
}

/**
 * Whether the picked loop is still there to be picked: a loop of the open diagram within the pointer's reach, in
 * either view, and not in front of a room, where no mark of the editor is drawn.
 */
function pickStands(doc: ArchDocument, ui: Pick<UIState, 'pickedHomeLoopId' | 'presenting'>): boolean {
  return !ui.presenting && loopInReach(doc, ui.pickedHomeLoopId)
}

/** Whether the open diagram has a loop of this id within the pointer's reach: one that is drawn and takes a press. */
function loopInReach(doc: ArchDocument, id: ID | null): boolean {
  const loop = homeLoopsOf(doc).find((one) => one.id === id)
  return loop !== undefined && homeLoopResponds(doc, loop, isLayerInert, isNodeShown)
}

/** The key a diagram's layer set-up is remembered under: its id, or '' for the root diagram. */
function diagramKey(doc: ArchDocument): string {
  return doc.openDiagramId ?? ''
}

/** True of a layer that is out of focus or a ghost in a state of the interface: what is on it cannot be touched. */
const inertIn =
  (ui: Pick<UIState, 'focusLayerIds' | 'ghostLayerIds'>) =>
  (layerId: ID): boolean =>
    (ui.focusLayerIds.length > 0 && !ui.focusLayerIds.includes(layerId)) || ui.ghostLayerIds.includes(layerId)

/**
 * Keeps UI state consistent with the document after any change (including undo/redo and loading a file):
 * - drops selected / hovered / edited ids that no longer exist, or that "show only" has taken off the stage
 * - lets go of a picked loop that is gone or out of the pointer's reach, when another diagram or document comes
 *   onto the stage and when presenting begins: Delete never removes a loop that nobody sees marked; it stays
 *   picked when the view turns
 * - lets go of what is selected or being edited on a layer that the change hid or locked (an undo, a redo, the
 *   API, an agent: the layers panel and the layer keys do the same for their own changes)
 * - makes sure the active layer exists: when its layer goes (undoing "Add layer", say) work carries on with
 *   the layer the user was on before it, else a neighbour, else the ground layer
 * - when the fade moves the active layer off a ghosted layer, remembers the layer it displaced and puts it
 *   back once that layer is solid again, unless the user has picked another since (ARCHITECTURE §4.9)
 * - remembers each diagram's active layer, focus and solo while another diagram is on the stage, so a visit to
 *   the diagram inside a shape comes back to the layers as they were (§4.10)
 * - ends presenting when the interface is shown again or the other interface is opened
 * - ends the distraction-free build when another view opens, AI factory is left or a name's field of the top bar opens
 * Call once at startup.
 */
export function startStoreSync(): () => void {
  /** The layer the user was on when the fade displaced the active layer: put back when it is solid again. */
  let displaced: ID | null = null
  /** The layer that was active before the current one: where to carry on when the current one disappears. */
  let previousActive: ID | null = null
  /** Above zero while this file changes the UI itself: such a move is not the user picking a layer. */
  let quiet = 0
  const remembered = new Map<string, LayerMemory>()

  const patchUI = (patch: UIPatch): void => {
    if (Object.keys(patch).length === 0) return
    quiet++
    try {
      useUI.setState(patch)
    } finally {
      quiet--
    }
  }

  const letGoOfLostPick = (): void => {
    const ui = useUI.getState()
    if (ui.pickedHomeLoopId !== null && !pickStands(useDoc.getState().doc, ui)) patchUI({ pickedHomeLoopId: null })
  }

  /** The layer to carry on with when the active one is gone: the one before it, a neighbour, the ground layer. */
  const successor = (gone: ID, doc: ArchDocument, before?: ArchDocument): ID => {
    const exists = (id: ID) => doc.layers.some((l) => l.id === id)
    if (previousActive && exists(previousActive)) return previousActive
    const stack = before?.layers ?? []
    const index = stack.findIndex((l) => l.id === gone)
    if (index >= 0) {
      for (let i = index - 1; i >= 0; i--) if (exists(stack[i].id)) return stack[i].id
      for (let i = index + 1; i < stack.length; i++) if (exists(stack[i].id)) return stack[i].id
    }
    const ground = doc.layers.find((l) => l.id === doc.groundLayerId)
    return (ground ?? doc.layers[doc.layers.length - 1]).id
  }

  /** `before` is the document this one replaced, when both are the same diagram. */
  const reconcile = (before?: ArchDocument): void => {
    const { doc } = useDoc.getState()
    const ui = useUI.getState()
    const patch: UIPatch = {}
    const layerExists = (id: ID) => doc.layers.some((l) => l.id === id)

    let nodeIds = ui.selection.nodeIds.filter((id) => doc.nodes[id])
    let edgeIds = ui.selection.edgeIds.filter((id) => doc.edges[id])
    // A layer this change hid or locked: the pointer could not select what is on it now, so it is let go.
    const shut = before ? layersShutBy(before, doc) : null
    if (shut) {
      nodeIds = nodeIds.filter((id) => !shut.has(doc.nodes[id].layerId))
      edgeIds = edgeIds.filter((id) => connectorInReach(doc, doc.edges[id]))
    }
    if (nodeIds.length !== ui.selection.nodeIds.length || edgeIds.length !== ui.selection.edgeIds.length) {
      patch.selection = { nodeIds, edgeIds }
    }
    if (ui.hoveredNodeId && !doc.nodes[ui.hoveredNodeId]) patch.hoveredNodeId = null
    if (ui.hoveredEdgeId && !doc.edges[ui.hoveredEdgeId]) patch.hoveredEdgeId = null
    // The text of a loop is typed while its loop is there and drawn: through every other change of the drawing the field stays.
    if (ui.editing?.type === 'loop') {
      if (!loopInReach(doc, ui.editing.id)) patch.editing = null
    } else if (ui.editing) {
      const edited = ui.editing.type === 'node' ? doc.nodes[ui.editing.id] : doc.edges[ui.editing.id]
      const outOfReach = ui.editing.type === 'node' && !!edited && !!shut?.has(doc.nodes[ui.editing.id].layerId)
      if (!edited || outOfReach) patch.editing = null
    }
    let active = ui.activeLayerId
    if (!layerExists(active)) {
      active = successor(active, doc, before)
      patch.activeLayerId = active
    }
    if (ui.soloRestore && Object.keys(ui.soloRestore).some((id) => !layerExists(id))) patch.soloRestore = null
    const focus = ui.focusLayerIds.filter(layerExists)
    if (focus.length !== ui.focusLayerIds.length) {
      // Every layer in focus is gone (the layer just added was taken back, say): focus stays on, where work carries on.
      patch.focusLayerIds = focus.length === 0 && before ? [active] : focus
    }
    const ghosts = ui.ghostLayerIds.filter(layerExists)
    if (ghosts.length !== ui.ghostLayerIds.length) patch.ghostLayerIds = ghosts
    if (ui.pinnedLayerId && !layerExists(ui.pinnedLayerId)) patch.pinnedLayerId = null
    // The scenario in hand: one that is gone (deleted, or taken back by undo) gives way to the document's first.
    if (ui.scenarioId !== null && !scenariosOf(doc).some((scenario) => scenario.id === ui.scenarioId)) patch.scenarioId = null
    if (ui.shownNodeIds) {
      // Shapes that are gone leave the set; when none of them is left, everything is shown again. Shapes that
      // arrive while only some are shown join them: a shape just drawn or pasted must not vanish as it lands.
      const shown = ui.shownNodeIds.filter((id) => doc.nodes[id])
      const arrived = before ? Object.keys(doc.nodes).filter((id) => !before.nodes[id] && !shown.includes(id)) : []
      if (shown.length !== ui.shownNodeIds.length || arrived.length > 0) {
        patch.shownNodeIds = shown.length > 0 ? [...shown, ...arrived] : null
        // Everything is shown again: nobody holds the set any more.
        if (patch.shownNodeIds === null) patch.shownBy = null
      }
    }
    patchUI(patch)
    letGoOfLostPick()
  }

  /** Work happens on layers that are in focus: when focus changes, move the active layer inside it. */
  const keepActiveInFocus = (): void => {
    const { focusLayerIds, activeLayerId } = useUI.getState()
    if (focusLayerIds.length > 0 && !focusLayerIds.includes(activeLayerId)) {
      // Focusing is the user saying where they work now: the layer the fade displaced is not coming back.
      displaced = null
      patchUI({ activeLayerId: focusLayerIds[focusLayerIds.length - 1] })
    }
  }

  /** What the user had set up on the diagram that is coming onto the stage, as far as it still holds. */
  const recall = (doc: ArchDocument): UIPatch => {
    const memory = remembered.get(diagramKey(doc))
    if (!memory) return {}
    const layerExists = (id: ID) => doc.layers.some((l) => l.id === id)
    const patch: UIPatch = {}
    if (layerExists(memory.activeLayerId)) patch.activeLayerId = memory.activeLayerId
    if (memory.pinnedLayerId && layerExists(memory.pinnedLayerId)) patch.pinnedLayerId = memory.pinnedLayerId
    const focus = memory.focusLayerIds.filter(layerExists)
    if (focus.length > 0) patch.focusLayerIds = focus
    if (memory.soloRestore && Object.keys(memory.soloRestore).every(layerExists)) patch.soloRestore = memory.soloRestore
    return patch
  }

  reconcile()
  const stopDoc = useDoc.subscribe((state, prev) => {
    if (state.doc === prev.doc) return
    const otherDocument = state.doc.id !== prev.doc.id
    if (otherDocument) {
      remembered.clear()
      // Another document: its own first scenario, not one that happens to share an id with the last one's. Nor a loop that does.
      patchUI({ scenarioId: null, pickedHomeLoopId: null })
    }
    // A different diagram came onto the stage (a shape was exploded, or its diagram closed): nothing that was
    // selected, hovered, edited or focused belongs to it. How its own layers were left is put back.
    const otherDiagram = (state.doc.openDiagramId ?? null) !== (prev.doc.openDiagramId ?? null)
    if (otherDiagram) {
      const ui = useUI.getState()
      if (!otherDocument) {
        remembered.set(diagramKey(prev.doc), {
          activeLayerId: ui.activeLayerId,
          pinnedLayerId: ui.pinnedLayerId,
          focusLayerIds: ui.focusLayerIds,
          soloRestore: ui.soloRestore,
        })
      }
      displaced = null
      previousActive = null
      patchUI({
        selection: { nodeIds: [], edgeIds: [] },
        pickedHomeLoopId: null,
        hoveredNodeId: null,
        hoveredEdgeId: null,
        editing: null,
        renamingDiagram: false,
        focusLayerIds: [],
        ghostLayerIds: [],
        pinnedLayerId: null,
        shownNodeIds: null,
        shownBy: null,
        soloRestore: null,
        ...recall(state.doc),
      })
    }
    reconcile(otherDocument || otherDiagram ? undefined : prev.doc)
  })

  /**
   * When layers go out of focus or turn to ghosts, what is on them can no longer be touched: let go of it, and if
   * the active layer itself has faded away under the camera, carry on with the highest layer that is still solid
   * (the one the user is now looking at), so new shapes land where they can be seen. The layer that was displaced
   * comes back as the active one when it is solid again. Nothing moves while a shape explodes or collapses.
   *
   * WHAT IS LET GO STANDS ON A LAYER THIS CHANGE TOOK OUT OF HAND (`before`: the interface as it was before the
   * change; null: the selection stays). A selection on a layer that was out of hand all along is left to
   * whoever made it, as on a layer that was locked all along: a going by the finder selects a shape on a faded
   * layer that its camera's move brings back (src/ui/find/go.ts), and the fade gives the layers back a frame
   * apart where they were not equally faded, so another layer's return is no reason to let that shape go. NOR TO
   * MOVE THE ACTIVE LAYER: the going made that faded layer the active one, and a move to another layer and back
   * is read out to a screen reader as a layer's name after the sentence of the selection.
   */
  const leaveInertLayers = (before: UIState | null): void => {
    const { doc } = useDoc.getState()
    const ui = useUI.getState()
    if (ui.diagramTransition) return
    const inert = inertIn(ui)
    const patch: UIPatch = {}

    if (before) {
      const was = inertIn(before)
      const taken = (layerId: ID): boolean => inert(layerId) && !was(layerId)
      const nodeIds = ui.selection.nodeIds.filter((id) => doc.nodes[id] && !taken(doc.nodes[id].layerId))
      const edgeIds = ui.selection.edgeIds.filter((id) => {
        const edge = doc.edges[id]
        const a = edge && doc.nodes[edge.source.nodeId]
        const b = edge && doc.nodes[edge.target.nodeId]
        return !!a && !!b && !taken(a.layerId) && !taken(b.layerId)
      })
      if (nodeIds.length !== ui.selection.nodeIds.length || edgeIds.length !== ui.selection.edgeIds.length) {
        patch.selection = { nodeIds, edgeIds }
      }
    }

    if (ui.ghostLayerIds.includes(ui.activeLayerId)) {
      const solid = [...doc.layers].reverse().find((l) => l.visible && !inert(l.id))
      if (solid && !before?.ghostLayerIds.includes(ui.activeLayerId)) {
        patch.activeLayerId = solid.id
        displaced ??= ui.activeLayerId
      }
    } else if (displaced !== null && !ui.ghostLayerIds.includes(displaced)) {
      // No longer a ghost: it is the active layer again when it can be worked on (still there, visible, in
      // focus). Either way this was its one chance; it is not sprung on the user later.
      const home = doc.layers.find((l) => l.id === displaced)
      if (home && home.visible && !inert(home.id) && home.id !== ui.activeLayerId) patch.activeLayerId = home.id
      displaced = null
    }
    patchUI(patch)
    letGoOfLostPick()
  }

  /** "Show only" took shapes off the stage: what is out of sight cannot stay selected, hovered or edited. */
  const leaveUnshown = (): void => {
    const ui = useUI.getState()
    if (!ui.shownNodeIds) return
    const { doc } = useDoc.getState()
    const shown = new Set(ui.shownNodeIds)
    const edgeShown = (id: ID): boolean => {
      const edge = doc.edges[id]
      return !!edge && shown.has(edge.source.nodeId) && shown.has(edge.target.nodeId)
    }
    const patch: UIPatch = {}
    const nodeIds = ui.selection.nodeIds.filter((id) => shown.has(id))
    const edgeIds = ui.selection.edgeIds.filter(edgeShown)
    if (nodeIds.length !== ui.selection.nodeIds.length || edgeIds.length !== ui.selection.edgeIds.length) {
      patch.selection = { nodeIds, edgeIds }
    }
    if (ui.hoveredNodeId && !shown.has(ui.hoveredNodeId)) patch.hoveredNodeId = null
    if (ui.hoveredEdgeId && !edgeShown(ui.hoveredEdgeId)) patch.hoveredEdgeId = null
    const editedShown = (edited: EditingTarget): boolean => (edited.type === 'node' ? shown.has(edited.id) : edited.type === 'edge' ? edgeShown(edited.id) : loopInReach(doc, edited.id))
    if (ui.editing && !editedShown(ui.editing)) patch.editing = null
    patchUI(patch)
    letGoOfLostPick()
  }

  const stopUI = useUI.subscribe((state, prev) => {
    if (state.activeLayerId !== prev.activeLayerId) previousActive = prev.activeLayerId
    // The user picked a layer (`setActiveLayer` pins it), or something else moved the active layer for them:
    // either way the layer the fade displaced is no longer where they want to be.
    const picked =
      state.activeLayerId !== prev.activeLayerId || (state.pinnedLayerId !== prev.pinnedLayerId && state.pinnedLayerId !== null)
    if (quiet === 0 && picked) displaced = null
    const focusChanged = state.focusLayerIds !== prev.focusLayerIds
    if (focusChanged) keepActiveInFocus()
    if (focusChanged || state.ghostLayerIds !== prev.ghostLayerIds) leaveInertLayers(prev)
    // The transition held everything still; now it is over, the active layer catches up with what has faded.
    else if (prev.diagramTransition !== null && state.diagramTransition === null) leaveInertLayers(null)
    if (state.shownNodeIds !== prev.shownNodeIds) leaveUnshown()
    if (state.presenting && !prev.presenting) letGoOfLostPick()
    // Presenting is over when the interface is shown again (Mod+\ does that) or the other interface is
    // opened, either way: each presents its own slides (docs/design/ai-factory-spec.md, 2.8). Turning the flag
    // off is all that is done here: whoever started presenting follows the flag and puts the rest back.
    if (state.presenting && ((state.showUI && !prev.showUI) || state.appMode !== prev.appMode)) {
      useUI.setState({ presenting: false })
    }
    // The distraction-free build is Build's: it is over when another view opens or AI factory is left. And
    // when a name is to be typed whose field stands in the top bar (the drawing's, or that of the diagram inside
    // a shape): the mode has the bar off the screen, and a field nobody sees could not be typed in or left. As
    // with presenting, turning the flag off is all that is done here: what the mode closed is given back by
    // the file that closed it, which follows the flag (src/ui/modes/buildOnly.ts).
    const nameAsked = state.renamingDocument || state.renamingDiagram
    if (state.buildOnly && (state.factoryView !== 'build' || state.appMode !== 'factory' || nameAsked)) {
      useUI.setState({ buildOnly: false })
    }
  })
  return () => {
    stopDoc()
    stopUI()
  }
}
