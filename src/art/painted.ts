import { inMode, inOneColour, tileInk } from '../look/iconMode'
import { contrast, inkFor, mix, parseHex, toHex } from '../model/colors'
import { markColorIn } from '../model/shapeColours'
import type { Color, IconMode, NodeItem } from '../model/types'
import { markOf } from './mark'
import type { ArtMark } from './mark'
import type { ArtElement, Artwork } from './parse'
import { artworkFor } from './registry'
import { tileLine } from './tile'

/**
 * A picture in a person's two colours: the tile in the shape's fill with its line a shade of it, the mark on it
 * in the mark's colour. Every painter (the stage, the panel's picture, every export) asks `paintedArtwork` for
 * the artwork it PAINTS, so no painter knows of a second colour. A shape with no mark colour gets the very
 * artwork `artworkFor` answers: it is drawn as it always was, and a maker's official picture in its maker's
 * colours whatever its fill. A shape that asks for its icon in one colour or as an outline (`style.iconMode`,
 * src/look/iconMode.ts) is painted in its fill and ONE ink: "mono" on a picture that has a mark is that repaint
 * with nothing left as the file draws it.
 *
 * A painter that draws on a canvas says which: a line that the file marks as lying on the canvas (`line`, ./parse.ts)
 * is drawn in the ink that reads there (`inkFor`), so the outline of a picture drawn in dark ink is not lost on a
 * dark canvas. A picture with no such line is the same object on every canvas.
 */

/** What a repainted artwork was made from, and the colours it was made in. */
interface Paint {
  source: Artwork
  /** "<fill>|<mark's colour>", both as the artwork format writes a colour. */
  key: string
}

/** Repainted artworks kept for one source; the least recently used goes first. */
const KEPT_PER_SOURCE = 64

const kept = new WeakMap<Artwork, Map<string, Artwork>>()
const paints = new WeakMap<Artwork, Paint>()

/** The pictures whose lines on the canvas were turned to an ink, by the picture they were made from and that ink. */
const inInk = new WeakMap<Artwork, Map<Color, Artwork>>()

/** A picture as it stands on `canvas`: its lines that lie on the canvas in the ink of that canvas. The same canvas gives the same object. */
function onCanvas(source: Artwork, canvas: Color): Artwork {
  const ink = inkFor(canvas)
  const turns = (e: ArtElement): boolean => e.line === 'canvas' && e.stroke !== null && e.stroke !== ink
  if (!source.elements.some(turns)) return source
  let ofSource = inInk.get(source)
  if (!ofSource) inInk.set(source, (ofSource = new Map()))
  let turned = ofSource.get(ink)
  if (!turned) ofSource.set(ink, (turned = { ...source, elements: source.elements.map((e) => (turns(e) ? { ...e, stroke: ink } : e)) }))
  return turned
}

/** A colour as the artwork format writes it: "#rrggbb", lower case. */
function written(colour: Color): Color {
  return toHex(parseHex(colour))
}

/** An element in other colours: a fill and a line are painted only where the element has them. */
function recoloured(element: ArtElement, fill: Color, line: Color): ArtElement {
  return { ...element, fill: element.fill && fill, stroke: element.stroke && line }
}

/**
 * From this contrast (WCAG's ratio) a sign is told from what it stands on: AWS's own white sign on its orange
 * is 2.9 and reads; white eyes on a cream face are 1.1 and are lost. The ink that reads on a colour (`inkFor`)
 * is never under 2.3 from it, so a plate can always be found that the sign reads on.
 */
const READS_FROM = 2

/** How far a plate that would hide its sign goes from the background towards the ink that reads on the sign. */
const QUIET_SHARE = 0.5

/**
 * The plate under a sign in `markColour`: as the file draws it wherever the sign reads on it (a see-through
 * plate shows the background through it). Where the sign would be lost (white on a cream face, dark on a dark
 * screen) the plate is a quiet shade of the background instead, opaque, halfway to the ink that reads on the
 * sign; and that ink itself where even the shade is too like the sign. `quiet`: that shade whatever the file
 * draws, for a picture in one ink.
 */
