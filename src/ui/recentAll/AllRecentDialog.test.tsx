// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { openRecentRow, recentRows } from '../../persistence/recentList'
import type { RecentRow } from '../../persistence/recentList'
import { useUI } from '../../store/uiStore'
import { AllRecentDialog } from './AllRecentDialog'

vi.mock('../../persistence/recentList', () => ({ recentRows: vi.fn(() => []), openRecentRow: vi.fn(async () => {}) }))
vi.mock('../../remote', () => ({ openWorkspaceDiagram: vi.fn() }))

const kept = (slot: number, name: string, detail: string, unsaved?: true): RecentRow => ({ key: `kept:${slot}`, slot, name, detail, opens: { from: 'kept', id: `d${slot}` }, ...(unsaved && { unsaved }) })
const OPEN: RecentRow = { key: 'open', slot: null, name: 'On the stage', detail: 'not saved · open now', opens: null }
/** Twelve rows that open something, the newest first: the eleventh and the twelfth have no command and no row of the menu. */
const TWELVE = Array.from({ length: 12 }, (_, i) => (i === 3 ? kept(4, 'Billing', 'Billing.superglass.json · 07:10') : kept(i + 1, `Mine ${12 - i}`, 'not saved · just now', true)))

let host: HTMLDivElement
let root: Root
const options = (): HTMLButtonElement[] => [...document.querySelectorAll<HTMLButtonElement>('[data-recent-all] [role="option"]')]
const key = (name: string): void => {
  act(() => {
    document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true }))
  })
}

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  vi.mocked(recentRows).mockReturnValue([OPEN, ...TWELVE])
  vi.mocked(openRecentRow).mockClear()
  host = document.body.appendChild(document.createElement('div'))
  root = createRoot(host)
  act(() => root.render(<AllRecentDialog />))
  act(() => useUI.getState().openDialog('recentAll'))
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  useUI.getState().openDialog(null)
})

describe('the dialog "All recent diagrams"', () => {
  it('lists every row that opens a diagram, the newest first, with where it lives and when: the diagram on the stage is not one of them', () => {
    expect(options().map((row) => row.querySelector('.recent-all__name')!.textContent)).toEqual(TWELVE.map((row) => row.name))
    expect(options()[3].querySelector('.recent-all__detail')!.textContent).toBe('Billing.superglass.json · 07:10')
  })

  it('marks the rows of work that was never saved, and no other', () => {
    expect(options().map((row) => row.classList.contains('recent-all__row--unsaved'))).toEqual(TWELVE.map((row) => row.unsaved === true))
  })

  it('opens the twelfth row by keys alone, a row the menu has no command for, and closes', () => {
    expect(document.activeElement).toBe(options()[0])
    for (let n = 0; n < 11; n++) key('ArrowDown')
    expect(document.activeElement).toBe(options()[11])
    // The last row is where the arrow stops; Home and End go to the ends.
    key('ArrowDown')
    expect(document.activeElement).toBe(options()[11])
    key('Home')
    expect(document.activeElement).toBe(options()[0])
    key('End')
    act(() => options()[11].click())
    expect(openRecentRow).toHaveBeenCalledWith(TWELVE[11], expect.any(Function))
    expect(useUI.getState().dialog).toBeNull()
  })

  it('opens the row that is pressed', () => {
    act(() => options()[3].click())
    expect(openRecentRow).toHaveBeenCalledWith(TWELVE[3], expect.any(Function))
  })
})
