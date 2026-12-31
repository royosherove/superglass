import { saidAlone, saidName } from '../drop/words'
import type { Changed, Which } from './whatChanged'
import type { Stands } from './flagRules'

/**
 * Every word a person reads about a flag: on the chip at the top of the stage, in the two commands, in the
 * message for what was removed, in what "Go to the next flag" says of a change that has no place on the
 * stage, and on the tab of a diagram that is not in front. Pure.
 */

export const CLEAR_TITLE = 'Clear flags'
export const CLEAR_HINT = 'Take the red flags off everything others changed'
export const NEXT_TITLE = 'Go to the next flag'
export const NEXT_HINT = 'Go to the next thing somebody else changed: its flag goes as you get there'
export const FLAG_KEYWORDS = 'flag flags changed changes'
/** The count's own button says what a press does, beside the count. */
export const NEXT_SHORT = 'Go to next'
/** Why the two commands rest. */
export const NOTHING_FLAGGED = 'Nothing is flagged'
/** What the chip is to a screen reader. */
export const CHIP_LABEL = 'Changes by others'
/** The small flag on a step's row, under a resting pointer and to a screen reader. */
export const STEP_CHANGED = 'Changed by somebody else'

/**
 * Who made a change, as the end of "Removed …", of "… was renamed …" and of "Updated …" (what a newer version of the
 * open diagram says: src/remote/sync.ts), by the name the server gives it. Null where nobody is named: a newer
 * version found after a save was turned down or a connection came back, or what changed while the diagram's tab was
 * behind. "live": a copy in the drawing that follows its original (server/copiesFollow.ts).
 */
export function whoSaid(by: string | null): string {
  if (by === null) return 'by somebody else'
  if (by.startsWith('browser')) return 'in another tab'
  if (by === 'file') return 'on disk'
  if (by === 'cli') return 'from the command line'
  if (by === 'live') return 'with the original of a copy'
  return 'by an agent'
}

function plural(count: number, one: string): string {
  return `${count} ${one}${count === 1 ? '' : 's'}`
}

/** The chip's count: "1 change", "3 changes", and how many of them the stage cannot show: "3 changes, 1 not on the stage". */
export function countSaid(count: number, away: number): string {
  return away > 0 ? `${plural(count, 'change')}, ${away} not on the stage` : plural(count, 'change')
}

/** The tab of a diagram that is not in front, under a resting pointer and to a screen reader: how many flags its diagram still has. */
export function tabSaid(count: number): string {
  return `${countSaid(count, 0)} by others ${count === 1 ? 'is' : 'are'} flagged in this diagram.`
}

/** The count's own button, to a screen reader and under a resting pointer: what a press does. */
export function nextLabel(count: number, away: number): string {
  return `${countSaid(count, away)}. ${NEXT_TITLE}`
}

/** The button "Clear flags" to a screen reader: "Clear flags, 3". */
export function clearLabel(count: number): string {
  return `${CLEAR_TITLE}, ${count}`
}

/** Said after "Clear flags". */
export function clearedSaid(count: number): string {
  return `Cleared ${plural(count, 'flag')}`
}

/** How many items a message names before it counts the rest. */
const NAMED = 2

/**
 * What was removed, once for a run of changes, each item as `itemSaid` says it: "Removed by an agent: “CI”." /
 * "Removed by an agent: “CI”, “Merged” and 2 more." Where the message names two, each is said as a name among
 * others, by its shorter cut, so that the message keeps its end.
 */
export function removedSaid(removed: readonly Changed[], by: string | null): string {
  const rest = removed.length - NAMED
  const names = removed.slice(0, NAMED).map((changed) => itemSaid(changed, removed.length > 1))
  return `Removed ${whoSaid(by)}: ${names.join(', ')}${rest > 0 ? ` and ${rest} more` : ''}.`
}

/** What a sentence says in the place of a name that shows nothing: of a layer, a connector, a scenario or a story, and of a shape. */
const NO_NAME = 'with no name'
const SHAPE_WITH_NO_NAME = `a shape ${NO_NAME}`

