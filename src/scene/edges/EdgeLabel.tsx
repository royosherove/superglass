import { Text } from '@react-three/drei'
import { useFrame } from '@react-three/fiber'
import { useCallback, useMemo, useRef, useState } from 'react'
import { Color as ThreeColor, Quaternion, Shape, Vector3 } from 'three'
import type { BufferGeometry, Group, Mesh, MeshBasicMaterial } from 'three'
import type { Color, ShapeFont, Vec3 } from '../../model/types'
import { labelFont } from '../fonts'
import { needsSystemFont } from '../nodes/labelText'
import { SystemText } from '../nodes/systemText'
import { WordsWhenRead } from '../nodes/WordsWhenRead'
import { FADED_ORDER, fadedOut, fadeMaterial, fadeNow } from './fade'
import type { EdgeFade } from './fade'
import { EDGE_LABEL } from './look'

/** Lying flat, readable from above: the text's "up" is north (−Z) and it faces the sky. */
const FLAT_LABEL = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), -Math.PI / 2)

/** The text floats this far in front of its plate, and the plate sits on the label's own plane. */
const TEXT_GAP = 0.5

/** A label painted with the system's fonts is pulled this much further forward in depth than its plate. */
const PAINTED_BIAS = 2
/** Such a label is one line unless it has line breaks of its own, like every connector label. */
const PAINTED_MAX_WIDTH = 4000

/** What the text renderer reports once it has laid a text out. */
interface LaidOutText {
  textRenderInfo?: { blockBounds: [number, number, number, number] } | null
}

/** The part of the text renderer's object that fading and the colour of a lens touch. */
interface FadingText {
  /** Opacity of the glyphs, read by the text renderer every time it draws. */
  fillOpacity: number
  /** Colour of the glyphs, read by the text renderer every time it draws: nothing is laid out again for it. */
  color: Color
  renderOrder: number
}

function plateShape(halfWidth: number, halfHeight: number): Shape {
  const r = Math.min(EDGE_LABEL.cornerRadius, halfWidth, halfHeight)
  const shape = new Shape()
  shape.absarc(halfWidth - r, -halfHeight + r, r, -Math.PI / 2, 0, false)
  shape.absarc(halfWidth - r, halfHeight - r, r, 0, Math.PI / 2, false)
  shape.absarc(-halfWidth + r, halfHeight - r, r, Math.PI / 2, Math.PI, false)
  shape.absarc(-halfWidth + r, -halfHeight + r, r, Math.PI, Math.PI * 1.5, false)
  return shape
}

function noRaycast(): null {
  return null
}

export interface EdgeLabelProps {
  text: string
  /** Centre of the label. */
  at: Vec3
  color: Color
  /** The scene's background, for the plate that keeps lines from striking through the text. */
  background: Color
  /** The colour that the connector says for the plate. Absent: the plate follows what is behind the scene. */
  plate?: Color
  /** The connector says that no plate is drawn: the text stands on whatever is behind it. */
  noPlate?: boolean
  /** The size of the text, in world units. */
  fontSize: number
  /** The font that the connector says for its text. Absent: the usual one. */
  font?: ShapeFont
  /** Lie flat on the layer (the 2D view) rather than face the camera. */
  flat: boolean
  /** Half the size of the plate. */
  halfWidth: number
  halfHeight: number
  depthBias: number
  /** What makes the connector faint: being out of focus, the dive through its layers, something else being lit. */
  fade: EdgeFade
  /** The colour the lens gives the text right now, read every frame; null while it has none (tint.ts). */
  tint: () => Color | null
  /** Reports the size of the laid-out text block, in world units. */
  onMeasure: (width: number, height: number) => void
}

/**
 * A connector's label: small text on a plate in the background colour, sitting on the line.
 * It lies flat in the 2D view and turns to face the camera in 3D.
 *
 * Text the bundled font cannot draw (an arrow, "≤", Hebrew, Chinese, emoji) is painted with the system's
 * fonts (`SystemText`, as the shapes' names are): the text renderer would go and fetch a font for it from a
 * public server, and without a network the label would never appear.
 *
 * In a lens the text is in the colour of the connector's group (tint.ts); the plate stays the background's, or
 * the connector's own. A connector may say that no plate is drawn: its label is the text alone, in every state.
 * The text renderer takes the colour as it draws. A painted text is a picture, and is painted again, once,
 * when the lens gives it another colour.
 */
