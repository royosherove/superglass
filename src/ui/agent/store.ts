import { createStore } from 'zustand/vanilla'
import type { StoreApi } from 'zustand/vanilla'
import { FILES_A_MESSAGE, fileNameOfPath } from '../../api/chatFiles'
import { PICTURES_A_MESSAGE } from '../../api/chatPictures.mjs'
import { suggestedIn } from '../../api/suggestedWords'
import { IN_THE_FOLDER } from '../../files/words'
import { NAME } from '../../name.mjs'
import { AgentApiError, FILE_SEEMS_SECRET } from '../../remote/agent'
import type { AgentChatRecord, AgentClient, AgentHarness, AgentOption, AgentUiContext, FileMark, FileToFind, ServerAnswer } from '../../remote/agent'
import { browserKey, declaredKey } from '../../store/browserMemory'
import type { Told } from '../../tutorials/running'
import { PICTURE_TROUBLE } from '../explain/words'
import { afterWriting, holdsNone, joined, namedBy, NONE_OF_THE_APPS } from './appsWords'
import type { AppsWords } from './appsWords'
import { appSaid, applyEvent, beginTurn, chatForgotten, chatFromRecord, emptyChat, isWorking, itemsOfParts, lastWaitsToBeTaken, lostTurn, newChatId, tookFolder, turnAbandoned, turnAccepted, turnDropped, turnRefused, turnRestarted, turnSentAgain, turnSize, turnStopAsked, turnText, workingTurn } from './chat'
import type { Chat, ChatTurn, TurnPicture } from './chat'
import { changeHeld, FOLDER_KEY, keepingOwn, onFolderForgotten, readFolders, sameFolders, withFolder, withNoteAway } from './folderMemory'
import type { Folders } from './folderMemory'
import { forgetRecentFolder, rememberFolder } from './recentFolders'
import { backInChat, newChatSays, retoldAfterReload, THE_AGENT, whatIsLeft } from './history/words'
import type { Taken, WaitingPicture } from './pictures'
import { webAsked } from './webReach'
import { chatCouldNotStart, fileRemoved, FILES_NEED_FOLDER, outsideFolderSays, FILES_NOT_HELD, FILES_WENT_NEED_FOLDER, filesAdded, folderChosen, NO_FILES_HERE, NO_FOLDER_CHOSEN, NO_PICTURES_HERE, NO_PICTURES_IN_TUTORIAL, PICTURE_TOO_HEAVY, PICTURE_TOO_LARGE, pictureRemoved, picturesAdded, savedToWorkspace, SERVE_COMMAND, serverSaid, STOPPED_LOOKING, tooManyFiles, tooManyPictures } from './words'

/**
 * The agent chat's state and what drives it (docs/ARCHITECTURE.md §4.16): whether the local server and its
 * agent service are there, the harnesses it can run and the one the person chose, the model and the effort
 * chosen for each of them, one chat per workspace diagram, and the turns going back and forth. A tab with no
 * workspace diagram and a tutorial in hand has one chat more, about the tutorial (`TUTORIAL_CHAT`).
 *
 * Built by `createAgent(deps)` so that tests can run the whole thing against a fake server; the app's own
 * instance is in `agent.ts`.
 */

/**
 * - unknown:     nobody has looked yet (the panel has not been opened)
 * - checking:    looking
 * - absent:      no Superglass server behind this page
 * - unanswered:  a server is expected and the page stopped waiting for its answer: nothing says that it is not
 *                running, and the chat looks again by itself (`LOOK_LOST_MS`)
 * - unavailable: the server is there but has no agent chat
 * - failed:      the server answered something unexpected (`serviceError`)
 * - ready
 */
export type AgentService = 'unknown' | 'checking' | 'absent' | 'unanswered' | 'unavailable' | 'failed' | 'ready'

export interface AgentState {
  service: AgentService
  serviceError: string | null
  /** True while the harnesses are being fetched again and the panel keeps showing what it has. */
  refreshing: boolean
  /** The default first. */
  harnesses: AgentHarness[]
  /** What is wrong with the person's own harness file on the server, when something is. */
  configError: string | null
  defaultHarness: string | null
  /** The person's own choice, remembered in the browser; null means the server's default. */
  harnessChoice: string | null
  /**
   * The model and the effort the person chose, for each agent by itself (by the agent's id), remembered in the
   * browser as the agent is. An agent with no entry answers as it is set up.
   */
  modelChoices: Record<string, string>
  effortChoices: Record<string, string>
  /** True when the server takes a turn that is about a tutorial and no diagram. */
  tutorials: boolean
  /** True when the server keeps every chat about a diagram, so that there is a history of them. */
  keepsChats: boolean
  /** True when the server starts the agent in a folder that a turn about a diagram names. */
  takesFolders: boolean
  /** True when the server says at the start of every turn how the agent takes the chat up: the line of the folder waits for that word. */
  turnsBegin: boolean
  /** True when the server says that it tries an agent when it is asked to: a server that does not is asked for no trial. */
  triesAgents: boolean
  /** True when the server says that a message may come with pictures: a server that does not is sent none. */
  takesPictures: boolean
  /** True when the server says that a message may name files under the folder the agent works in: a server that does not is sent none. */
  takesFiles: boolean
  /** The folder the agent works in, for each workspace diagram by its id, as this browser remembers it (./folderMemory.ts). */
  folders: Folders
  /**
   * The folder the server last refused a message with, for each workspace diagram by its id, and the agent that
   * was to answer: while that text is set and that agent in use, the note about the folder says nothing, and
   * neither does it while the refused message waits to be sent again (`refusalWaits`). Gone when the server
   * takes a message of the diagram. Not remembered: a page loaded anew knows of no refusal.
   */
  refusedFolders: Readonly<Record<string, { folder: string; harness: string | null }>>
  /** One chat per workspace diagram, by the diagram's id; and the tutorial's, under `TUTORIAL_CHAT`. */
  chats: Record<string, Chat>
  /** Diagrams whose chat is being fetched after a reload. */
  restoring: Record<string, true>
  /** What is typed in the message box, per chat ('' for a diagram that is not in the workspace). */
  drafts: Record<string, string>
  /**
   * The words of each box's text that the app wrote (./appsWords.ts), per chat as the drafts are; a box that
   * holds none has no entry. They are named with the message when it is sent: the server reads the rest as the
   * person's own words (src/api/suggestedWords.ts).
   */
  suggested: Record<string, AppsWords>
  /** The pictures that wait above the message box to go with the chat's next message, per chat as the drafts are. */
  pictures: Record<string, WaitingPicture[]>
  /** Why a paste brought nothing, or not all of it, per chat: one sentence, until it is put away, a picture is taken off, the next one comes in or a message is sent. */
  pictureTrouble: Record<string, string>
  /** How many pasted pictures the door is still reading, per chat. */
  readingPictures: Record<string, number>
  /** The files that wait above the message box to go with the chat's next message, each by its whole path, per chat as the drafts are. Never kept by the browser. */
  files: Record<string, readonly string[]>
  /** The files of each chat that have no place yet and wait above its message box for their folder. Never kept by the browser. */
  waitingFiles: Record<string, readonly WaitingFile[]>
  /** Why a chosen file was not added, per chat: one sentence, until it is put away, a file is taken off, the next ones come in or a message is sent. */
  fileTrouble: Record<string, string>
  /** The sentence of `fileTrouble` that is a question, per chat: the server stopped a message once, and the same message sent again goes. It is one for as long as it is the sentence that stands. */
  fileAsks: Record<string, string>
  /** How many searches for chosen files each chat waits for: nothing is sent meanwhile. A chat that waits for none has no entry. */
  lookingForFiles: Record<string, number>
  /** The turn the person asked to stop, until the server confirms. */
  stopping: string | null
  /** True while "Save to the workspace and continue" is under way. */
  saving: boolean
  saveError: string | null
  /** The latest thing a screen reader should hear; `n` changes with every one. */
  announcement: { n: number; text: string }
}

/** What the store needs from the world around it. */
export interface AgentDeps {
  api: AgentClient
  now: () => number
  /** The workspace diagram this tab has open, or null when the diagram lives only in the browser. */
  diagramId: () => string | null
  /** What the person is looking at right now. */
  uiContext: () => AgentUiContext
  /** The tutorial in hand in this tab, as the chat is given it; null with none. Left out: never one. */
  tutorial?: () => Told | null
  /** Whether it is worth asking for a server at all (a page on plain static hosting never does, unasked). */
  mayAskServer: () => boolean
  /**
   * Whether the app itself is in touch with its server now (it follows the diagram's changes there). A look that
   * found no server while it is was lost, and is made again soon (`LOOK_LOST_MS`). Left out: never.
   */
  serverSeen?: () => boolean
  /**
   * Whether the person can see this page now. A chat that waits for its server's answer looks again only while
   * they can. Left out: as the document says (always, where there is none).
   */
  pageSeen?: () => boolean
  /**
   * Has `heard` called whenever the page may have come to be seen again; answers what ends that. Asked for only
   * once the chat waits for an answer. Left out: the document's own word that it is seen or hidden.
   */
  whenPageSeen?: (heard: () => void) => () => void
  /** Whether the drawing on the stage is a built-in example that nobody changed. */
  exampleOnStage: () => boolean
  /** Puts the diagram on the stage into the workspace and attaches this tab to it. Resolves with its id. */
  saveToWorkspace: () => Promise<string>
  /** Small things to remember: `session` until the tab closes, `local` for good. Either may be missing. */
  session: Pick<Storage, 'getItem' | 'setItem'> | null
  local: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null
  setTimeout: (fn: () => void, ms: number) => unknown
  clearTimeout: (handle: unknown) => void
  /** Tells the person something in passing (a toast), when there is a way to: in the error's tone where something failed. */
  notify?: (text: string, tone?: 'error') => void
  /**
   * Told as the chat has saved the drawing on the stage to the workspace, before the app says where: what was
   * said of a drawing that the browser alone kept is not so any more. Left out: nothing is taken back.
   */
  nowInWorkspace?: () => void
  /** The app's door for a pasted picture: what it makes of a file for a message, or why it could make nothing. Left out: no picture is ever taken. */
  readPicture?: (file: Blob) => Promise<Taken>
  /** Told once when a turn of a chat of this tab is over, however it ended: the app ends the turn's undo step there. Left out: nobody is told. */
  afterTurn?: () => void
}

