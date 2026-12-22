import { RECORD_VERBS, refusedBecause } from '../api/view'
import type { UiRecordVerb, ViewState } from '../api/view'
import { discardTake, playTake, startTake, stopTake, takeIsShown, takePlays, takeTime, useTake } from '../record/takeSession'
import type { TakePhase } from '../record/takeSession'
import { useUI } from '../store/uiStore'
import { RECORD_CORNER } from '../ui/record/recordWords'
import { personsTakeInHand, programBeganTake } from './takeBeganBy'

/**
 * Record as a program asks for it (the action `record` of ../api/view.ts): start, stop, play and discard, by
 * the functions that the button at the corner of the stage calls (../ui/record/RecordCorner.tsx) and by no
 * other, so that a take of a program is a take of a hand: it plays only on the drawing it was recorded on, a key
 * or a press of the person ends its replay, and Discard forgets the take alone. What cannot be done is refused in
 * one sentence that says what to send next. Saving is the person's: the answer of a stop says where. Stop is the
 * button of the corner in every phase: it ends the take that is recorded, the replay as a key of the person ends
 * it, and the making of the film as Cancel does. These words reach a replay and a saving: ./hand.ts lets them by.
 * A take that the person began (./takeBeganBy.ts) is theirs to forget: a program stops and plays it, and its
 * discard is refused.
 */

type RecordSaidNow = NonNullable<ViewState['record']>

/** The phase of the take as a page says it. */
const STATE: Record<TakePhase, RecordSaidNow['state']> = { idle: 'ready', recording: 'recording', taken: 'held', playing: 'playing', saving: 'saving' }

/** Milliseconds as the seconds that are said, to the tenth. */
const seconds = (ms: number): number => Math.round(ms / 100) / 10

/** What this page says of its take while the tab Record is on: how it stands and its length, of one being recorded so far. Null while the tab is off. */
export function recordNow(): RecordSaidNow | null {
  if (!useUI.getState().record) return null
  const { phase, take } = useTake.getState()
  return { state: STATE[phase], seconds: seconds(phase === 'recording' ? takeTime() : (take?.length ?? 0)) }
}

/** The length of the take that is held, as a sentence says it. */
const held = (): string => `${seconds(useTake.getState().take?.length ?? 0)} s`

/** How the person forgets a take that they began. */
const THEIRS_TO_FORGET = 'The person discards it with Discard beside Play, after Save if they want its film.'

/** The word that forgets the held take, as a sentence offers it to a program: not offered for a take that the person began. */
const orDiscard = (toForget = ' to forget it'): string => (personsTakeInHand() ? '' : ` or "discard"${toForget}`)

/** What a word that was done answers. */
export const RECORD_SAID = {
  started: 'Recording. Send "stop" to end the take.',
  stopped: (length: number): string => `Stopped: a take of ${length} s is held. Send "play" to show it${orDiscard()}. The person saves it as a film with Save beside Play.`,
  playing: (length: number): string => `Playing the take of ${length} s on the stage. It ends by itself, at a key or a press of the person, or at "stop".`,
  replayStopped: (length: number): string => `Stopped the replay: the take of ${length} s is held. Send "play" to show it again${orDiscard()}.`,
  savingStopped: (length: number): string => `Stopped the saving: nothing was saved. The take of ${length} s is held. Send "play" to show it${orDiscard()}.`,
  savingStops: 'The saving was told to stop and has not ended yet: nothing will be saved. Ask for the view to see how the take stands.',
  discarded: 'Discarded: no take is held. Send "start" to record again.',
} as const

