// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { readFactory, simulate } from '../factory/engine'
import { createDocument, createEdge, createNode } from '../model/defaults'
import { BUILT_IN_SCENARIOS } from '../model/factory'
import { serializeRun } from '../model/validate'
import { initPersistence, saveRunToFile, shutdownPersistence } from './index'
import { catchDownloads, recordToasts, showPage, visit } from './testing/app'
import type { Download } from './testing/app'

/**
 * Saving a run whose file would be longer than a run file may be. The real limit (`RUN_LIMITS.text`) is
 * hundreds of millions of characters, so here it is a small one, and the run is one the engine worked out.
 */

const LIMIT = 4000

vi.mock('../model/validate', async (original) => ({ ...(await original<typeof import('../model/validate')>()), RUN_LIMITS: { text: 4000 } }))
vi.mock('../samples', async () => (await import('./testing/app')).fakeSamplesModule())

describe('a run too long for a file', () => {
  let toasts: ReturnType<typeof recordToasts>
  let downloads: Download[]

  beforeEach(() => {
    localStorage.clear()
    sessionStorage.clear()
    visit()
    initPersistence()
    toasts = recordToasts()
    downloads = catchDownloads()
  })

  afterEach(() => {
    shutdownPersistence()
    toasts.stop()
    showPage()
  })

  it('is not saved, and the toast says how long its file would be and how much of the run would fit', async () => {
    const doc = createDocument('Delivery')
    const layerId = doc.layers[0].id
    const shapes = ['new-ticket', 'agent', 'reviewer'].map((concept, i) => createNode({ id: `n_${i}`, layerId, concept, x: i * 300, z: 0 }))
    doc.nodes = Object.fromEntries(shapes.map((node) => [node.id, node]))
    doc.edges = Object.fromEntries([createEdge({ id: 'e_0', source: 'n_0', target: 'n_1' }), createEdge({ id: 'e_1', source: 'n_1', target: 'n_2' })].map((edge) => [edge.id, edge]))
    const run = simulate(readFactory(doc), BUILT_IN_SCENARIOS[0])
    const length = serializeRun(run).length
    expect(length).toBeGreaterThan(LIMIT)

    expect(await saveRunToFile(run)).toBe(false)
    expect(downloads).toHaveLength(0)
    const fits = Math.floor((run.spans.length * LIMIT) / length)
    expect(fits).toBeGreaterThan(0)
    expect(fits).toBeLessThan(run.spans.length)
    expect(toasts.all).toEqual([
      expect.objectContaining({
        tone: 'error',
        message:
          'This run is too long to be saved: its file, 1 million characters, would be more than the 1 million characters a run file may be. ' +
          `About ${fits.toLocaleString('en-US')} of its ${run.spans.length.toLocaleString('en-US')} stretches of time would fit. Run a shorter scenario, or one with less work in it.`,
      }),
    ])
  })
})
