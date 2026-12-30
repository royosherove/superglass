import { randomUUID } from 'node:crypto'
import { existsSync, rmSync } from 'node:fs'
import { mkdir, mkdtemp, readFile, realpath, rm, rmdir, writeFile } from 'node:fs/promises'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { packageRoot } from '../../cli/paths'
import { AGENT_LABEL } from '../../src/api/agentLabel.mjs'
import type { SetupCause } from '../../src/api/agentSetup'
import { CHAT_BEGAN } from '../../src/api/chatBegan'
import type { PictureCard, ServedPictures } from '../../src/api/chatPictures.mjs'
import { showLines } from '../../src/api/fields'
import { variableSet } from '../../src/api/variables.mjs'
import { sentHeader } from '../../src/api/wire.mjs'
import type { ArchDocument } from '../../src/model/types'
import { noRouteSaid } from '../addressWritten'
import { fromOwnPage } from '../ownPage'
import type { ChangeEvent, Workspace } from '../workspace'
import { answeredWithoutLooking, brief, lookedAtPictures, lookedElsewhere } from './activity'
import type { ActivityKind } from './activity'
import { causeOf, TOOLS_NOT_BUILT } from './causes'
import { addressVariables } from './childEnv'
import { STYLE_CHANGED } from '../../src/api/agentStyle'
import { MOST_AT_WORK } from '../../src/api/atWork'
import type { AtWorkFrom } from '../../src/api/atWork'
import { leftNoNote } from '../../src/fromFile/words'
import { NAME, TECH } from '../../src/name.mjs'
import { readTutorial, readUi, systemPrompt, turnPrompt, tutorialPrompt } from './context'
import type { EarlierTurn, TurnPictures, UiState } from './context'
import { filesAsked, filesAtStart, filesTaken, wholeWebRefused } from './file'
import type { MessageFile } from './file'
import { drawnName } from './fromFile/chat'
import { noteOwed } from './fromFile/noteOwed'
import { filePlaces, MOST_PLACES_BODY, NEEDS_FOLDER, placesBody, placesGate, searchAsked, SEARCH_RUNS } from './find'
import { folderAtStart, folderChanged, homeFolders, saidFromFolder, startFolder } from './folder'
import { becomesProgram, checkedAsText, launcherEnded, launcherEnvironment } from './folderRule'
import type { TurnFolder } from './folder'
import { createFolderDialog, DIALOG_IS_OPEN, dialogRefusal } from './folderDialog'
import { chooseOption, commandOf, CONFIG_FILE, detect, expandHome, fill, fillJson, loadConfig, MCP_SERVER, NAMED_AT_START, stripAnsi, toolsKey, uses } from './harnesses'
import type { AgentConfig, AgentLimits, Chosen, HarnessRecipe, HarnessStatus, PlaceValues } from './harnesses'
import { listedInFolder } from './inFolder'
import { CHAT_ID, CHAT_ID_SAID, createKeeper, nameOnDisk, namesDiagram, reasonOf } from './kept'
import type { KeptItem, LiveChat, SaidTurn } from './kept'
import { messagesOnTheirWay } from './onTheirWay'
import type { Place } from './onTheirWay'
import { askedPictures, bytesOf, copiesToGo, placesAsked, readCopy, readPictures, removeCopies, weightAsBase64, writeCopies } from './pictures'
import { KILL_AFTER_MS, startProgram } from './process'
import type { RunningProgram } from './process'
import { isOwnFolder, isOwnFolderNow, lookAtFresh, lookRefused, makeOwnFolder, NO_LOOK_ON_THIS_DISK, NOT_AS_MADE } from './scratch'
import { complaintOf, scrubbedParser } from './scrub'
import { createSetup } from './setup'
import { createTrials, TRIAL_FOLDER } from './agentTrial'
import type { TrialFolder } from './agentTrial'
import { changeForTurn, keepStyle, MOST_STYLE_BODY, putBack, readStyle, styleAnswer, styleAsked, styleSaid, suggestedAsked, toolRefused } from './style'
import type { StyleAsk, StyleDeed } from './style'
import { NOT_IN_THIS_DRAWING, presentRefused, SWITCH_NOT_IN_THIS_DRAWING, switchRefused, WINDOW_NOT_IN_THIS_DRAWING, windowRefused, WORK_NOT_IN_THIS_DRAWING, workRefused } from './presentHold'
import { chooseWeb, NO_WEB, webGiven } from './web'
import type { WebGiven } from './web'

/**
 * The agent chat's side of the server (docs/ARCHITECTURE.md §4.16, docs/agent.md): everything under `/api/agent`.
 *
 * The server hands every such request to `handle`, after its own checks (the request is addressed to a local
 * host name and, when it comes from a web page, that page is on this machine). Here a web page must also be
 * this server's own (`fromOwnPage`).
 *
 * A chat is a conversation with one agent harness about the diagram a person has on the stage. Each message
 * is a turn: the harness is started for it (a fixed recipe chosen by name, see harnesses.ts), given the
 * Superglass MCP tools attached to THIS server and a short account of what the person is looking at, and what it
 * says and does is sent on to whoever listens to the chat's event stream. Chats live in memory while the
 * server runs, and what was said in a chat about a diagram is kept in the workspace's folder `.chats` as well
 * (kept.ts): so a chat is listed, read and gone on with after the server was started again, until it is deleted.
 *
 * A chat of the other sort is about a tutorial the person is doing (`Subject`). Their practice drawing is in
 * their tab alone, so such a turn names no diagram, reads and writes none, and tells the agent what the tab says
 * of the tutorial. Everything else of it is a turn's.
 *
 * What keeps this safe is written down in docs/agent.md; the short of it: a request carries data only (a
 * harness id, the ids of a model and an effort from that harness's own lists, one of three ids for what the
 * agent is given of the web (./web.ts), a diagram id or what a tab says
 * of a tutorial, a message, at the most three pictures that go with it, each told by its first bytes and held
 * to a size (./pictures.ts), and paths in two fields alone: the folder the agent is started in, which ./folder.ts
 * checks before anything is started and which is never part of a command, and files under that folder that the
 * message is about, which ./file.ts checks and of which this server reads the beginning once and keeps nothing), programs start from argument arrays
 * without a shell, the agent gets the Superglass tools and, in such a folder, what its recipe says it reads with,
 * and every turn has limits and can be stopped, tree and all.
 */

/** What the server lends to the agent service. */
export interface AgentContext {
  workspace: Workspace
  /** `http://127.0.0.1:4317`, known once the server listens. */
  serverUrl: () => string
  /** Largest request body accepted, in bytes. */
  maxBody: number
  /** Answers with JSON. */
  send: (res: ServerResponse, status: number, body: unknown, headers?: Record<string, string>) => void
  /** The JSON body of a request, or undefined when there is none. Refuses bodies over `limit` bytes. */
  readJson: (req: IncomingMessage, limit: number) => Promise<unknown>
  /** Ends the request with an error answer (`{ "error": message }`); never returns. */
  fail: (status: number, message: string) => never
  /**
   * The config file with more harnesses, as named when the server started (`--agent-config`). Default: the
   * file `SUPERGLASS_AGENT_CONFIG` names, else `agent.json` in the workspace folder. A file that was named and
   * is not there is reported (`configError`); the workspace's own may be absent.
   */
  configFile?: string
  /**
   * True where the server answers this computer alone (it was not started with `--host`). Only then does a turn
   * start the agent in a folder its request names: a server other computers can reach refuses every folder.
   */
  thisComputerOnly?: boolean
  /** Who is asking: the request's label, or `api`. */
  clientOf: (req: IncomingMessage) => string
  /** Sends who is at work to the open event streams, a diagram's and the workspace's alike, that the app's own page or a program opened: called when a turn about a diagram starts and when it ends. */
  tell: (at: AtWork[]) => void
  /** Says that a turn has begun, and answers what says that its program has ended and what it said is written. */
  turnBegins?: () => () => void
  /** Says that this answer is an event stream, which stays open for as long as somebody listens. */
  streams?: (res: ServerResponse) => void
}

/**
 * A chat about a diagram whose agent is at work: the chat's id, the diagram's id, where the message came from
 * (`command`: the command line, `page`: a tab of the app, `other`: any other program) and how many milliseconds
 * the agent has worked. It holds no name and no word of the message, of the folder or of what the agent did.
 */
export interface AtWork {
  chat: string
  diagram: string
  from: AtWorkFrom
  for: number
}

/** Where a message came from, by the label of its request. */
const fromOf = (label: string): AtWorkFrom => (label === 'cli' ? 'command' : label.startsWith('browser') ? 'page' : 'other')

export interface AgentService {
  /** One request under `/api/agent`; `parts` is the path after `agent`, already decoded. */
  handle: (req: IncomingMessage, res: ServerResponse, parts: string[], query: URLSearchParams) => Promise<void>
  /** Every chat about a diagram whose agent is at work now. A chat about a tutorial is left out. */
  atWork: () => AtWork[]
  /** Why the agent of this chat may not start a presentation in this diagram now (./presentHold.ts), in a sentence for the agent; null when it may. */
  presentRefused: (chatId: string, diagram: string) => string | null
  /** Why the agent of this chat may not open a window of the app in this diagram now (./presentHold.ts), in a sentence for the agent; null when it may. */
  windowRefused: (chatId: string, diagram: string) => string | null
  /** Why the agent of this chat may not send a piece of work into a run of this diagram now (./presentHold.ts), in a sentence for the agent; null when it may. */
  workRefused: (chatId: string, diagram: string) => string | null
  /** Why the agent of this chat may not turn a switch of the page of the person in this diagram now (./presentHold.ts), in a sentence for the agent; null when it may. */
  switchRefused: (chatId: string, diagram: string) => string | null
  /** Writes the chats that could not be written before, where the folder lets it now (kept.ts): before another server takes this one's place. */
  keepUnwritten: () => void
  /** Stops every agent that is running. Called when the server closes. */
  close: () => Promise<void>
}

/**
 * The start of the name of this server's scratch folder, made in the system's temporary folder; each chat gets
 * a working folder of its own inside it. Deliberately not in the workspace: a harness reads the project around
 * its working folder (Claude Code takes the git repository above it for the project and hands the agent that
 * project's notes and git status), and a workspace usually sits inside one of the person's projects.
 *
 * It is where the server writes what it makes for a harness and the pictures a chat's messages came with, and
 * what it removes with a chat and when it closes. An agent is started there too unless its turn names a folder of the person's (`Turn.folder`): that
 * folder is only ever where the process stands, and never a chat's working folder.
 */
export const SCRATCH_PREFIX = `${TECH.temporary.written}-chats-`
/**
 * A turn's request is a message, some ids, at the most what a tab says of a tutorial, and at the most three
 * pictures of 2 MiB each, which are 8,388,612 characters as the base64 they come in: this leaves 2 MiB for the rest.
 */
const MAX_TURN_BODY = 10 * 1024 * 1024
/** What a turn's request holds, for a sender whose request is no object or is about nothing. */
const WHAT_TO_SEND = 'Send { "diagram": "<id>", "message": "…" } for a diagram of the workspace, or { "tutorial": { "lines": [ … ] }, "message": "…" } for a tutorial; and optionally "harness", "model", "effort" and "ui".'
/** What a request is told once the server has begun to close. */
const CLOSING = 'The server is closing.'
const MAX_CHATS = 200
/** What a delete of every chat is counted under while it is under way: no chat's id. */
const EVERY_CHAT = '*'
const MAX_TURNS = 200
const MAX_LISTENERS = 16
/** How long an answer to "is it installed" is good for. */
export const DETECT_FOR_MS = 30_000
/**
 * How long such an answer also answers an ask to look anew (`?refresh=1`: the chat's "Check again", "Look again"
 * in Settings): presses one after the other start each agent's program once, not once a press.
 */
