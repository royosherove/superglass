import { labelOf } from '../../drawio/label'
import { cutTo } from '../../model/line'
import { leaveOut, leftOutOf, type Tally } from '../leftOut'
import { IMPORT_LIMITS } from '../limits'
import type { LeftOut, Refused } from '../result'
import type { Drawn } from '../laid'
import type { Placed } from '../placed/document'
import { DOT_LIMITS } from './limits'
import { fieldsSaid, said, wordsSaid, type Fills } from './labels'
import { headsOf, kindOf } from './looks'
import { placedOf, standOf, type Stand } from './nodePlaces'
import { walk, type Walk, type Walked } from './walk'

/**
 * The drawing of a DOT text, with what it does not carry of the text and how many graphs the text holds.
 * `placed`: the same drawing where the file puts it, for a graph whose every shape says its place and that can
 * stand so: its shapes, and after them a zone for each cluster that says a box of its own.
 * `asWritten`: for a graph whose every shape says its place and that cannot stand so, the drawing where the file
 * puts it all the same, with what it does not carry there: what opens where the graph cannot be laid out.
 */
export interface Read {
  drawn: Drawn
  placed: Placed | null
  parts: number
  leftOut: LeftOut[]
  asWritten: { placed: Placed; leftOut: LeftOut[] } | null
}

/** What is read of a label, beside its words: whether it stands between angle brackets, and the keys beside it that are not carried. */
type Labelled = { angled?: boolean; link?: boolean; detail?: boolean; asides?: number }

/** A name as an escape of a label writes it out: no more of it than a label keeps, to a whole letter. */
const named = (name: string): string => cutTo(name, DOT_LIMITS.labelCharacters)

/**
 * What a drawing does not carry where it stands as its file places it: no place is left out and no direction
 * turns it. Each cluster that made no zone there is counted once, and so is each shape that says a side that is
 * not kept.
 */
function leftAsPlaced(tally: Tally, withoutZone: number, unkept: number): LeftOut[] {
  const left: Tally = new Map(tally)
  left.delete('places')
  leaveOut(left, 'notRead', withoutZone + unkept)
  return leftOutOf(left)
}

/**
 * The drawing that a graph is: every node a shape of its kind, every cluster a zone, every edge a connector. An
 * invisible node is left out with its edges, and what the drawing does not carry is counted by its kind.
 */
export function drawnOf(walked: Walked): Read | Refused {
  const tally = new Map(walked.tally)
  let left = IMPORT_LIMITS.labelCharactersInAll
  /** What a label says as a diagram keeps it, and counts the keys beside it that are not carried. `fields`: it is a record's. */
  const label = (raw: string, look: Labelled, fills: Fills, fields = false): string => {
    // Once for a thing, whether it carries a link, a detail of its own or both.
    if (look.link || look.detail) leaveOut(tally, 'links')
    leaveOut(tally, 'notRead', look.asides ?? 0)
    const most = Math.min(DOT_LIMITS.labelCharacters, left)
    const { text, cut } = look.angled ? wordsSaid(raw, most) : fields ? fieldsSaid(raw, most, fills) : said(raw, most, fills)
    if (cut) leaveOut(tally, 'notRead')
    const clean = labelOf(text.trim(), false)
    left -= clean.length
    return clean
  }
  const graphName = named(walked.name)

  const zones = walked.zones.map((zone) => ({
    label: label(zone.look.label ?? '', zone.look, new Map([['G', named(zone.name)]])),
    ...(zone.zone === undefined ? {} : { zone: zone.zone }),
  }))

  const shapes: Array<Drawn['shapes'][number]> = []
  const stands: Array<Stand | null> = []
  const shapeOf = walked.nodes.map((node) => {
    if (node.look.invisible) {
      leaveOut(tally, 'hidden')
      return -1
    }
    const { kind, fields, leftOut } = kindOf(node.look)
    if (leftOut) leaveOut(tally, leftOut)
    if (node.look.picture) leaveOut(tally, 'pictures')
    if (node.look.bold) leaveOut(tally, 'styles')
    if (node.look.pos !== undefined) tally.set('places', 1)
    const fills = new Map([
      ['N', named(node.name)],
      ['G', graphName],
    ])
    const says = label(node.look.label ?? node.name, node.look, fills, fields)
    /** A record or a table that gives no word stands under the name of its node, so that its box can be told from the others. */
    const wordless = says === '' && leftOut === 'tables'
    shapes.push({ kind, label: wordless ? label(node.name, {}, fills) : says, ...(node.zone === undefined ? {} : { zone: node.zone }) })
    stands.push(standOf(node.look))
    return shapes.length - 1
  })

  const connectors: Array<Drawn['connectors'][number]> = []
  for (const edge of walked.edges) {
    const from = shapeOf[edge.from]
    const to = shapeOf[edge.to]
    if (edge.look.invisible || from < 0 || to < 0) {
      leaveOut(tally, 'hidden')
      continue
    }
    const { plain: plainHead, ...heads } = headsOf(edge.look, edge.headed)
    if (plainHead || edge.look.bold) leaveOut(tally, 'styles')
    const tail = named(walked.nodes[edge.from].name)
    const head = named(walked.nodes[edge.to].name)
    const fills = new Map([
      ['E', tail + (walked.directed ? '->' : '--') + head],
      ['T', tail],
      ['H', head],
      ['G', graphName],
    ])
    const says = label(edge.look.label ?? '', edge.look, fills)
    connectors.push({
      from: { shape: from },
      to: { shape: to },
      ...(says ? { label: says } : {}),
      style: { ...heads, ...(edge.look.dash ? { dash: edge.look.dash } : {}) },
    })
  }

  if (walked.graph.label) leaveOut(tally, 'notRead')
  if (shapes.length + zones.length === 0) return { kind: 'nothingDrawn' }
  const rankdir = walked.graph.rankdir?.toUpperCase()
  const drawn: Drawn = { shapes, zones, connectors, direction: rankdir === 'LR' || rankdir === 'RL' ? 'right' : 'down' }
  const written = placedOf(drawn, stands, walked.zones.map((zone) => zone.look.bb))
  const asWritten = written && { placed: written.placed, leftOut: leftAsPlaced(tally, shapes.length + zones.length - written.placed.shapes.length, written.unkept) }
  if (asWritten && written.stands) return { drawn, ...asWritten, parts: walked.parts, asWritten: null }
  if (rankdir === 'RL' || rankdir === 'BT') leaveOut(tally, 'notRead')
  return { drawn, placed: null, parts: walked.parts, leftOut: leftOutOf(tally), asWritten }
}

/** What a reading that has come to its end holds: the drawing, or why the text is not opened. */
export function readOf(read: Walk): Read | Refused {
  const walked = read.end()
  return 'kind' in walked ? walked : drawnOf(walked)
}

/** A DOT text read in one go. */
export function readText(text: string): Read | Refused {
  const read = walk(text)
  read.on(Infinity)
  return readOf(read)
}
