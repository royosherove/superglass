import { connectorIn, shapeIn } from '../model/neighbours'
import { withShapesAsOf } from '../model/phases'
import type { ArchDocument, ID } from '../model/types'
import { POINTER_MARK } from '../record/pointerMark'
import { countAt, stateAt } from '../record/take'
import type { At, PointerPlace, Take } from '../record/take'
import type { CardStands } from '../record/takeCard'
import { plateFont } from '../scene/factory/plate'
import { captionLines } from '../scene/factory/stageText'
import type { Hover } from '../store/canvasToolsHidden'
import type { Box } from '../ui/kit/placement'
import { boxesOverlap } from '../ui/kit/placement'
import { HOVER_DELAY } from '../ui/kit/Tooltip'
import { connectorName, headOf } from '../ui/whatIs/called'
import { drawingFacts } from '../ui/whatIs/drawingFacts'
import { around, AT_SHAPE, besidePointer, cardPlace, FROM_EDGE } from '../ui/whatIs/place'
import type { Corner } from '../ui/whatIs/place'
import { saysSomething } from '../ui/whatIs/when'
import type { WhatIsItem } from '../ui/whatIs/when'
import type { PixelSize } from './capture'
import type { LabelPen } from './filmLabel'

/**
 * The card of a film of a take: for a take and a moment, which shape or connector has its card and what the card
 * says, and the drawing of it beside the place where the pointer rested. It is the head of the card that the
 * canvas shows (../ui/whatIs/WhatIsCard.tsx), its name and under it the name of its kind, in the words of the
 * functions that that card asks. A take holds what was under the pointer and where the pointer was, each with
 * its times: when a card stood is worked out here (`stayOn`). How it stood is as the take noted it.
 *
 * Pure: no store, no stage and no page. The drawing goes to the pen that is handed in, as text.
 */

export interface FilmCard {
  /** The shape or the connector that it is the card of. */
  readonly item: WhatIsItem
  /** What the shape or the connector is called. */
  readonly name: string
  /** The name of its kind, where the card says one under the name; else ''. */
  readonly kind: string
  /** Where the pointer rested as the card came, as shares of the box of the stage. */
  readonly at: PointerPlace
  /** The millisecond at which it came: one card is told from the next by it. */
  readonly came: number
  /** How it stood, as the take noted it; in the corner where the take notes no card of this item. */
  readonly stands: CardStands
}

/** A card that stood: from the millisecond that its entry bears up to `gone`. */
interface Rest {
  readonly item: WhatIsItem
  readonly at: PointerPlace
  readonly gone: number
}

/**
 * Two entries of a take no further apart than this, in milliseconds, are of one movement: of the hand that brought
 * the pointer onto a shape, or of the camera. A take notes a movement thirty times a second, and a busy page less often.
 */
const ONE_MOVE_MS = 200

/** What is pointed at: the shape under the pointer, else the connector. */
function pointedAt({ nodeId, edgeId }: Hover): WhatIsItem | null {
  if (nodeId !== null) return { node: nodeId }
  return edgeId === null ? null : { connector: edgeId }
}

const sameItem = (a: WhatIsItem | null, b: WhatIsItem | null): boolean => a === b || (a !== null && b !== null && ('node' in a ? 'node' in b && a.node === b.node : 'connector' in b && a.connector === b.connector))

/**
 * When the camera stands still again after `ms`, where it was on its way then (else `ms`), and when it moves the
 * next time.
 */
function cameraAfter(take: Take, ms: number): { still: number; moves: number } {
  let next = countAt(take.poses, ms)
  let still = ms
  let last = next > 0 ? take.poses[next - 1].ms : Number.NEGATIVE_INFINITY
  if (ms - last <= ONE_MOVE_MS) {
    for (; next < take.poses.length && take.poses[next].ms - last <= ONE_MOVE_MS; next++) still = last = take.poses[next].ms
  }
  return { still, moves: take.poses[next]?.ms ?? Number.POSITIVE_INFINITY }
}

/** When a key first ran a command after `ms`. */
function keyAfter(take: Take, ms: number): number {
  const track = take.commands ?? []
  for (let next = countAt(track, ms); next < track.length; next++) if (track[next].is.byKey) return track[next].ms
  return Number.POSITIVE_INFINITY
}

