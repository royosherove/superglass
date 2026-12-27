import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import { Vector3 } from 'three'
import type { Camera, Group, OrthographicCamera, WebGLRenderer } from 'three'
import { connectorLook } from '../../factory'
import type { Badge, ConnectorLook } from '../../factory'
import type { KindSign, WhenSign } from '../../factory/words/lineSigns'
import type { RoutedEdge } from '../../geometry/routeTypes'
import { backgroundOf } from '../../model/backgroundOf'
import type { ArchDocument, Color, EdgeItem, ID } from '../../model/types'
import { useDocWithShapesOnStage } from '../../store/shapeOnStage'
import { useUI } from '../../store/uiStore'
import { invalidate } from '../bridge'
import { createConnectorFade, FAINTEST } from '../flow/flowFade'
import { createConnectorFades, createLayerWatch, watchLayers } from '../flow/layerFade'
import { routeTable, sampleRoute } from '../flow/routeTable'
import type { RouteTable } from '../flow/routeTable'
import { drawnRoutes } from '../handles/carried'
import { GHOST_THRESHOLD, layerPresence } from '../layerDive'
import { diagramAsDrawn } from '../stage/drawn'
import { pointUnderFloor } from '../stage/sheets/floorView'
import { wallClock } from '../stage/sheets/wallClock'
import { useGraphicsEpoch } from '../stageSurface'
import { stageFrame } from './frame'
import { connectorOnStage } from './itemPlaces'
import { createPlate, loadPlateFonts, setPlate } from './plate'
import type { Plate } from './plate'
import type { Box } from './plateLayout'
import { at, createStageLook, endRooms, LINE_POINTS, see, shareAlong, unitSeen } from './seenOnStage'
import type { LineSeen, StageSeen } from './seenOnStage'
import { createSignBook, paintTags, shrinksWell, tagsWide, toneInk } from './signPaint'
import { blockLayout, CARRIES_ALONG, LINE_SIGN_ORDER, lineScale, MARK_GONE_UNDER, namesSettled, ONLY_ALONG, onWholePixels, placeBlock, placeSign, scaledLayout, SIGN_SMALL, signAcross, signBox, signForm, signPx } from './signRules'
import type { BlockLayout, BlockPlace, Disc, DrawnBlock, LineSignPlace, SignGround } from './signRules'
import { noteSignsDrawn } from './signsDrawn'
import { textBoxes, textBoxesOf } from './stageText'
import { keepGaps, TAG_ALONG, TAG_HEIGHT, tagBox, TAGS_MOST, tagsToDraw } from './tagRules'
import { signPlace } from './waitSource'

/**
 * What a connector says of itself on the stage (docs/design/ai-factory-spec.md, 6.1, 6.3 and 6.4): its tags, a
 * word or two ("failed", "30%", "×8", "parks"), and its signs: the icon of the outcome it is taken at, and the
 * icon of each kind of work it names, under the word that names it ("request", "only pull requests",
 * "writes"). The runtime's `connectorLook(id)` says which connector has any and when they show: the tags in
 * Build whatever the lens and elsewhere under the lens Numbers, the signs in every view; this draws what it is
 * given.
 *
 * The tags of a connector are one plate: its words, 10 px on screen at 100 per cent and nearer and smaller with
 * the drawing zoomed out (`lineScale`: every mark of a line shrinks with the shapes), each in its tone's colour
 * on a wash of the background, side by side, centred a third of the way along from the connector's start and
 * 8 px off its line. They stand where they stand with no sign about, and are the first text to give way to the
 * other texts of a run (`tagRules.ts`). A sign is a plate of its own, under the work of a run (`signRules.ts`,
 * `signPaint.ts`): the ring of an outcome on its line, the block of a kind of work beside the line. A WORD THE
 * DRAWING SHOWS IS NEVER LOST TO A SIGN: the signs are placed after the tags and keep off them, as off every
 * other word; where one has no free place at all, the readable names, as the tags, are drawn over it
 * (`LINE_SIGN_ORDER`). A word that a block prints over its tile is left out of the tags: each word stands
 * once (a tile whose words found no room stands alone, and its word is a tag as before). All are in the scene,
 * so an exported picture has them. They are where the connector is: not on one that is not drawn, stepped back
 * with it, fading with its layers as the work on it does, and gone from a layer that is a ghost.
 *
 * Where a plate goes depends on how its connector is seen, so the plates are laid out as the frame is drawn,
 * from the camera it is drawn with, as the callouts are: an export frames the picture its own way.
 */

/** Drawn over the work, under the lines of shapes, the callouts and the caption. */
const TAG_ORDER = 55
/** The way a line runs where its tags stand is read over this many world units either side. */
const DIRECTION_REACH = 6

/** What every connector's plate is worn with in a frame: how its layers fade, how far it is stepped back, and who keeps a place two of them want. */
interface Wearing {
  /** The fade of the layers at its two ends, and whether what is drawn along it fades between them; `faded` false while no layer fades. */
  faded: boolean
  from: number
  to: number
  sloped: boolean
  /** How far the connector is stepped back while something else is lit. */
  emphasis: number
  /** Selected first, then pointed at, then the rest. */
  rank: number
}

