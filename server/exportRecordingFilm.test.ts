import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { applyOps } from '../src/api'
import { createDocument } from '../src/model/defaults'
import type { ArchDocument } from '../src/model/types'
import { storyLimit } from '../src/export/filmLimits'
import { TAKE_RATE } from '../src/record/take'
import { aiSoftwareFactory } from '../src/samples/softwareFactory'
import { SCRIPT_BOUNDS, SCRIPT_TICKS_A_SECOND } from '../src/api/takeScript'
import { keepTake } from './recordings'
import type { ListedTake } from './recordings'
import { KEPT_BY_A_SERVER } from './recordingsOfDrawing'
import { NEEDS, SAYS } from './recordingsRoute'
import { EXPORT_WHATS, Exporter, ExportError, notExportedAs, STAGE_SIZE } from './render'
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

/** What the stand-in of the page was handed and asked. `contexts`: what each context of the browser was made with; `went`: each address that a page was sent to. `build`: `old` is a build from before the film of a recording, `unscripted` one from before the film of a script. `refuses`: what its film rejects with, where a case says so. */
const page = vi.hoisted(() => ({ jobs: [] as Array<Record<string, unknown>>, filmed: [] as unknown[][], scripted: [] as unknown[][], drawn: [] as string[], contexts: [] as unknown[], went: [] as string[], build: 'new' as 'new' | 'old' | 'unscripted', refuses: undefined as unknown }))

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
      get filmOfScript() {
        return page.build !== 'new'
          ? undefined
          : async (...asked: unknown[]) => {
              page.scripted.push(asked)
              if (page.refuses !== undefined) throw page.refuses
              return new Blob(['acted'])
            }
      },
    },
  }
  const standIn = {
    on: () => undefined,
    goto: async (address: string) => void page.went.push(address),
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
  return { chromium: { launch: async () => ({ newContext: async (made: unknown) => (page.contexts.push(made), context), close: async () => undefined }) } }
})

const root = mkdtempSync(path.join(tmpdir(), 'export-recording-film-'))
const dir = path.join(root, 'ws')
const bare = path.join(root, 'bare')
const DRAWING = 'Lock gates'
const FILMS = ['mp4', 'gif', 'webm'] as const

/** The longest recording that the app films as a gif, in milliseconds. */
const GIF_MS = storyLimit('gif') * 1000

/** What the page that films says of a take that is longer than a gif may be. */
const TOO_LONG_AS_GIF = 'A take of more than one minute cannot be saved as GIF. Save it as MP4.'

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
  page.scripted.length = 0
  page.drawn.length = 0
  page.contexts.length = 0
  page.went.length = 0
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

  it.each(['phase', 'view', 'mode', 'theme', 'viewport', 'width', 'height', 'background', 'movie', 'second', 'settle'])('with any other option beside it, by its name: %s', async (option) => {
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

  it('is answered 400 with the sentence of the page alone where the recording is longer than a gif may be though its head passed; the same sentence with no kind is a fault of the page', async () => {
    const asGif = (bears: Record<string, unknown>): ReturnType<typeof asked> => {
      page.refuses = Object.assign(new Error(TOO_LONG_AS_GIF), bears)
      return asked(BUILT, 'gif', { what: 'recording', take: kept[0].take })
    }
    expect(await asGif({ status: 400 })).toEqual({ status: 400, says: TOO_LONG_AS_GIF })
    expect(await asGif({})).toEqual({ status: 500, says: `The gif export failed: ${TOO_LONG_AS_GIF}` })
  })
})

