/**
 * Whether the stage says the times, the costs and the names that the app worked out or chose by itself for a
 * story. They are a run's: a shape that says no time has the usual one for what it is. A picture or a film of a
 * story can be asked without them (`options.runNumbers` of an export, server/render.ts): it then says what the
 * drawing says and nothing beside it. The choice is of the page that makes the picture, and nothing of it is kept.
 */

let shown = true

export const runNumbersShown = (): boolean => shown

/** The one writer. */
export function showRunNumbers(on: boolean): void {
  shown = on
}
