import { useFrame } from '@react-three/fiber'
import { useEffect, useRef } from 'react'
import { BufferAttribute, BufferGeometry, Mesh, MeshBasicMaterial, Vector3 } from 'three'
import type { Camera, Group, Material, Object3D, WebGLRenderer } from 'three'
import { connectorLook, playbackIsAnimating, stagePicture, stageTies, stationLook, stepShapes } from '../../factory'
import { pictureIsSingle } from '../../factory/workShown'
import { nameBehind, NAME_HIDDEN, standsIn } from '../../geometry/behindBodies'
import type { Bodies, NameLies } from '../../geometry/behindBodies'
import { barLength } from '../../geometry/sankeyBar'
import { brandTypeOf } from '../../look/brandType'
import type { BrandType } from '../../look/brandType'
import { backgroundOf } from '../../model/backgroundOf'
import { resolveTextColor } from '../../model/colors'
import { nodeLabelPlacement } from '../../model/defaults'
import { nodeStandingHeight, rotateLocal } from '../../model/geometry'
import { labelFloats } from '../../model/labelFloats'
import { isLayerVisible } from '../../model/layers'
import type { WorkspaceNames } from '../../model/linkedDiagram'
import { shapeFacePicture } from '../../model/pictureFill'
import { cornerDrawn, radiusDrawn } from '../../model/radiusWord'
import { readSankeys } from '../../model/sankey'
import type { ArchDocument, ID, NodeItem, ShapeFont, Size3, Vec3 } from '../../model/types'
import { wordsAreAll } from '../../model/wordsAreAll'
import { titleOnTab, zoneFrame } from '../../model/zoneWords'
import { selectionDrawn, shapeDrawnHovered, shapeDrawnSelected } from '../../store/canvasToolsHidden'
import { useDoc } from '../../store/docStore'
import { useDocWithShapesOnStage, withShapesOnStage } from '../../store/shapeOnStage'
import { freshSession, useUI } from '../../store/uiStore'
import { useWorkspaceNames } from '../../ui/linkedDiagram/workspaceNames'
import { zoneWallsInUse } from '../../ui/settings/zoneWallChoices'
import { markRooms } from '../breakpoints/markRooms'
import { bridge, invalidate } from '../bridge'
import { isNumbersLine, LINE_RIM } from '../factory/badgePaint'
import { badgeBox, badgeClears, badgeSpot, pinUnder } from '../factory/badgeRules'
import { readStageFrame, stageFrame } from '../factory/frame'
import { itemBoxes } from '../factory/itemPlaces'
import { createPlate, setPlate } from '../factory/plate'
import type { Plate } from '../factory/plate'
import type { Box } from '../factory/plateLayout'
import { BARS_READ_EVERY, captionIsBare, selectionBarRead, setTextBoxes, stageBars, textBoxesOf } from '../factory/stageText'
import { whichBeats } from '../factory/waitRules'
import { signPlace } from '../factory/waitSource'
import { GHOST_THRESHOLD, layerPresence } from '../layerDive'
import { momentOf } from '../layerMotion/frameOfTheLoop'
import { badgeDrawn, badgeSpot as chipSpot } from '../nodes/badgeLayout'
import { towardEye } from '../edges/headPlaced'
import { signEndsAt, signSide } from '../cornerMarks/zoneSignRules'
import { captionWidth, cornerTitle, faceLabelBox, nameOnStage, nameTop, standingSize } from '../nodes/labelLayout'
import { displayText, wrapLines } from '../nodes/labelText'
import { lowView } from '../nodes/labelView'
import { nameLoadNow } from '../nodes/nameLoad'
import type { NameLoad } from '../nodes/nameLoad'
import { litNameClear } from '../nodes/ring'
import { fontVariant } from '../nodes/textFit'
import { cubeCorner } from '../stage/cubeShown'
import { handedToTheStage } from '../readersStage'
import { wheelTurnsMade } from '../stage/framings'
import { framingIsAutomatic, stageBetweenSizes } from '../stage/Rig'
import { nodeThroughSheets, pointUnderFloor, underFloorOf } from '../stage/sheets/floorView'
import { surfacesKey } from '../stage/sheets/surface'
import type { SheetsUI } from '../stage/sheets/surface'
import { useGraphicsEpoch } from '../stageSurface'
import { amountsWithRoom } from './amountUnderName'
import type { AmountLies } from './amountUnderName'
import { barTopSeen, boxRound } from './barTop'
import { connectorLines, connectorWords, hidingBodies } from './behindOnStage'
import { nameAsDrawn, nameCounts, namesBegun, namesForEverything, namesOpeningHeld, namesOpeningOver, NOTHING_SAID, noteLines, noteNamesUnder, sayNamesArriving, sayNamesOnPlates, sayNamesUnderPoint, smallName, smallNames, smallNamesEpoch, stackAsked } from './index'
import { lineHangs, namesComeFirst, NO_LINES_PLACED, placeLines } from './linesAfter'
import type { LineAsk, LinesPlaced } from './linesAfter'
import type { SmallName } from './index'
import { barredPlaces, barsAfter, barsAsLinesStand, barsBefore, drawingBegins, drawingLaidOut, NO_BARS, STAGE_UNSEEN, triesAgainAt } from './nameBars'
import type { NameBars, StageStood } from './nameBars'
import { readableName } from './firstLine'
import { penSeedOfName } from './nameByPen'
import { sheetsSeen } from './sheetsSeen'
import { homeAtRest } from './homeKept'
import type { NameAside } from './homeKept'
import { barsByHand, sidesAsLaid } from './sideAsLaid'
import type { BarAsLaid } from './sideAsLaid'
import { lineInRoom, lineUnderSaid, measuredLine, nameBlocks } from './nameLink'
import type { MeasuredLine, NameLines } from './nameLink'
import { brandFontFor, loadNameFonts, measureName, monoFontsFor, pageHasMonoFace, paintName, plateOffset, plateOver, tabKey, tabReach } from './namePaint'
import type { NameTab, NameWords } from './namePaint'
import { roomBeforeMark, roomInZone, titleLines } from './titleMark'
import { arcShare, atRest, awaitsSize, boxesMeet, breakMeasure, cameraTaken, captureIsClip, choiceSeen, cornersOnFace, endsWork, forcedNames, isSmall, layOutNames, lineWidth, lingers, looksForTabs, NAME_AIR, NAME_GONE, namesArriving, NO_CHOICE, NAME_ORDER, NAME_REFRESH, NAME_REST, NAME_STILL_HIDDEN, NO_STAGE, nameBlock, nameDrawOrder, nameFades, nameGround, nameInMono, nameOrder, namesAlone, namesInHand, nameStageKey, nameTie, ownSize, rankedBy, readableSize, readAgainst, restsAsOpened, seenAcross, sizeBehind, sizeWaited, stageRemembered, stepClock, stepName, tabInZone, tabSeen, tieOutOf, titleInCorner, titleOnTabAt, whoseLine } from './nameRules'
import type { ChoiceKept, NameAsk, NameClock, NameLayout, NamePlace, NameRank, NameShown, NameSign, NameSpot, NameStage, NameTie, Pt, ZoneOfTab } from './nameRules'
import { onPlate, pointedByItsName, useNamePointer } from './platePress'
import { titleAgainst } from './standsOn'
import { tagStanding } from './tagStanding'
import { notesStoodOn, tagsOverTags, tagsOverWords, textAndNoteBoxes, wordsSeen, wordsStanding } from './textsAndNotes'
import type { LabelView, WordsBlock } from './textsAndNotes'
import { drawnBaseY } from './travelling'

/**
 * The readable names of the shapes on the stage (the rule is
 * `nameRules.ts`). A name whose own size on screen is under the least size of read words (11 px, or the size
 * it is drawn at when that is smaller) is drawn once more at that size, facing the screen, in its own ink on a
 * soft rim, where it has room; while it shows, the drawing's own name steps back to nothing. From the floor on
 * a name is the drawing's own, untouched. Both interfaces; free text, notes and connectors' labels are not names.
 *
 * Where a name is seen depends on the camera, so the names are laid out as the frame is drawn, with the camera
 * of that very drawing, as the lines under shapes are (`StationBadges.tsx`). Two layouts, each in the
 * `onBeforeRender` of a mesh of no size among the solid things: at render order -1 the names in hand (they say
 * `hand` to the book of `stageText.ts`: a line that is not kept gives way to them), and at 1, after the lines
 * (0), every other name (`names`: the tags give way to them). The signs are laid out before both (-2). With a
 * choice of "Shapes show" on both are made at the first one's turn, and the lines of that drawing have the room
 * the names leave (`linesAfter.ts`: the names first, the lines after).
 *
 * A plate must be in the drawing before a layout can show it: three.js gathers what it draws before any
 * `onBeforeRender` runs. On the stage a name's plate joins the drawing after the one whose layout first wanted
 * it; in a capture, which has no next drawing, every name has its plate in the drawing at nothing.
 *
 * Softly: a name comes and goes in 150 ms and changes place by going there and coming here (`stepName`); the
 * shape pointed at is named in the next drawing and stays named 0.3 s after the pointer has left; a person who
 * asked for reduced motion sees no fade. Every time is counted from the seconds the frame callbacks are handed,
 * never from the page's clock: a clip, and a stage that is driven drawing by drawing, play the same rule at
 * their pace, and two recordings of one record show the same names.
 *
 * Each readable name is a mesh `name:<shape id>` in the group `shape-names`; its `userData` says `box` (pixels
 * of the stage, y down), `place`, `hand`, `near` (its middle is nearest its own shape), `strength`, `shown`
 * (how far it has come, 0 to 1), `out` (how far beyond its place a name in hand stands that found none of its
 * places free), `tie` (the hairline to its shape where it does not stand under it), `lines` (the words it is
 * painted in, line by line) and `pen` (true where the pen writes it). The group says what the
 * drawing was laid out among: `signs`, `piles` (the work that rests at the shapes, as it is drawn), `tabs`,
 * `before`; with a choice of "Shapes show" on `hung` (every line of the stage with its shape, where it hangs once
 * the names stand), `over` (the shapes whose line hangs over them for want of room under their name) and
 * `waiting` (the shapes whose line has no room at either place); and `arrivals`: how many drawings were laid out as an opening is because the camera had come to rest
 * where the app's own framing put it (`restsAsOpened`).
 */

/** The names in hand are laid out before the lines, every other name after them. */
const FIRST_ORDER = -1
const SECOND_ORDER = 1
/** The camera is at rest when its matrices have not changed for this long: in milliseconds, for the one drawing asked for then. */
const REST_MS = NAME_REST * 1000
/**
 * A diagram that has just come onto the stage is still arriving for this long (its camera is put in place, its
 * pictures and fonts land, the lines under its shapes come up): until then nothing is kept from one drawing to
 * the next, so that the names it opens with are the names of the order alone, the same on every opening.
 */
const OPENING_MS = 2500
/** The same in seconds of drawings. */
const OPENING = OPENING_MS / 1000

/** The stage as the names remember it: the document, the diagram on it, flat or 3D, the interface. */
function stageOn(doc: ArchDocument, ui: { viewMode: string; appMode: string }): string {
  return nameStageKey({ doc: doc.id, diagram: doc.openDiagramId, view: ui.viewMode, app: ui.appMode })
}

