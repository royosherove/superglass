import type { ArrowHead, DashStyle } from '../../model/types'
import { barFace, distance, endDirections, headSize, polylineLength, shortenPolyline, simplifyPolyline } from './connectors'
import type { BarWay } from './connectors'
import { piecesOf } from './halfShown'
import type { Pt } from './path'
import { freeformPoints } from './pptxShapes'
import { addText, FIXED_LINES_SPARE, fontPoints, FREEFORM, hex, linePoints, percent, POINTS_PER_INCH, round, singleLine, textStyle, tightBox } from './pptxSlide'
import type { LineProps, Mapping, Slide } from './pptxSlide'
import type { FlatConnector, FlatHomeLoop, FlatLabel, FlatSign } from './types'

/** Connectors, loops, the signs of connectors that say a logic and the connectors' labels on a diagram slide. */

const DASH_TYPE: Record<DashStyle, NonNullable<LineProps['dashType']>> = { solid: 'solid', dashed: 'dash', dotted: 'sysDot' }
/** PowerPoint's own line ends. It has none that is a bar: a bar is a short line of its own (`addBars` below). */
const HEAD_TYPE: Record<ArrowHead, NonNullable<LineProps['endArrowType']>> = { none: 'none', arrow: 'triangle', dot: 'oval', bar: 'none' }
/** True for an end that PowerPoint draws itself, on the short line that carries it. */
const native = (head: ArrowHead): boolean => HEAD_TYPE[head] !== 'none'

/**
 * How much of a connector's end, in diagram units, becomes the short straight line that carries its arrowhead:
 * long enough for PowerPoint's arrowhead, short enough to stay on the straight run the router keeps at each end.
 */
const HEAD_RUN = 16

/**
 * A connector as native line objects.
 *
 * A straight connector is one line shape. A connector with bends or curves is one freeform line for its whole
 * body, drawn exactly as routed (a chain of separate line shapes shows a seam at every joint and restarts the
 * dash pattern there). Arrowheads are native line ends, but only on plain line shapes: Keynote and Quick Look
 * leave them off freeforms. So an end with a head gets a short line shape of its own, laid over the last
 * straight stretch of the path where the join cannot be seen.
 */
export function addConnector(slide: Slide, connector: FlatConnector, m: Mapping): void {
  // With one end on the slide it is drawn as its pieces, each a connector of one strength (./halfShown.ts).
  if (connector.pieces) return piecesOf(connector).forEach((piece) => addConnector(slide, piece, m))
  const name = singleLine(connector.name)
  const transparency = percent(1 - connector.opacity)
  const style = (): LineProps => {
    const line: LineProps = {
      color: hex(connector.color),
      width: linePoints(connector.width, m),
      dashType: DASH_TYPE[connector.dash],
    }
    if (transparency) line.transparency = transparency
    return line
  }
  // A line shape runs from the top-left to the bottom-right of its box; the flips turn it so that it starts
  // at `a` and ends at `b`, which is what puts a head on the right end.
  const addLine = (a: Pt, b: Pt, line: LineProps, objectName: string) =>
    slide.addShape('line', {
      x: round(m.x(Math.min(a.x, b.x))),
      y: round(m.y(Math.min(a.y, b.y))),
      w: round(Math.abs(b.x - a.x) * m.scale),
      h: round(Math.abs(b.y - a.y) * m.scale),
      flipH: b.x < a.x,
      flipV: b.y < a.y,
      line,
      objectName,
    })
  const withHeads = (line: LineProps, start: boolean, end: boolean): LineProps => {
    if (start && native(connector.startHead)) line.beginArrowType = HEAD_TYPE[connector.startHead]
    if (end && native(connector.endHead)) line.endArrowType = HEAD_TYPE[connector.endHead]
    return line
  }
  // A bar at an end: a short solid line across it, as wide and as thick as the other exports draw the bar,
  // lying against the shape, along its outline. A plain line shape, which every program that opens the deck draws.
  const addBars = () => {
    const directions = endDirections(connector.points)
    const ends: Array<{ head: ArrowHead; tip: Pt | undefined; toward: BarWay; objectName: string }> = [
      { head: connector.startHead, tip: connector.points[0], toward: connector.startFacing ?? directions.start, objectName: `${name} (start bar)` },
      {
        head: connector.endHead,
        tip: connector.points[connector.points.length - 1],
        toward: connector.endFacing ?? directions.end,
        objectName: `${name} (end bar)`,
      },
    ]
    for (const { head, tip, toward, objectName } of ends) {
      if (head !== 'bar' || !tip) continue
      const size = headSize('bar', connector.width)
      // Where the bar's face stands: the end of the line, or across the dent of the shape that the end stands in.
      const face = barFace(tip, toward)
      const middle = { x: face.x - toward.x * size.inset, y: face.y - toward.y * size.inset }
      const across = { x: -toward.y * size.halfWidth, y: toward.x * size.halfWidth }
      addLine(
        { x: middle.x + across.x, y: middle.y + across.y },
        { x: middle.x - across.x, y: middle.y - across.y },
        { ...style(), dashType: 'solid' },
        objectName,
      )
    }
  }

  const points = simplifyPolyline(connector.points, 0.3)
  const first = points[0]
  const last = points[points.length - 1]
  const length = polylineLength(points)
  if (points.length === 2 || length < 3) {
    addLine(first, last, withHeads(style(), true, true), name)
    addBars()
    return
  }

  // The piece that carries a head stays on the straight run at that end when there is one (after simplifying,
  // a straight run is a single segment), so it lies exactly on the path; on a curved end it is a short chord.
  const reach = (run: number) => (run >= 6 ? Math.min(HEAD_RUN, run) : Math.min(HEAD_RUN, length / 3))
  let startCut = native(connector.startHead) ? reach(distance(first, points[1])) : 0
  let endCut = native(connector.endHead) ? reach(distance(points[points.length - 2], last)) : 0
  if (startCut + endCut > length * 0.8) {
    startCut = startCut ? length / 3 : 0
    endCut = endCut ? length / 3 : 0
  }
  const body = shortenPolyline(points, startCut, endCut) ?? points
  if (startCut) addLine(first, body[0], withHeads(style(), true, false), `${name} (start)`)

  const xs = body.map((p) => p.x)
  const ys = body.map((p) => p.y)
  const left = Math.min(...xs)
  const top = Math.min(...ys)
  const width = Math.max(...xs) - left
  const height = Math.max(...ys) - top
  if (body.length === 2 || width * m.scale < 1e-3 || height * m.scale < 1e-3) {
    // Nothing but one straight run is left (or the path is flat, which a freeform's box cannot be).
    addLine(body[0], body[body.length - 1], style(), name)
  } else {
    slide.addShape(FREEFORM, {
      x: round(m.x(left)),
      y: round(m.y(top)),
      w: round(width * m.scale),
      h: round(height * m.scale),
      line: style(),
      objectName: name,
      points: body.map((p, i) => ({ x: round((p.x - left) * m.scale), y: round((p.y - top) * m.scale), ...(i === 0 ? { moveTo: true } : {}) })),
    })
  }
  if (endCut) addLine(body[body.length - 1], last, withHeads(style(), false, true), `${name} (end)`)
  addBars()
}

