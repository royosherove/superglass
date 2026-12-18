import { footprintCorners, nodeBaseY } from '../../model/geometry'
import { isLayerVisible } from '../../model/layers'
import type { ArchDocument, ID, NodeItem, Vec3 } from '../../model/types'

/**
 * Where plates go and how their words are broken into lines: the pure part of the callouts and the caption
 * (docs/design/ai-factory-core.md, 5.3). Pixels of the stage, y down, no three.js and no DOM. And the pure part
 * of the ties no connector carries (ai-factory-toc.md, T2.4): which are drawn and the way each takes through the
 * diagram, in the diagram's own units.
 */

/** A rectangle on the stage: its top left corner and its size. */
export interface Box {
  x: number
  y: number
  width: number
  height: number
}

/**
 * Breaks a text into lines no wider than `maxWidth`, between words; a single word wider than that is cut. A
 * line break in the text starts a new line; other white space runs together. At most `maxLines` lines over
 * all of it: what does not fit ends in an ellipsis. `measure` says how wide a text is drawn.
 */
export function wrapText(text: string, maxWidth: number, measure: (text: string) => number, maxLines = Number.POSITIVE_INFINITY): string[] {
  const lines: string[] = []
  if (!(maxWidth > 0) || maxLines < 1) return lines
  let line = ''
  let cut = false
  const push = (): boolean => {
    if (lines.length >= maxLines) {
      cut = true
      return false
    }
    lines.push(line)
    line = ''
    return true
  }
  for (const paragraph of text.split('\n')) {
    const clean = paragraph.replace(/\s+/g, ' ').trim()
    if (clean === '') continue
    for (const word of clean.split(' ')) {
      const joined = line === '' ? word : `${line} ${word}`
      if (measure(joined) <= maxWidth) {
        line = joined
        continue
      }
      if (line !== '' && !push()) break
      // A word that is wider than a line by itself is cut where the line ends.
      let rest = word
      while (measure(rest) > maxWidth && rest.length > 1) {
        let fit = rest.length - 1
        while (fit > 1 && measure(rest.slice(0, fit)) > maxWidth) fit--
        line = rest.slice(0, fit)
        rest = rest.slice(fit)
        if (!push()) break
      }
      if (cut) break
      line = rest
    }
    // The paragraph ends its line.
    if (cut || (line !== '' && !push())) break
  }
  if (cut && lines.length > 0) {
    let last = lines[lines.length - 1]
    while (last.length > 1 && measure(`${last}…`) > maxWidth) last = last.slice(0, -1)
    lines[lines.length - 1] = `${last.replace(/[\s.,;:]+$/, '')}…`
  }
  return lines
}

/** The side of a plate its tail is on: it points from the plate at what the plate is pinned to. */
export type Tail = 'down' | 'up' | 'left' | 'right'

export interface CalloutAsk {
  /** What the plate is pinned to, as it is seen on the stage: the plate stands beside this, never on it. */
  avoid: Box
  /** The plate's size. */
  width: number
  height: number
  /** Under its pin first, above it last: something else stands above the pin (the toolbar of a selected shape). */
  under?: boolean
}

export interface CalloutPlace {
  /** The plate's top left corner. */
  x: number
  y: number
  tail: Tail
  /** Where along that side the tail is, 0 to 1 from its left or upper end: the middle, unless the plate was moved along to stay in the frame. */
  tailAt: number
  /**
   * Set when the plate could not stand beside its pin and was sent further out on that side: how far its
   * tail's tip is from what it is pinned to. A line is drawn across that gap, so the plate is still seen to
   * belong there.
   */
  leader?: number
  /**
   * Set when the plate is left out: no place in the frame is free of the caption, the legend plate and the
   * plates before it. Never set for one of the first two, which are drawn whatever stands there.
   */
  out?: true
}

/** At most this many plates are drawn at a time (docs/design/ai-factory-spec.md, 6.4). */
export const PLATES_MOST = 5
/** The first plates never give way: the plate of what is picked or the name tag, and the one after it. */
export const PLATES_ALWAYS = 2

/**
 * The plates in the order they are drawn and keep their places in: the first one pinned to a piece of work
 * (the name tag a story puts on the work); then the open view's, in the order the view gave them (what is
 * picked, or the open finding, first), a callout of no owner counting as the open view's; then the others, in
 * the order they came. Whoever draws them takes the first five whose pin is on the stage.
 */
