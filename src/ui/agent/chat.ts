import { stepsWords } from '../../api/agentAnswer'
import { CHAT_BEGAN } from '../../api/chatBegan'
import type { ChatBegan } from '../../api/chatBegan'
import type { PictureCard } from '../../api/chatPictures.mjs'
import type { AgentChatRecord, AgentEvent, AgentTurnPart } from '../../remote/agent'
import { answeredBy, folderInBrief, withPictures, WORKS_IN_NONE, worksIn, worksInAnother } from './words'

/**
 * A chat with an agent as the panel shows it, and how the server's events change it. Pure: nothing here talks
 * to the server or to the stores (that is `store.ts`), so the whole life of a turn can be tested with a
 * scripted stream.
 */

export interface ActivityLine {
  line: string
  kind: string
  /** The id of the diagram this made, where the server named it: the line offers to open it. */
  diagram?: string
}

/** What a turn produced, in the order it happened: stretches of text, and runs of things the agent did. */
export type TurnItem = { type: 'text'; text: string } | { type: 'activity'; lines: ActivityLine[] }

/**
 * - sending: the message is on its way to the server
 * - working: the agent has it
 * - done:    the agent finished
 * - stopped: the person stopped it
 * - failed:  it could not be sent, or the agent ran into a problem (`error` says what)
 */
export type TurnStatus = 'sending' | 'working' | 'done' | 'stopped' | 'failed'

/**
 * A picture that went with a message: its card, and `data`, the data address this tab sent, kept only while the
 * turn is the chat's last (the one turn that can be asked again). Without it the picture is asked of the server.
 */
export interface TurnPicture extends PictureCard {
  data?: string
}

export interface ChatTurn {
  /** A name of our own, stable from the moment the message is sent (the server's name comes later). */
  key: string
  /** The server's name for the turn; null until it has answered. */
  id: string | null
  /** What the person asked. Empty for a turn that was started elsewhere and is only being followed. */
  message: string
  /** The pictures the message came with, in order, where it had some. */
  pictures?: TurnPicture[]
  /** The names of the files the message went with, where it had some: names alone, never where a file lies. */
  fileNames?: readonly string[]
  /**
   * The stretches of the message that the app wrote into the message box: named again when the message is asked
   * again. Only a turn this page sent holds them: of one that came back from the server nobody knows them any more.
   */
  suggested?: readonly string[]
  /** True once the server took a copy of this message that "Try again" under it sent: the message went, and its row offers it no more. */
  sentAgain?: true
  items: TurnItem[]
  status: TurnStatus
  error: string | null
  /** The agent the turn was sent to, by name. Null for a turn that is only followed, until the server says. */
  harness: string | null
  /** The model and the effort it was asked with, by name; null for "as it is set up". */
  model: string | null
  effort: string | null
  startedAt: number
  /** When the last sign of life arrived (the start, or the latest event). */
  activeAt: number
  /** The highest event number seen, when the server numbers its events. */
  seq: number
  /**
   * True for a turn that was ended here, without the server's word (the server stopped answering, or never
   * confirmed a stop). The agent may be running still: when the server says so, the turn comes back.
   */
  unconfirmed: boolean
  /** True when the person asked for the stop. A turn can also be stopped by the server shutting down. */
  stopAsked: boolean
  /** How the agent took the chat up for this turn, where the server said so at the turn's start. */
  began?: ChatBegan
}

/** A line of the app's own in a conversation: not the person's, not the agent's, and never sent. */
export interface AppLine {
  key: string
  /** How many turns stood before it: it is shown after that many. */
  after: number
  text: string
  /** The line with the path it cut in its middle said whole, for a resting pointer and a screen reader; left out where the line cut nothing. */
  whole?: string
  /** It says something that came about by the person's own doing (a task they did themselves). */
  byPerson: boolean
  /**
   * On a line of the folder that was laid before the server said how the agent takes the chat up: the turn it
   * stands above (by its key), the folder as it was sent, and whether this page would say by itself that the
   * agent is told the chat again. While that turn has said nothing, the line is not shown (`saidAfter`).
   */
  waits?: { turn: string; folder: string; told: boolean }
}

