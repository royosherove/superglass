/**
 * The browser's client for the agent chat's side of the local Superglass server: everything under `/api/agent`
 * (docs/ARCHITECTURE.md §4.16, docs/agent.md).
 *
 * A chat is a string of turns: the person says something, the server starts their own agent harness (Claude
 * Code, Kiro CLI…) with the Superglass tools, and what the agent says and does comes back as a stream of events.
 * This file only talks to the server and reads its answers, tolerantly: what arrives came over the network.
 * What the panel makes of it is in `src/ui/agent`.
 */
import { STYLE_ADDRESS } from '../api/agentStyle'
import { chatBeganOf } from '../api/chatBegan'
import type { ChatBegan } from '../api/chatBegan'
import { fileNamesRead, FILES_A_MESSAGE } from '../api/chatFiles'
import { picturesRead } from '../api/chatPictures.mjs'
import type { PictureCard } from '../api/chatPictures.mjs'
import { UNSEEN } from '../api/factoryText'
import { OBEYED } from '../api/fields'
import type { ViewState } from '../api/view'
import type { WebStand } from '../api/webStands'
import { bytesOfPayload } from '../files/base64'
import { NAME } from '../name.mjs'
import { MOST_FOLDER } from '../ui/agent/folderMemory'
import { terminalLinesOf } from './agentSetup'
import type { TerminalLines } from './agentSetup'
import { askHealth, pageHealth } from './health'

/** One thing a person may choose for an agent: a model, or an effort. The id is what a turn's request names. */
export interface AgentOption {
  id: string
  name: string
}

/** One program the server can run as the agent. */
export interface AgentHarness {
  id: string
  name: string
  installed: boolean
  version?: string
  /** One line from the server: how to get it when it is not installed, or what to know about it. */
  note?: string
  /** True when it is installed and says that nobody is signed in to it: it cannot answer yet, and `note` says what to do. */
  signedOut?: boolean
  /**
   * The models a person may choose for it, when it offers a choice. "As it is set up" is not among them: it is
   * what a turn gets that names none.
   */
  models?: AgentOption[]
  /** The efforts a person may choose for it, likewise. */
  efforts?: AgentOption[]
  /** One sentence from the server on what it is given in a folder of the person's, when its recipe says one. */
  folderNote?: string
  /** Whether the server starts its program in the folder that a turn names. Absent where the server does not say it (an older server). */
  inFolder?: boolean
  /** True when a turn may ask the server to give it some of the web (docs/agent.md, "The web"). */
  web?: true
  /** One sentence from the server for a person who sends it a picture, where the chat cannot show whether it looked. */
  pictureNote?: string
  /** The lines to run in a terminal on this computer that install it and sign in to it, where the server lists them. */
  terminalLines?: TerminalLines
}

export interface AgentHarnessList {
  /** The id of the harness used when a turn names none. */
  default: string
  harnesses: AgentHarness[]
  /** What is wrong with the person's own harness file (`agent.json`), when something is. */
  configError?: string
  /** True when the server takes a turn that is about a tutorial and no diagram (docs/agent.md, "In a tutorial"). */
  tutorials?: true
  /** True when the server keeps every chat about a diagram and lists them (docs/agent.md, "The chats that are kept"). */
  keepsChats?: true
  /** True when a turn about a diagram may name the folder the agent is started in (docs/agent.md, "The folder the agent works in"). */
  folders?: true
  /** True when a message may come with pictures (docs/agent.md, "A picture in a message"): a server that does not say it is sent none. */
  pictures?: true
  /** True when a message may name files under the folder the agent works in (docs/agent.md, "The folder the agent works in"): a server that does not say it is sent none. */
  files?: true
  /** True when every turn begins by saying how the agent takes the chat up (the event `began`): a server that does not say it sends no such word. */
  began?: true
  /** True when the server tries one agent with one short fixed question when it is asked to (docs/agent.md, `POST /api/agent/harnesses/:id/trial`): a server that does not say it is asked for no trial. */
  trial?: true
}

/**
 * The AI factory side of what the person is looking at (docs/design/ai-factory-core.md, 7.6;
 * docs/design/ai-factory-spec.md, 12.3 and 12.4): what the view state gained, under the same names and with the
 * same meaning, so the two cannot drift apart. The interface, the view, the scenario in hand, whether it plays,
 * where the playhead is and the run on the stage; and, from the AI factory interface only, the part of the
 * scenario on the stage, the what-if by its name, the lens, whether the tab presents, the piece of work that
 * is followed, what is picked and how many things there are to fix; and, while a load is on the stage, what
 * work waits for (ai-factory-toc.md, T8.2): the sentence of the Bottleneck view's card (`bottleneck`) and the
 * legend's sentence of the playhead's moment (`waiting`), each only where the tab has one.
 */
export type AgentFactoryContext = Pick<
  ViewState,
  | 'appMode' | 'factoryView' | 'scenario' | 'playing' | 'time' | 'beat' | 'run' | 'part' | 'whatIf' | 'lens' | 'presenting' | 'following' | 'picked' | 'toFix'
  | 'bottleneck' | 'waiting'
>

/** What the person is looking at, sent with every message so that "make these red" means something. */
export interface AgentUiContext extends Partial<AgentFactoryContext> {
  selection: { shapes: string[]; connectors: string[] }
  /** The shapes on the stage while "show only" is on; null when everything is shown. */
  shown: string[] | null
  activeLayer: string
  /** The inner diagram on the stage (the document's `openDiagramId`), or null for the main diagram. */
  openDiagram: string | null
  viewMode: '2d' | '3d'
  focusLayers: string[]
  /**
   * One sentence for what the person has in hand in the open view (12.4), in the screen's words: the open
   * finding in Build, the step on the stage in Story (with its caption), the verdict in Simulate, the picked
   * row in Observe. Absent when there is nothing to say, and from Basic.
   */
  inHand?: string
}

