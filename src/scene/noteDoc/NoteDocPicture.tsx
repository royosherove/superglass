import { useThree } from '@react-three/fiber'
import { memo, useMemo, useRef } from 'react'
import { PlaneGeometry } from 'three'
import type { MeshBasicMaterial } from 'three'
import { photoSaysNoSize } from '../../art/imageText'
import type { WordStyle } from '../../look/brandType'
import type { Color } from '../../model/types'
import { useUI } from '../../store/uiStore'
import { PICTURE_MISSING, PICTURE_TOO_LARGE, PICTURE_UNSIZED, PICTURES_WAIT } from '../../ui/explain/words'
import { noRaycast } from '../nodes/constants'
import { A_STICKY_NOTE, usePicture, usePictureComes } from '../nodes/imageTextures'
import type { LoadedImage } from '../nodes/imageTextures'
import { LabelText } from '../nodes/NodeLabel'
import { paintOpacity, usePresencePaint } from '../nodes/presence'
import { fontVariant, layoutText } from '../nodes/textFit'
import type { NotePicture } from './noteDocRows'

const UNIT_PLANE = new PlaneGeometry(1, 1)
/** How strong the plate is that keeps the room of a picture which is not drawn: a hint of the note's ink. */
export const PLATE_OPACITY = 0.12

interface PictureRoom {
  /** The room that the page gave the picture, from its top left. */
  width: number
  height: number
  /** The note's own style and ink: what the words of a picture that cannot be shown are set in. */
  style: WordStyle
  color: Color
  opacity: number
}

export interface NoteDocPictureProps extends PictureRoom {
  picture: NotePicture
  /** The page is in sight and near enough to be read, and the stage's count of pictures gave this one a texture: only then is it loaded, and it is given back when it is not. */
  loads: boolean
  /** The first picture of a near page that the stage's count left out: it says once what brings the pictures of its note. */
  waits: boolean
}

/** The size of a picture's face in its room: whole, in its own proportion, whatever its first bytes said of it. */
function faceIn(aspect: number, width: number, height: number): { across: number; down: number } {
  const across = Math.min(width, height * aspect)
  return { across, down: across / aspect }
}

/** The thinnest face of a picture that shows anything, as a part of the note's text size: thinner, it is a hairline. */
const THINNEST = 0.1
/** A side, in pixels, of the small copy on which a loaded picture is looked at for anything to see. */
const LOOK_SIDE = 16
/** A pixel of the small copy that is fainter than this, of 255, shows nothing. */
const FAINTEST = 8

/** True where every pixel of a small copy of the picture is see-through. A picture that the browser lends no canvas to look at is taken to show something. */
function isBlank(picture: CanvasImageSource): boolean {
  const copy = document.createElement('canvas')
  copy.width = LOOK_SIDE
  copy.height = LOOK_SIDE
  const pen = copy.getContext('2d', { willReadFrequently: true })
  if (!pen) return false
  pen.imageSmoothingQuality = 'high'
  pen.drawImage(picture, 0, 0, LOOK_SIDE, LOOK_SIDE)
  return pen.getImageData(0, 0, LOOK_SIDE, LOOK_SIDE).data.every((part, at) => at % 4 !== 3 || part < FAINTEST)
}

/**
 * True for a picture that loaded and shows nothing in its room: a hairline (one pixel by thousands), or one in
 * which nothing can be seen (a header over a body that holds no pixels, a picture cut short at its start).
 */
function showsNothing(image: LoadedImage, { width, height, style }: Pick<PictureRoom, 'width' | 'height' | 'style'>): boolean {
  const { across, down } = faceIn(image.aspect, width, height)
  return Math.min(across, down) < style.fontSize * THINNEST || isBlank(image.texture.image as CanvasImageSource)
}

