/*
 * The one clock of the dots that show the way of a shape's connectors: the moment since which they run and how
 * far they have come are both read from it. It is the clock of the page. A film draws its pictures at a pace of
 * its own, so it says for each picture which moment that is, and frees the clock when it ends.
 */

let set: number | null = null

/** The time now in milliseconds: what was set, else the clock of the page. */
export const hoverNow = (): number => set ?? performance.now()

/** From here the clock stands at `ms`, until another moment is set; with null it runs with the page again. */
export function hoverRunsBy(ms: number | null): void {
  set = ms
}
