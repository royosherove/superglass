import { boxesOverlap, place } from '../kit/placement'
import type { Box, PlaceOptions } from '../kit/placement'

/**
 * Where the card that says what a shape is stands (./WhatIsCard.tsx) for a person who has it beside the shape,
 * and wherever no corner of the stage has room for it (./corner.ts): beside the pointer, or under the shape a
 * walk by keys arrived at; turned to another side where the stage ends, and off what it should not lie on (what
 * the shape it explains shows of its own, before all: its readable name, its line of numbers, its connection
 * dots). The maths is the kit's (`place`): this chooses among the sides (`cardPlace`), says what the choice is
 * made among (`steadyPlace`, over what is `Seen`), and keeps the choice while the hand is still.
 */

/** How far the card stands from the pointer, to its right and below it. */
const FROM_POINTER = 12
/** How far it stands from the room of a shape. */
export const FROM_SHAPE = 8
/** How far a card keeps from the edge of the stage. */
export const FROM_EDGE = 8

/** Beside the pointer, `from` it each way: right of it and below it, then turned left, turned up, and both. */
export const besidePointer = (from: number): readonly PlaceOptions[] => [
  { side: 'bottom', align: 'start', gap: from, alignOffset: from },
  { side: 'bottom', align: 'end', gap: from, alignOffset: from },
  { side: 'top', align: 'start', gap: from, alignOffset: from },
  { side: 'top', align: 'end', gap: from, alignOffset: from },
]

/** Beside the pointer, as every card stands that hands in no distance of its own. */
export const AT_POINTER = besidePointer(FROM_POINTER)

const ALONG = ['center', 'start', 'end'] as const

/**
 * At a shape: under its room, above it where there is no room, then beside it. Under and above it stands at the
 * shape's middle, else from its left edge or up to its right one (a shape at the edge of the stage).
 */
export const AT_SHAPE: readonly PlaceOptions[] = [
  ...ALONG.map((align) => ({ side: 'bottom', align, gap: FROM_SHAPE }) as const),
  ...ALONG.map((align) => ({ side: 'top', align, gap: FROM_SHAPE }) as const),
  { side: 'right', align: 'center', gap: FROM_SHAPE },
  { side: 'left', align: 'center', gap: FROM_SHAPE },
]

/**
 * An order of the four places beside the pointer, handed in by a card that has one of its own (a connector's:
 * src/ui/lineCard/placeOrder.ts): asked with where the pointer rests and the four places as the card would stand
 * in them, in the fixed order of `AT_POINTER`, it answers their numbers, the place to try first first.
 */
export type PlaceOrder = (pointer: Box, places: readonly Box[]) => readonly number[]

/** Something of the window the card may stand at (the pointer's place as a box of no size, the room of a shape), and the sides of it to try in turn. */
export interface CardSpot {
  at: Box
  tries: readonly PlaceOptions[]
}

export function within(box: Box, room: Box, edge: number): boolean {
  return (
    box.left >= room.left + edge &&
    box.top >= room.top + edge &&
    box.left + box.width <= room.left + room.width - edge &&
    box.top + box.height <= room.top + room.height - edge
  )
}

/** The box around `first` and every one of `more`. */
export function around(first: Box, more: readonly Box[]): Box {
  const all = [first, ...more]
  const left = Math.min(...all.map((box) => box.left))
  const top = Math.min(...all.map((box) => box.top))
  return {
    left,
    top,
    width: Math.max(...all.map((box) => box.left + box.width)) - left,
    height: Math.max(...all.map((box) => box.top + box.height)) - top,
  }
}

/**
 * Those of `texts` that hang at `room`: nearer to it than `reach`, or as near under or above one that hangs
 * there (a line of numbers under another). The scene says where its texts are and not whose they are: what
 * stands this near to a shape is taken for its own. The room grows up and down alone as it is asked on: a row
 * of neighbours' lines that touch each other is not one shape's.
 */
