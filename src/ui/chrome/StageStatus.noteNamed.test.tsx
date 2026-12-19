// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { selectWhereTheyStand } from '../../commands/context'
import { resetApp } from '../../commands/defs/testkit'
import { createEdge } from '../../model/defaults'
import { NOTE_WORDS, stickyNote } from '../../model/testing/documentNote'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { StageStatus } from './StageStatus'

/*
 * What a screen reader hears of a sticky note that is a small document: the status region over the real stores,
 * with the note selected and with a connector that leaves it selected.
 */

let host: HTMLDivElement
let root: Root

beforeEach(() => {
  vi.useFakeTimers()
  resetApp()
  const { doc } = useDoc.getState()
  const [other] = Object.values(doc.nodes)
  const note = { ...stickyNote(other.layerId), id: 'note' }
  const line = createEdge({ id: 'line', source: 'note', target: other.id })
  useDoc.setState({ doc: { ...doc, nodes: { ...doc.nodes, note }, edges: { ...doc.edges, line } } })
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() => root.render(<StageStatus />))
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  vi.useRealTimers()
})

const heard = (): string | null => host.querySelector('[data-testid="stage-status"]')?.textContent ?? null
/** A second passes: longer than the region waits for the changes of one action. */
const settle = (): void => act(() => void vi.advanceTimersByTime(1000))

it('says a selected note by its words, without its marks', () => {
  act(() => selectWhereTheyStand(['note']))
  settle()
  expect(heard()).toMatch(new RegExp(`^${NOTE_WORDS}, .+, selected$`))
})

it('says a selected connector that leaves the note by the words of the note', () => {
  act(() => useUI.getState().select({ nodeIds: [], edgeIds: ['line'] }))
  settle()
  expect(heard()).toContain(`from ${NOTE_WORDS} to `)
})