/** What a turn is about: a diagram of the workspace, or the tutorial in hand in a tab that has no such diagram. */
type AgentTurnSubject =
  | {
      /** The workspace diagram the agent is to work on. */
      diagram: string
      tutorial?: undefined
      ui?: AgentUiContext
    }
  | {
      /** What the app says of the tutorial in hand, line by line (src/tutorials/told.ts): it says what the app shows too. */
      tutorial: { lines: string[] }
      diagram?: undefined
      ui?: undefined
    }

export type AgentTurnRequest = AgentTurnSubject & {
  message: string
  /** A harness id from `harnesses()`; the server's default when left out. */
  harness?: string
  /** The id of one of that harness's models; left out, it answers with the model it is set up with. */
  model?: string
  /** The id of one of that harness's efforts; left out, it answers with the effort it is set up with. */
  effort?: string
  /**
   * The folder the agent is started in, as the person wrote it: only with `diagram`, and only to a server whose
   * list says `folders`. Left out, the agent works in no folder of the person's.
   */
  folder?: string
  /** What the agent may read of the web: only with `diagram`, and only for a harness whose entry says `web`. Left out, it is given none. */
  web?: WebStand
  /**
   * The stretches of `message` that the app wrote into the message box and the person sent as they stood (a
   * suggestion, a question that quotes a shape's name), or the whole message where the person changed one of
   * them in the box: the server does not read them as the person asking (docs/agent.md, "The style guide").
   * Left out where the person typed the whole message.
   */
  suggested?: string[]
  /** The pictures that go with the message, each a data address of its bytes: only with `diagram`, and only to a server whose list says `pictures`. */
  pictures?: string[]
  /** The files the message is about, each a whole path under `folder`: only with `folder`, and only to a server whose list says `files`. */
  files?: string[]
  /** What an answer of the server said of files of this message that it stopped once (`StoppedFile`), each at its place in `files`: the message is taken with them. */
  told?: FileMark[]
}

/** The server's word for a message that it did not take because one of its files seems to hold a secret (server/agent/file.ts). */
export const FILE_SEEMS_SECRET = 'file-seems-secret'

/** What the server says of a file that stops a message once: the place of the file in the list of the message, counted from 0, its size and the mark of what was read of it. */
export interface FileMark {
  file: number
  bytes: number
  hash: string
}

/**
 * What an answer says of the file that a message was stopped for: `file` is the place of that file in the list
 * as it was sent, or null where the answer names none that a message can have. `judged`: the marks of the files
 * that the message is taken with once they are said back; empty where the file is never sent.
 */
export interface StoppedFile {
  file: number | null
  judged: readonly FileMark[]
}

/** One thing the agent's turn produced, as it happens. `seq` counts the events of a turn when the server numbers them. */
export type AgentEvent =
  /** The first of a turn, where the server says it: how the agent takes the chat up. The word chooses between sentences of the app and is never shown. */
  | { type: 'began'; turn: string; chat: ChatBegan; seq?: number }
  | { type: 'text'; turn: string; delta: string; seq?: number }
  | { type: 'activity'; turn: string; line: string; kind: string; diagram?: string; seq?: number }
  | { type: 'error'; turn: string; message: string; seq?: number }
  | { type: 'done'; turn: string; ok: boolean; stopped: boolean; seq?: number }

/** What the stream itself has to say, apart from the events of a turn. */
export type AgentStreamSignal =
  /** The stream is connected (again). When a turn is running the server now sends it again from its start. */
  | { type: 'open' }
  /**
   * The server's first word on a stream, when it sends one: the turn that is running, if any, and how many
   * turns it has of this chat (null when it does not say). A server that was started again has none.
   */
  | { type: 'hello'; running: string | null; turns: number | null }
  /** The stream ended and the browser will not come back to it by itself. */
  | { type: 'closed' }

/** `diagram` of a thing done: the id of the diagram it made, where the server names one (an older server names none). */
export type AgentTurnPart = { type: 'text'; text: string } | { type: 'activity'; line: string; kind: string; diagram?: string }

/** One turn of a chat as the server remembers it. */
export interface AgentTurnRecord {
  turn: string
  message: string
  /** What the agent said and did, in order when the server kept the order (else what it did, then what it said). */
  parts: AgentTurnPart[]
  error: string | null
  done: boolean
  ok: boolean
  stopped: boolean
  /**
   * What the turn was asked with, by the names a person reads, when the server says: the agent, and the model
   * and the effort where one was chosen (null: as it is set up).
   */
  harness?: string | null
  model?: string | null
  effort?: string | null
  /** The cards of the pictures the message came with, where it had some: each one's kind and size. */
  pictures?: PictureCard[]
  /** The names of the files the message went with, where it had some: names alone, never where a file lies. */
  fileNames?: string[]
}

/** A picture of a message as the server gives it back: its place in the message from 1, and its bytes, or null for one the server has no more. */
export interface KeptPicture {
  n: number
  bytes: Uint8Array | null
}

export interface AgentChatRecord {
  chatId: string
  diagram: string | null
  harness: string | null
  /** The turn that is running right now, if any. */
  running: string | null
  turns: AgentTurnRecord[]
  /**
   * The id of the agent whose own session the chat holds now: asked again, that agent takes its session up and
   * knows the chat (the server lets a session go as soon as another agent answers a turn). Null or left out:
   * whichever agent answers next is told the last part of the chat again.
   */
  remembers?: string | null
}

