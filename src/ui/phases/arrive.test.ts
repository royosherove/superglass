// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { bringIntoView, followPhase } from './arrive'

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

describe('what another phase brings onto the stage is brought into view as it is drawn in', () => {
  it('with the window at its first place: the camera’s least move for shapes that are being drawn in, into the free part under the window', () => {
    windowOnPage(200, false)
    followPhase(SHAPES)
    expect(fit).toHaveBeenCalledExactlyOnceWith(SHAPES, { least: true, arriving: true, into: { x: 0, y: 132, width: 932, height: 242 } })
  })

  it('with the window moved or put away: the same least move of the camera into the free part whole, and never the pan that Basic makes for a new shape', () => {
    windowOnPage(470, true)
    followPhase(SHAPES)
    document.body.replaceChildren()
    followPhase(SHAPES)
    expect(fit.mock.calls).toEqual([[SHAPES, { least: true, arriving: true, into: undefined }], [SHAPES, { least: true, arriving: true, into: undefined }]])
    expect(revealNodes).not.toHaveBeenCalled()
  })
})