describe('a script of view steps as a film by the server’s export', () => {
  /** Two steps over two seconds on a drawing of one shape, with what the reader makes of them. */
  const LOCK: ArchDocument = applyOps(createDocument(DRAWING), [{ op: 'addShape', id: 'paddle', kind: 'box', label: 'Paddle' }]).doc
  const SCRIPT = [{ at: 0, actions: [{ type: 'showOnly', shapes: ['Paddle'] }] }, { at: 1, actions: [{ type: 'showAll' }, { type: 'view', mode: '2d' }] }]
  const READ = { ticks: 60, steps: [{ tick: 0, actions: [{ type: 'showOnly', shapes: ['paddle'] }] }, { tick: 30, actions: [{ type: 'showAll' }, { type: 'view', mode: '2d' }] }] }
  const SAID = 'The film is of a recording that this script made: 2.0 s, 2 steps. It is not kept.'
  const scripted = (made: ExporterOptions, format: string, beside: ExportRequestOptions = {}, script: unknown = SCRIPT): ReturnType<typeof asked> => asked(made, format, { what: 'recording', script, ...beside }, LOCK)

  it.each(FILMS)('passes every check as %s, with a length and the bound of time beside it, and asks the folder nothing', async (format) => {
    expect(await scripted(HERE, format)).toEqual(notBuilt(format))
    expect(await scripted(HERE, format, { duration: 5, timeout: 30_000 })).toEqual(notBuilt(format))
    expect(folder.lookedAt).toBe(0)
  })

  it('hands the page ticks and steps as the reader made them, and the page acts them: no recording, no text as it was sent, and the folder is asked nothing', async () => {
    const file = await scripted(BUILT, 'webm', { duration: 2 })
    expect(file).toEqual({ bytes: new Uint8Array(Buffer.from('acted')), mime: 'video/webm', filename: 'Lock gates.webm', renderer: 'browser', said: SAID })
    expect(page.jobs).toHaveLength(1)
    expect(page.jobs[0].script).toEqual(READ)
    expect(page.scripted).toEqual([[READ, 'webm']])
    expect(Object.keys(page.jobs[0]).sort()).toEqual(['doc', 'focus', 'format', 'options', 'run', 'script', 'settle', 'view'])
    expect(page.jobs[0].options).toEqual({ framing: 'fit', what: 'recording', layerIds: undefined })
    expect([page.filmed, page.drawn, folder.lookedAt]).toEqual([[], [], 0])
  })

  it('says in the answer how long the film is and how many steps it has, each kind of film alike', async () => {
    expect(await scripted(BUILT, 'mp4', { duration: 12 }, [...SCRIPT, { at: 11.5, actions: [{ type: 'showAll' }] }])).toMatchObject({ filename: 'Lock gates.mp4', said: 'The film is of a recording that this script made: 12.0 s, 3 steps. It is not kept.' })
    expect(await scripted(BUILT, 'gif')).toMatchObject({ filename: 'Lock gates.gif', said: SAID })
  })

  it('A REQUEST WITH NO SCRIPT MAKES THE JOB OF TODAY, FIELD FOR FIELD: the film of a kept recording', async () => {
    await asked(BUILT, 'webm', { what: 'recording', take: kept[0].take, timeout: 60_000 }, LOCK)
    const [job] = page.jobs
    expect(Object.keys(job).sort()).toEqual(['doc', 'focus', 'format', 'options', 'run', 'settle', 'take', 'view'])
    expect(job).toMatchObject({ format: 'webm', view: null, focus: null, run: null, take: kept[0].take })
    expect(job.options).toEqual({ framing: 'fit', what: 'recording', take: kept[0].take, layerIds: undefined })
    expect(page.scripted).toEqual([])
  })

  it('A REQUEST WITH NO SCRIPT MAKES THE JOB OF TODAY, FIELD FOR FIELD: a clip of the diagram keeps its duration', async () => {
    await asked(BUILT, 'webm', { duration: 4 }, LOCK)
    const [job] = page.jobs
    expect(Object.keys(job).sort()).toEqual(['doc', 'focus', 'format', 'options', 'run', 'settle', 'view'])
    expect(job.options).toEqual({ framing: 'fit', duration: 4, layerIds: undefined })
    expect([page.drawn, page.scripted]).toEqual([['webm'], []])
  })

  it('reads the drawing that it is handed and leaves it as it was', async () => {
    const before = JSON.stringify(LOCK)
    await scripted(BUILT, 'webm')
    await scripted(BUILT, 'webm', {}, [{ at: 0, actions: [{ type: 'showOnly', shapes: ['nobody'] }] }])
    expect(JSON.stringify(LOCK)).toBe(before)
  })

  it('counts a second and the longest gif as the recorder and the films of the app do', () => {
    expect(SCRIPT_TICKS_A_SECOND).toBe(TAKE_RATE)
    expect(SCRIPT_BOUNDS.gifSeconds).toBe(storyLimit('gif'))
  })
})

