/**
 * Whether a recorded run is in hand on this tab: one that a person opened and has not closed, on the stage or
 * waiting for Observe to put it there again. The module that holds such a run says so here as it is loaded
 * (src/ui/factory/traces/store.ts), and whoever leaves the breakpoints to the person while one is open asks here
 * (the `breakpoint` action of ./uiActions.ts). Nothing of the run is read. Until somebody has said, none is in
 * hand: no other module holds one.
 */

let known = (): boolean => false

/** Says who knows whether a recorded run is in hand. */
export function recordedInHandBy(knows: () => boolean): void {
  known = knows
}

export function recordedInHand(): boolean {
  return known()
}
