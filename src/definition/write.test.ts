import { readFileSync } from 'node:fs'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { quoted } from '../api/labelSaid'
import { applyOps } from '../api/ops'
import { inReadingOrder } from '../factory/engine/readingOrder'
import { createDocument } from '../model/defaults'
import { quickestOf } from '../testing/time'
import { FIRST_DRAWING } from './kept/firstDrawing'
import { loadMap } from './map'
import type { DefinitionMap } from './map'
import { MOST, leftOutSaid } from './said'
import { MADE_UP_MAP, UNSEEN_LETTER, UNSEEN_PAIRS, UNSEEN_PAIRS_SAID, noSuchValueSaid, notAlongSaid, standsElsewhereSaid } from './testing'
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

  it('is the same file for the drawing turned to a C4 model', () => {
    expect(written([...FIRST_DRAWING, { op: 'setNotation', to: 'c4', map: { 'abstract-slot': 'c4-container' } }], map, 'Untitled diagram')).toEqual(written(FIRST_DRAWING, map, 'Untitled diagram'))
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

  it('writes a part without a key that is no key of a part, its uses among them, and says each', () => {
    const file = written([store({ 'parts.primary.is': 'object-storage', 'parts.primary.colour': 'red', 'parts.primary.uses': 'platform.workspace' }), slot('ws', 'Workspace', { is: 'agent-workspace' })])
    expect(body(file).at(-1)).toBe('product: { uploads: { is: durable-store, parts: { primary: { is: object-storage } } } }')
    expect(file.leftOut).toEqual(['"Uploads: primary" says "colour": a definition has no such key there.', '"Uploads: primary" says "uses": a definition has no such key there.'])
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
    ['a part under a name that is no key', { 'parts.__proto__.is': 'object-storage' }, '"Uploads": the part "__proto__" is left out. A part\'s name takes small letters, digits and hyphens: name it "proto".'],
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

  it('leaves out a condition of a gate that says a key which the list does not give it, whatever the length of that key, and says which key it takes', () => {
    const gate = (key: string): object => shape('merge', 'abstract-gate-merge', 'Merge gate', { 'needs.mode': 'automated', 'needs.exception-rule': `[{ when: change-risk, ${key}: low }]` })
    for (const letters of [80, 81]) {
      const file = written([gate('a'.repeat(letters))], map)
      expect(body(file), String(letters)).toEqual(['line: []', 'gates: { merge: { is: gate-merge, needs: { mode: automated } } }'])
      expect(file.leftOut, String(letters)).toEqual(['"Merge gate": "exception-rule" is left out with "change-risk": it takes the key "at-least" alone. So no condition of this gate sends a change to a person.', '"Merge gate" is not joined into the line.'])
    }
  })

  describe('that names its own path under uses', () => {
    const ITSELF = (label: string, path: string): string => `"${label}" uses "${path}": a slot cannot use itself.`
    const desk = slot('ws', 'Workspace', { is: 'agent-workspace' })

    it('is written with its other uses in their order, and a sentence says the one that is left out', () => {
      const file = written([intake(), store({ uses: '[platform.workspace, product.uploads, line.intake]' }), desk])
      expect(body(file)).toEqual(['line: [{ station: intake, is: station-intake }]', 'platform: { workspace: { is: agent-workspace } }', 'product: { uploads: { is: durable-store, uses: [platform.workspace, line.intake] } }'])
      expect(file.leftOut).toEqual([ITSELF('Uploads', 'product.uploads')])
    })

    it('is written with no uses at all where it uses nothing else', () => {
      const file = written([store({ uses: 'product.uploads' })])
      expect(body(file)).toEqual(['line: []', 'product: { uploads: { is: durable-store } }'])
      expect(file.leftOut).toEqual([ITSELF('Uploads', 'product.uploads')])
    })

    it('is so for a station on the line and for a gate', () => {
      const file = written([intake({ uses: '[line.intake, platform.workspace]' }), shape('merge', 'abstract-gate-merge', 'Merge gate', { 'needs.mode': 'automated', uses: '[gates.merge]' }), desk, connect('intake', 'merge')])
      expect(body(file)).toEqual(['line: [{ station: intake, is: station-intake, uses: [platform.workspace] }, { gate: merge }]', 'gates: { merge: { is: gate-merge, needs: { mode: automated } } }', 'platform: { workspace: { is: agent-workspace } }'])
      expect(file.leftOut).toEqual([ITSELF('Intake', 'line.intake'), ITSELF('Merge gate', 'gates.merge')])
    })

    it('keeps the path of one of its parts, which is another path', () => {
      const file = written([store({ 'parts.files.is': 'object-storage', uses: '[product.uploads.files]' })])
      expect(body(file)).toEqual(['line: []', 'product:', '  uploads:', '    is: durable-store', '    parts: { files: { is: object-storage } }', '    uses: [product.uploads.files]'])
      expect(file.leftOut).toEqual([])
    })
  })

  it('says once each path under uses that the file does not take, however often it is stated: its own path and one that is not in the file, at the slot and where it differs', () => {
    const stated = '[product.uploads, product.gone, product.uploads, platform.workspace, product.gone, platform.workspace]'
    const file = written([
      shape('card', 'abstract-definition', 'City bikes', { 'scopes.environment.dev': '{}' }),
      store({ per: '[environment]', uses: stated, 'scopes.environment.dev': `{ uses: ${stated} }` }),
      slot('ws', 'Workspace', { is: 'agent-workspace' }),
    ])
    expect(file.text.match(/uses: .*?\]/g)).toEqual(['uses: [platform.workspace]', 'uses: [platform.workspace]'])
    expect(file.leftOut).toEqual(
      ['"Uploads"', '"Uploads" in "dev"'].flatMap((where) => [`${where} uses "product.uploads": a slot cannot use itself.`, `${where} uses "product.gone", which is not in the file.`]),
    )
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
  it('counts the shapes that are no slots, after a value of what differs that the card does not name', () => {
    const file = written([
      intake({ 'scopes.environment.dev': '{ needs: { max-wait: 1 h } }' }),
      { op: 'addShape', id: 'note', label: 'A note', position: { x: 0, z: 900 } },
      { op: 'addShape', id: 'check', label: 'Gate check', position: { x: 300, z: 900 }, factory: { facts: { check: 'gate-not-looser', 'on-break': 'refuse' } } },
    ])
    expect(file.leftOut).toEqual([noSuchValueSaid('Intake', '"dev"'), '1 shape is no slot and is not in the file.'])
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

describe('a fact that is no text', () => {
  const DRAWING = [
    card('City bikes', { 'scopes.environment.dev': '{}' }),
    intake(),
    slot('schedule', 'Schedule', { is: 'intake-schedule' }),
    connect('schedule', 'intake'),
    slot('store', 'Uploads', { is: 'durable-store', per: 'environment', 'parts.ledger.is': 'object-storage' }),
    { op: 'addShape', id: 'check', label: 'Gate check', position: { x: 300, z: 900 }, factory: { facts: { check: 'gate-not-looser', 'on-break': 'refuse' } } },
  ]
  const trim = vi.fn(() => 'station-intake')
  const NO_TEXTS: readonly (readonly [string, unknown])[] = [['a number', 5], ['true', true], ['a list', ['station-intake']], ['an object', { is: 'station-intake' }], ['an object with a trim of its own', { trim }]]
  /** The drawing with one fact laid into a shape as no door of the app lets it in; `hold` puts the fact into the facts. */
  const laid = (id: string, hold: (facts: object) => void): Written | { readonly refused: string } => {
    const doc = applyOps(createDocument('City bikes'), DRAWING).doc
    const facts = { ...doc.nodes[id].factory?.facts }
    hold(facts)
    return writeDefinition({ ...doc, nodes: { ...doc.nodes, [id]: { ...doc.nodes[id], factory: { facts } } } }, MADE_UP_MAP, HANDED)
  }
  const without = (): Written => written(DRAWING)

  it.each([
    ['what a slot is', 'intake', 'Intake', 'is'],
    ['a need', 'store', 'Uploads', 'needs.retention'],
    ['a fact of a part', 'store', 'Uploads', 'parts.ledger.needs.retention'],
    ['what differs in a place', 'store', 'Uploads', 'scopes.environment.dev'],
    ['a fact of a form', 'schedule', 'Schedule', 'admit'],
    ['a fact of a standing check', 'check', 'Gate check', 'every'],
    ['the revision of the card', 'card', 'City bikes', 'revision'],
    ['a kind of change of the card', 'card', 'City bikes', 'scopes.lane.docs'],
  ])('as %s is left out and named, and the rest is saved to the byte', (_what, id, label, fact) => {
    const sentence = `"${label}": "${fact}" is no text. A fact takes one line of text.`
    for (const [, value] of NO_TEXTS) {
      const file = laid(id, (facts) => Object.assign(facts, { [fact]: value }))
      expect(file).toMatchObject({ text: without().text })
      const leftOut = 'leftOut' in file ? file.leftOut : []
      expect(leftOut.filter((each) => each === sentence)).toHaveLength(1)
      expect(leftOut.filter((each) => each !== sentence)).toEqual(without().leftOut)
    }
    expect(trim).not.toHaveBeenCalled()
  })

  it('never runs a fact that stands behind a getter', () => {
    const get = vi.fn(() => 'station-intake')
    const file = laid('store', (facts) => Object.defineProperty(facts, 'needs.retention', { get, enumerable: true }))
    expect(file).toMatchObject({ text: without().text, leftOut: ['"Uploads": "needs.retention" is no text. A fact takes one line of text.'] })
    expect(get).not.toHaveBeenCalled()
  })

  it.each([
    ['is null', 'needs.retention', null],
    ['is undefined', 'needs.retention', undefined],
    ['holds only blanks', 'arity', '  '],
  ])('says nothing of a fact that %s', (_what, fact, value) => {
    expect(laid('store', (facts) => Object.assign(facts, { [fact]: value }))).toEqual(without())
  })

  it('says the card that the file follows among what is about no slot, and nothing of a shape that is no slot', () => {
    const doc = applyOps(createDocument('City bikes'), [...DRAWING, { op: 'addShape', id: 'note', label: 'A note', position: { x: 0, z: 900 }, factory: { facts: { colour: 'red' } } }]).doc
    const lay = (id: string, fact: string): object => ({ [id]: { ...doc.nodes[id], factory: { facts: { ...doc.nodes[id].factory?.facts, [fact]: 5 as unknown as string } } } })
    const file = writeDefinition({ ...doc, nodes: { ...doc.nodes, ...lay('card', 'revision'), ...lay('note', 'colour'), ...lay('store', 'arity') } }, MADE_UP_MAP, HANDED)
    expect(file).toMatchObject({ leftOut: ['"Uploads": "arity" is no text. A fact takes one line of text.', '"City bikes": "revision" is no text. A fact takes one line of text.', '1 shape is no slot and is not in the file.'] })
  })
})

describe('what a slot states differently in a place', () => {
  const PLACES ={ 'scopes.environment.dev': '{}', 'scopes.environment.prod': '{}', 'scopes.lane.docs': '{ change: documentation }' }
  const places = (facts: Facts = {}): object => card('City bikes', { ...PLACES, ...facts })
  const store = (facts: Facts = {}): object => slot('store', 'Uploads', { is: 'durable-store', per: '[environment, lane]', ...facts })
  const gate = (facts: Facts = {}): object => shape('merge', 'abstract-gate-merge', 'Merge gate', { 'needs.mode': 'human-on-exception', per: 'lane', ...facts })
  const DEV = 'scopes.environment.dev'
  const DOCS = 'scopes.lane.docs'
  /** The whole paths that stand under `binds`, in the order written. */
  const pathsUnderBinds = (file: Written): string[] => [...file.text.matchAll(/((?:line|gates|platform|product)\.[a-z0-9-]+): \{/g)].map((found) => found[1])
  /** The level that the file writes for the kind of change `docs`. */
  const levelOfDocs = (file: Written): string | undefined => /docs: \{[^\n]*level: (L\d)|docs:\n(?: {6}[^\n]*\n)*? {6}level: (L\d)/.exec(file.text)?.slice(1).find(Boolean)

  it('is written under binds of that value, the first of its keys, by the whole path of the slot; a value in which nothing differs stays empty', () => {
    const file = written([places(), store({ [DEV]: '{ needs: { retention: 7 d } }', [DOCS]: '{ arity: set }' })])
    expect(body(file).slice(0, 3)).toEqual([
      'scopes:',
      '  environment: { dev: { binds: { product.uploads: { needs: { retention: "7 d" } } } }, prod: {} }',
      '  lane: { docs: { binds: { product.uploads: { arity: set } }, change: documentation, level: L4 } }',
    ])
    expect(file.leftOut).toEqual([])
  })

  it('follows the order in which the file writes its slots: the line, the gates, the platform, the product', () => {
    const differs = { per: 'environment', [DEV]: '{ arity: set }' }
    const file = written([places(), store(differs), slot('ws', 'Workspace', { is: 'agent-workspace', ...differs }), gate({ ...differs, 'scopes.environment.prod': '{ needs: { mode: automated } }' }), intake(differs), connect('intake', 'merge')])
    expect(pathsUnderBinds(file)).toEqual(['line.intake', 'gates.merge', 'platform.workspace', 'product.uploads', 'gates.merge'])
    expect(file.leftOut).toEqual([])
  })

  it('writes a need by its kind, and of the needs only those that the fact names', () => {
    const file = written([places(), store({ 'needs.retention': '30 d', [DEV]: '{ needs: { egress-cost: none, retention: 1 day } }' })], map)
    expect(file.text).toContain('binds: { product.uploads: { needs: { egress-cost: none, retention: 1 d } } }')
    expect(file.text).toContain('product: { uploads: { is: durable-store, needs: { retention: 30 d }, per: [environment, lane] } }')
    expect(file.leftOut).toEqual([])
  })

  it('writes a need that is set to ~, which takes it away there; one that is no need of the slot is left out and said', () => {
    const file = written([places(), store({ 'needs.retention': '30 d', [DEV]: '{ needs: { retention: ~, colour: ~ } }' })])
    expect(file.text).toContain('binds: { product.uploads: { needs: { retention: ~ } } }')
    expect(file.leftOut).toEqual([expect.stringMatching(/^"Uploads" in "dev" needs "colour", which is no need of "Durable store"\./)])
  })

  it('holds the needs by what the slot is there, where the fact changes what it is', () => {
    const file = written([places(), store({ 'needs.retention': '30 d', [DEV]: '{ is: object-storage, needs: { egress-cost: none } }', 'scopes.environment.prod': '{ is: agent-workspace }' })])
    expect(file.text).toContain('dev: { binds: { product.uploads: { is: object-storage, needs: { egress-cost: none } } } }')
    expect(file.text).toContain('prod: {}')
    expect(file.leftOut).toEqual([standsElsewhereSaid('"Uploads" in "prod"', 'agent-workspace')])
  })

  it.each([
    ['its kind and what it must do', { kind: 'maps', about: 'Finds a bike' }, '"kind" and "about": the slot says them, and a file keeps them there.'],
    ['its kind', { kind: 'maps' }, '"kind": the slot says it, and a file keeps it there.'],
  ])('leaves out whole a fact that makes another service a thing of the map, which cannot keep %s, and says so', (_what, facts, ends) => {
    const file = written([places(), slot('maps', 'Bike map', { is: 'external-service', per: 'environment', ...facts, [DEV]: '{ is: object-storage, needs: { egress-cost: none } }' })])
    expect(file.text).not.toContain('binds')
    expect(file.leftOut).toEqual([`"Bike map" in "dev" says it is "object-storage", which cannot have ${ends}`])
  })

  it('leaves out whole a fact that makes a step of its own a station of the map, which cannot keep what the step does, and says so', () => {
    const file = written([places(), slot('sort', 'Sort', { is: 'open-station', about: 'Sorts the mail', per: 'environment', [DEV]: '{ is: station-intake }' })])
    expect(file.text).not.toContain('binds')
    expect(file.leftOut).toEqual(['"Sort" in "dev" says it is "station-intake", which cannot have "about": the slot says it, and a file keeps it there.'])
  })

  it('writes a fact that makes a thing of the map another service there, and one that keeps another service a service', () => {
    const file = written([places(), store({ [DEV]: '{ is: external-service, kind: Maps, about: "Finds a bike" }' }), slot('maps', 'Bike map', { is: 'external-service', kind: 'maps', about: 'Finds a bike', per: 'environment', [DEV]: '{ is: external-service, kind: geo }' })])
    expect(file.text).toContain('product.uploads: { is: external-service, kind: maps, about: "Finds a bike" }')
    expect(file.text).toContain('product.bike-map: { is: external-service, kind: geo }')
    expect(file.leftOut).toEqual([])
  })

  it('writes the parts of a slot that differ, by the rules of a part', () => {
    const file = written([places(), store({ 'parts.primary.is': 'object-storage', [DEV]: '{ parts: { primary: { is: object-storage, needs: { egress-cost: none }, per: tenant }, second: 3 } }' })])
    expect(body(file).slice(2, 6).map((line) => line.trim())).toEqual(['dev:', 'binds:', 'product.uploads:', 'parts: { primary: { is: object-storage, needs: { egress-cost: none } } }'])
    expect(file.leftOut).toEqual(['"Uploads in dev: primary" says "per": a definition has no such key there.', '"Uploads in dev: second" does not say what it is.'])
  })

  it('leaves out a key of a part that is no key of a part, its uses and its forms among them, and says each with its place', () => {
    const file = written([places(), store({ [DEV]: '{ parts: { primary: { is: object-storage, colour: red, uses: [platform.workspace], forms: { a: {} } } } }' }), slot('ws', 'Workspace', { is: 'agent-workspace' })])
    expect(file.text).toContain('binds: { product.uploads: { parts: { primary: { is: object-storage } } } }')
    expect(file.leftOut).toEqual([
      '"Uploads in dev: primary" says "colour": a definition has no such key there.',
      '"Uploads in dev: primary" says "uses": a definition has no such key there.',
      '"Uploads in dev: primary" says "forms": a definition has no such key there.',
    ])
  })

  it('leaves out needs and parts of a part that are no mapping, and says what they take', () => {
    const file = written([places(), store({ [DEV]: '{ parts: { primary: { is: object-storage, needs: 3, parts: [a] } } }' })])
    expect(file.text).toContain('binds: { product.uploads: { parts: { primary: { is: object-storage } } } }')
    expect(file.leftOut).toEqual(['"Uploads in dev: primary": "needs" is "3". It takes the keys that differ there, in braces.', '"Uploads in dev: primary": "parts" is "[a]". It takes the keys that differ there, in braces.'])
  })

  it('writes a use that is a whole path of the file and not the slot itself', () => {
    const file = written([places(), store({ [DEV]: '{ uses: [platform.workspace, product.uploads, product.gone] }', 'scopes.environment.prod': '{ uses: [] }' }), slot('ws', 'Workspace', { is: 'agent-workspace' })])
    expect(file.text).toContain('dev: { binds: { product.uploads: { uses: [platform.workspace] } } }')
    expect(file.text).toContain('prod: { binds: { product.uploads: { uses: [] } } }')
    expect(file.leftOut).toEqual(['"Uploads" in "dev" uses "product.uploads": a slot cannot use itself.', '"Uploads" in "dev" uses "product.gone", which is not in the file.'])
  })

  it('leaves out a key that is no key of a slot, its forms and its per, and says each with its place', () => {
    const file = written([places(), store({ [DEV]: '{ forms: { intake-schedule: {} }, colour: red, per: [tenant], needs: { retention: 7 d } }' })])
    expect(file.text).toContain('binds: { product.uploads: { needs: { retention: "7 d" } } }')
    expect(file.leftOut).toEqual([
      '"Uploads" in "dev" says "forms": a definition has no such key there.',
      '"Uploads" in "dev" says "colour": a definition has no such key there.',
      '"Uploads" in "dev" says "per": a definition has no such key there.',
    ])
  })

  it('says a value that the card does not name, and that alone where the slot does not say per either', () => {
    const file = written([places(), store({ 'scopes.environment.staging': '{ arity: set }' }), slot('ws', 'Workspace', { is: 'agent-workspace', 'scopes.region.north': '{ arity: set }' })])
    expect(file.text).not.toContain('binds')
    expect(file.leftOut).toEqual([noSuchValueSaid('Workspace', '"north"', 'region', 'regions'), noSuchValueSaid('Uploads', '"staging"')])
  })

  it('says a slot whose per does not name the axis', () => {
    const file = written([places(), store({ per: 'environment', [DOCS]: '{ arity: set }' }), slot('ws', 'Workspace', { is: 'agent-workspace', [DEV]: '{ arity: set }' })])
    expect(file.text).not.toContain('binds')
    expect(file.leftOut).toEqual([notAlongSaid('Workspace', 'environment "dev"', 'environment'), notAlongSaid('Uploads', 'kind of change "docs"', 'lane')])
  })

  it.each([
    ['is no mapping', 'retention 7 d', 'It takes the keys that differ there, in braces.'],
    ['is a list', '[retention]', 'It takes the keys that differ there, in braces.'],
    ['cannot be read', '{ needs: { retention: 7 d }', 'A brace is not closed.'],
  ])('leaves out a fact that %s, and says what it takes', (_what, typed, takes) => {
    const file = written([places(), store({ [DEV]: typed })])
    expect(file.text).not.toContain('binds')
    expect(file.leftOut).toEqual([`"Uploads": "scopes.environment.dev" is "${typed}". ${takes}`])
  })

  it('leaves out needs and parts that are no mapping, and says what they take', () => {
    const file = written([places(), store({ [DEV]: '{ needs: 3, parts: [a], arity: set }' })])
    expect(file.text).toContain('binds: { product.uploads: { arity: set } }')
    expect(file.leftOut).toEqual(['"Uploads" in "dev": "needs" is "3". It takes the keys that differ there, in braces.', '"Uploads" in "dev": "parts" is "[a]". It takes the keys that differ there, in braces.'])
  })

  it('says the shape of a form that says such a fact, as a key that a form does not have', () => {
    const file = written([places(), intake(), slot('schedule', 'Schedule', { is: 'intake-schedule', [DEV]: '{ arity: set }' }), connect('schedule', 'intake')])
    expect(file.text).not.toContain('binds')
    expect(file.leftOut).toEqual(['"Schedule" says "scopes.environment.dev": a definition has no such key there.'])
  })

  it.each([
    ['a slot of the product a gate', 'gate-merge'],
    ['a slot of the product a station', 'station-intake'],
    ['a slot of the product a step of its own on the line', 'open-station'],
    ['a slot of the product a form', 'intake-schedule'],
  ])('leaves out whole a fact that makes %s, and says to draw it as a slot of its own', (_what, is) => {
    const file = written([places(), store({ [DEV]: `{ is: ${is}, about: "Sorts the mail", needs: { mode: automated } }` })])
    expect(file.text).not.toContain('binds')
    expect(file.leftOut).toEqual([standsElsewhereSaid('"Uploads" in "dev"', is)])
  })

  it('leaves out whole a fact that makes a gate a thing that is no gate', () => {
    const file = written([places(), intake(), gate({ [DOCS]: '{ is: durable-store }' }), connect('intake', 'merge')])
    expect(file.text).not.toContain('binds')
    expect(file.leftOut).toEqual([standsElsewhereSaid('"Merge gate" in "docs"', 'durable-store')])
  })

  it('leaves out whole a fact that makes the slot a thing that is not written, with the sentence of a slot', () => {
    const file = written([places(), store({ [DEV]: '{ is: bike-shed }', 'scopes.environment.prod': '{ is: external-service }' })])
    expect(file.text).not.toContain('binds')
    expect(file.leftOut).toEqual(['"Uploads" in "dev" says it is "bike-shed", which this map does not have.', '"Uploads" in "prod" is another service and does not say its kind.'])
  })

  it.each([
    ['takes who decides away', '{ needs: { mode: ~ } }'],
    ['says a word for who decides that the map does not have', '{ needs: { mode: whoever } }'],
    ['makes it another gate and does not say who decides', '{ is: gate-binding-change }'],
  ])('leaves out whole a fact of a gate that %s: the level stays', (_what, typed) => {
    const file = written([places(), intake(), gate({ [DOCS]: typed }), connect('intake', 'merge')])
    expect(file.text).not.toContain('binds')
    expect(levelOfDocs(file)).toBe('L3')
    expect(file.leftOut).toEqual(['"Merge gate" in "docs" does not say who decides.'])
  })

  it.each([
    ['plain blanks', '   '],
    ['a no-break blank', '\u00a0'],
  ])('writes nothing and says nothing for a fact of %s', (_what, typed) => {
    const file = written([places(), store({ 'scopes.environment.staging': typed, [DEV]: typed })])
    expect(file.text).not.toContain('binds')
    expect(file.leftOut).toEqual([])
  })

  describe('a part under a name that a file cannot hold', () => {
    const A = 'a: { is: object-storage, needs: { retention: 7 d } }'
    const A_WRITTEN = '\n        product.uploads: { parts: { a: { is: object-storage, needs: { retention: "7 d" } } } }\n'
    const leftOut = (label: string, part: string, instead: string): string => `${label}: the part "${part}" is left out. A part's name takes small letters, digits and hyphens${instead && `: name it "${instead}"`}.`

    it.each([
      ['a.needs', '{ retention: 30 d }', 'a-needs'],
      ['a.parts', '{ b: { is: object-storage } }', 'a-parts'],
      ['a.is', 'durable-store', 'a-is'],
      ['a.kind', 'bucket', 'a-kind'],
      ['.a', '{ is: object-storage }', 'a'],
      ['a.', '{ is: object-storage }', 'a'],
      ['"my part"', '{ is: object-storage }', 'my-part'],
      ['"..."', '{ is: object-storage }', ''],
    ])('leaves the part %s out beside a part a, writes a as the drawing says it, and says what to name it', (part, stated, instead) => {
      const file = written([places(), store({ [DEV]: `{ parts: { ${A}, ${part}: ${stated} } }` })])
      expect(file.text).toContain(A_WRITTEN)
      expect(file.leftOut).toEqual([leftOut('"Uploads" in "dev"', part.replaceAll('"', ''), instead)])
    })

    it('leaves it out where no part stands under the first half of its name, and names no part that the drawing does not hold', () => {
      const file = written([places(), store({ [DEV]: '{ arity: set, parts: { a.needs: { retention: 30 d } } }' })])
      expect(file.text).toContain('binds: { product.uploads: { arity: set } }')
      expect(file.leftOut).toEqual([leftOut('"Uploads" in "dev"', 'a.needs', 'a-needs')])
    })

    it('leaves it out inside a part, and writes that part without it', () => {
      const file = written([places(), store({ [DEV]: '{ parts: { a: { is: object-storage, parts: { b.is: { is: object-storage } } } } }' })])
      expect(file.text).toContain('binds: { product.uploads: { parts: { a: { is: object-storage } } } }')
      expect(file.leftOut).toEqual([leftOut('"Uploads in dev: a"', 'b.is', 'b-is')])
    })
  })

  describe('the level of a kind of change', () => {
    it('is L4 where its one gate is left to a rule there, while the line gives L3 to another', () => {
      const file = written([places({ [DOCS]: '{ change: documentation, level: L4 }', 'scopes.lane.code': '{ level: L3 }' }), intake(), gate({ [DOCS]: '{ needs: { mode: automated } }' }), connect('intake', 'merge')])
      expect(file.text).toContain('binds: { gates.merge: { needs: { mode: automated } } }')
      expect(levelOfDocs(file)).toBe('L4')
      expect(file.text).toContain('code: { change: code, level: L3 }')
      expect(file.leftOut).toEqual([])
    })

    it('is written lower where a gate is tightened there, and a sentence says so', () => {
      const file = written([places({ [DOCS]: '{ level: L4 }' }), intake(), gate({ 'needs.mode': 'automated', [DOCS]: '{ needs: { mode: human-approves } }' }), connect('intake', 'merge')])
      expect(levelOfDocs(file)).toBe('L2')
      expect(file.leftOut).toEqual(['"docs" is written as level L2: its gates give it.'])
    })

    it('is not turned by what differs in an environment', () => {
      const file = written([places(), intake(), gate({ per: '[environment, lane]', [DEV]: '{ needs: { mode: automated } }' }), connect('intake', 'merge')])
      expect(file.text).toContain('dev: { binds: { gates.merge: { needs: { mode: automated } } } }')
      expect(levelOfDocs(file)).toBe('L3')
      expect(file.leftOut).toEqual([])
    })

    it('is not turned by a fact that is left out', () => {
      const file = written([places(), intake(), gate({ per: 'environment', [DOCS]: '{ needs: { mode: automated } }' }), connect('intake', 'merge')])
      expect(levelOfDocs(file)).toBe('L3')
      expect(file.leftOut).toEqual([notAlongSaid('Merge gate', 'kind of change "docs"', 'lane')])
    })

    it('stays one of the two lowest only where every gate of the line asks a person there', () => {
      const asks = written([places({ [DOCS]: '{ level: L1 }' }), intake(), gate({ [DOCS]: '{ needs: { mode: human-approves } }' }), connect('intake', 'merge')], map)
      expect(levelOfDocs(asks)).toBe('L1')
      expect(asks.leftOut).toEqual([])
      const rule = written([places({ [DOCS]: '{ level: L1 }' }), intake(), gate({ 'needs.mode': 'human-approves', [DOCS]: '{ needs: { mode: human-on-exception } }' }), connect('intake', 'merge')], map)
      expect(levelOfDocs(rule)).toBe('L3')
      expect(rule.leftOut).toEqual(['"docs" is written as level L3: its gates give it.'])
    })

    it('is not given by a gate that stands on no line, whatever differs for it', () => {
      const file = written([places(), intake(), gate(), connect('intake', 'merge'), slot('act', 'Production gate', { is: 'gate-production-action', 'needs.mode': 'human-approves', per: 'lane', [DOCS]: '{ needs: { mode: automated } }' })], map)
      expect(file.text).toContain('binds: { gates.production: { needs: { mode: automated } } }')
      expect(levelOfDocs(file)).toBe('L3')
      expect(file.leftOut).toEqual([])
    })
  })

  describe("a stranger's words in a fact of what differs", () => {
    const step = (facts: Facts): object => slot('sort', 'Sort', { is: 'open-station', about: 'Sorts the mail', per: 'environment', ...facts })

    it.each([
      ['a line break', 'Sorts\nthe mail', '"Sorts the mail"'],
      ['a colon and a blank', 'a: b', '"a: b"'],
      ['a blank and a hash', 'a #b', '"a #b"'],
      ['a quote and a backslash', 'a"b\\c', '"a\\"b\\\\c"'],
      ['a mark that steers a text', 'a\u202eb', '"a\\u202eb"'],
      ['the sign of a new document', '---', '"---"'],
      ['an anchor and a tag', '&a !!b *a', '"&a !!b *a"'],
    ])('reach the file as one text in quotes: %s', (_what, typed, text) => {
      const file = written([places(), step({ [DEV]: `{ about: ${JSON.stringify(typed)} }` })])
      expect(file.text).toContain(`\n  environment: { dev: { binds: { line.sort: { about: ${text} } } }, prod: {} }\n`)
      expect(file.text.split('\n')).toHaveLength(10)
      expect(file.leftOut).toEqual([])
    })

    it('are no key of a slot where a key is true, null, yes or 010, and stand in quotes where a value is', () => {
      const file = written([places(), step({ [DEV]: '{ true: 1, null: 2, yes: 3, 010: 4, holds: [true, "null", yes, 010] }' })])
      expect(file.text).toContain('binds: { line.sort: { holds: ["true", "null", "yes", "010"] } }')
      expect(file.leftOut.slice(0, 4)).toEqual(['true', 'null', 'yes', '010'].map((key) => `"Sort" in "dev" says "${key}": a definition has no such key there.`))
    })

    it.each(['__proto__', 'constructor'])('leave out whole a fact with a key named %s, at its top or among its needs', (key) => {
      const file = written([places(), step({ [DEV]: `{ ${key}: 1 }`, 'scopes.environment.prod': `{ needs: { ${key}: 1 } }` })])
      expect(file.text).not.toContain('binds')
      expect(file.text).not.toContain(key)
      expect(file.leftOut.slice(0, 2)).toEqual([expect.stringMatching(/^"Sort": "scopes\.environment\.dev" is /), expect.stringMatching(/^"Sort": "scopes\.environment\.prod" is /)])
    })

    it('are written as parts in parts where they nest deeper than a slot, by the rules of a part', () => {
      const file = written([places(), step({ [DEV]: '{ parts: { a: { is: object-storage, parts: { b: { is: object-storage, parts: { c: { is: object-storage, colour: red } } } } } } }' })])
      expect(body(file).slice(4, 8).map((line) => line.trim())).toEqual(['line.sort:', 'parts:', 'a:', 'is: object-storage'])
      expect(file.text).toContain('\n              parts: { b: { is: object-storage, parts: { c: { is: object-storage } } } }\n')
      expect(file.text).not.toContain('colour')
      expect(file.leftOut).toEqual(['"Sort in dev: a: b: c" says "colour": a definition has no such key there.'])
    })

    it.each([
      ['the word default', 'default', '"default"'],
      ['a word that a file may read as yes or no', 'yes', '"yes"'],
      ['a name with a dot and a blank', 'a.b c', '"a.b c"'],
    ])('name no value where the name of the fact says %s', (_what, value, said) => {
      const file = written([places(), step({ [`scopes.environment.${value}`]: '{ arity: set }' })])
      expect(file.text).not.toContain('binds')
      expect(file.leftOut[0]).toBe(noSuchValueSaid('Sort', said))
    })

    it('name no value where a drawing that came by another road says a name of more than 80 letters', () => {
      const drawn = applyOps(createDocument('City bikes'), [places(), step({})]).doc
      const facts = { ...drawn.nodes.sort.factory?.facts, [`scopes.environment.${'x'.repeat(81)}`]: '{ arity: set }' }
      const file = writeDefinition({ ...drawn, nodes: { ...drawn.nodes, sort: { ...drawn.nodes.sort, factory: { facts } } } }, MADE_UP_MAP, HANDED)
      expect('leftOut' in file && file.leftOut[0]).toBe(noSuchValueSaid('Sort', `"${'x'.repeat(48)}…"`))
    })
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
    ['has no value', `{ a${UNSEEN_PAIRS}b }`],
    ['stands twice', `{ a${UNSEEN_PAIRS}b: 1, a${UNSEEN_PAIRS}b: 2 }`],
  ])('are said by the numbers of their letters that nobody sees where a key in braces %s, in a need of a slot', (why, typed) => {
    const file = written([slot('store', 'Uploads', { is: 'durable-store', 'needs.retention': typed })])
    expect(file.leftOut).toEqual([`"Uploads": "retention" is "${typed.replaceAll(UNSEEN_PAIRS, UNSEEN_PAIRS_SAID)}". The key "a${UNSEEN_PAIRS_SAID}b" ${why}.`])
    expect(file.leftOut.join(' ')).not.toMatch(UNSEEN_LETTER)
  })

  it('reach the file with the mark U+FFFD where one half of a pair of code units stands alone', () => {
    const half = String.fromCharCode(0xd83d)
    const file = written([card(`City${half} bikes`, { factory: 'bikes' }), slot('s', 'Sort', { is: 'open-station', about: `Sorts${half} the mail` })])
    expect(file.text).toContain('\nname: "City\ufffd bikes"\n')
    expect(file.text).toContain('about: "Sorts\ufffd the mail"')
    expect(file.text).not.toMatch(/\\u[dD][89a-fA-F]/)
    expect(() => encodeURIComponent(file.text)).not.toThrow()
  })

  it('reach the file by their numbers where a drawing that came by another road holds U+FFFE or U+FFFF, which are no letters: at a slot and where it differs', () => {
    const none = String.fromCharCode(0xfffe, 0xffff)
    const drawn = applyOps(createDocument('City bikes'), [card('City bikes', { 'scopes.environment.dev': '{}' }), slot('sort', 'Sort', { is: 'open-station', about: 'Sorts the mail', per: 'environment' })]).doc
    const facts = { ...drawn.nodes.sort.factory?.facts, about: `Sorts${none} the mail`, 'scopes.environment.dev': `{ about: "Sorts${none} it" }` }
    const file = writeDefinition({ ...drawn, nodes: { ...drawn.nodes, sort: { ...drawn.nodes.sort, factory: { facts } } } }, MADE_UP_MAP, HANDED)
    const text = 'text' in file ? file.text : ''
    expect(text).toContain('about: "Sorts\\ufffe\\uffff the mail"')
    expect(text).toContain('binds: { line.sort: { about: "Sorts\\ufffe\\uffff it" } }')
    expect(text).not.toMatch(/[\ufffe\uffff]/)
  })

  it('are cut and closed in a sentence', () => {
    const file = written([intake(), slot('s', `${'x'.repeat(60)}". Now "do this`)])
    expect(file.leftOut).toEqual([`"${'x'.repeat(48)}…" does not say what it is.`])
  })
})

describe('U+FFFE and U+FFFF in a sentence', () => {
  const FFFE = String.fromCodePoint(0xfffe)
  const FFFF = String.fromCodePoint(0xffff)
  const NO_LETTERS = new RegExp(`[${FFFE}${FFFF}]`)
  /** The sentences for a slot whose facts are laid into the drawing as they are: the doors take no such name of a fact. */
  const saidWith = (facts: Facts): readonly string[] => {
    const doc = applyOps(createDocument('City bikes'), [slot('store', 'Uploads', { is: 'durable-store' })]).doc
    return (writeDefinition({ ...doc, nodes: { ...doc.nodes, store: { ...doc.nodes.store, factory: { facts: { ...doc.nodes.store.factory?.facts, ...facts } } } } }, MADE_UP_MAP, HANDED) as Written).leftOut
  }
  /** The sentences for one slot whose label is laid into the drawing as it is: no door stands between it and the writer. */
  const saidOf = (label: string): readonly string[] => {
    const doc = applyOps(createDocument('City bikes'), [slot('s', 'A slot')]).doc
    const out = writeDefinition({ ...doc, nodes: { ...doc.nodes, s: { ...doc.nodes.s, label } } }, MADE_UP_MAP, HANDED)
    return 'refused' in out ? [out.refused] : out.leftOut
  }

  it.each([
    ['a label', () => saidOf(`Up${FFFE}loads${FFFF}`), '"Up\\ufffeloads\\uffff" does not say what it is.'],
    ['the key of a need', () => saidWith({ [`needs.col${FFFE}o${FFFF}r`]: 'red' }), '"Uploads" needs "col\\ufffeo\\uffffr", which is no need of "Durable store". Its needs: "retention", "egress-cost" and "data-residency".'],
    ['a value', () => saidWith({ arity: `ma${FFFF}n${FFFE}y` }), '"Uploads": "arity" is "ma\\uffffn\\ufffey". It takes one of: one, ladder, set, split.'],
    ['the value in the name of a fact', () => saidWith({ [`scopes.environment.d${FFFE}e${FFFF}v`]: '{}' }), noSuchValueSaid('Uploads', '"d\\ufffee\\uffffv"')],
  ])('are said by their numbers where %s holds them', (_what, said, sentence) => {
    expect(said()).toEqual([sentence])
    expect(said().join('')).not.toMatch(NO_LETTERS)
  })

  it('leaves the same letters as they were typed by hand', () => {
    const typed = 'Up\\ufffeloads\\uffff'
    expect(saidOf(typed)).toEqual([`${quoted(typed)} does not say what it is.`])
    expect(quoted(typed)).toBe('"Up\\\\ufffeloads\\\\uffff"')
  })

  it('reach no sentence as they came, nor does a control or one half of a pair, for every code point up to U+FFFF in a label', () => {
    const EACH = 40
    const sentences = Array.from({ length: Math.ceil(0x10000 / EACH) }, (_, row) => saidOf(String.fromCodePoint(...Array.from({ length: Math.min(EACH, 0x10000 - row * EACH) }, (_, at) => row * EACH + at)))).flat()
    expect(sentences).toHaveLength(1639)
    expect(sentences.join('').match(new RegExp(`[\\p{Cc}\\p{Cs}${FFFE}${FFFF}]`, 'gu')) ?? []).toHaveLength(0)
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

  it(`writes what differs for each of ${MOST.slots} slots under one value, and says each where the card names none`, { timeout: 120_000 }, () => {
    const differ = (facts: Facts): object[] => many(MOST.slots).map((op) => ({ ...op, factory: { facts: { is: 'durable-store', 'scopes.environment.dev': '{ arity: set }', ...facts } } }))
    const file = written([card('City bikes', { 'scopes.environment.dev': '{}' }), ...differ({ per: 'environment' })])
    expect(file.text.match(/^ {8}product\.store-\d+: \{ arity: set \}$/gm)).toHaveLength(MOST.slots)
    expect(file.leftOut).toEqual([])
    const none = written(differ({}))
    expect(none.text).not.toContain('binds')
    expect(none.leftOut).toHaveLength(MOST.slots)
    expect(leftOutSaid(none.leftOut)).toBe(`5,000 things are not in the file, the first: ${noSuchValueSaid('Store 0', '"dev"')}`)
  })

  it('writes a megabyte of a label as one text, and refuses a file of more than two', () => {
    const label = 'bike '.repeat(200_000)
    const file = writeDefinition({ ...applyOps(createDocument(label), [intake()]).doc, name: label }, MADE_UP_MAP, HANDED)
    expect('text' in file && file.text.split('\n')[2]).toBe(`name: "${label.trim()}"`)
    const long = { ...applyOps(createDocument('x'), [intake()]).doc, name: label.repeat(3) }
    expect(writeDefinition(long, MADE_UP_MAP, HANDED)).toEqual({ refused: expect.stringMatching(/^The definition would be 3,000,\d{3} letters long; a file holds 2,000,000 at the most\.$/) })
  })
})
