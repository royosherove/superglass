import { bridge } from '../../scene/bridge'

/**
 * How long a stage that is still starting is waited for. The app's start asks before the stage is there, and a
 * page that is still loading its scene may take a good while.
 */
const STAGE_WAIT_MS = 30_000
/** Frames a stage is left alone after it appears: it frames the drawing by itself first. */
const SETTLE_FRAMES = 3

/**
 * The one wait for a stage that has framed its drawing: once the stage is there it is left the frames it takes to
 * frame the drawing by itself, and then `show` is given what `wanted` answers, so that what is shown is what stays.
 *
 * `wanted` is asked again at every frame, and ends the wait with nothing done by answering nothing: another
 * drawing has come onto the stage, the view to show is gone, the person has chosen the other view mode
 * meanwhile. A stage that does not come is given up after half a minute.
 */
export function whenFramed<T>(wanted: () => T | undefined, show: (wanted: T) => void): void {
  if (typeof requestAnimationFrame !== 'function') return
  const started = Date.now()
  let settled = 0
  const wait = (): void => {
    const now = wanted()
    if (now === undefined) return
    if (!bridge.camera) {
      if (Date.now() - started < STAGE_WAIT_MS) requestAnimationFrame(wait)
      return
    }
    if (settled++ < SETTLE_FRAMES) {
      requestAnimationFrame(wait)
      return
    }
    show(now)
  }
  requestAnimationFrame(wait)
}
