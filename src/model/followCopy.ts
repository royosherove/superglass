import { usedFiles } from '../files/refs'
import { entryOf } from '../files/table'
import type { DocFile } from '../files/table'
import { shapeIntoLook, shapeOutOfLook } from '../look/palette'
import { becomeConcept } from './become'
import { pastBound, pastBoundSays, tallyOf } from './copyLanding'
import { CONNECTOR_IS, CopyPrinter, countByKind, FLOW_LOOK, keysChangedHere, levelsOfCopy, LOOP_IS, meantFacts, opensIn, OUTERMOST, plain, SANKEY_IS, SHAPE_IS, sortOf } from './copyNote'
import type { ChangedHere } from './copyNote'
import { idOfKey, NAME_ENTRY, printKey, readPrint, writePrint } from './copyPrint'
import type { Prints, PrintSort } from './copyPrint'
import { conceptById, createNode } from './defaults'
import { openedDiagrams, subDiagramsOf } from './diagrams'
import { explanationOf, keepExplanations } from './explanation'
import { DEFAULT_FACTORY_DOC, factoryOf, withoutRefs } from './factory'
import { dropHomeLoops, homeLoopsOf, putHomeLoop } from './homeLoop'
import { footprintBounds } from './geometry'
import { layInsideCopy } from './insideCopy'
import type { InsideRefused } from './insideCopy'
import { liveDiagrams } from './insideEnds'
import { addLayerAt, addLayerBeside, layLayers } from './layerList'
import { newId } from './ids'
import { diagramIn, ownEntry } from './ownEntry'
import { laySankeys, sankeysOf } from './sankey'
import { isZone } from './shapeDiffers'
import { standsBeside } from './storey'
import { shapeThemeOf } from './themes'
import type { ArchDocument, EdgeEnd, EdgeItem, HomeLoop, ID, Layer, NodeItem, Sankey, SavedView, SubDiagram } from './types'
import { LIMITS } from './validate'

/**
 * A copy inside a shape brought up to date from its original: `followOriginal`. Pure: it reads no workspace and
 * changes nothing but the document it is handed, a draft with the main diagram open. The original is only read.
 *
 * THE RULE. The original is copied anew beside the drawing, which gives every thing of it in the words of this
 * document, and each thing is held against its print (./copyNote.ts): as it was when it was copied, as it is here and
 * as it is there now. What changed there alone is taken, and what changed here alone stays. What changed in both
 * stays as it is here and is named, unless `overwrite` takes the original. What is taken of a thing that stands here
 * is what it is; the place and the look that it has here stay, unless `looks` is `original`.
 *
 * Afterwards the print is that of the original as it is now: what was left as it is here counts from then on as
 * changed here alone. What was added here is never taken out.
 *
 * WHAT A CALLER DOES AFTERWARDS is what it does after `layInsideCopy`: it takes out the diagrams of `freed`, lets go
 * of ends of connectors that say a shape inside which is gone, and reads the ids in use anew.
 */

/** Why a thing stays as it is here though the original has it otherwise. */
export type StaysWhy =
  /** Changed here and there. */
  | 'both'
  /** Changed here and gone there. */
  | 'goneThere'
  /** Taken out here and changed there. */
  | 'goneHere'
  /** Added here and there under one id. */
  | 'twice'
  /** What is inside it was changed here, and the original no longer has that inside. */
  | 'inside'
  /** The file does not say what was copied. */
  | 'unknown'
  /** A connector or a loop between shapes of which one is not here. */
  | 'noShape'

/** One thing of a copy, as a sentence names it. */
export interface Thing {
  /** The diagram of this document that the thing is in. */
  diagram: ID
  sort: PrintSort
  id: ID
  /** The words of the thing, as they are here, or there where it is not here. */
  name: string
}

export interface Stays extends Thing {
  why: StaysWhy
}

