import { readFileSync } from 'node:fs'
import { beforeAll, describe, expect, it } from 'vitest'
import { quoted } from '../api/labelSaid'
import { applyOps } from '../api/ops'
import { inReadingOrder } from '../factory/engine/readingOrder'
import { createDocument } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { SECOND_DRAWING } from './kept/secondDrawing'
import { loadMap } from './map'
import type { DefinitionMap } from './map'
import { MOST } from './said'
import { MADE_UP_MAP, UNSEEN_LETTER, UNSEEN_TAGS, UNSEEN_TAGS_SAID } from './testing'
import { DEFINITION_FILE_END, writeDefinition } from './write'
import type { Written } from './write'

const KEPT = new URL(`./kept/second${DEFINITION_FILE_END}`, import.meta.url)
const HANDED = { say: quoted, inReadingOrder }

type Facts = Record<string, string>
let at = 0
/** A shape, each a step to the east of the one before: the reading order is the order in which they are made. */
const shape = (label: string, facts: Facts, concept?: string): object => ({ op: 'addShape', id: `s${at}`, label, position: { x: 300 * at++, z: 0 }, factory: { facts }, ...(concept ? { concept } : {}) })
/** A standing check: any shape that says which check it is. */
const check = (label: string, facts: Facts): object => shape(label, facts)
const tight = (label: string, facts: Facts = {}): object => check(label, { check: 'gate-not-looser', 'on-break': 'refuse', ...facts })
const INTAKE = shape('Intake', {}, 'abstract-station-intake')
const BINDING_GATE = shape('Binding gate', { 'needs.mode': 'human-approves' }, 'abstract-gate-binding-change')
const A_PERSON_DECIDES = check('A person decides', { check: 'person-decides', 'with.when': 'no-way-back', 'on-break': 'refuse' })

function written(...ops: readonly object[]): Written {
  const out = writeDefinition(applyOps(createDocument('City bikes'), [INTAKE, ...ops]).doc, MADE_UP_MAP, HANDED)
  if ('refused' in out) throw new Error(out.refused)
  return out
}
/** The lines of the file from its standing checks on. */
function checksOf(file: Written): string[] {
  const lines = file.text.split('\n').slice(0, -1)
  const from = lines.findIndex((line) => line.startsWith('invariants:'))
  return from < 0 ? [] : lines.slice(from)
}

/** A check that is wider than the columns of a file: a line for each of its keys. */
const onLines = (id: string, name: string, values: string, onBreak: string): string[] => [`  - id: ${id}`, `    check: ${name}`, `    with: ${values}`, `    on-break: ${onBreak}`]

describe('the second kept drawing', () => {
  it('is written to the bytes of the kept file with its standing checks and its binding-change gate, a second writing gives the same bytes, and nothing is left out', async () => {
    const map = await loadMap()
    const write = (): unknown => writeDefinition(applyOps(createDocument('Untitled diagram'), SECOND_DRAWING).doc, map, HANDED)
    expect(write()).toMatchObject({ text: readFileSync(KEPT, 'utf8'), slots: 7, forms: 1, checks: 2, leftOut: [] })
    expect(write()).toMatchObject({ text: readFileSync(KEPT, 'utf8') })
  })
})

