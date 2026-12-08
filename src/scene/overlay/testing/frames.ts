import { vi } from 'vitest'

/** The animation frames a page asked for, which come when a test says. */
export interface TestFrames {
  /** Runs every frame that was asked for and is still wanted. */
  come(): void
  /** How many frames are asked for and have not come. */
  waiting(): number
}

/** Stands in for the window's animation frames: none comes by itself. A test takes it away with `vi.unstubAllGlobals()`. */
export function holdFrames(): TestFrames {
  const asked = new Map<number, FrameRequestCallback>()
  let last = 0
  vi.stubGlobal('requestAnimationFrame', (run: FrameRequestCallback) => {
    asked.set((last += 1), run)
    return last
  })
  vi.stubGlobal('cancelAnimationFrame', (id: number) => void asked.delete(id))
  return {
    come() {
      const due = [...asked.values()]
      asked.clear()
      for (const run of due) run(0)
    },
    waiting: () => asked.size,
  }
}