export function EdgeLabel({
  text,
  at,
  color,
  background,
  plate: ownPlate,
  noPlate,
  fontSize,
  font,
  flat,
  halfWidth,
  halfHeight,
  depthBias,
  fade,
  tint,
  onMeasure,
}: EdgeLabelProps) {
  const group = useRef<Group>(null)
  const plateMesh = useRef<Mesh>(null)
  const plate = useRef<MeshBasicMaterial>(null)
  const glyphs = useRef<FadingText>(null)
  const painted = useRef<Group>(null)
  const system = needsSystemFont(text, font)
  // The colour of the lens a painted text was last painted in: the one thing here a lens renders anything for.
  const [paintedTint, setPaintedTint] = useState<Color | null>(null)
  const sync = useCallback(
    (laidOut: LaidOutText) => {
      const bounds = laidOut.textRenderInfo?.blockBounds
      if (bounds) onMeasure(bounds[2] - bounds[0], bounds[3] - bounds[1])
    },
    [onMeasure],
  )
  const shape = useMemo(() => plateShape(halfWidth, halfHeight), [halfWidth, halfHeight])
  const fallback = useMemo(() => new ThreeColor(ownPlate ?? background), [ownPlate, background])

  // Orientation is set every frame rather than as a prop: in 3D it follows the camera.
  useFrame(({ camera, scene }) => {
    const label = group.current
    const alpha = fadeNow(fade)
    if (label) {
      label.quaternion.copy(flat ? FLAT_LABEL : camera.quaternion)
      // On a layer that is yet to be revealed there is no label.
      label.visible = !fadedOut(alpha)
    }
    // Faint, the label is see-through like the rest of its connector: the plate too, or it would blot out
    // whatever is behind it.
    const material = plate.current
    const faded = material ? fadeMaterial(material, alpha) : false
    if (plateMesh.current) plateMesh.current.renderOrder = faded ? FADED_ORDER.plate : 0
    const lens = tint()
    const written = glyphs.current
    if (written) {
      written.fillOpacity = alpha
      written.renderOrder = faded ? FADED_ORDER.text : 0
      const ink = lens ?? color
      if (written.color !== ink) written.color = ink
    }
    const wanted = system ? lens : null
    if (wanted !== paintedTint) setPaintedTint(wanted)
    // Painted text is a picture on a surface of its own: it fades with the label and stays in front of the plate.
    painted.current?.traverse((object) => {
      const surface = object as Mesh<BufferGeometry, MeshBasicMaterial>
      if (!surface.isMesh) return
      surface.material.opacity = alpha
      surface.material.polygonOffsetUnits = depthBias - PAINTED_BIAS
      surface.renderOrder = faded ? FADED_ORDER.text : 0
    })
    if (!material) return
    // The plate takes the colour actually behind the scene, which an export may have replaced. With no
    // background at all (a transparent export) there is nothing to match: the gap in the line does the job.
    // A plate in a colour that the connector says is drawn in it, whatever is behind the scene.
    const behind = scene.background
    const follows = ownPlate === undefined && behind instanceof ThreeColor
    material.visible = ownPlate !== undefined || behind !== null
    material.color.copy(follows ? behind : fallback)
  })

  return (
    <group ref={group} position={[at.x, at.y, at.z]}>
      {!noPlate && (
        <mesh ref={plateMesh} raycast={noRaycast}>
          <shapeGeometry args={[shape, 6]} />
          <meshBasicMaterial
            ref={plate}
            color={ownPlate ?? background}
            toneMapped={false}
            polygonOffset
            polygonOffsetFactor={0}
            polygonOffsetUnits={depthBias}
          />
        </mesh>
      )}
      {system && (
        <group ref={painted} position={[0, 0, TEXT_GAP]}>
          <SystemText
            text={text}
            fontSize={fontSize}
            bold={false}
            italic={false}
            color={paintedTint ?? color}
            opacity={1}
            maxWidth={PAINTED_MAX_WIDTH}
            anchorX="center"
            anchorY="middle"
            pickable={false}
            onSync={sync}
          />
        </group>
      )}
      {/* The text renderer suspends while its font loads; the rest of the connector must not wait for it. */}
      {!system && (
        <WordsWhenRead font={labelFont(false, false, font)} asksAtOnce>
          <Text
            ref={glyphs}
            font={labelFont(false, false, font)}
            fontSize={fontSize}
            lineHeight={EDGE_LABEL.lineHeight}
            color={color}
            textAlign="center"
            anchorX="center"
            anchorY="middle"
            position={[0, 0, TEXT_GAP]}
            // Keeps the text in front of its plate at any viewing distance.
            depthOffset={-1}
            raycast={noRaycast}
            onSync={sync}
          >
            {text}
          </Text>
        </WordsWhenRead>
      )}
    </group>
  )
}
