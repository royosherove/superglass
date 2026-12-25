import type { ArrowHead } from '../../model/types'
import { barFace, distance, endDirections, headSize, pairLine, pairMeasure, pairOfLines, polylineLength, shortenPolyline, simplifyPolyline } from './connectors'
import type { BarWay } from './connectors'
import { lineAroundLabel, piecesOf } from './halfShown'
import type { WrittenStretch } from './halfShown'
import type { Pt } from './path'
import { freeformPoints } from './pptxShapes'
import { addText, DASH_TYPE, FIXED_LINES_SPARE, fontPoints, FREEFORM, hex, linePoints, percent, POINTS_PER_INCH, round, singleLine, textStyle, tightBox } from './pptxSlide'
import type { LineProps, Mapping, Slide } from './pptxSlide'
import type { FlatConnector, FlatHomeLoop, FlatLabel, FlatSign } from './types'

/** Connectors, loops, the signs of connectors that say a logic and the connectors' labels on a diagram slide. */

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
 *
 * The line stops at the plate of the label and goes on after it, as on the stage (`lineAroundLabel`): the two
 * stretches are objects of their own, named after the connector as the stretch before and after the label.
 * `labelled` is the connector whose label the line gives way to: itself, or for a piece of a connector with one
 * end on the slide the connector that it is a piece of.
 *
 * A connector that says a pair (`FlatConnector.pair`) is two thin lines, as in a saved SVG and by the same
 * measures: its middle line ends inside each line end (`pairLine`) and gives way to the label, and each stretch
 * that is left is two objects of that name, one to either side (`pairOfLines`), each laid as one line is and as
 * wide as one line of the pair (`pairMeasure`). Neither wears a line end: an arrow or a dot stands on a short
 * line of its own, as wide as the one line, from where the two lines end to the tip. Where the line as the slide
 * simplifies it leaves no room for a pair it is the one line.
 */
