// @vitest-environment jsdom
import { act, StrictMode, useRef } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useUI } from '../../store/uiStore'
import { toCard } from '../../tutorials/cardOnPage'
import { NO_TUTORIAL, useTutorial } from '../../tutorials/store'
import type { Tutorial } from '../../tutorials/types'
import { legendRoom } from '../factory/legendContent'
import { placeWelcome } from '../factory/welcomeOnce'
import type { WelcomePlace } from '../factory/welcomeOnce'
import { IN_WINDOW } from './inWindow'
import { placeCard } from './place'
import { PLACE_OWED, usePlace } from './usePlace'
import type { Placing } from './usePlace'

// Whether the camera draws for the stage's size, and where the drawing's shapes are (as one word: another at every look while the view glides), are given here: a page without layout has no scene to ask.
const scene = vi.hoisted(() => ({ betweenSizes: false, drawing: '', glides: false, looks: 0 }))
vi.mock('./cardPage', async (original) => ({ ...(await original<typeof import('./cardPage')>()), stageBetweenSizes: () => scene.betweenSizes, drawingNow: () => (scene.glides ? `on its way, look ${scene.looks++}` : scene.drawing) }))

/*
 * What the hook does on the page beside asking the pure rules: it keeps the card's row in the stage's overlay
 * (an empty box the stage counts as it counts the card), so that a card that stands beside a ring leaves the
 * stage's fit as it was; and it gives a card that has come onto the page no place until what the card is placed
 * by has come. jsdom lays nothing out, so every box is given here; when the card is first drawn and when it is
 * placed anew is ./placedAnew.test.ts, where it stands ./placeByRing.test.ts, and the glide ./glide.css.test.ts.
 */

/** The stage as it was measured in the app at 1280 x 720, and the card at its full width. */
const STAGE = { left: 52, top: 80, width: 932, height: 614 }
const CARD_TALL = 120
/** “Play” on the bar at the stage’s foot, in the window’s own pixels. */
const PLAY = { left: 447, top: 646, width: 34, height: 34 }

let host: HTMLDivElement
let root: Root
/** The stage as it is now: a list that opens under the drawing makes it lower. */
let stageNow = STAGE

/** A stage with a card on it that writes down where the hook puts it, and wears the tutorial's marks as its own card does (./Card.tsx). */
function Stage({ placing }: { placing?: Placing }) {
  const card = useRef<HTMLDivElement>(null)
  const place = usePlace(card, placing)
  return (
    <div data-stage="">
      <div ref={card} data-card="" data-tutorial-card="practice" data-placed={place ? '' : undefined} data-place={place ? JSON.stringify(place) : undefined}>
        <button data-tutorial-button="doIt">Do it for me</button>
      </div>
    </div>
  )
}

/** Where the hook put the card; null before it has. */
const placed = (): WelcomePlace | null => JSON.parse(host.querySelector('[data-card]')?.getAttribute('data-place') ?? 'null')

const rectOf = (box: { left: number; top: number; width: number; height: number }): DOMRect => ({ ...box, x: box.left, y: box.top, right: box.left + box.width, bottom: box.top + box.height, toJSON: () => ({}) })
const keeper = (): HTMLElement | null => host.querySelector<HTMLElement>('[data-stage] > [data-tutorial-row]')
const heightAt = (): number => CARD_TALL
const row = (): WelcomePlace => placeCard(STAGE, [], heightAt, false)

/** A ring of the tutorial on the page, shown round one thing. */
function ringRound(box: typeof PLAY): HTMLElement {
  const ring = document.createElement('div')
  ring.dataset.tutorialRing = 'play'
  ring.dataset.shown = ''
  ring.dataset.box = JSON.stringify(box)
  document.body.append(ring)
  return ring
}

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    if (this.hasAttribute('data-stage')) return rectOf(stageNow)
    if (this.hasAttribute('data-card')) return rectOf({ left: 0, top: 0, width: 520, height: CARD_TALL })
    const given = this.getAttribute('data-box')
    return rectOf(given ? JSON.parse(given) : { left: 0, top: 0, width: 0, height: 0 })
  })
  stageNow = STAGE
  scene.betweenSizes = false
  scene.drawing = ''
  scene.glides = false
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  vi.unstubAllGlobals()
  vi.useRealTimers()
  useTutorial.setState(NO_TUTORIAL)
  useUI.setState({ viewMode: '2d' })
  host.remove()
  for (const ring of document.querySelectorAll('[data-tutorial-ring]')) ring.remove()
  vi.restoreAllMocks()
})

