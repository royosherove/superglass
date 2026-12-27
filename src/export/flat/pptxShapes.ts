import type PptxGenJS from 'pptxgenjs'
import { cornerRadius, cutDrawn, hexagonInset, parallelogramSkew } from '../../geometry/outline'
import { cornerArcAt, rounderThanOwn, roundForTitle, zoneTitle } from '../../geometry/zoneTitle'
import { radiusDrawn } from '../../model/radiusWord'
import type { Color, ID } from '../../model/types'
import { measureMono } from '../monoWords'
import { blockWidth, measureText, wrapText } from '../text'
import { artBox } from './build'
import { insideTitle } from './deck'
import { flatten, polygon } from './path'
import type { Box, PathCommand, Pt } from './path'
import { containPicture, pictureSize } from './pictureSize'
import { artPictureKey, signPictureKey } from './pictures'
import {
  addLinkedShape,
  addLabelText,
  DASH_TYPE,
  FIXED_LINES_SPARE,
  footprint,
  frameOf,
  FREEFORM,
  hex,
  insets,
  linePoints,
  nameGrowth,
  nameStyle,
  ON_THE_PAGE,
  percent,
  round,
  singleLine,
  slideLink,
  tightBox,
} from './pptxSlide'
import type { LineProps, Mapping, Seat, ShapeName, Slide, SlideLink, TextOptions } from './pptxSlide'
import { BRACKETS_ROLE, canCapRadius, cornerLength, DASHES_ROLE, LABEL_PAD, TAB_ROLE, WALL_ROLE } from './symbols'
import type { FlatImage, FlatKey, FlatLabel, FlatPart, FlatShape, FlatZoneSign } from './types'

/**
 * Shapes on a diagram slide.
 *
 * Presets wherever PowerPoint has one that Keynote and Quick Look also draw (rectangle, rounded rectangle,
 * diamond, ellipse, hexagon, parallelogram, can). Clouds, sticky notes and the person / figure pictograms are
 * freeforms traced from the same outlines as the SVG: PowerPoint's own "cloud" and "folded corner" presets are
 * simply left out by Apple's importer, which would lose those shapes in previews.
 *
 * A shape made of artwork is a picture of the artwork (a PNG, which every program shows; see `artPicture` in
 * pptx.ts) with its name in a text box, under it or on it. The picture is placed at the size the artwork has
 * in its shape (fitted, centred, never stretched: `artBox`), so it is the same picture as on the stage.
 *
 * A shape that has a diagram inside gets the stacked-sheets mark at its top-right corner. When that diagram has
 * a slide in the deck, the shape, its caption and the mark are all links to it.
 *
 * A shape that has a state wears the mark of the state at its bottom left, named after the shape with the state
 * in brackets, which is where the selection pane says it. The key of the states of a slide lies under the drawing.
 */

function fillOf(shape: FlatShape, color: Color | null, fillOpacity = shape.fillOpacity): PptxGenJS.ShapeFillProps | undefined {
  if (!color) return undefined
  const transparency = percent(1 - shape.opacity * fillOpacity)
  return transparency ? { color: hex(color), transparency } : { color: hex(color) }
}

function outlineOf(shape: FlatShape, m: Mapping): LineProps | undefined {
  if (!shape.stroke) return undefined
  const line: LineProps = { color: hex(shape.stroke), width: linePoints(shape.strokeWidth, m) }
  const transparency = percent(1 - shape.opacity * (shape.strokeOpacity ?? 1))
  if (transparency) line.transparency = transparency
  return line
}

/** Adds a shape with its text inside (PowerPoint wraps the text itself), or without text when there is none. */
function addBody(slide: Slide, name: ShapeName, options: TextOptions, label: FlatLabel | null, m: Mapping, link: SlideLink | null): void {
  if (label) addLabelText(slide, label, label.text, { ...options, ...nameStyle(label, m), shape: name }, link)
  else addLinkedShape(slide, name, options as PptxGenJS.ShapeProps, link)
}

/**
 * A preset's first adjustment, as pptxgenjs sets it (`rectRadius`): a length that PowerPoint reads relative to
 * the shape's short side. That is the corner radius of a rounded rectangle, and equally the inset of a
 * hexagon's corners, the slant of a parallelogram and the height of a can's lid.
 */
