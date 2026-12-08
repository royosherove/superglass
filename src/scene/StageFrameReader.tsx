import { useFrame } from '@react-three/fiber'
import { readStageFrame } from './factory/frame'

/**
 * Reads the frame about to be drawn (factory/frame.ts) in every frame of the stage, in both interfaces, before
 * anything is written for it. Whatever keeps a size in pixels of the stage at any zoom reads `stageFrame`, and
 * one thing does so where nothing else of a run is mounted: the ring of a shape that holds a dot of Basic's data
 * flow. It draws nothing.
 */
export function StageFrameReader() {
  useFrame(({ gl, size }) => readStageFrame(gl, size), -3)
  return null
}