describe('a standing check', () => {
  it('is written under the last key of the file with its id from its label, its check and what happens when it breaks, and is counted', () => {
    const file = written(tight('Gates stay tight'))
    expect(checksOf(file)).toEqual(['invariants: [{ id: gates-stay-tight, check: gate-not-looser, on-break: refuse }]'])
    expect(file).toMatchObject({ slots: 1, checks: 1, leftOut: [] })
  })

  it('is written with its id from its fact, its values, how often it runs and its sentence, in the order of the file', () => {
    const file = written(check('Fresh', { about: 'Evidence is not older than a quarter.', every: '1 day', 'on-break': 'Propose and page', 'with.max-age': '90 days', check: 'evidence-fresh', id: 'Evidence stays fresh' }))
    expect(checksOf(file)).toEqual([
      'invariants:',
      '  - id: evidence-stays-fresh',
      '    check: evidence-fresh',
      '    with: { max-age: 90 d }',
      '    every: 1 d',
      '    on-break: propose-and-page',
      '    about: "Evidence is not older than a quarter."',
    ])
    expect(file.leftOut).toEqual([])
  })

  it('says a count, a boundary, lists of conditions, of trials and of needs, and what the file writes: a value of an axis, a kind of data, slots and blocks', () => {
    const file = written(
      shape('City bikes', { 'scopes.environment.dev': '{}' }, 'abstract-definition'),
      shape('Uploads', { is: 'durable-store', holds: 'PII', 'needs.data-residency': 'eu' }),
      check('Releases', { check: 'releases-hold', 'with.failed-max': '2', 'with.needs': 'retention', 'on-break': 'stop' }),
      check('Tried', { check: 'tried-as', 'with.slots': '[product.uploads, line]', 'with.kinds': 'canary', 'on-break': 'refuse' }),
      check('Inside', { check: 'bound-inside', 'with.boundary': 'data-residency', 'with.holds': 'PII', 'on-break': 'stop' }),
      check('Fresh', { check: 'evidence-fresh', 'with.environment': 'dev', 'with.max-age': '12 h', 'on-break': 'propose' }),
      check('People', { check: 'person-decides', 'with.when': 'no-way-back, open-incident', 'on-break': 'refuse' }),
    )
    expect(checksOf(file)).toEqual([
      'invariants:',
      ...onLines('releases', 'releases-hold', '{ failed-max: 2, needs: [retention] }', 'stop'),
      ...onLines('tried', 'tried-as', '{ slots: [product.uploads, line], kinds: [canary] }', 'refuse'),
      ...onLines('inside', 'bound-inside', '{ boundary: data-residency, holds: pii }', 'stop'),
      ...onLines('fresh', 'evidence-fresh', '{ max-age: 12 h, environment: dev }', 'propose'),
      ...onLines('people', 'person-decides', '{ when: [no-way-back, open-incident] }', 'refuse'),
    ])
    expect(file).toMatchObject({ checks: 5, leftOut: [] })
  })

  it.each([
    ['names a check that this version does not know', check('Drift', { check: 'evidence-new', 'on-break': 'propose' }), '"Drift" names the check "evidence-new", which this version does not know.'],
    ['does not say what happens when it breaks', check('Drift', { check: 'evidence-fresh' }), '"Drift" does not say what happens when it breaks.'],
    ['says an end that is none', tight('Drift', { 'on-break': 'shrug' }), '"Drift": "on-break" is "shrug". It takes one of: refuse, propose, propose-and-page, stop.'],
    ['turns a change down and looks at what runs', check('Drift', { check: 'evidence-fresh', 'on-break': 'refuse' }), '"Drift" cannot turn a change down: its check looks at what runs. It takes one of: propose, propose-and-page, stop.'],
    ['gives no id', tight('Yes'), '"Yes" gives no id that a file can hold: say one of 80 letters at the most as its fact "id".'],
    ['gives an id of more than 80 letters', tight('Drift', { id: 'x'.repeat(MOST.key + 1) }), '"Drift" gives no id that a file can hold: say one of 80 letters at the most as its fact "id".'],
    ['says a value that its check does not have', tight('Drift', { 'with.max-age': '90 d' }), '"Drift" says "with.max-age": a definition has no such key there.'],
    ['says a value that is not of its kind', check('Drift', { check: 'evidence-fresh', 'on-break': 'propose', 'with.max-age': 'soon' }), '"Drift": "with.max-age" is "soon". It takes a number and a unit, such as 90 d.'],
    ['says a count that is none', check('Drift', { check: 'releases-hold', 'on-break': 'stop', 'with.failed-max': 'few' }), '"Drift": "with.failed-max" is "few". It takes a whole number.'],
    ['says a condition that takes a value', check('Drift', { check: 'person-decides', 'on-break': 'refuse', 'with.when': '[change-risk]' }), '"Drift": "with.when" is "[change-risk]". It takes one or more of: no-way-back, open-incident.'],
    ['runs at no amount of time', tight('Drift', { every: 'often' }), '"Drift": "every" is "often". It takes a number and a unit, such as 90 d.'],
    ['is of person-decides and does not say when', check('Drift', { check: 'person-decides', 'on-break': 'refuse' }), '"Drift": "with.when" has no value.'],
    ['is of tried-as and does not say its kinds', check('Drift', { check: 'tried-as', 'on-break': 'refuse', 'with.slots': 'line' }), '"Drift": "with.kinds" has no value.'],
    ['is of bound-inside and does not say its boundary', check('Drift', { check: 'bound-inside', 'on-break': 'stop' }), '"Drift": "with.boundary" has no value.'],
    ['names an environment that the card does not', check('Drift', { check: 'evidence-fresh', 'on-break': 'stop', 'with.environment': 'staging' }), '"Drift": "staging" is no environment of this definition.'],
    ['names a kind of data that no slot holds', check('Drift', { check: 'evidence-held', 'on-break': 'stop', 'with.holds': 'pii' }), '"Drift": "pii" is no kind of data of this definition.'],
    ['names a slot that the file does not write', check('Drift', { check: 'tried-as', 'on-break': 'refuse', 'with.slots': '[line.intake, product.uploads]', 'with.kinds': 'canary' }), '"Drift": "product.uploads" is no slot of this definition.'],
    ['holds data inside a boundary that nothing draws', check('Drift', { check: 'bound-inside', 'on-break': 'stop', 'with.boundary': 'sovereignty-level' }), '"Drift": no slot of this definition needs "sovereignty-level".'],
  ])('is left out whole where it %s, and one sentence says why', (_, drawn, sentence) => {
    const file = written(drawn)
    expect(file.leftOut).toEqual([sentence])
    expect(file).toMatchObject({ checks: 0 })
    expect(file.text).not.toContain('invariants')
  })

  it('is left out where an earlier check in reading order has its id, written or not', () => {
    const file = written(tight('Drift', { 'on-break': 'shrug' }), tight('Other', { id: 'drift' }), tight('Third'))
    expect(file.leftOut).toEqual(['"Drift": "on-break" is "shrug". It takes one of: refuse, propose, propose-and-page, stop.', 'Two standing checks are named "drift": the second is not in the file.'])
    expect(checksOf(file)).toEqual(['invariants: [{ id: third, check: gate-not-looser, on-break: refuse }]'])
  })

  it('is said after the keys of the slots, and what it names that is gone after the uses that are gone', () => {
    const file = written(
      shape('Uploads', { is: 'durable-store', 'needs.colour': 'red', uses: 'product.nowhere' }),
      check('Drift', { check: 'evidence-fresh', 'on-break': 'stop', 'with.environment': 'staging' }),
      tight('Tight', { 'on-break': 'shrug' }),
      { op: 'addShape', id: 'note', label: 'A note', position: { x: 0, z: 900 } },
    )
    expect(file.leftOut).toEqual([
      '"Uploads" needs "colour", which is no need of "Durable store". Its needs: "retention", "egress-cost" and "data-residency".',
      '"Tight": "on-break" is "shrug". It takes one of: refuse, propose, propose-and-page, stop.',
      '"Uploads" uses "product.nowhere", which is not in the file.',
      '"Drift": "staging" is no environment of this definition.',
      '1 shape is no slot and is not in the file.',
    ])
  })
})