export interface Chat {
  /** Made up here; the server keeps the chat under it. */
  chatId: string
  /** What the chat is about: the workspace diagram's id, or the key of the tutorial's chat (`TUTORIAL_CHAT` of ./store). */
  diagram: string
  turns: ChatTurn[]
  /** The app's own lines, in the order they were said; left out while it has said nothing. */
  said?: AppLine[]
  /**
   * The folder this page sent with the chat's last turn that the server took, as written; null for none. Left out
   * where the page does not know: a chat that was brought back after a reload, taken up from History or only
   * followed, until the server takes a message of this page in it.
   */
  folder?: string | null
}

let keys = 0

function nextKey(): string {
  keys += 1
  return `t${keys}`
}

export function emptyChat(chatId: string, diagram: string): Chat {
  return { chatId, diagram, turns: [] }
}

/**
 * Adds a line of the app's own after the turns the chat has now; `byPerson` where it says something the person
 * did themselves. `after`: after so many turns instead, which is above the turn that stands there.
 */
export function appSaid(chat: Chat, text: string, byPerson = false, after = chat.turns.length, whole?: string): Chat {
  return { ...chat, said: [...(chat.said ?? []), { key: nextKey(), after, text, byPerson, ...(whole === undefined ? {} : { whole }) }] }
}

/** A turn that is working and has said nothing yet: no event of it has come. */
function unheard(turn: ChatTurn | undefined): boolean {
  return turn !== undefined && isWorking(turn) && turn.seq === 0 && turn.items.length === 0 && turn.began === undefined
}

/**
 * The line that says where the agent works from a message on; `told`: and that it is told the last part of the
 * chat again. A long path is cut in its middle for the eyes (three lines of it do not fit under the header of a
 * low window with a question and its answer), and the line is kept whole beside it.
 */
function worksInLine(folder: string, told: boolean): Pick<AppLine, 'text' | 'whole'> {
  const say = told ? worksInAnother : worksIn
  const text = say(folderInBrief(folder))
  const whole = say(folder)
  return whole === text ? { text } : { text, whole }
}

/**
 * The line of the folder that waited for the first word of the turn `key` waits no more. `began`: that word,
 * where it came: the line follows it. Without one the line stays as this page knows.
 */
function waitedFor(chat: Chat, key: string, began?: ChatBegan): Chat {
  if (!chat.said?.some((line) => line.waits?.turn === key)) return chat
  const said = chat.said.map((line): AppLine => {
    if (line.waits?.turn !== key) return line
    const told = began === undefined ? line.waits.told : began === CHAT_BEGAN.told
    return { key: line.key, after: line.after, byPerson: line.byPerson, ...worksInLine(line.waits.folder, told) }
  })
  return { ...chat, said }
}

/**
 * The server took the turn `key`, which this page sent with the folder `sent` (as written; null for none). Where
 * that is another folder than the chat's last, or a folder in a chat whose last folder the page does not know (a
 * chat's first turn, the first after a reload or in a chat taken up, turns that were only followed), a line of
 * the app's own says above the turn's message that the agent works there from this message on. Whether the agent
 * is told the last part of the chat again is the server's to know: the line follows the word that the turn began
 * with. `waits`: this server says that word at the start of every turn, so the line waits for it, and is not
 * shown until the turn has said something. Where no word comes the page says what it knows: told again after a
 * folder it knows, and plainly where it knows none. No folder after a folder is always told again, and no folder
 * says nothing where the page knows none. Never before the server took the turn: nothing is said of a folder as
 * a fact until then.
 */
export function tookFolder(chat: Chat, key: string, sent: string | null, waits = false): Chat {
  const index = chat.turns.findIndex((turn) => turn.key === key)
  if (index < 0) return chat
  if (sent === (chat.folder ?? null)) return { ...chat, folder: sent }
  if (sent === null) return { ...appSaid(chat, WORKS_IN_NONE, false, index), folder: sent }
  const told = chat.folder !== undefined
  const line: AppLine = { key: nextKey(), after: index, byPerson: false, ...worksInLine(sent, told), waits: { turn: key, folder: sent, told } }
  const next = { ...chat, said: [...(chat.said ?? []), line], folder: sent }
  const turn = chat.turns[index]
  return waits && unheard(turn) ? next : waitedFor(next, key, turn.began)
}

