import { freeze } from 'immer'
import { showId } from '../api/fields'
import { didSomething, HELD_PRESENTING } from '../api/view'
import type { ViewAnswer } from '../api/view'
import { headersSaying, pageIsMarked } from '../api/wire.mjs'
import { untoast } from '../commands/context'
import { onSlideInHandChanged } from '../commands/slides'
import { workspaceNews } from '../extend/workspace'
import { tagOf, takesNoneSays } from '../model/decisions'
import { flattenToRoot } from '../model/diagrams'
import { sameDrawing } from '../model/stageGaps'
import type { ArchDocument } from '../model/types'
import { parseDocument, serializeDocument } from '../model/validate'
import { NAME } from '../name.mjs'
import { pausePersistence, resumePersistence } from '../persistence'
import { placeInWorkspace } from '../persistence/documents'
import { repairNote } from '../persistence/notify'
import { forgetWorkspaceDiagram, listWorkspaceDiagram, noteWorkspaceDiagram } from '../persistence/opened'
import { isHeldByWorkspace, workspaceHolds } from '../persistence/replace'
import { runsTriedInAll } from '../factory/begunByAList'
import { useRun } from '../factory/runStore'
import { takeIsShown } from '../record/takeSession'
import { playbackIsAnimating } from '../factory/stage'
import { asKept, beforeGesture, HISTORY_LIMIT, historyStep, keptNow, useDoc } from '../store/docStore'
import { noteOutsideChange } from '../store/flags'
import { useMotionHeld } from '../store/motionHeld'
import { useRunDebug } from '../store/runDebug'
import { useUI } from '../store/uiStore'
import { agentsNews, agentsNewsLost } from '../ui/agentSign/news'
import { workspaceBehind } from '../ui/docTabs/behind'
import { useDocTabs } from '../ui/docTabs/store'
import { listed } from '../ui/wrap/words'
import { arrivesEqual } from './arrivesEqual'
import { betweenLists } from './betweenLists'
import { GLIDE_MAX_SHAPES, GLIDE_MS, glideFrame, movedShapes, settled } from './glide'
import { FREE_HAND, handNow, shapeInHand, stageInHand, waitsForHand, whenHandFree } from './hand'
import type { HandAnswer } from './hand'
import { forgetServer, pageHealth } from './health'
import { alongStageWay, heldFrozen, setStage } from './layVersion'
import { liveFromServer } from './live'
import { decisionsLeft, decisionsRenumbered, rebaseUnsaved } from './rebase'
import type { Renumbered } from './rebase'
import { useRemote } from './status'
import { applyAndTell, currentViewState, showDiagram, stageHeldForTalk } from './uiActions'
import { onViewRest, viewMayMove, viewSettled } from './viewReach'
import { updateNewsCame } from './updateNews'
import { asksAtOnce, BEHIND_EARLIER_SAID, droppedAtOnceSaid } from './doneAtOnce'
import { asksWindow, droppedAsItArrives, namesAnotherDiagram, notAtOnceSaid } from './windowDoors'

/**
 * The browser side of `superglass serve` (ARCHITECTURE §4.11, docs/api.md).
 *
 * When the page is served by the Superglass server and the address names a workspace diagram (`?doc=<id>`), that
 * diagram is opened instead of the autosaved one, edits are saved back to its file, and changes made by others
 * (an agent, the CLI, another tab, an editor) appear on the stage as they happen: what they add and remove
 * animates by itself (scene/liveChanges.ts), what they move glides (glide.ts), and the whole of it is one step
 * of this tab's undo history, so Undo takes back what an agent just did. A glide ends the moment the person
 * presses a button or a key: whatever they then do starts from the version the shapes were heading for, and no
 * in-between position is ever an undo step or sent to the server.
 *
 * Nothing is put on the stage under a hand that is holding something: a change that arrives during a drag, a
 * slider or an export waits for it to end. What the person did meanwhile, and anything else of theirs that had
 * not been sent yet, then goes on top of the newer version (rebase.ts) instead of being replaced by it.
 *
 * The same link carries the VIEW both ways (§4.16): actions an agent sends (select, show only, frame…) are
 * applied here as they arrive, and what the person is looking at is reported to the server when it changes.
 *
 * When there is no such server, nothing here does anything: the question whether one is there goes unanswered and
 * the app carries on exactly as it does on plain static hosting.
 */

/** How long things must be quiet after an edit before it is sent. */
const SAVE_DELAY_MS = 600
/** How long a failed save waits before it is tried again. */
const RETRY_DELAY_MS = 3000
/** How long a save, or a look at the file, may wait for its answer before the tab stops waiting for it and asks again: room for a large diagram on a slow disk, and soon enough that the words of where the diagram is kept are true. */
const ANSWER_MS = 8000
/** At most one "Updated by…" toast in this long: an agent at work sends many changes. */
const TOAST_GAP_MS = 4000
/** How long the workspace has to hand out a diagram that is asked for beside the one the tab is linked to. */
const READ_TIMEOUT_MS = 8000
/** How long the view must hold still before it is reported: a rubber-band selection changes with every move. */
const VIEW_REPORT_DELAY_MS = 200
/** How many times at the most a stage that still moves is looked at again after a change (five seconds): a tab that draws no frames never comes to rest. */
const VIEW_REPORT_LOOKS = 25
/** How often a change that waits for a drag to end looks whether it has: one that changed nothing ends without a word. */
const GESTURE_POLL_MS = 100
/** How often the last edit before the tab lets go looks whether the save before it has been answered. */
const SAVE_POLL_MS = 25

/** Keys that do nothing by themselves: holding one down while shapes glide leaves the glide alone. */
const MODIFIER_KEYS = new Set(['Shift', 'Control', 'Alt', 'Meta', 'AltGraph', 'CapsLock', 'Fn'])

/** True for a field that takes typed text (a message to the agent, a name): keys pressed there are words, not commands. */
function takesText(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  if (target.isContentEditable || target instanceof HTMLTextAreaElement) return true
  return target instanceof HTMLInputElement && !['range', 'checkbox', 'radio', 'button', 'color', 'file', 'submit', 'reset'].includes(target.type)
}

function reducedMotion(): boolean {
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches
}

/** Resolves once `held` says that nothing is held: at once when nothing is. */
function released(held: () => boolean): Promise<void> {
  if (!held()) return Promise.resolve()
  return new Promise((resolve) => {
    let stop: (() => void) | null = null
    let timer: ReturnType<typeof setInterval> | null = null
    const look = (): void => {
      if (held()) return
      stop?.()
      if (timer !== null) clearInterval(timer)
      resolve()
    }
    // A gesture that changed something says so the moment it ends, which lets the change in before anything else.
    stop = useDoc.subscribe(look)
    timer = setInterval(look, GESTURE_POLL_MS)
  })
}

/** Resolves once nothing holds the document open (a drag, a slider, an export): at once when nothing does. */
const gestureOver = (): Promise<void> => released(shapeInHand)

/**
 * Resolves once the person's hand is free: nothing holds the document open and no name is being typed. A change
 * that was under way is whole then, and can be sent or put away before the stage is given to another diagram.
 */
const handFree = (): Promise<void> => released(stageInHand)

/** Said when the tab lets go of a workspace diagram because the stage now holds a different one. */
const OTHER_DIAGRAM = (id: string): string => `This tab now shows another diagram, so it is no longer linked to "${id}" in the workspace.`
/** Said after the reason the tab let go, when the browser holds the diagram on the stage from that moment. */
export const NOW_IN_BROWSER = 'It is kept in this browser from here on.'

/** Says of a workspace diagram that another diagram took the stage from that nothing is said of the link it lets go (`sayNothingOf`). Null: it is always said. */
let leavesQuietly: ((documentId: ArchDocument['id']) => boolean) | null = null

/**
 * Asks to be asked, of a workspace diagram that another diagram has taken the stage from, whether its leaving goes
 * unsaid: a diagram that keeps its place in the app (a tab of its own among the open diagrams) is linked again
 * when it comes back to the stage, so "no longer linked" is no news of it. Null stops the asking, and it is said
 * as always.
 */
export function sayNothingOf(test: ((documentId: ArchDocument['id']) => boolean) | null): void {
  leavesQuietly = test
}

/**
 * A person's ask for an open: which of this tab's asks it is, and the drawing that the stage held then. The
 * workspace may take its time to hand a diagram out, and the person goes on meanwhile: the answer is given the
 * stage only while its ask stands (`stands`).
 */
interface Asked {
  turn: number
  /** The drawing on the stage as the open was asked, as it stood then. */
  drawing: ArchDocument
  /**
   * How many changes the document's store had counted as the open was asked, where no person asked for it (the
   * page's start, for a diagram that its address does not name): such an open is for a drawing that nothing was
   * done to, and the first change or step of history lets it go.
   */
  untouched?: number
  /**
   * The sentences of the workspace's reader on that drawing as its save sent it: one for each thing that the
   * reader left out of it or put right in it. Where there is one, the file does not hold the drawing as it was sent.
   */
  repaired?: readonly string[]
}

/** How many opens were asked of this tab. */
let asks = 0
/** The asks whose open failed: the diagram could not be had, or no server answered. */
const failedAsks = new Set<number>()

/**
 * Notes that an open is asked for now, on the drawing that the stage holds. Whoever sends that drawing to the
 * workspace first (its save) notes the ask before it reads the drawing, and hands it to `openWorkspaceDiagram`:
 * the person may go on while the save is answered too, and the drawing of the ask is what the workspace was sent.
 */
export function askedNow(): Asked {
  asks += 1
  return { turn: asks, drawing: useDoc.getState().doc }
}

/**
 * Whether an ask still stands as its answer comes: no open that was asked after it has passed it over, and the
 * stage still holds the drawing that it was asked on, whatever was changed in that drawing meanwhile.
 */
