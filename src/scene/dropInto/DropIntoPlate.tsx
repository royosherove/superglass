import { Html } from '@react-three/drei'
import { useFrame, useThree } from '@react-three/fiber'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { CSSProperties } from 'react'
import * as THREE from 'three'
import { backgroundOf } from '../../model/backgroundOf'
import { inkFor, selectionColor } from '../../model/colors'
import { footprintCorners, nodeBaseY, nodeRotationY, nodeTopY } from '../../model/geometry'
import type { ArchDocument, ID, NodeItem } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useShapeOnStage } from '../../store/shapeOnStage'
import { useUI } from '../../store/uiStore'
import { captionIsBare, stageBars } from '../factory/stageText'
import { outlineOf } from '../interaction/footprint'
import { FatLine } from '../interaction/view/FatLine'
import { noRaycast, RENDER_ORDER, unitsPerPixel } from '../interaction/view/screen'
import { BADGE_MARK, BADGE_PLATE } from '../nodes/badgeGeometry'
import { prefersReducedMotion } from '../stage/sheets/pulse'
import { wallClock } from '../stage/sheets/wallClock'
import { useDropInto } from './offer'
import type { DropOffer } from './offer'
import { DROP_LIT_MS, FRAME_PX, frameReach, wordsPlace } from './place'
import type { StageBox } from './place'

/**
 * What a dragged shape that rests over another is shown (./heldOver.ts): a frame that grows round the shape it
 * is held over, with a wash and the mark of a diagram (with a plus where one will be made), and over it the
 * words that say what letting go will do. After a drop that went inside the frame closes onto that shape and
 * the mark stays lit a moment: where the shape went.
 *
 * It is the editor's own: no pointer finds any of it, and it is in no picture and no clip (it is mounted with
 * the editor's other visuals, scene/InteractionLayer.tsx). No line of a shape's own mesh is drawn here.
 */

/** Over both shapes and over the editor's own lines: the shape in hand may hide the one it is held over. */
const ORDER = { wash: RENDER_ORDER.dot + 9, frame: RENDER_ORDER.dot + 10, plate: RENDER_ORDER.dot + 11, mark: RENDER_ORDER.dot + 12, plusRim: RENDER_ORDER.dot + 13, plusDisc: RENDER_ORDER.dot + 14, plus: RENDER_ORDER.dot + 15 }
const FRAME_WIDTH_PX = 3
/**
 * How strong the wash inside the frame is. The frame's line is the selection's colour and the shape in hand wears
 * its selection ring inside it: the wash is what makes the two read as a plate that holds, not as two rings.
 */
const WASH = 0.32
/** Half the side of the mark of a diagram, in px: large enough to be read from the back of a room. */
const MARK_HALF_PX = 13
/**
 * The plus on the mark, in half-sides of the mark: a disc of the frame's colour at the mark's north-east corner,
 * with a rim of its ink so that it is told from the mark and from any stage, and the plus in that ink.
 */
const PLUS = { at: 1, rim: 0.86, radius: 0.72, arm: 0.46, thick: 0.15 }
/** How far over the frame's top the mark stands with its plus, in px: the words keep clear of it as of the frame. */
const MARK_OVER_PX = MARK_HALF_PX * (PLUS.at + PLUS.rim)

/** Over the floating bars (the overlay is at 20), under menus and dialogs (40 and up), as the carry's words are. */
const STACKING: [number, number] = [30, 30]

const OVER_THE_DIAGRAM = { transparent: true, depthTest: false, depthWrite: false } as const

const point = new THREE.Vector3()

/** The shape's outline as a face that lies flat, for the wash. */
function washOf(node: NodeItem): THREE.ShapeGeometry {
  const face = new THREE.Shape()
  outlineOf(node).forEach((p, i) => (i === 0 ? face.moveTo(p.x, p.z) : face.lineTo(p.x, p.z)))
  face.closePath()
  return new THREE.ShapeGeometry(face).rotateX(Math.PI / 2)
}

