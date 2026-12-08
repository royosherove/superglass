// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createDocument } from '../../model/defaults'
import { peekedNow, viewIsOut } from '../../peek/peeked'
import { AWAY_MS, REST_MS, SLIP_MS } from '../../peek/rule'
import { bridge } from '../../scene/bridge'
import type { CameraApi } from '../../scene/bridge'
import { pointedOut } from '../../scene/hereMarker/pointOut'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { frameWithSurroundings } from '../find/surroundings'
import { shapeOnScreen } from '../whatIs/onStage'
import { USUAL_STAY_MS } from '../whatIs/staysFor'
import { cameraRests } from './hop'
import { OUT_OF_VIEW, saidNow, tilesDrawn, watchMap } from './peek'
import { theLine } from './testing/line'

vi.mock('../find/surroundings', () => ({ frameWithSurroundings: vi.fn(() => 'framed') }))
vi.mock('./hop', () => ({ cameraRests: vi.fn(() => true) }))
vi.mock('../whatIs/onStage', () => ({ stageOnScreen: () => ({ left: 0, top: 0, width: 1000, height: 600 }), shapeOnScreen: vi.fn() }))
vi.mock('../../scene/stage/freeNow', () => ({ freeBeside: () => ({ x: 0, y: 0, width: 600, height: 600 }) }))

/** A card with a map in it, as the page draws them: the tiles of "New ticket" and "Pull request" round "Coding agent", a neighbour that is not shown, the way back, and the card's plate. */
function cardOnPage() {
  const card = document.createElement('div')
  card.innerHTML = `<div class="neighbours">
    <button data-shape="ticket"></button><button data-shape="pr"></button><button data-shape="reviewer" data-not-shown></button>
    <button class="neighbours__back"></button><span class="middle"></span></div><p class="plate"></p>`
  document.body.append(card)
  const map = card.querySelector<HTMLElement>('.neighbours')!
  const part = (which: string): HTMLElement => card.querySelector<HTMLElement>(which)!
  return { card, map, tile: (shape: string) => part(`[data-shape="${shape}"]`), back: part('.neighbours__back'), middle: part('.middle'), plate: part('.plate') }
}

/** The camera's three words, as the rig answers them: the view is kept unless `refuses`, and home lands when `lands` is called. */
function cameraOnStage() {
  const state = { refuses: false, taken: null as (() => void) | null, lands: (): void => {} }
  const camera = {
    keepView: vi.fn((taken: () => void) => {
      if (state.refuses) return false
      state.taken = taken
      return true
    }),
    giveViewBack: vi.fn((opts?: { animate?: boolean }) => (opts?.animate === false ? Promise.resolve() : new Promise<void>((landed) => (state.lands = landed)))),
    forgetKeptView: vi.fn(),
  }
  bridge.camera = camera as unknown as CameraApi
  return { camera, state }
}

/** Where a neighbour stands on the screen (the stage is 1000 by 600): out of the window, and whole in it to the right of the room beside the card. */
const OUT_OF_WINDOW = { left: 2000, top: 0, width: 40, height: 40 }
const IN_THE_WINDOW = { left: 700, top: 100, width: 40, height: 40 }

let page: ReturnType<typeof cardOnPage>
let stage: ReturnType<typeof cameraOnStage>
let unwatch: () => void

const move = (on: HTMLElement, x: number, y = 0): void => void on.dispatchEvent(new MouseEvent('pointermove', { bubbles: true, clientX: x, clientY: y }))
/** The hand comes to the card and goes onto a tile, far enough to be followed. */
const onto = (shape: string, x = 20): void => {
  move(page.middle, 0)
  move(page.tile(shape), x)
}
const wait = (ms: number): void => void vi.advanceTimersByTime(ms)
/** The hand rests on a tile until the view has gone there. */
const restOn = (shape: string, x = 20): void => {
  onto(shape, x)
  wait(REST_MS)
}
const goneTo = (): unknown[] => vi.mocked(frameWithSurroundings).mock.calls.map(([shape]) => shape)

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance', 'requestAnimationFrame', 'cancelAnimationFrame'] })
  useDoc.setState({ doc: theLine() })
  vi.mocked(shapeOnScreen).mockReturnValue(OUT_OF_WINDOW)
  page = cardOnPage()
  stage = cameraOnStage()
  unwatch = watchMap(page.map, 'agent')
})

