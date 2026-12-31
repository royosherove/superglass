import { createHash } from 'node:crypto'
import { appendFileSync } from 'node:fs'
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { applyOps } from '../src/api/ops'
import { FILM_TICKS } from '../src/export/keptRecordingFilm'
import type { FilmTick } from '../src/export/keptRecordingFilm'
import { factoryDoc, scenario } from '../src/factory/engine/testkit'
import type { ArchDocument } from '../src/model/types'
import { Exporter, ExportError, EXPORT_WHATS } from './render'
import type { ExportedFile, ExportFormat, ExportRequestOptions, ExportWhat } from './render'
import { EXPORT_READY_MS, exportReady } from './testing/exportReady'

/**
 * `hover`, `pointer`, `canvasTools` and `labels` beside every export that is no film of a kept recording: one that is true,
 * or that is neither true nor false, is refused by its name in one sentence before a run is worked out or a page
 * is opened; one that is false asks nothing (`labels` beside a 3D model of the diagram is the text of the model
 * and goes to the page), and a call without them is answered as before. No Chromium is started: the browser
 * is a stand-in that keeps the job, and the line of runs counts what it works out.
 */

/** How many times a run was handed to the line of runs. */
const runs = vi.hoisted(() => ({ worked: 0 }))

vi.mock('../src/api', async (importOriginal) => {
  const real = await importOriginal<typeof import('../src/api')>()
  const workedOutInSlices = ((...asked: Parameters<typeof real.workedOutInSlices>) => {
    runs.worked += 1
    return real.workedOutInSlices(...asked)
  }) as typeof real.workedOutInSlices
  return { ...real, workedOutInSlices }
})

/** The stand-in of the page: the jobs that it was handed and how many pages were opened. */
const page = vi.hoisted(() => ({ jobs: [] as Array<Record<string, unknown>>, opened: 0 }))

vi.mock('playwright-core', () => {
  let laid: unknown
  const app = {
    useDoc: { getState: () => ({ setDocument: (doc: unknown) => void (laid = doc), doc: laid }) },
    bridge: { root: {}, camera: null },
    exportApi: { EXPORT_WHAT: {}, exportDiagram: async () => ({ blob: new Blob(['drawn']), filename: 'drawn' }) },
  }
  const standIn = {
    on: () => undefined,
    goto: async () => undefined,
    waitForFunction: async () => undefined,
    // A page is asked twice: for its fonts, and then, with the job, for the file.
    evaluate: async (inPage: (job: unknown) => Promise<unknown>, job?: Record<string, unknown>) => {
      if (job === undefined) return undefined
      page.jobs.push(job)
      // The stand-in has no stage to play a run on: a job of a run ends here, the same for every asker.
      if (job.run) throw new Error('The stand-in plays no run.')
      vi.stubGlobal('window', { __app: app })
      return inPage(job).finally(() => vi.unstubAllGlobals())
    },
  }
  const context = { newPage: async () => ((page.opened += 1), standIn), close: async () => undefined }
  return { chromium: { launch: async () => ({ newContext: async () => context, close: async () => undefined }) } }
})

/** A paper mill of three shapes with a scenario of an hour of load and one what-if. */
function paperMill(): ArchDocument {
  const doc = factoryDoc(
    [{ id: 'vat', role: 'source', every: 60 }, { id: 'press', takes: 90, workers: 2 }, { id: 'loft' }],
    [{ id: 'c1', from: 'vat', to: 'press' }, { id: 'c2', from: 'press', to: 'loft' }],
  )
  const flood = scenario({ id: 'flood', name: 'Spring flood', load: 'stream', clock: { lasts: 3600 }, whatIfs: [{ id: 'three', name: 'Three at the press', changes: [{ target: { node: 'press' }, set: { workers: 3 } }] }] })
  const named = { ...doc, name: 'Paper mill', factory: { ...doc.factory!, scenarios: [flood] } }
  // The one id that a new drawing makes up is written by hand, so that two runs of these rows export the same bytes.
  return JSON.parse(JSON.stringify(named).replaceAll(doc.groundLayerId, 'floor')) as ArchDocument
}

/** The drawing of every case but the one of a movie. */
const MILL = paperMill()
/** The mill with a movie of its run. */
const FILMED = applyOps(MILL, [{ op: 'setMovie', movie: 'Flood film', run: 'Spring flood', make: 'auto' }]).doc

