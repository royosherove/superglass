import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createDocument, createNode } from '../src/model/defaults'
import { newSubDiagram } from '../src/model/diagrams'
import type { ArchDocument, SavedView } from '../src/model/types'
import { cameraStandsNamesUp, namesShownLying } from './pictureNames'
import { Exporter } from './render'
import type { ExportRequestOptions } from './render'

/** The name that the app's handle had before: a page of an older build hangs the app under it alone. */
const EARLIER = '__arch3d'

/**
 * A picture asked with "shapes" and labels "document" drew some names lying and some facing the camera. On a
 * drawing whose labels lie, the names that faced the camera were the readable names: a switch of the page that is on in every
 * new browser and that no request reached. Held here without Chromium: the browser is a stand-in that keeps the
 * job it was handed AND RUNS the exporter's own function against a stand-in of the app's window, which says in
 * which order it was called.
 */

// `handle`: the name under which the stand-in window holds the app. `ready`: what the exporter waits for before it takes a page for started.
// `older`: the page is of a build whose handle does not give the writer of the layer names choice.
const page = vi.hoisted(() => ({ jobs: [] as Array<Record<string, unknown>>, calls: [] as string[], handle: '__app', ready: [] as Array<() => boolean>, older: false }))
/** The handle's own name: the stand-in app lies under it unless a row says another. */
const OWN = page.handle

vi.mock('playwright-core', () => {
  // The slice of the app's window the function reaches first. It has no stage, so the function ends at the camera, after the document is laid.
  const older = {
    useDoc: { getState: () => ({ setDocument: () => void page.calls.push('setDocument') }) },
    useUI: { getState: () => ({ setNames: (on: boolean) => void page.calls.push(`setNames(${on})`) }) },
  }
  const app = { ...older, chooseLayerNames: (shown: string) => void page.calls.push(`chooseLayerNames(${shown})`) }
  const standIn = {
    on: () => undefined,
    goto: async () => undefined,
    waitForFunction: async (ready: () => boolean) => void page.ready.push(ready),
    // A page is asked twice: for its fonts, and then, with the job, for the picture.
    evaluate: async (inPage: (job: unknown) => Promise<unknown>, job?: Record<string, unknown>) => {
      if (job === undefined) return undefined
      page.jobs.push(job)
      vi.stubGlobal('window', { [page.handle]: page.older ? older : app })
      await inPage(job).catch(() => undefined)
      vi.unstubAllGlobals()
      return { base64: '', filename: 'picture' }
    },
  }
  const context = { newPage: async () => standIn, close: async () => undefined }
  return { chromium: { launch: async () => ({ newContext: async () => context, close: async () => undefined }) } }
})

/** What a plain job holds: a job that says nothing of the names has these keys and no other. */
const PLAIN_JOB = ['doc', 'focus', 'format', 'options', 'run', 'settle', 'view']

/** A drawing of one shape whose labels lie (the default of every document), or face the camera. */
function drawing(labelMode: 'flat' | 'billboard' = 'flat'): ArchDocument {
  const doc = createDocument('Pictured')
  doc.settings.labelMode = labelMode
  doc.nodes.n_a = createNode({ id: 'n_a', layerId: doc.layers[0].id })
  return doc
}

/** A saved view that looks at the middle from 1000 units away: straight down without perspective, which keeps the flat view flat, or tilted. */
const PLAN: SavedView = { id: 'v-plan', name: 'Plan', pose: { position: [0, 1000, 0], target: [0, 0, 0], projection: 'orthographic', zoom: 1 } }
const TILTED: SavedView = { id: 'v-tilted', name: 'Tilted', pose: { position: [0, 800, 600], target: [0, 0, 0], projection: 'orthographic', zoom: 1 } }

/** The drawing with those two saved views. */
function drawingWithViews(): ArchDocument {
  return { ...drawing(), views: [PLAN, TILTED] }
}

/** A picture through the exporter's own door: the job the page was handed, and what the function did with the app, in order. */
async function pictured(doc: ArchDocument, options: ExportRequestOptions): Promise<{ job: Record<string, unknown>; calls: string[] }> {
  const exporter = new Exporter({ appUrl: () => 'http://app.test' })
  try {
    await exporter.export(doc, 'png', options)
  } finally {
    await exporter.close()
  }
  expect(page.jobs).toHaveLength(1)
  return { job: page.jobs[0], calls: [...page.calls] }
}

