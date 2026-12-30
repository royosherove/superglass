import { describe, expect, it } from 'vitest'
import { drawingCommands } from './commands/drawing'
import { OPS, OPS_RULES, opsAsked } from './vocabulary'

/**
 * A rule that is about one operation is said with that operation, and the list of all operations keeps the
 * rules that every batch needs. The rules are found here by their first words, typed in this file.
 */

/** The rules that are said with an operation, by their first words, each with the operations that say it. */
const SAID_WITH: ReadonlyArray<readonly [firstWords: string, ...operations: string[]]> = [
  ['To change many things by a rule', 'updateWhere'],
  ['layout places shapes', 'layout'],
  ['How a factory behaves in a run', 'setFactory'],
  ['A path is told as a scenario', 'setScenario'],
  ['A story goes inside a shape', 'setScenario'],
  ['To try a change without changing the drawing', 'setScenario', 'adoptWhatIf'],
]
/** The operations that the list names in a short line, in the order of those lines. */
const NAMED_IN_THE_LIST = ['updateWhere', 'layout', 'setFactory', 'setScenario']
/** The rules that the list keeps: the first of the table, in their places. */
const KEPT = 7
/** The most letters of the rules of the list, the rule that names the operations of the whole document apart. */
const RULES_MOST = 1630
/** What makes the rules of the list longer, said by the row that holds them under their bound. */
const GROWS_WITH =
  'The rules of the list of operations grow with every rule that the list keeps and every short line: a rule of one operation is said with that operation (RULES_WITH in cli/vocabulary.ts), and mcp/whole.test.ts holds the whole list under its bound'

const dashed = (rule: string): string => `- ${rule}`
const ruleThatBegins = (firstWords: string): string => OPS_RULES.find((rule) => rule.startsWith(firstWords)) ?? `no rule begins with ${firstWords}`
/** The lines of the list from the word Rules to the last line before the heading Operations. */
const rulesOfTheList = (): string[] => opsAsked().split('\n\nOperations\n')[0].split('\n')
/** The rules that the answer about one operation says after its entry. */
const rulesSaidWith = (operation: string): string[] => opsAsked(operation).split('\nRules\n').slice(1).join('').split('\n').filter((line) => line !== '')
const moved = SAID_WITH.map(([firstWords]) => ruleThatBegins(firstWords))

describe('the rules of the list of all operations', () => {
  it(`are ${RULES_MOST.toLocaleString('en-US')} letters at the most, without the rule that names the operations of the whole document`, () => {
    const grows = dashed(ruleThatBegins('Every operation except'))
    const lines = rulesOfTheList()
    expect(lines).toContain(grows)
    expect(lines.join('\n').length - `${grows}\n`.length, GROWS_WITH).toBeLessThanOrEqual(RULES_MOST)
  })

  it(`are the first ${KEPT} rules in their places, then one short line for each operation that has rules of its own, which ends with its name`, () => {
    const lines = rulesOfTheList()
    expect(lines.slice(0, 1 + KEPT)).toEqual(['Rules', ...OPS_RULES.slice(0, KEPT).map(dashed)])
    const short = lines.slice(1 + KEPT)
    expect(short.map((line) => line.split(' ').at(-1))).toEqual(NAMED_IN_THE_LIST.map((name) => `${name}.`))
    for (const line of short) expect(line.startsWith('- ')).toBe(true)
  })
})

describe('a rule that is about one operation', () => {
  it.each(['updateWhere', 'layout', 'setFactory', 'setScenario', 'adoptWhatIf'])('is said whole at the end of the answer about %s, each rule a line of its own, in the order of the table', (operation) => {
    const own = SAID_WITH.filter(([, ...operations]) => operations.includes(operation)).map(([firstWords]) => ruleThatBegins(firstWords))
    expect(own.length).toBeGreaterThan(0)
    expect(own).toEqual(OPS_RULES.filter((rule) => own.includes(rule)))
    expect(opsAsked(operation).endsWith(`\nRules\n${own.map(dashed).join('\n')}`)).toBe(true)
  })

  it('is said with the operations it is about and with no other', () => {
    const saidWith = (rule: string): string[] => OPS.map((doc) => doc.op).filter((name) => rulesSaidWith(name).includes(dashed(rule)))
    expect(moved.map(saidWith)).toEqual(SAID_WITH.map(([, ...operations]) => OPS.map((doc) => doc.op).filter((name) => operations.includes(name))))
  })
})

describe('no rule is lost', () => {
  it.each(OPS_RULES.map((rule) => [rule.slice(0, 40), rule] as const))('"%s..." is read whole in the list or with an operation, and not at both places', (_firstWords, rule) => {
    const inTheList = rulesOfTheList().includes(dashed(rule))
    const withAnOperation = OPS.some((doc) => rulesSaidWith(doc.op).includes(dashed(rule)))
    expect([inTheList, withAnOperation]).toEqual(moved.includes(rule) ? [false, true] : [true, false])
  })

  it('the help of apply says every rule, each a line of its own, in the order of the table', () => {
    const help = drawingCommands.find((command) => command.name === 'apply')?.helpOn?.('all') ?? ''
    expect(help).toContain(`\nRules\n${OPS_RULES.map((rule) => `  - ${rule}`).join('\n')}\n\nOperations`)
    expect(OPS_RULES).toHaveLength(SAID_WITH.length + KEPT)
  })
})
