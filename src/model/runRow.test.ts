import { describe, expect, it } from 'vitest'
import { readShape } from '../packs/shape'
import { DEFAULT_NODE_FACTORY, WORK_KINDS } from './factory'
import { RUN_FIELDS } from './runRow'
import { FACTORY_LIMITS, isOutcomeName } from './validate'

/**
 * What a shape's file may say of a run is written in a file that loads nothing (./runRow.ts), so its bounds are
 * held here against the ones a drawing is held to: a file can say of a shape what a drawing can store on one.
 * The kinds of work it can name are written there a second time for the same reason, and held here against the
 * ones the app comes with.
 */
describe("the fields of a run that a shape's file can say", () => {
  it('hold each number to the bound the validator holds a drawing to', () => {
    const { seconds, workers, work, times, money, tokens } = FACTORY_LIMITS
    const share = 1
    expect(Object.fromEntries(Object.entries(RUN_FIELDS).flatMap(([field, rule]) => (typeof rule === 'object' && 'most' in rule ? [[field, rule.most]] : [])))).toEqual({
      workers,
      takes: seconds,
      varies: share,
      holds: work,
      patience: seconds,
      gathers: work,
      laps: times,
      every: seconds,
      cost: money,
      costPerHour: money,
      tokens,
      fails: share,
      flaws: share,
      catches: share,
      budget: money,
    })
  })

  it('are fields of a run, each of the sort its field is in the model', () => {
    const sort = (value: unknown): string => (typeof value === 'string' ? 'words' : typeof value)
    const ruled = (rule: (typeof RUN_FIELDS)[keyof typeof RUN_FIELDS]): string => (rule === 'yes or no' ? 'boolean' : 'most' in rule ? 'number' : 'names' in rule ? 'object' : 'words')
    // `call` is no field of a run: a row says it beside them, and the case under this one holds it.
    const fields = Object.entries(RUN_FIELDS).filter(([field]) => field !== 'call')
    for (const [field, rule] of fields) expect(ruled(rule), field).toBe(sort(DEFAULT_NODE_FACTORY[field as keyof typeof DEFAULT_NODE_FACTORY]))
  })

  it('name the kinds of work the app comes with, for the work a shape makes and for the work a call into it carries', () => {
    const kinds = WORK_KINDS.map((kind) => kind.id)
    expect(RUN_FIELDS.makes).toEqual(kinds)
    expect(RUN_FIELDS.call).toEqual(kinds)
  })

  it('hold the outcomes to the count, the names and the shares the validator holds a drawing to', () => {
    const { names, letters, each } = RUN_FIELDS.outcomes
    expect({ names, letters, most: each.most }).toEqual({ names: FACTORY_LIMITS.outcomes, letters: FACTORY_LIMITS.outcomeName, most: 1 })
    const taken = (name: string): boolean => readShape('router', JSON.stringify({ name: 'Router', hint: 'h', group: 'Tools', kind: 'box', run: { outcomes: { [name]: 0.5 } } }), { kinds: ['box'], groups: ['Tools'], hasGlyph: () => false }).ok
    const texts = ['passed', 'sent back', 'Zurückgewiesen', 'x', 'a'.repeat(FACTORY_LIMITS.outcomeName), 'a'.repeat(FACTORY_LIMITS.outcomeName + 1), '', ' passed', '9 lives', 'take 2', 'pass-fail', 'constructor', 'toString', 'valueOf']
    for (const text of texts) expect(taken(text), JSON.stringify(text)).toBe(isOutcomeName(text))
  })
})