/** What the exporter answers: the file, or the status and the sentence of the refusal (no status where the stand-in of the page ended the export). */
async function asked(format: string, options: ExportRequestOptions, doc: ArchDocument = MILL): Promise<{ status: number | null; says: string } | ExportedFile> {
  try {
    return await new Exporter({ appUrl: () => 'http://127.0.0.1:9' }).export(doc, format, options)
  } catch (error) {
    return { status: error instanceof ExportError ? error.status : null, says: (error as Error).message }
  }
}

/** The one sentence of each option that is true, to the letter. */
const REFUSED: Record<FilmTick, string> = {
  hover: '"options.hover" goes with the film of a kept recording alone: leave it out.',
  pointer: '"options.pointer" goes with the film of a kept recording alone: leave it out.',
  canvasTools: '"options.canvasTools" goes with the film of a kept recording alone: leave it out.',
  labels: '"options.labels" goes with the film of a kept recording and with a 3D model of the diagram alone: leave it out.',
}
/** The sentence of labels beside a picture that the page draws, which names the option that such a picture takes for its labels. */
const REFUSED_BESIDE_A_PICTURE = `${REFUSED.labels.slice(0, -1)}, or say how the labels of a picture are drawn with "options.labelMode".`
/** The pictures that the page draws, whatever they show: the job that it is handed differs with the way the labels are asked. */
const PICTURES: readonly ExportFormat[] = ['png', 'jpeg', 'webp']
/** The ways that the labels of a picture are asked. */
const LABEL_MODES = ['flat', 'billboard', 'document'] as const
const refusal = (tick: FilmTick, format: ExportFormat = 'md'): object => ({ status: 400, says: tick === 'labels' && PICTURES.includes(format) ? REFUSED_BESIDE_A_PICTURE : REFUSED[tick] })
const notTrueOrFalse = (tick: FilmTick): object => ({ status: 400, says: `"options.${tick}" must be true or false.` })

/** A text that no answer may say back: its letters and its digits are looked for apart. */
const MARK = `sluice${String.fromCodePoint(0x202e)}4471`
/** Values that are neither true nor false. */
const WRONG: readonly unknown[] = [null, MARK, 7, [true], { on: true }]
/** How many values each option is asked with: true, false and the wrong ones. */
const VALUES = 2 + WRONG.length

/** Every kind but the two that refuse an option in their own sentences, with each of its formats. */
const KINDS = (Object.keys(EXPORT_WHATS) as ExportWhat[]).filter((what) => what !== 'document' && what !== 'recording').flatMap((what) => EXPORT_WHATS[what].formats.map((format) => [what, format] as const))

/** Whether the export shows something for the option: `labels` is the text of a 3D model of the diagram. */
const shows = (what: ExportWhat, format: ExportFormat, tick: FilmTick): boolean => tick === 'labels' && what === 'diagram' && format === 'glb'

/** A word that names no kind of export. */
const NO_KIND: string = 'tale'

/** The keys standing and holding nothing, as code that calls the exporter may write them. */
const NOTHING = { hover: undefined, pointer: undefined, canvasTools: undefined, labels: undefined }

/** The texts and the drawings that are written with no browser, each with a run where it is of one. */
const WRITTEN: ReadonlyArray<readonly [string, ExportFormat, ExportRequestOptions]> = [
  ['the story', 'md', { what: 'story', scenario: 'Spring flood' }],
  ['the results', 'md', { what: 'results', scenario: 'Spring flood', whatIf: 'Three at the press' }],
  ['a trace of every piece of work', 'md', { what: 'trace', scenario: 'Spring flood' }],
  ['a trace of one piece of work', 'md', { what: 'trace', scenario: 'Spring flood', work: 'slowest' }],
  ['the factory', 'md', { what: 'factory' }],
  ['the bottleneck', 'md', { what: 'bottleneck', scenario: 'Spring flood' }],
  ['the diagram as svg', 'svg', {}],
  ['the diagram as json', 'json', {}],
]

/** The evidence of a day, for a builder who compares two commits: a line for each answer in the file that the variable names; nothing where it is not set. */
function keep(line: string): void {
  const file = process.env.TICKS_ROW_SUMS
  if (file) appendFileSync(file, `${line}\n`)
}
const sum = (bytes: Uint8Array): string => `${bytes.byteLength}\t${createHash('sha256').update(bytes).digest('hex').slice(0, 16)}`

beforeAll(exportReady, EXPORT_READY_MS)

beforeEach(() => {
  runs.worked = 0
  page.jobs.length = 0
  page.opened = 0
})

