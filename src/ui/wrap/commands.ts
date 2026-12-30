import { currentDoc, goToLayer, keepShown, revealNodes, toast } from '../../commands/context'
import type { CommandDef } from '../../commands/meta'
import { shortcutLabel } from '../../commands/registry'
import { readFactory } from '../../factory/engine'
import { stepsThatCannot as stepsThatCannotAsRead, storiesWorse } from '../../factory/storiesCannot'
import { subDiagramsOf, trailOf } from '../../model/diagrams'
import { homeLoopsLetGoSentence, homeLoopsTravel, homeLoopsUnwrappedSentence } from '../../model/homeLoopTravel'
import { sankeysLeftSentence } from '../../model/sankeyTravel'
import { insideShape, liveDiagrams, lostInsides } from '../../model/insideEnds'
import { resolveEdgeFactory, resolveNodeFactory } from '../../model/factory'
import { footprintCorners, nodeBaseY } from '../../model/geometry'
import type { AnchorSide, ArchDocument, DiagramContent, ID, NodeItem, SubDiagram, Vec2 } from '../../model/types'
import { applyUnwrap, planUnwrap, unwrapRefusal, wayOutFor } from '../../model/unwrap'
import type { UnwrapHints } from '../../model/unwrap'
import { waysInto } from '../../model/wrap'
import type { WrapAs } from '../../model/wrap'
import { bridge, worldToScreen } from '../../scene/bridge'
import { apartOnStage } from '../../store/apartOnStage'
import { historyStep, useDoc } from '../../store/docStore'
import { withShapesOnStage } from '../../store/shapeOnStage'
import { useUI } from '../../store/uiStore'
import { isAwsOnly } from '../rail/aws'
import { rememberConcept } from '../rail/recent'
import type { KindChoice } from './chooser'
import { asRead, listed, lockedRefusal, lostWaysToast, REASON, shapeName, UNWRAP_REASON, unwrappedToast, wrappedToast } from './words'

/**
 * "Wrap the selection in a new shape" and "Unwrap this shape": the commands, what each does (the wrap once its
 * dialog has asked), and what it leaves of the editor afterwards. The document's part is the store's
 * `wrapNodes` (model/wrap.ts) and one recipe over `applyUnwrap` (model/unwrap.ts). What a message says of a shape
 * of the open diagram is the name that the stage draws.
 */

/** The shapes of the open diagram that are selected, as ids. Selected connectors do not count. */
export function selectedShapes(): ID[] {
  const { nodes } = currentDoc()
  return useUI.getState().selection.nodeIds.filter((id) => !!nodes[id])
}

/** Opens the dialog, or says in a toast why these shapes cannot be wrapped as they are. */
export function askWrap(): void {
  const ids = selectedShapes()
  if (ids.length < 2) return
  const refusal = lockedRefusal(withShapesOnStage(currentDoc()), ids)
  if (refusal) {
    toast(refusal)
    return
  }
  useUI.getState().openDialog('wrap')
}

/* ----------------------------------------------- what this session remembers */

let lastKind: KindChoice | null = null

/** The kind of the last wrap of this session: what the dialog chooses at first. */
export function lastWrapKind(): KindChoice | null {
  return lastKind
}

interface Wrapped {
  /** The shape with the diagram inside: the new shape of a wrap, the shape that went with an Unwrap. */
  shape: ID
  /** The shapes inside it: those that went inside with a wrap, those that came out with an Unwrap. */
  inside: ID[]
  /**
   * Of a wrap: each connector that crossed, with the side and the place its end had at its shape and the bend
   * points it had, and what the wrap wrote at the new shape and the bend points it kept: an Unwrap of a
   * connector that was not touched since gives it exactly the end and the bend points it had, and counts the
   * ends that did not get their side back.
   */
  sides?: Record<ID, CrossedEnd>
  /** Of a wrap: where each shape that went inside stood. */
  places?: Record<ID, Vec2>
  /**
   * Of a wrap inside a shape's diagram: what the diagram above said into the shapes that went inside. A way is
   * one level deep, so the wrap leads such an end to the new shape, and an Unwrap there leads it to the way in
   * or the way out: what it said before is in no document, and only an Unwrap of this session can give it back.
   */
  above?: AboveWay[]
}

