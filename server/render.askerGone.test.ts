import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import { createDocument, createNode } from '../src/model/defaults'
import type { ArchDocument } from '../src/model/types'
import { serializeDocument } from '../src/model/validate'
import { startServer } from './app'
import { Exporter, givesUpAfter } from './render'
import { SLOW_RUNNER } from './testing/slowRunner'

/**
 * An export that nobody waits for any more is stopped, and the export asked next starts: whoever asks hands the
 * exporter one question, has the asker gone. No Chromium is started: the browser is a stand-in that counts the
 * contexts it opens and closes, and whose page can stand still until its context is closed, as the page of a
 * long film does.
 */

/** Where the page of a context stands still until its context is closed: while it loads, or while it draws the file. */
type Stall = 'loading' | 'drawing'

const browser = vi.hoisted(() => ({
  /** How many browsers were started. */
  launched: 0,
  /** The contexts opened and closed, in the order it happened: "open 1", "close 1", "open 2". */
  log: [] as string[],
  /** Where the page of each context that is opened next stands still; a context past the list draws its file. */
  stalls: [] as Array<'loading' | 'drawing'>,
}))

vi.mock('playwright-core', () => {
  const newContext = async (): Promise<unknown> => {
    const stall = browser.stalls.shift()
    const name = browser.log.filter((line) => line.startsWith('open')).length + 1
    browser.log.push(`open ${name}`)
    let close = (): void => undefined
    // What a page answers to whatever it was doing once its context is closed.
    const closed = new Promise<never>((_, reject) => {
      close = () => reject(new Error('page.evaluate: Target page, context or browser has been closed'))
    })
    closed.catch(() => undefined)
    const page = {
      on: () => undefined,
      goto: async () => (stall === 'loading' ? closed : undefined),
      waitForFunction: async () => undefined,
      // A page is asked twice: for its fonts, and then, with the job, for the file.
      evaluate: async (_inPage: unknown, job?: unknown) => (job === undefined ? undefined : stall === 'drawing' ? closed : { base64: 'ZmlsZQ==', filename: 'picture' }),
    }
    return {
      newPage: async () => page,
      close: async () => {
        browser.log.push(`close ${name}`)
        close()
      },
    }
  }
  return { chromium: { launch: async () => (browser.launched++, { newContext, close: async () => undefined }) } }
})

/** A drawing of one shape. */
function drawing(): ArchDocument {
  const doc = createDocument('Pictured')
  doc.nodes.n_a = createNode({ id: 'n_a', layerId: doc.layers[0].id })
  return doc
}

/** What an export ends with once its asker has gone. */
const STOPPED = { name: 'ExportError', message: 'The export was stopped: nobody is waiting for it any more.', status: 499 }

/** An asker that goes away once the page of its export is open. */
const goneOnceItRuns = (): boolean => browser.log.includes('open 1')

const fileOf = (bytes: Uint8Array): string => Buffer.from(bytes).toString()

let logged: ReturnType<typeof vi.spyOn>

beforeEach(() => {
  browser.launched = 0
  browser.log.length = 0
  browser.stalls.length = 0
  logged = vi.spyOn(console, 'error').mockImplementation(() => undefined)
})

afterEach(() => {
  logged.mockRestore()
})

/** An exporter that makes one picture at a time, so that the export asked next waits for the one before it. */
const oneAtATime = (): Exporter => new Exporter({ appUrl: () => 'http://app.test', pagesAtOnce: () => 1 })

