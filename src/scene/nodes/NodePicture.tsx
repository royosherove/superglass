import { Text } from '@react-three/drei'
import { useThree } from '@react-three/fiber'
import { memo, useEffect, useMemo, useRef } from 'react'
import { PlaneGeometry } from 'three'
import type { Group, MeshBasicMaterial, MeshStandardMaterial } from 'three'
import { NOT_DRAWN_BECAUSE } from '../../art/drawn'
import { ON_A_SLAB } from '../../art/imageText'
import { topFaceInset } from '../../geometry/shapes3d'
import { glyphTexture } from '../../glyphs/texture'
import { inkFor } from '../../model/colors'
import type { Color, ID, Size3 } from '../../model/types'
import { useUI } from '../../store/uiStore'
import { PICTURE_WAITS } from '../../ui/explain/words'
import { invalidate } from '../bridge'
import { labelFont } from '../fonts'
import { useLeavesBare } from '../noteDoc/picturesLeftBare'
import { noRaycast } from './constants'
import { AN_IMAGE_SHAPE, mayBeHanded, usePicture, usePictureComes } from './imageTextures'
import type { LoadedImage } from './imageTextures'
import { displayText, needsSystemFont } from './labelText'
import { paintOpacity, usePresencePaint } from './presence'
import { useDrawingTurn, useShapePictureShare } from './shapePictureShare'
import { SystemText } from './systemText'
import { WordsWhenRead } from './WordsWhenRead'

const UNIT_PLANE = new PlaneGeometry(1, 1)
/** Lying on the slab with the top of the picture toward north (−Z), so it is upright seen from above. */
const FACE_UP: [number, number, number] = [-Math.PI / 2, 0, 0]
/** Space between the picture and the rounded edge of its slab: a thin frame in the slab's fill colour. */
const MARGIN = 0.6
/** How far the picture is raised above the slab's top face. */
const LIFT = 0.15
/** How strong the mark of a missing picture is: a quiet note on the slab, not a picture of its own. */
const MISSING_OPACITY = 0.55
const NOT_DRAWN = ON_A_SLAB.notDrawn
/** What the mark says. A picture that the one place did not draw for a reason of its own says the reason. */
const MISSING_TEXT = {
  missing: 'Picture missing',
  failed: ON_A_SLAB.notShown,
  'over-full': NOT_DRAWN,
  'too-slow': `${NOT_DRAWN}: ${NOT_DRAWN_BECAUSE['too-slow']}`,
  'no-room': `${NOT_DRAWN}: ${NOT_DRAWN_BECAUSE['no-room']}`,
} as const

export interface NodePictureProps {
  /** Data URL of the picture. */
  src: string | undefined
  /** What the shape says of the file it shows: in the place of a picture that is not there, or lying on the one that stands in. */
  says?: string
  size: Size3
  /** The slab's colour: what the mark of a missing picture is read against. */
  fill: Color
  /** 1, or less when the shape is dimmed or translucent. */
  opacity: number
  /** The shape, where it is one of the drawing: the shape in a person's hand is given its picture first. */
  nodeId?: ID
}

/** Words that lie on a picture are read against anything it shows: white, on a dark band along its lower edge. */
const NOTE = { ink: '#ffffff', band: '#000000', bandOpacity: 0.62 } as const

/** What a missing picture's text object exposes that the mark sets directly. */
interface TextObject {
  fillOpacity: number
}

interface MissingWordsProps {
  text: string
  fontSize: number
  color: Color
  /** As for the frame above the words: 1, or less when the shape is dimmed or translucent. */
  opacity: number
  maxWidth: number
  position: [number, number, number]
  /** How strong the words are at their fullest: a quiet note on a bare slab, unless they lie on a picture's band. */
  strength?: number
}

/** The font's file that draws these words; null where the label font cannot, and they are painted with the system's fonts. */
function wordsFont(text: string): string | null {
  return needsSystemFont(displayText(text)) ? null : labelFont(false, false)
}

/**
 * The words of the mark. The text renderer suspends while the label font loads, so the words are there later
 * than the frame above them, and they set their own strength when they are: painted by the mark around them,
 * which was done painting by then, the words of a file that had just been opened stayed at full strength.
 *
 * The words may hold a file's name, and with it what the label font cannot draw (an arrow, Hebrew, Chinese):
 * they are painted with the system's fonts then, as a shape's name is. The text renderer would fetch a font
 * for them from a public server, and where it cannot, draw no words here again.
 */
