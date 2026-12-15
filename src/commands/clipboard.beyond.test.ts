// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'
import { roomOf } from '../factory/advice/place'
import type { Rect2 } from '../model/geometry'
import { WORLD } from '../model/validate'
import { loadSample } from '../samples'
import { useDoc } from '../store/docStore'
import { duplicateSelection } from './clipboard'
import { doc, node, packRound, position, resetApp, select, ui } from './defs/testkit'

/**
 * Duplicate where no side and no corner beside a shape is free: the copy stands just past the nearest thing in
 * its way (../geometry/copyBeside.ts, `placeBeyond`), and where that has no place either at the nearest free
 * place of its row or column: never on its original. The places beside a shape are held by ./clipboard.test.ts.
 */

beforeEach(() => {
  resetApp()
})

const copyOf = () => ui().selection.nodeIds[0]

function overlap(a: Rect2, b: Rect2): boolean {
  return a.minX < b.maxX && a.maxX > b.minX && a.minZ < b.maxZ && a.maxZ > b.minZ
}

/** The names of the shapes on which the shape lies, or on whose name: its own name counts as part of it. */
function liesOn(id: string): string[] {
  const room = roomOf(node(id))
  return Object.values(doc().nodes)
    .filter((other) => other.kind !== 'zone' && other.id !== id && overlap(room, roomOf(other)))
    .map((other) => other.label)
}

describe('duplicate, where no side and no corner beside the shape is free', () => {
  it('lays the copy past the ring of eight shapes that stands round its original: level with it, 8 units past the one at its right', () => {
    useDoc.getState().updateNode('c', { position: { x: 480, z: 400 }, label: '' })
    packRound('c', 1)
    const { width } = node('c').size
    select(['c'])
    duplicateSelection()
    // The places past the ring at its right and at its left are as near as each other: the one at its right comes first.
    expect(position(copyOf())).toEqual({ x: 480 + 2 * (width + 8), z: 400 })
    expect(liesOn(copyOf())).toEqual([])
  })

  it('stands at the nearest free place of its row or column where the drawing is packed two deep all round, and at none outside what a position may be', () => {
    const { width, depth } = node('c').size
    // The second ring at the right of the shape ends at the edge of what a position may be: the place past it is no place.
    useDoc.getState().updateNode('c', { position: { x: WORLD - 2 * (width + 8), z: 400 }, label: '' })
    packRound('c', 2)
    select(['c'])
    duplicateSelection()
    expect(position(copyOf())).toEqual({ x: WORLD - 2 * (width + 8), z: 400 + 3 * (depth + 8) })
    expect(liesOn(copyOf())).toEqual([])
  })
})

describe('duplicate on the example “Agent platform 2027”, each of its shapes in turn', () => {
  /** Opens the example anew, presses Duplicate on the shape and again on its copy: on what each of the two copies lies. */
  function copiedTwice(id: string): { label: string; first: string[]; second: string[] } {
    resetApp(loadSample('agent-platform-2027')!)
    select([id])
    duplicateSelection()
    const first = liesOn(copyOf())
    duplicateSelection()
    return { label: node(id).label, first, second: liesOn(copyOf()) }
  }

  it('lays no copy on its original or on another shape or name, nor the copy’s own copy on the copy', () => {
    resetApp(loadSample('agent-platform-2027')!)
    const shapes = Object.values(doc().nodes).filter((shape) => shape.kind !== 'zone')
    expect(shapes.length).toBeGreaterThan(0)
    const copies = shapes.map((shape) => copiedTwice(shape.id))
    expect(copies.filter((copy) => copy.first.length > 0 || copy.second.length > 0)).toEqual([])
  })
})
