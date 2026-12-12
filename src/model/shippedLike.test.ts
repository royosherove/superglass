import { describe, expect, it, vi } from 'vitest'
import type { PackFound } from '../packs/take'

const pack = (id: string, shapes: Record<string, object>): PackFound => ({
  id,
  manifest: JSON.stringify({ format: 'superglass-pack', version: 1, brings: { shapes: { contract: 1 } } }),
  shapes: Object.entries(shapes).map(([shape, said]) => ({ id: shape, text: JSON.stringify(said) })),
})

// The model reads the folders of builtin/ as it loads: here it is handed three small packs in their place.
vi.mock('../packs/shipped', () => ({
  shippedPacks: () => [
    pack('early', { 'slow-line': { name: 'Slow line', hint: 'Waits a long time', like: 'line' } }),
    pack('lines', { line: { name: 'Line', hint: 'Work waiting its turn', group: 'Tools', kind: 'pipe', sim: { delay: 2 } } }),
    pack('more', { 'fast-line': { name: 'Fast line', hint: 'Work that waits a moment', like: 'line' } }),
  ],
}))

describe('a shape that comes with the app and whose file says it is like another', () => {
  it('is like a shape of a pack read before its own, and of no pack read after it', async () => {
    const { SHIPPED_PACKS } = await import('./defaults')
    const [early, , more] = SHIPPED_PACKS
    expect(more.shapes).toEqual([{ id: 'fast-line', name: 'Fast line', label: 'Fast line', hint: 'Work that waits a moment', group: 'Tools', kind: 'pipe', sim: { delay: 2 }, like: 'line' }])
    expect(early.shapes).toEqual([])
    expect(early.left).toEqual(['shapes/slow-line.json was left: "like" must be the id of a shape that comes with Superglass; it is "line".'])
  })
})
