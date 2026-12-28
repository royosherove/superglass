import { conceptById, KINDS } from './defaults'
import { resolveNodeFactory } from './factory'
import { pointInFootprint } from './geometry'
import { PatternWork, readPattern, readWildcards } from './labelPattern'
import { meaningOf } from './lineMeaning'
import type { LineMeaning } from './lineMeaning'
import type { DashStyle, DiagramContent, Doer, EdgeItem, EdgeRouting, ID, Layer, NodeItem, ShapeKind } from './types'

/**
 * The filter "which shapes": the one way to say which shapes, or which connectors, of a diagram something is
 * about. An operation writes it (`updateWhere`, src/api/ops.ts), and whatever else is about some of the shapes
 * reads this one, so that no second filter is written.
 *
 * A filter is plain data (texts, booleans, lists, a nested `not`), so JSON keeps it. What somebody wrote is read
 * by `readShapeFilter` and `readConnectorFilter` (src/api/filterRead.ts), which hold it to the catalogue and
 * answer the filter AS READ: a filter again, with each concept by its id, each kind, family, routing and dash as
 * the catalogue spells it, each colour as a document stores it and every "one or more" as a list. The tests here
 * take a filter as read and compare to the letter. Pure: the model and nothing else.
 */

/** The id or the label of a shape. */
export type ShapeRef = string
/** The id or the name of a layer. */
export type LayerRef = string
/** A colour: `#rgb` / `#rrggbb`, or the id of a palette swatch such as `"blue"`. */
export type ColorInput = string

/** A list of values means "any of these". */
type OneOrMore<T> = T | T[]

/**
 * Which shapes a rule is about. Every field given must hold (they are joined with "and"); a list in a field
 * means any of its values. `{}` matches every shape.
 */
export interface ShapeFilter {
  /** Concept ids or names: `"database"`, `["queue", "work-queue"]`. */
  concept?: OneOrMore<string>
  kind?: OneOrMore<ShapeKind>
  /** Sections of the concept catalogue: `"Agents"`, `"Harnesses"`, `"Architecture"`… */
  family?: OneOrMore<string>
  /** Who does the work at the shape, as a run reads it: `"agent"`, `["person", "code"]`. Nobody does at a shape that takes no part in a run. */
  does?: OneOrMore<Doer>
  /** Layer names or ids. */
  layer?: OneOrMore<LayerRef>
  /** The whole label, case ignored, with `*` for any run of characters: `"*DB"`, `"Order*"`, `"*queue*"`. */
  label?: string
  /** A regular expression the label must contain a match of (case ignored): `"^(api|bff)\\b"`. */
  labelMatches?: string
  /** Fill colour: a palette name or `#rrggbb`. */
  fill?: ColorInput
  /** Inside this zone (its id or label). */
  in?: ShapeRef
  /** true: shapes with at least one connector; false: shapes with none. */
  connected?: boolean
  /** true: shapes that open a sub-diagram; false: shapes that do not. */
  hasSubDiagram?: boolean
  locked?: boolean
  /** Whose state is this word, or one of a list, case and white space ignored: `"planned"`, `["open", "closed"]`. A shape with no state matches no word. */
  state?: OneOrMore<string>
  /** Only among these shapes (ids or labels). */
  among?: ShapeRef[]
  /** Leaves out the shapes this filter matches. */
  not?: ShapeFilter
}

/** Which connectors a rule is about. Same rules as `ShapeFilter`; `from` / `to` / `touches` filter by the shapes at the ends. */
export interface ConnectorFilter {
  /** The whole label with `*` wildcards, case ignored. `""` matches connectors without a label. */
  label?: string
  labelMatches?: string
  /** The shape the connector starts at: one shape (id or label) or a shape filter. */
  from?: ShapeRef | ShapeFilter
  to?: ShapeRef | ShapeFilter
  /** Either end. */
  touches?: ShapeRef | ShapeFilter
  routing?: OneOrMore<EdgeRouting>
  dash?: OneOrMore<DashStyle>
  /** Line colour: a name, `#rrggbb` or `"auto"`. */
  color?: ColorInput
  /** true: connectors between two layers; false: connectors within one layer. */
  crossLayer?: boolean
  /** What the connector says of its two shapes: one word or a list, the connectors that say one of them. */
  means?: OneOrMore<LineMeaning>
  not?: ConnectorFilter
}