export function hangingAt(room: Box, texts: readonly Box[], reach: number): Box[] {
  const near: Box = { left: room.left - reach, top: room.top - reach, width: room.width + 2 * reach, height: room.height + 2 * reach }
  const hung = texts.find((text) => boxesOverlap(text, near))
  if (!hung) return []
  return [hung, ...hangingAt(tallerBy(room, [hung]), texts.filter((text) => text !== hung), reach)]
}

/** `room` made taller by every one of `boxes`, and never wider. */
function tallerBy(room: Box, boxes: readonly Box[]): Box {
  const top = Math.min(room.top, ...boxes.map((box) => box.top))
  return { ...room, top, height: Math.max(room.top + room.height, ...boxes.map((box) => box.top + box.height)) - top }
}

/** Those of `bars` that stand right over or under `shape`, across some of its width and no further from it than `reach`, or that lie on it. */
function standingAt(shape: Box, bars: readonly Box[], reach: number): Box[] {
  const bottom = shape.top + shape.height
  return bars.filter((bar) => {
    const across = bar.left < shape.left + shape.width && shape.left < bar.left + bar.width
    const over = bar.top + bar.height <= shape.top && bar.top + bar.height >= shape.top - reach
    const under = bar.top >= bottom && bar.top <= bottom + reach
    return boxesOverlap(bar, shape) || (across && (over || under))
  })
}

/**
 * The box of a card of `size` at `at`, placed as `tried` says: the kit's answer, in pixels of the window. The kit
 * places in a room whose corner is 0, 0: the stage's corner is taken off, and put back on the answer.
 */
function placed(at: Box, size: { width: number; height: number }, stage: Box, tried: PlaceOptions): Box {
  const spot = place({ ...at, left: at.left - stage.left, top: at.top - stage.top }, size, stage, tried)
  return { left: spot.left + stage.left, top: spot.top + stage.top, ...size }
}

/** With no edge to keep from, the kit answers each place exactly as it was asked for. */
const exactly = (tried: PlaceOptions): PlaceOptions => ({ ...tried, margin: Number.NEGATIVE_INFINITY })

/**
 * How high a card `width` wide may be to stand free at `spot`: what the stage has under the spot or above it,
 * whichever is more, in the card's own column there, as far as the nearest of `taken` or the stage's edge.
 */
function freeHeightAt({ at, tries }: CardSpot, width: number, stage: Box, taken: readonly Box[]): number {
  const top = stage.top + FROM_EDGE
  const bottom = stage.top + stage.height - FROM_EDGE
  const heights = tries.map((tried) => {
    if (tried.side !== 'bottom' && tried.side !== 'top') return 0
    // A card of no height is the line it grows from: down from there under the spot, up from there above it.
    const line = placed(at, { width, height: 0 }, stage, exactly(tried))
    if (line.left < stage.left + FROM_EDGE || line.left + width > stage.left + stage.width - FROM_EDGE) return 0
    const inColumn = taken.filter((box) => box.left < line.left + width && line.left < box.left + box.width)
    return tried.side === 'bottom'
      ? Math.min(bottom, ...inColumn.filter((box) => box.top + box.height > line.top).map((box) => box.top)) - line.top
      : line.top - Math.max(top, ...inColumn.filter((box) => box.top < line.top).map((box) => box.top + box.height))
  })
  return Math.max(0, ...heights)
}

/**
 * How high a card that found no free place may be from then on (a card with no free
 * place gives way in height): what the stage has free (`freeUpTo`), never under the card's `least`, never more
 * than the card is `high`, and never more than it was lowered to before (`kept`; null: it never was): a card
 * that grows back breathes.
 */
export function givenWay(kept: number | null, high: number, freeUpTo: number, least: number): number {
  return Math.min(kept ?? high, Math.floor(Math.max(freeUpTo, least)))
}

/**
 * The top left corner of a card of `size`, in pixels of the window. `spots` says where it may stand, where it
 * should rather stand first: in each in turn, the first of its tries that is whole on the `stage` and lies on
 * nothing it should `keepOff` wins. `keepOff` lists what that is, what matters least first: where a spot has no
 * place free of everything, the first list gives way there, then the next, but never the last. What the last
 * list holds is lain on only where no spot has a place free of it: then the first place that is whole on the
 * stage is taken, and where none is whole, the first is shifted and turned as the kit does it for every
 * floating thing. The answer then says how high the card would stand free at the last of its spots, the shape
 * where it has one (`freeUpTo`): a card with no free place gives way in height.
 */
