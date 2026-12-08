import { describe, expect, it } from 'vitest'
import { SETUP_CAUSES } from '../../src/api/agentSetup'
import { causeOf, causeOfPieces, CAUSE_ROWS } from './causes'

describe('the table of what a failure\'s words mean', () => {
  it('names only causes of the list, in lower-case words, and says where each row is from', () => {
    for (const row of CAUSE_ROWS) {
      expect(SETUP_CAUSES).toContain(row.cause)
      expect(row.where).not.toBe('')
      for (const word of row.words) expect(word).toBe(word.toLowerCase())
    }
  })

  it('marks every row about Amazon Bedrock as assumed: nobody here has seen AWS say it', () => {
    const aws = ['no-credentials', 'not-allowed', 'no-model-access', 'needs-profile', 'throttled', 'denied-by-organization']
    for (const row of CAUSE_ROWS.filter((item) => aws.includes(item.cause))) expect(row.from, row.cause).toBe('assumed')
    expect(CAUSE_ROWS.filter((row) => row.from === 'read').map((row) => row.cause)).toEqual(['tools-not-built', 'tools-not-connected', 'timeout', 'stopped', 'signed-out'])
  })

  it.each([
    ['Not logged in. Run claude auth login to authenticate.', 'signed-out'],
    ['Invalid API key', 'key-refused'],
    ['User: arn:aws:sts::(account):assumed-role/app is not authorized to perform: bedrock:InvokeModel on resource: x', 'not-allowed'],
    ['is not authorized to perform: bedrock:InvokeModel with an explicit deny in a service control policy', 'denied-by-organization'],
    ['You don’t have access to the model with the specified model ID.', 'no-model-access'],
    ['Invocation of model ID x with on-demand throughput isn’t supported.', 'needs-profile'],
    ['ThrottlingException: Too many requests', 'throttled'],
    ['Could not load credentials from any providers', 'no-credentials'],
    ['getaddrinfo ENOTFOUND bedrock-runtime.us-east-1.amazonaws.com', 'no-network'],
    ['the Superglass tools for the agent have not been built. Run "npm run build"', 'tools-not-built'],
    ['The Superglass tools did not start for the agent (failed)', 'tools-not-connected'],
    ['The agent was stopped: it took longer than 10 minutes, which is as long as one turn may take.', 'timeout'],
    ['The server was shut down, so the agent was stopped.', 'stopped'],
    ['The agent was stopped: it wrote more than this server accepts in one turn (8 MB).', 'unknown'],
  ])('reads "%s" as %s', (words, cause) => {
    expect(causeOf(words)).toBe(cause)
  })

  it('never guesses: words no row knows are unknown', () => {
    expect(causeOf('Segmentation fault')).toBe('unknown')
    expect(causeOf('')).toBe('unknown')
  })
})

describe('the cause of words that arrive in pieces', () => {
  const named = (pieces: string[], besides?: string) => {
    const watch = causeOfPieces()
    for (const piece of pieces) watch.push(piece)
    return watch.cause(besides)
  }

  it('is the cause of the whole, also where a row\'s words are cut across two pieces', () => {
    expect(named(['Error: Invalid API', ' key was sent'])).toBe('key-refused')
    expect(named(['Inv', 'alid ', 'API k', 'ey'])).toBe('key-refused')
  })

  it('is named from everything that came, however much followed', () => {
    expect(named(['Not logged in\n', ...Array.from({ length: 50 }, () => 'y'.repeat(1000))])).toBe('signed-out')
  })

  it('is the first row of the table that is found, whichever came first, and reads what was said elsewhere with it', () => {
    expect(named(['rate limit', ' and then: not logged in'])).toBe(causeOf('rate limit and then: not logged in'))
    expect(named(['fetch failed'], 'Invalid API key')).toBe('key-refused')
    expect(named([], 'Not logged in')).toBe('signed-out')
  })

  it('never guesses: pieces no row knows are unknown', () => {
    expect(named(['Segmentation', ' fault'])).toBe('unknown')
    expect(named([])).toBe('unknown')
  })
})
