import type { RootState } from '@react-three/fiber'
import { wallClock } from '../stage/sheets/wallClock'
import { layerMotionFrame } from './motion'

/** What the layer motion reads of the stage's loop in a frame. */
type Loop = Pick<RootState, 'clock' | 'frameloop'>

/**
 * The moment of the frame that the stage's loop draws, on the wall's clock. A loop that runs by itself reads its
 * clock once, at the head of a frame, and keeps that reading. A loop that is stepped by hand (a picture and a
 * film: export/capture.ts) reads none and is told a time of its caller's own: there the moment is read here.
 */
export function momentOf({ clock, frameloop }: Loop): number {
  return frameloop === 'never' ? wallClock() : clock.oldTime
}

/**
 * The layer motion's turn in a frame of the stage's loop. The loop tells every callback how long the frame before
 * took by its one reading of the clock, and the camera's move goes on by it (stage/rig/Motion.ts). The courses
 * take that same reading as the moment of the frame: a shape that goes with the view is then the same share of
 * its way on as the camera, however long the callbacks before the sheets' take and wherever the page's thread
 * waits in a frame. Answers whether another frame is wanted.
 */
export function layerMotionFrameOfTheLoop(loop: Loop, delta: number): boolean {
  return layerMotionFrame(momentOf(loop), delta * 1000)
}
