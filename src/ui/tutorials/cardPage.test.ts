// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NO_TUTORIAL, useTutorial } from '../../tutorials/store'
import type { Place, Tutorial } from '../../tutorials/types'
import { bridge } from '../../scene/bridge'
import { standInStage } from '../../scene/overlay/testing/fakeStage'
import { besideCard, buttonOf, floatsOn, heightsOf, ringOn, ringStands, stageBetweenSizes } from './cardPage'
import { shapesInWindow } from './places'

// Whether the camera draws for the stage's size is its rig's to answer (src/scene/stage/Rig.ts): given here.
const rig = vi.hoisted(() => ({ betweenSizes: false }))
vi.mock('../../scene/stage/Rig', async (original) => ({ ...(await original<typeof import('../../scene/stage/Rig')>()), stageBetweenSizes: () => rig.betweenSizes }))
// The drawing is given here: a page without layout has no camera to ask where a shape is.
vi.mock('./places', async (original) => ({ ...(await original<typeof import('./places')>()), shapesInWindow: vi.fn(() => ({ all: [], inHand: [] })) }))

/*
 * What the card's placing asks of the page, on a page without layout: every box is given here (`data-box`, in the
 * window's own pixels), and what is read is held in the stage's own.
 */

const STAGE = { left: 52, top: 80, width: 932, height: 614 }
const GIVES_WAY = '[data-testid="legend"]'
const rectOf = (box: { left: number; top: number; width: number; height: number }): DOMRect => ({ ...box, x: box.left, y: box.top, right: box.left + box.width, bottom: box.top + box.height, toJSON: () => ({}) })
const stageRect = rectOf(STAGE)

let overlay: HTMLElement
let card: HTMLElement
/** An element with a box of the window, laid into the overlay or the page. */
function laid(into: Element, html: string, box?: { left: number; top: number; width: number; height: number }): HTMLElement {
  into.insertAdjacentHTML('beforeend', html)
  const el = into.lastElementChild as HTMLElement
  if (box) el.dataset.box = JSON.stringify(box)
  return el
}

beforeEach(() => {
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    const given = this.getAttribute('data-box')
    // A card without a box of its own is as tall as its width says: 100 px at 520, 180 px narrower.
    if (!given && this.hasAttribute('data-card')) return rectOf({ left: 0, top: 0, width: 0, height: (this as HTMLElement).style.width === '520px' ? 100 : 180 })
    return rectOf(given ? JSON.parse(given) : { left: 0, top: 0, width: 0, height: 0 })
  })
  overlay = laid(document.body, '<div data-stage=""></div>', STAGE)
  card = laid(overlay, '<div data-card="" data-stage-bar=""><div role="toolbar"></div><button data-tutorial-button="doIt"><span>Do it for me</span></button></div>')
})

afterEach(() => {
  document.body.replaceChildren()
  vi.restoreAllMocks()
})

describe('what floats on the stage beside the card', () => {
  it('is every bar and card of the overlay, in the stage’s own pixels: not the card, nothing inside it, nothing that gives way to it, and not the card’s own row', () => {
    laid(overlay, '<div role="toolbar"></div>', { left: 714, top: 644, width: 258, height: 38 })
    laid(overlay, '<div data-stage-bar="" data-testid="legend"></div>', { left: 64, top: 602, width: 110, height: 34 })
    laid(overlay, '<div data-stage-bar="" data-tutorial-row=""></div>', { left: 258, top: 92, width: 520, height: 100 })

    expect(floatsOn(overlay, card, GIVES_WAY, stageRect).floats).toEqual([{ left: 662, top: 564, right: 920, bottom: 602 }])
  })

  it('says which of them is the open view’s card', () => {
    laid(overlay, '<div role="toolbar"></div>', { left: 714, top: 644, width: 258, height: 38 })
    laid(overlay, '<div data-stage-bar="" data-testid="stage-card"></div>', { left: 64, top: 92, width: 340, height: 246 })

    expect(floatsOn(overlay, card, GIVES_WAY, stageRect).viewCards).toEqual([{ left: 12, top: 12, right: 352, bottom: 258 }])
  })
})

