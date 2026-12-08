import { comesFrom, goesTo } from '../engine'
import type { FactoryGraph, Link } from '../engine'
import { teamOf } from './team'

/**
 * The connectors between teams, from the drawing alone: a hand-off or a call whose two ends both have a team,
 * and not the same one. A use and a relation are never one, and an end with no team makes none. The ends are
 * the shapes work truly leaves and reaches (`comesFrom`, `goesTo`: a shape inside, where the end says one). Pure.
 */

/** A hand-off or a call between two teams, by the teams' keys. */
export interface Crossing {
  link: Link
  from: string
  to: string
}

/** The two teams' keys of a connector that carries work or asks, where both ends have a team. */
function endsOf(link: Link, graph: FactoryGraph): { from: string; to: string } | null {
  if (link.role !== 'flow' && link.role !== 'call') return null
  const from = graph.stations.get(comesFrom(link))
  const to = graph.stations.get(goesTo(link))
  const fromTeam = from && teamOf(from, graph)
  const toTeam = to && teamOf(to, graph)
  return fromTeam && toTeam ? { from: fromTeam.key, to: toTeam.key } : null
}

/** Every hand-off and call between two teams, in the order the connectors were drawn. */
export function betweenOf(graph: FactoryGraph): Crossing[] {
  const crossings: Crossing[] = []
  for (const link of graph.links.values()) {
    const ends = endsOf(link, graph)
    if (ends && ends.from !== ends.to) crossings.push({ link, ...ends })
  }
  return crossings
}

/** The hand-offs and calls whose two ends are both of one team. */
export function withinTeam(graph: FactoryGraph, key: string): Link[] {
  return [...graph.links.values()].filter((link) => {
    const ends = endsOf(link, graph)
    return ends !== null && ends.from === key && ends.to === key
  })
}

/** From one team to another: how many hand-offs and how many calls the drawing has. */
export interface TeamPair {
  from: string
  to: string
  handOffs: number
  calls: number
}

/** The connector as it is drawn: the copies of a connector of a diagram that several shapes open are one. */
const drawn = (link: Link): string => `${link.diagram ?? ''}\u0000${link.edgeId}`

/** The pairs of teams work crosses between, the pair with the most connectors first; of two with as many, the one met first. */
export function pairsOf(crossings: readonly Crossing[]): TeamPair[] {
  const pairs = new Map<string, TeamPair & { seen: Set<string> }>()
  for (const { link, from, to } of crossings) {
    const key = `${from}\u0000${to}`
    const pair = pairs.get(key) ?? { from, to, handOffs: 0, calls: 0, seen: new Set<string>() }
    pairs.set(key, pair)
    if (pair.seen.has(drawn(link))) continue
    pair.seen.add(drawn(link))
    if (link.role === 'flow') pair.handOffs += 1
    else pair.calls += 1
  }
  return [...pairs.values()].map(({ seen: _seen, ...pair }) => pair).sort((a, b) => b.handOffs + b.calls - (a.handOffs + a.calls))
}
