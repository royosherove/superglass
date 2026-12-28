import { randomBytes } from 'node:crypto'
import { constants } from 'node:fs'
import { mkdir, open, rename, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { MOST_STYLE, STYLE_FILE } from '../../src/api/agentStyle'
import { STYLE_HERE } from '../../src/api/awsToldAgents'
import { MOST_SUGGESTED, ownWords, standingIn } from '../../src/api/suggestedWords'
import { withoutAddresses } from '../../src/api/webStands'
import { formatCount } from '../../src/factory/words'
import { CHAT_ID } from './kept'

/**
 * The person's style guide for the chat's agent as a file (docs/agent.md, "The style guide"): one plain text
 * file of the workspace folder, read at every message and written by the app's Settings and, when the person's
 * own message asks for it, by the chat's agent through its one tool. Where the file is the path says: the
 * folder this server serves and a name that is fixed here. No part of it ever comes from a request.
 */

/** Why a file is not told whole: it is longer than the bound, or it is no plain text file. */
export type StyleProblem = 'cut' | 'not-text'

export interface StyleRead {
  /** What the agent is told: the file's text, cut at the bound; the app's own where no file is there or it cannot be read. */
  text: string
  /** True where the text is the app's own: no text of the person's is told. */
  own: boolean
  problem?: StyleProblem
}

/** What `/api/agent/style` answers: the text in use, and what a page needs to say of it. */
export interface StyleAnswer extends StyleRead {
  most: number
  /** Where the file lies, or would: for a person who edits it in an editor of their own. */
  file: string
}

function styleFile(dir: string): string {
  return path.join(dir, STYLE_FILE)
}

/** The bound as a person reads it. */
const MOST_SAID = formatCount(MOST_STYLE)

/** The bytes that hold one letter more than the bound, whatever the letters (UTF-8 takes four for one at the most): enough to tell that a file is longer. */
const MOST_BYTES = (MOST_STYLE + 1) * 4

/** The most bytes of a request that sets the style guide: the bound's letters as JSON writes them at their longest, with room. */
export const MOST_STYLE_BODY = 64 * 1024

const NOT_TEXT: StyleRead = { text: STYLE_HERE, own: true, problem: 'not-text' }

/** The file's first bytes, and whether they are all of it; null where a plain file is not what stands there. */
async function firstBytes(file: string): Promise<{ bytes: Uint8Array; whole: boolean } | null> {
  // A link is not followed and a pipe is not waited for (it would never end): only a plain file is a person's text.
  const handle = await open(file, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0))
  try {
    const found = await handle.stat()
    if (!found.isFile()) return null
    const { bytesRead, buffer } = await handle.read(Buffer.alloc(MOST_BYTES), 0, MOST_BYTES, 0)
    return { bytes: buffer.subarray(0, bytesRead), whole: found.size <= bytesRead }
  } finally {
    await handle.close()
  }
}

/** Bytes as the text they are, with one kind of line break; null where they are none (no UTF-8, or a NUL among them). */
function asText(bytes: Uint8Array, whole: boolean): string | null {
  try {
    // Where the file goes on past these bytes they may end inside a letter: that half is left out, and is no fault of the text.
    const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes, { stream: !whole })
    return text.includes('\0') ? null : text.replace(/\r\n?/g, '\n')
  } catch {
    return null
  }
}

/**
 * The style guide as the workspace holds it now. No file: the app's own, and none is made. A file longer than
 * the bound: its first letters, and that it was cut. Anything that is no plain text file: the app's own, and
 * that it was not read. Never throws.
 */
export async function readStyle(dir: string): Promise<StyleRead> {
  let read: { bytes: Uint8Array; whole: boolean } | null
  try {
    read = await firstBytes(styleFile(dir))
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === 'ENOENT' ? { text: STYLE_HERE, own: true } : NOT_TEXT
  }
  const text = read === null ? null : asText(read.bytes, read.whole)
  if (read === null || text === null) return NOT_TEXT
  if (read.whole && text.length <= MOST_STYLE) return { text, own: false }
  // Never half of a letter that takes two places in a string.
  return { text: text.slice(0, MOST_STYLE).replace(/[\uD800-\uDBFF]$/, ''), own: false, problem: 'cut' }
}

export async function styleAnswer(dir: string): Promise<StyleAnswer> {
  return { ...(await readStyle(dir)), most: MOST_STYLE, file: styleFile(dir) }
}

