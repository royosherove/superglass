import { addedAsBar, connectedAsBand } from '../../../commands/sankeyConnect'
import { isCompassSide } from '../../../geometry/outline'
import type { CompassSide } from '../../../geometry/outline'
import { ROUTE_METRICS } from '../../../geometry/routing'
import { edgeAttachY, endAttachY } from '../../../model/geometry'
import { layerElevation } from '../../../model/layers'
import type { EdgeEnd, ID, NodeItem, Vec2, Vec3 } from '../../../model/types'
import { apartOnStage } from '../../../store/apartOnStage'
import { getDoc } from '../../../store/docStore'
import { inOneStep } from '../../../store/oneStep'
import { useUI } from '../../../store/uiStore'
import { attachmentPoint, endFor } from '../../handles/attach'
import type { Landing } from '../../handles/dropTarget'
import { pixelScale } from '../../handles/pointer'
import { intoName, nameOnStage, outOfName } from '../../nodes/labelLayout'
import { endCarry, landCarried } from '../carry'
import { activeGrid, addConnectedCopy, connectShapes, connectToItself, dropPlace, LOOP_SIDE, sayNoSpot, spotBeside, takesLoop } from '../create'
import { outlineToward } from '../dots'
import type { DotSide } from '../dots'
import { namedAt, shapeForEnd } from '../endUnder'
import type { Gesture } from '../gesture'
import { pickNode } from '../pick'
import { dragThreshold, planePoint, rayAt, travelled } from '../pointer'
import type { PointerSample, PressInfo } from '../pointer'
import { askWhichShape } from '../pullWaits'
import { nodeReacts } from '../reach'
import { takesEndFrom } from '../takesEnd'
import { useVisuals } from '../visuals'
import { GRAB_PX } from '../view/dotTake'
import { dotWasPulled } from '../view/dotsLearned'
import { pulledConnector } from './pulled'

export interface ConnectSource {
  nodeId: ID
  /** The side whose connection dot was grabbed, or null when started with the Connect tool (sides are automatic). */
  side: DotSide | null
}

/**
 * Where a connector that is on a side of a shape, at that position along it, will end on the layer plane:
 * either end, the one that lands on a shape and the one that leaves from a dot. That is the point on the
 * outline, except under a shape that has its name underneath: a connector on its south side ends just below
 * the name (geometry/routing.ts keeps `nameOnStage` with its `captionClear` free), so the preview begins and
 * ends there too and the line does not jump when it is let go.
 */
function endOnSide(node: NodeItem, side: CompassSide, offset: number): Vec2 {
  const onOutline = attachmentPoint(node, side, offset)
  const name = nameOnStage(node, ROUTE_METRICS.captionClear)
  if (name?.side !== side) return onOutline
  const local = intoName(name, onOutline)
  // Beside the name, or already below it, the connector starts on the outline as anywhere else.
  if (Math.abs(local.x) > name.halfWidth || local.z >= name.bottom) return onOutline
  return outOfName(name, local.x, name.bottom)
}

/**
 * Makes the connector that a pull out of a dot was drawn as. It is on the stage already, line for line, so it is
 * made as the edit of a drag in progress is: where it is, without drawing itself from its source once more (the
 * stage animates only what arrives outside a gesture of the store, scene/liveChanges.ts). Where the pull drew
 * its plain line, the connector arrives as every new connector does.
 */
function landPulled(make: () => void): void {
  if (useVisuals.getState().pulled === null) return make()
  inOneStep(make)
}

