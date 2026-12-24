import { NOTHING_WORN } from '../factory/story/looksAt'
import { createNode } from '../model/defaults'
import { isNodeEditable } from '../model/layers'
import { movableIds, zonePassengers } from '../model/lineUp'
import { FIXTURE_PHASES, phasesFixture } from '../model/phasesFixture'
import type { ArchDocument, ID, NodeItem } from '../model/types'
import { isNodeShown } from '../store/selectors'
import { wearOnStage } from '../store/shapeOnStage'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'

/*
 * A zone that a later phase draws elsewhere and wider, for the rows of the acts that take a zone with what
 * stands in it and write no place: a copy, a cut, a duplicate and a move to another layer. The drawing: "Today",
 * "Pilot" and "Scale" of the fixture of phases, and far south of its line a
 * quay (a zone) that stands further east and is wider from "Pilot" on. Each shape is named by its id.
 *
 *   keg     in the quay in every phase
 *   bale    in the quay today, moved out of it from "Pilot" on
 *   cask    beside the quay today, moved into it from "Pilot" on
 *   tub     in the quay today; from "Pilot" on the quay stands clear of it
 *   bolted  locked, in the quay in every phase
 *   spent   in the quay, gone by "Pilot"
 *   fresh   comes in with "Pilot", in the quay as "Pilot" draws it
 *   spare   comes in with "Scale", in the quay in every phase
 */

const { pilot: PILOT, scale: SCALE } = FIXTURE_PHASES

export const QUAY = 'n_quay'
export const [KEG, BALE, CASK, TUB, BOLTED, SPENT, FRESH, SPARE] = ['n_keg', 'n_bale', 'n_cask', 'n_tub', 'n_bolted', 'n_spent', 'n_fresh', 'n_spare']
export const LINE = 'l_line'

/** The quay and every shape of the table above. */
export const AT_THE_QUAY: readonly ID[] = [QUAY, KEG, BALE, CASK, TUB, BOLTED, SPENT, FRESH, SPARE]

/**
 * What goes with the quay when it is selected alone and a later phase is shown: a copy takes what that phase
 * draws in it and the stage shows, a cut the same without the locked shape, and a move to another layer what
 * the phase draws in it, what comes in after it and what the phase has gone, without the locked shape.
 */
export const QUAY_TAKES: Record<string, { copied: ID[]; cut: ID[]; sent: ID[] }> = {
  [PILOT]: { copied: [QUAY, KEG, CASK, BOLTED, FRESH], cut: [QUAY, KEG, CASK, FRESH], sent: [QUAY, KEG, CASK, SPENT, FRESH, SPARE] },
  [SCALE]: { copied: [QUAY, KEG, CASK, BOLTED, FRESH, SPARE], cut: [QUAY, KEG, CASK, FRESH, SPARE], sent: [QUAY, KEG, CASK, SPENT, FRESH, SPARE] },
}

export function quayFixture(): ArchDocument {
  const doc = phasesFixture()
  const box = (id: ID, x: number, z: number, marks: Partial<NodeItem> = {}): void => {
    doc.nodes[id] = { ...createNode({ id, kind: 'box', label: id, layerId: LINE, x, z }), ...marks }
  }
  doc.nodes[QUAY] = {
    ...createNode({ id: QUAY, kind: 'zone', label: QUAY, layerId: LINE, x: 0, z: 2000 }),
    size: { width: 600, depth: 400, height: 4 },
    later: [{ from: PILOT, position: { x: 400, z: 2000 }, size: { width: 1000 } }],
  }
  box(KEG, 100, 2000)
  box(BALE, -200, 1900, { later: [{ from: PILOT, position: { x: -600, z: 1900 } }] })
  box(CASK, 1500, 2100, { later: [{ from: PILOT, position: { x: 700, z: 2100 } }] })
  box(TUB, -250, 2100)
  box(BOLTED, 200, 1900, { locked: true })
  box(SPENT, 0, 2120, { until: PILOT })
  box(FRESH, 600, 1900, { phase: PILOT })
  box(SPARE, 250, 2120, { phase: SCALE })
  return doc
}

