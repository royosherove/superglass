/**
 * The lenses (docs/design/ai-factory-spec.md, 2.7 and 6.1): the one list of them, what a lens reads from the
 * drawing (`readLens`: the groups of the legend, what is lit, its sentences), and what it prints at one shape
 * beside the ring, with a run (`lensBadge`). Pure: no React, no three.js, no store; the stage asks it.
 *
 * The rules a reading stands on are in `rules.ts` (a store, a read, a write, a record) and `people.ts` (where
 * people are asked, who asks them); the readings in `read.ts`; the badges in `badge.ts`.
 */
import { LENS_ABOUT, LENS_NAME } from '../teams/words'
import type { LensInfo } from './types'

export type * from './types'
export { lensBadge, lensBadgeOn } from './badge'
export { askedAt, asksThem, isPerson, servedBy } from './people'
export type { AskedAs } from './people'
export { readLens } from './read'
export {
  isRecord,
  isStore,
  leavesRecord,
  linksInto,
  linksOut,
  otherEnd,
  readsOf,
  RECORD_CONCEPTS,
  recordLinksOf,
  STORE_CONCEPTS,
  takesPart,
  writesOf,
  writesStore,
  WRITTEN_KINDS,
} from './rules'

/** The lenses of 2.7, in that order. */
export const LENSES: readonly LensInfo[] = [
  { id: 'none', name: 'Nothing', about: 'Nothing on the shapes. In Build: the quiet numbers.', needsRun: false },
  { id: 'setup', name: 'Numbers', about: 'Every shape’s numbers as set.', needsRun: false },
  { id: 'by', name: 'Who does the work', about: 'A ring: agents, code, people, systems.', needsRun: false },
  { id: 'memory', name: 'Memory and context', about: 'Stores, and the connectors that read and write them.', needsRun: false },
  { id: 'unattended', name: 'What runs by itself', about: 'A ring: runs by itself, asks a person, a person.', needsRun: false },
  { id: 'record', name: 'What leaves a record', about: 'A ring: what leaves a record, and the records themselves.', needsRun: false },
  { id: 'people', name: 'People', about: 'People, where they are asked, and who asks them.', needsRun: false },
  { id: 'waiting', name: 'Waiting', about: 'The line: how many wait and for how long.', needsRun: true },
  { id: 'load', name: 'How busy', about: 'A ring filled with the share of workers busy.', needsRun: true },
  { id: 'cost', name: 'Cost', about: 'Money and tokens spent there so far.', needsRun: true },
  { id: 'time', name: 'Time', about: 'A bar: the share of the followed work’s time, waiting hatched.', needsRun: true },
  { id: 'outcomes', name: 'Outcomes', about: 'A split bar of how visits ended there.', needsRun: true },
  { id: 'teams', name: LENS_NAME, about: LENS_ABOUT, needsRun: false },
]
