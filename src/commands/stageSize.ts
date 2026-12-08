import { bridge } from '../scene/bridge'

/**
 * How large the stage is, for presenting (./slides.ts): a saved view is laid for the stage as large as it is when
 * the camera is asked, and the stage changes size as presenting begins (the interface goes, the whole screen
 * comes) and as it ends. Two waits that never wait for ever, and what tells one size from another.
 */
export type StageSize = { width: number; height: number }

export function sameSize(a: StageSize, b: StageSize): boolean {
  return a.width === b.width && a.height === b.height
}

/** Frames in a row with one size after which the stage counts as at rest; and how many to wait for a first change. */
const STAGE_RESTS = { still: 3, quiet: 12 }
/** The longest the first slide waits for the stage, in milliseconds: it never waits for ever. */
const STAGE_WAIT_MS = 1200

/**
 * Resolves when the stage has the size it presents at: the browser has answered for the whole screen, and the
 * stage has then kept one size for a few frames, after the change the going of the interface brings (or after
 * enough frames with none: the interface was hidden already). At once where no scene is up.
 */
export function stageAtItsSize(screenAnswered: Promise<unknown>): Promise<void> {
  const stage = bridge.store
  if (!stage) return Promise.resolve()
  return new Promise((resolve) => {
    const until = performance.now() + STAGE_WAIT_MS
    let seen: StageSize = stage.getState().size
    let answered = false
    let changed = false
    let still = 0
    let frames = 0
    const noteAnswer = () => {
      answered = true
      still = 0
    }
    void screenAnswered.then(noteAnswer, noteAnswer)
    const look = () => {
      const { size } = stage.getState()
      const same = sameSize(size, seen)
      seen = size
      frames++
      changed ||= !same
      still = same ? still + 1 : 0
      const rests = answered && still >= STAGE_RESTS.still && (changed || frames >= STAGE_RESTS.quiet)
      if (rests || performance.now() >= until) resolve()
      else requestAnimationFrame(look)
    }
    requestAnimationFrame(look)
  })
}

/**
 * Resolves a frame after the stage is as large as `size` again (the rig has measured it by then), or when
 * `STAGE_WAIT_MS` are up: it never waits for ever. At once where no scene is up.
 */
export function stageBackAt(size: StageSize | null): Promise<void> {
  const stage = bridge.store
  if (!stage || !size) return Promise.resolve()
  return new Promise((resolve) => {
    const settle = () => {
      stop()
      clearTimeout(limit)
      requestAnimationFrame(() => resolve())
    }
    const stop = stage.subscribe((now) => {
      if (sameSize(now.size, size)) settle()
    })
    const limit = setTimeout(settle, STAGE_WAIT_MS)
    if (sameSize(stage.getState().size, size)) settle()
  })
}