/** What stands in the room of a picture: the picture whole, in its own proportion, or the plate that keeps the room. */
function PictureFace({ image, width, height, color, opacity }: Omit<PictureRoom, 'style'> & { image: LoadedImage | null }) {
  const face = useRef<MeshBasicMaterial>(null)
  // A picture may have see-through parts of its own: it is blended over the note.
  usePresencePaint((presence) => paintOpacity(face.current, opacity * presence * (image ? 1 : PLATE_OPACITY), true))
  // The picture is never stretched and never cut.
  const { across, down } = image ? faceIn(image.aspect, width, height) : { across: width, down: height }
  return (
    <mesh name="note-picture" geometry={UNIT_PLANE} position={[across / 2, -down / 2, 0]} scale={[across, down, 1]} raycast={noRaycast}>
      {/* A new material where the picture comes: whether it has a map is compiled into its shader. */}
      <meshBasicMaterial
        key={image ? 'picture' : 'plate'}
        ref={face}
        map={image?.texture ?? null}
        color={image ? '#ffffff' : color}
        toneMapped={false}
        transparent
        polygonOffset
        polygonOffsetFactor={-2}
        polygonOffsetUnits={-2}
      />
    </mesh>
  )
}

/** True where the room holds these words in the note's own text, no word of them wider than it. */
function holds({ width, height, style }: PictureRoom, words: string): boolean {
  const said = layoutText(words, style.fontSize, width, fontVariant(style.bold, style.italic), style.font)
  return said.height <= height && said.wideWords === 0
}

/** The plate that keeps the room of a picture which is not drawn, and what is said of it there, where the room holds the sentence. */
function Plate({ says, ...room }: PictureRoom & { says: string | null }) {
  const { width, style, color, opacity } = room
  return (
    <>
      <PictureFace {...room} image={null} />
      {says !== null && holds(room, says) && (
        <LabelText text={says} style={style} fontSize={style.fontSize} color={color} opacity={opacity} maxWidth={width} anchorX="left" anchorY="top" pickable={false} />
      )}
    </>
  )
}

/**
 * A picture that is asked of the one table of textures. A piece of its own, there only while its page is near
 * and has its share: what it holds of a texture goes with it, so a texture that was given back is never drawn again.
 */
function LoadedPicture({ picture, ...room }: PictureRoom & { picture: NotePicture }) {
  const state = usePicture(picture.src, A_STICKY_NOTE)
  usePictureComes(useThree((stage) => stage.scene), state.status === 'loading')
  const { image } = state
  const { width, height, style } = room
  // Looked at once a texture, in the room that the page gave it.
  const nothing = useMemo(() => image !== null && showsNothing(image, { width, height, style }), [image, width, height, style])
  // A photo that says no size is held and not handed to the browser: it is not missing, and a person can cure it.
  const unsized = useMemo(() => photoSaysNoSize(picture.src), [picture.src])
  if (state.status === 'loading' || (state.status === 'ready' && !nothing)) return <PictureFace {...room} image={image} />
  return <Plate {...room} says={state.status === 'over-full' ? PICTURE_TOO_LARGE : unsized ? PICTURE_UNSIZED : PICTURE_MISSING} />
}

/**
 * One picture of a note's document, in the plane of its page, from the top left of its room. The texture is the
 * one that a picture shape of the same address has (`usePicture`): made once however many notes show the
 * picture, and given back when the last of them is gone, far or without its share of the stage's count.
 *
 * While the picture is not there (the page is far or has no share, or it still loads) its room is a faint plate,
 * so the page keeps its lines. A picture that the browser cannot read, or reads as one that shows nothing, leaves
 * the plate and says that it is missing, one that is held and not handed to the browser because its first bytes
 * say no size what a person can do about it, and one
 * that it reads as more pixels than a note draws, whatever its first bytes said, that it is too large to draw:
 * where the room holds the sentence. What a waiting picture says is for a person at the stage, who can zoom in:
 * a picture or a video that is taken of the stage holds the bare plate alone.
 */
export const NoteDocPicture = memo(function NoteDocPicture({ loads, waits, picture, ...room }: NoteDocPictureProps) {
  const taken = useUI((state) => state.exporting)
  return loads ? <LoadedPicture picture={picture} {...room} /> : <Plate {...room} says={waits && !taken ? PICTURES_WAIT : null} />
})
