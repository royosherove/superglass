import { beforeAll, describe, expect, it } from 'vitest'
import { asData, asText, unitsTaken } from './kinds'
import type { Value } from './kinds'
import { AMOUNT, NEED_TYPE, allowedNeeds, loadMap } from './map'
import type { AmountKind, DefinitionMap, Need } from './map'

/** The form's units, as the map carries them. */
const UNITS = { time: ['ms', 's', 'min', 'h', 'd', 'w', 'month', 'y'], money: ['USD'], share: ['percent'], size: ['MB', 'GB', 'TB'] } as const

/** Made-up needs, each shaped as the map shapes one of its own. */
const NEEDS = {
  flag: { key: 'audit-trail', name: 'Audit trail', stated: 'true or false', type: 'flag' },
  count: { key: 'concurrency', name: 'Concurrency', stated: 'a number, or unlimited', type: 'count', instead: ['unlimited'] },
  time: { key: 'max-duration', name: 'Time limit', stated: 'such as 30 s: seconds or hours (h)', example: '30 s', type: 'amount', kind: ['time'], instead: ['unbounded'] },
  retention: { key: 'retention', name: 'Retention', stated: 'such as 30 d (days), or none', example: '30 d', type: 'amount', kind: ['time'], instead: ['none', 'forever'] },
  money: { key: 'egress-cost', name: 'Egress cost', stated: 'such as 4 USD per GB, or none', example: '4 USD per GB', type: 'amount', kind: ['money'], over: ['GB'], instead: ['none'] },
  moneyOverThree: { key: 'unit-cost', name: 'Unit cost', stated: 'such as 4 USD per task: USD per task, day or month', example: '4 USD per task', type: 'amount', kind: ['money'], over: ['task', 'day', 'month'] },
  payment: { key: 'min-payment', name: 'Smallest payment', stated: 'such as 4 USD', example: '4 USD', type: 'amount', kind: ['money'] },
  cap: { key: 'spend-cap', name: 'Spend cap', stated: 'such as 4 USD per period: true or false, or USD per period', example: '4 USD per period', type: 'amount', kind: ['money'], over: ['period'], beside: 'flag' },
  share: { key: 'context-budget', name: 'Context budget', stated: 'such as 20 percent: a number of tokens, or a share of the window', example: '20 percent', type: 'amount', kind: ['share'], beside: 'count' },
  shareAlone: { key: 'error-budget', name: 'Error budget', stated: 'such as 1 percent', example: '1 percent', type: 'amount', kind: ['share'] },
  noExample: { key: 'supported-versions', name: 'Supported versions', stated: 'a count of past major versions still served', type: 'amount', kind: ['share'], beside: 'count' },
  size: { key: 'max-input-size', name: 'Largest input', stated: 'such as 500 MB: MB, or minutes (min) of video', example: '500 MB', type: 'amount', kind: ['size', 'time'] },
  rate: { key: 'throughput', name: 'Throughput', stated: 'such as 20 tasks per day', example: '20 tasks per day', type: 'amount', kind: ['rate'], counted: 'tasks per day' },
  nines: { key: 'durability', name: 'Durability', stated: 'such as 11 nines', example: '11 nines', type: 'amount', kind: ['rate'], counted: 'nines' },
  budget: { key: 'form-budget', name: 'Budget', stated: 'such as 20 tasks per day: tasks or USD per day, for each form', example: '20 tasks per day', type: 'amount', kind: ['rate', 'money'], over: ['day'], counted: 'tasks per day', each: 'form' },
  words: { key: 'copy-isolation', name: 'Copy isolation', stated: 'same-provider, other-provider or offline', type: 'words', words: ['same-provider', 'other-provider', 'offline'] },
  level: { key: 'level', name: 'Level', stated: 'L0, L1, L2, L3, L4', type: 'words', words: ['L0', 'L1', 'L2', 'L3', 'L4'] },
  delivery: { key: 'delivery-semantics', name: 'Delivery', stated: 'at-least-once, at-most-once or exactly-once', type: 'words', words: ['at-least-once', 'at-most-once', 'exactly-once'] },
  manyWords: { key: 'runtime', name: 'Runtime', stated: 'one of eleven', type: 'words', words: ['a1', 'a2', 'a3', 'a4', 'a5', 'a6', 'a7', 'a8', 'a9', 'a10', 'a11'] },
  openWord: { key: 'exit-path', name: 'Exit path', stated: 'a named format (json lines, ocsf)', type: 'words' },
  list: { key: 'api-compat', name: 'API contract', stated: 'a list: mcp, a2a, acp, ag-ui', type: 'list', words: ['mcp', 'a2a', 'acp', 'ag-ui'] },
  openList: { key: 'region', name: 'Region', stated: 'a region, or a list of regions', type: 'list' },
  text: { key: 'data-residency', name: 'Data residency', stated: 'a jurisdiction (eu, us, il, ...) or none', type: 'text' },
  rule: { key: 'exception-rule', name: 'When a person is asked', stated: 'such as [{ when: change-risk, at-least: medium }] (a list of named conditions)', example: '[{ when: change-risk, at-least: medium }]', type: 'conditions' },
  approval: { key: 'approval-rule', name: 'Approval rule', stated: 'always, or a list of named conditions', type: 'conditions', instead: ['always'] },
  feed: { key: 'event-feed', name: 'Event feed', stated: 'webhook, event-stream or poll-only, for each form', type: 'words', words: ['webhook', 'event-stream', 'poll-only'], each: 'form' },
  runs: { key: 'concurrency', name: 'Concurrency', stated: 'a number of runs at once, for each lane', type: 'count', instead: ['unlimited'], each: 'lane' },
  enforce: { key: 'enforcement-mode', name: 'Enforcement', stated: 'deny (blocking) or audit (shadow), for each form', type: 'list', words: ['deny', 'audit'], each: 'form' },
} as const satisfies Record<string, Need>
type Made = keyof typeof NEEDS