describe('a film of a script is refused in one sentence before a browser is asked', () => {
  const SCRIPT = [{ at: 0, actions: [{ type: 'showAll' }] }]
  const refused = (says: string, status = 400): { status: number; says: string } => ({ status, says })

  /** What an exporter with an app answers, and that no page was opened for it and the folder asked nothing. */
  const answered = async (format: string, options: ExportRequestOptions): Promise<Awaited<ReturnType<typeof asked>>> => {
    const answer = await asked(BUILT, format, { what: 'recording', ...options })
    expect([page.jobs, folder.lookedAt]).toEqual([[], 0])
    return answer
  }

  it('by an exporter with no workspace and by a server that answers other computers, as the film of a kept recording is', async () => {
    expect(await asked({ appUrl: () => null, alone: true }, 'webm', { what: 'recording', script: SCRIPT })).toEqual(refused(KEPT_BY_A_SERVER))
    expect(await asked({ appUrl: () => null, files: dir }, 'webm', { what: 'recording', script: SCRIPT })).toEqual(refused(NEEDS['needs-this-computer'], 403))
  })

  it('together with take, whatever the take is', async () => {
    const both = refused('A film is of a kept recording ("options.take") or of a script ("options.script"): leave one of the two out.')
    expect(await answered('webm', { script: SCRIPT, take: kept[0].take })).toEqual(both)
    expect(await answered('webm', { script: SCRIPT, take: 7 })).toEqual(both)
  })

  it.each(['theme', 'view', 'mode', 'phase', 'pointer', 'labels', 'settle', 'background', 'scale', 'fps', 'framing'])('with an option beside it that it does not take, by its name: %s', async (option) => {
    expect(await answered('mp4', { script: SCRIPT, [option]: 'x' })).toEqual(refused(`A film of a script shows what its steps do: leave "options.${option}" out.`))
  })

  it.each(['scenario', 'beat', 'time', 'whatIf'])('with an option of a run beside it: %s', async (option) => {
    expect(await answered('mp4', { script: SCRIPT, [option]: 1 })).toEqual(refused(`A film of a script shows what its steps do, not a run: leave "options.${option}" out.`))
  })

  it.each([
    ['with what left out', 'webm', {}],
    ['beside the diagram', 'png', { what: 'diagram' }],
    ['beside the story', 'webm', { what: 'story' }],
    ['beside the design document', 'md', { what: 'document' }],
  ] as const)('%s: a script goes with the export of a recording, and nothing is drawn', async (_, format, beside) => {
    expect(await asked(BUILT, format, { script: SCRIPT, ...beside })).toEqual(refused('A script ("options.script") goes with the export of a recording: send "what": "recording" in "options" with it, or leave the script out.'))
    expect([page.jobs, folder.lookedAt]).toEqual([[], 0])
  })

  it('as md: the list of kept recordings takes no option', async () => {
    expect(await answered('md', { script: SCRIPT })).toEqual(refused('The list of kept recordings takes no option: leave "options.script" out.'))
  })

  it('where it is no list, with the sentence of the reader alone', async () => {
    expect(await answered('webm', { script: { at: 0 } })).toEqual(refused('A script is a list of one step or more: each step holds "at" (seconds from the start) and "actions" (a list of view commands).'))
  })

  it('where it lies deeper than a script nests, or weighs more than one may: after a walk, and nothing of it is written again', async () => {
    let asked = 0
    // A writer of text asks a list for toJSON before it writes it.
    const watched = (script: unknown[]): unknown[] => Object.defineProperty(script, 'toJSON', { get: () => ((asked += 1), undefined) })
    let deep: unknown[] = []
    for (let depth = 1; depth < 100_000; depth += 1) deep = [deep]
    expect(await answered('mp4', { script: watched(deep) })).toEqual(refused('A script nests lists and objects 8 deep at the most, itself counted: its steps, their view commands, and what a view command holds.'))
    const heavy = [{ at: 0, actions: [{ type: 'showOnly', shapes: ['x'.repeat(SCRIPT_BOUNDS.bytes)] }] }]
    expect(await answered('mp4', { script: watched(heavy) })).toEqual(refused('A script is 2 MB of text at the most.'))
    expect(asked).toBe(0)
  })

  it('with a step at the last picture of its length, told to make the film longer or the step earlier', async () => {
    const late = [...SCRIPT, { at: 3, actions: [{ type: 'showAll' }] }]
    expect(await answered('mp4', { script: late, duration: 3 })).toEqual(refused('steps[1]: "at" is at or past the last picture of the film, whose length "duration" says, and a step is seen from the picture after its own: make the film longer or the step earlier.'))
  })

  it('with a length that is no length, in the sentence of the reader', async () => {
    expect(await answered('webm', { script: SCRIPT, duration: '4' })).toEqual(refused('"duration" is the length of the film in seconds: a number above 0.'))
  })

  it('as a gif past 60 seconds; 60 pass, and the longer one as mp4', async () => {
    const long = refused('The film of a script is 120 seconds at the most, 60 as a gif.')
    expect(await answered('gif', { script: SCRIPT, duration: 61 })).toEqual(long)
    expect(await answered('mp4', { script: SCRIPT, duration: 121 })).toEqual(long)
    expect(await asked(HERE, 'gif', { what: 'recording', script: SCRIPT, duration: 60 })).toEqual(notBuilt('gif'))
    expect(await asked(HERE, 'mp4', { what: 'recording', script: SCRIPT, duration: 61 })).toEqual(notBuilt('mp4'))
  })

  it('at the step that the reader of view commands refuses, with the number of the step, of the action and its sentence', async () => {
    const answer = await answered('webm', { script: [...SCRIPT, { at: 1, actions: [{ type: 'showAll' }, { type: 'showOnly', shapes: ['nobody'] }] }] })
    expect(answer).toMatchObject({ status: 400, says: expect.stringMatching(/^steps\[1\]: actions\[1\] \(showOnly\): /) })
  })

  it('at a step with a batch and at a kind that is not taken, in the sentence that lists the four', async () => {
    expect(await answered('webm', { script: [{ at: 0, ops: [] }] })).toEqual(refused('steps[0]: a step with "ops" is a batch of operations, and batches are not taken yet: a script takes the view commands view, showOnly, showAll, focusLayers, openDiagram and closeDiagram.'))
    expect(await answered('webm', { script: [{ at: 0, actions: [{ type: 'record', do: 'start' }] }] })).toEqual(refused('steps[0]: actions[0] (record): a script takes the view commands view, showOnly, showAll, focusLayers, openDiagram and closeDiagram, and no other kind.'))
  })
})

