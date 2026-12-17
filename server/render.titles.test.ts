import { beforeEach, describe, expect, it, vi } from 'vitest'
import { applyOps } from '../src/api/ops'
import { createDocument } from '../src/model/defaults'
import { namesOnSlides } from '../src/testing/deckSlides'
import { Exporter, ExportError } from './render'
import type { ExportFormat, ExportRequestOptions } from './render'

/**
 * The titles of a deck are an option of a PowerPoint export of a diagram: `slideTitles: false` leaves out the
 * title slide and the title on each slide. A value that is not true or false is refused before anything is
 * made, and so is the option with a picture of the view, which stands on the title slide. No server and no
 * Chromium is started: the deck is made in Node, and the browser of a deck that the app makes is a stand-in
 * that keeps what its page was handed.
 */

/** What the exporter handed to the pages that it opened. */
const handed = vi.hoisted(() => ({ jobs: [] as Array<{ options: Record<string, unknown> }> }))

vi.mock('playwright-core', () => {
  const page = {
    on: () => undefined,
    goto: async () => undefined,
    waitForFunction: async () => undefined,
    // A page is asked twice: for its fonts, and then, with the job, for the file.
    evaluate: async (_inPage: unknown, job?: { options: Record<string, unknown> }) => {
      if (job === undefined) return undefined
      handed.jobs.push(job)
      return { base64: '', filename: 'deck' }
    },
  }
  const context = { newPage: async () => page, close: async () => undefined }
  return { chromium: { launch: async () => ({ newContext: async () => context, close: async () => undefined }) } }
})

beforeEach(() => {
  handed.jobs.length = 0
})

/** Two shapes and a connector with a label. */
const DRAWING = applyOps(createDocument('Titles'), [
  { op: 'addShape', id: 'a', label: 'Client' },
  { op: 'addShape', id: 'b', label: 'Server' },
  { op: 'connect', id: 'ab', from: 'a', to: 'b', label: 'asks' },
]).doc

/** What an exporter answers an ask for a file with: the sentence of its refusal, or the file. The usual exporter has no built app. */
async function asked(format: ExportFormat, options: object, exporter = new Exporter({ appUrl: () => null })): Promise<{ says: string; status: number } | { bytes: Uint8Array }> {
  try {
    return { bytes: (await exporter.export(DRAWING, format, options as ExportRequestOptions)).bytes }
  } catch (error) {
    if (error instanceof ExportError) return { says: error.message, status: error.status }
    throw error
  } finally {
    await exporter.close()
  }
}

const slidesAsked = async (options: object) => namesOnSlides(((await asked('pptx', options)) as { bytes: Uint8Array }).bytes)

describe('the titles of a deck that the server makes', () => {
  it('are left out with slideTitles false: one slide less, and the first slide is the drawing without its title', async () => {
    const [titled, without] = [await slidesAsked({}), await slidesAsked({ slideTitles: false })]
    expect(titled[1][0]).toBe('Title')
    expect(titled[1]).toEqual(expect.arrayContaining(['Client', 'Server']))
    expect(without).toEqual(titled.slice(1).map((names) => names.filter((name) => name !== 'Title')))
    expect(await slidesAsked({ slideTitles: true })).toEqual(titled)
  })

  it('are not read for a file that is no deck: an SVG asked with slideTitles false is the SVG without the option', async () => {
    const svg = async (options: object) => new TextDecoder().decode(((await asked('svg', { embedFont: false, ...options })) as { bytes: Uint8Array }).bytes)
    expect(await svg({ slideTitles: false })).toBe(await svg({}))
  })

  it('go to the page with a picture of the view where they are asked for by name', async () => {
    await asked('pptx', { slideTitles: true, includeView: true }, new Exporter({ appUrl: () => 'http://app.test' }))
    expect(handed.jobs.map((job) => job.options.includeView)).toEqual([true])
  })
})

describe('what the option of the titles refuses', () => {
  it.each([
    ['a text', 'no'],
    ['a number', 0],
    ['null', null],
    ['a list', [false]],
    ['an object', { titles: false }],
  ])('%s: a value that is not true or false, in one sentence that says nothing back, and no deck is made', async (_what, value) => {
    const refusal = { says: '"options.slideTitles" must be true or false.', status: 400 }
    expect(await asked('pptx', { slideTitles: value })).toEqual(refusal)
    expect(await asked('svg', { slideTitles: value })).toEqual(refusal)
    expect(await asked('pptx', { slideTitles: value, includeView: true }, new Exporter({ appUrl: () => 'http://app.test' }))).toEqual(refusal)
    expect(handed.jobs).toEqual([])
  })

  it('a deck without titles that is asked with a picture of the view: the page is handed nothing', async () => {
    expect(await asked('pptx', { slideTitles: false, includeView: true }, new Exporter({ appUrl: () => 'http://app.test' }))).toEqual({
      says: 'A deck without its title slide has no place for the picture of the view: leave "options.includeView" out, or "options.slideTitles".',
      status: 400,
    })
    expect(handed.jobs).toEqual([])
  })
})
