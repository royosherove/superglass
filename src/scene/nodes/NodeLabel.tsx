import { Billboard, Text } from '@react-three/drei'
import { useFrame, useThree } from '@react-three/fiber'
import { memo, Suspense, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { ReactElement, ReactNode, RefObject } from 'react'
import { BufferAttribute, Shape, ShapeGeometry, Vector3 } from 'three'
import type { Camera, Group, Material, MeshBasicMaterial, MeshStandardMaterial, Object3D } from 'three'
import type { DocFile } from '../../files/table'
import { nameByHand, namesByHand } from '../../freehand/on'
import { sankeyLaid } from '../../geometry/sankeyLaid'
import { ZONE_TAB } from '../../geometry/zoneTab'
import type { ZoneTab } from '../../geometry/zoneTab'
import { zoneTabStrength } from '../../geometry/zoneWall'
import { isBrandType } from '../../look/brandType'
import type { BrandType, WordFont, WordStyle } from '../../look/brandType'
import { asColorRanges, labelInks } from '../../look/labelInks'
import type { LabelPlacement } from '../../model/defaults'
import { captionFloats } from '../../model/labelFloats'
import { cornerDrawn, radiusDrawn } from '../../model/radiusWord'
import type { Color, ID, NodeItem, ShapeKind, Size3 } from '../../model/types'
import { titleOnTab, zoneFrame } from '../../model/zoneWords'
import { useDoc } from '../../store/docStore'
import { useShapeOnStage } from '../../store/shapeOnStage'
import { useUI } from '../../store/uiStore'
import { useZoneWallsInUse } from '../../ui/settings/zoneWallChoices'
import { stageFrame } from '../factory/frame'
import { useBrandFace, wordFile } from '../brandFaces'
import type { BrandFace } from '../brandFaces'
import { registerSmallName } from '../names'
import type { SmallName } from '../names'
import { seenAcross } from '../names/nameRules'
import { tagWords } from '../noteDoc/noteDocCut'
import { firstLineOf } from '../noteDoc/noteDocRows'
import { NoteDocPage, useNoteDocRows } from '../noteDoc/NoteDocPage'
import { noRaycast, ON_THE_TOP } from './constants'
import {
  CAPTION_GAP,
  captionWidth,
  cornerTitle,
  faceLabelBox,
  FLOAT_GAP,
  LABEL_LIFT,
  TAG_PAD_X,
  TAG_PAD_Y,
  TAG_RADIUS,
  tagBlock,
  tagBorder,
  tagWidth,
  titleTab,
} from './labelLayout'
import type { FaceSpot } from './labelLayout'
import { brokenText, placeIn } from './brandLines'
import { displayText, needsSystemFont, wordsStayWhole } from './labelText'
import { isTurned, labelHeading, standsUp, textFacing, useLowView } from './labelView'
import { useNameLoad } from './nameLoad'
import { setNameStep } from './nameStep'
import { PenText } from './penText'
import { paintOpacity, PresenceContext, usePresencePaint } from './presence'
import { litNameClear } from './ring'
import { SystemText } from './systemText'
import { drawsFrames, fitScale, fontVariant, layoutText, lineHeightOf, MIN_FIT } from './textFit'
import { WordsToCome } from './WordsToCome'
import { WordsWhenRead } from './WordsWhenRead'
import { useFaceDrawn } from './wornPicture'

export interface NodeLabelProps {
  kind: ShapeKind
  label: string
  size: Size3
  style: WordStyle
  /** Where the name goes: on the face, under the shape or in its corner (`nodeLabelPlacement(node)`). */
  placement: LabelPlacement
  /** Colour of the text where it lies: ink for the shape's face, or for the sheet under a caption or a title. */
  color: Color
  /** Colour of the text when it stands on a tag in the shape's colour. */
  tagColor: Color
  /** Colours of the shape, for the tag a floating label sits on. */
  fill: Color
  stroke: Color
  /** The colour behind a name on the face of the shape: its fill, or the canvas where that fill is the wash of a wireframe. */
  faceGround: Color
  /** How tall the shape stands (`nodeStandingHeight`): a floating label hovers above all of it. */
  standing: number
  /** Where a name under the shape begins, south of the middle of the shape (`nameTop`). */
  under: number
  /** The 3D view, where names turn toward the reader. In the flat view they lie exactly as they are drawn. */
  in3d: boolean
  /** The diagram's names face the camera instead of lying flat (3D view only). */
  billboard: boolean
  /** 1, or less when the shape is dimmed. The layer's presence is applied on top of it, frame by frame. */
  opacity: number
  /** The share of that strength at which the words of the title of a zone are painted (`zoneStrengths`). Absent: the whole. */
  titleShare?: number
  /**
   * For a shape made of artwork that carries its name on its face: where the name lies and the room it has.
   */
  face?: FaceSpot | null
  /**
   * The shape whose name this is: with it the name hands itself over to the readable names (`src/scene/names`),
   * and steps back while its readable name shows.
   */
  nodeId?: ID
  /**
   * The shape whose name this is, for the letters of the pen: the same shape writes the same strokes. Handed
   * for a shape that leaves too, so that a name keeps its letters while its shape fades.
   */
  penId?: ID
  /**
   * Filled in with the function the shape tells how far it is lit while someone presents (`stationLook(id).lit`),
   * frame by frame: a name that lies under its shape then begins outside the ring round the shape. Left out where
   * nothing lights a shape (Basic).
   */
  lit?: RefObject<NameLit | null>
  /** How wide the picture before the title of a zone is, where the zone wears one: the title begins past it. */
  signWidth?: number
  /**
   * A sticky note whose words are a small document (`readsAsMarkdown`): `label` is its Markdown as typed, drawn
   * as a page of headings, lists and paragraphs from the top left of the note (`../noteDoc`).
   */
  asDocument?: boolean
  /** The pictures that such a note holds: a line of its text that names one by its number is that picture. */
  pictures?: readonly string[]
  /** The picture that the shape wears on its top, or the zone on its floor, where it wears one: while the stage draws it, a name that lies on it lies on a plate. */
  picture?: DocFile
  /** The canvas of the drawing that the shape stands in: the colour of the plate under the title of a zone, whose ink is read against it. */
  canvas?: Color
}

/** How far its shape is lit while someone presents, 0 to 1, as a name is told. */
export type NameLit = (lit: number) => void

/** Lying flat, readable from above: the text's "up" is north (−Z) and it faces the sky. */
const FLAT: [number, number, number] = [-Math.PI / 2, 0, 0]

type BlockBounds = [number, number, number, number]

/** What the text renderer reports once it has laid a text out. */
export interface LaidOutText {
  textRenderInfo?: { blockBounds: BlockBounds } | null
}

interface LabelTextProps {
  text: string
  style: WordStyle
  fontSize: number
  color: Color
  opacity: number
  maxWidth: number
  anchorX: 'left' | 'center'
  anchorY: 'top' | 'middle' | 'bottom'
  /** Whether pointing at the text counts as pointing at the shape. Text lying on a body leaves that to the body. */
  pickable: boolean
  onSync?: (text: LaidOutText) => void
  /** The colour that the words lie on. With it a label wears the inks that its style says (src/look/labelInks.ts); a text with none is one ink. */
  ground?: Color
  /** The shape whose name the text is, with its kind: its words are written by the pen where the drawing writes its names so (src/freehand/on.ts). */
  name?: { id: ID; kind: ShapeKind }
  /** The id by which the pen writes the words, where whoever lays the text has asked the one place for them (the words beside a bar of a Sankey). */
  penId?: ID
}

/** What the text renderer's object exposes that a label sets directly. */
interface TextObject extends LaidOutText {
  fillOpacity: number
  material: Material | Material[]
}

/** Text in the label font, or in the font of a brand. Suspends while its font loads. */
function TextBody({ text, style, fontSize, color, opacity, maxWidth, anchorX, anchorY, pickable, onSync, ground, face = null }: LabelTextProps & { face?: BrandFace }) {
  const object = useRef<TextObject>(null)
  const frames = drawsFrames(text, style.font)
  const { bold, italic, font, inks, prompt } = style
  const broken = useMemo(() => (isBrandType(font) ? brokenText(text, fontSize, maxWidth, fontVariant(bold, italic), font) : null), [text, fontSize, maxWidth, bold, italic, font])
  // One object while nothing of it changes: the renderer lays the text out again for a new one. null is its own word for one ink.
  const colorRanges = useMemo(() => {
    const runs = ground === undefined ? undefined : labelInks(text, { inks, prompt }, color, ground)
    if (!runs) return null
    const ranges = asColorRanges(runs)
    return broken ? Object.fromEntries(Object.entries(ranges).map(([at, ink]) => [placeIn(broken, Number(at)), ink])) : ranges
  }, [text, broken, inks, prompt, color, ground])
  usePresencePaint((presence) => {
    const shown = opacity * presence
    const mesh = object.current
    if (!mesh) return
    mesh.fillOpacity = shown
    // Glyphs are always blended, but they write depth where they are drawn: a faint label must not, or it
    // would cut its letters out of whatever is drawn behind it afterwards. Nor must a frame of box characters:
    // the soft edge of one character would cut the end of the next out of the picture where the two meet.
    const writes = shown >= 1 && !frames
    for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
      if (material.depthWrite !== writes) material.depthWrite = writes
    }
  })
  return (
    <Text
      ref={object}
      font={wordFile(bold, italic, font, face)}
      fontSize={fontSize}
      lineHeight={lineHeightOf(text, style.font)}
      color={color}
      // The lines of a brand's words stand in the text.
      maxWidth={broken ? undefined : maxWidth}
      // Words in the monospace font are set from the left, so that their columns line up; the block keeps its anchor.
      textAlign={style.font === 'mono' ? 'left' : anchorX}
      anchorX={anchorX}
      anchorY={anchorY}
      overflowWrap={wordsStayWhole(text) ? 'normal' : 'break-word'}
      // Text lies a hair above a surface; this keeps it in front of that surface at any viewing distance.
      depthOffset={-1}
      onSync={onSync}
      // A property of the renderer that the component does not name: it hands it on to the text object.
      {...{ colorRanges }}
      {...(pickable ? null : { raycast: noRaycast })}
    >
      {broken ? broken.text : text}
    </Text>
  )
}

