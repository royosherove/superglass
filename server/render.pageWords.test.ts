import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createDocument } from '../src/model/defaults'
import { Exporter, ExportError } from './render'

/**
 * How much of what the page says goes into an answer of the exporter: its own sentence whole up to 400 letters,
 * and a longer one cut there, after a whole word where one ends near, with the mark of a cut. No Chromium is
 * started: the browser is a stand-in whose page refuses, throws or never starts, in the words of a row.
 */

const page = vi.hoisted(() => ({ refuses: undefined as { says: unknown; status: number } | undefined, throws: undefined as Error | undefined, neverStarts: undefined as string | undefined }))

vi.mock('playwright-core', () => {
  const newPage = async (): Promise<unknown> => {
    let fault: (error: Error) => void = () => undefined
    return {
      on: (_event: string, listener: (error: Error) => void) => void (fault = listener),
      goto: async () => undefined,
      waitForFunction: async () => {
        if (page.neverStarts === undefined) return
        fault(new Error(page.neverStarts))
        throw new Error('page.waitForFunction: Timeout 45000ms exceeded.')
      },
      // A page is asked twice: for its fonts, and then, with the job, for the file.
      evaluate: async (_inPage: unknown, job?: unknown) => {
        if (job === undefined) return undefined
        if (page.throws) throw page.throws
        return { refused: page.refuses }
      },
    }
  }
  return { chromium: { launch: async () => ({ newContext: async () => ({ newPage, close: async () => undefined }), close: async () => undefined }) } }
})

beforeEach(() => {
  page.refuses = undefined
  page.throws = undefined
  page.neverStarts = undefined
})

let exporter: Exporter | undefined
afterEach(() => exporter?.close())

/** The refusal of a picture: its status and its sentence. */
async function refused(): Promise<{ status: number; says: string }> {
  exporter = new Exporter({ appUrl: () => 'http://127.0.0.1:9' })
  const error: unknown = await exporter.export(createDocument('Lock gates'), 'png').catch((failure: unknown) => failure)
  if (!(error instanceof ExportError)) throw error
  return { status: error.status, says: error.message }
}

const words = (count: number): string => Array.from({ length: count }, () => 'sluice').join(' ')
/** A sentence of 7,004 letters, and what an answer holds of it: 57 whole words and the mark of the cut. */
const LONG = `${words(1000)} gate`
const CUT = `${words(57)}\u2026`
const FAULT = 'The png export failed: '

describe('what the page says, in an answer of the exporter', () => {
  it('is whole where it is 400 letters, with the kind that it bears', async () => {
    const says = `${words(57)} g`
    expect(says).toHaveLength(400)
    page.refuses = { says, status: 404 }
    expect(await refused()).toEqual({ status: 404, says })
  })

  it('is cut after a whole word where it is longer, and keeps the kind that it bears', async () => {
    page.refuses = { says: LONG, status: 404 }
    expect(await refused()).toEqual({ status: 404, says: CUT })
  })

  it('is cut in a refusal of no kind that the server takes, and in one of several lines', async () => {
    page.refuses = { says: LONG, status: 500 }
    expect(await refused()).toEqual({ status: 500, says: `${FAULT}${CUT}` })
    page.refuses = { says: `${LONG}\nmore`, status: 404 }
    expect(await refused()).toEqual({ status: 500, says: `${FAULT}${CUT}` })
  })

  it('is cut where the page throws it: the name of the call in front of it is not counted', async () => {
    page.throws = new Error(`page.evaluate: Error: ${LONG}`)
    expect(await refused()).toEqual({ status: 500, says: `${FAULT}${CUT}` })
    const whole = `${words(57)} g`
    page.throws = new Error(`page.evaluate: Error: ${whole}`)
    expect(await refused()).toEqual({ status: 500, says: `${FAULT}${whole}` })
  })

  it('is cut where the page did not start', async () => {
    page.neverStarts = LONG
    expect(await refused()).toEqual({ status: 500, says: `The web app did not start in headless Chromium: ${CUT}` })
  })

  it('is cut inside a word where none ends near, with no half of a pair at its end', async () => {
    page.refuses = { says: 'x'.repeat(5000), status: 400 }
    expect(await refused()).toEqual({ status: 400, says: `${'x'.repeat(399)}\u2026` })
    page.refuses = { says: `at ${'x'.repeat(5000)}`, status: 400 }
    expect(await refused()).toEqual({ status: 400, says: `at ${'x'.repeat(396)}\u2026` })
    page.refuses = { says: String.fromCodePoint(0x1f6a2).repeat(1000), status: 400 }
    expect(await refused()).toEqual({ status: 400, says: `${String.fromCodePoint(0x1f6a2).repeat(199)}\u2026` })
  })
})
