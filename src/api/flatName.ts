import { saidWithId } from '../extend/packs/whatDraws'
import { cleanerOf, cutTo } from '../model/line'

/**
 * A name that came out of a file as a sentence says it: on one line, with no mark that is not seen, and in
 * quotation marks. It stands in a file of its own because the viewer of embedded diagrams says the name of an
 * added view, and that file carries no reader of a run or of a trace.
 */

/**
 * The control characters (U+0000 to U+001F, U+007F to U+009F), and every mark that turns the direction of the
 * text around it: the three single marks (left to right, right to left, Arabic letter), the embeddings and
 * overrides, and the isolates. A name that came out of a trace is said without them (`flatName`). Written by its
 * ranges and with no flag but `g`: a cleaning in one walk reads it one unit at a time.
 */
// oxlint-disable-next-line no-control-regex -- the control characters are what a name out of a trace must not hold
export const UNSEEN = /[\u0000-\u001f\u007f-\u009f\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/g

const spacedName = cleanerOf({ blanks: new RegExp(`${UNSEEN.source}|\\s`), tagBlock: true })

/**
 * A name that came out of a trace as one line of data: each unseen mark is a space, the marks of the tag block
 * go, a run of white space is one space, and no blank stands at its ends. One walk over the name, which may be
 * as long as the file it came in: a kept one by `traceNames` of factoryText.ts, one of a recorded run by
 * `quotedName`.
 */
export const flatName = (name: string): string => spacedName(name).trim()

/** The most characters of a name of a trace in a text. */
const NAME = 200

/**
 * A name of a trace as a text for a model has it: data. One line, 200 characters at the most, in the quotes the
 * texts already use for what comes out of a diagram (`quoted` of factoryText.ts and of the agent's context), and
 * no control character, mark that turns the text or mark of the tag block in it (`flatName`, which says a name
 * kept with the diagram by the same rule: each is a space). A name that looks like an instruction is still a name
 * in quotes.
 */
export function quotedName(text: string): string {
  const flat = flatName(text)
  if (flat.length <= NAME) return JSON.stringify(flat)
  return JSON.stringify(`${cutTo(flat, NAME - 1).trimEnd()}…`)
}

/** The name of an added view or rule as a sentence that has not said its id says it: in quotes, and followed by the id where the name shows nothing. */
export const quotedOrById = ({ name, id }: { name: string; id: string }): string => saidWithId(name, quotedName(name), id)
