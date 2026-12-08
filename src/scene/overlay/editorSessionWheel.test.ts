// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { bridge } from '../bridge'
import { runEditorSession } from './editorSession'

/**
 * The field of a name being typed usually lies under the pointer, so it hands its wheel to the canvas beneath.
 * The stage counts a wheel's notches from the browsers' older words for the turn (`wheelDeltaY`), and a browser
 * that is handed an event without them makes up its own, which say another thing: they are handed on as they came.
 */

const store = bridge.store
let end: () => void = () => {}
let input: HTMLTextAreaElement
let canvas: HTMLCanvasElement

beforeEach(() => {
  useDoc.getState().newDocument('Shop')
  const id = useDoc.getState().addNode({ layerId: useDoc.getState().doc.layers[0].id, label: 'Orders' })
  canvas = document.body.appendChild(document.createElement('canvas'))
  const box = document.body.appendChild(document.createElement('div'))
  input = box.appendChild(document.createElement('textarea'))
  useUI.getState().setEditing({ type: 'node', id })
  end = runEditorSession({ type: 'node', id }, box, input)
})

afterEach(() => {
  end()
  bridge.store = store
  useUI.setState({ editing: null })
  document.body.innerHTML = ''
  vi.unstubAllGlobals()
})

describe('a wheel turned over a name being typed', () => {
  it('reaches the canvas as it came: where the pointer is, how far, and the notch in the browsers’ older words', () => {
    const heard: WheelEvent[] = []
    canvas.addEventListener('wheel', (e) => heard.push(e))
    const turn = new WheelEvent('wheel', { deltaY: -3.6366, clientX: 482, clientY: 416, bubbles: true, cancelable: true })
    Object.defineProperties(turn, { wheelDeltaX: { value: 0 }, wheelDeltaY: { value: 109 } })
    // This page's own WheelEvent drops the older words it is handed, so what the event is made from is read.
    const madeFrom: WheelEventInit[] = []
    const Real = WheelEvent
    vi.stubGlobal('WheelEvent', class extends Real {
      constructor(type: string, init: WheelEventInit) {
        // Without its `view`: the window of this test page is not one its WheelEvent takes.
        super(type, { ...init, view: null })
        madeFrom.push(init)
      }
    })
    // The stage's canvas is asked of the bridge at the turn: this page's stage is that one element, from now.
    bridge.store = { getState: () => ({ gl: { domElement: canvas } }) } as unknown as typeof bridge.store
    input.dispatchEvent(turn)
    bridge.store = store
    expect(turn.defaultPrevented).toBe(true)
    expect(heard).toHaveLength(1)
    expect(heard[0]).not.toBe(turn)
    expect(heard[0]).toMatchObject({ deltaY: -3.6366, clientX: 482, clientY: 416 })
    expect(madeFrom).toHaveLength(1)
    expect(madeFrom[0]).toMatchObject({ wheelDeltaX: 0, wheelDeltaY: 109 })
  })
})