describe('a film of a script is refused by what its view commands come to on the drawing, before a browser is asked', () => {
  const refused = (says: string): { status: number; says: string } => ({ status: 400, says })
  /** A drawing of 500 shapes. */
  const QUAY: ArchDocument = applyOps(createDocument(DRAWING), Array.from({ length: 500 }, (_, n) => ({ op: 'addShape' as const, id: `bollard${n}`, kind: 'box', label: `Bollard ${n}` }))).doc
  const answered = async (script: unknown): Promise<Awaited<ReturnType<typeof asked>>> => {
    const answer = await asked(BUILT, 'webm', { what: 'recording', script }, QUAY)
    expect([page.jobs, folder.lookedAt]).toEqual([[], 0])
    return answer
  }

  it('past 250000 shapes and layers in all, at the step that passes it', async () => {
    const everyShape = Array.from({ length: 50 }, () => ({ type: 'showOnly', where: { kind: 'box' } }))
    const script = Array.from({ length: 12 }, (_, at) => ({ at, actions: everyShape }))
    expect(await answered(script)).toEqual(refused('steps[10]: the view commands of a script show, frame and focus 250000 shapes and layers at the most in all: with this step they come to 275000.'))
    expect(await asked(HERE, 'webm', { what: 'recording', script: script.slice(0, 10) }, QUAY)).toEqual(notBuilt('webm'))
  })

  it('past 2000000 labels read to find its names', async () => {
    const names = (count: number): unknown[] => [{ at: 0, actions: [{ type: 'showOnly', shapes: Array.from({ length: count }, () => 'Bollard 7') }] }]
    expect(await answered(names(4001))).toEqual(
      refused('A script reads 2000000 labels at the most to find what it names (a name that is no id is held against every shape, or every layer): this one reads 2000500. Name shapes and layers by their ids.'),
    )
    expect(await asked(HERE, 'webm', { what: 'recording', script: names(4000) }, QUAY)).toEqual(notBuilt('webm'))
  })
})

