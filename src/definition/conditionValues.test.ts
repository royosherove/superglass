import { beforeAll, describe, expect, it } from 'vitest'
import { quoted } from '../api/labelSaid'
import { applyOps } from '../api/ops'
import { inReadingOrder } from '../factory/engine/readingOrder'
import { createDocument } from '../model/defaults'
import { VALUE_KINDS, namesInFile, takesValue } from './conditionValues'
import type { ValueKind } from './conditionValues'
import { loadMap } from './map'
import type { DefinitionMap } from './map'
import { readLine } from './oneLine'
import type { Line, Pair } from './oneLine'
import { ruleHeld } from './ruleByList'
import { writeDefinition } from './write'
import type { Written } from './write'

/* The values of the conditions of a rule held by the kinds that the form gives them: alone, and as the writer of a file writes them and says what it left out. */

type Facts = Record<string, string>
const RULE = 'needs.exception-rule'

let map: DefinitionMap
beforeAll(async () => {
  map = await loadMap()
})

/** The value of a condition, read as a rule is read. */
function lineOf(value: string): Line {
  const read = readLine(`{ v: ${value} }`)
  if ('refused' in read || read.line.kind !== 'mapping') throw new Error(value)
  return read.line.pairs[0][1]
}
const FILE = () => ({ paths: new Set(['product.store', 'gates.tar.inner']), holds: new Set(['invoices']) })

/** For each kind the values that the form takes, and those that it does not. */
const VALUES: Readonly<Record<ValueKind, { takes: readonly string[]; not: readonly string[] }>> = {
  level: { takes: ['low', 'medium', 'high', '"high"'], not: ['huge', 'High', '3', 'true', '[low]', '""', 'low or high'] },
  names: { takes: ['[billing]', '[sign-in, payments]', '["Sign in", "3"]'], not: ['[]', 'billing', '[3]', '[true]', '["yes"]', '[billing, ""]', '" "', '40 lines'] },
  lines: { takes: ['400 lines', '0 lines', '1.5 lines', '"400 lines"', '400 lines per week'], not: ['400', '400 line', '400 LINES', 'many lines', '3 GB', '[400 lines]', '-4 lines', '"1,000 lines"'] },
  count: { takes: ['0', '3', '1000'], not: ['"3"', 'three', '1.5', '-3', '3 h', '[3]', 'true', '007'] },
  slots: { takes: ['[product.store]', '[line, gates, platform, product]', '[gates.tar.inner, gates]'], not: ['[store]', 'product.store', '[]', '[product.store, product.gone]', '3'] },
  classes: { takes: ['[invoices]'], not: ['[letters]', 'invoices', '[invoices, letters]', '[]'] },
  moves: { takes: ['[replace]', '[re-pin, roll-back]'], not: ['[swap]', 'replace', '[replace, swap]', '[]'] },
  size: { takes: ['500 GB', '1.5 TB', '20 MB', '3 GB per month'], not: ['500', '500 gb', '3 h', '40 lines', '"GB"', '[3 GB]', 'much'] },
  sentence: { takes: ['"the council asked"', 'damp', '"3"', 'the tar was cold'], not: ['3', 'true', '" "', '"no"', '[a, b]'] },
}

describe('a value of a condition', () => {
  it.each(Object.entries(VALUES))('of the kind %s is taken where the form takes it', (kind, { takes, not }) => {
    const held = (value: string): boolean => takesValue(kind as ValueKind, lineOf(value), map, FILE)
    expect(takes.filter((value) => !held(value))).toEqual([])
    expect(not.filter(held)).toEqual([])
  })

  it('has a kind that is held for each condition of the form', () => {
    const kinds = new Set(map.form.conditions.flatMap((listed) => listed.values.map((value) => value.kind)))
    expect([...kinds].sort()).toEqual([...VALUE_KINDS].sort())
  })

  it('of a kind that is none of these is not held: the condition is kept', () => {
    const odd: DefinitionMap = { ...map, form: { ...map.form, conditions: [{ when: 'tide', at: [], values: [{ key: 'by', kind: 'moon' }] }] } }
    const row = { when: 'tide', values: [['by', lineOf('3')]] satisfies Pair[] }
    expect(ruleHeld([row], 'gate-merge', odd, FILE)).toEqual({ kept: [row], left: { name: [], gate: [], keys: [], value: [] } })
  })

  it('names the things of a file: the paths of its slots and of their parts at any depth, and the kinds of data that they hold', () => {
    const pairs = lineOf('{ is: a, holds: [invoices], parts: { one: { is: b, holds: [letters], parts: { two: { is: c } } } } }')
    expect(namesInFile([['product.store', pairs.kind === 'mapping' ? pairs.pairs : []]])).toEqual({ paths: new Set(['product.store', 'product.store.one', 'product.store.one.two']), holds: new Set(['invoices', 'letters']) })
  })
})