export interface Followed {
  ok: true
  came: ChangedHere
  went: ChangedHere
  taken: ChangedHere
  /** How many things that stay what they are took the place or the look of the original (`looks`). */
  looked: number
  /** The connectors and loops of the drawing's own that went because a shape that they joined did. */
  wentAlong: Thing[]
  /** Changed here alone, and left so. */
  changedHere: ChangedHere
  /** Changed in both, or not to be told: named one by one. */
  stays: Stays[]
  /** Diagrams further in that came with a new shape. */
  diagrams: ID[]
  /** New shapes that lie on one that stood here: each of the two lies where its own drawing has it. */
  onAnother: { diagram: ID; shape: NodeItem; on: NodeItem }[]
  /** Every diagram that a shape came into or changed in, and those shapes. */
  touched: ReadonlyMap<SubDiagram, readonly NodeItem[]>
  freed: ID[]
  /** Those of `freed` that were made or changed here: they go only where the original is taken over that. */
  freedChanged: ID[]
  filesLeft?: number
  picturesLeft?: number
}

export interface FollowWays {
  /** Takes the original for what was changed here too. */
  overwrite?: boolean
  /** `original`: the places and the looks of what stands in both come from the original as well. */
  looks?: 'original'
  /** Makes the id of a new diagram ('g') or explanation ('x'): one that nothing in the document has. */
  id?: (prefix: 'g' | 'x') => ID
}

export type FollowRefused = { ok: false; why: 'tooMany'; say: string } | InsideRefused

/** The shape that the original is laid into beside the drawing. No id of a file reads so. */
const BESIDE = '\u0000beside'

/* ------------------------------------------------------------------ one thing, taken from two sides */

/** `from` for these keys and `onto` for every other one: what is not there on that side goes. */
function withKeys<T extends object>(onto: T, from: T, keys: ReadonlyArray<keyof T>): T {
  const out = { ...onto }
  for (const key of keys) {
    if (from[key] === undefined) delete out[key]
    else out[key] = from[key]
  }
  return out
}

const same = (a: unknown, b: unknown): boolean => plain(a) === plain(b)

/** The same shape as another sort, drawn as this drawing draws one: what was made its own (a colour, a size) stays. */
function asSortOf(shape: NodeItem, is: NodeItem, doc: ArchDocument): NodeItem {
  const concept = conceptById(is.concept)
  // An outline, a ready-made shape that is not here and a body of its own bring the look that they are drawn with.
  if (!concept || is.artSvg !== undefined || is.parts !== undefined || is.file !== undefined) return withKeys(shape, is, ['concept', 'was', 'kind', 'art', 'size', 'style'])
  const out = { ...shape, style: shapeOutOfLook(shape, doc.settings).style }
  becomeConcept(shapeThemeOf(doc), out, concept)
  out.style = shapeIntoLook(out, doc.settings).style
  return withKeys(out, is, ['was'])
}

/** The facts for a run that `is` has, with those that say what is meant in the drawing that `here` stands in. */
function factoryOfBoth(is: NodeItem, here: NodeItem): NodeItem['factory'] {
  const { facts, ...factory } = is.factory ?? {}
  const meantThere = meantFacts(is)
  const both = { ...Object.fromEntries(Object.entries(facts ?? {}).filter(([name]) => !Object.hasOwn(meantThere, name))), ...meantFacts(here) }
  const out = { ...factory, ...(Object.keys(both).length > 0 && { facts: both }) }
  return Object.keys(out).length > 0 ? out : undefined
}

/** A shape that is what `is` is, and that looks and lies as `looks` does. `here`: the shape as it stands in this drawing. */
function shapeOf(is: NodeItem, looks: NodeItem, here: NodeItem, doc: ArchDocument): NodeItem {
  const drawnFrom = (shape: NodeItem): unknown => [shape.artSvg, shape.parts, shape.imageSrc, shape.file]
  let out = structuredClone(looks)
  if (!same(sortOf(is), sortOf(looks))) out = asSortOf(out, is, doc)
  // A picture and a body of its own are drawn in the kind and at the size that go with them.
  else if (!same(drawnFrom(is), drawnFrom(looks))) out = withKeys(out, is, ['kind', 'art', 'size'])
  out = withKeys(out, { ...is, factory: factoryOfBoth(is, here) }, [...SHAPE_IS, 'file', 'explodesTo', 'explainedBy', 'phase', 'until', 'later', 'factory'])
  return structuredClone(out)
}

