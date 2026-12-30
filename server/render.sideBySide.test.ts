import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createDocument } from '../src/model/defaults'
import { Exporter } from './render'
import type { ExportFormat } from './render'
import { SLOW_RUNNER } from './testing/slowRunner'

/**
 * Pictures asked at the same time are made side by side, each in a browser of its own. No Chromium is started: the
 * browsers are stand-ins, and the page of each stands still until its row lets it draw.
 */

/** What happened to the browsers, in its order; and what lets the page of each drawing go on, by the drawing's name. */
const seen = vi.hoisted(() => ({ log: [] as string[], started: 0, draws: new Map<string, (fault?: Error) => void>() }))

vi.mock('playwright-core', () => {
  const launch = async (): Promise<unknown> => {
    const name = `browser ${++seen.started}`
    seen.log.push(`${name} starts`)
    const page = {
      on: () => undefined,
      goto: async () => undefined,
      waitForFunction: async () => undefined,
      evaluate: (_inPage: unknown, job?: { doc: { name: string } }) =>
        job === undefined
          ? Promise.resolve()
          : new Promise((resolve, reject) => {
              seen.log.push(`${name} draws ${job.doc.name}`)
              seen.draws.set(job.doc.name, (fault) => (fault ? reject(fault) : resolve({ base64: Buffer.from(job.doc.name).toString('base64') })))
            }),
    }
    return { newContext: async () => ({ newPage: async () => page, close: async () => undefined }), close: async () => void seen.log.push(`${name} closes`) }
  }
  return { chromium: { launch } }
})

let exporter: Exporter
const made = async (name: string, format: ExportFormat = 'png'): Promise<string> => Buffer.from((await exporter.export(createDocument(name), format)).bytes).toString()
/** Waits until the page of this drawing draws, then lets it. */
const draw = async (name: string, fault?: Error): Promise<void> => {
  await vi.waitFor(() => expect(seen.draws.has(name)).toBe(true), SLOW_RUNNER)
  seen.draws.get(name)!(fault)
}

beforeEach(() => {
  seen.log.length = 0
  seen.started = 0
  seen.draws.clear()
  exporter = new Exporter({ appUrl: () => 'http://app.test', pagesAtOnce: () => 2 })
})
afterEach(() => exporter.close())

describe('pictures asked at the same time', () => {
  it('are made side by side, each in a browser of its own; the next takes the browser that is free, and one browser is kept', async () => {
    const all = Promise.all(['Bakery', 'Bike shop', 'Library'].map((name) => made(name)))
    await vi.waitFor(() => expect(seen.draws.size).toBe(2), SLOW_RUNNER)
    expect([...seen.draws.keys()].sort()).toEqual(['Bakery', 'Bike shop'])
    await draw('Bakery')
    await draw('Library')
    await draw('Bike shop')
    expect(await all).toEqual(['Bakery', 'Bike shop', 'Library'])
    expect(seen.started).toBe(2)
    expect(seen.log.filter((line) => line.endsWith('closes'))).toHaveLength(1)
    // The browser that was kept makes the next one.
    const next = made('Harbour')
    await draw('Harbour')
    expect(await next).toBe('Harbour')
    expect(seen.started).toBe(2)
  })

  it('do not touch each other: one that fails is told so, and the other is made', async () => {
    const [bakery, bikeShop] = [made('Bakery'), made('Bike shop')]
    const refused = expect(bakery).rejects.toMatchObject({ status: 500, message: 'The png export failed: The stage is empty.' })
    await draw('Bakery', new Error('page.evaluate: Error: The stage is empty.'))
    await refused
    await draw('Bike shop')
    expect(await bikeShop).toBe('Bike shop')
  })

  it('wait for a film, which is made alone', async () => {
    const film = made('Film', 'mp4')
    const picture = made('Bakery')
    await vi.waitFor(() => expect(seen.draws.has('Film')).toBe(true), SLOW_RUNNER)
    expect(seen.started).toBe(1)
    await draw('Film')
    expect(await film).toBe('Film')
    await draw('Bakery')
    expect(await picture).toBe('Bakery')
    expect(seen.log).toEqual(['browser 1 starts', 'browser 1 draws Film', 'browser 1 draws Bakery'])
  })

  it('leave no browser behind when the server closes', async () => {
    const all = Promise.all([made('Bakery'), made('Bike shop')])
    await draw('Bakery')
    await draw('Bike shop')
    await all
    await exporter.close()
    expect(seen.log.filter((line) => line.endsWith('closes'))).toHaveLength(seen.started)
  })
})