describe('an export whose asker has gone away', () => {
  it.each(['drawing', 'loading'] as Stall[])('is stopped while its page is %s: its context is closed once, and the export asked next starts after that', async (stall) => {
    const exporter = oneAtATime()
    onTestFinished(() => exporter.close())
    browser.stalls.push(stall)
    const first = exporter.export(drawing(), 'png', {}, goneOnceItRuns)
    const second = exporter.export(drawing(), 'png', {}, () => false)
    await expect(first).rejects.toMatchObject(STOPPED)
    expect(fileOf((await second).bytes)).toBe('file')
    expect(browser.log).toEqual(['open 1', 'close 1', 'open 2', 'close 2'])
    expect(browser.launched).toBe(1)
    expect(logged).not.toHaveBeenCalled()
  })

  it('is not started where its asker went while it waited: no context is opened for it, and the export behind it is answered', async () => {
    const exporter = oneAtATime()
    onTestFinished(() => exporter.close())
    const first = exporter.export(drawing(), 'png', {}, () => false)
    const waiting = exporter.export(drawing(), 'png', {}, () => true)
    const behind = exporter.export(drawing(), 'png', {}, () => false)
    await expect(waiting).rejects.toMatchObject(STOPPED)
    expect(fileOf((await first).bytes)).toBe('file')
    expect(fileOf((await behind).bytes)).toBe('file')
    expect(browser.log).toEqual(['open 1', 'close 1', 'open 2', 'close 2'])
  })

  it.each([
    ['an asker that stays', () => false],
    ['a caller that hands no question', undefined],
  ] as const)('%s is answered with the file: one context, opened and closed', async (_asker, gone) => {
    const exporter = oneAtATime()
    onTestFinished(() => exporter.close())
    const file = await exporter.export(drawing(), 'png', {}, gone)
    expect(file).toMatchObject({ filename: 'Pictured.png', renderer: 'browser' })
    expect(fileOf(file.bytes)).toBe('file')
    expect(browser.log).toEqual(['open 1', 'close 1'])
  })

  it('at the route: a request that is given up has the context of its page closed, and the export asked next is answered', async () => {
    const root = await mkdtemp(path.join(tmpdir(), 'export-asker-gone-'))
    onTestFinished(() => rm(root, { recursive: true, force: true }))
    await mkdir(path.join(root, 'app'))
    await writeFile(path.join(root, 'app', 'index.html'), '<!doctype html>')
    await mkdir(path.join(root, 'ws'))
    await writeFile(path.join(root, 'ws', 'pictured.superglass.json'), serializeDocument(drawing()))
    const running = await startServer({ dir: path.join(root, 'ws'), port: 0, watch: false, appDir: path.join(root, 'app'), agents: false })
    onTestFinished(() => running.close())
    const ask = (signal?: AbortSignal): Promise<Response> =>
      fetch(`${running.url}/api/diagrams/pictured/export`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ format: 'png' }), signal })
    browser.stalls.push('drawing')
    const givenUp = new AbortController()
    const first = ask(givenUp.signal).then(() => 'answered', () => 'given up')
    await vi.waitFor(() => expect(browser.log).toEqual(['open 1']), SLOW_RUNNER)
    givenUp.abort()
    expect(await first).toBe('given up')
    // The server learns of it by itself, and may make the next picture beside this one until then.
    await vi.waitFor(() => expect(browser.log).toEqual(['open 1', 'close 1']), SLOW_RUNNER)
    const second = await ask()
    expect(second.status).toBe(200)
    expect(await second.text()).toBe('file')
    expect(browser.log).toEqual(['open 1', 'close 1', 'open 2', 'close 2'])
    expect(logged).not.toHaveBeenCalled()
  })
})

describe('the bound of time that a request names', () => {
  const MINUTE = 60_000

  it.each([
    ['a film gives up sooner where less than its 15 minutes is named', 90_000, true, 90_000],
    ['a picture gives up sooner where less than its 2 minutes is named', 1_000, false, 1_000],
    ['a picture may be given more than its 2 minutes', 5 * MINUTE, false, 5 * MINUTE],
    ['15 minutes is the most that is taken', 15 * MINUTE, false, 15 * MINUTE],
    ['a millisecond past 15 minutes is 15 minutes', 15 * MINUTE + 1, false, 15 * MINUTE],
    ['a number that no timer can hold is 15 minutes', 2_147_483_648, true, 15 * MINUTE],
    ['a picture has 2 minutes where none is named', undefined, false, 2 * MINUTE],
    ['a film has 15 minutes where none is named', undefined, true, 15 * MINUTE],
    ['a bound that is no positive number is none', -5, false, 2 * MINUTE],
  ] as const)('%s', (_case, named, slow, bound) => {
    expect(givesUpAfter(named, slow)).toBe(bound)
  })
})
