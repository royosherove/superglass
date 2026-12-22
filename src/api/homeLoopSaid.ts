import { HOME_LOOP_COLORS, HOME_LOOP_TRIPS, HOME_LOOP_WIDE, hiddenHomeLoopTrip, homeLoopLabel, homeLoopWide } from '../model/homeLoop'
import type { HomeLoopParts } from '../flags/whatChanged'
import type { HomeLoopTrip, LostMember, NoHomeLoop, NoMember } from '../model/homeLoop'
import type { HomeLoop, ID } from '../model/types'
import { LIMITS } from '../model/validate'
import { quoted, quotedWhole } from './labelSaid'

/**
 * What the API says of a loop, the thing that runs from one shape out to another and back, past the shapes of its
 * two trips: the answers of the three operations, why one lays no loop, its line in the outline, its findings in
 * the check and its lines in the list of what changed. Every door (the API, the command line, the MCP tool) hands
 * these sentences on, so each is worded once, here.
 */

/** The two shapes of a loop as a sentence names them. */
export interface LoopShapesSaid {
  home: string
  end: string
  /** Whether "connect" joins the home to itself: of a zone it does not, so the sentence does not advise it. */
  selfConnects: boolean
}

const OUT_AND_BACK = 'a loop goes from one shape out to another and back'

const counted = (limit: number): string => limit.toLocaleString('en-US')

const { loops: IN_A_DIAGRAM, loopsInAll: IN_A_DOCUMENT, loopMembers: MOST_PASSED } = LIMITS

/** A diagram or a document holds as many loops as a file keeps: said of one loop more, and of a batch that would leave more. */
export const NO_MORE_LOOPS_FIT = `no more loops fit: a diagram keeps ${counted(IN_A_DIAGRAM)} and a document ${counted(IN_A_DOCUMENT)}.`

/**
 * Why an operation lays no loop: the reason of the model (`whyNoHomeLoop`) as the one sentence of every door.
 * Null is a loop that the model made none of without naming a rule: what it was given as a colour is none.
 */
export function homeLoopRefused(no: NoHomeLoop | { why: 'full' } | null, { home, end, selfConnects }: LoopShapesSaid): string {
  if (no === null) return `"color" must be a colour like "${HOME_LOOP_COLORS[0]}".`
  switch (no.why) {
    case 'noHome':
      return '"home" is not a shape of this diagram.'
    case 'noEnd':
      return '"end" is not a shape of this diagram.'
    case 'same':
      return selfConnects ? `${OUT_AND_BACK}. To connect ${home} to itself, use "connect" with "from" and "to" the same.` : `${OUT_AND_BACK}: "home" and "end" are both ${home}.`
    case 'taken':
      return `there is already a loop from ${home} to ${end} (${no.by}).`
    case 'full':
      return NO_MORE_LOOPS_FIT
  }
}

/** Why a shape cannot stand at a place of `out` or `back`: a reason of the model, or the operation names that shape at an earlier place (`first`). */
export type NoPassed = NoMember | { why: 'twice'; first: string }

/** What a refusal says beside a place of `out` or `back` ("out[1]"): the shape there with its id, and how many shapes each list names. */
export interface PassedSaid {
  place: string
  shape: string
  named: Record<HomeLoopTrip, number>
}

const PASSED_ONCE = 'a loop passes a shape once'

/** The two lists name more shapes than a loop passes: said by their count, before one of them is looked up. */
export function tooManyPassed(named: Record<HomeLoopTrip, number>): string {
  const both = counted(named.out + named.back)
  const lists = named.out > 0 && named.back > 0 ? `"out" and "back" name ${both}` : `"${named.out > 0 ? 'out' : 'back'}" names ${both}`
  return `a loop passes ${MOST_PASSED} shapes at the most beside its two ends: ${lists}.`
}

/** Why a shape cannot be one that a loop passes: the reason of the model (`whyNoMember`), or a shape named twice, as the one sentence of every door. */
export function homeLoopPassRefused(no: NoPassed, { place, shape, named }: PassedSaid): string {
  const is = `"${place}" is ${shape}`
  switch (no.why) {
    case 'noShape':
      return `"${place}" is not a shape of this diagram.`
    case 'zone':
      return `${is}, a zone: a loop passes no zone.`
    case 'isHome':
      return `${is}, where this loop begins: ${PASSED_ONCE}.`
    case 'isEnd':
      return `${is}, where this loop ends: ${PASSED_ONCE}.`
    case 'twice':
      return `${is}, which "${no.first}" names already: ${PASSED_ONCE}.`
    case 'full':
      return tooManyPassed(named)
  }
}