/** What a need answers to a text of the wrong kind. */
const TAKES: Record<Made, string> = {
  flag: 'It takes yes or no.',
  count: 'It takes a whole number, or unlimited.',
  time: 'It takes a number and a unit, such as 30 s, or unbounded.',
  retention: 'It takes a number and a unit, such as 30 d, or none, or forever.',
  money: 'It takes a number and a unit, such as 4 USD per GB, or none.',
  moneyOverThree: 'It takes a number and a unit, such as 4 USD per task.',
  payment: 'It takes a number and a unit, such as 4 USD.',
  cap: 'It takes a number and a unit, such as 4 USD per period, or yes or no.',
  share: 'It takes a number and a unit, such as 20 percent, or a whole number.',
  shareAlone: 'It takes a number and a unit, such as 1 percent.',
  noExample: 'It takes a number and a unit, or a whole number.',
  size: 'It takes a number and a unit, such as 500 MB.',
  rate: 'It takes a number and a unit, such as 20 tasks per day.',
  nines: 'It takes a number and a unit, such as 11 nines.',
  budget: 'It takes a number and a unit, such as 20 tasks per day.',
  words: 'It takes one of: same-provider, other-provider, offline.',
  level: 'It takes one of: L0, L1, L2, L3, L4.',
  delivery: 'It takes one of: at-least-once, at-most-once, exactly-once.',
  manyWords: 'It takes one of: a1, a2, a3, a4, a5, a6, a7, a8 and 3 more.',
  openWord: 'It takes one line of text.',
  list: 'It takes one or more of: mcp, a2a, acp, ag-ui.',
  openList: 'It takes a list, such as [a, b].',
  text: 'It takes one line of text.',
  rule: 'It takes a list of conditions, such as [{ when: change-risk, at-least: medium }].',
  approval: 'It takes a list of conditions, or always.',
  feed: 'It takes one of: webhook, event-stream, poll-only.',
  runs: 'It takes a whole number, or unlimited.',
  enforce: 'It takes one or more of: deny, audit.',
}
const COMMA = 'A number is written without a comma: 1000, not 1,000.'
const DIGITS = 'A number holds 15 digits at the most, 6 of them after the point.'
const LIMIT_IN_WORDS = 'It cannot say "up to", "at least", "more than" or the like: say the limit itself.'
const LIMIT_IN_SIGNS = 'It cannot hold <, > or =: say the limit itself.'
const NEVER = 'It cannot be on, off, yes or no: some programs read those words as true or false.'
const WISH = 'It cannot be "preferred": a need says what must hold.'

/** What a typed text comes back as: the line that a file writes, or the sentence that refuses it. */
function back(made: Made, typed: string): string | { refused: string } {
  const taken = asData(typed, NEEDS[made], UNITS)
  return 'value' in taken ? asText(taken.value) : taken
}

