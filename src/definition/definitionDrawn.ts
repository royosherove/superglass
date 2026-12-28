import { namesInFile } from './conditionValues'
import { READ_BOUNDS } from './definitionText'
import { PACK_PREFIX, PART, CARD_SHAPE, entryOf, formsOf } from './map'
import type { DefinitionMap } from './map'
import { writeLine } from './oneLine'
import type { Line, Pair } from './oneLine'
import { sentences } from './said'
import type { Around } from './slotKeys'
import { APART, ONE_ROW, columnsFor, slotsInRows } from './slotRows'
import { AXIS, BLOCK, CARD_FACT, CHECK_FACT, FACT, FORM, GATE_WORD, HEAD, INVARIANT, ITEM, PLATFORM_LAYER, SCOPE, SLOT, asKey, constraintFact, keyOf, scopeFact, withFact } from './words'
import type { Block } from './words'
import { CARD_LABEL, FIRST_REVISION, FORM_NUMBER, asFacts, isValueName, typedNeed } from './write'

/**
 * The tree of a definition file as the operations that draw it: the other half of `writeDefinition`. The head is
 * the card; the stations and the gates of the line stand in one row from west to east, joined in the order of the
 * file, with the forms of a station south of it, beside the one line that joins them all to it, each under the
 * label of its shape, and the gates that stand on no line at the east end; the platform and the product stand each
 * in a row on a layer of their own, south of the line and its forms and half a step apart, so that no shape lies
 * over another in the flat view and what goes to the product passes between the names of the platform. Where one of
 * the two has more slots than fit beside the line, both are laid in rows (slotRows.ts). A key of a slot is a fact of
 * its shape, and a path that a slot uses is a connector where the path has a shape. The constraints, the preferences
 * and the values of the scopes are facts of the card; what a value states differently for a slot is a fact of that
 * slot, behind its own; and each standing check is a shape of its own on the lowest layer, south of all others,
 * drawn whole or not at all.
 *
 * Nothing of the file is refused for what it says: what is not drawn is counted by its kind, and no word of the
 * file stands in a refusal, a kind or a count. The words of the file go into labels and facts alone.
 */

interface Place {
  readonly x: number
  readonly z: number
}
/** A connector of a drawing: its two ends, and where the drawing says it, the sides that it leaves and enters by and its one bend. */
interface Connect {
  readonly op: 'connect'
  readonly from: string
  readonly to: string
  readonly fromSide?: 'e' | 's' | 'w'
  readonly fromOffset?: number
  readonly toSide?: 'n' | 's'
  readonly toOffset?: number
  readonly waypoints?: readonly Place[]
  readonly factory?: { readonly role: 'uses' }
}

/** One operation of a drawing, as plain data. */
export type Operation =
  | { readonly op: 'updateLayer'; readonly layer: string; readonly name: string }
  | { readonly op: 'addLayer'; readonly name: string }
  | { readonly op: 'addShape'; readonly id: string; readonly concept: string; readonly label: string; readonly layer: string; readonly position: Place; readonly factory?: { readonly facts: Readonly<Record<string, string>> } }
  | Connect

