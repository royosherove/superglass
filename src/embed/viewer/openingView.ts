import type { CameraPose } from '../../model/types'
import { bridge } from '../../scene/bridge'
import { stageView } from '../../scene/stage/viewState'

/**
 * The view that a still drawing opened with, kept while its frame changes size. A drawing that opened with a
 * start view of its own, and that its reader has not moved, shows the same part of itself in a larger or a
 * smaller frame: larger in a larger one. Without this the stage keeps a placed view at its size in pixels, as
 * a window of the app does, and the drawing stands small in a frame that has grown.
 *
 * The opening view is read back from the stage once, before the first thing that could change it: a press, a
 * wheel, a key, or a change of size. From then on the stage is held against the view it was last given. Where
 * it shows another one, its reader has moved it (a wheel, a drag, a pinch, the bar's Fit, zoom, 2D or 3D), and
 * the view is theirs for the life of the frame: the rule of the app stands. A view that the viewer went to for
 * its reader and lays back (`stageWasSent`) is not of their placing. A drawing that opened with the stage's own
 * framing is never followed: the stage frames it anew for every size by itself.
 *
 * Nothing moves before the first picture, nothing is kept in the browser, and nothing is said to the page.
 */

/** The size of a stage, in CSS pixels. */
export interface StageSize {
  width: number
  height: number
}

/** How near two numbers of a view must be, as a share of their size, to be one number: far above what reading a view back loses, far under any move of a reader. */
const LAST_DIGITS = 1e-6

/** How many pictures after a change of size the stage is looked at for its new size. */
const PICTURES_TO_LOOK = 30

/** What a reader does that can move the view, as the frame hears it before the stage does. */
const READER_ACTS = ['pointerdown', 'wheel', 'keydown', 'touchstart', 'gesturestart'] as const

const isReal = ({ width, height }: StageSize): boolean => Number.isFinite(width) && Number.isFinite(height) && width >= 1 && height >= 1

const sameSize = (a: StageSize, b: StageSize): boolean => a.width === b.width && a.height === b.height

/**
 * The opening view for a stage of another size: the same part of the drawing fills the same share of the frame.
 * Where the shape of the frame changes, the smaller of the two ratios rules, so nothing that was seen leaves
 * the frame. A parallel view is zoomed by that ratio. A lens shows the same part on a stage of any height, so
 * it stays where it stood, and backs off along its own line only where the width grew less than the height.
 * A size that no stage has changes nothing.
 */
export function poseForSize(opening: CameraPose, from: StageSize, to: StageSize): CameraPose {
  if (!isReal(from) || !isReal(to)) return opening
  const taller = to.height / from.height
  const larger = Math.min(to.width / from.width, taller)
  if (opening.projection === 'orthographic') return { ...opening, zoom: opening.zoom * larger }
  const back = taller / larger
  if (back === 1) return opening
  const [x, y, z] = opening.target
  const [fromX, fromY, fromZ] = opening.position
  return { ...opening, position: [x + (fromX - x) * back, y + (fromY - y) * back, z + (fromZ - z) * back] }
}

const near = (a: number, b: number, size: number): boolean => Math.abs(a - b) <= LAST_DIGITS * Math.max(size, 1)

/** Whether two poses show one view. The camera of a parallel view stands as far off as the height of its stage says: its zoom is compared, never its distance. */
export function sameView(a: CameraPose, b: CameraPose): boolean {
  if (a.projection !== b.projection) return false
  const lines = [a, b].map(({ position, target }) => position.map((at, axis) => at - target[axis]))
  const [far, alsoFar] = lines.map((line) => Math.hypot(...line))
  const reach = Math.max(far, ...a.target.map(Math.abs))
  if (!a.target.every((at, axis) => near(at, b.target[axis], reach))) return false
  if (!lines[0].every((along, axis) => near(along / far, lines[1][axis] / alsoFar, 1))) return false
  return a.projection === 'orthographic' ? near(a.zoom, b.zoom, a.zoom) : near(far, alsoFar, far)
}

/** The view a stage opened with and the size it had then, and the view it was last given with the size it had then. */
interface Opening {
  pose: CameraPose
  size: StageSize
  shown: CameraPose
  shownAt: StageSize
}

const sizeOf = ({ width, height }: StageSize): StageSize => ({ width, height })

/** The frames whose stage shows a view that the viewer went to for its reader. */
const SENT = new WeakSet<Window>()

/**
 * Says that the stage of a frame shows a view that the viewer itself went to for its reader, or that it does
 * so no more: a saved view on the whole screen, which is laid back when the screen is left (./viewsOfTheBar.tsx).
 * Such a view is not of the reader's placing: a change of size that meets it goes on to the opening view.
 */
export function stageWasSent(frame: Window, sent: boolean): void {
  if (sent) SENT.add(frame)
  else SENT.delete(frame)
}

/**
 * From here on the opening view of the drawing on the still stage follows the size of its frame, whose whole
 * window is the stage. Called once, where the opening view is set; the stage may come later, or never.
 */
export function openingViewFollows(frame: Window): void {
  let opening: Opening | undefined
  /** The view is the reader's, or the stage's own framing: nothing follows the frame any more. */
  let left = false
  let picturesToLook = 0

  /** Reads the opening view from a stage that has drawn it. A stage that frames the drawing by itself has none. */
  const readOpening = (): void => {
    const [stage, camera] = [bridge.store?.getState(), bridge.camera]
    if (opening || left || !stage || !camera || stage.gl.info.render.frame === 0 || !isReal(stage.size) || camera.framingIsAutomatic?.()) return
    const [pose, size] = [camera.getPose(), sizeOf(stage.size)]
    opening = { pose, size, shown: pose, shownAt: size }
  }

  /** Gives the stage its view for the size it has taken, once the camera has that size too. */
  const follow = (): void => {
    const [stage, camera] = [bridge.store?.getState(), bridge.camera]
    if (!opening || !stage || !camera) return
    const size = sizeOf(stage.size)
    if (!isReal(size) || sameSize(size, opening.shownAt) || !sameSize(size, stageView)) return
    void camera.setPose(poseForSize(opening.pose, opening.size, size), { animate: false })
    opening = { ...opening, shown: camera.getPose(), shownAt: size }
    stage.invalidate()
  }

  const look = (): void => {
    follow()
    picturesToLook -= 1
    if (picturesToLook > 0) frame.requestAnimationFrame(look)
  }

  // The first act of a reader: the view is read as it stood before it. Where there is none to read, the view is theirs.
  const readerActs = (): void => {
    for (const act of READER_ACTS) frame.removeEventListener(act, readerActs, true)
    readOpening()
    left ||= !opening
  }
  for (const act of READER_ACTS) frame.addEventListener(act, readerActs, { capture: true, passive: true })

  frame.addEventListener('resize', () => {
    if (left) return
    if (picturesToLook === 0) {
      readOpening()
      // The camera has not heard of the new size yet: it shows what it was last given, what the reader made of it, or a view that the viewer went to for them.
      const now = bridge.camera?.getPose()
      if (!opening || !now) return
      left = !SENT.has(frame) && !sameView(now, opening.shown)
      if (left) return
      frame.requestAnimationFrame(look)
    }
    picturesToLook = PICTURES_TO_LOOK
  })
}
