import type { ArchDocument, ID } from '../../model/types'
import { isLayerOutOfFocus } from '../../store/selectors'
import { layerPresence, presenceOpacity } from '../layerDive'
import { counterFade, FAINTEST, packetFade } from './flowFade'
import type { ConnectorFade, FlowFade } from './flowFade'

/**
 * How the flow is drawn on the layers as they are right now: which are in focus (`useUI.focusLayerIds`) and
 * how far each has faded under a diving camera (`scene/layerDive.ts`). Presences ease from frame to frame, so
 * all of this is read afresh on every frame that is drawn.
 *
 * The work of a run in the AI factory interface fades with its layer exactly as packets do, and what its
 * shapes show as counters do: `scene/factory/` reads `layerPacketFade`, `layerFlowFade`, `createConnectorFades`,
 * `createLayerWatch` and `watchLayers` from here (see sharedExports.test.ts).
 */

/** How to draw the counter of a shape on a layer right now. Writes into `out`. */
export function layerFlowFade(layerId: ID, out: FlowFade): void {
  counterFade(isLayerOutOfFocus(layerId), presenceOpacity(layerId), out)
}

/** How to draw a packet that is on a layer right now. Writes into `out`. */
export function layerPacketFade(layerId: ID, out: FlowFade): void {
  packetFade(isLayerOutOfFocus(layerId), layerPresence(layerId), presenceOpacity(layerId), out)
}

/**
 * How to draw the packets of a connector right now: as the layer of its source shape says where it starts and
 * as the layer of its target shape says where it ends. So a packet coming down from a ghosted layer to the one
 * the camera dived to grows solid on the way, and one leaving for a layer that is out of focus fades out as it
 * goes. Writes into `out`: nothing to draw for a connector the document does not have.
 */
export function connectorFlowFade(doc: ArchDocument, edgeId: ID, out: ConnectorFade): void {
  const edge = doc.edges[edgeId]
  const from = edge ? doc.nodes[edge.source.nodeId]?.layerId : undefined
  const to = edge ? doc.nodes[edge.target.nodeId]?.layerId : undefined
  if (from === undefined || to === undefined) {
    out.from.strength = out.from.scale = out.to.strength = out.to.scale = 0
    return
  }
  layerPacketFade(from, out.from)
  if (from === to) {
    out.to.strength = out.from.strength
    out.to.scale = out.from.scale
  } else {
    layerPacketFade(to, out.to)
  }
}

/** Scratch for the look of one layer. */
const onLayer: FlowFade = { strength: 1, scale: 1 }

/**
 * How many of the packets dwelling in shapes are out of view right now: in a shape on a layer where no packet
 * is drawn, because it is out of focus or not revealed yet. `dwelling` says how many each shape holds
 * (`FlowEngine.dwelling`). A packet in a shape has no sphere wherever it is, so nothing is drawn differently
 * for this; it is for the flow bar, whose "on layers out of view" must count a packet for as long as it is on
 * such a layer, in a shape as much as on a connector, and not drop it at every stop on its way.
 */
export function unseenDwelling(doc: ArchDocument, dwelling: ReadonlyMap<ID, number>): number {
  let unseen = 0
  for (const [nodeId, count] of dwelling) {
    const layerId = doc.nodes[nodeId]?.layerId
    if (layerId === undefined) continue
    layerPacketFade(layerId, onLayer)
    if (onLayer.strength <= FAINTEST || onLayer.scale === 0) unseen += count
  }
  return unseen
}

/** The fades of the connectors in one frame, worked out once per connector however many packets ride it. */
export interface ConnectorFades {
  /** Starts a frame: the answers of the last one are forgotten, and connectors are looked up in `doc`. */
  begin: (doc: ArchDocument) => void
  /** Writes the fade of a connector into `out`. */
  read: (edgeId: ID, out: ConnectorFade) => void
}

export function createConnectorFades(): ConnectorFades {
  // A flat list of numbers per connector rather than objects: nothing is allocated from frame to frame.
  const known = new Map<ID, number>()
  const values: number[] = []
  let current: ArchDocument | null = null
  return {
    begin(doc) {
      current = doc
      known.clear()
      values.length = 0
    },
    read(edgeId, out) {
      let at = known.get(edgeId)
      if (at === undefined) {
        if (current) connectorFlowFade(current, edgeId, out)
        else out.from.strength = out.from.scale = out.to.strength = out.to.scale = 1
        at = values.length
        known.set(edgeId, at)
        values.push(out.from.strength, out.from.scale, out.to.strength, out.to.scale)
        return
      }
      out.from.strength = values[at]
      out.from.scale = values[at + 1]
      out.to.strength = values[at + 2]
      out.to.scale = values[at + 3]
    },
  }
}

/** What the layers looked like when the flow was last drawn (see `watchLayers`). */
export interface LayerWatch {
  /** One number per layer, bottom to top: its presence, plus 2 when it is out of focus. */
  states: number[]
  /** Every layer is in focus and solid: the whole flow is drawn in full. */
  plain: boolean
}

export function createLayerWatch(): LayerWatch {
  return { states: [], plain: true }
}

/**
 * Notes in `watch` what the look of the flow depends on right now, layer by layer, and returns true when
 * that is not what `watch` held before: the flow has to be drawn again.
 */
export function watchLayers(doc: ArchDocument, watch: LayerWatch): boolean {
  const { layers } = doc
  const { states } = watch
  let changed = states.length !== layers.length
  states.length = layers.length
  let plain = true
  for (let i = 0; i < layers.length; i++) {
    const id = layers[i].id
    const state = layerPresence(id) + (isLayerOutOfFocus(id) ? 2 : 0)
    if (states[i] !== state) {
      states[i] = state
      changed = true
    }
    if (state !== 1) plain = false
  }
  watch.plain = plain
  return changed
}
