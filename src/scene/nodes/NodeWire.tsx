import { Line } from '@react-three/drei'
import { useFrame } from '@react-three/fiber'
import { memo, useLayoutEffect, useRef } from 'react'
import { Vector2 } from 'three'
import type { InterleavedBuffer, InterleavedBufferAttribute } from 'three'
import type { Color, Vec2 } from '../../model/types'
import { setSquareJoints, tuneLineMaterial } from '../edges/lineMaterial'
import type { EdgeLineMaterial, EdgeLineObject } from '../edges/lineMaterial'
import { MIN_LINE_PX } from '../edges/look'
import { pictureDot, widthInPicture } from '../edges/pictureLine'
import { worldPerPixel } from '../edges/screen'
import { noRaycast } from './constants'
import { paintOpacity, usePresencePaint } from './presence'
import { flankPlaces, flanksMoved, sightOf, standFlanks } from './wireFlanks'
import type { Flanks } from './wireFlanks'
import { WIRE_BY_HAND } from './wireLine'
import type { WireByHand } from './wireLine'

export interface NodeWireProps {
  /** The wire as the pen drew it (wireLine.ts). */
  wire: WireByHand
  /** The colour of the shape's line. */
  color: Color
  /** How wide the shape's line is, in units of the stage. */
  width: number
  /** Opacity of the wire: 1, or less when the shape is dimmed. */
  opacity: number
}

/** A wire lies on the faces of its shape; the offset keeps it in front of them at any distance, as the line round the top is kept. */
const IN_FRONT = { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 } as const

/** The size of the canvas while a wire asks for it: one for all, read within the call. */
const canvas = new Vector2()

/** The numbers of every piece of a line object: the one buffer that the two ends of its pieces share. */
function numbersOf(object: EdgeLineObject): InterleavedBuffer {
  return (object.geometry.getAttribute('instanceStart') as InterleavedBufferAttribute).data
}

/**
 * Paints the wire at `opacity`. A whole wire has its edges softened through the samples of the canvas. A faint
 * one is blended, and a line that asks for those samples writes its soft edge in the place of its opacity: so a
 * faint wire does not ask for them, and is as faint as the line round the top. Its pieces then end where the
 * next begins, as those of a faint connector do: laid on one another they would show as beads.
 */
function paintWire(material: EdgeLineMaterial | undefined, opacity: number): void {
  if (!material) return
  paintOpacity(material, opacity)
  const faint = material.transparent
  material.alphaToCoverage = !faint
  setSquareJoints(material, faint)
}

/** Where the two side lines of a wire stand in the buffer of its line, and the sight that they were last asked by. */
interface Stood {
  wire: WireByHand
  places: Flanks
  sight: Vec2 | null
}

/**
 * The foot and the upright edges of a plain shape drawn by hand, in the 3D view: ONE object under the line
 * round its top, in that line's colour and as wide in units of the stage. Its lines face the eye; a face in
 * front of an edge hides it. It is a part of the shape as the line round the top is: it fades and steps back
 * with it and is never picked. A hover and a selection colour the line round the top alone, as they colour
 * the border alone on an exact shape. Made once for a shape of its size: a turn of the camera makes nothing
 * anew. The two side lines of a round shape go round it with the eye: a turn moves their numbers in the buffer
 * of the line, and asks no pen.
 */
export const NodeWire = memo(function NodeWire({ wire, color, width, opacity }: NodeWireProps) {
  const line = useRef<EdgeLineObject>(null)

  // Far out the wire is never thinner on the screen than the thinnest line of a connector. Its width is set as
  // the object is drawn, by whatever camera draws it: no shape waits for a frame to say it.
  useLayoutEffect(() => {
    const object = line.current
    if (!object) return
    tuneLineMaterial(object.material)
    const drawn = object.onBeforeRender
    object.onBeforeRender = (renderer, scene, camera, ...rest) => {
      drawn.call(object, renderer, scene, camera, ...rest)
      const { elements } = object.matrixWorld
      const at = { x: elements[12], y: elements[13], z: elements[14] }
      const pixel = worldPerPixel(camera, renderer.getSize(canvas).y, at)
      object.material.linewidth = widthInPicture(Math.max(width, MIN_LINE_PX * pixel), pictureDot(camera, () => [at]))
    }
    return () => {
      object.onBeforeRender = drawn
    }
  }, [width])

  // The side lines of a round shape stand where the eye sees its edge. They are stood before the frame is
  // drawn, so the frame of a turn shows them; a frame in which nothing moved writes nothing.
  const stood = useRef<Stood>(null)
  useFrame(({ camera, invalidate }) => {
    const object = line.current
    const { flanks } = wire
    if (!object || !flanks) return
    // The shape may have been moved or turned since the last frame was drawn.
    object.updateWorldMatrix(true, false)
    const sight = sightOf(object.matrixWorld.elements, camera.matrixWorld.elements, 'isPerspectiveCamera' in camera)
    // A wire that was just made holds its side lines at their home.
    const before = stood.current?.wire === wire ? stood.current : { wire, places: flanks.home, sight: null }
    if (before.sight?.x === sight.x && before.sight.z === sight.z) return
    const places = flankPlaces(flanks.ring, sight)
    const moved = flanksMoved(before.places, places, width)
    stood.current = { wire, places: moved ? places : before.places, sight }
    if (!moved) return
    const numbers = numbersOf(object)
    standFlanks(wire.pieces, flanks, places, numbers.array)
    numbers.needsUpdate = true
    // Whoever moves the camera may run after this shape in the frame: one more frame stands the lines by it.
    invalidate()
  })

  usePresencePaint((shown) => paintWire(line.current?.material, opacity * shown))

  return <Line ref={line} name={WIRE_BY_HAND} segments points={wire.pieces} color={color} lineWidth={width} worldUnits toneMapped={false} {...IN_FRONT} raycast={noRaycast} />
})