export function platesInOrder<T extends { at: object; owner?: string }>(callouts: readonly T[], openView: string): T[] {
  const tag = callouts.find((callout) => 'item' in callout.at)
  const own: T[] = []
  const others: T[] = []
  for (const callout of callouts) {
    if (callout === tag) continue
    if (callout.owner === undefined || callout.owner === openView) own.push(callout)
    else others.push(callout)
  }
  return tag ? [tag, ...own, ...others] : [...own, ...others]
}

/**
 * True when some of a pin is seen inside the frame. A plate whose pin lies wholly outside it would stand at
 * the frame's edge and point at nothing: its pin is not on the stage, so it is not drawn and takes none of
 * the five places.
 */
export function seenInFrame(pin: Box, frame: { width: number; height: number }): boolean {
  return pin.x < frame.width && pin.x + pin.width > 0 && pin.y < frame.height && pin.y + pin.height > 0
}

/**
 * Beside the ties the stage ranks (the bottleneck's and those of the shapes that hold most work up: five in
 * all, `THRESHOLDS.ties`) it always draws those of the shape or connector pointed at, of the shape selected and
 * of the piece of work followed (ai-factory-toc.md, T2.4): three more at the most.
 */
export const TIES_ALWAYS = 3

/**
 * The ties that are drawn, of those the stage hands over in its order, the strongest chain first: ties are the
 * first thing on the stage to give way (ai-factory-toc.md, T2.7), before any text and before any sign, and the
 * weakest chain goes first. So of the arcs and stubs that no connector carries the first `most` are drawn and
 * the three that are always drawn beside them, and what comes after those is left out: forty shapes that stopped
 * for one budget are not forty arcs. A text never gives way to a tie: the ties are laid down before every plate
 * of the run, which is then drawn over them (scene/factory/WaitTies.tsx).
 */
export function tiesToDraw<T>(ties: readonly T[], most: number): readonly T[] {
  const room = (most > 0 ? Math.floor(most) : 0) + TIES_ALWAYS
  return ties.length <= room ? ties : ties.slice(0, room)
}

/** Between a plate and what it is pinned to: room for its tail. */
export const CALLOUT_TAIL = 7
/** Plates keep this far from each other. */
export const CALLOUT_APART = 6
/** And this far inside the frame they are drawn in. */
export const CALLOUT_INSIDE = 4
/** A tail keeps this far from the ends of its side, where the plate's corners are rounded. */
const TAIL_FROM_END = 14
/** How far a plate is tried moved along the side of its pin, as shares of the way its tail allows, either way. */
const SLIDES = [0.5, -0.5, 1, -1]

function overlaps(a: Box, b: Box, apart: number): boolean {
  return a.x < b.x + b.width + apart && a.x + a.width + apart > b.x && a.y < b.y + b.height + apart && a.y + a.height + apart > b.y
}

function clamp(value: number, least: number, most: number): number {
  return most < least ? (least + most) / 2 : Math.max(least, Math.min(most, value))
}

/**
 * Places callouts so that they keep out of each other's way and inside the frame, where one is given: a plate
 * that is cut by the edge of the stage cannot be read. Each goes above what it is pinned to; where an earlier
 * plate (or what an earlier plate is pinned to) is in the way there, or the frame ends, to its right, to its
 * left, or under it; then the same four again, moved along their side as far as the frame asks or as it
 * takes to get past what is in the way, the tail staying on the pin; and where none of those is free, on
 * from one of those sides until it is clear of everything placed so far, with a line to lead back to its pin.
 * Earlier callouts keep their places: a new one never moves the ones that were there.
 *
 * `taken`: what stands on the stage already and never gives way to a plate (the caption, the legend plate):
 * no plate goes on one of those. A plate that finds no place in the frame that is free of them and of the
 * plates before it is left out (`out`), unless it is one of the first `always`: those are drawn as near their
 * pin as the frame allows, whatever stands there (docs/design/ai-factory-spec.md, 6.4).
 */
