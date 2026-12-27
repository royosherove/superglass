import { beforeAll, describe, expect, it } from 'vitest'
import { quoted } from '../api/labelSaid'
import { applyOps } from '../api/ops'
import { inReadingOrder } from '../factory/engine/readingOrder'
import { createDocument } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { FIRST_DRAWING } from './kept/firstDrawing'
import { SECOND_DRAWING } from './kept/secondDrawing'
import { loadMap } from './map'
import type { DefinitionMap } from './map'
import { MADE_UP_MAP, madeDrawing, madeScopedDrawing, seeded } from './testing'
import { isSlot } from './words'
import { writeDefinition } from './write'
import type { Written } from './write'

/** The writer says for each sentence of what is left out the one slot that it is about: by the id, never by the words. */

type Facts = Record<string, string>
const HANDED = { say: quoted, inReadingOrder }
let step = 0
const shape = (id: string, concept: string, label: string, facts: Facts = {}): object => ({ op: 'addShape', id, concept, label, position: { x: 300 * step++, z: 0 }, factory: { facts } })
const slot = (id: string, label: string, facts: Facts = {}): object => shape(id, 'abstract-slot', label, facts)
const connect = (from: string, to: string): object => ({ op: 'connect', from, to })
const drawn = (ops: readonly object[]): ArchDocument => applyOps(createDocument('Yard'), ops).doc
function writtenOf(doc: ArchDocument, map: DefinitionMap = MADE_UP_MAP): Written {
  const out = writeDefinition(doc, map, HANDED)
  if ('refused' in out) throw new Error(out.refused)
  return out
}

/** A label of 60 letters, which a sentence cuts, and one with a mark that nobody sees. */
const SIXTY = 'Ledger of the parcels that wait by the harbour gate at night'
const UNSEEN_MARK = `Quay${String.fromCodePoint(8238)}side`

/** A yard that makes every kind of sentence at least once. */
const YARD: readonly object[] = [
  shape('card', 'abstract-definition', 'Parcel yard', { 'scopes.environment.dev': '{}', revision: 'soon' }),
  shape('card2', 'abstract-definition', 'Second yard'),
  shape('desk', 'abstract-station-intake', 'Desk'),
  slot('twinA', 'Twin'),
  slot('twinB', 'Twin'),
  slot('shedA', 'Shed', { is: 'durable-store', 'needs.colour': 'red', uses: 'platform.nowhere' }),
  slot('shedB', 'Shed', { is: 'durable-store', arity: 'several', 'scopes.environment.dev': '{}', 'scopes.environment.prod': '{}' }),
  slot('vault', 'Vault', { is: 'durable-store', per: 'environment', 'scopes.environment.dev': '{ colour: red }' }),
  slot('long', SIXTY),
  slot('unseen', UNSEEN_MARK),
  slot('rota', 'Rota', { is: 'intake-schedule' }),
  slot('rota2', 'Rota two', { is: 'intake-schedule', about: 'A second rota.' }),
  slot('rota3', 'Rota three', { is: 'intake-schedule' }),
  slot('signoff', 'Sign-off', { is: 'gate-merge', 'needs.mode': 'automated' }),
  slot('weigh', 'Weighbridge', { is: 'gate-merge', 'needs.mode': 'human-on-exception', 'needs.exception-rule': '[{ when: fog }, { when: open-incident }, { when: no-way-back }, { when: change-risk }]' }),
  slot('bench', 'Bench', { is: 'agent-workspace' }),
  { op: 'addShape', id: 'plain', label: 'A plain box', position: { x: 0, z: 900 } },
  { op: 'addShape', id: 'watch', label: 'Tide watch', position: { x: 300, z: 900 }, factory: { facts: { check: 'evidence-fresh' } } },
  connect('rota2', 'desk'),
  connect('rota3', 'desk'),
  connect('shedA', 'twinA'),
  connect('bench', 'desk'),
]