/** One kept chat as the server's list says it: what a history shows of a chat without reading it. */
export interface AgentChatHead {
  chatId: string
  /** The workspace diagram the chat is about. */
  diagram: string
  /**
   * That diagram file's own id (its document's `id`), as the workspace had it where the chat's last turn started
   * or ended: a diagram made later under the same workspace id has another. Left out for a chat that was kept
   * before the server said it: such a chat is known by `diagram` alone.
   */
  document?: string
  /** The name that diagram had when the chat's last turn ended, or started where it is still working. */
  diagramName: string
  /** The first words of the chat's first message. */
  first: string
  /** When the chat's first turn began: an ISO time. */
  startedAt: string
  /** When its last turn ended: an ISO time, or null while its first turn is still working. */
  endedAt: string | null
  /** How many questions the chat has had, each with its answer. */
  turns: number
  /** The name of the agent that answered last. */
  harnessName: string
  /** True while an agent is working in it. */
  running: boolean
}

/** The answer to `GET /api/agent/chats`: every chat about a diagram the server keeps, the one touched last first. */
export interface AgentChatList {
  chats: AgentChatHead[]
  /** How many chats the server keeps at the most. */
  most: number
  /** The full path of the folder the chats are kept in. */
  folder: string
  /** Why chats are not being kept right now, in the server's own sentence; null when they are. */
  problem: string | null
}

/**
 * Why a request did not do what was asked:
 * - no-server:    nothing answered, or what answered is not a Superglass server
 * - unavailable:  the server is there but has no agent chat (501)
 * - busy:         a turn is already running in this chat (409)
 * - not-found:    the server knows no such chat (404)
 * - not-installed: the harness that was asked for is not on this machine
 * - refused:      anything else the server said no to; `message` is its own sentence
 */
export type AgentFailure = 'no-server' | 'unavailable' | 'busy' | 'not-found' | 'not-installed' | 'refused'

export class AgentApiError extends Error {
  readonly reason: AgentFailure
  /** The HTTP status, or 0 when there was no answer. */
  readonly status: number
  /** The server's own word for the refusal, when it gave one: 'unknown-model', 'unknown-effort', 'unknown-harness'… */
  readonly code: string | null
  /**
   * True where the page itself ended the wait: no answer came in the time the request was given. The reason is
   * 'no-server' then, and nothing says that no server is there (`ServerAnswer`).
   */
  readonly waited: boolean
  /** What the answer says of the file that the message was stopped for; null where it was stopped for nothing of a file. */
  readonly stopped: StoppedFile | null

  constructor(reason: AgentFailure, message: string, status = 0, code: string | null = null, waited = false, stopped: StoppedFile | null = null) {
    super(message)
    this.name = 'AgentApiError'
    this.reason = reason
    this.status = status
    this.code = code
    this.waited = waited
    this.stopped = stopped
  }
}

/**
 * What the question "is a Superglass server behind this page?" came to, by who ended it:
 * - there:     a Superglass server answered
 * - not-there: the question ended by itself: the connection was refused, or what answered is no Superglass server
 * - no-answer: the page stopped waiting (`PROBE_TIMEOUT_MS`). The server may well be there: the browser had no
 *   way through to it in that time, or the server was at work.
 */
export type ServerAnswer = 'there' | 'not-there' | 'no-answer'

/** The part of `EventSource` this client uses (so that tests can stand in for it). */
export interface EventSourceLike {
  readonly readyState: number
  addEventListener: (type: string, listener: (event: { data?: unknown }) => void) => void
  close: () => void
}

export interface AgentClientOptions {
  fetch?: typeof fetch
  /** Opens an event stream at an address. Defaults to the browser's `EventSource`. */
  eventSource?: (url: string) => EventSourceLike
  /** How long a request may take before it counts as unanswered. */
  timeoutMs?: number
}

export interface AgentClient {
  /**
   * True when a Superglass server answers behind this page. Never throws, and stays out of the console.
   * `again`: a later ask than those of the page's start; the page's own client then asks its server anew.
   */
  serverIsThere: (again?: boolean) => Promise<boolean>
  /**
   * The same question, answered with who ended it where no server answered (`ServerAnswer`). Never throws either.
   * A client that leaves it out cannot tell: every no of its `serverIsThere` reads as "not there".
   */
  serverAnswers?: (again?: boolean) => Promise<ServerAnswer>
  /** The harnesses the server can run. `refresh`: look again now instead of answering from memory. */
  harnesses: (refresh?: boolean) => Promise<AgentHarnessList>
  /** Starts a turn. Resolves with the server's name for it. */
  startTurn: (chatId: string, request: AgentTurnRequest) => Promise<{ chatId: string; turn: string }>
  /** Stops the agent that is working in this chat. Fine to call when none is. */
  stopTurn: (chatId: string) => Promise<void>
  /** The chat so far, or null when the server knows no such chat. */
  chat: (chatId: string) => Promise<AgentChatRecord | null>
  /** Has the server forget a chat, stopping its agent first. Never throws: a chat nobody knows is forgotten. */
  forgetChat: (chatId: string) => Promise<void>
  /** The chats the server keeps, or null when the server has no such list (it is from before chats were kept). */
  chats: () => Promise<AgentChatList | null>
  /** Has the server forget every chat about a diagram, stopping their agents first. Resolves with how many went. Never throws: 0 where nobody answers. */
  forgetChats: () => Promise<number>
  /** Follows a chat's event stream. Returns the function that ends it. */
  events: (chatId: string, onEvent: (event: AgentEvent) => void, onSignal?: (signal: AgentStreamSignal) => void) => () => void
}

