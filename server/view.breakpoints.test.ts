import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { MAX_UI_ACTIONS } from '../src/api/view'
import { startServer } from './app'
import type { RunningServer } from './app'
import { answeringPage } from './testing/answeringPage'
import { follow } from './testing/follow'
import { NO_PAGE_FOR_BREAKPOINT, onePageSaid } from './viewReach'

/**
 * A breakpoint is kept by the page. A list of view actions that holds a `breakpoint` action goes to the one page
 * whose view the server holds, and to no other; every other list goes to every page (docs/api.md, "The view").
 */

let root: string
let running: RunningServer

const post = async (body: unknown): Promise<{ status: number; body: any }> => {
  const response = await fetch(`${running.url}/api/diagrams/marks/ui`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  return { status: response.status, body: await response.json() }
}
const tabs = async (): Promise<number> => ((await (await fetch(`${running.url}/api/diagrams/marks/ui`)).json()) as { tabs: number }).tabs
/** Resolves once the server has seen its pages close, but for `left` of them. */
const closed = async (left = 0): Promise<void> => {
  while ((await tabs()) > left) await new Promise((resolve) => setTimeout(resolve, 10))
}
const SET = { type: 'breakpoint', do: 'set', shape: 'Orders' }
const SHOW_ALL = { type: 'showAll' }

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'view-breakpoints-'))
  const appDir = path.join(root, 'app')
  await mkdir(appDir, { recursive: true })
  await writeFile(path.join(appDir, 'index.html'), '<!doctype html><html><body></body></html>')
  running = await startServer({ dir: path.join(root, 'workspace'), port: 0, appDir, watch: false })
  await fetch(`${running.url}/api/diagrams`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'Marks', id: 'marks', ops: [{ op: 'addShape', id: 'orders', concept: 'service', label: 'Orders' }, { op: 'addShape', id: 'db', concept: 'database', label: 'Orders DB' }] }),
  })
})

afterAll(async () => {
  await running.close()
  await rm(root, { recursive: true, force: true })
})

describe('a list of view actions that holds a breakpoint action', () => {
  it('is refused in one sentence where no page has said what it shows, and is relayed to nobody', async () => {
    const page = await follow(running.url, 'marks', 'browser-marks00')
    const refused = await post({ actions: [SET] })
    expect([refused.status, refused.body.error]).toEqual([409, NO_PAGE_FOR_BREAKPOINT])
    await post({ actions: [SHOW_ALL] })
    let heard = await page.next()
    while (heard.event !== 'ui') heard = await page.next()
    expect(heard.data.actions).toEqual([SHOW_ALL])
    page.close()
    await closed()
  })

  it('reaches the page whose view the server holds and no other, and the answer is that page’s; any other list reaches both', async () => {
    const first = await answeringPage(running.url, 'marks', { client: 'browser-marks01' })
    const second = await answeringPage(running.url, 'marks', { client: 'browser-marks02' })
    const asking = post({ actions: [SET], report: true })
    const taken = await second.takes(() => ['done'])
    const { status, body } = await asking
    expect(taken.actions).toEqual([{ type: 'breakpoint', do: 'set', shape: 'orders' }])
    expect([status, body.tabs, body.did]).toEqual([200, 1, ['done']])
    expect(body.sees.endsWith(onePageSaid(2))).toBe(true)
    expect(onePageSaid(2)).toBe(' 2 pages have it open; a breakpoint is kept by each page, so this list went to this one alone.')
    expect(onePageSaid(1)).toBe('')
    const both = post({ actions: [SHOW_ALL] })
    // The first thing that the other page hears is the list for every page: the breakpoint never came to it.
    expect((await first.takes()).actions).toEqual([SHOW_ALL])
    expect((await second.takes()).actions).toEqual([SHOW_ALL])
    expect((await both).body.tabs).toBe(2)
    first.close()
    second.close()
    await closed()
  })

  it('is refused once the page that said its view has closed, though another page has the diagram open', async () => {
    const stays = await answeringPage(running.url, 'marks', { client: 'browser-marks03' })
    const leaves = await answeringPage(running.url, 'marks', { client: 'browser-marks04' })
    leaves.close()
    await closed(1)
    const refused = await post({ actions: [SHOW_ALL, { type: 'breakpoint', do: 'clearAll' }] })
    expect([refused.status, refused.body.error]).toEqual([409, NO_PAGE_FOR_BREAKPOINT])
    const next = post({ actions: [SHOW_ALL] })
    expect((await stays.takes()).actions).toEqual([SHOW_ALL])
    await next
    stays.close()
    await closed()
  })

  it('is refused with a sentence where it is typed in a form that is none, and as many as a request holds are taken', async () => {
    const page = await answeringPage(running.url, 'marks', { client: 'browser-marks05' })
    const forms = [
      { type: 'breakpoint', do: 7 },
      { type: 'breakpoint', do: ['set'] },
      { type: 'breakpoint', do: 'constructor' },
      { type: 'breakpoint', do: '__proto__' },
      { type: 'breakpoint', do: 'toString' },
      { type: 'breakpoint', do: 'set', shape: 7 },
      { type: 'breakpoint', do: 'set', shape: ['orders'] },
      { type: 'breakpoint', do: 'set', shape: 'x'.repeat(1_000_000) },
      { type: 'breakpoint', do: 'set', shape: 'nope' },
      { type: 'breakpoint', do: 'set', shape: 'orders', other: 1 },
      { type: 'breakpoint', do: 'next', evenPresenting: true },
    ]
    for (const form of forms) {
      const { status, body } = await post({ actions: [form] })
      expect([status, typeof body.error, String(body.error).includes('\n'), String(body.error).length < 1500], JSON.stringify(form).slice(0, 80)).toEqual([400, 'string', false, true])
    }
    const most = post({ actions: Array.from({ length: MAX_UI_ACTIONS }, () => SET) })
    expect((await page.takes()).actions).toHaveLength(MAX_UI_ACTIONS)
    expect((await most).status).toBe(200)
    expect((await post({ actions: Array.from({ length: MAX_UI_ACTIONS + 1 }, () => SET) })).status).toBe(400)
    page.close()
    await closed()
  })
})