/** A connector that is what `is` is, and that looks and runs as `looks` does. */
function connectorOf(is: EdgeItem, looks: EdgeItem): EdgeItem {
  // The bends, the place of the words and the side of an end were chosen for the shapes that it ran between.
  const moved = is.source.nodeId !== looks.source.nodeId || is.target.nodeId !== looks.target.nodeId
  const end = (which: 'source' | 'target'): EdgeEnd => {
    if (is[which].nodeId !== looks[which].nodeId) return is[which]
    return is[which].inside === looks[which].inside ? looks[which] : withKeys(looks[which], is[which], ['inside', 'insideAt'])
  }
  const flow = withKeys(is.flow ?? {}, looks.flow ?? {}, FLOW_LOOK)
  const said: EdgeItem = { ...is, flow: Object.keys(flow).length > 0 ? flow : undefined }
  const out = withKeys(looks, said, [...CONNECTOR_IS, 'flow', 'explainedBy', 'phase', 'until', 'factory', ...(moved ? (['waypoints', 'waypointsApart', 'labelAlong'] as const) : [])])
  return structuredClone({ ...out, source: end('source'), target: end('target') })
}

/* ------------------------------------------------------------------ what becomes of each thing */

type Act = 'keep' | 'come' | 'take' | 'go' | StaysWhy

/** What becomes of one thing, by its print when it was copied, the one it has here and the one it has there. */
function actOn(was: string | undefined, here: string | undefined, there: string | undefined, known: boolean, overwrite: boolean): Act {
  if (here === there) return 'keep'
  const moves: Act = here === undefined ? 'come' : there === undefined ? 'go' : 'take'
  // What was added here stays, also where something else was added there under the same id. Without a print nothing tells it from what is gone there.
  if (overwrite && was === undefined && here !== undefined && (known || there === undefined)) return there === undefined ? 'keep' : 'twice'
  if (overwrite) return moves
  if (!known) return 'unknown'
  if (here === was) return moves
  if (there === was) return 'keep'
  if (was === undefined) return 'twice'
  return there === undefined ? 'goneThere' : here === undefined ? 'goneHere' : 'both'
}

/** One diagram of the copy as it is here and as it is there now, with the prints of its things. */
const onOneLine = (name: string): string => name.replace(/\s+/g, ' ').trim()
const ofConnector = ({ label }: EdgeItem): string => label
const ofLoop = ({ outLabel, backLabel }: HomeLoop): string => outLabel ?? backLabel ?? ''

interface Pair {
  word: string
  here: SubDiagram
  there: SubDiagram
  /** The print that the copy keeps; empty where it is not `known`. */
  was: Prints
  known: boolean
  is: Prints
  now: Prints
}

/** What is merged of one kind of thing. */
interface Table<T> {
  sort: PrintSort
  here: Record<ID, T>
  there: Record<ID, T>
  words: (one: T) => string
  /** The thing that is what `is` is and looks as `looks` does. `here`: as it stands in this drawing. */
  made: (is: T, looks: T, here: T) => T
  /** Whether what it names is there to be named. */
  fits?: (one: T) => boolean
  /** Another word on what becomes of a thing. */
  instead?: (does: Act, one: T | undefined) => Act
  /** Told of each thing as it is laid. */
  laid?: (one: T) => void
}

const byId = <T extends { id: ID }>(all: readonly T[]): Record<ID, T> => Object.fromEntries(all.map((one) => [one.id, one]))

/** One copy on its way to its original as it is now. */
class Following {
  readonly came: string[] = []
  readonly went: string[] = []
  readonly taken: string[] = []
  readonly left: string[] = []
  readonly stays: Stays[] = []
  readonly diagrams: ID[] = []
  readonly onAnother: Followed['onAnother'] = []
  readonly touched = new Map<SubDiagram, NodeItem[]>()
  looked = 0
  readonly wentAlong: Thing[] = []