/**
 * Drawing a connection from a shape.
 *
 * From a connection dot (Select tool): drag to another shape or to a zone to connect to it, drop on empty space
 * to choose the shape that goes there from the list of shapes (../pullWaits.ts), or just click the dot to add a
 * shape like its own next to the shape on that side. A zone takes the connector on its frame, its title and its
 * empty ground, and a shape that stands in it comes first; the zone that the pull's own shape stands in is empty
 * space, so a drop there adds a shape in that zone (`takesEndFrom`). Brought back onto the shape it left it is a
 * loop, a connector from the shape to itself, once the pointer is farther from where it was pressed than a dot
 * reaches (`GRAB_PX`): nearer, a pull that is given up where it began does what it always did. A zone takes no
 * loop. While it is
 * pulled the connector is drawn as the connector it will be (`pulledConnector`). The connector leaves
 * from the dot's side and lands where it is dropped (ARCHITECTURE.md 4.14): near the edge of the other shape
 * it attaches to that side at that point, over its middle automatically, and a dot of the other shape takes it
 * where the dot is drawn. That is the rule of the handles that drag a connector's end (`findLanding` in
 * handles/dropTarget.ts), asked here as it is there (`landCarried`), so the two can never differ; Mod turns off
 * its snap to the middle of a side.
 *
 * Between two bars of one Sankey the connector is a band, and a click on a bar's dot adds a bar
 * (commands/sankeyConnect.ts).
 *
 * With the Connect tool: press a shape and drag to another, or click one shape and then another. A shape is reached
 * by its name as by its body, and before the zone it stands in (`shapeForEnd`). Between the
 * two clicks the gesture stays alive with the pointer up, so the view can be panned or orbited to reach the
 * second shape. A second click on the shape the first was on makes a loop, the one a pull out of its right dot
 * makes (`connectToItself`), drawn as it will be while the pointer waits there; a zone takes none, and a drag
 * that comes back to its own shape makes nothing: a first click that slips is not a loop.
 *
 * A finger leaves the camera listening until it starts to drag (`ownsCamera`), as a finger on a shape does with
 * the Select tool (gestures/move.ts): it may be the first finger of a pinch, and the camera can only make a
 * pinch of fingers it has seen land. A second finger before that calls the connection off and the view zooms.
 */
