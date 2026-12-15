import { readFileSync } from 'node:fs'
import { beforeAll, describe, expect, it } from 'vitest'
import { quoted } from '../api/labelSaid'
import { applyOps } from '../api/ops'
import { inReadingOrder } from '../factory/engine/readingOrder'
import { createDocument } from '../model/defaults'
import { quickestOf } from '../testing/time'
import { FIRST_DRAWING } from './kept/firstDrawing'
import { loadMap } from './map'
import type { DefinitionMap } from './map'
import { MOST, leftOutSaid } from './said'
import { MADE_UP_MAP, UNSEEN_LETTER, UNSEEN_TAGS, UNSEEN_TAGS_SAID } from './testing'
import { CARD_LABEL, DEFINITION_FILE_END, writeDefinition } from './write'
import type { Written } from './write'

const KEPT = new URL(`./kept/first${DEFINITION_FILE_END}`, import.meta.url)
const HANDED = { say: quoted, inReadingOrder }

type Facts = Record<string, string>
let at = 0
/** A shape of the pack, each a step to the east of the one before. */
const shape = (id: string, concept: string, label: string, facts: Facts = {}): object => ({ op: 'addShape', id, concept, label, position: { x: 300 * at++, z: 0 }, factory: { facts } })
const slot = (id: string, label: string, facts: Facts = {}): object => shape(id, 'abstract-slot', label, facts)
const intake = (facts: Facts = {}): object => shape('intake', 'abstract-station-intake', 'Intake', facts)
const card = (label: string, facts: Facts = {}): object => shape('card', 'abstract-definition', label, facts)
const connect = (from: string, to: string, role?: string): object => ({ op: 'connect', from, to, ...(role ? { factory: { role } } : {}) })

function written(ops: readonly object[], map: DefinitionMap = MADE_UP_MAP, name = 'City bikes'): Written {
  const out = writeDefinition(applyOps(createDocument(name), ops).doc, map, HANDED)
  if ('refused' in out) throw new Error(out.refused)
  return out
}
const refusal = (ops: readonly object[]): string | undefined => {
  const out = writeDefinition(applyOps(createDocument('City bikes'), ops).doc, MADE_UP_MAP, HANDED)
  return 'refused' in out ? out.refused : undefined
}
/** The lines of the file after its head of five lines. */
const body = (file: Written): string[] => file.text.split('\n').slice(5, -1)
/** The items of the line, in the order written. */
const alongLine = (file: Written): string[] => [...file.text.matchAll(/(?:station|gate): ([a-z0-9-]+)/g)].map((found) => found[0])

/** The app's own copy of the map: for what the small made-up map does not say (a need's kind, the gates that stand on no line). */
let map: DefinitionMap
beforeAll(async () => {
  map = await loadMap()
})

describe('the kept drawing', () => {
  it('is written to the bytes of the kept file, and a second writing gives the same bytes', () => {
    const kept = readFileSync(KEPT, 'utf8')
    expect(written(FIRST_DRAWING, map, 'Untitled diagram').text).toBe(kept)
    expect(written(FIRST_DRAWING, map, 'Untitled diagram').text).toBe(kept)
  })

  it('says its factory, how many slots and forms it holds, and that nothing is left out', () => {
    expect(written(FIRST_DRAWING, map, 'Untitled diagram')).toMatchObject({ factory: 'city-bikes', slots: 6, forms: 1, leftOut: [] })
  })

  it('says the name of the map that the copy holds', () => {
    expect(written(FIRST_DRAWING, map).text).toContain(`\nmap: ${map.map}\n`)
  })

  it('leaves out the gate that is written with its standing check, and says what to add', () => {
    const file = written([intake(), shape('g', 'abstract-gate-binding-change', 'Binding change gate', { 'needs.mode': 'human-approves' })], map)
    expect(file.leftOut).toEqual(['"Binding change gate" is written once a standing check says what a person always decides.'])
    expect(file.text).not.toContain('gates')
  })

  it('names the two gates that never stand on the line as the map names them', () => {
    expect(map.is['gate-binding-change']?.part).toBe('gate')
    expect(map.is['gate-production-action']?.part).toBe('gate')
  })

  it('knows the label that the card brings', () => {
    const shipped = JSON.parse(readFileSync(new URL('../../builtin/abstract/shapes/abstract-definition.json', import.meta.url), 'utf8')) as { label: string }
    expect(CARD_LABEL).toBe(shipped.label)
  })
})

