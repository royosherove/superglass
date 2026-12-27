import { beforeAll, describe, expect, it } from 'vitest'
import { CARD_SHAPE, NEED_TYPE, loadMap, sharedNeeds } from '../../definition/map'
import type { DefinitionMap } from '../../definition/map'
import { createNode } from '../../model/defaults'
import type { NodeItem } from '../../model/types'
import { MIXED } from '../inspector/mixed'
import { asData } from '../../definition/kinds'
import { allSlots, countPasted, needsHasRow, needsShown } from './needs'
import { TIME_WORDS, unitWord } from './words'

/*
 * What the part "What it needs" shows for the selected slots (./needs.ts): the rule alone, on the map as it
 * ships. The fields are ./NeedsPart.test.tsx's.
 */

let map: DefinitionMap
beforeAll(async () => {
  map = await loadMap()
})

/** A plain shape that says these facts. */
function shape(id: string, facts?: Record<string, string>): NodeItem {
  return { ...createNode({ id, layerId: 'ground', label: id }), factory: facts ? { facts } : undefined }
}
const gate = (id: string, facts: Record<string, string> = {}): NodeItem => shape(id, { is: 'gate-merge', ...facts })
const store = (id: string, facts: Record<string, string> = {}): NodeItem => shape(id, { is: 'durable-store', ...facts })
const keys = (needs: ReadonlyArray<{ key: string }> | undefined): string[] => (needs ?? []).map((need) => need.key)

describe('the part is there for slots alone', () => {
  it('for one slot and for several; not for a shape that says nothing, not for the card, not for a slot beside a shape that is none, not for no shape', () => {
    const card: NodeItem = { ...shape('card'), concept: CARD_SHAPE }
    const ofThePack: NodeItem = { ...shape('packed'), concept: 'abstract-gate-merge' }
    expect([allSlots([store('a')]), allSlots([store('a'), gate('b')]), allSlots([ofThePack])]).toEqual([true, true, true])
    expect([allSlots([shape('plain')]), allSlots([card]), allSlots([store('a'), shape('plain')]), allSlots([])]).toEqual([false, false, false, false])
  })
})

describe('the rows of a slot’s needs', () => {
  it('a slot that says no need has no row; its list is what its kind can be asked for, then, as more needs, what it is made of and what any slot can be asked for, from A to Z by name', () => {
    const shown = needsShown([store('a')], map)
    expect(shown.rows).toEqual([])
    expect(shown.decides).toBeUndefined()
    const own = ['durability', 'retention', 'recovery-point', 'copy-isolation', 'egress-cost', 'api-compat', 'data-residency']
    expect(keys(shown.list?.own)).toEqual(own)
    const more = shown.list?.more ?? []
    // Of what a durable store is made of, and the shared needs that neither it nor they list: each once.
    expect(keys(more)).toEqual(expect.arrayContaining(['unit-cost', 'immutability', 'key-custody', 'licence', 'audit-trail']))
    expect(new Set(keys(more)).size).toBe(more.length)
    expect(keys(more).filter((key) => own.includes(key))).toEqual([])
    expect(keys(sharedNeeds(map)).filter((key) => !own.includes(key) && !keys(more).includes(key))).toEqual([])
    const names = more.map((need) => need.name.toLowerCase())
    expect(names).toEqual([...names].sort())
    expect(more.slice(0, 3).map((need) => need.name)).toEqual(['Agent access', 'Audit trail', 'Authority to fix'])
  })

  it('a need that the slot says is a row under the map’s name for that kind of slot, with how a value is stated, and leaves the list', () => {
    const shown = needsShown([store('a', { 'needs.egress-cost': 'none', team: 'Platform' })], map)
    expect(shown.rows).toMatchObject([{ key: 'egress-cost', name: 'Egress cost', stated: 'such as 0.1 USD per GB, or none', said: 'none' }])
    expect(shown.rows).toHaveLength(1)
    expect(keys(shown.list?.own)).not.toContain('egress-cost')
  })

  it('a shared need stands under its shared name, and leaves the list of more needs', () => {
    const shown = needsShown([store('a', { 'needs.licence': 'permissive' })], map)
    expect(shown.rows).toEqual([{ key: 'licence', name: 'Licence', stated: 'permissive, copyleft, source-available or proprietary', said: 'permissive', control: { kind: 'word', words: ['permissive', 'copyleft', 'source-available', 'proprietary'] } }])
    expect(keys(shown.list?.more)).not.toContain('licence')
  })

  it('a need of what the slot is made of stands under its name there, with its control, and leaves the list of more needs', () => {
    const shown = needsShown([store('a', { 'needs.immutability': 'x' })], map)
    expect(shown.rows.map((row) => [row.key, row.name, row.control?.kind])).toEqual([['immutability', 'Immutability', 'word']])
    expect(keys(shown.list?.more)).not.toContain('immutability')
  })

  it('a need that the map does not know for the slot shows its key as written, with no grey text', () => {
    expect(needsShown([store('a', { 'needs.egres-cost': 'none' })], map).rows).toEqual([{ key: 'egres-cost', name: 'egres-cost', stated: undefined, said: 'none' }])
  })

  it('the rows stand in the order the needs were said; a need that is being added stands last and leaves the list', () => {
    const shown = needsShown([store('a', { 'needs.retention': '30 days', 'needs.durability': '11' })], map, 'egress-cost')
    expect(shown.rows.map((row) => [row.key, row.said])).toEqual([['retention', '30 days'], ['durability', '11'], ['egress-cost', '']])
    expect(keys(shown.list?.own)).toEqual(['recovery-point', 'copy-isolation', 'api-compat', 'data-residency'])
  })
})