export const DETECT_ANEW_FOR_MS = 2_000
/** A harness that has said it is done gets this long to exit by itself. */
const RESULT_GRACE_MS = 3000

type StopReason = 'stopped' | 'timeout' | 'output' | 'closing'
/**
 * What a turn is about: a diagram of the workspace, or the tutorial a person is doing on a practice drawing that
 * only their tab holds, in the lines the tab made of it.
 */
type Subject = { sort: 'diagram'; id: string } | { sort: 'tutorial'; lines: string[] }

interface StreamEvent {
  event: 'began' | 'text' | 'activity' | 'error' | 'done'
  data: Record<string, unknown>
}

interface Turn {
  turn: number
  message: string
  harness: string
  /** What answers, as a person reads it: the harness's name, kept so that a later change of the recipes does not rename it. */
  harnessName: string
  /** Where the message came from, by the label of its request. Never kept: only a turn at work says it. */
  from: AtWorkFrom
  /** The model and the effort the turn was asked with: the recipe's own options, or null for "as it is set up". */
  chosen: Chosen
  /** The folder of the person's that the agent is started in for this turn (./folder.ts), or null: the chat's own working folder. Never kept. */
  folder: TurnFolder | null
  /** The files the message is about, in the order of the request (./file.ts). The name of each is kept; where each lies and what it is lives here while this server runs. Never kept. */
  messageFiles: MessageFile[]
  /** What the turn is given of the web (./web.ts): the hosts of the addresses in its own message, all of it, or none. Never kept. */
  web: WebGiven
  /** The stretches of the message that the app wrote into the message box, as the request named them and as far as they stand in it: the style tool's rule is asked without them (./style.ts). Never kept, never told to the agent. */
  suggested: readonly string[]
  /** The pictures the message came with, in order, as the chat's record says them: each one's kind and size, never a path or a name (./pictures.ts). */
  pictures: PictureCard[]
  /** Their bytes, from the request until `run` has written them into the chat's working folder, so that they can be given back in that moment too; null after, and of a turn with none. */
  held: Uint8Array[] | null
  /** Where their working copies lie, while they are there: emptied when the copies go. */
  copies: string[]
  /**
   * The chat's working folder as this turn's program stands in it: by the disk's own name for it and as it was
   * made. Kept by the turn from its program's start, so that its lines are still said from that folder where the
   * chat has forgotten the name meanwhile (a scratch folder that went). Empty until then.
   */
  places: string[]
  /** The server sees this agent's calls (its recipe's output is Claude Code's stream), so the chat can say where it did not look at the pictures. */
  callsSeen: boolean
  /** The agent itself made a look at a picture of this message, and it went well. */
  looked: boolean
  /** What the agent's tool changed of the person's style guide in this turn (./style.ts): what "Put back" beside its line brings back. Never kept. */
  style?: StyleDeed
  text: string
  activity: Array<{ line: string; kind: ActivityKind }>
  /** Text and activity in the order they came. */
  items: KeptItem[]
  error?: string
  done: boolean
  ok?: boolean
  stopped?: boolean
  startedAt: string
  endedAt?: string
  /** The look at the note of a drawn file at the end of a turn that goes well, from the moment it is asked (`endWell`). Never kept. */
  noteLook?: Promise<void>
  /** The events of the turn so far, for a listener that joins while it runs. Emptied when it is over. */
  events: StreamEvent[]
  seq: number
  stop: (why: StopReason) => void
}

interface Chat {
  chatId: string
  /** The diagram its last turn was about. Null before the first turn, and always in a chat about a tutorial. */
  diagram: string | null
  harness: string | null
  turns: Turn[]
  running: Turn | null
  /** The harness session that holds this conversation, once the harness has one, and the folder of the person's it was made in (null: none). */
  session: { harness: string; id: string; folder: string | null } | null
  /** The diagram as it was when the agent's last turn ended, to say what changed since. */
  lastDoc: ArchDocument | null
  lastDiagram: string | null
  /** The name and the document's own id the workspace last had for a diagram of this chat, and for which: read where a turn starts and again where it ends. */
  named: { diagram: string; name: string; document: string } | null
  /** Someone else changed the diagram while the agent was working: during this turn, and during the last one. */
  editedNow: boolean
  editedMeanwhile: boolean
  /** The chat's working folder, once its first turn has made it. */
  workdir: string | null
  /** The name the disk really has for it: a temporary folder may be reached through a link, and a program says where it stands by the real one. */
  workdirReal: string | null
  streams: Set<ServerResponse>
  touched: number
  /** The chat has said that the person's style guide is not told whole (./style.ts): it says so once. */
  styleSaid?: true
  /** Settles when the last turn's processes are gone and its end state is recorded. */
  settling: Promise<void>
  /** Settles when the diagram as the last turn left it is on record (`lastDoc`). */
  recording: Promise<void>
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** What a chat's turns are about; null before its first. A chat is of one sort, and only one about a diagram ever names a diagram. */
function sortOf(chat: Chat): Subject['sort'] | null {
  if (chat.turns.length === 0) return null
  return chat.diagram === null ? 'tutorial' : 'diagram'
}

/** What a chat holds of a diagram of the workspace as it was just read: its name, and the id of its own that a diagram made later under the same workspace id does not have. */
function namedAs(diagram: string, document: ArchDocument): NonNullable<Chat['named']> {
  return { diagram, name: document.name, document: document.id }
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms).unref()
  })
}

function write(res: ServerResponse, event: string, data: unknown): void {
  res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)
}

function duration(seconds: number): string {
  if (seconds < 120) return `${seconds} seconds`
  return `${Math.round(seconds / 60)} minutes`
}

/**
 * A number of bytes as a person would say it: "8 MB", "1.5 MB", "195 KB". It is megabytes from where the
 * kilobytes would be said as 1024 (1 048 575 bytes are "1 MB", not "1024 KB"), and a small number keeps one
 * decimal when it has one, so that a limit of a megabyte and a half is not said as two.
 */
export function size(bytes: number): string {
  const kilobytes = bytes / 1024
  const mega = Math.round(kilobytes) >= 1024
  const amount = mega ? kilobytes / 1024 : Math.max(1, kilobytes)
  return `${amount < 10 ? Math.round(amount * 10) / 10 : Math.round(amount)} ${mega ? 'MB' : 'KB'}`
}

/** What is answered where a request names a chat this server neither holds nor keeps. */
function noSuchChat(chatId: string): string {
  return `This server has no chat called "${chatId}". GET /api/agent/chats lists the chats it keeps.`
}

/** The Superglass MCP server as a script `node` can run: next to this code in the built server, else in the build folder. */
function mcpEntry(): string | null {
  const here = path.dirname(fileURLToPath(import.meta.url))
  for (const file of [path.join(here, 'mcp.js'), path.join(packageRoot(), 'dist-server', 'mcp.js')]) {
    if (existsSync(file)) return file
  }
  return null
}

/**
 * The launcher of a turn in a folder (./startInFolder.ts) as a script `node` can run: next to this code in the
 * built server, else the source itself. Null where it cannot become the agent's program on this computer
 * (`becomesProgram`: Windows, a Node older than 26.1): a turn in a folder is then started on the folder's path.
 */
function folderLauncher(): string | null {
  const built = path.join(path.dirname(fileURLToPath(import.meta.url)), 'startInFolder.js')
  const launcher = existsSync(built) ? built : path.join(packageRoot(), 'server', 'agent', 'startInFolder.ts')
  return becomesProgram(process, launcher) ? launcher : null
}

/**
 * The launcher becomes the agent by a call Node still names experimental. Its warning of that is kept off the
 * launcher's standard error: the server reads the launcher's own line there, and then the agent's words alone.
 */
const NO_WARNING_OF_NODE = '--disable-warning=ExperimentalWarning'

/**
 * Why something could not be done, for a sentence of the chat: the system's own reason without the call and the
 * path it names (the path of a picture that could not be written is the scratch folder's), anybody else's words
 * as they are.
 */
function whyNot(error: unknown): string {
  if (!(error instanceof Error)) return String(error)
  return typeof (error as NodeJS.ErrnoException).code === 'string' ? reasonOf(error) : error.message
}

/** How a line names a chat's working folder where it names the folder itself: in words, since the chat holds no path of it. */
const WORKDIR_SAID = "the chat's working folder"

/** And the scratch folder above it, in which every chat's working folder lies. */
const SCRATCH_SAID = "the server's scratch folder"
/** The same for the folder of a trial of an agent (agentTrial.ts). */
const TRIAL_SAID = "the trial's folder"

/**
 * A line with every path under a folder said from that folder, and the folder's own path said in `words` wherever
 * no further letter of a name follows it: `/tmp/…/c1`, and not `/tmp/…/c10`.
 */
function saidFrom(line: string, folder: string, words: string): string {
  return saidFromFolder(line, folder)
    .split(folder)
    .reduce((said, part, at) => said + (at === 0 ? '' : /^[\w+-]/.test(part) ? folder : words) + part, '')
}

/**
 * A line with every path under the folders a program stands in (`places`: one folder, by each name it has) said
 * from that folder, the folder itself in `words`; then what is left of the scratch folder above it.
 */
function offPlaces(places: string[], words: string, line: string): string {
  const own = places.reduce((said, place) => saidFrom(said, place, words), line)
  return places.reduce((said, place) => saidFrom(said, path.dirname(place), SCRATCH_SAID), own)
}

/** The last few lines a harness wrote to standard error, as one sentence-sized string. */
function lastWords(tail: string): string {
  const lines = stripAnsi(tail)
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
  return brief(lines.slice(-3).join(' '), 500)
}

/** A turn as a chat's record says it; a turn that is over is kept under the same names (kept.ts). */
function describeTurn(turn: Turn): SaidTurn {
  return {
    turn: turn.turn,
    message: turn.message,
    ...(turn.pictures.length > 0 ? { pictures: turn.pictures } : {}),
    ...(turn.messageFiles.length > 0 ? { fileNames: turn.messageFiles.map((file) => file.name) } : {}),
    harness: turn.harness,
    harnessName: turn.harnessName,
    // What the turn was asked with, by id and by name; left out for "as it is set up".
    ...(turn.chosen.model ? { model: turn.chosen.model.id, modelName: turn.chosen.model.name } : {}),
    ...(turn.chosen.effort ? { effort: turn.chosen.effort.id, effortName: turn.chosen.effort.name } : {}),
    text: turn.text,
    activity: turn.activity,
    items: turn.items,
    ...(turn.error !== undefined ? { error: turn.error } : {}),
    done: turn.done,
    ...(turn.done ? { ok: turn.ok === true } : {}),
    ...(turn.stopped ? { stopped: true } : {}),
    startedAt: turn.startedAt,
    ...(turn.endedAt !== undefined ? { endedAt: turn.endedAt } : {}),
  }
}