describe('an export without hover, pointer, canvasTools and labels', () => {
  it.each(WRITTEN)('answers with bytes, and the same bytes where the keys stand and hold nothing: %s', async (name, format, options) => {
    const plain = (await asked(format, options)) as ExportedFile
    expect(plain.bytes.byteLength).toBeGreaterThan(0)
    keep(`${name}\t${sum(plain.bytes)}`)
    expect(await asked(format, { ...options, ...NOTHING })).toEqual(plain)
    expect(page.opened).toBe(0)
  })

  it('hands a run of a text to the line of runs, which these rows count', async () => {
    await asked('md', { what: 'results', scenario: 'Spring flood' })
    expect(runs.worked).toBeGreaterThan(0)
  })

  it.each(['png', 'webm', 'glb'] as const)('hands the page the same job, field for field: the diagram as %s', async (format) => {
    for (const options of [{}, NOTHING]) {
      page.jobs.length = 0
      expect(await asked(format, options)).toMatchObject({ renderer: 'browser', bytes: new Uint8Array(Buffer.from('drawn')) })
      expect(page.jobs).toHaveLength(1)
      expect(Object.keys(page.jobs[0]).sort()).toEqual(['doc', 'focus', 'format', 'options', 'run', 'settle', 'view'])
      expect(page.jobs[0].options).toEqual({ framing: 'fit', layerIds: undefined })
      keep(`the job of the diagram as ${format}\t${Object.keys(page.jobs[0]).sort().join(',')}\t${JSON.stringify(page.jobs[0].options)}`)
    }
  })

  it('passes every other key that a kind does not know over, as before', async () => {
    const plain = await asked('md', { what: 'story', scenario: 'Spring flood' })
    expect(await asked('md', { what: 'story', scenario: 'Spring flood', wobble: true, Pointer: true, 'pointer ': 7, label: MARK })).toEqual(plain)
  })
})

