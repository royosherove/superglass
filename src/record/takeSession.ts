import { create } from 'zustand'
import { filmWasEnded, saveTakeFilm } from '../export/recording'
import type { TakeFilmChoice } from '../export/recording'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { NOT_KEPT, SAVING_STOPPED } from '../ui/record/recordWords'
import { RECORDINGS_FOLDER } from './keptTakeBounds'
import { onItsDrawing, play } from './player'
import type { Replay } from './player'
import { record } from './recorder'
import type { Recording } from './recorder'
import type { Take } from './take'
import { askForget, askKeep, askKeptList, folderAnswers, headOf, MOST_LISTED, takeWrittenAside } from './takesKept'
import type { KeptWhy } from './takesKept'

/**
 * The take in hand while the tab Record is on: none yet, being recorded, taken, being played, or being saved as
 * a film. One take at the most. When its recording ends, the server of the app keeps a copy of it in the folder
 * of recordings of the workspace, where one answers: a take is sent nowhere before the folder has answered this
 * page. Discard ends the take and forgets that copy; Close, leaving the tab and a reload end the take in hand,
 * and the copy stays kept. A kept take comes into the hand again from the list of the kept ones.
 *
 * A take that is being played is looked at: it runs, or it stands at a moment (`stands`), and a pull shows
 * another moment of it. The phase is `playing` for as long as it is looked at, running or standing.
 */

export type TakePhase = 'idle' | 'recording' | 'taken' | 'playing' | 'saving'

interface TakeSession {
  phase: TakePhase
  /** The take is being played and stands at a moment: it is paused. */
  stands: boolean
  /** The take, from Stop until it leaves the hand. */
  take: Take | null
  /** The name that the server gave the kept copy of the take; null while none is kept. */
  kept: string | null
  /** The take came from the list of the kept ones: the list forgets it, and nothing discards it. */
  listed: boolean
}

const NO_TAKE: TakeSession = { phase: 'idle', stands: false, take: null, kept: null, listed: false }

export const useTake = create<TakeSession>(() => NO_TAKE)

let recording: Recording | null = null
let replay: Replay | null = null
/** Stops the film that is being made; null while none is. */
let saving: AbortController | null = null
/** Stops the watch for the tab being left; null while no take is in hand. */
let stopWatchingTab: (() => void) | null = null
/** The takes that were discarded: one whose keeping is on its way is forgotten the moment the server has named it. */
const discarded = new WeakSet<Take>()

/**
 * True where forgetting recordings makes no room in a full folder: it lists no take, or it holds more names
 * than are looked at while it lists fewer takes than it keeps. What fills it is not the app's to forget.
 */
async function othersFillIt(): Promise<boolean> {
  const listed = await askKeptList()
  return listed !== null && 'takes' in listed && (listed.takes.length === 0 || (listed.more && listed.takes.length < MOST_LISTED))
}

/** The name of the kept copy of a take whose keep brought no answer: the take that the list says was made at that time; null where it lists none. */
async function keptUnanswered(made: number): Promise<string | null> {
  const listed = await askKeptList()
  return (listed !== null && 'takes' in listed && listed.takes.find((one) => one.made === made)?.take) || null
}

/** What is said where a folder answered and the take was not kept; null where no folder answers. */
async function notKeptSaid(why: KeptWhy): Promise<string | null> {
  if (why === 'no-folder') return null
  if (why === 'full') return (await othersFillIt()) ? NOT_KEPT.fullOfOthers(RECORDINGS_FOLDER) : NOT_KEPT.full
  if (why === 'too-large') return NOT_KEPT.tooLarge
  if (why === 'cannot-keep') return NOT_KEPT.cannotWrite(RECORDINGS_FOLDER)
  return NOT_KEPT.other
}

/**
 * The take as the server names its kept copy; or the sentence why none is kept, null where nothing is to be
 * said. The name that goes with it is of the drawing as the take left it. Nothing of the take is sent, and
 * nothing is said, where no folder has answered this page, or once the take is discarded. Where the keep brings
 * no answer, the list says whether the folder kept the take.
 */