/**
 * A batch took a shape out of the shapes that a loop passes, and the loop stays: `loop` is the loop as a list
 * names it (`homeLoopListed`), `shape` the shape as a sentence names it, `why` the reason of the model.
 */
export function homeLoopPassesNoMore(loop: string, shape: string, why: LostMember): string {
  const no = `Loop ${loop} no longer passes ${shape}`
  switch (why) {
    case 'noShape':
      return `${no}: the shape is no longer in its diagram.`
    case 'zone':
      return `${no}: the shape is a zone now, and a loop passes no zone.`
    case 'isHome':
    case 'isEnd':
    case 'twice':
      return `${no}: ${PASSED_ONCE}.`
    case 'full':
      return `${no}: a loop passes ${MOST_PASSED} shapes at the most beside its two ends.`
  }
}

/** How many of the shapes that left loops in one batch are said one by one: an answer stays short. */
export const MOST_LEFT_SAID = 3

/** The one line that counts the shapes that left loops in a batch after those that were said one by one. */
export const moreLeftHomeLoops = (more: number): string => `${counted(more)} more ${more === 1 ? 'shape is' : 'shapes are'} no longer passed by a loop that stays.`

/** What was sent as `out` or `back` is no list: `written` is what was sent, as a sentence shows it. */
export const noPassedList = (trip: HomeLoopTrip, written: string): string => `"${trip}" must be a list of shape ids or labels, not ${written}.`

export const REVERSE_BESIDE_AN_END = '"reverse" cannot be said together with "home", "end", "out" or "back": it swaps home with end and out with back.'

export const NOTHING_TO_CHANGE = 'nothing to change: give "home", "end", "out", "back", "outLabel", "backLabel", "wide", "color", "hidden" or "reverse".'

/** What was sent as `wide` is no width of a loop: `written` is what was sent, as a sentence shows it. */
export const noLoopWide = (written: string): string => `"wide" must be a number above ${HOME_LOOP_WIDE.above} and at most ${HOME_LOOP_WIDE.most}, not ${written}.`

/** What `hidden` takes: a trip of the loop, or the word that shows both again. */
export const HIDDEN_WORDS = [...HOME_LOOP_TRIPS, 'none'] as const

/** What was sent as `hidden` is none of its three words: `written` is what was sent, as a sentence shows it. */
export const noHiddenTrip = (written: string): string => `"hidden" must be "out", "back" or "none", not ${written}.`

/** A new home or end (`field`) is a shape that the loop would still pass, on a trip whose list the operation did not send. */
export const stillPassed = (field: 'home' | 'end', shape: string, trip: HomeLoopTrip): string =>
  `"${field}" is ${shape}, which this loop passes on the trip ${trip}: send "${trip}" without it in the same operation, or name another shape.`

/** What names no loop at all: `written` is what was sent in `field`, as a sentence shows it. */
export const noHomeLoopRef = (field: string, written: string): string => `"${field}" must be the id of a loop or { "home": …, "end": … }, not ${written}.`

/** A loop in a list of the loops that are there. */
export const homeLoopListed = (id: ID, home: string, end: string): string => `${id} (${home} to ${end})`

/** How many loops a refusal lists of the loops that are there, before it counts the rest. */
export const MOST_LOOPS_LISTED = 8

/** What the action that selects answers where `loops` holds more than one loop, or shapes or connectors stand beside it. */
export const LOOPS_TAKES_ONE = '"loops" takes one loop, and no shapes or connectors beside it.'

/** What the action that selects answers where `loops` is no list of ids; `written` is what was sent, as a sentence shows it. */
export const noLoopsList = (written: string): string => `"loops" must be a list with the id of one loop, not ${written}.`

/** How a refusal begins where a click of the person would pick nothing either. */
const NO_CLICK_EITHER = 'The loop was not picked: the person could not click it on this page either.'

/**
 * Why a page did not pick the loop that the action that selects names. Nothing is picked then, and what was
 * selected stays: `gone` where the diagram on its stage has no loop of this id (`id` as a sentence says one),
 * `aside` where a shape of the loop is on a layer that the page has put away (`why` names it), `heldBack` while
 * other things stand out on the page, `otherTool` while the person holds a tool that does not select.
 */