function plateUnder(plate: ArtElement, background: Color, markColour: Color, quiet: boolean): ArtElement {
  const reads = (fill: Color): boolean => contrast(markColour, fill) >= READS_FROM
  if (!quiet && reads(mix(background, plate.fill ?? background, plate.opacity))) return plate
  const ink = inkFor(markColour)
  const shade = mix(background, ink, QUIET_SHARE)
  const fill = reads(shade) ? shade : ink
  return { ...recoloured(plate, fill, tileLine(fill)), opacity: 1 }
}

/**
 * A picture in a background and a mark's colour. THE SIGN ITSELF takes the mark's colour wherever it stands:
 * a person who chooses white for the text of an hourglass on a plate sees a white hourglass, not a white plate.
 * `oneInk`: ONE ink on ONE ground: every plate is a quiet shade of the background, and whatever else the file
 * draws beside the mark (a figure's head, a chip's pins) is ground too: in the ink it would be lost on a paper
 * of the ink's colour. And no fill of it runs from one colour to the next, as in every icon mode.
 */
function repainted(source: Artwork, mark: ArtMark, background: Color, markColour: Color, oneInk: boolean): Artwork {
  const inMark = new Set(mark.elements)
  const plates = new Set(mark.plates)
  const ground = new Set(mark.ground)
  const elements = source.elements.map((element) => {
    if (ground.has(element)) return recoloured(element, background, tileLine(background))
    if (plates.has(element)) return plateUnder(element, background, markColour, oneInk)
    if (inMark.has(element)) return recoloured(element, markColour, markColour)
    return oneInk ? recoloured(element, background, tileLine(background)) : element
  })
  return { ...source, elements: oneInk ? elements.map(inOneColour) : elements, bodyFill: background }
}

/** A picture in a fill and one more colour: the mark's own repaint (in one ink for "mono"), or the picture in an icon mode where it has no mark or is an outline. */
function paintedIn(source: Artwork, mark: ArtMark | null, mode: IconMode | undefined, background: Color, markColour: Color): Artwork {
  if (mark && mode !== 'outline') return repainted(source, mark, background, markColour, mode === 'mono')
  return mode ? inMode(source, mark, mode, background, markColour) : source
}

/**
 * The artwork a shape is PAINTED with: its own (`artworkFor`), repainted in its fill and its mark's colour
 * where it has a mark colour and a mark. The same shape colours give the same object while it is kept.
 * `canvas`: what the picture is drawn on; without one it is painted as the file draws it.
 */
export function paintedArtwork(node: Pick<NodeItem, 'kind' | 'art' | 'artSvg' | 'concept' | 'style'>, canvas?: Color): Artwork | null {
  const own = artworkFor(node)
  const source = own && canvas !== undefined ? onCanvas(own, canvas) : own
  const mode = node.style.iconMode
  if (!source || (node.style.markColor === undefined && mode === undefined)) return source
  const mark = markOf(node, source)
  if (!mark && mode === undefined) return source

  const background = written(node.style.fill)
  const markColour = written(mode === undefined && mark ? markColorIn(node.style, mark) : tileInk(node))
  const key = mode === undefined ? `${background}|${markColour}` : `${background}|${markColour}|${mode}`
  let ofSource = kept.get(source)
  if (!ofSource) kept.set(source, (ofSource = new Map()))
  let painted = ofSource.get(key)
  // Laid again at the end, so that it counts as the most recently used.
  if (painted) ofSource.delete(key)
  else {
    painted = paintedIn(source, mark, mode, background, markColour)
    paints.set(painted, { source, key })
  }
  ofSource.set(key, painted)
  if (ofSource.size > KEPT_PER_SOURCE) ofSource.delete(ofSource.keys().next().value as string)
  return painted
}

/** For a repainted artwork, what it was made from and in which colours; undefined for any other artwork. */
export function paintOf(artwork: Artwork): Paint | undefined {
  return paints.get(artwork)
}
