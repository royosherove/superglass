import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as rule from '../model/layersApart'
import { bakeryMovedApart, bakeryStack } from '../model/testing/bakeryStack'
import type { ArchDocument, ID, Vec2 } from '../model/types'
import { apartOnStage, drawnApart, wholeApartOnStage } from './apartOnStage'
import { useDoc } from './docStore'
import { shapeOnStage, withShapesOnStage } from './shapeOnStage'
import { useUI } from './uiStore'

/*
 * What the stage draws of the bakery, a true stack of three layers: in the flat view each layer below the one above
 * it, in the 3D view the drawing as it stands.
 */

const file = (): ArchDocument => useDoc.getState().doc
const drawn = (): ArchDocument => withShapesOnStage(file())
const places = (doc: ArchDocument): Record<ID, Vec2> => Object.fromEntries(Object.values(doc.nodes).map((shape) => [shape.id, shape.position]))

beforeEach(() => {
  useUI.getState().setViewMode('2d')
  useDoc.getState().setDocument(bakeryStack())
})
afterEach(() => {
  vi.restoreAllMocks()
  useUI.getState().holdPhase(null)
  useUI.getState().setViewMode('2d')
})

describe('the layers laid apart on the stage', () => {
  it('in the flat view every shape stands with its layer below the layer above, and the file keeps its places', () => {
    expect(places(drawn())).toEqual(places(bakeryMovedApart()))
    expect(shapeOnStage(file(), file().nodes.Stores1).position).toEqual({ x: 0, z: 880 })
    expect(places(file())).toEqual(places(bakeryStack()))
  })

  it('in the 3D view the stage draws the very drawing of the file, and laid apart again when the flat view is back', () => {
    const flat = drawn()
    useUI.getState().setViewMode('3d')
    expect(drawn()).toBe(file())
    expect(shapeOnStage(file(), file().nodes.Stores1)).toBe(file().nodes.Stores1)
    useUI.getState().setViewMode('2d')
    expect(drawn()).toBe(flat)
  })

  it('without the setting the rule is never asked and the very drawing is drawn, in both views', () => {
    const asked = vi.spyOn(rule, 'openLaidApart')
    useDoc.getState().setDocument(bakeryStack(false))
    for (const view of ['2d', '3d'] as const) {
      useUI.getState().setViewMode(view)
      expect(drawn()).toBe(file())
      expect(apartOnStage(file())).toBe(file())
    }
    expect(asked).not.toHaveBeenCalled()
  })

  it('a drawing is laid apart once, however often it is asked, and its copy asked again is that copy', () => {
    const asked = vi.spyOn(rule, 'openLaidApart')
    useDoc.getState().setDocument(bakeryStack())
    const first = drawn()
    expect([drawn(), withShapesOnStage(first), apartOnStage(first)].every((again) => again === first)).toBe(true)
    expect(asked).toHaveBeenCalledTimes(1)
  })

  it('a change of one shape makes that shape another object and leaves every other shape and connector the one it was', () => {
    const before = drawn()
    useDoc.getState().updateNode('Kitchen1', { label: 'Ovens' })
    const after = drawn()
    expect(Object.keys(after.nodes).filter((id) => after.nodes[id] !== before.nodes[id])).toEqual(['Kitchen1'])
    expect(Object.keys(after.edges).filter((id) => after.edges[id] !== before.edges[id])).toEqual([])
    expect(after.nodes.Kitchen1).toMatchObject({ label: 'Ovens', position: { x: 0, z: 440 } })
  })

  it('where no two layers lie over one another nothing is laid apart: the very drawing', () => {
    const doc = bakeryMovedApart()
    doc.settings.layersApart = true
    useDoc.getState().setDocument(doc)
    expect(drawn()).toBe(file())
    expect(drawnApart(file())).toBe(false)
  })

  it('a shape that stands elsewhere from a later phase on stands there with its layer, while that phase is shown', () => {
    const doc = bakeryStack()
    doc.phases = [
      { id: 'now', name: 'Now' },
      { id: 'spring', name: 'Spring' },
    ]
    doc.nodes.Kitchen1.later = [{ from: 'spring', position: { x: 40, z: 20 } }]
    useDoc.getState().setDocument(doc)
    useUI.getState().holdPhase({ phase: 'spring', shapes: Object.keys(file().nodes), gone: [] })
    expect(drawn().nodes.Kitchen1.position).toEqual({ x: 40, z: 460 })
    expect(shapeOnStage(file(), file().nodes.Kitchen1).position).toEqual({ x: 40, z: 460 })
  })

  it('the whole drawing for a camera that goes from diagram to diagram: the open one and the ones inside, once; in 3D the very drawing', () => {
    const doc = bakeryStack()
    const { layers, nodes, edges } = bakeryStack()
    doc.diagrams = { inside: { id: 'inside', name: 'Inside', layers, groundLayerId: 'Stores', nodes, edges, views: [] } }
    const whole = wholeApartOnStage(doc)
    expect([whole.nodes.Stores1, whole.diagrams?.inside.nodes.Stores1].map((shape) => shape?.position.z)).toEqual([880, 880])
    expect(wholeApartOnStage(doc)).toBe(whole)
    useUI.getState().setViewMode('3d')
    expect(wholeApartOnStage(doc)).toBe(doc)
  })
})
