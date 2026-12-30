import { goingSelected } from '../../../commands/selectedByGoing'
import type { Finding } from '../../../factory/advice'
import { flattenToRoot, subDiagramsOf, trailOf } from '../../../model/diagrams'
import { nodeCenter } from '../../../model/geometry'
import type { ArchDocument, DiagramContent, EdgeRef, ID, Layer, NodeRef } from '../../../model/types'
import { bridge, worldToScreen } from '../../../scene/bridge'
import { closeTo, openDiagramOf } from '../../../scene/diagramTransition'
import { apartOnStage } from '../../../store/apartOnStage'
import { useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'
import { findings, useBuild } from './store'

/**
 * Going to a finding (docs/design/ai-factory-spec.md, 8.7, and 8.5, "How the list behaves"): its diagram comes
 * onto the stage, its layer becomes the active one, what it is about is selected and brought into view, and it
 * is the open finding. The plate and what is lit follow the open finding in `stage.ts`. No run is made for any
 * of it: Build is about the factory.
 */

/** The diagram of the main drawing is named null here; a finding names it by naming none. */
type DiagramId = ID | null

function openDiagram(): DiagramId {
  return useDoc.getState().doc.openDiagramId ?? null
}

/** The diagram a finding is in; undefined for a finding about a scenario, which is in none. */
function diagramOf(at: Finding['at']): DiagramId | undefined {
  return 'scenario' in at ? undefined : (at.diagram ?? null)
}

/**
 * The shapes to open, from the main diagram down, to put a diagram on the stage: the shortest way, and the
 * shapes drawn first when several lead to it. Null when no shape leads there.
 */
function doorsTo(diagram: ID): ID[] | null {
  const root = flattenToRoot(useDoc.getState().doc)
  const diagrams = subDiagramsOf(root)
  const seen = new Set<ID>()
  let level: Array<{ content: DiagramContent; way: ID[] }> = [{ content: root, way: [] }]
  while (level.length > 0) {
    const below: typeof level = []
    for (const { content, way } of level) {
      for (const node of Object.values(content.nodes)) {
        const inside = node.explodesTo
        if (!inside || !diagrams[inside]) continue
        if (inside === diagram) return [...way, node.id]
        if (seen.has(inside)) continue
        seen.add(inside)
        below.push({ content: diagrams[inside], way: [...way, node.id] })
      }
    }
    level = below
  }
  return null
}

/**
 * Puts a diagram on the stage (null: the main one) through the shapes that lead to it: back out as far as the
 * way there is shared with the one that is open, then in, a shape at a time. True when it is on the stage.
 */
export async function showDiagram(diagram: DiagramId): Promise<boolean> {
  if (openDiagram() === diagram) return true
  const doors = diagram === null ? [] : doorsTo(diagram)
  if (!doors) return false
  const open = trailOf(useDoc.getState().doc).map((frame) => frame.viaNodeId)
  let shared = 0
  while (shared < open.length && shared < doors.length && open[shared] === doors[shared]) shared++
  if (shared < open.length && !(await closeTo(shared))) return false
  for (const nodeId of doors.slice(shared)) {
    if (!(await openDiagramOf(nodeId, { create: false }))) return false
  }
  return openDiagram() === diagram
}

/** The layer of the shape a finding is at; of the shape its connector starts at, for one at a connector. */
export function layerOf(doc: ArchDocument, at: NodeRef | EdgeRef): Layer | undefined {
  const shape = 'node' in at ? doc.nodes[at.node] : doc.nodes[doc.edges[at.edge]?.source.nodeId ?? '']
  return shape ? doc.layers.find((one) => one.id === shape.layerId) : undefined
}

/**
 * True when a shape is on a layer that is shown, and a connector when both its ends are: what the person
 * cannot see is not selected for them (the app itself lets go of what is selected on a layer that gets hidden).
 */
export function canBeSeen(doc: ArchDocument, ref: { node: ID } | { edge: ID }): boolean {
  const shown = (nodeId: ID): boolean => {
    const shape = doc.nodes[nodeId]
    return !!shape && doc.layers.find((one) => one.id === shape.layerId)?.visible !== false
  }
  if ('node' in ref) return shown(ref.node)
  const connector = doc.edges[ref.edge]
  return !!connector && shown(connector.source.nodeId) && shown(connector.target.nodeId)
}

/** How near the camera goes for a finding, as the zoom read-out says it: the usual 100%, or what the person had when that is more. */
const NEAREST_ZOOM = 100
/** How far inside the edge of the stage the middle of a shape has to be to count as in view, in pixels. */
const VIEW_EDGE = 24
/**
 * The strip at the foot of the stage where the playback bar and the toasts stand, in pixels: a shape whose
 * middle is under them is on the stage and cannot be seen, so it counts as out of view.
 */
const VIEW_FOOT = 110

/**
 * Brings shapes into view for a finding: the camera frames them, eased, and zooms in no further than the
 * person already had, or the usual 100%, whichever is more. A way across the drawing is framed whole; two
 * shapes, or one, are gone to at a zoom at which what stands around them, and what a fix adds beside them,
 * is still on the stage.
 */
export function frameShapes(nodeIds: readonly ID[]): void {
  const camera = bridge.camera
  if (!camera || nodeIds.length === 0) return
  const from = camera.getPose()
  const limit = Math.max(camera.getZoomPercent(), NEAREST_ZOOM)
  // Where framing them ends is worked out at once; the camera then goes there gently from where it stood.
  camera.fit(nodeIds, { padding: 0.2, animate: false })
  const zoom = camera.getZoomPercent()
  if (zoom > limit) camera.zoomBy(limit / zoom, { animate: false })
  const to = camera.getPose()
  void camera.setPose(from, { animate: false })
  void camera.setPose(to)
}

/**
 * Whether the middle of a shape can be seen on the stage as the camera stands: inside its edges, and clear of
 * the strip at its foot where the playback bar and the toasts are. Null when that cannot be told (no shape, no
 * scene yet).
 */
function seen(doc: ArchDocument, nodeId: ID): boolean | null {
  const shape = doc.nodes[nodeId]
  const root = bridge.root
  if (!shape || !root) return null
  const drawn = apartOnStage(doc)
  const at = worldToScreen(nodeCenter(drawn, drawn.nodes[nodeId]))
  if (!at) return null
  const stage = root.gl.domElement.getBoundingClientRect()
  // A stage too low to have a foot to spare keeps the plain edge.
  const foot = stage.height > VIEW_FOOT * 3 ? VIEW_FOOT : VIEW_EDGE
  return !at.behind && at.x >= stage.left + VIEW_EDGE && at.x <= stage.right - VIEW_EDGE && at.y >= stage.top + VIEW_EDGE && at.y <= stage.bottom - foot
}

/** True when the middle of a shape is in view as the camera stands; also when that cannot be told (no scene yet). */
export function inView(doc: ArchDocument, nodeId: ID): boolean {
  return seen(doc, nodeId) !== false
}

/**
 * Frames shapes for a finding unless every one of them is in view already: the camera is the person's, and a
 * camera that moves under a hand makes the next click miss. Where it cannot be told what is in view, it frames.
 */
function frameUnlessSeen(doc: ArchDocument, nodeIds: readonly ID[]): void {
  if (nodeIds.length > 0 && nodeIds.every((nodeId) => seen(doc, nodeId) === true)) return
  frameShapes(nodeIds)
}

/** The finding of the list as it is now with that id. */
function findingOf(id: string): Finding | undefined {
  return findings().find((one) => one.id === id)
}

/** With its diagram on the stage: the layer, the selection, the camera, and the finding open. */
function arrive(id: string): boolean {
  const finding = findingOf(id)
  if (!finding) return false
  const ui = useUI.getState()
  const { at } = finding
  if ('scenario' in at) {
    // About a scenario or one of its steps: there is nothing on the stage to select.
    ui.clearSelection()
    useBuild.getState().setOpenFinding(id)
    return true
  }
  const { doc } = useDoc.getState()
  const nodeIds: ID[] = []
  const edgeIds: ID[] = []
  for (const ref of [at, ...finding.all]) {
    if ('node' in ref) {
      if (doc.nodes[ref.node] && !nodeIds.includes(ref.node)) nodeIds.push(ref.node)
    } else if (doc.edges[ref.edge] && !edgeIds.includes(ref.edge)) {
      edgeIds.push(ref.edge)
    }
  }
  const layer = layerOf(doc, at)
  // Its layer is the active one from here on, also when the person hid it: the layers' own keys then show it.
  if (layer && ui.activeLayerId !== layer.id) ui.setActiveLayer(layer.id)
  if (layer && !layer.visible) {
    // Build does not show a layer the person hid, and what cannot be seen is not selected: the finding is
    // open, so its fixes work, and where it is is said. Esc closes it (`stage.ts`).
    ui.clearSelection()
    ui.toast(`Show the layer ${layer.name} to see it.`)
    useBuild.getState().setOpenFinding(id)
    return true
  }
  // The selection first: a finding stays open for as long as the selection is on it.
  ui.select({ nodeIds, edgeIds })
  goingSelected(useUI.getState().selection)
  let frame = finding.involves.nodes.filter((nodeId) => doc.nodes[nodeId])
  if (frame.length === 0) frame = nodeIds
  if (frame.length === 0) {
    frame = edgeIds.flatMap((edgeId) => [doc.edges[edgeId].source.nodeId, doc.edges[edgeId].target.nodeId]).filter((nodeId) => doc.nodes[nodeId])
  }
  frameUnlessSeen(doc, frame)
  useBuild.getState().setOpenFinding(id)
  return true
}

/**
 * Goes to a finding of the list: opens its diagram through the shapes that lead to it, makes its layer the
 * active one, selects every shape and connector it is about, frames what is involved when any of it is out of
 * view, and opens it. A finding on a layer the person hid is opened and its layer is named and made the active
 * one: the layer stays hidden and nothing on it is selected. A finding about a scenario is opened and nothing
 * is selected. True when it is open. With its diagram already on the stage all of it is done before this
 * returns.
 */
export function goToFinding(id: string): Promise<boolean> {
  const finding = findingOf(id)
  if (!finding) return Promise.resolve(false)
  const diagram = diagramOf(finding.at)
  if (diagram === undefined || diagram === openDiagram()) return Promise.resolve(arrive(id))
  return showDiagram(diagram).then(
    (there) => there && arrive(id),
    () => false,
  )
}

/**
 * Goes to Build when another view is open, then to the first finding at that shape: one that is at it or names
 * it, else one it is involved in. An idea is shown when that is what there is. True when there is one.
 */
export function goToFindingAt(ref: NodeRef): Promise<boolean> {
  const ui = useUI.getState()
  if (ui.appMode !== 'factory') return Promise.resolve(false)
  if (ui.factoryView !== 'build') ui.setFactoryView('build')
  const diagram = ref.diagram ?? null
  const isIt = (at: Finding['at'] | Finding['all'][number]): boolean => 'node' in at && at.node === ref.node && (at.diagram ?? null) === diagram
  const list = findings()
  const found =
    list.find((one) => isIt(one.at) || one.all.some(isIt)) ?? list.find((one) => diagramOf(one.at) === diagram && one.involves.nodes.includes(ref.node))
  if (!found) return Promise.resolve(false)
  if (found.level === 'hint') useBuild.getState().setShowIdeas(true)
  return goToFinding(found.id)
}

/** The findings a step goes through: the list, ideas only while they are shown. */
export function steppedFindings(): readonly Finding[] {
  const { showIdeas } = useBuild.getState()
  const list = findings()
  return showIdeas ? list : list.filter((one) => one.level !== 'hint')
}

/** The next or the previous finding in the order of the list, ideas only while they are shown, round at the ends. */
export function stepFinding(by: 1 | -1): void {
  const list = steppedFindings()
  if (list.length === 0) return
  const { openFinding } = useBuild.getState()
  const at = openFinding === null ? -1 : list.findIndex((one) => one.id === openFinding)
  const next = at < 0 ? (by === 1 ? 0 : list.length - 1) : (at + by + list.length) % list.length
  void goToFinding(list[next].id)
}

/** Closes the open finding: its callout and what it lit go with it. */
export function leaveFinding(): void {
  useBuild.getState().setOpenFinding(null)
}
