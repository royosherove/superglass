import { CLASSIC_THEME, isShapeTheme } from '../art/registry'
import { createDocument, createEdge, createLayer, createNode } from '../model/defaults'
import type { NewEdgeInput, NewNodeInput } from '../model/defaults'
import { DEFAULT_FACTORY_DOC, resolveEdgeFactory } from '../model/factory'
import type { LoopLogic } from '../model/loopLogic'
import { copyMarks, ranksOf, sortLater, thatChange } from '../model/phases'
import type { Phased } from '../model/phases'
import { isState } from '../model/shapeState'
import { restyleNode } from '../model/themes'
import type {
  AnchorSide,
  ArchDocument,
  CameraPose,
  Color,
  DiagramContent,
  DocSettings,
  EdgeFactory,
  EdgeItem,
  ID,
  LaterShape,
  LinkRole,
  MeasureId,
  NodeFactory,
  NodeItem,
  Phase,
  Scenario,
  ScenarioChange,
  ScenarioClock,
  Seconds,
  SimSettings,
  SubDiagram,
  WorkKindId,
} from '../model/types'

/**
 * A tiny builder for the built-in example diagrams, so each sample file reads as a list of shapes and
 * connectors instead of a wall of object literals.
 *
 * Shapes, layers, connectors and views are addressed by short keys (`'new_pr'`); the builder turns them into
 * stable, readable ids (`n_new_pr`, `e_ci_to_decide_review`, `l_people`, `v_overview`) and refuses duplicates
 * and dangling references, so a typo in sample data fails loudly in the tests instead of shipping a broken diagram.
 *
 * A document can also hold sub-diagrams: the diagrams its shapes explode into (ARCHITECTURE.md 4.10).
 * `diagram('inside_agent', 'Inside an agent')` starts one and gives a builder for its content; `explode`
 * points shapes at it. Everything inside a sub-diagram carries the diagram's key in its id (`g_inside_agent`,
 * `n_inside_agent_loop`, `e_inside_agent_loop_to_planning`, `l_inside_agent_models`, `v_inside_agent_overview`),
 * so every id stays unique in the whole document, not just in its own diagram. A connector that meets a shape with
 * a diagram inside may say which shape of that diagram it goes in at or comes out of (`toInside`, `fromInside`).
 *
 * SHAPE THEMES (ARCHITECTURE.md 4.13). An example is written once, for the basic shapes, and built in the
 * document's shape theme: every shape made from a concept is drawn the way that theme draws the concept,
 * exactly as switching an open diagram to the theme would redraw it. So an example opened in a theme and the
 * same example switched to that theme are the same diagram, and switching back gives the basic shapes again.
 * For a layout to survive that, write it for both looks at once (quality.ts checks it in each theme):
 * - a concept shape may turn into a piece of artwork about 90 to 130 units square with its name as a caption
 *   underneath, so rows need the pitch for a caption and connectors keep off the south side of concept shapes;
 * - resize a concept shape by the same factor in width and depth, or not at all: the factor carries over to the
 *   artwork, and a lopsided one would stretch the picture.
 *
 * THE AI FACTORY (docs/design/ai-factory-core.md, section 2). A shape and a connector can say what they do in a
 * run (`factory`), and the document can hold scenarios (`scenario`), which name shapes and connectors by the
 * same short keys. A connector says what it is meant to be (`factory.role`: a hand-off, a call, a use or a
 * relation); the builder stores that only where the rules of the model would read the connector as something
 * else, so an example keeps nothing in its file that the defaults already say.
 *
 * A scenario is written as docs/design/ai-factory-spec.md, 3.1 and 7.4, has it: a start may name its piece of work
 * (the lead), a step may have notes for the presenter and shapes that come onto the stage with it, a step with
 * a hop and no caption is a fold, told with the step before it, and what-ifs are kept with their scenario.
 * Words that may be left out (the name of a start's work, a step's title and notes, what the work is called on
 * a hop, the sentence of a change, of an expectation and about a what-if) are written without the blanks round
 * them, and not at all when they are only blanks: a piece of work is never called by three spaces.
 *
 * PHASES (model/phases.ts). `phases` names the drawing's plan in order, and a shape and a connector of any
 * diagram say by a phase's key with which they come in (`phase`) and from which they are gone (`until`). A shape
 * may say where it stands from a later phase on (`moves`). Nothing changes its name from one phase to the next:
 * what replaces a thing is a second thing beside it.
 */

