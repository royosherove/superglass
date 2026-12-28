import type { ArchDocument, DiagramContent, NodeItem } from '../model/types'
import { standingChecks } from './checks'
import { namesInFile } from './conditionValues'
import type { NamesInFile } from './conditionValues'
import { READ_BOUNDS } from './definitionText'
import { alongTheLine } from './lineOrder'
import { PART, entryOf, formsOf, sharedNeeds } from './map'
import type { DefinitionMap } from './map'
import { readLine, writeLine } from './oneLine'
import type { Line, Pair } from './oneLine'
import { MOST, REFUSED, sentences, sentencesThere } from './said'
import type { Say } from './said'
import { byKey, itemsOf, listOf, needsWritten, partNameRefused, sentence, slotPairs, told, whyNotWritten, word } from './slotKeys'
import type { Around, Facts } from './slotKeys'
import { AXIS, BLOCK, CARD_FACT, FACT, FORM, GATE_NEED, HEAD, ITEM, KEPT_WORDS, MODE, OPEN, SCOPE, SLOT, asKey, blockOf, conditionFact, constraintOf, isCard, isCheck, isSlot, keyOf, needFact, partFact, scopeOf, slotIs } from './words'
import type { Axis, Block } from './words'
import { writeYaml } from './yaml'

/**
 * A drawing as a definition file. The card is the head; the stations stand along the line in the order of their
 * connectors, with the gates that are joined into it; every other slot stands under the gates, the platform or
 * the product; the standing checks come last. A slot and a check say what their shapes say, and what a slot
 * states differently for an environment or a kind of change stands under that value of the head. What a file cannot
 * take is left out, never written another way, and a sentence says so: first the rules that are left out whole,
 * then the slots that are left out, then the keys and needs of the slots that are written and the checks that are
 * left out, then what names a thing that is not in the file, and last what is about no slot.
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

/**
 * The file, the id of its factory, how much it holds, and a sentence for each thing of the drawing that is not in
 * it. `leftOutAbout` says for each of those sentences, by its place in `leftOut`, the id of the one slot that it is
 * about: the slot whose label leads it. A sentence about the card, a standing check or the drawing is about none.
 */
export interface Written {
  readonly text: string
  readonly factory: string
  readonly slots: number
  readonly forms: number
  readonly checks: number
  readonly leftOut: readonly string[]
  readonly leftOutAbout: readonly (string | null)[]
}

/** The label of the card as its shape brings it: such a card gives the factory no name. */
export const CARD_LABEL = 'Definition'

/** The gate that is written where a standing check keeps a decision for a person. */
const GATE_OF_A_CHECK = 'gate-binding-change'
/** The gates that stand under `gates` alone, never on the line. */
const OFF_THE_LINE: ReadonlySet<string> = new Set([GATE_OF_A_CHECK, 'gate-production-action'])
const NO_FACTORY = 'factory'
/** The form that the file is written in. */
export const FORM_NUMBER = '1'
export const FIRST_REVISION = '1'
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

/** The lists of sentences, in the order in which the answer joins them. */
const LISTS = ['rules', 'slots', 'keys', 'gone', 'rest'] as const
type Lists<Item> = Record<(typeof LISTS)[number], Item[]>

/**
 * The sentences of what is left out as they are gathered, and beside each the id of the one slot that it is about.
 * Whoever reads a shape lays its sentences into `left`. `oneByOne` hands the things of a loop one by one and, once a
 * thing is read, notes its slot for every sentence that was said since; what is said outside such a loop is about
 * no slot. `joined` is the answer: both lists, place by place.
 */
function leftOutLists() {
  const left: Lists<string> = { rules: [], slots: [], keys: [], gone: [], rest: [] }
  const about: Lists<string | null> = { rules: [], slots: [], keys: [], gone: [], rest: [] }
  const note = (slot: string | null): void => {
    for (const list of LISTS) while (about[list].length < left[list].length) about[list].push(slot)
  }
  function* oneByOne<Thing>(things: Iterable<Thing>, slotOf: (thing: Thing) => string | null): Generator<Thing, void, undefined> {
    note(null)
    for (const thing of things) {
      yield thing
      note(slotOf(thing))
    }
  }
  const joined = (): Pick<Written, 'leftOut' | 'leftOutAbout'> => {
    note(null)
    return { leftOut: LISTS.flatMap((list) => left[list]), leftOutAbout: LISTS.flatMap((list) => about[list]) }
  }
  return { left, oneByOne, joined }
}
const idOfShape = (shape: NodeItem): string => shape.id
const idOfSlot = (slot: Slot): string => slot.shape.id