/**
 * The pictures of a message, asked of the server. An interface of its own beside `AgentClient`: a client that
 * is built whole elsewhere stays whole, and whoever shows pictures is handed this alone.
 */
export interface AgentPictures {
  /** A message's pictures by their places; null where the server has none to give (it knows no such message, it is from before pictures, or nobody answers). */
  pictures: (chatId: string, turn: string) => Promise<KeptPicture[] | null>
}

/** What the server's folder dialog came to: a folder was chosen, the person closed the dialog, or the server has no dialog to open. */
export type FolderDialogAnswer = { dialog: 'chosen'; folder: string } | { dialog: 'closed' } | { dialog: 'none' }

/**
 * The folder dialog of the computer the server runs on, asked of the server. An interface of its own beside
 * `AgentClient`, as the pictures have: a client that is built whole elsewhere stays whole.
 */
export interface AgentFolderDialog {
  /**
   * Has the server open the dialog and waits for its end. `none` also from a server of before the dialog.
   * Throws `AgentApiError` where the server refuses (a dialog is open already) or stops answering.
   */
  chooseFolder: () => Promise<FolderDialogAnswer>
}

/** One file that is looked for, as a browser says it of a file: its name alone, its size in bytes and the time of its last change in milliseconds. */
export interface FileToFind {
  name: string
  size: number
  modified: number
}

/** Where one file lies, as its path from the folder that was asked about; or that it was not found, and whether the server looked through the whole folder. */
export type FilePlace = { place: string } | { place: null; whole: boolean }

/** What the server's search came to: a place for each file, in the order asked; or `none` where the server has no such search. */
export type FilePlacesAnswer = { search: 'done'; files: FilePlace[] } | { search: 'none' }

/**
 * The search for files under one folder (docs/agent.md, `POST /api/agent/file-places`), asked of the server.
 * An interface of its own beside `AgentClient`, as the folder dialog has.
 */
export interface AgentFilePlaces {
  /**
   * Asks where each file lies under `folder`, a whole path, for the agent `harness` (left out: the server's
   * default). `none` from a server of before the search. Throws `AgentApiError` where the server refuses (the
   * folder, the agent, another search that runs) or stops answering.
   */
  filePlaces: (folder: string, files: readonly FileToFind[], harness?: string) => Promise<FilePlacesAnswer>
}

/** The style guide the chat's agent is told with every message (docs/agent.md, "The style guide"), as the server holds it. */
export interface AgentStyleGuide {
  /** The text the agent is told: the person's own, or the app's where they keep none. */
  text: string
  /** True where the text is the app's own. */
  own: boolean
  /** The most letters a style guide may have. */
  most: number
  /** Where the person's file lies, or would. */
  file: string
  /** Why the person's file is not told whole: it is longer than the bound, or no plain text file. */
  problem?: 'cut' | 'not-text'
}

/** The style guide, asked of the server and set there. An interface of its own beside `AgentClient`, as `AgentPictures` is. */
export interface AgentStyle {
  style: () => Promise<AgentStyleGuide>
  /** Makes the style guide this text (null: the app's own again). Resolves with what the server then holds. */
  setStyle: (text: string | null) => Promise<AgentStyleGuide>
  /** Makes the style guide what it was before the agent changed it in a turn of a chat. Resolves with what the server then holds. */
  putStyleBack: (chatId: string, turn: string) => Promise<AgentStyleGuide>
}

const REQUEST_TIMEOUT_MS = 20_000
/** How long the folder dialog's end is waited for: the server ends a dialog nobody answers after five minutes. */
const DIALOG_TIMEOUT_MS = 5 * 60_000 + 30_000
/** How much longer a turn is waited for, for each picture it carries: megabytes take their time on a slow line. */
const PICTURE_TIMEOUT_MS = 20_000
const EVENT_SOURCE_CLOSED = 2

const WORDS: Record<Exclude<AgentFailure, 'refused' | 'not-installed'>, string> = {
  'no-server': `The local ${NAME.display} server is not answering.`,
  unavailable: 'The agent chat is not available on this server yet.',
  busy: 'The agent is still working on the last message.',
  'not-found': 'The server does not know this chat.',
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function text(value: unknown): string | undefined {
  return typeof value === 'string' && value ? value : undefined
}

/**
 * The marks that turn the direction of what follows them: the embeddings, the overrides and the isolates with
 * their ends, and the three marks that take no room. Written by their numbers: nobody sees them in a line of code.
 */
const DIRECTION_MARKS = /[\u061C\u200E\u200F\u202A-\u202E\u2066-\u2069]/g

/**
 * A name or a note of the server's, as the page lays it into a line beside its own words: without the marks of
 * direction, which would turn the rest of that line ("Zed · Careful · high effort" would be read from its end).
 * Nothing but marks is no text.
 */
function wordsOf(value: unknown): string | undefined {
  return text(text(value)?.replace(DIRECTION_MARKS, ''))
}

/** A turn's name: the server may count them or name them; either way the client compares strings. */
function turnName(value: unknown): string | null {
  if (typeof value === 'string' && value) return value
  if (typeof value === 'number' && Number.isFinite(value)) return String(value)
  return null
}

/** A count the server gave: a whole number from 0 up, else 0. */
function count(value: unknown): number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 ? value : 0
}

/** Where the server has its chats: the list, and "all of them" for a delete. */
const CHATS = '/api/agent/chats'

