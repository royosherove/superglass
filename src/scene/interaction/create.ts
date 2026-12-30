import { asideSaid } from '../../api/view'
import { connectedPosition } from '../../commands/connected'
import { phaseForNew, revealNodes, toast } from '../../commands/context'
import { getCommand, shortcutLabel } from '../../commands/registry'
import { connectorJoins, joinsLook } from '../../look/joins'
import { conceptById, createEdge, createNode, KINDS } from '../../model/defaults'
import type { NewEdgeInput, NewNodeInput } from '../../model/defaults'
import { homeLoopByHand } from '../../geometry/homeLoopLayout'
import { connectDefaults, relookDefaults } from '../../model/factory'
import { layerElevation } from '../../model/layers'
import { shapeThemeOf } from '../../model/themes'
import type { ArchDocument, DiagramContent, EdgeEnd, EdgeItem, ID, NodeItem, Vec2 } from '../../model/types'
import { knownNodeStyle } from '../../model/validate'
import { apartOnStage, drawnApart } from '../../store/apartOnStage'
import { getDoc, useDoc } from '../../store/docStore'
import { layerOfPlace, takeLayerOfPlace } from '../../store/partOfPage'
import { shapesShownIn } from '../../store/selectors'
import { stands } from '../../store/stands'
import { hiddenByPerson, useUI } from '../../store/uiStore'
import type { PlacingSpec } from '../../store/uiStore'
import { homeLoopRefusalSays } from '../../ui/chrome/hints'
import { onlyShowing } from '../../ui/layers/layerMath'
import { isLayerCutAway, isLayerSetAside, layerCut, unrevealedLayerIds } from '../layerDive'
import { cutIn } from '../stage/sheets/layerCut'
import { overlapsSource, sideAnchor } from './dots'
import type { DotSide } from './dots'
import { knownImageFootprint } from './imageSize'
import { newTextLook } from './newText'
import { planeMiss, planePoint } from './pointer'
import type { Mods } from './pointer'
import { layerBlockedReason } from './rules'
import { snapPoint } from './snapping'

/** Adding things to the document from pointer input: dropping an armed shape, a box on double-click, connections. */

/** The document's grid, or none where it does not snap. */
function documentGrid(): number {
  const { settings } = getDoc()
  return settings.snapToGrid ? settings.gridSize : 0
}

/** The grid to snap new and moved shapes with: the document's, unless snapping is off or Mod is held. */
export function activeGrid(mods: Mods): number {
  return mods.mod ? 0 : documentGrid()
}

/** The snapped point on a layer's plane under a pointer position, or null when the pointer misses the plane. */
export function layerPointAt(clientX: number, clientY: number, layerId: ID, mods: Mods): Vec2 | null {
  const hit = planePoint(clientX, clientY, layerElevation(getDoc(), layerId))
  return hit ? snapPoint({ x: hit.x, z: hit.z }, activeGrid(mods)) : null
}

/** Shows a sentence once: clicking again does not stack copies of it. */
function say(message: string, tone: 'info' | 'error' = 'info'): void {
  const ui = useUI.getState()
  if (!ui.toasts.some((t) => t.message === message)) ui.toast(message, tone)
}

/**
 * A click that was meant to add a shape found no point on the layer under the pointer: say why, instead of
 * doing nothing while the status bar promises a drop.
 */
export function sayNoSpot(clientX: number, clientY: number, layerId: ID): void {
  const miss = planeMiss(clientX, clientY, layerElevation(getDoc(), layerId))
  if (miss === 'edge-on') say('This layer is seen edge-on from here. Tilt the view to add shapes to it.')
  else if (miss === 'beyond') say('The layer does not reach that far up the view. Point at the layer to add a shape to it.')
}

/** Shapes on a layer seen edge-on slide sideways only: said when such a drag begins. */
export function sayEdgeOnMove(): void {
  say('This layer is seen edge-on, so shapes slide sideways only. Tilt the view to move them in depth.')
}

