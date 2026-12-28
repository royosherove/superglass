import { beforeAll, describe, expect, it } from 'vitest'
import { quoted } from '../../api/labelSaid'
import { applyOps } from '../../api/ops'
import { CLASSIC_THEME } from '../../art/registry'
import { LEVELS, VALUE_KINDS, takesValue } from '../../definition/conditionValues'
import { NEED_TYPE, entryOf, loadMap } from '../../definition/map'
import type { DefinitionMap } from '../../definition/map'
import { readLine } from '../../definition/oneLine'
import { writeDefinition } from '../../definition/write'
import { inReadingOrder } from '../../factory/engine/readingOrder'
import { importer } from '../../import/definition/index'
import { createDocument, createNode } from '../../model/defaults'
import type { NodeItem } from '../../model/types'
import { FACTORY_LIMITS } from '../../model/validate'
import { abstractFactory } from '../../samples/abstract/abstractFactory'
import { conditionSays } from './conditionWords'
import { conditionWritten, conditionsShown, saidOnce, wordsEntry } from './gateConditions'
import type { Choice, ConditionsShown, Says } from './gateConditions'
import { needsShown } from './needs'
import { NOT_A_LIST } from './words'

/*
 * The conditions of a gate, a row each (./gateConditions.ts): the rule alone, on the map as it ships. The gates
 * are those of a made-up paper mill; the rows on the screen are ./Conditions.test.tsx's.
 */

let map: DefinitionMap
/** The gates whose rule is a list of conditions, as the map lists them. */
let GATES: string[]
beforeAll(async () => {
  map = await loadMap()
  GATES = Object.keys(map.is).filter((is) => entryOf(map, is)?.needs?.some((need) => need.key === 'exception-rule' && need.type === NEED_TYPE.conditions))
})

type Facts = Record<string, string>
const RULE = 'needs.exception-rule'
const gate = (id: string, facts: Facts = {}, is = 'gate-merge'): NodeItem => ({ ...createNode({ id, layerId: 'ground', label: id }), factory: { facts: { is, ...facts } } })
const shown = (...nodes: NodeItem[]): ConditionsShown => {
  const rows = conditionsShown(nodes, map)
  if (rows === undefined) throw new Error('no rows')
  return rows
}
/** The facts of a gate once a change is said to it, as the setter of a fact says them: one that is taken off goes, a new one stands last. */
function after(node: NodeItem, says: readonly Says[]): Facts {
  const facts = { ...node.factory?.facts }
  for (const { node: to, fact, text } of says) {
    if (to.id !== node.id) continue
    if (text === '') delete facts[fact]
    else facts[fact] = text
  }
  return facts
}
const changed = (node: NodeItem, next: readonly string[]): Facts => {
  const change = shown(node).change(next)
  if (!('says' in change)) throw new Error('not written')
  return after(node, change.says)
}
/** A value of the kind that a condition takes, made up. */
const example = (choice: Choice): [value: string, unit?: string] => {
  const takes = choice.takes
  if (takes === undefined) return ['']
  return takes.entry === 'level' ? ['high'] : takes.entry === 'count' ? ['3'] : takes.entry === 'amount' ? ['250', takes.units[takes.units.length - 1]] : takes.entry === 'sentence' ? ['The felt was changed on a night shift.'] : ['[pulper, dryer]']
}
const letter = (...codes: number[]): string => String.fromCodePoint(...codes)

