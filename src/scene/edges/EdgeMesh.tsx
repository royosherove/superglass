import { useFrame, useThree } from '@react-three/fiber'
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { Group } from 'three'
import type { RoutedEdge } from '../../geometry/routeTypes'
import { HEAD_IN_FLIGHT } from '../../geometry/shownStretch'
import { movesBy } from '../../look/dashesTravel'
import { glowOf } from '../../look/glow'
import { edgeTextColors, resolveEdgeColor, selectionColor } from '../../model/colors'
import { connectorTextSize } from '../../model/textSize'
import type { Color, EdgeItem, ID, Vec2 } from '../../model/types'
import { connectorDrawnHovered, connectorDrawnSelected } from '../../store/canvasToolsHidden'
import { useDoc } from '../../store/docStore'
import { useEdgeShown, useLineFaint, useLineInert } from '../../store/selectors'
import { useUI } from '../../store/uiStore'
import { ConnectorHalo } from '../look/ConnectorHalo'
import { HaloWithinBound } from '../look/WithinBound'
import { edgeThroughSheets } from '../stage/sheets/floorView'
import { EdgeHead } from './EdgeHead'
import { EdgeHit } from './EdgeHit'
import type { HitPlate } from './EdgeHit'
import { EdgeLabel } from './EdgeLabel'
import { EdgeLine } from './EdgeLine'
import type { EdgeLineTie } from './EdgeLine'
import type { EdgeFade } from './fade'
import { glowShown, settleGlow } from './glow'
import { headsByHand, linePasses, linePieces } from './byHand'
import { layoutEdge, overLine } from './layout'
import { LoopSign } from './LoopSign'
import { halfShownHandlers, useHalfShownPointed } from './halfShownPointer'
import type { HalfView } from './layout'
import { departingPresence, useEdgeReveal } from './live'
import { DIMMED_OPACITY, EDGE_LABEL, GHOST_IN_3D, edgeLook, estimateLabel, leastLinePx, ownWidth, strokeWidth, tieInk, twoLines } from './look'
import type { EdgeLayers } from './rules'
import { useRouteDrawn } from './routeToShape'
import { edgeAsItLeft, edgeEmphasis, edgeGlow, edgeSpot, edgeTie, edgeTint, forgetEdgeLeft, noteEdgeLeft, noteLineGlows, runOnStage } from './run'
import type { EdgeAsItLeft } from './run'
import { useCrossingWidth } from '../teams/crossingWidth'
import { edgeColours, spotColours, tintOn } from './tint'
import type { EdgeColours } from './tint'

/** Connectors take turns in this many depth slots, so two that cross at the same height never flicker. */
export const DEPTH_SLOTS = 12
/** Depth-buffer steps between slots: enough to tell two coincident surfaces apart at any distance. */
export const DEPTH_STEP = 2

/**
 * A head in flight (layout.ts): the arrowhead, dot or bar of an end that is not shown, laid on the line where it
 * goes out. It is fainter than the connector (`HEAD_IN_FLIGHT` of src/geometry/shownStretch.ts), and never so
 * small on the screen that a room cannot tell which way it points.
 */
export const HEAD_IN_FLIGHT_PX = 9

