import { READ_BOUNDS } from './definitionText'
import { PACK_PREFIX, PART, CARD_SHAPE, entryOf, formsOf } from './map'
import type { DefinitionMap } from './map'
import { writeLine } from './oneLine'
import type { Line, Pair } from './oneLine'
import { sentences } from './said'
import type { Around } from './slotKeys'
import { BLOCK, CARD_FACT, FACT, FORM, HEAD, ITEM, SLOT, asKey, keyOf } from './words'
import type { Block } from './words'
import { CARD_LABEL, asFacts } from './write'

/**
 * The tree of a definition file as the operations that draw it: the other half of `writeDefinition`. The head is
 * the card; the stations and the gates of the line stand in one row from west to east, joined in the order of the
 * file, with the forms of a station in a column south of it and the gates that stand on no line at the east end;
 * the platform and the product stand each in a row on a layer of their own, south of the line and its forms, so
 * that no shape lies over another in the flat view. A key of a slot is a fact of its shape, and a path that a slot
 * uses is a connector where the path has a shape.
 *
 * Nothing of the file is refused for what it says: what is not drawn is counted by its kind, and no word of the
 * file stands in a refusal, a kind or a count. The words of the file go into labels and facts alone.
 */

/** One operation of a drawing, as plain data. */
export type Operation =
  | { readonly op: 'updateLayer'; readonly layer: string; readonly name: string }
  | { readonly op: 'addLayer'; readonly name: string }
  | { readonly op: 'addShape'; readonly id: string; readonly concept: string; readonly label: string; readonly layer: string; readonly position: { readonly x: number; readonly z: number }; readonly factory?: { readonly facts: Readonly<Record<string, string>> } }
  | { readonly op: 'connect'; readonly from: string; readonly to: string; readonly factory?: { readonly role: 'uses' } }

/** What the file holds and the drawing does not, each by its own kind. */
export const LEFT_OUT = {
  /** The name, where a label has no room for it. */
  name: 'name',
  /** The file names another map than the one that reads it. */
  otherMap: 'otherMap',
  /** The values of the scopes, the constraints, the preferences of the head and the standing checks. */
  scopes: HEAD.scopes,
  constraints: HEAD.constraints,
  prefer: HEAD.prefer,
  invariants: HEAD.invariants,
  /** A key of the head that the form does not have. */
  headKey: 'headKey',
  /** A block that is no list of items or no mapping of slots. */
  block: 'block',
  /** An item of the line that names no station and no gate, or a gate a second time. */
  lineItem: 'lineItem',
  /** An item of the line that names a gate which does not stand under the gates. */
  gateNotThere: 'gateNotThere',
  /** A slot that holds no keys. */
  notASlot: 'notASlot',
  /** A slot that does not say what it is: drawn as a plain slot. */
  noIs: 'noIs',
  /** A slot that is something the map does not know: drawn as a plain slot. */
  unknownIs: 'unknownIs',
  /** A form that the map does not list for its station. */
  formNotOfTheMap: 'formNotOfTheMap',
  /** A key of a form, of a slot or of an item of the line that the form does not have; forms that are no mapping count as one. */
  formKey: 'formKey',
  slotKey: 'slotKey',
  /** A part whose name a file cannot hold. */
  partName: 'partName',
  /** A fact that says nothing; one whose name or whose text a shape has no room for; one fact more than a shape holds. */
  noText: 'noText',
  factName: 'factName',
  factValue: 'factValue',
  facts: 'facts',
} as const
type LeftOutKind = (typeof LEFT_OUT)[keyof typeof LEFT_OUT]

/** Why nothing is drawn: the file is no definition or is one of another form; or it holds more than a drawing opens with. */
export type NotDrawn = { readonly kind: 'own'; readonly key: 'notADefinition' | 'otherForm' } | { readonly kind: 'tooMany'; readonly shapes: number; readonly connectors: number; readonly most: number }

