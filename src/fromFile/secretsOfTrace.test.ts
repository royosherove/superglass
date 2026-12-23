import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { agentSays, deepTrace, manySpans, modelSays, oneLongLine, otlpOf, toolSays } from '../factory/traces/fixtures'
import { HANDED_MOST } from './bounds'
import { seemsSecret, textOfPair } from './secrets'
import type { Seems } from './secrets'
import { unitsAsked } from './testing/asked'
import { lineOf, madeTrace, says, WRITINGS } from './testing/madeTraces'
import type { MadeAttribute, Writing } from './testing/madeTraces'

/** A made-up value, joined from three parts so that no line of this file holds it whole. */
const VALUE = `${'Qv3'}${'made'}${'Up8w'}`
const LANE = says('parcel.lane', 'north')

/** Names that end as the name of a secret does, with a dot and without, each joined from two halves, and what each looks like. */
const NAMES: readonly (readonly [string, string])[] = [
  [`${'db.pass'}${'word'}`, 'a password'],
  [`${'depot_pass'}${'word'}`, 'a password'],
  [`${'oauth.client.sec'}${'ret'}`, 'a secret'],
  [`${'client_sec'}${'ret'}`, 'a secret'],
  [`${'session.to'}${'ken'}`, 'a token'],
  [`${'auth_to'}${'ken'}`, 'a token'],
  [`${'carrier.api'}${'_key'}`, 'a key'],
  [`${'api'}${'_key'}`, 'a key'],
]

/** Every name in every writing. */
const NAMED: readonly (readonly [string, Writing, string])[] = NAMES.flatMap(([name, looks]) => WRITINGS.map((writing) => [name, writing, looks] as const))

const under = (looks: string, line: number): Seems => ({ line, looks: `${looks} set to a plain value under its name`, mayBeSent: true })

const ask = (text: string): Seems | null => seemsSecret('trace.json', text)

/** The attributes of a span with one of them between two honest ones. */
const among = (one: MadeAttribute): MadeAttribute[] => [LANE, one, says('parcel.belt', 'belt-4')]

describe('a trace of OpenTelemetry whose attribute is named as a secret is and holds a plain text', () => {
  it.each(NAMED)('is stopped at the line of the text with the way on, and the answer holds no value: %s, %s', (name, writing, looks) => {
    const text = madeTrace(among(says(name, VALUE)), writing)
    const seems = ask(text)
    expect(seems).toEqual(under(looks, lineOf(text, VALUE)))
    expect(JSON.stringify(seems)).not.toContain(VALUE)
  })

  it.each(WRITINGS)('is stopped where the text stands as bytes: %s', (writing) => {
    const text = madeTrace(among({ key: NAMES[0][0], value: { bytesValue: VALUE } }), writing)
    expect(ask(text)).toEqual(under('a password', lineOf(text, VALUE)))
  })

  it.each(WRITINGS)('is stopped at a later attribute where an earlier one of such a name holds an empty text: %s', (writing) => {
    const text = madeTrace([says(NAMES[2][0], ''), LANE, says(NAMES[4][0], VALUE)], writing)
    expect(ask(text)).toEqual(under('a token', lineOf(text, VALUE)))
  })

  const KEY_LINE = `  "key": "${NAMES[0][0]}",`
  const VALUE_LINES = ['  "value": {', `    "stringValue": "${VALUE}"`, '  }']

  it('is stopped where the lines end in a return, where tabs stand for blanks, and where the value stands on one line under the name', () => {
    expect(ask([KEY_LINE, ...VALUE_LINES].join('\r\n'))).toEqual(under('a password', 3))
    expect(ask([KEY_LINE, ...VALUE_LINES].join('\n').replaceAll('  ', '\t'))).toEqual(under('a password', 3))
    expect(ask([KEY_LINE, `  "value": { "stringValue": "${VALUE}" }`].join('\n'))).toEqual(under('a password', 2))
  })

  it('reads the text of a pair on the lines under its name', () => {
    expect(ask([KEY_LINE, '', ...VALUE_LINES].join('\n'))).toEqual(under('a password', 4))
    expect(ask([KEY_LINE, '', '', ...VALUE_LINES].join('\n'))).toBeNull()
  })

  it('says a private key in the text of a pair as a private key, with no way on', () => {
    const key = `${'-----BEGIN RSA PRIVATE'} ${'KEY-----'}`
    expect(ask([KEY_LINE, '  "value": {', `    "stringValue": "${key}"`, '  }'].join('\n'))).toEqual({ line: 3, looks: 'a private key', mayBeSent: false })
  })

  it('is stopped on a line of a heredoc of a Terraform file as on a line of any text', () => {
    const text = ['resource "depot_note" "sorter" {', '  body = <<EOT', madeTrace([says(NAMES[0][0], VALUE)], 'one line'), 'EOT', '}', ''].join('\n')
    expect(seemsSecret('notes.tf', text)).toEqual(under('a password', 3))
  })

  it.each(WRITINGS)('is asked by the caller that reads a value under a name: %s', (writing) => {
    expect(seemsSecret('trace.json', madeTrace(among(says(NAMES[0][0], VALUE)), writing), false)).toBeNull()
  })

  it.each(WRITINGS)('stops these harmless traces too, each with its way on: the id of a session under a name that ends in token, and a test password: %s', (writing) => {
    const session = madeTrace(among(says(NAMES[4][0], `${'sess'}${'-0042-'}${'made'}`)), writing)
    const test = madeTrace(among(says(NAMES[0][0], `${'te'}${'st-'}${'pw'}`)), writing)
    expect(ask(session)).toEqual(under('a token', lineOf(session, '-0042-')))
    expect(ask(test)).toEqual(under('a password', lineOf(test, 'st-pw')))
  })
})

