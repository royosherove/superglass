// @vitest-environment jsdom
import { act } from 'react'
import type * as THREE from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'
import { labelFont } from '../../fonts'
import { fontComes } from '../../nodes/fontGate.testkit'
import { closeStage, frame, openStage, show, state } from '../../nodes/ringStage.testkit'
import { askHand } from '../handCursor'
import { stageView } from '../viewState'
import { NameTab } from './NameTab'
import { tabUnderPointer } from './tabHit'

/**
 * The hand cursor that a layer's name tab asks for while the pointer is on it. The real tab in a scene with no
 * graphics card; the pointer comes onto it and leaves it as the scene tells the tab's sensor.
 */

// The eye and the pin of a tab are parts of the page: they are not drawn here.
vi.mock('@react-three/drei', async () => ({ ...(await import('../../nodes/fontGate.testkit')).gatedDrei, Html: () => null }))

const RECT = { minX: 0, minZ: 0, maxX: 400, maxZ: 300 }

/** What the scene calls on the tab's sensor, its last part (NameTab.tsx). */
interface SensorHandlers {
  onPointerOver: (e: { stopPropagation: () => void }) => void
  onPointerOut: () => void
}

function sensor(): SensorHandlers {
  let tab: THREE.Object3D | null = null
  state().scene.traverse((object) => {
    if (object.name === 'sheet-tab') tab = object
  })
  const last = (tab as THREE.Object3D | null)!.children.at(-1) as unknown as { __r3f: { handlers: SensorHandlers } }
  return last.__r3f.handlers
}

const cursor = (): string => state().gl.domElement.style.cursor

beforeEach(async () => {
  await openStage()
  useUI.setState({ tool: 'select', gesture: null, presenting: false, diagramTransition: null })
  Object.assign(stageView, { flat: 0, width: 800, height: 600 })
  const layerId = useDoc.getState().doc.layers[0].id
  show(<NameTab layerId={layerId} name="Agents" column={{ rect: RECT, widest: 0, down: 0, tall: 0 }} fill="#222222" hoverFill="#333333" textColor="#ffffff" showing={{ current: 1 }} renderOrder={1} onWidth={() => {}} />)
  await fontComes(labelFont(true, false))
  frame()
})
afterEach(() => {
  closeStage()
  stageView.flat = 1
})

describe("the hand cursor of a layer's name tab", () => {
  it('shows while the pointer is on the name and goes when the pointer has left it', () => {
    const layerId = useDoc.getState().doc.layers[0].id
    act(() => sensor().onPointerOver({ stopPropagation: () => {} }))
    expect(cursor()).toBe('pointer')
    expect(tabUnderPointer()).toBe(layerId)
    act(() => sensor().onPointerOut())
    expect(cursor()).toBe('')
    expect(tabUnderPointer()).toBeNull()
  })

  it('is left to what the pointer went on to: a name that lets go after the small model has asked for the hand does not take it away', () => {
    act(() => sensor().onPointerOver({ stopPropagation: () => {} }))
    expect(cursor()).toBe('pointer')
    // The pointer goes from the name onto the small model over a shape: the model asks for the hand, and the
    // name hears that the pointer has left it and lets go a moment later.
    const modelBack = askHand(state().gl.domElement)
    act(() => sensor().onPointerOut())
    expect(cursor()).toBe('pointer')
    expect(tabUnderPointer()).toBeNull()
    modelBack()
    expect(cursor()).toBe('')
  })
})
