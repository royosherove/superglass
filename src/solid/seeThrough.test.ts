import { describe, expect, it } from 'vitest'
import { buildSolid } from './build'
import { FORM_1, readParts } from './parts'
import type { Triple } from './parts'
import { CORNERS, farToNear, seenFrom } from './seeThrough'

interface Glass {
  name: string
  at: Triple
  size: Triple
}

/** The names of see-through boxes in the order in which they are drawn for a viewer on that side. */
function drawn(boxes: Glass[], x: number, y: number, z: number): string {
  // Each is told by its opacity: 0.1 for the first, 0.101 for the second.
  const parts = boxes.map(({ at, size }, i) => ({ is: 'box', at, size, opacity: 0.1 + i / 1000 }))
  const read = readParts({ superglass: FORM_1, parts })
  const built = read.ok ? buildSolid(read.parts) : null
  if (!built?.ok) throw new Error('no solid')
  return farToNear(built.solid, seenFrom(x, y, z)).map(({ opacity }) => boxes[Math.round((opacity - 0.1) * 1000)].name).join(' ')
}

describe('the order of parts that are seen through', () => {
  const front: Glass = { name: 'front', at: [0, 20, 10], size: [80, 40, 2] }
  const back: Glass = { name: 'back', at: [0, 20, -10], size: [80, 40, 2] }

  it('is from the furthest to the nearest, from either side', () => {
    expect(drawn([front, back], 0, 1, 5)).toBe('back front')
    expect(drawn([front, back], 0, 1, -5)).toBe('front back')
  })

  it('goes by what stands before what, not by how far a middle is', () => {
    // The badge stands far to the right, so its middle is nearer to a viewer on the right, and yet it is behind the pane.
    const badge: Glass = { name: 'badge', at: [60, 20, -4], size: [40, 20, 2] }
    const pane: Glass = { name: 'pane', at: [0, 20, 0], size: [200, 40, 2] }
    expect(drawn([badge, pane], 5, 1, 1)).toBe('badge pane')
    expect(drawn([badge, pane], -5, 1, -1)).toBe('pane badge')
  })

  it.each([[1, 1, 1], [-1, 1, 1], [1, -1, -1], [-1, -1, -1]])('has what stands inside another first, from %s %s %s', (x, y, z) => {
    const bottle: Glass = { name: 'bottle', at: [0, 40, 0], size: [40, 80, 40] }
    const perfume: Glass = { name: 'perfume', at: [0, 20, 0], size: [34, 30, 34] }
    expect(drawn([bottle, perfume], x, y, z)).toBe('perfume bottle')
  })

  it('has a neck that sinks into its bottle after it from above, and before it from below', () => {
    const bottle: Glass = { name: 'bottle', at: [0, 20, 0], size: [40, 40, 40] }
    const neck: Glass = { name: 'neck', at: [0, 44, 0], size: [10, 10, 10] }
    expect(drawn([bottle, neck], 1, 1, 1)).toBe('bottle neck')
    expect(drawn([bottle, neck], 1, -1, 1)).toBe('neck bottle')
  })

  it('holds every part once from every corner, however many there are', () => {
    for (const count of [3, 64, 65, 200]) {
      const parts = Array.from({ length: count }, (_, i) => ({ is: 'box', at: [(i * 37) % 90, (i * 53) % 70, (i * 11) % 50], size: [9, 9, 9], opacity: 0.5 }))
      const read = readParts({ superglass: FORM_1, parts })
      const built = read.ok ? buildSolid(read.parts) : null
      if (!built?.ok) throw new Error('no solid')
      for (let from = 0; from < CORNERS; from++) expect(new Set(farToNear(built.solid, from)).size).toBe(count)
    }
  })
})