describe('the page that films a script', () => {
  const SCRIPT = [{ at: 0, actions: [{ type: 'showAll' }] }]
  const RESTLESS = 'steps[0]: the stage did not come to rest within 8 seconds, so no film was made.'

  it.each([400, 504])('is answered by the kind that its refusal bears, with its sentence alone: %s', async (status) => {
    page.refuses = Object.assign(new Error(RESTLESS), { status })
    expect(await asked(BUILT, 'webm', { what: 'recording', script: SCRIPT })).toEqual({ status, says: RESTLESS })
  })

  it('is answered 400 with the sentence of the page alone where the take of the script is longer than a gif may be; the same sentence with no kind is a fault of the page', async () => {
    const asGif = (bears: Record<string, unknown>): ReturnType<typeof asked> => {
      page.refuses = Object.assign(new Error(TOO_LONG_AS_GIF), bears)
      return asked(BUILT, 'gif', { what: 'recording', script: SCRIPT, duration: 60 })
    }
    expect(await asGif({ status: 400 })).toEqual({ status: 400, says: TOO_LONG_AS_GIF })
    expect(await asGif({})).toEqual({ status: 500, says: `The gif export failed: ${TOO_LONG_AS_GIF}` })
  })

  it('is told to build the app again where its build films a kept recording and no script: never the clip of the diagram, never the recording', async () => {
    page.build = 'unscripted'
    expect(await asked(BUILT, 'webm', { what: 'recording', script: SCRIPT })).toEqual({ status: 500, says: 'The webm export failed: This build of the web app cannot film a script. Build the app again ("npm run build").' })
    expect([page.drawn, page.filmed]).toEqual([[], []])
    expect(await asked(BUILT, 'webm', { what: 'recording' })).toMatchObject({ renderer: 'browser', bytes: new Uint8Array(Buffer.from('film')) })
  })
})