/** The quay with no word of a later phase: no phase, and no shape that comes in, goes or stands elsewhere later. */
export function quayOfNoPhase(): ArchDocument {
  const doc = quayWithoutLater()
  delete doc.phases
  for (const shape of Object.values(doc.nodes)) {
    delete shape.phase
    delete shape.until
  }
  for (const line of Object.values(doc.edges)) {
    delete line.phase
    delete line.until
  }
  return doc
}

/** The quay in three phases in which no shape says a place or a size of a later phase. */
export function quayWithoutLater(): ArchDocument {
  const doc = quayFixture()
  for (const id of AT_THE_QUAY) delete doc.nodes[id].later
  return doc
}

/** A drawing in which the answer of who goes with a zone could move by a slip: what is laid on the quay, what is selected, and what the stage is told. */
export interface HonestDrawing {
  name: string
  lay?: (doc: ArchDocument) => void
  selected: ID[]
  stage?: () => void
}

export const HONEST_DRAWINGS: HonestDrawing[] = [
  { name: 'the quay alone', selected: [QUAY] },
  {
    name: 'a zone in a zone three deep',
    lay: (doc) => {
      const zone = (id: ID, width: number, depth: number): void => {
        doc.nodes[id] = { ...createNode({ id, kind: 'zone', label: id, layerId: LINE, x: 100, z: 2000 }), size: { width, depth, height: 4 } }
      }
      zone('n_pen', 300, 200)
      zone('n_crib', 150, 100)
      doc.nodes[KEG].size = { ...doc.nodes[KEG].size, width: 60, depth: 40 }
    },
    selected: [QUAY],
  },
  { name: 'a turned zone', lay: (doc) => void (doc.nodes[QUAY].rotation = 30), selected: [QUAY] },
  {
    name: 'a shape that show only has taken off the stage',
    selected: [QUAY],
    stage: () => {
      const shown = useUI.getState().shownNodeIds ?? Object.keys(useDoc.getState().doc.nodes)
      useUI.setState({ shownNodeIds: shown.filter((id) => id !== KEG) })
    },
  },
  { name: 'a selection that names a rider itself', selected: [KEG, QUAY, BOLTED] },
  { name: 'a story that is told', selected: [QUAY], stage: () => wearOnStage(new Map([[KEG, { size: { width: 5000, depth: 5000 } }]])) },
]

/** Ends what a drawing of `HONEST_DRAWINGS` told the stage. */
export function stageAtRest(): void {
  wearOnStage(NOTHING_WORN)
  useUI.setState({ shownNodeIds: null })
}

/** That drawing with no shape and no layer locked. */
function unlocked(doc: ArchDocument): ArchDocument {
  const open = <Item extends { locked?: boolean }>(item: Item): Item => ({ ...item, locked: false })
  return { ...doc, layers: doc.layers.map(open), nodes: Object.fromEntries(Object.entries(doc.nodes).map(([id, shape]) => [id, open(shape)])) }
}

/**
 * What goes with those selected shapes by the places and the zones of the file alone, whatever phase is shown: a
 * copy takes what the stage shows of a zone, locked or not; a cut the same of the shapes that may be edited; a
 * move to another layer every shape of a zone that may be edited.
 */
export const BY_THE_FILE = {
  copied: (doc: ArchDocument, selected: readonly ID[]): ID[] => [...selected, ...zonePassengers(unlocked(doc), selected).filter(isNodeShown)],
  cut: (doc: ArchDocument, selected: readonly ID[]): ID[] => {
    const named = selected.filter((id) => isNodeEditable(doc, doc.nodes[id]))
    return [...named, ...zonePassengers(doc, named).filter(isNodeShown)]
  },
  sent: (doc: ArchDocument, selected: readonly ID[]): ID[] => {
    const named = movableIds(doc, selected)
    return [...named, ...zonePassengers(doc, named)]
  },
}