/**
 * One laid-out text, standing in its own XY plane at the origin of whatever it is put in.
 *
 * Text the label font covers is vector text. Anything else is painted with the system's fonts (systemText.tsx):
 * the text renderer would fetch fonts for it from a public CDN, and Superglass never asks the network for a font.
 *
 * The name of a shape is written by the pen where names are a part that is drawn by hand (penText.tsx). That is
 * asked first and of the kind alone: where they are not, a name reads nothing of its drawing.
 */
export function LabelText(props: LabelTextProps) {
  const { name, penId } = props
  if (penId !== undefined) return penText(props, penId)
  if (name && namesByHand(name.kind)) return <NameText {...props} name={name} />
  return usualText(props)
}

/**
 * The name of a shape: in the letters of the pen where the one place says so for these words in this drawing,
 * else in the usual letters. The plan and the weight of the names are those of the drawing that it stands in, or stood in while its shape leaves; the words are
 * asked about once for words as they are.
 */
function NameText(props: LabelTextProps & { name: NonNullable<LabelTextProps['name']> }) {
  const { text, style, fontSize, color, ground, name } = props
  const { plan, names } = useNameLoad()
  const { font, inks, prompt } = style
  const { id, kind } = name
  const byPen = useMemo(
    () => nameByHand(plan, names, { words: text, font: font === 'mono' ? font : undefined, kind, inks: ground !== undefined && labelInks(text, { inks, prompt }, color, ground) !== undefined, size: fontSize }),
    [plan, names, text, font, kind, inks, prompt, color, ground, fontSize],
  )
  return byPen ? penText(props, id) : usualText(props)
}

