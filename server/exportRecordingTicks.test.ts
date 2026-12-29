import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { createDocument } from '../src/model/defaults'
import { FILM_TICKS } from '../src/export/keptRecordingFilm'
import { videoHolds } from '../src/ui/record/recordWords'
import { keepTake } from './recordings'
import type { ListedTake } from './recordings'
import { Exporter, ExportError } from './render'
import type { ExportedFile, ExportRequestOptions, ExporterOptions } from './render'
import { EXPORT_READY_MS, exportReady } from './testing/exportReady'

/**
 * The ticks of the film of a kept recording by the server's export (`hover`, `pointer`, `canvasTools` and `labels`
 * beside `what: "recording"` as mp4, gif or webm): which reach the page, each refusal before the folder is looked at
 * and before a page is opened, and what the answer says of a tick that the recording does not hold. No Chromium
 * is started: the browser is a stand-in that keeps the job and runs the exporter's own function against a
 * stand-in of the app's window, whose handle says which ticks its build takes and what it says back.
 */

/** How often the folder of recordings was looked at. */
const folder = vi.hoisted(() => ({ lookedAt: 0 }))

vi.mock('./recordings', async (importOriginal) => {
  const real = await importOriginal<typeof import('./recordings')>()
  const listTakes: typeof real.listTakes = (...asked) => {
    folder.lookedAt += 1
    return real.listTakes(...asked)
  }
  return { ...real, listTakes }
})

/** The stand-in of the page: the jobs it was handed, how the film was asked, how many pages were opened; `takes`: the ticks that its build says it takes, none at all in a build from before the ticks, and an error where asking for them throws it; `read`: how often they were asked for; `saysBack`: what it says beside the film that the recording does not hold. */
const page = vi.hoisted(() => ({ jobs: [] as Array<Record<string, unknown>>, filmed: [] as unknown[][], drawn: [] as string[], opened: 0, takes: undefined as unknown, read: 0, saysBack: [] as unknown }))

vi.mock('playwright-core', () => {
  let laid: unknown
  const app = {
    useDoc: { getState: () => ({ setDocument: (doc: unknown) => void (laid = doc), doc: laid }) },
    bridge: { root: {}, camera: null },
    exportApi: {
      EXPORT_WHAT: {},
      exportDiagram: async (format: string) => (page.drawn.push(format), { blob: new Blob(['drawn']), filename: 'drawn' }),
      get FILM_TICKS() {
        page.read += 1
        if (page.takes instanceof Error) throw page.takes
        return page.takes
      },
      filmOfKeptRecording: async (...asked: unknown[]) => {
        page.filmed.push(asked)
        return asked.length < 3 ? new Blob(['canvas']) : { film: new Blob(['ticked']), notRecorded: page.saysBack }
      },
    },
  }
  const standIn = {
    on: () => undefined,
    goto: async () => undefined,
    waitForFunction: async () => undefined,
    // A page is asked twice: for its fonts, and then, with the job, for the file.
    evaluate: async (inPage: (job: unknown) => Promise<unknown>, job?: Record<string, unknown>) => {
      if (job === undefined) return undefined
      page.jobs.push(job)
      vi.stubGlobal('window', { __app: app })
      return inPage(job).finally(() => vi.unstubAllGlobals())
    },
  }
  const context = { newPage: async () => ((page.opened += 1), standIn), close: async () => undefined }
  return { chromium: { launch: async () => ({ newContext: async () => context, close: async () => undefined }) } }
})

const root = mkdtempSync(path.join(tmpdir(), 'export-recording-ticks-'))
const dir = path.join(root, 'ws')
const DRAWING = 'Tide mill'
const TICKS = ['hover', 'pointer', 'canvasTools', 'labels'] as const
type Tick = (typeof TICKS)[number]

