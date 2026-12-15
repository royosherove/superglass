import type { ArchDocument, DiagramContent, NodeItem } from '../model/types'
import { standingChecks } from './checks'
import { alongTheLine } from './lineOrder'
import { PART, entryOf, formsOf, sharedNeeds } from './map'
import type { DefinitionMap } from './map'
import { readLine } from './oneLine'
import type { Line, Pair } from './oneLine'
import { MOST, REFUSED, sentences } from './said'
import type { Say } from './said'
import { byKey, itemsOf, listOf, needsWritten, sentence, slotPairs, told, whyNotWritten, word } from './slotKeys'
import type { Around, Facts } from './slotKeys'
import { AXIS, BLOCK, CARD_FACT, FACT, FORM, GATE_NEED, HEAD, ITEM, KEPT_WORDS, MODE, SCOPE, SLOT, asKey, blockOf, constraintOf, isCard, isCheck, isSlot, keyOf, scopeOf, slotIs } from './words'
import type { Axis, Block } from './words'
import { writeYaml } from './yaml'

/**
 * A drawing as a definition file. The card is the head; the stations stand along the line in the order of their
 * connectors, with the gates that are joined into it; every other slot stands under the gates, the platform or
 * the product; the standing checks come last. A slot and a check say what their shapes say. What a file cannot
 * take is left out, never written another way, and a sentence says so: first the slots that are left out, then
 * the keys and needs of the slots that are written and the checks that are left out, then what names a thing
 * that is not in the file, and last what is about no slot.
 */

/** How the name of a definition file ends. */
export const DEFINITION_FILE_END = '.definition.yaml'

/** The drawing that is written: its name, and its main diagram. */
export type Drawing = Pick<ArchDocument, 'name'> & DiagramContent

/** What the writer's caller hands it: how a word of the drawing is said in a sentence, and the shapes of a diagram in reading order. */
export interface Handed {
  readonly say: Say
  readonly inReadingOrder: (content: DiagramContent) => readonly NodeItem[]
}

/** The file, the id of its factory, how much it holds, and a sentence for each thing of the drawing that is not in it. */
export interface Written {
  readonly text: string
  readonly factory: string
  readonly slots: number
  readonly forms: number
  readonly checks: number
  readonly leftOut: readonly string[]
}

/** The label of the card as its shape brings it: such a card gives the factory no name. */
export const CARD_LABEL = 'Definition'

/** The gate that is written where a standing check keeps a decision for a person. */
const GATE_OF_A_CHECK = 'gate-binding-change'
/** The gates that stand under `gates` alone, never on the line. */
const OFF_THE_LINE: ReadonlySet<string> = new Set([GATE_OF_A_CHECK, 'gate-production-action'])
const NO_FACTORY = 'factory'
/** The form that the file is written in. */
const FORM_NUMBER = '1'
const FIRST_REVISION = '1'
/** A revision: a whole number from 1 of 15 digits at the most, which every reader of a file keeps exactly. */
const WHOLE_FROM_ONE = /^[1-9][0-9]{0,14}$/

/** A slot that is written. */
interface Slot {
  readonly shape: NodeItem
  readonly is: string
  readonly block: Block
  readonly key: string
  readonly facts: Facts
  /** The keys of the slot, and the whole paths that it uses: each once, in the order that they are read. */
  pairs: Pair[]
  readonly uses: Set<string>
}

const factsOf = (shape: NodeItem): Facts => shape.factory?.facts ?? {}
const pathOf = (slot: Slot): string => `${slot.block}.${slot.key}`
const onTheLine = (slot: Slot): boolean => slot.block === BLOCK.line || (slot.block === BLOCK.gates && !OFF_THE_LINE.has(slot.is))
const mapping = (pairs: readonly Pair[]): Line => ({ kind: 'mapping', pairs })
/** A whole number, which stands bare. */
const whole = (digits: string): Line => ({ kind: 'text', text: digits, quoted: false })

