/**
 * For tests alone: the work that the language's pattern engine is asked for while `run` runs. A bound on a
 * stranger's text is held by these counts, never by a clock.
 *
 * Every way of asking a pattern (`test`, `match`, `matchAll`, `replace`, a `split` by a pattern) goes through
 * `exec`. An ask is counted from where it begins to where its match ends, and to the end of the text where it
 * finds none: what a pattern reads at the most, as long as it cannot be made to read a stretch twice. A pattern
 * that may begin at one place alone (a sticky one, as `split` makes of its pattern) and finds nothing there has
 * looked at that place: it counts one unit.
 *
 * What the units do not count: an ask of an empty text reads no unit and is work all the same, so a text of
 * empty lines counts nothing however often it is asked. `timesAsked` counts the asks themselves. And neither
 * count sees a pattern that reads a stretch again inside one ask: that no pattern does is held by reading it.
 */
interface Asked {
  units: number
  times: number
}

function asked(run: () => unknown): Asked {
  const exec = RegExp.prototype.exec
  const work: Asked = { units: 0, times: 0 }
  RegExp.prototype.exec = function counted(this: RegExp, text: string) {
    const from = this.global || this.sticky ? this.lastIndex : 0
    const found = exec.call(this, text)
    work.times += 1
    work.units += found ? found.index + found[0].length - from : this.sticky ? 1 : text.length - from
    return found
  }
  try {
    run()
  } finally {
    RegExp.prototype.exec = exec
  }
  return work
}

/** How many units of text the patterns are asked to read while `run` runs. */
export const unitsAsked = (run: () => unknown): number => asked(run).units

/** How many times a pattern is asked while `run` runs. */
export const timesAsked = (run: () => unknown): number => asked(run).times
