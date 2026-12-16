import { tell } from '../drop/tell'
import { typeOfBytes } from '../files/kinds'
import { cutAtBound, plainLines } from './bounds'
import type { Handed } from './bounds'
import { readable } from './readable'
import type { Readable } from './readable'
import { seemsSecret } from './secrets'
import type { Seems } from './secrets'

/**
 * THE ONE ANSWER to "may this file be handed to an agent". It reads no file and never throws: it asks the one
 * teller, the bound and the rule for a secret in one order, and has no pattern, list or bound of its own.
 *
 * The text of a file that is stopped stands in the answer for the command line alone, which prints that same
 * text where a way on exists and a person takes it. The server never keeps that text and never hands it on.
 */
export interface Held {
  /** What stops the file: where, what it looks like and whether a way on exists. Null: it may go. */
  seems: Seems | null
  /** Whether it can be handed as text (`offer`), else what it is: `empty`, `notText`, `none`. Null where a name alone was asked. */
  can: Readable | 'empty' | null
  /** The text as it was judged, with its cut. Null where the file cannot be handed as text. */
  handed: Handed | null
}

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
 * text, also where it cannot be handed as text; what is no text by its name alone.
 */
export function held(name: string, file?: { head: Uint8Array; size: number }): Held {
  if (file === undefined) return { seems: seemsSecret(name, ''), can: null, handed: null }
  const told = tell(file.head, file.size, name)
  const can = told === 'empty' ? 'empty' : readable(typeOfBytes(file.head), told)
  const { text, cut } = cutAtBound(file.head, file.size)
  const judged = can === 'offer' || isText(file.head.subarray(0, cut?.read ?? file.size)) ? plainLines(text) : ''
  return { seems: seemsSecret(name, judged), can, handed: can === 'offer' ? { text: judged, cut } : null }
}