/** Every set of the ticks that are off where they are left out, of one at the least, in the order of the list. */
const SETS: Tick[][] = [['pointer'], ['canvasTools'], ['labels'], ['pointer', 'canvasTools'], ['pointer', 'labels'], ['canvasTools', 'labels'], ['pointer', 'canvasTools', 'labels']]
/** The same sets, each without the hover and with it, and the hover alone. */
const SETS_AND_HOVER: Tick[][] = [['hover'], ...SETS, ...SETS.map((ticks): Tick[] => ['hover', ...ticks])]
/** What a build from before the hover takes. */
const BEFORE_THE_HOVER = ['pointer', 'canvasTools', 'labels']

/** The one recording that the folder keeps of the drawing. */
let kept: ListedTake
/** The sentence of the answer that names it. */
let NAMED: string

beforeAll(async () => {
  mkdirSync(dir)
  const listed = keepTake(dir, new Uint8Array(2048), { name: DRAWING, made: '2026-03-04T05:06:00.000Z', ms: 4200 })
  if (typeof listed === 'string') throw new Error(`The recording was not kept: ${listed}.`)
  kept = listed
  NAMED = `The film is of the recording ${kept.take}, made 2026-03-04T05:06:00.000Z, 4.2 s.`
  await exportReady()
}, EXPORT_READY_MS)

afterAll(() => rmSync(root, { recursive: true, force: true }))

beforeEach(() => {
  folder.lookedAt = 0
  page.jobs.length = 0
  page.filmed.length = 0
  page.drawn.length = 0
  page.opened = 0
  page.takes = FILM_TICKS
  page.read = 0
  page.saysBack = []
})

/** An exporter of a server on the workspace of these cases that answers this computer alone; its browser is the stand-in. */
const BUILT: ExporterOptions = { appUrl: () => 'http://127.0.0.1:9', files: dir, thisComputerOnly: true }

/** What the exporter answers: the file, or the refusal's status and sentence. */
async function asked(format: string, options: ExportRequestOptions): Promise<{ status: number; says: string } | ExportedFile> {
  try {
    return await new Exporter(BUILT).export(createDocument(DRAWING), format, options)
  } catch (error) {
    if (error instanceof ExportError) return { status: error.status, says: error.message }
    throw error
  }
}

/** Every tick asked true by its name. */
const ALL_ON = { hover: true, pointer: true, canvasTools: true, labels: true }
const on = (ticks: readonly Tick[]): Record<string, boolean> => Object.fromEntries(ticks.map((tick) => [tick, true]))
const film = (said: string, bytes = 'ticked'): object => ({ bytes: new Uint8Array(Buffer.from(bytes)), mime: 'image/gif', filename: 'Tide mill.gif', renderer: 'browser', said })

/** The job and the call of a film that was asked nothing: what a server from before the ticks hands the page, field for field. */
function expectTheJobOfNoTick(): void {
  expect(page.jobs).toHaveLength(1)
  expect(Object.keys(page.jobs[0]).sort()).toEqual(['doc', 'focus', 'format', 'options', 'run', 'settle', 'take', 'view'])
  expect(page.jobs[0].options).toEqual({ framing: 'fit', what: 'recording', layerIds: undefined })
  expect(page.filmed).toEqual([[kept.take, 'gif']])
}

