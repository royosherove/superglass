import { readFileSync } from 'node:fs'
import { beforeAll, describe, expect, it } from 'vitest'
import { fileOf, importsOf, sourcesOf } from '../testing/imports'
import { CARD_SHAPE, PACK_PREFIX, PART, entryOf, formsOf, isOfShape, loadMap, needsOf, sharedNeeds } from './map'
import type { DefinitionMap, MapEntry, Need } from './map'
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

  it('a shape that an entry names is a shape of the pack', () => {
    const shapes = entries.flatMap(([, entry]) => entry.shape ?? [])
    expect(shapes.length).toBeGreaterThan(0)
    expect(PACK_PREFIX).toBe('abstract-')
    expect(shapes.filter((shape) => !shape.startsWith(PACK_PREFIX))).toEqual([])
  })

  it('every gate can be asked who decides, by the three words of the file in their order, and when a person is asked', () => {
    const gates = entries.filter(([, entry]) => entry.part === PART.gate)
    expect(gates.length).toBeGreaterThan(0)
    for (const [is, entry] of gates) {
      const need = (key: string) => entry.needs?.find((each) => each.key === key)
      expect(need(GATE_NEED.mode)?.words, is).toEqual(Object.values(MODE))
      expect(need(GATE_NEED.exceptionRule), is).toBeDefined()
    }
  })

  it('names no `is` for the card: the pack’s shape `abstract-definition` stands for the head of a file', () => {
    expect(CARD_SHAPE).toBe('abstract-definition')
    expect(isOfShape(map, CARD_SHAPE)).toBeUndefined()
  })

  it('names none of the three dimensions whose values are one provider’s products: they are stated in a provider list', () => {
    const named = new Set([...entries.map(([id]) => id), ...needs.map((need) => need.key)])
    expect(['model-family', 'forge-coverage', 'cost-scope'].filter((id) => named.has(id))).toEqual([])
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

  it('`sharedNeeds`: the needs that any slot can be asked for', () => {
    expect(sharedNeeds(MADE_UP_MAP)).toEqual([{ key: 'data-residency', name: 'Data residency', stated: 'a jurisdiction, or none' }])
  })
})
