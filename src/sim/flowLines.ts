import { amountSaid, isMoneySign, readSankeys } from '../model/sankey'
import type { ArchDocument, Color, ID } from '../model/types'
import { LOOPS_LINE } from '../workMark/words'
import { allComingIn } from './comesIn'
import { SANKEY_ROUND_SECONDS } from './sankeyPace'
import type { FlowEdge, FlowTopology } from './topology'

/**
 * The lines of the list of colours above the data flow's bar, made in one place: the list draws them, and
 * whoever asks which colour is from which shape reads the same.
 */

/**
 * What the line of the loops has where a line of a colour has its colour, and what it is picked by to be shown
 * alone (./shownAlone.ts): a word that no colour is written as.
 */
export const THE_LOOPS: Color = 'loops'

/** A line of the list: a colour and the shape that data in that colour is from; or the one line of the loops. */
export interface FlowLine {
  key: string
  /** The name of that shape; the word of the line of the loops. */
  name: string
  /** `THE_LOOPS` on the line of the loops. */
  color: Color
  /** The shape itself, where it stands in the diagram on the stage. */
  shapeId?: ID
  /** True where the shape stands in a diagram above the open one. */
  outside?: true
}

export interface FlowLines {
  lines: FlowLine[]
  /** How many more colours flow than the folded list has lines for: the same number where the list is whole. */
  more: number
}

/**
 * The most lines of what flows, what comes in from outside and Auto's together: past them the folded list says
 * how many more there are. One line more than the most is shown: the count would take the room of the line it hides.
 */
export const MOST_FLOWING = 6

/**
 * A line for each shape of the diagram on the stage that is marked by hand; and while data flows, after them,
 * a line for each colour that comes into the diagram from outside (comesIn.ts), named by the shape where that
 * data starts, and a line for each starting point that Auto colours (workMark/auto.ts), in the order of the
 * document. `graph`: what the data flow plays, or null where it stands down. Last, where a line stands and
 * arrowheads would travel round a loop of the diagram (`loopsTravel`), one line for all the loops: a loop has no
 * name to tell it from the next, and it is not counted among the most lines. `whole`: every line of what flows,
 * where the folded list has the most lines and counts the rest.
 */
export function flowLines(nodes: ArchDocument['nodes'], graph: FlowTopology | null, flowing: boolean, loopsTravel = false, whole = false): FlowLines {
  const marked: FlowLine[] = Object.values(nodes).flatMap((node) => (node.mark ? [{ key: node.id, name: node.label, color: node.mark.color, shapeId: node.id }] : []))
  if (!flowing || graph === null) return { lines: marked, more: 0 }
  const comesIn: FlowLine[] = allComingIn(graph).map(({ place, from, color }) => ({ key: `outside ${place}`, name: from, color, outside: true }))
  const starts: FlowLine[] = graph.sources.flatMap((id) => {
    const color = graph.nodes.get(id)?.auto
    return color ? [{ key: id, name: nodes[id]?.label ?? '', color, shapeId: id }] : []
  })
  const flows = [...comesIn, ...starts]
  const more = flows.length > MOST_FLOWING + 1 ? flows.length - MOST_FLOWING : 0
  const lines = [...marked, ...(whole || more === 0 ? flows : flows.slice(0, MOST_FLOWING))]
  if (loopsTravel && lines.length > 0) lines.push({ key: 'the-loops', name: LOOPS_LINE, color: THE_LOOPS })
  return { lines, more }
}

/** Said of a Sankey in which a dot stands for no fixed amount: at each bar the dots still choose a band by its share. */
export const DOTS_FOLLOW_SHARES = 'Dots follow the shares of the picture.'

/** How long a Sankey takes to send every amount once, by the watch of a person: `speed` is that of the run, above nought. */
export const roundTakes = (speed: number): string => `A round takes ${amountSaid(SANKEY_ROUND_SECONDS / speed)} s.`

/** Under this an amount is said by its digits: the short form of an amount keeps two decimals. */
const SAID_SHORT_FROM = 0.01

/** The amount of a dot with its unit: a money sign before the number, any other unit after it with a space. */
function dotSaid(dot: number, unit?: string): string {
  const said = dot >= SAID_SHORT_FROM ? amountSaid(dot) : String(dot)
  if (unit === undefined) return said
  return isMoneySign(unit) ? `${unit}${said}` : `${said} ${unit}`
}

