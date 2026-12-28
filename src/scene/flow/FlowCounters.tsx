import { useFrame, useThree } from '@react-three/fiber'
import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Vector3 } from 'three'
import type { Group, Mesh, MeshBasicMaterial, OrthographicCamera, PerspectiveCamera } from 'three'
import { backgroundOf } from '../../model/backgroundOf'
import { inkFor } from '../../model/colors'
import { visibleNodes } from '../../model/layers'
import type { Color, ID } from '../../model/types'
import { useSim } from '../../sim/simStore'
import { useDocWithShapesOnStage, usePartOnStage } from '../../store/shapeOnStage'
import { useUI } from '../../store/uiStore'
import { useGraphicsEpoch } from '../stageSurface'
import { badgeFontReady, createBadgeTexture, loadBadgeFont, paintBadge } from './badgeTexture'
import { BADGE_HEIGHT, badgeAnchor, badgeScale, badgeWidth, formatCount } from './counterBadge'
import type { FlowFade } from './flowFade'
import { layerFlowFade } from './layerFade'

/**
 * Per-shape counters: once the flow has run, each shape that handled packets wears a small badge with the
 * count, facing the camera. Shown only while the document's "show counters" setting is on.
 */
export function FlowCounters() {
  const show = usePartOnStage((drawn) => drawn.settings.sim.showCounters)
  return show ? <Badges /> : null
}

const forward = new Vector3()
const offset = new Vector3()
const fade: FlowFade = { strength: 1, scale: 1 }

/** Drawn late, so a badge is not washed out by a sheet or a zone it floats in front of. */
const BADGE_ORDER = 40

function Badges() {
  // Subscribed to the whole document only while counters are on: badges follow their shapes around.
  const doc = useDocWithShapesOnStage()
  const counts = useSim((s) => s.stats.perNode)
  // "Show only" takes shapes off the stage: their counters go with them.
  const shown = useUI((s) => s.shownNodeIds)
  // A crash of the graphics process empties every canvas on the page, the ones the badges are painted on
  // included: when the graphics are back, each badge is painted again.
  const graphics = useGraphicsEpoch()
  const root = useRef<Group>(null)

  // Badges painted before the font arrived used a stand-in: paint them again once it is there.
  const [fontReady, setFontReady] = useState(badgeFontReady)
  useEffect(() => {
    if (fontReady) return
    let mounted = true
    void loadBadgeFont().then(() => {
      if (mounted) setFontReady(true)
    })
    return () => {
      mounted = false
    }
  }, [fontReady])

  // One pass for all badges. Each follows its shape's layer: faint when that layer is out of focus, fading as
  // the camera dives through it, and hidden while the layer is not revealed. The ones that show are turned to
  // face the camera (there are no rotated parents to undo) and kept large enough on screen to read, hovering a
  // little higher as they grow so they do not sink into their shape.
  useFrame(({ camera, size, invalidate }) => {
    const group = root.current
    if (!group) return
    const flat = (camera as OrthographicCamera).isOrthographicCamera === true
    const lens = flat
      ? (size.height * camera.zoom) / ((camera as OrthographicCamera).top - (camera as OrthographicCamera).bottom)
      : (size.height * camera.zoom) / (2 * Math.tan(((camera as PerspectiveCamera).fov * Math.PI) / 360))
    camera.getWorldDirection(forward)
    let faded = false
    for (const anchor of group.children) {
      const badge = anchor.children[0]
      const pill = badge?.children[0] as Mesh | undefined
      if (!pill) continue
      layerFlowFade(anchor.userData.layerId as ID, fade)
      // A badge is see-through where a packet is solid, so it can simply fade all the way out.
      const opacity = fade.strength * fade.scale
      const material = pill.material as MeshBasicMaterial
      if (material.opacity !== opacity) {
        material.opacity = opacity
        faded = true
      }
      anchor.visible = opacity > 0
      if (!anchor.visible) continue
      // Pixels per world unit: constant in an orthographic view, falling off with depth in perspective.
      const depth = flat ? 1 : Math.max(1, offset.copy(anchor.position).sub(camera.position).dot(forward))
      const scale = badgeScale(lens / depth)
      badge.quaternion.copy(camera.quaternion)
      badge.scale.setScalar(scale)
      badge.position.y = ((scale - 1) * BADGE_HEIGHT) / 2
    }
    // A fading layer moves on a little with every frame, and whoever moves it may run after this: ask for one
    // more frame, so the badges never rest on a value that was still on its way.
    if (faded) invalidate()
  })

  const chip = inkFor(backgroundOf(doc))
  const ink = backgroundOf(doc)
  return (
    <group ref={root}>
      {visibleNodes(doc).map((node) => {
        const count = counts[node.id]
        if (!count || (shown !== null && !shown.includes(node.id))) return null
        const at = badgeAnchor(doc, node)
        const text = formatCount(count)
        return (
          <Badge
            key={node.id}
            x={at.x}
            y={at.y}
            z={at.z}
            layerId={node.layerId}
            text={text}
            chip={chip}
            ink={ink}
            font={fontReady}
            graphics={graphics}
          />
        )
      })}
    </group>
  )
}

interface BadgeProps {
  x: number
  y: number
  z: number
  /** The layer of the badge's shape, which decides how strongly the badge is drawn. */
  layerId: ID
  text: string
  chip: Color
  ink: Color
  /** Whether the label font has arrived: a change repaints the badge. */
  font: boolean
  /** How often the graphics have come back after a crash (`graphicsEpoch`): a change repaints the badge. */
  graphics: number
}

const Badge = memo(function Badge({ x, y, z, layerId, text, chip, ink, font, graphics }: BadgeProps) {
  const invalidate = useThree((state) => state.invalidate)
  const texture = useMemo(() => createBadgeTexture(), [])
  useEffect(() => () => texture.dispose(), [texture])
  useLayoutEffect(() => {
    paintBadge(texture, text, chip, ink)
    // Painting changes no scene property that would ask for a frame by itself.
    invalidate()
  }, [texture, text, chip, ink, font, graphics, invalidate])
  // Read back by the pass above, which draws every badge as strongly as its layer.
  const userData = useMemo(() => ({ layerId }), [layerId])

  return (
    // The outer group is the anchor on the shape; the inner one is turned and sized every frame (see above),
    // and the opacity of the pill is set there too.
    <group position={[x, y, z]} userData={userData}>
      <group>
        <mesh scale={[badgeWidth(text), BADGE_HEIGHT, 1]} raycast={noRaycast} renderOrder={BADGE_ORDER}>
          <planeGeometry args={[1, 1]} />
          <meshBasicMaterial map={texture} transparent premultipliedAlpha depthWrite={false} toneMapped={false} />
        </mesh>
      </group>
    </group>
  )
})

function noRaycast(): void {
  /* badges are read, not clicked: the pointer goes through to the shape */
}
