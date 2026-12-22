// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MOUNTED_MOST } from './linesMounted'
import { SheetRows } from './SheetRows'

/*
 * The rows of a sheet by the keyboard and as a screen reader counts them: Up, Down and Enter walk from field
 * to field over the lines that have none, the fields of the rows are one stop of Tab, and the table tells how
 * many rows the sheet has though few are mounted. On a sheet of its own: crates of a harvest under the names
 * of their plots.
 */
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

interface Line {
  name: string
  /** A crate has a field; the name of a plot has none. */
  crate: boolean
}
const plot = (name: string): Line => ({ name, crate: false })
const crate = (name: string): Line => ({ name, crate: true })

const HARVEST: readonly Line[] = [plot('Orchard'), crate('apples'), crate('pears'), plot('Meadow'), crate('oats'), crate('rye'), crate('beans')]
/** A plot and nine crates, thirty times over: 300 lines. */
const LONG: readonly Line[] = Array.from({ length: 300 }, (_, at) => (at % 10 === 0 ? plot(`plot ${at / 10}`) : crate(`crate ${at}`)))

/** A field of the test sheet stops Enter while it holds these letters, as a field does whose text it cannot keep. */
const NOT_KEPT = 'rotten'

function Sheet({ lines }: { lines: readonly Line[] }) {
  return (
    <SheetRows label="Harvest" head={<th scope="col">Crates</th>} columns={1} lines={lines} hasField={(line) => line.crate}>
      {(line, at, told) => (
        <tr key={at} aria-rowindex={told.row}>
          <td>{line.crate ? <input aria-label={line.name} {...told.field} onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.value === NOT_KEPT && e.stopPropagation()} /> : line.name}</td>
        </tr>
      )}
    </SheetRows>
  )
}

let host: HTMLDivElement
let root: Root

beforeEach(() => {
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
})
afterEach(() => {
  vi.restoreAllMocks()
  act(() => root.unmount())
  host.remove()
})

const show = (lines: readonly Line[]): void => act(() => root.render(<Sheet lines={lines} />))
const fields = (): HTMLInputElement[] => [...host.querySelectorAll('input')]
const field = (name: string): HTMLInputElement => host.querySelector<HTMLInputElement>(`input[aria-label="${name}"]`)!
/** The name of the field that has the keyboard, or what else has it. */
const keyboardIn = (): string => document.activeElement?.getAttribute('aria-label') ?? document.activeElement?.tagName ?? 'nothing'
const into = (name: string): void => act(() => field(name).focus())
function press(key: string, init: KeyboardEventInit = {}): void {
  act(() => {
    document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init }))
  })
}
/** The names of the fields that the keyboard is in after each of so many presses of a key. */
const walked = (key: string, presses: number): string[] => Array.from({ length: presses }, () => (press(key), keyboardIn()))
/** The fields of the rows that Tab stops at, by their names. */
const stops = (): string[] => fields().filter((one) => one.tabIndex === 0).map((one) => one.getAttribute('aria-label')!)
function scrollTo(line: number): void {
  const box = host.querySelector<HTMLElement>('.sheet-rows--long')!
  // A DOM without layout gives a line no height: each is 28 high.
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 100, 28))
  act(() => {
    box.scrollTop = line * 28
    box.dispatchEvent(new Event('scroll'))
  })
}

describe('Up and Down in a field of the rows', () => {
  it('go to the field of the next and of the previous line, over a line that has none, and stay at the last and at the first', () => {
    show(HARVEST)
    into('apples')
    expect(walked('ArrowDown', 5)).toEqual(['pears', 'oats', 'rye', 'beans', 'beans'])
    expect(walked('ArrowUp', 5)).toEqual(['rye', 'oats', 'pears', 'apples', 'apples'])
  })

  it('walk through a sheet of any length: the line that the keyboard goes to is mounted, and never more than 40 are', () => {
    show(LONG)
    into('crate 1')
    expect(walked('ArrowDown', 60).pop()).toBe('crate 67')
    expect(host.querySelectorAll('tbody tr:not(.sheet-rows__room)')).toHaveLength(MOUNTED_MOST)
    expect(walked('ArrowUp', 60).pop()).toBe('crate 1')
    expect(host.querySelectorAll('tbody tr:not(.sheet-rows__room)')).toHaveLength(MOUNTED_MOST)
  })

  it('are the walk only when pressed bare: with Shift, Alt, Ctrl or Cmd, and while an input method composes, the keyboard stays', () => {
    show(HARVEST)
    into('pears')
    for (const held of [{ shiftKey: true }, { altKey: true }, { ctrlKey: true }, { metaKey: true }, { isComposing: true }]) press('ArrowDown', held)
    expect(keyboardIn()).toBe('pears')
  })

  it('leave Left, Right, Home and End to the caret of the field', () => {
    show(HARVEST)
    into('oats')
    expect(walked('ArrowLeft', 1).concat(walked('ArrowRight', 1), walked('Home', 1), walked('End', 1))).toEqual(['oats', 'oats', 'oats', 'oats'])
  })
})

describe('Enter in a field of the rows', () => {
  it('goes one line down where the field lets the key through, and stays at the last', () => {
    show(HARVEST)
    into('pears')
    expect(walked('Enter', 4)).toEqual(['oats', 'rye', 'beans', 'beans'])
  })

  it('stays where the field stops the key', () => {
    show(HARVEST)
    into('pears')
    field('pears').value = NOT_KEPT
    expect(walked('Enter', 1)).toEqual(['pears'])
  })
})