/** A text in the letters of the pen, by the id that names its strokes: in the usual letters where the pen does not lay it. */
function penText(props: LabelTextProps, id: ID): ReactElement {
  const { text, style, fontSize, color, opacity, maxWidth, anchorX, anchorY, pickable, onSync } = props
  return (
    <PenText text={text} fontSize={fontSize} bold={style.bold} italic={style.italic} color={color} opacity={opacity} maxWidth={maxWidth} anchorX={anchorX} anchorY={anchorY} pickable={pickable} onSync={onSync} shapeId={id}>
      {usualText(props)}
    </PenText>
  )
}

/** A text in the usual letters: vector text, or text painted with the system's fonts. In the font of a brand it waits for the font. */
function usualText(props: LabelTextProps): ReactElement {
  const { font } = props.style
  if (!isBrandType(font)) return drawnText(props, font, null)
  return (
    <Suspense fallback={<WordsToCome />}>
      <InBrandType {...props} type={font} />
    </Suspense>
  )
}

/** A text in the font of a brand, or in the usual font where that has not come. */
function InBrandType({ type, ...props }: LabelTextProps & { type: BrandType }): ReactElement {
  const face = useBrandFace(type)
  return drawnText(props, face ? type : undefined, face)
}

/** `font`: what the letters are asked of. */
function drawnText(props: LabelTextProps, font: WordFont | undefined, face: BrandFace): ReactElement {
  const { text, style, fontSize, color, opacity, maxWidth, anchorX, anchorY, pickable, onSync } = props
  if (needsSystemFont(text, font)) {
    // The widths that the drawing keeps break the words where the usual fonts have the other letters: those of the system are measured here alone.
    const broken = isBrandType(style.font) && !needsSystemFont(text) ? brokenText(text, fontSize, maxWidth, fontVariant(style.bold, style.italic), style.font).text : null
    return (
      <SystemText
        text={broken ?? text}
        fontSize={fontSize}
        bold={style.bold}
        italic={style.italic}
        font={font}
        color={color}
        opacity={opacity}
        maxWidth={broken === null ? maxWidth : Infinity}
        anchorX={anchorX}
        anchorY={anchorY}
        pickable={pickable}
        onSync={onSync}
      />
    )
  }
  return (
    <WordsWhenRead font={wordFile(style.bold, style.italic, style.font, face)}>
      <TextBody {...props} face={face} />
    </WordsWhenRead>
  )
}

interface FlatTextProps extends LabelTextProps {
  position: [number, number, number]
  /** The shape's turn about the vertical in the 3D view; null in the flat view, where text never turns. */
  turn: number | null
}

/**
 * Text lying flat, its top toward the shape's north. Seen from the shape's far side that is upside down, so
 * in the 3D view the block turns half round about its own middle whenever the camera is over there: it stays
 * where it lies and always reads the right way up (see labelView.ts).
 */
export function FlatText({ position, turn, onSync, ...text }: FlatTextProps) {
  const turner = useRef<Group>(null)
  const bounds = useRef<BlockBounds | null>(null)
  const turned = useRef(false)
  useFrame(() => {
    const group = turner.current
    if (!group) return
    turned.current = turn !== null && isTurned(textFacing(turn, labelHeading()), turned.current)
    const block = bounds.current
    const angle = turned.current ? Math.PI : 0
    // Half a turn about the middle of the block is half a turn about its anchor, moved by twice the middle.
    const x = turned.current && block ? block[0] + block[2] : 0
    const y = turned.current && block ? block[1] + block[3] : 0
    if (group.rotation.z !== angle) group.rotation.z = angle
    if (group.position.x !== x || group.position.y !== y) group.position.set(x, y, 0)
  })
  return (
    <group position={position} rotation={FLAT}>
      <group ref={turner}>
        <LabelText
          {...text}
          onSync={(laidOut) => {
            bounds.current = laidOut.textRenderInfo?.blockBounds ?? null
            onSync?.(laidOut)
          }}
        />
      </group>
    </group>
  )
}

/** What a name hands over to the readable names: where it is drawn, and how strong its painters draw it and its words. */
interface HandsOver {
  nodeId: ID
  drawnAt: number
  lies: boolean
  opacity: number
  words: number
}

/**
 * A shape's name as the drawing has it, handed over to the readable names: under the least size of read words
 * the name is drawn once more at that size (`ShapeNames.tsx`), and while that one shows this one steps back.
 * The names' layout writes its strength in the drawing; here it learns the strength its painters give it.
 */
function HandedOver({ nodeId, drawnAt, lies, opacity, words, children }: HandsOver & { children: ReactNode }) {
  const group = useRef<Group>(null)
  const presence = useContext(PresenceContext)
  const name = useRef<SmallName | null>(null)
  // Out of sight while its field is open (NodeMesh.tsx): it hands nothing over, as when it was off the stage.
  const typing = useUI((s) => s.editing?.type === 'node' && s.editing.id === nodeId)
  useLayoutEffect(() => {
    const object = group.current
    if (!object || typing) return
    // The share goes beside the strength, never into it: what lies under the words is painted by the strength alone.
    const entry: SmallName = { object, drawnAt, lies, strength: opacity * presence.value * presence.emphasis, ...(words === 1 ? null : { words }) }
    name.current = entry
    const takeBack = registerSmallName(nodeId, entry)
    return () => {
      name.current = null
      // Whole and in the drawing again, whatever the readable name had made of it.
      object.visible = true
      takeBack()
    }
  }, [nodeId, drawnAt, lies, opacity, words, presence, typing])
  usePresencePaint((shown) => {
    if (name.current) name.current.strength = opacity * shown
  })
  return <group ref={group}>{children}</group>
}