/** The values a filter's `kind` is held to: every kind of shape, in the catalogue's order. */
export const SHAPE_KINDS = Object.keys(KINDS) as ShapeKind[]

/* ------------------------------------------------------------------- names */

/** A name as it is compared: white space made one, trimmed, lower case. */
export function nameKey(text: string): string {
  return text.replace(/\s+/g, ' ').trim().toLowerCase()
}

/** True where two names are the same but for their case and their white space. */
export function sameName(a: string, b: string): boolean {
  return nameKey(a) === nameKey(b)
}

/** Where the shapes that a reference could mean are looked up: by an id, by a label to the letter, by a name as `nameKey` makes one. */
interface ShapeLookups {
  byId(id: string): NodeItem | undefined
  labelled(label: string): NodeItem[]
  named(name: string): NodeItem[]
}

/** Shapes that an id-or-label reference could mean: the shape of that id, else those that wear it as their label to the letter, else those of that name. */
function referredTo(reference: string, { byId, labelled, named }: ShapeLookups): NodeItem[] {
  const shape = byId(reference)
  if (shape) return [shape]
  const exact = labelled(reference)
  if (exact.length > 0) return exact
  const wanted = nameKey(reference)
  return wanted ? named(wanted) : []
}

/** True where a reference is the id of a shape of this diagram: no label is asked for it. */
const isIdIn = (content: Pick<DiagramContent, 'nodes'>, reference: string): boolean => Object.hasOwn(content.nodes, reference)

/** Shapes of a diagram that an id-or-label reference could mean. */
export function matchShapes(content: DiagramContent, reference: string): NodeItem[] {
  let nodes: NodeItem[] | undefined
  const all = (): NodeItem[] => (nodes ??= Object.values(content.nodes))
  return referredTo(reference, {
    byId: (id) => (isIdIn(content, id) ? content.nodes[id] : undefined),
    labelled: (label) => all().filter((n) => n.label === label),
    named: (name) => all().filter((n) => nameKey(n.label) === name),
  })
}

/** Shapes by what they are called, as they were when they were listed. */
export interface ShapesByName {
  /** The shapes that an id-or-label reference could mean: what `matchShapes` answers of a diagram of these shapes. */
  called(reference: string): NodeItem[]
  /** Lists one shape more, behind the others. */
  add(shape: NodeItem): void
  /** Lists a listed shape by the label that it has now, in the place among the others that it had. */
  renamed(shape: NodeItem): void
}

/** A shape with the label that it was listed by, since the shape itself may be renamed where it stands, and its place among the others. */
interface Listed {
  shape: NodeItem
  label: string
  at: number
}

/** The first index of a list in the order of `at` whose entry stands at this place or behind it. */
function indexAt(list: readonly Listed[], at: number): number {
  let [low, high] = [0, list.length]
  while (low < high) {
    const middle = (low + high) >> 1
    if (list[middle].at < at) low = middle + 1
    else high = middle
  }
  return low
}

/** Shapes by a key, those of one key in the order of `at`. */
interface Lists {
  of(key: string): NodeItem[]
  add(one: Listed): void
  take(one: Listed): void
}

/** Shapes by a key that is made of the label of each; made at the first asking, since a key may cost as much as its label is long. */
function listsBy(keyOf: (label: string) => string, all: () => Iterable<Listed>): Lists {
  let lists: Map<string, Listed[]> | undefined
  const put = (into: Map<string, Listed[]>, one: Listed): void => {
    const key = keyOf(one.label)
    const list = into.get(key)
    if (list) list.splice(indexAt(list, one.at), 0, one)
    else into.set(key, [one])
  }
  const made = (): Map<string, Listed[]> => {
    if (lists) return lists
    lists = new Map()
    for (const one of all()) put(lists, one)
    return lists
  }
  return {
    of: (key) => made().get(key)?.map(({ shape }) => shape) ?? [],
    add: (one) => {
      if (lists) put(lists, one)
    },
    take: (one) => {
      const list = lists?.get(keyOf(one.label))
      list?.splice(indexAt(list, one.at), 1)
    },
  }
}

/**
 * These shapes by their ids, their labels and their names, for as long as they stay as they are, join by `add`
 * or are said to be `renamed`. The labels are listed at the first reference that is no id, the names at the first that no label is to the letter.
 */