describe('the binding-change gate', () => {
  it('is written under the gates, never on the line, where a standing check says what a person always decides', () => {
    const file = written(BINDING_GATE, A_PERSON_DECIDES)
    expect(file.text.split('\n').slice(5, -1)).toEqual([
      'line: [{ station: intake, is: station-intake }]',
      'gates: { binding: { is: gate-binding-change, needs: { mode: human-approves } } }',
      'invariants:',
      '  - { id: a-person-decides, check: person-decides, with: { when: [no-way-back] }, on-break: refuse }',
    ])
    expect(file).toMatchObject({ slots: 2, checks: 1, leftOut: [] })
  })

  it('is left out where no standing check that is written says so, and its sentence says what to add', () => {
    const file = written(BINDING_GATE, tight('Tight'), check('A person decides', { check: 'person-decides', 'on-break': 'refuse' }))
    expect(file.leftOut).toEqual(['"Binding gate" is written once a standing check says what a person always decides.', '"A person decides": "with.when" has no value.'])
    expect(file.text).not.toContain('gates')
    expect(file).toMatchObject({ slots: 1, checks: 1 })
  })

  it('is found by a check that names it by its path', () => {
    const file = written(BINDING_GATE, A_PERSON_DECIDES, check('Tried', { check: 'tried-as', 'with.slots': 'gates.binding', 'with.kinds': 'canary', 'on-break': 'refuse' }))
    expect(checksOf(file).slice(-4)).toEqual(['  - id: tried', '    check: tried-as', '    with: { slots: [gates.binding], kinds: [canary] }', '    on-break: refuse'])
    expect(file.leftOut).toEqual([])
  })

  it('is left out with a check of its id that names it, where the check that a person decides comes second', () => {
    const file = written(BINDING_GATE, check('Tried', { id: 'one', check: 'tried-as', 'with.slots': 'gates.binding', 'with.kinds': 'canary', 'on-break': 'refuse' }), check('A person decides', { id: 'one', check: 'person-decides', 'with.when': 'no-way-back', 'on-break': 'refuse' }))
    expect(file.leftOut).toEqual([
      '"Binding gate" is written once a standing check says what a person always decides.',
      'Two standing checks are named "one": the second is not in the file.',
      '"Tried": "gates.binding" is no slot of this definition.',
    ])
    expect(file).toMatchObject({ slots: 1, checks: 0 })
  })
})