describe('what narrows the place of a card that goes by the ring', () => {
  it('is what gives way on the card’s row, and what lies over the stage: an open menu that hangs over it, not one beside it', () => {
    laid(overlay, '<div data-stage-bar="" data-testid="legend"></div>', { left: 64, top: 602, width: 110, height: 34 })
    laid(document.body, '<div role="menu"></div>', { left: 81, top: 40, width: 218, height: 538 })
    laid(document.body, '<div role="menu"></div>', { left: 0, top: 0, width: 40, height: 40 })
    const { yields, over } = besideCard(overlay, card, GIVES_WAY, stageRect)

    expect(yields).toEqual([{ left: 12, top: 522, right: 122, bottom: 556 }])
    expect(over).toEqual([{ left: 29, top: -40, right: 247, bottom: 498 }])
  })

  it('says whether the card shows a film', () => {
    expect(besideCard(overlay, card, GIVES_WAY, stageRect).filmed).toBe(false)
    laid(card, '<div data-tutorial-clip=""></div>')

    expect(besideCard(overlay, card, GIVES_WAY, stageRect).filmed).toBe(true)
  })
})

describe('the shapes the task is about', () => {
  const ORDER = { left: 103, top: 392, right: 307, bottom: 497 }
  const SHIP = { left: 725, top: 392, right: 935, bottom: 497 }
  const onStage = { ship: { left: 673, top: 312, right: 883, bottom: 417 } }
  const taskPointsAt = (point: Place): void => useTutorial.setState({ tutorial: { tasks: [{ point }] } as Tutorial, task: 0 })

  beforeEach(() => vi.mocked(shapesInWindow).mockReturnValue({ all: [ORDER, SHIP], inHand: [SHIP] }))
  afterEach(() => useTutorial.setState(NO_TUTORIAL))

  it('are the shapes in hand', () => {
    taskPointsAt({ command: 'view.zoomIn' })

    expect(besideCard(overlay, card, GIVES_WAY, stageRect).own).toEqual([onStage.ship])
  })

  it('are also the middle of every shape at a task that plays the story (the work passes through all of them): a third of it each way, less the 4 px the card keeps from a shape, so that a third of a shape may lie under the card', () => {
    taskPointsAt({ command: 'run.toggle' })

    expect(besideCard(overlay, card, GIVES_WAY, stageRect).own).toEqual([onStage.ship, { left: 123, top: 351, right: 183, bottom: 378 }, { left: 747, top: 351, right: 809, bottom: 378 }])
  })
})

describe('the ring on the page', () => {
  it('is the one shown round one thing, in the stage’s own pixels, with its halo’s reach as its sheet says it', () => {
    const ring = laid(document.body, '<div data-tutorial-ring="play" data-shown=""></div>', { left: 447, top: 646, width: 34, height: 34 })
    ring.style.setProperty('--tutorial-ring-halo', '17px')

    expect(ringOn(stageRect, GIVES_WAY)).toEqual({ box: { left: 395, top: 566, right: 429, bottom: 600 }, halo: 17 })
  })

  it('says that it is round a thing that gives way to the card: the legend’s own button stands where the card lets it', () => {
    const legend = laid(overlay, '<div data-stage-bar="" data-testid="legend"></div>', { left: 64, top: 438, width: 256, height: 178 })
    laid(legend, '<button aria-haspopup="menu"></button>', { left: 66, top: 440, width: 134, height: 30 })
    laid(document.body, '<button data-testid="run-chip"></button>', { left: 700, top: 44, width: 120, height: 28 })
    laid(document.body, '<div data-tutorial-ring="lens" data-shown=""></div>', { left: 66, top: 440, width: 134, height: 30 })
    const ringAt = (point: Place): boolean | undefined => {
      useTutorial.setState({ tutorial: { tasks: [{ point }] } as Tutorial, task: 0 })
      return ringOn(stageRect, GIVES_WAY)?.givesWay
    }

    expect([ringAt({ place: 'legend.lens' }), ringAt({ place: 'strip.chip' })]).toEqual([true, undefined])
    useTutorial.setState(NO_TUTORIAL)
  })

  it('is none while it is not shown, and none round a whole part of the window', () => {
    laid(document.body, '<div data-tutorial-ring="play"></div>', { left: 447, top: 646, width: 34, height: 34 })
    laid(document.body, '<div data-tutorial-ring="draw" data-shown="" data-large=""></div>', STAGE)

    expect(ringOn(stageRect, GIVES_WAY)).toBeNull()
  })
})