/** The drawing as a definition file; or, in one sentence, why none is written. */
export function writeDefinition(drawing: Drawing, map: DefinitionMap, handed: Handed): Written | { readonly refused: string } {
  const shapes = handed.inReadingOrder(drawing)
  const slotShapes = shapes.filter(isSlot)
  if (slotShapes.length === 0) return { refused: REFUSED.noSlot }
  if (slotShapes.length > MOST.slots) return { refused: REFUSED.tooManySlots(slotShapes.length) }

  const said = sentences(handed.say)
  const left = { slots: [] as string[], keys: [] as string[], gone: [] as string[], rest: [] as string[] }
  const cards = shapes.filter(isCard)
  const card = cards[0]
  const cardFacts = card ? factsOf(card) : {}
  const cardLabel = card?.label ?? ''
  const axes = new Set(Object.keys(cardFacts).flatMap((fact) => scopeOf(fact)?.axis ?? []))
  const constraints = needsWritten(cardLabel, constraintFacts(cardFacts), byKey(sharedNeeds(map)), 'which is no need that every slot can have', { map, said, forAll: new Map(), axes, keys: left.rest, gone: left.gone }, left.rest)
  const around: Around = { map, said, forAll: new Map(constraints.map(([key, line]): [string, string] => [key, lineText(line)])), axes, keys: left.keys, gone: left.gone }

  const checks = standingChecks(shapes.filter(isCheck), map, said)
  const layerNames = new Map(drawing.layers.map((layer): [string, string] => [layer.id, layer.name]))
  const written = new Map<string, Slot>()
  const forms: NodeItem[] = []
  const notWritten = new Map<string, NodeItem>()
  const taken = new Set<string>()
  for (const shape of slotShapes) {
    const facts = factsOf(shape)
    const is = slotIs(shape, map)
    const entry = is === undefined ? undefined : entryOf(map, is)
    if (entry?.part === PART.form) {
      forms.push(shape)
      continue
    }
    const block = blockOf(shape, layerNames.get(shape.layerId) ?? '', map)
    const key = keyOf(shape, block)
    const why =
      whyNotWritten(shape.label, is, facts, around) ??
      (is === GATE_OF_A_CHECK && !checks.keepForAPerson ? said.waitsForACheck(shape.label) : undefined) ??
      (block === BLOCK.gates && modeOf(facts, is ?? '', around) === undefined ? said.noMode(shape.label) : undefined) ??
      (key.length > MOST.key ? said.longKey(shape.label, key.length) : undefined) ??
      (KEPT_WORDS.has(key) ? said.keptWord(shape.label, key) : undefined)
    if (why !== undefined || is === undefined) {
      left.slots.push(why ?? said.noIs(shape.label))
      notWritten.set(shape.id, shape)
      continue
    }
    const free = freeKey(key, (each) => taken.has(`${block}.${each}`))
    if (free !== key) left.slots.push(said.twoAlike(block, shape.label, free))
    taken.add(`${block}.${free}`)
    written.set(shape.id, { shape, is, block, key: free, facts, pairs: [], uses: new Set() })
  }

  /* The connectors, each read once: along the line, or from a slot to one that it uses. `entered` keeps for every shape the shapes that its connectors enter. */
  const leads = new Map<string, string[]>()
  const entered = new Map<string, string[]>()
  for (const edge of Object.values(drawing.edges)) {
    listAt(entered, edge.source.nodeId).push(edge.target.nodeId)
    const from = written.get(edge.source.nodeId)
    const to = written.get(edge.target.nodeId)
    if (from === undefined || from === to) continue
    const gone = notWritten.get(edge.target.nodeId)
    if (to === undefined) {
      if (gone) left.gone.push(said.usesGone(from.shape.label, gone.label))
      continue
    }
    const uses = edge.factory?.role === 'uses'
    if (!uses && onTheLine(from) && onTheLine(to)) {
      listAt(leads, from.shape.id).push(to.shape.id)
      continue
    }
    if (!uses && onTheLine(to)) left.gone.push(said.turnRound(from.shape.label, to.shape.label))
    from.uses.add(pathOf(to))
  }

  /* The forms of each station, from top to bottom. */
  const formsOfStation = new Map<string, Pair[]>()
  for (const form of forms) {
    const is = slotIs(form, map) ?? ''
    const station = (entered.get(form.id) ?? []).flatMap((id) => written.get(id) ?? []).find((slot) => formsOf(map, slot.is).includes(is))
    if (station === undefined) {
      left.slots.push(said.formOfNoStation(form.label))
      continue
    }
    const has = formsOfStation.get(station.shape.id) ?? []
    if (has.some(([key]) => key === is)) {
      left.slots.push(said.formTwice(form.label, station.shape.label))
      continue
    }
    const admit = told(factsOf(form), FACT.admit)
    if (told(factsOf(form), FACT.about) !== undefined) left.keys.push(said.noSuchKey(form.label, FACT.about))
    formsOfStation.set(station.shape.id, [...has, [is, mapping(admit === undefined ? [] : [[FORM.admit, sentence(admit)]])]])
  }

  /* The keys of each slot; then what it uses, once every path that can be used is known. */
  const order: readonly string[] = Object.values(SLOT)
  const paths = new Set<string>()
  for (const slot of written.values()) {
    const stated = formsOfStation.get(slot.shape.id)
    slot.pairs = [...slotPairs(slot.shape.label, slot.is, slot.facts, around), ...(stated ? [[SLOT.forms, mapping(stated)] satisfies Pair] : [])]
    paths.add(pathOf(slot))
    const parts = valueAt(slot.pairs, SLOT.parts)
    if (parts?.kind === 'mapping') for (const [part] of parts.pairs) paths.add(`${pathOf(slot)}.${part}`)
  }
  for (const slot of written.values()) {
    for (const path of (itemsOf(told(slot.facts, SLOT.uses) ?? '') ?? [])) {
      if (!paths.has(path)) left.gone.push(said.usesGone(slot.shape.label, path))
      else slot.uses.add(path)
    }
    if (slot.uses.size > 0) slot.pairs.push([SLOT.uses, listOf([...slot.uses])])
    slot.pairs.sort(([one], [other]) => order.indexOf(one) - order.indexOf(other))
  }

  /* The line, and the blocks. */
  const candidates = [...written.values()].filter(onTheLine)
  const joined = new Set([...leads].flatMap(([from, tos]) => [from, ...tos]))
  const lineItems = candidates.filter((slot) => slot.block === BLOCK.line || joined.has(slot.shape.id))
  for (const slot of candidates) if (!lineItems.includes(slot)) left.slots.push(said.notJoined(slot.shape.label))
  const line = alongTheLine(lineItems.map((slot) => slot.shape.id), leads).flatMap((id) => written.get(id) ?? [])
  const gatesOnLine = line.filter((slot) => slot.block === BLOCK.gates)
  const under = (block: Block): Slot[] => [...written.values()].filter((slot) => slot.block === block)
  const gates = [...gatesOnLine, ...under(BLOCK.gates).filter((slot) => !gatesOnLine.includes(slot))]
  const block = (key: Block, slots: readonly Slot[]): Pair[] => (slots.length > 0 ? [[key, mapping(slots.map((slot): Pair => [slot.key, mapping(slot.pairs)]))]] : [])
  const modes = gatesOnLine.flatMap((slot) => modeOf(slot.facts, slot.is, around) ?? [])

  /* What is about no slot. */
  const from = told(cardFacts, CARD_FACT.factory) ?? (card && cardLabel !== CARD_LABEL ? cardLabel : drawing.name)
  const id = asKey(from)
  const factory = id === '' || id.length > MOST.key || KEPT_WORDS.has(id) ? NO_FACTORY : id
  if (factory !== id) left.rest.push(said.noId(from))
  const name = sentence(card && cardLabel !== CARD_LABEL ? cardLabel : drawing.name)
  const named = lineText(name) !== '' && !KEPT_WORDS.has(lineText(name).toLowerCase())
  if (!named && lineText(name) !== '') left.rest.push(said.nameNotWritten(lineText(name)))
  const revision = told(cardFacts, CARD_FACT.revision)
  if (revision !== undefined && !WHOLE_FROM_ONE.test(revision)) left.rest.push(said.notTaken(cardLabel, CARD_FACT.revision, revision, said.aWholeNumber))
  const prefer = (itemsOf(told(cardFacts, CARD_FACT.prefer) ?? '') ?? []).filter((item) => {
    const shared = sharedNeeds(map).some((need) => need.key === item)
    if (!shared) left.rest.push(said.noSuchNeed(cardLabel, item, 'which is no need that every slot can have', []))
    return shared
  })
  const scopes = scopesWritten(cardFacts, cardLabel, modes, map, said, left.rest)
  if (cards.length > 1) left.rest.push(said.twoCards(cards.length, cardLabel))
  const plain = shapes.filter((shape) => !isSlot(shape) && !isCheck(shape) && !isCard(shape)).length
  if (plain > 0) left.rest.push(said.noSlots(plain))
  const differs = new Set(slotShapes.flatMap((shape) => Object.keys(factsOf(shape)).filter((fact) => scopeOf(fact) !== undefined))).size
  if (differs > 0) left.rest.push(said.notYet(differs))

  /* The standing checks, once it is known what the file writes. */
  const all = [...written.values()]
  const valuesOf = new Map(scopes.map(([axis, values]): [string, ReadonlySet<string>] => [axis, new Set(keysOf(values))]))
  const stood = checks.written(
    {
      values: (axis) => valuesOf.get(axis) ?? new Set(),
      holds: new Set(all.flatMap((slot) => textsOf(valueAt(slot.pairs, SLOT.holds)))),
      paths: new Set(all.map(pathOf)),
      needs: new Set([...around.forAll.keys(), ...all.flatMap((slot) => keysOf(valueAt(slot.pairs, SLOT.needs)))]),
    },
    left.keys,
    left.gone,
  )

  const text = writeYaml([
    [HEAD.definition, whole(FORM_NUMBER)],
    [HEAD.factory, word(factory)],
    ...(named ? [[HEAD.name, name] satisfies Pair] : []),
    [HEAD.map, word(map.map)],
    [HEAD.revision, whole(revision !== undefined && WHOLE_FROM_ONE.test(revision) ? revision : FIRST_REVISION)],
    ...(constraints.length > 0 ? [[HEAD.constraints, mapping(constraints)] satisfies Pair] : []),
    ...(prefer.length > 0 ? [[HEAD.prefer, listOf(prefer)] satisfies Pair] : []),
    ...(scopes.length > 0 ? [[HEAD.scopes, mapping(scopes)] satisfies Pair] : []),
    [HEAD.line, { kind: 'list', items: line.map((slot) => mapping(slot.block === BLOCK.gates ? [[ITEM.gate, word(slot.key)]] : [[ITEM.station, word(slot.key)], ...slot.pairs])) }],
    ...block(BLOCK.gates, gates),
    ...block(BLOCK.platform, under(BLOCK.platform)),
    ...block(BLOCK.product, under(BLOCK.product)),
    ...(stood.length > 0 ? [[HEAD.invariants, { kind: 'list', items: stood }] satisfies Pair] : []),
  ])
  if (text.length > MOST.letters) return { refused: REFUSED.tooLong(text.length) }
  return { text, factory, slots: written.size, forms: [...formsOfStation.values()].reduce((sum, stated) => sum + stated.length, 0), checks: stood.length, leftOut: [...left.slots, ...left.keys, ...left.gone, ...left.rest] }
}

