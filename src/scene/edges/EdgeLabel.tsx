import { Text } from '@react-three/drei'
import { useFrame } from '@react-three/fiber'
import { Suspense, useCallback, useMemo, useRef, useState } from 'react'
import type { ReactElement } from 'react'
import { Color as ThreeColor, Quaternion, Shape, Vector3 } from 'three'
import type { BufferGeometry, Group, Mesh, MeshBasicMaterial } from 'three'
import { nameByHand, namesByHand } from '../../freehand/on'
import { isBrandType } from '../../look/brandType'
import type { BrandType, WordFont } from '../../look/brandType'
import type { Color, ID, ShapeFont, Vec3 } from '../../model/types'
import { useBrandFace, useBrandType, wordFile } from '../brandFaces'
import type { BrandFace } from '../brandFaces'
import { needsSystemFont } from '../nodes/labelText'
import { useNameLoad } from '../nodes/nameLoad'
import { PEN_TEXT, PenText } from '../nodes/penText'
import { createPresence, PresenceContext, setPresence } from '../nodes/presence'
import { SystemText } from '../nodes/systemText'
import { WordsToCome } from '../nodes/WordsToCome'
import { WordsWhenRead } from '../nodes/WordsWhenRead'
import { FADED_ORDER, fadedOut, fadeMaterial, fadeNow } from './fade'
import type { EdgeFade } from './fade'
import { EDGE_LABEL } from './look'

/** Lying flat, readable from above: the text's "up" is north (−Z) and it faces the sky. */
const FLAT_LABEL = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), -Math.PI / 2)

/** The text floats this far in front of its plate, and the plate sits on the label's own plane. */
const TEXT_GAP = 0.5

/** Words that are a surface of their own (painted with the system's fonts, written by the pen) are pulled this much further forward in depth than their plate. */
const PAINTED_BIAS = 2
/** Such words are one line unless they have line breaks of their own, like every connector label. */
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

type WordsSurface = Mesh<BufferGeometry, MeshBasicMaterial>

/** A surface that draws the words of a label stays in front of the plate, faint or not. */
function placeWords(surface: WordsSurface, faded: boolean, depthBias: number): void {
  surface.material.polygonOffsetUnits = depthBias - PAINTED_BIAS
  surface.renderOrder = faded ? FADED_ORDER.text : 0
}

interface PenLabelProps {
  /** The id of the connector: the same connector is written in the same strokes at every drawing, as in a saved picture. */
  id: ID
  text: string
  fontSize: number
  font?: WordFont
  color: Color
  onSync: (laidOut: LaidOutText) => void
  /** The words in the usual letters: drawn where the pen does not write them. */
  children: ReactElement
}

/**
 * The words of a label: in the letters of the pen where the one place says so for these words in this drawing
 * (freehand/on.ts), else in the usual letters, whole. The plan and the weight of the names are read from the
 * drawing; the pen tells the block that it takes as the usual letters tell theirs.
 */
function PenLabel({ id, text, fontSize, font, color, onSync, children }: PenLabelProps) {
  const { plan, names } = useNameLoad()
  const byPen = useMemo(() => nameByHand(plan, names, { words: text, font: font === 'mono' ? font : undefined, inks: false, size: fontSize }), [plan, names, text, font, fontSize])
  if (!byPen) return children
  return (
    <PenText text={text} fontSize={fontSize} bold={false} italic={false} color={color} opacity={1} maxWidth={PAINTED_MAX_WIDTH} anchorX="center" anchorY="middle" pickable={false} onSync={onSync} shapeId={id}>
      {children}
    </PenText>
  )
}

/** Words in the font of a brand: they wait until it has come, and are told which font there is. */
function InBrandType({ type, children }: { type: BrandType; children: (face: BrandFace) => ReactElement }): ReactElement {
  return children(useBrandFace(type))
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
  /** The font that the connector says for its text. Absent: that of the brand of the drawing, else the usual one. */
  font?: ShapeFont
  /** The id of the connector whose label this is: the label may then be written in the letters of the pen. Absent: the usual letters. */
  penId?: ID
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
 *
 * Where names are a part that is drawn by hand, the label of a connector that hands its id is written by the pen
 * (`PenLabel`). That is asked first and of the part alone: where they are not, a label reads nothing of its
 * drawing. Pen strokes fade and take their place in depth every frame, and take the colour of a lens as a
 * painted text does: once, when it changes.
 */
export function EdgeLabel({
  text,
  at,
  color,
  background,
  plate: ownPlate,
  noPlate,
  fontSize,
  font: said,
  penId,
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
  const penned = useRef<Group>(null)
  // How strong the label stands, for the painter of the pen: told every frame.
  const [strength] = useState(() => createPresence())
  const type = useBrandType()
  const font = said ?? type
  const pen = penId !== undefined && namesByHand() ? penId : undefined
  // The colour of the lens a painted or a pen text was last drawn in: the one thing here a lens renders anything for.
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
    const wanted = painted.current || pen !== undefined ? lens : null
    if (wanted !== paintedTint) setPaintedTint(wanted)
    // Painted text is a picture on a surface of its own, and so are the strokes of the pen.
    painted.current?.traverse((object) => {
      if (!(object as WordsSurface).isMesh) return
      const surface = object as WordsSurface
      surface.material.opacity = alpha
      placeWords(surface, faded, depthBias)
    })
    // The painter of the pen paints the strength that it is told, and draws nothing at none.
    setPresence(strength, alpha)
    penned.current?.traverse((object) => {
      if (object.name === PEN_TEXT) placeWords(object as WordsSurface, faded, depthBias)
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

  /** The words in the usual letters, or in those of a brand, `gap` in front of where they are put. */
  const usual = (gap: number): ReactElement =>
    isBrandType(font) ? (
      <Suspense fallback={<WordsToCome />}>
        <InBrandType type={font}>{(face) => letters(gap, face ? font : undefined, face)}</InBrandType>
      </Suspense>
    ) : (
      letters(gap, font, null)
    )
  const letters = (gap: number, font: WordFont | undefined, face: BrandFace): ReactElement =>
    needsSystemFont(text, font) ? (
      <group ref={painted} position={[0, 0, gap]}>
        <SystemText
          text={text}
          fontSize={fontSize}
          bold={false}
          italic={false}
          font={font}
          color={paintedTint ?? color}
          opacity={1}
          maxWidth={PAINTED_MAX_WIDTH}
          anchorX="center"
          anchorY="middle"
          pickable={false}
          onSync={sync}
        />
      </group>
    ) : (
      // The text renderer suspends while its font loads; the rest of the connector must not wait for it.
      <WordsWhenRead font={wordFile(false, false, font, face)} asksAtOnce>
        <Text
          ref={glyphs}
          font={wordFile(false, false, font, face)}
          fontSize={fontSize}
          lineHeight={EDGE_LABEL.lineHeight}
          color={color}
          textAlign="center"
          anchorX="center"
          anchorY="middle"
          position={[0, 0, gap]}
          // Keeps the text in front of its plate at any viewing distance.
          depthOffset={-1}
          raycast={noRaycast}
          onSync={sync}
        >
          {text}
        </Text>
      </WordsWhenRead>
    )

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
      {pen === undefined ? (
        usual(TEXT_GAP)
      ) : (
        <group ref={penned} position={[0, 0, TEXT_GAP]}>
          <PresenceContext.Provider value={strength}>
            <PenLabel id={pen} text={text} fontSize={fontSize} font={font} color={paintedTint ?? color} onSync={sync}>
              {usual(0)}
            </PenLabel>
          </PresenceContext.Provider>
        </group>
      )}
    </group>
  )
}
