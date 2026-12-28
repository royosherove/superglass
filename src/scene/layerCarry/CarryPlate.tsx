import { Html, Line } from '@react-three/drei'
import { useFrame, useThree } from '@react-three/fiber'
import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { ComponentRef, CSSProperties } from 'react'
import * as THREE from 'three'
import { carryKeysSay, layerCarrySays } from '../../commands/layerSend'
import { backgroundOf } from '../../model/backgroundOf'
import { inkFor, isDark } from '../../model/colors'
import { nodeBaseY } from '../../model/geometry'
import type { Rect2 } from '../../model/geometry'
import { layerElevation } from '../../model/layers'
import type { ArchDocument, Color, ID, Layer, NodeItem } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { isNodeShown, useNodeShown } from '../../store/selectors'
import { useDocWithShapesOnStage } from '../../store/shapeOnStage'
import { useUI } from '../../store/uiStore'
import { captionIsBare, stageBars } from '../factory/stageText'
import { laterPhaseInHand } from '../handles/ridersInZone'
import { nodeRise } from '../layerMotion/motion'
import { nameOf } from '../stage/sheets/layerCut'
import { noRaycast } from '../stage/sheets/noRaycast'
import { plateAndInk, sheetColors } from '../stage/sheets/palette'
import { prefersReducedMotion } from '../stage/sheets/pulse'
import { layerSheet, stackSheet } from '../stage/sheets/sheetBox'
import { SHEET_DROP } from '../stage/sheets/solid'
import { wallClock } from '../stage/sheets/wallClock'
import { carryPull, useLayerCarry } from './carry'
import type { LayerCarry } from './carry'
import { RELEASE_MS } from './feel'
import { aheadOf, besideAt, columnOf, landingsOf, layerOfPlate, nameRingAt, neighboursOf, ORDER, plateKey, platesInTime, platesOf, ringAt, samePlate, strengthOf, TARGET, TO_BE, uprightOf, WIDTH, withRoom, wordsBeside, wordsInside } from './plates'
import type { Beside, Plate, PlateInTime, Ring, StageBox } from './plates'
import '../../ui/layerSign/layerSign.css'

/**
 * What a carry shows before the button is let go (./carry.ts): which layer holds the shapes, and in words what
 * letting go would do. In every frame from the choice to the end: the plate of the layer that holds the shape in
 * hand (its own too), every carried shape's outline on the layer that holds it, and the line from that outline to
 * the foot of the shape in hand as it is drawn (the shape itself comes with the hand: scene/layerMotion/motion.ts
 * keeps how far, and this line is the layer's hold on it). The layer the pull is toward warms with the pull, so
 * it shows before the layer in hand lets go; where it takes the shape, the plate that lets go fades as the new
 * one comes, in the time of the shape's flight; outline and words change at once.
 *
 * It is the editor's own: no pointer finds any of it, it is in no picture and no clip (it is mounted with the
 * editor's other visuals, scene/InteractionLayer.tsx), and it is no sheet of the stack: it shows with "Show
 * sheets" off, and whoever counts the groups named `layer-sheet` counts none of it.
 */

/**
 * Over the floating bars (the overlay is at 20), under menus and dialogs (40 and up). The same two numbers stand
 * in scene/handles/Readout.tsx and scene/stage/sheets/TabPin.tsx, each private to its file: neither exports them.
 */
const STACKING: [number, number] = [30, 30]

/** How long a plate takes to come or go: the time of the flight it goes with; no time for whoever asked for less motion. */
function plateChangeMs(): number {
  return prefersReducedMotion() ? 0 : RELEASE_MS
}

/**
 * A plate of the carry at the strength of the moment, named by what it is in this frame: `carry-plate` the plate
 * of a layer that holds a shape now; `carry-ahead` the layer the pull is toward, as strong as the pull's share;
 * `carry-leaving` one that has let go, until it has faded. One that is none of them is not drawn.
 *
 * @param warmth how strongly the pull of the moment warms this plate as the layer ahead, 0 where it is not
 * @param onDrawn told the strength a frame drew it at: the plate that takes the shape comes from where it was warmed to
 */
