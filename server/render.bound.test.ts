import JSZip from 'jszip'
import { describe, expect, it } from 'vitest'
import { crowdedDocument } from '../src/export/flat/testDiagrams'
import { buildPptx, heldByDeck } from '../src/export/pptx'
import { formatCount } from '../src/factory/words'
import { createDocument, createEdge, createNode } from '../src/model/defaults'
import type { ArchDocument } from '../src/model/types'
import { loadSample, SAMPLES } from '../src/samples'
import { BICYCLE, LEGO_PERSON } from '../src/solid/testing/figures'
import { partsOf } from '../src/solid/testing/partsOf'
import { drawnWithinBound, EXPORT_DRAWS_AT_MOST, EXPORT_LAYS_OUT_AT_MOST_MS, EXPORT_PAINTS_AT_MOST_MS, Exporter, ExportError, laidOutWithinBound } from './render'
import type { ExportRequestOptions } from './render'

/**
 * The most that the server draws into an SVG or a deck: what is refused, in which sentence, and what still
 * passes. No server and no browser is started: the exporter is given no built app.
 */

const most = formatCount(EXPORT_DRAWS_AT_MOST)
const advice = 'Try one layer or one diagram inside it, or export it in the app.'

/** What an exporter answers an ask with: the refusal's status and sentence, or the file. */
async function asked(exporter: Exporter, doc: ArchDocument, format: string, options: ExportRequestOptions = {}): Promise<{ status: number; says: string } | { bytes: Uint8Array }> {
  try {
    return { bytes: (await exporter.export(doc, format, options)).bytes }
  } catch (error) {
    if (error instanceof ExportError) return { status: error.status, says: error.message }
    throw error
  }
}

/** How many shapes the drawing that holds too much has: few enough for a file to bring it. */
const SHAPES = EXPORT_DRAWS_AT_MOST / 5 + 1

/**
 * A drawing made from numbers that holds one thing more than the server draws: shapes in a row, each joined to
 * the next by a connector with three bend points.
 */
function holdsTooMuch(): ArchDocument {
  const doc = createDocument('Holds too much')
  for (let at = 0; at < SHAPES; at++) doc.nodes[`n_${at}`] = createNode({ id: `n_${at}`, layerId: doc.layers[0].id, x: at * 200, z: 0, label: `S${at}` })
  for (let at = 1; at < SHAPES; at++) {
    const bends = [50, 100, 150].map((along, i) => ({ x: (at - 1) * 200 + along, z: i === 1 ? -120 : 120 }))
    doc.edges[`e_${at}`] = { ...createEdge({ id: `e_${at}`, source: `n_${at - 1}`, target: `n_${at}` }), waypoints: bends }
  }
  return doc
}

/** A drawing that holds a ninth of what the server draws, and whose slides would draw more than it draws: every loop and connector stands on four pages or more. */
const drawsTooMuch = (): ArchDocument => crowdedDocument(3_000, 2_000)

describe('the one place that decides whether the server draws an SVG or a deck', () => {
  it.each(['svg', 'pptx'] as const)('passes a count of exactly the bound as %s', (kind) => {
    expect(() => drawnWithinBound(kind, EXPORT_DRAWS_AT_MOST, 'draws')).not.toThrow()
    expect(() => drawnWithinBound(kind, EXPORT_DRAWS_AT_MOST, 'holds')).not.toThrow()
    expect(() => drawnWithinBound(kind, 0, 'draws')).not.toThrow()
  })

  const over = formatCount(EXPORT_DRAWS_AT_MOST + 1)
  it.each([
    ['svg', 'draws', `This drawing is too large for the server to export as SVG: its picture would draw ${over} shapes and lines, and the server draws ${most} at the most. ${advice}`],
    ['pptx', 'draws', `This drawing is too large for the server to export as PowerPoint: its slides would draw ${over} shapes and lines, and the server draws ${most} at the most. ${advice}`],
    ['svg', 'holds', `This drawing is too large for the server to export as SVG: it holds ${over} shapes, lines and bend points, and the server draws ${most} at the most. ${advice}`],
    ['pptx', 'holds', `This drawing is too large for the server to export as PowerPoint: it holds ${over} shapes, lines and bend points, and the server draws ${most} at the most. ${advice}`],
  ] as const)('refuses the bound and one as %s (%s) with status 400 and one sentence', (kind, counted, sentence) => {
    let refusal: unknown
    try {
      drawnWithinBound(kind, EXPORT_DRAWS_AT_MOST + 1, counted)
    } catch (error) {
      refusal = error
    }
    expect(refusal).toBeInstanceOf(ExportError)
    expect((refusal as ExportError).status).toBe(400)
    expect((refusal as ExportError).message).toBe(sentence)
  })

  it('refuses a count that is no number', () => {
    expect(() => drawnWithinBound('svg', Number.NaN, 'draws')).toThrow(ExportError)
    expect(() => drawnWithinBound('pptx', Number.POSITIVE_INFINITY, 'draws')).toThrow(ExportError)
  })
})

