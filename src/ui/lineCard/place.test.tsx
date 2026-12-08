// @vitest-environment jsdom
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createEdge, createNode } from '../../model/defaults'
import { bridge } from '../../scene/bridge'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import type { Box } from '../kit/placement'
import { card, explain, now, PLAIN_WORDS, pointAt, rest, theCardOnAPage } from '../whatIs/testing/cardOnPage'
import { CLEAR_OF_NEXT } from './placeOrder'
import type { Around } from './placeOrder'

/**
 * What the page says of the stage and of the shapes on it: a stage of 1000 by 600 at the window's corner, and each shape where a test puts it.
 * The order of the card's places is told of no end shape: what keeps the card off a shape here is the place rule's own list.
 */
const seen = vi.hoisted(() => ({ shapes: {} as Record<string, Box> }))
vi.mock('../whatIs/onStage', async (original) => ({
  ...(await original<typeof import('../whatIs/onStage')>()),
  stageOnScreen: (): Box => ({ left: 0, top: 0, width: 1000, height: 600 }),
  shapeOnScreen: (id: string): Box | null => seen.shapes[id] ?? null,
  aroundOnScreen: (): Around => ({ ends: [] }),
}))
vi.mock('../layerSign/box', () => ({ layerSignBox: (): Box | null => null }))
vi.mock('../diagramPicture/usePicture', () => ({ loadPictureMaker: async () => () => null, usePicture: () => null }))

/*
 * Where the card of a connector stands: beside the pointer, as every pointer's card, and NEVER ON THE TWO
 * SHAPES IT JOINS while another of its four places is whole on the stage: a hand that
 * goes on along the line comes onto the shape, not into the card. On a page without layout, with the card's
 * size and the shapes' boxes said by the test.
 */

theCardOnAPage()

const SIZE = { width: 324, height: 100 }
const POINTER = { x: 500, y: 300 }
const sizes = { offsetWidth: Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetWidth')!, offsetHeight: Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetHeight')! }

/** The hand rests on the connector `wire` at POINTER. */
function restOnTheLine(): void {
  act(() => {
    bridge.pointer.clientX = POINTER.x
    bridge.pointer.clientY = POINTER.y
    window.dispatchEvent(new MouseEvent('pointermove', { clientX: POINTER.x, clientY: POINTER.y }))
  })
  act(() => useUI.getState().setHovered({ nodeId: null, edgeId: 'wire' }))
  rest()
}
/** Where the card stands on the page. */
const stands = (): Box => ({ left: Number.parseFloat(card()!.style.left), top: Number.parseFloat(card()!.style.top), ...SIZE })
const overlap = (a: Box, b: Box): boolean => a.left < b.left + b.width && b.left < a.left + a.width && a.top < b.top + b.height && b.top < a.top + a.height

beforeEach(() => {
  Object.defineProperty(HTMLElement.prototype, 'offsetWidth', { configurable: true, get: () => SIZE.width })
  Object.defineProperty(HTMLElement.prototype, 'offsetHeight', { configurable: true, get: () => SIZE.height })
  seen.shapes = {}
  act(() =>
    useDoc.setState(({ doc }) => ({
      doc: {
        ...doc,
        nodes: { ...doc.nodes, far: createNode({ id: 'far', layerId: doc.layers[0].id, concept: 'ephemeral-agent', label: 'Review agent' }) },
        edges: { wire: createEdge({ id: 'wire', source: 'agent', target: 'far' }) },
      },
    })),
  )
})

afterEach(() => {
  Object.defineProperty(HTMLElement.prototype, 'offsetWidth', sizes.offsetWidth)
  Object.defineProperty(HTMLElement.prototype, 'offsetHeight', sizes.offsetHeight)
})

describe('where the card of a connector stands', () => {
  it('right of and below the pointer where its two shapes are elsewhere', () => {
    seen.shapes = { agent: { left: 40, top: 40, width: 80, height: 60 }, far: { left: 880, top: 40, width: 80, height: 60 } }

    restOnTheLine()

    expect(stands()).toEqual({ left: POINTER.x + CLEAR_OF_NEXT, top: POINTER.y + CLEAR_OF_NEXT, ...SIZE })
  })

  it('29 px from the pointer each way, where a shape’s card stands 12: nothing within 40 px of the pointer lies under it', () => {
    restOnTheLine()

    expect(stands()).toEqual({ left: POINTER.x + 29, top: POINTER.y + 29, ...SIZE })
    expect(Math.hypot(stands().left - POINTER.x, stands().top - POINTER.y)).toBeGreaterThan(40)
  })

  it('never on the shape the line runs into: with that shape right of and below the pointer it takes another of its four places', () => {
    const far = { left: 540, top: 290, width: 120, height: 90 }
    seen.shapes = { agent: { left: 40, top: 40, width: 80, height: 60 }, far }

    restOnTheLine()

    expect(overlap(stands(), far)).toBe(false)
    expect(stands().left + SIZE.width).toBeLessThanOrEqual(POINTER.x)
  })

  it('nor on the shape it leaves', () => {
    const agent = { left: 380, top: 310, width: 100, height: 80 }
    const far = { left: 540, top: 290, width: 120, height: 90 }
    seen.shapes = { agent, far }

    restOnTheLine()

    expect([overlap(stands(), agent), overlap(stands(), far)]).toEqual([false, false])
  })

  it('in front of a room too', () => {
    const far = { left: 540, top: 290, width: 120, height: 90 }
    seen.shapes = { agent: { left: 40, top: 40, width: 80, height: 60 }, far }
    now({ presenting: true })

    restOnTheLine()

    expect(overlap(stands(), far)).toBe(false)
  })

  it('among places that cover as little, the one on the side the hand came from', () => {
    act(() => void window.dispatchEvent(new MouseEvent('pointermove', { clientX: POINTER.x - 60, clientY: POINTER.y - 40 })))

    restOnTheLine()

    expect(stands()).toEqual({ left: POINTER.x - CLEAR_OF_NEXT - SIZE.width, top: POINTER.y - CLEAR_OF_NEXT - SIZE.height, ...SIZE })
  })

  it('in Basic the card of an explained connector keeps the fixed order, whichever side the hand came from', () => {
    act(() => void window.dispatchEvent(new MouseEvent('pointermove', { clientX: POINTER.x - 60, clientY: POINTER.y - 40 })))
    now({ appMode: 'basic' })
    explain([], ['wire'], PLAIN_WORDS)

    restOnTheLine()

    expect(stands()).toEqual({ left: POINTER.x + 12, top: POINTER.y + 12, ...SIZE })
  })

  it('in Basic the card of an explained connector stands where it stood: beside the pointer, whatever shape lies there', () => {
    const far = { left: 540, top: 290, width: 120, height: 90 }
    seen.shapes = { agent: { left: 40, top: 40, width: 80, height: 60 }, far }
    now({ appMode: 'basic' })
    explain([], ['wire'], PLAIN_WORDS)

    restOnTheLine()

    expect(stands()).toEqual({ left: POINTER.x + 12, top: POINTER.y + 12, ...SIZE })
  })

  it('a shape’s card keeps off no other shape: its place is what it was', () => {
    seen.shapes = { agent: { left: 480, top: 280, width: 40, height: 40 }, far: { left: 540, top: 290, width: 120, height: 90 } }
    act(() => {
      bridge.pointer.clientX = POINTER.x
      bridge.pointer.clientY = POINTER.y
    })
    pointAt('agent')
    rest()

    expect(overlap(stands(), seen.shapes.far)).toBe(true)
  })
})