const stands = (asked: Asked, inPlace: boolean): boolean => !passedOver(asked, inPlace) && !wentOn(asked)

/**
 * Whether an open that was asked after this one has passed it over. Any later ask does, but for an ask that
 * links the tab where it stands (`inPlace`: the save's own, which lays no other diagram over the stage): that
 * one is passed over only by a later open that did not fail, so that the drawing is not left saved and unlinked.
 */
function passedOver(asked: Asked, inPlace: boolean): boolean {
  if (!inPlace) return asked.turn !== asks
  for (let later = asked.turn + 1; later <= asks; later += 1) if (!failedAsks.has(later)) return true
  return false
}

/** Notes that the open of this ask failed, and answers what a failed open answers. */
function failed(asked: Asked): false {
  failedAsks.add(asked.turn)
  return false
}

/**
 * Whether the person went on: the stage holds another drawing than the one that the open was asked on, or, for
 * an open that nobody asked for (`untouched`), something was done to that drawing since.
 */
function wentOn(asked: Asked): boolean {
  const { doc, revision } = useDoc.getState()
  return doc.id !== asked.drawing.id || (asked.untouched !== undefined && revision !== asked.untouched)
}

/**
 * The answer to `ask`, or null from the moment the person goes on (`wentOn`): nothing of theirs waits for the
 * workspace from then on. The ask is told to end then (`dropped`), and what comes of it after that is left
 * unread, an answer as a failure.
 */
function unlessWentOn<T>(asked: Asked, ask: (dropped: AbortSignal) => Promise<T>): Promise<T | null> {
  const dropped = new AbortController()
  return new Promise((resolve, reject) => {
    const stop = useDoc.subscribe(() => {
      if (!wentOn(asked)) return
      stop()
      dropped.abort()
      resolve(null)
    })
    ask(dropped.signal).then(resolve, reject).finally(stop)
  })
}

/**
 * The first of `drawings` that the workspace's file holds to the letter, whichever of its diagrams is open on the
 * stage; undefined where it holds none of them. The file is read once for them all.
 */
export function heldInFile(drawings: readonly ArchDocument[], file: ArchDocument): ArchDocument | undefined {
  const held = serializeDocument(file, { compact: true })
  return drawings.find((mine) => serializeDocument(flattenToRoot(mine), { compact: true }) === held)
}

/** Whether the workspace's file holds the drawing `mine` to the letter, whichever of its diagrams is open on the stage. */
function inFile(mine: ArchDocument, file: ArchDocument): boolean {
  return heldInFile([mine], file) !== undefined
}

/** The turn of the open that last said of this tab that it is opening a diagram (`open`). */
let saidOpening = 0

/**
 * Whether it is this open's to say where the tab stands when it ends without linking it: no later open has said
 * "opening" since, which then has the word and says its own when it ends.
 */
const hasTheWord = (asked: Asked): boolean => saidOpening === asked.turn

/** Told of a drawing that this tab saved into the workspace and that is not given the stage (`tellOfSaved`). Null: nobody asked. */
let toldOfSaved: ((sent: ArchDocument, place: string) => void) | null = null

/**
 * Asks to be told of a drawing that this tab saved into the workspace, at `place`, and that is not given the
 * stage, because the person went on: whoever keeps that drawing open beside the stage (a tab of its own among
 * the open diagrams) notes where it lives, so that it comes back linked. `sent` is the drawing as it was sent.
 * Null stops the telling.
 */
export function tellOfSaved(told: ((sent: ArchDocument, place: string) => void) | null): void {
  toldOfSaved = told
}

/**
 * The drawing that this tab saved into the workspace as `place` is not given the stage: it is the workspace's
 * own all the same. Its row of File, Recent diagrams opens it from there, linked, where the copy that the
 * browser kept of it would be saved as one more file by the first way into its chat. Where the file holds it as
 * it was sent (`asSent`), that copy is no work that was never saved, and whoever keeps the drawing open beside
 * the stage is told. Where the workspace's reader left something out of it, the copy and the tab stay this
 * browser's own: they alone hold what the file does not.
 */
function savedBehindTheStage(place: string, sent: ArchDocument, asSent: boolean): void {
  listWorkspaceDiagram(sent.id, sent.name, place)
  if (!asSent) return
  workspaceHolds(place, sent)
  toldOfSaved?.(sent, place)
}

/** What a save says where the workspace's reader repaired what it was sent: its own word, then what was repaired. */
const savedRepaired = (warnings: readonly string[]): string => `Saved.${repairNote(warnings.length, warnings)}`

/** Names this tab to the server: in what it says of its view, and at the head of each link's name (`Session.name`). */
export const clientId = `browser-${Math.random().toString(36).slice(2, 8)}`
/** How many times this tab has linked to a workspace diagram: each link has a name of its own (`Session.name`). */
let links = 0

/** What a stream of events says of itself while it stands (`readyState`), as the browser counts it. */
const STREAM_STANDS = 1
/** The stream of this page that said hello last, and what the page has told the server of its tabs behind since then: null where no list counts as said. */
let toldBehind: { stream: { readonly readyState: number }; said: string | null } | null = null
/** Whether a list of this page is on its way to the server: no other is sent until its answer has come or its request failed. */
let listOnItsWay = false

/**
 * Tells the server which diagrams of the workspace stand in this page's tabs behind the one in front, so that a
 * command which opens one of them from outside starts no second browser tab. `hello`: a stream of this page that
 * has just said hello. The server keeps what a page said only while a stream of that page stands, so from a hello
 * on nothing counts as said. It is said while that stream stands and where the set differs from what was said
 * last: an empty set is never the first thing said, and a page that follows no stream says nothing. One short
 * request at a time: when its answer has come or it failed, the page looks once more and sends the set of that
 * moment, so the list that reaches the server last is the newest. A hello while a list is on its way waits for
 * it too, and the set is then said whatever it is: that list may reach the server before or after the stream
 * of the hello. An answer that is no yes is not asked again.
 */
export function sayTabsBehind(hello?: { readonly readyState: number }): void {
  if (hello) toldBehind = { stream: hello, said: listOnItsWay ? null : '[]' }
  if (listOnItsWay || toldBehind?.stream.readyState !== STREAM_STANDS) return
  const body = JSON.stringify(workspaceBehind())
  if (body === toldBehind.said) return
  toldBehind.said = body
  listOnItsWay = true
  const ended = (): void => {
    listOnItsWay = false
    sayTabsBehind()
  }
  fetch('/api/tabs/behind', { method: 'PUT', headers: { 'Content-Type': 'application/json', ...headersSaying({ client: clientId }) }, body }).then(ended, ended)
}

// A change of the tabs is looked at once its step is whole: a diagram that goes behind takes its link, and so its stream, with it.
useDocTabs.subscribe(() => queueMicrotask(() => sayTabsBehind()))

interface ServerDiagram {
  document: unknown
  revision: number
}

/**
 * Shapes on their way: the version they are heading for, the frame last put on the stage, the undo steps there
 * were when they set off (versions of the diagram, unlike anything made from a frame since), and how to stop.
 */
interface Glide {
  target: ArchDocument
  frame: ArchDocument
  ids: string[]
  older: ReadonlySet<ArchDocument>
  cancel: () => void
}

function notify(message: string, tone: 'info' | 'success' | 'error' = 'info'): void {
  useUI.getState().toast(message, tone)
}

/** The address names the workspace diagram `id` from here on: a reload comes back to it. */
function addressNames(id: string): void {
  const url = new URL(window.location.href)
  url.searchParams.set('doc', id)
  window.history.replaceState(window.history.state, '', url)
}

/** The address names no workspace diagram any more: the tab is linked to none. */
function addressNamesNone(): void {
  const url = new URL(window.location.href)
  url.searchParams.delete('doc')
  window.history.replaceState(window.history.state, '', url)
}

function address(id: string, rest = ''): string {
  return `/api/diagrams/${encodeURIComponent(id)}${rest}`
}

async function errorOf(response: Response): Promise<string> {
  try {
    const body: unknown = await response.json()
    const message = typeof body === 'object' && body !== null ? (body as { error?: unknown }).error : undefined
    if (typeof message === 'string' && message) return message
  } catch {
    // Not JSON: the status will have to do.
  }
  return `The server answered ${response.status}.`
}

/** A request of the diagram's file that the tab stopped waiting for: nothing is known of whether the file took a save, or of whether the server runs. */
class Waited extends Error {}

/**
 * One request of the diagram's file, with its answer whole. It has ANSWER_MS for that: then `ends` ends it, as it
 * does when it is told so earlier, and the request is `Waited`. One that failed by itself fails as it did. The
 * clock is cleared once the request has ended, however it ends. A `patient` request has no clock: nothing
 * comes after it that would ask again, so it has as long as its answer takes.
 */
async function answered(request: (signal: AbortSignal) => Promise<Response>, ends = new AbortController(), patient = false): Promise<Response> {
  const bound = patient ? undefined : setTimeout(() => ends.abort(), ANSWER_MS)
  try {
    const response = await request(ends.signal)
    // An answer that began and was cut off is no answer: all of it is waited for before the clock is cleared.
    await response.clone().arrayBuffer()
    return response
  } catch (error) {
    // A request that the page ended never fails as one that found no server does.
    throw ends.signal.aborted && !(error instanceof TypeError) ? new Waited() : error
  } finally {
    clearTimeout(bound)
  }
}

/** A save that the workspace answered with a refusal of its own (a status from 400 to 499): its message is the workspace's sentence. */
class SaveRefused extends Error {}

/** Why a save that waits is ended as the page goes away, where it is not ended by its eight seconds. */
const PAGE_LEAVES = 'the page leaves'

