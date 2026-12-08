import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useMemo } from 'react'
import { inkFor } from '../../model/colors'
import { LOOP_LOGICS, loopLogicOf } from '../../model/loopLogic'
import type { LoopLogic } from '../../model/loopLogic'
import type { Color, EdgeItem, ID, Vec3 } from '../../model/types'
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
}

export function LoopSign({ edge, line, background, fade }: LoopSignProps) {
  const logic = loopLogicOf(edge)
  return logic ? <Ring id={edge.id} shapeId={edge.source.nodeId} logic={logic} line={line} background={background} fade={fade} /> : null
}

function Ring({ id, shapeId, logic, line, background, fade }: Omit<LoopSignProps, 'edge'> & { id: ID; shapeId: ID; logic: LoopLogic }) {
  const middle = useDoc((s) => s.doc.nodes[shapeId]?.position)
  const at = useMemo(() => (middle ? loopSignAt(line, middle) : null), [line, middle])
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
  useEffect(() => invalidate(), [logic, at, background, fade, invalidate])

  useFrame(({ camera }) => {
    const opacity = at ? fadeNow(fade) : 0
    if (!at || opacity <= 0.01) {
      plate.hide()
      return
    }
    const usual = signPx(stageFrame.height)
    const perPixel = worldPerPixel(camera, stageFrame.height, at)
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
