// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { PaperPlate } from './PaperPlate'
import { STAGE_PARTS } from './stageParts'

/**
 * The plate on a page: it finds the parts of the screen by their marks (./stageParts.ts), stands where
 * ./platePlace.ts says for their boxes, and follows the page when a part comes, moves or goes. The page here
 * has no layout of its own: each part is an element with its mark and a box given by hand.
 */

type Edges = [left: number, top: number, right: number, bottom: number]

/** An element that carries the mark `selector` finds (a class or a test id) and answers `edges` as its box. */
function part(selector: string, edges: Edges): HTMLElement {
  const el = document.createElement('div')
  const testId = /^\[data-testid="(.+)"\]$/.exec(selector)
  if (testId) el.setAttribute('data-testid', testId[1])
  else el.className = selector.slice(1)
  place(el, edges)
  document.body.append(el)
  return el
}

function place(el: HTMLElement, [left, top, right, bottom]: Edges): void {
  el.getBoundingClientRect = () => new DOMRect(left, top, right - left, bottom - top)
}

const plate = (): HTMLElement | null => document.querySelector('[data-icons-repaint]')
const placeOfPlate = (): string | null => {
  const style = plate()?.style
  return style ? `${style.top} ${style.left} ${style.maxWidth}` : null
}
/** The page changed: the plate measures it again in the next frame. */
const pageChanged = async (): Promise<void> => {
  await act(async () => {
    document.body.append(document.createElement('i'))
    await new Promise((resolve) => setTimeout(resolve, 50))
  })
}

let root: Root
beforeAll(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  vi.stubGlobal('ResizeObserver', class { observe(): void {} disconnect(): void {} })
})
beforeEach(() => {
  document.body.replaceChildren()
  part(STAGE_PARTS.stage, [52, 80, 900, 674])
})
afterEach(() => act(() => root.unmount()))

function show(): void {
  const host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() => root.render(<PaperPlate set="x-plate-test" shapes={3} onNotNow={() => {}} onRepaint={() => {}} />))
}

describe('the plate on the page', () => {
  it('stands beside the view\'s card and ends before the side panel that floats over the stage', () => {
    part(STAGE_PARTS.card, [64, 92, 404, 540])
    part(STAGE_PARTS.side, [604, 80, 900, 674])
    show()
    expect(placeOfPlate()).toBe('92px 416px 176px')
  })

  it('is not drawn while the panel leaves no room beside the card, and is back when the panel is put away', async () => {
    part(STAGE_PARTS.card, [64, 92, 404, 540])
    const side = part(STAGE_PARTS.side, [404, 80, 700, 674])
    show()
    expect(plate()).toBeNull()

    place(side, [0, 0, 0, 0])
    await pageChanged()
    expect(placeOfPlate()).toBe('92px 416px 472px')
  })

  it('steps under the breadcrumb and under core\'s corner as they come', async () => {
    show()
    expect(placeOfPlate()).toBe('92px 64px 560px')

    part(STAGE_PARTS.crumbs, [64, 92, 300, 126])
    part(STAGE_PARTS.corner, [300, 92, 888, 180])
    await pageChanged()
    expect(placeOfPlate()).toBe('192px 64px 560px')
  })
})