/** One shape that has a name, as the document has it. */
interface Named {
  id: ID
  node: NodeItem
  text: string
  /** What it says on a line under its own, of its shape's link or of its account's id (`lineUnderSaid`); null for a name that says none. */
  link: string | null
  /**
   * That line as the stage shows it: `link`, cut again where it is the line under the title of a zone that is
   * seen to have less room for it (`fitLineUnder`). `room`: what it was last cut for. `measured`: its letters
   * as they are painted at the size this block was made for.
   */
  under: { line: string | null; room: number; measured: MeasuredLine | null }
  /** Its words are less than its shape's label (`readableName`): the label stays drawn beside it. */
  labelStays: boolean
  lies: 'under' | 'face' | 'corner'
  bold: boolean
  italic: boolean
  /** Its shape says the monospace font: the page is asked for the face of the font. */
  saysMono: boolean
  /** It is broken, measured and painted in the monospace font (`nameInMono`). */
  mono: boolean
  /** The font of the brand that it is broken, measured and painted in, where its shape says no font. */
  type: BrandType | undefined
  /** Its seed text where the pen writes it (`penSeedOfName`), with what that was answered for; null until it is asked. */
  pen: { load: NameLoad; drawnAt: number; besideByPen: boolean | undefined; seed: string | undefined } | null
  ink: string
  rim: string
  /**
   * What its rim is painted against on the stage as it is drawn (`readAgainst`): `rim` for every name but the
   * title of a zone, which at its places in the zone is read against the floor of its zone, and on a tab
   * against that tab (`titleAgainst`).
   */
  against: { rim: string; floor: string | null; tab?: string }
  ends: boolean
  zone: boolean
  degree: number
  area: number
  index: number
  /** The size its lines and its block were made for, the width of the picture before it then, and what they came to. */
  madeFor: number
  madeSign: number
  /** The room that broke its lines then. */
  wrapAt: number
  lines: string[]
  width: number
  height: number
  /**
   * Its lines as the document breaks them, with the block they take: what the title of a zone that opens a
   * diagram is measured by before the mark of its zone, and what it goes back to.
   */
  drawn: { own: string[]; width: number; height: number }
  /** Where the drawing's own name lies on its shape or under it, for what may stand before it (`liesAt`): undefined until it is asked, null for a name that lies nowhere. */
  lying: Pick<NameLies, 'corners' | 'widths'> | null | undefined
  /** What its lines were last looked at for before the mark of its zone (`breakBeforeMark`): the room there, and where it was drawn. */
  beforeMark: string
  /**
   * Its second block, for where its lines find no free place (`nameBlocks`): its words on two lines, or for a
   * name that says a link its own lines without the link's; null for a name that has none.
   */
  two: { lines: string[]; width: number; height: number } | null
  /** The last layout stood it by its second block. */
  onTwo: boolean
  /** The amount of a bar of a Sankey, which stands under its name in the 3D view where there is room (`amountUnderName.ts`); null for every other shape. */
  amount: string | null
  /** Its blocks with the amount under the lines `own`, and at the end of the last of them, at the size `size`, as they were last asked for. */
  withAmount: { own: readonly string[]; size: number; under: NameLines; inRow: NameLines | null } | null
  /** How its block lay with the amount in the last drawing; null where the amount was not there. */
  amountStood: AmountLies | null
  plate: Plate | null
  /** The last layout chose it: its plate is in the next drawing. */
  wanted: boolean
  /** The place it has on the stage, and how far out it stands there; null while it does not show. */
  place: NamePlace | null
  out: number
  /** The place it had at the last rest with nothing in hand: where it goes back to when a name in hand has pushed it aside. */
  home: NamePlace | null
  /** For a title that stood round its zone then: which of those places it had (`NamePut.out`). */
  homeOut: number
  /** The same for a name that stood on two lines then: on one line it has none to go back to. */
  homeOnTwo: NamePlace | null
  /** Why it stands elsewhere than at its own place (`homeKept.ts`). */
  aside: NameAside
  /** In the drawing in hand: where its plate is pinned, as seen. */
  spot: Pt | null
  /** In the drawing in hand: what the sheets between its shape and the eye let through, 1 with none in between. */
  through: number
  /** The small name that stepped back for it, and what was written to it. */
  stepped: SmallName | null
  /** What is drawn of it: where, and how far it has come or gone. */
  shown: NameShown
  /** What its plate was last painted from, and the hairline that is on it. */
  words: NameWords | null
  tie: NameTie | null
  /** How much longer that hairline is than that of a name at its place. */
  tieOut: number
  /** The tab that is on its plate, under the title of a zone in its own corner. */
  tab: NameTab | null
  /** In the drawing in hand: what that tab is asked by, where the stage lays the lying title of its zone on one (`tabAsked`). */
  tabAt: TabAsked | null
  /** The size its readable words are painted at, in pixels: the floor's, and larger for a name that a shape hides (`sizeBehind`). */
  size: number
  /** The body of a shape stood before it in the last drawing it was looked at in: while the camera moves it is so until little of it is left there. */
  behind: boolean
  /** It was small in the last drawing it was measured in: while the camera moves it turns back only from its floor and a quarter. */
  small: boolean
  /** How high its letters are seen where it lies in its drawing, in pixels, as they were last measured; null before. */
  own: number | null
  /** When it last lost its place, on the names' clock: it does not come again at the next fresh layout of that move. */
  leftAt: number
  /** The places it does not try again until the stage changes (`nameBars.ts`). */
  bars: NameBars
}

/**
 * What the small tab under the readable title of a zone is asked by: the zone as it stands, its north-west
 * corner as it is seen, the pixels that a unit of its title covers, and where the readable title begins on it
 * (`titleOnTabAt`).
 */
interface TabAsked {
  zone: ZoneOfTab
  corner: Pt
  pixelsPerUnit: number
  begins: Pt
}

/** The corner of a zone as its title is asked by it, with the block of that title. */
type TitleCorner = Pick<NameAsk, 'width' | 'height' | 'picture' | 'arc'> & { corners: readonly Pt[] }

/**
 * What the tab under the readable title of this zone is asked by, where the stage lays the lying title of the
 * zone on a tab. Null where its style lays none, where its floor draws a picture (the title keeps the plate it
 * has there), where the tab of the stage or the tab as large as it would be drawn is cut to a round floor
 * (`tabSeen`): a pill, a circle, a zone with round corners that its tab ends in, and where the tab would leave the zone as that is seen
 * (`tabInZone`): in a tilted view, and in a zone that is turned or seen from behind. The readable title then
 * stands as in a zone with no such word.
 * `size`: the letters of the readable title, in pixels.
 */
function tabAsked(doc: ArchDocument, node: NodeItem, stands: Size3, signWidth: number, title: TitleCorner, pixelsPerUnit: number, size: number): TabAsked | null {
  if (!titleOnTab(node.kind, node.style) || shapeFacePicture(doc, node)) return null
  const zone = {
    size: stands,
    rotation: node.rotation,
    fontSize: node.style.fontSize,
    signWidth,
    radius: radiusDrawn(node.kind, stands, node.style),
    cut: cornerDrawn(node.kind, stands, node.style)?.cut ?? false,
    lineWidth: node.style.strokeWidth,
    walls: zoneWallsInUse(),
    frame: zoneFrame(node.kind, node.style),
  }
  const [corner] = title.corners
  const begins = titleOnTabAt(zone, pixelsPerUnit, size)
  if (!begins) return null
  // The tab as it would be drawn under the title in its corner.
  const box = titleInCorner({ ...title, onTab: begins }, title.corners)
  const tab = tabSeen(zone, corner, pixelsPerUnit, box, size)
  return tab && tabInZone(tab, box, title.corners) ? { zone, corner, pixelsPerUnit, begins } : null
}

/** The tab under a title that stands at `put`, as the drawing in hand sees its zone: none but in its own corner. */
function tabUnder(named: Named, put: { place: NamePlace; box: Box }): NameTab | null {
  const { tabAt, words } = named
  const paint = named.against.tab
  if (put.place !== 'corner' || !tabAt || !words || paint === undefined) return null
  const seen = tabSeen(tabAt.zone, tabAt.corner, tabAt.pixelsPerUnit, put.box, words.size)
  return seen && { ...seen, paint }
}

/** The shape whose name is open in its field, or null. */
const nameBeingTyped = ({ editing }: Pick<ReturnType<typeof useUI.getState>, 'editing'>): ID | null => (editing?.type === 'node' ? editing.id : null)

/** Where a name stands and where it goes back to. */
type Stands = Pick<Named, 'place' | 'out' | 'onTwo' | 'home' | 'homeOut' | 'homeOnTwo'>

/** The names of the page as they stood when a capture began, for the page once it is over. */
interface PageNames {
  /** What was on the stage then (`stageOn`). */
  key: string
  /** The count of `namesBegun` then: with another one the capture shows a recording. */
  begun: number
  /** How the camera stood at the last rest (`motion.home`). */
  camera: Float64Array
  stand: ReadonlyMap<ID, Stands>
}

/** The lines a name is painted in: its own, or those of its second block where the layout stood it so; with the amount where that has room. */
function linesOf(named: Named, onTwo: boolean, amount: AmountLies | undefined): readonly string[] {
  const own = onTwo && named.two ? named.two.lines : named.lines
  const made = amount && blocksWithAmount(named, own)
  return (made && (amount === 'in row' ? made.inRow : made.under)?.lines) || own
}

/** The first of those lines that is no word of the name itself: what the shape links to, the amount of a bar, or both; undefined where none is. */
function linkFrom(named: Named, lines: readonly string[]): number | undefined {
  const own = named.withAmount?.under.lines === lines ? named.withAmount.own : lines
  if (named.link !== null && own === named.lines) return own.length - 1
  return own === lines ? undefined : own.length
}

/** Where a name stands on the stage as the last drawing laid it out; null while it does not show. */
const spotOf = (named: Named): NameSpot | null => (named.place !== null ? { place: named.place, out: named.out } : null)

const point = new Vector3()
const other = new Vector3()
const nearEnd = new Vector3()
const farEnd = new Vector3()
const NO_BOXES: readonly Box[] = Object.freeze([])
const NOWHERE: ReadonlyMap<ID, Box> = new Map()

/** The choice each view opens with: the store's own word. */
const OPENS_WITH: Readonly<Record<string, string>> = freshSession().lens

/**
 * A choice of "Shapes show" is on in a view that opens with nothing chosen: the names are laid out as with
 * nothing chosen, and the lines have the room they leave (`linesAfter.ts`). Not in a view that opens with a
 * choice that reads a run (`namesComeFirst`): the stage in hand is laid out as it always was.
 */
function linesChosen(): boolean {
  const ui = useUI.getState()
  return namesComeFirst(String(ui.lens[ui.factoryView]), OPENS_WITH[ui.factoryView])
}

/**
 * True for a line its shape wears with nothing chosen too, whatever a hand does: in Build the line of a shape's
 * numbers where one of them is the person's own (`badgeOf` of src/factory/stage.ts), which "Numbers" prints as
 * it is. With a choice on it is the one line the names are laid out with.
 */
function wornWithNothingChosen(badge: { set?: boolean }): boolean {
  const ui = useUI.getState()
  return ui.factoryView === 'build' && isNumbersLine(ui.lens[ui.factoryView]) && badge.set === true
}

/** The names that stand under their shapes in a layout, each with its box: what hangs under a shape hangs under them. */
function namesUnder(layout: NameLayout): Map<ID, Box> {
  const under = new Map<ID, Box>()
  for (const put of layout.names.values()) if (put.place === 'under') under.set(put.id, put.box)
  return under
}

function noRaycast(): void {
  /* a plate is not asked by its mesh, which lies where its shape is: the group answers for all of them (platePress.ts) */
}

/** Where a point of the stage's content is seen, in pixels of the stage from its top left corner; null behind the camera. Changes `world`. */
function seenAt(world: Vector3, root: Object3D, camera: Camera, width: number, height: number): Pt | null {
  world.applyMatrix4(root.matrixWorld).project(camera)
  if (!(world.z > -1 && world.z < 1)) return null
  return { x: (world.x * 0.5 + 0.5) * width, y: (0.5 - world.y * 0.5) * height }
}

/** One unit of the drawing up the page from a block of words, as the camera sees it. */
const lifted = new Vector3()
const upward = new Vector3()

/**
 * Where a block of words that stands and faces the camera is seen; null behind the camera. `foot` is the middle
 * of its lower edge among the stage's content. Such a block is as large on the page as one unit of the drawing
 * is at its foot, whichever way the camera looks. Changes `foot`.
 */
function standingSeen(foot: Vector3, block: WordsBlock, root: Object3D, camera: Camera, width: number, height: number): Box | null {
  const scale = upward.setFromMatrixColumn(root.matrixWorld, 1).length()
  lifted.copy(foot).applyMatrix4(root.matrixWorld).add(upward.setFromMatrixColumn(camera.matrixWorld, 1).multiplyScalar(scale)).project(camera)
  const at = seenAt(foot, root, camera, width, height)
  return at && wordsSeen(block, at, at.y - (0.5 - lifted.y * 0.5) * height)
}

/** The point of the stage at the height `y` that is seen at a place of the frame; null where the line of sight never comes to that height. */
function groundAt(camera: Camera, x: number, y: number, height: number, frameWidth: number, frameHeight: number): { x: number; z: number } | null {
  const across = (x / frameWidth) * 2 - 1
  const up = 1 - (y / frameHeight) * 2
  nearEnd.set(across, up, -1).unproject(camera)
  farEnd.set(across, up, 1).unproject(camera)
  const fall = farEnd.y - nearEnd.y
  if (Math.abs(fall) < 1e-9) return null
  const along = (height - nearEnd.y) / fall
  return { x: nearEnd.x + (farEnd.x - nearEnd.x) * along, z: nearEnd.z + (farEnd.z - nearEnd.z) * along }
}

/** The pieces of work that rest at a shape in the drawing in hand: filled anew for each. */
const resting = new Set<number>()

/**
 * The pile of work at the shapes as this drawing has it: every piece of work of the
 * run's picture that rests at a shape (in line at its door, worked on at its north edge, held beside it), by
 * the boxes the work's own view draws it in: its tile and what the tile carries. Work on its way along a
 * connector is not among them: a name does not come and go as work passes. Nothing with no run on the stage.
 */
function pilesSeen(camera: Camera, width: number, height: number): readonly Box[] {
  const picture = stagePicture()
  if (!picture) return NO_BOXES
  resting.clear()
  for (const item of picture.resting) resting.add(item.item)
  return itemBoxes(resting, camera, width, height)
}

let stillAsked: MediaQueryList | null | undefined

/** True for a person who asked for reduced motion: names come and go without a fade. */
function prefersStill(): boolean {
  if (stillAsked === undefined) stillAsked = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null
  return stillAsked?.matches === true
}

/**
 * True of the box of the stage's book that is the bar over a selection: THE BOX OF THE SAME READING, itself
 * (`selectionBarRead` of factory/stageText.ts). The bar's box on the page at this moment, held against a reading a
 * quarter second old, was another box whenever the bar had just moved.
 */
function isBar(box: Box, bar: Box): boolean {
  return box === bar
}

/** A mesh of no size that writes nothing: drawn among the solid things, its `onBeforeRender` lays names out. */
function layoutMesh(name: string, order: number): { mesh: Mesh; dispose: () => void } {
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(9), 3))
  const material = new MeshBasicMaterial({ colorWrite: false, depthWrite: false, depthTest: false })
  const mesh = new Mesh(geometry, material)
  mesh.name = name
  mesh.visible = false
  mesh.frustumCulled = false
  mesh.matrixAutoUpdate = false
  mesh.renderOrder = order
  mesh.raycast = noRaycast
  return {
    mesh,
    dispose: () => {
      geometry.dispose()
      material.dispose()
    },
  }
}

/** Writes how much of a small name is left to everything it is drawn from: 1 puts it back whole. */
function paintSmall(name: SmallName, left: number): void {
  const strength = name.strength * left
  const words = strength * (name.words ?? 1)
  name.object.traverse((object) => {
    const text = object as Object3D & { fillOpacity?: number; material?: Material | Material[] }
    if (typeof text.fillOpacity === 'number') {
      // The text renderer reads this in its own `onBeforeRender`, after the names' layouts.
      text.fillOpacity = words
      for (const material of Array.isArray(text.material) ? text.material : text.material ? [text.material] : []) {
        if (material.depthWrite !== words >= 1) material.depthWrite = words >= 1
      }
      return
    }
    if (!text.material) return
    for (const material of Array.isArray(text.material) ? text.material : [text.material]) {
      // A name painted with the system's fonts, and a tag that is see-through already: as their own painters
      // write them. A solid tag is left as it is (whether a surface is see-through is compiled into its shader):
      // it leaves the drawing with its name, one drawing later.
      if (material.transparent && material.opacity !== strength) material.opacity = strength
    }
  })
  const there = left > 0
  if (name.object.visible !== there) name.object.visible = there
}

