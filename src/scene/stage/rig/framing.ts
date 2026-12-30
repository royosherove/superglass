import { getRoutes } from '../../../geometry/routing'
import { shapeBoxes } from '../../../model/geometry'
import type { Rect2 } from '../../../model/geometry'
import { layerElevation, visibleEdges, visibleNodes } from '../../../model/layers'
import { storeyPlaces } from '../../../model/storey'
import type { ArchDocument, ID, Selection } from '../../../model/types'
import { diagramAsDrawn } from '../drawn'
import { useUI } from '../../../store/uiStore'
import { withRim } from '../../inside/rimBox'
import { fadeDistances, withoutCut } from '../../layerDive'
import { handedToTheStage } from '../../readersStage'
import * as THREE from 'three'
import { boxCorners, fitBox, groundLevel, namesOfRows, visibleElevations } from '../bounds'
import { BAR_CORNER, BAR_ROOM, FIT_PADDING, FULL_TAN, MAX_FIT_SCALE, MAX_SCALE, MIN_SCALE } from '../constants'
import { cubeCorner } from '../cubeShown'
import { shapesFramedAlone, shapesInSight } from '../fitNow'
import { MOST_GIVEN } from '../freePart'
import { clamp, frameCorners, partFrame, scaleForDistance, targetAtScale, viewBasis, viewHolds, viewProjector } from '../math'
import type { Framing, Placement, StagePart, Viewport } from '../math'
import { nameTabsOnStage, stackOnStage } from '../sheets/nameTabs'
import { rowNameGrowth } from '../sheets/rowNames'
import { nameColumns, namePlate, NAMES_BACK_OFF, plateCorners, platesOf } from '../sheets/namePlate'
import { layerSheet, nameRim } from '../sheets/sheetBox'
import { roughTabWidth, tabLabel } from '../sheets/tabSlide'
import { shownSet } from './dive'
import { largestScale, scaleOnGround } from './keep'
import type { Closest } from './keep'

export type FitSubject = 'all' | 'selection' | readonly ID[]

export interface FramingOptions {
  /** The 3D view: the layer sheets are part of the picture, and it is seen from an angle. */
  spatial: boolean
  /** Framed for the perspective lens (things nearer the camera look bigger) rather than a parallel projection. */
  lens: boolean
  /** Space left around the content, as a fraction of its size. Left out: what suits the subject (`FIT_PADDING`). */
  padding?: number
  /**
   * The part of the stage that nothing of the interface floats over (`freePart`): the content is framed into it
   * and centred in it. Left out or null: the whole stage, framed as it always was. It counts only while the
   * interface is showing, and never in a picture being exported.
   */
  free?: StagePart | null
  /**
   * A part of the stage the caller names (`FitOptions.into`): the content is framed into it and centred in it
   * whatever the interface shows, also in a picture being exported. It comes before `free`, and no room is kept
   * in it for the bars: the part is the caller's whole, on the stage as in a picture.
   */
  into?: StagePart
  /**
   * The drawing itself, whatever the stage shows: "everything" is every shape of the layers in sight with the
   * connectors between them, also while some are shown alone, and never the layers' sheets. It is what a fit of
   * everything frames, with nothing shown alone, where a view frames the drawing itself (`fitPercentOfDrawing`
   * of ../Rig.ts asks so, of a view that may not say so yet).
   */
  itself?: boolean
  /**
   * Framed as the stage is framed for the person, also while a picture is being exported: the room for the bars
   * is kept where the stage keeps it. A capture of the automatic framing asks so: its
   * picture is, to the number, what the stage shows where no card stands on it.
   */
  asShown?: boolean
  /**
   * The closest this framing may come. A framing that the rig makes by itself in the AI factory interface says
   * so: it never closes in on a hand at work. Left out: as close as the fit allows.
   */
  closest?: Closest
  /**
   * Where a hand left the camera on a line begun on an empty stage, seen from this angle (`Rig.builtFrom`). The
   * framing of everything is that view for as long as it shows every shape, clear of what floats over the
   * stage (`viewHoldsNodes`): what is held is where the camera looked as well as how far and how high it stood.
   * A fit looks at the middle of what it frames, and through a lens a line that
   * stood nearer the eye than that middle is drawn smaller there. Left out, or where the view no longer shows
   * every shape: everything is fitted, no closer than `closest`.
   */
  back?: Placement
  /**
   * The legend at the foot of the stage, on its left, with its air (`legendWithAir` of ../freePart.ts). A fit of
   * everything with the names of the layers on the stage keeps them clear of it (`besideLegendFor`). Left out
   * or null: no legend stands there. It counts where the legend does: while the interface is showing, not
   * before a room, not in a picture being exported, and never in a part the caller names.
   */
  legend?: StagePart | null
}