describe('how a need is entered', () => {
  const control = (slot: NodeItem, key: string) => needsShown([slot], map).rows.find((row) => row.key === key)?.control

  it('a flag is picked of two, a word of the list that the map closes at that place, a count is a number, an amount is a number with its unit, a list whose words the map closes is said word by word; every other kind is typed as text, and so is a need that the map does not know for the slot', () => {
    const said = gate('g', { 'needs.audit-trail': 'true', 'needs.quorum': '2', 'needs.max-wait': '8 h', 'needs.approver': 'x', 'needs.exception-rule': '[]', 'needs.never-heard-of': 'x' })
    expect(['audit-trail', 'quorum', 'max-wait', 'approver', 'exception-rule', 'never-heard-of'].map((key) => control(said, key))).toEqual([{ kind: 'flag' }, { kind: 'count', instead: [] }, expect.objectContaining({ kind: 'amount' }), undefined, undefined, undefined])
    expect(control(store('a', { 'needs.copy-isolation': 'offline' }), 'copy-isolation')).toEqual({ kind: 'word', words: ['same-account', 'cross-account', 'cross-region', 'other-provider', 'offline'] })
    expect(control(store('a', { 'needs.api-compat': '[s3]' }), 'api-compat')).toMatchObject({ kind: 'list', items: ['s3'], unsaid: ['posix'] })
    // A word for which the map closes no list is typed.
    expect(control(shape('w', { is: 'work-tracking', 'needs.exit-path': 'json' }), 'exit-path')).toBeUndefined()
  })

  it('a count comes with the words that may stand in its place; what is said and is neither a bare whole number of fifteen digits at the most nor such a word is typed as text', () => {
    const build = (said: string) => control(shape('b', { is: 'ci-build', 'needs.concurrency': said }), 'concurrency')
    expect(['4', '010', 'unlimited', '999999999999999'].map(build)).toEqual(Array.from({ length: 4 }, () => ({ kind: 'count', instead: ['unlimited'] })))
    expect(['10,000', 'about 5', '2.5', '-1', '1000000000000000', '{ fast: 4 }'].map(build)).toEqual([undefined, undefined, undefined, undefined, undefined, undefined])
    // Where several slots differ, and where none says it yet, it is a count.
    expect(needsShown([shape('b', { is: 'ci-build', 'needs.concurrency': 'about 5' }), shape('c', { is: 'ci-build', 'needs.concurrency': '4' })], map).rows[0].control).toEqual({ kind: 'count', instead: ['unlimited'] })
    expect(needsShown([shape('b', { is: 'ci-build' })], map, 'concurrency').rows[0].control).toEqual({ kind: 'count', instead: ['unlimited'] })
  })

  it('a pasted count is its digits: alone, or in groups of three with a comma, a blank or a thin blank between them; any other text, and more than fifteen digits, is none', () => {
    expect(['42', ' 42\n', '10,000', '1 000 000', '1\u00a0000', '12\u2009500', '1\u202f000,000'].map(countPasted)).toEqual(['42', '42', '10000', '1000000', '1000', '12500', '1000000'])
    expect(['10.5', '1,5', 'ten', '1,0000', '1,00', ',000', '10,000 runs', '', '1234567890123456', '1,234,567,890,123,456'].map(countPasted)).toEqual(Array.from({ length: 10 }, () => undefined))
  })
})