describe('an honest trace of OpenTelemetry is let go', () => {
  it.each(WRITINGS)('a tool, a span and an attribute NAMED by such a word, with other pairs behind and under them: %s', (writing) => {
    const named = [says('gen_ai.tool.name', `${'reset_pass'}${'word'}`), LANE, says('gen_ai.tool.name', `${'fetch_to'}${'ken'}`), says('service.name', `${'vault-sec'}${'ret'}`), LANE]
    expect(ask(madeTrace(named, writing, `${'rotate_api'}${'_key'}`))).toBeNull()
  })

  it.each(
    WRITINGS.flatMap((writing) =>
      (
        [
          ['an empty text', { stringValue: '' }],
          ['a placeholder in angle brackets', { stringValue: '<the password of the depot>' }],
          ['a reference to a variable', { stringValue: `$${'{DEPOT_PASSWORD}'}` }],
          ['a reference of a template', { stringValue: '{{ depot.password }}' }],
          ['a flag', { boolValue: true }],
          ['a count as a trace writes a whole number', { intValue: '42' }],
          ['a count with a fraction', { doubleValue: 0.5 }],
        ] as const
      ).map(([what, value]) => [what, writing, value] as const),
    ),
  )('an attribute of such a name whose value is %s, with a pair of a plain text behind it: %s', (_, writing, value) => {
    for (const [name] of NAMES) expect(ask(madeTrace([{ key: name, value }, LANE, says('parcel.belt', VALUE)], writing))).toBeNull()
  })

  const FIXTURES = path.join(import.meta.dirname, '../factory/traces/fixtures')
  const DOCS = path.join(import.meta.dirname, '../../docs/live-aws')
  const read = (folder: string, name: string): string => readFileSync(path.join(folder, name), 'utf8')
  const SPANS = [
    { name: 'invoke_agent Sorter', from: 0, to: 900, says: agentSays('Sorter') },
    { name: 'chat made-model', from: 10, to: 400, parent: 0, says: modelSays('made-model', 120, 30) },
    { name: 'execute_tool weigh', from: 410, to: 800, parent: 0, says: toolSays('weigh') },
  ]

  it.each([
    ...['agent-3-model-2-tool.lenient.otlp.json', 'agent-3-model-2-tool.otlp.json', 'broken-cut-short.otlp.jsonl', 'broken-hostile-names.otlp.json', 'broken-ids.otlp.json'].map((name) => [name, () => read(FIXTURES, name)] as const),
    ...['broken-long-name.otlp.json', 'broken-parent-missing.otlp.json', 'broken-times.otlp.json', 'two-agents-hand-off.otlp.jsonl', 'xray-batch-get-traces.json'].map((name) => [name, () => read(FIXTURES, name)] as const),
    ...['recorded-request.json', 'recorded-events.json', 'agentcore-on-aws.ops.json'].map((name) => [`docs/live-aws/${name}`, () => read(DOCS, name)] as const),
    ['a made trace on one line', () => otlpOf(SPANS)] as const,
    ['a made trace over lines', () => otlpOf(SPANS, { pretty: true })] as const,
    ['400 spans on one line', oneLongLine] as const,
    ['a trace 40 spans deep', () => deepTrace(40)] as const,
    ['a trace of 300 spans', () => manySpans(300)] as const,
  ])('every honest trace of this repository: %s', (name, text) => {
    expect(seemsSecret(name, text())).toBeNull()
  })
})

