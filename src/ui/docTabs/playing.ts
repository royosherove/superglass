import { playhead, useRun } from '../../factory'
import { advancePlayback } from '../../factory/stage'
import type { ID, Seconds } from '../../model/types'
import { advanceFlow, restoreFlow, snapshotFlow, useSim } from '../../sim/simStore'
import type { FlowSnapshot } from '../../sim/simStore'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import type { AnyView } from '../../store/uiStore'

/**
 * What a tab keeps of what PLAYED on its diagram as it left the stage, and how that plays on when the tab comes
 * back. The app has one stage and one playback: another diagram on the stage ends the run that was there, which
 * is right for a diagram that is opened and wrong for a tab that only went behind. So a tab whose run plays as
 * it leaves keeps where the run stood and when, and comes back playing, further by the time it was behind, as if
 * it had been watched.
 *
 * The playbacks end their run the moment they hear of another diagram, which may be before the tabs hear of it.
 * So what plays is noted while it plays, each time its store speaks (`seen`), and a tab that leaves takes the
 * last note of its diagram. The noting starts with the strip of tabs (`notePlaying`): a page without tabs keeps
 * nothing.
 *
 * Nothing is kept of a run that does not play, and nothing while the app presents or makes a picture or a movie:
 * those hold the stage for one diagram and end with it.
 */

/** The time of day in seconds: what a note of what plays is stamped with, and what the time behind is read from. */
const now = (): number => performance.now() / 1000

/**
 * What played as a tab left, as it stood at the moment `seenAt`: Basic's data flow, whole (its work on the lines,
 * its counts, its own clock), or the run of an AI factory view by its playhead, under the view that showed it.
 */
export type Played =
  | { what: 'flow'; seenAt: number; flow: FlowSnapshot }
  | { what: 'run'; seenAt: number; view: AnyView; time: Seconds; beat: number; speed: number }

/** The longest frame that either playback counts whole, in seconds: a longer time is played on in frames of this. */
const FRAME = 0.1

/**
 * The most time behind that is played on, in seconds. A tab that was behind for longer stands where ten minutes
 * of watching would have brought it: 6,000 frames at the most, worked through at once as the tab comes back.
 */
export const LONGEST_BEHIND = 600

/** Plays on by `seconds` of watching, a frame at a time, for as long as it still plays (a run that ends rests there). */
function watchOn(seconds: number, frame: (delta: number) => void, plays: () => boolean): void {
  for (let left = Math.min(seconds, LONGEST_BEHIND); left > 0 && plays(); left -= FRAME) frame(Math.min(left, FRAME))
}

/** Whether the stage is held for presenting or for a picture or a movie: no tab's run is kept or given back then. */
function stageIsHeld(): boolean {
  const { presenting, exporting } = useUI.getState()
  return presenting || exporting
}

/** The last note of what plays, with the diagram it plays on; null once it rests on its own stage. */
let seen: { docId: ID; played: Played } | null = null

/**
 * Notes what plays on the stage as its store speaks (`plays`, and what it is by `played`), and forgets the note
 * of that playback when it rests on its own stage: paused, ended, or held for a picture.
 */
function note(what: Played['what'], plays: boolean, played: () => Played): void {
  const docId = useDoc.getState().doc.id
  if (plays && !stageIsHeld()) seen = { docId, played: played() }
  else if (seen !== null && seen.docId === docId && seen.played.what === what) seen = null
}

/**
 * A note outlives its diagram's leaving only for the tab that takes it in that same turn: the next diagram that
 * leaves is another, and what was noted of an earlier one is of a stage that is long gone.
 */
function forgetEarlier(left: ID): void {
  if (seen !== null && seen.docId !== left) seen = null
}

/** What played on the diagram `docId` as it left the stage, for its tab; null where nothing played. */
export function takePlayed(docId: ID): Played | null {
  return seen !== null && seen.docId === docId ? seen.played : null
}

/** Ends the wait for the run of a tab that came back; null while nothing waits. */
let stopWaiting: (() => void) | null = null

/**
 * Calls `then` once the run of the diagram `docId` stands whole on the stage: at once where it does, otherwise
 * when it has been worked out. A run is asked for as Play asks for one, since a view that shows none by itself
 * has none for a diagram that has just come. The wait ends unanswered when another diagram takes the stage.
 */