/**
 * A shape's name while the readable names are on in this browser (`useUI.names`, the command "Readable names"):
 * handed over. Switched off, the name is in the scene by itself, with nothing of the names around it, as it was
 * before there were readable names; the switch is followed while the page is open.
 */
function WhileNamesAreOn({ children, ...name }: HandsOver & { children: ReactElement }) {
  const on = useUI((s) => s.names)
  if (!on) return children
  return (
    <HandedOver {...name}>
      {children}
    </HandedOver>
  )
}

/**
 * Hands a shape's name over where it is one: free text and notes are their own words, not names, and with the
 * readable names switched off in this browser nothing is handed over and the scene is what it was.
 * `drawnAt`: the size the name is drawn at in the drawing's units. `lies`: it lies flat; false: it faces the camera.
 * `words`: the share of its strength at which its words are painted, which only the title of a zone says.
 */
function handedOver(props: NodeLabelProps, drawnAt: number, lies: boolean, body: ReactElement, words = 1): ReactElement {
  const { nodeId, kind, opacity } = props
  if (!nodeId || kind === 'text' || kind === 'note') return body
  return (
    <WhileNamesAreOn nodeId={nodeId} drawnAt={drawnAt} lies={lies} opacity={opacity} words={words}>
      {body}
    </WhileNamesAreOn>
  )
}

/** The shape whose name a text is, for the pen; none where no id was handed for it. */
function penName({ penId, kind }: NodeLabelProps): LabelTextProps['name'] {
  return penId === undefined ? undefined : { id: penId, kind }
}

/** The turn of flat text as it lies: level on the stage, and only the 3D view turns text toward the reader. */
/** The colour that a name lies on: the sheet for free text, a caption and a title, what stands behind the face of the shape for a name on it. */
function liesOn({ kind, placement, faceGround, canvas }: NodeLabelProps): Color | undefined {
  return kind === 'text' || placement !== 'face' ? canvas : faceGround
}

function turnOf({ in3d }: NodeLabelProps): number | null {
  return in3d ? 0 : null
}

/** Lying on the top face (or, for free text, on the sheet), centred, shrunk if it would not fit. */
function FaceLabel(props: NodeLabelProps) {
  const { kind, label, size, style, color, opacity, face, picture } = props
  const variant = fontVariant(style.bold, style.italic)
  const { maxWidth, maxHeight } = face ?? faceLabelBox(kind, size, style.fontSize)
  const estimate = useMemo(
    () => fitScale(label, style.fontSize, maxWidth, maxHeight, variant, style.font),
    [label, style.fontSize, maxWidth, maxHeight, variant, style.font],
  )
  // The estimate does not know about kerning or the system's fonts. Should the real layout still come out too
  // tall, the font is stepped down once more for this exact label (and never back up, so it cannot flicker).
  const key = `${style.fontSize}|${maxWidth}|${maxHeight}|${variant}|${label}`
  const [measured, setMeasured] = useState<{ key: string; scale: number } | null>(null)
  const scale = Math.min(estimate, measured?.key === key ? measured.scale : 1)
  const onSync = (text: LaidOutText) => {
    const bounds = text.textRenderInfo?.blockBounds
    if (!bounds || !Number.isFinite(maxHeight) || scale <= MIN_FIT + 1e-3) return
    const height = bounds[3] - bounds[1]
    if (height > maxHeight + 0.5) setMeasured({ key, scale: Math.max(MIN_FIT, scale * Math.min(0.96, maxHeight / height)) })
  }
  const at: [number, number, number] = face ? [face.x, face.y + LABEL_LIFT, face.z] : [0, (kind === 'text' ? 0 : size.height) + LABEL_LIFT, 0]
  const words = (
    <FlatText
      text={label}
      style={style}
      fontSize={style.fontSize * scale}
      color={color}
      ground={liesOn(props)}
      name={penName(props)}
      opacity={opacity}
      maxWidth={maxWidth}
      anchorX="center"
      anchorY="middle"
      position={at}
      turn={turnOf(props)}
      pickable={false}
      onSync={onSync}
    />
  )
  return handedOver(
    props,
    style.fontSize * scale,
    true,
    picture === undefined ? (
      words
    ) : (
      <>
        <PlateOnPicture {...props} picture={picture} at={at} fontSize={style.fontSize * scale} maxWidth={maxWidth} />
        {words}
      </>
    ),
  )
}

function plateGeometry(width: number, height: number, radius: number): ShapeGeometry {
  const hw = width / 2
  const hh = height / 2
  const r = Math.min(radius, hw, hh)
  const shape = new Shape()
  shape.absarc(hw - r, -hh + r, r, -Math.PI / 2, 0, false)
  shape.absarc(hw - r, hh - r, r, 0, Math.PI / 2, false)
  shape.absarc(-hw + r, hh - r, r, Math.PI / 2, Math.PI, false)
  shape.absarc(-hw + r, -hh + r, r, Math.PI, Math.PI * 1.5, false)
  return new ShapeGeometry(shape, 5)
}

/** The name of the plate that a name stands or lies on. */
export const NAME_PLATE = 'name-plate'

/** How far the tag of a floating name stands behind its words. */
const TAG_BEHIND = 0.3

/** How far a plate lies under the words on a top that draws a picture: twice this under the words its edge is still above the picture. */
const PLATE_UNDER = 0.15

interface NamePlateProps {
  /** The block of words that the plate is under. */
  block: { width: number; height: number }
  /** The size the words are drawn at: the padding and the corners of the plate follow it. */
  fontSize: number
  /** How wide the border of the shape is: the plate has an edge where the shape has a border. */
  strokeWidth: number
  fill: Color
  stroke: Color
  opacity: number
  /** How far the middle of the block is above the anchor of the words. */
  middle: number
  /** How far the plate is behind the words; its edge is as far again behind the plate. */
  behind: number
  /** The plate lies on the top of a body: it leaves the pointer to the body, and stays in front of the top and of a picture on it as they do of the body. */
  onTop: boolean
}

