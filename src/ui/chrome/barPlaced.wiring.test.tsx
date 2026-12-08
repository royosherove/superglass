// @vitest-environment jsdom
import type { RootStore } from '@react-three/fiber'
import { act, useRef } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import * as THREE from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createDocument, createNode } from '../../model/defaults'
import { bridge } from '../../scene/bridge'
import { readPage } from '../../scene/stageRoom/fixedOnPage'
import { room } from '../../scene/stageRoom/room'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { useFollowSelection } from '../inspector/useFollowSelection'
import { onBarPlacedAnew } from './barPlaced'

/**
 * The bar over a selection with its own follower (ui/inspector/useFollowSelection.ts) says every place it is
 * written (barPlaced.ts): the half of the wiring that is not the messages' (Toasts.test.tsx holds theirs).
 *
 * A DOM has no layout here, so the test supplies one, as the follower's own test does: a stage of 932 by 614,
 * a camera that looks straight down on it, a bar of 400 by 38 and one selected shape in the middle.
 */

const STAGE = { width: 932, height: 614 }

function Bar() {
  const bar = useRef<HTMLDivElement>(null)
  useFollowSelection(bar)
  return <div ref={bar} data-testid="bar" />
}

let overlay: HTMLDivElement
let root: Root
/** One frame: the page as the browser would have told it since, then the room's one pass (`room.pass`: a pass without a canvas). */
const saved: Array<[string, PropertyDescriptor | undefined]> = []
const heard = vi.fn()
let stopHearing: () => void

const bar = (): HTMLElement => overlay.querySelector<HTMLElement>('[data-testid="bar"]')!
const frame = (): void =>
  act(() => {
    readPage()
    room.pass()
  })

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  const fake = (name: string, get: (this: HTMLElement) => unknown): void => {
    saved.push([name, Object.getOwnPropertyDescriptor(HTMLElement.prototype, name)])
    Object.defineProperty(HTMLElement.prototype, name, { configurable: true, get })
  }
  fake('offsetParent', function () {
    return this.parentElement
  })
  fake('offsetWidth', () => 400)
  fake('offsetHeight', () => 38)
  // No frame comes by itself: the case brings each.
  vi.stubGlobal('requestAnimationFrame', () => 1)
  vi.stubGlobal('cancelAnimationFrame', () => {})
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({ left: 0, top: 0, right: STAGE.width, bottom: STAGE.height, x: 0, y: 0, ...STAGE } as DOMRect)

  const camera = new THREE.OrthographicCamera(-STAGE.width / 2, STAGE.width / 2, STAGE.height / 2, -STAGE.height / 2, 0.1, 5000)
  camera.position.set(0, 1000, 0)
  camera.up.set(0, 0, -1)
  camera.lookAt(0, 0, 0)
  camera.updateMatrixWorld()
  camera.updateProjectionMatrix()
  bridge.store = { getState: () => ({ camera, size: STAGE, gl: { domElement: document.createElement('canvas') }, invalidate: () => {} }) } as unknown as RootStore

  const doc = createDocument('Bar placed')
  doc.nodes.a = createNode({ id: 'a', layerId: doc.layers[0].id, kind: 'box', x: 0, z: 0, label: 'Alpha' })
  useDoc.getState().setDocument(doc)
  useUI.setState({ appMode: 'factory', viewMode: '2d', selection: { nodeIds: ['a'], edgeIds: [] } })

  overlay = document.createElement('div')
  document.body.append(overlay)
  root = createRoot(overlay)
  stopHearing = onBarPlacedAnew(heard)
  act(() => root.render(<Bar />))
  // The bar's selection is made in the first frame after it is mounted: that pass tells no place, and the pass of the
  // frame after places the bar, in one place (scene/stageRoom/room.ts).
  frame()
})

afterEach(() => {
  stopHearing()
  heard.mockClear()
  act(() => root.unmount())
  overlay.remove()
  bridge.store = null
  for (const [name, descriptor] of saved.splice(0)) {
    if (descriptor) Object.defineProperty(HTMLElement.prototype, name, descriptor)
    else delete (HTMLElement.prototype as unknown as Record<string, unknown>)[name]
  }
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('the bar over a selection says that it has been placed anew (its follower with barPlaced.ts)', () => {
  it('says nothing in the frame in which its selection is made: it is not placed yet', () => {
    expect(bar().dataset.placed).not.toBe('true')
    expect(heard).not.toHaveBeenCalled()
  })

  describe('from the frame after, whose pass places it', () => {
    beforeEach(frame)

    it('says so when it is first placed', () => {
      expect(bar().dataset.placed).toBe('true')
      expect(heard).toHaveBeenCalled()
    })

    it('says so in the frame that moves it with its shape, once', () => {
      const before = bar().style.transform
      heard.mockClear()
      act(() =>
        useDoc.getState().apply((doc) => {
          doc.nodes.a.position.x = 120
        }),
      )
      frame()
      expect(bar().style.transform).not.toBe(before)
      expect(heard).toHaveBeenCalledTimes(1)
    })

    it('says nothing in a frame in which nothing about the bar changed', () => {
      heard.mockClear()
      frame()
      expect(heard).not.toHaveBeenCalled()
    })
  })
})