function Sheet({ inTime, rect, background, warmth, onDrawn }: { inTime: PlateInTime; rect: Rect2; background: Color; warmth: () => number; onDrawn: (strength: number) => void }) {
  const { plate } = inTime
  const colors = sheetColors(background, plate.tint, true, false)
  const look = plate.toBe ? TO_BE : TARGET
  const wash = look.fill[isDark(background) ? 'dark' : 'light']
  const corners = useMemo<[number, number, number][]>(
    () => [
      [rect.minX, 0, rect.minZ],
      [rect.maxX, 0, rect.minZ],
      [rect.maxX, 0, rect.maxZ],
      [rect.minX, 0, rect.maxZ],
      [rect.minX, 0, rect.minZ],
    ],
    [rect],
  )
  const group = useRef<THREE.Group>(null)
  const fill = useRef<THREE.MeshBasicMaterial>(null)
  const frame = useRef<ComponentRef<typeof Line>>(null)
  const invalidate = useThree((three) => three.invalidate)
  const draw = (): number | null => {
    if (!group.current || !fill.current || !frame.current) return null
    const fade = strengthOf(inTime, wallClock(), plateChangeMs())
    const warm = inTime.shown === 1 ? 0 : warmth()
    const strength = Math.max(fade, warm)
    group.current.name = inTime.shown === 1 ? 'carry-plate' : warm > 0 && warm >= fade ? 'carry-ahead' : 'carry-leaving'
    group.current.visible = strength > 0
    fill.current.opacity = wash * strength
    frame.current.material.opacity = strength
    // The stage draws on demand: a plate on its way asks for the next frame itself (one that the pull warms follows the hand's frames).
    if (fade !== inTime.shown) invalidate()
    return strength
  }
  useFrame(() => {
    const strength = draw()
    if (strength !== null) onDrawn(strength)
  })
  // And at once when it is mounted or turns, so that it is never drawn at another strength than the moment's.
  useLayoutEffect(() => {
    draw()
  })
  return (
    <group ref={group} userData={{ toBe: plate.toBe }} position-y={plate.height - SHEET_DROP}>
      <mesh
        name="carry-fill"
        position={[(rect.minX + rect.maxX) / 2, 0, (rect.minZ + rect.maxZ) / 2]}
        rotation-x={-Math.PI / 2}
        scale={[rect.maxX - rect.minX, rect.maxZ - rect.minZ, 1]}
        raycast={noRaycast}
        renderOrder={ORDER.plate}
      >
        <planeGeometry />
        <meshBasicMaterial ref={fill} color={colors.fill} transparent depthWrite={false} side={THREE.DoubleSide} toneMapped={false} />
      </mesh>
      <Line
        ref={frame}
        name="carry-frame"
        points={corners}
        color={colors.border}
        lineWidth={look.frame}
        dashed={plate.toBe}
        dashSize={TO_BE.dash}
        gapSize={TO_BE.gap}
        transparent
        depthWrite={false}
        raycast={noRaycast}
        renderOrder={ORDER.frame}
      />
    </group>
  )
}

/** A plate the plan does not have: at no strength of its own. */
const notHeld = (plate: Plate): PlateInTime => ({ plate, shown: 0, from: 0, since: 0 })

/**
 * The plates of the plan, those of the plan before for as long as they fade, and the plates of the layer ahead
 * (./carry.ts says which with the pull, at every pointer move and in no store: a frame looks). The lists are
 * kept here, and so begin anew with every carry.
 */
