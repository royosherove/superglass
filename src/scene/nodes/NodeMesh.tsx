import { useFrame } from '@react-three/fiber'
import type { ThreeEvent } from '@react-three/fiber'
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { Group } from 'three'
import { paintedArtwork } from '../../art'
import { useOfficialArt } from '../../art/official/useOfficialArt'
import { marksOf } from '../../cornerMark/worn'
import { stationLook } from '../../factory/stage'
import { nodeFootprint } from '../../geometry/outline'
import { artworkParts } from '../../geometry/shapes3d'
import { isWalled, zoneDashPaint, zoneLinePaint, zoneWalled } from '../../geometry/zoneWall'
import { useLabelWithLink } from '../../ui/linkedDiagram/workspaceNames'
import { useZoneWallsInUse } from '../../ui/settings/zoneWallChoices'
import { lineColor } from '../../freehand/ink'
import { brandTypeOf, inBrandType } from '../../look/brandType'
import type { BrandType } from '../../look/brandType'
import { wireframeFace, wireframeFill } from '../../freehand/wireframe'
import { backgroundOf } from '../../model/backgroundOf'
import { hoverColor, inkFor, isDark, labelOnBackground, resolveTextColor, selectionColor } from '../../model/colors'
import { nodeLabelPlacement } from '../../model/defaults'
import { shapeFillRun } from '../../model/fillRun'
import { floorOpacity } from '../../model/floorOpacity'
import { nodeRotationY, nodeStandingHeight } from '../../model/geometry'
import { labelFloats } from '../../model/labelFloats'
import { isLayerLocked, layerElevation } from '../../model/layers'
import { hasLineUnderName } from '../../model/linkedDiagram'
import { readsAsMarkdown } from '../../model/noteDoc'
import { cornerHanded } from '../../model/radiusWord'
import { zoneStrengths } from '../../model/zoneStrengths'
import { zoneFrame } from '../../model/zoneWords'
import type { ArchDocument, Color, ID, NodeItem } from '../../model/types'
import { nodePulse, nodeWorking } from '../../sim/pulse'
import { bodyParts, namesModel } from '../../solid/body'
import { PictureOf } from '../../remote/files'
import { useDoc } from '../../store/docStore'
import { useShapeOnStage } from '../../store/shapeOnStage'
import { useNodeShown, useShapeFaint } from '../../store/selectors'
import { useUI } from '../../store/uiStore'
import { useWireframe } from '../../store/wireframeOn'
import { useCornerMark, ZoneSign } from '../cornerMarks/CornerMarks'
import type { TellMark } from '../cornerMarks/CornerMarks'
import { signOnStage } from '../cornerMarks/zoneSignRules'
import { interaction } from '../interaction'
import { presenceOpacity } from '../layerDive'
import { useBrandType } from '../brandFaces'
import { shapeHaloInk, wearsHalo } from '../look/haloOfShape'
import { ShapeHalo } from '../look/ShapeHalo'
import { HaloWithinBound } from '../look/WithinBound'
import { nodeThroughSheets } from '../stage/sheets/floorView'
import { nodeRise } from '../layerMotion/motion'
import { easeOut, easeOutBack, nodeArrival } from '../liveChanges'
import { START_COLOR } from '../reach/startMark'
import { shapesMoved } from '../shapesMoved'
import {
  ARRIVE_FROM,
  DIMMED_OPACITY,
  HOVER_STROKE,
  LEAVE_TO,
  raycastIfDrawn,
  SELECTED_EXTRA_STROKE,
  SELECTED_MIN_STROKE,
  swollenScale,
} from './constants'
import { artFaceSpot, nameTop, standingFaceSpot, standingSize } from './labelLayout'
import { filledByHand, keepsDetails, nameBlock, outlineByHand, outlinePasses, withFill, zoneDashesByHand } from './freehandLine'
import type { OutlinePasses } from './freehandLine'
import { StoodInContext } from './nameLoad'
import { useNameTyped } from './nameTyped'
import { NodeArt } from './NodeArt'
import { NodeBadge } from './NodeBadge'
import { NodeBody } from './NodeBody'
import { NodeFreehand } from './NodeFreehand'
import { NodeHighlight } from './NodeHighlight'
import { NodeLabel } from './NodeLabel'
import type { NameLit } from './NodeLabel'
import { NodeModel } from './NodeModel'
import { NodePickTarget } from './NodePickTarget'
import { NodePicture } from './NodePicture'
import { NodeRing, WorkRing } from './NodeRing'
import { NodeStoredModel } from './NodeStoredModel'
import { NodeWire } from './NodeWire'
import type { RingGiver, WorkGiver } from './NodeRing'
import { IDLE_FLAGS, useNodeFlags } from './nodeState'
import { noteOnStage, noteRing, ringLeftWith } from './onStage'
import type { NodeFlags } from './nodeState'
import { createPresence, PresenceContext, setPresence } from './presence'
import { ShapeFace } from './ShapeFace'
import { STACK_STEP, stackRank } from './stacking'
import { wireByHand, wiredByHand } from './wireLine'
import { useWornPicture } from './wornPicture'

