import { randomBytes } from 'node:crypto'
import { closeSync, constants, fstatSync, lstatSync, mkdirSync, openSync, readdirSync, readSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import type { Stats } from 'node:fs'
import path from 'node:path'
import { picturesRead } from '../../src/api/chatPictures.mjs'
import { CHAT_ID, CHAT_ID_SAID } from '../../src/api/atWork'
import { fileNamesRead } from '../../src/api/chatFiles'
import type { PictureCard } from '../../src/api/chatPictures.mjs'
import { isRecord } from '../../src/api/fields'
import { markKey, markWritten } from '../../src/model/formatMarks'
import { NAME } from '../../src/name.mjs'
import type { ActivityKind } from './activity'

/**
 * The keeper of chats (docs/agent.md, "The chats that are kept"): what was said in every chat about a diagram,
 * one file a chat in the workspace's folder `.chats`, so that a chat can be listed, read again and gone on with
 * after the server was started again, and deleted.
 *
 * - WHAT IS KEPT is what was said: each turn's message as it was typed, the agent's words, one line for each
 *   thing it did, and how the turn ended. The keeper is handed turns as the server says them (`SaidTurn`) and
 *   nothing else of a chat, so it has no way to keep the prompt, the diagram, the harness's stream, its session
 *   id or anything of the chat's working folder. A chat about a tutorial is never handed over.
 * - THE FILE: its first line is the chat's head, which is all a list reads; then one line a turn, oldest
 *   first, without `text` and `activity`, which `items` holds already (`saidAgain` makes the two again). It is
 *   written whole through a temporary file and a rename, and its name is made from the chat's id alone
 *   (`fileOf`).
 * - THE FOLDER is this user's alone (0700, each file 0600) and keeps itself out of git: the keeper writes
 *   `.gitignore` when it makes the folder and never again, so a person who wants the chats in git removes it.
 * - A KEPT FILE IS NEVER TRUSTED: a workspace folder may come from somebody else. A file that is no chat under
 *   its own name is passed over: never listed, read, removed or replaced. What is read is bounded and cut, and
 *   nothing in a file can start anything: no session id is written and none is read.
 * - A CHAT THAT COULD NOT BE WRITTEN (a workspace that is read-only for a time, a full disk) is remembered as it
 *   was handed over, and written when a write goes well again and when the server closes (`keepUnwritten`).
 *   Until then `list` says why, and how many chats wait.
 * - Every step is done when it returns (the files are read and written in place), so a chat has one writer,
 *   and no read meets half a write.
 */

/** What a chat's id looks like, and that rule in words: said in src/api/atWork.ts, which the page reads too. */
export { CHAT_ID, CHAT_ID_SAID }

/** How many chats a workspace keeps: keeping one more removes the one touched longest ago. */
export const KEPT_CHATS = 200
/** How many turns of a chat are kept: the last ones, as many as the server holds of a chat. */
export const KEPT_TURNS = 200
/** How large a chat's file gets: past it the oldest turns leave the file, and a turn that is larger alone is cut. */
export const KEPT_BYTES = 1024 * 1024

const CHATS_FOLDER = '.chats'
const VERSION = 1
/** Where a head ends at the latest: a list reads this much of each file and no more. */
const HEAD_BYTES = 8192
/** How much of a chat's first message its head keeps. */
const MOST_FIRST = 200
/** How long a name in a head or a turn may be: a diagram's, an agent's, a model's. */
const MOST_NAME = 200
/** How many turns a head is believed to count: far more than a chat has, and every turn after it still gets a number of its own. */
const MOST_COUNTED = 1_000_000_000
/** How a turn ends that was too long to keep whole. */
const TOO_LONG = '\n\n(The rest was too long to keep.)'
const CHAT_FILE = /^chat-[a-z0-9_+-]+\.jsonl$/
/** A file the keeper writes a chat into before it takes the chat's name; the chat's file name is its first group. */
const TEMPORARY = /^\.(chat-[a-z0-9_+-]+\.jsonl)\.[0-9a-f]{12}\.tmp$/
/** Control characters that are no white space: nothing that was said needs one, and a terminal or a page may act on one. */
const CONTROL_CHARACTER = /[^\P{Cc}\s]/gu
const ISO_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/
/** Every kind a line of activity may have. activity.ts has them as a type alone: this stops compiling when the two differ. */
const KINDS: Record<ActivityKind, true> = { read: true, add: true, change: true, remove: true, view: true, agent: true, other: true }

/** One thing a turn produced, in the order it came. */
export type KeptItem = { type: 'text'; text: string } | { type: 'activity'; line: string; kind: ActivityKind; /** The id of the diagram the thing made, where it made one. */ diagram?: string }

/** The most of a diagram's id that is read back: an id of the workspace has 80 characters at the most. */
const ID_BYTES = 80

/** A turn as the server says it in a chat's record (`describeTurn` of index.ts). */
export interface SaidTurn {
  turn: number
  message: string
  /** The cards of the pictures the message came with, where it had some: each one's kind and size, and nothing that names a place. */
  pictures?: PictureCard[]
  /** The names of the files the message is about, where it names some, in the order of the request: a name and never a path. */
  fileNames?: string[]
  harness: string
  harnessName: string
  model?: string
  modelName?: string
  effort?: string
  effortName?: string
  text: string
  activity: Array<{ line: string; kind: ActivityKind }>
  items: KeptItem[]
  error?: string
  done: boolean
  ok?: boolean
  stopped?: boolean
  startedAt: string
  endedAt?: string
}

/** A chat about a diagram as the server holds it: what the keeper is handed, and all it ever sees of a chat. */
export interface LiveChat {
  chatId: string
  diagram: string
  /** The name the workspace had for that diagram when the server last read it, where a turn of the chat started or ended; null where it has not. */
  diagramName: string | null
  /** The id that diagram's own file had then (the document's `id`); null where the server has not read it. */
  document: string | null
  /** Its turns, oldest first and at least one; the last may still be working. */
  turns: SaidTurn[]
}

/** What a list says of a chat, and what the head of its file holds. */
export interface ChatFacts {
  chatId: string
  diagram: string
  /** The name the workspace had for the diagram when the chat's last turn ended: an id is a slug another diagram may take later. */
  diagramName: string
  /** The id of the diagram's own file then, which a diagram made later under the same workspace id does not have. Left out for a chat that was kept before this id was. */
  document?: string
  /** The first words of the chat's first message, set once: the server holds the last 200 turns of a chat. */
  first: string
  startedAt: string
  /** When its last turn ended; null while its first turn is still working. */
  endedAt: string | null
  /** How many turns the chat has had. */
  turns: number
  /** What answered last. */
  harnessName: string
}

export interface KeptChat {
  facts: ChatFacts
  turns: SaidTurn[]
}

export interface ChatList {
  /** The chat touched last first. */
  chats: Array<ChatFacts & { running: boolean }>
  most: number
  /** The full path of the folder the chats are kept in. */
  folder: string
  /** Why chats are not being kept right now; left out while they are. It stands for as long as a chat is unwritten. */
  problem?: string
  /** How many chats are not in their files as the server last said them: their last write failed. Left out when none is. */
  unwritten?: number
}

/** How a removal went. */
export interface Removal {
  /** True when the chat's file was there and is gone. */
  gone: boolean
  /** Why its file is still there, where the folder did not let it go; left out everywhere else. */
  problem?: string
}

export interface Keeper {
  /** Writes a chat's file anew from its turns that are over, and after it every chat that could not be written before. Never throws: a chat that cannot be kept lives on in the server's memory, and `list` says why. */
  keep: (chat: LiveChat) => void
  /** Writes the chats that could not be written, where the folder lets it now. For the server's close: nothing would write them after it. */
  keepUnwritten: () => void
  /** The chat kept under this id, or null where the keeper has none it can read. Loads nothing anywhere. */
  read: (chatId: string) => KeptChat | null
  /** Every kept chat and every chat the server holds, each once. Reads the first line of each file and no more. */
  list: (live: LiveChat[]) => ChatList
  /** Removes a chat's file and what was half written of it; what could not be written of it is never written. */
  remove: (chatId: string) => Removal
  /** Removes every chat's file and everything half written. Gives the ids of the chats that went. */
  removeAll: () => string[]
}

/** True for what may name a diagram of the workspace: in a turn's request, and so in a kept chat's head. */
export function namesDiagram(value: unknown): value is string {
  return typeof value === 'string' && value !== '' && value.length <= 120
}

/**
 * A chat's id as a name on a disk, made from the id and from nothing else: a capital letter is written as "+" and
 * its small letter, so that two ids never give one name on a disk that ignores case.
 */
export function nameOnDisk(chatId: string): string {
  return chatId.replace(/[A-Z]/g, (letter) => `+${letter.toLowerCase()}`)
}

/** The name of a chat's file: its name on a disk, with "chat-" in front, which keeps every name clear of the ones a system reserves for itself. */
export function fileOf(chatId: string): string {
  return `chat-${nameOnDisk(chatId)}.jsonl`
}

/** What a turn said and did, made again from its items in their order. */
export function saidAgain(items: KeptItem[]): Pick<SaidTurn, 'text' | 'activity'> {
  return {
    text: items.flatMap((item) => (item.type === 'text' ? [item.text] : [])).join(''),
    activity: items.flatMap((item) => (item.type === 'activity' ? [{ line: item.line, kind: item.kind }] : [])),
  }
}

const bytes = (text: string): number => Buffer.byteLength(text)

/** What a cut left, without the first half of a pair at its end: a list or a page would show a broken character there. */
const whole = (cut: string): string => cut.replace(/[\uD800-\uDBFF]$/, '')

/**
 * Words read from a file or kept in a head: a string without control characters, cut at `most`; nothing for
 * anything else. Only a cut is made whole: what an agent said comes in parts, and a part may end where the next
 * one goes on with the second half of a pair.
 */
function words(value: unknown, most: number): string {
  if (typeof value !== 'string') return ''
  const clean = value.replace(CONTROL_CHARACTER, '')
  return clean.length > most ? whole(clean.slice(0, most)) : clean
}

/** A diagram's own id among a chat's facts, cut and cleaned as every word of a head is; nothing where there is none. */
function documentOf(value: unknown): Pick<ChatFacts, 'document'> {
  const document = words(value, MOST_NAME)
  return document === '' ? {} : { document }
}

/**
 * What a list says of a chat, from its turns (at least one). `earlier` is what the chat's file said of it before:
 * where the chat's first turn is no longer among `turns`, its first words and its start stand as they were kept,
 * and where the diagram is gone it keeps the name and the document's id it had.
 */
export function factsOf(chat: LiveChat, turns: SaidTurn[], earlier: ChatFacts | null): ChatFacts {
  const first = turns[0]
  const last = turns[turns.length - 1]
  const begun = first.turn > 1 && earlier !== null ? earlier : { first: words(first.message, MOST_FIRST), startedAt: first.startedAt }
  const sameBefore = earlier !== null && earlier.diagram === chat.diagram ? earlier : null
  return {
    chatId: chat.chatId,
    diagram: chat.diagram,
    diagramName: words(chat.diagramName ?? sameBefore?.diagramName ?? chat.diagram, MOST_NAME),
    ...documentOf(chat.document ?? sameBefore?.document),
    first: begun.first,
    startedAt: begun.startedAt,
    endedAt: turns.findLast((turn) => turn.endedAt !== undefined)?.endedAt ?? null,
    turns: last.turn,
    harnessName: words(last.harnessName, MOST_NAME),
  }
}

/** A turn's line: the turn as the server says it, without what its items hold already. */
function lineOf(turn: SaidTurn): string {
  return JSON.stringify({ ...turn, text: undefined, activity: undefined })
}

/** How many bytes a string takes inside a line. */
const inLine = (text: string): number => bytes(JSON.stringify(text)) - 2

/** The longest beginning of `text` that takes at most `room` bytes in a line, found by shrinking it in proportion; never half of a pair. */
function beginning(text: string, room: number): string {
  let kept = text
  for (let takes = inLine(kept); takes > room && kept !== ''; takes = inLine(kept)) {
    kept = kept.slice(0, Math.max(0, Math.floor((kept.length * Math.max(room, 0)) / takes) - 1))
  }
  return whole(kept)
}

/** A turn's line in at most `most` bytes: a turn that is longer keeps the beginning of what the agent said and did, and says that the rest went. */
function fitted(turn: SaidTurn, most: number): string {
  const line = lineOf(turn)
  if (bytes(line) <= most) return line
  const rest: KeptItem = { type: 'text', text: TOO_LONG }
  // The message stands as it was typed unless it alone is too long for the line.
  const message = beginning(turn.message, most - bytes(lineOf({ ...turn, message: '', items: [rest] })))
  let room = most - bytes(lineOf({ ...turn, message, items: [rest] }))
  const items: KeptItem[] = []
  for (const item of turn.items) {
    const takes = bytes(JSON.stringify(item)) + 1
    if (takes > room) {
      const said = item.type === 'text' ? beginning(item.text, room - (takes - inLine(item.text))) : ''
      if (said !== '') items.push({ type: 'text', text: said })
      break
    }
    items.push(item)
    room -= takes
  }
  return lineOf({ ...turn, message, items: [...items, rest] })
}

/**
 * The text of a chat's file: its head, then its turns that are over, oldest first, in at most `KEPT_BYTES`. The
 * last turn is always there (cut where it is too long alone); the ones before it as far back as there is room,
 * so the oldest leave first. The head's `turns` still counts them.
 */
export function chatText(facts: ChatFacts, turns: SaidTurn[]): string {
  const head = JSON.stringify({ [markWritten('chat')]: VERSION, ...facts })
  let room = KEPT_BYTES - bytes(head) - 1
  const lines: string[] = []
  for (const turn of turns.slice(-KEPT_TURNS).reverse()) {
    const line = lines.length === 0 ? fitted(turn, room - 1) : lineOf(turn)
    const takes = bytes(line) + 1
    if (takes > room) break
    lines.unshift(line)
    room -= takes
  }
  return `${[head, ...lines].join('\n')}\n`
}

function parsed(line: string): unknown {
  try {
    return JSON.parse(line) as unknown
  } catch {
    return undefined
  }
}

/**
 * A file's own time, for what its head and its turns do not say. One that lies ahead of now gives way to the
 * earliest time there is, which stays where it is: now would read "just now" at every listing and stand first
 * in the list for ever.
 */
function ownTime(fileTime: number, now: number): string {
  return new Date(fileTime <= now ? fileTime : 0).toISOString()
}

/** A time read from a file: as it stands when it is an ISO time that is not later than now, else `instead`. */
function timeRead(value: unknown, instead: string, now: number): string {
  if (typeof value !== 'string' || !ISO_TIME.test(value)) return instead
  const at = Date.parse(value)
  return Number.isNaN(at) || at > now ? instead : new Date(at).toISOString()
}

/**
 * What the beginning of a file says of a chat, or null where its first line is no head of a chat that lies under
 * `name`: a line that does not end within `HEAD_BYTES`, another version, an id that is none, an id that gives
 * another file's name (a planted head that names another chat would make two rows of one id, and a delete on the
 * planted row would remove the real chat's file), a diagram that is none. Everything else of it is cut and
 * cleaned, and what it does not know is not read: a time that is no time, or lies ahead, gives way to the file's
 * own (`ownTime`), and a count of turns that no chat reaches to the lines read (`chatRead`).
 */
export function headRead(text: string, name: string, fileTime: number, now: number): ChatFacts | null {
  const end = text.indexOf('\n')
  const head = end >= 0 && bytes(text.slice(0, end)) < HEAD_BYTES ? parsed(text.slice(0, end)) : undefined
  const key = markKey('chat', head)
  if (!isRecord(head) || key === undefined || head[key] !== VERSION) return null
  const { chatId, diagram, turns } = head
  if (typeof chatId !== 'string' || !CHAT_ID.test(chatId) || fileOf(chatId) !== name || !namesDiagram(diagram)) return null
  const own = ownTime(fileTime, now)
  return {
    chatId,
    diagram,
    diagramName: words(head.diagramName, MOST_NAME) || diagram,
    ...documentOf(head.document),
    first: words(head.first, MOST_FIRST),
    startedAt: timeRead(head.startedAt, own, now),
    endedAt: timeRead(head.endedAt, own, now),
    turns: typeof turns === 'number' && Number.isInteger(turns) && turns >= 1 && turns <= MOST_COUNTED ? turns : 1,
    harnessName: words(head.harnessName, MOST_NAME),
  }
}

function itemRead(value: unknown): KeptItem[] {
  if (!isRecord(value)) return []
  const said = words(value.type === 'text' ? value.text : value.line, KEPT_BYTES)
  if (said === '') return []
  if (value.type === 'text') return [{ type: 'text', text: said }]
  if (value.type !== 'activity') return []
  const made = words(value.diagram, ID_BYTES)
  return [{ type: 'activity', line: said, kind: typeof value.kind === 'string' && Object.hasOwn(KINDS, value.kind) ? (value.kind as ActivityKind) : 'other', ...(made === '' ? {} : { diagram: made }) }]
}

/** What a turn was asked with, where its line names one: the id and the name a person reads. */
function chosenRead(kept: Record<string, unknown>, kind: 'model' | 'effort'): Partial<SaidTurn> {
  const id = words(kept[kind], MOST_NAME)
  return id === '' ? {} : { [kind]: id, [`${kind}Name`]: words(kept[`${kind}Name`], MOST_NAME) || id }
}

/** One line of a file as the turn it holds: over, numbered by the reader, every word of it cut and cleaned, and no field read that is not a turn's. */
function turnRead(kept: Record<string, unknown>, turn: number, own: string, now: number): SaidTurn {
  const items = (Array.isArray(kept.items) ? kept.items : []).flatMap(itemRead)
  const error = words(kept.error, KEPT_BYTES)
  const pictures = picturesRead(kept.pictures)
  const fileNames = fileNamesRead(kept.fileNames)
  return {
    turn,
    message: words(kept.message, KEPT_BYTES),
    ...(pictures.length > 0 ? { pictures } : {}),
    ...(fileNames.length > 0 ? { fileNames } : {}),
    harness: words(kept.harness, MOST_NAME),
    harnessName: words(kept.harnessName, MOST_NAME),
    ...chosenRead(kept, 'model'),
    ...chosenRead(kept, 'effort'),
    ...saidAgain(items),
    items,
    ...(error !== '' ? { error } : {}),
    done: true,
    ok: kept.ok === true,
    ...(kept.stopped === true ? { stopped: true } : {}),
    startedAt: timeRead(kept.startedAt, own, now),
    endedAt: timeRead(kept.endedAt, own, now),
  }
}

/**
 * The chat a file's text holds, or null where its first line is no head of a chat under `name`. At most the last
 * `KEPT_TURNS` lines that hold a turn are read; the turns are numbered from the head's count down, as the file
 * holds the last ones of the chat, and the count is never under the lines read.
 */
export function chatRead(text: string, name: string, fileTime: number, now: number): KeptChat | null {
  const facts = headRead(text, name, fileTime, now)
  if (facts === null) return null
  // A line holds a turn when it holds what a person asked: anything else is no turn of a chat.
  const lines = text.split('\n').slice(1).flatMap((line) => {
    const held = parsed(line)
    return isRecord(held) && typeof held.message === 'string' ? [held] : []
  })
  const last = lines.slice(-KEPT_TURNS)
  const count = Math.max(facts.turns, last.length)
  const own = ownTime(fileTime, now)
  return { facts: { ...facts, turns: count }, turns: last.map((line, at) => turnRead(line, count - (last.length - 1 - at), own, now)) }
}

/**
 * The system's reason for a write or a removal that failed, in its plain words: "permission denied". Without the
 * code in front and the call and the path behind, in both forms the system says them: "EACCES: permission denied,
 * open '…'" for a write, "EACCES, Permission denied: '…'" for a removal.
 */
export function reasonOf(error: unknown): string {
  const said = error instanceof Error ? error.message : String(error)
  const plain = said.replace(/^[A-Z0-9_]+[:,] /, '').replace(/(, \w+( '.*')?|: '.*')$/s, '')
  return plain.charAt(0).toLowerCase() + plain.slice(1)
}

/**
 * The beginning of a file, at most `most` bytes of it, with the file's own time; null where it is no plain file
 * that can be read. Never through a link (what lies outside the folder is not read), and never waiting for what
 * is no file: a pipe laid there would hold the whole server. The file's own time is when it was last written,
 * or when it came to be as it is on this disk where that is earlier: a time of writing that was set by hand, or
 * came from a machine whose clock ran ahead, is then no later than the file's arrival here.
 */
function beginningOf(file: string, most: number): { text: string; time: number } | null {
  let handle: number | null = null
  try {
    handle = openSync(file, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0))
    const stat = fstatSync(handle)
    if (!stat.isFile()) return null
    const buffer = Buffer.alloc(Math.min(stat.size, most))
    return { text: buffer.toString('utf8', 0, readSync(handle, buffer, 0, buffer.length, 0)), time: Math.min(stat.mtimeMs, stat.ctimeMs) }
  } catch {
    return null
  } finally {
    if (handle !== null) closeSync(handle)
  }
}

