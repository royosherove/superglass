import { isBadOutcome } from '../../model/factory'
import type { StationId } from '../../model/types'
import type { FactoryGraph, Link, Station } from '../engine'
import { formatCount, formatSpan, outcomeWords } from './format'
import { formatShare } from './names'
import { doerWords } from './setup'

/*
 * The sentences of the watch (src/ui/runWatch): what a run has at the shape it stands at, at a breakpoint's
 * stop. Only the sentences nobody said before are here; what Observe, Build and the breakpoints say already the
 * watch reads from them. THE FUTURE IS NEVER SAID: these word the drawing (what a shape is set up to do) and
 * what has happened by the stop, never how a visit will end.
 */

/** The quiet line over the rows of a stop, where they stand at the head of another card. */
export const AT_THIS_STOP = 'At this stop'

/** How the values of a stop are found, said until a person has seen them once: by a rest of the pointer `where`. */
const restHint = (where: string): string => `Rest the pointer on ${where} to see what the run has here.`

/** The hint of the status line while a run stands at a stop. */
export const WATCH_HINT = restHint('the red stop sign or on the shape')

/** Its short form, for the end of the stop's own message: what the eye needs there. */
export const WATCH_HINT_AT_STOP = restHint('the red stop sign')

/** Which visit of the piece of work to the shape this is: `lap` 1 the first. */
export function visitHere(lap: number): string {
  return lap > 1 ? `Visit ${formatCount(lap)} here: rework.` : 'First visit here.'
}

/**
 * Build's sentence of a shape with a diagram inside (`runSentence` of ../build), less its last sentence: "Work
 * goes inside: 'Inside an agent' runs in its place." What that last one says is not used is what the watch
 * leaves unsaid.
 */
export function insideWords(sentence: string): string {
  const last = sentence.lastIndexOf('. ')
  return last < 0 ? sentence : sentence.slice(0, last + 1)
}

/** What happens next at a shape that takes no time. */
export const NO_TIME_HERE = 'Takes no time here.'

/** What happens next at a shape that works on what arrives: who, and for how long as the drawing has it ("about" where the time varies). */
export function nextHere(station: Pick<Station, 'by' | 'takes' | 'varies'>): string {
  const doer = doerWords(station.by)
  return `${doer.charAt(0).toUpperCase()}${doer.slice(1)} works on it, ${station.varies > 0 ? 'about ' : ''}${formatSpan(station.takes)}.`
}

/**
 * The hand-offs work takes out of a shape when its visit ends with `outcome`: those that ask for it; else, for
 * an outcome that is not bad, those that ask for none. As the engine reads them (`mainWay` of ../engine/ways.ts,
 * whose reading is private: the second place of this rule).
 */
function waysFor(flows: readonly Link[], outcome: string): Link[] {
  const asked = flows.filter((link) => link.on === outcome)
  return asked.length > 0 || isBadOutcome(outcome) ? asked : flows.filter((link) => link.on === '')
}

/** Where hand-offs lead, each shape named once: "on to A", "on to A or B" where one of them is taken, "to A and B" where all are; '' for none. */
function leadsTo(ways: readonly Link[], sends: Station['sends'], nameOf: (id: StationId) => string): string {
  const names = [...new Set(ways.map((way) => nameOf(way.to)))]
  if (names.length === 0) return ''
  return sends === 'all' && names.length > 1 ? `to ${names.join(' and ')}` : `on to ${names.join(' or ')}`
}

/** The outcomes a shape names with a share above none, each with its share of them all, the likeliest first. */
function sharesOf(station: Pick<Station, 'outcomes'>): Array<{ outcome: string; share: number }> {
  const named = Object.entries(station.outcomes ?? {}).filter(([, share]) => Number.isFinite(share) && share > 0)
  const total = named.reduce((sum, [, share]) => sum + share, 0)
  return named.map(([outcome, share]) => ({ outcome, share: share / total })).sort((a, b) => b.share - a.share)
}