/**
 * The open diagram with every shape as the stage draws it: under a phase from which on a shape stands elsewhere
 * or is another shape, the names are made from, laid out among and pinned to the shapes that are drawn.
 */
const diagramAsDrawn = (): ArchDocument => withShapesOnStage(useDoc.getState().doc)

/**
 * The shapes of the open diagram that have a name, as the stage draws them (`doc` is `diagramAsDrawn`): made again
 * when that diagram changes, and when the workspace says its diagrams' names (`links`: what a Diagram shape's link is named with).
 */
function gather(doc: ArchDocument, links: WorkspaceNames, before: ReadonlyMap<ID, Named>): Map<ID, Named> {
  const { degree, starts } = rankedBy(doc)
  const background = backgroundOf(doc)
  const brandType = brandTypeOf(doc.settings)
  const named = new Map<ID, Named>()
  let index = 0
  for (const node of Object.values(doc.nodes)) {
    const at = index++
    // Free text and notes are their own words, not names: the shapes that no name lies on either (`textAndNoteBoxes`).
    if (wordsAreAll(node)) continue
    const said = lineUnderSaid(node, links)
    // The title of a zone is whole in its own corner; any other label of many lines is named by its first.
    // A Diagram shape with no name of its own is named by its link, as under the shape.
    const read = (font?: ShapeFont): { text: string; link: string | null; whole: boolean } => {
      const label = displayText(node.label, font)
      const { text: own, whole } = node.kind === 'zone' ? { text: label, whole: true } : readableName(label)
      return { text: own === '' ? (said ?? '') : own, link: own === '' ? null : said, whole }
    }
    // A shape that says the monospace font is named in it, every blank of its name kept, where the page has the face and the font draws every letter.
    const saysMono = node.style.font === 'mono'
    const inFont = saysMono && pageHasMonoFace() ? read('mono') : null
    const mono = inFont !== null && nameInMono(node.style.font, true, inFont.text, inFont.link)
    const { text, link, whole } = inFont !== null && mono ? inFont : read()
    if (text === '') continue
    const type = node.style.font === undefined ? brandType : undefined
    const amount = barLength(doc, node.id)?.amount ?? null
    const was = before.get(node.id)
    if (was && was.node === node && was.amount === amount && was.index === at && was.link === link && was.mono === mono && was.type === type && was.rim === (was.lies === 'face' ? node.style.fill : background)) {
      was.degree = degree.get(node.id) ?? 0
      was.ends = endsWork(doc, node, starts)
      named.set(node.id, was)
      continue
    }
    const placement = nodeLabelPlacement(node)
    const lies = placement === 'below' ? 'under' : placement === 'corner' ? 'corner' : 'face'
    // What the words are read against: the shape's fill for a name that belongs on its face, else the diagram's ground.
    const rim = lies === 'face' ? node.style.fill : background
    // What it kept of its second block holds while that block is of the same kind: a link that comes or goes makes it another.
    const sameBlocks = was !== undefined && (was.link === null) === (link === null)
    named.set(node.id, {
      id: node.id,
      node,
      text,
      link,
      under: { line: link, room: Number.POSITIVE_INFINITY, measured: null },
      labelStays: !whole,
      lies,
      bold: node.style.bold,
      italic: node.style.italic,
      saysMono,
      mono,
      type,
      pen: null,
      ink: resolveTextColor(node, background),
      rim,
      // The title of a zone has a floor, laid over what the stage draws under its zone: said in each drawing in which that turns (`readTitles`).
      against: { rim, floor: null },
      ends: endsWork(doc, node, starts),
      zone: node.kind === 'zone',
      degree: degree.get(node.id) ?? 0,
      area: node.size.width * node.size.depth,
      index: at,
      madeFor: -1,
      madeSign: 0,
      wrapAt: 0,
      lines: [],
      width: 0,
      height: 0,
      drawn: { own: [], width: 0, height: 0 },
      lying: undefined,
      beforeMark: '',
      two: null,
      onTwo: sameBlocks && was.onTwo,
      amount,
      withAmount: null,
      amountStood: was?.amountStood ?? null,
      plate: was?.plate ?? null,
      wanted: was?.wanted ?? false,
      place: was?.place ?? null,
      out: was?.out ?? 0,
      home: was?.home ?? null,
      homeOut: was?.homeOut ?? 0,
      homeOnTwo: sameBlocks ? was.homeOnTwo : null,
      aside: was?.aside ?? null,
      spot: null,
      through: 1,
      stepped: was?.stepped ?? null,
      shown: was?.shown ?? NAME_GONE,
      words: null,
      tie: was?.tie ?? null,
      tieOut: was?.tieOut ?? 0,
      tab: was?.tab ?? null,
      tabAt: null,
      size: 0,
      behind: was?.behind ?? false,
      small: was?.small ?? false,
      own: null,
      leftAt: was?.leftAt ?? Number.NEGATIVE_INFINITY,
      bars: was?.bars ?? NO_BARS,
    })
    was?.plate?.forget()
  }
  return named
}

/**
 * A floor is made for a zone and for no other shape: at its places in the zone its title is read against the
 * floor of the zone over what the stage draws under the zone in this drawing, the sheet of its layer and the
 * zones round it among it. Outside its zone the title keeps the ground.
 */
function readTitles(named: ReadonlyMap<ID, Named>, doc: ArchDocument, ui: SheetsUI): void {
  for (const one of named.values()) if (one.zone) one.against = titleAgainst(doc, one.node, ui)
}

/** How wide the picture before the title of a zone is on the stage: 0 for every other name, and while the picture has not come. */
const signBefore = (named: Pick<Named, 'lies' | 'node'>): number => (named.lies === 'corner' ? signSide(named.node) : 0)

/** True where the block of a name was made for another size, or for a title that began elsewhere in its row. */
const blockIsOld = (named: Named, drawnAt: number): boolean => named.madeFor !== drawnAt || named.madeSign !== signBefore(named)

/** The lines of a name as the document breaks them at the size it is drawn at, and its block at the floor's size. */
function makeBlock(named: Named, drawnAt: number): void {
  const { node } = named
  const fontSize = node.style.fontSize
  // The room of the shape as it stands wraps its name: the name stays level however the shape is rotated.
  const room = standingSize(node)
  const wrapAt = named.lies === 'under' ? captionWidth(room) : named.lies === 'corner' ? cornerTitle(room, fontSize, signBefore(named), radiusDrawn(node.kind, room, node.style)).width : faceLabelBox(node.kind, room, fontSize).maxWidth
  const variant = fontVariant(named.bold, named.italic)
  const own = wrapLines(named.text, wrapAt, breakMeasure(named.mono, drawnAt, variant, named.type))
  named.madeFor = drawnAt
  named.madeSign = signBefore(named)
  if (!named.behind || named.size === 0) named.size = readableSize(drawnAt)
  named.wrapAt = wrapAt
  named.under.measured = null
  named.under.line = lineUnderNow(named)
  const blocks = blocksOf(named, own)
  named.drawn = { own, width: blocks.first.width, height: blocks.first.height }
  named.lying = undefined
  named.beforeMark = ''
  takeBlocks(named, blocks)
}

/** Where the drawing's own name lies, by the block it was made for: level, `y` high. Null for the title of a zone: its places are its zone's corners. */
function liesAt(named: Named, y: number): NameLies | null {
  const { node, drawn: { own: lines }, madeFor: drawnAt } = named
  if (named.lying === undefined) {
    const variant = fontVariant(named.bold, named.italic)
    const widths = lines.map((line) => lineWidth(line, drawnAt, variant, named.type))
    const corners = named.lies === 'face' ? cornersOnFace(node.position, nameBlock(widths, drawnAt), faceLabelBox(node.kind, standingSize(node), node.style.fontSize)) : named.lies === 'under' ? nameOnStage(node)?.corners : undefined
    // The lines of a name in the monospace font begin at one left edge: each is looked at as wide as the name.
    named.lying = corners ? { corners, ...(named.mono ? {} : { widths }) } : null
  }
  return named.lying && { ...named.lying, y, lines }
}

/** The seed text of a name whose block is made, where the pen writes it: asked anew only where the drawing or the size of the name has changed. */
function penOf(named: Named, load: NameLoad, { besideByPen }: SmallName): string | undefined {
  const { node, madeFor: drawnAt, wrapAt, ink, rim: ground } = named
  if (named.pen?.load !== load || named.pen.drawnAt !== drawnAt || named.pen.besideByPen !== besideByPen) named.pen = { load, drawnAt, besideByPen, seed: penSeedOfName(load, { node, drawnAt, wrapAt, ink, ground, besideByPen }) }
  return named.pen.seed
}

/** How wide a line of a name is at the size its readable words are painted at. */
function floorWidth(named: Named): (line: string) => number {
  const size = named.size
  const variant = fontVariant(named.bold, named.italic)
  return (line) => measureName(line, size, named.bold, named.italic, named.mono ? 'mono' : named.type) || lineWidth(line, size, variant, named.type)
}

/** The two blocks a name is asked by at the floor's size, for its own words on these lines. */
function blocksOf(named: Named, own: readonly string[]): ReturnType<typeof nameBlocks> {
  return nameBlocks(own, named.under.line, named.lies, named.size, floorWidth(named))
}

/** The blocks of a name with the amount of its bar, for these lines of it; null for a name that has no amount to say. Made once for its lines and its size. */
function blocksWithAmount(named: Named, own: readonly string[]): Named['withAmount'] {
  const { amount, size } = named
  if (amount === null) return null
  if (named.withAmount?.own !== own || named.withAmount.size !== size) {
    const blockOf = (lines: string[]): NameLines => ({ lines, ...nameBlock(lines.map(floorWidth(named)), size) })
    named.withAmount = { own, size, under: blockOf([...own, amount]), inRow: named.link === null ? blockOf([...own.slice(0, -1), `${own[own.length - 1]} ${amount}`]) : null }
  }
  return named.withAmount
}

/** The line under a name as the room that its zone was last seen to have holds it, measured at the size its readable words are painted at. */
function lineUnderNow(named: Named): string | null {
  const { link, under } = named
  if (link === null || !Number.isFinite(under.room)) return link
  under.measured ??= measuredLine(link, floorWidth(named))
  return lineInRoom(under.measured, under.room - nameBlock([0], named.size).width)
}

/**
 * The line under the title of a zone, where the zone is seen to have `room` pixels for a block that begins
 * where its title does (`roomInZone`): the line is cut again so that it ends inside the zone. Looked at only
 * when the room has changed, and the name is made anew only when the line has: zooming paints it once for each
 * letter that comes or goes. The title's own lines stay as they are broken now.
 */
function fitLineUnder(named: Named, room: number): void {
  const { under } = named
  if (named.link === null || room === under.room) return
  under.room = room
  const line = lineUnderNow(named)
  if (line === under.line) return
  const own = named.lines.slice(0, -1)
  under.line = line
  const whole = blocksOf(named, named.drawn.own).first
  named.drawn = { own: named.drawn.own, width: whole.width, height: whole.height }
  takeBlocks(named, blocksOf(named, own))
}

/** A name is written at another size from now on: the same lines, each block as large as they are then. */
function writeAt(named: Named, size: number): void {
  if (named.size === size) return
  named.size = size
  named.under.measured = null
  const blocks = blocksOf(named, named.drawn.own)
  named.drawn = { own: named.drawn.own, width: blocks.first.width, height: blocks.first.height }
  takeBlocks(named, blocks)
}

/** A name stands by these blocks from now on, and its plate is painted anew. */
function takeBlocks(named: Named, { first, second }: ReturnType<typeof nameBlocks>): void {
  named.lines = first.lines
  named.width = first.width
  named.height = first.height
  named.two = second
  named.plate?.forget()
}

/**
 * The title of a zone that opens a diagram, where its block may be `room` wide in its corner before the mark of
 * its zone: its lines are those that `titleLines` gives it for where it is drawn now. Looked at only when the
 * room or where it is drawn has changed, and made anew only when its lines have: zooming paints a title once
 * for each change of its lines.
 */
function breakBeforeMark(named: Named, room: number): void {
  const drawn = named.shown.put?.place ?? null
  const lookedAt = drawn === null || drawn === 'corner' ? `${drawn} ${room}` : 'away'
  if (lookedAt === named.beforeMark) return
  named.beforeMark = lookedAt
  const own = titleLines(named.drawn.own, room, drawn, named.size, floorWidth(named))
  if (own === null) return
  const blocks = blocksOf(named, own)
  const { lines } = blocks.first
  if (lines.length !== named.lines.length || lines.some((line, at) => line !== named.lines[at])) takeBlocks(named, blocks)
}

/**
 * The shapes' readable names, while the switch of this browser is on (`useUI.names`, the command "Readable
 * names"). Turned off, nothing of the names is mounted: what `Names` takes down as it goes gives every small
 * name back whole and empties the book, so the stage is what it is without them. Turned on again they are laid
 * out as on a diagram that opens: nothing is kept.
 */
export function ShapeNames() {
  const on = useUI((s) => s.names)
  // Coming and going changes what the stage shows: one drawing is asked for either way.
  useEffect(() => {
    invalidate()
  }, [on])
  return on ? <Names /> : null
}