/** One end of a connector of the diagram above that said a shape of the diagram that was open: the shape it is at, and the shape it said. */
interface AboveWay {
  /** The diagram the connector is in: null for the main diagram. */
  diagram: ID | null
  edge: ID
  end: 'source' | 'target'
  at: ID
  inside: ID
}

interface CrossedEnd {
  end: 'source' | 'target'
  /** The shape the end was at: one of the shapes that went inside. */
  at: ID
  was: { side: AnchorSide; offset?: number }
  /** The bend points the connector had before the wrap (the wrap takes those inside the box round the shapes). */
  wasBends: Vec2[] | undefined
  wrote: { side: AnchorSide; offset?: number }
  /** The bend points the wrap left it, as text: to see whether anybody changed them since. */
  bends: string
  /**
   * Where the end's own shape has a diagram inside and the end said a shape of it (a wrap round a wrapped
   * shape): that shape (`at`) and the shape inside it that the end said. A way is one level deep, so the wrap
   * leads the end to `at` inside the new shape and what it said inside `at` is in no document: only an Unwrap
   * of this session can give it back.
   */
  said?: { at: ID; inside: ID }
}

/** The wraps and Unwraps of this session, so that the selection can follow Mod+Z and Shift+Mod+Z. */
const wraps: Wrapped[] = []
const REMEMBERED = 100
let following: (() => void) | null = null

/** Forgets what the session remembers (for tests). */
export function forgetWraps(): void {
  wraps.length = 0
  lastKind = null
  following?.()
  following = null
}

/** One diagram of a document as it stands, wherever the person is: the open one, one above it, or one that is closed. */
function contentOf(doc: ArchDocument, diagram: ID | null): Pick<DiagramContent, 'nodes' | 'edges'> | undefined {
  if ((doc.openDiagramId ?? null) === diagram) return doc
  const frame = trailOf(doc).find((one) => one.diagramId === diagram)
  if (frame) return frame
  return diagram === null ? undefined : subDiagramsOf(doc)[diagram]
}

/** The shapes of one diagram of a document, wherever the person is. */
function shapesOf(doc: ArchDocument, diagram: ID | null): Record<ID, NodeItem> | undefined {
  return contentOf(doc, diagram)?.nodes
}

/**
 * Mod+Z is the one way back from a wrap, so the selection follows it: when the new shape of a wrap of this
 * session is gone and its shapes stand in the open diagram again, they are the selection; when it is back and
 * they are gone, it is. Subscribed at the first wrap, so after the store's own pruning of the selection
 * (store/sync.ts); nothing else of the editor moves.
 *
 * The diagram that is open after the step is held against the same diagram before it, wherever the person was
 * then: the wrap's toast invites Mod+Enter and then Mod+Z, and that Mod+Z is pressed inside the new diagram and
 * puts the diagram above back on the stage. A diagram that is only opened or closed changed in nothing.
 */
function follow(): void {
  if (following) return
  following = useDoc.subscribe((state, before) => {
    const next = state.doc
    const prev = before.doc
    if (next === prev || next.nodes === prev.nodes || next.id !== prev.id) return
    const open = next.openDiagramId ?? null
    const was = open === (prev.openDiagramId ?? null) ? prev.nodes : shapesOf(prev, open)
    const is = next.nodes
    if (!was || was === is) return
    for (let i = wraps.length - 1; i >= 0; i--) {
      const wrap = wraps[i]
      const stood = !!was[wrap.shape]
      const stands = !!is[wrap.shape]
      if (stood === stands) continue
      const all = (nodes: Record<ID, NodeItem>): boolean => wrap.inside.every((id) => !!nodes[id])
      if (stood && all(is) && !all(was)) useUI.getState().select({ nodeIds: [...wrap.inside], edgeIds: [] })
      else if (stands && all(was) && !all(is)) useUI.getState().select({ nodeIds: [wrap.shape], edgeIds: [] })
      else continue
      return
    }
  })
}

