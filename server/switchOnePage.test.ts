import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { SWITCH_ALONE_IN_ACTION, SWITCH_NAMES_NO_OTHER_DIAGRAM, SWITCH_STANDS_ALONE } from '../src/api/view'
import { startServer } from './app'
import type { RunningServer } from './app'
import { answeringPage } from './testing/answeringPage'
import { follow } from './testing/follow'
import { NO_PAGE_FOR_SWITCH, onePageSaid, onePageWords, SWITCH_ON_ONE_PAGE } from './viewReach'

/**
 * A switch of the page of the person is kept by one browser. A list of view actions that is one switch goes to
 * the one page whose view the server holds, and is refused in one sentence where the server holds the view of
 * none, beside another action, and beside a named other diagram.
 */

let root: string
let running: RunningServer

const json = { 'Content-Type': 'application/json' }
const call = async (method: string, rest: string, body?: unknown): Promise<{ status: number; body: any }> => {
  const response = await fetch(`${running.url}/api/diagrams${rest}`, { method, headers: json, body: body === undefined ? undefined : JSON.stringify(body) })
  return { status: response.status, body: await response.json() }
}
const post = (body: unknown) => call('POST', '/tannery/ui', body)
/** Resolves once the server has seen every page of a diagram close. */
const closed = async (id = 'tannery'): Promise<void> => {
  while ((await call('GET', `/${id}/ui`)).body.tabs > 0) await new Promise((resolve) => setTimeout(resolve, 10))
}
const LIGHT = { type: 'view', theme: 'light' }
const NO_SIGNS = { type: 'view', waits: false }
const NO_SPOTLIGHT = { type: 'view', spotlight: false }
const SHOW_ALL = { type: 'showAll' }
const IN_3D = { type: 'view', mode: '3d' }

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'switch-one-page-'))
  const appDir = path.join(root, 'app')
  await mkdir(appDir, { recursive: true })
  await writeFile(path.join(appDir, 'index.html'), '<!doctype html><html><body></body></html>')
  running = await startServer({ dir: path.join(root, 'workspace'), port: 0, appDir, watch: false })
  await call('POST', '', { name: 'Tannery', id: 'tannery', ops: [{ op: 'addShape', id: 'vat', concept: 'service', label: 'Vat' }, { op: 'createSubDiagram', shape: 'vat', name: 'In the vat' }] })
})

afterAll(async () => {
  await running.close()
  await rm(root, { recursive: true, force: true })
})

