/**
 * The way to the chooser that is no press on the chip: the command "Background and text colours…" (./commands.ts).
 * The chip that is on the bar now stands behind the door; while no chip is on the screen there is no door, and
 * the command rests.
 */

let chip: (() => void) | null = null

/** Called by the chip while it is on the bar: `open` opens its chooser. Returns what takes the chip away again. */
export function chipStands(open: () => void): () => void {
  chip = open
  return () => {
    if (chip === open) chip = null
  }
}

/** What opens the chooser of the chip on the bar; null while no chip is there. */
export const chooserDoor = (): (() => void) | null => chip
