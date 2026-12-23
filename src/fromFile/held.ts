import { tell } from '../drop/tell'
import { typeOfBytes } from '../files/kinds'
import { cutAtBound, cutLine, plainLines } from './bounds'
import type { Cut, Handed } from './bounds'
import { readable } from './readable'
import type { Readable } from './readable'
import { keyFurtherOn, neverSent, seemsSecret, stateFurtherOn } from './secrets'
import type { Seems, Whole } from './secrets'

/**
 * THE ONE ANSWER to "may this file be handed to an agent". It reads no file and never throws: it asks the one
 * teller, the bound and the rule for a secret in one order, and has no pattern, list or bound of its own.
 *
 * A caller that has the whole file in hand gives it (the command line) and is answered by all of it: what
 * stands behind the lines that are handed is searched for a private key and a Terraform state, and is then
 * judged with them. A caller that read the file up to a bound of its own (the server) says that bound and is
 * answered by the bytes it read. Both are judged by the same lines of this file.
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
  /** The text as it is handed over, with its cut. Where it was cut at a line's end, the beginning of the next line is not in it: it was judged with the text. Null where the file cannot be handed as text. */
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

/** The mark that stands where bytes are no UTF-8, once they are made a text. */
const NO_UTF8 = String.fromCodePoint(0xfffd)

/**
 * The bytes behind the lines that are handed, as the text that is judged with them. With no bound of a caller:
 * the line that the bound of what is handed cuts, where it is text. With one (`most`, in bytes of the file):
 * all that stands before it, and of a file that is not handed as text as far as it is text, which is up to its
 * first zero byte or its first byte that is no UTF-8. That byte is looked for behind the line that the bound of
 * what is handed cuts where that line is text: the mark written in it is a letter of it, as with no bound.
 */
function furtherOn(head: Uint8Array, cut: Cut | null, handedAsText: boolean, most: number | undefined): string {
  const bytes = most === undefined ? cutLine(head, cut) : head.subarray(cut?.read ?? head.length, most)
  if (bytes.length === 0) return ''
  const text = LINE_AS_TEXT.decode(bytes)
  if (handedAsText || isText(bytes)) return plainLines(text)
  if (most === undefined) return ''
  const line = cutLine(head, cut)
  const from = isText(line) ? LINE_AS_TEXT.decode(line).length : 0
  return plainLines(text.slice(0, Math.min(...[text.indexOf('\0', from), text.indexOf(NO_UTF8, from)].filter((at) => at >= 0))))
}

/**
 * `name`: the file's name as its caller has it. `file`: its first bytes (the bound of what is handed and one
 * byte more are enough) and its size; without them the name alone is judged. What is text is judged by its
 * text, also where it cannot be handed as text; what is no text by its name alone. A longer text is judged up
 * to the bound, the line that the bound cuts included, and is handed up to the last line that ends within it:
 * each part is screened once.
 *
 * `file.most`: how many bytes of the file its caller read to have them judged, where that is more than is
 * handed. The text is then judged up to that bound and is handed as without it. Left out, the bound is that of
 * what is handed.
 *
 * `file.whole`: every byte of the file, from a caller that has them. For a file that can be handed as text the
 * whole file is first searched behind the lines that are handed for the first line of a private key, then for
 * the word of a Terraform state: such a find is the answer, and `never` says the same. Then the rule is asked
 * of all its text, as of a caller whose bound is the file's size. A file that cannot be handed as text is not
 * searched.
 */
export function held(name: string, file?: { head: Uint8Array; size: number; whole?: Whole; most?: number }): Held {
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
  // How far the file is judged: all of a file that its caller holds whole, else as far as the caller read.
  const [bytes, most] = whole === undefined ? [file.head, file.most] : [whole, whole.length]
  const judged = `${lines}${asText ? furtherOn(bytes, cut, can === 'offer', most) : ''}`
  const seems = seemsSecret(name, judged, true, most, bytes)
  const never = seems !== null && seems.line !== null && !seems.mayBeSent ? neverSent(name, judged, most) : null
  return { seems, ...(never === null ? {} : { never }), can, handed }
}