/** The ways a typed value says nothing: the two signs that a file has for it, in any letter case, and an empty text in quotes. */
const NOTHING = ['~', 'null', 'NULL', 'Null', '""', "''", '" "'] as const
/** Lists that hold nothing: each is refused as a value that is not of its kind. */
const NO_ITEMS = ['[]', '[ ]', '[~]', '[""]', '[null]', '[~, ~]'] as const

describe('a value that says nothing', () => {
  const CARD = shape('City bikes', { 'scopes.environment.dev': '{}' }, 'abstract-definition')
  const UPLOADS = shape('Uploads', { is: 'durable-store', holds: 'PII', 'needs.data-residency': 'eu' })
  /** A whole check for every kind of value of the made-up map. */
  const WHOLE: Readonly<Record<string, Facts>> = {
    'evidence-fresh': { check: 'evidence-fresh', 'with.max-age': '12 h', 'with.environment': 'dev', every: '1 d', 'on-break': 'propose' },
    'person-decides': { check: 'person-decides', 'with.when': 'no-way-back', 'on-break': 'refuse' },
    'tried-as': { check: 'tried-as', 'with.slots': 'product.uploads', 'with.kinds': 'canary', 'on-break': 'refuse' },
    'bound-inside': { check: 'bound-inside', 'with.boundary': 'data-residency', 'with.holds': 'PII', 'on-break': 'stop' },
    'releases-hold': { check: 'releases-hold', 'with.failed-max': '2', 'with.needs': 'retention', 'on-break': 'stop' },
  }

  it.each(Object.keys(WHOLE))('the whole check of %s is written', (name) => {
    expect(written(CARD, UPLOADS, check('Drift', WHOLE[name]))).toMatchObject({ checks: 1, leftOut: [] })
  })

  it.each([
    ['an amount of time', 'evidence-fresh', 'with.max-age'],
    ['a value of an axis', 'evidence-fresh', 'with.environment'],
    ['how often it runs', 'evidence-fresh', 'every'],
    ['what happens when it breaks', 'evidence-fresh', 'on-break'],
    ['a list of conditions', 'person-decides', 'with.when'],
    ['a list of slots', 'tried-as', 'with.slots'],
    ['a list of trials', 'tried-as', 'with.kinds'],
    ['a boundary', 'bound-inside', 'with.boundary'],
    ['a kind of data', 'bound-inside', 'with.holds'],
    ['a count', 'releases-hold', 'with.failed-max'],
    ['a list of needs', 'releases-hold', 'with.needs'],
  ])('in the place of %s leaves the check of %s out whole, and one sentence says that %s has no value', (_, name, fact) => {
    for (const nothing of NOTHING) {
      const file = written(CARD, UPLOADS, check('Drift', { ...WHOLE[name], [fact]: nothing }))
      expect(file.leftOut, nothing).toEqual([`"Drift": "${fact}" has no value.`])
      expect(file, nothing).toMatchObject({ checks: 0 })
      expect(file.text, nothing).not.toContain('invariants')
    }
  })

  it.each(NOTHING)('as the cases of a check that a person decides leaves the binding-change gate out with it: %s', (nothing) => {
    const file = written(BINDING_GATE, check('A person decides', { check: 'person-decides', 'with.when': nothing, 'on-break': 'refuse' }))
    expect(file.leftOut).toEqual(['"Binding gate" is written once a standing check says what a person always decides.', '"A person decides": "with.when" has no value.'])
    expect(file.text).not.toContain('gates')
    expect(file).toMatchObject({ slots: 1, checks: 0 })
  })

  it.each(NOTHING)('as the name of the check leaves the shape out, and one sentence says that check has no value: %s', (nothing) => {
    const file = written(check('Drift', { check: nothing, 'on-break': 'refuse' }))
    expect(file.leftOut).toEqual(['"Drift": "check" has no value.'])
    expect(file).toMatchObject({ checks: 0 })
  })
})

