import { candidates, CLEARANCE, firstCandidate, MARGIN, STAY_PX, type Candidate, type CandidatesOf } from './bar'
import { atEdge, atHome } from './edge'
import { fitIsWorked, roomFit } from './fit'
import { keepsClearOfPictures, passesOver, placeKey, rankOf } from './ranks'
import type { Declared, Gave, Placed, RoomAnswer, RoomBox, RoomInput, RoomPlaces, RoomPoint, RoomSaid, RoomSelection, RoomSide, RoomSize, RoomStood } from './types'

/**
 * THE ONE FUNCTION THAT PLACES WHAT FLOATS ON THE STAGE. One pass, in the
 * order of the list of who gives way: a thing sees the fixed boxes, the selection, the pointer's box and the
 * places given in this call to the things before it; never a place given after it, never a place of the page.
 * NO PLACE IS AN INPUT BUT A THING'S OWN LAST: that is why nothing here can chase. Pure: no clock, no page.
 */

/** An anchor that moved by less than this has not moved, and a place a thing already has stands while it keeps its distances but for this much. */
export const SAME = 0.5

/** How far round a press, and round where the pointer rested as the selection was made, no pressable thing is placed. */
export const PRESS_REACH = 16

/**
 * How far from the selected shape the tools of a selection look for a place clear of the other shapes' pictures
 * before they look over the whole stage: past it they read as apart from their shape.
 */
export const NEAR = 120

/** What a candidate may never touch. */
interface Never {
  stage: RoomSize
  /** Kept off by `CLEARANCE`: every fixed box in sight and every thing placed before. */
  bars: readonly RoomBox[]
  /** Never lain on: the selection's pin, marker and furniture, and the pointer's box. */
  own: readonly RoomBox[]
  /** The selected shapes, never lain on either: the one, or for the tools of a selection each of several; none for a connector, and where the one leave lets a thing stand on its shape. */
  shapes: readonly RoomBox[]
  /** Where given, a place stands within `NEAR` of this box. */
  near: RoomBox | null
}

/** How much of one list of the drawing a box hides: px² of boxes, or the count of middles. */
type Hides = (box: RoomBox) => number

function touches(a: RoomBox, b: RoomBox, within: number): boolean {
  return a.x < b.x + b.width + within && a.x + a.width > b.x - within && a.y < b.y + b.height + within && a.y + a.height > b.y - within
}

const grown = (box: RoomBox, by: number): RoomBox => ({ x: box.x - by, y: box.y - by, width: box.width + 2 * by, height: box.height + 2 * by })

/** How far apart two boxes are, along the axis on which they are farther; 0 where they touch. */
const apart = (a: RoomBox, b: RoomBox): number => Math.max(0, b.x - (a.x + a.width), a.x - (b.x + b.width), b.y - (a.y + a.height), a.y - (b.y + b.height))

const round = (point: RoomPoint, reach: number): RoomBox => ({ x: point.x - reach, y: point.y - reach, width: 2 * reach, height: 2 * reach })

/** Whether a box is a place: on the stage and off everything of `never`. `slack`: what a place already taken is forgiven. Asked of thousands of candidates in a crowded drawing: the cheap questions first, and no list made. */
function keepsNever(box: RoomBox, never: Never, slack = 0): boolean {
  const onStage = box.x >= -slack && box.y >= -slack && box.x + box.width <= never.stage.width + slack && box.y + box.height <= never.stage.height + slack
  if (!onStage || (never.near !== null && apart(box, never.near) > NEAR + slack)) return false
  if (never.shapes.some((shape) => touches(box, shape, -slack))) return false
  return !never.bars.some((bar) => touches(box, bar, CLEARANCE - slack)) && !never.own.some((one) => touches(box, one, -slack))
}

function hiddenOf(boxes: readonly RoomBox[]): Hides {
  return (box) =>
    boxes.reduce((sum, other) => {
      const wide = Math.min(box.x + box.width, other.x + other.width) - Math.max(box.x, other.x)
      const tall = Math.min(box.y + box.height, other.y + other.height) - Math.max(box.y, other.y)
      return wide > 0 && tall > 0 ? sum + wide * tall : sum
    }, 0)
}

