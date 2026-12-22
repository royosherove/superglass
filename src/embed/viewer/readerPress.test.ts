// @vitest-environment jsdom
import type { ThreeEvent } from '@react-three/fiber'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_GESTURES, leftDragOnEmpty } from '../../pointer/gestures'
import { loadSample } from '../../samples'
import { bridge } from '../../scene/bridge'
import { cancelActiveGesture, edgeDoubleClick, edgePointerDown, nodeDoubleClick, nodePointerDown } from '../../scene/interaction/controller'
import { holdReadOnly, useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { holdStill } from './holdStill'
import { leftDragIsTheCameras, pressIsTheReaders } from './readerPress'

/** A press of the left button, or a double press, as the scene hands it to a thing that it found under the pointer. */
function heard<Kind extends MouseEvent = PointerEvent>(type: 'pointerdown' | 'dblclick' = 'pointerdown'): { native: Kind; three: ThreeEvent<Kind>; stopped: () => boolean } {
  const native = new MouseEvent(type, { button: 0, clientX: 40, clientY: 40 }) as Kind
  Object.assign(native, { pointerId: 1, pointerType: 'mouse', isPrimary: true })
  let stopped = false
  const three = { nativeEvent: native, stopPropagation: () => void (stopped = true), point: null } as unknown as ThreeEvent<Kind>
  return { native, three, stopped: () => stopped }
}

const selected = (): { shapes: number; connectors: number } => {
  const { nodeIds, edgeIds } = useUI.getState().selection
  return { shapes: nodeIds.length, connectors: edgeIds.length }
}

let shape: string
let connector: string

beforeEach(() => {
  holdStill(loadSample('tiny')!)
  const { nodes, edges } = useDoc.getState().doc
  ;[shape] = Object.keys(nodes)
  ;[connector] = Object.keys(edges)
})
afterEach(() => {
  cancelActiveGesture()
  useUI.getState().clearSelection()
  holdReadOnly(false)
  bridge.camera = null
})

describe('a press of a reader on the still stage', () => {
  it('reaches a shape where the stage did not hear it first: the shape is selected and taken in hand', () => {
    const { three, stopped } = heard()
    nodePointerDown(three, shape)
    expect([selected(), stopped(), cancelActiveGesture()]).toEqual([{ shapes: 1, connectors: 0 }, true, true])
  })

  it('heard by the stage first it is no press on a shape or on a connector: nothing is selected and nothing is in hand', () => {
    const { native, three, stopped } = heard()
    pressIsTheReaders(native)
    nodePointerDown(three, shape)
    edgePointerDown(three, connector)
    expect([selected(), stopped(), cancelActiveGesture()]).toEqual([{ shapes: 0, connectors: 0 }, false, false])
  })

  it('a double press reaches a shape where the stage did not hear it first: the shape is selected', () => {
    const { three, stopped } = heard<MouseEvent>('dblclick')
    nodeDoubleClick(three, shape)
    expect([selected(), stopped()]).toEqual([{ shapes: 1, connectors: 0 }, true])
  })

  it('heard by the stage first a double press is none on a shape or on a connector: nothing is selected', () => {
    const { native, three, stopped } = heard<MouseEvent>('dblclick')
    pressIsTheReaders(native)
    nodeDoubleClick(three, shape)
    edgeDoubleClick(three, connector)
    expect([selected(), stopped()]).toEqual([{ shapes: 0, connectors: 0 }, false])
  })

  it('hands the drag of the left button to the camera as the defaults of the app have it on an empty place, a pan, and no drag of another button', () => {
    const leftDragMoves = vi.fn()
    bridge.camera = { leftDragMoves } as unknown as typeof bridge.camera
    leftDragIsTheCameras({ button: 2 })
    leftDragIsTheCameras({ button: 1 })
    expect(leftDragMoves).not.toHaveBeenCalled()
    leftDragIsTheCameras({ button: 0 })
    expect(leftDragMoves.mock.calls).toEqual([[leftDragOnEmpty(DEFAULT_GESTURES, false)]])
    expect(leftDragMoves.mock.calls).toEqual([['pan']])
  })
})