function adjustment(units: number, m: Mapping): number {
  return round(Math.max(0.0001, units * m.scale))
}

/**
 * A shape drawn with one of PowerPoint's presets. Its name is the preset's own text, except on a rotated shape,
 * whose own text would turn with it: there the name is a level text box over the shape.
 */
function addPreset(slide: Slide, shape: FlatShape, m: Mapping, link: SlideLink | null): void {
  // A freeform holds its own text by its box and not clear of its corners, and a plate lies where the flat shapes laid the title: the title of such a zone is a level text box too.
  const own = shape.rotation || (shape.kind === 'zone' && laidAsFlat(shape)) ? null : shape.label
  addPresetBody(slide, shape, own, m, link)
  if (shape.label && !own) addTextBox(slide, shape, shape.kind === 'zone' ? levelTitle(shape, shape.label) : shape.label, m, `${singleLine(shape.name)} (label)`, link)
}

/**
 * How far east the round corners of a zone moved its sign and its title in the flat shapes: what the arc of the
 * corner takes at the top of their row, or less where the arc gave way in a narrow zone. A slide takes it off
 * again: there both stand as in a zone that says no radius, where the text of its rounded rectangle begins.
 */
function arcTaken(zone: FlatShape): number {
  if (laidAsFlat(zone)) return 0
  // The corner that the flat shapes laid by: at most half the short side of what a part of a large drawing keeps of the zone.
  const radius = radiusDrawn('zone', { width: zone.width, depth: zone.height }, { radius: cornerLength(zone.radius) })
  const plain = zoneTitle({ width: 0, fontSize: 0 })
  const whole = cornerArcAt(roundForTitle(radius), plain.north)
  // The first thing of the row, as it was laid: the sign, or the title where no sign stands before it.
  const first = zone.sign ? { x: zone.sign.x - zone.sign.radius, y: zone.sign.y - zone.sign.radius } : zone.label
  if (whole === 0 || !first) return 0
  // The zone as it stands has its north edge that far above the row: turned a quarter, its depth lies where its width lay.
  const deep = 2 * (plain.north - first.y)
  const wide = Math.abs(deep - zone.height) <= Math.abs(deep - zone.width) ? zone.width : zone.height
  const laid = first.x + wide / 2 - plain.sign
  // Where the whole arc was laid it is taken off to the last digit.
  return whole - laid < 1e-9 ? whole : Math.max(0, laid)
}

/**
 * The text rectangle of the preset `roundRect`: the share of its corner radius by which the rounded rectangle of
 * a slide holds its own text in from every side.
 */
const ROUND_RECT_TEXT_INSET = 1 - Math.SQRT1_2

/**
 * How much further in and down the rounded rectangle of a zone holds its own text than that of the same zone
 * with no radius: nothing up to the corner that a zone has by itself. The sign of the zone and the level title
 * of a zone turned a quarter stand that much further in and down where the zone has the room (`heldInRoom`):
 * where the text of the rectangle begins, inside its wall.
 */
function heldIn(zone: FlatShape): number {
  if (laidAsFlat(zone)) return 0
  return ROUND_RECT_TEXT_INSET * rounderThanOwn(radiusDrawn('zone', { width: zone.width, depth: zone.height }, { radius: cornerLength(zone.radius) }))
}

/** `held`, or the `room` where that is less, and never under nothing. A room that is no number keeps what is held. */
function withinRoom(held: number, room: number): number {
  return room < held ? Math.max(0, room) : held
}

/**
 * How far in and down the first thing in the row of a zone's title is held, its sign or else its title: as the
 * rectangle holds its own text, and at most by half the room that the short side of the zone leaves past the
 * inset of the title on both sides and the sign: the sign stands no nearer the far edge than the near one. A
 * level title is held with its sign, so it too begins no nearer the east edge of the zone as it stands than the
 * north one. A zone barely larger than its sign keeps the sign where it stands with no radius. So does a zone
 * turned by no quarter turn: its sign and its title lie level, and its wall leans away under them.
 */