/** Says why nothing can be added to the layer, when that is the case. Returns true when adding must not go ahead. */
function refuse(layerId: ID): boolean {
  // A layer the cut took away (layerDive.ts) is not drawn either, and no zoom brings it: say what does.
  if (isLayerCutAway(layerId)) {
    const name = (id: ID | null) => getDoc().layers.find((layer) => layer.id === id)?.name.trim()
    // Hidden here, not by the cut: "Show everything" is what brings it back.
    if (isLayerSetAside(layerId)) {
      say(asideSaid([name(layerId) || 'This layer'], hiddenByPerson(useUI.getState()).includes(layerId)), 'error')
      return true
    }
    const key = shortcutLabel('layer.showAll')
    const shown = onlyShowing(name(layerCut()) || 'a layer beneath it', cutIn({ layerCutId: layerCut(), layerCutHeldId: null }, getDoc())?.mates)
    say(`${name(layerId) || 'This layer'} is not showing: ${shown}. Show all layers${key ? ` (${key})` : ''} to add shapes to it.`, 'error')
    return true
  }
  // The active layer normally steps off a layer that is waiting to be revealed (store/sync.ts), but it can be
  // made active again from the layers panel. A shape dropped on it would not be drawn: the same trap as a
  // hidden layer, and it gets the same answer.
  const waiting = unrevealedLayerIds()
  const reason = layerBlockedReason(
    getDoc(),
    layerId,
    {
      show: shortcutLabel('layer.toggleVisible'),
      unlock: shortcutLabel('layer.toggleLock'),
      reveal: getCommand('view.reveal')?.title,
    },
    (id) => waiting.includes(id),
  )
  if (reason === null) return false
  say(reason, 'error')
  return true
}

function inputFor(spec: PlacingSpec): Omit<NewNodeInput, 'layerId'> {
  // A shape of one's own is placed as it is: its name, its body and its size.
  if (spec.own) return spec.own
  // A picture armed on its own is an image shape (the default kind would be a box that merely carries it).
  const kind = spec.kind ?? (spec.imageSrc && !spec.concept ? 'image' : undefined)
  const footprint = spec.imageSrc ? knownImageFootprint(spec.imageSrc) : undefined
  return { kind, concept: spec.concept, imageSrc: spec.imageSrc, size: footprint }
}

/**
 * The shape the place tool would drop for a spec, without adding it: its kind, artwork, size and style (for the
 * ghost). A concept looks the way the diagram's shape theme draws it, which is what `useDoc.addNode` drops.
 */
export function previewNode(spec: PlacingSpec, theme: string = shapeThemeOf(getDoc())): NodeItem {
  return createNode({ ...inputFor(spec), layerId: '', theme, drawing: getDoc().settings })
}

/**
 * Drops the armed shape on the active layer, selects it, and goes back to the Select tool unless `keepArmed`.
 *
 * The shape opens for typing straight away, its default name selected, so "drop, type the name" works as it
 * does after a double-click on empty space and after a drop from the keyboard: typed letters go into the shape
 * instead of running single-key shortcuts, and Enter, Escape or a press elsewhere finish. A picture carries no
 * text. While several are being dropped in a row (`keepArmed`) only the kinds that are for writing in (free
 * text, sticky notes) open: the others would otherwise each have to be closed before the next drop.
 *
 * A free text lands as large as its words read at that spot of the view (./newText.ts).
 */
export function placeShape(spec: PlacingSpec, at: Vec2, keepArmed: boolean): ID | null {
  const ui = useUI.getState()
  const layerId = takeLayerOfPlace(at)
  if (refuse(layerId)) return null
  const id = useDoc.getState().addNode({ ...inputFor(spec), ...newTextLook(spec, layerId, at), layerId, x: at.x, z: at.z })
  // A drawing that holds no more shapes took none, and said so: nothing is there to select.
  if (!stands(id)) return null
  ui.select({ nodeIds: [id] })
  if (!keepArmed) ui.setTool('select')
  const kind = getDoc().nodes[id]?.kind
  const forWriting = kind === 'text' || kind === 'note'
  if (kind && kind !== 'image' && (forWriting || !keepArmed)) ui.setEditing({ type: 'node', id })
  return id
}

/** Double-click on empty space: a rounded box on the active layer, selected and open for typing. */
export function addBoxAt(at: Vec2): ID | null {
  const ui = useUI.getState()
  const layerId = takeLayerOfPlace(at)
  if (refuse(layerId)) return null
  const id = useDoc.getState().addNode({ kind: 'roundedBox', layerId, x: at.x, z: at.z })
  if (!stands(id)) return null
  ui.select({ nodeIds: [id] })
  ui.setEditing({ type: 'node', id })
  return id
}