/** What the chat says, once, of a file that is not told whole. The file by its name: a chat holds no path of the person's disk. */
export function styleSaid(problem: StyleProblem): string {
  return problem === 'cut'
    ? `Your style guide (${STYLE_FILE}) is longer than ${MOST_SAID} letters: the agent was told its first ${MOST_SAID}.`
    : `Your style guide (${STYLE_FILE}) is not a plain text file: the agent was told the app's own style guide.`
}

/** A character that no plain text holds: a control character that is neither a tab nor a line break. */
const NO_TEXT = /[^\P{Cc}\t\n\r]/u

/** Why a text cannot be the style guide, in a sentence; null when it can. */
export function styleRefused(text: string): string | null {
  if (text.length > MOST_STYLE) return `The style guide may be ${MOST_SAID} letters long at the most: this one has ${formatCount(text.length)}.`
  if (NO_TEXT.test(text)) return 'The style guide is plain text: this one holds a character that is no letter, space or line break.'
  return null
}

/**
 * What a request asks of the style guide. The person's own hand (Settings): `{ "text": "…" }`, or
 * `{ "text": null }` for the app's own again. The agent's tool: the whole new text and the chat its process was
 * started for, `{ "text": "…", "chat": "…" }`. "Put back" beside a turn's change: `{ "back": { "chat", "turn" } }`.
 */
export type StyleAsk = { text: string | null } | { text: string; chat: string } | { back: { chat: string; turn: number } }

const isChatId = (value: unknown): value is string => typeof value === 'string' && CHAT_ID.test(value)

/** A request's body as what it asks, or why it asks nothing. Nothing else of the body is read, so nothing in it can name a file. */
export function styleAsked(body: unknown): StyleAsk | { error: string } {
  const asked: Record<string, unknown> = typeof body === 'object' && body !== null ? { ...body } : {}
  if ('back' in asked) {
    const back: Record<string, unknown> = typeof asked.back === 'object' && asked.back !== null ? { ...asked.back } : {}
    // A page names a turn as the server named it to the page, in digits.
    const turn = typeof back.turn === 'string' && /^\d{1,6}$/.test(back.turn) ? Number(back.turn) : back.turn
    if (!isChatId(back.chat) || typeof turn !== 'number' || !Number.isInteger(turn) || turn < 1) return { error: 'Send { "back": { "chat": "…", "turn": 1 } }: the chat and the number of the turn whose change is put back.' }
    return { back: { chat: back.chat, turn } }
  }
  const { chat } = asked
  // As a file read back says it: no mark of the byte order at its head, one kind of line break. What a turn made the text is then what the file holds.
  const text = typeof asked.text === 'string' ? asked.text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n') : asked.text
  if (text === null && chat === undefined) return { text }
  if (typeof text !== 'string' || (chat !== undefined && !isChatId(chat))) return { error: 'Send { "text": "…" } with the whole style guide, or { "text": null } to have the app\'s own again.' }
  const refused = styleRefused(text)
  if (refused !== null) return { error: refused }
  return chat === undefined ? { text } : { text, chat }
}

/**
 * Writes the style guide as `writeStyle` does, and answers why it could not be written, or null: in a sentence
 * with the system's short word for why and never its message, which names a path of the person's disk (the
 * agent's tool hands the sentence to the agent, and the chat says it).
 */
export async function keepStyle(dir: string, text: string | null): Promise<string | null> {
  try {
    await writeStyle(dir, text)
    return null
  } catch (error) {
    const why = (error as NodeJS.ErrnoException).code
    return `The style guide’s file (${STYLE_FILE} in the workspace folder) could not be written${typeof why === 'string' ? ` (${why})` : ''}: something that is no plain file may stand at its place.`
  }
}

/**
 * THE RULE OF THE AGENT's TOOL. The style guide is words the agent reads with every later message, so words
 * the agent merely came across (a page, a file, a picture, a diagram's labels) must not be able to have it
 * rewritten. The tool therefore works only in a turn whose message, the person's own words as this server
 * holds them, names the thing: "style" at a word's start, "system prompt" (another word for it) or "your
 * prompt". The letters of an address are not the person naming it: the message is asked with its addresses
 * taken out, so a link to a page called "style-tips" opens nothing. Neither are words the app wrote into the
 * message box for the person to send (a question that quotes a shape's name): the turn's request names them,
 * and the person's own words are asked without them. It is a rule and not a fence: it cannot
 * tell "change the style guide" from "what style is this?", so in a turn whose message names it the agent
 * decides, and a page read in that very turn could talk it into the call. What a turn without those words can
 * never do is rewrite it; and every change is a line of the chat with "Put back" beside it.
 */
