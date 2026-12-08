// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { stageFrame } from './windowFrame'

const { free } = vi.hoisted(() => ({ free: { part: null as { x: number; y: number; width: number; height: number } | null } }))
// A stage of 932 x 414 whose top left corner is at 52, 80 on the page.
vi.mock('../../scene/bridge', () => ({ stageOnPage: () => ({ width: 932, height: 414, toPage: (x: number, y: number) => ({ x: x + 52, y: y + 80 }) }) }))
vi.mock('../../scene/stage/freeNow', () => ({ freeNow: () => free.part }))

/** A bar of the camera's row or of the zoom's buttons on the page, its top `top` px under the stage's; `tall` 0: not in sight. */
function viewBar(top: number, tall = 38): void {
  const bar = document.body.appendChild(document.createElement('div'))
  bar.className = 'chrome-viewbar__bar'
  bar.getBoundingClientRect = () => ({ top: top + 80, height: tall }) as DOMRect
}

afterEach(() => {
  document.body.replaceChildren()
  free.part = null
})

describe('where the phases’ window may stand', () => {
  it('counts from the stage’s corner on the page, and is the whole stage, 8 px in, where nothing floats along an edge', () => {
    expect(stageFrame()).toEqual({ corner: { x: 52, y: 80 }, box: { x: 8, y: 8, width: 916, height: 398 } })
  })

  it('is the free part, 8 px in, where bars stand along the stage’s edges', () => {
    free.part = { x: 0, y: 0, width: 932, height: 364 }
    viewBar(364)
    expect(stageFrame()?.box).toEqual({ x: 8, y: 8, width: 916, height: 348 })
  })

  it('ends over the camera’s row where that stands on the zoom’s buttons, inside the free part (3D); a bar that is not in sight ends nothing', () => {
    free.part = { x: 0, y: 0, width: 932, height: 364 }
    viewBar(364)
    viewBar(320)
    viewBar(100, 0)
    expect(stageFrame()?.box).toEqual({ x: 8, y: 8, width: 916, height: 304 })
  })
})