function middlesUnder(points: readonly RoomPoint[]): Hides {
  return (box) => points.filter((point) => point.x > box.x && point.x < box.x + box.width && point.y > box.y && point.y < box.y + box.height).length
}

/** The boxes of the drawing a sent thing lies on only where no place is free of them, the first list given up first. */
function drawingInOrder(input: RoomInput): Array<readonly RoomBox[]> {
  const selection = input.selection
  return [input.drawing.names, input.drawing.shapes, selection?.ends ?? [], selection?.name ? [selection.name] : []]
}

/** What a sent thing gives up, one list a round: the drawing's boxes, then the middles. A thing that is asked for the middles never gives them up: they are then not of the list. */
function givenUpInOrder(input: RoomInput, keepsMiddles: boolean): Hides[] {
  const boxes = drawingInOrder(input).map(hiddenOf)
  return keepsMiddles ? boxes : [...boxes, middlesUnder(input.drawing.middles)]
}

/**
 * What a thing that is asked for the middles slides off before it hides: each middle and the stage's near corner,
 * so that no free place is missed (slid left and up as far as it goes, a place stands just off one of them or
 * off what the thing may never touch); and the whole column, over and under the stage, of each box of the
 * drawing: just off a column it takes no new row and stands further along a row it is tried at, on nothing. The
 * candidates of its kind slide only off what it may never touch: it must not say there is no room beside room.
 */
function besideTheDrawing(input: RoomInput): RoomBox[] {
  const column = (box: RoomBox): RoomBox => ({ ...box, y: -input.stage.height, height: 3 * input.stage.height })
  const middles = input.drawing.middles.map((middle) => ({ x: middle.x, y: middle.y, width: 0, height: 0 }))
  return [{ x: 0, y: 0, width: MARGIN, height: MARGIN }, ...middles, ...drawingInOrder(input).flat().map(column)]
}

/** What is asked of a candidate. */
type Passes = (place: Candidate) => boolean

/** How one thing stands, by its kind: what it follows, its candidates, and the one shape it may stand on by the one leave. */
interface Standing {
  /** The point it follows on that side: staying is measured on it. */
  follows: (side: RoomSide) => RoomPoint
  /** Its candidates at one size, in the order tried, given every box it must keep off (each as large as the distance kept). */
  tries: (size: RoomSize, off: readonly RoomBox[]) => Candidate[]
  /** The first of those that `passes`, or null: asked without making them all, where they are many. */
  first: (size: RoomSize, off: readonly RoomBox[], passes: Passes) => Candidate | null
  /** How far a place just off the selected shape stands from it. */
  offShape: number
  under: RoomBox | null
}

/**
 * Whether the one selected shape leaves the stage no room for the thing and its gap over or under it: then, and
 * only then, the thing may stand on it: at the step where the shape stops leaving that room, a thing that stood
 * short beside its shape stands whole on it, as the bar over a selection always did.
 * It is not the only step at which a thing may grow as the stage gets lower: the foot's bars come up with the
 * foot and may open a place for a fuller size, and a fuller size on a shape is taken once no shorter one has a
 * place on nothing (`chooses`: the rounds outside the sizes).
 */
function fillsTheStage(thing: Declared, shape: RoomBox | null, stage: RoomSize): shape is RoomBox {
  const needs = thing.sizes[0].height + thing.gap
  return shape !== null && shape.y < needs && stage.height - (shape.y + shape.height) < needs
}

/** The near edge of the anchor on that side, at its middle: what a thing that follows the selection follows. */
function nearEdge(bounds: RoomBox, side: RoomSide): RoomPoint {
  return { x: bounds.x + bounds.width / 2, y: side === 'below' ? bounds.y + bounds.height : bounds.y }
}

