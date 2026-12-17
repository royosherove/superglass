import { labelOf } from '../../drawio/label'
import { leaveOut, leftOutOf } from '../leftOut'
import { IMPORT_LIMITS } from '../limits'
import type { LeftOut, Refused } from '../result'
import type { Drawn } from '../laid'
import { DOT_LIMITS } from './limits'
import { headsOf, kindOf } from './looks'
import { walk, type Walk, type Walked } from './walk'

/** The drawing of a DOT text, with what it does not carry of the text and how many graphs the text holds. */
export interface Read {
  drawn: Drawn
  parts: number
  leftOut: LeftOut[]
}

/** The line breaks of a label and its backslash; every other escape stays as it is written. */
const ESCAPES: ReadonlyMap<string, string> = new Map([
  ['n', '\n'],
  ['l', '\n'],
  ['r', '\n'],
  ['\\', '\\'],
])

/** The first `most` characters of what a label says, its escapes written out while it is cut and never before; `cut`: it says more. */
function said(raw: string, most: number): { text: string; cut: boolean } {
  let out = ''
  let from = 0
  for (let at = raw.indexOf('\\'); at >= 0 && at + 1 < raw.length && out.length + at - from < most; at = raw.indexOf('\\', at + 2)) {
    const as = ESCAPES.get(raw[at + 1])
    if (as === undefined) continue
    out += raw.slice(from, at) + as
    from = at + 2
  }
  const rest = most - out.length
  return { text: out + raw.slice(from, from + rest), cut: raw.length - from > rest }
}

/**
 * The drawing that a graph is: every node a shape of its kind, every cluster a zone, every edge a connector. An
 * invisible node is left out with its edges, and what the drawing does not carry is counted by its kind.
 */
export function drawnOf(walked: Walked): Read | Refused {
  const tally = new Map(walked.tally)
  let left = IMPORT_LIMITS.labelCharactersInAll
  const label = (raw: string): string => {
    const { text, cut } = said(raw, Math.min(DOT_LIMITS.labelCharacters, left))
    if (cut) leaveOut(tally, 'notRead')
    const clean = labelOf(text.trim(), false)
    left -= clean.length
    return clean
  }
  /** Counts what a label and the keys beside it do not bring along, and answers the label where it is plain text. */
  const plain = (look: { label?: string; angled?: boolean; link?: boolean; asides?: number }): string | undefined => {
    if (look.link) leaveOut(tally, 'links')
    leaveOut(tally, 'notRead', look.asides ?? 0)
    return look.angled ? undefined : look.label
  }

  const zones = walked.zones.map((zone) => {
    const title = plain(zone.look)
    if (zone.look.angled) leaveOut(tally, 'notRead')
    return { label: label(title ?? ''), ...(zone.zone === undefined ? {} : { zone: zone.zone }) }
  })

  const shapes: Array<Drawn['shapes'][number]> = []
  const shapeOf = walked.nodes.map((node) => {
    if (node.look.invisible) {
      leaveOut(tally, 'hidden')
      return -1
    }
    const { kind, named, leftOut } = kindOf(node.look)
    if (leftOut) leaveOut(tally, leftOut)
    if (node.look.picture) leaveOut(tally, 'pictures')
    if (node.look.bold) leaveOut(tally, 'styles')
    if (node.look.placed) tally.set('places', 1)
    const written = plain(node.look)
    shapes.push({ kind, label: label(named ? node.name : (written ?? node.name)), ...(node.zone === undefined ? {} : { zone: node.zone }) })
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
    if (edge.look.angled) leaveOut(tally, 'notRead')
    const written = plain(edge.look)
    connectors.push({
      from: { shape: from },
      to: { shape: to },
      ...(written ? { label: label(written) } : {}),
      style: { ...heads, ...(edge.look.dash ? { dash: edge.look.dash } : {}) },
    })
  }

  if (walked.graph.label) leaveOut(tally, 'notRead')
  const rankdir = walked.graph.rankdir?.toUpperCase()
  if (rankdir === 'RL' || rankdir === 'BT') leaveOut(tally, 'notRead')
  if (shapes.length + zones.length === 0) return { kind: 'nothingDrawn' }
  const direction = rankdir === 'LR' || rankdir === 'RL' ? 'right' : 'down'
  return { drawn: { shapes, zones, connectors, direction }, parts: walked.parts, leftOut: leftOutOf(tally) }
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