describe('an SVG or a deck of a drawing that is past the bound, asked of the exporter', () => {
  it('refuses a drawing that holds more than the bound, as SVG and as a deck, before anything is built', async () => {
    const doc = holdsTooMuch()
    const holds = formatCount(EXPORT_DRAWS_AT_MOST + 1)
    const exporter = new Exporter({ appUrl: () => null })
    // The whole drawing as SVG and as a deck: neither is built.
    expect(await asked(exporter, doc, 'svg')).toEqual({ status: 400, says: `This drawing is too large for the server to export as SVG: it holds ${holds} shapes, lines and bend points, and the server draws ${most} at the most. ${advice}` })
    expect(await asked(exporter, doc, 'pptx')).toEqual({ status: 400, says: `This drawing is too large for the server to export as PowerPoint: it holds ${holds} shapes, lines and bend points, and the server draws ${most} at the most. ${advice}` })
  })

  it('refuses a deck whose slides would draw more than the bound though the drawing holds far less, and names nothing of the drawing', async () => {
    const doc = drawsTooMuch()
    expect(heldByDeck(doc)).toBeLessThan(EXPORT_DRAWS_AT_MOST / 5)
    const refused = await asked(new Exporter({ appUrl: () => null }), doc, 'pptx')
    if (!('says' in refused)) throw new Error('The deck was not refused.')
    expect(refused.status).toBe(400)
    const counted = /^This drawing is too large for the server to export as PowerPoint: its slides would draw ([0-9,]+) shapes and lines, and the server draws ([0-9,]+) at the most\. (.*)$/.exec(refused.says)
    expect(counted?.[2]).toBe(most)
    expect(counted?.[3]).toBe(advice)
    expect(Number(counted?.[1].replaceAll(',', ''))).toBeGreaterThan(EXPORT_DRAWS_AT_MOST)
    expect(refused.says).not.toContain(doc.name)
  })

  it('makes the deck of one layer of that drawing, and a small deck right after a refusal, with the same exporter', async () => {
    const doc = drawsTooMuch()
    const exporter = new Exporter({ appUrl: () => null })
    expect('says' in (await asked(exporter, doc, 'pptx'))).toBe(true)
    const layer = await asked(exporter, doc, 'pptx', { layer: doc.layers[0].id })
    if (!('bytes' in layer)) throw new Error(`One layer was refused: ${layer.says}`)
    const slides = Object.keys((await JSZip.loadAsync(layer.bytes)).files).filter((name) => /^ppt\/slides\/slide\d+\.xml$/.test(name))
    expect(slides.length).toBeGreaterThan(1)
    const small = await asked(exporter, loadSample(SAMPLES[0].id) as ArchDocument, 'pptx')
    // A .pptx is a zip archive.
    expect('bytes' in small && [...small.bytes.slice(0, 4)]).toEqual([0x50, 0x4b, 0x03, 0x04])
  })

  it('answers the JSON of a drawing that it does not draw', async () => {
    const answer = await asked(new Exporter({ appUrl: () => null }), holdsTooMuch(), 'json')
    if (!('bytes' in answer)) throw new Error(`The JSON was refused: ${answer.says}`)
    expect(Object.keys((JSON.parse(new TextDecoder().decode(answer.bytes)) as ArchDocument).nodes)).toHaveLength(SHAPES)
  })
})

