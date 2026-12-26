import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { SWITCH_WORDS } from '../src/api/view'
import { startServer } from './app'
import type { RunningServer } from './app'
import { answeringPage } from './testing/answeringPage'
import { NO_PAGE_FOR_SWITCH, onePageSaid, onePageWords, SWITCH_ON_ONE_PAGE } from './viewReach'

/**
 * Why a list that turns a switch of the page goes to one page: one sentence that is true of all four switches,
 * of the three that a browser keeps and of the one that it does not.
 */

let root: string
let running: RunningServer

const ASKS: Record<(typeof SWITCH_WORDS)[number], unknown> = { theme: 'light', waits: false, spotlight: false, moving: false }
const HELD = 'done; the page holds dashes and glows still now: the switch holds until the page is loaded again, and no drawing is changed.'

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'switch-one-page-four-'))
  const appDir = path.join(root, 'app')
  await mkdir(appDir, { recursive: true })
  await writeFile(path.join(appDir, 'index.html'), '<!doctype html><html><body></body></html>')
  running = await startServer({ dir: path.join(root, 'workspace'), port: 0, appDir, watch: false })
  const made = await fetch(`${running.url}/api/diagrams`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'Smokehouse', id: 'smokehouse', ops: [{ op: 'addShape', id: 'rack', concept: 'service', label: 'Rack' }] }) })
  expect(made.ok).toBe(true)
})

afterAll(async () => {
  await running.close()
  await rm(root, { recursive: true, force: true })
})

describe('the sentence of why a switch of the page goes to one page', () => {
  it.each(SWITCH_WORDS)('is the same two sentences for a list that asks %s', (word) => {
    expect(onePageWords(false, [{ type: 'view', [word]: ASKS[word] }])).toEqual({ none: NO_PAGE_FOR_SWITCH, why: SWITCH_ON_ONE_PAGE })
  })

  it('says where the switch is turned and names no browser', () => {
    expect(SWITCH_ON_ONE_PAGE).toBe('a switch of the page is turned on one page')
    expect(`${SWITCH_ON_ONE_PAGE} ${NO_PAGE_FOR_SWITCH}`.toLowerCase()).not.toContain('browser')
    expect(NO_PAGE_FOR_SWITCH).toContain('A switch of the page is turned on one page')
  })

  it('ends the answer of a list that says moving, through the real route with two pages', async () => {
    const first = await answeringPage(running.url, 'smokehouse', { client: 'browser-swfour1' })
    const second = await answeringPage(running.url, 'smokehouse', { client: 'browser-swfour2' })
    const asking = fetch(`${running.url}/api/diagrams/smokehouse/ui`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ actions: [{ type: 'view', moving: false }], report: true }) })
    const taken = await second.takes(() => [HELD])
    const response = await asking
    const body = (await response.json()) as { did: string[]; sees: string }
    expect(taken.actions).toEqual([{ type: 'view', moving: false }])
    expect([response.status, body.did]).toEqual([200, [HELD]])
    expect(body.sees.endsWith(' 2 pages have it open; a switch of the page is turned on one page, so this list went to this one alone.')).toBe(true)
    expect(body.sees.endsWith(onePageSaid(2, SWITCH_ON_ONE_PAGE))).toBe(true)
    first.close()
    second.close()
  })
})
