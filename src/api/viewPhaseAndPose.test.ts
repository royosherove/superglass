import { describe, expect, it } from 'vitest'
import { createDocument } from '../model/defaults'
import type { ArchDocument, CameraPose } from '../model/types'
import { CAMERA, CAMERA_LEAST_ZOOM, WORLD } from '../model/validate'
import { applyOps } from './ops'
import { poseAsked, resolveUiActions, UiActionError } from './view'

/**
 * Two fields of the action `view`, as the server reads them: `phase` puts a phase of the drawing in hand on the
 * canvas, and `pose` lays the camera at a whole pose, written as a saved view of the file writes its own.
 */

/** A depot drawn in three phases, p1 to p3, and one saved view. */
const depot = (): ArchDocument =>
  applyOps(createDocument('Depot'), [
    { op: 'addShape', id: 'crane', kind: 'box', label: 'Crane' },
    { op: 'setPhase', name: 'Today' },
    { op: 'setPhase', name: 'Trial yard' },
    { op: 'setPhase', name: 'Whole port' },
    { op: 'saveView', name: 'Quay', position: [0, 900, 0], target: [0, 0, 0], projection: 'orthographic', zoom: 1 },
  ]).doc

const resolved = (action: unknown, doc = depot()): unknown => resolveUiActions(doc, [action])[0]

function refused(action: unknown, doc = depot()): string {
  try {
    resolveUiActions(doc, [action])
  } catch (error) {
    if (error instanceof UiActionError) return error.message
    throw error
  }
  return ''
}

const above: CameraPose = { position: [120, 640, -80], target: [120, 0, -80], projection: 'orthographic', zoom: 2.5 }
const fromTheSide: CameraPose = { position: [400, 300, 500], target: [10, 0, 20], projection: 'perspective', zoom: 1 }

describe('view: the phase in hand on the canvas', () => {
  it('is named by its id or its name, letter case aside, and relayed by its id', () => {
    const [, second] = depot().phases ?? []
    expect(resolved({ type: 'view', phase: second.id })).toEqual({ type: 'view', phase: second.id })
    expect(resolved({ type: 'view', phase: 'Trial yard' })).toEqual({ type: 'view', phase: second.id })
    expect(resolved({ type: 'view', phase: 'trial  YARD' })).toEqual({ type: 'view', phase: second.id })
  })

  it('null puts every phase back, and a phase goes beside a framing and with the word for a tab that presents', () => {
    const [first] = depot().phases ?? []
    expect(resolved({ type: 'view', phase: null })).toEqual({ type: 'view', phase: null })
    expect(resolved({ type: 'view', phase: 'Today', fit: 'all', evenPresenting: true })).toEqual({ type: 'view', fit: 'all', phase: first.id, evenPresenting: true })
    expect(resolved({ type: 'view', saved: 'Quay', phase: 'Today' })).toEqual({ type: 'view', saved: 'v1', phase: first.id })
  })

  it('a word that names no phase is refused in one sentence that names the phases there are', () => {
    const said = refused({ type: 'view', phase: 'Night shift' })
    expect(said).toContain('No phase “Night shift”. The phases are “Today”, “Trial yard”, “Whole port”.')
    expect(said.split('\n')).toHaveLength(1)
  })

  it('on a drawing with no phases the refusal says so and how one is made', () => {
    const said = refused({ type: 'view', phase: 'Today' }, createDocument('Bare'))
    expect(said).toContain('This drawing has no phases.')
    expect(said).toContain('setPhase')
  })

  it.each([[7], [true], [['Today']], [{ name: 'Today' }], ['']])('what is no text of a name is refused: %j', (written) => {
    expect(refused({ type: 'view', phase: written })).toContain('"phase" must be the id or the name of a phase, or null for every phase')
  })
})

