import { entryOf } from '../files/table'
import { sha256 } from '../files/sha256'
import { NAME_ENTRY, PRINT_LENGTH, printKey, readPrint, writePrint } from './copyPrint'
import type { Prints } from './copyPrint'
import { subDiagramsOf } from './diagrams'
import { explanationOf, orderedExplanation } from './explanation'
import { kindsOf } from './factory'
import { homeLoopsOf } from './homeLoop'
import { diagramIn } from './ownEntry'
import { phasesOf } from './phases'
import { sankeysOf } from './sankey'
import { wasSort } from './shapeWas'
import type { ArchDocument, EdgeEnd, EdgeFlow, EdgeItem, HomeLoop, ID, NodeItem, Sankey, SubDiagram, WasSort } from './types'

/**
 * WHAT A COPY INSIDE A SHAPE REMEMBERS OF ITS ORIGINAL. The outermost diagram of the copy says which diagram of the
 * workspace it was copied from, each diagram further in which one it is there, and each keeps a print: a short hash
 * of what every one of its things was. A thing whose print is another one now was changed here.
 *
 * THE PRINT IS OF WHAT THINGS ARE: ids, words, concepts, ends, layers, facts, pictures. It is not of how they lie or
 * look: a drawing that is laid out, cured, restyled or turned to a notation has changed nothing of its copies. What
 * names another thing of the document by an id of that document (an explanation, a file, a phase, a kind of work, a
 * diagram) is printed by what that thing says, so that a copy and its original give one print.
 */

/** Says of every key of a thing whether the print holds it: `is` as it stands, `read` by what it names, `look` not at all. */
type Held = 'is' | 'read' | 'look'

const SHAPE_HELD: Record<keyof NodeItem, Held> = {
  id: 'look', layerId: 'is', groupId: 'look', kind: 'read', label: 'is', labelAs: 'is', pictures: 'is', position: 'look', lift: 'look', size: 'look', rotation: 'look', style: 'look',
  concept: 'read', was: 'read', sim: 'is', imageSrc: 'is', file: 'read', locked: 'look', state: 'is', accountId: 'is', explodesTo: 'read', linkedDiagram: 'is', art: 'look', artSvg: 'is',
  parts: 'is', partsLook: 'is', factory: 'read', explainedBy: 'read', mark: 'is', startPoint: 'is', endPoint: 'is', phase: 'read', until: 'read', later: 'read',
}

const CONNECTOR_HELD: Record<keyof EdgeItem, Held> = {
  id: 'look', source: 'read', target: 'read', routing: 'look', label: 'is', labelAlong: 'look', logic: 'is', means: 'is', style: 'look', headsSaid: 'look', dashSaid: 'look', flow: 'read', waypoints: 'look', waypointsApart: 'look',
  factory: 'read', explainedBy: 'read', phase: 'read', until: 'read', value: 'is', sankey: 'is', back: 'look', bow: 'look',
}

const LOOP_HELD: Record<keyof HomeLoop, Held> = { id: 'look', home: 'is', end: 'is', color: 'look', out: 'is', back: 'is', wide: 'look', outBends: 'look', backBends: 'look', outLabel: 'is', backLabel: 'is', hidden: 'look' }

const SANKEY_HELD: Record<keyof Sankey, Held> = { id: 'look', at: 'look', along: 'look', across: 'look', unit: 'is', style: 'look', theme: 'look', fall: 'look', columns: 'look', hand: 'look' }

const FLOW_HELD: Record<keyof EdgeFlow, Held> = { enabled: 'is', speed: 'is', weight: 'is', color: 'look', size: 'look' }

const keysHeld = <T>(held: Record<keyof T, Held>, how: Held): Array<keyof T> => (Object.keys(held) as Array<keyof T>).filter((key) => held[key] === how)

/** The keys of each thing that are what it is, as they stand; `followCopy.ts` takes them from the one side or the other. */
export const SHAPE_IS = keysHeld(SHAPE_HELD, 'is')
export const CONNECTOR_IS = keysHeld(CONNECTOR_HELD, 'is')
export const LOOP_IS = keysHeld(LOOP_HELD, 'is')
export const SANKEY_IS = keysHeld(SANKEY_HELD, 'is')
export const FLOW_LOOK = keysHeld(FLOW_HELD, 'look')
const FLOW_IS = keysHeld(FLOW_HELD, 'is')

const picked = <T extends object>(from: T | undefined, keys: ReadonlyArray<keyof T>): Partial<T> => Object.fromEntries(keys.flatMap((key) => (from?.[key] === undefined ? [] : [[key, from[key]]]))) as Partial<T>

