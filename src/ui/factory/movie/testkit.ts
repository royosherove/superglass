import type { RootStore } from '@react-three/fiber'
import { vi } from 'vitest'
import { runBeats, useRun } from '../../../factory'
import { driveByMovie } from '../../../factory/movie/driving'
import type { CameraPose } from '../../../model/types'
import { ticketToPullRequest } from '../../../samples/factory/ticketToPullRequest'
import { bridge } from '../../../scene/bridge'
import type { CameraApi } from '../../../scene/bridge'
import { useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'
import { stopFilm } from './driver'
import { useMovie } from './store'

/** For this folder's tests alone: a stage with a told story on it and a camera that goes where it is told. */
export interface StandIn {
  pose: CameraPose
  /** Every pose the camera was told to take, in order. */
  placed: CameraPose[]
  /** Whether the camera takes a person's hand. */
  input: boolean
  /** How many times the camera was told to travel to a pose, as against being placed there at once. */
  flown: number
}

/** A canvas in an element of its own, as the stage's stands on the page; none where the test has no page. */
function canvasOnPage(): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null
  document.body.replaceChildren()
  const canvas = document.createElement('canvas')
  document.body.appendChild(document.createElement('div')).appendChild(canvas)
  return canvas
}

/** The example "A ticket becomes a merged pull request" on a stage of 1200 x 800, in AI factory, in the Movie view's part, told and paused before its first step. */
export function stageWithStory(): StandIn {
  const camera: StandIn = { pose: { position: [600, 900, 700], target: [0, 0, 0], projection: 'perspective', zoom: 1 }, placed: [], input: true, flown: 0 }
  bridge.camera = {
    getPose: () => camera.pose,
    setPose: (pose: CameraPose, opts?: { animate?: boolean }) => {
      if (opts?.animate !== false) camera.flown += 1
      camera.placed.push(pose)
      camera.pose = pose
      return Promise.resolve()
    },
    setInputEnabled: (on: boolean) => {
      camera.input = on
    },
    // The stand-in frames nothing by itself: a fit leaves the camera where it is.
    fit: () => {},
  } as unknown as CameraApi
  const stage = { size: { width: 1200, height: 800 }, invalidate: () => {}, gl: { domElement: canvasOnPage() } }
  bridge.store = { getState: () => stage } as unknown as RootStore
  useUI.setState({ appMode: 'factory', factoryView: 'movie', scenarioId: null, toasts: [], exporting: false, presenting: false, showUI: true, viewMode: '3d', projection: 'perspective' })
  useDoc.getState().setDocument(ticketToPullRequest())
  useRun.setState({ speed: 1, motion: 'beats', cameraHeld: false })
  useRun.getState().wantPart('lead')
  useRun.getState().ensure()
  useRun.getState().restart()
  useMovie.setState({ chosen: {}, named: null, said: null, taken: false, filming: false, moving: false, asking: null, drew: null })
  if (runBeats().length === 0) throw new Error('The story of the test has no step told')
  return camera
}

/** Puts the stage away: the film stopped, nobody at the camera, no stage. */
export function stageAway(): void {
  stopFilm(true)
  driveByMovie(false)
  bridge.camera = null
  bridge.store = null
}

/** The driver's frames, stepped by the test: what it answers draws `count` frames, each `ms` after the one before. */
export function steppedFrames(): (count: number, ms?: number) => void {
  let clock = 1000
  let next: ((time: number) => void) | null = null
  vi.stubGlobal('requestAnimationFrame', (run: (time: number) => void) => {
    next = run
    return 1
  })
  vi.stubGlobal('cancelAnimationFrame', () => {
    next = null
  })
  vi.spyOn(performance, 'now').mockImplementation(() => clock)
  return (count, ms = 50) => {
    for (let i = 0; i < count; i++) {
      clock += ms
      const run = next
      next = null
      run?.(clock)
    }
  }
}