interface WornTags {
  id: ID
  plate: Plate
  /** What the connector's tags say in the frame in hand; which of them the plate prints is known as the drawing is laid out. */
  said: readonly Badge[]
  /** The connector's route in the frame in hand; null while it has no tags on the stage. */
  table: RouteTable | null
  /** How strongly its tags are drawn: its layers' fade and how far it is stepped back. */
  opacity: number
  /** How wide all its words are painted together, and the words that was measured for (null: not measured, or with a font that has been replaced since). */
  wide: number
  measured: string | null
  rank: number
  /** Where it is seen in the drawing in hand; `seen` false behind the camera. */
  seen: boolean
  seenX: number
  seenY: number
  box: Box
  /** How much of their size at 100 per cent the tags are drawn at where they stand (`lineScale`), and how wide their plate was last painted. */
  scale: number
  paintedWide: number
}

/** What every sign of a connector is worn with, whichever of its signs it is. */
interface WornPart extends Wearing {
  id: ID
  plate: Plate
  edge: EdgeItem
  tie: ConnectorLook['tie']
  /** The places something took from it since the stage was last seen anew: it does not go back to them. */
  left: Box[]
  /** The box of its place where the last drawing drew it, null where it did not: the other signs keep off it. */
  drawnAt: Box | null
  /** How many pixels across the sign is asked to stand in the drawing in hand: its usual size at the drawing's own scale where it stands (`signAcross`). */
  across: number
}

/** The ring of the outcome a connector is taken at. */
interface WornRing extends WornPart {
  part: 'when'
  sign: WhenSign
  /** Where it stood in the last drawing: kept for as long as the stage is seen as it was and the place is free. */
  place: LineSignPlace | null
}

/** The block of a kind of work a connector names: what it carries (or writes), what alone it takes. */
interface WornBlock extends WornPart {
  part: (typeof BLOCK_PARTS)[number]
  sign: KindSign
  place: BlockPlace | null
  /** How the whole block is laid out as it is painted: its words over its tile. */
  layout: BlockLayout
}

type WornSign = WornRing | WornBlock

/** The tags that the blocks of a drawing print over their tiles, by connector: which of its tags each is. */
type Printed = ReadonlyMap<ID, readonly number[]>

/** A drawing with no sign in hand prints none. */
const NONE_PRINTED: Printed = new Map()

/** Where the tags of a connector stand in the drawing in hand. */
interface TagAsk {
  id: ID
  box: Box
  rank: number
  /** How many words its plate holds. */
  count: number
}

/** True where the blocks of a connector print every word its tags hold (`count` of them): the tags are then not drawn. */
function printsAll(blocks: readonly WornBlock[], count: number): boolean {
  for (let tag = 0; tag < count; tag++) if (!blocks.some((block) => block.sign.tag === tag)) return false
  return count > 0
}

/** What a block says, for the lane's rule (`DrawnBlock.says`): its kind of work and the words over its tile. */
const saysOf = (sign: KindSign): string => `${sign.kind}\n${sign.words}`

/** The blocks a connector may wear, and how far along its line each stands. */
const BLOCK_PARTS = ['carries', 'only'] as const
const BLOCK_ALONG = { carries: CARRIES_ALONG, only: ONLY_ALONG } as const
/** Where along its line a sign's scale is taken: a ring's at the middle, a block's where it first asks to stand. */
const SCALE_ALONG = { when: 1 / 2, ...BLOCK_ALONG } as const
/** True for a block that is drawn with its words: not one that is a plain dot, so far away. */
const inWords = (block: WornBlock): boolean => signForm(block.across) === 'drawing'
/** Every sign a connector may wear: its ring, then its blocks. */
const SIGN_PARTS = ['when', ...BLOCK_PARTS] as const
/** The name of a sign's mesh, for a test and a checker: `line-sign:<connector id>:<when|carries|only>`. */
const signName = (id: ID, part: WornSign['part']): string => `line-sign:${id}:${part}`

const NO_ROUTES: ReadonlyMap<ID, RoutedEdge> = new Map()

function routesOf(doc: ArchDocument): ReadonlyMap<ID, RoutedEdge> {
  try {
    return drawnRoutes(doc)
  } catch {
    // A diagram whose connectors cannot be routed has no line for a tag to stand beside.
    return NO_ROUTES
  }
}

function unit(value: number): number {
  return value >= 1 ? 1 : value > 0 ? value : 0
}

/** How sharp a plate is painted: as sharp as the frame it is drawn in, on the stage and in an export alike. */
function paintResolution(): number {
  return Math.max(1, Math.min(4, Math.ceil(stageFrame.pixelRatio.value)))
}

const asked = createConnectorFade()
const spot = new Float32Array(3)
const near = new Float32Array(3)
const forward = new Vector3()
const line = new Float32Array(LINE_POINTS * 2 + 2)
const along = { x: 1, y: 0 }

