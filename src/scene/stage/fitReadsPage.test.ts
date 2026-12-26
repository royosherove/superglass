// @vitest-environment jsdom
import type { RootStore } from '@react-three/fiber'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { bridge } from '../bridge'
import { stageBars } from '../factory/stageText'
import { framingIsAutomatic } from './Rig'
import { looks, mount, stageForEachCase, text } from './testing/keptViewStage'

/**
 * A fit that is asked for frames clear of the bars and cards as the page has them at that moment, on a real rig
 * over a page with the open view's card and the playback bar: the reading of the page that is kept for a quarter
 * second is not its measure. The boxes are those of an interface that comes back after it was hidden: laid out
 * narrower for a moment, with the stepping card in the corner at the foot, then at their places.
 */

const STAGE = { width: 1280, height: 720 }
const VIEW_CARD = { x: 12, y: 12, width: 360, height: 115 }
const BAR = { x: 310, y: 670, width: 661, height: 38 }
const BAR_COMES = { x: 177, y: 670, width: 661, height: 38 }
const CARD_COMES = { x: 12, y: 578, width: 560, height: 142 }
const CARD_STANDS = { x: 380, y: 612, width: 883, height: 108 }

type Box = typeof BAR

/** A bar or a card of the interface on the page, at a box that the case moves. */
function onPage(box: Box): (to: Box) => void {
  const overlay = document.querySelector('.app__overlay') ?? document.body.appendChild(Object.assign(document.createElement('div'), { className: 'app__overlay' }))
  const element = overlay.appendChild(document.createElement('div'))
  element.setAttribute('data-stage-bar', '')
  let at = box
  element.getBoundingClientRect = () => new DOMRect(at.x, at.y, at.width, at.height)
  return (to) => {
    at = to
  }
}

/** The page's clock, which stands until the case moves it. */
function clock(): (ms: number) => void {
  let now = 10_000
  vi.spyOn(performance, 'now').mockImplementation(() => now)
  return (ms) => {
    now += ms
  }
}

stageForEachCase()

afterEach(() => {
  document.querySelector('.app__overlay')?.remove()
  bridge.store = null
  vi.restoreAllMocks()
  // What was read of the page is forgotten.
  stageBars(true)
})

describe('a fit that is asked for, on a page whose cards have just moved', () => {
  it('frames clear of a card that came to its place after the page was last read: the next look of the stage finds nothing to follow', () => {
    const passes = clock()
    const made = mount('3d')
    const canvas = document.querySelector('canvas')
    bridge.store = { getState: () => ({ gl: { domElement: canvas }, size: STAGE, invalidate: () => {} }) } as unknown as RootStore
    onPage(VIEW_CARD)
    const bar = onPage(BAR)
    passes(1000)
    made.cam.fit('all', { animate: false })
    made.frames()
    const before = made.cam.getPose()

    // The interface comes back: it is read while it is laid out, and stands at its places before a quarter second is over.
    bar(BAR_COMES)
    const card = onPage(CARD_COMES)
    passes(1000)
    stageBars()
    bar(BAR)
    card(CARD_STANDS)
    passes(100)
    made.cam.fit('all', { animate: false })
    made.frames()
    const fitted = made.cam.getPose()
    expect(text(fitted)).not.toBe(text(before))
    expect(framingIsAutomatic()).toBe(true)

    passes(1000)
    looks(made)
    expect(text(made.cam.getPose())).toBe(text(fitted))
  })
})
