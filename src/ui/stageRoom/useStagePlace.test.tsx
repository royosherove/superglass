// @vitest-environment jsdom
import { act, useRef } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Hears } from '../../scene/stageRoom/room'
import { room } from '../../scene/stageRoom/room'
import type { Declared, Placed, RoomSize } from '../../stageRoom'
import { thingOnPage, useStagePlace } from './useStagePlace'
import type { StageThing } from './useStagePlace'

/** The widths a bar measures in each of its forms, the fullest first. */
const WIDTHS = [817, 700, 583]
/** The width of the bar folded to one button. */
const FOLDED = 38
let element: HTMLElement
let sizeTold: ((size: RoomSize) => void) | null = null
/** How often each form was shown. */
let shows: number[] = []

const BAR: StageThing = {
  id: 'selection-bar',
  kind: 'selection',
  keeps: 'asIs',
  pinRoom: 0,
  anchor: { at: 'selection' },
  sides: ['above', 'below'],
  gap: 28,
  gives: ['flip', 'slide', 'shrink', 'hide'],
  pressable: true,
  fit: 'over',
  names: 'keepOff',
  forms: [0, 1, 2].map((form) => (bar: HTMLElement) => {
    shows[form] += 1
    bar.dataset.form = String(form)
  }) as unknown as StageThing['forms'],
}

function place(more: Partial<Placed> = {}): Placed {
  return { box: { x: 57.5, y: 134, width: 817, height: 38 }, side: 'above', size: 0, gave: '', hidden: false, said: null, stood: null, ...more }
}

/** A room that keeps what was declared and how to tell it its place. */
function aRoom() {
  const said: Declared[] = []
  /** The folded size each declaration came with. */
  const folds: (RoomSize | undefined)[] = []
  const left = vi.fn()
  let tell: Hears = () => {}
  return {
    said,
    folds,
    left,
    tell: (placed: Placed | null, overlay = { x: 0, y: 0 }) => tell(placed, overlay),
    declare: (thing: Declared, placed: Hears, folded?: RoomSize) => {
      said.push(thing)
      folds.push(folded)
      tell = placed
      return left
    },
  }
}

beforeEach(() => {
  shows = [0, 0, 0]
  element = document.createElement('div')
  document.body.append(element)
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(function (this: HTMLElement) {
    return this.dataset.form === 'folded' ? FOLDED : WIDTHS[Number(this.dataset.form ?? 0)]
  })
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(38)
  vi.stubGlobal(
    'ResizeObserver',
    class {
      private readonly hear: ResizeObserverCallback
      constructor(hear: ResizeObserverCallback) {
        this.hear = hear
      }
      observe(target: Element): void {
        sizeTold = (size) => this.hear([{ target, borderBoxSize: [{ inlineSize: size.width, blockSize: size.height }] } as unknown as ResizeObserverEntry], this as unknown as ResizeObserver)
      }
      unobserve(): void {
        sizeTold = null
      }
    },
  )
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  document.body.innerHTML = ''
})

describe('a thing of the page that has a folded form', () => {
  const FOLDING: StageThing = { ...BAR, folded: (bar) => void (bar.dataset.form = 'folded') }

  it('declares its own sizes as ever and the folded one beside them, and stands as it stood', () => {
    const into = aRoom()
    thingOnPage(element, into).say(FOLDING)
    expect(into.said[0].sizes.map((size) => size.width)).toEqual(WIDTHS)
    expect(into.said[0]).not.toHaveProperty('folded')
    expect(into.folds).toEqual([{ width: FOLDED, height: 38 }])
    expect(element.dataset.form).toBe('0')
  })

  it('shows its folded form where the room places it one past its own sizes, and a form of its own again after', () => {
    const into = aRoom()
    thingOnPage(element, into).say(FOLDING)
    into.tell(place({ size: WIDTHS.length, box: { x: 400, y: 100, width: FOLDED, height: 38 } }))
    expect(element.dataset.form).toBe('folded')
    expect(element.style.transform).toBe('translate(400px, 100px)')
    into.tell(place({ size: 1 }))
    expect(element.dataset.form).toBe('1')
  })

  it('declares no folded size for a thing that has no folded form', () => {
    const into = aRoom()
    thingOnPage(element, into).say(BAR)
    expect(into.folds).toEqual([undefined])
  })
})

