import type { StepsAside } from '../commands/palette/stepsAside'

/**
 * A pair laid behind the table of pairs, in memory alone, so that the lists of commands can be asked with it. A
 * test file that asks the real lists stands in for ../commands/palette/stepsAside with `behindTheTable`; the
 * askings then lay one pair at a time with `withThePairLaid`. The table of the app is not turned and nothing
 * is written.
 */

let table: StepsAside[] | undefined

/** The table that stands in: the pairs of the app in their order, with room behind them for the pair that is laid. */
export function behindTheTable(ofTheApp: readonly StepsAside[]): readonly StepsAside[] {
  table = [...ofTheApp]
  return table
}

/** True where a test file stands in for the table, so that a pair can be laid. */
export const aPairCanBeLaid = (): boolean => table !== undefined

/** What `ask` answers while one pair lies behind the pairs of the app; the pair is taken away again whatever `ask` does. */
export function withThePairLaid<T>(pair: StepsAside, ask: () => T): T {
  if (table === undefined) throw new Error('no test file stands in for the table of pairs')
  table.push(pair)
  try {
    return ask()
  } finally {
    table.pop()
  }
}
