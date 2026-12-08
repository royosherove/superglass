import { useSyncExternalStore } from 'react'
import { openDiagramName } from '../model/diagrams'
import type { ArchDocument } from '../model/types'

/**
 * Facts about the stage as an element of the page, for SceneCanvas.tsx: how densely it is drawn, what assistive
 * technology calls it, and how often its graphics have come back. Kept apart from the component so that they can
 * be tested.
 */

let restored = 0
const restoredListeners = new Set<() => void>()

function onGraphicsRestored(listener: () => void): () => void {
  restoredListeners.add(listener)
  return () => restoredListeners.delete(listener)
}

/**
 * How many times the drawing context has come back after it was lost: 0 until it first happens.
 *
 * three.js uploads every texture again by itself, but a crash of the graphics process also empties every 2D
 * canvas on the page, so a texture that was painted into a canvas once and kept (the faces of the view cube, a
 * name set in a system font) is uploaded blank. Whatever paints such a canvas lists this number among the things
 * it is painted for (a React `key`, or a dependency of the memo that paints), and paints it again.
 */
export function graphicsEpoch(): number {
  return restored
}

/** `graphicsEpoch` for a component: it renders again when the graphics have come back. */
export function useGraphicsEpoch(): number {
  return useSyncExternalStore(onGraphicsRestored, graphicsEpoch)
}

/** For SceneCanvas.tsx alone: the drawing context has just come back. */
export function noteGraphicsRestored(): void {
  restored++
  for (const listener of [...restoredListeners]) listener()
}

/**
 * How many device pixels the stage may draw: a 5K display's worth. Screens and zoom levels denser than 2x are
 * drawn at their own density while the stage stays under it.
 */
export const STAGE_PIXEL_BUDGET = 12_000_000

/** The densest the stage is ever drawn: 4x covers a Retina screen at 200% browser zoom. */
const MAX_PIXEL_RATIO = 4

/**
 * Device pixels per CSS pixel for a stage of this size, so that names on shapes are as sharp as the chrome beside
 * them. It follows the screen up to 4x within the pixel budget, and never goes below what the stage always drew
 * (the screen's own ratio up to 2x), whatever the size. The scene renders on demand, so a denser stage costs
 * only when it redraws.
 */
export function stagePixelRatio(width: number, height: number, devicePixelRatio: number): number {
  const device = Math.max(1, devicePixelRatio || 1)
  const affordable = Math.sqrt(STAGE_PIXEL_BUDGET / Math.max(1, width * height))
  return Math.max(Math.min(device, 2), Math.min(device, MAX_PIXEL_RATIO, affordable))
}

function count(n: number, one: string, many: string): string {
  return n === 1 ? `1 ${one}` : `${n} ${many}`
}

/** What assistive technology calls the stage: the diagram that is open and how much is on it. */
export function stageName(doc: ArchDocument): string {
  const shapes = Object.keys(doc.nodes).length
  const connectors = Object.keys(doc.edges).length
  const name = `Diagram stage: ${openDiagramName(doc)}`
  if (shapes === 0) return `${name}, empty`
  const contents =
    connectors > 0
      ? `${count(shapes, 'shape', 'shapes')}, ${count(connectors, 'connector', 'connectors')}`
      : count(shapes, 'shape', 'shapes')
  return `${name}, ${contents} on ${count(doc.layers.length, 'layer', 'layers')}`
}
