import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createDocument, createLayer, createNode } from '../src/model/defaults'
import type { ArchDocument } from '../src/model/types'
import { Exporter } from './render'
import type { ExportRequestOptions } from './render'

/**
 * The pages of a PDF of one layer hold that layer alone, also where the page lays them out: from a copy of the
 * drawing in which the server has hidden the other layers. The page cannot tell that copy from a drawing on
 * which a person hid a layer, which keeps its ghost lines on its pages, unless the server says which layers
 * were asked for. (The stage's own picture, a PNG or the one that opens a PDF, is drawn from the copy as it is.)
 * Held here without Chromium: the browser is a stand-in that keeps the job it was handed.
 */
const page = vi.hoisted(() => ({ jobs: [] as Array<{ doc: ArchDocument; focus: string[] | null; options: { layerIds?: string[] } }> }))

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

/** A drawing of two layers with a shape on each. */
function tiers(): ArchDocument {
  const doc = createDocument('Tiers')
  doc.layers.push(createLayer('Upper', 1, 'upper'))
  doc.nodes.n_a = createNode({ id: 'n_a', layerId: doc.layers[0].id })
  doc.nodes.n_b = createNode({ id: 'n_b', layerId: 'upper' })
  return doc
}

/** The layers the page was told a PDF is of, through the exporter's own door. */
async function layersHanded(options: ExportRequestOptions): Promise<string[] | undefined> {
  const exporter = new Exporter({ appUrl: () => 'http://app.test' })
  try {
    await exporter.export(tiers(), 'pdf', options)
  } finally {
    await exporter.close()
  }
  expect(page.jobs).toHaveLength(1)
  return page.jobs[0].options.layerIds
}

beforeEach(() => {
  page.jobs = []
})

describe('a PDF the page makes', () => {
  it('of one layer: the page is told which layer was asked for, so that its pages draw nothing toward the other', async () => {
    expect(await layersHanded({ layer: 'Upper' })).toEqual(['upper'])
  })

  it('of the whole drawing: nothing is said of layers, and a layer hidden on the drawing keeps its ghost lines', async () => {
    expect(await layersHanded({})).toBeUndefined()
  })
})

describe('a picture of one layer that names shapes too', () => {
  it('closes in on the shapes that were named alone, in a copy of the drawing that hides the other layers', async () => {
    const doc = tiers()
    doc.nodes.n_c = createNode({ id: 'n_c', layerId: 'upper' })
    const exporter = new Exporter({ appUrl: () => 'http://app.test' })
    await exporter.export(doc, 'png', { layer: 'Upper', shapes: ['n_c'], settle: 0 }).finally(() => exporter.close())
    expect(page.jobs).toHaveLength(1)
    expect(page.jobs[0].focus).toEqual(['n_c'])
    expect(page.jobs[0].doc.layers.map((layer) => [layer.id, layer.visible])).toEqual([[doc.layers[0].id, false], ['upper', true]])
    expect(doc.layers.every((layer) => layer.visible)).toBe(true)
  })
})