/** A framing, and the strip on the left of the free part that it left to the legend for the names of the layers, in pixels (left out: none). */
export interface Framed extends Framing {
  strip?: number
}

/**
 * A view of everything keeps this much further back than the distance at which the first layer starts to fade:
 * a hair, so that the fitted view does not sit on the very edge of the fade.
 */
const SOLID_MARGIN = 1.01

/**
 * The most a view of the whole stack may be zoomed in while every layer is still solid, or Infinity when no
 * layer can fade from this angle.
 *
 * With diving on (docs/ARCHITECTURE.md §4.9) a layer fades by how much of the view its sheet fills, measured
 * without regard to the direction it is seen from. A stack framed along its long side can therefore fit the
 * stage and still have its top layer fading. "Everything" has to mean every layer, so such a view backs off.
 */
function solidScale(doc: ArchDocument, framing: Framing, polar: number, viewport: Viewport): number {
  const down = Math.cos(polar)
  // The dive's own rule: looking level or up, nothing fades.
  if (down <= 0.05) return Infinity
  const bands = fadeDistances(doc, { tanHalfFov: FULL_TAN, aspect: viewport.width / viewport.height })
  let distance = 0
  for (const [id, band] of bands) {
    // The line of sight meets this layer's plane that much beyond the point the camera looks at (or before it).
    const beyond = (framing.target.y - layerElevation(doc, id)) / down
    distance = Math.max(distance, band.start * SOLID_MARGIN - beyond)
  }
  return distance > 0 ? scaleForDistance(distance, viewport.height, FULL_TAN) : Infinity
}

/** How far a view of the whole stack backs off, at the most, to bring a layer's name out from under the view bars. */
const BARS_BACK_OFF = 0.6

/** The names of the layers that a drawing shows, as the columns they stand in (none while the stage has no names), and the sheet of each such layer with the height it lies at and how wide the name is. */
interface StackNames {
  columns: ReturnType<typeof nameColumns>
  shown: readonly { rect: Rect2; y: number; width: number }[]
}

/**
 * The names of a drawing's layers as a view of the stack lays them (`namePlates`). They stand in the same
 * columns from every side and at every scale, so a fit finds them once, however many views it tries.
 */
function stackNames(doc: ArchDocument): StackNames {
  // The names of sheets on one plane stand as a column at one corner, those of one storey by the sheets that lie beside each other (sheets/namePlate.ts, `nameColumns`).
  const storeys = storeyPlaces(doc.layers)
  const shown = doc.layers.flatMap((layer, at) => (layer.visible ? [{ rect: layerSheet(doc, layer.id), y: layerElevation(doc, layer.id), width: roughTabWidth(tabLabel(layer.name)), rim: nameRim(doc, layer.id), floor: storeys[at].storey }] : []))
  return { columns: nameTabsOnStage() ? nameColumns(shown, doc.settings.layerFontSize) : [], shown }
}

/**
 * The four corners of the plate of every layer's name for a view of the stack: each where it hangs for that view
 * (sheets/namePlate.ts), from whichever side it looks, as wide as its name and as large as the view draws it.
 * Under a column that leaves names out, those of the plate that counts them too (`platesOf`).
 */