describe('an amount is a number with its unit', () => {
  /** How the amount of a slot's need is entered; `adding`: the need was just picked and nothing is said yet. */
  const amount = (slots: NodeItem | NodeItem[], key: string, adding = false) => {
    const control = needsShown([slots].flat(), map, adding ? key : undefined).rows.find((row) => row.key === key)?.control
    if (control?.kind !== 'amount') throw new Error(`${key} is entered as ${JSON.stringify(control)}`)
    return control
  }
  const control = (slot: NodeItem, key: string) => needsShown([slot], map).rows.find((row) => row.key === key)?.control
  const waits = (said: string) => gate('g', { 'needs.max-wait': said })
  const TIME = ['ms', 's', 'min', 'h', 'd', 'w', 'month', 'y']

  it('a need that was just picked shows no number, the units that it takes, the words that may stand in the number’s place and, as its unit, the unit of the map’s example', () => {
    expect(amount(gate('g'), 'max-wait', true)).toMatchObject({ units: TIME, instead: [], number: '', word: '', unit: undefined, usual: 'h' })
    expect(amount(store('a'), 'egress-cost', true)).toMatchObject({ units: ['USD per GB'], instead: ['none'], usual: 'USD per GB' })
    expect(amount(store('a'), 'durability', true)).toMatchObject({ units: ['nines'], instead: [], usual: 'nines' })
    expect(amount(store('a'), 'recovery-point', true)).toMatchObject({ units: TIME, instead: ['none'], usual: 's' })
    expect(amount(shape('m', { is: 'media-processing' }), 'max-input-size', true)).toMatchObject({ units: ['MB', 'GB', 'TB', ...TIME], usual: 'MB' })
  })

  it('what a slot says shows as its number and its unit, however it is spelled; a word in the number’s place shows as the word, with no number and no unit', () => {
    const shown = (said: string) => {
      const { number, unit, word } = amount(waits(said), 'max-wait')
      return [number, unit, word]
    }
    expect(['8 h', '8h', '8 hours', '08.50 hrs', '45 min'].map(shown)).toEqual([['8', 'h', ''], ['8', 'h', ''], ['8', 'h', ''], ['8.5', 'h', ''], ['45', 'min', '']])
    expect(amount(store('a', { 'needs.egress-cost': 'None' }), 'egress-cost')).toMatchObject({ number: '', unit: undefined, word: 'none' })
  })

  it('what is said and is no amount of the need is typed as text, so that it shows as written', () => {
    const written = ['half an hour', '1,000 h', '30 GB', '8', '-1 h', '1e309 h', '1234567890123456 h', '0.0000001 h', '٣٠ h', '8 h\u200b', '{ fast: 8 h }', 'x'.repeat(200)]
    expect(written.map((said) => control(waits(said), 'max-wait'))).toEqual(written.map(() => undefined))
  })

  it('an amount that may also be yes or no, or a bare count, and one that is said for each form, stay typed as text, said or not: for every such need of the map', () => {
    const others = Object.entries(map.is).flatMap(([is, entry]) => (entry.needs ?? []).filter((need) => need.type === NEED_TYPE.amount && (need.beside !== undefined || need.each !== undefined)).map((need) => [is, need] as const))
    expect(others.length).toBeGreaterThan(10)
    for (const [is, need] of others) {
      expect([control(shape('s', { is, [`needs.${need.key}`]: need.example ?? '' }), need.key), needsShown([shape('s', { is })], map, need.key).rows[0].control], `${is} ${need.key}`).toEqual([undefined, undefined])
    }
  })

  it('what is typed whole is kept as a file writes it, and a number alone with the unit beside it', () => {
    const { typed } = amount(gate('g'), 'max-wait', true)
    expect([typed('30', 'h'), typed('45 min', 'h'), typed('0.5 h', 'min'), typed('8 hours', 's'), typed(' 030 ', 'min'), typed('2.50', 'd'), typed('8h', 'd')]).toEqual(['30 h', '45 min', '0.5 h', '8 h', '30 min', '2.5 d', '8 h'])
    const store1 = amount(store('a'), 'egress-cost', true)
    expect([store1.typed('0.1', 'USD per GB'), store1.typed('0.1 USD / GB', 'USD per GB'), store1.typed('none', 'USD per GB'), store1.typed('None', 'USD per GB')]).toEqual(['0.1 USD per GB', '0.1 USD per GB', 'none', 'none'])
    expect(amount(store('a'), 'durability', true).typed('11', 'nines')).toBe('11 nines')
  })

  it('what is no amount of the need is not taken: a comma, words, a unit that the need does not take, a number that no file writes, nothing', () => {
    const { typed } = amount(gate('g'), 'max-wait', true)
    const refused = ['1,000', '1,000 h', 'half an hour', '30 GB', '30 minn', 'none', '-1', '1e3', '0.0000001', '1234567890123456', '٣٠', '', '   ']
    expect(refused.map((text) => typed(text, 'h'))).toEqual(refused.map(() => undefined))
  })

  it('a unit that is picked keeps the number that a slot says, to the letter; a slot that says a word or nothing says nothing new', () => {
    const { repicked } = amount(store('a'), 'recovery-point', true)
    expect([repicked('45 s', 'min'), repicked('8 hours', 'd'), repicked('0.5 h', 'ms'), repicked('none', 'min'), repicked('', 'min')]).toEqual(['45 min', '8 d', '0.5 ms', undefined, undefined])
  })

  it('each of the eight words of time, after a number, is taken as its unit: the word that a person reads is a word that they may type; every other unit reads as a file writes it', () => {
    const { typed } = amount(gate('g'), 'max-wait', true)
    expect(Object.keys(TIME_WORDS)).toEqual(map.form.units.time)
    expect(Object.values(TIME_WORDS).map((word) => typed(`3 ${word}`, 's'))).toEqual(map.form.units.time.map((unit) => `3 ${unit}`))
    expect(['h', 'month', 'GB', 'percent', 'USD per GB', 'merges per hour'].map(unitWord)).toEqual(['hours', 'months', 'GB', 'percent', 'USD per GB', 'merges per hour'])
  })

  it('several slots: the number where they say one amount, the unit where they say one unit; where one of them says what is no amount the row is typed as text', () => {
    const both = (first: string, second: string) => amount([waits(first), gate('h', { 'needs.max-wait': second })], 'max-wait')
    expect(both('8 h', '8 hours')).toMatchObject({ number: '8', unit: 'h' })
    expect(both('8 h', '30 h')).toMatchObject({ number: '', unit: 'h' })
    expect(both('8 h', '8 min')).toMatchObject({ number: '', unit: undefined, usual: 'h' })
    expect(both('8 h', '')).toMatchObject({ number: '', unit: undefined })
    expect(needsShown([waits('8 h'), gate('h', { 'needs.max-wait': 'soon' })], map).rows[0].control).toBeUndefined()
  })
})

