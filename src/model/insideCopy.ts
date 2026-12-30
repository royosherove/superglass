import { carriedFiles, landCarried, landedIds } from '../files/carry'
import { withRoom } from '../files/refs'
import type { FileTable } from '../files/table'
import { copyTurned } from '../look/joins'
import { lostArtwork, pastBound, pastBoundSays, picturesPast, tallyOf, withoutArtwork } from './copyLanding'
import type { PastBound } from './copyLanding'
import { decisionsOf } from './decisions'
import { flattenToRoot, openedDiagrams, subDiagramsOf } from './diagrams'
import { explanationOf, keepExplanations, sameWords } from './explanation'
import { DEFAULT_FACTORY_DOC, factoryOf, kindsOf, WORK_KINDS } from './factory'
import { settleGroups } from './group'
import { homeLoopsOf, withoutLostHomeLoops } from './homeLoop'
import { newId } from './ids'
import { liveDiagrams, withoutLostInsides } from './insideEnds'
import { cutTo, insideCurlyMarks, nameTyped } from './line'
import { diagramIn, ownEntry } from './ownEntry'
import { copyMarks, copyShape, docAsOf, noSuchPhase, phaseNamed, phasesOf } from './phases'
import { shapePictureLanded } from './pictureFill'
import { sankeysMadeTrue } from './sankey'
import { nameKey } from './shapeFilter'
import { kindsOfScenarios, layDecisions, layStories } from './storiesAlong'
import type { CopyPlaced, DecisionsCame, StoriesCame } from './storiesAlong'
import { restyleNode, shapeThemeOf } from './themes'
import type { ArchDocument, DiagramContent, EdgeItem, Explanation, ID, NodeItem, Phase, Scenario, SubDiagram, WorkKind, WorkKindId } from './types'
import { LIMITS } from './validate'

/**
 * A whole drawing laid inside a shape of another one, as a copy with every level: `layInsideCopy`. Pure: it reads
 * no workspace and changes nothing but the document it is handed. It counts first and lays last: where it answers
 * `ok: false` that document is as it was. The original is a document that the reader of files has read
 * (`parseDocument`), it is only read, and nothing of it is shared with the copy.
 *
 * WHAT A CALLER HANDS IN: the document (a draft that may be changed in place), the shape and the diagram that it is
 * in, the original, and `InsideWays`. WHAT IT DOES AFTERWARDS, as after any shape that opens another diagram: it
 * takes out the diagrams of `freed` with what stories say of them, and lets go of the ends of connectors that said
 * a shape of a replaced diagram (`withoutLostInsides`). One that hands out ids from a list of those in use reads the
 * list anew: the ids that the shapes and explanations of the copy kept are in use from then on.
 *
 * WHAT COMES: every diagram that can be opened from the main one, each once, however many shapes open it and also
 * where one opens itself further in. Shapes, connectors, layers, loops, Sankeys, groups and saved views keep the ids
 * they have in the original; the diagrams alone get new ones, and what names a diagram names the new one. With them
 * come their explanations, their files and pictures, and the document's own kinds of work that they name. They wear
 * the look and the shape theme of the drawing they land in.
 *
 * WHAT COMES WHERE IT IS ASKED FOR (`with`): stories and decisions, turned to the copy (storiesAlong.ts).
 *
 * WHAT DOES NOT: the stories and the decisions that nobody asked for or that find no room, movies, kept runs, the
 * cover, today's numbers, the files of a factory folder and the numbers that a phase changes are counted in
 * `leftOut`. The canvas, the grid, the office hours and the other settings are those of the drawing it lands in.
 */

/** The shape that gets the copy: its id, and the diagram that it is in (null: the main one). */
export interface InsideAt {
  diagram: ID | null
  shape: ID
}

