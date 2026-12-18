import { saysInterfaceIsHidden, saysPresentingKeys } from '../chrome/toastList'
import { readingTime } from '../chrome/toastTiming'
import type { ToastTone } from '../chrome/toastTiming'

/*
 * WHAT THE PLACE LINE OF THE SIMPLE UI (UI-v2) SAYS AT ITS RIGHT, AND WHAT "SAID EARLIER" KEEPS: the model.
 *
 * Pure: every moment, every turn and every answer of another file is handed in, and no clock runs here. The
 * hearer (./hearer.ts) hears each message of the app and tells this model; the model answers the state and
 * what the hearer is to do for it (`Deeds`). The rules, each held by a case of ./lineSays.test.ts:
 *
 *  1. Every saying is a row; said again in the same words and tone it is that row again, with its last moment.
 *  2. Heard while the line speaks, a saying stands at the right; of the sayings of one turn the last error
 *     stands, else the last.
 *  3. It stays until the next thing is said: the store's letting go and a crossing away change nothing.
 *  4. Taken back by the app, it does not stand, its row is read and the line's regions are told no more of
 *     it; the place goes to the newest error that was not read, else to nothing.
 *  5. The sentence of the hidden interface and the keys of presenting are rows and never stand.
 *  6. One that says anew what the standing saying said takes that one's place and its row.
 *  7. An error is not read until the list was opened and closed with it, its pop-up was pressed away, it went
 *     with the person or the app took it back; another saying is not read only where it never stood in sight.
 *  8. A saying that was replaced, or whose "Undo" has gone, is forgotten in the store; persistence is told
 *     that a plain saying left when it is replaced or taken back, and that an error left only when it is read.
 *  9. "Undo" stands beside a saying that is no error, names Undo and was said in the turn of a step of the
 *     history, while the history stands as it stood; an undo or a redo takes the saying.
 * 10. Another drawing in front: what stood before does not stand over it.
 * 11. At a crossing to the line, of what popped meanwhile and still stood the newest comes to the right.
 * 12. Where the line stops speaking for good, an error that stands goes with the person, as a pop-up.
 * 13. "Said earlier" keeps 200 rows; the oldest that was read goes first, one that was not read never.
 * 14. Beside its own "Undo" a saying is printed without a last sentence that only names the way back: the
 *     button says it. The row keeps the saying whole.
 */

/** How many rows "Said earlier" keeps. */
export const ROWS_KEPT = 200

/** One saying of the app, as "Said earlier" keeps it. */
export interface Row {
  key: number
  /** The store's ids it was heard under, the last one last. */
  ids: number[]
  /** Its words as the app said them, and as the simple UI words them (src/factory/words/reworded.ts). */
  asSaid: string
  shown: string
  tone: ToastTone
  /** When it was last said (milliseconds since 1970), and how often. */
  at: number
  times: number
  read: boolean
  /** The count of all hearings at its last one: the larger, the newer. */
  order: number
}

/** What stands at the right of the place line. */
export interface Standing {
  key: number
  /** The store's id it was heard under. */
  id: number
  turn: number
  order: number
  /** The history's steps as they stood when it was heard, while its "Undo" stands; null where it has none. */
  undo: unknown
  /** It was given "Undo", whether or not the button still stands: an undo or a redo takes it. */
  gaveUndo: boolean
  /** The id of the command that the saying offers, a button beside it while that command can run; absent where it offers none. */
  action?: string
}

/** A saying that a pop-up showed, as far as the hearer knows: it may come to the right at a crossing to the line. */
interface Popped {
  key: number
  id: number
  at: number
  order: number
  logged: boolean
}

/** What the line's two regions are to be told, each once: the hearing it is of, and the row of its saying. */
export interface Told {
  n: number
  key: number
  words: string
  alert: boolean
}

export interface Said {
  rows: Row[]
  standing: Standing | null
  /** The count of all hearings. */
  order: number
  nextKey: number
  /** The turn of the last hearing, and the count of hearings before it began. */
  turn: number
  turnFrom: number
  /** The keys heard in that turn while the line spoke. */
  inTurn: number[]
  /** From which hearing on a saying is of the drawing in front. */
  front: number
  popped: Popped[]
  told: Told[]
}

export const NOTHING_SAID: Said = { rows: [], standing: null, order: 0, nextKey: 1, turn: -1, turnFrom: 0, inTurn: [], front: 0, popped: [], told: [] }

/** What the hearer is to do for the model. */
export interface Deeds {
  /** Ids to forget in the store, where it still holds them. */
  forget: number[]
  /** Words, as said, of which persistence is told that their message has left. */
  left: string[]
  /** Sayings to say again through the store's own deed, so that the pop-ups show them. */
  say: { message: string; tone: ToastTone }[]
}

type Step = [Said, Deeds]

