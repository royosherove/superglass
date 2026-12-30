import type { NodeItem } from '../model/types'
import { CARD_SHAPE, PACK_PREFIX, entryOf, isOfShape } from './map'
import type { DefinitionMap } from './map'

/**
 * Every word of a definition file, each spelled here and nowhere else: its keys, the values that are words of
 * the form, and the names of the facts that carry them on a drawing. A key of the file is a fact of the shape
 * under the same name, so a fact's name is read from its key. Whoever writes the file, reads it or shows it asks
 * here: the code's own name for a word stays when the form spells it another way.
 *
 * And what a slot is on a drawing: which shapes are slots, what a slot is, its key and its block.
 */

/** The keys of the head, in the order the file writes them. */
export const HEAD = {
  definition: 'definition',
  factory: 'factory',
  name: 'name',
  map: 'map',
  revision: 'revision',
  constraints: 'constraints',
  prefer: 'prefer',
  scopes: 'scopes',
  line: 'line',
  gates: 'gates',
  platform: 'platform',
  product: 'product',
  invariants: 'invariants',
} as const

/** An item of the line names a station, with the keys of its slot beside it, or a gate that stands between two stations. */
export const ITEM = { station: 'station', gate: 'gate' } as const

/** The keys of a slot, in the order the file writes them. */
export const SLOT = {
  is: 'is',
  kind: 'kind',
  about: 'about',
  needs: 'needs',
  prefer: 'prefer',
  arity: 'arity',
  per: 'per',
  forms: 'forms',
  parts: 'parts',
  without: 'without',
  uses: 'uses',
  holds: 'holds',
} as const

/** The keys of a form of a station. */
export const FORM = { admit: 'admit', about: 'about' } as const

/** How many may fill a slot. */
export const ARITY = { one: 'one', ladder: 'ladder', set: 'set', split: 'split' } as const
export type Arity = (typeof ARITY)[keyof typeof ARITY]

/** The axes of a scope: along what the thing that fills a slot may differ. */
export const AXIS = { environment: 'environment', lane: 'lane', tenant: 'tenant', region: 'region' } as const
export type Axis = (typeof AXIS)[keyof typeof AXIS]

/** What a slot says it `is` where the map names nothing for it: a service of the product's own, a step of the line. */
export const OPEN = { externalService: 'external-service', openStation: 'open-station' } as const

/** The two needs of a gate that are asked by name: who decides at the most, and when a person is asked. */
export const GATE_NEED = { mode: 'mode', exceptionRule: 'exception-rule' } as const

/** Who decides at a gate, from the least that is left to a rule to the most. */
export const MODE = { humanApproves: 'human-approves', humanOnException: 'human-on-exception', automated: 'automated' } as const
export type Mode = (typeof MODE)[keyof typeof MODE]

/** The keys of a value of a scope: what it states differently, slot by slot, and for a lane the kind of change it carries and its level. */
export const SCOPE = { binds: 'binds', change: 'change', level: 'level' } as const

/** The keys of an invariant, a named check that a machine runs, in the order the file writes them. */
export const INVARIANT = { id: 'id', check: 'check', with: 'with', every: 'every', onBreak: 'on-break', about: 'about' } as const

/** The blocks that slots are written under: each is that key of the head. */
export const BLOCK = { line: HEAD.line, gates: HEAD.gates, platform: HEAD.platform, product: HEAD.product } as const
export type Block = (typeof BLOCK)[keyof typeof BLOCK]

/** The facts of a slot's shape: its keys that are said and not drawn, what lets the work of a form in, and the slot's key where its label is another word. */
export const FACT = {
  is: SLOT.is,
  kind: SLOT.kind,
  about: SLOT.about,
  arity: SLOT.arity,
  per: SLOT.per,
  prefer: SLOT.prefer,
  holds: SLOT.holds,
  without: SLOT.without,
  admit: FORM.admit,
  key: 'key',
} as const

/** The facts of the card, the shape that stands for the head: the head's keys that are said, and what of a file the drawing does not show. */
export const CARD_FACT = { factory: HEAD.factory, map: HEAD.map, revision: HEAD.revision, prefer: HEAD.prefer, leftOut: 'left-out' } as const