/** What the tab says first of a save that did not go through. */
const NOT_SAVED = 'This diagram could not be saved to the workspace.'

/** What the tab says of a save that the workspace refused: that the diagram could not be saved, then the workspace's sentence. */
const refusedSays = (sentence: string): string => `${NOT_SAVED} ${sentence}`

/** How a change event names who made it, as the end of "Updated …". */
function whoChanged(by: string): string {
  if (by.startsWith('browser')) return 'in another tab'
  if (by === 'file') return 'on disk'
  if (by === 'cli') return 'from the command line'
  // A copy in the drawing that follows its original (server/copiesFollow.ts).
  if (by === 'live') return 'with the original of a copy'
  return 'by an agent'
}

/**
 * What the tab says where decisions of the person's took other numbers on top of a newer version. The first
 * one's old number is one that the other side gave meanwhile; those behind it only moved up.
 */
function renumberedSays(numbers: readonly Renumbered[]): string {
  const tags = (of: keyof Renumbered): string => listed(numbers.map((one) => tagOf({ number: one[of] })))
  return `${tags('was')} ${numbers.length === 1 ? 'is' : 'are'} now ${tags('now')}: another decision took ${tagOf({ number: numbers[0].was })} at the same moment.`
}

/**
 * Says what a carrying over did with the person's own decisions (`had` is what the tab showed a moment ago,
 * and said as saved): which of them have another number now, and that a decision for which the drawing had no
 * number left is not on the stage any more.
 */
function sayOfDecisions(base: ArchDocument, had: ArchDocument, carried: ArchDocument): void {
  const renumbered = decisionsRenumbered(had, carried)
  if (renumbered.length > 0) notify(renumberedSays(renumbered))
  if (decisionsLeft(base, had, carried).length > 0) notify(takesNoneSays(carried), 'error')
}

/** One tab's link to one workspace diagram. */
class Session {
  private readonly id: string
  /**
   * Names this link in the saves it sends, so that it can tell its own echo from someone else's change. A tab
   * may link to one diagram several times over (away through File, Recent diagrams and back): the answer to a
   * save that an earlier link sent is not this link's echo, for this link's stage does not hold what was saved.
   */
  private readonly name = `${clientId}.${++links}`
  private revision: number
  /**
   * The document the workspace file was last known to match. It is known by its drawing: a document that differs
   * from it by the room under its layers alone is this version too. Documents are never changed in place.
   * The one exception: while a save is under way, and after one that did not end with the file taking it,
   * another document of the same drawing is sent all the same (`fileHolds`).
   */
  private synced: ArchDocument
  /** True while this session itself puts a document on the stage. */
  private applying = false
  private saving = false
  /** Ends the save that waits for its answer; null while none waits, and while the one that waits was sent as the page left. */
  private waits: AbortController | null = null
  /**
   * True from a save that ended without the workspace saying what the file holds (no answer, a failure on the
   * server, an answer that cannot be read, a file that has moved on or is gone), and from one that the file's
   * reader repaired, until a save is taken as it was sent, or a version of the file is on the stage.
   */
  private unanswered = false
  /**
   * True from a save that the workspace refused (`SaveRefused`: the file holds what it held) until a save is
   * taken, a version of the file is on the stage, or the stage holds the very document of the file again.
   */
  private turnedDown = false
  private timer: ReturnType<typeof setTimeout> | null = null
  private retry: ReturnType<typeof setTimeout> | null = null
  private events: EventSource | null = null
  private reloading: Promise<void> | null = null
  private stale = false
  private stopped = false
  /** The sentences of failed saves that this link has said and not taken back, in the order said; the last one is not said again while it is the newest, and none is left once the workspace holds what the stage shows. */
  private toldOfFailure: string[] = []
  /**
   * The revision of the file at which the stage is known not to show what the file holds: the answer of this
   * tab's own save said that the reader left something out of what was sent. Null once the file was loaded.
   */
  private repairedAt: number | null = null
  private lastToast = 0
  private readonly stops: Array<() => void> = []
  /** Where this link last said it stands (`status`). */
  private said: 'unsaved' | 'saving' | 'saved' | 'error' = 'saved'
  /** The workspace's sentence that goes with `said` where that is 'error'. */
  private refused: string | null = null
  /** The glide in progress: the document it is heading for, the frame last put on the stage, and how to end it. */
  private glide: Glide | null = null
  /** True while a mouse button or a finger is down anywhere on the page. */
  private held = false
  /**
   * The undo step that stands for the changes others made since the person last did something: the document
   * as it was before the first of them. A run of remote changes is one step, not one each; the end of a turn
   * of this page's chat ends the run (`endRun`), so each turn of the agent is a step of its own.
   */
  private remoteStep: ArchDocument | null = null
  /** The version of the file with which the run of remote changes ends (`endRun`); null while no end is asked. */
  private runEndsAt: number | null = null
  /**
   * Others changed the file, and who (null: nobody is named): set where a newer version is asked for that is not
   * this tab's own earlier save, read and emptied by `show`, which tells the flags what differs before the
   * person's unsent work goes on top (../store/flags.ts), and emptied where the version asked for is the one
   * the stage stands on. A field and no argument: a change that arrives while
   * one is fetched joins that fetch, so an own save and another's change in one fetch are told as others'.
   */
  private outside: { by: string | null } | null = null
  private actions: Promise<void> = Promise.resolve()
  private reportTimer: ReturnType<typeof setTimeout> | null = null
  private reported = ''
  /** True while a list of view actions waits for the person's hand: what arrives meanwhile waits its turn behind it, and says so. */
  private handAwaited = false
  /** How many lists of view actions arrived and are not applied to their end yet. */
  private listsInWork = 0
  /** The rest behind a list of view actions, with what the stream brought meanwhile (./betweenLists.ts). */
  private readonly between = betweenLists()

  /** Leave the stage as it is when it already shows this document (a tab attached to a diagram it just saved). */
  private readonly keep: boolean
  /**
   * The drawing as this tab sent it to the workspace a moment ago, where the tab is linked to the diagram that it
   * was saved as; null for a diagram that was opened. What the stage holds beyond it is the person's work since.
   */
  private readonly sent: ArchDocument | null
  /** The reader's sentences on the drawing as it was sent (`Asked.repaired`); none where it repaired nothing. */
  private readonly repairs: readonly string[]

  constructor(id: string, revision: number, doc: ArchDocument, keep = false, sent: ArchDocument | null = null, repairs: readonly string[] = []) {
    this.id = id
    this.revision = revision
    this.synced = doc
    this.keep = keep
    this.sent = sent
    this.repairs = repairs
  }

  private status(state: 'unsaved' | 'saving' | 'saved' | 'error', refused: string | null = null): void {
    // The tab has let go of the diagram: a save that was under way then has nothing left to report.
    if (this.stopped) return
    this.said = state
    this.refused = refused
    const matches = state === 'saved'
    useRemote.setState((s) => ({ documentId: this.id, state, refused, revision: this.revision, syncedAt: matches ? Date.now() : s.syncedAt }))
    // The workspace holds what the stage shows.
    if (state === 'saved') this.failureIsOver()
  }

  /**
   * Ends the run of remote changes with the version the file holds at this moment: a change that comes from
   * outside after it begins an undo step of its own. The version is asked of the server, never taken from what
   * has arrived: the end of a turn comes on the chat's stream and its changes on the diagram's, and a page that
   * is busy drawing a turn's first change hears that the turn ended before the news of its last one. Nothing is
   * put into the history here: a run in which nothing changed leaves no step.
   */
  endRun(): void {
    void this.revisionOnFile().then((revision) => {
      this.runEndsAt = revision
      this.closeRun()
    })
  }

  /** The version the server holds now; the one the stage stands on where the server does not say. */
  private async revisionOnFile(): Promise<number> {
    try {
      const response = await fetch(address(this.id), { cache: 'no-store' })
      if (response.ok) return ((await response.json()) as ServerDiagram).revision
    } catch {
      // The server is away: nothing more of the run can arrive.
    }
    return this.revision
  }

  /** Closes a run that was ended, once the stage stands on the version it ends with. */
  private closeRun(): void {
    if (this.runEndsAt === null || this.revision < this.runEndsAt) return
    this.remoteStep = null
    this.runEndsAt = null
  }

  /** Says again where this link stands: another diagram was asked for meanwhile, and could not be opened. */
  sayAgain(): void {
    this.status(this.said, this.refused)
  }

  /** What this link said of a save that did not go through is so no longer: each sentence is taken back wherever it still stands, the earliest first, and the next failure is said anew. */
  private failureIsOver(): void {
    for (const said of new Set(this.toldOfFailure.splice(0))) untoast(said)
  }

  /** Changes the store as this session, so that the change is not taken for an edit to send back. */
  private put(change: () => void): void {
    this.applying = true
    try {
      change()
    } finally {
      this.applying = false
    }
  }

  /** Ends a glide where it stands. The caller puts the next document on the stage. */
  private endGlide(): void {
    this.glide?.cancel()
    this.glide = null
  }

  /** Takes a glide's in-between frame off the stage and out of the undo history, wherever it is by now. */
  private settle(glide: Glide): void {
    const state = useDoc.getState()
    const next = settled(state, glide.frame, glide.target, glide.ids, glide.older)
    if (!next) return
    const change = (): void => useDoc.setState((s) => ({ ...next, revision: s.revision + 1 }))
    // With nothing of the person's on the stage this is still the arriving change, not an edit to send back.
    if (sameDrawing(state.doc, glide.frame)) this.put(change)
    else change()
  }