export function placeCallouts(
  asks: readonly CalloutAsk[],
  apart = CALLOUT_APART,
  frame: { width: number; height: number } | null = null,
  taken: readonly Box[] = [],
  always = PLATES_ALWAYS,
): CalloutPlace[] {
  const placed: Box[] = []
  const pinned: Box[] = asks.map((ask) => ask.avoid)
  const out: CalloutPlace[] = []
  asks.forEach((ask, index) => {
    const { avoid, width, height } = ask
    const middleX = avoid.x + avoid.width / 2
    const middleY = avoid.y + avoid.height / 2
    const candidates: Array<CalloutPlace> = [
      { x: middleX - width / 2, y: avoid.y - CALLOUT_TAIL - height, tail: 'down', tailAt: 0.5 },
      { x: avoid.x + avoid.width + CALLOUT_TAIL, y: middleY - height / 2, tail: 'left', tailAt: 0.5 },
      { x: avoid.x - CALLOUT_TAIL - width, y: middleY - height / 2, tail: 'right', tailAt: 0.5 },
      { x: middleX - width / 2, y: avoid.y + avoid.height + CALLOUT_TAIL, tail: 'up', tailAt: 0.5 },
    ]
    if (ask.under) candidates.reverse()
    const inFrame = (place: CalloutPlace): boolean =>
      !frame || (place.x >= CALLOUT_INSIDE && place.y >= CALLOUT_INSIDE && place.x + width <= frame.width - CALLOUT_INSIDE && place.y + height <= frame.height - CALLOUT_INSIDE)
    const free = (place: CalloutPlace): boolean => {
      const box = { x: place.x, y: place.y, width, height }
      if (placed.some((other) => overlaps(box, other, apart)) || taken.some((other) => overlaps(box, other, apart))) return false
      // Nor on what another callout points at: its own is beside it by construction.
      return !pinned.some((other, at) => at !== index && overlaps(box, other, 0))
    }
    /** The same place moved along its side into the frame, its tail moved back the other way to stay on the pin. */
    const along = (place: CalloutPlace): CalloutPlace => {
      if (!frame) return place
      const moved = { ...place }
      if (place.tail === 'down' || place.tail === 'up') {
        moved.x = clamp(place.x, CALLOUT_INSIDE, frame.width - CALLOUT_INSIDE - width)
        moved.tailAt = clamp(middleX - moved.x, TAIL_FROM_END, width - TAIL_FROM_END) / width
      } else {
        moved.y = clamp(place.y, CALLOUT_INSIDE, frame.height - CALLOUT_INSIDE - height)
        moved.tailAt = clamp(middleY - moved.y, TAIL_FROM_END, height - TAIL_FROM_END) / height
      }
      return moved
    }
    /** The same place moved along its side by a share of the plate's length, its tail staying on the pin. */
    const slid = (place: CalloutPlace, share: number): CalloutPlace => {
      const moved = { ...place }
      if (place.tail === 'down' || place.tail === 'up') {
        const reach = Math.max(0, width / 2 - TAIL_FROM_END)
        moved.x = place.x + reach * share
        moved.tailAt = (middleX - moved.x) / width
      } else {
        const reach = Math.max(0, height / 2 - TAIL_FROM_END)
        moved.y = place.y + reach * share
        moved.tailAt = (middleY - moved.y) / height
      }
      return moved
    }
    const fits = (candidate: CalloutPlace): boolean => inFrame(candidate) && free(candidate)
    let place = candidates.find(fits)
    if (!place && frame) place = candidates.map(along).find(fits)
    // Still beside its pin, moved along that side to get past what is in the way: a little, then as far as the tail allows.
    for (const share of SLIDES) {
      if (place) break
      place = candidates.map((candidate) => slid(candidate, share)).find(fits)
    }
    if (!place) {
      // Nothing beside it is free: on from one of its four sides, straight past whatever is in the way, as
      // far as it takes. Its tail no longer touches its pin, so a line leads there (`leader`). The side that
      // takes it the least far wins, among those that stay in the frame.
      const gapOf = (at: CalloutPlace): number =>
        Math.max(
          0,
          at.tail === 'down'
            ? avoid.y - CALLOUT_TAIL - (at.y + height)
            : at.tail === 'up'
              ? at.y - CALLOUT_TAIL - (avoid.y + avoid.height)
              : at.tail === 'left'
                ? at.x - CALLOUT_TAIL - (avoid.x + avoid.width)
                : avoid.x - CALLOUT_TAIL - (at.x + width),
        )
      const past = (start: CalloutPlace): CalloutPlace => {
        const moved = frame ? along(start) : { ...start }
        if (frame) {
          // Into the frame the other way too, before anything is walked past: beside a pin at the edge of the
          // frame, or beyond it, the walk begins at the edge and not outside, where nothing would be in its way.
          if (moved.tail === 'down' || moved.tail === 'up') moved.y = clamp(moved.y, CALLOUT_INSIDE, frame.height - CALLOUT_INSIDE - height)
          else moved.x = clamp(moved.x, CALLOUT_INSIDE, frame.width - CALLOUT_INSIDE - width)
        }
        for (let tries = 0; tries < 24; tries++) {
          const box = { x: moved.x, y: moved.y, width, height }
          const blocker =
            placed.find((other) => overlaps(box, other, apart)) ??
            taken.find((other) => overlaps(box, other, apart)) ??
            pinned.find((other, at) => at !== index && overlaps(box, other, 0))
          if (!blocker) break
          if (moved.tail === 'down') moved.y = blocker.y - apart - height
          else if (moved.tail === 'up') moved.y = blocker.y + blocker.height + apart
          else if (moved.tail === 'left') moved.x = blocker.x + blocker.width + apart
          else moved.x = blocker.x - apart - width
        }
        moved.leader = gapOf(moved)
        return moved
      }
      const nearest = (ways: CalloutPlace[]): CalloutPlace => ways.reduce((best, way) => ((way.leader ?? 0) < (best.leader ?? 0) ? way : best))
      const ways = candidates.map(past)
      // Straight on from a side first; then the same from each side with the plate moved along it, which gets
      // round something that stands straight in the way (the caption under a pin at the bottom of the stage).
      let clear = ways.filter(fits)
      if (clear.length === 0) clear = SLIDES.flatMap((share) => candidates.map((candidate) => past(slid(candidate, share)))).filter(fits)
      if (clear.length > 0) place = nearest(clear)
      else {
        // No place in the frame is free. One of the first is drawn all the same, in the frame as far as it goes.
        const within = ways.filter(inFrame)
        place = nearest(within.length > 0 ? within : ways)
        if (frame && !inFrame(place)) {
          place.x = clamp(place.x, CALLOUT_INSIDE, frame.width - CALLOUT_INSIDE - width)
          place.y = clamp(place.y, CALLOUT_INSIDE, frame.height - CALLOUT_INSIDE - height)
          place.leader = gapOf(place)
        }
        if (index >= always) {
          out.push({ ...place, out: true })
          return
        }
      }
    }
    placed.push({ x: place.x, y: place.y, width, height })
    out.push(place)
  })
  return out
}