describe('a typed text is taken by the kind of its need, and written as a file writes it', () => {
  const taken: ReadonlyArray<readonly [made: Made, typed: string, written: string]> = [
    ['flag', 'true', 'true'],
    ['flag', 'false', 'false'],
    ['flag', 'True', 'true'],
    ['flag', 'FALSE', 'false'],
    ['flag', 'yes', 'true'],
    ['flag', 'Yes', 'true'],
    ['flag', 'no', 'false'],
    ['flag', 'No', 'false'],
    ['flag', 'on', 'true'],
    ['flag', 'off', 'false'],
    ['flag', '"true"', 'true'],
    ['flag', '"No"', 'false'],
    ['flag', '  true  ', 'true'],
    ['count', '3', '3'],
    ['count', '0', '0'],
    ['count', '010', '10'],
    ['count', '000', '0'],
    ['count', '"3"', '3'],
    ['count', ' 12 ', '12'],
    ['count', '999999999999999', '999999999999999'],
    ['count', 'unlimited', 'unlimited'],
    ['count', 'Unlimited', 'unlimited'],
    ['time', '30 s', '30 s'],
    ['time', '8 h', '8 h'],
    ['time', '8h', '8 h'],
    ['time', '8  h', '8 h'],
    ['time', '8 hours', '8 h'],
    ['time', '8 hour', '8 h'],
    ['time', '8 hrs', '8 h'],
    ['time', '8 H', '8 h'],
    ['time', '0.5 h', '0.5 h'],
    ['time', '.5 h', '0.5 h'],
    ['time', '010 min', '10 min'],
    ['time', '8.0 h', '8 h'],
    ['time', '1.50 d', '1.5 d'],
    ['time', '200 ms', '200 ms'],
    ['time', '200 milliseconds', '200 ms'],
    ['time', '45 sec', '45 s'],
    ['time', '15 minutes', '15 min'],
    ['time', '15 mins', '15 min'],
    ['time', '2 days', '2 d'],
    ['time', '2 weeks', '2 w'],
    ['time', '6 months', '6 month'],
    ['time', '6 month', '6 month'],
    ['time', '1 year', '1 y'],
    ['time', '1 yr', '1 y'],
    ['time', '"8 h"', '8 h'],
    ['time', 'unbounded', 'unbounded'],
    ['time', 'Unbounded', 'unbounded'],
    ['retention', '30 d', '30 d'],
    ['retention', '7 y', '7 y'],
    ['retention', 'none', 'none'],
    ['retention', 'Forever', 'forever'],
    ['money', '4 USD per GB', '4 USD per GB'],
    ['money', '4 usd per gb', '4 USD per GB'],
    ['money', '4 USD/GB', '4 USD per GB'],
    ['money', '4 USD / GB', '4 USD per GB'],
    ['money', '4 dollars per GB', '4 USD per GB'],
    ['money', '0.25 USD per GB', '0.25 USD per GB'],
    ['money', 'none', 'none'],
    ['moneyOverThree', '4 USD per task', '4 USD per task'],
    ['moneyOverThree', '200 USD per month', '200 USD per month'],
    ['moneyOverThree', '4 USD per Day', '4 USD per day'],
    ['payment', '4 USD', '4 USD'],
    ['cap', '4 USD per period', '4 USD per period'],
    ['cap', 'true', 'true'],
    ['cap', 'yes', 'true'],
    ['cap', 'No', 'false'],
    ['share', '20 percent', '20 percent'],
    ['share', '20%', '20 percent'],
    ['share', '20 %', '20 percent'],
    ['share', '99.9 percent', '99.9 percent'],
    ['share', '120 percent', '120 percent'],
    ['share', '4000', '4000'],
    ['share', '0', '0'],
    ['share', '010', '10'],
    ['shareAlone', '1 percent', '1 percent'],
    ['noExample', '3', '3'],
    ['size', '500 MB', '500 MB'],
    ['size', '500 mb', '500 MB'],
    ['size', '2 GB', '2 GB'],
    ['size', '2 gigabytes', '2 GB'],
    ['size', '1 TB', '1 TB'],
    ['size', '90 min', '90 min'],
    ['size', '90 minutes', '90 min'],
    ['rate', '20 tasks per day', '20 tasks per day'],
    ['rate', '20 Tasks per Day', '20 tasks per day'],
    ['rate', '20 tasks/day', '20 tasks per day'],
    ['rate', '20  tasks  per  day', '20 tasks per day'],
    ['rate', '0.5 tasks per day', '0.5 tasks per day'],
    ['nines', '11 nines', '11 nines'],
    ['budget', '20 tasks per day', '20 tasks per day'],
    ['budget', '4 USD per day', '4 USD per day'],
    ['budget', '{ fix-a-bug: 20 tasks per day, add-a-feature: 4 usd/day }', '{ fix-a-bug: 20 tasks per day, add-a-feature: 4 USD per day }'],
    ['budget', '{ 2026: 20 tasks per day }', '{ "2026": 20 tasks per day }'],
    ['words', 'other-provider', 'other-provider'],
    ['words', 'Other provider', 'other-provider'],
    ['words', 'OTHER_PROVIDER', 'other-provider'],
    ['words', ' offline ', 'offline'],
    ['words', '"offline"', 'offline'],
    ['level', 'l2', 'L2'],
    ['level', 'L4', 'L4'],
    ['delivery', 'at-most-once', 'at-most-once'],
    ['delivery', 'At least once', 'at-least-once'],
    ['openWord', 'ocsf', 'ocsf'],
    ['openWord', 'JSON', 'JSON'],
    ['openWord', 'json lines', '"json lines"'],
    ['openWord', '"a, b"', '"a, b"'],
    ['openWord', 'true', '"true"'],
    ['openWord', '3', '"3"'],
    ['list', '[mcp, a2a]', '[mcp, a2a]'],
    ['list', 'mcp, a2a', '[mcp, a2a]'],
    ['list', 'mcp,a2a,', '[mcp, a2a]'],
    ['list', 'mcp,', '[mcp]'],
    ['list', 'mcp', 'mcp'],
    ['list', '[mcp]', '[mcp]'],
    ['list', '[MCP, Ag UI]', '[mcp, ag-ui]'],
    ['list', '["mcp", "a2a"]', '[mcp, a2a]'],
    ['openList', '[eu-west, us-east]', '[eu-west, us-east]'],
    ['openList', 'eu-west, us-east', '[eu-west, us-east]'],
    ['openList', 'eu-west', 'eu-west'],
    ['openList', 'global', 'global'],
    ['openList', 'Frankfurt am Main', '"Frankfurt am Main"'],
    ['openList', '[Frankfurt am Main]', '["Frankfurt am Main"]'],
    ['openList', '[50 percent, 80 percent]', '["50 percent", "80 percent"]'],
    ['text', 'eu', 'eu'],
    ['text', 'none', 'none'],
    ['text', '"eu"', 'eu'],
    ['text', 'EU and Switzerland', '"EU and Switzerland"'],
    ['text', 'eu: only Frankfurt', '"eu: only Frankfurt"'],
    ['text', '2026-12-10', '"2026-12-10"'],
    ['text', 'true', '"true"'],
    ['text', '24x7', '"24x7"'],
    ['text', 'a "b" c', '"a \\"b\\" c"'],
    ['rule', '[{ when: change-risk, at-least: medium }]', '[{ when: change-risk, at-least: medium }]'],
    ['rule', '[{ when: change-risk, at-least: medium }, { when: touches, areas: [sign-in, payments] }]', '[{ when: change-risk, at-least: medium }, { when: touches, areas: [sign-in, payments] }]'],
    ['rule', '{ when: open-incident }', '[{ when: open-incident }]'],
    ['rule', '[]', '[]'],
    ['rule', '[{ at-least: medium, when: change-risk }]', '[{ when: change-risk, at-least: medium }]'],
    ['rule', '[{ when: attempts, above: 3 }]', '[{ when: attempts, above: 3 }]'],
    ['rule', '[{ when: attempts, above: "3" }]', '[{ when: attempts, above: "3" }]'],
    ['rule', '[{ when: change-size, above: 400 lines }]', '[{ when: change-size, above: 400 lines }]'],
    ['rule', '[{ when: other, about: "Legal asks for it" }]', '[{ when: other, about: "Legal asks for it" }]'],
    ['rule', '[{ when: other, about: Legal asks for it }]', '[{ when: other, about: "Legal asks for it" }]'],
    ['rule', '[{"when":"touches","areas":["docs"]}]', '[{ when: touches, areas: [docs] }]'],
    ['rule', '[{"when":"attempts","above":3}]', '[{ when: attempts, above: 3 }]'],
    ['approval', 'always', 'always'],
    ['approval', 'Always', 'always'],
    ['approval', '[{ when: open-incident }]', '[{ when: open-incident }]'],
    ['feed', 'webhook', 'webhook'],
    ['feed', '{ fix-a-bug: webhook, add-a-feature: Poll only }', '{ fix-a-bug: webhook, add-a-feature: poll-only }'],
    ['runs', '4', '4'],
    ['runs', '{ feature: 4, hotfix: unlimited }', '{ feature: 4, hotfix: unlimited }'],
    ['enforce', '{ load-check: deny }', '{ load-check: deny }'],
    ['enforce', '{ load-check: [deny, audit] }', '{ load-check: [deny, audit] }'],
    ['enforce', '{ load-check: deny, unit-test: "audit" }', '{ load-check: deny, unit-test: audit }'],
  ]

  it.each(taken)('%s: %j is written %s', (made, typed, written) => {
    expect(back(made, typed)).toBe(written)
  })

  it.each(taken)('%s: what %j is written as is taken again, and written the same', (made, _typed, written) => {
    expect(back(made, written)).toBe(written)
  })

  it.each(Object.keys(NEEDS) as Made[])('%s: an empty text, ~ and a bare null say nothing, written ~', (made) => {
    expect(['', '  ', '""', '~', 'null'].map((typed) => back(made, typed))).toEqual(['~', '~', '~', '~', '~'])
  })
})