/**
 * A shape that can be pointed at is solid: whatever the press on it turns out to mean (a selection, the start
 * of a drag, nothing at all with the Hand tool), it never also lands on what is behind the shape, such as the
 * name tab of a layer further down or the badge of a shape underneath.
 */
function swallow(e: ThreeEvent<MouseEvent>): void {
  e.stopPropagation()
}

/** What a shape takes from the diagram around it. */
interface Setting {
  /** World height of its layer. */
  elevation: number
  /** How many levels it is stacked above shapes it overlaps (see stacking.ts). */
  rank: number
  background: Color
  layerLocked: boolean
  /** The diagram's names face the camera instead of lying flat. */
  billboardLabels: boolean
  /** How often the drawing draws the outline of a shape of this kind by hand: nought where it is exact. */
  passes: OutlinePasses
  /** Whether the foot and the upright edges of the shape are drawn by hand in the 3D view. */
  wired: boolean
  /** Whether the fill of the shape gets the slanted lines of the pen. */
  filled: boolean
  /** The font of the brand of the drawing, for a shape that says none. */
  brandType: BrandType | undefined
}

/** How far gone a shape that was just removed is: 0 just removed … 1 gone. Written by NodesView every frame. */
export interface Leaving {
  progress: number
}

interface NodeViewProps {
  node: NodeItem
  setting: Setting
  flags: NodeFlags
  /** Set for a shape that is no longer in the diagram and is drawn a moment longer while it fades. */
  leaving?: Leaving
}

/** Takes no ray and lets none through to what it holds: three.js stops at an object whose `raycast` answers false. */
const answersNoRay = (): false => false