function chatAddress(chatId: string, rest = ''): string {
  return `${CHATS}/${encodeURIComponent(chatId)}${rest}`
}

/** How many options of one list are read: a list is a menu a person reads, not a catalogue. */
const MOST_OPTIONS = 100

/** Reads one list of options (a harness's models, or its efforts). Undefined when it has none worth showing. */
function parseOptions(value: unknown): AgentOption[] | undefined {
  if (!Array.isArray(value)) return undefined
  const options: AgentOption[] = []
  for (const entry of value) {
    if (!isRecord(entry)) continue
    const id = text(entry.id)
    if (!id || options.some((option) => option.id === id)) continue
    options.push({ id, name: wordsOf(entry.name)?.trim() || id })
    if (options.length === MOST_OPTIONS) break
  }
  return options.length > 0 ? options : undefined
}

/** Reads the list of harnesses, the default first. Entries without an id are dropped. */
export function parseHarnessList(body: unknown): AgentHarnessList {
  const source = isRecord(body) ? body : {}
  const list = Array.isArray(source.harnesses) ? source.harnesses : []
  const harnesses: AgentHarness[] = []
  for (const entry of list) {
    if (!isRecord(entry)) continue
    const id = text(entry.id)
    if (!id || harnesses.some((h) => h.id === id)) continue
    const harness: AgentHarness = { id, name: wordsOf(entry.name) ?? id, installed: entry.installed === true }
    const version = text(entry.version)
    if (version) harness.version = version
    const note = wordsOf(entry.note)
    if (note) harness.note = note
    if (harness.installed && entry.signedOut === true) harness.signedOut = true
    const models = parseOptions(entry.models)
    if (models) harness.models = models
    const efforts = parseOptions(entry.efforts)
    if (efforts) harness.efforts = efforts
    const folderNote = text(entry.folderNote)
    if (folderNote) harness.folderNote = folderNote
    if (typeof entry.inFolder === 'boolean') harness.inFolder = entry.inFolder
    if (entry.web === true) harness.web = true
    const pictureNote = text(entry.pictureNote)
    if (pictureNote) harness.pictureNote = pictureNote
    const terminalLines = terminalLinesOf(entry.how)
    if (terminalLines) harness.terminalLines = terminalLines
    harnesses.push(harness)
  }
  const named = text(source.default)
  const fallback = harnesses.find((h) => h.installed) ?? harnesses[0]
  const chosen = harnesses.find((h) => h.id === named) ?? fallback
  const first = chosen ? [chosen, ...harnesses.filter((h) => h !== chosen)] : harnesses
  const configError = text(source.configError)
  return {
    default: chosen?.id ?? '',
    harnesses: first,
    ...(configError ? { configError } : {}),
    ...(source.tutorials === true ? { tutorials: true } : {}),
    ...(source.keepsChats === true ? { keepsChats: true } : {}),
    ...(source.folders === true ? { folders: true } : {}),
    ...(source.pictures === true ? { pictures: true } : {}),
    ...(source.files === true ? { files: true } : {}),
    ...(source.began === true ? { began: true } : {}),
    ...(source.trial === true ? { trial: true } : {}),
  }
}

/** Reads one event of the stream. Returns null for anything that is not an event of a turn. */
export function parseAgentEvent(type: string, data: unknown): AgentEvent | null {
  if (!isRecord(data)) return null
  const turn = turnName(data.turn)
  if (turn === null) return null
  const seq = typeof data.seq === 'number' && Number.isFinite(data.seq) ? { seq: data.seq } : {}
  switch (type) {
    case 'began': {
      // One of the few words to the letter: anything else in its place is no event.
      const chat = chatBeganOf(data.chat)
      return chat === null ? null : { type, turn, chat, ...seq }
    }
    case 'text': {
      const delta = typeof data.delta === 'string' ? data.delta : typeof data.text === 'string' ? data.text : ''
      return delta ? { type, turn, delta, ...seq } : null
    }
    case 'activity': {
      const line = text(data.line)?.trim()
      return line ? { type, turn, line, kind: text(data.kind) ?? 'other', ...madeOf(data), ...seq } : null
    }
    case 'error':
      return { type, turn, message: text(data.message) ?? text(data.error) ?? 'The agent ran into a problem.', ...seq }
    case 'done':
      return { type, turn, ok: data.ok === true, stopped: data.stopped === true, ...seq }
    default:
      return null
  }
}

/** The diagram a thing done says it made, as the field its line carries: nothing where none is named. */
function madeOf(said: Record<string, unknown>): { diagram?: string } {
  const diagram = text(said.diagram)
  return diagram ? { diagram } : {}
}

function parsePart(value: unknown): AgentTurnPart | null {
  if (typeof value === 'string') return value.trim() ? { type: 'activity', line: value.trim(), kind: 'other' } : null
  if (!isRecord(value)) return null
  if (value.type === 'text') {
    const said = typeof value.text === 'string' ? value.text : typeof value.delta === 'string' ? value.delta : ''
    return said ? { type: 'text', text: said } : null
  }
  const line = text(value.line)?.trim()
  return line ? { type: 'activity', line, kind: text(value.kind) ?? 'other', ...madeOf(value) } : null
}