/**
 * An item by its kind and its name, as it stands in a sentence and in the message that gathers what was removed:
 * a shape by its name alone, a loop by its two shapes, a layer of a diagram inside with the shape that holds it. Every name is a person's
 * or a file's own words, and is said as each sentence of the app says a name that came from elsewhere (`saidName`
 * of ../drop/words.ts: between curly marks, on one line, cut, a curly mark of its own made the single one, no
 * mark that turns the direction of the words), so that the sentence reads as one and keeps its end. A decision's
 * title and a scenario's or a story's name, of which nothing follows but what happened, are said by more of them
 * (`saidAlone`), unless the sentence names other items too (`among`). A decision whose title shows nothing is
 * said by its tag.
 */
function itemSaid(changed: Changed, among = false): string {
  const alone = among ? saidName : saidAlone
  switch (changed.kind) {
    case 'shape':
      return saidName(changed.name, SHAPE_WITH_NO_NAME)
    case 'connector':
      return `the ${changed.band ? 'band' : 'connector'} ${saidName(changed.name, NO_NAME)}`
    case 'loop': {
      const [home, end] = changed.ends ?? ['', '']
      return `the loop from ${saidName(home, SHAPE_WITH_NO_NAME)} to ${saidName(end, SHAPE_WITH_NO_NAME)}`
    }
    case 'layer':
      return `the layer ${saidName(changed.name, NO_NAME)}${changed.inside === undefined ? '' : ` inside ${saidName(changed.inside, SHAPE_WITH_NO_NAME)}`}`
    case 'scenario':
      return `the scenario ${alone(changed.name, NO_NAME)}`
    case 'whatIf':
      return `the what-if ${saidName(changed.name, NO_NAME)} of ${saidName(changed.scenario?.name ?? '', `a scenario ${NO_NAME}`)}`
    case 'step':
      return `step ${changed.place ?? ''} of the story ${alone(changed.scenario?.name ?? '', NO_NAME)}`
    case 'decision': {
      const title = alone(changed.name, '')
      return `the decision ${changed.tag ?? ''}${title && ` ${title}`}`
    }
    case 'drawing':
      return 'the drawing'
  }
}

const VERBS: Record<Which, string> = {
  moved: 'was moved',
  resized: 'was resized',
  renamed: 'was renamed',
  restyled: 'was restyled',
  layer: 'was moved to another layer',
  run: 'was given other run properties',
  route: 'was rerouted',
  amount: 'was given another amount',
  look: 'is shown another way',
  other: 'was changed',
}

/** What was done to an item that is still there: one thing by its word, several things as "was changed". */
function verbOf(changed: Changed): string {
  if (changed.how === 'added') return 'was added'
  if (changed.eye) return `was ${changed.eye}`
  if (changed.kind === 'drawing' && changed.which.length === 1 && changed.which[0] === 'other') return 'has other settings, set'
  return changed.which.length === 1 ? VERBS[changed.which[0]] : VERBS.other
}

/** Why "Go to the next flag" cannot go to a shape, a connector or a loop that is still in the drawing. */
const NOT_SHOWN: Partial<Record<Stands, string>> = {
  hidden: ' It is on a hidden layer.',
  inside: ' It is in a diagram inside a shape that is not open.',
  elsewhere: ' It is in another diagram of this drawing.',
}

const capital = (sentence: string): string => sentence.charAt(0).toUpperCase() + sentence.slice(1)

/**
 * One change in one sentence, for the change "Go to the next flag" cannot go to: "Removed by an agent: “CI”." /
 * "Step 3 of the story “Ticket to merge” was added by an agent." / "The layer “Agents” was hidden by an agent." /
 * "“Queue” was renamed by an agent. It is on a hidden layer." `short`: more words follow the sentence in its
 * message (why the shape that a decision is about was not selected), so its name is said as a name among
 * others, by the shorter cut.
 */
export function changeSaid(changed: Changed, by: string | null, stands: Stands, short = false): string {
  if (changed.how === 'removed') return removedSaid([changed], by)
  return `${capital(itemSaid(changed, short))} ${verbOf(changed)} ${whoSaid(by)}.${NOT_SHOWN[stands] ?? ''}`
}