/**
 * How strongly what stands `share` of the way along a connector is drawn, by its layers: their fade as it was
 * read for the frame in hand, taken there, and nothing on a layer that is a ghost or not revealed (the words
 * are gone by the time their layer is one, and come back as it turns solid).
 */
function strengthAlong(doc: ArchDocument, edge: EdgeItem, table: RouteTable, share: number, worn: Wearing): number {
  if (!worn.faded) return 1
  let far = 0
  if (worn.sloped) {
    sampleRoute(table, share, near, 0)
    const fromY = table.points[1]
    const climb = table.points[table.segments * 3 + 1] - fromY
    far = Math.abs(climb) > 1e-3 ? unit((near[1] - fromY) / climb) : share
  }
  const layerId = doc.nodes[far < 0.5 ? edge.source.nodeId : edge.target.nodeId].layerId
  const solid = unit((layerPresence(layerId) - GHOST_THRESHOLD) / (1 - GHOST_THRESHOLD))
  return (worn.from + (worn.to - worn.from) * far) * solid
}

/** Takes a plate off the stage for good: a connector's tags (kept by its id), one of its signs (kept by its mesh's name). */
function takeOff<Worn extends { plate: Plate }>(worn: Map<string, Worn>, key: string, root: Group): void {
  const wearing = worn.get(key)
  if (!wearing) return
  root.remove(wearing.plate.mesh)
  wearing.plate.dispose()
  worn.delete(key)
}

/** The parts of a block where it is drawn, in pixels of the stage, for a test and a checker: its tile, and the wash of its words (null for a tile that stands alone). */
function partsOnStage(layout: BlockLayout, box: Box): { tile: Box; words: Box | null } {
  const onStage = (part: Box): Box => ({ x: box.x + part.x, y: box.y + part.y, width: part.width, height: part.height })
  return { tile: onStage(layout.tile), words: layout.words && onStage(layout.words) }
}

/** Lets a sign forget where it stood: it is placed anew from its first place, and the other signs keep off it once it stands again. */
function placeAnew(sign: WornSign): void {
  sign.place = null
  sign.left.length = 0
  sign.drawnAt = null
}