function namePlates(names: StackNames, view: Placement, viewport: Viewport, tanHalf: number | null): THREE.Vector3[][] {
  const project = viewProjector(view, viewport, tanHalf)
  const axes = viewBasis(view.azimuth, view.polar)
  const point = new THREE.Vector3()
  const plates: THREE.Vector3[][] = []
  names.columns.forEach((column, index) => {
    if (column.leftOut) return
    const { y, width: wide } = names.shown[index]
    for (const { width, down } of platesOf(column, wide)) {
      // A place behind the lens is not in the picture, and so no name is drawn there.
      let inSight = true
      const plate = namePlate(
        axes,
        column.rect,
        width,
        ({ head }) => {
          const at = project(point.set(head.x, y, head.z))
          inSight = at !== null
          return at?.pixels ?? 1
        },
        column.widest,
        column.rim,
        column.size,
      )
      if (inSight) plates.push(plateCorners(plate, y, width, down).map((corner) => new THREE.Vector3(corner.x, corner.y, corner.z)))
    }
  })
  return plates
}

/** The box on the stage of the four corners of every name plate that a view of the stack draws, in pixels. */
function plateBoxes(names: StackNames, view: Placement, viewport: Viewport, tanHalf: number | null): { left: number; top: number; right: number; bottom: number }[] {
  const project = viewProjector(view, viewport, tanHalf)
  return namePlates(names, view, viewport, tanHalf).map((corners) => {
    const box = { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity }
    for (const corner of corners) {
      const at = project(corner)
      if (!at) continue
      box.left = Math.min(box.left, at.x)
      box.right = Math.max(box.right, at.x)
      box.top = Math.min(box.top, at.y)
      box.bottom = Math.max(box.bottom, at.y)
    }
    return box
  })
}

/**
 * Whether a view of the stack leaves a layer's name tab under the view bars in the bottom right-hand corner of
 * the stage (`BAR_CORNER`).
 */
function tabUnderBars(names: StackNames, view: Placement, viewport: Viewport, tanHalf: number | null): boolean {
  return plateBoxes(names, view, viewport, tanHalf).some(({ left, top, right, bottom }) => {
    const overBars = right > viewport.width - BAR_CORNER.width && bottom > viewport.height - BAR_CORNER.height
    return overBars && left < viewport.width && top < viewport.height
  })
}

/** Whether a view of the stack leaves a layer's name tab on the legend, or in the air around it. */
function tabOnLegend(names: StackNames, view: Placement, viewport: Viewport, tanHalf: number | null, legend: StagePart): boolean {
  return plateBoxes(names, view, viewport, tanHalf).some(({ left, top, right, bottom }) => left < legend.x + legend.width && right > legend.x && top < legend.y + legend.height && bottom > legend.y)
}

/** How finely the strip beside the legend is found: by this many halvings of the widest strip, to under a pixel. */
const STRIP_HALVINGS = 9

/**
 * The framing of the whole stack beside the legend, where the framing into the free part leaves the name of a
 * layer on it: into the free part less a strip on its left, the least strip that brings every name clear. The
 * strip to the legend's far side is tried first, then what a side of the stage gives up at the most
 * (`MOST_GIVEN`). A drawing that its height bounds moves to the right; one that its width bounds is drawn
 * smaller as well.
 *
 * Null where the framing into the free part stands: where the widest strip still leaves a name on the legend.
 * No drawing is drawn smaller for a name that stays covered.
 */
function besideLegendFor(frame: (part: StagePart) => Framing, covered: (framing: Framing) => boolean, free: StagePart, legend: StagePart): Framed | null {
  const less = (strip: number) => frame({ ...free, x: free.x + strip, width: free.width - strip })
  const most = free.width * MOST_GIVEN
  let short = 0
  let strip = Math.min(Math.max(legend.x + legend.width - free.x, 0), most)
  let clear = less(strip)
  if (covered(clear)) {
    if (strip === most) return null
    short = strip
    strip = most
    clear = less(strip)
    if (covered(clear)) return null
  }
  for (let i = 0; i < STRIP_HALVINGS; i++) {
    const between = (short + strip) / 2
    const framing = less(between)
    if (covered(framing)) short = between
    else {
      strip = between
      clear = framing
    }
  }
  return { ...clear, strip }
}

/**
 * The most a view of the whole stack may be zoomed in with no layer's name tab under the view bars, or Infinity
 * when none is there as it is framed.
 *
 * "Fit" keeps a strip along the bottom of the stage free for the bars (`BAR_ROOM`), but in the 3D view the
 * Camera bar stands above that strip at its right-hand end. Where the name of a low layer lands just there, the
 * view backs off until the name is clear.
 */
