import { chmod, copyFile, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { LONGEST_FOUND_ID } from '../src/api/fields'
import { startServer } from './app'
import type { RunningServer } from './app'
import { answeringPage, PAGE_SHOWS } from './testing/answeringPage'
import { follow } from './testing/follow'
import { logKept } from './testing/logKept'
import { NO_PAGE_FOR_DRAWING, onePageSaid } from './viewReach'

/**
 * Another diagram of the workspace is opened on one page. A list of view actions that ends with `openDrawing`
 * goes to the one page whose view the server holds; the workspace is asked for the diagram by its id before any
 * page is told, and the answer says the view of the diagram that the page then shows (docs/api.md, "The view").
 */

let root: string
let running: RunningServer

const json = { 'Content-Type': 'application/json' }
const post = async (body: unknown, id = 'orders'): Promise<{ status: number; body: any }> => {
  const response = await fetch(`${running.url}/api/diagrams/${id}/ui`, { method: 'POST', headers: json, body: JSON.stringify(body) })
  return { status: response.status, body: await response.json() }
}
const kept = async (id = 'orders'): Promise<{ tabs: number; view: unknown }> => (await (await fetch(`${running.url}/api/diagrams/${id}/ui`)).json()) as { tabs: number; view: unknown }
/** Resolves once the server has seen the pages of the first diagram close, but for `left` of them. */
const closed = async (left = 0): Promise<void> => {
  while ((await kept()).tabs > left) await new Promise((resolve) => setTimeout(resolve, 10))
}
const open = (drawing: unknown) => ({ type: 'openDrawing', drawing })
const SHOW_ALL = { type: 'showAll' }
/** Text made from code points: a row never holds a mark that is not seen. */
const mark = (...points: number[]): string => String.fromCodePoint(...points)

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'view-open-drawing-'))
  const appDir = path.join(root, 'app')
  await mkdir(appDir, { recursive: true })
  await writeFile(path.join(appDir, 'index.html'), '<!doctype html><html><body></body></html>')
  running = await startServer({ dir: path.join(root, 'workspace'), port: 0, appDir, watch: false })
  for (const [name, id, label] of [['Orders', 'orders', 'Orders API'], ['Checkout', 'checkout', 'Till']]) {
    await fetch(`${running.url}/api/diagrams`, { method: 'POST', headers: json, body: JSON.stringify({ name, id, ops: [{ op: 'addShape', id: 's1', concept: 'service', label }] }) })
  }
})

afterAll(async () => {
  await running.close()
  await rm(root, { recursive: true, force: true })
})

