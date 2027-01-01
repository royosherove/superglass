import { beforeEach, describe, expect, it, vi } from 'vitest'
import { applyOps } from '../src/api'
import { createDocument, createNode } from '../src/model/defaults'
import type { ArchDocument, CameraPose, Projection } from '../src/model/types'
import { aiSoftwareFactory } from '../src/samples/softwareFactory'
import { PROJECTION_NEEDS_A_CAMERA } from './pictureNames'
import { Exporter } from './render'
import type { ExportRequestOptions } from './render'

/**
 * A picture or a clip of the diagram's 3D view is drawn in the projection that was asked for it, whatever the
 * camera says. Held here without Chromium: the browser is a stand-in that keeps the job it was handed AND RUNS
 * the exporter's own function against a stand-in of the app's window. That window has a stage: its camera says
 * in which order it was called and with which projection, and its exporter keeps the options it was handed.
 */

// `opened`: how many pages were opened. `handed`: the options the app's exporter was handed, one for each picture.
const page = vi.hoisted(() => ({ jobs: [] as Array<Record<string, unknown>>, calls: [] as string[], handed: [] as Array<Record<string, unknown>>, opened: 0 }))

/** Where the stand-in camera stands when it is asked: with perspective, as the camera of every new page. */
const STANDS: CameraPose = { position: [10, 10, 10], target: [0, 0, 0], projection: 'perspective', zoom: 1 }

vi.mock('playwright-core', () => {
  let laid: unknown
  const camera = {
    setView: (preset: string) => void page.calls.push(`setView(${preset})`),
    getPose: () => (page.calls.push('getPose'), STANDS),
    setPose: async (pose: CameraPose) => void page.calls.push(`setPose(${pose.projection}, zoom ${pose.zoom})`),
    fit: (what: string | string[]) => void page.calls.push(`fit(${String(what)})`),
  }
  const app = {
    useDoc: { getState: () => ({ setDocument: (doc: unknown) => ((laid = doc), void page.calls.push('setDocument')), doc: laid }) },
    bridge: { root: {}, camera },
    exportApi: { exportDiagram: async (_format: string, options: Record<string, unknown>) => (page.handed.push(options), page.calls.push('picture'), { blob: new Blob([]), filename: 'picture' }) },
  }
  const standIn = {
    on: () => undefined,
    goto: async () => undefined,
    waitForFunction: async () => undefined,
    // A page is asked twice: for its fonts, and then, with the job, for the picture.
    evaluate: async (inPage: (job: unknown) => Promise<unknown>, job?: Record<string, unknown>) => {
      if (job === undefined) return undefined
      page.jobs.push(job)
      vi.stubGlobal('window', { __app: app })
      return inPage(job).finally(() => vi.unstubAllGlobals())
    },
  }
  const context = { newPage: async () => (page.opened++, standIn), close: async () => undefined }
  return { chromium: { launch: async () => ({ newContext: async () => context, close: async () => undefined }) } }
})

/** What is asked of the camera to close in on a shape: to go there, and then where it stands, for what is said of hidden titles. */
const CLOSED_IN = ['fit(n_a)', 'getPose']

/** What a plain job holds: a job that says nothing of the projection has these keys and no other. */
const PLAIN_JOB = ['doc', 'focus', 'format', 'options', 'run', 'settle', 'view']

/** A drawing of one shape with two saved views: one with perspective, one without. */
function drawing(): ArchDocument {
  const doc = createDocument('Pictured')
  doc.nodes.n_a = createNode({ id: 'n_a', layerId: doc.layers[0].id })
  doc.views = [
    { id: 'v_lens', name: 'Lens', pose: { ...STANDS, position: [4, 4, 4] } },
    { id: 'v_deck', name: 'Deck', pose: { ...STANDS, projection: 'orthographic', zoom: 30 } },
  ]
  return doc
}

/** One export through the exporter's own door. `settle` is nought so that a row waits for nothing but the function. */
async function exported(options: ExportRequestOptions, format = 'png', doc = drawing()): Promise<void> {
  const exporter = new Exporter({ appUrl: () => 'http://app.test' })
  await exporter.export(doc, format, { settle: 0, ...options }).finally(() => exporter.close())
}

/** An AI factory with a story, a run to show the results of, and a movie. */
const factory = (): ArchDocument => applyOps(aiSoftwareFactory(), [{ op: 'setMovie', movie: 'Launch film', story: 'A chat message becomes a release', make: 'auto' }]).doc

/** What the page did after the document was laid, in order. */
const afterTheDocument = (): string[] => page.calls.slice(page.calls.indexOf('setDocument') + 1)

/** The other word of the two. */
const other = (word: Projection): Projection => (word === 'orthographic' ? 'perspective' : 'orthographic')

beforeEach(() => {
  page.jobs.length = 0
  page.calls.length = 0
  page.handed.length = 0
  page.opened = 0
})

