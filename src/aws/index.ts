/**
 * Live events from AWS, the binding and the one rule (docs/live-aws.md). Pure: the model and this folder, and of
 * the page's flow two names (hop.ts). Nothing here calls AWS.
 *
 *   STANDS_FOR_FACT, readBinding, bindingsOf   what a shape stands for: one fact
 *   keysOf, seenOfSpan                         the names of a thing, and one thing an account said
 *   boundMap, route                            THE ONE RULE: a shape, a hop, or off the drawing
 *   hopOn, wornBy                              the connector that carries a hop; the shown shape that wears a hidden one
 *   sureMatches                                what may be bound with no guess
 *   standsForLines, standsForKept              what the row and the sign say of a shape's fact
 *   stampedOtlp, stampWords, otlpOfFlat        a recorded stream, stamped by the bindings for the trace reader
 */
export { bindingsOf, NAMED, readBinding, STANDS_FOR_FACT, whyNotBound } from './binding'
export type { Binding } from './binding'
export { FIXTURE_PATH, recordedRequestText, socketStillOpen } from './fixture'
export { hopOn } from './hop'
export type { HopOn } from './hop'
export { keysOf } from './keys'
export { boundMap, route } from './route'
export type { BoundMap, Routed } from './route'
export { standsForKept, standsForLines, standsForShown } from './said'
export { seenOfSpan } from './seen'
export type { Names, Seen } from './seen'
export { wornBy } from './shown'
export type { TabView } from './shown'
export { NO_SHAPE, otlpOfFlat, stampedOtlp, stampWords } from './spans'
export { sureMatches } from './sure'
export type { SureMatch, Thing } from './sure'
export { DEMO_STACK, NOT_TRACED, ROW } from './words'