describe('a text of another kind is refused in one sentence that says what the need takes', () => {
  const refused: ReadonlyArray<readonly [made: Made, typed: string, sentence: string]> = [
    ['flag', '1', TAKES.flag],
    ['flag', 'maybe', TAKES.flag],
    ['flag', 'y', TAKES.flag],
    ['flag', 'true false', TAKES.flag],
    ['flag', '[true]', TAKES.flag],
    ['flag', '{ a: true }', TAKES.flag],
    ['count', 'two', TAKES.count],
    ['count', '2 approvers', TAKES.count],
    ['count', '2.0', TAKES.count],
    ['count', '3.5', TAKES.count],
    ['count', '-1', TAKES.count],
    ['count', '+3', TAKES.count],
    ['count', '[3]', TAKES.count],
    ['count', 'true', TAKES.count],
    ['count', '1,000', COMMA],
    ['count', '1000000000000000', DIGITS],
    ['count', 'at least 3', LIMIT_IN_WORDS],
    ['count', '>= 3', LIMIT_IN_SIGNS],
    ['time', '8', TAKES.time],
    ['time', '30', TAKES.time],
    ['time', '8 USD', TAKES.time],
    ['time', '8 kg', TAKES.time],
    ['time', '8 m', TAKES.time],
    ['time', '-8 h', TAKES.time],
    ['time', '8 h 30 min', TAKES.time],
    ['time', 'eight hours', TAKES.time],
    ['time', '1:30', TAKES.time],
    ['time', '8 h per task', TAKES.time],
    ['time', '[8 h]', TAKES.time],
    ['time', '{ a: 8 h }', TAKES.time],
    ['time', 'true', TAKES.time],
    ['time', '1,5 h', COMMA],
    ['time', '1,000 ms', COMMA],
    ['time', '0.1234567 h', DIGITS],
    ['time', '1234567890123456 h', DIGITS],
    ['time', '< 8 h', LIMIT_IN_SIGNS],
    ['time', 'up to 8 h', LIMIT_IN_WORDS],
    ['time', 'Up to 8 h', LIMIT_IN_WORDS],
    ['time', 'at least 8 h', LIMIT_IN_WORDS],
    ['time', 'at most 8 h', LIMIT_IN_WORDS],
    ['time', 'more than 8 h', LIMIT_IN_WORDS],
    ['time', 'less than 8 h', LIMIT_IN_WORDS],
    ['retention', 'never', TAKES.retention],
    ['money', '4 USD', TAKES.money],
    ['money', '4 USD per task', TAKES.money],
    ['money', '4 EUR per GB', TAKES.money],
    ['money', '4 GB', TAKES.money],
    ['money', '4', TAKES.money],
    ['money', '$4 per GB', TAKES.money],
    ['money', '4,5 USD per GB', COMMA],
    ['moneyOverThree', '4 USD per week', TAKES.moneyOverThree],
    ['payment', '4 USD per task', TAKES.payment],
    ['cap', 'maybe', TAKES.cap],
    ['cap', '4 USD', TAKES.cap],
    ['share', '20 h', TAKES.share],
    ['share', 'half', TAKES.share],
    ['share', '4,000', COMMA],
    ['shareAlone', '20', TAKES.shareAlone],
    ['noExample', 'some', TAKES.noExample],
    ['size', '500', TAKES.size],
    ['size', '500 KB', TAKES.size],
    ['size', '500 USD', TAKES.size],
    ['rate', '20', TAKES.rate],
    ['rate', '20 h', TAKES.rate],
    ['rate', '20 tasks', TAKES.rate],
    ['rate', '20 tasks per hour', TAKES.rate],
    ['rate', '20 merged tasks per day', TAKES.rate],
    ['nines', '11', TAKES.nines],
    ['budget', '4 USD per month', TAKES.budget],
    ['budget', '{}', TAKES.budget],
    ['budget', '{ a: 20 }', TAKES.budget],
    ['budget', '{ a: ~ }', TAKES.budget],
    ['budget', '{ a: { b: 20 tasks per day } }', TAKES.budget],
    ['budget', '{ a: 20 tasks per day, a: 4 USD per day }', 'The key "a" stands twice.'],
    ['words', 'another', TAKES.words],
    ['words', 'preferred', TAKES.words],
    ['words', 'yes', TAKES.words],
    ['words', '3', TAKES.words],
    ['words', 'true', TAKES.words],
    ['words', '[offline]', TAKES.words],
    ['words', 'other-provider, offline', TAKES.words],
    ['words', '{ a: offline }', TAKES.words],
    ['manyWords', 'a12', TAKES.manyWords],
    ['delivery', 'at least twice', TAKES.delivery],
    ['openWord', 'yes', NEVER],
    ['openWord', 'No', NEVER],
    ['openWord', 'ON', NEVER],
    ['openWord', 'off', NEVER],
    ['openWord', 'preferred', WISH],
    ['openWord', 'up to date', LIMIT_IN_WORDS],
    ['openWord', 'a=b', LIMIT_IN_SIGNS],
    ['openWord', '[a, b]', TAKES.openWord],
    ['openWord', '{ a: b }', TAKES.openWord],
    ['list', '[]', TAKES.list],
    ['list', ',', TAKES.list],
    ['list', 'soap', TAKES.list],
    ['list', '[mcp, soap]', TAKES.list],
    ['list', '[mcp, [a2a]]', TAKES.list],
    ['list', '[mcp, ~]', TAKES.list],
    ['list', '"mcp, a2a"', TAKES.list],
    ['list', '{ a: mcp }', TAKES.list],
    ['list', '[mcp', 'A bracket is not closed.'],
    ['openList', '[]', TAKES.openList],
    ['openList', '[eu, ""]', TAKES.openList],
    ['openList', '[eu, [us]]', TAKES.openList],
    ['openList', '{ a: b }', TAKES.openList],
    ['openList', '[yes, eu]', NEVER],
    ['openList', '[eu, preferred]', WISH],
    ['openList', '[up to three]', LIMIT_IN_WORDS],
    ['text', 'yes', NEVER],
    ['text', 'preferred', WISH],
    ['text', 'at least two regions', LIMIT_IN_WORDS],
    ['text', 'tier > 2', LIMIT_IN_SIGNS],
    ['text', '[eu, us]', TAKES.text],
    ['text', '{ a: b }', TAKES.text],
    ['rule', 'always', TAKES.rule],
    ['rule', 'true', TAKES.rule],
    ['rule', '[change-risk]', TAKES.rule],
    ['rule', '[{ at-least: medium }]', TAKES.rule],
    ['rule', '[{ when: [a] }]', TAKES.rule],
    ['rule', '[{ when: ~ }]', TAKES.rule],
    ['rule', '[{ when: touches, areas: ~ }]', TAKES.rule],
    ['rule', '[{ when: touches, areas: { a: b } }]', TAKES.rule],
    ['rule', '[{ when: touches, areas: [[a]] }]', TAKES.rule],
    ['approval', 'never', TAKES.approval],
    ['feed', '{ fix-a-bug: push }', TAKES.feed],
    ['runs', '{ feature: four }', TAKES.runs],
    ['enforce', '{ load-check: [] }', TAKES.enforce],
  ]

  it.each(refused)('%s: %j: %s', (made, typed, sentence) => {
    expect(back(made, typed)).toEqual({ refused: sentence })
  })

  it.each(refused)('%s: the sentence for %j is one line that ends with a full stop', (made, typed) => {
    const taken = asData(typed, NEEDS[made], UNITS)
    expect('refused' in taken && /^[^\r\n]{1,200}\.$/.test(taken.refused)).toBe(true)
  })
})