export function shapesByName(shapes: readonly NodeItem[]): ShapesByName {
  const byId = new Map<ID, Listed>(shapes.map((shape, at) => [shape.id, { shape, label: shape.label, at }]))
  const all = (): Iterable<Listed> => byId.values()
  const labelled = listsBy((label) => label, all)
  const named = listsBy(nameKey, all)
  const lists = [labelled, named]
  const listAt = (shape: NodeItem, at: number): void => {
    const one = { shape, label: shape.label, at }
    byId.set(shape.id, one)
    for (const list of lists) list.add(one)
  }
  const renamed = (shape: NodeItem): void => {
    const was = byId.get(shape.id)
    if (!was || was.label === shape.label) return
    for (const list of lists) list.take(was)
    listAt(shape, was.at)
  }
  const lookups: ShapeLookups = { byId: (id) => byId.get(id)?.shape, labelled: labelled.of, named: named.of }
  return { called: (reference) => referredTo(reference, lookups), add: (shape) => listAt(shape, byId.size), renamed }
}

/** `shapesByName` for a list that no shape joins (the bars of one Sankey for every end of its links): the asking alone. */
export const shapesMatcher = (shapes: readonly NodeItem[]): ShapesByName['called'] => shapesByName(shapes).called

/**
 * The two tests of a label, as one asking counts them (src/model/labelPattern.ts): `label` is the whole label as
 * names are compared, with `*` for any run of characters and `?` for one (`Order*`, `*DB`, `*queue*`);
 * `labelMatches` is a regular expression that the label holds somewhere. Case is ignored in both. The asking
 * makes each pattern once: a filter is asked in every diagram and at every level it holds.
 */
function labelTests(filter: Pick<ShapeFilter, 'label' | 'labelMatches'>, work: PatternWork, path: string): Array<(label: string) => boolean> {
  const tests: Array<(label: string) => boolean> = []
  if (filter.label !== undefined) {
    const whole = work.test(work.once(readWildcards, nameKey(filter.label)), `${path}label`)
    tests.push((label) => whole(nameKey(label)))
  }
  if (filter.labelMatches !== undefined) tests.push(work.test(work.once(readPattern, filter.labelMatches), `${path}labelMatches`))
  return tests
}

/* ------------------------------------------------------------------- tests */

/**
 * For whoever works in ONE diagram, where a filter that names a layer, a zone or a shape the diagram does not
 * have (or, of a zone or a shape, has several of) is a mistake: each lookup refuses such a name in its own
 * sentence (it throws), and is told the field of the filter that said it: `layer[1]`, `in`, `not.among[0]`,
 * `from.in`.
 */
export interface StrictLookups {
  layer(reference: LayerRef, field: string): Layer
  zone(reference: ShapeRef, field: string): NodeItem
  shape(reference: ShapeRef, field: string): NodeItem
}

function listOf<T>(oneOrMore: OneOrMore<T>): T[] {
  return Array.isArray(oneOrMore) ? oneOrMore : [oneOrMore]
}

/** The values of a field that means "any of these", to ask of; nothing where the field was not written. */
function anyOf<T>(oneOrMore: OneOrMore<T> | undefined): Set<T> | undefined {
  return oneOrMore === undefined ? undefined : new Set(listOf(oneOrMore))
}

/** The shape at an end of a connector, as a filter: a shape named by its id or label is that one shape. */
function endFilter(end: ShapeRef | ShapeFilter): ShapeFilter {
  return typeof end === 'string' ? { among: [end] } : end
}

/** Whether one of the doers does the work at a shape, as a run reads it. Nobody does at a shape that takes no part in a run. */
function isWorkedBy(content: DiagramContent, node: NodeItem, doers: ReadonlySet<Doer>): boolean {
  const run = resolveNodeFactory(content, node)
  return run.role !== 'none' && doers.has(run.by)
}

/**
 * The test a shape filter makes in one diagram, of the filter as it stands when the test is made. Names of
 * layers, zones and shapes are looked up there, and a name that is not there matches nothing: that is right for
 * whatever is about every diagram of a document. With `strict` such a name is refused instead.
 *
 * `work` counts what the filter's patterns take: whoever asks several diagrams with one filter hands the same
 * count to each test, so that the whole asking has one budget.
 */
export function shapeTest(content: DiagramContent, filter: ShapeFilter, strict?: StrictLookups, work = new PatternWork()): (node: NodeItem) => boolean {
  return shapeTestAt(content, filter, strict, '', work)
}