export function cardPlace(
  spots: readonly [CardSpot, ...CardSpot[]],
  size: { width: number; height: number },
  stage: Box,
  keepOff: ReadonlyArray<readonly Box[]>,
): Corner {
  const whole = spots.map(({ at, tries }) => tries.map((tried) => placed(at, size, stage, exactly(tried))).filter((box) => within(box, stage, FROM_EDGE)))
  const rounds = Math.max(1, keepOff.length)
  for (const places of whole) {
    for (let given = 0; given < rounds; given++) {
      const taken = keepOff.slice(given).flat()
      const free = places.find((box) => !taken.some((other) => boxesOverlap(box, other)))
      if (free) return { left: free.left, top: free.top }
    }
  }
  const lies = whole.flat().at(0) ?? placed(spots[0].at, size, stage, { ...spots[0].tries[0], margin: FROM_EDGE })
  return { left: lies.left, top: lies.top, freeUpTo: freeHeightAt(spots.at(-1) ?? spots[0], size.width, stage, keepOff.at(-1) ?? []) }
}

/**
 * Where the card that is OPEN stands at what it is for (`at`: its shape, a connector's text), as the point the
 * kit hangs it under, `gap` below the point (./OpenCard.tsx stands on the kit's popover). UNDER it. A card whose
 * `size` is known and that is not whole on the stage there begins further left, as far as the stage's right
 * edge asks; where it has no room under, it stands BESIDE it: to its right, or to its left where the stage ends,
 * no lower than it is whole. So it is whole on the stage and never on what it is for.
 */
export function openSpot(at: Box, stage: Box, gap: number, size: { width: number; height: number } | null): { x: number; y: number } {
  const under = at.top + at.height
  if (!size) return { x: at.left, y: under }
  // The furthest right and the lowest that the card may begin, and the furthest left.
  const right = stage.left + stage.width - FROM_EDGE - size.width
  const low = stage.top + stage.height - FROM_EDGE - size.height - gap
  const onStage = (x: number): number => Math.max(stage.left + FROM_EDGE, Math.min(x, right))
  if (under <= low) return { x: onStage(at.left), y: under }
  const toTheRight = at.left + at.width + gap
  return { x: toTheRight <= right ? toTheRight : onStage(at.left - gap - size.width), y: Math.min(at.top, low) }
}

/** How near to a shape the scene and the page put what is the shape's own: pixels of the window. */
export interface Nearness {
  /** A line of numbers hangs no further than this from its shape, and a second line from the first. */
  line: number
  /** How far under a shape, its name and its dots the line of its numbers ends at the most. */
  row: number
  /** The toolbar of a selected shape stands no further than this over or under it. */
  bar: number
}

/** What the scene and the page show at one moment, as far as the card asks: boxes of the window. */
export interface Seen {
  stage: Box
  /** The shape the card explains, with the name that lies under it; null while the camera does not see it. */
  shape: Box | null
  /**
   * That shape, where no card may lie on it: in front of a room, where a shape is drawn large and the corner
   * of a card beside the pointer would cover what the card explains. Null where the card may stand over its
   * corner: at rest, where a shape is small and the card stands beside the pointer as it always did.
   */
  shapeKeptFree: Box | null
  /** That name alone, as the drawing has it; null for a shape that has none there. */
  nameUnder: Box | null
  /** The shape's four connection dots, as far as each reaches, shown or not. */
  dots: readonly Box[]
  /** The readable names of the shapes in hand, which stand where they found room. */
  names: readonly Box[]
  /** Every line of numbers the scene has drawn at a shape. */
  lines: readonly Box[]
  /** Every text the scene has drawn, those names and lines among them. */
  texts: readonly Box[]
  /** The bars and cards that float on the stage, the sign that says the layer in hand there, and the card of a wait where the scene draws one. */
  bars: readonly Box[]
  /**
   * What the small 3D model beside a shape keeps while it stands (src/scene/miniature says it): the model, the
   * model grown under the pointer, and the way from its shape to it. Empty where none stands, and for a card
   * that keys brought. A card lies on none of them, so the hand can always go from the shape onto the model:
   * where no place is clear of them, no card.
   */
  model: readonly Box[]
}