const NAMES_THE_STYLE = /\bstyl|\bsystem prompt\b|\byour prompt\b/i

/** True when words name the style guide, the letters of their addresses apart. */
const namesTheStyle = (words: string): boolean => NAMES_THE_STYLE.test(withoutAddresses(words))

/**
 * The stretches of its message that a turn's request names as the app's own words (`suggested`): of a list of
 * `MOST_SUGGESTED` at the most, the ones that stand in the message, so that none is longer than it; none where
 * the request names none; or why it is no such list. They are read for one thing: `toolRefused`.
 */
export function suggestedAsked(value: unknown, message: string): string[] | { error: string } {
  if (value === undefined) return []
  if (Array.isArray(value) && value.length <= MOST_SUGGESTED && value.every((stretch) => typeof stretch === 'string')) return standingIn(message, value)
  return { error: `"suggested" must be a list of at most ${MOST_SUGGESTED} stretches of the message: the words the app wrote into the message box.` }
}

/**
 * Why the agent's tool may not change the style guide now, in a sentence for the agent; null when it may.
 * `message`: the message of its chat's running turn, null where no such turn runs. `suggested`: the stretches
 * of it that the app wrote and the person only sent. Two texts are asked, and both must name the style guide:
 * the message whole, which is all that is asked of a message with no such stretches, and the message without
 * them. So naming words as the app's can close the tool and never open it: taking letters out can make a word
 * begin where none began ("restyle" without its "re"), and the message whole then still says no.
 */
export function toolRefused(message: string | null, suggested: readonly string[] = []): string | null {
  if (message === null) return 'Not changed: the agent changes the style guide only while it answers a message of the person\'s that asks for it.'
  if (namesTheStyle(message) && namesTheStyle(ownWords(message, suggested))) return null
  return 'Not changed: the person\'s own message of this turn does not ask for it (it does not name the style guide). Do not try again in this turn. Tell the person that they can ask you to change the style guide in a message of their own, or change it themselves in Settings, under "Agent\'s style guide".'
}

/** What a turn changed of the style guide through the agent's tool: what it was before the turn (null: no file) and what the turn made it. Kept while the server runs. */
export interface StyleDeed {
  was: string | null
  made: string
}

/**
 * Makes the style guide the text the agent's tool sent, and answers the turn's deed: with `earlier`, the deed
 * of an earlier call of the same turn, what it was before the turn stays what "Put back" brings back. A file
 * that is not told whole is not rewritten: the agent would write over words it never saw.
 */
export async function changeForTurn(dir: string, text: string, earlier: StyleDeed | undefined): Promise<StyleDeed | { error: string }> {
  const now = await readStyle(dir)
  if (now.problem !== undefined) return { error: `Not changed: the person's style guide is a file that is longer than ${MOST_SAID} letters or no plain text, and the agent does not rewrite a file it was not told whole. Tell the person to shorten it in an editor, or to write it anew in Settings.` }
  const failed = await keepStyle(dir, text)
  if (failed !== null) return { error: failed }
  return { was: earlier !== undefined ? earlier.was : now.own ? null : now.text, made: text }
}

/**
 * "Put back": the style guide as it was before a turn's change. Only while it still is what that turn made
 * it: words the person wrote since are never lost to a press. Answers why nothing was put back, or null.
 */
export async function putBack(dir: string, deed: StyleDeed | undefined): Promise<string | null> {
  if (deed === undefined) return 'Nothing was put back: this server knows of no change of the style guide in that turn, or it was put back already. The style guide is in Settings, under “Agent’s style guide”.'
  const now = await readStyle(dir)
  if (now.own || now.problem !== undefined || now.text !== deed.made) return 'Nothing was put back: the style guide has changed since the agent changed it. See it in Settings, under “Agent’s style guide”.'
  return keepStyle(dir, deed.was)
}

/**
 * Makes the person's style guide this text: that one file of the workspace, written whole (a link that stands
 * at its place is replaced, never written through). `null` takes the file away, so that the app's own is told again.
 */
export async function writeStyle(dir: string, text: string | null): Promise<void> {
  const file = styleFile(dir)
  if (text === null) return rm(file, { force: true })
  await mkdir(dir, { recursive: true })
  const temporary = path.join(dir, `.${STYLE_FILE}.${randomBytes(6).toString('hex')}.tmp`)
  try {
    await writeFile(temporary, text, 'utf8')
    await rename(temporary, file)
  } catch (error) {
    await rm(temporary, { force: true }).catch(() => undefined)
    throw error
  }
}
