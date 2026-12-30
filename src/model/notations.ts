import { bodyParts, namesModel } from '../solid/body'
import { turnBack, writeAs } from './become'
import { conceptById, conceptLook, runsLike, SHIPPED_PACKS } from './defaults'
import type { ConceptGroup } from './defaults'
import { usualRole } from './factory'
import { canBeLater, diagramsById, thatChange } from './phases'
import { asOne, choiceOf, madeAs } from './shapeDiffers'
import { wasChoice } from './shapeWas'
import { shapeThemeOf } from './themes'
import type { ArchDocument, ID, KindChoice, LaterShape, NodeItem, ShapeKind, WasSort } from './types'

/**
 * THE TABLE OF NOTATIONS: the same drawing written as a C4 model, as a threat model or in plain shapes. A shape
 * has one of six roles, and a notation has a shape for each role. A turned shape says what it was (`was`), every
 * turn starts from that, and a run reads it first (`runsFrom`), so a drawing can go from one notation to another
 * and back.
 *
 * What this file hands to whoever turns a drawing:
 *
 * - `notationTurns(doc, ask)` changes nothing. It answers `turns`, one for each shape that becomes another;
 *   `left`, each shape that stays as it is and why; and `stand`, how many are written so already.
 * - `layTurn(theme, node, turn)` lays one turn on the shape that it names, in place. A drawing in a look (dark,
 *   neon) takes each shape out of its look before and into it again after, as every change of shape does
 *   (`shapeOutOfLook`, `shapeIntoLook` of src/look), and then lays its brand.
 *
 * A turn keeps the id, the label, the place, the layer, the connectors, the facts, the numbers of a run, the
 * state, the diagram inside, and each size and colour that somebody set, on the way there and on the way back.
 *
 * The words of `map` are taken as they are: whoever reads them from outside says which one is not in the catalogue.
 */

export const NOTATIONS = ['c4', 'threat', 'plain'] as const
export type Notation = (typeof NOTATIONS)[number]

export const NOTATION_ROLES = ['person', 'app', 'store', 'queue', 'outside', 'boundary'] as const
export type NotationRole = (typeof NOTATION_ROLES)[number]

/** The ready-made shape of each role in each notation. An app has more than one, by where it stands (`appShape`). */
export const NOTATION_SHAPES: Readonly<Record<NotationRole, Readonly<Record<Notation, string>>>> = {
  person: { c4: 'c4-person', threat: 'threat-external-entity', plain: 'user' },
  app: { c4: 'c4-container', threat: 'threat-process', plain: 'service' },
  store: { c4: 'c4-database', threat: 'threat-data-store', plain: 'database' },
  queue: { c4: 'c4-queue', threat: 'threat-data-store', plain: 'queue' },
  outside: { c4: 'c4-external-system', threat: 'threat-external-entity', plain: 'external' },
  boundary: { c4: 'c4-boundary', threat: 'threat-trust-boundary', plain: 'boundary' },
}

/** The shapes whose id says their role: those of the table, and those that no family and no outline tells apart. */
const ROLE_OF_ID: ReadonlyMap<string, NotationRole> = new Map<string, NotationRole>([
  // The table gives a data store to a queue and an external entity to a person too: drawn by hand, each is what its name says.
  ...NOTATION_ROLES.flatMap((role) => NOTATIONS.map((notation) => [NOTATION_SHAPES[role][notation], role] as const)),
  ['threat-external-entity', 'outside'],
  ['threat-data-store', 'store'],
  ['c4-software-system', 'app'],
  ['c4-component', 'app'],
  ['threat-multi-process', 'app'],
  ['model', 'outside'],
  ['source-control', 'outside'],
  ['table', 'store'],
  ['cache', 'store'],
  ['storage', 'store'],
  ['repo', 'store'],
  ['artifact-registry', 'store'],
  ['work-queue', 'queue'],
  ['inbox', 'queue'],
])

const ROLE_OF_OUTLINE: Partial<Record<ShapeKind, NotationRole>> = { person: 'person', actor: 'person', cylinder: 'store', pipe: 'queue', zone: 'boundary' }

const ROLE_OF_FAMILY: Partial<Record<ConceptGroup, NotationRole>> = {
  Agents: 'app',
  Harnesses: 'app',
  Workflows: 'app',
  Extensions: 'app',
  Tools: 'app',
  'CI/CD': 'app',
  Environments: 'app',
  'Access and safety': 'app',
  Architecture: 'app',
  People: 'person',
  Channels: 'outside',
  Models: 'outside',
  Context: 'store',
}

/** The role of a shape that is no ready-made one, by its outline. No other outline is guessed at. */
function roleOfOutline(kind: ShapeKind): NotationRole | undefined {
  return Object.hasOwn(ROLE_OF_OUTLINE, kind) ? ROLE_OF_OUTLINE[kind] : undefined
}

