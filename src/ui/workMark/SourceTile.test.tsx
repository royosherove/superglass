// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { sourceWearsMark } from '../../workMark/words'
import { lineWithReviewer } from '../factory/simulate/model/fixtures'
import { LoadSection } from '../factory/simulate/panel/LoadSection'
import { setMark } from './edits'

/**
 * Simulate's list "Sources" on the real stores: a marked source wears its mark there,
 * as its work does on the stage, and an unmarked one the colour of the kind it sends, as it always did. The
 * drawing is Simulate's own small line: "Tickets" sends a task every twenty minutes.
 */

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const KIND_SAYS = 'Sends work of the kind: task'
const MARK = { color: '#cc79a7', glyph: 'rocket', form: 'diamond' } as const

let host: HTMLDivElement
let root: Root
const uiBefore = useUI.getState()

const row = () => host.querySelector<HTMLElement>('.sim-panel-source')!
const kindTile = () => row().querySelector<HTMLElement>('.sim-panel-tile')
const markTile = () => row().querySelector<HTMLElement>('[data-testid="source-mark"]')

beforeEach(() => {
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() => {
    useUI.setState({ appMode: 'factory', factoryView: 'simulate' })
    useDoc.getState().setDocument(lineWithReviewer())
    useUI.getState().setScenario(useDoc.getState().addScenario({ name: 'A week', load: 'stream' }))
  })
  act(() => root.render(<LoadSection />))
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  act(() => useUI.setState({ appMode: uiBefore.appMode, factoryView: uiBefore.factoryView, scenarioId: uiBefore.scenarioId }))
})

describe('the tile beside a source in Simulate’s list "Sources"', () => {
  it('is the colour of the kind of work it sends while the source has no mark, as it always was', () => {
    expect(row().textContent).toContain('Tickets')
    expect(kindTile()?.getAttribute('aria-label')).toBe(KIND_SAYS)
    expect(kindTile()?.style.background).not.toBe('')
    expect(markTile()).toBeNull()
  })

  it('is the source’s mark once it has one: its colour, its icon and its form, and it says both what is sent and that it is marked', () => {
    act(() => setMark(['tickets'], MARK))
    expect(kindTile()).toBeNull()
    expect(markTile()?.getAttribute('aria-label')).toBe(sourceWearsMark(KIND_SAYS))
    // The mark's own picture (MarkTile): the diamond in the mark's colour, with its icon drawn on it.
    expect(markTile()?.querySelector('polygon')?.parentElement?.getAttribute('fill')).toBe(MARK.color)
    expect(markTile()?.querySelectorAll('svg > g')).toHaveLength(2)
  })

  it('is the kind’s colour again when the mark is taken away', () => {
    act(() => setMark(['tickets'], MARK))
    act(() => setMark(['tickets'], null))
    expect(markTile()).toBeNull()
    expect(kindTile()?.getAttribute('aria-label')).toBe(KIND_SAYS)
  })
})