/** The facts of a standing check's shape: which check it is, how often it runs, what happens when it breaks, its sentence for people, and its id where its label is another word. */
export const CHECK_FACT = { id: INVARIANT.id, check: INVARIANT.check, every: INVARIANT.every, onBreak: INVARIANT.onBreak, about: INVARIANT.about } as const

/** What happens when a standing check breaks: the change is turned down, a mend is proposed, the same and a person is paged, or new work stops. */
export const ON_BREAK = { refuse: 'refuse', propose: 'propose', proposeAndPage: 'propose-and-page', stop: 'stop' } as const

/** What a check finds where a change is at hand to turn down: such a check alone may refuse. */
export const FINDS_FILES = 'files'

/** The two boundaries that a standing check can hold data inside. */
export const BOUNDARY = { dataResidency: 'data-residency', sovereigntyLevel: 'sovereignty-level' } as const

/** The checks that the form asks something of by name. The first keeps a decision for a person in every case. */
export const CHECK = { personDecides: 'person-decides', triedAs: 'tried-as', boundInside: 'bound-inside' } as const

/** The values that each of those checks must say. */
export const MUST_SAY: ReadonlyMap<string, readonly string[]> = new Map([
  [CHECK.personDecides, ['when']],
  [CHECK.triedAs, ['slots', 'kinds']],
  [CHECK.boundInside, ['boundary']],
])

/** The words that a reader of a file may take for yes or no: nothing is named so. */
export const KEPT_WORDS: ReadonlySet<string> = new Set(['on', 'off', 'yes', 'no'])

/** On a drawing: the last word of a gate's label ("Merge gate"), and the name of the layer whose slots are the platform's. */
export const GATE_WORD = 'gate'
export const PLATFORM_LAYER = 'Platform'

const under = (group: string, name: string): string => `${group}.${name}`

/** What a dotted name says under a group; nothing where it stands under another or says nothing. */
function nameUnder(group: string, fact: string): string | undefined {
  return fact.startsWith(`${group}.`) && fact.length > group.length + 1 ? fact.slice(group.length + 1) : undefined
}

/** The fact that carries one need of a slot: `needs.egress-cost`. */
export const needFact = (key: string): string => under(SLOT.needs, key)
/** The need that a fact carries; nothing for any other fact. */
export const needOf = (fact: string): string | undefined => nameUnder(SLOT.needs, fact)

/** The fact of the card that carries one constraint of the head: `constraints.data-residency`. */
export const constraintFact = (key: string): string => under(HEAD.constraints, key)
/** The constraint that a fact carries; nothing for any other fact. */
export const constraintOf = (fact: string): string | undefined => nameUnder(HEAD.constraints, fact)

/** The two halves of what a dotted name says under a group, cut at its first dot; nothing where either half is missing. */
function halvesUnder(group: string, fact: string): [string, string] | undefined {
  const rest = nameUnder(group, fact)
  const dot = rest?.indexOf('.') ?? -1
  return rest !== undefined && dot > 0 && dot < rest.length - 1 ? [rest.slice(0, dot), rest.slice(dot + 1)] : undefined
}

/** The fact that carries a fact of one part of a slot: `parts.inference.is`, `parts.inference.needs.spend-cap`. */
export const partFact = (part: string, fact: string): string => under(SLOT.parts, under(part, fact))
/** The part and its own fact that a fact carries; nothing for any other fact. */
export function partOf(fact: string): { part: string; fact: string } | undefined {
  const halves = halvesUnder(SLOT.parts, fact)
  return halves ? { part: halves[0], fact: halves[1] } : undefined
}

/** The fact that carries one value of a scope: `scopes.environment.dev`. The card says so that the value is there; a slot, what it states differently for it. */
export const scopeFact = (axis: Axis, value: string): string => under(HEAD.scopes, under(axis, value))
/** The axis and the value that a fact carries; nothing for any other fact. */
export function scopeOf(fact: string): { axis: Axis; value: string } | undefined {
  const halves = halvesUnder(HEAD.scopes, fact)
  const axis = Object.values(AXIS).find((each) => each === halves?.[0])
  return halves && axis ? { axis, value: halves[1] } : undefined
}