export interface Agent {
  store: StoreApi<AgentState>
  /** Looks for the server and its agent service. `asked`: the person pressed "Check again". */
  check: (asked?: boolean) => Promise<void>
  /**
   * Has the chat look again once what its last look found is old (`LOOK_AGAIN_MS`), for whoever depends on the
   * answer without having pressed "Check again": a control outside the chat that reads whether an agent can be
   * asked, a view that opens, the app getting in touch with its server. Somebody may have signed an agent in or
   * out in a terminal since, and the page is told of that by nobody.
   *
   * Never the first look (that is `check`, when the tab is first shown or a view asks). Nothing happens during the
   * call itself: a look that is due starts a moment later, and one that is not yet due waits until it is, so this
   * may be called while a component is drawn, and as often as one is. The look is quiet (nothing on the screen
   * says that it is under way, and where it finds what the last one found nothing changes), asks nothing of a page
   * that may not ask a server, and never throws.
   *
   * A look that ends between a call and the moment that call set is the look the call asked for, and no other is
   * made for it: so a call made while a look is under way, or as the store tells of what that look found, asks
   * for nothing more, and the chat looks by itself at most once in half a minute.
   */
  lookAgain: () => void
  /** Makes sure the diagram has its chat (bringing it back after a reload). Safe to call often. */
  openChat: (diagram: string) => Promise<void>
  /** Sends a message of the chat on the stage, with the pictures that wait above its box. */
  send: (message: string) => Promise<void>
  /**
   * Brings pasted pictures in through the door and lays them above the message box of the chat on the stage, in
   * order, as many as a message has room for; what was not taken says why in one sentence above the box.
   * `theirFiles`: what the search asks of each, in the same order, where they came as files and not by a paste.
   */
  addPictures: (files: File[], theirFiles?: readonly FileToFind[]) => Promise<void>
  /** Takes a waiting picture of the chat on the stage off, by the name the page gave it. */
  removePicture: (key: string) => void
  /** Says above the message box why a paste brought nothing. */
  refusePaste: (why: string) => void
  /** Puts that sentence away. */
  putPictureTroubleAway: () => void
  /** The key of the chat on the stage: a workspace diagram's id, the tutorial's key, or null where there is none. */
  chatKey: () => string | null
  /**
   * Lays files above the message box of `chat`, each once and as many as a message takes, and says `said` there (null: nothing).
   * A number is how many files the asking left unasked: the line says it in one number with those that find no room here.
   * Answers what the step says by now, for the files of the same step that wait (`layWaiting`).
   */
  layFiles: (chat: string, paths: readonly string[], said: FilesSaid | null) => FilesSaid
  /**
   * The server begins to look for the files chosen for `chat`. What comes back ends that search: it says true and
   * the chat waits for one search fewer, or it says false and touches nothing where the searches of the chat were
   * given up since this one began.
   */
  lookForFiles: (chat: string) => () => boolean
  /** Gives up the searches for the files of the chat on the stage: whenever their answers come, nothing is laid. */
  giveUpFiles: () => void
  /** Takes a waiting file of the chat on the stage off, by its path. */
  removeFile: (path: string) => void
  /**
   * The files that wait for the folder of `chat` are these: the same file once, as it was said last, and no more than the message has room for.
   * Where some find no room the line above the box says how many, with those that the step left out before them (`said`, of `layFiles`).
   */
  layWaiting: (chat: string, files: readonly WaitingFile[], said?: FilesSaid) => void
  /** Takes a file that waits for its folder off the chat on the stage. */
  removeWaiting: (file: FileToFind) => void
  /** Puts the sentence about files away. */
  putFileTroubleAway: () => void
  /** Says a sentence that stands on the page once more, to a screen reader: at a press that it answers. */
  say: (sentence: string) => void
  /** Adds a line of the app's own to the chat on the stage: it is shown there and never sent. `byPerson` where it says something the person did themselves. */
  appSays: (text: string, byPerson?: boolean) => void
  /** Sends a failed or stopped turn's message again. */
  retry: (turnKey: string) => Promise<void>
  stop: () => Promise<void>
  /**
   * Leaves the chat on the stage for an empty one in which the agent knows nothing of the last, stopping an agent
   * that works in it. A chat the server keeps stays there, to be found in History; any other is forgotten.
   */
  newChat: () => void
  /**
   * Goes on with a chat the server keeps: it becomes the chat of the diagram on the stage, in the place of the one
   * that is there, which is let go and never stopped. Resolves to whether it did: not for the chat that is open
   * already, for one the server no longer has, or with no workspace diagram on the stage.
   */
  takeUp: (chatId: string) => Promise<boolean>
  /**
   * Chats were deleted on the server: every chat of this page with such an id is let go, its stream closed and
   * its remembered id removed ('all': every chat about a diagram). The stage gets an empty chat where its chat
   * was among them. The chat about a tutorial is never among them.
   */
  dropped: (chatIds: readonly string[] | 'all') => void
  chooseHarness: (id: string) => void
  /** Chooses a model for the agent in use, by its id; null is "as it is set up". An id that is not on its list changes nothing. */
  chooseModel: (id: string | null) => void
  /** Chooses an effort for the agent in use, likewise. */
  chooseEffort: (id: string | null) => void
  /**
   * Sets the folder the agent works in for the diagram on the stage, as the person wrote it; an empty text is no
   * folder. It is remembered in this browser and goes with the diagram's next message, where the server checks
   * it. The text that is set already changes and says nothing.
   */
  chooseFolder: (text: string) => void
  /**
   * Puts the note about the folder of the diagram on the stage away, until another folder is set for it or an
   * agent is in use whose own sentence (`given`, the one on the note now, or null) was not on it.
   */
  putFolderNoteAway: (given: string | null) => void
  /**
   * Makes `text` what the message box holds. `written`: the stretch of it that the app wrote just now, where it
   * did. Once a stretch no longer stands whole in the text, the box's whole message is named as the app's.
   */
  setDraft: (text: string, written?: string) => void
  /**
   * Makes `text` what the message box holds, where the box's own undo, redo or yank made it so: nobody typed
   * what came back, so where letters stand in the box its whole message is named as the app's.
   */
  broughtBack: (text: string) => void
  /** What is written in the message box of the diagram on the stage; empty when nothing is. */
  currentDraft: () => string
  /**
   * What is written in the chat's panel where it shows no message box, kept for the box that follows
   * (./wordsIntoBox.ts): `change` makes the kept words anew from what they are. Answers what is kept now.
   */
  keep: (change: (kept: string) => string) => string
  /** The kept words go to the message box of the chat on the stage, after what it holds, with what is known of the app's words in them, and are kept no more (./keyboardStays.ts). */
  handKept: () => void
  save: () => Promise<void>
  /** The reason of a save that failed is said no longer: whoever comes to the chat next finds its door as it was before the save was tried (./savedOnOpening.ts). */
  forgetFailedSave: () => void
  /** The chat of the diagram on the stage. */
  currentChat: () => Chat | null
  isWorking: () => boolean
  /** Ends every stream and timer (for tests, and when the app goes away). */
  dispose: () => void
}

const HARNESS_KEY = browserKey('agent.harness')
/** The choices of model and of effort, each a JSON object from an agent's id to the id of its option. */
const CHOICE_KEYS = { model: browserKey('agent.model'), effort: browserKey('agent.effort') } as const
type ChoiceKind = keyof typeof CHOICE_KEYS
const CHOICE_KINDS: ChoiceKind[] = ['model', 'effort']
const CHATS_KEY = browserKey('agent.chats')
/**
 * The key of the chat about a tutorial, and of what is typed for it: one for the practice tab, where a diagram's
 * chat has its diagram's id. No diagram of the workspace can have it (an id has no bracket).
 */
export const TUTORIAL_CHAT = '(tutorial)'

/**
 * The maps of the store that are read by a drawing's id. A drawing may be named after something that every
 * object carries ("constructor"), so they are kept without a prototype: read by an id, they answer only what
 * was put there.
 */
const BY_DRAWING = ['folders', 'refusedFolders', 'chats', 'restoring', 'drafts', 'suggested', 'pictures', 'pictureTrouble', 'readingPictures', 'files', 'waitingFiles', 'fileTrouble', 'fileAsks', 'lookingForFiles'] as const satisfies ReadonlyArray<keyof AgentState>

/** The key of no chat among the drafts: under it stands what is kept for a message box that is not there yet. */
const KEPT_FOR_THE_BOX = ''

/** A record without one of its keys. */
/** What is said above the box of a picture that was not added, by why. */
const WHY_NOT_ADDED: Record<Extract<Taken, { trouble: unknown }>['trouble'], string> = {
  unreadable: PICTURE_TROUBLE.unreadable,
  'too large': PICTURE_TOO_LARGE,
  'too heavy': PICTURE_TOO_HEAVY,
}

function without<T>(record: Record<string, T>, key: string): Record<string, T> {
  return Object.fromEntries(Object.entries(record).filter(([held]) => held !== key))
}

/** The boxes' words of the app's with one box's made `words`. */
const withWords = (all: Record<string, AppsWords>, box: string, words: AppsWords): Record<string, AppsWords> => (holdsNone(words) ? without(all, box) : { ...all, [box]: words })
/** How long a stopped turn waits for the server's word before it is ended here. */
const STOP_GRACE_MS = 5000
/** How long a working turn may stay silent before the server is asked how it stands. */
const QUIET_MS = 8000
const STREAM_RETRY_MS = 2000
/** A stream the browser gave up on is started again this many times while a turn waits for it, at most this far apart. */
const STREAM_RETRIES = 12
const STREAM_RETRY_MAX_MS = 10_000
/** A finished answer is read out up to this length; the rest is on the screen. */
const SPOKEN_CHARS = 600
/**
 * How long what a look found stands before the chat looks again for whoever depends on it (`lookAgain`): as long
 * as the server itself remembers which agents it found (`DETECT_FOR_MS` of server/agent/index.ts), so that it is
 * not asked for the same memory twice.
 */
export const LOOK_AGAIN_MS = 30_000
/**
 * The same for a look that found no server while the app is in touch with one: that look was lost (the probe
 * gives up after a few seconds, and a page that was busy all that while never got to the answer). And how long
 * after a look that got no answer the chat makes the next one by itself, while the page is seen (`unanswered`).
 */
export const LOOK_LOST_MS = 3000
/**
 * For how long after the server stopped a message for a file a send from the box of that message is not taken: the
 * sentence of the server has only just come above the box, and a second press of Enter that follows the first is
 * not an answer to it. The words and the files stay in the box, and the same press sends them after that.
 */
export const READ_BEFORE_SEND_MS = 1_000

const STILL_BUSY = 'The agent is still working on an earlier message in this chat. Wait for it to finish, or stop it.'
export const SERVER_GONE = `The local ${NAME.display} server stopped answering. Start it again with "${SERVE_COMMAND}" ${IN_THE_FOLDER}, then try again.`
const SERVER_RESTARTED = `The local ${NAME.display} server was started again, and the agent stopped with it. What it had changed by then stays.`

function words(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback
}