afterEach(async () => {
  unwatch()
  stage.state.lands()
  await Promise.resolve()
  page.card.remove()
  bridge.camera = null
  useDoc.setState({ doc: createDocument() })
  useUI.setState({ presenting: false })
  vi.mocked(frameWithSurroundings).mockClear()
  vi.mocked(cameraRests).mockReturnValue(true)
  vi.useRealTimers()
})

describe('the mark', () => {
  it('says the neighbour and the connector that joins it to the card’s shape at the first move onto its tile, and asks nothing of the camera', () => {
    onto('pr')

    expect(peekedNow()).toEqual({ shape: 'pr', connectors: ['ship'] })
    expect(stage.camera.keepView).not.toHaveBeenCalled()
  })

  it('is on the next tile’s neighbour at once, and gone at once off the map', () => {
    onto('pr')
    move(page.tile('ticket'), 20, 30)
    expect(peekedNow()).toEqual({ shape: 'ticket', connectors: ['start'] })
    move(page.plate, 20, 90)

    expect(peekedNow()).toBeNull()
  })

  it('never stands on a neighbour that is not on the stage, nor at the way back', () => {
    onto('reviewer')
    move(page.back, 30, 10)
    wait(REST_MS * 2)

    expect(peekedNow()).toBeNull()
    expect(stage.camera.keepView).not.toHaveBeenCalled()
  })

  it('points the marker on what is selected at the neighbour that is marked, and at none once nothing is marked (scene/hereMarker)', () => {
    expect(pointedOut()).toBeNull()
    onto('pr')
    expect(pointedOut()).toBe('pr')
    move(page.tile('ticket'), 20, 30)
    expect(pointedOut()).toBe('ticket')
    move(page.plate, 20, 90)

    expect(pointedOut()).toBeNull()
  })
})

