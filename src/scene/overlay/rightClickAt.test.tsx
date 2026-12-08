// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ID } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { bridge } from '../bridge'
import { pointedAt } from './menuTarget'
import type { Point } from './menuTarget'
import { leftPressAt, rightClickAt } from './rightClickAt'
import { StageContextMenu } from './StageContextMenu'
import { mountFakeStage } from './testing/fakeStage'

/**
 * A right click asked for at a point of the stage by a thing of the page that lies on it (the card that says what
 * a shape is): the stage's own answer for what a mouse is on at that point, though no press went down on the
 * canvas and the scene heard nothing of the pointer while it was on that thing.
 */

/**
 * jsdom under Vitest takes no window as an event's view (the page's `window` is not jsdom's own there): the
 * tests' pointer event leaves the view out and is the page's in everything else.
 */
class PointerEventWithoutView extends PointerEvent {
  constructor(type: string, init: PointerEventInit = {}) {
    super(type, { ...init, view: null })
  }
}

/** The stage of the tests: 800 × 600 at the window's corner, a unit of the drawing a pixel, the origin at (400, 300). */
const STAGE = { left: 0, top: 0, width: 800, height: 600 }

let root: Root
let layer = ''
let shape = ''
/** The moves the canvas heard. */
let moves: PointerEvent[] = []

const store = () => useDoc.getState()
const menus = () => [...document.querySelectorAll<HTMLElement>('[role="menu"]')]
const selected = () => useUI.getState().selection

function mount(): void {
  const overlay = document.getElementById('overlay')!
  root = createRoot(overlay.appendChild(document.createElement('div')))
  act(() => root.render(<StageContextMenu host={{ current: overlay }} />))
}

/**
 * The scene's look, as far as these tests need it: at a move on the canvas it says which shape a mouse is on, by
 * the 160 × 80 box of each. As the real scene, it takes a container by its outline and its title alone, never
 * by its middle, and a connector only on its line: here, neither.
 */
function sceneLooks(move: PointerEvent): void {
  moves.push(move)
  const { nodes } = store().doc
  const under = Object.values(nodes).find((node) => node.kind !== 'zone' && Math.abs(STAGE.width / 2 + node.position.x - move.clientX) <= 80 && Math.abs(STAGE.height / 2 + node.position.z - move.clientY) <= 40)
  useUI.getState().setHovered({ nodeId: under?.id ?? null, edgeId: null })
}

/** The tests' stage with an element of the page for its canvas, so that it hears a move as the real one does. */
function mountStageWithCanvas(): void {
  mountFakeStage({ box: STAGE })
  const canvas = document.querySelector<HTMLElement>('.app__canvas')!
  canvas.getBoundingClientRect = () => STAGE as DOMRect
  canvas.addEventListener('pointermove', sceneLooks)
  ;(bridge.root as unknown as { gl: { domElement: HTMLElement } }).gl.domElement = canvas
}

const addBox = (x: number): ID => store().addNode({ layerId: layer, x, z: 0 })
const rightClick = (at: Point) => act(() => rightClickAt(at))

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  // jsdom has no layout, so it leaves this out; an open menu calls it for its highlighted row.
  Element.prototype.scrollIntoView = () => {}
  store().newDocument('Test')
  layer = store().doc.layers[0].id
  // A 160 × 80 box around pixel (700, 300).
  shape = addBox(300)
  useUI.setState({ selection: { nodeIds: [], edgeIds: [] }, hoveredNodeId: null, hoveredEdgeId: null, exporting: false, diagramTransition: null })
  document.body.innerHTML = '<div class="app__stage"><div class="app__canvas"></div><div id="overlay"></div></div>'
  vi.stubGlobal('PointerEvent', PointerEventWithoutView)
  moves = []
  mountStageWithCanvas()
  mount()
})

afterEach(() => {
  act(() => root.unmount())
  document.body.innerHTML = ''
  bridge.store = null
  vi.unstubAllGlobals()
})

