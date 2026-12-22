// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { installScreenStandIn } from '../../commands/screenStandIn'
import { INSIDE, OUT } from '../../factory/words/leanLines'
import type { ArchDocument } from '../../model/types'
import { createLayer } from '../../model/defaults'
import { LIMITS, serializeDocument } from '../../model/validate'
import { whenDiagramSteady } from '../../scene/diagramTransition'
import { holdReadOnly, useDoc } from '../../store/docStore'
import { InsideRow } from '../../ui/whatIs/InsideRow'
import { InsidePlate, LINE_STANDS } from './insidePlate'
import { drawingOfTwoLevels, IN_THE_MILL, IN_THE_SIEVE, MILL, SIEVE } from './insideTestkit'
import { INSIDE_WORDS } from './insideWords'
import { outKeyShown, SCREEN_KEYS, screenKeyShown, turnScreen } from './readerBarActs'
import { BAR_WIDE, roomOfTheBar, SECOND_ROW } from './readerBarShows'
import { takeBack, useWayInside } from './wayInside'

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })

let root: Root

const plate = () => document.querySelector<HTMLElement>('[role="group"]')
const out = () => document.querySelector<HTMLButtonElement>('[role="group"] button')
const goesIn = (shape: string) => act(() => void useDoc.getState().enterDiagram(shape))
/** The place of the line that says why a press opened nothing. */
const line = () => document.querySelector<HTMLElement>('[aria-live]')
/** The reader is told a line, as the way inside tells it. */
const told = (words: string) => act(() => useWayInside.setState({ unopened: { line: words } }))
/** A key that comes down in the frame, and the move that it may start through to its end. Answers the press. */
async function keyDown(typed: string, more: KeyboardEventInit = {}): Promise<KeyboardEvent> {
  const pressed = new KeyboardEvent('keydown', { key: typed, code: typed, cancelable: true, ...more })
  await act(async () => {
    window.dispatchEvent(pressed)
    await whenDiagramSteady()
  })
  return pressed
}
/** A press on Out, and the move that it starts through to its end. */
const pressesOut = () =>
  act(async () => {
    out()!.click()
    await whenDiagramSteady()
  })

/** The plate over a drawing that is held read only, as in the frame. */
function drawnOver(doc: ArchDocument): void {
  useDoc.getState().setDocument(doc)
  holdReadOnly(true)
  root = createRoot(document.body.appendChild(document.createElement('div')))
  act(() => root.render(<InsidePlate />))
}

beforeEach(() => {
  // The move out is made without its flight, as for a reader who asks for less motion.
  window.matchMedia = (() => ({ matches: true })) as unknown as typeof window.matchMedia
})
afterEach(() => {
  act(() => root.unmount())
  takeBack()
  holdReadOnly(false)
  document.body.replaceChildren()
})