function barsClearScale(
  names: StackNames,
  framing: Framing,
  azimuth: number,
  polar: number,
  viewport: Viewport,
  lens: boolean,
  targetAt: (scale: number) => THREE.Vector3,
): number {
  const under = (scale: number) => tabUnderBars(names, { target: targetAt(scale), azimuth, polar, scale }, viewport, lens ? FULL_TAN : null)
  if (!under(framing.scale)) return Infinity
  // Backing off draws everything nearer the middle of the stage (or of its free part), away from that corner.
  let clear = framing.scale * BARS_BACK_OFF
  if (under(clear)) return clear
  let covered = framing.scale
  for (let i = 0; i < 16; i++) {
    const between = Math.sqrt(clear * covered)
    if (under(between)) covered = between
    else clear = between
  }
  return clear
}

/**
 * The most a view of the whole stack may be zoomed in with the name of every layer whole in the picture, or
 * Infinity when each is whole as the view is framed (`framing`: by its box and the bars).
 *
 * The box that "fit" frames stands still while a view turns (../bounds.ts), and a name hangs where its own view
 * sees it: left of its sheet as a drawing opens, by as much as the name is long. Where that is past an edge of
 * the picture, or in the strip kept for the bars (`reserve`), or under a card (`free`), the view backs off until
 * the name is whole, by a tenth of the scale that its box and the bars give it at the most (`NAMES_BACK_OFF`). A
 * name that needs more ends at the edge of the picture.
 */
function namesWholeScale(
  names: StackNames,
  framing: Framing,
  azimuth: number,
  polar: number,
  viewport: Viewport,
  lens: boolean,
  targetAt: (scale: number) => THREE.Vector3,
  reserve: number,
  free: StagePart | null,
): number {
  const tanHalf = lens ? FULL_TAN : null
  const cut = (scale: number) => {
    const view = { target: targetAt(scale), azimuth, polar, scale }
    return namePlates(names, view, viewport, tanHalf).some((corners) => !viewHolds(corners, view, viewport, tanHalf, reserve, free))
  }
  if (!cut(framing.scale)) return Infinity
  // Backing off draws everything nearer the middle of the picture, and a name with it: away from every edge.
  let whole = framing.scale * NAMES_BACK_OFF
  // As far as the view goes for a name: so the fit never steps as a view turns past where a name stops being whole.
  if (cut(whole)) return whole
  let cutAt = framing.scale
  for (let i = 0; i < 16; i++) {
    const between = Math.sqrt(whole * cutAt)
    if (cut(between)) cutAt = between
    else whole = between
  }
  return whole
}

/**
 * The target and scale that show the given part of the document from the given angle, or null when the stage has
 * no size yet. A selection of connectors frames the shapes they join; an empty selection frames everything.
 *
 * Everything is framed tightly: the shapes and their connectors in the 2D view, the stack of sheets in the 3D
 * view, with only enough room around them to stay clear of the stage's edges and of the bars that float over it.
 * "Everything" and "the selection" stop at `MAX_FIT_SCALE`, so a couple of boxes are not blown up to fill the
 * stage. Shapes that are named are framed exactly as asked, however close that is: that is how a shape is closed
 * in on before it explodes into its own diagram.
 *
 * Where a card of the interface stands over a part of the stage (`opts.free`), all of this goes into the part
 * that is left: the scale from its size, the middle of the picture in its middle, at whatever scale it ends up.
 *
 * Where the legend stands at the foot (`opts.legend`) and a fit of the stack would leave the name of a layer
 * on it, all of this goes into the free part less a strip on its left (`besideLegendFor`).
 */
