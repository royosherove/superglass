// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { installClipboard } from '../../commands/clipboard'
import { doc, resetApp, select } from '../../commands/defs/testkit'
import { PNG } from '../../model/testing/pictures'
import { closeLarge, showLarge } from './shownLarge'
import { ExplainViewer } from './Viewer'

/*
 * With a picture shown large, what the browser hears of a key by itself (a copy, a cut, a paste) is not the
 * drawing's behind the viewer: the viewer is a dialog and says that it stands, as every dialog does
 * (`dialogStands` of ../kit/focus.ts). The keys the app hears itself are the dialog's by the kit's own rule;
 * all of them were pressed in the running app.
 */

/** A clipboard event as the browser sends one for Ctrl+C, Ctrl+X and Ctrl+V, with the part of its data the app reads. */
function fire(type: 'copy' | 'cut' | 'paste', text = ''): { event: Event; written: Map<string, string> } {
  const written = new Map<string, string>([['text/plain', text]])
  const event = new Event(type, { bubbles: true, cancelable: true })
  const data = { files: [], items: [], setData: (kind: string, value: string) => written.set(kind, value), getData: (kind: string) => written.get(kind) ?? '' }
  Object.defineProperty(event, 'clipboardData', { value: data })
  ;(document.activeElement ?? document.body).dispatchEvent(event)
  return { event, written }
}

const shapes = (): string[] => Object.keys(doc().nodes)

let root: Root
let host: HTMLElement
let uninstall = (): void => {}
beforeAll(() => {
  uninstall = installClipboard()
})
afterAll(() => uninstall())

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  resetApp()
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() => root.render(<ExplainViewer />))
  select(['a'])
})

afterEach(() => {
  act(() => closeLarge())
  act(() => root.unmount())
  host.remove()
})

describe('the clipboard’s keys while a picture is shown large', () => {
  it('a cut takes nothing out of the drawing behind the viewer, and is the drawing’s again once the viewer is closed', () => {
    const before = shapes()
    act(() => showLarge([{ src: PNG, alt: 'The gate' }]))
    const { event } = fire('cut')
    expect(event.defaultPrevented).toBe(false)
    expect(shapes()).toEqual(before)
    act(() => closeLarge())
    expect(fire('cut').event.defaultPrevented).toBe(true)
    expect(shapes()).toEqual(before.filter((id) => id !== 'a'))
  })

  it('a copy and a paste put nothing of the drawing on the clipboard and nothing into the drawing', () => {
    const copied = fire('copy').written.get('text/plain') ?? ''
    expect(copied).not.toBe('')
    const before = shapes()
    act(() => showLarge([{ src: PNG, alt: 'The gate' }]))
    expect(fire('copy').written.get('text/plain')).toBe('')
    expect(fire('paste', copied).event.defaultPrevented).toBe(false)
    expect(shapes()).toEqual(before)
    act(() => closeLarge())
    expect(fire('paste', copied).event.defaultPrevented).toBe(true)
    expect(shapes()).toHaveLength(before.length + 1)
  })
})
