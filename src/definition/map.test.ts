import { readFileSync } from 'node:fs'
import { beforeAll, describe, expect, it } from 'vitest'
import { SHIPPED_PACKS } from '../model/defaults'
import { fileOf, importsOf, sourcesOf } from '../testing/imports'
import { AMOUNT, CARD_SHAPE, NEED_TYPE, PACK_PREFIX, PART, allowedNeeds, entryOf, formsOf, isOfShape, loadMap, needsOf, sharedNeeds } from './map'
import type { DefinitionMap, MapEntry, Need, Part } from './map'
import { MADE_UP_MAP } from './testing'
import { ARITY, AXIS, BLOCK, GATE_NEED, MODE, OPEN } from './words'

const FILE = 'src/definition/map.json'
const READER = 'src/definition/map.ts'

/*
 * The map and the app's first download: the file comes when it is first asked for. Held from the text of the
 * imports: one file names it, once, inside the function that loads it.
 */
describe('the map’s file is in no first download', () => {
  it('of the source files of the app, the server, the command line and MCP, one imports it', () => {
    const sources = ['src', 'server', 'cli', 'mcp'].flatMap(sourcesOf)
    expect(sources.filter((file) => importsOf(file).some(({ from }) => fileOf(from, file) === FILE))).toEqual([READER])
  })

  it('that file names it once, by `import()`, inside `loadMap`', () => {
    const text = readFileSync(new URL('./map.ts', import.meta.url), 'utf8')
    const loads = /export function loadMap\(\)[^{]*\{([\s\S]*?)\n\}/.exec(text)?.[1] ?? ''
    expect(loads).toContain("import('./map.json')")
    expect(text.split('map.json')).toHaveLength(2)
  })
})

/** The ids of the entries that name a shape and do not say the name and the label of that shape of the pack. */
function unlikeTheirShape(is: Readonly<Record<string, MapEntry>>): string[] {
  const shapes = SHIPPED_PACKS.find((pack) => pack.id === 'abstract')?.shapes ?? []
  return Object.entries(is)
    .filter(([, entry]) => {
      if (entry.shape === undefined) return false
      const shape = shapes.find((each) => each.id === entry.shape)
      return shape?.name !== entry.name || shape?.label !== entry.label
    })
    .map(([id]) => id)
}

describe('the map as it ships', () => {
  let map: DefinitionMap
  let entries: [string, MapEntry][]
  let needs: Need[]

  beforeAll(async () => {
    map = await loadMap()
    entries = Object.entries(map.is)
    needs = [...map.shared, ...entries.flatMap(([, entry]) => entry.needs ?? [])]
  })

  it('every entry is one of the seven kinds of part', () => {
    const kinds: string[] = Object.values(PART)
    expect(kinds).toEqual(['station', 'gate', 'form', 'platform-part', 'further-part', 'abstraction', 'capability'])
    expect(entries.filter(([, entry]) => !kinds.includes(entry.part)).map(([id]) => id)).toEqual([])
  })

  it('the forms of a station are the entries that say they are forms of it', () => {
    const forms = entries.filter(([, entry]) => entry.part === PART.form)
    expect(forms.filter(([, form]) => entryOf(map, form.of ?? '')?.part !== PART.station).map(([id]) => id)).toEqual([])
    for (const [id, entry] of entries) {
      expect([...(entry.forms ?? [])].sort(), id).toEqual(forms.filter(([, form]) => form.of === id).map(([form]) => form).sort())
    }
  })

  it('every need, a shared one too, has its key, a name and how a value is stated', () => {
    expect(needs.length).toBeGreaterThan(0)
    expect(needs.filter((need) => [need.key, need.name, need.stated].some((text) => typeof text !== 'string' || text.trim() === ''))).toEqual([])
  })

  it('every need, a shared one too, says one of the seven kinds of value', () => {
    const kinds: string[] = Object.values(NEED_TYPE)
    expect(kinds).toEqual(['flag', 'count', 'amount', 'words', 'list', 'text', 'conditions'])
    expect(needs.filter((need) => !kinds.includes(need.type ?? '')).map((need) => need.key)).toEqual([])
  })

  it('an amount, and no other need, says what it is an amount of: time, money, a share, a size or a rate, as the form names its units', () => {
    const kinds: string[] = Object.values(AMOUNT)
    expect(kinds).toEqual([...Object.keys(map.form.units), 'rate'])
    const amounts = needs.filter((need) => need.type === NEED_TYPE.amount)
    expect(amounts.filter((need) => !need.kind?.length || need.kind.some((kind) => !kinds.includes(kind))).map((need) => need.key)).toEqual([])
    expect(needs.filter((need) => need.type !== NEED_TYPE.amount && (need.kind ?? need.over ?? need.counted) !== undefined).map((need) => need.key)).toEqual([])
  })

  it('money that is counted over something says over what, in words that a file takes after `per`; a rate says what follows its number: one word, or one word, `per` and a time', () => {
    const money = needs.filter((need) => need.over !== undefined)
    expect(money.length).toBeGreaterThan(0)
    expect(money.filter((need) => !need.kind?.includes(AMOUNT.money) || need.over?.some((thing) => !/^[A-Za-z][A-Za-z0-9 -]*$/.test(thing))).map((need) => need.key)).toEqual([])
    const rates = needs.filter((need) => need.kind?.includes(AMOUNT.rate))
    expect(rates.length).toBeGreaterThan(0)
    expect(rates.filter((need) => !/^[a-z]+( per [a-z]+)?$/.test(need.counted ?? '')).map((need) => need.key)).toEqual([])
  })

  it('an amount has an example as a file writes it: a number, a space and a unit of the form for its kind, or what its rate counts; only one that may also be a count goes without', () => {
    const unitsOf = (need: Need): readonly string[] => (need.kind ?? []).flatMap((kind) => (kind === AMOUNT.rate ? [] : map.form.units[kind]))
    const wrong = needs
      .filter((need) => need.type === NEED_TYPE.amount)
      .filter((need) => {
        const shown = /^\d+(?:\.\d+)? (.+)$/.exec(need.example ?? '')?.[1]
        if (shown === undefined) return need.beside !== 'count'
        return shown !== need.counted && !unitsOf(need).includes(shown.split(' ')[0])
      })
    expect(wrong.map((need) => `${need.key}: ${need.stated}`)).toEqual([])
  })

  it('a grey text begins with its example, after the words "such as"; a need without an example says no "such as"', () => {
    const shown = needs.filter((need) => need.example !== undefined)
    expect(shown.length).toBeGreaterThan(0)
    expect(shown.filter((need) => !need.stated.startsWith(`such as ${need.example}`)).map((need) => `${need.key}: ${need.stated}`)).toEqual([])
    expect(needs.filter((need) => need.example === undefined && need.stated.includes('such as')).map((need) => `${need.key}: ${need.stated}`)).toEqual([])
  })

  it('a grey text that is only its words says them one way: a list after "a list:", one word with "or" before the last', () => {
    const olderWays = [/ \| /, /,? (or )?a list$/, /^a list \([^)]*\)$/]
    expect(needs.filter((need) => olderWays.some((way) => way.test(need.stated))).map((need) => `${need.key}: ${need.stated}`)).toEqual([])
    const onlyWords = needs.filter((need) => need.type === NEED_TYPE.words && /^[a-z0-9.+-]+(, [a-z0-9.+-]+)+$/.test(need.stated))
    expect(onlyWords.map((need) => `${need.key}: ${need.stated}`)).toEqual([])
  })

  it('a browser sandbox can be asked for one of three ways with bot detection', () => {
    const need = needsOf(map, 'browser-sandbox').find((each) => each.key === 'bot-detection')
    expect([need?.words, need?.stated]).toEqual([['none', 'proxies', 'signed-identity'], 'none, proxies or signed-identity'])
  })

  it('three words that one vendor alone implements are offered at no need: a catalogue\'s API, a policy language and a payment token keep their other words', () => {
    const at = (is: string, key: string): Need | undefined => needsOf(map, is).find((each) => each.key === key)
    expect(at('data-catalog-quality', 'api-compat')?.words).toEqual(['iceberg-rest', 'hive-metastore', 'openlineage', 'odcs'])
    expect(at('app-authorization', 'policy-language')?.words).toEqual(['cedar', 'rego', 'yaml-cel'])
    expect(at('agent-payments', 'api-compat')?.words).toEqual(['x402', 'mpp', 'card-form'])
    const held = ['unity-rest', 'openfga-model', 'shared-payment-token']
    expect(held.filter((word) => readFileSync(new URL('./map.json', import.meta.url), 'utf8').includes(word))).toEqual([])
  })

  it('no list of words holds preferred, on, off, yes or no: a file takes none of them as a word', () => {
    const never = ['preferred', 'on', 'off', 'yes', 'no']
    const wordsOf = (need: Need): string[] => [...(need.words ?? []), ...(need.instead ?? [])]
    expect(needs.filter((need) => wordsOf(need).some((word) => never.includes(word.toLowerCase()))).map((need) => need.key)).toEqual([])
  })

  it('a value that may be said for each says for each form or for each lane', () => {
    const each = needs.filter((need) => need.each !== undefined)
    expect(each.length).toBeGreaterThan(0)
    expect(each.filter((need) => need.each !== 'form' && need.each !== 'lane').map((need) => need.key)).toEqual([])
  })

  it('every part of the line and every abstraction says what it is made of, in entries of the map', () => {
    const made = entries.filter(([, entry]) => entry.part !== PART.form && entry.part !== PART.capability)
    expect(made.filter(([, entry]) => !entry.composes?.length).map(([id]) => id)).toEqual([])
    expect(entries.flatMap(([id, entry]) => (entry.composes ?? []).filter((other) => entryOf(map, other) === undefined).map((other) => `${id}: ${other}`))).toEqual([])
  })

  it('a station and a further part of the line stand on the line, a gate under gates', () => {
    const blocksOf = (part: Part): unknown[] => [...new Set(entries.filter(([, entry]) => entry.part === part).map(([, entry]) => entry.block))]
    expect([blocksOf(PART.station), blocksOf(PART.furtherPart), blocksOf(PART.gate)]).toEqual([[BLOCK.line], [BLOCK.line], [BLOCK.gates]])
  })

  it('of the form it says the units, a lane’s levels and the level of each way to decide, and for every condition and check the kind of each value, in kinds that it lists', () => {
    const { form } = map
    const kinds = Object.keys(form.kinds)
    expect(Object.keys(form.units)).toEqual(['time', 'money', 'share', 'size'])
    expect(Object.keys(form.levelOfMode)).toEqual(Object.values(MODE))
    expect(Object.values(form.levelOfMode).filter((level) => !form.levels.includes(level))).toEqual([])
    expect([form.conditions.length, form.checks.length, form.moves.length, form.trials.length].filter((count) => count === 0)).toEqual([])
    expect([...form.conditions.flatMap((condition) => condition.values), ...form.checks.flatMap((check) => check.with)].filter((value) => !kinds.includes(value.kind))).toEqual([])
    expect(form.conditions.flatMap((condition) => condition.at).filter((gate) => entryOf(map, gate)?.part !== PART.gate)).toEqual([])
  })

  it('the needs that any slot can be asked for stand from A to Z by their names, as a person reads them in a list', () => {
    const names = sharedNeeds(map).map((need) => need.name.toLowerCase())
    expect(names.length).toBeGreaterThan(1)
    expect(names.filter((name, at) => at > 0 && name < names[at - 1])).toEqual([])
  })

  it('a shape that an entry names is a shape of the pack', () => {
    const shapes = entries.flatMap(([, entry]) => entry.shape ?? [])
    expect(shapes.length).toBeGreaterThan(0)
    expect(PACK_PREFIX).toBe('abstract-')
    expect(shapes.filter((shape) => !shape.startsWith(PACK_PREFIX))).toEqual([])
  })

  it('an entry that names a shape says the name and the label that the shape says', () => {
    expect(unlikeTheirShape(map.is)).toEqual([])
    const [named, labelled, drawn] = entries.filter(([, entry]) => entry.shape !== undefined).map(([id]) => id)
    const changed = { ...map.is, [named]: { ...map.is[named], name: 'Morning ferry' }, [labelled]: { ...map.is[labelled], label: 'Tide desk' }, [drawn]: { ...map.is[drawn], shape: `${PACK_PREFIX}saddle-room` } }
    expect(unlikeTheirShape(changed)).toEqual([named, labelled, drawn])
  })

  it('every gate can be asked who decides, by the three words of the file in their order, and when a person is asked, as a list of conditions', () => {
    const gates = entries.filter(([, entry]) => entry.part === PART.gate)
    expect(gates.length).toBeGreaterThan(0)
    for (const [is, entry] of gates) {
      const need = (key: string) => entry.needs?.find((each) => each.key === key)
      expect(need(GATE_NEED.mode)?.words, is).toEqual(Object.values(MODE))
      expect(need(GATE_NEED.exceptionRule)?.type, is).toBe(NEED_TYPE.conditions)
    }
  })

  it('names no `is` for the card: the pack’s shape `abstract-definition` stands for the head of a file', () => {
    expect(CARD_SHAPE).toBe('abstract-definition')
    expect(isOfShape(map, CARD_SHAPE)).toBeUndefined()
  })

  it('a need whose values name providers is no need of an entry and no shared one: the map lists its key and name apart, for the provider list; no id stands twice', () => {
    const named = [...entries.map(([id]) => id), ...new Set(needs.map((need) => need.key))]
    const listed = map.providerList.map((need) => need.key)
    expect(listed).toEqual(['connector-coverage', 'cost-scope', 'forge-coverage', 'gpu', 'model-family', 'provider-coverage'])
    expect(map.providerList.filter((need) => need.name.trim() === '')).toEqual([])
    expect([...listed, ...map.ids].filter((id, at, all) => named.includes(id) || all.indexOf(id) !== at)).toEqual([])
  })

  it('says its open ids, blocks, numbers and axes in the words of the file', () => {
    const outside = (words: Record<string, string>, said: readonly string[]): string[] => said.filter((word) => !Object.values(words).includes(word))
    expect(map.open).toEqual(Object.values(OPEN))
    expect(outside(BLOCK, entries.flatMap(([, entry]) => entry.block ?? []))).toEqual([])
    expect(outside(ARITY, entries.flatMap(([, entry]) => entry.arity ?? []))).toEqual([])
    expect(outside(AXIS, entries.flatMap(([, entry]) => entry.per ?? []))).toEqual([])
  })
})