function heldInRoom(zone: FlatShape): number {
  if ((zone.rotation || 0) % 90 !== 0) return 0
  const signWidth = zone.sign ? 2 * zone.sign.radius : 0
  const { sign: inset, west } = zoneTitle({ width: 0, fontSize: 0 }, signWidth)
  const room = (Math.min(zone.width, zone.height) - 2 * inset - signWidth) / 2
  // A turned zone that bears a title has a level one. Turned a quarter, its depth lies where its width lay.
  const stands = zone.rotation % 180 === 0 ? zone.width : zone.height
  const titleRoom = zone.rotation && zone.label ? (stands - inset - west) / 2 : room
  return withinRoom(heldIn(zone), Math.min(room, titleRoom))
}

/**
 * The title of a turned zone for its level text box, laid as in a zone that says no radius and, where the zone
 * is turned a quarter, held in as the rectangle holds its own text: begun with the arc taken off, as far down
 * as the sign of its row, as much further in where the zone as it stands has that room east of where the title
 * begins, and wrapped anew in the room of a zone with no radius, as much narrower on each side.
 */
function levelTitle(zone: FlatShape, label: FlatLabel): FlatLabel {
  const arc = arcTaken(zone)
  const down = heldInRoom(zone)
  if (arc === 0 && down === 0) return label
  const signWidth = zone.sign ? 2 * zone.sign.radius : 0
  const x = label.x - arc
  const plain = zoneTitle({ width: 0, fontSize: 0 }, signWidth)
  // The title says how wide the zone stands: it begins this far in from the west edge, which lies half a width west of the middle.
  const width = 2 * (plain.west - x)
  const held = withinRoom(down, width - plain.west)
  const maxWidth = Math.max(label.fontSize, zoneTitle({ width, fontSize: label.fontSize }, signWidth).width - 2 * held)
  const measure = label.font === 'mono' ? measureMono : measureText
  const lines = wrapText(label.text, maxWidth, label.fontSize, label.bold, { italic: label.italic, measure, wholeWords: label.wholeWords })
  return { ...label, x: x + held, y: label.y + down, maxWidth, lines, width: blockWidth(lines, label.fontSize, label.bold, label.italic, measure), height: lines.length * label.lineHeight }
}

/**
 * The body of a shape that draws its corners cut straight, as the flat shape draws it: a slide lays that outline
 * as one freeform, since no preset has those corners. Nothing where no cut is drawn, and where the shape draws no body.
 */
function cutBody(shape: FlatShape): FlatPart | undefined {
  return cutDrawn(shape.kind, shape.width, shape.height, shape.radius) === undefined ? undefined : shape.parts.find((part) => part.role === 'body')
}

/** The plate under the title of a zone that shows its title on a tab, as the flat shape draws it. Nothing where the zone draws no tab. */
function tabPlate(zone: FlatShape): FlatPart | undefined {
  return zone.parts.find((part) => part.role === TAB_ROLE)
}

/**
 * Whether the sign and the title of a zone stay on a slide where the flat shapes laid them. A zone whose corners
 * are cut is no rounded rectangle there, and the plate of a tab lies under the title as the flat shapes laid it:
 * neither is moved to where a rounded rectangle would begin its own text.
 */
function laidAsFlat(zone: FlatShape): boolean {
  return cutBody(zone) !== undefined || tabPlate(zone) !== undefined
}

/** A body whose corners are cut, as one freeform with what the preset of the shape would bear: its name, its fill, its line and, as its own text, `label`. */
function addCutBody(slide: Slide, shape: FlatShape, body: FlatPart, base: TextOptions, label: FlatLabel | null, m: Mapping, link: SlideLink | null): void {
  const box = tightBox(body.path)
  const options = { ...base, ...frameOf(shape, box, m), points: freeformPoints(body.path, { x: box.minX, y: box.minY }, m) }
  if (label) addLabelText(slide, label, label.text, { ...options, ...nameStyle(label, m), shape: FREEFORM } as TextOptions, link)
  else addLinkedShape(slide, FREEFORM, options as PptxGenJS.ShapeProps, link)
}

