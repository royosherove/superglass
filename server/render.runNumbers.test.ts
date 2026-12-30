import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createFromOps } from '../src/api/ops'
import type { ArchDocument } from '../src/model/types'
import { Exporter } from './render'
import type { ExportFormat, ExportRequestOptions } from './render'

/**
 * A story asked without the numbers of its run. Held without Chromium: the browser is a stand-in that keeps the
 * job it was handed and runs the exporter's own function against a stand-in of the app's window.
 */

// `older`: the page is of a build whose handle does not know the option.
const page = vi.hoisted(() => ({ jobs: [] as Array<Record<string, unknown>>, calls: [] as string[], failed: [] as string[], older: false }))

vi.mock('playwright-core', () => {
  const older = { useDoc: { getState: () => ({ setDocument: () => void page.calls.push('setDocument') }) }, useUI: { getState: () => ({ setNames: () => undefined }) } }
  const app = { ...older, showRunNumbers: (on: boolean) => void page.calls.push(`showRunNumbers(${on})`) }
  const standIn = {
    on: () => undefined,
    goto: async () => undefined,
    waitForFunction: async () => undefined,
    evaluate: async (inPage: (job: unknown) => Promise<unknown>, job?: Record<string, unknown>) => {
      if (job === undefined) return undefined
      page.jobs.push(job)
      vi.stubGlobal('window', { __app: page.older ? older : app })
      await inPage(job).catch((error: Error) => void page.failed.push(error.message))
      vi.unstubAllGlobals()
      return { base64: '', filename: 'picture' }
    },
  }
  const context = { newPage: async () => standIn, close: async () => undefined }
  return { chromium: { launch: async () => ({ newContext: async () => context, close: async () => undefined }) } }
})

const shop = (): ArchDocument =>
  createFromOps('Bicycle shop', [
    { op: 'addShape', id: 'rider', label: 'Rider', concept: 'user', position: { x: 0, z: 0 } },
    { op: 'addShape', id: 'bench', label: 'Work bench', concept: 'service', position: { x: 320, z: 0 } },
    { op: 'connect', id: 'card', from: 'rider', to: 'bench', label: 'job card' },
    { op: 'setScenario', scenario: 'A bike comes in', load: 'stream', steps: [{ hop: 'card', say: 'A bike comes in.' }] },
  ]).doc

async function made(format: ExportFormat, options: ExportRequestOptions) {
  const exporter = new Exporter({ appUrl: () => 'http://app.test' })
  return exporter.export(shop(), format, options).finally(() => exporter.close())
}

beforeEach(() => {
  page.jobs.length = 0
  page.calls.length = 0
  page.failed.length = 0
  page.older = false
})

describe('"options.runNumbers" is false', () => {
  it('a picture of a step has the page let the numbers go before the document is laid, and hands the option to nothing else', async () => {
    await made('png', { beat: 0, runNumbers: false })
    expect(page.jobs[0].runNumbers).toBe(false)
    expect(page.jobs[0].options).not.toHaveProperty('runNumbers')
    expect(page.calls).toEqual(['showRunNumbers(false)', 'setDocument'])
  })

  it.each<[string, ExportFormat, ExportRequestOptions]>([
    ['the numbers are asked for', 'png', { beat: 0, runNumbers: true }],
    ['nothing is said of them', 'png', { beat: 0 }],
    ['a picture of a diagram shows no run', 'png', { runNumbers: false }],
  ])('the page is asked nothing where %s', async (_why, format, options) => {
    await made(format, options)
    expect(page.jobs[0]).not.toHaveProperty('runNumbers')
    expect(page.jobs[0].options).not.toHaveProperty('runNumbers')
    expect(page.calls).toEqual(['setDocument'])
  })

  it('a page of an older build says that it cannot, and hands back no picture with the numbers', async () => {
    page.older = true
    await made('png', { beat: 0, runNumbers: false })
    expect(page.failed.join()).toContain('This build of the web app cannot leave the numbers of a run out.')
    expect(page.calls).toEqual([])
  })

  it('the Markdown of a story keeps its captions and says no time, no cost and not how it went', async () => {
    const words = async (options: ExportRequestOptions): Promise<string> => new TextDecoder().decode((await made('md', { what: 'story', ...options })).bytes)
    const [whole, plain] = [await words({}), await words({ runNumbers: false })]
    expect(whole).toContain('How it went')
    for (const text of [whole, plain]) expect(text).toContain('A bike comes in. (Rider to Work bench)')
    expect(plain).not.toMatch(/How it went|Starts |\$|\d\d:\d\d/)
  })

  it.each<[string, ExportFormat, ExportRequestOptions]>([
    ['results', 'md', { what: 'results' }],
    ['a trace', 'md', { what: 'trace' }],
    ['a bottleneck', 'md', { what: 'bottleneck' }],
    ['a picture of the load', 'png', { part: 'load', time: 60 }],
  ])('%s is refused with it, in one sentence', async (_what, format, options) => {
    await expect(made(format, { ...options, runNumbers: false })).rejects.toThrow('"options.runNumbers" is of a story')
    expect(page.jobs).toEqual([])
  })

  it.each(['no', 0, null])('%s is no yes or no', async (value) => {
    await expect(made('md', { what: 'story', runNumbers: value as unknown as boolean })).rejects.toThrow(/^"options\.runNumbers" must be true or false\.$/)
  })
})