export interface InsideWays {
  /** What the diagram inside is called. Absent: as the original. */
  name?: string
  /** The phase of the original, by its id or its name, as of which it is copied. Absent: see `phasesTaken`. */
  phase?: string
  /** Puts the copy in the place of a diagram that holds something. An empty one is replaced without it. */
  replace?: boolean
  /** What comes along beside what is drawn. Absent: none of it. */
  with?: readonly Along[]
  /** Makes the id of a new diagram ('g'), explanation ('x'), story ('s') or what-if ('w'): one that nothing in the document has, a new one each time. */
  id?: (prefix: 'g' | 'x' | 's' | 'w') => ID
}

/** What comes with a copy only where it is asked for. */
export const ALONG = ['stories', 'decisions'] as const
export type Along = (typeof ALONG)[number]

/** What of an original does not come with a copy of it. */
export type LeftOut = 'stories' | 'decisions' | 'movies' | 'runs' | 'cover' | 'today' | 'folderFiles' | 'phaseChanges'

export interface InsideCopied {
  ok: true
  /** The new diagram that the shape opens: the copy of the main diagram. */
  id: ID
  /** The copies of the diagrams further in, in the order they are opened, each with the id its original has. */
  inside: Array<{ from: ID; id: ID }>
  shapes: number
  connectors: number
  /** The phase of the original that the copy shows, where it is the original as of one phase. */
  phase?: Pick<Phase, 'id' | 'name'>
  /** How many there were of each thing that does not come: no entry where there was none. */
  leftOut: Partial<Record<LeftOut, number>>
  /** What came of the stories and of the decisions, each where it was asked for. */
  stories?: StoriesCame
  decisions?: DecisionsCame
  /** How many files found no room in the document. A shape that stood by the 3D model of one stands as a plain shape. */
  filesLeft?: number
  /** How many pictures of explanations and of sticky notes found no room among those of the document. */
  picturesLeft?: number
  /** The diagrams that no shape opens any more because the copy took the place of one. They are still in the document. */
  freed?: ID[]
}

export type InsideRefused = { ok: false } & (
  | { why: 'noShape' }
  | { why: 'holds'; diagram: ID; name: string; shapes: number }
  | { why: 'noPhase'; say: string }
  | ({ why: 'tooMany'; say: string } & PastBound)
)

/* ------------------------------------------------------------------ reading the original */

/** One diagram of the original: its id there (null: the main one), its name, and its content. */
interface Level {
  from: ID | null
  name: string
  content: DiagramContent
}

/** Every diagram that can be opened from the main one of a flat document, the main one first, each once, in the order they are opened. */
function levelsOf(flat: ArchDocument): Level[] {
  const subs = subDiagramsOf(flat)
  const levels: Level[] = [{ from: null, name: flat.name, content: flat }]
  const met = new Set<ID>()
  // The list grows while it is walked: a chain of a thousand levels nests no call.
  for (const { content } of levels) {
    for (const { explodesTo } of Object.values(content.nodes)) {
      const sub = diagramIn(subs, explodesTo)
      if (explodesTo === undefined || sub === undefined || met.has(explodesTo)) continue
      met.add(explodesTo)
      levels.push({ from: explodesTo, name: sub.name, content: sub })
    }
  }
  return levels
}

const shapesOf = (levels: readonly Level[]): NodeItem[] => levels.flatMap(({ content }) => Object.values(content.nodes))
const connectorsOf = (levels: readonly Level[]): EdgeItem[] => levels.flatMap(({ content }) => Object.values(content.edges))

/** What the copy says of phases: it shows the original as of one, or its marks name the phases of the document by these ids. */
type PhasesTaken = { asOf: Phase } | { here: ReadonlyMap<ID, ID> }

/**
 * An id of a phase says nothing in another document, so phases are the same by their names. The marks of shapes and
 * connectors come where every phase that one of them names is a phase of the document too, in the same order and
 * none of them its first, which no mark can name. In every other case, and where the phases change nothing but
 * numbers, the copy is the original as of one phase: its first, which is today's.
 */
