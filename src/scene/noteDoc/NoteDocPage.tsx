import { useFrame, useThree } from '@react-three/fiber'
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Frustum, Matrix4, Sphere, Vector3 } from 'three'
import type { Camera, Group, Object3D } from 'three'
import { noteDocBlocks } from '../../model/noteDocBlocks'
import type { RefObject } from 'react'
import { fontKey } from '../../look/brandType'
import type { WordFont, WordStyle } from '../../look/brandType'
import type { Color, ID } from '../../model/types'
import { useUI } from '../../store/uiStore'
import { stageFrame } from '../factory/frame'
import { seenAcross } from '../names/nameRules'
import type { LabelBox } from '../nodes/labelLayout'
import { isTurned, labelHeading, textFacing } from '../nodes/labelView'
import { usePictureComes } from '../nodes/imageTextures'
import { LabelText } from '../nodes/NodeLabel'
import type { LaidOutText } from '../nodes/NodeLabel'
import { fontVariant, lineHeightOf } from '../nodes/textFit'
import { farOf } from './farOfReader'
import { cutPage, fontOf, pictureRoom } from './noteDocCut'
import { NoteDocPicture } from './NoteDocPicture'
import { inPieces, pieceShares, rowInPieces } from './noteDocPieces'
import type { NotePiece } from './noteDocPieces'
import { noteDocRows, pageIsThin, PICTURES_FLOOR, SIGHT_MARGIN } from './noteDocRows'
import type { NoteDocRow } from './noteDocRows'
import { countOfStages } from './noteDocShares'
import { PICTURES_ON_STAGE, pictureShares } from './notePictureShares'
import { useLeavesBare } from './picturesLeftBare'

/**
 * The rows of a sticky note whose words are a small document, with the note's `pictures` in hand: a line that
 * names one of them is that picture. The one reader of marks is asked here, once for a text and never for a
 * frame: the rows are held for as long as the note's words, its font and its pictures are the same.
 */
export function useNoteDocRows(label: string, font?: WordFont, pictures?: readonly string[]): NoteDocRow[] {
  return useMemo(() => noteDocRows(noteDocBlocks(label, pictures), font), [label, font, pictures])
}

/**
 * True until the drawing that asks is gone, and `onGone` is told when it goes: a text that says it is laid out
 * after that says it to no one.
 */
function useStillHere(onGone?: () => void): RefObject<boolean> {
  const here = useRef(true)
  useEffect(() => {
    here.current = true
    return () => {
      here.current = false
      onGone?.()
    }
  }, [onGone])
  return here
}

interface NoteDocBlockProps {
  row: NoteDocRow
  /** Which row of the document the block is, where it is that row whole; a block that is cut says no height. */
  whole: number | undefined
  style: WordStyle
  color: Color
  opacity: number
  maxWidth: number
  /** Told how high the block came out, once it is drawn. */
  onHeight: (index: number, height: number) => void
  /** Told that the text is laid out, and that it is gone: by a row that has pieces as well. */
  onLaid?: () => void
  onGone?: () => void
}

/** One block: one text through the label's own text, which paints what the label font lacks and never fetches a font. */
const NoteDocBlock = memo(function NoteDocBlock({ row, whole, style, color, opacity, maxWidth, onHeight, onLaid, onGone }: NoteDocBlockProps) {
  // The note's own cut is the ground of its document; a heading is bold on top of it, and a block of code is in its own font.
  const bold = row.bold || style.bold
  const font = fontOf(row, style)
  const cut = useMemo(() => (bold === style.bold && font === style.font ? style : { ...style, bold, font }), [bold, font, style])
  const here = useStillHere(onGone)
  const onSync = useCallback(
    (text: LaidOutText) => {
      const bounds = text.textRenderInfo?.blockBounds
      if (bounds && whole !== undefined) onHeight(whole, bounds[3] - bounds[1])
      if (here.current) onLaid?.()
    },
    [whole, onHeight, onLaid, here],
  )
  return (
    <LabelText
      text={row.text}
      style={cut}
      fontSize={style.fontSize * row.scale}
      color={color}
      opacity={opacity}
      maxWidth={maxWidth}
      anchorX="left"
      anchorY="top"
      // The words lie on the note's body: pointing at them is pointing at the note.
      pickable={false}
      onSync={onSync}
    />
  )
})

interface NoteDocPiecesProps {
  row: NoteDocRow
  pieces: readonly NotePiece[]
  style: WordStyle
  color: Color
  opacity: number
  /** Told that every piece is laid out, and that the pieces are gone. */
  onLaid: () => void
  onGone: () => void
}