  /**
   * Ends the glide with its shapes where they were going: the moment the person presses a button or a key
   * (before whatever that press begins), and when something of theirs reached the stage while shapes were
   * still on their way. What they changed stays.
   */
  private land(): void {
    const glide = this.glide
    if (!glide) return
    this.endGlide()
    // No glide starts while a drag or a slider is held, so one that is held now was opened on an in-between
    // frame. From here on it counts as begun on the version the shapes were heading for: that is its undo
    // step, and where the stage goes back to when it is called off.
    useDoc.getState().rebaseGesture(glide.target)
    this.settle(glide)
  }

  /**
   * Puts the server's copy on the stage. The camera stays where it is (the stage only reframes for a different
   * diagram), and so does the diagram inside a shape, when the person has one open and it still exists.
   *
   * A newer version of the diagram that is already on the stage arrives in one piece, with the same inner
   * diagram open (so that what was added and removed can animate: scene/liveChanges.ts compares shape ids
   * within one diagram), keeps the undo history, and shapes that moved glide to their new places.
   *
   * Never called while a gesture is open (`reload` waits). Returns true when the stage then shows what the
   * file holds, false when it shows that with the person's unsaved work on top, which is still to be sent.
   */
  private show(doc: ArchDocument): boolean {
    // Something of the person's went onto an in-between frame a moment ago: that glide ends first, so that
    // what is told apart from the newer version below is their change and not half-way positions.
    if (this.glide && !sameDrawing(useDoc.getState().doc, this.glide.frame)) this.land()
    const live = useDoc.getState().doc
    // Read and emptied once, whichever way this goes: what is told of others is told of this version alone.
    const outside = this.outside
    this.outside = null
    if (live.id !== doc.id) {
      // Another document altogether: nothing of the old one's history or motion applies.
      this.endGlide()
      this.remoteStep = null
      this.put(() => useDoc.getState().setDocument(doc))
      this.synced = useDoc.getState().doc
      this.unanswered = false
      this.turnedDown = false
      return true
    }
    const file = alongStageWay(live, doc)
    // Mid-glide the stage holds an in-between frame of ours; what the person has is the version it was heading for.
    const gliding = this.glide !== null && sameDrawing(this.glide.frame, live)
    const had = gliding ? this.glide!.target : live
    this.endGlide()

    const { past } = useDoc.getState()
    // What the person did since the file and this tab last agreed (a drag just dropped, an edit a moment ago)
    // has not been sent yet. It goes on top of the newer version, which takes its own place in the history
    // before it: one Undo takes back their last step, and only undoing past all of theirs takes back the agent's.
    const kept = rebaseUnsaved(past, this.synced, had, file)
    let nextPast: ArchDocument[] | undefined
    if (kept) {
      nextPast = kept.past.slice(-HISTORY_LIMIT)
      this.remoteStep = this.synced
      sayOfDecisions(this.synced, had, kept.doc)
    } else {
      // History: the document as the person last had it becomes one undo step for the whole run of remote changes.
      const sameRun = this.remoteStep !== null && past[past.length - 1] === this.remoteStep && sameDrawing(had, this.synced)
      if (sameRun) nextPast = past
      // A version that says what the person already has lays no step: the history stands as it is, and so does Redo.
      else if (!arrivesEqual(had, file)) {
        nextPast = [...past, had].slice(-HISTORY_LIMIT)
        this.remoteStep = had
      }
    }
    if (outside) noteOutsideChange(this.synced, file, outside)
    this.synced = file
    this.unanswered = false
    this.turnedDown = false
    const target = heldFrozen(kept ? kept.doc : file)
    const matches = kept === null

    const ids = movedShapes(live, target)
    // A button that is already down may be about to become a drag: it must begin on the version itself.
    const still = ids.length === 0 || ids.length > GLIDE_MAX_SHAPES || this.held || reducedMotion() || useUI.getState().exporting || typeof requestAnimationFrame !== 'function' || document.visibilityState !== 'visible'
    const first = still ? target : freeze(glideFrame(live, target, ids, 0), true)
    this.put(() => setStage(first, { past: nextPast, dirty: !matches }))
    // The person's part is sent like any other edit of theirs, once things are quiet.
    if (!matches) this.schedule(SAVE_DELAY_MS)
    if (still) return matches

    const started = performance.now()
    let handle = 0
    const glide: Glide = { target, frame: first, ids, older: new Set(nextPast ?? past), cancel: () => cancelAnimationFrame(handle) }
    this.glide = glide
    const step = (): void => {
      if (this.glide !== glide) return
      const state = useDoc.getState()
      if (!sameDrawing(state.doc, glide.frame) || state.inGesture()) {
        // Something of the person's reached the stage while shapes were on their way (a command, a step through
        // the history, a gesture begun by something other than a press): it stays, the shapes land, and no
        // in-between frame is left in the history. It goes to the server like any other edit.
        this.land()
        return
      }
      const t = (performance.now() - started) / GLIDE_MS
      const next = freeze(glideFrame(live, target, ids, t), true)
      glide.frame = next
      this.put(() => useDoc.setState((s) => ({ doc: next, revision: s.revision + 1 })))
      if (t >= 1) this.glide = null
      else handle = requestAnimationFrame(step)
    }
    handle = requestAnimationFrame(step)
    return matches
  }

  /**
   * Tells the server what this tab shows, a moment after it last changed, and only when it differs from what was
   * told. While the scenario is paused and the stage still moves, it is looked at again a moment later: a step
   * that still glides has not laid its signs, and what waits at a step is read when the step's last move has
   * arrived (ai-factory-toc.md, T2.1), which changes none of the stores this listens to. `looks`: how many
   * times more. Nothing is told while a take is played on the stage: what a replay shows is not what the person
   * looks at, and the end of the replay asks again. An answer to a numbered request still carries the view of
   * its moment, also in the middle of a replay.
   */
  private reportView(looks = VIEW_REPORT_LOOKS): void {
    if (this.reportTimer !== null) clearTimeout(this.reportTimer)
    this.reportTimer = setTimeout(() => {
      this.reportTimer = null
      if (takeIsShown()) return
      if (looks > 0 && !useRun.getState().playing && playbackIsAnimating()) this.reportView(looks - 1)
      const body = JSON.stringify({ view: currentViewState() })
      if (body === this.reported) return
      this.reported = body
      fetch(address(this.id, '/ui'), { method: 'PUT', headers: { 'Content-Type': 'application/json', ...headersSaying({ client: clientId }) }, body }).catch(() => {
        // The view is told again the next time it changes; an agent that asks meanwhile gets the last one.
        this.reported = ''
      })
    }, VIEW_REPORT_DELAY_MS)
  }

  /**
   * A numbered request is always answered, also when nothing changed: what this tab shows now, with what became
   * of the list (`did`) or that it waits for the person's hand. Past the look at what was told last, and at once.
   */
  private answer(request: number | undefined, said: Omit<ViewAnswer, 'request'>): void {
    if (request === undefined) return
    const view = currentViewState()
    this.reported = JSON.stringify({ view })
    fetch(address(this.id, '/ui'), { method: 'PUT', headers: { 'Content-Type': 'application/json', ...headersSaying({ client: clientId }) }, body: JSON.stringify({ view, request, ...said }) }).catch(() => {
      this.reported = ''
    })
  }

  /** The last word for a numbered request: at once for a list that changed nothing, else when the view is still. */
  private async answerDone(request: number | undefined, did: string[]): Promise<void> {
    if (request === undefined) return
    if (did.some(didSomething)) await viewSettled()
    this.answer(request, { did })
  }

  /** Waits for the person's hand where a list needs it (./hand.ts); a numbered request is told that it waits. */
  private async handFor(list: readonly unknown[], request: number | undefined): Promise<HandAnswer> {
    if (!waitsForHand(list)) return FREE_HAND
    // A window is opened at once or not at all, and so is a speed set, a piece of work let go or a layer raised: such a list asks the hand once and never waits for it.
    if (asksWindow(list) || asksAtOnce(list)) return handNow() === 'free' ? FREE_HAND : { free: false, was: handNow() }
    const hand = await whenHandFree((doing) => {
      this.handAwaited = true
      this.answer(request, { waiting: doing })
    })
    this.handAwaited = false
    return hand
  }

  /**
   * The stage holds the drawing that this tab sent to the workspace, with what the person did to it since. It
   * stays as it is: their work is what the tab has not sent yet, on the version that it sent, and goes out as
   * the next save. Where the file holds another version than the one that was sent (somebody else wrote into it
   * meanwhile), that version arrives under their work as any newer version does (`show`). Where it is the
   * workspace's reader that made the file another version (it repaired what it was sent), that is nobody else's
   * change: the reader's sentences are said behind the save's own word, and no flag is laid.
   */
  private goOnFrom(sent: ArchDocument, file: ArchDocument): void {
    const { doc: live, past } = useDoc.getState()
    // The person went into or out of a diagram inside a shape since: their work is told apart from the sent
    // drawing as the Undo history holds it from the diagram that is open now.
    const sameDiagram = (live.openDiagramId ?? null) === (sent.openDiagramId ?? null)
    this.synced = sameDiagram ? sent : (heldInFile([...past].reverse(), flattenToRoot(sent)) ?? sent)
    if (inFile(sent, file)) {
      this.status('unsaved')
      this.schedule(SAVE_DELAY_MS)
      return
    }
    if (this.repairs.length > 0) notify(savedRepaired(this.repairs), 'error')
    else this.outside = { by: null }
    this.status(this.show(file) ? 'saved' : 'unsaved')
  }