describe('view: a whole pose of the camera', () => {
  it('is relayed as it was written, in the flat view and in 3D', () => {
    expect(resolved({ type: 'view', pose: above })).toEqual({ type: 'view', pose: above })
    expect(resolved({ type: 'view', pose: fromTheSide, evenPresenting: true })).toEqual({ type: 'view', pose: fromTheSide, evenPresenting: true })
  })

  it('takes the bounds of a saved view of the file, to their last number', () => {
    const farthest: CameraPose = { position: [CAMERA, -CAMERA, CAMERA], target: [0, 0, 0], projection: 'perspective', zoom: WORLD }
    expect(resolved({ type: 'view', pose: farthest })).toEqual({ type: 'view', pose: farthest })
    expect(poseAsked({ ...above, zoom: CAMERA_LEAST_ZOOM })).toEqual({ ...above, zoom: CAMERA_LEAST_ZOOM })
  })

  it('stands beside a phase and beside nothing else of the camera', () => {
    const [first] = depot().phases ?? []
    expect(resolved({ type: 'view', pose: above, phase: 'Today' })).toEqual({ type: 'view', pose: above, phase: first.id })
    for (const other of [{ saved: 'Quay' }, { mode: '3d' }, { preset: 'iso' }, { fit: 'all' }, { layers: ['Layer 1'] }, { zoom: 'in' }, { zoom: 150 }, { pan: 'left' }, { orbit: 'left' }, { projection: 'perspective' }]) {
      expect([other, refused({ type: 'view', pose: above, ...other })]).toEqual([other, expect.stringContaining('"pose" is the whole camera: give it alone, or with "phase".')])
    }
  })

  /** Each hostile pose with a word of the sentence that refuses it. */
  const hostile: ReadonlyArray<[string, unknown, string]> = [
    ['a text for the pose', 'above', '"pose" is the whole camera'],
    ['a list for the pose', [1, 2, 3], '"pose" is the whole camera'],
    ['nothing for the pose', null, '"pose" is the whole camera'],
    ['no position', { target: above.target, projection: above.projection, zoom: 1 }, '"pose.position" must be [x, y, z]'],
    ['no target', { position: above.position, projection: above.projection, zoom: 1 }, '"pose.target" must be [x, y, z]'],
    ['no projection', { position: above.position, target: above.target, zoom: 1 }, '"pose.projection" must be "perspective" or "orthographic"'],
    ['no zoom', { position: above.position, target: above.target, projection: above.projection }, '"pose.zoom" must be a number'],
    ['a field that a pose does not have', { ...above, roll: 3 }, 'a pose has no field "roll"'],
    ['a position of two numbers', { ...above, position: [1, 2] }, '"pose.position" must be [x, y, z]'],
    ['a position of four numbers', { ...above, position: [1, 2, 3, 4] }, '"pose.position" must be [x, y, z]'],
    ['a text for a number of the position', { ...above, position: [1, '2', 3] }, '"pose.position" must be [x, y, z]'],
    ['a number that is no number in the position', { ...above, position: [1, Number.NaN, 3] }, '"pose.position" must be [x, y, z]'],
    ['a number without end in the target', { ...above, target: [Number.POSITIVE_INFINITY, 0, 0] }, '"pose.target" must be [x, y, z]'],
    ['a position past the farthest camera', { ...above, position: [0, CAMERA + 1, 0] }, '"pose.position" must be [x, y, z]'],
    ['a target past the farthest camera', { ...above, target: [-CAMERA * 10, 0, 0] }, '"pose.target" must be [x, y, z]'],
    ['a text for the position', { ...above, position: '1,2,3' }, '"pose.position" must be [x, y, z]'],
    ['a camera that looks at where it stands', { ...above, target: above.position }, 'the same point'],
    ['a word that is no projection', { ...above, projection: 'fisheye' }, '"pose.projection" must be "perspective" or "orthographic"'],
    ['a number for the projection', { ...above, projection: 1 }, '"pose.projection" must be "perspective" or "orthographic"'],
    ['a zoom of nothing', { ...above, zoom: 0 }, '"pose.zoom" must be a number'],
    ['a zoom under nothing', { ...above, zoom: -2 }, '"pose.zoom" must be a number'],
    ['a zoom past the largest', { ...above, zoom: WORLD * 2 }, '"pose.zoom" must be a number'],
    ['a zoom that is no number', { ...above, zoom: Number.NaN }, '"pose.zoom" must be a number'],
    ['a zoom without end', { ...above, zoom: Number.POSITIVE_INFINITY }, '"pose.zoom" must be a number'],
    ['a text for the zoom', { ...above, zoom: '2' }, '"pose.zoom" must be a number'],
  ]

  it.each(hostile)('%s is refused whole, in one sentence', (_what, pose, word) => {
    const said = refused({ type: 'view', pose })
    expect(said).toContain(word)
    expect(said.split('\n')).toHaveLength(1)
    expect(typeof poseAsked(pose)).toBe('string')
  })

  it('a refusal says the bounds from the numbers that the file keeps', () => {
    expect(refused({ type: 'view', pose: { ...above, position: [0, CAMERA + 1, 0] } })).toContain(`three numbers from ${-CAMERA} to ${CAMERA}`)
    expect(refused({ type: 'view', pose: { ...above, zoom: 0 } })).toContain(`from ${CAMERA_LEAST_ZOOM} to ${WORLD}`)
  })
})

describe('view: what it asks for when nothing is given', () => {
  it('names the phase and the pose among its fields', () => {
    expect(refused({ type: 'view' })).toContain('"saved", "pose", "zoom", "pan", "orbit", "projection" and "phase"')
  })
})
