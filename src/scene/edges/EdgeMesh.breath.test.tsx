// @vitest-environment jsdom
import { act } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { getRoutes } from '../../geometry/routing'
import { BREATH_MS } from '../../look/haloBreath'
import { createDocument, createEdge, createNode } from '../../model/defaults'
import type { EdgeStyle } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { resetLiveChanges } from '../liveChanges'
import type { EdgeLineObject } from './lineMaterial'
import { marchedMs, marchStep } from './march'
import { madeStage } from './marchTestkit'
import type { MadeStage } from './marchTestkit'
import { forgetEdgeLeft } from './run'

/**
 * What a whole connector does with the word that makes a glow breathe: it tells its halo to breathe and its line
 * not to travel, so that a dashed line keeps its dashes where the drawing lays them. The real component and its
 * real line; its halo is a stand-in that says what it was told.
 */

/** Whether a halo is mounted, and what it was last told. */
const halo = vi.hoisted(() => ({ mounted: 0, breathes: undefined as boolean | undefined }))

vi.mock('../look/ConnectorHalo', () => ({
  ConnectorHalo: ({ breathes }: { breathes?: boolean }) => {
    halo.mounted++
    halo.breathes = breathes
    return null
  },
}))

vi.mock('../../factory', async (original) => ({
  ...(await original<typeof import('../../factory')>()),
  connectorLook: () => ({ tint: null, emphasis: 1, glow: 0 }),
  stagePicture: () => null,
}))

vi.mock('@react-three/drei', async (original) => ({
  ...(await original<typeof import('@react-three/drei')>()),
  // The text of a label needs a graphics card.
  Text: () => null,
}))

import { EdgeMesh } from './EdgeMesh'

const NIGHT = '#0f2440'

let stage: MadeStage

/** Two shapes on a dark canvas and the connector between them, its style as `given` changes it, after one frame. */
function mount(given: Partial<EdgeStyle>): void {
  const doc = createDocument('pair')
  doc.settings.background = NIGHT
  const layer = doc.layers[0].id
  doc.nodes.a = createNode({ id: 'a', x: 0, z: 0, layerId: layer })
  doc.nodes.b = createNode({ id: 'b', x: 600, z: 0, layerId: layer })
  const edge = createEdge({ id: 'ab', source: 'a', target: 'b' })
  doc.edges.ab = { ...edge, style: { ...edge.style, ...given } }
  act(() => useDoc.getState().setDocument(doc))
  const route = getRoutes(doc).get('ab')
  if (!route) throw new Error('the connector has no route')
  halo.mounted = 0
  halo.breathes = undefined
  stage = madeStage('demand')
  stage.draw(<EdgeMesh key="ab" edge={doc.edges.ab} route={route} background={NIGHT} sheets={[]} sourceLayerId={layer} targetLayerId={layer} flat interactive={false} plain={false} factory={false} order={0} />)
  stage.frame()
}

/** Where the dashes of the one line begin, after one more frame. */
function dashesBegin(): number {
  stage.frame()
  const [line] = stage.lines()
  if (!line) throw new Error('the connector has no line')
  return (line as EdgeLineObject).material.dashOffset
}

/** The sum of the march, 700 ms on: no whole pattern of a dashed line and no whole breath. */
function stepOn(): void {
  const to = marchedMs() + 700
  while (marchedMs() < to) marchStep(35)
}

afterEach(() => {
  stage.end()
  resetLiveChanges()
  forgetEdgeLeft('ab')
})

describe('what a connector does with the word pulse', () => {
  it('a dashed connector that glows tells its halo to breathe, and its dashes begin where the drawing lays them at any sum', () => {
    mount({ dash: 'dashed', glow: 0.7 })
    const laid = dashesBegin()
    stage.end()
    mount({ dash: 'dashed', glow: 0.7, animate: 'pulse' })
    expect(halo.breathes).toBe(true)
    expect(dashesBegin()).toBe(laid)
    for (let step = 0; step < 5; step++) {
      stepOn()
      expect(dashesBegin()).toBe(laid)
    }
    expect(marchedMs() % BREATH_MS).not.toBe(0)
  })

  it('the same connector that says march has dashes that travel, and its halo is not told to breathe', () => {
    mount({ dash: 'dashed', glow: 0.7, animate: 'march' })
    const before = dashesBegin()
    stepOn()
    expect(dashesBegin()).not.toBe(before)
    expect(halo.breathes).toBe(false)
  })

  it.each([
    ['solid', 'pulse', true],
    ['dotted', 'pulse', true],
    ['solid', 'Pulse', false],
    ['solid', 'ripple', false],
    ['solid', undefined, false],
  ] as const)('a %s connector that glows and says %s: its halo breathes %s', (dash, animate, breathes) => {
    mount({ dash, glow: 0.7, animate })
    expect(halo.mounted).toBeGreaterThan(0)
    expect(halo.breathes).toBe(breathes)
  })

  it.each([undefined, 0])('a connector that says the word with a glow of %s mounts no halo and no frame callback more than with no word', (glow) => {
    mount({ dash: 'dashed', glow })
    const without = stage.state().internal.subscribers.length
    stage.end()
    mount({ dash: 'dashed', glow, animate: 'pulse' })
    expect(halo.mounted).toBe(0)
    expect(stage.state().internal.subscribers.length).toBe(without)
    const laid = dashesBegin()
    stepOn()
    expect(dashesBegin()).toBe(laid)
  })
})
