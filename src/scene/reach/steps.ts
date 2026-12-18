import type { Reach, Reached } from '../../threats/reach'

/**
 * A REACH SHOWN STEP BY STEP. A step is one flow, as the reading counts it: the first step is what the shape
 * asked about is joined to, the second what those are joined to, and so on. Pure: it sorts the answer of the
 * reading (src/threats/reach.ts) and reads nothing else.
 */

/** What a reach met: the shapes it came to and the checks that stopped it. */
export type Met = Pick<Reach, 'reached' | 'stopped'>

/** How many steps a reach has: the most flows to anything that it met, a check too. 0 where it met nothing. */
export function stepsOf({ reached, stopped }: Met): number {
  return Math.max(0, ...[...reached, ...stopped].map((one) => one.step))
}

/** What a reach met in its first `upTo` steps. */
export function metUpTo({ reached, stopped }: Met, upTo: number): Met {
  const within = (one: Reached): boolean => one.step <= upTo
  return { reached: reached.filter(within), stopped: stopped.filter(within) }
}

/**
 * The step to show after one press, of a reach of `steps` steps shown up to `upTo`: one further or one back.
 * The steps are a ring, so that one further than the whole reach is its first step and one back from the
 * first is the whole.
 */
export function stepBeside(steps: number, upTo: number, by: 1 | -1): number {
  if (steps < 2) return steps
  return ((Math.min(upTo, steps) - 1 + by + steps) % steps) + 1
}