/* ------------------------------------------------------------------ the legend's plate through a clip */

/**
 * The legend's plate while a clip of a run that plays is recorded (ai-factory-toc.md, T2.5: "the legend does not
 * change height while a run plays or a video records"). Its rows under the first line are there only while a
 * sign is on the stage, so from drawing to drawing the plate grew and shrank by them, and its top edge jumped
 * with them. Through one capture it is therefore never smaller than it has been drawn since the run began to
 * move in it: what has gone leaves its rows blank. A single picture, in which the run does not move, is as large
 * as what it says. Where the run is taken back to where the capture began, or before it, the hold begins again: a
 * clip from the run's start, whose first drawings are of the stage's own moment, and each pass over one clip. A
 * step back that stops short of there does not begin it again: a scenario in steps whose parts are told out of
 * time order is one clip, and its plate never shrinks.
 *
 * The same holds for an audience while the run plays (presenting: the plate is the legend there), and ends when
 * the run rests: a stage at rest is the picture of that moment.
 */
export interface PlateHold {
  /** The run's time at the first painting since the hold began; null before the first, and outside a capture. */
  first: number | null
  /** The run's time at the last painting of this capture; null before the first, and outside a capture. */
  time: number | null
  /** The run has moved on since this capture began: it is a clip, and the plate keeps its size. */
  plays: boolean
  /** The plate as it was drawn last (before the run moved), and the largest it has been drawn since. */
  width: number
  height: number
}

