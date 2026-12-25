import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { ArchClient } from '../client'
import { EXIT } from '../errors'
import type { AgentList, Check, Report } from './checks'
import { doctorReport } from './look'
import { answersBy, farServer, switches } from './testing'
import type { FarServer } from './testing'
import { tryAgent } from './tryAgent'
import { doctorWords } from './words'

/** Each question of `doctor` to a server that answers it by changing the protocol of the connection: the question ends there. */

/** A wait that no row reaches: what ends a question here is the answer, not the wait. */
const LONG = 20_000
/** The bound of a row: a question that the answer does not end fails its row here. */
const ROW = { timeout: 4_000 }

const HEALTH = 'GET /api/health'
const LIST = 'GET /api/agent/harnesses'
const CONNECT = 'GET /api/connect'
const TRIAL = 'POST /api/agent/harnesses/drafter/trial'
const AGENTS = { default: 'drafter', trial: true, harnesses: [{ id: 'drafter', name: 'Drafting agent', installed: true }] }

let here: string
let far: FarServer | undefined

beforeAll(async () => {
  here = await mkdtemp(path.join(tmpdir(), 'cli-protocol-switch-'))
})

afterEach(async () => {
  await far?.close()
  far = undefined
})

/** A stand-in that answers its health, naming `workspace`, and its list of agents, but for what `answers` says otherwise. */
async function standIn(answers: Record<string, unknown>, workspace = '/srv/superglass/no-such-folder-here'): Promise<{ far: FarServer; client: ArchClient }> {
  far = await farServer(answersBy({ [HEALTH]: { ok: true, name: 'arch3d', api: 1, workspace, diagrams: 7, app: true }, [LIST]: AGENTS, ...answers }))
  return { far, client: new ArchClient(far.url) }
}

const check = (report: Report, id: string): Check | undefined => report.checks.find((candidate) => candidate.id === id)
const count = (asked: readonly string[], request: string): number => asked.filter((one) => one === request).length

describe('an answer that changes the protocol', () => {
  it('to the health ends the question: no server answers', ROW, async () => {
    const { far, client } = await standIn({ [HEALTH]: switches })
    const report = await doctorReport(client, {}, undefined, LONG)
    expect(check(report, 'server')).toEqual({ id: 'server', status: 'no', says: doctorWords.noServer(client.url) })
    expect(report.exit).toBe(EXIT.unavailable)
    expect(far.asked).toEqual([HEALTH])
    await expect.poll(far.closed).toBe(1)
  })

  it('to the list of agents ends the question: the server does not say which agents it has, and no trial is asked', ROW, async () => {
    const { far, client } = await standIn({ [LIST]: switches })
    const said: string[] = []
    const report = await doctorReport(client, {}, (running: boolean, agents: AgentList | null) => tryAgent(client, running, agents, ({ name }) => void said.push(name), LONG), LONG)
    expect(check(report, 'agent')).toEqual({ id: 'agent', status: '?', says: doctorWords.agentsNotSaid })
    expect(report.trial).toEqual({ kind: 'not-asked' })
    expect([count(far.asked, LIST), count(far.asked, TRIAL), said.length]).toEqual([1, 0, 0])
    await expect.poll(far.closed).toBe(1)
  })

  it('to the third question ends it: the report says what it says of a server that does not say', ROW, async () => {
    const { far, client } = await standIn({ [CONNECT]: switches }, here)
    const report = await doctorReport(client, {}, undefined, LONG)
    expect(report.here).toBe(true)
    expect(check(report, 'tabs')).toBeUndefined()
    expect(report.reach).toBe(doctorWords.reachedHere)
    expect(count(far.asked, CONNECT)).toBe(1)
    await expect.poll(far.closed).toBe(1)
  })

  it('to the trial ends it: asked once, and the line says that the connection ended', ROW, async () => {
    const { far, client } = await standIn({ [TRIAL]: switches })
    const report = await doctorReport(client, {}, (running: boolean, agents: AgentList | null) => tryAgent(client, running, agents, () => undefined, LONG), LONG)
    expect(check(report, 'trial')).toEqual({ id: 'trial', status: '?', says: doctorWords.trialGone('Drafting agent') })
    expect(report.trial).toEqual({ agent: 'drafter', kind: 'not-asked' })
    expect(count(far.asked, TRIAL)).toBe(1)
    await expect.poll(far.closed).toBe(1)
  })
})