export function frameContent(what: FitSubject, azimuth: number, polar: number, viewport: Viewport, opts: FramingOptions): Framed | null {
  if (viewport.width < 8 || viewport.height < 8) return null
  // What a cut takes off the stage is not framed (scene/layerDive.ts); with nothing cut this is the document itself.
  const doc = withoutCut(diagramAsDrawn())
  // Where a hand left the camera comes before any fit: a fit would look at the middle of what it frames.
  if (opts.back && viewHoldsNodes(shapesOnStage(doc), opts.back, viewport, opts.lens, opts.free)) return { target: opts.back.target.clone(), scale: opts.back.scale }
  const ui = useUI.getState()
  const named = what !== 'all' && what !== 'selection'
  const ids = what === 'all' ? undefined : (what === 'selection' ? selectionShapes(doc, ui.selection) : what).filter((id) => doc.nodes[id])
  const everything = !ids || ids.length === 0
  // "Show only" (§4.17): what is out of sight does not count toward "everything"; nor do the sheets where a view
  // frames the drawing itself (../fitNow.ts).
  const shown = !everything ? null : opts.itself ? shapesInSight(doc) : (shownSet(ui.shownNodeIds) ?? shapesFramedAlone(doc))
  const sheets = everything && opts.spatial && stackOnStage(doc) && visibleElevations(doc).length > 0 && shown === null
  const padding = opts.padding ?? (!everything ? FIT_PADDING.selection : sheets ? FIT_PADDING.sheets : FIT_PADDING.content)
  // The bars only float over the stage while the interface is showing, and never in a picture being exported
  // (unless the picture is to be the stage's own: `asShown`); a part the caller names has none in it.
  const reserve = !opts.into && ui.showUI && (!ui.exporting || opts.asShown) ? BAR_ROOM : 0
  const names = sheets ? stackNames(doc) : null
  const framedInto = (part: StagePart | null | undefined) => framedPart(doc, { ids, everything, shown, names, named, padding, reserve }, azimuth, polar, viewport, opts, part)
  const { forAPhone, close } = handedToTheStage()
  if (names && (forAPhone || close) && !opts.into) return (forAPhone ? framedClose : framedClearOfCube)(doc, names, azimuth, polar, viewport, opts.lens, padding, opts.free ?? null)
  const framing = framedInto(opts.free)
  // The legend stands where the bars do, and not before a room; a part the caller names is the caller's whole.
  const legend = !opts.into && reserve > 0 && !ui.presenting && !ui.exporting ? opts.legend : null
  if (!names || !legend) return framing
  const tanHalf = opts.lens ? FULL_TAN : null
  const covered = (framed: Framing) => tabOnLegend(names, { target: framed.target, azimuth, polar, scale: framed.scale }, viewport, tanHalf, legend)
  if (!covered(framing)) return framing
  return besideLegendFor(framedInto, covered, opts.free ?? { x: 0, y: 0, width: viewport.width, height: viewport.height }, legend) ?? framing
}

/** What `frameContent` has found of its subject before it frames it into a part of the stage. */
interface Subject {
  /** The shapes that are framed; left out or none: everything. */
  ids: ID[] | undefined
  everything: boolean
  /** The shapes that count toward everything where some are shown alone, else null. */
  shown: ReadonlySet<ID> | null
  /** The names of the layers, where the stack of sheets is framed with them; else null. */
  names: StackNames | null
  /** Shapes that are named are framed as close as asked. */
  named: boolean
  padding: number
  /** The room kept at the top and at the foot for the bars, in pixels. */
  reserve: number
}

/** How often a close framing is made again with the names of the layers where the one before leaves them: a name is as large on the screen at every scale, so its reach in the drawing changes with the scale. */
const CLOSE_ROUNDS = 4
/** The least that a close framing keeps of its size for the names of the layers: a longer name ends at the edge of the frame, as in the common fit (`NAMES_BACK_OFF`), and a small screen has less room beside a sheet. */
const CLOSE_LEAST = 0.75
/** The same in a frame that is wider than tall: seen from the corner a name hangs beside its sheet and not under it. */
const CLOSE_LEAST_WIDE = 0.5

/**
 * The framing of the whole stack as close as what is drawn allows, for a small screen (`forAPhone` of
 * ../../readersStage.ts): around the corners of each sheet at its own height, each shape and each connector, where
 * the common fit frames the one box around them all, whose upper corners are empty over a small top sheet and
 * nearest to the lens. The names of the layers are part of it and stand whole, down to `CLOSE_LEAST` of its size.
 */