export function createAgent(deps: AgentDeps): Agent {
  const { api } = deps
  /** Open event streams, by chat id. */
  const streams = new Map<string, { close: () => void; fresh: boolean }>()
  const timers = new Map<string, unknown>()
  /** How many times in a row a chat's stream was started again without getting through, by chat id. */
  const retries = new Map<string, number>()
  /** Requests to start a turn that have not been answered yet, by turn key. */
  const starting = new Map<string, Promise<boolean>>()
  let disposed = false
  let checking: Promise<void> | null = null
  /** When the last look for the server ended, by `deps.now()`; null until one has. */
  let lookedAt: number | null = null
  /** How many looks have ended: `lookAgain` tells by it whether one has since it was called. */
  let looks = 0
  /** Ends the hearing of the page being seen again; null until the chat first waits for an answer. */
  let stopHearingSeen: (() => void) | null = null

  const readChatIds = (): Record<string, string> => {
    // Without a prototype, as the store's own maps by a drawing's id are (`BY_DRAWING`).
    const ids: Record<string, string> = Object.create(null)
    try {
      const saved: unknown = JSON.parse(deps.session?.getItem(CHATS_KEY) ?? '{}')
      if (typeof saved !== 'object' || saved === null) return ids
      for (const [diagram, chatId] of Object.entries(saved)) if (typeof chatId === 'string') ids[diagram] = chatId
      return ids
    } catch {
      return ids
    }
  }
  /**
   * Remembers which chat a diagram has, for after a reload; null forgets it. Only chats the server knows are
   * remembered (it knows a chat from its first turn): asking it for any other would only be a 404 in the console.
   */
  const rememberChatId = (diagram: string, chatId: string | null): void => {
    try {
      const ids = readChatIds()
      if (chatId === null) delete ids[diagram]
      else ids[diagram] = chatId
      deps.session?.setItem(CHATS_KEY, JSON.stringify(ids))
    } catch {
      // Storage is full or switched off: the chat simply will not come back after a reload.
    }
  }
  const savedHarness = (): string | null => {
    try {
      return deps.local?.getItem(HARNESS_KEY) || null
    } catch {
      return null
    }
  }

  /** The choices of one kind as they were remembered: an agent's id, then the id of its option. Anything else is dropped. */
  const savedChoices = (kind: ChoiceKind): Record<string, string> => {
    try {
      const saved: unknown = JSON.parse(deps.local?.getItem(CHOICE_KEYS[kind]) ?? '{}')
      if (typeof saved !== 'object' || saved === null || Array.isArray(saved)) return {}
      return Object.fromEntries(Object.entries(saved).filter((entry): entry is [string, string] => typeof entry[1] === 'string' && entry[1] !== ''))
    } catch {
      return {}
    }
  }
  const rememberChoices = (kind: ChoiceKind, choices: Record<string, string>): void => {
    try {
      if (Object.keys(choices).length > 0) deps.local?.setItem(CHOICE_KEYS[kind], JSON.stringify(choices))
      else deps.local?.removeItem(CHOICE_KEYS[kind])
    } catch {
      // Not remembered, then.
    }
  }

  const store = createStore<AgentState>()(() => ({
    service: 'unknown',
    serviceError: null,
    refreshing: false,
    harnesses: [],
    configError: null,
    defaultHarness: null,
    harnessChoice: savedHarness(),
    modelChoices: savedChoices('model'),
    effortChoices: savedChoices('effort'),
    tutorials: false,
    keepsChats: false,
    takesFolders: false,
    turnsBegin: false,
    triesAgents: false,
    takesPictures: false,
    takesFiles: false,
    folders: readFolders(),
    refusedFolders: {},
    chats: {},
    restoring: {},
    drafts: {},
    suggested: {},
    pictures: {},
    pictureTrouble: {},
    readingPictures: {},
    files: {},
    waitingFiles: {},
    fileTrouble: {},
    fileAsks: {},
    lookingForFiles: {},
    stopping: null,
    saving: false,
    saveError: null,
    announcement: { n: 0, text: '' },
  }))
  const get = store.getState
  const set = store.setState
  // Before anyone else hears of a change: whoever reads the store after it reads maps that answer only their own keys.
  const bare = (s: AgentState): void => BY_DRAWING.forEach((map) => Object.setPrototypeOf(s[map], null))
  bare(get())
  store.subscribe(bare)

  const announce = (text: string): void => set((s) => ({ announcement: { n: s.announcement.n + 1, text } }))
  /** How many waiting pictures were named so far: each gets a name of the page's own. */
  let picturesNamed = 0
  /** The files each message of this tab went with, by its turn's key: "Try again" sends them again. Held here alone: no record and no memory of the browser has a path. */
  const wentWith = new Map<string, readonly string[]>()
  /** What the server said of the files of a message that it stopped once and that is back in its box, by the diagram of the box: the next send from that box says it back. Held here alone, as `wentWith`. */
  const saidAtBox = new Map<string, SaidOfFiles>()
  /** The same of a message that stays in the conversation as one that was not sent, by its turn's key: its "Try again" says it back. */
  const saidOfTurn = new Map<string, SaidOfFiles>()
  // What was said at a box is let go, all of it, where its chat is left and where a file that it was said of stands above the box no more: the
  // next send from that box then says nothing back, and the server says anew of the files that are there. A file that it was not said of turns nothing.
  store.subscribe((s) => {
    for (const [diagram, held] of saidAtBox) {
      const above = s.files[diagram] ?? []
      if (s.chats[diagram]?.chatId !== held.chatId || [...held.files.keys()].some((path) => !above.includes(path))) saidAtBox.delete(diagram)
    }
    for (const [turn, held] of saidOfTurn) if (s.chats[held.diagram]?.chatId !== held.chatId) saidOfTurn.delete(turn)
  })
  /** How often the searches for the files of each chat were given up: a search that began before the last time lays nothing. */
  const givenUp = new Map<string, number>()

  /** The tutorial in hand, where this tab has no workspace diagram: what its chat is about. Null otherwise. */
  const tutorialInHand = (): Told | null => (deps.diagramId() ? null : (deps.tutorial?.() ?? null))
  /** The key of the chat on the stage: the workspace diagram's id, else the tutorial's chat. Null with neither. */
  const chatKey = (): string | null => deps.diagramId() ?? (tutorialInHand() ? TUTORIAL_CHAT : null)

  const setChoices = (kind: ChoiceKind, choices: Record<string, string>): void => {
    rememberChoices(kind, choices)
    set(kind === 'model' ? { modelChoices: choices } : { effortChoices: choices })
  }

  /**
   * A choice whose option is gone from its agent's list falls back to "as it is set up", and the person is told,
   * once: the choice is let go of, so the next look at the list has nothing to say. Only the agents on the list
   * are looked at: one that is away for a while (a config file with a mistake in it) keeps what was chosen for it.
   */
  const dropGoneChoices = (harnesses: readonly AgentHarness[]): void => {
    for (const kind of CHOICE_KINDS) {
      const choices = { ...(kind === 'model' ? get().modelChoices : get().effortChoices) }
      const gone: string[] = []
      for (const harness of harnesses) {
        const chosen = chosenFor(choices, harness.id)
        if (chosen === undefined || optionsOf(harness, kind).some((option) => option.id === chosen)) continue
        delete choices[harness.id]
        gone.push(`${harness.name} no longer has the ${kind} "${chosen}" on its list, so its ${kind} is as it is set up again.`)
      }
      if (gone.length === 0) continue
      setChoices(kind, choices)
      for (const sentence of gone) {
        announce(sentence)
        deps.notify?.(sentence)
      }
    }
  }

  const choose = (kind: ChoiceKind, id: string | null): void => {
    const harness = harnessInUse(get())
    if (!harness) return
    if (id !== null && !optionsOf(harness, kind).some((option) => option.id === id)) return
    const choices = { ...(kind === 'model' ? get().modelChoices : get().effortChoices) }
    if (id === null) delete choices[harness.id]
    else choices[harness.id] = id
    setChoices(kind, choices)
  }

  /** Changes one diagram's chat, when it is still the chat it was (a new chat may have taken its place). */
  const update = (diagram: string, chatId: string, change: (chat: Chat) => Chat): void => {
    const chat = get().chats[diagram]
    if (!chat || chat.chatId !== chatId) return
    const next = change(chat)
    if (next !== chat) set((s) => ({ chats: { ...s.chats, [diagram]: next } }))
  }

  const clearTimer = (name: string): void => {
    const handle = timers.get(name)
    if (handle !== undefined) deps.clearTimeout(handle)
    timers.delete(name)
  }
  const setTimer = (name: string, ms: number, fn: () => void): void => {
    clearTimer(name)
    timers.set(
      name,
      deps.setTimeout(() => {
        timers.delete(name)
        if (!disposed) fn()
      }, ms),
    )
  }

  /** Says how a turn ended, once, when it ends. */
  const turnEnded = (turn: ChatTurn): void => {
    deps.afterTurn?.()
    if (get().stopping === turn.key) set({ stopping: null })
    if (turn.status === 'done') {
      const said = turnText(turn)
      const spoken = said.length > SPOKEN_CHARS ? `${said.slice(0, SPOKEN_CHARS)}…` : said
      announce(spoken ? `The agent answered: ${spoken}` : 'The agent finished.')
      // An agent that was listed as signed out has answered: somebody signed in since. The server looks again,
      // so the header stops saying that it cannot answer.
      if (get().harnesses.some((harness) => harness.signedOut === true && harness.name === turn.harness)) void agent.check(true)
    } else if (turn.status === 'stopped') announce('The agent was stopped.')
    else if (turn.status === 'failed') {
      announce(turn.error ?? 'The agent could not finish.')
      // The agent could not finish a turn the server took. It may be that nobody is signed in to it any more
      // (somebody signed out in a terminal while this page was open), and the list here still says that it can
      // answer. The server looks again, so the header, and a control outside the chat that asks whether an agent
      // can be asked, say what is so now. Not when it was the server that went away: `check` then says so itself.
      if (turn.id !== null && turn.error !== SERVER_GONE && turn.error !== SERVER_RESTARTED && get().service === 'ready') void agent.check(true)
    }
  }

  /** Applies a change to a chat and, when it ended the turn that was running, says so. */
  const change = (diagram: string, chatId: string, fn: (chat: Chat) => Chat): void => {
    const before = workingTurn(get().chats[diagram])
    update(diagram, chatId, fn)
    if (!before) return
    const chat = get().chats[diagram]
    if (!chat || chat.chatId !== chatId) return
    const after = chat.turns.find((turn) => turn.key === before.key)
    if (after && after.status !== 'sending' && after.status !== 'working') {
      clearTimer(`quiet:${chatId}`)
      clearTimer(`stop:${chatId}`)
      turnEnded(after)
    }
  }

  const closeStream = (chatId: string): void => {
    streams.get(chatId)?.close()
    streams.delete(chatId)
  }

  /**
   * Starts a chat's stream anew: the server then says where the chat stands and sends a running turn again
   * from its start.
   */
  const relisten = (diagram: string, chatId: string): void => {
    closeStream(chatId)
    clearTimer(`stream:${chatId}`)
    listen(diagram, chatId)
  }

  /**
   * Starts a chat's stream again after a pause, while a turn waits for the server: a few times, further and
   * further apart. (A stream the browser itself keeps trying needs none of this.)
   */
  const retryListening = (diagram: string, chatId: string): void => {
    const tries = (retries.get(chatId) ?? 0) + 1
    retries.set(chatId, tries)
    if (tries > STREAM_RETRIES) return
    setTimer(`stream:${chatId}`, Math.min(STREAM_RETRY_MS * tries, STREAM_RETRY_MAX_MS), () => {
      const chat = get().chats[diagram]
      if (chat?.chatId !== chatId || streams.has(chatId)) return
      if (workingTurn(chat)) {
        void catchUp(diagram, chatId).then(() => {
          // No answer again: the turn was given up on and the next try is on its way.
          if (!streams.has(chatId) && !timers.has(`stream:${chatId}`)) listen(diagram, chatId)
        })
      } else if (lostTurn(chat)) listen(diagram, chatId)
    })
  }

  /**
   * Asks the server how a chat stands and takes its word for the turns that have ended. A turn that finished
   * while nobody was listening (the stream was down, or connected a moment too late) is caught this way, and
   * so is a server that was started again and knows nothing of the chat.
   * `silent`: asked because a working turn went quiet; then a stream that brings less than the server has is
   * started anew.
   *
   * A server that was started again is also listened to anew. The stream in hand was the old server's, and
   * behind a proxy (the dev server passing `/api` on) it can stay open with nobody at the other end: the browser
   * is told nothing, and the next answer would not show until the turn had gone quiet for `QUIET_MS`.
   */
  const catchUp = async (diagram: string, chatId: string, silent = false): Promise<void> => {
    let record
    try {
      record = await api.chat(chatId)
    } catch (error) {
      const working = workingTurn(get().chats[diagram])
      if (working && error instanceof AgentApiError && error.reason === 'no-server') {
        change(diagram, chatId, (chat) => turnAbandoned(chat, working.key, 'failed', SERVER_GONE))
        // The stream is no better off than this request, whether or not the browser has noticed. The agent may
        // well be running still: the stream is started again for a while, and the turn comes back with it.
        closeStream(chatId)
        retryListening(diagram, chatId)
      }
      return
    }
    if (disposed) return
    if (!record) {
      // The server knows no such chat. It did when it took the turn: it is not the server it was.
      change(diagram, chatId, (chat) => chatForgotten(chat, SERVER_RESTARTED))
      if (get().chats[diagram]?.chatId === chatId) relisten(diagram, chatId)
      return
    }
    const theirs = record
    const remembered = chatFromRecord(theirs, diagram, deps.now())
    let behind = false
    let restarted = false
    change(diagram, chatId, (chat) => {
      let next = chat
      let unknown = false
      for (const turn of chat.turns) {
        if (turn.id === null || !(isWorking(turn) || turn.unconfirmed)) continue
        const said = remembered.turns.find((t) => t.id === turn.id)
        if (!said) {
          // A turn the server took and has no more: another sign of a server that was started again.
          if (isWorking(turn)) unknown = true
          continue
        }
        if (said.status === 'working') {
          // Still running there. A turn given up on here comes back with the stream; so does what a stream
          // that went dead without a word has not brought.
          const theirItems = itemsOfParts(theirs.turns.find((t) => t.turn === turn.id)?.parts ?? [])
          if (!isWorking(turn) || (silent && turnSize(theirItems) > turnSize(turn.items))) behind = true
          continue
        }
        // What it was asked with is what this tab sent; for a turn it only follows, what the server kept.
        const asked = turn.harness !== null ? { harness: turn.harness, model: turn.model, effort: turn.effort } : {}
        const ended = { ...said, ...asked, key: turn.key, message: turn.message || said.message, startedAt: turn.startedAt, stopAsked: turn.stopAsked || said.stopAsked }
        next = { ...next, turns: next.turns.map((t) => (t.key === turn.key ? ended : t)) }
      }
      restarted = unknown
      return unknown ? chatForgotten(next, SERVER_RESTARTED) : next
    })
    if ((behind || restarted) && get().chats[diagram]?.chatId === chatId) relisten(diagram, chatId)
    watch(diagram, chatId)
  }

  /** While a turn is working: if it goes quiet, ask the server how it stands. */
  function watch(diagram: string, chatId: string): void {
    const chat = get().chats[diagram]
    if (!chat || chat.chatId !== chatId || !workingTurn(chat)) {
      clearTimer(`quiet:${chatId}`)
      return
    }
    setTimer(`quiet:${chatId}`, QUIET_MS, () => {
      const working = workingTurn(get().chats[diagram])
      if (!working || get().chats[diagram]?.chatId !== chatId) return
      if (deps.now() - working.activeAt >= QUIET_MS && working.id !== null) void catchUp(diagram, chatId, true)
      else watch(diagram, chatId)
    })
  }

  /** Follows a chat's event stream (once), coming back to it when the browser gives up on it. */
  function listen(diagram: string, chatId: string): void {
    if (disposed || streams.has(chatId)) return
    const entry = { close: () => {}, fresh: false }
    streams.set(chatId, entry)
    entry.close = api.events(
      chatId,
      (event) => {
        if (streams.get(chatId) !== entry) return
        // The first event after the stream (re)connected starts the running turn over: see `turnRestarted`.
        if (entry.fresh) {
          entry.fresh = false
          if (event.seq === undefined) update(diagram, chatId, (chat) => turnRestarted(chat, event.turn))
        }
        change(diagram, chatId, (chat) => applyEvent(chat, event, deps.now()))
        watch(diagram, chatId)
      },
      (signal) => {
        if (streams.get(chatId) !== entry) return
        if (signal.type === 'open') {
          entry.fresh = true
          retries.delete(chatId)
        } else if (signal.type === 'hello') {
          entry.fresh = false
          const chat = get().chats[diagram]
          if (!chat || chat.chatId !== chatId) return
          const { running } = signal
          // A server that has no turn of a chat whose turns it named was started again: the chat is news to it.
          if (signal.turns === 0 && chat.turns.some((turn) => turn.id !== null)) change(diagram, chatId, (c) => chatForgotten(c, SERVER_RESTARTED))
          if (running !== null) update(diagram, chatId, (c) => turnRestarted(c, running))
          // A turn that ended while nobody was listening (its ending is not sent again), or one that was given
          // up on here and is not the one running: ask how it went.
          const now = get().chats[diagram]
          if (now?.turns.some((turn) => turn.id !== null && turn.id !== running && (isWorking(turn) || turn.unconfirmed))) void catchUp(diagram, chatId)
          watch(diagram, chatId)
        } else {
          // The browser gave up on the stream (the server went away, or answered with something else).
          closeStream(chatId)
          const chat = get().chats[diagram]
          if (chat?.chatId !== chatId) return
          if (workingTurn(chat) || lostTurn(chat)) retryListening(diagram, chatId)
        }
      },
    )
  }

  const hangUp = (chatId: string): void => {
    closeStream(chatId)
    retries.delete(chatId)
    for (const name of [`quiet:${chatId}`, `stop:${chatId}`, `stream:${chatId}`]) clearTimer(name)
  }

  /**
   * Ends on the server a chat the page has left. `stays`: the server keeps it, so only an agent that works in it
   * is stopped; otherwise the server forgets it, which stops its agent too.
   *
   * A message that is still on its way must reach the server first, as `stop` waits: sent ahead of it, either
   * finds nothing to end, and the agent then starts in a chat the page has left, with nothing to stop it.
   */
  const endLeftChat = async (left: Chat, stays: boolean): Promise<void> => {
    const working = workingTurn(left)
    const onItsWay = working && starting.get(working.key)
    if (onItsWay) await onItsWay
    if (!stays) {
      if (left.turns.length > 0) await api.forgetChat(left.chatId)
    } else if (working) {
      // Nobody there to stop: the agent went with its server.
      await api.stopTurn(left.chatId).catch(() => {})
    }
  }

  /**
   * A chat as the server has it, with what the agent in use will know of it as a line of the app's own. `taken`:
   * the person went back to it, and is told either way. A chat that came back by itself says so only where the
   * agent will be told its last part again: after the server was started again, and for an agent that keeps no
   * session of its own. A server that keeps no chats tells nothing again. A message that then goes with another
   * folder is told again as well, and the line of the folder says so.
   */
  const withWhatIsKnown = (record: AgentChatRecord, diagram: string, taken: boolean): Chat => {
    const chat = chatFromRecord(record, diagram, deps.now())
    const inUse = harnessInUse(get())
    const name = inUse?.name ?? THE_AGENT
    const remembers = inUse !== null && record.remembers === inUse.id
    if (taken) return appSaid(chat, backInChat(name, remembers))
    return get().keepsChats && record.turns.length > 0 && !remembers ? appSaid(chat, retoldAfterReload(name)) : chat
  }

  /**
   * Brings a chat the server has onto the page as its diagram's chat, and follows a turn that runs in it.
   * `taken`: the person went back to it ("Go on with this chat"), so it takes the place of the chat that is
   * there, which is let go and never stopped; where the server has it no more, nothing changes. Otherwise it
   * comes back by itself after a reload: into the place of no chat (a message sent meanwhile wins), and empty
   * where the server does not have it. Resolves to whether the chat is the diagram's now.
   */
  const bringBack = async (diagram: string, chatId: string, taken: boolean): Promise<boolean> => {
    set((s) => ({ restoring: { ...s.restoring, [diagram]: true } }))
    let record: AgentChatRecord | null = null
    try {
      record = await api.chat(chatId)
      // The server knows the chat no more: after a reload it starts again, and is not asked for again.
      if (!record && !taken) rememberChatId(diagram, null)
    } catch {
      // The server is away or has no agent chat: `check` says so; after a reload the chat starts empty.
    }
    if (disposed) return false
    const chat = record ? withWhatIsKnown(record, diagram, taken) : emptyChat(chatId, diagram)
    const before = get().chats[diagram]
    const takes = taken ? record !== null : before === undefined
    set((s) => ({
      restoring: Object.fromEntries(Object.entries(s.restoring).filter(([id]) => id !== diagram)),
      ...(takes ? { chats: { ...s.chats, [diagram]: chat } } : {}),
      ...(takes && taken ? { stopping: null } : {}),
    }))
    if (!takes) return false
    if (taken) {
      if (before) hangUp(before.chatId)
      rememberChatId(diagram, chatId)
    }
    if (chat.turns.length > 0) {
      listen(diagram, chatId)
      watch(diagram, chatId)
    }
    return true
  }

  /**
   * Sends a message as a new turn of the chat on the stage: the diagram's, or the tutorial's.
   * `fromBox`: it was typed in the message box (and goes back there if the server will not take it yet).
   * `pictures` go with it, each with its bytes; `backAbove` puts them back above the box where the words go back.
   * `files` go with it by their paths, where the turn has a folder and the server takes files.
   * `askedAgain`: the key of the message that this one asks again.
   */
  /**
   * True, and said above the box, where pictures are to go to a server that does not say it takes them. Asked as
   * they go, not only at the paste: the server behind the page may be another one by now (an older one started on
   * its port), and one that takes no pictures drops them without a word while the message shows them.
   */
  const notTaken = (pictures: readonly unknown[]): boolean => {
    if (pictures.length === 0 || get().takesPictures) return false
    agent.refusePaste(NO_PICTURES_HERE)
    return true
  }

  /** The sentences of `whyNotAgain`: what a press that could not go laid above the box is told from a sentence about files that wait there by these. */
  const NOT_AGAIN: ReadonlySet<string> = new Set([FILES_NOT_HELD, NO_FILES_HERE, FILES_WENT_NEED_FOLDER])

  /** Why the files of a message cannot go with it again, in one sentence: this page holds their paths no more, the server takes none, the field holds no folder. Null where they can. */
  const whyNotAgain = (chat: string, files: readonly string[]): string | null => {
    if (files.length === 0) return FILES_NOT_HELD
    if (!get().takesFiles || !get().takesFolders) return NO_FILES_HERE
    return folderInUse(get(), chat) === null ? FILES_WENT_NEED_FOLDER : null
  }

  /** Makes `text` what a box holds (a chat's, or the one that is not there yet) and keeps what is known of the app's words in it: the one writer of the two. */
  const write = (box: string, text: string, written?: string, broughtBack = false): void => {
    const before = get().suggested[box] ?? NONE_OF_THE_APPS
    const was = get().drafts[box] ?? ''
    const words = afterWriting(before, was, text, written, broughtBack)
    if (words === before && was === text) return
    set((s) => ({ drafts: { ...s.drafts, [box]: text }, suggested: withWords(s.suggested, box, words) }))
  }

  /** Sends a message as the newest turn of the chat in hand. Resolves to whether the server took it. */
  const post = async (
    message: string,
    fromBox: boolean,
    pictures: ReadonlyArray<TurnPicture & { data: string }> = [],
    backAbove: () => void = () => undefined,
    written: readonly string[] = [],
    files: readonly string[] = [],
    askedAgain?: string,
  ): Promise<boolean> => {
    const diagram = chatKey()
    const said = message.trim()
    if (!diagram || !said) return false
    // The words of the message that the app wrote (`written`: the box's, or an earlier turn's), as far as they stand in it.
    const suggested = suggestedIn(said, written)
    if (!get().chats[diagram]) {
      const fresh = readChatIds()[diagram] ?? newChatId()
      set((s) => ({ chats: { ...s.chats, [diagram]: emptyChat(fresh, diagram) } }))
    }
    const chat = get().chats[diagram]
    if (!chat || workingTurn(chat)) return false
    rememberChatId(diagram, chat.chatId)
    // What the header shows is what runs: the agent in use, with the model and the effort chosen for it.
    const using = answering(get())
    const harness = using?.harness ?? null
    // And so is the folder the agent is started in, where this server starts it in one: the diagram's own.
    const takesFolders = get().takesFolders
    const folder = folderInUse(get(), diagram)
    // The files go only with a folder, about a diagram, to a server that takes them; "Try again" sends the same ones.
    const named = folder !== null && get().takesFiles && diagram !== TUTORIAL_CHAT ? files : []
    // The turn shows their names and holds no path.
    const next = beginTurn(chat, said, deps.now(), harness?.name ?? null, using?.model?.name ?? null, using?.effort?.name ?? null, pictures, suggested, named.map(fileNameOfPath))
    const key = next.turns[next.turns.length - 1].key
    const { chatId } = chat
    if (named.length > 0) wentWith.set(key, named)
    // What the server said of these files goes with the message: out of the box as the message leaves it, and of a message that is asked again for as long as that one stands.
    const heldWith = fromBox ? saidAtBox.get(diagram) : askedAgain === undefined ? undefined : saidOfTurn.get(askedAgain)
    const saidBefore = heldWith?.chatId === chatId ? heldWith.files : undefined
    if (fromBox) saidAtBox.delete(diagram)
    const told = toldOf(saidBefore, named)
    // A message that was typed in the box leaves it empty, and what is known of the app's words in it goes with the
    // message. What waited above the box went with it too, and a sentence that stood there. A message that is
    // asked again came from no box: what is being typed stays.
    const emptied = (s: AgentState): Partial<AgentState> =>
      fromBox ? { drafts: { ...s.drafts, [diagram]: '' }, suggested: without(s.suggested, diagram), pictures: without(s.pictures, diagram), pictureTrouble: without(s.pictureTrouble, diagram), files: without(s.files, diagram), fileTrouble: without(s.fileTrouble, diagram), fileAsks: without(s.fileAsks, diagram) } : {}
    set((s) => ({ chats: { ...s.chats, [diagram]: next }, ...emptied(s) }))
    announce('Message sent. The agent is working.')

    // Listening before the turn starts: a quick agent can be done before the answer to this request is read.
    listen(diagram, chatId)
    const start = (async (): Promise<boolean> => {
      try {
        // Read as the turn is sent: a turn about a tutorial says the task as it stands at this moment.
        const tutorial = tutorialInHand()
        const started = await api.startTurn(chatId, {
          ...(tutorial ? { tutorial: { lines: tutorial.lines() } } : { diagram, ui: deps.uiContext(), ...(folder !== null ? { folder } : {}), ...(pictures.length > 0 ? { pictures: pictures.map((one) => one.data) } : {}), ...(named.length > 0 ? { files: [...named] } : {}), ...(told.length > 0 ? { told } : {}) }),
          message: said,
          // Which of its words the app wrote: they are not read as the person asking.
          ...(suggested.length > 0 ? { suggested } : {}),
          // Named even when it is the default: what the header shows is what runs.
          ...(harness ? { harness: harness.id } : {}),
          // By id, and only where one is chosen: a turn that names none is answered as the agent is set up.
          ...(using?.model ? { model: using.model.id } : {}),
          ...(using?.effort ? { effort: using.effort.id } : {}),
          // What the agent may read of the web, where the agent in use is given it: the stand of the header's row.
          ...webAsked(harness, !tutorial, named.length > 0),
        })
        // The message that was asked again is taken: what the server said of its files has been said back.
        if (askedAgain !== undefined) saidOfTurn.delete(askedAgain)
        // A name that another turn of this chat has: the server was started again and counts from the start (see
        // `turnAccepted`). The stream in hand has brought nothing of the new server's: it may be the old server's,
        // kept open by a proxy with nobody at the other end, and under the name of a turn that was given up on
        // here what it sent was held back until this answer said whose it is (see `applyEvent`). So the stream is
        // started anew, and the server sends the turn again from its start.
        // The chat was left while the message was on its way ("New chat"): whoever left it ends it on the server
        // now that this answer is in (`endLeftChat`), and nothing follows it from here.
        if (get().chats[diagram]?.chatId !== chatId) return true
        const again = get().chats[diagram]?.turns.some((t) => t.key !== key && t.id === started.turn) === true
        change(diagram, chatId, (c) => turnAccepted(c, key, started.turn))
        // Now, and not before, the conversation says where the agent works from this message on.
        if (takesFolders && !tutorial) {
          change(diagram, chatId, (c) => tookFolder(c, key, folder, get().turnsBegin))
          answeredForFolder(diagram, folder, harness, true)
        }
        if (again) relisten(diagram, chatId)
        else listen(diagram, chatId)
        watch(diagram, chatId)
        return true
      } catch (error) {
        const reason = error instanceof AgentApiError ? error.reason : 'refused'
        // What the server sent back with the message enters the chat here, once: every place below shows or says this line. Null where it sent none.
        const sentence = error instanceof Error && error.message ? serverSaid(error.message) : null
        // In a chat that was left meanwhile there is no turn to show in its place and no box to put the message back into.
        if (reason === 'busy' && get().chats[diagram]?.chatId !== chatId) return false
        const stopped = error instanceof AgentApiError ? error.stopped : null
        // When the server stopped this message for a file: now, where this answer does; else when it last did, as the message went with it.
        const at = stopped !== null || heldWith === undefined ? deps.now() : heldWith.at
        // What the server said of the files of this message: what went with it and, in its place, what this answer says of a file that the request named.
        const saidNow = new Map<string, SaidOfFile>(saidBefore)
        for (const { file, bytes, hash } of stopped?.judged ?? []) if (file < named.length) saidNow.set(named[file], { bytes, hash })
        /** It stays with the message where the message stays: `under` its box or its turn, in the chat that it was said in. */
        const keep = (held: Map<string, SaidOfFiles>, under: string): void => {
          if (saidNow.size > 0 && get().chats[diagram]?.chatId === chatId) held.set(under, { diagram, chatId, files: saidNow, at })
        }
        /** The message leaves the conversation; one that was typed in the box goes back there, on lines of its own in front of the words that stand there by then, with what went above it. */
        const backToBox = (): void => {
          update(diagram, chatId, (c) => turnDropped(c, key))
          if (!fromBox) return
          set((s) => {
            const since = s.drafts[diagram]
            const text = since ? `${said}\n${since}` : said
            const back: AppsWords = { standing: suggested, changed: false }
            return { drafts: { ...s.drafts, [diagram]: text }, suggested: withWords(s.suggested, diagram, since ? joined(text, back, s.suggested[diagram] ?? NONE_OF_THE_APPS) : back) }
          })
          backAbove()
          keep(saidAtBox, diagram)
        }
        /** The message stays in the conversation as one that was not sent, with `why` under it and, for its "Try again", what the server said of its files. */
        const notSent = (why: string): void => {
          change(diagram, chatId, (c) => turnRefused(c, key, why))
          keep(saidOfTurn, key)
        }
        if (reason === 'busy') {
          // The server is there, and still on an earlier turn of this chat: one that was given up on here, or
          // one started elsewhere. That turn is shown rather than a refusal: the message goes back in the box,
          // and the stream is started anew, which brings the running turn back from its start.
          backToBox()
          announce(STILL_BUSY)
          deps.notify?.(fromBox ? `${STILL_BUSY} Your message is back in the message box.` : STILL_BUSY)
          relisten(diagram, chatId)
        } else if (fromBox && error instanceof AgentApiError && (error.code === FILE_OUTSIDE_FOLDER || error.code === FILE_SEEMS_SECRET) && get().chats[diagram]?.chatId === chatId && boxAsLeft(get(), diagram)) {
          // The server alone judges what lies in a folder and what a file seems to hold. Its sentence names the ways out, and they are at
          // the box: the message goes back there, and the sentence stands above it, where a screen reader hears it.
          // Only into a box that stands as the message left it: where words were typed or something came above it
          // meanwhile, nothing of the box is touched, and the message stays a failed one with "Try again" (below).
          backToBox()
          // The same message sent again goes where the server said something of a file that sends it; a file that is never sent is off the message as it comes back.
          const asks = stopped !== null && stopped.judged.length > 0
          const never = stopped === null || asks || stopped.file === null ? undefined : named[stopped.file]
          if (never !== undefined) set((s) => ({ files: { ...s.files, [diagram]: (s.files[diagram] ?? []).filter((path) => path !== never) } }))
          const why = error.code === FILE_OUTSIDE_FOLDER ? outsideFolderSays(error.message, named) : serverSaid(error.message)
          set((s) => ({ fileTrouble: { ...s.fileTrouble, [diagram]: why }, ...(asks ? { fileAsks: { ...s.fileAsks, [diagram]: why } } : {}) }))
          // What a screen reader was told last is that the message was sent: it is told the sentence once.
          announce(why)
        } else if (reason === 'no-server') {
          notSent(SERVER_GONE)
          void agent.check()
        } else if (reason === 'unavailable') {
          notSent(sentence ?? 'The agent chat is not available on this server yet.')
          set({ service: 'unavailable' })
        } else {
          notSent(sentence ?? 'The message could not be sent.')
          if (error instanceof AgentApiError && FOLDER_REFUSALS.has(error.code ?? '')) {
            answeredForFolder(diagram, folder, harness, false)
            // A folder the server will not take for the folder's own sake is offered no more among the recent ones.
            if (folder !== null && FOLDER_AT_FAULT.has(error.code ?? '')) forgetRecentFolder(folder)
          }
          // A harness that turned out to be missing, or a model or an effort the server has no more: the list
          // on the server knows more than ours.
          const code = error instanceof AgentApiError ? error.code : null
          if (reason === 'not-installed' || code === 'unknown-model' || code === 'unknown-effort') void agent.check()
        }
        return false
      } finally {
        starting.delete(key)
      }
    })()
    starting.set(key, start)
    return start
  }

  /**
   * Whether a server is there, by who ended the question. Every look asks anew, the first one too: the question is
   * given up after four seconds, so a chat whose browser has no connection free comes to say that it waits. The
   * answer that the page kept from its start would send the look on to the list of agents, which is waited for far longer.
   * A client that cannot tell says "not there" for every no.
   */
  const serverAnswers = async (): Promise<ServerAnswer> => (api.serverAnswers ? api.serverAnswers(true) : (await api.serverIsThere(true)) ? 'there' : 'not-there')

  /** Whether the person can see the page now. */
  const pageSeen = (): boolean => (deps.pageSeen ? deps.pageSeen() : typeof document === 'undefined' || document.visibilityState !== 'hidden')
  const whenPageSeen =
    deps.whenPageSeen ??
    ((heard: () => void): (() => void) => {
      if (typeof document === 'undefined') return () => {}
      document.addEventListener('visibilitychange', heard)
      return () => document.removeEventListener('visibilitychange', heard)
    })

  /**
   * The chat comes back by itself: a look that ended with no answer arms the next one, `LOOK_LOST_MS` on, while
   * the page is seen, and a page that is seen again looks at once. Nothing else calls for these looks (`lookAgain`
   * is no clock: it arms one look for each call), so without them a chat that waits would wait for a press.
   * They are quiet and ask once. Nothing is armed, and nothing of the page is heard, where the chat does not wait.
   */
  const lookWhileUnanswered = (): void => {
    if (disposed || get().service !== 'unanswered') return
    stopHearingSeen ??= whenPageSeen(() => {
      if (disposed || get().service !== 'unanswered' || !pageSeen()) return
      clearTimer('back')
      void look(false, true).catch(() => {})
    })
    if (!pageSeen()) return
    setTimer('back', LOOK_LOST_MS, () => {
      if (get().service === 'unanswered' && pageSeen()) void look(false, true).catch(() => {})
    })
  }

  /**
   * One look for the server and its agents; a second call while one is under way gets that one.
   * `asked`: the person pressed "Check again" (the server then looks instead of answering from memory, and a page
   * that would not ask a server unasked does). `quiet`: nobody asked for it (`lookAgain`, a chat that waits for
   * an answer), so nothing on the screen says that it is under way.
   */
  const look = (asked: boolean, quiet: boolean): Promise<void> => {
    if (checking) {
      // A press that joins a look nobody asked for: the button that was pressed says that the answer is on its way.
      if (!quiet && get().service !== 'checking' && !get().refreshing) set({ refreshing: true })
      return checking
    }
    const run = async (): Promise<void> => {
      // Looking again keeps what the panel shows (and the button that asked) until the answer is in.
      const was = get().service
      const first = was === 'unknown' || was === 'checking'
      if (first) set({ service: 'checking', serviceError: null })
      else if (!quiet) set({ refreshing: true })
      /**
       * The page stopped waiting: no answer, which is not "no server". Where a server is expected the chat
       * waits, and says so; a page that expects none says what it said before. A look nobody asked for
       * that got no answer leaves a chat that is ready as it is.
       */
      const noAnswer = (): void => {
        if (quiet && get().service === 'ready') return
        const now = deps.mayAskServer() ? 'unanswered' : 'absent'
        if (get().service !== now) set({ service: now })
      }
      try {
        // (A quiet look is made only where one may be: `lookAgain` sees to that, and leaves what is known alone.)
        if (!asked && !quiet && !deps.mayAskServer()) {
          set({ service: 'absent' })
          return
        }
        let answer = await serverAnswers()
        // The probe gives up after a few seconds, and on a page that was busy all that while (it was booting, a run
        // was being worked out) it gives up before the page gets to an answer that came in time: no answer is
        // asked for a second time. Where a server is expected, "nobody there" is believed only when it is said
        // twice. A chat that waits for an answer already asks once: its next look is three seconds off.
        if (answer !== 'there' && was !== 'unanswered' && (answer === 'no-answer' || deps.mayAskServer())) answer = await serverAnswers()
        if (answer === 'no-answer') {
          noAnswer()
          return
        }
        if (answer === 'not-there') {
          set({ service: 'absent' })
          return
        }
        // Asked for by the person: the server looks again instead of answering from memory.
        const list = await api.harnesses(asked)
        // To a quiet look, a list that says what the last one said is the last one: nothing that reads the agents
        // is drawn again for a look nobody asked for that found nothing new (and a control that has the chat look
        // again whenever it is drawn does not keep it looking).
        const had = get().harnesses
        const harnesses = quiet && JSON.stringify(list.harnesses) === JSON.stringify(had) ? had : list.harnesses
        set({ service: 'ready', serviceError: null, harnesses, defaultHarness: list.default || null, configError: list.configError ?? null, tutorials: list.tutorials === true, keepsChats: list.keepsChats === true, takesFolders: list.folders === true, turnsBegin: list.began === true, triesAgents: list.trial === true, takesPictures: list.pictures === true, takesFiles: list.files === true })
        dropGoneChoices(harnesses)
      } catch (error) {
        const reason = error instanceof AgentApiError ? error.reason : 'refused'
        // The server said that it is there, and the page then gave up on its list of agents: no answer.
        if (reason === 'no-server' && error instanceof AgentApiError && error.waited) noAnswer()
        else if (reason === 'no-server') set({ service: 'absent' })
        else if (reason === 'unavailable') set({ service: 'unavailable' })
        else set({ service: 'failed', serviceError: words(error, 'The server did not say what went wrong.') })
      } finally {
        if (get().refreshing) set({ refreshing: false })
      }
    }
    checking = run().finally(() => {
      checking = null
      lookedAt = deps.now()
      looks += 1
      lookWhileUnanswered()
    })
    return checking
  }

  /**
   * What the server answered for the folder a message of a diagram went with. Taken: the app's own line above the
   * message says where the agent works from now on, so the note about that folder goes by itself, put away as it
   * stood (with the sentence of the agent that answers), and nothing is held as refused. Refused for its folder:
   * the text and the agent are held, and the note says nothing of them while they stay.
   */
  const answeredForFolder = (diagram: string, folder: string | null, harness: AgentHarness | null, taken: boolean): void => {
    const { [diagram]: _was, ...others } = get().refusedFolders
    if (taken && folder !== null) changeFolders((kept) => (kept[diagram]?.folder === folder ? withNoteAway(kept, diagram, harness?.folderNote ?? null) : kept))
    if (taken || folder === null) set({ refusedFolders: others })
    else set({ refusedFolders: { ...others, [diagram]: { folder, harness: harness?.id ?? null } } })
  }
  /** Holds these folders; where they are what this tab held already, nothing changes. */
  const holdFolders = (folders: Folders): void => {
    if (!sameFolders(folders, get().folders)) set({ folders })
  }
  /** True while the browser did not take this tab's last change of the folders: what the tab holds is then its own (./folderMemory.ts, `changeHeld`). */
  let ownFolders = false
  /** The diagrams whose folder this tab changed while what it holds is its own: theirs stay the tab's when another tab's write is heard. */
  let ownChanged: ReadonlySet<string> = new Set()
  /** Every change this tab makes to the folders, and what it holds of them then. */
  const changeFolders = (change: (folders: Folders) => Folders): Folders => {
    const was = get().folders
    const held = changeHeld({ folders: was, own: ownFolders }, change)
    ownFolders = held.own
    const changed = Object.keys({ ...was, ...held.folders }).filter((diagram) => was[diagram] !== held.folders[diagram])
    ownChanged = held.own ? new Set([...ownChanged, ...changed]) : new Set()
    holdFolders(held.folders)
    return held.folders
  }
  // A diagram that was saved to the workspace under an id (./workspace.ts): what this tab holds under it goes too,
  // and what it holds as refused under it, which was another diagram's.
  const stopHearingForgotten = onFolderForgotten((diagram) => {
    changeFolders((folders) => withFolder(folders, diagram, ''))
    const { [diagram]: was, ...others } = get().refusedFolders
    if (was !== undefined) set({ refusedFolders: others })
  })
  // Another tab of this browser set or emptied a diagram's folder, or all the browser kept was cleared: the
  // browser says which key changed (none when all was cleared), and what is kept is read anew.
  if (typeof window !== 'undefined') {
    window.addEventListener('storage', ({ key }) => {
      if (key !== null && declaredKey(key) !== FOLDER_KEY) return
      // Another tab's write went through. What this tab changed while the browser did not take its own changes
      // stays as the tab holds it (its write did not go through; the other tab's was of something else).
      holdFolders(ownFolders ? keepingOwn(readFolders(), get().folders, ownChanged) : readFolders())
    })
  }

  const agent: Agent = {
    store,

    check(asked = false) {
      return look(asked, false)
    },

    lookAgain() {
      if (disposed || lookedAt === null) return
      // No server found though the app is in touch with one: that look was lost, and is made again soon.
      const lost = get().service === 'absent' && deps.serverSeen?.() === true
      const due = lookedAt + (lost ? LOOK_LOST_MS : LOOK_AGAIN_MS)
      const made = looks
      // One timer, set anew by every call: what is due is the same until the next look ends, and sooner once the
      // app has found its server.
      setTimer('look', Math.max(0, due - deps.now()), () => {
        // A look has ended since this was called: that was the look asked for here, and the next read asks for
        // the next. Either it was under way as this was called (a control is drawn again as the store tells of
        // what a look found, and reads the answer there and then, before that look has ended: a second look
        // used to follow the first at once), or it was asked for meanwhile ("Check again", a turn).
        if (looks !== made) return
        // A page that may not ask a server unasked is not asked now either, unless a look the person asked for
        // found one: what is known then stands.
        if (!deps.mayAskServer() && get().service !== 'ready') return
        void look(false, true).catch(() => {})
      })
    },

    async openChat(diagram) {
      if (!diagram || get().chats[diagram] || get().restoring[diagram]) return
      const chatId = readChatIds()[diagram]
      if (chatId) await bringBack(diagram, chatId, false)
      else set((s) => ({ chats: { ...s.chats, [diagram]: emptyChat(newChatId(), diagram) } }))
    },

    async takeUp(chatId) {
      const diagram = deps.diagramId()
      if (!diagram || get().restoring[diagram] || get().chats[diagram]?.chatId === chatId) return false
      return bringBack(diagram, chatId, true)
    },

    async send(message) {
      const key = chatKey()
      // A message that the server stopped for a file a moment ago is back in this box under the sentence of the server: for that moment
      // (`READ_BEFORE_SEND_MS`) a send from the box does nothing, and the box stays as it is. By the distance of the two moments: a clock that was set back holds no box for longer.
      const said = key === null ? undefined : saidAtBox.get(key)
      if (said !== undefined && Math.abs(deps.now() - said.at) < READ_BEFORE_SEND_MS) return
      const waiting = key === null ? [] : (get().pictures[key] ?? [])
      const files = key === null ? [] : (get().files[key] ?? [])
      // Nothing goes while the server still looks for files that are to go with it, or while one of them waits for its folder.
      if (notTaken(waiting) || (key !== null && (get().lookingForFiles[key] !== undefined || get().waitingFiles[key] !== undefined))) return
      // Files that wait for a folder the field no longer holds are not dropped without a word: the sentence says the two ways out.
      if (key !== null && files.length > 0 && (!get().takesFiles || folderInUse(get(), key) === null)) return set((s) => ({ fileTrouble: { ...s.fileTrouble, [key]: FILES_NEED_FOLDER } }))
      // A busy server puts them back above the box where the words go back, in front of what came there since. Never
      // more than a message takes: what finds no room is of what came since, and the line above the box says how many.
      const picturesBack = (s: AgentState): Partial<AgentState> => {
        if (key === null || waiting.length === 0) return {}
        const { kept, left } = inFront(waiting, s.pictures[key] ?? [], PICTURES_A_MESSAGE)
        return { pictures: { ...s.pictures, [key]: kept }, ...(left > 0 ? { pictureTrouble: { ...s.pictureTrouble, [key]: tooManyPictures(left) } } : {}) }
      }
      const filesBack = (s: AgentState): Partial<AgentState> => {
        if (key === null || files.length === 0) return {}
        const { kept, left } = inFront(files, (s.files[key] ?? []).filter((path) => !files.includes(path)), FILES_A_MESSAGE)
        // The files that wait for their folder count as well, and give way after those that have their place.
        const waits = s.waitingFiles[key] ?? []
        const room = FILES_A_MESSAGE - kept.length
        const line = leftOut(null, left + Math.max(0, waits.length - room)).line
        return {
          files: { ...s.files, [key]: kept },
          ...(waits.length > room ? { waitingFiles: room > 0 ? { ...s.waitingFiles, [key]: waits.slice(0, room) } : without(s.waitingFiles, key) } : {}),
          ...(line !== null ? { fileTrouble: { ...s.fileTrouble, [key]: line } } : {}),
        }
      }
      const backAbove = (): void => set((s) => ({ ...picturesBack(s), ...filesBack(s) }))
      await post(message, true, waiting, backAbove, key === null ? [] : namedBy(get().suggested[key] ?? NONE_OF_THE_APPS, message), files)
    },

    async addPictures(files, theirFiles) {
      const key = chatKey()
      const read = deps.readPicture
      if (key === null || read === undefined || files.length === 0) return
      if (!get().takesPictures) return agent.refusePaste(NO_PICTURES_HERE)
      if (key === TUTORIAL_CHAT) return agent.refusePaste(NO_PICTURES_IN_TUTORIAL)
      const room = PICTURES_A_MESSAGE - (get().pictures[key]?.length ?? 0) - (get().readingPictures[key] ?? 0)
      const taken = files.slice(0, Math.max(0, room))
      let left = files.length - taken.length
      // One sentence at the most: a picture that comes in takes the last one away, and what found no room says so.
      set((s) => ({
        pictureTrouble: left > 0 ? { ...s.pictureTrouble, [key]: tooManyPictures(left) } : without(s.pictureTrouble, key),
        readingPictures: { ...s.readingPictures, [key]: (s.readingPictures[key] ?? 0) + taken.length },
      }))
      let added = 0
      // One after the other, so that they stand in the order they were pasted in. The chat is the one the paste was
      // made in: a picture the door finishes after another diagram took the stage is still its own chat's.
      for (const [at, file] of taken.entries()) {
        const made = await read(file)
        // A message that the server did not take came back above the box while this one was read: where as many
        // wait by now as a message takes, it is not added, and the sentence counts it.
        const noRoom = !('trouble' in made) && (get().pictures[key]?.length ?? 0) >= PICTURES_A_MESSAGE
        if (noRoom) left += 1
        set((s) => {
          const readingPictures = { ...s.readingPictures, [key]: (s.readingPictures[key] ?? 1) - 1 }
          if ('trouble' in made) return { readingPictures, pictureTrouble: { ...s.pictureTrouble, [key]: WHY_NOT_ADDED[made.trouble] } }
          if (noRoom) return { readingPictures, pictureTrouble: { ...s.pictureTrouble, [key]: tooManyPictures(left) } }
          return { readingPictures, pictures: { ...s.pictures, [key]: [...(s.pictures[key] ?? []), { ...made, key: `picture-${++picturesNamed}`, ...(theirFiles?.[at] ? { file: theirFiles[at] } : {}) }] } }
        })
        if (!('trouble' in made) && !noRoom) added += 1
      }
      if (added > 0) announce(picturesAdded(added))
    },

    removePicture(named) {
      const key = chatKey()
      const waiting = key === null ? [] : (get().pictures[key] ?? [])
      const at = waiting.findIndex((picture) => picture.key === named)
      if (key === null || at < 0) return
      // The sentence under the row goes with the picture: what was refused for want of room has room now.
      set((s) => ({ pictures: { ...s.pictures, [key]: waiting.filter((picture) => picture.key !== named) }, pictureTrouble: without(s.pictureTrouble, key) }))
      announce(pictureRemoved(at + 1))
    },

    refusePaste(why) {
      const key = chatKey()
      if (key !== null) set((s) => ({ pictureTrouble: { ...s.pictureTrouble, [key]: why } }))
    },

    say(sentence) {
      announce(sentence)
    },

    putPictureTroubleAway() {
      const key = chatKey()
      if (key !== null) set((s) => ({ pictureTrouble: without(s.pictureTrouble, key) }))
    },

    chatKey,

    layFiles(chat, paths, said) {
      const before = get().files[chat] ?? []
      const all = [...new Set([...before, ...paths])]
      const files = all.slice(0, FILES_A_MESSAGE)
      // What finds no room above the box is said in one number with what the asking left unasked, where nothing else is said. The answer goes on to the files of the same step that wait.
      const now = leftOut(said, all.length - files.length)
      set((s) => ({ files: files.length > 0 ? { ...s.files, [chat]: files } : s.files, fileTrouble: now.line === null ? without(s.fileTrouble, chat) : { ...s.fileTrouble, [chat]: now.line } }))
      if (files.length > before.length) announce(filesAdded(files.length - before.length))
      return now.said
    },

    lookForFiles(chat) {
      const began = givenUp.get(chat) ?? 0
      set((s) => ({ lookingForFiles: { ...s.lookingForFiles, [chat]: (s.lookingForFiles[chat] ?? 0) + 1 } }))
      return () => {
        if ((givenUp.get(chat) ?? 0) !== began) return false
        set((s) => ({ lookingForFiles: (s.lookingForFiles[chat] ?? 0) > 1 ? { ...s.lookingForFiles, [chat]: s.lookingForFiles[chat] - 1 } : without(s.lookingForFiles, chat) }))
        return true
      }
    },

    giveUpFiles() {
      const key = chatKey()
      if (key === null || get().lookingForFiles[key] === undefined) return
      givenUp.set(key, (givenUp.get(key) ?? 0) + 1)
      set((s) => ({ lookingForFiles: without(s.lookingForFiles, key) }))
      announce(STOPPED_LOOKING)
    },

    removeFile(path) {
      const key = chatKey()
      const waiting = key === null ? [] : (get().files[key] ?? [])
      if (key === null || !waiting.includes(path)) return
      // The sentence goes with the file: what found no room has room now.
      set((s) => ({ files: { ...s.files, [key]: waiting.filter((one) => one !== path) }, fileTrouble: without(s.fileTrouble, key) }))
      announce(fileRemoved(fileNameOfPath(path)))
    },

    layWaiting(chat, files, said = 0) {
      const room = FILES_A_MESSAGE - (get().files[chat]?.length ?? 0)
      const all = [...new Map(files.map((file) => [sameFile(file), file])).values()]
      const waiting = all.slice(0, Math.max(0, room))
      // The files that wait and find no room are counted with what the step left out before them (`said`); a step that cuts none leaves the line as it is.
      const line = all.length > waiting.length ? leftOut(said, all.length - waiting.length).line : null
      set((s) => ({ waitingFiles: waiting.length > 0 ? { ...s.waitingFiles, [chat]: waiting } : without(s.waitingFiles, chat), ...(line !== null ? { fileTrouble: { ...s.fileTrouble, [chat]: line } } : {}) }))
    },

    removeWaiting(file) {
      const key = chatKey()
      const waiting = key === null ? [] : (get().waitingFiles[key] ?? [])
      if (key === null || !waiting.some((one) => sameFile(one) === sameFile(file))) return
      agent.layWaiting(key, waiting.filter((one) => sameFile(one) !== sameFile(file)))
      // The sentence goes with the file, as with one that has its place.
      set((s) => ({ fileTrouble: without(s.fileTrouble, key) }))
      announce(fileRemoved(file.name))
    },

    putFileTroubleAway() {
      const key = chatKey()
      if (key !== null) set((s) => ({ fileTrouble: without(s.fileTrouble, key) }))
    },

    appSays(text, byPerson) {
      const key = chatKey()
      if (!key) return
      if (!get().chats[key]) set((s) => ({ chats: { ...s.chats, [key]: emptyChat(readChatIds()[key] ?? newChatId(), key) } }))
      update(key, get().chats[key].chatId, (chat) => appSaid(chat, text, byPerson))
    },

    async retry(turnKey) {
      const chat = agent.currentChat()
      const turn = chat?.turns.find((t) => t.key === turnKey)
      if (!turn || !turn.message || workingTurn(chat)) return
      // A message whose pictures this page holds no bytes of is not sent again without them: its row says to paste them again.
      const pictures = (turn.pictures ?? []).flatMap((picture) => (picture.data === undefined ? [] : [{ ...picture, data: picture.data }]))
      if (pictures.length < (turn.pictures?.length ?? 0) || notTaken(pictures)) return
      // A message that went with files is never asked again without them: where they cannot go, nothing is sent and the sentence above the box says why.
      const files = wentWith.get(turnKey) ?? []
      const key = chatKey()
      const why = key === null || (turn.fileNames?.length ?? 0) === 0 ? null : whyNotAgain(key, files)
      if (key !== null && why !== null) return set((s) => ({ fileTrouble: { ...s.fileTrouble, [key]: why } }))
      // The press that goes takes down what a press that could not go said above the box. A sentence about files that wait there is not of this press: it stays.
      if (key !== null && NOT_AGAIN.has(get().fileTrouble[key])) set((s) => ({ fileTrouble: without(s.fileTrouble, key) }))
      // Which words of a turn that came back from the server the app wrote, nobody knows any more: all of it is named so, which asks less of the agent and never more.
      const taken = await post(turn.message, false, pictures, undefined, turn.suggested ?? [turn.message], files, turnKey)
      // The message went: the row that was pressed says so for as long as it stands. A copy that was not taken leaves the row as it was.
      if (taken && key !== null && chat) update(key, chat.chatId, (c) => turnSentAgain(c, turnKey))
    },

    async stop() {
      const diagram = chatKey()
      const chat = diagram ? get().chats[diagram] : undefined
      const turn = workingTurn(chat)
      if (!diagram || !chat || !turn) return
      const { chatId } = chat
      set({ stopping: turn.key })
      update(diagram, chatId, (c) => turnStopAsked(c, turn.key))
      // A message that is still on its way must reach the server first: there is nothing to stop before that.
      await starting.get(turn.key)
      if (!workingTurn(get().chats[diagram])) return
      try {
        await api.stopTurn(chatId)
      } catch (error) {
        if (error instanceof AgentApiError && error.reason === 'no-server') {
          // Nobody is there to stop, and nothing more will arrive.
          change(diagram, chatId, (c) => turnAbandoned(c, turn.key, 'stopped'))
          return
        }
        // The agent carries on; whoever asked says so (`stopAgent` in actions.ts).
        set({ stopping: null })
        throw error
      }
      // The server ends the turn with its own word; if that does not come, end it here.
      setTimer(`stop:${chatId}`, STOP_GRACE_MS, () => change(diagram, chatId, (c) => turnAbandoned(c, turn.key, 'stopped')))
    },

    newChat() {
      const diagram = chatKey()
      if (!diagram) return
      const old = get().chats[diagram]
      const ofDiagram = diagram !== TUTORIAL_CHAT
      const looked = get().service !== 'unknown' && get().service !== 'checking'
      const leaving = { chat: old, remembered: readChatIds()[diagram] !== undefined, ofDiagram, keeps: looked ? get().keepsChats : null }
      const working = workingTurn(old)
      const onItsWay = working && starting.get(working.key)
      if (old) {
        hangUp(old.chatId)
        void endLeftChat(old, ofDiagram && get().keepsChats)
      }
      rememberChatId(diagram, null)
      set((s) => ({ chats: { ...s.chats, [diagram]: emptyChat(newChatId(), diagram) }, stopping: null }))
      /** Says what became of the chat that was left. `refused`: the server did not take the message that was on its way. */
      const say = (refused: boolean): void => {
        const said = newChatSays(whatIsLeft({ ...leaving, refused }), working !== undefined && !refused, !ofDiagram)
        announce(said)
        deps.notify?.(said)
      }
      // Whether a message on its way is a turn of the chat, and an agent was started to be stopped, is the
      // server's to say: the sentence waits for its answer, as what ends the chat there does.
      if (onItsWay) void onItsWay.then((taken) => say(!taken))
      else say(false)
    },

    dropped(chatIds) {
      const gone = (chatId: string): boolean => chatIds === 'all' || chatIds.includes(chatId)
      const held = Object.entries(get().chats).filter(([key, chat]) => key !== TUTORIAL_CHAT && gone(chat.chatId))
      for (const [, chat] of held) hangUp(chat.chatId)
      // Also of a diagram whose chat the page has not brought back: it would come back with the deleted words' id.
      for (const [key, chatId] of Object.entries(readChatIds())) {
        if (key !== TUTORIAL_CHAT && gone(chatId)) rememberChatId(key, null)
      }
      if (held.length === 0) return
      const onStage = deps.diagramId()
      const stageLost = onStage !== null && held.some(([key]) => key === onStage)
      set((s) => ({
        chats: {
          ...Object.fromEntries(Object.entries(s.chats).filter(([key]) => !held.some(([lost]) => lost === key))),
          ...(stageLost ? { [onStage]: emptyChat(newChatId(), onStage) } : {}),
        },
        ...(stageLost ? { stopping: null } : {}),
      }))
    },

    chooseHarness(id) {
      const picked = get().harnesses.find((h) => h.id === id)
      if (!picked) return
      // Choosing the server's default again means "whatever the default is", also after it changes.
      const choice = picked.id === get().defaultHarness ? null : picked.id
      try {
        if (choice) deps.local?.setItem(HARNESS_KEY, choice)
        else deps.local?.removeItem(HARNESS_KEY)
      } catch {
        // Not remembered, then.
      }
      set({ harnessChoice: choice })
    },

    chooseModel(id) {
      choose('model', id)
    },

    chooseEffort(id) {
      choose('effort', id)
    },

    chooseFolder(text) {
      const diagram = deps.diagramId()
      if (!diagram) return
      const was = get().folders[diagram]?.folder
      const folder = changeFolders((kept) => withFolder(kept, diagram, text))[diagram]?.folder
      // A folder that is chosen is offered again under the field, for every diagram.
      if (folder !== undefined) rememberFolder(folder)
      if (folder !== was) announce(folder === undefined ? NO_FOLDER_CHOSEN : folderChosen(folder))
    },

    putFolderNoteAway(given) {
      const diagram = deps.diagramId()
      if (diagram) changeFolders((kept) => withNoteAway(kept, diagram, given))
    },

    setDraft(text, written) {
      write(chatKey() ?? KEPT_FOR_THE_BOX, text, written)
    },

    broughtBack(text) {
      write(chatKey() ?? KEPT_FOR_THE_BOX, text, undefined, true)
    },

    currentDraft() {
      return get().drafts[chatKey() ?? ''] ?? ''
    },

    keep(change) {
      const now = change(get().drafts[KEPT_FOR_THE_BOX] ?? '')
      // Kept words that come to nothing take with them what was known of the app's words among them. They stood in
      // no text box (a wait's keys are kept letter by letter), so nothing can bring one of their letters back.
      if (now !== '') write(KEPT_FOR_THE_BOX, now)
      else set((s) => (s.drafts[KEPT_FOR_THE_BOX] || s.suggested[KEPT_FOR_THE_BOX] ? { drafts: { ...s.drafts, [KEPT_FOR_THE_BOX]: '' }, suggested: without(s.suggested, KEPT_FOR_THE_BOX) } : s))
      return now
    },

    handKept() {
      const chat = chatKey()
      const kept = get().drafts[KEPT_FOR_THE_BOX] ?? ''
      if (chat === null || kept === '') return
      set((s) => {
        const held = s.drafts[chat] ?? ''
        const keptWords = s.suggested[KEPT_FOR_THE_BOX] ?? NONE_OF_THE_APPS
        // Words of the app's that the box already ends with are not laid a second time: a press that was kept, and made again in the box itself.
        const text = !holdsNone(keptWords) && held.endsWith(kept) ? held : held + kept
        const words = joined(text, s.suggested[chat] ?? NONE_OF_THE_APPS, keptWords)
        return { drafts: { ...s.drafts, [KEPT_FOR_THE_BOX]: '', [chat]: text }, suggested: withWords(without(s.suggested, KEPT_FOR_THE_BOX), chat, words) }
      })
    },

    async save() {
      if (get().saving) return
      set({ saving: true, saveError: null })
      try {
        // Asked before the save: what the browser had is what the app says was saved.
        const example = deps.exampleOnStage()
        const id = await deps.saveToWorkspace()
        set({ saving: false })
        // What was typed before the diagram had a place in the workspace goes with it. The panel hands it to the
        // message box as the box comes, a moment before this save has ended (./keyboardStays.ts): what is kept
        // still, where the tab is not in front, goes here.
        agent.handKept()
        await agent.openChat(id)
        const said = savedToWorkspace(id, example)
        deps.nowInWorkspace?.()
        announce(said)
        deps.notify?.(said)
      } catch (error) {
        const why = words(error, 'The diagram could not be saved to the workspace.')
        set({ saving: false, saveError: why })
        // Said in the app's own voice as its other failures are: the reason under the state's button is small, and stays.
        const said = chatCouldNotStart(why)
        announce(said)
        deps.notify?.(said, 'error')
      }
    },

    forgetFailedSave() {
      if (get().saveError !== null) set({ saveError: null })
    },

    currentChat() {
      const diagram = chatKey()
      return (diagram && get().chats[diagram]) || null
    },

    isWorking() {
      return workingTurn(agent.currentChat()) !== undefined
    },

    dispose() {
      disposed = true
      stopHearingForgotten()
      stopHearingSeen?.()
      stopHearingSeen = null
      for (const chatId of [...streams.keys()]) hangUp(chatId)
      for (const name of [...timers.keys()]) clearTimer(name)
    },
  }

  return agent
}