function addPresetBody(slide: Slide, shape: FlatShape, label: FlatLabel | null, m: Mapping, link: SlideLink | null): void {
  const { kind, width, height } = shape
  const cut = cutBody(shape)
  const base: TextOptions = {
    ...frameOf(shape, footprint(shape), m),
    objectName: singleLine(shape.name),
    fill: fillOf(shape, shape.fill),
    line: outlineOf(shape, m),
    margin: insets(LABEL_PAD, 0, LABEL_PAD, 0, m),
  }
  const adjust = (units: number) => adjustment(units, m)
  switch (kind) {
    case 'box':
    case 'roundedBox':
      if (cut) return addCutBody(slide, shape, cut, base, label, m, link)
      // A box is a plain rectangle until its style says a corner radius: then it is the rounded rectangle of that corner.
      if (kind === 'box' && shape.radius === undefined) return addBody(slide, 'rect', base, label, m, link)
      return addBody(slide, 'roundRect', { ...base, rectRadius: adjust(cornerRadius(kind, width, height, shape.radius)) }, label, m, link)
    case 'zone': {
      // The title begins after the sign that the zone wears before it. Asked with no radius: a rounded rectangle
      // of a slide holds its own text clear of its corners.
      const title = zoneTitle({ width, fontSize: label?.fontSize ?? 0 }, shape.sign ? 2 * shape.sign.radius : 0)
      addZoneTab(slide, shape, m, link)
      addZoneWall(slide, shape, m, link)
      if (cut) addCutBody(slide, shape, cut, base, null, m, link)
      else
        addBody(
          slide,
          'roundRect',
          { ...base, rectRadius: adjust(cornerRadius(kind, width, height, shape.radius)), margin: insets(title.west, title.north * 0.75, title.east, 0, m) },
          label,
          m,
          link,
        )
      addZoneDashes(slide, shape, m, link)
      return addZoneBrackets(slide, shape, m, link)
    }
    case 'diamond':
      return addBody(slide, 'diamond', { ...base, margin: 0 }, label, m, link)
    case 'ellipse':
      return addBody(slide, 'ellipse', { ...base, margin: 0 }, label, m, link)
    case 'hexagon':
      return addBody(slide, 'hexagon', { ...base, margin: 0, rectRadius: adjust(hexagonInset(width, height)) }, label, m, link)
    case 'parallelogram':
      return addBody(slide, 'parallelogram', { ...base, margin: 0, rectRadius: adjust(parallelogramSkew(width, height)) }, label, m, link)
    case 'cylinder':
      return addBody(slide, 'can', { ...base, rectRadius: adjust(2 * Math.min(canCapRadius(width, height), height / 4)) }, label, m, link)
    case 'pipe': {
      // A can on its side: the preset turned a quarter turn (its lid ends up at the east end), with the text
      // turned back so that it still reads left to right.
      const lying = { minX: -height / 2, minY: -width / 2, maxX: height / 2, maxY: width / 2 }
      return addBody(
        slide,
        'can',
        { ...base, ...frameOf(shape, lying, m, 90), vert: 'vert270', rectRadius: adjust(2 * Math.min(canCapRadius(width, height), width / 4)) },
        label,
        m,
        link,
      )
    }
    default:
      return addBody(slide, 'rect', base, label, m, link)
  }
}

/** Freeform points for a path, relative to the top-left corner of its box, in inches. */
export function freeformPoints(path: readonly PathCommand[], origin: Pt, m: Mapping): NonNullable<PptxGenJS.ShapeProps['points']> {
  const px = (x: number) => round((x - origin.x) * m.scale)
  const py = (y: number) => round((y - origin.y) * m.scale)
  const points: NonNullable<PptxGenJS.ShapeProps['points']> = []
  for (const c of path) {
    if (c.op === 'Z') points.push({ close: true })
    else if (c.op === 'M') points.push({ x: px(c.x), y: py(c.y), moveTo: true })
    else if (c.op === 'L') points.push({ x: px(c.x), y: py(c.y) })
    else points.push({ x: px(c.x), y: py(c.y), curve: { type: 'cubic', x1: px(c.x1), y1: py(c.y1), x2: px(c.x2), y2: py(c.y2) } })
  }
  return points
}

