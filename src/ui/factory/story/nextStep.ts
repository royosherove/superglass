import { nameInMarksWhole } from '../../../api/labelSaid'
import type { WayOn } from '../../../factory/engine/types'
import { outcomeWords } from '../../../factory/words'
import type { ID, LinkRole, ScenarioStep, StepHop } from '../../../model/types'
import { ALSO_CHOOSE } from './storyWords'

/**
 * What a press on "Add a step" does now, the words on the button and the line under it: the one answer the
 * Story tab's block, the stage card, the storyboard's last cell, the command `story.addStep`, its reason and
 * the status bar's hint (./hint.ts) all read, so that the line can never promise what the press does not do.
 *
 * Pure: it is handed the engine's ways on, the steps told so far and what is selected, and reads no store
 * (./nextStepNow.ts does that). A step always goes after the last step, whatever step is on the stage.
 *
 * The answers, first that holds:
 *   1. Record is on: the press is the recorder's. A tour: nothing travels, the step is words alone.
 *   2. One thing is selected and a way of any kind leads to it (a call already made apart): that way.
 *   3. One way counts: that way, whatever is selected.
 *   4. Several count: nothing is added, the rows are the person's to choose from.
 *   5. None counts and the story has steps: a step of words alone.
 *   6. None counts and there is no step: nothing, and the reason.
 * A way COUNTS when it leads out of the shape the work is at and is no call the story has already made since
 * the work arrived there. So a press makes a call once, also while the called shape is still selected, and never
 * starts a second piece of work unless that work's row or shape is chosen.
 */

/** The one shape or connector that is selected. */
export interface Selected {
  node?: ID
  edge?: ID
  /** The diagram on the stage; null for the main one. */
  diagram: ID | null
  /** What a sentence calls it: the shape's name, or that of the shape the connector leads to. */
  name: string
}

export interface StepAsk {
  recording: boolean
  tour: boolean
  /** The name of the shape the work is at after the last step; '' when it is nowhere. */
  from: string
  /** The engine's ways on after the last step, main way first. */
  ways: readonly WayOn[]
  steps: readonly ScenarioStep[]
  /** What the connector of a hop is; undefined when the drawing no longer has it. */
  roleOf(hop: StepHop): LinkRole | undefined
  /** The names of the shapes a way leaves and arrives at. */
  endsOf(way: WayOn): { from: string; to: string }
  /** Null with nothing selected, and with two or more things selected. */
  selected: Selected | null
}

export type Press =
  /** Record is on: the selection is the recorder's. */
  | { does: 'record' }
  /** A step along this way. */
  | { does: 'way'; way: WayOn }
  /** Nothing is added: the rows take the keyboard. `ways`: the rows of the ways that count, main way first; `among`: their names as a sentence lists them ("Slack, Teams or Email"). */
  | { does: 'choose'; ways: readonly WayRow[]; among: string }
  /** A step that is only a caption, after the last step. */
  | { does: 'words' }
  /** Nothing: `why` is the reason, as a greyed row says it (no full stop). */
  | { does: 'nothing'; why: string }

/**
 * A way a click adds, as a row under the line. `name`: the one name the row, the line, the question and the
 * stage card give it, as a person says it: the shape it leads to ("Slack"); a call as one ("a call to Model"); the shape it
 * leaves where that is not plainly the one the work is at ("Slack from Chat message"); the outcome its
 * connector asks for, in marks ("Coding agent if “failed”"). No name holds a comma, so a sentence can list
 * them. `before` is said over the row and the rows after it.
 */
export interface WayRow {
  way: WayOn
  name: string
  before?: string
}

export interface NextStep {
  press: Press
  /** The command the button runs: a tour's next stop is a caption. */
  command: 'story.addStep' | 'story.note'
  button: string
  /** What the press will do; '' while Record is on (the recording says its own). */
  line: string
  /** Said once above the rows: the one selected thing that no way leads to, where the person must choose. */
  aside?: string
  rows: readonly WayRow[]
}

