import { useFrame, useThree } from '@react-three/fiber'
import type { ThreeEvent } from '@react-three/fiber'
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { MathUtils, Mesh, PerspectiveCamera, Vector3 } from 'three'
import type { Group, Intersection, MeshBasicMaterial, Object3D, Raycaster } from 'three'
import type { Color, ID, ShapeKind, Size3, Vec2 } from '../../model/types'
import { useUI } from '../../store/uiStore'
import { goInsideByPress } from '../../ui/linked/goInside'
import { goInsideByClick } from '../clickGoesInside'
import { handedToTheStage, stageIsAReaders } from '../readersStage'
import { interaction } from '../interaction'
import { forgetClick } from '../interaction/controller'
import { BADGE_MARK, BADGE_PLATE, BADGE_TARGET } from './badgeGeometry'
import { badgeAnchor, badgeColors, badgeGrowth, badgeSpot, badgeTarget, chipDistance, CONTROLS_AHEAD } from './badgeLayout'
import type { BadgeTarget } from './badgeLayout'
import { drawnAbove, noRaycast, ORDER } from './constants'
import { paintOpacity, usePresencePaint } from './presence'

export interface NodeBadgeProps {
  nodeId: ID
  kind: ShapeKind
  size: Size3
  fill: Color
  background: Color
  /** Whether the shape is drawn on the sheet rather than as a filled face (`labelOnBackground(node)`): what the chip is read against. */
  onBackground: boolean
  /** 1, or less when the shape is dimmed. The layer's presence is applied on top of it, frame by frame. */
  opacity: number
  /** Whether the shape reacts to the pointer at all: the badge of one that does not is only a mark. */
  pickable: boolean
  /**
   * The shape is selected or pointed at: its handles and connection dots may stand where the chip is. Where
   * the chip takes the press ahead of them it is also drawn over them, so that what is seen is what is pressed.
   */
  front: boolean
  /** For a shape made of artwork: its outline (`nodeFootprint`) and how tall its relief stands. */
  footprint?: readonly Vec2[] | null
  top?: number
}

/** How much the chip grows under the pointer. */
const HOVER_SCALE = 1.14
/** A press that travels further than this before it is let go, in pixels, was a drag and not a click. */
const CLICK_SLOP = 4

const place = new Vector3()
const sight = new Vector3()
const stretch = new Vector3()
const local = new Vector3()

/** True for the hit area of a connector: a generous band round a thin line, not a thing that hides what is behind it. */
function isConnectorReach(object: Object3D | null): boolean {
  for (let o = object; o; o = o.parent) if (o.name.startsWith('edge:')) return true
  return false
}

/** Set while a chip looks at what else its ray hits, so that chips asked again in that look answer plainly. */
let looking = false

/** Lays the square the pointer lands on in the chip's own frame: its size, and its place toward the corner the chip is tucked into. */
function layTarget(hit: Mesh, { scale, shift }: BadgeTarget, corner: Vec2): void {
  const x = corner.x * shift
  const z = corner.z * shift
  if (hit.scale.x !== scale) hit.scale.setScalar(scale)
  if (hit.position.x !== x || hit.position.z !== z) hit.position.set(x, 0, z)
}

/**
 * The mark on a shape that explodes into a diagram of its own: a chip in the north-east corner of its
 * top face. It is a button: clicking it opens the diagram. It is also part of its shape: a press on it selects
 * the shape, and one that turns into a drag moves the shape and opens nothing. In a capture it stays, as a
 * plain mark: in a picture it is the only thing that says the shape opens into a diagram of its own.
 */
