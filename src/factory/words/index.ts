/**
 * How things are said in the AI factory interface (docs/design/ai-factory-spec.md, 15.3): every time, sum of
 * money, count, name of a piece of work and difference on screen goes through here, so that nothing reads two
 * ways on one screen. Pure: no React, no stores; the server imports it.
 */
export * from './format'
export * from './headline'
export * from './delta'
export * from './setup'
export * from './parse'
export * from './rate'
export * from './reading'
export * from './names'
export * from './away'
export * from './lucks'
export * from './shellNames'
export * from './loadTitles'
export * from './callWaits'
export * from './simulated'
