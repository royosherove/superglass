// @vitest-environment jsdom
import { act, useState } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fetchedBody } from './fetchedBody'
import { TypingAhead } from './TypingAhead'
import type { TypedAhead } from './TypingAhead'

/*
 * The keeper of the keys typed while a dialog's body is fetched, with the smallest body there is: a field that
 * begins with what was typed ahead of it.
 */

function Field({ typedAhead }: { typedAhead: TypedAhead }) {
  const [began] = useState(typedAhead)
  return <textarea data-field="" defaultValue={began.text} data-enter={began.enter ? '' : undefined} />
}

let host: HTMLDivElement
let root: Root
const closed = vi.fn()

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  closed.mockClear()
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
})

const field = () => host.querySelector<HTMLTextAreaElement>('[data-field]')
/** What the body began with; null while it is not on the page. */
const began = () => (field() ? { text: field()!.value, enter: field()!.hasAttribute('data-enter') } : null)

/** A body whose chunk comes when the test says so, mounted as a dialog mounts it. */
function opened({ lines = false, begins = '' } = {}) {
  let arrive: () => void = () => {}
  const chunk = new Promise<{ default: typeof Field }>((resolve) => {
    arrive = () => resolve({ default: Field })
  })
  const { Body, fetchBody } = fetchedBody(() => chunk)
  const mount = () =>
    act(() =>
      root.render(
        <TypingAhead lines={lines} begins={begins} onClose={closed}>
          {(typedAhead) => <Body typedAhead={typedAhead} />}
        </TypingAhead>,
      ),
    )
  const comes = () =>
    act(async () => {
      arrive()
      await chunk
      await new Promise((done) => setTimeout(done, 0))
    })
  return { mount, comes, fetchBody }
}

/** Presses a key on the page; answers whether the key was taken (its letter is then typed nowhere else). */
function typeKey(key: string, held: KeyboardEventInit = {}): boolean {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...held })
  act(() => void window.dispatchEvent(event))
  return event.defaultPrevented
}

describe('keys typed while a dialog’s body is fetched', () => {
  it('are kept in their order, a correction with them, and the body begins with them', async () => {
    const body = opened()
    body.mount()
    expect(field()).toBeNull()
    expect(['q', 'u', 'x', 'Backspace', 'e', ' ', 'u'].map((key) => typeKey(key))).toEqual([true, true, true, true, true, true, true])
    await body.comes()
    expect(began()).toEqual({ text: 'que u', enter: false })
  })

  it('are not kept where a field would not take them as words: an arrow, a chord, a key of an input method', async () => {
    const body = opened()
    body.mount()
    expect([typeKey('ArrowDown'), typeKey('Tab'), typeKey('a', { ctrlKey: true }), typeKey('t', { altKey: true }), typeKey('k', { metaKey: true }), typeKey('a', { isComposing: true })]).toEqual([false, false, false, false, false, false])
    await body.comes()
    expect(began()).toEqual({ text: '', enter: false })
  })

  it('end at Enter in a field of one line: the body is told of it, and a key after it is not the field’s', async () => {
    const body = opened()
    body.mount()
    expect(['a', 'b', 'Enter', 'c', 'Backspace'].map((key) => typeKey(key))).toEqual([true, true, true, true, true])
    await body.comes()
    expect(began()).toEqual({ text: 'ab', enter: true })
  })

  it('count no Enter that follows no letters: it is the press that asked for the dialog, made again', async () => {
    const body = opened()
    body.mount()
    expect(['Enter', ' ', 'Enter', 'a'].map((key) => typeKey(key))).toEqual([true, true, true, true])
    await body.comes()
    expect(began()).toEqual({ text: ' a', enter: false })
  })

  it('begin a line at Enter where the field has several lines', async () => {
    const body = opened({ lines: true })
    body.mount()
    for (const key of ['a', 'Enter', 'b', 'Backspace', 'c']) typeKey(key)
    await body.comes()
    expect(began()).toEqual({ text: 'a\nc', enter: false })
  })

  it('close the dialog at Esc, as the dialog’s own Esc will', () => {
    const body = opened()
    body.mount()
    expect(typeKey('Escape')).toBe(true)
    expect(closed).toHaveBeenCalledTimes(1)
  })

  it('are the body’s own once it has come: none is taken on the way to its field', async () => {
    const body = opened()
    body.mount()
    await body.comes()
    expect([typeKey('a'), typeKey('Enter'), typeKey('Escape')]).toEqual([false, false, false])
    expect(closed).not.toHaveBeenCalled()
  })
})

describe('a dialog’s body that has come before the dialog is asked for', () => {
  it('is drawn within the drawing that asks: nothing stands in for it, and no key is kept', async () => {
    const body = opened()
    body.fetchBody()
    await body.comes()
    body.mount()
    expect(began()).toEqual({ text: '', enter: false })
    expect(typeKey('a')).toBe(false)
  })
})

describe('what was typed for a dialog before it was asked for', () => {
  it('stands first in what the body begins with: the keys typed while the body is fetched follow it, and an Enter after it counts', async () => {
    const body = opened({ begins: 'review' })
    body.mount()
    expect(['e', 'x', 'Backspace', 'r', 'Enter'].map((key) => typeKey(key))).toEqual([true, true, true, true, true])
    await body.comes()
    expect(began()).toEqual({ text: 'reviewer', enter: true })
  })

  it('is what a body that has come already begins with', async () => {
    const body = opened({ begins: 'reviewer' })
    body.fetchBody()
    await body.comes()
    body.mount()
    expect(began()).toEqual({ text: 'reviewer', enter: false })
  })
})