/** The app's own lines that stand after so many turns. A line of the folder that still waits for its turn's first word is not among them. */
export function saidAfter(chat: Chat, turns: number): AppLine[] {
  const stillWaits = ({ waits }: AppLine): boolean => waits !== undefined && unheard(chat.turns.find((turn) => turn.key === waits.turn))
  return (chat.said ?? []).filter((line) => line.after === turns && !stillWaits(line))
}

/**
 * Whether the last thing in the conversation is a line of the app's own about something the person did
 * themselves: the app has spoken since they last wrote, and what it said last is their doing.
 */
export function personDidLast(chat: Chat | null | undefined): boolean {
  return chat !== null && chat !== undefined && saidAfter(chat, chat.turns.length).at(-1)?.byPerson === true
}

/** True while the chat's last message is one no server has taken: refused and waiting for "Try again", or on its way. */
export function lastWaitsToBeTaken(chat: Chat | null | undefined): boolean {
  const last = chat?.turns[chat.turns.length - 1]
  return last !== undefined && last.id === null && (last.status === 'failed' || last.status === 'sending')
}

export function isWorking(turn: ChatTurn | undefined): boolean {
  return turn !== undefined && (turn.status === 'sending' || turn.status === 'working')
}

/** The turn the agent is on right now, if any. */
export function workingTurn(chat: Chat | null | undefined): ChatTurn | undefined {
  const last = chat?.turns[chat.turns.length - 1]
  return isWorking(last) ? last : undefined
}

/**
 * Adds the person's message as a new turn that is on its way to the server. `harness`, `model` and `effort` are
 * the names of what it is sent to: the turn keeps them, so that its row can say what answered. `pictures` go
 * with the message, each with its bytes; the turns before it let the bytes of theirs go, so that a chat holds one
 * message's pictures however long it is. `suggested`: the stretches of the message that the app wrote.
 */
export function beginTurn(chat: Chat, message: string, now: number, harness: string | null = null, model: string | null = null, effort: string | null = null, pictures: readonly TurnPicture[] = [], suggested: readonly string[] = [], fileNames: readonly string[] = []): Chat {
  const turn: ChatTurn = {
    key: nextKey(),
    id: null,
    message,
    ...(pictures.length > 0 ? { pictures: pictures.map(({ type, bytes, data }) => ({ type, bytes, ...(data === undefined ? {} : { data }) })) } : {}),
    ...(fileNames.length > 0 ? { fileNames } : {}),
    suggested,
    items: [],
    status: 'sending',
    error: null,
    harness,
    model,
    effort,
    startedAt: now,
    activeAt: now,
    seq: 0,
    unconfirmed: false,
    stopAsked: false,
  }
  return { ...chat, turns: [...chat.turns.map(withoutPictureBytes), turn] }
}

/** A turn without the bytes of its pictures: their cards stay. The same turn where it holds none. */
function withoutPictureBytes(turn: ChatTurn): ChatTurn {
  if (!turn.pictures?.some((picture) => picture.data !== undefined)) return turn
  return { ...turn, pictures: turn.pictures.map(({ type, bytes }) => ({ type, bytes })) }
}

function replaceTurn(chat: Chat, key: string, change: (turn: ChatTurn) => ChatTurn): Chat {
  let changed = false
  const turns = chat.turns.map((turn) => {
    if (turn.key !== key) return turn
    const next = change(turn)
    if (next !== turn) changed = true
    return next
  })
  return changed ? { ...chat, turns } : chat
}

/**
 * The server took the message: the turn has its name and the agent is working.
 *
 * A server names each turn of a chat once. A name that another turn already has means the server was started
 * again and counts from the start: the turns from before are not its turns any more, and lose their names, so
 * that nothing the new server sends is taken for theirs.
 */