  start(doc: ArchDocument): void {
    const stage = useDoc.getState().doc
    const shownHere = this.keep && stage.id === doc.id
    if (shownHere && inFile(stage, doc)) {
      // The stage already shows what the file holds: nothing is replaced, so nothing on screen changes.
      this.synced = stage
      useDoc.getState().markSaved()
      this.status('saved')
    } else if (shownHere && this.sent) {
      this.goOnFrom(this.sent, doc)
    } else {
      this.put(() => useDoc.getState().setDocument(doc))
      this.synced = useDoc.getState().doc
      this.status('saved')
    }

    this.stops.push(
      // The camera is in no store: it is told when it has come to rest after a person's move or an agent's (./viewReach.ts).
      onViewRest(() => this.reportView()),
      // The slide in hand where no store says it: a saved view of Basic, the slide that closes the walk of the phases.
      onSlideInHandChanged(() => this.reportView()),
      useUI.subscribe((state, previous) => {
        if (
          state.selection !== previous.selection ||
          // A picked loop that is let go leaves the selection as it was.
          state.pickedHomeLoopId !== previous.pickedHomeLoopId ||
          state.shownNodeIds !== previous.shownNodeIds ||
          state.focusLayerIds !== previous.focusLayerIds ||
          state.activeLayerId !== previous.activeLayerId ||
          state.viewMode !== previous.viewMode ||
          state.appMode !== previous.appMode ||
          state.factoryView !== previous.factoryView ||
          state.scenarioId !== previous.scenarioId ||
          state.lens !== previous.lens ||
          state.presenting !== previous.presenting ||
          state.phaseAt !== previous.phaseAt ||
          // The signs turned off or on (Alt+W): what waits at the playhead is said only while they are shown.
          state.waits !== previous.waits ||
          // The other two switches whose way the report says: dark or light, and the spotlight while presenting.
          state.theme !== previous.theme ||
          state.roomLight !== previous.roomLight ||
          // A film or a picture begins or ends to be made: its lines move whatever holds them at other times, and the report says whether every line stands.
          state.exporting !== previous.exporting
        ) {
          this.reportView()
        }
      }),
      // The fourth switch has a store of its own: a turn of it, by the person or by a program, is told like the other three.
      useMotionHeld.subscribe((state, previous) => {
        if (state.held !== previous.held) this.reportView()
      }),
      // The system began or ended to ask for less motion: the report says whether every line stands. A browser too old to tell the change is not asked to.
      (() => {
        const asked = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null
        const told = (): void => this.reportView()
        if (typeof asked?.addEventListener !== 'function') return () => {}
        asked.addEventListener('change', told)
        return () => asked.removeEventListener('change', told)
      })(),
      useDoc.subscribe((state, previous) => {
        // The diagram on the stage; and the names the report says things by (a what-if's, a kind of work's)
        // are the document's: a report is sent only when what it says differs from the last one.
        if ((state.doc.openDiagramId ?? null) !== (previous.doc.openDiagramId ?? null) || state.doc.factory !== previous.doc.factory) this.reportView()
      }),
      // What is being watched in the AI factory interface: the run and its part, the what-if, whether it plays
      // and the step it is at, the piece of work that is followed, the plate that says what is picked, and what
      // there is to fix (12.3). While it plays, the playhead alone is not news (it moves many times a second);
      // a pause or a step is.
      // And what the sentence of the bottleneck is put together from (ai-factory-toc.md, T8.2): the bottleneck
      // itself, which is read in idle time after its record is ready, the trail's rows, which say what the run
      // on the stage is compared with, and that run whole. Each arrives after the record, so a report made of
      // the record alone would say the sentence of a moment ago until something else changed.
      useRun.subscribe((state, previous) => {
        if (
          state.playing !== previous.playing ||
          state.beat !== previous.beat ||
          state.beats !== previous.beats ||
          state.status !== previous.status ||
          state.run !== previous.run ||
          state.part !== previous.part ||
          state.whatIf !== previous.whatIf ||
          state.advice !== previous.advice ||
          state.followCase !== previous.followCase ||
          state.callouts !== previous.callouts ||
          state.constraint !== previous.constraint ||
          state.tried !== previous.tried ||
          state.comparing !== previous.comparing ||
          (!state.playing && state.time !== previous.time)
        ) {
          this.reportView()
        }
      }),
      // The breakpoints, and the stop at one, are kept apart from the run: a breakpoint that is set or cleared
      // turns what the report says of them, and of a stop that stands, while nothing else changes.
      useRunDebug.subscribe((state, previous) => {
        if (state.kept !== previous.kept || state.stopped !== previous.stopped || state.flowStopped !== previous.flowStopped) this.reportView()
      }),
    )

    this.stops.push(
      useDoc.subscribe((state, previous) => {
        // Room under the layers of the same drawing is no edit: the link says what it said, and nothing is sent.
        if (this.applying || sameDrawing(state.doc, previous.doc)) return
        // New, Open or an example put a different diagram on the stage. It must not overwrite this one's file.
        // Looked at first: the diagram inside a shape may have been open, and a new one opens on its main diagram.
        if (state.doc.id !== this.synced.id && !state.dirty && state.past.length === 0) {
          // An edit of this diagram made a moment ago was still waiting to be sent: it goes to the file first.
          this.sendLast(asKept(previous.doc))
          this.detach(OTHER_DIAGRAM(this.id))
          return
        }
        // Opening or closing the diagram inside a shape changes what is on the stage, not what is in the file.
        // Undo and Redo are another matter: they bring back the diagram that was open at the time together
        // with what it held, and that is a change to send like any other.
        if ((state.doc.openDiagramId ?? null) !== (previous.doc.openDiagramId ?? null) && historyStep() === null) {
          // The file's version, seen from the other diagram: still what unsaved work is told apart from. Another
          // document of its drawing is that version only where the file is known to hold it (`fileHolds`).
          const left = asKept(previous.doc)
          if ((left === this.synced || this.fileHolds(left)) && state.doc.id === left.id) this.synced = asKept(state.doc)
          return
        }
        this.status('unsaved')
        this.schedule(SAVE_DELAY_MS)
      }),
    )

    // A press of a button or a key while shapes glide: they land first, so that what the press begins (a drag,
    // a nudge, Undo) starts from a version of the diagram and not from an in-between frame.
    const onPointer = (event: PointerEvent): void => {
      this.held = event.buttons !== 0
      if (event.type === 'pointerdown') this.land()
    }
    const onKey = (event: KeyboardEvent): void => {
      if (this.glide && !MODIFIER_KEYS.has(event.key) && !takesText(event.target)) this.land()
    }
    const presses = ['pointerdown', 'pointermove', 'pointerup', 'pointercancel'] as const
    for (const type of presses) window.addEventListener(type, onPointer, true)
    window.addEventListener('keydown', onKey, true)
    this.stops.push(() => {
      for (const type of presses) window.removeEventListener(type, onPointer, true)
      window.removeEventListener('keydown', onKey, true)
    })

    this.listen()

    // The last chance before the tab goes away: send what is still waiting.
    const flush = (): void => {
      if (this.timer !== null) void this.save(true)
    }
    const onHidden = (): void => {
      if (document.visibilityState === 'hidden') flush()
    }
    // The page goes away with a save still waiting for its answer: that save is ended, and the diagram goes out
    // once more as the page leaves (`save`). A tab that is only hidden lives on: its save is left to its eight seconds.
    const leave = (): void => {
      if (this.waits) this.waits.abort(PAGE_LEAVES)
      else flush()
    }
    window.addEventListener('pagehide', leave)
    document.addEventListener('visibilitychange', onHidden)
    this.stops.push(
      () => window.removeEventListener('pagehide', leave),
      () => document.removeEventListener('visibilitychange', onHidden),
      // A capture is about to lay its own frames on the drawing, for as long as it takes. What waits is sent
      // first, as the person left it: `save` sends nothing of what a capture lays.
      useUI.subscribe((ui, previous) => {
        if (ui.exporting && !previous.exporting) flush()
      }),
    )
  }

