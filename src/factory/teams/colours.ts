import type { Color } from '../../model/types'

/**
 * The colours of the lens "Teams": ten for the teams that have a row of the legend, one for every team after
 * the tenth, one for the connectors between two teams, and slate for the shapes with no team. No two are near
 * each other, nor near the stage's dark and light paper, nor near the colour of a selected shape on either
 * (`colours.test.ts` measures them and pins the least difference).
 */
export const TEAM_COLOURS: readonly Color[] = ['#2fc55e', '#8f7df2', '#ff7eb6', '#19b5c9', '#a8c81c', '#d946ef', '#a0522d', '#f0a58f', '#0b7d6e', '#6d28d9']

/** The one colour of the teams that have no row of their own. */
export const MORE_TEAMS_COLOUR: Color = '#e6e08a'

/** A connector between two teams: strong, and no team's. */
export const BETWEEN_COLOUR: Color = '#ff2b2b'

/** A shape with no team yet: the slate of what a lens reads as "the rest" (the systems of "Who does the work"). */
export const NO_TEAM_COLOUR: Color = '#8a94a6'

/** The colour of the team at a place of the drawing's order, the first at 0. */
export function teamColour(place: number): Color {
  return TEAM_COLOURS[place] ?? MORE_TEAMS_COLOUR
}
