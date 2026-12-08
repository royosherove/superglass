import type { ArchDocument, CameraPose, ID } from '../model/types'
import { bridge } from '../scene/bridge'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { readTabItem, VIEW_KEY, writeTabItem } from './storage'

/**
 * Where the person was looking: the view mode, the camera, the active layer and the diagram inside a shape that
 * was open. None of it is part of the diagram, and none of it is saved to a file; it is remembered for this tab
 * so that a reload comes back to the same view of the same diagram, as it comes back to the diagram itself.
 */

export interface ViewMemory {
  /** The diagram it is a view of: a view of another diagram means nothing. */
  id: ID
  mode: '2d' | '3d'
  projection: 'perspective' | 'orthographic'
  layer: ID
  /** The person had picked that layer on purpose (`useUI.pinnedLayerId`), which keeps it solid in the layer fade. */
  pinned: boolean
  /** The shapes that were exploded to get to the open diagram, from the main diagram inwards. */
  trail: ID[]
  pose: CameraPose | null
}

/** How long the stage is given to appear before the camera is no longer put back. */
const STAGE_WAIT_MS = 4000
/** Frames the stage is left alone after it appears: it frames the diagram by itself first. */
const SETTLE_FRAMES = 3

function isTriple(value: unknown): value is [number, number, number] {
  return Array.isArray(value) && value.length === 3 && value.every((n) => typeof n === 'number' && Number.isFinite(n))
}

function readPose(value: unknown): CameraPose | null {
  if (typeof value !== 'object' || value === null) return null
  const { position, target, projection, zoom } = value as Record<string, unknown>
  if (!isTriple(position) || !isTriple(target)) return null
  if (projection !== 'perspective' && projection !== 'orthographic') return null
  if (typeof zoom !== 'number' || !Number.isFinite(zoom) || zoom <= 0) return null
  return { position, target, projection, zoom }
}

function readMemory(): ViewMemory | null {
  try {
    const value: unknown = JSON.parse(readTabItem(VIEW_KEY) ?? 'null')
    if (typeof value !== 'object' || value === null) return null
    const { id, mode, projection, layer, pinned, trail, pose } = value as Record<string, unknown>
    if (typeof id !== 'string' || (mode !== '2d' && mode !== '3d') || typeof layer !== 'string') return null
    return {
      id,
      mode,
      projection: projection === 'orthographic' ? 'orthographic' : 'perspective',
      layer,
      pinned: pinned === true,
      trail: Array.isArray(trail) ? trail.filter((step): step is ID => typeof step === 'string') : [],
      pose: readPose(pose),
    }
  } catch {
    return null
  }
}

/** The shapes gone through from the main diagram down to the one that is open in `doc`. */
const trailInto = (doc: ArchDocument): ID[] => (doc.trail ?? []).map((frame) => frame.viaNodeId)

/**
 * The view as it is now, of the diagram `of`: the one on the stage, or the one that left it this moment, while
 * the window and the camera still show it (the diagrams' tabs take the view of a diagram as it leaves).
 */
export function takeView(of: ArchDocument = useDoc.getState().doc): ViewMemory {
  const ui = useUI.getState()
  return {
    id: of.id,
    mode: ui.viewMode,
    projection: ui.projection,
    layer: ui.activeLayerId,
    pinned: ui.pinnedLayerId === ui.activeLayerId,
    trail: trailInto(of),
    pose: bridge.camera?.getPose() ?? null,
  }
}

/** Remembers the view as it is now, for this tab. Called when the page is hidden or left. */
export function rememberView(): void {
  try {
    writeTabItem(VIEW_KEY, JSON.stringify(takeView()))
  } catch {
    // The view is a convenience: failing to remember it must not get in the way of leaving the page.
  }
}

/** The layer in hand, and its pin where it was pinned: not `setActiveLayer`, which is the person picking a layer. */
function putLayer(memory: ViewMemory): void {
  useUI.setState(memory.pinned ? { activeLayerId: memory.layer, pinnedLayerId: memory.layer } : { activeLayerId: memory.layer })
}