export function ConnectorTags() {
  const group = useRef<Group>(null)
  const wornRef = useRef<{ tags: Map<ID, WornTags>; signs: Map<string, WornSign> }>(null)
  /** The paintings of the signs: one for each sign in use, whoever wears it. */
  const book = useMemo(() => createSignBook(), [])
  useEffect(
    () => () => {
      for (const { plate } of wornRef.current?.tags.values() ?? []) plate.dispose()
      for (const { plate } of wornRef.current?.signs.values() ?? []) plate.dispose()
      wornRef.current = null
      book.empty()
      noteSignsDrawn([])
    },
    [book],
  )

  // What a 2D canvas holds can be emptied with the graphics context, and words painted before the label font
  // arrived used a stand-in: every tag and every sign is painted again.
  const graphics = useGraphicsEpoch()
  useEffect(() => {
    let mounted = true
    const again = (): void => {
      if (!mounted) return
      for (const tags of wornRef.current?.tags.values() ?? []) {
        tags.plate.forget()
        tags.measured = null
      }
      book.empty()
      invalidate()
    }
    again()
    void loadPlateFonts().then(again)
    return () => {
      mounted = false
    }
  }, [graphics, book])

  // With no run on the stage nothing moves: what a connector carries is set in the document, and a change of
  // it may change nothing else in the scene. So may pointing at a connector, which gives its tags the first place.
  const drawnDoc = useDocWithShapesOnStage()
  const pointedAt = useUI((s) => s.hoveredEdgeId)
  useEffect(() => {
    invalidate()
  }, [drawnDoc, pointedAt])

  const fades = useMemo(() => createConnectorFades(), [])
  const look = useMemo(() => createStageLook(), [])
  const layers = useRef(createLayerWatch())
  const lastDoc = useRef<ArchDocument | null>(null)
  /** The tags and the signs of the frame in hand, the drawing they were last laid out for, the readable names that stood in that drawing (the book's own list: another one once a name has moved), when the stage was last seen anew, in seconds, and the connectors' lines whose gaps are kept (the look's own map: another one once it has looked anew). */
  const inHand = useRef<{ tags: WornTags[]; signs: WornSign[]; laidOutFor: number; names: readonly Box[]; seenAnewAt: number; lines: ReadonlyMap<ID, LineSeen> | null }>({ tags: [], signs: [], laidOutFor: -1, names: [], seenAnewAt: 0, lines: null })

  /**
   * Puts the signs of the frame in hand where they stand (`placeSign`, `placeBlock`), the selected connector's
   * first, then the pointed one's, then in the document's order: every ring, then every block. Each by its own
   * place: its layers' fade and the floor that may hide it are taken at the point of the line where that sign
   * stands. `tags`: where the tags of this drawing stand, by connector: a sign keeps off them as off every
   * other word. Answers the words the blocks print over their tiles.
   */
  const layOutSigns = (signs: WornSign[], seen: StageSeen, camera: Camera, doc: ArchDocument, words: readonly Box[], discs: readonly Disc[], tags: ReadonlyMap<ID, TagAsk>): Printed => {
    const printed = new Map<ID, number[]>()
    const { width, height } = stageFrame
    const most = signPx(height)
    // Each sign at the drawing's own scale where it stands; one whose size is another now is placed anew.
    for (const entry of signs) {
      const own = seen.lines.get(entry.id)
      if (!own) continue
      sampleRoute(own.table, SCALE_ALONG[entry.part], spot, 0)
      const across = signAcross(most, unitSeen(spot[0], spot[1], spot[2], width, height))
      if (across === entry.across) continue
      entry.across = across
      placeAnew(entry)
    }
    // Every word a sign keeps off: the texts of the stage's book, the wait signs' words, the names under the
    // shapes, and the tags of this drawing.
    const keptOff = [...textBoxes(), ...words, ...seen.names]
    for (const tag of tags.values()) keptOff.push(tag.box)
    // Where the signs stand, so that none is laid on another: each where the last drawing drew it, until this
    // one has placed it.
    const standing: Box[] = []
    for (const entry of signs) if (entry.drawnAt) standing.push(entry.drawnAt)
    /** Notes where a sign is drawn in this drawing (null: it is not): its box among those that stand follows it. */
    const stand = (entry: WornSign, box: Box | null): void => {
      if (entry.drawnAt === box) return
      const slot = entry.drawnAt ? standing.indexOf(entry.drawnAt) : -1
      if (slot >= 0 && box) standing[slot] = box
      else if (slot >= 0) standing.splice(slot, 1)
      else if (box) standing.push(box)
      entry.drawnAt = box
    }
    // The names as the stage draws them over a sign: the readable ones, those in hand among them.
    const names = [...textBoxesOf('names'), ...textBoxesOf('hand')]
    const ground: SignGround = { shapes: seen.pictures, taken: keptOff, names, signs: standing, discs, lines: seen.everyLine, texts: seen.everyText }
    /** The blocks this drawing has drawn so far: a line that shares a lane with one that says the same wears that one. */
    const drawnBlocks: DrawnBlock[] = []
    /** Keeps the place a sign was given in this drawing (null: its line has none that is its own): one it leaves for another (`last`) is noted, so that it does not go back. */
    const keep = <Place extends LineSignPlace>(entry: { place: Place | null; left: Box[] }, last: Place | null, place: Place | null): Place | null => {
      if (last && place && (last.box.x !== place.box.x || last.box.y !== place.box.y)) entry.left.push(last.box)
      entry.place = place
      return place
    }
    /** Where a ring stands in this drawing, by its own rule. */
    const ringPlace = (entry: WornRing, own: LineSeen): LineSignPlace | null => {
      const rooms = endRooms(entry.edge, entry.tie, own, seen.marked, width, height)
      return keep(entry, entry.place, placeSign({ own, size: entry.across, startRoom: rooms.start, endRoom: rooms.end, text: seen.texts.get(entry.id) ?? null, last: entry.place, left: entry.left }, ground))
    }
    /**
     * Where the blocks of one connector stand, by their own rule, each off those before it. Where they print
     * every word of the connector's tags the tags are not drawn, and a block may stand where they stood; but a
     * tile that stands alone, or is not drawn (null), leaves its word to the tags, and then every block of the
     * connector keeps off them. A tile stands alone only beside the tag that says its word (`word`).
     */
    const blockPlaces = (blocks: readonly WornBlock[], own: LineSeen): Array<BlockPlace | null> => {
      const tag = tags.get(blocks[0].id)
      const among = (ownTags: Box | null): Array<BlockPlace | null> =>
        blocks.map((entry) => {
          // A block shrinks whole, its words with its tile; a dot stands where the block would, with no word over it.
          const layout = inWords(entry) ? scaledLayout(entry.layout, entry.across / most) : blockLayout(entry.across, null)
          const word = tag && entry.sign.tag !== null ? tag.box : null
          const place = placeBlock({ own, share: BLOCK_ALONG[entry.part], width: layout.width, height: layout.height, tile: signBox(entry.across), text: seen.texts.get(entry.id) ?? null, last: entry.place, left: entry.left, ownTags, word, says: saysOf(entry.sign), drawn: drawnBlocks }, ground)
          stand(entry, place ? place.box : null)
          return place
        })
      if (!tag || !printsAll(blocks.filter(inWords), tag.count)) return among(null)
      const places = among(tag.box)
      if (!places.some((place) => place === null || place.alone)) return places
      for (const entry of blocks) stand(entry, entry.place ? entry.place.box : null)
      return among(null)
    }
    /** Puts the plate of a sign where the sign stands; answers its box on whole pixels, or null where it is not drawn. */
    const plateAt = (entry: WornSign, own: LineSeen, place: LineSignPlace): Box | null => {
      const share = shareAlong(own, place.along)
      sampleRoute(own.table, share, spot, 0)
      // A layer's sheet that is a floor hides the line there: its sign goes with it (it is drawn over everything).
      if (pointUnderFloor(camera, spot[0], spot[1], spot[2], doc)) return null
      const strength = strengthAlong(doc, entry.edge, own.table, share, entry)
      const opacity = strength * entry.emphasis
      if (strength <= FAINTEST || opacity <= 0.01 || !see(spot[0], spot[1], spot[2], width, height)) return null
      const form = signForm(place.size)
      // On whole pixels: a ring between two pixels is soft.
      const box = onWholePixels(place.box)
      const { uniforms, mesh } = entry.plate
      uniforms.anchor.value.set(spot[0], spot[1], spot[2])
      uniforms.align.value.set(0.5, 0.5)
      // From where the point of the line is seen to the middle of the sign.
      uniforms.shiftPixels.value.set(box.x + box.width / 2 - at.x, at.y - (box.y + box.height / 2))
      setPlate(entry.plate, { opacity })
      const background = backgroundOf(doc)
      const resolution = paintResolution()
      // The painting it is drawn from: the usual one where it stands as it was asked, the small one where it is
      // left smaller; at 100 per cent each as large as it is painted, zoomed out that much smaller.
      const painted = place.size === entry.across ? most : SIGN_SMALL
      const scale = place.size / painted
      // The whole block, its words over its tile; else the tile alone (its words found no room), or a plain dot.
      const whole = entry.part !== 'when' && form === 'drawing' && !entry.place?.alone
      let layout = blockLayout(painted, null)
      // The colour a sign is told by, and all that is left of it where it is a dot: its outcome's, or its kind of work's.
      const ink = entry.part === 'when' ? toneInk(entry.sign.tone, background) : entry.sign.color
      if (form === 'dot') book.wearDot(entry.plate, ink, painted, background, resolution)
      else if (entry.part === 'when') book.wear(entry.plate, entry.sign, painted, background, resolution)
      else layout = book.wearKind(entry.plate, entry.sign, !whole, painted, background, resolution) ?? (whole ? entry.layout : layout)
      uniforms.size.value.set(layout.width * scale, layout.height * scale)
      // For a test and a checker: where the sign stands in this drawing, how many pixels across it is, what is drawn of it and in which colour.
      mesh.userData = { box, stands: place.stands, at: place.at, crossed: place.crossed, size: place.size, form, ink }
      if (entry.part !== 'when') Object.assign(mesh.userData, partsOnStage(scaledLayout(layout, scale), box))
      return box
    }
    /** Draws a sign at its place (null: it has none) and notes that place among the signs; answers its box where it is drawn. A sign that is not drawn says nothing of where it stands. */
    const draw = (entry: WornSign, own: LineSeen, place: LineSignPlace | null): Box | null => {
      const box = place && plateAt(entry, own, place)
      stand(entry, box && place ? place.box : null)
      if (!box) entry.plate.mesh.userData = {}
      return box
    }
    // Stable: connectors of one rank keep the document's order, their rings before their blocks.
    signs.sort((a, b) => a.rank - b.rank || Number(a.part !== 'when') - Number(b.part !== 'when'))
    const rings: string[] = []
    for (let first = 0; first < signs.length; first++) {
      const entry = signs[first]
      const own = seen.lines.get(entry.id)
      if (!own) {
        stand(entry, null)
        continue
      }
      if (entry.part === 'when') {
        if (draw(entry, own, ringPlace(entry, own))) rings.push(entry.sign.outcome)
        continue
      }
      // The blocks of one connector follow each other, and are placed together.
      const blocks = [entry]
      for (let next = signs[first + 1]; next && next.part !== 'when' && next.id === entry.id; next = signs[first + 1]) {
        blocks.push(next)
        first++
      }
      const places = blockPlaces(blocks, own)
      blocks.forEach((block, nth) => {
        const place = places[nth]
        const box = draw(block, own, keep(block, block.place, place))
        if (box && place) drawnBlocks.push({ says: saysOf(block.sign), place })
        // A word that a block prints over its tile is not a tag as well. A tile that stands alone, or a block
        // that is not drawn, prints none: its word stays a tag.
        if (box && place && !place.alone && inWords(block) && block.sign.tag !== null) printed.set(block.id, [...(printed.get(block.id) ?? []), block.sign.tag])
      })
    }
    noteSignsDrawn(rings)
    return printed
  }

  /**
   * Says where the tags of each connector of the frame in hand belong, the first to be kept first: beside their
   * line, off the shapes and the names (`shapes`), where they stand with no sign about: the signs come after
   * them and keep off them.
   */
  const tagAsks = (tags: WornTags[], camera: Camera, doc: ArchDocument, plan: boolean, shapes: readonly Box[]): TagAsk[] => {
    const { width, height } = stageFrame
    const asks: TagAsk[] = []
    for (const entry of tags) {
      // Nowhere until it has a place: it is in the list of things to draw by now, so it is drawn as nothing.
      setPlate(entry.plate, { opacity: 0 })
      entry.seen = false
      const whole = entry.table
      if (!whole) continue
      // How wide all its words are together: measured once for what it says.
      const says = entry.said.map((tag) => tag.text).join('\n')
      if (entry.measured !== says) {
        entry.measured = says
        entry.wide = tagsWide(entry.plate, entry.said)
      }
      // Nothing to say, or nothing to paint on.
      if (!(entry.wide > 0)) continue
      const table = plan && whole.plan ? whole.plan : whole
      sampleRoute(table, TAG_ALONG, spot, 0)
      // At the drawing's own scale where they stand: zoomed out they shrink with the shapes, and are gone where
      // they would be a speck (or are not seen at all).
      entry.scale = lineScale(unitSeen(spot[0], spot[1], spot[2], width, height))
      if (TAG_HEIGHT * entry.scale < MARK_GONE_UNDER) continue
      // A layer's sheet that is a floor hides the line there: its tags go with it (they are drawn over everything).
      if (pointUnderFloor(camera, spot[0], spot[1], spot[2], doc)) continue
      entry.seen = true
      entry.seenX = at.x
      entry.seenY = at.y
      entry.plate.uniforms.anchor.value.set(spot[0], spot[1], spot[2])
      // The way the line runs there, as it is seen: from a little before the point to a little after it, and
      // from end to end of a line that is seen end-on just there.
      along.x = 1
      along.y = 0
      const close = Math.min(TAG_ALONG, DIRECTION_REACH / Math.max(table.length, 1e-6))
      for (let attempt = 0; attempt < 2; attempt++) {
        sampleRoute(table, attempt === 0 ? TAG_ALONG - close : 0, near, 0)
        if (!see(near[0], near[1], near[2], width, height)) continue
        const fromX = at.x
        const fromY = at.y
        sampleRoute(table, attempt === 0 ? TAG_ALONG + close : 1, near, 0)
        if (!see(near[0], near[1], near[2], width, height)) continue
        if (Math.hypot(at.x - fromX, at.y - fromY) < 0.5) continue
        along.x = at.x - fromX
        along.y = at.y - fromY
        break
      }
      // The whole connector as it is seen: its tags stand where it does not come through them.
      const stride = Math.max(1, Math.ceil(table.segments / LINE_POINTS))
      let points = 0
      for (let i = 0; i <= table.segments; i += stride) {
        const a = Math.min(i, table.segments) * 3
        if (!see(table.points[a], table.points[a + 1], table.points[a + 2], width, height)) continue
        line[points * 2] = at.x
        line[points * 2 + 1] = at.y
        points++
      }
      at.x = entry.seenX
      at.y = entry.seenY
      const box = tagBox(line, points, at, along, entry.wide * entry.scale, TAG_HEIGHT * entry.scale, shapes)
      // On whole pixels: words between two pixels are soft.
      box.x = Math.round(box.x)
      box.y = Math.round(box.y)
      entry.box = box
      asks.push({ id: entry.id, box, rank: entry.rank, count: Math.min(TAGS_MOST, entry.said.length) })
    }
    // Stable: connectors of one rank keep the document's order.
    return asks.sort((a, b) => a.rank - b.rank)
  }

  /**
   * Paints the tags that are drawn and puts them where they belong, without the words a block prints over its
   * tile in this drawing (`printed`): each word stands once. The others stay drawn as nothing.
   */
  const showTags = (tags: WornTags[], drawn: ReadonlySet<ID>, printed: Printed, background: Color): void => {
    const resolution = paintResolution()
    for (const entry of tags) {
      if (!entry.seen || !drawn.has(entry.id)) continue
      const left = printed.get(entry.id)
      const paintedAs = entry.plate.painted
      // Nothing left to say where the blocks print every word of it.
      if (!paintTags(entry.plate, left ? entry.said.filter((_, tag) => !left.includes(tag)) : entry.said, background, resolution)) continue
      const { box } = entry
      const uniforms = entry.plate.uniforms
      uniforms.align.value.set(0.5, 0.5)
      // Painted just now, the plate is as wide as its words are at 100 per cent: it is drawn at its scale.
      if (entry.plate.painted !== paintedAs) entry.paintedWide = uniforms.size.value.x
      uniforms.size.value.set(entry.paintedWide * entry.scale, TAG_HEIGHT * entry.scale)
      // What is left of the tags stands in the middle of the place they have, on whole pixels.
      const wide = uniforms.size.value.x
      const x = Math.round(box.x + (box.width - wide) / 2)
      // From where the point of the line is seen to the middle of the tags.
      uniforms.shiftPixels.value.set(x + wide / 2 - entry.seenX, entry.seenY - (box.y + box.height / 2))
      setPlate(entry.plate, { opacity: entry.opacity })
    }
  }

  /**
   * Lays out the tags and the signs of the frame in hand, once for each time the scene is drawn: called as
   * the first of their plates is about to be drawn, with the camera of that very drawing. The tags first, where
   * they stand with no sign about, and which of them the other texts of the run leave room for. Then the signs,
   * off those tags as off every other word. Last the tags are painted, without the words a block prints.
   */
  const layOut = (renderer: WebGLRenderer, camera: Camera): void => {
    const hand = inHand.current
    const drawing = renderer.info.render.frame
    const root = group.current
    if (hand.laidOutFor === drawing || !root) return
    hand.laidOutFor = drawing
    const doc = diagramAsDrawn()
    camera.getWorldDirection(forward)
    // Seen from straight above a riser between two layers is a point: a third of the way is a third of the
    // line as it is drawn there, as for the work that rides it.
    const plan = (camera as OrthographicCamera).isOrthographicCamera === true && forward.y < -0.999
    const routes = routesOf(doc)
    const seen = look(camera, root, doc, routes, stageFrame.width, stageFrame.height, plan, hand.signs.length > 0)
    // Each line this look made is said to the keeper of gaps by the route it is drawn from: one that is seen
    // where it was is not measured again (`keepGaps` of tagRules.ts says what a changed route can change).
    if (hand.lines !== seen.lines) {
      hand.lines = seen.lines
      for (const [id, own] of seen.lines) {
        const route = routes.get(id)
        if (route) keepGaps(route, own.line, own.points)
      }
    }
    // Every sign is placed anew from its first place, those that are not worn just now too: where the stage is
    // seen anew, and once the readable names of a stage that has just been seen anew stand where they rest.
    const names = textBoxesOf('names')
    const now = wallClock() / 1000
    if (seen.fresh) hand.seenAnewAt = now
    if (seen.fresh || namesSettled(hand.names.length, names.length, names !== hand.names, now - hand.seenAnewAt)) for (const sign of wornRef.current?.signs.values() ?? []) placeAnew(sign)
    hand.names = names
    // The signs of what work waits for are in no book (their seat says where each stands, and they are laid out
    // before the tags in a drawing): a connector's sign keeps off their discs and their words, and its tags give
    // way to the words too.
    const words: Box[] = []
    const discs: Disc[] = []
    for (const id in doc.nodes) {
      const waits = signPlace(id)
      if (!waits) continue
      discs.push(waits)
      if (waits.text) words.push(waits.text)
    }
    const asks = tagAsks(hand.tags, camera, doc, plan, seen.shapes)
    const drawn = tagsToDraw(asks, words.length > 0 ? [...textBoxes(), ...words] : textBoxes())
    const kept = new Map<ID, TagAsk>()
    for (const ask of asks) if (drawn.has(ask.id)) kept.set(ask.id, ask)
    showTags(hand.tags, drawn, hand.signs.length > 0 ? layOutSigns(hand.signs, seen, camera, doc, words, discs, kept) : NONE_PRINTED, backgroundOf(doc))
  }

  /** A plate that is laid out as the scene is drawn, whichever of them is drawn first. */
  const wornPlate = (root: Group, order: number): Plate => {
    const plate = createPlate({ order, depthTest: false })
    plate.mesh.onBeforeRender = (renderer, _scene, camera) => layOut(renderer, camera)
    setPlate(plate, { pinned: 1, inWorld: 0 })
    root.add(plate.mesh)
    return plate
  }

  /** Puts on what every connector wears in the frame in hand: its tags' plate and its signs', painted, and nowhere until the drawing lays them out. */
  const putOn = (root: Group, again: () => void): void => {
    const worn = (wornRef.current ??= { tags: new Map(), signs: new Map() })
    const hand = inHand.current
    hand.tags.length = 0
    hand.signs.length = 0
    for (const entry of worn.tags.values()) {
      entry.plate.hide()
      entry.table = null
    }
    for (const entry of worn.signs.values()) entry.plate.hide()
    const ui = useUI.getState()
    // While a diagram opens or closes its connectors are on their way: no words on them.
    if (ui.diagramTransition !== null) return
    const doc = diagramAsDrawn()
    if (lastDoc.current !== doc) {
      lastDoc.current = doc
      // The tags and the signs of a connector that is gone go with it.
      for (const id of [...worn.tags.keys()]) if (!doc.edges[id]) takeOff(worn.tags, id, root)
      for (const [name, sign] of [...worn.signs]) if (!doc.edges[sign.id]) takeOff(worn.signs, name, root)
    }
    const background = backgroundOf(doc)
    const resolution = paintResolution()
    const size = signPx(stageFrame.height)
    /** A connector's sign as it is worn from frame to frame: put on with a plate of its own where it was not worn yet. */
    const wornSign = <Sign extends WornSign>(id: ID, part: Sign['part'], make: (plate: Plate) => Sign): Sign => {
      const name = signName(id, part)
      let sign = worn.signs.get(name) as Sign | undefined
      if (!sign) {
        const plate = wornPlate(root, LINE_SIGN_ORDER)
        plate.mesh.name = name
        sign = make(plate)
        worn.signs.set(name, sign)
      }
      return sign
    }
    /** A sign that is painted is shown in this frame: nowhere until it is laid out for the frame that is drawn. */
    const showSign = (sign: WornSign): void => {
      setPlate(sign.plate, { opacity: 0 })
      sign.plate.show()
      hand.signs.push(sign)
    }
    let routes: ReadonlyMap<ID, RoutedEdge> | null = null
    let fading = false
    for (const id in doc.edges) {
      const drawn = connectorLook(id)
      const { signs, tags } = drawn
      // A sign the connector has no more is taken off: it asks for no outcome any more, it names no kind there.
      if (worn.signs.size > 0) for (const part of SIGN_PARTS) if (!signs?.[part]) takeOff(worn.signs, signName(id, part), root)
      if (tags.length === 0 && !signs) continue
      const edge = doc.edges[id]
      // Not on a connector that is not drawn: a hidden layer, "show only", one that is still drawing itself.
      if (!connectorOnStage(doc, edge)) continue
      routes ??= routesOf(doc)
      const route = routes.get(id)
      const table = route ? routeTable(route) : null
      if (!table || table.segments === 0) continue
      if (!fading) {
        fading = true
        // A fading layer moves on a little with every frame, and whoever moves it may run after this: one more
        // frame, so that a tag never rests on a value that was still on its way.
        if (watchLayers(doc, layers.current)) again()
        fades.begin(doc)
      }
      const wearing: Wearing = {
        faded: !layers.current.plain,
        from: 1,
        to: 1,
        sloped: false,
        // Stepped back with its connector while something else is lit.
        emphasis: unit(drawn.emphasis),
        rank: ui.selection.edgeIds.includes(id) ? 0 : ui.hoveredEdgeId === id ? 1 : 2,
      }
      if (wearing.faded) {
        fades.read(id, asked)
        wearing.from = unit(asked.from.strength)
        wearing.to = unit(asked.to.strength)
        wearing.sloped = wearing.from !== wearing.to || asked.from.scale !== asked.to.scale
      }
      if (signs && wearing.emphasis > 0.01) {
        const { tie } = drawn
        const when = signs.when
        if (when) {
          const ring = wornSign<WornRing>(id, 'when', (plate) => ({ ...wearing, id, plate, edge, tie, part: 'when', sign: when, place: null, left: [], drawnAt: null, across: size }))
          if (book.wear(ring.plate, when, size, background, resolution)) {
            Object.assign(ring, wearing, { edge, tie, sign: when })
            showSign(ring)
          }
        }
        const blocks: WornBlock[] = []
        for (const part of BLOCK_PARTS) {
          const kind = signs[part]
          if (!kind) continue
          // Until its words are painted a block is its tile alone.
          const block = wornSign<WornBlock>(id, part, (plate) => ({ ...wearing, id, plate, edge, tie, part, sign: kind, place: null, left: [], drawnAt: null, across: size, layout: blockLayout(size, null) }))
          // The whole block, its words over its tile: the laying out shows the tile alone where the words find no room.
          const layout = book.wearKind(block.plate, kind, false, size, background, resolution)
          if (!layout) continue
          // Painted another size (other words, a font that arrived): its words stand where they have room now.
          if (layout.width !== block.layout.width || layout.height !== block.layout.height) placeAnew(block)
          Object.assign(block, wearing, { edge, tie, sign: kind, layout })
          blocks.push(block)
        }
        // The wider of a connector's two blocks is placed first: the narrower one finds room in more places.
        blocks.sort((a, b) => b.layout.width - a.layout.width).forEach(showSign)
      }
      if (tags.length === 0) continue
      // Fades with its layers as the work on it does, taken where the tags stand: a third of the way along.
      const strength = strengthAlong(doc, edge, table, TAG_ALONG, wearing)
      const opacity = strength * wearing.emphasis
      if (strength <= FAINTEST || opacity <= 0.01) continue
      let wornTags = worn.tags.get(id)
      if (!wornTags) {
        const plate = wornPlate(root, TAG_ORDER)
        shrinksWell(plate)
        wornTags = { id, plate, said: tags, table: null, opacity: 0, wide: 0, measured: null, rank: 2, seen: false, seenX: 0, seenY: 0, box: { x: 0, y: 0, width: 0, height: 0 }, scale: 1, paintedWide: 0 }
        worn.tags.set(id, wornTags)
      }
      wornTags.said = tags
      wornTags.table = table
      wornTags.opacity = opacity
      wornTags.rank = wearing.rank
      // Nowhere, and not painted, until it is laid out for the frame that is drawn: which of its words a block
      // prints is known then.
      setPlate(wornTags.plate, { opacity: 0 })
      wornTags.plate.show()
      hand.tags.push(wornTags)
    }
  }

  // After the playback has been advanced and the work written: the looks of this frame are the ones read.
  useFrame(({ invalidate: again }) => {
    const root = group.current
    if (!root) return
    putOn(root, again)
    // A drawing with no sign in hand draws none; with some, the laying out says which rings it drew.
    if (inHand.current.signs.length === 0) noteSignsDrawn([])
  })

  return <group ref={group} />
}