function Names() {
  const group = useRef<Group>(null)
  const namedRef = useRef<Map<ID, Named>>(new Map())
  const madeFor = useRef<{ doc: ArchDocument | null; links: WorkspaceNames; handed: number; fonts: number; under: string }>({ doc: null, links: undefined, handed: -1, fonts: 0, under: '' })
  const fonts = useRef(0)
  /** The font of the brand that the page was asked for: it is asked once for a drawing. */
  const typeAsked = useRef<BrandType | undefined>(undefined)
  const load = useRef<NameLoad | null>(null)
  /**
   * What the first layout of a drawing left for the second. `both`: a choice of "Shapes show" is on, and both
   * layouts were made at the first one's turn, before the lines (the names first, the lines after); `lines`:
   * where every line of that stage hangs once the names stand, under its shape or over it, and which wait;
   * `toolbar`: the bar over a selection, where the names of that drawing keep off it;
   * `lent`: the shapes whose line came up with a hand in that drawing (the first layout of the next still finds
   * those lines in the book, as they were drawn).
   */
  const hand = useRef<{ drawing: number; asks: NameAsk[]; stage: NameStage | null; layout: NameLayout | null; both: boolean; lines: LinesPlaced; done: number; settled: boolean; toolbar: Box | null; pointed: ID | null; whole: boolean; outlined: Set<ID>; lent: ReadonlySet<ID>; gave: ReadonlyMap<ID, readonly Box[]> }>({
    drawing: -1,
    asks: [],
    stage: null,
    layout: null,
    both: false,
    lines: NO_LINES_PLACED,
    done: -1,
    settled: false,
    toolbar: null,
    pointed: null,
    whole: false,
    outlined: new Set(),
    lent: new Set(),
    gave: new Map(),
  })
  const tabs = useRef<{ at: number; groups: Object3D[] }>({ at: Number.NEGATIVE_INFINITY, groups: [] })
  /** The shape the pointer was on in the last drawing, and when it left each shape it was on: a name stays 0.3 s after. */
  const pointer = useRef<{ last: ID | null; left: Map<ID, number> }>({ last: null, left: new Map() })
  /**
   * How the camera stood in the last drawing; the names' clock, stepped by the seconds each drawing is handed
   * (`tick`: those not yet counted, `delta`: those of the drawing in hand, `last`: what the frame callback was
   * handed for the drawing about to be made, 0 for a single picture); `fresh`: nothing is
   * kept, the names come from the order alone (a diagram has opened, another view, the other interface, a browser
   * that has shown nothing yet), until the first layout at rest, and in the one layout at a rest where the app's own
   * framing has put the camera (`restsAsOpened`; `arrivals`: how many of those there were); `key`: what was on the stage then; `refreshedAt`: when the
   * names were last laid out afresh, at rest or in the middle of a long move; `home`: how the camera stood at
   * the last rest with nothing in hand and nothing selected (on a stage that changed with a shape in hand: when
   * the names were laid out as if nothing were, `namesAlone`), and `atHome`: it stands so in the drawing in hand
   * (only then does a name go back to the place it had at that rest: after a camera move that place is another
   * view's, and a name that shows keeps the place it has); `guessed`: `home` was worked out with a shape or a
   * connector in a person's hand, not seen at a rest: once the hand is let go nothing is kept once more;
   * `sizeWaits`: how many drawings in a row have found the stage between two sizes (`sizeWaited`); `turns`: the
   * rig's count of the moves the person has asked of the camera, as the drawing came onto the stage (`cameraTaken`).
   */
  const motion = useRef<{
    camera: Float64Array
    home: Float64Array
    atHome: boolean
    /** After a recording: when the page's bars are there again to be read, on the page's clock (ms). */
    barsWait: number
    guessed: boolean
    clock: NameClock
    tick: number
    delta: number
    last: number
    clip: boolean
    /** The picture whose names were last laid out as for everything (`namesForEverything`); 0: none. */
    everything: number
    /** The count of `namesBegun` that the last drawing found. */
    begun: number
    fresh: boolean
    freshUntil: number
    arrivals: number
    sizeWaits: number
    turns: number
    key: string
    timer: number | null
    opened: number | null
    moving: boolean
    refresh: boolean
    refreshedAt: number
  }>({
    camera: new Float64Array(34),
    home: new Float64Array(34),
    atHome: false,
    barsWait: 0,
    guessed: false,
    clock: { now: 0, movedAt: Number.NEGATIVE_INFINITY },
    tick: 0,
    delta: 0,
    last: 0,
    clip: false,
    everything: 0,
    begun: namesBegun(),
    fresh: true,
    freshUntil: 0,
    arrivals: 0,
    sizeWaits: 0,
    turns: 0,
    key: NO_STAGE,
    timer: null,
    opened: null,
    moving: false,
    refresh: false,
    refreshedAt: 0,
  })
  /** The choice of "Shapes show" as the last drawing found it, and the places the names had as it left Nothing (`choiceSeen`). */
  const chosen = useRef<ChoiceKept>(NO_CHOICE)
  /** The names of the page while a capture goes on; null while none does. */
  const page = useRef<PageNames | null>(null)
  const meshes = useRef<{ first: Mesh; second: Mesh } | null>(null)
  /** The moment of the frame in hand on the wall's clock, as the stage's loop tells it: the one moment a shape on its way to another layer is asked of (`drawnBaseY`). */
  const wallAt = useRef(0)
  /**
   * What the stage stood like when a place was last kept from a name (`Named.bars`): once any of it changes,
   * every name tries every place again, at once. `drawings`: how the stage has stood over its last drawings,
   * for what is given back later (`nameBars.ts`). `again`: the one drawing asked for when a name is owed
   * another try at the places it has left, with the moment on the names' clock it is asked for.
   */
  const standing = useRef<{ doc: ArchDocument | null; selection: readonly ID[] | null; hand: string; lens: unknown; view: unknown; steps: readonly ID[] | null; drawings: StageStood; again: { at: number; timer: number } | null }>({
    doc: null,
    selection: null,
    hand: '',
    lens: null,
    view: null,
    steps: null,
    drawings: STAGE_UNSEEN,
    again: null,
  })
  /** Every place may be tried again. */
  const unbar = (): void => {
    for (const named of namedRef.current.values()) named.bars = NO_BARS
  }
  /** The names stand as they `stood`; with nothing said no name keeps a place, and each comes by the order alone. */
  const standAs = (stood?: PageNames['stand']): void => {
    for (const named of namedRef.current.values()) {
      const was = stood?.get(named.id)
      named.place = was?.place ?? null
      named.out = was?.out ?? 0
      named.onTwo = was?.onTwo === true && named.two !== null
      named.home = was?.home ?? null
      named.homeOut = was?.homeOut ?? 0
      named.homeOnTwo = was?.homeOnTwo ?? null
      named.aside = null
      named.leftAt = Number.NEGATIVE_INFINITY
    }
    unbar()
  }
  /**
   * The stage draws on demand: one drawing more at `at` on the names' clock, `now` being this drawing's; null
   * takes the asking back. A drawing that is asked for already and comes no later stands: where it comes too
   * soon (a run plays on, and the moment moves with it), that drawing asks again.
   */
  const drawAgainAt = (at: number | null, now: number): void => {
    const stood = standing.current
    if (stood.again && at !== null && stood.again.at <= at) return
    if (stood.again) window.clearTimeout(stood.again.timer)
    if (at === null) {
      stood.again = null
      return
    }
    const timer = window.setTimeout(
      () => {
        stood.again = null
        invalidate()
      },
      Math.max(0, at - now) * 1000 + 20,
    )
    stood.again = { at, timer }
  }

  // Basic never mounts the run: the frame about to be drawn is read here too, before everything else.
  useFrame(({ gl, size }) => readStageFrame(gl, size), -3)

  const putBack = (): void => {
    for (const named of namedRef.current.values()) {
      if (named.stepped) paintSmall(named.stepped, 1)
      named.stepped = null
    }
  }

  /** A name that neither shows nor fades gives its plate back: the stage holds a plate, with its canvas and texture, only for a name that is drawn. */
  const giveBack = (named: Named): void => {
    const plate = named.plate
    if (!plate) return
    group.current?.remove(plate.mesh)
    plate.dispose()
    named.plate = null
  }

  useEffect(() => {
    const root = group.current
    const first = layoutMesh('names:first', FIRST_ORDER)
    const second = layoutMesh('names:second', SECOND_ORDER)
    root?.add(first.mesh, second.mesh)
    meshes.current = { first: first.mesh, second: second.mesh }
    const all = namedRef.current
    const seen = motion.current
    const stood = standing.current
    const takeBack = sayNamesOnPlates((id) => {
      const named = namedRef.current.get(id)
      const put = named?.shown.put
      return named && put && named.shown.shown > 0 ? { place: put.place, box: put.box, size: named.size } : null
    }, () => [...namedRef.current.values()].flatMap((named) => (named.own === null ? [] : [{ id: named.id, onPlate: named.shown.put !== null && named.shown.shown > 0, high: named.shown.put !== null && named.shown.shown > 0 ? named.size : named.own }])))
    const takeBackUnder = sayNamesUnderPoint((at, answers) => {
      let found: Named | null = null
      for (const named of namedRef.current.values()) {
        const { plate, words, shown } = named
        if (!plate?.mesh.visible || !words || !shown.put || !(shown.shown > 0) || !(plate.mesh.userData.strength > 0)) continue
        // Of two plates that meet, the one that is drawn over the other.
        if ((!found || named.index > found.index) && onPlate(at, shown.put.box, words) && answers(named.id, shown.put.hand && shown.put.place !== named.home)) found = named
      }
      return found?.id ?? null
    })
    return () => {
      takeBack()
      takeBackUnder()
      meshes.current = null
      root?.remove(first.mesh, second.mesh)
      first.dispose()
      second.dispose()
      for (const named of all.values()) {
        if (named.stepped) paintSmall(named.stepped, 1)
        named.stepped = null
        named.plate?.dispose()
        named.plate = null
      }
      setTextBoxes('hand', NO_BOXES)
      setTextBoxes('handAsDrawn', NO_BOXES)
      setTextBoxes('names', NO_BOXES)
      noteNamesUnder(NOWHERE)
      noteLines(NOTHING_SAID)
      sayNamesArriving(false)
      if (seen.timer !== null) window.clearTimeout(seen.timer)
      if (seen.opened !== null) window.clearTimeout(seen.opened)
      if (stood.again) window.clearTimeout(stood.again.timer)
      stood.again = null
    }
  }, [])

  // Words painted before the label font arrived used a stand-in, and a canvas can be emptied with the graphics
  // context: every name is measured and painted again.
  const graphics = useGraphicsEpoch()
  useEffect(() => {
    let mounted = true
    const again = (): void => {
      if (!mounted) return
      fonts.current++
      invalidate()
    }
    again()
    void loadNameFonts().then(again)
    return () => {
      mounted = false
    }
  }, [graphics])

  // What the names are made from is read as the frame is drawn; whatever it is made from asks for a frame.
  const drawnDoc = useDocWithShapesOnStage()
  const selected = useUI((s) => s.selection.nodeIds)
  const pointed = useUI((s) => s.hoveredNodeId)
  const lens = useUI((s) => s.lens)
  const view = useUI((s) => s.factoryView)
  const viewMode = useUI((s) => s.viewMode)
  const appMode = useUI((s) => s.appMode)
  const editing = useUI((s) => s.editing)
  const only = useUI((s) => s.shownNodeIds)
  const linkNames = useWorkspaceNames((s) => s.names)
  // What lies under the title of a zone: the layer in hand, the layers in focus, a picture begun or ended.
  const under = useUI(surfacesKey)
  useEffect(() => {
    invalidate()
  }, [drawnDoc, selected, pointed, lens, view, viewMode, appMode, editing, only, linkNames, under])

  /**
   * The shape whose name is in hand for being pointed at. A shape pointed at by its name alone does not take it in
   * hand: the name is read already, and it stays under the pointer where it stands. One that came into hand by its
   * body stays in hand as the pointer goes on to its name.
   */
  const inHandAsPointed = (id: ID | null): ID | null => (id !== null && pointedByItsName() === id && pointer.current.last !== id && !pointer.current.left.has(id) ? null : id)

  /** The first layout of a drawing: the names in hand (and, with the stack, the names of the shapes that wear a line). */
  const layOutFirst = (renderer: WebGLRenderer, camera: Camera): void => {
    const state = hand.current
    const drawing = renderer.info.render.frame
    const root = group.current
    if (state.drawing === drawing || !root) return
    state.drawing = drawing
    state.stage = null
    state.layout = null
    state.both = false
    state.lines = NO_LINES_PLACED
    state.asks = []
    const { width, height } = stageFrame
    const doc = diagramAsDrawn()
    const ui = useUI.getState()
    const capture = ui.exporting
    const in3d = ui.viewMode === '3d'
    const stack = stackAsked()
    const choiceOn = linesChosen()

    // Does the camera move? Its matrices and the frame, against the last drawing's. A picture is taken at rest.
    const seen = motion.current
    let moved = false
    let atHome = true
    const numbers = [...camera.matrixWorld.elements, ...camera.projectionMatrix.elements, width, height]
    for (let i = 0; i < numbers.length; i++) {
      if (Math.abs(seen.camera[i] - numbers[i]) > 1e-9) moved = true
      if (Math.abs(seen.home[i] - numbers[i]) > 1e-9) atHome = false
      seen.camera[i] = numbers[i]
    }
    const recording = page.current !== null && page.current.begun !== namesBegun()
    seen.atHome = atHome
    // Between two sizes (the page has given the stage another than the camera draws for yet) the view is on its
    // way as well: the page's bars are the new stage's already, and a name laid out at rest among them took
    // another place for a bar that only passed. Not for ever: a size that never comes leaves the stage at rest.
    seen.sizeWaits = sizeWaited(seen.sizeWaits, !capture && stageBetweenSizes())
    if (awaitsSize(seen.sizeWaits)) moved = true
    // The first picture of a recording that is shown, and the first of the page after it: wherever the camera came
    // from, it stands at rest in it.
    const begins = seen.begun !== namesBegun()
    seen.begun = namesBegun()
    const own = !capture && page.current?.key === stageOn(doc, ui) && recording ? page.current : null
    if (!capture) page.current = null
    if (begins || own) {
      moved = false
      seen.clock = { ...seen.clock, movedAt: Number.NEGATIVE_INFINITY }
    }
    // A capture in which no time has passed is a single picture: at rest, every name whole. A clip plays the
    // stage's own rule at its pace: its camera's turning counts as moving.
    // What its exporter calls a single picture (a PNG, a JPEG, a WebP) is never a clip: the stage of a large
    // drawing draws by its own clock while its capture begins, and a name that then moved would be half faded in
    // the picture. There alone a name gives up a tag that would cover words: asked of the exporter and not of the
    // time the drawings take, since the first drawings of a clip take none.
    const picture = capture && pictureIsSingle()
    seen.clip = capture && captureIsClip(seen.clip, seen.last, picture)
    const single = capture && !seen.clip
    // The names' clock: the seconds this drawing was handed, whatever the page's clock says.
    seen.delta = seen.tick
    seen.tick = 0
    seen.clock = stepClock(seen.clock, seen.delta, moved && !single)
    const now = seen.clock.now
    // Another diagram, another view or the other interface on the stage: nothing is kept.
    const key = stageOn(doc, ui)
    // What a person has in hand in this drawing: a shape pointed at (or left less than 0.3 s ago), a selected
    // shape, a selected connector (the bar that follows a selection stands on the stage for it too).
    const held = ui.hoveredNodeId !== null || pointer.current.last !== null || ui.selection.nodeIds.length > 0 || ui.selection.edgeIds.length > 0 || [...pointer.current.left.values()].some((at) => lingers(now - at))
    // The hand that was on the stage while nothing was kept is let go: where the names went back to meanwhile
    // was worked out, not seen (`namesAlone`). With the camera where it stood, nothing is kept once more: the
    // names come from the order alone, as they do on a page that was left alone.
    const letGo = seen.guessed && !capture && !held
    if (letGo) seen.guessed = false
    /** Nothing is kept: the names come from the order alone, for as long as a drawing that opens is still arriving. */
    const opensAnew = (): void => {
      seen.fresh = true
      seen.freshUntil = now + OPENING
      seen.turns = wheelTurnsMade()
      // Where the names went back to was the other stage's: it goes with it, camera and places.
      seen.home.fill(0)
      seen.atHome = false
      for (const named of namedRef.current.values()) named.home = null
      for (const named of namedRef.current.values()) named.aside = null
      // One drawing once it has arrived: the layout from the order alone that the stage then keeps.
      if (seen.opened !== null) window.clearTimeout(seen.opened)
      seen.opened = window.setTimeout(() => {
        seen.opened = null
        invalidate()
      }, OPENING_MS + REST_MS)
    }
    if (seen.key !== key || (letGo && atHome)) {
      seen.key = key
      opensAnew()
    }
    // "Shapes show": the names' places are kept as the choice leaves Nothing; at Nothing again, with the camera where it stood, the stage goes back to them.
    const choice = choiceSeen(chosen.current, { choice: String(ui.lens[ui.factoryView]), stage: `${key} ${ui.factoryView}`, camera: numbers }, () =>
      seen.atHome && !seen.guessed ? { camera: numbers, places: new Map([...namedRef.current.values()].map((named) => [named.id, named.home])) } : null,
    )
    chosen.current = choice.kept
    if (choice.back) {
      for (const named of namedRef.current.values()) named.home = choice.back.places.get(named.id) ?? null
      seen.home.set(choice.back.camera)
      seen.atHome = true
    }
    // Nothing again with no places to go back to (the view moved, or another view was visited, with the choice on): what the choice moved has gone with it.
    if (choice.anew) opensAnew()
    if (begins || own) {
      seen.fresh = false
      standAs(own?.stand)
      // The names of the page go back to where they stood on it, and those of a recording to where they first rest in it.
      if (own) seen.home.set(own.camera)
      else seen.home.fill(0)
      seen.atHome = false
      seen.barsWait = own ? performance.now() + BARS_READ_EVERY : 0
    }
    // The bar over a selection comes back after the first drawings of the page: until the bars are read again no
    // name goes back to a place that lies under it.
    if (seen.barsWait > performance.now()) seen.atHome = false
    if (moved && (!capture || bridge.root?.frameloop !== 'never')) {
      // The stage draws on demand: one drawing more once the camera has come to rest, for the layout at rest.
      if (seen.timer !== null) window.clearTimeout(seen.timer)
      seen.timer = window.setTimeout(() => {
        seen.timer = null
        invalidate()
      }, REST_MS + 20)
    }
    const resting = single || atRest(seen.clock)
    // The person's first own move of the camera ends the opening: from it on a name that shows keeps its place.
    if (seen.fresh && !capture && cameraTaken(seen.turns, wheelTurnsMade(), ui.gesture === 'pan' || ui.gesture === 'orbit')) seen.fresh = false
    // At rest where the app's own framing has put the camera: the names of an opening, for this one layout (its
    // last line ends it: `freshUntil` lies behind). What the way there made of a name's place is not kept.
    if (!capture && restsAsOpened(resting, seen.moving, framingIsAutomatic())) {
      seen.fresh = true
      seen.arrivals++
    }
    // A page that waits for its stage holds the opening for as long as anything else is on its way.
    if (!capture && namesOpeningHeld()) seen.fresh = true
    const wasMoving = seen.moving
    seen.moving = !resting && !seen.fresh
    // A camera that moves on without rest: the names are laid out afresh every 0.6 s of it.
    seen.refresh = false
    // In a recording they count from the first drawing of the move: Play draws nothing while the view stands, and a
    // video draws every picture.
    if (!seen.moving || (capture && recording && !wasMoving)) seen.refreshedAt = now
    else if (now - seen.refreshedAt >= NAME_REFRESH) {
      seen.refresh = true
      seen.refreshedAt = now
    }
    // A picture in the frame of the whole diagram with shapes out of sight: every name is counted. In its first
    // drawing nothing is kept, as while a drawing opens: the names come from the order alone. Its later drawings
    // keep those places: the two steps by which the picture of everything comes to its names. No name goes back
    // to where it stood on the stage among the few.
    const everything = namesForEverything()
    const opens = everything > 0 && seen.everything !== everything
    seen.everything = everything
    const keptBefore = seen.fresh
    if (opens) seen.fresh = true
    if (everything > 0) seen.atHome = false
    // The shape pointed at, and the shapes the pointer left less than 0.3 s ago. In a capture the one that the film
    // laid, and none that the person left.
    const hovered = capture ? ([...namedRef.current.keys()].find((id) => shapeDrawnHovered(ui, id)) ?? null) : inHandAsPointed(ui.hoveredNodeId)
    const left = pointer.current.left
    if (capture) left.clear()
    else {
      if (pointer.current.last !== null && pointer.current.last !== hovered) left.set(pointer.current.last, now)
      pointer.current.last = hovered
      if (hovered !== null) left.delete(hovered)
      for (const [id, at] of left) if (!lingers(now - at)) left.delete(id)
    }
    state.pointed = hovered
    // No fade for a person who asked for reduced motion, nor in a single picture.
    state.whole = prefersStill() || single
    // Nor where the names of a picture open: each is where the order has it at once.
    if (opens || begins || own) state.whole = true
    const stepped = stepShapes()

    // Every shape that is drawn, as it is seen; and of those the names that are small.
    const shapes: Array<NameStage['shapes'][number]> = []
    /** Where the words of a text or a note stand up out of their shape: the box of the words as they are drawn. */
    const wordsStand = new Map<ID, Box>()
    const lying: LabelView = { in3d, low: in3d && lowView(), floats: false }
    const floating: LabelView = { ...lying, floats: true }
    /** How the name of a shape is shown: by the word of the shape, else as the drawing has it. */
    const labelsOf = (node: NodeItem): LabelView => (labelFloats(doc, node) ? floating : lying)
    const ranks: Array<NameRank & { ask: NameAsk }> = []
    /** In a picture: the names that are large enough on their tags, each with what it is asked with should its tag give way. */
    const onTags: Array<{ id: ID; shape: Box; tag: Box; rank: NameRank & { ask: NameAsk } }> = []
    // The bars of a Sankey that lie elsewhere with no bar by hand, and each as it would be seen there.
    const byHand = barsByHand(doc)
    const barsLaid = new Map<ID, BarAsLaid>()
    const waits: Array<{ id: ID; sign: NonNullable<ReturnType<typeof stationLook>['wait']> }> = []
    const signs: NameSign[] = []
    const lines: Array<{ id: ID | null; box: Box }> = []
    /** With a choice on: every line of the stage, for the place it has once the names stand (`placeLines`). */
    const after: LineAsk[] = []
    /** How far inside its box a line's words begin under the choice in hand (as `StationBadges.tsx` says it to the lines' rule). */
    const rim = isNumbersLine(ui.lens[ui.factoryView]) ? LINE_RIM : 0
    /** A shape's line as the lines' own sums hang it in this drawing: how large its plate is, and where it stands. Null before its plate is made. */
    const lineSeen = (node: NodeItem, base: number, nameLies: boolean): { size: { width: number; height: number }; box: Box | null } | null => {
      const plate = bridge.root?.scene.getObjectByName(`badge:${node.id}`)
      const size = (plate as (Mesh & { material: { uniforms?: { size?: { value: { x: number; y: number } } } } }) | undefined)?.material?.uniforms?.size?.value
      if (!size) return null
      const under = badgeSpot(node, nameLies)
      const spot = seenAt(point.set(node.position.x + under.x, base, node.position.z + under.z), root, camera, width, height)
      const clears = badgeClears(node, nameLies).map((clear) => seenAt(point.set(node.position.x + clear.x, base, node.position.z + clear.z), root, camera, width, height))
      return { size: { width: size.x, height: size.y }, box: spot ? badgeBox(pinUnder(spot, clears), { width: size.x, height: size.y }) : null }
    }
    /** How many pixels one unit of the drawing takes across the screen at a point of it, which is seen at `at`. */
    const unitSeen = (x: number, y: number, z: number, at: Pt): number => {
      point.set(x, y, z).applyMatrix4(root.matrixWorld)
      other.setFromMatrixColumn(camera.matrixWorld, 0).multiplyScalar(Math.hypot(root.matrixWorld.elements[0], root.matrixWorld.elements[1], root.matrixWorld.elements[2]))
      point.add(other).project(camera)
      return Math.hypot((point.x * 0.5 + 0.5) * width - at.x, (0.5 - point.y * 0.5) * height - at.y)
    }
    /** The block that a shape fills from `base` to `top`, as it is seen where it stands at `at`: its box, its corners on the ground and those at its top. Null where a corner is behind the camera. */
    const bodySeen = (node: NodeItem, at: { x: number; z: number }, base: number, top: number): { box: Box; corners: Pt[]; crown: Pt[] } | null => {
      const halfWide = node.size.width / 2
      const halfDeep = node.size.depth / 2
      const corners: Pt[] = []
      const crown: Pt[] = []
      // North-west, north-east, south-east, south-west: on the ground, then raised to its standing height.
      for (const y of top > base ? [base, top] : [base]) {
        for (const [dx, dz] of [
          [-halfWide, -halfDeep],
          [halfWide, -halfDeep],
          [halfWide, halfDeep],
          [-halfWide, halfDeep],
        ]) {
          const turned = rotateLocal(node, dx, dz)
          const corner = seenAt(point.set(at.x + turned.x, y, at.z + turned.z), root, camera, width, height)
          if (!corner) return null
          if (y === base) corners.push(corner)
          if (y === top) crown.push(corner)
        }
      }
      return { box: boxRound([...corners, ...crown]), corners, crown }
    }
    /** The mark of a zone that opens a diagram as it is drawn at the height `y` and seen: grown where the view is far out. Undefined where it is behind the camera. */
    const markSeen = (node: NodeItem, y: number): Box | undefined => {
      const spot = chipSpot(node.kind, node.size)
      const middle = rotateLocal(node, spot.x, spot.z)
      const middleX = node.position.x + middle.x
      const middleZ = node.position.z + middle.z
      const at = seenAt(point.set(middleX, y, middleZ), root, camera, width, height)
      if (!at) return undefined
      const chip = badgeDrawn(node.kind, spot, unitSeen(middleX, y, middleZ, at))
      let west = Number.POSITIVE_INFINITY
      let east = Number.NEGATIVE_INFINITY
      let north = Number.POSITIVE_INFINITY
      let south = Number.NEGATIVE_INFINITY
      for (const dx of [-chip.half, chip.half]) {
        for (const dz of [-chip.half, chip.half]) {
          const from = rotateLocal(node, chip.x + dx, chip.z + dz)
          const seen = seenAt(point.set(node.position.x + from.x, y, node.position.z + from.z), root, camera, width, height)
          if (!seen) return undefined
          west = Math.min(west, seen.x)
          east = Math.max(east, seen.x)
          north = Math.min(north, seen.y)
          south = Math.max(south, seen.y)
        }
      }
      return { x: west, y: north, width: east - west, height: south - north }
    }
    /** The tag that carries the name of a shape over it, as it is seen; null where the name is not on a tag by the word of the drawing. */
    const tagSeen = (node: NodeItem, base: number): Box | null => {
      const block = tagStanding(node, labelsOf(node), backgroundOf(doc))
      return block && standingSeen(point.set(node.position.x + block.x, base + block.foot, node.position.z + block.z), block, root, camera, width, height)
    }
    /** The shapes that wear their line only because a person has them in hand. */
    const lent = new Set<ID>()
    let othersBack = false
    /** How high each shape of the stage stands on: where a floor is asked about the place its name would take. */
    const bases = new Map<ID, number>()
    // One reading of the Sankeys and one of the floors for the whole walk: neither changes while it runs.
    const sankeys = readSankeys(doc)
    // What hides a name that lies: the shapes as this drawing has them.
    let hides: Bodies | null = null
    const toward = towardEye(camera)
    const onStage = ({ x, y }: Pt): boolean => x >= 0 && y >= 0 && x <= width && y <= height
    /** The names that are large enough where they lie and are not asked, by their corners as they are seen. */
    const asDrawn: Pt[][] = []
    const underFloor = underFloorOf(doc)
    for (const node of Object.values(doc.nodes)) {
      const { id } = node
      if (!isLayerVisible(doc, node.layerId) || !nameCounts(id)) continue
      const look = stationLook(id)
      if (look.emphasis < 0.999) othersBack = true
      // Not on a layer that is a ghost, cut away or not revealed, nor behind a floor: nobody sees the shape.
      if (layerPresence(node.layerId) < GHOST_THRESHOLD || underFloor(node)) continue
      const base = drawnBaseY(doc, node, wallAt.current)
      bases.set(id, base)
      const top = base + nodeStandingHeight(node)
      const body = bodySeen(node, node.position, base, top)
      if (!body) continue
      const { box, corners, crown } = body
      const zone = node.kind === 'zone'
      if (!zone) shapes.push({ id, box, body: in3d && node.kind !== 'text' ? [...corners, ...crown] : undefined })
      const block = wordsStanding(node, labelsOf(node))
      const stood = block && standingSeen(point.set(node.position.x, base + block.foot, node.position.z), block, root, camera, width, height)
      if (stood) wordsStand.set(id, stood)
      const back = byHand.back.get(id)
      const laidAt = back && { x: node.position.x + back.x, z: node.position.z + back.z }
      const bodyLaid = laidAt && bodySeen(node, laidAt, base, top)
      const barLaid: BarAsLaid | null | undefined = bodyLaid && { box: bodyLaid.box, body: in3d ? [...bodyLaid.corners, ...bodyLaid.crown] : undefined, shape: barTopSeen(sankeys, id, bodyLaid.crown) ?? bodyLaid.box }
      if (barLaid) barsLaid.set(id, barLaid)
      if (look.wait) {
        waits.push({ id, sign: look.wait })
        const sign = signPlace(id)
        if (sign) signs.push(sign)
      }
      const named = namedRef.current.get(id)
      const small = nameAsDrawn(id)
      // The line the shape wears, where the lines' own sums hang it. With nothing chosen it is the names' business
      // (a name stands where its line has room). With a choice on it is that only where the shape wears the very
      // line with nothing chosen too; every other line has the room the names leave, the line of a shape with no
      // readable name as well.
      const worn = look.badge !== null && stack ? lineSeen(node, base, small?.lies ?? true) : null
      const theirs = look.badge !== null && (!choiceOn || wornWithNothingChosen(look.badge))
      if (choiceOn && worn?.box) after.push({ id, box: worn.box, rim, hand: hovered === id || shapeDrawnSelected(ui, id), selected: shapeDrawnSelected(ui, id), lit: look.emphasis >= 0.999, own: theirs })
      // No small name on the stage: the shape has none, or its name is being typed.
      if (!named || !small || nameBeingTyped(ui) === id) continue
      if (blockIsOld(named, small.drawnAt)) makeBlock(named, small.drawnAt)
      // Where today's name lies, from the shape's middle: under it, on its face, in its corner.
      const stands = standingSize(node)
      const lying = named.lies === 'under' ? { x: 0, z: nameTop(node) } : named.lies === 'corner' ? cornerTitle(stands, node.style.fontSize, signBefore(named), radiusDrawn(node.kind, stands, node.style)) : { x: 0, z: 0 }
      const lyingY = named.lies === 'under' ? base : base + node.size.height
      const px = node.position.x + lying.x
      const pz = node.position.z + lying.z
      const here = seenAt(point.set(px, lyingY, pz), root, camera, width, height)
      if (!here) continue
      // One unit along the name's line and one unit up from it, as they are seen: the name lies level on the stage.
      const along = seenAt(point.set(px + 1, lyingY, pz), root, camera, width, height)
      const up = seenAt(point.set(px, lyingY, pz - 1), root, camera, width, height)
      // And one unit across the screen at that depth: what a name that faces the camera is measured by.
      const facing = unitSeen(px, lyingY, pz, here)
      const across = along && up ? seenAcross({ x: along.x - here.x, y: along.y - here.y }, { x: up.x - here.x, y: up.y - here.y }) : facing
      const own = ownSize(small.drawnAt, { facing, seen: small.lies ? across : facing })
      // At rest the plain test. While the camera moves a name turns small only a quarter of a pixel under its
      // floor and turns back only a quarter over it: no flutter at the edge.
      named.own = own
      named.small = isSmall(own, small.drawnAt, seen.moving ? { was: named.small } : undefined)
      // A single picture has no other view to read a text or a note in: a name that is large enough on its tag is
      // held ready there, to be asked as a small one is where the tag would cover such words (`tagsOverWords`, below).
      const tag = named.small || !picture ? null : tagSeen(node, base)
      // A name that is large enough and lies behind a shape is asked as a small one is.
      const level = in3d && small.lies && !tag && onStage(here) ? liesAt(named, lyingY) : null
      if (level) hides ??= hidingBodies(doc, wallAt.current)
      const wasBehind = named.behind
      named.behind = level !== null && hides !== null && nameBehind(node, level, hides, toward, seen.moving && wasBehind ? NAME_STILL_HIDDEN : NAME_HIDDEN) !== null
      if (!named.small && !tag && !named.behind) {
        const quad = level?.corners.map(({ x, z }) => seenAt(point.set(x, level.y, z), root, camera, width, height)).filter((at) => at !== null)
        if (quad?.length === 4) asDrawn.push(quad)
        continue
      }
      // While the camera moves its letters stay as large as they are: they are written anew once it rests.
      if (!seen.moving || !named.behind || !wasBehind) writeAt(named, named.behind ? sizeBehind(own, small.drawnAt) : readableSize(small.drawnAt))
      const isLit = look.emphasis >= 0.999
      // In Build a shape wears its line while it is pointed at or selected, where no number of the line is the
      // person's own and no lens prints one (the stage's `badgeOf`): that line came with the hand, and where the
      // names stand with nothing in hand is worked out without it.
      if (look.badge && look.badge.set !== true && ui.lens[ui.factoryView] === 'none' && !capture && (ui.hoveredNodeId === id || ui.selection.nodeIds.includes(id))) lent.add(id)
      // Its line, for the names: how large its plate is (nothing yet where the plate is still to be made), and where it hangs today.
      let line: { width: number; height: number } | null = null
      if (theirs) {
        line = worn?.size ?? { width: 0, height: 0 }
        if (worn?.box) lines.push({ id, box: worn.box })
      }
      // On two lines nothing is kept through an opening, nor where the stage goes back to the places it had before a
      // choice of "Shapes show": there those names stand by the order, as when the drawing opened.
      const byTheOrder = seen.fresh || choice.back !== null
      if (byTheOrder) named.homeOnTwo = null
      // Where the stage draws a picture before the title of a zone, the readable title in that corner begins past it,
      // and past the arc of a round corner at the row where the readable title stands.
      const arc = zone ? arcShare(radiusDrawn(node.kind, node.size, node.style), node.size.width, across) : 0
      const laid = { id, lies: named.lies, shape: barTopSeen(sankeys, id, crown) ?? box, corners: zone && corners.length === 4 ? corners : undefined, picture: zone ? signEndsAt(node, stands, across) : 0, arc }
      // The tab of a zone whose title is on one goes with the readable title in that corner, which begins on it where the lying title does.
      named.tabAt = laid.corners && small.lies ? tabAsked(doc, node, stands, laid.picture > 0 ? signBefore(named) : 0, { ...laid, corners: laid.corners, width: named.width, height: named.height }, across, readableSize(small.drawnAt)) : null
      const title = { ...laid, onTab: named.tabAt?.begins }
      // The line under the title of a zone ends inside the zone as it is seen.
      if (named.lies === 'corner' && title.corners) fitLineUnder(named, roomInZone(title.corners, title.picture, title.arc, title.onTab))
      // A zone that opens a diagram wears its mark in the corner its title runs to: the title breaks before it.
      const chip = title.corners && node.explodesTo ? markSeen(node, lyingY) : undefined
      const mark = chip && { box: chip, drawn: named.drawn }
      if (mark) {
        breakBeforeMark(named, roomBeforeMark({ ...title, width: named.drawn.width, height: named.drawn.height, mark }))
        // A title that goes from another place tries its corner once it has gone, by the lines of its corner: one drawing more.
        if (named.place === null && named.shown.put && named.shown.put.place !== 'corner') invalidate()
      }
      const ask: NameAsk = {
        ...title,
        width: named.width,
        height: named.height,
        mark,
        top: named.lies === 'under' && small.lies ? here.y : undefined,
        // Lit in front of a room its shape wears a ring: the name begins outside it, by as much as the shape is lit.
        clear: look.lit ? litNameClear(width) * look.lit : undefined,
        upright: in3d && !small.lies,
        // A label whose tag gives way leaves whole, whatever it holds: the name then says its first line.
        labelStays: named.labelStays && !tag,
        sign: look.wait !== undefined,
        behind: named.behind || undefined,
        line,
        // From the order alone while nothing is kept.
        // A place it has on two lines is kept apart: on one line it is asked, once that place is lost, as a name that comes.
        was: seen.fresh || named.onTwo ? null : named.place,
        wasOut: seen.fresh || named.onTwo ? 0 : named.out,
        home: seen.fresh ? null : named.home,
        homeOut: seen.fresh ? 0 : named.homeOut,
        onTwoLines: named.two ? { width: named.two.width, height: named.two.height, stands: named.onTwo && !byTheOrder ? named.place : null, home: named.homeOnTwo } : undefined,
        left: seen.moving && now - named.leftAt < NAME_REFRESH,
      }
      if (barLaid && laidAt && ask.top !== undefined) barLaid.top = seenAt(point.set(laidAt.x + lying.x, lyingY, laidAt.z + lying.z), root, camera, width, height)?.y
      named.spot = seenAt(point.set(node.position.x, base, node.position.z), root, camera, width, height)
      // A sheet made three quarters solid shows the shapes under it at a quarter of their strength: their names too.
      named.through = nodeThroughSheets(doc, node)
      const rank = {
        id,
        pointed: hovered === id || left.has(id),
        // Selecting does not count in a capture.
        selected: !capture && ui.selection.nodeIds.includes(id),
        lit: isLit,
        step: stepped.includes(id),
        sign: look.wait ? { holds: look.wait.sign === 'holds', count: look.wait.count } : null,
        ends: named.ends,
        zone,
        degree: named.degree,
        area: named.area,
        index: named.index,
        ask,
      }
      if (tag) onTags.push({ id, shape: ask.shape, tag, rank })
      else ranks.push(rank)
    }
    // Asked only where a name that a shape hides looks for a place.
    const anyBehind = ranks.some((rank) => rank.ask.behind)
    // In 3D a name keeps clear of the words of the connectors, at rest and where one comes: one that stands keeps its place while the view turns.
    const looking = ranks.length > 0 && (!seen.moving || seen.refresh)
    // In a flat picture it keeps clear of their lines: there it may stand beside its shape, where another shape's connector runs.
    const seenOnStage = (at: Vec3) => seenAt(point.set(at.x, at.y, at.z), root, camera, width, height)
    const words = !looking ? undefined : in3d ? connectorWords(doc, seenOnStage, unitSeen) : picture ? connectorLines(doc, seenOnStage) : undefined
    // Every text and note that this drawing shows: a name laid over one would hide its words. The name of a shape that stands on one may lie on it.
    const notes = textAndNoteBoxes(shapes, doc.nodes, wordsStand)
    // And so would a tag: the names whose tag meets such words are asked with the small ones, and where one finds
    // a place its tag leaves the picture. Every other keeps its tag and is not asked: its line is no line of a name.
    state.gave = tagsOverWords(onTags, notes)
    // Nor do two tags lie on each other: of two that meet, the one of the later shape gives way as before words,
    // and every name that gave way keeps clear of the tags that stay (the stage of the layout, below).
    const tagsStand = tagsOverTags(onTags, state.gave, { width, height })
    state.gave = tagsStand.clear
    for (const { id, rank } of onTags) {
      if (state.gave.has(id)) {
        ranks.push(rank)
        continue
      }
      const hung = lines.findIndex((line) => line.id === id)
      if (hung >= 0) lines.splice(hung, 1)
    }
    // Lit counts only while something else is stepped back: with everything lit, nothing is.
    if (!othersBack) for (const rank of ranks) rank.lit = false
    if (!othersBack) for (const line of after) line.lit = false
    // The shapes a shown tie of what work waits for runs through are named with the shapes that wear a sign.
    if (waits.length > 0) {
      const tied = new Set<ID>()
      for (const edge of Object.values(doc.edges)) {
        if (!connectorLook(edge.id).tie) continue
        tied.add(edge.source.nodeId)
        tied.add(edge.target.nodeId)
      }
      for (const tie of stageTies()) {
        tied.add(tie.from)
        if (tie.to !== null) tied.add(tie.to)
      }
      for (const rank of ranks) rank.tied = tied.has(rank.id)
    }
    const beats = whichBeats(waits)
    const inHand = namesInHand(ranks, beats)
    // The shapes a person has in hand are outlined or lit: that ties a name to its shape, and no hairline is drawn.
    state.outlined = new Set(ranks.filter((rank) => rank.pointed || rank.selected || rank.lit || rank.step).map((rank) => rank.id))
    // The stage itself has changed: every name tries every place again.
    const stood = standing.current
    const handKey = [...inHand].join(',')
    if (moved || seen.fresh || stood.doc !== doc || stood.selection !== ui.selection.nodeIds || stood.hand !== handKey || stood.lens !== ui.lens || stood.view !== ui.factoryView || stood.steps !== stepped) {
      unbar()
      stood.doc = doc
      stood.selection = ui.selection.nodeIds
      stood.hand = handKey
      stood.lens = ui.lens
      stood.view = ui.factoryView
      stood.steps = stepped
    }
    const asks = nameOrder(ranks, beats).map((rank) => {
      rank.ask.hand = inHand.has(rank.id)
      return rank.ask
    })

    // What stands before every name: the caption, the plates, the legend's plate, what is printed at a rim, the room of every breakpoint's sign as this drawing sees it (told apart: a name with no other place stays under a sign), the bars, the texts and the notes.
    const rooms = markRooms(doc, ui, (foot) => seenAt(foot, root, camera, width, height))
    const before: Box[] = [...textBoxesOf('caption'), ...textBoxesOf('plates'), ...textBoxesOf('legend'), ...textBoxesOf('doors'), ...rooms]
    // While nothing is kept the bars are read as they stand in this very drawing: the answer of a quarter of a
    // second ago is the other interface's, or that of a stage that had not yet its size, and where motion is
    // reduced nothing asks for the next drawing until the diagram has arrived.
    // The names of a picture open among the bars of the interface, as the names of the stage opened among them.
    if (!captionIsBare(ui) || (opens && !captionIsBare({ ...ui, exporting: false }))) before.push(...stageBars(seen.fresh))
    // On a stage that is framed close a name is laid out clear of what stays over it. Where the bar of a reader comes, and
    // where the cube stands, a name lies only where it has no other place: the same whether the bar is drawn or not, so none moves for it.
    const avoided: Box[] = []
    const { close, forAPhone, stays, comes } = handedToTheStage()
    if (close || forAPhone) {
      const boxesOf = (read: typeof stays): Box[] => (read?.() ?? []).map(({ left, top, right, bottom }) => ({ x: left, y: top, width: right - left, height: bottom - top }))
      before.push(...boxesOf(stays))
      avoided.push(...boxesOf(comes))
      const cube = in3d ? cubeCorner({ width, height }) : null
      if (cube) avoided.push(cube)
      before.push(...avoided)
    }
    // And the words of every text and note.
    for (const note of notes) before.push(note.words)
    // Every layer's tab that is drawn, by its corners as they are seen.
    const quads: Pt[][] = []
    if (looksForTabs(now, tabs.current.at, single || seen.fresh || begins)) {
      const found: Object3D[] = []
      bridge.root?.scene.traverse((object) => {
        if (object.name === 'sheet-tab') found.push(object)
      })
      tabs.current = { at: now, groups: found }
    }
    for (const tab of tabs.current.groups) {
      let drawn = true
      for (let object: Object3D | null = tab; object; object = object.parent) {
        if (!object.visible) {
          drawn = false
          break
        }
      }
      const wide = Number(tab.userData.width)
      const high = Number(tab.userData.height)
      if (!drawn || !(wide > 0) || !(high > 0)) continue
      const quad: Pt[] = []
      for (const [x, y] of [
        [0, 0],
        [wide, 0],
        [wide, high],
        [0, high],
      ]) {
        point.set(x, y, 0).applyMatrix4(tab.matrixWorld).project(camera)
        if (point.z > -1 && point.z < 1) quad.push({ x: (point.x * 0.5 + 0.5) * width, y: (0.5 - point.y * 0.5) * height })
      }
      if (quad.length === 4) quads.push(quad)
    }
    // Where a floor hides the place a name would take: asked of the four corners of that place, each at the point
    // of the stage that is seen there at the shape's own height. With no solid sheet nothing is asked.
    const floors = in3d && doc.settings.showLayerPlanes && doc.layers.some((layer) => (layer.solid ?? 0) > 0)
    const covered = floors
      ? (id: ID, box: Box): boolean => {
          const base = bases.get(id)
          if (base === undefined) return false
          for (const [x, y] of [
            [box.x, box.y],
            [box.x + box.width, box.y],
            [box.x + box.width, box.y + box.height],
            [box.x, box.y + box.height],
          ]) {
            const ground = groundAt(camera, x, y, base + 1, width, height)
            if (ground && pointUnderFloor(camera, ground.x, base + 1, ground.z, doc)) return true
          }
          return false
        }
      : undefined
    const sheets = in3d ? sheetsSeen(doc, camera, (x, y, level) => groundAt(camera, x, y, level, width, height)) : undefined
    // The pile of work at each shape: the work is drawn over the names, so they keep off it as off a sign.
    const piles = pilesSeen(camera, width, height)
    // The bar over a selection, as `stageBars` read it in this very reading (never the page's box of this moment held against a reading a
    // quarter second old): the names of the selected shapes are laid out without it. The bar keeps off them, never they off the bar.
    const bar = selectionBarRead()
    const stage: NameStage = { frame: { width, height }, before, rooms, avoided, signs, piles, tabs: quads, lines, shapes, standsIn: (id, other) => standsIn(doc.nodes[id], bases.get(id)!, doc.nodes[other], bases.get(other)!), covered, sheets, asDrawn: anyBehind ? asDrawn : undefined, words, ownBar: bar && { box: bar, over: new Set(ui.selection.nodeIds) }, tagsStand, ownNotes: notesStoodOn(asks, notes, state.gave) }
    const toolbar = (state.toolbar = bar && before.includes(bar) ? bar : null)
    const selected = selectionDrawn(ui)
    const picked = selected.nodeIds.length > 0 || selected.edgeIds.length > 0
    // Once the bar over a selection has gone, a name that it moved asks for its own place, and then for the first that is free, as one that comes.
    if (!toolbar && !picked && !seen.moving)
      for (const ask of asks) {
        if (namedRef.current.get(ask.id)?.aside !== 'toolbar') continue
        ask.was = null
        ask.wasOut = 0
        if (ask.onTwoLines) ask.onTwoLines.stands = null
      }
    // The places each name does not try in this drawing (`nameBars.ts`). No ground while the camera moves or
    // has only just stopped, nor while a diagram arrives: there the names are laid out by another rule, and
    // what a name leaves then it has not left for anything of its own doing.
    stood.drawings = drawingBegins(stood.drawings, seen.moving || seen.fresh ? '' : nameGround(asks, stage), now, playbackIsAnimating())
    for (const ask of asks) {
      const named = namedRef.current.get(ask.id)
      if (!named) continue
      named.bars = barsBefore(named.bars, stood.drawings, ask, spotOf(named))
      ask.barred = barredPlaces(named.bars)
    }
    // The lines the book holds are those of the drawing before: a line that a hand brought up then is among
    // them, also where the pointer has left its shape since. Lent in either drawing, it is no line of the stage.
    const lentBefore = state.lent
    state.lent = new Set(lent)
    for (const id of lentBefore) lent.add(id)
    // A bar of a Sankey stands by hand: the names of its Sankey begin with the side they have in the drawing as
    // laid. Not while the camera moves, where no name comes; in a long move the names that come are laid so too.
    if (barsLaid.size > 0 && (!seen.moving || seen.refresh)) {
      const sides = sidesAsLaid(ranks, stage, barsLaid, byHand.bars, { beats, stack, lent })
      for (const ask of asks) ask.asLaid = sides.get(ask.id)
    }
    // Nothing is kept and a person has a shape or a connector in hand (the interface was changed, or a diagram
    // opened, with one selected or pointed at): no rest with nothing in hand has said where the names go back
    // to. They are laid out once as if nothing were in hand, from the order alone, without the bar that follows
    // the selection and without the lines the hand brought up, the rest against the lines as they were last
    // drawn (as the second layout of a drawing is): those places, and the camera as it stands, are what they go
    // back to while the hand is there. They are worked out, not seen: once the hand is let go the stage lays
    // its names out from the order alone (`guessed`, above).
    if (seen.fresh && !capture && held) {
      // With a choice on no line as drawn is the names' business: their own lines count where their sums hang them.
      const drawn = choiceOn ? undefined : textBoxesOf('badges').map((box) => ({ id: whoseLine(box, lines), box }))
      const alone = namesAlone(ranks, bar ? { ...stage, before: before.filter((box) => !isBar(box, bar)) } : stage, { beats, stack, lent, drawn })
      for (const named of namedRef.current.values()) named.home = alone.get(named.id) ?? null
      for (const ask of asks) ask.home = alone.get(ask.id) ?? null
      seen.home.set(seen.camera)
      seen.atHome = true
      seen.guessed = true
    }
    state.asks = asks
    state.stage = stage
    const first = layOutNames(asks, stage, { phase: 'first', stack, moving: seen.moving, refresh: seen.refresh, goHome: seen.atHome, still: seen.barsWait > performance.now() })
    state.layout = first
    if (choiceOn) {
      // The names first, the lines after. No line as drawn can take a name while a choice
      // is on, so the second layout does not wait for the lines: it is made here, against the names' own lines
      // where they hang. Then every other line is told whether it has room among the names as they stand, and
      // where the names stand under their shapes, before the lines of this very drawing are laid out.
      const own = after.filter((line) => line.own).map((line) => lineHangs(line.box, first.names.get(line.id)))
      state.layout = layOutNames(asks, { ...stage, lines: own.map((box) => ({ id: whoseLine(box, lines), box })) }, { phase: 'second', from: first, stack, moving: seen.moving, refresh: seen.refresh, goHome: seen.atHome, still: seen.barsWait > performance.now() })
      state.both = true
      // With Numbers chosen the signs' words stand as with nothing chosen too: they keep off the names' own lines
      // alone, and a line of numbers keeps off a sign and its words.
      const numbers = isNumbersLine(ui.lens[ui.factoryView])
      state.lines = placeLines(after, { frame: stage.frame, names: state.layout.names, shapes, signs, piles: piles ?? NO_BOXES, wordsStay: numbers })
      noteLines({ waiting: state.lines.waiting, over: state.lines.over, ofNothingChosen: numbers ? own : null })
      noteNamesUnder(namesUnder(state.layout))
    } else noteLines(NOTHING_SAID)
    // At rest with nothing in hand and nothing selected: where the names stand now is where they go back to. (Past
    // six, the selected shapes are not in hand, but in Build their lines come up and names give way to them: what
    // the stage shows then is not what it goes back to when the selection is dropped. Nor with a connector
    // selected: the bar that follows it has pushed names aside.)
    // Nor while the bar of a selection that has just gone is still among the bars as they were last read: the names keep off it.
    // A recording that is shown has such rests of its own.
    state.settled = resting && (!capture || recording) && !toolbar && !picked && inHand.size === 0
    // The first layout at rest is the one from the order alone: from here on a name keeps its place.
    if (resting && !capture && namesOpeningOver(now >= seen.freshUntil)) seen.fresh = false
    // The opening of a picture's names is this one drawing's.
    if (opens) seen.fresh = keptBefore
    sayNamesArriving(namesArriving(seen.fresh, asks.length))
    const boxes: Box[] = []
    for (const put of state.layout.names.values()) if (put.hand) boxes.push(put.box)
    setTextBoxes('hand', boxes)
  }

  /** The amounts of the bars of a Sankey with the names that this drawing shows, where they have room: last, so that no name makes room for one. */
  const standAmounts = (asks: readonly NameAsk[], layout: NameLayout, stage: NameStage): void => {
    const withAmounts = asks.flatMap(({ id }) => {
      const [named, put] = [namedRef.current.get(id), layout.names.get(id)]
      const made = named && put && blocksWithAmount(named, linesOf(named, put.twoLines === true, undefined))
      return made ? [{ id, width: made.under.width, height: made.under.height, inRow: made.inRow?.width, stood: named.amountStood }] : []
    })
    if (withAmounts.length === 0) return
    for (const [id, { box, lies }] of amountsWithRoom(withAmounts, layout.names, stage, motion.current)) Object.assign(layout.names.get(id)!, { box, amount: lies })
  }

  /** The second layout of a drawing: every other name, against the lines as they are drawn (made already where a choice of "Shapes show" is on: `both`); then each plate in its place. */
  const layOutSecond = (renderer: WebGLRenderer, camera: Camera): void => {
    layOutFirst(renderer, camera)
    const state = hand.current
    const drawing = renderer.info.render.frame
    if (state.done === drawing || !state.stage || !state.layout) return
    state.done = drawing
    // The lines as they are drawn. The book's boxes carry no shape: a line is known to be a shape's own where it
    // hangs where the lines' own sums put it today (the first layout worked that out for this drawing), so that
    // a name stacked over its own line is not taken for a name that a line lies on.
    const today = state.stage.lines
    const lines = textBoxesOf('badges').map((box) => ({ id: whoseLine(box, today), box }))
    const layout = state.both ? state.layout : layOutNames(state.asks, { ...state.stage, lines }, { phase: 'second', from: state.layout, stack: stackAsked(), moving: motion.current.moving, refresh: motion.current.refresh, still: motion.current.barsWait > performance.now(), goHome: motion.current.atHome })
    // Where the names in hand stand now (for an ordinary name they are part of what the stage stands like), and
    // how many lines are drawn.
    const stood = (standing.current.drawings = drawingLaidOut(standing.current.drawings, layout.names.values(), lines.length))
    // At a rest with nothing in hand: this is the view the names' places are remembered for.
    if (state.settled) motion.current.home.set(motion.current.camera)
    // What this drawing keeps from each name (`nameBars.ts`): the place a line as drawn took it from, the
    // place it has left by its own doing; and the one drawing more that a name is owed which tries again later.
    for (const named of namedRef.current.values()) named.bars = barsAsLinesStand(named.bars, stood)
    let retryAt: number | null = null
    for (const ask of state.asks) {
      const named = namedRef.current.get(ask.id)
      if (!named) continue
      named.bars = barsAfter(named.bars, stood, ask, spotOf(named), layout.names.get(ask.id) ?? null, layout.taken?.get(ask.id) ?? null)
      const at = triesAgainAt(named.bars, stood, ask)
      if (at !== null && (retryAt === null || at < retryAt)) retryAt = at
    }
    drawAgainAt(useUI.getState().exporting ? null : retryAt, stood.now)
    if (useUI.getState().viewMode === '3d') standAmounts(state.asks, layout, { ...state.stage, lines })
    const ordinary: Box[] = []
    /** The names in hand where this drawing shows them: the layout above may have taken one off a line as drawn. */
    const inHand: Box[] = []
    const under = new Map<ID, Box>()
    const typed = nameBeingTyped(useUI.getState())
    const asLaid = new Map(state.asks.map((ask) => [ask.id, ask.asLaid]))
    const delta = motion.current.delta
    // While the pointer has only just left a shape, one drawing more: its name stays for 0.3 s, then goes. And one
    // more where a line took a name from its place: the lines are laid out again for where the names stand now.
    let again = pointer.current.left.size > 0 || (layout.taken?.size ?? 0) > 0
    for (const named of namedRef.current.values()) {
      const small = smallName(named.id)
      // What the layout gave the name. A shape out of sight has a place only in a layout as for everything: it is kept
      // for the next drawing of that picture and told to what gives way to names, as in the picture of everything,
      // and never drawn: a plate is made for a small name alone.
      const put = named.spot ? (layout.names.get(named.id) ?? null) : null
      const plate = named.plate
      const drawn = !!plate && plate.mesh.visible
      if (state.settled && typed !== named.id) Object.assign(named, homeAtRest({ was: named, put, atHome: motion.current.atHome, asLaid: asLaid.get(named.id) }))
      // The layout's word: what the next layout keeps, what a line and a tag give way to, what hangs under a name.
      // A name that is being typed is in no layout: it keeps its place for when its field closes.
      if (typed !== named.id) {
        if (named.place !== null && !put) named.leftAt = motion.current.clock.now
        // The bar over a selection has come to stand where it stood: it keeps the place it takes now no longer than that bar.
        if (state.toolbar && named.place !== (put?.place ?? null) && named.shown.put && boxesMeet(named.shown.put.box, state.toolbar, NAME_AIR)) named.aside = 'toolbar'
        named.place = put ? put.place : null
        named.out = put?.out ?? 0
        named.onTwo = put?.twoLines === true
        named.amountStood = put?.amount ?? null
      }
      if (put) {
        if (!put.hand) ordinary.push(put.box)
        if (put.place === 'under') under.set(named.id, put.box)
      }
      // Its plate is in the drawing while the layout has it or something of it is still there.
      const wanted = put !== null || named.shown.put !== null
      if (named.wanted !== wanted) {
        named.wanted = wanted
        again = true
      }
      // A press takes the pointing away while the button is down, so a shape the pointer left a moment ago counts as pointed at: the name of a shape
      // just pressed stands whole where it will stand in the drawing of the press, and the selection's marker takes its place by it once.
      const next = drawn && small ? stepName(named.shown, put, delta, { whole: state.whole || state.gave.has(named.id), atOnce: state.pointed === named.id || pointer.current.left.has(named.id) }) : NAME_GONE
      named.shown = next
      if (drawn && nameFades(next, put)) again = true
      if (!drawn || !small || !next.put || !named.spot) {
        const back = named.stepped
        // Its small name is whole again. Where it had left the drawing it joins the next one (a name that went
        // without a fade): the readable name stays for this one drawing, so that the shape is never without a name.
        const leftOut = !!back && !back.object.visible
        if (back) {
          paintSmall(back, 1)
          named.stepped = null
          again = true
        }
        if (drawn && !leftOut) setPlate(plate, { opacity: 0 })
        continue
      }
      // The hairline to its shape, where it stands over or beside it: painted in this very drawing, so that a
      // picture, which has no next drawing, has it too.
      const tie = nameTie(next.put, next.put.hand && state.outlined.has(named.id))
      const tieOut = tie ? tieOutOf(next.put) : 0
      // And its words as this drawing has them, on one line or on two, with an amount or without.
      const lines = linesOf(named, next.put.twoLines === true, next.put.amount)
      // The tab under a title in its own corner, as this drawing sees it. A name that is going keeps the one it has.
      const tab = next.put === put ? tabUnder(named, put) : named.tab
      // And the colour its rim is painted in, which follows where it stands.
      const rim = readAgainst(named.against, next.put.place, tab !== null)
      if (named.words && (tie !== named.tie || lines !== named.words.lines || rim !== named.words.rim || named.size !== named.words.size || tabKey(tab) !== tabKey(named.tab) || tieOut !== named.tieOut)) {
        named.tie = tie
        named.tieOut = tieOut
        named.tab = tab
        named.words = { ...named.words, lines, size: named.size, rim, linkFrom: linkFrom(named, lines), tab }
        paintName(plate, { ...named.words, tie, tieOut })
      }
      // From where the shape's middle is seen to the middle of the plate's top (y up): the box is on whole pixels.
      // A name that is going stays where it stood by its shape.
      const reach = tabReach(named.tab, next.put.box)
      if (next.put === put) plate.uniforms.shiftPixels.value.set(put.box.x + put.box.width / 2 + plateOffset(named.tie, reach, named.tieOut) - named.spot.x, named.spot.y - (put.box.y - plateOver(reach, named.tie, named.tieOut)))
      const strength = small.strength * (small.words ?? 1) * named.through * next.shown
      setPlate(plate, { opacity: strength })
      plate.mesh.userData = { box: next.put.box, place: next.put.place, hand: next.put.hand, near: next.put.near, strength, forced: next.put.forced, out: next.put.out ?? 0, shown: next.shown, tie: named.tie, tab: named.tab, lines, font: named.mono ? 'mono' : undefined, pen: named.words?.pen !== undefined }
      if (next.put.hand) inHand.push(next.put.box)
      // The drawing's own name is what the readable one leaves of it; at nothing it leaves the drawing. A label
      // that holds more than its readable name says stays whole, but for one whose tag gives way in this picture.
      if (named.stepped && named.stepped !== small) paintSmall(named.stepped, 1)
      named.stepped = small
      const left = named.labelStays && !state.gave.has(named.id) ? 1 : 1 - next.shown
      if (small.object.visible !== left > 0) again = true
      paintSmall(small, left)
    }
    setTextBoxes('names', ordinary)
    setTextBoxes('handAsDrawn', inHand)
    noteNamesUnder(under)
    // For tests and whoever checks the stage: what this drawing was laid out among, and what came of it.
    const root = group.current
    if (root) root.userData = { small: state.asks.length, shown: layout.names.size, forced: forcedNames(layout), why: layout.why, taken: layout.taken ?? null, shapes: state.stage.shapes, signs: state.stage.signs, piles: state.stage.piles ?? NO_BOXES, tabs: state.stage.tabs, before: state.stage.before, lines: lines.map((line) => line.box), hung: [...state.lines.hung].map(([id, box]) => ({ id, box })), over: [...state.lines.over.keys()], waiting: [...state.lines.waiting], fresh: motion.current.fresh, guessed: motion.current.guessed, arrivals: motion.current.arrivals }
    if (again) invalidate()
  }

  useFrame((frame, delta) => {
    const root = group.current
    const layouts = meshes.current
    if (!root || !layouts) return
    // The seconds the drawing about to be made is handed: the names' clock is stepped by them as it is laid out.
    motion.current.last = Math.max(0, delta)
    motion.current.tick += motion.current.last
    // One moment for the plates' pins and for both layouts of this drawing, the same that the sheets hand the
    // courses: a shape on its way to another layer stands at one height in all of them, where its body is drawn.
    wallAt.current = momentOf(frame)
    const ui = useUI.getState()
    const doc = diagramAsDrawn()
    const made = madeFor.current
    // Before the names are made for a recording's own drawing. A drawing that is still arriving keeps no place.
    if (ui.exporting && !page.current && !motion.current.fresh) {
      const { key, begun, home } = motion.current
      const stand = new Map([...namedRef.current.values()].map(({ id, place, out, onTwo, home, homeOut, homeOnTwo }) => [id, { place, out, onTwo, home, homeOut, homeOnTwo }]))
      page.current = { key, begun, camera: home.slice(), stand }
    }
    const links = useWorkspaceNames.getState().names
    if (made.doc !== doc || made.links !== links || made.handed !== smallNamesEpoch() || made.fonts !== fonts.current) {
      const before = namedRef.current
      const after = gather(doc, links, before)
      for (const [id, named] of before) {
        if (after.get(id) === named) continue
        // A shape that is gone, or drawn anew: what it stepped back comes back, its plate goes or is painted again.
        if (named.stepped && !after.has(id)) paintSmall(named.stepped, 1)
        if (!after.has(id) && named.plate) {
          root.remove(named.plate.mesh)
          named.plate.dispose()
        }
      }
      if (made.fonts !== fonts.current) {
        for (const named of after.values()) {
          named.madeFor = -1
          named.plate?.forget()
        }
      }
      namedRef.current = after
      // The two cuts of the monospace font are asked of the page only where a name of the drawing says the font; every name is made again when they come.
      const cuts = monoFontsFor(after.values())
      if (cuts) {
        void cuts.then(() => {
          fonts.current++
          invalidate()
        })
      }
      const type = brandTypeOf(doc.settings)
      const face = brandFontFor(type, typeAsked.current)
      typeAsked.current = type
      if (face) {
        void face.then(() => {
          fonts.current++
          invalidate()
        })
      }
      // What lies under a title may have turned with the document: it is asked anew below.
      madeFor.current = { doc, links, handed: smallNamesEpoch(), fonts: fonts.current, under: '' }
    }
    // What the titles are read against, in the very drawing in which the sheets or the document turn; none is asked in any other.
    const under = surfacesKey(ui)
    if (madeFor.current.under !== under) {
      readTitles(namedRef.current, doc, ui)
      madeFor.current.under = under
    }
    layouts.first.onBeforeRender = (renderer, _scene, camera) => layOutFirst(renderer, camera)
    layouts.second.onBeforeRender = (renderer, _scene, camera) => layOutSecond(renderer, camera)
    const named = namedRef.current
    // While a diagram opens or closes no name is drawn: the small names are whole.
    const there = ui.diagramTransition === null && named.size > 0 && smallNames().size > 0
    layouts.first.visible = there
    layouts.second.visible = there
    if (!there) {
      // No layout sees a stage that has no name to lay out: where it is another than the names remember (an empty
      // drawing between a drawing's close and its opening again), they remember none, and what comes next opens.
      motion.current.key = stageRemembered(motion.current.key, stageOn(doc, ui))
      // Nor does a layout say whether names are on their way: they are only while a diagram that has names opens or closes.
      sayNamesArriving(ui.diagramTransition !== null && named.size > 0)
      putBack()
      for (const entry of named.values()) {
        giveBack(entry)
        entry.wanted = false
        entry.place = null
        entry.out = 0
        entry.shown = NAME_GONE
      }
      setTextBoxes('hand', NO_BOXES)
      setTextBoxes('handAsDrawn', NO_BOXES)
      setTextBoxes('names', NO_BOXES)
      noteNamesUnder(NOWHERE)
      noteLines(NOTHING_SAID)
      return
    }
    // Of the drawing as the file keeps it: what the name of the drawing itself is asked by.
    const asked = (load.current = nameLoadNow(load.current))
    const resolution = Math.max(1, Math.min(4, Math.ceil(stageFrame.pixelRatio.value)))
    for (const entry of named.values()) {
      const small = smallName(entry.id)
      // On the stage: the names the last layout chose. In a capture, which has no next drawing: every name. A
      // name that is neither gives its plate back (after a capture too, which made one for every small name).
      if (!small || !(entry.wanted || ui.exporting)) {
        giveBack(entry)
        continue
      }
      if (blockIsOld(entry, small.drawnAt)) makeBlock(entry, small.drawnAt)
      let plate = entry.plate
      if (!plate) {
        plate = entry.plate = createPlate({ order: NAME_ORDER, depthTest: false })
        plate.mesh.name = `name:${entry.id}`
        plate.mesh.raycast = noRaycast
        root.add(plate.mesh)
      }
      // Which of two names is drawn over the other where their rims meet is the document's, not the order their plates were made in.
      plate.mesh.renderOrder = nameDrawOrder(entry.index)
      const lines = linesOf(entry, entry.shown.put ? entry.shown.put.twoLines === true : entry.onTwo, entry.shown.put?.amount)
      entry.words = {
        lines,
        linkFrom: linkFrom(entry, lines),
        size: entry.size,
        bold: entry.bold,
        italic: entry.italic,
        mono: entry.mono,
        type: entry.type,
        pen: penOf(entry, asked, small),
        ink: entry.ink,
        rim: readAgainst(entry.against, entry.shown.put ? entry.shown.put.place : entry.place, entry.tab !== null),
        align: entry.lies === 'corner' ? 'left' : 'center',
        resolution,
        tab: entry.tab,
      }
      const block = paintName(plate, { ...entry.words, tie: entry.tie, tieOut: entry.tieOut })
      const made = [entry.withAmount?.under, entry.withAmount?.inRow, entry.two].find((block) => block?.lines === lines) ?? entry
      made.width = block.width
      made.height = block.height
      const { node } = entry
      const uniforms = plate.uniforms
      uniforms.anchor.value.set(node.position.x, drawnBaseY(doc, node, wallAt.current), node.position.z)
      uniforms.shiftWorld.value.set(0, 0)
      uniforms.align.value.set(0.5, 1)
      // One size on screen at every zoom; nowhere until it is laid out for the frame that is drawn.
      setPlate(plate, { pinned: 1, inWorld: 0, minPixels: 0, maxGrowth: 1, opacity: 0 })
      plate.show()
    }
  })

  const hears = useNamePointer()
  return <group ref={group} name="shape-names" {...hears} />
}