/** The harness a message would go to: the person's choice when it is still on the list, else the default. */
export function harnessInUse(state: Pick<AgentState, 'harnesses' | 'harnessChoice' | 'defaultHarness'>): AgentHarness | null {
  const { harnesses, harnessChoice, defaultHarness } = state
  return harnesses.find((h) => h.id === harnessChoice) ?? harnesses.find((h) => h.id === defaultHarness) ?? harnesses[0] ?? null
}

/**
 * False for an agent that cannot answer as things stand: it is not on this computer, or it is and says that
 * nobody is signed in to it. (A note alone does not say so: a recipe that was never tried has one, and may answer.)
 */
export function canAnswer(harness: Pick<AgentHarness, 'installed' | 'signedOut'>): boolean {
  return harness.installed && harness.signedOut !== true
}

/** The fields of the state that say what a message would be answered by. */
export type AnsweringState = Pick<AgentState, 'harnesses' | 'harnessChoice' | 'defaultHarness' | 'modelChoices' | 'effortChoices'>

const NO_OPTIONS: AgentOption[] = []

/**
 * What was chosen for one agent, or undefined when nothing was. Only an entry of the object's own counts: an
 * agent's id is any short word in lower case ("constructor" is one `agent.json` may give), and a plain object
 * answers such a word with something it inherited, which is nobody's choice.
 */
