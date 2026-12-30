import { inLookOf } from '../look/inLookOf'
import { PART_NAMES, aboutReader, decisionsOf, sameItem, tagOf } from '../model/decisions'
import type { AboutNow, Decision, DecisionAbout } from '../model/decisions'
import { flattenToRoot, subDiagramsOf } from '../model/diagrams'
import { factoryOf, withoutRefs } from '../model/factory'
import { CANVAS_RUN_WORDS } from '../model/fillRun'
import type { CanvasSaid } from '../model/fillRun'
import { hiddenHomeLoopTrip, HOME_LOOP_TRIPS, homeLoopBends, homeLoopLabel, homeLoopsOf, homeLoopWide, patchedHomeLoop, putHomeLoop, sameBendPoints, trueHomeLoop } from '../model/homeLoop'
import type { HomeLoopTrip } from '../model/homeLoop'
import { phasesOf } from '../model/phases'
import { readSankeys } from '../model/sankey'
import { shapeTextSize, withShapeTextSize } from '../model/textSize'
import { applyShapeTheme, shapeThemeOf } from '../model/themes'
import type { ArchDocument, DiagramContent, EdgeItem, EdgeStyle, Explanation, HomeLoop, ID, Layer, NodeItem, NodeStyle, Scenario, ScenarioStep, WhatIf } from '../model/types'

/**
 * What differs between two versions of a drawing, ITEM BY ITEM: which shape, connector, loop, layer, scenario,
 * step of a story, what-if and decision was added, removed or changed, and what of it changed. It is what a flag
 * stands for: an item that others changed wears a red flag until it is clicked or the flags are cleared.
 *
 * Pure, by value: both versions may be fresh objects (a file as it was read), and both are read with the top
 * diagram open (`flattenToRoot`), so opening or closing a diagram inside a shape is no change.
 *
 * IT STANDS BESIDE `describeChanges` of ../api/diff.ts, which says the same comparison in lines of text for a
 * language model and keeps no ids. The two must agree on WHETHER something changed: ./agreement.test.ts feeds
 * both the same pairs. Two things `describeChanges` says are no change here, because no Undo takes them back
 * (`keepWatching` of the document's store): a kept run (a record, not design) and how the data flow is watched
 * (its speed, its counters). On a DECISION both ask one comparison, `decisionParts`, here; the list says a
 * decision's lines before the scenarios' and the drawing's, so its forty lines hold them beside any number of
 * other changes, and it leaves one out only where a line does not fit its bound of characters. On a LOOP, the
 * line from one shape out to another and back, both ask `homeLoopsCompared`.
 */

export type ChangedKind = 'shape' | 'connector' | 'loop' | 'layer' | 'drawing' | 'scenario' | 'step' | 'whatIf' | 'decision'

/**
 * What of an item differs. `layer`: a shape went to another layer. `route`: where a connector goes (its ends,
 * its path, its bends, its text's place), and between which shapes and past which a loop runs. `amount`: what a
 * band of a Sankey carries. `run`: what the item is in a run. `look`: how it is shown and nothing
 * it holds (./flagRules.ts: a layer's eye, lock and sheet; the shape theme). `other`: anything else.
 */
export type Which = 'moved' | 'resized' | 'renamed' | 'restyled' | 'layer' | 'run' | 'route' | 'amount' | 'look' | 'other'

export interface Changed {
  kind: ChangedKind
  id: ID
  how: 'added' | 'removed' | 'changed'
  /** What of it differs: empty for what was added or removed. */
  which: readonly Which[]
  /** What it is called: as it is now, or as it was when it was removed. */
  name: string
  /** Of a connector: it is a band of a Sankey, as it is now or as it was when it was removed. */
  band?: true
  /** Of a loop: the names of its two shapes, its home first; one that shows nothing is empty. A loop is named by them. */
  ends?: readonly [home: string, end: string]
  /** The shapes gone through from the top diagram down to the item's diagram (as a visited place has it); empty in the top diagram and for what is in no diagram. */
  way: readonly ID[]
  /** The name of the shape whose diagram the item is in; none in the top diagram and for what is in no diagram. */
  inside?: string
  /** The scenario a step or a what-if is of. */
  scenario?: { id: ID; name: string }
  /** A step's place among its scenario's steps, from 1: where it is now, or where it was when it was removed. */
  place?: number
  /** A layer whose eye was pressed: hidden or shown, said by that word. */
  eye?: 'hidden' | 'shown'
  /** A decision's tag, by which it is named everywhere: "D3". Its `name` is its title. */
  tag?: string
  /** The first shape or connector that a decision is about and that is in the drawing, with the way to its diagram: a decision has no place of its own on the stage, and the walk of the flags goes there. None for one that is gone, that is about the whole drawing, or whose things are all gone. */
  about?: { kind: 'shape' | 'connector'; id: ID; way: readonly ID[] }
}

