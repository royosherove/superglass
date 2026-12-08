import type { ArchDocument, Color, StationId } from '../../model/types'
import { nodeOf, readingOrder } from '../advice/read'
import type { FactoryGraph, Station } from '../engine'
import { servedBy } from '../lenses/people'
import { takesPart } from '../lenses/rules'
import { teamColour } from './colours'

/**
 * Which team a shape is of. A team is kept as ONE fact of a shape or of a zone, its name (`facts.team`): no
 * field of its own, nothing in the engine, nothing in a run's fingerprint. THE ONE RULE is `teamOf`; the lens,
 * the row of the Design panel, the menu, the lanes and a run's reading all ask it. Pure.
 */

/** The fact that holds a team's name. */
export const TEAM_FACT = 'team'

/** A team's name is one line of this many characters at the most. */
export const TEAM_NAME_MOST = 40

/**
 * A team's name as it is read: the first line of what is written, trimmed, cut at forty characters; null where
 * nothing is written. A longer value of an older file is read so and never rewritten by reading.
 */
export function teamName(written: string | undefined): string | null {
  const line = (written ?? '').trim().split(/\r?\n/, 1)[0].slice(0, TEAM_NAME_MOST).trim()
  return line === '' ? null : line
}

/** What two spellings of one team share: "Platform", " platform " and "PLATFORM" are one team. */
export function teamKey(name: string): string {
  return name.trim().replace(/\s+/g, ' ').toLowerCase()
}

/** Where a shape's team comes from: itself, the zone it stands in, the person it keeps work for, the shape whose diagram it is in. */
export type TeamFrom = 'own' | 'zone' | 'serves' | 'holder'

export interface TeamOf {
  key: string
  /** The name as it is written where it comes from; the spelling a person reads is the drawing's (`teamsOf`). */
  name: string
  from: TeamFrom
  /** The shape or zone that carries the name: the shape itself when the team is its own. */
  by: StationId
}

/** The team a shape or a zone carries itself. */
function ownTeam(station: Station): string | null {
  return teamName(station.facts?.[TEAM_FACT])
}

const known = new WeakMap<FactoryGraph, Map<StationId, TeamOf | null>>()

function read(station: Station, graph: FactoryGraph): TeamOf | null {
  const own = ownTeam(station)
  if (own !== null) return { key: teamKey(own), name: own, from: 'own', by: station.id }
  // The smallest zone it stands in that carries a team, then the zone round that.
  for (let zone = zoneRound(station, graph); zone; zone = zoneRound(zone, graph)) {
    const name = ownTeam(zone)
    if (name !== null) return { key: teamKey(name), name, from: 'zone', by: zone.id }
  }
  const person = servedBy(station, graph)
  const served = person && teamOf(person, graph)
  if (person && served) return { ...served, from: 'serves', by: person.id }
  const holder = station.parent === null ? undefined : graph.stations.get(station.parent)
  const held = holder && teamOf(holder, graph)
  if (holder && held) return { ...held, from: 'holder', by: holder.id }
  return null
}

function zoneRound(station: Station, graph: FactoryGraph): Station | undefined {
  return station.zone === null ? undefined : graph.stations.get(station.zone)
}

/**
 * THE ONE RULE of which team a shape is of, in this order: its own; the smallest zone it stands in that
 * carries one, then the zone round that; for a waiting place, the team of the person it keeps work for; the
 * team of the shape whose diagram it is in. Null where none of them says one.
 */
export function teamOf(station: Station, graph: FactoryGraph): TeamOf | null {
  let memo = known.get(graph)
  if (!memo) known.set(graph, (memo = new Map()))
  const found = memo.get(station.id)
  if (found !== undefined) return found
  const team = read(station, graph)
  memo.set(station.id, team)
  return team
}

/** One team of a drawing. */
export interface Team {
  key: string
  /** The spelling a person reads: the first met in reading order. */
  name: string
  color: Color
  /** Its shapes in every diagram, in reading order: the copies of a shape of a diagram that several shapes open are each one. */
  shapes: Station[]
  /** How many shapes of the drawing: such copies are one shape. */
  count: number
}

/** The teams of a drawing in their order, the team of each shape that has one, and the shapes of a run that have none. */
export interface Teams {
  list: readonly Team[]
  of: (station: Station) => Team | null
  none: readonly Station[]
}

/** How many shapes of the drawing: the copies of a shape of a diagram that several shapes open are one shape. */
function countDrawn(stations: readonly Station[]): number {
  return new Set(stations.map((s) => `${s.diagram ?? ''}\u0000${s.nodeId}`)).size
}

/**
 * The teams of a drawing, in the order they are first met as the drawing is read (the main diagram, then the
 * diagrams inside), each with its colour by that place. A TEAM'S SHAPES are the shapes that take part in a run
 * and are of it by `teamOf`, and any other shape that carries its name itself; a zone is never one of them: it
 * says whose its shapes are. A team that only a zone names is listed with no shape.
 */
export function teamsOf(doc: ArchDocument, graph: FactoryGraph): Teams {
  const stations = readingOrder(doc, [...graph.stations.values()])
  const byKey = new Map<string, Team>()
  for (const station of stations) {
    const own = ownTeam(station)
    if (own === null || byKey.has(teamKey(own))) continue
    byKey.set(teamKey(own), { key: teamKey(own), name: own, color: teamColour(byKey.size), shapes: [], count: 0 })
  }
  const none: Station[] = []
  const isZone = (s: Station) => nodeOf(doc, s.diagram === null ? { node: s.nodeId } : { node: s.nodeId, diagram: s.diagram })?.kind === 'zone'
  const counted = (s: Station, team: TeamOf | null) => takesPart(s) || (team?.from === 'own' && !isZone(s))
  for (const station of stations) {
    const team = teamOf(station, graph)
    if (!counted(station, team)) continue
    if (team === null) none.push(station)
    else byKey.get(team.key)?.shapes.push(station)
  }
  for (const team of byKey.values()) team.count = countDrawn(team.shapes)
  const members = new Map<StationId, Team>()
  for (const team of byKey.values()) for (const s of team.shapes) members.set(s.id, team)
  return { list: [...byKey.values()], of: (station) => members.get(station.id) ?? null, none }
}