function phasesTaken(doc: ArchDocument, original: ArchDocument, levels: readonly Level[], asked: string | undefined): PhasesTaken | InsideRefused {
  if (asked !== undefined) {
    const word = nameTyped(asked)
    const asOf = phaseNamed(original, word)
    return asOf ? { asOf } : { ok: false, why: 'noPhase', say: noSuchPhase(original, cutTo(insideCurlyMarks(word), LIMITS.phaseName)) }
  }
  const phases = phasesOf(original)
  const named = new Set<ID | undefined>()
  for (const item of [...shapesOf(levels), ...connectorsOf(levels)]) {
    named.add(item.phase).add(item.until)
    if ('later' in item) for (const entry of item.later ?? []) named.add(entry.from)
  }
  const marking = phases.filter((phase) => named.has(phase.id))
  if (marking.length === 0) return phases.some((phase) => phase.changes?.length) ? { asOf: phases[0] } : { here: new Map() }
  const standing = phasesOf(doc)
  const places = marking.map((phase) => standing.findIndex((one) => nameKey(one.name) === nameKey(phase.name)))
  const inOrder = places.every((place, at) => place > (at === 0 ? 0 : places[at - 1]))
  return inOrder ? { here: new Map(marking.map((phase, at) => [phase.id, standing[places[at]].id])) } : { asOf: phases[0] }
}

/** The original as of a phase, held to what a file holds: nothing in it names a shape that is not there then. */
function settledAsOf(flat: ArchDocument, phase: ID): ArchDocument {
  // Its stories stay behind, or are cleaned as they are laid.
  const { factory: _factory, ...drawn } = flat
  const asOf = docAsOf(drawn, phase)
  return settleGroups(drawn, withoutLostHomeLoops(drawn, withoutLostInsides(drawn, asOf)))
}

/** What of the original does not come, counted. */
function leftOutOf(original: ArchDocument, taken: PhasesTaken, { stories, decisions }: Pick<InsideCopied, 'stories' | 'decisions'>): InsideCopied['leftOut'] {
  const { scenarios, movies, kept, today } = factoryOf(original)
  const counts: Record<LeftOut, number> = {
    stories: scenarios.length - (stories?.stories.length ?? 0),
    decisions: decisionsOf(original).length - (decisions?.numbers.length ?? 0),
    movies: movies?.length ?? 0,
    runs: kept.length,
    cover: original.cover ? 1 : 0,
    today: today ? 1 : 0,
    folderFiles: original.factoryFolder?.files.length ?? 0,
    // As of a phase its numbers are in the copy: what later phases change is no part of what it shows.
    phaseChanges: 'asOf' in taken ? 0 : phasesOf(original).reduce((sum, phase) => sum + (phase.changes?.length ?? 0), 0),
  }
  return Object.fromEntries(Object.entries(counts).filter(([, found]) => found > 0))
}

/* ------------------------------------------------------------------ what the document has of it already */

/** The explanations that these items show and the document does not have, and the id that each one shown has in the document. */
function explanationsArriving(doc: ArchDocument, original: ArchDocument, items: ReadonlyArray<NodeItem | EdgeItem>, id: () => ID): { added: Explanation[]; idOf: Map<ID, ID> } {
  const added: Explanation[] = []
  const idOf = new Map<ID, ID>()
  // One that comes with the id it has must not meet a new id of this same copy.
  const fresh = (): ID => {
    let made = id()
    while (explanationOf(original, made)) made = id()
    return made
  }
  for (const { explainedBy } of items) {
    const shown = explanationOf(original, explainedBy)
    if (!shown || idOf.has(shown.id)) continue
    const here = explanationOf(doc, shown.id)
    const arrives = here && !sameWords(here, shown) ? fresh() : shown.id
    idOf.set(shown.id, arrives)
    if (!here || arrives !== shown.id) added.push({ ...structuredClone(shown), id: arrives })
  }
  return { added, idOf }
}

