import { afterAll, afterEach, beforeAll, beforeEach, vi } from 'vitest'
import { useRun } from '../factory'
import { registerAllCommands } from './defs'
import { resetApp } from './defs/testkit'
import type { FakeCamera } from './defs/testkit'
import { endPresenting } from './present'
import { getCommand, installHotkeys, isEnabled } from './registry'

/*
 * What the tests of presenting stand on (./present.test.ts: the way in and the ways out; ./presentKeys.test.ts:
 * the commands that are heard first): the app's own stores and commands, with the playhead's moves and the
 * browser's whole screen as stand-ins, written once. What a test file mocks it says itself: a mock belongs to
 * the file that declares it.
 */

/** The moves of the playhead, and the two things presenting asks of the run: written down, not made. */
export const playhead = {
  stepForward: vi.fn(),
  stepBack: vi.fn(),
  restart: vi.fn(),
  ensure: vi.fn(),
  holdCamera: vi.fn(),
}
const realPlayhead = Object.fromEntries(Object.keys(playhead).map((name) => [name, useRun.getState()[name as keyof typeof playhead]]))

/**
 * A browser's whole screen: `given` says whether it gives it when asked, `element` is what has it now. Leaving
 * it tells the page, as a browser does.
 */
export const screen = {
  given: true,
  element: null as Element | null,
  asked: vi.fn(),
  left: vi.fn(),
  /** What the browser answers a request with, until a test settles it by hand. */
  pending: [] as Array<{ grant: () => void; refuse: () => void }>,
  manual: false,
}

export function browserLeavesScreen(): void {
  screen.element = null
  document.dispatchEvent(new Event('fullscreenchange'))
}

function installScreen(): void {
  Object.defineProperty(document, 'fullscreenElement', { configurable: true, get: () => screen.element })
  Object.defineProperty(document, 'fullscreenEnabled', { configurable: true, get: () => true })
  document.documentElement.requestFullscreen = (options?: FullscreenOptions) => {
    screen.asked(options)
    return new Promise<void>((resolve, reject) => {
      const grant = () => {
        screen.element = document.documentElement
        document.dispatchEvent(new Event('fullscreenchange'))
        resolve()
      }
      const refuse = () => reject(new TypeError('Fullscreen request denied'))
      if (screen.manual) screen.pending.push({ grant, refuse })
      else if (screen.given) grant()
      else refuse()
    })
  }
  document.exitFullscreen = async () => {
    screen.left()
    browserLeavesScreen()
  }
}

/** Lets the browser's answer to a request arrive. */
export const answered = () => new Promise<void>((resolve) => setTimeout(resolve, 0))

/**
 * The frames the app asked the browser for that have not come yet. jsdom lets a frame come by a clock of its
 * own, a sixtieth of a second after it was asked for, whichever test runs by then. Presenting that ends in Basic
 * owes the stage the view it found, and lays it a frame later where that view is 3D and the stage is flat
 * (`giveViewBack` of ./slides.ts, `goToView`), on the camera that is on the bridge by then: on a busy machine
 * the next test was still running when the frame came, and found the last test's view on its own camera.
 */
const framesToCome = new Set<number>()

/** Keeps count of the frames that are asked for from now on. Returns what gives the page its own two functions back. */
function countFrames(): () => void {
  const { requestAnimationFrame: ask, cancelAnimationFrame: cancel } = window
  window.requestAnimationFrame = (callback) => {
    const frame = ask((time) => {
      framesToCome.delete(frame)
      callback(time)
    })
    framesToCome.add(frame)
    return frame
  }
  window.cancelAnimationFrame = (frame) => {
    framesToCome.delete(frame)
    cancel(frame)
  }
  return () => Object.assign(window, { requestAnimationFrame: ask, cancelAnimationFrame: cancel })
}

/** Resolves when every frame the app asked for has come and what it did in it is done: nothing is on its way. */
async function framesCame(): Promise<void> {
  do {
    await answered()
  } while (framesToCome.size > 0)
}

/** Whether a command can run now, by its id. */
export const enabled = (id: string) => isEnabled(getCommand(id)!)
/** The commands that are heard first while presenting, in the order they are registered. */
export const FIRST = ['factory.present.end', 'run.stepForward.present', 'run.stepBack.present', 'run.restart.present']

/**
 * Sets the stage of every test of the file that calls it: the commands registered and the keys heard, a browser
 * that gives the whole screen, and before each test the app put back with nobody presenting and the playhead's
 * moves written down. `onFresh` is handed the camera of the app as it was put back. A test is over when the
 * frames it asked for have come: what it left on its way arrives on its own camera, not on the next test's.
 */
export function presentingStage(onFresh: (camera: FakeCamera) => void): void {
  let uninstall = () => {}
  beforeAll(() => {
    installScreen()
    registerAllCommands()
    const stopCounting = countFrames()
    const stopHearing = installHotkeys(window)
    uninstall = () => {
      stopHearing()
      stopCounting()
    }
  })
  afterAll(() => uninstall())

  beforeEach(() => {
    vi.clearAllMocks()
    // Whatever the test before left: nobody presents, nothing has the screen.
    endPresenting()
    screen.given = true
    screen.manual = false
    screen.pending = []
    screen.element = null
    onFresh(resetApp())
    useRun.setState(playhead)
  })
  afterEach(async () => {
    endPresenting()
    await framesCame()
    useRun.setState(realPlayhead)
  })
}