  /** Follows the diagram's event stream, coming back to it for as long as the session lasts. */
  private listen(): void {
    const events = new EventSource(address(this.id, `/events?client=${encodeURIComponent(clientId)}`))
    this.events = events
    events.addEventListener('hello', (event) => {
      useRemote.setState({ connected: true })
      // After a reconnect the diagram may have moved on (or the server restarted and counts from one again).
      const { revision } = JSON.parse((event as MessageEvent<string>).data) as { revision: number }
      if (revision !== this.revision) {
        this.outside = { by: null }
        void this.reload(null)
      }
      // The server keeps the view only while a tab is listening: tell it afresh, and with it the tabs behind.
      this.reported = ''
      this.reportView()
      sayTabsBehind(events)
    })
    /** A list, a live event and a change are heard in their turn: what arrives during a rest between two lists is laid aside and heard behind it, in its order. `dropped`, of a list alone: what tells its program where the list finds no room aside. */
    const inItsTurn = (type: string, hears: (event: Event) => void, dropped?: (event: Event) => void): void =>
      events.addEventListener(type, (event) => this.between.arrives(() => hears(event), dropped === undefined ? undefined : () => dropped(event)))
    /** The list that an event of the stream holds, with its diagram and the number of its request; null where it does not parse or holds no list. */
    const listSent = (event: Event): { list: unknown[]; diagram: unknown; request: number | undefined } | null => {
      try {
        const sent = JSON.parse((event as MessageEvent<string>).data) as { actions?: unknown; diagram?: unknown; request?: unknown }
        return Array.isArray(sent.actions) ? { list: sent.actions, diagram: sent.diagram, request: typeof sent.request === 'number' ? sent.request : undefined } : null
      } catch {
        return null
      }
    }
    /** A list that finds no room aside is dropped whole: every action of it says that an earlier request was in work, and nothing of it is done. */
    const toldDropped = (event: Event): void => {
      const sent = listSent(event)
      if (sent !== null) this.answer(sent.request, { did: sent.list.map(() => BEHIND_EARLIER_SAID) })
    }
    inItsTurn('ui', (event) => {
      const sent = listSent(event)
      if (sent === null) return
      const { list, diagram, request } = sent
      // A list that asks for a window is judged as it arrives: where another action stands beside the open, its event names another diagram than the stage shows, the hand is busy or an earlier list is still in work it is dropped whole, and never taken up later.
      // A change of another that is being fetched is in work too: a list waits behind it.
      const arrivesAt = handNow()
      const elsewhere = namesAnotherDiagram(diagram)
      const earlierInWork = this.listsInWork > 0 || this.reloading !== null
      if (droppedAsItArrives(list, arrivesAt, earlierInWork, elsewhere)) return this.answer(request, { did: list.map(() => notAtOnceSaid(list, arrivesAt, elsewhere)) })
      // So is a list that sets the speed, lets go of a piece of work or raises a layer: while the hand is busy, a window stands or an earlier list is in work it is dropped whole.
      const dropped = droppedAtOnceSaid(list, arrivesAt, earlierInWork)
      if (dropped !== null) return this.answer(request, { did: list.map(() => dropped) })
      const behind = this.handAwaited ? ' (waited behind an earlier request)' : ''
      this.listsInWork++
      /** The tries of a run when the list was carried out; null where it was not. */
      let triedBefore: number | null = null
      // One after another, and after any change that was announced before them: they may be about shapes it adds.
      this.actions = this.actions
        .then(async () => {
          while (this.reloading) await this.reloading
          // The person's hand first: neither the stage's diagram nor the view changes under a drag, a name being typed, a turn of the view or a dialog.
          const hand = await this.handFor(list, request)
          // While the person presents, the stage keeps their diagram: a list for another one is held back whole, and said.
          if (hand.free && (typeof diagram === 'string' || diagram === null) && stageHeldForTalk(diagram, list)) return this.answer(request, { did: list.map(() => HELD_PRESENTING) })
          // Actions sent for a diagram this tab does not have on its stage: go there first, or they mean nothing.
          if (hand.free && (typeof diagram === 'string' || diagram === null) && !(await showDiagram(diagram))) return this.answer(request, { did: list.map(() => 'dropped: that diagram cannot be shown here') })
          // As one request: what the list opened is said once, after its last action (5.6).
          triedBefore = runsTriedInAll()
          if (hand.free) this.between.begins()
          const applied = await applyAndTell(list, hand)
          void this.answerDone(request, applied.map((one) => one.did + behind))
          // A list that asked for no report may have moved the camera all the same: what the tab shows is told when it rests.
          if (request === undefined) void viewMayMove()
        })
        .catch((error: unknown) => {
          console.error('A view action from the server could not be applied', error)
        })
        // Behind a list during which a run was tried, or with which the lists since the last rest have taken long together, the page draws before it takes the next thing of its stream. The answer of the list is on its way and is not held by it.
        .then(() => (triedBefore !== null && this.between.owesRest(runsTriedInAll() !== triedBefore) ? this.between.rest() : undefined))
        .finally(() => {
          this.listsInWork--
          this.between.hearOn()
        })
    }, toldDropped)
    // Live events an agent or a script sent through the server (./live.ts): in their turn on the same chain.
    inItsTurn('live', (event) => {
      this.actions = liveFromServer((event as MessageEvent<string>).data, this.actions, () => this.reloading)
    })
    inItsTurn('change', (event) => {
      const change = JSON.parse((event as MessageEvent<string>).data) as { kind: string; revision: number; by: string }
      if (change.kind === 'deleted') {
        this.detach(`"${this.id}" was deleted from the workspace. It stays open here.`)
        return
      }
      if (change.by === this.name) {
        this.revision = Math.max(this.revision, change.revision)
        return
      }
      // A save that an earlier link of this tab sent (it was still on its way when the tab came back to the
      // diagram) is read from the server like anyone's change, and nobody is named for it: it is the person's own.
      if (change.revision <= this.revision) return
      const own = change.by.startsWith(`${clientId}.`)
      if (!own) this.outside = { by: change.by }
      void this.reload(own ? null : change.by)
    })
    events.addEventListener('extensions', (event) => workspaceNews((event as MessageEvent<string>).data))
    events.addEventListener('agents', (event) => agentsNews((event as MessageEvent<string>).data))
    events.addEventListener('made', (event) => heardMade((event as MessageEvent<string>).data))
    events.addEventListener('update', (event) => updateNewsCame((event as MessageEvent<string>).data))
    events.addEventListener('error', () => {
      agentsNewsLost()
      useRemote.setState({ connected: false })
      // The browser reconnects by itself after a dropped connection, but gives up when it gets an answer that
      // is not a stream (a proxy saying the server is away). Then it is up to us.
      if (events.readyState !== EventSource.CLOSED || this.events !== events) return
      this.events = null
      this.retry = setTimeout(() => {
        this.retry = null
        this.listen()
      }, RETRY_DELAY_MS)
    })
  }

  private schedule(delay: number): void {
    // A save that was under way when the tab let go of the diagram ends here: nothing more is sent for it.
    if (this.stopped) return
    if (this.timer !== null) clearTimeout(this.timer)
    this.timer = setTimeout(() => void this.save(false), delay)
  }

  /**
   * Whether the file is known to hold this drawing, so that nothing of it is left to send. Not while a save is
   * under way, nor after one that ended without the workspace saying what the file holds: the file may hold what
   * that save sent, or another version, or be gone. After a save that the workspace refused, only the very
   * document of the file (Undo brings it back): another one of the same drawing (a name typed back) is asked of
   * the workspace like any edit, and its answer says where the link stands.
   */
  private fileHolds(doc: ArchDocument): boolean {
    if (this.saving || this.unanswered) return false
    return this.turnedDown ? doc === this.synced : sameDrawing(doc, this.synced)
  }

  /**
   * The diagram is leaving the stage for another one (New, Open, an example) with something of the person's
   * that had not been sent yet: it goes to the file now, before the tab lets go. `doc` is the diagram as the
   * stage held it last. Sent once, with as long as its answer takes: there is no stage left to bring a newer
   * version to, so when the file has moved on meanwhile the person is told, and "Reopen previous diagram" still
   * has their work. Once the file holds the diagram as it left the stage, persistence is told
   * (`workspaceHolds`): what it kept of the diagram meanwhile is no work that was never saved.
   *
   * @param putAway the diagram is put away as it leaves, among the recent diagrams: a change that the file does
   *   not take is said to be kept only then
   */
  sendLast(doc: ArchDocument, putAway = true): void {
    // Shapes that were still on their way are sent where they were going.
    const glide = this.glide
    const last = glide ? (settled({ doc, past: [], future: [] }, glide.frame, glide.target, glide.ids, glide.older)?.doc ?? doc) : doc
    if (last.id !== this.synced.id) return
    if (this.fileHolds(last)) {
      workspaceHolds(this.id, doc)
      return
    }
    const body = serializeDocument(flattenToRoot(last), { compact: true })
    const send = async (): Promise<void> => {
      // A save that is under way ends first: its answer carries the revision this one must name.
      while (this.saving) await new Promise((resolve) => setTimeout(resolve, SAVE_POLL_MS))
      if (this.fileHolds(last)) return
      // The page may be on its way out as well (a link followed); see `save`. No save follows this one, so the
      // tab does not stop waiting for it: in a browser with no free connection it leaves when one is free.
      const response = await this.send(body, Object.keys(last.nodes).length < 50, undefined, true)
      if (!response.ok) throw new Error(await errorOf(response))
    }
    send().then(
      () => workspaceHolds(this.id, doc),
      (error: unknown) => {
        console.error(`Saving the last change to "${this.id}" to the workspace failed`, error)
        const kept = putAway ? ' The diagram is kept: File, Reopen previous.' : ''
        notify(`Your last change to "${this.id}" was not saved to the workspace.${kept}`, 'error')
      },
    )
  }

  /**
   * Sends a drawing to the file of this diagram, naming the version that the link stands on, and hands back the
   * answer once all of it has arrived, or fails as `Waited` (`answered`). The last send of a diagram that leaves
   * the stage is `patient`: it has as long as its answer takes.
   */
  private send(body: string, keepalive: boolean, ends?: AbortController, patient = false): Promise<Response> {
    const headers = { 'Content-Type': 'application/json', 'If-Match': `"${this.revision}"`, ...headersSaying({ client: this.name }) }
    return answered((signal) => fetch(address(this.id), { method: 'PUT', headers, body, keepalive, signal }), ends, patient)
  }