/** A point on a layer plane as `[x, z]`: tuples keep long lists of coordinates readable. */
export type Point = readonly [x: number, z: number]

/** Everything `createNode` accepts except identity, placement, the shape theme and the phase, which the builder supplies. */
export type ShapeStyle = Omit<NewNodeInput, 'id' | 'layerId' | 'x' | 'z' | 'theme' | 'phase'>

/** When a shape or a connector is there, by the keys of the drawing's phases (`phases`). */
export interface PhasedSpec {
  /** The phase it comes in with. Left out, or the first phase: it is there from the first. */
  phase?: string
  /** The phase it is gone from, a later one than the phase it comes in with. Left out: it stays. */
  until?: string
}

/** Where a shape stands from a phase on, until a later phase gives it another place. */
export interface MoveSpec {
  /** The phase by its key: later than the phase the shape comes in with, and earlier than the phase it is gone from. */
  from: string
  /** Centre of the footprint from that phase on: another place than the one just before. */
  to: Point
}

export interface ShapeSpec extends ShapeStyle, PhasedSpec {
  /** Centre of the footprint on its layer. */
  at: Point
  /** Where the shape stands from later phases on, one place a phase. Left out: it stands at `at` in every phase. */
  moves?: readonly MoveSpec[]
  /** What the shape does in a run, where it differs from what its concept says. */
  factory?: Partial<NodeFactory>
  /** Where the shape stands, in a short word as a drawing keeps it: planned, built. Left out: it says none. */
  state?: string
}

export interface LinkSpec extends Pick<NewEdgeInput, 'label' | 'labelAlong' | 'routing' | 'style' | 'flow'>, PhasedSpec {
  /**
   * What the connector is in a run. Its `role` is what the connector is meant to be: it is stored only when the
   * model's own rules would say otherwise. Everything else given here is stored as it is.
   */
  factory?: Partial<EdgeFactory>
  /** Side of the source shape the connector leaves from. Left out: the router picks. */
  from?: AnchorSide
  /** Side of the target shape the connector arrives at. Left out: the router picks. */
  to?: AnchorSide
  /**
   * Where along its side each end attaches, -1 … 1 (ARCHITECTURE.md 4.14): 0 or left out is the middle, -1 the
   * west end of a north or south side and the north end of an east or west one. For a connector that needs a
   * lane beside another that uses the middle of the same side. Give such a connector no bend points when it
   * turns a single corner: how far along the side "half way" is depends on how wide the theme draws the shape,
   * so a bend point would be right in one theme only, and the router puts the corner under the end by itself.
   */
  fromOffset?: number
  toOffset?: number
  /**
   * Where the connector comes out one level down: a shape of the diagram that its source explodes into, by its
   * key there (`EdgeEnd.inside`, model/insideEnds.ts). Left out: the app chooses.
   */
  fromInside?: string
  /** Where the connector goes in one level down: a shape of the diagram that its target explodes into, by its key there. */
  toInside?: string
  /** Bend points, in order from source to target. */
  via?: readonly Point[]
  /** Replaces the generated `<source>_to_<target>` key, for a second connector between the same two shapes. */
  key?: string
  /** What a loop says (src/model/loopLogic.ts): given to a connector from a shape back to itself, and to no other. */
  logic?: LoopLogic
}

export interface LayerSpec {
  name: string
  /** Tint of the layer's sheet and of its chip in the layers panel. */
  color: Color
  /** Marks the ground layer. Defaults to the first layer added. */
  ground?: boolean
}

/**
 * Settings that differ from a new document's. A value left `undefined` keeps the default, so a sample can pass
 * an optional setting straight through (`shapeTheme: theme`).
 */
export type SettingsSpec = Partial<Omit<DocSettings, 'sim'>> & { sim?: Partial<SimSettings> }