function framedClose(doc: ArchDocument, names: StackNames, azimuth: number, polar: number, viewport: Viewport, lens: boolean, padding: number, free: StagePart | null): Framing {
  const tanHalf = lens ? FULL_TAN : null
  const drawn = names.shown.flatMap(({ rect, y }) => boxCorners({ min: { x: rect.minX, y, z: rect.minZ }, max: { x: rect.maxX, y, z: rect.maxZ } }))
  for (const box of shapeBoxes(doc, visibleNodes(doc))) drawn.push(...boxCorners(box))
  const routes = getRoutes(doc)
  for (const { id } of visibleEdges(doc)) for (const { x, y, z } of routes.get(id)?.points ?? []) drawn.push(new THREE.Vector3(x, y, z))
  const bare = frameCorners(drawn, azimuth, polar, viewport, padding, tanHalf, 0, free)
  // A few shapes are not blown up to fill the frame, and leave that much more room for a name.
  const smallest = Math.min(bare.scale, MAX_FIT_SCALE) * (viewport.width > viewport.height ? CLOSE_LEAST_WIDE : CLOSE_LEAST)
  let framing = bare
  for (let round = 0; round < CLOSE_ROUNDS; round++) {
    const plates = namePlates(names, { ...framing, azimuth, polar }, viewport, tanHalf).flat()
    framing = frameCorners([...drawn, ...plates], azimuth, polar, viewport, padding, tanHalf, 0, free)
    if (framing.scale > smallest) continue
    const into = partFrame(viewport, free, 0)
    framing = { target: into ? targetAtScale(bare, smallest, azimuth, polar, into.dx, into.dy) : bare.target, scale: smallest }
    break
  }
  return { ...framing, scale: Math.min(framing.scale, MAX_FIT_SCALE) }
}

/** The air that a close framing keeps between the cube and what it frames, in pixels: a reader's hint has its button there (src/embed/viewer/turnHint.tsx). */
const BESIDE_THE_CUBE = 44

/**
 * The close framing (`framedClose`) with no shape and no name of a layer in the corner where the view cube of a
 * reader stands: where there is one, the drawing goes into the free part beside the cube or over it, whichever
 * shows it larger. A sheet may reach under the cube: nothing is hidden there.
 */
function framedClearOfCube(doc: ArchDocument, names: StackNames, azimuth: number, polar: number, viewport: Viewport, lens: boolean, padding: number, free: StagePart | null): Framing {
  const framed = (part: StagePart | null) => framedClose(doc, names, azimuth, polar, viewport, lens, padding, part)
  const framing = framed(free)
  const cube = cubeCorner(viewport)
  if (!cube) return framing
  const corner = { ...cube, x: cube.x - BESIDE_THE_CUBE }
  const view = { ...framing, azimuth, polar }
  const tanHalf = lens ? FULL_TAN : null
  const project = viewProjector(view, viewport, tanHalf)
  const things = [...shapeBoxes(doc, visibleNodes(doc)).map(boxCorners), ...namePlates(names, view, viewport, tanHalf)]
  const meets = things.some((corners) => {
    const at = corners.map((point) => project(point)).filter((point) => point !== null)
    return Math.max(...at.map(({ x }) => x)) > corner.x && Math.max(...at.map(({ y }) => y)) > corner.y
  })
  if (!meets) return framing
  const part = free ?? { x: 0, y: 0, width: viewport.width, height: viewport.height }
  const beside = framed({ ...part, width: corner.x - part.x })
  const over = framed({ ...part, height: corner.y - part.y })
  return over.scale > beside.scale ? over : beside
}