function Plates({ doc, plan }: { doc: ArchDocument; plan: LayerCarry['plan'] }) {
  const plates = useMemo(() => platesOf(doc, plan), [doc, plan])
  /** How strongly a frame last drew each plate. */
  const drawn = useRef(new Map<string, number>())
  const [kept, setKept] = useState(() => ({ of: plates, inTime: platesInTime([], plates, wallClock(), plateChangeMs()) }))
  // With the commit that brings the new plan, before a frame draws it: the frame that shows the plan shows its
  // plates as well, each from the strength the frame before drew it at.
  useLayoutEffect(() => {
    if (kept.of === plates) return
    const lastDrawn = (plate: Plate): number => drawn.current.get(plateKey(plate)) ?? 0
    setKept({ of: plates, inTime: platesInTime(kept.inTime, plates, wallClock(), plateChangeMs(), lastDrawn) })
  }, [kept, plates])
  const aheadNow = (): Plate[] => aheadOf(doc, plan, carryPull()?.ahead ?? null)
  const [ahead, setAhead] = useState(aheadNow)
  const follow = (): void => {
    const now = aheadNow()
    if (now.length !== ahead.length || now.some((plate, index) => !samePlate(plate, ahead[index]))) setAhead(now)
  }
  // With the plan, and wherever the hand has crossed to the other side of the layer that holds the shape.
  follow()
  useFrame(follow)
  const warmthOf = (plate: Plate) => (): number => (aheadNow().some((one) => samePlate(one, plate)) ? (carryPull()?.share ?? 0) : 0)
  // A plate of a plan that has just come stays on the stage, at no strength, through the commit before its turn.
  const shown = [...kept.inTime, ...[...ahead, ...plates].filter((plate) => !kept.inTime.some((one) => samePlate(one.plate, plate))).map(notHeld)]
  return shown.map((inTime) => {
    const key = plateKey(inTime.plate)
    return <Sheet key={key} inTime={inTime} rect={plateBox(doc, inTime.plate)} background={backgroundOf(doc)} warmth={warmthOf(inTime.plate)} onDrawn={(strength) => drawn.current.set(key, strength)} />
  })
}

/**
 * Where a plate lies in plan: on the sheet of its layer; for a layer that letting go would make past an end of the
 * stack, over the whole stack; for an island, on the box that it will keep.
 */
function plateBox(doc: ArchDocument, plate: Plate): Rect2 {
  if (plate.box) return plate.box
  const layer = layerOfPlate(doc, plate)
  return layer ? layerSheet(doc, layer.id) : stackSheet(doc)
}

/** The corners of a shape's body where it stands now: its outline at its foot and at its top. */
function bodyOf(doc: ArchDocument, node: NodeItem): Ring {
  const foot = layerElevation(doc, node.layerId) + node.lift
  return [...ringAt(node, foot), ...ringAt(node, foot + node.size.height)]
}

/** The editor's lines over the diagram: seen through every body, found by no pointer. */
const OVER_THE_DIAGRAM = { transparent: true, depthTest: false, depthWrite: false, raycast: noRaycast, renderOrder: ORDER.outline } as const

/** A carried shape's outline on the layer that holds it. None for a shape that goes along unseen: the stage does not draw it. */
function Outline({ node, height, color }: { node: NodeItem; height: number; color: Color }) {
  const shown = useNodeShown(node.id)
  const points = useMemo<Ring>(() => {
    const ring = ringAt(node, height)
    return [...ring, ring[0]]
  }, [node, height])
  return shown ? <Line name="carry-outline" points={points} color={color} lineWidth={WIDTH.outline} {...OVER_THE_DIAGRAM} /> : null
}

/**
 * The layer's hold on the shape in hand: a line from the shape's outline on the layer that holds it (`height`) to
 * the shape's foot where this frame draws it, `foot` over its place in the document by what the keeper says.
 * None in a frame that draws the shape on that layer.
 */