/**
 * What the tab and the stage card say of a scenario with no steps. The stage's plate says the same of an empty
 * path in its own writing (src/factory/story/captions.ts), which the window's words files may not hold twice.
 */
export const NO_STEPS_YET = 'No steps yet.'

/** What stands over the work a source can send next: it does not lead on from the shape the work is at. */
export const NEW_WORK = 'A new piece of work can start:'

/** The button's words while the scenario has no step: where it says them it is the tab's one primary button. */
export const FIRST_STEP = 'Add the first step'
const A_STEP = 'Add a step'
const A_CAPTION = 'Add a caption'

/** What stands over the ways on from a shape, in the tab and on the recording card; '' where the work is nowhere. */
export function goesOnFrom(shape: string): string {
  return shape === '' ? 'The work can go to:' : `From ${shape} the work can go to:`
}

function sameHop(a: StepHop, b: StepHop): boolean {
  return a.edge === b.edge && (a.diagram ?? null) === (b.diagram ?? null)
}

/** The hops of the steps after the last step that moved the work: the calls made since it arrived where it is. */
function madeHere(ask: StepAsk): StepHop[] {
  const made: StepHop[] = []
  for (let at = ask.steps.length - 1; at >= 0; at--) {
    const { hops } = ask.steps[at]
    if (hops.some((hop) => ask.roleOf(hop) === 'flow')) break
    made.push(...hops)
  }
  return made
}

function leadsTo(way: WayOn, selected: Selected): boolean {
  if (selected.edge !== undefined) return way.hop.edge === selected.edge && (way.hop.diagram ?? null) === selected.diagram
  return way.to.node === selected.node && (way.to.diagram ?? null) === selected.diagram
}

/**
 * The one shape the ways lead on from; '' where they leave several. With a second piece of work on its way (a
 * row of new work was taken) the ways of both count, and each row then names the shape it leaves by itself.
 */
function leftBy(ask: StepAsk, ways: readonly WayOn[]): string {
  const shapes = new Set(ways.map((way) => ask.endsOf(way).from))
  return shapes.size === 1 ? [...shapes][0] : ''
}

/** The most ways a sentence names one by one: of more than one beyond these it names these and counts the rest. */
const NAMED = 3

/**
 * Several ways as a sentence offers them: "Slack, Teams or Email"; of five or more, "Slack, Teams, Email or 2
 * more". Where one of them says its outcome, a comma sets off the last: "Unit tests, or Coding agent if “failed”".
 */
function oneOf(rows: readonly WayRow[]): string {
  const named = rows.length > NAMED + 1 ? rows.slice(0, NAMED) : rows
  const names = named.map((row) => row.name)
  if (named.length < rows.length) names.push(`${rows.length - NAMED} more`)
  const or = named.some((row) => row.way.on !== '') ? ', or ' : ' or '
  return `${names.slice(0, -1).join(', ')}${or}${names[names.length - 1]}`
}

/** The name of a way (`WayRow.name`). `leaves`: it says the shape it leaves too. */
function nameOf(ask: StepAsk, way: WayOn, leaves: boolean): string {
  const ends = ask.endsOf(way)
  const shape = leaves ? `${ends.to} from ${ends.from}` : ends.to
  const name = way.role === 'call' ? `a call to ${shape}` : shape
  return way.on === '' ? name : `${name} if ${nameInMarksWhole(outcomeWords(way.on))}`
}

/** What a step along a way does, in one line. */
function wayLine(ask: StepAsk, way: WayOn, name: string): string {
  if (way.kind === 'newWork') return `This step starts a new piece of work: ${name}.`
  const ends = ask.endsOf(way)
  const stays = ask.from === '' ? '' : ` The work stays at ${ask.from}.`
  if (way.role === 'call') return `This step has ${ends.from} call ${ends.to}.${stays}`
  if (way.kind !== 'next') return `This step takes the call on from ${ends.from} to ${ends.to}.${stays}`
  const where = ask.steps.length === 0 ? `The work starts at ${ends.from}.` : `The work is at ${ends.from}.`
  return `${where} This step moves it to ${ends.to}.`
}