/* ------------------------------------------------------------------ the wrap */

/**
 * Wraps shapes of the open diagram as the dialog was answered, and leaves the editor where the person is: the
 * new shape selected alone, its layer the active one, in view; its diagram is not opened. Says what was done
 * in a toast. Null, with nothing changed and nothing said, when the store refuses.
 */
export function wrapShapes(ids: readonly ID[], as: WrapAs): ID | null {
  const before = currentDoc()
  // What the diagram above says into these shapes, read before the wrap leads it to the new shape.
  const above: AboveWay[] = waysInto(before, before, before.openDiagramId ?? null, ids).map((way) => ({ diagram: way.diagram, edge: way.edge.id, end: way.end, at: way.shape.id, inside: way.edge[way.end].inside as ID }))
  let sankeys = ''
  const id = useDoc.getState().wrapNodes(ids, as, (left) => {
    sankeys = sankeysLeftSentence(left)
  })
  if (!id) return null
  const doc = currentDoc()
  const shape = doc.nodes[id]
  const inside = Object.keys((shape.explodesTo && doc.diagrams?.[shape.explodesTo]?.nodes) || {})
  const ends = Object.values(doc.edges).filter((edge) => edge.source.nodeId === id || edge.target.nodeId === id)
  const crossing = ends.length
  // The side each of them had at its shape: where it did not face where the connector goes from the new shape
  // the wrap gave the end another, and an Unwrap says how many did not get theirs back.
  const sides: Record<ID, CrossedEnd> = {}
  for (const edge of ends) {
    const was = before.edges[edge.id]
    if (!was) continue
    const end = edge.source.nodeId === id ? 'source' : 'target'
    sides[edge.id] = { end, at: was[end].nodeId, was: { side: was[end].side, offset: was[end].offset }, wasBends: was.waypoints?.map((p) => ({ ...p })), wrote: { side: edge[end].side, offset: edge[end].offset }, bends: JSON.stringify(edge.waypoints ?? []) }
    const inner = was[end].inside
    if (inner !== undefined && insideShape(before, before, was[end])) sides[edge.id].said = { at: was[end].nodeId, inside: inner }
  }
  const places: Record<ID, Vec2> = {}
  for (const one of inside) if (before.nodes[one]) places[one] = { ...before.nodes[one].position }

  wraps.push({ shape: id, inside, sides, places, ...(above.length > 0 ? { above } : {}) })
  if (wraps.length > REMEMBERED) wraps.shift()
  follow()
  lastKind = as.concept ? { concept: as.concept } : { kind: as.kind ?? 'roundedBox' }
  // A service of AWS is not among what was used lately: that list shows the catalogue's own concepts (the rail's rule).
  if (as.concept && !isAwsOnly(as.concept)) rememberConcept(as.concept)

  goToLayer(shape.layerId, 'add')
  keepShown([id])
  useUI.getState().select({ nodeIds: [id], edgeIds: [] })
  revealNodes([id])
  // The loops that the wrap let go, reckoned by the model's one rule on the diagram as it stood.
  const loops = homeLoopsLetGoSentence(homeLoopsTravel(before, null, new Map(inside.map((one) => [one, one]))))
  toast(wrappedToast(inside.length, shape.label.replace(/\s+/g, ' ').trim() || 'the new shape', crossing, shortcutLabel('diagram.open'), shortcutLabel('edit.undo'), [loops, sankeys].filter(Boolean).join(' ')), 'success')
  return id
}

/* ---------------------------------------------------------------- the Unwrap */

/** The one selected shape of the open diagram when it opens a diagram with something in it, else null. */
function shapeToUnwrap(): NodeItem | null {
  const doc = currentDoc()
  const { nodeIds } = useUI.getState().selection
  if (nodeIds.length !== 1) return null
  const shape = doc.nodes[nodeIds[0]]
  const inner = shape?.explodesTo ? subDiagramsOf(doc)[shape.explodesTo] : undefined
  return shape && inner && Object.keys(inner.nodes).length > 0 ? shape : null
}