/** The fields of a layer and of the settings that are look and no work, as `LOOK` of ../persistence/look.ts lists them (held equal by src/store/flags.test.ts: a pure folder imports nothing of the browser's memory). */
export const LAYER_LOOK = ['visible', 'locked', 'solid', 'outlineOnly'] as const
export const SETTINGS_LOOK = ['showLayerPlanes', 'shapeTheme'] as const

/** As `describeChanges` holds two numbers equal: a file writes them rounded. */
const NEAR = 0.005

/** Whether two values of a document are the same, whatever order their fields were written in; a field that is not there is one that is undefined or null. `loose`: colours are the same in either case. */
function alike(a: unknown, b: unknown, loose = false): boolean {
  if (a === b) return true
  if (a === undefined || a === null) return b === undefined || b === null
  if (typeof a === 'number' && typeof b === 'number') return Math.abs(a - b) < NEAR
  if (loose && typeof a === 'string' && typeof b === 'string') return a.toLowerCase() === b.toLowerCase()
  if (typeof a !== 'object' || typeof b !== 'object' || b === null) return false
  if (Array.isArray(a) || Array.isArray(b)) {
    return Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((item, index) => alike(item, b[index], loose))
  }
  const one = a as Record<string, unknown>
  const other = b as Record<string, unknown>
  for (const key of new Set([...Object.keys(one), ...Object.keys(other)])) if (!alike(one[key], other[key], loose)) return false
  return true
}

/**
 * The looks of a connector whose value is a word that is read to the letter: two words that differ in their
 * capitals alone are two words, where a colour is the same in either case. A look more is one name more.
 */
export const CONNECTOR_STYLE_TO_THE_LETTER: ReadonlyArray<keyof EdgeStyle> = ['animate', 'textPlate']

/** The looks of a shape whose value is a word that is read to the letter, as those of a connector are. */
export const SHAPE_STYLE_TO_THE_LETTER: ReadonlyArray<keyof NodeStyle> = ['corner']

/** Whether two styles are the same: loosely, but for the looks that are read to the letter. A drawing built in memory may hold no style. */
function sameStyle<Style extends object>(a: Style | undefined, b: Style | undefined, toTheLetter: ReadonlyArray<keyof Style>): boolean {
  return alike(a, b, true) && toTheLetter.every((look) => alike(a?.[look], b?.[look]))
}

/**
 * Whether two versions say the same words for the gradient of the canvas: its two colours in either case, its
 * direction to the letter, since a file keeps that word as it is written.
 */
export function sameCanvasGradientWords(a: CanvasSaid, b: CanvasSaid): boolean {
  const { from, to, direction } = CANVAS_RUN_WORDS
  return alike(a[from], b[from], true) && alike(a[to], b[to], true) && alike(a[direction], b[direction])
}

/** An item without the fields that are told by name. */
function without<Item extends object>(item: Item, fields: readonly string[]): Partial<Item> {
  return Object.fromEntries(Object.entries(item).filter(([key]) => !fields.includes(key))) as Partial<Item>
}

type Explanations = Readonly<Record<ID, Explanation>>

/** What an item shows as its explanation: the words themselves, so that a rewording is a change of the item that shows it. */
function explained(item: { explainedBy?: ID }, explanations: Explanations): Explanation | undefined {
  return item.explainedBy === undefined ? undefined : explanations[item.explainedBy]
}

interface Version {
  content: DiagramContent
  explanations: Explanations
}

