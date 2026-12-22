// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ExportFormat, ExportWhat } from '../index'
import { FormatList } from './FormatList'
import { formatList, RECORDING, WHAT_ORDER } from './formats'

/** The list of formats as the Export dialog draws it: the row in hand, the tick boxes, and what the keys and a press do. */

let host: HTMLDivElement
let root: Root
const heard = { onChange: vi.fn(), onPick: vi.fn(), onTick: vi.fn(), onExport: vi.fn() }

function draw(value: ExportFormat, ticked: ExportFormat[], what: ExportWhat = 'diagram'): void {
  act(() => root.render(<FormatList what={what} value={value} ticked={ticked} unavailable={{}} {...heard} />))
}
const row = (format: ExportFormat) => host.querySelector<HTMLElement>(`[role="option"][data-format="${format}"]`)!
const box = (format: ExportFormat) => row(format).querySelector<HTMLInputElement>('input[type="checkbox"]')!
const key = (format: ExportFormat, name: string) => act(() => void row(format).dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true })))
const press = (element: HTMLElement, type = 'click') => act(() => void element.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true })))

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  vi.clearAllMocks()
})

describe('the list of formats with its tick boxes', () => {
  it('says of every row whether it is ticked and whether it is the one in hand, each on its own', () => {
    draw('pdf', ['png', 'glb'])
    const says = (format: ExportFormat) => [row(format).getAttribute('aria-selected'), row(format).getAttribute('aria-checked')]
    expect(says('pdf')).toEqual(['true', 'false'])
    expect(says('png')).toEqual(['false', 'true'])
    expect(says('glb')).toEqual(['false', 'true'])
    expect([...host.querySelectorAll<HTMLInputElement>('input:checked')].map((input) => input.closest('[data-format]')!.getAttribute('data-format'))).toEqual(['png', 'glb'])
  })

  it('stays one stop of the keyboard: the row in hand alone, and no box', () => {
    draw('pdf', ['png'])
    const stops = [...host.querySelectorAll<HTMLElement>('[tabindex]')].filter((element) => element.tabIndex >= 0)
    expect(stops).toEqual([row('pdf')])
    for (const input of host.querySelectorAll('input')) expect([input.tabIndex, input.getAttribute('aria-hidden')]).toEqual([-1, 'true'])
  })

  it('turns the box of the row in hand on Space, and no box on an arrow, Home, End or a letter', () => {
    draw('pdf', ['png'])
    key('pdf', ' ')
    expect(heard.onTick.mock.calls).toEqual([['pdf']])
    for (const name of ['ArrowDown', 'ArrowUp', 'Home', 'End', 'g']) key('pdf', name)
    expect(heard.onTick).toHaveBeenCalledTimes(1)
    expect(heard.onPick).not.toHaveBeenCalled()
    expect(heard.onChange.mock.calls.map(([format]) => format)).toEqual(['mp4', 'pptx', 'png', 'json', 'gif'])
  })

  it('turns the box on a press on it and takes its row in hand, without the press on a name that moves a single tick', () => {
    draw('png', ['png'])
    press(box('pdf'))
    expect(heard.onTick.mock.calls).toEqual([['pdf']])
    expect(heard.onChange.mock.calls).toEqual([['pdf']])
    expect(heard.onPick).not.toHaveBeenCalled()
  })

  it('takes a press on a name as a pick, and a double press as Export; a double press on a box exports nothing', () => {
    draw('png', ['png'])
    press(row('svg'))
    expect(heard.onPick.mock.calls).toEqual([['svg']])
    press(row('svg'), 'dblclick')
    expect(heard.onExport).toHaveBeenCalledTimes(1)
    press(box('svg'), 'dblclick')
    expect(heard.onExport).toHaveBeenCalledTimes(1)
  })

  it('draws no box in a list of one format, and Space turns nothing there', () => {
    const alone = WHAT_ORDER.find((what) => formatList(what).length === 1)!
    const only = formatList(alone)[0].id
    draw(only, [only], alone)
    expect(host.querySelector('input')).toBeNull()
    expect(row(only).hasAttribute('aria-checked')).toBe(false)
    key(only, ' ')
    expect(heard.onTick).not.toHaveBeenCalled()
  })

  it('draws no box in the list of a take, which makes one kind at a time: the kind in hand is the lit one, an arrow takes the next in hand, and Space turns nothing', () => {
    act(() => root.render(<FormatList what={RECORDING} value="mp4" ticked={['mp4']} unavailable={{ webm: 'This browser cannot encode WebM.' }} oneAtATime {...heard} />))
    expect([...host.querySelectorAll('[role="option"]')].map((option) => [option.getAttribute('data-format'), option.getAttribute('aria-selected'), option.hasAttribute('aria-checked')])).toEqual([
      ['mp4', 'true', false],
      ['gif', 'false', false],
      ['webm', 'false', false],
    ])
    expect([host.querySelector('input'), row('webm').textContent]).toEqual([null, 'WebMNot available in this browser'])
    key('mp4', 'ArrowDown')
    expect(heard.onChange).toHaveBeenCalledWith('gif')
    key('mp4', ' ')
    expect(heard.onTick).not.toHaveBeenCalled()
    press(row('webm'))
    expect(heard.onPick).toHaveBeenCalledWith('webm')
  })
})
