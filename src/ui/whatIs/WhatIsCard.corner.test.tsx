// @vitest-environment jsdom
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createEdge } from '../../model/defaults'
import { bridge } from '../../scene/bridge'
import { CUBE_CORNER } from '../../scene/stage/constants'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import type { Box } from '../kit/placement'
import { chooseCardAppears } from '../settings/cardAppearsChoices'
import { card, now, pointAt, rest, theCardOnAPage, walk } from './testing/cardOnPage'

/** What the page says of the stage and of the shapes on it: a stage of 1000 by 600 at the window's corner, and each shape where a test puts it. */
const seen = vi.hoisted(() => ({ shapes: {} as Record<string, Box> }))
vi.mock('./onStage', async (original) => ({
  ...(await original<typeof import('./onStage')>()),
  stageOnScreen: (): Box => ({ left: 0, top: 0, width: 1000, height: 600 }),
  shapeOnScreen: (id: string): Box | null => seen.shapes[id] ?? null,
}))
vi.mock('../layerSign/box', () => ({ layerSignBox: (): Box | null => null }))
vi.mock('../diagramPicture/usePicture', () => ({ loadPictureMaker: async () => () => null, usePicture: () => null }))

/*
 * Where a card stands for a person who has it "In the nearest corner", as the app opens: in the corner of the
 * stage nearest to its item, whichever hand brought it; and beside the shape for a person who chose that. On a
 * page without layout, with the card's size and the shapes' boxes said by the test.
 */

theCardOnAPage()

const SIZE = { width: 324, height: 100 }
/** The card in each corner of that stage, 8 px from the two edges. */
const TOP_LEFT = { left: 8, top: 8 }
const TOP_RIGHT = { left: 668, top: 8 }
const BOTTOM_LEFT = { left: 8, top: 492 }
const BOTTOM_RIGHT = { left: 668, top: 492 }
const sizes = { offsetWidth: Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetWidth')!, offsetHeight: Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetHeight')! }

/** The pointer comes to rest at that point of the window. */
function pointerAt(x: number, y: number): void {
  act(() => {
    bridge.pointer.clientX = x
    bridge.pointer.clientY = y
  })
}
/** The hand rests on the shape `agent`, which stands at `box`. */
function restOnShape(box: Box): void {
  seen.shapes = { agent: box }
  pointerAt(box.left + 20, box.top + 20)
  pointAt('agent')
  rest()
}
/** Where the card stands on the page. */
const stands = () => ({ left: Number.parseFloat(card()!.style.left), top: Number.parseFloat(card()!.style.top) })

beforeEach(() => {
  Object.defineProperty(HTMLElement.prototype, 'offsetWidth', { configurable: true, get: () => SIZE.width })
  Object.defineProperty(HTMLElement.prototype, 'offsetHeight', { configurable: true, get: () => SIZE.height })
  seen.shapes = {}
  act(() => chooseCardAppears('corner'))
  now({ viewMode: '2d' })
})

afterEach(() => {
  Object.defineProperty(HTMLElement.prototype, 'offsetWidth', sizes.offsetWidth)
  Object.defineProperty(HTMLElement.prototype, 'offsetHeight', sizes.offsetHeight)
  document.querySelectorAll('.xt-corner').forEach((one) => one.remove())
})

describe('where a card stands for a person who has it in the nearest corner', () => {
  it.each([
    ['top left', { left: 100, top: 150, width: 80, height: 60 }, TOP_LEFT],
    ['top right', { left: 700, top: 150, width: 80, height: 60 }, TOP_RIGHT],
    ['bottom left', { left: 100, top: 400, width: 80, height: 60 }, BOTTOM_LEFT],
    ['bottom right', { left: 700, top: 400, width: 80, height: 60 }, BOTTOM_RIGHT],
  ])('the pointer’s card of a shape in the %s quarter stands in that corner of the stage, 8 px from its two edges', (_, shape, corner) => {
    restOnShape(shape)

    expect(stands()).toEqual(corner)
  })

  it('a card that keys brought stands in the corner nearest to the shape they arrived at', () => {
    seen.shapes = { box: { left: 700, top: 400, width: 80, height: 60 } }
    walk()
    rest()

    expect(stands()).toEqual(BOTTOM_RIGHT)
  })

  it('a connector’s card stands in the corner nearest to where the pointer rests on the line', () => {
    act(() => useDoc.setState(({ doc }) => ({ doc: { ...doc, edges: { wire: createEdge({ id: 'wire', source: 'agent', target: 'box' }) } } })))
    seen.shapes = { agent: { left: 440, top: 40, width: 80, height: 60 }, box: { left: 440, top: 440, width: 80, height: 60 } }
    pointerAt(200, 400)
    act(() => void window.dispatchEvent(new MouseEvent('pointermove', { clientX: 200, clientY: 400 })))
    act(() => useUI.getState().setHovered({ nodeId: null, edgeId: 'wire' }))
    rest()

    expect(stands()).toEqual(BOTTOM_LEFT)
  })

  it('in 3D it stands under the view cube, 8 px from it', () => {
    now({ viewMode: '3d' })
    restOnShape({ left: 700, top: 250, width: 80, height: 60 })

    expect(stands()).toEqual({ left: TOP_RIGHT.left, top: CUBE_CORNER.height + 8 })
  })

  it('it stands under a card of the page that stands in its corner, 8 px from it', () => {
    const inCorner = document.createElement('div')
    inCorner.className = 'xt-corner'
    inCorner.getBoundingClientRect = () => new DOMRect(660, 0, 340, 90)
    document.body.append(inCorner)
    restOnShape({ left: 700, top: 250, width: 80, height: 60 })

    expect(stands()).toEqual({ left: TOP_RIGHT.left, top: 98 })
  })

  it('it stands under the watch window that stands in its corner, 8 px from it', ({ onTestFinished }) => {
    const watch = document.createElement('div')
    watch.className = 'watch-window'
    watch.getBoundingClientRect = () => new DOMRect(0, 0, 340, 90)
    document.body.append(watch)
    onTestFinished(() => watch.remove())
    restOnShape({ left: 100, top: 250, width: 80, height: 60 })

    expect(stands()).toEqual({ left: TOP_LEFT.left, top: 98 })
  })

  it('it is never wider than the stage less 8 px on each side', () => {
    restOnShape({ left: 100, top: 150, width: 80, height: 60 })

    expect(card()!.style.getPropertyValue('--whatis-widest')).toBe('984px')
  })
})

describe('where a card stands for a person who chose "Beside the shape"', () => {
  beforeEach(() => act(() => chooseCardAppears('beside')))

  it('the pointer’s card stands 12 px right of the pointer and below it, and is as wide as it always was', () => {
    restOnShape({ left: 300, top: 200, width: 80, height: 60 })

    expect(stands()).toEqual({ left: 332, top: 232 })
    expect(card()!.style.getPropertyValue('--whatis-widest')).toBe('')
  })

  it('in 3D the view cube moves no card', () => {
    now({ viewMode: '3d' })
    restOnShape({ left: 860, top: 30, width: 80, height: 60 })

    expect(stands()).toEqual({ left: 880 - 12 - SIZE.width, top: 62 })
  })
})
