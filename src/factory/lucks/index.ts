/**
 * Many lucks at once (the feature "lucks"): the pure face. One luck as a summary,
 * many runs one at a time, the count of many, the one order of lucks, and what is said of a count. Pure: no
 * React, no store, no worker, so `src/api`, the server and the other pure folders import this file and no other
 * of the folder. The page's half (the store, the worker's client) is `live.ts`, which nothing pure may import.
 */
export { LUCKS } from './types'
export type * from './types'
export { summaryFrom, summaryOf } from './one'
export { countRuns, SLICE_EVENTS } from './work'
export type { CountHow } from './work'
export { bestOf, groupOf, LUCK_GROUPS, luckOf, mostCommon, PAIR_SAME, pairOf, standingOf, tallyDigest, tallyOf, typicalOf, worseFirst, worstOf } from './tally'
export { lucksText, MIXED_TIP, namerOf, NO_LUCK, NO_LUCK_IN_A_TOUR, sayCameTo, sayFilling, sayLucks, sayLucksTip, sayMet, sayMixed, sayMixedOnCard, sayNoLuck, sayOrder, sayPair, sayRunOfThose, saySample, saySpread, sayStanding, sayWhyNot } from './say'
export type { LucksTextInput, Namer, SpreadRow } from './say'