/**
 * Where a connector of the shape that says no shape inside ends and starts after an Unwrap: the shape the app
 * lets work in at (the engine's reading of the shape), and the last shape inside, as a drawing is read, that
 * takes part in a run and that no hand-off leaves. Either is left out where there is none; the plan then takes
 * the first and the last shape of the diagram inside. (A connector that leaves and waits for an outcome has a
 * way out of its own: `wayOutFor` of model/unwrap.ts, which the command hands the shapes inside as they are read.)
 */
export function unwrapHints(doc: ArchDocument, shape: NodeItem, inner: SubDiagram): Pick<UnwrapHints, 'entry' | 'exit'> {
  const hints: Pick<UnwrapHints, 'entry' | 'exit'> = {}
  try {
    const graph = readFactory(doc)
    const diagram = doc.openDiagramId ?? null
    const station = [...graph.stations.values()].find((one) => one.nodeId === shape.id && one.diagram === diagram)
    const entry = station?.inner ? graph.stations.get(station.inner.entries[0])?.nodeId : undefined
    if (entry !== undefined && inner.nodes[entry]) hints.entry = entry
  } catch {
    // A drawing the engine cannot read: the first shape of the diagram inside.
  }
  const handsOn = new Set(Object.values(inner.edges).filter((edge) => resolveEdgeFactory(inner, edge).role === 'flow').map((edge) => edge.source.nodeId))
  const ends = asRead(inner, Object.keys(inner.nodes)).filter((node) => !handsOn.has(node.id) && resolveNodeFactory(inner, node).role !== 'none')
  if (ends.length > 0) hints.exit = ends[ends.length - 1].id
  return hints
}

/** How many steps of each scenario's story cannot happen as the drawing stands, by the scenario's id. */
export function stepsThatCannot(doc: ArchDocument): Map<ID, number> {
  return stepsThatCannotAsRead(doc, readFactory)
}

/** Whether every one of these shapes of the open diagram is on the stage, whole. True where there is no stage to ask. */
function allInView(ids: readonly ID[]): boolean {
  const root = bridge.root
  if (!root) return true
  const doc = apartOnStage(currentDoc())
  const stage = root.gl.domElement.getBoundingClientRect()
  for (const id of ids) {
    const node = doc.nodes[id]
    if (!node) continue
    const base = nodeBaseY(doc, node)
    for (const corner of footprintCorners(node)) {
      for (const y of [base, base + node.size.height]) {
        const p = worldToScreen({ x: corner.x, y, z: corner.z })
        if (!p || p.behind || p.x < stage.left || p.x > stage.right || p.y < stage.top || p.y > stage.bottom) return false
      }
    }
  }
  return true
}

/**
 * Unwraps the one selected shape: its diagram inside comes back onto this diagram, in one undo step, with no
 * question. What came out is the selection, the shape's layer stays the active one, and the camera stays where
 * it is unless part of what came out is out of view (then it frames what came out). Says what was done in a
 * toast; where the shape cannot be unwrapped as things are, says why, and nothing changes. The ids of the
 * shapes that came out, or null.
 */