describe('the row of the tutorial’s card', () => {
  it('is kept in the stage’s overlay: an empty box where placeCard puts the card, which says that it floats there', () => {
    act(() => root.render(<Stage />))

    expect(keeper()?.getAttribute('data-stage-bar')).toBe('')
    expect(keeper()?.getAttribute('aria-hidden')).toBe('true')
    expect([keeper()?.style.left, keeper()?.style.top, keeper()?.style.width, keeper()?.style.height]).toEqual([`${row().left}px`, `${row().top}px`, `${row().width}px`, `${CARD_TALL}px`])
  })

  it('is not in the card’s own way: with nothing ringed the card stands in it', () => {
    act(() => root.render(<Stage />))

    expect(placed()).toEqual(row())
  })

  it('stays where it is while the card stands beside a ring round a button at the stage’s foot', () => {
    ringRound(PLAY)
    act(() => root.render(<Stage />))

    // Right over the button, off its row: the ring's box, less its halo (none in a test's page) and 4 px.
    expect(placed()).toEqual({ left: PLAY.left - STAGE.left + PLAY.width / 2 - 260, top: PLAY.top - STAGE.top - 4 - CARD_TALL, width: 520 })
    expect([keeper()?.style.left, keeper()?.style.top]).toEqual([`${row().left}px`, `${row().top}px`])
  })

  it('goes with the card', () => {
    act(() => root.render(<Stage />))
    act(() => root.render(<></>))

    expect(keeper()).toBeNull()
  })

  it('is not kept for a card that goes by no ring: the offer of a first run stands as it always did', () => {
    const offer: Placing = { place: (stage, others, tall) => placeWelcome(stage, others, tall), givesWay: '.none' }
    ringRound(PLAY)
    act(() => root.render(<Stage placing={offer} />))

    expect(keeper()).toBeNull()
    expect(placed()).toEqual(placeWelcome(STAGE, [], heightAt))
  })
})

/*
 * The page as a browser has it, for what the hook does when something moves: jsdom has no observer of sizes and
 * draws no frame, so both are given here and turned by hand, and the clock with them.
 */
let frames: FrameRequestCallback[] = []
let sizeObservers: Array<() => void> = []
/** The frame the page draws next: whatever asked for it runs. */
const frame = (): void => {
  const due = frames
  frames = []
  for (const run of due) run(performance.now())
}
/** The stage has another size: its observers hear of it, and the next frame is drawn. */
const resized = (): void => {
  for (const tell of sizeObservers) tell()
  frame()
}
/** The ring has moved or shown and come to rest, and the card looks at it. */
async function ringRests(): Promise<void> {
  await act(async () => {
    await Promise.resolve()
    vi.advanceTimersByTime(150)
    frame()
  })
}
function watchedPage(): void {
  frames = []
  sizeObservers = []
  vi.useFakeTimers()
  vi.stubGlobal('requestAnimationFrame', (run: FrameRequestCallback) => frames.push(run))
  vi.stubGlobal('cancelAnimationFrame', () => {
    frames = []
  })
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(tell: () => void) {
        sizeObservers.push(tell)
      }
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    },
  )
}
const card = (): HTMLElement => host.querySelector<HTMLElement>('[data-card]') as HTMLElement
/** The pointer moves to a place of the window: onto something of the page, or (the window itself) onto nothing of it. */
const pointerTo = (over: EventTarget, at: { x: number; y: number }): void => {
  over.dispatchEvent(new MouseEvent('pointermove', { bubbles: true, clientX: at.x, clientY: at.y }))
}
const pointerLeaves = (): void => pointerTo(window, { x: 0, y: 0 })

