/**
 * What the bar over a selection does without when it is short of room, the lightest first. A bar that has taken a
 * step has taken every step before it. The stylesheet reads each as `data-<step>="true"` on the bar
 * (inspector.css) and drops what goes with it:
 * - `plain`: the picture before a button's words (the icon on "When"), whose words stay, and all but the first
 *   word on a call's "Frees its place" (src/ui/factory/build/panel/connectors.css), and "Put in…" on the bar over ONE
 *   shape (src/ui/putIn/putIn.css);
 * - `trimmed`: the word on "Reverse", whose two arrows stay, and "Arrow at both ends": the newest button of a bar
 *   goes first, so that no bar gives up a button it had for it ("Arrowheads" still sets both ends);
 * - `compact`: the quick fills, "Edit label" and the way in at a shape inside.
 */
export const BAR_STEPS = ['plain', 'trimmed', 'compact'] as const

/**
 * How many of its steps a bar takes for its PLACE: every step up to `trimmed`. What those take off, the bar only
 * shows or says beside its controls (the picture on "When", the word on "Reverse"), and each gives way before the
 * bar stands elsewhere than it stands without them. What the bar does (`compact`) it gives up for room alone.
 */
export const STEPS_FOR_PLACE = BAR_STEPS.indexOf('trimmed') + 1

/** Where a bar stands on the stage: its left top corner, its width, and the side of the selection it is on. */
export interface Stand {
  x: number
  y: number
  width: number
  side: string
}

/** True where a bar with more on it stands where the same bar stands with less: on the same side of the selection, at the same height, and over the whole of the barer one. */
export function standsWhere(fuller: Stand, barer: Stand): boolean {
  return fuller.side === barer.side && fuller.y === barer.y && fuller.x <= barer.x && fuller.x + fuller.width >= barer.x + barer.width
}

/** Marks on the bar the first `taken` of its steps and clears the others. */
export function showSteps(bar: HTMLElement, taken: number): void {
  BAR_STEPS.forEach((step, at) => {
    if (at < taken) bar.dataset[step] = 'true'
    else delete bar.dataset[step]
  })
}
