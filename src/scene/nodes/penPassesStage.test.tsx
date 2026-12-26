// @vitest-environment jsdom
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * How often the pen goes round a shape on the stage, counted where the pen is asked, on the stage of the rings'
 * tests (ringStage.testkit.tsx): the real shape components on the real stores. A shape that is no zone and says
 * a dash is outlined once, a zone draws its own frame, and a set with exact lines never asks the pen.
 */

/** The passes that the pen was asked for, by the id of the shape. */
const pen = vi.hoisted(() => ({ passes: new Map<string, number[]>() }))

vi.mock('../../factory/stage', async () => (await import('./ringLooks.testkit')).stage)
vi.mock('../../sim/pulse', async () => (await import('./ringLooks.testkit')).pulse)
vi.mock('../layerDive', async (original) => ({ ...(await original<typeof import('../layerDive')>()), ...(await import('./ringLooks.testkit')).layerDive }))
vi.mock('@react-three/drei', async () => (await import('./ringLooks.testkit')).drei)
vi.mock('../../freehand/outline', async (original) => {
  const real = await original<typeof import('../../freehand/outline')>()
  return {
    ...real,
    freehandOutline: (...call: Parameters<typeof real.freehandOutline>) => {
      const [id, , passes] = call
      pen.passes.set(id, [...(pen.passes.get(id) ?? []), passes])
      return real.freehandOutline(...call)
    },
  }
})

import { FREEHAND_SETS, SHIPPED_SETS } from '../../art/shippedSets'
import { freehandSet } from '../../freehand/on'
import { createDocument, createNode } from '../../model/defaults'
import type { ArchDocument, ShapeDash, ShapeKind } from '../../model/types'
import { BRACKETS } from '../../model/zoneWords'
import { useDoc } from '../../store/docStore'
import { LeavingNodeMesh } from './NodeMesh'
import { closeStage, frame, mount, openStage, show } from './ringStage.testkit'

/** The lines of a shape: solid, then the two dashes. */
const LINES: readonly (ShapeDash | undefined)[] = [undefined, 'dashed', 'dotted']

/**
 * The passes of the pen round a shape that is no zone under the set that draws by hand, for a solid line, a
 * dashed and a dotted one: the figures of the build before corner brackets, read by a run of this file on it.
 */
const BEFORE_BRACKETS: Readonly<Partial<Record<ShapeKind, readonly number[]>>> = {
  box: [2, 1, 1],
  roundedBox: [2, 1, 1],
  diamond: [2, 1, 1],
  ellipse: [2, 1, 1],
  hexagon: [2, 1, 1],
  parallelogram: [2, 1, 1],
  cloud: [2, 1, 1],
  cylinder: [2, 1, 1],
}
const KINDS = Object.keys(BEFORE_BRACKETS) as ShapeKind[]

/** The passes round a zone: its solid line, its dashes, its dots, and corner brackets with and without a dash, which the pen leaves exact. */
const ZONES: readonly { id: string; style: { dash?: ShapeDash; frame?: string }; passes: number }[] = [
  { id: 'zone-solid', style: {}, passes: 2 },
  { id: 'zone-dashed', style: { dash: 'dashed' }, passes: 1 },
  { id: 'zone-dotted', style: { dash: 'dotted' }, passes: 1 },
  { id: 'zone-brackets', style: { frame: BRACKETS }, passes: 0 },
  { id: 'zone-both', style: { frame: BRACKETS, dash: 'dashed' }, passes: 0 },
]

const idOf = (kind: ShapeKind, line: ShapeDash | undefined) => `${kind}-${line ?? 'solid'}`

/** Every kind of the table with each of the three lines, and the zones, each in a place of its own. */
function diagram(): ArchDocument {
  const doc = createDocument('Lines')
  const layerId = doc.layers[0].id
  KINDS.forEach((kind, row) =>
    LINES.forEach((line, column) => {
      const id = idOf(kind, line)
      doc.nodes[id] = createNode({ id, kind, layerId, x: column * 400, z: row * 300, label: id, style: line ? { dash: line } : {} })
    }),
  )
  ZONES.forEach(({ id, style }, column) => {
    doc.nodes[id] = createNode({ id, kind: 'zone', layerId, x: column * 600, z: -600, label: id, size: { width: 440, depth: 300 }, style })
  })
  return doc
}

const everyId = () => Object.keys(useDoc.getState().doc.nodes)

/** The one count of passes that the pen was asked for round that shape since the stage opened; nought where it was not asked. */
function passesOf(id: string): number {
  const asked = new Set(pen.passes.get(id) ?? [])
  if (asked.size > 1) throw new Error(`The pen went round ${id} with ${[...asked].join(' and ')} passes`)
  return [...asked][0] ?? 0
}

/** The stage with every shape under that set, the pen counted from then on. */
function under(set: string): void {
  act(() => useDoc.getState().setShapeTheme(set))
  pen.passes.clear()
  mount(everyId())
}

const byHand = freehandSet()!

/** The passes round those shapes as shapes that were removed and fade, under the set that draws by hand. */
function passesWhileLeaving(ids: readonly string[]): number[] {
  act(() => useDoc.getState().setShapeTheme(byHand))
  const doc = useDoc.getState().doc
  pen.passes.clear()
  show(
    <>
      {ids.map((id) => (
        <LeavingNodeMesh key={id} node={doc.nodes[id]} doc={doc} leaving={{ progress: 0.2 }} />
      ))}
    </>,
  )
  frame()
  return ids.map(passesOf)
}

/** Two sets that draw exact lines. */
const exact = SHIPPED_SETS.map((set) => set.id)
  .filter((id) => !FREEHAND_SETS.has(id))
  .slice(0, 2)

beforeEach(async () => {
  await openStage()
  useDoc.getState().setDocument(diagram())
})
afterEach(closeStage)

describe('the passes of the pen round a shape on the stage', () => {
  it('a shape that is no zone is outlined as before corner brackets under the set that draws by hand: a dashed and a dotted one once', () => {
    under(byHand)
    const handed = Object.fromEntries(KINDS.map((kind) => [kind, LINES.map((line) => passesOf(idOf(kind, line)))]))
    expect(handed).toEqual(BEFORE_BRACKETS)
  })

  it('a shape that was removed and fades is outlined as it was: a solid, a dashed and a dotted box twice, once and once', () => {
    expect(passesWhileLeaving(LINES.map((line) => idOf('box', line)))).toEqual(BEFORE_BRACKETS.box)
  })

  it('a zone is outlined twice where its line is solid, once where it is dashed or dotted, and not at all where it draws corner brackets', () => {
    under(byHand)
    expect(ZONES.map(({ id }) => [id, passesOf(id)])).toEqual(ZONES.map(({ id, passes }) => [id, passes]))
    expect(passesWhileLeaving(ZONES.map(({ id }) => id))).toEqual(ZONES.map(({ passes }) => passes))
  })

  it('under two sets with exact lines the pen is asked for no shape', () => {
    expect(exact).toHaveLength(2)
    for (const set of exact) {
      under(set)
      expect([set, [...pen.passes.keys()]]).toEqual([set, []])
    }
  })
})