describe('a list of view actions that turns a switch of the page', () => {
  it('is worded by a branch of its own: the sentence where no page is there, and why the list went to one', () => {
    for (const action of [LIGHT, NO_SIGNS, NO_SPOTLIGHT]) expect(onePageWords(false, [action])).toEqual({ none: NO_PAGE_FOR_SWITCH, why: SWITCH_ON_ONE_PAGE })
    expect(NO_PAGE_FOR_SWITCH).toBe('No page has said what it shows of this diagram, or that page has closed. A switch of the page is turned on one page: read the view first, then send the action again.')
    expect(onePageSaid(2, SWITCH_ON_ONE_PAGE)).toBe(' 2 pages have it open; a switch of the page is kept by one browser, so this list went to this one alone.')
    expect(onePageWords(false, [IN_3D, { type: 'openDiagram' }]).none).not.toBe(NO_PAGE_FOR_SWITCH)
  })

  it('is refused in one sentence where no page has said what it shows, and is relayed to nobody', async () => {
    const page = await follow(running.url, 'tannery', 'browser-swi00')
    for (const action of [LIGHT, NO_SIGNS, NO_SPOTLIGHT]) {
      const refused = await post({ actions: [action] })
      expect([refused.status, refused.body.error]).toEqual([409, NO_PAGE_FOR_SWITCH])
    }
    await post({ actions: [SHOW_ALL] })
    let heard = await page.next()
    while (heard.event !== 'ui') heard = await page.next()
    expect(heard.data.actions).toEqual([SHOW_ALL])
    page.close()
    await closed()
  })

  it('reaches the page whose view the server holds and no other of three, and the answer is the word of that page', async () => {
    const first = await answeringPage(running.url, 'tannery', { client: 'browser-swi01' })
    const second = await answeringPage(running.url, 'tannery', { client: 'browser-swi02' })
    const third = await answeringPage(running.url, 'tannery', { client: 'browser-swi03' })
    const said = 'done; the page is light now, and the browser of the person keeps it as after their own press.'
    const asking = post({ actions: [LIGHT], report: true })
    const taken = await third.takes(() => [said])
    const { status, body } = await asking
    expect(taken.actions).toEqual([LIGHT])
    expect([status, body.tabs, body.did]).toEqual([200, 1, [said]])
    expect(body.sees.endsWith(onePageSaid(3, SWITCH_ON_ONE_PAGE))).toBe(true)
    // The list that follows holds no switch: every page hears it, the two that were passed by first.
    const all = post({ actions: [SHOW_ALL] })
    for (const page of [first, second, third]) expect((await page.takes()).actions).toEqual([SHOW_ALL])
    await all
    for (const page of [first, second, third]) page.close()
    await closed()
  })

  it('is refused in the form beside another action, beside another field and with a value that is none, before any page is told', async () => {
    const page = await answeringPage(running.url, 'tannery', { client: 'browser-swi04' })
    const refusals: Array<[unknown[], string]> = [
      [[LIGHT, SHOW_ALL], `actions[0] (view): ${SWITCH_STANDS_ALONE}`],
      [[SHOW_ALL, NO_SIGNS], `actions[1] (view): ${SWITCH_STANDS_ALONE}`],
      [[{ type: 'view', theme: 'dark', mode: '3d' }], `actions[0] (view): ${SWITCH_ALONE_IN_ACTION}`],
      [[{ type: 'view', spotlight: true, evenPresenting: true }], `actions[0] (view): ${SWITCH_ALONE_IN_ACTION}`],
      [[{ type: 'view', theme: 'DARK' }], 'actions[0] (view): "theme" must be "dark" or "light", not "DARK".'],
      [[{ type: 'view', waits: 'off' }], 'actions[0] (view): "waits" must be true (the signs for waiting work are drawn) or false (they are hidden), not "off".'],
    ]
    for (const [actions, error] of refusals) {
      const refused = await post({ actions, report: true })
      expect([refused.status, refused.body.error], JSON.stringify(actions)).toEqual([400, error])
    }
    const fifty = await post({ actions: Array.from({ length: 50 }, () => LIGHT) })
    expect([fifty.status, fifty.body.error]).toEqual([400, `actions[0] (view): ${SWITCH_STANDS_ALONE}`])
    // Nothing of these reached the page: the next list is the first that it hears.
    const next = post({ actions: [SHOW_ALL] })
    expect((await page.takes()).actions).toEqual([SHOW_ALL])
    await next
    page.close()
    await closed()
  })

  it('is refused beside a named other diagram than the page shows, in a sentence of its own, before any page is told', async () => {
    const inner: string = (await call('GET', '/tannery')).body.document.nodes.vat.explodesTo
    const page = await answeringPage(running.url, 'tannery', { client: 'browser-swi05' })
    for (const action of [LIGHT, NO_SIGNS, NO_SPOTLIGHT]) {
      const refused = await post({ actions: [action], diagram: inner, report: true })
      expect([refused.status, refused.body.error]).toEqual([400, SWITCH_NAMES_NO_OTHER_DIAGRAM])
    }
    expect(SWITCH_NAMES_NO_OTHER_DIAGRAM).toBe('A switch of the page of the person is turned on the page as it stands, at once or not at all: name no other diagram beside it.')
    expect(SWITCH_NAMES_NO_OTHER_DIAGRAM.length).toBeLessThan(200)
    // The diagram that the page shows, and no diagram named, are taken.
    for (const body of [{ actions: [LIGHT], diagram: 'root' }, { actions: [NO_SIGNS] }]) {
      const asking = post(body)
      expect((await page.takes()).actions, JSON.stringify(body)).toEqual(body.actions)
      expect((await asking).status, JSON.stringify(body)).toBe(200)
    }
    page.close()
    await closed()
  })
})
