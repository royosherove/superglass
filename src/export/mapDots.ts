import type { StageHeld } from './filmCard'

/**
 * The dots in the small map of the card of a film (../ui/neighbours/NeighbourMap.tsx). The photograph of the card
 * (./cardPhoto.ts) is of one moment and holds none: the pen draws them over it, picture by picture, along the
 * strokes of the map as they lay when the photograph was made.
 *
 * WHAT A DOT LOOKS LIKE IS READ FROM THE PAGE: its size, its edge and its colour are what the sheet of the dots
 * (../ui/neighbours/flow.css) gives a stroke of a map that wears `data-flow`. A map in a film wears none, so it
 * is put on for the reading and taken off again in the same turn: nothing is painted between the two. The colours
 * that the computer of whoever saves may force on a page are kept off it for as long. Where a
 * dot is comes from whoever asks, by the beat of the dots on the stage (./hoverLaid.ts).
 *
 * It takes nothing of the app for itself, as the photographer that it comes with.
 */

/** How far the dots have come in the beat of a picture, and whether it is a beat in which a stroke with two ways is gone back along; `still` where arrowheads stand in their place. */
export type MapBeat = { readonly phase: number; readonly back: boolean } | 'still'

/** A stroke of the map whose connectors carry: where its box lies in the card, in pixels of the screen, and how its marks look. */
export interface MapStroke {
  readonly left: number
  readonly top: number
  readonly width: number
  readonly height: number
  readonly colour: string
  /** The dot goes there and back. */
  readonly bothWays: boolean
  /** The box of the dot, and the part of it across which its colour is whole. */
  readonly dot: { readonly size: number; readonly whole: number }
  /** The arrowhead that stands still: its width and its height. */
  readonly head: { readonly width: number; readonly height: number }
}

/** The lengths of a `background-size` in pixels: those of its first picture. */
const lengths = (style: CSSStyleDeclaration): number[] => style.backgroundSize.split(',')[0].split(' ').map((length) => Number.parseFloat(length))

/** The strokes of the small map of a card on the page that wear dots; none in a card without a map. */
export function mapStrokes(card: HTMLElement): MapStroke[] {
  const map = card.querySelector<HTMLElement>('.neighbours')
  const strokes = [...(map?.querySelectorAll<SVGElement>('.neighbours__stroke[data-way]') ?? [])]
  if (!map || strokes.length === 0) return []
  const on = card.getBoundingClientRect()
  const worn = ['data-flow', 'style'].map((name) => [name, map.getAttribute(name)] as const)
  map.style.setProperty('forced-color-adjust', 'none')
  const wearing = <T>(flow: string, look: (style: CSSStyleDeclaration, stroke: SVGElement) => T): T[] => {
    map.setAttribute('data-flow', flow)
    return strokes.map((stroke) => look(getComputedStyle(stroke), stroke))
  }
  const heads = wearing('still', (style) => {
    // The head is two pictures, its upper half and its lower.
    const [width, half] = lengths(style)
    return { width, height: 2 * half }
  })
  const all = wearing('travel', (style, stroke) => {
    const box = stroke.getBoundingClientRect()
    const whole = /([\d.]+)%/.exec(style.backgroundImage)
    return { left: box.left - on.left, top: box.top - on.top, width: box.width, height: box.height, colour: style.color, bothWays: stroke.dataset.way === 'both', dot: { size: lengths(style)[0], whole: whole ? Number(whole[1]) / 100 : 1 } }
  })
  for (const [name, value] of worn) {
    if (value === null) map.removeAttribute(name)
    else map.setAttribute(name, value)
  }
  return all.map((stroke, at) => ({ ...stroke, head: heads[at] })).filter(({ dot }) => dot.size > 0)
}

/**
 * Draws the marks of `strokes` at one beat. `card`: where the corner of the card lies in the film, and how many
 * pixels of it one of the screen is. A dot begins just left of the box of its stroke and ends just right of it,
 * and the box cuts it, as on the page.
 */
export function drawMapDots(pen: Pick<CanvasRenderingContext2D, 'save' | 'restore' | 'beginPath' | 'rect' | 'clip' | 'arc' | 'moveTo' | 'lineTo' | 'closePath' | 'fill' | 'fillStyle'>, strokes: readonly MapStroke[], beat: MapBeat, card: StageHeld): void {
  for (const { left, top, width, height, colour, bothWays, dot, head } of strokes) {
    const x = (across: number): number => card.left + (left + across) * card.scale
    const y = (down: number): number => card.top + (top + height / 2 + down) * card.scale
    pen.save()
    pen.beginPath()
    pen.rect(x(0), y(-height / 2), width * card.scale, height * card.scale)
    pen.clip()
    pen.beginPath()
    if (beat === 'still') {
      pen.moveTo(x((width - head.width) / 2), y(-head.height / 2))
      pen.lineTo(x((width + head.width) / 2), y(0))
      pen.lineTo(x((width - head.width) / 2), y(head.height / 2))
      pen.closePath()
    } else {
      const gone = bothWays && beat.back ? 1 - beat.phase : beat.phase
      // The colour fades from `whole` to the edge of the box: the pen draws the circle half way between.
      pen.arc(x(gone * (width + dot.size) - dot.size / 2), y(0), (dot.size / 2) * ((1 + dot.whole) / 2) * card.scale, 0, 2 * Math.PI)
    }
    pen.fillStyle = colour
    pen.fill()
    pen.restore()
  }
}