describe('a gate', () => {
  it('who decides is its first row, apart from the others: the need `mode` under the map’s name; `mode` is no row and not in the list', () => {
    const shown = needsShown([gate('g', { 'needs.mode': 'automated' })], map)
    expect(shown.decides).toEqual({ key: 'mode', name: 'Who decides', stated: 'human-approves, human-on-exception or automated', said: 'automated' })
    expect(shown.rows).toEqual([])
    expect(keys(shown.list?.own)).toEqual(['exception-rule', 'approver', 'quorum', 'max-wait', 'audit-trail'])
    expect(needsShown([gate('g')], map).decides?.said).toBe('')
  })

  it('with a person on exception the next row is when a person is asked, said or not, and it leaves the list; with another answer it is a row only once it is said', () => {
    const asked = needsShown([gate('g', { 'needs.approver': 'a code owner', 'needs.mode': 'human-on-exception' })], map)
    expect(asked.rows.map((row) => [row.key, row.name, row.said])).toEqual([['exception-rule', 'When a person is asked', ''], ['approver', 'Approver', 'a code owner']])
    expect(keys(asked.list?.own)).toEqual(['quorum', 'max-wait', 'audit-trail'])
    const said = needsShown([gate('g', { 'needs.mode': 'human-approves', 'needs.approver': 'x', 'needs.exception-rule': 'tier 1' })], map)
    expect(said.rows.map((row) => row.key)).toEqual(['approver', 'exception-rule'])
  })

  it('the pack’s own shape of a gate that says nothing is a gate by its shape', () => {
    const packed: NodeItem = { ...shape('packed'), concept: 'abstract-gate-merge' }
    const shown = needsShown([packed], map)
    expect(shown.decides?.name).toBe('Who decides')
    expect(keys(shown.list?.own)).toEqual(['exception-rule', 'approver', 'quorum', 'max-wait', 'audit-trail'])
    expect(shown.howMany).toBe('one')
  })

  it('a shape that is no gate has no such row: there `mode` is a need like any other', () => {
    const shown = needsShown([store('a', { 'needs.mode': 'automated' })], map)
    expect(shown.decides).toBeUndefined()
    expect(shown.rows).toEqual([{ key: 'mode', name: 'mode', stated: undefined, said: 'automated' }])
  })
})

describe('how many', () => {
  it('the map’s usual answer for that kind of slot shows where the slot says none; what the slot says shows in its place, a word of its own too', () => {
    expect(needsShown([store('a')], map).howMany).toBe('one')
    const [severalFill] = Object.entries(map.is).find(([, entry]) => entry.arity === 'set')!
    expect(needsShown([shape('s', { is: severalFill })], map).howMany).toBe('set')
    expect(needsShown([store('a', { arity: 'set' })], map).howMany).toBe('set')
    expect(needsShown([store('a', { arity: 'per-scope' })], map).howMany).toBe('per-scope')
  })

  it('a slot that the map does not know has no usual answer', () => {
    expect(needsShown([shape('x', { is: 'our-own-thing' })], map).howMany).toBe('')
  })
})