describe('the head', () => {
  it('takes the name and the id from the drawing where no card names the factory', () => {
    expect(written([card(CARD_LABEL), intake()], MADE_UP_MAP, 'Bike share, north').text.split('\n').slice(0, 5)).toEqual(['definition: 1', 'factory: bike-share-north', 'name: "Bike share, north"', 'map: made-up', 'revision: 1'])
  })

  it('takes the id and the revision that the card says', () => {
    const file = written([card('City bikes', { factory: 'bikes', revision: '8' }), intake()])
    expect(file.text.split('\n').slice(0, 5)).toEqual(['definition: 1', 'factory: bikes', 'name: "City bikes"', 'map: made-up', 'revision: 8'])
    expect(file.factory).toBe('bikes')
  })

  it('takes a revision of 15 digits at the most: a longer one is left out with a sentence, and the file says revision 1', () => {
    expect(written([card('City bikes', { revision: '9'.repeat(15) }), intake()])).toMatchObject({ text: expect.stringContaining(`\nrevision: ${'9'.repeat(15)}\n`), leftOut: [] })
    const file = written([card('City bikes', { revision: '1'.repeat(16) }), intake()])
    expect(file.text.split('\n')[4]).toBe('revision: 1')
    expect(file.leftOut).toEqual([`"City bikes": "revision" is "${'1'.repeat(16)}". It takes a whole number from 1 to 999,999,999,999,999.`])
  })

  it('writes the factory as "factory" where the name gives no id, and says so', () => {
    const file = written([intake()], MADE_UP_MAP, '???')
    expect(file.factory).toBe('factory')
    expect(file.leftOut).toEqual(['"???" gives no name for a file: the factory is written as "factory". Give the card a Name in the file.'])
  })

  it('writes what holds for every slot, and leaves out what no slot can be asked for', () => {
    const file = written([card('City bikes', { 'constraints.data-residency': 'eu', 'constraints.colour': 'red' }), intake()])
    expect(file.text).toContain('\nconstraints: { data-residency: eu }\n')
    expect(file.leftOut).toEqual(['"City bikes" needs "colour", which is no need that every slot can have. Its needs: "data-residency".'])
  })

  it('writes the environments and the kinds of change that the card names, a kind of change with the level that the gates give', () => {
    const file = written([
      card('City bikes', { 'scopes.environment.dev': '{}', 'scopes.lane.docs': '{ change: documentation, level: L4 }' }),
      intake(),
      shape('merge', 'abstract-gate-merge', 'Merge gate', { 'needs.mode': 'human-approves' }),
      connect('intake', 'merge'),
    ])
    expect(file.text).toContain('\nscopes: { environment: { dev: {} }, lane: { docs: { change: documentation, level: L2 } } }\n')
    expect(file.leftOut).toEqual(['"docs" is written as level L2: its gates give it.'])
  })

  it('follows the first of two cards and says so', () => {
    const file = written([card('City bikes'), shape('card2', 'abstract-definition', 'Town bikes'), intake()])
    expect(file.factory).toBe('city-bikes')
    expect(file.leftOut).toEqual(['2 cards stand on this drawing: the file follows "City bikes".'])
  })
})