export const NodeBadge = memo(function NodeBadge(props: NodeBadgeProps) {
  const { nodeId, kind, size, fill, background, onBackground, opacity, pickable, front, footprint, top } = props
  const { width, depth, height } = size
  const spot = useMemo(
    () => badgeSpot(kind, { width, depth, height }, footprint ? { footprint, top: top ?? height } : null),
    [kind, width, depth, height, footprint, top],
  )
  const colors = useMemo(() => badgeColors(onBackground, fill, background), [onBackground, fill, background])
  const canvas = useThree((s) => s.gl.domElement)
  const internal = useThree((s) => s.internal)
  const exporting = useUI((s) => s.exporting)
  // With a shape or a connector in hand, a press on the chip is a press on the shape under it.
  const toolAllows = useUI((s) => s.tool === 'select' || s.tool === 'hand')
  // Nor is the mark on a shape with no room for a chip clear of its middle: there is nothing of it to press.
  const live = pickable && toolAllows && !exporting && spot.pressable
  // While something is being dragged (the shape itself, by a press that began on its chip; the view) the chip
  // is not a button: it does not light up, and the cursor is the gesture's.
  const gesturing = useUI((s) => s.gesture !== null)

  const group = useRef<Group>(null)
  const target = useRef<Mesh>(null)

  const [hovered, setHovered] = useState(false)
  const hot = hovered && live && !gesturing
  // A chip that stops listening under the pointer is never told that the pointer left.
  if (hovered && !live) setHovered(false)
  useEffect(() => {
    if (!hot) return
    // What the chip does is said by the card of its shape, in the theme and as large as a room needs it
    // (ui/whatIs/InsideRow.tsx): the browser's own small tooltip would say it a second time.
    canvas.style.cursor = 'pointer'
    return () => {
      // An empty value hands the cursor back to whatever the stage asks for.
      canvas.style.cursor = ''
    }
  }, [hot, canvas])

  /**
   * The chip is a button, and a small one: within its own square it comes before the reach of any connector
   * (a band several pixels wide round a thin line, which would otherwise swallow the press on a chip it runs
   * past), and where it is drawn it comes before the handles and connection dots, whose reach round the
   * corner of a selected shape would otherwise swallow most of it. It never comes before anything solid that
   * is in front of it and hides it, such as a shape on a layer above.
   */
  const raycast = useCallback(
    function (this: Mesh, raycaster: Raycaster, intersects: Intersection[]) {
      // The chip of a shape that is not drawn (it has not begun to appear) is not there to be pressed either.
      if (!drawnAbove(this)) return
      const from = intersects.length
      Mesh.prototype.raycast.call(this, raycaster, intersects)
      if (looking || intersects.length === from) return
      const own = intersects[from]
      const others: Intersection[] = []
      looking = true
      try {
        // Everything else the pointer could land on along this ray.
        for (const object of internal.interaction) raycaster.intersectObject(object, true, others)
      } finally {
        looking = false
      }
      let solid = Infinity
      let reach = Infinity
      let control = Infinity
      for (const hit of others) {
        if (hit.object === this) continue
        if (hit.distance < CONTROLS_AHEAD) control = Math.min(control, hit.distance)
        else if (isConnectorReach(hit.object)) reach = Math.min(reach, hit.distance)
        else solid = Math.min(solid, hit.distance)
      }
      // Whether the ray meets the chip as it is drawn: the plate is the unit square of the chip's own frame.
      let onChip = false
      if (control < Infinity && this.parent) {
        this.parent.worldToLocal(local.copy(own.point))
        onChip = Math.abs(local.x) <= 1 && Math.abs(local.z) <= 1
      }
      own.distance = chipDistance(own.distance, solid, reach, control, onChip)
    },
    [internal],
  )

  // Zoomed far out the chip would be a speck: it grows to stay findable, into the shape, from the corner it is
  // in, and no further than its room there: the middle of a shape that is small on screen stays the shape's.
  const anchor = badgeAnchor(kind)
  useFrame(({ camera, size: viewport }) => {
    const chip = group.current
    if (!chip?.parent || !chip.visible) return
    // Screen pixels per world unit where the chip is: the zoom of a parallel camera, or what the lens makes of its depth.
    let pixels = camera.zoom
    if (camera instanceof PerspectiveCamera) {
      const distance = chip.getWorldPosition(place).sub(camera.position).dot(camera.getWorldDirection(sight))
      pixels = viewport.height / (2 * Math.max(distance, 1e-3) * Math.tan(MathUtils.degToRad(camera.fov) / 2))
    }
    // The stage shrinks and grows its content while a diagram opens or closes; the chip is part of that content.
    pixels *= stretch.setFromMatrixScale(chip.parent.matrixWorld).x
    const growth = badgeGrowth(spot, pixels)
    const scale = spot.half * growth * (hot ? HOVER_SCALE : (handedToTheStage().markSwells?.() ?? 1))
    const x = spot.x - anchor.x * spot.half * (growth - 1)
    const z = spot.z - anchor.z * spot.half * (growth - 1)
    if (chip.scale.x !== scale) chip.scale.setScalar(scale)
    if (chip.position.x !== x || chip.position.y !== spot.y || chip.position.z !== z) chip.position.set(x, spot.y, z)
    // What the pointer lands on: more than the chip, and over the corner where the middle of the shape is near.
    if (target.current) layTarget(target.current, badgeTarget(spot, growth, pixels), anchor)
  })

  const plate = useRef<MeshBasicMaterial>(null)
  const mark = useRef<MeshBasicMaterial>(null)
  usePresencePaint((presence) => {
    // Drawn over the handles, the chip is drawn when they are: with what is blended, after what is solid.
    paintOpacity(plate.current, opacity * presence, front)
    paintOpacity(mark.current, opacity * presence, front)
  })

  /**
   * Set while the chip, the first thing under the pointer, keeps the pointer from what lies behind it (a handle,
   * a connection dot, a connector whose reach passes it) and so from its own shape as well: the chip then
   * answers for the shape being pointed at.
   */
  const standsIn = useRef(false)
  // A chip that goes away (or stops listening) under the pointer is never told that the pointer left.
  useEffect(() => {
    if (!live) return
    return () => {
      if (!standsIn.current) return
      standsIn.current = false
      interaction.nodePointerLeave(nodeId)
    }
  }, [live, nodeId])

  /** Whether the press in progress may open the diagram when it is let go. */
  const armed = useRef(false)
  // A press that has turned into a gesture (the shape is being moved, the view panned or turned) is no longer a
  // click on the chip, however little the pointer has travelled or wherever it is let go.
  useEffect(
    () =>
      useUI.subscribe((s) => {
        if (s.gesture) armed.current = false
      }),
    [],
  )
  const handlers = useMemo(
    () =>
      live
        ? {
            onPointerDown: (e: ThreeEvent<PointerEvent>) => {
              // The press is not kept from the shape: it goes on to it, so that it selects the shape and a drag
              // moves it. On a shape that is small on screen the chip is a good part of what there is to take
              // hold of. Whether it is also a click on the chip is settled when it is let go.
              // A press that ends the typing of a label does only that.
              armed.current = e.nativeEvent.button === 0 && !useUI.getState().editing
            },
            onClick: (e: ThreeEvent<MouseEvent>) => {
              e.stopPropagation()
              if (!armed.current || e.delta > CLICK_SLOP) return
              armed.current = false
              // The press went on to the shape and selected it, but this click is the chip's: nobody who listens
              // for clicks on the diagram is told of a click on the shape (the Story view would record a step).
              forgetClick()
              const goInside = (): void => void goInsideByPress(nodeId)
              // With the Select tool a held Ctrl (Cmd on a Mac) asks for a tab of the diagram as well: who gives
              // it answers the click (../clickGoesInside.ts). Under the Hand tool a click is a click, and on the
              // stage of a reader, whose way in is the one that answers, it is nothing.
              if (useUI.getState().tool === 'select') goInsideByClick(e.nativeEvent, nodeId, goInside)
              else if (!stageIsAReaders()) goInside()
            },
            onDoubleClick: (e: ThreeEvent<MouseEvent>) => e.stopPropagation(),
            // The pointer is on the chip only while the chip is the first thing under it: with something in
            // front that would take the press, the chip must not look as if it would.
            onPointerMove: (e: ThreeEvent<PointerEvent>) => {
              const first = e.intersections[0]?.object === e.object
              setHovered(first)
              if (!first) return
              // The chip is what a press would land on, ahead of a handle, a dot or a connector whose reach
              // passes it: they must not light up, set the cursor or take the hover as if the press were theirs.
              // Nothing behind the chip hears of the pointer, and that includes the chip's own shape, which is
              // being pointed at all the same: the chip says so for it, and the shape's card, which says what
              // the chip opens, comes on the chip as on the body (ui/whatIs).
              e.stopPropagation()
              standsIn.current = true
              interaction.nodePointerEnter(nodeId)
            },
            onPointerOut: () => {
              setHovered(false)
              if (!standsIn.current) return
              // Where the pointer has gone on to the rest of the shape, the shape says so itself, after this.
              standsIn.current = false
              interaction.nodePointerLeave(nodeId)
            },
          }
        : null,
    [live, nodeId],
  )

  return (
    <group ref={group} name="node-badge" position={[spot.x, spot.y, spot.z]} scale={spot.half * (hot ? HOVER_SCALE : 1)}>
      <mesh geometry={BADGE_PLATE} raycast={noRaycast} renderOrder={front ? ORDER.chip : 0}>
        <meshBasicMaterial ref={plate} color={colors.plate} toneMapped={false} polygonOffset polygonOffsetFactor={-3} polygonOffsetUnits={-3} />
      </mesh>
      <mesh geometry={BADGE_MARK} raycast={noRaycast} renderOrder={front ? ORDER.chip + 1 : 0}>
        <meshBasicMaterial ref={mark} color={colors.mark} toneMapped={false} polygonOffset polygonOffsetFactor={-3} polygonOffsetUnits={-3} />
      </mesh>
      {live && <mesh ref={target} geometry={BADGE_TARGET} visible={false} raycast={raycast} {...handlers} />}
    </group>
  )
})
