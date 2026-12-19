/**
 * The AI factory engine: a pure, seeded module that reads a document and a scenario and returns the record of a
 * run (docs/design/ai-factory-core.md, section 3). No three.js, no React, no DOM, no clock: it runs in the
 * browser and in Node alike.
 */
export { checkScenario, readFactory } from './graph'
// What a connector says of a shape inside (`EdgeEnd.inside`): who hands work on, makes a call or holds a unit,
// where a connector leads, and what a shape uses. Every reader asks these, never `link.from` and `station.uses`.
// And whether an outcome says no, with the first of a shape's outcomes that does: every reader asks these too,
// never an outcome's tone.
export { comesFrom, goesTo, usesOf } from './graph'
export { firstNo, saysNo } from './problems'
export { checkRun, compareTotals, measure, MEASURES, stationsOf, summarize, totalsOf } from './measures'
// What the readers of a record ask with the scenario's changes in force (the hours, the workers and the budget of
// a shape at a moment, and how many it gathers into one), and the engine's own readings of what work waits for.
export { budgetAt, gathersAt, hoursAt, lenderOf, officeOpenAt, openCost, openSeconds, opensAt, shiftsOf, workersAt } from './measures'
export type { RunCame, Shift } from './measures'
export { insideLeftOut } from './bound'
export { spanName, TRACE_NAMES } from './names'
export { countPlaced } from './placed'
export { PROBLEM_TITLES } from './problems'
export { readRun } from './reader'
export { ENGINE_LIMITS, simulate, SINGLE_LAPS, startSimulation } from './simulate'
export { isSingle } from './simulate'
export { ENGINE_VERSION } from './types'
export type * from './types'
export { leadEnters, toldAt, waysOn } from './ways'
