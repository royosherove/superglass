import { memo, useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import type { RefObject } from 'react'
import { BoxGeometry, Color as LinearColor, DoubleSide, MeshLambertMaterial, PlaneGeometry } from 'three'
import type { Mesh, MeshBasicMaterial } from 'three'
import { mix } from '../../model/colors'
import type { Color, Size3 } from '../../model/types'
import type { ShapeParts } from '../../solid/parts'
import { fit, frontFit } from '../../solid/solid'
import { MATTE_GAIN } from '../stage/lighting'
import { noRaycast, PULSE_GLOW, SHADOW_PRESENCE } from './constants'
import { PictureNote } from './NodePicture'
import { paintOpacity, usePresencePaint } from './presence'
import { releaseStageSolid, retainStageSolid, stageModel, stageSolid } from './solids'
import type { ModelHere } from './stageModels'

export interface NodeModelProps {
  /** The shape's body written as parts, or null for a shape that stands by a stored 3D model. */
  parts: ShapeParts | null
  /** The stored 3D model the shape stands by, once the stage has it in hand. */
  model: ModelHere | null
  /** What the plate says while a model is not drawn on it. */
  says?: string
  /** The shape's size: THE BASE the solid stands on, in the middle. */
  size: Size3
  /** The shape's fill: the colour of parts that have none, and of the data-flow flash. */
  fill: Color
  /** The shape's own opacity, times the dimming of an out-of-focus layer. */
  opacity: number
  /** False for a shape that must not throw a shadow whatever it looks like (its layer is inert). */
  shadow: boolean
  /** Filled in with the function that lights the shape up for a data-flow pulse of a given strength (0..1). */
  pulse: RefObject<((strength: number) => void) | null>
  /** True in the flat view, where a standing figure is shown as the picture of its front, lying on its base. */
  flat: boolean
}

/** A solid is matte and true to its colours, as artwork is (NodeArt's `SOLID`): one material for every solid that is simply there. */
const SOLID = new MeshLambertMaterial({ vertexColors: true, color: new LinearColor().setScalar(1 / MATTE_GAIN) })
/**
 * The same for a stored 3D model, with both sides of every triangle drawn and lit: a stranger's file may wind its
 * triangles inwards, and with one side alone such a model shows the dark inside of its far wall.
 */
const MODEL = SOLID.clone()
MODEL.side = DoubleSide
const UNIT_BOX = new BoxGeometry(1, 1, 1)
const UNIT_PLANE = new PlaneGeometry(1, 1)
const FACE_UP: [number, number, number] = [-Math.PI / 2, 0, 0]

/** The base is drawn as a thin plate, so that a connector ends at something seen: as thick as an image shape's slab. */
const PLATE_HEIGHT = 2
/** A quiet grey that reads on a dark sheet and on a light one: a stand, never a second shape. */
const PLATE_COLOUR = '#8e97a8'
const PLATE_OPACITY = 0.32
/** The picture lies a hair above the plate. */
const LIFT = 0.15

/**
 * The body of a shape that stands by a solid of its own (a figure of parts, a stored 3D model): the solid,
 * standing in the middle of its base, fitted into the shape's size by one number of scale and never stretched. In
 * the flat view, where a figure seen from above is a bar, its picture lies on the base instead: its front, or
 * for a model that is lower than deep its top. The change from one to the other is made at once, when the view
 * changes. A model that is not in hand is its plate, which says why where there is something to say.
 *
 * It is drawn as artwork's relief is: one mesh with the colours in its geometry, one material shared by every
 * solid while it is simply there, and a material of the shape's own only while it is faint or flashing. Nothing
 * of it is picked: the shape's pick target is the block of its base.
 */
export const NodeModel = memo(function NodeModel({ parts, model, says, size, fill, opacity, shadow, pulse, flat }: NodeModelProps) {
  const body = model?.body
  const hash = model?.hash
  const held = useMemo(() => (parts ? stageSolid(parts, fill) : body && hash ? stageModel(hash, body, fill) : null), [parts, body, hash, fill])
  useEffect(() => {
    if (!held) return
    retainStageSolid(held)
    return () => releaseStageSolid(held)
  }, [held])

  const solid = useRef<Mesh>(null)
  const picture = useRef<MeshBasicMaterial>(null)
  const plate = useRef<MeshLambertMaterial>(null)
  // The material every body of this sort shares while it is simply there; the shape's own is a copy of it.
  const shared = parts ? SOLID : MODEL
  const own = useRef<MeshLambertMaterial | null>(null)
  useEffect(
    () => () => {
      own.current?.dispose()
      own.current = null
    },
    [shared],
  )

  // Light enough to show on any fill, including black ones.
  const flash = useMemo(() => mix(fill, '#ffffff', 0.55), [fill])
  const state = useRef({ presence: 1, pulse: 0 })
  const paint = () => {
    const shown = opacity * state.current.presence
    const glow = state.current.pulse
    paintOpacity(plate.current, shown * PLATE_OPACITY)
    paintOpacity(picture.current, shown, true)
    if (!solid.current) return
    if (shown >= 1 && glow === 0) solid.current.material = shared
    else {
      const material = (own.current ??= shared.clone())
      paintOpacity(material, shown)
      material.emissive.set(flash)
      material.emissiveIntensity = glow * PULSE_GLOW
      solid.current.material = material
    }
  }
  // Nothing faint throws a shadow, whether it is faint by nature or for the moment.
  const castsShadow = shadow && opacity > 0.5
  usePresencePaint((shown) => {
    state.current.presence = shown
    paint()
    const casts = castsShadow && shown > SHADOW_PRESENCE
    if (solid.current && solid.current.castShadow !== casts) solid.current.castShadow = casts
  })
  useLayoutEffect(() => {
    pulse.current = (strength) => {
      if (state.current.pulse === strength) return
      state.current.pulse = strength
      paint()
    }
    return () => {
      pulse.current = null
    }
  })

  const lying = held && flat ? held.lying(model?.picture) : null
  const scale = !held ? 1 : lying ? frontFit(held.solid, size, lying.along) : fit(held.solid, size)
  return (
    <>
      <mesh geometry={UNIT_BOX} position={[0, PLATE_HEIGHT / 2, 0]} scale={[size.width, PLATE_HEIGHT, size.depth]} receiveShadow raycast={noRaycast}>
        <meshLambertMaterial ref={plate} color={PLATE_COLOUR} transparent opacity={PLATE_OPACITY} depthWrite={false} />
      </mesh>
      {lying && (
        <mesh geometry={UNIT_PLANE} position={[0, PLATE_HEIGHT + LIFT, 0]} rotation={FACE_UP} scale={[lying.across * scale, lying.along * scale, 1]} raycast={noRaycast}>
          <meshBasicMaterial ref={picture} map={lying.texture} color={lying.tint} transparent depthWrite={false} toneMapped={false} />
        </mesh>
      )}
      {held && !flat && (
        <mesh ref={solid} geometry={held.geometry()} material={shared} scale={scale} castShadow={castsShadow} receiveShadow raycast={noRaycast} />
      )}
      {says !== undefined && <PictureNote text={says} fontSize={Math.min(13, size.width / 11)} opacity={opacity} width={size.width} depth={size.depth} y={PLATE_HEIGHT + LIFT} />}
    </>
  )
})