/**
 * The plate of a name: rounded, in the colour of the shape, with an edge in the colour of its border, as large
 * as the words on it and a little padding. Words on it are read against the shape's own colour whatever is behind.
 */
function NamePlate({ block, fontSize, strokeWidth, fill, stroke, opacity, middle, behind, onTop }: NamePlateProps) {
  const border = tagBorder(strokeWidth)
  const width = block.width + fontSize * TAG_PAD_X * 2
  const height = block.height + fontSize * TAG_PAD_Y * 2
  const radius = fontSize * TAG_RADIUS
  const plate = useMemo(() => plateGeometry(width, height, radius), [width, height, radius])
  const edge = useMemo(
    () => (border > 0 ? plateGeometry(width + border * 2, height + border * 2, radius + border) : null),
    [width, height, radius, border],
  )
  useEffect(() => () => plate.dispose(), [plate])
  useEffect(() => () => edge?.dispose(), [edge])
  const plateMaterial = useRef<MeshBasicMaterial>(null)
  const edgeMaterial = useRef<MeshBasicMaterial>(null)
  usePresencePaint((presence) => {
    paintOpacity(plateMaterial.current, opacity * presence)
    paintOpacity(edgeMaterial.current, opacity * presence)
  })
  const pointer = onTop ? { raycast: noRaycast } : null
  const depth = onTop ? ON_THE_TOP : null
  return (
    <>
      {edge && (
        <mesh geometry={edge} position={[0, middle, -behind * 2]} {...pointer}>
          <meshBasicMaterial ref={edgeMaterial} color={stroke} {...depth} />
        </mesh>
      )}
      <mesh name={NAME_PLATE} geometry={plate} position={[0, middle, -behind]} {...pointer}>
        <meshBasicMaterial ref={plateMaterial} color={fill} {...depth} />
      </mesh>
    </>
  )
}

interface PlateOnPictureProps extends NodeLabelProps {
  picture: DocFile
  /** Where the middle of the words lies; with `fromCorner`, where their first row begins: its top left corner. */
  at: [number, number, number]
  fromCorner?: boolean
  /** How wide the border is that the edge of the plate follows, where it is not the shape's own: 0 for a plate with no edge. */
  edge?: number
  /** The size the words are drawn at, and the width they wrap at. */
  fontSize: number
  maxWidth: number
}

/**
 * The plate under a name that lies on a top or a floor which draws a picture, so that the lines of the picture
 * do not cross the words: the plate of a floating name, lying flat between the picture and the words. It comes
 * with the picture and goes with it: a top that draws no picture has none.
 */
function PlateOnPicture({ picture, at, fromCorner = false, edge, label, fontSize, maxWidth, style, fill, stroke, opacity }: PlateOnPictureProps) {
  const drawn = useFaceDrawn(picture)
  const variant = fontVariant(style.bold, style.italic)
  const block = useMemo(() => layoutText(label, fontSize, maxWidth, variant, style.font), [label, fontSize, maxWidth, variant, style.font])
  if (!drawn) return null
  // Words that turn half round to their reader turn about the middle of their block: the plate stays under them.
  const middle: [number, number, number] = fromCorner ? [at[0] + block.width / 2, at[1], at[2] + block.height / 2] : at
  return (
    <group position={middle} rotation={FLAT}>
      <NamePlate block={block} fontSize={fontSize} strokeWidth={edge ?? style.strokeWidth} fill={fill} stroke={stroke} opacity={opacity} middle={0} behind={PLATE_UNDER} onTop />
    </group>
  )
}

/** The name of the plate under the title of a zone whose style says a tab. */
export const TITLE_TAB = 'title-tab'

/** The shape on the stage differs in nothing that the tab is laid by while its turn is the same. */
const sameTurn = (before: NodeItem, now: NodeItem): boolean => before.rotation === now.rotation

/**
 * The tab as a flat piece, drawn standing and laid down by `FLAT`: up on the piece looks north. Its `strength` is
 * written into the piece itself, as how see-through each of its corners is: the opacity of its material is then
 * free for how much of the name is left, which the readable names write into every see-through material of a
 * name that is handed over to them (names/ShapeNames.tsx).
 */
function tabGeometry({ west, north, east, south, corners, cut }: ZoneTab, strength: number): ShapeGeometry {
  const outline = new Shape()
  // One corner of the plate, whose inside lies toward (`inX`, `inY`): round by its radius, or square.
  const corner = (x: number, y: number, radius: number, inX: number, inY: number, from: number): void => {
    if (radius > 0) outline.absarc(x + inX * radius, y + inY * radius, radius, from, from + Math.PI / 2, false)
    else outline.lineTo(x, y)
  }
  if (cut) {
    // A plate cut to a round floor is drawn by its own outline.
    cut.forEach(({ x, z }, at) => (at === 0 ? outline.moveTo(x, -z) : outline.lineTo(x, -z)))
  } else {
    outline.moveTo((west + east) / 2, -south)
    corner(east, -south, corners.southEast, -1, 1, -Math.PI / 2)
    corner(east, -north, corners.northEast, -1, -1, 0)
    corner(west, -north, corners.northWest, 1, -1, Math.PI / 2)
    corner(west, -south, corners.southWest, 1, 1, Math.PI)
  }
  const piece = new ShapeGeometry(outline, 5)
  const paint = new Float32Array(piece.getAttribute('position').count * 4)
  for (let at = 0; at < paint.length; at += 4) paint.set([1, 1, 1, strength], at)
  piece.setAttribute('color', new BufferAttribute(paint, 4))
  return piece
}