function chosenFor(choices: Record<string, string>, agentId: string): string | undefined {
  return Object.hasOwn(choices, agentId) ? choices[agentId] : undefined
}

/** An agent's list of one kind: its models, or its efforts; empty when it offers no choice of that kind. */
function optionsOf(harness: AgentHarness, kind: 'model' | 'effort'): AgentOption[] {
  return (kind === 'model' ? harness.models : harness.efforts) ?? NO_OPTIONS
}

/**
 * The model a message would be answered with: the option chosen for the agent in use, when it is on that agent's
 * list; null for "as it is set up". (The very object of the list, so a component can select it.)
 */
export function modelInUse(state: AnsweringState): AgentOption | null {
  const harness = harnessInUse(state)
  return (harness && optionsOf(harness, 'model').find((option) => option.id === chosenFor(state.modelChoices, harness.id))) || null
}

/** The effort a message would be answered with, likewise. */
export function effortInUse(state: AnsweringState): AgentOption | null {
  const harness = harnessInUse(state)
  return (harness && optionsOf(harness, 'effort').find((option) => option.id === chosenFor(state.effortChoices, harness.id))) || null
}

/** What a step that lays files says above the box of its chat: words of its own, or how many files it has left out for want of room so far. */
export type FilesSaid = string | number

/** A file that has no place yet: what the search asks of it, and how the folder of the chat was last looked through for it (whole, in part, or not yet: null). */
export interface WaitingFile extends FileToFind {
  whole: boolean | null
}