/** One block as its pieces: a text a piece, each in its own cut of the font, where the tables of the fonts put it. */
const NoteDocPieces = memo(function NoteDocPieces({ row, pieces, style, color, opacity, onLaid, onGone }: NoteDocPiecesProps) {
  const size = style.fontSize * row.scale
  const line = lineHeightOf(row.text, style.font) * size
  const cuts = useMemo(() => pieces.map(({ bold, italic, font }) => ({ ...style, bold, italic, font })), [pieces, style])
  const here = useStillHere(onGone)
  const says = useMemo(() => {
    const laid = new Set<NotePiece>()
    return pieces.map((piece) => () => {
      laid.add(piece)
      if (laid.size === pieces.length && here.current) onLaid()
    })
  }, [pieces, onLaid, here])
  return pieces.map((piece, at) => (
    <group key={at} position={[piece.x * size, -piece.line * line - piece.drop * size, 0]}>
      {/* A piece is one line: its room across was taken where the row was set. */}
      <LabelText
        text={piece.text}
        style={cuts[at]}
        fontSize={size * piece.size}
        color={color}
        opacity={opacity}
        maxWidth={Infinity}
        anchorX="left"
        anchorY="top"
        pickable={false}
        onSync={says[at]}
      />
    </group>
  ))
})

interface NoteDocWordsProps extends Omit<NoteDocBlockProps, 'onLaid' | 'onGone'> {
  pieces: readonly NotePiece[]
  /** The stage gave the row its pieces: it is drawn as them. */
  asPieces: boolean
}

type Drawing = 'text' | 'pieces'

/**
 * A row that has pieces, as it is drawn: one text, or its pieces where the stage gave them. The drawing that is
 * asked for is laid out out of sight, and the other stays until it is: the row never stands empty between the two.
 */
const NoteDocWords = memo(function NoteDocWords({ pieces, asPieces, ...block }: NoteDocWordsProps) {
  // Which of the two drawings is on the stage and has said that it is laid out.
  const [laid, setLaid] = useState({ text: false, pieces: false })
  const say = useCallback((drawing: Drawing, isLaid: boolean) => setLaid((was) => (was[drawing] === isLaid ? was : { ...was, [drawing]: isLaid })), [])
  const textLaid = useCallback(() => say('text', true), [say])
  const textGone = useCallback(() => say('text', false), [say])
  const piecesLaid = useCallback(() => say('pieces', true), [say])
  const piecesGone = useCallback(() => say('pieces', false), [say])
  const inPieces = asPieces ? laid.pieces : laid.pieces && !laid.text
  return (
    <>
      {(!asPieces || !laid.pieces) && (
        <group visible={!inPieces}>
          <NoteDocBlock {...block} onLaid={textLaid} onGone={textGone} />
        </group>
      )}
      {(asPieces || inPieces) && (
        <group visible={inPieces}>
          <NoteDocPieces row={block.row} pieces={pieces} style={block.style} color={block.color} opacity={block.opacity} onLaid={piecesLaid} onGone={piecesGone} />
        </group>
      )}
    </>
  )
})

/** A number for each row with pieces: a row of other words, or set otherwise, is drawn anew. */
const rowNumbers = new WeakMap<NoteDocRow, number>()
let rowsNumbered = 0

function numberOf(row: NoteDocRow): number {
  const known = rowNumbers.get(row)
  if (known !== undefined) return known
  rowNumbers.set(row, ++rowsNumbered)
  return rowsNumbered
}

const seenPoint = new Vector3()
const NONE_SAID: readonly (number | undefined)[] = []
const NO_PIECES: readonly number[] = []
const view = new Frustum()
const seenBy = new Matrix4()
const ball = new Sphere()

/** The count of the texts that pieces make. */
const piecesOn = countOfStages(() => pieceShares<object>())
/** The count of the pictures that hold a texture. */
const picturesOn = countOfStages(() => pictureShares<object>(PICTURES_ON_STAGE))

/**
 * True where any of the page may be inside the picture: the ball about its room reaches into what the camera
 * sees. A page that is larger than the picture is in sight though neither its middle nor a corner of it is.
 * `reach`: how many times as far as its room the ball reaches.
 */
function inSight(page: Object3D, room: LabelBox, camera: Camera, reach = 1): boolean {
  view.setFromProjectionMatrix(seenBy.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse))
  page.localToWorld(ball.center.set(0, 0, 0))
  ball.radius = page.localToWorld(seenPoint.set(room.maxWidth / 2, room.maxHeight / 2, 0)).distanceTo(ball.center) * reach
  return view.intersectsSphere(ball)
}

/**
 * How many pixels of the stage one unit between two lines of the page takes, as the screen shows it: across the
 * line, so a page that lies flat and is seen at a slant counts squashed, as a shape's name does (`seenAcross`).
 */