describe('each condition at each gate that reads it', () => {
  it('is a row with its words and its one value: written as the file writes it and read back as said, for every pair of a gate and a condition that the map makes', () => {
    const pairs = map.form.conditions.reduce((count, each) => count + (each.at.length === 0 ? GATES.length : each.at.length), 0)
    let walked = 0
    for (const is of GATES) {
      for (const choice of shown(gate('g', {}, is)).list) {
        const [value, unit] = example(choice)
        const written = conditionWritten(choice, value, unit)
        expect(written, `${is} ${choice.when}`).toBeDefined()
        const [row] = shown(gate('g', { [`${RULE}.1`]: written ?? '' }, is)).rows
        expect([row.written, row.is?.when, row.value, row.unit], `${is} ${choice.when}`).toEqual([written, choice.when, choice.takes?.entry === 'list' ? '[pulper, dryer]' : value, unit])
        expect(conditionSays(choice.when), choice.when).not.toBe(choice.when)
        walked++
      }
    }
    expect(GATES).toHaveLength(5)
    expect(walked).toBe(pairs)
  })

  it('a value is written by its kind: a level, a count, an amount and a plain word bare, every other sentence in quotes, a list in brackets with a word that is no plain word in quotes; a value of another kind is not written', () => {
    const at = (is: string, when: string): Choice => shown(gate('g', {}, is)).list.find((choice) => choice.when === when)!
    expect(conditionWritten(at('gate-merge', 'change-risk'), 'medium')).toBe('{ when: change-risk, at-least: medium }')
    expect(conditionWritten(at('gate-merge', 'change-size'), '400', 'lines')).toBe('{ when: change-size, above: 400 lines }')
    expect(conditionWritten(at('gate-production-action', 'attempts'), '3')).toBe('{ when: attempts, above: 3 }')
    expect(conditionWritten(at('gate-binding-change', 'data-size'), '1.5', 'TB')).toBe('{ when: data-size, above: 1.5 TB }')
    expect(conditionWritten(at('gate-merge', 'other'), ' the felt: changed at night ')).toBe('{ when: other, about: "the felt: changed at night" }')
    expect(conditionWritten(at('gate-merge', 'other'), 'felt')).toBe('{ when: other, about: felt }')
    expect(conditionWritten(at('gate-merge', 'other'), 'true')).toBe('{ when: other, about: "true" }')
    expect(conditionWritten(at('gate-merge', 'touches'), 'pulper, wet end')).toBe('{ when: touches, areas: [pulper, "wet end"] }')
    expect(conditionWritten(at('gate-merge', 'widens-agent-rights'))).toBe('{ when: widens-agent-rights }')
    expect([
      conditionWritten(at('gate-merge', 'change-risk'), 'severe'),
      conditionWritten(at('gate-merge', 'change-size'), 'many', 'lines'),
      conditionWritten(at('gate-merge', 'change-size'), '400', 'GB'),
      conditionWritten(at('gate-production-action', 'attempts'), '3.5'),
      conditionWritten(at('gate-merge', 'other'), '  '),
      conditionWritten(at('gate-merge', 'touches'), '[[pulper]]'),
      conditionWritten(at('gate-merge', 'touches'), ''),
    ]).toEqual([undefined, undefined, undefined, undefined, undefined, undefined, undefined])
    expect([...LEVELS]).toEqual(['low', 'medium', 'high'])
  })

  it('a condition of each kind of value that a save knows is listed, and what its row offers and writes is of that kind for the save; one of any other kind is not listed', () => {
    const conditions = [...VALUE_KINDS, 'moon'].map((kind) => ({ when: `of-${kind}`, at: [], values: [{ key: 'by', kind }] }))
    const everyKind: DefinitionMap = { ...map, form: { ...map.form, conditions } }
    const list = conditionsShown([gate('wire')], everyKind)?.list ?? []
    expect(list.map((choice) => choice.when)).toEqual(VALUE_KINDS.map((kind) => `of-${kind}`))
    const inFile = () => ({ paths: new Set(['pulper', 'dryer']), holds: new Set(['pulper', 'dryer']) })
    const written = list.flatMap((choice, at) => {
      const { entry = 'sentence', units = [], words = [] } = choice.takes ?? {}
      const entered: [string, string?][] = entry === 'level' ? LEVELS.map((level) => [level]) : units.length > 0 ? units.map((unit) => ['250', unit]) : words.length > 0 ? words.map((word) => [`[${word}]`]) : [example(choice)]
      return entered.map(([value, unit]) => ({ kind: VALUE_KINDS[at], line: conditionWritten(choice, value, unit) }))
    })
    const taken = written.filter(({ kind, line }) => {
      const read = readLine(line ?? '')
      return !('refused' in read) && read.line.kind === 'mapping' && takesValue(kind, read.line.pairs[1][1], everyKind, inFile)
    })
    expect(taken).toEqual(written)
  })

  it('a list of names and the kinds of a move are entered word by word: the words said, those of the form that are not, one more, one fewer, and the letters of the fact that a word more would make', () => {
    const row = (is: string, text: string) => shown(gate('g', { [`${RULE}.1`]: text }, is)).rows[0]
    const names = wordsEntry(row('gate-merge', '{ when: touches, areas: [pulper, "wet end"] }'))!
    expect([names.open, names.items, names.unsaid, names.differ]).toEqual([true, ['pulper', 'wet end'], [], false])
    expect([names.more('[pulper]', ['dryer', 'pulper', 'dryer']), names.more('[pulper]', ['pulper']), names.fewer('[pulper, dryer]', 0), names.fewer('[pulper]', 0), names.fewer('[pulper]', 1)]).toEqual(['[pulper, dryer]', undefined, '[dryer]', '', undefined])
    expect([names.typed('dryer, size press'), names.typed('[[dryer]]'), names.typed('')]).toEqual([{ words: ['dryer', 'size press'] }, { refused: NOT_A_LIST }, { words: [] }])
    expect([names.longest(['dryer']), names.longest(['pulper'])]).toEqual(['{ when: touches, areas: [pulper, "wet end", dryer] }'.length, 0])
    const moves = wordsEntry(row('gate-binding-change', '{ when: move-is, any-of: [retire] }'))!
    expect([moves.open, moves.items, moves.unsaid]).toEqual([false, ['retire'], map.form.moves.filter((move) => move !== 'retire')])
    expect(map.form.moves).toHaveLength(11)
    // A list of slots and of classes of data, a row that takes no list and a row as written are entered otherwise.
    expect([row('gate-binding-change', '{ when: holds, any-of: [ledgers] }'), row('gate-merge', '{ when: change-risk, at-least: low }'), row('gate-merge', '{ when: attempts, above: 3 }')].map(wordsEntry)).toEqual([undefined, undefined, undefined])
  })

  it('"Add a condition" lists at each gate what the form reads there, in the form’s order; a condition without a value that is said is not listed again, one with a value is, and another reason may stand twice', () => {
    for (const is of GATES) {
      expect(shown(gate('g', {}, is)).list.map((choice) => choice.when), is).toEqual(map.form.conditions.filter((each) => each.at.length === 0 || each.at.includes(is)).map((each) => each.when))
    }
    const said = shown(gate('g', { [`${RULE}.1`]: '{ when: widens-agent-rights }', [`${RULE}.2`]: '{ when: other, about: "the felt" }', [`${RULE}.3`]: '{ when: change-risk, at-least: low }' }))
    expect(said.list.map((choice) => choice.when)).toEqual(['change-risk', 'touches', 'change-size', 'service-tier', 'other'])
    expect(shown(gate('a', {}, 'gate-spec'), gate('b', {}, 'gate-production-action')).list.map((choice) => choice.when)).toEqual(['other'])
  })
})