function parseTurn(value: unknown): AgentTurnRecord | null {
  if (!isRecord(value)) return null
  const turn = turnName(value.turn) ?? turnName(value.id)
  if (turn === null) return null
  const ordered = Array.isArray(value.items) ? value.items : Array.isArray(value.events) ? value.events : null
  const parts: AgentTurnPart[] = []
  if (ordered) {
    for (const entry of ordered) {
      const part = parsePart(entry)
      if (part) parts.push(part)
    }
  } else {
    for (const entry of Array.isArray(value.activity) ? value.activity : []) {
      const part = parsePart(entry)
      if (part?.type === 'activity') parts.push(part)
    }
    if (typeof value.text === 'string' && value.text) parts.push({ type: 'text', text: value.text })
  }
  const error = isRecord(value.error) ? text(value.error.message) : text(value.error)
  const stopped = value.stopped === true
  // A turn without the word "done" in it is finished when the server says how it ended.
  const done = value.done === true || (value.done === undefined && (typeof value.ok === 'boolean' || stopped))
  const pictures = picturesRead(value.pictures)
  const fileNames = fileNamesRead(value.fileNames)
  return {
    turn,
    message: typeof value.message === 'string' ? value.message : '',
    parts,
    error: error ?? null,
    done,
    ok: value.ok === true || (value.ok === undefined && done && !error && !stopped),
    stopped,
    // What it was asked with, where the server says: the names a person reads (an id where it has no name).
    ...(text(value.harnessName) ? { harness: text(value.harnessName) } : {}),
    ...(text(value.modelName) ?? text(value.model) ? { model: text(value.modelName) ?? text(value.model) } : {}),
    ...(text(value.effortName) ?? text(value.effort) ? { effort: text(value.effortName) ?? text(value.effort) } : {}),
    ...(pictures.length > 0 ? { pictures } : {}),
    ...(fileNames.length > 0 ? { fileNames } : {}),
  }
}

/** Reads the answer to `GET /api/agent/chats/:chatId/pictures?turn=`: each picture's place and its bytes, null for one that is gone or cannot be read. */
function parseKeptPictures(body: unknown): KeptPicture[] | null {
  if (!isRecord(body) || !Array.isArray(body.pictures)) return null
  return body.pictures.flatMap((entry: unknown): KeptPicture[] => {
    if (!isRecord(entry) || typeof entry.n !== 'number' || !Number.isInteger(entry.n)) return []
    try {
      return [{ n: entry.n, bytes: typeof entry.data === 'string' ? bytesOfPayload(entry.data) : null }]
    } catch {
      return [{ n: entry.n, bytes: null }]
    }
  })
}

/** Reads the answer to `GET /api/agent/chats/:chatId`. */
export function parseChatRecord(chatId: string, body: unknown): AgentChatRecord {
  const source = isRecord(body) ? body : {}
  const turns: AgentTurnRecord[] = []
  for (const entry of Array.isArray(source.turns) ? source.turns : []) {
    const turn = parseTurn(entry)
    if (turn) turns.push(turn)
  }
  const last = turns[turns.length - 1]
  const running = turnName(source.running) ?? (source.running === true && last && !last.done ? last.turn : null)
  const remembers = text(source.remembers)
  return {
    chatId: text(source.chatId) ?? chatId,
    diagram: text(source.diagram) ?? null,
    harness: text(source.harness) ?? null,
    running: running ?? (last && !last.done && source.running === undefined ? last.turn : null),
    turns,
    ...(remembers ? { remembers } : {}),
  }
}

/** Reads one row of the list of kept chats. Null for what names no chat or no diagram: the list holds chats about diagrams. */
function parseChatHead(value: unknown): AgentChatHead | null {
  if (!isRecord(value)) return null
  const chatId = text(value.chatId)
  const diagram = text(value.diagram)
  if (!chatId || !diagram) return null
  const document = text(value.document)
  return {
    chatId,
    diagram,
    ...(document ? { document } : {}),
    diagramName: text(value.diagramName) ?? diagram,
    first: text(value.first) ?? '',
    startedAt: text(value.startedAt) ?? '',
    endedAt: text(value.endedAt) ?? null,
    turns: count(value.turns),
    harnessName: text(value.harnessName) ?? '',
    running: value.running === true,
  }
}

/** Reads the answer to `GET /api/agent/chats`, in the server's order and each chat once. */
export function parseChatList(body: unknown): AgentChatList {
  const source = isRecord(body) ? body : {}
  const chats: AgentChatHead[] = []
  for (const entry of Array.isArray(source.chats) ? source.chats : []) {
    const head = parseChatHead(entry)
    if (head && !chats.some((other) => other.chatId === head.chatId)) chats.push(head)
  }
  // A server that does not say how many it keeps keeps at least the ones it lists.
  return { chats, most: Math.max(count(source.most), chats.length), folder: text(source.folder) ?? '', problem: text(source.problem) ?? null }
}

/** Reads the answer to `POST /api/agent/folder-dialog`. What is no answer of its three is no dialog. */
export function parseFolderDialog(body: unknown): FolderDialogAnswer {
  const source = isRecord(body) ? body : {}
  const folder = text(source.folder)
  if (source.dialog === 'chosen' && folder !== undefined) return { dialog: 'chosen', folder }
  return { dialog: source.dialog === 'closed' ? 'closed' : 'none' }
}

/** How a whole path begins on any system: a slash of either kind, or the letter of a drive. */
const WHOLE_PATH = /^(?:[/\\]|[a-z]:)/i

/**
 * True for a text that is taken as a place: a path down from a folder. The server joins it from names that the
 * disk holds, and a name of a folder may be anything, so the text is held as a stranger's: no longer than a path
 * that the page sends (`MOST_FOLDER`), not a whole path, with no step up and no dot for a folder (`..` and `.`,
 * between the marks that part a path on any system: a listing gives neither as a name), and with no control
 * character and no mark that a message would write out (`UNSEEN`, `OBEYED`). `search` begins at the front
 * whatever a pattern remembers.
 */