function NodeView({ node, setting, flags, leaving }: NodeViewProps) {
  const { id, kind, size, style, layerId } = node
  const { elevation, rank, background, layerLocked, billboardLabels, passes, wired, filled, brandType } = setting
  const in3d = useUI((s) => s.viewMode === '3d')
  const wireframe = useWireframe((s) => s.on)
  const walls = useZoneWallsInUse()
  // Only the AI factory interface lights a shape for a room: Basic has no piece for it.
  const factory = useUI((s) => s.appMode === 'factory')
  const drawnLabel = useLabelWithLink(node)
  // The words in the open field of this shape's name, which the name lays out as they are typed.
  const typed = useNameTyped((s) => (s.id === id ? s.words : null))

  // Content of a locked layer, of a layer that is out of focus and of one the camera has dived through is
  // out of the pointer's reach: with nothing of it to hit, a press goes on to whatever is behind it. So is a
  // shape that is on its way out. (And one that is on its way in but has not begun to appear: that changes
  // from frame to frame, so the group answers for it when a ray is cast; see `raycastIfDrawn`.)
  const pickable = !leaving && !flags.inert && !layerLocked
  const handlers = useMemo(
    () =>
      pickable
        ? {
            onPointerDown: (e: ThreeEvent<PointerEvent>) => {
              interaction.nodePointerDown(e, id)
              e.stopPropagation()
            },
            onPointerOver: () => interaction.nodePointerEnter(id),
            onPointerOut: () => interaction.nodePointerLeave(id),
            onDoubleClick: (e: ThreeEvent<MouseEvent>) => interaction.nodeDoubleClick(e, id),
            onClick: swallow,
          }
        : null,
    [pickable, id],
  )
  // A shape that goes away (or out of reach) under the pointer gets no pointer-out of its own.
  useEffect(() => {
    if (!pickable) return
    return () => interaction.nodePointerLeave(id)
  }, [pickable, id])

  // A shape made of artwork is drawn from its artwork: the relief, and the outline that goes with it. One
  // whose artwork cannot be found is drawn, picked and outlined as the plain block of its footprint.
  useOfficialArt() // an official picture that comes after its square is drawn the moment it is there
  const art = kind === 'art' ? paintedArtwork(node, background) : null
  const { art: artId, artSvg } = node
  const relief = useMemo(() => (art ? artworkParts(art, size, style.fill) : null), [art, size, style.fill])
  const footprint = useMemo(() => (art ? nodeFootprint({ kind, size, art: artId, artSvg }) : null), [art, kind, size, artId, artSvg])
  // Artwork stands taller than its base: whatever goes on top of a shape, or around the top of it, clears all of it.
  // (As drawn, a relief can be a hair taller than its artwork says: slabs that tie are stepped apart.)
  const standing = useMemo(
    () => Math.max(nodeStandingHeight({ kind, size, art: artId, artSvg }), relief?.height ?? 0),
    [kind, size, artId, artSvg, relief],
  )
  // The mark of its state is one of the marks of the stage, all of them one object: the shape tells it how it stands.
  const tellMark = useCornerMark(marksOf(node)[0], kind, size, footprint, standing)
  // The room that wraps the name: the shape's as it stands on the stage, for the name stays level.
  const stands = useMemo(() => standingSize(node), [node])
  // A zone that wears a picture before its title lays it among the marks and tells it how the zone stands.
  const sign = signOnStage(node)
  const tellSign = useRef<TellMark | null>(null)
  const hearSign = useCallback((tell: TellMark | null) => void (tellSign.current = tell), [])
  // Artwork may carry its name on its face instead of as a caption underneath.
  const placement = nodeLabelPlacement(node)
  const face = useMemo(
    () => (art && placement === 'face' && relief ? artFaceSpot(relief.relief, size, style.fontSize) : null),
    [art, placement, relief, size, style.fontSize],
  )

  // A shape of parts is drawn from its parts: the solid they build, standing on the shape's base.
  const figure = bodyParts(node)
  // A plain shape whose outline the drawing draws by hand wears the line of the pen in the place of its exact
  // border. Made once for a shape of its size and width: a move, a hover and a selection make nothing anew.
  const plain = !figure && !relief && !namesModel(node)
  const { width, depth } = size
  // The corner that a box, a rounded box or a zone draws where its style says a radius, round or cut straight: every
  // piece of the shape goes round it. One value from one drawing to the next, so that no piece is made anew.
  const radius = cornerHanded(kind, size, style)
  // What the outline of the shape is traced by: a zone's with its walls. Its line, its marks and its standing halo go round it.
  // A frame of dashes that the pen draws lies on the floor of its zone: there is no kerb under it.
  const dashByHand = kind === 'zone' && plain && passes > 0 ? style.dash : undefined
  // What the zone draws in the place of its wall: its dashes, or corner brackets, which the pen never draws.
  const frame = zoneFrame(kind, style)
  // How strong the floor is and at which share the frame is drawn: the words of a zone, the opacity and the whole of every other shape.
  const strengths = zoneStrengths(kind, style)
  const outlined = useMemo(() => (kind === 'zone' && !dashByHand ? zoneWalled(size, walls, frame) : size), [kind, dashByHand, size, walls, frame])
  const { height } = outlined
  // Where its fill gets lines they are pieces of the same ribbon, with the room of its name left free. That room
  // is read from the file: its two numbers stand still through a move, a hover and a selection.
  const nameRoom = filled ? nameBlock(node) : undefined
  const nameWide = nameRoom?.width
  const nameDeep = nameRoom?.depth
  const line = useMemo(() => {
    if (!plain || !passes) return null
    const dashes = dashByHand && zoneDashesByHand({ width, depth, height }, style.strokeWidth, walls, dashByHand)
    if (dashes) return outlineByHand(id, kind, { width, depth, height }, dashes.wide, passes, dashes, radius)
    const outline = outlineByHand(id, kind, { width, depth, height }, style.strokeWidth, passes, undefined, radius)
    if (!outline || !filled) return outline
    const block = nameWide !== undefined && nameDeep !== undefined ? { x: 0, z: 0, width: nameWide, depth: nameDeep } : undefined
    return withFill(outline, id, kind, { width, depth, height }, style.strokeWidth, block, radius)
  }, [plain, passes, dashByHand, walls, id, kind, width, depth, height, style.strokeWidth, filled, nameWide, nameDeep, radius])
  // In the 3D view a shape that wears that line wears its wire under it, where its kind has one.
  const lined = line !== null
  const wire = useMemo(() => (lined && passes && in3d && wired ? wireByHand(id, kind, { width, depth, height }, passes, radius) : null), [lined, passes, in3d, wired, id, kind, width, depth, height, radius])
  // The dashes of a walled zone are flat in the colour that reads on the canvas, as its exact dashes are.
  const dashPaint = useMemo(() => (dashByHand && isWalled(kind, walls) ? zoneDashPaint(style.fill, strengths.floor, background) : null), [dashByHand, kind, walls, style.fill, strengths.floor, background])
  const linePaint = useMemo(() => ({ ...zoneLinePaint(kind, walls, rank), ...(dashPaint && { strength: dashPaint.strength, flat: true }) }), [kind, walls, rank, dashPaint])

  const group = useRef<Group>(null)
  /** Lights the shape up for a data-flow pulse; the body (or the relief) fills it in, since the materials are its own. */
  const flash = useRef<((strength: number) => void) | null>(null)
  /** Lights the line of a shape whose outline is drawn by hand; the line fills it in (NodeFreehand). */
  const lineFlash = useRef<((strength: number) => void) | null>(null)
  const shownPulse = useRef(0)
  /** Gives the shape the ring of its group in a lens, or takes it away; the ring fills it in (NodeRing). */
  const ring = useRef<RingGiver | null>(null)
  /** Gives the shape the ring that marks it as lit while someone presents, as strong as it is lit; the same piece fills it in. */
  const spot = useRef<RingGiver | null>(null)
  /** Gives the shape the ring it wears while it is working on something, or takes it away; the ring fills it in (WorkRing). */
  const work = useRef<WorkGiver | null>(null)
  /** Tells the name under the shape how far the shape is lit, so that the name begins outside that ring; the name fills it in (NodeLabel). */
  const named = useRef<NameLit | null>(null)
  // How solid the shape is right now: its layer's presence (which changes every frame while the camera dives
  // through the layer) times its own, while it arrives or leaves; and how far it has stepped back for what is
  // lit in a run of the AI factory interface. Both go to the pieces of the shape directly (see presence.ts)
  // rather than through React.
  const [presence] = useState(() => createPresence(presenceOpacity(layerId)))
  /**
   * The shape as the document has it now. A held drag moves a shape with no render of it (shapesMoved.ts), so
   * its place is read here and never from the shape that was handed down. One that is leaving stays where it stood.
   */
  const asItStands = (): NodeItem => (leaving ? node : shapesMoved.asItStands(node))
  const dim = flags.faint ? DIMMED_OPACITY : 1
  /** Puts the shape in the state this moment asks for. True when how solid it is has changed. */
  const step = (): boolean => {
    // Arriving, a shape grows to its size with a small overshoot while it fades in; leaving, it shrinks a
    // little while it fades out (docs/ARCHITECTURE.md 4.15). Its name is part of it either way.
    let fade = 1
    let grow = 1
    if (leaving) {
      const gone = easeOut(leaving.progress)
      fade = 1 - gone
      grow = 1 - (1 - LEAVE_TO) * gone
    } else {
      const arrival = nodeArrival(id)
      if (arrival < 1) {
        fade = easeOut(arrival)
        grow = ARRIVE_FROM + (1 - ARRIVE_FROM) * easeOutBack(arrival)
      }
    }
    // Under a layer sheet that is partly solid the shape shows by as much as the sheets over it let through.
    const now = asItStands()
    const shown = presenceOpacity(layerId) * fade * nodeThroughSheets(useDoc.getState().doc, now)
    // 1 as usual, in Basic and with no run on the stage; less while something else is lit. A shape that is
    // leaving stays as far back as it stood.
    const look = stationLook(id)
    const changed = setPresence(presence, shown, look.emphasis)
    // The ring of its group in the lens: read here every frame, and something happens only when it changes.
    // A shape that was removed is no longer in any group: it keeps the ring its object wore and fades with it.
    // One that a step of a story takes off the stage leaves as a picture of itself, an object nobody has drawn
    // (liveChanges.ts): it is still in the diagram and in its group, so the stage still answers for it.
    const worn = leaving ? ringLeftWith(node) : undefined
    const tint = worn === undefined ? look.tint : worn
    // The object the document holds for a shape that a drag moved is on the stage, with its ring, as the one handed down is.
    if (!leaving) noteRing(now, tint)
    if (now !== node) noteOnStage(now, true)
    ring.current?.(tint)
    // Lit in front of a room (the look's `lit`): a ring in the colour a selection has on this canvas, by as much
    // as the shape is lit. One that is leaving wears none.
    const lit = leaving ? 0 : (look.lit ?? 0)
    spot.current?.(lit > 0 ? selectionColor(background) : null, lit)
    // At work: a ring that beats, in the place the other two leave free. One that is leaving wears none.
    const working = leaving ? undefined : nodeWorking(id)
    work.current?.(working, tint !== null, lit > 0)
    named.current?.(lit)
    // A layer that has not been revealed yet is not there at all: nothing of its shapes is drawn, however faintly.
    // A shape that has stepped back is there, and takes the pointer as it always does.
    const body = group.current
    if (body && body.visible !== shown > 0) body.visible = shown > 0
    // On its way to another layer the shape is drawn part of the way there (scene/layerMotion): the document
    // has it at its end place already. One that is leaving goes from where it stood.
    const height = elevation + node.lift + rank * STACK_STEP + (leaving ? 0 : nodeRise(id))
    const { x, z } = now.position
    if (body && (body.position.x !== x || body.position.y !== height || body.position.z !== z)) body.position.set(x, height, z)
    const pulse = leaving ? 0 : nodePulse(id)
    const scale = swollenScale(standing, pulse, grow)
    if (body && body.scale.x !== scale) body.scale.setScalar(scale)
    if (pulse !== shownPulse.current) {
      shownPulse.current = pulse
      flash.current?.(pulse)
      lineFlash.current?.(pulse)
    }
    // Its mark moves, turns, grows and fades with it.
    const solid = shown * look.emphasis * dim
    tellMark({ x, y: height, z, turn: -nodeRotationY(node), growth: scale, solid })
    // The picture before the title lies level, as the title does, however the zone is turned.
    tellSign.current?.({ x, y: height, z, turn: 0, growth: scale, solid })
    return changed
  }
  useFrame(({ invalidate }) => {
    // Whoever moves the layers' presence may run after this shape in the frame: one more frame makes sure
    // the last step of a fade is drawn.
    if (step()) invalidate()
  })
  // And at once when it is mounted, so that a shape which is arriving is never drawn whole first, whoever
  // draws the next picture of the scene.
  useLayoutEffect(() => {
    step()
  })

  // The picture that the file says for the flat top of a plain shape or the floor of a zone: drawn by a piece of its own beside the body.
  const worn = useWornPicture(node)

  // The run of a fill that runs from one colour into another, asked when one of its words changes and of the shape
  // as it stands here: a fill that a step of a story or a later phase gives is in it. A style with no fill has none.
  const { fill, fillFrom, fillTo, fillDirection } = style
  // A shape that wears a picture on its top draws the picture and no run: its body and its rounded edge show the
  // one fill, whether the bytes of the picture have come or not, so nothing changes when they come.
  const tiled = worn !== null
  // oxlint-disable-next-line react/exhaustive-deps -- of `style` the four words alone are read
  const run = useMemo(() => (typeof fill === 'string' && !tiled ? shapeFillRun({ kind, style }) : undefined), [kind, fill, fillFrom, fillTo, fillDirection, tiled])

  const { selected, hovered } = flags
  // The shape that a view starts at is outlined as a selected one is, in the colour of the start; a selection of a person's own comes first.
  const outlinedWhole = selected || flags.start
  const highlight = selected ? selectionColor(background) : flags.start ? START_COLOR : hovered ? hoverColor(background) : null
  // The line of the pen is of the frame, at its share; in the colour of a mark it is the mark of a hand, and whole.
  const penPaint = useMemo(() => (highlight ? linePaint : { ...linePaint, strength: linePaint.strength * strengths.frame }), [highlight, linePaint, strengths.frame])
  const strokeWidth = outlinedWhole
    ? Math.max(style.strokeWidth + SELECTED_EXTRA_STROKE, SELECTED_MIN_STROKE)
    : hovered
      ? Math.max(style.strokeWidth, HOVER_STROKE)
      : style.strokeWidth
  // In a wireframe the canvas stands behind the wash of a wired shape: its name and its pen are inked for the canvas.
  const faced = wireframeFace(wireframe, in3d, wire !== null, node, background)
  const stroke = lineColor(faced, background, line !== null)
  const place = asItStands().position
  /** What every ring of the shape is told of it. */
  const ringed = { parent: group, kind, size, radius, footprint, relief: relief?.relief, opacity: dim, front: selected, light: !isDark(background), top: standing }

  return (
    <PresenceContext value={presence}>
      <group
        ref={group}
        name={leaving ? `node-leaving:${id}` : `node:${id}`}
        // A shape overlapping an earlier one of the same height sits a hair higher, so their tops never tie.
        position={[place.x, elevation + node.lift + rank * STACK_STEP, place.z]}
        rotation={[0, nodeRotationY(node), 0]}
        raycast={raycastIfDrawn}
        {...handlers}
      >
        {figure ? (
          <NodeModel parts={figure} model={null} size={size} fill={style.fill} opacity={style.opacity * dim} shadow={!flags.inert} pulse={flash} flat={!in3d} />
        ) : namesModel(node) ? (
          <NodeStoredModel node={node} size={size} fill={style.fill} opacity={style.opacity * dim} shadow={!flags.inert} pulse={flash} flat={!in3d} />
        ) : relief ? (
          <NodeArt parts={relief} fill={style.fill} opacity={style.opacity * dim} shadow={!flags.inert} pulse={flash} />
        ) : kind !== 'text' ? (
          <NodeBody
            kind={kind}
            size={size}
            radius={radius}
            fill={style.fill}
            run={run}
            // In a wireframe the fill of a shape that wears a wire is a wash: the edges behind it show through.
            fillOpacity={wireframeFill(wireframe, in3d, wire !== null, floorOpacity({ kind, style: { opacity: strengths.floor } }, run !== undefined) * dim)}
            wash={style.opacity}
            floor={strengths.floor}
            frameShare={strengths.frame}
            stroke={stroke}
            // Under a line by hand the body has no border of its own: its fill takes the whole top edge, or the
            // band of its border is painted as its fill where its details are built with the border.
            strokeWidth={line ? (keepsDetails(kind) ? style.strokeWidth : 0) : strokeWidth}
            bandAsFill={line !== null && keepsDetails(kind)}
            frame={line && dashByHand ? undefined : frame}
            floorOnly={line !== null && dashByHand !== undefined}
            canvas={background}
            highlight={line ? null : highlight}
            inkOpacity={dim}
            shadow={!flags.inert}
            pulse={flash}
            rank={rank}
          />
        ) : null}
        {line && <NodeFreehand ribbon={line} color={dashPaint?.color ?? stroke} fill={style.fill} highlight={highlight} opacity={dim} paint={penPaint} pulse={lineFlash} />}
        {wire && <NodeWire wire={wire} color={stroke} width={style.strokeWidth} opacity={dim} />}
        {kind === 'image' && <PictureOf node={node}>{(shown) => <NodePicture nodeId={node.id} src={shown.src} says={shown.says} size={size} fill={style.fill} opacity={style.opacity * dim} />}</PictureOf>}
        {worn && <ShapeFace nodeId={id} kind={kind} size={size} radius={radius} file={worn.file} tile={worn.tile} opacity={strengths.floor * dim} rank={rank} />}
        {pickable && <NodePickTarget kind={kind} size={size} radius={radius} footprint={footprint} top={standing} />}
        {/*
          Out of sight and out of the pointer's way while its field is open: nothing is made anew when it closes.
          The name is turned back by the shape's own turn: it stays level on the stage however the shape is rotated.
        */}
        <group visible={!flags.editing} rotation={[0, -nodeRotationY(node), 0]} {...(flags.editing ? { raycast: answersNoRay } : null)}>
          <NodeLabel
            kind={kind}
            label={typed ?? drawnLabel}
            size={stands}
            under={nameTop(node)}
            style={inBrandType(style, brandType)}
            placement={placement}
            // Ink for whatever the name is drawn on: the shape's own colour for a name on its face (artwork
            // that carries its name included), the sheet for a caption or a title.
            color={resolveTextColor(faced, background)}
            // Standing up on a tag in the shape's colour, it is read against that.
            tagColor={style.textColor === 'auto' ? inkFor(style.fill) : style.textColor}
            fill={style.fill}
            stroke={stroke}
            faceGround={faced.style.fill}
            standing={standing}
            in3d={in3d}
            billboard={billboardLabels}
            picture={worn?.file}
            canvas={background}
            asDocument={readsAsMarkdown(node)}
            pictures={node.pictures}
            opacity={dim}
            titleShare={strengths.title}
            face={face && standingFaceSpot(node, face)}
            nodeId={leaving ? undefined : id}
            // The pen writes the label of the file: a name that is drawn with a line of a link or of an id keeps the usual letters.
            // Both are asked: a link to a diagram whose name is blank draws no line, and the names are weighed without it.
            penId={drawnLabel === node.label && !hasLineUnderName(node) ? id : undefined}
            lit={factory ? named : undefined}
            signWidth={sign?.side}
          />
        </group>
        {sign && <ZoneSign sign={sign} size={stands} in3d={in3d} billboard={billboardLabels} onTell={hearSign} />}
        {node.explodesTo && (
          <NodeBadge
            nodeId={id}
            kind={kind}
            size={size}
            fill={style.fill}
            background={background}
            onBackground={labelOnBackground(node)}
            opacity={dim}
            pickable={pickable}
            front={selected || hovered}
            footprint={footprint}
            top={standing}
          />
        )}
        {wearsHalo(node) && (
          <HaloWithinBound kind="shapes" id={id}>
            <ShapeHalo style={style} kind={kind} size={outlined} radius={radius} color={shapeHaloInk(node, background)} footprint={footprint} relief={relief?.relief} top={standing} opacity={dim} />
          </HaloWithinBound>
        )}
        {highlight && <NodeHighlight kind={kind} size={outlined} radius={radius} color={highlight} selected={outlinedWhole} footprint={footprint} relief={relief?.relief} top={standing} />}
        <NodeRing {...ringed} tint={ring} />
        {factory && <NodeRing {...ringed} lit tint={spot} />}
        <WorkRing {...ringed} wear={work} />
      </group>
    </PresenceContext>
  )
}

