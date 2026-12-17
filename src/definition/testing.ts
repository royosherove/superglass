import { PART } from './map'
import type { DefinitionMap } from './map'
import { BLOCK, OPEN } from './words'

/** Seven marks that nobody sees, each of two halves (the selectors of a variant U+E0100 to U+E0106), and how a sentence says them: each half by its number. */
export const UNSEEN_PAIRS = String.fromCodePoint(0xe0100, 0xe0101, 0xe0102, 0xe0103, 0xe0104, 0xe0105, 0xe0106)
export const UNSEEN_PAIRS_SAID = Array.from(UNSEEN_PAIRS, (letter) => `\\u${letter.charCodeAt(0).toString(16)}\\u${letter.charCodeAt(1).toString(16)}`).join('')
/** Any letter that nobody sees: a control, a mark that steers a text, a line or a paragraph mark. */
export const UNSEEN_LETTER = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u

/**
 * Three sentences of the writer that tell a person what to do, each spelled here once for the rows that hold it.
 * A label is put in quotes; a value, a place and a name with its place come as the sentence says them.
 */
export const noSuchValueSaid = (label: string, value: string, one = 'environment', many = 'environments'): string => `"${label}": ${value} is no ${one} of this definition: the card names its ${many}.`
export const notAlongSaid = (label: string, place: string, word: string): string => `"${label}" says what differs in the ${place}: add "${word}" to its fact "per".`
export const standsElsewhereSaid = (name: string, is: string): string => `${name} says it is "${is}", which belongs in another part of the file: draw it as a slot of its own.`

/** A small made-up map for the tests of this folder: a station with a form, two gates, a part of the platform, and one of the product that is made of a capability; the station and the gates with a shape; and a standing check for each kind of value. */
export const MADE_UP_MAP: DefinitionMap = {
  map: 'made-up',
  made: '2026-01-01',
  open: Object.values(OPEN),
  form: {
    units: { time: ['h', 'd'], money: ['USD'], share: ['percent'], size: ['GB'] },
    levels: ['L2', 'L3', 'L4'],
    levelOfMode: { 'human-approves': 'L2', 'human-on-exception': 'L3', automated: 'L4' },
    kinds: { level: 'low, medium or high', time: 'an amount of time: 90 d', count: 'a whole number' },
    conditions: [
      { when: 'change-risk', at: ['gate-merge'], values: [{ key: 'at-least', kind: 'level' }] },
      { when: 'no-way-back', at: ['gate-binding-change'], values: [] },
      { when: 'open-incident', at: [], values: [] },
    ],
    checks: [
      { check: 'gate-not-looser', finds: 'files', with: [] },
      { check: 'person-decides', finds: 'files', with: [{ key: 'when', kind: 'conditions' }] },
      { check: 'tried-as', finds: 'files', with: [{ key: 'slots', kind: 'slots' }, { key: 'kinds', kind: 'trials' }] },
      { check: 'evidence-fresh', finds: 'drift', with: [{ key: 'max-age', kind: 'time' }, { key: 'environment', kind: 'axis-value' }] },
      { check: 'bound-inside', finds: 'drift', with: [{ key: 'boundary', kind: 'boundary' }, { key: 'holds', kind: 'class' }] },
      { check: 'evidence-held', finds: 'drift', with: [{ key: 'holds', kind: 'class' }] },
      { check: 'releases-hold', finds: 'performance', with: [{ key: 'failed-max', kind: 'count' }, { key: 'needs', kind: 'dimensions' }] },
    ],
    moves: ['replace'],
    trials: ['canary'],
  },
  providerList: [{ key: 'model-family', name: 'Model family' }],
  ids: [],
  shared: [{ key: 'data-residency', name: 'Data residency', stated: 'a jurisdiction, or none' }],
  is: {
    'station-intake': { name: 'Intake station', part: PART.station, block: BLOCK.line, shape: 'abstract-station-intake', forms: ['intake-schedule'] },
    'intake-schedule': { name: 'Intake: schedule', part: PART.form, of: 'station-intake' },
    'gate-merge': { name: 'Merge gate', part: PART.gate, block: BLOCK.gates, shape: 'abstract-gate-merge', needs: [{ key: 'mode', name: 'Who decides', stated: 'a person, a person on exception, or a rule' }] },
    'gate-binding-change': { name: 'Binding-change gate', part: PART.gate, block: BLOCK.gates, shape: 'abstract-gate-binding-change', needs: [{ key: 'mode', name: 'Who decides', stated: 'a person, a person on exception, or a rule' }] },
    'agent-workspace': { name: 'Agent workspace', part: PART.abstraction, block: BLOCK.platform },
    'durable-store': {
      name: 'Durable store',
      part: PART.abstraction,
      block: BLOCK.product,
      needs: [{ key: 'retention', name: 'Retention', stated: 'such as 30 d: days a deleted version stays', example: '30 d' }],
      composes: ['object-storage'],
    },
    'object-storage': {
      name: 'Object storage',
      part: PART.capability,
      block: BLOCK.product,
      needs: [
        { key: 'retention', name: 'Retention', stated: 'such as 30 d (days)', example: '30 d' },
        { key: 'egress-cost', name: 'Egress cost', stated: 'such as 0.1 USD per GB, or none', example: '0.1 USD per GB' },
        { key: 'data-residency', name: 'Where the data lies', stated: 'a jurisdiction' },
      ],
    },
  },
}