/** The mark of a diagram as the shape's own chip draws it, in the frame's colour; with a plus where one will be made. */
function Mark({ color, plus }: { color: string; plus: boolean }) {
  const ink = inkFor(color)
  return (
    <>
      <mesh geometry={BADGE_PLATE} raycast={noRaycast} renderOrder={ORDER.plate}>
        <meshBasicMaterial color={color} {...OVER_THE_DIAGRAM} />
      </mesh>
      <mesh geometry={BADGE_MARK} raycast={noRaycast} renderOrder={ORDER.mark}>
        <meshBasicMaterial color={ink} {...OVER_THE_DIAGRAM} />
      </mesh>
      {plus && (
        <group name="drop-into-plus" position={[PLUS.at, 0, -PLUS.at]} rotation={[-Math.PI / 2, 0, 0]}>
          <mesh raycast={noRaycast} renderOrder={ORDER.plusRim}>
            <circleGeometry args={[PLUS.rim, 32]} />
            <meshBasicMaterial color={ink} {...OVER_THE_DIAGRAM} />
          </mesh>
          <mesh raycast={noRaycast} renderOrder={ORDER.plusDisc}>
            <circleGeometry args={[PLUS.radius, 32]} />
            <meshBasicMaterial color={color} {...OVER_THE_DIAGRAM} />
          </mesh>
          {[0, Math.PI / 2].map((turn) => (
            <mesh key={turn} rotation={[0, 0, turn]} raycast={noRaycast} renderOrder={ORDER.plus}>
              <planeGeometry args={[PLUS.arm * 2, PLUS.thick * 2]} />
              <meshBasicMaterial color={ink} {...OVER_THE_DIAGRAM} />
            </mesh>
          ))}
        </group>
      )}
    </>
  )
}

/** Whether the words of an offer stand on the stage yet: the frame waits for them, so that no frame shows one without the other. */
type WordsStand = { current: boolean }

/**
 * The frame round the shape held over, the wash inside it and the mark at its north-east corner. `closing`: the
 * drop went inside, and the frame closes onto the shape while the mark stays. `after`: the words it comes with.
 * It asks for frames only while it waits, grows or closes.
 */
function Frame({ node, y, color, makes, closing, after }: { node: NodeItem; y: number; color: string; makes: boolean; closing: boolean; after: WordsStand | null }) {
  const began = useRef<number | null>(null)
  const whole = useRef<THREE.Group>(null)
  const frame = useRef<THREE.Group>(null)
  const mark = useRef<THREE.Group>(null)
  const { width, depth } = node.size
  const outline = useMemo(() => outlineOf(node).flatMap((p) => [p.x, 0, p.z]), [node])
  const wash = useMemo(() => washOf(node), [node])
  useEffect(() => () => wash.dispose(), [wash])

  useFrame(({ camera, size, invalidate }) => {
    if (!whole.current || !frame.current || !mark.current) return
    whole.current.visible = !after || after.current
    if (!whole.current.visible) return invalidate()
    began.current ??= wallClock()
    const reach = frameReach(wallClock() - began.current, closing, prefersReducedMotion())
    const px = unitsPerPixel(camera, size.height, point.set(node.position.x, y, node.position.z))
    const out = (reach ?? 0) * px
    frame.current.visible = reach !== null
    frame.current.scale.set((width + 2 * out) / width, 1, (depth + 2 * out) / depth)
    // For whoever measures the frame (a test, a film): how far out it stands in this frame, in px.
    frame.current.userData.reach = reach
    mark.current.position.set(width / 2 + out, 0, -depth / 2 - out)
    mark.current.scale.setScalar(MARK_HALF_PX * px)
    if (closing ? reach !== null : reach !== FRAME_PX) invalidate()
  })

  return (
    <group ref={whole} visible={false} position={[node.position.x, y, node.position.z]} rotation={[0, nodeRotationY(node), 0]}>
      <group ref={frame} name="drop-into-frame" userData={{ half: { x: width / 2, z: depth / 2 } }}>
        <mesh geometry={wash} raycast={noRaycast} renderOrder={ORDER.wash}>
          <meshBasicMaterial color={color} opacity={WASH} side={THREE.DoubleSide} {...OVER_THE_DIAGRAM} />
        </mesh>
        <FatLine points={outline} closed color={color} width={FRAME_WIDTH_PX} renderOrder={ORDER.frame} />
      </group>
      <group ref={mark} name="drop-into-mark">
        <Mark color={color} plus={makes} />
      </group>
    </group>
  )
}

const WORDS: CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 'var(--sp-1)',
  width: 'max-content',
  maxWidth: 'min(560px, 70vw)',
  padding: 'var(--sp-2) var(--sp-4) var(--sp-2) var(--sp-3)',
  borderRadius: 'var(--radius-md)',
  background: 'var(--bg-raised)',
  color: 'var(--text)',
  boxShadow: 'var(--shadow-pop)',
  fontFamily: 'var(--font-ui)',
  pointerEvents: 'none',
  userSelect: 'none',
}
const SAYS: CSSProperties = { fontSize: 'var(--text-xl)', lineHeight: 1.3 }
const MORE: CSSProperties = { fontSize: 'var(--text-md)', lineHeight: 1.35, color: 'var(--text-muted)' }

/** Where a box that is not to be seen is put: off the stage, whatever its size turns out to be. */
const OFF_STAGE = [-10000, -10000]