/** Every sentence of the yard in the order of the writer, each with the slot that it is about; nothing for a sentence about no slot. */
const YARD_SAID: readonly (readonly [about: string | null, sentence: string])[] = [
  ['twinA', '"Twin" does not say what it is.'],
  ['twinB', '"Twin" does not say what it is.'],
  ['shedB', 'Two slots under "product" are named "Shed": the second is written "shed-2".'],
  ['long', '"Ledger of the parcels that wait by the harbour g…" does not say what it is.'],
  ['unseen', '"Quay\\u202eside" does not say what it is.'],
  ['rota', '"Rota" is a form: draw a connector from it into its station.'],
  ['rota3', '"Rota three" is a form that "Desk" has already: the second is not in the file.'],
  ['signoff', '"Sign-off" is not joined into the line.'],
  ['weigh', '"Weighbridge" is not joined into the line.'],
  ['rota2', '"Rota two" says "about": a definition has no such key there.'],
  ['shedA', '"Shed" needs "colour", which is no need of "Durable store". Its needs: "retention", "egress-cost" and "data-residency".'],
  ['shedB', '"Shed": "arity" is "several". It takes one of: one, ladder, set, split.'],
  ['weigh', '"Weighbridge": "exception-rule" leaves out "fog": a file knows no such condition.'],
  ['weigh', '"Weighbridge": "exception-rule" leaves out "no-way-back": a "Merge gate" does not read it.'],
  ['weigh', '"Weighbridge": "exception-rule" leaves out "change-risk": it takes the key "at-least" alone.'],
  ['shedB', '"Shed" says what differs in the environment "dev": add "environment" to its fact "per".'],
  ['vault', '"Vault" in "dev" says "colour": a definition has no such key there.'],
  [null, '"Tide watch" does not say what happens when it breaks.'],
  ['shedA', '"Shed" uses "Twin", which is not in the file.'],
  ['bench', '"Bench" points at "Desk": turn the connector round if "Desk" uses it.'],
  ['shedA', '"Shed" uses "platform.nowhere", which is not in the file.'],
  ['shedB', '"Shed": "prod" is no environment of this definition: the card names its environments.'],
  [null, '"Parcel yard": "revision" is "soon". It takes a whole number from 1 to 999,999,999,999,999.'],
  [null, '2 cards stand on this drawing: the file follows "Parcel yard".'],
  [null, '1 shape is no slot and is not in the file.'],
]

const YARD_FILE = [
  'definition: 1',
  'factory: parcel-yard',
  'name: "Parcel yard"',
  'map: made-up',
  'revision: 1',
  'scopes: { environment: { dev: {} } }',
  'line: [{ station: desk, is: station-intake, forms: { intake-schedule: {} } }]',
  'gates:',
  '  sign-off: { is: gate-merge, needs: { mode: automated } }',
  '  weighbridge:',
  '    is: gate-merge',
  '    needs: { mode: human-on-exception, exception-rule: [{ when: open-incident }] }',
  'platform: { bench: { is: agent-workspace, uses: [line.desk] } }',
  'product:',
  '  shed: { is: durable-store }',
  '  shed-2: { is: durable-store }',
  '  vault: { is: durable-store, per: [environment] }',
  '',
].join('\n')

/** The sentences that stand under one slot, in the order of the writer; under `null` those about no slot. */
const under = (file: Written, about: string | null): string[] => file.leftOut.filter((_, place) => file.leftOutAbout[place] === about)

let map: DefinitionMap
beforeAll(async () => {
  map = await loadMap()
})