const LYING: Array<[string, ArchDocument, ExportRequestOptions]> = [
  ['"flat" was asked', drawing(), { labelMode: 'flat' }],
  ['"flat" was asked of a drawing whose labels face the camera', drawing('billboard'), { labelMode: 'flat' }],
  ['"document" was asked and the document says flat', drawing(), { labelMode: 'document' }],
  ['"document" was asked, closed in on shapes', drawing(), { labelMode: 'document', shapes: ['n_a'], width: 1280, height: 800 }],
  ['"flat" was asked of the flat view with a preset camera, which is a picture of the 3D view', drawing(), { mode: '2d', view: 'iso', labelMode: 'flat' }],
  ['"document" was asked of the flat view with a preset camera and the document says flat', drawing(), { mode: '2d', view: 'top', labelMode: 'document' }],
  ['"flat" was asked of the flat view with a saved view that is tilted', drawingWithViews(), { mode: '2d', view: 'Tilted', labelMode: 'flat' }],
]

const AS_BEFORE: Array<[string, ArchDocument, ExportRequestOptions]> = [
  ['no word on labels (the route, export_diagram, a film, the PowerPoint)', drawing(), {}],
  ['"billboard" was asked', drawing(), { labelMode: 'billboard' }],
  ['"document" was asked and the document\'s labels face the camera', drawing('billboard'), { labelMode: 'document' }],
  ['a flat picture, with "flat" asked', drawing(), { mode: '2d', labelMode: 'flat' }],
  ['a flat picture, with "document" asked', drawing(), { mode: '2d', labelMode: 'document' }],
  ['the flat view with a saved view that looks straight down without perspective, with "flat" asked', drawingWithViews(), { mode: '2d', view: 'Plan', labelMode: 'flat' }],
  ['the flat view with that saved view, with "document" asked', drawingWithViews(), { mode: '2d', view: 'v-plan', labelMode: 'document' }],
  ['the flat view with a preset camera and no word on labels', drawing(), { mode: '2d', view: 'iso' }],
]

beforeEach(() => {
  page.jobs.length = 0
  page.calls.length = 0
  page.handle = OWN
  page.ready.length = 0
  page.older = false
})

describe('a 3D picture whose labels lie, because the caller wrote so, has every name as the document has it', () => {
  it.each(LYING)('%s: the job handed to the page says the names are the document\'s', async (_asked, doc, options) => {
    const { job } = await pictured(doc, options)
    expect(job.names).toBe('document')
    expect((job.doc as ArchDocument).settings.labelMode).toBe('flat')
  })

  it.each(LYING)('%s: the page switches the readable names off BEFORE the document is laid', async (_asked, doc, options) => {
    expect((await pictured(doc, options)).calls).toEqual(['setNames(false)', 'setDocument'])
  })
})

describe('a picture nobody asked to lie is as it was: the page\'s switch is not touched', () => {
  it.each(AS_BEFORE)('%s: the plain job, and the document is laid with no word on the names', async (_asked, doc, options) => {
    const { job, calls } = await pictured(doc, options)
    expect(Object.keys(job).sort()).toEqual(PLAIN_JOB)
    expect(calls).toEqual(['setDocument'])
  })

  it('a film of a flat document hands the plain job too', async () => {
    const exporter = new Exporter({ appUrl: () => 'http://app.test' })
    await exporter.export(drawing(), 'mp4', {}).finally(() => exporter.close())
    expect(Object.keys(page.jobs[0]).sort()).toEqual(PLAIN_JOB)
    expect(page.calls).toEqual(['setDocument'])
  })
})

describe('a 3D picture asked with "layerNames": false has no name of a layer where the sheets are hidden', () => {
  it('the job says so, the app\'s exporter is handed nothing of it, and the page lets the names go once, BEFORE the document is laid', async () => {
    const { job, calls } = await pictured(drawing(), { layerNames: false })
    expect(Object.keys(job).sort()).toEqual([...PLAIN_JOB, 'layerNames'].sort())
    expect(job.layerNames).toBe(false)
    expect(job.options).not.toHaveProperty('layerNames')
    expect(calls).toEqual(['chooseLayerNames(never)', 'setDocument'])
  })

  it.each<[string, ExportRequestOptions]>([
    ['a preset camera', { mode: '2d', view: 'iso', layerNames: false }],
    ['a saved view that is tilted', { mode: '2d', view: 'Tilted', layerNames: false }],
  ])('the flat view asked with %s is a picture of the 3D view: the job says so there too', async (_camera, options) => {
    const { job, calls } = await pictured(drawingWithViews(), options)
    expect(job.layerNames).toBe(false)
    expect(calls).toEqual(['chooseLayerNames(never)', 'setDocument'])
  })

  it.each<[string, ExportRequestOptions]>([
    ['"layerNames": true', { layerNames: true }],
    ['"layerNames": false in the flat view of a drawing whose layers lie over one another, which has no name of a layer', { mode: '2d', layerNames: false }],
    ['"layerNames": false in the flat view with a saved view that looks straight down without perspective', { mode: '2d', view: 'Plan', layerNames: false }],
    ['the flat view with a preset camera and no word on the names of the layers', { mode: '2d', view: 'iso' }],
  ])('%s: the plain job, and the page is told nothing of the names of the layers', async (_asked, options) => {
    const { job, calls } = await pictured(drawingWithViews(), options)
    expect(Object.keys(job).sort()).toEqual(PLAIN_JOB)
    expect(job.options).not.toHaveProperty('layerNames')
    expect(calls).toEqual(['setDocument'])
  })

  it('a picture asked right after, with no word, is handed the plain job: the choice is of the one picture', async () => {
    await pictured(drawing(), { layerNames: false })
    page.jobs.length = 0
    page.calls.length = 0
    const { job, calls } = await pictured(drawing(), {})
    expect(Object.keys(job).sort()).toEqual(PLAIN_JOB)
    expect(calls).toEqual(['setDocument'])
  })

  it('a page whose handle has no such writer lays the document as it always did', async () => {
    page.older = true
    expect((await pictured(drawing(), { layerNames: false })).calls).toEqual(['setDocument'])
  })
})