/** The ways a plain press does not take, as rows: the work's own under `own` (said only where given), new work under its own line. */
function rowsOf(ways: readonly WayOn[], own: string | undefined, name: (way: WayOn) => string): WayRow[] {
  const firstOwn = ways.findIndex((way) => way.kind !== 'newWork')
  const firstNew = ways.findIndex((way) => way.kind === 'newWork')
  return ways.map((way, at) => {
    const before = at === firstNew ? NEW_WORK : at === firstOwn ? own : undefined
    return before === undefined ? { way, name: name(way) } : { way, name: name(way), before }
  })
}

export function nextStep(ask: StepAsk): NextStep {
  const button = ask.steps.length === 0 ? FIRST_STEP : A_STEP
  const add = 'story.addStep' as const
  if (ask.recording) return { press: { does: 'record' }, command: add, button, line: '', rows: [] }
  if (ask.tour) {
    return { press: { does: 'words' }, command: 'story.note', button: A_CAPTION, line: 'Nothing travels in a tour. This step is words alone.', rows: [] }
  }

  const made = madeHere(ask)
  const madeAlready = (way: WayOn): boolean => way.role === 'call' && made.some((hop) => sameHop(hop, way.hop))
  const counts = (way: WayOn): boolean => way.kind === 'next' && !madeAlready(way)
  const counted = ask.ways.filter(counts)
  const { selected } = ask
  const leading = selected === null ? [] : ask.ways.filter((way) => leadsTo(way, selected))
  const chosen = leading.find((way) => !madeAlready(way))
  const taken = chosen ?? (counted.length === 1 ? counted[0] : undefined)
  const others = ask.ways.filter((way) => way !== taken)
  const from = ask.from || 'here'
  // A way that does not leave the shape the work is at says the shape it leaves; so does every way once the work's own ways leave several.
  const several = leftBy(ask, ask.ways.filter((way) => way.kind === 'next')) === ''
  const name = (way: WayOn): string => nameOf(ask, way, way.kind !== 'next' || several)
  const alsoRows = (): WayRow[] => rowsOf(others, ALSO_CHOOSE, name)

  if (taken) return { press: { does: 'way', way: taken }, command: add, button, line: wayLine(ask, taken, name(taken)), rows: alsoRows() }

  if (counted.length > 1) {
    // Enter on the first row walks the main path: what counts comes first, then what the work could also do, then new work.
    const inOrder = [...counted, ...ask.ways.filter((way) => !counts(way) && way.kind !== 'newWork'), ...ask.ways.filter((way) => way.kind === 'newWork')]
    const aside = selected === null || leading.length > 0 ? undefined : `No connector leads from ${from} to ${selected.name}.`
    const rows = rowsOf(inOrder, undefined, name)
    const ways = rows.slice(0, counted.length)
    return {
      press: { does: 'choose', ways, among: oneOf(ways) },
      command: add,
      button,
      line: goesOnFrom(leftBy(ask, counted)),
      ...(aside === undefined ? {} : { aside }),
      rows,
    }
  }

  if (ask.steps.length > 0) {
    const nothing = made.length > 0 ? `Nothing else leads on from ${from}.` : `No connector leads on from ${from}.`
    return { press: { does: 'words' }, command: add, button, line: `${nothing} This step is words alone.`, rows: alsoRows() }
  }

  const why = `Join ${ask.from || 'a shape'} to another shape first: a step moves the work along a connector`
  return { press: { does: 'nothing', why }, command: add, button, line: `${why}.`, rows: alsoRows() }
}