/** What the file holds and the drawing does not, each by its own kind. */
export const LEFT_OUT = {
  /** The name, where a label has no room for it. */
  name: 'name',
  /** The file names another map than the one that reads it. */
  otherMap: 'otherMap',
  /** A thing of the scopes, of the constraints, of the preferences or a standing check that is not as the form writes it, or that no drawing can hold whole. */
  scopes: HEAD.scopes,
  constraints: HEAD.constraints,
  prefer: HEAD.prefer,
  invariants: HEAD.invariants,
  /** What a value of a scope states differently for a path that is no slot of the file. */
  bindsNoSlot: 'bindsNoSlot',
  /** A standing check more than a drawing has room for. */
  checksBeyond: 'checksBeyond',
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

/** The pack's shape for a slot that says itself what it is. */
const PLAIN_SLOT = `${PACK_PREFIX}slot`
/** The shape of a standing check. */
const CHECK_SHAPE = PLAIN_SLOT
/** The layers, from the lowest: a slot of the platform is known by the name of its layer. */
const LAYER = { checks: 'Standing checks', product: 'Product', platform: PLATFORM_LAYER, line: 'Line' } as const
const LAYER_OF: Readonly<Record<Block, string>> = { line: LAYER.line, gates: LAYER.line, platform: LAYER.platform, product: LAYER.product }
/**
 * The forms of a station hang on one line that runs south from its middle: a column east of that line, half way to
 * the next station, so that the line and the one of the next station pass beside every name. Where they are more
 * than one column holds and the station before has no forms, they stand in pairs, west and east of the line: read row
 * by row they are in the order of the file, and so they are written again. What the station uses leaves it `usesOut`
 * of half its side east of that line.
 */
const FORMS = { beside: APART / 2, apart: 225, column: 3, usesOut: 0.5 } as const
const SLOT_KEYS: ReadonlySet<string> = new Set(Object.values(SLOT))
const USABLE_ID = /^[A-Za-z][A-Za-z0-9_.:-]*$/
const NO_LABEL = 'Slot'
const NO_CHECK_LABEL = 'Check'
const CARD_ID = 'card'
const CHECK_KEYS: ReadonlySet<string> = new Set(Object.values(INVARIANT))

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
/** Whether a name of the file is a key as the writer writes one: only such a name becomes part of the name of a fact. */
const isKey = (name: string): boolean => name !== '' && asKey(name) === name
const saysNothing = (line: Line): boolean => line.kind === 'nothing' || (line.kind === 'text' && line.text.trim() === '')

/** A standing check that is drawn: the id that the file says, the label of its shape, and its facts. */
interface Check {
  readonly id: string
  readonly label: string
  readonly facts: ReadonlyArray<readonly [string, string]>
}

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

  /* The standing checks, in the order of the file: an id is taken by the first that says it, and those that a drawing has no room for are counted. */
  const around: Around = { map, said: sentences(String), forAll: new Map(), axes: new Set(), inFile: () => namesInFile([]), rules: [], keys: [], gone: [] }
  const invariants = stated.get(HEAD.invariants)
  if (invariants !== undefined && invariants.kind !== 'list') leave(LEFT_OUT.invariants)
  const saidIds = new Set<string>()
  const whole = (invariants?.kind === 'list' ? invariants.items : []).flatMap((item): Check[] => {
    const id = textOf(valueAt(pairsOf(item), INVARIANT.id))
    const first = id !== undefined && !saidIds.has(asKey(id) || id)
    if (id !== undefined) saidIds.add(asKey(id) || id)
    const check = first ? checkOf(pairsOf(item), id, around) : undefined
    if (check === undefined) leave(LEFT_OUT.invariants)
    return check === undefined ? [] : [check]
  })
  const checks = whole.slice(0, READ_BOUNDS.shapes - shapes)
  leave(LEFT_OUT.checksBeyond, whole.length - checks.length)

  /* The ids: the block, a dot and the key where that is an id which no other shape has; else one of the reader's own. */
  const natural = new Set([...paths, ...slots.flatMap((each) => (formsOfSlot.get(each) ?? []).map(([is]) => `${pathOf(each)}.${is}`)), ...checks.map((each) => `${HEAD.invariants}.${each.id}`)])
  const taken = new Set<string>([CARD_ID])
  const idOf = (wished: string, group: string, word = NO_LABEL): string => {
    let id = wished
    for (let number = 1; !isId(id) || taken.has(id); number += 1) {
      id = `${group}.${word.toLowerCase()}-${number}`
      if (natural.has(id)) id = ''
    }
    taken.add(id)
    return id
  }
  const ids = new Map<string, string>()
  const idAt = new Map(slots.map((each): [Slot, string] => [each, idOf(pathOf(each), each.block)]))
  for (const [each, id] of idAt) if (!ids.has(pathOf(each))) ids.set(pathOf(each), id)

  /* The card. */
  const fitted = (facts: ReadonlyArray<readonly [string, string]>): ReadonlyArray<readonly [string, string]> => {
    const fit = facts.filter(([name, text]) => {
      const why = text === '' ? LEFT_OUT.noText : name.length > READ_BOUNDS.factName ? LEFT_OUT.factName : text.length > READ_BOUNDS.factValue ? LEFT_OUT.factValue : undefined
      if (why !== undefined) leave(why)
      return why === undefined
    })
    leave(LEFT_OUT.facts, fit.length - READ_BOUNDS.facts)
    return fit.slice(0, READ_BOUNDS.facts)
  }
  const roomed = (facts: ReadonlyArray<readonly [string, string]>): { readonly factory?: { readonly facts: Readonly<Record<string, string>> } } => saidBy(fitted(facts))
  const written = textOf(stated.get(HEAD.name)) ?? ''
  const named = written !== '' && written.length <= READ_BOUNDS.label
  if (written !== '' && !named) leave(LEFT_OUT.name)
  const name = named ? written : ''
  const factory = textOf(stated.get(HEAD.factory)) ?? ''
  const revision = textOf(stated.get(HEAD.revision)) ?? FIRST_REVISION
  const ofTheHead: [string, string][] = [...(asKey(name) === factory ? [] : [[CARD_FACT.factory, factory] satisfies [string, string]]), ...(revision === FIRST_REVISION ? [] : [[CARD_FACT.revision, revision] satisfies [string, string]])]

  /* What holds for every slot, what is preferred, and the values of the scopes: facts of the card, behind those of the head. */
  const constraints = stated.get(HEAD.constraints)
  const constrained = pairsOf(constraints).filter(([key]) => isKey(key))
  leave(LEFT_OUT.constraints, constraints === undefined || constraints.kind === 'mapping' ? pairsOf(constraints).length - constrained.length : 1)
  const prefer = stated.get(HEAD.prefer)
  const preferred = prefer?.kind === 'list' ? prefer.items.filter((item) => item.kind === 'text') : []
  leave(LEFT_OUT.prefer, prefer === undefined ? 0 : prefer.kind === 'list' ? prefer.items.length - preferred.length : 1)
  const scopes = stated.get(HEAD.scopes)
  if (scopes !== undefined && scopes.kind !== 'mapping') leave(LEFT_OUT.scopes)
  const values: [string, string][] = []
  const bound: Array<{ readonly fact: string; readonly path: string; readonly line: Line }> = []
  for (const [key, under] of pairsOf(scopes)) {
    const axis = Object.values(AXIS).find((each) => each === key)
    if (axis === undefined || under.kind !== 'mapping') {
      leave(LEFT_OUT.scopes)
      continue
    }
    for (const [value, says] of under.pairs) {
      if (says.kind !== 'mapping' || !isValueName(value)) {
        leave(LEFT_OUT.scopes)
        continue
      }
      const lane = [SCOPE.change, SCOPE.level].flatMap((each): Pair[] => {
        const line = valueAt(says.pairs, each)
        return axis === AXIS.lane && line?.kind === 'text' ? [[each, line]] : []
      })
      const binds = valueAt(says.pairs, SCOPE.binds)
      leave(LEFT_OUT.scopes, says.pairs.length - lane.length - (binds?.kind === 'mapping' ? 1 : 0))
      const fact = scopeFact(axis, value)
      values.push([fact, writeLine({ kind: 'mapping', pairs: lane })])
      for (const [path, line] of pairsOf(binds)) bound.push({ fact, path, line })
    }
  }
  const onCard = fitted([
    ...ofTheHead,
    ...constrained.map(([key, value]): [string, string] => [constraintFact(key), typedNeed(value)]),
    ...(preferred.length > 0 ? [[CARD_FACT.prefer, writeLine({ kind: 'list', items: preferred })] satisfies [string, string]] : []),
    ...values,
  ])

  /* What a value states differently for a slot is a fact of that slot: the slot of a path is found by one look, and a value that the card does not name states nothing. */
  const onTheCard = new Set(onCard.map(([fact]) => fact))
  const differsOf = new Map(slots.map((each): [Slot, [string, string][]] => [each, []]))
  const differsAt = new Map<string, [string, string][]>()
  for (const [each, differs] of differsOf) if (!differsAt.has(pathOf(each))) differsAt.set(pathOf(each), differs)
  for (const { fact, path, line } of bound) {
    const differs = onTheCard.has(fact) && line.kind === 'mapping' ? differsAt.get(path) : undefined
    if (differs !== undefined) differs.push([fact, writeLine(line)])
    else leave(onTheCard.has(fact) && line.kind === 'mapping' ? LEFT_OUT.bindsNoSlot : LEFT_OUT.scopes)
  }

  /* The layers: the one that the drawing brings takes the name of the lowest that holds a shape, and each higher one is laid on top. */
  const layers = [...(checks.length > 0 ? [LAYER.checks] : []), ...(product.length > 0 ? [LAYER.product] : []), ...(platform.length > 0 ? [LAYER.platform] : []), LAYER.line]
  const operations: Operation[] = [{ op: 'updateLayer', layer: ground, name: layers[0] }, ...layers.slice(1).map((each): Operation => ({ op: 'addLayer', name: each }))]
  operations.push({ op: 'addShape', id: CARD_ID, concept: CARD_SHAPE, label: named ? name : CARD_LABEL, layer: LAYER.line, position: { x: -APART, z: -APART }, ...saidBy(onCard) })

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
      ...(differsOf.get(each) ?? []),
    ]
    return { op: 'addShape', id, concept, label, layer: LAYER_OF[each.block], position: { x, z }, ...roomed(facts) }
  }
  const joins: Operation[] = []
  const stand = (inRow: readonly Slot[], from = 0, south = 0): void => inRow.forEach((each, at) => operations.push(shapeOf(each, APART * (from + at), APART * south)))
  const formsAt = (at: number): readonly Pair[] => formsOfSlot.get(row[at]) ?? []
  const inPairs = (at: number): boolean => formsAt(at).length > FORMS.column && (at === 0 || formsAt(at - 1).length === 0)
  const longest = Math.max(0, ...row.map((_, at) => (inPairs(at) ? Math.ceil(formsAt(at).length / 2) : formsAt(at).length)))
  /** How many rows the longest column of forms takes: the platform and the rest stand south of it. */
  const rowsOfForms = Math.ceil((longest * FORMS.apart) / APART)
  stand(row)
  row.forEach((station, at) => {
    formsAt(at).forEach(([is, line], nth) => {
      const west = inPairs(at) && nth % 2 === 0
      const position = { x: APART * at + (west ? -FORMS.beside : FORMS.beside), z: FORMS.apart * ((inPairs(at) ? Math.floor(nth / 2) : nth) + 1) }
      const id = idOf(`${pathOf(station)}.${is}`, BLOCK.line)
      const admit = textOf(valueAt(pairsOf(line), FORM.admit))
      leave(LEFT_OUT.formKey, pairsOf(line).filter(([key]) => key !== FORM.admit).length)
      operations.push({ op: 'addShape', id, concept: entryOf(map, is)?.shape ?? PLAIN_SLOT, label: entryOf(map, is)?.label ?? labelOf(is, BLOCK.line), layer: LAYER.line, position, ...roomed([[FACT.is, is], ...(admit === undefined ? [] : [[FACT.admit, admit] satisfies [string, string]])]) })
      joins.push({ op: 'connect', from: id, to: idAt.get(station) ?? '', fromSide: west ? 'e' : 'w', toSide: 's', toOffset: 0 })
    })
  })
  stand(aside, row.length)
  /* The slots south of the line: each block in one row, or all of them in rows where one block is longer than the line. */
  const idsOf = (block: readonly Slot[]): string[] => block.map((each) => idAt.get(each) ?? '')
  const usesDrawn = slots.flatMap((each) => (usedOf.get(each)?.joined ?? []).map((path) => [idAt.get(each) ?? '', ids.get(path) ?? ''] as const))
  const ofTheLine = [...row, ...aside]
  const inRows =
    Math.max(platform.length, product.length) > Math.max(ofTheLine.length, ONE_ROW)
      ? slotsInRows({
          line: ofTheLine.map((each, at) => ({ id: idAt.get(each) ?? '', x: APART * at, ...(at < row.length && formsAt(at).length > 0 ? { out: FORMS.usesOut } : {}) })),
          south: APART * rowsOfForms,
          blocks: [idsOf(platform), idsOf(product)],
          checks: checks.length,
          uses: usesDrawn,
        })
      : undefined
  if (inRows === undefined) {
    stand(platform, 0, rowsOfForms + 2)
    stand(product, platform.length > 0 ? 0.5 : 0, rowsOfForms + (platform.length > 0 ? 3 : 2))
  } else {
    const { places } = inRows
    ;[platform, product].forEach((block, of) => block.forEach((each, at) => operations.push(shapeOf(each, places[of][at].x, places[of][at].z))))
  }
  const southmost = inRows === undefined ? APART * (rowsOfForms + 1 + (platform.length > 0 ? 1 : 0) + (product.length > 0 ? 1 : 0)) : inRows.south
  const checksInRow = inRows?.columns ?? columnsFor({ line: ofTheLine.length, south: southmost, blocks: [], checks: checks.length })
  checks.forEach((each, at) => operations.push({ op: 'addShape', id: idOf(`${HEAD.invariants}.${each.id}`, HEAD.invariants, NO_CHECK_LABEL), concept: CHECK_SHAPE, label: each.label, layer: LAYER.checks, position: { x: APART * (at % checksInRow), z: southmost + APART * (Math.floor(at / checksInRow) + 1) }, ...saidBy(each.facts) }))
  leave(LEFT_OUT.partName, around.keys.length)

  /* The connectors: along the line, from each form into its station, and from a slot to each that it uses. */
  row.slice(1).forEach((each, at) => operations.push({ op: 'connect', from: idAt.get(row[at]) ?? '', to: idAt.get(each) ?? '' }))
  operations.push(...joins)
  /*
   * What a station uses and has no place on the line stands south of it. That connector goes south beside the line of
   * the station's forms, turns in the row that is free between the forms and the platform, and comes down on its end
   * from the north: it passes between the names and through none. Where the slots stand in rows, their ways are laid
   * with them.
   */
  const placeOf = new Map(operations.flatMap((each) => (each.op === 'addShape' ? [[each.id, each.position] as const] : [])))
  const southward = (each: Slot, end: string): Pick<Connect, 'fromSide' | 'fromOffset' | 'toSide' | 'waypoints'> => {
    const laid = inRows?.wayOf(idAt.get(each) ?? '', end)
    if (laid !== undefined) return laid
    const [at, from, to] = [row.indexOf(each), placeOf.get(idAt.get(each) ?? ''), placeOf.get(end)]
    if (at < 0 || from === undefined || to === undefined || to.z <= from.z) return {}
    return { fromSide: 's', ...(formsAt(at).length > 0 ? { fromOffset: FORMS.usesOut } : {}), toSide: 'n', ...(from.x === to.x ? {} : { waypoints: [{ x: to.x, z: APART * (rowsOfForms + 1) }] }) }
  }
  for (const each of slots)
    for (const path of usedOf.get(each)?.joined ?? []) {
      const end = ids.get(path) ?? ''
      operations.push({ op: 'connect', from: idAt.get(each) ?? '', to: end, ...southward(each, end), factory: { role: 'uses' } })
    }

  const leftOut = Object.values(LEFT_OUT).flatMap((kind) => (counted.has(kind) ? [{ kind, count: counted.get(kind) ?? 0 }] : []))
  return { name, operations, slots: slots.length, forms, checks: checks.length, leftOut }
}

