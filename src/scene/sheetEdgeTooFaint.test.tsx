// @vitest-environment jsdom
import type { Object3D } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { HALO_GONE } from '../look/glow'
import { createDocument, createLayer, createNode } from '../model/defaults'
import type { ID, Layer } from '../model/types'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { mountOnStage } from './layerCarry/testing'
import type { TestStage } from './layerCarry/testing'
import { resetDive } from './layerDive'
import { LayerSheets } from './LayerSheets'
import { stageView } from './stage/viewState'

/**
 * A layer that holds, in memory, a glow of its sheet's edge that is too faint to be drawn: the real sheets'
 * component on a stage with no graphics card behind it, in the 3D view. Dock is the layer in hand and says
 * nothing; Faint holds the least itself, Fainter the smallest number there is, Lit a number that shows.
 */

vi.mock('./stage/sheets/NameTab', () => ({ NameTab: () => null }))

const LAYERS: readonly Layer[] = [
  createLayer('Dock', 0, 'dock'),
  { ...createLayer('Faint', 1, 'faint'), sheetGlow: HALO_GONE },
  { ...createLayer('Fainter', 2, 'fainter'), sheetGlow: 5e-324 },
  { ...createLayer('Lit', 3, 'lit'), sheetGlow: 0.6 },
]

let stage: TestStage

/** How many parts of that name the sheet of a layer has. */
function partsOf(layerId: ID, name: string): number {
  const sheet = stage.named('layer-sheet').find((group) => group.userData.layerId === layerId)
  return sheet?.children.filter((child: Object3D) => child.name === name).length ?? 0
}

beforeEach(() => {
  vi.spyOn(performance, 'now').mockImplementation(() => 1000)
  const doc = createDocument('Wharf')
  doc.layers = structuredClone(LAYERS) as Layer[]
  doc.groundLayerId = 'dock'
  doc.settings = { ...doc.settings, showLayerPlanes: true }
  for (const layer of doc.layers) doc.nodes[`on-${layer.id}`] = createNode({ id: `on-${layer.id}`, layerId: layer.id, label: '', x: 0, z: 0 })
  useDoc.getState().setDocument(doc)
  useUI.setState({ appMode: 'factory', viewMode: '3d', exporting: false, presenting: false, diagramTransition: null, focusLayerIds: [], selection: { nodeIds: [], edgeIds: [] } })
  useUI.getState().setActiveLayer('dock')
  resetDive()
  stageView.flat = 0
  stage = mountOnStage(<LayerSheets />)
  for (let i = 0; i < 3; i++) stage.frame()
})

afterEach(() => {
  stage.unmount()
  stageView.flat = 1
  vi.restoreAllMocks()
  useUI.setState({ exporting: false, presenting: false, viewMode: '2d' })
})

describe('a sheet whose layer holds a glow that is too faint to show', () => {
  it.each(['faint', 'fainter'])('%s mounts no band and no core', (id) => {
    expect(partsOf(id, 'sheet-halo')).toBe(0)
    expect(partsOf(id, 'sheet-core')).toBe(0)
  })

  it('the sheet beside them that says a number that shows has its two bands and its core', () => {
    expect(partsOf('lit', 'sheet-halo')).toBe(2)
    expect(partsOf('lit', 'sheet-core')).toBe(1)
  })
})
