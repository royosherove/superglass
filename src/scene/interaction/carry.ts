import type { ArchDocument, ID, NodeItem } from '../../model/types'
import { bridge } from '../bridge'
import type { Ray3 } from '../handles/axisMath'
import { standsOnDot } from '../handles/attach'
import { findLanding } from '../handles/dropTarget'
import type { DotsAsked, Landing, LandingOptions } from '../handles/dropTarget'
import { DOT_SIDES } from './dots'
import type { DotSide } from './dots'
import { nearDots, offersDots, readableNameAway } from './dotsUp'
import { namedAt } from './endUnder'
import type { ScreenPoint } from './marquee'
import { askDot, GRAB_PX, onWayToDot } from './view/dotTake'
import { useVisuals } from './visuals'
import { wallOf } from './wallPlaces'

/**
 * A connector's end while it is carried: where it would land, and what the dots show of it (ARCHITECTURE.md
 * 4.14). The drags that carry an end ask here and nowhere else: the handle on the end of a connector
 * (handles/edgeDrags.ts), a new connector pulled out of a dot (gestures/connect.ts), and the end of an arrow of a
 * diagram inside (inside/rimDrag.ts).
 */

/** The dots as they are drawn now, for the rule: those of a shape that offers them, asked as a press asks them. */
function dotsAsDrawn(doc: ArchDocument, upId: ID | null): DotsAsked | undefined {
  const root = bridge.root
  if (!root) return undefined
  const view = { camera: root.camera, viewport: root.size, grabPx: GRAB_PX }
  return {
    upId,
    nearness: (node, side, ray) => {
      const asked = offersDots(doc, node) ? askDot(doc, node, side, ray, view) : null
      return asked?.takes ? asked.distance / asked.reach : null
    },
    onWay: (node, ray) => DOT_SIDES.some((side) => onWayToDot(doc, node, side, ray, view)),
  }
}

/** The shape whose dots are up for the carried end, while `pointer` is still near enough to be going to one of them. */
function dotsUpFor(doc: ArchDocument, pointer: ScreenPoint): ID | null {
  const id = useVisuals.getState().carriedTo?.nodeId
  if (!id) return null
  const node: NodeItem | undefined = doc.nodes[id]
  return node && offersDots(doc, node) && nearDots(doc, node, pointer) ? id : null
}

/** The dot an answer puts the end on: the side whose middle it stands on, at the foot. Null at a place of its own, at a height and over the middle. */
function dotOf(found: Landing | null): DotSide | null {
  const at = found?.attachment
  return at && standsOnDot(at) ? at.side : null
}

/**
 * The landing at `pointer`: on the plate of a name that shape has the end, whatever `find` meets behind the plate.
 * Where `find` answers the same shape its answer stands, with its place; else the end attaches automatically, as
 * over the middle of the shape. The name of the shape at the other end takes none.
 */
function landed(doc: ArchDocument, pointer: ScreenPoint, options: Pick<LandingOptions, 'accept' | 'otherId'>, find: () => Landing | null): Landing | null {
  const named = namedAt(doc, pointer, options.accept)
  if (named?.id === options.otherId) return null
  const found = find()
  return named && found?.node.id !== named.id ? { node: named, attachment: { side: 'auto' } } : found
}

/** What a drag shows of the end it carries, beyond the dots. */
export interface CarriedShows {
  /** The places of a tall wall that the end is on. Not for an end that keeps no height: it would light a place where the end does not stay. */
  wallPlaces: boolean
}

/**
 * Where an end carried to `pointer` (client pixels; `ray` is the pointer's ray) would attach, and the word for
 * the dots: the shape it found shows its four dots, and the dot whose point the end stands on is drawn larger,
 * so the screen says that the dot will hold before the button is let go. Over nothing the dots of the shape it
 * left stay up for as long as they do at rest, and on the way to one of them that shape keeps the end
 * (`findLanding`). The readable name under a shape is where the stage draws it, so it is said from here too.
 *
 * `ahead` is an answer that comes before the rule: the end's own wall at the back of its shape (the 3D view).
 *
 * On a wall of a shape that stands tall the answer says a height too: that wall is told with the place of its
 * nine that the end stands on (`carriedOnWall`), unless `shows` says that this drag keeps none.
 */
export function landCarried(
  doc: ArchDocument,
  ray: Ray3,
  pointer: ScreenPoint,
  options: Omit<LandingOptions, 'dots' | 'readableName'>,
  ahead: Landing | null = null,
  shows: CarriedShows = { wallPlaces: true },
): Landing | null {
  const upId = dotsUpFor(doc, pointer)
  // `pointer` is where `ray` is seen, and the readable names are measured as they are seen.
  const readableName = (node: NodeItem): number | null => readableNameAway(node, pointer)
  const found = ahead ?? landed(doc, pointer, options, () => findLanding(doc, ray, { ...options, dots: dotsAsDrawn(doc, upId), readableName }))
  const nodeId = found ? found.node.id : upId
  const wall = found && shows.wallPlaces ? wallOf(found.attachment) : null
  // With the snap off (Mod held) no dot and no place holds: the dots and the places stay drawn, none grows and none is lit.
  useVisuals.setState({
    carriedTo: nodeId ? { nodeId, dot: options.snap ? dotOf(found) : null } : null,
    carriedOnWall: found && wall ? { nodeId: found.node.id, side: wall.side, held: options.snap ? wall.held : null } : null,
  })
  return found
}

/** The end is carried no longer, or is back where it was picked up: no dots and no places of a wall are up for it. */
export function endCarry(): void {
  if (useVisuals.getState().carriedTo) useVisuals.setState({ carriedTo: null, carriedOnWall: null })
}
