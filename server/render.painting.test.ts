import { beforeEach, describe, expect, it, vi } from 'vitest'
import { encodePng } from '../src/export/flat/artRaster'
import { figure, shapeOf } from '../src/export/flat/figures.testkit'
import { formatCount } from '../src/factory/words'
import { createDocument, createNode } from '../src/model/defaults'
import type { ArchDocument } from '../src/model/types'
import { BICYCLE, LEGO_PERSON } from '../src/solid/testing/figures'
import { EXPORT_PAINTS_AT_MOST_MS, Exporter, ExportError, paintedWithinBound } from './render'

/**
 * The most that the server works on painting the pictures of shapes made of parts for an SVG or a deck: what is
 * refused, in which sentence, and what still passes. No server and no browser is started, and no row waits on
 * a real clock: the exporter is given no built app and a clock of the row's own.
 */

vi.mock('../src/export/flat/artRaster', async (original) => {
  const real = await original<typeof import('../src/export/flat/artRaster')>()
  return { ...real, encodePng: vi.fn(real.encodePng) }
})

/** How many PNGs were written so far. */
const written = (): number => vi.mocked(encodePng).mock.calls.length
beforeEach(() => {
  vi.mocked(encodePng).mockClear()
})

const KINDS = [
  ['svg', 'SVG'],
  ['pptx', 'PowerPoint'],
] as const
const took = `drawing the pictures of its shapes made of parts took more than ${formatCount(EXPORT_PAINTS_AT_MOST_MS / 1000)} seconds of work`
const advice = 'Try one layer or one diagram inside it, or export it in the app.'
/** The sentence of the refusal: of a server, and of a command that exports a file by itself. */
const refusal = (name: string, alone = false): string =>
  alone ? `This drawing is too large to export as ${name} here: ${took}. ${advice}` : `This drawing is too large for the server to export as ${name}: ${took}, and the server stops there. ${advice}`
const PAST = EXPORT_PAINTS_AT_MOST_MS + 1

describe('the one place that decides whether the server goes on painting the pictures of an SVG or a deck', () => {
  it.each(KINDS)('passes exactly the bound as %s, with a server and with none', (kind) => {
    expect(() => paintedWithinBound(kind, EXPORT_PAINTS_AT_MOST_MS)).not.toThrow()
    expect(() => paintedWithinBound(kind, EXPORT_PAINTS_AT_MOST_MS, true)).not.toThrow()
    expect(() => paintedWithinBound(kind, 0)).not.toThrow()
  })

  it.each(KINDS)('refuses one millisecond more as %s, in one sentence', (kind, name) => {
    let refused: unknown
    try {
      paintedWithinBound(kind, PAST)
    } catch (error) {
      refused = error
    }
    expect(refused).toBeInstanceOf(ExportError)
    expect(refused).toMatchObject({ status: 400, message: refusal(name) })
  })

  it.each(KINDS)('refuses one millisecond more as %s with no server in its sentence, where a command exports a file by itself', (kind, name) => {
    let refused: unknown
    try {
      paintedWithinBound(kind, PAST, true)
    } catch (error) {
      refused = error
    }
    expect(refused).toBeInstanceOf(ExportError)
    expect(refused).toMatchObject({ status: 400, message: refusal(name, true) })
  })

  it('refuses work that is no number', () => {
    expect(() => paintedWithinBound('svg', Number.NaN)).toThrow(refusal('SVG'))
    expect(() => paintedWithinBound('pptx', Number.NaN, true)).toThrow(refusal('PowerPoint', true))
  })
})

describe('an SVG or a deck whose pictures of shapes made of parts are not painted within the bound, asked of the exporter', () => {
  /** What an exporter answers an ask with: the refusal's status and sentence, or the file. */
  async function asked(exporter: Exporter, doc: ArchDocument, format: string): Promise<{ status: number; says: string } | { bytes: Uint8Array }> {
    try {
      return { bytes: (await exporter.export(doc, format)).bytes }
    } catch (error) {
      if (error instanceof ExportError) return { status: error.status, says: error.message }
      throw error
    }
  }

  /**
   * A clock in the row's hand: it stands still but for `own` of work, all of it done right after the first reading
   * that follows the writing of the first PNG, which is the painter's as it begins the second picture. A deck is
   * laid out before its first picture and an SVG after its last: the laying out of neither works at all.
   */
  function worksOnTheSecondPicture(own: number): () => number {
    let work = 0
    let done = false
    return () => {
      const now = work
      if (!done && written() > 0) {
        work += own
        done = true
      }
      return now
    }
  }

  /** A drawing of three different figures and a plain shape: the person first, then the bicycle. */
  function threeFigures(): ArchDocument {
    const doc = createDocument('Three figures')
    const layerId = doc.layers[0].id
    doc.nodes.person = shapeOf('person', layerId, LEGO_PERSON)
    doc.nodes.bicycle = { ...shapeOf('bicycle', layerId, BICYCLE), position: { x: 300, z: 0 } }
    doc.nodes.other = { ...shapeOf('other', layerId, figure(800)), position: { x: 600, z: 0 } }
    doc.nodes.plain = createNode({ id: 'plain', layerId, label: 'Plain', x: 900 })
    return doc
  }

  /** A small drawing with the bicycle alone. */
  function small(): ArchDocument {
    const doc = createDocument('Small')
    doc.nodes.bicycle = shapeOf('bicycle', doc.layers[0].id, BICYCLE)
    return doc
  }

  it.each(KINDS)('refuses a drawing of three figures as %s when its painting works past the bound, and writes fewer pictures than it has', async (kind, name) => {
    const exporter = new Exporter({ appUrl: () => null, worked: worksOnTheSecondPicture(PAST) })
    expect(await asked(exporter, threeFigures(), kind)).toEqual({ status: 400, says: refusal(name) })
    expect(written()).toBe(1)
  })

  it.each(KINDS)('makes it as %s when its painting works exactly the bound', async (kind) => {
    const exporter = new Exporter({ appUrl: () => null, worked: worksOnTheSecondPicture(EXPORT_PAINTS_AT_MOST_MS) })
    expect(await asked(exporter, threeFigures(), kind)).toHaveProperty('bytes')
    expect(written()).toBe(3)
  })

  it.each(KINDS)('says it as %s with no server in the sentence, where a command exports a file by itself', async (kind, name) => {
    const alone = new Exporter({ appUrl: () => null, alone: true, worked: worksOnTheSecondPicture(PAST) })
    expect(await asked(alone, threeFigures(), kind)).toEqual({ status: 400, says: refusal(name, true) })
  })

  it('makes a small drawing of the figure that was stopped with the same exporter, to the letter of one that never was stopped', async () => {
    const exporter = new Exporter({ appUrl: () => null, worked: worksOnTheSecondPicture(PAST) })
    expect(await asked(exporter, threeFigures(), 'svg')).toHaveProperty('status', 400)
    const doc = small()
    const after = await asked(exporter, doc, 'svg')
    const never = await asked(new Exporter({ appUrl: () => null }), doc, 'svg')
    expect('bytes' in after && new TextDecoder().decode(after.bytes)).toContain('<image ')
    expect('bytes' in after && 'bytes' in never && new TextDecoder().decode(after.bytes) === new TextDecoder().decode(never.bytes)).toBe(true)
  })
})