  private readonly doc: ArchDocument
  private readonly ways: FollowWays
  private readonly id: (prefix: 'g' | 'x') => ID
  /** The diagrams of the copy here, by their ids in the original. */
  private readonly levels: Map<string, SubDiagram>
  /** The same diagrams of the original as it is now, laid beside the drawing. */
  private readonly anew: ReadonlyMap<string, SubDiagram>
  private readonly wordOf: ReadonlyMap<ID, string>
  private readonly now: ReadonlyMap<string, Prints>
  private readonly pairs: Pair[]
  private readonly arriving: SubDiagram[] = []
  /** Whether anything in a diagram of the copy, or further in, is not as it was copied. */
  readonly changedWithin: (diagram: ID) => boolean

  constructor(doc: ArchDocument, levels: Map<string, SubDiagram>, beside: ArchDocument, anew: ReadonlyMap<string, SubDiagram>, ways: FollowWays, id: (prefix: 'g' | 'x') => ID) {
    this.doc = doc
    this.ways = ways
    this.id = id
    this.levels = levels
    this.anew = anew
    this.wordOf = new Map([...anew].map(([word, level]) => [level.id, word]))
    const printsHere = new CopyPrinter(doc, opensIn(levels))
    const printsThere = new CopyPrinter(beside, opensIn(anew))
    this.now = new Map([...anew].map(([word, level]) => [word, printsThere.diagram(level)]))
    this.pairs = [...levels].flatMap(([word, here]) => {
      const there = anew.get(word)
      const was = readPrint(here.copyPrint)
      return there ? [{ word, here, there, was: was ?? new Map(), known: was !== undefined, is: printsHere.diagram(here), now: this.now.get(word) as Prints }] : []
    })
    this.changedWithin = this.readChanges(printsHere)
    // The original has these no more: where a shape still opens one here, it is a diagram of this drawing.
    for (const [word, level] of levels) {
      if (anew.has(word)) continue
      delete level.copyLevel
      delete level.copyPrint
    }
  }

  private readChanges(printsHere: CopyPrinter): (diagram: ID) => boolean {
    const mine = new Set([...this.levels.values()].map((level) => level.id))
    const changed = new Set<ID>()
    for (const [word, level] of this.levels) {
      const was = readPrint(level.copyPrint) ?? this.now.get(word)
      if (!was || keysChangedHere(was, printsHere.diagram(level)).length > 0) changed.add(level.id)
    }
    return (diagram) => {
      const walked = [diagram]
      const met = new Set(walked)
      // The list grows while it is walked.
      for (const one of walked) {
        if (changed.has(one) || !mine.has(one)) return true
        for (const { explodesTo } of Object.values(diagramIn(this.doc.diagrams, one)?.nodes ?? {})) {
          if (explodesTo === undefined || met.has(explodesTo) || !diagramIn(this.doc.diagrams, explodesTo)) continue
          met.add(explodesTo)
          walked.push(explodesTo)
        }
      }
      return false
    }
  }

  /** Brings every diagram of the copy up to date, and lays those that come. */
  run(): void {
    const openedThere = new Set([...this.anew.values()].flatMap(({ nodes }) => Object.values(nodes).flatMap(({ explodesTo }) => (explodesTo === undefined ? [] : [explodesTo]))))
    /** Whether the shape opens a diagram that was changed here and that no shape of the original opens any more. */
    const losesInside = (shape: NodeItem | undefined): boolean => {
      const word = [...this.levels].find(([, level]) => level.id === shape?.explodesTo)?.[0]
      if (word === undefined) return false
      const there = this.anew.get(word)
      return (there === undefined || !openedThere.has(there.id)) && this.changedWithin(shape?.explodesTo as ID)
    }
    for (const pair of this.pairs) this.follow(pair, losesInside)
    // The list grows while it is walked: a chain of a thousand levels nests no call.
    for (const diagram of this.arriving) {
      this.doc.diagrams = { ...this.doc.diagrams, [diagram.id]: diagram }
      this.diagrams.push(diagram.id)
      for (const shape of Object.values(diagram.nodes)) this.land(diagram, this.opensHere(shape))
      this.came.push(...[...(this.now.get(diagram.copyLevel as string) as Prints).keys()].filter((key) => /^[ne]:/.test(key)))
    }
  }