describe('the answer says that names lie only where the picture shows them lying', () => {
  /** A saved view that looks at the middle from 1000 units away and this high: 300 is under 17 degrees, 600 is 31. */
  const from = (name: string, height: number): SavedView => ({ id: `v-${name}`, name, pose: { position: [0, height, 1000], target: [0, 0, 0], projection: 'perspective', zoom: 1 } })
  const views = [from('Low', 300), from('High', 600)]

  it.each(['front', 'side', 'Front', 'low', 'v-Low'])('the camera "%s" stands every name up', (camera) => {
    expect(cameraStandsNamesUp(camera, views)).toBe(true)
  })

  it.each([undefined, 'iso', 'top', 'High', 'nowhere'])('the camera "%s" leaves names as they were asked', (camera) => {
    expect(cameraStandsNamesUp(camera, views)).toBe(false)
  })

  it('names asked to lie are shown lying from above, and not from a camera that stands them up', () => {
    const shown = (asked: 'flat' | 'billboard' | 'document', camera?: string): boolean => namesShownLying(asked, { mode: '3d', camera, views }, drawing())
    expect([shown('flat'), shown('flat', 'top'), shown('document', 'High')]).toEqual([true, true, true])
    expect([shown('flat', 'front'), shown('document', 'Low'), shown('billboard', 'top')]).toEqual([false, false, false])
  })
})

describe('the export finds the app on the page by its handle', () => {
  it('pictures the app that the page hangs under either name of its handle: its own, or the one that an older build hangs it by', async () => {
    const calls: Record<string, string[]> = {}
    for (const name of [OWN, EARLIER]) {
      page.jobs.length = 0
      page.calls.length = 0
      page.handle = name
      calls[name] = (await pictured(drawing(), {})).calls
    }
    expect(calls).toEqual({ [OWN]: ['setDocument'], [EARLIER]: ['setDocument'] })
  })

  it('takes a page for started under either name of the handle, and for not started while the window holds no handle', async () => {
    await pictured(drawing(), {})
    const [ready] = page.ready
    const started = (held: Record<string, unknown>): boolean => {
      vi.stubGlobal('window', held)
      try {
        return ready()
      } finally {
        vi.unstubAllGlobals()
      }
    }
    const app = { bridge: { root: {}, camera: {} } }
    expect([started({ [OWN]: app }), started({ [EARLIER]: app }), started({})]).toEqual([true, true, false])
  })
})

/** A drawing whose labels lie with two named boxes on one layer, the first pinned as said, and a diagram inside ("g_side") with one named box pinned to float. */
function pinned(own: 'flat' | 'billboard', labelMode: 'flat' | 'billboard' = 'flat'): ArchDocument {
  const doc = drawing(labelMode)
  const layerId = doc.layers[0].id
  doc.nodes = { n_own: createNode({ id: 'n_own', layerId, kind: 'box', label: 'Till' }), n_plain: createNode({ id: 'n_plain', layerId, kind: 'box', label: 'Shelf' }) }
  doc.nodes.n_own.style.labelMode = own
  const side = newSubDiagram('Side room', 'g_side')
  side.nodes.s_up = createNode({ id: 's_up', layerId: side.layers[0].id, kind: 'box', label: 'Crate' })
  side.nodes.s_up.style.labelMode = 'billboard'
  doc.nodes.n_plain.explodesTo = side.id
  doc.diagrams = { [side.id]: side }
  return doc
}

/** What each shape of a job's document says of its own label mode, in the diagram drawn and in each one inside. */
function pinsOf(doc: ArchDocument): Record<string, unknown> {
  const shapes = [doc, ...Object.values(doc.diagrams ?? {})].flatMap((diagram) => Object.values(diagram.nodes))
  return Object.fromEntries(shapes.filter((node) => 'labelMode' in node.style).map((node) => [node.id, node.style.labelMode]))
}