function whenRunStands(docId: ID, then: () => void): void {
  const stands = (): boolean => useDoc.getState().doc.id === docId && useRun.getState().status === 'ready'
  if (stands()) return then()
  const stop = useRun.subscribe(() => {
    if (useDoc.getState().doc.id === docId && !stands()) return
    stop()
    stopWaiting = null
    // The store is still telling its listeners of this run: what plays it on waits until it has told them all.
    queueMicrotask(() => {
      if (stands()) then()
    })
  })
  stopWaiting = stop
  useRun.getState().seek(0)
}

/** Basic's data flow, which plays on the stage, further by the time since the moment `since`. */
function flowGoesOn(since: number): void {
  watchOn(now() - since, (delta) => advanceFlow(delta, true), () => useSim.getState().playing)
}

/**
 * The run that plays on the stage, further by the time since the moment `since`, where it plays in time. One that
 * is told in steps stays at its step: how long a step rests is measured by the caption on the stage, which its
 * view sets as each step comes, and nobody set one while nobody saw the stage.
 */
function runGoesOn(since: number): void {
  if (useRun.getState().motion === 'time') watchOn(now() - since, (delta) => advancePlayback(delta, true), () => useRun.getState().playing)
}

/** Basic's data flow as the tab left it, playing, and further by the time behind. */
function flowPlaysOn(played: Played & { what: 'flow' }): void {
  restoreFlow(played.flow)
  useSim.getState().play()
  flowGoesOn(played.seenAt)
}

/** The run at the playhead the tab left it at, at its speed, playing, and further by the time behind (`runGoesOn`). */
function runPlaysOn(played: Played & { what: 'run' }): void {
  const run = useRun.getState()
  run.setSpeed(played.speed)
  if (run.motion === 'beats') run.seekBeat(played.beat)
  else run.seek(played.time)
  run.play()
  runGoesOn(played.seenAt)
}

/**
 * Plays on what a tab kept, on its diagram that has just come back onto the stage. Nothing happens where nothing
 * was kept, while the stage is held, or under another interface or view than the tab left under: what played
 * there does not show here.
 */
export function givePlayed(played: Played | null): void {
  stopWaiting?.()
  stopWaiting = null
  if (played === null || stageIsHeld()) return
  const { appMode, factoryView } = useUI.getState()
  if (played.what === 'flow') {
    if (appMode === 'basic') flowPlaysOn(played)
  } else if (appMode === 'factory' && factoryView === played.view) {
    whenRunStands(useDoc.getState().doc.id, () => runPlaysOn(played))
  }
}

/**
 * A page that nobody sees gets no frames from its browser, and a playback moves by its frames, each counted for a
 * tenth of a second at the most: seen again, its run would stand where it stood when the page was hidden. So a
 * page that is seen again plays on what plays on its stage, by the time since that was last seen to move.
 */
function pageSeenAgain(): void {
  if (document.visibilityState !== 'visible' || seen === null || seen.docId !== useDoc.getState().doc.id) return
  if (seen.played.what === 'flow') flowGoesOn(seen.played.seenAt)
  else runGoesOn(seen.played.seenAt)
}

/**
 * Starts the noting of what plays, for the tabs and for the page that is hidden and seen again.
 *
 * @returns what ends it, and forgets what was noted
 */
export function notePlaying(): () => void {
  const stops = [
    useRun.subscribe(({ playing, beat, speed }) =>
      note('run', playing, () => ({ what: 'run', seenAt: now(), view: useUI.getState().factoryView, time: playhead().time, beat, speed })),
    ),
    useSim.subscribe(({ playing }) => note('flow', playing, () => ({ what: 'flow', seenAt: now(), flow: snapshotFlow() }))),
    useDoc.subscribe((state, previous) => {
      if (state.doc.id !== previous.doc.id) forgetEarlier(previous.doc.id)
    }),
  ]
  document.addEventListener('visibilitychange', pageSeenAgain)
  return () => {
    for (const stop of stops) stop()
    document.removeEventListener('visibilitychange', pageSeenAgain)
    seen = null
  }
}
