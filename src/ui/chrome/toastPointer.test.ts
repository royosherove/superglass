// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import { messageBoxes, pointIsOnMessage } from './toastPointer'

/**
 * In a DOM without layout: the boxes are handed in the way a browser would report them. That the pointer
 * resting on a message over an open dialog holds it is checked against the running app.
 */

/** The list of messages, each with the box it takes on screen. */
function listOf(...messages: { box: [left: number, top: number, right: number, bottom: number]; leaving?: boolean }[]): HTMLElement {
  const list = document.createElement('div')
  list.className = 'chrome-toasts'
  for (const { box, leaving } of messages) {
    const message = document.createElement('button')
    message.className = 'chrome-toast'
    if (leaving) message.setAttribute('data-leaving', '')
    const [left, top, right, bottom] = box
    message.getBoundingClientRect = () => ({ left, top, right, bottom }) as DOMRect
    list.append(message)
  }
  document.body.append(list)
  return list
}

afterEach(() => {
  document.body.replaceChildren()
})

describe('pointIsOnMessage', () => {
  it('is true inside a message and on its edge', () => {
    const list = listOf({ box: [515, 560, 765, 592] })
    expect(pointIsOnMessage(list, 640, 576)).toBe(true)
    expect(pointIsOnMessage(list, 515, 560)).toBe(true)
    expect(pointIsOnMessage(list, 765, 592)).toBe(true)
  })

  it('is false beside a message, and in the gap between two', () => {
    const list = listOf({ box: [515, 520, 765, 552] }, { box: [515, 560, 765, 592] })
    expect(pointIsOnMessage(list, 514, 576)).toBe(false)
    expect(pointIsOnMessage(list, 640, 556)).toBe(false)
    expect(pointIsOnMessage(list, 640, 593)).toBe(false)
    expect(pointIsOnMessage(list, 640, 530)).toBe(true)
  })

  it('does not count a message that is on its way out', () => {
    const list = listOf({ box: [515, 560, 765, 592], leaving: true })
    expect(pointIsOnMessage(list, 640, 576)).toBe(false)
  })

  it('is false with no messages, and with no list', () => {
    expect(pointIsOnMessage(listOf(), 640, 576)).toBe(false)
    expect(pointIsOnMessage(null, 640, 576)).toBe(false)
  })
})

describe('messageBoxes', () => {
  it('gives the box of every message on the page, one that is leaving among them', () => {
    listOf({ box: [515, 520, 765, 552] }, { box: [515, 560, 765, 592], leaving: true })
    expect(messageBoxes().map((box) => box.top)).toEqual([520, 560])
  })

  it('leaves out the ones that are leaving where it is asked to, and looks only where it is told to', () => {
    const list = listOf({ box: [515, 520, 765, 552] }, { box: [515, 560, 765, 592], leaving: true })
    expect(messageBoxes(list, { leaving: false }).map((box) => box.top)).toEqual([520])
    expect(messageBoxes(document.createElement('div'))).toEqual([])
  })
})