describe('the one place that decides how long the server lays out an SVG or a deck', () => {
  const seconds = EXPORT_LAYS_OUT_AT_MOST_MS / 1000

  it.each(['svg', 'pptx'] as const)('passes work of exactly the bound as %s', (kind) => {
    expect(() => laidOutWithinBound(kind, EXPORT_LAYS_OUT_AT_MOST_MS)).not.toThrow()
    expect(() => laidOutWithinBound(kind, 0)).not.toThrow()
  })

  it.each([
    ['svg', `This drawing is too large for the server to export as SVG: laying out its picture took more than ${seconds} seconds of work, and the server stops there. ${advice}`],
    ['pptx', `This drawing is too large for the server to export as PowerPoint: laying out its slides took more than ${seconds} seconds of work, and the server stops there. ${advice}`],
  ] as const)('refuses one millisecond more as %s, in one sentence with the status of a refusal', (kind, says) => {
    let refused: unknown
    try {
      laidOutWithinBound(kind, EXPORT_LAYS_OUT_AT_MOST_MS + 1)
    } catch (error) {
      refused = error
    }
    expect(refused).toBeInstanceOf(ExportError)
    expect(refused).toMatchObject({ status: 400, message: says })
  })

  it('refuses work that is no number', () => {
    expect(() => laidOutWithinBound('svg', Number.NaN)).toThrow(ExportError)
  })

  it.each([
    ['svg', `This drawing is too large to export as SVG here: laying out its picture took more than ${seconds} seconds of work. Try one diagram inside it, or export it in the app.`],
    ['pptx', `This drawing is too large to export as PowerPoint here: laying out its slides took more than ${seconds} seconds of work. Try one diagram inside it, or export it in the app.`],
  ] as const)('refuses one millisecond more as %s with no server in its sentence, where a command lays out a file by itself', (kind, says) => {
    expect(() => laidOutWithinBound(kind, EXPORT_LAYS_OUT_AT_MOST_MS, true)).not.toThrow()
    let refused: unknown
    try {
      laidOutWithinBound(kind, EXPORT_LAYS_OUT_AT_MOST_MS + 1, true)
    } catch (error) {
      refused = error
    }
    expect(refused).toBeInstanceOf(ExportError)
    expect(refused).toMatchObject({ status: 400, message: says })
  })
})

