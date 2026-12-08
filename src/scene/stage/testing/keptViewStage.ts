import { CameraControlsImpl } from '@react-three/drei'
import type { RootStore } from '@react-three/fiber'
import * as THREE from 'three'
import { afterEach, beforeEach, expect, vi } from 'vitest'
import { useRun } from '../../../factory/runStore'
import { createDocument, createLayer, createNode } from '../../../model/defaults'
import type { ArchDocument, CameraPose, ID } from '../../../model/types'
import { useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'
import type { CameraApi } from '../../bridge'
import { FOV_DEG, FREE_WATCH } from '../constants'
import type { View } from '../math'
import { framingIsAutomatic, registerRig, Rig } from '../Rig'
import { StageControls } from '../StageControls'

/**
 * The stage the cases of the kept view stand on (keptView.test.ts, keptViewOut.test.ts): a real rig with its two
 * cameras, the library's controls and the stores, the frames driven by hand, and what the cases say of a view.
 */

CameraControlsImpl.install({ THREE })

const STAGE = { width: 1280, height: 720 }
/** One frame of the stage, in seconds: the most a frame counts for (`LONGEST_FRAME`), so a fit lands within six. */
export const FRAME = 0.1
/** More frames than any move of the rig's lasts. */
export const TO_REST = 12

/** What the cases read of the rig beside its public words. */
interface Inside {
  motion: { goal(): View; moving: boolean }
  camera: { scale: number }
  autoFit: boolean
  owed: boolean
  framedInto: unknown
  askedOnGround: number
  built: View | null
  atWork: boolean
  madeRoom: boolean
}

/** A part of the stage that a dialog hanging over it leaves free, for a mark that is brought into view beside it. */
export const BESIDE = { x: 0, y: 0, width: 420, height: 420 }

export interface Kit {
  rig: Rig
  cam: Required<Pick<CameraApi, 'keepView' | 'giveViewBack' | 'forgetKeptView'>> & CameraApi
  inside: Inside
  /** Draws frames: the controls first, then the rig, as the stage does. */
  frames: (count?: number) => void
  /** The stage takes another size. */
  resize: (width: number, height: number) => void
}

let kit: Kit | null = null

/** Two shapes on the ground and two on a layer above, far enough apart that one of them is a small part of the drawing. */
export function drawing(id = 'kept-view'): ArchDocument {
  const doc = createDocument(id)
  doc.id = id
  doc.settings.layerSpacing = 300
  doc.layers[0].id = 'base'
  doc.groundLayerId = 'base'
  doc.layers.push(createLayer('Top', 1, 'top'))
  const places: Array<[ID, string, number, number]> = [
    ['a', 'base', -900, -300],
    ['b', 'base', 900, 300],
    ['c', 'top', -400, 200],
    ['d', 'top', 500, -250],
  ]
  for (const [nodeId, layerId, x, z] of places) doc.nodes[nodeId] = createNode({ id: nodeId, layerId, x, z })
  return doc
}

/** A shape more on the ground, far outside what the drawing takes: an arrival no view of the drawing holds. */
export function arrives(id: ID): void {
  const doc = useDoc.getState().doc
  useDoc.setState({ doc: { ...doc, nodes: { ...doc.nodes, [id]: createNode({ id, layerId: 'base', x: 6000, z: 4000 }) } } })
}

export function mount(mode: '2d' | '3d' = '2d', appMode: 'factory' | 'basic' = 'factory'): Kit {
  useRun.setState({ cameraHeld: false, followCase: null, playing: false })
  useUI.setState({ appMode, viewMode: mode, projection: 'perspective', selection: { nodeIds: [], edgeIds: [] }, showUI: true, exporting: false, presenting: false, gesture: null, diagramTransition: null, dive: true, reveal: false, shownNodeIds: null })
  useDoc.getState().setDocument(drawing())
  const canvas = document.createElement('canvas')
  document.body.appendChild(document.createElement('div')).appendChild(canvas)
  const size = { ...STAGE }
  canvas.getBoundingClientRect = () => new DOMRect(0, 0, size.width, size.height)
  const lens = new THREE.PerspectiveCamera(FOV_DEG, size.width / size.height, 1, 100000)
  const parallel = new THREE.OrthographicCamera(-size.width / 2, size.width / 2, size.height / 2, -size.height / 2, 1, 100000)
  const state = { size, gl: { domElement: canvas }, camera: lens as THREE.Camera, invalidate: () => {}, set: (part: { camera: THREE.Camera }) => Object.assign(state, part) }
  const controls = new StageControls(lens, canvas)
  const rig = new Rig({ store: { getState: () => state } as unknown as RootStore, controls, lens, parallel })
  rig.start()
  const forget = registerRig(rig)
  const frames = (count = 1): void => {
    for (let i = 0; i < count; i++) {
      controls.update(FRAME)
      rig.frame(FRAME)
    }
  }
  const resize = (width: number, height: number): void => {
    Object.assign(size, { width, height })
    rig.resize()
  }
  frames(TO_REST)
  kit = { rig, cam: rig.api as Kit['cam'], inside: rig as unknown as Inside, frames, resize }
  const made = kit
  made.rig.dispose = ((dispose) => () => {
    forget()
    dispose.call(rig)
    canvas.parentElement?.remove()
  })(rig.dispose)
  return made
}

/** Said once at the head of a file of cases: the rig's looks at the stage (`watchFree`) come when a case says, and every stage is taken down after its case. */
export function stageForEachCase(): void {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
  })
  afterEach(() => {
    kit?.rig.dispose()
    kit = null
    vi.useRealTimers()
  })
}