function shapeWhich(old: NodeItem, now: NodeItem, was: Version, is: Version): Which[] {
  const which: Which[] = []
  if (old.label !== now.label) which.push('renamed')
  if (old.layerId !== now.layerId) which.push('layer')
  if (!alike(old.position, now.position)) which.push('moved')
  if (!alike(old.size, now.size)) which.push('resized')
  if (!sameStyle(old.style, now.style, SHAPE_STYLE_TO_THE_LETTER)) which.push('restyled')
  if (!alike(old.factory, now.factory)) which.push('run')
  // How a note's label reads, and the pictures its lines name, follow its text where the text was kept anew: told by the text then, and by themselves otherwise.
  const told = ['label', ...(old.label !== now.label ? ['labelAs', 'pictures'] : []), 'layerId', 'position', 'size', 'style', 'factory', 'explainedBy']
  if (!alike(without(old, told), without(now, told)) || !alike(explained(old, was.explanations), explained(now, is.explanations))) which.push('other')
  return which
}

/**
 * What of a connector differs. `band`: it is a band of a Sankey in both versions. Then the sides and the slots
 * of its ends and its curve are the layout's, which writes them anew whenever an amount of its Sankey turns:
 * its route is its two shapes, and its amount is told by its own word.
 */
function connectorWhich(old: EdgeItem, now: EdgeItem, was: Version, is: Version, band: boolean): Which[] {
  const which: Which[] = []
  if (old.label !== now.label) which.push('renamed')
  const route = (edge: EdgeItem): unknown => (band ? [edge.source.nodeId, edge.target.nodeId, edge.waypoints, edge.labelAlong] : [edge.source, edge.target, edge.routing, edge.waypoints, edge.waypointsApart, edge.labelAlong])
  if (!alike(route(old), route(now))) which.push('route')
  if (band && !alike(old.value, now.value)) which.push('amount')
  if (!sameStyle(old.style, now.style, CONNECTOR_STYLE_TO_THE_LETTER)) which.push('restyled')
  if (!alike(old.factory, now.factory)) which.push('run')
  const told = ['label', 'source', 'target', 'routing', 'waypoints', 'waypointsApart', 'labelAlong', 'style', 'factory', 'explainedBy', ...(band ? ['value'] : [])]
  if (!alike(without(old, told), without(now, told)) || !alike(explained(old, was.explanations), explained(now, is.explanations))) which.push('other')
  return which
}

function layerWhich(old: Layer, now: Layer): Which[] {
  const which: Which[] = []
  if (old.name !== now.name) which.push('renamed')
  if (!alike(old.color, now.color, true)) which.push('restyled')
  const look = (layer: Layer): unknown => LAYER_LOOK.map((part) => layer[part])
  if (!alike(look(old), look(now))) which.push('look')
  const told = ['name', 'color', ...LAYER_LOOK]
  if (!alike(without(old, told), without(now, told))) which.push('other')
  return which
}

/** A connector by its two shapes ("Coding agent to CI"), and by its own words where it has some. */
function connectorName(edge: EdgeItem, content: DiagramContent): string {
  const end = (id: ID): string => content.nodes[id]?.label.trim() || id
  const ends = `${end(edge.source.nodeId)} to ${end(edge.target.nodeId)}`
  return edge.label.trim() ? `${edge.label.trim()} (${ends})` : ends
}

/** What of a loop differs between two versions of it. */
export interface HomeLoopParts {
  /** It was turned round: its home and its end changed places, and its two trips with them. */
  turned: boolean
  /** It runs between other shapes or past other shapes, beyond a turn. */
  trip: boolean
  colour: boolean
  /** The trips on which it says another text, or one where it said none. */
  texts: HomeLoopTrip[]
  wide: boolean
  /** The trips whose side is bent by other points, or plain where it was bent. */
  bends: HomeLoopTrip[]
  /** Another trip of it is not drawn, or none. */
  hidden: boolean
  /** Anything else that it holds: a property that this build does not know. */
  other: boolean
}

/** The fields of a loop that `homeLoopParts` tells by a part of their own. */
const LOOP_TOLD = ['home', 'end', 'out', 'back', 'color', 'outLabel', 'backLabel', 'wide', 'outBends', 'backBends', 'hidden']

/** A loop as the model turns it round (`patchedHomeLoop`: its lists, its texts, its points and its hidden trip change places); null where the model turns none of it. `nodes`: the shapes of its diagram. */
function turnedRound(loop: HomeLoop, nodes: DiagramContent['nodes']): HomeLoop | null {
  const alone: Pick<DiagramContent, 'nodes' | 'loops'> = { nodes }
  putHomeLoop(alone, loop)
  return patchedHomeLoop(alone, loop.id, { home: loop.end, end: loop.home })
}