export function createConnectGesture(press: PressInfo, source: ConnectSource): Gesture {
  const { side } = source
  let pointerId = press.pointerId
  let dragging = false
  let down = true
  /** Connect tool: the first click is done and the next release decides. */
  let armed = false
  let targetId: ID | null = null
  /** From a dot: where on the target the connector would attach if it were let go now. */
  let landing: EdgeEnd | null = null
  let overSource = false
  /** The pointer on the source's layer plane, unsnapped. */
  let dropPoint: Vec2 | null = null

  const track = (p: PointerSample): void => {
    const doc = apartOnStage(getDoc())
    const src = doc.nodes[source.nodeId]
    if (!src) return
    const ray = rayAt(p.clientX, p.clientY)
    // A connection lands only on what reacts: never on a shape of a locked, out-of-focus or ghosted layer, nor
    // on one that "show only" has taken off the stage.
    // Dropping from a dot inside a zone adds a shape there: only the Connect tool connects a shape to its own zone.
    const takes = side === null ? (n: NodeItem) => nodeReacts(doc, n) : takesEndFrom(doc, src.id)
    const pointer = { x: p.clientX, y: p.clientY }
    // Of a pull out of a dot the room under a name that lies there is the landing's to say (`findLanding`).
    const under = !ray ? null : side === null ? shapeForEnd(doc, ray, pointer, takes) : (namedAt(doc, pointer, takes) ?? pickNode(doc, ray, takes))
    overSource = under?.id === src.id
    // Back on the shape it left the shape is the target of a loop: from a dot once the pointer is out of a dot's
    // reach of where it was pressed, with the Connect tool once the first click is done.
    const loops = overSource && takesLoop(src) && (side !== null ? travelled(press, p) > GRAB_PX : armed)
    /** The side the connector leaves from, where it has one: the dot's, or the side of a loop made with the tool. */
    const from = side ?? (loops ? LOOP_SIDE : null)
    let target: NodeItem | null = under && !overSource ? under : null
    landing = null
    if (side !== null) {
      let found: Landing | null = null
      if (ray && !overSource) {
        found = landCarried(doc, ray, pointer, {
          accept: takes,
          otherId: src.id,
          snap: !p.mods.mod,
          scaleAt: pixelScale,
        })
      } else {
        endCarry()
      }
      target = found?.node ?? null
      landing = found ? endFor(found.node, found.attachment) : null
    }
    if (loops) target = src
    targetId = target?.id ?? null

    // Where the pointer is on the source's layer; none while the layer is seen too edge-on there to point at.
    const hit = planePoint(p.clientX, p.clientY, layerElevation(doc, src.layerId))
    dropPoint = hit ? { x: hit.x, z: hit.z } : null

    const pulled = from && (target || !overSource) ? pulledConnector(doc, src, from, target && { node: target, landing }, hit) : null
    let to: Vec3 | null = hit
    let onEdge = false
    if (loops) {
      // A loop ends where it comes back into its shape: no point of a shape's outline faces its own middle.
      const drawn = pulled?.route.points
      to = drawn ? drawn[drawn.length - 1] : hit
    } else if (target) {
      // On an edge the line ends exactly where the connector will attach, at its height; over the middle, where
      // it would meet the shape coming from the source.
      onEdge = !!landing && isCompassSide(landing.side)
      const at =
        landing && isCompassSide(landing.side)
          ? endOnSide(target, landing.side, landing.offset ?? 0)
          : outlineToward(target, src.position)
      to = { x: at.x, y: endAttachY(doc, target, landing ?? undefined), z: at.z }
    }
    to ??= useVisuals.getState().connection?.to ?? null
    if (!to) return
    // From a dot, and for a loop, the line starts where the connector will: in the middle of that side.
    const start = from ? endOnSide(src, from, 0) : outlineToward(src, { x: to.x, z: to.z })
    useVisuals.setState({
      connection: { sourceId: src.id, targetId, onEdge, from: { x: start.x, y: edgeAttachY(doc, src), z: start.z }, to },
      pulled,
    })
  }

  const finish = (): 'done' => {
    useVisuals.setState({ connection: null, pulled: null })
    endCarry()
    return 'done'
  }

  useUI.getState().setGesture('connect')
  track(press)

  return {
    get pointerId() {
      return pointerId
    },
    get ownsCamera() {
      // Once the first click is done the next press is the one that decides: it is not the start of a pinch.
      return press.pointerType !== 'touch' || dragging || armed
    },
    get dragging() {
      return dragging
    },
    get pending() {
      return armed && !down
    },

    move(p) {
      if (down && !armed && !dragging && travelled(press, p) >= dragThreshold(press.pointerType)) dragging = true
      track(p)
    },

    modifiers(p) {
      // Mod turns the snap to the middle of a side off and on: show that without waiting for the pointer to move.
      if (down) track(p)
    },

    press(id, p) {
      pointerId = id
      down = true
      track(p)
    },

    release(p) {
      track(p)
      down = false
      const src = apartOnStage(getDoc()).nodes[source.nodeId]
      if (!src) return finish()

      if (side) {
        const grid = activeGrid(p.mods)
        if (!dragging) {
          addedAsBar(src.id, () => addConnectedCopy(src.id, side, spotBeside(src, side, grid)))
        } else if (targetId) {
          const to = targetId
          landPulled(() => connectedAsBand(src.id, to, () => connectShapes(src.id, to, side, true, landing ?? undefined)))
          dotWasPulled()
        } else if (!overSource && dropPoint) {
          askWhichShape({ sourceId: src.id, side, at: dropPlace(src, side, dropPoint, grid), page: { x: p.clientX, y: p.clientY }, from: { x: press.clientX, y: press.clientY } })
          dotWasPulled()
          // The connector stays drawn as it was let go, for as long as the list of shapes stands.
          endCarry()
          return 'done'
        } else if (!overSource) {
          sayNoSpot(p.clientX, p.clientY, src.layerId)
        }
        return finish()
      }

      if (dragging || armed) {
        // The second click on the shape the first was on: the loop that stands drawn there is made. The tool
        // stays in hand: put down here, the Select tool would take the double click that these two clicks may be.
        if (targetId === src.id) landPulled(() => connectToItself(src.id))
        else if (targetId) {
          const to = targetId
          connectedAsBand(src.id, to, () => connectShapes(src.id, to, 'auto', false))
        }
        return finish()
      }
      armed = true
      return 'pending'
    },

    cancel() {
      finish()
    },

    interrupt() {
      // Nothing has been added yet, and adding a connection nobody let go of would be a surprise.
      finish()
    },
  }
}
