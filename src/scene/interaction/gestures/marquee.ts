import { getRoutes } from '../../../geometry/routing'
import { stillAClick } from '../../../pointer/gestures'
import { groupsOf } from '../../../model/group'
import { visibleEdges, visibleNodes } from '../../../model/layers'
import type { ArchDocument, ID, Selection } from '../../../model/types'
import { useDoc } from '../../../store/docStore'
import { withShapesOnStage } from '../../../store/shapeOnStage'
import { useUI } from '../../../store/uiStore'
import { worldToScreen } from '../../bridge'
import { hiddenOnStage, nodeUnderFloor } from '../../stage/sheets/floorView'
import type { Gesture } from '../gesture'
import { marqueeHits, rectFromPoints, sameIds } from '../marquee'
import type { MarqueeConnector, MarqueeShape } from '../marquee'
import { dragThreshold, screenHull, travelled } from '../pointer'
import type { PointerSample, PressInfo } from '../pointer'
import { edgeReacts, nodeReacts } from '../reach'
import { stageOrigin } from '../stage'
import { useVisuals } from '../visuals'

export interface MarqueeOptions {
  /**
   * A press on empty space whose drag belongs to the camera (a finger's, and a mouse's where the person's
   * gestures give that press the pan or the orbit): a tap still clears the selection, no marquee is drawn and
   * the camera is left alone.
   */
  tapOnly?: boolean
}

/**
 * Whether a press on an empty place is still a click: a mouse's by the pointer's one figure (4 px, as its
 * right click), a pen's and a finger's by their own allowance.
 */
export function emptyPressIsClick(press: PressInfo, p: PointerSample): boolean {
  const px = travelled(press, p)
  return press.pointerType === 'mouse' ? stillAClick(px) : px < dragThreshold(press.pointerType)
}

function union(a: readonly ID[], b: readonly ID[]): ID[] {
  return [...new Set([...a, ...b])]
}

/** For each shape the box can catch that is in a group: the shapes of its group that the box can catch too. */
type Mates = Map<ID, ID[]>

/** The groups as the box takes them, asked once as it begins. Empty for a drawing with no group. */
function matesInReach(doc: ArchDocument, shapes: readonly MarqueeShape[]): Mates {
  const mates: Mates = new Map()
  const groups = groupsOf(doc)
  if (groups.length === 0) return mates
  const inReach = new Set(shapes.map((shape) => shape.id))
  for (const group of groups) {
    const ids = group.filter((id) => inReach.has(id))
    for (const id of ids) mates.set(id, ids)
  }
  return mates
}

/** What the box holds of the shapes: what it caught, and with a shape of a group the rest of that group. */
function withGroups(caught: ID[], mates: Mates): ID[] {
  return mates.size === 0 ? caught : union(caught, caught.flatMap((id) => mates.get(id) ?? []))
}

/**
 * Press on empty space with the Select tool: a click clears the selection (unless Shift is held); a drag draws
 * a rectangle and selects, live, what it catches. Shift adds to what was selected before. A shape of a group
 * brings its group along in the same frame, as far as the box could catch its shapes.
 */
export function createMarqueeGesture(press: PressInfo, options: MarqueeOptions = {}): Gesture {
  const additive = press.mods.shift
  const before: Selection = {
    nodeIds: [...useUI.getState().selection.nodeIds],
    edgeIds: [...useUI.getState().selection.edgeIds],
  }
  let dragging = false
  let shapes: MarqueeShape[] = []
  let connectors: MarqueeConnector[] = []
  let mates: Mates = new Map()
  let origin = { left: 0, top: 0 }

  const begin = (): void => {
    dragging = true
    if (options.tapOnly) return
    // A box catches no loop and may catch nothing at all: the picked loop is let go as the box begins.
    useUI.getState().pickHomeLoop(null)
    origin = stageOrigin()
    // The camera cannot move during the gesture, so everything is projected to the screen once: each shape and
    // each line where the stage draws it, so the box catches what a person sees under it.
    const doc = withShapesOnStage(useDoc.getState().doc)
    shapes = []
    for (const node of visibleNodes(doc)) {
      // Layers that are out of focus or ghosted by the dive are out of the rectangle's reach, like locked ones,
      // and so is whatever "show only" has taken off the stage. Nor what a layer's solid sheet hides from the
      // camera: a marquee takes only what shows.
      if (node.locked || !nodeReacts(doc, node) || nodeUnderFloor(doc, node)) continue
      const hull = screenHull(doc, node)
      if (hull) shapes.push({ id: node.id, hull, enclose: node.kind === 'zone' })
    }
    mates = matesInReach(doc, shapes)
    const routes = getRoutes(doc)
    connectors = []
    for (const edge of visibleEdges(doc)) {
      const route = routes.get(edge.id)
      if (!route || !edgeReacts(doc, edge) || hiddenOnStage(route.labelAt, doc)) continue
      const at = worldToScreen(route.labelAt)
      if (at && !at.behind) connectors.push({ id: edge.id, at: { x: at.x, y: at.y } })
    }
    useUI.getState().setGesture('marquee')
  }

  const update = (p: PointerSample): void => {
    const rect = rectFromPoints({ x: press.clientX, y: press.clientY }, { x: p.clientX, y: p.clientY })
    useVisuals.setState({
      marquee: {
        left: rect.minX - origin.left,
        top: rect.minY - origin.top,
        width: rect.maxX - rect.minX,
        height: rect.maxY - rect.minY,
      },
    })
    const hits = marqueeHits(shapes, connectors, rect)
    const caught = withGroups(hits.nodeIds, mates)
    const nodeIds = additive ? union(before.nodeIds, caught) : caught
    const edgeIds = additive ? union(before.edgeIds, hits.edgeIds) : hits.edgeIds
    const ui = useUI.getState()
    if (!sameIds(ui.selection.nodeIds, nodeIds) || !sameIds(ui.selection.edgeIds, edgeIds)) {
      ui.select({ nodeIds, edgeIds })
    }
  }

  const drawing = (): boolean => dragging && !options.tapOnly

  return {
    pointerId: press.pointerId,
    ownsCamera: !options.tapOnly,
    pending: false,
    get dragging() {
      return dragging
    },

    move(p) {
      if (!dragging) {
        if (emptyPressIsClick(press, p)) return
        begin()
      }
      if (drawing()) update(p)
    },

    release(p) {
      if (!dragging) {
        if (!additive) useUI.getState().clearSelection()
        return 'done'
      }
      if (!drawing()) return 'done'
      update(p)
      useVisuals.setState({ marquee: null })
      // Catching shapes from one layer only is as good as clicking them: that layer becomes the one to work on.
      const ui = useUI.getState()
      const doc = withShapesOnStage(useDoc.getState().doc)
      const layers = new Set(ui.selection.nodeIds.map((id) => doc.nodes[id]?.layerId).filter(Boolean))
      if (layers.size === 1) ui.setActiveLayer([...layers][0])
      return 'done'
    },

    cancel() {
      if (!drawing()) return
      useVisuals.setState({ marquee: null })
      useUI.getState().select(before)
    },

    interrupt() {
      // What the rectangle had caught so far stays selected.
      if (drawing()) useVisuals.setState({ marquee: null })
    },
  }
}