/** The operations on a new drawing, the name of the drawing, how much is drawn, and how much of each kind is not. */
export interface Drawn {
  readonly name: string
  readonly operations: readonly Operation[]
  readonly slots: number
  readonly forms: number
  readonly checks: number
  readonly leftOut: ReadonlyArray<{ readonly kind: LeftOutKind; readonly count: number }>
}

/** The form that is read. */
const FORM_NUMBER = '1'
const FIRST_REVISION = '1'
/** The pack's shape for a slot that says itself what it is. */
const PLAIN_SLOT = `${PACK_PREFIX}slot`
/** The layers, from the lowest: a slot of the platform is known by the name of its layer. */
const LAYER = { product: 'Product', platform: 'Platform', line: 'Line' } as const
const LAYER_OF: Readonly<Record<Block, string>> = { line: LAYER.line, gates: LAYER.line, platform: LAYER.platform, product: LAYER.product }
/** From one shape of a row to the next, and from a station to its form. */
const APART = 300
const SLOT_KEYS: ReadonlySet<string> = new Set(Object.values(SLOT))
const USABLE_ID = /^[A-Za-z][A-Za-z0-9_.:-]*$/
const GATE_WORD = 'gate'
const NO_LABEL = 'Slot'
const CARD_ID = 'card'

/** A slot of the file: its block and key, what it is, its keys that become facts, its forms, and the paths that it uses. */
interface Slot {
  readonly block: Block
  readonly key: string
  readonly is: string | undefined
  readonly pairs: readonly Pair[]
  readonly forms: readonly Pair[]
  readonly uses: readonly Line[]
}

const valueAt = (pairs: readonly Pair[], key: string): Line | undefined => pairs.find(([each]) => each === key)?.[1]
const textOf = (line: Line | undefined): string | undefined => (line?.kind === 'text' ? line.text : undefined)
const pathOf = (slot: Slot): string => `${slot.block}.${slot.key}`