/**
 * How often the pen goes round that shape in that drawing. A zone is asked with what it draws in the place of
 * its wall; every other kind with the dash of its style, so one that says a dash is outlined once.
 */
function penPasses(doc: ArchDocument, node: NodeItem): OutlinePasses {
  return outlinePasses(doc, node.kind, zoneFrame(node.kind, node.style) ?? node.style.dash)
}

function LiveNode({ node }: { node: NodeItem }) {
  const { id, layerId } = node
  const elevation = useDoc((s) => layerElevation(s.doc, layerId))
  const rank = useDoc((s) => stackRank(s.doc, id))
  const background = useDoc((s) => backgroundOf(s.doc))
  const layerLocked = useDoc((s) => isLayerLocked(s.doc, layerId))
  const billboardLabels = useDoc((s) => labelFloats(s.doc, node))
  const passes = useDoc((s) => penPasses(s.doc, node))
  const wired = useDoc((s) => wiredByHand(s.doc, node.kind))
  const filled = useDoc((s) => filledByHand(s.doc, node))
  const brandType = useBrandType()
  const flags = useNodeFlags(id, layerId)
  const setting = useMemo(
    () => ({ elevation, rank, background, layerLocked, billboardLabels, passes, wired, filled, brandType }),
    [elevation, rank, background, layerLocked, billboardLabels, passes, wired, filled, brandType],
  )
  return <NodeView node={node} setting={setting} flags={flags} />
}