/**
 * How a visit to a shape can end and where the work goes then, as the drawing has it: one row for each way.
 * A shape with a diagram inside: where the work goes when it comes out ("Then on to LLM gateway."). No outcomes
 * named: "Always ends as done, then on to Deploy." Outcomes named: one row each, the likeliest first ("passed
 * 80%: on to Deploy.", "failed 20%: ends here."). No row where the work goes nowhere from here. `nameOf`: what
 * a shape is called.
 */
export function endsAs(station: Station, graph: FactoryGraph, nameOf: (id: StationId) => string): string[] {
  const flows = station.flows.map((id) => graph.links.get(id)).filter((link) => link !== undefined)
  if (station.inner !== undefined) {
    const out = leadsTo(flows, 'one', nameOf)
    return out === '' ? [] : [`Then ${out}.`]
  }
  const shares = sharesOf(station)
  if (shares.length === 0) {
    const on = leadsTo(waysFor(flows, ''), station.sends, nameOf)
    return on === '' ? [] : [`Always ends as ${outcomeWords('')}, then ${on}.`]
  }
  return shares.map(({ outcome, share }) => `${outcomeWords(outcome)} ${formatShare(share)}: ${leadsTo(waysFor(flows, outcome), station.sends, nameOf) || 'ends here'}.`)
}

/*
 * THE WATCH WINDOW (src/ui/runWatch/WatchWindow.tsx): the list of a stop in a window that stays, each row under
 * the quiet name of what it is about. The names, the window's own and its two commands' words are said here once.
 */

/** The four groups of the window's rows, in their order: what each is about. */
export const WATCH_GROUPS = {
  shape: 'The shape now',
  work: 'The piece of work that stopped here',
  next: 'What happens next here',
  run: 'The run so far',
} as const

/** The window's name, in its head and for a screen reader: the shape the run stands at. */
export function watchTitle(shape: string): string {
  return `Watch: ${shape}`
}

/** The grip's name in the window's head: what a pull at the head does (the kit says how after it). */
export const MOVE_WATCH = 'Move the watch window'

/**
 * The one control in the window's head beside its x, by what a press on it will do: the app's own verbs for a
 * fold (the shapes inside a shape, src/ui/factory/added/parts.tsx). Folded, the window is its name and the piece
 * of work; unfolded, every row is back.
 */
export const WATCH_FOLD = { fold: 'Fold the watch window', unfold: 'Unfold the watch window' } as const

/** The name, for a screen reader, of the box that holds what the window says: true of the whole window and of the folded one. */
export const WATCH_SAYS = 'What the watch window says'

/**
 * Whose the keys are while that box holds the keyboard, said in the status bar (the app's way to say the keys of
 * the thing the keyboard is on): the arrows are the window's and move no shape. ONE sentence that says no
 * "scroll": it is true where the rows scroll and where every row is in sight and no key scrolls anything.
 * It names no function key; its last words are the kit's own close for a window's keys.
 */
export const WATCH_KEYS = 'Arrow keys stay in the watch window and move no shape. Esc when done.'

/**
 * The same, on the window itself: one line of words on the window's own first line while its rows hold the
 * keyboard, where a person who looks at the window reads it (the status bar is far under it). "Here" is the
 * window; the close is the same.
 */
export const WATCH_KEYS_HERE = 'Arrow keys stay here. Esc when done.'

/** What the two commands share among their keywords: a person may look for "a debug window". Each has verbs of its own beside them. */
const WATCH_NOUNS = 'watch window values debug'

/**
 * The window's two commands, each with why it cannot run where the other can: the first
 * brings the window at a stop and at every later one, the second puts it away, as its x does, whose name it is.
 */
export const WATCH_WINDOW = {
  show: {
    title: 'Watch this stop',
    keywords: `inspect show open ${WATCH_NOUNS}`,
    cannot: { noStop: 'Pause a run at a breakpoint first', inSight: 'The watch window is in sight already', presenting: 'The watch window is not shown while presenting' },
  },
  away: { title: 'Put the watch window away', keywords: `hide close put away ${WATCH_NOUNS}`, cannot: 'The watch window is not in sight' },
} as const