/** What a word that was not done is refused with: each says what to send next. */
export const RECORD_REFUSED = {
  notBasic: 'Record is in the Basic interface alone today. Take the tab to Basic first, then send the command again.',
  presenting: 'The person is presenting. Send the command again after the presentation.',
  saving: 'The take is being saved as a film. Send "stop" to cancel the saving, or send the command again when the film is made.',
  exporting: 'An export is running on that tab. Send the command again when it has ended.',
  recording: 'A take is being recorded. Send "stop" first.',
  wouldThrowAway: (length: string): string =>
    personsTakeInHand()
      ? `A take of ${length} that the person began is held, and a start would throw it away. ${THEIRS_TO_FORGET}`
      : `A take of ${length} is held, and a start would throw it away. Send "discard" first if the person no longer needs it.`,
  personsTake: `The person began this take, so a program does not discard it. ${THEIRS_TO_FORGET}`,
  hidden: 'The interface is hidden on that tab, so the button of Record is not there. Ask the person to show it, then send "start" again.',
  noCorner: 'The button of Record did not come to the page. Send "start" again.',
  notInFront: 'That tab is not in front, so the button of Record was not drawn. Send "start" again when the person has the tab in front.',
  nothingRuns: 'Nothing is being recorded. Send "start" to record.',
  nothingRunsButHeld: (length: string): string => `Nothing is being recorded. A take of ${length} is held: send "play"${orDiscard('')}.`,
  replayRuns: 'The take is playing on the stage. Send "stop" first to end the replay.',
  noTake: 'No take is held. Send "start", then "stop", and then "play".',
  stillRecording: 'The take is still being recorded. Send "stop" first.',
  otherDrawing: (): string => `The take plays on the drawing it was recorded on, and another drawing is on the stage. Bring that drawing back${personsTakeInHand() ? '' : ', or send "discard"'}.`,
  inUse: 'The drawing is in use, so the take does not play now. Send "play" again in a moment.',
  nothingToDiscard: 'No take is held, so there is nothing to discard.',
} as const

/** How long the corner is waited for at the most, in frames and in milliseconds: a tab nobody is looking at draws no frame. */
const CORNER_FRAMES = 300
const CORNER_WAIT_MS = 5000
/** Frames that go by after the corner is in the page before a take begins: its effects have run by then. */
const FRAMES_AFTER_CORNER = 2

/**
 * Resolves true once the corner of Record stands in the page and has settled, false where it has not come in
 * time. The corner ends the take in hand whenever it leaves the page, and a page under development mounts it,
 * takes it out and mounts it again as it first comes: a take that began before that would be forgotten there.
 */
function cornerStands(): Promise<boolean> {
  const there = (): boolean => document.querySelector(`[role="group"][aria-label="${RECORD_CORNER}"]`) !== null
  return new Promise((resolve) => {
    const giveUp = setTimeout(() => resolve(false), CORNER_WAIT_MS)
    const end = (stands: boolean): void => {
      clearTimeout(giveUp)
      resolve(stands)
    }
    const look = (left: number, settled: number): void => {
      if (!there()) {
        if (left <= 0) end(false)
        else requestAnimationFrame(() => look(left - 1, 0))
      } else if (settled >= FRAMES_AFTER_CORNER) end(true)
      else requestAnimationFrame(() => look(left, settled + 1))
    }
    look(CORNER_FRAMES, 0)
  })
}

/** Why the page as it stands does not do a word of record, whatever its take; null where it may. */
function pageRefuses(verb: UiRecordVerb): string | null {
  const ui = useUI.getState()
  if (ui.appMode !== 'basic') return RECORD_REFUSED.notBasic
  if (ui.presenting) return RECORD_REFUSED.presenting
  // A replay and the making of a film show the stage as a capture does: the take's own is no export.
  if (ui.exporting && !takeIsShown()) return RECORD_REFUSED.exporting
  // While the film is made the corner has one button, which cancels.
  if (useTake.getState().phase === 'saving' && verb !== 'stop') return RECORD_REFUSED.saving
  return null
}

/** Why no take begins as the take in hand and the interface stand; null where one may. */
function startRefuses(): string | null {
  const { phase } = useTake.getState()
  if (phase === 'recording') return RECORD_REFUSED.recording
  if (phase === 'playing') return RECORD_REFUSED.replayRuns
  if (phase !== 'idle') return RECORD_REFUSED.wouldThrowAway(held())
  if (!useUI.getState().showUI) return RECORD_REFUSED.hidden
  return null
}

