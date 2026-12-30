import { ROUTE_METRICS } from '../geometry/routing'
import { connectorJoins, joinsLook } from '../look/joins'
import { conceptById, createEdge, createNode, DEFAULT_EDGE_STYLE, KINDS } from '../model/defaults'
import { connectDefaults, relookDefaults } from '../model/factory'
import type { Rect2 } from '../model/geometry'
import { layerById, layerIndex } from '../model/layers'
import { shapeThemeOf } from '../model/themes'
import type { AnchorSide, ArchDocument, EdgeItem, ID, NodeItem, Vec2 } from '../model/types'
import { knownEdgeStyle, knownNodeStyle } from '../model/validate'
import { captionBlock, nameBox, nameOnStage } from '../scene/nodes/labelLayout'
import { namesModel } from '../solid/body'
import { drawnApart } from '../store/apartOnStage'
import { useDoc } from '../store/docStore'
import { stands } from '../store/stands'
import { useUI } from '../store/uiStore'
import type { PlacingSpec } from '../store/uiStore'
import { NAME_ROOM_ALONE, shortName } from '../ui/phases/words'
import { CONNECT_GAP, connectedPosition } from './connected'
import { currentDoc, goToLayer, keepShown, keyHint, onlySelectedNode, phaseForNew, revealNodes, toast, transact } from './context'
import { addedAsBar, bandBetween, becomeBand, sayBandsDrawn } from './sankeyConnect'
import type { NewBand } from './sankeyConnect'
import { currentAxes, directionVector, sideFacing } from './screenAxes'
import type { ScreenDirection } from './screenAxes'

/**
 * "Add a connected shape": with one shape selected, Mod+arrow adds another like it next door, joins the two
 * with a connector and starts editing the new label. Repeating it builds a flow as fast as it can be typed.
 * Alt+Mod+↑ / ↓ do the same on the layer above / below, creating that layer when the stack ends there.
 *
 * In the AI factory interface a shape that was picked from the list or the rail and dropped with Enter joins the
 * selected one the same way (`addPickedShape`; ./place.ts says when): it is what was picked, never a copy.
 */

export type ConnectedWhere = ScreenDirection | 'above' | 'below'

/** What the new shape copies from its source: everything about how it looks, nothing about what it says or does. */
function shapeLike(source: NodeItem, layerId: ID, at: Vec2): NodeItem {
  // A copy of a picture is rarely what follows a picture; a plain box is.
  if (source.kind === 'image') return joinsLook(createNode({ layerId, x: at.x, z: at.z, drawing: currentDoc().settings }), currentDoc().settings)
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
  // A shape made of artwork is followed by one made of the same artwork: the same concept as its theme draws
  // it, the same picture of the shape's own, the same parts or the same 3D model.
  if (source.art) node.art = source.art
  if (source.artSvg) node.artSvg = source.artSvg
  if (source.parts) node.parts = source.parts
  if (source.partsLook) node.partsLook = source.partsLook
  if (namesModel(source)) node.file = source.file
  return node
}

/**
 * What was picked from the list or the rail, as a drop makes it on a layer: a concept is drawn the way the
 * diagram's own shape theme draws it, so what is a picture in one theme is a sticky note in another. The one
 * maker of an armed shape: whatever is asked of it before it is dropped (./place.ts) is asked of this shape.
 */
export function shapeAsPicked(spec: PlacingSpec, layerId: ID): NodeItem {
  // A shape of one's own is made as it is, with its name, its body and its size, as a press on the drawing makes it.
  const { settings } = currentDoc()
  if (spec.own) return joinsLook(createNode({ ...spec.own, layerId, theme: shapeThemeOf(currentDoc()), drawing: settings }), settings)
  return joinsLook(createNode({ kind: spec.kind, concept: spec.concept, layerId, theme: shapeThemeOf(currentDoc()), drawing: settings }), settings)
}

/**
 * The connector already attached to the source whose look the new one continues: the one arriving, else one
 * leaving. In Basic all of its look; in AI factory its colour, its opacity and its routing (`lookLikeTheirRoles`).
 */
function connectorToContinue(doc: ArchDocument, sourceId: ID): EdgeItem | undefined {
  const edges = Object.values(doc.edges)
  return edges.find((e) => e.target.nodeId === sourceId) ?? edges.find((e) => e.source.nodeId === sourceId)
}

