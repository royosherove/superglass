// @vitest-environment jsdom
import { act } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { getRoutes } from '../../geometry/routing'
import { createDocument, createEdge, createNode } from '../../model/defaults'
import type { EdgeStyle } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { resetLiveChanges } from '../liveChanges'
import { madeStage } from './marchTestkit'
import type { MadeStage } from './marchTestkit'
import { forgetEdgeLeft } from './run'

/**
 * What a whole connector tells its line of the march: to travel only where its style says a word that this
 * build draws on a line with dashes (../../look/dashesTravel.ts). The real component, its line a stand-in.
 */

/** What the line was last told. */
const told = vi.hoisted(() => ({ travels: undefined as boolean | undefined }))

vi.mock('./EdgeLine', () => ({
  EdgeLine: ({ travels }: { travels?: boolean }) => {
    told.travels = travels
    return null
  },
}))

vi.mock('./EdgeHit', () => ({ EdgeHit: () => null }))

vi.mock('../stage/sheets/floorView', async (original) => ({
  ...(await original<typeof import('../stage/sheets/floorView')>()),
  edgeThroughSheets: () => 1,
}))

vi.mock('../../factory', async (original) => ({
  ...(await original<typeof import('../../factory')>()),
  connectorLook: () => ({ tint: null, emphasis: 1, glow: 0 }),
  stagePicture: () => null,
}))

import { EdgeMesh } from './EdgeMesh'

let stage: MadeStage

/** Two shapes and the connector between them, its style as `given` changes it; what its line is told. */
function toldOf(given: Partial<EdgeStyle>, departing = false): boolean | undefined {
  const doc = createDocument('pair')
  const layer = doc.layers[0].id
  doc.nodes.a = createNode({ id: 'a', x: 0, z: 0, layerId: layer })
  doc.nodes.b = createNode({ id: 'b', x: 600, z: 0, layerId: layer })
  const edge = createEdge({ id: 'ab', source: 'a', target: 'b' })
  doc.edges.ab = { ...edge, style: { ...edge.style, ...given } }
  act(() => useDoc.getState().setDocument(doc))
  const route = getRoutes(doc).get('ab')
  if (!route) throw new Error('the connector has no route')
  told.travels = undefined
  stage = madeStage('demand')
  stage.draw(
    <EdgeMesh key="ab" edge={doc.edges.ab} route={route} background={doc.settings.background} sheets={[]} sourceLayerId={layer} targetLayerId={layer} flat interactive={false} plain={false} factory={false} order={0} departing={departing} />,
  )
  stage.frame()
  return told.travels
}

afterEach(() => {
  stage.end()
  resetLiveChanges()
  forgetEdgeLeft('ab')
})

describe('what a connector tells its line of the march', () => {
  it.each([
    ['dashed', 'march', true],
    ['dotted', 'march', true],
    ['solid', 'march', false],
    ['dashed', 'pulse', false],
    ['dashed', 'March', false],
    ['dashed', undefined, false],
    ['solid', undefined, false],
  ] as const)('a %s connector that says %s: travels %s', (dash, animate, travels) => {
    expect(toldOf({ dash, animate })).toBe(travels)
  })

  it('a connector that leaves the drawing tells its line what its style says', () => {
    expect(toldOf({ dash: 'dashed', animate: 'march' }, true)).toBe(true)
  })
})
