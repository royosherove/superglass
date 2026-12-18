import { nodeBaseY } from '../model/geometry'
import { readSankeys, type Band, type SankeysRead } from '../model/sankey'
import { SANKEY_PICTURE, sankeyStyleOf } from '../model/sankeyStyle'
import type { ArchDocument, DiagramContent, EdgeEnd, EdgeItem, ID, NodeItem, Sankey } from '../model/types'
import { sankeyLayout, type SankeyLayout } from './sankeyLayout'

/**
 * A Sankey of a diagram as it lies now: the layout (./sankeyLayout.ts) asked with what the diagram holds, and
 * what the diagram holds once that layout is written into it. Whoever draws, picks, routes or settles a Sankey
 * asks here, by the id of the Sankey, of one of its bars or of one of its bands.
 *
 * Nothing is worked twice. An answer is remembered for the very tables it was asked with (the shapes, the
 * connectors and the Sankeys of a diagram), so another object that holds the same three tables is answered from
 * memory. A diagram that holds no Sankeys is answered at once: nothing of it is read. A table that is changed
 * in place is still the table that was asked with: whoever changes a diagram makes its tables anew, as the
 * store does, or says that they may have changed (`sankeysForgotten`), as the step after every edit does.
 */

/** The three tables of a diagram that say its Sankeys. */
type Tables = Partial<Pick<DiagramContent, 'nodes' | 'edges' | 'sankeys'>>

export interface SankeyLaid {
  sankey: Sankey
  /** Its bars and its bands, in the order made. */
  bars: readonly NodeItem[]
  bands: readonly Band[]
  /** How thick each of its bars is along the flow: its style says it. */
  thickness: number
  /** Where its bars and bands lie, measured from the corner of its frame. */
  layout: SankeyLayout
}

/**
 * How high a band hangs at a bar of a drawing: as far under the top of the bar as a bar of the usual height
 * stands over the place where its bands leave it. So on a staircase a band leaves a tall bar near its top.
 */
export function bandHeightAt(doc: ArchDocument, bar: NodeItem): number {
  return nodeBaseY(doc, bar) + bar.size.height - SANKEY_PICTURE.barHeight + SANKEY_PICTURE.bandAbove
}

/** What a bar holds once it is settled: its place, its size, no turn and no lift. On a staircase it stands on its layer and is as much higher as its column stands over the last. */
export type BarSettled = Pick<NodeItem, 'position' | 'size' | 'rotation' | 'lift'>

/** What a band holds once it is settled: it leaves east and arrives west at the middle of its slot, curved; `back` only where the layout newly took it as the return of a ring. */
export interface BandSettled extends Pick<EdgeItem, 'routing' | 'back'> {
  source: Required<Pick<EdgeEnd, 'side' | 'offset'>>
  target: Required<Pick<EdgeEnd, 'side' | 'offset'>>
}

/** A Sankey as it is settled, by the ids of its bars and bands. Every number is rounded to a hundredth. */
export interface SankeySettled {
  bars: Map<ID, BarSettled>
  bands: Map<ID, BandSettled>
  /** The Sankey has no band left: its record goes. */
  drop: boolean
}

/** What is remembered for one table of Sankeys, while it is asked with the same shapes and connectors. */
interface Remembered {
  nodes: Tables['nodes']
  edges: Tables['edges']
  read: SankeysRead
  laid: Map<ID, SankeyLaid>
}

const remembered = new WeakMap<object, Remembered>()

function memoryOf(content: Tables): Remembered | undefined {
  const { nodes, edges, sankeys } = content
  if (typeof sankeys !== 'object' || sankeys === null) return undefined
  let memory = remembered.get(sankeys)
  if (!memory || memory.nodes !== nodes || memory.edges !== edges) remembered.set(sankeys, (memory = { nodes, edges, read: readSankeys(content), laid: new Map() }))
  return memory
}

function laidOut(read: SankeysRead, sankey: Sankey): SankeyLaid {
  const bars = read.barsOf(sankey.id)
  const bands = read.bandsOf(sankey.id)
  const thickness = sankeyStyleOf(sankey.style).barThickness
  const columns = new Map(Object.entries(sankey.columns ?? {}))
  const layout = sankeyLayout({
    bars: bars.map((bar) => ({ id: bar.id, thickness, stands: bar.position.z, column: columns.get(bar.id) })),
    bands: bands.map((band) => ({ id: band.id, from: band.source.nodeId, to: band.target.nodeId, amount: band.value, back: band.back })),
    along: sankey.along,
    across: sankey.across,
  })
  return { sankey, bars, bands, thickness, layout }
}