  private async save(leaving: boolean): Promise<void> {
    // What is sent is a version of the diagram, never shapes on their way: they land first (the tab may be
    // going away in the middle of a glide, with an edit of the person's still to be sent).
    this.land()
    if (this.timer !== null) clearTimeout(this.timer)
    this.timer = null
    // A newer version is on its way to the stage (it may be waiting for a drag to end): what is there now
    // must not be written over it. It is sent, with that version under it, once it has arrived.
    if (this.saving || this.reloading) {
      this.schedule(SAVE_DELAY_MS)
      return
    }
    const state = useDoc.getState()
    // Mid-drag the diagram changes with every pointer move, and a film has its page under it; wait for the end.
    if (shapeInHand() && !leaving) {
      this.schedule(SAVE_DELAY_MS)
      return
    }
    // What an export lays on the drawing for its own frames is no version of it: while one has the stage, the
    // drawing as it stood when the export took it is what the file is asked about and what is sent. Neither is
    // what a drag only shows before its release (`keptNow`).
    const found = useUI.getState().exporting ? beforeGesture() : null
    const doc = found ? asKept(found) : keptNow().doc
    // Where the file holds that drawing and the stage holds more (what the export laid on it, a drag of the
    // person's that is still held), the stage is asked about again after the usual wait: a move is sent once
    // its drag is over.
    if (doc !== state.doc && !sameDrawing(doc, state.doc) && this.fileHolds(doc)) {
      this.schedule(SAVE_DELAY_MS)
      return
    }
    if (this.fileHolds(doc)) {
      // Nothing is left to send, so nothing is unsaved: an edit that was taken back set the mark on its way.
      // After a save that the file's reader repaired the mark stays until the file's version is on the stage.
      if (!this.turnedDown && this.repairedAt === null) useDoc.getState().markSaved()
      this.turnedDown = false
      this.status('saved')
      return
    }
    // However it came to be on the stage, a different diagram is never written over this one's file.
    if (doc.id !== this.synced.id) {
      this.detach(OTHER_DIAGRAM(this.id))
      return
    }
    this.saving = true
    // After a save that did not go through, a try by the clock says nothing: the words of the state stay as
    // they are until a save is answered or the person changes the drawing.
    if (this.said !== 'error') this.status('saving')
    // A save that goes out as the page leaves is not ended by the page leaving once more.
    const ends = new AbortController()
    this.waits = leaving ? null : ends
    try {
      // Lets a small diagram finish saving while the tab closes; browsers refuse large bodies this way.
      const response = await this.send(serializeDocument(flattenToRoot(doc), { compact: true }), leaving && Object.keys(doc.nodes).length < 50, ends)
      if (response.status === 409) {
        // The file has moved on: what it holds is not known here until its version is on the stage.
        this.unanswered = true
        this.outside = { by: null }
        await this.reload(null, 'This diagram was changed elsewhere while you were editing, so the latest version was loaded. Your last change was not saved.')
        return
      }
      if (response.status === 404) {
        // The file is gone: nothing holds the drawing that the link stood on.
        this.unanswered = true
        this.detach(`"${this.id}" is no longer in the workspace, so this copy is no longer saved there.`)
        return
      }
      if (!response.ok) {
        const said = await errorOf(response)
        throw response.status >= 400 && response.status < 500 ? new SaveRefused(said) : new Error(said)
      }
      const { revision, warnings = [] } = (await response.json()) as { revision: number; warnings?: string[] }
      this.revision = Math.max(this.revision, revision)
      this.synced = doc
      this.unanswered = false
      this.turnedDown = false
      this.failureIsOver()
      if (warnings.length > 0) {
        // The file's reader left something out of what was sent. The person is told what, as at a file's
        // opening, and the stage takes what the file holds as it takes a newer version: their own version is
        // one Undo away, and what they did since is carried over.
        notify(savedRepaired(warnings), 'error')
        this.repairedAt = this.revision
        // The file holds what its reader made of the drawing, not what was sent: what that is, is not known
        // here until its version is on the stage.
        this.unanswered = true
        await this.reload(null)
        return
      }
      if (sameDrawing(useDoc.getState().doc, doc)) {
        useDoc.getState().markSaved()
        this.status('saved')
      } else {
        this.status('unsaved')
        this.schedule(SAVE_DELAY_MS)
      }
    } catch (error) {
      console.error(`Saving "${this.id}" to the workspace failed`, error)
      // A refusal: the file holds what it held. No answer, a failure on the server, or an answer that cannot be
      // read: whether the file took what was sent is not known.
      if (error instanceof SaveRefused) this.turnedDown = true
      else this.unanswered = true
      // Nothing is tried again once the tab has let go; what was not sent is `sendLast`'s to send or to report.
      if (this.stopped) return
      // The page left while this save waited: the diagram goes out once more at once, and that save says what comes of it.
      if (error instanceof Waited && ends.signal.reason === PAGE_LEAVES) return void queueMicrotask(() => void this.save(true))
      const refused = error instanceof SaveRefused ? error.message : null
      this.status('error', refused)
      // A save that the tab stopped waiting for says nothing of the server: it may well run.
      const trying = `${NOT_SAVED} ${NAME.display} keeps trying${error instanceof Waited ? '.' : '; check that the server is still running.'}`
      const says = refused === null ? trying : refusedSays(refused)
      if (this.toldOfFailure.at(-1) !== says) {
        this.toldOfFailure.push(says)
        notify(says, 'error')
      }
      this.schedule(RETRY_DELAY_MS)
    } finally {
      this.saving = false
      this.waits = null
    }
  }

  /**
   * Loads the server's copy onto the stage, replacing edits that were not saved yet.
   * @param by who changed it (for the quiet toast), or null when nobody is to be named
   * @param message said instead of the "Updated by…" toast
   * @param second this look follows one that the tab stopped waiting for: where it gets no answer either, the file is not asked again
   */
  private reload(by: string | null, message?: string, second = false): Promise<void> {
    if (this.reloading) {
      // One more change arrived while fetching: fetch again afterwards.
      this.stale = true
      return this.reloading
    }
    this.reloading = (async () => {
      let matches = true
      let updated = false
      try {
        do {
          this.stale = false
          if (this.timer !== null) clearTimeout(this.timer)
          this.timer = null
          const response = await answered((signal) => fetch(address(this.id), { cache: 'no-store', signal }))
          if (response.status === 404) {
            this.detach(`"${this.id}" is no longer in the workspace. It stays open here.`)
            return
          }
          if (!response.ok) throw new Error(await errorOf(response))
          const { document: received, revision } = (await response.json()) as ServerDiagram
          // Not under a hand that is holding something: the drag, slider or export ends first.
          await gestureOver()
          if (this.stopped) return
          // More arrived while waiting: fetch that instead, so the person's part is carried over once.
          if (this.stale) continue
          if (revision === this.revision && message === undefined && this.repairedAt !== revision) {
            // The stage already stands on this version (it was put there while this was asked for again).
            // Whatever of the person's is still waiting to be sent goes out as it would have. After a look that
            // got no answer the link is asked in any case: it says that the diagram is saved where nothing is left to send.
            if (second || !this.fileHolds(useDoc.getState().doc)) this.schedule(SAVE_DELAY_MS)
            // Nothing of others' is left to show: a later save of this tab's own is not told as theirs.
            this.outside = null
            continue
          }
          // An ended run closes on its last version: before a newer one is shown, or with this one.
          this.closeRun()
          this.revision = revision
          this.repairedAt = null
          matches = this.show(parseDocument(received).doc)
          this.closeRun()
          updated = true
          this.status(matches ? 'saved' : 'unsaved')
        } while (this.stale)
        const now = Date.now()
        // Said only when it is true: work that was carried over onto the newer version was not lost.
        if (message && matches) notify(message, 'error')
        else if (updated && by !== null && now - this.lastToast > TOAST_GAP_MS) {
          this.lastToast = now
          notify(`Updated ${whoChanged(by)}`)
        }
      } catch (error) {
        console.error(`Loading "${this.id}" from the workspace failed`, error)
        this.status('error')
        // A look that the tab stopped waiting for is asked once more a moment later, and not again where that
        // one gets no answer either. No look is under way meanwhile, so a save of the person's goes out.
        if (error instanceof Waited && !second)
          setTimeout(() => {
            if (!this.stopped) void this.reload(by, message, true)
          }, RETRY_DELAY_MS)
      } finally {
        this.reloading = null
      }
    })()
    return this.reloading
  }

  /**
   * Cuts the link to the workspace diagram and says why. The diagram on the stage stays as it is, and is the
   * browser's own from this moment: the browser keeps it as in any tab.
   */
  detach(reason: string): void {
    // A link that has let go already has nothing left to cut: an answer that comes for it late (a save of the
    // diagram the tab left, turned down) says nothing of the link the tab has now.
    if (this.stopped) return
    // Another diagram on the stage is the person's own choice, said plainly; the linked one still there has lost its place in the workspace.
    const chose = useDoc.getState().doc.id !== this.synced.id
    this.stop()
    if (session === this) session = null
    useRemote.setState({ documentId: null, state: 'idle', refused: null, revision: null })
    addressNamesNone()
    const inBrowser = resumePersistence()
    if (chose && leavesQuietly?.(this.synced.id)) return
    notify(inBrowser ? `${reason} ${NOW_IN_BROWSER}` : reason, chose ? 'info' : 'error')
  }

  stop(): void {
    this.stopped = true
    // A glide that is cut short lands: the stage is not left showing an in-between frame.
    this.land()
    if (this.reportTimer !== null) clearTimeout(this.reportTimer)
    this.reportTimer = null
    if (this.timer !== null) clearTimeout(this.timer)
    this.timer = null
    if (this.retry !== null) clearTimeout(this.retry)
    this.retry = null
    this.events?.close()
    this.events = null
    this.between.end()
    agentsNewsLost()
    for (const stop of this.stops.splice(0)) stop()
  }
}

/** The tab's link to a workspace diagram; null while it works on its own (a link that let go is none). */
let session: Session | null = null

/**
 * A turn of this page's chat with the agent is over, however it ended: what it changed on the diagram is one
 * step of Undo, and the next turn's is another (the owner's "undo" takes back the agent's last answer, not the
 * whole conversation's drawing). Changes of another person or of an agent outside the chat stay one step a run.
 */
export function agentTurnEnded(): void {
  session?.endRun()
}

/** True when a Superglass server answers at this page's own address. `again`: a later ask, which asks anew. Never throws, never logs. */
async function serverIsThere(again = false): Promise<boolean> {
  return (await pageHealth(again)).answer === 'there'
}

/** Says where the tab stands after an open that did not link it: at the diagram it is linked to, or at none. */
function standsAsBefore(): void {
  if (session) session.sayAgain()
  else useRemote.setState({ documentId: null, state: 'idle' })
}

/**
 * Lets an open go whose ask no longer stands. The tab says where it stands, where it was this open that said
 * "opening" last; and an address that named the diagram for a page's first open names it no more: a reload
 * comes back to the drawing that the tab shows. A drawing that the tab sent to the workspace as the diagram
 * `place` (`sent`) is the workspace's own all the same (`savedBehindTheStage`).
 */