export const LOOP_NOT_PICKED = {
  gone: (id: string): string => `This page has no loop ${id} on its stage.`,
  presenting: 'The person is presenting: no loop is picked on a page that presents.',
  aside: (why: string): string => `The loop was not picked: ${why}.`,
  heldBack: `${NO_CLICK_EITHER} Other things stand out there for now, and every loop is held back with the rest.`,
  otherTool: `${NO_CLICK_EITHER} They hold a tool that does not select: a click picks a loop only with the tool that selects.`,
  outOfReach: `${NO_CLICK_EITHER} One of its two shapes is not shown, or one of their layers is hidden or out of focus, or both layers are locked.`,
} as const

/** The loop that is picked, in the line of what is selected: `said` is the loop as a list says one, or its id alone where the diagram no longer holds it. */
export const homeLoopPicked = (said: string): string => `loop ${said}`

/** No loop has this id in the diagram (`where`); `there` lists the loops that it has, or is empty. */
export const noHomeLoopCalled = (written: string, where: string, there: string): string =>
  `there is no loop ${written} in ${where}. ${there === '' ? 'There are no loops there yet.' : `Loops there: ${there}.`}`

/** No loop runs from this home to this end; `back` is the loop that runs the other way, where there is one. */
export const noHomeLoopBetween = (home: string, end: string, back: ID | undefined): string =>
  `there is no loop from ${home} to ${end}.${back === undefined ? '' : ` There is one the other way round (${back}): swap "home" and "end", or use its id.`}`

/** A loop as a finding of the check names it: its id and its two shapes, each as the check names a shape. */
export interface LoopFound {
  id: ID
  home: string
  end: string
}

const found = ({ id, home, end }: LoopFound): string => `${id} from ${home} to ${end}`

/** The finding of a loop that lies over another loop (`by`) at the shape that the two share (`at`, as the check names a shape). */
export const homeLoopCrowded = (loop: LoopFound, by: LoopFound, at: string): string =>
  `Loop ${found(loop)} has no room at ${at}: it overlaps loop ${found(by)}. Move one of their shapes so that the two leave ${at} further apart.`

/** The finding of a loop of which nothing can be drawn. */
export const homeLoopUnseen = (loop: LoopFound): string => `Loop ${found(loop)} cannot be seen: its two shapes lie on each other. Move one of them.`

/** How a sentence names a shape of a loop. */
export type ShapeSaid = (shape: ID) => string

/**
 * The trip of a loop after its home, as an answer and the outline both word it: the shapes that it passes on the
 * trip out, its end, and those that it passes on the trip back. A trip that passes no shape adds no word.
 */
export function homeLoopTrip(loop: Pick<HomeLoop, 'end' | 'out' | 'back'>, name: ShapeSaid): string {
  const by = (passed: readonly ID[] = []): string[] => (passed.length > 0 ? [`by ${passed.map(name).join(', ')}`] : [])
  return [...by(loop.out), `to ${name(loop.end)} and back`, ...by(loop.back)].join(' ')
}

/** The trip of a loop that is not drawn, as an answer and the outline both word it. None where it shows both. */
function hiddenSaid(loop: HomeLoop): string | undefined {
  const trip = hiddenHomeLoopTrip(loop)
  return trip && `the trip ${trip} hidden`
}

/** How a text of a drawing is said back: in quotation marks that it cannot close (`quoted`, or `quotedWhole` where it is said whole). */
type TextSaid = (text: string) => string

/** What a loop says on a trip, as an answer and the outline both word it; none where it says nothing there. */
function labelSaid(loop: HomeLoop, trip: HomeLoopTrip, say: TextSaid): string | undefined {
  const label = homeLoopLabel(loop, trip)
  return label === undefined ? undefined : `text ${trip} ${say(label)}`
}

/** How wide a loop asks to be, as an answer and the outline both word it; none where it asks for no width. */
function wideSaid(loop: HomeLoop): string | undefined {
  const wide = homeLoopWide(loop)
  return wide === undefined ? undefined : `wide ${wide}`
}

/** What stands after a loop: the text of each trip that says one, then how wide it asks to be, then the trip that it hides; nothing where it has none of them. */
function afterLoop(loop: HomeLoop, say: TextSaid): string {
  return [...HOME_LOOP_TRIPS.map((trip) => labelSaid(loop, trip, say)), wideSaid(loop), hiddenSaid(loop)].flatMap((said) => (said === undefined ? [] : [`, ${said}`])).join('')
}