/**
 * The plate under the title of a zone that shows its title on a tab, under the wall and the floor of the zone: one
 * closed freeform with no line, as strong as the flat shape paints it. A plate that a slide would write with no
 * width or no depth is left out: the title stands without it.
 */
function addZoneTab(slide: Slide, shape: FlatShape, m: Mapping, link: SlideLink | null): void {
  const tab = tabPlate(shape)
  if (!tab) return
  const box = tightBox(tab.path)
  const frame = frameOf(shape, box, m)
  if (!(frame.w > 0 && frame.h > 0)) return
  const options: PptxGenJS.ShapeProps = {
    ...frame,
    objectName: `${singleLine(shape.name)} (${tab.role})`,
    fill: fillOf(shape, tab.fill, tab.fillOpacity),
    points: freeformPoints(tab.path, { x: box.minX, y: box.minY }, m),
  }
  addLinkedShape(slide, FREEFORM, options, link)
}

/** A zone's wall seen from above, under the zone's own frame: its band as one freeform with a hole, as strong as the stage paints the wall. */
function addZoneWall(slide: Slide, shape: FlatShape, m: Mapping, link: SlideLink | null): void {
  const wall = shape.parts.find((part) => part.role === WALL_ROLE)
  if (!wall) return
  const box = tightBox(wall.path)
  const options: PptxGenJS.ShapeProps = {
    ...frameOf(shape, box, m),
    objectName: `${singleLine(shape.name)} (${wall.role})`,
    fill: fillOf(shape, wall.fill, wall.fillOpacity),
    points: freeformPoints(wall.path, { x: box.minX, y: box.minY }, m),
  }
  addLinkedShape(slide, FREEFORM, options, link)
}

/** The line of a zone's dashes or brackets on a slide: as wide and as strong as the stage paints their kerb. */
function kerbLine(shape: FlatShape, kerb: FlatPart & { stroke: Color }, m: Mapping): LineProps {
  const transparency = percent(1 - shape.opacity * (kerb.strokeOpacity ?? 1))
  return { color: hex(kerb.stroke), width: linePoints(kerb.strokeWidth, m), ...(transparency && { transparency }) }
}

/** A line of a zone's frame over the zone's floor: one freeform with no fill, named after the zone with `what` it is. */
function addKerb(slide: Slide, shape: FlatShape, what: string, path: readonly PathCommand[], line: LineProps, m: Mapping, link: SlideLink | null): void {
  const box = tightBox(path)
  const options: PptxGenJS.ShapeProps = {
    ...frameOf(shape, box, m),
    objectName: `${singleLine(shape.name)} (${what})`,
    line,
    points: freeformPoints(path, { x: box.minX, y: box.minY }, m),
  }
  addLinkedShape(slide, FREEFORM, options, link)
}

const strokedPart = (shape: FlatShape, role: string) => shape.parts.find((part): part is FlatPart & { stroke: Color } => part.role === role && part.stroke !== null)

/** The frame of a zone that says a dash, over the zone's floor: one freeform whose line is in PowerPoint's own dashes. */
function addZoneDashes(slide: Slide, shape: FlatShape, m: Mapping, link: SlideLink | null): void {
  const frame = strokedPart(shape, DASHES_ROLE)
  if (!frame || !shape.dash) return
  addKerb(slide, shape, frame.role, frame.path, { ...kerbLine(shape, frame, m), dashType: DASH_TYPE[shape.dash] }, m, link)
}

/** The corner brackets of a zone, over the zone's floor: each bracket an open freeform of its own, numbered in the order of the outline. */
function addZoneBrackets(slide: Slide, shape: FlatShape, m: Mapping, link: SlideLink | null): void {
  const frame = strokedPart(shape, BRACKETS_ROLE)
  if (!frame) return
  const line = kerbLine(shape, frame, m)
  flatten(frame.path).forEach((bracket, at) => addKerb(slide, shape, `${frame.role} ${at + 1}`, polygon(bracket, false), line, m, link))
}