/** The box round a shape's body on the stage, with the frame round it and, over its top, the mark at its corner. */
function framedOnStage(doc: ArchDocument, node: NodeItem, camera: THREE.Camera, stage: { width: number; height: number }): StageBox {
  const box = { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity }
  for (const corner of footprintCorners(node)) {
    for (const y of [nodeBaseY(doc, node), nodeTopY(doc, node)]) {
      point.set(corner.x, y, corner.z).project(camera)
      const x = ((point.x + 1) / 2) * stage.width
      const down = ((1 - point.y) / 2) * stage.height
      box.left = Math.min(box.left, x)
      box.right = Math.max(box.right, x)
      box.top = Math.min(box.top, down)
      box.bottom = Math.max(box.bottom, down)
    }
  }
  return { left: box.left - FRAME_PX, top: box.top - FRAME_PX - MARK_OVER_PX, right: box.right + FRAME_PX, bottom: box.bottom + FRAME_PX }
}

/**
 * The words of an offer, large enough for a room, at ONE place for the whole offer: over the frame, under it
 * where the stage has no room. Not on the stage before their box has a size; `standRef` is told when they are.
 */
function Words({ offer, node, standRef }: { offer: DropOffer; node: NodeItem; standRef: WordsStand }) {
  const [box, setBox] = useState<HTMLDivElement | null>(null)
  const invalidate = useThree((three) => three.invalidate)
  // The stage draws on demand: the frame in which the words' box first has a size is asked for here.
  useEffect(() => {
    if (!box || typeof ResizeObserver === 'undefined') return
    const sizes = new ResizeObserver(() => invalidate())
    sizes.observe(box)
    return () => sizes.disconnect()
  }, [box, invalidate])
  const chosen = useRef<{ left: number; top: number } | null>(null)
  const place = useCallback(
    (_: THREE.Object3D, camera: THREE.Camera, stage: { width: number; height: number }): number[] => {
      const size = { width: box?.offsetWidth ?? 0, height: box?.offsetHeight ?? 0 }
      if (size.width === 0 || size.height === 0) return OFF_STAGE
      const bars = captionIsBare(useUI.getState()) ? [] : stageBars()
      chosen.current ??= wordsPlace(framedOnStage(useDoc.getState().doc, node, camera, stage), size, stage, bars)
      standRef.current = true
      return [chosen.current.left, chosen.current.top]
    },
    [box, node, standRef],
  )
  const { x, y, z } = offer.wordsAt
  return (
    <Html ref={setBox} position={[x, y, z]} zIndexRange={STACKING} calculatePosition={place} style={WORDS}>
      <div data-testid="drop-into-says" style={SAYS}>
        {offer.says}
      </div>
      {offer.more.map((line) => (
        <div key={line} data-testid="drop-into-more" style={MORE}>
          {line}
        </div>
      ))}
    </Html>
  )
}

/** For scripts and the browser tests, `window.__app.dropInto.offer()`: what is offered now, null at rest (./offer.ts). */
function answerScripts(): void {
  const handle = (globalThis as { __app?: Record<string, unknown> }).__app
  if (handle) handle.dropInto = { offer: () => useDropInto.getState().offer }
}

/** Takes a drop's closing down when the mark has been lit its time, or sooner when the document changes under it (an Undo). */
function useLandedEnds(landed: object | null): void {
  useEffect(() => {
    if (!landed) return
    const dropped = useDoc.getState().doc
    const end = (): void => useDropInto.setState({ landed: null })
    const timer = setTimeout(end, DROP_LIT_MS)
    const forget = useDoc.subscribe((state) => {
      if (state.doc !== dropped) end()
    })
    return () => {
      clearTimeout(timer)
      forget()
    }
  }, [landed])
}

/** An offer on the stage: the words, and with them the frame where the shape held over takes what is in hand. */
function Offered({ offer, node, y, color }: { offer: DropOffer; node: NodeItem; y: number; color: string }) {
  const standRef = useRef(false)
  return (
    <>
      {/* The words first: they are placed in a frame before the frame round the shape asks whether they stand. */}
      {offer.says !== '' && <Words offer={offer} node={node} standRef={standRef} />}
      {!offer.refused && <Frame node={node} y={y} color={color} makes={offer.makes} closing={false} after={standRef} />}
    </>
  )
}

export function DropIntoPlate() {
  const offer = useDropInto((s) => s.offer)
  const landed = useDropInto((s) => s.landed)
  const shownId: ID | undefined = (offer ?? landed)?.targetId
  const node = useShapeOnStage(shownId ?? '')
  const y = useDoc((s) => (shownId && s.doc.nodes[shownId] ? nodeTopY(s.doc, s.doc.nodes[shownId]) : 0))
  const color = useDoc((s) => selectionColor(backgroundOf(s.doc)))
  useEffect(answerScripts, [])
  useLandedEnds(landed)
  if (!node) return null
  return (
    <group name="drop-into">
      {offer ? <Offered key={offer.targetId} offer={offer} node={node} y={y} color={color} /> : landed && <Frame node={node} y={y} color={color} makes={landed.makes} closing after={null} />}
    </group>
  )
}
