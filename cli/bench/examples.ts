import type { ArchDocument } from '../../src/model/types'
import { reviewBottleneck } from '../../src/samples/factory/reviewBottleneck'
import { ticketToPullRequest } from '../../src/samples/factory/ticketToPullRequest'
import { aiSoftwareFactory } from '../../src/samples/softwareFactory'

/**
 * The examples the bench makes its copies of. No route of the server knows the examples (they live in the
 * page's code), so the bench builds each itself: by name, and only the ones its asks need.
 */
export const EXAMPLES = {
  'ticket-to-pull-request': ticketToPullRequest,
  'review-bottleneck': reviewBottleneck,
  'ai-software-factory': aiSoftwareFactory,
} as const satisfies Record<string, () => ArchDocument>

export type ExampleId = keyof typeof EXAMPLES

export const EXAMPLE_IDS = Object.keys(EXAMPLES) as ExampleId[]
