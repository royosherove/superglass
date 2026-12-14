import { beforeEach, describe, expect, it, vi } from 'vitest'
import { applyOps } from '../src/api/ops'
import { show } from '../src/api/fields'
import { createDocument } from '../src/model/defaults'
import { A_MEGABYTE, EVERY_KIND_OF_LETTER, fontsOfDeck, NO_FONT_NAMES } from '../src/testing/deckFonts'
import { Exporter, ExportError } from './render'
import type { ExportRequestOptions } from './render'

/**
 * The font of a deck is an option of a PowerPoint export: `fontFace` sets all its text, and a value that is no
 * font name is refused before anything is made. No server and no Chromium is started: the deck is made in
 * Node, and the browser of a deck that the app makes is a stand-in that keeps what its page was handed.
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
const DRAWING = applyOps(createDocument('Fonts'), [
  { op: 'addShape', id: 'a', label: 'Client' },
  { op: 'addShape', id: 'b', label: 'Server' },
  { op: 'connect', id: 'ab', from: 'a', to: 'b', label: 'asks' },
]).doc

/** What an exporter answers an ask for a deck with: the sentence of its refusal, or the file. The usual exporter has no built app. */
async function deckAsked(options: object, exporter = new Exporter({ appUrl: () => null })): Promise<{ says: string; status: number } | { bytes: Uint8Array }> {
  try {
    return { bytes: (await exporter.export(DRAWING, 'pptx', options as ExportRequestOptions)).bytes }
  } catch (error) {
    if (error instanceof ExportError) return { says: error.message, status: error.status }
    throw error
  } finally {
    await exporter.close()
  }
}

const fontsAsked = async (options: object) => fontsOfDeck(((await deckAsked(options)) as { bytes: Uint8Array }).bytes)

const refused = (said: string): string =>
  `"options.fontFace" must be the name of a font, such as "Calibri" or "Segoe UI": the letters A to Z, digits, blanks, hyphens, underscores and full stops, a letter or a digit first, 64 at the most; got ${said}.`

describe('the font of a deck that the server makes', () => {
  it('is Arial Narrow in every run of text and in the theme where none is asked for', async () => {
    const deck = await fontsAsked({})
    expect(deck.runs.length).toBeGreaterThan(0)
    expect(new Set(deck.runs)).toEqual(new Set(['Arial Narrow']))
    expect(deck.theme).toEqual(['Arial Narrow', 'Arial Narrow'])
  })

  it('is the font that was asked for, in as many runs, and Arial Narrow is named nowhere', async () => {
    const deck = await fontsAsked({ fontFace: 'Calibri' })
    expect(deck.runs).toEqual((await fontsAsked({})).runs.map(() => 'Calibri'))
    expect(deck.theme).toEqual(['Calibri', 'Calibri'])
    expect(deck.whole).not.toContain('Arial Narrow')
  })

  it.each([EVERY_KIND_OF_LETTER, 'a'.repeat(64)])('"%s" is written to the letter, without the blanks at its ends', async (name) => {
    const deck = await fontsAsked({ fontFace: `  ${name} ` })
    expect(new Set(deck.runs)).toEqual(new Set([name]))
    expect(deck.theme).toEqual([name, name])
  })

  it('is handed to the page of a deck that the app makes', async () => {
    await deckAsked({ fontFace: 'Calibri', includeView: true }, new Exporter({ appUrl: () => 'http://app.test' }))
    expect(handed.jobs.map((job) => job.options.fontFace)).toEqual(['Calibri'])
  })
})

describe('a value that is no font name', () => {
  it.each(NO_FONT_NAMES)('%s: is refused in one sentence, and no deck is made', async (_what, value) => {
    expect(await deckAsked({ fontFace: value })).toEqual({ says: refused(show(value)), status: 400 })
  })

  it('is said back short and on one line: a megabyte with a line break and an escape comes back as sixty units', async () => {
    expect(await deckAsked({ fontFace: A_MEGABYTE })).toMatchObject({ says: refused(`"Qzx\\n\\u001b[2J${'x'.repeat(52)}…"`) })
    expect(await deckAsked({ fontFace: 12 })).toMatchObject({ says: refused('12') })
  })

  it('is refused before the app is asked for a deck: an exporter with no built app says the sentence of the font', async () => {
    expect(await deckAsked({ fontFace: 'Cali,bri', includeView: true })).toEqual({ says: refused('"Cali,bri"'), status: 400 })
    expect(await deckAsked({ fontFace: 'Cali,bri', what: 'story' })).toMatchObject({ status: 400 })
    expect(handed.jobs).toEqual([])
  })
})
