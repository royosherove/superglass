import { useFrame } from '@react-three/fiber'
import { memo, useCallback, useMemo, useRef, useState } from 'react'
import { Vector3 } from 'three'
import type { Camera, Group, Object3D } from 'three'
import { noteDocBlocks } from '../../model/noteDocBlocks'
import type { Color, NodeStyle, ShapeFont } from '../../model/types'
import { stageFrame } from '../factory/frame'
import { seenAcross } from '../names/nameRules'
import type { LabelBox } from '../nodes/labelLayout'
import { isTurned, labelHeading, textFacing } from '../nodes/labelView'
import { LabelText } from '../nodes/NodeLabel'
import type { LaidOutText } from '../nodes/NodeLabel'
import { fontVariant } from '../nodes/textFit'
import { cutPage } from './noteDocCut'
import { noteDocRows, pageIsThin } from './noteDocRows'
import type { NoteDocRow } from './noteDocRows'

/**
 * The rows of a sticky note whose words are a small document. The one reader of marks is asked here, once for a
 * text and never for a frame: the rows are held for as long as the note's words and its font are the same.
 */
export function useNoteDocRows(label: string, font?: ShapeFont): NoteDocRow[] {
  return useMemo(() => noteDocRows(noteDocBlocks(label), font), [label, font])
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
}

/** One block: one text through the label's own text, which paints what the label font lacks and never fetches a font. */
const NoteDocBlock = memo(function NoteDocBlock({ row, whole, style, color, opacity, maxWidth, onHeight }: NoteDocBlockProps) {
  // The note's own cut is the ground of its document; a heading is bold on top of it.
  const cut = useMemo(() => (row.bold && !style.bold ? { ...style, bold: true } : style), [row.bold, style])
  const onSync = useCallback(
    (text: LaidOutText) => {
      const bounds = text.textRenderInfo?.blockBounds
      if (bounds && whole !== undefined) onHeight(whole, bounds[3] - bounds[1])
    },
    [whole, onHeight],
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

const seenPoint = new Vector3()
const NONE_SAID: readonly (number | undefined)[] = []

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
 */
export function NoteDocPage({ rows, room, style, color, opacity, turn }: NoteDocPageProps) {
  const turner = useRef<Group>(null)
  const turned = useRef(false)
  const later = useRef<Group>(null)
  const thin = useRef(false)
  useFrame(({ camera }) => {
    const group = turner.current
    if (!group) return
    turned.current = turn !== null && isTurned(textFacing(turn, labelHeading()), turned.current)
    const angle = turned.current ? Math.PI : 0
    if (group.rotation.z !== angle) group.rotation.z = angle
    const rest = later.current
    if (!rest) return
    thin.current = pageIsThin(style.fontSize * pixelsAcrossLine(group, camera), thin.current)
    if (rest.visible === thin.current) rest.visible = !thin.current
  })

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
  const laid = useMemo(() => cutPage(rows, { maxWidth, maxHeight }, style, said), [rows, maxWidth, maxHeight, style, said])
  const blocks = laid.map((one, place) => (
    <group key={place} position={[-maxWidth / 2, maxHeight / 2 - one.top, 0]}>
      <NoteDocBlock row={one.row} whole={one.whole} style={style} color={color} opacity={opacity} maxWidth={maxWidth} onHeight={onHeight} />
    </group>
  ))
  return (
    <group ref={turner}>
      {blocks[0]}
      <group ref={later}>{blocks.slice(1)}</group>
    </group>
  )
}