export function newPlateHold(): PlateHold {
  return { first: null, time: null, plays: false, width: 0, height: 0 }
}

/**
 * Asked before the plate is painted, with the run's time at the playhead: the least size the plate keeps in this
 * painting, or null where it is as large as what it says. `capturing` false (no capture, or pictures that are
 * each their own) ends the hold.
 */
export function plateHoldLeast(hold: PlateHold, capturing: boolean, time: number): { width: number; height: number } | null {
  if (!capturing) {
    hold.first = null
    hold.time = null
    hold.plays = false
    hold.width = 0
    hold.height = 0
    return null
  }
  if (hold.time === null || hold.first === null) hold.first = time
  else if (time > hold.time) hold.plays = true
  else if (time < hold.time && time <= hold.first) {
    // Taken back to where it began, or before it: the clip begins here.
    hold.first = time
    hold.plays = false
    hold.width = 0
    hold.height = 0
  }
  hold.time = time
  return hold.plays && hold.width > 0 && hold.height > 0 ? { width: hold.width, height: hold.height } : null
}

/** Said as the plate is drawn: the size it has in that drawing. */
export function plateHoldDrawn(hold: PlateHold, size: { width: number; height: number }): void {
  if (hold.time === null) return
  hold.width = hold.plays ? Math.max(hold.width, size.width) : size.width
  hold.height = hold.plays ? Math.max(hold.height, size.height) : size.height
}

/* ------------------------------------------------------------------ the corner of a picture's plate */

/** A corner of the frame. */
export type PlateCorner = 'bottomLeft' | 'bottomRight' | 'topLeft' | 'topRight'

/**
 * The corners a plate may take in a picture, the one it is told first: any of the four for a plate that is told
 * the bottom, and the two at the top for one that is told the top (a slide of a story, whose band of words
 * lies along the bottom).
 */
export function cornersToTry(told: 'bottomLeft' | 'topRight'): readonly PlateCorner[] {
  return told === 'topRight' ? ['topRight', 'topLeft'] : ['bottomLeft', 'bottomRight', 'topLeft', 'topRight']
}

/** The box of a plate of this size in a corner of the frame, `inside` pixels from the two edges of that corner. */
export function cornerBox(corner: PlateCorner, size: { width: number; height: number }, frame: { width: number; height: number }, inside: number): Box {
  const right = corner === 'bottomRight' || corner === 'topRight'
  const top = corner === 'topLeft' || corner === 'topRight'
  return { x: right ? frame.width - inside - size.width : inside, y: top ? inside : frame.height - inside - size.height, width: size.width, height: size.height }
}

/**
 * The first of these corners in which a plate of this size lies on none of the boxes (the shapes of the
 * picture); the first of them all where it lies on one in every corner.
 */
export function clearCorner(corners: readonly PlateCorner[], size: { width: number; height: number }, frame: { width: number; height: number }, inside: number, taken: readonly Box[]): PlateCorner {
  const clear = (corner: PlateCorner): boolean => {
    const box = cornerBox(corner, size, frame, inside)
    return taken.every((other) => other.x >= box.x + box.width || other.x + other.width <= box.x || other.y >= box.y + box.height || other.y + other.height <= box.y)
  }
  return corners.find(clear) ?? corners[0]
}

/* ------------------------------------------------------------------ the ties no connector carries */

/** A stub is this long on the screen, in pixels. */
export const STUB_PX = 24
/** An arc is bowed by this share of its length: sideways on the sheet in the flat view, upward in 3D. */
export const ARC_BOW = { flat: 1 / 10, up: 1 / 6 } as const
/** An arc is drawn in this many straight pieces. */
const ARC_PIECES = 24
/** Where a stub points when nobody says where the other end is: at a point this far to the east of its shape. */
const FAR_EAST = 1e6
/** Ties lie this far above the sheet their shape stands on, as a connector's line does. */
const LIFT = 1.5

/**
 * The way of an arc from `from` to `to`, as pairs of points ([a, b, b, c, …]): a curve that leaves the straight
 * way between them by `ARC_BOW` of its length at its middle, to the left of the way it runs on the sheet when
 * `flat`, upward otherwise. Two points that are one have no way.
 */