/** One word for a file as the search knows it: two files of one name, size and time are the same file. */
export const sameFile = (file: FileToFind): string => `${file.size}/${file.modified}/${file.name}`

/**
 * The folder a message about a diagram would have the agent started in, as the person wrote it: the diagram's own,
 * and only where the server starts an agent in a folder at all. Null for none.
 */
export function folderInUse(state: Pick<AgentState, 'takesFolders' | 'folders'>, diagram: string): string | null {
  return state.takesFolders ? (state.folders[diagram]?.folder ?? null) : null
}

/**
 * The server's words for a folder it will not take for the folder's own sake: no whole path, not there, or too
 * wide. Such a folder leaves the list of recent ones (./recentFolders.ts).
 */
const FOLDER_AT_FAULT: ReadonlySet<string> = new Set(['bad-folder', 'folder-not-found', 'folder-too-wide'])

/** The server's word for a message it did not take because one of its files is not in the folder of the chat (server/agent/file.ts). */
const FILE_OUTSIDE_FOLDER = 'file-outside-folder'

/** What the server said of a file that it stopped a message for once (`FileMark`), without the place: a place is of one request. */
type SaidOfFile = Omit<FileMark, 'file'>

/** What the server said of the files of one message, each by its whole path as it was sent, the chat that it was said in, and when the server stopped the message for them (by `deps.now()`). */
interface SaidOfFiles {
  diagram: string
  chatId: string
  files: Map<string, SaidOfFile>
  at: number
}