/** What one dot of a Sankey stands for, and how long a round takes at this speed of the run. */
export const oneDotIs = (dot: number, unit?: string, speed = 1): string => `One dot is ${dotSaid(dot, unit)}. ${roundTakes(speed)}`

/** Whether some of these bands close a ring: bars that no band reaches are taken away until none is left or none can be. */
function closeRing(bands: readonly FlowEdge[]): boolean {
  const reached = new Map<ID, number>()
  const leaving = new Map<ID, FlowEdge[]>()
  for (const band of bands) {
    reached.set(band.to, (reached.get(band.to) ?? 0) + 1)
    if (!reached.has(band.from)) reached.set(band.from, 0)
    leaving.set(band.from, [...(leaving.get(band.from) ?? []), band])
  }
  const free = [...reached].flatMap(([bar, count]) => (count === 0 ? [bar] : []))
  let taken = 0
  for (let bar = free.pop(); bar !== undefined; bar = free.pop()) {
    for (const { to } of leaving.get(bar) ?? []) {
      taken += 1
      const left = reached.get(to)! - 1
      reached.set(to, left)
      if (left === 0) free.push(to)
    }
  }
  return taken < bands.length
}

/**
 * The amount that one dot of a Sankey stands for in this run, where the dots on its bands count by the amounts;
 * null where they do not; undefined where nothing of it flows. `bands`: its bands in the graph of the run.
 *
 * The dots count by the amounts where the bars alone send them and every dot keeps to the bands: no other
 * connector ends at a bar and nothing comes in there from outside, the bands close no ring (a dot of a ring may
 * be taken out before it leaves), no other connector leaves a bar that a band leaves (it would take a share),
 * and no bar that a band leaves is an end point. The amount is read back from the run: a bar sends its whole
 * amount once a round, and a dot is one digit times a power of ten.
 */
function dotOf(bands: readonly FlowEdge[], amounts: ReadonlyMap<ID, number>, graph: FlowTopology): number | null | undefined {
  if (!bands.some((band) => band.weight > 0)) return undefined
  const its = new Set(bands)
  const leaves = new Map<ID, number>()
  const bars = new Set<ID>()
  for (const band of bands) {
    leaves.set(band.from, (leaves.get(band.from) ?? 0) + (amounts.get(band.id) ?? 0))
    bars.add(band.from).add(band.to)
  }
  for (const bar of bars) if (graph.comesIn?.has(bar) || (leaves.has(bar) && graph.nodes.get(bar)?.role === 'sink')) return null
  for (const edge of graph.edges.values()) if (!its.has(edge) && (bars.has(edge.to) || leaves.has(edge.from))) return null
  if (closeRing(bands)) return null
  const [bar, most] = [...leaves].reduce((a, b) => (b[1] > a[1] ? b : a))
  const rate = graph.nodes.get(bar)?.rate ?? 0
  return rate > 0 && most > 0 ? Number((most / (rate * SANKEY_ROUND_SECONDS)).toPrecision(1)) : undefined
}

/**
 * What the list above the data flow's bar says of the Sankeys that play, or null where none does: what one dot
 * stands for and how long a round takes, where the dots count by the amounts (`dotOf`); else that the dots
 * follow the shares. Several Sankeys: what all of them say; with different amounts of a dot, the round alone.
 * `graph`: what the data flow plays, or null where it stands down. Nothing is said at a speed of nought: no dot moves.
 */
export function sankeySays(drawing: Pick<ArchDocument, 'nodes' | 'edges' | 'sankeys'>, graph: FlowTopology | null): string | null {
  const bands = graph === null ? [] : [...graph.edges.values()].filter((edge) => edge.band)
  // A drawing in which no band plays is not read.
  if (graph === null || bands.length === 0 || !(graph.speed > 0)) return null
  const read = readSankeys(drawing)
  const playing = new Map<ID, FlowEdge[]>()
  for (const band of bands) {
    const sankey = read.sankeyOf(band.id)?.id
    if (sankey !== undefined) playing.set(sankey, [...(playing.get(sankey) ?? []), band])
  }
  const said = new Set<string | null>()
  for (const [sankey, bands] of playing) {
    const dot = dotOf(bands, new Map(read.bandsOf(sankey).map((band) => [band.id, band.value])), graph)
    if (dot !== undefined) said.add(dot === null ? null : oneDotIs(dot, read.sankeyOf(sankey)?.unit, graph.speed))
  }
  if (said.size === 0) return null
  if (said.has(null)) return DOTS_FOLLOW_SHARES
  return said.size === 1 ? ([...said][0] as string) : roundTakes(graph.speed)
}