describe('a shape whose file says its own label mode, in a picture', () => {
  it('"flat": the document of the job has no pin, in the main diagram and in the one inside, and the page is told that the names are the document\'s', async () => {
    const { job, calls } = await pictured(pinned('billboard'), { labelMode: 'flat' })
    expect(pinsOf(job.doc as ArchDocument)).toEqual({})
    expect(job.names).toBe('document')
    expect(calls).toEqual(['setNames(false)', 'setDocument'])
  })

  it('"flat" of a 3D model file: the document handed to the page has no pin either', async () => {
    const exporter = new Exporter({ appUrl: () => 'http://app.test' })
    await exporter.export(pinned('billboard'), 'glb', { labelMode: 'flat' }).finally(() => exporter.close())
    expect(page.jobs).toHaveLength(1)
    expect(pinsOf(page.jobs[0].doc as ArchDocument)).toEqual({})
    expect((page.jobs[0].doc as ArchDocument).settings.labelMode).toBe('flat')
  })

  it('"document" on a drawing whose labels lie, with one shown shape pinned to float: the pin stands in the job and the page keeps its readable names', async () => {
    const { job, calls } = await pictured(pinned('billboard'), { labelMode: 'document' })
    expect(pinsOf(job.doc as ArchDocument)).toEqual({ n_own: 'billboard', s_up: 'billboard' })
    expect(Object.keys(job).sort()).toEqual(PLAIN_JOB)
    expect(calls).toEqual(['setDocument'])
  })

  it.each<[string, (doc: ArchDocument) => void]>([
    ['on a hidden layer', (doc) => void (doc.layers = [{ ...doc.layers[0], visible: false }])],
    ['on a shape with no name', (doc) => void (doc.nodes.n_own.label = ' ')],
    ['in another diagram than the one pictured', (doc) => void (doc.nodes.n_own.style.labelMode = 'flat')],
  ])('"document" on that drawing with the pin to float %s: the page is told that the names are the document\'s', async (_where, turn) => {
    const doc = pinned('billboard')
    turn(doc)
    const { job, calls } = await pictured(doc, { labelMode: 'document' })
    expect(job.names).toBe('document')
    expect(calls).toEqual(['setNames(false)', 'setDocument'])
  })

  it('"document" of the diagram inside, whose one shape floats: the page keeps its readable names, whatever the main diagram pins', async () => {
    const { job } = await pictured(pinned('flat'), { labelMode: 'document', diagram: 'g_side' })
    expect(job).not.toHaveProperty('names')
  })

  it('the default "billboard": a shape pinned flat keeps its pin in the job, and the page is told nothing', async () => {
    const { job, calls } = await pictured(pinned('flat'), { labelMode: 'billboard' })
    expect(pinsOf(job.doc as ArchDocument)).toEqual({ n_own: 'flat', s_up: 'billboard' })
    expect((job.doc as ArchDocument).settings.labelMode).toBe('billboard')
    expect(calls).toEqual(['setDocument'])
  })

  it('a json file asked with "flat" keeps every pin, in the main diagram and in the one inside', async () => {
    const exporter = new Exporter({ appUrl: () => 'http://app.test' })
    const written = await exporter.export(pinned('billboard'), 'json', { labelMode: 'flat' }).finally(() => exporter.close())
    expect(page.jobs).toEqual([])
    expect(pinsOf(JSON.parse(new TextDecoder().decode(written.bytes)) as ArchDocument)).toEqual({ n_own: 'billboard', s_up: 'billboard' })
  })
})

describe('"options.labelMode" takes three values', () => {
  it('anything else is refused before a page is opened, with the three', async () => {
    const exporter = new Exporter({ appUrl: () => 'http://app.test' })
    await expect(exporter.export(drawing(), 'png', { labelMode: 'upright' as ExportRequestOptions['labelMode'] })).rejects.toThrow('"options.labelMode" must be "flat", "billboard" or "document".')
    expect(page.jobs).toEqual([])
  })
})

describe('"options.layerNames" is true or false', () => {
  it.each<[string, string, unknown]>([
    ['a text', 'png', 'no'],
    ['a number', 'png', 0],
    ['null', 'png', null],
    ['a list', 'png', [false]],
    ['a text, for a format that is made without a page', 'svg', 'false'],
  ])('%s is refused in one sentence that says nothing of it back, before a page is opened', async (_what, format, value) => {
    const exporter = new Exporter({ appUrl: () => 'http://app.test' })
    await expect(exporter.export(drawing(), format, { layerNames: value as boolean })).rejects.toThrow(/^"options\.layerNames" must be true or false\.$/)
    expect(page.jobs).toEqual([])
  })
})
