import type { ArchDocument } from '../../model/types'
import { makeDoc } from './drawing'
import type { EdgeSpec, NodeSpec } from './drawing'
import { seeded } from './sankeysByHand'

/**
 * Seeded drawings in which lines must go a long way round: shapes on either side of rows of boxes, with pairs and
 * threes of connectors between the same two shapes, lines both ways, and ends that are persons. The kind follows
 * from the seed.
 */
export const KINDS_OF_WALLS = ['a wall of unlike boxes with small gaps', 'a ring with a gate', 'two walls with a narrow lane between and gates apart', 'a ring inside a ring, the gates on opposite sides'] as const

/** The side of a box of a ring. */
const SIDE = 60

/** The drawing of this seed, of the kind `KINDS_OF_WALLS[seed % 4]`. */
export function wallsAndRings(seed: number): ArchDocument {
  const random = seeded(seed * 31 + 7)
  const whole = (most: number): number => Math.floor(random() * most)
  const pick = <T>(list: readonly T[]): T => list[whole(list.length)]
  const shapes: NodeSpec[] = []
  const lefts: string[] = []
  const rights: string[] = []
  const box = (id: string, x: number, z: number, width: number, depth: number): void => {
    shapes.push({ id, kind: 'roundedBox', label: whole(4) === 0 ? `Wall ${id}` : '', x, z, size: { width, depth } })
  }
  const end = (id: string, x: number, z: number, side: string[]): void => {
    const person = whole(4) === 0
    shapes.push(person ? { id, kind: 'person', label: `Person ${id}`, x, z } : { id, kind: 'roundedBox', label: id, x, z, size: { width: 70 + whole(4) * 15, depth: 40 + whole(3) * 10 } })
    side.push(id)
  }
  /** A column of boxes from north to south, `gapOf()` apart, with a gate before the box `gateAt`: how far south it ends. */
  const column = (name: string, x: number, boxes: number, gapOf: () => number, gateAt = -1, gate = 0): number => {
    let z = 0
    for (let index = 0; index < boxes; index++) {
      const depth = 40 + whole(5) * 10
      if (index === gateAt) z += gate
      box(`${name}${index}`, x, z + depth / 2, 40 + whole(3) * 20, depth)
      z += depth + gapOf()
    }
    return z
  }
  /** A ring of boxes `half` boxes from the middle, `gap` apart, open where `isGate` says. */
  const ring = (name: string, half: number, gap: number, isGate: (column: number, row: number) => boolean): void => {
    for (let c = -half; c <= half; c++) {
      for (let r = -half; r <= half; r++) {
        if (Math.max(Math.abs(c), Math.abs(r)) !== half || isGate(c, r)) continue
        box(`${name}${c + half}_${r + half}`, c * (SIDE + gap), r * (SIDE + gap), SIDE, SIDE)
      }
    }
  }
  /** True for a box on the side `side` of a ring (0 north, 1 east, 2 south, 3 west), and where it stands along that side. */
  const onSide = (side: number, half: number, c: number, r: number): [on: boolean, along: number] => [side === 0 ? r === -half : side === 1 ? c === half : side === 2 ? r === half : c === -half, side % 2 === 0 ? c : r]

  const kind = seed % 4
  if (kind === 0) {
    const gap = pick([0, 0, 0, 1, 2, 3, 4, 5, 6, 10, 16, 29])
    const tall = column('w', 300, 30 + whole(18), () => (whole(6) === 0 ? pick([0, 1, 2, 3, 4, 5, 8, 15, 29]) : gap))
    const each = 2 + whole(3)
    for (let index = 0; index < each; index++) end(`a${index}`, pick([-150, 0, 120, 200]), whole(Math.floor(tall / 20)) * 20 + whole(3) * 7, lefts)
    for (let index = 0; index < each; index++) end(`b${index}`, pick([400, 480, 600, 800]), whole(Math.floor(tall / 20)) * 20 + whole(3) * 7, rights)
  } else if (kind === 2) {
    const lane = pick([4, 6, 10, 16, 28, 40])
    const boxes = 30 + whole(12)
    const gate = pick([4, 10, 20, 30, 60])
    const tall = column('w', 300, boxes, () => 0, 1 + whole(boxes - 2), gate)
    column('v', 300 + SIDE + lane, boxes, () => 0, 1 + whole(boxes - 2), pick([4, 10, 20, 30, 60]))
    for (let index = 0; index < 3; index++) end(`a${index}`, pick([-100, 60, 180]), 100 + whole(Math.floor(tall / 30)) * 25, lefts)
    for (let index = 0; index < 3; index++) end(`b${index}`, pick([520 + lane, 640 + lane, 800]), 100 + whole(Math.floor(tall / 30)) * 25, rights)
  } else {
    const inner = kind === 3
    const open = whole(4)
    const half = inner ? 7 : 5 + whole(3)
    const gap = pick([0, 0, 0, 2, 4])
    const gateAt = whole(2 * half - 3) - (half - 2)
    const gateWide = 1 + whole(2)
    if (inner) {
      // The gate of the ring inside is on the far side: the way in turns round twice.
      const far = (open + 2) % 4
      const at = whole(3) - 1
      ring('v', 3, gap, (c, r) => {
        const [on, along] = onSide(far, 3, c, r)
        return on && along === at
      })
    }
    ring('w', half, gap, (c, r) => {
      const [on, along] = onSide(open, half, c, r)
      return on && Math.abs(along - gateAt) < gateWide
    })
    end('a0', whole(3) * 15 - 15, whole(3) * 10 - 10, lefts)
    end('a1', inner ? 4.5 * (SIDE + gap) : 130, inner ? -4.5 * (SIDE + gap) + whole(3) * 60 : 100, lefts)
    const far = half * (SIDE + gap) + 180
    end('b0', -far - whole(2) * 100, whole(5) * 60 - 120, rights)
    end('b1', far, whole(5) * 60 - 120, rights)
    end('b2', whole(5) * 60 - 120, -far, rights)
    end('b3', whole(5) * 60 - 120, far + whole(2) * 80, rights)
  }

  const connectors: EdgeSpec[] = []
  const count = 5 + whole(6)
  for (let index = 0; index < count; index++) {
    const [a, b] = [pick(lefts), pick(rights)]
    const [from, to] = whole(3) === 0 ? [b, a] : [a, b]
    connectors.push({ id: `c${index}`, source: from, target: to, label: index % 3 === 0 ? `Line ${index}` : '' })
    // A twin between the same two shapes, either way round, and a third that runs with the first.
    if (index % 3 === 1) connectors.push({ id: `t${index}`, source: whole(2) === 0 ? from : to, target: whole(2) === 0 ? to : from, label: index % 2 ? `Twin ${index}` : '' })
    if (index % 5 === 4) connectors.push({ id: `u${index}`, source: from, target: to })
  }
  if (whole(2) === 0) connectors.push({ id: 'k0', source: lefts[0], target: lefts[1] })
  return makeDoc(shapes, connectors)
}