function MissingWords({ text, fontSize, color, opacity, maxWidth, position, strength = MISSING_OPACITY }: MissingWordsProps) {
  const words = useRef<TextObject>(null)
  usePresencePaint((presence) => {
    if (words.current) words.current.fillOpacity = opacity * presence * strength
  })
  const shown = displayText(text)
  const font = wordsFont(text)
  if (font === null) {
    return (
      <group position={position} rotation={FACE_UP}>
        <SystemText text={shown} fontSize={fontSize} bold={false} italic={false} color={color} opacity={opacity * strength} maxWidth={maxWidth} anchorX="center" anchorY="top" pickable={false} />
      </group>
    )
  }
  return (
    <Text
      ref={words}
      font={font}
      fontSize={fontSize}
      color={color}
      maxWidth={maxWidth}
      textAlign="center"
      anchorX="center"
      anchorY="top"
      depthOffset={-1}
      position={position}
      rotation={FACE_UP}
      raycast={noRaycast}
    >
      {shown}
    </Text>
  )
}

interface PictureNoteProps {
  text: string
  fontSize: number
  opacity: number
  /** The picture the note lies on, as it is drawn on the slab. */
  width: number
  depth: number
  y: number
}

/**
 * What a picture that stands in for a file says of it ("File not here"), on a dark band along its lower
 * edge. Without it a small picture looks like the whole one.
 */
export function PictureNote({ text, fontSize, opacity, width, depth, y }: PictureNoteProps) {
  const band = useRef<MeshBasicMaterial>(null)
  usePresencePaint((presence) => {
    const shown = opacity * presence * NOTE.bandOpacity
    if (band.current && band.current.opacity !== shown) band.current.opacity = shown
  })
  const height = Math.min(depth, fontSize * 2.2)
  const z = (depth - height) / 2
  return (
    <>
      <mesh geometry={UNIT_PLANE} position={[0, y, z]} rotation={FACE_UP} scale={[width, height, 1]} raycast={noRaycast}>
        <meshBasicMaterial ref={band} color={NOTE.band} transparent depthWrite={false} polygonOffset polygonOffsetFactor={-3} polygonOffsetUnits={-3} />
      </mesh>
      {/* The words wait for the label font; the picture must not wait with them. */}
      <WordsWhenRead font={wordsFont(text)} asksAtOnce>
        <MissingWords text={text} fontSize={fontSize} color={NOTE.ink} opacity={opacity} maxWidth={width - 8} position={[0, y + LIFT, z - fontSize * 0.62]} strength={1} />
      </WordsWhenRead>
    </>
  )
}

/**
 * The mark on an image shape that has no picture to show: a picture frame and a few words, in the ink that
 * reads on the slab. Without it such a shape is a bare slab, which cannot be told from an empty box.
 */
function MissingPicture({ size, fill, opacity, status, says }: { size: Size3; fill: Color; opacity: number; status: keyof typeof MISSING_TEXT; says: string | undefined }) {
  const ink = inkFor(fill)
  const glyph = glyphTexture('image', ink, invalidate)
  const material = useRef<MeshBasicMaterial>(null)
  usePresencePaint((presence) => {
    const shown = opacity * presence * MISSING_OPACITY
    if (material.current && material.current.opacity !== shown) material.current.opacity = shown
  })
  const room = Math.min(size.width, size.depth)
  const side = Math.min(48, room * 0.36)
  const fontSize = Math.min(13, size.width / 11)
  // The words go under the frame when the slab has room for both; a small slab gets the frame alone.
  const worded = fontSize >= 5 && size.depth >= side + fontSize * 3.2
  const y = size.height + LIFT
  const words = status === 'missing' ? (says ?? MISSING_TEXT.missing) : MISSING_TEXT[status]
  return (
    <>
      {glyph && (
        <mesh geometry={UNIT_PLANE} position={[0, y, worded ? -fontSize * 0.8 : 0]} rotation={FACE_UP} scale={[side, side, 1]} raycast={noRaycast}>
          <meshBasicMaterial ref={material} map={glyph} transparent depthWrite={false} polygonOffset polygonOffsetFactor={-2} polygonOffsetUnits={-2} />
        </mesh>
      )}
      {worded && (
        // The words wait for the label font; the frame, and the rest of the shape, must not wait with them.
        <WordsWhenRead font={wordsFont(words)} asksAtOnce>
          <MissingWords
            text={words}
            fontSize={fontSize}
            color={ink}
            opacity={opacity}
            maxWidth={size.width - 16}
            position={[0, y, side / 2 - fontSize * 0.4]}
          />
        </WordsWhenRead>
      )}
    </>
  )
}

/**
 * What a shape says while its picture waits for its share of the pixels that the stage holds: one sentence on
 * the bare slab, where the slab has room for it. The sentence is for a person at the stage, who can zoom in: a
 * picture or a video that is taken of the stage holds the bare slab alone, and is told that it does.
 */