describe('the size of a film of a script: viewport beside it', () => {
  /** A drawing of one shape, and one step over it. */
  const SIGNAL_BOX: ArchDocument = applyOps(createDocument('Signal box'), [{ op: 'addShape', id: 'lever', kind: 'box', label: 'Lever' }]).doc
  const STEPS = [{ at: 0, actions: [{ type: 'showOnly', shapes: ['Lever'] }] }]
  /** The size and the address of the page where nothing is asked. */
  const USUAL = { width: STAGE_SIZE.width, height: STAGE_SIZE.height }
  const ADDRESS = 'http://127.0.0.1:9/?sample=tiny&ui=0&mode=3d&app=basic'
  const TAKES = '"options.viewport" beside a script holds "width" and "height", each a number of pixels, and nothing else.'
  /** What a viewport may be handed as: a row sends forms that the type of the options does not hold. */
  const beside = (viewport: unknown, more: ExportRequestOptions = {}): ExportRequestOptions => ({ ...more, viewport: viewport as ExportRequestOptions['viewport'] })
  const filmed = (format: string, options: ExportRequestOptions): ReturnType<typeof asked> => asked(BUILT, format, { what: 'recording', script: STEPS, ...options }, SIGNAL_BOX)
  const context = (size: { width: number; height: number }): unknown[] => [{ viewport: size, deviceScaleFactor: 1 }]

  it('reads the four numbers of a size in one place', () => {
    expect(STAGE_SIZE).toEqual({ width: 1600, height: 1000, least: 200, most: 4096 })
  })

  it.each(FILMS)('is taken as %s: the page is 1920 by 1080 at a scale of 1 and is handed the script once and no size; the folder is asked nothing', async (format) => {
    expect(await filmed(format, beside({ width: 1920, height: 1080 }))).toMatchObject({ bytes: new Uint8Array(Buffer.from('acted')), filename: `Signal box.${format}`, renderer: 'browser' })
    expect(page.contexts).toEqual(context({ width: 1920, height: 1080 }))
    expect(page.scripted).toHaveLength(1)
    expect(page.jobs).toHaveLength(1)
    expect(Object.keys(page.jobs[0]).sort()).toEqual(['doc', 'focus', 'format', 'options', 'run', 'script', 'settle', 'view'])
    expect(page.jobs[0].options).toEqual({ framing: 'fit', what: 'recording', layerIds: undefined })
    expect([page.went, folder.lookedAt]).toEqual([[ADDRESS], 0])
  })

  it('WITH NO VIEWPORT THE JOB, THE SIZE AND THE ADDRESS OF TODAY: a length and the bound of time alone beside the script', async () => {
    expect(await filmed('mp4', { duration: 2, timeout: 60_000 })).toMatchObject({ renderer: 'browser' })
    expect(page.contexts).toEqual(context(USUAL))
    expect(page.jobs[0].options).toEqual({ framing: 'fit', what: 'recording', layerIds: undefined })
    expect([page.went, folder.lookedAt]).toEqual([[ADDRESS], 0])
  })

  it.each([
    ['a side below the least is the least', { width: 100, height: -3 }, { width: STAGE_SIZE.least, height: STAGE_SIZE.least }],
    ['a side of nought is the least', { width: 0, height: 0 }, { width: STAGE_SIZE.least, height: STAGE_SIZE.least }],
    ['a side above the most is the most', { width: 5000, height: 1e308 }, { width: STAGE_SIZE.most, height: STAGE_SIZE.most }],
    ['a fraction is rounded', { width: 1280.4, height: 719.5 }, { width: 1280, height: 720 }],
    ['the width alone leaves the height', { width: 1920 }, { width: 1920, height: STAGE_SIZE.height }],
    ['the height alone leaves the width', { height: 1080 }, { width: STAGE_SIZE.width, height: 1080 }],
    ['an empty viewport is the size where none is asked', {}, USUAL],
  ])('a side that is a number is held, never refused: %s', async (_, viewport, size) => {
    expect(await filmed('webm', beside(viewport))).toMatchObject({ renderer: 'browser' })
    expect(page.contexts).toEqual(context(size))
  })

  it.each([
    ['a text', 'wide'],
    ['a text of 100,000 letters', 'w'.repeat(100_000)],
    ['a number', 1920],
    ['a list', [1920, 1080]],
    ['a list of 100,000', Array.from({ length: 100_000 }, () => 1920)],
    ['null', null],
    ['true', true],
    ['a key that is neither width nor height', { width: 1920, height: 1080, scale: 2 }],
    ['a key of every object, as a body writes it', JSON.parse('{ "__proto__": { "width": 1920 } }')],
    ['a side that is a text', { width: '1920', height: 1080 }],
    ['a side that is null', { width: 1920, height: null }],
    ['a side past every number, as a body writes it', JSON.parse('{ "width": 1e999, "height": 1080 }')],
    ['a side that is no number', { width: Number.NaN }],
  ])('a viewport of a wrong form is refused in the one sentence, which holds nothing of it; no page is opened and the folder is asked nothing: %s', async (_, viewport) => {
    expect(await filmed('mp4', beside(viewport))).toEqual({ status: 400, says: TAKES })
    expect([page.contexts, page.went, page.jobs, folder.lookedAt]).toEqual([[], [], [], 0])
  })

  it('is refused for its form before the script is read: a script that is no list beside it is not told of', async () => {
    expect(await filmed('mp4', beside('wide', { script: { at: 0 } }))).toEqual({ status: 400, says: TAKES })
  })

  it.each(['width', 'height'])('the size of a picture or of a clip stays refused beside a script and is told where the size of the video goes: %s', async (option) => {
    expect(await filmed('mp4', { [option]: 1920 })).toEqual({ status: 400, says: `A film of a script shows what its steps do: leave "options.${option}" out, and send the size of the video as "options.viewport" with "width" and "height".` })
    expect([page.contexts, page.jobs, folder.lookedAt]).toEqual([[], [], 0])
  })

  it.each(['dark', 'light'])('theme stays refused beside a script by its name: %s', async (theme) => {
    expect(await filmed('mp4', beside({ width: 1920, height: 1080 }, { theme: theme as 'dark' | 'light' }))).toEqual({ status: 400, says: 'A film of a script shows what its steps do: leave "options.theme" out.' })
    expect(page.contexts).toEqual([])
  })

  it('stays refused beside take: a film of a kept recording has the size of every day', async () => {
    expect(await asked(BUILT, 'mp4', beside({ width: 1920, height: 1080 }, { what: 'recording', take: kept[0].take }))).toEqual({ status: 400, says: 'A film of a kept recording shows the recording as it was recorded: leave "options.viewport" out.' })
    await asked(BUILT, 'webm', { what: 'recording', take: kept[0].take }, SIGNAL_BOX)
    expect(page.contexts).toEqual(context(USUAL))
  })

  describe('a picture of the diagram is drawn as before', () => {
    it.each([['a text', 'wide'], ['a number', 1920], ['a list', [1920, 1080]], ['null', null], ['true', true], ['another key', { scale: 2 }], ['a side that is a text', { width: '1920' }], ['a side that is null', { height: null }], ['a side past every number', { width: Number.POSITIVE_INFINITY }]])(
      'with a viewport of a wrong form nothing is refused and the size is that of every day: %s',
      async (_, viewport) => {
        expect(await asked(BUILT, 'png', beside(viewport), SIGNAL_BOX)).toMatchObject({ renderer: 'browser' })
        expect([page.contexts, page.drawn]).toEqual([context(USUAL), ['png']])
      },
    )

    it('with a viewport of numbers the sides are held as those of a film of a script are', async () => {
      await asked(BUILT, 'png', beside({ width: 5000, height: 720.4 }), SIGNAL_BOX)
      expect(page.contexts).toEqual(context({ width: STAGE_SIZE.most, height: 720 }))
    })

    it('with theme as any text nothing is refused: dark and light stand in the address, any other text is passed over', async () => {
      for (const theme of ['dark', 'light', 'dusk']) await asked(BUILT, 'png', { theme: theme as 'dark' }, SIGNAL_BOX)
      expect(page.went).toEqual([`${ADDRESS}&theme=dark`, `${ADDRESS}&theme=light`, ADDRESS])
    })
  })
})