describe('what a text is taken as', () => {
  const gives: ReadonlyArray<readonly [made: Made, typed: string, value: Value]> = [
    ['flag', 'Yes', { kind: 'flag', flag: true }],
    ['count', '010', { kind: 'count', count: 10 }],
    ['count', 'Unlimited', { kind: 'text', text: 'unlimited' }],
    ['time', '8 hours', { kind: 'amount', number: 8, unit: 'h' }],
    ['money', '0.25 usd/gb', { kind: 'amount', number: 0.25, unit: 'USD per GB' }],
    ['share', '20%', { kind: 'amount', number: 20, unit: 'percent' }],
    ['share', '4000', { kind: 'count', count: 4000 }],
    ['cap', 'yes', { kind: 'flag', flag: true }],
    ['size', '2 gigabytes', { kind: 'amount', number: 2, unit: 'GB' }],
    ['rate', '20 tasks/day', { kind: 'amount', number: 20, unit: 'tasks per day' }],
    ['words', 'Other provider', { kind: 'text', text: 'other-provider' }],
    ['list', 'mcp, a2a', { kind: 'list', items: ['mcp', 'a2a'] }],
    ['list', 'mcp', { kind: 'text', text: 'mcp' }],
    ['text', 'EU and Switzerland', { kind: 'text', text: 'EU and Switzerland' }],
    ['text', '', { kind: 'nothing' }],
    ['time', '~', { kind: 'nothing' }],
    [
      'rule',
      '{ when: touches, areas: [sign-in, payments] }',
      {
        kind: 'conditions',
        rows: [
          {
            when: 'touches',
            values: [['areas', { kind: 'list', items: [{ kind: 'text', text: 'sign-in', quoted: false }, { kind: 'text', text: 'payments', quoted: false }] }]],
          },
        ],
      },
    ],
    [
      'budget',
      '{ fix-a-bug: 20 tasks per day, add-a-feature: 4 USD per day }',
      {
        kind: 'each',
        of: [
          ['fix-a-bug', { kind: 'amount', number: 20, unit: 'tasks per day' }],
          ['add-a-feature', { kind: 'amount', number: 4, unit: 'USD per day' }],
        ],
      },
    ],
  ]

  it.each(gives)('%s: %j', (made, typed, value) => {
    expect(asData(typed, NEEDS[made], UNITS)).toEqual({ value })
  })
})

