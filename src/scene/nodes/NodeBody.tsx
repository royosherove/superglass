import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import type { RefObject } from 'react'
import { DoubleSide, FrontSide } from 'three'
import type { Material, Mesh, MeshStandardMaterial } from 'three'
import { nodeParts, releaseNodeParts, retainNodeParts } from '../../geometry/shapes3d'
import { isWalled, NO_ZONE_WALLS, zoneDashPaint, zoneLinePaint, zoneWallOrders, zoneWallStrength } from '../../geometry/zoneWall'
import { useZoneWallsInUse } from '../../ui/settings/zoneWallChoices'
import type { RunInSeat } from '../../model/fillRun'
import type { CornerHanded } from '../../model/radiusWord'
import type { Color, ShapeKind, Size3 } from '../../model/types'
import type { ZoneFrame } from '../../model/zoneWords'
import { noRaycast, PULSE_GLOW, PULSE_RIM_GLOW, pulseLight, SHADOW_PRESENCE } from './constants'
import { paintOpacity, usePresencePaint } from './presence'

export interface NodeBodyProps {
  kind: ShapeKind
  size: Size3
  /** The corners that the shape's style answers (`cornerHanded`): a radius, or cut straight. Absent: the corners of its kind. */
  radius?: CornerHanded
  fill: Color
  /** The run of a fill that runs from one colour into another, as the shape draws it: `fill` is then its middle. Absent: one colour. */
  run?: RunInSeat
  /** Opacity of the fill: the shape's own opacity (the floor of a zone that runs: floorOpacity.ts), times the dimming of an out-of-focus layer. */
  fillOpacity: number
  /** The shape's own opacity, undimmed: a zone's wash, which the strength of its wall follows (zoneWall.ts). */
  wash: number
  /** How strong the floor of a zone is as its style says it, undimmed (zoneStrengths.ts): what its dashes are read against. */
  floor: number
  /** The share of its strength at which the frame of a zone is drawn (zoneStrengths.ts): its wall, its line and its dashes, dots or brackets. The whole for every other shape. */
  frameShare: number
  /** The shape's border colour: used for the border and for details such as a database's bands. */
  stroke: Color
  /** Border width in world units, as seen from above. 0 means no border. */
  strokeWidth: number
  /** What a zone draws in the place of its wall (`zoneFrame`): its dashes, dots or corner brackets. Absent: the wall. */
  frame?: ZoneFrame
  /** The drawing's background: what the dashes of a zone are read against. */
  canvas: Color
  /** When set, the border is drawn in this colour instead, flat and exact (hover / selection). */
  highlight: Color | null
  /** Set for a zone whose frame of dashes the pen draws (NodeFreehand): its floor alone, with no wall and no dash of its own. */
  floorOnly?: boolean
  /** Set under a line by hand (NodeFreehand) for a body that keeps its details: the band of the border is painted as the fill is, and the details keep the line's colour. */
  bandAsFill?: boolean
  /** Opacity of the border and details: 1, or less when the shape is dimmed. */
  inkOpacity: number
  /** False for a shape that must not throw a shadow whatever it looks like (its layer is inert). */
  shadow: boolean
  /** Filled in with the function that lights the shape up for a data-flow pulse of a given strength (0..1). */
  pulse: RefObject<((strength: number) => void) | null>
  /** For a zone: how many zones it is stacked on (`stackRank`). A zone in a zone is drawn after the zone round it. */
  rank?: number
}

/** How rough the surfaces are: matte, so colours stay close to the ones picked, with a soft sheen on edges. */
const ROUGHNESS = 1
/** The colour of a material whose geometry bears a colour at each corner: the corners' colours are drawn as they are. */
const AS_THE_CORNERS: Color = '#ffffff'

