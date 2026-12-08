import { vi } from 'vitest'
import type { Mock } from 'vitest'

/**
 * A browser's whole screen and its lock on keys, for tests: jsdom has neither. One stand-in for every test that
 * needs a page on the whole screen (./screen.test.ts, ./defs/modes.test.ts, the modes' buttons): what a request
 * is answered with, who has the screen now, and what was asked of the browser.
 */
interface ScreenStandIn {
  /** What the browser answers a request with: it gives the screen, refuses it, or cannot be asked at all. */
  answer: 'give' | 'refuse' | 'throw'
  /** What has the whole screen now. */
  element: Element | null
  /** Called for each request, with what was asked. */
  asked: Mock<(options?: FullscreenOptions) => void>
  /** Called each time the page asks to leave. */
  left: Mock<() => void>
  /** The browser's lock on keys, where it has one (`hasLock`). */
  lock: { lock: Mock<(keys: readonly string[]) => Promise<void>>; unlock: Mock<() => void> }
  /** The browser gives the whole screen to `element`, or takes it away (null), and tells the page, as a browser does. */
  change(element: Element | null): void
  /** Whether this browser has a lock on keys. */
  hasLock(has: boolean): void
  /** As at the start: nothing has the screen, a request is given, there is no lock on keys, nothing was asked. */
  reset(): void
}

/** Puts the stand-in in place of the document's whole screen and returns it. Call `reset()` before each test. */
export function installScreenStandIn(): ScreenStandIn {
  const screen: ScreenStandIn = {
    answer: 'give',
    element: null,
    asked: vi.fn<(options?: FullscreenOptions) => void>(),
    left: vi.fn<() => void>(),
    lock: { lock: vi.fn<(keys: readonly string[]) => Promise<void>>(async () => {}), unlock: vi.fn<() => void>() },
    change(element) {
      screen.element = element
      document.dispatchEvent(new Event('fullscreenchange'))
    },
    hasLock(has) {
      Object.defineProperty(navigator, 'keyboard', { configurable: true, value: has ? screen.lock : undefined })
    },
    reset() {
      vi.clearAllMocks()
      screen.answer = 'give'
      screen.element = null
      screen.hasLock(false)
    },
  }
  Object.defineProperty(document, 'fullscreenElement', { configurable: true, get: () => screen.element })
  Object.defineProperty(document, 'fullscreenEnabled', { configurable: true, get: () => true })
  document.documentElement.requestFullscreen = (options?: FullscreenOptions) => {
    screen.asked(options)
    if (screen.answer === 'throw') throw new TypeError('not now')
    if (screen.answer === 'refuse') return Promise.reject(new TypeError('Fullscreen request denied'))
    screen.change(document.documentElement)
    return Promise.resolve()
  }
  document.exitFullscreen = async () => {
    screen.left()
    screen.change(null)
  }
  return screen
}