describe('an SVG or a deck whose pages are not laid out within the bound, asked of the exporter', () => {
  /** A clock in the row's hand: it says the work done so far, and goes on by `step` at every reading. */
  function clockAt(at: number, step: number): { step: number; worked: () => number } {
    const clock = {
      step,
      worked: (): number => {
        const now = at
        at += clock.step
        return now
      },
    }
    return clock
  }
  const small = (): ArchDocument => loadSample(SAMPLES[0].id) as ArchDocument
  const PAST = EXPORT_LAYS_OUT_AT_MOST_MS + 1

  it.each([
    ['svg', 'laying out its picture took more than'],
    ['pptx', 'laying out its slides took more than'],
  ])('refuses a small drawing as %s when the work passes the bound while it is laid out', async (format, says) => {
    const refused = await asked(new Exporter({ appUrl: () => null, worked: clockAt(0, PAST).worked }), small(), format)
    expect(refused).toMatchObject({ status: 400 })
    expect('says' in refused && refused.says).toContain(says)
  })

  it('makes the small deck with the same exporter once the work stays within the bound', async () => {
    const clock = clockAt(0, PAST)
    const exporter = new Exporter({ appUrl: () => null, worked: clock.worked })
    expect('says' in (await asked(exporter, small(), 'pptx'))).toBe(true)
    clock.step = 0
    const deck = await asked(exporter, small(), 'pptx')
    expect('bytes' in deck && [...deck.bytes.slice(0, 4)]).toEqual([0x50, 0x4b, 0x03, 0x04])
  })

  it('counts the work from its first asking, whatever the process did before', async () => {
    const svg = await asked(new Exporter({ appUrl: () => null, worked: clockAt(1_000 * PAST, 0).worked }), small(), 'svg')
    expect('bytes' in svg).toBe(true)
  })

  /** A small drawing that waits for a picture before it is laid out as SVG: one of its shapes is made of parts. */
  function waitsForAPicture(): ArchDocument {
    const doc = createDocument('Waits for a picture')
    const layerId = doc.layers[0].id
    doc.nodes.dev = createNode({ id: 'dev', layerId, label: 'Dev', x: -300 })
    doc.nodes.lego = createNode({ id: 'lego', layerId, parts: partsOf(LEGO_PERSON) })
    doc.nodes.ops = createNode({ id: 'ops', layerId, label: 'Ops', x: 300 })
    doc.edges.e1 = createEdge({ id: 'e1', source: 'dev', target: 'lego' })
    doc.edges.e2 = createEdge({ id: 'e2', source: 'lego', target: 'ops' })
    return doc
  }

  /** What a neighbour works each time the thread is theirs: more than the bound. */
  const LEAP = 20_000

  /**
   * An ask beside a neighbour. The clock is the work of the whole process: whenever the ask waits and gives the
   * thread away, the neighbour works `LEAP` on it. The ask's own laying out works `own`, all of it right after
   * the laying out reads the clock for the first time: that is the first reading of a deck, and of an SVG the
   * first after the neighbour had the thread again, because an SVG paints its one picture before it is laid out
   * and waits for it. Answers what the ask was answered and how much the neighbour worked.
   */
  async function askedBesideANeighbour(doc: ArchDocument, format: string, own: number): Promise<{ answer: Awaited<ReturnType<typeof asked>>; neighbour: number }> {
    let work = 0
    let neighbour = 0
    let read = false
    let waiting = true
    // How many times the ask has read the clock after the neighbour had the thread, the first reading of all among them.
    let stretches = 0
    let theirs = true
    const turn = (): void => {
      if (!waiting) return
      work += LEAP
      neighbour += LEAP
      theirs = true
      setImmediate(turn)
    }
    const worked = (): number => {
      const now = work
      if (theirs) stretches++
      theirs = false
      if (read || stretches < (format === 'svg' ? 2 : 1)) return now
      work += own
      read = true
      return now
    }
    setImmediate(turn)
    try {
      const answer = await asked(new Exporter({ appUrl: () => null, worked }), doc, format)
      return { answer, neighbour }
    } finally {
      waiting = false
    }
  }

  it.each(['svg', 'pptx'])('makes a small drawing as %s though a neighbour works past the bound while it waits for its picture', async (format) => {
    const { answer, neighbour } = await askedBesideANeighbour(waitsForAPicture(), format, 0)
    expect(neighbour).toBeGreaterThan(EXPORT_LAYS_OUT_AT_MOST_MS)
    expect(answer).not.toHaveProperty('says')
    expect('bytes' in answer && answer.bytes.length).toBeGreaterThan(1_000)
  })

  it.each(['svg', 'pptx'])('passes exactly the bound of its own work as %s beside that neighbour', async (format) => {
    const { answer, neighbour } = await askedBesideANeighbour(waitsForAPicture(), format, EXPORT_LAYS_OUT_AT_MOST_MS)
    expect(neighbour).toBeGreaterThan(EXPORT_LAYS_OUT_AT_MOST_MS)
    expect(answer).not.toHaveProperty('says')
  })

  it.each([
    ['svg', 'laying out its picture took more than'],
    ['pptx', 'laying out its slides took more than'],
  ])('refuses one millisecond more of its own work as %s beside that neighbour', async (format, says) => {
    const { answer } = await askedBesideANeighbour(waitsForAPicture(), format, PAST)
    expect(answer).toMatchObject({ status: 400 })
    expect('says' in answer && answer.says).toContain(says)
  })

  it.each(['svg', 'pptx'])('makes a drawing of two figures as %s though a neighbour works past the bound of the painting in every wait for a picture', async (format) => {
    const doc = waitsForAPicture()
    doc.nodes.bicycle = createNode({ id: 'bicycle', layerId: doc.layers[0].id, parts: partsOf(BICYCLE), x: 600 })
    const { answer, neighbour } = await askedBesideANeighbour(doc, format, 0)
    expect(neighbour).toBeGreaterThan(EXPORT_PAINTS_AT_MOST_MS)
    expect(answer).not.toHaveProperty('says')
    expect('bytes' in answer && answer.bytes.length).toBeGreaterThan(1_000)
  })

  it('answers the JSON of a drawing with the work past the bound', async () => {
    const answer = await asked(new Exporter({ appUrl: () => null, worked: clockAt(0, PAST).worked }), small(), 'json')
    expect('bytes' in answer).toBe(true)
  })

  it('refuses a drawing that holds too much by what it holds, before the work is asked', async () => {
    const refused = await asked(new Exporter({ appUrl: () => null, worked: clockAt(0, PAST).worked }), holdsTooMuch(), 'pptx')
    expect('says' in refused && refused.says).toContain('it holds')
  })
})

describe('the examples of the app, each as a deck with every option at its default', () => {
  /** What the slides of a deck would draw: the deck says its count and no slide is made. */
  async function slidesDraw(doc: ArchDocument): Promise<number> {
    const counted = new Error('counted')
    let drawn = -1
    await buildPptx(doc, {
      beforeDrawing: (count) => {
        drawn = count
        throw counted
      },
    }).catch((error: unknown) => {
      if (error !== counted) throw error
    })
    return drawn
  }

  it('each count under a tenth of the bound', async () => {
    const counts: Record<string, number> = {}
    for (const sample of SAMPLES) counts[sample.id] = await slidesDraw(loadSample(sample.id) as ArchDocument)
    const heavy = Object.entries(counts).filter(([, drawn]) => drawn < 1 || drawn >= EXPORT_DRAWS_AT_MOST / 10)
    expect(heavy).toEqual([])
    expect(Object.keys(counts).length).toBeGreaterThan(10)
  }, 60_000)
})