/** One step of a told scenario: the connectors travelled, by their keys, and what to say. */
export interface StepSpec {
  /**
   * The connector travelled, by its key (`<source>_to_<target>`, or the key the link was given); several for a
   * split or a join. Left out: a caption with nothing moving.
   */
  hop?: string | readonly string[]
  /**
   * The caption: a sentence a person could read out. `''` on a step with a hop makes it a fold: a step with no
   * caption of its own, whose hops move in the stop of the step before it (docs/design/ai-factory-spec.md, 4.6).
   * So a fold is never the first step, and a step with no hop always has a caption.
   */
  say: string
  /** A short name for lists. */
  title?: string
  /** What the work is called on this hop when its kind's name is not enough. */
  label?: string
  /** The shape a caption points at when nothing moves. */
  at?: string
  /** For the presenter. Never on the stage. Only blanks: no notes are written. */
  notes?: string
  /**
   * The shapes that come onto the stage with this step, by their keys. Once any step of a scenario has this, a
   * shape a step names is on the stage only from that step on; the shapes no step names are there throughout.
   */
  shows?: readonly string[]
}

/** Work a scenario sends on purpose: where it enters, and when. */
export interface StartSpec {
  at: string
  /** Seconds after the start of the run. Left out: at the start. */
  when?: Seconds
  /** How many arrive together. Left out: one. */
  count?: number
  /** Sent as this kind instead of what the shape makes. */
  kind?: WorkKindId
  /**
   * What this piece of work is called: "Acme, March close". With a `count` above 1 it names the first of them
   * only; the others are named by their kind and number (3.1). Only blanks: no name is written, and the work is
   * named by its kind and number like the others.
   */
  label?: string
}

/** One phase of a drawing's plan: a short name, and one sentence on what the phase is. */
export interface PhaseSpec {
  key: string
  name: string
  about: string
}

/** Something a scenario changes: one shape, one connector (by key), or every shape of a concept. */
export interface ChangeSpec {
  shape?: string
  link?: string
  concept?: string
  set: Partial<NodeFactory> | Partial<EdgeFactory>
  from?: Seconds
  until?: Seconds
  say?: string
}

/**
 * Something to try on a scenario: a name, and what is different. Its id is `w_<key>`. Each of its changes holds
 * for the whole run, so none of them has a `from` or an `until` (3.1).
 */
export interface WhatIfSpec {
  key: string
  name: string
  /** A sentence about it, for lists. */
  about?: string
  changes: readonly ChangeSpec[]
}

/** A scenario of the main diagram. Shapes and connectors are named by their keys. */
export interface ScenarioSpec {
  name: string
  /** One or two sentences: what it shows and why it matters. */
  about: string
  /** Left out: one piece of work. */
  load?: Scenario['load']
  starts?: readonly StartSpec[]
  steps?: readonly StepSpec[]
  changes?: readonly ChangeSpec[]
  /** What-ifs kept with the scenario: where it is watched in time, one of them at a time can be tried on it. */
  whatIfs?: readonly WhatIfSpec[]
  expects?: ReadonlyArray<{ measure: MeasureId; at?: string; is: 'under' | 'over'; value: number; say?: string }>
  /** Left out: a Monday at 09:00, until the work has ended, seed 1. */
  clock?: Partial<ScenarioClock>
}

/** What one diagram is built from: the root of a document, or one of its sub-diagrams. Keys are local to it. */
export interface ContentBuilder {
  /** Adds a layer on top of the ones added so far (the first layer added is the bottom of the stack). */
  layer: (key: string, spec: LayerSpec) => void
  shape: (layerKey: string, key: string, spec: ShapeSpec) => void
  link: (sourceKey: string, targetKey: string, spec?: LinkSpec) => void
  view: (key: string, name: string, pose: CameraPose) => void
  /**
   * Makes shapes of this diagram explode into a sub-diagram of the document (named by the key it was started
   * with). Several shapes, in any of the document's diagrams, may share one sub-diagram.
   */
  explode: (shapeKeys: string | readonly string[], diagramKey: string) => void
}

export interface DiagramBuilder extends ContentBuilder {
  /** Starts a sub-diagram: a diagram of its own, with its own layers, that shapes explode into. */
  diagram: (key: string, name: string) => ContentBuilder
  /**
   * Adds a scenario to the document, after the ones added so far: the first one is the scenario a person has in
   * hand when the example opens. It gets the id `s_<key>` and its steps `s_<key>_1`, `s_<key>_2` and so on.
   */
  scenario: (key: string, spec: ScenarioSpec) => void
  /**
   * Adds phases to the drawing's plan, after the ones added so far: the first is the one everything is in from
   * the start (model/phases.ts). A phase gets the id `p_<key>`. Shapes and connectors of every diagram name it
   * by its key (`phase`, `until`), so a phase is added before what names it.
   */
  phases: (specs: readonly PhaseSpec[]) => void
  build: () => ArchDocument
}

