import { formatChord } from '../../commands/registry'
import { factoryGraph, stageScope } from '../../factory/runStore'
import { giveTeam, renameTeam, teamKey, teamName, teamOf, teamsOf } from '../../factory/teams'
import type { Team, TeamOf, Teams } from '../../factory/teams'
import { givenSays, renamedSays, takesBack } from '../../factory/teams/words'
import type { Given } from '../../factory/teams/words'
import type { ArchDocument, ID, StationId } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { legendTitle } from '../factory/legendContent'
import { graphAsDrawn } from '../lineCard/graphAsDrawn'

/**
 * What the menu "Set the team…" and the row "Team" do and read. Every change is ONE step of Undo and says in
 * a message what it did and which key takes it back.
 */

/** The teams of the drawing on the stage. */
export function teamsNow(): Teams {
  return teamsOf(useDoc.getState().doc, factoryGraph())
}

/** A shape of the open diagram as the graph names it. */
function stationId(id: ID): StationId {
  const scope = stageScope()
  return scope === '' ? id : `${scope}/${id}`
}

/** The team of a shape or zone of the open diagram, and from where it has it; null with none. */
export function teamOfShape(id: ID): TeamOf | null {
  const graph = factoryGraph()
  const station = graph.stations.get(stationId(id))
  return station ? teamOf(station, graph) : null
}

/** The name a shape or zone of the drawing is called by in a sentence: the one that the stage draws. */
export function nameOfStation(id: StationId): string {
  return graphAsDrawn(factoryGraph()).stations.get(id)?.label ?? ''
}

/** The one zone that is selected alone, if that is what is selected. */
function zoneAlone(doc: ArchDocument, ids: readonly ID[]): ID | null {
  return ids.length === 1 && doc.nodes[ids[0]]?.kind === 'zone' ? ids[0] : null
}

/** How many shapes have their team from this zone, in the drawing as it stands. */
function takenFrom(zone: ID): number {
  const graph = factoryGraph()
  const by = stationId(zone)
  return teamsNow().list.reduce((sum, team) => sum + team.shapes.filter((s) => teamOf(s, graph)?.from === 'zone' && teamOf(s, graph)?.by === by).length, 0)
}

const undoKey = (): string => formatChord('Mod+Z')

/**
 * Gives the selected shapes and zones a team, or none (null), in one step. Where the open view shows nothing
 * on its shapes, it shows the teams from now on, and the message says so.
 */
export function setTeamOf(ids: readonly ID[], name: string | null): void {
  const store = useDoc.getState()
  const zone = zoneAlone(store.doc, ids)
  // The shapes in a zone are counted while the zone carries its team: before it is taken away, after it is given.
  const before = zone !== null && name === null ? takenFrom(zone) : 0
  store.apply((draft) => giveTeam(draft, ids, name))
  const given: Given = zone === null ? { shapes: ids.length } : { zone: nameOfStation(stationId(zone)), inside: name === null ? before : takenFrom(zone) }
  const ui = useUI.getState()
  const turned = ui.lens[ui.factoryView] === 'none'
  if (turned) ui.setLens('teams')
  ui.toast([givenSays(given, name), takesBack(undoKey()), ...(turned ? [`${legendTitle('teams')}.`] : [])].join(' '))
}

/**
 * Renames a team on every shape and zone of every diagram, in one step. The name of another team joins the
 * two under that team's spelling. A name that is none, or the team's own, changes nothing.
 */
export function renameEverywhere(team: Team, typed: string): void {
  const name = teamName(typed)
  if (name === null || name === team.name) return
  const other = teamsNow().list.find((one) => one.key === teamKey(name) && one.key !== team.key)
  const to = other?.name ?? name
  useDoc.getState().apply((draft) => renameTeam(draft, team.name, to))
  useUI.getState().toast(`${renamedSays(team.name, to, team.count, other !== undefined)} ${takesBack(undoKey())}`)
}