function HoldingLine({ node, height, foot, color }: { node: NodeItem; height: number; foot: number; color: Color }) {
  const line = useRef<ComponentRef<typeof Line>>(null)
  // One unit tall before its frame stretches it (as the mark of a place left is, scene/layerMotion/TravelMarks.tsx).
  const points = useMemo(() => uprightOf(node, 0, 1), [node])
  const place = (): void => {
    if (!line.current) return
    const way = foot + nodeRise(node.id) - height
    line.current.visible = way !== 0
    // It stands on the lower of the two places: stretched the other way round it would be mirrored, and is not painted.
    line.current.position.y = Math.min(height, height + way)
    line.current.scale.y = Math.abs(way)
  }
  useFrame(place)
  // And at once when it is mounted or its layer changes, so that it is never drawn unplaced.
  useLayoutEffect(place)
  return <Line ref={line} name="carry-upright" points={points} color={color} lineWidth={WIDTH.holding} frustumCulled={false} {...OVER_THE_DIAGRAM} />
}

const WORDS: CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 'var(--sp-1)',
  width: 'max-content',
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
/** A sentence on a line of its own. The spaces round the layer's plate are words too: kept as written. */
const SENTENCE: CSSProperties = { display: 'flex', alignItems: 'center', whiteSpace: 'pre' }
const KEYS_LINE: CSSProperties = { fontSize: 'var(--text-md)', lineHeight: 1.3, color: 'var(--text-muted)', whiteSpace: 'nowrap' }

interface StageSize {
  width: number
  height: number
}

const projected = new THREE.Vector3()

/** Brings the point held in `projected` to the stage: where this camera shows it, in px from the stage's top left corner. */
function onStage(camera: THREE.Camera, stage: StageSize): { x: number; y: number } {
  projected.project(camera)
  return { x: ((projected.x + 1) / 2) * stage.width, y: ((1 - projected.y) / 2) * stage.height }
}

/** The box that points of the diagram take up on the stage; null where the camera does not see every one of them. */
function boxOnStage(ring: Ring, camera: THREE.Camera, stage: StageSize): StageBox | null {
  const box: StageBox = { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity }
  for (const [x, y, z] of ring) {
    projected.set(x, y, z)
    const at = onStage(camera, stage)
    // Past the far end of the camera's sight, which is where a point behind the camera is brought to.
    if (projected.z > 1) return null
    box.left = Math.min(box.left, at.x)
    box.right = Math.max(box.right, at.x)
    box.top = Math.min(box.top, at.y)
    box.bottom = Math.max(box.bottom, at.y)
  }
  return box
}

/** A layer's name on a plate of its colour, in the ink that reads on it: the look is the layer sign's (ui/layerSign/layerSign.css). */
function LayerName({ layer }: { layer: Pick<Layer, 'name' | 'color'> }) {
  const { plate, ink } = plateAndInk(layer.color)
  return (
    <span className="layer-sign__name" style={{ '--layer-sign-plate': plate, '--layer-sign-ink': ink } as CSSProperties}>
      {nameOf(layer.name)}
    </span>
  )
}

/**
 * What the words keep off, what a room has to see first: the column the shape in hand can travel in (what is
 * moved, wherever the hand has it); the other carried shapes where they stand; the shapes the shape in hand would
 * land beside (where it goes).
 */
interface KeptOff {
  column: Ring[]
  carried: Ring[]
  beside: Ring[]
}

/** Those of a plan, in units of the diagram: the camera brings them to the stage at every frame. */
function keptOff(doc: ArchDocument, { plan, carried }: LayerCarry): KeptOff {
  const bodies = (ids: readonly ID[]): Ring[] => ids.flatMap((id) => (doc.nodes[id] ? [bodyOf(doc, doc.nodes[id])] : []))
  const [hand, ...others] = landingsOf(doc, plan, carried)
  const inHand = doc.nodes[hand.id]
  return {
    column: inHand ? [columnOf(doc, inHand)] : [],
    // A shape that goes along unseen has no body on the stage to keep off.
    carried: bodies(others.map((other) => other.id).filter(isNodeShown)),
    beside: bodies(neighboursOf(doc, plan, carried).map((shape) => shape.id)),
  }
}

