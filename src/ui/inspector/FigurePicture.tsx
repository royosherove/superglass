import { useEffect, useRef } from 'react'
import type { Color } from '../../model/types'
import { frontPicture } from '../../solid/front'
import type { ShapeParts } from '../../solid/parts'
import { solidOf } from '../../solid/solid'

interface FigurePictureProps {
  /** The figure, written as parts. */
  parts: ShapeParts
  /** The shape's fill: the colour of the parts that have none. */
  fill: Color
  /** The side of the square it is shown in, in pixels. */
  size: number
}

/**
 * A figure of parts, small: the picture of its front, as the flat view shows it, where a shape of artwork shows
 * its picture. The app paints it with no graphics card (src/solid/front.ts), so it is there at once.
 */
export function FigurePicture({ parts, fill, size }: FigurePictureProps) {
  const canvas = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const built = solidOf(parts)
    const context = canvas.current?.getContext('2d')
    if (!built.ok || !canvas.current || !context) return
    const front = frontPicture(built.solid, fill)
    canvas.current.width = front.width
    canvas.current.height = front.height
    const pixels = context.createImageData(front.width, front.height)
    pixels.data.set(front.data)
    context.putImageData(pixels, 0, 0)
  }, [parts, fill])
  return <canvas ref={canvas} style={{ width: size, height: size, objectFit: 'contain' }} aria-hidden="true" />
}
