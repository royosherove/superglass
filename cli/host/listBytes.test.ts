import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { ArchClient } from '../client'
import { EXIT } from '../errors'
import { LIST_WAIT_SECONDS } from './checks'
import type { AgentList, Check, Report } from './checks'
import { doctorReport, MOST_LISTED, reportWithAgents } from './look'
import { answersBy, farServer, withoutEnd } from './testing'
import type { FarServer } from './testing'
import { tryAgent } from './tryAgent'
import { doctorWords } from './words'

/** The list of agents and the third question of `start` and `doctor` to a server that sends without end: reading stops at the most bytes of such an answer. */

/** A wait that no row reaches: what ends a question here is the most bytes that are read. */
const LONG = 20_000
/** The bound of a row: a question that does not end fails its row here. */
const ROW = { timeout: 4_000 }

const LIST = 'GET /api/agent/harnesses'
const CONNECT = 'GET /api/connect'
const FLOOD = withoutEnd['a body as fast as it is taken']
const agentsWith = (note: string): object => ({ default: 'drafter', trial: true, harnesses: [{ id: 'drafter', name: 'Drafting agent', installed: true, note }] })

let here: string
let far: FarServer | undefined

beforeAll(async () => {
  here = await mkdtemp(path.join(tmpdir(), 'cli-list-bytes-'))
})

afterEach(async () => {
  await far?.close()
  far = undefined
})

/** A stand-in that answers its health, naming `workspace`, and every other question as `answers` says. */
async function standIn(answers: Record<string, unknown>, workspace = '/srv/superglass/no-such-folder-here'): Promise<{ far: FarServer; client: ArchClient }> {
  far = await farServer(answersBy({ 'GET /api/health': { ok: true, name: 'arch3d', api: 1, workspace, diagrams: 7, app: true }, ...answers }))
  return { far, client: new ArchClient(far.url) }
}

const check = (report: Report, id: string): Check | undefined => report.checks.find((candidate) => candidate.id === id)
const count = (asked: readonly string[], request: string): number => asked.filter((one) => one === request).length
const posts = (asked: readonly string[]): number => asked.filter((one) => one.startsWith('POST ')).length

describe('a list of agents that is sent without end, as fast as it is taken', () => {
  it('is read to its most bytes and no further: the line of a list that did not come, asked once, the connection closed', ROW, async () => {
    const { far, client } = await standIn({ [LIST]: FLOOD })
    const report = await doctorReport(client, {}, undefined, LONG)
    expect(check(report, 'agent')).toEqual({ id: 'agent', status: '?', says: doctorWords.agentsLate(LIST_WAIT_SECONDS) })
    expect(report.exit).toBe(EXIT.ok)
    expect(count(far.asked, LIST)).toBe(1)
    await expect.poll(far.closed).toBe(1)
  })

  it('asks no trial, and hands start no list', ROW, async () => {
    const { far, client } = await standIn({ [LIST]: FLOOD })
    const { report, agents } = await reportWithAgents(client, {}, (running: boolean, list: AgentList | null) => tryAgent(client, running, list, () => undefined, LONG), LONG)
    expect(check(report, 'trial')?.says).toBe(doctorWords.trialListLate(LIST_WAIT_SECONDS))
    expect(agents).toBeNull()
    expect([posts(far.asked), count(far.asked, LIST)]).toEqual([0, 1])
  })
})

describe('a third answer that is sent without end, as fast as it is taken', () => {
  it('is read to its most bytes and no further: the report says what it says of a server that does not say', ROW, async () => {
    const { far, client } = await standIn({ [LIST]: agentsWith('ready'), [CONNECT]: FLOOD }, here)
    const report = await doctorReport(client, {}, undefined, LONG)
    expect(report.here).toBe(true)
    expect(check(report, 'tabs')).toBeUndefined()
    expect(report.reach).toBe(doctorWords.reachedHere)
    expect(count(far.asked, CONNECT)).toBe(1)
    await expect.poll(far.closed).toBe(1)
  })
})

describe('an honest list', () => {
  it('of three quarters of the most bytes is read whole', ROW, async () => {
    const { far, client } = await standIn({ [LIST]: agentsWith('n'.repeat((MOST_LISTED * 3) / 4)) })
    const report = await doctorReport(client, {}, undefined, LONG)
    expect(check(report, 'agent:drafter')?.status).toBe('ok')
    expect(far.closed()).toBe(0)
  })

  it('has room for a hundred agents with every text at its longest, each letter written by its number', () => {
    const longestAgent = 6 * (60 + 60 + 1_033 + 60)
    const longestSentence = 6 * 67_534
    expect(MOST_LISTED).toBeGreaterThan(3 * (100 * longestAgent + longestSentence))
  })
})