describe('the view that goes and comes home', () => {
  it('keeps the view and frames the neighbour beside the card once the hand has rested', () => {
    onto('pr')
    wait(REST_MS - 1)
    expect(goneTo()).toEqual([])
    wait(1)

    expect(stage.camera.keepView).toHaveBeenCalledTimes(1)
    expect(vi.mocked(frameWithSurroundings).mock.calls).toEqual([['pr', { x: 0, y: 0, width: 600, height: 600 }]])
    expect(viewIsOut()).toBe(true)
  })

  it('waits for the camera’s own move to land before it goes, asking again at every frame', () => {
    vi.mocked(cameraRests).mockReturnValue(false)
    restOn('pr')
    vi.advanceTimersToNextFrame()
    expect(goneTo()).toEqual([])
    vi.mocked(cameraRests).mockReturnValue(true)
    vi.advanceTimersToNextFrame()

    expect(goneTo()).toEqual(['pr'])
  })

  it('stays out for a second after the pointer has left the card, and then comes home by itself though the card stays on the page: out until home has landed', async () => {
    restOn('pr')
    page.card.dispatchEvent(new MouseEvent('pointerleave'))
    wait(AWAY_MS - 1)
    expect(stage.camera.giveViewBack).not.toHaveBeenCalled()
    expect(viewIsOut()).toBe(true)
    expect(peekedNow()).not.toBeNull()

    wait(1)
    expect(stage.camera.giveViewBack).toHaveBeenCalledWith()
    expect(viewIsOut()).toBe(true)
    stage.state.lands()
    await Promise.resolve()

    expect(viewIsOut()).toBe(false)
    expect(peekedNow()).toBeNull()
  })

  it('counts the card’s usual second, whatever stay a person chose for the card: one second in both places', () => {
    expect(AWAY_MS).toBe(USUAL_STAY_MS)
  })

  it('stays out for the hand that is back on the tile before that second is over', () => {
    restOn('pr')
    page.card.dispatchEvent(new MouseEvent('pointerleave'))
    wait(AWAY_MS - 1)
    move(page.tile('pr'), 24)
    wait(20 * AWAY_MS)

    expect(stage.camera.giveViewBack).not.toHaveBeenCalled()
    expect(viewIsOut()).toBe(true)
  })

  it('comes home at once when the card leaves the page before that second is over', () => {
    restOn('pr')
    page.card.dispatchEvent(new MouseEvent('pointerleave'))
    unwatch()

    expect(stage.camera.giveViewBack).toHaveBeenCalledWith()
  })

  it('comes home when the card leaves the page', () => {
    restOn('pr')
    unwatch()

    expect(stage.camera.giveViewBack).toHaveBeenCalledWith()
    expect(peekedNow()).toBeNull()
  })

  it('comes home when the tile peeked at is no longer on the page', () => {
    restOn('pr')
    page.tile('pr').remove()
    tilesDrawn(page.map)

    expect(stage.camera.giveViewBack).toHaveBeenCalledWith()
  })

  it('comes home only after the slip’s time off the map, and goes out again at once for a hand back on the tile', () => {
    restOn('pr')
    move(page.plate, 20, 90)
    wait(SLIP_MS - 1)
    expect(stage.camera.giveViewBack).not.toHaveBeenCalled()
    wait(1)
    expect(stage.camera.giveViewBack).toHaveBeenCalledTimes(1)
    vi.mocked(cameraRests).mockReturnValue(false)
    move(page.tile('pr'), 20, 0)

    expect(goneTo()).toEqual(['pr', 'pr'])
    expect(viewIsOut()).toBe(true)
  })

  it('is at home once home has landed, though a rest on another tile was refused meanwhile', async () => {
    restOn('pr')
    // The hand slips off the map, in the card: the view sets out for home.
    move(page.card, 200, 200)
    wait(SLIP_MS)
    useUI.setState({ presenting: true })
    move(page.tile('ticket'), 20, 30)
    wait(REST_MS)
    stage.state.lands()
    await Promise.resolve()

    expect(goneTo()).toEqual(['pr'])
    expect(viewIsOut()).toBe(false)
  })
})

