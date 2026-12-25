import { WELCOME_GAP, WELCOME_LEAST, WELCOME_NARROWEST, WELCOME_SIDE } from '../factory/welcomeOnce'
import type { Box, WelcomePlace } from '../factory/welcomeOnce'
import { placeCard } from './place'

/**
 * Where the tutorial's card stands. Pure.
 *
 * Its row is the one `placeCard` gives it: the top of the stage, its own width. With nothing ringed, with a ring
 * round a whole part of the window, and with a ring round a shape (the stage itself) the card keeps that row and
 * goes ALONG it: over the shape, and out from under whatever has opened over the stage.
 *
 * Round a control of the window (a button of a bar, a menu's button or row, a switch of a panel) the card stands
 * BESIDE THE RING: on its row where the row is beside the ring (every control of the bars above the stage),
 * else off its row, against the ring's reach, on the side with the most room.
 *
 * It never stands on the ring, its halo or the thing ringed, nor under a menu, a dialog or a side panel that
 * floats over the stage. It stands on no bar and no card of the stage either: where the stage has no such place
 * of the card's width it is made narrower (as `placeCard` makes it beside the open view's card), and only where
 * the narrowest has none does it stand on a bar or a card: the widest that keeps off the ring and what is open.
 * Where a dialog leaves no place beside it at all, the card stands where the most of it shows.
 *
 * THE DRAWING. A reach is the card's height, 120 px at the most: a card one reach from
 * the ring is beside it, and two reaches are one glance from the card to the ring. Round a control the card takes,
 * first to last: a place on no shape in hand; then one ON NO SHAPE, NO FURTHER THAN TWO REACHES FROM THE RING, the
 * nearer first; then one beside the ring on a shape that is not in hand, the least of the drawing under it first;
 * then one on no shape, further out; then one on a shape, further out. "The least of the drawing": the fewest
 * shapes, then the fewest square pixels of them. It is made narrower for a place that comes earlier in that order
 * or lies fewer reaches from the ring, never only to cover less of a shape. A shape that comes to lie under it
 * moves it. AT A TASK THAT PLAYS THE STORY the middle of every shape counts as in hand (./cardPage.ts): the work
 * passes there, the drawing is what the person then watches, and the card lies on a third of a shape from its
 * edge at the most.
 *
 * A CARD THAT SHOWS ITS FILM LIES ON NO SHAPE. It keeps its width, which the film needs (`FILM_ROOM`), for the
 * best place clear of everything on the stage, however far from the ring. Where that width has none, it is placed
 * as the card without a film, and a width that shows the film has no place on a shape: such a card stands on the
 * open view's card, as below, or is made narrower. A narrower card shows the film only when it is asked to
 * (./clip.css), so nothing of the drawing lies under a film at rest.
 *
 * THE OPEN VIEW'S CARD gives way before the shape the task is about does: where every place clear
 * of the stage's bars and cards lies on a shape in hand, the card stands on the view's card, off that shape: never
 * where the ring is on the view's card or round it, and never on a bar, whose buttons it would take.
 *
 * UNDER A POINTER THAT RESTS ON IT THE CARD DOES NOT LEAVE, whatever task began and
 * whatever opened, closed or moved under it or beside it: the next press lands where the last did, on no other
 * button of the card and on nothing that took the card's place. It stands in the window then (./inWindow.ts): over
 * a list that opened under the drawing where the stage's foot was, and over what is ringed. ./usePlace.ts sends
 * it to its place once the pointer has left it.
 *
 * WHILE THE RING IT GOES TO NEXT IS ON ITS WAY (./placedAnew.ts) it stays where it stands too: what the app draws
 * or opens while it does a task for the person moves nothing, and the card goes once, to the next ring. With no
 * pointer on it, it leaves all the same a place that hides what is ringed (the ring's middle is under the card)
 * or that the stage no longer holds whole.
 *
 * A CARD THAT COMES BACK FOR THE TASK IT STOOD AT (./cardMemory.ts) takes the place it
 * stood at while that place holds, as a card that stands does. What gives way to the card (the bar over the shape
 * in hand) took the room the card left while it was away, and gives way again: it is not in the way of that place.
 *
 * Off its row the card touches no edge of the stage (`WELCOME_SIDE` from each): the stage frames the drawing
 * clear of what stands ALONG its edges (src/scene/stage/freePart.ts), and the row stays the tutorial's for that
 * framing whether the card stands in it or not (./usePlace.ts keeps it). So the drawing is not framed anew, and
 * no task is done by the card's own move, when the card goes to a ring.
 */