describe('a right click asked for at a point of the stage', () => {
  it('tells the stage where the pointer rests before it asks: one move on the canvas at that point, with no button down', () => {
    rightClick({ x: 700, y: 300 })

    expect(moves.map((move) => [move.clientX, move.clientY, move.buttons, move.bubbles])).toEqual([[700, 300, 0, true]])
  })

  it('opens the menu of the shape the scene finds at that point, there, and selects it as a right click does', () => {
    rightClick({ x: 700, y: 300 })

    expect(menus()).toHaveLength(1)
    expect(menus()[0].getAttribute('aria-label')).toBe('Shape menu')
    expect([menus()[0].style.left, menus()[0].style.top]).toEqual(['700px', '300px'])
    expect(selected().nodeIds).toEqual([shape])
  })

  it('opens the canvas’s menu where the scene finds nothing at that point', () => {
    rightClick({ x: 100, y: 100 })

    expect(menus()[0].getAttribute('aria-label')).toBe('Stage menu')
    expect(selected().nodeIds).toEqual([])
  })

  it('opens the canvas’s menu in the middle of a container: a mouse is not on it there, though a finger’s reach would find it', () => {
    const container = store().addNode({ layerId: layer, kind: 'zone', x: -100, z: 0, size: { width: 300, depth: 200 } })
    const middle = { x: 300, y: 300 }
    expect(pointedAt(middle).nodeId).toBe(container)

    rightClick(middle)

    expect(menus()[0].getAttribute('aria-label')).toBe('Stage menu')
    expect(selected().nodeIds).toEqual([])
  })

  it('opens the canvas’s menu 10 px beside a connector: a mouse is not on it there, though a finger’s reach would find it', () => {
    // A second box around pixel (400, 300), and a connector along y = 300 between the two.
    const connector = store().addEdge({ source: addBox(0), target: shape })
    const beside = { x: 550, y: 310 }
    expect(pointedAt(beside).edgeId).toBe(connector)

    rightClick(beside)

    expect(menus()[0].getAttribute('aria-label')).toBe('Stage menu')
    expect(selected().edgeIds).toEqual([])
  })

  it('opens nothing while one diagram is being swapped for another', () => {
    useUI.setState({ diagramTransition: { kind: 'enter' } as never })

    rightClick({ x: 700, y: 300 })

    expect(menus()).toHaveLength(0)
  })

  it('does nothing once the menu has left the page', () => {
    act(() => root.unmount())

    rightClick({ x: 700, y: 300 })

    expect(menus()).toHaveLength(0)
    expect(moves).toHaveLength(0)
    expect(selected().nodeIds).toEqual([])
    mount()
  })
})

describe('a left press handed on to the stage by a thing of the page that lies on it', () => {
  /** What the canvas heard, in the order it heard it. */
  let heard: PointerEvent[] = []
  const canvas = () => document.querySelector<HTMLElement>('.app__canvas')!
  /** A press as the page sends it to the thing it went down on. */
  const pressOn = (init: PointerEventInit) => new PointerEvent('pointerdown', { bubbles: true, button: 0, buttons: 1, pointerId: 7, pointerType: 'mouse', isPrimary: true, ...init })

  beforeEach(() => {
    heard = []
    for (const type of ['pointermove', 'pointerdown']) canvas().addEventListener(type, (event) => heard.push(event as PointerEvent))
  })

  it('tells the stage where the pointer rests, and then the canvas hears the press there: one move with no button down, one press of the left button', () => {
    leftPressAt(pressOn({ clientX: 700, clientY: 300 }))

    expect(heard.map((event) => [event.type, event.clientX, event.clientY, event.button, event.buttons])).toEqual([
      ['pointermove', 700, 300, 0, 0],
      ['pointerdown', 700, 300, 0, 1],
    ])
    // The scene has looked there before the press arrives: what a mouse is on at that point is what is pressed.
    expect(useUI.getState().hoveredNodeId).toBe(shape)
  })

  it('hands the press on as it came: by the same pointer, with the keys that were held, heard by the page above the canvas', () => {
    const above: Event[] = []
    document.body.addEventListener('pointerdown', (event) => above.push(event), { once: true })

    leftPressAt(pressOn({ clientX: 100, clientY: 100, shiftKey: true, ctrlKey: true }))

    const press = heard[1]
    expect([press.pointerId, press.pointerType, press.isPrimary, press.shiftKey, press.ctrlKey, press.altKey, press.metaKey]).toEqual([7, 'mouse', true, true, true, false, false])
    expect(above).toEqual([press])
  })

  it('does nothing where no stage is on the page', () => {
    bridge.store = null

    leftPressAt(pressOn({ clientX: 700, clientY: 300 }))

    expect(heard).toEqual([])
  })
})