/** A bar of the interface as the scene measures it (scene/factory/stageText.ts), as a box of the stage. */
function barBox({ x, y, width, height }: { x: number; y: number; width: number; height: number }): StageBox {
  return { left: x, top: y, right: x + width, bottom: y + height }
}

/**
 * Every shape of the stage where it stands, every layer's, and every name as it is drawn: what the words of a
 * carry hide as few of as they can. A name is its readable one where that shows (a mesh
 * `name:<shape id>` of the group `shape-names`, whose `userData` says its box on the stage: scene/names/
 * ShapeNames.tsx), else the room of the name written under its shape; a name on a shape's face is hidden with
 * the shape. Not the shape in hand, which is on its way with its name, and no zone: a zone is the floor its
 * shapes stand on, and the words lie on one wherever they stand.
 */
function shapesAndNames(doc: ArchDocument, inHand: ID, scene: THREE.Object3D, onStage: (ring: Ring) => StageBox | null): StageBox[] {
  const readable = scene.getObjectByName('shape-names')
  const nameOf = (node: NodeItem): StageBox | null => {
    const shown = readable?.getObjectByName(`name:${node.id}`)?.userData
    if (shown && shown.shown > 0) return barBox(shown.box)
    const written = nameRingAt(node, nodeBaseY(doc, node))
    return written && onStage(written)
  }
  return Object.values(doc.nodes)
    .filter((node) => node.id !== inHand && node.kind !== 'zone' && isNodeShown(node.id))
    .flatMap((node) => [onStage(bodyOf(doc, node)), nameOf(node)])
    .filter((box) => box !== null)
}

/** Where a box that is not to be seen is put: off the stage, whatever its size turns out to be. */
const OFF_STAGE = [-10000, -10000]

/**
 * What letting go would do, each sentence on a line of its own, the layer on a plate of its colour as the layer
 * sign writes it (ui/layerSign), and under them the keys that do the same. It reads the carry ITSELF: the root
 * that writes the words is not the stage's, and a root that waited for the stage to hand it the new plan named
 * the layer before in the frame that lit the new one. Both roots hear the store in the same task.
 */
function Says() {
  const plan = useLayerCarry((s) => s.carry?.plan)
  if (!plan) return null
  const { before, layer, after, also } = layerCarrySays(plan)
  const keys = carryKeysSay()
  return (
    <>
      <div data-testid="layer-carry-says" style={SAYS}>
        <div style={SENTENCE}>
          {before}
          {layer && <LayerName layer={layer} />}
          {after}
        </div>
        {also.map((sentence) => (
          // The space is for whoever reads the words as one text: between two lines it is not drawn.
          <Fragment key={sentence}>
            {' '}
            <div style={SENTENCE}>{sentence}</div>
          </Fragment>
        ))}
      </div>
      {keys && (
        <div data-testid="layer-carry-keys" style={KEYS_LINE}>
          {keys}
        </div>
      )}
    </>
  )
}

/**
 * The words of the carry, large enough for a room. They stand at ONE place for the whole carry: beside the place
 * of the shape in hand on its own sheet, to its left or its right and never over or under it (the shape travels
 * up and down there), level with it or a card's height higher or lower: where they lie on the fewest shapes and
 * names of the stage as the carry begins (`wordsBeside` of ./plates.ts), on the side where they hide the least of
 * what a room has to see (`keptOff`) where two places are as good. Not on the stage before their box has a size.
 */