describe('what ends it', () => {
  it('forgets the kept view at a press on a tile after the view has gone: the person stays there', () => {
    restOn('pr')
    page.tile('pr').dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1, clientX: 20 }))

    expect(stage.camera.forgetKeptView).toHaveBeenCalledTimes(1)
    expect(stage.camera.giveViewBack).not.toHaveBeenCalled()
    expect(viewIsOut()).toBe(false)
    expect(peekedNow()).toBeNull()
  })

  it('asks nothing of the camera at a press before the view has gone: the hop is main’s', () => {
    onto('pr')
    page.tile('pr').dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1, clientX: 20 }))
    wait(REST_MS * 2)

    expect(stage.camera.keepView).not.toHaveBeenCalled()
    expect(stage.camera.forgetKeptView).not.toHaveBeenCalled()
  })

  it('is home when the key’s command runs: at once, in the capturing phase', () => {
    const seen: boolean[] = []
    const command = (): void => void seen.push(viewIsOut())
    window.addEventListener('keydown', command)
    restOn('pr')
    window.dispatchEvent(new KeyboardEvent('keydown', { key: '-' }))
    window.removeEventListener('keydown', command)

    expect(stage.camera.giveViewBack).toHaveBeenCalledWith({ animate: false })
    expect(seen).toEqual([false])
  })

  it('is home at the key that follows the key that took the card away, while the view was still on its way', () => {
    restOn('pr')
    unwatch()
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 's' }))

    expect(stage.camera.giveViewBack.mock.calls).toEqual([[], [{ animate: false }]])
  })

  it('hears no key once the card is gone and the view is home', async () => {
    restOn('pr')
    unwatch()
    stage.state.lands()
    await Promise.resolve()
    const heard = vi.spyOn(window, 'removeEventListener')
    unwatch = watchMap(page.map, 'agent')
    unwatch()

    expect(heard.mock.calls.map(([type]) => type)).toEqual(['keydown', 'visibilitychange', 'pagehide'])
    heard.mockRestore()
  })

  it.each(['Tab', 'Shift', 'Control', 'Alt', 'Meta'])('lasts through the key %s', (key) => {
    restOn('pr')
    window.dispatchEvent(new KeyboardEvent('keydown', { key }))

    expect(stage.camera.giveViewBack).not.toHaveBeenCalled()
    expect(viewIsOut()).toBe(true)
  })

  it('is home before the page’s own last chance reads the view, when the page is hidden or left', () => {
    const read: boolean[] = []
    // The page's listener was added when the app started; the driver's is heard before it all the same.
    const lastChance = (): void => void read.push(viewIsOut())
    unwatch()
    window.addEventListener('pagehide', lastChance)
    window.addEventListener('visibilitychange', lastChance)
    unwatch = watchMap(page.map, 'agent')
    restOn('pr')
    window.dispatchEvent(new Event('pagehide'))
    restOn('ticket', 40)
    document.dispatchEvent(new Event('visibilitychange', { bubbles: true }))
    window.removeEventListener('pagehide', lastChance)
    window.removeEventListener('visibilitychange', lastChance)

    expect(read).toEqual([false, false])
    expect(stage.camera.giveViewBack).toHaveBeenCalledWith({ animate: false })
  })

  it('is over, with nothing asked, when the person takes the camera', () => {
    restOn('pr')
    stage.state.taken?.()

    expect(viewIsOut()).toBe(false)
    expect(peekedNow()).toBeNull()
    expect(stage.camera.giveViewBack).not.toHaveBeenCalled()
  })

  it('keeps a press on the card’s plate from the stage while the view is out, and goes home', () => {
    const stageHears = vi.fn()
    page.card.addEventListener('pointerdown', stageHears)
    restOn('pr')
    page.plate.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 0 }))
    page.card.removeEventListener('pointerdown', stageHears)

    expect(stageHears).not.toHaveBeenCalled()
    expect(stage.camera.giveViewBack).toHaveBeenCalledWith()
  })

  it('leaves a press on the plate to the stage while the view is at home', () => {
    const stageHears = vi.fn()
    page.card.addEventListener('pointerdown', stageHears)
    onto('pr')
    page.plate.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 0 }))
    page.card.removeEventListener('pointerdown', stageHears)

    expect(stageHears).toHaveBeenCalledTimes(1)
  })
})

describe('the mark alone, and it is said', () => {
  it('moves nothing while presenting, and says at once that a neighbour out of the window is out of view', () => {
    useUI.setState({ presenting: true })
    restOn('pr')

    expect(peekedNow()?.shape).toBe('pr')
    expect(stage.camera.keepView).not.toHaveBeenCalled()
    expect(saidNow()).toBe(OUT_OF_VIEW)
  })

  it('says nothing of a neighbour that stands whole in the window and clear of the card, outside the room beside it too', () => {
    useUI.setState({ presenting: true })
    vi.mocked(shapeOnScreen).mockReturnValue(IN_THE_WINDOW)
    restOn('pr')

    expect(peekedNow()?.shape).toBe('pr')
    expect(saidNow()).toBeNull()
  })

  it('says that a neighbour in the window but under the card is out of view', () => {
    useUI.setState({ presenting: true })
    vi.mocked(shapeOnScreen).mockReturnValue(IN_THE_WINDOW)
    vi.spyOn(page.card, 'getBoundingClientRect').mockReturnValue({ left: 650, top: 80, width: 300, height: 200 } as DOMRect)
    restOn('pr')

    expect(saidNow()).toBe(OUT_OF_VIEW)
  })

  it('says nothing more once the pointer is off the tile', () => {
    useUI.setState({ presenting: true })
    restOn('pr')
    move(page.plate, 20, 90)

    expect(saidNow()).toBeNull()
  })

  it('gives up where the camera rests and still refuses the view, and says so', () => {
    stage.state.refuses = true
    restOn('pr')
    for (let n = 0; n < 10; n++) vi.advanceTimersToNextFrame()

    expect(goneTo()).toEqual([])
    expect(viewIsOut()).toBe(false)
    expect(saidNow()).toBe(OUT_OF_VIEW)
  })
})
