import { useThree } from '@react-three/fiber'
import { useEffect, useMemo, useState } from 'react'
import { useRun } from '../factory'
import type { RoutedEdge } from '../geometry/routeTypes'
import { dragOfShapes, sameBut } from '../geometry/routing'
import type { MovedRoute } from '../geometry/routing'
import { backgroundOf } from '../model/backgroundOf'
import { halfShownEdges } from '../model/halfShown'
import type { EdgeEnd, HalfShownEdge } from '../model/halfShown'
import { layerElevation, visibleEdges } from '../model/layers'
import { isBand, readSankeys } from '../model/sankey'
import type { EdgeItem, ID, Vec2 } from '../model/types'
import { useDoc } from '../store/docStore'
import { withShapesOnStage } from '../store/shapeOnStage'
import { useUI } from '../store/uiStore'
import { EdgeMesh } from './edges/EdgeMesh'
import type { HalfView } from './edges/layout'
import { useLayersAway } from './edges/layersAway'
import { leavingLines } from './edges/leavesInside'
import { useDepartingEdges } from './edges/live'
import { edgeLayers, edgeReachable } from './edges/rules'
import { useDrawnRoutes } from './handles/carried'
import { drawnRim } from './inside/rimSource'
import { useRim } from './inside/rimState'
import { StoodInContext } from './nodes/nameLoad'

/**
 * Every visible connector: a routed line with its arrowheads and label (see scene/edges).
 *
 * A connector between a shape that is seen and one on a layer that is not shown is drawn too, from the shape that
 * is seen: it leaves it as the connector it is, is fainter the further it runs and goes out in the air toward the
 * layer that is not shown (src/model/halfShown.ts, src/geometry/shownStretch.ts). A layer is not shown when its
 * eye is closed, when "Show this layer and those beneath" has taken it away or when it is hidden here. Such a
 * connector goes by the layer of the shape that is seen in everything its two layers decide. It takes the pointer
 * only where no whole connector is within reach, and a click on it shows the shape at its other end
 * (edges/halfShownPointer.ts); it answers nothing while a picture is made or someone presents.
 *
 * With the diagram inside a shape open, in AI factory, a connector of the diagram ABOVE that comes through that
 * shape and has a shape inside is drawn too, from that shape toward its rim arrow, by the very same rule: a
 * stand-in that is never in the document, with a route of its own (edges/leavesInside.ts). It comes after every
 * connector of the diagram, goes by its shape's layer, and has no target here: its press is the rim's
 * (inside/RimArrows.tsx). It is drawn while someone presents and not while a picture is made: a picture of an
 * inside is the picture it was.
 *
 * Routes come from the shared router, which hands back the very same route object for a connector that did
 * not change. Each connector is a memoised component, so dragging a shape re-renders only the connectors
 * attached to it. Layer focus, the dive and the reveal are each connector's own business (it watches its
 * two layers), so changing the focus re-renders only the connectors it touches, and a layer fading or
 * appearing as the camera moves re-renders none: the parts read that every frame.
 *
 * Connectors come and go with a short animation (docs/ARCHITECTURE.md §4.15): one that arrives draws itself
 * (its own business too), and one that was just removed is drawn here a moment longer, from the document it
 * was last part of, while it fades. "Show only" (§4.17) is each connector's own business as well.
 *
 * In a run of the AI factory interface connectors step back while something else is lit and glow where work
 * has just travelled (docs/design/ai-factory-core.md 5.2), and a lens may draw a connector in the colour of
 * its group (docs/design/ai-factory-spec.md 6.2): each connector's own business too, read every frame from
 * the stage contract and from nowhere else. Three things are said from here: that a run is being captured, so
 * that a connector has the halo of its glow ready before the first frame of a recording; that the stage is
 * bare (a capture, or presenting), so that the pointer on a connector of which one end is shown is not marked
 * (what is drawn as selected, and as under the pointer, each whole connector asks of store/canvasToolsHidden.ts);
 * and which interface is open, because in AI factory a thin line stays thinner than a heavier one however far
 * the view is zoomed out (edges/look.ts).
 *
 * A band of a Sankey is a connector that is not drawn here, whole, with one end shown or leaving: it is drawn
 * as a band with the other bands of its Sankey (sankey/SankeyView.tsx).
 */
