import { isHexColor, parseHex, toHex } from '../model/colors'
import { readSankeys } from '../model/sankey'
import { SANKEY_RUN, sankeyThemeDrawn } from '../model/sankeyStyle'
import type { SankeyThemeWord } from '../model/sankeyStyle'
import type { ArchDocument, ID } from '../model/types'
import { barHue } from '../scene/sankey/barHue'
import { sankeyDotsASecond, sankeyPace } from './sankeyPace'
import type { SankeyPaceBand } from './sankeyPace'
import type { FlowEdgeSpec, FlowNode, FlowNodeSpec, FlowTopology } from './topology'

/**
 * How a run reads a Sankey. A band plays by its amount and a bar by what leaves it, in the place of the flow
 * that the connector and the shape store: one speed and one dot size for every band, a weight that is the
 * band's share of the largest amount, a bar that holds a dot for no time and shares what leaves it by those
 * weights, and a rate that makes one dot stand for one amount all over the Sankey (./sankeyPace.ts).
 *
 * All of it is said to the graph of the run each time the graph is built. Nothing is written into the drawing.
 */

type Drawing = Pick<ArchDocument, 'nodes' | 'edges' | 'sankeys'>

/** The colour themes under which the bars of a Sankey differ, so that a dot can wear the colour of the bar it left. */
const BARS_DIFFER: ReadonlySet<SankeyThemeWord> = new Set<SankeyThemeWord>(['drawing', 'pastel'])

export interface BandInRun {
  sankey: ID
  amount: number
  /** What the band plays by in the place of its own flow. */
  plays: Required<Pick<FlowEdgeSpec, 'speed' | 'weight' | 'size' | 'band'>>
}

/** A band that the graph of a run plays, with the length of its route. */
export interface BandPlaying extends SankeyPaceBand {
  sankey: ID
  /** The bar that the band reaches. */
  to: ID
}

/** What a bar plays by in the place of what its shape stores; `own` where a dot that starts there wears its fill. */
export type BarInRun = Required<Pick<FlowNodeSpec, 'rate' | 'delay' | 'routing'>> & Pick<FlowNodeSpec, 'own'>

/**
 * The bands of the Sankeys of a drawing, by the id of the connector; empty where the drawing has no Sankey.
 * The weight of a band is its share of the largest amount of all bands of its Sankey, also of one that is
 * hidden or does not play: an amount is past what a weight may be, and showing less changes no share.
 */
export function bandsInRun(doc: Drawing): Map<ID, BandInRun> {
  const read = readSankeys(doc)
  // The list of the reading, taken by name: the key of the file is read in the model alone.
  const { sankeys: all } = read
  const bands = new Map<ID, BandInRun>()
  for (const { id: sankey } of all) {
    const its = read.bandsOf(sankey)
    let largest = 0
    for (const band of its) largest = Math.max(largest, band.value)
    for (const band of its) {
      const weight = largest > 0 ? (band.value / largest) * SANKEY_RUN.weight : 0
      bands.set(band.id, { sankey, amount: band.value, plays: { speed: SANKEY_RUN.speed, weight, size: SANKEY_RUN.dotRadius, band: true } })
    }
  }
  return bands
}

/** The share of what leaves a shape that each of its connectors carries, in their order: by weight, in turn, or a copy on each. */
function sharesOf(node: FlowNode, graph: FlowTopology): number[] {
  if (node.routing === 'all') return node.out.map(() => 1)
  const weights = node.out.map((id) => (node.routing === 'random' ? graph.edges.get(id)!.weight : 1))
  const sum = weights.reduce((all, weight) => all + weight, 0)
  // Where every way out weighs nought the choice is even.
  return weights.map((weight) => (sum > 0 ? weight / sum : 1 / weights.length))
}

/** The shapes that the starting points of a graph reach, each before every shape that it sends to but for a connector that closes a ring. */
function downstream(graph: FlowTopology): ID[] {
  const seen = new Set<ID>()
  const done: ID[] = []
  for (const start of graph.sources) {
    if (seen.has(start)) continue
    seen.add(start)
    // No recursion: a long chain must not overflow the stack.
    const work = [{ id: start, next: 0 }]
    while (work.length > 0) {
      const at = work[work.length - 1]
      const out = graph.nodes.get(at.id)!.out
      if (at.next === out.length) {
        done.push(at.id)
        work.pop()
        continue
      }
      const to = graph.edges.get(out[at.next++])!.to
      if (seen.has(to)) continue
      seen.add(to)
      work.push({ id: to, next: 0 })
    }
  }
  return done.reverse()
}

/**
 * The dots that the starting points of a graph keep on its connectors, as an average: what each sends is
 * followed down the connectors in one walk, and a connector holds what it carries a second for as long as a
 * dot is on it. A connector that closes a ring is counted once and not followed round again, and the time a
 * shape holds a dot is not counted: it is an estimate that errs toward fewer.
 */
function dotsOnTheWay(graph: FlowTopology): number {
  const order = downstream(graph)
  const place = new Map(order.map((id, at) => [id, at]))
  const sends = new Map<ID, number>(graph.sources.map((id) => [id, graph.nodes.get(id)!.rate]))
  let dots = 0
  for (const id of order) {
    const node = graph.nodes.get(id)!
    const sent = sends.get(id) ?? 0
    if (sent === 0 || node.role === 'sink') continue
    const shares = sharesOf(node, graph)
    node.out.forEach((edgeId, at) => {
      const edge = graph.edges.get(edgeId)!
      const carried = sent * shares[at]
      dots += (carried * edge.length) / edge.speed
      if (place.get(edge.to)! > place.get(id)!) sends.set(edge.to, (sends.get(edge.to) ?? 0) + carried)
    })
  }
  return dots
}

/**
 * The bars at the ends of the bands that play, by the id of the shape. `graph`: the same drawing with no bar
 * sending: it says the most dots of the drawing and where the other dots start. Each Sankey is paced by
 * itself, and several share the room of the drawing evenly. A bar sends its whole amount once a round; where
 * nothing flows in its Sankey it sends nothing. Where its bars differ, a dot wears the colour from which the
 * stage paints the bands of the bar it left (`barHue`): the same under every look of the drawing.
 */
export function barsInRun(doc: Drawing & Pick<ArchDocument, 'settings'>, playing: readonly BandPlaying[], graph: FlowTopology): Map<ID, BarInRun> {
  const bySankey = new Map<ID, BandPlaying[]>()
  for (const band of playing) {
    const its = bySankey.get(band.sankey)
    if (its) its.push(band)
    else bySankey.set(band.sankey, [band])
  }
  const cap = graph.maxPackets / bySankey.size
  const others = dotsOnTheWay(graph) / bySankey.size
  const read = readSankeys(doc)
  const bars = new Map<ID, BarInRun>()
  for (const [sankey, bands] of bySankey) {
    const pace = sankeyPace({ bands, cap, others })
    const leaves = new Map<ID, number>()
    for (const { from, to, amount } of bands) {
      leaves.set(from, (leaves.get(from) ?? 0) + amount)
      if (!leaves.has(to)) leaves.set(to, 0)
    }
    const wearsFill = BARS_DIFFER.has(sankeyThemeDrawn(read.sankeyOf(sankey)?.theme))
    for (const [bar, amount] of leaves) {
      const fill = barHue(doc, doc.nodes[bar])
      bars.set(bar, {
        rate: pace ? sankeyDotsASecond(pace, amount) : 0,
        delay: 0,
        routing: 'random',
        ...(wearsFill && isHexColor(fill) ? { own: toHex(parseHex(fill)) } : {}),
      })
    }
  }
  return bars
}