/**
 * The solid part of a shape: its body in the fill colour, its border (the band along the top edge) and its
 * details in the stroke colour. The three tile the surface, so they can be painted separately without one
 * showing through another. None of them is picked: the shape's pick target is a separate, simpler mesh.
 * (A zone's three are its floor, the line on its wall's top and the wall: see where `wall` is worked out.)
 *
 * Opacity is not a prop of the materials: it follows the shape's presence, and how far it has stepped back for
 * what is lit, frame by frame (see presence.ts).
 *
 * A data-flow pulse lights the border, and the fill only a little: the fill is what the shape's name is read
 * against, and a busy shape is lit most of the time.
 *
 * A fill that runs from one colour into another is in the body itself (shapes3d.ts): its fill part bears a colour
 * at each corner, and the fill's material, the same kind with the same light, paints by them. A material is told
 * how it paints when it is first drawn, so a shape that begins or ceases to run gets a material made for it.
 * The floor of a zone runs so too, at a half opacity at the least and with no depth written (presence.ts paints
 * the new material after the render that made it); its wall, its line and its dashes read `fill`, the middle of
 * the run, and are as faint as the zone.
 */
export const NodeBody = memo(function NodeBody(props: NodeBodyProps) {
  const { kind, size, radius, fill, run, fillOpacity, wash, floor, frameShare, stroke, strokeWidth, frame, canvas, highlight, floorOnly = false, bandAsFill = false, inkOpacity, shadow, pulse, rank = 0 } = props
  const { width, depth, height } = size
  const walls = useZoneWallsInUse()
  const built = floorOnly ? NO_ZONE_WALLS : walls
  // The body is kept by the words of the run, so a run that is said anew in the same words is the same body.
  const runWords = run && `${run.direction} ${run.stops[0].color} ${run.stops[1].color}`
  // oxlint-disable-next-line react/exhaustive-deps -- `run` is read by its words: `runWords` stands for it
  const parts = useMemo(() => nodeParts(kind, { width, depth, height }, strokeWidth, built, frame, run, radius), [kind, width, depth, height, strokeWidth, built, frame, runWords, radius])
  const byCorners = parts.fill.hasAttribute('color')
  useEffect(() => {
    retainNodeParts(parts)
    return () => releaseNodeParts(parts)
  }, [parts])

  const fillMaterial = useRef<MeshStandardMaterial>(null)
  // The border is one of two kinds of material, so it is kept by a setter rather than a typed ref.
  const rimMaterial = useRef<Material | null>(null)
  const trimMaterial = useRef<Material | null>(null)
  const setRim = useCallback((material: Material | null) => void (rimMaterial.current = material), [])
  const setTrim = useCallback((material: Material | null) => void (trimMaterial.current = material), [])
  const fillMesh = useRef<Mesh>(null)
  const rimMesh = useRef<Mesh>(null)
  const trimMesh = useRef<Mesh>(null)

  // A zone is a region, not an object: it throws no shadow. Neither does anything faint, whether it is faint
  // by nature or for the moment (arriving, leaving, its layer fading). The parts cast together or not at all:
  // the fill alone has gaps where the border and details are, and light would leak through them into the shadow.
  const castsShadow = shadow && kind !== 'zone' && fillOpacity > 0.5
  // A zone is a walled enclosure (zoneWall.ts): its floor is the fill, its wall the trim, in the zone's own colour,
  // and the line on the wall's top the rim. Wall and line are see-through at every moment, selected or not, so
  // they are blended and never write depth: a connector, a name or a dot behind a wall is never cut by it. They
  // are drawn at orders of their own, before everything else that is see-through, the line after every wall.
  const wall = isWalled(kind, walls) ? { order: zoneWallOrders(rank).wall, strength: zoneWallStrength(wash) } : null
  const line = zoneLinePaint(kind, walls, rank)
  // With walls not shown the line of a zone in dashes or brackets lies ON its slab, where a solid one's is a part of the slab's surface: it is drawn a step nearer.
  const lineLaidOn = kind === 'zone' && !wall && frame !== undefined
  // A walled zone that draws dashes or brackets has them where the wall would be: painted as its line, not as a wall.
  const dashes = useMemo(() => (isWalled(kind, walls) && frame ? zoneDashPaint(fill, floor, canvas) : null), [kind, walls, frame, fill, floor, canvas])
  const trimStrength = (dashes?.strength ?? wall?.strength ?? 1) * frameShare
  usePresencePaint((shown, marks) => {
    paintOpacity(fillMaterial.current, fillOpacity * shown)
    // A border in the hover or the selection colour is one of the shape's marks: it stays as strong as it is
    // on any shape, also on one that has stepped back for what is lit, and on a zone whose frame is drawn at a share.
    paintOpacity(rimMaterial.current, bandAsFill ? fillOpacity * shown : line.strength * inkOpacity * (highlight ? marks : shown * frameShare))
    paintOpacity(trimMaterial.current, trimStrength * inkOpacity * shown)
    // A shape that has stepped back is faint for the moment like any other: its shadow goes with it.
    const casts = castsShadow && shown > SHADOW_PRESENCE
    for (const mesh of [fillMesh.current, rimMesh.current, trimMesh.current]) {
      if (mesh && mesh.castShadow !== casts) mesh.castShadow = casts
    }
  })

  const flash = useMemo(() => pulseLight(fill), [fill])
  useLayoutEffect(() => {
    pulse.current = (strength) => {
      if (fillMaterial.current) fillMaterial.current.emissiveIntensity = strength * PULSE_GLOW
      // A hovered or selected shape's border is drawn flat in the highlight colour: that one does not flash.
      const rim = rimMaterial.current as Partial<MeshStandardMaterial> | null
      if (rim && rim.emissiveIntensity !== undefined) rim.emissiveIntensity = strength * (bandAsFill ? PULSE_GLOW : PULSE_RIM_GLOW)
    }
    return () => {
      pulse.current = null
    }
  })

  return (
    <>
      <mesh ref={fillMesh} geometry={parts.fill} renderOrder={wall?.order ?? 0} castShadow={castsShadow} receiveShadow raycast={noRaycast}>
        <meshStandardMaterial key={byCorners ? 'corners' : 'one'} ref={fillMaterial} color={byCorners ? AS_THE_CORNERS : fill} vertexColors={byCorners} roughness={ROUGHNESS} metalness={0} emissive={flash} emissiveIntensity={0} />
      </mesh>
      {parts.rim && (
        <mesh ref={rimMesh} geometry={parts.rim} renderOrder={line.order} castShadow={castsShadow} receiveShadow={!highlight} raycast={noRaycast}>
          {highlight ? (
            <meshBasicMaterial ref={setRim} color={highlight} toneMapped={false} polygonOffset={lineLaidOn} polygonOffsetFactor={-1} polygonOffsetUnits={-1} />
          ) : (
            <meshStandardMaterial ref={setRim} color={bandAsFill ? fill : stroke} roughness={ROUGHNESS} metalness={0} emissive={flash} emissiveIntensity={0} polygonOffset={lineLaidOn} polygonOffsetFactor={-1} polygonOffsetUnits={-1} />
          )}
        </mesh>
      )}
      {parts.trim && (
        <mesh ref={trimMesh} geometry={parts.trim} renderOrder={wall?.order ?? 0} castShadow={castsShadow} receiveShadow raycast={noRaycast}>
          {/* A wall is seen from both sides, in ONE draw: its faces have one colour and none writes depth, so which is blended first cannot be seen. */}
          {dashes ? (
            // Dashes are a line: flat and exact, so a face in the shade reads as the top does.
            <meshBasicMaterial ref={setTrim} color={dashes.color} toneMapped={false} side={DoubleSide} forceSinglePass />
          ) : (
            <meshStandardMaterial ref={setTrim} color={wall ? fill : stroke} side={wall ? DoubleSide : FrontSide} forceSinglePass={wall !== null} roughness={ROUGHNESS} metalness={0} />
          )}
        </mesh>
      )}
    </>
  )
})
