// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { factoryDoc } from '../../../factory/engine/testkit'
import { useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'
import { RecordingCard } from './RecordingCard'
import { useStory } from './store'

/**
 * The recording card's first line, before the first click: it says what a step is, so that a person who turned
 * Record on without having read the tab knows what the clicks make.
 */

let host: HTMLDivElement
let root: Root

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  useUI.setState({ appMode: 'factory', factoryView: 'story', scenarioId: null, tool: 'select', presenting: false, exporting: false })
  useDoc.getState().setDocument(
    factoryDoc(
      [
        { id: 'chat', label: 'Chat message', role: 'source', by: 'system', makes: 'request', every: 600, varies: 0 },
        { id: 'agent', label: 'Agent', by: 'agent', takes: 100, varies: 0 },
      ],
      [{ id: 'e1', from: 'chat', to: 'agent' }],
    ),
  )
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => {
    useStory.setState({ recording: false, asking: null })
    root.unmount()
  })
  host.remove()
})

describe('the recording card, before the first click', () => {
  it('says what a step is and what the clicks do', () => {
    act(() => useStory.setState({ recording: true, asking: null }))
    act(() => root.render(<RecordingCard />))
    expect(host.querySelector('[data-testid="recording-instruction"]')?.textContent).toBe('A step is one move of the work. Click where it starts, then each shape it goes to.')
  })
})
