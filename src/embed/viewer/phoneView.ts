import { addAfterEffect } from '@react-three/fiber'
import { bridge } from '../../scene/bridge'
import { ISO_AZIMUTH } from '../../scene/stage/constants'
import { stageView } from '../../scene/stage/viewState'
import { handToTheStage } from '../../scene/readersStage'

/**
 * The view of a diagram that is shown for a phone (the option `screen` of a block). The stage frames it close and
 * has no cube (`forAPhone` of ../../scene/readersStage.ts); here it gets the angle that suits its frame. In an
 * upright frame it opens nearly from the front: the sheets are as wide as the frame, and the names of the layers
 * hang under them and not beside them. In a wide frame it opens from the corner, as everywhere else.
 *
 * A phone is turned while the diagram is open. The diagram is then framed anew for the new frame: from the angle
 * that suits it, or from the reader's own angle once they have turned the view.
 */

const DEG = 180 / Math.PI

/** How far round from the front an upright frame looks, in degrees: enough to be seen as a stack in space, and a name of a layer still hangs mostly under its sheet. */
export const FROM_THE_FRONT = 6

/** A frame that is no wider than this many times its height counts as upright: seen from the corner, a stack with its names beside it is about as much wider than tall. */
const UPRIGHT = 1.35

/** The heading that suits a frame of this size, in degrees. */
export const headingFor = ({ width, height }: { width: number; height: number }): number => (width < height * UPRIGHT ? FROM_THE_FRONT : ISO_AZIMUTH * DEG)

/** How many pictures after a change of size the stage is waited for. */
const PICTURES_TO_WAIT = 30

/** A stage that takes longer than this for a picture is too slow for a phone, in milliseconds: a browser that saves power gives thirty pictures a second, and that is no slow stage. */
const TOO_SLOW = 42
/** How many pictures are looked at before the stage is drawn less finely. */
const PICTURES_TO_JUDGE = 24
/** The coarsest that a stage is drawn, in device pixels per pixel: names can still be read. */
const COARSEST = 1.5

/**
 * Draws the stage less finely where the phone does not keep up, step by step, and never finer again: a drawing
 * that moves well matters more on a small screen than the last pixel of it.
 */
function keepUp(frame: Window): void {
  let [last, looked, slow] = [0, 0, 0]
  /** The finest that this phone has shown it can draw. */
  let finest = Infinity
  /** Not from within a picture: the loop of the stage would end on it and leave the emptied canvas. The next picture is drawn at once, so none is seen empty. */
  const drawAt = (ratio: number): void =>
    void frame.setTimeout(() => {
      const stage = bridge.store?.getState()
      stage?.setDpr(ratio)
      stage?.advance(frame.performance.now(), false)
      stage?.invalidate()
    })
  addAfterEffect((now) => {
    const took = now - last
    last = now
    const stage = bridge.store?.getState()
    // A gap is a stage at rest, or a page that was out of sight: only pictures that follow each other count.
    if (!stage || took > 1000 || frame.document.hidden) return
    if (stage.viewport.dpr > finest) return drawAt(finest)
    looked += 1
    if (took > TOO_SLOW) slow += 1
    if (looked < PICTURES_TO_JUDGE) return
    if (slow > looked * 0.6 && stage.viewport.dpr > COARSEST) {
      finest = Math.max(COARSEST, stage.viewport.dpr * 0.7)
      drawAt(finest)
    }
    looked = slow = 0
  })
}

/** The heading of the camera, in degrees. */
function headingNow(): number | undefined {
  const pose = bridge.camera?.getPose()
  return pose && Math.atan2(pose.position[0] - pose.target[0], pose.position[2] - pose.target[2]) * DEG
}

/** Said before the stage is drawn. */
export const showForAPhone = (): void => handToTheStage({ forAPhone: true })

/** From the first picture on: the view that suits the frame, now and whenever the frame changes its size. */
export function suitTheFrame(frame: Window): void {
  /** The heading that was last given: while the camera has it, the angle is not the reader's. */
  let given: number | undefined
  const suit = (): void => {
    const [camera, heading] = [bridge.camera, headingNow()]
    if (!camera || heading === undefined) return
    if (given === undefined || Math.abs(heading - given) < 0.5) {
      const wanted = headingFor({ width: frame.innerWidth, height: frame.innerHeight })
      // The flat view is not turned, and keeps the heading that was given for when it stands up again.
      if (Math.abs(wanted - heading) >= 0.5) camera.orbitBy(wanted - heading, 0, { animate: false })
      given = headingNow()
    }
    camera.fit('all', { animate: false })
    bridge.store?.getState().invalidate()
  }
  // A drawing that opens with a start view of its own keeps it: that view follows the frame by itself (./openingView.ts).
  if (!bridge.camera?.framingIsAutomatic?.()) return
  suit()
  keepUp(frame)
  let toWait = 0
  const wait = (): void => {
    toWait -= 1
    // The size that the camera works with, which it hears of last.
    if (stageView.width === frame.innerWidth && stageView.height === frame.innerHeight) {
      toWait = 0
      suit()
    } else if (toWait > 0) frame.requestAnimationFrame(wait)
  }
  frame.addEventListener('resize', () => {
    if (toWait === 0) frame.requestAnimationFrame(wait)
    toWait = PICTURES_TO_WAIT
  })
}