/**
 * The role of a ready-made shape, asked of the one that it runs like: first a zone, then by its id, then a
 * cylinder and a shape where work waits by what they are, then by its family. Undefined for a shape that has no
 * counterpart in a notation: a step, a decision, a test, a trigger, a note, and what takes no part in a run.
 */
function roleOfConcept(id: string): NotationRole | undefined {
  const like = runsLike(id)
  const concept = conceptById(like)
  if (concept === undefined) return undefined
  const outlines = [conceptById(id)?.kind, concept.kind]
  if (outlines.includes('zone')) return 'boundary'
  const byId = ROLE_OF_ID.get(like)
  if (byId !== undefined) return byId
  if (outlines.includes('cylinder')) return 'store'
  const role = usualRole(like)
  if (role === 'wait') return 'queue'
  return role === 'none' ? undefined : ROLE_OF_FAMILY[concept.group]
}

/** The role of a sort of shape, by a ready-made shape's id or by an outline: what a notation writes it as. */
export const notationRole = (sort: WasSort): NotationRole | undefined => (typeof sort === 'string' ? roleOfConcept(sort) : roleOfOutline(sort.kind))

/** Where a shape stands: how many diagrams its own lies below the main one, and whether a diagram opens inside it. */
interface Standing {
  depth: number
  opens: boolean
}

/** The shape of an app, by where it stands: a C4 model has a word for each level, a threat model one for a process that holds others. */
function appShape(to: Notation, { depth, opens }: Standing): string {
  if (to === 'c4' && opens && depth === 0) return 'c4-software-system'
  if (to === 'c4' && !opens && depth >= 2) return 'c4-component'
  if (to === 'threat' && opens) return 'threat-multi-process'
  return NOTATION_SHAPES.app[to]
}

/** True for a shape of that notation, whoever drew it: it stays the shape that it is. */
function isOf(to: Notation, id: string): boolean {
  if (to === 'plain') return NOTATION_ROLES.some((role) => NOTATION_SHAPES[role].plain === id)
  return SHIPPED_PACKS.some((pack) => pack.id === to && pack.shapes.some((shape) => shape.id === id))
}

/** What a drawing is turned to. */
export interface NotationAsk {
  /** `aws`: each shape that was a service of AWS is that service again. `none`: each shape is what it was. */
  to: Notation | 'aws' | 'none'
  /** Said by hand, before the table: for a ready-made shape, by its id, the one it becomes. Read by what a shape was. */
  map?: Readonly<Record<string, string>>
  /** The one diagram that is turned; null: the main one. Left out: every diagram. */
  diagram?: ID | null
}

/**
 * Why a shape stays as it is. `partner`: the notation has no shape for it. `figure`: it has a body or a picture
 * of its own, or an outline that somebody gave it, and would look the same or lose that. `service`: nothing says
 * which service of AWS it is. `away`: the pack that brings the shape that it was is not here. `phases`: turned, it
 * could not keep what it says of a later phase, which would be what it is already or a zone.
 */
export type WhyLeft = 'partner' | 'figure' | 'service' | 'away' | 'phases'

/** A shape that becomes another. */
export interface NotationTurn {
  /** The diagram that the shape is in; null: the main one. */
  diagram: ID | null
  id: ID
  /** Left out for a shape that has none and that turns by `map`, by the shape that it is like, or back. */
  role?: NotationRole
  /** The ready-made shape that it becomes. Left out: it is what it was again. */
  concept?: string
  /** What it says of later phases, turned by the same table; an empty list where it says nothing of them. */
  later: LaterShape[]
}

/** A shape that stays as it is. `from`: only what it becomes from that phase on stays. */
export interface NotationLeft {
  diagram: ID | null
  id: ID
  why: WhyLeft
  from?: ID
}

export interface NotationTurns {
  turns: NotationTurn[]
  left: NotationLeft[]
  /** How many shapes are written so already. */
  stand: number
}

/** What a sort of shape was before any turn: what every turn starts from. */
const first = (sort: KindChoice): WasSort => ('concept' in sort ? (sort.was ?? sort.concept) : { kind: sort.kind })

type Counterpart = { becomes: KindChoice; role?: NotationRole } | { why: WhyLeft }

/** What a sort of shape is in the notation asked for, with what it was where it is another; or why it has none. */
function counterpart(sort: KindChoice, { to, map }: NotationAsk, at: Standing): Counterpart {
  const was = first(sort)
  const id = typeof was === 'string' ? was : undefined
  if (id !== undefined && conceptById(id) === undefined) return { why: 'away' }
  if (to === 'none') return { becomes: wasChoice(was) }
  const role = notationRole(was)
  const as = (concept: string, its = role): Counterpart => ({ becomes: concept === id ? { concept } : { concept, was }, ...(its && { role: its }) })
  if (id !== undefined) {
    const said = map !== undefined && Object.hasOwn(map, id) ? map[id] : undefined
    if (said !== undefined && conceptById(said)) return as(said, notationRole(said))
    if (to === 'aws' ? conceptById(id)?.aws !== undefined : isOf(to, id)) return as(id)
    if (to === 'plain' && runsLike(id) !== id) return as(runsLike(id))
  }
  if (role === undefined) return { why: 'partner' }
  if (to === 'aws') return { why: 'service' }
  return as(role === 'app' ? appShape(to, at) : NOTATION_SHAPES[role][to])
}

