import { afterEach, describe, expect, it, vi } from 'vitest'
import { useRun } from '../../factory'
import { otherLightOnStage } from './standing'

/** What the stage contract answers: the picture of a run (null: no run on the stage) and the shapes of the step in hand. */
const stage = vi.hoisted(() => ({ picture: null as object | null, step: [] as string[] }))

vi.mock('../../factory', async (original) => ({
  ...(await original<typeof import('../../factory')>()),
  stagePicture: () => stage.picture,
  stepShapes: () => stage.step,
}))

afterEach(() => {
  stage.picture = null
  stage.step = []
  useRun.setState({ playing: false })
})

describe('whether something else is lit on the stage', () => {
  it('is not with no run on the stage, playing or not', () => {
    expect(otherLightOnStage()).toBe(false)
    useRun.setState({ playing: true })
    stage.step = ['a']
    expect(otherLightOnStage()).toBe(false)
  })

  it('is not while a run is on the stage that neither plays nor is held on a step', () => {
    stage.picture = {}
    expect(otherLightOnStage()).toBe(false)
  })

  it('is while a run on the stage plays', () => {
    stage.picture = {}
    useRun.setState({ playing: true })
    expect(otherLightOnStage()).toBe(true)
  })

  it('is while a run on the stage is held on a step that touches shapes', () => {
    stage.picture = {}
    stage.step = ['a']
    expect(otherLightOnStage()).toBe(true)
  })
})