/** The rig's next look at the stage, and the frames of whatever it began. */
export function looks(made: Kit): void {
  vi.advanceTimersByTime(FREE_WATCH)
  made.frames(TO_REST)
}

export const text = (pose: CameraPose): string => JSON.stringify(pose)
const numbers = (pose: CameraPose): number[] => [...pose.position, ...pose.target, pose.zoom]

/** Rule 9 in 3D: each number of the pose within one part in 10^9 of what it was. */
export function expectSamePlace(now: CameraPose, was: CameraPose): void {
  expect(now.projection).toBe(was.projection)
  const span = Math.max(...numbers(was).map(Math.abs), 1)
  numbers(now).forEach((value, i) => expect(Math.abs(value - numbers(was)[i]), `number ${i} of the pose`).toBeLessThanOrEqual(span * 1e-9))
}

/** Everything a caller may count on at home, as text (the flat view; in 3D the place is held by `expectSamePlace`). */
export function standing(made: Kit): string {
  return JSON.stringify({ pose: made.cam.getPose(), zoom: made.cam.getZoomPercent(), automatic: framingIsAutomatic() })
}

/** A stage smaller both ways than the one the cases open on. */
export const SMALLER = [1000, 600] as const

/** What a change of the stage's size alone leaves of a view (`prepare` places it; left out, the view the stage opens with), with no view kept: `standing`. */
export function afterResizeAlone(mode: '2d' | '3d', prepare: (made: Kit) => void = () => {}): string {
  const made = mount(mode)
  prepare(made)
  made.frames(TO_REST)
  made.resize(...SMALLER)
  made.frames(TO_REST)
  const stands = standing(made)
  made.rig.dispose()
  return stands
}

/**
 * The view stands as `standing` said of another rig, which came there by another reckoning: the place and the
 * read-out within rule 9's bound (no text is pinned between two reckonings), the framing as it was said.
 */
export function expectStandsAs(made: Kit, stands: string): void {
  const was = JSON.parse(stands) as { pose: CameraPose; zoom: number; automatic: boolean }
  expectSamePlace(made.cam.getPose(), was.pose)
  expect(Math.abs(made.cam.getZoomPercent() / was.zoom - 1), 'the read-out').toBeLessThanOrEqual(1e-9)
  expect(framingIsAutomatic()).toBe(was.automatic)
}

/** Out to one shape and to rest there, as the small map goes. */
export function out(made: Kit, what: 'all' | readonly ID[] = ['a']): void {
  made.cam.fit(what)
  made.frames(TO_REST)
}

/** Home, with the frames the way takes and the one the landing asks for, in which the controls come to rest; resolves with the way home. */
export async function home(made: Kit): Promise<void> {
  const landed = made.cam.giveViewBack()
  made.frames(TO_REST)
  await landed
  made.frames(1)
}
