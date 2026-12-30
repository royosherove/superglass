import { beforeEach, describe, expect, it, vi } from 'vitest'
import * as rule from '../src/model/layersApart'
import { bakeryMovedApart, bakeryStack, pairsOverOneAnother } from '../src/model/testing/bakeryStack'
import type { ArchDocument, SavedView } from '../src/model/types'
import { serializeDocument } from '../src/model/validate'
import { EXPORT_LAYS_OUT_AT_MOST_MS, Exporter } from './render'
import type { ExportRequestOptions } from './render'

/**
 * Where the layers of a drawing that says `layersApart` stand in each file that the server hands out. Held here
 * without Chromium: the browser is a stand-in that keeps the job it was handed.
 */
const page = vi.hoisted(() => ({ jobs: [] as Array<{ doc: ArchDocument }> }))

// The rule as it is: a row lays a hand on it to say how much work it was.
vi.mock('../src/model/layersApart', async (original) => ({ ...(await original<typeof import('../src/model/layersApart')>()) }))

vi.mock('playwright-core', () => {
  const standIn = {
    on: () => undefined,
    goto: async () => undefined,
    waitForFunction: async () => undefined,
    // A page is asked twice: for its fonts, and then, with the job, for the file.
    evaluate: async (_inPage: unknown, job?: (typeof page.jobs)[number]) => {
      if (job !== undefined) page.jobs.push(job)
      return { base64: '', filename: 'picture' }
    },
  }
  const context = { newPage: async () => standIn, close: async () => undefined }
  return { chromium: { launch: async () => ({ newContext: async () => context, close: async () => undefined }) } }
})

const view = (id: string, position: [number, number, number], projection: 'orthographic' | 'perspective'): SavedView => ({ id, name: id, pose: { position, target: [0, 0, 0], projection, zoom: 1 } })

async function exported(doc: ArchDocument, format: string, options: ExportRequestOptions = {}): Promise<Uint8Array> {
  const exporter = new Exporter({ appUrl: () => 'http://app.test' })
  return exporter.export(doc, format, { settle: 0, ...options }).then(({ bytes }) => bytes).finally(() => exporter.close())
}

/** The drawing that the page is handed for a file. */
async function handed(format: string, options: ExportRequestOptions, doc = bakeryStack()): Promise<ArchDocument> {
  await exported(doc, format, options)
  expect(page.jobs).toHaveLength(1)
  return page.jobs[0].doc
}

beforeEach(() => {
  page.jobs = []
})

describe('a drawing whose layers lie apart in the flat view, handed to the page', () => {
  it.each<[string, string, ExportRequestOptions]>([
    ...['png', 'jpeg', 'webp', 'gif', 'mp4'].map((format): [string, string, ExportRequestOptions] => [`a ${format} of the flat view, which the page lays apart`, format, { mode: '2d' }]),
    ['two layers of three', 'png', { mode: '2d', layer: ['Shop', 'Stores'] }],
    ['a picture of the 3D view', 'png', { mode: '3d' }],
    ['a picture with no view asked, which is of the 3D view', 'png', {}],
    ['a picture asked flat from a camera that takes it into the 3D view', 'png', { mode: '2d', view: 'iso' }],
    ['a 3D model', 'glb', { mode: '2d' }],
    ['a PDF, whose flat pages the page lays apart', 'pdf', {}],
    ['one layer alone', 'png', { mode: '2d', layer: 'Kitchen' }],
  ])('%s: as the drawing has it, with its setting', async (_, format, options) => {
    const doc = await handed(format, options)
    expect(Object.values(doc.nodes).map((shape) => shape.position)).toEqual(Object.values(bakeryStack().nodes).map((shape) => shape.position))
    expect(doc.settings.layersApart).toBe(true)
  })

  it('from a saved view: as it stands too, whichever way the view looks', async () => {
    const seen = bakeryStack()
    seen.views = [view('above', [0, 900, 0], 'orthographic'), view('corner', [900, 900, 900], 'perspective')]
    for (const id of ['above', 'corner']) {
      page.jobs = []
      const doc = await handed('png', { mode: '2d', view: id }, seen)
      expect(pairsOverOneAnother(doc)).toHaveLength(12)
      expect(doc.settings.layersApart).toBe(true)
    }
  })

  it('for a flat picture of a phase: laid apart already, at the same places for every phase, and it asks for nothing more', async () => {
    const seen = bakeryStack()
    seen.phases = [{ id: 'now', name: 'Now' }, { id: 'summer', name: 'Summer' }]
    seen.nodes.Shop4.later = [{ from: 'summer', position: { x: 300, z: 600 } }]
    const places: number[] = []
    for (const phase of ['now', 'summer']) {
      page.jobs = []
      const doc = await handed('png', { mode: '2d', phase }, seen)
      expect(pairsOverOneAnother(doc)).toEqual([])
      expect(doc.settings).not.toHaveProperty('layersApart')
      places.push(doc.nodes.Stores1.position.z)
    }
    expect(places[0]).toBe(places[1])
    page.jobs = []
    expect((await handed('png', { mode: '3d', phase: 'now' }, seen)).settings.layersApart).toBe(true)
  })

  it('of a drawing that does not say so: the drawing as it stands', async () => {
    expect(pairsOverOneAnother(await handed('png', { mode: '2d' }, bakeryStack(false)))).toHaveLength(12)
  })
})