/** `shapeTest` for a filter that stands at `path` inside another: `not.`, `from.`. */
function shapeTestAt(content: DiagramContent, filter: ShapeFilter, strict: StrictLookups | undefined, path: string, work: PatternWork): (node: NodeItem) => boolean {
  const { fill, connected, hasSubDiagram, locked } = filter
  const tests: Array<(node: NodeItem) => boolean> = []
  const concepts = anyOf(filter.concept)
  if (concepts) tests.push((node) => node.concept !== undefined && concepts.has(node.concept))
  const kinds = anyOf(filter.kind)
  if (kinds) tests.push((node) => kinds.has(node.kind))
  const families = anyOf(filter.family)
  if (families) tests.push((node) => families.has(conceptById(node.concept)?.group ?? ''))
  const doers = anyOf(filter.does)
  if (doers) tests.push((node) => isWorkedBy(content, node, doers))
  if (filter.layer !== undefined) {
    const layers = listOf(filter.layer)
    const ids = new Set<ID>()
    layers.forEach((reference, i) => {
      const found = content.layers.find((l) => l.id === reference) ?? content.layers.find((l) => sameName(l.name, reference))
      if (found) ids.add(found.id)
      else if (strict) ids.add(strict.layer(reference, `${path}layer${layers.length > 1 ? `[${i}]` : ''}`).id)
    })
    tests.push((node) => ids.has(node.layerId))
  }
  for (const holds of labelTests(filter, work, path)) tests.push((node) => holds(node.label))
  if (fill !== undefined) tests.push((node) => node.style.fill.toLowerCase() === fill)
  if (filter.in !== undefined) {
    const candidates = matchShapes(content, filter.in).filter((n) => n.kind === 'zone')
    const zone = candidates.length === 1 ? candidates[0] : strict?.zone(filter.in, `${path}in`)
    tests.push((node) => zone !== undefined && node !== zone && node.layerId === zone.layerId && pointInFootprint(zone, node.position))
  }
  if (connected !== undefined) {
    const ends = new Set<ID>()
    for (const edge of Object.values(content.edges)) ends.add(edge.source.nodeId).add(edge.target.nodeId)
    tests.push((node) => ends.has(node.id) === connected)
  }
  if (hasSubDiagram !== undefined) tests.push((node) => Boolean(node.explodesTo) === hasSubDiagram)
  if (locked !== undefined) tests.push((node) => Boolean(node.locked) === locked)
  if (filter.state !== undefined) {
    const states = new Set(listOf(filter.state).map(nameKey))
    tests.push((node) => node.state !== undefined && states.has(nameKey(node.state)))
  }
  if (filter.among) {
    const ids = new Set<ID>()
    let called: ShapesByName['called'] | undefined
    filter.among.forEach((reference, i) => {
      if (!called && !isIdIn(content, reference)) called = shapesMatcher(Object.values(content.nodes))
      const found = called ? called(reference) : [content.nodes[reference]]
      if (found.length === 1) ids.add(found[0].id)
      else if (strict) ids.add(strict.shape(reference, `${path}among[${i}]`).id)
    })
    tests.push((node) => ids.has(node.id))
  }
  if (filter.not) {
    const excluded = shapeTestAt(content, filter.not, strict, `${path}not.`, work)
    tests.push((node) => !excluded(node))
  }
  return (node) => tests.every((test) => test(node))
}

/** How many letters these labels have together. */
const lettersOf = (labelled: ReadonlyArray<{ label: string }>): number => labelled.reduce((all, { label }) => all + label.length, 0)

/** How often the two tests of a label (`labelTests`) read each label that is held against this filter. */
const labelsRead = ({ label, labelMatches }: Pick<ShapeFilter, 'label' | 'labelMatches'>): number => [label, labelMatches].filter((written) => written !== undefined).length

/**
 * How many letters of labels a shape filter reads in one diagram: `tested`, the letters of the shapes that are held
 * against it, once for each of its tests of a label, and `listed`, those of every shape of the diagram, once for
 * each field that looks a shape up by what it is called. A shape that is named by its id costs none.
 */