function pixelsAcrossLine(page: Object3D, camera: Camera): number {
  page.updateWorldMatrix(true, false)
  const seen = (x: number, y: number): { x: number; y: number } => {
    page.localToWorld(seenPoint.set(x, y, 0)).project(camera)
    return { x: (seenPoint.x * stageFrame.width) / 2, y: (seenPoint.y * stageFrame.height) / 2 }
  }
  const middle = seen(0, 0)
  const along = seen(1, 0)
  const up = seen(0, 1)
  return seenAcross({ x: along.x - middle.x, y: along.y - middle.y }, { x: up.x - middle.x, y: up.y - middle.y })
}

export interface NoteDocPageProps {
  rows: readonly NoteDocRow[]
  /** The room on the note's face. The page begins at its top left and is as wide as it; its middle is this group's origin. */
  room: LabelBox
  /** The note's own style: its text size, cut and font are the ground of the whole document. */
  style: WordStyle
  color: Color
  opacity: number
  /** The note's turn about the vertical in the 3D view; null in the flat view, where a page never turns. */
  turn: number | null
  /** The note whose page this is: the note in hand is asked by it. */
  nodeId?: ID
}

/**
 * A note's document as a page, standing in its own XY plane about the middle of the note's room: a block a
 * text, set from the top left, one under the other by what each drawn text says of its size (the label font's
 * tables until it has said it: they know neither kerning nor the system's fonts).
 *
 * The note keeps its size: a document that is longer than the room is its rows that fit and three dots
 * (`cutPage`), and no text is made for what is left out.
 *
 * Seen from the note's far side the page turns half round as ONE page about the middle of the room, so the
 * blocks keep their order down the page (a block that turned about its own middle would stay in its place and
 * the page would read from its foot).
 *
 * A text costs a frame what it costs whatever its length, and a document is many: from so far that its lines
 * are hairlines (`pageIsThin`) the page draws its first block alone, which is what a plain note costs.
 *
 * Strong, slanted and code words inside a line are pieces of their row, a text each (`rowInPieces`), on the
 * pages that the stage's count gives a share: the note in hand, then the pages nearest the reader. A page that
 * is thin or out of sight asks for none, and a row without its share is one text with the same line breaks.
 *
 * A picture of the note stands in a room of its own between the rows (`pictureRoom`), smaller with every other
 * picture of the page where one would have no room (`LaidRow.by`). It is loaded only while
 * the page is in sight and not thin and the stage's count of pictures gives it a share (`pictureShares`: the
 * note in hand, then the pages nearest the reader), and given back when it is not (`NoteDocPicture`): a margin
 * past each of the two edges, so a page that crosses one and comes back loads nothing a second time. The first
 * picture that a near page may not load says once what brings the pictures of the note.
 */