  /** The shape opening the diagram that stands here for the one it opens there, which comes where none stands. */
  private opensHere(shape: NodeItem): NodeItem {
    const word = shape.explodesTo === undefined ? undefined : this.wordOf.get(shape.explodesTo)
    if (word === undefined) return shape
    let stands = this.levels.get(word)
    if (!stands) {
      const comes = this.anew.get(word) as SubDiagram
      stands = { ...comes, nodes: { ...comes.nodes }, id: this.id('g'), copyLevel: word, copyPrint: writePrint(this.now.get(word) as Prints) }
      this.levels.set(word, stands)
      this.arriving.push(stands)
    }
    return { ...shape, explodesTo: stands.id }
  }

  private land(diagram: SubDiagram, shape: NodeItem): void {
    diagram.nodes[shape.id] = shape
    const landed = this.touched.get(diagram)
    if (landed) landed.push(shape)
    else this.touched.set(diagram, [shape])
  }

  private stay(why: StaysWhy, { here }: Pair, sort: PrintSort, id: ID, name: string): void {
    this.stays.push({ why, diagram: here.id, sort, id, name: onOneLine(name) })
  }

  private actOn({ was, is, now, known }: Pair, key: string): Act {
    return actOn(was.get(key), is.get(key), now.get(key), known, this.ways.overwrite === true)
  }

  /** Whether a thing is not what it was, and not what it is there either. */
  private changedAlone({ was, is, now, known }: Pair, key: string): boolean {
    return known && is.get(key) !== was.get(key) && is.get(key) !== now.get(key)
  }

  /** Merges the things of one kind of a diagram, and answers those that stand then. */
  private merged<T extends { id: ID }>(pair: Pair, { sort, here, there, words, made, fits, instead, laid }: Table<T>): Record<ID, T> {
    const { was, is, now } = pair
    const out = { ...here }
    const looksToo = this.ways.looks === 'original'
    const lay = (one: T): void => {
      out[one.id] = one
      laid?.(one)
    }
    for (const key of new Set([...is.keys(), ...now.keys(), ...was.keys()])) {
      if (!key.startsWith(printKey(sort, ''))) continue
      const id = idOfKey(key)
      const one = ownEntry(here, id)
      const other = ownEntry(there, id)
      // Gone here and there alike.
      if (!one && !other) continue
      const act = this.actOn(pair, key)
      const does = instead?.(act, one) ?? act
      if (does === 'go') {
        delete out[id]
        this.went.push(key)
      } else if ((does === 'come' || does === 'take') && other) {
        if (fits && !fits(other)) this.stay('noShape', pair, sort, id, words(other))
        else {
          lay(one ? made(other, looksToo ? other : one, one) : structuredClone(other))
          ;(one ? this.taken : this.came).push(key)
        }
      } else {
        if (does !== 'keep') this.stay(does as StaysWhy, pair, sort, id, words((one ?? other) as T))
        else if (this.changedAlone(pair, key)) this.left.push(key)
        if (!looksToo || !one || !other || does === 'twice') continue
        const turned = made(one, other, one)
        if (same(turned, one)) continue
        lay(turned)
        this.looked += 1
      }
    }
    return out
  }

  /** A thing goes because a shape that it joined did: it is told as gone, and not among what stays. */
  private goesAlong(here: SubDiagram, sort: 'connector' | 'loop', id: ID, name: string): void {
    this.wentAlong.push({ diagram: here.id, sort, id, name: onOneLine(name) })
    const left = this.left.lastIndexOf(printKey(sort, id))
    if (left >= 0) this.left.splice(left, 1)
    const said = this.stays.findIndex((one) => one.diagram === here.id && one.sort === sort && one.id === id)
    if (said >= 0) this.stays.splice(said, 1)
  }