/**
 * A loop as the line objects of connectors (`addConnector`): one for each stretch of its line, named after the
 * loop, and for each arrowhead a short straight line of its own that ends in PowerPoint's triangle, from the
 * head's foot to its tip on the loop. Each can be selected and recoloured.
 */
export function addHomeLoop(slide: Slide, loop: FlatHomeLoop, m: Mapping): void {
  const line = (points: Pt[], endHead: ArrowHead, name: string): FlatConnector => ({
    id: loop.id,
    name,
    sourceId: loop.homeId,
    targetId: loop.endId,
    crossLayer: loop.crossLayer,
    points,
    color: loop.color,
    width: loop.width,
    dash: 'solid',
    opacity: 1,
    startHead: 'none',
    endHead,
    label: null,
  })
  for (const stretch of loop.stretches) addConnector(slide, line(stretch, 'none', loop.name), m)
  const { length } = headSize('arrow', loop.width)
  for (const { tip, direction } of loop.heads) {
    addConnector(slide, line([{ x: tip.x - direction.x * length, y: tip.y - direction.y * length }, tip], 'arrow', `${loop.name} (arrowhead)`), m)
  }
  for (const label of loop.labels ?? []) addConnectorLabel(slide, label, m)
}

/**
 * The sign of the logic a loop says: its paper and its ring as two ovals, the drawing inside as one freeform, each
 * named after the connector with the words of its kind, which is what a reader of the screen is told. It is as
 * faint as its connector. PowerPoint ends a stroke square where the stage ends it round.
 */
export function addLoopSign(slide: Slide, connector: FlatConnector, sign: FlatSign, m: Mapping): void {
  const name = `${singleLine(connector.name)} (${sign.words})`
  const transparency = percent(1 - connector.opacity)
  for (const part of sign.parts) {
    const box = tightBox(part.path)
    const options = {
      x: round(m.x(box.minX)),
      y: round(m.y(box.minY)),
      w: round((box.maxX - box.minX) * m.scale),
      h: round((box.maxY - box.minY) * m.scale),
      objectName: part.role === 'paper' ? name : `${name}, ${part.role}`,
      fill: part.fill ? { color: hex(part.fill), transparency } : undefined,
      line: part.stroke ? { color: hex(part.stroke), width: linePoints(part.strokeWidth, m), transparency } : undefined,
    }
    if (part.role === 'drawing') slide.addShape(FREEFORM, { ...options, points: freeformPoints(part.path, { x: box.minX, y: box.minY }, m) })
    else slide.addShape('ellipse', options)
  }
}

/**
 * A connector's label is never set smaller than this on a slide, in points. Labels have one size whatever
 * the size of the names around them, so on a large diagram whose names can still be read they would not be.
 * A label is a small plate lying on its line: it can grow where it is.
 */
export const MIN_LABEL_POINTS = 6

export function addConnectorLabel(slide: Slide, label: FlatLabel, m: Mapping): void {
  const padX = label.plate?.padX ?? 0
  const padY = label.plate?.padY ?? 0
  const natural = label.fontSize * m.scale * POINTS_PER_INCH
  const grow = natural > 0 && natural < MIN_LABEL_POINTS ? MIN_LABEL_POINTS / natural : 1
  // Lines are fixed here (no wrapping in PowerPoint) so the plate can hug the text; a little spare width
  // absorbs the difference between the label font and the deck's.
  const width = (label.width * FIXED_LINES_SPARE + 2 * padX) * grow
  const height = (label.height + 2 * padY) * grow
  addText(slide, label.lines.join('\n'), {
    x: round(m.x(label.x - width / 2)),
    y: round(m.y(label.y - height / 2)),
    w: round(width * m.scale),
    h: round(height * m.scale),
    ...textStyle(label, m),
    fontSize: fontPoints(label.fontSize * grow, m),
    wrap: false,
    margin: 0,
    isTextBox: true,
    objectName: `Label: ${singleLine(label.lines[0] ?? '')}`,
    ...(label.plate ? { fill: { color: hex(label.plate.color), transparency: percent(1 - label.plate.opacity) } } : {}),
  })
}