describe('one file asked with its layers apart, or not', () => {
  it('the page is handed the drawing with the setting, or without it, and no word of the option', async () => {
    const plain = bakeryStack(false)
    const text = serializeDocument(plain)
    expect((await handed('png', { mode: '2d', layersApart: true }, plain)).settings.layersApart).toBe(true)
    expect((page.jobs[0] as { options?: object }).options).not.toHaveProperty('layersApart')
    expect(serializeDocument(plain)).toBe(text)
    page.jobs = []
    expect((await handed('pdf', { layersApart: false })).settings).not.toHaveProperty('layersApart')
  })

  it('an SVG so is the one of the drawing that is set so, and the other way round', async () => {
    const asked = async (doc: ArchDocument, options: ExportRequestOptions = {}): Promise<string> => new TextDecoder().decode(await exported(doc, 'svg', { embedFont: false, ...options }))
    expect(await asked(bakeryStack(false), { layersApart: true })).toBe(await asked(bakeryStack()))
    expect(await asked(bakeryStack(), { layersApart: false })).toBe(await asked(bakeryStack(false)))
  })

  it.each<[string, string, ExportRequestOptions]>([
    ['a picture of the 3D view', 'png', { mode: '3d' }],
    ['a picture with no view asked', 'png', {}],
    ['a flat view asked from a camera of the 3D view', 'png', { mode: '2d', view: 'iso' }],
    ['a 3D model', 'glb', {}],
    ['the drawing itself', 'json', {}],
    ['the slides of a story', 'pptx', { what: 'story' }],
  ])('%s is refused with it, and is told what takes it', async (_, format, options) => {
    for (const layersApart of [true, false]) await expect(exported(bakeryStack(), format, { ...options, layersApart })).rejects.toThrow('Only a flat file of the diagram itself has its layers laid apart: a picture or a clip with "options.mode" "2d", or svg, pdf or pptx. Ask for one of those, or leave this option out.')
  })

  it('it is true or false', async () => {
    await expect(exported(bakeryStack(), 'svg', { layersApart: 'yes' as unknown as boolean })).rejects.toThrow('"options.layersApart" must be true or false.')
  })
})