export function turnAccepted(chat: Chat, key: string, id: string): Chat {
  const turn = chat.turns.find((t) => t.key === key)
  // Events can arrive before the answer to the request that started them; they have named the turn already.
  if (!turn || turn.id === id) return chat
  const again = chat.turns.some((other) => other.key !== key && other.id === id)
  return {
    ...chat,
    turns: chat.turns.map((other) => {
      if (other.key === key) return { ...other, id, status: other.status === 'sending' ? 'working' : other.status }
      return again && other.id !== null ? { ...other, id: null, unconfirmed: false } : other
    }),
  }
}

/** The message could not be sent, or the server refused it. */
export function turnRefused(chat: Chat, key: string, error: string): Chat {
  return replaceTurn(chat, key, (turn) => ({ ...turn, status: 'failed', error }))
}

/** The server took a copy of this message, which "Try again" under it sent. */
export function turnSentAgain(chat: Chat, key: string): Chat {
  return replaceTurn(chat, key, (turn) => (turn.sentAgain ? turn : { ...turn, sentAgain: true }))
}

/** Takes a turn out of the chat: a message the server did not take because it is still on an earlier one. */
export function turnDropped(chat: Chat, key: string): Chat {
  return chat.turns.some((turn) => turn.key === key) ? { ...chat, turns: chat.turns.filter((turn) => turn.key !== key) } : chat
}

/** Ends a turn here, without word from the server (the server stopped answering, or the person gave up waiting). */
export function turnAbandoned(chat: Chat, key: string, status: 'stopped' | 'failed', error: string | null = null): Chat {
  // A line of the folder that waited for this turn's first word stays as it is shown now, also where the turn comes back.
  return waitedFor(replaceTurn(chat, key, (turn) => (isWorking(turn) ? { ...turn, status, error, unconfirmed: true } : turn)), key)
}

/** The person asked for the turn to be stopped. */
export function turnStopAsked(chat: Chat, key: string): Chat {
  return replaceTurn(chat, key, (turn) => (turn.stopAsked ? turn : { ...turn, stopAsked: true }))
}

/** The turn that was given up on here because the server stopped answering, when it is the chat's last. */
export function lostTurn(chat: Chat | null | undefined): ChatTurn | undefined {
  const last = chat?.turns[chat.turns.length - 1]
  return last && last.unconfirmed && last.status === 'failed' ? last : undefined
}

/**
 * The server knows nothing of this chat any more: the chat was deleted elsewhere, or the server was started
 * again and had not kept it (it keeps none, or could not write it). A turn it was working on ends here, with
 * `error`; so does one that was waiting for it to answer again. No turn keeps the server's name for it: a
 * server that begins the chat anew gives the same names out again.
 */
export function chatForgotten(chat: Chat, error: string): Chat {
  if (!chat.turns.some((turn) => turn.id !== null)) return chat
  return {
    ...chat,
    turns: chat.turns.map((turn) => {
      if (turn.id === null) return turn
      const ended = isWorking(turn) || (turn.unconfirmed && turn.status === 'failed')
      return ended ? { ...turn, id: null, status: 'failed', error, unconfirmed: false } : { ...turn, id: null, unconfirmed: false }
    }),
  }
}

/**
 * The server says this turn is running, and is about to send it again from its start (a stream that
 * reconnected mid-turn). Nothing may be shown twice.
 *
 * When the server numbers its events the turn keeps what it has: what comes again is known by its number and
 * left out (`applyEvent`), so the answer on the screen stays where it is and grows from there. A turn whose
 * events came without numbers is emptied instead, and filled again by what the server sends.
 *
 * A turn that was given up on here comes back to life this way, when it is the last thing the server took:
 * messages after it that never reached the server (it was not answering) go, as it is that turn the agent is
 * on. A turn the server itself ended is never started over, and neither is one with a message on its way
 * behind it: the answer to that message says which of the two the server means.
 */
export function turnRestarted(chat: Chat, id: string): Chat {
  const at = chat.turns.findIndex((t) => t.id === id)
  if (at < 0) return chat
  const turn = chat.turns[at]
  const numbered = turn.seq > 0
  const again = (t: ChatTurn): ChatTurn => ({ ...t, ...(numbered ? {} : { items: [], seq: 0 }), error: null, status: 'working', unconfirmed: false })
  if (isWorking(turn)) return numbered ? chat : replaceTurn(chat, turn.key, again)
  if (!turn.unconfirmed) return chat
  const later = chat.turns.slice(at + 1)
  if (later.some((t) => t.id !== null || t.status !== 'failed')) return chat
  return { ...chat, turns: [...chat.turns.slice(0, at), again(turn)] }
}