  private follow(pair: Pair, losesInside: (shape: NodeItem | undefined) => boolean): void {
    const { here, there, is, now } = pair
    // Read before a shape goes: a loop is none without its shapes.
    const loopsHere = byId(homeLoopsOf(here))
    const stood = here.nodes
    const laid: ID[] = []
    here.nodes = this.merged<NodeItem>(pair, {
      sort: 'shape',
      here: here.nodes,
      there: there.nodes,
      words: (shape) => shape.label,
      made: (of, looks, stands) => shapeOf(of, looks, stands, this.doc),
      instead: (does, shape) => ((does === 'go' || does === 'take') && !this.ways.overwrite && losesInside(shape) ? 'inside' : does),
      laid: (shape) => laid.push(shape.id),
    })
    for (const id of laid) this.land(here, this.opensHere(here.nodes[id]))
    this.layersFor(pair)
    this.seeWhatLiesOn(here, laid.filter((id) => !Object.hasOwn(stood, id)))

    // What joins shapes comes where each of them is the shape that it is there.
    const twice = new Set(this.stays.filter((one) => one.why === 'twice' && one.diagram === here.id && one.sort === 'shape').map((one) => one.id))
    const join = (...ids: readonly ID[]): boolean => ids.every((id) => Object.hasOwn(here.nodes, id) && !twice.has(id))
    here.edges = this.merged<EdgeItem>(pair, {
      sort: 'connector',
      here: here.edges,
      there: there.edges,
      words: ofConnector,
      made: connectorOf,
      fits: ({ source, target }) => join(source.nodeId, target.nodeId),
    })
    for (const connector of Object.values(here.edges)) {
      const { id, source, target } = connector
      if (Object.hasOwn(here.nodes, source.nodeId) && Object.hasOwn(here.nodes, target.nodeId)) continue
      delete here.edges[id]
      this.goesAlong(here, 'connector', id, ofConnector(connector))
    }
    const loops = this.merged<HomeLoop>(pair, {
      sort: 'loop',
      here: loopsHere,
      there: byId(homeLoopsOf(there)),
      words: ofLoop,
      made: (of, looks) => structuredClone(withKeys(looks, of, LOOP_IS)),
      fits: (loop) => join(loop.home, loop.end, ...(loop.out ?? []), ...(loop.back ?? [])),
    })
    // A loop goes with a shape that it joined, as a connector does.
    for (const loop of Object.values(loops)) {
      const { id, home, end } = loop
      if (Object.hasOwn(here.nodes, home) && Object.hasOwn(here.nodes, end)) continue
      delete loops[id]
      this.goesAlong(here, 'loop', id, ofLoop(loop))
    }
    const sankeys = this.merged<Sankey>(pair, { sort: 'sankey', here: byId(sankeysOf(here)), there: byId(sankeysOf(there)), words: () => '', made: (of, looks) => structuredClone(withKeys(looks, of, SANKEY_IS)) })
    here.views = Object.values(this.merged<SavedView>(pair, { sort: 'view', here: byId(here.views), there: byId(there.views), words: (view) => view.name, made: (of, looks) => structuredClone(withKeys(looks, of, ['name'])) }))
    dropHomeLoops(here, Object.keys(loopsHere).filter((id) => !Object.hasOwn(loops, id)))
    for (const loop of Object.values(loops)) if (loop !== ownEntry(loopsHere, loop.id)) putHomeLoop(here, loop)
    laySankeys(here, Object.keys(sankeys).length > 0 ? sankeys : undefined)

    for (const layer of here.layers) {
      const other = there.layers.find((one) => one.id === layer.id)
      if (!other) continue
      const key = printKey('layer', layer.id)
      if (is.has(key) && now.has(key)) layer.name = this.name(pair, key, 'layer', layer.name, other.name)
      if (this.ways.looks === 'original') this.layerAsThere(here, layer, other)
    }
    here.name = this.name(pair, NAME_ENTRY, 'diagram', here.name, there.name)
    if (this.ways.looks === 'original' && there.background !== undefined && !same(here.background, there.background)) {
      here.background = there.background
      this.looked += 1
    }
    this.printAnew(pair)
  }

  /** The name that a layer or a diagram has then. One that is no word of the original stays. */
  private name(pair: Pair, key: string, sort: PrintSort, mine: string, theirs: string): string {
    if (!pair.was.has(key) && (pair.known || key === NAME_ENTRY)) return mine
    const does = this.actOn(pair, key)
    if (does === 'take') {
      this.taken.push(key)
      return theirs
    }
    if (does !== 'keep') this.stay(does as StaysWhy, pair, sort, idOfKey(key), mine)
    else if (this.changedAlone(pair, key)) this.left.push(key)
    return mine
  }

