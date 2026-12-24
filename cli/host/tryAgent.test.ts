import { createServer } from 'node:http'
import type { IncomingMessage, Server, ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'
import { afterEach, describe, expect, it } from 'vitest'
import { SETUP_CAUSES } from '../../src/api/agentSetup'
import { AnswerTooLong, ArchClient } from '../client'
import type { AgentList } from './checks'
import { agentToTry, MOST_ANSWER, readTrial, tryAgent } from './tryAgent'
import { doctorWords } from './words'

/** The reading of what a server answers to a trial of an agent, and the two bounds of the one request. */

const ASKED = 'drafter'
const LIST: AgentList = { first: ASKED, trial: true, agents: [{ id: 'sketcher', name: 'Sketching agent', installed: true }, { id: ASKED, name: 'Drafting agent', installed: true }] }

describe('the answer to a trial', () => {
  it.each(['answers', 'not-installed', 'signed-out', 'timed-out'] as const)('is the kind %s alone, whatever stands beside it', (kind) => {
    expect(readTrial(ASKED, 200, { harness: ASKED, kind, cause: 'key-refused', line: 'words', more: 1 })).toEqual({ kind })
  })

  it('keeps a cause beside refused and fault, and a line beside fault alone', () => {
    expect(readTrial(ASKED, 200, { harness: ASKED, kind: 'refused', cause: 'key-refused', line: 'words' })).toEqual({ kind: 'refused', cause: 'key-refused' })
    expect(readTrial(ASKED, 200, { harness: ASKED, kind: 'fault', cause: 'unknown', line: 'words' })).toEqual({ kind: 'fault', cause: 'unknown', line: 'words' })
    expect(readTrial(ASKED, 200, { harness: ASKED, kind: 'fault' })).toEqual({ kind: 'fault' })
  })

  it('quotes a cause that is no word of the list, forty letters at the most', () => {
    expect(readTrial(ASKED, 200, { harness: ASKED, kind: 'refused', cause: 'x'.repeat(5000) })).toEqual({ kind: 'refused', cause: 'x'.repeat(40) })
    expect(readTrial(ASKED, 200, { harness: ASKED, kind: 'refused', cause: 'constructor' })).toEqual({ kind: 'refused', cause: 'constructor' })
    expect(readTrial(ASKED, 200, { harness: ASKED, kind: 'refused', cause: null })).toEqual({ kind: 'refused', cause: 'null' })
  })

  it.each([
    ['no object', null],
    ['a text', 'answers'],
    ['a kind that every object has', { harness: ASKED, kind: 'constructor' }],
    ['the id of another agent', { harness: 'sketcher', kind: 'answers' }],
    ['no id', { kind: 'answers' }],
  ])('is not read where it is %s', (_, body) => {
    expect(readTrial(ASKED, 200, body)).toEqual({ kind: 'not-asked', why: 'unread' })
  })

  it.each([
    [1, 1],
    [3600, 3600],
    [0, undefined],
    [3601, undefined],
    [2.5, undefined],
    ['9', undefined],
  ])('says the seconds of a rest only where they are a whole number of 1 to 3600: %s', (seconds, read) => {
    expect(readTrial(ASKED, 429, { code: 'trial-resting', seconds })).toEqual({ kind: 'not-asked', why: 'resting', seconds: read })
  })

  it('reads a refusal by its code or its status, never by its sentence', () => {
    expect(readTrial(ASKED, 409, { code: 'trial-running' })).toEqual({ kind: 'not-asked', why: 'running' })
    expect(readTrial(ASKED, 409, { error: 'trial-running' })).toEqual({ kind: 'not-asked', why: 'status', status: 409 })
    expect(readTrial(ASKED, 400, { code: 'unknown-harness' })).toEqual({ kind: 'not-asked', why: 'unknown-agent' })
    expect(readTrial(ASKED, 500, { harness: ASKED, kind: 'answers' })).toEqual({ kind: 'not-asked', why: 'status', status: 500 })
  })
})

describe('the words of a cause', () => {
  it.each(SETUP_CAUSES.filter((cause) => cause !== 'unknown'))('has everyday words for the cause %s of setting an agent up', (cause) => {
    const refused = doctorWords.trialRefused('The agent', cause)
    expect(refused).not.toContain('names the cause')
    expect(doctorWords.trialFault('The agent', cause)).toContain(refused.slice('The agent does not answer: '.length, -1))
  })

  it('says of a cause that is not known only that the agent was refused, or that its program failed', () => {
    expect(doctorWords.trialRefused('The agent', 'unknown')).toBe('The agent does not answer: it was refused.')
    expect(doctorWords.trialRefused('The agent')).toBe('The agent does not answer: it was refused.')
    expect(doctorWords.trialFault('The agent', 'unknown')).toBe('The agent does not answer: its program failed.')
  })
})

describe('the agent that is tried', () => {
  it('is the one that the list names as its default, not the first of the list', () => {
    expect(agentToTry(true, LIST)).toEqual({ id: ASKED, name: 'Drafting agent' })
  })

  it('is none where no server answers, where the list is not said, where it does not say the word, or where its default is none of its agents', () => {
    expect(agentToTry(false, LIST)).toBe('no-server')
    expect(agentToTry(true, null)).toBe('not-said')
    expect(agentToTry(true, { first: LIST.first, agents: LIST.agents })).toBe('cannot')
    expect(agentToTry(true, { ...LIST, first: 'nobody' })).toBe('no-agent')
  })
})

describe('the bounds of the one request', () => {
  let far: Server | undefined
  afterEach(() => void far?.close())

  /** A server that answers a POST as `answer` does and counts the connections that were closed under it. */
  async function farServer(answer: (req: IncomingMessage, res: ServerResponse) => void): Promise<{ client: ArchClient; closed: () => number; posts: () => number }> {
    let closed = 0
    let posts = 0
    far = createServer((req, res) => {
      posts += 1
      res.on('close', () => {
        if (!res.writableEnded) closed += 1
      })
      answer(req, res)
    })
    const listening = far
    await new Promise<void>((resolve) => listening.listen(0, '127.0.0.1', resolve))
    return { client: new ArchClient(`http://127.0.0.1:${(listening.address() as AddressInfo).port}`), closed: () => closed, posts: () => posts }
  }

  const tried = (client: ArchClient) => tryAgent(client, true, LIST, () => undefined, 300)

  it('closes the connection of an answer that never comes when its wait runs out, and has asked once', async () => {
    const { client, closed, posts } = await farServer(() => undefined)
    expect(await tried(client)).toEqual({ agent: { id: ASKED, name: 'Drafting agent' }, kind: 'not-asked', why: 'silent' })
    await expect.poll(closed).toBe(1)
    expect(posts()).toBe(1)
  })

  it('closes the connection of an answer that comes a letter at a time without end', async () => {
    const { client, closed, posts } = await farServer((_, res) => {
      res.writeHead(200, { 'Content-Type': 'application/json' })
      const drip = setInterval(() => res.write(' '), 10)
      res.on('close', () => clearInterval(drip))
    })
    expect((await tried(client)).kind).toBe('not-asked')
    await expect.poll(closed).toBe(1)
    expect(posts()).toBe(1)
  })

  it('stops reading an answer of 5,000,000 letters at its bound', async () => {
    const { client } = await farServer((_, res) => void res.writeHead(200, { 'Content-Type': 'application/json' }).end('x'.repeat(5_000_000)))
    const stopped = await client.trial(ASKED, { signal: AbortSignal.timeout(20_000), most: MOST_ANSWER }).catch((error: unknown) => error)
    expect(stopped).toBeInstanceOf(AnswerTooLong)
    // Reading stops with the piece that crosses the bound: one piece of a socket is 65,536 bytes at the most.
    expect((stopped as AnswerTooLong).read).toBeGreaterThan(MOST_ANSWER)
    expect((stopped as AnswerTooLong).read).toBeLessThanOrEqual(MOST_ANSWER + 65_536)
    expect(await tryAgent(client, true, LIST, () => undefined)).toMatchObject({ kind: 'not-asked', why: 'unread' })
  })
})
