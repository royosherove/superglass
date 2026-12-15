import { createServer } from 'node:http'
import type { Server, ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import type { RunningServer } from '../server'
import { follow } from '../server/testing/follow'
import type { Follower } from '../server/testing/follow'
import { SLOW_RUNNER } from '../server/testing/slowRunner'
import { TECH } from '../src/name.mjs'
import { ArchClient } from './client'
import { EXIT } from './errors'
import { arch3d, testServer } from './host/testing'
import { ALREADY_OPEN, IN_A_TAB_BEHIND, openOnce } from './openOnce'
import { NO_OPENER_STAND_IN, openerStandIn } from './testing/opener'

/** Opening a diagram for a person: the browser is started unless a tab of the app has that diagram open. */

let root: string
let server: RunningServer
let client: ArchClient

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'arch3d-cli-open-once-'))
  server = await testServer(root, path.join(root, 'workspace'))
  client = new ArchClient(server.url)
  for (const name of ['Checkout', 'Billing']) await client.create({ name })
})

afterAll(async () => {
  await server.close()
  await rm(root, { recursive: true, force: true })
})

/** An opener that starts nothing and keeps what it was handed. */
function recorder(): { open: (url: string) => boolean; handed: string[] } {
  const handed: string[] = []
  return { handed, open: (url) => handed.push(url) > 0 }
}

const address = (id: string): string => client.urlOf(id)
const tabsOf = async (id: string): Promise<number> => (await client.view(id)).tabs
/** How many tabs of the app hold the diagram in a tab behind the one in front, as the server counts them. */
const behindOf = async (id: string): Promise<number | undefined> => (await client.view(id)).behind

/** A page of the app that has `front` in front and tells the server that it holds `behind` in tabs behind it, as the app's page does. */
async function pageHolding(front: string, behind: string[], label = 'browser-page01'): Promise<Follower> {
  const tab = await follow(server.url, front, label)
  const headers = { 'Content-Type': 'application/json', Origin: server.url, [`${TECH.header.read[0]}client`]: label }
  const said = await fetch(`${server.url}/api/tabs/behind`, { method: 'PUT', headers, body: JSON.stringify(behind) })
  expect(said.status).toBe(200)
  return tab
}

describe('opening a diagram that the app serves', () => {
  it('starts the browser once where no tab has the diagram open', async () => {
    const browser = recorder()
    expect(await openOnce(client, 'checkout', address('checkout'), browser.open)).toEqual({ opened: true, tabs: 0 })
    expect(browser.handed).toEqual([address('checkout')])
  })

  it('starts no browser where a tab has the diagram open, and says so; it starts one again once the tab is closed', async () => {
    const browser = recorder()
    const tab = await follow(server.url, 'checkout', 'browser-one')
    expect(await openOnce(client, 'checkout', address('checkout'), browser.open)).toEqual({ opened: false, tabs: 1, said: 'Already open in a browser tab.' })
    expect(browser.handed).toEqual([])
    tab.close()
    await vi.waitFor(async () => expect(await tabsOf('checkout')).toBe(0), SLOW_RUNNER)
    expect(await openOnce(client, 'checkout', address('checkout'), browser.open)).toEqual({ opened: true, tabs: 0 })
    expect(browser.handed).toEqual([address('checkout')])
  })

  it('says the same sentence for two tabs, with their number beside it', async () => {
    const browser = recorder()
    const tabs = [await follow(server.url, 'checkout', 'browser-one'), await follow(server.url, 'checkout', 'browser-two')]
    try {
      expect(await openOnce(client, 'checkout', address('checkout'), browser.open)).toEqual({ opened: false, tabs: 2, said: ALREADY_OPEN })
      expect(browser.handed).toEqual([])
    } finally {
      for (const tab of tabs) tab.close()
      await vi.waitFor(async () => expect(await tabsOf('checkout')).toBe(0), SLOW_RUNNER)
    }
  })

  it('takes a program that follows the diagram for no tab', async () => {
    const browser = recorder()
    const program = await follow(server.url, 'checkout', 'watcher')
    try {
      expect(await openOnce(client, 'checkout', address('checkout'), browser.open)).toEqual({ opened: true, tabs: 0 })
      expect(browser.handed).toHaveLength(1)
    } finally {
      program.close()
    }
  })

  it('takes a tab on another diagram of the same server for no tab of this one', async () => {
    const browser = recorder()
    const tab = await follow(server.url, 'billing', 'browser-one')
    try {
      expect(await openOnce(client, 'checkout', address('checkout'), browser.open)).toEqual({ opened: true, tabs: 0 })
      expect(browser.handed).toEqual([address('checkout')])
    } finally {
      tab.close()
      await vi.waitFor(async () => expect(await tabsOf('billing')).toBe(0), SLOW_RUNNER)
    }
  })

  it('says whether the opener started something as the opener says it', async () => {
    expect(await openOnce(client, 'checkout', address('checkout'), () => false)).toEqual({ opened: false, tabs: 0 })
  })
})

