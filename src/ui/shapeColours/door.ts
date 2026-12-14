/**
 * The way to the chooser that is no press on the chip: the command "Background and text colours…" (./commands.ts).
 * The chip that is on the bar now stands behind the door. In the simple UI the tool line holds words of what is
 * pressed beside the bar: while they stand the door is theirs, whichever of the two was drawn last. While
 * neither is on the screen there is no door, and the command rests.
 */

type Door = () => void
const doors: { chip: Door | null; words: Door | null } = { chip: null, words: null }

/** Lays `open` as the door of one of the two, and returns what takes it away again unless another was laid since. */
const lays =
  (whose: keyof typeof doors) =>
  (open: Door): (() => void) => {
    doors[whose] = open
    return () => {
      if (doors[whose] === open) doors[whose] = null
    }
  }

/** Called by the chip while it is on the bar: `open` opens its chooser. Returns what takes the chip away again. */
export const chipStands = lays('chip')
/** Called by the words of what is pressed while they stand over shapes: `open` opens what they hold of the colours. Returns what takes their door away again. */
export const wordsStand = lays('words')

/** What the command opens: what the words of the tool line hold while they stand, and the chooser of the chip on the bar otherwise; null while neither is there. */
export const chooserDoor = (): Door | null => doors.words ?? doors.chip
