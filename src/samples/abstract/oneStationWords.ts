import type { PhaseSpec } from '../builder'
import { NAMES_AS_OF } from './products'
import type { Way } from './products'

/** The words of "One station, filled two ways" that are its own: its phases, its two stations and its rows of products. */

/** The first phase holds the design alone; each later one is a way to fill the three slots. */
export const PHASES: readonly PhaseSpec[] = [
  { key: 'design', name: 'Design', about: 'One station, its two neighbours and the three things it needs, drawn as slots: no product is named yet.' },
  { key: 'picked', name: 'As services', about: 'Each of the three slots is filled with a single-purpose service: examples, not recommendations.' },
  { key: 'laptop', name: 'On a laptop', about: 'The same three slots, now filled with tools that run on a laptop or on one machine: examples, not recommendations.' },
]

export const BUILD_SAYS =
  'An approved spec comes in; a change on a branch leaves, with a record of every step. An agent does the work inside a limit of time and money; after three failed tries a person takes over. Without the limits a task that cannot be done is retried forever. It needs a coding agent, a sandbox to run in and a model to think with.'

export const VERIFY_SAYS =
  'A change on a branch comes in; a verdict leaves, with its evidence: test results, logs, screenshots. The checks belong to the factory, so the agent that wrote the change cannot weaken them. Without this station the first to test a change are its users.'

/** What each row of products says: how it fills the slots, that its products are examples that were not tried together, and the day of their names. */
export const ROW_SAYS = {
  picked: `One way to fill the three slots: each with a single-purpose service. Each product is an example of what can fill its slot, not a recommendation, and the three were not tried together for this drawing. ${NAMES_AS_OF}`,
  laptop: `Another way to fill the same three slots: tools that run on a laptop or on one machine. The slots did not change; only what fills them did. Each product is an example, not a recommendation, and the three were not tried together for this drawing. ${NAMES_AS_OF}`,
} as const satisfies Partial<Record<Way, string>>