/** A thing that follows the selection; null where no selection is on the stage. */
function atSelection(thing: Declared, input: RoomInput, previous: RoomSide | null): Standing | null {
  const selection = input.selection
  if (!selection) return null
  const bounds = selection.box
  const offStage = bounds.x + bounds.width < 0 || bounds.x > input.stage.width || bounds.y + bounds.height < 0 || bounds.y > input.stage.height
  if (offStage) return null
  const wished = thing.sides[0] === 'below' ? 'below' : 'above'
  const flips = thing.gives.includes('flip') && thing.sides.length > 1
  const slides = thing.gives.includes('slide')
  const of = (size: RoomSize, off: readonly RoomBox[]): CandidatesOf => ({ bounds, size, stage: input.stage, wished, flips, slides, previous, gap: thing.gap, off })
  return {
    follows: (side) => nearEdge(bounds, side),
    tries: (size, off) => candidates(of(size, off)),
    first: (size, off, passes) => firstCandidate(of(size, off), passes),
    // What is drawn round a selected shape (its dots, its knob) stays free of a thing sent just off it.
    offShape: thing.gap,
    under: fillsTheStage(thing, selection.shape, input.stage) ? selection.shape : null,
  }
}

/** A sign at an edge of the free part, or a thing at a place of the drawing; null for an anchor those kinds do not have. */
function atItsAnchor(thing: Declared, input: RoomInput): Standing | null {
  const { anchor } = thing
  const slides = thing.gives.includes('slide')
  // A sign's and a plate's candidates are few: the first that passes is looked for among them all.
  const standsBy = (follows: Standing['follows'], tries: Standing['tries']): Standing => ({ follows, tries, first: (size, off, passes) => tries(size, off).find(passes) ?? null, offShape: 0, under: null })
  if (thing.kind === 'sign' && anchor.at === 'edge') {
    const wish = (size: RoomSize): RoomBox => atEdge(input.free, size, anchor, thing.gap, false, [])[0].box
    // Its own edge first, then each other edge it says, from the same end: round the corner it wishes.
    const edges = [anchor.edge, ...(slides ? thing.sides.filter((side) => side !== anchor.edge) : [])]
    return standsBy(() => wish(thing.sizes[0]), (size, off) => edges.flatMap((edge) => atEdge(input.free, size, { ...anchor, edge }, thing.gap, slides, off)))
  }
  if (thing.kind === 'drawing' && anchor.at === 'box') {
    const home = anchor.box
    return standsBy(() => ({ x: home.x + home.width / 2, y: home.y + home.height / 2 }), (size, off) => atHome(input.free, size, home, thing.sides[0], slides, off))
  }
  return null
}

const NO_SHAPES: readonly RoomBox[] = []

/**
 * The selected shapes a thing never lies on: the one; or, for the tools of the selection alone, each of several.
 * Every other thing reads nothing of several: a sign stands on a shape of several as it stands on any picture.
 */
function selectedShapes(thing: Declared, selection: RoomSelection | null): readonly RoomBox[] {
  if (selection?.shape) return [selection.shape]
  return thing.kind === 'selection' ? (selection?.several ?? NO_SHAPES) : NO_SHAPES
}

function neverOf(thing: Declared, input: RoomInput, placed: ReadonlyMap<string, Placed>, under: RoomBox | null): Never {
  const selection = input.selection
  const fixed = input.fixed.filter((one) => one.inSight && !passesOver(thing.id, one.id)).map((one) => one.box)
  const before = [...placed.values()].filter((one) => !one.hidden).map((one) => one.box)
  const marks = [selection?.pin ?? null, selection?.marker ?? null].filter((box) => box !== null)
  const pointer = thing.pressable ? [input.pressed, input.rested].filter((point) => point !== null).map((point) => round(point, PRESS_REACH)) : []
  return { stage: input.stage, bars: [...fixed, ...before], own: [...marks, ...(selection?.own ?? []), ...pointer], shapes: under ? NO_SHAPES : selectedShapes(thing, selection), near: null }
}

/** What a thing may never touch while it keeps clear of the other shapes' pictures: each of them as well, never lain on. */
function offPictures(never: Never, pictures: readonly RoomBox[]): Never {
  return { ...never, own: [...never.own, ...pictures] }
}

const far = (a: RoomPoint, b: RoomPoint): number => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y))

const sameList = (a: readonly string[], b: readonly string[]): boolean => a.length === b.length && a.every((id, at) => id === b[at])

type Stood = Placed & { side: RoomSide; stood: NonNullable<Placed['stood']> }

/**
 * A thing's own last place, where it stands in sight and still has that size. A SIGN TAKES ITS PLACE FOR ITS
 * FORM, whole or short, not for each sentence: its last place holds for the form as
 * large as it is now, from the same corner, so that it does not hop as its words grow.
 */
