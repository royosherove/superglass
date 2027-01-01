import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { applyOps } from '../src/api'
import { createDocument, createLayer, createNode } from '../src/model/defaults'
import type { ArchDocument } from '../src/model/types'
import { TECH } from '../src/name.mjs'
import { aiSoftwareFactory } from '../src/samples/softwareFactory'
import { startServer } from './app'
import { ONLY_WAY } from './pictureNames'
import { Exporter, shapesNamed } from './render'
import type { ExportedFile, ExportRequestOptions } from './render'

/**
 * A picture asked with "only" shows the shapes that are named alone, each where it stands in the picture of the
 * whole diagram. Held here without Chromium: the browser is a stand-in that keeps the job it was handed AND RUNS
 * the exporter's own function against a stand-in of the app's window. That window says in which order its camera
 * and its "Show only" were called, and its exporter keeps the options it was handed.
 */

// `build`: what the stand-in of the app knows. `old`: a build from before the frame of the whole diagram.
const page = vi.hoisted(() => ({ jobs: [] as Array<Record<string, unknown>>, calls: [] as string[], handed: [] as Array<Record<string, unknown>>, build: 'new' as 'new' | 'old' }))

vi.mock('playwright-core', () => {
  let laid: unknown
  const stands = { position: [10, 10, 10], target: [0, 0, 0], projection: 'perspective', zoom: 1 }
  const camera = {
    setView: (preset: string) => void page.calls.push(`setView(${preset})`),
    getPose: () => (page.calls.push('getPose'), stands),
    setPose: async () => void page.calls.push('setPose'),
    fit: (what: string | string[]) => void page.calls.push(`fit(${String(what)})`),
  }
  const app = {
    useDoc: { getState: () => ({ setDocument: (doc: unknown) => ((laid = doc), void page.calls.push('setDocument')), doc: laid }) },
    useUI: { getState: () => ({ showOnly: (ids: string[]) => void page.calls.push(`showOnly(${ids.join(',')})`) }) },
    bridge: { root: {}, camera },
    exportApi: {
      exportDiagram: async (_format: string, options: Record<string, unknown>) => (page.handed.push(options), page.calls.push('picture'), { blob: new Blob([]), filename: 'picture' }),
      get FRAMINGS() {
        return page.build === 'new' ? ['view', 'fit', 'whole'] : undefined
      },
    },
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
  const context = { newPage: async () => standIn, close: async () => undefined }
  return { chromium: { launch: async () => ({ newContext: async () => context, close: async () => undefined }) } }
})

/** What a plain job holds: a job that says nothing of "only" has these keys and no other. */
const PLAIN_JOB = ['doc', 'focus', 'format', 'options', 'run', 'settle', 'view']

/** Two layers: Ann, Bob and a second Bob on the ground, Cy on the upper one, and a saved view. */
function drawing(): ArchDocument {
  const doc = createDocument('Pictured')
  const upper = createLayer('Upper', 1, 'l_upper')
  doc.layers.push(upper)
  const ground = doc.layers[0].id
  doc.nodes.n_ann = createNode({ id: 'n_ann', layerId: ground, label: 'Ann' })
  doc.nodes.n_bob = createNode({ id: 'n_bob', layerId: ground, label: 'Bob  the Builder' })
  doc.nodes.n_bob2 = createNode({ id: 'n_bob2', layerId: ground, label: 'bob the builder' })
  doc.nodes.n_cy = createNode({ id: 'n_cy', layerId: upper.id, label: 'Cy' })
  // A shape whose label is the id of another: the id is found first.
  doc.nodes.n_dee = createNode({ id: 'n_dee', layerId: upper.id, label: 'n_ann' })
  doc.views = [{ id: 'v_near', name: 'Near', pose: { position: [4, 4, 4], target: [0, 0, 0], projection: 'perspective', zoom: 1 } }]
  return doc
}

/** One export through the exporter's own door. `settle` is nought so that a row waits for nothing but the function. */
async function exported(options: Record<string, unknown>, format = 'png', doc = drawing()): Promise<ExportedFile> {
  const exporter = new Exporter({ appUrl: () => 'http://app.test' })
  return exporter.export(doc, format, { settle: 0, ...options } as ExportRequestOptions).finally(() => exporter.close())
}

/** What an export answers that is refused; nothing where it is answered. */
async function refusal(options: Record<string, unknown>, format = 'png', doc = drawing()): Promise<{ message: string; status: unknown; pages: number }> {
  try {
    await exported(options, format, doc)
  } catch (error) {
    return { message: (error as Error).message, status: (error as { status?: unknown }).status, pages: page.jobs.length }
  }
  return { message: '', status: undefined, pages: page.jobs.length }
}

/** What the page did after the document was laid, in order. */
const afterTheDocument = (): string[] => page.calls.slice(page.calls.indexOf('setDocument') + 1)

beforeEach(() => {
  page.jobs.length = 0
  page.calls.length = 0
  page.handed.length = 0
  page.build = 'new'
})

describe('the shapes that "only" names', () => {
  it('are read by id before a label, a label without its case and its runs of blanks, and a label that several shapes wear names them all', async () => {
    await exported({ only: ['n_ann', 'BOB THE   builder', 'Cy'] })
    expect(page.jobs[0].only).toEqual(['n_ann', 'n_bob', 'n_bob2', 'n_cy'])
  })

  it('one name alone is taken as a list of one', async () => {
    await exported({ only: 'Cy' })
    expect(page.jobs[0].only).toEqual(['n_cy'])
  })

  it('are read by the reader that reads "shapes", which says the name of its field', async () => {
    expect(shapesNamed(drawing(), ['Ann', 'n_cy'], 'only')).toEqual(shapesNamed(drawing(), ['Ann', 'n_cy'], 'shapes'))
    expect((await refusal({ only: 'Nobody' })).message).toBe('"options.only" "Nobody" is not the id or the label of a shape in this diagram.')
    expect((await refusal({ shapes: 'Nobody' })).message).toBe('"options.shapes" "Nobody" is not the id or the label of a shape in this diagram.')
  })

  it('one text with commas is a list, where it is not the id or the label of one shape', async () => {
    await exported({ only: 'n_ann, Cy,Bob the builder' })
    expect(page.jobs[0].only).toEqual(['n_ann', 'n_cy', 'n_bob', 'n_bob2'])
    const doc = drawing()
    doc.nodes.n_cy.label = 'Ann, Cy'
    const named = (written: string | string[]) => shapesNamed(doc, written, 'shapes')
    expect(named('ann,  cy')).toEqual(['n_cy'])
    expect(named('n_ann,n_cy')).toEqual(['n_ann', 'n_cy'])
    // In a list each text is one name, as it was sent.
    expect(() => named(['n_ann,n_cy'])).toThrow('"options.shapes" "n_ann,n_cy" is not the id or the label of a shape in this diagram.')
    for (const [text, unknown] of [['n_ann,Nobody', 'Nobody'], [',', ','], ['Nobody', 'Nobody']]) expect((await refusal({ shapes: text })).message).toBe(`"options.shapes" "${unknown}" is not the id or the label of a shape in this diagram.`)
  })

  it('a name that is a word of every object finds no shape', async () => {
    for (const word of ['constructor', '__proto__', 'toString', 'hasOwnProperty']) {
      expect((await refusal({ only: [word] })).message).toBe(`"options.only" "${word}" is not the id or the label of a shape in this diagram.`)
    }
  })

  it('1,000 names on a drawing of 1,000 shapes read the label of each shape once', () => {
    const doc = createDocument('Large')
    let read = 0
    for (let i = 0; i < 1000; i++) {
      const node = createNode({ id: `n_${i}`, layerId: doc.layers[0].id })
      Object.defineProperty(node, 'label', { get: () => (read++, `Shape ${i}`), enumerable: true })
      doc.nodes[node.id] = node
    }
    const named = shapesNamed(doc, Array.from({ length: 1000 }, (_, i) => `shape ${999 - i}`), 'only')
    expect(named).toHaveLength(1000)
    expect(named[0]).toBe('n_999')
    expect(read).toBe(1000)
  })

  it('1,000 names of one label that 1,000 shapes wear name 1,000 shapes: a shape is named once, however many names find it', () => {
    const doc = createDocument('Same')
    for (let i = 0; i < 1000; i++) doc.nodes[`n_${i}`] = createNode({ id: `n_${i}`, layerId: doc.layers[0].id, label: 'Same' })
    const named = shapesNamed(doc, Array.from({ length: 1000 }, () => 'same'), 'only')
    expect(named).toHaveLength(1000)
    expect(named.slice(0, 2)).toEqual(['n_0', 'n_1'])
    expect(shapesNamed(drawing(), ['Cy', 'n_ann', 'Ann', 'bob the builder', 'n_bob', 'cy'], 'shapes')).toEqual(['n_cy', 'n_ann', 'n_bob', 'n_bob2'])
  })
})

describe('a picture asked with "only"', () => {
  it('the job names the shapes in one field, the app\'s exporter is handed nothing of them, and the document is handed whole', async () => {
    const doc = drawing()
    const before = structuredClone(doc)
    await exported({ only: ['Ann', 'Cy'] }, 'png', doc)
    expect(Object.keys(page.jobs[0]).sort()).toEqual([...PLAIN_JOB, 'only'].sort())
    expect(page.jobs[0].focus).toBeNull()
    expect(page.handed).toHaveLength(1)
    expect(page.handed[0]).not.toHaveProperty('only')
    expect(doc).toEqual(before)
    expect(Object.keys((page.jobs[0].doc as ArchDocument).nodes)).toEqual(Object.keys(before.nodes))
    expect((page.jobs[0].doc as ArchDocument).layers.map((layer) => layer.visible)).toEqual([true, true])
  })

  it('the shapes are taken out by the page\'s own "Show only" after the camera stands as for the whole diagram, and the camera is not asked again', async () => {
    await exported({ only: ['Ann', 'Cy'] })
    expect(afterTheDocument()).toEqual(['showOnly(n_ann,n_cy)', 'picture'])
    page.calls.length = 0
    await exported({ only: ['Ann', 'Cy'], view: 'front', projection: 'orthographic' })
    expect(afterTheDocument()).toEqual(['setView(front)', 'fit(all)', 'getPose', 'setPose', 'fit(all)', 'showOnly(n_ann,n_cy)', 'picture'])
    page.calls.length = 0
    await exported({ only: 'Cy', view: 'Near' })
    expect(afterTheDocument()).toEqual(['setPose', 'showOnly(n_cy)', 'picture'])
  })

  it.each([
    [undefined, 'whole'],
    ['fit', 'whole'],
    ['view', 'view'],
  ])('with "framing" %s the app is asked for the frame "%s"', async (framing, asked) => {
    await exported({ only: 'Ann', ...(framing ? { framing } : {}) })
    expect(page.handed[0].framing).toBe(asked)
  })

  it('goes with the flat view, a camera, a projection, the names of the layers, the labels, a background, a theme and a size', async () => {
    await exported({ only: 'Ann', mode: '2d' })
    await exported({ only: 'Ann', view: 'iso', projection: 'orthographic', layerNames: false, labelMode: 'flat', background: 'transparent', theme: 'light', width: 1920, height: 1080 })
    expect(page.handed).toHaveLength(2)
    expect(page.handed[1]).toMatchObject({ framing: 'whole', background: 'transparent', width: 1920, height: 1080 })
  })

  it('a picture asked right after it is handed the plain job, with the frame it always had', async () => {
    const exporter = new Exporter({ appUrl: () => 'http://app.test' })
    await exporter.export(drawing(), 'png', { settle: 0, only: 'Ann' } as ExportRequestOptions)
    await exporter.export(drawing(), 'png', { settle: 0 }).finally(() => exporter.close())
    expect(Object.keys(page.jobs[1]).sort()).toEqual(PLAIN_JOB)
    expect(page.handed[1].framing).toBe('fit')
    expect(page.calls.filter((call) => call.startsWith('showOnly'))).toHaveLength(1)
  })

  it('shows the named shapes of the layers that are shown and says nothing of the others', async () => {
    const doc = drawing()
    doc.layers[1].visible = false
    await exported({ only: ['Ann', 'Cy'] }, 'png', doc)
    expect(page.jobs[0].only).toEqual(['n_ann', 'n_cy'])
  })

  it('a page of a build that does not know the frame of the whole diagram refuses, and takes no picture', async () => {
    page.build = 'old'
    expect((await refusal({ only: 'Ann' })).message).toBe('The png export failed: This build of the web app cannot show some shapes alone. Build the app again ("npm run build").')
    expect(page.calls).not.toContain('picture')
    expect(page.calls.some((call) => call.startsWith('showOnly'))).toBe(false)
  })
})

describe('the answer to a picture asked with "only"', () => {
  it('says how many shapes the picture shows alone: each shape once, of the layers that are shown', async () => {
    expect((await exported({ only: 'Ann' })).only).toBe(1)
    expect((await exported({ only: ['bob the builder', 'n_bob', 'Ann', 'Ann', 'Cy'] })).only).toBe(4)
    const doc = drawing()
    doc.layers[1].visible = false
    expect((await exported({ only: ['Ann', 'Cy', 'n_dee'] }, 'png', doc)).only).toBe(1)
  })

  it('says nothing of it under a picture of every shape', async () => {
    expect(await exported({})).not.toHaveProperty('only')
  })

  it('goes out from the route in the header of every word, and a picture of every shape has no such header', async () => {
    const root = await mkdtemp(path.join(tmpdir(), 'picture-only-route-'))
    await mkdir(path.join(root, 'app'))
    await writeFile(path.join(root, 'app', 'index.html'), '<!doctype html><html><body></body></html>')
    const running = await startServer({ dir: path.join(root, 'diagrams'), port: 0, watch: false, appDir: path.join(root, 'app'), agents: false })
    try {
      await running.workspace.create({ id: 'pictured', name: 'Pictured', ops: ['Ann', 'Bob', 'Bob', 'Cy'].map((label) => ({ op: 'addShape', label })) })
      const asked = async (options: Record<string, unknown>): Promise<Array<string | null>> => {
        const answer = await fetch(`${running.url}/api/diagrams/pictured/export`, { method: 'POST', body: JSON.stringify({ format: 'png', options: { settle: 0, ...options } }) })
        expect(answer.status, await answer.text()).toBe(200)
        return TECH.header.read.map((head) => answer.headers.get(`${head}only`))
      }
      expect(await asked({ only: ['bob', 'Ann', 'ann'] })).toEqual(TECH.header.read.map(() => '3'))
      expect(await asked({})).toEqual(TECH.header.read.map(() => null))
    } finally {
      await running.close()
      await rm(root, { recursive: true, force: true })
    }
  })
})

describe('"only" is refused before a browser is asked', () => {
  const factory = (): ArchDocument => applyOps(aiSoftwareFactory(), [{ op: 'setMovie', movie: 'Launch film', story: 'A chat message becomes a release', make: 'auto' }]).doc
  const MUST = '"options.only" must be the id or the label of a shape, or a list of them.'
  const AS_DRAWN = (field: string): string => `"options.only" is for a picture of the diagram as it is drawn: leave "options.${field}" out.`
  const refused = async (options: Record<string, unknown>, format = 'png', doc = drawing()): Promise<string> => {
    const said = await refusal(options, format, doc)
    expect(said.status).toBe(400)
    expect(said.pages).toBe(0)
    return said.message
  }

  it.each([[null], [''], ['   '], [[]], [5], [['Ann', 5]], [['Ann', ['Cy']]], [[{ id: 'n_ann' }]], [['Ann', '']], [{ 0: 'Ann' }]])('%j is no name and no list of names', async (written) => {
    expect(await refused({ only: written })).toBe(MUST)
  })

  it('more names than the diagram has shapes', async () => {
    expect(await refused({ only: Array.from({ length: 5001 }, () => 'Ann') })).toBe('"options.only" names 5,001 shapes and this diagram has 5.')
  })

  it.each([
    ['shapes', { shapes: 'Cy' }],
    ['layer', { layer: 'Upper' }],
  ])('beside "%s", which closes in', async (field, other) => {
    expect(await refused({ only: 'Ann', ...other })).toBe(`"options.only" keeps the frame of the whole diagram and "options.${field}" closes in: send one of the two.`)
  })

  it('with a run, a movie or something else than the diagram: the first such field is named', async () => {
    const doc = factory()
    const shape = Object.keys(doc.nodes)[0]
    for (const [field, other] of [
      ['scenario', { scenario: 'A day', beat: 1 }],
      ['beat', { beat: 2 }],
      ['lens', { lens: 'cost' }],
      ['movie', { movie: 'Launch film' }],
      ['second', { second: 1 }],
      ['what', { what: 'movie' }],
    ] as const) {
      expect(await refused({ only: shape, ...other }, 'png', doc)).toBe(AS_DRAWN(field))
    }
    expect(await refused({ only: shape, what: 'document' }, 'md', doc)).toBe(AS_DRAWN('what'))
    // The diagram said by its own word is the diagram.
    await exported({ only: shape, what: 'diagram' }, 'png', doc)
    expect(page.jobs).toHaveLength(1)
  })

  it.each(['svg', 'pptx', 'pdf', 'mp4', 'webm', 'gif', 'glb', 'json'])('with the format %s, which is no picture', async (format) => {
    expect(await refused({ only: 'Ann' }, format)).toBe(`"options.only" is for a picture (png, jpeg, webp), not for ${format}.`)
  })

  it('with md, which the diagram has not, the sentence of the format stands', async () => {
    expect((await refusal({ only: 'Ann' }, 'md')).message).not.toContain('options.only')
  })

  it('where no named shape is on a layer that is shown', async () => {
    const doc = drawing()
    doc.layers[1].visible = false
    expect(await refused({ only: ['Cy', 'n_dee'] }, 'png', doc)).toBe('No shape of "options.only" is on a layer that is shown, so the picture would be empty.')
  })

  it('jpeg and webp are pictures', async () => {
    await exported({ only: 'Ann' }, 'jpeg')
    await exported({ only: 'Ann' }, 'webp')
    expect(page.handed).toHaveLength(2)
  })
})

describe('the sentence of "only"', () => {
  it('says what the picture shows and that nothing of the diagram changes, on lines that both doors can say', () => {
    expect(ONLY_WAY).toContain('where it stands in the picture of the whole diagram')
    expect(ONLY_WAY).toContain('Nothing of the diagram changes.')
    expect(ONLY_WAY).not.toMatch(/\n/)
  })
})
