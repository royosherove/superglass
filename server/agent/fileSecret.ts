import { FILES_A_MESSAGE, fileName } from '../../src/api/chatFiles'
import { held } from '../../src/fromFile/held'
import { neverSent } from '../../src/fromFile/secrets'
import type { Seems } from '../../src/fromFile/secrets'
import { seemsSecretStops } from '../../src/fromFile/words'

/**
 * Whether one file of a chat's message seems to hold a secret, by its names and by its text as far as it was read
 * (docs/agent.md, "The folder the agent works in"), and whether a request says back the mark of a file that was
 * stopped once. The one judgement (src/fromFile/held.ts) and the table of names (src/fromFile/secrets.ts) are
 * asked here. The bytes are handed in by whoever read them: this file takes in nothing that asks the disk or
 * opens a file.
 */

/**
 * What the file at the end of a path may be called. A backslash parts a path on Windows and is a letter of a
 * name on every other system: there the name after the last slash is asked, and the name after either mark,
 * which is the one that a chat keeps and shows.
 */
function namesOf(whole: string, platform: NodeJS.Platform): string[] {
  const afterEither = fileName(whole)
  return platform === 'win32' ? [afterEither] : [...new Set([whole.slice(whole.lastIndexOf('/') + 1), afterEither])]
}

/** What stops a file: where and what, whether the name is that of the file a link leads to, and whether the same message goes when it is sent again. */
export interface Stop {
  seems: Seems
  ofLink: boolean
  again: boolean
}

/**
 * What the names of a file say when each is asked of `ask`. The name as written is asked first; where only the
 * name of the real file is known, the find is that of the file a link leads to, and a sentence does not say
 * which file that is.
 */
function byNames(written: string, real: string, platform: NodeJS.Platform, ask: (name: string) => Seems | null): Pick<Stop, 'seems' | 'ofLink'> | null {
  const known = (whole: string): Seems | null => namesOf(whole, platform).reduce<Seems | null>((seems, name) => seems ?? ask(name), null)
  const own = known(written)
  const seems = own ?? known(real)
  return seems === null ? null : { seems, ofLink: own === null }
}

/** A file whose name is that of a private key, of a key file or of a Terraform state: it is never sent. */
const neverByNames = (written: string, real: string, platform: NodeJS.Platform): Stop | null => {
  const never = byNames(written, real, platform, (name) => neverSent(name))
  return never === null ? null : { ...never, again: false }
}

/** The sentence of a stop, which names the file by the name that a chat keeps. `more`: how many more files of the message are stopped with it. */
export const stopSays = (written: string, stop: Stop, more = 0): string => seemsSecretStops(fileName(written), stop.seems, 'send', stop.ofLink, stop.again ? { more } : undefined)

/**
 * The sentence that a message is refused with for the names of one of its files, or null. It is asked before a
 * byte of the file is read. `written` is the path as the message has it and `real` the path of the file that
 * it leads to.
 */
export function fileSecret(written: string, real: string, platform: NodeJS.Platform = process.platform): string | null {
  const never = neverByNames(written, real, platform)
  return never === null ? null : stopSays(written, never)
}

/** What is said of a file that was read: what stops it, or null, and whether it can be handed to an agent as plain text. */
export interface FileJudged {
  stop: Stop | null
  plainText: boolean
}

/**
 * One file judged by its names and its text: `read` is its first bytes, its size, and how many of those bytes
 * are judged (`most`: the bound that its reader read up to; left out, as much as an agent is handed). A name
 * that is never sent holds over everything; then the one judgement is asked once, with the name that a chat
 * keeps. A private key or a Terraform state in the text is never sent, and is said with its own line. Any other
 * find of the text or of that name, and after them of the other names of the file, stops the message once.
 */
export function fileJudged(written: string, real: string, read: { head: Uint8Array; size: number; most?: number }, platform: NodeJS.Platform = process.platform): FileJudged {
  const never = neverByNames(written, real, platform)
  if (never !== null) return { stop: never, plainText: false }
  const { seems, never: neverInText, can } = held(fileName(written), read)
  const plainText = can === 'offer'
  if (seems !== null) return { stop: { seems: neverInText ?? seems, ofLink: false, again: seems.mayBeSent }, plainText }
  const named = byNames(written, real, platform, (name) => held(name).seems)
  return { stop: named === null ? null : { ...named, again: true }, plainText }
}

/** What was checked of a file that is stopped once: its place in the list of the message, the size that the open file said, and the mark of the bytes that were read. */
export interface Mark {
  file: number
  bytes: number
  hash: string
}

function isMark(entry: unknown): entry is Mark {
  if (typeof entry !== 'object' || entry === null || Object.keys(entry).length !== 3) return false
  const { file, bytes, hash } = entry as Record<string, unknown>
  return Number.isInteger(file) && Number.isInteger(bytes) && typeof hash === 'string'
}

/**
 * Whether `told` of a request says back the mark of a file that was stopped once: an entry of exactly the
 * three keys with this place, this size and this mark. Whoever holds the file can make the mark from its name
 * and its bytes: the stop is there so that a person in the app sends no secret without knowing it, and a
 * program on the same computer can read the file itself. What is no list, an entry of another form and every
 * entry after as many as a message takes files count as not said.
 */
export function saidBack(told: unknown, mark: Mark): boolean {
  return Array.isArray(told) && told.slice(0, FILES_A_MESSAGE).some((entry) => isMark(entry) && entry.file === mark.file && entry.bytes === mark.bytes && entry.hash === mark.hash)
}