/**
 * What a connector drawn from one shape to another is given at first in the AI factory interface: the look of
 * what it is in a run, and its data flow in Basic (docs/design/ai-factory-spec.md 3.2). A hand-off is solid with
 * an arrow, a call solid and thinner with an arrow, "uses" dashed with a dot at its end, a relation dotted with
 * no arrowhead. A hand-off and a call carry data, as every new connector does; a use and a relation have their
 * data flow off, so that Basic plays no packet to a computer or along a dotted line (2.10); a relation between
 * two shapes that both stay out of a run keeps its data flow, so a drawing of such shapes plays. What it is follows
 * from the two shapes by the rules for a connector nobody has said anything about. The answer is the model's
 * (`connectDefaults`, the one function every way of making a connector asks), asked of the diagram as it will be
 * with the connector in it: on a loop of stores one connector changes what the next is.
 *
 * Both are given as the connector is made. What the connector is stays unsaid, so it goes on following the
 * rules as the diagram changes. Its data flow is not set again, and a look the person gave it is left alone; a
 * look that is still the one it was given follows when a connector made later changes what this one is
 * (`othersThatFollow`).
 *
 * This is the one place a connector drawn between two shapes gets them from: the Connect tool, a dot pulled onto
 * a shape and the Story view's "Connect them" all make their connector with `connectShapes`, which asks here.
 *
 * `will` is the diagram as it will be, for a caller that has it in hand: `connectShapes` asks what follows of
 * the very same one (`othersThatFollow`), so the model reads it once for both. Left out, it is worked out here.
 *
 * @returns the whole `style` the connector is to have and, where one is set, its `flow`, as `connectDefaults`
 * answers them: `connectShapes` lays them over what it gives `useDoc.addEdge`. Undefined in the Basic
 * interface, where a new connector is as it always was, and for a connector that cannot be made.
 */
export function lookWhenDrawn(
  input: NewEdgeInput,
  will: WillBe | undefined = asItWillBe(input),
): Pick<EdgeItem, 'style' | 'flow'> | undefined {
  return will && connectDefaults(will.after, will.edge)
}

/** A connector about to be made: the diagram as it is, as it will be with the connector in it, and the connector. */
interface WillBe {
  before: DiagramContent
  after: DiagramContent
  edge: EdgeItem
}

/**
 * The diagram as it is and as it will be with a connector between two of its shapes in it, in the AI factory
 * interface. Undefined in Basic and for a connector that cannot be made.
 */
function asItWillBe(input: NewEdgeInput): WillBe | undefined {
  if (useUI.getState().appMode !== 'factory') return undefined
  const doc = getDoc()
  if (!doc.nodes[input.source] || !doc.nodes[input.target]) return undefined
  const edge = createEdge(input)
  return { before: doc, after: { ...doc, edges: { ...doc.edges, [edge.id]: edge } }, edge }
}

/** What a connector takes when it follows a new one: its whole `style` and, where one is set, its `flow`. */
type Follows = Array<[ID, Pick<EdgeItem, 'style' | 'flow'>]>

/**
 * The connectors that follow a new one (docs/design/ai-factory-spec.md 3.2). A
 * new connector can change what another is in a run: drawn left to right, "agent, reviewer, merge" makes the
 * connector into the reviewer a call, thin, because nothing leaves the reviewer yet, and a hand-off once the
 * next one is drawn; and so on back up a line, however far from the two shapes. Which connectors those are,
 * and what each takes, is the model's to say (`relookDefaults`, beside `connectDefaults`: one that reads another
 * way in the diagram as it will be and still has exactly the look and the data flow it was given; a look or a
 * data flow a person changed is kept, and a stored role never changes). Whoever makes the connector lays the
 * answer over its edit, in the same undo step.
 */
function othersThatFollow(before: DiagramContent, after: DiagramContent): Follows {
  return Object.entries(relookDefaults(before, after))
}

/**
 * The connector `connectShapes` makes of these: what it hands `useDoc.addEdge` (in the AI factory interface
 * with the look of what the connector is, `lookWhenDrawn`), and the diagram as it will be, of which
 * `connectShapes` asks what follows. The pull of a connector out of a dot asks it too, and draws the connector
 * as it will be before it is let go (gestures/pulled.ts).
 */
