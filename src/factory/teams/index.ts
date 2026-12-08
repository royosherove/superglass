/**
 * Teams: a shape belongs to a team (its fact `team`), by ONE rule (`teamOf`), and the connectors between two
 * teams are seen and counted from the drawing alone. Pure: no React, no store, no scene. The lens "Shapes
 * show: Teams" is `teamsLens` (./lens.ts), which `src/factory/lenses/read.ts` asks; the connectors between
 * teams are ./between.ts, the colours ./colours.ts, every sentence ./words.ts; what a run says of the hand-offs
 * between teams is ./run. Here: what the page reads.
 */
export { TEAM_FACT, TEAM_NAME_MOST, teamKey, teamName, teamOf, teamsOf } from './team'
export type { Team, TeamOf, Teams } from './team'
export { giveTeam, renameTeam } from './write'