describe('the units that an amount takes, in the map’s order', () => {
  it.each([
    ['time', UNITS.time],
    ['payment', ['USD']],
    ['money', ['USD per GB']],
    ['moneyOverThree', ['USD per task', 'USD per day', 'USD per month']],
    ['shareAlone', ['percent']],
    ['size', [...UNITS.size, ...UNITS.time]],
    ['rate', ['tasks per day']],
    ['budget', ['tasks per day', 'USD per day']],
  ] as const)('%s: %j', (made, units) => {
    expect(unitsTaken(NEEDS[made], UNITS)).toEqual(units)
  })

  it('a need that is no amount takes none', () => {
    expect([unitsTaken(NEEDS.count, UNITS), unitsTaken(NEEDS.text, UNITS)]).toEqual([[], []])
  })
})

describe('a number that no file can write is a mistake of the caller', () => {
  it.each([Number.NaN, -1, 1.5, 1e21, Number.POSITIVE_INFINITY])('a count of %s', (count) => {
    expect(() => asText({ kind: 'count', count })).toThrow(RangeError)
  })

  it.each([Number.NaN, -1, 1e21, 0.0000001, Number.POSITIVE_INFINITY])('an amount of %s h', (number) => {
    expect(() => asText({ kind: 'amount', number, unit: 'h' })).toThrow(RangeError)
  })
})