describe('the names of the layers in a file with its layers apart', () => {
  const svg = async (options: ExportRequestOptions = {}, doc = bakeryStack()): Promise<string> => new TextDecoder().decode(await exported(doc, 'svg', { embedFont: false, ...options }))
  const namesIn = (file: string): number => file.split('data-row-name=').length - 1

  it('an SVG has the name of each layer, of a phase too; asked without them it has none, and nor has one with the layers over one another', async () => {
    expect(namesIn(await svg())).toBe(3)
    expect(namesIn(await svg({ layerNames: true }))).toBe(3)
    expect(namesIn(await svg({ layerNames: false }))).toBe(0)
    expect(namesIn(await svg({}, bakeryStack(false)))).toBe(0)
    const phased = bakeryStack()
    phased.phases = [{ id: 'now', name: 'Now' }]
    expect(namesIn(await svg({ phase: 'now' }, phased))).toBe(3)
    expect(namesIn(await svg({ phase: 'now', layerNames: false }, phased))).toBe(0)
  })

  it('a picture that the page takes: the page is told when they are left out, and only then', async () => {
    const told = async (options: ExportRequestOptions, doc = bakeryStack()): Promise<unknown> => {
      page.jobs = []
      await exported(doc, 'png', options)
      return (page.jobs[0] as { layerNames?: unknown }).layerNames
    }
    expect(await told({ mode: '2d', layerNames: false })).toBe(false)
    expect(await told({ mode: '2d', layerNames: true })).toBeUndefined()
    expect(await told({ mode: '2d' })).toBeUndefined()
    expect(await told({ mode: '2d', layerNames: false }, bakeryStack(false))).toBeUndefined()
  })

  it('a picture of a phase, which is laid apart before the page has it: the drawing that the page is handed says so, unless they are left out', async () => {
    const phased = bakeryStack()
    phased.phases = [{ id: 'now', name: 'Now' }]
    expect(await handed('png', { mode: '2d', phase: 'now' }, phased)).toHaveProperty('laidApart', true)
    page.jobs = []
    expect(await handed('png', { mode: '2d', phase: 'now', layerNames: false }, phased)).not.toHaveProperty('laidApart')
  })
})

describe('the files that are made without a page', () => {
  it('an SVG has the layers apart, as of a phase too, and the JSON file is the drawing with its setting', async () => {
    const height = (bytes: Uint8Array): number => Number(/viewBox="\S+ \S+ \S+ (\S+)"/.exec(new TextDecoder().decode(bytes))?.[1])
    const doc = bakeryStack()
    doc.phases = [{ id: 'now', name: 'Now' }, { id: 'summer', name: 'Summer' }]
    doc.nodes.Shop4.later = [{ from: 'summer', position: { x: 300, z: 600 } }]
    const asked = async (on: ArchDocument, options: ExportRequestOptions = {}): Promise<number> => height(await exported(on, 'svg', { embedFont: false, ...options }))
    expect(await asked(bakeryStack())).toBe(await asked(bakeryMovedApart()))
    expect(await asked(bakeryStack())).toBeGreaterThan(await asked(bakeryStack(false)))
    expect(await asked(doc, { phase: 'now' })).toBe(await asked(doc, { phase: 'summer' }))
    expect(new TextDecoder().decode(await exported(doc, 'json'))).toBe(serializeDocument(doc))
    expect(page.jobs).toEqual([])
  })

  it('the work of laying the layers apart is work of the laying out: past the bound of that the file is refused, and within it the file is made', async () => {
    let done = 0
    const laid = vi.spyOn(rule, 'laidApart')
    const { laidApart } = await vi.importActual<typeof rule>('../src/model/layersApart')
    for (const took of [EXPORT_LAYS_OUT_AT_MOST_MS + 1, EXPORT_LAYS_OUT_AT_MOST_MS]) {
      laid.mockImplementation((doc) => {
        done += took
        return laidApart(doc)
      })
      const exporter = new Exporter({ appUrl: () => null, worked: () => done })
      const answer = exporter.export(bakeryStack(), 'svg', { embedFont: false })
      if (took > EXPORT_LAYS_OUT_AT_MOST_MS) await expect(answer).rejects.toThrow('laying out its picture took more than')
      else expect((await answer).bytes.length).toBeGreaterThan(0)
      await exporter.close()
    }
    laid.mockRestore()
  })
})
