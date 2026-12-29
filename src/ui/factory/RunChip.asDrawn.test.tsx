// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it } from 'vitest'
import { CLASSIC_THEME } from '../../art/registry'
import { drawnAsFile, LATER_PHASE, pressPhase, showLaterNames } from '../../commands/phaseShownTestkit'
import { advancePlayback, chipWaits, useRun } from '../../factory'
import { loadSample } from '../../samples'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { RunChip } from './RunChip'

/** What the strip says that the lead waited for, by the name that the drawing of the phase in hand gives the shape. */

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

/** Until the run on the stage stands whole. */
function workOut(): void {
  for (let i = 0; i < 20_000 && useRun.getState().status !== 'ready'; i++) advancePlayback(1 / 60)
  expect(useRun.getState().status).toBe('ready')
}

afterEach(() => act(drawnAsFile))

describe('the strip under a phase that gives the shape another name', () => {
  it('names the shape that the lead waited longest for as the phase draws it, says it anew with the phase, and keeps the run', () => {
    const doc = loadSample('ai-software-factory', CLASSIC_THEME)!
    const shape = Object.values(doc.nodes).find((node) => node.label === 'CI pipeline')!
    useUI.setState({ appMode: 'factory', factoryView: 'build', scenarioId: null })
    useDoc.getState().setDocument(doc)
    useUI.getState().setScenario('s_release')
    useUI.getState().setFactoryView('build')
    useRun.getState().wantPart('lead')
    act(() => {
      showLaterNames({ [shape.id]: 'Proving ground' })
      pressPhase(null)
      useRun.getState().play()
      workOut()
      useRun.getState().pause()
    })
    const run = useRun.getState().run
    const host = document.createElement('div')
    const root = createRoot(host)
    act(() => root.render(<RunChip />))
    const waits = () => host.querySelector('[data-testid="run-chip-waits"]')?.textContent
    const file = waits()
    expect(file).toMatch(/^It waited .+, longest for CI pipeline\.$/)
    act(() => pressPhase(LATER_PHASE.id))
    expect(useRun.getState().run).toBe(run)
    expect(waits()).toBe(file?.replace('CI pipeline', 'Proving ground'))
    expect(chipWaits()).toBe(chipWaits())
    act(() => pressPhase(null))
    expect(waits()).toBe(file)
    act(() => root.unmount())
  })
})