/**
 * What a connector with one end shown is handed (edges/layout.ts), for each sheet such connectors are seen on and
 * for each end. The same objects while the view, the spread and those levels are what they are, so that a
 * connector that is handed the same one again is not rendered again.
 */
function useHalves(levels: readonly number[], flat: boolean, spread: number): ReadonlyMap<number, Record<EdgeEnd, HalfView>> {
  const levelKey = [...new Set(levels)].sort((a, b) => a - b).join(',')
  return useMemo(
    () =>
      new Map(
        (levelKey === '' ? [] : levelKey.split(',').map(Number)).map((sheet) => [
          sheet,
          { source: { shown: 'source', flat, spread, sheet }, target: { shown: 'target', flat, spread, sheet } },
        ]),
      ),
    [levelKey, flat, spread],
  )
}

/** What a connector was last handed, and how far it stands from there: moved as one with its two shapes since its line was made. */
interface Handed {
  edge: EdgeItem
  route: RoutedEdge
  by: Vec2
  /** `by` as it is now, for the connector to read at every frame: the same function for as long as the connector is drawn. */
  movedBy: () => Vec2
}

const NOT_MOVED: Vec2 = { x: 0, z: 0 }

/**
 * What a connector is handed now. In a held drag of shapes a connector whose route the router moved with its
 * two shapes (`moved`) keeps the connector and the route its line was made from: nothing of it is rendered or
 * made anew, and its group stands moved by as far as the router says. So it stays after a drag of many shapes
 * until the part that works its route out. Any other is handed its connector and its route as they are, where
 * its line was made.
 */
function handedNow(known: Map<ID, Handed>, edge: EdgeItem, route: RoutedEdge, moved: MovedRoute | undefined): Handed {
  const was = known.get(edge.id)
  if (was && moved && moved.route === route && moved.from === was.route && sameBut(was.edge, edge, 'waypoints')) {
    was.by = moved.by
    return was
  }
  const now: Handed = was ?? { edge, route, by: NOT_MOVED, movedBy: () => now.by }
  Object.assign(now, { edge, route, by: NOT_MOVED })
  known.set(edge.id, now)
  return now
}