/** Whether the hand moved the pointer with no button down as the entry `at` of the pointer was noted: a button that goes up is no move. */
function movesFreely(pointer: NonNullable<Take['pointer']>, at: number): boolean {
  const [was, is] = [pointer[at - 1]?.is, pointer[at].is]
  return is !== null && !is.down && (!was || was.x !== is.x || was.y !== is.y)
}

/** When the hand last moved the pointer so by `ms`. */
function movedBy(take: Take, ms: number): number {
  const pointer = take.pointer ?? []
  for (let at = countAt(pointer, ms) - 1; at >= 0; at--) if (movesFreely(pointer, at)) return pointer[at].ms
  return Number.NEGATIVE_INFINITY
}

/** What came of one stay of the pointer on an item: the cards that stood, and when the hand let go of the item, if it did. */
interface Stay {
  readonly rests: Array<At<Rest>>
  readonly letGo: number | null
}

/**
 * The stay of the pointer on `item`, from `came` up to `left`, by the rules of the card on the canvas as far as a
 * take holds what they ask. A card comes once the pointer has been on the item for as long as a tooltip waits. A
 * button that is down, a key that runs a command and a camera that begins to move let go of the item: the card
 * goes, and none comes until the hand has taken the pointer off it. An item that came under a pointer at rest is
 * pointed at from the next move of the hand on. While the pointer is off the canvas there is no card, nor while
 * the camera that was on its way as the pointer came still moves.
 */
function stayOn(take: Take, item: WhatIsItem, came: number, left: number): Stay {
  const pointer = take.pointer ?? []
  const rests: Array<At<Rest>> = []
  let next = countAt(pointer, came)
  const before = next > 0 ? pointer[next - 1].is : null
  if (before?.down) return { rests, letGo: came }
  const camera = cameraAfter(take, came)
  const other = Math.min(camera.moves, keyAfter(take, came))
  const end = Math.min(left, other)
  let since = before && came - movedBy(take, came) <= ONE_MOVE_MS ? camera.still : null
  const over = (gone: number): void => {
    const shown = since === null ? gone : since + HOVER_DELAY
    const at = shown < gone ? pointer[countAt(pointer, shown) - 1].is : null
    if (at) rests.push({ ms: shown, is: { item, at, gone } })
    since = null
  }
  // A press may make the item lost in the very look in which it is noted: the entry of that look counts too.
  for (; next < pointer.length && pointer[next].ms <= end; next++) {
    const { ms, is } = pointer[next]
    if (is === null) over(ms)
    else if (is.down) {
      over(ms)
      return { rests, letGo: ms }
    } else if (movesFreely(pointer, next)) since ??= Math.max(ms, camera.still)
  }
  over(end)
  return { rests, letGo: other <= left ? other : null }
}

/** The cards of each take, worked out once: a film asks at each of its pictures. */
const found = new WeakMap<Take, ReadonlyArray<At<Rest>>>()

/** Every card that stood in a take, in the order of its time. */
function restsOf(take: Take): ReadonlyArray<At<Rest>> {
  const known = found.get(take)
  if (known) return known
  const track = take.hover ?? []
  const rests: Array<At<Rest>> = []
  let gone: { item: WhatIsItem; ms: number } | null = null
  for (let from = 0; from < track.length; ) {
    const item = pointedAt(track[from].is)
    let to = from + 1
    while (to < track.length && sameItem(item, pointedAt(track[to].is))) to++
    const came = track[from].ms
    // An item that was let go of and lost for a moment under a hand that did not move is let go of still.
    const still = gone !== null && sameItem(item, gone.item) && movedBy(take, came) <= gone.ms
    if (item && !still) {
      const stay = stayOn(take, item, came, track[to]?.ms ?? Number.POSITIVE_INFINITY)
      rests.push(...stay.rests)
      gone = stay.letGo === null ? null : { item, ms: stay.letGo }
    }
    from = to
  }
  found.set(take, rests)
  return rests
}

/** What the card of an item says of it in this drawing; null where the drawing has no such item, and for one that has no card in Basic, of which every take is. */
function wordsOf(doc: ArchDocument, item: WhatIsItem): Pick<FilmCard, 'name' | 'kind'> | null {
  if (!saysSomething({ factory: false, ...drawingFacts(doc) }, item)) return null
  if ('node' in item) {
    const shape = shapeIn(doc.nodes, item.node)
    return shape ? { name: headOf(shape).name, kind: headOf(shape).kind } : null
  }
  const connector = connectorIn(doc.edges, item.connector)
  const name = connector ? connectorName(doc, connector) : ''
  return name === '' ? null : { name, kind: '' }
}