describe('a stage between two sizes', () => {
  /** The scene on the page, with its canvas. */
  const scene = (): HTMLCanvasElement => {
    const canvas = document.createElement('canvas')
    laid(document.body, '<div></div>', STAGE).append(canvas)
    standInStage({ gl: { domElement: canvas } })
    return canvas
  }
  afterEach(() => {
    bridge.store = null
    rig.betweenSizes = false
  })

  /** The stage's overlay inside the app's shell, as the page nests them. */
  const overlayInShell = (): { shell: HTMLElement; overlay: HTMLElement } => {
    const shell = laid(document.body, '<div class="app"><main><div data-overlay=""></div></main></div>')
    return { shell, overlay: shell.querySelector<HTMLElement>('[data-overlay]')! }
  }
  /** What a browser answers of a thing the sheet is easing: one transition of it, and whatever else animates it. */
  const easing = (el: Element, ...running: object[]): void => {
    el.getAnimations = () => running as Animation[]
  }

  it('is one the page has given another size than the camera draws for, by the rig’s own answer: the interface is back after “Present”, and the scene still has the whole window', () => {
    scene()
    rig.betweenSizes = true

    expect(stageBetweenSizes(overlayInShell().overlay)).toBe(true)
  })

  it('is not one the camera draws for; and there is none with no scene to ask', () => {
    const { overlay } = overlayInShell()
    scene()
    const drawnFor = stageBetweenSizes(overlay)
    bridge.store = null

    expect([drawnFor, stageBetweenSizes(overlay)]).toEqual([false, false])
  })

  it('is one the page is still laying out: with less motion the shell’s grid is eased for two frames, and neither the page nor the camera knows of the size to come', () => {
    const { shell, overlay } = overlayInShell()
    scene()
    const before = stageBetweenSizes(overlay)
    easing(shell, { transitionProperty: 'grid-template-rows' })
    const eased = stageBetweenSizes(overlay)
    easing(shell)

    expect([before, eased, stageBetweenSizes(overlay)]).toEqual([false, true, false])
  })

  it('is one whose canvas is still eased to the size the camera draws for: with less motion a shape is read where the old canvas would show it', () => {
    const { overlay } = overlayInShell()
    const canvas = scene()
    easing(canvas, { transitionProperty: 'width' })
    const eased = stageBetweenSizes(overlay)
    easing(canvas)

    expect([eased, stageBetweenSizes(overlay)]).toEqual([true, false])
  })

  it('is not one for what else moves on the page: a thing beside the stage that is eased, or a thing the stage lies in that only pulses', () => {
    const { shell, overlay } = overlayInShell()
    scene()
    easing(laid(document.body, '<aside></aside>'), { transitionProperty: 'width' })
    easing(shell, { animationName: 'pulse' })

    expect(stageBetweenSizes(overlay)).toBe(false)
  })
})

describe('where a ring stands, as one word', () => {
  it('is the style its own hand lays it by, and changes when the ring moves', () => {
    const ring = laid(document.body, '<div data-tutorial-ring="play" data-shown="" style="left: 447px; top: 646px"></div>')
    const stood = ringStands(ring)
    ring.style.left = '247px'

    expect([stood, ringStands(ring) === stood]).toEqual(['left: 447px; top: 646px', false])
  })

  it('is nothing for a ring that is not shown, wherever it was last laid, and with none on the page', () => {
    const ring = laid(document.body, '<div data-tutorial-ring="play" style="left: 447px; top: 646px"></div>')

    expect([ringStands(ring), ringStands(null)]).toEqual(['', ''])
  })
})

describe('how tall the card is at a width', () => {
  it('lays the card out at that width once, and puts its width back', () => {
    card.style.width = '320px'
    const heightAt = heightsOf(card)
    const measured = vi.mocked(Element.prototype.getBoundingClientRect).mock.calls.length

    expect([heightAt(520), heightAt(240), heightAt(520)]).toEqual([100, 180, 100])
    expect(vi.mocked(Element.prototype.getBoundingClientRect).mock.calls.length - measured).toBe(2)
    expect(card.style.width).toBe('320px')
  })
})

describe('the button of the card at a place', () => {
  it('is named by its mark, also from what is inside it; anything else of the page is none', () => {
    const inside = card.querySelector('span')
    const elsewhere = laid(document.body, '<button data-tutorial-button="doIt"></button>')

    expect([buttonOf(card, inside), buttonOf(card, card.querySelector('[role="toolbar"]')), buttonOf(card, elsewhere), buttonOf(card, null)]).toEqual(['doIt', null, null, null])
  })
})