describe('the card under a pointer that rests on it', () => {
  /** Right over “Play”, at the stage's foot. */
  let overPlay: WelcomePlace
  /** The stage's corner the card stands by in the window; null while it stands on the stage. */
  const inWindow = (): { left: string; top: string } | null => (card().hasAttribute(IN_WINDOW.mark) ? { left: card().style.getPropertyValue(IN_WINDOW.left), top: card().style.getPropertyValue(IN_WINDOW.top) } : null)
  const byTheStagesCorner = { left: `${STAGE.left}px`, top: `${STAGE.top}px` }
  /** A list opens under the drawing: the stage now ends above the card's foot. */
  const listOpens = (): void => {
    stageNow = { ...STAGE, height: overPlay.top + 40 }
    act(resized)
  }

  beforeEach(() => {
    watchedPage()
    ringRound(PLAY)
    act(() => root.render(<Stage />))
    act(frame)
    overPlay = placed() as WelcomePlace
    // On “Do it for me”, in the card's foot.
    pointerTo(card(), { x: STAGE.left + overPlay.left + 300, y: STAGE.top + overPlay.top + CARD_TALL - 20 })
  })
  afterEach(pointerLeaves)

  it('stands in the window from the moment the pointer rests on it, at the place it has on the stage', () => {
    expect([inWindow(), placed()]).toEqual([byTheStagesCorner, overPlay])
  })

  it('does not leave when a list opens under the drawing where it stood: the next press finds the same button', () => {
    listOpens()

    expect([inWindow(), placed()]).toEqual([byTheStagesCorner, overPlay])
  })

  it('goes to its place, whole on the stage, once the pointer has left it', () => {
    listOpens()
    pointerLeaves()
    act(frame)

    expect(inWindow()).toBeNull()
    expect((placed() as WelcomePlace).top + CARD_TALL).toBeLessThanOrEqual(stageNow.height)
  })
})

describe('the card beside a ring round the legend’s own button, which gives way to it', () => {
  /** The legend as the app lays it: 256 wide at the stage's left, its foot 60 px over the stage's; 178 tall, and 135 where its room is less. */
  const AT = { left: 12, bottom: 60 }
  const TALL = { whole: 178, short: 135 }
  const HALO = 17
  let legend: HTMLElement
  let ring: HTMLElement

  /** The legend takes the room a card there leaves it, by its own rule; its button goes with it, and the ring with the button. */
  function legendGivesWayTo(seen: WelcomePlace | null): void {
    const room = legendRoom(STAGE, AT, seen ? [{ left: seen.left, top: seen.top, right: seen.left + seen.width, bottom: seen.top + CARD_TALL }] : [])
    const height = room.height >= TALL.whole ? TALL.whole : TALL.short
    const top = STAGE.top + STAGE.height - room.bottom - height
    const button = { left: STAGE.left + AT.left + 2, top: top + 2, width: 134, height: 30 }
    legend.dataset.box = JSON.stringify({ left: STAGE.left + AT.left, top, width: 256, height })
    legend.firstElementChild?.setAttribute('data-box', JSON.stringify(button))
    ring.dataset.box = JSON.stringify(button)
    ring.style.top = `${button.top}px`
  }
  beforeEach(async () => {
    watchedPage()
    useTutorial.setState({ tutorial: { tasks: [{ point: { place: 'legend.lens' } }] } as Tutorial, task: 0, phase: 'task' })
    act(() => root.render(<Stage />))
    // The card has its place, with nothing ringed, before the legend and the task's ring come.
    act(frame)
    host.querySelector('[data-stage]')?.insertAdjacentHTML('beforeend', '<div data-testid="legend" data-stage-bar=""><button aria-haspopup="menu"></button></div>')
    legend = host.querySelector<HTMLElement>('[data-testid="legend"]') as HTMLElement
    ring = ringRound(PLAY)
    ring.style.setProperty('--tutorial-ring-halo', `${HALO}px`)
    legendGivesWayTo(null)
    await ringRests()
  })

  it('stands right over the button, clear of the ring’s halo and 4 px: the legend keeps its whole height under it', () => {
    const first = placed() as WelcomePlace
    legendGivesWayTo(first)

    expect(first.top + CARD_TALL).toBe(STAGE.height - AT.bottom - TALL.whole + 2 - HALO - 4)
    expect(JSON.parse(legend.dataset.box ?? '{}').height).toBe(TALL.whole)
  })

  it('is placed once for that ring come to rest: the legend moves its button for the card, and the card does not go after it', async () => {
    const first = placed() as WelcomePlace
    // The legend measures the card on its way, in a box it never rests in, and takes less room: its button comes to rest 43 px lower.
    legendGivesWayTo({ ...first, top: first.top + 43 })
    await ringRests()
    const stood = [placed()]
    // From then on it measures the card as each glide begins: where the card stood before its last move.
    let before = first
    for (let turn = 0; turn < 6; turn++) {
      const now = placed() as WelcomePlace
      legendGivesWayTo(before)
      await ringRests()
      before = now
      stood.push(placed())
    }

    expect(stood).toEqual(stood.map(() => first))
  })
})

