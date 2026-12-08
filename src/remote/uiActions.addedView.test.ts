// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { forgetExtensions } from '../extend/client'
import { readTheWorkspace } from '../extend/start'
import { note, recordingTaker, registerNoteKind } from '../extend/testKind'
import { forgetTaking, isTaken, registerTaker } from '../extend/taking'
import { askWorkspace } from '../extend/workspace'
import { useUI } from '../store/uiStore'
import { applyUiAction, readTheShelfBy } from './uiActions'

/**
 * A script takes the tab to a view that was added (docs/design: the plan of "extend", section 4, step 8). The
 * server lets the id through because the view is added and on; the action can be on the tab's stream before the
 * tab has taken the view in, or the workspace's folder was changed with no word to the tab. So the tab reads the
 * workspace's shelf first, and opens the view only when it came.
 *
 * On the mechanism's own test kind, whose taker stands for a view's: what is held here is the order of things.
 */

const ID = 'x-a'
const KEPT = { ...note(ID, 'A', 'one'), by: 'person', made: '2026-11-24T07:10:00Z', changed: '2026-11-24T07:10:00Z', accepted: true, on: true }
const ROW = { id: ID, kind: 'note', name: 'A', about: 'A note for the tests.', by: 'person', made: KEPT.made, changed: KEPT.changed, accepted: true, on: true, canPutBack: false, mark: 'm1' }
const EMPTY = { kinds: [], builtIn: [], extensions: [], takenOut: [] }
const LISTED = { ...EMPTY, extensions: [ROW] }

let asked: string[] = []
let undo: Array<() => void> = []

/** A server's answers, by address; anything else is not there. */
function serve(answers: Record<string, unknown>): void {
  vi.stubGlobal('fetch', async (address: string) => {
    asked.push(address)
    const body = answers[address]
    return { ok: body !== undefined, status: body === undefined ? 404 : 200, json: async () => body ?? { error: 'Not there.' } }
  })
}

/** The page of a server with a shelf: the workspace answered its start, with nothing on it. */
async function onAWorkspace(): Promise<void> {
  serve({ '/api/extensions': EMPTY })
  await askWorkspace('browser-test')
  asked = []
}

const go = (): Promise<boolean> => applyUiAction({ type: 'factory', view: ID })

beforeEach(() => {
  undo = [registerNoteKind(), registerTaker('note', recordingTaker().take)]
  useUI.setState({ appMode: 'factory', factoryView: 'simulate' })
  // As the app's start says it (src/app/boot.ts).
  readTheShelfBy(readTheWorkspace)
})
afterEach(async () => {
  await forgetExtensions()
  forgetTaking()
  for (const back of undo) back()
  vi.unstubAllGlobals()
})

describe('a view action that names a view the tab has not taken in', () => {
  it('reads the workspace\'s shelf first, and opens the view once it is taken in', async () => {
    await onAWorkspace()
    serve({ '/api/extensions': LISTED, [`/api/extensions?whole=${ID}`]: { ...LISTED, whole: { [ID]: KEPT } } })
    expect(await go()).toBe(true)
    expect(asked).toEqual(['/api/extensions', `/api/extensions?whole=${ID}`])
    expect(isTaken(ID)).toBe(true)
    expect(useUI.getState().factoryView).toBe(ID)
  })

  it('asks nothing for a view that is taken in already', async () => {
    await onAWorkspace()
    serve({ '/api/extensions': LISTED, [`/api/extensions?whole=${ID}`]: { ...LISTED, whole: { [ID]: KEPT } } })
    await go()
    useUI.setState({ factoryView: 'simulate' })
    asked = []
    await go()
    expect(asked).toEqual([])
    expect(useUI.getState().factoryView).toBe(ID)
  })

  it('reads the shelf the page\'s one way: what it took in goes when the page\'s next look finds the shelf empty', async () => {
    await onAWorkspace()
    serve({ '/api/extensions': LISTED, [`/api/extensions?whole=${ID}`]: { ...LISTED, whole: { [ID]: KEPT } } })
    await go()
    expect(isTaken(ID)).toBe(true)
    // The folder was emptied with no word to the tab; the window comes forward and the page's start looks again.
    serve({ '/api/extensions': EMPTY })
    expect(await readTheWorkspace()).toBe(true)
    expect(isTaken(ID)).toBe(false)
  })

  it('leaves the person where they are when the view did not come', async () => {
    await onAWorkspace()
    expect(await go()).toBe(true)
    expect(asked).toEqual(['/api/extensions'])
    expect(useUI.getState().factoryView).toBe('simulate')
  })
})