describe('the ticks of the film of a kept recording at the door of the server', () => {
  it('are those that the page takes, by the names of the Export window, the hover first', () => {
    expect([...FILM_TICKS]).toEqual([...TICKS])
  })

  it.each(SETS.map((ticks) => [ticks]))('reach the page as asked, those that are on in the order of the list with the hover before them, and leave the options of the job: %j', async (ticks) => {
    expect(await asked('gif', { what: 'recording', ...on([...ticks].reverse()) })).toEqual(film(NAMED))
    expect(page.jobs.map((job) => [job.ticks, job.named])).toEqual([[['hover', ...ticks], ticks]])
    expect(page.jobs[0].options).toEqual({ framing: 'fit', what: 'recording', layerIds: undefined })
    expect(page.filmed).toEqual([[kept.take, 'gif', ['hover', ...ticks]]])
    expect(folder.lookedAt).toBe(1)
  })

  it.each<[string, ExportRequestOptions, Tick[], Tick[]]>([
    ['the hover false alone: a list of none, the canvas alone', { hover: false }, [], ['hover']],
    ['the hover false and the pointer true: the pointer alone', { hover: false, pointer: true }, ['pointer'], ['hover', 'pointer']],
    ['the hover false and every other true', { hover: false, pointer: true, canvasTools: true, labels: true }, ['pointer', 'canvasTools', 'labels'], [...TICKS]],
    ['the hover false and every other false', { hover: false, pointer: false, canvasTools: false, labels: false }, [], ['hover']],
    ['the hover true alone', { hover: true }, ['hover'], ['hover']],
    ['every one true', { hover: true, pointer: true, canvasTools: true, labels: true }, [...TICKS], [...TICKS]],
  ])('leave the hover out where it is false, and hand the page a whole list: %s', async (_sent, options, list, named) => {
    expect(await asked('gif', { what: 'recording', ...options })).toEqual(film(NAMED))
    expect(page.jobs.map((job) => [job.ticks, job.named])).toEqual([[list, named]])
    expect(page.jobs[0].options).toEqual({ framing: 'fit', what: 'recording', layerIds: undefined })
    expect(page.filmed).toEqual([[kept.take, 'gif', list]])
  })

  it('take a tick other than the hover that is false for one left out: beside a tick that is on it does not reach the page', async () => {
    expect(await asked('gif', { what: 'recording', take: kept.take, pointer: false, canvasTools: true, labels: false })).toEqual(film(NAMED))
    expect(page.jobs.map((job) => job.ticks)).toEqual([['hover', 'canvasTools']])
    expect(page.filmed).toEqual([[kept.take, 'gif', ['hover', 'canvasTools']]])
  })

  it.each<[string, ExportRequestOptions]>([
    ['no tick', {}],
    ['the hover standing and holding nothing', { hover: undefined }],
    ['all three others false', { pointer: false, canvasTools: false, labels: false }],
    ['one false', { labels: false }],
  ])('WHERE NOTHING IS ASKED THE JOB AND THE CALL OF THE PAGE ARE THOSE OF A SERVER WITHOUT TICKS, FIELD FOR FIELD: %s', async (_sent, ticks) => {
    expect(await asked('gif', { what: 'recording', ...ticks })).toEqual(film(NAMED, 'canvas'))
    expectTheJobOfNoTick()
  })

  it('take the name of the recording and the bound of time beside them, as before', async () => {
    expect(await asked('gif', { what: 'recording', take: kept.take, timeout: 60_000 })).toEqual(film(NAMED, 'canvas'))
    expect(await asked('gif', { what: 'recording', take: kept.take, timeout: 60_000, pointer: true })).toEqual(film(NAMED))
    expect(page.filmed).toEqual([[kept.take, 'gif'], [kept.take, 'gif', ['hover', 'pointer']]])
  })
})

describe('a tick that is not true or false', () => {
  const WRONG: Array<[string, unknown]> = [['a text', 'yes'], ['the text true', 'true'], ['a number', 1], ['nought', 0], ['null', null], ['a list', [true]], ['an object', { on: true }]]

  it.each(WRONG.flatMap(([what, value]) => TICKS.map((tick) => [tick, what, value] as const)))('is refused by the name of its option before the folder is looked at and before a page is opened: %s as %s', async (tick, _what, value) => {
    const says = `"options.${tick}" must be true or false.`
    expect(await asked('mp4', { what: 'recording', [tick]: value })).toEqual({ status: 400, says })
    expect(await asked('mp4', { what: 'recording', take: kept.take, ...ALL_ON, [tick]: value })).toEqual({ status: 400, says })
    expect(folder.lookedAt).toBe(0)
    expect(page.opened).toBe(0)
  })

  it('is refused in a sentence that holds nothing of what was sent', async () => {
    const sent = String.fromCodePoint(60, 98, 62).repeat(3)
    const refused = await asked('mp4', { what: 'recording', labels: sent })
    expect(refused).toEqual({ status: 400, says: '"options.labels" must be true or false.' })
    expect(JSON.stringify(refused)).not.toContain(sent.slice(0, 3))
  })
})