describe('the fields of the rows', () => {
  it('are one stop of Tab: the first of a sheet that the keyboard was not in, then the one that had it last', () => {
    show(HARVEST)
    expect(stops()).toEqual(['apples'])
    into('rye')
    expect(stops()).toEqual(['rye'])
    act(() => field('rye').blur())
    expect(stops()).toEqual(['rye'])
  })

  it('of a long sheet are one stop too: the first that is in sight, wherever the box is scrolled to', () => {
    show(LONG)
    expect(stops()).toEqual(['crate 1'])
    scrollTo(150)
    expect(stops()).toEqual(['crate 151'])
  })

  it('keep a stop when the field that had the keyboard is no longer mounted: the first that is in sight', () => {
    show(LONG)
    into('crate 3')
    act(() => field('crate 3').blur())
    expect(stops()).toEqual(['crate 3'])
    scrollTo(200)
    expect(host.querySelector('input[aria-label="crate 3"]')).toBeNull()
    expect(stops()).toEqual(['crate 201'])
  })
})

/*
 * Where the keyboard comes into a scrolled sheet, and where it stays when the wheel takes its line away. On a
 * sheet of its own: packets of seed in the drawers of a cabinet, and under them slips that have no field.
 */
/** A drawer and twelve packets, twenty times over: 260 lines. */
const CABINET: readonly Line[] = Array.from({ length: 260 }, (_, at) => (at % 13 === 0 ? plot(`drawer ${at / 13}`) : crate(`packet ${at}`)))
/** Eighty packets, then twenty-five slips: the last lines of the sheet have no field. */
const SLIPS_LAST: readonly Line[] = Array.from({ length: 105 }, (_, at) => (at < 80 ? crate(`packet ${at}`) : plot(`slip ${at}`)))
const mounted = (): number => host.querySelectorAll('tbody tr:not(.sheet-rows__room)').length
/** Scrolls the box so far past the top of a line, of 28, that the heads of the columns cut it. */
function scrollPast(line: number, by: number): void {
  scrollTo(line)
  const box = host.querySelector<HTMLElement>('.sheet-rows--long')!
  act(() => {
    box.scrollTop += by
    box.dispatchEvent(new Event('scroll'))
  })
}

describe('the one stop of a scrolled sheet that the keyboard was not in', () => {
  it('is the first field at or after the first line in sight, not one of the lines mounted above it', () => {
    show(CABINET)
    scrollTo(131)
    expect(stops()).toEqual(['packet 131'])
    scrollTo(130)
    expect(stops()).toEqual(['packet 131'])
    scrollTo(143)
    expect(stops()).toEqual(['packet 144'])
  })

  it('is the field of the line after, where the heads of the columns cut the first line in sight', () => {
    show(CABINET)
    scrollPast(131, 9)
    expect(stops()).toEqual(['packet 132'])
    scrollPast(131, 0.5)
    expect(stops()).toEqual(['packet 131'])
  })

  it('is one at every place of the box, and at the foot of a sheet whose last lines have no field it is the last field above them', () => {
    show(CABINET)
    for (const line of [0, 1, 7, 12, 40, 129, 130, 131, 200, 247, 259]) {
      scrollTo(line)
      expect(stops(), `scrolled to line ${line}`).toHaveLength(1)
      expect(mounted()).toBe(MOUNTED_MOST)
    }
    show(SLIPS_LAST)
    scrollTo(95)
    expect(stops()).toEqual(['packet 79'])
  })
})

describe('a scroll that takes the line with the keyboard off the page', () => {
  it('hands the keyboard to the table of the rows, which is no stop of Tab, and the field is left first, as Tab leaves it', () => {
    const left: string[] = []
    show(CABINET)
    into('packet 3')
    field('packet 3').value = '7 grams'
    field('packet 3').addEventListener('blur', (e) => left.push((e.target as HTMLInputElement).value))
    scrollTo(100)
    expect(document.activeElement).toBe(host.querySelector('table'))
    expect(host.querySelector('table')!.tabIndex).toBe(-1)
    expect(left).toEqual(['7 grams'])
    expect(host.querySelector('input[aria-label="packet 3"]')).toBeNull()
    expect(mounted()).toBe(MOUNTED_MOST)
    expect(stops()).toEqual(['packet 100'])
  })

  it('leaves the keyboard in its field while the line stays mounted', () => {
    show(CABINET)
    into('packet 3')
    scrollTo(9)
    expect(keyboardIn()).toBe('packet 3')
    expect(stops()).toEqual(['packet 3'])
  })

  it('moves no keyboard that is outside the rows', () => {
    show(CABINET)
    scrollTo(100)
    expect(document.activeElement).toBe(document.body)
  })
})

describe('the table of the rows', () => {
  const rowOf = (name: string): string | null => field(name).closest('tr')!.getAttribute('aria-rowindex')

  it('tells how many rows the sheet has, the row of the column heads being the first', () => {
    show(HARVEST)
    expect(host.querySelector('table')!.getAttribute('aria-rowcount')).toBe('8')
    expect(host.querySelector('thead tr')!.getAttribute('aria-rowindex')).toBe('1')
    expect([rowOf('apples'), rowOf('beans')]).toEqual(['3', '8'])
  })

  it('tells the count of a long sheet though 40 lines are mounted, and of a mounted line its place among all', () => {
    show(LONG)
    scrollTo(150)
    expect(host.querySelector('table')!.getAttribute('aria-rowcount')).toBe('301')
    expect(rowOf('crate 151')).toBe('153')
    expect(host.querySelector('.sheet-rows__room')!.getAttribute('aria-hidden')).toBe('true')
  })
})