function withText(items: TurnItem[], delta: string): TurnItem[] {
  const last = items[items.length - 1]
  if (last?.type === 'text') return [...items.slice(0, -1), { type: 'text', text: last.text + delta }]
  return [...items, { type: 'text', text: delta }]
}

/** One thing done as the chat keeps it: its words, its kind, and the diagram it made where the server named one. */
function activityLine({ line, kind, diagram }: { line: string; kind: string; diagram?: string }): ActivityLine {
  return diagram === undefined ? { line, kind } : { line, kind, diagram }
}

function withActivity(items: TurnItem[], entry: ActivityLine): TurnItem[] {
  const last = items[items.length - 1]
  if (last?.type === 'activity') return [...items.slice(0, -1), { type: 'activity', lines: [...last.lines, entry] }]
  // Blank lines the agent wrote before reaching for a tool are not a paragraph of their own.
  if (last?.type === 'text' && !last.text.trim()) return [...items.slice(0, -1), { type: 'activity', lines: [entry] }]
  return [...items, { type: 'activity', lines: [entry] }]
}

const FAILED_WITHOUT_WORDS = 'The agent stopped before it finished, without saying why.'

/**
 * Applies one event of the stream. Events of turns this chat does not know start a turn that is only followed.
 *
 * A turn ends once. What the agent says and does goes to the turn that is working, or to the message that is
 * on its way, never to a turn that has ended, whatever name it carries: a server that was started again
 * counts its turns from 1 again, so the name alone can be that of a turn from before. A turn that has ended
 * still takes the server's last word on how (`done` after an error, or after a stop it was slow to confirm).
 *
 * How a turn began is kept with the turn, the first word of it alone: a line of the folder that waited for it
 * follows it before it is shown (`tookFolder`), and a line that is shown never changes.
 */
export function applyEvent(chat: Chat, event: AgentEvent, now: number): Chat {
  let target = chat.turns.find((turn) => turn.id === event.turn && isWorking(turn))
  let base = chat
  if (!target) {
    // A turn of this name that has ended here, if there is one.
    const old = chat.turns.find((turn) => turn.id === event.turn)
    // The stream can be ahead of the answer to the request that started the turn: what a turn begins with is
    // for the message on its way. Not so when the name is that of a turn given up on here, which may be the
    // one that is running (the answer to the request settles that, see `send`), and not so for anything later
    // under the name of a turn that ended: that is late news of it.
    const sending = chat.turns.find((turn) => turn.id === null && turn.status === 'sending')
    const forOld = old !== undefined && (old.unconfirmed || (event.seq !== undefined && event.seq > 1))
    if (sending && !forOld) {
      base = turnAccepted(chat, sending.key, event.turn)
    } else if (old) {
      if (event.type !== 'done' || (sending && old.unconfirmed)) return chat
    } else {
      const followed: ChatTurn = {
        key: nextKey(),
        id: event.turn,
        message: '',
        items: [],
        status: 'working',
        error: null,
        harness: null,
        model: null,
        effort: null,
        startedAt: now,
        activeAt: now,
        seq: 0,
        unconfirmed: false,
        stopAsked: false,
      }
      base = { ...chat, turns: [...chat.turns, followed] }
    }
    target = base.turns.find((turn) => turn.id === event.turn && isWorking(turn)) ?? old
    if (!target) return chat
  }
  if (event.seq !== undefined && event.seq <= target.seq) return base
  const seq = event.seq ?? target.seq

  const waited = unheard(target)
  const next = replaceTurn(base, target.key, (turn) => {
    const live = { ...turn, seq, activeAt: now }
    switch (event.type) {
      case 'began':
        return turn.began === undefined ? { ...live, began: event.chat } : live
      case 'text':
        return { ...live, items: withText(turn.items, event.delta) }
      case 'activity':
        return { ...live, items: withActivity(turn.items, activityLine(event)) }
      case 'error':
        return { ...live, status: 'failed', error: event.message }
      case 'done': {
        const ended = { ...live, unconfirmed: false }
        if (event.stopped) return { ...ended, status: 'stopped' }
        if (event.ok && turn.status !== 'failed') return { ...ended, status: 'done' }
        return { ...ended, status: 'failed', error: turn.error ?? FAILED_WITHOUT_WORDS }
      }
    }
  })
  return event.type === 'began' && waited ? waitedFor(next, target.key, event.chat) : next
}