export function connectorToBe(
  sourceId: ID,
  targetId: ID,
  sourceSide: DotSide | 'auto',
  landing?: Pick<EdgeEnd, 'side' | 'offset' | 'rise'>,
): { input: NewEdgeInput; will: WillBe | undefined } {
  const input: NewEdgeInput = {
    source: sourceId,
    target: targetId,
    sourceSide,
    targetSide: landing?.side ?? 'auto',
    targetOffset: landing?.offset,
    targetRise: landing?.rise,
  }
  const will = asItWillBe(input)
  const given = will && lookWhenDrawn(input, will)
  const { settings } = getDoc()
  // The brand is laid when the connector is added; here it is laid too, so that the pull draws what will land.
  if (settings.brand === undefined) return { input: given ? { ...input, ...given } : input, will }
  const { style } = connectorJoins(createEdge({ ...input, ...given }), settings)
  return { input: { ...input, ...given, style }, will }
}

/**
 * Connects two shapes. Null when the connection is not possible.
 * `select` selects the new connector, which brings up its handles and toolbar: right after pulling one
 * connection out of a dot, in the way while drawing several in a row with the Connect tool.
 * `landing` is where on the target the connector was dropped (its side, the position along it and, on the wall
 * of a shape that stands tall, its height: ARCHITECTURE.md 4.14); without it the target end attaches automatically.
 *
 * In the AI factory interface the connector is made looking like what it is, with the data flow that goes with
 * it (`lookWhenDrawn`), in the same edit: one undo step takes away the connector, look, data
 * flow and all. Where it changes what another connector is, that one follows in the same undo step
 * (`othersThatFollow`): the store's own bracket holds the two edits together.
 */
export function connectShapes(
  sourceId: ID,
  targetId: ID,
  sourceSide: DotSide | 'auto',
  select: boolean,
  landing?: Pick<EdgeEnd, 'side' | 'offset' | 'rise'>,
): ID | null {
  const { input, will } = connectorToBe(sourceId, targetId, sourceSide, landing)
  const follow = will ? othersThatFollow(will.before, will.after) : []
  const store = useDoc.getState()
  const bracket = follow.length > 0 && !store.inGesture()
  if (bracket) store.begin()
  let id: ID | null = null
  try {
    id = store.addEdge(input)
    if (id && follow.length > 0) {
      store.apply((draft) => {
        for (const [other, look] of follow) Object.assign(draft.edges[other], look)
      })
    }
  } finally {
    // The bracket is closed whatever happens inside it: left open, no later edit would be an undo step.
    if (bracket) store.commit()
  }
  if (id && select) useUI.getState().select({ edgeIds: [id] })
  return id
}

/** Every shape but a zone can be connected to itself, whatever the road: a zone is the ground of the shapes in it. */
export function takesLoop(shape: NodeItem): boolean {
  return shape.kind !== 'zone'
}

/** The side a loop leaves from where no dot was pulled: the right one, as the first loop most people draw does. */
export const LOOP_SIDE: DotSide = 'e'

/**
 * Connects a shape to itself where no dot was pulled: at the Connect tool's second click on the shape it began
 * on, and from the keyboard ("Connect this shape to itself"). It is the loop a pull out of the shape's right dot
 * makes, by the call the pull makes: out of the right side, the far end automatic, selected, one undo step.
 * Whether the shape takes a loop is asked first, of `takesLoop`.
 */
export function connectToItself(shapeId: ID): ID | null {
  return connectShapes(shapeId, shapeId, LOOP_SIDE, true)
}

/**
 * A new shape that looks like `source`. These are the rules of the "add a connected shape" commands
 * (commands/connectedShape.ts), so a shape pulled out of a dot and one added with Mod+arrow are the same thing:
 * it takes over how the source looks, not what it says or does, and a picture is followed by a plain box.
 *
 * A shape made of artwork looks the way it does because of its artwork, so the new one is made of the same:
 * the same built-in artwork (with its concept, a later change of shape theme re-skins both alike) or the
 * source's own.
 */
function shapeLike(source: NodeItem, at: Vec2, layerId: ID = source.layerId): NodeItem {
  if (source.kind === 'image') return joinsLook(createNode({ layerId, x: at.x, z: at.z, drawing: getDoc().settings }), getDoc().settings)
  const concept = conceptById(source.concept)
  const node = createNode({
    kind: source.kind,
    layerId,
    x: at.x,
    z: at.z,
    lift: source.lift,
    rotation: source.rotation,
    size: { ...source.size },
    style: knownNodeStyle(source.style),
    label: concept?.label ?? KINDS[source.kind].label,
  })
  if (concept) node.concept = concept.id
  // Set by hand rather than through the factory: it would drop the name of artwork it cannot find, and the
  // new shape must stay the twin of its source even while that artwork is missing.
  if (source.art) node.art = source.art
  if (source.artSvg) node.artSvg = source.artSvg
  return node
}

