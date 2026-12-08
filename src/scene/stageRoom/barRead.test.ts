// @vitest-environment jsdom
import type { RootStore } from '@react-three/fiber'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { bridge } from '../bridge'
import { selectionBarRead, stageBars } from '../factory/stageText'

/**
 * THE RING IS CUT AT THE NAME. The name of the shape in
 * hand is laid out without the bar over its own selection, and the bar is taken out of the boxes `stageBars`
 * answers. That reading is kept a quarter second: the bar's box must be the box OF THE SAME READING, never the
 * page's of this moment.
 */

let now = 1000
let overlay: HTMLElement

function at(element: Element, x: number, y: number, width: number, height: number): void {
  element.getBoundingClientRect = () => new DOMRect(x, y, width, height)
}

function toolbar(x: number, y: number, width: number, side?: string): HTMLElement {
  const bar = document.createElement('div')
  bar.setAttribute('role', 'toolbar')
  if (side) bar.dataset.side = side
  at(bar, x, y, width, 38)
  overlay.append(bar)
  return bar
}

beforeEach(() => {
  document.body.innerHTML = '<canvas></canvas><div class="app__overlay"></div>'
  overlay = document.querySelector('.app__overlay') as HTMLElement
  const canvas = document.querySelector('canvas') as HTMLCanvasElement
  at(canvas, 52, 80, 932, 414)
  bridge.store = { getState: () => ({ gl: { domElement: canvas }, size: { width: 932, height: 414 }, invalidate: () => {} }) } as unknown as RootStore
  vi.spyOn(performance, 'now').mockImplementation(() => now)
})

afterEach(() => {
  vi.restoreAllMocks()
  bridge.store = null
  stageBars(true)
  document.body.innerHTML = ''
})

describe('the bar over a selection, as the reading of the stage’s bars found it', () => {
  it('is one of the boxes `stageBars` answers: the same box, in pixels of the stage', () => {
    toolbar(64, 444, 600)
    toolbar(200, 180, 583, 'above')
    const bars = stageBars(true)
    expect(selectionBarRead()).toEqual({ x: 148, y: 100, width: 583, height: 38 })
    expect(bars).toContain(selectionBarRead())
    expect(bars.indexOf(selectionBarRead() as (typeof bars)[number])).toBe(1)
  })

  it('is null where the reading held no such bar: nothing selected, or the bar beside the stage', () => {
    toolbar(64, 444, 600)
    stageBars(true)
    expect(selectionBarRead()).toBeNull()
    toolbar(2000, 180, 583, 'above')
    stageBars(true)
    expect(selectionBarRead()).toBeNull()
  })

  it('stays the box of THAT reading while the reading is kept: a bar that has just moved on the page is still found among the boxes', () => {
    const bar = toolbar(200, 180, 583, 'above')
    stageBars(true)
    // The bar hops under its shape; a tenth of a second on the reading is still the old one.
    at(bar, 200, 320, 583, 38)
    now += 100
    const bars = stageBars()
    expect(selectionBarRead()).toEqual({ x: 148, y: 100, width: 583, height: 38 })
    expect(bars).toContain(selectionBarRead())
    // A quarter second on it is read anew, and the bar's box with it.
    now += 200
    expect(stageBars()).toContain(selectionBarRead())
    expect(selectionBarRead()?.y).toBe(240)
  })

  it('is the kept reading’s box where no box moved by half a pixel: the answer of `stageBars` is the same list', () => {
    const bar = toolbar(200, 180, 583, 'above')
    const first = stageBars(true)
    at(bar, 200.3, 180.2, 583, 38)
    expect(stageBars(true)).toBe(first)
    expect(selectionBarRead()).toBe(first[0])
  })
})