describe('the work of reading a pair, counted in the steps of its walk and in the units its patterns are asked of', () => {
  const N = HANDED_MOST
  /** The steps of the walk behind every name of a line made of `unit` again and again, the name ending `ends` units into the unit. */
  const stepsOf = (line: string, unit: string, ends: number): number => {
    const walked = { steps: 0 }
    for (let at = ends; at < line.length; at += unit.length) expect(textOfPair([line], 0, at, walked)).toBeNull()
    return walked.steps
  }
  const NAME = `"a_${'to'}${'ken'}`

  it.each([
    // One step where no quotation mark closes the name; the words as far as they stand, and none where the text ends; no more blanks than 400; no more of a text than 400 units.
    ['the beginning of a pair again and again', `${NAME}","value":{"stringValue"`, 46_874, 0],
    ['a name in a text again and again, with no value', `${NAME}",`, 53_993, 0],
    ['a name with no quotation mark behind it, again and again', `${NAME} `, 6_666, 0],
    ['a name in a text and many blanks behind its comma, again and again', `${NAME}",${' '.repeat(400)}`, 59_714, 0],
    // The text is asked as a value is: of its two quotes, 399 units each, and whether it is a reference, found at its first unit: 138 texts.
    ['a pair whose text is a long placeholder, closed by the next name, again and again', `${NAME}","value":{"stringValue":"<${'x'.repeat(398)}`, 58_787, 138 * 799],
  ])('a line of 60,000 units asks its patterns of each unit ten times at the most, and walks no more steps than it has units: %s', (_, unit, steps, more) => {
    const line = unit.repeat(Math.floor(N / unit.length))
    expect(seemsSecret('', line)).toBeNull()
    expect(unitsAsked(() => seemsSecret('', line))).toBe(8 * line.length + more)
    expect(stepsOf(line, unit, NAME.length)).toBe(steps)
    expect(steps).toBeLessThan(line.length)
  })

  it('walks the blanks and ends of lines under a name that ends its line, and asks no pattern more of those lines', () => {
    const block = `${NAME}",\n${`${' '.repeat(150)}\n`.repeat(3)}`
    const lines = block.repeat(49).split('\n')
    const walked = { steps: 0 }
    for (let i = 0; i < 49; i++) expect(textOfPair(lines, 4 * i, NAME.length, walked)).toBeNull()
    // Behind each name: its quotation mark, the comma, 400 blanks and ends of lines, and the seven units of the next word.
    expect(walked.steps).toBe(49 * (1 + 1 + 400 + 7))
    // As before: each line eight times, and each line under a name once more for its first name.
    expect(unitsAsked(() => seemsSecret('', lines.join('\n')))).toBe(49 * (8 * 10 + 3 * 9 * 150))
  })
})