describe('a hostile text is refused in one sentence', () => {
  const hostile: ReadonlyArray<readonly [what: string, typed: string, sentence: string]> = [
    ['a key twice', '{ a: 20 tasks per day, a: 20 tasks per day }', 'The key "a" stands twice.'],
    ['the key __proto__', '{ __proto__: 20 tasks per day }', 'A key cannot be "__proto__".'],
    ['the key constructor', '{ "constructor": 20 tasks per day }', 'A key cannot be "constructor".'],
    ['12 levels', '['.repeat(12) + ']'.repeat(12), 'This goes more than 11 levels deep.'],
    ['a megabyte', '8'.repeat(1_048_576), 'This is 1,048,576 letters long; a value holds 500,000 at the most.'],
    ['a line of 100,000 brackets', '['.repeat(100_000), 'This goes more than 11 levels deep.'],
    ['a number of 400,000 digits', `${'8'.repeat(400_000)} h`, DIGITS],
    ['a unit of 400,000 letters', `8 ${'h'.repeat(400_000)}`, TAKES.budget],
    ['400,000 commas', ','.repeat(400_000), TAKES.budget],
  ]

  it.each(hostile)('%s', (_what, typed, sentence) => {
    expect(asData(typed, NEEDS.budget, UNITS)).toEqual({ refused: sentence })
  })
})