/** A colour as a line says it, of a loop and of a layer: `colour` is the colour as that line shows a value. */
export const colourSaid = (colour: string): string => `colour ${colour}`

/**
 * A loop as the outline lists it under its home, with its texts whole and the trip that it hides; `name` is how the
 * outline names a shape, `colour` the colour of the loop as the outline shows it, where it says one.
 */
export const homeLoopLine = (loop: HomeLoop, name: ShapeSaid, colour?: string): string =>
  `loop ${homeLoopTrip(loop, name)} (${loop.id})${colour === undefined ? '' : `, ${colourSaid(colour)}`}${afterLoop(loop, quotedWhole)}`

/** A loop from its home on, as an answer says it: its trip where it passes a shape between its two ends, else the two ends alone. */
function fromHome(loop: HomeLoop, name: ShapeSaid): string {
  const passes = (loop.out?.length ?? 0) + (loop.back?.length ?? 0) > 0
  return `from ${name(loop.home)} ${passes ? homeLoopTrip(loop, name) : `to ${name(loop.end)}`}`
}

export const homeLoopAdded = (loop: HomeLoop, name: ShapeSaid): string => `Added a loop ${fromHome(loop, name)} (${loop.id})${afterLoop(loop, quoted)}.`

/**
 * What stands after a change, part by part: the loop from its home on where the change named a shape, sent a list
 * or swapped (`name` says its shapes), the colour where it gave one, the text of each trip for which it sent one
 * (`texts`: the text that stands there, or that none does), how wide it asks to be where the change sent a width
 * (`wide`: the width that stands, or that it has the usual one again), and which trip is hidden where it said so
 * (`hidden`).
 */
function homeLoopNow(loop: HomeLoop, name: ShapeSaid | undefined, color: string | undefined, hidden: boolean, texts: readonly HomeLoopTrip[], wide: boolean): string[] {
  return [
    ...(name ? [`now ${fromHome(loop, name)}`] : []),
    ...(color === undefined ? [] : [colourSaid(color)]),
    ...texts.map((trip) => labelSaid(loop, trip, quoted) ?? `no text ${trip}`),
    ...(wide ? [wideSaid(loop) ?? 'the usual width'] : []),
    ...(hidden ? [hiddenSaid(loop) ?? 'both trips shown'] : []),
  ]
}

/** What an operation answers after a change: what stands now (`homeLoopNow`). */
export function homeLoopUpdated(loop: HomeLoop, name: ShapeSaid | undefined, color: string | undefined, hidden: boolean, texts: readonly HomeLoopTrip[] = [], wide = false): string {
  return `Updated the loop (${loop.id}): ${homeLoopNow(loop, name, color, hidden, texts, wide).join(', ')}.`
}

/** A loop that was added to a drawing or removed from it, as the list of what changed says it: with its trip. `name` is how the list names a shape. */
export const homeLoopListedChange = (how: 'added' | 'removed', loop: HomeLoop, name: ShapeSaid): string => `${how} loop ${loop.id} from ${name(loop.home)} ${homeLoopTrip(loop, name)}`

/**
 * A loop that stands in both versions of a drawing and differs, as the list of what changed says it: that it was
 * turned round, then what stands now of each part that differs, in the words of the answer of a change
 * (`homeLoopNow`), then that something else of it differs that has no word of its own. `loop` is the newer one.
 */
export function homeLoopChangedLine(loop: HomeLoop, parts: HomeLoopParts, name: ShapeSaid): string {
  const said = [
    ...(parts.turned ? ['turned round'] : []),
    ...homeLoopNow(loop, parts.turned || parts.trip ? name : undefined, parts.colour ? loop.color : undefined, parts.hidden, parts.texts, parts.wide),
    ...(parts.other ? ['other properties'] : []),
  ]
  return `changed loop ${loop.id}: ${said.join(', ')}`
}

/** More loops of one sort than the list of what changed says one by one. */
export const homeLoopsCounted = (how: 'added' | 'removed' | 'changed', count: number): string => `${how} ${count} loops`

/** What the answer of copyShapes says of the loops that came between the copies of their two shapes: how many, and their new ids as the operation lists ids. */
export const homeLoopsCopiedSaid = (count: number, ids: string): string => (count === 1 ? `1 loop came with them: the new loop is ${ids}.` : `${counted(count)} loops came with them: the new loops are ${ids}.`)

export const homeLoopRemoved = (id: ID, home: string, end: string): string => `Removed the loop from ${home} to ${end} (${id}).`
