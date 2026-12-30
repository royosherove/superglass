// @vitest-environment jsdom
import { act } from 'react'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { bakeryStack } from '../../model/testing/bakeryStack'
import { placeShape } from '../../scene/interaction/create'
import { useVisuals } from '../../scene/interaction/visuals'
import { stageView } from '../../scene/stage/viewState'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { placeInPage, takeOutOfPage } from '../agent/testing/panelDom'
import { LayerSign } from '../layerSign/LayerSign'
import { LayerList } from '../lean/LayerList'
import { StatusBar } from '../StatusBar'

/** What names the layer that a new shape lands on, in both interfaces and in AI factory, while the shape is in the hand over the flat view. */
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const BOX = { kind: 'box' } as const
/** A place of the page in the middle of each layer's part, where the view lays the layers apart. */
const PART = { Shop: { x: 150, z: 100 }, Kitchen: { x: 150, z: 540 }, Stores: { x: 150, z: 980 } }

let page: { host: HTMLDivElement; root: Root }
const said = (): (string | null | undefined)[] => ['.lean-foot__layer-name', '.chrome-status__layer-name', '.layer-sign__name'].map((name) => page.host.querySelector(name)?.textContent)
const over = (at: { x: number; z: number } | null) => act(() => useVisuals.setState({ ghost: at }))

beforeEach(() => {
  useDoc.getState().setDocument(bakeryStack())
  useUI.setState({ appMode: 'factory', viewMode: '2d', exporting: false, presenting: false, activeLayerId: 'Stores' })
  stageView.flat = 1
  page = placeInPage()
  act(() => {
    useUI.setState({ tool: 'place', placing: BOX })
    page.root.render(
      <>
        <LayerList />
        <StatusBar />
        <LayerSign />
      </>,
    )
  })
})
afterEach(() => {
  over(null)
  takeOutOfPage(page)
  act(() => useUI.setState({ viewMode: '3d', tool: 'select', placing: null }))
})

describe('the name of the layer that a new shape lands on', () => {
  it('is that of the layer whose part the armed shape is over, and of the layer in hand when it is over none', () => {
    expect(said()).toEqual(['Stores', 'Stores', 'Stores'])
    for (const [name, at] of Object.entries(PART)) {
      over(at)
      expect(said()).toEqual([name, name, name])
      expect(useUI.getState().activeLayerId).toBe('Stores')
    }
    over(PART.Shop)
    over(null)
    expect(said()).toEqual(['Stores', 'Stores', 'Stores'])
  })

  it('is the one that takes the shape when it is let go', () => {
    over(PART.Kitchen)
    const [name] = said()
    let id: string | null = null
    act(() => void (id = placeShape(BOX, PART.Kitchen, true)))
    expect(useDoc.getState().doc.nodes[id!].layerId).toBe(name)
    expect(said()[0]).toBe(name)
  })

  it('is that of the layer in hand where the layers lie over one another, and in the 3D view', () => {
    act(() => useUI.setState({ viewMode: '3d' }))
    over(PART.Shop)
    expect(said()[0]).toBe('Stores')
    act(() => {
      useUI.setState({ viewMode: '2d' })
      useDoc.getState().setDocument(bakeryStack(false))
      useUI.setState({ activeLayerId: 'Kitchen', tool: 'place', placing: BOX })
    })
    over(PART.Shop)
    expect(said()[0]).toBe('Kitchen')
  })
})