/** The framing of a subject into a part of the stage that nothing floats over (`free`; null or left out: the whole stage), or into the part the caller names. */
function framedPart(doc: ArchDocument, subject: Subject, azimuth: number, polar: number, viewport: Viewport, opts: FramingOptions, part: StagePart | null | undefined): Framing {
  const { ids, everything, shown, names, named, padding, reserve } = subject
  const ui = useUI.getState()
  // The reach of the sheets' names is toward the reader: past the north edges when the view looks from the north.
  const cornersWith = (namesGrown: number) => boxCorners(withRim(fitBox(doc, ids, opts.spatial, shown, Math.cos(azimuth) < 0, namesGrown), everything && !shown, opts.into ?? part ?? viewport))
  // What floats over the stage is there with the interface, as the bars are, or before a room, where a slide's
  // title stands (`standsBeforeARoom` of ../freeNow.ts); a part that is named counts always.
  const free = opts.into ?? (reserve > 0 || ui.presenting ? (part ?? null) : null)
  const framedWith = (namesGrown: number) => frameCorners(cornersWith(namesGrown), azimuth, polar, viewport, padding, opts.lens ? FULL_TAN : null, reserve, free)
  const framing = framedWith(1)
  // The names beside the rows of a flat view keep a size to read, so the room that they need is that of the scale they are framed at.
  const rows = everything && !shown && !opts.spatial ? namesOfRows(doc) : null
  for (let round = 0; rows && round < CLOSE_ROUNDS; round++) Object.assign(framing, framedWith(rowNameGrowth(rows.names, framing.scale)))
  // A framing into a part of the stage is about that part's middle, and its target moves with its scale.
  const into = partFrame(viewport, free, reserve)
  const fitted: Framing = { target: framing.target, scale: framing.scale }
  const targetAt = (scale: number) => (into ? targetAtScale(fitted, scale, azimuth, polar, into.dx, into.dy) : fitted.target)
  // The sheets' name tabs stay out from under the view bars as well, which stand taller than that strip in the 3D view.
  if (names && reserve > 0) framing.scale = Math.min(framing.scale, barsClearScale(names, framing, azimuth, polar, viewport, opts.lens, targetAt))
  // And each name is whole in the picture, where it hangs for this view, as far as a tenth of that scale brings it.
  if (names) framing.scale = Math.min(framing.scale, namesWholeScale(names, framing, azimuth, polar, viewport, opts.lens, targetAt, reserve, free))
  // The whole stack is framed from outside the fade (what "show only" leaves on the stage is framed like a selection).
  if (everything && !shown && opts.lens && ui.dive) {
    const solid = solidScale(doc, framing, polar, viewport)
    framing.scale = Math.min(framing.scale, solid)
    // Backing off moved the target of a framing into a part of the stage, and the fade is measured from where the camera is.
    if (into && solid < fitted.scale) framing.scale = Math.min(framing.scale, solidScale(doc, { target: targetAt(framing.scale), scale: framing.scale }, polar, viewport))
  }
  framing.scale = clamp(framing.scale, MIN_SCALE, named && !everything ? MAX_SCALE : MAX_FIT_SCALE)
  if (opts.closest) framing.scale = noCloserThan(opts.closest, framing.scale, opts.lens, (scale) => ({ target: targetAt(scale), azimuth, polar, scale }), viewport, groundLevel(doc))
  if (into && framing.scale !== fitted.scale) framing.target = targetAt(framing.scale)
  return framing
}

/**
 * The scale of a framing that comes no closer than `closest`: the fitted scale, or less. Without a lens the
 * scale is how large the ground is drawn. Through a lens that is measured of the view the framing gives at
 * each scale (`viewAt`: a framing into a part of the stage moves its target with its scale).
 */
function noCloserThan(closest: Closest, fitted: number, lens: boolean, viewAt: (scale: number) => Placement, viewport: Viewport, ground: number): number {
  const most = Math.min(fitted, closest.scale)
  if (!lens) return Math.min(most, closest.onGround)
  return largestScale(MIN_SCALE, most, (scale) => scaleOnGround(viewAt(scale), viewport.height, FULL_TAN, ground) <= closest.onGround)
}

/**
 * How large a fit of everything draws the ground on the whole stage, with no card of the interface on it
 * (`scaleOnGround`): the size the drawing has on this stage, whatever part of it is free right now. A fit of
 * everything that was asked for is remembered by it (`Rig.asked`), so that a framing the rig makes by itself
 * may come back as close: asked for beside a view's card (key 1 in Simulate, a stage that changed size there,
 * an example opened there), the drawing still gets Build's framing when the card goes. 0 while the stage has
 * no size: nothing was asked of it.
 */
export function sizeOnWholeStage(azimuth: number, polar: number, viewport: Viewport, opts: Pick<FramingOptions, 'spatial' | 'lens'>): number {
  const framing = frameContent('all', azimuth, polar, viewport, { spatial: opts.spatial, lens: opts.lens, free: null })
  if (!framing) return 0
  return scaleOnGround({ target: framing.target, azimuth, polar, scale: framing.scale }, viewport.height, opts.lens ? FULL_TAN : null, groundLevel(withoutCut(diagramAsDrawn())))
}