/** Right over “Play”, off its row: where the card stands beside that ring. */
const OVER_PLAY: WelcomePlace = { left: PLAY.left - STAGE.left + PLAY.width / 2 - 260, top: PLAY.top - STAGE.top - 4 - CARD_TALL, width: 520 }

describe('a card that has come onto the page', () => {
  /** The ring of the task in hand as it is before its own hand has laid it round “Play”: on the page, not shown. */
  function ringToCome(): HTMLElement {
    const ring = ringRound(PLAY)
    delete ring.dataset.shown
    return ring
  }
  /** The card comes onto the page, and the page draws this many frames: where the card stood as it came and after each. */
  function stoodThrough(frames: number, before: (at: number) => void = () => {}): Array<WelcomePlace | null> {
    act(() => root.render(<Stage />))
    const stood = [placed()]
    for (let at = 1; at <= frames; at++) {
      before(at)
      act(frame)
      stood.push(placed())
    }
    return stood
  }

  beforeEach(watchedPage)

  it('has no place while its ring is on the page and not shown yet, and its row is kept all the same', () => {
    ringToCome()

    expect(stoodThrough(2)).toEqual([null, null, null])
    expect([keeper()?.style.left, keeper()?.style.top]).toEqual([`${row().left}px`, `${row().top}px`])
  })

  it('is placed once, beside the ring, when the ring has shown and stood for two looks running', () => {
    const ring = ringToCome()

    expect(stoodThrough(2, (at) => at === 1 && (ring.dataset.shown = ''))).toEqual([null, null, OVER_PLAY])
  })

  it('has no place while the camera still draws for the stage as it was (the interface is back after “Present”)', () => {
    ringRound(PLAY)
    scene.betweenSizes = true

    expect(stoodThrough(3, (at) => at === 2 && (scene.betweenSizes = false))).toEqual([null, null, null, OVER_PLAY])
  })

  it('looks again when a ring round a shape has moved with the camera: placed by where the ring rests', () => {
    const ring = ringRound(PLAY)
    const moved = { ...PLAY, left: PLAY.left + 40 }
    const follows = (at: number): void => {
      if (at !== 1) return
      ring.dataset.box = JSON.stringify(moved)
      ring.style.left = `${moved.left}px`
    }

    expect(stoodThrough(2, follows)).toEqual([null, null, { ...OVER_PLAY, left: OVER_PLAY.left + 40 }])
  })

  it('waits, as a tutorial begins, for the ring of its first task: it is not drawn on its row first, to glide from there', () => {
    useTutorial.setState({ phase: 'opening' })
    const taskBegins = (at: number): void => {
      if (at !== 2) return
      useTutorial.setState({ phase: 'task' })
      ringRound(PLAY)
    }

    expect(stoodThrough(3, taskBegins)).toEqual([null, null, null, OVER_PLAY])
  })

  it('is placed after 600 ms at the latest, by what the page then has: a ring that never shows is given up', async () => {
    ringToCome()
    act(() => root.render(<Stage />))
    const after = async (ms: number): Promise<WelcomePlace | null> => {
      await act(async () => {
        vi.advanceTimersByTime(ms)
        frame()
      })
      return placed()
    }

    expect([await after(599), await after(1)]).toEqual([null, row()])
  })

  it('is placed at once under a pointer that rests where it stood: the next press finds it there', () => {
    ringRound(PLAY)
    stoodThrough(1)
    pointerTo(card(), { x: STAGE.left + OVER_PLAY.left + 300, y: STAGE.top + OVER_PLAY.top + CARD_TALL - 20 })
    // “Present”, and back: nothing of the tutorial was on the page meanwhile, and the camera still draws for the whole window.
    act(() => root.render(<></>))
    scene.betweenSizes = true
    act(() => root.render(<Stage />))
    const stood = placed()
    pointerLeaves()

    expect(stood).toEqual(OVER_PLAY)
  })

  it('is placed within the press of a key that moves the keyboard into it, by what the page has: the key finds its button on the page', () => {
    ringRound(PLAY)
    scene.betweenSizes = true
    useTutorial.setState({ phase: 'task' })
    const before = stoodThrough(1)
    let after: WelcomePlace | null = null
    let moved = false
    act(() => {
      moved = toCard()
      after = placed()
    })

    expect([before, after, moved, document.activeElement?.getAttribute('data-tutorial-button')]).toEqual([[null, null], OVER_PLAY, true, 'doIt'])
  })

  it('goes on to its place beside the ring once the ring has shown, after such a key: one move, as a task begins', async () => {
    const ring = ringToCome()
    useTutorial.setState({ phase: 'task' })
    stoodThrough(1)
    act(() => void toCard())
    ring.dataset.shown = ''
    await ringRests()

    expect(placed()).toEqual(OVER_PLAY)
  })

  it('wears the mark of the glide only once its first place has been painted: it never glides in', () => {
    ringRound(PLAY)
    stoodThrough(1)
    const marks = ['glides' in card().dataset]
    for (let at = 0; at < 2; at++) {
      act(frame)
      marks.push('glides' in card().dataset)
    }

    expect(marks).toEqual([false, false, true])
  })

  it('keeps its place when the view is turned: a card that is on the page is not taken off it to wait again', () => {
    ringRound(PLAY)
    stoodThrough(1)
    scene.betweenSizes = true
    act(() => void useUI.setState({ viewMode: '3d' }))

    expect(placed()).not.toBeNull()
  })
})

