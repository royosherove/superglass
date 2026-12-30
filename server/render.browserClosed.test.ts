import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createDocument } from '../src/model/defaults'
import { Exporter } from './render'

/**
 * A browser, or the page that draws a picture, can close while the picture is made. Whoever asked is told that, and
 * which picture was not written; the export asked next is made by a browser that stands. No Chromium is started:
 * the browser is a stand-in that answers in Playwright's own words.
 */

const CLOSED = 'Target page, context or browser has been closed'

/** What the stand-in fails with, by the place where it is asked: once for each entry, in turn. `launched`: how many browsers were started. */
const browser = vi.hoisted(() => ({ launched: 0, fails: [] as Array<{ at: 'newContext' | 'goto' | 'waitForFunction' | 'evaluate'; says: string }> }))

vi.mock('playwright-core', () => {
  const asked = async (at: string): Promise<void> => {
    if (browser.fails[0]?.at === at) throw new Error(browser.fails.shift()!.says)
  }
  const page = {
    on: () => undefined,
    goto: () => asked('goto'),
    waitForFunction: () => asked('waitForFunction'),
    // A page is asked twice: for its fonts, and then, with the job, for the file.
    evaluate: async (_inPage: unknown, job?: unknown) => (job === undefined ? undefined : asked('evaluate').then(() => ({ base64: 'ZmlsZQ==' }))),
  }
  const context = { newPage: async () => page, close: async () => undefined }
  return { chromium: { launch: async () => (browser.launched++, { newContext: () => asked('newContext').then(() => context), close: async () => undefined }) } }
})

const TOLD = 'The browser closed while the png of "Bike shop" was being made, so nothing was written; a file already there is an older one. Ask again, with fewer at once.'

let exporter: Exporter
const picture = async (name = 'Bike shop'): Promise<string> => Buffer.from((await exporter.export(createDocument(name), 'png')).bytes).toString()

beforeEach(() => {
  browser.launched = 0
  browser.fails.length = 0
  exporter = new Exporter({ appUrl: () => 'http://app.test', pagesAtOnce: () => 1 })
})
afterEach(() => exporter.close())

describe('a browser that closes while a picture is made', () => {
  it.each([
    ['while its page loads', 'goto', `page.goto: ${CLOSED}`],
    ['while the app starts', 'waitForFunction', `page.waitForFunction: ${CLOSED}`],
    ['while the page draws', 'evaluate', `page.evaluate: ${CLOSED}`],
    ['as the page alone goes down while it draws', 'evaluate', 'page.evaluate: Target crashed'],
    ['as the page alone goes down while it loads', 'goto', 'page.goto: Page crashed'],
  ] as const)('%s: whoever asked is told that, and which picture was not written', async (_case, at, says) => {
    browser.fails.push({ at, says })
    await expect(picture()).rejects.toMatchObject({ name: 'ExportError', status: 500, message: TOLD })
    expect(await picture('Bakery')).toBe('file')
  })

  it('is started anew for the next picture where it closed since the last one, and nobody is told', async () => {
    expect(await picture()).toBe('file')
    browser.fails.push({ at: 'newContext', says: `browser.newContext: ${CLOSED}` })
    expect(await picture()).toBe('file')
    expect(browser.launched).toBe(2)
  })

  it('is never said for a fault of the page itself that uses the same words', async () => {
    browser.fails.push({ at: 'evaluate', says: `page.evaluate: Error: ${CLOSED}` })
    await expect(picture()).rejects.toMatchObject({ status: 500, message: `The png export failed: ${CLOSED}` })
  })
})
