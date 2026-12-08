import type { SetupCause } from '../../src/api/agentSetup'
import { NAME } from '../../src/name.mjs'

/**
 * THE ONE TABLE of what the words of an agent that failed mean: the words looked for, in lower case, and the
 * cause they name (`SETUP_CAUSES`). The first row that is found wins, so a row whose words can stand inside
 * another row's sentence comes first.
 *
 * Every row says where its words are from: `read` (in a real program's output or text, or in this server's
 * own sentence, with where) or `assumed` (written from memory: nobody here has seen the program say it). Words
 * no row knows are `unknown` and are shown as they are: never a guess. A turn that ran over its time or that
 * the closing server stopped is known by the sentence the server ends it with.
 */
export interface CauseRow {
  cause: SetupCause
  words: string[]
  from: 'read' | 'assumed'
  where: string
}

const AWS_FROM_MEMORY = 'Amazon Bedrock\'s refusals, written from memory (26 November 2026)'

/** Words as the table is searched: in lower case, with a straight apostrophe. */
const asSearched = (words: string): string => words.toLowerCase().replace(/[‘’]/g, "'")

/**
 * What this server says of the agent's tools, as far as the table reads it: each printer says its sentence
 * from here (index.ts, `prepare`; streams.ts), and the table searches for the same words.
 */
export const TOOLS_NOT_BUILT = `the ${NAME.display} tools for the agent have not been built`
export const TOOLS_NOT_STARTED = `The ${NAME.display} tools did not start for the agent`

export const CAUSE_ROWS: CauseRow[] = [
  { cause: 'tools-not-built', words: [asSearched(TOOLS_NOT_BUILT)], from: 'read', where: 'this server\'s own sentence (index.ts, `prepare`)' },
  { cause: 'tools-not-connected', words: [asSearched(TOOLS_NOT_STARTED)], from: 'read', where: 'this server\'s own sentence (streams.ts, Claude Code\'s `system/init`)' },
  { cause: 'timeout', words: ['the agent was stopped: it took longer than'], from: 'read', where: 'this server\'s own sentence (index.ts, a turn that ran over its time)' },
  { cause: 'stopped', words: ['the server was shut down, so the agent was stopped'], from: 'read', where: 'this server\'s own sentence (index.ts, a turn the closing server stopped)' },
  { cause: 'signed-out', words: ['not logged in'], from: 'read', where: 'Claude Code 2.1.332, the text of `claude auth status`; Kiro CLI 3.5, `kiro-cli whoami`' },
  { cause: 'signed-out', words: ['please run /login'], from: 'assumed', where: 'Claude Code, a turn with nobody signed in' },
  { cause: 'key-refused', words: ['invalid api key', 'invalid x-api-key', 'authentication_error', 'incorrect api key'], from: 'assumed', where: 'the providers\' answers to a key they do not know' },
  { cause: 'no-key', words: ['api key not found', 'no api key', 'missing api key'], from: 'assumed', where: 'a program started with no key and no login' },
  { cause: 'denied-by-organization', words: ['explicit deny'], from: 'assumed', where: AWS_FROM_MEMORY },
  { cause: 'not-allowed', words: ['is not authorized to perform: bedrock:'], from: 'assumed', where: AWS_FROM_MEMORY },
  { cause: 'no-model-access', words: ["don't have access to the model", 'use case details'], from: 'assumed', where: `${AWS_FROM_MEMORY}: its two sentences on model access are one cause` },
  { cause: 'needs-profile', words: ['on-demand throughput', 'inference profile'], from: 'assumed', where: AWS_FROM_MEMORY },
  { cause: 'throttled', words: ['throttlingexception', 'too many requests', 'rate limit'], from: 'assumed', where: AWS_FROM_MEMORY },
  { cause: 'no-credentials', words: ['could not load credentials', 'unable to locate credentials', 'credentialsprovidererror'], from: 'assumed', where: AWS_FROM_MEMORY },
  { cause: 'no-network', words: ['enotfound', 'econnrefused', 'eai_again', 'getaddrinfo', 'could not resolve host', 'fetch failed', 'network error'], from: 'assumed', where: 'Node\'s and curl\'s words for a host that cannot be reached' },
]

/** The place in the table of the first row whose words are found: the table's length where none is. */
function rowOf(words: string): number {
  const said = asSearched(words)
  const row = CAUSE_ROWS.findIndex((item) => item.words.some((word) => said.includes(word)))
  return row < 0 ? CAUSE_ROWS.length : row
}

const causeAt = (row: number): SetupCause => CAUSE_ROWS[row]?.cause ?? 'unknown'

/** The cause the words of a failure name: the first row whose words are found, else `unknown`. */
export function causeOf(words: string): SetupCause {
  return causeAt(rowOf(words))
}

const LONGEST_WORDS = Math.max(...CAUSE_ROWS.flatMap((row) => row.words.map((word) => word.length)))

/**
 * `causeOf` for words that arrive in pieces and are too many to keep whole (what a program writes to standard
 * error): the cause is named from all of them, also from what a cut of the kept text has let go.
 */
export function causeOfPieces(): { push: (piece: string) => void; cause: (besides?: string) => SetupCause } {
  let first = CAUSE_ROWS.length
  /** The end of what came so far: a row's words may be cut across two pieces. */
  let end = ''
  return {
    push(piece) {
      const words = end + piece
      first = Math.min(first, rowOf(words))
      end = words.slice(-(LONGEST_WORDS - 1))
    },
    /** The cause of everything pushed, read together with `besides`: what the program said elsewhere. */
    cause: (besides = '') => causeAt(Math.min(first, rowOf(besides))),
  }
}