describe('opening a diagram that the open app holds in a tab behind the one in front', () => {
  it('starts no browser where no tab has it in front, and says to click its tab; it starts one again once that page is closed', async () => {
    const browser = recorder()
    const page = await pageHolding('checkout', ['billing'])
    expect(await openOnce(client, 'billing', address('billing'), browser.open)).toEqual({ opened: false, tabs: 0, behind: 1, said: 'Already in the open app, as a tab behind the one in front: click its tab to see it.' })
    expect(browser.handed).toEqual([])
    page.close()
    await vi.waitFor(async () => expect([await tabsOf('checkout'), await behindOf('billing')]).toEqual([0, 0]), SLOW_RUNNER)
    expect(await openOnce(client, 'billing', address('billing'), browser.open)).toEqual({ opened: true, tabs: 0 })
    expect(browser.handed).toEqual([address('billing')])
  })

  it('says that a tab has it open where one tab has it in front, whatever stands behind, with both numbers', async () => {
    const browser = recorder()
    const pages = [await pageHolding('billing', [], 'browser-page01'), await pageHolding('checkout', ['billing'], 'browser-page02')]
    try {
      expect(await openOnce(client, 'billing', address('billing'), browser.open)).toEqual({ opened: false, tabs: 1, behind: 1, said: ALREADY_OPEN })
      expect(browser.handed).toEqual([])
    } finally {
      for (const page of pages) page.close()
      await vi.waitFor(async () => expect([await tabsOf('billing'), await tabsOf('checkout'), await behindOf('billing')]).toEqual([0, 0, 0]), SLOW_RUNNER)
    }
  })
})

/** Something at an address of this computer that answers the question about tabs as `answer` does. */
async function standIn(answer: (res: ServerResponse) => void): Promise<{ client: ArchClient; asked: string[]; server: Server }> {
  const asked: string[] = []
  const far = createServer((req, res) => {
    asked.push(`${req.method} ${req.url}`)
    answer(res)
  })
  await new Promise<void>((resolve) => far.listen(0, '127.0.0.1', resolve))
  return { client: new ArchClient(`http://127.0.0.1:${(far.address() as AddressInfo).port}`), asked, server: far }
}

const json = (status: number, body: unknown) => (res: ServerResponse): void => void res.writeHead(status, { 'Content-Type': 'application/json' }).end(JSON.stringify(body))

describe('opening a diagram where the server does not say how many tabs have it open', () => {
  it.each([
    ['never answers', (): void => undefined],
    ['sends the beginning of an answer and never its end', (res: ServerResponse): void => void res.writeHead(200, { 'Content-Type': 'application/json' }).write('{"tabs":')],
    ['refuses the question', json(404, { error: 'Not found.' })],
    ['answers with no number', json(200, { id: 'checkout', view: null })],
    ['answers with a number that is no whole number', json(200, { tabs: 1.5 })],
    ['answers with a number below zero', json(200, { tabs: -1 })],
    ['answers with a number written as text', json(200, { tabs: '2' })],
    ['answers with something that is not JSON', (res: ServerResponse): void => void res.writeHead(200).end('<html>')],
  ])('starts the browser as before where the server %s', async (_, answer) => {
    const browser = recorder()
    const far = await standIn(answer)
    try {
      const url = far.client.urlOf('checkout')
      expect(await openOnce(far.client, 'checkout', url, browser.open)).toEqual({ opened: true })
      expect(browser.handed).toEqual([url])
      expect(far.asked).toEqual(['GET /api/diagrams/checkout/ui'])
    } finally {
      far.server.closeAllConnections()
      far.server.close()
    }
  })

  it.each([
    ['says no such number, as an earlier server', json(200, { tabs: 0 })],
    ['says a number that is no whole number', json(200, { tabs: 0, behind: 1.5 })],
    ['says a number below zero', json(200, { tabs: 0, behind: -1 })],
    ['says a number written as text', json(200, { tabs: 0, behind: '1' })],
  ])('starts the browser where no tab has the diagram in front and the server %s of tabs behind: it is asked once', async (_, answer) => {
    const browser = recorder()
    const far = await standIn(answer)
    try {
      const url = far.client.urlOf('checkout')
      expect(await openOnce(far.client, 'checkout', url, browser.open)).toEqual({ opened: true, tabs: 0 })
      expect(browser.handed).toEqual([url])
      expect(far.asked).toEqual(['GET /api/diagrams/checkout/ui'])
    } finally {
      far.server.close()
    }
  })

  it('takes a huge number of tabs for tabs', async () => {
    const browser = recorder()
    const far = await standIn(json(200, { tabs: 1e9 }))
    try {
      expect(await openOnce(far.client, 'checkout', far.client.urlOf('checkout'), browser.open)).toEqual({ opened: false, tabs: 1e9, said: ALREADY_OPEN })
      expect(browser.handed).toEqual([])
    } finally {
      far.server.close()
    }
  })
})