function WaitingPicture({ nodeId, size, fill, opacity }: Pick<NodePictureProps, 'nodeId' | 'size' | 'fill' | 'opacity'>) {
  const taken = useUI((state) => state.exporting)
  useLeavesBare(nodeId, 1)
  const fontSize = Math.min(13, size.width / 11)
  if (taken || fontSize < 5 || size.depth < fontSize * 3.2) return null
  return (
    <WordsWhenRead font={wordsFont(PICTURE_WAITS)} asksAtOnce>
      <MissingWords text={PICTURE_WAITS} fontSize={fontSize} color={inkFor(fill)} opacity={opacity} maxWidth={size.width - 16} position={[0, size.height + LIFT, -fontSize * 0.6]} />
    </WordsWhenRead>
  )
}

/** The pixels of a picture as the card is handed it. */
function pixelsOf({ texture }: LoadedImage): number {
  const { width, height } = texture.image as { width: number; height: number }
  return width * height
}

interface HeldPictureProps extends Omit<NodePictureProps, 'nodeId'> {
  /** The pixels that the shape may hold of what its stage holds; none said where the shape asks for no share. */
  within?: number
  /** Hears the pixels that the card is handed, once the picture has loaded. */
  onWeighed?: (pixels: number) => void
}

/**
 * The picture as the table of textures holds it for the shape. One that has loaded heavier than the shape's
 * share is not drawn, so the card is never handed it: the shape says its weight and waits for its answer. One
 * that is within it is drawn at its turn: a stage draws few new pictures in one frame (`useDrawingTurn`).
 */
function HeldPicture({ src, says, size, fill, opacity, within, onWeighed }: HeldPictureProps) {
  const picture = usePicture(src, AN_IMAGE_SHAPE)
  const material = useRef<MeshStandardMaterial>(null)
  // JPEGs cannot be transparent; anything else might be, and is blended over the slab.
  const mayHaveGaps = !src?.startsWith('data:image/jpeg')
  usePresencePaint((presence) => paintOpacity(material.current, opacity * presence, mayHaveGaps))
  const pixels = picture.status === 'ready' ? pixelsOf(picture.image) : null
  useEffect(() => {
    if (pixels !== null) onWeighed?.(pixels)
  }, [pixels, onWeighed])
  const fits = pixels !== null && (within === undefined || pixels <= within)
  const turn = useDrawingTurn(fits ? pixels : null)
  usePictureComes(useThree((state) => state.scene), picture.status === 'loading' || (fits && !turn))
  if (picture.status === 'loading' || (pixels !== null && !turn)) return null
  if (picture.status !== 'ready') return <MissingPicture size={size} fill={fill} opacity={opacity} status={picture.status} says={says} />
  const { image } = picture
  const inset = topFaceInset(size) + MARGIN
  const roomWidth = Math.max(1, size.width - inset * 2)
  const roomDepth = Math.max(1, size.depth - inset * 2)
  const depth = Math.min(roomDepth, roomWidth / image.aspect)
  const width = depth * image.aspect
  return (
    <>
      <mesh geometry={UNIT_PLANE} position={[0, size.height + LIFT, 0]} rotation={FACE_UP} scale={[width, depth, 1]} receiveShadow raycast={noRaycast}>
        <meshStandardMaterial ref={material} map={image.texture} roughness={0.8} metalness={0} polygonOffset polygonOffsetFactor={-2} polygonOffsetUnits={-2} />
      </mesh>
      {says !== undefined && <PictureNote text={says} fontSize={Math.min(13, size.width / 11)} opacity={opacity} width={width} depth={depth} y={size.height + LIFT * 2} />}
    </>
  )
}

/**
 * The picture of an image shape, lying on its slab. The whole picture is always shown at its own
 * proportions: if the footprint has been dragged to another shape the picture is fitted inside it, never
 * stretched or cropped, and the slab's fill shows around it (and through a picture's transparent parts).
 * A shape whose picture is missing, cannot be read or is not handed to the browser says so on its slab. A
 * picture that may be drawn holds its texture only while the stage gives the shape its share of the pixels that
 * its pictures hold at once (`useShapePictureShare`): without it the slab says that the picture waits.
 */
export const NodePicture = memo(function NodePicture({ nodeId, ...shown }: NodePictureProps) {
  const place = useRef<Group>(null)
  const drawable = useMemo(() => (shown.src && mayBeHanded(shown.src, AN_IMAGE_SHAPE) ? shown.src : undefined), [shown.src])
  const { share, weightKnown, weighed } = useShapePictureShare(drawable, nodeId, place)
  usePictureComes(useThree((state) => state.scene), drawable !== undefined && share === null)
  return (
    <group ref={place}>
      {drawable === undefined ? (
        <HeldPicture {...shown} />
      ) : share === 0 ? (
        // A picture whose weight is not known yet waits for its turn to load: zooming in would not bring it sooner.
        weightKnown && <WaitingPicture {...shown} nodeId={nodeId} />
      ) : (
        share !== null && <HeldPicture {...shown} within={share} onWeighed={weighed} />
      )}
    </group>
  )
})
