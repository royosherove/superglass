// @vitest-environment jsdom
import { act, createElement, useRef } from 'react'
import { createRoot } from 'react-dom/client'
import { describe, expect, it } from 'vitest'
import { fitFreeRoom } from '../chrome/freeRoom'
import { FOOT_FORMS, PLACE_FORMS, useLineFit, useLineForm } from './lineFit'

/*
 * The measured fit of the simple UI's (UI-v2's) lines. A page without layout lays nothing out, so the measure
 * is handed in: a row says how wide it is in each form.
 */

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

/** A room of 1,000 px whose row is as wide as `widths` says for the form the room is laid in. */
function measured(room: HTMLElement, widths: () => Record<string, number>): void {
  const box = (width: number) => ({ width, height: 36, left: 0, top: 0, right: width, bottom: 36, x: 0, y: 0, toJSON: () => ({}) })
  room.getBoundingClientRect = () => box(1000)
  const row = room.firstElementChild as HTMLElement
  row.getBoundingClientRect = () => box(widths()[room.getAttribute('data-form') ?? ''] ?? 0)
}

describe('the measured fit of a line', () => {
  it('hands a part of a line the form that the line is laid in: none before the first fit, and the new one whenever the fit lays the line in another', async () => {
    const host = document.createElement('div')
    document.body.append(host)
    const seen: Array<string | null> = []
    function Line() {
      const room = useRef<HTMLDivElement>(null)
      seen.push(useLineForm(room))
      return createElement('div', { ref: room }, createElement('div'))
    }
    const root = createRoot(host)
    await act(async () => root.render(createElement(Line)))
    const room = host.firstElementChild as HTMLElement
    let widths: Record<string, number> = { whole: 1400, 'no-dimmed': 900 }
    measured(room, () => widths)
    const fit = () =>
      act(async () => {
        fitFreeRoom(room, FOOT_FORMS)
        await Promise.resolve()
      })
    await fit()
    widths = Object.fromEntries(FOOT_FORMS.map((form) => [form, 2000]))
    await fit()
    expect([...new Set(seen)]).toEqual([null, 'no-dimmed', 'least'])
    act(() => root.unmount())
    host.remove()
  })

  it('names each line’s forms in their order, the roomiest first; a line is laid in the first form that holds its row whole, in the last where none does, and is fitted again when the words inside its row change', async () => {
    expect([...PLACE_FORMS]).toEqual(['whole', 'no-waits', 'no-counts', 'short-scenario', 'no-more', 'held', 'short-place', 'least'])
    // The foot line's: the layer's button is in every form: its name goes to its least where its words used to leave; the way back reads its short words; the sentence gives after that, to the end of its first clause; to keep that clause the button reads its word alone, and then the figure after "Fit" leaves; last of all the sentence gives down to nothing.
    expect([...FOOT_FORMS]).toEqual(['whole', 'no-dimmed', 'short-layer', 'short-find', 'no-mode-name', 'short-switch', 'short-says', 'layer-alone', 'no-zoom', 'least'])
    const room = document.createElement('div')
    room.append(document.createElement('div'))
    let widths: Record<string, number> = { whole: 1400, 'no-waits': 1250, 'no-counts': 1100, 'short-scenario': 990, held: 900, least: 1000 }
    measured(room, () => widths)
    fitFreeRoom(room, PLACE_FORMS)
    expect(room.getAttribute('data-form')).toBe('short-scenario')
    widths = { whole: 1000, 'no-waits': 900 }
    fitFreeRoom(room, PLACE_FORMS)
    expect(room.getAttribute('data-form')).toBe('whole')
    widths = { whole: 2000, 'no-waits': 1900, 'no-counts': 1800, 'short-scenario': 1700, 'no-more': 1650, held: 1600, 'short-place': 1550, least: 1500 }
    fitFreeRoom(room, PLACE_FORMS)
    expect(room.getAttribute('data-form')).toBe('least')
    // The place's sentence gives way in a form of its own, after the saying is held and before the last form.
    widths = { ...widths, 'short-place': 990 }
    fitFreeRoom(room, PLACE_FORMS)
    expect(room.getAttribute('data-form')).toBe('short-place')

    // In a page: the hook fits as it mounts, and again when the words of the row change by themselves.
    const host = document.createElement('div')
    document.body.append(host)
    let line: HTMLDivElement | null = null
    function Line() {
      const ref = useRef<HTMLDivElement>(null)
      useLineFit(ref, PLACE_FORMS)
      return createElement('div', { ref: (element: HTMLDivElement | null) => { ref.current = element; line = element; if (element) measured(element, () => widths) } }, createElement('div', null, createElement('span', { id: 'words' }, 'Ready to try')))
    }
    widths = { whole: 1200, 'no-waits': 950 }
    const root = createRoot(host)
    act(() => root.render(createElement(Line)))
    expect(line!.getAttribute('data-form')).toBe('no-waits')
    widths = { whole: 1300, 'no-waits': 1200, 'no-counts': 1100, 'short-scenario': 1050, 'no-more': 1020, held: 980, 'short-place': 950, least: 900 }
    await act(async () => {
      document.getElementById('words')!.textContent = 'Done in 52 min, $0.78'
      await Promise.resolve()
    })
    expect(line!.getAttribute('data-form')).toBe('held')
    act(() => root.unmount())
    host.remove()
  })

  it('is fitted again when a class changes inside its row: a button that comes into the row by its class makes the row wider with no node changed', async () => {
    const host = document.createElement('div')
    document.body.append(host)
    let line: HTMLDivElement | null = null
    let widths: Record<string, number> = { whole: 1200, 'no-waits': 950 }
    function Line() {
      const ref = useRef<HTMLDivElement>(null)
      useLineFit(ref, PLACE_FORMS)
      return createElement('div', { ref: (element: HTMLDivElement | null) => { ref.current = element; line = element; if (element) measured(element, () => widths) } }, createElement('div', null, createElement('button', { id: 'comes', className: 'away' }, 'Said earlier')))
    }
    const root = createRoot(host)
    act(() => root.render(createElement(Line)))
    expect(line!.getAttribute('data-form')).toBe('no-waits')
    widths = { whole: 1300, 'no-waits': 1200, 'no-counts': 1100, 'short-scenario': 1050, 'no-more': 1020, held: 980, 'short-place': 950, least: 900 }
    await act(async () => {
      document.getElementById('comes')!.className = ''
      await Promise.resolve()
    })
    expect(line!.getAttribute('data-form')).toBe('held')
    act(() => root.unmount())
    host.remove()
  })

  it('lays the foot line in the first of its forms that holds its row: where the sentence’s first clause has no room beside the layer’s name the button reads its word alone, where it still has none the figure after “Fit” leaves, and the line is in its last form only where none of them holds the row', () => {
    const room = document.createElement('div')
    room.append(document.createElement('div'))
    // A row in a room of 1,000 px: in the first six forms the sentence counts whole, in the next three for its first clause.
    let widths: Record<string, number> = { whole: 1500, 'no-dimmed': 1500, 'short-layer': 1440, 'short-find': 1440, 'no-mode-name': 1440, 'short-switch': 1440, 'short-says': 1080, 'layer-alone': 995, 'no-zoom': 950, least: 900 }
    measured(room, () => widths)
    fitFreeRoom(room, FOOT_FORMS)
    expect(room.getAttribute('data-form')).toBe('layer-alone')
    widths = { ...widths, 'layer-alone': 1030, 'no-zoom': 990 }
    fitFreeRoom(room, FOOT_FORMS)
    expect(room.getAttribute('data-form')).toBe('no-zoom')
    widths = { ...widths, 'no-zoom': 1001, least: 1200 }
    fitFreeRoom(room, FOOT_FORMS)
    expect(room.getAttribute('data-form')).toBe('least')
    // With room for the clause beside everything else whole, nothing more gives.
    widths = { ...widths, 'short-says': 1000 }
    fitFreeRoom(room, FOOT_FORMS)
    expect(room.getAttribute('data-form')).toBe('short-says')
  })
})
