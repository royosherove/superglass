// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { bridge } from '../../scene/bridge'
import type { CameraApi } from '../../scene/bridge'
import { handToTheStage } from '../../scene/readersStage'
import { useUI } from '../../store/uiStore'
import { FROM_THE_FRONT, headingFor, suitTheFrame } from './phoneView'
import { BAR_ACTS } from './readerBarActs'

describe('the heading of a diagram that is shown for a phone', () => {
  it('is near the front in an upright frame, and the corner, as everywhere else, in a wide one', () => {
    expect([[390, 508], [360, 404], [390, 844], [414, 342]].map(([width, height]) => headingFor({ width, height }))).toEqual(Array(4).fill(FROM_THE_FRONT))
    expect([[590, 342], [844, 390]].map(([width, height]) => Math.round(headingFor({ width, height })))).toEqual([35, 35])
  })
})

describe('the view of a diagram that is shown for a phone', () => {
  const pose = { position: [0, 100, 100], target: [0, 0, 0], projection: 'perspective' }
  const cameraOf = (automatic: boolean) => ({ setView: vi.fn(), orbitBy: vi.fn(), fit: vi.fn(), getPose: () => pose, framingIsAutomatic: () => automatic })
  const stand = (camera: ReturnType<typeof cameraOf>): void => void (bridge.camera = camera as unknown as CameraApi)

  afterEach(() => {
    bridge.camera = null
    handToTheStage({ fits: undefined })
    useUI.setState({ viewMode: '2d' })
  })

  it('is given at once, and again by Fit from any angle of the reader', () => {
    const camera = cameraOf(true)
    useUI.setState({ viewMode: '3d' })
    stand(camera)
    suitTheFrame(window)
    expect([camera.setView.mock.calls, camera.fit.mock.calls]).toEqual([[['iso', { animate: false }]], [['all', { animate: false }]]])
    pose.position = [100, 5, -100]
    BAR_ACTS.fit.run()
    expect([camera.setView.mock.calls[1], camera.fit.mock.calls[1]]).toEqual([['iso', { animate: true }], ['all', { animate: true }]])
  })

  it('is left to a drawing that opens with a start view of its own', () => {
    const camera = cameraOf(false)
    stand(camera)
    suitTheFrame(window)
    BAR_ACTS.fit.run()
    expect([camera.setView.mock.calls, camera.fit.mock.calls]).toEqual([[], [['all']]])
  })
})
