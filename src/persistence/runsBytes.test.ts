// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { readFactory, simulate } from '../factory/engine'
import { createDocument, createEdge, createNode } from '../model/defaults'
import { BUILT_IN_SCENARIOS } from '../model/factory'
import type { FactoryRun } from '../model/types'
import { mostFileBytes, parseRun, RUN_LIMITS, serializeRun } from '../model/validate'
import { initPersistence, openRunFromFile, saveRunToFile, shutdownPersistence } from './index'
import { catchDownloads, jsonFile, recordToasts, showPage, visit } from './testing/app'
import type { Download } from './testing/app'

vi.mock('../samples', async () => (await import('./testing/app')).fakeSamplesModule())

/*
 * A run file in bytes. A run is held to a count of characters as a drawing is, and its file is three bytes a
 * character at the most: the app opens a run file of so many bytes, so it opens every run that it saves. The
 * bound is lowered to the run, in memory; the run is one the engine worked out, of a scenario named in letters
 * of three bytes, each written from its number.
 */

const THREE = String.fromCodePoint(0x4e2d)
const FILE = `${THREE.repeat(40)}.superglass-run.json`
const TOO_LARGE_TO_OPEN = `Could not open “${FILE}”. This is too large to be a run of a Superglass diagram.`
const REAL = RUN_LIMITS.text
const bound = (most: number): void => {
  ;(RUN_LIMITS as { text: number }).text = most
}

/** How often a file was read since, by any of its ways. */
function readsOf(file: File): () => number {
  const ways = (['text', 'arrayBuffer', 'stream', 'slice', 'bytes'] as const).filter((way) => typeof (file as unknown as Record<string, unknown>)[way] === 'function')
  const asked = ways.map((way) => vi.spyOn(file as unknown as Record<string, () => unknown>, way))
  expect(ways).toContain('text')
  return () => asked.reduce((sum, way) => sum + way.mock.calls.length, 0)
}

/** A run that the engine worked out, of a scenario named in letters of three bytes. */
function runOfThreeBytes(): FactoryRun {
  const doc = createDocument('Delivery')
  const layerId = doc.layers[0].id
  const shapes = ['new-ticket', 'agent', 'reviewer'].map((concept, i) => createNode({ id: `n_${i}`, layerId, concept, x: i * 300, z: 0 }))
  doc.nodes = Object.fromEntries(shapes.map((node) => [node.id, node]))
  doc.edges = Object.fromEntries([createEdge({ id: 'e_0', source: 'n_0', target: 'n_1' }), createEdge({ id: 'e_1', source: 'n_1', target: 'n_2' })].map((edge) => [edge.id, edge]))
  return simulate(readFactory(doc), { ...BUILT_IN_SCENARIOS[0], name: THREE.repeat(40) })
}

describe('a run file in bytes', () => {
  let toasts: ReturnType<typeof recordToasts>
  let downloads: Download[]

  beforeEach(() => {
    localStorage.clear()
    sessionStorage.clear()
    visit()
    initPersistence()
    toasts = recordToasts()
    downloads = catchDownloads()
    vi.spyOn(console, 'warn').mockImplementation(() => undefined)
  })

  afterEach(() => {
    bound(REAL)
    shutdownPersistence()
    toasts.stop()
    vi.restoreAllMocks()
    showPage()
  })

  it('saves a run of letters of three bytes that fills the bound of characters, and opens its file again', async () => {
    const run = runOfThreeBytes()
    const text = serializeRun(run)
    bound(text.length)

    expect(await saveRunToFile(run)).toBe(true)

    expect(toasts.all).toEqual([expect.objectContaining({ message: `Downloaded “${FILE}”.`, tone: 'success' })])
    const file = jsonFile(FILE, await downloads[0].text())
    // The file is more bytes than the bound of characters, and within three bytes a character.
    expect([file.size, file.size > RUN_LIMITS.text, file.size <= mostFileBytes(RUN_LIMITS.text)]).toEqual([text.length + 2 * 40, true, true])
    const reads = readsOf(file)
    expect(await openRunFromFile(file)).toEqual(parseRun(text))
    expect(reads()).toBe(1)
    expect(toasts.messages()).toHaveLength(1)
  })

  it('refuses a file of more than three bytes a character of the bound before it is read', async () => {
    bound(2_000)
    const file = jsonFile(FILE, THREE.repeat(2_001))
    expect(file.size).toBe(mostFileBytes(RUN_LIMITS.text) + 3)
    const reads = readsOf(file)

    expect(await openRunFromFile(file)).toBeNull()

    expect(reads()).toBe(0)
    expect(toasts.messages()).toEqual([TOO_LARGE_TO_OPEN])
  })

  it('refuses a file of more characters than the bound that is within three bytes a character once it is read, in the same words', async () => {
    for (const text of [' '.repeat(2_001), `${THREE.repeat(1_999)}  `]) {
      bound(2_000)
      const file = jsonFile(FILE, text)
      expect([file.size > RUN_LIMITS.text, file.size <= mostFileBytes(RUN_LIMITS.text)]).toEqual([true, true])
      const reads = readsOf(file)
      toasts.clear()

      expect(await openRunFromFile(file)).toBeNull()

      expect(reads()).toBe(1)
      expect(toasts.messages()).toEqual([TOO_LARGE_TO_OPEN])
    }
  })
})