/** The fact that carries one condition of a gate's rule, by its place in the list from 1: `needs.exception-rule.2`. */
export const conditionFact = (need: string, at: number): string => needFact(under(need, String(at)))
/** The need and the place of the condition that a fact carries; nothing for any other fact. */
export function conditionOf(fact: string): { need: string; at: number } | undefined {
  const halves = halvesUnder(SLOT.needs, fact)
  return halves && /^[1-9][0-9]*$/.test(halves[1]) ? { need: halves[0], at: Number(halves[1]) } : undefined
}

/** The fact that carries one value of a standing check: `with.max-age`. */
export const withFact = (key: string): string => under(INVARIANT.with, key)
/** The value of a standing check that a fact carries; nothing for any other fact. */
export const withOf = (fact: string): string | undefined => nameUnder(INVARIANT.with, fact)

/** What these rules read of a shape of the model. */
export type SlotShape = Pick<NodeItem, 'id' | 'concept' | 'was' | 'label' | 'factory'>

/** The shape of the catalogue that a shape stands for here: what it was before its drawing was turned to a notation, else what it is. */
export function standsFor({ concept, was }: Pick<NodeItem, 'concept' | 'was'>): string | undefined {
  if (was === undefined) return concept
  if (typeof was === 'string') return was
  return 'concept' in was ? was.concept : undefined
}

/** What a shape says under a fact's name; nothing where the fact is missing or blank. */
function said(shape: SlotShape, fact: string): string | undefined {
  return shape.factory?.facts?.[fact]?.trim() || undefined
}

/** Whether the shape is the card: the pack's shape that stands for the head of the file. */
export function isCard(shape: SlotShape): boolean {
  return standsFor(shape) === CARD_SHAPE
}

/** Whether the shape is a standing check: any shape that says which check it is. */
export function isCheck(shape: SlotShape): boolean {
  return said(shape, CHECK_FACT.check) !== undefined
}

/** Whether the shape is a slot: a shape of the pack other than the card, or any shape that says what it is. A standing check is no slot. */
export function isSlot(shape: SlotShape): boolean {
  return !isCheck(shape) && (said(shape, FACT.is) !== undefined || (standsFor(shape)?.startsWith(PACK_PREFIX) === true && !isCard(shape)))
}

/** What the slot is: what its fact `is` says, else the `is` that its shape stands for; nothing where neither says. */
export function slotIs(shape: SlotShape, map: DefinitionMap): string | undefined {
  return said(shape, FACT.is) ?? isOfShape(map, standsFor(shape))
}

/** A text as a key: its small letters and digits, with one hyphen wherever something else stood between them. */
export function asKey(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
}

/**
 * The slot's key in the file: its fact `key`, else its label, in small letters with hyphens. A gate is "Merge
 * gate" on a drawing and `merge` under `gates`: there a label's key goes without that last word. `slot` where
 * neither gives a key.
 */
export function keyOf(shape: SlotShape, block: Block): string {
  const fromLabel = asKey(shape.label)
  const lastWord = `-${GATE_WORD}`
  const ofGate = block === BLOCK.gates && fromLabel.endsWith(lastWord) ? fromLabel.slice(0, -lastWord.length) : fromLabel
  return asKey(said(shape, FACT.key) ?? '') || ofGate || 'slot'
}

/**
 * The block that the slot is written under. A station and a gate stand where the map puts them. A slot whose
 * `is` the map does not know keeps the block that its id begins with: a file that was read leaves it so. Any
 * other slot is the platform's on a layer named Platform, else stands where the map puts it, else is the product's.
 */
export function blockOf(shape: SlotShape, layerName: string, map: DefinitionMap): Block {
  const is = slotIs(shape, map)
  if (is === OPEN.openStation) return BLOCK.line
  const entry = is === undefined ? undefined : entryOf(map, is)
  if (entry?.block === BLOCK.line || entry?.block === BLOCK.gates) return entry.block
  const kept = entry ? undefined : Object.values(BLOCK).find((block) => shape.id.startsWith(`${block}.`))
  if (kept) return kept
  if (layerName.trim().toLowerCase() === PLATFORM_LAYER.toLowerCase()) return BLOCK.platform
  return entry?.block ?? BLOCK.product
}
