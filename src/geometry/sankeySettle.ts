import { isSankey, readSankeys, withSankey, withoutSankeys } from '../model/sankey'
import type { ArchDocument, DiagramContent, EdgeItem, ID, NodeItem, Sankey, Vec2 } from '../model/types'
import { hundredth, sameSankeyTables, sankeysForgotten, sankeysLaid, settledOf, type BandSettled, type BarSettled, type SankeyLaid } from './sankeyLaid'

/**
 * Keeps the Sankeys of a drawing true after an edit. Nobody sets the size of a bar or the slot of a band: an
 * edit changes an amount, removes a band or moves a bar, and this one step, the last of every edit, writes
 * what the layout then says (./sankeyLaid.ts) into the bars, the bands and the records.
 *
 * It costs nothing where it has nothing to do. A diagram without Sankeys is not read, and neither is one whose
 * shapes, connectors and Sankeys are the very tables that stood before the edit. Only what differs is written:
 * a drawing that is true comes back as the very object that was handed in.
 */

/** The three tables of a diagram that say its Sankeys. */
type Diagram = Pick<DiagramContent, 'nodes' | 'edges' | 'sankeys'>

const differs = (one: Vec2, other: Vec2): boolean => one.x !== other.x || one.z !== other.z

function barDiffers(bar: NodeItem, { position, size, rotation, lift }: BarSettled): boolean {
  return differs(bar.position, position) || bar.size.width !== size.width || bar.size.depth !== size.depth || bar.size.height !== size.height || bar.rotation !== rotation || bar.lift !== lift
}

function bandDiffers(band: EdgeItem, { source, target, routing, back }: BandSettled): boolean {
  const endDiffers = (end: EdgeItem['source'], says: BandSettled['source']): boolean => end.side !== says.side || end.offset !== says.offset
  return endDiffers(band.source, source) || endDiffers(band.target, target) || band.routing !== routing || (back === true && band.back !== true)
}

/**
 * The record of a Sankey that was carried whole, with its corner where it was carried to: every one of its
 * bars stands away from its place before the edit by one same step, and the record still says the corner that
 * it said before (`recordBefore`). Undefined in every other case, and where the corner would stand past its
 * bound: the layout then puts each bar where the record says.
 */
function carriedWhole(before: Diagram, { sankey, bars }: SankeyLaid, recordBefore: (id: ID) => Sankey | undefined): Sankey | undefined {
  let step: Vec2 | undefined
  for (const bar of bars) {
    const stood = Object.hasOwn(before.nodes, bar.id) ? before.nodes[bar.id] : undefined
    if (!stood) return undefined
    const moved = { x: hundredth(bar.position.x - stood.position.x), z: hundredth(bar.position.z - stood.position.z) }
    if (step && differs(step, moved)) return undefined
    step = moved
  }
  if (!step || (step.x === 0 && step.z === 0)) return undefined
  const was = recordBefore(sankey.id)
  if (was?.id !== sankey.id || differs(was.at, sankey.at)) return undefined
  const record = { ...sankey, at: { x: hundredth(sankey.at.x + step.x), z: hundredth(sankey.at.z + step.z) } }
  return isSankey(record) ? record : undefined
}

/** The diagram with the corner of every Sankey that was carried whole since `before` where it was carried to; `next` itself where none was. */
function withCarried<T extends Diagram>(before: Diagram, next: T): T {
  if (before.nodes === next.nodes) return next
  let read: ReturnType<typeof readSankeys> | undefined
  const recordBefore = (id: ID): Sankey | undefined => (read ??= readSankeys(before)).sankeyOf(id)
  let made = next
  for (const laid of sankeysLaid(next)) {
    const record = carriedWhole(before, laid, recordBefore)
    if (record) made = withSankey(made, record)
  }
  return made
}

/**
 * One diagram with its Sankeys settled: `next` itself where nothing differs. `before` is the same diagram as it
 * stood before the edit; without it nothing is taken as carried.
 *
 * The layout forgets what it remembered for these tables first, so it answers for them as they are now even
 * where they were changed in place since somebody last asked with them (the operations change their copy of a
 * drawing in place). What it then works stays remembered for whoever asks after the edit.
 */
function settled<T extends Diagram>(before: Diagram | undefined, next: T): T {
  if (before && sameSankeyTables(before, next)) return next
  sankeysForgotten(next)
  const asked = before ? withCarried(before, next) : next

  let nodes = asked.nodes
  let edges = asked.edges
  const gone: ID[] = []
  for (const { sankey } of sankeysLaid(asked)) {
    const says = settledOf(asked, sankey.id)
    if (!says) continue
    if (says.drop) gone.push(sankey.id)
    for (const [bar, lies] of says.bars) {
      if (!barDiffers(nodes[bar], lies)) continue
      if (nodes === asked.nodes) nodes = { ...nodes }
      nodes[bar] = { ...nodes[bar], ...lies }
    }
    for (const [band, lies] of says.bands) {
      if (!bandDiffers(edges[band], lies)) continue
      if (edges === asked.edges) edges = { ...edges }
      const { source, target, ...rest } = lies
      edges[band] = { ...edges[band], ...rest, source: { ...edges[band].source, ...source }, target: { ...edges[band].target, ...target } }
    }
  }
  const written = nodes === asked.nodes && edges === asked.edges ? asked : { ...asked, nodes, edges }
  if (gone.length === 0) return written
  // A Sankey without a band is none: its record goes, and a connector that still names it is a plain connector.
  const without = withoutSankeys(written, gone)
  return Object.keys(edges).some((id) => without.edges[id] !== edges[id]) ? without : { ...without, edges }
}

/**
 * The drawing with every Sankey as its layout says it, in the diagram that is open and in every other diagram
 * of the document. `prev` is the drawing before the edit; a drawing that was opened has none, and every Sankey
 * of it is settled once.
 *
 * Into each bar: its place, its size, no turn, and its height on the staircase. Into each band: the side and
 * the place at which it leaves and arrives, its curved course, and the mark that it goes back where the layout
 * newly took it as the return of a ring. Into the record: its corner, where the whole Sankey was carried. A
 * record without a band is left out. Numbers are written to a hundredth.
 *
 * `next` itself comes back where nothing differs, so a second pass changes nothing; otherwise a document of
 * its own, in which only the tables that hold a changed item are new.
 */
export function withSankeysSettled<T extends ArchDocument>(prev: ArchDocument | undefined, next: T): T {
  // The tables at the top are those of the diagram that is open: they say the same diagram only while it stays open.
  const open = prev && (prev.openDiagramId ?? null) === (next.openDiagramId ?? null) ? prev : undefined
  let made = settled(open, next)
  const { trail, diagrams } = next
  if (trail && trail !== prev?.trail) {
    const frames = trail.map((frame, at) => settled(prev?.trail?.[at]?.diagramId === frame.diagramId ? prev.trail[at] : undefined, frame))
    if (frames.some((frame, at) => frame !== trail[at])) made = { ...made, trail: frames }
  }
  if (diagrams && diagrams !== prev?.diagrams) {
    let inside: typeof diagrams | undefined
    for (const id of Object.keys(diagrams)) {
      const diagram = settled(prev?.diagrams && Object.hasOwn(prev.diagrams, id) ? prev.diagrams[id] : undefined, diagrams[id])
      if (diagram !== diagrams[id]) (inside ??= { ...diagrams })[id] = diagram
    }
    if (inside) made = { ...made, diagrams: inside }
  }
  return made
}