describe('the plate of a reader who is inside a shape', () => {
  it('is not there at the top diagram', () => {
    drawnOver(drawingOfTwoLevels())
    expect(document.body.textContent).toBe('')
    expect(document.querySelector('button')).toBeNull()
  })

  it('says the two words that the simple interface says on its place line', () => {
    expect([INSIDE_WORDS.inside, INSIDE_WORDS.out]).toEqual([INSIDE, OUT])
  })

  it('says of a shape that holds the diagram the reader is in what the card of the app says of it', () => {
    const doc = drawingOfTwoLevels()
    doc.diagrams![IN_THE_SIEVE].nodes.n_mesh.explodesTo = IN_THE_MILL
    drawnOver(doc)
    goesIn(MILL)
    goesIn(SIEVE)
    const card = createRoot(document.body.appendChild(document.createElement('div')))
    act(() => card.render(<InsideRow shape={useDoc.getState().doc.nodes.n_mesh} by="pointer" picture={false} />))
    const saidByTheCard = document.querySelector('.whatis__inside')?.textContent
    act(() => card.unmount())
    expect(INSIDE_WORDS.here).toBe(saidByTheCard)
  })

  it('says Inside and the name of the shape, and is named so for speech', () => {
    drawnOver(drawingOfTwoLevels())
    goesIn(MILL)
    expect(plate()?.textContent).toBe('Inside MillOut')
    expect(plate()?.getAttribute('aria-label')).toBe('Inside Mill')
  })

  it('has a real button Out that Tab reaches', () => {
    drawnOver(drawingOfTwoLevels())
    goesIn(MILL)
    expect(out()?.type).toBe('button')
    expect(out()?.textContent).toBe('Out')
    expect(out()?.tabIndex).toBe(0)
    expect(out()?.disabled).toBe(false)
  })

  it('comes out one level a press, and goes at the top', async () => {
    drawnOver(drawingOfTwoLevels())
    goesIn(MILL)
    goesIn(SIEVE)
    expect(plate()?.getAttribute('aria-label')).toBe('Inside Sieve')
    await pressesOut()
    expect(plate()?.getAttribute('aria-label')).toBe('Inside Mill')
    await pressesOut()
    expect(plate()).toBeNull()
  })

  it('shows a name as one line of text, cut where it is long', () => {
    const doc = drawingOfTwoLevels()
    // Made from code points: a name that would be a picture, were it read as marks of a page.
    const marks = `${String.fromCodePoint(60)}img src=x${String.fromCodePoint(62)} `
    doc.nodes[MILL].label = marks + 'and a name that runs on far past the width of any plate'.repeat(4)
    drawnOver(doc)
    goesIn(MILL)
    const name = plate()!.firstElementChild as HTMLElement
    expect(plate()!.querySelector('img')).toBeNull()
    expect(name.textContent).toContain(marks.trim())
    expect(name.style).toMatchObject({ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' })
    expect(name.title).toBe(name.textContent)
  })

  it('holds of a very long name as many letters as the name of a diagram may have, three dots among them: as text, as the tip of the pointer and for speech', () => {
    const doc = drawingOfTwoLevels()
    doc.nodes[MILL].label = 'm'.repeat(10_000)
    drawnOver(doc)
    goesIn(MILL)
    const name = plate()!.firstElementChild as HTMLElement
    const held = `Inside ${'m'.repeat(LIMITS.name - 'Inside …'.length)}…`
    expect([name.textContent, name.title, plate()!.getAttribute('aria-label')]).toEqual([held, held, held])
  })
})

describe('the line of a press that opened nothing', () => {
  it('has its place in the frame from the start, empty, where a screen reader is told a change politely: at the top diagram too', () => {
    drawnOver(drawingOfTwoLevels())
    expect([line()?.textContent, line()?.getAttribute('aria-live'), line()?.getAttribute('role')]).toEqual(['', 'polite', null])
    goesIn(MILL)
    expect(line()?.textContent).toBe('')
  })

  it('is said as text: alone at the top diagram, and with the plate inside a shape', () => {
    drawnOver(drawingOfTwoLevels())
    told('A made-up line')
    expect([line()?.textContent, plate()]).toEqual(['A made-up line', null])
    goesIn(MILL)
    expect([line()?.textContent, plate()?.textContent]).toEqual(['A made-up line', 'Inside MillOut'])
  })

  it.each([
    ['press', () => new MouseEvent('pointerdown')],
    ['touch', () => Object.assign(new MouseEvent('pointerdown'), { pointerType: 'touch' })],
    ['key', () => new KeyboardEvent('keydown', { key: '2', code: 'Digit2' })],
  ])('goes at the next %s in the frame', (_what, heard) => {
    drawnOver(drawingOfTwoLevels())
    told('A made-up line')
    act(() => void window.dispatchEvent(heard()))
    expect(line()?.textContent).toBe('')
  })

  it('goes by itself after a few seconds, counted anew where a line is said again', () => {
    vi.useFakeTimers()
    try {
      drawnOver(drawingOfTwoLevels())
      told('A made-up line')
      act(() => void vi.advanceTimersByTime(LINE_STANDS - 1))
      told('A made-up line')
      act(() => void vi.advanceTimersByTime(LINE_STANDS - 1))
      expect(line()?.textContent).toBe('A made-up line')
      act(() => void vi.advanceTimersByTime(1))
      expect(line()?.textContent).toBe('')
      expect([LINE_STANDS >= 3000, LINE_STANDS <= 10_000]).toEqual([true, true])
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('the place of the plate beside the bar of the reader', () => {
  const screen = installScreenStandIn()
  beforeEach(() => screen.reset())

  /** Where the place stands and how wide it may be, as its style says them once the page has reckoned what it can. */
  const place = () => [plate()?.parentElement?.style.top, plate()?.parentElement?.style.maxWidth]
  /** The place beside a bar that takes this much room: under the bar in a frame narrower than `under`, and `half` from the middle beside it; lower by a row in a frame narrower than `folds`, where the bar folds. */
  const beside = ({ half, under }: { half: number; under: number }, folds?: number) => {
    const top = `clamp(8px, ${under * 99}px - 9900vw, 56px)`
    return [folds === undefined ? top : `calc(${top} + clamp(0px, ${folds * 99}px - 9900vw, ${SECOND_ROW}px))`, `min(20em, max(50% - ${half}px, min(clamp(0px, ${under * 99}px - 9900vw, 1000px), 100% - 16px)))`]
  }
  /** The drawing of two levels with one layer more in the diagram of the mill: two layers show there. */
  function withTwoLayersInTheMill(): ArchDocument {
    const doc = drawingOfTwoLevels()
    const mill = doc.diagrams![IN_THE_MILL]
    return { ...doc, diagrams: { ...doc.diagrams, [IN_THE_MILL]: { ...mill, layers: [...mill.layers, createLayer('Loft', 1, 'l_loft')] } } }
  }

  it('in the small frame it reckons the bar without a word: under the bar in a frame below 610 px, and 155 px from the middle beside it', () => {
    drawnOver(withTwoLayersInTheMill())
    goesIn(MILL)
    expect(place()).toEqual(beside({ half: 155, under: 610 }))
  })

  it('on the whole screen inside a diagram that shows two layers it reckons the bar with its word, and without it again once the frame has left the screen', async () => {
    drawnOver(withTwoLayersInTheMill())
    goesIn(MILL)
    await act(() => turnScreen())
    const onTheScreen = place()
    await act(() => turnScreen())
    expect([onTheScreen, place()]).toEqual([beside(roomOfTheBar(true), BAR_WIDE.withLayers), beside(roomOfTheBar(false))])
    expect(roomOfTheBar(true)).not.toEqual(roomOfTheBar(false))
  })

  it('on the whole screen inside a diagram that shows one layer the bar has Find alone, and the place reckons that bar and where it folds', async () => {
    drawnOver(drawingOfTwoLevels())
    goesIn(MILL)
    await act(() => turnScreen())
    expect(place()).toEqual(beside(roomOfTheBar(false, false, true), BAR_WIDE.withFind))
    expect(roomOfTheBar(false, false, true)).not.toEqual(roomOfTheBar(false))
  })
})

describe('Escape, for a reader who is inside a shape', () => {
  const screen = installScreenStandIn()
  beforeEach(() => screen.reset())

  it('goes out one level a press of the key, as Out does, and the press goes no further', async () => {
    drawnOver(drawingOfTwoLevels())
    goesIn(MILL)
    goesIn(SIEVE)
    const first = await keyDown('Escape')
    expect([plate()?.getAttribute('aria-label'), first.defaultPrevented]).toEqual(['Inside Mill', true])
    await keyDown('Escape')
    expect(plate()).toBeNull()
  })

  it('held down goes out one level, not one at every repeat of the key', async () => {
    drawnOver(drawingOfTwoLevels())
    goesIn(MILL)
    goesIn(SIEVE)
    await keyDown('Escape')
    const again = await keyDown('Escape', { repeat: true })
    expect([plate()?.getAttribute('aria-label'), again.defaultPrevented]).toEqual(['Inside Mill', false])
  })

  it('is left to the page at the top diagram: the press is not taken', async () => {
    drawnOver(drawingOfTwoLevels())
    const atTheTop = await keyDown('Escape')
    goesIn(MILL)
    await keyDown('Escape')
    const back = await keyDown('Escape')
    expect([atTheTop.defaultPrevented, back.defaultPrevented, plate()]).toEqual([false, false, null])
  })

  it('is left to the browser while the frame has the whole screen: the reader stays inside, and the hint of Out names Backspace then', async () => {
    drawnOver(drawingOfTwoLevels())
    goesIn(MILL)
    expect([out()?.title, out()?.getAttribute('aria-keyshortcuts')]).toEqual([`Out (${outKeyShown()})`, 'Escape'])
    await act(() => turnScreen())
    const pressed = await keyDown('Escape')
    expect([plate()?.getAttribute('aria-label'), pressed.defaultPrevented]).toEqual(['Inside Mill', false])
    expect([out()?.title, out()?.getAttribute('aria-keyshortcuts')]).toEqual([`Out (${screenKeyShown('out')})`, SCREEN_KEYS.out])
    await act(() => turnScreen())
    await keyDown('Escape')
    expect(plate()).toBeNull()
  })

  it('takes a key that is not Escape, and Escape held with another key, for nothing', async () => {
    drawnOver(drawingOfTwoLevels())
    goesIn(MILL)
    const others = [await keyDown('Enter'), await keyDown('Escape', { shiftKey: true }), await keyDown('Escape', { ctrlKey: true }), await keyDown('Escape', { metaKey: true }), await keyDown('Escape', { altKey: true })]
    expect([plate()?.getAttribute('aria-label'), others.map((pressed) => pressed.defaultPrevented)]).toEqual(['Inside Mill', [false, false, false, false, false]])
  })

  describe('and Backspace, while the frame has the whole screen', () => {
    /** The drawing as it is held: what a file of it would say, and the mark of unsaved changes. */
    const held = () => [serializeDocument(useDoc.getState().doc), useDoc.getState().dirty]

    it('goes out one level a press of the key: two levels deep, two presses bring the reader to the top, and the drawing is as it was', async () => {
      drawnOver(drawingOfTwoLevels())
      const before = held()
      goesIn(MILL)
      goesIn(SIEVE)
      await act(() => turnScreen())
      const first = await keyDown('Backspace')
      expect([plate()?.getAttribute('aria-label'), first.defaultPrevented]).toEqual(['Inside Mill', true])
      const second = await keyDown('Backspace')
      expect([plate(), second.defaultPrevented, held()]).toEqual([null, true, before])
    })

    it('held down goes out one level, not one at every repeat of the key', async () => {
      drawnOver(drawingOfTwoLevels())
      goesIn(MILL)
      goesIn(SIEVE)
      await act(() => turnScreen())
      await keyDown('Backspace')
      const again = await keyDown('Backspace', { repeat: true })
      expect([plate()?.getAttribute('aria-label'), again.defaultPrevented]).toEqual(['Inside Mill', false])
    })

    it('is not taken at the top diagram', async () => {
      drawnOver(drawingOfTwoLevels())
      await act(() => turnScreen())
      const atTheTop = await keyDown('Backspace')
      expect([atTheTop.defaultPrevented, plate()]).toEqual([false, null])
    })

    it('is the page’s own in the small frame: inside a shape it is not taken, and the reader stays inside', async () => {
      drawnOver(drawingOfTwoLevels())
      goesIn(MILL)
      const pressed = await keyDown('Backspace')
      expect([plate()?.getAttribute('aria-label'), pressed.defaultPrevented]).toEqual(['Inside Mill', false])
    })
  })
})
