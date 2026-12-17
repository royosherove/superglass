import { liveChord } from '../../commands/registry'
import { beginGesture, endGesture } from './edits'
import { isMixed } from './mixed'
import type { MaybeMixed } from './mixed'

/** Glue between the kit's controls and the document: shortcuts to show, undo grouping, mixed colours. */

/** The chord a control shows for a command, in registry syntax ('Mod+B'), which is what the kit's `shortcut` props take: the one that runs it now. */
export function chordOf(id: string): string | undefined {
  return liveChord(id)
}

/** Spread onto any kit control that changes continuously, so a drag or a scrub is one undo step. */
export const oneUndoStep = { onChangeStart: beginGesture, onChangeEnd: endGesture } as const

/**
 * What a colour field is given for a mixed selection. The kit's ColorField has no "mixed" state of its own;
 * it prints a value that is not a colour as it stands, beside an empty chip, which is exactly the reading wanted.
 */
const MIXED_COLOR = 'Mixed'

/**
 * `value` and `className` for a ColorField that may be showing a mixed selection. The class marks the trigger
 * so the stylesheet can put a dash in its empty chip, the way an indeterminate checkbox says "some of each".
 */
export function colorProps(value: MaybeMixed<string>, className?: string): { value: string; className?: string } {
  if (!isMixed(value)) return { value, className }
  return { value: MIXED_COLOR, className: className ? `${className} insp-mixed` : 'insp-mixed' }
}