/** A shape drawn as one freeform per part (clouds, sticky notes, the person and figure pictograms). */
function addFreeform(slide: Slide, shape: FlatShape, m: Mapping, link: SlideLink | null): void {
  const name = singleLine(shape.name)
  const faceLabel = shape.label && shape.label.valign === 'middle' ? shape.label : null
  // The first part carries the name as its own text, unless the shape is rotated: its text would turn with it.
  const own = shape.rotation ? null : faceLabel
  shape.parts.forEach((part: FlatPart, index) => {
    const box = tightBox(part.path)
    const options: TextOptions = {
      ...frameOf(shape, box, m),
      objectName: index === 0 ? name : `${name} (${part.role})`,
      fill: fillOf(shape, part.fill),
      line: outlineOf(shape, m),
      margin: insets(LABEL_PAD, 0, LABEL_PAD, 0, m),
    }
    const label = index === 0 ? own : null
    if (part.role === 'head') {
      addLinkedShape(slide, 'ellipse', options as PptxGenJS.ShapeProps, link)
      return
    }
    const points = freeformPoints(part.path, { x: box.minX, y: box.minY }, m)
    if (label) addLabelText(slide, label, label.text, { ...options, ...nameStyle(label, m), shape: FREEFORM, points } as TextOptions, link)
    else addLinkedShape(slide, FREEFORM, { ...options, points } as PptxGenJS.ShapeProps, link)
  })
  // A name that no part carries is a text box: the shape itself where nothing is drawn (no fill and no outline), else a level label over the parts.
  if (shape.parts.length === 0 && faceLabel) addTextBox(slide, shape, faceLabel, m, name, link)
  else if (faceLabel && !own) addTextBox(slide, shape, faceLabel, m, `${name} (label)`, link)
}

/**
 * A text box for a label that is not inside a shape: a caption below a pictogram, a name on artwork, the name of a
 * rotated shape, or free text. It lies level with the slide however its shape is rotated.
 */
function addTextBox(slide: Slide, shape: Seat, label: FlatLabel, m: Mapping, name: string, link: SlideLink | null): void {
  // A name that is set larger than the slide's scale makes it gets the room for it, about the same anchor.
  const grow = nameGrowth(label, m)
  // The lines are those of the drawing and PowerPoint breaks none of them again: the box is as wide as the
  // room, or as a line that runs wider than the room, with the spare of fixed lines.
  const width = Math.max(label.maxWidth, label.width) * FIXED_LINES_SPARE * grow
  const left = label.align === 'middle' ? label.x - width / 2 : label.x
  // A little spare height keeps the last line clear when PowerPoint's font runs taller than ours.
  const height = label.height * 1.15 * grow
  const top = label.valign === 'middle' ? label.y - height / 2 : label.y
  const box = { minX: left, minY: top, maxX: left + width, maxY: top + height }
  // The box is counted from the middle of the shape and never turned.
  const frame = frameOf({ ...shape, rotation: 0 }, box, m)
  addLabelText(
    slide,
    label,
    label.lines.join('\n'),
    {
      ...frame,
      ...nameStyle(label, m),
      objectName: name,
      wrap: false,
      margin: 0,
      isTextBox: true,
    },
    link,
  )
}

/** A small round mark: where its middle is, how far its plate reaches from there, and its parts, back to front: the `plate`, then what lies on it. */
interface RoundMark {
  x: number
  y: number
  radius: number
  parts: readonly FlatPart[]
}

/**
 * A small round mark, on a shape or on the page: its plate as an oval named `name`, and what lies on the plate
 * as a freeform each, named after the plate with the role of the part.
 */
function addRoundMark(slide: Slide, seat: Seat, mark: RoundMark, name: string, m: Mapping, link: SlideLink | null): void {
  for (const part of mark.parts) {
    const plate = part.role === 'plate'
    const box = plate ? { minX: mark.x - mark.radius, minY: mark.y - mark.radius, maxX: mark.x + mark.radius, maxY: mark.y + mark.radius } : tightBox(part.path)
    const options: PptxGenJS.ShapeProps = {
      ...frameOf(seat, box, m),
      objectName: plate ? name : `${name}, ${part.role}`,
      fill: part.fill ? { color: hex(part.fill) } : undefined,
      line: part.stroke ? { color: hex(part.stroke), width: linePoints(part.strokeWidth, m) } : undefined,
    }
    if (plate) addLinkedShape(slide, 'ellipse', options, link)
    else addLinkedShape(slide, FREEFORM, { ...options, points: freeformPoints(part.path, { x: box.minX, y: box.minY }, m) }, link)
  }
}