describe.each<[Projection]>([['orthographic'], ['perspective']])('a 3D picture asked with "projection": "%s"', (word) => {
  /** The camera takes the pose it has with the word, at once: a pose that says no zoom keeps the size the camera shows. */
  const LAID = ['getPose', `setPose(${word}, zoom 0)`]

  it('the job says the word in one field, and the app\'s exporter is handed nothing of it', async () => {
    await exported({ projection: word })
    expect(Object.keys(page.jobs[0]).sort()).toEqual([...PLAIN_JOB, 'projection'].sort())
    expect(page.jobs[0].projection).toBe(word)
    expect(page.handed).toHaveLength(1)
    expect(page.handed[0]).not.toHaveProperty('projection')
  })

  it('with no camera asked: the word is laid, and the whole drawing is fitted for it before the picture', async () => {
    await exported({ projection: word })
    expect(afterTheDocument()).toEqual([...LAID, 'fit(all)', 'picture'])
  })

  it('with a preset camera: the word is laid after the preset, and the drawing is fitted again for it', async () => {
    await exported({ projection: word, view: 'front' })
    expect(afterTheDocument()).toEqual(['setView(front)', 'fit(all)', ...LAID, 'fit(all)', 'picture'])
  })

  it('with a saved view whose own projection is the other one: the word is laid over the view, which keeps its own frame', async () => {
    const saved = word === 'orthographic' ? 'Lens' : 'Deck'
    await exported({ projection: word, view: saved })
    expect(afterTheDocument()).toEqual([`setPose(${other(word)}, zoom ${word === 'orthographic' ? 1 : 30})`, ...LAID, 'picture'])
  })

  it('closed in on shapes: the word is laid before the camera closes in', async () => {
    await exported({ projection: word, shapes: ['n_a'] })
    expect(afterTheDocument()).toEqual([...LAID, 'fit(all)', ...CLOSED_IN, 'picture'])
  })

  it('a clip takes the word as a picture does', async () => {
    await exported({ projection: word }, 'gif')
    expect(page.jobs[0].projection).toBe(word)
    expect(afterTheDocument()).toEqual([...LAID, 'fit(all)', 'picture'])
  })

  it.each(['story', 'results', 'movie'])('is refused for "what": "%s" in one sentence, before a page is opened', async (what) => {
    await expect(exported({ projection: word, what } as ExportRequestOptions, what === 'results' ? 'png' : 'mp4', factory())).rejects.toMatchObject({ message: PROJECTION_NEEDS_A_CAMERA })
    expect(page.opened).toBe(0)
  })

  it.each<[string, string, ExportRequestOptions]>([
    ['a drawing as SVG', 'svg', {}],
    ['the file of the drawing', 'json', {}],
    ['a 3D model', 'glb', {}],
    ['a deck that leaves the picture of the view out', 'pptx', { includeView: false }],
    ['a PDF that leaves the picture of the view out', 'pdf', { includeView: false }],
    ['the text of a story', 'md', { what: 'story' }],
    ['the text of the results', 'md', { what: 'results' }],
  ])('is refused for %s, which no camera draws, in the same sentence, before anything is made', async (_file, format, options) => {
    await expect(exported({ projection: word, ...options }, format, factory())).rejects.toMatchObject({ message: PROJECTION_NEEDS_A_CAMERA })
    expect(page.opened).toBe(0)
  })

  it.each<[string, string, ExportRequestOptions]>([
    ['a PDF as it comes', 'pdf', {}],
    ['a deck that opens with a picture of the view', 'pptx', { includeView: true }],
  ])('%s takes the word: the job says it', async (_file, format, options) => {
    await exported({ projection: word, ...options }, format)
    expect(page.jobs[0].projection).toBe(word)
  })

  it('a deck with nothing said of its first picture is made as it is without the word: no page is opened', async () => {
    await exported({ projection: word }, 'pptx')
    expect(page.opened).toBe(0)
  })
})

describe.each<[Projection]>([['orthographic'], ['perspective']])('the 2D view asked with a camera is a picture of the 3D view, and takes "projection": "%s"', (word) => {
  const LAID = ['getPose', `setPose(${word}, zoom 0)`]

  it('with a preset camera: the job says the word, and it is laid after the preset with the drawing fitted again', async () => {
    await exported({ mode: '2d', view: 'front', projection: word })
    expect(Object.keys(page.jobs[0]).sort()).toEqual([...PLAIN_JOB, 'projection'].sort())
    expect(page.jobs[0].projection).toBe(word)
    expect(afterTheDocument()).toEqual(['setView(front)', 'fit(all)', ...LAID, 'fit(all)', 'picture'])
  })

  it('with a saved view whose own projection is the other one: the word is laid over the view, which keeps its own frame', async () => {
    await exported({ mode: '2d', view: word === 'orthographic' ? 'Lens' : 'Deck', projection: word })
    expect(page.jobs[0].projection).toBe(word)
    expect(afterTheDocument()).toEqual([`setPose(${other(word)}, zoom ${word === 'orthographic' ? 1 : 30})`, ...LAID, 'picture'])
  })
})