describe('a key beside the film of a kept recording that is none of its list', () => {
  const leaveOut = (option: string): { status: number; says: string } => ({ status: 400, says: `A film of a kept recording shows the recording as it was recorded: leave "options.${option}" out.` })

  it.each(['__proto__', 'constructor', 'toString', 'Pointer', 'canvastools', 'label', 'tools', 'ticks'])('is refused by its name, as a body writes it, beside ticks that are on: %s', async (key) => {
    const body = JSON.parse(`{"what":"recording","pointer":true,"labels":true,${JSON.stringify(key)}:true}`) as ExportRequestOptions
    expect(await asked('mp4', body)).toEqual(leaveOut(key))
    expect(folder.lookedAt).toBe(0)
    expect(page.opened).toBe(0)
  })

  it.each(TICKS.flatMap((tick) => [true, false].map((value) => [tick, value] as const)))('a tick stays refused beside a script and beside the list of the recordings, whatever its value: %s %s', async (tick, value) => {
    const script = [{ at: 0, actions: [{ type: 'showAll' }] }]
    expect(await asked('mp4', { what: 'recording', script, [tick]: value })).toEqual({ status: 400, says: `A film of a script shows what its steps do: leave "options.${tick}" out.` })
    expect(await asked('md', { what: 'recording', [tick]: value })).toEqual({ status: 400, says: `The list of kept recordings takes no option: leave "options.${tick}" out.` })
    expect(page.opened).toBe(0)
  })
})