/**
 * Gives the diagram on the stage a view that was taken of it (`takeView`), at once: a diagram that comes back
 * to the front among the diagrams' tabs. It acts only where the memory is of the document on the stage. Where
 * the document already stands at the diagram the view was taken in (a kept document stands inside as it left),
 * nothing is walked; else out to the main diagram and in through the memory's shapes. The view mode, the
 * projection, the layer in hand and its pin are set at once, and the camera is handed the pose in the same turn
 * where the stage stands. The address is never asked: that is startup's (`restoreView`).
 */
export function putView(memory: ViewMemory): void {
  const store = useDoc.getState()
  if (store.doc.id !== memory.id) return
  const stands = trailInto(store.doc)
  let inside = stands.length === memory.trail.length && stands.every((nodeId, i) => nodeId === memory.trail[i])
  if (!inside) {
    while (useDoc.getState().exitDiagram() !== null);
    inside = memory.trail.every((nodeId) => useDoc.getState().enterDiagram(nodeId))
  }
  const ui = useUI.getState()
  ui.setViewMode(memory.mode)
  ui.setProjection(memory.projection)
  if (inside && useDoc.getState().doc.layers.some((layer) => layer.id === memory.layer)) putLayer(memory)
  if (inside && memory.pose) void bridge.camera?.setPose(memory.pose, { animate: false })
}

/** The view mode the address asks for (`?mode=2d` or `?mode=3d`); null when it names none. */
function modeInAddress(): '2d' | '3d' | null {
  try {
    const mode = new URLSearchParams(window.location.search).get('mode')
    return mode === '2d' || mode === '3d' ? mode : null
  } catch {
    return null
  }
}

/**
 * Puts the view back where this tab left it, when the diagram that was just restored is the one it was a view
 * of. Called at startup, after the diagram is in the store and before the first render: the view mode, the open
 * inner diagram and the active layer are set at once, the camera as soon as the stage is there.
 *
 * An address that names a view mode wins (the app applies it right after this). When that is not the mode the
 * view was left in, the remembered camera belongs to the other mode and is left out with it: the diagram is
 * shown as that address shows it in a new tab.
 *
 * Says whether the camera is on its way back to where this tab left it: then the diagram is shown as it was
 * left, and nothing else says how it opens.
 */
export function restoreView(): boolean {
  const memory = readMemory()
  if (!memory || memory.id !== useDoc.getState().doc.id) return false
  const asked = modeInAddress()
  const sameMode = asked === null || asked === memory.mode

  // Back into the diagrams inside shapes, as far as the way still exists.
  let inside = true
  for (const nodeId of memory.trail) {
    if (!useDoc.getState().enterDiagram(nodeId)) {
      inside = false
      break
    }
  }
  const { doc } = useDoc.getState()
  const ui = useUI.getState()
  if (sameMode) {
    ui.setViewMode(memory.mode)
    ui.setProjection(memory.projection)
  }
  // It is pinned again only when it was pinned before.
  if (inside && doc.layers.some((layer) => layer.id === memory.layer)) putLayer(memory)

  const { pose } = memory
  if (!inside || !sameMode || !pose || typeof requestAnimationFrame !== 'function') return false
  const started = Date.now()
  let settled = 0
  const place = (): void => {
    // Another diagram, or another of its inner diagrams, has come onto the stage meanwhile: the pose is not for it.
    const now = useDoc.getState().doc
    if (now.id !== memory.id || (now.openDiagramId ?? null) !== (doc.openDiagramId ?? null)) return
    if (!bridge.camera) {
      if (Date.now() - started < STAGE_WAIT_MS) requestAnimationFrame(place)
      return
    }
    if (settled++ < SETTLE_FRAMES) {
      requestAnimationFrame(place)
      return
    }
    void bridge.camera.setPose(pose, { animate: false })
  }
  requestAnimationFrame(place)
  return true
}
