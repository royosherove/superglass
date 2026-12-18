import { describe, expect, it, vi } from 'vitest'
import { cableDrawing } from '../testing/cableDrawing'
import { dragOfShapes, exactRoutes, getRoutes, laysCable } from './routing'

/** How often the cables of a drawing were asked for. */
const asked = vi.hoisted(() => ({ cables: 0 }))

vi.mock('./bundles', async (importOriginal) => {
  const real = await importOriginal<typeof import('./bundles')>()
  const withCables: typeof real.withCables = (...of) => {
    asked.cables++
    return real.withCables(...of)
  }
  return { ...real, withCables }
})

describe('a drawing that does not say bundles', () => {
  it('is routed by the router alone: no cable is asked for, and every door answers the router’s one Map', () => {
    const doc = cableDrawing(false)
    asked.cables = 0
    const routes = getRoutes(doc)
    expect(getRoutes(doc)).toBe(routes)
    expect(exactRoutes(doc)).toBe(routes)
    expect(dragOfShapes.drawn(doc)).toBe(routes)
    expect(laysCable(doc)).toBe(false)
    expect(asked.cables).toBe(0)
  })

  it('a drawing that says it asks for its cables once for one Map of the router', () => {
    const doc = cableDrawing(true)
    asked.cables = 0
    const routes = getRoutes(doc)
    expect(exactRoutes(doc)).toBe(routes)
    expect(dragOfShapes.drawn(doc)).toBe(routes)
    expect(laysCable(doc)).toBe(true)
    expect(asked.cables).toBe(1)
  })
})