/**
 * What of a loop differs between two versions of it, or null where nothing does. The loop is compared WHOLE and by
 * value (`alike`: a colour in either case, a field that is left out as one that is not there), so a field that a
 * later build adds to a loop is a change. One that was turned round is held against the turn alone, so a turn is
 * told once, as a turn, and what else was changed of it beside it. `nodes`: the shapes of the older loop's
 * diagram. THE ONE COMPARISON OF A LOOP: whoever says what of a loop changed asks it (`homeLoopsCompared`).
 */
function homeLoopParts(old: HomeLoop, now: HomeLoop, nodes: DiagramContent['nodes']): HomeLoopParts | null {
  const from = (old.home === now.end && old.end === now.home && turnedRound(old, nodes)) || old
  const parts: HomeLoopParts = {
    turned: from !== old,
    trip: from.home !== now.home || from.end !== now.end || !alike([from.out, from.back], [now.out, now.back]),
    colour: !alike(from.color, now.color, true),
    texts: HOME_LOOP_TRIPS.filter((trip) => homeLoopLabel(from, trip) !== homeLoopLabel(now, trip)),
    wide: !alike(homeLoopWide(from), homeLoopWide(now)),
    bends: HOME_LOOP_TRIPS.filter((trip) => !sameBendPoints(homeLoopBends(from, trip), homeLoopBends(now, trip))),
    hidden: hiddenHomeLoopTrip(from) !== hiddenHomeLoopTrip(now),
    other: !alike(without(from, LOOP_TOLD), without(now, LOOP_TOLD), true),
  }
  return parts.turned || parts.trip || parts.colour || parts.texts.length > 0 || parts.wide || parts.bends.length > 0 || parts.hidden || parts.other ? parts : null
}

/** The loops of one diagram that differ between two versions of it. */
export interface HomeLoopsCompared {
  added: HomeLoop[]
  /** Those that are gone while their two shapes stand. */
  removed: HomeLoop[]
  /** Those that both versions have and that differ: the newer loop, and what of it differs. */
  changed: { now: HomeLoop; parts: HomeLoopParts }[]
}

/**
 * The loops of one diagram that were added, removed or changed between two versions of it, in the order they
 * were made. A loop that went with a shape at one of its two ends is that shape's removal, told once: it is not
 * among the removed. `left`: a loop that stays is held against the older one as the removals alone leave it (a
 * shape that is gone, or is a zone now, has left the shapes that it passes: `trueHomeLoop`), so that passing one
 * shape fewer is no change of its own. The flags ask so; the list of changes says what a loop passes now, as it
 * says a story that lost a step with a shape.
 */
export function homeLoopsCompared(was: DiagramContent, is: DiagramContent, left = false): HomeLoopsCompared {
  const compared: HomeLoopsCompared = { added: [], removed: [], changed: [] }
  const then = homeLoopsOf(was)
  const now = homeLoopsOf(is)
  if (then.length === 0 && now.length === 0) return compared
  const before = new Map(then.map((loop) => [loop.id, loop]))
  for (const loop of now) {
    const old = before.get(loop.id)
    before.delete(loop.id)
    if (!old) compared.added.push(loop)
    else if (old !== loop) {
      const parts = homeLoopParts(left ? trueHomeLoop(is.nodes, old) : old, loop, was.nodes)
      if (parts) compared.changed.push({ now: loop, parts })
    }
  }
  const stands = (shape: ID): boolean => Object.hasOwn(is.nodes, shape)
  for (const old of before.values()) if (stands(old.home) && stands(old.end)) compared.removed.push(old)
  return compared
}

/** What of a loop differs, by the words of the flags: other shapes or a turn is its route, a colour its style, the rest has no word of its own. */
function loopWhich(parts: HomeLoopParts): Which[] {
  return [...(parts.turned || parts.trip ? (['route'] as const) : []), ...(parts.colour ? (['restyled'] as const) : []), ...(parts.texts.length > 0 || parts.wide || parts.bends.length > 0 || parts.hidden || parts.other ? (['other'] as const) : [])]
}

