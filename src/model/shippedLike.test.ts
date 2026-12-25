import { describe, expect, it, vi } from 'vitest'
import type { PackFound } from '../packs/take'

const pack = (id: string, shapes: Record<string, object>): PackFound => ({
  id,
  manifest: JSON.stringify({ format: 'superglass-pack', version: 1, brings: { shapes: { contract: 1 } } }),
  shapes: Object.entries(shapes).map(([shape, said]) => ({ id: shape, text: JSON.stringify(said) })),
})

// The model reads the folders of builtin/ as it loads: here it is handed three small packs in their place.
vi.mock('../packs/shipped', () => ({
  shippedTable: () => undefined,
  shippedPacks: () => [
    pack('early', {
      'slow-line': { name: 'Slow line', hint: 'Waits a long time', like: 'line', order: 30 },
      'slower-line': { name: 'Slower line', hint: 'Waits longer still', like: 'fast-line', order: 40 },
      'own-line': { name: 'Own line', hint: 'Is like nothing but itself', like: 'own-line' },
      'ring-one': { name: 'Ring one', hint: 'Is like the shape that is like it', like: 'ring-two' },
      'lost-line': { name: 'Lost line', hint: 'Is like a shape that no pack holds', like: 'no-such-line' },
    }),
    pack('lines', { line: { name: 'Line', hint: 'Work waiting its turn', group: 'Tools', kind: 'pipe', sim: { delay: 2 }, order: 20 } }),
    pack('more', {
      'fast-line': { name: 'Fast line', hint: 'Work that waits a moment', like: 'line', order: 10 },
      'last-line': { name: 'Last line', hint: 'Work that waits to the end', like: 'slow-line', order: 50 },
      'ring-two': { name: 'Ring two', hint: 'Is like the shape that is like it', like: 'ring-one' },
    }),
  ],
}))

const LINE = { group: 'Tools', kind: 'pipe', sim: { delay: 2 }, like: 'line' }
const left = (id: string, like: string): string => `shapes/${id}.json was left: "like" must be the id of a shape that comes with Superglass; it is "${like}".`

describe('a shape that comes with the app and whose file says it is like another', () => {
  it('is like a shape of any pack that comes with the app, whichever of the two folders is read first', async () => {
    const { SHIPPED_PACKS } = await import('./defaults')
    const [early, , more] = SHIPPED_PACKS
    expect(more.shapes[0]).toEqual({ id: 'fast-line', name: 'Fast line', label: 'Fast line', hint: 'Work that waits a moment', ...LINE })
    expect(early.shapes[0]).toEqual({ id: 'slow-line', name: 'Slow line', label: 'Slow line', hint: 'Waits a long time', ...LINE })
  })

  it('runs as the shape that the one it is like runs as, whichever of the two folders is read first', async () => {
    const { SHIPPED_PACKS } = await import('./defaults')
    const [early, , more] = SHIPPED_PACKS
    expect(early.shapes[1]).toEqual({ id: 'slower-line', name: 'Slower line', label: 'Slower line', hint: 'Waits longer still', ...LINE })
    expect(more.shapes[1]).toEqual({ id: 'last-line', name: 'Last line', label: 'Last line', hint: 'Work that waits to the end', ...LINE })
  })

  it('is left, once, where it is like itself, like a shape that is like it, or like a shape that no pack holds', async () => {
    const { SHIPPED_PACKS } = await import('./defaults')
    const [early, lines, more] = SHIPPED_PACKS
    expect(early.left).toEqual([left('own-line', 'own-line'), left('ring-one', 'ring-two'), left('lost-line', 'no-such-line')])
    expect(lines.left).toEqual([])
    expect(more.left).toEqual([left('ring-two', 'ring-one')])
  })

  it('leaves the packs in the order of their folders and the shapes in the order that their files say', async () => {
    const { CONCEPTS, SHIPPED_PACKS } = await import('./defaults')
    expect(SHIPPED_PACKS.map((one) => one.id)).toEqual(['early', 'lines', 'more'])
    expect(CONCEPTS.map((concept) => concept.id)).toEqual(['fast-line', 'line', 'slow-line', 'slower-line', 'last-line'])
  })
})