/**
 * The drawing with no other shape and connector than what the card of an item asks for: the shape, or the
 * connector and the two shapes it joins. A film asks for the card at each of its pictures, and the drawing as a
 * phase has it is worked out shape by shape.
 */
function aroundItem(doc: ArchDocument, item: WhatIsItem): ArchDocument {
  const only = <T>(items: Record<ID, T>, ids: readonly ID[]): Record<ID, T> => Object.fromEntries(ids.filter((id) => Object.hasOwn(items, id)).map((id) => [id, items[id]]))
  const edges = 'connector' in item ? only(doc.edges, [item.connector]) : {}
  const ends = Object.values(edges).flatMap(({ source, target }) => [source.nodeId, target.nodeId])
  return { ...doc, nodes: only(doc.nodes, 'node' in item ? [item.node] : ends), edges }
}

/** How the card of an item stood that was gone at `gone`: as the last note of a card of it by then says. */
function howItStood(take: Take, item: WhatIsItem, gone: number): CardStands {
  const [kind, id] = 'node' in item ? ['shape', item.node] : ['connector', item.connector]
  const track = take.card ?? []
  for (let at = countAt(track, gone) - 1; at >= 0; at--) {
    const { is } = track[at]
    if (is && is.kind === kind && is.id === id) return is.stands
  }
  return 'corner'
}

/** The card that stands `ms` after the press on Record, in the words of the drawing of that moment as the phase that holds the stage draws it; null where none stands. */
export function cardAt(take: Take, ms: number): FilmCard | null {
  const rests = restsOf(take)
  const last = countAt(rests, ms) - 1
  if (last < 0 || ms >= rests[last].is.gone) return null
  const { ms: came, is: rest } = rests[last]
  const { state, look } = stateAt(take, ms)
  const words = wordsOf(withShapesAsOf(aroundItem(state, rest.item), look.rest?.phaseHolds?.phase ?? null), rest.item)
  return words && { ...words, item: rest.item, at: rest.at, came, stands: howItStood(take, rest.item, rest.gone) }
}

/** The first card of a take, as it came; null for a take in which none stood. */
export function someCard(take: Take): FilmCard | null {
  for (const { ms } of restsOf(take)) {
    const card = cardAt(take, ms)
    if (card) return card
  }
  return null
}

/** The colours of the card in the dark theme (../styles/tokens.css), in which the panel of a label is drawn too. */
export const CARD_COLOURS = { paper: '#162946', edge: '#9bacca', ink: '#e8eefb', muted: '#9bacca' } as const

/**
 * The lengths of the card, in pixels of the screen, as its sheet has them (../ui/whatIs/whatIs.css): the letters of
 * the name and of the kind, the height of a line in parts of its letters, what lies between the two, the room
 * round them, the corner, and the widest that it is.
 */
export const CARD_SIZES = { name: 13, kind: 12, line: 1.35, gap: 2.4, padX: 10.2, padTop: 6.6, padBottom: 7.8, corner: 6, widest: 324 } as const

/** A name takes this many lines at the most; a longer one ends in three dots. */
const NAME_LINES = 3
/** No more of a name than this is measured: more than its lines hold. */
const NAME_LETTERS = 400

/** How far from the tip of the pointer the card stands, each way: past the drawn arrow. */
const CLEAR_OF_ARROW = POINTER_MARK.arrow + 2 * POINTER_MARK.edge

/** The room of the drawn arrow with its tip at a place, in pixels of the screen. */
const arrowBox = (x: number, y: number): Box => ({ left: x - POINTER_MARK.edge, top: y - POINTER_MARK.edge, width: CLEAR_OF_ARROW, height: CLEAR_OF_ARROW })

/** The room of the drawn arrow from its tip, for a card that keeps off it. */
export const ARROW_ROOM: Box = arrowBox(0, 0)

/** How the film holds the stage, as `stageInFilm` of ./recording.ts says it. */
export interface StageHeld {
  readonly scale: number
  readonly left: number
  readonly top: number
}