describe('what the answer says of a tick that the recording does not hold', () => {
  const REASONS: Record<Tick, string> = { hover: 'no hover was recorded', pointer: 'no pointer movement was recorded', canvasTools: 'no grid, selection or 3D view was recorded', labels: 'no phase or command was recorded' }

  it.each(TICKS)('is one sentence behind the one that names the recording, with the reason of the Export window: %s', async (tick) => {
    page.saysBack = [tick]
    expect(await asked('gif', { what: 'recording', ...ALL_ON })).toEqual(film(`${NAMED} "options.${tick}" is not in the video: ${REASONS[tick]}.`))
  })

  it.each<[Tick[], string]>([
    [['hover', 'pointer'], '"options.hover" and "options.pointer" are not in the video: no hover or pointer movement was recorded.'],
    [['pointer', 'canvasTools'], '"options.pointer" and "options.canvasTools" are not in the video: no pointer movement, grid, selection or 3D view was recorded.'],
    [['pointer', 'labels'], '"options.pointer" and "options.labels" are not in the video: no pointer movement, phase or command was recorded.'],
    [['canvasTools', 'labels'], '"options.canvasTools" and "options.labels" are not in the video: no grid, selection, 3D view, phase or command was recorded.'],
    [['pointer', 'canvasTools', 'labels'], '"options.pointer", "options.canvasTools" and "options.labels" are not in the video: no pointer movement, grid, selection, 3D view, phase or command was recorded.'],
    [[...TICKS], '"options.hover", "options.pointer", "options.canvasTools" and "options.labels" are not in the video: no hover, pointer movement, grid, selection, 3D view, phase or command was recorded.'],
  ])('names two and more in one sentence, in the order of the list: %j', async (missing, sentence) => {
    page.saysBack = [...missing].reverse()
    expect(await asked('gif', { what: 'recording', ...ALL_ON })).toEqual(film(`${NAMED} ${sentence}`))
  })

  it('gives each reason letter for letter as a sentence under the ticks of the Export window gives it', async () => {
    for (const missing of SETS_AND_HOVER) {
      const window = videoHolds({ hover: !missing.includes('hover'), pointer: !missing.includes('pointer'), tools: !missing.includes('canvasTools'), labels: !missing.includes('labels') })
      page.saysBack = missing
      const answered = (await asked('gif', { what: 'recording', ...on(missing) })) as ExportedFile
      const reason = answered.said?.slice(answered.said.indexOf('not in the video: ') + 'not in the video: '.length)
      expect(reason).toMatch(/^no [A-Za-z0-9, ]+ was recorded\.$/)
      expect(window.endsWith(`: ${reason}`)).toBe(true)
    }
  })

  it('says nothing more of a recording that holds every tick that was asked', async () => {
    expect(await asked('gif', { what: 'recording', ...ALL_ON })).toEqual(film(NAMED))
  })

  it('says nothing of a tick that was not asked, whatever the page says back', async () => {
    page.saysBack = ['labels', 'canvasTools']
    expect(await asked('gif', { what: 'recording', pointer: true })).toEqual(film(NAMED))
  })

  it.each<[string, ExportRequestOptions]>([
    ['beside a tick that is on', { pointer: true }],
    ['where it is false', { hover: false }],
  ])('says nothing of the hover of a recording that holds none unless it was asked true by its name: %s', async (_sent, options) => {
    page.saysBack = ['hover']
    expect(await asked('gif', { what: 'recording', ...options })).toEqual(film(NAMED))
  })

  const LONG = 100_000
  it.each<[string, () => unknown, string]>([
    ['a name that is not of the list', () => ['size', 'Pointer', 'pointer '], ''],
    ['a name twice', () => ['labels', 'labels', 'labels'], ' "options.labels" is not in the video: no phase or command was recorded.'],
    ['a list of a hundred thousand', () => [...Array.from({ length: LONG }, (_, at) => `tick ${at}`), 'pointer'], ' "options.pointer" is not in the video: no pointer movement was recorded.'],
    ['a text of a hundred thousand letters', () => 'pointer'.repeat(LONG / 7 + 1), ''],
    ['a text that is a name of the list', () => 'pointer', ''],
    ['a number', () => 3, ''],
    ['nothing', () => undefined, ''],
    ['null', () => null, ''],
    ['an object with the names as keys', () => ({ pointer: true, labels: true, length: 2 }), ''],
    ['a list of lists and of objects', () => [['pointer'], { labels: true }, null, 7], ''],
  ])('takes of what the page says back only names of its own list, each once, and writes the sentence itself: %s', async (_what, saysBack, sentence) => {
    page.saysBack = saysBack()
    expect(await asked('gif', { what: 'recording', ...ALL_ON })).toEqual(film(`${NAMED}${sentence}`))
  })
})