function lastPlace(thing: Declared, input: RoomInput): Stood | null {
  const was = input.before?.get(placeKey(thing))
  if (!was || was.hidden || !was.stood || !was.side) return null
  const size = thing.sizes[was.size]
  if (size === undefined) return null
  const sameForm = thing.kind === 'sign' || (size.width === was.box.width && size.height === was.box.height)
  return sameForm ? { ...was, box: { ...was.box, width: size.width, height: size.height }, side: was.side, stood: was.stood } : null
}

/** Whether a last place was chosen for this selection and this stage: a thing stays only at such a one. */
function choseItForThis(was: Stood, input: RoomInput, ids: readonly string[]): boolean {
  return was.stood.stage.width === input.stage.width && was.stood.stage.height === input.stage.height && sameList(was.stood.ids, ids)
}

/** Whether a place a thing has keeps what it may never touch and every middle it is asked for, each forgiven by `SAME`. */
function holds(box: RoomBox, never: Never, middles: Hides | null): boolean {
  return keepsNever(box, never, SAME) && !(middles && middles(grown(box, -SAME)) > 0)
}

/**
 * STAYING, the only memory. A placed thing keeps its place while that place keeps what it may never touch:
 * a better place coming free moves nothing. What it follows moved by less than `SAME`: nothing. By less than
 * `STAY_PX` since it took its side: it follows by the same px. A middle it is asked for ends its stay as what
 * it may never touch does (a place taken before the view framed the drawing, a shape
 * that came under it), forgiven by `SAME` alike. Null where it must choose again.
 */
function stays(was: Stood, follows: RoomPoint, never: Never, middles: Hides | null): Placed | null {
  if (far(follows, was.stood.anchor) < SAME) return holds(was.box, never, middles) ? was : null
  if (far(follows, was.stood.took) >= STAY_PX) return null
  const box = { ...was.box, x: was.box.x + follows.x - was.stood.anchor.x, y: was.box.y + follows.y - was.stood.anchor.y }
  return holds(box, never, middles) ? { ...was, box, stood: { ...was.stood, anchor: follows } } : null
}

/**
 * What a sign remembers that keeps its place while the room moves: that it was kept, and the read things that
 * take a press and lie on that place NOW, by more than `SAME` (the press there is theirs
 * and the page draws the sign beneath them). Said anew in every call: what lay on it a call ago is not carried
 * on. No place changes by it.
 */
function keptUnder(stood: RoomStood, box: RoomBox, input: RoomInput): RoomStood {
  const kept: RoomStood = { ...stood, unrested: 'kept' }
  const under = input.fixed.filter((one) => one.inSight && one.pressable && touches(box, one.box, -SAME))
  if (under.length > 0) kept.under = under
  else delete kept.under
  return kept
}

function said(open: RoomInput['open']): RoomSaid {
  const close = open.dock ? 'dock' : open.sidePanel ? 'sidePanel' : 'window'
  return { close, also: open.sidePanel && close !== 'sidePanel' ? 'sidePanel' : null }
}

/** Of the places that lie on the list just given up, the one that hides the least of it, the earlier on a tie; with no list given up, the first. */
function best(places: readonly Candidate[], inHand: Hides | undefined): Candidate | undefined {
  if (!inHand) return places[0]
  return places.reduce<Candidate | undefined>((least, place) => (least === undefined || inHand(place.box) < inHand(least.box) ? place : least), undefined)
}

/**
 * The middles a thing is asked for wherever it stands, or null where it is asked for none: a first wish keeps
 * what it may never touch, whatever of the drawing lies under it, and a sent thing gives the middles up last.
 * But where the view frames the drawing itself (a fit is worked) every shape is in sight
 * to be pressed, and a thing neither wishes, nor stays, nor follows, nor is sent onto the middle of another shape;
 * not so by the one leave, where it stands on the shape that fills the stage.
 */
function middlesAsked(input: RoomInput, standing: Standing): Hides | null {
  return fitIsWorked(input.things) && standing.under === null ? middlesUnder(input.drawing.middles) : null
}

/** The candidates of one size, by that size's place in the thing's list: the first that passes, and all of them (made only when asked for). */
interface Tried {
  index: number
  first: (passes: Passes) => Candidate | null
  places: () => Candidate[]
}