/** True for a shape that has a body or a picture of its own, or another outline than its ready-made shape is drawn with. */
function isOwnFigure(theme: string, node: NodeItem): boolean {
  // A figure that says what it is is turned by that word, and keeps its parts (`writeAs`).
  if (bodyParts(node)) return node.concept === undefined
  if (namesModel(node) || node.artSvg !== undefined) return true
  const concept = conceptById(node.concept)
  if (concept === undefined) return node.kind === 'art' || node.kind === 'image'
  const look = conceptLook(concept, theme)
  return node.kind !== look.kind || node.art !== look.art
}

/** How many diagrams each diagram lies below the main one, by the shortest way in. One that no shape opens is not named. */
function depths(diagrams: ReturnType<typeof diagramsById>): Map<ID | null, number> {
  const found = new Map<ID | null, number>([[null, 0]])
  // A map hands out what is added while it is walked, in the order added: the nearest first.
  for (const [id, depth] of found) {
    for (const { explodesTo } of Object.values(diagrams.get(id)?.nodes ?? {})) {
      if (explodesTo !== undefined && !found.has(explodesTo)) found.set(explodesTo, depth + 1)
    }
  }
  return found
}

const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b)

/** What a shape says of later phases, each change of shape in the notation asked for. `left`: the phases whose change has no counterpart and stays. */
function laterTurned(node: NodeItem, ask: NotationAsk, at: Standing): { later: LaterShape[]; left: Array<{ why: WhyLeft; from: ID }> } {
  const left: Array<{ why: WhyLeft; from: ID }> = []
  const later = (node.later ?? []).map((entry): LaterShape => {
    const sort = choiceOf(entry)
    if (sort === undefined) return entry
    const other = counterpart(sort, ask, at)
    if ('why' in other) {
      left.push({ why: other.why, from: entry.from })
      return entry
    }
    return asOne({ from: entry.from, ...other.becomes }, entry)
  })
  return { later, left }
}

/**
 * What it takes to write a drawing in another notation: for each shape of it the one that it becomes, or why it
 * stays. The shape as the file has it decides: one that stays is left whole, in every phase. Nothing is changed.
 */
export function notationTurns(doc: ArchDocument, ask: NotationAsk): NotationTurns {
  const theme = shapeThemeOf(doc)
  const diagrams = diagramsById(doc)
  const depthOf = depths(diagrams)
  const out: NotationTurns = { turns: [], left: [], stand: 0 }
  for (const [diagram, { nodes }] of diagrams) {
    if (ask.diagram !== undefined && ask.diagram !== diagram) continue
    for (const node of Object.values(nodes)) {
      const at = { depth: depthOf.get(diagram) ?? 1, opens: node.explodesTo !== undefined }
      const sort = madeAs(node)
      const other = counterpart(sort, ask, at)
      const { later, left } = laterTurned(node, ask, at)
      const stands = 'becomes' in other && same(other.becomes, sort) && same(later, node.later ?? [])
      if (stands) out.stand++
      else if (isOwnFigure(theme, node)) out.left.push({ diagram, id: node.id, why: 'figure' })
      else if ('why' in other) out.left.push({ diagram, id: node.id, why: other.why })
      else {
        const { becomes, role } = other
        const turn: NotationTurn = { diagram, id: node.id, ...(role && { role }), ...('concept' in becomes && becomes.was !== undefined && { concept: becomes.concept }), later }
        if (ask.to !== 'none' && losesLater(theme, node, turn)) {
          out.left.push({ diagram, id: node.id, why: 'phases' })
          continue
        }
        out.turns.push(turn)
        out.left.push(...left.map((one) => ({ diagram, id: node.id, ...one })))
      }
    }
  }
  return out
}

/** True where the shape, turned so, could not keep all that it says of later phases: the turn is tried on a copy. */
function losesLater(theme: string, node: NodeItem, turn: NotationTurn): boolean {
  if (turn.later.length === 0) return false
  const trial = structuredClone(node)
  layTurn(theme, trial, turn)
  if (!same(trial.later, turn.later)) return true
  return turn.later.some((entry) => {
    const choice = choiceOf(entry)
    return choice !== undefined && (trial.kind === 'zone' || !canBeLater(choice))
  })
}

/** Lays a turn on the shape that it names, in place. `theme`: the shape theme of the drawing (`shapeThemeOf`). */
export function layTurn(theme: string, node: NodeItem, { concept: id, later }: NotationTurn): void {
  const concept = conceptById(id)
  if (concept) writeAs(theme, node, concept)
  else turnBack(theme, node)
  // Held to what a file is held to: an entry that says what the shape is already just before goes.
  const { kept } = thatChange(theme, node, later)
  if (kept.length > 0) node.later = kept
  else delete node.later
}