describe('several slots', () => {
  it('read Mixed where their answers differ, and one answer where they agree, by a pick or by the map’s usual answer', () => {
    const shown = needsShown([store('a', { 'needs.egress-cost': 'none', arity: 'set' }), store('b', { 'needs.egress-cost': '0.01 USD per GB' })], map)
    expect(shown.rows.map((row) => row.said)).toEqual([MIXED])
    expect(shown.howMany).toBe(MIXED)
    expect(needsShown([store('a', { arity: 'one' }), store('b')], map).howMany).toBe('one')
    expect(needsShown([gate('g', { 'needs.mode': 'automated' }), gate('h', { 'needs.mode': 'human-approves' })], map).decides?.said).toBe(MIXED)
  })

  it('have who decides where every one is a gate, and a list of what every one of them can be asked for', () => {
    const shown = needsShown([gate('g'), shape('d', { is: 'gate-deploy' })], map)
    expect(shown.decides?.name).toBe('Who decides')
    expect(keys(shown.list?.own)).toEqual(['exception-rule', 'approver', 'max-wait', 'audit-trail'])
    const mixed = needsShown([gate('g'), store('a')], map)
    expect(mixed.decides).toBeUndefined()
    expect(keys(mixed.list?.own)).toEqual([])
    const more = keys(mixed.list?.more)
    expect(more).toEqual(expect.arrayContaining(keys(sharedNeeds(map))))
    // What only one of the two can be asked for is not in it; what both can, one as its own and one through what it is made of, is.
    expect(more.filter((key) => ['mode', 'quorum', 'durability'].includes(key))).toEqual([])
    expect(more).toContain('retention')
  })

  it('a gate and a slot that is no gate together have no row for who decides, said or not, and their list does not offer it', () => {
    const said: Array<Record<string, string>> = [{}, { 'needs.mode': 'automated' }]
    for (const says of said) {
      const shown = needsShown([gate('g', says), store('a')], map)
      expect(shown.decides).toBeUndefined()
      expect(keys(shown.rows)).toEqual([])
      expect([...keys(shown.list?.own), ...keys(shown.list?.more)]).not.toContain('mode')
    }
  })

  it('name a need that one of them says by the kind of the first that lists it', () => {
    const shown = needsShown([store('a'), gate('g', { 'needs.mode': 'automated', 'needs.durability': '11' })], map)
    expect(shown.rows.map((row) => [row.key, row.name, row.said])).toEqual([['durability', 'Durability', MIXED]])
  })
})

describe('the needs that name providers', () => {
  it('are in no list: for each kind of slot that the map names, neither its own needs nor its more needs hold a need that the map sets apart in its provider list', () => {
    const apart = new Set(keys(map.providerList))
    expect(apart.size).toBeGreaterThan(0)
    for (const is of Object.keys(map.is)) {
      const { list } = needsShown([shape('s', { is })], map)
      expect([...keys(list?.own), ...keys(list?.more)].filter((key) => apart.has(key)), is).toEqual([])
    }
  })

  it('one that a slot says still has its row, under its key', () => {
    const [apart] = keys(map.providerList)
    expect(needsShown([store('a', { [`needs.${apart}`]: 'x' })], map).rows.map((row) => [row.key, row.name, row.said])).toEqual([[apart, apart, 'x']])
  })
})

describe('until the map has come', () => {
  it('the needs stand under their keys, with no list and no row of who decides; how many is what the slot says', () => {
    const shown = needsShown([gate('g', { 'needs.mode': 'automated', 'needs.approver': 'a code owner', arity: 'ladder' })], undefined)
    expect(shown).toEqual({
      decides: undefined,
      rows: [
        { key: 'mode', name: 'mode', stated: undefined, said: 'automated' },
        { key: 'approver', name: 'approver', stated: undefined, said: 'a code owner' },
      ],
      list: undefined,
      howMany: 'ladder',
    })
    expect(needsShown([gate('g')], undefined).howMany).toBe('')
  })
})

describe('the facts that the part has a row for', () => {
  it('are every need, how many, for each of which and, for one slot, its name in the file, where every shape is a slot; what the slot is and every other fact are not; none where a shape is no slot', () => {
    const slots = [store('a', { 'needs.egress-cost': 'none', arity: 'set' })]
    expect(['needs.egress-cost', 'needs.never-heard-of', 'arity'].map((fact) => needsHasRow(slots, fact))).toEqual([true, true, true])
    expect(['is', 'kind', 'team', 'needs', 'needs.', 'rule'].map((fact) => needsHasRow(slots, fact))).toEqual([false, false, false, false, false, false])
    expect(['needs.egress-cost', 'arity'].map((fact) => needsHasRow([shape('plain', { 'needs.egress-cost': 'none', arity: 'set' })], fact))).toEqual([false, false])
    expect(needsHasRow([...slots, shape('plain')], 'arity')).toBe(false)
    expect([needsHasRow(slots, 'per'), needsHasRow(slots, 'key'), needsHasRow([...slots, store('b')], 'per'), needsHasRow([...slots, store('b')], 'key')]).toEqual([true, true, true, false])
    expect(['per', 'key', 'is'].map((fact) => needsHasRow([shape('plain', { per: 'tenant', key: 'k', is: '' })], fact))).toEqual([false, false, false])
  })
})