async function sentToBeKept(take: Take): Promise<{ take: string } | { said: string | null }> {
  const made = Date.now()
  const { name } = take.states.at(-1)?.is ?? take.drawing
  // The corner turns to Play before the take is written.
  await new Promise((turned) => setTimeout(turned, 0))
  if (discarded.has(take) || !(await folderAnswers())) return { said: null }
  const bytes = await takeWrittenAside({ take, made })
  if ('why' in bytes) return { said: bytes.why || NOT_KEPT.other }
  if (discarded.has(take)) return { said: null }
  const answer = await askKeep(bytes, headOf(name, made, take.length))
  if (answer !== null && 'take' in answer) return answer
  if (answer !== null && answer.status !== 0) return { said: await notKeptSaid(answer.why) }
  const kept = await keptUnanswered(made)
  return kept === null ? { said: NOT_KEPT.other } : { take: kept }
}

/**
 * The recording has ended: the take is kept, with nothing to press. A take of no length is not kept. Nothing
 * is said where it was kept, and nothing where no folder answers; one sentence where a folder answered and the
 * take was not kept, also where its answer did not come. It holds nothing back: the take is played, saved, closed and discarded meanwhile. A take
 * that was discarded meanwhile is forgotten the moment the server has named it.
 */
async function keepAtStop(take: Take): Promise<void> {
  if (take.length <= 0) return
  const answer = await sentToBeKept(take)
  if ('take' in answer) {
    if (discarded.has(take)) void askForget(answer.take)
    else if (useTake.getState().take === take) useTake.setState({ kept: answer.take })
  } else if (answer.said !== null && !discarded.has(take)) {
    useUI.getState().toast(answer.said)
  }
}

/** The take in hand leaves it when the tab Record goes off. */
function watchTab(): void {
  stopWatchingTab = useUI.subscribe((ui) => {
    if (!ui.record) closeTake()
  })
}

/** Record: a take begins. Nothing where one is in hand. */
export function startTake(): void {
  if (useTake.getState().phase !== 'idle') return
  watchTab()
  useTake.setState({ phase: 'recording', take: null })
  recording = record((take) => {
    recording = null
    useTake.setState({ phase: 'taken', take })
    void keepAtStop(take)
  })
}

/** What holds the hand against a take from the list: a take that is recorded, played or saved, or one at rest that is not kept. */
export type HandHeld = 'recording' | 'playing' | 'saving' | 'not-kept'

/** What holds the hand of `session`; null where a take from the list can come into it: it is empty, or holds a kept take at rest. */
export function heldBy({ phase, kept }: TakeSession): HandHeld | null {
  if (phase === 'idle') return null
  if (phase === 'taken') return kept === null ? 'not-kept' : null
  return phase
}

/**
 * A kept take that the list read comes into the hand, as after Stop, with the name of its kept copy. The kept
 * take that was in hand leaves it first and stays kept: the hand is empty between the two, so the new take is
 * of whoever pressed in the list. False, and nothing is touched, where something holds the hand: nothing that
 * is not kept is thrown away for a take from the list.
 */
export function takeFromList(take: Take, kept: string): boolean {
  if (heldBy(useTake.getState()) !== null) return false
  closeTake()
  watchTab()
  useTake.setState({ phase: 'taken', take, kept, listed: true })
  return true
}

/** Stop: the take ends, or its replay does, or the making of its film. */
export function stopTake(): void {
  recording?.stop()
  replay?.end()
  saving?.abort()
}

/** The stage shows the take and not the drawing: the take plays, or its film is made. */
export function takeIsShown(): boolean {
  const { phase } = useTake.getState()
  return phase === 'playing' || phase === 'saving'
}

/**
 * Whether the take can be played or saved now: on the drawing that it was taken on. Its states are that drawing's
 * own, and they go on the stage on a loan of it.
 */