function Words({ carry, doc }: { carry: LayerCarry; doc: ArchDocument }) {
  /** The words' box, from the moment the root that writes them has made it. */
  const [box, setBox] = useState<HTMLDivElement | null>(null)
  const invalidate = useThree((three) => three.invalidate)
  const scene = useThree((three) => three.scene)
  // The stage draws on demand, and the frame after a new plan may place a box of the size the words had before:
  // ask a frame whenever the box has another size.
  useEffect(() => {
    if (!box || typeof ResizeObserver === 'undefined') return
    const sizes = new ResizeObserver(() => invalidate())
    sizes.observe(box)
    return () => sizes.disconnect()
  }, [box, invalidate])
  /** Where the words stand beside the shape's place, chosen once: the first time a box with a size is placed. */
  const chosen = useRef<Beside | null>(null)
  const kept = useMemo(() => keptOff(doc, carry), [doc, carry])
  const place = useCallback(
    (point: THREE.Object3D, camera: THREE.Camera, stage: StageSize): number[] => {
      const size = { width: box?.offsetWidth ?? 0, height: box?.offsetHeight ?? 0 }
      if (size.width === 0 || size.height === 0) return OFF_STAGE
      projected.setFromMatrixPosition(point.matrixWorld)
      const at = onStage(camera, stage)
      const seenAt = (ring: Ring): StageBox | null => boxOnStage(ring, camera, stage)
      const seen = (rings: readonly Ring[]): StageBox[] => rings.map(seenAt).filter((shape) => shape !== null)
      const column = seen(kept.column)
      const reach = Math.max(0, ...column.map((way) => Math.max(at.x - way.left, way.right - at.x)))
      const choose = (): Beside => {
        const bars = captionIsBare(useUI.getState()) ? [] : stageBars().map(barBox)
        const keepOff = [column.map(withRoom), seen(kept.carried), seen(kept.beside).map(withRoom)]
        const first = wordsInside(at, size, stage, keepOff, bars, reach)[0] < at.x ? 'left' : 'right'
        return wordsBeside(at, reach, size, stage, shapesAndNames(doc, carry.nodeId, scene, seenAt), bars, first)
      }
      chosen.current ??= choose()
      return besideAt(at, reach, size, stage, chosen.current)
    },
    [kept, box, doc, carry.nodeId, scene],
  )
  const { x, y, z } = carry.wordsAt
  return (
    <Html ref={setBox} position={[x, y, z]} zIndexRange={STACKING} calculatePosition={place} style={WORDS}>
      <Says />
    </Html>
  )
}

/** For scripts and the browser tests, `window.__app.layerCarry.pull()`: the pull of the moment, null at rest (./carry.ts). */
function answerScripts(): void {
  const handle = (globalThis as { __app?: Record<string, unknown> }).__app
  if (handle) handle.layerCarry = { pull: carryPull }
}

/**
 * The drawing that the carry is shown by: every shape where the stage draws it while a later phase is in hand
 * (./carry.ts), else the file, as the carry reads it. The layers and their heights are the same in both.
 */
function useShownBy(): ArchDocument {
  const file = useDoc((s) => s.doc)
  const drawn = useDocWithShapesOnStage()
  return useDoc(laterPhaseInHand) ? drawn : file
}

export function CarryPlate() {
  const carry = useLayerCarry((s) => s.carry)
  const doc = useShownBy()
  useEffect(answerScripts, [])
  if (!carry) return null
  const { plan } = carry
  // The ink of the stage, not the selection's colour: that one is a layer's colour too, and would sink into its plate.
  const ink = inkFor(backgroundOf(doc))
  return (
    <group name="layer-carry">
      <Plates doc={doc} plan={plan} />
      {landingsOf(doc, plan, carry.carried).map(({ id, height }) => {
        const node = doc.nodes[id]
        if (!node) return null
        return (
          <Fragment key={id}>
            <Outline node={node} height={height} color={ink} />
            {id === plan.lead.id && <HoldingLine node={node} height={height} foot={nodeBaseY(doc, node)} color={ink} />}
          </Fragment>
        )
      })}
      <Words carry={carry} doc={doc} />
    </group>
  )
}
