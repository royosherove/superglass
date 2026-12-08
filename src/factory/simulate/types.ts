import type { Tone } from '../../model/factory'
import type { ID, ScenarioChange, StationId } from '../../model/types'

/**
 * What Simulate says about a run (docs/design/ai-factory-spec.md, 10.5): the verdict, and what the card offers
 * to try. Pure.
 */

/**
 * One of the sentences of 10.5. `say` is the headline, with no full stop; `more` what follows it, with its own.
 * `kind` says which row of the table it is, in the table's order:
 *
 * - `nothingTakesPart`: "Nothing here takes part in a run."
 * - `stalled`: "Stops moving at {shape}: {n} pieces of work wait there for something that never comes."
 * - `nothingArrives`: "Nothing arrives in this scenario."
 * - `nothingFinished`: "Nothing finished in this run. The first piece of work is still at {shape} after …"
 * - `allDone`: only what is listed, and all of it ended: "All {n} done in …", "{n} of {m} done, {k} failed, in …"
 * - `timeUp`: only what is listed, and some of it was still open: "{n} of {m} done when the time was up. {k} were still at {shape}."
 * - `mostFails`: a stream in which over half of what started ended failed: "Most of the work fails: {k} of {m} failed, most of them at {shape}."
 * - `tooShort`: a stream whose work takes longer than the run can show: "Too short to tell: work takes about {time} here and the run lasts {length}. Change "Runs for" under Load." It names no shape.
 * - `fallsBehind`: "Falls behind at {shape}: {a} a day arrive there, {b} a day leave."
 * - `littleToSpare`: "Keeps up, with little to spare: {shape} is busy {n}% of the time."
 * - `keepsUp`: "Keeps up."
 */
export interface Verdict {
  kind: 'nothingTakesPart' | 'stalled' | 'nothingArrives' | 'nothingFinished' | 'allDone' | 'timeUp' | 'mostFails' | 'tooShort' | 'fallsBehind' | 'littleToSpare' | 'keepsUp'
  tone: Tone
  say: string
  more?: string
  /** The shape the sentence is about. */
  at?: StationId
}

/** Something the card offers to try: it makes a what-if. */
export interface Try {
  /** `oneMore`, `allHours` or `letGo`: the three rows of 10.5's table of things to try. */
  id: string
  /** On the button: "Try: one more at once". */
  label: string
  /** A line above the button: "It keeps its place while it asks Inbox." */
  above?: string
  /** What the what-if it makes holds. */
  changes: ScenarioChange[]
}

/**
 * A plate as Simulate's pure half makes it (10.6, "On the stage"): a title and its lines, on a shape or a
 * connector of the diagram on the stage. It is the runtime's `Callout` without its owner, said here because a
 * pure folder that the server compiles cannot import the runtime: whatever is one of these is a `Callout`, and
 * `setCallouts` takes it as it is.
 */
export interface Plate {
  id: string
  at: { node: ID } | { edge: ID }
  text: string
  title?: string
  tone?: Tone
}