  /** Finds the new shapes of a diagram that lie on one of its layer that is not new. A zone holds what lies on it. */
  private seeWhatLiesOn(here: SubDiagram, fresh: readonly ID[]): void {
    if (fresh.length === 0) return
    const news = new Set(fresh)
    const standing = Object.values(here.nodes).filter((shape) => !news.has(shape.id) && !isZone(shape))
    const bounds = standing.map(footprintBounds)
    for (const id of fresh) {
      const shape = here.nodes[id]
      if (isZone(shape)) continue
      const { minX, maxX, minZ, maxZ } = footprintBounds(shape)
      const at = bounds.findIndex((one, i) => standing[i].layerId === shape.layerId && minX < one.maxX && one.minX < maxX && minZ < one.maxZ && one.minZ < maxZ)
      if (at >= 0) this.onAnother.push({ diagram: here.id, shape, on: standing[at] })
    }
  }

  /** Each layer that a shape stands on now and that is not here comes, over the nearest one below it there. */
  private layersFor({ here, there }: Pair): void {
    const stoodOn = new Set(Object.values(here.nodes).map(({ layerId }) => layerId))
    there.layers.forEach((layer, at) => {
      if (!stoodOn.has(layer.id) || here.layers.some(({ id }) => id === layer.id)) return
      const below = there.layers.slice(0, at).findLast(({ id }) => here.layers.some((one) => one.id === id))
      const place = below ? here.layers.findIndex(({ id }) => id === below.id) + 1 : 0
      // Beside the layer that it stands beside there, where that is here.
      if (below && below === there.layers[at - 1] && standsBeside(there.layers, at)) addLayerBeside(here.layers, place - 1, structuredClone(layer))
      else addLayerAt(here.layers, place, structuredClone(layer))
    })
  }

  private layerAsThere(here: SubDiagram, layer: Layer, there: Layer): void {
    const turned: Layer = { ...structuredClone(there), name: layer.name }
    if (here.layers[0].id === layer.id) delete turned.beside
    if (same(turned, layer)) return
    layLayers(
      here,
      here.layers.map((one) => (one.id === layer.id ? turned : one)),
    )
    this.looked += 1
  }

  /** From here on the copy is held against the original as it is now. */
  private printAnew({ word, here, was, known, is, now }: Pair): void {
    const print = new Map(now)
    // What was added here is no copy of what the original has under the same id: it takes no print, and stays the next time too.
    if (known) for (const [key, one] of is) if (!was.has(key) && key !== NAME_ENTRY && now.has(key) && now.get(key) !== one) print.delete(key)
    if (word === OUTERMOST && known && !was.has(NAME_ENTRY)) print.delete(NAME_ENTRY)
    // The same print stays as it is written: a copy that is as its original does not change its file.
    if (!known || print.size !== was.size || [...print].some(([key, one]) => was.get(key) !== one)) here.copyPrint = writePrint(print)
  }

  /** What stories say of what went from a diagram that stands goes, as where a shape is removed. */
  letGoOfStories(): void {
    for (const { here, is } of this.pairs) {
      if (!this.doc.factory) return
      const gone = (sort: PrintSort, all: object): Set<ID> => new Set([...is.keys()].filter((key) => key.startsWith(printKey(sort, '')) && !Object.hasOwn(all, idOfKey(key))).map(idOfKey))
      const nodes = gone('shape', here.nodes)
      const edges = gone('connector', here.edges)
      if (nodes.size + edges.size > 0) this.doc.factory = withoutRefs(this.doc.factory, { nodes, edges, diagram: here.id })
    }
  }
}