function isPlaceUnder(place: string): boolean {
  if (place.length > MOST_FOLDER || WHOLE_PATH.test(place) || place.split(/[/\\]/).some((part) => part === '..' || part === '.')) return false
  return place.search(UNSEEN) === -1 && place.search(OBEYED) === -1
}

/**
 * Reads the answer to `POST /api/agent/file-places` for `count` files, in the order asked. A place is a text
 * that is a path down from the folder (`isPlaceUnder`), each asked by itself. What is neither such a place nor
 * a plain "not found, and the whole folder was looked through" is not found in a part of the folder: the file
 * may still be there.
 */
export function parseFilePlaces(body: unknown, count: number): FilePlace[] {
  const entries: unknown[] = isRecord(body) && Array.isArray(body.files) ? body.files : []
  return Array.from({ length: count }, (_, index) => {
    const entry = entries[index]
    const source = isRecord(entry) ? entry : {}
    const place = text(source.place)
    return place !== undefined && isPlaceUnder(place) ? { place } : { place: null, whole: source.place === null && source.look === 'whole' }
  })
}

/** The server's answer about the style guide. Throws when it is none: a server from before the style guide answers something else. */
function parseStyleGuide(body: unknown): AgentStyleGuide {
  if (!isRecord(body) || typeof body.text !== 'string' || typeof body.most !== 'number' || typeof body.file !== 'string') throw new AgentApiError('unavailable', WORDS.unavailable)
  const problem = body.problem === 'cut' || body.problem === 'not-text' ? body.problem : undefined
  return { text: body.text, own: body.own === true, most: body.most, file: body.file, ...(problem ? { problem } : {}) }
}

async function readJson(response: Response): Promise<unknown> {
  try {
    return await response.json()
  } catch {
    return undefined
  }
}

const MARK_HASH = /^[0-9a-f]{64}$/
const wholeFromNought = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) >= 0
/** A place in the list of files of a message, or null. */
const placeOf = (value: unknown): number | null => (wholeFromNought(value) && value < FILES_A_MESSAGE ? value : null)

/**
 * What an answer with the code `FILE_SEEMS_SECRET` says of the stopped file. It is read as the words of a
 * stranger: of `judged` the first entries, as many as a message has files; an entry of another form and a
 * second entry for one place are left out.
 */
function stoppedFileOf(body: Record<string, unknown>): StoppedFile {
  const judged: FileMark[] = []
  for (const entry of Array.isArray(body.judged) ? body.judged.slice(0, FILES_A_MESSAGE) : []) {
    if (!isRecord(entry)) continue
    const { bytes, hash } = entry
    const file = placeOf(entry.file)
    if (file === null || !wholeFromNought(bytes) || typeof hash !== 'string' || !MARK_HASH.test(hash) || judged.some((mark) => mark.file === file)) continue
    judged.push({ file, bytes, hash })
  }
  return { file: placeOf(body.file), judged }
}

/** Turns an answer that is not a success into the error to throw. */
function failureOf(response: Response, body: unknown): AgentApiError {
  const said = isRecord(body) ? text(body.error) : undefined
  const code = isRecord(body) ? text(body.code) : undefined
  if (response.status === 501) return new AgentApiError('unavailable', WORDS.unavailable, 501)
  if (code === 'harness-not-installed') return new AgentApiError('not-installed', said ?? 'That harness is not installed.', response.status)
  if (response.status === 409) return new AgentApiError('busy', said ?? WORDS.busy, 409)
  // A page that is not served by a Superglass server answers 404 to everything under /api, without our JSON.
  if (response.status === 404) return new AgentApiError(said ? 'not-found' : 'no-server', said ?? WORDS['no-server'], 404)
  if (response.status >= 502 && response.status <= 504 && !said) return new AgentApiError('no-server', WORDS['no-server'], response.status)
  return new AgentApiError('refused', said ?? `The server answered ${response.status}.`, response.status, code ?? null, false, isRecord(body) && code === FILE_SEEMS_SECRET ? stoppedFileOf(body) : null)
}