/** The loops of one diagram that differ, each named by its two shapes: as they are called now, or as they were called when the loop was removed. */
function loopsChanged(was: DiagramContent, is: DiagramContent, where: Where): Changed[] {
  const { added, removed, changed } = homeLoopsCompared(was, is, true)
  const told = (loop: HomeLoop, how: Changed['how'], which: readonly Which[]): Changed => {
    const called = (shape: ID): string => (how === 'removed' ? was : is).nodes[shape].label.trim()
    const ends = [called(loop.home), called(loop.end)] as const
    return { kind: 'loop', id: loop.id, how, which, name: `${ends[0] || loop.home} to ${ends[1] || loop.end}`, ends, ...where }
  }
  return [...added.map((loop) => told(loop, 'added', [])), ...changed.map(({ now, parts }) => told(now, 'changed', loopWhich(parts))), ...removed.map((loop) => told(loop, 'removed', []))]
}

/** The added, the removed and the changed of one list of items that have ids. */
function compared<Item extends { id: ID }>(
  was: readonly Item[],
  is: readonly Item[],
  which: (old: Item, now: Item) => Which[],
  told: (item: Item, how: Changed['how'], which: readonly Which[]) => Changed,
): Changed[] {
  const before = new Map(was.map((item) => [item.id, item]))
  const after = new Set(is.map((item) => item.id))
  const out: Changed[] = []
  for (const item of is) {
    const old = before.get(item.id)
    if (!old) out.push(told(item, 'added', []))
    else {
      const differs = which(old, item)
      if (differs.length > 0) out.push(told(item, 'changed', differs))
    }
  }
  for (const old of was) if (!after.has(old.id)) out.push(told(old, 'removed', []))
  return out
}

const NOTHING: DiagramContent = { layers: [], groundLayerId: '', nodes: {}, edges: {}, views: [] }

/** Where a diagram is: the way of shapes to it, and the name of the shape that holds it (none for the top diagram). */
type Where = Pick<Changed, 'way' | 'inside'>

const TOP: Where = { way: [] }

/** The items of one diagram that differ. A diagram that one version has not is held against an empty one: every item of it was added or removed. */
function contentChanged(was: Version, is: Version, where: Where): Changed[] {
  // A connector that went with a shape at one of its ends is that shape's removal, told once.
  const outlives = (edge: EdgeItem): boolean => is.content.edges[edge.id] !== undefined || [edge.source.nodeId, edge.target.nodeId].every((id) => is.content.nodes[id] !== undefined)
  const bands = { was: readSankeys(was.content), is: readSankeys(is.content) }
  const told =
    <Item extends { id: ID }>(kind: ChangedKind, name: (item: Item, content: DiagramContent) => string) =>
    (item: Item, how: Changed['how'], which: readonly Which[]): Changed => ({ kind, id: item.id, how, which, name: name(item, how === 'removed' ? was.content : is.content), ...where })
  return [
    ...compared(Object.values(was.content.nodes), Object.values(is.content.nodes), (old, now) => shapeWhich(old, now, was, is), told<NodeItem>('shape', (node) => node.label.trim() || node.id)),
    ...compared(
      Object.values(was.content.edges).filter(outlives),
      Object.values(is.content.edges),
      (old, now) => connectorWhich(old, now, was, is, bands.was.isBand(old) && bands.is.isBand(now)),
      (edge, how, which) => ({ ...told<EdgeItem>('connector', connectorName)(edge, how, which), ...((how === 'removed' ? bands.was : bands.is).isBand(edge) ? { band: true as const } : {}) }),
    ),
    ...loopsChanged(was.content, is.content, where),
    ...compared(was.content.layers, is.content.layers, layerWhich, (layer, how, which) => ({ ...told<Layer>('layer', (one) => one.name)(layer, how, which), ...eyeOf(was.content, layer, how) })),
  ]
}

/** Whether a layer that both versions have was hidden or shown: said by its own word. */
function eyeOf(was: DiagramContent, now: Layer, how: Changed['how']): Pick<Changed, 'eye'> {
  const old = how === 'changed' ? was.layers.find((layer) => layer.id === now.id) : undefined
  return old !== undefined && old.visible !== now.visible ? { eye: now.visible ? 'shown' : 'hidden' } : {}
}

/** Where every diagram inside is, from the top diagram down: by the first shape found that opens it. */
function placesInside(doc: ArchDocument): Map<ID, Where> {
  const inside = subDiagramsOf(doc)
  const places = new Map<ID, Where>()
  const walk = (content: DiagramContent, way: readonly ID[]): void => {
    for (const node of Object.values(content.nodes)) {
      const opens = node.explodesTo
      if (opens === undefined || places.has(opens) || !inside[opens]) continue
      places.set(opens, { way: [...way, node.id], inside: node.label.trim() || node.id })
      walk(inside[opens], [...way, node.id])
    }
  }
  walk(doc, [])
  return places
}