/**
 * Where a sent thing stands: the rounds outside (each gives up one more list of the drawing; `asked`, the middles
 * a thing is asked for, none gives up), the sizes next (the fullest first), the candidates inside. Null: no place.
 * The first round, which gives nothing up, takes the first candidate of a size that passes, so it asks for no
 * list of them; the later rounds weigh every candidate, of the sizes that have a place at all.
 */
function sentTo(tried: readonly Tried[], givenUp: readonly Hides[], asked: Hides | null, never: Never): { place: Candidate; index: number } | null {
  const keeps: Passes = (place) => keepsNever(place.box, never) && !(asked && asked(place.box) > 0)
  for (const { index, first } of tried) {
    const place = first((one) => keeps(one) && givenUp.every((hides) => hides(one.box) === 0))
    if (place) return { place, index }
  }
  const clear = tried.filter(({ first }) => first(keeps) !== null).map(({ index, places }) => ({ index, places: places().filter(keeps) }))
  for (let given = 1; given <= givenUp.length; given++) {
    const kept = givenUp.slice(given)
    for (const { index, places } of clear) {
      const free = places.filter((place) => kept.every((hides) => hides(place.box) === 0))
      const place = best(free, givenUp[given - 1])
      if (place) return { place, index }
    }
  }
  return null
}

/**
 * The first wish where it keeps what it may never touch and hides no middle it is asked for: it wins without
 * asking more of the drawing. Else the thing
 * is SENT: the rounds outside (each gives up one more list of the drawing), the sizes next (the fullest first),
 * the candidates inside: so a shorter thing on nothing is taken before a whole one on a shape. A thing asked
 * for the middles that finds no place so is tried once more, slid beside the drawing. No place at
 * all, or none but on a middle it is asked for: hidden, and it says what is open to close. Never whole where
 * it is not clear. `short`: in its smallest form alone.
 */
function chooses(thing: Declared, standing: Standing, never: Never, input: RoomInput, middles: Hides | null, short = false): Placed {
  const ids = input.selection?.ids ?? []
  const standsAt = (place: Candidate, size: number, gave: Gave): Placed => {
    const follows = standing.follows(place.side)
    const onShape = standing.under !== null && touches(place.box, standing.under, 0)
    return { box: place.box, side: place.side, size, gave: onShape ? 'onShape' : gave, hidden: false, said: null, stood: { ids, stage: input.stage, took: follows, anchor: follows } }
  }
  // Main's rule of sizes: one that leaves the stage its margins on both sides, and the smallest whatever its width.
  const room = input.stage.width - 2 * MARGIN
  const fitting = thing.sizes.map((size, index) => ({ size, index })).filter(({ size, index }) => size.width <= room || index === thing.sizes.length - 1)
  const given = thing.gives.includes('shrink') ? fitting : fitting.slice(0, 1)
  const sizes = short ? given.slice(-1) : given
  const off = [...never.bars.map((bar) => grown(bar, CLEARANCE)), ...never.own, ...never.shapes.map((shape) => grown(shape, standing.offShape))]
  const triedOff = (boxes: readonly RoomBox[]): Tried[] => sizes.map(({ size, index }) => ({ index, first: (passes) => standing.first(size, boxes, passes), places: () => standing.tries(size, boxes) }))
  // A sign slides off the drawing's words as well: a place clear of them is not missed beside one that meets a name.
  const words = thing.kind === 'sign' ? [...input.drawing.names, ...(input.selection?.name ? [input.selection.name] : [])] : []
  const tried = triedOff([...off, ...words])

  const fullest = tried[0]
  const wish = fullest.first(() => true)
  if (wish && keepsNever(wish.box, never) && !(middles && middles(wish.box) > 0)) return standsAt(wish, fullest.index, short && fullest.index > 0 ? 'shrink' : '')

  // By the one leave the thing stands on the shape that fills the stage: what else of the drawing lies there is under that shape, and is not asked.
  const lists = standing.under ? [] : givenUpInOrder(input, middles !== null)
  // A shape that cannot be pressed because the tools of another lie on its middle is worse than tools that say where they went; but they say so only once no place beside the drawing is left either.
  const sent = sentTo(tried, lists, middles, never) ?? (middles ? sentTo(triedOff([...off, ...besideTheDrawing(input)]), lists, middles, never) : null)
  if (sent) return standsAt(sent.place, sent.index, sent.index === 0 ? 'sent' : 'shrink')
  return { box: { x: 0, y: 0, width: 0, height: 0 }, side: null, size: thing.sizes.length - 1, gave: 'hide', hidden: true, said: said(input.open), stood: null }
}