/**
 * Draws the cards of one film, picture by picture. A card stands beside the place where the pointer rested as it
 * came, by the rule of the card that stands beside its shape (`cardPlace`), whole on the stage, off the arrow of
 * the pointer and off the label. It keeps its place while it stands, and takes another only where the arrow or
 * the label comes onto it. Where no place is free of both it is not drawn.
 */
export function cardDrawer(stage: PixelSize, held: StageHeld): (pen: LabelPen, card: FilmCard | null, pointer: Pick<PointerPlace, 'x' | 'y'> | null, label: Box | null) => void {
  let stood: { came: number; corner: Corner } | null = null
  const room: Box = { left: 0, top: 0, width: stage.width, height: stage.height }
  // So narrow that one side of the pointer has room for it, wherever the pointer is.
  const widest = Math.floor(Math.min(CARD_SIZES.widest, stage.width / 2 - CLEAR_OF_ARROW - FROM_EDGE))
  const onScreen = (box: Box): Box => ({ left: (box.left - held.left) / held.scale, top: (box.top - held.top) / held.scale, width: box.width / held.scale, height: box.height / held.scale })
  return (pen, card, pointer, label) => {
    if (!card) return
    const film = (length: number): number => length * held.scale
    const lines = (words: string, font: string, most: number): { font: string; words: string[]; wide: number } => {
      pen.font = font
      const cut = captionLines(words.slice(0, NAME_LETTERS), film(widest - 2 * CARD_SIZES.padX), (text) => pen.measureText(text).width, most)
      return { font, words: cut, wide: Math.max(0, ...cut.map((line) => pen.measureText(line).width)) / held.scale }
    }
    const name = lines(card.name, plateFont(600, film(CARD_SIZES.name)), NAME_LINES)
    const kind = lines(card.kind, plateFont(500, film(CARD_SIZES.kind)), 1)
    if (name.words.length === 0) return
    const [nameLine, kindLine] = [CARD_SIZES.name * CARD_SIZES.line, CARD_SIZES.kind * CARD_SIZES.line]
    const size = {
      width: Math.ceil(Math.max(name.wide, kind.wide) + 2 * CARD_SIZES.padX),
      height: CARD_SIZES.padTop + name.words.length * nameLine + (kind.words.length > 0 ? CARD_SIZES.gap + kindLine : 0) + CARD_SIZES.padBottom,
    }

    const tip = (place: Pick<PointerPlace, 'x' | 'y'>): Box => ({ left: place.x * stage.width, top: place.y * stage.height, width: 0, height: 0 })
    const now = tip(pointer ?? card.at)
    const keepOff = [arrowBox(now.left, now.top), ...(label ? [onScreen(label)] : [])]
    // Beside the pointer; where the label leaves no room there, past the pointer and the label together.
    const beside = (at: Box): Corner => cardPlace([{ at, tries: besidePointer(CLEAR_OF_ARROW) }, { at: around(arrowBox(at.left, at.top), keepOff), tries: AT_SHAPE }], size, room, [keepOff])
    const free = (corner: Corner): boolean => corner.freeUpTo === undefined && !keepOff.some((box) => boxesOverlap({ ...corner, ...size }, box))
    const chosen = [...(stood?.came === card.came ? [stood.corner] : []), beside(tip(card.at)), beside(now)].find(free)
    if (!chosen) return
    stood = { came: card.came, corner: chosen }

    const [left, top] = [held.left + film(chosen.left), held.top + film(chosen.top)]
    pen.beginPath()
    pen.roundRect(left, top, film(size.width), film(size.height), film(CARD_SIZES.corner))
    pen.fillStyle = CARD_COLOURS.paper
    pen.fill()
    pen.strokeStyle = CARD_COLOURS.edge
    pen.lineWidth = Math.max(1, film(1))
    pen.stroke()
    pen.textAlign = 'left'
    pen.textBaseline = 'middle'
    const write = (words: string, font: string, colour: string, middle: number): void => {
      pen.font = font
      pen.fillStyle = colour
      pen.fillText(words, left + film(CARD_SIZES.padX), top + film(middle))
    }
    name.words.forEach((line, at) => write(line, name.font, CARD_COLOURS.ink, CARD_SIZES.padTop + (at + 0.5) * nameLine))
    for (const line of kind.words) write(line, kind.font, CARD_COLOURS.muted, CARD_SIZES.padTop + name.words.length * nameLine + CARD_SIZES.gap + kindLine / 2)
  }
}
