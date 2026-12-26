import type { ArtMark } from '../art/mark'
import type { ArtElement, Artwork } from '../art/parse'
import type { Run } from '../art/run'
import { inkFor } from '../model/colors'
import type { Color, IconMode, NodeItem } from '../model/types'

/**
 * An icon tile in one colour, or as an outline (`style.iconMode`), so that it sits on a dark drawing: a maker's
 * official picture too.
 * `mono`: the tile's surface in the shape's fill, everything else in ONE ink. `outline`: the surface keeps its
 * place as glass (its fill at a seventh, its line at full strength), the sign in the same ink. A plate under a
 * part of the sign (a face, a screen) is never left as the file draws it: one ink stands on one ground.
 * In 3D what an outline draws wholly on its glass stands on the top of that glass (`carriesWhatIsDrawnOnIt`).
 */

/** How much of its fill a surface keeps as an outline: glass that still tells the tile from the ground. */
export const GLASS = 0.14

/**
 * The ONE ink of a tile in an icon mode, asked by all: the mark's colour where the shape says one, else the ink
 * that reads on its fill.
 */
export function tileInk(node: Pick<NodeItem, 'style'>): Color {
  const { markColor, fill } = node.style
  return markColor !== undefined && markColor !== 'auto' ? markColor : inkFor(fill)
}

/**
 * The surface of a picture: what its mark stands on where it has a mark, else its body by its role (the first
 * filled element where no element says it is the body).
 */
function surfaceOf(source: Artwork, mark: ArtMark | null): ReadonlySet<ArtElement> {
  if (mark && mark.ground.length > 0) return new Set(mark.ground)
  const bodies = source.elements.filter((element) => element.role === 'body' && element.fill !== null)
  if (bodies.length > 0) return new Set(bodies)
  const first = source.elements.find((element) => element.fill !== null)
  return new Set(first ? [first] : [])
}

/** An element in the one ink: a fill and a line are painted only where the element has them. */
function inked(element: ArtElement, ink: Color): ArtElement {
  return { ...element, fill: element.fill && ink, stroke: element.stroke && ink }
}

/** A surface as glass: its fill faint, and over it the same outline in the ink at full strength. */
function glass(element: ArtElement, fill: Color, ink: Color): ArtElement[] {
  const line = Math.max(element.strokeWidth, 1.5)
  return [
    { ...element, fill, stroke: null, opacity: element.opacity * GLASS },
    { ...element, fill: null, stroke: ink, strokeWidth: line },
  ]
}

/** The glass that an outline made of a surface or of a plate. Kept here beside the painted picture: no element has a key for it and no file says it. */
const outlineGlass = new WeakSet<ArtElement>()

/** Whether an outline made this element glass: in 3D what is drawn wholly on it then stands on its top, not on the floor under it. */
export function carriesWhatIsDrawnOnIt(element: ArtElement): boolean {
  return outlineGlass.has(element)
}

/** An element as a mode paints it: in one colour, so without what it says of how its fill runs (a gradient, src/art/run.ts). */
export function inOneColour({ run: _run, ...element }: ArtElement & { run?: Run }): ArtElement {
  return element
}

/**
 * A picture in an icon mode: its surface in `fill` (glass for an outline, and the plates of its mark with it),
 * everything else in `ink`. No fill of it runs from one colour to the next.
 */
export function inMode(source: Artwork, mark: ArtMark | null, mode: IconMode, fill: Color, ink: Color): Artwork {
  const surface = surfaceOf(source, mark)
  const plates = new Set(mark?.plates)
  const panes = new Set<ArtElement>()
  const asGlass = (element: ArtElement): ArtElement[] => {
    const [pane, line] = glass(element, fill, ink)
    panes.add(pane)
    return [pane, line]
  }
  const elements = source.elements.flatMap((element) => {
    if (plates.has(element)) return asGlass(element)
    if (!surface.has(element)) return [inked(element, ink)]
    return mode === 'outline' ? asGlass(element) : [{ ...element, fill, stroke: element.stroke && ink }]
  })
  const painted = elements.map((element) => {
    const one = inOneColour(element)
    if (mode === 'outline' && panes.has(element)) outlineGlass.add(one)
    return one
  })
  return { ...source, elements: painted, bodyFill: fill }
}
