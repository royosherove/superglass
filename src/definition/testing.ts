import { NEED_TYPE, PART } from './map'
import type { DefinitionMap, Need } from './map'
import type { Line, Pair } from './oneLine'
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

/** The two needs of a gate of the made-up map: who decides, and the rule that says when a person is asked. */
const GATE_NEEDS: readonly Need[] = [
  { key: 'mode', name: 'Who decides', stated: 'a person, a person on exception, or a rule' },
  { key: 'exception-rule', name: 'When a person is asked', stated: 'a list of named conditions', type: NEED_TYPE.conditions },
]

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
      { when: 'slot-is', at: ['gate-binding-change', 'gate-merge'], values: [{ key: 'any-of', kind: 'slots' }] },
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
    'gate-merge': { name: 'Merge gate', part: PART.gate, block: BLOCK.gates, shape: 'abstract-gate-merge', needs: GATE_NEEDS },
    'gate-binding-change': { name: 'Binding-change gate', part: PART.gate, block: BLOCK.gates, shape: 'abstract-gate-binding-change', needs: GATE_NEEDS },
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

/** Numbers from 0 up to 1 that are the same for the same seed, for rows that make their own inputs. */
export function seeded(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let mixed = Math.imul(state ^ (state >>> 15), state | 1)
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61)
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296
  }
}

/** One of these, by the next number. */
export const oneOf = <Item>(random: () => number, items: readonly Item[]): Item => items[Math.floor(random() * items.length)]

const LINE_BREAK_SIGN = String.fromCharCode(10)
/** Texts of every kind that a file writes: bare words, flags, counts and amounts, words that a reader would turn, signs of the form, blanks at the ends, nothing, a wide text, a line break, a letter that nobody sees and one half of a pair. */
const MADE_TEXTS: readonly string[] = [
  'intake',
  'max-wait',
  '5 min',
  '0.5 USD per GB',
  'true',
  '12',
  'on',
  'null',
  '~',
  'a: b',
  '# c',
  'd #e',
  ' pad ',
  '',
  'x'.repeat(120),
  `line${LINE_BREAK_SIGN}break`,
  `hid${String.fromCharCode(0x200b)}den`,
  `half${String.fromCharCode(0xd83d)}`,
  'constructor',
  '__proto__',
  'a.b+c',
  "it's",
  '"q"',
  '- dash',
  '[x]',
  '{y}',
  '&a',
  '*b',
  '!c',
  '| d',
  `caf${String.fromCharCode(0xe9)}`,
]
/** Keys: plain words, and words that stand in quotes. None is empty and none holds half a pair. */
const MADE_KEYS: readonly string[] = MADE_TEXTS.filter((text) => text !== '' && !text.startsWith('half'))

/** A made-up value: nothing, a text, a list or a mapping, to `depth` levels at the most. */
export function madeLine(random: () => number, depth: number): Line {
  const pick = random()
  if (pick < 0.1) return { kind: 'nothing' }
  if (pick < 0.55 || depth === 0) return { kind: 'text', text: oneOf(random, MADE_TEXTS), quoted: random() < 0.3 }
  const count = Math.floor(random() * 5)
  if (pick < 0.75) return { kind: 'list', items: Array.from({ length: count }, () => madeLine(random, depth - 1)) }
  return { kind: 'mapping', pairs: madePairs(random, count, depth - 1) }
}

/** Made-up pairs under keys that differ. */
export function madePairs(random: () => number, count: number, depth: number): Pair[] {
  const keys = new Set(Array.from({ length: count }, () => oneOf(random, MADE_KEYS)))
  return [...keys].map((key): Pair => [key, madeLine(random, depth)])
}

/**
 * A made-up drawing of the made-up map, as the operations that make it: a card or none, one to three stations
 * with a gate between two of them or none, a form, parts of the platform, and slots of the product with needs,
 * parts and what they use.
 */
export function madeDrawing(random: () => number): object[] {
  const ops: object[] = []
  const some = (chance: number): boolean => random() < chance
  let east = 0
  const shape = (id: string, concept: string, label: string, z: number, facts: Record<string, string> = {}): string => {
    ops.push({ op: 'addShape', id, concept, label, position: { x: 300 * east++, z }, factory: { facts } })
    return id
  }
  const connect = (from: string, to: string, role?: 'uses'): void => {
    ops.push({ op: 'connect', from, to, ...(role ? { factory: { role } } : {}) })
  }
  if (some(0.7)) shape('card', 'abstract-definition', oneOf(random, ['Definition', 'Parcel desk', 'Night shift']), -300, some(0.3) ? { revision: '4' } : {})
  const platform = Array.from({ length: Math.floor(random() * 3) }, (_, at) => shape(`p${at}`, 'abstract-slot', oneOf(random, ['Workspace', 'Desk', 'Bench']), 600, { is: 'agent-workspace' }))
  const line = [shape('intake', 'abstract-station-intake', 'Intake', 0, some(0.5) ? { 'needs.data-residency': oneOf(random, ['eu', 'none']) } : {})]
  if (some(0.5)) line.push(shape('merge', 'abstract-gate-merge', 'Merge gate', 0, { 'needs.mode': oneOf(random, ['human-approves', 'human-on-exception', 'automated']) }))
  for (const label of ['Pack', 'Weigh'].slice(0, Math.floor(random() * 3))) line.push(shape(label.toLowerCase(), 'abstract-slot', label, 0, { is: 'open-station', about: `${label}s the parcel.` }))
  line.slice(1).forEach((to, at) => connect(line[at], to))
  if (some(0.6)) connect(shape('schedule', 'abstract-slot', 'Schedule', 300, { is: 'intake-schedule', ...(some(0.5) ? { admit: 'On a weekday.' } : {}) }), 'intake')
  if (platform.length > 0 && some(0.7)) connect(oneOf(random, line), platform[0], 'uses')
  if (some(0.7)) {
    const parts = some(0.6)
    const store = shape('uploads', 'abstract-slot', 'Uploads', 900, {
      is: 'durable-store',
      ...(some(0.5) ? { 'needs.retention': '30 d' } : {}),
      ...(parts ? { 'parts.files.is': 'object-storage', 'parts.files.needs.egress-cost': oneOf(random, ['0.1 USD per GB', 'none']) } : {}),
      ...(parts && some(0.5) ? { uses: '[product.uploads.files]' } : {}),
      ...(some(0.3) ? { arity: 'set' } : {}),
    })
    if (platform.length > 1 && some(0.5)) connect(store, platform[1], 'uses')
  }
  if (some(0.5)) shape('relay', 'abstract-slot', 'Mail relay', 900, { is: 'external-service', kind: 'mail-relay', about: 'Sends the mail.' })
  return ops
}