/** Start: the tab Record goes on as a press on it turns it on, and a take begins once its corner stands. */
async function start(cornerComes: () => Promise<boolean>): Promise<string> {
  const refuses = startRefuses()
  if (refuses !== null) return refusedBecause(refuses)
  useUI.getState().setRecord(true)
  const came = await cornerComes()
  // What the person or another word did while the corner was waited for stands, and the answer says it.
  const since = pageRefuses('start') ?? startRefuses()
  if (since !== null) return refusedBecause(since)
  if (!came || !useUI.getState().record) return refusedBecause(document.hidden ? RECORD_REFUSED.notInFront : RECORD_REFUSED.noCorner)
  startTake()
  programBeganTake()
  return useTake.getState().phase === 'recording' ? RECORD_SAID.started : refusedBecause(RECORD_REFUSED.noCorner)
}

/** How long a film that was told to stop is waited for: it lets the stage go at its next picture. */
const SAVING_ENDS_MS = 2000

/** Resolves true once the take is no longer being saved, false where it still is after `SAVING_ENDS_MS`. */
function savingEnds(): Promise<boolean> {
  if (useTake.getState().phase !== 'saving') return Promise.resolve(true)
  return new Promise((resolve) => {
    const end = (ended: boolean): void => {
      clearTimeout(giveUp)
      stopLooking()
      resolve(ended)
    }
    const stopLooking = useTake.subscribe((session) => {
      if (session.phase !== 'saving') end(true)
    })
    const giveUp = setTimeout(() => end(false), SAVING_ENDS_MS)
  })
}

/**
 * Stop, as the button of the corner in each phase: the take that is being recorded ends and is held; its replay
 * ends as a key of the person ends it; the making of its film is cancelled.
 */
async function stop(): Promise<string> {
  const { phase } = useTake.getState()
  if (phase === 'idle') return refusedBecause(RECORD_REFUSED.nothingRuns)
  if (phase === 'taken') return refusedBecause(RECORD_REFUSED.nothingRunsButHeld(held()))
  stopTake()
  const length = seconds(useTake.getState().take?.length ?? 0)
  if (phase === 'recording') return RECORD_SAID.stopped(length)
  if (phase === 'playing') return RECORD_SAID.replayStopped(length)
  return (await savingEnds()) ? RECORD_SAID.savingStopped(length) : RECORD_SAID.savingStops
}

/** Play: the take that is held is shown on the stage, on the drawing it was recorded on. */
function play(): string {
  const { phase, take } = useTake.getState()
  if (phase === 'recording') return refusedBecause(RECORD_REFUSED.stillRecording)
  if (phase === 'playing') return refusedBecause(RECORD_REFUSED.replayRuns)
  if (take === null) return refusedBecause(RECORD_REFUSED.noTake)
  if (!takePlays()) return refusedBecause(RECORD_REFUSED.otherDrawing())
  playTake()
  // A replay that could not begin (a drag or a move between diagrams holds the drawing) is over at once.
  return useTake.getState().phase === 'playing' ? RECORD_SAID.playing(seconds(take.length)) : refusedBecause(RECORD_REFUSED.inUse)
}

/**
 * Discard: the take is forgotten, and nothing else. In the middle of a replay it ends the replay first, as Discard
 * of the corner does. A take that the person began is not a program's to forget.
 */
function discard(): string {
  const { phase } = useTake.getState()
  if (phase === 'recording') return refusedBecause(RECORD_REFUSED.stillRecording)
  if (phase === 'idle') return refusedBecause(RECORD_REFUSED.nothingToDiscard)
  if (personsTakeInHand()) return refusedBecause(RECORD_REFUSED.personsTake)
  discardTake()
  return RECORD_SAID.discarded
}

/**
 * What a `record` action comes to on this page: the sentence of what was done, or the refusal with its
 * sentence. False for a form that is none. `cornerComes`: the wait for the corner of Record after a start.
 */
export async function applyRecord(a: Record<string, unknown>, cornerComes: () => Promise<boolean> = cornerStands): Promise<false | string> {
  const verb = RECORD_VERBS.find((one) => one === a.do)
  if (verb === undefined) return false
  const refuses = pageRefuses(verb)
  if (refuses !== null) return refusedBecause(refuses)
  switch (verb) {
    case 'start':
      return start(cornerComes)
    case 'stop':
      return stop()
    case 'play':
      return play()
    case 'discard':
      return discard()
  }
}
