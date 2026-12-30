import { afterEach, expect, it } from 'vitest'
import { onStageOf, stageFrame } from './frame'

/*
 * A film lays out the readable names in the frame of its picture, and what hangs on a name is placed for the
 * stage: where a box of the picture lies on the stage, for a picture of the stage's own shape and of two others.
 */

const STAGE = { width: 800, height: 600 }
const NAME = { x: 300, y: 200, width: 60, height: 16, said: 'Crane' }
const before = { width: stageFrame.width, height: stageFrame.height }

afterEach(() => void Object.assign(stageFrame, before))

it.each([
  ['of the shape of the stage has it where the picture has it', { width: 800, height: 600 }, { x: 300, y: 200 }],
  ['wider than the stage has a strip on the left that is taken off', { width: 1000, height: 600 }, { x: 200, y: 200 }],
  ['taller than the stage has a strip above that is taken off', { width: 800, height: 700 }, { x: 300, y: 150 }],
])('a box of a picture %s, and keeps all else of it', (_picture, frame, at) => {
  Object.assign(stageFrame, frame)
  expect(onStageOf(NAME, STAGE)).toEqual({ ...NAME, ...at })
})
