import { ticketToProduction } from './ticketToProduction'
import type { Pattern } from './types'

/** Every pattern, in the order the gallery and the doors list them. */
export const PATTERNS: readonly Pattern[] = [ticketToProduction]

export { PARTS } from './parts'
export { REFERENCES } from './references'
