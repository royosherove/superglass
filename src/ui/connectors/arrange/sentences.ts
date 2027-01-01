import { barsLeftSaid } from '../../../api/layout'
import type { BarsLeft } from '../../../api/layout'
import { crossingsNow, wayWord } from '../../../api/layoutShapes'
import { capital } from '../../../factory/story/captions'

/**
 * What "Tidy the connectors" and "Arrange the shapes" say. A person reads "shape", "connector", "layer",
 * "bend point", "tidy" and "arrange" here, and nothing of how it is done.
 *
 * Each press says two things: first, short, what was done and the way back (a toast stays about three
 * seconds, and this one must be read); then what is so afterwards, in two short sentences at the most, and
 * nothing where nothing of it is.
 */

export const TIDY_TITLE = 'Tidy the connectors'
/** As long as a row of the palette has room for, after the title. */
export const TIDY_HINT = 'Routed anew. An end may get a side: “Attach ends automatically” frees it.'
export const TIDY_UNAVAILABLE = 'There is no connector here to tidy'
export const TIDY_ALREADY = 'These connectors are tidy already.'
/** The same where some of the connectors were asked for: a tidy of a selection looks at no other. */
export const TIDY_ALREADY_SELECTED = 'These connectors are tidy already. Only those of the selection were looked at.'
/** Where every connector asked for goes from a shape to itself: a tidy has no side to choose for a loop. */
export const TIDY_LOOPS_STAY = 'A connector from a shape to itself stays as it is. Only connectors between two shapes are tidied.'

export const ARRANGE_RIGHT_TITLE = 'Arrange the shapes left to right'
export const ARRANGE_DOWN_TITLE = 'Arrange the shapes top to bottom'
export const ARRANGE_HINT = 'Every shape moves, or the selected ones with their lines.'
export const ARRANGE_NEEDS_TWO = 'Select two shapes or more, or nothing to arrange everything'
export const ARRANGE_NO_SHAPES = 'The diagram has no shapes yet'
export const ARRANGE_NONE_FREE = 'Every shape is hidden, locked or dimmed'
export const ARRANGE_SELECTION_LOCKED = 'The selected shapes are locked, or on a hidden or locked layer'
export const ARRANGE_ALREADY = 'These shapes are arranged already.'
/** Where the zones stand deeper inside one another than an arrangement carries: nothing moved, and two ways out. */
export const ARRANGE_ZONES_TOO_DEEP = 'These zones stand too deep inside one another to arrange. Take some out of one another, or arrange a selection.'

export const ARRANGE_LAYER_RIGHT_TITLE = 'Arrange this layer left to right'
export const ARRANGE_LAYER_DOWN_TITLE = 'Arrange this layer top to bottom'
export const ARRANGE_LAYER_HINT = 'Only the shapes of this layer move. One undo step.'
export const ARRANGE_LAYER_NO_SHAPES = 'This layer has no shapes yet'
export const ARRANGE_LAYER_NONE_FREE = 'Every shape of this layer is hidden, locked or dimmed'

