import { vi } from 'vitest'

/**
 * This process's clock in a row's own hand: it stands still at the moment the row takes it and goes on only as
 * far as the row sets it, so that a row which holds a bound of time of the server waits for nothing and is not
 * hurried by a busy machine. `back` gives the process its own clock again.
 */
export function rowClock(): { on: (ms: number) => void; back: () => void } {
  let now = Date.now()
  const held = vi.spyOn(Date, 'now').mockImplementation(() => now)
  return {
    on: (ms) => {
      now += ms
    },
    back: () => held.mockRestore(),
  }
}