/**
 * The piece of the tab under the title of a zone, for its words as the stage measures them, as strong as
 * `strength` says. Nothing where the one rule of the plate answers none (geometry/zoneTab.ts).
 */
function useTabPiece({ nodeId, kind, label, size, style, signWidth = 0 }: NodeLabelProps, maxWidth: number, strength: number): ShapeGeometry | null {
  const walls = useZoneWallsInUse()
  // The name is turned back to lie level (NodeMesh.tsx), so the turn of its zone is asked of the stage. A shape that is leaving has no id here, and no tab.
  const rotation = useShapeOnStage(nodeId ?? '', sameTurn)?.rotation
  const variant = fontVariant(style.bold, style.italic)
  const block = useMemo(() => layoutText(label, style.fontSize, maxWidth, variant, style.font), [label, style.fontSize, maxWidth, variant, style.font])
  const frame = zoneFrame(kind, style)
  const radius = radiusDrawn(kind, size, style)
  const cut = cornerDrawn(kind, size, style)?.cut ?? false
  const geometry = useMemo(() => {
    if (rotation === undefined) return null
    const tab = titleTab({ size, rotation, fontSize: style.fontSize, signWidth, radius, cut, lineWidth: style.strokeWidth, walls, frame }, block)
    return tab && tabGeometry(tab, strength)
  }, [size, rotation, style.fontSize, signWidth, radius, cut, style.strokeWidth, walls, frame, block, strength])
  useEffect(() => () => geometry?.dispose(), [geometry])
  return geometry
}

/** Where the piece of a tab lies in its zone: between the floor and the words. */
const tabPlace = (size: Size3): [number, number, number] => [0, size.height + LABEL_LIFT - PLATE_UNDER, 0]

/**
 * The tab that the lying title of a zone lies on: a flat plate in the corner of the floor, in the zone's own
 * colour at the strength of its wall and at the share of its frame, see-through and never writing depth as the wall is. It lies between the
 * floor and the words, leaves the pointer to the zone, and fades with the name where the name is handed over.
 * Where the one rule of the plate answers none nothing is drawn, and the title is as it is with no word.
 */
function TabUnderTitle(props: NodeLabelProps & { maxWidth: number }) {
  const { kind, size, style, fill, opacity, maxWidth } = props
  const geometry = useTabPiece(props, maxWidth, zoneTabStrength(kind, style))
  const material = useRef<MeshStandardMaterial>(null)
  // As much as the name: blended at every strength, so the material is see-through and writes no depth for good.
  usePresencePaint((presence) => {
    if (material.current) material.current.opacity = opacity * presence
  })
  if (!geometry) return null
  return (
    <mesh name={TITLE_TAB} geometry={geometry} position={tabPlace(size)} rotation={FLAT} renderOrder={ZONE_TAB.order} raycast={noRaycast}>
      <meshStandardMaterial ref={material} color={fill} vertexColors roughness={1} metalness={0} transparent opacity={opacity} depthWrite={false} />
    </mesh>
  )
}

interface TabOnPictureProps extends NodeLabelProps {
  picture: DocFile
  /** The colour of the canvas, which the ink of the title is read against. */
  canvas: Color
  maxWidth: number
  /** The plate that the same zone has over its picture without the word. */
  plate: ReactElement
}

/**
 * The tab over a floor that draws a picture: the one plate under the title, in the place of the plate that the
 * zone has there without the word. While the picture is not drawn the tab is that of a floor with none.
 */
function TabOnPicture({ picture, canvas, plate, ...props }: TabOnPictureProps) {
  const drawn = useFaceDrawn(picture)
  return drawn ? <SolidTab {...props} canvas={canvas} plate={plate} /> : <TabUnderTitle {...props} />
}

/**
 * The tab over a picture that is drawn, painted as the plate of a zone without the word is: solid, in the colour
 * of the canvas, so that the lines of the picture do not cross the words. Where the rule of the plate answers no
 * tab that plate stays under the words.
 */
function SolidTab({ canvas, plate, ...props }: Omit<TabOnPictureProps, 'picture'>) {
  const { size, opacity, maxWidth } = props
  const geometry = useTabPiece(props, maxWidth, 1)
  const material = useRef<MeshBasicMaterial>(null)
  usePresencePaint((presence) => paintOpacity(material.current, opacity * presence))
  if (!geometry) return plate
  return (
    <mesh name={TITLE_TAB} geometry={geometry} position={tabPlace(size)} rotation={FLAT} raycast={noRaycast}>
      <meshBasicMaterial ref={material} color={canvas} {...ON_THE_TOP} />
    </mesh>
  )
}

/** How wide the words on this shape's tag may run. */
function tagWidthOf({ placement, size, style }: NodeLabelProps): number {
  return tagWidth(placement, size, style.fontSize)
}

/**
 * Floating above the shape, always facing the camera. Away from its face the text could land on anything,
 * so it sits on a small tag in the shape's own colours, which keeps it readable and says whose label it is.
 * A name that otherwise lies under its shape floats the same way: standing where it lies it would be hidden
 * behind the shape from half the viewpoints.
 */