/** What the server remembers of a turn, put together the way the stream's events would have. */
export function itemsOfParts(parts: readonly AgentTurnPart[]): TurnItem[] {
  let items: TurnItem[] = []
  for (const part of parts) {
    items = part.type === 'text' ? withText(items, part.text) : withActivity(items, activityLine(part))
  }
  return items
}

/**
 * A chat as the server remembers it, for a tab that was reloaded. A turn that is still running comes back
 * empty: the event stream sends it again from its start, and showing both would double it.
 */
export function chatFromRecord(record: AgentChatRecord, diagram: string, now: number): Chat {
  const turns = record.turns.map((entry): ChatTurn => {
    const running = !entry.done || entry.turn === record.running
    const items = running ? [] : itemsOfParts(entry.parts)
    const status: TurnStatus = running ? 'working' : entry.stopped ? 'stopped' : entry.ok && !entry.error ? 'done' : 'failed'
    return {
      key: nextKey(),
      id: entry.turn,
      message: entry.message,
      ...(entry.pictures ? { pictures: entry.pictures } : {}),
      ...(entry.fileNames ? { fileNames: entry.fileNames } : {}),
      items,
      status,
      // A stopped turn carries a reason when it was not the person who stopped it (the server was shut down).
      error: running ? null : status === 'failed' ? (entry.error ?? FAILED_WITHOUT_WORDS) : status === 'stopped' ? entry.error : null,
      // What the turn was asked with, as the server kept it; a server that keeps no names says the chat's agent.
      harness: entry.harness ?? record.harness,
      model: entry.model ?? null,
      effort: entry.effort ?? null,
      startedAt: now,
      activeAt: now,
      seq: 0,
      unconfirmed: false,
      stopAsked: status === 'stopped' && !entry.error,
    }
  })
  return { chatId: record.chatId, diagram, turns }
}

/** Everything the agent said in a turn, as it wrote it (its Markdown kept), for a screen reader's ear and for copying. */
export function turnText(turn: ChatTurn): string {
  return turn.items
    .filter((item): item is { type: 'text'; text: string } => item.type === 'text')
    .map((item) => item.text.trim())
    .filter(Boolean)
    .join('\n\n')
}

const COULD_NOT_FINISH = 'The agent could not finish.'
const SAID_NOTHING = 'The agent finished without saying anything.'

/**
 * The line under a turn that has ended: who stopped it, why it failed, or that the agent said nothing. Null
 * while the agent works on it, and for an answer that needs no such line.
 */
export function endWords(turn: ChatTurn): string | null {
  if (isWorking(turn)) return null
  if (turn.status === 'stopped') return stoppedWords(turn)
  if (turn.status === 'failed') return turn.error ?? COULD_NOT_FINISH
  return turn.items.length === 0 ? SAID_NOTHING : null
}

/**
 * What copying an answer puts on the clipboard: what the agent wrote, as it wrote it. When it wrote nothing,
 * what the chat shows in its place: the things it did, a line each, and how the turn ended.
 */
export function answerCopyText(turn: ChatTurn): string {
  const said = turnText(turn)
  if (said) return said
  const did = turn.items.flatMap((item) => (item.type === 'activity' ? item.lines.map((entry) => entry.line) : []))
  const end = endWords(turn)
  return [...did, ...(end ? [end] : [])].join('\n')
}

/**
 * What answered a turn, for its row and for copying: "Claude Code · Opus · high effort", or "Claude Code, as it
 * is set up". Null for a turn whose agent is not known (one that was started elsewhere and is only followed).
 */