/**
 * The original's own kinds of work that these items and stories name and the document does not have, and the id that each one
 * named has in the document. Kinds of one name are the same. One whose id is taken comes under a new id, and so does
 * one with the id of a built-in kind: it would stand in for that kind in the whole document.
 */
function kindsArriving(doc: ArchDocument, original: ArchDocument, shapes: readonly NodeItem[], connectors: readonly EdgeItem[], stories: readonly Scenario[]): { added: WorkKind[]; idOf: Map<WorkKindId, WorkKindId> } {
  const own = new Map(factoryOf(original).kinds.map((kind) => [kind.id, kind]))
  const named = new Set([...shapes.map((shape) => shape.factory?.makes), ...connectors.flatMap((connector) => [connector.factory?.carries, connector.factory?.only]), ...kindsOfScenarios(stories)])
  const here = new Map(kindsOf(doc).map((kind) => [nameKey(kind.name), kind.id]))
  const standing = new Set([...factoryOf(doc).kinds, ...WORK_KINDS].map((kind) => kind.id))
  const taken = new Set([...standing, ...own.keys()])
  const added: WorkKind[] = []
  const idOf = new Map<WorkKindId, WorkKindId>()
  let number = 1
  const free = (): WorkKindId => {
    while (taken.has(`kind${number}`)) number += 1
    taken.add(`kind${number}`)
    return `kind${number}`
  }
  for (const id of named) {
    const kind = id === undefined ? undefined : own.get(id)
    if (!kind) continue
    const known = here.get(nameKey(kind.name))
    const arrives = known ?? (standing.has(kind.id) ? free() : kind.id)
    idOf.set(kind.id, arrives)
    if (known === undefined) added.push({ ...kind, id: arrives })
  }
  return { added, idOf }
}

/* ------------------------------------------------------------------ what it takes the place of */

/** The diagrams that no shape would open once this shape opens another one, though one opens them now. */
function freedBy(doc: ArchDocument, at: InsideAt): Set<ID> {
  const without = <T extends DiagramContent>(content: T): T => {
    const { explodesTo: _opened, ...shape } = content.nodes[at.shape]
    return { ...content, nodes: { ...content.nodes, [at.shape]: shape } }
  }
  const trail = doc.trail?.map((frame) => (frame.diagramId === at.diagram ? without(frame) : frame))
  const onStage = (doc.openDiagramId ?? null) === at.diagram
  const closed = !onStage && at.diagram !== null && !doc.trail?.some((frame) => frame.diagramId === at.diagram)
  const after: ArchDocument = {
    ...(onStage ? without(doc) : doc),
    ...(trail && { trail }),
    ...(closed && { diagrams: { ...doc.diagrams, [at.diagram as ID]: without(subDiagramsOf(doc)[at.diagram as ID]) } }),
  }
  const still = openedDiagrams(after)
  return new Set([...openedDiagrams(doc)].filter((id) => !still.has(id)))
}

/* ------------------------------------------------------------------ the copy */

/** The level as a diagram of its own, with nothing of the original in it that is not copied. */
function asDiagram({ content, name }: Level, id: ID): SubDiagram {
  const { layers, groundLayerId, nodes, views } = content
  const { edges, sankeys } = sankeysMadeTrue(content, 0)
  const { background } = content as Partial<SubDiagram>
  const loops = homeLoopsOf(content)
  return structuredClone({
    id,
    name,
    ...(background !== undefined && { background }),
    layers,
    groundLayerId,
    nodes,
    edges,
    ...(loops.length > 0 && { loops: Object.fromEntries(loops.map((loop) => [loop.id, loop])) }),
    ...(sankeys && { sankeys }),
    views,
  })
}

/** Entries of the copy's own. The text of a file is never changed, and it is the same text here: it may be 100 MB. */
const ownEntries = (files: FileTable): FileTable => Object.fromEntries(Object.entries(files).map(([id, file]) => [id, file.solid ? { ...file, solid: structuredClone(file.solid) } : { ...file }]))

