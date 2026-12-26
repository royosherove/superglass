import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { SWITCH_ALONE_IN_ACTION, SWITCH_NAMES_NO_OTHER_DIAGRAM, SWITCH_STANDS_ALONE } from '../src/api/view'
import { SWITCH_NOT_TYPED } from './agent/presentHold'
import { startServer } from './app'
import type { RunningServer } from './app'
import { answeringPage } from './testing/answeringPage'
import { NO_PAGE_FOR_SWITCH } from './viewReach'

/**
 * The word moving of a view action through the real route: it goes to the one page whose view the server
 * holds, is refused beside another action, beside a named other diagram and where no page is there, and under
 * a chat of the app it is held to a turn that the person typed.
 */

const FAKE = path.join(path.dirname(fileURLToPath(import.meta.url)), 'agent', 'fake-harness.mjs')
const CONFIG = { default: 'fake', harnesses: [{ id: 'fake', name: 'Fake agent', program: process.execPath, args: [FAKE, '--chat-id', '{chatId}', '--text', '{prompt}'], output: 'text' }] }

let root: string
let running: RunningServer

const json = { 'Content-Type': 'application/json' }
const call = async (method: string, rest: string, body?: unknown): Promise<{ status: number; body: any }> => {
  const response = await fetch(`${running.url}/api/diagrams${rest}`, { method, headers: json, body: body === undefined ? undefined : JSON.stringify(body) })
  return { status: response.status, body: await response.json() }
}
const post = (body: unknown) => call('POST', '/orchard/ui', body)
/** Resolves once the server has seen every page of the diagram close. */
const closed = async (): Promise<void> => {
  while ((await call('GET', '/orchard/ui')).body.tabs > 0) await new Promise((resolve) => setTimeout(resolve, 10))
}
const HOLD = { type: 'view', moving: false }
const MOVE = { type: 'view', moving: true }
const SHOW_ALL = { type: 'showAll' }
const HELD = 'done; the page holds dashes and glows still now: the switch holds until the page is loaded again, and no drawing is changed.'

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'moving-one-page-'))
  const appDir = path.join(root, 'app')
  const workspace = path.join(root, 'workspace')
  await mkdir(appDir, { recursive: true })
  await mkdir(workspace, { recursive: true })
  await writeFile(path.join(appDir, 'index.html'), '<!doctype html><html><body></body></html>')
  await writeFile(path.join(workspace, 'agent.json'), JSON.stringify(CONFIG))
  running = await startServer({ dir: workspace, port: 0, appDir, watch: false })
  await call('POST', '', { name: 'Orchard', id: 'orchard', ops: [{ op: 'addShape', id: 'press', concept: 'service', label: 'Press' }, { op: 'createSubDiagram', shape: 'press', name: 'In the press' }] })
})

afterAll(async () => {
  await running.close()
  await rm(root, { recursive: true, force: true })
})

describe('a list that is the word moving of a view action', () => {
  it('is refused in the sentence of a switch where no page has said what it shows', async () => {
    for (const action of [HOLD, MOVE]) {
      const refused = await post({ actions: [action] })
      expect([refused.status, refused.body.error]).toEqual([409, NO_PAGE_FOR_SWITCH])
    }
  })

  it('reaches the page whose view the server holds and not the other of two, and the answer is the word of that page', async () => {
    const first = await answeringPage(running.url, 'orchard', { client: 'browser-mov01' })
    const second = await answeringPage(running.url, 'orchard', { client: 'browser-mov02' })
    const asking = post({ actions: [HOLD], report: true })
    const taken = await second.takes(() => [HELD])
    const { status, body } = await asking
    expect(taken.actions).toEqual([HOLD])
    expect([status, body.tabs, body.did]).toEqual([200, 1, [HELD]])
    // The list that follows holds no switch: both pages hear it, the one that was passed by first.
    const all = post({ actions: [SHOW_ALL] })
    for (const page of [first, second]) expect((await page.takes()).actions).toEqual([SHOW_ALL])
    await all
    for (const page of [first, second]) page.close()
    await closed()
  })

  it('is refused in the form beside another action, twice in one list, beside another field and with a value that is none, before any page is told', async () => {
    const page = await answeringPage(running.url, 'orchard', { client: 'browser-mov03' })
    const refusals: Array<[unknown[], string]> = [
      [[HOLD, SHOW_ALL], `actions[0] (view): ${SWITCH_STANDS_ALONE}`],
      [[SHOW_ALL, MOVE], `actions[1] (view): ${SWITCH_STANDS_ALONE}`],
      [[HOLD, HOLD], `actions[0] (view): ${SWITCH_STANDS_ALONE}`],
      [[HOLD, MOVE], `actions[0] (view): ${SWITCH_STANDS_ALONE}`],
      [[{ type: 'view', moving: false, mode: '3d' }], `actions[0] (view): ${SWITCH_ALONE_IN_ACTION}`],
      [[{ type: 'view', moving: false, theme: 'dark' }], `actions[0] (view): ${SWITCH_ALONE_IN_ACTION}`],
      [[{ type: 'view', moving: 'off' }], 'actions[0] (view): "moving" must be true (the page lets dashes and glows move) or false (the page holds them still), not "off".'],
    ]
    for (const [actions, error] of refusals) {
      const refused = await post({ actions, report: true })
      expect([refused.status, refused.body.error], JSON.stringify(actions)).toEqual([400, error])
    }
    const fifty = await post({ actions: Array.from({ length: 50 }, () => HOLD) })
    expect([fifty.status, fifty.body.error]).toEqual([400, `actions[0] (view): ${SWITCH_STANDS_ALONE}`])
    // Nothing of these reached the page: the next list is the first that it hears.
    const next = post({ actions: [SHOW_ALL] })
    expect((await page.takes()).actions).toEqual([SHOW_ALL])
    await next
    page.close()
    await closed()
  })

  it('is refused beside a named other diagram than the page shows, and under a chat with no turn that the person typed, before any page is told', async () => {
    const inner: string = (await call('GET', '/orchard')).body.document.nodes.press.explodesTo
    const page = await answeringPage(running.url, 'orchard', { client: 'browser-mov04' })
    for (const action of [HOLD, MOVE]) {
      const elsewhere = await post({ actions: [action], diagram: inner, report: true })
      expect([elsewhere.status, elsewhere.body.error]).toEqual([400, SWITCH_NAMES_NO_OTHER_DIAGRAM])
      const untyped = await post({ actions: [action], chat: 'nobody' })
      expect([untyped.status, untyped.body.error]).toEqual([403, SWITCH_NOT_TYPED])
    }
    // No diagram named and no chat named: a program of the person, which is taken.
    const asking = post({ actions: [MOVE] })
    expect((await page.takes()).actions).toEqual([MOVE])
    expect((await asking).status).toBe(200)
    page.close()
    await closed()
  })
})
