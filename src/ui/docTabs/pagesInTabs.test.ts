// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MAX_TABS, tabOf } from '../../docTabs/tabs'
import { shutdownPersistence } from '../../persistence'
import { showMade } from '../../persistence/documents'
import { canOpenOther, keepOthers } from '../../persistence/drawioAsShapes'
import { diagram, recordToasts } from '../../persistence/testing/app'
import { useDoc } from '../../store/docStore'
import { closeTab, inNewTab } from './openTabs'
import { useDocTabs } from './store'
import { freshPage, openChanged, tabNames } from './testkit'

vi.mock('../../samples', async () => (await import('../../persistence/testing/app')).fakeSamplesModule())
vi.mock('../../remote/sync', async (original) => ({ ...(await original<typeof import('../../remote/sync')>()), openWorkspaceDiagram: vi.fn(async () => false), sayNothingOf: vi.fn() }))

let toasts: ReturnType<typeof recordToasts>

/** The diagrams of so many pages of one file, and the door's words of how many were opened. */
const pages = (count: number) => Array.from({ length: count }, (_, at) => diagram(`Page ${at + 1}`))
const said = (opened: number) => ({ message: `Opened ${opened}.`, tone: 'info' as const })

/** The switch back to the first page's tab ends a moment after the door has spoken. */
const switched = (): Promise<void> => new Promise((done) => setTimeout(done, 0))

beforeEach(() => {
  freshPage()
  toasts = recordToasts()
})

afterEach(() => {
  shutdownPersistence()
  toasts.stop()
})

describe('the diagrams of the pages of one file', () => {
  it('open each in a tab of its own, in their order, with the first in front, each with changes that are not saved, and one sentence', async () => {
    openChanged('Mine')
    await inNewTab(() => showMade(pages(3), said))
    await switched()
    expect(tabNames()).toEqual(['Mine', 'Page 1*', 'Page 2', 'Page 3'])
    expect(useDoc.getState().dirty).toBe(true)
    expect(toasts.all.map((toast) => toast.message).filter((message) => message.startsWith('Opened'))).toEqual(['Opened 3.'])
  })

  it('take the tab of a blank diagram for the first page and tabs of their own for the others', async () => {
    showMade(pages(2), said)
    await switched()
    expect(tabNames()).toEqual(['Page 1*', 'Page 2'])
  })

  it('open one diagram of one page as before: one tab more, and nothing behind it', async () => {
    openChanged('Mine')
    await inNewTab(() => showMade(pages(1), said))
    await switched()
    expect(tabNames()).toEqual(['Mine', 'Page 1*'])
  })

  it('stop where every tab is taken, and the door is told how many were opened', async () => {
    openChanged('Mine')
    const heard: number[] = []
    await inNewTab(() => showMade(pages(MAX_TABS + 3), (opened) => (heard.push(opened), said(opened))))
    await switched()
    expect(heard).toEqual([MAX_TABS - 1])
    expect(tabNames()).toEqual(['Mine', 'Page 1*', ...Array.from({ length: MAX_TABS - 2 }, (_, at) => `Page ${at + 2}`)])
  })

  it('keep the other reading of a page for as long as a tab holds its diagram: closing the tab lets that one go', async () => {
    openChanged('Mine')
    const docs = pages(2)
    const [first, second] = docs.map(({ id }) => id)
    const others = new Map(docs.map(({ id }) => [id, { reading: 'shapes' as const, doc: diagram('Other'), says: said(1) }]))
    await inNewTab(() => showMade(docs, (opened) => (keepOthers(others, docs.slice(0, opened).map(({ id }) => id)), said(opened))))
    await switched()
    expect([canOpenOther('shapes', [first]), canOpenOther('shapes', [second])]).toEqual([true, true])
    await closeTab(tabOf(useDocTabs.getState().strip, second)!.key)
    expect(tabNames()).toEqual(['Mine', 'Page 1*'])
    expect([canOpenOther('shapes', [first]), canOpenOther('shapes', [second])]).toEqual([true, false])
  })
})
