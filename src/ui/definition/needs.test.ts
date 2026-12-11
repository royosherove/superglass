import { beforeAll, describe, expect, it } from 'vitest'
import { CARD_SHAPE, loadMap, sharedNeeds } from '../../definition/map'
import type { DefinitionMap } from '../../definition/map'
import { createNode } from '../../model/defaults'
import type { NodeItem } from '../../model/types'
import { MIXED } from '../inspector/mixed'
import { allSlots, countPasted, needsHasRow, needsShown } from './needs'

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
    expect(shown.rows).toEqual([{ key: 'egress-cost', name: 'Egress cost', stated: 'such as 0.1 USD per GB, or none', said: 'none' }])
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

  it('a flag is picked of two, a word of the list that the map closes at that place, a count is a number; every other kind is typed as text, and so is a need that the map does not know for the slot', () => {
    const said = gate('g', { 'needs.audit-trail': 'true', 'needs.quorum': '2', 'needs.max-wait': '8 h', 'needs.approver': 'x', 'needs.exception-rule': '[]', 'needs.never-heard-of': 'x' })
    expect(['audit-trail', 'quorum', 'max-wait', 'approver', 'exception-rule', 'never-heard-of'].map((key) => control(said, key))).toEqual([{ kind: 'flag' }, { kind: 'count', instead: [] }, undefined, undefined, undefined, undefined])
    expect(control(store('a', { 'needs.copy-isolation': 'offline' }), 'copy-isolation')).toEqual({ kind: 'word', words: ['same-account', 'cross-account', 'cross-region', 'other-provider', 'offline'] })
    expect(control(store('a', { 'needs.api-compat': '[s3]' }), 'api-compat')).toBeUndefined()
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
  it('are every need and how many, where every shape is a slot; what the slot is and every other fact are not; none where a shape is no slot', () => {
    const slots = [store('a', { 'needs.egress-cost': 'none', arity: 'set' })]
    expect(['needs.egress-cost', 'needs.never-heard-of', 'arity'].map((fact) => needsHasRow(slots, fact))).toEqual([true, true, true])
    expect(['is', 'kind', 'team', 'needs', 'needs.', 'rule'].map((fact) => needsHasRow(slots, fact))).toEqual([false, false, false, false, false, false])
    expect(['needs.egress-cost', 'arity'].map((fact) => needsHasRow([shape('plain', { 'needs.egress-cost': 'none', arity: 'set' })], fact))).toEqual([false, false])
    expect(needsHasRow([...slots, shape('plain')], 'arity')).toBe(false)
  })
})
