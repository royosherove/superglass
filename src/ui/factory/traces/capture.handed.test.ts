import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CLASSIC_THEME } from '../../../art/registry'
import { stageFor } from '../../../export/story/capture'
import { advancePlayback, HANDED_REFUSALS, useRun } from '../../../factory'
import type { CameraPose } from '../../../model/types'
import { loadSample } from '../../../samples'
import { bridge } from '../../../scene/bridge'
import type { CameraApi } from '../../../scene/bridge'
import { useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'
import { startViewLifecycle } from '../lifecycle'
import { registerFactoryView } from '../slots'

/**
 * A picture of the results that ends over a run that was handed in while the export was in flight:
 * the capture's way back does not put the what-if back and does not ask for the comparison again,
 * so that nobody is told two reasons they did not ask for. A person cannot hand a record in while an export is in
 * flight; an agent or a script might. On the real stores, the real playback and the real lifecycle of the views,
 * with stand-in views and a stand-in camera, as the capture's own tests have them. The record is MADE UP: a copy
 * of the simulated run, said to be recorded.
 */

vi.mock('../../../export/image', () => ({ captureImage: vi.fn() }))

/** The example's scenario with a load, and its what-if. */
const WITH_LOAD = 's_ticket'

const toasts = (): string[] => useUI.getState().toasts.map((toast) => toast.message)

function standInCamera(): CameraApi {
  let pose: CameraPose = { position: [10, 20, 30], target: [0, 0, 0], zoom: 1, projection: 'perspective' }
  return {
    getPose: () => pose,
    setPose: (to: CameraPose) => {
      pose = to
      return Promise.resolve()
    },
    fit: () => undefined,
    setInputEnabled: () => undefined,
  } as unknown as CameraApi
}

async function whole(): Promise<void> {
  for (let tries = 0; tries < 500 && useRun.getState().status !== 'ready'; tries++) await new Promise((resolve) => setTimeout(resolve, 10))
  expect(useRun.getState().status).toBe('ready')
}

let unregister: Array<() => void> = []
let stopLifecycle: (() => void) | null = null
let frames: ReturnType<typeof setInterval> | null = null

beforeEach(async () => {
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => undefined, removeItem: () => undefined })
  const doc = loadSample('ticket-to-pull-request', CLASSIC_THEME)
  if (!doc) throw new Error('The example did not load')
  useUI.getState().setAppMode('factory')
  useUI.setState({ factoryView: 'build', sidePanel: 'design', exporting: false, toasts: [] })
  useDoc.getState().setDocument(doc)
  useUI.getState().setScenario(WITH_LOAD)
  useUI.getState().showOnly(null)
  useUI.getState().clearSelection()
  bridge.camera = standInCamera()
  unregister = [
    registerFactoryView('build', { part: 'lead' }),
    registerFactoryView('story', { part: 'lead', needsRun: true }),
    registerFactoryView('simulate', { part: 'load', needsRun: true }),
    registerFactoryView('observe', { part: 'keep', needsRun: true }),
  ]
  stopLifecycle = startViewLifecycle()
  await Promise.resolve()
  await Promise.resolve()
  const run = useRun.getState()
  run.setSpeed(1)
  run.follow(null)
  run.setPart('lead')
  run.rerun()
  // The stage draws frames by itself, as it does in the app.
  frames = setInterval(() => advancePlayback(0.1, true), 5)
})

afterEach(async () => {
  if (frames !== null) clearInterval(frames)
  frames = null
  useRun.getState().unload()
  useRun.getState().setWhatIf(null)
  if (useRun.getState().playing) useRun.getState().pause()
  stopLifecycle?.()
  stopLifecycle = null
  for (const stop of unregister.splice(0)) stop()
  await Promise.resolve()
  bridge.camera = null
  useUI.setState({ exporting: false })
  vi.unstubAllGlobals()
})

describe('a picture of the results that ends over a run handed in meanwhile', () => {
  it('says nothing: the what-if is not put back and the comparison is not asked again, and the record stays on the stage', async () => {
    const second = useDoc.getState().doc.factory?.scenarios.find((one) => one.id === WITH_LOAD)?.whatIfs?.find((one) => one.name === 'A second reviewer')
    if (!second) throw new Error('The example has no such what-if')
    // The capture begins with a what-if on the stage, which the runtime compares with "No what-if".
    useRun.getState().setPart('load')
    useRun.getState().setWhatIf(second.id)
    await whole()
    expect(useRun.getState().whatIf).toBe(second.id)
    expect(useRun.getState().comparing).not.toBeNull()
    const back = await stageFor('results')
    await whole()
    // While it is in flight a record is handed in: the runtime puts the what-if aside and compares nothing.
    const record = { ...useRun.getState().run!, source: 'recorded' as const, whatIf: undefined }
    expect(useRun.getState().load(record)).toBe(true)
    expect(useRun.getState()).toMatchObject({ handed: true, whatIf: null, comparing: null })
    useUI.setState({ toasts: [] })
    await back()
    expect(toasts()).toEqual([])
    for (const reason of [HANDED_REFUSALS.whatIf, HANDED_REFUSALS.compare]) expect(toasts().join(' ')).not.toContain(reason)
    expect(useRun.getState().run).toBe(record)
    expect(useRun.getState().handed).toBe(true)
  })

  it('with no run handed in the way back is what it was: the what-if and the comparison are there again', async () => {
    const second = useDoc.getState().doc.factory?.scenarios.find((one) => one.id === WITH_LOAD)?.whatIfs?.find((one) => one.name === 'A second reviewer')
    if (!second) throw new Error('The example has no such what-if')
    useRun.getState().setPart('load')
    useRun.getState().setWhatIf(second.id)
    await whole()
    const compared = useRun.getState().comparing?.what
    const back = await stageFor('results')
    await whole()
    // A view took another what-if in hand meanwhile, and stopped comparing.
    useRun.getState().setWhatIf(null)
    await whole()
    useRun.getState().compare(null)
    await back()
    await whole()
    expect(useRun.getState().whatIf).toBe(second.id)
    expect(useRun.getState().comparing?.what).toBe(compared)
  })
})
