// @vitest-environment jsdom
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { registerAllCommands } from '../../commands/defs'
import { resetApp, ui } from '../../commands/defs/testkit'
import { budget } from '../../model/testing/sankeys'
import type { ArchDocument, ID } from '../../model/types'
import { loadSample } from '../../samples'
import { useDoc } from '../../store/docStore'
import { followLayerMove } from './drag'

/*
 * What a move of a layer by its name changes in a whole drawing, on the real stores: the layer with the most
 * shapes is dragged two steps of the grid along x and one along z and let go. The stage is stood in for by one
 * rule: a pixel across the page is a unit along x, a pixel down the page is a unit along z.
 */

vi.mock('../../export', async () => (await import('../../commands/defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../../commands/defs/standIns')).persistenceStandIn())
vi.mock('../interaction', async () => (await import('../../commands/defs/standIns')).interactionStandIn())
vi.mock('../bridge', async (original) => ({ ...(await original<typeof import('../bridge')>()), screenToPlane: (clientX: number, clientY: number, planeY: number) => ({ x: clientX, y: planeY, z: clientY }) }))

beforeAll(() => registerAllCommands())

const AT = { x: 500, y: 0, z: 500 }
const send = (type: string, x: number, z: number) => {
  const event = new window.MouseEvent(type, { clientX: AT.x + x, clientY: AT.z + z, button: 0, bubbles: true })
  Object.defineProperty(event, 'pointerId', { value: 1 })
  window.dispatchEvent(event)
}

/** Every value of the drawing that differs after from before, by its path: "/nodes/a/position/x: 0 -> 40". */
function differs(before: unknown, after: unknown, at = '', found: string[] = []): string[] {
  if (before === after) return found
  if (typeof before !== 'object' || typeof after !== 'object' || before === null || after === null) return [...found, `${at}: ${JSON.stringify(before)} -> ${JSON.stringify(after)}`]
  const [was, is] = [before as Record<string, unknown>, after as Record<string, unknown>]
  return [...new Set([...Object.keys(was), ...Object.keys(is)])].reduce((all, key) => differs(was[key], is[key], `${at}/${key}`, all), found)
}

/** Drags the layer with the most shapes and lets it go: that layer, how many shapes it has, and what differs in the drawing but the places of shapes. */
function moved(drawing: ArchDocument): { layerId: ID; shapes: number; places: number; other: string[]; steps: number } {
  resetApp(drawing)
  ui().setViewMode('3d')
  const before = useDoc.getState().doc
  const onLayer = new Map<ID, number>()
  for (const shape of Object.values(before.nodes)) onLayer.set(shape.layerId, (onLayer.get(shape.layerId) ?? 0) + 1)
  const [layerId, shapes] = [...onLayer].sort((a, b) => b[1] - a[1])[0]
  const step = before.settings.gridSize
  followLayerMove({ pointerId: 1, pointerType: 'mouse', button: 0, clientX: AT.x, clientY: AT.z, shiftKey: false, altKey: false, ctrlKey: false, metaKey: false }, layerId, AT, () => false)
  send('pointermove', step, 0)
  send('pointermove', 2 * step, step)
  send('pointerup', 2 * step, step)
  const all = differs(before, useDoc.getState().doc)
  const other = all.filter((line) => !/^\/nodes\/[^/]+\/position\/[xz]: /.test(line))
  return { layerId, shapes, places: all.length - other.length, other, steps: useDoc.getState().past.length }
}

describe('a move of a layer by its name, in a whole drawing', () => {
  it('carries a Sankey whose bars stand on the layer whole: every bar goes one distance, the Sankey goes with them, and nothing else of the drawing changes', () => {
    const { shapes, places, other, steps } = moved(budget())
    const step = budget().settings.gridSize
    expect([shapes, places, steps]).toEqual([9, 18, 1])
    expect(other).toEqual([`/sankeys/sk1/at/x: 0 -> ${2 * step}`, `/sankeys/sk1/at/z: 0 -> ${step}`])
  })

  it('changes nothing but places and the bend points between two moved shapes in a drawing with bundles and diagrams inside its shapes', () => {
    const drawing = loadSample('workflow-3d')!
    drawing.settings.bundles = true
    expect(Object.keys(drawing.diagrams ?? {}).length).toBeGreaterThan(0)
    const { shapes, places, other, steps } = moved(drawing)
    expect([places, steps]).toEqual([2 * shapes, 1])
    expect(other.length).toBeGreaterThan(0)
    expect(other.every((line) => /^\/edges\/[^/]+\/waypoints\/\d+\/[xz]: /.test(line))).toBe(true)
  })
})
