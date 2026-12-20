import { useFrame, useThree } from '@react-three/fiber'
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Vector3 } from 'three'
import type { Camera, Group, Object3D, PerspectiveCamera } from 'three'
import { noteDocBlocks } from '../../model/noteDocBlocks'
import type { RefObject } from 'react'
import type { Color, ID, NodeStyle, ShapeFont } from '../../model/types'
import { useUI } from '../../store/uiStore'
import { stageFrame } from '../factory/frame'
import { seenAcross } from '../names/nameRules'
import type { LabelBox } from '../nodes/labelLayout'
import { isTurned, labelHeading, textFacing } from '../nodes/labelView'
import { LabelText } from '../nodes/NodeLabel'
import type { LaidOutText } from '../nodes/NodeLabel'
import { fontVariant, lineHeightOf } from '../nodes/textFit'
import { cutPage } from './noteDocCut'
import { inPieces, pieceShares, rowInPieces } from './noteDocPieces'
import type { NotePiece, PieceShares } from './noteDocPieces'
import { noteDocRows, pageIsThin } from './noteDocRows'
import type { NoteDocRow } from './noteDocRows'

/**
 * The rows of a sticky note whose words are a small document. The one reader of marks is asked here, once for a
 * text and never for a frame: the rows are held for as long as the note's words and its font are the same.
 */
export function useNoteDocRows(label: string, font?: ShapeFont): NoteDocRow[] {
  return useMemo(() => noteDocRows(noteDocBlocks(label), font), [label, font])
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
  style: NodeStyle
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
  // The note's own cut is the ground of its document; a heading is bold on top of it.
  const cut = useMemo(() => (row.bold && !style.bold ? { ...style, bold: true } : style), [row.bold, style])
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
  style: NodeStyle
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
const eye = new Vector3()
const NONE_SAID: readonly (number | undefined)[] = []
const NO_PIECES: readonly number[] = []
/** The middle of a page and its four corners, in halves of its room. */
const SIGHTS = [
  [0, 0],
  [-1, -1],
  [1, -1],
  [-1, 1],
  [1, 1],
] as const

/** The one count of each stage of the texts that pieces make: every page with pieces asks that of the stage it is drawn on. */
const stageShares = new WeakMap<object, PieceShares<object>>()

function sharesOn(stage: object): PieceShares<object> {
  const known = stageShares.get(stage)
  if (known) return known
  const made = pieceShares<object>()
  stageShares.set(stage, made)
  return made
}

/** True where the middle of the page or a corner of its room is inside the picture. */
function inSight(page: Object3D, room: LabelBox, camera: Camera): boolean {
  return SIGHTS.some(([across, up]) => {
    const seen = page.localToWorld(seenPoint.set((across * room.maxWidth) / 2, (up * room.maxHeight) / 2, 0)).project(camera)
    return Math.abs(seen.x) <= 1 && Math.abs(seen.y) <= 1 && Math.abs(seen.z) <= 1
  })
}

/** How far the page is from the reader: from the eye of a camera that has one, else from the middle of the picture. */
function farOf(page: Object3D, camera: Camera): number {
  const middle = page.localToWorld(seenPoint.set(0, 0, 0))
  if ((camera as PerspectiveCamera).isPerspectiveCamera) return middle.distanceTo(camera.getWorldPosition(eye))
  middle.project(camera)
  return Math.hypot(middle.x, middle.y)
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
  style: NodeStyle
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
 */
export function NoteDocPage({ rows, room, style, color, opacity, turn, nodeId }: NoteDocPageProps) {
  const turner = useRef<Group>(null)
  const turned = useRef(false)
  const later = useRef<Group>(null)
  const thin = useRef(false)
  const stage = useThree((state) => state.scene)
  const shares = useMemo(() => sharesOn(stage), [stage])
  const [share, setShare] = useState(0)

  // What the drawn rows said of their heights, for these rows set this way: other rows, another width or another
  // cut of the font begin from the tables again.
  const set = `${style.fontSize}|${room.maxWidth}|${fontVariant(style.bold, style.italic)}|${style.font}`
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
  // A page that is gone, or whose rows have other pieces or none, asks for nothing until it is drawn again.
  useEffect(() => () => shares.release(turner), [shares, counts])
  useFrame(({ camera, invalidate }) => {
    const group = turner.current
    if (!group) return
    turned.current = turn !== null && isTurned(textFacing(turn, labelHeading()), turned.current)
    const angle = turned.current ? Math.PI : 0
    if (group.rotation.z !== angle) group.rotation.z = angle
    const rest = later.current
    if (!rest) return
    thin.current = pageIsThin(style.fontSize * pixelsAcrossLine(group, camera), thin.current)
    if (rest.visible === thin.current) rest.visible = !thin.current
    if (counts === NO_PIECES) return
    const inHand = nodeId !== undefined && useUI.getState().selection.nodeIds.includes(nodeId)
    const asks = !thin.current && inSight(group, room, camera) ? { counts, inHand, far: farOf(group, camera) } : null
    // The shares are made anew in the frame after a page asked otherwise: that frame is asked for.
    if (shares.claim(turner, asks)) invalidate()
    const now = shares.shareOf(turner)
    if (now !== share) setShare(now)
  })
  const made = inPieces(counts, share)
  const blocks = laid.map((one, place) => {
    const pieces = pieced[place]
    const block = { row: one.row, whole: one.whole, style, color, opacity, maxWidth, onHeight }
    return (
      <group key={place} position={[-maxWidth / 2, maxHeight / 2 - one.top, 0]}>
        {pieces ? <NoteDocWords key={numberOf(one.row)} {...block} pieces={pieces} asPieces={made[place] === true} /> : <NoteDocBlock {...block} />}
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