/** The name as a file keeps one. */
const nameFor = (wanted: string): string => cutTo(nameTyped(wanted), LIMITS.name).trimEnd() || 'Diagram'

/**
 * Lays a copy of `original`, with every level, inside a shape of `doc`, in place (the head of this file says what
 * comes, what does not and what the caller does afterwards). Everything is counted before anything is laid.
 */
export function layInsideCopy(doc: ArchDocument, at: InsideAt, original: ArchDocument, ways: InsideWays = {}): InsideCopied | InsideRefused {
  const diagrams = new Map(liveDiagrams(doc).map((one) => [one.id, one.content]))
  const around = diagrams.get(at.diagram)
  const holder = ownEntry(around?.nodes, at.shape)
  if (!around || !holder) return { ok: false, why: 'noShape' }
  const opened = diagramIn(subDiagramsOf(doc), holder.explodesTo)
  const held = opened && Object.keys((diagrams.get(opened.id) ?? opened).nodes).length
  if (opened && held && !ways.replace) return { ok: false, why: 'holds', diagram: opened.id, name: opened.name, shapes: held }

  const flat = flattenToRoot(original)
  const asDrawn = levelsOf(flat)
  const taken = phasesTaken(doc, flat, asDrawn, ways.phase)
  if ('ok' in taken) return taken
  const levels = 'asOf' in taken ? levelsOf(settledAsOf(flat, taken.asOf.id)) : asDrawn
  const shapes = shapesOf(levels)
  const connectors = connectorsOf(levels)
  const id = ways.id ?? newId
  const explanations = explanationsArriving(doc, flat, [...shapes, ...connectors], () => id('x'))
  const asked = new Set(ways.with)
  const kinds = kindsArriving(doc, flat, shapes, connectors, asked.has('stories') ? factoryOf(flat).scenarios : [])

  const freed = opened ? freedBy(doc, at) : new Set<ID>()
  const staying = [...diagrams].flatMap(([diagram, content]) => (diagram !== null && freed.has(diagram) ? [] : [content]))
  const past = pastBound(
    { ...tallyOf(staying), diagrams: Object.keys(subDiagramsOf(doc)).length - freed.size, explanations: Object.keys(doc.explanations ?? {}).length, kinds: factoryOf(doc).kinds.length },
    { ...tallyOf(levels.map((level) => level.content)), diagrams: levels.length, explanations: explanations.added.length, kinds: kinds.added.length },
  )
  if (past) return { ok: false, why: 'tooMany', ...past, say: `${pastBoundSays(past)}.` }

  // Nothing refuses from here on.
  const carried = carriedFiles(flat, shapes)
  const landed = landCarried(doc.files, carried && ownEntries(carried), () => withRoom(doc))
  const files = landedIds(carried, landed.files)
  const newIds = new Map(levels.map((level) => [level.from, id('g')]))
  const theme = shapeThemeOf(doc)
  const shapeHere = (shape: NodeItem): NodeItem => {
    const drawn = restyleNode(shape, shapeThemeOf(flat), theme)
    const copy: NodeItem = { ...drawn, style: shapePictureLanded(drawn.style, files.picture) }
    const opens = copy.explodesTo === undefined ? undefined : newIds.get(copy.explodesTo)
    if (opens === undefined) delete copy.explodesTo
    else copy.explodesTo = opens
    const makes = kinds.idOf.get(copy.factory?.makes ?? '')
    if (makes !== undefined) copy.factory = { ...copy.factory, makes }
    if (copy.later) {
      const later = copy.later.flatMap((entry) => {
        const from = 'asOf' in taken ? undefined : taken.here.get(entry.from)
        return from === undefined ? [] : [{ ...entry, from }]
      })
      if (later.length > 0) copy.later = later
      else delete copy.later
    }
    if (copy.file !== undefined) {
      const file = files.file(copy)
      if (file !== undefined) copy.file = file
      else {
        delete copy.file
        if (lostArtwork(copy)) return withoutArtwork(copy, theme)
      }
    }
    return copy
  }
  const connectorHere = (connector: EdgeItem): EdgeItem => {
    const carries = kinds.idOf.get(connector.factory?.carries ?? '')
    const only = kinds.idOf.get(connector.factory?.only ?? '')
    if (carries === undefined && only === undefined) return connector
    return { ...connector, factory: { ...connector.factory, ...(carries !== undefined && { carries }), ...(only !== undefined && { only }) } }
  }
  /** What a shape and a connector alike say by an id of the document: the explanation they show, and their phases. */
  const saidHere = <T extends NodeItem | EdgeItem>(item: T): T => {
    const explainedBy = item.explainedBy === undefined ? undefined : explanations.idOf.get(item.explainedBy)
    if (explainedBy === undefined) delete item.explainedBy
    else item.explainedBy = explainedBy
    for (const mark of ['phase', 'until'] as const) {
      const here = 'asOf' in taken ? undefined : taken.here.get(item[mark] ?? '')
      if (here === undefined) delete item[mark]
      else item[mark] = here
    }
    return item
  }
  const copies = levels.map((level) => asDiagram(level, newIds.get(level.from) as ID))
  copies[0].name = nameFor(ways.name ?? flat.name)
  const looked = copyTurned({ palette: flat.settings.palette ?? 'none', nodes: [], edges: [], diagrams: Object.fromEntries(copies.map((copy) => [copy.id, copy])) }, doc.settings).diagrams
  for (const copy of Object.values(looked)) {
    for (const shape of Object.values(copy.nodes)) {
      const here = saidHere(shapeHere(shape))
      copyShape(doc, here, null)
      copy.nodes[here.id] = here
    }
    for (const connector of Object.values(copy.edges)) {
      const here = saidHere(connectorHere(connector))
      copyMarks(doc, here, null)
      copy.edges[here.id] = here
    }
  }
  const unplaced = picturesPast(doc, explanations.added, Object.values(looked).flatMap((copy) => Object.values(copy.nodes)))
  const picturesLeft = unplaced.explanations + unplaced.notes

  if (landed.files !== doc.files) doc.files = landed.files
  keepExplanations(doc, explanations.added)
  if (kinds.added.length > 0) doc.factory = { ...structuredClone(DEFAULT_FACTORY_DOC), ...doc.factory, kinds: [...factoryOf(doc).kinds, ...kinds.added] }
  doc.diagrams = { ...doc.diagrams, ...looked }
  holder.explodesTo = copies[0].id
  const placed: CopyPlaced = {
    diagrams: new Map(levels.map(({ from, content }) => [from, { id: newIds.get(from) as ID, content }])),
    kinds: kinds.idOf,
    holder: { node: holder.id, ...(at.diagram !== null && { diagram: at.diagram }) },
    around,
    name: copies[0].name,
  }
  const along: Pick<InsideCopied, 'stories' | 'decisions'> = {
    ...(asked.has('stories') && { stories: layStories(doc, factoryOf(flat), placed, id) }),
    ...(asked.has('decisions') && { decisions: layDecisions(doc, flat, placed) }),
  }
  const filesLeft = landed.tableFull + landed.insideFull
  return {
    ok: true,
    id: copies[0].id,
    inside: levels.slice(1).map((level) => ({ from: level.from as ID, id: newIds.get(level.from) as ID })),
    shapes: shapes.length,
    connectors: connectors.length,
    ...('asOf' in taken && { phase: { id: taken.asOf.id, name: taken.asOf.name } }),
    leftOut: leftOutOf(flat, taken, along),
    ...along,
    ...(filesLeft > 0 && { filesLeft }),
    ...(picturesLeft > 0 && { picturesLeft }),
    ...(freed.size > 0 && { freed: [...freed] }),
  }
}