describe('the yard that makes every kind of sentence', () => {
  const file = writtenOf(drawn(YARD))

  it('is written to the letter, with its sentences to the letter and in their order', () => {
    expect(file.text).toBe(YARD_FILE)
    expect(file.leftOut).toEqual(YARD_SAID.map(([, sentence]) => sentence))
  })

  it('names for each sentence, by its place, the one slot that it is about, or none', () => {
    expect(file.leftOutAbout).toEqual(YARD_SAID.map(([about]) => about))
  })

  it('gives two slots of one label that do not say what they are one sentence each, each under its own id', () => {
    expect(under(file, 'twinA')).toEqual(['"Twin" does not say what it is.'])
    expect(under(file, 'twinB')).toEqual(['"Twin" does not say what it is.'])
  })

  it('finds by its id a slot whose label a sentence cuts, and one whose label holds a mark that nobody sees', () => {
    expect(SIXTY).toHaveLength(60)
    expect(under(file, 'long')).toEqual(['"Ledger of the parcels that wait by the harbour g…" does not say what it is.'])
    expect(under(file, 'unseen')).toEqual(['"Quay\\u202eside" does not say what it is.'])
  })

  it('lays what a connector says under the slot that it leaves, and never under the slot that it enters', () => {
    expect(under(file, 'bench')).toEqual(['"Bench" points at "Desk": turn the connector round if "Desk" uses it.'])
    expect(under(file, 'desk')).toEqual([])
    expect(under(file, 'shedA')).toContain('"Shed" uses "Twin", which is not in the file.')
    expect(under(file, 'twinA')).not.toContain('"Shed" uses "Twin", which is not in the file.')
  })

  it('says of the card, of a standing check and of the shapes that are no slots that they are about no slot', () => {
    expect(under(file, null)).toEqual([
      '"Tide watch" does not say what happens when it breaks.',
      '"Parcel yard": "revision" is "soon". It takes a whole number from 1 to 999,999,999,999,999.',
      '2 cards stand on this drawing: the file follows "Parcel yard".',
      '1 shape is no slot and is not in the file.',
    ])
    for (const none of ['card', 'card2', 'watch', 'plain']) expect(under(file, none)).toEqual([])
  })
})

describe('a fact that is no text', () => {
  /** The yard with one fact laid into a shape as no door of the app lets it in. */
  const laid = (id: string, fact: string): Written => {
    const doc = drawn(YARD)
    const facts = { ...doc.nodes[id].factory?.facts, [fact]: 7 }
    return writtenOf({ ...doc, nodes: { ...doc.nodes, [id]: { ...doc.nodes[id], factory: { facts: facts as unknown as Facts } } } })
  }

  it('is said under its slot', () => {
    expect(under(laid('vault', 'arity'), 'vault')).toContain('"Vault": "arity" is no text. A fact takes one line of text.')
  })

  it.each([
    ['the card', 'card', 'prefer', '"Parcel yard": "prefer" is no text. A fact takes one line of text.'],
    ['a standing check', 'watch', 'every', '"Tide watch": "every" is no text. A fact takes one line of text.'],
  ])('of %s is about no slot', (_, id, fact, sentence) => {
    const file = laid(id, fact)
    expect(under(file, null)).toContain(sentence)
    expect(under(file, id)).toEqual([])
  })
})

describe('every drawing', () => {
  /** The ids of the slots of a drawing. */
  const slotsOf = (doc: ArchDocument): Set<string> => new Set(Object.values(doc.nodes).flatMap((node) => (isSlot(node) ? node.id : [])))
  const holds = (doc: ArchDocument, file: Written): void => {
    expect(file.leftOutAbout).toHaveLength(file.leftOut.length)
    const slots = slotsOf(doc)
    for (const about of file.leftOutAbout) expect(about === null || slots.has(about)).toBe(true)
    const bySlot = [...new Set(file.leftOutAbout)].flatMap((about) => under(file, about))
    expect(bySlot.toSorted()).toEqual(file.leftOut.toSorted())
  }

  it('names every place of its sentences once: the sentences by slot and those about none are its sentences, none twice, none lost', () => {
    holds(drawn(YARD), writtenOf(drawn(YARD)))
    for (const kept of [FIRST_DRAWING, SECOND_DRAWING]) {
      const doc = applyOps(createDocument('Untitled diagram'), kept).doc
      holds(doc, writtenOf(doc, map))
    }
  })

  it.each([
    ['of made-up slots', madeDrawing],
    ['of made-up slots that differ by place', madeScopedDrawing],
  ])('%s holds the same, whatever it says', (_, make) => {
    let sentences = 0
    for (let seed = 1; seed <= 120; seed++) {
      const doc = drawn(make(seeded(seed)))
      const file = writeDefinition(doc, MADE_UP_MAP, HANDED)
      if ('refused' in file) continue
      holds(doc, file)
      sentences += file.leftOut.length
    }
    expect(sentences).toBeGreaterThan(0)
  })
})