/** The list that stands under a key, made where none stands there yet. */
function listAt(lists: Map<string, string[]>, key: string): string[] {
  const list = lists.get(key) ?? []
  if (!lists.has(key)) lists.set(key, list)
  return list
}

/** What stands under a key of these pairs; nothing where the key is not among them. */
const valueAt = (pairs: readonly Pair[], key: string): Line | undefined => pairs.find(([each]) => each === key)?.[1]
/** The keys of a mapping, and the texts of a list; none for any other line. */
const keysOf = (line: Line | undefined): string[] => (line?.kind === 'mapping' ? line.pairs.map(([key]) => key) : [])
const textsOf = (line: Line | undefined): string[] => (line?.kind === 'list' ? line.items.flatMap((item) => (item.kind === 'text' ? item.text : [])) : [])

/** A text of the file as it stands there; an empty text for what is no text. */
const lineText = (line: Line): string => (line.kind === 'text' ? line.text : '')

/** The facts of the card that say a need for every slot, each under the name of a slot's need. */
function constraintFacts(card: Facts): Facts {
  return Object.fromEntries(Object.entries(card).flatMap(([fact, text]) => (constraintOf(fact) === undefined ? [] : [[`${SLOT.needs}.${constraintOf(fact)}`, text]])))
}

/** Who decides at a gate, as the file writes it; nothing where its shape does not say one of the map's words for it. */
function modeOf(facts: Facts, is: string, around: Around): string | undefined {
  const stated = needsWritten('', { [`${SLOT.needs}.${GATE_NEED.mode}`]: told(facts, `${SLOT.needs}.${GATE_NEED.mode}`) ?? '' }, byKey(entryOf(around.map, is)?.needs ?? []), '', { ...around, forAll: new Map() }, [])
  const mode = lineText(stated[0]?.[1] ?? { kind: 'nothing' })
  return Object.values(MODE).find((each) => each === mode)
}