/**
 * The layout of one Sankey of a diagram: its bands with their amounts, its bars in the order in which they
 * stand across the flow, each as thick as its style says, and the columns that somebody set. Undefined where
 * the diagram has no such Sankey.
 */
export function sankeyLaid(content: Tables, id: ID): SankeyLaid | undefined {
  const memory = memoryOf(content)
  const sankey = memory?.read.sankeyOf(id)
  if (!memory || !sankey) return undefined
  let laid = memory.laid.get(sankey.id)
  if (!laid) memory.laid.set(sankey.id, (laid = laidOut(memory.read, sankey)))
  return laid
}

/** Every Sankey of a diagram as it lies, in the order made. None where the diagram holds none: nothing of it is read. */
export function sankeysLaid(content: Tables): readonly SankeyLaid[] {
  const { sankeys } = memoryOf(content)?.read ?? { sankeys: [] }
  return sankeys.flatMap((sankey) => sankeyLaid(content, sankey.id) ?? [])
}

/** Whether two diagrams hold the very same shapes, connectors and Sankeys: what lies in one lies so in the other. */
export function sameSankeyTables(one: Tables, other: Tables): boolean {
  const held = ({ nodes, edges, sankeys }: Tables): readonly unknown[] => [nodes, edges, sankeys]
  const others = held(other)
  return held(one).every((table, at) => table === others[at])
}

/** Forgets what is remembered for the tables of a diagram. Whoever cannot know that they were left as they were since somebody asked with them says so, and is then answered for the tables as they are now. */
export function sankeysForgotten(content: Tables): void {
  const { sankeys } = content
  if (typeof sankeys === 'object' && sankeys !== null) remembered.delete(sankeys)
}

/** A number to a hundredth, and never the nought with a minus sign. */
export const hundredth = (value: number): number => Math.round(value * 100) / 100 + 0

/** Where along the side of a bar a slot has its middle: -1 at the north end of the side, 0 at its middle, 1 at its south end. */
function alongSide(slot: number, bar: { z: number; length: number }): number {
  return hundredth(Math.max(-1, Math.min(1, (slot - bar.z) / (bar.length / 2))))
}

/**
 * What one Sankey of a diagram holds once its layout is written into it, as plain values; nothing is written
 * here. Undefined where the diagram has no such Sankey.
 *
 * A bar stands at its place in the drawing, as thick as its style says, as long as its amount, not turned,
 * and one step higher for each column that follows its own: the step is the Sankey's `fall`, and a smaller one
 * where the whole staircase would else stand higher than a staircase may.
 */
export function settledOf(content: Tables, id: ID): SankeySettled | undefined {
  const laid = sankeyLaid(content, id)
  if (!laid) return undefined
  const { sankey, thickness, layout } = laid
  let last = 0
  for (const place of layout.bars.values()) last = Math.max(last, place.column)
  const step = last > 0 ? Math.min(sankey.fall ?? 0, SANKEY_PICTURE.staircaseMost / last) : 0

  const bars = new Map<ID, BarSettled>()
  for (const [bar, place] of layout.bars) {
    bars.set(bar, {
      position: { x: hundredth(sankey.at.x + place.x), z: hundredth(sankey.at.z + place.z) },
      size: { width: thickness, depth: hundredth(place.length), height: hundredth(SANKEY_PICTURE.barHeight + step * (last - place.column)) },
      rotation: 0,
      lift: 0,
    })
  }

  const taken = new Set(layout.taken)
  const bands = new Map<ID, BandSettled>()
  for (const band of laid.bands) {
    const place = layout.bands.get(band.id)
    const from = layout.bars.get(band.source.nodeId)
    const to = layout.bars.get(band.target.nodeId)
    if (!place || !from || !to) continue
    bands.set(band.id, {
      source: { side: 'e', offset: alongSide(place.from.z, from) },
      target: { side: 'w', offset: alongSide(place.to.z, to) },
      routing: 'curved',
      ...(taken.has(band.id) && { back: true }),
    })
  }
  return { bars, bands, drop: laid.bands.length === 0 }
}