describe('a thing of the page in the stage’s room', () => {
  it('has its sizes before they are needed: each form is shown once and measured, the fullest first, and the thing stands as it stood', () => {
    const into = aRoom()
    thingOnPage(element, into).say(BAR)
    expect(into.said).toHaveLength(1)
    expect(into.said[0].sizes).toEqual([
      { width: 817, height: 38 },
      { width: 700, height: 38 },
      { width: 583, height: 38 },
    ])
    expect(into.said[0]).not.toHaveProperty('forms')
    expect(into.said[0].id).toBe('selection-bar')
    expect(element.dataset.form).toBe('0')
    expect(element.dataset.room).toBe('selection-bar')
  })

  it('writes its place in the pixels of its overlay, with what it was given, and no more', () => {
    const into = aRoom()
    thingOnPage(element, into).say(BAR)
    into.tell(place(), { x: 0, y: 44 })
    // On whole pixels of the overlay; what it says it was given is the room's own figure.
    expect(element.style.transform).toBe('translate(58px, 90px)')
    expect(element.dataset.roomAt).toBe('57.5,134.0,817.0,38.0')
    expect(element.dataset.roomGave).toBe('')
  })

  it('shows the form the room chose, and shows it once', () => {
    const into = aRoom()
    thingOnPage(element, into).say(BAR)
    shows = [0, 0, 0]
    into.tell(place({ size: 2, gave: 'shrink', box: { x: 300, y: 300, width: 583, height: 38 } }))
    into.tell(place({ size: 2, gave: 'shrink', box: { x: 301, y: 300, width: 583, height: 38 } }))
    expect(element.dataset.form).toBe('2')
    expect(shows).toEqual([0, 0, 1])
    expect(element.dataset.roomGave).toBe('shrink')
    expect(element.dataset.roomAt).toBe('301.0,300.0,583.0,38.0')
  })

  it('says that it is hidden for want of room and keeps no place; with nothing to stand at it says nothing; its transform is left where it was', () => {
    const into = aRoom()
    thingOnPage(element, into).say(BAR)
    into.tell(place())
    into.tell(place({ hidden: true, gave: 'hide', said: { close: 'dock', also: null } }))
    expect(element.dataset.roomGave).toBe('hide')
    expect(element.dataset.roomAt).toBeUndefined()
    expect(element.style.transform).toBe('translate(58px, 134px)')
    into.tell(null)
    expect(element.dataset.roomGave).toBeUndefined()
    expect(element.dataset.roomAt).toBeUndefined()
    expect(element.dataset.room).toBe('selection-bar')
  })

  it('measures again when the browser tells another size than the one it measured (the interface’s text size), not for the same', () => {
    const into = aRoom()
    thingOnPage(element, into).say(BAR)
    sizeTold?.({ width: 817.4, height: 38 })
    expect(into.said).toHaveLength(1)
    WIDTHS[0] = 900
    sizeTold?.({ width: 900, height: 38 })
    expect(into.said).toHaveLength(2)
    expect(into.said[1].sizes[0]).toEqual({ width: 900, height: 38 })
    WIDTHS[0] = 817
  })

  it('measures in the form it stands in: a bar that stands short is short again after it was measured', () => {
    const into = aRoom()
    const onPage = thingOnPage(element, into)
    onPage.say(BAR)
    into.tell(place({ size: 1, gave: 'shrink' }))
    onPage.say({ ...BAR })
    expect(element.dataset.form).toBe('1')
    expect(into.said[1].sizes).toHaveLength(3)
  })

  it('takes itself back when it leaves, with every word it wrote', () => {
    const into = aRoom()
    const onPage = thingOnPage(element, into)
    onPage.say(BAR)
    into.tell(place())
    onPage.leave()
    expect(into.left).toHaveBeenCalledTimes(1)
    expect(element.dataset.room).toBeUndefined()
    expect(element.dataset.roomAt).toBeUndefined()
    expect(element.dataset.roomGave).toBeUndefined()
    expect(sizeTold).toBeNull()
  })
})

describe('the hook', () => {
  let root: Root
  let host: HTMLElement

  function Bar({ words, thing = BAR, shown = true }: { words: string; thing?: StageThing; shown?: boolean }) {
    const ref = useRef<HTMLDivElement>(null)
    useStagePlace(ref, thing)
    return shown ? <div ref={ref}>{words}</div> : null
  }

  beforeEach(() => {
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    host = document.createElement('div')
    document.body.append(host)
    root = createRoot(host)
  })

  it('declares the thing to the app’s one room when it mounts, says it anew when it is another, and takes it back when it goes', () => {
    const left = vi.fn()
    const declare = vi.spyOn(room, 'declare').mockReturnValue(left)
    act(() => root.render(<Bar words="Bold" />))
    expect(declare).toHaveBeenCalledTimes(1)
    expect(declare.mock.calls[0][0].sizes).toHaveLength(3)
    act(() => root.render(<Bar words="Bold Italic" thing={{ ...BAR }} />))
    expect(declare).toHaveBeenCalledTimes(2)
    expect(left).not.toHaveBeenCalled()
    act(() => root.unmount())
    expect(left).toHaveBeenCalledTimes(1)
  })

  it('measures nothing at a render that says the same thing: no form is shown and no size is read', () => {
    const declare = vi.spyOn(room, 'declare').mockReturnValue(() => {})
    act(() => root.render(<Bar words="Bold" />))
    const read = vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get')
    read.mockClear()
    act(() => root.render(<Bar words="Bold" />))
    expect(read).not.toHaveBeenCalled()
    expect(declare).toHaveBeenCalledTimes(1)
    act(() => root.unmount())
  })

  it('declares an element that comes to the ref after the first render, and takes it back when the element goes', () => {
    const left = vi.fn()
    const declare = vi.spyOn(room, 'declare').mockReturnValue(left)
    act(() => root.render(<Bar words="Bold" shown={false} />))
    expect(declare).not.toHaveBeenCalled()
    act(() => root.render(<Bar words="Bold" />))
    expect(declare).toHaveBeenCalledTimes(1)
    act(() => root.render(<Bar words="Bold" shown={false} />))
    expect(left).toHaveBeenCalledTimes(1)
    act(() => root.unmount())
    expect(left).toHaveBeenCalledTimes(1)
  })
})
