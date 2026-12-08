import type { PlacingSpec } from '../../store/uiStore'

/**
 * Which armed shapes stay armed: "click a tile to arm it (Shift keeps it armed)", ARCHITECTURE.md 4.18.
 *
 * The stage drops one of such a shape on every click without going back to the Select tool, exactly as it does
 * for a drop made with Shift held on the stage. There are two ways a shape comes to stay armed:
 *
 * - Whoever armed it said so: `keep` on the spec in the store (`PlacingSpec.keep`).
 * - It was armed by a press with Shift held, on its tile or its button (`pressKeepsArmed`). The stage sees
 *   that press itself, so the rule holds wherever a press arms a shape, also where nobody passes the flag.
 *   Only what the press itself arms counts: as it lands, or on its click. A shape that a script or an agent
 *   arms afterwards is not kept (the controller ends the press once its click has been delivered).
 *   The spec is remembered here: the very object that was handed to `useUI.startPlacing`, not what it says.
 *   Whatever puts the tool down (Esc, another tool, another shape) ends it simply by taking that object out
 *   of the store. Nothing has to be cleared, and nothing can be left behind.
 *
 * Either way, arming the same shape again without Shift goes back to one drop, because whoever arms it hands
 * the store another object, without the flag and not remembered here. That takes somebody to arm it: a key
 * and a command always do; the rail, which leaves a tile that is armed already alone, does for one that is
 * armed to stay (`armKind` / `armConcept` in src/ui/rail/arm.ts ask `staysArmed`).
 */
const staying = new WeakSet<PlacingSpec>()

/** Makes an armed spec one that stays armed after each drop, until the tool is put down. */
export function keepArmed(spec: PlacingSpec): void {
  staying.add(spec)
}

/** True when the tool stays armed after this spec is dropped, whether or not Shift is held at the drop. */
export function staysArmed(spec: PlacingSpec | null): boolean {
  return spec !== null && (spec.keep === true || staying.has(spec))
}

/** What a press has to be for the shape it arms to stay armed. */
export interface ArmingPress {
  /** The press that selects and drags: the left button, the first finger, a pen tip. */
  primary: boolean
  /** It went down on something button-like: a tile, a row of the library, a family's button. */
  onButton: boolean
  shift: boolean
}

/**
 * True for a press that keeps what it arms armed: Shift held, on a button. A shape armed from the keyboard is
 * never kept this way, whatever its chord (the standing figure is Shift+U): a key is not a press.
 */
export function pressKeepsArmed(press: ArmingPress): boolean {
  return press.primary && press.onButton && press.shift
}
