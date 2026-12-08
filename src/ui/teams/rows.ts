import { teamKey, teamName } from '../../factory/teams'
import type { Team } from '../../factory/teams'

/**
 * The rows of the menu "Set the team…", from the drawing's teams and what is typed: the teams whose name holds
 * what is typed; after them a new team by the typed name, where no team is called so; and, while nothing is
 * typed, "No team" last. Pure.
 */
export type TeamMenuRow = { kind: 'team'; team: Team; ticked: boolean } | { kind: 'new'; name: string } | { kind: 'none' }

/** `own`: the keys of the teams the selected shapes carry themselves, one for each shape (null: none). */
export function menuRows(teams: readonly Team[], own: ReadonlyArray<string | null>, typed: string): TeamMenuRow[] {
  const name = teamName(typed)
  if (name === null) return [...teams.map((team) => teamRow(team, own)), { kind: 'none' }]
  const key = teamKey(name)
  const rows: TeamMenuRow[] = teams.filter((team) => team.key.includes(key)).map((team) => teamRow(team, own))
  if (!teams.some((team) => team.key === key)) rows.push({ kind: 'new', name })
  return rows
}

/** A team's row, ticked when every selected shape has it as its own. */
function teamRow(team: Team, own: ReadonlyArray<string | null>): TeamMenuRow {
  return { kind: 'team', team, ticked: own.length > 0 && own.every((key) => key === team.key) }
}
