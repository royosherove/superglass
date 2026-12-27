import { useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import type { ReactElement } from 'react'
import { BufferAttribute, BufferGeometry, DoubleSide, NotEqualStencilFunc, PlaneGeometry, ReplaceStencilOp } from 'three'
import type { Mesh, MeshBasicMaterial } from 'three'
import type { StrokeRibbon } from '../../geometry/strokeRibbon'
import type { ID } from '../../model/types'
import { invalidate } from '../bridge'
import { noRaycast } from './constants'
import { penTextLaid } from './penTextLaid'
import { usePresencePaint } from './presence'
import type { SystemTextProps } from './systemText'

/**
 * The name of a shape in the letters of the pen: one ribbon of pen strokes in one flat colour, in the place, the
 * width and the lines of the usual letters (penTextLaid.ts). It stands in its own XY plane like the scene's
 * other text, tells the block that it takes, fades with its shape and is not drawn at no strength, and is
 * pointed at by its block, never by its strokes. Words that the pen does not lay are drawn by its children, whole.
 */

/** The name of the mesh of a name in the letters of the pen, for whoever reads the stage. */
export const PEN_TEXT = 'pen-text'

/**
 * What the strokes of a name leave in the stencil where they have drawn, and draw nothing over: where two strokes
 * of a ribbon meet or cross, a see-through name is blended once, so a faint name is as faint there as on the rest
 * of its strokes. The mark is the pen's own: a name and a connector that has stepped back (edges/fade.ts) each
 * draw where the other has. It takes a stencil buffer behind the picture; where there is none every piece is
 * drawn, as without the mark.
 */
export const PEN_LAID = 2

const UNIT_PLANE = new PlaneGeometry(1, 1)

/** The ribbon lies with its face up; a quarter turn about x stands it in the plane of the text, facing the reader. */
const INTO_THE_TEXT: [number, number, number] = [Math.PI / 2, 0, 0]

export interface PenTextProps extends Omit<SystemTextProps, 'anchorX'> {
  anchorX: 'left' | 'center'
  /** The id of the shape whose name the words are: the same shape writes the same strokes at every drawing. */
  shapeId: ID
  /** What draws the words where the pen does not lay them. */
  children: ReactElement
}

/** The ribbon as a geometry. Whoever makes it lets it go. */
function ribbonGeometry(ribbon: StrokeRibbon): BufferGeometry {
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(ribbon.positions, 3))
  geometry.setIndex(new BufferAttribute(ribbon.indices, 1))
  return geometry
}

export function PenText({ text, fontSize, bold, italic, color, opacity, maxWidth, anchorX, anchorY, pickable, onSync, shapeId, children }: PenTextProps) {
  const laid = useMemo(() => {
    try {
      return penTextLaid({ text, fontSize, bold, italic, maxWidth, anchorX, anchorY, shapeId })
    } catch {
      // Words that the pen fails on are drawn by the usual letters: the name alone goes without the pen.
      return null
    }
  }, [text, fontSize, bold, italic, maxWidth, anchorX, anchorY, shapeId])
  const ribbon = laid?.ribbon ?? null
  const geometry = useMemo(() => (ribbon ? ribbonGeometry(ribbon) : null), [ribbon])
  useEffect(() => {
    // The canvas only draws on demand: ask for a frame now that there is something new to show.
    invalidate()
    return () => geometry?.dispose()
  }, [geometry])

  const strokes = useRef<Mesh>(null)
  const material = useRef<MeshBasicMaterial>(null)
  usePresencePaint((presence) => {
    const shown = opacity * presence
    if (material.current && material.current.opacity !== shown) material.current.opacity = shown
    // At no strength the strokes leave the drawing: a blended mesh would cost a draw that shows nothing.
    if (strokes.current && strokes.current.visible !== shown > 0) strokes.current.visible = shown > 0
  })

  const block = laid?.block
  useLayoutEffect(() => {
    if (block) onSync?.({ textRenderInfo: { blockBounds: block } })
  }, [block, onSync])

  if (!block) return children
  const [left, bottom, right, top] = block
  return (
    <>
      {geometry && (
        <mesh ref={strokes} name={PEN_TEXT} geometry={geometry} rotation={INTO_THE_TEXT} raycast={noRaycast}>
          {/*
            Blended, so it never writes depth; the offset keeps it in front of the surface it lies a hair above. Its
            two sides are drawn in one draw: the ribbon is flat, so no piece of it lies behind another.
          */}
          <meshBasicMaterial
            ref={material}
            color={color}
            transparent
            depthWrite={false}
            side={DoubleSide}
            forceSinglePass
            polygonOffset
            polygonOffsetFactor={-2}
            polygonOffsetUnits={-2}
            stencilWrite
            stencilFunc={NotEqualStencilFunc}
            stencilRef={PEN_LAID}
            stencilZPass={ReplaceStencilOp}
          />
        </mesh>
      )}
      {/* Pointing between two strokes is pointing at the words: an unseen piece as large as their block takes the ray. */}
      {pickable && (
        <mesh geometry={UNIT_PLANE} position={[(left + right) / 2, (bottom + top) / 2, 0]} scale={[right - left, top - bottom, 1]} visible={false}>
          <meshBasicMaterial side={DoubleSide} />
        </mesh>
      )}
    </>
  )
}
