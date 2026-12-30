import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import { inkFor } from '../../model/colors'
import { LOOP_LOGICS, loopLogicOf } from '../../model/loopLogic'
import type { LoopLogic } from '../../model/loopLogic'
import type { Color, EdgeItem, ID, Vec2, Vec3 } from '../../model/types'
import { apartOnStage } from '../../store/apartOnStage'
import { useDoc } from '../../store/docStore'
import { stageFrame } from '../factory/frame'
import { createPlate, setPlate } from '../factory/plate'
import { createSignBook } from '../factory/signPaint'
import { LINE_SIGN_ORDER, signAcross, signForm, signPx } from '../factory/signRules'
import { useGraphicsEpoch } from '../stageSurface'
import { fadeNow } from './fade'
import type { EdgeFade } from './fade'
import { loopSignAt } from './loopSignPlace'
import { worldPerPixel } from './screen'

/**
 * The sign a loop wears for the logic it says (src/model/loopLogic.ts): the kind's drawing in a ring, at the
 * loop's outer corner (loopSignPlace.ts), in the flat view and in 3D, in Basic and in the AI factory. A loop
 * that says nothing, and a line between two shapes, wear none.
 *
 * It is the ring of an outcome on a hand-off by its painter and by its numbers (src/scene/factory/signPaint.ts,
 * signRules.ts): a plate that faces the reader, drawn over every line and under every name, as many pixels
 * across as that ring at 100 per cent and nearer, smaller with the drawing as the view zooms out, and a plain
 * dot where its drawing would tell nothing: it never goes. It is told by its drawing, in the diagram's ink, and
 * is as faint as its connector. The painter needs no run: it reads the stage's frame, which is read at every
 * frame in both interfaces.
 *
 * Every loop that says a kind draws that kind's one painting (`book`): a drawing of ten thousand such loops
 * holds two paintings, not ten thousand.
 */
const book = createSignBook()

export interface LoopSignProps {
  edge: EdgeItem
  /** The connector's line as it is drawn, point by point. */
  line: readonly Vec3[]
  /** The scene's background colour. */
  background: Color
  /** What makes the connector faint. */
  fade: EdgeFade
  /** How far the connector, the sign with it, stands from where that line was made (EdgeMesh). */
  movedBy?: () => Vec2
}

export function LoopSign({ edge, line, background, fade, movedBy }: LoopSignProps) {
  const logic = loopLogicOf(edge)
  return logic ? <Ring id={edge.id} shapeId={edge.source.nodeId} logic={logic} line={line} background={background} fade={fade} movedBy={movedBy} /> : null
}

function Ring({ id, shapeId, logic, line, background, fade, movedBy }: Omit<LoopSignProps, 'edge'> & { id: ID; shapeId: ID; logic: LoopLogic }) {
  /**
   * Where the sign stands on the line it was handed, read at the frame: the middle of its shape is taken as
   * that line sees it, which is as far from where the document has the shape as the connector stands moved.
   */
  const laid = useRef<{ line: readonly Vec3[]; x: number; z: number; at: Vec3 | null } | null>(null)
  const signAt = (): Vec3 | null => {
    const middle = apartOnStage(useDoc.getState().doc).nodes[shapeId]?.position
    if (!middle) return null
    const by = movedBy?.()
    const x = middle.x - (by?.x ?? 0)
    const z = middle.z - (by?.z ?? 0)
    const last = laid.current
    if (last && last.line === line && last.x === x && last.z === z) return last.at
    laid.current = { line, x, z, at: loopSignAt(line, { x, z }) }
    return laid.current.at
  }
  const plate = useMemo(() => {
    const made = createPlate({ order: LINE_SIGN_ORDER, depthTest: false })
    // For a test and a checker: the sign of this connector, by name.
    made.mesh.name = `loop-sign:${id}`
    return made
  }, [id])
  useEffect(() => () => plate.dispose(), [plate])
  // What a canvas holds can be emptied with the graphics: the paintings are let go (when a sign is first shown
  // too), and are made again when next worn.
  const graphics = useGraphicsEpoch()
  useEffect(() => book.empty(), [graphics])
  // Nothing of the scene graph changes with what the sign shows, so the canvas has to be told to draw again.
  const invalidate = useThree((state) => state.invalidate)
  useEffect(() => invalidate(), [logic, line, background, fade, invalidate])

  useFrame(({ camera }) => {
    const at = signAt()
    const opacity = at ? fadeNow(fade) : 0
    if (!at || opacity <= 0.01) {
      plate.hide()
      return
    }
    const usual = signPx(stageFrame.height)
    // How large a pixel is where the sign stands on the stage: with its connector, that far from where the line was made.
    const by = movedBy?.()
    const perPixel = worldPerPixel(camera, stageFrame.height, by ? { x: at.x + by.x, y: at.y, z: at.z + by.z } : at)
    const across = signAcross(usual, perPixel > 0 ? 1 / perPixel : 0)
    const form = signForm(across)
    const resolution = Math.max(1, Math.min(4, Math.ceil(stageFrame.pixelRatio.value)))
    // The ring of its kind, or the plain dot it is where its drawing would tell nothing, in the diagram's ink.
    const worn =
      form === 'dot'
        ? book.wearDot(plate, inkFor(background), usual, background, resolution)
        : book.wear(plate, { glyph: LOOP_LOGICS[logic].drawing, tone: 'plain' }, usual, background, resolution)
    if (!worn) {
      plate.hide()
      return
    }
    // As large as it is painted at 100 per cent and nearer; zoomed out that much smaller.
    plate.uniforms.size.value.multiplyScalar(across / usual)
    plate.uniforms.anchor.value.set(at.x, at.y, at.z)
    setPlate(plate, { opacity })
    // For a test and a checker: what the sign says, what is drawn of it and how many pixels across it is.
    Object.assign(plate.mesh.userData, { logic, form, size: across })
    plate.show()
  })

  return <primitive object={plate.mesh} />
}