/** The explanations, the files and the kinds of work that the things that came name, from the document that they were laid in. */
function bringNamed(doc: ArchDocument, beside: ArchDocument): void {
  const contents = liveDiagrams(doc).map(({ content }) => content)
  const shapes = contents.flatMap(({ nodes }) => Object.values(nodes))
  const connectors = contents.flatMap(({ edges }) => Object.values(edges))
  const shown = new Set([...shapes, ...connectors].map(({ explainedBy }) => explainedBy))
  keepExplanations(doc, [...shown].flatMap((id) => (explanationOf(doc, id) ? [] : (explanationOf(beside, id) ?? []))))
  const files = [...usedFiles({ ...doc, files: beside.files })].filter((id) => !entryOf(doc, id))
  if (files.length > 0) doc.files = { ...doc.files, ...Object.fromEntries(files.map((id) => [id, entryOf(beside, id) as DocFile])) }
  const here = new Set(factoryOf(doc).kinds.map(({ id }) => id))
  const named = new Set([...shapes.map(({ factory }) => factory?.makes), ...connectors.flatMap(({ factory }) => [factory?.carries, factory?.only])])
  const kinds = factoryOf(beside).kinds.filter(({ id }) => !here.has(id) && named.has(id))
  if (kinds.length > 0) doc.factory = { ...structuredClone(DEFAULT_FACTORY_DOC), ...doc.factory, kinds: [...factoryOf(doc).kinds, ...kinds] }
}

/** Why the document would hold too much; undefined where it does not. `freed` are not counted. */
function tooMuch(doc: ArchDocument, freed: readonly ID[], levels: Iterable<SubDiagram>): string | undefined {
  const stays = liveDiagrams(doc).flatMap(({ id, content }) => (id !== null && freed.includes(id) ? [] : [content]))
  const past = pastBound({ ...tallyOf([]), diagrams: 0, explanations: 0, kinds: 0 }, { ...tallyOf(stays), diagrams: Object.keys(subDiagramsOf(doc)).length - freed.length, explanations: Object.keys(doc.explanations ?? {}).length, kinds: factoryOf(doc).kinds.length })
  if (past) return `${pastBoundSays(past)}.`
  return [...levels].some(({ layers }) => layers.length > LIMITS.layers) ? `that would make more than ${LIMITS.layers} layers in one diagram, and a diagram keeps ${LIMITS.layers} at the most.` : undefined
}

/** Brings the copy that begins with the diagram `outermost` of `doc` up to date from its original, in place (the head of this file says how). */
export function followOriginal(doc: ArchDocument, outermost: SubDiagram, original: ArchDocument, ways: FollowWays = {}): Followed | FollowRefused {
  const id = ways.id ?? newId
  const levels = levelsOfCopy(doc, outermost)
  const opened = openedDiagrams(doc)

  // The original is laid beside the drawing in place of the copy: every id that it names is then one of this document.
  const mine = new Set([...levels.values()].map((level) => level.id))
  const beside: ArchDocument = {
    ...doc,
    nodes: { ...doc.nodes, [BESIDE]: { ...createNode({ kind: 'box', layerId: doc.groundLayerId }), id: BESIDE } },
    diagrams: Object.fromEntries(Object.entries(subDiagramsOf(doc)).filter(([one]) => !mine.has(one))),
    ...(doc.explanations && { explanations: { ...doc.explanations } }),
  }
  let laidBeside = 0
  const laid = layInsideCopy(beside, { diagram: null, shape: BESIDE }, original, { phase: outermost.copyPhase, id: (prefix) => (prefix === 'x' ? id('x') : `${BESIDE}${(laidBeside += 1)}`) })
  if (!laid.ok) return laid
  const besides = subDiagramsOf(beside)
  const following = new Following(doc, levels, beside, new Map([[OUTERMOST, besides[laid.id]], ...laid.inside.map((one): [string, SubDiagram] => [one.from, besides[one.id]])]), ways, id)
  following.run()
  bringNamed(doc, beside)
  following.letGoOfStories()

  const still = openedDiagrams(doc)
  const freed = [...opened].filter((one) => !still.has(one))
  const { came, went, taken, looked, wentAlong, left, stays, diagrams, onAnother, touched } = following
  const freedChanged = freed.filter((one) => following.changedWithin(one))
  const past = came.length > 0 ? tooMuch(doc, freed, levels.values()) : undefined
  if (past !== undefined) return { ok: false, why: 'tooMany', say: past }
  return {
    ok: true,
    came: countByKind(came),
    went: countByKind(went),
    taken: countByKind(taken),
    looked,
    wentAlong,
    changedHere: countByKind(left),
    stays,
    diagrams,
    onAnother,
    touched,
    freed,
    freedChanged,
    ...(came.length + taken.length > 0 && { filesLeft: laid.filesLeft, picturesLeft: laid.picturesLeft }),
  }
}
