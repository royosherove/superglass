import type { ShapeKind } from '../../model/types'
import { staysArmed } from '../../scene/interaction/armed'
import { useUI } from '../../store/uiStore'
import type { PlacingSpec, Tool } from '../../store/uiStore'
import { runOr } from './run'

/**
 * Arming the place tool from the rail: the next click on the stage (or the release of a drag that
 * started on the rail) drops the armed shape.
 */

/** True when the place tool is armed with this plain shape kind (and not with a concept or a picture). */
export function isKindArmed(tool: Tool, placing: PlacingSpec | null, kind: ShapeKind): boolean {
  return tool === 'place' && !!placing && placing.kind === kind && !placing.concept && !placing.imageSrc
}

/** The concept the place tool is armed with, or null. */
export function armedConcept(tool: Tool, placing: PlacingSpec | null): string | null {
  return tool === 'place' ? (placing?.concept ?? null) : null
}

/**
 * Makes the armed shape one that stays armed after each drop, by saying so on its spec (`PlacingSpec.keep`):
 * the stage then drops one on every click until the tool is put down. "Click a tile to arm it (Shift keeps
 * it armed)", ARCHITECTURE.md 4.18. The stage keeps what a Shift-press arms by itself; the flag covers what
 * it cannot see: a tile that was armed already, and Shift+Enter from the keyboard.
 */
function stayArmed(): void {
  const { tool, placing, startPlacing } = useUI.getState()
  if (tool === 'place' && placing && !placing.keep) startPlacing({ ...placing, keep: true })
}

/**
 * True when what is armed stays armed drop after drop: its spec says so, or the stage keeps it (a shape that
 * was dragged off its button with Shift held carries no flag). The stage's rule is the one to ask.
 */
function armedToStay(): boolean {
  const { tool, placing } = useUI.getState()
  return tool === 'place' && staysArmed(placing)
}

/**
 * Arms the place tool with a shape kind; with `keep` (Shift held) it stays armed drop after drop. Arming
 * does nothing when that kind is already armed: a press arms on pointer-down (so the shape can be dragged
 * straight onto the stage) and the click that follows must not run the command a second time.
 *
 * One armed shape is armed again: the one that is armed to stay, when it is asked for without Shift. It then
 * goes back to one drop, as it does when its key is pressed again and as a plain click does everywhere else;
 * the click that follows that press finds it armed plainly and leaves it alone.
 */
export function armKind(kind: ShapeKind, keep = false): void {
  const armed = () => {
    const { tool, placing } = useUI.getState()
    return isKindArmed(tool, placing, kind)
  }
  if (!armed() || (!keep && armedToStay())) runOr(`insert.${kind}`, () => useUI.getState().startPlacing({ kind }))
  if (keep && armed()) stayArmed()
}

/**
 * Arms the place tool with a concept from the library; with `keep` (Shift held) it stays armed drop after
 * drop. Arming does nothing when the concept is already armed, unless it is armed to stay and is now asked
 * for without Shift: see `armKind`.
 */
export function armConcept(conceptId: string, keep = false): void {
  const armed = () => {
    const { tool, placing } = useUI.getState()
    return armedConcept(tool, placing) === conceptId
  }
  if (!armed() || (!keep && armedToStay())) {
    runOr(`insert.concept.${conceptId}`, () => useUI.getState().startPlacing({ concept: conceptId }))
  }
  if (keep && armed()) stayArmed()
}