/** The connector already attached to the source whose look a new one continues: one arriving, else one leaving. */
function connectorToContinue(doc: ArchDocument, sourceId: ID): EdgeItem | undefined {
  const edges = Object.values(doc.edges)
  return edges.find((e) => e.target.nodeId === sourceId) ?? edges.find((e) => e.source.nodeId === sourceId)
}

/**
 * Where a shape like `source` goes when it is added beside it on the given side: one gap out, level with the
 * source, stepping aside when that spot is taken. The very spot Mod+arrow would choose. The source and the answer
 * are where the stage draws them.
 */
export function spotBeside(source: NodeItem, side: DotSide, grid: number): Vec2 {
  const doc = apartOnStage(getDoc())
  const template = shapeLike(source, source.position)
  return connectedPosition({
    doc,
    source,
    size: template.size,
    rotation: template.rotation,
    layerId: source.layerId,
    direction: sideAnchor(source, side).normal,
    grid,
  })
}

/**
 * Where a shape that is dropped out of a dot of `source` stands: at the drop, on the grid it is handed. A drop so
 * close that the new shape would sit on its source goes to the tidy spot beside it on that side instead.
 */
export function dropPlace(source: NodeItem, side: DotSide, drop: Vec2, grid: number): Vec2 {
  const at = snapPoint(drop, grid)
  return overlapsSource(source, at) ? spotBeside(source, side, grid) : at
}

/**
 * The shape that a loop pulled out of a dot of `source` adds where it is dropped: one like the source, on its
 * layer, at `dropPlace` on the document's grid whatever key is held: in that drag the key means a loop. The drag
 * shows the outline of this very answer, so the shape comes to stand where its outline stood.
 */
export function copyADropAdds(source: NodeItem, side: DotSide, drop: Vec2): NodeItem {
  return shapeLike(source, dropPlace(source, side, drop, documentGrid()))
}

/**
 * Adds a shape like `source` at a point of the page, joined to it from the given side (`addConnected`): on the
 * layer of the source, or on `layerId`, where the connector was let go in the part of another layer.
 * @returns the new shape's id, or null when nothing was added
 */
export function addConnectedCopy(sourceId: ID, side: DotSide, at: Vec2, layerId?: ID): ID | null {
  return addConnected(sourceId, side, (source) => shapeLike(source, at, layerId))
}

/** The layer that a connector pulled out of a shape and let go at that place of the page leads to: the shape's own, but where the flat view lays the layers apart the one whose part the place lies in. */
export function layerLetGoOn(sourceId: ID, at: Vec2): ID | undefined {
  const doc = getDoc()
  return drawnApart(doc) ? layerOfPlace(at) : doc.nodes[sourceId]?.layerId
}

/**
 * Adds the shape that was picked in a list where a connector was let go, joined to it as a copy would
 * be (`addConnected`). It is what was picked, drawn as the diagram's shape theme draws it, never a copy.
 * @returns the new shape's id, or null when nothing was added
 */
export function addConnectedPick(sourceId: ID, side: DotSide, at: Vec2, spec: PlacingSpec): ID | null {
  return addConnected(sourceId, side, (source) =>
    joinsLook(createNode({ ...inputFor(spec), layerId: layerLetGoOn(sourceId, at) ?? source.layerId, x: at.x, z: at.z, theme: shapeThemeOf(getDoc()), drawing: getDoc().settings }), getDoc().settings),
  )
}

/**
 * Adds the shape that a loop pulled out of a dot of `source` adds where it was dropped (`copyADropAdds`), with a
 * loop from the source to it and no connector. It comes in with the phase a person has in hand and is taken in
 * hand as a connected copy is; the loop is not picked, which would let the selection go. One undo step for both.
 *
 * Where a hand may lay no loop to the shape as it would stand (`homeLoopByHand`, asked of the diagram with the
 * shape in it, among the shapes that are shown), nothing is made and one sentence says why.
 * @returns the new shape's id, or null when nothing was added
 */
