import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { applyOps } from '../src/api'
import { createDocument } from '../src/model/defaults'
import type { ArchDocument } from '../src/model/types'
import { storyLimit } from '../src/export/filmLimits'
import { aiSoftwareFactory } from '../src/samples/softwareFactory'
import { keepTake } from './recordings'
import type { ListedTake } from './recordings'
import { KEPT_BY_A_SERVER } from './recordingsOfDrawing'
import { NEEDS, SAYS } from './recordingsRoute'
import { EXPORT_WHATS, Exporter, ExportError, notExportedAs } from './render'
import type { ExportedFile, ExportRequestOptions, ExporterOptions } from './render'
import { EXPORT_READY_MS, exportReady } from './testing/exportReady'

/**
 * The film of a kept recording by the server's export (`what: "recording"` as mp4, gif or webm): which recording
 * is chosen, each refusal with its status and its sentence BEFORE a browser is asked, how often the folder is
 * looked at, and the job that the page is handed. No Chromium is started: an exporter with no built app ends an
 * ask that passes every check at "has not been built yet" (503), and one with an app is given a stand-in of the
 * browser that keeps the job and runs the exporter's own function against a stand-in of the app's window.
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

/** What the stand-in of the page was handed and asked. `build`: `old` is a build from before the film of a recording. `refuses`: what its film rejects with, where a case says so. */
const page = vi.hoisted(() => ({ jobs: [] as Array<Record<string, unknown>>, filmed: [] as unknown[][], drawn: [] as string[], build: 'new' as 'new' | 'old', refuses: undefined as unknown }))

