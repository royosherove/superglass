import { Line } from '@react-three/drei'
import { memo, useLayoutEffect, useRef } from 'react'
import { Vector2 } from 'three'
import type { Color } from '../../model/types'
import { tuneLineMaterial } from '../edges/lineMaterial'
import type { EdgeLineObject } from '../edges/lineMaterial'
import { MIN_LINE_PX } from '../edges/look'
import { worldPerPixel } from '../edges/screen'
import { noRaycast } from './constants'
import { paintOpacity, usePresencePaint } from './presence'
import { WIRE_BY_HAND } from './wireLine'

export interface NodeWireProps {
  /** The wire as the pen drew it: the two ends of every straight piece, x y z each (wireLine.ts). */
  pieces: readonly number[]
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

/**
 * The foot and the upright edges of a plain shape drawn by hand, in the 3D view: ONE object under the line
 * round its top, in that line's colour and as wide in units of the stage. Its lines face the eye; a face in
 * front of an edge hides it. It is a part of the shape as the line round the top is: it fades and steps back
 * with it and is never picked. A hover and a selection colour the line round the top alone, as they colour
 * the border alone on an exact shape. Made once for a shape of its size: a turn of the camera makes nothing
 * anew.
 */
export const NodeWire = memo(function NodeWire({ pieces, color, width, opacity }: NodeWireProps) {
  const wire = useRef<EdgeLineObject>(null)

  // Far out the wire is never thinner on the screen than the thinnest line of a connector. Its width is set as
  // the object is drawn, by whatever camera draws it: no shape waits for a frame to say it.
  useLayoutEffect(() => {
    const object = wire.current
    if (!object) return
    tuneLineMaterial(object.material)
    const drawn = object.onBeforeRender
    object.onBeforeRender = (renderer, scene, camera, ...rest) => {
      drawn.call(object, renderer, scene, camera, ...rest)
      const { elements } = object.matrixWorld
      const pixel = worldPerPixel(camera, renderer.getSize(canvas).y, { x: elements[12], y: elements[13], z: elements[14] })
      object.material.linewidth = Math.max(width, MIN_LINE_PX * pixel)
    }
    return () => {
      object.onBeforeRender = drawn
    }
  }, [width])

  usePresencePaint((shown) => paintOpacity(wire.current?.material, opacity * shown))

  return <Line ref={wire} name={WIRE_BY_HAND} segments points={pieces} color={color} lineWidth={width} worldUnits alphaToCoverage toneMapped={false} {...IN_FRONT} raycast={noRaycast} />
})
