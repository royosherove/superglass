// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { registerAdvice, useRun } from '../../../../factory'
import { adviseFactory } from '../../../../factory/advice'
import { hold, NEXT, TODAY, twoPhases } from '../../../../factory/runStore.phasesTestkit'
import { useDoc } from '../../../../store/docStore'
import { useUI } from '../../../../store/uiStore'
import { asOfPhaseOnStage, onPhaseOnStageChanged } from '../../../phases/advice'
import { useBuild } from '../store'
import { BuildDock } from './BuildDock'

/*
 * The dock of Build on the real stores, with the list of what is to fix as Build hands it to the runtime: on a
 * drawing of two phases with one shape more, "Lone audit", which comes in with the second phase and has no
 * connector (the list has an idea for it), and a last shape named "Deploy step", which comes in with it too
 * (the lines say where work ends).
 */

vi.mock('../goTo', () => ({ goToFinding: vi.fn() }))
vi.mock('../actions', () => ({ applyFix: vi.fn() }))

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

// jsdom lays nothing out and so scrolls nothing.
Element.prototype.scrollIntoView ??= () => {}

const LONE = 'Lone audit'
const LAST = 'Deploy step'

let host: HTMLDivElement
let root: Root
let stops: Array<() => void> = []

/** What the dock says: its lines and its list, as one text. */
const said = (): string => host.textContent ?? ''

beforeEach(() => {
  vi.useFakeTimers()
  // Through Basic and back: the store forgets under which view a run was last asked for.
  useUI.setState({ appMode: 'basic' })
  useUI.setState({ appMode: 'factory', factoryView: 'build', scenarioId: null, toasts: [], selection: { nodeIds: [], edgeIds: [] }, exporting: false })
  hold(null)
  useDoc.getState().setDocument(twoPhases())
  useBuild.setState({ showIdeas: true, openFinding: null })
  useDoc.getState().updateNode('late', { label: LAST })
  useDoc.getState().addNode({ id: 'lone', label: LONE, layerId: useDoc.getState().doc.nodes.late.layerId, x: 900, z: 900, phase: NEXT })
  const advise = asOfPhaseOnStage(adviseFactory)
  stops = [registerAdvice(advise), onPhaseOnStageChanged(() => registerAdvice(advise))]
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  stops.forEach((stop) => stop())
  hold(null)
  vi.useRealTimers()
})

function showDock(): void {
  act(() => root.render(<BuildDock />))
  act(() => useRun.getState().play())
}

describe('the dock of Build on a drawing with phases', () => {
  it('with all phases at once names the shapes that come in with a later phase, in its lines and in its list', () => {
    showDock()
    expect(said()).toContain(LAST)
    expect(said()).toContain(LONE)
  })

  it('with the first phase holding names no shape that the phase lacks, in its lines and in its list', () => {
    act(() => hold(TODAY))
    showDock()
    expect(useRun.getState().status).toBe('ready')
    expect(said()).toContain('To fix')
    expect(said()).not.toContain(LONE)
    expect(said()).not.toContain(LAST)
  })

  it('with the second phase holding names them again', () => {
    act(() => hold(NEXT))
    showDock()
    expect(said()).toContain(LAST)
    expect(said()).toContain(LONE)
  })
})