/** The file of a made-up ropewalk: a station, a gate that says these facts, a store that holds invoices, and a card with one environment. */
function ropewalk(is: string, facts: Facts): Written {
  let step = 0
  const shape = (id: string, concept: string, label: string, own: Facts): object => ({ op: 'addShape', id, concept, label, position: { x: 300 * step++, z: 0 }, factory: { facts: own } })
  const ops = [
    shape('card', 'abstract-definition', 'Ropewalk', { 'scopes.environment.dev': '{}' }),
    shape('hackle', 'abstract-station-intake', 'Hackle', {}),
    shape('tar', 'abstract-slot', 'Tar gate', { is, 'needs.mode': 'human-on-exception', per: '[environment]', ...facts }),
    shape('store', 'abstract-slot', 'Store', { is: 'durable-store', holds: '[Invoices]', 'parts.files.is': 'object-storage' }),
    shape('keeps', 'abstract-slot', 'Kept for a person', { check: 'person-decides', 'with.when': '[no-way-back]', 'on-break': 'refuse' }),
    { op: 'connect', from: 'hackle', to: 'tar' },
  ]
  const out = writeDefinition(applyOps(createDocument('Ropewalk'), ops).doc, map, { say: quoted, inReadingOrder })
  if ('refused' in out) throw new Error(out.refused)
  return out
}
const rule = (...conditions: string[]): Facts => ({ [RULE]: `[${conditions.join(', ')}]` })
/** The rule as the file writes it at the gate itself, on one line: a long rule stands a line a condition there. */
function written(file: Written): string | undefined {
  const lines = file.text.slice(file.text.indexOf('\ngates:')).split('\n')
  const at = lines.findIndex((line) => line.includes('exception-rule:'))
  if (at < 0) return undefined
  const inOne = /exception-rule: (\[.*\])/.exec(lines[at])?.[1]
  if (inOne !== undefined) return inOne
  const rows = lines.slice(at + 1)
  return `[${rows.slice(0, rows.findIndex((line) => !line.trimStart().startsWith('- '))).map((line) => line.trim().slice(2)).join(', ')}]`
}