describe('a change writes a fact for each condition', () => {
  const FIVE = ['{ when: change-risk, at-least: medium }', '{ when: touches, areas: [pulper, dryer] }', '{ when: change-size, above: 400 lines }', '{ when: widens-agent-rights }', `{ when: other, about: "${'a reel '.repeat(17).trim()}" }`]

  it('five conditions are five facts from 1, none longer than a value holds; the one fact is taken off in the same change', () => {
    const one = gate('g', { 'needs.mode': 'human-on-exception', [RULE]: `[${FIVE.slice(0, 4).join(', ')}]` })
    expect(shown(one).rows.map((row) => row.written)).toEqual(FIVE.slice(0, 4))
    const facts = changed(one, FIVE)
    expect(facts).toEqual({ is: 'gate-merge', 'needs.mode': 'human-on-exception', ...Object.fromEntries(FIVE.map((text, at) => [`${RULE}.${at + 1}`, text])) })
    expect(Math.max(...Object.values(facts).map((text) => text.length))).toBeLessThanOrEqual(FACTORY_LIMITS.factValue)
    expect(shown(gate('g', facts)).rows.map((row) => [row.is?.when, row.value, row.unit])).toEqual([['change-risk', 'medium', undefined], ['touches', '[pulper, dryer]', undefined], ['change-size', '400', 'lines'], ['widens-agent-rights', '', undefined], ['other', 'a reel '.repeat(17).trim(), undefined]])
  })

  it('a cross numbers the others anew from 1 with no gap; the last row crossed leaves no fact of the rule', () => {
    const said = gate('g', Object.fromEntries(FIVE.map((text, at) => [`${RULE}.${at + 1}`, text])))
    const change = shown(said).change(FIVE.filter((_, at) => at !== 1))
    expect('says' in change && change.says.map(({ fact, text }) => [fact, text])).toEqual([[`${RULE}.5`, ''], [`${RULE}.2`, FIVE[2]], [`${RULE}.3`, FIVE[3]], [`${RULE}.4`, FIVE[4]]])
    expect(changed(gate('g', { [`${RULE}.1`]: FIVE[0] }), [])).toEqual({ is: 'gate-merge' })
    expect(changed(gate('g', { [RULE]: `[${FIVE[0]}]` }), [])).toEqual({ is: 'gate-merge' })
  })

  it('the row of the rule stands where the first condition was said, and no condition by number has a row of its own', () => {
    const said = gate('g', { 'needs.approver': 'the shift lead', [`${RULE}.1`]: FIVE[0], [`${RULE}.2`]: FIVE[3], 'needs.quorum': '2' })
    const part = needsShown([said], map)
    expect(part.rows.map((row) => row.key)).toEqual(['approver', 'exception-rule', 'quorum'])
    expect(part.conditions?.rows.map((row) => row.is?.when)).toEqual(['change-risk', 'widens-agent-rights'])
  })

  it('a change is said a fact once to all the gates that take it, what goes first and the conditions in the order of their numbers: each gate then says its facts key for key as it would alone', () => {
    const [first, second, third] = FIVE
    const byNumber = gate('numbered', { [`${RULE}.1`]: first, [`${RULE}.2`]: second })
    const inOne = gate('one', { [RULE]: `[${first}, ${second}]` })
    const change = shown(byNumber, inOne).change([first, second, third])
    if (!('says' in change)) throw new Error('not written')
    const once = saidOnce(change.says)
    expect(once.map(({ nodes, fact, text }) => [nodes.map((node) => node.id).join(' '), fact, text])).toEqual([
      ['one', RULE, ''],
      ['one', `${RULE}.1`, first],
      ['one', `${RULE}.2`, second],
      ['numbered one', `${RULE}.3`, third],
    ])
    const each = once.flatMap(({ nodes, fact, text }) => nodes.map((node): Says => ({ node, fact, text })))
    for (const node of [byNumber, inOne]) expect(Object.entries(after(node, each)), node.id).toEqual(Object.entries(after(node, change.says)))
  })
})