/** How a fact begins that says of a finding of the check that it is meant: said of this one drawing, and no part of what a shape is. */
export const MEANT_FACT = 'intended.'

/** The facts of a shape that say what is meant in the drawing that it stands in. */
export const meantFacts = (shape: NodeItem): Record<string, string> => Object.fromEntries(Object.entries(shape.factory?.facts ?? {}).filter(([name]) => name.startsWith(MEANT_FACT)))

/** What a shape was made as, before any turn of its drawing to a notation. */
export const sortOf = ({ concept, was, kind }: Pick<NodeItem, 'concept' | 'was' | 'kind'>): WasSort => (concept === undefined ? { kind } : was === undefined ? concept : wasSort(was))

/** A value as text that is the same for the same value: keys by their names, and no key for what is not there or says nothing. */
export function plain(value: unknown): string | undefined {
  if (Array.isArray(value)) return `[${value.map((one) => plain(one) ?? 'null').join(',')}]`
  if (typeof value !== 'object' || value === null) return value === undefined ? undefined : JSON.stringify(value)
  const parts = Object.keys(value)
    .sort()
    .flatMap((key) => {
      const said = plain((value as Record<string, unknown>)[key])
      return said === undefined ? [] : [`${JSON.stringify(key)}:${said}`]
    })
  return parts.length === 0 ? undefined : `{${parts.join(',')}}`
}

const encoder = new TextEncoder()
const printOf = (what: unknown): string => sha256(encoder.encode(plain(what) ?? '')).slice(0, PRINT_LENGTH)

/** The prints of the diagrams of one document. `opens`: how the print says the diagram that a shape opens. */
export class CopyPrinter {
  private readonly doc: ArchDocument
  private readonly opens: (diagram: ID) => string
  private readonly kinds: ReadonlyMap<string, string>
  private readonly phases: ReadonlyMap<ID, string>

  constructor(doc: ArchDocument, opens: (diagram: ID) => string) {
    this.doc = doc
    this.opens = opens
    this.kinds = new Map(kindsOf(doc).map(({ id, name }) => [id, name]))
    this.phases = new Map(phasesOf(doc).map(({ id, name }) => [id, name]))
  }

  /** What a shape and a connector alike name of the document. */
  private named({ explainedBy, phase, until }: NodeItem | EdgeItem): object {
    const explained = explanationOf(this.doc, explainedBy)
    const called = (id: ID | undefined): string | undefined => (id === undefined ? undefined : (this.phases.get(id) ?? id))
    return { explained: explained && orderedExplanation(explained).blocks, phase: called(phase), until: called(until) }
  }

  private kindName(id: string | undefined): string | undefined {
    return id === undefined ? undefined : (this.kinds.get(id) ?? id)
  }

  shape(shape: NodeItem): string {
    const { facts, makes, ...factory } = shape.factory ?? {}
    const later = shape.later?.map((entry) => ({
      from: this.phases.get(entry.from) ?? entry.from,
      label: entry.label,
      sort: 'concept' in entry && entry.concept !== undefined ? (entry.was ?? entry.concept) : 'kind' in entry && entry.kind !== undefined ? { kind: entry.kind } : undefined,
    }))
    return printOf({
      ...picked(shape, SHAPE_IS),
      ...this.named(shape),
      sort: sortOf(shape),
      file: entryOf(this.doc, shape.file)?.hash,
      opens: shape.explodesTo === undefined ? undefined : this.opens(shape.explodesTo),
      factory: { ...factory, makes: this.kindName(makes), facts: facts && Object.fromEntries(Object.entries(facts).filter(([name]) => !name.startsWith(MEANT_FACT))) },
      // A later place and a later size are of the look: an entry that says nothing else says nothing here.
      later: later?.filter(({ label, sort }) => label !== undefined || sort !== undefined),
    })
  }

  connector(connector: EdgeItem): string {
    const { carries, only, ...factory } = connector.factory ?? {}
    const end = ({ nodeId, inside }: EdgeEnd): object => ({ nodeId, inside })
    return printOf({
      ...picked(connector, CONNECTOR_IS),
      ...this.named(connector),
      source: end(connector.source),
      target: end(connector.target),
      flow: picked(connector.flow, FLOW_IS),
      factory: { ...factory, carries: this.kindName(carries), only: this.kindName(only) },
    })
  }