describe('the values of a rule in the file', () => {
  it.each([
    ['gate-merge', '{ when: change-risk, at-least: huge }', 'change-risk', 'low, medium or high under "at-least", such as high'],
    ['gate-merge', '{ when: touches, areas: billing }', 'touches', 'a list of names under "areas", such as [billing]'],
    ['gate-merge', '{ when: change-size, above: 40 }', 'change-size', 'an amount in lines under "above", such as 400 lines'],
    ['gate-production-action', '{ when: attempts, above: "3" }', 'attempts', 'a whole number under "above", such as 3'],
    ['gate-binding-change', '{ when: slot-is, any-of: [product.gone] }', 'slot-is', 'a list of slots of this file, or of line, gates, platform and product under "any-of", such as [platform]'],
    ['gate-binding-change', '{ when: holds, any-of: [letters] }', 'holds', 'a list of kinds of data that a slot holds under "any-of", such as [invoices]'],
    ['gate-binding-change', '{ when: move-is, any-of: [swap] }', 'move-is', 'a list of kinds of move under "any-of", such as [replace]'],
    ['gate-binding-change', '{ when: data-size, above: much }', 'data-size', 'an amount of data under "above", such as 500 GB'],
    ['gate-merge', '{ when: other, about: "" }', 'other', 'a sentence under "about", such as "A supplier asks for it"'],
  ])('at a %s leaves out %s, keeps the condition beside it, and says which key takes what', (is, condition, name, takes) => {
    const beside = '{ when: other, about: "the tar was cold" }'
    const file = ropewalk(is, rule(condition, beside))
    expect(written(file)).toBe(`[${beside}]`)
    expect(file.leftOut).toEqual([`"Tar gate": "exception-rule" leaves out "${name}": it takes ${takes}.`])
  })

  it('says of several what each takes, and of a rule that is left out whole what that means', () => {
    const file = ropewalk('gate-merge', rule('{ when: change-size, above: 40 }', '{ when: change-risk, at-least: huge }', '{ when: change-size, above: many }'))
    expect(written(file)).toBeUndefined()
    expect(file.leftOut).toEqual([
      '"Tar gate": "exception-rule" is left out with "change-size" and "change-risk": "change-size" takes an amount in lines under "above", such as 400 lines; "change-risk" takes low, medium or high under "at-least", such as high. So no condition of this gate sends a change to a person.',
    ])
  })

  it('writes every value that the form takes as it came: its own example of each kind of rule, a path of a slot and of a part, a group, and a kind of data that a slot holds', () => {
    const taken: [string, string][] = [
      ...Object.entries(map.is).flatMap(([is, entry]) => (entry.part === 'gate' ? (entry.needs ?? []).flatMap((need): [string, string][] => (need.type === 'conditions' && need.example ? [[is, need.example]] : [])) : [])),
      ['gate-binding-change', '[{ when: slot-is, any-of: [gates, product.store, product.store.files] }, { when: holds, any-of: [invoices] }]'],
      ['gate-binding-change', '[{ when: move-is, any-of: [replace] }, { when: data-size, above: 1.5 TB }]'],
      ['gate-production-action', '[{ when: attempts, above: 0 }, { when: service-tier, any-of: [gold] }]'],
      ['gate-merge', '[{ when: change-size, above: 400 lines }, { when: touches, areas: [sign-in, payments] }]'],
    ]
    expect(taken).toHaveLength(9)
    for (const [is, text] of taken) {
      const file = ropewalk(is, { [RULE]: text })
      expect([written(file), file.leftOut], `${is}: ${text}`).toEqual([text, []])
    }
  })

  it('holds the values of what differs in an environment by the same file', () => {
    const file = ropewalk('gate-binding-change', {
      ...rule('{ when: provider-new }'),
      'scopes.environment.dev': '{ needs: { exception-rule: [{ when: slot-is, any-of: [product.store] }, { when: holds, any-of: [letters] }] } }',
    })
    expect(file.text).toContain('exception-rule: [{ when: slot-is, any-of: [product.store] }]')
    expect(file.leftOut).toEqual(['"Tar gate" in "dev": "exception-rule" leaves out "holds": it takes a list of kinds of data that a slot holds under "any-of", such as [invoices].'])
  })

  it('says no sentence twice where a rule asks what the file holds', () => {
    const file = ropewalk('gate-binding-change', { 'needs.tint': 'dark', ...rule('{ when: slot-is, any-of: [product.store] }', '{ when: tide-turn }') })
    expect(file.leftOut).toHaveLength(2)
    expect(new Set(file.leftOut).size).toBe(2)
  })

  it('keeps every sentence within 400 letters: it names fewer conditions where three would make it longer', () => {
    const long = { is: 'gate-binding-change', ...rule('{ when: slot-is, any-of: 3 }', '{ when: holds, any-of: 3 }', '{ when: move-is, any-of: 3 }', '{ when: data-size, above: 3 }') }
    const [sentence] = ropewalk('gate-binding-change', long).leftOut
    expect(sentence).toContain('is left out with "slot-is", "holds" and 2 more: "slot-is" takes ')
    expect(sentence).not.toContain('"move-is"')
    expect(sentence.length).toBeLessThanOrEqual(400)
  })
})