export function addCopyWithLoop(sourceId: ID, side: DotSide, drop: Vec2): ID | null {
  const doc = apartOnStage(getDoc())
  const source = doc.nodes[sourceId]
  if (!source || refuse(source.layerId)) return null
  const node = copyADropAdds(source, side, drop)
  const phase = phaseForNew()
  if (phase) node.phase = phase
  const ui = useUI.getState()
  const shown = new Set(shapesShownIn(doc, ui.shownNodeIds)).add(node.id)
  const { why } = homeLoopByHand({ ...doc, nodes: { ...doc.nodes, [node.id]: node } }, sourceId, node.id, shown)
  if (why !== null) toast(homeLoopRefusalSays(why, source.label, ''))
  if (why !== null || useDoc.getState().addHomeLoopWithEnd(node, sourceId) === null) return null
  takeInHand(node.id, source)
  if (ui.tool !== 'select') ui.setTool('select')
  return node.id
}

/**
 * A shape that was just added out of a dot of `source` is taken in hand: selected, its layer the active one,
 * brought into view and open for typing its name.
 */
function takeInHand(nodeId: ID, source: NodeItem): void {
  const ui = useUI.getState()
  ui.select({ nodeIds: [nodeId] })
  ui.setActiveLayer(getDoc().nodes[nodeId].layerId)
  // A shape added beside one near the edge of the stage can land out of sight or under a panel: bring it in
  // before the text field opens on it, as the keyboard's "add a connected shape" does: by the commands' one door.
  revealNodes([nodeId], source.id)
  ui.setEditing({ type: 'node', id: nodeId })
}

/**
 * Adds a new shape beside `source` (`shapeFor` makes it: a copy, or what was picked; both stand where the stage
 * draws them), connects the source to it from the given side and takes it in hand (`takeInHand`). One undo step. Both
 * come in with the phase a person has in hand, as a shape and a connector drawn by themselves do.
 *
 * In the Basic interface its connector continues the whole look of one already at the source. In the AI factory
 * interface it continues that connector's colour, opacity and routing, and takes its dash, its width, its
 * arrowheads and its data flow from what it is in a run, like every connector made there
 * (docs/design/ai-factory-spec.md 3.2): a copy of an agent is handed work, whatever dashed "uses" line the agent
 * already had, and a copy of a computer is used, with no data flowing to it. The connector is made with the
 * colour and the opacity it continues and nothing else of that look, and the model's `connectDefaults` keeps what
 * a connector was given: this function asks it itself, of the diagram as it will be with the new shape and the
 * connector in it (`lookWhenDrawn` answers for a connector between two shapes that are there, and says why what
 * the connector is stays unsaid here too). Where the new connector changes what another is (a reviewer that was
 * asked now hands its work on to its copy), that one follows in the same edit (`othersThatFollow`). The
 * keyboard's "add a connected shape" does the same (commands/connectedShape.ts).
 */
function addConnected(sourceId: ID, side: DotSide, shapeFor: (source: NodeItem) => NodeItem): ID | null {
  const doc = getDoc()
  const source = apartOnStage(doc).nodes[sourceId]
  if (!source) return null
  const node = shapeFor(source)
  if (refuse(node.layerId)) return null
  const phase = phaseForNew()
  if (phase) node.phase = phase
  const like = connectorToContinue(doc, sourceId)
  const inFactory = useUI.getState().appMode === 'factory'
  const continued = like && inFactory ? { color: like.style.color, opacity: like.style.opacity } : like?.style
  const edge = createEdge({
    source: sourceId,
    target: node.id,
    sourceSide: side,
    targetSide: 'auto',
    routing: like?.routing,
    style: continued ? { ...continued } : undefined,
    phase,
  })
  let follow: Follows = []
  if (inFactory) {
    const after = { ...doc, nodes: { ...doc.nodes, [node.id]: node }, edges: { ...doc.edges, [edge.id]: edge } }
    Object.assign(edge, connectDefaults(after, edge))
    follow = othersThatFollow(doc, after)
  }
  edge.style = connectorJoins(edge, doc.settings).style
  useDoc.getState().apply((draft) => {
    draft.nodes[node.id] = node
    draft.edges[edge.id] = edge
    for (const [other, look] of follow) Object.assign(draft.edges[other], look)
  }, { placesOfStage: true })
  if (!stands(node.id)) return null
  takeInHand(node.id, source)
  return node.id
}