/** A kept turn as a turn of this server that is over: what `describeTurn` said of it, back in its place. */
function turnFrom(said: SaidTurn): Turn {
  const chosen = (id: string | undefined, name: string | undefined): Chosen['model'] => (id === undefined ? null : { id, name: name ?? id })
  return {
    turn: said.turn,
    message: said.message,
    harness: said.harness,
    harnessName: said.harnessName,
    from: 'other',
    chosen: { model: chosen(said.model, said.modelName), effort: chosen(said.effort, said.effortName) },
    folder: null,
    // Their names, and no place: a kept chat holds none.
    messageFiles: (said.fileNames ?? []).map((name) => ({ name, place: null })),
    web: NO_WEB,
    suggested: [],
    // Its cards, and no picture: what a working folder held went with the server that made it.
    pictures: said.pictures ?? [],
    held: null,
    copies: [],
    places: [],
    callsSeen: false,
    looked: false,
    text: said.text,
    activity: said.activity,
    items: said.items,
    ...(said.error !== undefined ? { error: said.error } : {}),
    done: true,
    ok: said.ok === true,
    ...(said.stopped ? { stopped: true } : {}),
    startedAt: said.startedAt,
    ...(said.endedAt !== undefined ? { endedAt: said.endedAt } : {}),
    events: [],
    seq: 0,
    stop: () => undefined,
  }
}

/**
 * A turn that is over, as an agent that does not remember it is told it again; its pictures by what the tool that
 * shows them is called with, or, where `answering` is another agent than the one they were sent to, by that one's
 * name: on one line and cut, since a kept chat's file may say anything in its place.
 */
function retold(chatId: string, turn: Turn, answering: string): EarlierTurn {
  const pictures = { chat: chatId, turn: turn.turn, count: turn.pictures.length, ...(turn.harness === answering ? {} : { wentTo: brief(turn.harnessName, 60) }) }
  return {
    message: turn.message,
    text: turn.text,
    activity: turn.activity.map((item) => item.line),
    ...(turn.pictures.length > 0 ? { pictures } : {}),
  }
}

