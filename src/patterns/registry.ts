import { mailboxToReply } from './mailboxToReply'
import { MAIL_PARTS } from './mailParts'
import { PARTS as TICKET_PARTS } from './parts'
import { ticketToProduction } from './ticketToProduction'
import type { Part, Pattern } from './types'

/** Every pattern, in the order the gallery and the doors list them. */
export const PATTERNS: readonly Pattern[] = [ticketToProduction, mailboxToReply]

/** Every part, pattern after pattern in the order of its row: each is a block when it is laid alone. */
export const PARTS: readonly Part[] = [...TICKET_PARTS, ...MAIL_PARTS]

/** The parts that the dialog Insert a block offers: its list has room for these. */
export const OFFERED_PARTS: readonly Part[] = TICKET_PARTS

export { REFERENCES } from './references'