export function NoteDocPage({ rows, room, style, color, opacity, turn, nodeId }: NoteDocPageProps) {
  const turner = useRef<Group>(null)
  const turned = useRef(false)
  const later = useRef<Group>(null)
  const thin = useRef(false)
  const stage = useThree((state) => state.scene)
  const shares = useMemo(() => piecesOn(stage), [stage])
  const [share, setShare] = useState(0)
  const pictureCount = useMemo(() => picturesOn(stage), [stage])
  // How many of its pictures the page may load, from its top, as the stage's count told it; null while the page is
  // out of sight or thin, and until the count has answered: said only by a page that has a picture.
  const [loads, setLoads] = useState<number | null>(null)
  const askedForPictures = useRef(false)
  // Whether the page, in its last frame, asked for no picture: it was out of sight or thin. Not known before its first frame.
  const [asksNone, setAsksNone] = useState(false)

  // What the drawn rows said of their heights, for these rows set this way: other rows, another width or another
  // cut of the font begin from the tables again.
  const set = `${style.fontSize}|${room.maxWidth}|${fontVariant(style.bold, style.italic)}|${fontKey(style.font)}`
  const [drawn, setDrawn] = useState<{ rows: readonly NoteDocRow[]; set: string; heights: readonly (number | undefined)[] }>({ rows, set, heights: NONE_SAID })
  const onHeight = useCallback(
    (whole: number, height: number) =>
      setDrawn((was) => {
        const heights = was.rows === rows && was.set === set ? was.heights : NONE_SAID
        // The same answer again changes nothing, so it causes no render.
        if (heights[whole] === height) return was
        const next = heights.slice()
        next[whole] = height
        return { rows, set, heights: next }
      }),
    [rows, set],
  )
  const said = drawn.rows === rows && drawn.set === set ? drawn.heights : NONE_SAID
  const { maxWidth, maxHeight } = room
  // The rows as the page sets them stay the same rows while what sets them is the same: a colour changes none.
  const { fontSize, bold, italic, font } = style
  const pageRows = useMemo(() => rows.map((row) => rowInPieces(row, { fontSize, bold, italic, font }, maxWidth)), [rows, fontSize, bold, italic, font, maxWidth])
  const laid = useMemo(() => cutPage(pageRows, { maxWidth, maxHeight }, style, said), [pageRows, maxWidth, maxHeight, style, said])
  // Only a row that is laid whole, with the words it was set with, has its pieces.
  const pieced = useMemo(() => laid.map((one) => (one.whole !== undefined && one.row === pageRows[one.whole] ? pageRows[one.whole].pieces : undefined)), [laid, pageRows])
  const counts = useMemo(() => (pieced.some((pieces) => pieces !== undefined) ? pieced.map((pieces) => pieces?.length ?? 0) : NO_PIECES), [pieced])
  // Which of the page's pictures each row is, from the top: -1 for a row of words.
  const pictureAt = useMemo(() => laid.map((one, place) => (one.row.picture === undefined ? -1 : laid.slice(0, place).filter((above) => above.row.picture !== undefined).length)), [laid])
  const pictures = useMemo(() => pictureAt.filter((at) => at >= 0).length, [pictureAt])
  // The pictures that the count left out of a near page are bare plates: a picture taken of the stage is told how many.
  useLeavesBare(nodeId, loads === null ? 0 : pictures - loads)
  // A page with pictures that has not been drawn yet, or has asked the count and is not answered: its pictures come.
  usePictureComes(stage, pictures > 0 && loads === null && !asksNone)
  // A page that is gone, or whose rows have other pieces or none, asks for nothing until it is drawn again.
  useEffect(() => () => shares.release(turner), [shares, counts])
  // A page that lays other pictures keeps its share until the count has answered what it asks then: no picture is
  // given back in between.
  useEffect(() => () => pictureCount.release(turner), [pictureCount])
  useFrame(({ camera, invalidate }) => {
    const group = turner.current
    if (!group) return
    turned.current = turn !== null && isTurned(textFacing(turn, labelHeading()), turned.current)
    const angle = turned.current ? Math.PI : 0
    if (group.rotation.z !== angle) group.rotation.z = angle
    const rest = later.current
    if (!rest) return
    const lineHigh = style.fontSize * pixelsAcrossLine(group, camera)
    thin.current = pageIsThin(lineHigh, thin.current)
    if (rest.visible === thin.current) rest.visible = !thin.current
    if (counts === NO_PIECES && pictures === 0) return
    const nearNow = !thin.current && inSight(group, room, camera)
    const inHand = nodeId !== undefined && useUI.getState().selection.nodeIds.includes(nodeId)
    const where = { inHand, far: farOf(group, camera) }
    if (pictures > 0) {
      // A page that holds pictures keeps them a margin under the floor of a line and past the edge of what is seen:
      // one that crosses an edge and comes back hands nothing to the browser twice.
      const stays = nearNow || (askedForPictures.current && lineHigh >= PICTURES_FLOOR && inSight(group, room, camera, SIGHT_MARGIN))
      // The count answers a page in the frame after it first asked: until then the page loads nothing.
      const answered = stays && askedForPictures.current
      askedForPictures.current = stays
      if (asksNone === stays) setAsksNone(!stays)
      if (pictureCount.claim(turner, stays ? { ...where, count: pictures, weight: 1 } : null)) invalidate()
      const loadsNow = answered ? pictureCount.shareOf(turner) : stays ? loads : null
      if (loadsNow !== loads) setLoads(loadsNow)
    }
    if (counts === NO_PIECES) return
    // The shares are made anew in the frame after a page asked otherwise: that frame is asked for.
    if (shares.claim(turner, nearNow ? { ...where, counts } : null)) invalidate()
    const now = shares.shareOf(turner)
    if (now !== share) setShare(now)
  })
  const made = inPieces(counts, share)
  const blocks = laid.map((one, place) => {
    const pieces = pieced[place]
    const { picture } = one.row
    const nth = pictureAt[place]
    const block = { row: one.row, whole: one.whole, style, color, opacity, maxWidth, onHeight }
    return (
      <group key={place} position={[-maxWidth / 2, maxHeight / 2 - one.top, 0]}>
        {picture ? (
          <NoteDocPicture picture={picture} {...pictureRoom(picture, fontSize, maxWidth, one.by)} loads={loads !== null && nth < loads} waits={nth === loads} style={style} color={color} opacity={opacity} />
        ) : pieces ? (
          <NoteDocWords key={numberOf(one.row)} {...block} pieces={pieces} asPieces={made[place] === true} />
        ) : (
          <NoteDocBlock {...block} />
        )}
      </group>
    )
  })
  return (
    <group ref={turner}>
      {blocks[0]}
      <group ref={later}>{blocks.slice(1)}</group>
    </group>
  )
}