/** The top left corner of a card, in pixels of the window. */
export interface Corner {
  left: number
  top: number
  /**
   * Only where the card has no free place and lies on what it should never lie on: how high a card as wide
   * would stand free at the last of its spots, under it or above it, whichever leaves it more. The card gives
   * way to that in height (`givenWay`; ./WhatIsCard.tsx keeps what it gave way to).
   */
  freeUpTo?: number
}

/**
 * The room a card at a shape stands under, above or beside, and the lines of numbers that hang at the shape
 * now. The room is the shape with its name and its dots, made taller by three things. Those lines. The row a
 * line takes when it comes: while a run plays a shape's line comes and goes many times a minute, and a card
 * that stood in its row would lie on it. And a bar that stands right over or under the shape (the toolbar of
 * the selection, which goes under a shape that has no room above it): under is then under that bar. So it is
 * with a bar that lies on the shape (the card of a wait that had no room over the shape, which the scene then
 * stands under its pin, on the shape and past its foot).
 */
function roomAt(shape: Box, seen: Seen, near: Nearness): { room: Box; hung: Box[] } {
  const body = around(shape, seen.dots)
  const hung = hangingAt(body, seen.lines, near.line)
  const row: Box = { left: body.left, top: body.top + body.height, width: body.width, height: near.row }
  return { room: tallerBy(body, [...hung, row, ...standingAt(shape, seen.bars, near.bar)]), hung }
}

/** Those of `spots`, each with those of its tries, at which a card of `size` is whole on the `stage` and meets none of `kept`. */
function clearOf(kept: readonly Box[], spots: readonly CardSpot[], size: { width: number; height: number }, stage: Box): CardSpot[] {
  const clear = ({ at, tries }: CardSpot): PlaceOptions[] =>
    tries.filter((tried) => {
      const box = placed(at, size, stage, exactly(tried))
      return within(box, stage, FROM_EDGE) && !kept.some((other) => boxesOverlap(box, other))
    })
  return spots.map((spot) => ({ ...spot, tries: clear(spot) })).filter((spot) => spot.tries.length > 0)
}

/**
 * Where a card of `size` stands among what is seen, or null where it has no place (a walk's card for a shape
 * the camera does not see; a card that has no place clear of the small 3D model that stands). `pointer`: where the pointer rests, for the pointer's card; null for a walk's.
 *
 * ONE list is never lain on while another place is whole on the stage, whichever hand asked and wherever the
 * card stands: what the shape shows of its own (the readable names of the shapes in hand, the name under it,
 * its dots, its lines of numbers), the shape itself in front of a room (`shapeKeptFree`) and the bars and cards
 * that float on the stage. The pointer's card stands beside the pointer and keeps off every other text of the
 * scene too where one of its four places allows (a neighbour's name or line, a caption); where none of the four
 * is free of that one list it stands at the shape, as a walk's card always does. The four places are tried in
 * the fixed order, or in the `order` that is handed in: it rules too where none of the four is free. They stand
 * `from` the pointer each way where a card hands that in (a connector's: src/ui/lineCard/placeOrder.ts), and
 * `FROM_POINTER` where it hands none.
 *
 * While a small 3D model stands (`Seen.model`) only the places that are whole on the stage and meet nothing of it
 * are places at all, in the same order: where none is left the card has no place for as long as the model stands.
 */
