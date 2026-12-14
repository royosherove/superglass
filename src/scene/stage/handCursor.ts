/**
 * The hand cursor on the canvas, for what a click on the stage takes: the name tab of a layer, the small model
 * over a shape. Each asks for the hand while the pointer is on it and takes its own asking back; the canvas shows
 * the hand for as long as any of them asks.
 *
 * The pointer goes from one of them straight onto another: from a name that hangs beside a shape onto the small
 * model of that shape. The one it left hears of it a moment after the one it went on to has asked (a name lets
 * go in an effect, after the scene's event). Had each written the cursor itself, the late letting go would wipe
 * the hand of the one the pointer is on.
 */

const asking = new WeakMap<HTMLElement, Set<object>>()

/**
 * Asks for the hand cursor on this canvas. Returns the call that takes this asking back, once: the cursor goes
 * back to what the stage asks for (an empty value) when nobody asks any more.
 */
export function askHand(canvas: HTMLElement): () => void {
  const asked = {}
  const askers = asking.get(canvas) ?? new Set<object>()
  asking.set(canvas, askers)
  askers.add(asked)
  canvas.style.cursor = 'pointer'
  return () => {
    if (askers.delete(asked) && askers.size === 0) canvas.style.cursor = ''
  }
}