describe('what a drawing says is kept', () => {
  it('(i) one fact that reads as no list of conditions, or as a list of none, stays the text of today', () => {
    for (const text of ['tier 1', '[pulper, dryer]', '[[{ when: other }]]', '[]', '{ at-least: low }']) {
      const said = gate('g', { 'needs.mode': 'human-on-exception', [RULE]: text })
      expect(conditionsShown([said], map), text).toBeUndefined()
      expect(needsShown([said], map).rows.map((row) => [row.key, row.said, row.control]), text).toEqual([['exception-rule', text, undefined]])
    }
  })

  it('(ii) a condition that the form does not name, does not read at this gate, or whose value is not of its kind or stands under another key, is a row as written; a change of another row writes it back to the letter', () => {
    const AS_WRITTEN = ['{ when: moon-phase }', '{ when: attempts, above: 3 }', '{ when: change-risk, at-least: severe }', '{ when: change-risk, at-least: low, also: high }', '{ when: change-risk, least: low }', '{ when: widens-agent-rights, by: much }', '{ when: change-size, above: "400 lines" }', '{   when:   touches ,areas: pulper }', 'tier 1', '[{ when: other, about: one }, { when: other, about: two }]']
    const said = gate('g', Object.fromEntries([...AS_WRITTEN, '{ when: change-risk, at-least: low }'].map((text, at) => [`${RULE}.${at + 1}`, text])))
    const rows = shown(said).rows
    expect(rows.slice(0, -1).map((row) => [row.written, row.is])).toEqual(AS_WRITTEN.map((text) => [text, undefined]))
    expect(rows[rows.length - 1].is?.when).toBe('change-risk')
    const facts = changed(said, [...AS_WRITTEN, '{ when: change-risk, at-least: high }'])
    expect(AS_WRITTEN.map((_, at) => facts[`${RULE}.${at + 1}`])).toEqual(AS_WRITTEN)
    expect(facts[`${RULE}.${AS_WRITTEN.length + 1}`]).toBe('{ when: change-risk, at-least: high }')
  })

  it('(iii) facts by number with a gap are rows in the order of their numbers, and the first change numbers them from 1; a number that begins with a nought keeps the row under its key', () => {
    const said = gate('g', { [`${RULE}.3`]: '{ when: widens-agent-rights }', [`${RULE}.1`]: '{ when: change-risk, at-least: low }', [`${RULE}.02`]: '{ when: other, about: kept }' })
    expect(shown(said).rows.map((row) => row.is?.when)).toEqual(['change-risk', 'widens-agent-rights'])
    expect(needsShown([said], map).rows.map((row) => row.key)).toEqual(['exception-rule', 'exception-rule.02'])
    expect(changed(said, ['{ when: change-risk, at-least: high }', '{ when: widens-agent-rights }'])).toEqual({ is: 'gate-merge', [`${RULE}.1`]: '{ when: change-risk, at-least: high }', [`${RULE}.02`]: '{ when: other, about: kept }', [`${RULE}.2`]: '{ when: widens-agent-rights }' })
  })

  it('(iv) the one fact beside facts by number: the rows are the conditions of the one fact, each fact by number keeps the row under its key, and the first change keeps them behind, none lost', () => {
    const said = gate('g', { [RULE]: '[{ when: change-risk, at-least: low }]', [`${RULE}.1`]: '{ when: widens-agent-rights }', [`${RULE}.4`]: 'tier 1' })
    expect(shown(said).rows.map((row) => row.written)).toEqual(['{ when: change-risk, at-least: low }'])
    expect(needsShown([said], map).rows.map((row) => row.key)).toEqual(['exception-rule', 'exception-rule.1', 'exception-rule.4'])
    expect(changed(said, ['{ when: change-risk, at-least: high }'])).toEqual({ is: 'gate-merge', [`${RULE}.1`]: '{ when: change-risk, at-least: high }', [`${RULE}.2`]: '{ when: widens-agent-rights }', [`${RULE}.3`]: 'tier 1' })
  })

  it('(v) several gates: rows where all say the same list or none; where they differ the part shows what it shows today', () => {
    const low = '{ when: change-risk, at-least: low }'
    const [one, other] = [gate('a', { [RULE]: `[${low}]` }), gate('b', { [`${RULE}.1`]: low }, 'gate-spec')]
    const both = shown(one, other)
    expect(both.rows.map((row) => row.is?.when)).toEqual(['change-risk'])
    const change = both.change([low, '{ when: other, about: both }'])
    expect('says' in change && [after(one, change.says), after(other, change.says)]).toEqual([
      { is: 'gate-merge', [`${RULE}.1`]: low, [`${RULE}.2`]: '{ when: other, about: both }' },
      { is: 'gate-spec', [`${RULE}.1`]: low, [`${RULE}.2`]: '{ when: other, about: both }' },
    ])
    expect(shown(gate('a'), gate('b')).rows).toEqual([])
    const differ = [gate('a', { [RULE]: `[${low}]`, 'needs.mode': 'human-on-exception' }), gate('b', { [`${RULE}.1`]: '{ when: other, about: b }', 'needs.mode': 'human-on-exception' })]
    expect(conditionsShown(differ, map)).toBeUndefined()
    expect(needsShown(differ, map).rows.map((row) => row.key)).toEqual(['exception-rule', 'exception-rule.1'])
    expect(conditionsShown([gate('a', { [RULE]: `[${low}]` }), gate('b')], map)).toBeUndefined()
  })

  it('(vi) a gate beside a slot that is no gate, a gate whose rule is no list of the form, and a gate before the map has come: as today', () => {
    const store: NodeItem = { ...createNode({ id: 's', layerId: 'ground', label: 's' }), factory: { facts: { is: 'durable-store' } } }
    expect(conditionsShown([gate('g'), store], map)).toBeUndefined()
    expect(conditionsShown([store], map)).toBeUndefined()
    expect(conditionsShown([gate('g', {}, 'human-approval-gate')], map)).toBeUndefined()
    expect(conditionsShown([gate('g')], undefined)).toBeUndefined()
    expect(conditionsShown([], map)).toBeUndefined()
    expect(needsShown([gate('g', { [`${RULE}.1`]: '{ when: other, about: kept }' })], undefined).rows.map((row) => row.key)).toEqual(['exception-rule.1'])
    expect(needsShown([store], map).conditions).toBeUndefined()
  })

  it('(vii) nothing is written where a gate has no room for the facts, or where a fact would be longer than a value holds; nothing is cut', () => {
    const fill = (count: number): Facts => Object.fromEntries(Array.from({ length: count }, (_, at) => [`note-${at}`, 'kept']))
    const three = '[{ when: change-risk, at-least: low }, { when: widens-agent-rights }, { when: other, about: kept }]'
    const rows = ['{ when: change-risk, at-least: high }', '{ when: widens-agent-rights }', '{ when: other, about: kept }']
    // 24 facts with the one fact among them: three conditions need two places more.
    expect(shown(gate('g', { ...fill(FACTORY_LIMITS.facts - 2), [RULE]: three })).change(rows)).toEqual({ full: true })
    expect(shown(gate('g', { ...fill(FACTORY_LIMITS.facts - 3), [RULE]: three })).change(rows)).toEqual({ full: true })
    expect('says' in shown(gate('g', { ...fill(FACTORY_LIMITS.facts - 4), [RULE]: three })).change(rows)).toBe(true)
    expect([shown(gate('g', fill(FACTORY_LIMITS.facts - 1))).full, shown(gate('g', fill(FACTORY_LIMITS.facts - 2))).full]).toEqual([true, false])
    // One full gate among two: nothing is written to either.
    expect(shown(gate('a', fill(FACTORY_LIMITS.facts - 1)), gate('b')).change(['{ when: widens-agent-rights }'])).toEqual({ full: true })
    // A shape of the pack that does not say what it is says so with its first fact: one place fewer.
    const packed: NodeItem = { ...createNode({ id: 'p', layerId: 'ground', label: 'p' }), concept: 'abstract-gate-merge', factory: { facts: fill(FACTORY_LIMITS.facts - 1) } }
    expect(shown(packed).change(['{ when: widens-agent-rights }'])).toEqual({ full: true })
    // A full gate still lets a row go.
    expect('says' in shown(gate('g', { ...fill(FACTORY_LIMITS.facts - 2), [`${RULE}.1`]: rows[1] })).change([])).toBe(true)
    const other = shown(gate('g')).list.find((choice) => choice.when === 'other')!
    const reason = (letters: number): string => conditionWritten(other, `a ${'r'.repeat(letters - 2)}`)!
    const room = FACTORY_LIMITS.factValue - '{ when: other, about: "" }'.length
    expect(reason(room)).toHaveLength(FACTORY_LIMITS.factValue)
    expect('says' in shown(gate('g')).change([reason(room)])).toBe(true)
    expect(shown(gate('g')).change([reason(room + 1)])).toEqual({ long: FACTORY_LIMITS.factValue + 1 })
  })

  it('(viii) what a file of a stranger may have laid in the facts throws nothing and shows as written', () => {
    const hidden = letter(0x200b)
    const STRANGE = ['{ when: __proto__ }', '{ when: constructor }', '{ when: constructor, prototype: [a] }', ','.repeat(200), `{ when: ${hidden} }`, `{ when: change-risk, at-least: ${hidden}low }`, 'x'.repeat(FACTORY_LIMITS.factValue), '{ __proto__: other }', '{ when: other, about: { deep: [1] } }']
    for (const text of STRANGE) {
      const [row] = shown(gate('g', { [`${RULE}.1`]: text })).rows
      expect([row.written, row.is], JSON.stringify(text)).toEqual([text, undefined])
      expect(() => conditionsShown([gate('g', { [RULE]: text })], map), JSON.stringify(text)).not.toThrow()
      expect(() => needsShown([gate('g', { [RULE]: text, [`${RULE}.1`]: text })], map), JSON.stringify(text)).not.toThrow()
    }
    const facts = changed(gate('g', Object.fromEntries(STRANGE.map((text, at) => [`${RULE}.${at + 1}`, text]))), [...STRANGE, '{ when: widens-agent-rights }'])
    expect(STRANGE.map((_, at) => facts[`${RULE}.${at + 1}`])).toEqual(STRANGE)
    // A line break inside a sentence is read as a file reads it, a blank: the row says the sentence, and its fact stays to the letter until that row is changed.
    for (const [inside, reads] of [[letter(0x0a), 'a b'], [`${letter(0x0d)}${letter(0x0a)}`, 'a b']]) {
      const broken = `{ when: other, about: "a${inside}b" }`
      const [row] = shown(gate('g', { [`${RULE}.1`]: broken })).rows
      expect([row.written, row.is?.when, row.value]).toEqual([broken, 'other', reads])
      expect(changed(gate('g', { [`${RULE}.1`]: broken }), [broken, '{ when: widens-agent-rights }'])[`${RULE}.1`]).toBe(broken)
    }
  })
})