describe('the needs of the map', () => {
  let map: DefinitionMap
  let needs: readonly Need[]
  const written = (typed: string, need: Need): string | { refused: string } => {
    const taken = asData(typed, need, map.form.units)
    return 'value' in taken ? asText(taken.value) : taken
  }

  beforeAll(async () => {
    map = await loadMap()
    needs = [...Object.values(map.is).flatMap((entry) => entry.needs ?? []), ...map.shared]
  })

  it('every example that the map states is taken, and written back to the letter', () => {
    const stated = needs.flatMap((need) => {
      return need.example === undefined ? [] : [{ need: need.key, example: need.example, written: written(need.example, need) }]
    })
    expect(stated.length).toBeGreaterThan(200)
    expect(stated.filter(({ example, written: line }) => line !== example)).toEqual([])
  })

  it('every word that the map lists for a need, or in the place of its number, is taken and written back bare, also in capitals with blanks for its hyphens', () => {
    const listed = needs.flatMap((need) =>
      [...(need.words ?? []), ...(need.instead ?? [])].map((word) => ({ need: need.key, word, written: written(word, need), spelledLoosely: written(word.toUpperCase().replaceAll('-', ' '), need) })),
    )
    expect(listed.length).toBeGreaterThan(2_000)
    expect(listed.filter(({ word, written: line, spelledLoosely }) => line !== word || spelledLoosely !== word)).toEqual([])
  })

  it('all the words of a list, in brackets, are written back to the letter', () => {
    const lists = needs.flatMap((need) => {
      if (need.type !== NEED_TYPE.list || need.words === undefined) return []
      const all = `[${need.words.join(', ')}]`
      return [{ need: need.key, all, written: written(all, need) }]
    })
    expect(lists.length).toBeGreaterThan(200)
    expect(lists.filter(({ all, written: line }) => line !== all)).toEqual([])
  })

  it('every unit of the form is taken for an amount of its kind', () => {
    const kinds = Object.keys(map.form.units) as Exclude<AmountKind, 'rate'>[]
    expect(kinds.toSorted()).toEqual(Object.values(AMOUNT).filter((kind) => kind !== AMOUNT.rate).toSorted())
    for (const kind of kinds) {
      const need: Need = { key: 'made-up', name: 'Made up', stated: 'made up', type: NEED_TYPE.amount, kind: [kind] }
      expect(map.form.units[kind].map((unit) => written(`3 ${unit}`, need))).toEqual(map.form.units[kind].map((unit) => `3 ${unit}`))
    }
  })

  it('each unit that an amount takes, after a number, is taken and written back to the letter, and the unit of its example is one of them', () => {
    const amounts = needs.filter((need) => need.type === NEED_TYPE.amount)
    expect(amounts.length).toBeGreaterThan(200)
    const wrong = amounts.filter((need) => {
      const units = unitsTaken(need, map.form.units)
      const taken = units.every((unit) => written(`3 ${unit}`, need) === `3 ${unit}`)
      return units.length === 0 || !taken || (need.example !== undefined && !units.some((unit) => need.example?.endsWith(` ${unit}`)))
    })
    expect(wrong.map((need) => need.key)).toEqual([])
  })

  const oneWord: ReadonlyArray<readonly [is: string, key: string, word: string]> = [
    ['station-release', 'rollout-strategy', 'canary'],
    ['platform-context-memory', 'memory-scope', 'per-project'],
    ['durable-store', 'api-compat', 's3'],
    ['relational-db', 'api-compat', 'postgres'],
  ]

  it.each(oneWord)('a list that a %s states as one word stays that word, bare: %s: %s', (is, key, word) => {
    const allowed = allowedNeeds(map, is)
    const need = [...allowed.own, ...allowed.composed, ...allowed.shared].find((one) => one.key === key)
    expect(need?.type).toBe(NEED_TYPE.list)
    expect(need && written(word, need)).toBe(word)
  })
})
