import { bridge } from '../bridge'
import type { Point } from './menuTarget'

/**
 * The overlay is drawn in a sibling of the canvas, not around it, so it has to find the stage's elements itself
 * to listen for what happens there (right-clicks, dropped files) and to turn client pixels into its own.
 */

/** The stage region: the canvas plus everything floating over it. */
export function findStage(from: Element): HTMLElement | null {
  return from.closest<HTMLElement>('.app__stage')
}

/** The element that holds the WebGL canvas and receives the stage's pointer events. */
export function findCanvasHost(from: Element): HTMLElement | null {
  return findStage(from)?.querySelector<HTMLElement>('.app__canvas') ?? null
}

/** The stage's box in client pixels; null while there is no stage. */
export function stageBox(): DOMRect | null {
  return bridge.root?.gl.domElement.getBoundingClientRect() ?? null
}

/** The middle of the stage in client pixels: where what a key asked for stands. Null while there is no stage. */
export function stageMiddle(): Point | null {
  const box = stageBox()
  return box && { x: box.left + box.width / 2, y: box.top + box.height / 2 }
}

let buttonsHeld = false

/** True while any pointer button is down anywhere in the window. */
export function isPressHeld(): boolean {
  return buttonsHeld
}

/**
 * Keeps `isPressHeld()` up to date. The label editor needs it when it opens: a press that is still down will be
 * followed by a mouse-down that would otherwise take the focus away again or drop the caret into the text.
 */
export function trackPresses(): () => void {
  const onPointer = (e: PointerEvent) => {
    buttonsHeld = e.buttons !== 0
  }
  const release = () => {
    buttonsHeld = false
  }
  window.addEventListener('pointerdown', onPointer, true)
  window.addEventListener('pointerup', onPointer, true)
  window.addEventListener('pointercancel', release, true)
  window.addEventListener('blur', release)
  return () => {
    window.removeEventListener('pointerdown', onPointer, true)
    window.removeEventListener('pointerup', onPointer, true)
    window.removeEventListener('pointercancel', release, true)
    window.removeEventListener('blur', release)
    buttonsHeld = false
  }
}
