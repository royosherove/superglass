// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createDocument } from '../model/defaults'
import { serializeDocument } from '../model/validate'
import { AUTOSAVE_KEY, BACKUP_KEY, BACKUP_UNREAD_KEY } from '../persistence/storage'

/*
 * What a page's start says, through the real `boot()`, in a browser that keeps the simple UI (UI-v2) and whose
 * folder of lines comes late. The page is drawn when the folder has come, so the sentence is shown by the place
 * line or by nothing: it stands at the line's right however long the folder took, also where the store has let
 * go of the message by then, and its reading time begins as the line comes into the page.
 *
 * Every case is a page load of its own: what the browser kept, an address, and a fresh set of the app's modules.
 * The folder is played by the case: after the hold it starts the hearer and says that it has come, as the
 * folder's own file does when it loads.
 */

/** Where this browser keeps the interface a person chose (src/store/shellChoice.ts). */
const SHELL_KEY = 'superglass.shell'
/** How long the folder takes, in milliseconds: at once, inside the life of every message, and past the longest life. */
const HOLDS = [0, 8000, 12000, 30000]

const kept = (change: (doc: { settings: { gridSize: number } }) => void = () => undefined): string => {
  const doc = JSON.parse(serializeDocument(createDocument('Kept sketch')))
  change(doc)
  return JSON.stringify(doc)
}

/** Each sentence that the start can say as it chooses its drawing: what the browser kept or the address asks, the words and their tone. */
const SENTENCES: Array<[what: string, address: string, browser: Record<string, string>, says: RegExp, tone: string]> = [
  ['a kept drawing that is damaged', '/', { [AUTOSAVE_KEY]: '{ this is no drawing' }, /^The diagram kept in this browser is damaged and could not be opened, so it was set aside\./, 'error'],
  ['a kept drawing of a newer version', '/', { [AUTOSAVE_KEY]: '{"format":"superglass","version":9,"nodes":{}}' }, /^The diagram kept in this browser could not be opened, so it was set aside\. This diagram was saved by a newer version/, 'error'],
  ['a kept drawing that was repaired', '/', { [AUTOSAVE_KEY]: kept((doc) => void (doc.settings.gridSize = 0)) }, /^Restored your diagram\. 1 problem was repaired/, 'info'],
  ['a drawing set aside before that opens now', '/', { [BACKUP_KEY]: kept(), [BACKUP_UNREAD_KEY]: '1' }, /^The diagram that could not be opened before opens now\./, 'success'],
  ['an example that the address names and nobody has', '/?sample=nowhere', {}, /^There is no example called "nowhere"\./, 'error'],
]

let stop: (() => void) | null = null

/** A page load in a browser that keeps `shell`: the start has run, and the store's timers are the case's own to move. */
async function started(address: string, shell: 'lean' | 'full', browser: Record<string, string>) {
  window.history.replaceState(null, '', address)
  localStorage.clear()
  sessionStorage.clear()
  localStorage.setItem(SHELL_KEY, shell)
  for (const [key, text] of Object.entries(browser)) localStorage.setItem(key, text)
  vi.resetModules()
  // The folder's own file never loads here: the case plays its arrival.
  const none = () => null
  vi.doMock('../ui/lean', () => ({ TopLine: none, PlaceLine: none, ToolLine: none, FootLine: none, SheetHead: none }))
  const [{ boot }, { useUI }, persistence, remote, ear, hearer, choice] = await Promise.all([
    import('./boot'),
    import('../store/uiStore'),
    import('../persistence'),
    import('../remote/sync'),
    import('../ui/chrome/leanStands'),
    import('../ui/lean/hearer'),
    import('../store/shellChoice'),
  ])
  vi.spyOn(console, 'warn').mockImplementation(() => undefined)
  vi.spyOn(console, 'error').mockImplementation(() => undefined)
  vi.useFakeTimers()
  stop = () => {
    remote.disconnectFromWorkspace()
    persistence.shutdownPersistence()
  }
  boot()
  const said = () => hearer.useSaid.getState().said
  return {
    wait: (hold: number) => vi.advanceTimersByTime(hold),
    /** The folder comes: the hearer starts and the line speaks. Answers the instant. */
    folderComes: (): number => {
      hearer.startHearer()
      ear.folderHasCome()
      return Date.now()
    },
    switchTo: choice.chooseShell,
    held: () => useUI.getState().toasts.map((one) => `${one.tone}: ${one.message}`),
    inTheEar: () => ear.takeHeardEarly().length,
    /** The row that stands at the right of the line; null where nothing stands. */
    right: () => said().rows.find((row) => row.key === said().standing?.key) ?? null,
    rows: () => said().rows.map((row) => `x${row.times}`),
  }
}

afterEach(() => {
  stop?.()
  stop = null
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.doUnmock('../ui/lean')
  localStorage.clear()
  sessionStorage.clear()
  window.history.replaceState(null, '', '/')
})

describe('what the start says, in a browser that keeps the simple UI, however late the folder of its lines comes', () => {
  for (const [what, address, browser, says, tone] of SENTENCES) {
    it(`${what}: the sentence stands at the right of the line when the folder comes at once, after 8, 12 and 30 seconds, said once, its reading time beginning then`, async () => {
      for (const hold of HOLDS) {
        const page = await started(address, 'lean', browser)
        page.wait(hold)
        const heldThen = page.held()
        const came = page.folderComes()
        const right = page.right()
        expect([hold, right?.asSaid ?? null], `after ${hold} ms`).toEqual([hold, expect.stringMatching(says)])
        expect([right?.tone, right?.at, page.rows()], `after ${hold} ms`).toEqual([tone, came, ['x1']])
        // Past the longest life the store has let go of the message: the line has it all the same.
        if (hold === 30000) expect(heldThen).toEqual([])
        stop?.()
        vi.useRealTimers()
      }
    })
  }
})

describe('what the start says, in a browser that keeps the classic UI (a guard)', () => {
  it('stays in the store for the pop-ups and for its own time, and the ear has let go of it: a first switch to the simple UI long after says nothing of it', async () => {
    const [, address, browser, says, tone] = SENTENCES[0]
    const page = await started(address, 'full', browser)
    expect(page.held()).toEqual([expect.stringMatching(new RegExp(`^${tone}: ${says.source.slice(1)}`))])
    expect(page.inTheEar()).toBe(0)
    page.wait(8299)
    expect(page.held()).toHaveLength(1)
    page.wait(1)
    expect(page.held()).toEqual([])
    page.wait(30000)
    page.switchTo('lean')
    page.folderComes()
    expect([page.right(), page.rows()]).toEqual([null, []])
  })
})
