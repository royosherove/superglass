// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { bringIntoView } from './arrive'

const { revealNodes, fit } = vi.hoisted(() => ({ revealNodes: vi.fn(), fit: vi.fn() }))
vi.mock('../../commands/context', () => ({ revealNodes }))
// A stage of 932 x 414 whose top left corner is at 52, 80 on the page; its foot's 40 px are the camera's row.
vi.mock('../../scene/bridge', () => ({ bridge: { camera: { fit } }, stageOnPage: () => ({ width: 932, height: 414, toPage: (x: number, y: number) => ({ x: x + 52, y: y + 80 }) }) }))
vi.mock('../../scene/stage/freeNow', () => ({ freeNow: () => ({ x: 0, y: 0, width: 932, height: 374 }) }))

const SHAPES = ['a', 'b', 'c']

/** The phases' window on the page, its foot at `bottom` (the page's px); moved by a person or at its first place. */
function windowOnPage(bottom: number, moved: boolean): void {
  const bar = document.body.appendChild(document.createElement('div'))
  bar.className = 'ph-bar'
  bar.toggleAttribute('data-moved', moved)
  bar.getBoundingClientRect = () => ({ bottom }) as DOMRect
}

afterEach(() => {
  document.body.replaceChildren()
  vi.clearAllMocks()
})

describe('shapes that arrive are brought into view where the window does not cover them', () => {
  it('at its first place the window ends a strip at the stage’s top: the least move is into the free part under it, 12 px lower', () => {
    windowOnPage(200, false)
    bringIntoView(SHAPES)
    expect(fit).toHaveBeenCalledExactlyOnceWith(SHAPES, { least: true, into: { x: 0, y: 132, width: 932, height: 242 } })
    expect(revealNodes).not.toHaveBeenCalled()
  })

  it('moved to the lower right, the window is no strip: three shapes that arrive above are brought into the free part whole, by the app’s own least move', () => {
    windowOnPage(470, true)
    bringIntoView(SHAPES)
    expect(revealNodes).toHaveBeenCalledExactlyOnceWith(SHAPES)
    expect(fit).not.toHaveBeenCalled()
  })

  it('put away, the same: the app’s own least move', () => {
    bringIntoView(SHAPES)
    expect(revealNodes).toHaveBeenCalledExactlyOnceWith(SHAPES)
    expect(fit).not.toHaveBeenCalled()
  })
})