/**
 * One shape in the scene: body (or, for artwork, relief), border, picture, label, the badge of a shape that opens into a diagram,
 * hover / selection marks and the ring of a lens, placed on its layer. The mark of its state is drawn with those of every
 * other shape (../cornerMarks): the shape says where it stands.
 * Subscribes to its own shape only, so dragging one shape does not re-render the others; and a shape that a
 * held drag only moves is not rendered either: its object is put where the document has it (shapesMoved.ts).
 * Pointer events are forwarded to the interaction controller; nothing is decided here, except that a shape
 * which can be pointed at keeps a press or a click from also reaching what is behind it.
 * A shape that "show only" has taken off the stage is not drawn at all, like a shape on a hidden layer.
 */
export const NodeMesh = memo(function NodeMesh({ id }: { id: ID }) {
  const node = useShapeOnStage(id, shapesMoved.onlyMoved)
  const shown = useNodeShown(id)
  useEffect(() => {
    if (!node) return
    noteOnStage(node, shown)
    // And the object the document holds for it now, where a drag moved the shape since.
    noteOnStage(shapesMoved.asItStands(node), shown)
  }, [node, shown])
  return node && shown ? <LiveNode node={node} /> : null
})

/**
 * A shape that was just removed from the diagram, drawn a moment longer from the shape and the document it
 * was last part of, shrinking a little and fading (docs/ARCHITECTURE.md 4.15). It is a picture of what was
 * there: it cannot be pointed at, hovered or selected.
 */
export const LeavingNodeMesh = memo(function LeavingNodeMesh({ node, doc, leaving }: { node: NodeItem; doc: ArchDocument; leaving: Leaving }) {
  const faint = useShapeFaint(node.id, node.layerId)
  const setting = useMemo(
    () => ({
      elevation: layerElevation(doc, node.layerId),
      rank: stackRank(doc, node.id),
      background: backgroundOf(doc),
      layerLocked: true,
      billboardLabels: labelFloats(doc, node),
      passes: penPasses(doc, node),
      wired: wiredByHand(doc, node.kind),
      filled: filledByHand(doc, node),
      brandType: brandTypeOf(doc.settings),
    }),
    [doc, node],
  )
  const flags = useMemo(() => ({ ...IDLE_FLAGS, faint }), [faint])
  return (
    <StoodInContext.Provider value={doc}>
      <NodeView node={node} setting={setting} flags={flags} leaving={leaving} />
    </StoodInContext.Provider>
  )
})
