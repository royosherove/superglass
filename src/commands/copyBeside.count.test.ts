// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createNode } from '../model/defaults'
import type { NodeItem } from '../model/types'
import { useDoc } from '../store/docStore'
import { copySelection, duplicateSelection, pasteFragment } from './clipboard'
import { CLEARANCE } from './connected'
import { doc, node, position, resetApp, select, ui } from './defs/testkit'
import { parseFragment } from './fragment'

/**
 * What a copy costs in a large drawing, as a count: the shapes that are asked for the room they take with their
 * name (`roomOf` of ../factory/advice/place.ts measures a name). No row holds a time.
 */

const asked = vi.hoisted(() => ({ ids: [] as string[] }))
vi.mock('../factory/advice/place', async (original) => {
  const real = await original<typeof import('../factory/advice/place')>()
  return {
    ...real,
    roomOf: (node: NodeItem) => {
      asked.ids.push(node.id)
      return real.roomOf(node)
    },
  }
})

/** Rings of shapes round the middle one: 35 of them make a drawing of 5,040 shapes and more. */
const RINGS = 35
/** The shape at the right end of the middle row: its right side is free. */
const AT_THE_END = `at ${RINGS} 0`

/** Shapes with no name round the shape `c` on a grid, as near to it and to each other as two shapes may stand. */
function packAllRound(): void {
  const { kind, layerId, position: middle, size } = node('c')
  const steps = Array.from({ length: 2 * RINGS + 1 }, (_, at) => at - RINGS)
  useDoc.getState().apply((draft) => {
    for (const column of steps) {
      for (const row of steps) {
        if (column === 0 && row === 0) continue
        const beside = createNode({ id: `at ${column} ${row}`, layerId, kind, x: middle.x + column * (size.width + CLEARANCE), z: middle.z + row * (size.depth + CLEARANCE), label: '' })
        draft.nodes[beside.id] = { ...beside, size: { ...beside.size, width: size.width, depth: size.depth } }
      }
    }
  })
}
/** What one Duplicate of a shape with a free side asks in that drawing. */
const ONE_COPY = 91

/** How many shapes the step asks for their room, each shape once however often it is asked. */
function asksIn(step: () => void): { shapes: number; times: number } {
  asked.ids.length = 0
  step()
  return { shapes: new Set(asked.ids).size, times: asked.ids.length }
}

function paste(text: string): void {
  const fragment = parseFragment(text)
  if (!fragment) throw new Error('nothing to paste')
  pasteFragment(fragment, text)
}

describe('what a copy asks in a drawing of 5,000 shapes', () => {
  beforeEach(() => {
    resetApp()
    useDoc.getState().updateNode('c', { position: { x: 480, z: 400 }, label: '' })
    packAllRound()
    expect(Object.keys(doc().nodes).length).toBeGreaterThan(5000)
  })

  it('a Duplicate and a paste of a shape with a free side ask the shapes near it and no more', () => {
    select([AT_THE_END])
    expect(asksIn(() => duplicateSelection()).times).toBeLessThanOrEqual(ONE_COPY)
    useDoc.getState().undo()
    select([AT_THE_END])
    const text = copySelection() ?? ''
    expect(asksIn(() => paste(text)).times).toBeLessThanOrEqual(ONE_COPY)
  })

  it('the copy of the shape in the middle, which finds its place at the end of its row or column, asks no shape twice and fewer than a tenth of them', () => {
    select(['c'])
    const { shapes, times } = asksIn(() => duplicateSelection())
    const { width } = node('c').size
    expect(position(ui().selection.nodeIds[0])).toEqual({ x: 480 + (RINGS + 1) * (width + CLEARANCE), z: 400 })
    expect(times).toBe(shapes)
    expect(shapes).toBeLessThan(Object.keys(doc().nodes).length / 10)
  })

  it('ten pastes of a shape that has room round it ask ten times what one asks and the copies before, and no more', () => {
    // Far from the packed shapes, at the right of their middle row.
    useDoc.getState().updateNode(AT_THE_END, { position: { x: node(AT_THE_END).position.x + 4000, z: 400 } })
    select([AT_THE_END])
    const text = copySelection() ?? ''
    const one = asksIn(() => paste(text)).times
    expect(one).toBe(1)
    expect(asksIn(() => Array.from({ length: 9 }, () => paste(text))).times).toBeLessThanOrEqual(9 * (one + 9))
  })
})