describe('a picture asked with no word on the projection', () => {
  it.each<[string, ExportRequestOptions, string[]]>([
    ['no camera', {}, ['picture']],
    ['a preset camera', { view: 'front' }, ['setView(front)', 'fit(all)', 'picture']],
    ['a saved view without perspective', { view: 'Deck' }, ['setPose(orthographic, zoom 30)', 'picture']],
    ['shapes to close in on', { shapes: ['n_a'] }, [...CLOSED_IN, 'picture']],
  ])('%s: the plain job, and the camera is given no projection', async (_camera, options, calls) => {
    await exported(options)
    expect(Object.keys(page.jobs[0]).sort()).toEqual(PLAIN_JOB)
    expect(afterTheDocument()).toEqual(calls)
  })

  it('a picture asked right after one with the word is handed the plain job: the word is of the one picture', async () => {
    const exporter = new Exporter({ appUrl: () => 'http://app.test' })
    try {
      await exporter.export(drawing(), 'png', { settle: 0, projection: 'orthographic' })
      page.calls.length = 0
      await exporter.export(drawing(), 'png', { settle: 0 })
    } finally {
      await exporter.close()
    }
    expect(Object.keys(page.jobs[1]).sort()).toEqual(PLAIN_JOB)
    expect(afterTheDocument()).toEqual(['picture'])
    expect(page.opened).toBe(2)
  })
})

describe('the 2D view asked with a camera and no word on the projection', () => {
  it.each<[string, string[]]>([
    ['front', ['setView(front)', 'fit(all)', 'picture']],
    ['Lens', ['setPose(perspective, zoom 1)', 'picture']],
  ])('%s: the plain job, and the camera is asked nothing new', async (view, calls) => {
    await exported({ mode: '2d', view })
    expect(Object.keys(page.jobs[0]).sort()).toEqual(PLAIN_JOB)
    expect(afterTheDocument()).toEqual(calls)
  })
})

describe('"options.projection" is one of two words', () => {
  it('a long text beside the text of a story is refused in the same sentence, before the text is written', async () => {
    const long = 'flat\n'.repeat(200_000)
    await expect(exported({ projection: long as Projection, what: 'story' }, 'md', factory())).rejects.toThrow(/^"options\.projection" must be "perspective" or "orthographic"\.$/)
    expect(page.opened).toBe(0)
  })

  it.each<[string, string, unknown]>([
    ['another text', 'png', 'flat'],
    ['a number', 'png', 1],
    ['null', 'png', null],
    ['a list', 'png', ['orthographic']],
    ['an object', 'png', { projection: 'orthographic' }],
    ['another text, for a format that is made without a page', 'svg', 'ortho'],
  ])('%s is refused in one sentence that says nothing of it back, before a page is opened', async (_what, format, value) => {
    await expect(exported({ projection: value as Projection }, format)).rejects.toThrow(/^"options\.projection" must be "perspective" or "orthographic"\.$/)
    expect(page.opened).toBe(0)
  })
})

describe('the flat view has no perspective to choose', () => {
  it('"perspective" is refused in one sentence, before a page is opened', async () => {
    await expect(exported({ mode: '2d', projection: 'perspective' })).rejects.toThrow(/^The flat view has no perspective: leave the projection out, or ask for the 3D view\.$/)
    expect(page.opened).toBe(0)
  })

  /** A drawing with one more saved view, which looks straight down without perspective: the 2D view stays flat for it. */
  function withPlan(): ArchDocument {
    const doc = drawing()
    doc.views.push({ id: 'v_plan', name: 'Plan', pose: { position: [3, 40, 5], target: [3, 0, 5], projection: 'orthographic', zoom: 2 } })
    return doc
  }

  it('a saved view that looks straight down without perspective is the flat view too: "perspective" is refused in that sentence', async () => {
    await expect(exported({ mode: '2d', view: 'Plan', projection: 'perspective' }, 'png', withPlan())).rejects.toThrow(/^The flat view has no perspective: leave the projection out, or ask for the 3D view\.$/)
    expect(page.opened).toBe(0)
  })

  it('with that saved view "orthographic" changes nothing: the plain job, and the camera takes the view alone', async () => {
    await exported({ mode: '2d', view: 'Plan', projection: 'orthographic' }, 'png', withPlan())
    expect(Object.keys(page.jobs[0]).sort()).toEqual(PLAIN_JOB)
    expect(afterTheDocument()).toEqual(['setPose(orthographic, zoom 2)', 'picture'])
  })

  it('"orthographic" is taken and changes nothing: the plain job, and the camera is asked nothing', async () => {
    await exported({ mode: '2d', projection: 'orthographic' })
    expect(Object.keys(page.jobs[0]).sort()).toEqual(PLAIN_JOB)
    expect(page.handed[0]).not.toHaveProperty('projection')
    expect(afterTheDocument()).toEqual(['picture'])
  })
})

describe('the sentence that refuses a projection for a file that no camera draws', () => {
  it('begins with what to do and has 130 letters at the most', () => {
    expect(PROJECTION_NEEDS_A_CAMERA).toMatch(/^Leave the projection out: /)
    expect(PROJECTION_NEEDS_A_CAMERA.length).toBeLessThanOrEqual(130)
  })
})