/**
 * The place of one thing; null where it has nothing to stand at, or is of a kind the room reads and does not
 * place (a card, the messages). THE TOOLS OF A SELECTION CROSS ANOTHER SHAPE'S PICTURE ONLY WHERE NO PLACE NEAR
 * THEIR SHAPE IS CLEAR OF PICTURES: where the place they would take as every
 * thing does crosses one, or they would hide, they choose again with the pictures among what they never lie on,
 * within `NEAR` of their shape (a short form beside the shape before a whole one farther off). Where nothing
 * near is clear they stand as every thing does, by their shape and across: a person looks for the tools by the
 * shape they pressed, so no clear place far from it is taken. Not by the one leave: what lies on a shape that
 * fills the stage is not asked. A place taken clear is kept while it is clear; a place taken across a picture is
 * kept as any place is: a clear one coming free moves nothing.
 * THE TOOLS OF SEVERAL SELECTED SHAPES LIE ON NONE OF THEM while one of the sizes they are asked for at has a
 * place off them all, as the tools of one shape never lie on it: a shorter form beside the shapes is taken before
 * a whole one on them. Where no size has such a place (a selection that fills the stage) they stand as if no
 * shape of theirs were told, and are not hidden for it: so their folded form, which is asked for only where this
 * answer hides them (scene/stageRoom/fold.ts), is not tried off the shapes first. That place is not kept: it is
 * left in the call in which a place off the shapes comes free.
 * A SIGN KEEPS OFF THE PICTURES AS THE TOOLS DO, and it is near nothing: it has an edge and no
 * shape of its own, so any clear place along its edges is taken before a place on a shape: its whole form, then
 * its short one. Where neither is clear it does not stand whole across a picture as the tools do: it stands in
 * its short form alone, at its corner where that keeps what it gives way to (the pressed shape, its pin, the
 * tools, the read bars), else slid off them onto the least of the drawing; no place at all: hidden and said.
 * A SIGN IS ASKED FOR AFRESH AT AN EVENT OF THE STAGE, ONCE, WHEN THE ROOM HAS COME TO REST. While
 * the room moves (`moving`: a window is dragged, the view goes, a selection is made or let go, its own words
 * grow) a sign that stands keeps its place whatever read thing comes under it, and takes none, but where it
 * would lie on the pressed shape, its pin or a thing placed before it (the tools of a selection that has just
 * been made), or on the middle of a shape where a fit is worked: off those it gives way
 * at once; in the first call at rest
 * after that it stays where it stands whole on a clear place, or short on a clear place taken for the selection
 * in hand on this stage (it stays short for its selection); else it takes the place of a sign that arrives,
 * which is the same place where nothing has changed: so between events it does not move. A place on a picture is
 * no longer kept like a clear one, nor the short form past its selection. It never arrives under the hand: where
 * its place lies
 * under a press that still holds, it waits for the press to end. A sign that has only just arrived is placed call
 * by call, as every thing is, until the room first rests.
 */
