// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { FileNames } from './FileNames'

/* The names of the files at the foot of Export, as the page's markup. What a window paints of them is seen in the app. */

let host: HTMLDivElement
let root: Root

/** Draws the names on a line that is as wide as `room` and whose text, whole, needs `needs`. */
function drawn(names: string[], needs: number, room: number): HTMLElement {
  vi.spyOn(HTMLElement.prototype, 'scrollWidth', 'get').mockReturnValue(needs)
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(room)
  act(() => root.render(<FileNames key={names.join()} names={names} />))
  const line = host.querySelector<HTMLElement>('.xd__file-name')
  if (!line) throw new Error('no line of names')
  return line
}

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  vi.restoreAllMocks()
})

describe('the names of the files at the foot of Export', () => {
  it('draws names that have room whole, with a comma and a blank between them', () => {
    const line = drawn(['Order flow.png', 'Order flow.svg'], 200, 300)
    expect(line.childElementCount).toBe(0)
    expect(line.textContent).toBe('Order flow.png, Order flow.svg')
  })

  it('draws each of several names that have no room as its beginning and its ending, and the text of the line stays the whole names', () => {
    const line = drawn(['Order flow.pptx', 'Order flow.mp4'], 400, 300)
    expect([...line.querySelectorAll('.xd__file-stem')].map((part) => part.textContent)).toEqual(['Order flow', 'Order flow'])
    expect([...line.querySelectorAll('[data-ending]')].map((part) => part.textContent)).toEqual(['.pptx', '.mp4'])
    expect(line.textContent).toBe('Order flow.pptx, Order flow.mp4')
  })

  it('cuts a name that ends in several dots at its last one', () => {
    const line = drawn(['v1.2 plan.png', 'v1.2 plan.svg'], 400, 300)
    expect([...line.querySelectorAll('.xd__file-stem')].map((part) => part.textContent)).toEqual(['v1.2 plan', 'v1.2 plan'])
  })

  it('draws one name whole, however long it is', () => {
    const line = drawn(['Order flow.png'], 400, 300)
    expect(line.childElementCount).toBe(0)
    expect(line.textContent).toBe('Order flow.png')
  })
})