vi.mock('playwright-core', () => {
  let laid: unknown
  const app = {
    useDoc: { getState: () => ({ setDocument: (doc: unknown) => void (laid = doc), doc: laid }) },
    // What a run on the stage asks of the page: the film of a movie is of a story.
    useUI: { getState: () => ({ setScenario: () => undefined }) },
    factory: { useRun: { getState: () => ({ status: 'ready', setPart: () => undefined }) } },
    bridge: { root: {}, camera: null },
    exportApi: {
      EXPORT_WHAT: {},
      exportDiagram: async (format: string) => (page.drawn.push(format), { blob: new Blob(['drawn']), filename: 'drawn' }),
      get filmOfKeptRecording() {
        return page.build === 'old'
          ? undefined
          : async (...asked: unknown[]) => {
              page.filmed.push(asked)
              if (page.refuses !== undefined) throw page.refuses
              return new Blob(['film'])
            }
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
  const context = { newPage: async () => standIn, close: async () => undefined }
  return { chromium: { launch: async () => ({ newContext: async () => context, close: async () => undefined }) } }
})

const root = mkdtempSync(path.join(tmpdir(), 'export-recording-film-'))
const dir = path.join(root, 'ws')
const bare = path.join(root, 'bare')
const DRAWING = 'Lock gates'
const FILMS = ['mp4', 'gif', 'webm'] as const

/** The longest recording that the app films as a gif, in milliseconds. */
const GIF_MS = storyLimit('gif') * 1000

/** The recordings of the workspace: three of the drawing, the third made last and a millisecond too long for a gif, and two under another name, the last as long as a gif may be. */
const kept: ListedTake[] = []

beforeAll(async () => {
  mkdirSync(dir)
  mkdirSync(bare)
  for (const [name, minute, ms] of [[DRAWING, 11, 2500], [DRAWING, 12, 2500], [DRAWING, 13, GIF_MS + 1], ['Sluice', 14, 2500], ['Sluice', 15, GIF_MS]] as const) {
    const listed = keepTake(dir, new Uint8Array(2048), { name, made: `2026-08-09T07:${minute}:00.000Z`, ms })
    if (typeof listed === 'string') throw new Error(`The recording was not kept: ${listed}.`)
    kept.push(listed)
  }
  await exportReady()
}, EXPORT_READY_MS)

afterAll(() => rmSync(root, { recursive: true, force: true }))

beforeEach(() => {
  folder.lookedAt = 0
  page.jobs.length = 0
  page.filmed.length = 0
  page.drawn.length = 0
  page.build = 'new'
  page.refuses = undefined
})

/** An exporter of a server on the workspace of these cases that answers this computer alone, with no built app. */
const HERE: ExporterOptions = { appUrl: () => null, files: dir, thisComputerOnly: true }

/** The same with an app: its browser is the stand-in. */
const BUILT: ExporterOptions = { ...HERE, appUrl: () => 'http://127.0.0.1:9' }

const notBuilt = (format: string): { status: number; says: string } => ({ status: 503, says: `A ${format} export is rendered by the web app, which has not been built yet. Run "npm run build" and try again.` })

/** What an exporter answers: the file, or the refusal's status and sentence. */
async function asked(made: ExporterOptions, format: string, options: ExportRequestOptions, doc: ArchDocument = createDocument(DRAWING)): Promise<{ status: number; says: string } | ExportedFile> {
  try {
    return await new Exporter(made).export(doc, format, options)
  } catch (error) {
    if (error instanceof ExportError) return { status: error.status, says: error.message }
    throw error
  }
}

describe('a kept recording as a film by the server’s export', () => {
  it('is an entry of the table with the list and the three kinds of a film', () => {
    expect(EXPORT_WHATS.recording).toEqual({ name: 'A kept recording', formats: ['md', 'mp4', 'gif', 'webm'] })
    expect(notExportedAs('recording', 'png')).toBe('A kept recording is exported as md, mp4, gif or webm, not as png.')
  })

  it.each(['mp4', 'webm'])('passes every check as %s with none named, after ONE look at the folder: a drawing with no scenario films', async (format) => {
    expect(await asked(HERE, format, { what: 'recording' })).toEqual(notBuilt(format))
    expect(folder.lookedAt).toBe(1)
  })

  it.each(FILMS)('passes every check as %s with a name of the list, after ONE look', async (format) => {
    expect(await asked(HERE, format, { what: 'recording', take: kept[0].take })).toEqual(notBuilt(format))
    expect(folder.lookedAt).toBe(1)
  })

  it('films a recording whose head bears another name than the drawing where take names it', async () => {
    expect(await asked(HERE, 'webm', { what: 'recording', take: kept[4].take })).toEqual(notBuilt('webm'))
  })

  it('takes the bound of time of every export beside take', async () => {
    expect(await asked(HERE, 'webm', { what: 'recording', take: kept[0].take, timeout: 30_000 })).toEqual(notBuilt('webm'))
  })

  it('works no run, so it takes no place in the line of runs', () => {
    expect(Exporter.worksRun('webm', { what: 'recording' })).toBe(false)
  })
})

describe('a film of a kept recording is refused in one sentence before a browser is asked', () => {
  it('by an exporter with no workspace and by a server that answers other computers, whatever stands beside: the folder is not looked at', async () => {
    const beside = { what: 'recording', take: 'no name', scenario: 'x' } as const
    expect(await asked({ appUrl: () => null, alone: true }, 'webm', beside)).toEqual({ status: 400, says: KEPT_BY_A_SERVER })
    expect(await asked({ appUrl: () => null, files: dir }, 'webm', beside)).toEqual({ status: 403, says: NEEDS['needs-this-computer'] })
    expect(folder.lookedAt).toBe(0)
  })

  it.each(['scenario', 'beat', 'time', 'part', 'whatIf', 'lens', 'work'])('with an option of a run beside it: %s', async (option) => {
    expect(await asked(HERE, 'mp4', { what: 'recording', [option]: 1 })).toEqual({ status: 400, says: `A film of a kept recording shows the recording as it was recorded, not a run: leave "options.${option}" out.` })
    expect(folder.lookedAt).toBe(0)
  })

  it.each(['phase', 'view', 'mode', 'theme', 'viewport', 'width', 'height', 'background', 'movie', 'second', 'pointer', 'settle'])('with any other option beside it, by its name: %s', async (option) => {
    expect(await asked(HERE, 'mp4', { what: 'recording', take: 'no name', [option]: 'x' })).toEqual({ status: 400, says: `A film of a kept recording shows the recording as it was recorded: leave "options.${option}" out.` })
    expect(folder.lookedAt).toBe(0)
  })

  it('with a diagram inside, a layer or shapes that the drawing has: by the name of the option', async () => {
    const doc = applyOps(createDocument(DRAWING), [{ op: 'addShape', id: 'paddle', kind: 'box', label: 'Paddle' }, { op: 'createSubDiagram', shape: 'paddle', name: 'In the paddle' }]).doc
    const says = (option: string): { status: number; says: string } => ({ status: 400, says: `A film of a kept recording shows the recording as it was recorded: leave "options.${option}" out.` })
    expect(await asked(HERE, 'gif', { what: 'recording', diagram: Object.keys(doc.diagrams ?? {})[0] }, doc)).toEqual(says('diagram'))
    expect(await asked(HERE, 'gif', { what: 'recording', layer: doc.layers[0].id }, doc)).toEqual(says('layer'))
    expect(await asked(HERE, 'gif', { what: 'recording', shapes: 'Paddle' }, doc)).toEqual(says('shapes'))
    expect(folder.lookedAt).toBe(0)
  })

  it('after what the drawing does not have: a diagram inside, a layer, shapes and shapes alone keep their sentences', async () => {
    expect(await asked(HERE, 'webm', { what: 'recording', diagram: 'nowhere' })).toEqual({ status: 400, says: '"options.diagram" "nowhere" is not a sub-diagram of this document (it has none).' })
    expect(await asked(HERE, 'webm', { what: 'recording', layer: 'nowhere' })).toMatchObject({ status: 400, says: expect.stringMatching(/^"options\.layer" "nowhere" is not a layer of this diagram\./) })
    expect(await asked(HERE, 'webm', { what: 'recording', shapes: 'nobody' })).toEqual({ status: 400, says: '"options.shapes" "nobody" is not the id or the label of a shape in this diagram.' })
    expect(await asked(HERE, 'webm', { what: 'recording', only: 'nobody' })).toEqual({ status: 400, says: '"options.only" is for a picture of the diagram as it is drawn: leave "options.what" out.' })
    expect(folder.lookedAt).toBe(0)
  })

  const NO_NAMES: Array<[string, unknown]> = [
    ['33 letters', 'a'.repeat(33)],
    ['31 letters', 'a'.repeat(31)],
    ['capitals', 'A'.repeat(32)],
    ['a slash', `${'a'.repeat(15)}/${'a'.repeat(16)}`],
    ['two dots', `..${'a'.repeat(30)}`],
    ['a word of every object', '__proto__'],
    ['a number', 7],
    ['a list', ['a'.repeat(32)]],
    ['an empty text', ''],
  ]

  it.each(NO_NAMES)('with a take that is no name of a recording, by its form: %s', async (_kind, take) => {
    expect(await asked(HERE, 'webm', { what: 'recording', take })).toEqual({ status: 400, says: '"options.take" must be the name that the list of kept recordings gives a recording.' })
    expect(folder.lookedAt).toBe(0)
  })

  it('with a take that names nothing kept: the sentence of the door that reads one, after ONE look', async () => {
    expect(await asked(HERE, 'webm', { what: 'recording', take: 'f'.repeat(32) })).toEqual({ status: 404, says: SAYS['no-take'] })
    expect(folder.lookedAt).toBe(1)
  })

  it('with none named where none is kept of the drawing: the first sentence of the list, with how one is made', async () => {
    const answer = await asked(HERE, 'webm', { what: 'recording' }, createDocument('Dry dock'))
    expect(answer).toEqual({ status: 404, says: 'No recording of this drawing is kept. One is made on a tab that a person has open in Basic: "superglass view <diagram> record start", then "superglass view <diagram> record stop".' })
    expect(await asked({ ...HERE, files: bare }, 'webm', { what: 'recording' })).toEqual(answer)
    expect(folder.lookedAt).toBe(2)
  })

  it('as a gif where the head of the chosen recording says more than the app films as a gif; one of that length passes, and the longer one as mp4', async () => {
    const long = { status: 400, says: `A recording of more than ${GIF_MS / 1000} seconds is not filmed as a gif: ask for mp4 or webm.` }
    expect(long.says).toContain('more than 60 seconds')
    expect(await asked(HERE, 'gif', { what: 'recording' })).toEqual(long)
    expect(await asked(HERE, 'gif', { what: 'recording', take: kept[2].take })).toEqual(long)
    expect(folder.lookedAt).toBe(2)
    expect(await asked(HERE, 'gif', { what: 'recording', take: kept[4].take })).toEqual(notBuilt('gif'))
    expect(await asked(HERE, 'mp4', { what: 'recording', take: kept[2].take })).toEqual(notBuilt('mp4'))
  })
})

describe('the job that the page is handed', () => {
  /** The example with a movie of a story: a movie, a clip and a picture of it are all asked of the page. */
  const filmed = (): ArchDocument => applyOps(aiSoftwareFactory(), [{ op: 'setMovie', movie: 'Launch film', story: 'A chat message becomes a release', make: 'auto' }]).doc

  it('bears the recording that the server chose, the one made last, and the page films it: the answer names it and no name of a head', async () => {
    const [, , last] = kept
    const file = await asked(BUILT, 'webm', { what: 'recording' })
    expect(file).toEqual({ bytes: new Uint8Array(Buffer.from('film')), mime: 'video/webm', filename: 'Lock gates.webm', renderer: 'browser', said: `The film is of the recording ${last.take}, made 2026-08-09T07:13:00.000Z, 60.0 s.` })
    expect(page.jobs.map((job) => job.take)).toEqual([last.take])
    expect(page.filmed).toEqual([[last.take, 'webm']])
    expect(page.drawn).toEqual([])
    expect(page.jobs[0].run).toBeNull()
  })

  it.each(FILMS)('bears the recording that take names, as %s', async (format) => {
    const file = await asked(BUILT, format, { what: 'recording', take: kept[3].take, timeout: 60_000 })
    expect(file).toMatchObject({ filename: `Lock gates.${format}`, said: `The film is of the recording ${kept[3].take}, made 2026-08-09T07:14:00.000Z, 2.5 s.` })
    expect(page.filmed).toEqual([[kept[3].take, format]])
    expect(page.drawn).toEqual([])
  })

  it.each([
    ['a movie', 'mp4', { what: 'movie' }],
    ['a clip of the diagram', 'webm', {}],
    ['a clip of the diagram with a stray take', 'webm', { take: 'a'.repeat(32) }],
    ['a picture', 'png', { take: 'a'.repeat(32) }],
  ] as const)('bears no recording for %s: the page draws it as before', async (_what, format, options) => {
    expect(await asked(BUILT, format, options, filmed())).toMatchObject({ renderer: 'browser', bytes: new Uint8Array(Buffer.from('drawn')) })
    expect(page.jobs).toHaveLength(1)
    expect(Object.hasOwn(page.jobs[0], 'take')).toBe(false)
    expect(page.drawn).toEqual([format])
    expect(page.filmed).toEqual([])
  })

  it('tells a page of an older build to build the app again: never the clip of the diagram', async () => {
    page.build = 'old'
    expect(await asked(BUILT, 'webm', { what: 'recording' })).toEqual({ status: 500, says: 'The webm export failed: This build of the web app cannot film a kept recording. Build the app again ("npm run build").' })
    expect(page.drawn).toEqual([])
  })
})

describe('a refusal of the page that films', () => {
  const GONE = 'The recording is no longer kept, so no film was made of it.'
  const AS_A_FAULT = { status: 500, says: `The webm export failed: ${GONE}` }

  /** What the server answers where the film of the page rejects with an error that bears this. */
  const answered = (bears: Record<string, unknown>, sentence = GONE): ReturnType<typeof asked> => {
    page.refuses = Object.assign(new Error(sentence), bears)
    return asked(BUILT, 'webm', { what: 'recording' })
  }

  it.each([400, 404, 409, 504])('is answered by the kind that it bears, with its sentence alone: %s', async (status) => {
    expect(await answered({ status })).toEqual({ status, says: GONE })
  })

  it.each([200, 302, 500, 99_999, -0, '404', null])('is answered as a fault of the page where it bears a kind that the server does not take: %s', async (status) => {
    expect(await answered({ status })).toEqual(AS_A_FAULT)
  })

  it('is answered as a fault of the page where it bears no kind: so a page of a build that says none', async () => {
    expect(await answered({})).toEqual(AS_A_FAULT)
  })

  it('is answered as a fault of the page where its sentence is no text or has a second line, whatever kind it bears', async () => {
    expect(await answered({ status: 404, message: 7 })).toEqual({ status: 500, says: 'The webm export failed: 7' })
    expect(await answered({ status: 404 }, `${GONE}\nA second line.`)).toEqual(AS_A_FAULT)
  })
})
