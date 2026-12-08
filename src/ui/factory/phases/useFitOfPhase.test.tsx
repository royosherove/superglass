// @vitest-environment jsdom
import { act, StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { bridge } from '../../../scene/bridge'
import { useUI } from '../../../store/uiStore'
import { useFitOfPhase } from './useFitOfPhase'

const rig = vi.hoisted(() => ({ automatic: true }))
vi.mock('../../../scene/stage/Rig', () => ({ framingIsAutomatic: () => rig.automatic }))
vi.mock('../../../scene/stage/freeNow', () => ({ freeNow: () => null }))

/* The fit the view "Phases" asks of the stage: once the room has the view's word, and when a phase is reached. */

let host: HTMLDivElement
let root: Root
const fit = vi.fn()
const was = bridge.camera

function Fits({ said }: { said: boolean }) {
  useFitOfPhase(said)
  return null
}

const open = (said = true) => act(async () => root.render(<Fits said={said} />))
const hold = (phase: string | null) => act(async () => useUI.setState({ phaseHolds: phase === null ? null : { phase, shapes: [], gone: [] } }))

beforeAll(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
})

beforeEach(() => {
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  rig.automatic = true
  fit.mockClear()
  bridge.camera = { fit } as unknown as typeof bridge.camera
  useUI.setState({ phaseHolds: null })
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  bridge.camera = was
})

describe('the stage takes the phase’s own fit', () => {
  it('asks a fit of everything once the room has the view’s word, with no phase in hand: mounted once, as a build mounts', async () => {
    await open()
    expect(fit.mock.calls).toEqual([['all']])
  })

  it('asks the same fit, and nothing else, where every effect runs twice as a component mounts, as on a development server', async () => {
    await act(async () => root.render(<StrictMode><Fits said /></StrictMode>))
    expect(fit.mock.calls).toEqual([['all'], ['all']])
  })

  it('asks nothing before the room has the view’s word, whatever phase holds the stage; then once', async () => {
    await open(false)
    await hold('p_scale')
    expect(fit).not.toHaveBeenCalled()
    await open()
    expect(fit.mock.calls).toEqual([['all']])
  })

  it('asks it again each time another phase holds the stage, and when none does any more', async () => {
    await open()
    fit.mockClear()
    await hold('p_today')
    await hold('p_pilot')
    await hold('p_scale')
    await hold(null)
    expect(fit.mock.calls).toEqual([['all'], ['all'], ['all'], ['all']])
  })

  it('asks it once as the view opens with a phase in hand', async () => {
    await hold('p_scale')
    await open()
    expect(fit.mock.calls).toEqual([['all']])
  })

  it('leaves a view a person placed where it is', async () => {
    rig.automatic = false
    await open()
    await hold('p_scale')
    expect(fit).not.toHaveBeenCalled()
  })
})