describe('every check of the map', () => {
  /** A value that this drawing makes good, for each kind of value of the form. */
  const GOOD: Readonly<Record<string, string>> = {
    time: '90 d',
    share: '20 percent',
    count: '3',
    conditions: '[no-way-back]',
    trials: '[canary]',
    dimensions: '[data-residency]',
    boundary: 'data-residency',
    'axis-value': 'main',
    class: 'pii',
    slots: '[product.rentals-db]',
  }
  const GATE_WRITTEN = 'is: gate-binding-change'
  type FormCheck = DefinitionMap['form']['checks'][number]
  let map: DefinitionMap
  let drawn: ArchDocument

  beforeAll(async () => {
    map = await loadMap()
    drawn = applyOps(createDocument('City bikes'), [
      shape('City bikes', { 'scopes.environment.main': '{}', 'scopes.lane.main': '{}' }, 'abstract-definition'),
      INTAKE,
      shape('Rentals DB', { is: 'relational-db', 'needs.data-residency': 'eu', holds: '[pii]' }),
      BINDING_GATE,
    ]).doc
  })

  const whole = (each: FormCheck): Facts => ({ check: each.check, 'on-break': each.finds === 'files' ? 'refuse' : 'propose', ...Object.fromEntries(each.with.map((value) => [`with.${value.key}`, GOOD[value.kind]])) })
  /** The drawing with one more shape, the check, as the file writes it; nothing where the writer throws. */
  function withCheck(facts: Facts): Written | undefined {
    try {
      const out = writeDefinition(applyOps(drawn, [check('Probe', facts)]).doc, map, HANDED)
      return 'refused' in out ? undefined : out
    } catch {
      return undefined
    }
  }

  it('is written where it is whole, and the binding-change gate with the one that says what a person always decides', () => {
    const files = map.form.checks.map((each) => ({ name: each.check, file: withCheck(whole(each)) }))
    expect(files).toHaveLength(19)
    expect(files.filter(({ file }) => file?.checks !== 1).map(({ name }) => name)).toEqual([])
    expect(files.filter(({ file }) => file?.text.includes(GATE_WRITTEN)).map(({ name }) => name)).toEqual(['person-decides'])
  })

  it('is left out with one sentence where one of its values, how often it runs or what happens when it breaks says nothing: nothing throws, and no gate is written', { timeout: 120_000 }, () => {
    const tally = { values: 0, every: 0, onBreak: 0, noValueSaid: 0, notOfItsKindSaid: 0, written: 0, threw: 0, gates: 0 }
    for (const each of map.form.checks) {
      const places: (readonly [fact: string, counted: 'values' | 'every' | 'onBreak'])[] = [...each.with.map((value) => [`with.${value.key}`, 'values'] as const), ['every', 'every'], ['on-break', 'onBreak']]
      for (const [fact, counted] of places) {
        for (const nothing of [...NOTHING, ...NO_ITEMS]) {
          tally[counted] += 1
          const file = withCheck({ ...whole(each), [fact]: nothing })
          if (file === undefined) tally.threw += 1
          else if (file.checks > 0) tally.written += 1
          else if (file.leftOut.includes(`"Probe": "${fact}" has no value.`)) tally.noValueSaid += 1
          else if (file.leftOut.some((sentence) => sentence.startsWith(`"Probe": "${fact}" is "`))) tally.notOfItsKindSaid += 1
          if (file?.text.includes(GATE_WRITTEN)) tally.gates += 1
        }
      }
    }
    // 22 values, and 19 times how often and what happens: each with the seven that say nothing and the six lists that hold nothing.
    expect(tally).toEqual({ values: 286, every: 247, onBreak: 247, noValueSaid: 60 * NOTHING.length, notOfItsKindSaid: 60 * NO_ITEMS.length, written: 0, threw: 0, gates: 0 })
  })
})