function letGo(asked: Asked, place: string, sent: ArchDocument | null): null {
  if (hasTheWord(asked)) standsAsBefore()
  if (!session) addressNamesNone()
  if (sent) savedBehindTheStage(place, sent, !asked.repaired?.length)
  return null
}

/**
 * One sentence more behind the failure of an open, where the tab is linked to nothing and the stage holds a
 * drawing exactly as this tab sent it to the workspace: where that drawing is opened from, so that nobody saves
 * it there a second time. Empty anywhere else.
 */
function whereSavedSays(): string {
  const { doc } = useDoc.getState()
  const place = session === null && isHeldByWorkspace(doc) ? placeInWorkspace(doc.id) : null
  return place === null ? '' : ` This drawing is saved in the workspace as “${place}”: its row “workspace” of File, Recent diagrams opens it from there.`
}

/**
 * What the workspace hands out for the diagram `id`, unless `dropped` ends the ask first. Throws an `Error`
 * whose message says why it could not be had.
 */
async function diagramOf(id: string, dropped: AbortSignal): Promise<{ doc: ArchDocument; revision: number }> {
  const response = await fetch(address(id), { cache: 'no-store', signal: dropped })
  if (response.status === 404) {
    // Gone from the workspace: its row leaves File, Recent diagrams.
    forgetWorkspaceDiagram(id)
    throw new Error(`There is no diagram called ${showId(id)} in the workspace.`)
  }
  if (!response.ok) throw new Error(await errorOf(response))
  const { document: received, revision } = (await response.json()) as ServerDiagram
  return { doc: parseDocument(received).doc, revision }
}

/**
 * Links the tab to the workspace diagram `id` and puts it on the stage. The server may take its time to hand the
 * diagram out, and the person works on meanwhile: what the tab is linked to and what the stage holds are asked
 * when the answer has come and their hand is free, never before. An open whose ask no longer stands (`stands`)
 * is let go: the stage, the browser's keeping and the link the tab has are left as they are, and nothing is
 * said, for the person is where they chose to be. It is let go the moment they go on to another drawing,
 * whether or not the answer has come (the tab says where it stands from then on, and whoever waits for the open
 * waits no longer), and when the answer comes where a later open has overtaken it.
 *
 * @param leaving called when the answer has come, the moment before the stage is given to the diagram: whoever
 *   asked for it puts away what the stage holds then
 * @param sent the drawing as this tab sent it to the workspace a moment ago, where the diagram is what it was
 *   saved as: the tab is linked to it where it stands (`Session.goOnFrom`)
 * @returns true once the tab is linked, false where the diagram could not be had (which is said), null where the
 *   answer was let go
 */
async function open(id: string, asked: Asked, keep = false, leaving?: () => void, sent: ArchDocument | null = null): Promise<boolean | null> {
  // The person went on before the workspace was asked (while it was looked for, or a save was on its way): it is not asked.
  if (wentOn(asked)) return letGo(asked, id, sent)
  saidOpening = asked.turn
  useRemote.setState({ documentId: id, state: 'loading', refused: null })
  let loaded: { doc: ArchDocument; revision: number } | null
  try {
    loaded = await unlessWentOn(asked, (dropped) => diagramOf(id, dropped))
  } catch (error) {
    // A tab that is linked to a diagram stays linked to it when the other one cannot be opened.
    if (hasTheWord(asked)) standsAsBefore()
    notify(`${error instanceof Error ? error.message : 'The workspace diagram could not be opened.'}${whereSavedSays()}`, 'error')
    return failed(asked)
  }
  // The answer may find the person in the middle of a change: the stage is not taken from under their hand.
  if (loaded !== null) await handFree()
  if (loaded === null || !stands(asked, sent !== null)) return letGo(asked, id, sent)
  // From here on this diagram lives in its workspace file, and the browser's own keeping steps aside until the
  // tab lets go (`detach`): the autosaved diagram must neither be overwritten by this one nor come back in its place.
  pausePersistence()
  // An edit of the diagram this tab is linked to that still waits goes to its file first, as before New and Open.
  // Whoever asked for this open puts that diagram away as it leaves (`leaving`); with nobody to, nothing is said to be kept.
  session?.sendLast(useDoc.getState().doc, leaving !== undefined)
  leaving?.()
  // From here on File, Recent diagrams lists this diagram, and persistence can have the tab let go of it: a
  // copy the browser kept of it is no edit to send to its file.
  noteWorkspaceDiagram(loaded.doc.id, loaded.doc.name, id, (reason) => session?.detach(reason))
  session?.stop()
  session = new Session(id, loaded.revision, loaded.doc, keep, sent, asked.repaired)
  session.start(loaded.doc)
  return true
}

/**
 * Opens the workspace diagram `id` in a tab that is already running and keeps it in step with its file,
 * exactly as `?doc=<id>` does at startup; the address gets `?doc=<id>`, so a reload comes back to it.
 * When the diagram on the stage is that very document (it was just saved into the workspace), the stage is
 * left as it is: the camera, the selection, the open inner diagram and the undo history stay, and so does what
 * the person did to it since the save was sent, which goes to the file as their next save.
 * Resolves true once the tab is linked (`useRemote.documentId === id`), false when it could not be opened, and
 * null when the person went on before the workspace answered (to another drawing, or to another open) and the
 * answer was let go: that is no failure to tell them of.
 *
 * @param leaving called the moment before the stage is given to the diagram (see `open`)
 * @param saved the ask that the save of a drawing noted before it sent the drawing to the workspace as this
 *   diagram (`askedNow`), with the sentences of the workspace's reader on what it was sent: the drawing of that
 *   ask is what the workspace was sent. Left out, the open is asked for now.
 */
export async function openWorkspaceDiagram(id: string, leaving?: () => void, saved?: Asked): Promise<boolean | null> {
  const asked = saved ?? askedNow()
  if (typeof window === 'undefined' || typeof fetch !== 'function' || !(await serverIsThere(true))) return failed(asked)
  useRemote.setState({ connected: true })
  const linked = await open(id, asked, true, leaving, saved?.drawing)
  if (linked) addressNames(id)
  return linked
}

/**
 * Whether it is worth asking for a server at all. The Superglass server marks the page it serves, and a page that
 * asks for a workspace diagram (`?doc=<id>`) expects one. Anywhere else no request is made: on plain static
 * hosting, or under the dev server when `superglass serve` is not running, a failed request would only litter the
 * console with an error (and trip every check that expects a clean console).
 */
function mayHaveServer(id: string | null): boolean {
  return id !== null || pageIsMarked(document, 'server')
}

/**
 * Looks for the Superglass server once and, when the address has `?doc=<id>`, opens that workspace diagram and
 * keeps it in step with its file. Safe to call anywhere: without a server it does nothing.
 *
 * @param unnamed asked for a diagram where the address names none and a server answers: the one it answers is
 *   opened as one that the address named, and the address names it once the tab is linked to it
 */
export async function connectToWorkspace(unnamed?: () => Promise<string | null>): Promise<void> {
  const named = new URLSearchParams(window.location.search).get('doc')
  if (!mayHaveServer(named)) return
  // Asked as the page begins, on the drawing that its start put on the stage: the look for the server takes time too.
  // A diagram that the address does not name is nobody's ask: it comes only to a drawing that nothing was done to.
  const asked: Asked = { ...askedNow(), ...(named === null && { untouched: useDoc.getState().revision }) }
  if (!(await serverIsThere())) return
  useRemote.setState({ connected: true })
  const id = named ?? (await unnamed?.()) ?? null
  if (!id) return
  const linked = await open(id, asked)
  if (linked && named === null) addressNames(id)
}

/** What the workspace answers when it is asked for a diagram: the diagram, `'gone'` where it has none by that id, null where it gave no answer. */
export type WorkspaceAnswer = ArchDocument | 'gone' | null

async function readDiagram(id: string): Promise<WorkspaceAnswer> {
  const giveUp = new AbortController()
  const timer = setTimeout(() => giveUp.abort(), READ_TIMEOUT_MS)
  try {
    const response = await fetch(address(id), { signal: giveUp.signal, cache: 'no-store' })
    if (response.status === 404) return 'gone'
    if (!response.ok) return null
    return parseDocument(((await response.json()) as ServerDiagram).document).doc
  } catch {
    return null
  } finally {
    clearTimeout(timer)
  }
}

/**
 * Asks the workspace for each of its diagrams `ids` as it has them now, without linking the tab to any: for the
 * diagrams that are open beside the one on the stage as a page begins. The server is looked for once for them
 * all, and not at all where none can be behind the page. Every answer comes within a bound of time, and none
 * throws. `again`: asked later than the start of the page, so the server is looked for anew.
 */
export function readWorkspaceDiagrams(ids: readonly string[], again = false): Promise<WorkspaceAnswer>[] {
  const linkedTo = new URLSearchParams(window.location.search).get('doc')
  const there = ids.length > 0 && mayHaveServer(linkedTo) ? serverIsThere(again) : Promise.resolve(false)
  return ids.map(async (id) => ((await there) ? readDiagram(id) : null))
}

/** Who is handed the news of a diagram that an agent made in the workspace, as this tab's stream brought it. */
let heardMade: (news: string) => void = () => undefined

/** Asks to be handed that news: whoever gives such a diagram a tab among the open diagrams. */
export function tellOfMade(hear: (news: string) => void): void {
  heardMade = hear
}

/** Ends the link to the workspace diagram, if there is one, and forgets what the page knows of its server (for tests). */
export function disconnectFromWorkspace(): void {
  session?.stop()
  session = null
  forgetServer()
  useRemote.setState({ connected: false, documentId: null, state: 'idle', refused: null, revision: null, syncedAt: null })
}