/**
 * What of a diagram is neither a shape, a connector nor a layer: its saved views, its ground layer and the order
 * of the layers that `other`, the version it is held against, has too (a layer that is new or gone is told as
 * that layer).
 */
function restOfDiagram(content: DiagramContent, other: DiagramContent | undefined): unknown {
  const both = new Set(other?.layers.map((layer) => layer.id))
  return [content.views, content.groundLayerId, content.layers.filter((layer) => both.has(layer.id)).map((layer) => layer.id)]
}

/** The diagrams inside that both versions have, each with its name and what of it is no item, held against the other version's: one that is new or gone is told by the shape that holds it. */
function restInside(doc: ArchDocument, other: ArchDocument): unknown {
  const others = subDiagramsOf(other)
  return Object.values(subDiagramsOf(doc))
    .filter((sub) => others[sub.id] !== undefined)
    .map((sub) => [sub.id, sub.name, restOfDiagram(sub, others[sub.id])])
}

/** The ids of what the older of two versions of one diagram has and the newer has not. */
function goneFrom(was: DiagramContent, is: DiagramContent): { nodes: Set<ID>; edges: Set<ID> } {
  const gone = (old: Readonly<Record<ID, unknown>>, now: Readonly<Record<ID, unknown>>): Set<ID> => new Set(Object.keys(old).filter((id) => now[id] === undefined))
  return { nodes: gone(was.nodes, is.nodes), edges: gone(was.edges, is.edges) }
}

/**
 * The scenarios of the older version as the removals between the two versions alone leave them, by the one rule
 * of what a removal takes with it (`withoutRefs`): a step that went along a connector that is gone, a what-if
 * that changed a shape that is gone. Held against these, what a removal emptied is no change of its own: one
 * removal is told once, as the removed shape's connectors are.
 */
function scenariosLeft(a: ArchDocument, b: ArchDocument): readonly Scenario[] {
  const is = subDiagramsOf(b)
  const top = withoutRefs(factoryOf(a), { ...goneFrom(a, b), diagram: null })
  return Object.values(subDiagramsOf(a)).reduce((factory, sub) => withoutRefs(factory, { ...goneFrom(sub, is[sub.id] ?? NOTHING), diagram: sub.id }), top).scenarios
}

/** The steps both versions have that changed their place among each other: those outside the longest run of steps that kept their order. */
function movedSteps(was: readonly ScenarioStep[], is: readonly ScenarioStep[]): Set<ID> {
  const now = is.filter((step) => was.some((old) => old.id === step.id)).map((step) => step.id)
  const then = was.filter((old) => now.includes(old.id)).map((old) => old.id)
  // The longest common subsequence of the two orders, by the table of its lengths.
  const lengths = then.map(() => now.map(() => 0))
  const at = (i: number, j: number): number => (i < 0 || j < 0 ? 0 : lengths[i][j])
  then.forEach((id, i) => now.forEach((other, j) => (lengths[i][j] = id === other ? at(i - 1, j - 1) + 1 : Math.max(at(i - 1, j), at(i, j - 1)))))
  const moved = new Set(now)
  for (let i = then.length - 1, j = now.length - 1; i >= 0 && j >= 0; ) {
    if (then[i] === now[j]) {
      moved.delete(then[i])
      i--
      j--
    } else if (at(i - 1, j) >= at(i, j - 1)) i--
    else j--
  }
  return moved
}

/** A step by its short name, else by the first words of what it says. */
function stepName(step: ScenarioStep): string {
  return (step.title ?? '').trim() || step.say.trim()
}