/** What the card keeps from a ringed thing beyond the reach of the ring's halo. */
export const RING_CLEAR = 4
/** What the card keeps from a shape of the drawing it stands beside. */
export const SHAPE_CLEAR = 4
/** A card this near a ring is as near as it need be: on its row it is that near every control of the bars above the stage. */
const BESIDE = 64
/** Beside a ring is no further from it than the card is tall, and never further than this: past it the card stands away from the ring. */
const BESIDE_AT_MOST = 120
/** A card this many reaches from the ring is still one glance from it: a place on no shape that near comes before one beside the ring on a shape. */
const ONE_GLANCE = 2
/** A card this wide has room for its film beside the words; a narrower one has none (./clip.css). */
export const FILM_ROOM = 480

/** The ring of the task in hand, round one thing. */
export interface Ringed {
  /** Its box in the stage's own pixels. It may lie outside the stage: round a control of the top bar, the rail or the side panel. */
  box: Box
  /** How far out of that box its halo reaches at its peak. */
  halo: number
  /** It is round a shape, which is the stage itself: the card keeps its row. Absent: it is round a control of the window. */
  onStage?: true
  /** It is round a thing that gives way to the card (a button of the legend): where it stands follows from where the card stands. Absent: the window puts it where it is. */
  givesWay?: true
}

/** What narrows the card's place beside what floats on the stage. */
export interface BesideWhat {
  /** The ring the card is placed by; null with none, and for a ring round a whole part of the window. */
  ring: Ringed | null
  /** What lies over the stage: a menu or a dialog that is open, a side panel that floats. */
  over: readonly Box[]
  /**
   * What gives way to the card on its row and is kept off elsewhere: the legend in its corner at the stage's foot
   * (it is another size at every lens, and the row must not move with it). Absent: nothing.
   */
  yields?: readonly Box[]
  /** Every shape of the drawing, where it is on the stage: the card takes first a place on none of them. Absent: none. */
  shapes?: readonly Box[]
  /** What of the drawing the task is about (the shapes in hand; at a task that plays the story the middle of every shape too, ./cardPage.ts): the card takes first a place on none of these. Absent: none. */
  own?: readonly Box[]
  /** Those of `others` that are the open view's card: the card lies on one, where nothing on it is ringed, before it lies on a shape in hand. Absent: none. */
  viewCards?: readonly Box[]
  /** The card has the task's film in it, which shows at `FILM_ROOM` and wider. Absent: it has none. */
  filmed?: boolean
  /** Where the card stands now, for a card that stays while its place holds; null for a card that is placed anew. */
  stands: WelcomePlace | null
  /** The ring it goes to next is on its way: the card stays where it stands unless that place hides what is ringed or the stage no longer holds it whole. */
  held?: boolean
  /** The pointer rests on the card: it stays where it stands, whatever came to lie under it or beside it. */
  underPointer?: boolean
  /** The card comes back to where it stood (`stands`), after a time off the page: what gives way to it is not in the way of that place. */
  comesBack?: boolean
}

const grown = (box: Box, by: number): Box => ({ left: box.left - by, top: box.top - by, right: box.right + by, bottom: box.bottom + by })
const solid = (boxes: readonly Box[]): Box[] => boxes.filter((box) => box.right > box.left && box.bottom > box.top)
const same = (a: Box, b: Box): boolean => a.left === b.left && a.top === b.top && a.right === b.right && a.bottom === b.bottom
/** How much of the plane two boxes share, in square pixels. */
const shared = (a: Box, b: Box): number => Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top))
/** Whether two boxes share a point that is not on an edge of both. */
export const meet = (a: Box, b: Box): boolean => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom
/** How far apart two stretches of one axis are; 0 where they share a point. */
const apart = (from: number, to: number, otherFrom: number, otherTo: number): number => Math.max(0, otherFrom - to, from - otherTo)
const within = (value: number, least: number, most: number): number => Math.round(Math.min(Math.max(value, least), most))
/** Whether the first of two lists of numbers comes before the second, read from their first numbers on. */
const before = (a: readonly number[], b: readonly number[]): boolean => {
  const at = a.findIndex((value, i) => value !== b[i])
  return at >= 0 && a[at] < b[at]
}

