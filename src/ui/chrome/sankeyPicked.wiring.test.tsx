// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createDocument } from '../../model/defaults'
import { budget } from '../../model/testing/sankeys'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import type { AppMode } from '../../store/uiStore'
import { footInSimpleWords } from '../lean/simpleWords'
import { StatusBar } from '../StatusBar'
import { StageStatus } from './StageStatus'

/**
 * The words of a picked band, bar and Sankey in the status bar and in the region that a screen reader hears, in
 * a DOM without layout. The sentences themselves are held in sankeyPicked.test.ts; this is the wiring.
 */

const AMOUNTS = '“Salary” to “Budget”: 80, 80% of what “Budget” takes in.'
const BAND = `${AMOUNTS} Drag its dot to bend it.`
const BAR = '“Budget”: takes in 100, sends on 100.'
const WHOLE = 'Sankey: 9 bars, 8 bands, 100 in all.'

let host: HTMLDivElement
let root: Root

const hint = () => document.querySelector('.chrome-status__hint')?.textContent ?? null
const region = () => document.querySelector('[data-testid="stage-status"]')?.textContent?.trim() ?? null
const pick = (nodeIds: string[], edgeIds: string[] = []): void => act(() => useUI.getState().select({ nodeIds, edgeIds }))

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  useUI.setState({ appMode: 'basic', factoryView: 'build', showUI: true, selection: { nodeIds: [], edgeIds: [] }, shownNodeIds: null, shownBy: null, tool: 'select', gesture: null, editing: null, viewMode: '2d' })
  act(() => useDoc.setState({ doc: budget() }))
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  useUI.setState({ appMode: 'factory', factoryView: 'build', selection: { nodeIds: [], edgeIds: [] }, gesture: null })
  act(() => useDoc.setState({ doc: createDocument() }))
  vi.useRealTimers()
})

describe('a picked band, bar and Sankey in the status bar', () => {
  it.each(['basic', 'factory'] as AppMode[])('says what each carries in the %s interface, and the bar’s own sentence again for a pick that is none of them', (appMode) => {
    act(() => useUI.setState({ appMode }))
    act(() => root.render(<StatusBar />))
    const atRest = hint()
    pick([], ['e-Salary-Budget'])
    expect(hint()).toBe(BAND)
    pick(['Budget'])
    expect(hint()).toBe(BAR)
    const doc = useDoc.getState().doc
    pick(Object.keys(doc.nodes), Object.keys(doc.edges))
    expect(hint()).toBe(WHOLE)
    pick(['Salary', 'Budget'])
    expect(hint()).toBe('Drag to move them together. Use the Arrange menu to line them up or space them evenly.')
    pick([])
    expect(hint()).toBe(atRest)
  })

  it('follows an amount that changes under the pick', () => {
    act(() => root.render(<StatusBar />))
    pick([], ['e-Salary-Budget'])
    act(() => useDoc.getState().updateEdge('e-Salary-Budget', { value: 30 }))
    expect(hint()).toBe('“Salary” to “Budget”: 30, 60% of what “Budget” takes in. Drag its dot to bend it.')
  })

  it('reads on the line of the simple interface as it reads in the bar', () => {
    for (const said of [BAND, `${AMOUNTS} Enter changes the amount. Drag its dot to bend it.`, BAR, '“Budget”: takes in $100, sends on $80. $20 goes no further.', WHOLE, `${WHOLE} 3 bands are thinner than a line.`]) expect(footInSimpleWords(said)).toBe(said)
  })
})

describe('a picked band, bar and Sankey to a screen reader', () => {
  it('is heard in the words of the status bar when it is picked, and once more, with the new amount, when its amount changes', () => {
    vi.useFakeTimers()
    /** Longer than the region waits for the stage to settle and for a sentence to be read. */
    const settled = (): void => act(() => void vi.advanceTimersByTime(5_000))
    act(() => root.render(<StageStatus />))
    pick([], ['e-Salary-Budget'])
    settled()
    expect(region()).toBe(BAND)
    const changed = BAND.replace('80, 80%', '30, 60%')
    act(() => useDoc.getState().updateEdge('e-Salary-Budget', { value: 30 }))
    settled()
    expect(region()).toBe(changed)
    // Another change of the band leaves the region as it is: a sentence that is said a second time is made new text.
    act(() => useDoc.getState().updateEdge('e-Salary-Budget', { label: 'monthly' }))
    settled()
    expect(region()).toBe(changed)
    pick(['Budget'])
    settled()
    expect(region()).toBe('“Budget”: takes in 50, sends on 100. 50 starts here.')
  })
})