/** A saying as the hearer heard it. */
export interface Heard {
  id: number
  asSaid: string
  shown: string
  tone: ToastTone
  at: number
  /** The place line had the voice at that instant. */
  speaks: boolean
  turn: number
  /** The history took a step in this turn, and its steps as they stand now. */
  stepped: boolean
  past: unknown
  /** The label of Undo's key as the registry prints it now. */
  undoKey: string | undefined
  /** The id of the command that the message offers, where it offers one. */
  action?: string
  /** Whether a message says anew what one that is up said (persistence's own answer). */
  saysAnew: (message: string, up: string) => boolean
  /** The pop-ups' list was on the page, to say it to a screen reader. */
  logged: boolean
  /** The hearer's own saying again of an error that goes with the person: no new saying. */
  own?: boolean
}

/** Whether a sentence names Undo: the house's words "Undo brings", or Undo's key as a whole key, not as the tail of a longer chord. */
export function namesUndo(message: string, undoKey: string | undefined): boolean {
  if (message.includes('Undo brings')) return true
  if (!undoKey) return false
  for (let at = message.indexOf(undoKey); at >= 0; at = message.indexOf(undoKey, at + 1)) {
    if (at === 0 || !/[⌥⇧⌃⌘+\w]/.test(message[at - 1])) return true
  }
  return false
}

/** The few words a sentence is made of when it only names the way back: Undo by its name, and what it does to "it" or "them". */
const WAY_BACK_WORDS: ReadonlySet<string> = new Set(['press', 'undo', 'to', 'bring', 'brings', 'put', 'puts', 'take', 'takes', 'it', 'them', 'back'])