const factsOf = (shape: NodeItem): Facts => shape.factory?.facts ?? {}
const pathOf = (slot: Slot): string => `${slot.block}.${slot.key}`
const onTheLine = (slot: Slot): boolean => slot.block === BLOCK.line || (slot.block === BLOCK.gates && !OFF_THE_LINE.has(slot.is))
const mapping = (pairs: readonly Pair[]): Line => ({ kind: 'mapping', pairs })
/** A whole number, which stands bare. */
const whole = (digits: string): Line => ({ kind: 'text', text: digits, quoted: false })
/** Two keys of a slot in the order that the file writes them. */
const SLOT_KEYS: readonly string[] = Object.values(SLOT)
const inSlotOrder = ([one]: Pair, [other]: Pair): number => SLOT_KEYS.indexOf(one) - SLOT_KEYS.indexOf(other)
/** Whether the card can name a value of an axis so: an id of a name's length that no reader takes for another word. */
export const isValueName = (value: string): boolean => asKey(value) === value && value !== 'default' && !KEPT_WORDS.has(value) && value.length <= MOST.key

/** The drawing as a definition file; or, in one sentence, why none is written. */
export function writeDefinition(drawing: Drawing, map: DefinitionMap, handed: Handed): Written | { readonly refused: string } {
  const noText = new Map<NodeItem, readonly string[]>()
  const shapes = handed.inReadingOrder(drawing).map((shape) => textsAlone(shape, noText))
  const slotShapes = shapes.filter(isSlot)
  if (slotShapes.length === 0) return { refused: REFUSED.noSlot }
  if (slotShapes.length > MOST.slots) return { refused: REFUSED.tooManySlots(slotShapes.length) }

  const said = sentences(handed.say)
  const { left, oneByOne, joined: leftOut } = leftOutLists()
  const cards = shapes.filter(isCard)
  const card = cards[0]
  const cardFacts = card ? factsOf(card) : {}
  const cardLabel = card?.label ?? ''
  for (const [shape, facts] of oneByOne(noText, ([shape]) => (isSlot(shape) ? shape.id : null))) {
    const into = shape === card ? left.rest : isSlot(shape) || isCheck(shape) ? left.keys : []
    into.push(...facts.map((fact) => said.noText(shape.label, fact)))
  }
  const axes = new Set(Object.keys(cardFacts).flatMap((fact) => scopeOf(fact)?.axis ?? []))
  /* What the slots give a condition of a rule to name. It is asked while their keys are written, and only where a rule names such a thing: their keys are then written once before, for this alone, and nothing is said. */
  let named: NamesInFile | undefined
  const inFile = (): NamesInFile => (named ??= namesInFile([...written.values()].map((slot) => [pathOf(slot), slotPairs(slot.shape.label, slot.is, slot.facts, { ...around, inFile: () => namesInFile([]), rules: [], keys: [], gone: [] })])))
  const constraints = needsWritten(cardLabel, constraintFacts(cardFacts), byKey(sharedNeeds(map)), 'which is no need that every slot can have', { map, said, forAll: new Map(), axes, inFile, rules: left.rules, keys: left.rest, gone: left.gone }, left.rest)
  const around: Around = { map, said, forAll: new Map(constraints.map(([key, line]): [string, string] => [key, lineText(line)])), axes, inFile, rules: left.rules, keys: left.keys, gone: left.gone }

  const checks = standingChecks(shapes.filter(isCheck), map, said)
  const layerNames = new Map(drawing.layers.map((layer): [string, string] => [layer.id, layer.name]))
  const written = new Map<string, Slot>()
  const forms: NodeItem[] = []
  const notWritten = new Map<string, NodeItem>()
  const taken = new Set<string>()
  for (const shape of oneByOne(slotShapes, idOfShape)) {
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
  for (const edge of oneByOne(Object.values(drawing.edges), (edge) => edge.source.nodeId)) {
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
  for (const form of oneByOne(forms, idOfShape)) {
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
    for (const fact of Object.keys(factsOf(form))) if (scopeOf(fact) !== undefined && told(factsOf(form), fact) !== undefined) left.keys.push(said.noSuchKey(form.label, fact))
    formsOfStation.set(station.shape.id, [...has, [is, mapping(admit === undefined ? [] : [[FORM.admit, sentence(admit)]])]])
  }

  /* The keys of each slot; then what it uses, once every path that can be used is known. */
  const paths = new Set<string>()
  for (const slot of oneByOne(written.values(), idOfSlot)) {
    const stated = formsOfStation.get(slot.shape.id)
    slot.pairs = [...slotPairs(slot.shape.label, slot.is, slot.facts, around), ...(stated ? [[SLOT.forms, mapping(stated)] satisfies Pair] : [])]
    paths.add(pathOf(slot))
    const parts = valueAt(slot.pairs, SLOT.parts)
    if (parts?.kind === 'mapping') for (const [part] of parts.pairs) paths.add(`${pathOf(slot)}.${part}`)
  }
  for (const slot of oneByOne(written.values(), idOfSlot)) {
    for (const path of usesWritten(slot.shape.label, told(slot.facts, SLOT.uses), paths, around, pathOf(slot))) slot.uses.add(path)
    if (slot.uses.size > 0) slot.pairs.push([SLOT.uses, listOf([...slot.uses])])
    slot.pairs.sort(inSlotOrder)
  }

  /* The line, and the blocks. */
  const candidates = [...written.values()].filter(onTheLine)
  const joined = new Set([...leads].flatMap(([from, tos]) => [from, ...tos]))
  const lineItems = candidates.filter((slot) => slot.block === BLOCK.line || joined.has(slot.shape.id))
  for (const slot of oneByOne(candidates, idOfSlot)) if (!lineItems.includes(slot)) left.slots.push(said.notJoined(slot.shape.label))
  const line = alongTheLine(lineItems.map((slot) => slot.shape.id), leads).flatMap((id) => written.get(id) ?? [])
  const gatesOnLine = line.filter((slot) => slot.block === BLOCK.gates)
  const under = (block: Block): Slot[] => [...written.values()].filter((slot) => slot.block === block)
  const gates = [...gatesOnLine, ...under(BLOCK.gates).filter((slot) => !gatesOnLine.includes(slot))]
  const block = (key: Block, slots: readonly Slot[]): Pair[] => (slots.length > 0 ? [[key, mapping(slots.map((slot): Pair => [slot.key, mapping(slot.pairs)]))]] : [])
  const deciders = gatesOnLine.flatMap((slot): [string, string][] => {
    const mode = modeOf(slot.facts, slot.is, around)
    return mode === undefined ? [] : [[pathOf(slot), mode]]
  })

  /* What each slot states differently for a value that the card names, in the order that the file writes its slots. */
  const valuesNamed = new Set(
    Object.keys(cardFacts).filter((fact) => {
      const scope = scopeOf(fact)
      return scope !== undefined && isValueName(scope.value)
    }),
  )
  const differs = new Map<string, Pair[]>()
  for (const slot of oneByOne([...line.filter((slot) => slot.block === BLOCK.line), ...gates, ...under(BLOCK.platform), ...under(BLOCK.product)], idOfSlot)) {
    for (const fact of Object.keys(slot.facts)) {
      const scope = scopeOf(fact)
      const text = told(slot.facts, fact)
      if (scope === undefined || text === undefined) continue
      if (!valuesNamed.has(fact)) left.gone.push(said.noSuchValue(slot.shape.label, scope.value, scope.axis))
      else if (!textsOf(valueAt(slot.pairs, SLOT.per)).includes(scope.axis)) left.keys.push(said.notAlong(slot.shape.label, scope.value, FACT.per, scope.axis))
      else {
        const stated = differsThere(slot, scope.value, fact, text, layerNames.get(slot.shape.layerId) ?? '', paths, around)
        if (stated.length > 0) listAt(differs, fact).push([pathOf(slot), mapping(stated)])
      }
    }
  }

  /* What is about no slot. */
  const from = told(cardFacts, CARD_FACT.factory) ?? (card && cardLabel !== CARD_LABEL ? cardLabel : drawing.name)
  const id = asKey(from)
  const factory = id === '' || id.length > MOST.key || KEPT_WORDS.has(id) ? NO_FACTORY : id
  if (factory !== id) left.rest.push(said.noId(from))
  const name = sentence(card && cardLabel !== CARD_LABEL ? cardLabel : drawing.name)
  const hasName = lineText(name) !== '' && !KEPT_WORDS.has(lineText(name).toLowerCase())
  if (!hasName && lineText(name) !== '') left.rest.push(said.nameNotWritten(lineText(name)))
  const revision = told(cardFacts, CARD_FACT.revision)
  if (revision !== undefined && !WHOLE_FROM_ONE.test(revision)) left.rest.push(said.notTaken(cardLabel, CARD_FACT.revision, revision, said.aWholeNumber))
  const prefer = (itemsOf(told(cardFacts, CARD_FACT.prefer) ?? '') ?? []).filter((item) => {
    const shared = sharedNeeds(map).some((need) => need.key === item)
    if (!shared) left.rest.push(said.noSuchNeed(cardLabel, item, 'which is no need that every slot can have', []))
    return shared
  })
  const scopes = scopesWritten(cardFacts, cardLabel, deciders, differs, map, said, left.rest)
  if (cards.length > 1) left.rest.push(said.twoCards(cards.length, cardLabel))
  const plain = shapes.filter((shape) => !isSlot(shape) && !isCheck(shape) && !isCard(shape)).length
  if (plain > 0) left.rest.push(said.noSlots(plain))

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
    ...(hasName ? [[HEAD.name, name] satisfies Pair] : []),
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
  return { text, factory, slots: written.size, forms: [...formsOfStation.values()].reduce((sum, stated) => sum + stated.length, 0), checks: stood.length, ...leftOut() }
}

/**
 * The shape with the facts that are a text alone: the one place that takes a fact that is no text out, in front of
 * every reader of a fact. Such a fact is asked nothing, so that nothing of it runs: one behind a getter is no text
 * either. `noText` takes the names of those facts under the shape that is read; a fact that is missing says nothing.
 */
function textsAlone(shape: NodeItem, noText: Map<NodeItem, readonly string[]>): NodeItem {
  const facts: unknown = shape.factory?.facts
  if (typeof facts !== 'object' || facts === null) return shape
  const held = Object.keys(facts).map((fact): [string, unknown] => {
    const value = Object.getOwnPropertyDescriptor(facts, fact)
    return [fact, value && 'value' in value ? value.value : value]
  })
  if (held.every(([, value]) => typeof value === 'string')) return shape
  const read: NodeItem = { ...shape, factory: { ...shape.factory, facts: Object.fromEntries(held.filter((each): each is [string, string] => typeof each[1] === 'string')) } }
  noText.set(read, held.flatMap(([fact, value]) => (typeof value === 'string' || value === undefined || value === null ? [] : fact)))
  return read
}

/** The list that stands under a key, made where none stands there yet. */
function listAt<Item>(lists: Map<string, Item[]>, key: string): Item[] {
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

/** The whole paths that a fact `uses` names and that the file writes, each once: a sentence says each that it does not. `itself` is the slot's own path: a slot cannot use itself, and a sentence of its own says so. */
function usesWritten(label: string, stated: string | undefined, paths: ReadonlySet<string>, { said, gone }: Around, itself?: string): string[] {
  return [...new Set(itemsOf(stated ?? ''))].filter((path) => {
    const why = path === itself ? said.usesItself(label, path) : paths.has(path) ? undefined : said.usesGone(label, path)
    if (why !== undefined) gone.push(why)
    return why === undefined
  })
}

/** A value in braces as the fact of a shape says it: a text as it reads, and with its quotes where they say that it is no flag and no number; anything else as one line. */
const asTyped = (line: Line, keepsQuotes = false): string => (line.kind === 'text' && !(keepsQuotes && line.quoted) ? line.text : writeLine(line))

/** The value of a need as the fact of a shape says it. */
export const typedNeed = (value: Line): string => asTyped(value, true)

/**
 * One need of a slot as the facts of a shape say it: one fact. The rule of a gate whose list is longer on one
 * line than a fact holds is a fact a condition, by number from 1: every condition is read, and the file that is
 * written of those facts is the file that was read.
 */
function needFacts(need: string, value: Line): [string, string][] {
  const one = typedNeed(value)
  const apart = need === GATE_NEED.exceptionRule && value.kind === 'list' && one.length > READ_BOUNDS.factValue
  return apart ? value.items.map((item, at): [string, string] => [conditionFact(need, at + 1), typedNeed(item)]) : [[needFact(need), one]]
}

/**
 * The keys of a slot in braces as the facts of a shape say them: a need and a fact of a part each under its dotted
 * name. A part that is no mapping says nothing of what it is. A part whose name a file cannot hold is left out
 * here with its sentence, so that a dot in its name never makes it a fact of another part. `label` names the slot,
 * or the part, that says these keys.
 */
export function asFacts(pairs: readonly Pair[], label: string, around: Around): [string, string][] {
  return pairs.flatMap(([key, line]): [string, string][] => {
    if (key === SLOT.needs && line.kind === 'mapping') return line.pairs.flatMap(([need, value]) => needFacts(need, value))
    if (key !== SLOT.parts || line.kind !== 'mapping') return [[key, asTyped(line)]]
    return line.pairs.flatMap(([part, stated]) => {
      const why = partNameRefused(label, part, around.said)
      if (why !== undefined) around.keys.push(why)
      const own = why !== undefined ? [] : stated.kind === 'mapping' ? asFacts(stated.pairs, `${label}: ${part}`, around) : [[FACT.is, ''] satisfies [string, string]]
      return own.map(([fact, text]): [string, string] => [partFact(part, fact), text])
    })
  })
}

/**
 * What a slot states differently for one value of an axis, as the file writes it under `binds`: of the keys that
 * its fact names, those that the rules of a slot write for what the slot is there. A fact that makes the slot a
 * thing that is not written, a thing that stands in another block, a thing that cannot have the kind or the
 * sentence which the slot itself says, or a gate at which nobody decides is left out whole. `paths` are the
 * whole paths that the file writes.
 */
function differsThere(slot: Slot, value: string, fact: string, text: string, layerName: string, paths: ReadonlySet<string>, around: Around): Pair[] {
  const read = readLine(text, around.said.say)
  if ('refused' in read || read.line.kind !== 'mapping') {
    around.keys.push(around.said.notTaken(slot.shape.label, fact, text, 'refused' in read ? read.refused : around.said.keysInBraces))
    return []
  }
  const { name, said } = sentencesThere(around.said.say, slot.shape.label, value)
  const there: Around = { ...around, said, there: true }
  const stated = read.line.pairs.filter(([key, line]) => {
    const noKey = !SLOT_KEYS.includes(key) || key === SLOT.forms
    const noMapping = (key === SLOT.needs || key === SLOT.parts) && line.kind !== 'mapping'
    if (noKey) there.keys.push(said.noSuchKey(name, key))
    else if (noMapping) there.keys.push(said.notTaken(name, key, writeLine(line), said.keysInBraces))
    return !noKey && !noMapping
  })
  const own: Facts = Object.fromEntries(asFacts(stated.filter(([key]) => key !== SLOT.uses), name, there))
  const is = told(own, FACT.is) ?? slot.is
  const laid = { ...slot.facts, ...own }
  const elsewhere = is !== slot.is && (entryOf(around.map, is)?.part === PART.form || blockOf({ ...slot.shape, factory: { facts: { [FACT.is]: is } } }, layerName, around.map) !== slot.block)
  /* A file lays what differs over the slot, and a slot that is another thing there keeps its own kind and its own sentence: those that the thing there cannot have. */
  const cannotHave = [...(is === OPEN.externalService ? [] : [SLOT.kind]), ...(entryOf(around.map, is) === undefined ? [] : [SLOT.about])]
  const kept = is === slot.is ? [] : cannotHave.filter((key) => valueAt(slot.pairs, key) !== undefined)
  const why =
    whyNotWritten(name, is, laid, there) ??
    (elsewhere ? said.standsElsewhere(name, is) : undefined) ??
    (kept.length > 0 ? said.keepsThere(name, is, kept) : undefined) ??
    (slot.block === BLOCK.gates && modeOf(is === slot.is ? laid : own, is, there) === undefined ? said.noMode(name) : undefined)
  if (why !== undefined) {
    there.keys.push(why)
    return []
  }
  /* A slot that is another thing there has the needs alone that it says there. */
  const holding = new Set(is === slot.is ? keysOf(valueAt(slot.pairs, SLOT.needs)) : [])
  const pairs = slotPairs(name, is, own, { ...there, holding }, true).filter(([key]) => stated.some(([each]) => each === key))
  const uses = valueAt(stated, SLOT.uses)
  if (uses !== undefined) {
    const used = usesWritten(name, asTyped(uses), paths, there, pathOf(slot))
    if (used.length > 0 || (uses.kind === 'list' && uses.items.length === 0)) pairs.push([SLOT.uses, listOf(used)])
  }
  return pairs.sort(inSlotOrder)
}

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

/** Who decides at a gate in a value of an axis, where the file writes it under `binds` of that value. */
function modeUnder(stated: Line | undefined): string | undefined {
  const mode = valueAt(pairsOf(valueAt(pairsOf(stated), SLOT.needs)), GATE_NEED.mode)
  return mode?.kind === 'text' ? mode.text : undefined
}
const pairsOf = (line: Line | undefined): readonly Pair[] => (line?.kind === 'mapping' ? line.pairs : [])

/**
 * The values that the card names along each axis, in the order of the axes, each with what the slots state
 * differently for it: `differs`, by the fact that names the value. A kind of change says what it carries and its
 * level: the level is the least that the gates on the line give in that kind of change, the last where none
 * stands there; a level under what a person's approval gives stays where every such gate asks a person there.
 * `deciders` are those gates by their whole paths, each with who decides at it where nothing differs.
 */
function scopesWritten(card: Facts, label: string, deciders: ReadonlyArray<readonly [path: string, mode: string]>, differs: ReadonlyMap<string, readonly Pair[]>, map: DefinitionMap, said: Around['said'], into: string[]): Pair[] {
  const { levels, levelOfMode } = map.form
  const levelAt = (mode: string): number => levels.indexOf(Object.entries(levelOfMode).find(([each]) => each === mode)?.[1] ?? '')
  const values = new Map<Axis, Pair[]>()
  for (const [fact, text] of Object.entries(card)) {
    const scope = scopeOf(fact)
    if (scope === undefined) continue
    if (!isValueName(scope.value)) {
      into.push(said.keptWord(label, scope.value))
      continue
    }
    const binds = differs.get(fact) ?? []
    const there = new Map(binds)
    const modes = deciders.map(([path, mode]) => modeUnder(there.get(path)) ?? mode)
    const given = modes.length === 0 ? levels.length - 1 : Math.min(...modes.map(levelAt))
    const read = readLine(text)
    const stated = 'line' in read && read.line.kind === 'mapping' ? read.line.pairs : []
    const of = (key: string): string | undefined => stated.flatMap(([each, line]) => (each === key && line.kind === 'text' ? line.text : [])).at(0)
    const wished = levels.indexOf(of(SCOPE.level) ?? '')
    const stays = wished >= 0 && wished < levelAt(MODE.humanApproves) && modes.every((mode) => mode === MODE.humanApproves)
    if (scope.axis === AXIS.lane && wished >= 0 && !stays && wished !== given) into.push(said.levelGiven(scope.value, levels[given]))
    const lane: Pair[] = [[SCOPE.change, word(asKey(of(SCOPE.change) ?? '') || scope.value)], [SCOPE.level, word(levels[stays ? wished : given])]]
    values.set(scope.axis, [...(values.get(scope.axis) ?? []), [scope.value, mapping([...(binds.length > 0 ? [[SCOPE.binds, mapping(binds)] satisfies Pair] : []), ...(scope.axis === AXIS.lane ? lane : [])])]])
  }
  return Object.values(AXIS).flatMap((axis) => (values.has(axis) ? [[axis, mapping(values.get(axis) ?? [])] satisfies Pair] : []))
}