export function arcWay(from: Vec3, to: Vec3, flat: boolean, pieces = ARC_PIECES): Vec3[] {
  const dx = to.x - from.x
  const dy = to.y - from.y
  const dz = to.z - from.z
  const length = Math.hypot(dx, dy, dz)
  if (!(length > 1e-6)) return []
  // The middle of a curve of this kind leaves the straight way by half of what its control point does.
  const across = Math.hypot(dx, dz)
  const bow = flat ? { x: across > 1e-6 ? dz / across : 1, y: 0, z: across > 1e-6 ? -dx / across : 0, by: 2 * ARC_BOW.flat * length } : { x: 0, y: 1, z: 0, by: 2 * ARC_BOW.up * length }
  const control = { x: from.x + dx / 2 + bow.x * bow.by, y: from.y + dy / 2 + bow.y * bow.by, z: from.z + dz / 2 + bow.z * bow.by }
  const count = Math.max(2, Math.floor(pieces))
  const at = (t: number): Vec3 => {
    const a = (1 - t) * (1 - t)
    const b = 2 * (1 - t) * t
    const c = t * t
    return { x: a * from.x + b * control.x + c * to.x, y: a * from.y + b * control.y + c * to.y, z: a * from.z + b * control.z + c * to.z }
  }
  const way: Vec3[] = []
  let last = at(0)
  for (let i = 1; i <= count; i++) {
    const next = i === count ? { ...to } : at(i / count)
    way.push(last, next)
    last = next
  }
  return way
}

/**
 * Where the straight way from the middle of a shape toward a point leaves the shape's footprint, on the sheet
 * the shape stands on (a little above it). A point straight above or below the middle leaves at the middle.
 */
export function leavesShape(doc: ArchDocument, node: NodeItem, toward: Vec3): Vec3 {
  const y = nodeBaseY(doc, node) + LIFT
  const dx = toward.x - node.position.x
  const dz = toward.z - node.position.z
  const far = Math.hypot(dx, dz)
  if (!(far > 1e-6)) return { x: node.position.x, y, z: node.position.z }
  const [nw, ne, , sw] = footprintCorners(node)
  // The two sides of the footprint as they lie on the sheet, turned with the shape.
  const wide = Math.hypot(ne.x - nw.x, ne.z - nw.z)
  const deep = Math.hypot(sw.x - nw.x, sw.z - nw.z)
  const ux = dx / far
  const uz = dz / far
  const alongWide = wide > 1e-6 ? Math.abs((ux * (ne.x - nw.x) + uz * (ne.z - nw.z)) / wide) : 0
  const alongDeep = deep > 1e-6 ? Math.abs((ux * (sw.x - nw.x) + uz * (sw.z - nw.z)) / deep) : 0
  const reach = Math.min(alongWide > 1e-6 ? wide / 2 / alongWide : Infinity, alongDeep > 1e-6 ? deep / 2 / alongDeep : Infinity)
  const out = Number.isFinite(reach) ? Math.min(reach, far) : 0
  return { x: node.position.x + ux * out, y, z: node.position.z + uz * out }
}

/** A sign as it stands on the stage, for what must begin clear of it: its middle, how far it reaches from there, and the box of the text beside it. Pixels of the stage. */
export interface SignRoom {
  x: number
  y: number
  reach: number
  text: Box | null
}

/**
 * True when a straight piece from `a` to `b`, `half` wide either side of its middle line, keeps clear of a sign:
 * of its disc and of the text beside it. Pixels of the stage. A stub that begins at the corner its shape's sign
 * stands on would lie under the sign, which gives way to nothing: it begins where this says it is clear.
 */
export function clearOfSign(a: { x: number; y: number }, b: { x: number; y: number }, half: number, sign: SignRoom): boolean {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const long = dx * dx + dy * dy
  // The nearest point of the piece to the middle of the disc.
  const along = long > 0 ? Math.max(0, Math.min(1, ((sign.x - a.x) * dx + (sign.y - a.y) * dy) / long)) : 0
  if (Math.hypot(a.x + dx * along - sign.x, a.y + dy * along - sign.y) <= sign.reach + half) return false
  const text = sign.text
  if (!text) return true
  // The piece against the text's box, grown by half the piece's width: clipped to it, is anything left?
  let from = 0
  let to = 1
  const sides: Array<[number, number]> = [
    [-dx, a.x - (text.x - half)],
    [dx, text.x + text.width + half - a.x],
    [-dy, a.y - (text.y - half)],
    [dy, text.y + text.height + half - a.y],
  ]
  for (const [run, room] of sides) {
    if (run === 0) {
      if (room < 0) return true
      continue
    }
    const at = room / run
    if (run < 0) from = Math.max(from, at)
    else to = Math.min(to, at)
    if (from > to) return true
  }
  return false
}