/** The key, or the key with the first number from 2 that makes it free. */
function freeKey(key: string, isTaken: (key: string) => boolean): string {
  if (!isTaken(key)) return key
  for (let number = 2; ; number++) if (!isTaken(`${key}-${number}`)) return `${key}-${number}`
}

/**
 * The values that the card names along each axis, in the order of the axes. A kind of change says what it
 * carries and its level: the level is the least that the gates on the line give, the last where none stands
 * there; a level under what a person's approval gives stays where every such gate asks a person.
 */
function scopesWritten(card: Facts, label: string, modes: readonly string[], map: DefinitionMap, said: Around['said'], into: string[]): Pair[] {
  const { levels, levelOfMode } = map.form
  const levelAt = (mode: string): number => levels.indexOf(Object.entries(levelOfMode).find(([each]) => each === mode)?.[1] ?? '')
  const given = modes.length === 0 ? levels.length - 1 : Math.min(...modes.map(levelAt))
  const values = new Map<Axis, Pair[]>()
  for (const [fact, text] of Object.entries(card)) {
    const scope = scopeOf(fact)
    if (scope === undefined) continue
    if (asKey(scope.value) !== scope.value || scope.value === 'default' || KEPT_WORDS.has(scope.value) || scope.value.length > MOST.key) {
      into.push(said.keptWord(label, scope.value))
      continue
    }
    const read = readLine(text)
    const stated = 'line' in read && read.line.kind === 'mapping' ? read.line.pairs : []
    const of = (key: string): string | undefined => stated.flatMap(([each, line]) => (each === key && line.kind === 'text' ? line.text : [])).at(0)
    const wished = levels.indexOf(of(SCOPE.level) ?? '')
    const stays = wished >= 0 && wished < levelAt(MODE.humanApproves) && modes.every((mode) => mode === MODE.humanApproves)
    if (scope.axis === AXIS.lane && wished >= 0 && !stays && wished !== given) into.push(said.levelGiven(scope.value, levels[given]))
    const lane: Pair[] = [[SCOPE.change, word(asKey(of(SCOPE.change) ?? '') || scope.value)], [SCOPE.level, word(levels[stays ? wished : given])]]
    values.set(scope.axis, [...(values.get(scope.axis) ?? []), [scope.value, mapping(scope.axis === AXIS.lane ? lane : [])]])
  }
  return Object.values(AXIS).flatMap((axis) => (values.has(axis) ? [[axis, mapping(values.get(axis) ?? [])] satisfies Pair] : []))
}