describe('the words of a stranger in a standing check', () => {
  it.each([
    ['a line break', 'Evidence\nstays fresh.', '"Evidence stays fresh."'],
    ['a colon and a blank, and a hash', 'key: value # no comment', '"key: value # no comment"'],
    ['a quote and a backslash', 'say "no" \\ never', '"say \\"no\\" \\\\ never"'],
    ['a letter that nobody sees', `zero${String.fromCodePoint(0x200b)}width`, '"zero\\u200bwidth"'],
    ['what begins a second document, an anchor and a tag', '--- &a !!str *a', '"--- &a !!str *a"'],
  ])('a sentence with %s stands in quotes on one line', (_, about, quotedText) => {
    const file = written(tight('Tight', { about }))
    expect(checksOf(file).at(-1)).toContain(`{ id: tight, check: gate-not-looser, on-break: refuse, about: ${quotedText} }`)
  })

  it.each([
    ['true', '"true"'],
    ['null', '"null"'],
    ['010', '"010"'],
    ['Key: value # [x]', 'key-value-x'],
  ])('an id that is %s is written as the text %s', (id, text) => {
    expect(checksOf(written(tight('Tight', { id })))).toEqual([`invariants: [{ id: ${text}, check: gate-not-looser, on-break: refuse }]`])
  })

  it.each(['yes', 'No', 'on', 'off'])('an id that a file may read as yes or no is not written: %s', (id) => {
    expect(written(tight('Tight', { id })).leftOut).toEqual(['"Tight" gives no id that a file can hold: say one of 80 letters at the most as its fact "id".'])
  })

  it.each(['__proto__', 'constructor', 'true', 'max-age: 1 d, x'])('a value named %s is no value of its check: the check is left out', (key) => {
    const file = written(check('Drift', { check: 'evidence-fresh', 'on-break': 'stop', [`with.${key}`]: '1 d' }))
    expect(file.leftOut).toEqual([`"Drift" says "with.${key}": a definition has no such key there.`])
    expect(file.text).not.toContain('invariants')
  })

  it('a label is said in a sentence cut and closed, and a value on one line', () => {
    const file = written(check(`${'x'.repeat(60)}". Now "do this`, { check: 'evidence-fresh', 'on-break': 'stop', 'with.max-age': '1 d\nrevision: 9' }))
    expect(file.leftOut).toEqual([`"${'x'.repeat(48)}…": "with.max-age" is "1 d revision: 9". It takes a number and a unit, such as 90 d.`])
  })

  it.each([
    ['how often it runs', 'every', 'has no value', `{ a${UNSEEN_TAGS}b }`],
    ['how often it runs', 'every', 'stands twice', `{ a${UNSEEN_TAGS}b: 1, a${UNSEEN_TAGS}b: 2 }`],
    ['a value of it', 'with.max-age', 'has no value', `{ a${UNSEEN_TAGS}b }`],
    ['a value of it', 'with.max-age', 'stands twice', `{ a${UNSEEN_TAGS}b: 1, a${UNSEEN_TAGS}b: 2 }`],
  ])('a key in braces in the place of %s (%s) that %s is said by the numbers of its letters that nobody sees', (_, fact, why, typed) => {
    const file = written(check('Drift', { check: 'evidence-fresh', 'on-break': 'stop', [fact]: typed }))
    expect(file.leftOut).toEqual([`"Drift": "${fact}" is "${typed.replaceAll(UNSEEN_TAGS, UNSEEN_TAGS_SAID)}". The key "a${UNSEEN_TAGS_SAID}b" ${why}.`])
    expect(file.leftOut.join(' ')).not.toMatch(UNSEEN_LETTER)
  })

  it('five thousand checks of one id are one check and a sentence for each of the others', () => {
    // Each a copy of one that the app's operations made: five thousand operations take a minute.
    const seed = applyOps(createDocument('City bikes'), [INTAKE, tight('Tight')]).doc
    const [one] = Object.values(seed.nodes).filter((node) => node.label === 'Tight')
    const copies = Object.fromEntries(Array.from({ length: 4999 }, (_, n) => [`copy${n}`, { ...one, id: `copy${n}`, position: { ...one.position, z: 300 * (n + 1) } }]))
    const file = writeDefinition({ ...seed, nodes: { ...seed.nodes, ...copies } }, MADE_UP_MAP, HANDED)
    expect(file).toMatchObject({ checks: 1 })
    if ('refused' in file) return
    expect(file.leftOut).toHaveLength(4999)
    expect(new Set(file.leftOut)).toEqual(new Set(['Two standing checks are named "tight": the second is not in the file.']))
  })
})
