// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { installStaysOnPage } from './staysOnPage'

function pressIn(target: Element, init: KeyboardEventInit): KeyboardEvent {
  const event = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init })
  target.dispatchEvent(event)
  return event
}
const cancelled = (target: Element, init: KeyboardEventInit) => pressIn(target, init).defaultPrevented

describe('Alt with the left or right arrow in a text field, off a Mac', () => {
  let uninstall = () => {}
  let field: HTMLTextAreaElement

  beforeEach(() => {
    uninstall = installStaysOnPage(window)
    field = document.createElement('textarea')
    document.body.append(field)
  })
  afterEach(() => {
    uninstall()
    field.remove()
  })

  it('is cancelled, so the browser does not go back or forward a page', () => {
    expect([cancelled(field, { key: 'ArrowLeft', altKey: true }), cancelled(field, { key: 'ArrowRight', altKey: true })]).toEqual([true, true])
  })

  it('is left alone with Shift, Ctrl or the Windows key held, and so is any other key with Alt', () => {
    const left = { key: 'ArrowLeft', altKey: true }
    const others = [{ ...left, shiftKey: true }, { ...left, ctrlKey: true }, { ...left, metaKey: true }, { key: 'ArrowUp', altKey: true }, { key: 'ArrowLeft' }]
    expect(others.map((init) => cancelled(field, init))).toEqual([false, false, false, false, false])
  })

  it('is left alone outside a text field, where the key is a command’s', () => {
    expect(cancelled(document.body, { key: 'ArrowLeft', altKey: true })).toBe(false)
  })

  it('is heard although the field stops the key’s travel', () => {
    field.addEventListener('keydown', (e) => e.stopPropagation())
    expect(cancelled(field, { key: 'ArrowLeft', altKey: true })).toBe(true)
  })

  it('is no longer cancelled once the guard is taken away', () => {
    uninstall()
    expect(cancelled(field, { key: 'ArrowLeft', altKey: true })).toBe(false)
  })
})

describe('Option with the left or right arrow in a text field on a Mac', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.resetModules()
  })

  it('is never cancelled: it moves the caret by a word', async () => {
    vi.stubGlobal('navigator', { platform: 'MacIntel', userAgent: '' })
    vi.resetModules()
    const { installStaysOnPage: install } = await import('./staysOnPage')
    const uninstall = install(window)
    const field = document.createElement('textarea')
    document.body.append(field)
    const answers = [cancelled(field, { key: 'ArrowLeft', altKey: true }), cancelled(field, { key: 'ArrowRight', altKey: true })]
    uninstall()
    field.remove()
    expect(answers).toEqual([false, false])
  })
})