/** `told` of a request: what the server said of each file of `named`, at the place that the file has in this request. */
function toldOf(said: ReadonlyMap<string, SaidOfFile> | undefined, named: readonly string[]): FileMark[] {
  return named.flatMap((path, file) => {
    const one = said?.get(path)
    return one === undefined ? [] : [{ file, ...one }]
  })
}

/** `first` in front of `since`, as many as `most`: what is kept, and how many of the last found no room. */
/**
 * The ONE counting of the files that a step leaves out of a message for want of room, and its one line above the
 * box. What the step says so far (`said`: words of its own, which stand; or how many files it has left out) with
 * `cut` more left out: what it says now, and the line (none where no file is left out).
 */
function leftOut(said: FilesSaid | null, cut: number): { said: FilesSaid; line: string | null } {
  const now = typeof said === 'string' ? said : (said ?? 0) + cut
  return { said: now, line: typeof now === 'string' ? now : now > 0 ? tooManyFiles(now) : null }
}

function inFront<T>(first: readonly T[], since: readonly T[], most: number): { kept: T[]; left: number } {
  const all = [...first, ...since]
  return { kept: all.slice(0, most), left: Math.max(0, all.length - most) }
}

/**
 * True where the box of a chat stands as a message that went from it left it: no words in it, no file and no
 * picture above it, none that is read or looked for, none that waits for its folder, and no sentence about them.
 */
