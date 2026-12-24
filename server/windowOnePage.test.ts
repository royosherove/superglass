import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { OPEN_NAMES_NO_OTHER_DIAGRAM, OPEN_STANDS_ALONE } from '../src/api/view'
import { WINDOW_NOT_TYPED } from './agent/presentHold'
import { startServer } from './app'
import type { RunningServer } from './app'
import { answeringPage } from './testing/answeringPage'
import { follow } from './testing/follow'
import { NO_PAGE_FOR_WINDOW, onePageSaid, onePageWords, WINDOW_ON_ONE_PAGE } from './viewReach'

/**
 * A window of the app is opened on one page. A list of view actions that is one `open` goes to the one page
 * whose view the server holds, and is refused in one sentence where the server holds the view of none.
 */

let root: string
let running: RunningServer

const json = { 'Content-Type': 'application/json' }
const post = async (body: unknown): Promise<{ status: number; body: any }> => {
  const response = await fetch(`${running.url}/api/diagrams/bakery/ui`, { method: 'POST', headers: json, body: JSON.stringify(body) })
  return { status: response.status, body: await response.json() }
}
const pagesOpen = async (): Promise<number> => ((await (await fetch(`${running.url}/api/diagrams/bakery/ui`)).json()) as { tabs: number }).tabs
/** Resolves once the server has seen every page of the diagram close. */
const closed = async (): Promise<void> => {
  while ((await pagesOpen()) > 0) await new Promise((resolve) => setTimeout(resolve, 10))
}
const SHORTCUTS = { type: 'open', what: 'shortcuts' }
const SHOW_ALL = { type: 'showAll' }

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'window-one-page-'))
  const appDir = path.join(root, 'app')
  await mkdir(appDir, { recursive: true })
  await writeFile(path.join(appDir, 'index.html'), '<!doctype html><html><body></body></html>')
  running = await startServer({ dir: path.join(root, 'workspace'), port: 0, appDir, watch: false })
  await fetch(`${running.url}/api/diagrams`, { method: 'POST', headers: json, body: JSON.stringify({ name: 'Bakery', id: 'bakery', ops: [{ op: 'addShape', id: 'oven', concept: 'service', label: 'Oven' }] }) })
})

afterAll(async () => {
  await running.close()
  await rm(root, { recursive: true, force: true })
})

