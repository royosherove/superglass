import type { IncomingMessage, ServerResponse } from 'node:http'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { ArchClient } from '../client'
import { EXIT } from '../errors'
import { LIST_WAIT_SECONDS } from './checks'
import type { AgentList, Check, Report } from './checks'
import { doctorReport, reportWithAgents } from './look'
import { answersBy, farServer, withoutEnd } from './testing'
import type { FarServer } from './testing'
import { tryAgent } from './tryAgent'
import { doctorWords } from './words'

/** The second and the third question of `start` and `doctor` to a server that answers its health and then says no more: each wait ends by itself. */

let root: string
let far: FarServer | undefined

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'arch3d-cli-agents-late-'))
})

afterEach(async () => {
  await far?.close()
  far = undefined
})

afterAll(async () => {
  await rm(root, { recursive: true, force: true })
})

/** The wait that a row hands the function that asks, in thousandths of a second. */
const SHORT = 300
/** A wait that no honest answer of a row reaches. */
const LONG = 20_000

const LIST = 'GET /api/agent/harnesses'
const CONNECT = 'GET /api/connect'
const AGENTS = { default: 'drafter', trial: true, harnesses: [{ id: 'drafter', name: 'Drafting agent', installed: true }] }

const never = withoutEnd.nothing
const drips = withoutEnd['a body one blank at a time']

/** A stand-in that answers its health, naming `workspace`, and every other question as `answers` says. */
async function standIn(answers: Record<string, unknown>, workspace = '/srv/superglass/no-such-folder-here'): Promise<{ far: FarServer; client: ArchClient }> {
  far = await farServer(answersBy({ 'GET /api/health': { ok: true, name: 'arch3d', api: 1, workspace, diagrams: 7, app: true }, ...answers }))
  return { far, client: new ArchClient(far.url) }
}

const check = (report: Report, id: string): Check | undefined => report.checks.find((candidate) => candidate.id === id)
const count = (asked: readonly string[], request: string): number => asked.filter((one) => one === request).length
const posts = (asked: readonly string[]): number => asked.filter((one) => one.startsWith('POST ')).length

describe('a list of agents that does not come', () => {
  it.each([
    ['never answers', never],
    ['sends one blank at a time without end', drips],
  ])('ends the wait where the server %s: the report comes with one plain line, asked once, the connection closed', async (_, answer) => {
    const { far, client } = await standIn({ [LIST]: answer })
    const report = await doctorReport(client, {}, undefined, SHORT)
    expect(check(report, 'agent')).toEqual({ id: 'agent', status: '?', says: doctorWords.agentsLate(LIST_WAIT_SECONDS) })
    expect(report.checks.filter(({ id }) => id.startsWith('agent'))).toHaveLength(1)
    expect(report.exit).toBe(EXIT.ok)
    expect(count(far.asked, LIST)).toBe(1)
    await expect.poll(far.closed).toBe(1)
  })

  it.each([
    ['never answers', never],
    ['sends one blank at a time without end', drips],
  ])('asks no trial where the server %s, and the line of the trial says why', async (_, answer) => {
    const { far, client } = await standIn({ [LIST]: answer })
    const said: string[] = []
    const report = await doctorReport(client, {}, (running: boolean, agents: AgentList | null) => tryAgent(client, running, agents, ({ name }) => void said.push(name)), SHORT)
    expect(check(report, 'trial')).toEqual({ id: 'trial', status: '?', says: doctorWords.trialListLate(LIST_WAIT_SECONDS) })
    expect(report.trial).toEqual({ kind: 'not-asked' })
    expect(report.exit).toBe(EXIT.unavailable)
    expect([posts(far.asked), said.length, count(far.asked, LIST)]).toEqual([0, 0, 1])
    await expect.poll(far.closed).toBe(1)
  })

  it('hands start a report and no list, as start asks for both', async () => {
    const { far, client } = await standIn({ [LIST]: never })
    const { report, agents } = await reportWithAgents(client, {}, undefined, SHORT)
    expect(agents).toBeNull()
    expect(check(report, 'agent')?.says).toBe(doctorWords.agentsLate(LIST_WAIT_SECONDS))
    expect(count(far.asked, LIST)).toBe(1)
  })

  it('says the seconds of the wait in both lines', () => {
    expect(doctorWords.agentsLate(LIST_WAIT_SECONDS)).toBe('The agent: the server did not say which agents it has within 15 seconds')
    expect(doctorWords.trialListLate(LIST_WAIT_SECONDS)).toBe('The trial of the agent: the server did not say which agents it has within 15 seconds, so none was asked')
  })
})

describe('the third question to a server of this computer', () => {
  it.each([
    ['never answers', never],
    ['sends one blank at a time without end', drips],
  ])('ends the wait where the server %s: the report says what it says of a server that does not say', async (_, answer) => {
    const { far, client } = await standIn({ [LIST]: AGENTS, [CONNECT]: answer }, root)
    const report = await doctorReport(client, {}, undefined, SHORT)
    expect(report.here).toBe(true)
    expect(check(report, 'tabs')).toBeUndefined()
    expect(report.reach).toBe(doctorWords.reachedHere)
    expect(count(far.asked, CONNECT)).toBe(1)
    await expect.poll(far.closed).toBe(1)
  })
})

describe('an honest server', () => {
  it('is read as before where its list comes whole in two parts inside the wait', async () => {
    const whole = JSON.stringify(AGENTS)
    const { far, client } = await standIn({
      [LIST]: (_: IncomingMessage, res: ServerResponse) => {
        res.writeHead(200, { 'Content-Type': 'application/json' })
        res.write(whole.slice(0, 20))
        setTimeout(() => res.end(whole.slice(20)), 50)
      },
    })
    const { report, agents } = await reportWithAgents(client, {}, undefined, LONG)
    expect(check(report, 'agent:drafter')?.says).toBe(doctorWords.agentInstalled('Drafting agent', undefined, true, undefined))
    // Not a server of this computer: its list is not handed on.
    expect(agents).toBeNull()
    expect(far.closed()).toBe(0)
  })

  it('that has no list of agents is still said to say none', async () => {
    const { client } = await standIn({})
    const report = await doctorReport(client, {}, undefined, LONG)
    expect(check(report, 'agent')).toEqual({ id: 'agent', status: '?', says: doctorWords.agentsNotSaid })
  })
})