describe('a list is said word by word', () => {
  const PLATFORMS = ['linux-x64', 'linux-arm64', 'macos', 'windows', 'gpu']
  /** A build service that says these platforms; with nothing, none. */
  const runner = (id: string, platforms?: string): NodeItem => shape(id, { is: 'ci-build', ...(platforms === undefined ? {} : { 'needs.platforms': platforms }) })
  const controlOf = (slots: NodeItem | NodeItem[], key: string, adding = false) => needsShown([slots].flat(), map, adding ? key : undefined).rows.find((row) => row.key === key)?.control
  /** How the list of a need is entered; `adding`: the need was just picked and nothing is said yet. */
  const list = (slots: NodeItem | NodeItem[], key: string, adding = false) => {
    const control = controlOf(slots, key, adding)
    if (control?.kind !== 'list') throw new Error(`${key} is entered as ${JSON.stringify(control)}`)
    return control
  }
  const platforms = (...said: string[]) => list(said.map((each, at) => runner(`r${at}`, each)), 'platforms')
  /** Every need of kind list that the map ships, with the kind of slot that lists it; a need of any slot, with a kind that the map does not know. */
  const everyList = () =>
    [...Object.entries(map.is).flatMap(([is, entry]) => (entry.needs ?? []).map((need) => [is, need] as const)), ...sharedNeeds(map).map((need) => ['a-kind-of-our-own', need] as const)].filter(([, need]) => need.type === NEED_TYPE.list)

  it('a list just picked has no word, and Add lists every word that the map closes for it, in the map’s order', () => {
    expect(list(runner('r'), 'platforms', true)).toMatchObject({ kind: 'list', items: [], differ: false, unsaid: PLATFORMS })
    expect(list(store('a'), 'api-compat', true)).toMatchObject({ items: [], unsaid: ['s3', 'posix'] })
  })

  it('the words that a slot says are its items in the order said; Add lists the others in the map’s order, and nothing once every word is said', () => {
    expect(platforms('[windows, linux-x64]')).toMatchObject({ items: ['windows', 'linux-x64'], differ: false, unsaid: ['linux-arm64', 'macos', 'gpu'] })
    expect(platforms('[gpu, windows, macos, linux-arm64, linux-x64]')).toMatchObject({ items: ['gpu', 'windows', 'macos', 'linux-arm64', 'linux-x64'], unsaid: [] })
  })

  it('what a slot says already shows as its items however it is spelled: without brackets, with blanks, one word alone, in other capitals; a word said twice is two items', () => {
    const items = (said: string) => platforms(said).items
    expect(['macos, gpu', '[ macos ,gpu ]', 'macos,gpu', '[MacOS, GPU]', '["macos", "gpu"]', '[macos,\ngpu]'].map(items)).toEqual(Array.from({ length: 6 }, () => ['macos', 'gpu']))
    expect(['macos', ' macos ', '[macos]', 'MacOS', '"macos"'].map(items)).toEqual(Array.from({ length: 5 }, () => ['macos']))
    expect(platforms('[gpu, macos, gpu]')).toMatchObject({ items: ['gpu', 'macos', 'gpu'], unsaid: ['linux-x64', 'linux-arm64', 'windows'] })
  })

  it('what is no list of the need is typed as text, so that it shows as written: a word that the list does not have, a mapping, a list inside a list, empty brackets; also where one of several slots says it', () => {
    const written = ['[macos, solaris]', 'solaris', '{ macos: true }', '[[macos], gpu]', '[]', '[macos, { gpu: 2 }]', '[macos', 'macos gpu']
    expect(written.map((said) => controlOf(runner('r', said), 'platforms'))).toEqual(written.map(() => undefined))
    expect(controlOf([runner('r', '[macos]'), runner('q', 'solaris')], 'platforms')).toBeUndefined()
  })

  it('what a stranger’s file may have laid in the fact shows as written, and throws nothing: the names of an object’s own parts as words, two hundred commas, a word of 199 letters, a line break inside a word', () => {
    const laid = ['__proto__', '[__proto__, constructor]', 'constructor', '[toString]', ','.repeat(200), 'x'.repeat(199), `[${'x'.repeat(197)}]`, 'mac\nos', '[gpu,,macos]']
    expect(laid.map((said) => controlOf(runner('r', said), 'platforms'))).toEqual(laid.map(() => undefined))
  })

  /** A compute service that says these regions; with nothing, none. Region is a list for which the map closes no words. */
  const compute = (id: string, regions?: string): NodeItem => shape(id, { is: 'compute', ...(regions === undefined ? {} : { 'needs.region': regions }) })
  const regions = (...said: string[]) => list(said.map((each, at) => compute(`c${at}`, each)), 'region')

  it('a list for which the map closes no words is a list too, with no word to pick: its words are typed', () => {
    expect(list(compute('c'), 'region', true)).toMatchObject({ kind: 'list', open: true, items: [], differ: false, unsaid: [] })
    expect(regions('[north-yard, south-yard]')).toMatchObject({ open: true, items: ['north-yard', 'south-yard'], unsaid: [] })
    expect(regions('north-yard, the old quay', '[north-yard, "the old quay"]')).toMatchObject({ items: ['north-yard', 'the old quay'], differ: false })
    expect(platforms('[macos]').open).toBe(false)
  })

  it('what is typed is read as a definition file reads a list: one word, several between commas or in brackets, none where nothing is typed', () => {
    const { typed } = regions('[north-yard]')
    expect(['south-yard', ' south-yard ', 'south-yard, west-pier', '[south-yard,west-pier]', '["the old quay", west-pier]', '', '   '].map(typed)).toEqual(
      [['south-yard'], ['south-yard'], ['south-yard', 'west-pier'], ['south-yard', 'west-pier'], ['the old quay', 'west-pier'], [], []].map((words) => ({ words })),
    )
  })

  it('a typed word that a definition file cannot say is refused in the reader’s own sentence: a word that reads as a flag, a wish, a comparison, what is no list', () => {
    const region = sharedNeeds(map).find((need) => need.key === 'region')!
    const { typed } = regions('[north-yard]')
    const refused = ['yes', 'south-yard, on', 'preferred', 'more than two', '>= 2', '{ north: yard }', '[[north-yard]]', '[]']
    expect(refused.map(typed)).toEqual(refused.map((text) => asData(text, region, map.form.units)))
    expect(refused.map((text) => 'refused' in typed(text))).toEqual(refused.map(() => true))
    expect(typed('yes')).toEqual({ refused: 'It cannot be on, off, yes or no: some programs read those words as true or false.' })
  })

  it('what a stranger’s file may have laid in an open list shows as its words or as written, and throws nothing', () => {
    const long = 'k'.repeat(199)
    expect([regions('[__proto__, constructor]').items, regions('__proto__').items, regions(long).items, regions('north\nyard').items]).toEqual([['__proto__', 'constructor'], ['__proto__'], [long], ['north yard']])
    const written = [','.repeat(200), '[]', '{ __proto__: x }', 'yes', '[north-yard, [south-yard]]']
    expect(written.map((said) => controlOf(compute('c', said), 'region'))).toEqual(written.map(() => undefined))
    // The writer puts a word that begins with no letter in quotes.
    expect(regions('[__proto__]').more('[__proto__]', ['constructor', '__proto__'])).toBe('["__proto__", constructor]')
  })

  it('the list that may be said for each form is typed as text, said or not', () => {
    const verify = (said?: string) => shape('v', { is: 'station-verify', ...(said === undefined ? {} : { 'needs.enforcement-mode': said }) })
    expect([controlOf(verify('[deny]'), 'enforcement-mode'), controlOf(verify('{ unit-tests: [deny] }'), 'enforcement-mode'), controlOf(verify(), 'enforcement-mode', true)]).toEqual([undefined, undefined, undefined])
  })

  it('a word more is said last, as a file writes a list; a slot that says the word already keeps what it says', () => {
    const { more } = platforms('[macos]')
    expect([more('', ['gpu']), more('macos', ['gpu']), more('[ macos ,windows ]', ['gpu']), more('MacOS', ['gpu'])]).toEqual(['[gpu]', '[macos, gpu]', '[macos, windows, gpu]', '[macos, gpu]'])
    expect([more('[gpu]', ['gpu']), more('gpu, macos', ['gpu']), more('solaris', ['gpu']), more('[gpu]', [])]).toEqual([undefined, undefined, undefined, undefined])
  })

  it('several words more are said in their order, each once, and only those that the slot lacks', () => {
    const { more } = platforms('[macos]')
    expect([more('[macos]', ['gpu', 'macos', 'windows', 'gpu']), more('', ['gpu', 'gpu']), more('[gpu, macos]', ['macos', 'gpu'])]).toEqual(['[macos, gpu, windows]', '[gpu]', undefined])
  })

  it('a word fewer goes by its place, never by its word, and the others keep their order; without its last word a slot says nothing', () => {
    const { fewer } = platforms('[macos]')
    expect([fewer('[gpu, macos, gpu]', 0), fewer('[gpu, macos, gpu]', 2), fewer('gpu, macos, windows', 1)]).toEqual(['[macos, gpu]', '[gpu, macos]', '[gpu, windows]'])
    expect([fewer('[macos]', 0), fewer('macos', 0)]).toEqual(['', ''])
    expect([fewer('[macos]', 1), fewer('', 0), fewer('solaris', 0)]).toEqual([undefined, undefined, undefined])
  })

  it('several slots: one list where they agree, however each spells it; where they differ no item, and Add lists every word that at least one of them does not say', () => {
    expect(platforms('[macos, gpu]', 'macos,gpu')).toMatchObject({ items: ['macos', 'gpu'], differ: false, unsaid: ['linux-x64', 'linux-arm64', 'windows'] })
    expect(platforms('[macos]', '[gpu, macos]')).toMatchObject({ items: [], differ: true, unsaid: ['linux-x64', 'linux-arm64', 'windows', 'gpu'] })
    expect(platforms('[macos, gpu]', '[gpu, macos]')).toMatchObject({ items: [], differ: true, unsaid: ['linux-x64', 'linux-arm64', 'windows'] })
    // A slot that says nothing yet differs from one that says a word.
    expect(list([runner('r'), runner('q', '[macos]')], 'platforms')).toMatchObject({ items: [], differ: true, unsaid: PLATFORMS })
  })

  it('the letters of the longest fact that words more would write, over the slots that lack one of them', () => {
    const { longest } = platforms('[macos]', '[gpu, macos]', '[windows]')
    expect([longest(['windows']), longest(['linux-arm64']), longest(['macos']), longest(['macos', 'linux-x64'])]).toEqual(['[gpu, macos, windows]'.length, '[gpu, macos, linux-arm64]'.length, '[windows, macos]'.length, '[windows, macos, linux-x64]'.length])
    expect([platforms('[macos]').longest(['macos']), platforms('[macos]').longest([])]).toEqual([0, 0])
  })

  it('every need of kind list that the map ships: where the map closes its words it is a list with nothing said, and its words added one by one are read back as the same items in the same order', () => {
    const lists = everyList()
    const closed = lists.filter(([, need]) => (need.words ?? []).length > 0)
    expect([lists.length, closed.length, lists.length - closed.length]).toEqual([280, 240, 40])
    let longest = { letters: 0, of: '' }
    for (const [is, need] of closed.filter(([, each]) => each.each === undefined)) {
      const words = need.words ?? []
      const slot = (said?: string) => shape('s', { is, ...(said === undefined ? {} : { [`needs.${need.key}`]: said }) })
      const picked = list(slot(), need.key, true)
      expect([picked.items, picked.unsaid], `${is} ${need.key}`).toEqual([[], words])
      const fact = words.reduce((said, word) => picked.more(said, [word]) ?? said, '')
      const read = asData(fact, need, map.form.units)
      expect('value' in read && read.value.kind === 'list' ? read.value.items : read, `${is} ${need.key}`).toEqual(words)
      expect(list(slot(fact), need.key), `${is} ${need.key}`).toMatchObject({ items: words, unsaid: [] })
      if (fact.length > longest.letters) longest = { letters: fact.length, of: `${need.key} of ${is}` }
    }
    expect(longest).toEqual({ letters: 93, of: 'merge-controls of source-control' })
  })

  it('every list that the map ships without closed words is a list whose words are typed, and what is typed into it is read back as the same words; the one list that may be said for each form is typed as text', () => {
    const open = everyList().filter(([, need]) => (need.words ?? []).length === 0)
    expect(open.length).toBe(40)
    for (const [is, need] of open) {
      const slot = (said?: string) => shape('s', { is, ...(said === undefined ? {} : { [`needs.${need.key}`]: said }) })
      const picked = list(slot(), need.key, true)
      expect([picked.open, picked.items, picked.unsaid], `${is} ${need.key}`).toEqual([true, [], []])
      const typed = picked.typed('north-yard, the old quay')
      const fact = 'words' in typed ? (picked.more('', typed.words) ?? '') : ''
      expect([fact, list(slot(fact), need.key).items], `${is} ${need.key}`).toEqual(['[north-yard, "the old quay"]', ['north-yard', 'the old quay']])
    }
    const each = everyList().filter(([, need]) => need.each !== undefined)
    expect(each.map(([is, need]) => [is, need.key, controlOf(shape('s', { is }), need.key, true)])).toEqual([['station-verify', 'enforcement-mode', undefined]])
  })
})