/** The operations that draw the head of a definition file on a new drawing whose one layer is `ground`; or why nothing is drawn. */
export function definitionDrawn(head: readonly Pair[], map: DefinitionMap, ground: string): Drawn | { readonly refused: NotDrawn } {
  const form = head.at(0)
  if (form === undefined || form[0] !== HEAD.definition || form[1].kind !== 'text') return { refused: { kind: 'own', key: 'notADefinition' } }
  if (form[1].text !== FORM_NUMBER) return { refused: { kind: 'own', key: 'otherForm' } }

  const counted = new Map<LeftOutKind, number>()
  const leave = (kind: LeftOutKind, count = 1): void => {
    if (count > 0) counted.set(kind, (counted.get(kind) ?? 0) + count)
  }
  const stated = new Map(head)
  const known: ReadonlySet<string> = new Set(Object.values(HEAD))
  leave(LEFT_OUT.headKey, head.filter(([key]) => !known.has(key)).length)
  leave(LEFT_OUT.scopes, entriesOf(stated.get(HEAD.scopes)).reduce((sum, axis) => sum + Math.max(1, entriesOf(axis).length), 0))
  for (const key of [HEAD.constraints, HEAD.prefer, HEAD.invariants] as const) leave(key, entriesOf(stated.get(key)).length)
  if (textOf(stated.get(HEAD.map)) !== map.map) leave(LEFT_OUT.otherMap)

  /* The slots, block by block, in the order of the file. */
  const slot = (block: Block, key: string, line: Line): Slot[] => {
    if (line.kind !== 'mapping') {
      leave(LEFT_OUT.notASlot)
      return []
    }
    const kept = line.pairs.filter(([each]) => SLOT_KEYS.has(each) && each !== SLOT.is && each !== SLOT.forms && each !== SLOT.uses)
    leave(LEFT_OUT.slotKey, line.pairs.filter(([each]) => !SLOT_KEYS.has(each) && each !== ITEM.station).length)
    const uses = valueAt(line.pairs, SLOT.uses)
    const forms = valueAt(line.pairs, SLOT.forms)
    if (forms !== undefined && forms.kind !== 'mapping') leave(LEFT_OUT.formKey)
    return [{ block, key, is: textOf(valueAt(line.pairs, SLOT.is)), pairs: kept, forms: pairsOf(forms), uses: uses === undefined ? [] : uses.kind === 'list' ? uses.items : [uses] }]
  }
  const under = (block: Block): readonly Pair[] => {
    const line = stated.get(block)
    if (line !== undefined && line.kind !== 'mapping') leave(LEFT_OUT.block)
    return pairsOf(line)
  }
  const gates = under(BLOCK.gates)
  const gateAt = new Map(gates)
  const items = stated.get(HEAD.line)
  if (items !== undefined && items.kind !== 'list') leave(LEFT_OUT.block)
  const onLine = new Set<string>()
  const row = (items?.kind === 'list' ? items.items : []).flatMap((item): Slot[] => {
    const pairs = pairsOf(item)
    const station = textOf(valueAt(pairs, ITEM.station))
    if (station !== undefined) return slot(BLOCK.line, station, item)
    const gate = textOf(valueAt(pairs, ITEM.gate))
    const line = gate === undefined || onLine.has(gate) ? undefined : gateAt.get(gate)
    if (gate === undefined || line === undefined) {
      leave(gate === undefined || onLine.has(gate) ? LEFT_OUT.lineItem : LEFT_OUT.gateNotThere)
      return []
    }
    onLine.add(gate)
    leave(LEFT_OUT.slotKey, pairs.length - 1)
    return slot(BLOCK.gates, gate, line)
  })
  const aside = gates.flatMap(([key, line]) => (onLine.has(key) ? [] : slot(BLOCK.gates, key, line)))
  const platform = under(BLOCK.platform).flatMap(([key, line]) => slot(BLOCK.platform, key, line))
  const product = under(BLOCK.product).flatMap(([key, line]) => slot(BLOCK.product, key, line))
  const slots = [...row, ...aside, ...platform, ...product]

  /* The forms that the map lists for their station; the paths that have a shape; and what a drawing opens with. */
  const formsOfSlot = new Map(
    slots.map((each): [Slot, readonly Pair[]] => {
      const listed = each.block === BLOCK.line && each.is !== undefined ? formsOf(map, each.is) : []
      const drawn = each.forms.filter(([is]) => listed.includes(is) && entryOf(map, is)?.part === PART.form)
      leave(LEFT_OUT.formNotOfTheMap, each.forms.length - drawn.length)
      return [each, drawn]
    }),
  )
  const forms = [...formsOfSlot.values()].reduce((sum, each) => sum + each.length, 0)
  const paths = new Set(slots.map(pathOf))
  const usedOf = new Map(slots.map((each): [Slot, { readonly joined: string[]; readonly kept: Line[] }] => [each, usesOf(each, paths)]))
  const shapes = 1 + slots.length + forms
  const connectors = Math.max(0, row.length - 1) + forms + [...usedOf.values()].reduce((sum, each) => sum + each.joined.length, 0)
  if (shapes > READ_BOUNDS.shapes || connectors > READ_BOUNDS.connectors) return { refused: { kind: 'tooMany', shapes, connectors, most: shapes > READ_BOUNDS.shapes ? READ_BOUNDS.shapes : READ_BOUNDS.connectors } }

  /* The ids: the block, a dot and the key where that is an id which no other shape has; else one of the reader's own. */
  const natural = new Set([...paths, ...slots.flatMap((each) => (formsOfSlot.get(each) ?? []).map(([is]) => `${pathOf(each)}.${is}`))])
  const taken = new Set<string>([CARD_ID])
  const idOf = (wished: string, block: Block): string => {
    let id = wished
    for (let number = 1; !isId(id) || taken.has(id); number += 1) {
      id = `${block}.${NO_LABEL.toLowerCase()}-${number}`
      if (natural.has(id)) id = ''
    }
    taken.add(id)
    return id
  }
  const ids = new Map<string, string>()
  const idAt = new Map(slots.map((each): [Slot, string] => [each, idOf(pathOf(each), each.block)]))
  for (const [each, id] of idAt) if (!ids.has(pathOf(each))) ids.set(pathOf(each), id)

  /* The card. */
  const around: Around = { map, said: sentences(String), forAll: new Map(), axes: new Set(), keys: [], gone: [] }
  const roomed = (facts: ReadonlyArray<readonly [string, string]>): { readonly factory?: { readonly facts: Readonly<Record<string, string>> } } => {
    const fit = facts.filter(([name, text]) => {
      const why = text === '' ? LEFT_OUT.noText : name.length > READ_BOUNDS.factName ? LEFT_OUT.factName : text.length > READ_BOUNDS.factValue ? LEFT_OUT.factValue : undefined
      if (why !== undefined) leave(why)
      return why === undefined
    })
    leave(LEFT_OUT.facts, fit.length - READ_BOUNDS.facts)
    return fit.length === 0 ? {} : { factory: { facts: Object.fromEntries(fit.slice(0, READ_BOUNDS.facts)) } }
  }
  const written = textOf(stated.get(HEAD.name)) ?? ''
  const named = written !== '' && written.length <= READ_BOUNDS.label
  if (written !== '' && !named) leave(LEFT_OUT.name)
  const name = named ? written : ''
  const factory = textOf(stated.get(HEAD.factory)) ?? ''
  const revision = textOf(stated.get(HEAD.revision)) ?? FIRST_REVISION
  const cardFacts: [string, string][] = [...(asKey(name) === factory ? [] : [[CARD_FACT.factory, factory] satisfies [string, string]]), ...(revision === FIRST_REVISION ? [] : [[CARD_FACT.revision, revision] satisfies [string, string]])]

  /* The layers: the one that the drawing brings takes the name of the lowest that holds a shape, and each higher one is laid on top. */
  const layers = [...(product.length > 0 ? [LAYER.product] : []), ...(platform.length > 0 ? [LAYER.platform] : []), LAYER.line]
  const operations: Operation[] = [{ op: 'updateLayer', layer: ground, name: layers[0] }, ...layers.slice(1).map((each): Operation => ({ op: 'addLayer', name: each }))]
  operations.push({ op: 'addShape', id: CARD_ID, concept: CARD_SHAPE, label: named ? name : CARD_LABEL, layer: LAYER.line, position: { x: -APART, z: -APART }, ...roomed(cardFacts) })

  /* The shapes: each row from west to east in the order of the file, and the forms of a station south of it. */
  const shapeOf = (each: Slot, x: number, z: number): Operation => {
    const id = idAt.get(each) ?? ''
    const entry = each.is === undefined ? undefined : entryOf(map, each.is)
    if (each.is === undefined) leave(LEFT_OUT.noIs)
    else if (entry === undefined && !map.open.includes(each.is)) leave(LEFT_OUT.unknownIs)
    const concept = entry?.shape ?? PLAIN_SLOT
    const label = labelOf(each.key, each.block)
    const saysKey = id !== pathOf(each) || keyOf({ id, concept, label }, each.block) !== each.key
    const used = usedOf.get(each)?.kept ?? []
    const facts: [string, string][] = [
      ...(each.is !== undefined && entry?.shape === undefined ? [[FACT.is, each.is] satisfies [string, string]] : []),
      ...(saysKey ? [[FACT.key, each.key] satisfies [string, string]] : []),
      ...asFacts(each.pairs, label, around),
      ...(used.length > 0 ? [[SLOT.uses, writeLine({ kind: 'list', items: used })] satisfies [string, string]] : []),
    ]
    return { op: 'addShape', id, concept, label, layer: LAYER_OF[each.block], position: { x, z }, ...roomed(facts) }
  }
  const joins: Operation[] = []
  const stand = (inRow: readonly Slot[], from = 0, south = 0): void => inRow.forEach((each, at) => operations.push(shapeOf(each, APART * (from + at), APART * south)))
  const mostForms = Math.max(0, ...[...formsOfSlot.values()].map((each) => each.length))
  stand(row)
  row.forEach((station, at) => {
    ;(formsOfSlot.get(station) ?? []).forEach(([is, line], south) => {
      const id = idOf(`${pathOf(station)}.${is}`, BLOCK.line)
      const admit = textOf(valueAt(pairsOf(line), FORM.admit))
      leave(LEFT_OUT.formKey, pairsOf(line).filter(([key]) => key !== FORM.admit).length)
      operations.push({ op: 'addShape', id, concept: entryOf(map, is)?.shape ?? PLAIN_SLOT, label: labelOf(is, BLOCK.line), layer: LAYER.line, position: { x: APART * at, z: APART * (south + 1) }, ...roomed([[FACT.is, is], ...(admit === undefined ? [] : [[FACT.admit, admit] satisfies [string, string]])]) })
      joins.push({ op: 'connect', from: id, to: idAt.get(station) ?? '' })
    })
  })
  stand(aside, row.length)
  stand(platform, 0, mostForms + 2)
  stand(product, 0, mostForms + (platform.length > 0 ? 3 : 2))
  leave(LEFT_OUT.partName, around.keys.length)

  /* The connectors: along the line, from each form into its station, and from a slot to each that it uses. */
  row.slice(1).forEach((each, at) => operations.push({ op: 'connect', from: idAt.get(row[at]) ?? '', to: idAt.get(each) ?? '' }))
  operations.push(...joins)
  for (const each of slots) for (const path of usedOf.get(each)?.joined ?? []) operations.push({ op: 'connect', from: idAt.get(each) ?? '', to: ids.get(path) ?? '', factory: { role: 'uses' } })

  const leftOut = Object.values(LEFT_OUT).flatMap((kind) => (counted.has(kind) ? [{ kind, count: counted.get(kind) ?? 0 }] : []))
  return { name, operations, slots: slots.length, forms, checks: 0, leftOut }
}