export function unwrapSelected(): ID[] | null {
  const shape = shapeToUnwrap()
  if (!shape) return null
  const doc = currentDoc()
  const drawn = withShapesOnStage(doc)
  const refusal = unwrapRefusal(drawn, drawn, shape.id)
  if (refusal) {
    toast(refusal)
    return null
  }
  const inner = subDiagramsOf(doc)[shape.explodesTo as ID]
  const plan = planUnwrap(doc, doc, shape.id, {
    ...unwrapHints(doc, shape, inner),
    exitFor: wayOutFor(doc, inner, asRead(inner, Object.keys(inner.nodes))),
    grid: doc.settings.snapToGrid ? doc.settings.gridSize : undefined,
  })
  if (!plan) return null
  const name = shapeName(drawn.nodes[shape.id])
  const layerName = doc.layers.find((layer) => layer.id === shape.layerId)?.name ?? 'its layer'
  // The sides this session's wrap of the shape found at the ends that still say a shape inside: counted after
  // the Unwrap, those that are not what they were. (Of a shape from a file nobody knows, and nothing is said.)
  const wrap = wraps.findLast((one) => one.shape === shape.id && one.sides !== undefined)
  const had = Object.entries(wrap?.sides ?? {}).flatMap(([id, one]) => {
    const edge = doc.edges[id]
    if (!edge || edge[one.end].nodeId !== shape.id || edge[one.end].inside === undefined) return []
    const untouched = edge[one.end].side === one.wrote.side && edge[one.end].offset === one.wrote.offset && JSON.stringify(edge.waypoints ?? []) === one.bends
    // What the end said inside its own shape before that wrap, while it still leads to that shape.
    const said = one.said && edge[one.end].inside === one.said.at ? one.said : undefined
    return [{ id, end: one.end, at: one.at, was: one.was, wasBends: one.wasBends, untouched, said }]
  })
  const cameAs = new Map(plan.shapes.map((one) => [one.from, one.id]))
  const cameFrom = new Map(plan.shapes.map((one) => [one.id, one.from]))
  const here = doc.openDiagramId ?? null
  // What the diagram above says into this shape (an Unwrap inside a shape's diagram): a way is one level deep,
  // so after the Unwrap such an end says the way in or the way out. Where this session's wrap of the shape
  // remembers the shape the end said before it, and that shape comes out, the end says it again (`back`).
  const above = waysInto(doc, doc, here, [shape.id]).map((way) => {
    const was = wrap?.above?.find((one) => one.diagram === way.diagram && one.edge === way.edge.id && one.end === way.end && one.at === way.shape.id)
    return { diagram: way.diagram, edge: way.edge.id, end: way.end, at: way.shape.id, name: shapeName(way.shape), back: was ? cameAs.get(was.inside) : undefined }
  })
  // The stories as they play before the Unwrap (the AI factory interface: Basic tells none).
  const cannot = useUI.getState().appMode === 'basic' ? null : stepsThatCannot(doc)
  // Whether every shape inside stands where it stood before that wrap: then a bend point the wrap took (it lay
  // inside the box round the shapes) is where the connector went, and can come back with the shapes.
  const inPlace = !!wrap?.places && Object.values(inner.nodes).every((node) => wrap.places?.[node.id]?.x === node.position.x && wrap.places?.[node.id]?.z === node.position.z)

  let sankeys = ''
  useDoc.getState().apply((d) => {
    applyUnwrap(d as ArchDocument, d as ArchDocument, d.openDiagramId ?? null, plan, (left) => {
      sankeys = sankeysLeftSentence(left)
    })
    // What a connector said inside a shape that this session wrapped again comes back with that shape, where
    // the shape it said is still a shape of the diagram inside it (a way is not a place: also where the shapes
    // come out beside where the shape stood).
    for (const one of had) {
      const edge = d.edges[one.id]
      if (!one.said || !edge) continue
      const end = edge[one.end]
      if (end.nodeId !== cameAs.get(one.said.at) || end.inside !== undefined) continue
      const again = { ...end, inside: one.said.inside }
      if (!insideShape(d as ArchDocument, d as ArchDocument, again)) continue
      d.edges[one.id] = one.end === 'source' ? { ...edge, source: again } : { ...edge, target: again }
    }
    // The other way round: shapes of the diagram inside were wrapped in a new shape there, in this session,
    // after this shape had its connectors. Such a connector comes out at that new shape, and the shape it said
    // before that wrap is a shape inside it: it says that shape again.
    for (const one of plan.ends) {
      const edge = d.edges[one.edge]
      const end = edge?.[one.end]
      if (!one.said || !edge || !end || end.nodeId !== one.to || end.inside !== undefined || !d.nodes[one.to]?.explodesTo) continue
      const below = wraps.findLast((made) => made.shape === cameFrom.get(one.to) && made.above !== undefined)
      const was = below?.above?.find((way) => way.diagram === here && way.edge === one.edge && way.end === one.end && way.at === shape.id)
      if (!was) continue
      const again = { ...end, inside: was.inside }
      if (!insideShape(d as ArchDocument, d as ArchDocument, again)) continue
      d.edges[one.edge] = one.end === 'source' ? { ...edge, source: again } : { ...edge, target: again }
    }
    // What the diagram above said into shapes that this session wrapped in this shape: said again, where the
    // end is still at its shape and the shape it said came out.
    for (const one of above) {
      const edges = contentOf(d as ArchDocument, one.diagram)?.edges
      const edge = edges?.[one.edge]
      if (!edges || !edge || one.back === undefined || !d.nodes[one.back] || edge[one.end].nodeId !== one.at) continue
      edges[one.edge] = one.end === 'source' ? { ...edge, source: { ...edge.source, inside: one.back } } : { ...edge, target: { ...edge.target, inside: one.back } }
    }
    // What this session's wrap changed on a connector, and nobody touched since, comes back exactly: the side and
    // the place its end had at its shape and, where every shape stands where it stood, the bend points the wrap
    // took. (Where the shapes come out beside where the shape stood, the model's rule stands; so it does for an
    // end that comes out at another shape than the one it had.)
    if (plan.moved) return
    for (const one of had) {
      const edge = d.edges[one.id]
      if (!one.untouched || !edge || edge[one.end].nodeId !== cameAs.get(one.at)) continue
      const end = { ...edge[one.end], side: one.was.side }
      if (one.was.offset !== undefined) end.offset = one.was.offset
      else delete end.offset
      const next = one.end === 'source' ? { ...edge, source: end } : { ...edge, target: end }
      if (inPlace) {
        if (one.wasBends && one.wasBends.length > 0) next.waypoints = one.wasBends.map((p) => ({ ...p }))
        else delete next.waypoints
      }
      d.edges[one.id] = next
    }
  }, { placesOfFile: true })
  const after = currentDoc()
  const came = plan.shapes.map((one) => one.id).filter((id) => !!after.nodes[id])
  if (after.nodes[shape.id] || came.length === 0) return null
  const sides = had.filter((one) => after.edges[one.id] && after.edges[one.id][one.end].side !== one.was.side).length
  const named = withShapesOnStage(after).nodes
  // The shapes at which the connectors that left and said nothing start now: the way out, and where one waits
  // for an outcome, the shape that ends that way.
  const startsAt = [...new Set(plan.ends.filter((one) => !one.said && one.end === 'source').map((one) => one.to))].flatMap((id) => (after.nodes[id] ? [shapeName(named[id])] : []))
  // The ends that came out at a shape with a diagram inside and say no shape inside it. A wrap round such a
  // shape forgets what they said there, and of a shape this session did not wrap (or whose way does not hold
  // any more) nobody can give it back: counted, but for the ends this session's wrap found saying nothing.
  const silent = plan.ends.filter((one) => {
    const edge = after.edges[one.edge]
    const at = after.nodes[one.to]
    if (!one.said || !edge || !at?.explodesTo || edge[one.end].nodeId !== one.to || edge[one.end].inside !== undefined) return false
    if (Object.keys(subDiagramsOf(after)[at.explodesTo]?.nodes ?? {}).length === 0) return false
    const found = wrap?.sides?.[one.edge]
    return !(found && found.end === one.end && found.said === undefined && cameAs.get(found.at) === one.to)
  })
  const silentAt = [...new Set(silent.map((one) => one.to))]
  // The ends of the diagram above that nobody could give the shape they said: they say the way in or the way
  // out now, and the toast counts them and names the two shapes, so that nothing is guessed in silence.
  const guessed = above.filter((one) => {
    const end = contentOf(after, one.diagram)?.edges[one.edge]?.[one.end]
    return !!end && end.nodeId === one.at && !(one.back !== undefined && end.inside === one.back)
  })
  const guessedAt = [...new Set(guessed.map((one) => `${one.diagram ?? ''}/${one.at}`))]
  // The stories that cannot tell every step now and could before (or more steps than before).
  const stories = cannot ? storiesWorse(cannot, stepsThatCannot(after)) : 0

  wraps.push({ shape: shape.id, inside: came })
  if (wraps.length > REMEMBERED) wraps.shift()
  follow()

  goToLayer(plan.layerId, 'add')
  keepShown(came)
  useUI.getState().select({ nodeIds: came, edgeIds: [] })
  if (!allInView(came)) bridge.camera?.fit('selection')
  toast(
    unwrappedToast(
      name,
      {
        shapes: came.length,
        moved: plan.moved,
        arriving: plan.unsaid.arriving,
        leaving: plan.unsaid.leaving,
        entry: after.nodes[plan.entry] ? shapeName(named[plan.entry]) : '',
        exit: listed(startsAt),
        unsaidInside: {
          connectors: new Set(silent.map((one) => one.edge)).size,
          goesIn: silent.some((one) => one.end === 'target'),
          comesOut: silent.some((one) => one.end === 'source'),
          shape: silentAt.length === 1 ? shapeName(named[silentAt[0]]) : null,
        },
        above: {
          connectors: new Set(guessed.map((one) => `${one.diagram ?? ''}/${one.edge}`)).size,
          goesIn: guessed.some((one) => one.end === 'target'),
          comesOut: guessed.some((one) => one.end === 'source'),
          shape: guessedAt.length === 1 ? guessed[0].name : null,
          entry: after.nodes[plan.entry] ? shapeName(named[plan.entry]) : '',
          exit: after.nodes[plan.exit] ? shapeName(named[plan.exit]) : '',
        },
        stories,
        sides,
        crowded: { shapes: plan.crowded, layer: layerName },
        homeLoops: homeLoopsUnwrappedSentence(plan),
        sankeysSaid: sankeys,
      },
      shortcutLabel('edit.undo'),
    ),
    'success',
  )
  return came
}