describe('a list of view actions that opens a window of the app', () => {
  it('is worded by a branch of its own: the sentence where no page is there, and why the list went to one', () => {
    expect(onePageWords(false, [SHOW_ALL, SHORTCUTS])).toEqual({ none: NO_PAGE_FOR_WINDOW, why: WINDOW_ON_ONE_PAGE })
    expect(onePageWords(false, [{ type: 'breakpoint' }, SHORTCUTS])).toEqual({ none: NO_PAGE_FOR_WINDOW, why: WINDOW_ON_ONE_PAGE })
    expect(NO_PAGE_FOR_WINDOW).toBe('No page has said what it shows of this diagram, or that page has closed. A window of the app is opened on one page: read the view first, then send the action again.')
  })

  it('is refused in one sentence where no page has said what it shows, and is relayed to nobody', async () => {
    const page = await follow(running.url, 'bakery', 'browser-win00')
    const refused = await post({ actions: [SHORTCUTS] })
    expect([refused.status, refused.body.error]).toEqual([409, NO_PAGE_FOR_WINDOW])
    await post({ actions: [SHOW_ALL] })
    let heard = await page.next()
    while (heard.event !== 'ui') heard = await page.next()
    expect(heard.data.actions).toEqual([SHOW_ALL])
    page.close()
    await closed()
  })

  it('reaches the page whose view the server holds and no other of three', async () => {
    const first = await answeringPage(running.url, 'bakery', { client: 'browser-win01' })
    const second = await answeringPage(running.url, 'bakery', { client: 'browser-win02' })
    const third = await answeringPage(running.url, 'bakery', { client: 'browser-win03' })
    const said = 'done; the window “Keyboard shortcuts” is open on the page of the person.'
    const asking = post({ actions: [SHORTCUTS], report: true })
    const taken = await third.takes(() => [said])
    const { status, body } = await asking
    expect(taken.actions).toEqual([SHORTCUTS])
    expect([status, body.tabs, body.did]).toEqual([200, 1, [said]])
    expect(body.sees.endsWith(onePageSaid(3, WINDOW_ON_ONE_PAGE))).toBe(true)
    expect(onePageSaid(3, WINDOW_ON_ONE_PAGE)).toBe(' 3 pages have it open; a window of the app is opened on one page, so this list went to this one alone.')
    // The list that follows holds no window: every page hears it, the two that were passed by first.
    const all = post({ actions: [SHOW_ALL] })
    for (const page of [first, second, third]) expect((await page.takes()).actions).toEqual([SHOW_ALL])
    await all
    for (const page of [first, second, third]) page.close()
    await closed()
  })

  it('refuses a list that names a chat of which no turn runs with the sentence of the hold, and no page is told', async () => {
    const page = await answeringPage(running.url, 'bakery', { client: 'browser-win05' })
    for (const chat of ['c7', 'nobody', '']) {
      const refused = await post({ actions: [SHORTCUTS], chat })
      expect([refused.status, refused.body.error], JSON.stringify(chat)).toEqual([403, WINDOW_NOT_TYPED])
    }
    // Nothing of these reached the page: the next list is the first that it hears.
    const next = post({ actions: [SHOW_ALL], chat: 'c7' })
    expect((await page.takes()).actions).toEqual([SHOW_ALL])
    await next
    page.close()
    await closed()
  })

  it('refuses a list that holds another action beside its open, as every list that is refused, before any page is told', async () => {
    const page = await answeringPage(running.url, 'bakery', { client: 'browser-win06' })
    const settings = { type: 'open', what: 'settings', at: 'packs' }
    const lists: Array<[unknown[], number]> = [
      [[{ type: 'view', fit: 'all' }, SHORTCUTS], 1],
      [[SHORTCUTS, { type: 'toast', message: 'Two loaves left' }], 0],
      [[SHORTCUTS, settings], 0],
    ]
    for (const [actions, index] of lists) {
      const refused = await post({ actions, report: true })
      expect([refused.status, refused.body.error], JSON.stringify(actions)).toEqual([400, `actions[${index}] (open): ${OPEN_STANDS_ALONE}`])
    }
    const withChat = await post({ actions: [SHOW_ALL, settings], chat: 'c7', report: true })
    expect([withChat.status, withChat.body.error]).toEqual([400, `actions[1] (open): ${OPEN_STANDS_ALONE}`])
    // Nothing of these reached the page: the next list is the first that it hears.
    const next = post({ actions: [SHOW_ALL] })
    expect((await page.takes()).actions).toEqual([SHOW_ALL])
    await next
    page.close()
    await closed()
  })

  it('refuses an open that names another diagram than the page shows, in a sentence of its own, before any page is told', async () => {
    const cellar = async (method: string, rest: string, body?: unknown): Promise<{ status: number; body: any }> => {
      const response = await fetch(`${running.url}/api/diagrams${rest}`, { method, headers: json, body: body === undefined ? undefined : JSON.stringify(body) })
      return { status: response.status, body: await response.json() }
    }
    await cellar('POST', '', { name: 'Cellar', id: 'cellar', ops: [{ op: 'addShape', id: 'vat', concept: 'service', label: 'Vat' }, { op: 'createSubDiagram', shape: 'vat', name: 'In the vat' }] })
    const inner: string = (await cellar('GET', '/cellar')).body.document.nodes.vat.explodesTo
    const page = await answeringPage(running.url, 'cellar', { client: 'browser-win07' })
    const refused = await cellar('POST', '/cellar/ui', { actions: [SHORTCUTS], diagram: inner, report: true })
    expect([refused.status, refused.body.error]).toEqual([400, OPEN_NAMES_NO_OTHER_DIAGRAM])
    expect(OPEN_NAMES_NO_OTHER_DIAGRAM).toBe('A window of the app opens over the diagram that the page shows, at once or not at all: name no other diagram beside "open".')
    expect(OPEN_NAMES_NO_OTHER_DIAGRAM.length).toBeLessThan(200)
    // The diagram that the page shows, and no diagram named, are taken; a list with no open still names another diagram.
    for (const body of [{ actions: [SHORTCUTS], diagram: 'root' }, { actions: [SHORTCUTS] }, { actions: [SHOW_ALL], diagram: inner }]) {
      const asking = cellar('POST', '/cellar/ui', body)
      expect((await page.takes()).actions, JSON.stringify(body)).toEqual(body.actions)
      expect((await asking).status, JSON.stringify(body)).toBe(200)
    }
    page.close()
    while ((await cellar('GET', '/cellar/ui')).body.tabs > 0) await new Promise((resolve) => setTimeout(resolve, 10))
  })

  it('refuses a word outside the list before any page is told', async () => {
    const page = await answeringPage(running.url, 'bakery', { client: 'browser-win04' })
    const refused = await post({ actions: [{ type: 'open', what: 'file.export' }] })
    expect(refused.status).toBe(400)
    expect(refused.body.error).toContain('"what" must be one of "shortcuts", "tutorials", "settings", "roadmap", "factoryFolders", "explanationPicture", not "file.export".')
    const next = post({ actions: [SHOW_ALL] })
    expect((await page.takes()).actions).toEqual([SHOW_ALL])
    await next
    page.close()
    await closed()
  })
})
