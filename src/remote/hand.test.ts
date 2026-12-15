// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { HAND_WAIT_MS } from '../api/view'
import { createDocument } from '../model/defaults'
import { bridge } from '../scene/bridge'
import { standInStage } from '../scene/overlay/testing/fakeStage'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { handBusySaid, handNow, waitsForHand, WHEEL_REST_MS, whenHandFree } from './hand'

/** The one rule of "may a program move this view now", and the wait with its end (src/remote/hand.ts). */

let stage: HTMLCanvasElement

beforeEach(() => {
  useDoc.getState().setDocument(createDocument())
  useUI.setState({ editing: null, gesture: null, dialog: null })
  stage = document.createElement('canvas')
  document.body.append(stage)
  standInStage({ gl: { domElement: stage } })
})

afterEach(() => {
  // Whatever a case left down or open is let go, so that the next one starts with a free hand.
  window.dispatchEvent(new Event('blur'))
  useDoc.getState().cancel()
  bridge.store = null
  document.body.replaceChildren()
  vi.useRealTimers()
})

describe('what the person’s hand is doing', () => {
  it('is free on a page nobody touches', () => {
    expect(handNow()).toBe('free')
  })

  it('is dragging while a drag, a resize or a connector being drawn holds the document open', () => {
    useDoc.getState().begin()
    expect(handNow()).toBe('dragging')
    useDoc.getState().commit()
    expect(handNow()).toBe('free')
  })

  it('is typing while a name is being typed on the stage', () => {
    useUI.setState({ editing: { kind: 'node', id: 'n1' } as never })
    expect(handNow()).toBe('typing')
  })

  it('is typing while a text field has the keyboard: a caption, a field of the inspector, the chat', () => {
    const caption = document.createElement('textarea')
    document.body.append(caption)
    caption.focus()
    expect(handNow()).toBe('typing')
    caption.blur()
    expect(handNow()).toBe('free')
  })

  it('is free while the keyboard is in the box a person asks the app’s own agent in: that agent’s view commands answer what was typed there', () => {
    const chat = document.createElement('textarea')
    chat.setAttribute('data-agent-message', '')
    document.body.append(chat)
    chat.focus()
    expect(handNow()).toBe('free')
  })

  it('is turning the view while a pointer is down on the stage, and until it comes up anywhere', () => {
    stage.dispatchEvent(new Event('pointerdown', { bubbles: true }))
    expect(handNow()).toBe('turning the view')
    document.body.dispatchEvent(new Event('pointerup', { bubbles: true }))
    expect(handNow()).toBe('free')
  })

  it('is not held by a pointer that goes down beside the stage', () => {
    const panel = document.createElement('div')
    document.body.append(panel)
    panel.dispatchEvent(new Event('pointerdown', { bubbles: true }))
    expect(handNow()).toBe('free')
  })

  it('is turning the view while the stage says a pan or an orbit is in hand', () => {
    useUI.setState({ gesture: 'orbit' })
    expect(handNow()).toBe('turning the view')
    useUI.setState({ gesture: null })
    expect(handNow()).toBe('free')
  })

  it('is in a dialog while a dialog or the list of commands is open', () => {
    useUI.setState({ dialog: 'palette' })
    expect(handNow()).toBe('in a dialog')
    useUI.setState({ dialog: 'settings' })
    expect(handNow()).toBe('in a dialog')
  })
})

describe('which lists wait for the hand', () => {
  it('a message alone does not; a list with any other action does, whole', () => {
    expect(waitsForHand([{ type: 'toast', message: 'Hello' }])).toBe(false)
    expect(waitsForHand([{ type: 'toast', message: 'Hello' }, { type: 'view', zoom: 'in' }])).toBe(true)
    expect(waitsForHand([{ type: 'select', shapes: [] }])).toBe(true)
  })
})

describe('the wait for the hand', () => {
  it('is no wait for a free hand, and nobody is told that it waits', async () => {
    const told = vi.fn()
    expect(await whenHandFree(told)).toEqual({ free: true, was: 'free' })
    expect(told).not.toHaveBeenCalled()
  })

  it('ends the moment the hand is free, and says what the hand was doing', async () => {
    useDoc.getState().begin()
    const told = vi.fn()
    const waiting = whenHandFree(told)
    expect(told).toHaveBeenCalledWith('dragging')
    useDoc.getState().commit()
    expect(await waiting).toEqual({ free: true, was: 'dragging' })
  })

  it('ends for a name that is entered, which is news of the other store', async () => {
    useUI.setState({ editing: { kind: 'node', id: 'n1' } as never })
    const waiting = whenHandFree()
    useUI.setState({ editing: null })
    expect(await waiting).toEqual({ free: true, was: 'typing' })
  })

  it('gives up after its three seconds with the hand still busy: the list is dropped whole', async () => {
    vi.useFakeTimers()
    useUI.setState({ dialog: 'settings' })
    const waiting = whenHandFree()
    await vi.advanceTimersByTimeAsync(HAND_WAIT_MS - 100)
    let ended = false
    void waiting.then(() => (ended = true))
    await vi.advanceTimersByTimeAsync(0)
    expect(ended).toBe(false)
    await vi.advanceTimersByTimeAsync(100)
    expect(await waiting).toEqual({ free: false, was: 'in a dialog' })
  })

  it('tells the agent what was so, in one sentence', () => {
    expect(HAND_WAIT_MS).toBe(3000)
    expect(handBusySaid('turning the view')).toBe("The person's hand was busy (turning the view): nothing was changed. Try again.")
  })
})

// Last in the file: the wheel's moment is kept on the page's own clock, which this case turns by hand.
describe('the wheel on the stage', () => {
  it('holds the hand for a moment after it turned, and no longer', () => {
    vi.useFakeTimers({ toFake: ['performance'] })
    stage.dispatchEvent(new Event('wheel', { bubbles: true }))
    expect(handNow()).toBe('turning the view')
    vi.advanceTimersByTime(WHEEL_REST_MS + 1)
    expect(handNow()).toBe('free')
  })
})