export interface EdgeMeshProps {
  edge: EdgeItem
  route: RoutedEdge
  /** The scene's background colour. */
  background: Color
  /** Heights of the visible layer sheets. */
  sheets: readonly number[]
  /** The layers of the connector's two ends: it is as faint, and as deaf to the pointer, as the weaker of them. */
  sourceLayerId: ID
  targetLayerId: ID
  /**
   * How far the connector stands from where its line was made: in a held drag of shapes it moves as one with
   * its two shapes, with everything that was made for it (EdgesView). Read at every frame. Absent: it never does.
   */
  movedBy?: () => Vec2
  /** The 2D view: labels lie flat. */
  flat: boolean
  /** Whether the document lets the connector be pointed at (focus and the dive may still say no). */
  interactive: boolean
  /** The pointer on a connector of which one end is shown is not marked: a capture is in progress, or the stage is being presented. */
  plain: boolean
  /**
   * The AI factory interface: a line thinner than the usual one stays thinner however far the view is zoomed
   * out, selected or not (look.ts).
   */
  factory: boolean
  /** Position among the drawn connectors, which decides who wins where two cross. */
  order: number
  /** The connector was just removed: it is drawn once more, fading, and cannot be pointed at (§4.15). */
  departing?: boolean
  /**
   * A run is being captured: the halo of a glow is there from the first frame, where otherwise it is made when
   * the connector first glows. A recording draws its frames without waiting for anything to be made.
   */
  haloReady?: boolean
  /**
   * Only one end of the connector is seen: the other stands on a layer that is not shown (src/model/halfShown.ts).
   * The connector leaves the shape that is seen and goes out in the air (layout.ts). It is there at once, is
   * never the selection's mark, and has no tie and no halo; under the pointer it wears the pointer's colour, and
   * a click on it shows the shape at its other end (halfShownPointer.ts). Absent: both ends are seen.
   */
  half?: HalfView
  /**
   * It is no connector of the diagram on the stage (a connector of the diagram above, drawn inside the opened
   * shape: leavesInside.ts): line and arrowheads are as faint as a connector that is out of focus, so that it is
   * never taken for one of this diagram; in 3D a little stronger, so that it is found on its sheet (`GHOST_IN_3D`).
   */
  ghost?: boolean
}

/**
 * One connector: line, arrowheads, label and the invisible target that makes it easy to point at.
 * Re-renders only when its own edge, route or state changes.
 *
 * A connector that "show only" has taken off the stage (§4.17) is not there at all: nothing drawn, nothing
 * to point at. One that is drawn once more as it leaves (`departing`) is another matter: what is handed in as
 * leaving is to be drawn, and a connector that a story's step took off the stage leaves precisely because it
 * is no longer shown (docs/design/ai-factory-spec.md 6.6).
 *
 * In a run of the AI factory interface (docs/design/ai-factory-core.md 5.2) a connector steps back, label and
 * arrowheads with it, while something else is lit, and its line glows where work has just travelled: heavier,
 * with a halo in the connector's own colour (glow.ts). The parts read both every frame (run.ts); in Basic and
 * with no run they read "as usual". A connector that has stepped back still takes the pointer, and once it is
 * selected or under the pointer its line and arrowheads, which are the mark that says so, are drawn at full
 * strength in the mark's own colour.
 *
 * A lens may give a connector the colour of its group (docs/design/ai-factory-spec.md 6.2): it is then drawn in
 * it, line, arrowheads, the text of its label and the halo of its glow (tint.ts), deepened toward ink on a light
 * diagram. That is read every frame too, and the parts take the colour as they are painted: a lens renders
 * nothing here.
 *
 * A connector on the way from work that waits to what holds it up carries a tie (ai-factory-toc.md T2.2): a
 * line of its own under its halo and its line, in dashes that are chevrons pointing at what holds the work up,
 * with a bar or a dot at that end. The run says which connector carries one (run.ts, `edgeTie`); it is read every
 * frame like the glow, and neither the glow nor the colour of a lens is changed by it. A tie does not step back
 * with its connector, is not drawn on one that is arriving or leaving, and is never there in Basic.
 *
 * A connector that is taken out of the diagram leaves as it was last drawn: in the colour of its lens, and as
 * far stepped back as it was. The contract knows nothing of a connector that is gone, so the one that was part
 * of the diagram says what it was drawn with as it goes, and the one drawn in its place reads that (run.ts).
 */
export const EdgeMesh = memo(function EdgeMesh(props: EdgeMeshProps) {
  const shown = useEdgeShown(props.edge)
  return shown || props.departing ? <ShownEdge {...props} /> : null
})

const docNow = () => useDoc.getState().doc

