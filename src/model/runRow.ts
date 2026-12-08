import type { NodeFactory, WorkKindId } from './types'

/**
 * What a shape's own file may say of how the shape runs (its `run`): the fields in which the shape differs from
 * its family, each with what its value may be.
 *
 * A shape's file is read while the model loads, before the tables of a run and the validator stand, so these
 * rules are written in a file that loads nothing. The bounds are the validator's (`FACTORY_LIMITS`,
 * `isOutcomeName` and `readNodeFactory` in ./validate.ts) and the kinds of work are the ones the app comes with
 * (`WORK_KINDS` in ./factory.ts): a file can say of a shape what a drawing can store on one. ./runRow.test.ts
 * holds each of them to the place it is written first.
 *
 * One field is not here: `facts`, what is said about a shape, which no shape's file says yet.
 */

/** What a shape's file can say of its run: the fields of a run, and the kind of work a call into the shape carries. */
export type RunSaid = Partial<Omit<NodeFactory, 'facts'>> & { call?: WorkKindId }

/** How a shape's work can end: at most `names` outcomes, each named in `letters` characters at the most, with a share that stands by `each`. */
export interface OutcomesRule {
  names: number
  letters: number
  each: { most: number }
}

/** What a field's value may be: a number from 0 to `most` (a whole one where `whole` says so), yes or no, one of a few words, or outcomes with their shares. */
export type FieldRule<Value> = [Value] extends [number] ? { most: number; whole?: true } : [Value] extends [boolean] ? 'yes or no' : [Value] extends [string] ? readonly Value[] : OutcomesRule

const seconds = { most: 366 * 86_400 }
const share = { most: 1 }
const money = { most: 1_000_000_000 }
const count = { most: 100_000, whole: true } as const
/** The kinds of work the app comes with, by their ids. */
const work = ['request', 'event', 'signal', 'task', 'spec', 'change', 'pull-request', 'release', 'incident', 'result', 'lesson', 'approval', 'question', 'message', 'model-call', 'tool-call', 'context', 'memory', 'trace', 'file']

export const RUN_FIELDS: { readonly [Field in keyof RunSaid]-?: FieldRule<NonNullable<RunSaid[Field]>> } = {
  role: ['source', 'work', 'wait', 'none'],
  by: ['agent', 'code', 'person', 'system'],
  workers: count,
  takes: seconds,
  varies: share,
  hours: ['always', 'office', 'closed'],
  holds: count,
  patience: seconds,
  gathers: count,
  joins: 'yes or no',
  outcomes: { names: 8, letters: 24, each: share },
  sends: ['one', 'all'],
  laps: { most: 1_000, whole: true },
  makes: work,
  every: seconds,
  cost: money,
  costPerHour: money,
  tokens: { most: 1_000_000_000 },
  fails: share,
  resumes: 'yes or no',
  flaws: share,
  catches: share,
  budget: money,
  call: work,
}