function scenarioChanged(old: Scenario, now: Scenario): Changed[] {
  const of = { id: now.id, name: now.name }
  const moved = movedSteps(old.steps ?? [], now.steps ?? [])
  const place = (step: ScenarioStep, how: Changed['how']): number => (how === 'removed' ? old.steps : now.steps).findIndex((one) => one.id === step.id) + 1
  const parts = ['id', 'name', 'steps', 'whatIfs']
  const which: Which[] = [...(old.name !== now.name ? (['renamed'] as const) : []), ...(alike(without(old, parts), without(now, parts)) ? [] : (['other'] as const))]
  return [
    ...(which.length > 0 ? [{ kind: 'scenario', id: now.id, how: 'changed', which, name: now.name, way: [] } satisfies Changed] : []),
    ...compared(
      old.steps ?? [],
      now.steps ?? [],
      (was, is) => [...(alike(was, is) ? [] : (['other'] as const)), ...(moved.has(is.id) ? (['moved'] as const) : [])],
      (step, how, differs) => ({ kind: 'step', id: step.id, how, which: differs, name: stepName(step), way: [], scenario: of, place: place(step, how) }),
    ),
    ...compared<WhatIf>(
      old.whatIfs ?? [],
      now.whatIfs ?? [],
      (was, is) => (alike(was, is) ? [] : [was.name !== is.name ? 'renamed' : 'other']),
      (whatIf, how, differs) => ({ kind: 'whatIf', id: whatIf.id, how, which: differs, name: whatIf.name, way: [], scenario: of }),
    ),
  ]
}

/** The scenarios, their steps and their what-ifs that differ. A scenario that is new or gone is one change, whatever it holds. */
function factoryChanged(was: readonly Scenario[], is: readonly Scenario[]): Changed[] {
  const before = new Map(was.map((scenario) => [scenario.id, scenario]))
  const after = new Set(is.map((scenario) => scenario.id))
  const whole = (scenario: Scenario, how: Changed['how']): Changed => ({ kind: 'scenario', id: scenario.id, how, which: [], name: scenario.name, way: [] })
  return [
    ...is.flatMap((scenario) => {
      const old = before.get(scenario.id)
      return old ? scenarioChanged(old, scenario) : [whole(scenario, 'added')]
    }),
    ...was.filter((old) => !after.has(old.id)).map((old) => whole(old, 'removed')),
  ]
}

/** A part of a decision's record, as the model names the parts; and its tag, by which it is named everywhere. */
export type DecisionPart = keyof typeof PART_NAMES | 'tag'

/**
 * The parts of a decision that differ between two versions of it. What it is about is the things themselves,
 * in their order (the model's `sameItem`), and not the name the record keeps of each: that name follows a
 * rename of its thing, which is the thing's change and none of the decision's. Its TAG differs where the record
 * keeps its id and has another number: the app gives a number once, but the merge of two sides that each gave
 * the same one gives another, and a file may. THE ONE COMPARISON OF A DECISION: `describeChanges` asks it for the
 * line of a changed decision.
 */
export function decisionParts(old: Decision, now: Decision): DecisionPart[] {
  const sameThings = old.about.length === now.about.length && old.about.every((entry, at) => sameItem(entry, now.about[at]))
  const parts = (Object.keys(PART_NAMES) as Array<keyof typeof PART_NAMES>).filter((part) => (part === 'about' ? !sameThings : !alike(old[part], now[part])))
  return old.number === now.number ? parts : ['tag', ...parts]
}

/** What a decision that stands is first about, of the things that are in the drawing (`Changed.about`); nothing where it is about none. */
function firstAbout(record: Decision, read: (entry: DecisionAbout) => AboutNow, places: ReadonlyMap<ID, Where>): Pick<Changed, 'about'> {
  const first = record.about.map(read).find((item) => item.live)
  const where = first === undefined ? undefined : first.diagram === null ? TOP : places.get(first.diagram)
  return first && where ? { about: { kind: first.type, id: first.id, way: where.way } } : {}
}

/**
 * The decisions that differ, each by its record's id, its tag and its title: one that is new or gone is one
 * change, and so is one of which any part differs. `places`: where every diagram inside the newer version is.
 */
function decisionsChanged(a: ArchDocument, b: ArchDocument, places: ReadonlyMap<ID, Where>): Changed[] {
  // One walk of the newer version's diagrams, and only where a decision that stands differs.
  let read: ((entry: DecisionAbout) => AboutNow) | undefined
  return compared(
    decisionsOf(a),
    decisionsOf(b),
    (old, now) => (decisionParts(old, now).length > 0 ? ['other'] : []),
    (record, how, which) => ({ kind: 'decision', id: record.id, how, which, name: record.title, tag: tagOf(record), way: [], ...(how === 'removed' ? {} : firstAbout(record, (read ??= aboutReader(b)), places)) }),
  )
}