describe('hover, pointer, canvasTools and labels beside an export that has nothing to show for them', () => {
  it('are asked of every kind in every format', () => {
    const asks = KINDS.flatMap(([what, format]) => FILM_TICKS.filter((tick) => !shows(what, format, tick)))
    keep(`cases of the walk\t${KINDS.length} kinds in a format\t${asks.length * VALUES} cases`)
    expect(KINDS.length).toBeGreaterThanOrEqual(27)
    expect(asks).toHaveLength(KINDS.length * FILM_TICKS.length - 1)
  })

  it.each(KINDS)('are refused by name where they are true or no true and no false, before a run or a page, and ask nothing where they are false: %s as %s', async (what, format) => {
    const ticks = FILM_TICKS.filter((one) => !shows(what, format, one))
    for (const tick of ticks) {
      expect(await asked(format, { what, scenario: 'Spring flood', [tick]: true }), tick).toEqual(refusal(tick, format))
      for (const value of WRONG) {
        const answer = await asked(format, { what, scenario: 'Spring flood', [tick]: value })
        expect(answer, `${tick} ${JSON.stringify(value)}`).toEqual(notTrueOrFalse(tick))
        expect(JSON.stringify(answer)).not.toMatch(/sluice|4471/)
      }
    }
    expect(page.opened).toBe(0)
    expect(runs.worked).toBe(0)
    // What the export answers with none of them, whether a file or a refusal of its own.
    const plain = await asked(format, { what, scenario: 'Spring flood' })
    for (const tick of ticks) expect(await asked(format, { what, scenario: 'Spring flood', [tick]: false }), tick).toEqual(plain)
  })

  it('names the first of the list that is not false where several stand', async () => {
    expect(await asked('md', { what: 'story', labels: true, pointer: false })).toEqual(refusal('labels'))
    expect(await asked('md', { what: 'story', canvasTools: true, pointer: true })).toEqual(refusal('pointer'))
    expect(await asked('md', { what: 'story', pointer: true, hover: true })).toEqual(refusal('hover'))
    expect(await asked('png', { labels: 7, canvasTools: MARK })).toEqual(notTrueOrFalse('canvasTools'))
    expect(await asked('png', { labels: 7, canvasTools: true })).toEqual(refusal('canvasTools'))
    expect(await asked('glb', { labels: true, canvasTools: true })).toEqual(refusal('canvasTools'))
    expect(await asked('glb', { labels: false, pointer: null })).toEqual(notTrueOrFalse('pointer'))
    expect(await asked('glb', { labels: 7, canvasTools: true })).toEqual(refusal('canvasTools'))
    expect(await asked('glb', { labels: 7, pointer: false })).toEqual(notTrueOrFalse('labels'))
  })

  it.each(PICTURES)('tells a picture that the page draws the option that it takes for its labels, which changes the drawing that the page is handed: %s', async (format) => {
    expect(await asked(format, { labels: true })).toEqual({ status: 400, says: REFUSED_BESIDE_A_PICTURE })
    const handed: string[] = []
    for (const labelMode of ['flat', 'billboard'] as const) {
      page.jobs.length = 0
      expect(await asked(format, { labels: false, labelMode })).toMatchObject({ renderer: 'browser' })
      handed.push(JSON.stringify(page.jobs[0]))
    }
    expect(handed[0]).not.toBe(handed[1])
  })

  it.each([
    ['the results', { what: 'results', scenario: 'Spring flood' }, MILL],
    ['a movie', { what: 'movie', second: 1 }, FILMED],
  ] as const)('tells a picture of a run the same, whose job for the page differs with the way the labels are asked: %s as png', async (_name, options, doc) => {
    expect(await asked('png', { ...options, labels: true }, doc)).toEqual({ status: 400, says: REFUSED_BESIDE_A_PICTURE })
    expect(page.opened).toBe(0)
    const handed: string[] = []
    for (const labelMode of ['flat', 'billboard'] as const) {
      page.jobs.length = 0
      // The stand-in keeps the job of a run and then ends the export.
      expect(await asked('png', { ...options, labels: false, labelMode }, doc)).toEqual({ status: 500, says: 'The png export failed: The stand-in plays no run.' })
      expect(page.jobs).toHaveLength(1)
      handed.push(JSON.stringify(page.jobs[0]))
    }
    expect(handed[0]).not.toBe(handed[1])
  })

  it('names no option of the labels beside a picture as svg, which is written in the same bytes however its labels are asked, and says so', async () => {
    expect(await asked('svg', { labels: true })).toEqual({ status: 400, says: REFUSED.labels })
    const plain = (await asked('svg', {})) as ExportedFile
    for (const labelMode of LABEL_MODES) {
      const written = (await asked('svg', { labelMode })) as ExportedFile
      keep(`the diagram as svg, labelMode ${labelMode}\t${sum(written.bytes)}`)
      expect(written).toEqual({ ...plain, said: expect.stringMatching(/^"options\.labelMode" changed nothing: /) })
    }
    expect(page.opened).toBe(0)
  })

  it('answers after the refusals that are read before the kind is known to take the format', async () => {
    expect(await asked('md', { what: NO_KIND as ExportWhat, pointer: true })).toMatchObject({ status: 400, says: expect.stringMatching(/^"options\.what" must be one of /) })
    expect(await asked('png', { what: 'trace', pointer: true })).toEqual({ status: 400, says: 'The trace is exported as md, not as png.' })
    expect(await asked('md', { what: 'story', script: [], labels: true })).toMatchObject({ status: 400, says: expect.stringMatching(/^A script \("options\.script"\) goes with the export of a recording/) })
    expect(await asked('md', { what: 'story', layer: 'Attic', pointer: true })).toMatchObject({ status: 400, says: expect.stringMatching(/^"options\.layer" "Attic" is not a layer/) })
  })

  it('answers before what is read of the kind itself', async () => {
    expect(await asked('md', { what: 'story', scenario: 'Dry summer', pointer: true })).toEqual(refusal('pointer'))
    expect(await asked('gif', { what: 'movie', scenario: 'Spring flood', canvasTools: true })).toEqual(refusal('canvasTools'))
    expect(await asked('png', { only: 'changes', labels: true })).toEqual(refusal('labels', 'png'))
  })

  it.each([true, false])('hands labels beside a 3D model of the diagram to the page as it was sent: %s', async (labels) => {
    expect(await asked('glb', { labels })).toMatchObject({ renderer: 'browser' })
    expect(page.jobs[0].options).toMatchObject({ labels })
  })

  it('refuses labels beside a 3D model of the diagram that is no true and no false, by its name and before a page', async () => {
    for (const value of [...WRONG, 'FALSE', 'true', 0, [false]]) {
      const answer = await asked('glb', { labels: value })
      expect(answer, JSON.stringify(value)).toEqual(notTrueOrFalse('labels'))
      expect(JSON.stringify(answer)).not.toMatch(/sluice|4471/)
    }
    expect(page.opened).toBe(0)
  })
})
