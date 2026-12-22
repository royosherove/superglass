// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { storeys } from '../../../model/testing/drawing'
import { useDoc } from '../../../store/docStore'
import { InsidePlate } from '../insidePlate'
import { ReaderBar } from '../readerBar'
import { takeBack, useWayInside } from '../wayInside'
import { boxesThatStand } from './whatStands'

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
})