/** The shapes a selection is about: the selected ones and the ones its connectors join. */
function selectionShapes(doc: ArchDocument, selection: Selection): ID[] {
  const ends = selection.edgeIds.flatMap((id) => {
    const edge = doc.edges[id]
    return edge ? [edge.source.nodeId, edge.target.nodeId] : []
  })
  return [...new Set([...selection.nodeIds, ...ends])]
}

/** The shapes that are on the stage: on a layer that is shown, and not left out by "show only". */
export function shapesOnStage(doc: ArchDocument): ID[] {
  const shown = shownSet(useUI.getState().shownNodeIds)
  return visibleNodes(doc)
    .filter((node) => !shown || shown.has(node.id))
    .map((node) => node.id)
}

/**
 * Whether a change of the document changed the stack itself: layers were added, removed or reordered, the stack
 * was spread, or the sheets were switched on or off. The automatic framing is made again for these. Pure.
 */
export function stackChanged(doc: ArchDocument, prev: ArchDocument): boolean {
  if (doc.settings.layerSpacing !== prev.settings.layerSpacing || doc.settings.showLayerPlanes !== prev.settings.showLayerPlanes) return true
  if (doc.layers !== prev.layers) {
    if (doc.layers.length !== prev.layers.length) return true
    if (doc.layers.some((layer, i) => layer.id !== prev.layers[i].id)) return true
  }
  return false
}

/** The shapes a change of the document brought: the ones that are in `doc` and were not in `prev`. Pure. */
export function arrivedNodes(doc: ArchDocument, prev: ArchDocument): ID[] {
  const out: ID[] = []
  if (doc.nodes !== prev.nodes) {
    for (const id in doc.nodes) if (!(id in prev.nodes)) out.push(id)
  }
  return out
}

/**
 * Whether a change of the document is one the automatic framing follows (docs/ARCHITECTURE.md §4.15): shapes
 * arrived, layers were added, removed or reordered, or the stack was spread. Not shapes that moved or went: a
 * drag must not be fought, and what is left is still in frame. Pure.
 */
export function framingFollows(doc: ArchDocument, prev: ArchDocument): boolean {
  return stackChanged(doc, prev) || arrivedNodes(doc, prev).length > 0
}

/**
 * Whether the given shapes are already in the picture a view draws: each of them wholly inside the stage, clear
 * of the bars that float along its bottom edge. Shapes that are not on the stage at all (a hidden layer, or left
 * out by "show only") do not count either way.
 *
 * This is what keeps the automatic framing from following a shape that lands in frame: one the user has just
 * dropped stays under the pointer, as in Miro. Following is for what lands outside (docs/ARCHITECTURE.md §4.15).
 *
 * It is the shape itself that counts, not the name under it. "Fit" frames the names as well (`fitBox`), but a
 * picture dropped low on the stage, with only its name over the strip the bars take, must not slide away from
 * the pointer that dropped it; the next fit brings its name clear.
 *
 * `free`: the part of the stage that nothing of the interface floats over (`freePart`). A shape that lands
 * under the open view's card is on the stage and cannot be seen: it is not in the picture.
 */
export function viewHoldsNodes(ids: readonly ID[], view: Placement, viewport: Viewport, lens: boolean, free: StagePart | null = null): boolean {
  if (viewport.width < 8 || viewport.height < 8) return true
  const doc = diagramAsDrawn()
  const ui = useUI.getState()
  const onStage = new Set(shapesOnStage(doc))
  const reserve = ui.showUI && !ui.exporting ? BAR_ROOM : 0
  // Each shape by its own box: the box around several has corners where none of them is. The boxes are asked
  // together, so that the layers' heights are asked once for them all.
  const boxes = shapeBoxes(doc, ids.filter((id) => onStage.has(id)).map((id) => doc.nodes[id]))
  return boxes.every((box) => viewHolds(boxCorners(box), view, viewport, lens ? FULL_TAN : null, reserve, reserve > 0 ? free : null))
}
