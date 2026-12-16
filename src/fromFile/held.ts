import { tell } from '../drop/tell'
import { typeOfBytes } from '../files/kinds'
import { cutAtBound, cutLine, plainLines } from './bounds'
import type { Handed } from './bounds'
import { readable } from './readable'
import type { Readable } from './readable'
import { keyFurtherOn, neverSent, seemsSecret, stateFurtherOn } from './secrets'
import type { Seems, Whole } from './secrets'

/**
 * THE ONE ANSWER to "may this file be handed to an agent". It reads no file and never throws: it asks the one
 * teller, the bound and the rule for a secret in one order, and has no pattern, list or bound of its own.
 *
 * A caller that has the whole file in hand gives it (the command line), and what stands behind the lines that
 * are handed is searched for a private key and a Terraform state. A caller that has the beginning alone (the
 * server) is answered by the bytes it read.
 *
 * The text of a file that is stopped stands in the answer for the command line alone, which prints that same
 * text where a way on exists and a person takes it. The server never keeps that text and never hands it on.
 */
export interface Held {
  /** What stops the file: where, what it looks like and whether a way on exists. Null: it may go. */
  seems: Seems | null
  /** Where `seems` is a line of the text with no way on: what takes the way on away, a private key or a Terraform state, with its own line. Left out everywhere else. */
  never?: Seems
  /** Whether it can be handed as text (`offer`), else what it is: `empty`, `notText`, `none`. Null where a name alone was asked. */
  can: Readable | 'empty' | null
  /** The text as it is handed over, with its cut. Where it was cut at a line's end, the beginning of the next line is not in it: it was judged with the text, or searched with the rest of the file where a caller gave the whole file. Null where the file cannot be handed as text. */
  handed: Handed | null
}

/** The bytes of a line that the bound cuts as text: a mark of byte order at their start is a letter of the line. */
const LINE_AS_TEXT = new TextDecoder('utf-8', { ignoreBOM: true })

/** Whether bytes are text, whatever kind of file they are told to be: well-formed UTF-8 with no NUL in it. */
function isText(bytes: Uint8Array): boolean {
  try {
    return !new TextDecoder('utf-8', { fatal: true }).decode(bytes).includes('\0')
  } catch {
    return false
  }
}

/**
 * `name`: the file's name as its caller has it. `file`: its first bytes (the bound of what is handed and one
 * byte more are enough) and its size; without them the name alone is judged. What is text is judged by its
 * text, also where it cannot be handed as text; what is no text by its name alone. A longer text is judged up
 * to the bound, the line that the bound cuts included, and is handed up to the last line that ends within it:
 * each part is screened once.
 *
 * `file.whole`: every byte of the file, from a caller that has them. For a file that can be handed as text the
 * rule is then asked of the lines that are handed, and before it the whole file is searched behind them for the
 * first line of a private key, then for the word of a Terraform state: such a find is the answer, and `never`
 * says the same. A file that cannot be handed as text is not searched.
 */
export function held(name: string, file?: { head: Uint8Array; size: number; whole?: Whole }): Held {
  if (file === undefined) return { seems: seemsSecret(name, ''), can: null, handed: null }
  const told = tell(file.head, file.size, name)
  const can = told === 'empty' ? 'empty' : readable(typeOfBytes(file.head), told)
  const { text, cut } = cutAtBound(file.head, file.size)
  const asText = can === 'offer' || isText(file.head.subarray(0, cut?.read ?? file.size))
  const lines = asText ? plainLines(text) : ''
  const handed = can === 'offer' ? { text: lines, cut } : null
  const whole = can === 'offer' ? file.whole : undefined
  const behind = whole === undefined ? null : (keyFurtherOn(whole, cut) ?? stateFurtherOn(whole, lines, cut))
  if (behind !== null) return { seems: behind, never: behind, can, handed }
  const next = cutLine(file.head, cut)
  const nextLine = whole === undefined && asText && next.length > 0 && (can === 'offer' || isText(next)) ? plainLines(LINE_AS_TEXT.decode(next)) : ''
  const judged = `${lines}${nextLine}`
  const seems = seemsSecret(name, judged)
  const never = seems !== null && seems.line !== null && !seems.mayBeSent ? neverSent(name, judged) : null
  return { seems, ...(never === null ? {} : { never }), can, handed }
}