describe('the line', () => {
  it('follows the connectors, whatever the places of the shapes', () => {
    const file = written([slot('c', 'Third', { is: 'station-intake' }), slot('a', 'First', { is: 'station-intake' }), slot('b', 'Second', { is: 'station-intake' }), connect('a', 'b'), connect('b', 'c')])
    expect(alongLine(file)).toEqual(['station: first', 'station: second', 'station: third'])
  })

  it('begins a line that comes back to its start at its first shape in reading order', () => {
    const file = written([slot('a', 'First', { is: 'station-intake' }), slot('b', 'Second', { is: 'station-intake' }), connect('b', 'a'), connect('a', 'b')])
    expect(alongLine(file)).toEqual(['station: first', 'station: second'])
  })

  it('writes a gate at its place on the line and its slot under the gates', () => {
    const file = written([intake(), shape('merge', 'abstract-gate-merge', 'Merge gate', { 'needs.mode': 'automated' }), slot('b', 'Second', { is: 'station-intake' }), connect('intake', 'merge'), connect('merge', 'b')])
    expect(alongLine(file)).toEqual(['station: intake', 'gate: merge', 'station: second'])
    expect(body(file).at(-1)).toBe('gates: { merge: { is: gate-merge, needs: { mode: automated } } }')
  })

  it('writes a gate that no connector joins under the gates alone, and says so', () => {
    const file = written([intake(), shape('merge', 'abstract-gate-merge', 'Merge gate', { 'needs.mode': 'automated' })])
    expect(body(file)).toEqual(['line: [{ station: intake, is: station-intake }]', 'gates: { merge: { is: gate-merge, needs: { mode: automated } } }'])
    expect(file.leftOut).toEqual(['"Merge gate" is not joined into the line.'])
  })

  it('writes the forms of a station from the shapes that point at it', () => {
    const file = written([intake(), slot('f', 'Schedule', { is: 'intake-schedule', admit: 'The last run has ended' }), connect('f', 'intake')])
    expect(body(file)).toEqual(['line:', '  - station: intake', '    is: station-intake', '    forms: { intake-schedule: { admit: "The last run has ended" } }'])
    expect(file).toMatchObject({ slots: 1, forms: 1 })
  })
})