const pairsOf = (line: Line | undefined): readonly Pair[] => (line?.kind === 'mapping' ? line.pairs : [])
/** The facts as an operation takes them; nothing where there are none. */
const saidBy = (facts: ReadonlyArray<readonly [string, string]>): { readonly factory?: { readonly facts: Readonly<Record<string, string>> } } => (facts.length === 0 ? {} : { factory: { facts: Object.fromEntries(facts) } })

/**
 * A standing check of the file as its shape says it; nothing where the shape could not say it whole: an item
 * that names no check, that holds a key beside those of the form, or of which one value says nothing, has a name
 * that no fact takes, or finds no room on a shape. The fact `id` stands only where the label does not give the id back.
 */
function checkOf(pairs: readonly Pair[], id: string, around: Around): Check | undefined {
  const check = textOf(valueAt(pairs, INVARIANT.check))
  const values = valueAt(pairs, INVARIANT.with)
  if (check === undefined || pairs.some(([key, line]) => !CHECK_KEYS.has(key) || saysNothing(line)) || (values !== undefined && values.kind !== 'mapping')) return undefined
  const under = pairsOf(values)
  if (under.some(([key, line]) => !isKey(key) || saysNothing(line))) return undefined
  const label = labelOf(id, BLOCK.line, NO_CHECK_LABEL)
  const every = valueAt(pairs, INVARIANT.every)
  const facts: [string, string][] = [
    ...(asKey(label) === id ? [] : [[CHECK_FACT.id, id] satisfies [string, string]]),
    [CHECK_FACT.check, check],
    ...under.map(([key, value]): [string, string] => [withFact(key), typedNeed(value)]),
    ...(every === undefined ? [] : [[CHECK_FACT.every, typedNeed(every)] satisfies [string, string]]),
    ...asFacts(pairs.filter(([key]) => key === INVARIANT.onBreak || key === INVARIANT.about), label, around),
  ]
  const hasRoom = facts.length <= READ_BOUNDS.facts && facts.every(([name, text]) => name.length <= READ_BOUNDS.factName && text.length <= READ_BOUNDS.factValue)
  return hasRoom ? { id, label, facts } : undefined
}

/** Whether an operation takes this as the id of a shape. */
const isId = (id: string): boolean => id.length <= READ_BOUNDS.id && USABLE_ID.test(id)

/** A key as a label: blanks for its hyphens and a capital first letter; a gate ends in the word that its key leaves out. */
function labelOf(key: string, block: Block, none: string = NO_LABEL): string {
  const words = key.replaceAll('-', ' ').trim()
  const label = words === '' || words.length > READ_BOUNDS.label - GATE_WORD.length - 1 ? none : `${words[0].toUpperCase()}${words.slice(1)}`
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