/**
 * Merges link presets left to right, combining their `style`, `flow` and `factory` instead of letting a later
 * preset wipe out an earlier one (a plain object spread would).
 */
export function linkSpec(...parts: LinkSpec[]): LinkSpec {
  const out: LinkSpec = {}
  for (const part of parts) {
    const { style, flow, factory, ...rest } = part
    Object.assign(out, rest)
    if (style) out.style = { ...out.style, ...style }
    if (flow) out.flow = { ...out.flow, ...flow }
    if (factory) out.factory = { ...out.factory, ...factory }
  }
  return out
}

/**
 * A field of words that may be left out, as a scenario keeps it: the words without the blanks round them, and
 * no field at all when nothing is left of them. To be spread into the object the field belongs to.
 */
function words<Field extends string>(field: Field, text: string | undefined): Partial<Record<Field, string>> {
  const kept = text?.trim()
  return kept ? ({ [field]: kept } as Record<Field, string>) : {}
}

/**
 * A perspective camera pose that looks at `target` from `distance` away.
 * `azimuth` turns around the vertical axis: 0 looks from the south (the reader's side of the 2D view),
 * 90 from the east. `elevation` is the angle above the horizon.
 */
export function orbitPose(
  target: readonly [x: number, y: number, z: number],
  azimuth: number,
  elevation: number,
  distance: number,
): CameraPose {
  const az = (azimuth * Math.PI) / 180
  const el = (elevation * Math.PI) / 180
  const flat = Math.cos(el) * distance
  return {
    position: [
      Math.round(target[0] + Math.sin(az) * flat),
      Math.round(target[1] + Math.sin(el) * distance),
      Math.round(target[2] + Math.cos(az) * flat),
    ],
    target: [target[0], target[1], target[2]],
    projection: 'perspective',
    zoom: 1,
  }
}

