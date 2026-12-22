import { shapeBoxes } from '../../../model/geometry'
import { layerElevation, visibleNodes } from '../../../model/layers'
import { storeyPlaces } from '../../../model/storey'
import type { ArchDocument, ID, Selection } from '../../../model/types'
import { diagramAsDrawn } from '../drawn'
import { useUI } from '../../../store/uiStore'
import { withRim } from '../../inside/rimBox'
import { fadeDistances, withoutCut } from '../../layerDive'
import * as THREE from 'three'
import { boxCorners, fitBox, groundLevel, visibleElevations } from '../bounds'
import { BAR_CORNER, BAR_ROOM, FIT_PADDING, FULL_TAN, MAX_FIT_SCALE, MAX_SCALE, MIN_SCALE } from '../constants'
import { shapesFramedAlone, shapesInSight } from '../fitNow'
import { clamp, frameCorners, partFrame, scaleForDistance, targetAtScale, viewBasis, viewHolds, viewProjector } from '../math'
import type { Framing, Placement, StagePart, Viewport } from '../math'
import { nameTabsOnStage } from '../sheets/nameTabs'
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

/**
 * The four corners of the plate of every layer's name for a view of the stack: each where it hangs for that view
 * (sheets/namePlate.ts), from whichever side it looks, as wide as its name and as large as the view draws it.
 * Under a column that leaves names out, those of the plate that counts them too (`platesOf`).
 */
function namePlates(doc: ArchDocument, view: Placement, viewport: Viewport, tanHalf: number | null): THREE.Vector3[][] {
  const project = viewProjector(view, viewport, tanHalf)
  const axes = viewBasis(view.azimuth, view.polar)
  const point = new THREE.Vector3()
  const plates: THREE.Vector3[][] = []
  // The names of sheets on one plane stand as a column at one corner, those of one storey by the sheets that touch (sheets/namePlate.ts, `nameColumns`).
  const storeys = storeyPlaces(doc.layers)
  const shown = doc.layers.flatMap((layer, at) => (layer.visible ? [{ rect: layerSheet(doc, layer.id), y: layerElevation(doc, layer.id), width: roughTabWidth(tabLabel(layer.name)), rim: nameRim(doc, layer.id), floor: storeys[at].storey }] : []))
  nameColumns(shown).forEach((column, index) => {
    if (column.leftOut) return
    const { y } = shown[index]
    for (const { width, down } of platesOf(column, shown[index].width)) {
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
      )
      if (inSight) plates.push(plateCorners(plate, y, width, down).map((corner) => new THREE.Vector3(corner.x, corner.y, corner.z)))
    }
  })
  return plates
}

/**
 * Whether a view of the stack leaves a layer's name tab under the view bars in the bottom right-hand corner of
 * the stage (`BAR_CORNER`).
 */
function tabUnderBars(doc: ArchDocument, view: Placement, viewport: Viewport, tanHalf: number | null): boolean {
  const project = viewProjector(view, viewport, tanHalf)
  for (const corners of namePlates(doc, view, viewport, tanHalf)) {
    let left = Infinity
    let top = Infinity
    let right = -Infinity
    let bottom = -Infinity
    for (const corner of corners) {
      const at = project(corner)
      if (!at) continue
      left = Math.min(left, at.x)
      right = Math.max(right, at.x)
      top = Math.min(top, at.y)
      bottom = Math.max(bottom, at.y)
    }
    const overBars = right > viewport.width - BAR_CORNER.width && bottom > viewport.height - BAR_CORNER.height
    if (overBars && left < viewport.width && top < viewport.height) return true
  }
  return false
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
  doc: ArchDocument,
  framing: Framing,
  azimuth: number,
  polar: number,
  viewport: Viewport,
  lens: boolean,
  targetAt: (scale: number) => THREE.Vector3,
): number {
  const under = (scale: number) => tabUnderBars(doc, { target: targetAt(scale), azimuth, polar, scale }, viewport, lens ? FULL_TAN : null)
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
  doc: ArchDocument,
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
    return namePlates(doc, view, viewport, tanHalf).some((corners) => !viewHolds(corners, view, viewport, tanHalf, reserve, free))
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
 */
export function frameContent(what: FitSubject, azimuth: number, polar: number, viewport: Viewport, opts: FramingOptions): Framing | null {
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
  const sheets = everything && opts.spatial && nameTabsOnStage(doc) && visibleElevations(doc).length > 0 && shown === null
  const padding = opts.padding ?? (!everything ? FIT_PADDING.selection : sheets ? FIT_PADDING.sheets : FIT_PADDING.content)
  // The bars only float over the stage while the interface is showing, and never in a picture being exported
  // (unless the picture is to be the stage's own: `asShown`); a part the caller names has none in it.
  const reserve = !opts.into && ui.showUI && (!ui.exporting || opts.asShown) ? BAR_ROOM : 0
  // The reach of the sheets' names is toward the reader: past the north edges when the view looks from the north.
  const corners = boxCorners(withRim(fitBox(doc, ids, opts.spatial, shown, Math.cos(azimuth) < 0), everything && !shown, opts.into ?? opts.free ?? viewport))
  // What floats over the stage is there with the interface, as the bars are, or before a room, where a slide's
  // title stands (`standsBeforeARoom` of ../freeNow.ts); a part that is named counts always.
  const free = opts.into ?? (reserve > 0 || ui.presenting ? (opts.free ?? null) : null)
  const framing = frameCorners(corners, azimuth, polar, viewport, padding, opts.lens ? FULL_TAN : null, reserve, free)
  // A framing into a part of the stage is about that part's middle, and its target moves with its scale.
  const into = partFrame(viewport, free, reserve)
  const fitted: Framing = { target: framing.target, scale: framing.scale }
  const targetAt = (scale: number) => (into ? targetAtScale(fitted, scale, azimuth, polar, into.dx, into.dy) : fitted.target)
  // The sheets' name tabs stay out from under the view bars as well, which stand taller than that strip in the 3D view.
  if (sheets && reserve > 0) framing.scale = Math.min(framing.scale, barsClearScale(doc, framing, azimuth, polar, viewport, opts.lens, targetAt))
  // And each name is whole in the picture, where it hangs for this view, as far as a tenth of that scale brings it.
  if (sheets) framing.scale = Math.min(framing.scale, namesWholeScale(doc, framing, azimuth, polar, viewport, opts.lens, targetAt, reserve, free))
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