export function createAgentClient(options: AgentClientOptions = {}): AgentClient & Required<Pick<AgentClient, 'serverAnswers'>> & AgentPictures & AgentFolderDialog & AgentFilePlaces & AgentStyle {
  const timeoutMs = options.timeoutMs ?? REQUEST_TIMEOUT_MS
  const doFetch: typeof fetch = (input, init) => (options.fetch ?? globalThis.fetch)(input, init)
  const openStream = options.eventSource ?? ((url: string): EventSourceLike => new EventSource(url) as unknown as EventSourceLike)

  /** One request, given up after `patience`. Throws `AgentApiError` for anything but a success; resolves with the JSON body. */
  async function request(method: string, path: string, body?: unknown, patience = timeoutMs): Promise<unknown> {
    const giveUp = new AbortController()
    const timer = setTimeout(() => giveUp.abort(), patience)
    let response: Response
    let answer: unknown
    try {
      response = await doFetch(path, {
        method,
        cache: 'no-store',
        signal: giveUp.signal,
        ...(body === undefined ? {} : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
      })
      answer = await readJson(response)
    } catch {
      // Ended by this request's own bound, or by itself (refused): the first is marked, and says nothing of the server.
      throw new AgentApiError('no-server', WORDS['no-server'], 0, null, giveUp.signal.aborted)
    } finally {
      clearTimeout(timer)
    }
    // An answer that began and was cut off by the bound was waited for as well.
    if (giveUp.signal.aborted && answer === undefined) throw new AgentApiError('no-server', WORDS['no-server'], 0, null, true)
    if (!response.ok) throw failureOf(response, answer)
    // A success that is not JSON is some other program's page (a static host's fallback), not the Superglass server.
    if (answer === undefined && response.status !== 204) throw new AgentApiError('no-server', WORDS['no-server'], response.status)
    return answer
  }

  // A client that was handed a fetch asks by it each time; the page's own reads the one answer of the page.
  const serverAnswers = async (again = false): Promise<ServerAnswer> => (await (options.fetch ? askHealth(doFetch) : pageHealth(again))).answer

  return {
    serverAnswers,

    async serverIsThere(again = false) {
      return (await serverAnswers(again)) === 'there'
    },

    async harnesses(refresh = false) {
      return parseHarnessList(await request('GET', `/api/agent/harnesses${refresh ? '?refresh=1' : ''}`))
    },

    async startTurn(chatId, turn) {
      const answer = await request('POST', chatAddress(chatId, '/turns'), turn, timeoutMs + PICTURE_TIMEOUT_MS * (turn.pictures?.length ?? 0))
      const name = isRecord(answer) ? turnName(answer.turn) : null
      if (name === null) throw new AgentApiError('refused', 'The server did not say which turn it started.')
      return { chatId: (isRecord(answer) ? text(answer.chatId) : undefined) ?? chatId, turn: name }
    },

    async stopTurn(chatId) {
      try {
        await request('DELETE', chatAddress(chatId, '/turn'))
      } catch (error) {
        // Nothing was running, or the chat is already gone: stopped either way.
        if (error instanceof AgentApiError && (error.reason === 'not-found' || error.reason === 'busy')) return
        throw error
      }
    },

    async chat(chatId) {
      try {
        return parseChatRecord(chatId, await request('GET', chatAddress(chatId)))
      } catch (error) {
        if (error instanceof AgentApiError && error.reason === 'not-found') return null
        throw error
      }
    },

    async pictures(chatId, turn) {
      try {
        return parseKeptPictures(await request('GET', chatAddress(chatId, `/pictures?turn=${encodeURIComponent(turn)}`)))
      } catch {
        // No such message, a server from before pictures, or nobody there: nothing to show.
        return null
      }
    },

    async forgetChat(chatId) {
      try {
        await request('DELETE', chatAddress(chatId))
      } catch {
        // Already gone, or nobody there to ask: forgotten either way.
      }
    },

    async chats() {
      try {
        return parseChatList(await request('GET', CHATS))
      } catch (error) {
        // A Superglass server from before chats were kept answers that it has no such address.
        if (error instanceof AgentApiError && error.reason === 'not-found') return null
        throw error
      }
    },

    async forgetChats() {
      try {
        const answer = await request('DELETE', CHATS)
        return isRecord(answer) ? count(answer.deleted) : 0
      } catch {
        // Nobody there to ask, or a server that keeps none: nothing went.
        return 0
      }
    },

    events(chatId, onEvent, onSignal) {
      const stream = openStream(chatAddress(chatId, '/events'))
      let ended = false
      const read = (event: { data?: unknown }): unknown => {
        if (typeof event.data !== 'string') return undefined
        try {
          return JSON.parse(event.data) as unknown
        } catch {
          return undefined
        }
      }
      for (const type of ['began', 'text', 'activity', 'error', 'done'] as const) {
        stream.addEventListener(type, (event) => {
          if (ended) return
          // `error` is also what the browser calls a dropped connection: that one carries no data.
          if (type === 'error' && event.data === undefined) {
            if (stream.readyState === EVENT_SOURCE_CLOSED) onSignal?.({ type: 'closed' })
            return
          }
          const parsed = parseAgentEvent(type, read(event))
          if (parsed) onEvent(parsed)
        })
      }
      stream.addEventListener('open', () => {
        if (!ended) onSignal?.({ type: 'open' })
      })
      stream.addEventListener('hello', (event) => {
        if (ended) return
        const data = read(event)
        const turns = isRecord(data) && typeof data.turns === 'number' && Number.isFinite(data.turns) ? data.turns : null
        onSignal?.({ type: 'hello', running: isRecord(data) ? turnName(data.running) : null, turns })
      })
      return () => {
        ended = true
        stream.close()
      }
    },

    async chooseFolder() {
      try {
        return parseFolderDialog(await request('POST', '/api/agent/folder-dialog', undefined, DIALOG_TIMEOUT_MS))
      } catch (error) {
        // The server of an earlier Superglass answers that it has no such address, in its own JSON.
        if (error instanceof AgentApiError && error.reason === 'not-found') return { dialog: 'none' }
        throw error
      }
    },

    async filePlaces(folder, files, harness) {
      try {
        const answer = await request('POST', '/api/agent/file-places', { folder, files, ...(harness === undefined ? {} : { harness }) })
        return { search: 'done', files: parseFilePlaces(answer, files.length) }
      } catch (error) {
        // The server of an earlier Superglass answers that it has no such address, in its own JSON.
        if (error instanceof AgentApiError && error.reason === 'not-found') return { search: 'none' }
        throw error
      }
    },

    async style() {
      return parseStyleGuide(await request('GET', STYLE_ADDRESS))
    },

    async setStyle(text) {
      return parseStyleGuide(await request('PUT', STYLE_ADDRESS, { text }))
    },

    async putStyleBack(chatId, turn) {
      return parseStyleGuide(await request('PUT', STYLE_ADDRESS, { back: { chat: chatId, turn } }))
    },
  }
}

/** The client the app uses. */
export const agentApi: AgentClient & AgentPictures & AgentFolderDialog & AgentFilePlaces & AgentStyle = createAgentClient()