describe('a list of view actions that opens another diagram of the workspace', () => {
  it('is refused in one sentence where no page has said what it shows, and is relayed to nobody', async () => {
    const page = await follow(running.url, 'orders', 'browser-open00')
    const refused = await post({ actions: [open('checkout')] })
    expect([refused.status, refused.body.error]).toEqual([409, NO_PAGE_FOR_DRAWING])
    expect(NO_PAGE_FOR_DRAWING).toBe('No page has said what it shows of this diagram, or that page has closed. Another diagram is opened on one page: read the view first, then send the action again.')
    await post({ actions: [SHOW_ALL] })
    let heard = await page.next()
    while (heard.event !== 'ui') heard = await page.next()
    expect(heard.data.actions).toEqual([SHOW_ALL])
    page.close()
    await closed()
  })

  it('reaches the page whose view the server holds and no other', async () => {
    const first = await answeringPage(running.url, 'orders', { client: 'browser-open01' })
    const second = await answeringPage(running.url, 'orders', { client: 'browser-open02' })
    const asking = post({ actions: [SHOW_ALL, open('checkout')], report: true })
    const taken = await second.takes(() => ['done', 'refused: Up to 8 diagrams are open: close one first.'])
    const { status, body } = await asking
    expect(taken.actions).toEqual([SHOW_ALL, open('checkout')])
    expect([status, body.tabs, body.did, body.shows]).toEqual([200, 1, ['done', 'refused: Up to 8 diagrams are open: close one first.'], undefined])
    // The page stayed: what it shows is said of the diagram that was asked, and why the list went to it alone.
    expect(body.sees.endsWith(onePageSaid(2, 'another diagram is opened on one page'))).toBe(true)
    expect(onePageSaid(2, 'another diagram is opened on one page')).toBe(' 2 pages have it open; another diagram is opened on one page, so this list went to this one alone.')
    const both = post({ actions: [SHOW_ALL] })
    expect((await first.takes()).actions).toEqual([SHOW_ALL])
    expect((await second.takes()).actions).toEqual([SHOW_ALL])
    await both
    first.close()
    second.close()
    await closed()
  })

  it('says the view of the diagram that came where the page went there, names it, and keeps that view no longer for the diagram it left', async () => {
    const page = await answeringPage(running.url, 'orders', { client: 'browser-open03', shows: { selection: { shapes: ['s1'], connectors: [] } } })
    const asking = post({ actions: [open('checkout')], report: true })
    await page.takes(() => ['done; the diagram opened in a tab of its own, in front.'])
    const { status, body } = await asking
    expect([status, body.id, body.shows, body.did]).toEqual([200, 'orders', 'checkout', ['done; the diagram opened in a tab of its own, in front.']])
    // The shape that is selected is said by what the diagram that came has written on it.
    expect(body.text).toContain('Till')
    expect(body.text).not.toContain('Orders API')
    expect(body.sees.startsWith('The page now shows the diagram checkout. ')).toBe(true)
    expect((await kept()).view).toBeNull()
    page.close()
    await closed()
  })

  it('answers for the diagram that the request itself names as for any other: the page says that it is on the stage', async () => {
    const page = await answeringPage(running.url, 'orders', { client: 'browser-open04' })
    const asking = post({ actions: [open('orders')], report: true })
    await page.takes(() => ['nothing to do; that diagram is on the stage already.'])
    const { status, body } = await asking
    expect([status, body.did, body.shows]).toEqual([200, ['nothing to do; that diagram is on the stage already.'], undefined])
    expect((await kept()).view).not.toBeNull()
    page.close()
    await closed()
  })

  it('keeps for the diagram that a page left the view that page last said of it, while another page still shows the diagram, and no view once that one has closed too', async () => {
    const stays = await answeringPage(running.url, 'orders', { client: 'browser-open07' })
    const goes = await follow(running.url, 'orders', 'browser-open08')
    const says = (body: Record<string, unknown>): Promise<Response> => fetch(`${running.url}/api/diagrams/orders/ui`, { method: 'PUT', headers: { ...json, 'X-Superglass-Client': 'browser-open08' }, body: JSON.stringify(body) })
    await says({ view: { ...PAGE_SHOWS, zoom: 120 } })
    const asking = post({ actions: [open('checkout')], report: true })
    let heard = await goes.next()
    while (heard.event !== 'ui') heard = await goes.next()
    // The page went: what it says now is the view of the diagram that came.
    await says({ view: { ...PAGE_SHOWS, zoom: 40 }, request: (heard.data as { request: number }).request, did: ['done; the diagram opened in a tab of its own, in front.'] })
    const { body } = await asking
    expect([body.shows, body.view.zoom]).toEqual(['checkout', 40])
    expect(((await kept()).view as { zoom: number }).zoom).toBe(120)
    goes.close()
    await closed(1)
    expect(((await kept()).view as { zoom: number }).zoom).toBe(120)
    stays.close()
    await closed()
    expect((await kept()).view).toBeNull()
  })

  it('refuses a diagram whose file cannot be read under the head of the action, with the status and the sentence that the workspace gives of that file, and tells no page', async () => {
    await writeFile(path.join(root, 'workspace', 'torn.superglass.json'), 'no diagram')
    const asIs = await fetch(`${running.url}/api/diagrams/torn`)
    const said = ((await asIs.json()) as { error: string }).error
    const page = await answeringPage(running.url, 'orders', { client: 'browser-open09' })
    const { status, body } = await post({ actions: [SHOW_ALL, open('torn')] })
    expect([asIs.status, status, body.error]).toEqual([422, 422, `actions[1] (openDrawing): ${said}`])
    const next = post({ actions: [SHOW_ALL] })
    expect((await page.takes()).actions).toEqual([SHOW_ALL])
    await next
    page.close()
    await closed()
  })

  it.skipIf(process.platform === 'win32' || process.getuid?.() === 0)('says in the log of the server, and not in the answer, the whole path of a diagram file that the system keeps shut', async () => {
    const file = path.join(root, 'workspace', 'shut.superglass.json')
    await copyFile(path.join(root, 'workspace', 'orders.superglass.json'), file)
    await chmod(file, 0)
    const page = await answeringPage(running.url, 'orders', { client: 'browser-open10' })
    const lines = logKept()
    const { status, body } = await post({ actions: [open('shut')] })
    vi.restoreAllMocks()
    page.close()
    await closed()
    expect([status, body.error]).toEqual([422, "actions[0] (openDrawing): shut.superglass.json cannot be opened: EACCES: permission denied, open 'shut.superglass.json'"])
    expect(lines).toEqual([`Diagram file: cannot be opened: ${JSON.stringify(`EACCES: permission denied, open '${file}'`)}`])
  })

  it.each([
    ['gone'],
    ['../checkout'],
    ['..'],
    ['/etc/passwd'],
    ['C:\\checkout'],
    ['checkout/../checkout'],
    ['%2e%2e%2fcheckout'],
    ['checkout.superglass.json'],
    ['https://diagrams.example/checkout'],
    [mark(0x202e, 0x63, 0x0a)],
  ])('refuses %j, which the workspace has no diagram by, as it refuses any name of what is not there, says where the ids are, and tells no page', async (drawing) => {
    const page = await answeringPage(running.url, 'orders', { client: 'browser-open05' })
    const { status, body } = await post({ actions: [open(drawing)] })
    expect([status, String(body.error).startsWith('actions[0] (openDrawing): There is no diagram called '), String(body.error).endsWith(' in the workspace. list_diagrams and GET /api/diagrams name the diagrams that it has.')]).toEqual([400, true, true])
    expect([String(body.error).includes('\n'), String(body.error).includes(mark(0x202e))]).toEqual([false, false])
    const next = post({ actions: [SHOW_ALL] })
    expect((await page.takes()).actions).toEqual([SHOW_ALL])
    await next
    page.close()
    await closed()
  })

  it('refuses a form that is none before any page is told: no text, a text over the longest id, a field that it does not have, an action after it', async () => {
    const page = await answeringPage(running.url, 'orders', { client: 'browser-open06' })
    const forms = [[open(7)], [open('')], [open(['checkout'])], [open('x'.repeat(LONGEST_FOUND_ID + 1))], [open('x'.repeat(1_000_000))], [{ ...open('checkout'), evenPresenting: true }], [{ ...open('checkout'), path: 'x' }], [open('checkout'), SHOW_ALL], [open('checkout'), open('orders')]]
    for (const actions of forms) {
      const { status, body } = await post({ actions })
      expect([status, typeof body.error, String(body.error).length < 600], JSON.stringify(actions).slice(0, 80)).toEqual([400, 'string', true])
    }
    const next = post({ actions: [SHOW_ALL] })
    expect((await page.takes()).actions).toEqual([SHOW_ALL])
    await next
    page.close()
    await closed()
  })
})