describe('a map that has come is read', () => {
  const gate = MADE_UP_MAP.is['gate-merge']

  it('`entryOf`: the entry of an `is`; nothing for one that the map lacks, a name that every object has among them', () => {
    expect(entryOf(MADE_UP_MAP, 'gate-merge')).toBe(gate)
    expect(entryOf(MADE_UP_MAP, 'gate-of-my-own')).toBeUndefined()
    expect(entryOf(MADE_UP_MAP, 'constructor')).toBeUndefined()
  })

  it('`isOfShape`: the `is` that a shape of the pack stands for; nothing for another shape or none', () => {
    expect(isOfShape(MADE_UP_MAP, 'abstract-gate-merge')).toBe('gate-merge')
    expect(isOfShape(MADE_UP_MAP, 'database')).toBeUndefined()
    expect(isOfShape(MADE_UP_MAP, undefined)).toBeUndefined()
  })

  it('`needsOf`: what an `is` can be asked for, as its entry lists it; nothing for an entry that lists none or an `is` that the map lacks', () => {
    expect(needsOf(MADE_UP_MAP, 'gate-merge')).toBe(gate.needs)
    expect(needsOf(MADE_UP_MAP, 'intake-schedule')).toEqual([])
    expect(needsOf(MADE_UP_MAP, 'gate-of-my-own')).toEqual([])
  })

  it('`formsOf`: the ids of a station’s forms; none for what has none', () => {
    expect(formsOf(MADE_UP_MAP, 'station-intake')).toEqual(['intake-schedule'])
    expect(formsOf(MADE_UP_MAP, 'gate-merge')).toEqual([])
    expect(formsOf(MADE_UP_MAP, 'gate-of-my-own')).toEqual([])
  })

  it('`allowedNeeds`: what a slot may be asked for: its own needs, then those of what it is made of, then the shared ones, each need once, under the first that names it', () => {
    const keys = (needs: readonly Need[]): string[] => needs.map((need) => need.key)
    const store = allowedNeeds(MADE_UP_MAP, 'durable-store')
    expect([keys(store.own), keys(store.composed), keys(store.shared)]).toEqual([['retention'], ['egress-cost', 'data-residency'], []])
    expect(store.own[0].stated).toBe('such as 30 d: days a deleted version stays')
    expect(store.composed[1].name).toBe('Where the data lies')
    expect(allowedNeeds(MADE_UP_MAP, 'gate-merge')).toEqual({ own: gate.needs, composed: [], shared: MADE_UP_MAP.shared })
    expect(allowedNeeds(MADE_UP_MAP, 'gate-of-my-own')).toEqual({ own: [], composed: [], shared: MADE_UP_MAP.shared })
  })

  it('`sharedNeeds`: the needs that any slot can be asked for', () => {
    expect(sharedNeeds(MADE_UP_MAP)).toEqual([{ key: 'data-residency', name: 'Data residency', stated: 'a jurisdiction, or none' }])
  })
})
