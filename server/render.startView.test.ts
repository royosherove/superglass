import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createDocument, createNode } from '../src/model/defaults'
import type { ArchDocument, CameraPose } from '../src/model/types'
import { EXPORT_FORMATS, Exporter } from './render'
import type { ExportFormat, ExportRequestOptions } from './render'
import { madeToSayWork } from '../src/model/testing/madeToSayWork'

/**
 * A picture the server takes is the view mode and the camera that were asked for, whatever the drawing's start
 * view. That holds by a fact, in two halves. The app's half: on a page whose address names a view mode no start
 * view is honoured (src/ui/canvas/startView.ts, with its own test). The server's half is held here: the page the
 * exporter opens ALWAYS names a view mode, the one that was asked for, and the exporter puts no camera in a
 * start view's place. No Chromium is started: the browser is a stand-in that keeps what it was asked.
 */

/** What the exporter asked of its browser: the addresses it opened, and what it handed to each page to export. */
const asked = vi.hoisted(() => ({ addresses: [] as string[], jobs: [] as Array<{ doc: ArchDocument; view: string | null }> }))

vi.mock('playwright-core', () => {
  const page = {
    on: () => undefined,
    goto: async (address: string) => void asked.addresses.push(address),
    waitForFunction: async () => undefined,
    // A page is asked twice: for its fonts, and then, with the job, for the picture.
    evaluate: async (_inPage: unknown, job?: { doc: ArchDocument; view: string | null }) => {
      if (job === undefined) return undefined
      asked.jobs.push(job)
      return { base64: '', filename: 'picture' }
    },
  }
  const context = { newPage: async () => page, close: async () => undefined }
  return { chromium: { launch: async () => ({ newContext: async () => context, close: async () => undefined }) } }
})

const IN_3D: CameraPose = { position: [900, 700, 900], target: [0, 0, 0], projection: 'perspective', zoom: 1 }
const FLAT: CameraPose = { position: [40, 1000, 60], target: [40, 0, 60], projection: 'orthographic', zoom: 2.5 }

/** A drawing of one shape, with a start view through this camera when one is given. */
function drawing(start?: CameraPose): ArchDocument {
  const doc = createDocument('Pictured')
  doc.nodes.n_a = createNode({ id: 'n_a', layerId: doc.layers[0].id })
  if (start) doc.views = [{ id: 'v_start', name: 'Start view', pose: start, start: true }]
  return doc
}

/** Exports the drawing through the exporter's own door, and answers the one page it opened and what it handed to it. */
async function pageFor(doc: ArchDocument, format: ExportFormat, options: ExportRequestOptions = {}): Promise<{ address: URL; job: { doc: ArchDocument; view: string | null } }> {
  const exporter = new Exporter({ appUrl: () => 'http://app.test' })
  try {
    await exporter.export(doc, format, options)
  } finally {
    await exporter.close()
  }
  expect(asked.addresses).toHaveLength(1)
  expect(asked.jobs).toHaveLength(1)
  return { address: new URL(asked.addresses[0]), job: asked.jobs[0] }
}

const modeNamed = (address: URL): string | null => address.searchParams.get('mode')

beforeEach(() => {
  asked.addresses.length = 0
  asked.jobs.length = 0
})

describe('the page the exporter opens always names a view mode', () => {
  const inTheBrowser = (Object.keys(EXPORT_FORMATS) as ExportFormat[]).filter((format) => Exporter.needsBrowser(format))

  it('is held for every format the browser renders: a picture, a document, a video, a model', () => {
    expect(inTheBrowser).toEqual(expect.arrayContaining(['png', 'pdf', 'mp4', 'glb']))
  })

  it.each(inTheBrowser)('%s: 3D when none was asked', async (format) => {
    expect(modeNamed((await pageFor(drawing(), format)).address)).toBe('3d')
  })

  it.each(inTheBrowser)('%s: flat when flat was asked', async (format) => {
    expect(modeNamed((await pageFor(drawing(), format, { mode: '2d' })).address)).toBe('2d')
  })

  it('a deck that opens with a picture of the 3D view', async () => {
    expect(modeNamed((await pageFor(drawing(), 'pptx', { includeView: true })).address)).toBe('3d')
  })

  it.each([
    ['a step of a scenario, told in Story', { beat: 0 }, 'story'],
    ['a moment of a scenario, in Simulate', { time: 0 }, 'simulate'],
  ] as const)('a picture of %s', async (_run, options, view) => {
    // With one kind of work the drawing says how work runs: a moment of its load is shown in Simulate.
    const { address } = await pageFor(madeToSayWork(drawing(IN_3D)), 'png', { ...options, mode: '2d' })
    expect(address.searchParams.get('view')).toBe(view)
    expect(modeNamed(address)).toBe('2d')
  })

  it('a view mode that is none is refused before a page is opened', async () => {
    const exporter = new Exporter({ appUrl: () => 'http://app.test' })
    await expect(exporter.export(drawing(), 'png', { mode: 'iso' as '3d' })).rejects.toThrow('"options.mode" must be "2d" or "3d".')
    expect(asked.addresses).toEqual([])
  })
})

describe('a drawing with a start view is exported in the view mode and with the camera that were asked', () => {
  it.each([
    ['a flat picture of a drawing that opens in 3D', IN_3D, '2d', undefined],
    ['a flat picture of the same drawing without a start view', undefined, '2d', undefined],
    ['a 3D picture of a drawing that opens flat', FLAT, '3d', undefined],
    ['a 3D picture of the same drawing without a start view', undefined, '3d', undefined],
    ['a 3D picture from the top of a drawing that opens in 3D', IN_3D, '3d', 'top'],
    ['a 3D picture from the top of the same drawing without a start view', undefined, '3d', 'top'],
    ['a 3D picture, no camera asked, of a drawing that opens in 3D', IN_3D, '3d', undefined],
    ['a 3D picture, no camera asked, of the same drawing without a start view', undefined, '3d', undefined],
  ] as const)('%s', async (_picture, start, mode, view) => {
    const doc = drawing(start)
    const { address, job } = await pageFor(doc, 'png', { mode, view })
    expect(modeNamed(address)).toBe(mode)
    // The camera is the one that was asked, or none: the stage then frames the whole drawing.
    expect(job.view).toBe(view ?? null)
    expect(job.doc.views).toEqual(doc.views)
  })

  it('the start view is a camera like any saved view when it is asked for by its name', async () => {
    const { address, job } = await pageFor(drawing(FLAT), 'png', { mode: '2d', view: 'Start view' })
    expect(modeNamed(address)).toBe('2d')
    expect(job.view).toBe('Start view')
  })
})
