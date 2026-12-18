import type { InstancedBufferGeometry, InterleavedBufferAttribute, Mesh, Object3D } from 'three'
import { state } from '../nodes/ringStage.testkit'
import type { MarkDrawn } from './markMesh'
import { MARKS_NAME } from './named'

/**
 * For the tests of the marks at the corners of shapes on the stage of `../nodes/ringStage.testkit`: what the
 * scene holds of them and what the graphics card was handed.
 */

/** Every object of the marks in the scene. */
export function objects(): Mesh[] {
  const found: Mesh[] = []
  state().scene.traverse((object: Object3D) => void (object.name === MARKS_NAME && found.push(object as Mesh)))
  return found
}
export const geometry = (): InstancedBufferGeometry => objects()[0].geometry as InstancedBufferGeometry
export const handed = () => (geometry().getAttribute('stands') as InterleavedBufferAttribute).data
/** The graphics card takes what it was handed, as a drawing has it do. */
export function drawn(): void {
  handed().clearUpdateRanges()
  handed().onUploadCallback()
}
/** The marks as the camera of the stage sees them. */
export const seen = (): MarkDrawn[] => (objects()[0].userData.seen as () => MarkDrawn[])()