function lettersOfShapeFilter(content: DiagramContent, filter: ShapeFilter, tested: () => number, listed: () => number): number {
  const looksUp = [filter.among ?? [], filter.in === undefined ? [] : [filter.in]].filter((references) => references.some((one) => !isIdIn(content, one)))
  const own = labelsRead(filter)
  return (own > 0 ? own * tested() : 0) + (looksUp.length > 0 ? looksUp.length * listed() : 0) + (filter.not ? lettersOfShapeFilter(content, filter.not, tested, listed) : 0)
}

/** How many letters of labels `shapeTest` with this filter reads, held against every shape of the diagram. */
export function lettersOfShapeRule(content: DiagramContent, filter: ShapeFilter): number {
  const all = (): number => lettersOf(Object.values(content.nodes))
  return lettersOfShapeFilter(content, filter, all, all)
}

/** How many letters of labels `connectorTest` with this filter reads, held against every connector of the diagram: its own labels, and those of the shapes at the ends that the filter asks. */
export function lettersOfConnectorRule(content: DiagramContent, filter: ConnectorFilter): number {
  const edges = Object.values(content.edges)
  const own = labelsRead(filter)
  const atEnds = (ends: ReadonlyArray<'source' | 'target'>): number => lettersOf(edges.flatMap((edge) => ends.map((end) => content.nodes[edge[end].nodeId] ?? { label: '' })))
  const endRules: Array<[ConnectorFilter['from'], ReadonlyArray<'source' | 'target'>]> = [
    [filter.from, ['source']],
    [filter.to, ['target']],
    [filter.touches, ['source', 'target']],
  ]
  let letters = own > 0 ? own * lettersOf(edges) : 0
  for (const [rule, ends] of endRules) {
    if (rule !== undefined) letters += lettersOfShapeFilter(content, endFilter(rule), () => atEnds(ends), () => lettersOf(Object.values(content.nodes)))
  }
  return letters + (filter.not ? lettersOfConnectorRule(content, filter.not) : 0)
}

/** The test a connector filter makes in one diagram: as `shapeTest`, with the shapes at a connector's ends tested there too. */
export function connectorTest(content: DiagramContent, filter: ConnectorFilter, strict?: StrictLookups, work = new PatternWork()): (edge: EdgeItem) => boolean {
  return connectorTestAt(content, filter, strict, '', work)
}

function connectorTestAt(content: DiagramContent, filter: ConnectorFilter, strict: StrictLookups | undefined, path: string, work: PatternWork): (edge: EdgeItem) => boolean {
  const { color, crossLayer } = filter
  const tests: Array<(edge: EdgeItem) => boolean> = []
  const end = (id: ID): NodeItem | undefined => content.nodes[id]
  for (const holds of labelTests(filter, work, path)) tests.push((edge) => holds(edge.label))
  if (filter.from !== undefined) {
    const from = shapeTestAt(content, endFilter(filter.from), strict, `${path}from.`, work)
    tests.push((edge) => Boolean(end(edge.source.nodeId) && from(end(edge.source.nodeId)!)))
  }
  if (filter.to !== undefined) {
    const to = shapeTestAt(content, endFilter(filter.to), strict, `${path}to.`, work)
    tests.push((edge) => Boolean(end(edge.target.nodeId) && to(end(edge.target.nodeId)!)))
  }
  if (filter.touches !== undefined) {
    const touches = shapeTestAt(content, endFilter(filter.touches), strict, `${path}touches.`, work)
    tests.push((edge) => [edge.source.nodeId, edge.target.nodeId].some((id) => Boolean(end(id) && touches(end(id)!))))
  }
  const routings = anyOf(filter.routing)
  if (routings) tests.push((edge) => routings.has(edge.routing))
  const dashes = anyOf(filter.dash)
  if (dashes) tests.push((edge) => dashes.has(edge.style.dash))
  if (color !== undefined) tests.push((edge) => edge.style.color.toLowerCase() === color)
  // A connector that says nothing matches no word.
  const meanings = anyOf(filter.means)
  if (meanings) tests.push((edge) => meanings.has(meaningOf(edge) as LineMeaning))
  if (crossLayer !== undefined) {
    tests.push((edge) => {
      const a = end(edge.source.nodeId)
      const b = end(edge.target.nodeId)
      return Boolean(a && b) && (a!.layerId !== b!.layerId) === crossLayer
    })
  }
  if (filter.not) {
    const excluded = connectorTestAt(content, filter.not, strict, `${path}not.`, work)
    tests.push((edge) => !excluded(edge))
  }
  return (edge) => tests.every((test) => test(edge))
}
