import { vi } from 'vitest'

/**
 * What stands in for three modules while a unit test registers the commands and runs them: persistence (files
 * and what the browser keeps), export (pictures and downloads) and the stage's interaction (gestures on the
 * canvas). Read by the test files that call `registerAllCommands()`, one line a module:
 *
 *   vi.mock('../../persistence', async () => (await import('./standIns')).persistenceStandIn())
 *
 * A test that needs an answer of its own sets it on the stand-in with `vi.mocked`. This file imports `vi` and
 * nothing else: a factory that loaded the stores would load the app inside the stand-in for one of its modules.
 */

/**
 * Every function the commands ask of `src/persistence`, in a browser that keeps nothing: no diagram was open
 * before this one, none is recent, no copy was set aside and nothing was repaired.
 */
export function persistenceStandIn() {
  return {
    startNewDocument: vi.fn(),
    openFromFile: vi.fn(async () => {}),
    openFromText: vi.fn(),
    saveToFile: vi.fn(),
    saveAs: vi.fn(),
    saveRunToFile: vi.fn(async () => true),
    reopenPrevious: vi.fn(),
    canReopenPrevious: vi.fn(() => false),
    recentDiagrams: vi.fn(() => []),
    openRecent: vi.fn(),
    setAsideKind: vi.fn(() => null),
    downloadSetAside: vi.fn(),
    hasRepairs: vi.fn(() => false),
    downloadRepairs: vi.fn(),
  }
}

/** The two functions the file commands ask of `src/export`: each ends at once and writes no file. */
export function exportStandIn() {
  return { quickExport: vi.fn(async () => {}), copyImageToClipboard: vi.fn(async () => {}) }
}

/** What the commands ask of `src/scene/interaction`: no gesture is under way and nobody clicks the stage. */
export function interactionStandIn() {
  return { cancelActiveGesture: vi.fn(() => false), onStageClick: vi.fn(() => () => {}) }
}