/**
 * The sign of a zone: a picture of its artwork (a PNG, as a shape made of artwork is one), before the title. It
 * lies level with the slide however its zone is turned, as the name of a turned shape does. Every sign of one
 * artwork on a slide is one picture in the deck: the name of the artwork is what the deck knows the picture by.
 * Where the picture could not be made, none is added.
 */
function addZoneSign(slide: Slide, shape: FlatShape, sign: FlatZoneSign, name: string, m: Mapping, pictures: ReadonlyMap<string, string | null>, link: SlideLink | null): void {
  const data = pictures.get(signPictureKey(sign))
  if (!data) return
  // Seated in the zone as it stands, with the arc of a round corner taken off and held in as the title of a slide is: beside it.
  const held = heldInRoom(shape)
  const { radius } = sign
  const x = sign.x - arcTaken(shape) + held
  const y = sign.y + held
  // The box is counted from the middle of the zone and never turned.
  const frame = frameOf({ ...shape, rotation: 0 }, { minX: x - radius, minY: y - radius, maxX: x + radius, maxY: y + radius }, m)
  slide.addImage({ ...frame, path: `${sign.artwork}.png`, data, objectName: name, altText: sign.says, ...(link ? { hyperlink: { ...link } } : {}) })
}

/**
 * The marks of a shape: the stacked sheets of a diagram inside it, then the marks at its corners (the mark of
 * its state), then the sign of a zone. A mark turns with the shape, and each is a link where the shape is one.
 */
function addMarks(slide: Slide, shape: FlatShape, m: Mapping, pictures: ReadonlyMap<string, string | null>, link: SlideLink | null): void {
  const name = singleLine(shape.name)
  if (shape.inside) addRoundMark(slide, shape, shape.inside, `${name} (diagram inside)`, m, link)
  for (const mark of shape.marks ?? []) addRoundMark(slide, shape, mark, `${name} (${mark.role} ${singleLine(mark.word)})`, m, link)
  if (shape.sign) addZoneSign(slide, shape, shape.sign, `${name} (${shape.sign.role} ${singleLine(shape.sign.word)})`, m, pictures, link)
}

/**
 * The key of the states that a slide shows, where the page has it (./key.ts): its title, then for each state
 * its mark and its words, and the line that says how many states more there are. Each is named after what it says.
 */
export function addStatesKey(slide: Slide, key: FlatKey, m: Mapping): void {
  const words = (label: FlatLabel) => addTextBox(slide, ON_THE_PAGE, label, m, `Key: ${singleLine(label.text)}`, null)
  words(key.title)
  for (const row of key.rows) {
    const plate = tightBox(row.parts[0].path)
    const mark = { x: (plate.minX + plate.maxX) / 2, y: (plate.minY + plate.maxY) / 2, radius: (plate.maxX - plate.minX) / 2, parts: row.parts }
    addRoundMark(slide, ON_THE_PAGE, mark, `Key: ${singleLine(row.word)}`, m, null)
    words(row.label)
  }
  if (key.more) words(key.more)
}

export { artPictureKey }

/**
 * The box an image shape's picture is placed in: the one the flat diagram gives it, which has the picture's
 * proportions. A picture whose size could not be read there (a format redrawn as a PNG for the deck) is fitted
 * into that box here, from the size of what the deck carries: a slide stretches a picture over its frame.
 */
function pictureBox(image: FlatImage, data: string): Box {
  const box = { minX: image.x, minY: image.y, maxX: image.x + image.width, maxY: image.y + image.height }
  return image.fitted ? box : containPicture(box, pictureSize(data))
}