/** Where the last sentence of a saying begins: 0 where the saying is one sentence. */
function lastSentenceStart(words: string): number {
  let start = 0
  for (const end of words.matchAll(/[.!?…]["”’)]?\s+(?=\S)/g)) start = end.index + end[0].length
  return start
}

/**
 * Rule 14: a saying as it is printed beside its own "Undo". Its last sentence is left off where it names Undo and
 * every other word of it is one of the way back's own: "⌘Z brings them back.", "Press ⌘Z to undo.". A last
 * sentence that says more stays ("Undo (⌘Z) brings back the theme it had."), and so does a saying of one sentence.
 */
export function withoutWayBack(words: string, undoKey: string | undefined): string {
  const start = lastSentenceStart(words)
  const last = words.slice(start)
  if (start === 0 || !namesUndo(last, undoKey)) return words
  const beside = (undoKey ? last.replaceAll(undoKey, ' ') : last).toLowerCase().match(/\p{L}+/gu) ?? []
  return beside.every((word) => WAY_BACK_WORDS.has(word)) ? words.slice(0, start).trimEnd() : words
}

const never = (words: string): boolean => saysInterfaceIsHidden({ message: words }) || saysPresentingKeys({ message: words })
const rowOf = (said: Said, key: number | undefined): Row | undefined => said.rows.find((row) => row.key === key)
const withRow = (said: Said, key: number, change: Partial<Row>): Said => ({ ...said, rows: said.rows.map((row) => (row.key === key ? { ...row, ...change } : row)) })
const noDeeds = (): Deeds => ({ forget: [], left: [], say: [] })

/** The saying that stood is replaced at the right: forgotten in the store, and a plain one has left for persistence. */
function replaced(said: Said, deeds: Deeds): void {
  const row = rowOf(said, said.standing?.key)
  if (!said.standing || !row) return
  deeds.forget.push(said.standing.id)
  if (row.tone !== 'error') deeds.left.push(row.asSaid)
}

/** The place goes to the newest error of the drawing in front that was not read, else to nothing. */
function placeToNewestError(said: Said): Said {
  const [newest] = said.rows.filter((row) => row.tone === 'error' && !row.read && row.order >= said.front).sort((a, b) => b.order - a.order)
  return { ...said, standing: newest ? { key: newest.key, id: newest.ids[newest.ids.length - 1], turn: -1, order: newest.order, undo: null, gaveUndo: false } : null }
}

/** Rule 13: no more than `ROWS_KEPT` rows; the oldest that was read goes first, one that was not read never. */
function capped(said: Said): Said {
  let rows = said.rows
  while (rows.length > ROWS_KEPT) {
    const [oldest] = rows.filter((row) => row.read && row.key !== said.standing?.key).sort((a, b) => a.order - b.order)
    if (!oldest) break
    rows = rows.filter((row) => row !== oldest)
  }
  return rows === said.rows ? said : { ...said, rows }
}

/** A message of the app was heard. */
export function heard(was: Said, h: Heard): Step {
  const deeds = noDeeds()
  const same = was.rows.find((row) => row.asSaid === h.asSaid && row.tone === h.tone)
  if (h.own) return [same ? withRow(was, same.key, { ids: [...same.ids, h.id], read: true }) : was, deeds]
  const order = was.order + 1
  let said: Said = { ...was, order, ...(h.turn === was.turn ? {} : { turn: h.turn, turnFrom: was.order, inTurn: [] }) }
  const standingRow = rowOf(said, said.standing?.key)
  // Rule 6: it says anew what the standing saying said, and takes its place and its row.
  const anew = !same && standingRow !== undefined && h.saysAnew(h.asSaid, standingRow.asSaid) ? standingRow : undefined
  const before = same ?? anew
  // Rule 7: an error is not read; another saying is read unless it never stands in sight (`turnEnded`).
  const read = h.tone !== 'error'
  const key = before?.key ?? said.nextKey
  if (before) said = withRow(said, key, { ids: [...before.ids, h.id].slice(-8), asSaid: h.asSaid, shown: h.shown, tone: h.tone, at: h.at, times: before.times + (anew ? 0 : 1), read, order })
  else said = { ...said, nextKey: key + 1, rows: [...said.rows, { key, ids: [h.id], asSaid: h.asSaid, shown: h.shown, tone: h.tone, at: h.at, times: 1, read, order }] }
  if (never(h.asSaid)) return [capped(said), deeds]
  if (!h.speaks) return [capped({ ...said, popped: [...said.popped.filter((one) => one.key !== key), { key, id: h.id, at: h.at, order, logged: h.logged }] }), deeds]
  said = { ...said, inTurn: [...said.inTurn, key], told: [...said.told, { n: order, key, words: h.shown, alert: h.tone === 'error' }].slice(-12) }
  // Rule 2: of the sayings of one turn the last error stands, else the last.
  const stands = said.standing
  const errorOfThisTurn = stands !== null && stands.turn === h.turn && stands.key !== key && rowOf(said, stands.key)?.tone === 'error'
  if (errorOfThisTurn && h.tone !== 'error') return [capped(said), deeds]
  if (stands && stands.key !== key) replaced(said, deeds)
  else if (stands && stands.id !== h.id) deeds.forget.push(stands.id)
  const undo = h.tone !== 'error' && h.stepped && namesUndo(h.asSaid, h.undoKey) ? h.past : null
  return [capped({ ...said, standing: { key, id: h.id, turn: h.turn, order, undo, gaveUndo: undo !== null, ...(h.action !== undefined && { action: h.action }) } }), deeds]
}

/** The turn of the last hearings has ended: a plain saying of it that does not stand never stood in sight, and is not read. */
export function turnEnded(said: Said): Said {
  if (said.inTurn.length === 0) return said
  const unseen = new Set(said.inTurn.filter((key) => key !== said.standing?.key))
  return { ...said, inTurn: [], rows: said.rows.map((row) => (unseen.has(row.key) && row.tone !== 'error' ? { ...row, read: false } : row)) }
}

/** The app took a message back, by its id in the store or by its words. */
export function takenBack(said: Said, back: { id?: number; words?: string }): Step {
  const deeds = noDeeds()
  const row = said.rows.find((one) => (back.id !== undefined ? one.ids.includes(back.id) : one.asSaid === back.words))
  if (!row) return [said, deeds]
  if (!row.read || row.tone !== 'error') deeds.left.push(row.asSaid)
  const next = { ...withRow(said, row.key, { read: true }), popped: said.popped.filter((one) => one.key !== row.key) }
  const stands = said.standing?.key === row.key
  const stood = stands && (back.id === undefined || said.standing?.id === back.id)
  // Heard again under a later id, it still stands, and the regions keep what the line keeps.
  if (stands && !stood) return [next, deeds]
  const untold = { ...next, told: next.told.filter((one) => one.key !== row.key) }
  return [stood ? placeToNewestError({ ...untold, standing: null }) : untold, deeds]
}

/** The history's steps changed: by an edit (`step` null), or by an undo or a redo. */
export function historyMoved(said: Said, past: unknown, step: 'undo' | 'redo' | null): Step {
  const deeds = noDeeds()
  const stands = said.standing
  if (!stands) return [said, deeds]
  if (step !== null && stands.gaveUndo) {
    replaced(said, deeds)
    return [placeToNewestError({ ...said, standing: null }), deeds]
  }
  if (stands.undo === null || stands.undo === past) return [said, deeds]
  // Its "Undo" has gone: forgotten in the store, so that the same deed done again is heard as new.
  deeds.forget.push(stands.id)
  return [{ ...said, standing: { ...stands, undo: null } }, deeds]
}

/** Another drawing came to the front in `turn`: what stood before that turn does not stand over it. */
export function anotherDrawing(said: Said, turn: number): Step {
  const deeds = noDeeds()
  const front = said.turn === turn ? said.turnFrom + 1 : said.order + 1
  if (!said.standing || said.standing.order >= front) return [{ ...said, front }, deeds]
  replaced(said, deeds)
  return [{ ...said, front, standing: null }, deeds]
}

const stillStands = (row: Row, at: number, now: number): boolean => (row.tone === 'error' ? !row.read : now - at < (readingTime(row.asSaid, row.tone) ?? 0))

/** The newest of `some` comes to the right, if it is newer than what stands there. */
function newestToTheRight(said: Said, some: Popped[], deeds: Deeds): Said {
  const [newest] = [...some].sort((a, b) => b.order - a.order)
  if (!newest || (said.standing !== null && said.standing.order >= newest.order)) return said
  const row = rowOf(said, newest.key)!
  if (said.standing && said.standing.key !== newest.key) replaced(said, deeds)
  // Told by the line only where the pop-ups' list was not on the page to tell it.
  const told = newest.logged ? said.told : [...said.told, { n: newest.order, key: newest.key, words: row.shown, alert: row.tone === 'error' }].slice(-12)
  return { ...said, told, standing: { key: newest.key, id: newest.id, turn: -1, order: newest.order, undo: null, gaveUndo: false } }
}

/** A crossing to the line, at `now`: what stood stands again; of what popped meanwhile and still stood, the newest comes to the right. */
export function crossedToLine(said: Said, now: number): Step {
  const deeds = noDeeds()
  const still = said.popped.filter((one) => {
    const row = rowOf(said, one.key)
    return row !== undefined && stillStands(row, one.at, now)
  })
  return [{ ...newestToTheRight(said, still, deeds), popped: [] }, deeds]
}

/** What the pop-ups hand over at a crossing: one the model never heard gets its row; the newest such comes to the right, if it is newer than what stands there. */
export function handedOver(was: Said, popups: readonly { id: number; asSaid: string; shown: string; tone: ToastTone; at: number }[]): Step {
  const deeds = noDeeds()
  let said = was
  const fresh: Popped[] = []
  for (const popup of popups) {
    if (said.rows.some((row) => row.ids.includes(popup.id) || (row.asSaid === popup.asSaid && row.tone === popup.tone))) continue
    const order = said.order + 1
    said = { ...said, order, nextKey: said.nextKey + 1, rows: [...said.rows, { key: said.nextKey, ids: [popup.id], asSaid: popup.asSaid, shown: popup.shown, tone: popup.tone, at: popup.at, times: 1, read: popup.tone !== 'error', order }] }
    // One brought back to be read again is a row and no more.
    if (popup.id > 0 && !never(popup.asSaid)) fresh.push({ key: said.nextKey - 1, id: popup.id, at: popup.at, order, logged: true })
  }
  const standsAt = rowOf(said, said.standing?.key)?.at ?? -Infinity
  return [capped(newestToTheRight(said, fresh.filter((one) => one.at > standsAt).sort((a, b) => a.at - b.at).slice(-1), deeds)), deeds]
}

/** The line stops speaking for good (the switch back; the line failed): an error that stands goes with the person, and where the line failed whatever stood within its reading time. */
export function stopsForGood(said: Said, failed: boolean, now: number): Step {
  const deeds = noDeeds()
  const row = rowOf(said, said.standing?.key)
  if (!said.standing || !row) return [said, deeds]
  if (row.tone !== 'error' && !(failed && now - row.at < (readingTime(row.asSaid, row.tone) ?? 0))) return [said, deeds]
  deeds.forget.push(said.standing.id)
  deeds.say.push({ message: row.asSaid, tone: row.tone })
  return [{ ...withRow(said, row.key, { read: true }), standing: null }, deeds]
}

/** A person read a row: its pop-up was pressed away (by the store's id), or the list was closed with it in it (every row). */
export function wasRead(said: Said, id?: number): Step {
  const deeds = noDeeds()
  const reads = (row: Row): boolean => !row.read && (id === undefined || row.ids.includes(id))
  for (const row of said.rows) if (reads(row) && row.tone === 'error') deeds.left.push(row.asSaid)
  const popped = id === undefined ? said.popped : said.popped.filter((one) => !rowOf(said, one.key)?.ids.includes(id))
  return [{ ...said, popped, rows: said.rows.map((row) => (reads(row) ? { ...row, read: true } : row)) }, deeds]
}

/** The rows that were not read, but for the one that stands: the number on "Said earlier". */
export function notRead(said: Said): Row[] {
  return said.rows.filter((row) => !row.read && row.key !== said.standing?.key).sort((a, b) => b.order - a.order)
}

/** The rows of "Said earlier": what was not read first, then the rest, each newest first. */
export function listed(said: Said): { unread: Row[]; rest: Row[] } {
  const unread = notRead(said)
  return { unread, rest: said.rows.filter((row) => !unread.includes(row)).sort((a, b) => b.order - a.order) }
}
