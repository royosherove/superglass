import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { startServer } from './app'
import type { RunningServer } from './app'
import { answeringPage } from './testing/answeringPage'
import { follow } from './testing/follow'
import { NO_PAGE_FOR_BREAKPOINT, NO_PAGE_FOR_DRAWING, NO_PAGE_FOR_TAB, onePageSaid, onePageWords, OPENS_ON_ONE_PAGE, pagesSaid, TAB_ON_ONE_PAGE } from './viewReach'

/**
 * A list of view actions that opens the diagram inside a shape with the word `tab` goes to the one page whose
 * view the server holds, since a tab stands on the strip of one page. Without the word every page hears the
 * list, as it always did (docs/api.md, "The view").
 */

let root: string
let running: RunningServer

const json = { 'Content-Type': 'application/json' }
const post = async (body: unknown): Promise<{ status: number; body: any }> => {
  const response = await fetch(`${running.url}/api/diagrams/bakery/ui`, { method: 'POST', headers: json, body: JSON.stringify(body) })
  return { status: response.status, body: await response.json() }
}
const tabs = async (): Promise<number> => ((await (await fetch(`${running.url}/api/diagrams/bakery/ui`)).json()) as { tabs: number }).tabs
/** Resolves once the server has seen every page of the diagram close. */
const closed = async (): Promise<void> => {
  while ((await tabs()) > 0) await new Promise((resolve) => setTimeout(resolve, 10))
}
const SHOW_ALL = { type: 'showAll' }
const INSIDE = { type: 'openDiagram', shape: 'oven' }
const INSIDE_IN_TAB = { type: 'openDiagram', shape: 'oven', tab: true }

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'view-tab-word-'))
  const appDir = path.join(root, 'app')
  await mkdir(appDir, { recursive: true })
  await writeFile(path.join(appDir, 'index.html'), '<!doctype html><html><body></body></html>')
  running = await startServer({ dir: path.join(root, 'workspace'), port: 0, appDir, watch: false })
  const ops = [{ op: 'addShape', id: 'oven', concept: 'service', label: 'Oven' }, { op: 'createSubDiagram', shape: 'oven' }]
  const made = await fetch(`${running.url}/api/diagrams`, { method: 'POST', headers: json, body: JSON.stringify({ name: 'Bakery', id: 'bakery', ops }) })
  expect(made.status).toBe(201)
})

afterAll(async () => {
  await running.close()
  await rm(root, { recursive: true, force: true })
})

describe('a list of view actions that asks a tab for the diagram inside a shape', () => {
  it('is refused in a sentence of its own where no page has said what it shows, and is relayed to nobody', async () => {
    const page = await follow(running.url, 'bakery', 'browser-tabword00')
    const refused = await post({ actions: [INSIDE_IN_TAB] })
    expect([refused.status, refused.body.error]).toEqual([409, NO_PAGE_FOR_TAB])
    expect(NO_PAGE_FOR_TAB).toBe('No page has said what it shows of this diagram, or that page has closed. A tab is given on one page: read the view first, then send the action again.')
    await post({ actions: [SHOW_ALL] })
    let heard = await page.next()
    while (heard.event !== 'ui') heard = await page.next()
    expect(heard.data.actions).toEqual([SHOW_ALL])
    page.close()
    await closed()
  })

  it('reaches the page whose view the server holds and no other, and the answer says why', async () => {
    const first = await answeringPage(running.url, 'bakery', { client: 'browser-tabword01' })
    const second = await answeringPage(running.url, 'bakery', { client: 'browser-tabword02' })
    const said = 'done; the diagram inside has a tab of its own now.'
    const asking = post({ actions: [SHOW_ALL, INSIDE_IN_TAB], report: true })
    const taken = await second.takes(() => ['done', said])
    const { status, body } = await asking
    expect(taken.actions).toEqual([SHOW_ALL, INSIDE_IN_TAB])
    expect([status, body.tabs, body.did, body.shows]).toEqual([200, 1, ['done', said], undefined])
    expect(body.sees.endsWith(onePageSaid(2, TAB_ON_ONE_PAGE))).toBe(true)
    expect(onePageSaid(2, TAB_ON_ONE_PAGE)).toBe(' 2 pages have it open; a tab is given on one page, so this list went to this one alone.')
    // The first page heard nothing of it: the next list is the first that it takes up.
    const both = post({ actions: [SHOW_ALL] })
    expect((await first.takes()).actions).toEqual([SHOW_ALL])
    expect((await second.takes()).actions).toEqual([SHOW_ALL])
    await both
    first.close()
    second.close()
    await closed()
  })

  it('goes to every page without the word, with the bytes and the end of the answer that it always had', async () => {
    const first = await answeringPage(running.url, 'bakery', { client: 'browser-tabword03' })
    const second = await answeringPage(running.url, 'bakery', { client: 'browser-tabword04' })
    const asking = post({ actions: [INSIDE], report: true })
    const heard = [await first.takes(), await second.takes()]
    const { status, body } = await asking
    expect(heard.map((page) => JSON.stringify(page.actions))).toEqual(['[{"type":"openDiagram","shape":"oven"}]', '[{"type":"openDiagram","shape":"oven"}]'])
    expect([status, body.tabs, JSON.stringify(body.actions)]).toEqual([200, 2, '[{"type":"openDiagram","shape":"oven"}]'])
    expect(body.sees.endsWith(pagesSaid(2))).toBe(true)
    first.close()
    second.close()
    await closed()
  })

  it('is no reason for a 409 without the word: a list that opens the diagram inside is relayed where no page has reported', async () => {
    const page = await follow(running.url, 'bakery', 'browser-tabword05')
    const { status, body } = await post({ actions: [INSIDE] })
    expect([status, body.tabs]).toEqual([200, 1])
    page.close()
    await closed()
  })
})

describe('the words of a list that goes to one page', () => {
  const BREAKPOINT = { type: 'breakpoint' }

  it('are those of another diagram where one comes, then those of a breakpoint, then those of a tab', () => {
    expect(onePageWords(true, [INSIDE_IN_TAB, BREAKPOINT])).toEqual({ none: NO_PAGE_FOR_DRAWING, why: OPENS_ON_ONE_PAGE })
    expect(onePageWords(false, [INSIDE_IN_TAB, BREAKPOINT])).toEqual({ none: NO_PAGE_FOR_BREAKPOINT, why: undefined })
    expect(onePageWords(false, [SHOW_ALL, INSIDE_IN_TAB])).toEqual({ none: NO_PAGE_FOR_TAB, why: TAB_ON_ONE_PAGE })
  })
})