function addShapeBody(slide: Slide, shape: FlatShape, m: Mapping, pictures: ReadonlyMap<string, string | null>, link: SlideLink | null): void {
  const name = singleLine(shape.name)
  switch (shape.kind) {
    case 'art': {
      // The picture keeps its proportions: a shape that is wider or deeper than its artwork has room to spare.
      const frame = frameOf(shape, artBox(shape), m)
      const key = shape.image?.href ?? artPictureKey(shape)
      const data = key ? pictures.get(key) : null
      if (data) {
        const transparency = percent(1 - shape.opacity)
        // A picture registers its link in its own way, so it gets a link object of its own.
        slide.addImage({ ...frame, data, objectName: name, altText: name, ...(transparency ? { transparency } : {}), ...(link ? { hyperlink: { ...link } } : {}) })
      } else {
        // Artwork that cannot be found, or that could not be drawn here: a plain block keeps its place.
        addLinkedShape(slide, 'rect', { ...frame, fill: fillOf(shape, shape.fill), line: outlineOf(shape, m), objectName: name }, link)
      }
      if (shape.label) addTextBox(slide, shape, shape.label, m, `${name} (${shape.label.valign === 'middle' ? 'label' : 'caption'})`, link)
      return
    }
    case 'text':
      // Rotated free text stays level, as on the stage: a text box where its words lie, not its turned footprint.
      if (shape.label && shape.rotation) addTextBox(slide, shape, shape.label, m, name, link)
      else if (shape.label) {
        const box = footprint(shape)
        addLabelText(slide, shape.label, shape.label.text, { ...frameOf(shape, box, m), ...nameStyle(shape.label, m), objectName: name, margin: 0, isTextBox: true }, link)
      }
      return
    case 'cloud':
    case 'note':
      addFreeform(slide, shape, m, link)
      return
    case 'person':
    case 'actor':
      addFreeform(slide, shape, m, link)
      if (shape.label) addTextBox(slide, shape, shape.label, m, `${name} (caption)`, link)
      return
    case 'image': {
      const data = shape.image ? pictures.get(shape.image.href) : null
      // The card: the slab the picture lies on, in the shape's fill and with its outline. It shows around a
      // picture of other proportions than its shape and through a picture's transparent parts, as on the stage.
      // It alone keeps the shape's place when there is no picture, or one that cannot be shown here.
      addLinkedShape(
        slide,
        'roundRect',
        {
          ...frameOf(shape, footprint(shape), m),
          fill: fillOf(shape, shape.fill),
          line: outlineOf(shape, m),
          rectRadius: adjustment(cornerRadius(shape.kind, shape.width, shape.height), m),
          objectName: data ? `${name} (card)` : name,
        },
        link,
      )
      if (data && shape.image) {
        const transparency = percent(1 - shape.opacity)
        // A picture registers its link in its own way, so it gets a link object of its own.
        slide.addImage({
          ...frameOf(shape, pictureBox(shape.image, data), m),
          data,
          objectName: name,
          altText: name,
          ...(transparency ? { transparency } : {}),
          ...(link ? { hyperlink: { ...link } } : {}),
        })
      }
      if (shape.label) addTextBox(slide, shape, shape.label, m, `${name} (caption)`, link)
      return
    }
    default:
      addPreset(slide, shape, m, link)
  }
}

/**
 * Adds a shape to a diagram slide. `links` says which slide each sub-diagram starts on: a shape with a
 * diagram inside becomes a link to that slide (and keeps its mark without one when the diagram is not in the deck).
 */
export function addShape(
  slide: Slide,
  shape: FlatShape,
  m: Mapping,
  pictures: ReadonlyMap<string, string | null>,
  links: ReadonlyMap<ID, number> = new Map(),
): void {
  const target = shape.inside ? links.get(shape.inside.diagramId) : undefined
  // One link object for every piece of the shape: its mark is what registers the link on the slide.
  const link = shape.inside && target ? slideLink(target, insideTitle(shape.inside.diagramName)) : null
  addShapeBody(slide, withWrittenTitle(shape), m, pictures, link)
  addMarks(slide, shape, m, pictures, link)
}

/** The shape with the title that a slide writes: none where the title is drawn at a share of nought, so the slide holds no text and no text box of it. */
function withWrittenTitle(shape: FlatShape): FlatShape {
  return shape.label?.strength === 0 ? { ...shape, label: null } : shape
}