/** What is in the card's way: on its row, and off it. */
interface Way {
  onRow: readonly Box[]
  offRow: readonly Box[]
}

/** The widths the card takes, widest first: its row's own, then narrower ones for a stage with no clear place of that width. */
const widthsFrom = (width: number): number[] => [width, ...[WELCOME_LEAST, WELCOME_NARROWEST].filter((narrower) => narrower < width)]

export function placeByRing(
  stage: { width: number; height: number },
  others: readonly Box[],
  heightAt: (width: number) => number,
  spatial: boolean,
  { ring, over, yields = [], shapes = [], own = [], viewCards = [], filmed = false, stands, held = false, underPointer = false, comesBack = false }: BesideWhat,
): WelcomePlace {
  const row = placeCard(stage, others, heightAt, spatial)
  const boxOf = ({ left, top, width }: WelcomePlace): Box => ({ left, top, right: left + width, bottom: top + heightAt(width) })
  // What the card never stands on; and with it what floats on the stage, which it stands on only for want of any other place.
  const never = [
    ...(ring ? [grown(ring.box, ring.halo + RING_CLEAR)] : []),
    ...solid(over).map((box) => grown(box, WELCOME_GAP)),
  ]
  /** A card there hides what is ringed (its middle lies under the card): a ring that is on its way does not keep it there. */
  const hides = (card: Box): boolean => {
    if (ring === null) return false
    const middle = { x: (ring.box.left + ring.box.right) / 2, y: (ring.box.top + ring.box.bottom) / 2 }
    return middle.x > card.left && middle.x < card.right && middle.y > card.top && middle.y < card.bottom
  }
  /** The stage holds the whole of a card there: one that grew smaller under the card (a list opened under the drawing) cuts it. */
  const wholeOnStage = (card: Box): boolean => card.left >= 0 && card.top >= 0 && card.right <= stage.width && card.bottom <= stage.height
  if (underPointer && stands !== null) return stands
  if (held && stands !== null && wholeOnStage(boxOf(stands)) && !hides(boxOf(stands))) return stands
  const drawing = solid(shapes).map((box) => grown(box, SHAPE_CLEAR))
  const inHand = solid(own).map((box) => grown(box, SHAPE_CLEAR))
  /** What is in the card's way with these bars and cards on the stage: on its row, and off it, where it also keeps off what gives way to it on the row. */
  const wayPast = (floats: readonly Box[]): Way => {
    const onRow = [...never, ...floats.map((box) => grown(box, WELCOME_GAP))]
    return { onRow, offRow: [...onRow, ...solid(yields).map((box) => grown(box, WELCOME_GAP))] }
  }
  const way = wayPast(solid(others))
  /** The same but for the open view's card, where nothing on it is ringed. */
  const mayLieUnder = solid(viewCards).filter((card) => ring === null || !meet(card, ring.box))
  const wayOverViewCard = wayPast(solid(others).filter((box) => !mayLieUnder.some((card) => same(card, box))))
  const leavesRow = ring !== null && ring.onStage !== true
  const onRow = (place: WelcomePlace): boolean => place.top === row.top
  /** What the card goes to: the ring; with none, its own place on its row. */
  const near = ring ? ring.box : { left: row.left, top: row.top, right: row.left + row.width, bottom: row.top + heightAt(row.width) }
  const middle = { x: (near.left + near.right) / 2, y: (near.top + near.bottom) / 2 }

  /** The places of a card of one width: whether one holds, the best that is clear of what is in the way, and the best for want of such a place. */
  const ofWidth = (width: number) => {
    const height = heightAt(width)
    const boxAt = ({ left, top }: { left: number; top: number }): Box => boxOf({ left, top, width })
    const on = (boxes: readonly Box[]) => (place: WelcomePlace): boolean => boxes.some((box) => meet(boxAt(place), box))
    const onShapeInHand = on(inHand)
    const clearOf =
      (boxes: readonly Box[]) =>
      (place: WelcomePlace): boolean =>
        !boxes.some((box) => meet(boxAt(place), box))
    // Where it is whole: on its row from side to side; off its row, where it touches no edge of the stage. In whole
    // pixels, each on the near side of what it keeps: a card is as tall as its words make it, to a part of a pixel.
    const ends = { least: Math.min(WELCOME_SIDE, row.left), most: Math.max(Math.floor(stage.width - WELCOME_SIDE - width), row.left) }
    const inside = { left: WELCOME_SIDE, top: WELCOME_SIDE, right: Math.floor(stage.width - WELCOME_SIDE - width), bottom: Math.floor(stage.height - WELCOME_SIDE - height) }
    const whole = (place: WelcomePlace): boolean =>
      onRow(place) ? place.left >= ends.least && place.left <= ends.most : place.left >= inside.left && place.left <= inside.right && place.top >= inside.top && place.top <= inside.bottom

    // Every place that is right over, under or beside what it goes to, at an end, or flush against something in its
    // way. Flush is a whole pixel on the far side of a thing's edge: a place rounded INTO it would be no place at all.
    const flushWith = [...way.offRow, ...drawing, ...inHand]
    const lefts = [row.left, -Infinity, Infinity, middle.x - width / 2, ...flushWith.flatMap((box) => [Math.ceil(box.right), Math.floor(box.left - width)])]
    const tops = [-Infinity, Infinity, middle.y - height / 2, ...flushWith.flatMap((box) => [Math.ceil(box.bottom), Math.floor(box.top - height)])]
    /** How much of the drawing lies under a card there: how many shapes, and how many square pixels of them. */
    const covered = (place: WelcomePlace): [shapes: number, area: number] => {
      const parts = drawing.map((box) => shared(boxAt(place), box)).filter((part) => part > 0)
      return [parts.length, parts.reduce((sum, part) => sum + part, 0)]
    }
    const onShape = (place: WelcomePlace): boolean => covered(place)[0] > 0
    /** A card wide enough to show its film has no place on a shape. */
    const mayStand = (place: WelcomePlace): boolean => !(filmed && width >= FILM_ROOM) || !onShape(place)
    const alongRow: WelcomePlace[] = lefts.map((left) => ({ left: within(left, ends.least, ends.most), top: row.top, width })).filter(mayStand)
    const hasInside = inside.right >= inside.left && inside.bottom >= inside.top
    const offRow: WelcomePlace[] = hasInside ? lefts.flatMap((left) => tops.map((top) => ({ left: within(left, inside.left, inside.right), top: within(top, inside.top, inside.bottom), width }))).filter(mayStand) : []

    const gap = (place: WelcomePlace): number => {
      const box = boxAt(place)
      return Math.round(Math.hypot(apart(box.left, box.right, near.left, near.right), apart(box.top, box.bottom, near.top, near.bottom)))
    }
    /** How much of the stage lies on the side of the ring a place is on. */
    const room = (place: WelcomePlace): number => {
      const box = boxAt(place)
      if (box.bottom <= near.top) return near.top
      if (box.top >= near.bottom) return stage.height - near.bottom
      return box.right <= near.left ? near.left : stage.width - near.right
    }
    /** How far from a ring round a control a place is, in reaches past the first: 0 is beside the ring, no further from it than the card is tall. */
    const reach = Math.min(height, BESIDE_AT_MOST)
    const away = (place: WelcomePlace): number => (leavesRow ? Math.ceil(Math.max(0, gap(place) - reach) / reach) : 0)
    /**
     * What a place costs, the least first: whether it lies on a shape in hand; then its step of the order (on no
     * shape within a glance of the ring, beside the ring on a shape, on no shape further out, on a shape further
     * out); then its reaches from the ring. A narrower card is taken for a place that costs less.
     */
    const cost = (place: WelcomePlace): number[] => {
      const reaches = away(place)
      const step = !onShape(place) ? (reaches < ONE_GLANCE ? 0 : 2) : reaches === 0 ? 1 : 3
      return [onShapeInHand(place) ? 1 : 0, step, reaches]
    }
    /** By what it costs; then the least of the drawing under it; then as near as it need be; then on its row; then the nearest, on the side with the most room, right over, under or level with it. */
    const order = (place: WelcomePlace): number[] => [
      ...cost(place),
      ...covered(place),
      Math.max(0, gap(place) - BESIDE),
      onRow(place) ? 0 : 1,
      gap(place),
      -room(place),
      Math.round(Math.hypot(place.left + width / 2 - middle.x, place.top + height / 2 - middle.y)),
    ]
    const best = (places: readonly WelcomePlace[]): WelcomePlace | null => (places.length === 0 ? null : places.reduce((chosen, place) => (before(order(place), order(chosen)) ? place : chosen)))
    /** How much of a card there lies under what it never stands on, as a part of the card. */
    const hidden = (place: WelcomePlace): number => never.reduce((sum, box) => sum + shared(boxAt(place), box), 0) / (width * height)
    return {
      cost,
      hidden,
      /** The place of this width that shows the most of the card, where every place lies under something it never stands on. */
      mostShown: (): WelcomePlace | null => {
        const places = [...alongRow, ...offRow]
        return places.length === 0 ? null : places.reduce((chosen, place) => (hidden(place) < hidden(chosen) ? place : chosen))
      },
      holds: (place: WelcomePlace): boolean => (onRow(place) || leavesRow) && whole(place) && clearOf(onRow(place) || comesBack ? way.onRow : way.offRow)(place) && !onShape(place),
      /** The best place clear of what is in the way. Round a control anywhere on the stage; else on its row, and off it only where the row has no clear place. */
      clear: (past: Way): WelcomePlace | null => {
        const clearOnRow = alongRow.filter(clearOf(past.onRow))
        const clearOffRow = offRow.filter(clearOf(past.offRow))
        return leavesRow ? best([...clearOnRow, ...clearOffRow]) : (best(clearOnRow) ?? best(clearOffRow))
      },
      forWant: (): WelcomePlace | null => best([...alongRow, ...offRow].filter(clearOf(never))),
    }
  }
  type OfWidth = ReturnType<typeof ofWidth>

  // A card that shows its film stands first at its own width, clear of everything on the stage, however far from the ring.
  if (filmed && row.width >= FILM_ROOM) {
    const wide = ofWidth(row.width)
    const place = stands !== null && stands.width === row.width && wide.holds(stands) ? stands : wide.clear(way)
    if (place !== null) return place
  }

  /** Of the cards of every width, widest first, the place `find` gives that weighs the least; the widest of those that weigh the same. */
  const lightest = (find: (card: OfWidth) => WelcomePlace | null, weigh: (card: OfWidth, place: WelcomePlace) => number[]): { place: WelcomePlace; weight: number[] } | null => {
    let chosen: { place: WelcomePlace; weight: number[] } | null = null
    for (const width of widthsFrom(row.width)) {
      const card = ofWidth(width)
      const place = find(card)
      if (place === null) continue
      const weight = weigh(card, place)
      if (chosen === null || before(weight, chosen.weight)) chosen = { place, weight }
    }
    return chosen
  }
  const byCost = (card: OfWidth, place: WelcomePlace): number[] => card.cost(place)
  const offShapeInHand = ({ weight }: { weight: number[] }): boolean => weight[0] === 0

  // The widest card that has a clear place beside the ring on no shape; where none has, the one whose place costs the least.
  let clear: { place: WelcomePlace; weight: number[] } | null = null
  for (const width of widthsFrom(row.width)) {
    const card = ofWidth(width)
    // It stays where it stands while that place holds: one move a task.
    if (stands !== null && stands.width === width && card.holds(stands)) return stands
    const place = card.clear(way)
    if (place === null) continue
    const weight = card.cost(place)
    if (weight.every((part) => part === 0)) return place
    if (clear === null || before(weight, clear.weight)) clear = { place, weight }
  }
  if (clear !== null && offShapeInHand(clear)) return clear.place
  // Every clear place lies on a shape in hand, or the stage has none: on the open view's card, off that shape.
  const onViewCard = mayLieUnder.length > 0 ? lightest((card) => card.clear(wayOverViewCard), byCost) : null
  if (onViewCard !== null && offShapeInHand(onViewCard)) return onViewCard.place
  if (clear !== null) return clear.place
  // No clear place of any width: on a bar or a card of the stage, the widest that keeps off what it never stands on.
  // Nor any that keeps off those (a dialog that takes the stage from side to side): where the most of the card shows beside it.
  const forWant = lightest((card) => card.forWant(), () => []) ?? lightest((card) => card.mostShown(), (card, place) => [card.hidden(place)])
  return forWant?.place ?? row
}