/**
 * A made-up drawing of the made-up map with what a file holds beyond its slots, as the operations that make it: a
 * card that names values of axes, a need for every slot and what is preferred; a gate and a slot of the product
 * that differ along an axis and state what differs there; and standing checks, one of each check of the map.
 */
export function madeScopedDrawing(random: () => number): object[] {
  const ops: object[] = []
  const some = (chance: number): boolean => random() < chance
  let east = 0
  const shape = (id: string, concept: string, label: string, z: number, facts: Record<string, string>): void => {
    ops.push({ op: 'addShape', id, concept, label, position: { x: 300 * east++, z }, factory: { facts } })
  }
  const environment = oneOf(random, ['dev', 'staging', 'night-shift'])
  const lane = oneOf(random, ['docs', 'mending'])
  const [laned, forAll, differs] = [some(0.7), some(0.6), some(0.7)]
  shape('card', 'abstract-definition', oneOf(random, ['Parcel desk', 'Night shift']), -300, {
    [`scopes.environment.${environment}`]: '{}',
    ...(some(0.4) ? { 'scopes.region.north': '{}' } : {}),
    ...(laned ? { [`scopes.lane.${lane}`]: `{ change: ${oneOf(random, ['documentation', 'small-repair'])} }` } : {}),
    ...(forAll ? { 'constraints.data-residency': oneOf(random, ['eu', 'none']) } : {}),
    ...(some(0.5) ? { prefer: 'data-residency' } : {}),
  })
  shape('intake', 'abstract-station-intake', 'Intake', 0, {})
  shape('merge', 'abstract-gate-merge', 'Merge gate', 0, { 'needs.mode': 'human-on-exception', ...(laned ? { per: 'lane', [`scopes.lane.${lane}`]: '{ needs: { mode: automated } }' } : {}) })
  shape('pack', 'abstract-slot', 'Pack', 0, { is: 'open-station', about: 'Packs the parcel.' })
  ops.push({ op: 'connect', from: 'intake', to: 'merge' }, { op: 'connect', from: 'merge', to: 'pack' })
  shape('uploads', 'abstract-slot', 'Uploads', 900, {
    is: 'durable-store',
    'needs.retention': '30 d',
    holds: 'parcel-data',
    ...(differs ? { per: 'environment', [`scopes.environment.${environment}`]: `{ needs: { retention: ${oneOf(random, ['60 d', '7 d'])} } }` } : {}),
  })
  if (some(0.5)) shape('binding', 'abstract-gate-binding-change', 'Binding gate', 300, { 'needs.mode': 'human-approves' })
  const check = (label: string, facts: Record<string, string>): void => {
    if (some(0.7)) shape(label.toLowerCase().replaceAll(' ', '-'), 'abstract-slot', label, 1200, { ...facts, ...(some(0.3) ? { about: `${label}, at all times.` } : {}) })
  }
  check('Gate holds', { check: 'gate-not-looser', 'on-break': 'refuse' })
  check('A person decides', { check: 'person-decides', 'with.when': '[no-way-back, open-incident]', 'on-break': 'refuse' })
  check('Tried first', { check: 'tried-as', 'with.slots': '[product.uploads, line]', 'with.kinds': 'canary', 'on-break': 'propose' })
  check('Fresh evidence', { check: 'evidence-fresh', 'with.max-age': '90 d', 'with.environment': environment, every: '1 d', 'on-break': 'propose' })
  if (forAll) check('Kept inside', { check: 'bound-inside', 'with.boundary': 'data-residency', 'with.holds': 'parcel-data', 'on-break': 'stop' })
  check('Evidence held', { check: 'evidence-held', 'with.holds': 'parcel-data', 'on-break': 'propose-and-page' })
  check('Releases hold', { check: 'releases-hold', 'with.failed-max': '3', 'with.needs': '[retention]', every: '12 h', 'on-break': 'stop' })
  return ops
}