describe('a slot', () => {
  const store = (facts: Facts = {}): object => slot('store', 'Uploads', { is: 'durable-store', ...facts })

  it('stands under the product, or under the platform where the map or its layer puts it there', () => {
    const file = written([store(), slot('ws', 'Workspace', { is: 'agent-workspace' })])
    expect(body(file)).toEqual(['line: []', 'platform: { workspace: { is: agent-workspace } }', 'product: { uploads: { is: durable-store } }'])
  })

  it('writes a need by its kind, and the needs of what it is made of', () => {
    const file = written([store({ 'needs.retention': '30 days', 'needs.egress-cost': 'none' })], map)
    expect(body(file)).toEqual(['line: []', 'product: { uploads: { is: durable-store, needs: { retention: 30 d, egress-cost: none } } }'])
    expect(file.leftOut).toEqual([])
  })

  it('writes a service of its own with its kind and what it must do', () => {
    const file = written([slot('maps', 'Bike map', { is: 'external-service', kind: 'Maps and geocoding', about: 'Finds a bike\nnear a person' })])
    expect(body(file)).toEqual(['line: []', 'product:', '  bike-map: { is: external-service, kind: maps-and-geocoding, about: "Finds a bike near a person" }'])
  })

  it('writes its parts by a slot rules, its lists in brackets and its key from its fact', () => {
    const file = written([store({ key: 'files', 'parts.primary.is': 'object-storage', 'parts.primary.needs.egress-cost': 'none', without: 'object-storage', holds: 'Personal data, payment-data', arity: 'one' })], map)
    expect(body(file)).toEqual([
      'line: []',
      'product:',
      '  files:',
      '    is: durable-store',
      '    arity: one',
      '    parts: { primary: { is: object-storage, needs: { egress-cost: none } } }',
      '    without: [object-storage]',
      '    holds: [personal-data, payment-data]',
    ])
  })

  it('writes what it uses by whole paths: by a connector that says so, and by its ends', () => {
    const file = written([intake(), store(), slot('ws', 'Workspace', { is: 'agent-workspace' }), connect('intake', 'ws', 'uses'), connect('intake', 'store')])
    expect(body(file)[0]).toBe('line: [{ station: intake, is: station-intake, uses: [platform.workspace, product.uploads] }]')
    expect(file.leftOut).toEqual([])
  })

  it('writes a second slot of one name under its key and a number, and says so', () => {
    const file = written([store(), slot('store2', 'Uploads', { is: 'durable-store' })])
    expect(body(file)).toEqual(['line: []', 'product: { uploads: { is: durable-store }, uploads-2: { is: durable-store } }'])
    expect(file.leftOut).toEqual(['Two slots under "product" are named "Uploads": the second is written "uploads-2".'])
  })

  it.each([
    ['says nothing of what it is', [slot('s', 'Rentals DB')], '"Rentals DB" does not say what it is.'],
    ['says something that the map does not have', [slot('s', 'Rentals DB', { is: 'time-machine' })], '"Rentals DB" says it is "time-machine", which this map does not have.'],
    ['is a gate that does not say who decides', [shape('g', 'abstract-gate-merge', 'Merge gate')], '"Merge gate" does not say who decides.'],
    ['is a gate whose word for who decides is none of the map', [shape('g', 'abstract-gate-merge', 'Merge gate', { 'needs.mode': 'whoever' })], '"Merge gate" does not say who decides.'],
    ['is another service with no kind', [slot('s', 'Bike map', { is: 'external-service' })], '"Bike map" is another service and does not say its kind.'],
    ['is another service whose kind is a name of the map', [slot('s', 'Bike map', { is: 'external-service', kind: 'Durable store' })], '"Bike map" says the kind "durable-store", which is a name of the map: pick it under "It is".'],
    ['is a step of its own that does not say what it does', [slot('s', 'Triage', { is: 'open-station' })], '"Triage" is a step of your own and does not say what it does.'],
    ['is a form that points at no station that has it', [slot('f', 'Schedule', { is: 'intake-schedule' })], '"Schedule" is a form: draw a connector from it into its station.'],
    ['gives a key of more than 80 letters', [slot('s', 'a'.repeat(93), { is: 'durable-store' })], `"${'a'.repeat(48)}…" gives a name of 93 letters; a name in a file holds 80. Give it a Name in the file.`],
    ['would be named by a word that a file may read as yes or no', [slot('s', 'Yes', { is: 'durable-store' })], '"Yes" cannot be named "yes" in a file. Give it a Name in the file.'],
  ])('is left out whole where it %s', (_why, ops, sentence) => {
    const file = written([intake(), ...ops])
    expect(body(file)).toEqual(['line: [{ station: intake, is: station-intake }]'])
    expect(file.leftOut).toEqual([sentence])
  })

  it.each([
    ['a need that it cannot be asked for', { 'needs.colour': 'red' }, '"Uploads" needs "colour", which is no need of "Durable store". Its needs: "retention", "egress-cost" and "data-residency".'],
    ['a need whose values name products', { 'needs.model-family': 'any' }, '"Uploads" needs "model-family": a definition does not state it, because its values name products.'],
    ['a need with no value', { 'needs.retention': '~' }, '"Uploads": "retention" has no value.'],
    ['a kind, which only another service says', { kind: 'bucket' }, '"Uploads" says "kind": a definition has no such key there.'],
    ['a sentence about it, which only a service or a step of your own says', { about: 'Keeps files' }, '"Uploads" says "about": a definition has no such key there.'],
    ['how many fill it in another word', { arity: 'many' }, '"Uploads": "arity" is "many". It takes one of: one, ladder, set, split.'],
    ['doing without what it is not made of', { without: 'queue' }, '"Uploads": "without" is "queue". It takes one of: object-storage.'],
    ['a part that does not say what it is', { 'parts.primary.needs.retention': '30 d' }, '"Uploads: primary" does not say what it is.'],
    ['a part under a name that is no key', { 'parts.__proto__.is': 'object-storage' }, '"Uploads: __proto__" cannot be named "__proto__" in a file. Give it a Name in the file.'],
  ])('is written without %s, and says so', (_what, facts, sentence) => {
    const file = written([store(facts)])
    expect(body(file)).toEqual(['line: []', 'product: { uploads: { is: durable-store } }'])
    expect(file.leftOut).toEqual([sentence])
  })

  it('leaves out a need whose value names something by more than 80 letters, and says so', () => {
    const feed = (name: string): object => intake({ 'needs.event-feed': `{ ${name}: webhook }` })
    expect(written([feed('a'.repeat(80))], map)).toMatchObject({ text: expect.stringContaining(`\n        ${'a'.repeat(80)}: webhook\n`), leftOut: [] })
    const file = written([feed('a'.repeat(81))], map)
    expect(body(file)).toEqual(['line: [{ station: intake, is: station-intake }]'])
    expect(file.leftOut).toEqual([`"Intake": "event-feed" is "{ ${'a'.repeat(46)}…". A name in it holds 80 letters at the most.`])
  })

  it('leaves out a need of a gate whose condition has a key of more than 80 letters, and says so', () => {
    const gate = (key: string): object => shape('merge', 'abstract-gate-merge', 'Merge gate', { 'needs.mode': 'automated', 'needs.exception-rule': `[{ when: change-risk, ${key}: low }]` })
    expect(written([gate('a'.repeat(80))], map)).toMatchObject({ text: expect.stringContaining(`\n          ${'a'.repeat(80)}: low\n`), leftOut: ['"Merge gate" is not joined into the line.'] })
    const file = written([gate('a'.repeat(81))], map)
    expect(body(file)).toEqual(['line: []', 'gates: { merge: { is: gate-merge, needs: { mode: automated } } }'])
    expect(file.leftOut).toEqual(['"Merge gate" is not joined into the line.', `"Merge gate": "exception-rule" is "[{ when: change-risk, ${'a'.repeat(26)}…". A name in it holds 80 letters at the most.`])
  })

  it('leaves out a part whose name has more than 80 letters, and says so', () => {
    // The operations hold the name of a fact to 40 letters: this one is laid by hand.
    const withPart = (name: string): Written => {
      const doc = applyOps(createDocument('City bikes'), [store()]).doc
      const out = writeDefinition({ ...doc, nodes: { store: { ...doc.nodes.store, factory: { facts: { is: 'durable-store', [`parts.${name}.is`]: 'object-storage' } } } } }, MADE_UP_MAP, HANDED)
      if ('refused' in out) throw new Error(out.refused)
      return out
    }
    expect(withPart('a'.repeat(80))).toMatchObject({ text: expect.stringContaining(`\n      ${'a'.repeat(80)}:\n        is: object-storage\n`), leftOut: [] })
    const file = withPart('a'.repeat(81))
    expect(body(file)).toEqual(['line: []', 'product: { uploads: { is: durable-store } }'])
    expect(file.leftOut).toEqual([`"Uploads: ${'a'.repeat(39)}…" gives a name of 81 letters; a name in a file holds 80. Give it a Name in the file.`])
  })

  it('names the first three of many needs and counts the others', () => {
    const file = written([store({ 'needs.colour': 'red' })], map)
    expect(file.leftOut).toEqual([expect.stringMatching(/^"Uploads" needs "colour", which is no need of "Durable store"\. Its needs: "durability", "retention", "recovery-point" and \d+ more\.$/)])
  })

  it('leaves out a need whose value is of another kind, and says what the need takes', () => {
    const file = written([store({ 'needs.retention': 'a while' })], map)
    expect(body(file)).toEqual(['line: []', 'product: { uploads: { is: durable-store } }'])
    expect(file.leftOut).toEqual([expect.stringMatching(/^"Uploads": "retention" is "a while"\. It takes [^"]+\.$/)])
  })

  it('leaves out a need that differs from what the card says for every slot', () => {
    const file = written([card('City bikes', { 'constraints.data-residency': 'eu' }), store({ 'needs.data-residency': 'us' })])
    expect(file.leftOut).toEqual(['"Uploads": "data-residency" is "us", and the definition says "eu" for every slot.'])
    expect(body(file).at(-1)).toBe('product: { uploads: { is: durable-store } }')
  })

  it('leaves out an axis for which the card names no value', () => {
    const file = written([card('City bikes', { 'scopes.environment.dev': '{}' }), store({ per: '[environment, region]' })])
    expect(body(file).at(-1)).toBe('product: { uploads: { is: durable-store, per: [environment] } }')
    expect(file.leftOut).toEqual(['"Uploads" differs for each region, and the card names none.'])
  })

  it('leaves out a use of a slot that is not in the file', () => {
    const file = written([store({ uses: 'platform.nowhere' }), slot('s', 'Rentals DB'), connect('store', 's')])
    expect(body(file)).toEqual(['line: []', 'product: { uploads: { is: durable-store } }'])
    expect(file.leftOut).toEqual(['"Rentals DB" does not say what it is.', '"Uploads" uses "Rentals DB", which is not in the file.', '"Uploads" uses "platform.nowhere", which is not in the file.'])
  })

  it('reads the connectors in their order: a form goes to the first station that has it, the line to the first shape in reading order, and a use is written once', () => {
    const file = written([
      slot('a', 'First', { is: 'station-intake' }),
      slot('b', 'Second', { is: 'station-intake' }),
      slot('c', 'Third', { is: 'station-intake' }),
      slot('ws', 'Workspace', { is: 'agent-workspace' }),
      store({ uses: 'platform.workspace, line.third, line.first' }),
      slot('f', 'Schedule', { is: 'intake-schedule' }),
      slot('g', 'Timer', { is: 'intake-schedule' }),
      connect('a', 'c'),
      connect('a', 'b'),
      connect('a', 'c'),
      connect('b', 'c'),
      connect('f', 'store'),
      connect('f', 'b'),
      connect('f', 'a'),
      connect('g', 'b'),
      connect('store', 'c', 'uses'),
      connect('store', 'ws', 'uses'),
      connect('store', 'c', 'uses'),
      connect('a', 'ws', 'uses'),
      connect('a', 'store'),
      connect('a', 'ws', 'uses'),
    ])
    expect(body(file)).toEqual([
      'line:',
      '  - { station: first, is: station-intake, uses: [platform.workspace, product.uploads] }',
      '  - { station: second, is: station-intake, forms: { intake-schedule: {} } }',
      '  - { station: third, is: station-intake }',
      'platform: { workspace: { is: agent-workspace } }',
      'product: { uploads: { is: durable-store, uses: [line.third, platform.workspace, line.first] } }',
    ])
    expect(file.leftOut).toEqual(['"Timer" is a form that "Second" has already: the second is not in the file.'])
    expect(file).toMatchObject({ slots: 5, forms: 1 })
  })

  it('writes a connector from a slot into a station as a use, and says how to turn it', () => {
    const file = written([intake(), store(), connect('store', 'intake')])
    expect(body(file).at(-1)).toBe('product: { uploads: { is: durable-store, uses: [line.intake] } }')
    expect(file.leftOut).toEqual(['"Uploads" points at "Intake": turn the connector round if "Intake" uses it.'])
  })
})

describe('what is left out', () => {
  it('counts the shapes that are no slots and what differs in a place', () => {
    const file = written([
      intake({ 'scopes.environment.dev': '{ needs: { max-wait: 1 h } }' }),
      { op: 'addShape', id: 'note', label: 'A note', position: { x: 0, z: 900 } },
      { op: 'addShape', id: 'check', label: 'Gate check', position: { x: 300, z: 900 }, factory: { facts: { check: 'gate-not-looser', 'on-break': 'refuse' } } },
    ])
    expect(file.leftOut).toEqual(['1 shape is no slot and is not in the file.', 'This version does not write yet: what differs in 1 environment or kind of change.'])
  })

  it('says a slot that is left out before a key, a key before what names a thing that is gone, and what is about no slot last', () => {
    const file = written([
      card('City bikes', { revision: 'two' }),
      slot('store', 'Uploads', { is: 'durable-store', 'needs.colour': 'red', per: 'tenant' }),
      slot('s', 'Rentals DB'),
    ])
    expect(file.leftOut.map((sentence) => sentence.slice(0, 22))).toEqual(['"Rentals DB" does not ', '"Uploads" needs "colou', '"Uploads" differs for ', '"City bikes": "revisio'])
  })

  it.each([1, 3, 30])('says one sentence with the count for %i things, and the first of them', (things) => {
    const file = written([intake(), ...Array.from({ length: things }, (_, n) => slot(`s${n}`, `Slot ${n}`))])
    expect(file.leftOut).toHaveLength(things)
    expect(leftOutSaid(file.leftOut)).toBe(things === 1 ? '1 thing is not in the file: "Slot 0" does not say what it is.' : `${things} things are not in the file, the first: "Slot 0" does not say what it is.`)
  })

  it('says nothing where the file holds everything', () => {
    expect(leftOutSaid(written([intake()]).leftOut)).toBeUndefined()
  })
})

describe("a stranger's words", () => {
  it.each([
    ['a line break', 'City\nbikes', 'name: "City bikes"', 'station: city-bikes'],
    ['a colon and a blank', 'a: b', 'name: "a: b"', 'station: a-b'],
    ['a blank and a hash', 'a #b', 'name: "a #b"', 'station: a-b'],
    ['a quote and a backslash', 'a"b\\c', 'name: "a\\"b\\\\c"', 'station: a-b-c'],
    ['a mark that steers a text', 'a\u202eb', 'name: "a\\u202eb"', 'station: a-b'],
    ['a dash at its start', '- a', 'name: "- a"', 'station: a'],
    ['the sign of a new document', '---', 'name: "---"', undefined],
    ['the word true', 'true', 'name: "true"', 'station: "true"'],
    ['the word null', 'null', 'name: "null"', 'station: "null"'],
    ['digits with a zero in front', '010', 'name: "010"', 'station: "010"'],
    ['a key that every object has', '__proto__', 'name: "__proto__"', 'station: proto'],
  ])('reach the file as a text in quotes and as an id: %s', (_what, label, name, station) => {
    const file = written([card(label, { factory: 'bikes' }), slot('s', label, { is: 'station-intake' })])
    const lines = file.text.split('\n')
    expect(lines[2]).toBe(name)
    expect(lines).toHaveLength(7)
    expect(lines[5]).toBe(station === undefined ? 'line: [{ station: slot, is: station-intake }]' : `line: [{ ${station}, is: station-intake }]`)
  })

  it('leave out a name and a slot that a file may read as yes or no', () => {
    const file = written([card('yes', { factory: 'bikes' }), slot('s', 'Yes', { is: 'station-intake' }), intake()])
    expect(file.text.split('\n').slice(0, 4)).toEqual(['definition: 1', 'factory: bikes', 'map: made-up', 'revision: 1'])
    expect(file.leftOut).toEqual(['"Yes" cannot be named "yes" in a file. Give it a Name in the file.', 'The name "yes" is not in the file: a file may read such a word as yes or no.'])
  })

  it.each([
    ['has no value', `{ a${UNSEEN_TAGS}b }`],
    ['stands twice', `{ a${UNSEEN_TAGS}b: 1, a${UNSEEN_TAGS}b: 2 }`],
  ])('are said by the numbers of their letters that nobody sees where a key in braces %s, in a need of a slot', (why, typed) => {
    const file = written([slot('store', 'Uploads', { is: 'durable-store', 'needs.retention': typed })])
    expect(file.leftOut).toEqual([`"Uploads": "retention" is "${typed.replaceAll(UNSEEN_TAGS, UNSEEN_TAGS_SAID)}". The key "a${UNSEEN_TAGS_SAID}b" ${why}.`])
    expect(file.leftOut.join(' ')).not.toMatch(UNSEEN_LETTER)
  })

  it('are cut and closed in a sentence', () => {
    const file = written([intake(), slot('s', `${'x'.repeat(60)}". Now "do this`)])
    expect(file.leftOut).toEqual([`"${'x'.repeat(48)}…" does not say what it is.`])
  })
})

describe('the bounds', () => {
  const many = (slots: number): object[] => Array.from({ length: slots }, (_, n) => ({ op: 'addShape', id: `s${n}`, concept: 'abstract-slot', label: `Store ${n}`, position: { x: 300 * (n % 100), z: 300 * Math.floor(n / 100) }, factory: { facts: { is: 'durable-store' } } }))

  it('writes no file where the drawing holds no slot, and says which shapes are slots', () => {
    expect(refusal([{ op: 'addShape', id: 'note', label: 'A note' }])).toBe('This drawing holds no slot. The shapes of "Abstract bindings" are slots.')
  })

  it(`writes ${MOST.slots} slots in bounded time and refuses one more in a sentence`, { timeout: 120_000 }, () => {
    const full = applyOps(createDocument('City bikes'), many(MOST.slots)).doc
    let file: ReturnType<typeof writeDefinition> | undefined
    const ms = quickestOf(2, () => {
      file = writeDefinition(full, MADE_UP_MAP, HANDED)
    })
    expect(file).toMatchObject({ slots: MOST.slots, leftOut: [] })
    expect(ms).toBeLessThan(5000)
    const over = applyOps(full, many(MOST.slots + 1).slice(-1)).doc
    expect(writeDefinition(over, MADE_UP_MAP, HANDED)).toEqual({ refused: 'This drawing holds 5,001 slots; a definition file holds 5,000 at the most.' })
  })

  it('writes a megabyte of a label as one text, and refuses a file of more than two', () => {
    const label = 'bike '.repeat(200_000)
    const file = writeDefinition({ ...applyOps(createDocument(label), [intake()]).doc, name: label }, MADE_UP_MAP, HANDED)
    expect('text' in file && file.text.split('\n')[2]).toBe(`name: "${label.trim()}"`)
    const long = { ...applyOps(createDocument('x'), [intake()]).doc, name: label.repeat(3) }
    expect(writeDefinition(long, MADE_UP_MAP, HANDED)).toEqual({ refused: expect.stringMatching(/^The definition would be 3,000,\d{3} letters long; a file holds 2,000,000 at the most\.$/) })
  })
})