/**
 * In the AI factory interface a connector made by a command is made as what it is in a run, like one drawn with
 * the Connect tool (docs/design/ai-factory-spec.md, 3.2, "When a connector is made in AI factory"): it gets
 * `connectDefaults` once, in the same edit. That is the look of its role (a hand-off solid with an arrow, a call
 * thinner, "uses" dashed with a dot at its end, a relation dotted with no arrowhead) and, for a use or a
 * relation, its data flow turned off, so that in Basic no packet travels to a computer or along a dotted line
 * (a relation between two shapes that both stay out of a run keeps its data flow).
 * The colour and the opacity stay as they were made, so a connector that continues another keeps those two (and
 * its routing); the dash, the width and the arrowheads are its role's alone.
 *
 * What each connector is follows from its two shapes by the rules for a connector nobody has said anything about,
 * asked of the diagram as it will be with everything that is being added in it: a shape that hands work on is
 * not the end of a call. No role is stored: what the connector is stays unsaid, and from here on its look is the
 * person's. In Basic nothing is changed: a new connector is as it always was.
 *
 * @param after the document as it will be, without the new connectors
 * @param edges the new connectors, not yet in the document: their styles and their data flow are set here
 */
function lookLikeTheirRoles(after: ArchDocument, edges: readonly EdgeItem[]): void {
  if (useUI.getState().appMode !== 'factory' || edges.length === 0) return
  // Of the look a connector continues only the colour and the opacity are kept: the rest is asked for.
  for (const edge of edges) {
    const { color, opacity } = edge.style
    edge.style = { ...DEFAULT_EDGE_STYLE, color, opacity }
  }
  const all = { ...after.edges }
  for (const edge of edges) all[edge.id] = edge
  const content = { ...after, edges: all }
  // Every answer is worked out before any is given: the rules read the diagram, and a data flow that is turned
  // off on one new connector must not change what the next one is read as.
  const defaults = edges.map((edge) => connectDefaults(content, edge))
  edges.forEach((edge, index) => {
    const { style, flow } = defaults[index]
    edge.style = style
    if (flow) edge.flow = flow
  })
}

/**
 * One more connector can change what the connectors beside it are in a run: a call into a shape that now hands
 * work on is a hand-off, and so is the call into the shape that made that call, however far back along the line
 * (the lead's addenda 29 o and 36). Those that still have exactly the look and the data flow they were made with
 * take those of what they are now, in the same edit; one a person styled keeps its style. Which they are, and
 * with what, is the model's to say (`relookDefaults`, beside `connectDefaults`): this lays its answer over the
 * edit. In Basic nothing follows: a connector's look is never read from a run there.
 *
 * @param before the diagram before the edit
 * @param after the diagram as it will be, the new connectors in it
 * @returns the look and the data flow to lay over connectors that were there before, by id
 */
function looksThatFollow(before: ArchDocument, after: ArchDocument): Record<ID, Pick<EdgeItem, 'style' | 'flow'>> {
  return useUI.getState().appMode === 'factory' ? relookDefaults(before, after) : {}
}

/** Lays those looks over the connectors of a document that is being edited. */
function layOver(draft: ArchDocument, looks: Record<ID, Pick<EdgeItem, 'style' | 'flow'>>): void {
  for (const [id, look] of Object.entries(looks)) {
    const edge = draft.edges[id]
    if (!edge) continue
    edge.style = look.style
    if (look.flow) edge.flow = look.flow
  }
}

function opposite(v: Vec2): Vec2 {
  return { x: -v.x || 0, z: -v.z || 0 }
}

/**
 * What a connector needs beyond a name it leaves under: a little air below the name, the straight run before
 * its first bend, and its arrowhead. With less, an end attached to that side has no length left to draw.
 */
const PAST_NAME = ROUTE_METRICS.captionClear + ROUTE_METRICS.stub + 12

/**
 * How far apart, edge to edge, the source and the shape added beside it have to be for the connector between
 * them to be seen. A shape in a picture theme has its name written under it, and that name lies in the gap
 * when the new shape goes on that side: the source's name when the new shape goes below it, the new shape's
 * own when it goes above. A name of four lines used to reach the new shape exactly, and the connector had no
 * length at all.
 */