/** What lies at a path, a link taken for itself and never followed; nothing where nothing lies there, or where it cannot be looked at. */
function lookAt(file: string): Stats | undefined {
  try {
    return lstatSync(file, { throwIfNoEntry: false })
  } catch {
    return undefined
  }
}

/** When a chat was last touched, to put the chats in order. */
const touched = (facts: ChatFacts): number => Date.parse(facts.endedAt ?? facts.startedAt)

/**
 * The keeper of the chats of the workspace in `dir`. `working` says whether an agent is working in a chat right
 * now: such a chat's file never makes room for another.
 */
export function createKeeper(dir: string, working: (chatId: string) => boolean): Keeper {
  const folder = path.join(dir, CHATS_FOLDER)
  /** The last failure to write, as one sentence, until a write goes well that leaves no chat unwritten. */
  let problem: string | null = null
  /** The chats whose last write failed, each as it was handed over then; the one that failed longest ago first. */
  const unwritten = new Map<string, LiveChat>()
  let swept = false

  const cannotWrite = (error: unknown): string => `The folder “${CHATS_FOLDER}” of the workspace could not be written: ${reasonOf(error)}.`

  /** True where the folder is there as a folder of its own: a link to another place is none, nothing is read or written through one. */
  const folderThere = (): boolean => lookAt(folder)?.isDirectory() === true

  /** Removes a file of the folder. False, with the reason kept, where the folder does not let it go. */
  const drop = (name: string): boolean => {
    try {
      rmSync(path.join(folder, name))
      return true
    } catch (error) {
      problem = cannotWrite(error)
      return false
    }
  }

  /** The names in the folder; none where it is not there. The first time, what a server that was killed left half written goes. */
  const names = (): string[] => {
    let all: string[]
    try {
      all = folderThere() ? readdirSync(folder) : []
    } catch {
      return []
    }
    if (swept) return all
    swept = true
    return all.filter((name) => !(TEMPORARY.test(name) && drop(name)))
  }

  /** What lies under a chat file's name: nothing, that chat, or something the keeper leaves alone. */
  const found = (name: string): ChatFacts | 'none' | 'other' => {
    const file = path.join(folder, name)
    if (!folderThere() || lookAt(file) === undefined) return 'none'
    const start = beginningOf(file, HEAD_BYTES)
    return (start && headRead(start.text, name, start.time, Date.now())) ?? 'other'
  }

  /** Every chat the folder keeps, by its file's name. */
  const kept = (): Array<{ name: string; facts: ChatFacts }> =>
    names().flatMap((name) => {
      const facts = CHAT_FILE.test(name) ? found(name) : 'other'
      return typeof facts === 'string' ? [] : [{ name, facts }]
    })

  /** Makes the folder, for this user alone and out of git, where it is not there. Throws where it cannot be this keeper's. */
  const makeFolder = (): void => {
    const there = lookAt(folder)
    if (there === undefined) {
      mkdirSync(folder, { mode: 0o700 })
      writeFileSync(path.join(folder, '.gitignore'), '*\n', { mode: 0o600, flag: 'wx' })
    } else if (!there.isDirectory()) throw new Error('a file or a link stands in its place')
  }

  /** Writes a chat's file whole: a temporary file of this user's alone, then a rename, so that no reader sees half of it. */
  const lay = (name: string, text: string): void => {
    const temporary = `.${name}.${randomBytes(6).toString('hex')}.tmp`
    try {
      writeFileSync(path.join(folder, temporary), text, { mode: 0o600, flag: 'wx' })
      renameSync(path.join(folder, temporary), path.join(folder, name))
    } catch (error) {
      rmSync(path.join(folder, temporary), { force: true })
      throw error
    }
  }

  /** Holds the folder to `KEPT_CHATS`: the chats touched longest ago go, never the one just written and never one an agent is working in. */
  const makeRoom = (written: string): void => {
    const all = kept()
    const spare = all.filter(({ name, facts }) => name !== written && !working(facts.chatId)).sort((a, b) => touched(a.facts) - touched(b.facts))
    for (const { name } of spare.slice(0, Math.max(0, all.length - KEPT_CHATS))) drop(name)
  }

  /**
   * Remembers a chat that could not be written, with the reason. No more of them than the folder would keep: past
   * that the one that failed longest ago gives way, as the file touched longest ago would.
   */
  const notWritten = (chat: LiveChat, why: string): false => {
    problem = why
    unwritten.delete(chat.chatId)
    unwritten.set(chat.chatId, chat)
    if (unwritten.size > KEPT_CHATS) unwritten.delete([...unwritten.keys()][0])
    return false
  }

  /** Writes a chat's file anew from its turns that are over. False, with the chat remembered as unwritten, where it could not be. */
  const write = (chat: LiveChat): boolean => {
    const name = fileOf(chat.chatId)
    try {
      makeFolder()
      const earlier = found(name)
      if (earlier === 'other') return notWritten(chat, `A file in “${CHATS_FOLDER}” that ${NAME.display} did not write stands where a chat would be kept: ${name}.`)
      const over = chat.turns.filter((turn) => turn.done)
      lay(name, chatText(factsOf(chat, over, earlier === 'none' ? null : earlier), over))
      unwritten.delete(chat.chatId)
      if (unwritten.size === 0) problem = null
      if (earlier === 'none') makeRoom(name)
      return true
    } catch (error) {
      return notWritten(chat, cannotWrite(error))
    }
  }

  const keepUnwritten = (): void => {
    for (const chat of [...unwritten.values()]) write(chat)
  }

  return {
    keep(chat) {
      // A write that goes well says that the folder can be written again: what waited is written with it.
      if (write(chat)) keepUnwritten()
    },

    keepUnwritten,

    read(chatId) {
      if (!folderThere()) return null
      const name = fileOf(chatId)
      const start = beginningOf(path.join(folder, name), KEPT_BYTES)
      return start && chatRead(start.text, name, start.time, Date.now())
    },

    list(live) {
      const rows = new Map(kept().map(({ facts }) => [facts.chatId, { ...facts, running: false }]))
      // What the server holds of a chat is later than its file: a turn may be working, or the file could not be written.
      for (const chat of live) rows.set(chat.chatId, { ...factsOf(chat, chat.turns, rows.get(chat.chatId) ?? null), running: !chat.turns[chat.turns.length - 1].done })
      const chats = [...rows.values()].sort((a, b) => Number(b.running) - Number(a.running) || touched(b) - touched(a) || a.chatId.localeCompare(b.chatId))
      return { chats, most: KEPT_CHATS, folder, ...(problem !== null ? { problem } : {}), ...(unwritten.size > 0 ? { unwritten: unwritten.size } : {}) }
    },

    remove(chatId) {
      const name = fileOf(chatId)
      unwritten.delete(chatId)
      const there = typeof found(name) !== 'string'
      const gone = there && drop(name)
      const stays = there && !gone && problem !== null ? { problem } : {}
      for (const other of names()) if (TEMPORARY.exec(other)?.[1] === name) drop(other)
      return { gone, ...stays }
    },

    removeAll() {
      unwritten.clear()
      const gone = kept().flatMap(({ name, facts }) => (drop(name) ? [facts.chatId] : []))
      for (const name of names()) if (TEMPORARY.test(name)) drop(name)
      return gone
    },
  }
}