/** A stub that would lie under its shape's sign is tried further along its way, and beside it, in steps of this many pixels… */
export const STUB_STEP_PX = 3
/** …and never begins further from where its way leaves the shape than it is long, either way: it is that shape's stub, and reads so only at it. */
export const STUB_NEAR_PX = STUB_PX

/** The plate of a sign's words has a rim of about this many pixels round its letters: a stub may reach that far onto it and hides nothing. */
export const STUB_GRAZE_PX = 2

/** Where a stub begins, in pixels from where its way leaves the shape: along the way, and to the side of it (positive: to the right of the way it runs). */
export interface StubPlace {
  begins: number
  aside: number
}

/**
 * Where a stub begins (ai-factory-toc.md, T2.4: the stub is the tie of the shape that waits, so it stands at that
 * shape). `piece(begins, aside)` is the stub as it would stand on the stage if it began that far along its way
 * and that far to the side of it: its two ends in pixels, null where it cannot be seen.
 *
 * Where its way leaves the shape, if it is clear there of the shape's sign and of the words beside the sign (of
 * their plate less its rim, `STUB_GRAZE_PX`);
 * else at the first step along its way where it is; else beside its way, the nearest place that is clear, the
 * side away from the sign first (the connector a stub sets out along is not drawn, so a few pixels to the side
 * of it cost nothing, and a stub under the words would not be seen: they are drawn over every tie); else on its
 * way at the first step clear of the sign's disc; and where nothing is clear, where its way leaves the shape,
 * under the sign, which gives way to nothing. Never further than `STUB_NEAR_PX` either way: past the words, in
 * the open, it read as nobody's.
 */
export function stubPlacePx(
  piece: (begins: number, aside: number) => { a: { x: number; y: number }; b: { x: number; y: number } } | null,
  half: number,
  sign: SignRoom | null,
): StubPlace {
  if (!sign) return { begins: 0, aside: 0 }
  const disc: SignRoom = { x: sign.x, y: sign.y, reach: sign.reach, text: null }
  // The words as they must be kept clear: their plate less its rim (a stub that only grazes the plate went 80 px out for it).
  const words = sign.text
  const graze = words ? Math.min(STUB_GRAZE_PX, words.width / 2, words.height / 2) : 0
  sign = words ? { ...disc, text: { x: words.x + graze, y: words.y + graze, width: words.width - 2 * graze, height: words.height - 2 * graze } } : disc
  let pastDisc: number | null = null
  let away = 1
  for (let begins = 0; begins <= STUB_NEAR_PX; begins += STUB_STEP_PX) {
    const at = piece(begins, 0)
    if (!at) return { begins: 0, aside: 0 }
    if (clearOfSign(at.a, at.b, half, sign)) return { begins, aside: 0 }
    if (pastDisc === null && clearOfSign(at.a, at.b, half, disc)) pastDisc = begins
    // The sign stands to the right of the way (on a stage whose y grows downward) when this is positive.
    if (begins === 0) away = (at.b.x - at.a.x) * (sign.y - at.a.y) - (at.b.y - at.a.y) * (sign.x - at.a.x) > 0 ? -1 : 1
  }
  for (let off = STUB_STEP_PX; off <= STUB_NEAR_PX; off += STUB_STEP_PX) {
    for (const aside of [away * off, -away * off]) {
      for (let begins = 0; begins <= STUB_NEAR_PX; begins += STUB_STEP_PX) {
        const at = piece(begins, aside)
        if (at && clearOfSign(at.a, at.b, half, sign)) return { begins, aside }
      }
    }
  }
  return { begins: pastDisc ?? 0, aside: 0 }
}

/** A tie of the stage as the runtime hands it over (`StageTie` of src/factory/stage.ts), as far as its way needs it. */
export interface StageTieAsk {
  id: string
  from: ID
  to: ID | null
  end: 'bar' | 'dot' | 'away'
  never: boolean
}

