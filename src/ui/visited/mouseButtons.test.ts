// @vitest-environment jsdom
import { beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { By } from '../../visited/history'
import { hearMouseButtons } from './mouseButtons'

const heard: By[] = []
/** Whether a text or a dialog has the keyboard, as each test sets it. */
let keyboardIsElsewhere = false

/** A button of the mouse let go over the page, as the browser tells the page; answers whether the page stopped the browser's own doing. */
function letGo(button: number): boolean {
  const event = new MouseEvent('mouseup', { button, bubbles: true, cancelable: true })
  document.body.dispatchEvent(event)
  return event.defaultPrevented
}

/** A button of the mouse pressed, as the browser tells the page before anything on it answers the press. */
function pressDown(button: number): void {
  document.body.dispatchEvent(new MouseEvent('pointerdown', { button, bubbles: true }))
}

beforeAll(() =>
  hearMouseButtons(
    (by) => heard.push(by),
    () => keyboardIsElsewhere,
  ),
)
beforeEach(() => {
  heard.length = 0
  keyboardIsElsewhere = false
})

describe("the mouse's back and forward buttons", () => {
  it('are the pair’s: the back button goes back, the forward button forward', () => {
    letGo(3)
    letGo(4)
    expect(heard).toEqual(['back', 'forward'])
  })

  it('never reach the browser, which would leave the app', () => {
    expect([letGo(3), letGo(4)]).toEqual([true, true])
  })

  it('are heard before anything on the page can keep them to itself', () => {
    const keeps = (event: Event) => event.stopPropagation()
    document.body.addEventListener('mouseup', keeps)
    expect([letGo(3), heard]).toEqual([true, ['back']])
    document.body.removeEventListener('mouseup', keeps)
  })

  it.each([0, 1, 2])('leave every other button as it is (button %d)', (button) => {
    expect([letGo(button), heard]).toEqual([false, []])
  })

  it('go nowhere while a name is typed, and are stopped all the same', () => {
    keyboardIsElsewhere = true
    pressDown(3)
    expect([letGo(3), heard]).toEqual([true, []])
  })

  it('go nowhere where the press itself ended the typing: the field had the keyboard when the button went down', () => {
    keyboardIsElsewhere = true
    pressDown(3)
    keyboardIsElsewhere = false
    expect([letGo(3), heard]).toEqual([true, []])
  })

  it('go again at the next press, once no name is typed', () => {
    keyboardIsElsewhere = true
    pressDown(3)
    keyboardIsElsewhere = false
    letGo(3)
    pressDown(3)
    expect([letGo(3), heard]).toEqual([true, ['back']])
  })
})
