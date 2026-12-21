import type { Color } from '../model/types'
import type { ArtElement, Artwork } from './parse'
import { artFit } from './relief'
import { keptRun, RUN_LIMITS, runKey, runSvg, stillTheMiddle } from './run'
import type { Run } from './run'

/** Artwork as SVG markup, for the 2D exporters, thumbnails and the icons in the concept library. */

const GEOMETRY_ORDER = ['d', 'x', 'y', 'width', 'height', 'rx', 'ry', 'cx', 'cy', 'r', 'points', 'x1', 'y1', 'x2', 'y2']

const f = (n: number) => Number(n.toFixed(3)).toString()

/** The one flat colour that is painted on an element: `bodyFill` on a body where one is given, else its own; null where it has no fill. */
function flatFill(e: ArtElement, bodyFill: Color | undefined): Color | null {
  return e.fill === null ? null : e.role === 'body' && bodyFill ? bodyFill : e.fill
}

function element(e: ArtElement, fill: string): string {
  const parts: string[] = []
  for (const name of GEOMETRY_ORDER) if (e.geometry[name] !== undefined) parts.push(`${name}="${e.geometry[name]}"`)
  parts.push(`fill="${fill}"`)
  if (e.stroke) {
    parts.push(`stroke="${e.stroke}"`, `stroke-width="${f(e.strokeWidth)}"`, `stroke-linecap="${e.lineCap}"`, `stroke-linejoin="${e.lineJoin}"`)
  }
  if (e.fillRule === 'evenodd') parts.push('fill-rule="evenodd"')
  if (e.opacity < 1) parts.push(`opacity="${f(e.opacity)}"`)
  return `<${e.tag} ${parts.join(' ')}/>`
}

/** The artwork's elements as markup (no wrapper), with body elements in `bodyFill` when given. */
export function artElementsMarkup(art: Artwork, bodyFill?: Color): string {
  return art.elements.map((e) => element(e, flatFill(e, bodyFill) ?? 'none')).join('')
}

/**
 * Whether SVG paints a run, as `keptRun` holds it, as a run: through two colours or more, along a line of some
 * length or out of a circle of some radius. Any other it would paint otherwise than in the run's middle colour.
 */
function paintsAsRun(run: Run): boolean {
  if (run.stops.length < RUN_LIMITS.minStops) return false
  return run.kind === 'linear' ? run.x1 !== run.x2 || run.y1 !== run.y2 : run.r > 0
}

const DEFS = '<defs>'

/**
 * Whether the text of a standalone picture (`artSvg`) names a fill that runs from one colour to the next. Such a
 * text is shown as an image (`artDataUrl`) and never laid into a page as markup: two pictures of one page would
 * both name a run `g1`, and the second would wear the run of the first.
 */
export function holdsRun(svg: string): boolean {
  return svg.includes(DEFS)
}

/**
 * How whoever writes a picture names a run that an element is filled with: the id under which the gradient of
 * that run lies, or null where the text holds no gradient for it. It is asked with the run as it is kept.
 */
export type NamesRun = (run: Run) => string | null

/**
 * The fill of an element as it is written. An element runs only while the colour painted on it is still the
 * middle of its run, and only where `named` has a name for that run; else it is its one flat colour.
 */
function fillWritten(e: ArtElement, bodyFill: Color | undefined, named: NamesRun): string {
  const flat = flatFill(e, bodyFill)
  if (flat === null) return 'none'
  const run = e.run && keptRun(e.run)
  if (!run || !paintsAsRun(run) || !stillTheMiddle(flat, run)) return flat
  const id = named(run)
  return id === null ? flat : `url(#${id})`
}

/**
 * The elements of a standalone picture and, before them, the runs that their fills name: each different run
 * once, named `g` with a number by first use, as the artwork format writes them.
 */
function standaloneMarkup(art: Artwork, bodyFill: Color | undefined): string {
  const numbers = new Map<string, number>()
  let runs = ''
  const named: NamesRun = (run) => {
    const key = runKey(run)
    let n = numbers.get(key)
    if (n === undefined) {
      n = numbers.size + 1
      numbers.set(key, n)
      runs += runSvg(run, n)
    }
    return `g${n}`
  }
  const elements = art.elements.map((e) => element(e, fillWritten(e, bodyFill, named))).join('')
  return runs ? `${DEFS}${runs}</defs>${elements}` : elements
}

/**
 * A standalone SVG document of the artwork, `size` pixels on its longer side (default: its own size). A fill
 * that runs from one colour to the next is written as a gradient (`holdsRun` says whether the text holds one).
 */
export function artSvg(art: Artwork, opts: { fill?: Color; size?: number } = {}): string {
  const scale = opts.size ? opts.size / Math.max(art.width, art.depth) : 1
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${f(art.width * scale)}" height="${f(art.depth * scale)}" ` +
    `viewBox="0 0 ${f(art.width)} ${f(art.depth)}">${standaloneMarkup(art, opts.fill)}</svg>`
  )
}

export interface ArtPlacement {
  /** Centre of the shape in the target drawing. */
  cx: number
  cy: number
  /** Size of the shape in the target drawing. */
  width: number
  depth: number
  /** Degrees clockwise. */
  rotation?: number
  fill?: Color
  opacity?: number
}

/**
 * An SVG <g> that draws the artwork at a place and size inside a larger drawing. Like the stage, it fits the
 * picture into the shape's size without stretching it (see `artFit`). With `named`, a fill that runs from one
 * colour to the next names the gradient that the drawing holds for it: a run is said in the picture's own
 * units, which the group brings, so one gradient serves the picture at every place, size and turn. Without it
 * every fill is one flat colour.
 */
export function artGroup(art: Artwork, at: ArtPlacement, named?: NamesRun): string {
  const fit = artFit(art, at.width, at.depth)
  const transform =
    (at.rotation ? `rotate(${f(at.rotation)} ${f(at.cx)} ${f(at.cy)}) ` : '') +
    `translate(${f(at.cx - fit.width / 2)} ${f(at.cy - fit.depth / 2)}) scale(${f(fit.scale)})`
  const opacity = at.opacity !== undefined && at.opacity < 1 ? ` opacity="${f(at.opacity)}"` : ''
  const elements = named ? art.elements.map((e) => element(e, fillWritten(e, at.fill, named))).join('') : artElementsMarkup(art, at.fill)
  return `<g transform="${transform}"${opacity}>${elements}</g>`
}

/** A data: URL of the artwork as an SVG image (for <img>, PowerPoint pictures and textures). */
export function artDataUrl(art: Artwork, opts: { fill?: Color; size?: number } = {}): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(artSvg(art, opts))}`
}