function placeOne(thing: Declared, input: RoomInput, placed: ReadonlyMap<string, Placed>): Placed | null {
  const ids = input.selection?.ids ?? []
  const last = lastPlace(thing, input)
  const was = last && choseItForThis(last, input, ids) ? last : null
  const standing = thing.kind === 'selection' ? atSelection(thing, input, was?.side ?? null) : atItsAnchor(thing, input)
  if (!standing) return null
  const never = neverOf(thing, input, placed, standing.under)
  const middles = middlesAsked(input, standing)
  const tools = thing.kind === 'selection'
  const sign = thing.kind === 'sign'
  const pictures = keepsClearOfPictures(thing.id) && standing.under === null ? input.drawing.shapes : null
  // A sign keeps off the pointer where it ARRIVES; one that stands does not leave for a press beside it.
  const atRest = sign ? neverOf({ ...thing, pressable: false }, input, placed, standing.under) : never
  const arrives = (of: Never): Placed => {
    const choose = (from: Never, short = false): Placed => chooses(thing, standing, from, input, middles, short)
    const asEver = choose(of)
    if (!pictures) return asEver
    const clear = offPictures(of, pictures)
    const near = tools ? (input.selection?.shape ?? input.selection?.box ?? null) : null
    const place = asEver.stood && keepsNever(asEver.box, clear) ? asEver : choose({ ...clear, near })
    if (place.stood) return { ...place, stood: { ...place.stood, clear: true } }
    return tools ? asEver : choose(of, true)
  }
  if (sign && last && input.moving && last.stood.unrested !== 'arrived') {
    // What a selection brings is never lain on, not for the blink of the hold, nor the middle of a shape where the view frames the drawing: off the pressed shape, its pin, the tools placed in this call and such a middle it gives way at once.
    const ofTheSelection: Never = { ...atRest, bars: [...placed.values()].filter((one) => !one.hidden).map((one) => one.box) }
    const place = holds(last.box, ofTheSelection, middles) ? last : arrives(never)
    return place.stood ? { ...place, stood: keptUnder(place.stood, place.box, input) } : place
  }
  if (sign && last?.stood.unrested && !input.moving) {
    const follows = standing.follows(last.side)
    const clearNow = holds(last.box, pictures ? offPictures(atRest, pictures) : atRest, middles)
    // Whole on a clear place it keeps it; short on one it stays short for the selection it went short for, and is asked once that has changed, or the stage. With nothing selected it is asked at every event, so that it goes whole when its whole place has come clear.
    // The place it so keeps is from now its place for this selection and this stage.
    const keepsIt: Placed = { ...last, stood: { ids, stage: input.stage, took: follows, anchor: follows, ...(clearNow && pictures ? { clear: true as const } : {}) } }
    if (clearNow && (last.size === 0 || (was && ids.length > 0))) return keepsIt
    const fresh = arrives(atRest)
    // A clear place is left only for the whole form: never one short clear place for another.
    if (clearNow && (fresh.size !== 0 || fresh.hidden)) return keepsIt
    if (keepsNever(fresh.box, never)) return fresh
    // Its place lies under the pointer. On a clear place it waits, still marked, for the hand that has just pressed to leave, and is asked again until then; from a place that is not clear, and off a pointer that rests, it takes the next place at once.
    return input.pressed && clearNow ? { ...last, stood: keptUnder(last.stood, last.box, input) } : arrives(never)
  }
  const stayed = was && stays(was, standing.follows(was.side), pictures && was.stood.clear ? offPictures(atRest, pictures) : atRest, middles)
  const offItsShapes = stayed ?? arrives(never)
  // The tools of several shapes are never hidden for their own shapes' sake: where none of their sizes has a place off every one of them, they stand as if none were told.
  const severalFillTheRoom = offItsShapes.hidden && !input.selection?.shape && never.shapes.length > 0
  const place = severalFillTheRoom ? arrives({ ...never, shapes: NO_SHAPES }) : offItsShapes
  return sign && input.moving && place.stood ? { ...place, stood: { ...place.stood, unrested: 'arrived' } } : place
}

/** Whether a sign waits for the room to rest: the page then asks the function once more when it has been told nothing new for a while. */
export function waitsForRest(places: RoomPlaces): boolean {
  return [...places.values()].some((place) => place.stood?.unrested !== undefined)
}

/** Every declared thing's place for this stage and selection, and what a fit frames the drawing in. The same input gives the same answer. */
export function placeRoom(input: RoomInput): RoomAnswer {
  const fit = roomFit(input.stage, input.free, input.things, input.before)
  const places = new Map<string, Placed>()
  const keyed = input.things.map((thing) => ({ thing, key: placeKey(thing) }))
  const inOrder = keyed.sort((a, b) => rankOf(a.thing.id) - rankOf(b.thing.id) || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0))
  for (const { thing, key } of inOrder) {
    if (places.has(key)) continue
    const place = placeOne(thing, input, places)
    if (place) places.set(key, place)
  }
  return { places, fit }
}
