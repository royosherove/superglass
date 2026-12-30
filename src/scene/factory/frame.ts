import { Vector2 } from 'three'
import type { WebGLRenderer } from 'three'

/**
 * The frame the run is drawn in, as the shaders of the work and of the plates need it: the size of the
 * drawing buffer, and how many of its pixels one pixel of the stage covers.
 *
 * On the stage that is the device's pixel ratio. In an export the drawing buffer is the picture's size while
 * the stage keeps its own: the picture shows what the stage shows, scaled to fit, so one pixel of the stage
 * covers the smaller of the two ratios there. Everything that keeps one size on screen (a callout, the
 * caption, the least size of a tile) is measured in pixels of the stage and multiplied by this, which is what
 * puts them in an exported picture as large as they were seen.
 */
export const stageFrame = {
  /** Shared by every material that needs them: one object each, updated once a frame. */
  resolution: { value: new Vector2(1, 1) },
  pixelRatio: { value: 1 },
  /** The frame in pixels of the stage. */
  width: 1,
  height: 1,
}

const buffer = new Vector2()

/** Reads the frame about to be drawn. Called once a frame, before anything is written for it. */
export function readStageFrame(gl: WebGLRenderer, stage: { width: number; height: number }): void {
  gl.getDrawingBufferSize(buffer)
  const width = Math.max(1, buffer.x)
  const height = Math.max(1, buffer.y)
  const ratio = stage.width > 0 && stage.height > 0 ? Math.min(width / stage.width, height / stage.height) : 1
  stageFrame.resolution.value.set(width, height)
  stageFrame.pixelRatio.value = ratio > 0 ? ratio : 1
  stageFrame.width = width / stageFrame.pixelRatio.value
  stageFrame.height = height / stageFrame.pixelRatio.value
}

/**
 * Where on the stage a box is that is laid out in the frame of a picture. The picture holds the whole stage in its
 * middle and has more beside it, or above and below it, where it has another shape than the stage: that strip is
 * taken off here. For what a film places for the stage alone.
 */
export function onStageOf<Box extends { x: number; y: number }>(box: Box, stage: { width: number; height: number }): Box {
  return { ...box, x: box.x - (stageFrame.width - stage.width) / 2, y: box.y - (stageFrame.height - stage.height) / 2 }
}