export function connectedGap(source: NodeItem, added: NodeItem, direction: Vec2, grid = 0): number {
  const room = (node: NodeItem, toward: Vec2): number => {
    const caption = captionBlock(node)
    // The name lies under the south of the stage, however the shape is rotated.
    if (!caption || !(toward.z > 0.5)) return 0
    // The name of a rotated shape is wrapped by the room of the shape as it stands: as deep as it lies there.
    const level = node.rotation === 0 ? null : nameOnStage(node)
    return caption.gap + (level ? level.bottom - level.top : caption.depth) + PAST_NAME
  }
  const needed = Math.max(room(source, direction), room(added, opposite(direction)))
  if (needed <= CONNECT_GAP) return CONNECT_GAP
  // The position is snapped to the nearest grid line, which may be the nearer one: half a step keeps the room.
  return needed + grid / 2
}

/** Where the name written under a shape lies in plan (`nameOnStage`); null where it has none there. */
function nameInPlan(node: NodeItem): Rect2 | null {
  const name = nameOnStage(node)
  return name ? nameBox(name) : null
}

/** True for a layer one can work on: it is shown and not locked. Says nothing aloud (`layerForNewShapes` does). */
export function takesShapes(layerId: ID): boolean {
  const layer = layerById(currentDoc(), layerId)
  return !!layer && layer.visible && !layer.locked
}

/** True when a connected shape can be added: exactly one shape is selected, and it is on a layer one can work on. */
export function canAddConnected(): boolean {
  const source = onlySelectedNode()
  return !!source && takesShapes(source.layerId)
}

/**
 * Finds (or makes) the layer above / below `layerId` and readies it for a new shape.
 * Must run inside `transact`. Returns null, with a toast, when that layer is locked or the drawing takes no
 * layer more.
 */
function neighbourLayerFor(layerId: ID, where: 'above' | 'below'): ID | null {
  const store = useDoc.getState()
  const doc = store.doc
  const index = layerIndex(doc, layerId)
  const neighbour = doc.layers[where === 'above' ? index + 1 : index - 1]
  if (!neighbour) {
    const made = store.addLayer({ relativeTo: layerId, where })
    return stands(made) ? made : null
  }
  if (neighbour.locked) {
    const name = shortName(neighbour.name.trim(), NAME_ROOM_ALONE) || 'That layer'
    toast(`${name} is locked. Unlock it${keyHint('layer.toggleLock')} to add shapes to it.`, 'error')
    return null
  }
  // A shape added to a hidden layer would vanish as it appears: show the layer it is going to.
  if (!neighbour.visible) store.updateLayer(neighbour.id, { visible: true })
  return neighbour.id
}

/**
 * In the flat view of AI factory every layer lies in one plane on the screen: a shape of any layer that is shown
 * is in the way of a new one, and a shape for the layer above or below stands beside its source, where a shape
 * directly over it would hide it. Where that view lays the layers apart (../store/apartOnStage.ts) each lies by
 * itself, as in 3D. Basic places a connected shape as it always did.
 */
function layersLieInOnePlane(): boolean {
  const { appMode, viewMode } = useUI.getState()
  return appMode === 'factory' && viewMode === '2d' && !drawnApart(currentDoc())
}

/** A shape to add beside the selected one, joined to it: where it goes, and what it is. */
export interface JoinedShape {
  /** Which way from the selected shape, as the screen shows it. */
  toward: ScreenDirection
  /** Set for a shape that stands directly over or under the selected one, joined from face to face. */
  stacked?: 'above' | 'below'
  /** True where a shape of any layer that is shown is in its way (`ConnectedPlacement.everyLayer`). */
  everyLayer: boolean
  /** True where it lies on no name and lays its own name on nothing (`ConnectedPlacement.names`). */
  clearOfNames?: boolean
  /** The layer it goes on, asked inside the edit because it may have to be made. Null refuses, with a toast. */
  layerFor: (source: NodeItem) => ID | null
  /** The shape itself on that layer; where it stands is found afterwards. */
  shapeFor: (source: NodeItem, layerId: ID) => NodeItem
  /** True where the connector leads from the new shape INTO the one in hand. */
  leadsIn?: boolean
  /** True where the shape in hand stays in hand and no name is opened. */
  staysInHand?: boolean
  /** Units of air added to the usual gap. */
  air?: number
}

/**
 * Adds a shape beside the selected one, connects the two and, unless `staysInHand`, selects the new shape and starts
 * editing its text. One undo step. Both come in with the phase a person has in hand, as what the pointer draws does.
 * @returns the new shape's id, or null when nothing was added
 */