function ShownEdge({
  edge,
  route: routed,
  background,
  sheets,
  sourceLayerId,
  targetLayerId,
  flat,
  interactive,
  plain,
  factory,
  order,
  departing = false,
  haloReady = false,
  half,
  ghost = false,
  movedBy,
}: EdgeMeshProps) {
  const id = edge.id
  const route = useRouteDrawn(routed, edge, docNow)
  // Everything of the connector stands in one group, which is put where the connector stands now.
  const whole3d = useRef<Group>(null)
  const place = useCallback(() => {
    const by = movedBy?.()
    const group = whole3d.current
    if (by && group && (group.position.x !== by.x || group.position.z !== by.z)) group.position.set(by.x, 0, by.z)
  }, [movedBy])
  // At once after a render too: a line that was just made anew is never drawn where the line before it stood.
  useLayoutEffect(place)
  // Selected as the canvas draws it now: at work by the person, in a capture only where the film of a recording
  // laid it. In front of a room no connector is the mark of a selection.
  const selected = useUI((s) => !s.presenting && connectorDrawnSelected(s, id))
  // Under the pointer as the canvas draws it now: at work by the person, in a capture only where the film of a
  // recording laid it. In front of a room no connector is the mark of the pointer.
  const hovered = useUI((s) => !s.presenting && connectorDrawnHovered(s, id))
  // With one end shown it is never the interaction module's hovered connector: the pointer on it is said apart.
  const pointed = useHalfShownPointed(id)
  const awayId = half ? edge[half.shown === 'source' ? 'target' : 'source'].nodeId : null
  const halfPointer = useMemo(() => (awayId === null ? undefined : halfShownHandlers(id, awayId)), [id, awayId])
  const editing = useUI((s) => s.editing?.type === 'edge' && s.editing.id === id)
  const layers = useMemo<EdgeLayers>(() => ({ source: sourceLayerId, target: targetLayerId }), [sourceLayerId, targetLayerId])
  const faint = useLineFaint(id, layers)
  const inert = useLineInert(id, layers)

  // What the connector is drawn with, frame by frame while it is part of the diagram. When it is taken out of
  // the document that is what it leaves as: the contract has no colour and no place for a connector that is
  // gone, so the one drawn in its place reads what this one says as it goes (run.ts). One that is only taken
  // off the stage (a story's step, a hidden layer) is still the contract's to answer for.
  const drawn = useRef<EdgeAsItLeft>({ tint: null, emphasis: 1 })
  useLayoutEffect(() => {
    if (departing) return
    // Back in the diagram (a removal undone), or new to it: nothing of an earlier leave is kept.
    forgetEdgeLeft(id)
    // One thing for as long as the connector is drawn: every frame writes into it.
    const last = drawn.current
    return () => {
      if (!useDoc.getState().doc.edges[id]) noteEdgeLeft(id, last)
    }
  }, [id, departing])

  // The parts read the dive from this every frame, and in a run how far the connector has stepped back; being
  // out of focus is the part that only changes here. One that is on its way out fades by itself on top of that,
  // from as far stepped back as it was when it left.
  const fade = useMemo<EdgeFade>(
    () => ({
      layers,
      opacity: faint ? DIMMED_OPACITY : ghost ? (flat ? DIMMED_OPACITY : GHOST_IN_3D) : 1,
      presence: departing ? () => departingPresence(id) : undefined,
      emphasis: departing ? () => edgeAsItLeft(id)?.emphasis ?? edgeEmphasis(id) : () => edgeEmphasis(id),
      faintByStyle: edge.style.opacity < 1,
    }),
    [layers, faint, ghost, flat, departing, id, edge.style.opacity],
  )
  // A connector of which one end is shown is never the selection's mark: what is selected is not read for it.
  const picked = selected && half === undefined
  const underPointer = half === undefined ? hovered : pointed && !plain
  // Selected or under the pointer, the line and its arrowheads are the mark that says so: a mark does not
  // step back with the connector, or nobody could see what they had just picked. The label does.
  const marked = picked || underPointer
  const lineFade = useMemo<EdgeFade>(() => (marked ? { ...fade, emphasis: undefined } : fade), [fade, marked])

  const { width, dash, arrowStart, arrowEnd } = edge.style
  const look = edgeLook(edge, background, { selected: picked, hovered: underPointer })
  // The colour the connector glows in is its own, at full strength: its halo's, and what the line and arrowheads
  // of a faint connector come up to. A mark keeps its colour whatever travels; it grows heavier and has the halo.
  const own = resolveEdgeColor(edge, background)
  // The plate under the text follows the page unless the connector says a colour for it, or that none is drawn.
  const textColours = edgeTextColors(edge, background)
  const ownPlate = textColours.ownPlate ? textColours.plate : undefined
  // What React paints the parts with: the connector as it is with no lens.
  const rest = edgeColours(look, own, null, marked)
  // What is painted over them (tint.ts), read by the parts every frame: the colour of the connector's group in
  // a lens, worked out when the lens gives the connector another colour or the connector is drawn again under
  // the lens (another background too); and where no lens colours it, the colour of a room's light for as long
  // as the connector is lit (`spot`: how far, 0 … 1). Null while neither has a colour for it.
  const over = useRef<{ tint: Color | null; spot: number; under: EdgeColours; colours: EdgeColours } | null>(null)
  const lineTint = useCallback(() => over.current?.colours.line ?? null, [])
  const haloTint = useCallback(() => over.current?.colours.halo ?? null, [])
  const labelTint = useCallback(() => over.current?.colours.label ?? null, [])

  // How strongly the connector glows on the screen, worked out once a frame for all its parts: after the run's
  // clock has moved (priority -2) and before the parts are painted (0). It comes on with the run's word and
  // settles when the run lets go of it; with no run on the stage it is the run's word and nothing else.
  const shownGlow = useRef(0)
  /** What work that travelled the connector has left of its glow, as it settles on the screen. */
  const travelled = useRef(0)
  // The halo of a glow is a line of its own. Most connectors never glow, and none does in Basic, so it is made
  // when the connector first glows and kept for as long as the run is on the stage.
  const [glowed, setGlowed] = useState(false)
  // So is a tie: made when the connector first carries one, and kept for as long as the run is on the stage.
  const [tied, setTied] = useState(false)
  // While it arrives a connector draws itself from its source to its target.
  const reveal = useEdgeReveal(id)
  // Nothing waits along a connector that is still drawing itself, that is gone, or of which one end is not shown.
  const whole = !departing && !(reveal < 1) && half === undefined
  const tieNow = useCallback(() => (whole ? edgeTie(id) : null), [whole, id])
  useFrame(({ invalidate }, delta) => {
    place()
    const asked = edgeGlow(id)
    const onStage = runOnStage()
    const settled = onStage ? settleGlow(travelled.current, asked, delta) : asked
    travelled.current = settled
    // A glow that is still settling when the run has stopped asking for frames asks for its own.
    if (settled > asked) invalidate()
    // Lit in front of a room or by a step of a story, the connector glows for as long as it is lit; one on its
    // way out is lit no more.
    const light = departing ? 0 : edgeSpot(id)
    const lit = glowShown(settled, light)
    shownGlow.current = lit
    if (lit > 0 ? !glowed : glowed && !onStage) setGlowed(lit > 0)
    // Said before any part is painted: while a line glows the ties are nearer than the lines (run.ts `linesGlow`).
    noteLineGlows(drawn.current, lit > 0)
    const carries = tieNow() !== null
    if (carries ? !tied : tied && !onStage) setTied(carries)
    // The colour of the connector's group in the lens, for all its parts: theirs on this very frame. One that
    // has left the diagram keeps the colour it left in.
    const gone = departing ? edgeAsItLeft(id) : null
    const tint = gone ? gone.tint : edgeTint(id)
    if (!departing) {
      drawn.current.tint = tint
      drawn.current.emphasis = edgeEmphasis(id)
    }
    // A lens's colour is a meaning, and it wins: the light of a room colours only a connector that no lens does.
    const spot = tint === null ? light : 0
    const held = over.current
    if (tint === null && spot === 0) over.current = null
    else if (!held || held.tint !== tint || held.spot !== spot || held.under !== rest) {
      const colours = tint === null ? spotColours(rest, selectionColor(background), spot, marked) : edgeColours(look, own, tintOn(tint, background), marked)
      over.current = { tint, spot, under: rest, colours }
    }
  }, -1)
  const glow = useCallback(() => shownGlow.current, [])
  // A connector that is taken away glows no more.
  useEffect(() => {
    const line = drawn.current
    return () => noteLineGlows(line, false)
  }, [])
  // Nothing of the scene graph changes with the focus, so the canvas has to be told to draw again.
  const invalidate = useThree((state) => state.invalidate)
  useEffect(() => invalidate(), [fade, lineFade, invalidate])

  // The label is hidden while it is edited inline: the editor is drawn over the same spot.
  const text = editing ? '' : edge.label.trim()
  const fontSize = useDoc((s) => connectorTextSize(edge, s.doc.settings))
  const [measured, setMeasured] = useState<{ text: string; fontSize: number; width: number; height: number } | null>(null)
  const onMeasure = useCallback(
    (width: number, height: number) => {
      setMeasured((known) =>
        known && known.text === text && known.fontSize === fontSize && Math.abs(known.width - width) < 0.05 && Math.abs(known.height - height) < 0.05
          ? known
          : { text, fontSize, width, height },
      )
    },
    [text, fontSize],
  )
  const block = text === '' ? null : measured?.text === text && measured.fontSize === fontSize ? measured : estimateLabel(text, fontSize, edge.style.font)
  const halfWidth = block ? block.width / 2 + EDGE_LABEL.padX : 0
  const halfHeight = block ? block.height / 2 + EDGE_LABEL.padY : 0

  // The least width on the screen goes by the connector's own width, not by its mark's: selected, a call is
  // still thinner than a hand-off beside it. Under the lens Teams a connector between two teams is wider.
  const { drawnWidth, least } = useCrossingWidth(id, { drawnWidth: strokeWidth(dash, look.width), least: leastLinePx(strokeWidth(dash, ownWidth(edge)), factory) })
  // A connector that means trust is two lines side by side: one line as wide as the pair, for its halo and for
  // the pointer too, which takes it in the gap as on either line.
  const means = edge.means
  const two = useMemo(() => twoLines({ means }, drawnWidth), [means, drawnWidth])
  const across = two?.whole ?? drawnWidth

  // Under a set that draws lines by hand the line is the pen's, once or twice over (src/freehand/on.ts). A pair
  // is one pass of the pen with whole heads, as a line that is not solid is: its two lines follow the one wobble.
  const byHand = useDoc((s) => linePasses(s.doc))
  const openHeads = useDoc((s) => headsByHand(s.doc))
  const pieces = useDoc((s) => linePieces(s.doc, id))
  const paired = two !== null
  // Only what shapes the geometry is passed on, so recolouring a connector does not rebuild it.
  const layout = useMemo(
    () =>
      layoutEdge(
        route,
        { width, dash, arrowStart, arrowEnd },
        { sheets, flat, label: halfWidth > 0 ? { halfWidth, halfHeight } : null, reveal: departing ? 1 : reveal, half, ...(byHand ? (paired ? { byHand: 1, openHeads: false, pieces } : { byHand, openHeads, pieces }) : {}) },
      ),
    [route, width, dash, arrowStart, arrowEnd, sheets, flat, halfWidth, halfHeight, reveal, departing, half, byHand, openHeads, pieces, paired],
  )
  // The head of an end that is not shown, and a label on a line that fades, are as faint as the layout says.
  const flightFade = useMemo<EdgeFade>(() => ({ ...lineFade, presence: () => HEAD_IN_FLIGHT }), [lineFade])
  const labelStrength = layout.labelStrength
  // The label is drawn after the layer sheets: under one that is partly solid it shows by as much as the sheets let through.
  const labelFade = useMemo<EdgeFade>(
    () => ({ ...fade, presence: () => (labelStrength < 1 ? labelStrength : (fade.presence?.() ?? 1)) * edgeThroughSheets(useDoc.getState().doc, { id }) }),
    [fade, labelStrength, id],
  )

  const labelAt = useMemo(() => {
    const { x, z } = layout.labelAt
    return flat ? { x, y: overLine(layout), z } : layout.labelAt
  }, [layout, flat])

  const labelShown = text !== '' && layout.labelShown
  const plate = useMemo<HitPlate | null>(
    () => (halfWidth > 0 && labelShown ? { centre: labelAt, halfWidth, halfHeight, flat } : null),
    [labelAt, halfWidth, halfHeight, flat, labelShown],
  )

  // The tie runs along the whole way of the connector, from one shape's outline to the other's: under the
  // arrowheads and under the label, which are drawn over it. It fades with the connector's layers and with the
  // focus, and never steps back for what is lit.
  const tieWay = useMemo(() => {
    const { samples } = layout.path
    const pairs: typeof samples[number][] = []
    for (let i = 0; i + 1 < samples.length; i++) pairs.push(samples[i], samples[i + 1])
    return pairs
  }, [layout.path])
  const tieColours = useMemo(() => ({ ink: tieInk(background, false), never: tieInk(background, true) }), [background])
  const tie = useMemo<EdgeLineTie | null>(
    () => ((tied || haloReady) && whole ? { now: tieNow, way: tieWay, ink: tieColours, fade: { ...fade, emphasis: undefined }, id } : null),
    [tied, haloReady, whole, tieNow, tieWay, tieColours, fade, id],
  )
  // A tie that is made while the stage is at rest (a seek, a shape selected) is drawn on a frame of its own.
  useEffect(() => invalidate(), [tie, invalidate])

  // A connector whose style says glow wears a standing halo along its whole way: not while it still draws
  // itself, and not one of which one end is shown, whose line fades along its length.
  const haloed = glowOf(edge.style) > 0 && half === undefined && !(reveal < 1) && tieWay.length >= 2
  // By its word the dashes of the line travel or the glow of its halo breathes: never both, so a dashed line
  // that glows and says pulse keeps its dashes where the drawing lays them.
  const moves = movesBy(edge.style)
  const slot = order % DEPTH_SLOTS
  const depthBias = -DEPTH_STEP * (1 + slot)

  return (
    <group ref={whole3d} name={departing ? `edge-leaving:${id}` : `edge:${id}`}>
      {haloed && (
        <HaloWithinBound kind="connectors" id={id}>
          <ConnectorHalo style={edge.style} way={tieWay} color={own} width={across} least={least} anchor={layout.labelAt} fade={lineFade} tint={haloTint} breathes={moves === 'pulse'} />
        </HaloWithinBound>
      )}
      {layout.segments.length >= 2 && (
        <EdgeLine
          segments={layout.segments}
          color={rest.line}
          width={drawnWidth}
          dash={layout.dash}
          anchor={layout.labelAt}
          depthBias={depthBias}
          fade={lineFade}
          glow={glow}
          glowColor={rest.lit}
          halo={(glowed || haloReady) && half === undefined ? rest.halo : null}
          tint={lineTint}
          haloTint={haloTint}
          least={least}
          tie={tie}
          ramp={layout.ramp}
          dashOffset={layout.dashOffset}
          travels={moves === 'march'}
          two={two}
        />
      )}
      {layout.heads.map((head, i) => (
        <EdgeHead
          key={i}
          head={head}
          color={rest.line}
          depthBias={depthBias}
          fade={head.inFlight ? flightFade : lineFade}
          glow={glow}
          glowColor={rest.lit}
          tint={lineTint}
          leastSeenPx={head.inFlight ? HEAD_IN_FLIGHT_PX : undefined}
          path={flat ? undefined : layout.path}
        />
      ))}
      {labelShown && (
        <EdgeLabel
          text={text}
          at={labelAt}
          color={rest.label}
          background={background}
          plate={ownPlate}
          noPlate={textColours.noPlate}
          fontSize={fontSize}
          font={edge.style.font}
          penId={edge.id}
          flat={flat}
          halfWidth={halfWidth}
          halfHeight={halfHeight}
          // In front of every connector's line, whichever slot it is in.
          depthBias={-DEPTH_STEP * (DEPTH_SLOTS + 2)}
          fade={labelFade}
          tint={labelTint}
          onMeasure={onMeasure}
        />
      )}
      <LoopSign edge={edge} line={layout.path.samples} background={background} fade={fade} movedBy={movedBy} />
      {interactive && !inert && !departing && (half === undefined || layout.reach.length >= 2) && (
        // Whole and with one end shown it has two targets, never one that changes hands: the scene goes on
        // counting a target that stays as the one the pointer is on and reports no enter to the hands that came.
        <EdgeHit
          key={half === undefined ? 'whole' : 'half'}
          id={id}
          samples={layout.reach}
          width={across}
          plate={plate}
          handlers={halfPointer}
          second={half !== undefined}
        />
      )}
    </group>
  )
}
