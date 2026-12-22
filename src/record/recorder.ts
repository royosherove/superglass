import type { ArchDocument, CameraPose } from '../model/types'
import { bridge } from '../scene/bridge'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { sameLook, samePose, TAKE_GAP_MS, TAKE_MOST_MS } from './take'
import type { At, Take, TakeLook } from './take'

/**
 * The recorder: from the press on Record to Stop it looks once a frame at the stage and notes what changed.
 * The drawing is noted as the document object of the store itself (a move of a shape, a new shape, Undo and a
 * batch of an agent all leave another object there), the camera as its pose, and the way of looking as flat or
 * 3D with the projection. Nothing is copied. Nothing listens before the press or after Stop.
 */

/** The way of looking that the stage has now. */
export function lookNow(): TakeLook {
  const { viewMode, projection } = useUI.getState()
  return { flat: viewMode === '2d', projection }
}

/** Whether a track may take another entry at `ms`: its last one is a whole gap old. */
function due<T>(track: ReadonlyArray<At<T>>, ms: number): boolean {
  return track.length === 0 || ms - track[track.length - 1].ms >= TAKE_GAP_MS
}

export interface Taking {
  /** Notes what changed since the last look. True once the take is as long as a take may be. */
  look: () => boolean
  /** Milliseconds since the press, never more than a take may hold. */
  elapsed: () => number
  /** The take as it stands now. `withDrawing: false` leaves out what the drawing has come to since the last look. */
  end: (withDrawing?: boolean) => Take
}

/** Begins a take of the stage as it stands. `now` is the clock, in milliseconds. */
export function beginTake(now: () => number = () => performance.now()): Taking {
  const began = now()
  const drawing = useDoc.getState().doc
  const pose = bridge.camera?.getPose() ?? null
  const look = lookNow()
  const states: Array<At<ArchDocument>> = []
  const poses: Array<At<CameraPose>> = []
  const looks: Array<At<TakeLook>> = []
  let state = drawing
  let posed = pose
  let looked = look

  const elapsed = (): number => Math.min(now() - began, TAKE_MOST_MS)
  /** `last`: the look at Stop, which is noted however short the time since the entry before it. */
  const note = (ms: number, last: boolean, withDrawing: boolean): void => {
    const doc = useDoc.getState().doc
    if (withDrawing && doc !== state && (last || due(states, ms))) {
      states.push({ ms, is: doc })
      state = doc
    }
    const way = lookNow()
    const turned = !sameLook(way, looked)
    if (turned) {
      looks.push({ ms, is: way })
      looked = way
    }
    // The pose is noted with every change between the flat view and 3D: a replay sets the two together.
    const at = bridge.camera?.getPose() ?? null
    if (at && !(posed && samePose(at, posed)) && (last || turned || due(poses, ms))) {
      poses.push({ ms, is: at })
      posed = at
    }
  }
  return {
    look: () => {
      const ms = elapsed()
      note(ms, false, true)
      return ms >= TAKE_MOST_MS
    },
    elapsed,
    end: (withDrawing = true) => {
      const length = elapsed()
      note(length, true, withDrawing)
      return { drawing, pose, look, states, poses, looks, length, full: length >= TAKE_MOST_MS }
    },
  }
}

export interface Recording {
  /** Stop, as the button says it. Nothing where the take has ended already. */
  stop: () => void
  elapsed: () => number
}

/**
 * Records until `stop` is called, and stops by itself as if it had been: when the take is as long as a take may
 * be, when Record is left, when presenting or an export starts, and when another drawing comes to the stage (of
 * that drawing nothing is taken). `ended` is told the take, once.
 */
export function record(ended: (take: Take) => void): Recording {
  const taking = beginTake()
  const drawingId = useDoc.getState().doc.id
  let frame = 0
  let over = false
  const finish = (withDrawing: boolean): void => {
    if (over) return
    over = true
    cancelAnimationFrame(frame)
    stopWatchingUI()
    stopWatchingDrawing()
    ended(taking.end(withDrawing))
  }
  const step = (): void => {
    if (taking.look()) finish(true)
    else frame = requestAnimationFrame(step)
  }
  const stopWatchingUI = useUI.subscribe((ui) => {
    if (!ui.record || ui.appMode !== 'basic' || ui.presenting || ui.exporting) finish(true)
  })
  const stopWatchingDrawing = useDoc.subscribe((store) => {
    if (store.doc.id !== drawingId) finish(false)
  })
  frame = requestAnimationFrame(step)
  return { stop: () => finish(true), elapsed: taking.elapsed }
}