const pairsOf = (line: Line | undefined): readonly Pair[] => (line?.kind === 'mapping' ? line.pairs : [])
/** The entries of a mapping or a list; one for any other value, none for a missing one. */
const entriesOf = (line: Line | undefined): readonly Line[] => (line === undefined ? [] : line.kind === 'mapping' ? line.pairs.map(([, value]) => value) : line.kind === 'list' ? line.items : [line])

/** Whether an operation takes this as the id of a shape. */
const isId = (id: string): boolean => id.length <= READ_BOUNDS.id && USABLE_ID.test(id)

/** A key as a label: blanks for its hyphens and a capital first letter; a gate ends in the word that its key leaves out. */
function labelOf(key: string, block: Block): string {
  const words = key.replaceAll('-', ' ').trim()
  const label = words === '' || words.length > READ_BOUNDS.label - GATE_WORD.length - 1 ? NO_LABEL : `${words[0].toUpperCase()}${words.slice(1)}`
  return block === BLOCK.gates ? `${label} ${GATE_WORD}` : label
}

/**
 * The paths that a slot uses: `joined` are those at the head of the list that have a shape of their own, each
 * once: they become connectors. From the first path that has none, or that is the slot itself, the rest stays in
 * the fact, so that the list is written again in its order.
 */
function usesOf(slot: Slot, paths: ReadonlySet<string>): { readonly joined: string[]; readonly kept: Line[] } {
  const joined = new Set<string>()
  const first = slot.uses.findIndex((line) => {
    const path = textOf(line)
    const joins = path !== undefined && paths.has(path) && path !== pathOf(slot)
    if (joins) joined.add(path)
    return !joins
  })
  return { joined: [...joined], kept: first === -1 ? [] : slot.uses.slice(first) }
}