function count(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`
}

/** The command that ends a plan under way: the button beside the line that says so. */
export const STOP_TITLE = 'Stop'
/** The line while a plan is reckoned, and once a person stopped it: a plan writes nothing before it is whole. */
export const arrangingNow = (shapes: number): string => `Arranging ${count(shapes, 'shape', 'shapes')}…`
export const tidyingNow = (connectors: number): string => `Tidying ${count(connectors, 'connector', 'connectors')}…`
export const STOPPED = 'Stopped. Nothing was changed.'
/** Where the drawing was changed while a plan of it was reckoned: it is not written over what is new. */
export const ARRANGE_CHANGED = 'The drawing changed meanwhile, so nothing was arranged.'
export const TIDY_CHANGED = 'The drawing changed meanwhile, so nothing was tidied.'
/** Where another drawing came to the front meanwhile. */
export const ARRANGE_LEFT = 'Arranging stopped when you left the drawing.'
export const TIDY_LEFT = 'Tidying stopped when you left the drawing.'

/** "Ctrl+Z", or the plain word where the chord is not known. */
function undoWord(undo: string | undefined): string {
  return undo || 'Undo'
}

/** Where Undo stopped the plan: that press took nothing back. */
export const stoppedByUndo = (undo: string | undefined): string => `Stopped. ${undoWord(undo)} again takes back the last change.`

/** The first toast of a tidy: what was done, and the way back. */
export function tidiedToast(connectors: number, handMade: number, undo: string | undefined): string {
  const done = `Tidied ${count(connectors, 'connector', 'connectors')}.`
  if (handMade > 0) return `${done} ${undoWord(undo)} brings ${count(handMade, 'hand-made route', 'hand-made routes')} back.`
  return `${done} ${undoWord(undo)} puts ${connectors === 1 ? 'it' : 'them'} back.`
}

export interface TidyFacts {
  /** Hand-made routes that stayed because the app found no better way. */
  kept: number
  /** Crossings of the whole drawing after the press and before it. */
  crossings: number
  crossingsBefore: number
  /** Connectors of the set that run through a shape afterwards. */
  through: number
  /** Straight and curved connectors that only lost their bend points. */
  freedOnly: number
  /** Connectors that were asked for and cannot be reached. */
  left: number
}

/** A toast stays about three seconds: what is so afterwards is said in two short sentences at the most. */
const SAID_AT_MOST = 2

/**
 * The second toast of a tidy: what is so afterwards. Empty when nothing of it is. Where more than two things
 * are so, the two a person most needs: a connector through a shape first, then the crossings, the hand-made
 * routes that stayed, the straight and curved ones, and what was out of reach.
 */
export function tidiedFacts(facts: TidyFacts): string {
  const said: string[] = []
  if (facts.through > 0) said.push(`${count(facts.through, 'connector', 'connectors')} now ${facts.through === 1 ? 'runs' : 'run'} through a shape.`)
  if (facts.crossings !== facts.crossingsBefore) said.push(crossingsNow(facts.crossings, facts.crossingsBefore))
  if (facts.kept > 0) said.push(`${count(facts.kept, 'hand-made route', 'hand-made routes')} stayed.`)
  if (facts.freedOnly > 0) {
    said.push(facts.freedOnly === 1 ? '1 straight or curved one was only freed of its bend points.' : `${facts.freedOnly} straight or curved ones were only freed of their bend points.`)
  }
  if (facts.left > 0) said.push(leftConnectors(facts.left))
  return said.slice(0, SAID_AT_MOST).join(' ')
}

export function leftConnectors(left: number): string {
  return left === 1 ? '1 connector that is not on the stage was left as it was.' : `${left} connectors that are not on the stage were left as they were.`
}

/** The first toast of an arrangement. */
export function arrangedToast(shapes: number, layers: number, direction: 'right' | 'down', undo: string | undefined): string {
  const where = layers > 1 ? ` on ${layers} layers` : ''
  return `Arranged ${count(shapes, 'shape', 'shapes')}${where}, ${wayWord(direction)}. ${undoWord(undo)} puts everything back.`
}

/**
 * The first toast where "Show only" is on and nothing is selected: the shapes that are shown were arranged
 * among themselves, as a selection is, and nothing that is off the stage moved.
 */
export function arrangedShownToast(shapes: number, direction: 'right' | 'down', undo: string | undefined): string {
  return `Arranged the ${shapes} shapes that are shown, ${wayWord(direction)}. ${undoWord(undo)} puts everything back.`
}

/**
 * The first toast where one layer was arranged. It names the layer, which the flat view does not show; a layer
 * with no name is "this layer". `shownOnly`: "Show only" is on, and the shapes of the layer that are shown were
 * arranged among themselves.
 */
export function arrangedLayerToast(shapes: number, layer: string, direction: 'right' | 'down', undo: string | undefined, shownOnly = false): string {
  const what = shownOnly ? `the ${shapes} shapes shown` : count(shapes, 'shape', 'shapes')
  return `Arranged ${what} on ${layer || 'this layer'}, ${wayWord(direction)}. ${undoWord(undo)} puts everything back.`
}

export interface ArrangeFacts {
  /** Connectors that had bend points and lost them with the old arrangement. */
  handMade: number
  /** Connectors that run through a shape afterwards and did not before the press, whoever's they are. */
  through: number
  /** Of those, the ones a person cannot see: they are not on the stage. */
  throughOffStage?: number
  /** One of them that a person can see: the names of its two ends and of the shape, and whether a tidy of every connector leads them all round. */
  ranInto?: { from: string; to: string; shape: string; tidies: boolean }
  /** Shapes that are locked or not on the stage, and stayed. */
  stayed: number
  /** Shapes that could have moved and stayed with their zone, which holds a shape that stays. */
  held?: number
  /** The bars of Sankeys among the selected shapes: they stay where their Sankeys lay them. */
  bars?: BarsLeft
  /** The sentence of a shape that was set down close to one that stays (`closeBy`). */
  close?: string
  /** Crossings of the whole drawing after the press and before it, where they were counted. */
  crossings?: { now: number; before: number }
}

/** Connectors that run through a shape since the press: one is named, with what leads it round. Where a person cannot see them, it says so. */
function nowThrough(through: number, offStage: number, into: ArrangeFacts['ranInto']): string {
  if (through === 0) return ''
  if (into) {
    const more = through > 1 ? `, and ${through - 1} more ${through === 2 ? 'runs' : 'run'} through a shape` : ''
    const wayOut = into.tidies ? ` Tidy with nothing selected to lead ${through === 1 ? 'it' : 'them'} round.` : through === 1 ? ' Move the shape clear of it.' : ''
    return `${capital(into.from)} to ${into.to} now runs through ${into.shape}${more}.${wayOut}`
  }
  const run = through === 1 ? 'runs' : 'run'
  if (offStage >= through) return `${count(through, 'connector that is not on the stage', 'connectors that are not on the stage')} now ${run} through a shape.`
  const all = `${count(through, 'connector', 'connectors')} now ${run} through a shape`
  return offStage > 0 ? `${all}, ${offStage} of them not on the stage.` : `${all}.`
}

/**
 * What stayed. A zone is carried with all that is in it or not at all: where shapes stayed only because their
 * zone holds one that is locked or not on the stage, they are counted with it and the sentence says why.
 */
function stayedWhere(stayed: number, held: number): string {
  if (held > 0) return `${stayed + held} shapes stayed where they were: ${stayed} ${stayed === 1 ? 'is' : 'are'} locked or not on the stage, and a zone stays whole.`
  if (stayed === 0) return ''
  return stayed === 1 ? '1 shape that is locked or not on the stage stayed where it was.' : `${stayed} shapes that are locked or not on the stage stayed where they were.`
}

/**
 * The second toast of an arrangement. Empty when nothing of it is. Two things at the most: where more are so, the
 * hand-made routes give way first (the first toast has named the way back), then what stayed, then the bars of a Sankey, then
 * the crossings, which are said where there are more of them than before.
 */
export function arrangedFacts(facts: ArrangeFacts): string {
  const handMade = facts.handMade > 0 ? `${count(facts.handMade, 'hand-made route', 'hand-made routes')} went with the old arrangement.` : ''
  const through = nowThrough(facts.through, facts.throughOffStage ?? 0, facts.ranInto)
  const stayed = stayedWhere(facts.stayed, facts.held ?? 0)
  const { now, before } = facts.crossings ?? { now: 0, before: 0 }
  const crossed = now > before ? crossingsNow(now, before) : ''
  const bars = facts.bars ? capital(barsLeftSaid(facts.bars)) : ''
  const byNeed = [facts.close ?? '', through, crossed, bars, stayed, handMade].filter(Boolean).slice(0, SAID_AT_MOST)
  return [facts.close ?? '', handMade, through, crossed, bars, stayed].filter((one) => byNeed.includes(one)).join(' ')
}

/** What holds the shapes that stand in the way: a lock (their own or their layer's), or something else. */
export type HeldBy = 'lock' | 'other'

/**
 * Shapes that stay stand where the arrangement of everything would put a moved shape. The way out it names is
 * one that works: a locked shape can be unlocked; one that is dimmed or lies under a solid sheet cannot, and
 * a selection is always arranged clear of the rest.
 */
export function inTheWay(staying: number, held: HeldBy = 'lock'): string {
  const stands = staying === 1 ? '1 shape that stays where it is stands in the way.' : `${staying} shapes that stay where they are stand in the way.`
  if (held === 'other') return `${stands} Arrange a selection instead.`
  return `${stands} ${staying === 1 ? 'Unlock it' : 'Unlock them'}, or arrange a selection.`
}

/**
 * The arrangement would set shapes outside the drawing, or fit a zone to a side longer than a zone may have:
 * nothing moved. How many, and one way out that works: where the shapes alone are wider than a drawing
 * (`large`), smaller shapes; else shapes nearer the middle. Where both are so, the shapes are said.
 */
export function pastTheDrawing(shapes: number, zones: number, large: boolean): string {
  if (shapes === 0) return `Arranging would make ${count(zones, 'zone', 'zones')} too large. Nothing moved. Make the shapes in ${zones === 1 ? 'it' : 'them'} smaller, or take some out.`
  const wayOut = large ? 'Make the largest shapes smaller.' : 'Move far shapes nearer the middle of the drawing.'
  return `Arranging would put ${count(shapes, 'shape', 'shapes')} outside the drawing. Nothing moved. ${wayOut}`
}

/**
 * A selection has no place to be arranged in, or the search for one ended at its bound of work: the sentences of
 * the placing itself, which an agent reads too. (A selection of every shape that can move is arranged as
 * everything is, each zone carried with what is in it; it comes here only where a shape that stays stands in the
 * way of that, and the shapes are then arranged as a selection after all.)
 */
export { closeBy, noRoom, tooLong } from '../../../api/layoutShapes'