export function addJoinedShape(joined: JoinedShape): ID | null {
  const source = onlySelectedNode()
  if (!source || !canAddConnected()) return null
  const axes = currentAxes()
  const direction = directionVector(joined.toward, axes)
  // Siblings fan out down the screen, or to the right of a column.
  const across = joined.toward === 'left' || joined.toward === 'right' ? directionVector('down', axes) : axes.right
  const { stacked } = joined

  return transact(() => {
    const layerId = joined.layerFor(source)
    if (!layerId) return null
    const doc = currentDoc()
    const { snapToGrid, gridSize } = doc.settings
    const template = joined.shapeFor(source, layerId)
    const at = connectedPosition({
      doc,
      source,
      size: template.size,
      rotation: template.rotation,
      layerId,
      direction,
      across,
      stacked: !!stacked,
      gap: stacked ? undefined : connectedGap(source, template, direction, snapToGrid ? gridSize : 0) + (joined.air ?? 0),
      grid: snapToGrid ? gridSize : 0,
      everyLayer: joined.everyLayer,
      names: joined.clearOfNames ? { roomOf: nameInPlan, added: template } : undefined,
    })
    const node: NodeItem = { ...template, position: at }
    const phase = phaseForNew()
    if (phase) node.phase = phase
    const sourceSide: AnchorSide = stacked ? (stacked === 'above' ? 'up' : 'down') : sideFacing(direction)
    const targetSide: AnchorSide = stacked ? (stacked === 'above' ? 'down' : 'up') : sideFacing(opposite(direction))
    const like = connectorToContinue(doc, source.id)
    const edge = createEdge({
      ...(joined.leadsIn ? { source: node.id, target: source.id, sourceSide: targetSide, targetSide: sourceSide } : { source: source.id, target: node.id, sourceSide, targetSide }),
      routing: like?.routing,
      style: like ? knownEdgeStyle(like.style) : undefined,
      phase,
    })
    const withShape = { ...doc, nodes: { ...doc.nodes, [node.id]: node } }
    lookLikeTheirRoles(withShape, [edge])
    edge.style = connectorJoins(edge, doc.settings).style
    const follow = looksThatFollow(doc, { ...withShape, edges: { ...doc.edges, [edge.id]: edge } })
    useDoc.getState().apply((draft) => {
      draft.nodes[node.id] = node
      draft.edges[edge.id] = edge
      layOver(draft, follow)
    }, { placesOfFile: true })
    if (!stands(node.id)) return null

    const ui = useUI.getState()
    if (ui.tool !== 'select') ui.setTool('select')
    // While layers are in focus, the layer the shape went to joins them: both ends of the new connector stay lit.
    goToLayer(layerId, 'add')
    // And while only some shapes are shown, the new one joins them rather than vanishing as it arrives.
    keepShown([node.id])
    if (!joined.staysInHand) ui.select({ nodeIds: [node.id] })
    revealNodes([node.id], source.id)
    if (!joined.staysInHand) ui.setEditing({ type: 'node', id: node.id })
    return node.id
  })
}

function isOtherLayer(where: ConnectedWhere): where is 'above' | 'below' {
  return where === 'above' || where === 'below'
}

/**
 * Adds a shape like the selected one in the given direction from it, joined to it: on its layer, or on the layer
 * above or below. On another layer it stands directly over or under its source, joined from face to face; where
 * the layers lie in one plane on the screen (`layersLieInOnePlane`) it stands to the right of its source
 * instead, joined side to side, so that neither hides the other and the connector has a length. In the AI
 * factory interface it stands clear of the names written under shapes too, as a picked shape does (a sibling's
 * name of three lines reaches into the slot under it); Basic places it as it always did. Beside a bar of a
 * Sankey, on the bar's layer, it is a bar with a band into it (`addedAsBar`).
 * @returns the new shape's id, or null when nothing was added
 */
export function addConnectedShape(where: ConnectedWhere): ID | null {
  const everyLayer = layersLieInOnePlane()
  const clearOfNames = useUI.getState().appMode === 'factory'
  const shapeFor = (source: NodeItem, layerId: ID): NodeItem => shapeLike(source, layerId, source.position)
  if (!isOtherLayer(where)) {
    const beside = (): ID | null => addJoinedShape({ toward: where, everyLayer, clearOfNames, layerFor: (source) => source.layerId, shapeFor })
    const source = onlySelectedNode()
    return source ? addedAsBar(source.id, beside) : beside()
  }
  // When the spot over or under the source is taken, or not asked for, room is looked for to its right.
  return addJoinedShape({
    toward: 'right',
    stacked: everyLayer ? undefined : where,
    everyLayer,
    clearOfNames,
    layerFor: (source) => neighbourLayerFor(source.layerId, where),
    shapeFor,
  })
}