function boxAsLeft(state: AgentState, chat: string): boolean {
  const none = (above: readonly unknown[] | undefined): boolean => (above?.length ?? 0) === 0
  const nothingAbove = none(state.files[chat]) && none(state.waitingFiles[chat]) && none(state.pictures[chat])
  const nothingOnItsWay = !state.readingPictures[chat] && state.lookingForFiles[chat] === undefined
  return !state.drafts[chat] && nothingAbove && nothingOnItsWay && state.fileTrouble[chat] === undefined && state.pictureTrouble[chat] === undefined
}

/**
 * The server's words for a message it did not take because of its folder (server/agent/folder.ts has the list):
 * the folder's own faults, and the two that say this server, or the agent in use, takes no folder at all.
 */
const FOLDER_REFUSALS: ReadonlySet<string> = new Set(['folder-needs-this-computer', 'harness-no-folder', ...FOLDER_AT_FAULT])

/** True when the server refused a message of the diagram with the very folder that is set now, for the agent in use now. */
export function folderRefused(state: AnsweringState & Pick<AgentState, 'takesFolders' | 'folders' | 'refusedFolders'>, diagram: string): boolean {
  const refused = state.refusedFolders[diagram]
  return refused !== undefined && refused.folder === folderInUse(state, diagram) && refused.harness === (harnessInUse(state)?.id ?? null)
}

/**
 * True while a message the server refused for its folder is still the diagram's chat's last one, waiting for
 * "Try again" or on its way again: whatever the field holds by then, a note about the folder would take the room
 * the refusal and its button stand in. Over when the server takes a message, and in a chat that has no such
 * message (a new one, one taken up from the history).
 */
export function refusalWaits(state: Pick<AgentState, 'refusedFolders' | 'chats'>, diagram: string): boolean {
  return state.refusedFolders[diagram] !== undefined && lastWaitsToBeTaken(state.chats[diagram])
}

/** What a message would be answered by: the agent in use, and the model and the effort chosen for it. Null when the server offers no agent. */
export function answering(state: AnsweringState): { harness: AgentHarness; model: AgentOption | null; effort: AgentOption | null } | null {
  const harness = harnessInUse(state)
  return harness ? { harness, model: modelInUse(state), effort: effortInUse(state) } : null
}
