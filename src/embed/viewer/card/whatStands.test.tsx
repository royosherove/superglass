// @vitest-environment jsdom
import { act } from 'react'
import type { ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { installScreenStandIn } from '../../../commands/screenStandIn'
import { storeys } from '../../../model/testing/drawing'
import { useDoc } from '../../../store/docStore'
import { InsidePlate } from '../insidePlate'
import { ReaderBar } from '../readerBar'
import { takeBack, useWayInside } from '../wayInside'
import { boxesThatCome, boxesThatStand, boxesThatStay } from './whatStands'

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })

let root: Root
afterEach(() => {
  act(() => root.unmount())
  document.body.replaceChildren()
  vi.restoreAllMocks()
})

describe('what stands over the stage of an embedded diagram', () => {
  it('is the bar of the reader and, for a reader inside a shape, the plate: each as the box that the page lays it in', () => {
    // A box that says which element it is of: its role is as long as its box is wide.
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      return { left: 0, top: 8, right: (this.getAttribute('role') ?? (this.hasAttribute('data-unopened') ? 'line' : '')).length, bottom: 48 } as DOMRect
    })
    useDoc.getState().setDocument(storeys())
    root = createRoot(document.body.appendChild(document.createElement('div')))
    act(() =>
      root.render(
        <>
          <ReaderBar />
          <InsidePlate />
        </>,
      ),
    )
    expect(boxesThatStand(document).map((box) => box.right)).toEqual(['toolbar'.length])
    act(() => useDoc.getState().setDocument(storeys(true)))
    expect(boxesThatStand(document).map((box) => box.right)).toEqual(['toolbar'.length, 'group'.length])
  })

  it('is also the list that the bar has open on the whole screen, for as long as it is open', () => {
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      return { left: 0, top: 8, right: (this.getAttribute('role') ?? (this.hasAttribute('data-open-list') ? 'list' : '')).length, bottom: 48 } as DOMRect
    })
    const screen = installScreenStandIn()
    useDoc.getState().setDocument(storeys())
    root = createRoot(document.body.appendChild(document.createElement('div')))
    act(() => root.render(<ReaderBar />))
    act(() => screen.change(document.documentElement))
    const word = document.querySelector<HTMLElement>('[data-control="layers"]')
    act(() => word?.click())
    const open = boxesThatStand(document).map((box) => box.right)
    act(() => word?.click())
    expect([open, boxesThatStand(document).map((box) => box.right)]).toEqual([['toolbar'.length, 'list'.length], ['toolbar'.length]])
    act(() => screen.change(null))
  })

  it('is also the line that tells a reader why a press opened nothing, while it is told and no longer', () => {
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      return { left: 0, top: 8, right: (this.getAttribute('role') ?? (this.hasAttribute('data-unopened') ? 'line' : '')).length, bottom: 48 } as DOMRect
    })
    useDoc.getState().setDocument(storeys())
    root = createRoot(document.body.appendChild(document.createElement('div')))
    act(() =>
      root.render(
        <>
          <ReaderBar />
          <InsidePlate />
        </>,
      ),
    )
    act(() => useWayInside.setState({ unopened: { line: 'No diagram opens here' } }))
    expect(boxesThatStand(document).map((box) => box.right)).toEqual(['toolbar'.length, 'line'.length])
    act(() => takeBack())
    expect(boxesThatStand(document).map((box) => box.right)).toEqual(['toolbar'.length])
  })

  it('stays, for the names of a diagram framed close, where it is the plate or the bar of a diagram that plays by itself, and not where it comes and goes', () => {
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      return { left: 0, top: 8, right: (this.getAttribute('role') ?? '').length, bottom: 48 } as DOMRect
    })
    useDoc.getState().setDocument(storeys())
    root = createRoot(document.body.appendChild(document.createElement('div')))
    const stayWith = (bar: ReactNode) => {
      act(() =>
        root.render(
          <>
            {bar}
            <InsidePlate />
          </>,
        ),
      )
      return boxesThatStay(document).map((box) => box.right)
    }
    const outside = stayWith(<ReaderBar key="comes" />)
    act(() => document.documentElement.dispatchEvent(Object.assign(new Event('pointermove', { bubbles: true }), { pointerType: 'mouse' })))
    const drawn = [document.querySelector<HTMLElement>('[role="toolbar"]')?.style.opacity, boxesThatStay(document).length]
    const plays = stayWith(<ReaderBar key="stays" stays />)
    act(() => useDoc.getState().setDocument(storeys(true)))
    expect([outside, drawn, plays, stayWith(<ReaderBar key="comes" />)]).toEqual([[], ['1', 0], ['toolbar'.length], ['group'.length]])
  })

  it('comes and goes where it is the bar that follows the pointer, with the same box while it is away; the bar of a diagram that plays by itself does not', () => {
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(() => ({ left: 0, top: 8, right: 200, bottom: 48 }) as DOMRect)
    useDoc.getState().setDocument(storeys(true))
    root = createRoot(document.body.appendChild(document.createElement('div')))
    const comeWith = (bar: ReactNode) => {
      act(() => root.render(bar))
      return boxesThatCome(document)
    }
    const away = comeWith(<ReaderBar key="comes" />)
    act(() => document.documentElement.dispatchEvent(Object.assign(new Event('pointermove', { bubbles: true }), { pointerType: 'mouse' })))
    expect(document.querySelector<HTMLElement>('[role="toolbar"]')?.style.opacity).toBe('1')
    expect([away, boxesThatCome(document), comeWith(<ReaderBar key="stays" stays />)]).toEqual([[{ left: 0, top: 8, right: 200, bottom: 48 }], away, []])
  })
})