function FloatingLabel(props: NodeLabelProps) {
  const { label, style, tagColor, fill, stroke, standing, opacity, face } = props
  const variant = fontVariant(style.bold, style.italic)
  const maxWidth = tagWidthOf(props)
  const estimate = useMemo(() => layoutText(label, style.fontSize, maxWidth, variant, style.font), [label, style.fontSize, maxWidth, variant, style.font])
  // The tag is as large as the text on it. For text in the label font that is known before it is drawn, so
  // the tag is right from its first frame. Text painted with the system's fonts is as wide as those fonts make
  // it, which only the painting knows (predicted from a table, a row of arrows came out a third wider than its
  // tag): such a text says how large it came out, and the tag takes that in the same commit, before a frame.
  const painted = needsSystemFont(label, style.font)
  const key = `${style.fontSize}|${maxWidth}|${variant}|${label}`
  const [measured, setMeasured] = useState<{ key: string; width: number; height: number } | null>(null)
  const onSync = useCallback(
    (text: LaidOutText) => {
      const bounds = text.textRenderInfo?.blockBounds
      if (!bounds) return
      const width = bounds[2] - bounds[0]
      const height = bounds[3] - bounds[1]
      // The same answer again changes nothing, so it causes no render.
      setMeasured((was) => (was && was.key === key && was.width === width && was.height === height ? was : { key, width, height }))
    },
    [key],
  )
  const block = tagBlock(estimate, painted && measured?.key === key ? measured : null)
  return handedOver(
    props,
    style.fontSize,
    false,
    <Billboard position={[face?.x ?? 0, standing + FLOAT_GAP, face?.z ?? 0]}>
      <NamePlate block={block} fontSize={style.fontSize} strokeWidth={style.strokeWidth} fill={fill} stroke={stroke} opacity={opacity} middle={block.height / 2} behind={TAG_BEHIND} onTop={false} />
      <LabelText
        text={label}
        style={style}
        fontSize={style.fontSize}
        color={tagColor}
        // Standing on a tag in the colour of the shape.
        ground={fill}
        name={penName(props)}
        opacity={opacity}
        maxWidth={maxWidth}
        anchorX="center"
        anchorY="bottom"
        pickable
        onSync={painted ? onSync : undefined}
      />
    </Billboard>,
  )
}

const seenPoint = new Vector3()

/**
 * How many pixels of the stage one unit of the drawing takes going south from a shape's south edge (`z` in the
 * shape's own frame), measured square to that edge as the screen shows it: what the distance of a ring from the
 * edge is measured along. The zoom in the flat view; less where the 3D view sees the sheet at a slant.
 */
function pixelsSouth(shape: Object3D, z: number, camera: Camera): number {
  const seen = (x: number, south: number): { x: number; y: number } => {
    shape.localToWorld(seenPoint.set(x, 0, z + south)).project(camera)
    return { x: (seenPoint.x * stageFrame.width) / 2, y: (seenPoint.y * stageFrame.height) / 2 }
  }
  const edge = seen(0, 0)
  const along = seen(1, 0)
  const down = seen(0, 1)
  return seenAcross({ x: along.x - edge.x, y: along.y - edge.y }, { x: down.x - edge.x, y: down.y - edge.y })
}

/**
 * A name under its shape steps south, out of the way of the ring the shape wears while it is lit in front of a
 * room ("Spotlight", docs/design/ai-factory-spec.md 2.8): the name of what a slide is about is the one name the
 * room must read, so it begins at the ring's outer edge and a little air (`litNameClear`), by as much as the
 * shape is lit: it goes as the ring comes. The ring keeps its width in pixels of the stage and the name lies in
 * the drawing's units, so the shape tells its name in every frame and the name asks the camera of that frame.
 * A shape that is not lit has its name where it always lies. How far the name lies from there is said in every
 * frame (`setNameStep`): the line of the shape's numbers hangs under the name where it is.
 */
function ClearOfLitRing({ litRef, nodeId, south, children }: { litRef: RefObject<NameLit | null>; nodeId?: ID; south: number; children: ReactNode }) {
  const group = useRef<Group>(null)
  const get = useThree((s) => s.get)
  useLayoutEffect(() => {
    litRef.current = (share) => {
      const object = group.current
      const shape = object?.parent
      if (!object || !shape) return
      let out = 0
      if (share > 0) {
        // Where the shape stands in this very frame, whoever moved it since the last picture.
        shape.updateWorldMatrix(true, false)
        const pixels = pixelsSouth(shape, south, get().camera)
        if (pixels > 0) out = share * Math.max(0, litNameClear(stageFrame.width) / pixels - CAPTION_GAP)
      }
      if (object.position.z !== out) object.position.z = out
      if (nodeId) setNameStep(nodeId, out)
    }
    return () => {
      litRef.current = null
      if (nodeId) setNameStep(nodeId, 0)
    }
  }, [litRef, nodeId, south, get])
  return <group ref={group}>{children}</group>
}

/** Lying on the sheet just south of the footprint, like the caption under an icon. */
function Caption(props: NodeLabelProps) {
  const { label, size, style, color, opacity, lit, nodeId, under } = props
  const text = (
    <FlatText
      text={label}
      style={style}
      fontSize={style.fontSize}
      color={color}
      ground={liesOn(props)}
      name={penName(props)}
      opacity={opacity}
      maxWidth={captionWidth(size)}
      anchorX="center"
      anchorY="top"
      position={[0, LABEL_LIFT, under]}
      turn={turnOf(props)}
      pickable
    />
  )
  return handedOver(
    props,
    style.fontSize,
    true,
    lit ? (
      <ClearOfLitRing litRef={lit} nodeId={nodeId} south={under - CAPTION_GAP}>
        {text}
      </ClearOfLitRing>
    ) : (
      text
    ),
  )
}

/**
 * The one plate under the title of a zone, never two. Where the floor of the zone draws a picture: a plate with
 * no edge, in the colour of the canvas that the ink of the title is read against, as solid as the title is; in
 * a zone whose style says a tab, the tab in its place. On a floor with no picture: the tab, or nothing.
 */
function titlePlate(props: NodeLabelProps, at: [number, number, number], maxWidth: number): ReactElement | false {
  const { kind, style, picture, canvas } = props
  const onTab = titleOnTab(kind, style)
  if (picture === undefined) return onTab && <TabUnderTitle {...props} maxWidth={maxWidth} />
  if (canvas === undefined) return false
  const plate = <PlateOnPicture {...props} picture={picture} at={at} fromCorner edge={0} fill={canvas} fontSize={style.fontSize} maxWidth={maxWidth} />
  if (onTab) return <TabOnPicture {...props} picture={picture} canvas={canvas} maxWidth={maxWidth} plate={plate} />
  // No plate without words: it is the ground of the title, and no part of the frame.
  return titleWords(props) > 0 && plate
}