export function addConnector(slide: Slide, connector: FlatConnector, m: Mapping, labelled: FlatConnector = connector): void {
  // With one end on the slide it is drawn as its pieces, each a connector of one strength (./halfShown.ts).
  if (connector.pieces) return piecesOf(connector).forEach((piece) => addConnector(slide, piece, m, connector))
  const name = singleLine(connector.name)
  const transparency = percent(1 - connector.opacity)
  const style = (width = connector.width): LineProps => {
    const line: LineProps = {
      color: hex(connector.color),
      width: linePoints(width, m),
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

  /** A stretch of the line as objects named `objectName`, with the head of each end of the connector that it reaches (`start`, `end`). */
  const addStretch = (points: Pt[], objectName: string, start: boolean, end: boolean) => {
    const first = points[0]
    const last = points[points.length - 1]
    const length = polylineLength(points)
    if (points.length === 2 || length < 3) {
      addLine(first, last, withHeads(style(), start, end), objectName)
      return
    }

    // The piece that carries a head stays on the straight run at that end when there is one (after simplifying,
    // a straight run is a single segment), so it lies exactly on the path; on a curved end it is a short chord.
    const reach = (run: number) => (run >= 6 ? Math.min(HEAD_RUN, run) : Math.min(HEAD_RUN, length / 3))
    let startCut = start && native(connector.startHead) ? reach(distance(first, points[1])) : 0
    let endCut = end && native(connector.endHead) ? reach(distance(points[points.length - 2], last)) : 0
    if (startCut + endCut > length * 0.8) {
      startCut = startCut ? length / 3 : 0
      endCut = endCut ? length / 3 : 0
    }
    const body = shortenPolyline(points, startCut, endCut) ?? points
    if (startCut) addLine(first, body[0], withHeads(style(), true, false), `${name} (start)`)
    addRun(body, style(), objectName)
    if (endCut) addLine(body[body.length - 1], last, withHeads(style(), false, true), `${name} (end)`)
  }
  /** A run of the line with no line end, as one object: a freeform, or a line shape where it is one straight run. */
  const addRun = (body: Pt[], line: LineProps, objectName: string) => {
    const xs = body.map((p) => p.x)
    const ys = body.map((p) => p.y)
    const left = Math.min(...xs)
    const top = Math.min(...ys)
    const width = Math.max(...xs) - left
    const height = Math.max(...ys) - top
    if (body.length === 2 || width * m.scale < 1e-3 || height * m.scale < 1e-3) {
      // Nothing but one straight run is left (or the path is flat, which a freeform's box cannot be).
      addLine(body[0], body[body.length - 1], line, objectName)
    } else {
      slide.addShape(FREEFORM, {
        x: round(m.x(left)),
        y: round(m.y(top)),
        w: round(width * m.scale),
        h: round(height * m.scale),
        line,
        objectName,
        points: body.map((p, i) => ({ x: round((p.x - left) * m.scale), y: round((p.y - top) * m.scale), ...(i === 0 ? { moveTo: true } : {}) })),
      })
    }
  }
  /**
   * A head that PowerPoint draws needs a line to stand on. Where the plate of the label lies over that end of
   * the line, the head keeps a line as long as it is itself.
   */
  const addHeadAlone = (points: Pt[], atStart: boolean) => {
    const room = headSize(atStart ? connector.startHead : connector.endHead, connector.width).length
    const rest = Math.max(0, polylineLength(points) - room)
    const run = shortenPolyline(points, atStart ? 0 : rest, atStart ? rest : 0)
    if (run) addLine(run[0], run[run.length - 1], withHeads(style(), atStart, !atStart), `${name} (${atStart ? 'start' : 'end'})`)
  }

  /** The stretches that the plate of the label leaves of a line, each with its name: the connector's, or which side of the label it lies on. */
  const stretchesOf = (line: Pt[]): Array<WrittenStretch & { objectName: string }> => {
    const stretches = lineAroundLabel(line, labelled, (label) => labelPlate(label, m))
    const cut = stretches.length !== 1 || stretches[0].cutAtStart || stretches[0].cutAtEnd
    return stretches.map((stretch) => ({ ...stretch, objectName: cut ? `${name} (${stretch.cutAtStart ? 'after the label' : 'before the label'})` : name }))
  }
  /** The pair of lines along its `middle` line, between the short lines of its line ends. */
  const addPair = (middle: Pt[], { line, apart }: { line: number; apart: number }) => {
    if (native(connector.startHead)) addLine(points[0], middle[0], withHeads(style(), true, false), `${name} (start)`)
    for (const stretch of stretchesOf(middle)) {
      const lines = pairOfLines(stretch.points, apart)
      // A stretch with no length has no line beside it.
      if (lines.every((beside) => beside.length > 1)) for (const beside of lines) addRun(beside, style(line), stretch.objectName)
    }
    if (native(connector.endHead)) addLine(middle[middle.length - 1], points[points.length - 1], withHeads(style(), false, true), `${name} (end)`)
  }

  const points = simplifyPolyline(connector.points, 0.3)
  // A slide ends a stroke square, so the two lines are pulled back as far as square ends are.
  const middle = connector.pair ? pairLine(points, connector, connector.pair, false) : null
  if (connector.pair && middle) {
    addPair(middle, pairMeasure(connector.pair))
  } else {
    const stretches = stretchesOf(points)
    if (native(connector.startHead) && stretches.every((stretch) => stretch.cutAtStart)) addHeadAlone(points, true)
    for (const stretch of stretches) addStretch(stretch.points, stretch.objectName, !stretch.cutAtStart, !stretch.cutAtEnd)
    if (native(connector.endHead) && stretches.every((stretch) => stretch.cutAtEnd)) addHeadAlone(points, false)
  }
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

/** How large `addConnectorLabel` draws the plate of a label, in the units of the diagram: the line of the connector stops at its edge. */
function labelPlate(label: FlatLabel, m: Mapping): { width: number; height: number } {
  const natural = label.fontSize * m.scale * POINTS_PER_INCH
  const grow = natural > 0 && natural < MIN_LABEL_POINTS ? MIN_LABEL_POINTS / natural : 1
  return {
    width: (label.width * FIXED_LINES_SPARE + 2 * (label.plate?.padX ?? 0)) * grow,
    height: (label.height + 2 * (label.plate?.padY ?? 0)) * grow,
  }
}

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
    // A plate that is not drawn gives the box no fill: its room stands, and the letters keep their own fill.
    ...(label.plate && !label.plate.notDrawn ? { fill: { color: hex(label.plate.color), transparency: percent(1 - label.plate.opacity) } } : {}),
  })
}