/**
 * The drawing's own change: its name, its look (`SETTINGS_LOOK`), a turn of the whole drawing to a look or back
 * (`restyled`), and everything else of it that is no item. `a`: the older version in the look of the newer
 * one; `lookWas`: the look that it said as it stood.
 */
function drawingChanged(a: ArchDocument, b: ArchDocument, lookWas: unknown): Changed[] {
  const which: Which[] = []
  if (a.name !== b.name) which.push('renamed')
  if (lookWas !== b.settings.palette) which.push('restyled')
  const look = (doc: ArchDocument): unknown => SETTINGS_LOOK.map((part) => (part === 'shapeTheme' ? shapeThemeOf(doc) : doc.settings[part]))
  if (!alike(look(a), look(b))) which.push('look')
  // The order of the scenarios both versions have: one that is new or gone is told as that scenario.
  const factory = (doc: ArchDocument, other: ArchDocument): unknown => {
    const { scenarios, kinds, office } = factoryOf(doc)
    const both = new Set(factoryOf(other).scenarios.map((scenario) => scenario.id))
    return [scenarios.filter((scenario) => both.has(scenario.id)).map((scenario) => scenario.id), kinds, office]
  }
  // How the data flow is watched is no edit: no Undo puts it back.
  const settings = (doc: ArchDocument): unknown => [without(doc.settings, [...SETTINGS_LOOK, 'sim']), without(doc.settings.sim, ['speed', 'showCounters'])]
  const diagrams = (doc: ArchDocument, other: ArchDocument): unknown => [restOfDiagram(doc, other), restInside(doc, other)]
  if (!alike([settings(a), factory(a, b), diagrams(a, b), phasesOf(a)], [settings(b), factory(b, a), diagrams(b, a), phasesOf(b)], true) || !sameCanvasGradientWords(a.settings, b.settings)) which.push('other')
  return which.length > 0 ? [{ kind: 'drawing', id: b.id, how: 'changed', which, name: b.name, way: [] }] : []
}

/**
 * Every item that differs between two versions of one drawing: the drawing itself first, then its scenarios
 * with their steps and what-ifs, its decisions, the top diagram, each diagram inside. A shape that moved is
 * one change: its connectors, whose paths are worked out, are none. A shape that was removed is one change: its
 * connectors, its loops and what a story or a loop that stays lost with it are none. A diagram inside that is new or gone is one change, of the
 * shape that holds it, whatever the diagram holds (as a scenario that is new or gone is). A switch of the shape
 * theme is the drawing's look and restyles no shape, and the number that the drawing says for the text on its
 * shapes is the drawing's and resizes none. A turn of the whole drawing to a look, or back to as it was drawn,
 * is one change of the drawing: what the look wrote restyles no shape and no connector (../look/inLookOf.ts).
 * Two versions of different drawings have nothing in common
 * to tell: no changes.
 */
export function whatChanged(before: ArchDocument, after: ArchDocument): Changed[] {
  let a = flattenToRoot(before)
  const b = flattenToRoot(after)
  if (a.id !== b.id) return []
  const lookWas = a.settings.palette
  a = inLookOf(a, b)
  const drawing = drawingChanged(a, b, lookWas)
  if (shapeThemeOf(a) !== shapeThemeOf(b)) a = applyShapeTheme(a, shapeThemeOf(b))
  a = withShapeTextSize(a, shapeTextSize(b.settings))
  const version = (doc: ArchDocument, content: DiagramContent): Version => ({ content, explanations: doc.explanations ?? {} })
  const placesWas = placesInside(a)
  const placesIs = placesInside(b)
  const out = [...drawing, ...factoryChanged(scenariosLeft(a, b), factoryOf(b).scenarios), ...decisionsChanged(a, b, placesIs), ...contentChanged(version(a, a), version(b, b), TOP)]
  const was = subDiagramsOf(a)
  const is = subDiagramsOf(b)
  for (const id of new Set([...Object.keys(was), ...Object.keys(is)])) {
    const where = placesIs.get(id) ?? placesWas.get(id)
    // A diagram only one version has is told by its shape, which opens another diagram than before; one that no shape opens has nobody to tell it but its items.
    if (where && (!was[id] || !is[id])) continue
    out.push(...contentChanged(version(a, was[id] ?? NOTHING), version(b, is[id] ?? NOTHING), where ?? TOP))
  }
  return out
}