describe('a card that stands while the drawing is on its way (the view glides as a task begins)', () => {
  /** The next task's ring, 100 px to the right of “Play”, and the card's place over it. */
  const NEXT = { ...PLAY, left: PLAY.left + 100 }
  const OVER_NEXT: WelcomePlace = { ...OVER_PLAY, left: OVER_PLAY.left + 100 }
  /** The card as it stands and whether it says that its place is still to come. */
  const stands = (): [WelcomePlace | null, boolean] => [placed(), card().hasAttribute(PLACE_OWED)]
  /** The view has stopped: the card's looks at the drawing (every quarter of a second) find it the same twice, and the frame after is drawn. */
  const drawingRests = (): void => {
    scene.glides = false
    scene.drawing = 'the shapes at rest'
    act(() => {
      vi.advanceTimersByTime(500)
      frame()
    })
  }
  const strict = (): void =>
    root.render(
      <StrictMode>
        <Stage />
      </StrictMode>,
    )

  /** The card stands over “Play”; then another task's ring shows elsewhere. */
  async function nextTask(ring: typeof PLAY, was: HTMLElement, render?: () => void): Promise<HTMLElement> {
    if (render) {
      act(render)
      act(frame)
      act(frame)
    }
    was.remove()
    const now = ringRound(ring)
    await ringRests()
    return now
  }
  const plain = (): void => root.render(<Stage />)

  beforeEach(watchedPage)

  it('stays where it stands, and says that its place is still to come', async () => {
    const first = ringRound(PLAY)
    scene.glides = true
    await nextTask(NEXT, first, plain)

    expect(stands()).toEqual([OVER_PLAY, true])
  })

  it('goes once, to the ring, when two looks have found the drawing the same; it says so no longer', async () => {
    const first = ringRound(PLAY)
    scene.glides = true
    await nextTask(NEXT, first, plain)
    const whileItMoved = stands()
    drawingRests()

    expect([whileItMoved, stands()]).toEqual([[OVER_PLAY, true], [OVER_NEXT, false]])
  })

  it('does so mounted twice, as the development server mounts it (StrictMode): no run of the effect is told from another', async () => {
    const first = ringRound(PLAY)
    scene.glides = true
    await nextTask(NEXT, first, strict)
    const whileItMoved = stands()
    drawingRests()

    expect([whileItMoved, stands()]).toEqual([[OVER_PLAY, true], [OVER_NEXT, false]])
  })

  it('goes after a second and a half all the same, by a drawing that never rests, and says so no longer', async () => {
    const first = ringRound(PLAY)
    scene.glides = true
    await nextTask(NEXT, first, plain)
    act(() => void vi.advanceTimersByTime(1250))
    const before = stands()
    act(() => {
      vi.advanceTimersByTime(250)
      frame()
    })

    expect([before, stands()]).toEqual([[OVER_PLAY, true], [OVER_NEXT, false]])
  })

  it('says so from its next look at a view that begins to glide under it, and no longer once the drawing rests: it keeps its place', async () => {
    ringRound(PLAY)
    act(plain)
    act(frame)
    act(frame)
    scene.glides = true
    act(() => void vi.advanceTimersByTime(250))
    const whileItMoved = stands()
    drawingRests()

    expect([whileItMoved, stands()]).toEqual([[OVER_PLAY, true], [OVER_PLAY, false]])
  })

  it('goes as the ring comes to rest where the task’s keys only took a shape in hand: the drawing is found the same from the look after', async () => {
    const first = ringRound(PLAY)
    act(plain)
    act(frame)
    act(frame)
    scene.drawing = 'a shape in hand'
    await nextTask(NEXT, first)

    expect(stands()).toEqual([OVER_NEXT, false])
  })

  it('turns to another place at once while its glide still runs: one move, as before', async () => {
    const first = ringRound(PLAY)
    const second = await nextTask(NEXT, first, plain)
    const left = placed()
    scene.glides = true
    await nextTask(PLAY, second)

    expect([left, placed()]).toEqual([OVER_NEXT, OVER_PLAY])
  })
})

