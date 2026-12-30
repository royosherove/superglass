import { getRoutes } from '../../geometry/routing'
import type { ID } from '../../model/types'
import { stageOnPage, worldToScreen } from '../../scene/bridge'
import { nameBoxUnder } from '../../scene/names'
import { apartOnStage } from '../../store/apartOnStage'
import { getDoc } from '../../store/docStore'
import { screenBounds, selectionWorldPoints } from '../inspector/anchor'
import type { ScreenRect } from '../inspector/anchor'
import type { Subject } from './store'

/**
 * WHERE THE DIALOG STANDS: at the window's right edge, over the right bar (which holds the same fields), so that
 * the drawing stays in sight; at the stage's left edge where it would lie on any of the shapes it is about, on
 * their names or on the connector it is about, and the left is clear of them (the shape a person sets is the one they
 * watch). Decided once, at opening: nothing moves while it stands.
 */

export type Side = 'right' | 'left'

/** A strip of the window, from `left` to `right` in px: where the dialog stands, or would. */
export interface Strip {
  left: number
  right: number
}

/**
 * The strip a dialog takes once it has come. Its box at the moment of opening is no measure of it: the kit lets a
 * dialog grow into its place, so it is some pixels narrower then, and a name that ends in those pixels would be cut.
 */
export function stripOf(dialog: HTMLElement): Strip {
  const left = (dialog.offsetParent?.getBoundingClientRect().left ?? 0) + dialog.offsetLeft
  return { left, right: left + dialog.offsetWidth }
}

/** The share of a box on the screen that lies under a strip, 0 to 1. */
export function shareUnder(box: ScreenRect, strip: Strip): number {
  const width = box.right - box.left
  if (width <= 0) return 0
  return Math.max(0, Math.min(box.right, strip.right) - Math.max(box.left, strip.left)) / width
}

/**
 * The side for a dialog that would stand at `atRight` or at `atLeft`: the left where it would lie on the shapes
 * at the right and the left is clear of them; else the right, also where neither side is clear (a wide zone): it
 * does not change sides to cover a little less.
 */
export function sideFor(shapes: ScreenRect | null, atRight: Strip, atLeft: Strip): Side {
  if (!shapes) return 'right'
  return shareUnder(shapes, atRight) > 0 && shareUnder(shapes, atLeft) === 0 ? 'left' : 'right'
}

/** The smallest box that holds both; the one that is drawn where the other is not. */
export function joined(a: ScreenRect | null, b: ScreenRect | null): ScreenRect | null {
  if (!a || !b) return a ?? b
  return { left: Math.min(a.left, b.left), top: Math.min(a.top, b.top), right: Math.max(a.right, b.right), bottom: Math.max(a.bottom, b.bottom) }
}

/** A shape's name in the window where it is drawn a second time, readable, under its shape (src/scene/names). */
function readableName(id: ID): ScreenRect | null {
  const box = nameBoxUnder(id)
  const stage = stageOnPage()
  if (!box || !stage) return null
  const { x, y } = stage.toPage(box.x, box.y)
  return { left: x, top: y, right: x + box.width, bottom: y + box.height }
}

const NONE: readonly ID[] = []

/**
 * What the options are about, on the screen: the shapes with their names, as the drawing has them and as they are
 * drawn again to be read (a small shape's readable name is wider than its shape), or the connector along its
 * whole way; null where none is drawn.
 */
export function subjectOnScreen({ of, ids }: Subject): ScreenRect | null {
  const doc = apartOnStage(getDoc())
  const [shapes, connectors] = of === 'shapes' ? [ids, NONE] : [NONE, ids]
  const drawn = screenBounds(selectionWorldPoints(doc, shapes, connectors, getRoutes(doc)), worldToScreen)
  return shapes.reduce((all, id) => joined(all, readableName(id)), drawn)
}

/** The stage's left edge in the window, in px; null where no stage is drawn. */
export function stageLeft(): number | null {
  return document.querySelector('[data-testid="stage"]')?.getBoundingClientRect().left ?? null
}