describe.skipIf(NO_OPENER_STAND_IN)('"open" as a person types it, with a stand-in for the opener of the system', () => {
  /** The command with the opener on: the server and the workspace are named, and the home is the row's own. */
  const open = async (args: string[] = [], env: NodeJS.ProcessEnv = {}) =>
    arch3d(root, ['open', 'checkout', '--server', server.url, '--dir', path.join(root, 'workspace'), ...args], { env: { ...(await openerStandIn(root)).env, ...env } })
  const handed = async (): Promise<string[]> => (await openerStandIn(root)).handed()

  it('prints the address and that a tab has the diagram open, and starts no browser; with no tab it opens as before', async () => {
    const tab = await follow(server.url, 'checkout', 'browser-one')
    const ran = await open()
    expect(ran).toMatchObject({ code: EXIT.ok, out: `${address('checkout')}\nAlready open in a browser tab.`, err: '' })
    expect((await open(['--json'])).json()).toEqual({ id: 'checkout', server: server.url, url: address('checkout'), opened: false, tabs: 1 })
    tab.close()
    await vi.waitFor(async () => expect(await tabsOf('checkout')).toBe(0), SLOW_RUNNER)
    const alone = await open()
    expect(alone).toMatchObject({ code: EXIT.ok, out: `${address('checkout')}\nOpened in the browser.`, err: '' })
    // The stand-in keeps what the opener was handed: the one run with no tab, and neither run with a tab.
    await vi.waitFor(async () => expect(await handed()).toEqual([address('checkout')]), SLOW_RUNNER)
    expect((await open(['--json'])).json()).toEqual({ id: 'checkout', server: server.url, url: address('checkout'), opened: true, tabs: 0 })
    // That run handed the opener the address too; its stand-in writes a moment after the command has ended, and the next test reads what stands.
    await vi.waitFor(async () => expect(await handed()).toEqual([address('checkout'), address('checkout')]), SLOW_RUNNER)
  })

  it('prints the address and that the open app holds the diagram in a tab behind the one in front, and hands the opener nothing', async () => {
    const before = await handed()
    const page = await pageHolding('billing', ['checkout'])
    try {
      expect(await open()).toMatchObject({ code: EXIT.ok, out: `${address('checkout')}\n${IN_A_TAB_BEHIND}`, err: '' })
      expect((await open(['--json'])).json()).toEqual({ id: 'checkout', server: server.url, url: address('checkout'), opened: false, tabs: 0, behind: 1 })
      expect(await handed()).toEqual(before)
    } finally {
      page.close()
      await vi.waitFor(async () => expect([await tabsOf('billing'), await behindOf('checkout')]).toEqual([0, 0]), SLOW_RUNNER)
    }
  })

  it('leaves the tab its view: with --view the address carries the view and the tab is sent nothing', async () => {
    const tab = await follow(server.url, 'billing', 'browser-one')
    try {
      const ran = await arch3d(root, ['open', 'billing', '--view', '2d', '--server', server.url, '--dir', path.join(root, 'workspace')], { env: (await openerStandIn(root)).env })
      expect(ran.out).toBe(`${client.urlOf('billing', '2d')}\nAlready open in a browser tab.`)
      // The next thing the tab is sent is the change made after the command, so the command sent it nothing.
      await client.applyOps('billing', [{ op: 'addShape', kind: 'roundedBox', label: 'Invoice' }])
      expect((await tab.next()).event).toBe('change')
    } finally {
      tab.close()
      await vi.waitFor(async () => expect(await tabsOf('billing')).toBe(0), SLOW_RUNNER)
    }
  })

  it('asks the server nothing about tabs with --print and where the opener is turned off: the address alone, as before', async () => {
    const tab = await follow(server.url, 'checkout', 'browser-one')
    const asked = vi.spyOn(ArchClient.prototype, 'view')
    try {
      const printed = await open(['--print'])
      expect(printed).toMatchObject({ code: EXIT.ok, out: address('checkout'), err: '' })
      expect((await open(['--print', '--json'])).json()).toEqual({ id: 'checkout', server: server.url, url: address('checkout'), opened: false })
      const off = await open([], { SUPERGLASS_NO_BROWSER: '1' })
      expect(off).toMatchObject({ code: EXIT.ok, out: address('checkout'), err: '' })
      expect((await open(['--json'], { SUPERGLASS_NO_BROWSER: '1' })).json()).toEqual({ id: 'checkout', server: server.url, url: address('checkout'), opened: false })
      expect(asked).not.toHaveBeenCalled()
    } finally {
      asked.mockRestore()
      tab.close()
      await vi.waitFor(async () => expect(await tabsOf('checkout')).toBe(0), SLOW_RUNNER)
    }
  })

  it('says of a diagram that is not there what it said before, whatever tabs are open', async () => {
    const tab = await follow(server.url, 'checkout', 'browser-one')
    try {
      const ran = await arch3d(root, ['open', 'no-such', '--server', server.url, '--dir', path.join(root, 'workspace')], { env: (await openerStandIn(root)).env })
      expect(ran.code).toBe(EXIT.notFound)
      expect(ran.out).toBe('')
    } finally {
      tab.close()
      await vi.waitFor(async () => expect(await tabsOf('checkout')).toBe(0), SLOW_RUNNER)
    }
  })
})