  /** The prints of everything that a diagram holds, and of its name. A layer that nothing stands on is none of its things. */
  diagram(diagram: SubDiagram): Map<string, string> {
    const prints = new Map<string, string>([[NAME_ENTRY, printOf(diagram.name)]])
    const stoodOn = new Set(Object.values(diagram.nodes).map(({ layerId }) => layerId))
    for (const layer of diagram.layers) if (stoodOn.has(layer.id)) prints.set(printKey('layer', layer.id), printOf(layer.name))
    for (const shape of Object.values(diagram.nodes)) prints.set(printKey('shape', shape.id), this.shape(shape))
    for (const connector of Object.values(diagram.edges)) prints.set(printKey('connector', connector.id), this.connector(connector))
    for (const loop of homeLoopsOf(diagram)) prints.set(printKey('loop', loop.id), printOf(picked(loop, LOOP_IS)))
    for (const sankey of sankeysOf(diagram)) prints.set(printKey('sankey', sankey.id), printOf(picked(sankey, SANKEY_IS)))
    for (const view of diagram.views) prints.set(printKey('view', view.id), printOf(view.name))
    return prints
  }
}

/* ------------------------------------------------------------------ the diagrams of a copy */

/** The word that stands for the outermost diagram of a copy among its levels. */
export const OUTERMOST = ''

/**
 * The diagrams of the copy that begins with this one, by the ids that they have in the original (`OUTERMOST`: the
 * main one there). They are found by opening them, through diagrams that were added here too, and never past the
 * first diagram of another copy.
 */
export function levelsOfCopy(doc: ArchDocument, outermost: SubDiagram): Map<string, SubDiagram> {
  const subs = subDiagramsOf(doc)
  const levels = new Map<string, SubDiagram>([[OUTERMOST, outermost]])
  const met = new Set<ID>([outermost.id])
  const opened = [outermost]
  // The list grows while it is walked: a chain of a thousand levels nests no call.
  for (const { nodes } of opened) {
    for (const { explodesTo } of Object.values(nodes)) {
      const inside = diagramIn(subs, explodesTo)
      if (!inside || met.has(inside.id)) continue
      met.add(inside.id)
      if (inside.copyOf !== undefined) continue
      opened.push(inside)
      if (inside.copyLevel !== undefined && !levels.has(inside.copyLevel)) levels.set(inside.copyLevel, inside)
    }
  }
  return levels
}

/** How the print of a copy says a diagram that a shape opens: by its id in the original; one that is none of the copy by the id it has here. */
export function opensIn(levels: ReadonlyMap<string, SubDiagram>): (diagram: ID) => string {
  const words = new Map([...levels].map(([word, { id }]) => [id, word]))
  return (diagram) => words.get(diagram) ?? `+${diagram}`
}

/** Writes on the diagrams of a new copy what they are copies of. `copies`: each with the id it has in the original, the outermost first under `OUTERMOST`. */
export function noteCopy(doc: ArchDocument, copies: ReadonlyMap<string, SubDiagram>, { of, phase, named }: { of: string; phase?: string; named: boolean }): void {
  const printer = new CopyPrinter(doc, opensIn(copies))
  for (const [word, diagram] of copies) {
    const prints = printer.diagram(diagram)
    if (word === OUTERMOST) {
      // A name that was given to the copy is no word of the original.
      if (named) prints.delete(NAME_ENTRY)
      diagram.copyOf = of
      if (phase !== undefined) diagram.copyPhase = phase
    } else diagram.copyLevel = word
    diagram.copyPrint = writePrint(prints)
  }
}

/* ------------------------------------------------------------------ what was changed here */

/** How many things of a copy are not what they were when it was copied. */
export interface ChangedHere {
  shapes: number
  connectors: number
  /** Loops, saved views, Sankeys and the names of layers and diagrams. */
  others: number
}

/** The keys of the things of a diagram that were added, changed or taken out here, by its print. A layer counts by its name alone. */
export function keysChangedHere(was: Prints, is: Prints): string[] {
  const keys = [...new Set([...was.keys(), ...is.keys()])]
  return keys.filter((key) => was.get(key) !== is.get(key) && (!/^[ld]:/.test(key) || (was.has(key) && is.has(key))))
}

export function countByKind(keys: Iterable<string>): ChangedHere {
  const counts: ChangedHere = { shapes: 0, connectors: 0, others: 0 }
  for (const key of keys) counts[key.startsWith('n:') ? 'shapes' : key.startsWith('e:') ? 'connectors' : 'others'] += 1
  return counts
}

/** What was changed in a copy since it was copied; undefined where its file does not say what was copied. */
export function changedInCopy(doc: ArchDocument, outermost: SubDiagram): ChangedHere | undefined {
  const levels = levelsOfCopy(doc, outermost)
  const printer = new CopyPrinter(doc, opensIn(levels))
  const changed: string[] = []
  for (const level of levels.values()) {
    const was = readPrint(level.copyPrint)
    if (!was) return undefined
    changed.push(...keysChangedHere(was, printer.diagram(level)))
  }
  return countByKind(changed)
}