describe('a page of a build from before the ticks', () => {
  const buildAgain = (...lacks: readonly string[]) => ({
    status: 500,
    says: `The gif export failed: This build of the web app cannot take the option${lacks.length > 1 ? 's' : ''} ${lacks.map((tick) => `"${tick}"`).join(', ')} for the film of a kept recording. Build the app again ("npm run build").`,
  })

  it.each(SETS_AND_HOVER.map((ticks) => [ticks]))('is told to build the app again where a tick is on, and is asked no film: %j', async (ticks) => {
    page.takes = undefined
    expect(await asked('gif', { what: 'recording', ...on(ticks) })).toEqual(buildAgain(...ticks))
    expect(page.filmed).toEqual([])
    expect(page.drawn).toEqual([])
  })

  it('is asked the film as before where no tick is on', async () => {
    page.takes = undefined
    expect(await asked('gif', { what: 'recording', pointer: false })).toEqual(film(NAMED, 'canvas'))
    expectTheJobOfNoTick()
  })

  it('that takes the three others and no hover films where nothing is asked, as before', async () => {
    page.takes = BEFORE_THE_HOVER
    expect(await asked('gif', { what: 'recording' })).toEqual(film(NAMED, 'canvas'))
    expectTheJobOfNoTick()
  })

  it.each(SETS.map((ticks) => [ticks]))('that takes the three others films what was asked without the hover that nobody named: %j', async (ticks) => {
    page.takes = BEFORE_THE_HOVER
    expect(await asked('gif', { what: 'recording', ...on(ticks) })).toEqual(film(NAMED))
    expect(page.filmed).toEqual([[kept.take, 'gif', ticks]])
  })

  it.each<[string, ExportRequestOptions]>([
    ['true', { hover: true }],
    ['false', { hover: false }],
    ['true beside the pointer', { hover: true, pointer: true }],
    ['false beside the pointer', { hover: false, pointer: true }],
  ])('that takes the three others is told to build the app again for a hover asked by its name, and is asked no film: %s', async (_sent, options) => {
    page.takes = BEFORE_THE_HOVER
    expect(await asked('gif', { what: 'recording', ...options })).toEqual(buildAgain('hover'))
    expect(page.filmed).toEqual([])
    expect(page.drawn).toEqual([])
  })

  it('that takes one tick is told so for another, and films the one that it takes', async () => {
    page.takes = ['pointer']
    expect(await asked('gif', { what: 'recording', pointer: true, labels: true })).toEqual(buildAgain('labels'))
    expect(page.filmed).toEqual([])
    expect(await asked('gif', { what: 'recording', pointer: true })).toEqual(film(NAMED))
    expect(page.filmed).toEqual([[kept.take, 'gif', ['pointer']]])
  })

  it.each<[string, unknown]>([
    ['a number', 7],
    ['a text that holds the names', TICKS.join(' ')],
    ['an object with a search of its own', { includes: () => true }],
    ['a list that holds more than words', [...TICKS, 7]],
    ['null', null],
    ['an error in place of a list', new Error('words of the page')],
  ])('is a page whose ticks are no list of words: it is told to build the app again, in the words of the server alone: %s', async (_what, takes) => {
    page.takes = takes
    expect(await asked('gif', { what: 'recording', ...ALL_ON })).toEqual(buildAgain(...TICKS))
    expect(page.filmed).toEqual([])
    expect(page.drawn).toEqual([])
  })
})

it('asks the page once which ticks it takes, however many are on', async () => {
  expect(await asked('gif', { what: 'recording', ...ALL_ON })).toEqual(film(NAMED))
  expect(page.read).toBe(1)
})

describe('the same words beside another export', () => {
  it.each([
    ['a picture of the diagram', 'png', { pointer: true, canvasTools: false, labels: 'on' }, '"options.pointer" goes with the film of a kept recording alone: leave it out.'],
    ['a picture of the diagram with the hover', 'png', { hover: true, pointer: true }, '"options.hover" goes with the film of a kept recording alone: leave it out.'],
    ['a clip of the diagram', 'webm', { pointer: 'x', canvasTools: true, labels: true }, '"options.pointer" must be true or false.'],
  ] as const)('are refused by the name of the first that is not false, with no page and no look at the folder: %s', async (_what, format, options, says) => {
    expect(await asked(format, options)).toEqual({ status: 400, says })
    expect(page.opened).toBe(0)
    expect(folder.lookedAt).toBe(0)
  })

  it.each([
    ['a 3D model with its labels', 'glb', { labels: true }],
    ['a 3D model without its labels', 'glb', { labels: false }],
  ] as const)('are passed on to the page as they were sent, and no folder is looked at: %s', async (_what, format, options) => {
    expect(await asked(format, options)).toMatchObject({ renderer: 'browser', bytes: new Uint8Array(Buffer.from('drawn')) })
    expect(page.jobs).toHaveLength(1)
    expect(page.jobs[0].options).toMatchObject(options)
    expect(Object.hasOwn(page.jobs[0], 'ticks')).toBe(false)
    expect(page.drawn).toEqual([format])
    expect(page.filmed).toEqual([])
    expect(folder.lookedAt).toBe(0)
  })
})