function chosen(pointer: Box | null, size: { width: number; height: number }, seen: Seen, near: Nearness, order?: PlaceOrder, from?: number): Corner | null {
  const at = seen.shape ? roomAt(seen.shape, seen, near) : null
  const own = [seen.nameUnder, seen.shapeKeptFree].filter((box) => box !== null)
  const never = [...seen.names, ...own, ...seen.dots, ...(at ? at.hung : []), ...seen.bars]
  const four = from === undefined ? AT_POINTER : besidePointer(from)
  const fixed = (at: Box): Box[] => four.map((tried) => placed(at, size, seen.stage, exactly(tried)))
  const atPointer: CardSpot[] = pointer ? [{ at: pointer, tries: order ? order(pointer, fixed(pointer)).map((place) => four[place]) : four }] : []
  const atShape: CardSpot[] = at ? [{ at: at.room, tries: AT_SHAPE }] : []
  const [first, ...more] = seen.model.length > 0 ? clearOf(seen.model, [...atPointer, ...atShape], size, seen.stage) : [...atPointer, ...atShape]
  return first ? cardPlace([first, ...more], size, seen.stage, pointer ? [seen.texts, never] : [never]) : null
}

/** A place for a card among what is seen, asked for before the places beside the pointer and at the shape; null where it has none. */
export type FirstPlace = (pointer: Box | null, size: { width: number; height: number }, seen: Seen) => Corner | null

/** A box that has moved by less than this has not moved: the camera's arithmetic is not exact to the last digit. */
const STILL = 0.5

/** Whether a box of the screen stands where it stood. Null is a thing the camera does not see: it stands still only while it stays unseen. */
export function standsStill(was: Box | null, now: Box | null): boolean {
  if (!was || !now) return was === now
  const near = (p: number, q: number): boolean => Math.abs(p - q) < STILL
  return near(was.left, now.left) && near(was.top, now.top) && near(was.width, now.width) && near(was.height, now.height)
}

function still(a: readonly Box[], b: readonly Box[]): boolean {
  return a.length === b.length && a.every((box, i) => standsStill(box, b[i]))
}

/**
 * The place of ONE card for as long as it shows: asked after every frame, it answers the place it chose when
 * the card came. A card that changes place while the hand is still cannot be read, and nearly all it keeps off
 * comes, goes and changes width many times a second while a run plays (the lines of numbers, the names in
 * hand). So the place is chosen again only when what the card stands at has moved, when the stage or the card
 * has another size, or when the card has come to lie on a bar it was clear of when it chose (the page's bars
 * are read a moment late), or when a small 3D model has come to stand beside the shape: the card takes a place
 * clear of it once, or has none, and nothing that the model does from then on moves the card, nor its going.
 * A walk's card stands at its shape, and follows it when the camera moves it or the
 * drawing changes. The pointer's card stands at the pointer's rest: a shape that moves under that pointer does
 * not move its card (the card goes once the scene no longer finds the shape there: ./hands.ts). An `order` of
 * the pointer's four places is asked for only when the place is chosen: once as the card comes, never in a frame.
 * `from`: how far from the pointer those four places stand, for a card that has a distance of its own.
 * `first`: a place that is asked for before every other whenever the place is chosen (a corner of the stage:
 * ./corner.ts); where it has none, and for a card that hands none in, the card stands as said above.
 */
export function steadyPlace(near: Nearness, first?: FirstPlace): (pointer: Box | null, size: { width: number; height: number }, seen: Seen, order?: PlaceOrder, from?: number) => Corner | null {
  let standing: { for: readonly Box[]; corner: Corner; onBar: boolean; model: readonly Box[] } | null = null
  return (pointer, size, seen, order, from) => {
    const at = pointer ?? seen.shape
    const stoodFor = [seen.stage, { left: 0, top: 0, ...size }, ...(at ? [at] : [])]
    const onBar = (corner: Corner): boolean => seen.bars.some((bar) => boxesOverlap({ ...corner, ...size }, bar))
    const modelCame = (chosenFor: readonly Box[]): boolean => seen.model.length > 0 && !still(chosenFor, seen.model)
    if (standing && still(standing.for, stoodFor) && (standing.onBar || !onBar(standing.corner)) && !modelCame(standing.model)) return standing.corner
    const corner = first?.(pointer, size, seen) ?? chosen(pointer, size, seen, near, order, from)
    standing = corner && { for: stoodFor, corner, onBar: onBar(corner), model: seen.model }
    return corner
  }
}