export function takePlays(): boolean {
  const { phase, take } = useTake.getState()
  return phase === 'taken' && take !== null && onItsDrawing(take)
}

/** Play: the take is shown on the stage from its press. `spares` says of a key or a press that it is of the take's own buttons. */
export function playTake(spares?: (event: Event) => boolean): void {
  const { take } = useTake.getState()
  if (!take || !takePlays()) return
  useTake.setState({ phase: 'playing' })
  const playing = play(take, {
    spares,
    stood: (stands) => useTake.setState({ stands }),
    ended: () => {
      replay = null
      if (useTake.getState().phase === 'playing') useTake.setState({ phase: 'taken', stands: false })
    },
  })
  // A replay that ended before it was handed over (a take of no length), or that could not begin, is over.
  if (useTake.getState().phase === 'playing') {
    if (playing) replay = playing
    else useTake.setState({ phase: 'taken' })
  }
}

/** Pause, and Play of a take that stands: the take that is looked at stands at its moment, or runs on from it. Nothing while none is played. */
export function pauseOrPlayTake(): void {
  if (replay?.stands()) replay.goOn()
  else replay?.stand()
}

/**
 * A pull of the take that is looked at: the stage shows the moment `ms` after its press, and the take stands or
 * runs on from there as before. Between `pullTakeBegins` and `pullTakeEnds` a hand pulls: the take stands under
 * it, and `stands` does not turn for that.
 */
export function pullTake(ms: number): void {
  replay?.pull(ms)
}

export function pullTakeBegins(): void {
  replay?.pullBegins()
}

export function pullTakeEnds(): void {
  replay?.pullEnds()
}

/** What became of a saving: the file was handed to the browser, the film was ended before its end, nothing began, or why the film could not be made. */
export type TakeSaved = 'saved' | 'stopped' | 'not begun' | { failed: string }

/**
 * The take is made into a film of the kind and size chosen, which the browser downloads under the name of the
 * drawing. The film is made on the stage as a replay is shown, and from the press on what ends a replay ends it:
 * Stop, a key, a press anywhere on the page. `progress` is told how far the film is, from 0 to 1. The app says
 * that nothing was saved where the film was ended and the take is still in hand; why a film could not be made is
 * answered, for whoever asked to say where it was asked. Nothing begins on another drawing than the take's, or
 * while the take is played or saved already.
 */
export async function saveTake(choice: TakeFilmChoice, progress?: (fraction: number) => void): Promise<TakeSaved> {
  const { take } = useTake.getState()
  if (!take || !takePlays()) return 'not begun'
  const stop = new AbortController()
  saving = stop
  useTake.setState({ phase: 'saving' })
  try {
    await saveTakeFilm(take, useDoc.getState().doc.name, { ...choice, signal: stop.signal, progress })
    return 'saved'
  } catch (error) {
    if (!filmWasEnded(error)) return { failed: error instanceof Error ? error.message : String(error) }
    if (useTake.getState().take === take) useUI.getState().toast(SAVING_STOPPED)
    return 'stopped'
  } finally {
    if (saving === stop) saving = null
    if (useTake.getState().take === take && useTake.getState().phase === 'saving') useTake.setState({ phase: 'taken' })
  }
}

/**
 * Close, and the tab or the corner leaving the page: the take leaves the hand, whatever was being done with it.
 * Its kept copy stays in the folder. The drawing stays as the person has it.
 */
export function closeTake(): void {
  stopTake()
  stopWatchingTab?.()
  stopWatchingTab = null
  useTake.setState(NO_TAKE)
}

/** Discard: the take is gone, and its kept copy with it. */
export function discardTake(): void {
  stopTake()
  const { take, kept } = useTake.getState()
  if (take) discarded.add(take)
  if (kept !== null) void askForget(kept)
  closeTake()
}

/** Milliseconds to say beside the button: of the take that is being recorded, of the moment that the replay is at, or the length of the take. */
export function takeTime(): number {
  return recording?.elapsed() ?? replay?.elapsed() ?? useTake.getState().take?.length ?? 0
}