/** A tie of the stage as it is drawn: an arc between two shapes, or a stub at one. */
export interface TieWay {
  id: string
  kind: 'arc' | 'stub'
  /** Pairs of points, from the shape that waits toward what holds its work up. */
  way: Vec3[]
  /** What stands at the far end of an arc; a stub ends in a chevron of its own. */
  end: 'bar' | 'dot' | null
  never: boolean
  /** The shapes it is drawn for: it is not drawn while a floor hides one of them. */
  nodes: ID[]
  /** The layers it fades with. */
  layers: { source: ID; target: ID }
}

function onStage(doc: ArchDocument, id: ID | null, shown: (id: ID) => boolean): NodeItem | null {
  const node = id === null ? undefined : doc.nodes[id]
  return node && isLayerVisible(doc, node.layerId) && shown(node.id) ? node : null
}

/**
 * The ways of the stage's ties in this diagram. A tie whose shape that waits is not on the stage is not drawn.
 * One whose other end is on the stage, and not said to be away, is an arc between the outlines of the two; any
 * other is a stub at the shape that waits: along the first of the connector that leads to the other end where
 * the diagram has one (`wayOf`: its points, from the shape that waits; a connector to a hidden layer is drawn
 * only as a line that fades from that shape, and the stub is where it sets out), else toward where the other end lies in the document when it
 * is a shape of it (on a hidden layer, taken off by "show only"), and toward the east when nobody says where.
 */
export function tieWays(
  ties: readonly StageTieAsk[],
  doc: ArchDocument,
  flat: boolean,
  shown: (id: ID) => boolean,
  wayOf: (from: ID, to: ID) => readonly Vec3[] | null = () => null,
): TieWay[] {
  const ways: TieWay[] = []
  for (const tie of ties) {
    const from = onStage(doc, tie.from, shown)
    if (!from) continue
    const to = tie.end === 'away' ? null : onStage(doc, tie.to, shown)
    if (to && to !== from) {
      const a = leavesShape(doc, from, { x: to.position.x, y: 0, z: to.position.z })
      const b = leavesShape(doc, to, { x: from.position.x, y: 0, z: from.position.z })
      const way = arcWay(a, b, flat)
      if (way.length === 0) continue
      ways.push({ id: tie.id, kind: 'arc', way, end: tie.end === 'dot' ? 'dot' : 'bar', never: tie.never === true, nodes: [from.id, to.id], layers: { source: from.layerId, target: to.layerId } })
      continue
    }
    // Not on the stage. Where a connector leads there, the stub is the way it sets out from the shape.
    const along = tie.to === null ? null : wayOf(from.id, tie.to)
    const sets = along && along.length >= 2 ? along.find((point) => Math.hypot(point.x - along[0].x, point.y - along[0].y, point.z - along[0].z) > 1e-6) : undefined
    if (along && sets) {
      ways.push({ id: tie.id, kind: 'stub', way: [{ ...along[0] }, { ...sets }], end: null, never: tie.never === true, nodes: [from.id], layers: { source: from.layerId, target: from.layerId } })
      continue
    }
    // Else toward where it lies in the document, as far as the document says.
    const away = tie.to === null ? undefined : doc.nodes[tie.to]
    const aim = away && away !== from ? { x: away.position.x, y: nodeBaseY(doc, away) + LIFT, z: away.position.z } : { x: from.position.x + FAR_EAST, y: nodeBaseY(doc, from) + LIFT, z: from.position.z }
    const start = leavesShape(doc, from, aim)
    // Straight above or below (a layer of the stack that is hidden): from the middle of the shape, up or down.
    const level = Math.hypot(aim.x - from.position.x, aim.z - from.position.z) > 1e-6
    const target = level ? { x: aim.x, y: flat ? start.y : aim.y, z: aim.z } : { x: start.x, y: aim.y, z: start.z }
    if (Math.hypot(target.x - start.x, target.y - start.y, target.z - start.z) < 1e-6) target.x += 1
    ways.push({ id: tie.id, kind: 'stub', way: [start, target], end: null, never: tie.never === true, nodes: [from.id], layers: { source: from.layerId, target: from.layerId } })
  }
  return ways
}