export function startDiagram(name: string, settings: SettingsSpec = {}): DiagramBuilder {
  const doc = createDocument(name)
  doc.layers = []
  doc.groundLayerId = ''
  const { sim, ...rest } = settings
  for (const [key, value] of Object.entries(rest)) {
    if (value !== undefined) (doc.settings as unknown as Record<string, unknown>)[key] = value
  }
  if (sim) Object.assign(doc.settings.sim, sim)
  // A theme this build of the app does not have is drawn with the basic shapes, and the document says so.
  if (!isShapeTheme(doc.settings.shapeTheme)) doc.settings.shapeTheme = CLASSIC_THEME

  /** Sub-diagrams by key, in the order they were started. */
  const subDiagrams = new Map<string, SubDiagram>()
  /** Every id handed out so far, in any diagram of the document. */
  const taken = new Set<string>()
  /** What each connector is meant to be in a run, by its id, where its link said so. */
  const meant = new Map<ID, LinkRole>()
  /** The ends that say a shape one level down, looked up when the document is built: a shape may explode after its connectors are drawn. */
  const insides: Array<{ end: EdgeItem['source']; shape: string; of: DiagramContent['nodes']; key: string; said: string }> = []
  /** The shapes and connectors of the main diagram by key: what a scenario names. */
  const rootShapes = new Map<string, ID>()
  const rootLinks = new Map<string, ID>()
  const scenarios: Scenario[] = []
  const phases: Phase[] = []
  const phaseId = (key: string): ID => `p_${key}`
  const phaseOf = (key: string): Phase | undefined => phases.find((one) => one.id === phaseId(key))

  const fail = (message: string): never => {
    throw new Error(`Sample "${name}": ${message}`)
  }

  /**
   * When a shape or a connector is there, as a file says it: the ids of the phases its spec names by key. What
   * the model keeps of the two fields is what is written (model/phases.ts: the first phase is said by no field),
   * and what the model would take away is refused: an `until` that is not later than `phase`.
   */
  const marksOf = ({ phase, until }: PhasedSpec, what: string, where: string): Phased => {
    const idOf = (key: string): ID => phaseOf(key)?.id ?? fail(`${what} names the unknown phase "${key}"${where}`)
    const marks: Phased = {}
    if (phase !== undefined) marks.phase = idOf(phase)
    if (until !== undefined) marks.until = idOf(until)
    copyMarks({ phases }, marks, null)
    if (until !== undefined && marks.until === undefined) fail(`${what} is gone from the phase "${until}", which is not later than the phase it comes in with${where}`)
    return marks
  }

  /**
   * Where a shape stands from later phases on, as a file says it: one entry a phase with the phase's id and the
   * place, in the order of the phases. What the model would take away or fold into another entry is refused.
   */
  const placesOf = (moves: readonly MoveSpec[], node: NodeItem, what: string, where: string): LaterShape[] => {
    const keyOf = (entry: LaterShape): string => moves.find((move) => phaseId(move.from) === entry.from)?.from ?? entry.from
    const refuse = (entry: LaterShape | undefined, why: (key: string) => string): void => {
      if (entry) fail(`${what} ${why(keyOf(entry))}${where}`)
    }
    const said = moves.map(({ from, to }): LaterShape => ({ from: phaseId(from), position: { x: to[0], z: to[1] } }))
    const { early, standing, fell } = sortLater(said, node, ranksOf(phases))
    refuse(fell.none[0], (key) => `moves from the unknown phase "${key}"`)
    refuse(early[0], (key) => `moves from the phase "${key}", which is not later than the phase it comes in with`)
    refuse(fell.gone[0], (key) => `moves from the phase "${key}", which is not earlier than the phase it is gone from`)
    const twice = fell.twice[0] ?? said.find((entry, at) => said.findIndex((other) => other.from === entry.from) < at)
    refuse(twice, (key) => `moves twice from the phase "${key}"`)
    const { kept } = thatChange(doc.settings.shapeTheme, node, standing)
    refuse(standing.find((entry) => !kept.includes(entry)), (key) => `moves from the phase "${key}" to the place where it stands already`)
    return kept
  }

  /**
   * The builder for one diagram's content. `scope` is empty for the root and `<diagram key>_` for a
   * sub-diagram; `where` names the diagram in error messages.
   */
  const contentBuilder = (content: DiagramContent, scope: string, where: string, ownKey: string | null): ContentBuilder => {
    const layerIds = new Map<string, string>()
    const nodeIds = ownKey === null ? rootShapes : new Map<string, string>()
    const edgeKeys = new Set<string>()
    const viewKeys = new Set<string>()

    const claim = (id: string): string => {
      if (taken.has(id)) fail(`the id "${id}" is used twice${where} (pick another key)`)
      taken.add(id)
      return id
    }

    return {
      layer(key, spec) {
        if (layerIds.has(key)) fail(`layer "${key}" is defined twice${where}`)
        const layer = createLayer(spec.name, content.layers.length, claim(`l_${scope}${key}`))
        layer.color = spec.color
        layerIds.set(key, layer.id)
        content.layers.push(layer)
        if (spec.ground || !content.groundLayerId) content.groundLayerId = layer.id
      },

      shape(layerKey, key, spec) {
        const layerId = layerIds.get(layerKey) ?? fail(`shape "${key}" is on the unknown layer "${layerKey}"${where}`)
        if (nodeIds.has(key)) fail(`shape "${key}" is defined twice${where}`)
        const { at, factory, state, phase, until, moves, ...input } = spec
        if (state !== undefined && !isState(state)) fail(`shape "${key}" says the state "${state}", which a drawing does not keep as written${where}`)
        const marks = marksOf({ phase, until }, `shape "${key}"`, where)
        // Written for the basic shapes, then drawn in the document's theme the way a theme switch draws it
        // (see the note on shape themes at the top of this file). Shapes that are not concepts are untouched.
        const basic = createNode({ ...input, theme: CLASSIC_THEME, id: `n_${scope}${key}`, layerId, x: at[0], z: at[1] })
        const node = Object.assign(restyleNode(basic, CLASSIC_THEME, doc.settings.shapeTheme), marks)
        if (factory && Object.keys(factory).length > 0) node.factory = { ...factory }
        if (state !== undefined) node.state = state
        if (moves !== undefined && moves.length > 0) node.later = placesOf(moves, node, `shape "${key}"`, where)
        nodeIds.set(key, claim(node.id))
        content.nodes[node.id] = node
      },

      link(sourceKey, targetKey, spec = {}) {
        const { from, to, fromOffset, toOffset, fromInside, toInside, via, key, factory, logic, phase, until, ...input } = spec
        const linkKey = key ?? `${sourceKey}_to_${targetKey}`
        const source =
          nodeIds.get(sourceKey) ?? fail(`connector "${linkKey}" starts at the unknown shape "${sourceKey}"${where}`)
        const target =
          nodeIds.get(targetKey) ?? fail(`connector "${linkKey}" ends at the unknown shape "${targetKey}"${where}`)
        // A loop is drawn on purpose, and says so by its logic: a shape joined to itself without one is a slip of a key.
        if (source === target && logic === undefined) fail(`connector "${linkKey}" joins a shape to itself${where}`)
        if (source !== target && logic !== undefined) fail(`connector "${linkKey}" says a logic and joins two shapes${where}`)
        if (edgeKeys.has(linkKey)) fail(`connector "${linkKey}" is defined twice${where} (give the second one a key)`)
        const marks = marksOf({ phase, until }, `connector "${linkKey}"`, where)
        edgeKeys.add(linkKey)
        const id = claim(`e_${scope}${linkKey}`)
        const edge = createEdge({
          ...input,
          id,
          source,
          target,
          sourceSide: from,
          targetSide: to,
          sourceOffset: fromOffset,
          targetOffset: toOffset,
          waypoints: via?.map(([x, z]) => ({ x, z })),
        })
        Object.assign(edge, marks)
        if (factory) {
          const { role, ...rest } = factory
          if (role !== undefined) meant.set(id, role)
          if (Object.keys(rest).length > 0) edge.factory = rest
        }
        if (logic !== undefined) edge.logic = logic
        if (fromInside !== undefined) insides.push({ end: edge.source, shape: sourceKey, of: content.nodes, key: fromInside, said: `connector "${linkKey}"${where}` })
        if (toInside !== undefined) insides.push({ end: edge.target, shape: targetKey, of: content.nodes, key: toInside, said: `connector "${linkKey}"${where}` })
        content.edges[id] = edge
        if (ownKey === null) rootLinks.set(linkKey, id)
      },

      view(key, viewName, pose) {
        if (viewKeys.has(key)) fail(`view "${key}" is defined twice${where}`)
        viewKeys.add(key)
        content.views.push({ id: claim(`v_${scope}${key}`), name: viewName, pose })
      },

      explode(shapeKeys, diagramKey) {
        const target = subDiagrams.get(diagramKey) ?? fail(`shapes explode into the unknown diagram "${diagramKey}"${where}`)
        // A diagram cannot be opened inside itself, so such a shape could never be exploded.
        if (diagramKey === ownKey) fail(`a shape explodes into the diagram it is in, "${diagramKey}"`)
        for (const key of typeof shapeKeys === 'string' ? [shapeKeys] : shapeKeys) {
          const id = nodeIds.get(key) ?? fail(`the unknown shape "${key}" explodes into "${diagramKey}"${where}`)
          const node = content.nodes[id]
          if (node.explodesTo) fail(`shape "${key}" explodes into two diagrams${where}`)
          node.explodesTo = target.id
        }
      },
    }
  }

  /** Sub-diagrams that can be reached from the root by exploding shapes, one level after another. */
  const reachable = (): Set<string> => {
    const byId = new Map([...subDiagrams.values()].map((sub) => [sub.id, sub]))
    const seen = new Set<string>()
    const queue: DiagramContent[] = [doc]
    while (queue.length > 0) {
      for (const node of Object.values(queue.pop()!.nodes)) {
        const sub = node.explodesTo ? byId.get(node.explodesTo) : undefined
        if (!sub || seen.has(sub.id)) continue
        seen.add(sub.id)
        queue.push(sub)
      }
    }
    return seen
  }

  /**
   * Stores the role a connector is meant to have wherever the model would read it as something else, and only
   * there. What one connector is by the rules can hang on what the next one is, so this goes round until
   * nothing changes; each round reads a list of connectors that is not changed while it is read.
   */
  const settleRoles = (content: DiagramContent, where: string): void => {
    if (![...Object.keys(content.edges)].some((id) => meant.has(id))) return
    for (let round = 0; round <= Object.keys(content.edges).length; round++) {
      let changed = false
      const next: Record<ID, EdgeItem> = {}
      for (const [id, edge] of Object.entries(content.edges)) {
        const role = meant.get(id)
        if (role !== undefined && edge.factory?.role !== role && resolveEdgeFactory(content, edge).role !== role) {
          next[id] = { ...edge, factory: { ...edge.factory, role } }
          changed = true
        } else next[id] = edge
      }
      if (!changed) return takeBackRoles(content)
      content.edges = next
    }
    fail(`the roles of the connectors do not settle${where}`)
  }

  /**
   * Takes back every role the rounds stored that the finished diagram does not need. A round stores a role on
   * each connector the rules read otherwise as the diagram then stands, and one of them can make another
   * needless: an agent posts a message that is passed on to a conversation; with nothing stored both read as
   * hand-offs, and once the second is stored as a call the first is a call by the rules (3.2, rule 5). In the
   * order of the document, a stored role goes when every connector of the diagram still reads as it did. Each
   * try is a list of its own: a list of connectors that was read is never changed.
   */
  const takeBackRoles = (content: DiagramContent): void => {
    const read = (): string => Object.values(content.edges).map((edge) => resolveEdgeFactory(content, edge).role).join(' ')
    const settled = read()
    for (const id of Object.keys(content.edges)) {
      const edge = content.edges[id]
      if (edge.factory?.role === undefined || edge.factory.role !== meant.get(id)) continue
      const rest: Partial<EdgeFactory> = { ...edge.factory }
      delete rest.role
      const without: EdgeItem = { ...edge }
      if (Object.keys(rest).length > 0) without.factory = rest
      else delete without.factory
      const before = content.edges
      content.edges = { ...before, [id]: without }
      if (read() !== settled) content.edges = before
    }
  }

  const shapeRef = (key: string, what: string): ID => rootShapes.get(key) ?? fail(`${what} names the unknown shape "${key}"`)
  const linkRef = (key: string, what: string): ID => rootLinks.get(key) ?? fail(`${what} names the unknown connector "${key}"`)

  return {
    ...contentBuilder(doc, '', '', null),

    scenario(key, spec) {
      const id = `s_${key}`
      if (scenarios.some((one) => one.id === id)) fail(`scenario "${key}" is defined twice`)
      const what = `scenario "${key}"`
      if (!spec.name.trim() || !spec.about.trim()) fail(`${what} needs a name and a sentence about it`)
      const changeOf = ({ shape, link, concept, set, from, until, say }: ChangeSpec, of: string): ScenarioChange => {
        if ([shape, link, concept].filter((one) => one !== undefined).length !== 1) fail(`a change of ${of} must name one shape, one connector or one concept`)
        return {
          target: shape !== undefined ? { node: shapeRef(shape, of) } : link !== undefined ? { edge: linkRef(link, of) } : { concept: concept as string },
          set: { ...set },
          ...(from !== undefined ? { from } : {}),
          ...(until !== undefined ? { until } : {}),
          ...words('say', say),
        }
      }
      const whatIfs = (spec.whatIfs ?? []).map((whatIf) => {
        const of = `what-if "${whatIf.key}" of ${what}`
        if (!whatIf.name.trim() || whatIf.changes.length === 0) fail(`${of} needs a name and something to change`)
        // A what-if holds for the whole run: a moment in one of its changes would be saved and never read.
        if (whatIf.changes.some((change) => change.from !== undefined || change.until !== undefined)) {
          fail(`a change of ${of} has a "from" or an "until": a what-if holds for the whole run`)
        }
        return { id: `w_${whatIf.key}`, name: whatIf.name, ...words('about', whatIf.about), changes: whatIf.changes.map((change) => changeOf(change, of)) }
      })
      if (new Set(whatIfs.map((whatIf) => whatIf.id)).size !== whatIfs.length) fail(`${what} has two what-ifs with one key`)
      scenarios.push({
        id,
        name: spec.name,
        about: spec.about,
        load: spec.load ?? 'one',
        starts: (spec.starts ?? []).map(({ at, when, count, kind, label }) => ({
          at: { node: shapeRef(at, what) },
          when: when ?? 0,
          ...(count !== undefined ? { count } : {}),
          ...(kind !== undefined ? { kind } : {}),
          ...words('label', label),
        })),
        steps: (spec.steps ?? []).map((step, index) => {
          const of = `step ${index + 1} of ${what}`
          const hops = step.hop === undefined ? [] : typeof step.hop === 'string' ? [step.hop] : step.hop
          // A step with a hop and no caption is a fold: it is told with the step before it (4.6).
          const fold = !step.say.trim()
          if (fold && hops.length === 0) fail(`${of} has no caption and no hop`)
          if (fold && index === 0) fail(`${of} is a fold (a hop with no caption), and there is no step before it to be told with`)
          return {
            id: `${id}_${index + 1}`,
            hops: hops.map((hop) => ({ edge: linkRef(hop, of), ...words('label', step.label) })),
            say: fold ? '' : step.say,
            ...words('title', step.title),
            ...(step.at ? { at: { node: shapeRef(step.at, of) } } : {}),
            ...words('notes', step.notes),
            ...(step.shows && step.shows.length > 0 ? { shows: step.shows.map((shape) => ({ node: shapeRef(shape, `"shows" of ${of}`) })) } : {}),
          }
        }),
        changes: (spec.changes ?? []).map((change) => changeOf(change, what)),
        expects: (spec.expects ?? []).map(({ measure, at, is, value, say }) => ({
          measure,
          ...(at !== undefined ? { at: { node: shapeRef(at, what) } } : {}),
          is,
          value,
          ...words('say', say),
        })),
        clock: { day: 0, hour: 9, lasts: 0, seed: 1, ...spec.clock },
        // A scenario that has none has no such list, as in a file.
        ...(whatIfs.length > 0 ? { whatIfs } : {}),
      })
    },

    phases(specs) {
      for (const { key, name, about } of specs) {
        if (phaseOf(key)) fail(`phase "${key}" is defined twice`)
        if (!name.trim() || !about.trim()) fail(`phase "${key}" needs a name and a sentence about it`)
        phases.push({ id: phaseId(key), name, about })
      }
    },

    diagram(key, diagramName) {
      if (subDiagrams.has(key)) fail(`diagram "${key}" is defined twice`)
      if (!diagramName.trim()) fail(`diagram "${key}" has no name`)
      if (taken.has(`g_${key}`)) fail(`the id "g_${key}" is used twice (pick another key)`)
      taken.add(`g_${key}`)
      const sub: SubDiagram = {
        id: `g_${key}`,
        name: diagramName.trim(),
        layers: [],
        groundLayerId: '',
        nodes: {},
        edges: {},
        views: [],
      }
      subDiagrams.set(key, sub)
      return contentBuilder(sub, `${key}_`, ` in the diagram "${key}"`, key)
    },

    build() {
      if (doc.layers.length === 0) fail('has no layers')
      const open = reachable()
      for (const [key, sub] of subDiagrams) {
        if (sub.layers.length === 0) fail(`diagram "${key}" has no layers`)
        // The store prunes sub-diagrams nothing points at, and nobody could open one anyway.
        if (!open.has(sub.id)) fail(`no shape explodes into the diagram "${key}"`)
      }
      for (const { end, shape, of, key, said } of insides) {
        const opens = of[end.nodeId].explodesTo
        const [inside, sub] = [...subDiagrams].find(([, one]) => one.id === opens) ?? fail(`${said} names the shape "${key}" inside "${shape}", which explodes into no diagram`)
        const id = `n_${inside}_${key}`
        if (!Object.hasOwn(sub.nodes, id)) fail(`${said} names the unknown shape "${key}" in the diagram "${inside}"`)
        end.inside = id
      }
      settleRoles(doc, '')
      for (const [key, sub] of subDiagrams) settleRoles(sub, ` in the diagram "${key}"`)
      // `diagrams` is left out altogether when there are none, as in a document drawn by hand.
      if (subDiagrams.size > 0) doc.diagrams = Object.fromEntries([...subDiagrams.values()].map((sub) => [sub.id, sub]))
      // So is `phases` when the drawing has no plan.
      if (phases.length > 0) doc.phases = phases
      // The AI factory part is left out too when the example has no scenario of its own: it then plays the built-in ones.
      if (scenarios.length > 0) doc.factory = { scenarios, kinds: [], office: { ...DEFAULT_FACTORY_DOC.office }, kept: [] }
      return doc
    },
  }
}