/**
 * The share of its strength at which the words of a title are painted: what the style of a zone says, held to
 * 0 and 1. The whole where nothing is said, and where what is said is no finite number.
 */
function titleWords({ titleShare }: NodeLabelProps): number {
  return typeof titleShare === 'number' && Number.isFinite(titleShare) ? Math.min(Math.max(titleShare, 0), 1) : 1
}

/** A zone's title, inside its north-west corner, on the one plate that it has where it has one (`titlePlate`). */
function CornerTitle(props: NodeLabelProps) {
  const { kind, label, size, style, color, opacity } = props
  const words = titleWords(props)
  const corner = cornerTitle(size, style.fontSize, props.signWidth, radiusDrawn(kind, size, style))
  const at: [number, number, number] = [corner.x, size.height + LABEL_LIFT, corner.z]
  const title = (
    <FlatText
      text={label}
      style={style}
      fontSize={style.fontSize}
      color={color}
      ground={liesOn(props)}
      name={penName(props)}
      opacity={opacity * words}
      maxWidth={corner.width}
      anchorX="left"
      anchorY="top"
      position={at}
      turn={turnOf(props)}
      pickable
    />
  )
  const plate = titlePlate(props, at, corner.width)
  return handedOver(
    props,
    style.fontSize,
    true,
    plate ? (
      <>
        {plate}
        {title}
      </>
    ) : (
      title
    ),
    words,
  )
}

/**
 * Text that belongs to the sheet rather than to a body (free text, a zone's title), standing up where it lies
 * and facing the camera. It has no shape of its own to hide behind and no colour for a tag, so it simply
 * stands on its spot. Where a picture stands before a title, the foot of the picture is on the spot and the
 * title begins past it.
 */
function StandingText(props: NodeLabelProps) {
  const { kind, label, size, style, placement, color, opacity } = props
  const words = titleWords(props)
  const corner = placement === 'corner' ? cornerTitle(size, style.fontSize, props.signWidth, radiusDrawn(kind, size, style)) : null
  const pastSign = corner ? corner.x - corner.sign : 0
  const text = (
    <LabelText
        text={label}
        style={style}
        fontSize={style.fontSize}
        color={color}
        ground={liesOn(props)}
        name={penName(props)}
        opacity={opacity * words}
        maxWidth={corner ? corner.width : faceLabelBox(kind, size, style.fontSize).maxWidth}
        anchorX={corner ? 'left' : 'center'}
        anchorY="bottom"
        pickable
      />
  )
  return handedOver(
    props,
    style.fontSize,
    false,
    <Billboard position={corner ? [corner.sign, size.height + LABEL_LIFT, corner.z] : [0, LABEL_LIFT, 0]}>
      {pastSign > 0 ? <group position={[pastSign, 0, 0]}>{text}</group> : text}
    </Billboard>,
    words,
  )
}

/**
 * A sticky note that is a small document: a page on its face, never shrunk. Where names stand up, a page
 * cannot be read lying down nor carried whole on a tag: the tag carries its first line, a long one cut.
 */
function DocumentLabel(props: NodeLabelProps & { upright: boolean }) {
  const { kind, label, size, style, color, opacity, upright } = props
  const rows = useNoteDocRows(label, style.font, props.pictures)
  if (rows.length === 0) return null
  if (upright) return <FloatingLabel {...props} label={tagWords(firstLineOf(rows), style, tagWidthOf(props))} />
  return (
    <group position={[0, size.height + LABEL_LIFT, 0]} rotation={FLAT}>
      <NoteDocPage rows={rows} room={faceLabelBox(kind, size, style.fontSize)} style={style} color={color} opacity={opacity} turn={turnOf(props)} nodeId={props.nodeId} />
    </group>
  )
}

/**
 * A shape's name, placed the way the shape asks for: on its face, under it or in its corner.
 *
 * In the 3D view names follow the reader. One that lies flat turns half round when the camera is on its far
 * side; and when the camera is near level or below the sheets, where nothing flat can be read, every name
 * stands up and faces the camera. With the diagram's labels set to face the camera, names on faces, free text
 * and titles stand up at any angle; a name under its shape stays under it while it can be read there, since
 * floating over its shape it would cover the picture it names. A shape that says for itself that its name faces
 * the camera (`style.labelMode`) has it over the picture at any angle and in any size.
 */
export const NodeLabel = memo(function NodeLabel(props: NodeLabelProps) {
  const { kind, placement, in3d, billboard, nodeId } = props
  const low = useLowView() && in3d
  // A bar of a Sankey is too slim to carry its name: its words lie beside it (../sankey/SankeyLabels.tsx).
  const bar = useDoc((s) => nodeId !== undefined && (sankeyLaid(s.doc, nodeId)?.bars.some((one) => one.id === nodeId) ?? false))
  const label = displayText(props.label, props.style.font)
  if (label === '' || bar) return null
  const shown = { ...props, label }
  const upright = standsUp(low, in3d, billboard)
  // A document is read from its marks as typed, not from the words as a name is drawn.
  if (props.asDocument) return <DocumentLabel {...props} upright={upright} />
  // Free text is its label, and a zone's title belongs to its corner: neither has a body to float above.
  if (kind === 'text') return upright ? <StandingText {...shown} /> : <FaceLabel {...shown} />
  if (placement === 'corner') return upright ? <StandingText {...shown} /> : <CornerTitle {...shown} />
  if (placement === 'below') return low || (in3d && captionFloats(props)) ? <FloatingLabel {...shown} /> : <Caption {...shown} />
  return upright ? <FloatingLabel {...shown} /> : <FaceLabel {...shown} />
})