export function turnAnsweredBy(turn: Pick<ChatTurn, 'harness' | 'model' | 'effort'>): string | null {
  return turn.harness ? answeredBy(turn.harness, turn.model, turn.effort) : null
}

/** Text that must begin its own line to stay what it is when pasted: a heading, a list, a table, a block of code. */
const BLOCK_START = /^(#{1,6}\s|[-*•]\s|\d{1,3}[.)]\s|```|~~~|\|)/

/** What the person asked in a turn, as text alone: its words, and before them how many pictures came with them. */
export function askedText(turn: ChatTurn): string {
  const asked = turn.message.trim()
  return asked && turn.pictures?.length ? withPictures(turn.pictures.length, asked) : asked
}

function spoken(who: string, text: string): string {
  return BLOCK_START.test(text) ? `${who}:\n${text}` : `${who}: ${text}`
}

/**
 * The whole conversation as text, for "Copy the conversation": every message in order, "You:" before what the
 * person asked and "Agent" before each answer, with what answered in brackets ("Agent (Claude Code · Opus ·
 * high effort):") so that two answers can be compared where they are pasted; a blank line between them. An
 * answer is what the agent wrote (its Markdown kept), followed by how the turn ended when it was stopped or failed.
 */
export function conversationText(chat: Chat): string {
  const messages: string[] = []
  for (const turn of chat.turns) {
    const asked = askedText(turn)
    if (asked) messages.push(spoken('You', asked))
    const said = turnText(turn)
    const end = turn.status === 'done' ? null : endWords(turn)
    const answer = said ? [said, ...(end ? [end] : [])].join('\n\n') : answerCopyText(turn)
    const by = turnAnsweredBy(turn)
    if (answer) messages.push(spoken(by ? `Agent (${by})` : 'Agent', answer))
  }
  return messages.join('\n\n')
}

/** How much a turn holds: the letters the agent wrote plus the things it did. For telling who has more of a turn. */
export function turnSize(items: readonly TurnItem[]): number {
  let size = 0
  for (const item of items) size += item.type === 'text' ? item.text.length : item.lines.length
  return size
}

/**
 * How a stopped turn ended, in words: the person stopped it, or the server says why it did (it was shut
 * down), or it was stopped from somewhere else on this computer.
 */
export function stoppedWords(turn: Pick<ChatTurn, 'stopAsked' | 'error'>): string {
  const why = turn.stopAsked ? 'You stopped the agent.' : (turn.error ?? 'The agent was stopped, though not from this chat.')
  return `${why} What it had changed by then stays; undo takes it back.`
}

/** How many lines of activity are shown one by one before a run of them folds into a single line. */
export const ACTIVITY_FOLD = 3

/** The one line that stands for a run of things the agent did: "6 steps", with the latest of them beside it. */
export function activitySummary(lines: readonly ActivityLine[]): { count: number; label: string; latest: string } {
  const count = lines.length
  return { count, label: stepsWords(count), latest: lines[count - 1]?.line ?? '' }
}

/** "40 s", "2 min", "2 min 10 s": how long the agent has been at it, in words short enough for a status line. */
export function elapsedWords(ms: number): string {
  const seconds = Math.max(0, Math.round(ms / 1000))
  if (seconds < 60) return `${seconds} s`
  const minutes = Math.floor(seconds / 60)
  const rest = seconds % 60
  return rest >= 10 ? `${minutes} min ${rest - (rest % 10)} s` : `${minutes} min`
}

/** A turn counts as taking long when nothing has come from the agent for this long. */
export const SLOW_AFTER_MS = 30_000

export function isTakingLong(turn: ChatTurn, now: number): boolean {
  return isWorking(turn) && now - turn.activeAt >= SLOW_AFTER_MS
}

const SAFE = 'abcdefghijklmnopqrstuvwxyz0123456789'

/** A short id for a new chat, safe in an address: twelve letters and digits. */
export function newChatId(random: () => number = Math.random): string {
  let id = 'c'
  for (let i = 0; i < 11; i += 1) id += SAFE[Math.floor(random() * SAFE.length) % SAFE.length]
  return id
}
