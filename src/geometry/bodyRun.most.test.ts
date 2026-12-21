import { describe, expect, it, vi } from 'vitest'
import { createNode } from '../model/defaults'
import { shapeFillRun, withFillRun } from '../model/fillRun'
import type { Size3 } from '../model/types'
import { RUN_TOP_TRIANGLES } from './bodyRun'
import { runBands } from './runBands'
import { nodeParts } from './shapes3d'

/** The top of a box that runs is cut into 46 triangles: here a top may have 40, so that a box passes the number. */
vi.mock('./bodyRun', async (original) => ({ ...(await original<typeof import('./bodyRun')>()), RUN_TOP_TRIANGLES: 40 }))
vi.mock('./runBands', async (original) => {
  const actual = await original<typeof import('./runBands')>()
  return { ...actual, runBands: vi.fn(actual.runBands) }
})

const CRATE: Size3 = { width: 180, depth: 90, height: 20 }

describe('a top that would be cut into more triangles than one top may have', () => {
  it('is one colour: the plain body, counted before a triangle is made', () => {
    const run = shapeFillRun({ kind: 'box', style: withFillRun(createNode({ id: 'crate', kind: 'box', layerId: 'deck' }).style, { from: '#f6e7ff', to: '#3d1a5b', direction: 'right' }) })
    expect(run).toBeDefined()
    expect(nodeParts('box', CRATE, 2, undefined, undefined, run)).toBe(nodeParts('box', CRATE, 2))
    expect(runBands).toHaveBeenCalledTimes(1)
    expect(vi.mocked(runBands).mock.calls[0][3]).toBe(RUN_TOP_TRIANGLES)
    expect(vi.mocked(runBands).mock.results[0].value).toBeNull()
  })

  it('still runs where the cut top stays under the number', () => {
    // A diamond that runs to the right is cut into 22.
    const run = shapeFillRun({ kind: 'diamond', style: withFillRun(createNode({ id: 'kite', kind: 'diamond', layerId: 'deck' }).style, { from: '#f6e7ff', to: '#3d1a5b', direction: 'right' }) })
    expect(nodeParts('diamond', CRATE, 2, undefined, undefined, run).fill.hasAttribute('color')).toBe(true)
  })

  it('is one colour on a zone too: the plain body with its wall, where the cut floor would pass the number', () => {
    // The floor of a zone that runs is cut into 236.
    const run = shapeFillRun({ kind: 'zone', style: withFillRun(createNode({ id: 'pen', kind: 'zone', layerId: 'deck' }).style, { from: '#f6e7ff', to: '#3d1a5b', direction: 'down' }) })
    expect(run).toBeDefined()
    const pen: Size3 = { width: 300, depth: 200, height: 2 }
    vi.mocked(runBands).mockClear()
    expect(nodeParts('zone', pen, 2, undefined, undefined, run)).toBe(nodeParts('zone', pen, 2))
    expect(runBands).toHaveBeenCalledTimes(1)
    expect(vi.mocked(runBands).mock.results[0].value).toBeNull()
  })
})