/* ------------------------------------------------- ways that an edit took away */

let telling: (() => void) | null = null

/**
 * Says, in one toast, when an edit left connectors without the shape inside they said: a shape inside was
 * deleted, or a shape lost its diagram or was given another (the store lets such an end go in the same undo
 * step: model/insideEnds.ts). A run changes with it: work goes in where the app chooses again, and a call or a
 * use is the outer shape's again. Nothing is said after an undo or a redo. Subscribed once, with the commands.
 */
export function tellLostWays(): void {
  if (telling) return
  telling = useDoc.subscribe((state, before) => {
    if (state.doc === before.doc || historyStep() !== null) return
    const lost = lostInsides(before.doc, state.doc)
    if (lost.length === 0) return
    const diagrams = new Map(liveDiagrams(withShapesOnStage(state.doc)).map((one) => [one.id, one.content]))
    const ends = lost.map((one) => {
      const shape = diagrams.get(one.diagram)?.nodes[one.shape]
      return { connector: `${one.diagram ?? ''}/${one.edge}`, end: one.end, shape: `${one.diagram ?? ''}/${one.shape}`, name: shape ? shapeName(shape) : 'a shape' }
    })
    toast(lostWaysToast(ends, shortcutLabel('edit.undo')))
  })
}

/* -------------------------------------------------------------- the commands */

export function wrapCommands(): CommandDef[] {
  tellLostWays()
  return [
    {
      id: 'diagram.wrap',
      title: 'Wrap the selection in a new shape',
      group: 'View',
      keywords: 'nest explode exploding inside internal sub-diagram box',
      run: askWrap,
      enabled: () => useUI.getState().selection.nodeIds.length >= 2,
      meta: { hint: 'It becomes the diagram inside one new shape', unavailable: REASON },
    },
    {
      id: 'diagram.unwrap',
      title: 'Unwrap this shape',
      group: 'View',
      keywords: 'expand flatten dissolve inside',
      run: () => {
        unwrapSelected()
      },
      enabled: () => shapeToUnwrap() !== null,
      meta: { hint: 'Its diagram inside comes back onto this diagram', unavailable: UNWRAP_REASON },
    },
  ]
}