export function EdgesView() {
  const doc = useDoc((s) => s.doc)
  const flat = useUI((s) => s.viewMode === '2d')
  const exporting = useUI((s) => s.exporting)

  // What a run and a lens ask of the connectors is read as they are drawn, not through React, and Basic asks
  // nothing: going from one interface to the other, to another lens, or to other groups of the lens lit alone
  // changes no scene property that would ask for a frame by itself.
  const appMode = useUI((s) => s.appMode)
  const lens = useUI((s) => s.lens[s.factoryView])
  const lensGroups = useRun((s) => s.lensGroups)
  const invalidate = useThree((state) => state.invalidate)
  useEffect(() => invalidate(), [appMode, lens, lensGroups, invalidate])
  const factory = appMode === 'factory'
  const activeLayerId = useUI((s) => s.activeLayerId)
  // While presenting the stage is for an audience, as a capture is: the marks of the editor are not drawn.
  const plain = useUI((s) => s.presenting) || exporting
  // A recording steps the scene frame by frame and waits for nothing: what a glow needs is made beforehand.
  const capturingRun = useRun((s) => s.run !== null) && exporting && factory

  // Heights of the sheets a connector could be lying on. Kept identical across renders while the numbers
  // are, so it never causes a connector to re-render by itself.
  const sheetKey = doc.layers
    .filter((layer) => layer.visible)
    .map((layer) => layerElevation(doc, layer.id))
    .join(',')
  const sheets = useMemo(() => (sheetKey === '' ? [] : sheetKey.split(',').map(Number)), [sheetKey])

  // As they are drawn now: the document's, and for a connector whose end is carried over nothing, to the pointer.
  const routes = useDrawnRoutes(doc)
  // The connectors that a held drag of shapes moved with their two shapes: the router says which, from where and by how far.
  const moved = dragOfShapes.moved(withShapesOnStage(doc))
  const [handed] = useState(() => new Map<ID, Handed>())
  for (const id of handed.keys()) if (!doc.edges[id]) handed.delete(id)
  const departing = useDepartingEdges(doc).filter((gone) => !isBand(gone.doc, gone.edge))

  // The connectors of which one end is seen: those into a layer whose eye is closed come after the whole ones,
  // those into a layer that a way of looking has taken away are among them already.
  const away = useLayersAway(doc)
  const sankeys = readSankeys(doc)
  const lines = <T extends { edge: EdgeItem }>(found: readonly T[]): T[] => found.filter((one) => !sankeys.isBand(one.edge))
  const halfShown = new Map(lines(halfShownEdges(doc, (layer) => layer.visible && !away.has(layer.id))).map((half) => [half.edge.id, half]))
  const whole = visibleEdges(doc).filter((edge) => !sankeys.isBand(edge))
  const wholeIds = new Set(whole.map((edge) => edge.id))
  const drawn = [...whole, ...[...halfShown.values()].map((half) => half.edge).filter((edge) => !wholeIds.has(edge.id))]

  /** The level of the sheet a connector with one end shown is seen on. */
  const seenLevel = (half: HalfShownEdge) => layerElevation(doc, doc.nodes[half.edge[half.shown].nodeId].layerId)
  // The connectors of the diagram above that leave the open one, each from its shape toward its rim arrow.
  const carried = useRim((s) => s.drag)
  // The arrow under the pointer or in the hand is drawn at full strength: it is what a press takes.
  const taken = useRim((s) => s.drag?.key ?? s.hovered)
  // In the 3D view an arrow nobody placed keeps to the sides of its shape that face the camera.
  const facing = useRim((s) => s.facing)
  const leaving = exporting ? [] : leavingLines(doc, drawnRim(doc, factory, activeLayerId), carried, facing)
  const leavingLevel = (layerId: ID) => layerElevation(doc, layerId)
  const halves = useHalves([...[...halfShown.values()].map(seenLevel), ...leaving.map((line) => leavingLevel(line.layerId))], flat, doc.settings.layerSpacing)

  return (
    <group name="edges">
      {!exporting &&
        departing.map(({ edge, route, layers, doc: last }, index) => (
          // Not the key it had while it was part of the diagram: undoing its removal mounts it afresh.
          <StoodInContext.Provider key={`gone:${edge.id}`} value={last}>
            <EdgeMesh
              edge={edge}
              route={route}
              background={backgroundOf(last)}
              sheets={sheets}
              sourceLayerId={layers.source}
              targetLayerId={layers.target}
              flat={flat}
              interactive={false}
              plain={false}
              factory={factory}
              order={drawn.length + leaving.length + index}
              departing
            />
          </StoodInContext.Provider>
        ))}
      {drawn.map((edge, index) => {
        const route = routes.get(edge.id)
        const layers = edgeLayers(doc, edge)
        if (!route || !layers) return null
        // With one end shown it is as faint, and as far stepped back, as the layer a person sees.
        const seen = halfShown.get(edge.id)
        const seenLayer = seen && layers[seen.shown]
        const now = handedNow(handed, edge, route, moved.get(edge.id))
        return (
          <EdgeMesh
            key={edge.id}
            edge={now.edge}
            route={now.route}
            movedBy={now.movedBy}
            background={backgroundOf(doc)}
            sheets={sheets}
            sourceLayerId={seenLayer ?? layers.source}
            targetLayerId={seenLayer ?? layers.target}
            flat={flat}
            interactive={seen ? !plain : !exporting && edgeReachable(doc, edge)}
            plain={plain}
            factory={factory}
            order={index}
            haloReady={capturingRun}
            half={seen && halves.get(seenLevel(seen))?.[seen.shown]}
          />
        )
      })}
      {leaving.map((line, index) => (
        <EdgeMesh
          key={line.edge.id}
          edge={line.edge}
          route={line.route}
          background={backgroundOf(doc)}
          sheets={sheets}
          sourceLayerId={line.layerId}
          targetLayerId={line.layerId}
          flat={flat}
          interactive={false}
          plain={plain}
          factory={factory}
          order={drawn.length + index}
          half={halves.get(leavingLevel(line.layerId))?.[line.shown]}
          ghost={line.key !== taken}
        />
      ))}
    </group>
  )
}