/**
 * Adds the shape that was picked from the list or the rail to the right of the selected one on the screen, joined
 * to it, on the layer in hand: beside the selected shape in plan whichever layer that is. It stands clear of the
 * shapes of every layer that is shown, in 3D too, and of their names, so that the same keys make the same drawing
 * in both views and the flat view shows each shape and each name.
 * @returns the new shape's id, or null when nothing was added
 */
export function addPickedShape(spec: PlacingSpec, layerId: ID): ID | null {
  return addJoinedShape({
    toward: 'right',
    everyLayer: true,
    clearOfNames: true,
    layerFor: () => layerId,
    shapeFor: () => shapeAsPicked(spec, layerId),
  })
}

/** What leads where: for each shape a connector leaves, the shapes its connectors lead to. */
type Leads = Map<ID, Set<ID>>

/** Notes that the connector leads from its source to its target. */
function noteLead(leads: Leads, edge: EdgeItem): void {
  const targets = leads.get(edge.source.nodeId)
  if (targets) targets.add(edge.target.nodeId)
  else leads.set(edge.source.nodeId, new Set([edge.target.nodeId]))
}

/** What leads where in the diagram as it stands: its connectors are walked once. */
function leadsOf(content: Pick<ArchDocument, 'edges'>): Leads {
  const leads: Leads = new Map()
  for (const edge of Object.values(content.edges)) noteLead(leads, edge)
  return leads
}

/** The shapes a connector already leads to from the given one. */
export function ledToFrom(content: Pick<ArchDocument, 'edges'>, sourceId: ID): Set<ID> {
  return leadsOf(content).get(sourceId) ?? new Set()
}

/**
 * Joins the given shapes of the open diagram with connectors, in that order (first to second, second to third,
 * …). Pairs that are already joined in that direction are left alone. One undo step. "Connect the selected
 * shapes" joins the selection with it, and "Connect this shape to…" (ui/connectTo) one pair. Each new connector
 * comes in with the phase a person has in hand. Between two bars of one Sankey the connector is a band of what
 * its source has left over, the bands that this order laid before it counted, and one sentence says the bands.
 * @returns how many connectors were added
 */
export function connectInOrder(shapeIds: readonly ID[]): number {
  const doc = currentDoc()
  const ids = shapeIds.filter((id) => doc.nodes[id])
  // Asked once for the whole order and added to as connectors are made: a pair that is named twice is joined once.
  const leads = leadsOf(doc)
  const phase = phaseForNew()
  const edges: EdgeItem[] = []
  const bands: NewBand[] = []
  /** The diagram with the bands of this order so far: a bar has left over what the band before brought it. */
  let withBands = doc
  for (let i = 0; i + 1 < ids.length; i++) {
    const [from, to] = [ids[i], ids[i + 1]]
    if (from === to || leads.get(from)?.has(to)) continue
    const edge = createEdge({ source: from, target: to, phase })
    const band = bandBetween(withBands, from, to)
    if (band) {
      becomeBand(edge, band)
      bands.push(band)
      withBands = { ...withBands, edges: { ...withBands.edges, [edge.id]: edge } }
    }
    edges.push(edge)
    noteLead(leads, edge)
  }
  if (edges.length === 0) return 0
  lookLikeTheirRoles(doc, edges)
  for (const edge of edges) edge.style = connectorJoins(edge, doc.settings).style
  const made = Object.fromEntries(edges.map((edge) => [edge.id, edge]))
  const follow = looksThatFollow(doc, { ...doc, edges: { ...doc.edges, ...made } })
  useDoc.getState().apply((draft) => {
    for (const edge of edges) draft.edges[edge.id] = edge
    layOver(draft, follow)
  })
  sayBandsDrawn(bands)
  return edges.length
}

/** Joins the selected shapes with connectors, in the order they were selected (`connectInOrder`). */
export function connectSelection(): number {
  return connectInOrder(useUI.getState().selection.nodeIds)
}