describe('a card that comes back for the task it stood at', () => {
  /** A tutorial with this task in hand, by the engine's own words for both. */
  const inHand = (task: number): void => useTutorial.setState({ tutorial: { id: 'firstSteps', tasks: [{ id: 'play' }, { id: 'zoom' }] } as Tutorial, task, phase: 'task' })
  /** The ring stands this far to the right of “Play”. */
  function ringMovedBy(ring: HTMLElement, right: number): void {
    const moved = { ...PLAY, left: PLAY.left + right }
    ring.dataset.box = JSON.stringify(moved)
    ring.style.left = `${moved.left}px`
  }
  /** The card comes onto the page and the page draws two frames: its ring has stood for two looks. */
  function comes(): void {
    act(() => root.render(<Stage />))
    act(frame)
    act(frame)
  }
  /** “Present”, and back: nothing of the tutorial was on the page meanwhile, and the card that comes is drawn anew. */
  function awayAndBack(meanwhile: () => void): void {
    act(() => root.render(<></>))
    meanwhile()
    comes()
  }
  let ring: HTMLElement

  beforeEach(() => {
    watchedPage()
    ring = ringRound(PLAY)
    inHand(0)
    comes()
  })

  it('takes the place it stood at while that place holds, where a card placed afresh would stand elsewhere', () => {
    awayAndBack(() => ringMovedBy(ring, 20))

    expect(placed()).toEqual(OVER_PLAY)
  })

  describe('where the bar over the shape in hand, which gives way to the card, took that place while the card was away', () => {
    /** The card comes back, the bar where the card stood; then the page draws frames, this long apart: where the card stood after each. */
    function stoodWithBar(...waits: number[]): Array<WelcomePlace | null> {
      const bar = document.createElement('div')
      bar.className = 'seltool'
      bar.dataset.box = JSON.stringify({ left: STAGE.left + OVER_PLAY.left, top: STAGE.top + OVER_PLAY.top + 20, width: 520, height: 38 })
      act(() => root.render(<></>))
      act(() => root.render(<Stage />))
      host.querySelector('[data-stage]')?.append(bar)
      return waits.map((wait) => {
        act(() => {
          vi.advanceTimersByTime(wait)
          sizeObservers.forEach((tell) => tell())
          frame()
        })
        return placed()
      })
    }

    it('takes it all the same, and keeps it while the bar gives way again: a frame or two', () => {
      expect(stoodWithBar(16, 16, 100)).toEqual([OVER_PLAY, OVER_PLAY, OVER_PLAY])
    })

    it('leaves it for a place clear of the bar where the bar has not given way after a quarter of a second', () => {
      const [came, , left] = stoodWithBar(16, 250, 16)

      expect([came, left?.top === OVER_PLAY.top]).toEqual([OVER_PLAY, false])
    })
  })

  it('takes its place afresh where the ring it was placed by is elsewhere, as a standing card does', () => {
    awayAndBack(() => ringMovedBy(ring, 60))
    const cameBack = placed()
    // What a card with nothing to remember takes on the same page: another task's.
    awayAndBack(() => inHand(1))

    expect(cameBack).not.toEqual(OVER_PLAY)
    expect(cameBack).toEqual(placed())
  })

  it('takes its place afresh for another task: that task began', () => {
    awayAndBack(() => {
      ringMovedBy(ring, 20)
      inHand(1)
    })

    expect(placed()).toEqual({ ...OVER_PLAY, left: OVER_PLAY.left + 20 })
  })

  it('takes its place afresh where the tutorial has ended meanwhile: that is another card', () => {
    awayAndBack(() => {
      ringMovedBy(ring, 20)
      useTutorial.setState({ phase: 'ended' })
    })

    expect(placed()).toEqual({ ...OVER_PLAY, left: OVER_PLAY.left + 20 })
  })
})