describe('the definition file', () => {
  const HANDED = { say: quoted, inReadingOrder }
  const THREE = ['{ when: other, about: damp }', '{ when: other, about: "the felt was changed" }', '{ when: other, about: "a second reason" }']
  /** The file of a made-up mill with one gate that says these facts; nothing where the writer leaves the gate out whole. */
  function file(is: string, facts: Facts): string | undefined {
    const ops = [
      { op: 'addShape', id: 'intake', concept: 'abstract-station-intake', label: 'Intake', position: { x: 0, z: 0 } },
      { op: 'addShape', id: 'gate', concept: entryOf(map, is)?.shape, label: 'Reel gate', position: { x: 300, z: 0 }, factory: { facts } },
      { op: 'connect', from: 'intake', to: 'gate' },
    ]
    const out = writeDefinition(applyOps(createDocument('Paper mill'), ops).doc, map, HANDED)
    if ('refused' in out) throw new Error(out.refused)
    if (out.leftOut.length > 0) return undefined
    expect(out.text, is).toContain('exception-rule')
    return out.text
  }
  const byNumber = (rows: readonly string[]): Facts => Object.fromEntries(rows.map((text, at) => [`${RULE}.${at + 1}`, text]))
  const ONE = { [RULE]: `[${THREE.join(', ')}]` }

  it('(ix) of a gate whose conditions were added row by row is to the byte the file of the one fact that says the same list, at each gate that the writer writes, where the rule is the last need said', () => {
    const mode = { 'needs.mode': 'human-on-exception', 'needs.approver': 'the shift lead' }
    const files = GATES.map((is) => [file(is, { ...mode, ...byNumber(THREE) }), file(is, { ...mode, ...ONE })])
    for (const [rows, one] of files) expect(rows).toBe(one)
    // The gate of a change of bindings is written with its standing check alone: it is in neither file.
    expect(GATES.filter((_, at) => files[at][0] === undefined)).toEqual(['gate-binding-change'])
  })

  it('(ix) where another need is said after the rule, the file says the same keys with the same values and the rule stands behind the needs that follow it', () => {
    for (const is of GATES) {
      const rows = file(is, { 'needs.mode': 'human-on-exception', ...byNumber(THREE), 'needs.approver': 'the shift lead' })?.split('\n')
      const one = file(is, { 'needs.mode': 'human-on-exception', ...ONE, 'needs.approver': 'the shift lead' })?.split('\n')
      if (rows === undefined || one === undefined) continue
      expect([...rows].sort(), is).toEqual([...one].sort())
      const place = (lines: string[], key: string) => lines.findIndex((line) => line.trimStart().startsWith(`${key}:`))
      expect([place(one, 'exception-rule') < place(one, 'approver'), place(rows, 'approver') < place(rows, 'exception-rule')], is).toEqual([true, true])
    }
  })

  it('(x) the example’s merge gate draws the risk of the change at medium, and its one fact is as it was', () => {
    const merge = Object.values(abstractFactory(CLASSIC_THEME).nodes).find((node) => node.label === 'Merge gate')!
    const before = { ...merge.factory?.facts }
    const [row] = shown(merge).rows
    expect([conditionSays(row.is?.when ?? ''), row.value]).toEqual(['The risk of the change is at least', 'medium'])
    expect(merge.factory?.facts).toEqual(before)
    expect(before[RULE]).toBe('[{ when: change-risk, at-least: medium }]')
  })

  /** A definition file as the app opens it: its gate, what was left out, and the file written of the drawing that it made. */
  async function opened(text: string): Promise<{ node: NodeItem; leftOut: unknown[]; again: string }> {
    const read = await importer.read(new TextEncoder().encode(text), 'mill.definition.yaml')
    if ('refused' in read) throw new Error('not opened')
    const again = writeDefinition(read.doc, map, HANDED)
    if ('refused' in again) throw new Error(again.refused)
    return { node: Object.values(read.doc.nodes).find((node) => node.label === 'Reel gate')!, leftOut: read.leftOut, again: again.text }
  }
  /** The facts of the rule of a gate: the one fact, or a fact each by number. */
  const ruleFacts = (node: NodeItem): string[] => Object.keys(node.factory?.facts ?? {}).filter((fact) => fact.startsWith(RULE))
  const MODE = { 'needs.mode': 'human-on-exception' }
  const SIX = [
    '{ when: change-risk, at-least: high }',
    '{ when: touches, areas: [pulper, dryer, winder, calender, coater] }',
    '{ when: change-size, above: 250 lines }',
    '{ when: service-tier, any-of: [gold, silver, bronze] }',
    '{ when: widens-agent-rights }',
    '{ when: other, about: "the felt was changed on a night shift" }',
  ]
  const MANY = Array.from({ length: FACTORY_LIMITS.facts - 2 }, (_, at) => `{ when: change-size, above: ${at + 1} lines }`)
  const onOneLine = (rows: readonly string[]): string => `[${rows.join(', ')}]`

  it('(xi) written from the rows, opened and written again is itself to the byte at each gate that the writer writes, and its rows read the same conditions', async () => {
    let walked = 0
    for (const is of GATES) {
      const first = file(is, changed(gate('g', MODE, is), THREE))
      if (first === undefined) continue
      const { node, leftOut, again } = await opened(first)
      expect([shown(node).rows.map((row) => row.written), leftOut, again === first], is).toEqual([THREE, [], true])
      walked += 1
    }
    // Every gate but the one that is written with its standing check alone.
    expect(walked).toBe(GATES.length - 1)
  })

  it('(xii) a rule of six and of twenty-two conditions that the rows wrote opens with a fact a condition, none lost, and is written again the same to the byte', async () => {
    expect([onOneLine(SIX).length, onOneLine(MANY).length > FACTORY_LIMITS.factValue]).toEqual([301, true])
    for (const rows of [SIX, MANY]) {
      const first = file('gate-merge', changed(gate('g', MODE), rows))!
      const { node, leftOut, again } = await opened(first)
      expect(shown(node).rows.map((row) => row.written)).toEqual(rows)
      expect(ruleFacts(node)).toEqual(rows.map((_, at) => `${RULE}.${at + 1}`))
      expect([leftOut, again === first]).toEqual([[], true])
    }
  })

  it('(xii) a rule that a fact holds on one line opens as the one fact, to the last letter that fits; one letter more and it opens a fact a condition; each is written again the same to the byte', async () => {
    const withReason = (letters: number): string[] => {
      const before = [...THREE, '{ when: other, about: "a " }']
      return [...THREE, `{ when: other, about: "a ${'r'.repeat(letters - onOneLine(before).length)}" }`]
    }
    for (const [letters, facts] of [[160, [RULE]], [FACTORY_LIMITS.factValue, [RULE]], [FACTORY_LIMITS.factValue + 1, [1, 2, 3, 4].map((at) => `${RULE}.${at}`)]] as const) {
      const rows = withReason(letters)
      const first = file('gate-merge', changed(gate('g', MODE), rows))!
      const { node, leftOut, again } = await opened(first)
      expect([onOneLine(rows).length, ruleFacts(node), leftOut, again === first], String(letters)).toEqual([letters, facts, [], true])
      expect(facts.length > 1 || node.factory?.facts?.[RULE] === onOneLine(rows), String(letters)).toBe(true)
      expect(shown(node).rows.map((row) => row.written)).toEqual(rows)
    }
  })

  it('(xii) where another need is said after a long rule, the file opened and written again is the same to the byte', async () => {
    const first = file('gate-merge', { ...changed(gate('g', MODE), SIX), 'needs.approver': 'the shift lead' })!
    const { node, leftOut, again } = await opened(first)
    expect([ruleFacts(node).length, leftOut, again === first]).toEqual([SIX.length, [], true])
  })
})
