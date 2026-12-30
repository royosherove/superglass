import type { LoopTrip } from '../../geometry/homeLoopArch'
import { layoutHomeLoops } from '../../geometry/homeLoopLayout'
import { homeLoopLabel, HOME_LOOP_TRIPS } from '../../model/homeLoop'
import type { HomeLoopTrip } from '../../model/homeLoop'
import type { ArchDocument, Color, HomeLoop, ID, Vec3 } from '../../model/types'
import { apartOnStage } from '../../store/apartOnStage'
import { shapesShownIn } from '../../store/selectors'
import { EDGE_LABEL, estimateLabel } from '../edges/look'
import { archedTrip } from './arched'
import { homeLoopLabelPlace, homeLoopTextsSaid } from './labelPlace'
import type { LabelPlate, LoopForLabel } from './labelPlace'
import { drawLoop, loopsToDraw } from './sheaves'
import type { LoopToDraw } from './sheaves'

/** A text that the stage draws on a trip of a loop, before it has a place: with its loop as it is drawn (`asDrawn`), which the place of a text asks, and the colour of its loop. */
export interface HomeLoopTextOnStage {
  id: ID
  trip: HomeLoopTrip
  text: string
  color: Color
  asDrawn: LoopForLabel
}

/**
 * A loop that the stage draws, as the place of a text asks it: with its arrowheads, with its trip that stands
 * where the view stands one up, and with the word that its texts face the camera there.
 */
export function loopForLabel(loop: LoopToDraw): LoopForLabel {
  const { height, arch, heads } = drawLoop(loop)
  return { laid: loop.laid, home: loop.home, end: loop.end, height, heads, ...(arch && { arch }), ...(loop.arch && { facing: true as const }) }
}

/**
 * The texts of the loops that are drawn (`drawn`, of the loops `loops` of one diagram), each with its trip and its
 * loop (`homeLoopTextsSaid`). The stage asks the place of each (`homeLoopLabelPlace`) for the plate that it draws.
 */
export function homeLoopTextsOnStage(loops: readonly HomeLoop[], drawn: readonly LoopToDraw[]): HomeLoopTextOnStage[] {
  const said = new Map(loops.filter((loop) => HOME_LOOP_TRIPS.some((trip) => homeLoopLabel(loop, trip) !== undefined)).map((loop) => [loop.id, loop]))
  return drawn.flatMap((one) => {
    const loop = said.get(one.id)
    if (!loop) return []
    const asDrawn = loopForLabel(one)
    return homeLoopTextsSaid(loop, asDrawn).map((text) => ({ id: loop.id, ...text, color: one.color, asDrawn }))
  })
}

/** The size of a text block, in world units. */
interface TextBlock {
  width: number
  height: number
}

/** The sizes of the texts of loops as the text renderer measured them, by the size of the text and then by the text: so the field that types a text asks the plate that the stage draws. */
const measured = new Map<number, Map<string, TextBlock>>()

/** No more measured sizes than this are kept: past it they are let go and measured again as they are drawn. */
const MOST_MEASURED = 5000
let kept = 0

/** Keeps the size that the text renderer measured for a text of a loop, and hands back the size that is kept: the one before, where it is the same within a twentieth of a unit. */
export function keepLoopTextBlock(text: string, fontSize: number, width: number, height: number): TextBlock {
  const known = measured.get(fontSize)?.get(text)
  if (known && Math.abs(known.width - width) < 0.05 && Math.abs(known.height - height) < 0.05) return known
  if (!known && kept >= MOST_MEASURED) {
    measured.clear()
    kept = 0
  }
  if (!known) kept++
  const block = { width, height }
  const ofSize = measured.get(fontSize) ?? new Map<string, TextBlock>()
  measured.set(fontSize, ofSize.set(text, block))
  return block
}

/** The size of the block of a text of a loop at a size of text: as the text renderer measured it, or estimated before it has. */
export function homeLoopTextBlock(text: string, fontSize: number): TextBlock {
  return measured.get(fontSize)?.get(text) ?? estimateLabel(text, fontSize)
}

/** The plate of a text block: the block with the room of the plate of a text on a line round it. */
export function plateOfBlock({ width, height }: TextBlock): LabelPlate {
  return { halfWidth: width / 2 + EDGE_LABEL.padX, halfHeight: height / 2 + EDGE_LABEL.padY }
}

/** The loops that the field last asked about, as they are drawn: kept while the drawing, what is shown of it and the view stand, so that a frame of typing lays nothing out anew. */
let asked: { doc: ArchDocument; shown: readonly ID[] | null; arched: boolean; stands: LoopTrip; drawn: LoopToDraw[] } | null = null

/**
 * Where a text of this plate stands on a trip of a loop of this diagram on the stage, among the shapes that are
 * shown (`shown`: those that "Show only" left, or null for all) and in the view that is told (`arched`: the 3D
 * view); null where the loop is not drawn. The field that types the text asks, with the plate of what is typed.
 */
export function homeLoopLabelSpot(diagram: ArchDocument, shown: readonly ID[] | null, arched: boolean, id: ID, trip: HomeLoopTrip, plate: LabelPlate): Vec3 | null {
  const doc = apartOnStage(diagram)
  const stands = archedTrip()
  if (!asked || asked.doc !== doc || asked.shown !== shown || asked.arched !== arched || asked.stands !== stands) {
    // A place asks no depth slot: the loops are asked as one slot draws them.
    asked = { doc, shown, arched, stands, drawn: loopsToDraw(doc, layoutHomeLoops(doc, { shown: shapesShownIn(doc, shown) }), 1, arched) }
  }
  const loop = asked.drawn.find((one) => one.id === id)
  return loop ? homeLoopLabelPlace(loopForLabel(loop), trip, plate) : null
}