export function createAgentService(context: AgentContext): AgentService {
  const { workspace } = context
  const chats = new Map<string, Chat>()
  // What was said in every chat about a diagram, in the workspace's folder `.chats` (kept.ts).
  const keeper = createKeeper(workspace.dir, (chatId) => Boolean(chats.get(chatId)?.running))
  /** How many deletes are under way for a chat, and under `EVERY_CHAT` for all of them. */
  const leaving = new Map<string, number>()
  const isLeaving = (chatId: string): boolean => leaving.has(chatId) || leaving.has(EVERY_CHAT)
  const running = new Set<Turn>()
  const onTheirWay = messagesOnTheirWay()
  /** The sentence that refuses a message while the running turns and the messages on their way hold every place of `most`, else null. */
  const noPlace = (most: number): string | null => {
    if (running.size + onTheirWay.count() < most) return null
    if (onTheirWay.count() > 0) return 'This server is working on as many messages as it takes at once. Try again when one has finished.'
    const busy = running.size === 1 ? 'One agent is' : `${running.size} agents are`
    return `${busy} already working, which is as many as this server runs at once. Try again when one has finished.`
  }
  const live = new Set<RunningProgram>()
  /** What the last look found of each recipe's program. `turnSince`: a turn of that agent has ended after the look. */
  const detected = new Map<string, { at: number; status: HarnessStatus & { file: string | null }; turnSince: boolean }>()
  /** The last look at the scratch folder, or its making: each asker waits for the one before it. */
  let scratch: Promise<string> | null = null
  /** The scratch folder's name while this server holds one: what a look is asked of, and what the exit's own handler, which cannot wait for anything, takes away. */
  let scratchMade: string | null = null
  /** The scratch folder is on a disk that keeps no owners or permissions: a folder there is looked at only for being one (scratch.ts). */
  let noModes = false
  // The config file: the one somebody named when the server started (the option first, then the variable; a
  // variable that is set but empty names nothing), else the workspace's own, which need not be there. No shell
  // reads the variable when it comes from a quoted export, a .env file or a service unit, so its `~` is
  // expanded here; the option arrives as a full path.
  const configVariable = variableSet(process.env, 'AGENT_CONFIG')
  const inVariable = configVariable?.value
  const fromVariable = inVariable ? expandHome(inVariable) : undefined
  const namedWith = context.configFile !== undefined ? NAMED_AT_START.option : fromVariable !== undefined ? configVariable?.setAs : undefined
  const configFile = path.resolve(context.configFile ?? fromVariable ?? path.join(workspace.dir, CONFIG_FILE))
  let closed = false
  /** The computer's own folder dialog, for the folder button of the chat's header (./folderDialog.ts). */
  const folderDialog = createFolderDialog()
  /** True while a search for files runs (./find.ts): there is one at a time. */
  let searching = false

  function refuse(status: number, message: string): never {
    return context.fail(status, message)
  }

  const config = (): Promise<AgentConfig> => loadConfig(configFile, namedWith)
  // Setting the agent up (setup.ts): what a run of an agent's program is handed, and what the list says of each agent.
  const setup = createSetup({ config, thisComputerOnly: context.thisComputerOnly === true })
  // A config file's mistake is said whole, with the file's path, in the server's own log, for whoever keeps the
  // server: the list says it without the path where others read it (setup.ts).
  void config().then((settings) => {
    if (settings.error !== undefined) console.error(settings.error)
  })

  /**
   * Forgets what a chat had in a scratch folder that is no longer this server's: its working folder, the copies of
   * its pictures, and the session an agent filed under that folder: asked for from a new folder, the agent would
   * not find it, and the turn would fail.
   */
  const forgetWorkdir = (chat: Chat): void => {
    chat.workdir = null
    chat.workdirReal = null
    if (chat.session?.folder === null) chat.session = null
    for (const turn of chat.turns) turn.copies = []
  }

  /** The same for every chat of the server's list: one that was deleted meanwhile is none of them (`workdirOf`). */
  const forgetWorkdirs = (): void => {
    for (const chat of chats.values()) forgetWorkdir(chat)
  }

  /** Lets the scratch folder's name go with everything that lay in it: what stands at that name now is not this server's. */
  const forgetScratch = (): void => {
    forgetWorkdirs()
    scratchMade = null
  }

  /**
   * This server's scratch folder: made when the first chat needs one, for this user alone, and looked at before
   * every use, one asker after the other. Where it is no longer the folder this server made (the system swept the
   * temporary folder, or something else stands at its name) what lay in it is forgotten and a folder is made anew,
   * under a new name: the old name is never made again, and what stands there is never taken. What only reads or
   * removes asks `scratchStands`, which makes nothing.
   */
  const scratchFolder = (): Promise<string> => {
    const before = scratch
    scratch = (async () => {
      await before?.catch(() => undefined)
      // A message that was still on its way when the server closed (its chat deleted meanwhile, so that the close
      // did not wait for it) makes no folder now: nothing would take it away.
      if (closed) throw new Error(CLOSING)
      if (scratchMade !== null) {
        // A look the system refuses this user is "something else stands there" too: no folder would ever be made
        // again while it stands. A look that fails otherwise rejects, and the name stays: the next asker looks again.
        const stands = await isOwnFolder(scratchMade, noModes).catch((error: unknown) => {
          if (lookRefused(error)) return false
          throw error
        })
        if (stands) return scratchMade
        forgetScratch()
      }
      const fresh = await mkdtemp(path.join(tmpdir(), SCRATCH_PREFIX))
      // Looked at once as it is made. A folder that still stands there and does not pass is taken for the disk's
      // answer: it keeps no owners or permissions, no folder there ever would pass, and the server goes on without
      // that look.
      const made = await lookAtFresh(fresh).catch(async (error: unknown) => {
        // A folder that could not be looked at is not left behind, empty.
        await rmdir(fresh).catch(() => undefined)
        throw error
      })
      // Nothing, a file or a link at the name is the doing of something on this machine (another account, a
      // cleaner), which no disk does: the name is let go, and what stands there is neither taken nor removed.
      if (made === 'gone') throw new Error(NOT_AS_MADE)
      if (made === 'no modes' && !noModes) console.error(NO_LOOK_ON_THIS_DISK)
      noModes = made === 'no modes'
      scratchMade = fresh
      return fresh
    })()
    return scratch
  }

  /**
   * The one look before anything is read or removed by a name this server remembers: the scratch folder, where it
   * stands as this server made it, else null. Where something else stands at its name, or nothing, what lay in it
   * is forgotten: nothing there is this server's to read or to take away. A look that fails says neither: nothing
   * is read or removed, and nothing is forgotten. The answer is for the name that was looked at: a folder that
   * another asker made meanwhile is neither forgotten nor vouched for by it, and what is read or removed after it
   * is what `liesIn` that name.
   */
  const scratchStands = async (): Promise<string | null> => {
    await scratch?.catch(() => undefined)
    const looked = scratchMade
    if (looked === null) return null
    const stands = await isOwnFolder(looked, noModes).catch(() => null)
    if (scratchMade !== looked) return null
    if (stands === false) forgetScratch()
    return stands === true ? looked : null
  }

  /** True where a name this server remembers lies in the scratch folder that was just looked at. */
  const liesIn = (folder: string, name: string): boolean => name.startsWith(folder + path.sep)

  /**
   * Whether a recipe's program is there, as it was found at most half a minute ago; `recipes` are the recipes in
   * force. An ask to look anew (`fresh`) looks, unless the last look ended less than two seconds ago and no turn of
   * that agent has ended since: a turn's end is when the page asks anew for what the turn has just shown.
   */
  const statusOf = async (recipe: HarnessRecipe, recipes: HarnessRecipe[], fresh = false): Promise<HarnessStatus & { file: string | null }> => {
    const key = `${recipe.id}\n${recipe.program}`
    const known = detected.get(key)
    const goodFor = !fresh ? DETECT_FOR_MS : known?.turnSince ? 0 : DETECT_ANEW_FOR_MS
    if (known && Date.now() - known.at < goodFor) return known.status
    const status = await detect(recipe, recipes)
    detected.set(key, { at: Date.now(), status, turnSince: false })
    return status
  }

  // A change someone else makes while the agent works is worth telling the agent about on its next turn.
  const stopListening = workspace.onChange((change: ChangeEvent) => {
    if (change.by === AGENT_LABEL) return
    for (const chat of chats.values()) if (chat.running && chat.diagram === change.id) chat.editedNow = true
  })

  // Should this process end without `close` being called (an error nobody caught, an exit asked for elsewhere),
  // the agents must not outlive it, and the pictures of the person's messages must not stay behind.
  const onExit = (): void => {
    for (const program of live) program.killNow()
    // Looked at as before every use: what stands at the name now may be somebody else's. And nothing here throws:
    // whatever else the process does as it ends comes after this.
    try {
      if (scratchMade !== null && isOwnFolderNow(scratchMade, noModes)) rmSync(scratchMade, { recursive: true, force: true })
    } catch {
      // What could not be taken away stays, as it does where the process is killed outright.
    }
  }
  process.on('exit', onExit)

  const forget = async (chat: Chat): Promise<void> => {
    chats.delete(chat.chatId)
    for (const stream of chat.streams) stream.end()
    chat.streams.clear()
    await chat.settling
    // The chat is no longer among those a look forgets for: its folder goes only where it lies in the folder just looked at.
    const stands = await scratchStands()
    if (stands !== null && chat.workdir !== null && liesIn(stands, chat.workdir)) await rm(chat.workdir, { recursive: true, force: true }).catch(() => undefined)
  }

  const chatOf = (chatId: string): Chat => {
    const known = chats.get(chatId)
    if (known) {
      known.touched = Date.now()
      return known
    }
    const chat: Chat = {
      chatId,
      diagram: null,
      harness: null,
      turns: [],
      running: null,
      session: null,
      lastDoc: null,
      lastDiagram: null,
      named: null,
      editedNow: false,
      editedMeanwhile: false,
      workdir: null,
      workdirReal: null,
      streams: new Set(),
      touched: Date.now(),
      settling: Promise.resolve(),
      recording: Promise.resolve(),
    }
    chats.set(chatId, chat)
    if (chats.size > MAX_CHATS) {
      // The chat nobody has touched for longest, and nobody is using, makes room.
      const idle = [...chats.values()].filter((other) => other !== chat && !other.running && other.streams.size === 0).sort((a, b) => a.touched - b.touched)[0]
      if (idle) void forget(idle)
    }
    return chat
  }

  /** A chat about a diagram as the keeper sees it: its turns as the record says them, and the diagram's name where the chat has read it. */
  const liveOf = (chat: Chat, diagram: string): LiveChat => {
    const named = chat.named?.diagram === diagram ? chat.named : null
    return { chatId: chat.chatId, diagram, diagramName: named?.name ?? null, document: named?.document ?? null, turns: chat.turns.map(describeTurn) }
  }

  /**
   * What the keeper has of a chat, as this server holds a chat that is over: every turn done, and nothing of a
   * session, a working folder or the diagram on record. Null where it keeps none, or none of its turns can be
   * read: there is nothing to read again or to go on with, and an entry that had a diagram and no turn would be
   * of no sort.
   */
  const keptOf = (chatId: string): Pick<Chat, 'diagram' | 'harness' | 'turns'> | null => {
    const kept = keeper.read(chatId)
    if (kept === null || kept.turns.length === 0) return null
    const turns = kept.turns.map(turnFrom)
    return { diagram: kept.facts.diagram, harness: turns[turns.length - 1].harness, turns }
  }

  /**
   * The chat a turn or a listener is for: the map's entry, with the kept turns laid into it where the map has NO
   * TURN of the chat. Not "no entry": a listener makes an empty entry for any id, and a turn that took such an
   * entry for a new chat would be number 1, and its write would replace the kept file whole. Nothing waits in
   * here, so a chat is laid once however many requests ask, into the entry its listeners hang on. `run` then
   * finds no session, and tells the agent the last part of the chat again.
   */
  const chatToGoOn = (chatId: string): Chat => {
    const chat = chatOf(chatId)
    if (chat.turns.length === 0 && !isLeaving(chatId)) Object.assign(chat, keptOf(chatId))
    return chat
  }

  /**
   * A delete, of one chat or of `EVERY_CHAT`. While it waits for an agent to be gone, nothing kept is taken up
   * under that id (`chatToGoOn`) and no turn is started under it (`startTurn`): a message sent in that moment
   * would bring back whole what is being deleted, or leave a chat whose file the delete then removes.
   */
  const deleting = async (id: string, act: () => Promise<void>): Promise<void> => {
    leaving.set(id, (leaving.get(id) ?? 0) + 1)
    try {
      await act()
    } finally {
      const left = (leaving.get(id) ?? 1) - 1
      if (left > 0) leaving.set(id, left)
      else leaving.delete(id)
    }
  }

  const emit = (chat: Chat, turn: Turn, event: StreamEvent['event'], data: Record<string, unknown>): void => {
    const record: StreamEvent = { event, data: { turn: turn.turn, seq: ++turn.seq, ...data } }
    turn.events.push(record)
    for (const stream of chat.streams) write(stream, record.event, record.data)
  }

  const say = (chat: Chat, turn: Turn, delta: string): void => {
    if (turn.done || delta === '') return
    turn.text += delta
    const last = turn.items.at(-1)
    if (last?.type === 'text') last.text += delta
    else turn.items.push({ type: 'text', text: delta })
    emit(chat, turn, 'text', { delta })
  }

  const did = (chat: Chat, turn: Turn, asItCame: string, kind: ActivityKind, diagram?: string): void => {
    if (turn.done) return
    // In letters alone, for the page, the kept chat and an agent that is told the chat again: a mark that is not seen or that turns a line is written by its number.
    const line = showLines(asItCame)
    // The id of a diagram the turn made goes with its line, to the page and into the kept chat: the line opens it.
    const item = diagram === undefined ? { line, kind } : { line, kind, diagram }
    turn.activity.push({ line, kind })
    turn.items.push({ type: 'activity', ...item })
    emit(chat, turn, 'activity', item)
  }

  /**
   * A line with every path under the working folder a turn's program stands in said from that folder: as the disk
   * really names the folder, which is where a program says it stands, and as it was made; then what is left of
   * the scratch folder above it, which holds every other chat's folder. The chat holds no path of the person's
   * disk, and those folders hold the pictures of their messages.
   */
  const offWorkdir = (chat: Chat, turn: Turn, line: string): string => {
    // The turn's own names once its program stands there; until then the chat's, as they stand.
    const places = turn.places.length > 0 ? turn.places : [chat.workdirReal, chat.workdir].filter((place) => place !== null)
    return offPlaces(places, WORKDIR_SAID, line)
  }

  const atWork = (): AtWork[] => {
    const now = Date.now()
    return [...chats.values()]
      .flatMap((chat) => (chat.running === null || chat.diagram === null ? [] : [{ chat: chat.chatId, diagram: chat.diagram, from: chat.running.from, for: Math.max(0, now - Date.parse(chat.running.startedAt)) }]))
      .slice(0, MOST_AT_WORK)
  }

  /** Ends a turn for everyone watching. Only the first call counts. */
  const end = (chat: Chat, turn: Turn, outcome: { ok: boolean; stopped?: boolean; error?: string; cause?: SetupCause }): void => {
    if (turn.done) return
    // A message with pictures that an agent whose calls the server sees answered, well, without one look at them: said as the turn's last line.
    if (outcome.ok && turn.pictures.length > 0 && turn.callsSeen && !turn.looked) did(chat, turn, answeredWithoutLooking(turn.pictures.length), 'other')
    if (outcome.error) {
      // A program's last words may name the working folder, and so may the system's reason for a file it could not write there.
      turn.error = offWorkdir(chat, turn, outcome.error)
      // With the cause its words name, where the words are known (causes.ts): `unknown` otherwise, never a guess.
      emit(chat, turn, 'error', { message: turn.error, cause: outcome.cause ?? causeOf(outcome.error) })
    }
    turn.ok = outcome.ok
    if (outcome.stopped) turn.stopped = true
    turn.endedAt = new Date().toISOString()
    emit(chat, turn, 'done', { ok: outcome.ok, ...(outcome.stopped ? { stopped: true } : {}) })
    turn.done = true
    turn.events = []
    // Read by the style tool's rule while the turn runs, and by nothing after it.
    turn.suggested = []
    if (chat.running === turn) chat.running = null
    running.delete(turn)
    if (chat.diagram !== null) context.tell(atWork())
    // The turn has shown whether its agent answers: the look anew that the page asks for right after it looks.
    for (const [key, known] of detected) if (key.startsWith(`${turn.harness}\n`)) known.turnSince = true
    chat.editedMeanwhile = chat.editedNow
    chat.editedNow = false
    chat.touched = Date.now()
    // The diagram as it is at this moment goes on record: whatever changes after it is news for the agent's
    // next turn. Asked for now, so that a change made right after `done` cannot slip in before it. Then what was
    // said is kept, under the name that read gave for the diagram: `settling` waits for `recording`, so the chat's
    // next turn, a delete and `close` all wait for the write. A chat about a tutorial has no diagram, nothing to
    // put on record, and is never kept.
    const diagram = chat.diagram
    if (diagram !== null) {
      chat.recording = workspace
        .get(diagram)
        .then(
          (stored) => {
            chat.lastDoc = stored.document
            chat.named = namedAs(diagram, stored.document)
          },
          () => {
            chat.lastDoc = null
          },
        )
        .then(() => {
          chat.lastDiagram = diagram
          keeper.keep(liveOf(chat, diagram))
        })
    }
  }

  /**
   * The chat's working folder, made for this user alone where it is not there yet, under the chat's name on a disk
   * (two ids that differ by case alone never share one); with it, asked once, the name the disk really has for it.
   */
  const workdirOf = async (chat: Chat): Promise<string> => {
    const under = await scratchFolder()
    // A chat that was deleted while a message of it waited is none a look forgets for: the name it kept is let go here.
    if (chat.workdir !== null && !liesIn(under, chat.workdir)) forgetWorkdir(chat)
    chat.workdir ??= path.join(under, nameOnDisk(chat.chatId))
    await makeOwnFolder(chat.workdir, noModes)
    chat.workdirReal ??= await realpath(chat.workdir)
    return chat.workdir
  }

  /** Lets the working copies of a turn's pictures go: its cards stay, and the address says of each picture that it is gone. */
  const dropCopies = async (turn: Turn): Promise<void> => {
    const files = turn.copies.splice(0)
    const stands = files.length > 0 ? await scratchStands() : null
    if (stands !== null) await removeCopies(files.filter((file) => liesIn(stands, file)))
  }

  /**
   * Writes a turn's pictures into the chat's working folder and lets the turn's own bytes go; then holds the
   * chat's copies to their bound, the oldest turns' first and never this turn's. Answers what the agent is told
   * of the pictures; null for a turn with none.
   */
  const layPictures = async (chat: Chat, turn: Turn): Promise<TurnPictures | null> => {
    const held = turn.held
    if (held === null) return null
    turn.copies = await writeCopies(await workdirOf(chat), turn.turn, turn.pictures.map((card, at) => ({ ...card, data: held[at] })))
    turn.held = null
    const withCopies = chat.turns.filter((one) => one.copies.length > 0)
    const going = copiesToGo(withCopies.map((one) => ({ turn: one.turn, bytes: bytesOf(one.pictures) })))
    await Promise.all(withCopies.filter((one) => going.includes(one.turn)).map(dropCopies))
    return { chat: chat.chatId, turn: turn.turn, pictures: turn.pictures.map((card, at) => ({ ...card, path: turn.copies[at] })) }
  }

  /** Writes what the harness needs into a working folder (a chat's, or a trial's, which has the id of no chat) and returns the values for the recipe's places. */
  const prepare = async (workdir: string, chatId: string, recipe: HarnessRecipe, prompt: string, system: string, session: string, diagram: string): Promise<PlaceValues> => {
    const url = context.serverUrl()
    const needsTools = uses(recipe, 'mcpConfig') || uses(recipe, 'mcpEntry')
    const entry = needsTools ? mcpEntry() : ''
    if (entry === null) {
      throw new Error(`${TOOLS_NOT_BUILT}. Run "npm run build" in ${packageRoot()}, then start the server again.`)
    }
    const values: PlaceValues = {
      prompt,
      systemPrompt: system,
      mcpConfig: path.join(workdir, 'mcp.json'),
      session,
      serverUrl: url,
      workdir,
      node: process.execPath,
      mcpEntry: entry,
      diagram,
      chatId,
    }
    if (uses(recipe, 'mcpConfig')) {
      // The address is given explicitly, so the tools attach to THIS server: what the agent draws shows up in the
      // person's tab. The line is the one every recipe starts the tools by: it tells the process its chat.
      const servers = { [toolsKey(recipe)]: { ...(fillJson(MCP_SERVER, values) as Record<string, unknown>), env: addressVariables(url) } }
      await writeFile(values.mcpConfig, `${JSON.stringify({ mcpServers: servers }, null, 2)}\n`)
    }
    for (const file of recipe.files ?? []) {
      const target = path.resolve(workdir, file.path)
      if (!target.startsWith(workdir + path.sep)) throw new Error(`the harness recipe wants a file outside the chat's working folder (${file.path}).`)
      await mkdir(path.dirname(target), { recursive: true })
      await writeFile(target, file.text !== undefined ? fill(file.text, values) : `${JSON.stringify(fillJson(file.json, values), null, 2)}\n`)
    }
    return values
  }

  /**
   * The folder of a trial of an agent: in the scratch folder, for this user alone, under a name no chat can bear
   * (`TRIAL_FOLDER`), so that no chat's folder is ever a trial's. It goes when the trial has ended, only where it
   * lies in the scratch folder that was just looked at: never by a remembered name alone.
   */
  const trialFolder = async (): Promise<TrialFolder> => {
    const folder = path.join(await scratchFolder(), TRIAL_FOLDER)
    await makeOwnFolder(folder, noModes)
    const places = [...new Set([await realpath(folder).catch(() => folder), folder])]
    return {
      folder,
      off: (line) => offPlaces(places, TRIAL_SAID, line),
      remove: async () => {
        const stands = await scratchStands()
        if (stands !== null && liesIn(stands, folder)) await rm(folder, { recursive: true, force: true }).catch(() => undefined)
      },
    }
  }

  // The trial of an agent (agentTrial.ts) goes the road of a turn: each of these is what `run` goes by.
  const trials = createTrials({
    config,
    setup,
    statusOf,
    makeFolder: trialFolder,
    prepare: (workdir, recipe, prompt, system, session) => prepare(workdir, '', recipe, prompt, system, session, ''),
    live,
    grace: () => wait(RESULT_GRACE_MS),
    now: () => Date.now(),
  })

  /** The files of a turn's message as the agent is told of them: each that has a place, with its name. The prompt is made from this list, and the good end of the turn asks the same list whether a file was to be drawn. */
  const filesTold = (turn: Turn) => turn.messageFiles.flatMap((file) => (file.place ? [{ ...file.place, name: file.name }] : []))

  /**
   * The good end of a turn. Where the turn was told how to draw the one text file of its message and made a
   * diagram, the workspace is asked first whether a diagram that it made holds the note of that file
   * (./fromFile/noteOwed.ts); where none does, the turn says so as its line and then ends. It is asked once a
   * turn, and a second caller waits for the same asking. Until it has answered the turn is not done: a stop or
   * the bound of time ends it as they end any turn, and nothing is said of a note then. Every other turn ends
   * in this very tick. A turn about a tutorial is told of no file.
   */
  const endWell = (chat: Chat, turn: Turn, subject: Subject): Promise<void> | void => {
    if (turn.noteLook !== undefined) return turn.noteLook
    const made = turn.items.flatMap((item) => (item.type === 'activity' && item.diagram !== undefined ? [item.diagram] : []))
    const owed = turn.done ? false : noteOwed(subject.sort === 'tutorial' ? null : drawnName(filesTold(turn)), made, async (id) => (await workspace.get(id)).document)
    if (owed === false) return end(chat, turn, { ok: true })
    turn.noteLook = owed.then((said) => {
      // The line opens nothing: it carries no id of a diagram.
      if (said) did(chat, turn, leftNoNote(turn.harnessName), 'other')
      end(chat, turn, { ok: true })
    })
    return turn.noteLook
  }

  /**
   * What the agent is told before the person's message. Of a diagram: the document as the workspace holds it now,
   * and what changed since the chat's last turn. Of a tutorial: what the tab said of it, and no diagram is read.
   */
  const accountOf = async (chat: Chat, turn: Turn, subject: Subject, ui: UiState, earlier: EarlierTurn[], pictures: TurnPictures | null, folder: string | null): Promise<string> => {
    if (subject.sort === 'tutorial') return tutorialPrompt({ lines: subject.lines, ui, earlier, message: turn.message })
    const stored = await workspace.get(subject.id)
    const style = await readStyle(workspace.dir)
    // Said once in a chat: the person's file is not told whole (./style.ts).
    if (style.problem !== undefined && chat.styleSaid !== true) {
      chat.styleSaid = true
      did(chat, turn, styleSaid(style.problem), 'other')
    }
    return turnPrompt({
      id: subject.id,
      document: stored.document,
      ui,
      before: chat.lastDiagram === subject.id ? chat.lastDoc : null,
      previousDiagram: chat.lastDiagram,
      editedMeanwhile: chat.editedMeanwhile,
      earlier,
      message: turn.message,
      folder,
      pictures,
      messageFiles: filesTold(turn),
      style: style.text,
    })
  }

  /** One turn, from the harness starting to its processes being gone. Never rejects. */
  const run = async (chat: Chat, turn: Turn, recipe: HarnessRecipe, program: string, subject: Subject, ui: UiState, limits: AgentLimits): Promise<void> => {
    let started: RunningProgram | null = null
    let timer: ReturnType<typeof setTimeout> | null = null
    // Claude Code's stream prints what a tool hands the agent, a picture it looked at among it: a turn with pictures
    // may write the limit and twice their weight as base64 (two looks at each), and its stop names the pictures.
    const mostOutput = limits.outputBytes + 2 * weightAsBase64(turn.pictures)
    const wroteTooMuch = `The agent was stopped: it wrote more than this server accepts in one turn (${size(mostOutput)}${turn.pictures.length > 0 ? ', your pictures counted twice). If it happens again, send fewer pictures, or smaller ones.' : ').'}`
    // What the scrubber holds back of the answer's last words (scrub.ts): said before a stop ends the turn.
    let heldBack: () => void = () => undefined
    // Stopping ends the turn at once for whoever is watching; the processes follow.
    turn.stop = (why) => {
      if (turn.done) return
      heldBack()
      end(
        chat,
        turn,
        why === 'stopped'
          ? { ok: false, stopped: true }
          : why === 'closing'
            ? { ok: false, stopped: true, error: 'The server was shut down, so the agent was stopped.' }
            : why === 'timeout'
              ? { ok: false, error: `The agent was stopped: it took longer than ${duration(limits.turnSeconds)}, which is as long as one turn may take.` }
              : { ok: false, error: wroteTooMuch },
      )
      started?.kill()
    }

    const previous = chat.settling
    let release: () => void = () => undefined
    chat.settling = new Promise<void>((resolve) => {
      release = resolve
    })
    try {
      // The turn before must be all the way over: its processes gone, the diagram as it left it on record.
      await previous
      // The message's pictures are written first, of a turn that was stopped in that wait too: its record says them, and the address gives them back.
      const pictures = await layPictures(chat, turn)
      if (turn.done) return
      // Looked at before a session is taken up, by the look that makes the folder anew where it went or is refused:
      // the session an agent filed under the chat's folder goes with it here, and not after it was asked for from
      // a folder that does not have it.
      await scratchFolder()
      // A session is taken up by the agent that made it, in the folder it was made in: a harness keeps what it
      // was told at a session's start, and files its sessions by the folder it stands in.
      // The turn's folder is read once, here: the context names this value, and the program is started in it.
      const folder = turn.folder?.real ?? null
      const resuming = recipe.resumeArgs !== undefined && chat.session !== null && chat.session.harness === recipe.id && chat.session.folder === folder
      const session = resuming && chat.session ? chat.session.id : randomUUID()
      // A session that is not taken up now will not know this turn: it is let go, so that its agent, asked again, is told the conversation.
      if (!resuming) chat.session = null
      const earlier = resuming ? [] : chat.turns.filter((other) => other !== turn && other.done).map((other) => retold(chat.chatId, other, recipe.id))
      // The turn's first word on the stream: how the agent takes the chat up. A turn that was stopped in the waits above has ended, and nothing follows its end.
      if (!turn.done) emit(chat, turn, 'began', { chat: resuming ? CHAT_BEGAN.remembered : earlier.length > 0 ? CHAT_BEGAN.told : CHAT_BEGAN.new })
      const account = await accountOf(chat, turn, subject, ui, earlier, pictures, folder)
      const system = systemPrompt(folder !== null, turn.web, toolsKey(recipe))
      // A harness with no place for standing instructions gets them at the top of the prompt.
      const prompt = uses(recipe, 'systemPrompt') ? account : `${system}\n\n${account}`
      // A turn about a tutorial has no diagram to name: the recipe's place for the id is empty.
      const values = await prepare(await workdirOf(chat), chat.chatId, recipe, prompt, system, session, subject.sort === 'diagram' ? subject.id : '')
      // Kept by the turn from here on: its program stands in this folder, and says so, also after the chat forgot the name.
      turn.places = [...new Set([chat.workdirReal ?? values.workdir, values.workdir])]
      // A session is filed only while the chat's folder is the one this turn stood in: a session of a folder that
      // went meanwhile would not be found from the next, and the chat's next message would ask for it there. A turn
      // that stood in a folder of the person's files its session under that folder, which does not go with the chat's own.
      const inItsFolder = (): boolean => folder !== null || chat.workdir === values.workdir
      if (turn.done) return

      // The recipe's own arguments and environment, and what the lists of the chosen model and effort add. Every
      // string of it is the server's: the request named ids, and `chooseOption` found the recipe's options. Of
      // the web the request named a stand; a host among the arguments is one ./web.ts read from the person's message.
      const { args, env: extra } = commandOf(recipe, resuming, turn.chosen, values, folder !== null, turn.web)
      // What the program finds in its environment (childEnv.ts), and the keys in it, which its words are scrubbed of.
      const { env, keys } = await setup.envFor(recipe, extra, values.serverUrl)
      // A turn that was stopped in that wait starts nothing.
      if (turn.done) return

      let result: { ok: boolean; message?: string } | null = null
      let announce: () => void = () => undefined
      const announced = new Promise<void>((resolve) => {
        announce = resolve
      })
      // The chat holds no path of the person's disk: a path under the working folder is said from it, then a path
      // under the turn's folder from that folder. The working folder comes first: a folder of the person's that
      // holds the temporary folder would else leave the scratch folder's name.
      const offFolders = (line: string): string => (folder === null ? offWorkdir(chat, turn, line) : saidFromFolder(offWorkdir(chat, turn, line), folder))
      const parser = scrubbedParser(recipe.output, keys, {
        // From its result on nothing more of the program is taken into the turn, also while a turn that went well waits for the look at its note.
        text: (delta) => {
          if (result === null) say(chat, turn, delta)
        },
        activity: (line, kind, diagram, look) => {
          if (result !== null) return
          // A look counts where the agent itself made it at the pictures of this message; one at an earlier message's
          // is said as that, a sub-agent's too.
          const here = look !== undefined && look.chat === chat.chatId && look.turn === turn.turn
          if (here && lookedAtPictures(line)) turn.looked = true
          did(chat, turn, offFolders(look !== undefined && !here ? lookedElsewhere(line) : line), kind, diagram)
        },
        session: (id) => {
          if (inItsFolder()) chat.session = { harness: recipe.id, id, folder }
        },
        result: (ok, message) => {
          // The first result alone counts.
          if (result !== null) return
          result = { ok, message }
          // The turn is over for whoever is watching the moment the harness says so; its processes follow.
          if (ok) void endWell(chat, turn, subject)
          else end(chat, turn, { ok: false, error: message ?? `${recipe.name} could not finish.` })
          announce()
        },
      })
      heldBack = parser.letOut

      let bytes = 0
      const complaint = complaintOf(keys)
      // The folder was checked when the message came; the whole check is asked once more now, in the moment
      // before the start: a folder that went meanwhile, or one that was taken away with a link to another place
      // put at its path, ends the turn in a sentence, and nothing is started.
      const checked = turn.folder === null ? null : await folderAtStart(turn.folder, homeFolders())
      // A turn that was stopped in that wait starts nothing: the stop found no process to end, and nothing could stop one started now.
      if (turn.done) return
      if (typeof checked === 'string') {
        end(chat, turn, { ok: false, error: checked })
        return
      }
      // The files of the message are asked once more as well: one that went, or that is another file by now,
      // ends the turn in a sentence that names it by its name alone, and nothing is started.
      const lost = turn.folder === null || turn.messageFiles.length === 0 ? null : await filesAtStart(turn.messageFiles, turn.folder.is)
      if (turn.done) return
      if (lost !== null) {
        end(chat, turn, { ok: false, error: lost })
        return
      }
      // Where the process stands. What the server wrote for it is in the chat's working folder, handed over by whole paths.
      // In a folder of the person's the launcher is started there in the program's place: it becomes the program only
      // where the check was made, so a link put at the folder's path after the second asking starts nothing. Where
      // the launcher cannot become the program, the program is started on the folder's path, as it always was.
      // The launcher's own node is started without the turn's NODE_OPTIONS (it would load by it from the folder,
      // before it has asked where it stands); the launcher hands the program the turn's environment whole.
      const stdin = recipe.stdin === 'prompt' ? prompt : undefined
      const launcher = checked === null || folder === null ? null : folderLauncher()
      const child =
        launcher !== null && checked !== null && folder !== null
          ? startProgram(process.execPath, [NO_WARNING_OF_NODE, launcher, checkedAsText(checked), program, ...args], { cwd: folder, env: launcherEnvironment(env), stdin })
          : startProgram(program, args, { cwd: folder ?? values.workdir, env, stdin })
      started = child
      live.add(child)
      timer = setTimeout(() => turn.stop('timeout'), limits.turnSeconds * 1000)
      child.onOutput((chunk) => {
        if (turn.done || result !== null) return
        bytes += Buffer.byteLength(chunk)
        if (bytes > mostOutput) turn.stop('output')
        else parser.push(chunk)
      })
      child.onErrorOutput(complaint.push)

      // Over when the process is gone, or a little after it said so itself (then it is made to go).
      const exit = await Promise.race([child.exited, announced.then(() => wait(RESULT_GRACE_MS)).then(() => null)])
      if (exit === null) child.kill()
      if (!turn.done && result === null) parser.end()
      const outcome = result as { ok: boolean; message?: string } | null
      // What the program wrote to standard error is asked once, now that it is gone: the launcher's own line is
      // read in it, and a failing sentence's detail.
      const complained = complaint.end()
      // A process that began as the launcher: the launcher's own two ends are told apart from the program's.
      const refused = launcher === null || !exit ? null : launcherEnded(exit.code, complained)
      if (outcome?.ok) {
        // The program said that it went well: the end that its result began, waited for.
        await endWell(chat, turn, subject)
      } else if (exit?.error) {
        end(chat, turn, { ok: false, error: `${recipe.name} could not be started: ${exit.error.message}` })
      } else if (refused === 'elsewhere') {
        end(chat, turn, { ok: false, error: folderChanged(turn.folder?.written ?? '') })
      } else if (refused !== null) {
        end(chat, turn, { ok: false, error: `${recipe.name} could not be started: ${refused.cannotStart}` })
      } else if (outcome) {
        end(chat, turn, { ok: false, error: outcome.message ?? `${recipe.name} could not finish.` })
      } else if (exit && exit.code === 0 && (recipe.output === 'text' || turn.text.trim() !== '')) {
        await endWell(chat, turn, subject)
      } else if (exit && exit.code === 0) {
        end(chat, turn, { ok: false, error: `${recipe.name} ended without an answer.` })
      } else {
        const how = exit && exit.code !== null ? ` (exit code ${exit.code})` : exit?.signal ? ` (${exit.signal})` : ''
        // The folder is taken off before the words are cut: a cut in the middle of its path would leave the path's beginning.
        const detail = lastWords(offWorkdir(chat, turn, complained))
        // The cause is named from all the program complained of, also from what the kept end no longer holds.
        end(chat, turn, { ok: false, error: `${recipe.name} stopped with an error${how}${detail ? `: ${detail}` : '.'}`, cause: complaint.cause() })
      }
      if (recipe.output === 'text' && recipe.resumeArgs && turn.ok && inItsFolder()) chat.session = { harness: recipe.id, id: session, folder }
      // A session that could not be picked up again is not tried a second time: the next turn starts afresh. Where
      // the launcher refused, no agent was asked: the session stands, as after the same sentence from the second asking.
      if (resuming && refused === null && !turn.ok && !turn.stopped && turn.text === '' && turn.activity.length === 0) chat.session = null
      await child.exited
      live.delete(child)
    } catch (error) {
      end(chat, turn, { ok: false, error: `The agent could not be started: ${whyNot(error)}` })
    } finally {
      if (timer) clearTimeout(timer)
      if (started) live.delete(started)
      // Pictures that could not be written are not held on.
      turn.held = null
      await chat.recording
      release()
    }
  }

  /**
   * What a turn's request is about: the diagram it names or the tutorial it carries. Both, neither, or either in a
   * wrong shape is refused. A key that holds null names nothing: beside the other key it is read as left out, as
   * "model" and "effort" are, so a sender that writes every key of a turn about a diagram is answered as it always
   * was; alone it is that subject in a wrong shape. So is a tutorial with no line that says anything: the agent
   * would be told the heading and nothing under it, and have nothing to answer from.
   */
  const subjectOf = (body: Record<string, unknown>): Subject => {
    const diagram = body.diagram === null && body.tutorial !== undefined ? undefined : body.diagram
    const tutorial = body.tutorial === null && body.diagram !== undefined ? undefined : body.tutorial
    if (diagram !== undefined && tutorial !== undefined) refuse(400, 'Send "diagram" or "tutorial", not both.')
    if (tutorial !== undefined) {
      const lines = readTutorial(tutorial)
      if (lines === null || lines.length === 0) refuse(400, '"tutorial" must be { "lines": [ … ] }: what the app says of the tutorial in hand.')
      return { sort: 'tutorial', lines }
    }
    if (diagram === undefined) refuse(400, WHAT_TO_SEND)
    if (!namesDiagram(diagram)) refuse(400, '"diagram" must be the id of a diagram in the workspace.')
    return { sort: 'diagram', id: diagram }
  }

  const startTurn = async (req: IncomingMessage, res: ServerResponse, chatId: string, place: Place): Promise<void> => {
    // A message that is larger with its pictures than a turn takes is told so in the turn's own words where the
    // turn's bound is the smaller one; on a server started with less, the server's own sentence is the right one.
    if (MAX_TURN_BODY <= context.maxBody && Number(req.headers['content-length'] ?? 0) > MAX_TURN_BODY) {
      // Read away, as the server reads a body it refuses: the sender would else write into a closed socket and never read the answer.
      req.resume()
      return context.send(res, 413, { error: `The message with its pictures is larger than this server takes for one message (${size(MAX_TURN_BODY)}). Send fewer pictures, or smaller ones.`, code: 'message-too-large' })
    }
    const body = await context.readJson(req, Math.min(context.maxBody, MAX_TURN_BODY))
    if (!isRecord(body)) refuse(400, WHAT_TO_SEND)
    const settings = await config()
    const { message, harness } = body
    const subject = subjectOf(body)
    if (typeof message !== 'string' || message.trim() === '') refuse(400, '"message" must say what the agent should do.')
    if (message.length > settings.limits.messageChars) refuse(413, `The message is longer than this server accepts (${settings.limits.messageChars} characters). Say it in fewer words, or in several messages.`)
    // The words of the message that the app wrote into the message box, where the request names them: kept for the style tool's rule alone.
    const suggested = suggestedAsked(body.suggested, message)
    if ('error' in suggested) refuse(400, suggested.error)
    // The pictures that go with the message, checked whole before anything is looked up: a refusal starts nothing and waits for nothing.
    const taken = readPictures(body.pictures, { tutorial: subject.sort === 'tutorial', said: size })
    if ('status' in taken) return context.send(res, taken.status, { error: taken.error, code: taken.code })
    if (harness !== undefined && typeof harness !== 'string') refuse(400, '"harness" must be the id of a harness: GET /api/agent/harnesses lists them.')
    // The id picks one of the server's own recipes. Nothing else in the request has any say in what is started.
    const wanted = harness ?? settings.default
    const recipe = settings.harnesses.find((item) => item.id === wanted)
    if (!recipe) {
      return context.send(res, 400, { error: setup.noHarness(settings, wanted), code: 'unknown-harness' })
    }
    // The same for the model and the effort: each names an option of that recipe's own list, or is left out.
    // What is not on the list is refused here, with the sentence that says which; it never gets further.
    const model = chooseOption(recipe, 'model', body.model)
    if ('error' in model) return context.send(res, 400, { error: model.error, code: 'unknown-model', harness: recipe.id })
    const effort = chooseOption(recipe, 'effort', body.effort)
    if ('error' in effort) return context.send(res, 400, { error: effort.error, code: 'unknown-effort', harness: recipe.id })
    // The files the message is about, where the request names some: who sent it is asked first, before the list
    // is read and before any path is looked at (./file.ts).
    const asked = filesAsked(body.files, req, { thisComputerOnly: context.thisComputerOnly === true, tutorial: subject.sort === 'tutorial' })
    if ('status' in asked) return context.send(res, asked.status, { error: asked.error, code: asked.code })
    // What the agent is given of the web, by an id as well: one of three stands, or left out, which is none of it.
    const web = chooseWeb(body.web, recipe, { tutorial: subject.sort === 'tutorial', thisComputerOnly: context.thisComputerOnly === true })
    if ('error' in web) return context.send(res, web.status, { error: web.error, code: web.code, harness: recipe.id })
    const noWholeWeb = wholeWebRefused(asked, web.stand)
    if (noWholeWeb !== null) return context.send(res, noWholeWeb.status, { error: noWholeWeb.error, code: noWholeWeb.code })
    // The folder to start in, when the request names one: checked whole before anything is read or looked for, so
    // that a refusal starts nothing and asks no program for its version.
    const folder = await startFolder(body.folder, { tutorial: subject.sort === 'tutorial', thisComputerOnly: context.thisComputerOnly === true, recipe, homes: homeFolders() })
    if ('status' in folder) return context.send(res, folder.status, { error: folder.error, code: folder.code })
    // A message with files holds a place from here until it is answered or its turn runs: a message that is one too
    // many is refused before a file is read.
    if (asked.length > 0) {
      const full = noPlace(settings.limits.maxRunning)
      if (full !== null) return context.send(res, 429, { error: full, code: 'too-many-turns' })
      place.take()
    }
    // Each file is checked whole, and must lie under that folder: one that is refused and the message is not taken.
    // "told" says back the marks of files that stopped this message once (./fileSecret.ts).
    const messageFiles = await filesTaken(asked, folder.folder === null ? null : folder.is, { homes: homeFolders() }, body.told)
    if ('status' in messageFiles) {
      const { status, error, code } = messageFiles
      return context.send(res, status, { error, code, ...('file' in messageFiles ? { file: messageFiles.file } : {}), ...('judged' in messageFiles ? { judged: messageFiles.judged } : {}) })
    }
    // The diagram must be there. Its name is what a list calls it while this turn works: the turn's end reads it again.
    const named = subject.sort === 'diagram' ? namedAs(subject.id, (await workspace.get(subject.id)).document) : null
    const status = await statusOf(recipe, settings.harnesses)
    if (!status.installed || status.file === null) {
      return context.send(res, 422, { error: setup.notInstalled(recipe, status.note), code: 'harness-not-installed', harness: recipe.id })
    }

    // Nothing waits from here on, so two requests cannot both find the chat free. The server may have begun to
    // close while this one waited: what it started now nothing would end, and what it wrote nothing would remove.
    // Its own place is given back first: its turn is counted here or it is answered, and it never counts twice.
    place.leave()
    if (closed) refuse(503, CLOSING)
    if (isLeaving(chatId)) {
      return context.send(res, 409, { error: 'Chats are being deleted right now. Send the message again in a moment.', code: 'chat-leaving' })
    }
    const chat = chatToGoOn(chatId)
    const was = sortOf(chat)
    if (was !== null && was !== subject.sort) {
      return context.send(res, 409, { error: `This chat is about a ${was}: start another chat for a ${subject.sort}.`, code: 'chat-of-another-sort' })
    }
    if (chat.running) {
      return context.send(res, 409, { error: 'The agent is still working on the last message in this chat. Stop it, or wait for it to finish.', code: 'turn-running', turn: chat.running.turn })
    }
    const full = noPlace(settings.limits.maxRunning)
    if (full !== null) return context.send(res, 429, { error: full, code: 'too-many-turns' })
    const turn: Turn = {
      turn: (chat.turns.at(-1)?.turn ?? 0) + 1,
      message,
      harness: recipe.id,
      harnessName: recipe.name,
      from: fromOf(context.clientOf(req)),
      chosen: { model: model.option, effort: effort.option },
      folder: folder.folder === null ? null : { real: folder.folder, written: folder.written, is: folder.is },
      messageFiles,
      web: webGiven(web.stand, message),
      suggested,
      pictures: taken.pictures.map(({ type, bytes }) => ({ type, bytes })),
      held: taken.pictures.length > 0 ? taken.pictures.map((picture) => picture.data) : null,
      copies: [],
      places: [],
      callsSeen: recipe.output === 'claude-stream-json',
      looked: false,
      text: '',
      activity: [],
      items: [],
      done: false,
      startedAt: new Date().toISOString(),
      events: [],
      seq: 0,
      stop: () => undefined,
    }
    chat.turns.push(turn)
    if (chat.turns.length > MAX_TURNS) {
      const oldest = chat.turns.shift()
      // It takes the working copies of its pictures with it: the address could no longer name them.
      if (oldest) void dropCopies(oldest)
    }
    chat.running = turn
    if (subject.sort === 'diagram') chat.diagram = subject.id
    if (named !== null) chat.named = named
    chat.harness = recipe.id
    chat.editedNow = false
    running.add(turn)
    if (subject.sort === 'diagram') context.tell(atWork())
    const over = context.turnBegins?.()
    void run(chat, turn, recipe, status.file, subject, readUi(body.ui), settings.limits).finally(over)
    context.send(res, 202, { chatId, turn: turn.turn })
  }

  const listen = (req: IncomingMessage, res: ServerResponse, chatId: string): void => {
    const chat = chatToGoOn(chatId)
    if (chat.streams.size >= MAX_LISTENERS) refuse(429, 'Too many tabs are listening to this chat.')
    context.streams?.(res)
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    })
    res.write('retry: 2000\n\n')
    // `hello` says where the chat stands; a turn that is running is then sent again from its start (every
    // event carries its number in the turn, `seq`, so a listener that already has some can tell).
    write(res, 'hello', { chatId, running: chat.running?.turn ?? null, turns: chat.turns.length })
    if (chat.running) for (const record of chat.running.events) write(res, record.event, record.data)
    const beat = setInterval(() => res.write(': keep-alive\n\n'), 20_000)
    beat.unref()
    chat.streams.add(res)
    req.on('close', () => {
      clearInterval(beat)
      chat.streams.delete(res)
    })
  }

  /**
   * The pictures of one message, for the tool that shows them to an agent, for a page that was loaded again and for
   * a script: from the turn's own bytes while it holds them, else from the working copy; of a picture the server
   * has no more, its card and that it is gone. JSON, so that no file is ever served for a browser to draw.
   *
   * `byAgent`: the ask comes under the agent's label, as the tool's does. A picture is shown to the agent it was
   * sent to and to no other: the thumbnail's own words told the person where it goes, and a change of agent must
   * not send it to a second provider behind them. So where the chat's agent, the one that works in it now or
   * worked in it last, is another than the turn's, every picture is answered as gone, with to whom it went.
   */
  const sendPictures = async (res: ServerResponse, chatId: string, query: URLSearchParams, byAgent: boolean): Promise<void> => {
    const held = chats.get(chatId)
    const turns = held && held.turns.length > 0 ? held.turns : keptOf(chatId)?.turns
    if (turns === undefined) refuse(404, noSuchChat(chatId))
    const asked = askedPictures(query)
    if ('error' in asked) refuse(400, asked.error)
    const turn = turns.find((one) => one.turn === asked.turn)
    const cards = turn?.pictures ?? []
    const places = placesAsked(asked, cards.length)
    if (!Array.isArray(places)) refuse(404, places.error)
    const wentTo = byAgent && held !== undefined && turn !== undefined && turn.harness !== held.harness ? brief(turn.harnessName, 60) : null
    // A copy is read only where it lies in the scratch folder as this server made it: else its name went with the look.
    const stands = wentTo === null && turn !== undefined && turn.copies.length > 0 ? await scratchStands() : null
    const copies = stands === null || turn === undefined ? [] : turn.copies.map((copy) => (liesIn(stands, copy) ? copy : undefined))
    // A turn's own bytes are not for an agent: its own is started only after they were written, so one that asks before is another's process.
    const ownBytes = byAgent ? null : (turn?.held ?? null)
    const pictures = await Promise.all(
      places.map(async (n) => {
        const copy = copies[n - 1]
        const bytes = wentTo !== null ? null : (ownBytes?.[n - 1] ?? (copy === undefined ? null : await readCopy(copy, cards[n - 1])))
        return { n, ...cards[n - 1], ...(bytes === null ? { gone: true as const } : { data: Buffer.from(bytes).toString('base64') }) }
      }),
    )
    const served: ServedPictures = { chatId, turn: asked.turn, count: cards.length, ...(wentTo !== null ? { wentTo } : {}), pictures }
    context.send(res, 200, served)
  }

  const describeChat = (chat: Pick<Chat, 'chatId' | 'diagram' | 'harness' | 'running' | 'turns' | 'session'>): Record<string, unknown> => ({
    chatId: chat.chatId,
    diagram: chat.diagram,
    harness: chat.harness,
    running: chat.running?.turn ?? null,
    // The agent whose own session the chat holds: asked again it takes that session up, and remembers the whole
    // chat (`run` lets a session go when another agent answers). Any other agent is told the last part of the
    // chat again. Never the session's id.
    remembers: chat.session?.harness ?? null,
    turns: chat.turns.map(describeTurn),
  })

  /**
   * A tool of the agent of a chat works only in the running turn of its own chat about a drawing. Answers the
   * chat and that turn: the turn is null where nobody knows the chat, where the chat is about no drawing (a chat
   * about a tutorial) or where no turn runs.
   */
  const runningTurnOf = (chatId: string): { chat: Chat | undefined; turn: Turn | null } => {
    const chat = chats.get(chatId)
    return { chat, turn: chat !== undefined && chat.diagram !== null ? chat.running : null }
  }

  /**
   * What the agent of a chat is answered where it asks, in a diagram, for a thing that is held to a typed turn
   * (./presentHold.ts): `elsewhere` where its running turn is about another diagram, else what `refused` says of
   * the message of that turn.
   */
  const heldToTypedTurn = (chatId: string, diagram: string, elsewhere: string, refused: typeof presentRefused): string | null => {
    const { chat, turn } = runningTurnOf(chatId)
    if (turn && chat?.diagram !== diagram) return elsewhere
    return refused(turn?.message ?? null, turn?.suggested)
  }

  /**
   * Sets the person's style guide as a request asks (./style.ts): by the person's own hand (Settings), by "Put
   * back" beside a turn's change, or by the agent's tool, which is held to its rule: only in a running turn of
   * its chat about a diagram, whose message names the style guide. Answers why not, or null.
   */
  const setStyleNow = async (asked: StyleAsk): Promise<{ status: number; error: string; code: string } | null> => {
    if ('back' in asked) {
      const turn = chats.get(asked.back.chat)?.turns.find((one) => one.turn === asked.back.turn)
      const kept = await putBack(workspace.dir, turn?.style)
      if (kept !== null) return { status: 409, error: kept, code: 'style-not-put-back' }
      if (turn) turn.style = undefined
      return null
    }
    if (!('chat' in asked)) {
      const failed = await keepStyle(workspace.dir, asked.text)
      return failed === null ? null : { status: 500, error: failed, code: 'style-not-written' }
    }
    const { chat, turn } = runningTurnOf(asked.chat)
    const refused = toolRefused(turn?.message ?? null, turn?.suggested)
    if (chat === undefined || turn === null || refused !== null) return { status: 403, error: refused ?? toolRefused(null) ?? '', code: 'style-not-asked' }
    const deed = await changeForTurn(workspace.dir, asked.text, turn.style)
    if ('error' in deed) return { status: 409, error: deed.error, code: 'style-not-changed' }
    turn.style = deed
    // An agent whose calls the server sees has the deed's line from its own stream, once the call has come back.
    if (!turn.callsSeen) did(chat, turn, STYLE_CHANGED, 'change')
    return null
  }

  /** The last change of the style guide that was asked for, settled or not. */
  let styleSettled: Promise<unknown> = Promise.resolve()
  /**
   * Changes of the style guide take turns: a turn's second call finds what its first recorded, so "Put back"
   * brings back what the file held before the turn, however an agent's calls arrive.
   */
  const setStyle = (asked: StyleAsk): ReturnType<typeof setStyleNow> => {
    const mine = styleSettled.then(() => setStyleNow(asked))
    styleSettled = mine.catch(() => undefined)
    return mine
  }

  return {
    atWork,
    // Each held to the running turn of that chat about that diagram (`heldToTypedTurn`), as the style guide's tool is (`setStyleNow`).
    presentRefused: (chatId, diagram) => heldToTypedTurn(chatId, diagram, NOT_IN_THIS_DRAWING, presentRefused),
    windowRefused: (chatId, diagram) => heldToTypedTurn(chatId, diagram, WINDOW_NOT_IN_THIS_DRAWING, windowRefused),
    workRefused: (chatId, diagram) => heldToTypedTurn(chatId, diagram, WORK_NOT_IN_THIS_DRAWING, workRefused),
    switchRefused: (chatId, diagram) => heldToTypedTurn(chatId, diagram, SWITCH_NOT_IN_THIS_DRAWING, switchRefused),
    async handle(req, res, parts, query) {
      const method = req.method ?? 'GET'
      const allow = (...methods: string[]): void => {
        if (!methods.includes(method)) refuse(405, `${method} is not supported here. Use ${methods.join(' or ')}.`)
      }
      // These endpoints start programs and spend the person's tokens: of web pages, only this server's own is answered.
      if (!fromOwnPage(req)) refuse(403, `The agent chat answers the ${NAME.display} app this server serves and programs on this machine, not other web pages.`)
      if (closed) refuse(503, CLOSING)

      if (parts.length === 1 && parts[0] === 'harnesses') {
        allow('GET')
        const settings = await config()
        const statuses = await Promise.all(settings.harnesses.map((recipe) => statusOf(recipe, settings.harnesses, query.has('refresh'))))
        // The default leads, then the rest in the order they are defined.
        const ordered = [...statuses.filter((status) => status.id === settings.default), ...statuses.filter((status) => status.id !== settings.default)]
        const harnesses = ordered.map((status) => {
          // What a person may choose for it: the ids and the names of its lists, and nothing of how they are passed on.
          const recipe = settings.harnesses.find((item) => item.id === status.id)
          return {
            id: status.id,
            name: status.name,
            installed: status.installed,
            ...(status.version !== undefined ? { version: status.version } : {}),
            ...(status.note !== undefined ? { note: status.note } : {}),
            ...(status.signedOut ? { signedOut: true } : {}),
            ...(recipe?.model ? { models: recipe.model.options.map(({ id, name }) => ({ id, name })) } : {}),
            ...(recipe?.effort ? { efforts: recipe.effort.options.map(({ id, name }) => ({ id, name })) } : {}),
            // What it is given in a folder of the person's, in the recipe's own sentence. Never a path.
            ...(recipe?.inFolder && recipe.inFolder.note !== undefined ? { folderNote: recipe.inFolder.note } : {}),
            // Whether a turn that names a folder starts its program there: said of every agent, true or false, so a no is told from an older server's silence.
            inFolder: listedInFolder(recipe, context.thisComputerOnly === true),
            // That a turn may ask for some of the web for it ("links", "web"): a tab offers the choice where it finds this, and says why not where it
            // does not. A server that other computers can reach says it of no agent, and refuses such a turn.
            ...(recipe?.web && context.thisComputerOnly === true ? { web: true } : {}),
            // What a person is told before a picture goes to it, where the chat cannot show whether it looked.
            ...(recipe?.pictureNote !== undefined ? { pictureNote: recipe.pictureNote } : {}),
          }
        })
        // `tutorials` says that this server takes a turn about a tutorial: a tab that does not find it sends none.
        // `keepsChats`, that it keeps and lists chats: a tab that does not find it offers no history.
        // `folders`, that a turn about a diagram may name the folder the agent is started in: a tab that does not find it shows no such field.
        // `files`, that a message of such a turn may name files under that folder, when the app this server serves sends it: a tab that does not find it names none.
        // `pictures`, that a message may come with pictures: a tab that does not find it sends none, because an older server drops what it
        // does not know and answers as if it had them. A server that other computers reach says it too: a picture is data its sender brings.
        // `began`, that every turn begins by saying how the agent takes the chat up (the event `began`): a tab that finds it lets its line of the folder wait for that word.
        // `trial`, that this server tries an agent when asked (POST harnesses/<id>/trial): a command or a page that does not find it asks for no trial.
        // Last, the rows with what setting the agent up says of each, and where the server runs (setup.ts): on a
        // hosted server a harness's note is said its own way.
        return context.send(res, 200, {
          default: settings.default,
          tutorials: true,
          keepsChats: true,
          pictures: true,
          ...(context.thisComputerOnly === true ? { folders: true, files: true } : {}),
          began: true,
          trial: true,
          ...(setup.configError(settings) !== undefined ? { configError: setup.configError(settings) } : {}),
          ...setup.fields(settings, harnesses),
        })
      }

      if (parts.length === 3 && parts[0] === 'harnesses' && parts[2] === 'trial') {
        allow('POST')
        // A call names the id of a harness and nothing else. Its body is never read: it is read away, as the server reads a body it refuses.
        req.resume()
        // An asker that goes away before the answer ends the program of its trial; one that went while the trial still waited starts none.
        const tried = await trials.ask(parts[1], (end) => {
          if (res.closed) end()
          else {
            res.once('close', () => {
              if (!res.writableEnded) end()
            })
          }
        })
        if (tried === 'closing') refuse(503, CLOSING)
        if ('status' in tried) {
          const { status, ...said } = tried
          // Where waiting helps, the seconds stand in the answer and in the header that says when to ask again.
          return context.send(res, status, said, said.seconds !== undefined ? { 'Retry-After': String(said.seconds) } : undefined)
        }
        return context.send(res, 200, tried)
      }

      if (parts.length === 1 && parts[0] === 'folder-dialog') {
        allow('POST')
        const refused = dialogRefusal({ thisComputerOnly: context.thisComputerOnly === true, address: req.socket.remoteAddress, origin: req.headers.origin })
        if (refused) return context.send(res, refused.status, { error: refused.error, code: refused.code })
        const opening = folderDialog.open()
        if (opening === null) return context.send(res, 409, { error: DIALOG_IS_OPEN, code: 'folder-dialog-open' })
        // An asker that goes away before the answer leaves no dialog open behind it.
        res.once('close', () => {
          if (!res.writableEnded) folderDialog.close()
        })
        return context.send(res, 200, await opening)
      }

      if (parts.length === 1 && parts[0] === 'file-places') {
        allow('POST')
        const tell = (refusal: { status: number; error: string; code: string }): void => context.send(res, refusal.status, { error: refusal.error, code: refusal.code })
        // Who asks comes first, before anything of the request is read; then the one slot, which a second request finds taken.
        const notAsked = placesGate(req, context.thisComputerOnly === true)
        if (notAsked !== null) return tell(notAsked)
        if (searching) {
          // Read away, as the server reads a body it refuses.
          req.resume()
          return tell(SEARCH_RUNS)
        }
        searching = true
        try {
          const body = await placesBody(req, context.readJson, Math.min(context.maxBody, MOST_PLACES_BODY))
          if ('status' in body) return tell(body)
          const asked = searchAsked(body.sent)
          if ('status' in asked) return tell(asked)
          // The id picks one of the server's own recipes, as a turn picks it: an agent that takes no folder gets no search.
          const settings = await config()
          const wanted = asked.harness ?? settings.default
          const recipe = settings.harnesses.find((item) => item.id === wanted)
          if (!recipe) return context.send(res, 400, { error: setup.noHarness(settings, wanted), code: 'unknown-harness' })
          // The folder passes the whole check of the folder of a turn, and the search begins at the real path that the check answered.
          const folder = await startFolder(asked.folder, { tutorial: false, thisComputerOnly: context.thisComputerOnly === true, recipe, homes: homeFolders() })
          if ('status' in folder) return tell(folder)
          if (folder.folder === null) return tell(NEEDS_FOLDER)
          return context.send(res, 200, await filePlaces(folder.folder, folder.is, asked.files))
        } finally {
          searching = false
        }
      }

      if (parts.length === 1 && parts[0] === 'docs') {
        allow('GET')
        // The reference for all of this (docs/agent.md, which ships with the package), as the text it is: the
        // chat links to it where it names the file a person edits to add an agent or a model.
        let page: string
        try {
          page = await readFile(path.join(packageRoot(), 'docs', 'agent.md'), 'utf8')
        } catch {
          refuse(404, `docs/agent.md is not part of this installation of ${NAME.display}.`)
        }
        res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff' })
        res.end(page)
        return
      }

      if (parts.length === 1 && parts[0] === 'style') {
        allow('GET', 'PUT')
        // The person's style guide for the agent (./style.ts): one file of the workspace, by a path that is this server's own.
        if (method === 'PUT') {
          const asked = styleAsked(await context.readJson(req, Math.min(context.maxBody, MOST_STYLE_BODY)))
          if ('error' in asked) return context.send(res, 400, { error: asked.error, code: 'bad-style' })
          const refused = await setStyle(asked)
          if (refused !== null) return context.send(res, refused.status, { error: refused.error, code: refused.code })
        }
        return context.send(res, 200, await styleAnswer(workspace.dir))
      }

      if (parts.length === 1 && parts[0] === 'chats') {
        allow('GET', 'DELETE')
        // Every chat about a diagram, kept or held here; never one about a tutorial, nor an entry with no turn.
        const held = [...chats.values()].filter((chat) => sortOf(chat) === 'diagram')
        if (method === 'GET') return context.send(res, 200, keeper.list(held.flatMap((chat) => (chat.diagram === null ? [] : [liveOf(chat, chat.diagram)]))))
        return deleting(EVERY_CHAT, async () => {
          // Each is stopped and forgotten first, and its file goes after: a stop is what sets a chat's last write off.
          for (const chat of held) chat.running?.stop('stopped')
          await Promise.all(held.map(forget))
          context.send(res, 200, { deleted: new Set([...held.map((chat) => chat.chatId), ...keeper.removeAll()]).size })
        })
      }

      if (parts[0] === 'chats' && (parts.length === 2 || parts.length === 3)) {
        const [, chatId, action] = parts
        if (!CHAT_ID.test(chatId)) refuse(400, `A chat id is ${CHAT_ID_SAID}.`)
        if (action === 'turns') {
          allow('POST')
          return onTheirWay.during((place) => startTurn(req, res, chatId, place))
        }
        if (action === 'events') {
          allow('GET')
          return listen(req, res, chatId)
        }
        if (action === 'pictures') {
          allow('GET')
          return sendPictures(res, chatId, query, sentHeader(req.headers, 'client') === AGENT_LABEL)
        }
        if (action === 'turn') {
          allow('DELETE')
          const turn = chats.get(chatId)?.running ?? null
          turn?.stop('stopped')
          return context.send(res, 200, { chatId, turn: turn?.turn ?? null, stopped: turn !== null })
        }
        if (action === undefined) {
          allow('GET', 'DELETE')
          const chat = chats.get(chatId)
          if (method === 'DELETE') {
            return deleting(chatId, async () => {
              chat?.running?.stop('stopped')
              if (chat) await forget(chat)
              // The file goes after the chat was forgotten, never before: the stop is what sets its last write off.
              // A file the folder did not let go is a kept chat still, which the list has: the answer says so, and why.
              const { gone, problem } = keeper.remove(chatId)
              context.send(res, 200, { chatId, deleted: problem === undefined && (chat !== undefined || gone), ...(problem !== undefined ? { problem } : {}) })
            })
          }
          if (chat && chat.turns.length > 0) return context.send(res, 200, describeChat(chat))
          // A chat this server no longer holds is read from its file, and nothing is loaded for it.
          const kept = keptOf(chatId)
          if (kept === null) refuse(404, noSuchChat(chatId))
          return context.send(res, 200, describeChat({ chatId, running: null, session: null, ...kept }))
        }
      }

      refuse(404, noRouteSaid(method, `/api/agent/${parts.join('/')}`, 'See docs/agent.md for the endpoints.'))
    },

    keepUnwritten: keeper.keepUnwritten,

    async close() {
      if (closed) return
      closed = true
      stopListening()
      folderDialog.close()
      // A trial that runs is ended, and waited for as a turn is.
      const settling: Array<Promise<void>> = [trials.close()]
      for (const chat of chats.values()) {
        chat.running?.stop('closing')
        settling.push(chat.settling)
        for (const stream of chat.streams) stream.end()
        chat.streams.clear()
      }
      // Asked first, forced after KILL_AFTER_MS: by then everything is gone.
      await Promise.race([Promise.allSettled(settling), wait(KILL_AFTER_MS + 2500)])
      // What could not be written while the server ran is tried once more: nothing would write it after this.
      keeper.keepUnwritten()
      // The working folders go with the server, where its scratch folder still stands as it made it. What was said
      // in a chat about a diagram stays, in its file (kept.ts).
      const made = await scratchStands()
      if (made !== null) await rm(made, { recursive: true, force: true }).catch(() => undefined)
      // Let go only now: a process that ends while the folder is being removed still removes it as it exits.
      process.off('exit', onExit)
      chats.clear()
    },
  }
}
